/** Winkel eines schrägen oder senkrechten Stücks nachträglich ändern: Der Anfang bleibt, das nächste Stück rückt nach (samt Begleitleitungen). */
import type { Point } from "../viewport";
import type { Duct, Pipe, PlanPage } from "./model";
import { angleOf, runOf } from "./smartBuild";

type Line = Pipe | Duct;
const isLine = (e: unknown): e is Line => (e as Line).type === "pipe" || (e as Line).type === "duct";
const d2 = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y), near = (a: Point, b: Point): boolean => d2(a, b) < 1;
export interface Tilt { line: Line; next: Line; /** Richtung in der Draufsicht */ u: Point; rise: number; up: boolean; angle: number; /** flachster möglicher Winkel */ min: number }

/** Höhensprung an dieser Leitung (sie selbst oder das Stück davor bzw. dahinter), dessen Winkel sich ändern lässt */
export function tiltAt(page: PlanPage, id: string): Tilt | null {
  const L = page.elements.filter(isLine), e = L.find((x) => x.id === id);
  if (!e) return null;
  const prev = e.join && !e.join.atStart ? L.find((x) => x.id === e.join!.id) : undefined;
  for (const s of [e, ...L.filter((x) => x.join?.id === e.id && !x.join.atStart), ...(prev ? [prev] : [])]) {
    const a = s.heights.start, b = s.heights.end;
    if (!s.slope || s.points.length !== 2 || a === null || b === null || Math.abs(a - b) < 1) continue;
    const after = L.filter((x) => x.join?.id === s.id && !x.join.atStart), next = after[0];
    // nur ein waagrechtes Stück kann nachrücken
    if (after.length !== 1 || next.slope || next.points.length < 2 || !near(next.points[0], s.points[1])) continue;
    const [p, q] = s.points, far = next.points[1], len = d2(p, far), u = { x: (far.x - p.x) / len, y: (far.y - p.y) / len }, run = d2(p, q);
    if (len < 100 || (run > 1 && Math.abs((q.x - p.x) * u.y - (q.y - p.y) * u.x) > 1)) continue;
    const rise = Math.abs(b - a), min = angleOf(rise, len - 50);
    if (min < 80) return { line: s, next, u, rise, up: b > a, angle: angleOf(rise, run), min };
  }
  return null;
}
/** Winkel setzen (Grad zur Waagrechten, ab 89° senkrecht); ändert die Seite direkt */
export function retilt(page: PlanPage, t: Tilt, angle: number): void {
  const p = t.line.points[0], run = angle >= 89 ? 0 : runOf(t.rise, Math.max(t.min, angle)), q = { x: p.x + t.u.x * run, y: p.y + t.u.y * run }, L = page.elements.filter(isLine);
  const mates = (e: Line): Line[] => L.filter((x) => x.id === e.id || (!!e.bundle && x.bundle === e.bundle && x.points.length === e.points.length && x.points.every((v, i) => near(v, e.points[i]))));
  const S = mates(t.line), N = mates(t.next);
  for (const x of S) x.points = [{ ...p }, { ...q }];
  for (const x of N) x.points = [{ ...q }, ...x.points.slice(1)];
}
