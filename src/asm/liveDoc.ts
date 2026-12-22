/**
 * Baugruppe ⇄ Einträge für den Live-Abgleich.
 * Je Bauteil zwei Einträge (Angaben und Lage – so kann einer umbenennen, während ein anderer schiebt), je
 * Abhängigkeit, Datei, Unterbaugruppe, Stücklisten-Angabe und Montageschritt einer.
 *
 * Persönlich bleibt, was man ausgeblendet hat. STEP-Dateien stehen hier nur mit Kennung und Namen, ihr Inhalt
 * wird getrennt übertragen (src/live/blobs.ts).
 */
import type { Entry } from "../live/sync";
import { place, without, type Fields, type Order } from "../live/order";
import { parse, serialize, type AsmDoc } from "./model";

/** Listen und Tabellen, die eine Baugruppe zusätzlich haben kann: Kürzel → Feld */
const LISTS = { g: "groups", s: "steps" } as const;
type Extra = { groups?: Fields[]; steps?: Fields[]; items?: Record<string, Fields> };

/** Datei, zu der eine Geometrie gehört (null = Normteil) */
export const fileKeyOf = (geom: string): string | null => (geom.startsWith("file:") ? geom.split("#")[0] : null);
/** Kennung der Datei auf dem Raum-Server */
export const blobId = (key: string): string => key.replace(/^file:/, "").replace(/[^A-Za-z0-9_-]/g, "_");
/** Dateien, die wirklich benutzt werden */
export function usedFiles(d: AsmDoc): Set<string> {
  const out = new Set<string>();
  for (const p of d.parts) { const k = fileKeyOf(p.geom); if (k) out.add(k); }
  return out;
}
const round = (x: number, n: number) => Math.round(x * n) / n + 0;

export function flattenAsm(doc: AsmDoc, ord: Order): Map<string, Entry> {
  const used = usedFiles(doc);
  // einheitliche Form wie nach Speichern und Öffnen: gleicher Inhalt ergibt immer gleiche Einträge
  const files = Object.fromEntries([...used].map((k) => [k, { name: doc.files[k]?.name ?? k, text: "" }]));
  const d = parse(serialize({ ...doc, files })), x = d as AsmDoc & Extra;
  const out = new Map<string, Entry>();
  const list = <T extends { id?: unknown }>(kind: string, items: T[], fields: (t: T) => Fields) => {
    const seen = new Set<string>(), uniq = items.filter((t) => typeof t.id === "string" && !seen.has(t.id) && !!seen.add(t.id));
    place(uniq.map((t) => `${kind}:${t.id as string}`), ord);
    for (const t of uniq) { const k = `${kind}:${t.id as string}`; out.set(k, { o: ord.get(k)!, f: fields(t) }); }
  };
  out.set("title", { v: d.title });
  list("p", d.parts, (p) => without(p, "id", "pose", "hidden"));
  for (const p of d.parts) out.set(`x:${p.id}`, { v: [...p.pose.p.map((n) => round(n, 1e6)), ...p.pose.q.map((n) => round(n, 1e9))] });
  list("c", d.constraints, (c) => without(c, "id"));
  for (const k of used) out.set(k, { f: { name: d.files[k].name } });
  for (const [kind, field] of Object.entries(LISTS)) list(kind, x[field] ?? [], (g) => without(g, "id"));
  for (const [k, i] of Object.entries(x.items ?? {})) out.set(`i:${k}`, { f: without(i) });
  return out;
}

/** Einträge → Baugruppe. `text` = schon geladene STEP-Dateien, `hidden` = was ich ausgeblendet habe. null = keine Baugruppe. */
export function buildAsm(entries: Map<string, Entry>, text: Record<string, string> = {}, hidden: Set<string> = new Set(), ord?: Order): AsmDoc | null {
  const title = entries.get("title");
  if (!title) return null;
  const of = (kind: string): Fields[] => {
    const l: { k: string; o: number; f: Fields }[] = [];
    for (const [k, e] of entries) {
      if (!k.startsWith(`${kind}:`) || typeof e.f !== "object" || !e.f) continue;
      const o = typeof e.o === "number" ? e.o : 0;
      ord?.set(k, o); l.push({ k, o, f: { ...(e.f as Fields), id: k.slice(kind.length + 1) } });
    }
    return l.sort((a, b) => a.o - b.o || (a.k < b.k ? -1 : 1)).map((x) => x.f);
  };
  const files: AsmDoc["files"] = {};
  for (const [k, e] of entries) if (k.startsWith("file:")) files[k] = { name: String((e.f as Fields | undefined)?.name ?? k), text: text[k] ?? "" };
  const groups = of("g"), steps = of("s"), items = [...entries].filter(([k]) => k.startsWith("i:"));
  const raw = {
    version: 1, title: title.v, files,
    parts: of("p").map((p) => { const v = entries.get(`x:${p.id as string}`)?.v, a = Array.isArray(v) ? v : [0, 0, 0, 0, 0, 0, 1]; return { ...p, hidden: hidden.has(p.id as string), pose: { p: a.slice(0, 3), q: a.slice(3, 7) } }; }),
    constraints: of("c"),
    ...(groups.length ? { groups } : {}), ...(steps.length ? { steps } : {}), ...(items.length ? { items: Object.fromEntries(items.map(([k, e]) => [k.slice(2), e.f])) } : {}),
  };
  try { return parse(JSON.stringify(raw)); } catch { return null; }
}
/** Bauteil zu einem Eintrag (für die gelbe Vorschau) */
export const partIdOf = (key: string): string | null => (/^[px]:/.test(key) ? key.slice(2) : null);

/* ---------- STEP-Text ⇄ gepackte Datei für die Übertragung ---------- */
export async function packText(text: string): Promise<string> {
  const z = new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
  let s = ""; for (let i = 0; i < z.length; i += 0x8000) s += String.fromCharCode(...z.subarray(i, i + 0x8000));
  return `data:application/gzip;base64,${btoa(s)}`;
}
/** höchstens 200 MB, sonst abbrechen (schützt vor absichtlich aufgeblähten Dateien) */
export async function unpackText(url: string, max = 200_000_000): Promise<string | null> {
  const m = /^data:application\/gzip;base64,/.exec(url); if (!m) return null;
  try {
    const bin = atob(url.slice(m[0].length)), b = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    const rd = new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip")).getReader(), dec = new TextDecoder();
    let out = "", n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > max) { void rd.cancel(); return null; } out += dec.decode(value, { stream: true }); }
    return out + dec.decode();
  } catch { return null; }
}
