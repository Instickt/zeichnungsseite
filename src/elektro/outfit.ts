/** Raum ausstatten: setzt Schalter, Leuchten, Steckdosen, Datendosen und Rauchmelder nach Raumart. Alles bleibt danach frei verschiebbar. */
import type { Point } from "../viewport";
import { pointInPolygon } from "../plan/polygon";
import { innerPoint } from "./site";
import { boxOf, height, need, type Dev, type Kind, type Level, type Room, type Site } from "./model";

export interface Side { a: Point; u: Point; len: number; dir: number; free: [number, number][]; doors: { from: number; to: number; latch: 1 | -1 }[]; wins: { from: number; to: number; sill: number; h: number }[] }
const NEAR = 260;
export const turned = (a: number, b: number): number => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

/** Wandseiten eines Raums mit ihren Öffnungen, gegen den Uhrzeigersinn; `dir` zeigt in den Raum */
export function sides(site: Site, r: Room): Side[] {
  return r.pts.flatMap((a, i): Side[] => {
    const b = r.pts[(i + 1) % r.pts.length], len = Math.hypot(b.x - a.x, b.y - a.y); if (len < 150) return [];
    const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len }, dir = (Math.round((Math.atan2(u.x, -u.y) * 180) / Math.PI * 10) / 10 + 360) % 360;
    const doors: Side["doors"] = [], wins: Side["wins"] = [], cuts: [number, number][] = [];
    for (const o of site.openings) {
      const along = (p: Point) => (p.x - a.x) * u.x + (p.y - a.y) * u.y, s = along(o.at), d = -((o.at.x - a.x) * -u.y + (o.at.y - a.y) * u.x);
      if (Math.abs(d - o.t / 2) > NEAR || s < 0 || s > len || Math.abs(o.u.x * u.x + o.u.y * u.y) < 0.9) continue;
      const low = o.kind === "door" || o.sill < 200;
      if (low) cuts.push([s - o.w / 2 - 250, s + o.w / 2 + 250]); else wins.push({ from: s - o.w / 2, to: s + o.w / 2, sill: o.sill, h: o.h });
      if (o.kind === "door") doors.push({ from: s - o.w / 2, to: s + o.w / 2, latch: o.latch && along(o.latch) < s ? -1 : 1 });
    }
    let free: [number, number][] = len > 800 ? [[350, len - 350]] : [[len / 2 - 40, len / 2 + 40]];
    for (const [f, t] of cuts) free = free.flatMap(([x, y]) => (t <= x || f >= y ? [[x, y]] : [[x, f], [t, y]]) as [number, number][]).filter(([x, y]) => y - x > 60);
    return [{ a, u, len, dir, free, doors, wins }];
  });
}

export const onSide = (s: Side, t: number): Point => ({ x: s.a.x + s.u.x * t, y: s.a.y + s.u.y * t });
export const alongSide = (s: Side, p: Point): number => (p.x - s.a.x) * s.u.x + (p.y - s.a.y) * s.u.y;
const offSide = (s: Side, p: Point): number => Math.abs((p.x - s.a.x) * -s.u.y + (p.y - s.a.y) * s.u.x);
/** Wandseite, an der ein Bauteil hängt */
export function sideOf(site: Site, d: Pick<Dev, "room" | "dir" | "at">): Side | null {
  const r = site.rooms.find((x) => x.id === d.room); if (!r || d.dir === undefined) return null;
  const s = sides(site, r).filter((x) => turned(x.dir, d.dir!) < 3 && alongSide(x, d.at) > -60 && alongSide(x, d.at) < x.len + 60).sort((a, b) => offSide(a, d.at) - offSide(b, d.at))[0];
  return s && offSide(s, d.at) < NEAR ? s : null;
}

/** Liegt das Bauteil unter einem Fenster, kommt das Kabel seitlich daneben herunter und läuft unten hin: Stelle an der Wand oder null */
export function besideWindow(site: Site, d: Dev): { t: number; at: Point; extra: number } | null {
  const s = sideOf(site, d); if (!s) return null;
  const t = alongSide(s, d.at), w = s.wins.find((x) => t > x.from && t < x.to && height(d) < x.sill);
  if (!w) return null;
  const to = t - w.from < w.to - t && w.from > 300 ? w.from - 200 : w.to + 200;
  return { t: to, at: onSide(s, to), extra: Math.abs(to - t) };
}

/** n Punkte gleichmäßig über die freien Wandstücke verteilt */
function spread(ss: Side[], n: number): { at: Point; dir: number }[] {
  if (!n) return [];
  const segs = ss.flatMap((s) => s.free.map(([f, t]) => ({ s, f, t }))), total = segs.reduce((x, g) => x + g.t - g.f, 0);
  return Array.from({ length: n }, (_, i) => {
    let p = ((i + 0.5) / n) * total;
    for (const g of segs) { if (p <= g.t - g.f) return { at: onSide(g.s, g.f + p), dir: g.s.dir }; p -= g.t - g.f; }
    const g = segs[segs.length - 1] ?? { s: ss[0], t: ss[0].len / 2 };
    return { at: onSide(g.s, g.t), dir: g.s.dir };
  });
}

/** n Punkte für Leuchten gleichmäßig im Raum, in einer Reihe längs */
export function lightRow(P: Point[], n: number): Point[] {
  const b = boxOf(P), along = b.w >= b.h;
  return Array.from({ length: n }, (_, i) => { const f = (i + 0.5) / n, q = { x: b.x + b.w * (along ? f : 0.5), y: b.y + b.h * (along ? 0.5 : f) }; return pointInPolygon(q, P) ? q : innerPoint(P); }).filter((q, i, L) => L.findIndex((x) => Math.hypot(x.x - q.x, x.y - q.y) < 300) === i);
}

let seq = 0;
export function outfit(site: Site, r: Room, level: Level): Dev[] {
  const n = need(r, level), ss = sides(site, r), out: Dev[] = [];
  const add = (kind: Kind, at: Point, dir?: number, more: Partial<Dev> = {}) => { out.push({ id: `o${Date.now().toString(36)}${++seq}`, kind, at, room: r.id, dir, ...more }); };
  // Schalter an der Griffseite der Türen, 15 cm neben der Zarge; bei mehreren Türen Wechsel- und Kreuzschaltung
  const doors = ss.flatMap((s) => s.doors.map((d) => ({ s, d }))), first = doors.slice(0, r.type === "flur" ? 4 : 1);
  first.forEach(({ s, d }, i) => {
    const t = d.latch > 0 ? d.to + 150 : d.from - 150;
    add(first.length > 2 && i > 0 && i < first.length - 1 ? "kreuz" : first.length > 1 ? "wechsel" : n.light > 1 ? "serien" : "schalter", onSide(s, Math.min(s.len - 100, Math.max(100, t))), s.dir);
  });
  const b = boxOf(r.pts), along = b.w >= b.h, k = r.type === "bad" ? 1 : n.light;
  for (const at of lightRow(r.pts, k)) add("leuchte", at);
  const plain = [...ss].sort((p, q) => p.doors.length - q.doors.length || q.len - p.len)[0];
  if (r.type === "bad" && plain) for (let i = 1; i < n.light; i++) add("wandleuchte", onSide(plain, Math.min(plain.len - 200, plain.len * 0.3 + (i - 1) * 700)), plain.dir);
  // Medienplatz: 3-fach-Kombination mit Datendose an der längsten freien Wand
  const long = [...ss].sort((a, b) => Math.max(...b.free.map((f) => f[1] - f[0]), 0) - Math.max(...a.free.map((f) => f[1] - f[0]), 0))[0];
  let left = n.sockets;
  const f = long && [...long.free].sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0];
  if (f && (n.media || n.lan)) {
    const m = (f[0] + f[1]) / 2;
    const boxes: (1 | 2 | 3)[] = [];
    for (let k = n.media; k > 0; ) { const g = (k === 4 ? 2 : Math.min(3, k)) as 1 | 2 | 3; boxes.push(g); k -= g; }
    const parts: Kind[] = [...boxes.map((g) => (g === 1 ? "steckdose" : g === 2 ? "steckdose2" : "steckdose3") as Kind), ...(n.lan ? ["lan" as Kind] : [])];
    parts.forEach((p, i) => add(p, onSide(long, m + (i - (parts.length - 1) / 2) * 300), long.dir));
  }
  const groups: number[] = [];
  while (left > 0) { const g = left > 1 ? 2 : 1; groups.push(g); left -= g; }
  for (const [i, p] of spread(ss, groups.length).entries()) {
    // nicht auf den Medienplatz
    const hit = out.some((d) => d.dir === p.dir && Math.hypot(d.at.x - p.at.x, d.at.y - p.at.y) < 480);
    const s = ss.find((x) => x.dir === p.dir && offSide(x, p.at) < 5)!, t = alongSide(s, p.at);
    add(groups[i] === 2 ? "steckdose2" : "steckdose", hit ? onSide(s, t + 800 < s.len - 100 ? t + 800 : Math.max(100, t - 800)) : p.at, p.dir);
  }
  const spot = { x: b.x + b.w * (along ? 0.5 : 0.75), y: b.y + b.h * (along ? 0.75 : 0.5) }, aside = pointInPolygon(spot, r.pts) ? spot : innerPoint(r.pts);
  if (r.type === "schlafen" || r.type === "flur") add("rauchmelder", aside);
  return out;
}
