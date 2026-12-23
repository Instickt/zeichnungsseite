/**
 * Größen zum Antippen beim Zeichnen. Voreingestellt ist die übliche Klimaleitung
 * (1/4" + 3/8", Kabel 5×1,5 mm², Kondensatleitung 16 mm), sonst bleibt das Maß ohne Auswahl offen.
 * Die gewählte Größe gilt für neue Leitungen, bis man sie ändert; eigene Größen bleiben auf diesem Gerät gespeichert.
 * Paare und Kanalgrößen: handelsübliche isolierte Doppelrohre und Klimakanäle (Sortiment klimaworld.com, 12/2026).
 */
import type { Duct, Pipe, PipeKind } from "../plan/model";

export interface Size { text: string; d: number | null }
export interface Pair { saug: string; fluessig: string }
export interface Box { w: number; h: number }
/** Außendurchmesser der Zollrohre in mm */
export const INCH: Record<string, number> = { '1/4"': 6.35, '3/8"': 9.52, '1/2"': 12.7, '5/8"': 15.88, '3/4"': 19.05, '7/8"': 22.22 };
export const PAIRS: Pair[] = [{ saug: '3/8"', fluessig: '1/4"' }, { saug: '1/2"', fluessig: '1/4"' }, { saug: '5/8"', fluessig: '3/8"' }, { saug: '3/4"', fluessig: '1/2"' }];
export const BOXES: Box[] = [{ w: 60, h: 45 }, { w: 80, h: 60 }, { w: 110, h: 75 }];
const inch = Object.entries(INCH).map(([text, d]) => ({ text, d })), cu = (...l: number[]) => l.map((d) => ({ text: `Cu ${d}`, d })), dn = (...l: number[]) => l.map((d) => ({ text: `DN ${d}`, d: null }));
/** Ansicht eines Lieferanten: nur Größen, für die er Artikel hat (sonst null = alle gängigen Größen) */
let offer: { cold: string[]; drain: string[] } | null = null;
export const offered = (): boolean => offer !== null;
export function offerOnly(o: { pairs: Pair[]; boxes: Box[]; cold: string[]; drain: string[] }): void {
  PAIRS.splice(0, PAIRS.length, ...o.pairs); BOXES.splice(0, BOXES.length, ...o.boxes); offer = o;
}
const listed = (l: string[]): Size[] => l.map((text) => ({ text, d: INCH[text] ?? (parseFloat(text.replace(",", ".")) || null) }));
export function sizesFor(k: PipeKind): Size[] {
  if (offer && k.startsWith("kaelte")) return listed(offer.cold);
  if (offer && k === "kondensat") return listed(offer.drain);
  if (k.startsWith("kaelte")) return inch;
  if (k === "kondensat") return [16, 18, 20, 25, 32].map((d) => ({ text: `${d} mm`, d }));
  if (k === "elektro") return ["3×1,5 mm²", "4×1,5 mm²", "5×1,5 mm²", "3×2,5 mm²", "5×2,5 mm²"].map((text) => ({ text, d: null }));
  if (k === "abwasser") return dn(32, 40, 50, 75, 110);
  return k === "sonstige" ? [] : cu(15, 18, 22, 28, 35);
}

const KEY = "bkbcadx.klima.groessen";
interface Store { /** Doppelleitung (beide Rohre in einem Zug) oder Einzelleitungen; bleibt gespeichert */ twin: boolean; pick: Partial<Record<PipeKind, string>>; box: Box | null; own: { pairs: Pair[]; boxes: Box[]; sizes: Partial<Record<PipeKind, string[]>> } }
const empty = (): Store => ({ twin: true, pick: { "kaelte-saug": '3/8"', "kaelte-fluessig": '1/4"', elektro: "5×1,5 mm²", kondensat: "16 mm" }, box: null, own: { pairs: [], boxes: [], sizes: {} } });
let store: Store | null = null;
/** beim Lieferanten eigener Speicher: Dort gibt es andere Größen */
const keyNow = () => (offer ? `${KEY}.lieferant` : KEY);
export function sizes(): Store {
  if (store) return store;
  const s = empty();
  try {
    const o = JSON.parse(localStorage.getItem(keyNow()) ?? "null") as Store | null, ok = (b: Box | null): b is Box => !!b && b.w > 0 && b.h > 0;
    if (o) { s.twin = o.twin !== false; for (const [k, v] of Object.entries(o.pick ?? {})) if (typeof v === "string") s.pick[k as PipeKind] = v; s.box = ok(o.box) ? o.box : null; s.own = { pairs: (o.own?.pairs ?? []).filter((p) => p?.saug && p.fluessig), boxes: (o.own?.boxes ?? []).filter(ok), sizes: o.own?.sizes ?? {} }; }
  } catch { /* unlesbar: von vorn */ }
  if (offer) {
    // gemerkte Größen, die es dort nicht (mehr) gibt, wieder öffnen
    const pair = PAIRS.some((p) => p.saug === s.pick["kaelte-saug"] && p.fluessig === s.pick["kaelte-fluessig"]), has = (k: PipeKind) => sizesFor(k).some((x) => x.text === s.pick[k]);
    if (s.twin ? !pair : !has("kaelte-saug") && !has("kaelte-fluessig")) { delete s.pick["kaelte-saug"]; delete s.pick["kaelte-fluessig"]; }
    if (s.pick.kondensat && !has("kondensat")) s.pick.kondensat = offer.drain.length === 1 ? offer.drain[0] : "";
    s.own = { pairs: [], boxes: [], sizes: {} };
  }
  return (store = s);
}
export function saveSizes(): void { try { localStorage.setItem(keyNow(), JSON.stringify(sizes())); } catch { /* voll */ } }
export const diameterOf = (k: PipeKind, text: string): number | null => {
  const known = sizesFor(k).find((s) => s.text === text); if (known) return known.d;
  const m = /^(?:Cu |Ø ?)?(\d+(?:[.,]\d+)?)(?: ?mm)?$/.exec(text.trim()); return m && k !== "elektro" ? Number(m[1].replace(",", ".")) : null;
};
/** Größe an eine Leitung schreiben; "" = wieder offen */
export function setSize(e: Pipe, text: string): void { e.dimension = text; e.diameter = text ? diameterOf(e.kind, text) : null; }
/** gewählte Größe auf eine neue Leitung oder einen neuen Kabelkanal übertragen */
export function sized<T extends Pipe | Duct>(e: T): T {
  const s = sizes();
  if (e.type === "pipe") { const t = s.pick[e.kind]; if (t) setSize(e, t); }
  else if (e.medium === "kabel" && s.box) { e.width = s.box.w; e.height = s.box.h; }
  return e;
}
