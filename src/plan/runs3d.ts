/**
 * Leitungen räumlich: Lage jeder Rohrleitung und jedes Kanals in 3D (mm, z = Höhe).
 * Gemeinsam genutzt von der 3D-Ansicht, der 3D-Seite im Export und der Suche nach Wand- und Deckendurchgängen.
 * Fehlen Maße, gilt die Platzhaltergröße wie in der Draufsicht (nur Darstellung, kein Maß).
 */
import type { Point } from "../viewport";
import { PLACEHOLDER_PIPE_MM, ductPlaceholder, polylineLength } from "./elements";
import { levelOfElement, riserOf } from "./levels";
import { ridersOf } from "./trunk";
import type { Duct, PlanPage, Pipe } from "./model";

/** Abstand der Begleitleitungen nebeneinander (mm, nur Darstellung) */
export const LANE_MM = 70;

export function offsetWorld(P: Point[], d: number): Point[] {
  if (!d || P.length < 2) return P;
  const nrm = (a: Point, b: Point) => { const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: -(b.y - a.y) / l, y: (b.x - a.x) / l }; };
  return P.map((p, i) => {
    const n1 = i > 0 ? nrm(P[i - 1], p) : null, n2 = i < P.length - 1 ? nrm(p, P[i + 1]) : null;
    if (!n1) return { x: p.x + n2!.x * d, y: p.y + n2!.y * d };
    if (!n2) return { x: p.x + n1.x * d, y: p.y + n1.y * d };
    const mx = n1.x + n2.x, my = n1.y + n2.y, ml = Math.hypot(mx, my) || 1;
    const cos = (mx / ml) * n1.x + (my / ml) * n1.y;
    const k = d / Math.max(cos, 0.3);
    return { x: p.x + (mx / ml) * k, y: p.y + (my / ml) * k };
  });
}

export interface LineShape { round: boolean; w: number; h: number }

export function lineShape(e: Pipe | Duct): LineShape {
  if (e.type === "pipe") { const d = e.diameter ?? (e.kind === "elektro" ? 14 : PLACEHOLDER_PIPE_MM); return { round: true, w: d, h: d }; }
  if (e.shape === "round" && e.medium !== "kabel") { const d = e.diameter ?? ductPlaceholder(e); return { round: true, w: d, h: d }; }
  const w = e.width ?? ductPlaceholder(e);
  return { round: false, w, h: e.height ?? (e.medium === "kabel" ? 60 : w) };
}

/** Höhe der Achse über Null: Kanäle liegen mit der Unterkante auf der Ebene, Rohre knapp darüber. */
export function lineZ(page: PlanPage, e: Pipe | Duct): number {
  const sh = lineShape(e);
  return levelOfElement(page, e).height + (e.type === "duct" ? sh.h / 2 : sh.w / 2 + 2);
}

export interface Pt3 { x: number; y: number; z: number }
export interface LineRun {
  line: Pipe | Duct;
  shape: LineShape;
  /** waagrechte Punkte auf ihrer Ebene, bei einer Fortsetzung vorne das senkrechte Stück */
  points: Pt3[];
  /** senkrechtes Stück zur fortgesetzten Leitung (falls vorhanden) */
  riser: [Pt3, Pt3] | null;
  /** Stück neben einer anderen Leitung (gemeinsame Strecke zum Außengerät): diese andere Leitung */
  shared?: Pipe | Duct;
}

export function lineRuns(page: PlanPage, visible: (e: Pipe | Duct) => boolean = () => true): LineRun[] {
  const out: LineRun[] = [];
  for (const e of page.elements) {
    if ((e.type !== "pipe" && e.type !== "duct") || !visible(e)) continue;
    // eingetragene Höhen gelten für die Achse, dazwischen gleichmäßig; ohne Eintrag liegt die Leitung auf ihrer Ebene
    const { start, end } = e.heights;
    const n = e.points.length - 1, zs = start ?? end ?? lineZ(page, e), ze = end ?? start ?? zs, total = polylineLength(e.points);
    // senkrechtes Stück (Aufmaß): in der Draufsicht ohne Länge, dann zählt die Reihenfolge der Punkte
    const P = offsetWorld(e.points, (e.lane ?? 0) * LANE_MM).map((q, i) => ({ x: q.x, y: q.y, z: zs + (ze - zs) * (total > 1 ? polylineLength(e.points.slice(0, i + 1)) / total : i / n) }));
    const r = riserOf(page, e);
    let riser: [Pt3, Pt3] | null = null;
    if (r) {
      const h = e.join!.atStart ? r.from.heights.start : r.from.heights.end;
      riser = [{ x: P[0].x, y: P[0].y, z: h ?? lineZ(page, r.from) }, { x: P[0].x, y: P[0].y, z: zs }];
    }
    out.push({ line: e, shape: lineShape(e), points: P, riser });
  }
  // Eigene Leitungen auf der gemeinsamen Strecke: jedes Paket liegt neben der Leitung, der es folgt
  const packs: string[] = [];
  for (const { line, route } of ridersOf(page)) {
    if (!visible(line)) continue;
    const key = line.bundle ?? line.id;
    if (!packs.includes(key)) packs.push(key);
    route.legs.forEach((leg) => {
      if (leg.points.length < 2) return;
      const h = leg.line, lanes = page.elements.reduce((n, x) => ((x.type === "pipe" || x.type === "duct") && h.bundle && x.bundle === h.bundle ? Math.max(n, x.lane ?? 0) : n), 0);
      const { start, end } = h.heights, zs = start ?? end ?? lineZ(page, h), ze = end ?? start ?? zs, up = leg.points[0].f < leg.points[leg.points.length - 1].f ? 1 : -1;
      const P = offsetWorld(leg.points, up * Math.min(380, (lanes + 1 + packs.indexOf(key)) * LANE_MM)).map((q, i) => ({ x: q.x, y: q.y, z: zs + (ze - zs) * leg.points[i].f }));
      const r = route.risers.includes(h) ? riserOf(page, h) : null, foot = up > 0 ? P[0] : P[P.length - 1];
      out.push({ line, shape: lineShape(line), points: P, riser: r ? [{ x: foot.x, y: foot.y, z: (h.join!.atStart ? r.from.heights.start : r.from.heights.end) ?? lineZ(page, r.from) }, { x: foot.x, y: foot.y, z: zs }] : null, shared: h });
    });
  }
  return out;
}
