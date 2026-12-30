/** Raum einrichten: stellt passende Sachen an sinnvolle Stellen, ohne Türen zu verstellen. Danach lässt sich alles frei verschieben. */
import type { Point } from "../viewport";
import { pointInPolygon } from "../plan/polygon";
import { CATALOG, defOf, type Def } from "./catalog";
import { dist, floorHoles, inRoom, isStair, itemQuad, level, onWall, openingSpans, overlap, segDist, underRoof, wallQuad, type Face, type Room } from "./geo";
import { clearHeight, newId, type House, type Item, type RoomUse } from "./model";

type Where = "wand" | "mitte" | "ecke" | "fenster" | "decke" | "vor" | "neben" | "ueber" | "gegenueber";
interface Wish { id: string[]; at: Where; to?: string; n?: number; min?: number; /** Platz davor */ free?: number }
const W = (id: string | string[], at: Where = "wand", o: Partial<Wish> = {}): Wish => ({ id: Array.isArray(id) ? id : [id], at, ...o });
const PLAN: Record<RoomUse, Wish[]> = {
  wohnen: [W(["ecksofa", "sofa3", "sofa2"], "wand", { free: 900 }), W("couchtisch", "vor"), W(["tvboard"], "gegenueber"), W("tv", "ueber", { to: "tvboard" }), W("teppich", "vor", { to: "sofa" }), W("sessel", "ecke", { min: 20 }), W(["essgruppe6", "essgruppe4"], "mitte", { min: 26 }), W("regal"), W("pflanze", "ecke"), W("stehlampe", "ecke"), W("bild", "wand"), W("deckenleuchte", "decke")],
  kueche: [W("k-zeile", "wand", { free: 1000 }), W(["essgruppe4", "essgruppe-rund"], "mitte", { min: 11 }), W("k-insel", "mitte", { min: 22 }), W("pendel3", "decke"), W("pflanze-klein", "ecke", { min: 1e9 })],
  essen: [W(["essgruppe8", "essgruppe6", "essgruppe4"], "mitte"), W("sideboard"), W("pflanze", "ecke"), W("pendel3", "decke"), W("bild", "wand")],
  schlafen: [W(["bett180", "bett160", "bett140"], "wand", { free: 500 }), W("nachttisch", "neben", { n: 2 }), W(["schwebetuer", "schrank4", "schrank3", "schrank2"], "wand", { free: 600 }), W("kommode", "wand", { min: 14 }), W("teppich", "vor", { min: 13 }), W("bild", "wand"), W("deckenleuchte", "decke")],
  kind: [W(["bett90"], "wand"), W("schreibtisch", "fenster"), W("buerostuhl", "vor", { to: "schreibtisch" }), W("schrank2", "wand", { free: 500 }), W("kinderteppich", "mitte"), W("regal-wuerfel", "wand", { min: 13 }), W("tipi", "ecke", { min: 15 }), W("bausteine", "ecke"), W("deckenleuchte", "decke")],
  bad: [W("wc-wand", "wand", { free: 500 }), W(["waschtisch2", "waschtisch"], "wand", { free: 600 }), W("spiegel", "ueber", { to: "waschtisch" }), W(["dusche", "duschkabine"], "ecke"), W(["wanne"], "wand", { min: 6.5 }), W("handtuchheizer", "wand"), W("led-panel", "decke")],
  wc: [W("wc-wand", "wand", { free: 400 }), W("handwaschbecken", "wand"), W("deckenleuchte", "decke")],
  flur: [W("garderobe", "wand", { free: 700 }), W("schuhschrank", "wand", { min: 6, free: 600 }), W("wandspiegel", "wand"), W("deckenleuchte", "decke")],
  buero: [W("arbeitsplatz", "fenster", { n: 1 }), W("aktenschrank", "wand", { free: 500 }), W("regal"), W("pflanze", "ecke"), W("led-panel", "decke")],
  technik: [W("waermepumpe", "wand", { min: 1e9 }), W("wp-innen"), W("warmwasserspeicher", "ecke"), W("pufferspeicher", "ecke"), W("verteiler-elektro"), W("waschmaschine"), W("trockner"), W("langfeld", "decke")],
  abstell: [W("fachbodenregal", "wand", { n: 2 }), W("deckenleuchte", "decke")],
  garage: [W("auto", "mitte"), W("fachbodenregal"), W("wallbox"), W("fahrrad", "wand", { min: 24 }), W("langfeld", "decke")],
  keller: [W("fachbodenregal", "wand", { n: 2 }), W("werkbank"), W("langfeld", "decke")],
  terrasse: [W("gartenset", "mitte"), W("lounge", "ecke", { min: 18 }), W("grill", "ecke"), W("buchsbaum", "ecke", { n: 2 })],
  halle: [W("schwerlastregal", "wand", { n: 4, free: 2500 }), W("cnc", "wand", { min: 120 }), W("werkbank", "wand", { n: 2 }), W("stapler", "mitte"), W("palette", "ecke"), W("hallenstrahler", "decke", { n: 4 })],
  sonstiges: [W("regal"), W("pflanze", "ecke"), W("deckenleuchte", "decke")],
};
/** passende Nutzung zum Einrichten? */
export const canFurnish = (u?: RoomUse): boolean => !!u && PLAN[u].length > 0;

const clearOf = (h: House, storey: string): Point[][] => {
  // Türflügel und der Weg davor bleiben frei
  const out: Point[][] = [];
  for (const o of h.openings) { const w = h.walls.find((x) => x.id === o.wall); if (!w || w.storey !== storey || o.sill > 100 || o.kind === "tor") continue; if (o.kind === "fenster" && !["boden2", "hebeschiebe"].includes(o.style)) continue; const s = openingSpans(w, o), d = o.kind === "fenster" ? 500 : Math.min(900, o.w); out.push(wallQuad(w, s.a - 40, s.b + 40, w.t + d * 2)); }
  return out;
};
const make = (d: Def, storey: string, x: number, y: number, rot: number): Item => ({ id: newId("m"), storey, def: d.id, x: Math.round(x), y: Math.round(y), rot: ((rot % 360) + 360) % 360, z: d.z, w: d.w, d: d.d, h: d.h });
const flatQ = (it: Item, d: Def) => itemQuad(it, d.mount === "wand" && d.d < 60 ? 0 : 20);

/** Gegenstand so an die Wand drehen, dass die Vorderseite in den Raum zeigt */
export const wallRot = (f: Pick<Face, "p0" | "p1">): number => { const u = { x: f.p1.x - f.p0.x, y: f.p1.y - f.p0.y }; return (Math.atan2(-u.x, u.y) * 180) / Math.PI + 90; };
export function atFace(f: Pick<Face, "p0" | "p1">, t: number, depth: number, gap = 5): Point { const L = dist(f.p0, f.p1), u = { x: (f.p1.x - f.p0.x) / L, y: (f.p1.y - f.p0.y) / L }; return { x: f.p0.x + u.x * t + u.y * (depth / 2 + gap), y: f.p0.y + u.y * t - u.x * (depth / 2 + gap) }; }

export function furnish(h: House, storey: string, room: Room, use: RoomUse): Item[] {
  const faces = level(h, storey).faces.filter((f) => f.room === room && f.side), H = clearHeight(h, storey), roof = underRoof(h, storey), keep = clearOf(h, storey), out: Item[] = [], area = room.area;
  type Taken = { q: Point[]; z0: number; z1: number }; const taken: Taken[] = h.items.filter((i) => i.storey === storey && !defOf(h, i.def).person && !defOf(h, i.def).flat).map((i) => ({ q: itemQuad(i), z0: i.z, z1: isStair(i.def) ? 1e5 : i.z + i.h })).concat(floorHoles(h, storey).map((q) => { const X = q.map((p) => p.x), Y = q.map((p) => p.y), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y); return { q: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], z0: -1e5, z1: 1e5 }; }));
  const inside = (q: Point[]) => q.every((p) => inRoom(room, p) || room.pts.some((a, i) => segDist(p, a, room.pts[(i + 1) % room.pts.length]) < 25)) && !room.pts.some((a) => pointInPolygon(a, q.map((p) => ({ x: p.x + (q[0].x + q[2].x - 2 * p.x) * 0.02, y: p.y + (q[0].y + q[2].y - 2 * p.y) * 0.02 }))));
  const winOn = (f: Face, a: number, b: number, z0: number, z1: number) => h.openings.some((o) => { if (o.wall !== f.wall.id || o.sill > z1 || o.sill + o.h < z0) return false; const s = openingSpans(f.wall, o), L = dist(f.p0, f.p1), t = (q: number) => { const p = onWall(f.wall, q); return ((p.x - f.p0.x) * (f.p1.x - f.p0.x) + (p.y - f.p0.y) * (f.p1.y - f.p0.y)) / L; }, x = t(s.a), y = t(s.b); return Math.min(x, y) < b && Math.max(x, y) > a; });
  const ok = (it: Item, d: Def, free = 0): boolean => {
    const q = flatQ(it, d); if (!inside(itemQuad(it)) || it.z + it.h > H + 5) return false; if (roof.any && itemQuad(it).some((p) => roof(p) < it.z + it.h + 30)) return false; if (d.flat && d.mount === "boden") return true;
    if (taken.some((t) => t.z0 < it.z + it.h && t.z1 > it.z && overlap(t.q, q))) return false; if (d.mount === "boden" && keep.some((k) => overlap(k, q))) return false;
    if (free) { const r = (it.rot * Math.PI) / 180, m = { ...it, x: it.x + Math.sin(r) * (it.d / 2 + free / 2), y: it.y - Math.cos(r) * (it.d / 2 + free / 2), d: free - 40, w: it.w * 0.8 }; if (taken.some((t) => t.z0 < 1000 && overlap(t.q, itemQuad(m)))) return false; const c = { x: m.x, y: m.y }; if (!inRoom(room, c)) return false; }
    return true;
  };
  const put = (it: Item, d: Def) => { out.push(it); if (!d.flat) taken.push({ q: itemQuad(it), z0: it.z, z1: it.z + it.h }); };
  const find = (id: string) => out.find((o) => o.def.startsWith(id) || (id === "sofa" && o.def.includes("sofa")));
  for (const w of PLAN[use]) {
    if (w.min && area < w.min) continue;
    for (let n = 0; n < (w.n ?? 1); n++) {
      let best: { it: Item; d: Def; s: number } | null = null;
      for (const id of w.id) {
        const d = CATALOG.get(id); if (!d || best) continue; const cand = (it: Item, s: number, free = w.free ?? 0) => { if ((!best || s > best.s) && ok(it, d, free)) best = { it, d, s }; };
        if (w.at === "decke") { const c = n || (w.n ?? 1) > 1 ? spread(room, n, w.n ?? 1) : room.center, it = make(d, storey, c.x, c.y, 0), lift = () => { it.z = Math.max(200, Math.min(H, ...(roof.any ? itemQuad(it).map(roof) : [])) - d.h); return taken.some((t) => t.z1 > it.z && overlap(t.q, itemQuad(it))); }; if (lift()) { const G: Point[] = [], X = room.pts.map((p) => p.x), Y = room.pts.map((p) => p.y); for (let x = Math.min(...X) + 300; x < Math.max(...X); x += 300) for (let y = Math.min(...Y) + 300; y < Math.max(...Y); y += 300) G.push({ x, y }); G.sort((a, b) => dist(a, c) - dist(b, c)); for (const g of G) { it.x = Math.round(g.x); it.y = Math.round(g.y); if (inRoom(room, g) && !lift()) break; } } put(it, d); continue; }
        if (w.at === "mitte") { for (const r of [0, 90]) { const X = room.pts.map((p) => p.x), Y = room.pts.map((p) => p.y); for (let i = 0; i <= 14; i++) for (let k = 0; k <= 14; k++) { const x = Math.min(...X) + ((Math.max(...X) - Math.min(...X)) * i) / 14, y = Math.min(...Y) + ((Math.max(...Y) - Math.min(...Y)) * k) / 14; const it = make(d, storey, x, y, r), edge = Math.min(...room.pts.map((a, j) => segDist(it, a, room.pts[(j + 1) % room.pts.length]))), m = Math.min(edge, ...taken.map((t) => Math.min(...t.q.map((p) => dist(p, it))))); cand(it, m - dist(it, room.center) * 0.05, 0); } } continue; }
        if (w.at === "vor" || w.at === "ueber" || w.at === "neben") {
          const b = w.to ? find(w.to) : (find("sofa") ?? out[0]); if (!b) continue; const r = (b.rot * Math.PI) / 180, f = (dx: number, dy: number): Point => ({ x: b.x + dx * Math.cos(r) - dy * Math.sin(r), y: b.y + dx * Math.sin(r) + dy * Math.cos(r) });
          if (w.at === "vor") { const rug = d.flat, corner = b.def.startsWith("ecksofa"), p = f(corner ? 420 : 0, rug ? -b.d / 2 - (corner ? -500 : 300) : corner ? -320 : -b.d / 2 - d.d / 2 - (b.def === "schreibtisch" ? 60 : 380)), it = make(d, storey, p.x, p.y, b.rot + (b.def === "schreibtisch" ? 180 : 0)); if (corner && !rug) { if (inside(itemQuad(it))) { out.push(it); best = null; } continue; } cand(it, 1); }
          else if (w.at === "ueber") { const p = f(0, d.mount === "wand" ? b.d / 2 - d.d / 2 : 0), it = make(d, storey, p.x, p.y, b.rot); it.z = d.mount === "wand" ? d.z : b.z + b.h; if (d.id === "tv" ? true : ok(it, d)) out.push(it); continue; }
          else for (const s of [-1, 1]) { const p = f(s * (b.w / 2 + d.w / 2 + 30), b.d / 2 - d.d / 2); cand(make(d, storey, p.x, p.y, b.rot), s); }
          continue;
        }
        const sofa = w.at === "gegenueber" ? find("sofa") : null;
        for (const f of faces) {
          const L = dist(f.p0, f.p1); if (L < d.w + 10) continue; const rot = wallRot(f), steps = Math.max(2, Math.ceil((L - d.w) / 120));
          for (let i = 0; i <= steps; i++) {
            const t = d.w / 2 + 6 + ((L - d.w - 12) * i) / steps, p = atFace(f, t, d.d), it = make(d, storey, p.x, p.y, rot), win = winOn(f, t - d.w / 2, t + d.w / 2, it.z, it.z + it.h);
            if (w.at === "fenster") { cand(it, (winOn(f, t - d.w / 2, t + d.w / 2, 0, 1e4) ? 1000 : 0) - Math.abs(t - L / 2) * 0.1); continue; }
            if (win && (d.mount === "wand" || it.h > 1000)) continue;
            if (w.at === "ecke") { cand(it, -Math.min(t - d.w / 2, L - t - d.w / 2) - nearDoor(it, keep) * 0); continue; }
            if (sofa) { const r = (sofa.rot * Math.PI) / 180, dx = it.x - sofa.x, dy = it.y - sofa.y, ahead = dx * Math.sin(r) - dy * Math.cos(r), side = Math.abs(dx * Math.cos(r) + dy * Math.sin(r)); cand(it, ahead > 1200 ? 5000 - side * 3 - Math.abs(ahead - 3000) * 0.3 : -5000 - side); continue; }
            const door = Math.min(3000, nearDoor(it, keep)); cand(it, L * 0.2 + door * 0.4 - Math.abs(t - L / 2) * (n ? 0 : 0.12) - (win ? 300 : 0));
          }
        }
      }
      if (best) put((best as { it: Item }).it, (best as { d: Def }).d);
    }
  }
  return out;
}
const nearDoor = (p: Point, keep: Point[][]): number => keep.reduce((m, k) => Math.min(m, dist(p, { x: (k[0].x + k[2].x) / 2, y: (k[0].y + k[2].y) / 2 })), 1e4);
function spread(r: Room, n: number, all: number): Point { const X = r.pts.map((p) => p.x), Y = r.pts.map((p) => p.y), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), c = Math.ceil(Math.sqrt(all)), p = { x: x0 + ((x1 - x0) * ((n % c) + 0.5)) / c, y: y0 + ((y1 - y0) * (Math.floor(n / c) + 0.5)) / Math.ceil(all / c) }; return inRoom(r, p) ? p : r.center; }
