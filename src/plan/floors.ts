/**
 * Leitungen über mehrere Geschosse. In einem Plan mit Gebäude hat jedes Geschoss sein eigenes Blatt. Geht eine Leitung im nächsten
 * Geschoss weiter, merken sich beide Enden das Gegenstück (`floors`), dazwischen liegt ein senkrechtes Stück.
 * Es gehört der unteren Leitung: Sie zählt die Länge, zeigt es räumlich und braucht den Deckendurchbruch.
 * `syncFloors` läuft nach jeder Änderung: Es zieht das Gegenstück mit, rechnet die Höhe neu und räumt tote Verweise weg.
 */
import type { Point } from "../viewport";
import { activeLevel, endTaken, levelById, looseEnds, sameLineKind, type Line, type LooseEnd } from "./levels";
import type { FloorEnd, PlanLevel, PlanPage, PlanProject } from "./model";

/** gleiche Leitungsart; Leitungen verschiedener Art gehen nicht ineinander über */
const fits = (a: Line, b: Line): boolean => sameLineKind(a, b) && (a.type !== "pipe" || b.type !== "pipe" || a.kind === b.kind);
const isLine = (e: PlanPage["elements"][number] | undefined): e is Line => e?.type === "pipe" || e?.type === "duct";
const key = (atStart: boolean): "start" | "end" => (atStart ? "start" : "end");
const SIDES = [true, false];
const endOf = (e: Line, atStart: boolean): Point => (atStart ? e.points[0] : e.points[e.points.length - 1]);
export const floorOf = (e: Line, atStart: boolean): FloorEnd | undefined => e.floors?.[key(atStart)];
function setFloor(e: Line, atStart: boolean, f: FloorEnd | null): void {
  const o = { ...e.floors }; if (f) o[key(atStart)] = f; else delete o[key(atStart)];
  if (o.start || o.end) e.floors = o; else delete e.floors;
}
/** senkrechte Stücke ins Geschoss darüber (mm) */
export const floorRise = (e: Line): number => SIDES.reduce((s, a) => s + Math.max(0, floorOf(e, a)?.dz ?? 0), 0);
export const storeyName = (g: PlanPage): string => g.name.split(" · ")[0];

export interface FloorRef { page: string; id: string; atStart: boolean }
const pageOf = (p: PlanProject, id: string): PlanPage | undefined => p.pages.find((g) => g.id === id);
const lineIn = (g: PlanPage | undefined, id: string): Line | undefined => { const e = g?.elements.find((x) => x.id === id); return isLine(e) ? e : undefined; };
/** Geschosse desselben Gebäudes, von unten nach oben */
export const storeysOf = (p: PlanProject, g: PlanPage): PlanPage[] => (g.house ? p.pages.filter((x) => x.house?.id === g.house!.id).sort((a, b) => a.house!.z - b.house!.z) : []);
export function neighbours(p: PlanProject, g: PlanPage): { up?: PlanPage; down?: PlanPage } { const all = storeysOf(p, g), i = all.indexOf(g); return i < 0 ? {} : { up: all[i + 1], down: all[i - 1] }; }

const zOf = (g: PlanPage, e: Line, atStart: boolean): number => g.house!.z + (e.heights[key(atStart)] ?? levelById(g, e.level).height);

export function linkFloors(p: PlanProject, a: FloorRef, b: FloorRef): boolean {
  const ga = pageOf(p, a.page), gb = pageOf(p, b.page), la = lineIn(ga, a.id), lb = lineIn(gb, b.id);
  if (!ga?.house || !gb?.house || ga === gb || ga.house.id !== gb.house.id || !la || !lb || !fits(la, lb) || endTaken(ga, la, a.atStart) || endTaken(gb, lb, b.atStart)) return false;
  const dz = zOf(gb, lb, b.atStart) - zOf(ga, la, a.atStart);
  setFloor(la, a.atStart, { ...b, dz }); setFloor(lb, b.atStart, { ...a, dz: -dz }); return true;
}
/** Verbindung ins andere Geschoss lösen, beim Leitungspaket für alle Leitungen */
export function unlinkFloor(p: PlanProject, r: FloorRef): void {
  const g = pageOf(p, r.page), l = lineIn(g, r.id), f = l && floorOf(l, r.atStart); if (!g || !l || !f) return;
  for (const x of g.elements) {
    const q = isLine(x) && (x === l || (l.bundle && x.bundle === l.bundle)) ? floorOf(x, r.atStart) : undefined; if (!q || q.page !== f.page) continue;
    const o = lineIn(pageOf(p, q.page), q.id); if (o && floorOf(o, q.atStart)?.id === x.id) setFloor(o, q.atStart, null); setFloor(x as Line, r.atStart, null);
  }
}

/** Ende auf eine neue Stelle setzen; ein gerades letztes Stück bleibt gerade */
function moveEnd(e: Line, atStart: boolean, to: Point): void {
  const P = e.points, i = atStart ? 0 : P.length - 1, n = atStart ? 1 : -1, a = P[i], b = P[i + n], c = P[i + 2 * n], flat = b && Math.abs(a.y - b.y) < 0.01, up = b && Math.abs(a.x - b.x) < 0.01;
  if (b && c && flat && !up && Math.abs(b.x - c.x) < 0.01) P[i + n] = { x: b.x, y: to.y };
  else if (b && c && up && !flat && Math.abs(b.y - c.y) < 0.01) P[i + n] = { x: to.x, y: b.y };
  P[i] = { ...to };
}

export function syncFloors(p: PlanProject, before?: PlanProject | null): void {
  type End = { g: PlanPage; e: Line; atStart: boolean; f: FloorEnd };
  const all: End[] = [];
  for (const g of p.pages) for (const e of g.elements) if (isLine(e) && e.floors) for (const atStart of SIDES) { const f = floorOf(e, atStart); if (f) all.push({ g, e, atStart, f }); }
  if (!all.length) return;
  const was = (g: PlanPage, e: Line, s: boolean): Point | null => { const o = lineIn(before ? pageOf(before, g.id) : undefined, e.id); return o ? endOf(o, s) : null; };
  const points = (f: FloorEnd, g: PlanPage, e: Line, s: boolean): boolean => f.page === g.id && f.id === e.id && f.atStart === s;
  // Leitung wurde geteilt oder zusammengefügt: das Stück mit diesem Ende übernimmt. Eine Kopie bekommt nichts.
  for (const a of all) {
    const o = lineIn(pageOf(p, a.f.page), a.f.id), back = o && floorOf(o, a.f.atStart); if (!o || !back || points(back, a.g, a.e, a.atStart)) continue;
    const other = lineIn(pageOf(p, back.page), back.id), of = other && floorOf(other, back.atStart);
    if (!of || of.id !== o.id || of.atStart !== a.f.atStart) setFloor(o, a.f.atStart, { page: a.g.id, id: a.e.id, atStart: a.atStart, dz: -a.f.dz });
  }
  for (const a of all) {
    const f = floorOf(a.e, a.atStart), g = f && pageOf(p, f.page), o = f && lineIn(g, f.id), back = o && floorOf(o, f!.atStart); if (!f) continue;
    if (!g || !o || !back || g === a.g || !fits(o, a.e) || !points(back, a.g, a.e, a.atStart)) { setFloor(a.e, a.atStart, null); continue; }
    const A = endOf(a.e, a.atStart), B = endOf(o, f.atStart);
    if (Math.hypot(A.x - B.x, A.y - B.y) > 0.01) {
      const a0 = was(a.g, a.e, a.atStart), b0 = was(g, o, f.atStart), moved = (x: Point | null, y: Point) => !!x && Math.hypot(x.x - y.x, x.y - y.y) > 0.01;
      if (moved(b0, B) && !moved(a0, A)) moveEnd(a.e, a.atStart, B); else moveEnd(o, f.atStart, A);
    }
    if (a.g.house && g.house) { const dz = zOf(g, o, f.atStart) - zOf(a.g, a.e, a.atStart); if (Math.abs(dz - f.dz) > 0.01) setFloor(a.e, a.atStart, { ...f, dz }); const q = floorOf(o, f.atStart)!; if (Math.abs(q.dz + dz) > 0.01) setFloor(o, f.atStart, { ...q, dz: -dz }); }
  }
  // Leitungspakete: Was auf beiden Seiten mitläuft, geht auch zusammen durch die Decke
  for (const a of all) {
    const f = floorOf(a.e, a.atStart), g = f && pageOf(p, f.page), o = f && lineIn(g, f.id); if (!g || !o || !a.e.bundle || !o.bundle) continue;
    const A = endOf(a.e, a.atStart), near = (x: Line, s: boolean) => { const q = endOf(x, s); return Math.hypot(q.x - A.x, q.y - A.y) < 1; };
    for (const x of a.g.elements) {
      if (!isLine(x) || x === a.e || x.bundle !== a.e.bundle || !near(x, a.atStart) || floorOf(x, a.atStart)) continue;
      const y = g.elements.find((q): q is Line => isLine(q) && q !== o && q.bundle === o.bundle && fits(q, x) && near(q, f.atStart) && !endTaken(g, q, f.atStart));
      if (y) linkFloors(p, { page: a.g.id, id: x.id, atStart: a.atStart }, { page: g.id, id: y.id, atStart: f.atStart });
    }
  }
}

/** Freie Leitungsenden in den Geschossen direkt darunter und darüber: hier weiterzeichnen */
export function floorEnds(p: PlanProject, page: PlanPage, dedupe = true): LooseEnd[] {
  const { up, down } = neighbours(p, page), here = activeLevel(page);
  return [down, up].flatMap((g) => (g ? looseEnds(g, "", dedupe).filter((le) => !le.line.slope).map((le) => ({ ...le, level: { ...here, name: storeyName(g) } as PlanLevel, floor: g.id })) : []));
}
/** Dieselbe Leitung in allen Geschossen: je Blatt ein Stück, das eigene zuerst */
export function floorStrand(p: PlanProject, page: string, id: string): { page: PlanPage; id: string }[] {
  const g0 = pageOf(p, page); if (!g0) return [];
  const out = [{ page: g0, id }], seen = new Set([id]), done = new Set<string>();
  for (let i = 0; i < out.length; i++) {
    const { page: g, id: k } = out[i], L = g.elements.filter(isLine), part = new Set([k]);
    for (let grew = true; grew; ) { grew = false; for (const x of L) if (!part.has(x.id) && ((x.join && part.has(x.join.id)) || L.some((y) => part.has(y.id) && y.join?.id === x.id))) { part.add(x.id); grew = true; } }
    for (const x of L) if (part.has(x.id) && !done.has(x.id)) { done.add(x.id); for (const s of SIDES) { const f = floorOf(x, s), h = f && pageOf(p, f.page); if (h && !seen.has(f!.id) && !done.has(f!.id)) { seen.add(f!.id); out.push({ page: h, id: f!.id }); } } }
  }
  return out;
}

/** Ganzes Haus als ein Blatt, nur zum Rechnen (Weg bis zum Außengerät, Zahl der Innengeräte): Geschosse werden zu Ebenen */
export function wholeHouse(p: PlanProject, page: PlanPage): PlanPage {
  const pages = storeysOf(p, page); if (pages.length < 2 || !pages.some((g) => g.elements.some((e) => isLine(e) && e.floors))) return page;
  const levels: PlanLevel[] = [], elements: PlanPage["elements"] = [], lid = (g: PlanPage, l: string | undefined) => `${g.id}/${levelById(g, l).id}`;
  for (const g of pages) {
    for (const id of new Set(["", ...(g.levels ?? []).map((l) => l.id)])) { const l = levelById(g, id); if (!levels.some((x) => x.id === lid(g, l.id))) levels.push({ ...l, id: lid(g, l.id), height: l.height + g.house!.z }); }
    for (const e of g.elements) if (e.type === "device" || e.type === "fitting" || isLine(e)) { const c = structuredClone(e); c.level = lid(g, e.level); if (isLine(c)) for (const k of ["start", "end"] as const) if (c.heights[k] !== null) c.heights[k]! += g.house!.z; elements.push(c); }
  }
  const L = elements.filter(isLine), done = new Set<string>();
  const turn = (l: Line): void => {
    l.points.reverse(); const dev = l.deviceId ?? null; l.deviceId = l.endDeviceId ?? null; l.endDeviceId = dev; [l.heights.start, l.heights.end] = [l.heights.end, l.heights.start];
    l.floors = { start: l.floors?.end, end: l.floors?.start }; if (l.along) l.along.atStart = !l.along.atStart;
    for (const x of L) { if (x.join?.id === l.id) x.join.atStart = !x.join.atStart; if (x.along?.id === l.id) x.along.toStart = !x.along.toStart; for (const k of ["start", "end"] as const) { const f = x.floors?.[k]; if (f?.id === l.id) x.floors = { ...x.floors, [k]: { ...f, atStart: !f.atStart } }; } }
  };
  for (const l of L) for (const f0 of [floorOf(l, true), floorOf(l, false)]) {
    const o = f0 && L.find((x) => x.id === f0.id), pair = o && [l.id, o.id].sort().join("|"); if (!o || done.has(pair!)) continue; done.add(pair!);
    // verbunden wird immer am Anfang einer Leitung; zeigen beide mit dem Ende hierher, wird eine umgedreht
    const side = (a: Line, b: Line) => SIDES.find((s) => floorOf(a, s)?.id === b.id);
    if (side(l, o) === false && side(o, l) === false) { const free = [l, o].find((x) => !x.join && !floorOf(x, true)); if (free) turn(free); }
    const [a, b] = side(l, o) ? [l, o] : [o, l]; if (!side(a, b) || a.join) continue;
    // das senkrechte Stück steht jetzt an der Verbindung und zählt nur dort
    const s = side(b, a); a.join = { id: b.id, atStart: s === true, dz: floorOf(a, true)!.dz }; setFloor(a, true, null); if (s !== undefined) setFloor(b, s, null);
  }
  return { ...page, levels, activeLevel: levels[0].id, elements };
}
