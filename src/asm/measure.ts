/**
 * Messen in der Baugruppe: angetippte Flächen und Kanten in Weltlage auswerten.
 * Gerechnet wird mit dem Geometrie-Steckbrief der Teile (Ebenen, Zylinder, Kreise, Geraden aus dem CAD-Kern),
 * nicht am Anzeige-Netz. Ein Element: seine Werte. Zwei Elemente: Abstände und Winkel dazwischen.
 */
import { add, cross, dist, dot, fmt, len, norm, scale, sub, tdir, tp, type V3 } from "./vec";
import { refLabel, topoOf, type Ctx } from "./solver";
import type { Ref } from "./model";
import type { EdgeTopo, FaceTopo } from "./topo";

/** Element in Weltlage, für die Auswertung */
export type MGeo =
  | { t: "plane"; p: V3; n: V3; area: number }
  | { t: "cyl"; p: V3; d: V3; r: number; internal: boolean; length: number }
  | { t: "circle"; c: V3; d: V3; r: number; full: boolean }
  | { t: "line"; a: V3; b: V3; d: V3; length: number }
  | { t: "other" };

export interface MeasureItem { title: string; lines: [string, string][]; point: V3 | null }
export interface MeasureOut {
  items: MeasureItem[];
  pair: [string, string][];
  /** Maßlinie im Bild: von – bis und der wichtigste Wert */
  line: { a: V3; b: V3; text: string } | null;
}

const mm = (x: number) => `${fmt(x, 2)} mm`;
const deg = (x: number) => `${fmt(x, 2)}°`;
const pt = (p: V3) => `${fmt(p[0], 2)} / ${fmt(p[1], 2)} / ${fmt(p[2], 2)}`;
const dirName = (d: V3) => {
  const ax = ["X", "Y", "Z"];
  for (let i = 0; i < 3; i++) if (Math.abs(Math.abs(d[i]) - 1) < 1e-6) return `${d[i] > 0 ? "+" : "−"}${ax[i]}`;
  return `${fmt(d[0], 3)} / ${fmt(d[1], 3)} / ${fmt(d[2], 3)}`;
};
const PAR = 1e-6;
/** Winkel zwischen zwei Richtungen ohne Vorzeichen, 0…90° */
const angle = (a: V3, b: V3) => (Math.acos(Math.min(1, Math.abs(dot(norm(a), norm(b))))) * 180) / Math.PI;
const parallel = (a: V3, b: V3) => 1 - Math.abs(dot(norm(a), norm(b))) < PAR;
const perp = (a: V3, b: V3) => Math.abs(dot(norm(a), norm(b))) < 1e-6;
/** Abstand Punkt – Gerade (Punkt p0, Richtung d) */
const ptLine = (p: V3, p0: V3, d: V3) => { const w = sub(p, p0), k = dot(w, d); return len(sub(w, scale(d, k))); };
/** Fußpunkt auf der Geraden */
const foot = (p: V3, p0: V3, d: V3): V3 => add(p0, scale(d, dot(sub(p, p0), d)));

export function measureGeo(ctx: Ctx, ref: Ref): MGeo {
  const part = ctx.parts.find((p) => p.id === ref.part);
  const t = topoOf(ctx, ref);
  if (!part || !t) return { t: "other" };
  const P = part.pose;
  if (ref.kind === "face") {
    const f = t as FaceTopo;
    if (f.kind === "plane") return { t: "plane", p: tp(P, f.p), n: tdir(P, f.n!), area: f.area };
    if (f.kind === "cyl") {
      const d = tdir(P, f.axis!), t0 = f.t0 ?? 0, t1 = f.t1 ?? 0;
      return { t: "cyl", p: tp(P, add(f.p, scale(f.axis!, (t0 + t1) / 2))), d, r: f.r!, internal: !!f.internal, length: Math.abs(t1 - t0) };
    }
    return { t: "other" };
  }
  const e = t as EdgeTopo;
  if (e.kind === "line") { const a = tp(P, e.a!), b = tp(P, e.b!); return { t: "line", a, b, d: norm(sub(b, a)), length: e.length }; }
  if (e.kind === "circle") return { t: "circle", c: tp(P, e.c!), d: tdir(P, e.axis!), r: e.r!, full: !!e.full };
  return { t: "other" };
}

/** Bezugspunkt: Flächenmitte, Achsmitte, Kreismittelpunkt, Kantenmitte */
export function refPoint(g: MGeo): V3 | null {
  switch (g.t) {
    case "plane": return g.p;
    case "cyl": return g.p;
    case "circle": return g.c;
    case "line": return scale(add(g.a, g.b), 0.5);
    default: return null;
  }
}

function describe(g: MGeo, label: string): MeasureItem {
  const lines: [string, string][] = [];
  let title = label;
  switch (g.t) {
    case "plane":
      title = "Ebene Fläche";
      lines.push(["Flächeninhalt", `${fmt(g.area, 2)} mm²`], ["Normale", dirName(g.n)], ["Flächenmitte", pt(g.p)]);
      break;
    case "cyl":
      title = g.internal ? "Bohrung" : "Zylinder (Schaft, Bolzen)";
      lines.push(["Durchmesser", `Ø ${mm(2 * g.r)}`], ["Radius", `R ${mm(g.r)}`], ["Länge", mm(g.length)], ["Achse (Mittellinie)", dirName(g.d)], ["Achsmitte", pt(g.p)]);
      break;
    case "circle":
      title = g.full ? "Kreiskante" : "Bogenkante";
      lines.push(["Durchmesser", `Ø ${mm(2 * g.r)}`], ["Radius", `R ${mm(g.r)}`], ["Mittelpunkt", pt(g.c)], ["Achse", dirName(g.d)]);
      break;
    case "line":
      title = "Gerade Kante";
      lines.push(["Länge", mm(g.length)], ["Richtung", dirName(g.d)], ["Anfang", pt(g.a)], ["Ende", pt(g.b)]);
      break;
    default:
      lines.push(["Hinweis", "Für diese Form gibt es keine Messwerte – bitte eine ebene Fläche, Bohrung, Kreis- oder gerade Kante wählen."]);
  }
  return { title, lines, point: refPoint(g) };
}

/** Richtung und Punkt eines Elements für die Paar-Auswertung */
function axisOf(g: MGeo): { kind: "plane" | "axis" | "line"; d: V3; p: V3 } | null {
  if (g.t === "plane") return { kind: "plane", d: g.n, p: g.p };
  if (g.t === "cyl") return { kind: "axis", d: g.d, p: g.p };
  if (g.t === "circle") return { kind: "axis", d: g.d, p: g.c };
  if (g.t === "line") return { kind: "line", d: g.d, p: g.a };
  return null;
}

export function measure(ctx: Ctx, refs: Ref[]): MeasureOut {
  const geos = refs.map((r) => measureGeo(ctx, r));
  const items = geos.map((g, i) => describe(g, refLabel(ctx, refs[i])));
  const pair: [string, string][] = [];
  let line: MeasureOut["line"] = null;
  if (geos.length !== 2) return { items, pair, line };
  const [ga, gb] = geos;
  const A = axisOf(ga), B = axisOf(gb);
  const pa = refPoint(ga), pb = refPoint(gb);
  if (!A || !B || !pa || !pb) return { items, pair, line };
  const name = (k: string) => (k === "plane" ? "Fläche" : k === "axis" ? "Achse" : "Kante");
  const main = (label: string, value: number, a: V3, b: V3) => { pair.push([label, mm(value)]); if (!line) line = { a, b, text: mm(value) }; };

  // Kreismittelpunkte direkt
  if (ga.t === "circle" && gb.t === "circle") main("Mittelpunkt zu Mittelpunkt", dist(ga.c, gb.c), ga.c, gb.c);

  if (A.kind === "plane" && B.kind === "plane") {
    if (parallel(A.d, B.d)) {
      const s = dot(sub(B.p, A.p), A.d);
      main("Abstand der Flächen (senkrecht)", Math.abs(s), B.p, sub(B.p, scale(A.d, s)));
      pair.push(["Lage", dot(A.d, B.d) < 0 ? "gegenüber (zeigen zueinander oder voneinander weg)" : "gleiche Richtung"]);
    } else pair.push(["Winkel zwischen den Flächen", deg(angle(A.d, B.d))]);
  } else if (A.kind === "plane" || B.kind === "plane") {
    const P = A.kind === "plane" ? A : B, O = A.kind === "plane" ? B : A, og = A.kind === "plane" ? gb : ga;
    const op = og.t === "line" ? scale(add(og.a, og.b), 0.5) : O.p;
    if (og.t === "circle" || perp(O.d, P.d)) {
      const s = dot(sub(op, P.p), P.d);
      const what = og.t === "circle" ? "Abstand Mittelpunkt zu Fläche" : O.kind === "axis" ? "Abstand Mittellinie zu Fläche" : "Abstand Kante zu Fläche";
      main(what, Math.abs(s), op, sub(op, scale(P.d, s)));
    }
    pair.push([`Winkel ${name(O.kind)} zu Fläche`, deg(90 - angle(O.d, P.d))]);
  } else {
    // Achse/Kante zu Achse/Kante
    if (parallel(A.d, B.d)) {
      const from = pb, to = foot(pb, A.p, norm(A.d));
      const lbl = A.kind === "axis" && B.kind === "axis" ? "Achsabstand (Mittellinien)" : `Abstand ${name(A.kind)} zu ${name(B.kind)}`;
      const d = ptLine(pb, A.p, norm(A.d));
      if (d < 1e-6) pair.push([lbl, "0 mm – liegen auf einer Linie"]);
      else main(lbl, d, from, to);
    } else {
      pair.push([`Winkel ${name(A.kind)} zu ${name(B.kind)}`, deg(angle(A.d, B.d))]);
      const n = norm(cross(A.d, B.d));
      const s = Math.abs(dot(sub(B.p, A.p), n));
      pair.push(["Kürzester Abstand der Linien", mm(s)]);
    }
  }
  const dd = sub(pb, pa);
  pair.push(["Abstand der Bezugspunkte", mm(len(dd))], ["ΔX / ΔY / ΔZ", `${fmt(dd[0], 2)} / ${fmt(dd[1], 2)} / ${fmt(dd[2], 2)} mm`]);
  if (!line) line = { a: pa, b: pb, text: mm(len(dd)) };
  return { items, pair, line };
}
