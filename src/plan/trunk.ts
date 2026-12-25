/**
 * Gemeinsame Strecke: Mehrere Innengeräte an einem Außengerät. Jedes hat seine eigene Leitung; trifft sie auf eine andere, läuft sie
 * ab dort daneben weiter, ohne Abzweig. Gespeichert wird nur, wo sie dazukommt (`along`). Weg und Länge bis zum Außengerät werden daraus
 * berechnet und stimmen deshalb auch, wenn man die andere Leitung verschiebt.
 */
import type { Point } from "../viewport";
import { BOXES, type Box } from "../klima/presets";
import { DEVICE_KIND } from "./elements";
import { levelOfElement, ownLength, riserOf, type Line } from "./levels";
import type { Device, DeviceKind, Duct, Pipe, PlanPage } from "./model";
import { INDOOR, deviceOfEnd, endPoint, familyOf, linkTol, nearestOn, networkOf } from "./network";

export const OUTDOOR: readonly DeviceKind[] = ["aussengeraet", "aussengeraet-gross"];
const isTarget = (d: Device): boolean => OUTDOOR.includes(d.kind) || d.kind === "verteiler";

/** Stück einer anderen Leitung, neben der es weitergeht, in Laufrichtung; `f` = Anteil von deren Anfang (0) bis Ende (1) */
export interface Leg { line: Line; points: (Point & { f: number })[] }
export interface Route {
  legs: Leg[];
  /** Fortsetzungen, deren senkrechtes Stück mitbenutzt wird */
  risers: Line[];
  /** Länge der gemeinsamen Strecke mit senkrechten Stücken (Welt-mm) */
  length: number;
  /** Gerät am Ende des Wegs; null = noch keins gezeichnet */
  device: Device | null;
}

const isLine = (e: PlanPage["elements"][number]): e is Line => e.type === "pipe" || e.type === "duct";
const d2 = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Weg ab einer Stelle auf `start` bis zu deren Anfang bzw. Ende und über Fortsetzungen weiter bis zum Gerät */
function walk(page: PlanPage, start: Line, from: Point, toStart: boolean): Route {
  const lines = page.elements.filter(isLine), out: Route = { legs: [], risers: [], length: 0, device: null }, seen = new Set<string>(), tol = linkTol(page);
  let cur = start, at = nearestOn(from, start.points);
  while (!seen.has(cur.id)) {
    seen.add(cur.id);
    const P = cur.points, cum = [0];
    for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + d2(P[i - 1], P[i]));
    const total = cum[P.length - 1], here = cum[at.seg] + at.t * d2(P[at.seg], P[at.seg + 1]);
    // senkrechtes Stück: in der Draufsicht ohne Länge, zählt immer ganz
    const f = (s: number, i: number) => (total > 1 ? s / total : i / (P.length - 1)), mine = total > 1 ? here / total : toStart ? 1 : 0;
    const rest = P.map((p, i) => ({ x: p.x, y: p.y, f: f(cum[i], i) })).filter((p) => (toStart ? p.f < mine - 1e-9 : p.f > mine + 1e-9));
    out.legs.push({ line: cur, points: [{ ...at.at, f: mine }, ...(toStart ? rest.reverse() : rest)] });
    const part = toStart ? mine : 1 - mine, { start: a, end: b, vertical } = cur.heights;
    if (part > 1e-6) out.length += part * (ownLength(cur) + (!cur.slope && a !== null && b !== null ? Math.abs(b - a) : 0)) + Math.abs(vertical ?? 0);
    out.device = deviceOfEnd(page, cur, toStart);
    if (out.device) break;
    const on = cur.along?.atStart === toStart ? lines.find((x) => x.id === cur.along!.id) : undefined, p = endPoint(cur, toStart);
    if (on) { toStart = cur.along!.toStart; cur = on; at = nearestOn(p, on.points); continue; }
    const back = toStart && cur.join ? lines.find((x) => x.id === cur.join!.id) : undefined, id = cur.id, side = toStart;
    const ahead = back ? undefined : lines.find((x) => x.join?.id === id && x.join.atStart === side && familyOf(x) === familyOf(cur));
    if (back) { const r = riserOf(page, cur); out.risers.push(cur); out.length += r?.length ?? 0; toStart = !cur.join!.atStart; cur = back; at = nearestOn(endPoint(back, !toStart), back.points); if (!toStart) at = { ...at, seg: 0, t: 0 }; continue; }
    if (ahead) { out.risers.push(ahead); out.length += riserOf(page, ahead)?.length ?? 0; cur = ahead; toStart = false; at = { seg: 0, t: 0, dist: 0, at: ahead.points[0] }; continue; }
    // geteilte Leitung: am selben Punkt geht genau eine gleiche weiter
    const lv = levelOfElement(page, cur).id, next = lines.flatMap((x) => (x.id === id || familyOf(x) !== familyOf(cur) || levelOfElement(page, x).id !== lv || (x.bundle && x.bundle === cur.bundle) ? [] : [true, false].filter((s) => x.along?.atStart !== s && d2(endPoint(x, s), p) <= tol).map((s) => ({ x, s }))));
    if (next.length !== 1) break;
    cur = next[0].x; toStart = !next[0].s; at = next[0].s ? { seg: 0, t: 0, dist: 0, at: cur.points[0] } : { seg: cur.points.length - 2, t: 1, dist: 0, at: cur.points[cur.points.length - 1] };
  }
  return out;
}

/** Gemeinsame Strecke dieser Leitung; null = sie hat keine (oder das Ende wurde von der anderen Leitung weggezogen) */
export function routeOf(page: PlanPage, l: Line): Route | null {
  const a = l.along;
  if (!a) return null;
  const host = page.elements.find((x): x is Line => x.id === a.id && isLine(x)), p = endPoint(l, a.atStart);
  if (!host || host === l || levelOfElement(page, host).id !== levelOfElement(page, l).id || nearestOn(p, host.points).dist > linkTol(page)) return null;
  return walk(page, host, p, a.toStart);
}
export const sharedLength = (page: PlanPage, l: Line): number => routeOf(page, l)?.length ?? 0;

export interface Rider { line: Line; route: Route }
/** Alle Leitungen des Blatts, die ein Stück neben einer anderen laufen */
export const ridersOf = (page: PlanPage): Rider[] => page.elements.flatMap((e) => { const route = isLine(e) && e.along ? routeOf(page, e) : null; return route ? [{ line: e as Line, route }] : []; });
/** Leitung, die im Plan für ihr ganzes Paket steht */
export const leads = (l: Line): boolean => l.type === "pipe" && !l.lane;

export interface Meeting { hostId: string; toStart: boolean; device: Device | null; host: Line }
/** Trifft dieses Ende auf eine andere Kältemittelleitung? Dann geht es dort in diese Richtung zum Außengerät. */
export function meetingOf(page: PlanPage, id: string, atStart: boolean): Meeting | null {
  const l = page.elements.find((e): e is Pipe => e.id === id && e.type === "pipe");
  if (!l || !l.kind.startsWith("kaelte")) return null;
  const n = networkOf(page).nodeOf(id, atStart), own = deviceOfEnd(page, l, !atStart), p = endPoint(l, atStart);
  if (!n || n.device || n.riser || n.fitting || (own && isTarget(own))) return null;
  if (!n.along && n.degree < 3) return null; // nur verlängert, kein Abzweig
  const line = (x: string) => page.elements.find((e): e is Line => e.id === x && isLine(e))!;
  // die Hauptleitung des Pakets zuerst: An ihr hängt der Weg
  const ways = [...n.through.flatMap((o) => [true, false].map((s) => ({ id: o.id, s }))), ...n.ends.filter((r) => r.id !== id).map((r) => ({ id: r.id, s: !r.atStart }))]
    .map((w) => ({ hostId: w.id, toStart: w.s, host: line(w.id), device: walk(page, line(w.id), p, w.s).device })).sort((a, b) => Math.abs(a.host.lane ?? 0) - Math.abs(b.host.lane ?? 0));
  return ways.find((w) => w.device && isTarget(w.device)) ?? (() => { const free = ways.filter((w) => !w.device); return free.length === 1 && ways.some((w) => w.device && INDOOR.includes(w.device.kind)) ? free[0] : null; })();
}

/** Was einzeln bis zum Außengerät geht: Kältemittel und Strom. Kondensat läuft zusammen in eine Leitung. */
export const runsAlone = (k: Pipe["kind"]): boolean => k.startsWith("kaelte") || k === "elektro";
/** Eigene Leitung daneben (`m`) oder Abzweig (null): gilt für das ganze Leitungspaket; Kabelkanal und Kondensat bleiben verbunden */
export function setAlong(page: PlanPage, id: string, atStart: boolean, m: Meeting | null): void {
  const l = page.elements.find((e): e is Pipe => e.id === id && e.type === "pipe");
  if (!l) return;
  const p = endPoint(l, atStart);
  for (const x of page.elements) if (x.type === "pipe" && runsAlone(x.kind) && (x === l || (l.bundle && x.bundle === l.bundle && d2(endPoint(x, atStart), p) < 1))) { if (m) x.along = { id: m.hostId, atStart, toStart: m.toStart }; else delete x.along; }
}

/** Innengeräte, die mit Kältemittel an diesem Außengerät hängen (auch über eine Verteilerbox) */
export function indoorsAt(page: PlanPage, d: Device): Device[] {
  const sys = networkOf(page).systems.filter((s) => s.family.startsWith("rohr|kaelte")), out = new Map<string, Device>(), seen = new Set([d.id]), todo = [d.id];
  while (todo.length) {
    const id = todo.pop()!;
    for (const s of sys) if (s.devices.some((x) => x.id === id)) for (const x of s.devices) {
      if (INDOOR.includes(x.kind)) out.set(x.id, x);
      else if (x.kind === "verteiler" && !seen.has(x.id)) { seen.add(x.id); todo.push(x.id); }
    }
  }
  return [...out.values()];
}
/** Hängen mehr Innengeräte dran, als beim Setzen gesagt? Dann wächst das Außengerät mit. */
export function growOutdoor(page: PlanPage): void {
  for (const d of page.elements) if (d.type === "device" && OUTDOOR.includes(d.kind)) { const n = indoorsAt(page, d).length; if (n > (d.units ?? 1)) d.units = n; }
}
export const nameOfDevice = (d: Device): string => d.label || DEVICE_KIND[d.kind].label;

/** Platzbedarf im Kanal (mm): Kupfer mit 9 mm Dämmung, Kabel etwa 11 mm; null = Maß offen */
const bulk = (p: Pipe): number | null => (p.kind === "elektro" ? 11 : p.diameter === null ? null : p.kind.startsWith("kaelte") ? p.diameter + 18 : p.diameter + 2);
const FILL = 0.85;
export interface DuctCheck { duct: Duct; /** Klimaleitungen nebeneinander */ count: number; /** passt so */ ok: boolean; /** kleinste Größe, die reicht; null = keine, dann zwei Kanäle */ box: Box | null }
/** Reicht der Kabelkanal, in dem diese Leitung mitläuft? null = kein gemeinsamer Kanal oder Maße offen */
export function ductCheck(page: PlanPage, id: string): DuctCheck | null {
  const l = page.elements.find((e): e is Line => e.id === id && isLine(e)), route = l && routeOf(page, l), riders = route ? ridersOf(page) : [];
  let worst: DuctCheck | null = null;
  for (const leg of route?.legs ?? []) {
    const duct = page.elements.find((e): e is Duct => e.type === "duct" && e.medium === "kabel" && !!e.bundle && e.bundle === leg.line.bundle);
    if (!duct) continue;
    const pipes = [...page.elements.filter((e): e is Pipe => e.type === "pipe" && e.bundle === duct.bundle), ...riders.filter((r) => r.route.legs.some((x) => x.line.bundle === duct.bundle)).map((r) => r.line).filter((x): x is Pipe => x.type === "pipe")];
    const sizes = pipes.map(bulk);
    if (sizes.some((s) => s === null)) continue;
    const need = sizes.reduce<number>((s, x) => s + x! * x!, 0), fits = (b: Box) => need <= b.w * b.h * FILL;
    const c: DuctCheck = { duct, count: new Set(pipes.filter((p) => p.kind.startsWith("kaelte")).map((p) => p.bundle ?? p.id)).size, ok: duct.width !== null && duct.height !== null && fits({ w: duct.width, h: duct.height }), box: [...BOXES].sort((a, b) => a.w * a.h - b.w * b.h).find(fits) ?? null };
    if (!worst || (worst.ok && !c.ok)) worst = c;
  }
  return worst;
}
