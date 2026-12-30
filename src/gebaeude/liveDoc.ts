/**
 * Gebäude ⇄ Einträge für den Live-Abgleich, und zwei Gebäude zusammenführen.
 * Je Bauteil ein Eintrag; bei Einrichtung steht die Lage für sich, damit einer schieben kann, während ein anderer die Farbe ändert.
 * Bilder zum Abpausen und die Form eigener Bauteile stehen hier nur mit ihrer Kennung, der Inhalt geht getrennt (src/live/blobs.ts).
 */
import type { Entry } from "../live/sync";
import { place, without, type Fields, type Order } from "../live/order";
import { packTriangles } from "../ownPartMesh";
import { HOUSE_FORMAT, HOUSE_VERSION, LISTS, findElement, newId, readHouse, type Element, type House, type Item, type ListName } from "./model";

type AnyList = "storeys" | "rooms" | "parts" | "lines" | ListName;
const KIND: [string, AnyList][] = [["g", "storeys"], ["w", "walls"], ["o", "openings"], ["r", "rooms"], ["i", "items"], ["z", "zones"], ["d", "roofs"], ["m", "dims"], ["t", "labels"], ["u", "underlays"], ["p", "parts"], ["l", "lines"]];
const HEAD = ["meta", "ground", "north", "lat", "terrain", "ext", "int", "floor", "ceil", "lawn", "site", "slope", "spots", "flow"] as const;
export const blobId = (id: string): string => id.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 60);

export function flattenHouse(h: House, ord: Order): Map<string, Entry> {
  const out = new Map<string, Entry>(); out.set("title", { v: h.meta.name }); out.set("id", { v: h.id });
  for (const k of HEAD) out.set(`h:${k}`, { v: h[k] });
  for (const [c, list] of KIND) {
    const L = h[list] as { id: string }[]; place(L.map((x) => `${c}:${x.id}`), ord);
    for (const x of L) {
      const k = `${c}:${x.id}`, o = ord.get(k)!;
      if (list === "items") { const i = x as Item; out.set(k, { o, f: without(i, "id", "x", "y", "rot", "z", "storey") }); out.set(`x:${i.id}`, { v: [i.x, i.y, i.rot, i.z, i.storey] }); }
      else out.set(k, { o, f: without(x, "id", ...(list === "parts" ? ["tri"] : [])) });
    }
  }
  return out;
}
/** Quader als Platzhalter, bis die echte Form geladen ist */
export function boxMesh(w: number, d: number, h: number): string {
  const X = [-w / 2, w / 2], Y = [-d / 2, d / 2], Z = [0, h], v = (i: number) => [X[i & 1], Y[(i >> 1) & 1], Z[i >> 2]], T = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
  return packTriangles(new Float32Array(T.flatMap(v)));
}
/** Einträge → Gebäude; `tri` = schon geladene Formen. null = kein Gebäude */
export function buildHouse(entries: Map<string, Entry>, tri: Record<string, string> = {}, ord?: Order): House | null {
  if (!entries.has("title")) return null;
  const raw: Fields = { format: HOUSE_FORMAT, version: HOUSE_VERSION, id: entries.get("id")?.v }, by = new Map<string, { k: string; o: number; f: Fields }[]>(KIND.map(([c]) => [c, []]));
  for (const k of HEAD) raw[k] = entries.get(`h:${k}`)?.v;
  for (const [k, e] of entries) { const l = by.get(k.split(":", 1)[0]); if (!l || k[1] !== ":" || typeof e.f !== "object" || !e.f) continue; const o = typeof e.o === "number" ? e.o : 0; ord?.set(k, o); l.push({ k, o, f: { ...(e.f as Fields), id: k.slice(2) } }); }
  for (const [c, list] of KIND) raw[list] = by.get(c)!.sort((a, b) => a.o - b.o || (a.k < b.k ? -1 : 1)).map(({ f }) => {
    if (list === "items") { const v = entries.get(`x:${f.id as string}`)?.v, a = Array.isArray(v) ? v : []; return { ...f, x: a[0], y: a[1], rot: a[2], z: a[3], storey: a[4] }; }
    if (list === "parts") return { ...f, tri: tri[blobId(f.id as string)] ?? boxMesh(Number(f.w) || 100, Number(f.d) || 100, Number(f.h) || 100) };
    return f;
  });
  if (raw.meta && typeof raw.meta === "object") raw.meta = { ...(raw.meta as Fields), name: entries.get("title")?.v ?? "" };
  try { return readHouse(raw); } catch { return null; }
}
export const idOfKey = (k: string): string | null => (/^[woizdmtux]:/.test(k) ? k.slice(2) : null);

export interface HouseMerge { doc: House; added: string[]; updated: string[]; same: boolean }
/** Teile aus einem anderen Stand dazunehmen. Gleiches Gebäude: neue und geänderte Teile kommen dazu, nichts wird gelöscht. Fremdes Gebäude: es steht daneben. */
export function mergeHouse(mine: House, theirs: House): HouseMerge {
  const doc = structuredClone(mine), t = structuredClone(theirs), added: string[] = [], updated: string[] = [], same = mine.id === theirs.id || theirs.walls.some((w) => mine.walls.some((m) => m.id === w.id)), empty = !mine.walls.length && !mine.items.length && !mine.zones.length;
  if (empty) { const ids = LISTS.flatMap((l) => (t[l] as Element[]).map((e) => e.id)); return { doc: t, added: ids, updated: [], same: false }; }
  const map = new Map<string, string>(), g0 = Math.max(0, doc.storeys.findIndex((s) => s.id === doc.ground)), g1 = Math.max(0, t.storeys.findIndex((s) => s.id === t.ground));
  for (let i = t.storeys.length - 1; i >= 0; i--) { const s = t.storeys[i], hit = same ? doc.storeys.find((x) => x.id === s.id) : doc.storeys[g0 + i - g1]; if (hit) map.set(s.id, hit.id); }
  // fehlende Geschosse oben anfügen, Keller unten
  t.storeys.forEach((s, i) => { if (map.has(s.id)) return; const n = { ...s, id: doc.storeys.some((x) => x.id === s.id) ? newId("g") : s.id }; if (i < g1) { const at = doc.storeys.findIndex((x) => t.storeys.slice(i + 1).some((q) => map.get(q.id) === x.id)); doc.storeys.splice(Math.max(0, at), 0, n); } else doc.storeys.push(n); map.set(s.id, n.id); });
  let dx = 0; if (!same) { const X = (h: House) => [...h.walls.flatMap((w) => [w.a.x, w.b.x]), ...h.zones.flatMap((z) => z.pts.map((p) => p.x)), ...h.items.map((i) => i.x)], a = X(mine), b = X(theirs); if (a.length && b.length) dx = Math.round((Math.max(...a) - Math.min(...b) + 3000) / 100) * 100; }
  const shift = (o: Record<string, unknown>): void => { if (!dx) return; if (typeof o.x === "number") o.x += dx; for (const k of ["a", "b", "at"]) { const p = o[k] as { x: number } | undefined; if (p && typeof p.x === "number") p.x += dx; } if (Array.isArray(o.pts)) o.pts = (o.pts as { x: number; y: number }[]).map((p) => ({ x: p.x + dx, y: p.y })); };
  const ids = new Map<string, string>(); for (const p of t.parts) if (!doc.parts.some((x) => x.id === p.id)) doc.parts.push(p);
  const taken = new Set([...LISTS.flatMap((l) => (doc[l] as Element[]).map((e) => e.id)), ...doc.rooms.map((r) => r.id)]), fresh = (id: string) => { const n = !same && taken.has(id) ? newId("n") : id; ids.set(id, n); return n; };
  for (const l of LISTS) for (const e of t[l] as Element[]) {
    const o = e as unknown as Record<string, unknown> & { id: string }; if (typeof o.storey === "string") o.storey = map.get(o.storey) ?? doc.ground; if (!same) { o.id = fresh(o.id); shift(o); } if (typeof o.wall === "string") o.wall = ids.get(o.wall) ?? o.wall;
    const was = same ? findElement(doc, o.id) : null; if (!was) { (doc[l] as unknown[]).push(o); added.push(o.id); } else if (JSON.stringify(was.el) !== JSON.stringify(o)) { Object.assign(was.el, o); updated.push(o.id); }
  }
  for (const r of t.rooms) { r.storey = map.get(r.storey) ?? doc.ground; if (!same) { r.id = fresh(r.id); r.at = { x: r.at.x + dx, y: r.at.y }; } const was = doc.rooms.find((x) => x.id === r.id); if (was) Object.assign(was, r); else doc.rooms.push(r); }
  return { doc, added, updated, same };
}
