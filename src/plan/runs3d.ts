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
  /** senkrechtes Stück am Ende, das ins Geschoss darüber führt */
  floor?: true; /** liegt in diesem Kabelkanal */ inside?: Duct;
}

/** Platz im Kabelkanal: Versatz zur Seite und nach oben (von der Kanalachse), gezeichnete Größe */
interface Slot { duct: Duct; u: number; v: number; d: number }
const WALL_MM = 3;
type Line = Pipe | Duct;
/**
 * Leitungen, die mit einem Kabelkanal zusammen verlegt sind, liegen darin: nebeneinander, bei wenig Platz in mehreren Reihen.
 * Schlüssel: Leitung, bei Leitungen auf einer gemeinsamen Strecke `Leitung|Paket`.
 */
/** Stück einer frei gezeichneten Leitung, das in einem Kabelkanal liegt: Teilstrecke `seg` von f0 bis f1, a und b auf der Kanalachse, n quer dazu */
interface Laid { duct: Duct; seg: number; f0: number; f1: number; a: Point; b: Point; n: Point; t0: number; t1: number }
/** Leitungen, die ohne gemeinsames Paket über einen Kabelkanal gezeichnet sind, liegen auf dieser Strecke ebenfalls darin */
function laidLines(page: PlanPage): Map<string, Laid[]> {
  const out = new Map<string, Laid[]>(), ducts = page.elements.filter((e): e is Duct => e.type === "duct" && e.medium === "kabel"); if (!ducts.length) return out;
  for (const e of page.elements) {
    if (e.type !== "pipe" || e.kind === "fussboden" || (e.bundle && ducts.some((d) => d.bundle === e.bundle))) continue;
    const level = levelOfElement(page, e).id, own = e.heights.start ?? e.heights.end, laid: Laid[] = [];
    for (const duct of ducts) {
      if (levelOfElement(page, duct).id !== level) continue; const sh = lineShape(duct); if (own !== null && Math.abs(own - (duct.heights.start ?? duct.heights.end ?? lineZ(page, duct))) > sh.h) continue;
      const total = polylineLength(duct.points) || 1; let done = 0;
      for (let k = 1; k < duct.points.length; k++) {
        const A = duct.points[k - 1], B = duct.points[k], L = Math.hypot(B.x - A.x, B.y - A.y), before = done; done += L; if (L < 50) continue; const ux = (B.x - A.x) / L, uy = (B.y - A.y) / L;
        for (let seg = 0; seg < e.points.length - 1; seg++) {
          const p = e.points[seg], q = e.points[seg + 1], l = Math.hypot(q.x - p.x, q.y - p.y); if (l < 50 || Math.abs(ux * (q.y - p.y) - uy * (q.x - p.x)) > 0.05 * l || Math.abs((p.x - A.x) * uy - (p.y - A.y) * ux) > sh.w / 2 + 5) continue;
          const tp = (p.x - A.x) * ux + (p.y - A.y) * uy, tq = (q.x - A.x) * ux + (q.y - A.y) * uy, cl = (t: number) => Math.max(0, Math.min(L, t)), a = cl(tp), b = cl(tq); if (Math.abs(b - a) < 100) continue;
          const at = (t: number) => ({ x: A.x + ux * t, y: A.y + uy * t }); laid.push({ duct, seg, f0: (a - tp) / (tq - tp), f1: (b - tp) / (tq - tp), a: at(a), b: at(b), n: { x: -uy, y: ux }, t0: (before + a) / total, t1: (before + b) / total });
        }
      }
    }
    // zwei Kanäle übereinander: der erste zählt
    laid.sort((x, y) => x.seg - y.seg || x.f0 - y.f0); const kept = laid.filter((x, i) => !laid.slice(0, i).some((y) => y.seg === x.seg && y.f1 > x.f0 + 0.01)); if (kept.length) out.set(e.id, kept);
  }
  return out;
}
function ductSlots(page: PlanPage, laid: Map<string, Laid[]>, riders: { line: Line; route: { legs: { line: Line }[] } }[]): Map<string, Slot> {
  const out = new Map<string, Slot>(), lines = page.elements.filter((e): e is Line => e.type === "pipe" || e.type === "duct");
  for (const duct of lines) {
    if (duct.type !== "duct" || duct.medium !== "kabel") continue;
    const level = levelOfElement(page, duct).id, own = lines.filter((x) => x.type === "pipe" && duct.bundle && x.bundle === duct.bundle && levelOfElement(page, x).id === level).sort((a, b) => (a.lane ?? 0) - (b.lane ?? 0));
    const guests = !duct.bundle ? [] : riders.filter((r) => r.line.bundle !== duct.bundle && r.route.legs.some((g) => g.line.bundle === duct.bundle));
    const items = [...own.map((e) => ({ e, key: e.id })), ...guests.map((r) => ({ e: r.line, key: `${r.line.id}|${duct.bundle}` })), ...lines.filter((x) => laid.get(x.id)?.some((g) => g.duct === duct)).map((e) => ({ e, key: `${e.id}@${duct.id}` }))]; if (!items.length) continue;
    const sh = lineShape(duct), W = sh.w - 2 * WALL_MM, H = sh.h - 2 * WALL_MM;
    // ohne eingetragenes Maß darf die Darstellung schmaler werden, bis alles hineinpasst
    const open = (e: Line) => e.type === "pipe" && e.diameter === null;
    const pack = (f: number) => {
      const rows: { key: string; d: number }[][] = [[]]; let x = 0;
      for (const { e, key } of items) { const d = Math.min(lineShape(e).w * (open(e) ? f : 1), W, H); if (x && x + d > W) { rows.push([]); x = 0; } rows[rows.length - 1].push({ key, d }); x += d; }
      return { rows, high: rows.reduce((s, r) => s + Math.max(...r.map((q) => q.d)), 0) };
    };
    let f = 1, p = pack(1); while (p.high > H && f > 0.25 && items.some((i) => open(i.e))) p = pack((f -= 0.05));
    let z = -H / 2; const tight = Math.min(1, H / p.high);
    for (const r of p.rows) {
      const gap = (W - r.reduce((s, q) => s + q.d, 0)) / (r.length + 1); let x = -W / 2 + gap;
      for (const q of r) { out.set(q.key, { duct, u: x + q.d / 2, v: Math.max(-H / 2 + q.d / 2, Math.min(H / 2 - q.d / 2, z + q.d / 2)), d: q.d }); x += q.d + gap; }
      z += Math.max(...r.map((q) => q.d)) * tight;
    }
  }
  return out;
}

/** Geht die Leitung an diesem Ende senkrecht weiter? 1 = nach oben, -1 = nach unten, 0 = nein */
function climbs(page: PlanPage, e: Line, atStart: boolean, ends: (e: Line, s?: Slot) => [number, number], slots: Map<string, Slot>): number {
  const f = atStart ? e.floors?.start : e.floors?.end; if (f) return Math.abs(f.dz) > 1 ? Math.sign(f.dz) : 0;
  const z = ends(e, slots.get(e.id))[atStart ? 0 : 1], to = (x: Line, s: boolean) => { const d = ends(x, slots.get(x.id))[s ? 0 : 1] - z; return Math.abs(d) > 100 ? Math.sign(d) : 0; };
  if (atStart && e.join) { const r = riserOf(page, e); return r ? to(r.from, e.join.atStart) : 0; }
  for (const x of page.elements) if ((x.type === "pipe" || x.type === "duct") && x.join?.id === e.id && x.join.atStart === atStart && riserOf(page, x)) return to(x, true);
  return 0;
}

export function lineRuns(page: PlanPage, visible: (e: Pipe | Duct) => boolean = () => true): LineRun[] {
  const out: LineRun[] = [], riders = ridersOf(page), laid = laidLines(page), slots = ductSlots(page, laid, riders);
  const shaped = (e: Line, s: Slot | undefined): LineShape => (s && s.d < lineShape(e).w ? { round: true, w: s.d, h: s.d } : lineShape(e));
  /** Höhe der Achse an Anfang und Ende. Im Kabelkanal gilt die Lage vom Kanal, außer an der Leitung steht eine eigene Höhe. */
  const ends = (e: Line, s?: Slot): [number, number] => {
    const { start, end } = e.heights, h = s?.duct.heights, inside = s && ((start === null && end === null) || (start === h!.start && end === h!.end));
    if (inside) { const [a, b] = ends(s.duct); return [a + s.v, b + s.v]; }
    const a = start ?? end ?? lineZ(page, e); return [a, end ?? start ?? a];
  };
  for (const e of page.elements) {
    if ((e.type !== "pipe" && e.type !== "duct") || !visible(e)) continue;
    // eingetragene Höhen gelten für die Achse, dazwischen gleichmäßig; ohne Eintrag liegt die Leitung auf ihrer Ebene
    const slot = slots.get(e.id), [zs, ze] = ends(e, slot), n = e.points.length - 1, total = polylineLength(e.points);
    // senkrechtes Stück (Aufmaß): in der Draufsicht ohne Länge, dann zählt die Reihenfolge der Punkte
    let P = offsetWorld(e.points, slot ? slot.u : (e.lane ?? 0) * LANE_MM).map((q, i) => ({ x: q.x, y: q.y, z: zs + (ze - zs) * (total > 1 ? polylineLength(e.points.slice(0, i + 1)) / total : i / n) }));
    // im Kabelkanal: Wo der Kanal senkrecht weitergeht, bleibt die Leitung auf ihrer Seite vom Kanal
    if (slot && total > 1) for (const atStart of [true, false]) {
      const way = climbs(page, e, atStart, ends, slots); if (!way) continue; const i = atStart ? 0 : P.length - 1, a = P[i], b = P[atStart ? 1 : i - 1], l = Math.hypot(b.x - a.x, b.y - a.y); if (l < 1) continue;
      a.x += ((b.x - a.x) / l) * way * slot.v; a.y += ((b.y - a.y) / l) * way * slot.v;
    }
    const own = slot ? undefined : laid.get(e.id);
    if (own) P = P.flatMap((q, seg) => {
      const L = own.filter((g) => g.seg === seg), after = P[seg + 1], first = !own.some((g) => g.seg === seg - 1 && g.f1 > 0.999) && !L.some((g) => g.f0 < 0.001);
      return [...(first ? [q] : []), ...L.flatMap((g) => { const s = slots.get(`${e.id}@${g.duct.id}`)!, [a, b] = ends(g.duct), z = (t: number) => a + (b - a) * t + s.v; return after ? [{ x: g.a.x + g.n.x * s.u, y: g.a.y + g.n.y * s.u, z: z(g.t0) }, { x: g.b.x + g.n.x * s.u, y: g.b.y + g.n.y * s.u, z: z(g.t1) }] : []; })];
    });
    const r = riserOf(page, e);
    let riser: [Pt3, Pt3] | null = null;
    if (r) {
      const h = ends(r.from, slots.get(r.from.id))[e.join!.atStart ? 0 : 1];
      riser = [{ x: P[0].x, y: P[0].y, z: h }, { x: P[0].x, y: P[0].y, z: P[0].z }];
    }
    // geht im Geschoss darüber weiter: Das senkrechte Stück gehört zur unteren Leitung
    const { start: fs, end: fe } = e.floors ?? {}, A = P[0], B = P[P.length - 1];
    if (!riser && fs && fs.dz > 1) riser = [{ ...A, z: A.z + fs.dz }, { ...A }];
    const shape = shaped(e, slot); const inside = slot || own ? { inside: slot?.duct ?? own![0].duct } : {}; out.push({ line: e, shape, points: P, riser, ...inside });
    if (fe && fe.dz > 1) out.push({ line: e, shape, points: [{ ...B }, { ...B, z: B.z + fe.dz }], riser: null, floor: true, ...inside });
  }
  // Eigene Leitungen auf der gemeinsamen Strecke: jedes Paket liegt neben der Leitung, der es folgt
  const packs: string[] = [];
  for (const { line, route } of riders) {
    if (!visible(line)) continue;
    const key = line.bundle ?? line.id;
    if (!packs.includes(key)) packs.push(key);
    route.legs.forEach((leg) => {
      if (leg.points.length < 2) return;
      const h = leg.line, lanes = page.elements.reduce((n, x) => ((x.type === "pipe" || x.type === "duct") && h.bundle && x.bundle === h.bundle ? Math.max(n, x.lane ?? 0) : n), 0);
      const slot = h.bundle ? slots.get(`${line.id}|${h.bundle}`) : undefined, [zs, ze] = slot ? ends(slot.duct).map((z) => z + slot.v) : ends(h), up = leg.points[0].f < leg.points[leg.points.length - 1].f ? 1 : -1;
      const P = offsetWorld(leg.points, up * (slot ? slot.u : Math.min(380, (lanes + 1 + packs.indexOf(key)) * LANE_MM))).map((q, i) => ({ x: q.x, y: q.y, z: zs + (ze - zs) * leg.points[i].f }));
      const r = route.risers.includes(h) ? riserOf(page, h) : null, foot = up > 0 ? P[0] : P[P.length - 1];
      out.push({ line, shape: shaped(line, slot), points: P, riser: r ? [{ x: foot.x, y: foot.y, z: (h.join!.atStart ? r.from.heights.start : r.from.heights.end) ?? lineZ(page, r.from) }, { x: foot.x, y: foot.y, z: zs }] : null, shared: h, ...(slot ? { inside: slot.duct } : {}) });
    });
  }
  return out;
}
