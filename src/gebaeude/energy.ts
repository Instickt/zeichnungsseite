/** Energie-Überblick nach dem vereinfachten Heizperiodenverfahren: Verluste gegen Gewinne, Vergleich mit dem Referenzgebäude. Kein Energieausweis. */
import { polygonArea } from "../plan/polygon";
import { de, type Check } from "./checks";
import { level, outerWalls, roofFaces, slopeArea, wallTop } from "./geo";
import { above, wallLen, type House } from "./model";
import { OPENINGS } from "./openings";
import { areas, facing } from "./quant";
import { WALL_TYPES, uValue } from "./wallTypes";

export type Heat = "wp-luft" | "wp-sole" | "gas" | "pellets" | "fern" | "strom";
/** Endenergie je Kilowattstunde Wärme (übliche Jahreswerte) */
export const HEATS: Record<Heat, { name: string; e: number }> = { "wp-luft": { name: "Luft-Wärmepumpe", e: 1 / 3.2 }, "wp-sole": { name: "Erd-Wärmepumpe", e: 1 / 4.2 }, gas: { name: "Gas-Brennwert", e: 1.08 }, pellets: { name: "Pelletheizung", e: 1.25 }, fern: { name: "Fernwärme", e: 1.03 }, strom: { name: "Strom direkt", e: 1 } };
/** Referenzgebäude (Anlage 1) */
export const REF = { wand: 0.28, boden: 0.35, dach: 0.2, fenster: 1.3, tuer: 1.8, bruecke: 0.05 };
export interface Part { name: string; area: number; u: number; ref: number }
export interface Energy { parts: Part[]; /** Hüllfläche m² */ A: number; Ve: number; AN: number; /** spezifischer Transmissionsverlust W/(m²K) */ ht: number; htRef: number; /** Wärmebedarf Heizung kWh/a */ Qh: number; /** mit Warmwasser, je m² Nutzfläche */ qh: number; /** Endenergie je m² und Jahr */ qe: number; cls: string; gains: { sun: number; inner: number }; loss: { trans: number; air: number } }
/** Klassen A+ bis H nach Endenergie in kWh/(m²·a) */
export const CLASSES: [string, number][] = [["A+", 30], ["A", 50], ["B", 75], ["C", 100], ["D", 130], ["E", 160], ["F", 200], ["G", 250], ["H", Infinity]];
export const classOf = (q: number): string => CLASSES.find((c) => q <= c[1])![0];
const SUN: Record<string, number> = { S: 270, SO: 270, SW: 270, O: 155, W: 155, NO: 100, N: 100, NW: 100, H: 225 };

export function energy(h: House, heat: Heat = "wp-luft"): Energy | null {
  const wall = new Map<string, Part>(), add = (name: string, area: number, u: number, ref: number) => { if (area <= 0) return; const k = `${name}|${u.toFixed(2)}`, p = wall.get(k); if (p) p.area += area; else wall.set(k, { name, area, u, ref }); }; let sun = 0;
  const g0 = h.storeys.findIndex((s) => s.id === h.ground);
  h.storeys.forEach((s, i) => {
    const lv = level(h, s.id), O = outerWalls(lv); if (!lv.outline.length) return;
    for (const w of lv.walls) { if (!O.has(w.id) || w.h !== undefined || w.type === "trenner") continue; const L = wallLen(w), T = wallTop(h, w, true, w.a, w.b); let a = 0; for (let k = 1; k < T.length; k++) a += ((T[k][0] - T[k - 1][0]) * (T[k][1] + T[k - 1][1])) / 2; a /= 1e6; if (L < 50) continue;
      const f = lv.faces.find((q) => q.wall.id === w.id && q.side && !q.room), n = f ? { x: (-(f.wall.b.y - f.wall.a.y) / L) * f.side, y: ((f.wall.b.x - f.wall.a.x) / L) * f.side } : { x: 0, y: 1 }, dir = facing(h, n.x, n.y);
      for (const o of h.openings) if (o.wall === w.id) { const A = (o.w * o.h) / 1e6, win = o.kind === "fenster" || o.style === "licht" || o.style === "hausseite", u = OPENINGS.find((d) => d.kind === o.kind && d.style === o.style)?.u ?? (win ? 0.95 : 1.5); a -= A; add(win ? "Fenster" : "Türen und Tore", A, u, win ? REF.fenster : REF.tuer); if (win && i >= g0) sun += (o.shade ? 0.85 : 1) * SUN[dir] * 0.567 * 0.55 * A; }
      const u = uValue(w.type, w.t) ?? 0.8; add(i < g0 ? "Kellerwand" : `Außenwand: ${WALL_TYPES[w.type]?.name ?? "Wand"}`, Math.max(0, a), u, i < g0 ? REF.boden : REF.wand); }
    const foot = lv.outline.reduce((q, o) => q + Math.abs(polygonArea(o)), 0) / 1e6, up = above(h, s.id), R = h.roofs.filter((r) => r.storey === s.id);
    if (!h.storeys.slice(0, i).some((x) => level(h, x.id).outline.length)) add("Bodenplatte", foot, 0.3, REF.boden);
    if (R.length) for (const r of R) { let a = roofFaces(r).reduce((q, f) => q + slopeArea(f), 0); for (const p of r.parts) if (p.kind !== "pv") { const A = (p.w * p.h) / 1e6; a -= A; add("Dachfenster", A, 1.1, 1.4); sun += SUN.H * 0.567 * 0.5 * A; } add("Dach", Math.min(a, foot * 1.8), 0.2, REF.dach); }
    else { const over = up ? level(h, up.id).outline.reduce((q, o) => q + Math.abs(polygonArea(o)), 0) / 1e6 : 0; add("Oberste Decke", Math.max(0, foot - over), 0.2, REF.dach); }
  });
  const parts = [...wall.values()].filter((p) => p.area > 0.05), A = parts.reduce((s, p) => s + p.area, 0); if (!A) return null; const Ve = Math.max(1, areas(h).volume), AN = 0.32 * Ve;
  const fx = (p: Part) => (p.name === "Bodenplatte" || p.name === "Kellerwand" ? 0.6 : 1), HT = parts.reduce((s, p) => s + p.u * p.area * fx(p), 0) + REF.bruecke * A, HR = parts.reduce((s, p) => s + p.ref * p.area * fx(p), 0) + REF.bruecke * A, HV = 0.19 * Ve, inner = 22 * AN;
  const Qh = Math.max(0, 66 * (HT + HV) - 0.95 * (sun + inner)), qh = Qh / AN + 12.5, qe = qh * HEATS[heat].e;
  return { parts, A, Ve, AN, ht: HT / A, htRef: HR / A, Qh, qh, qe, cls: classOf(qe), gains: { sun, inner }, loss: { trans: 66 * HT, air: 66 * HV } };
}
export const ENERGY_NOTE = "Überschlag nach dem vereinfachten Heizperiodenverfahren. Den Nachweis nach dem Gebäudemodernisierungsgesetz (früher GEG) und den Energieausweis stellt eine berechtigte Fachperson aus.";
export function energyChecks(h: House, heat: Heat = "wp-luft"): Check[] {
  const e = energy(h, heat); if (!e) return [{ level: "info", title: "Noch kein geschlossener Raum", text: "Zeichne zuerst Räume mit Außenwänden." }]; const out: Check[] = [], law = "Gebäudemodernisierungsgesetz, Anlage 1", over = e.ht > e.htRef * 1.001;
  out.push({ level: over ? "warn" : "ok", title: `Gebäudehülle: ${de(e.ht)} W/(m²K)`, text: `${over ? "Schlechter" : "So gut oder besser"} als das Referenzgebäude mit ${de(e.htRef)}. ${over ? "Unten steht, welches Bauteil am meisten bringt." : ""}`.trim(), law });
  const worse = e.parts.filter((p) => p.u > p.ref + 0.005).sort((a, b) => (b.u - b.ref) * b.area - (a.u - a.ref) * a.area).slice(0, 4);
  for (const p of worse) { const w = h.walls.filter((x) => p.name.endsWith(WALL_TYPES[x.type]?.name ?? "?")).slice(0, 60); out.push({ level: "warn", title: p.name, text: `U-Wert ${de(p.u)}, Referenz ${de(p.ref)}. Das kostet rund ${de((66 * (p.u - p.ref) * p.area) / e.AN, 0)} kWh je m² und Jahr.`, law, ...(w.length ? { ids: w.map((x) => x.id), storey: w[0].storey, at: { x: (w[0].a.x + w[0].b.x) / 2, y: (w[0].a.y + w[0].b.y) / 2 } } : {}) }); }
  if (heat === "gas") out.push({ level: "warn", title: "Gasheizung im Neubau", text: "Für neue Heizungen gelten Vorgaben zu erneuerbaren Energien. Lass dich vorher beraten, was an deinem Ort erlaubt ist." });
  if (e.gains.sun / Math.max(1, e.loss.trans) > 0.45) out.push({ level: "info", title: "Viel Glas zur Sonne", text: "Im Sommer kann es heiß werden. Plan Rollläden oder Raffstores ein und schau in die Kühllast.", law: "DIN 4108-2" });
  if (!h.roofs.some((r) => r.parts.some((p) => p.kind === "pv"))) out.push({ level: "info", title: "Noch keine Solaranlage", text: "In vielen Bundesländern ist sie bei Neubauten Pflicht. Im Dachfenster setzt du sie mit einem Klick." });
  return out;
}
