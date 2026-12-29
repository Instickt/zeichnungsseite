/** Smart Assistent: aus den bestätigten Wegen richtige Leitungen machen (mit Höhensprung, Begleitleitungen und gemeinsamer Strecke). */
import type { Point } from "../viewport";
import { makePipe, makePipeFitting } from "./elements";
import { addCompanions, markTwins } from "./mouseMenu";
import { type Duct, type Pipe, type PipeKind, type PlanProject } from "./model";
import { levelsOf } from "./levels";
import { growOutdoor } from "./trunk";
import { nearestOn } from "./network";
import { pointInPolygon } from "./polygon";
import { smartRoute, type RouteInput } from "./smartRoute";
import { GAP, VRV_MM, moveEnd, planVrv, spreadOn, type Pipes, type VrvResult, type VrvSeries } from "./vrv";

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
  /** schräg statt senkrecht: So weit läuft die Leitung dabei weiter (mm in der Draufsicht) */
  run?: number;
}
/** Neigung in Grad zur Waagrechten aus Höhe und Weg, und zurück */
export const angleOf = (rise: number, run: number): number => (Math.atan2(Math.abs(rise), run) * 180) / Math.PI;
export const runOf = (rise: number, angle: number): number => (angle >= 89.95 ? 0 : Math.abs(rise) / Math.tan((angle * Math.PI) / 180));
/** Höhensprung auf dem Weg: die schrägen Stücke (an Ecken geteilt) oder ein senkrechtes */
export function dropOf(w: SmartWay, out: number): { points: Point[]; z0: number; z1: number }[] {
  const c = cutAt(w.points, w.jump ?? 0), z = w.height!;
  if (!w.run) return [{ points: [c.at, c.at], z0: z, z1: out }];
  const P = cutAt(c.b, w.run).a, all = lengthOf(P), res: { points: Point[]; z0: number; z1: number }[] = [];
  let s = 0;
  for (let i = 1; i < P.length; i++) { const l = d2(P[i - 1], P[i]), a = z + ((out - z) * s) / all; s += l; res.push({ points: [P[i - 1], P[i]], z0: a, z1: i === P.length - 1 ? out : z + ((out - z) * s) / all }); }
  return res;
}
/** Mehrlänge durch den Höhensprung gegenüber der Draufsicht */
const extraOf = (w: SmartWay, out: number | null): number => { const d = w.height !== null && out !== null ? Math.abs(w.height - out) : 0; return w.run ? Math.hypot(w.run, d) - w.run : d; };
export interface SmartPlan { out: string; height: number | null; ways: SmartWay[]; twin: boolean; cond: boolean; elec: boolean; duct: boolean; level?: string; vrv?: VrvChoice;
  /** Freihand: Art der Leitung; `solo` = nur dieses eine Rohr, `second` = das zweite Kältemittelrohr doch dazu */
  pipe?: PipeKind; solo?: boolean; second?: boolean;
  /** Freihand: hängt mit dem Anfang an dieser Leitung */
  join?: { id: string; atStart: boolean } }
/** VRV: der erste Weg ist der Hauptstrang, alle anderen gehen mit einem Abzweiger davon ab */
export interface VrvChoice { series: VrvSeries | null; hp: number | null; index: Record<string, number | null> }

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
  if (!w.joins) return lengthOf(w.points) + extraOf(w, p.height);
  const first = p.ways[0], end = w.points[w.points.length - 1], n = nearestOn(end, first.points), up = w.height !== null && first.height !== null ? Math.abs(w.height - first.height) : 0;
  return lengthOf(w.points) + up + lengthOf([n.at, ...first.points.slice(n.seg + 1)]) + extraOf(first, p.height);
}

/** VRV: Abzweiger mit Abstand auf den Hauptstrang setzen, Größen und Grenzen dazu */
export function vrvOf(plan: SmartPlan): { ways: SmartWay[]; at: number[]; result: VrvResult } {
  const [first, ...rest] = plan.ways, v = plan.vrv!, rise = first.height !== null && plan.height !== null ? Math.abs(first.height - plan.height) : 0, end = rise ? first.jump ?? 0 : lengthOf(first.points);
  const P = first.points, corners = P.map((_, i) => lengthOf(P.slice(0, i + 1))).slice(1, -1);
  const at = spreadOn(rest.map((w) => {
    const Q = w.points, e = Q[Q.length - 1], v = Q[Q.length - 2] ?? e, n = nearestOn(e, P), upright = Math.abs(v.x - e.x) < 1;
    // genau an einer Ecke zählt das Stück, auf das der Abgang quer trifft
    const cross = (i: number) => i >= 0 && i < P.length - 1 && (Math.abs(P[i].x - P[i + 1].x) < 1) !== upright;
    const seg = !cross(n.seg) && d2(n.at, P[n.seg + 1]) < 1 && cross(n.seg + 1) ? n.seg + 1 : !cross(n.seg) && d2(n.at, P[n.seg]) < 1 && cross(n.seg - 1) ? n.seg - 1 : n.seg;
    return { at: lengthOf([...P.slice(0, n.seg + 1), n.at]), seg };
  }), corners, end);
  const ways = [first, ...rest.map((w, i) => ({ ...w, joins: true, jump: null, points: moveEnd(w.points, cutAt(first.points, at[i]).at) }))];
  const own = (w: SmartWay): number => lengthOf(w.points) + (w.height !== null && first.height !== null ? Math.abs(w.height - first.height) : 0);
  const result = planVrv({ series: v.series, hp: v.hp, main: lengthOf(first.points), rise: extraOf(first, plan.height), height: plan.height, units: ways.map((w, i) => ({ id: w.unit, index: v.index[w.unit] ?? null, at: i ? at[i - 1] : 0, own: i ? own(w) : 0, height: w.height })) });
  return { ways, at, result };
}

/** Weg eines Innengeräts zum Hauptstrang. Sitzt dort schon ein Abzweiger, ein Gerät (`onUnit`), eine Ecke oder eine Wand, geht es zur nächsten freien Stelle; null = kein Platz */
export function vrvBranch(o: Omit<RouteInput, "to" | "trunk" | "mustJoin">, main: Point[], end: number, others: Point[], onUnit: (p: Point) => boolean = () => false): Point[] | null {
  const posOf = (p: Point): number => { const n = nearestOn(p, main); return lengthOf([...main.slice(0, n.seg + 1), n.at]); }, taken = others.map(posOf), corners = main.map((_, i) => lengthOf(main.slice(0, i + 1))).slice(1, -1);
  const r = smartRoute({ ...o, to: main[main.length - 1], trunk: cutAt(main, end).a, mustJoin: true });
  if (!r) return null;
  // hängt das Gerät direkt am Strang, sitzt der Abzweiger gleich daneben
  const beside = nearestOn(o.from, main).dist <= o.clear, want = beside ? posOf(o.from) + GAP / 2 : posOf(r.points[r.points.length - 1]);
  const free = (s: number): boolean => s >= GAP - 1 && s <= end - GAP + 1 && taken.every((t) => Math.abs(t - s) >= GAP - 1) && corners.every((c) => Math.abs(c - s) >= GAP / 2 - 1)
    && ![-100, 0, 100].some((d) => onUnit(cutAt(main, s + d).at)) && [-200, 0, 200].every((d) => { const p = cutAt(main, s + d).at; return !o.walls.some((w) => pointInPolygon(p, w.P)); });
  if (!beside && free(want)) return r.points;
  const spots: number[] = beside && free(want) ? [want] : [];
  for (let s = GAP; s <= end - GAP + 1; s += 50) if (free(s)) spots.push(s);
  for (const t of taken) for (const s of [t - GAP, t + GAP]) if (free(s)) spots.push(s);
  spots.sort((a, b) => Math.abs(a - want) - Math.abs(b - want));
  let last = -1e9, tries = 0;
  for (const s of spots) {
    if (tries && Math.abs(s - last) < 100) continue;
    if (++tries > 24) break;
    last = s;
    const to = cutAt(main, s).at, q = smartRoute({ ...o, to });
    if (!q) continue;
    if (beside) return q.points;
    // quer auf den Strang und vorher nirgends auf ihm
    const P = q.points, all = lengthOf(P), v = P[P.length - 2], n = nearestOn(to, main), alongX = Math.abs(main[n.seg].y - main[n.seg + 1].y) < 1;
    if (alongX !== Math.abs(v.x - to.x) < 1) continue;
    let clear = true;
    for (let k = 0; k < all - 50 && clear; k += 50) clear = nearestOn(cutAt(P, k).at, main).dist > 1;
    if (clear) return P;
  }
  return null;
}

/** Leitungen in das aktive Blatt legen; gibt die Hauptleitung je Innengerät zurück */
export function buildSmart(p: PlanProject, plan: SmartPlan, sized: <T extends Pipe | Duct>(e: T) => T = (e) => e): string[] {
  const pg = p.pages.find((x) => x.id === p.activePageId)!, mains: string[] = [];
  // eingegeben wird ab dem Boden der Ebene, an der Leitung steht die Höhe im Gebäude
  const floor = (plan.level ? levelsOf(pg).find((l) => l.id === plan.level)?.height : undefined) ?? 0, up = (z: number | null): number | null => (z === null ? null : z + floor);
  let host: string | null = null, hostHeight: number | null = null;
  const vrv = plan.vrv ? vrvOf(plan) : null, ways = vrv?.ways ?? plan.ways;
  for (const w of ways) {
    const known = w.height !== null && plan.height !== null, run: number | null = w.joins && hostHeight !== null ? hostHeight : w.height, parts: Pipe[] = [];
    const add = (points: Point[], a: number | null, b: number | null): void => {
      const q = sized(makePipe(points.map((x) => ({ ...x })), plan.pipe ?? "kaelte-saug")), prev = parts[parts.length - 1];
      if (plan.level) q.level = plan.level;
      q.heights.start = up(a); q.heights.end = up(b);
      if (a !== b) q.slope = true;
      if (prev) q.join = { id: prev.id, atStart: false }; else if (plan.join) q.join = { ...plan.join };
      parts.push(q);
    };
    const upright = (at: Point, a: number, b: number): void => add([at, at], a, b);
    /** Höhensprung; gibt den Rest des Wegs zurück */
    const drop = (rest: Point[]): Point[] => { for (const d of dropOf(w, plan.height!)) add(d.points, d.z0, d.z1); return w.run ? cutAt(rest, w.run).b : rest; };
    const pipes: (Pipes | null)[] = [];
    if (vrv && w === ways[0]) {
      // Hauptstrang: an jedem Abzweiger und am senkrechten Stück geteilt, jedes Stück mit seiner Größe
      const rise = known && w.height !== plan.height ? w.jump ?? 0 : null, stops = [...new Set([...vrv.at, ...(rise === null ? [] : [rise]), lengthOf(w.points)])].sort((a, b) => a - b);
      let rest = w.points, from = 0, z = known ? w.height : null;
      for (const s of stops) {
        const c = cutAt(rest, s - from), size = vrv.result.pieces.find((x) => x.to >= s - 1)?.pipes ?? null;
        if (lengthOf(c.a) > 1) { add(c.a, z, z); pipes.push(size); }
        rest = c.b; from = s;
        if (s === rise) { rest = drop(rest); from = s + (w.run ?? 0); z = plan.height; while (pipes.length < parts.length) pipes.push(vrv.result.pieces.find((x) => x.to > s + 1)?.pipes ?? size); }
      }
    } else if (w.joins && host) {
      if (known && run !== w.height) upright(w.points[0], w.height!, run!);
      add(w.points, known ? run : null, known ? run : null);
      if (!vrv) parts[parts.length - 1].along = { id: host, atStart: false, toStart: false };
    } else if (known && w.height !== plan.height) {
      const c = cutAt(w.points, w.jump ?? 0);
      if (lengthOf(c.a) > 1) add(c.a, w.height, w.height);
      const rest = drop(c.b);
      if (lengthOf(rest) > 1) add(rest, plan.height, plan.height);
    } else add(w.points, known ? w.height : null, known ? w.height : null);
    parts[0].deviceId = w.unit || null;
    if (!(w.joins && host)) parts[parts.length - 1].endDeviceId = plan.out || null;
    pg.elements.push(...parts);
    if (!plan.solo || plan.second || plan.cond || plan.elec || plan.duct) addCompanions(p, parts[0].id, plan.pipe === "kaelte-fluessig" ? "kaelte-saug" : (plan.pipe ?? "kaelte-saug") === "kaelte-saug" ? "kaelte-fluessig" : null, { second: !plan.solo || !!plan.second, refr: false, duct: plan.duct, cond: plan.cond, elec: plan.elec }, sized);
    // was mitläuft, liegt auf der gleichen Höhe wie die Leitung
    for (const e of parts) for (const x of pg.elements) if ((x.type === "pipe" || x.type === "duct") && x !== e && x.bundle && x.bundle === e.bundle) x.heights = { ...e.heights };
    if (!plan.solo) markTwins(p, parts[0].id, plan.twin && !vrv);
    if (vrv) parts.forEach((e, i) => {
      const size = w === ways[0] ? pipes[i] : vrv.result.unit.get(w.unit) ?? null;
      for (const x of pg.elements) if (x.type === "pipe" && x.bundle === e.bundle && x.kind.startsWith("kaelte")) { const t = size ? (x.kind === "kaelte-saug" ? size.gas : size.liquid) : ""; x.dimension = t; x.diameter = t ? VRV_MM[t] : null; }
    });
    if (!host) { host = parts[0].id; hostHeight = w.height; }
    mains.push(parts[0].id);
  }
  if (vrv) {
    for (const j of vrv.result.joints) {
      const c = cutAt(ways[0].points, j.at), a = c.at, b = c.b[1] ?? c.b[0], w = ways.find((x) => x.unit === j.units[0])!, q = w.points[w.points.length - 2] ?? a;
      const f = makePipeFitting({ ...a }, "abzweig", "kaelte-saug");
      f.rotation = Math.round((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI);
      f.side = (b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x) >= 0 ? "links" : "rechts";
      f.dimension = j.name; f.label = "Abzweigsatz";
      if (plan.level) f.level = plan.level;
      pg.elements.push(f);
    }
    for (const e of pg.elements) if (e.type === "device" && !e.model) {
      if (e.id === plan.out) e.model = plan.vrv!.series ? `${plan.vrv!.series.short}${plan.vrv!.hp ? `, ${plan.vrv!.hp} HP` : ""}` : "VRV/VRF-System, Typ offen";
      else if (plan.vrv!.index[e.id]) e.model = `VRV, Index ${plan.vrv!.index[e.id]}`;
    }
  }
  for (const l of ["rohre", "kondensat", "elektro", "kanaele"] as const) pg.layers[l] = { visible: true, locked: false };
  growOutdoor(pg);
  return mains;
}
