/** Raum ausstatten: setzt Schalter, Leuchten, Steckdosen, Datendosen und Rauchmelder nach Raumart. Alles bleibt danach frei verschiebbar. */
import type { Point } from "../viewport";
import { height, need, type Dev, type Kind, type Level, type Room, type Site } from "./model";

interface Side { a: Point; u: Point; len: number; dir: number; free: [number, number][]; doors: { from: number; to: number; latch: 1 | -1 }[]; wins: { from: number; to: number; sill: number }[] }
const NEAR = 260;

/** Wandseiten eines Raums mit ihren Öffnungen */
export function sides(site: Site, r: Room): Side[] {
  const S: [Point, Point, number, number][] = [
    [{ x: r.x, y: r.y }, { x: 1, y: 0 }, r.w, 90], [{ x: r.x + r.w, y: r.y }, { x: 0, y: 1 }, r.h, 180],
    [{ x: r.x + r.w, y: r.y + r.h }, { x: -1, y: 0 }, r.w, 270], [{ x: r.x, y: r.y + r.h }, { x: 0, y: -1 }, r.h, 0],
  ];
  return S.map(([a, u, len, dir]) => {
    const doors: Side["doors"] = [], wins: Side["wins"] = [], cuts: [number, number][] = [];
    for (const o of site.openings) {
      const w = site.walls.find((x) => x.id === o.wall)!, l = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
      const wu = { x: (w.b.x - w.a.x) / l, y: (w.b.y - w.a.y) / l }, c = { x: w.a.x + wu.x * o.at, y: w.a.y + wu.y * o.at };
      const s = (c.x - a.x) * u.x + (c.y - a.y) * u.y, d = Math.abs((c.x - a.x) * -u.y + (c.y - a.y) * u.x), par = wu.x * u.x + wu.y * u.y;
      if (d > NEAR || s < 0 || s > len || Math.abs(par) < 0.9) continue;
      if (o.kind === "door" || !o.sill) { cuts.push([s - o.w / 2 - 250, s + o.w / 2 + 250]); }
      if (o.kind === "window" && o.sill) wins.push({ from: s - o.w / 2, to: s + o.w / 2, sill: o.sill });
      if (o.kind === "door") doors.push({ from: s - o.w / 2, to: s + o.w / 2, latch: ((o.hinge ?? 1) * Math.sign(par) > 0 ? -1 : 1) as 1 | -1 });
    }
    let free: [number, number][] = [[350, len - 350]];
    for (const [f, t] of cuts) free = free.flatMap(([x, y]) => (t <= x || f >= y ? [[x, y]] : [[x, f], [t, y]]) as [number, number][]).filter(([x, y]) => y - x > 100);
    return { a, u, len, dir, free, doors, wins };
  });
}

const onSide = (s: Side, t: number): Point => ({ x: s.a.x + s.u.x * t, y: s.a.y + s.u.y * t });

/** Liegt das Bauteil unter einem Fenster, kommt das Kabel seitlich daneben herunter und läuft unten hin: Stelle an der Wand oder null */
export function besideWindow(site: Site, d: Dev): { t: number; at: Point; extra: number } | null {
  const r = site.rooms.find((x) => x.id === d.room), s = r && d.dir !== undefined ? sides(site, r).find((x) => x.dir === d.dir) : undefined;
  if (!s) return null;
  const t = (d.at.x - s.a.x) * s.u.x + (d.at.y - s.a.y) * s.u.y, w = s.wins.find((x) => t > x.from && t < x.to && height(d) < x.sill);
  if (!w || Math.abs((d.at.x - s.a.x) * -s.u.y + (d.at.y - s.a.y) * s.u.x) > NEAR) return null;
  const to = t - w.from < w.to - t && w.from > 300 ? w.from - 200 : w.to + 200;
  return { t: to, at: onSide(s, to), extra: Math.abs(to - t) };
}

/** n Punkte gleichmäßig über die freien Wandstücke verteilt */
function spread(ss: Side[], n: number): { at: Point; dir: number }[] {
  const segs = ss.flatMap((s) => s.free.map(([f, t]) => ({ s, f, t }))), total = segs.reduce((x, g) => x + g.t - g.f, 0);
  return Array.from({ length: n }, (_, i) => {
    let p = ((i + 0.5) / n) * total;
    for (const g of segs) { if (p <= g.t - g.f) return { at: onSide(g.s, g.f + p), dir: g.s.dir }; p -= g.t - g.f; }
    const g = segs[segs.length - 1];
    return { at: onSide(g.s, g.t), dir: g.s.dir };
  });
}

let seq = 0;
export function outfit(site: Site, r: Room, level: Level): Dev[] {
  const n = need(r, level), ss = sides(site, r), out: Dev[] = [];
  const add = (kind: Kind, at: Point, dir?: number, more: Partial<Dev> = {}) => { out.push({ id: `o${++seq}`, kind, at, room: r.id, dir, ...more }); };
  // Schalter an der Griffseite der Türen, 15 cm neben der Zarge; bei mehreren Türen Wechsel- und Kreuzschaltung
  const doors = ss.flatMap((s) => s.doors.map((d) => ({ s, d }))), first = doors.slice(0, r.type === "flur" ? 4 : 1);
  first.forEach(({ s, d }, i) => {
    const t = d.latch > 0 ? d.to + 150 : d.from - 150;
    add(first.length > 2 && i > 0 && i < first.length - 1 ? "kreuz" : first.length > 1 ? "wechsel" : n.light > 1 ? "serien" : "schalter", onSide(s, Math.min(s.len - 100, Math.max(100, t))), s.dir);
  });
  const along = r.w >= r.h, k = r.type === "bad" ? 1 : n.light;
  for (let i = 0; i < k; i++) { const f = (i + 0.5) / k; add("leuchte", { x: r.x + r.w * (along ? f : 0.5), y: r.y + r.h * (along ? 0.5 : f) }); }
  if (r.type === "bad") for (let i = 1; i < n.light; i++) { const s = ss[2]; add("wandleuchte", onSide(s, s.len * 0.3 + (i - 1) * 700), s.dir); }
  // Medienplatz: 3-fach-Kombination mit Datendose an der längsten freien Wand
  const long = [...ss].sort((a, b) => Math.max(...b.free.map((f) => f[1] - f[0]), 0) - Math.max(...a.free.map((f) => f[1] - f[0]), 0))[0];
  let left = n.sockets;
  if (n.media || n.lan) {
    const f = [...long.free].sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0], m = (f[0] + f[1]) / 2;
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
    const u = ss.find((s) => s.dir === p.dir)!.u;
    add(groups[i] === 2 ? "steckdose2" : "steckdose", hit ? { x: p.at.x + u.x * 800, y: p.at.y + u.y * 800 } : p.at, p.dir);
  }
  if (r.type === "schlafen" || r.type === "flur") add("rauchmelder", { x: r.x + r.w * (along ? 0.5 : 0.75), y: r.y + r.h * (along ? 0.75 : 0.5) });
  return out;
}
