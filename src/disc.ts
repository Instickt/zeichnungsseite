/**
 * Scheibe (flaches Rundteil): Geometrie für Draufsicht und Schnitt, Prüfungen, Beschriftungen.
 * Alle Werte in mm, nur vom Nutzer. Fehlt etwas, wird es gemeldet und nicht gezeichnet –
 * es wird nichts ergänzt oder geschätzt.
 * Draufsicht: Mitte (0,0), y nach oben. Schnitt A–A: x = waagrechte Achse der Draufsicht, z = Höhe (0 = Unterseite).
 */
import polygonClipping, { type MultiPolygon, type Polygon } from "polygon-clipping";
import type { Disc, DiscEdge, DiscHoleCircle, Project } from "./model";
import type { Issue } from "./measure";
import { threadNominal } from "./measure";
import type { Point } from "./viewport";

export type DStyle = "thick" | "thin" | "hidden" | "center";
export type DShape =
  | { k: "circle"; c: Point; r: number; s: DStyle }
  | { k: "poly"; pts: Point[]; s: DStyle; closed?: boolean };

const EPS = 1e-6;
const rad = (deg: number) => (deg * Math.PI) / 180;

export const discThickness = (p: Project) => p.meta.thickness;

/** Abstand der Abflachung(en) von der Mitte (rechts bzw. rechts und links), sonst null. */
export function flatX(d: Disc): { right: number | null; left: number | null } {
  const f = d.flats;
  if (!f || f.size === null || d.outerDiameter === null) return { right: null, left: null };
  const R = d.outerDiameter / 2;
  const x = f.count === 2 ? f.size / 2 : f.size;
  if (!(x > 0 && x < R - EPS)) return { right: null, left: null };
  return { right: x, left: f.count === 2 ? x : null };
}

/** Außenumriss in der Draufsicht (Kreis, ggf. mit Abflachungen), um `inset` nach innen versetzt. */
export function outerOutline(d: Disc, inset = 0, n = 180): Point[] {
  if (d.outerDiameter === null) return [];
  const R = d.outerDiameter / 2 - inset;
  const { right, left } = flatX(d);
  const xr = right !== null ? right - inset : Infinity, xl = left !== null ? -(left - inset) : -Infinity;
  return Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    return { x: Math.min(xr, Math.max(xl, R * Math.cos(a))), y: R * Math.sin(a) };
  });
}

export function edgeSize(e: DiscEdge): number { return e.size ?? 0; }

/** Mittelpunkte der Bohrungen eines Lochkreises (nur wenn alle Lageangaben vorhanden sind). */
export function holeCenters(hc: DiscHoleCircle): Point[] {
  if (hc.pcd === null || hc.count === null || hc.startAngle === null) return [];
  const n = Math.round(hc.count);
  return Array.from({ length: n }, (_, i) => {
    const a = rad(hc.startAngle! + (360 * i) / n);
    return { x: (hc.pcd! / 2) * Math.cos(a), y: (hc.pcd! / 2) * Math.sin(a) };
  });
}

function arc(c: Point, r: number, from: number, to: number, n = 36): Point[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = rad(from + ((to - from) * i) / n);
    return { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) };
  });
}

/** Bohrungsumriss mit Passfedernut (oben, bei 90°). */
export function boreOutline(d: Disc): Point[] | null {
  const b = d.bore;
  if (!b || b.diameter === null) return null;
  const rb = b.diameter / 2;
  const kw = b.keyway;
  if (!kw || kw.width === null || kw.hubDim === null || !(kw.width < b.diameter) || !(kw.hubDim > b.diameter)) {
    return arc({ x: 0, y: 0 }, rb, 0, 360, 90).slice(0, -1);
  }
  const hw = kw.width / 2;
  const top = kw.hubDim - rb; // Nutgrund über der Mitte
  const a0 = (Math.asin(hw / rb) * 180) / Math.PI; // Winkel von der Senkrechten
  const yEdge = Math.sqrt(rb * rb - hw * hw);
  const pts = arc({ x: 0, y: 0 }, rb, 90 + a0, 450 - a0, 90);
  pts.push({ x: hw, y: yEdge }, { x: hw, y: top }, { x: -hw, y: top }, { x: -hw, y: yEdge });
  return pts;
}

/** Linien der Draufsicht (Weltkoordinaten). Gezeichnet wird nur, was vollständig angegeben ist. */
export function discTopView(d: Disc): DShape[] {
  const out: DShape[] = [];
  const R = d.outerDiameter !== null ? d.outerDiameter / 2 : null;
  if (R !== null) {
    out.push({ k: "poly", pts: outerOutline(d), s: "thick", closed: true });
    const ct = edgeSize(d.edgeTop);
    if (ct > 0 && ct < R) out.push({ k: "poly", pts: outerOutline(d, ct), s: "thick", closed: true });
  }
  const bo = boreOutline(d);
  if (bo) {
    out.push({ k: "poly", pts: bo, s: "thick", closed: true });
    const rb = d.bore!.diameter! / 2;
    const c = edgeSize(d.bore!.edgeTop);
    if (c > 0 && (R === null || rb + c < R)) out.push({ k: "circle", c: { x: 0, y: 0 }, r: rb + c, s: "thick" });
    const nom = d.bore!.thread ? threadNominal(d.bore!.thread.designation) : null;
    if (nom !== null && nom / 2 > rb) out.push({ k: "poly", pts: arc({ x: 0, y: 0 }, nom / 2, 100, 370), s: "thin" });
  }
  for (const st of d.steps) {
    if (st.inner === null || st.outer === null || st.depth === null || !(st.outer > st.inner)) continue;
    const s: DStyle = st.side === "top" ? "thick" : "hidden";
    for (const r of [st.inner / 2, st.outer / 2]) {
      if (r <= EPS || (R !== null && r >= R - EPS)) continue;
      if (bo && r <= d.bore!.diameter! / 2 + EPS) continue;
      out.push({ k: "circle", c: { x: 0, y: 0 }, r, s });
    }
  }
  for (const hc of d.holeCircles) {
    const centers = holeCenters(hc);
    if (hc.pcd !== null) out.push({ k: "circle", c: { x: 0, y: 0 }, r: hc.pcd / 2, s: "center" });
    if (hc.diameter === null) continue;
    const rh = hc.diameter / 2;
    const nom = hc.thread ? threadNominal(hc.thread.designation) : null;
    for (const c of centers) {
      out.push({ k: "circle", c, r: rh, s: "thick" });
      if (hc.sink?.diameter && hc.sink.diameter > hc.diameter) out.push({ k: "circle", c, r: hc.sink.diameter / 2, s: "thick" });
      if (nom !== null && nom / 2 > rh) out.push({ k: "poly", pts: arc(c, nom / 2, 100, 370, 24), s: "thin" });
      // kurzes Mittellinienkreuz je Bohrung
      const e = Math.max(rh, nom ? nom / 2 : 0, hc.sink?.diameter ? hc.sink.diameter / 2 : 0) + 2;
      const len = Math.hypot(c.x, c.y);
      const ux = len > EPS ? c.x / len : 1, uy = len > EPS ? c.y / len : 0;
      out.push({ k: "poly", pts: [{ x: c.x - ux * e, y: c.y - uy * e }, { x: c.x + ux * e, y: c.y + uy * e }], s: "center" });
    }
  }
  if (R !== null) {
    const e = R + 4;
    out.push({ k: "poly", pts: [{ x: -e, y: 0 }, { x: e, y: 0 }], s: "center" }, { k: "poly", pts: [{ x: 0, y: -e }, { x: 0, y: e }], s: "center" });
  }
  return out;
}

/* ---------------- Schnitt A–A ---------------- */

type Ring = [number, number][];
const rect = (x0: number, z0: number, x1: number, z1: number): Polygon => [[[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]]];
const poly = (pts: Point[]): Polygon => { const r: Ring = pts.map((p) => [p.x, p.y]); r.push(r[0]); return [r]; };

/** Ecke abtragen: Fase (Dreieck) oder Radius (Quadrat minus Viertelkreis). sx/sz = Richtung ins Material. */
function cornerCut(x: number, z: number, sx: number, sz: number, e: DiscEdge): Polygon | null {
  const c = e.size;
  if (c === null || c <= 0) return null;
  if (e.type === "chamfer") return poly([{ x, y: z }, { x: x + sx * c, y: z }, { x, y: z + sz * c }]);
  const cx = x + sx * c, cz = z + sz * c;
  const pts: Point[] = [{ x, y: z }];
  for (let i = 0; i <= 12; i++) {
    const a = (Math.PI / 2) * (i / 12);
    pts.push({ x: cx - sx * c * Math.sin(a), y: cz - sz * c * Math.cos(a) });
  }
  return poly(pts);
}

export interface DiscSection {
  /** Materialflächen (für Umriss und Schraffur) */
  material: MultiPolygon;
  /** zusätzliche Linien: Gewinde (schmal), Mittellinien */
  lines: DShape[];
  /** Ausdehnung in x (links/rechts) */
  xl: number;
  xr: number;
  t: number;
  holesRotated: boolean;
}

export function discSection(p: Project): DiscSection | null {
  const d = p.disc;
  const t = discThickness(p);
  if (d.outerDiameter === null || t === null) return null;
  const R = d.outerDiameter / 2;
  const { right, left } = flatX(d);
  const xr = right ?? R, xl = left ?? R;
  let mat: MultiPolygon = [rect(-xl, 0, xr, t)];
  const sub = (...ps: (Polygon | null)[]) => {
    const list = ps.filter((x): x is Polygon => !!x);
    if (list.length) mat = polygonClipping.difference(mat, ...list);
  };
  const lines: DShape[] = [];
  // Absätze (Ringflächen, gespiegelt)
  for (const st of d.steps) {
    if (st.inner === null || st.outer === null || st.depth === null || !(st.outer > st.inner) || !(st.depth < t)) continue;
    const ri = st.inner / 2, ro = Math.min(st.outer / 2, R + 1);
    const [z0, z1] = st.side === "top" ? [t - st.depth, t + 1] : [-1, st.depth];
    sub(rect(ri, z0, ro + (ro >= R - EPS ? 1 : 0), z1), rect(-ro - (ro >= R - EPS ? 1 : 0), z0, -ri, z1));
  }
  // Außenkanten (auf der tatsächlichen Höhe nach den Absätzen)
  const topAt = (x: number) => { let z = t; for (const st of d.steps) if (st.side === "top" && st.inner !== null && st.outer !== null && st.depth !== null && Math.abs(x) >= st.inner / 2 - EPS && Math.abs(x) <= st.outer / 2 + EPS) z = Math.min(z, t - st.depth); return z; };
  const botAt = (x: number) => { let z = 0; for (const st of d.steps) if (st.side === "bottom" && st.inner !== null && st.outer !== null && st.depth !== null && Math.abs(x) >= st.inner / 2 - EPS && Math.abs(x) <= st.outer / 2 + EPS) z = Math.max(z, st.depth); return z; };
  sub(cornerCut(xr, topAt(xr), -1, -1, d.edgeTop), cornerCut(-xl, topAt(-xl), 1, -1, d.edgeTop), cornerCut(xr, botAt(xr), -1, 1, d.edgeBottom), cornerCut(-xl, botAt(-xl), 1, 1, d.edgeBottom));
  // Bohrung
  const b = d.bore;
  if (b && b.diameter !== null && b.diameter < d.outerDiameter) {
    const rb = b.diameter / 2;
    sub(rect(-rb, -1, rb, t + 1));
    sub(cornerCut(rb, topAt(rb + EPS), 1, -1, b.edgeTop), cornerCut(-rb, topAt(-rb - EPS), -1, -1, b.edgeTop), cornerCut(rb, botAt(rb + EPS), 1, 1, b.edgeBottom), cornerCut(-rb, botAt(-rb - EPS), -1, 1, b.edgeBottom));
    const nom = b.thread ? threadNominal(b.thread.designation) : null;
    if (nom !== null && nom / 2 > rb) for (const s of [-1, 1]) lines.push({ k: "poly", pts: [{ x: (s * nom) / 2, y: 0 }, { x: (s * nom) / 2, y: t }], s: "thin" });
    lines.push({ k: "poly", pts: [{ x: 0, y: -3 }, { x: 0, y: t + 3 }], s: "center" });
  }
  // Lochkreis-Bohrungen: in die Schnittebene gedreht (bei ±Lochkreisradius)
  let holesRotated = false;
  for (const hc of d.holeCircles) {
    if (hc.pcd === null || hc.diameter === null || hc.count === null) continue;
    const rp = hc.pcd / 2, rh = hc.diameter / 2;
    const xs = hc.count === 1 ? [rp] : [-rp, rp];
    holesRotated = true;
    const blind = hc.depthType === "blind";
    if (blind && hc.depth === null) continue;
    const z0 = blind ? t - Math.min(hc.depth!, t) : -1;
    for (const x of xs) {
      const cut: Polygon[] = [rect(x - rh, z0, x + rh, t + 1)];
      // Bohrspitze 118° bei Sacklöchern
      if (blind) cut.push(poly([{ x: x - rh, y: z0 + EPS }, { x: x + rh, y: z0 + EPS }, { x, y: z0 - rh / Math.tan(rad(59)) }]));
      const sk = hc.sink;
      if (sk?.type === "flat" && sk.diameter !== null && sk.depth !== null && sk.diameter > hc.diameter) cut.push(rect(x - sk.diameter / 2, t - sk.depth, x + sk.diameter / 2, t + 1));
      if (sk?.type === "cone" && sk.diameter !== null && sk.angle !== null && sk.diameter > hc.diameter) {
        const h = (sk.diameter / 2 - rh) / Math.tan(rad(sk.angle / 2));
        cut.push(poly([{ x: x - sk.diameter / 2, y: t + EPS }, { x: x + sk.diameter / 2, y: t + EPS }, { x: x + rh, y: t - h }, { x: x - rh, y: t - h }]));
      }
      sub(...cut);
      const nom = hc.thread ? threadNominal(hc.thread.designation) : null;
      if (nom !== null && nom / 2 > rh) {
        const td = blind ? (hc.thread!.depth !== null ? Math.min(hc.thread!.depth, t) : null) : t;
        if (td !== null) for (const s of [-1, 1]) lines.push({ k: "poly", pts: [{ x: x + (s * nom) / 2, y: t }, { x: x + (s * nom) / 2, y: t - td }], s: "thin" });
      }
      lines.push({ k: "poly", pts: [{ x, y: -2 }, { x, y: t + 2 }], s: "center" });
    }
  }
  return { material: mat, lines, xl, xr, t, holesRotated };
}

/* ---------------- Beschriftungen ---------------- */

export function holeCircleCallout(hc: DiscHoleCircle, f: (mm: number) => string): string[] {
  const lines: string[] = [];
  const n = hc.count !== null ? `${Math.round(hc.count)} × ` : "";
  const depth = hc.depthType === "blind" && hc.depth !== null ? ` tief ${f(hc.depth)}` : "";
  if (hc.thread?.designation.trim()) {
    const td = hc.depthType === "blind" ? (hc.thread.depth !== null ? ` Gewindetiefe ${f(hc.thread.depth)}` : "") : " durchgehend";
    lines.push(`${n}${hc.thread.designation.trim()}${td}`);
    if (hc.diameter !== null) lines.push(`Kernloch Ø${f(hc.diameter)}${depth}`);
  } else if (hc.diameter !== null) lines.push(`${n}Ø${f(hc.diameter)}${depth || (hc.depthType === "through" ? " durchgehend" : "")}`);
  const sk = hc.sink;
  if (sk?.type === "flat" && sk.diameter !== null) lines.push(`Flachsenkung Ø${f(sk.diameter)}${sk.depth !== null ? ` tief ${f(sk.depth)}` : ""}`);
  if (sk?.type === "cone" && sk.diameter !== null) lines.push(`Kegelsenkung Ø${f(sk.diameter)}${sk.angle !== null ? ` × ${f(sk.angle)}°` : ""}`);
  if (hc.pcd !== null) lines.push(`auf Lochkreis Ø${f(hc.pcd)}`);
  if (hc.count !== null && hc.count > 1) lines.push(`gleichmäßig verteilt (${f(360 / Math.round(hc.count))}°)`);
  if (hc.startAngle !== null) lines.push(`1. Bohrung bei ${f(hc.startAngle)}°`);
  return lines;
}

export function edgeText(e: DiscEdge, f: (mm: number) => string): string {
  return e.size === null ? "" : e.type === "radius" ? `R${f(e.size)}` : `Fase ${f(e.size)} × 45°`;
}

/* ---------------- Prüfung ---------------- */

export function discIssues(p: Project, fmt: (mm: number) => string): Issue[] {
  const d = p.disc;
  const t = p.meta.thickness;
  const out: Issue[] = [];
  const miss = (text: string, field?: string) => out.push({ level: "missing", text, field });
  const warn = (text: string, field?: string) => out.push({ level: "warning", text, field });
  if (d.outerDiameter === null) miss("Scheibe: Außendurchmesser fehlt", "dc-D");
  if (t === null) miss("Dicke der Scheibe fehlt", "dc-t");
  const D = d.outerDiameter, R = D !== null ? D / 2 : null;
  const edgeCheck = (e: DiscEdge, label: string, field: string, limit: number | null) => {
    if (e.size === null || limit === null) return;
    if (e.size >= limit - EPS) warn(`${label}: ${e.type === "radius" ? "Radius" : "Fase"} ${fmt(e.size)} ist zu groß`, field);
  };
  if (t !== null) {
    const sum = edgeSize(d.edgeTop) + edgeSize(d.edgeBottom);
    if (sum > t + EPS) warn("Scheibe: Kanten oben und unten zusammen größer als die Dicke", "dc-et");
    edgeCheck(d.edgeTop, "Außenkante oben", "dc-et", t);
    edgeCheck(d.edgeBottom, "Außenkante unten", "dc-eb", t);
  }
  const fl = d.flats;
  if (fl) {
    if (fl.size === null) miss(fl.count === 2 ? "Abflachung: Schlüsselweite fehlt" : "Abflachung: Abstand Mitte–Fläche fehlt", "dc-fl");
    else if (D !== null && (fl.count === 2 ? fl.size >= D - EPS : fl.size >= D / 2 - EPS)) warn("Abflachung liegt außerhalb der Scheibe", "dc-fl");
  }
  const b = d.bore;
  if (b) {
    if (b.diameter === null) miss("Bohrung: Durchmesser fehlt", "dc-bd");
    else if (D !== null && b.diameter >= D - EPS) warn("Bohrung ist nicht kleiner als der Außendurchmesser", "dc-bd");
    if (b.thread) {
      const nom = threadNominal(b.thread.designation);
      if (!b.thread.designation.trim()) miss("Bohrung: Gewindebezeichnung fehlt", "dc-btd");
      else if (nom !== null && b.diameter !== null && nom <= b.diameter) warn(`Bohrung: Gewinde ${b.thread.designation.trim()} passt nicht zum Kernloch Ø${fmt(b.diameter)}`, "dc-btd");
    }
    if (b.keyway) {
      if (b.keyway.width === null) miss("Passfedernut: Breite fehlt", "dc-kw");
      if (b.keyway.hubDim === null) miss("Passfedernut: Maß Bohrung + Nuttiefe (d + t2) fehlt", "dc-kh");
      if (b.diameter !== null && b.keyway.width !== null && b.keyway.width >= b.diameter) warn("Passfedernut ist breiter als die Bohrung", "dc-kw");
      if (b.diameter !== null && b.keyway.hubDim !== null && b.keyway.hubDim <= b.diameter) warn("Passfedernut: d + t2 muss größer als der Bohrungsdurchmesser sein", "dc-kh");
      if (R !== null && b.diameter !== null && b.keyway.hubDim !== null && b.keyway.hubDim - b.diameter / 2 >= R - EPS) warn("Passfedernut reicht bis an den Außenrand", "dc-kh");
    }
    if (t !== null) {
      edgeCheck(b.edgeTop, "Bohrungskante oben", "dc-bet", t);
      edgeCheck(b.edgeBottom, "Bohrungskante unten", "dc-beb", t);
    }
  }
  d.holeCircles.forEach((hc, i) => {
    const L = d.holeCircles.length > 1 ? `Lochkreis ${i + 1}` : "Lochkreis";
    const f = (k: string) => `dc-h${i}-${k}`;
    if (hc.pcd === null) miss(`${L}: Lochkreisdurchmesser fehlt`, f("pcd"));
    if (hc.count === null) miss(`${L}: Anzahl der Bohrungen fehlt`, f("n"));
    else if (!(Number.isInteger(hc.count) && hc.count >= 1)) warn(`${L}: Anzahl muss eine ganze Zahl ab 1 sein`, f("n"));
    if (hc.diameter === null) miss(`${L}: Bohrungsdurchmesser fehlt`, f("d"));
    if (hc.startAngle === null) miss(`${L}: Winkellage der ersten Bohrung fehlt`, f("a"));
    if (hc.depthType === "blind") {
      if (hc.depth === null) miss(`${L}: Bohrtiefe fehlt`, f("depth"));
      else if (t !== null && hc.depth >= t - EPS) warn(`${L}: Bohrtiefe ist nicht kleiner als die Dicke – dann besser „durchgehend“`, f("depth"));
    }
    if (hc.thread) {
      if (!hc.thread.designation.trim()) miss(`${L}: Gewindebezeichnung fehlt`, f("td"));
      if (hc.depthType === "blind" && hc.thread.depth === null) miss(`${L}: Gewindetiefe fehlt`, f("tdepth"));
      const nom = threadNominal(hc.thread.designation);
      if (nom !== null && hc.diameter !== null && nom <= hc.diameter) warn(`${L}: Gewinde ${hc.thread.designation.trim()} passt nicht zum Kernloch Ø${fmt(hc.diameter)}`, f("td"));
    }
    if (hc.sink) {
      if (hc.sink.diameter === null) miss(`${L}: Senkdurchmesser fehlt`, f("sd"));
      else if (hc.diameter !== null && hc.sink.diameter <= hc.diameter) warn(`${L}: Senkung muss größer als die Bohrung sein`, f("sd"));
      if (hc.sink.type === "flat" && hc.sink.depth === null) miss(`${L}: Senktiefe fehlt`, f("sdepth"));
      if (hc.sink.type === "cone" && hc.sink.angle === null) miss(`${L}: Senkwinkel fehlt`, f("sangle"));
    }
    if (hc.pcd !== null && hc.diameter !== null) {
      const outerR = Math.max(hc.diameter, hc.sink?.diameter ?? 0) / 2;
      if (R !== null && hc.pcd / 2 + outerR > R + EPS) warn(`${L}: Bohrungen ragen über den Außenrand`, f("pcd"));
      if (b?.diameter != null && hc.pcd / 2 - outerR < b.diameter / 2 - EPS) warn(`${L}: Bohrungen schneiden die Mittelbohrung`, f("pcd"));
      if (hc.count !== null && hc.count > 1 && hc.pcd * Math.sin(Math.PI / Math.round(hc.count)) < 2 * outerR - EPS) warn(`${L}: Bohrungen überschneiden sich`, f("n"));
      const { right, left } = flatX(d);
      if (hc.count !== null && hc.startAngle !== null && (right !== null || left !== null)) {
        if (holeCenters(hc).some((c) => (right !== null && c.x + outerR > right + EPS) || (left !== null && c.x - outerR < -left - EPS))) warn(`${L}: Bohrungen schneiden die Abflachung`, f("a"));
      }
    }
  });
  d.steps.forEach((st, i) => {
    const L = `Absatz ${i + 1} (${st.side === "top" ? "Oberseite" : "Unterseite"})`;
    const f = (k: string) => `dc-s${i}-${k}`;
    if (st.inner === null) miss(`${L}: Ø innen fehlt (0 = ab Mitte)`, f("i"));
    if (st.outer === null) miss(`${L}: Ø außen fehlt`, f("o"));
    if (st.depth === null) miss(`${L}: Tiefe fehlt`, f("t"));
    if (st.inner !== null && st.outer !== null && st.outer <= st.inner) warn(`${L}: Ø außen muss größer als Ø innen sein`, f("o"));
    if (D !== null && st.outer !== null && st.outer > D + EPS) warn(`${L}: Ø außen ist größer als die Scheibe`, f("o"));
    if (t !== null && st.depth !== null && st.depth >= t - EPS) warn(`${L}: Tiefe ist nicht kleiner als die Dicke`, f("t"));
  });
  return out;
}

export function discComplete(p: Project): boolean {
  return p.disc.outerDiameter !== null && p.meta.thickness !== null;
}

/** Lage des Schnitts A–A auf der Zeichenfläche: links beginnt er so weit rechts neben der Draufsicht. */
export function sectionOffset(d: Disc, sec: DiscSection | null): number {
  const R = (d.outerDiameter ?? 100) / 2;
  return R + Math.max(20, R * 0.35) + (sec ? 0 : 0);
}
