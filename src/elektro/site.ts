/** Aus dem gezeichneten Plan wird die Elektro-Baustelle: Räume zwischen den Wänden, Öffnungen, Kabelwege und alle Verbraucher. */
import polygonClipping, { type Polygon } from "polygon-clipping";
import type { Point } from "../viewport";
import { doorLeaf, openingGeo, openingSize, outlineOf } from "../plan/building";
import { pointInPolygon, polygonArea } from "../plan/polygon";
import type { Device, DeviceKind, PlanElement, PlanPage, Wall } from "../plan/model";
import { heatRooms } from "../heizung/toPlan";
import type { Phases } from "./calc";
import { KIND, boxOf, isHome, newElectro, type Dev, type ElDevice, type Kind, type OpeningDef, type Room, type RoomType, type Site, type Tray, type WallDef } from "./model";

/** Verbraucher aus den anderen Bereichen: Art hier, Herkunft, übliche Phasenzahl. Die Leistung trägt der Nutzer ein. */
export const LINKED: Partial<Record<DeviceKind, { kind: Kind; from: NonNullable<Dev["from"]>; phases: Phases; name: string }>> = {
  aussengeraet: { kind: "klima", from: "klima", phases: 1, name: "Klima Außengerät" },
  "aussengeraet-gross": { kind: "klima", from: "klima", phases: 3, name: "Klima Außengerät" },
  waermepumpe: { kind: "waermepumpe", from: "heizung", phases: 3, name: "Wärmepumpe" },
  lueftungsgeraet: { kind: "lueftung", from: "lueftung", phases: 3, name: "Lüftungsgerät" },
};
export const linkId = (e: Pick<Device, "id">): string => `link:${e.id}`;
export const isLink = (id: string): boolean => id.startsWith("link:");

const TYPES: [RegExp, RoomType][] = [
  [/küche|kueche|koch/i, "kueche"], [/wohn|ess/i, "wohnen"], [/schlaf|kind|gast|gäste/i, "schlafen"], [/büro|buero|arbeit|office/i, "arbeiten"], [/\bwc\b|toilette/i, "wc"], [/bad|dusch/i, "bad"],
  [/flur|diele|treppe|gang|eingang/i, "flur"], [/hauswirt|hwr|technik|wasch/i, "hausarbeit"], [/hobby|keller/i, "hobby"], [/halle|werkstatt|lager|produktion/i, "halle"],
];
export const typeOf = (name: string): RoomType | null => TYPES.find(([r]) => r.test(name))?.[1] ?? null;

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
/** Ecken ohne Knick und winzige Kanten weglassen */
function tidy(P: Point[]): Point[] {
  let Q = P;
  for (let n = 0; n < 3; n++) {
    Q = Q.filter((p, i) => dist(p, Q[(i + 1) % Q.length]) > 40);
    Q = Q.filter((p, i) => { const a = Q[(i + Q.length - 1) % Q.length], b = Q[(i + 1) % Q.length], l = dist(a, b) || 1; return Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / l > 8; });
  }
  return Q;
}
const ccw = (P: Point[]): Point[] => (polygonArea(P) < 0 ? [...P].reverse() : P);

/** Mittellinie einer rechteckigen Wand */
export function axisOf(w: Wall): WallDef | null {
  const P = w.points; if (w.shape !== "rect" || P.length !== 4) return null;
  const l01 = dist(P[0], P[1]), l12 = dist(P[1], P[2]), m = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  return l01 <= l12 ? { a: m(P[0], P[1]), b: m(P[2], P[3]), t: l01 } : { a: m(P[1], P[2]), b: m(P[3], P[0]), t: l12 };
}

/** Räume = Löcher in der gemeinsamen Fläche aller Wände. Kleine Lücken an den Ecken (bis 6 cm je Wand) werden dabei geschlossen. */
export function enclosed(walls: Wall[]): Point[][] {
  const polys = walls.map((w): Polygon => {
    let P = outlineOf(w); const x = axisOf(w), GAP = 60;
    if (x && dist(x.a, x.b) > 1) { const l = dist(x.a, x.b), u = { x: (x.b.x - x.a.x) / l, y: (x.b.y - x.a.y) / l }, h = x.t / 2, c = (q: Point, s: number, k: number) => ({ x: q.x + u.x * s * GAP - u.y * k * h, y: q.y + u.y * s * GAP + u.x * k * h }); P = [c(x.a, -1, -1), c(x.b, 1, -1), c(x.b, 1, 1), c(x.a, -1, 1)]; }
    return [[...P, P[0]].map((q) => [q.x, q.y] as [number, number])];
  }).filter((p) => Math.abs(polygonArea(p[0].map(([x, y]) => ({ x, y })))) > 100);
  if (polys.length < 2 && !walls.some((w) => w.shape === "contour")) return [];
  let all; try { all = polygonClipping.union(polys[0], ...polys.slice(1)); } catch { return []; }
  return all.flatMap((p) => p.slice(1)).map((r) => ccw(tidy(r.slice(0, -1).map(([x, y]) => ({ x, y }))))).filter((P) => P.length > 2 && Math.abs(polygonArea(P)) > 8e5);
}

/** Punkt sicher im Raum, möglichst mittig (für Beschriftung und zum Wiederfinden) */
export function innerPoint(P: Point[]): Point {
  const b = boxOf(P), c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  if (P.length <= 4 && pointInPolygon(c, P)) return c;
  let best = c, bd = -1;
  for (let i = 1; i < 16; i++) for (let j = 1; j < 16; j++) {
    const q = { x: b.x + (b.w * i) / 16, y: b.y + (b.h * j) / 16 }; if (!pointInPolygon(q, P)) continue;
    let d = Infinity; P.forEach((a, k) => { const e = P[(k + 1) % P.length], l = dist(a, e) || 1, t = Math.max(0, Math.min(1, ((q.x - a.x) * (e.x - a.x) + (q.y - a.y) * (e.y - a.y)) / (l * l))); d = Math.min(d, Math.hypot(q.x - a.x - (e.x - a.x) * t, q.y - a.y - (e.y - a.y) * t)); });
    d -= dist(q, c) * 0.1;
    if (d > bd) { bd = d; best = q; }
  }
  return best;
}

export const isEl = (e: PlanElement): e is ElDevice => e.type === "edev";
/** Raum, zu dem ein Bauteil gehört: bei Wandmontage ein Stück vor der Wand gemessen */
export function roomAt(rooms: Room[], at: Point, dir?: number): Room | undefined {
  const r = ((dir ?? 0) * Math.PI) / 180, k = dir === undefined ? 0 : 60, q = { x: at.x + Math.cos(r) * k, y: at.y + Math.sin(r) * k };
  return rooms.find((x) => pointInPolygon(q, x.pts));
}

/** Verlauf und Räume hängen nur von Wänden ab: beim Verschieben einer Steckdose nicht neu suchen */
let memo: { key: string; pts: Point[][] } | null = null;
function roomsOf(page: PlanPage, use: "wohnung" | "betrieb"): Room[] {
  const walls = page.elements.filter((e): e is Wall => e.type === "wall"), key = JSON.stringify(walls.map((w) => [w.shape, w.points]));
  const found = memo?.key === key ? memo.pts : enclosed(walls); memo = { key, pts: found };
  const stored = page.electro?.rooms ?? [], measured = page.survey ? heatRooms({ pages: [page] } as never) : [];
  const out: Room[] = stored.filter((r) => r.pts && r.pts.length > 2).map((r) => ({ id: r.id, name: r.name, type: r.type, pts: ccw(r.pts!), own: true }));
  const sorted = [...found].sort((a, b) => { const p = boxOf(a), q = boxOf(b); return q.y + q.h - (p.y + p.h) > 500 ? 1 : p.y + p.h - (q.y + q.h) > 500 ? -1 : p.x - q.x; });
  let n = 0;
  for (const pts of sorted) {
    const at = innerPoint(pts);
    if (out.some((r) => r.own && pointInPolygon(at, r.pts))) continue;
    n++;
    const s = stored.find((r) => !r.pts && pointInPolygon(r.at, pts) && !out.some((o) => o.id === r.id)), name = measured.find((m) => pointInPolygon(at, m.pts))?.name ?? `Raum ${n}`;
    out.push(s ? { id: s.id, name: s.name, type: s.type, pts } : { id: `auto-${Math.round(at.x / 100)}-${Math.round(at.y / 100)}`, name, type: typeOf(name) ?? (use === "betrieb" ? "halle" : "sonstiges"), pts, guess: true });
  }
  return out;
}

function openingsOf(page: PlanPage): OpeningDef[] {
  const walls = new Map(page.elements.filter((e): e is Wall => e.type === "wall").map((w) => [w.id, w]));
  return page.elements.flatMap((o): OpeningDef[] => {
    const w = o.type === "opening" ? walls.get(o.wallId) : undefined, g = o.type === "opening" && w ? openingGeo(o, w) : null; if (!g || o.type !== "opening") return [];
    const s = openingSize(o), at = { x: g.at.x + (g.n.x * g.depth) / 2, y: g.at.y + (g.n.y * g.depth) / 2 };
    return [{ kind: o.kind, at, u: g.u, t: g.depth, w: s.width, h: s.height, sill: s.sill, ...(o.kind === "door" ? { latch: doorLeaf(o, g).closed } : {}) }];
  });
}

export function siteOf(page: PlanPage): Site {
  const el = page.electro ?? newElectro(), basis = el.basis, walls = page.elements.filter((e): e is Wall => e.type === "wall"), rooms = roomsOf(page, basis.use);
  const heights = walls.flatMap((w) => (w.height ? [w.height] : [])), ceiling = basis.ceiling ?? (heights.length ? Math.max(...heights) : basis.use === "wohnung" ? 2500 : 5000);
  const trays: Tray[] = page.elements.flatMap((e, _i) => (e.type === "duct" && e.medium === "kabel" ? [{ id: e.id, name: e.label || "Kabelkanal", pts: e.points, w: e.width, h: e.height }] : []));
  const same = trays.filter((t) => t.name === "Kabelkanal"); if (same.length > 1) same.forEach((t, i) => (t.name = `Kabelkanal ${i + 1}`));
  const devs: Dev[] = [];
  for (const e of page.elements) {
    if (isEl(e)) { const { type: _t, level: _l, ...d } = e; devs.push({ ...d, room: roomAt(rooms, e.at, e.dir)?.id ?? "" }); continue; }
    const k = e.type === "device" ? LINKED[e.kind] : undefined; if (!k || e.type !== "device") continue;
    const s = el.links[e.id]; if (s?.off) continue;
    devs.push({ id: linkId(e), kind: k.kind, at: e.at, room: roomAt(rooms, e.at)?.id ?? "", name: e.label ? `${k.name} ${e.label}` : k.name, z: e.mountHeight ?? undefined, from: k.from, phases: s?.phases ?? k.phases, circuit: s?.circuit, ...(s?.watt ? { watt: s.watt } : { open: true }) });
  }
  const ends = walls.flatMap((w) => axisOf(w) ?? []), pts = [...ends.flatMap((w) => [w.a, w.b]), ...devs.map((d) => d.at)], b = pts.length ? boxOf(pts) : { w: 10000, h: 10000 };
  const low = trays.length ? page.elements.flatMap((e) => (e.type === "duct" && e.medium === "kabel" && e.heights.start !== null ? [e.heights.start] : [])) : [];
  return {
    name: page.name, ceiling, routeZ: low.length ? Math.max(...low) : ceiling - (basis.use === "wohnung" ? 300 : 500), grid: Math.min(250, Math.max(50, Math.ceil(Math.max(b.w, b.h) / 130 / 50) * 50)), basis,
    rooms, walls: ends, openings: openingsOf(page), trays, devs, circuits: el.circuits,
  };
}
export const usable = (page: PlanPage): boolean => page.calibration !== null;
export { KIND, isHome };
