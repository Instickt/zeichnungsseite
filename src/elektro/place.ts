/** Bauteil an die richtige Stelle ziehen: Wand, Schalter neben der Tür, Leuchte in die Raummitte. */
import type { Point } from "../viewport";
import { pointInPolygon } from "../plan/polygon";
import { KIND, boxOf, type Dev, type ElDevice, type Kind, type Site } from "./model";
import { alongSide, onSide, sides, type Side } from "./outfit";
import { roomAt } from "./site";

/** hängt an der Decke oder steht frei */
export const isFree = (k: Kind): boolean => k !== "wandleuchte" && (KIND[k].role === "licht" || KIND[k].role === "melder" || k === "wlan" || k === "lueftung");
export interface Spot { at: Point; dir?: number; room: string }
const round = (v: number, s: number) => Math.round(v / s) * s;

/** Wände von außen (Wallbox, Außensteckdose): beide Seiten jeder Wand */
function faces(site: Site): Side[] {
  return site.walls.flatMap((w) => {
    const l = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y); if (l < 200) return [];
    const u = { x: (w.b.x - w.a.x) / l, y: (w.b.y - w.a.y) / l }, h = w.t / 2;
    return [1, -1].map((k): Side => { const n = { x: -u.y * k, y: u.x * k }; return { a: { x: w.a.x + n.x * h, y: w.a.y + n.y * h }, u, len: l, dir: (round((Math.atan2(n.y, n.x) * 180) / Math.PI, 0.1) + 360) % 360, free: [], doors: [], wins: [] }; });
  });
}
const front = (s: Side, p: Point) => { const r = (s.dir * Math.PI) / 180; return (p.x - s.a.x) * Math.cos(r) + (p.y - s.a.y) * Math.sin(r); };

export function snapTo(site: Site, kind: Kind, p: Point, reach = 700): Spot {
  const inside = site.rooms.find((r) => pointInPolygon(p, r.pts));
  if (isFree(kind)) {
    if (!inside) return { at: { x: round(p.x, 10), y: round(p.y, 10) }, room: "" };
    const b = boxOf(inside.pts), cx = b.x + b.w / 2, cy = b.y + b.h / 2, near = Math.min(250, b.w / 12, b.h / 12);
    return { at: { x: Math.abs(p.x - cx) < near ? cx : round(p.x, 50), y: Math.abs(p.y - cy) < near ? cy : round(p.y, 50) }, room: inside.id };
  }
  const own = inside ? sides(site, inside) : [...site.rooms.flatMap((r) => sides(site, r)), ...faces(site)];
  let best: { s: Side; t: number; d: number } | null = null;
  for (const s of own) {
    const t = alongSide(s, p), f = front(s, p), over = Math.max(0, -t, t - s.len), d = Math.hypot(f, over);
    // innerhalb der Wand oder davor, aber nicht von hinten durch die Wand
    if (f < -400 || (best && d >= best.d)) continue;
    best = { s, t, d };
  }
  // Maschinen und Geräte dürfen frei im Raum stehen, Dosen und Schalter hängen immer an der Wand
  const stands = KIND[kind].role === "fest" || kind === "verteiler";
  if (!best || (stands && best.d > reach) || (!inside && best.d > reach * 2)) return { at: { x: round(p.x, 50), y: round(p.y, 50) }, room: inside?.id ?? "" };
  const { s } = best; let t = Math.max(Math.min(100, s.len / 2), Math.min(s.len - Math.min(100, s.len / 2), round(best.t, 50)));
  // Schalter: 15 cm neben der Zarge auf der Griffseite
  if (KIND[kind].role === "schalter") for (const d of s.doors) { const q = d.latch > 0 ? d.to + 150 : d.from - 150; if (Math.abs(q - best.t) < 260 && q > 0 && q < s.len) t = q; }
  const at = onSide(s, t);
  return { at, dir: s.dir, room: inside?.id ?? roomAt(site.rooms, at, s.dir)?.id ?? "" };
}
/** gezogenes Bauteil neu an der Wand festmachen */
export function resnap(site: Site, e: ElDevice, p: Point): void { const s = snapTo(site, e.kind, p); e.at = s.at; if (s.dir === undefined) delete e.dir; else e.dir = s.dir; }
export const asDev = (kind: Kind, s: Spot, more: Partial<Dev> = {}): Dev => ({ id: "neu", kind, ...s, ...more });
