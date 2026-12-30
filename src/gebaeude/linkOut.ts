/** Übersetzung zwischen Gebäude und Leitungsplan, reine Rechnung ohne Bildschirm */
import { mergeDevs, sig, type HouseOut, type LinkDev, type PlanOut, type Seen } from "../houseBridge";
import { TRADES } from "../aufmass/trades";
import { wallShape } from "./cadfiles";
import { CATALOG, defOf } from "./catalog";
import { axis, level, onWall, outerWalls, wallQuad } from "./geo";
import { above, clearHeight, elevation, type House, type Item } from "./model";

export type Pics = Map<string, NonNullable<HouseOut["storeys"][number]["pic"]>>;
/** Solange Elektro im Leitungsplan noch gesperrt ist, bleiben Steckdosen und Leuchten dort nur im Bild */
const ELECTRIC = TRADES.some((t) => t.id === "elektro" && t.ready);
/** Art im Leitungsplan; null = Möbel und anderes, das dort nur im Bild zu sehen ist */
export function linkKind(h: House, i: Item): string | null { const d = defOf(h, i.def); return d.person ? null : i.def.startsWith("part:") ? `teil:${i.def.slice(5)}` : d.dev ? `dev:${d.dev}` : d.edev && ELECTRIC ? `edev:${d.edev}` : null; }
export const devsOf = (h: House): LinkDev[] => h.items.flatMap((i): LinkDev[] => { const kind = linkKind(h, i); return kind ? [{ id: i.id, kind, storey: i.storey, x: Math.round(i.x), y: Math.round(i.y), rot: i.rot, z: Math.round(i.z), w: Math.round(i.w), d: Math.round(i.d), h: Math.round(i.h), label: i.label ?? "" }] : []; });
const hash = (t: string): string => { let a = 0x811c9dc5, b = 5381; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193) >>> 0; b = (Math.imul(b, 33) + c) >>> 0; } return a.toString(36) + b.toString(36); };
export function revOf(h: House): string { return hash(JSON.stringify([h.meta.name, h.storeys, h.ground, h.walls, h.openings, h.rooms, h.zones, h.roofs, h.ext, h.int, h.floor, h.items.filter((i) => !linkKind(h, i))])); }
export function houseOut(h: House, seenNow: Seen, pics: Pics = new Map()): Omit<HouseOut, "at"> {
  const used = new Set(h.items.filter((i) => i.def.startsWith("part:")).map((i) => i.def.slice(5)));
  return {
    id: h.id, name: h.meta.name, rev: revOf(h), seen: seenNow, devs: devsOf(h), parts: h.parts.filter((p) => used.has(p.id)),
    storeys: h.storeys.map((s) => ({ id: s.id, name: s.name, z: elevation(h, s.id), clear: clearHeight(h, s.id), h: s.h, slab: above(h, s.id)?.slab ?? 0, ...(pics.has(s.id) ? { pic: pics.get(s.id)! } : {}) })),
    walls: h.storeys.flatMap((s) => { const lv = level(h, s.id), out = outerWalls(lv); return lv.walls.filter((w) => w.type !== "trenner").map((w) => { const q = wallShape(h, w, out.has(w.id)); return { id: w.id, storey: s.id, pts: wallQuad(w, q.s0, q.s1).map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 })), h: Math.max(100, Math.round(Math.min(...q.top.map((t) => t[1])))) }; }); }),
    openings: h.openings.flatMap((o) => { const w = h.walls.find((x) => x.id === o.wall); if (!w || w.type === "trenner") return []; const { u } = axis(w); return [{ id: o.id, wall: w.id, storey: w.storey, kind: o.kind === "fenster" ? "window" as const : "door" as const, at: onWall(w, o.s, -w.t / 2), angle: (Math.atan2(u.y, u.x) * 180) / Math.PI, w: o.w, h: o.h, sill: o.sill, flip: o.flip ^ 2 }]; }),
    // Deckenöffnungen über Treppen kennt der Leitungsplan nicht: Dort bleibt die Decke weg, wo sie den Umriss teilt, sonst gilt der Umriss
    slabs: h.storeys.flatMap((s) => { const up = above(h, s.id); return up && up.slab > 0 ? level(h, up.id).outline.map((pts, i) => ({ id: `decke-${up.id}-${i}`, storey: s.id, pts, t: up.slab })) : []; }),
    rooms: h.storeys.flatMap((s) => level(h, s.id).rooms.map((r) => ({ id: r.key, storey: s.id, name: r.name, use: r.info?.use ?? "", at: r.center }))),
  };
}
const PREFER: Record<string, string> = { leuchte: "deckenleuchte", geraet: "anschluss-geraet", motor: "anschluss-motor" };
/** passender Gegenstand zu einem Gerät aus dem Leitungsplan */
export function defFor(kind: string): string | null {
  const [a, k] = [kind.split(":", 1)[0], kind.slice(kind.indexOf(":") + 1)]; if (a === "teil") return `part:${k}`;
  const ok = (id: string) => { const d = CATALOG.get(id); return !!d && (a === "dev" ? d.dev === k : d.edev === k); }; if (PREFER[k] && ok(PREFER[k])) return PREFER[k]; if (ok(k)) return k; for (const d of CATALOG.values()) if (a === "dev" ? d.dev === k : d.edev === k) return d.id; return null;
}
const mountZ = (h: House, storey: string, D: ReturnType<typeof defOf>): number => (D.mount === "decke" ? Math.max(0, clearHeight(h, storey) - D.h) : D.z);
/** übernimmt neue, geänderte und gelöschte Geräte; gibt zurück, was sich getan hat */
export function applyDevs(h: House, p: PlanOut, seenNow: Seen, fresh = false): { seen: Seen; n: { add: number; change: number; remove: number; /** davon nur umbenannt */ names: number }; run: (x: House) => void } {
  const known = new Set(h.storeys.map((s) => s.id)), theirs = p.devs.filter((d) => known.has(d.storey) && defFor(d.kind)), m = mergeDevs(devsOf(h), theirs, fresh ? {} : seenNow, fresh ? {} : p.seen, true);
  // Art, die es hier nicht gibt, darf nicht als gelöscht gelten
  const skipped = new Set(p.devs.map((d) => d.id)); m.remove = m.remove.filter((id) => { if (!skipped.has(id)) return true; m.seen[id] = seenNow[id] ?? null; return false; });
  return { seen: m.seen, n: { add: m.add.length, change: m.change.length, remove: m.remove.length, names: m.change.filter((d) => { const i = h.items.find((q) => q.id === d.id); return i && linkKind(h, i) === d.kind && sig({ ...d, label: "" }) === sig({ ...d, storey: i.storey, x: i.x, y: i.y, rot: i.rot, z: i.z, w: i.w, d: i.d, label: "" }); }).length }, run: (x) => {
    for (const q of p.parts) if (!x.parts.some((y) => y.id === q.id) && m.add.some((d) => d.kind === `teil:${q.id}`)) x.parts.push(q);
    const gone = new Set(m.remove); x.items = x.items.filter((i) => !gone.has(i.id)); const el = (d: LinkDev) => d.kind.startsWith("edev:"), turn = (r: number) => ((r % 360) + 360) % 360;
    // Elektro-Bauteile kennt der Leitungsplan nur als Punkt an der Wand (Maße 0): Mitte vom Gehäuse liegt davor
    const at = (d: LinkDev, depth: number) => { const r = ((d.rot - 90) * Math.PI) / 180, k = el(d) && !d.d ? depth / 2 : 0; return { x: d.x + Math.cos(r) * k, y: d.y + Math.sin(r) * k }; };
    for (const d of m.change) { const i = x.items.find((q) => q.id === d.id); if (!i) continue;
      // im Leitungsplan ein anderes Gerät gewählt: Gegenstand tauschen, eigene Farben gehören zum alten
      if (linkKind(x, i) !== d.kind) { const def = defFor(d.kind)!, D = defOf(x, def); Object.assign(i, { def, w: D.w, d: D.d, h: D.h, ...(d.z === null ? { z: mountZ(x, d.storey, D) } : {}) }); delete i.c; delete i.mat; }
      Object.assign(i, { storey: d.storey, rot: turn(d.rot), ...at(d, i.d), ...(d.z === null ? {} : { z: d.z }), ...(el(d) || !d.w ? {} : { w: d.w, d: d.d }), planId: d.id }); if (d.label) i.label = d.label; else delete i.label; }
    for (const d of m.add) {
      if (x.items.some((i) => i.id === d.id) || !x.storeys.some((s) => s.id === d.storey)) continue; const def = defFor(d.kind)!, D = defOf(x, def), own = !el(d) && d.w > 0;
      x.items.push({ id: d.id, storey: d.storey, def, ...at(d, D.d), rot: turn(d.rot), z: d.z ?? mountZ(x, d.storey, D), w: own ? d.w : D.w, d: own ? d.d : D.d, h: d.kind.startsWith("teil:") && d.h ? d.h : D.h, planId: d.id, ...(d.label ? { label: d.label } : {}) });
    }
  } };
}
