/**
 * Heizung mit Finger oder Stift zeichnen, reine Rechnung: Bewegung erkennen und daraus Hauptleitung, Heizkörper, Verteiler,
 * Fußbodenheizung oder Löschen machen. Alles wird erst an einer Kopie ausgeführt (Vorschau) und danach genauso übernommen.
 */
import { siteOf } from "../elektro/site";
import type { OpeningDef, Room } from "../elektro/model";
import { wallBodies } from "../plan/building";
import { makeDevice, makePipe, nextDeviceLabel, placeholderDevice } from "../plan/elements";
import { hasLevels, levelOfElement, levelsOf } from "../plan/levels";
import { layerOf } from "../plan/model";
import type { Device, DeviceKind, Duct, BomManualItem, Pipe, PlanElement, PlanPage, PlanProject } from "../plan/model";
import { addCompanions } from "../plan/mouseMenu";
import { deviceAccepts, nearestOn, onDevice } from "../plan/network";
import { pointInPolygon } from "../plan/polygon";
import { cutAt, lengthOf } from "../plan/smartBuild";
import { holesOf, smartRoute, tidy } from "../plan/smartRoute";
import { edgesOf, type WallBody } from "../plan/wallTrack";
import type { Point } from "../viewport";
import { layFloor, type FloorLayout } from "./floor";
import { FLOOR_PIPES, WALL_GAP } from "./rules";
import { RETURN_COLOR, floorLevel, heatRooms, insertFloor, type HeatRoom } from "./toPlan";

const d2 = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
export { lengthOf };
const boxOf = (P: Point[]) => { const X = P.map((q) => q.x), Y = P.map((q) => q.y); return { x0: Math.min(...X), x1: Math.max(...X), y0: Math.min(...Y), y1: Math.max(...Y) }; };
export const midOf = (P: Point[]): Point => { const b = boxOf(P); return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }; };

/* ---------- Bewegung ---------- */
export type Gesture = "tippen" | "strich" | "kringel" | "kritzeln";
/** Linie auf ihre Ecken bringen: Was höchstens `eps` neben der geraden Verbindung liegt, fällt weg */
function corners(P: Point[], eps: number): Point[] {
  const a = P[0], b = P[P.length - 1], l = d2(a, b); let far = 0, at = 0;
  for (let i = 1; i < P.length - 1; i++) { const n = l > 1 ? nearestOn(P[i], [a, b]).dist : d2(P[i], a); if (n > far) { far = n; at = i; } }
  return far > eps ? [...corners(P.slice(0, at + 1), eps).slice(0, -1), ...corners(P.slice(at), eps)] : [a, b];
}
/** Was wollte die Hand? `scale` = Pixel je mm: Ein kurzer Wackler beim Tippen ist kein Strich */
export function readGesture(P: Point[], scale: number): Gesture {
  const b = boxOf(P), w = b.x1 - b.x0, h = b.y1 - b.y0, size = Math.hypot(w, h), len = lengthOf(P);
  if (size * scale < 16) return "tippen";
  // Kritzeln: mehrmals hin und her. Gezählt wird an den Ecken der geglätteten Linie, nicht an jedem Zittern
  const C = corners(P, size * 0.1), turns = C.filter((q, i) => { const a = C[i - 1], c = C[i + 1]; return a && c && (q.x - a.x) * (c.x - q.x) + (q.y - a.y) * (c.y - q.y) < -0.3 * d2(a, q) * d2(q, c); }).length;
  if (turns >= 3 && len > 1.6 * size) return "kritzeln";
  const area = Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;
  return d2(P[0], P[P.length - 1]) < size * 0.45 && area > w * h * 0.35 && len > 1.8 * size ? "kringel" : "strich";
}

/* ---------- Was ist auf dieser Ebene da? ---------- */
export interface HeatSite { page: PlanPage; level: string; rooms: Room[]; openings: OpeningDef[]; walls: WallBody[]; devices: Device[]; /** Vorläufe, neben denen ein Rücklauf liegt */ mains: Pipe[] }
export const SOURCES: DeviceKind[] = ["heizkreisverteiler", "wp-innen", "pufferspeicher", "waermepumpe"];
export function heatSite(page: PlanPage, level: string): HeatSite {
  const elements = page.elements.filter((e) => levelOfElement(page, e).id === level), site = siteOf({ ...page, elements });
  const back = new Set(elements.flatMap((e) => (e.type === "pipe" && e.kind === "heizung-rl" && e.bundle ? [e.bundle] : [])));
  return {
    page, level, rooms: site.rooms, openings: site.openings, walls: wallBodies(page, (levelsOf(page).find((l) => l.id === level)?.height ?? 0) + 5, level),
    devices: elements.filter((e): e is Device => e.type === "device"),
    mains: elements.filter((e): e is Pipe => e.type === "pipe" && e.kind === "heizung-vl" && !e.lane && !!e.bundle && back.has(e.bundle) && e.points.length > 1),
  };
}
export const sourcesOf = (s: HeatSite): Device[] => s.devices.filter((d) => SOURCES.includes(d.kind));
export const roomOf = (s: HeatSite, p: Point): Room | undefined => s.rooms.find((r) => pointInPolygon(p, r.pts));

/** Wandseite: Anfang, Richtung, Blick in den Raum */
export interface Face { a: Point; u: Point; n: Point; len: number; /** Stelle entlang der Wand */ s: number; /** Abstand vom Finger */ d: number; room?: Room; index: number }
const along = (f: Pick<Face, "a" | "u">, p: Point): number => (p.x - f.a.x) * f.u.x + (p.y - f.a.y) * f.u.y;
const off = (f: Pick<Face, "a" | "n">, p: Point): number => (p.x - f.a.x) * f.n.x + (p.y - f.a.y) * f.n.y;
export const spot = (f: Pick<Face, "a" | "u" | "n">, s: number, gap: number): Point => ({ x: Math.round((f.a.x + f.u.x * s + f.n.x * gap) * 10) / 10, y: Math.round((f.a.y + f.u.y * s + f.n.y * gap) * 10) / 10 });
function facesOf(r: Room): Omit<Face, "s" | "d">[] {
  return r.pts.map((a, index) => { const b = r.pts[(index + 1) % r.pts.length], len = d2(a, b) || 1, u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len }; return { a, u, n: { x: -u.y, y: u.x }, len, room: r, index }; });
}
/** Nächste Wandseite. In einem Raum zählen nur seine eigenen Wände, damit nichts auf der anderen Seite landet */
export function wallFace(s: HeatSite, p: Point): Face | null {
  const own = roomOf(s, p), all = s.rooms.length ? (own ? [own] : s.rooms).flatMap(facesOf)
    : s.walls.flatMap((w) => edgesOf(w.P).map((e, index) => ({ a: e.a, u: e.u, n: e.n, len: e.len, index }))).filter((e) => !s.walls.some((w) => pointInPolygon(spot(e, Math.max(0, Math.min(e.len, along(e, p))), 30), w.P)));
  let best: Face | null = null;
  for (const e of all) { const k = Math.max(0, Math.min(e.len, along(e, p))), d = d2(p, { x: e.a.x + e.u.x * k, y: e.a.y + e.u.y * k }); if (!best || d < best.d) best = { ...e, s: k, d }; }
  return best;
}

/* ---------- Heizkörper und Verteiler an die Wand ---------- */
/** Tiefe eines üblichen Heizkörpers mit zwei Platten, solange keiner ausgewählt ist, und Luft dahinter */
const DEPTH = 100, BEHIND = 40;
export interface Placed { at: Point; rotation: number; width: number; depth: number; window: boolean; face: Face }
/** freie Stelle an der Wand: unter dem Fenster in der Nähe, nie vor Tür, tiefem Fenster oder einem anderen Gerät */
export function placeAt(s: HeatSite, f: Face, kind: "heizkoerper" | "heizkreisverteiler", width: number): Placed | null {
  const rad = kind === "heizkoerper", depth = rad ? DEPTH : 130, gap = rad ? BEHIND + depth / 2 : depth / 2 + 10, busy: [number, number][] = [];
  let want = f.s, window = false, near = 1100;
  for (const o of s.openings) {
    const k = along(f, o.at);
    if (Math.abs(off(f, o.at) + o.t / 2) > 90 || k < -o.w || k > f.len + o.w) continue;
    if (o.kind === "door" || o.sill < 300 || !rad) busy.push([k - o.w / 2 - 50, k + o.w / 2 + 50]);
    else if (Math.abs(k - f.s) < Math.max(near, 0)) { near = Math.abs(k - f.s); want = k; window = true; }
  }
  for (const d of s.devices) {
    const ph = placeholderDevice(d), a = (d.rotation * Math.PI) / 180, w = (d.width ?? ph.w) / 2, t = (d.depth ?? ph.h) / 2, c = Math.abs(Math.cos(a) * f.u.x + Math.sin(a) * f.u.y), half = w * c + t * Math.sqrt(Math.max(0, 1 - c * c)), deep = t * c + w * Math.sqrt(Math.max(0, 1 - c * c)), o = off(f, d.at), k = along(f, d.at);
    if (o > -50 && o - deep < gap + depth / 2 && k > -half && k < f.len + half) busy.push([k - half - 50, k + half + 50]);
  }
  const lo = width / 2 + 50, hi = f.len - width / 2 - 50;
  if (hi < lo) return null;
  const free = (k: number): boolean => k >= lo - 1 && k <= hi + 1 && busy.every(([a, b]) => k + width / 2 <= a + 1 || k - width / 2 >= b - 1), first = Math.max(lo, Math.min(hi, want));
  const at = [first, ...busy.flatMap(([a, b]) => [a - width / 2, b + width / 2])].filter(free).sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0];
  if (at === undefined || Math.abs(at - want) > 2500) return null;
  return { at: spot(f, at, gap), rotation: (Math.round((Math.atan2(f.u.y, f.u.x) * 180) / Math.PI) + 360) % 360, width, depth, window: window && at === want, face: f };
}

/* ---------- Leitungen ---------- */
export type Sized = <T extends Pipe | Duct>(e: T) => T;
/** Abstand der Rohrachse von der Wand: Vor- und Rücklauf nebeneinander mit Platz für die Schellen */
const clearOf = (sized: Sized): number => Math.max(110, (sized(makePipe([{ x: 0, y: 0 }, { x: 1, y: 0 }], "heizung-vl")).diameter ?? 28) / 2 + 90);
/** Heizungsrohre bleiben an der Wand und im Haus */
const FREE = 3;
const stayIn = (s: HeatSite, ...P: Point[]): { stay?: Point[][] } => (s.rooms.length && P.every((p) => roomOf(s, p)) ? { stay: s.rooms.map((r) => r.pts) } : {});

interface End { p: Point; device?: Device; line?: Pipe }
function endAt(s: HeatSite, p: Point, reach: number, clear: number): End {
  let dev: Device | null = null, bd = reach;
  for (const d of s.devices) if (deviceAccepts(d.kind, { pipe: "heizung-vl" })) { const x = onDevice(d, p) ? 0 : d2(d.at, p); if (x <= bd && (!dev || x < bd)) { dev = d; bd = x; } }
  if (dev) return { p: { ...dev.at }, device: dev };
  let line: End | null = null; bd = reach;
  for (const m of s.mains) { const n = nearestOn(p, m.points); if (n.dist <= bd) { bd = n.dist; line = { p: { x: Math.round(n.at.x * 10) / 10, y: Math.round(n.at.y * 10) / 10 }, line: m }; } }
  if (line) return line;
  // freies Ende: dicht an der Wand gleich richtig davor
  const f = wallFace(s, p);
  if (f && (f.d < Math.max(600, reach) || (s.rooms.length && !roomOf(s, p) && f.d < 1500))) return { p: spot(f, Math.max(clear, Math.min(f.len - clear, f.s)), clear) };
  return { p: { x: Math.round(p.x), y: Math.round(p.y) } };
}
export interface MainLine { points: Point[]; from: End; to: End }
/** Hauptleitung aus dem groben Strich, vom Verteiler oder einer vorhandenen Leitung weg; null = zu kurz oder kein Weg */
export function planMain(s: HeatSite, stroke: Point[], reach: number, sized: Sized): MainLine | null {
  const clear = clearOf(sized), rank = (e: End): number => (e.device ? (SOURCES.includes(e.device.kind) ? 0 : 3) : e.line ? 1 : 2);
  let S = stroke, a = endAt(s, S[0], reach, clear), b = endAt(s, S[S.length - 1], reach, clear);
  if (rank(b) < rank(a)) { [a, b] = [b, a]; S = [...S].reverse(); }
  if (d2(a.p, b.p) < 300 || (a.device && a.device === b.device)) return null;
  const r = smartRoute({ from: a.p, to: b.p, walls: s.walls, clear, free: FREE, stroke: [a.p, ...S.slice(1, -1), b.p], ...stayIn(s, a.p, b.p) });
  return r && { points: r.points, from: a, to: b };
}
/** Anschluss eines Heizkörpers: an die günstigste Hauptleitung, sonst direkt an den Verteiler */
export function connectRadiator(s: HeatSite, d: Device, sized: Sized): { points: Point[]; to: End } | null {
  const clear = clearOf(sized); let best: { points: Point[]; to: End; cost: number } | null = null;
  const take = (points: Point[], to: End, extra: number): void => { const cost = lengthOf(points) + extra; if (!best || cost < best.cost) best = { points, to, cost }; };
  for (const { m } of s.mains.map((m) => ({ m, d: nearestOn(d.at, m.points).dist })).sort((a, b) => a.d - b.d).slice(0, 3)) {
    const end = m.points[m.points.length - 1], r = smartRoute({ from: d.at, to: end, trunk: m.points, mustJoin: true, walls: s.walls, clear, free: FREE, ...stayIn(s, d.at) });
    if (!r) continue;
    const points = onDevice(d, r.points[r.points.length - 1]) ? beside(s, d, m) ?? r.points : r.points;
    take(points, { p: points[points.length - 1], line: m }, 0);
  }
  for (const q of sourcesOf(s).map((q) => ({ q, d: d2(q.at, d.at) })).sort((a, b) => a.d - b.d).slice(0, 2)) {
    const r = smartRoute({ from: d.at, to: q.q.at, walls: s.walls, clear, free: FREE, ...stayIn(s, d.at, q.q.at) });
    if (r) take(r.points, { p: r.points[r.points.length - 1], device: q.q }, s.mains.length ? 1500 : 0);
  }
  return best;
}
/** Die Hauptleitung läuft unter dem Heizkörper durch: Der Abgang sitzt daneben, dort kommt auch der Schraubenschlüssel hin */
function beside(s: HeatSite, d: Device, m: Pipe): Point[] | null {
  const a = (d.rotation * Math.PI) / 180, u = { x: Math.cos(a), y: Math.sin(a) }, k = (d.width ?? placeholderDevice(d).w) / 2 + 100;
  for (const side of [1, -1]) {
    const q = { x: d.at.x + u.x * k * side, y: d.at.y + u.y * k * side }, n = nearestOn(q, m.points), room = roomOf(s, d.at);
    if (n.dist > 400 || onDevice(d, n.at) || (room && !pointInPolygon(q, room.pts)) || Math.abs((n.at.x - q.x) * u.x + (n.at.y - q.y) * u.y) > 1) continue;
    return tidy([d.at, q, n.at]);
  }
  return null;
}

/* ---------- Ausführen (an der Kopie oder am echten Plan) ---------- */
const pageOf = (p: PlanProject): PlanPage => p.pages.find((g) => g.id === p.activePageId)!;
const levelProp = (g: PlanPage, level: string): { level?: string } => (hasLevels(g) ? { level } : {});
function addPair(p: PlanProject, level: string, points: Point[], from: string | null, to: string | null, sized: Sized): void {
  const g = pageOf(p), e = sized(makePipe(points.map((q) => ({ ...q })), "heizung-vl"));
  Object.assign(e, levelProp(g, level)); e.deviceId = from; e.endDeviceId = to;
  g.elements.push(e);
  addCompanions(p, e.id, "heizung-rl", { second: true, refr: false, cond: false, elec: false, duct: false }, sized);
  for (const x of g.elements) if (x.type === "pipe" && x.kind === "heizung-rl" && x.bundle === e.bundle) x.color = RETURN_COLOR;
}
export function insertMain(p: PlanProject, level: string, m: MainLine, sized: Sized): void {
  addPair(p, level, m.points, m.from.device?.id ?? null, m.to.device?.id ?? null, sized);
}
/** Gerät setzen; ein Heizkörper bekommt gleich seine Leitung. false = noch nichts zum Anschließen oder kein Weg */
export function insertDevice(p: PlanProject, level: string, kind: "heizkoerper" | "heizkreisverteiler", x: Placed, sized: Sized): boolean {
  const g = pageOf(p), d = makeDevice({ ...x.at }, kind, nextDeviceLabel(p.pages.flatMap((q) => q.elements), kind));
  d.rotation = x.rotation; d.width = x.width; d.depth = x.depth; Object.assign(d, levelProp(g, level));
  g.elements.push(d);
  return kind === "heizkoerper" && attach(p, level, d, sized);
}
function attach(p: PlanProject, level: string, d: Device, sized: Sized): boolean {
  const c = connectRadiator(heatSite(pageOf(p), level), d, sized);
  if (c) addPair(p, level, c.points, d.id, c.to.device?.id ?? null, sized);
  return !!c;
}
/** Heizkörper ohne Leitung */
export function looseRadiators(s: HeatSite): Device[] {
  const lines = s.page.elements.filter((e): e is Pipe => e.type === "pipe" && e.kind === "heizung-vl" && e.points.length > 1 && levelOfElement(s.page, e).id === s.level);
  return s.devices.filter((d) => d.kind === "heizkoerper" && !lines.some((l) => l.deviceId === d.id || l.endDeviceId === d.id || onDevice(d, l.points[0]) || onDevice(d, l.points[l.points.length - 1])));
}
/** … jetzt anschließen, die nächsten zuerst. Höchstens 20 auf einmal, damit die Vorschau sofort da ist */
export function attachLoose(p: PlanProject, level: string, sized: Sized): number {
  const s = heatSite(pageOf(p), level), near = (d: Device): number => Math.min(...s.mains.map((m) => nearestOn(d.at, m.points).dist));
  return looseRadiators(s).sort((a, b) => near(a) - near(b)).slice(0, 20).filter((d) => attach(p, level, d, sized)).length;
}

/* ---------- Fußbodenheizung ---------- */
const PIPE = FLOOR_PIPES.find((x) => x.id === "16x2")!;
export interface FloorPlan { room: HeatRoom; layout: FloorLayout; feed: number | null; spacing: number; /** Weg der Zuleitung bis zum Verteiler */ way: Point[] | null; size: { width: number; depth: number } }
/** Wo kommen die Rohre in den Raum? Durch die Tür mit dem kürzesten Weg zum Verteiler */
function entryOf(s: HeatSite, r: Room): { wall: number; at: number; feed: number | null; way: Point[] | null } {
  const F = facesOf(r), doors = s.openings.filter((o) => o.kind === "door").flatMap((o) => F.filter((f) => Math.abs(off(f, o.at) + o.t / 2) < 90 && along(f, o.at) > 0 && along(f, o.at) < f.len).map((f) => ({ f, s: along(f, o.at) }))).slice(0, 6);
  const src = sourcesOf(s).filter((d) => d.kind !== "waermepumpe" || sourcesOf(s).length === 1), long = F.reduce((a, f) => (f.len > a.len ? f : a), F[0]);
  if (!src.length) { const e = doors[0] ?? { f: long, s: long.len / 2 }; return { wall: e.f.index, at: e.s / e.f.len, feed: null, way: null }; }
  const near = (d: Device) => F.map((f) => { const k = Math.max(0, Math.min(f.len, along(f, d.at))), p = spot(f, k, 0); return { f, s: k, d: d2(p, d.at) }; }).sort((a, b) => a.d - b.d)[0];
  let best: { wall: number; at: number; feed: number; way: Point[] } | null = null;
  // Verteiler im Raum: Die Rohre beginnen direkt vor ihm
  for (const d of src) if (pointInPolygon(d.at, r.pts)) { const e = near(d), way = [spot(e.f, e.s, 0), { ...d.at }]; if (!best || e.d < best.feed) best = { wall: e.f.index, at: e.s / e.f.len, feed: e.d, way }; }
  if (best) return best;
  // Heizkreise laufen im Estrich durch die Tür, deshalb zählen Türen hier nicht als Hindernis
  const open = s.walls.map((w) => ({ ...w, holes: [] }));
  for (const d of src.slice(0, 3)) for (const e of doors.length ? doors : [near(d)]) {
    const from = spot(e.f, Math.max(210, Math.min(e.f.len - 210, e.s)), 200), w = smartRoute({ from, to: d.at, walls: open, clear: 160, ...stayIn(s, from, d.at) });
    if (w && (!best || lengthOf(w.points) < best.feed)) best = { wall: e.f.index, at: e.s / e.f.len, feed: lengthOf(w.points), way: w.points };
  }
  if (best) return best;
  const e = doors[0] ?? near(src[0]); return { wall: e.f.index, at: e.s / e.f.len, feed: null, way: null };
}
export function planFloor(s: HeatSite, r: Room, spacing: number): FloorPlan | null {
  const e = entryOf(s, r), layout = layFloor(r.pts, { spacing, maxLength: PIPE.max * 1000, wall: e.wall, at: e.at, feed: e.feed ?? 0, edge: WALL_GAP });
  if (!layout) return null;
  // ein mit der Kamera aufgenommener Raum behält seine Kennung: „Fußbodenheizung“ im Menü findet die Verlegung dann wieder
  const c = midOf(r.pts), mine = heatRooms({ pages: [s.page] } as never).find((q) => floorLevel(s.page, q) === s.level && pointInPolygon(c, q.pts) && pointInPolygon(midOf(q.pts), r.pts)), b = boxOf(r.pts);
  const room: HeatRoom = mine ?? { id: `${s.page.id}-${s.level}-${r.id}`, page: s.page.id, name: r.name, pts: r.pts, rough: false, level: s.level };
  return { room, layout, feed: e.feed, spacing, way: e.way, size: { width: b.x1 - b.x0, depth: b.y1 - b.y0 } };
}
const floorId = (id: string): string | null => /^(fbh-.+-)(?:\d+[vr]|text)$/.exec(id)?.[1] ?? null;
/** Verlegungen, die in diesem Raum liegen (auch wenn die Wände seither verschoben wurden) */
export function floorsIn(s: HeatSite, r: Room): string[] {
  const out = new Set<string>();
  for (const e of s.page.elements) if (e.type === "pipe" && e.kind === "fussboden" && levelOfElement(s.page, e).id === s.level) { const id = floorId(e.id), m = e.points[Math.floor(e.points.length / 2)]; if (id && pointInPolygon(m, r.pts)) out.add(id); }
  return [...out];
}
function dropFloors(p: PlanProject, ids: string[]): void {
  const g = pageOf(p);
  g.elements = g.elements.filter((e) => !ids.includes(floorId(e.id) ?? "-"));
  p.bom.manual = p.bom.manual.filter((m) => !ids.some((id) => m.id === `${id}weg`));
}
export function insertFloorPlan(p: PlanProject, s: HeatSite, r: Room, f: FloorPlan): void {
  dropFloors(p, floorsIn(s, r));
  insertFloor(p, f.room, f.layout, { pipe: PIPE, spacing: f.spacing, feed: f.feed });
}

/* ---------- Kritzeln: löschen ---------- */
export const pipesLocked = (g: PlanPage): boolean => !!g.layers.rohre?.locked;
export interface Erase { devices: Device[]; lines: Pipe[]; floors: string[] }
/** Geräte zuerst, dann Leitungen, dann die Fußbodenheizung im Raum: So löscht man nie mehr, als man meint */
export function findErase(s: HeatSite, P: Point[]): Erase {
  const b = boxOf(P), pad = 150, inside = (q: Point): boolean => q.x > b.x0 - pad && q.x < b.x1 + pad && q.y > b.y0 - pad && q.y < b.y1 + pad;
  // gesperrte Ebenen bleiben wie überall im Plan unberührt
  const free = (e: PlanElement): boolean => !s.page.layers[layerOf(e)]?.locked;
  const devices = s.devices.filter((d) => free(d) && (d.kind === "heizkoerper" || d.kind === "heizkreisverteiler") && (inside(d.at) || P.some((q) => onDevice(d, q)))), none: Erase = { devices: [], lines: [], floors: [] };
  const pipes = s.page.elements.filter((e): e is Pipe => e.type === "pipe" && (e.kind === "heizung-vl" || e.kind === "heizung-rl") && !e.lane && free(e) && levelOfElement(s.page, e).id === s.level);
  if (devices.length) {
    // die eigene Leitung eines Heizkörpers geht mit, außer eine andere hängt daran
    const used = (l: Pipe): boolean => pipes.some((x) => x !== l && [x.points[0], x.points[x.points.length - 1]].some((q) => { const n = nearestOn(q, l.points); return n.dist < 5 && d2(q, l.points[0]) > 5 && d2(q, l.points[l.points.length - 1]) > 5; }));
    return { ...none, devices, lines: pipes.filter((l) => devices.some((d) => d.kind === "heizkoerper" && (l.deviceId === d.id || l.endDeviceId === d.id)) && !used(l)) };
  }
  const touched = pipes.filter((l) => { const all = lengthOf(l.points), n = Math.max(2, Math.ceil(all / 50)); return Array.from({ length: n + 1 }, (_, i) => cutAt(l.points, (all * i) / n).at).some(inside); });
  if (touched.length) return { ...none, lines: touched };
  const r = roomOf(s, midOf(P));
  return { ...none, floors: r && !pipesLocked(s.page) ? floorsIn(s, r) : [] };
}
export function applyErase(p: PlanProject, x: Erase): void {
  const g = pageOf(p), dev = new Set(x.devices.map((d) => d.id)), ids = new Set(x.lines.map((l) => l.id)), bundles = new Set(x.lines.flatMap((l) => (l.bundle ? [l.bundle] : [])));
  g.elements = g.elements.filter((e) => !dev.has(e.id) && !ids.has(e.id) && !(e.type === "pipe" && e.bundle && bundles.has(e.bundle) && e.kind.startsWith("heizung")));
  for (const e of g.elements) if (e.type === "pipe") { if (e.deviceId && dev.has(e.deviceId)) e.deviceId = null; if (e.endDeviceId && dev.has(e.endDeviceId)) e.endDeviceId = null; }
  dropFloors(p, x.floors);
}

/* ---------- Vorschau ---------- */
export interface Change { add: PlanElement[]; edit: PlanElement[]; remove: string[]; bom: BomManualItem[]; page: PlanPage }
/** an einer Kopie ausführen und merken, was sich ändert */
export function tryOut(project: PlanProject, run: (p: PlanProject) => void): Change {
  const cur = pageOf(project), page = structuredClone(cur), p: PlanProject = { ...project, pages: project.pages.map((g) => (g.id === cur.id ? page : g)), bom: structuredClone(project.bom) };
  run(p);
  const now = pageOf(p), old = new Map(cur.elements.map((e) => [e.id, JSON.stringify(e)])), have = new Set(now.elements.map((e) => e.id));
  // gleiche Kennung, anderer Inhalt (z. B. neuer Rohrabstand im selben Raum) zählt auch als neu
  return { add: now.elements.filter((e) => !old.has(e.id)), edit: now.elements.filter((e) => old.has(e.id) && old.get(e.id) !== JSON.stringify(e)), remove: cur.elements.filter((e) => !have.has(e.id)).map((e) => e.id), bom: p.bom.manual, page: now };
}
/** genau das Gezeigte in den Plan übernehmen */
export function applyChange(p: PlanProject, c: Change): void {
  const g = pageOf(p), gone = new Set(c.remove), edit = new Map(c.edit.map((e) => [e.id, e]));
  g.elements = [...g.elements.filter((e) => !gone.has(e.id)).map((e) => structuredClone(edit.get(e.id) ?? e)), ...structuredClone(c.add)];
  p.bom.manual = structuredClone(c.bom);
  for (const l of ["rohre", "geraete", "hinweise"] as const) if (c.add.length) g.layers[l] = { visible: true, locked: false };
}
/** Wanddurchbrüche auf diesem Weg */
export const holesIn = (s: HeatSite, P: Point[]): number => holesOf(P, s.walls).length;
