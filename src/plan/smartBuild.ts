/** Smart Assistent: aus den bestätigten Wegen richtige Leitungen machen (mit Höhensprung, Begleitleitungen und gemeinsamer Strecke). */
import type { Point } from "../viewport";
import { makePipe } from "./elements";
import { addCompanions, markTwins } from "./mouseMenu";
import { type Duct, type Pipe, type PlanProject } from "./model";
import { levelsOf } from "./levels";
import { growOutdoor } from "./trunk";
import { nearestOn } from "./network";

export interface SmartWay {
  unit: string;
  /** vom Innengerät zum Außengerät bzw. bis zur Leitung, neben der es weitergeht */
  points: Point[];
  /** läuft ab dem letzten Punkt neben dem ersten Weg weiter */
  joins: boolean;
  /** Höhe der Leitung am Innengerät (mm); null = offen */
  height: number | null;
  /** Stelle des Höhensprungs: Weglänge ab dem Innengerät (mm) */
  jump: number | null;
}
export interface SmartPlan { out: string; height: number | null; ways: SmartWay[]; twin: boolean; cond: boolean; elec: boolean; duct: boolean; level?: string }

const d2 = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
export const lengthOf = (P: Point[]): number => P.reduce((s, p, i) => s + (i ? d2(P[i - 1], p) : 0), 0);
/** Linienzug an einer Weglänge teilen */
export function cutAt(P: Point[], s: number): { a: Point[]; b: Point[]; at: Point } {
  let k = Math.max(0, Math.min(lengthOf(P), s));
  for (let i = 1; i < P.length; i++) {
    const l = d2(P[i - 1], P[i]);
    if (k <= l + 1e-6) { const t = l ? k / l : 0, at = { x: P[i - 1].x + (P[i].x - P[i - 1].x) * t, y: P[i - 1].y + (P[i].y - P[i - 1].y) * t }, clean = (Q: Point[]) => Q.filter((q, j) => !j || d2(q, Q[j - 1]) > 1); return { at, a: clean([...P.slice(0, i), at]), b: clean([at, ...P.slice(i)]) }; }
    k -= l;
  }
  const at = P[P.length - 1];
  return { a: P, b: [at], at };
}
/** Teil des ersten Wegs, neben dem andere mitlaufen können: bis zum Höhensprung */
export const trunkOf = (w: SmartWay, out: number | null): Point[] => (w.jump !== null && w.height !== null && out !== null && w.height !== out ? cutAt(w.points, w.jump).a : w.points);
/** Länge eines Wegs bis zum Außengerät mit senkrechten Stücken und gemeinsamer Strecke (mm) */
export function wayLength(p: Pick<SmartPlan, "ways" | "height">, w: SmartWay): number {
  const rise = w.height !== null && p.height !== null ? Math.abs(w.height - p.height) : 0;
  if (!w.joins) return lengthOf(w.points) + rise;
  const first = p.ways[0], end = w.points[w.points.length - 1], n = nearestOn(end, first.points), up = w.height !== null && first.height !== null ? Math.abs(w.height - first.height) : 0;
  return lengthOf(w.points) + up + lengthOf([n.at, ...first.points.slice(n.seg + 1)]) + (first.height !== null && p.height !== null ? Math.abs(first.height - p.height) : 0);
}

/** Leitungen in das aktive Blatt legen; gibt die Hauptleitung je Innengerät zurück */
export function buildSmart(p: PlanProject, plan: SmartPlan, sized: <T extends Pipe | Duct>(e: T) => T = (e) => e): string[] {
  const pg = p.pages.find((x) => x.id === p.activePageId)!, mains: string[] = [];
  // eingegeben wird ab dem Boden der Ebene, an der Leitung steht die Höhe im Gebäude
  const floor = (plan.level ? levelsOf(pg).find((l) => l.id === plan.level)?.height : undefined) ?? 0, up = (z: number | null): number | null => (z === null ? null : z + floor);
  let host: string | null = null, hostHeight: number | null = null;
  for (const w of plan.ways) {
    const known = w.height !== null && plan.height !== null, run: number | null = w.joins && hostHeight !== null ? hostHeight : w.height, parts: Pipe[] = [];
    const add = (points: Point[], a: number | null, b: number | null): void => {
      const q = sized(makePipe(points.map((x) => ({ ...x })), "kaelte-saug")), prev = parts[parts.length - 1];
      if (plan.level) q.level = plan.level;
      q.heights.start = up(a); q.heights.end = up(b);
      if (a !== b) q.slope = true;
      if (prev) q.join = { id: prev.id, atStart: false };
      parts.push(q);
    };
    const upright = (at: Point, a: number, b: number): void => add([at, at], a, b);
    if (w.joins && host) {
      if (known && run !== w.height) upright(w.points[0], w.height!, run!);
      add(w.points, known ? run : null, known ? run : null);
      parts[parts.length - 1].along = { id: host, atStart: false, toStart: false };
    } else if (known && w.height !== plan.height) {
      const c = cutAt(w.points, w.jump ?? 0);
      if (lengthOf(c.a) > 1) add(c.a, w.height, w.height);
      upright(c.at, w.height!, plan.height!);
      if (lengthOf(c.b) > 1) add(c.b, plan.height, plan.height);
    } else add(w.points, known ? w.height : null, known ? w.height : null);
    parts[0].deviceId = w.unit;
    if (!(w.joins && host)) parts[parts.length - 1].endDeviceId = plan.out;
    pg.elements.push(...parts);
    addCompanions(p, parts[0].id, "kaelte-fluessig", { second: true, refr: false, duct: plan.duct, cond: plan.cond, elec: plan.elec }, sized);
    // was mitläuft, liegt auf der gleichen Höhe wie die Leitung
    for (const e of parts) for (const x of pg.elements) if ((x.type === "pipe" || x.type === "duct") && x !== e && x.bundle && x.bundle === e.bundle) x.heights = { ...e.heights };
    markTwins(p, parts[0].id, plan.twin);
    if (!host) { host = parts[0].id; hostHeight = w.height; }
    mains.push(parts[0].id);
  }
  for (const l of ["rohre", "kondensat", "elektro", "kanaele"] as const) pg.layers[l] = { visible: true, locked: false };
  growOutdoor(pg);
  return mains;
}
