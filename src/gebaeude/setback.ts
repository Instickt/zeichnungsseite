/** Abstandsflächen: legt jede Außenwand um, rechnet Dachanteile dazu und prüft Grundstücksgrenze und Nachbargebäude. Überschlag, kein amtlicher Nachweis. */
import { pointInPolygon, polygonArea } from "../plan/polygon";
import type { Point } from "../viewport";
import { de, mt, type Check } from "./checks";
import { axis, dist, level, overlap, rad, roofFaces, roofLocal, roofTop, segDist, terrain, turn, wallTop } from "./geo";
import { elevation, type House, type Site, type Zone } from "./model";

interface Land { name: string; f: number; min: number; /** Gewerbe- und Industriegebiet */ gew: number; /** Kerngebiet */ kern?: number; roof: (pitch: number) => number; note?: string; /** eigene Landesregel nachgeschlagen; sonst gilt hier die Musterbauordnung */ own: boolean }
const mbo = (p: number) => (p < 70 ? 1 / 3 : 1), steep = (p: number) => (p > 70 ? 1 : p > 45 ? 1 / 3 : 0);
const std = (name: string, more: Partial<Land> = {}): Land => ({ name, f: 0.4, min: 3000, gew: 0.2, roof: mbo, own: false, ...more });
export const LANDS: Record<string, Land> = {
  "": std("Musterbauordnung"),
  BW: std("Baden-Württemberg", { min: 2500, gew: 0.125, kern: 0.2, roof: (p) => (p > 70 ? 1 : p > 45 ? 0.25 : 0), own: true, note: "Wände bis 5 m Breite dürfen näher stehen (2 m)." }),
  BY: std("Bayern", { own: true, note: "In Gemeinden über 250.000 Einwohner gilt für Wohngebäude 1,0 H. Viele Orte haben eine eigene Satzung." }),
  BE: std("Berlin"), BB: std("Brandenburg"), HB: std("Bremen"), HH: std("Hamburg", { min: 2500 }),
  HE: std("Hessen", { gew: 0.2, roof: steep, own: true, note: "Das Ergebnis darf auf 10 cm abgerundet werden." }),
  MV: std("Mecklenburg-Vorpommern"),
  NI: std("Niedersachsen", { roof: () => 0, own: true, note: "Gemessen wird bis zur Dachhaut. Giebel bis 6 m Breite zählen nicht mit." }),
  NW: std("Nordrhein-Westfalen", { kern: 0.25, roof: steep, own: true, note: "Garagen an der Grenze dürfen zusammen höchstens 18 m lang sein." }),
  RP: std("Rheinland-Pfalz"), SL: std("Saarland"), SN: std("Sachsen", { own: true }), ST: std("Sachsen-Anhalt"), SH: std("Schleswig-Holstein"), TH: std("Thüringen"),
};
export const USES: [Site["use"], string][] = [["wohnen", "Wohngebiet"], ["misch", "Mischgebiet"], ["kern", "Kerngebiet"], ["gewerbe", "Gewerbe, Industrie"]];
export const factorOf = (s: Site): number => { const l = LANDS[s.land] ?? LANDS[""]; return s.use === "gewerbe" ? l.gew : s.use === "kern" ? l.kern ?? l.f : l.f; };

export interface Setback { /** Wand und Fläche davor */ poly: Point[]; wall: string; storey: string; a: Point; b: Point; n: Point; /** größte anzurechnende Höhe und Tiefe in mm */ H: number; depth: number; group: number; /** Punkt, der am weitesten über die Grenze ragt */ out?: Point; over: number }

/** alle Abstandsflächen; je Wandflucht zählt das höchste Geschoss */
export function setbacks(h: House): Setback[] {
  const land = LANDS[h.site.land] ?? LANDS[""], f = factorOf(h.site), ground = terrain(h), out = new Map<string, Setback>(), g0 = h.storeys.findIndex((s) => s.id === h.ground);
  const groups = h.storeys.slice(g0).flatMap((s) => level(h, s.id).outline).filter((o, i, A) => !A.slice(0, i).some((q) => overlap(o, q)));
  h.storeys.forEach((s, si) => {
    if (si < g0) return; const z0 = elevation(h, s.id), lv = level(h, s.id), R = h.roofs.filter((r) => r.storey === s.id).map((r) => ({ r, F: roofFaces(r) }));
    for (const q of lv.faces) {
      if (!q.side || q.room || q.wall.type === "trenner" || dist(q.p0, q.p1) < 300) continue;
      const { n: left } = axis(q.wall), n = { x: left.x * q.side, y: left.y * q.side }, m = { x: (q.p0.x + q.p1.x) / 2, y: (q.p0.y + q.p1.y) / 2 }, zg = ground({ x: m.x + n.x * 300, y: m.y + n.y * 300 }), L = dist(q.p0, q.p1);
      // steht die Fläche innen (Wand ohne geschlossenen Raum), zählt sie nicht
      if (lv.outline.some((o) => pointInPolygon({ x: m.x + n.x * (q.wall.t + 400), y: m.y + n.y * (q.wall.t + 400) }, o)) && lv.rooms.length) continue;
      let add = 0, ridge = -Infinity; const skin = (p: Point): number | null => { let z: number | null = null; for (const { r, F } of R) { const t = roofTop(r, { x: p.x - n.x * 20, y: p.y - n.y * 20 }, F); if (t !== null) z = Math.max(z ?? -Infinity, t); } return z; };
      if (q.wall.h === undefined) for (const { r, F } of R) { const p = roofLocal(r, { x: m.x - n.x * 400, y: m.y - n.y * 400 }), k = F.find((x) => pointInPolygon(p, x.pts)); if (!k || k.pitch < 1) continue; const up = turn(k.up, r.rot); if (up.x * n.x + up.y * n.y < -0.5) { ridge = Math.max(...F.flatMap((x) => x.pts.map((c) => x.z0 + x.gx * c.x + x.gy * c.y))); add = Math.max(add, land.roof(k.pitch) * Math.max(0, ridge - (skin(m) ?? ridge))); } }
      const top = wallTop(h, q.wall, true, q.p0, q.p1).map(([d, z]): [number, number] => { const p = { x: q.p0.x + ((q.p1.x - q.p0.x) * d) / L, y: q.p0.y + ((q.p1.y - q.p0.y) * d) / L }; return [d, z0 - zg + (q.wall.h === undefined ? skin(p) ?? z : z) + add]; });
      const H = Math.max(...top.map((t) => t[1])); if (H < 500) continue; const D = top.map(([d, z]): [number, number] => [d, Math.max(land.min, f * z)]), depth = Math.max(...D.map((d) => d[1]));
      const key = [q.p0, q.p1].map((p) => `${Math.round(p.x / 50)},${Math.round(p.y / 50)}`).sort().join("|"), was = out.get(key); if (was && was.H >= H) continue;
      out.set(key, { wall: q.wall.id, storey: s.id, a: q.p0, b: q.p1, n, H, depth, over: 0, group: Math.max(0, groups.findIndex((o) => pointInPolygon({ x: m.x - n.x * 60, y: m.y - n.y * 60 }, o) || o.some((c, i) => segDist(m, c, o[(i + 1) % o.length]) < 80))), poly: [q.p0, q.p1, ...[...D].reverse().map(([d, t]) => ({ x: q.p0.x + ((q.p1.x - q.p0.x) * d) / L + n.x * t, y: q.p0.y + ((q.p1.y - q.p0.y) * d) / L + n.y * t }))] });
    }
  });
  return [...out.values()];
}
export const plotOf = (h: House): Zone | null => h.zones.find((z) => z.type === "grundstueck") ?? null;
/** Grundstück und dazu die halbe Straße an jeder Straßenkante */
export function allowed(z: Zone): Point[][] {
  const P = z.pts, cw = polygonArea(P) < 0, W = (z.roadW ?? 6000) / 2;
  return [P, ...(z.roads ?? []).flatMap((i) => { const a = P[i], b = P[(i + 1) % P.length]; if (!a || !b) return []; const L = dist(a, b) || 1, n = { x: ((b.y - a.y) / L) * (cw ? -1 : 1), y: (-(b.x - a.x) / L) * (cw ? -1 : 1) }; return [[a, b, { x: b.x + n.x * W, y: b.y + n.y * W }, { x: a.x + n.x * W, y: a.y + n.y * W }]]; })];
}
/** misst, wie weit jede Fläche über die Grenze ragt */
export function crossing(S: Setback[], z: Zone): Setback[] {
  const A = allowed(z), edge = (p: Point, q: Point[]) => Math.min(...q.map((a, i) => segDist(p, a, q[(i + 1) % q.length]))), off = (p: Point) => (A.some((q) => pointInPolygon(p, q)) ? 0 : Math.min(...A.map((q) => edge(p, q))));
  return S.map((s) => { let over = 0, out: Point | undefined; s.poly.forEach((a, i) => { const b = s.poly[(i + 1) % s.poly.length], n = Math.min(150, Math.max(1, Math.ceil(dist(a, b) / 250))); for (let k = 0; k <= n; k++) { const p = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n }, d = off(p); if (d > over + 0.5) { over = d; out = p; } } }); return over > 10 ? { ...s, over, ...(out ? { out } : {}) } : s; });
}
/** Abstandsflächen fremder Gebäude dürfen sich nicht decken, außer die Wände stehen fast quer zueinander */
export function meeting(S: Setback[]): [Setback, Setback][] { const out: [Setback, Setback][] = []; for (let i = 0; i < S.length; i++) for (let k = i + 1; k < S.length; k++) if (S[i].group !== S[k].group && Math.abs(S[i].n.x * S[k].n.x + S[i].n.y * S[k].n.y) > Math.cos(rad(75)) && overlap(S[i].poly, S[k].poly, 20)) out.push([S[i], S[k]]); return out; }

const LAW = "Landesbauordnung, § 6 Musterbauordnung";
export function setbackChecks(h: House): Check[] {
  const land = LANDS[h.site.land] ?? LANDS[""], S = setbacks(h), z = plotOf(h), out: Check[] = []; if (!S.length) return [{ level: "info", title: "Noch keine Außenwände", text: "Zeichne zuerst das Gebäude." }];
  if (!z) return [{ level: "info", title: "Grundstück fehlt noch", text: "Zeichne im Register „Garten“ mit „Grundstück“ die Grenzen. Danach prüft das Programm den Abstand zu jeder Seite." }];
  const X = crossing(S, z), bad = X.filter((s) => s.over).sort((a, b) => b.over - a.over), garage = (s: Setback) => { const R = level(h, s.storey).rooms; return R.length > 0 && R.every((r) => r.info?.use === "garage" || r.info?.use === "abstell"); };
  for (const s of bad.slice(0, 6)) { const L = dist(s.a, s.b), g = garage(s) && s.H <= 3000 && L <= 9000; out.push({ level: g ? "info" : "warn", title: `Abstandsfläche ragt ${mt(s.over)} m über die Grenze`, text: g ? "Als Garage darf sie meistens an der Grenze stehen, bis 3 m mittlere Höhe und 9 m Länge je Grenze." : `Wand mit ${mt(s.H)} m anrechenbarer Höhe, nötige Tiefe ${mt(s.depth)} m. Rück das Gebäude um ${mt(s.over)} m ab, plan niedriger, oder der Nachbar übernimmt die Fläche mit einer Baulast.`, law: LAW, storey: s.storey, ids: [s.wall], at: s.out ?? s.a }); }
  const M = meeting(S).slice(0, 4); for (const [a, b] of M) out.push({ level: "warn", title: "Abstandsflächen zweier Gebäude decken sich", text: "Zwischen den Gebäuden ist zu wenig Platz. Rück sie auseinander.", law: LAW, storey: a.storey, ids: [a.wall, b.wall], at: a.a });
  if (!bad.length && !M.length) out.push({ level: "ok", title: "Alle Abstandsflächen passen", text: `${S.length} Außenwände geprüft, größte Tiefe ${mt(Math.max(...S.map((s) => s.depth)))} m.`, law: LAW });
  if (!z.roads?.length) out.push({ level: "info", title: "Straße noch nicht markiert", text: "Tipp das Grundstück an und wähl die Kante an der Straße. Dort darf die Abstandsfläche bis zur Straßenmitte reichen." });
  out.push({ level: "info", title: `Gerechnet mit ${de(factorOf(h.site), 3)} H, mindestens ${mt(land.min)} m (${land.name})`, text: `${land.own || !h.site.land ? "" : "Dachanteile nach Musterbauordnung, die Landesregel kann abweichen. "}${land.note ? `${land.note} ` : ""}Verbindlich sind Bebauungsplan und Bauamt.` });
  // Maß der baulichen Nutzung
  const plot = Math.abs(polygonArea(z.pts)) / 1e6, foot = level(h, h.ground).outline.reduce((s, o) => s + Math.abs(polygonArea(o)), 0) / 1e6, g0 = h.storeys.findIndex((s) => s.id === h.ground), all = h.storeys.slice(g0).reduce((s, x) => s + level(h, x.id).outline.reduce((q, o) => q + Math.abs(polygonArea(o)), 0), 0) / 1e6, max = { wohnen: [0.4, 1.2], misch: [0.6, 1.2], kern: [1, 3], gewerbe: [0.8, 2.4] }[h.site.use], grz = foot / plot, gfz = all / plot, over = grz > max[0] + 0.005 || gfz > max[1] + 0.005;
  out.push({ level: over ? "warn" : "ok", title: `Bebauung: GRZ ${de(grz)}, GFZ ${de(gfz)}`, text: `${over ? "Das liegt über" : "Das liegt innerhalb"} der üblichen Obergrenze (GRZ ${de(max[0])}, GFZ ${de(max[1])}). Garagen, Wege und Terrassen zählen zusätzlich zur GRZ. Was gilt, steht im Bebauungsplan.`, law: "§ 17 BauNVO" });
  return out;
}
