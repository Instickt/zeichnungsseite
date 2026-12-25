/**
 * Aufmaß mit der Kamera: Datenmodell und Regeln (ohne Kamera, ohne Anzeige).
 *
 * Eine Leitung besteht aus Zügen. Jeder Zug beginnt frei, am Ende eines anderen Zugs (Gerät, Durchbruch)
 * und läuft über gerade Strecken auf einer Fläche: Boden, Wand oder Decke. Der Blickstrahl der Kamera trifft
 * diese Fläche – dort liegt der nächste Punkt. Ein „Wandsprung“ wechselt Richtung oder Fläche.
 * Nichts wird erfunden: Wanddicke, Durchmesser und Raumhöhe bleiben offen, bis sie gemessen oder eingetippt sind.
 */
import type { DeviceKind } from "../plan/model";
import { edgesOf, type Shape } from "./shape";
export type { Shape };
import { UP, add, cross, dist, dot, flat, len, mul, sub, turn, unit, v3, yawOf, type Ray, type V3 } from "./geo";

/** Fläche, auf der gezeichnet wird; n zeigt zum Betrachter */
export interface Surface { kind: "boden" | "wand" | "decke"; n: V3 }
export interface Leg {
  to: V3;
  surf: Surface;
  /** Maß eingetippt (sonst mit der Kamera gemessen, ungefähr) */
  typed?: boolean;
  /** Länge, wie die Kamera sie gemessen hat (fehlt = noch nie geändert) */
  raw?: number;
  /** Stück durch die Wand */
  through?: number;
}
export type RunEnd = { kind: "hole"; id: string } | { kind: "device"; id: string } | /** Gerät, das schon im Plan stand */ { kind: "plan"; id: string };
export interface Run {
  id: string;
  room: string;
  start: V3;
  /** Fläche am Anfang */
  surf: Surface;
  /** setzt diesen Zug an seinem Ende fort */
  from: string | null;
  /** Gerät am Anfang */
  device?: string;
  /** Gerät am Anfang, das schon im Plan stand */
  at?: string;
  legs: Leg[];
  end?: RunEnd;
}
export interface Hole { id: string; n: number; p: V3; surf: Surface; /** Wanddicke in mm, null = offen */ thickness: number | null; measured?: boolean; room: string; toRoom?: string; /** Fläche, an der die Leitung ankam, wenn sie nicht durch diese, sondern durch eine andere Wand geht */ side?: Surface }
export interface Dev { id: string; kind: DeviceKind; label: string; p: V3; surf: Surface; room: string }
export interface Room { id: string; name: string; /** Höhe des Fußbodens in der gemeinsamen Welt; null = nicht gemessen */ floor: number | null; /** Standort in diesem Raum (nur mit Grundriss) */ spot?: { x: number; y: number } }
export type Along = { second: boolean; duct: boolean; cond: boolean; elec: boolean };
export interface Survey {
  v: 1;
  rooms: Room[];
  runs: Run[];
  holes: Hole[];
  devices: Dev[];
  /** was läuft mit? null = noch nicht gefragt */
  along: Along | null;
  /** mit einfachem Messen (nur Neigung des Handys) aufgenommen */
  rough: boolean;
  /** Kameramaße im Verhältnis zu den eingetippten mitrechnen */
  fit?: boolean;
  /** Räume, deren Ecken aufgenommen sind */
  shapes?: Shape[];
  /** Blatt im Plan, auf dem dieses Aufmaß liegt */
  sheet?: string;
  /** Wände dazu sind im Plan angelegt */
  walls?: boolean;
  /** liegt auf einem Blatt mit gezeichneten Wänden (Standort im Grundriss): keine eigenen Wände anlegen */
  on?: boolean;
  /** Maßstab steht fest: Eine echte Länge ist nachgemessen */
  scaled?: boolean;
  /** Drehung im Plan, bleibt nach dem ersten Einfügen gleich */
  yaw?: number;
}

let seq = 0;
const newId = (p: string) => `${p}${Date.now().toString(36)}${(++seq).toString(36)}`;
export const emptySurvey = (first = "Außen"): Survey => ({ v: 1, rooms: [{ id: newId("r"), name: first, floor: 0 }], runs: [], holes: [], devices: [], along: null, rough: false });

export const points = (r: Run): V3[] => [r.start, ...r.legs.map((l) => l.to)];
export const endOf = (r: Run): V3 => (r.legs.length ? r.legs[r.legs.length - 1].to : r.start);
export const endSurf = (r: Run): Surface => (r.legs.length ? r.legs[r.legs.length - 1].surf : r.surf);
export const legLength = (r: Run, i: number): number => dist(i ? r.legs[i - 1].to : r.start, r.legs[i].to);
export const runLength = (r: Run): number => r.legs.reduce((s, _l, i) => s + legLength(r, i), 0);
export const shapes = (s: Survey): Shape[] => (s.shapes ?? []).filter((x) => x.pts.length > 1);
/** gibt es schon etwas Gemessenes? */
export const begunAny = (s: Survey): boolean => s.runs.length > 0 || shapes(s).length > 0;
export const totalLength = (s: Survey): number => s.runs.reduce((n, r) => n + runLength(r), 0);
/** Richtung der letzten Strecke (null = noch keine) */
export function lastDir(s: Survey, r: Run): V3 | null {
  for (let i = r.legs.length - 1; i >= 0; i--) { if (r.legs[i].through) return null; if (legLength(r, i) > 1) return unit(sub(r.legs[i].to, i ? r.legs[i - 1].to : r.start)); }
  const p = r.from ? s.runs.find((x) => x.id === r.from) : null;
  return p && p.end?.kind !== "hole" ? lastDir(s, p) : null;
}
export const room = (s: Survey, id: string): Room => s.rooms.find((r) => r.id === id) ?? s.rooms[0];

/** neuer Raum zum Aufnehmen; ein angefangener ohne Ecken wird ersetzt */
export function startShape(s: Survey, roomId: string, at: V3, wall = false): Shape {
  const x: Shape = { id: newId("e"), room: roomId, pts: [], height: null, open: true, at, ...(wall ? { wall } : {}) };
  // Der ganze Raum ersetzt einzelne Wände, die man vorher von ihm gezeigt hat
  s.shapes = [...(s.shapes ?? []).filter((y) => (y.wall ? y.pts.length > 1 && (wall || y.room !== roomId) : y.pts.length > 2 && !y.open)), x];
  return x;
}

/** Steht die Wand mit diesem Durchbruch schon mit ihren Ecken fest? `n` zeigt in den Raum */
export const wallKnown = (s: Survey, roomId: string, p: V3, n: V3): boolean => shapes(s).some((x) => x.room === roomId && edgesOf(x).some((e) => dot(e.out, n) < -0.95 && Math.abs(dot(sub(p, e.a), e.out)) < 250 && dot(sub(p, e.a), sub(e.b, e.a)) > 0 && dot(sub(p, e.b), sub(e.a, e.b)) > 0));
/** Alles um einen festen Punkt vergrößern oder verkleinern. `only` = nur diese Wand und dieser Raum */
export function rescale(s: Survey, k: number, at: V3, only?: { shape: Shape; room: string }): void {
  const f = (p: V3) => add(at, sub(p, at), k), box = (x: Shape) => { x.pts = x.pts.map(f); if (x.raw) x.raw = x.raw.map(f); x.at = f(x.at); if (x.height) x.height *= k; delete x.cam; x.openings?.forEach((o) => { o.x0 *= k; o.x1 *= k; o.z0 *= k; o.z1 *= k; }); };
  for (const r of s.rooms) if (r.floor !== null && (!only || r.id === only.room)) r.floor = at.z + (r.floor - at.z) * k;
  if (only) { box(only.shape); return; }
  for (const r of s.runs) { r.start = f(r.start); for (const l of r.legs) { l.to = f(l.to); if (l.raw) l.raw *= k; } }
  for (const o of [...s.holes, ...s.devices]) o.p = f(o.p);
  s.shapes?.forEach(box);
}

/* ---------- Zielen ---------- */
/** Schnitt des Blickstrahls mit der Fläche durch `p` (null = Fläche nicht getroffen oder zu weit weg) */
export function onPlane(ray: Ray, p: V3, n: V3, max = 40_000): V3 | null {
  const k = dot(ray.d, n);
  if (Math.abs(k) < 0.03) return null;
  const t = dot(sub(p, ray.o), n) / k;
  return t > 0 && t < max ? add(ray.o, ray.d, t) : null;
}
/** Nächster Punkt auf der Geraden p + t·dir zum Blickstrahl (wenn die Fläche fast von der Seite gesehen wird) */
function nearLine(ray: Ray, p: V3, dir: V3): number {
  const w = sub(p, ray.o), b = dot(ray.d, dir), d = dot(ray.d, w), e = dot(dir, w), den = 1 - b * b;
  return den < 1e-6 ? 0 : (b * d - e) / den;
}
/** Rasten beim freien Ziehen: Winkel zu den Hauptrichtungen der Fläche, Grad */
const SNAP = 6;
export interface Aim { p: V3; /** auf eine feste Richtung gerastet */ snapped: boolean }
/**
 * Wohin zeigt die Kamera auf der aktuellen Fläche? Mit `lock` läuft der Punkt nur entlang dieser Richtung.
 * Frei: rastet waagrecht/senkrecht (Wand) bzw. gerade/45°/90° zur letzten Strecke (Boden, Decke) ein.
 */
export function aim(ray: Ray, from: V3, surf: Surface, lock: V3 | null, ref: V3 | null): Aim | null {
  const hit = onPlane(ray, from, surf.n);
  if (lock) {
    const grazing = Math.abs(dot(ray.d, surf.n)) < 0.12;
    if (!hit && !grazing) return null;
    const t = grazing || !hit ? nearLine(ray, from, lock) : dot(sub(hit, from), lock);
    return { p: add(from, lock, Math.max(0, Math.min(40_000, t))), snapped: true };
  }
  if (!hit) return null;
  const d = sub(hit, from), l = len(d);
  if (l < 1) return { p: hit, snapped: false };
  const base = surf.kind === "wand" ? UP : ref && flat(ref);
  if (base) for (let a = 0; a < 360; a += surf.kind === "wand" ? 90 : 45) {
    const r = (a * Math.PI) / 180, side = cross(surf.n, base);
    const dir = add(mul(base, Math.cos(r)), side, Math.sin(r));
    if (dot(d, dir) / l > Math.cos((SNAP * Math.PI) / 180)) return { p: add(from, dir, dot(d, dir)), snapped: true };
  }
  return { p: hit, snapped: false };
}

/* ---------- Wandsprung ---------- */
export type Jump = "hoch" | "runter" | "links" | "rechts" | "decke" | "boden";
export interface Heading { surf: Surface; lock: V3 | null; /** Bezug zum Rasten beim freien Ziehen */ ref: V3 | null; /** neue Wand um die Ecke */ corner?: "innen" | "aussen" }
/** rechts, wenn man auf die Wand schaut */
export const rightOf = (n: V3): V3 => cross(mul(n, -1), UP);
/**
 * Neue Richtung ab dem Punkt. `dir` = bisherige Richtung, `look` = Blickrichtung (falls es noch keine gibt),
 * `wall` = gemessene Wandrichtung an dieser Stelle (sonst steht die Wand quer zur Leitung).
 */
export function jump(kind: Jump, angle: number, dir: V3 | null, surf: Surface, look: V3, wall?: V3 | null): Heading {
  const a = (angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  if (kind === "decke" || kind === "boden") {
    const ref = surf.kind === "wand" ? surf.n : (dir && flat(dir)) ?? flat(look);
    return { surf: { kind, n: v3(0, 0, kind === "decke" ? -1 : 1) }, lock: null, ref };
  }
  if (kind === "hoch" || kind === "runter") {
    const z = kind === "hoch" ? 1 : -1;
    if (surf.kind !== "wand") {
      const h = (dir && flat(dir)) ?? flat(look) ?? v3(0, 1, 0);
      const n = (wall && flat(wall)) ?? mul(h, -1);
      // schräg nur in der Ebene der Wand möglich: 90° = senkrecht hoch
      const side = rightOf(n), along = Math.sign(dot(h, side)) || 1;
      return { surf: { kind: "wand", n }, lock: unit(add(mul(side, along * c), UP, z * s)), ref: null };
    }
    const h = dir && Math.abs(dir.z) < 0.98 ? flat(dir) : null;
    return { surf, lock: h ? unit(add(mul(h, c), UP, z * s)) : mul(UP, z), ref: null };
  }
  const right = kind === "rechts" ? 1 : -1;
  if (surf.kind === "wand") {
    const r = rightOf(surf.n), h = dir && flat(dir);
    if (dir && h && Math.abs(dir.z) < 0.5) {
      // waagrecht unterwegs: um die Ecke auf die nächste Wand
      const n = turn(surf.n, -right * angle), nd = turn(h, -right * angle);
      return { surf: { kind: "wand", n }, lock: nd, ref: null, corner: Math.sign(dot(h, r)) === right ? "innen" : "aussen" };
    }
    const vert = dir && Math.abs(dir.z) >= 0.5 ? Math.sign(dir.z) : 1;
    return { surf, lock: unit(add(mul(r, right * s), UP, vert * c)), ref: null };
  }
  const h = (dir && flat(dir)) ?? flat(look) ?? v3(0, 1, 0);
  return { surf, lock: turn(h, -right * angle), ref: null };
}

/* ---------- Zeichnen ---------- */
/** kürzer gilt nicht als Strecke (mm) */
export const MIN_LEG = 20;
export function startRun(s: Survey, roomId: string, p: V3, surf: Surface, device?: DeviceKind): Run {
  const r: Run = { id: newId("z"), room: roomId, start: p, surf, from: null, legs: [] };
  if (device) r.device = addDevice(s, device, p, surf, roomId).id;
  s.runs.push(r);
  return r;
}
export function addLeg(r: Run, to: V3, surf: Surface, typed = false, raw?: number): boolean {
  if (dist(endOf(r), to) < MIN_LEG) return false;
  r.legs.push({ to, surf, ...(typed ? { typed: true, ...(raw ? { raw } : {}) } : {}) });
  return true;
}
const SHORT: Partial<Record<DeviceKind, string>> = { aussengeraet: "AG", wandgeraet: "WG", kassette: "KS", truhengeraet: "TG", deckengeraet: "DG", "einweg-kassette": "EK", kanalgeraet: "KG", standgeraet: "SG" };
export function addDevice(s: Survey, kind: DeviceKind, p: V3, surf: Surface, roomId: string): Dev {
  const n = s.devices.filter((d) => d.kind === kind).length + 1;
  const d: Dev = { id: newId("g"), kind, label: `${SHORT[kind] ?? "G"} ${n}`, p, surf, room: roomId };
  s.devices.push(d);
  return d;
}
/** `surf` = Fläche, an der es gerade weitergeht: gleich nach einer Ecke ist das schon die neue Wand */
export function endWithDevice(s: Survey, r: Run, kind: DeviceKind, surf = endSurf(r)): Dev {
  const d = addDevice(s, kind, endOf(r), surf, r.room);
  r.end = { kind: "device", id: d.id };
  return d;
}
/** Wodurch kann die Leitung hier gehen? Kommt sie waagrecht an, sind es mehrere Wände: dann muss man es sagen. */
export interface HoleWay { id: "wand" | "gerade" | "links" | "rechts" | "decke" | "boden"; surf: Surface }
export function holeWays(dir: V3 | null, surf: Surface): HoleWay[] {
  const d = dir && Math.abs(dir.z) < 0.5 ? flat(dir) : null, wall = (id: HoleWay["id"], deg: number): HoleWay => ({ id, surf: { kind: "wand", n: mul(turn(d!, deg), -1) } });
  if (surf.kind === "wand") return [{ id: "wand", surf }, ...(d ? [wall("gerade", 0)] : [])];
  return [...(d ? [wall("gerade", 0), wall("links", 90), wall("rechts", -90)] : []), { id: surf.kind, surf }];
}
export function endWithHole(s: Survey, r: Run, surf = endSurf(r), side?: Surface): Hole {
  const h: Hole = { id: newId("d"), n: Math.max(0, ...s.holes.map((x) => x.n)) + 1, p: endOf(r), surf, thickness: null, room: r.room, ...(side ? { side } : {}) };
  s.holes.push(h);
  r.end = { kind: "hole", id: h.id };
  return h;
}
/** Fläche am Ende eines Zugs: die vom Gerät, wenn dort eins hängt */
const restSurf = (s: Survey, r: Run): Surface => (r.end?.kind === "device" && s.devices.find((d) => d.id === r.end!.id)?.surf) || endSurf(r);
/** neuer Zug ab dem Ende eines anderen (Gerät, Durchbruch oder offenes Ende); offene Enden laufen einfach weiter */
export function continueFrom(s: Survey, id: string): Run {
  const p = s.runs.find((r) => r.id === id)!;
  if (!p.end) return p;
  const r: Run = { id: newId("z"), room: p.room, start: endOf(p), surf: restSurf(s, p), from: p.id, legs: [] };
  s.runs.push(r);
  return r;
}
/** weitere Leitung ab dem Gerät am Anfang eines Zugs */
export function anotherFromStart(s: Survey, id: string): Run {
  const p = s.runs.find((r) => r.id === id)!;
  const r: Run = { id: newId("z"), room: p.room, start: p.start, surf: p.surf, from: p.from, legs: [], ...(p.device ? { device: p.device } : {}) };
  s.runs.push(r);
  return r;
}
/** Mitte des Durchbruchs auf der anderen Seite der Wand bzw. Decke */
export const farSide = (h: Hole, thickness: number | null): V3 => add(h.p, h.surf.n, -(thickness ?? 0));
export const farSurf = (h: Hole): Surface => ({ kind: h.surf.kind === "wand" ? "wand" : h.surf.kind === "decke" ? "boden" : "decke", n: mul(h.surf.n, -1) });
/** Durchbruch mit dem nächsten Raum verbinden: Zug geht durch die Wand und innen weiter */
export function connectHole(s: Survey, holeId: string, name: string, thickness: number | null, measured: boolean, floor: number | null): Run {
  const h = s.holes.find((x) => x.id === holeId)!;
  h.thickness = thickness; h.measured = measured && thickness !== null;
  let r = h.toRoom ? room(s, h.toRoom) : s.rooms.find((x) => x.name === name);
  if (!r) { r = { id: newId("r"), name, floor }; s.rooms.push(r); } else if (r.floor === null) r.floor = floor;
  h.toRoom = r.id;
  const prev = s.runs.find((x) => x.end?.kind === "hole" && x.end.id === holeId)!;
  const run: Run = { id: newId("z"), room: r.id, start: h.p, surf: h.surf, from: prev.id, legs: [] };
  const q = farSide(h, thickness);
  if (thickness) run.legs.push({ to: q, surf: farSurf(h), through: h.n, ...(measured ? {} : { typed: true }) });
  else run.surf = farSurf(h);
  s.runs.push(run);
  return run;
}
/** noch nicht verbundene Durchbrüche */
export const openHoles = (s: Survey): Hole[] => s.holes.filter((h) => !h.toRoom);
/** eigener Eintrag für den Raum, in dem man laut Grundriss steht; `same` vergleicht zwei Standorte */
export function roomAtSpot(s: Survey, spot: { x: number; y: number }, name: string | null, floor: number, same: (a: { x: number; y: number }) => boolean): Room {
  const have = s.rooms.find((r) => r.spot && r.floor === floor && same(r.spot)); if (have) return have;
  const first = s.rooms.length === 1 && !s.rooms[0].spot && !s.runs.length ? s.rooms[0] : null, r = first ?? { id: newId("r"), name: "", floor };
  if (first) r.name = ""; else s.rooms.push(r);
  r.name = name ?? nextRoomName(s); r.floor = floor; r.spot = spot; return r;
}
export const nextRoomName = (s: Survey): string => { let n = 1; while (s.rooms.some((r) => r.name === `Raum ${n}`)) n++; return `Raum ${n}`; };

/** Strecke auf eine Länge bringen: alles dahinter rückt mit */
function resize(s: Survey, r: Run, i: number, mm: number): void {
  const l = r.legs[i], a = i ? r.legs[i - 1].to : r.start, d = unit(sub(l.to, a)), shift = mul(d, mm - dist(a, l.to));
  const move = (run: Run, from: number) => {
    if (from < 0) run.start = add(run.start, shift);
    for (let k = Math.max(0, from); k < run.legs.length; k++) run.legs[k].to = add(run.legs[k].to, shift);
    if (run.end) { const e = run.end, o = e.kind === "hole" ? s.holes.find((x) => x.id === e.id) : s.devices.find((x) => x.id === e.id); if (o) o.p = add(o.p, shift); }
    for (const c of s.runs) if (c.from === run.id && c !== run) move(c, -1);
  };
  move(r, i);
}
/** Maß einer Strecke eintippen: alles dahinter rückt mit; mit `fit` rechnen die übrigen Kameramaße im Verhältnis mit */
export function setLength(s: Survey, runId: string, i: number, mm: number): boolean {
  const r = s.runs.find((x) => x.id === runId), l = r?.legs[i];
  if (!r || !l || !(mm >= 1)) return false;
  if (!l.typed) l.raw ??= legLength(r, i);
  l.typed = true;
  if (l.through) { const h = s.holes.find((x) => x.n === l.through); if (h) { h.thickness = mm; h.measured = false; } }
  resize(s, r, i, mm);
  if (s.fit) refit(s);
  return true;
}
const upright = (r: Run, i: number): boolean => { const a = i ? r.legs[i - 1].to : r.start; return Math.abs(r.legs[i].to.z - a.z) > 0.7 * legLength(r, i); };
/**
 * Verhältnis echt : Kamera aus allen Strecken, zu denen beides bekannt ist. Senkrechte und waagrechte Strecken weichen
 * verschieden ab, deshalb getrennt; fehlt eine Art, gilt das Verhältnis der anderen. 1 = noch nichts eingetippt.
 */
export function ratios(s: Survey): { up: number; flat: number; count: number } {
  const sum = { up: [0, 0], flat: [0, 0] }; let count = 0;
  for (const r of s.runs) r.legs.forEach((l, i) => { if (!l.typed || !l.raw || l.through) return; const t = sum[upright(r, i) ? "up" : "flat"]; t[0] += legLength(r, i); t[1] += l.raw; count++; });
  const q = ([a, b]: number[]) => (b > 0 ? Math.min(2, Math.max(0.5, a / b)) : null), up = q(sum.up), flat_ = q(sum.flat);
  return { up: up ?? flat_ ?? 1, flat: flat_ ?? up ?? 1, count };
}
/** Alle nicht eingetippten Strecken neu aus dem Kameramaß berechnen (mehrfach aufrufbar, `fit` aus = reine Kameramaße) */
export function refit(s: Survey): void {
  const k = s.fit ? ratios(s) : { up: 1, flat: 1, count: 0 };
  for (const r of s.runs) for (let i = 0; i < r.legs.length; i++) {
    const l = r.legs[i]; if (l.typed || l.through) continue;
    if (!k.count && !l.raw) continue;
    l.raw ??= legLength(r, i);
    const want = l.raw * (upright(r, i) ? k.up : k.flat);
    if (Math.abs(want - legLength(r, i)) > 0.01) resize(s, r, i, want);
  }
}
/** Alle Strecken der Reihe nach mit Nummer und verständlichem Namen */
export interface LegInfo { run: string; i: number; n: number; name: string; mm: number; typed: boolean; through: boolean; mid: V3 }
export function legList(s: Survey): LegInfo[] {
  const out: LegInfo[] = [];
  for (const r of s.runs) r.legs.forEach((l, i) => {
    const a = i ? r.legs[i - 1].to : r.start, d = unit(sub(l.to, a)), side = l.surf.kind === "wand" ? dot(d, rightOf(l.surf.n)) : 0;
    const way = d.z > 0.7 ? "hoch" : d.z < -0.7 ? "runter" : l.surf.kind === "boden" ? "am Boden" : l.surf.kind === "decke" ? "an der Decke" : Math.abs(d.z) > 0.2 ? `schräg nach ${side > 0 ? "rechts" : "links"}` : `nach ${side > 0 ? "rechts" : "links"}`;
    out.push({ run: r.id, i, n: out.length + 1, name: `${room(s, r.room).name}: ${l.through ? `Loch ${l.through} (Wanddicke)` : way}`, mm: legLength(r, i), typed: !!l.typed, through: !!l.through, mid: mul(add(a, l.to), 0.5) });
  });
  return out;
}

/* ---------- Stellen, ab denen es weitergeht ---------- */
export interface Spot { run: string; /** am Anfang des Zugs (weitere Leitung ab dem Außengerät) */ atStart: boolean; text: string; p: V3; surf: Surface; room: string }
export function spots(s: Survey): Spot[] {
  const out: Spot[] = [];
  const seen = new Set<string>();
  for (const r of s.runs) {
    if (r.device && !seen.has(r.device)) { seen.add(r.device); out.push({ run: r.id, atStart: true, text: `${s.devices.find((d) => d.id === r.device)!.label} (weitere Leitung)`, p: r.start, surf: r.surf, room: r.room }); }
    if (r.end?.kind === "device") out.push({ run: r.id, atStart: false, text: `${s.devices.find((d) => d.id === r.end!.id)!.label} (Leitung fortführen)`, p: endOf(r), surf: restSurf(s, r), room: r.room });
    else if (!r.end && r.legs.length) out.push({ run: r.id, atStart: false, text: `Letzter Punkt (${room(s, r.room).name})`, p: endOf(r), surf: endSurf(r), room: r.room });
  }
  return out;
}
/** Höhe über dem Fußboden des Raums (null = Boden dort nicht gemessen) */
export function heightIn(s: Survey, roomId: string, p: V3): number | null { const f = room(s, roomId).floor; return f === null ? null : p.z - f; }
/** Gerät schaut von der Wand weg */
export const facing = (surf: Surface): number => (surf.kind === "wand" ? yawOf(surf.n) + 90 : 0);

/** gespeicherten Stand prüfen (nur was ganz stimmt) */
export function readSurvey(text: string | null): Survey | null {
  if (!text) return null;
  try {
    const s = JSON.parse(text) as Survey;
    if (s?.v !== 1 || ![s.rooms, s.runs, s.holes, s.devices].every(Array.isArray) || !s.rooms.length) return null;
    const ok = (p: V3) => p && [p.x, p.y, p.z].every(Number.isFinite);
    return s.runs.every((r) => ok(r.start) && ok(r.surf?.n) && r.legs.every((l) => ok(l.to) && ok(l.surf?.n))) && s.holes.every((h) => ok(h.p)) && s.devices.every((d) => ok(d.p)) && (s.shapes === undefined || (Array.isArray(s.shapes) && s.shapes.every((x) => Array.isArray(x.pts) && x.pts.every(ok) && ok(x.at)))) ? s : null;
  } catch { return null; }
}
