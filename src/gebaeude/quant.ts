/** Auswertung: Mengen aus dem Modell, Flächen, Kühllast und Heizlast je Raum. Mengen sind gerechnet, Verschnitt steht getrennt daneben. */
import type { CoolingInput, Orientation } from "../kuehllast/model";
import { emptyInput, makeComponent, makeWindow } from "../kuehllast/model";
import { calculate, type CoolingResult } from "../kuehllast/calc";
import { polygonArea } from "../plan/polygon";
import { CATS, defOf, itemName } from "./catalog";
import { common, dist, floorHoles, isStair, itemWorld, level, livingArea, onWall, openingSpans, outerWalls, roofEdges, roofFaces, roomAt, segDist, slopeArea, stair, underRoof, wallTop, type Face, type Level, type Room } from "./geo";
import { parseMat } from "./materials";
import { ROOF, above, below, clearHeight, elevation, storeyOf, wallLen, type House, type Opening, type RoomUse, type Wall } from "./model";
import { OPENINGS, openingName } from "./openings";
import { wallMat } from "./build3d";
import { WALL_TYPES, perM2, uValue } from "./wallTypes";

export interface Row { group: string; name: string; qty: number; unit: string; note?: string; /** Zuschlag für Verschnitt */ waste?: number }
const area = (P: { x: number; y: number }[]): number => Math.abs(polygonArea(P)) / 1e6, under = (t: [number, number][]): number => { let a = 0; for (let i = 1; i < t.length; i++) a += ((t[i][0] - t[i - 1][0]) * (t[i][1] + t[i - 1][1])) / 2; return a / 1e6; };
export const orderQty = (r: Row): number => { const q = r.qty * (1 + (r.waste ?? 0)); return r.unit === "Stück" ? Math.ceil(q - 1e-6) : q; };

/** Wandfläche brutto (mit Giebel) und Öffnungen darin */
export function wallArea(h: House, w: Wall, outer: boolean, roof = underRoof(h, w.storey)): { gross: number; holes: number; net: number } {
  const gross = under(wallTop(h, w, outer, w.a, w.b, roof)), holes = h.openings.filter((o) => o.wall === w.id).reduce((s, o) => { const q = openingSpans(w, o); return s + ((q.b - q.a) * Math.max(0, Math.min(o.h, (w.h ?? storeyOf(h, w.storey).h) - o.sill))) / 1e6; }, 0);
  return { gross, holes, net: Math.max(0, gross - holes) };
}
/** Öffnungen, die auf dieser Wandfläche zu sehen sind, in m² */
const holesIn = (h: House, f: Face): number => h.openings.reduce((s, o) => { if (o.wall !== f.wall.id || !f.side) return s; const q = openingSpans(f.wall, o), L = dist(f.p0, f.p1) || 1, t = (k: number) => { const p = onWall(f.wall, k); return ((p.x - f.p0.x) * (f.p1.x - f.p0.x) + (p.y - f.p0.y) * (f.p1.y - f.p0.y)) / L; }, a = Math.max(0, Math.min(t(q.a), t(q.b))), b = Math.min(L, Math.max(t(q.a), t(q.b))); return b > a ? s + ((b - a) * o.h) / 1e6 : s; }, 0);
const doorLen = (h: House, f: Face): number => h.openings.reduce((s, o) => (o.wall === f.wall.id && f.side && o.sill < 50 && segDist(onWall(f.wall, o.s), f.p0, f.p1) < f.wall.t / 2 + 5 ? s + o.w : s), 0);

export function quantities(h: House): Row[] {
  const M = new Map<string, Row>(), add = (group: string, name: string, qty: number, unit: string, o: Partial<Row> = {}): void => { if (!(qty > 1e-6)) return; const k = `${group}|${name}|${unit}`, r = M.get(k); if (r) r.qty += qty; else M.set(k, { group, name, qty, unit, ...o }); };
  const mat = (group: string, id: string, qty: number, waste: number) => { const m = parseMat(id); add(group, m.name, qty, "m²", { waste }); if (m.fam.perM2) add(group, `${m.fam.piece ?? m.fam.name} (${m.name})`, qty * m.fam.perM2, "Stück", { waste, note: `${m.fam.perM2.toLocaleString("de-DE")} je m²` }); };
  for (const st of h.storeys) {
    const lv = level(h, st.id), outer = outerWalls(lv), roof = underRoof(h, st.id), H = clearHeight(h, st.id);
    for (const w of lv.walls) {
      const T = WALL_TYPES[w.type]; if (!T.layers.length) continue; const { net } = wallArea(h, w, outer.has(w.id), roof); add("Mauerwerk und Wände", T.name, net, "m²", { note: "ohne Öffnungen" });
      for (const l of T.layers) {
        const t = T.free ? w.t : l.t;
        if (l.stone) { add("Mauerwerk und Wände", l.stone.name, net * perM2(l.stone), "Stück", { waste: 0.05, note: `${perM2(l.stone).toLocaleString("de-DE", { maximumFractionDigits: 1 })} je m²` }); const s = l.stone, hh = s.h + s.bed, ll = s.l + (s.butt >= 5 ? s.butt : 0), fuge = 1 - (s.h * s.l) / (hh * ll); add("Mauerwerk und Wände", s.bed < 5 ? "Dünnbettmörtel" : "Mauermörtel", net * t * fuge, "Liter", { waste: 0.1, note: "nur Fugenvolumen" }); }
        else if (l.unit === "m3") { add("Beton", `${l.name} (Wände)`, (net * t) / 1000, "m³", { waste: 0.03 }); add("Beton", "Schalung (Wände, beide Seiten)", net * 2, "m²"); }
        else if (l.unit === "m2") add(/putz/i.test(l.name) ? "Putz" : /Dämm/.test(l.name) ? "Dämmung" : "Mauerwerk und Wände", `${l.name}${/putz/i.test(l.name) ? ` ${l.t} mm` : ""}`, net, "m²", { waste: 0.05 });
      }
      for (const o of h.openings) if (o.wall === w.id && o.sill + o.h < (w.h ?? st.h) - 50) add("Mauerwerk und Wände", `Sturz ${w.t / 10} cm breit, ${((Math.ceil((o.w + 250) / 125) * 125) / 1000).toLocaleString("de-DE")} m lang`, 1, "Stück", { note: "Auflager je 12,5 cm" });
    }
    for (const r of lv.rooms) {
      const F = lv.faces.filter((f) => f.room === r), cut = floorHoles(h, st.id).reduce((s, q) => s + common(r.pts, q) / 1e6, 0), fl = Math.max(0, r.area - cut);
      mat("Böden", r.info?.floor ?? h.floor, fl, 0.08); if (r.info?.use !== "terrasse") { add("Böden", "Estrich", fl, "m²"); add("Böden", "Trittschalldämmung", fl, "m²", { waste: 0.05 }); }
      if (r.info?.skirt !== false && !["bad", "wc", "garage", "terrasse"].includes(r.info?.use ?? "")) add("Böden", "Sockelleisten", Math.max(0, r.perimeter - F.reduce((s, f) => s + doorLen(h, f), 0)) / 1000, "m", { waste: 0.08 });
      for (const f of F) { const a = under(wallTop(h, f.wall, false, f.p0, f.p1, roof).map(([x, z]) => [x, Math.min(z, H)])); mat("Wandflächen innen", wallMat(h, f), Math.max(0, a - holesIn(h, f)), 0.08); }
      const slope = roof.any ? h.roofs.filter((q) => q.storey === st.id) : []; if (above(h, st.id) || !slope.length) mat("Decken", r.info?.ceil ?? h.ceil, r.area, 0.05); else mat("Decken", r.info?.ceil ?? h.ceil, r.area / Math.cos((Math.max(...slope.map((q) => q.pitch)) * Math.PI) / 180), 0.08);
    }
    for (const f of lv.faces) if (!f.room && f.side) mat("Fassade", wallMat(h, f), Math.max(0, under(wallTop(h, f.wall, true, f.p0, f.p1, roof)) - holesIn(h, f)), 0.08);
    const out = lv.outline.reduce((s, P) => s + area(P), 0), cut = floorHoles(h, st.id).reduce((s, q) => s + area(q), 0), low = !below(h, st.id); if (out) { add("Beton", low ? "Bodenplatte" : "Geschossdecken", ((out - cut) * st.slab) / 1000, "m³", { waste: 0.03 }); add("Beton", "Betonstahl (Schätzung 90 kg je m³)", ((out - cut) * st.slab * 90) / 1000, "kg"); if (low) { add("Dämmung", "Perimeterdämmung unter der Bodenplatte", out, "m²", { waste: 0.05 }); add("Erdarbeiten", "Aushub Bodenplatte (bis Frostschutz 30 cm)", out * (st.slab / 1000 + 0.3 + Math.max(0, -elevation(h, st.id) / 1000 - h.terrain / 1000)), "m³"); } }
  }
  for (const r of h.roofs) {
    const F = roofFaces(r), E = roofEdges(r), len = (k: string) => E.filter((e) => e.kind === k).reduce((s, e) => s + e.len, 0) / 1000, win = r.parts.filter((p) => p.kind !== "pv").reduce((s, p) => s + (p.w * p.h) / 1e6, 0), a = Math.max(0, F.reduce((s, f) => s + slopeArea(f), 0) - win), g = "Dach", steep = r.kind !== "flach", m = parseMat(r.mat);
    add(g, `${ROOF[r.kind].name}, Fläche geneigt`, a, "m²"); mat(g, r.mat, a, 0.05); add("Dämmung", steep ? "Dämmung im Dach" : "Flachdachdämmung", a, "m²", { waste: 0.05 }); add(g, steep ? "Unterspannbahn" : "Abdichtung, zweilagig", a, "m²", { waste: 0.12 });
    if (steep && m.fam.group === "Dachziegel") { add(g, "Dachlatten 30 × 50", a / 0.34, "m", { waste: 0.08, note: "Lattweite 34 cm" }); add(g, "Konterlatten 30 × 50", a / 0.75, "m", { waste: 0.08, note: "Sparrenabstand 75 cm" }); add(g, "Firstziegel", (len("first") + len("grat")) * 2.5, "Stück", { waste: 0.03, note: "2,5 je m" }); add(g, "Ortgangziegel", len("ortgang") * 3, "Stück", { waste: 0.03, note: "3 je m" }); }
    if (steep) add(g, "Sparren 8 × 20", F.reduce((s, f) => s + slopeArea(f), 0) / 0.75, "m", { waste: 0.1, note: "Abstand 75 cm, ohne Statik" });
    add(g, "Dachrinne", len("traufe"), "m", { waste: 0.05 }); if (len("traufe")) add(g, "Fallrohre", (Math.max(2, Math.ceil(len("traufe") / 12)) * (elevation(h, r.storey) + r.knee + h.terrain)) / 1000, "m"); add(g, "First", len("first"), "m"); add(g, "Grat", len("grat"), "m");
    for (const p of r.parts) if (p.kind === "pv") { const n = (p.nx ?? 1) * (p.ny ?? 1); add("Photovoltaik", "Module", n, "Stück"); add("Photovoltaik", "Leistung bei 440 W je Modul", n * 0.44, "kWp"); } else add(g, `${p.kind === "gaube" ? "Gaube" : "Dachfenster"} ${p.w / 10} × ${p.h / 10} cm`, 1, "Stück");
  }
  for (const o of h.openings) add(o.kind === "fenster" ? "Fenster" : "Türen und Tore", `${openingName(o)} ${o.w / 10} × ${o.h / 10} cm`, 1, "Stück", o.sill ? { note: `Brüstung ${o.sill / 10} cm` } : {});
  for (const o of h.openings) if (o.kind === "fenster" && o.sill > 100) add("Fenster", "Fensterbänke innen und außen", (2 * (o.w + 60)) / 1000, "m", { waste: 0.05 }); for (const o of h.openings) if (o.shade) add("Fenster", "Rollläden oder Raffstores", 1, "Stück");
  for (const i of h.items) { const d = defOf(h, i.def); if (d.person || d.cat === "deko" && d.words.includes("tier")) continue; add(d.dev || d.edev || ["klima", "heizung", "lueftung", "elektro"].includes(d.cat) ? "Technik" : isStair(i.def) ? "Treppen" : `Einrichtung: ${CATS[d.cat]}`, i.label ? `${d.name} (${itemName(h, i)})` : d.name, 1, "Stück"); if (isStair(i.def)) add("Treppen", "Stufen", stair(i).treads.length, "Stück"); }
  for (const z of h.zones) {
    if (z.type === "grundstueck") continue;
    const L = z.pts.reduce((s, p, i) => (i ? s + dist(p, z.pts[i - 1]) : 0), 0) / 1000, a = area(z.pts), v = (a * z.h) / 1000, per = (L * 1000 + dist(z.pts[0], z.pts[z.pts.length - 1])) / 1000;
    if (z.type === "flaeche") { mat("Garten und Außen", z.mat, a, 0.05); if (z.storey === h.ground) add("Garten und Außen", "Tragschicht Schotter 25 cm", a * 0.25, "m³"); } else if (z.type === "pool") { add("Garten und Außen", "Poolwasser", a * Math.max(0, z.h - 150) / 1000, "m³"); add("Garten und Außen", "Aushub Pool", v * 1.25, "m³"); mat("Garten und Außen", z.mat, a + (per * z.h) / 1000, 0.08); } else if (z.type === "beet") add("Garten und Außen", "Pflanzerde", v, "m³"); else if (z.type === "hecke") { add("Garten und Außen", "Hecke", L, "m"); add("Garten und Außen", "Heckenpflanzen", L * 3, "Stück", { note: "3 je m" }); } else if (z.type === "zaun") add("Garten und Außen", `Zaun ${z.h / 10} cm hoch`, L, "m"); else if (z.type === "gelaender") add("Treppen", "Geländer", L, "m"); else { add("Eigene Körper", z.name || "Eigener Körper", v, "m³"); }
  }
  for (const l of h.lines) add("Leitungen aus dem Leitungsplan", l.name, l.pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l.pts[i - 1][0], p[1] - l.pts[i - 1][1], p[2] - l.pts[i - 1][2]) : 0), 0) / 1000, "m", { waste: 0.05 });
  const order = ["Erdarbeiten", "Beton", "Mauerwerk und Wände", "Dämmung", "Putz", "Dach", "Photovoltaik", "Fenster", "Türen und Tore", "Treppen", "Fassade", "Wandflächen innen", "Decken", "Böden", "Technik", "Leitungen aus dem Leitungsplan"], at = (g: string) => (order.indexOf(g) + 1 || 90);
  return [...M.values()].map((r, i) => ({ r, i })).sort((a, b) => at(a.r.group) - at(b.r.group) || a.r.group.localeCompare(b.r.group, "de") || a.i - b.i).map((x) => x.r);
}

export interface Areas { rooms: { storey: string; key: string; name: string; use?: RoomUse; area: number; living: number; height: number; volume: number; room: Room }[]; living: number; net: number; gross: number; volume: number; plot: number; roof: number }
export function areas(h: House): Areas {
  const rooms: Areas["rooms"] = []; let gross = 0, volume = 0;
  for (const s of h.storeys) { const lv = level(h, s.id), H = clearHeight(h, s.id), roof = underRoof(h, s.id), O = lv.outline.reduce((q, P) => q + area(P), 0); gross += O; let mean = s.h; if (roof.any) { let n = 0, z = 0; for (const P of lv.outline) { const X = P.map((p) => p.x), Y = P.map((p) => p.y); for (let i = 0; i < 12; i++) for (let k = 0; k < 12; k++) { const t = roof({ x: Math.min(...X) + ((Math.max(...X) - Math.min(...X)) * (i + 0.5)) / 12, y: Math.min(...Y) + ((Math.max(...Y) - Math.min(...Y)) * (k + 0.5)) / 12 }); if (t < 1e5) { n++; z += t; } } } if (n) mean = z / n; } volume += (O * (mean + (below(h, s.id) ? 0 : s.slab))) / 1000;
    for (const r of lv.rooms) { const v = roomVolume(h, s.id, r); rooms.push({ storey: s.id, key: r.key, name: r.name, use: r.info?.use, area: r.area, living: ["garage", "keller", "technik", "halle"].includes(r.info?.use ?? "") ? 0 : livingArea(h, s.id, r), height: H, volume: v, room: r }); } }
  return { rooms, living: rooms.reduce((s, r) => s + r.living, 0), net: rooms.reduce((s, r) => s + r.area, 0), gross, volume, plot: level(h, h.ground).outline.reduce((s, P) => s + area(P), 0), roof: h.roofs.reduce((s, r) => s + roofFaces(r).reduce((q, f) => q + slopeArea(f), 0), 0) };
}
export function roomVolume(h: House, storey: string, r: Room): number {
  const H = clearHeight(h, storey), roof = underRoof(h, storey); if (!roof.any) return (r.area * H) / 1000; const X = r.pts.map((p) => p.x), Y = r.pts.map((p) => p.y); let n = 0, z = 0;
  for (let i = 0; i < 24; i++) for (let k = 0; k < 24; k++) { const p = { x: Math.min(...X) + ((Math.max(...X) - Math.min(...X)) * (i + 0.5)) / 24, y: Math.min(...Y) + ((Math.max(...Y) - Math.min(...Y)) * (k + 0.5)) / 24 }; if (roomAt(h, storey, p) === r) { n++; z += Math.max(0, Math.min(H, roof(p))); } } return n ? (r.area * z) / n / 1000 : (r.area * H) / 1000;
}

/* ---------- Kühllast und Heizlast ---------- */
const COMPASS: Orientation[] = ["N", "NO", "O", "SO", "S", "SW", "W", "NW"];
/** Himmelsrichtung einer Wandfläche (Raum links, also zeigt die Außenseite von der Fläche weg) */
export function facing(h: House, nx: number, ny: number): Orientation { const a = (Math.atan2(nx, ny) * 180) / Math.PI - h.north; return COMPASS[(Math.round((((a % 360) + 360) % 360) / 45)) % 8]; }
export const PERSONS: Partial<Record<RoomUse, number>> = { wohnen: 3, essen: 4, kueche: 2, schlafen: 2, kind: 1, buero: 1, halle: 2, sonstiges: 1 };
interface Outside { f: Face; dir: Orientation; net: number; u: number; open: Opening[] }
function outside(h: House, lv: Level, r: Room): Outside[] {
  const roof = underRoof(h, lv.storey.id), H = clearHeight(h, lv.storey.id);
  return lv.faces.filter((f) => f.room === r && f.side).flatMap((f) => {
    const L = dist(f.p0, f.p1), n = { x: -(f.p1.y - f.p0.y) / L, y: (f.p1.x - f.p0.x) / L }, m = { x: (f.p0.x + f.p1.x) / 2 + n.x * (f.wall.t + 60), y: (f.p0.y + f.p1.y) / 2 + n.y * (f.wall.t + 60) }; if (lv.rooms.some((q) => q !== r && q === roomAt(h, lv.storey.id, m))) return [];
    const a = under(wallTop(h, f.wall, false, f.p0, f.p1, roof).map(([x, z]) => [x, Math.min(z, H)])), open = h.openings.filter((o) => o.wall === f.wall.id && segDist(onWall(f.wall, o.s), f.p0, f.p1) < f.wall.t / 2 + 5);
    return [{ f, dir: facing(h, n.x, n.y), net: Math.max(0, a - holesIn(h, f)), u: uValue(f.wall.type, f.wall.t) ?? 0.5, open }];
  });
}
export interface RoomLoad { input: CoolingInput; result: CoolingResult; /** Heizlast in W, überschlägig */ heat: number; heatParts: { label: string; watts: number }[]; persons: number; personsGuess: boolean; devicesW: number }
const COLD = -12;
/** Alles, was sich aus dem Gebäude ablesen lässt, trägt sich selbst ein: Fläche, Höhe, Fenster, Himmelsrichtung, U-Werte, Geräte */
export function roomLoad(h: House, storey: string, r: Room): RoomLoad {
  const lv = level(h, storey), O = outside(h, lv, r), i = emptyInput(), top = !above(h, storey) || underRoof(h, storey).any, use = r.info?.use, persons = r.info?.persons ?? PERSONS[use ?? "sonstiges"] ?? 0;
  const its = h.items.filter((x) => x.storey === storey && roomAt(h, storey, x) === r), heat = its.reduce((s, x) => s + (defOf(h, x.def).person ? 0 : (defOf(h, x.def).heat ?? 0)), 0), devicesW = r.info?.devicesW ?? Math.round(heat), V = roomVolume(h, storey, r), glass = O.flatMap((q) => q.open.filter((o) => o.kind === "fenster" || o.style === "licht" || o.style === "hausseite").map((o) => ({ q, o }))), shade = glass.filter((g) => g.o.shade).length;
  i.roomName = r.name; i.usage = use ?? ""; i.area = +r.area.toFixed(2); i.height = +(V / r.area).toFixed(2); i.volume = +V.toFixed(1); i.latitude = h.lat; i.exterior = [...new Set(O.map((q) => q.dir))]; i.roofExterior = top; if (!i.exterior.length && !top) i.exterior = [];
  i.noWindows = !glass.length; i.windows = glass.map(({ q, o }) => ({ ...makeWindow(q.dir), count: 1, width: o.w / 1000, height: o.h / 1000 }));
  for (const p of h.roofs) if (p.storey === storey) for (const w of p.parts) if (w.kind === "fenster") { const f = roofFaces(p)[w.face]; if (!f) continue; const loc = { x: f.e.x * w.u, y: f.e.y * w.u }, t = itemWorld(p, { x: loc.x - f.up.x * p.d * 0.25, y: loc.y - f.up.y * p.d * 0.25 }); if (roomAt(h, storey, t) !== r) continue; i.noWindows = false; i.windows.push({ ...makeWindow("H"), count: 1, width: w.w / 1000, height: w.h / 1000 }); }
  i.glazing = "3fach"; i.uWindow = 0.95; i.shading = shade && shade >= i.windows.length / 2 ? "ja" : "nein"; if (i.shading === "ja") i.shadingType = "aussen-lamellen"; i.persons = persons; i.devicesW = devicesW; i.airChange = 0.5; i.tInside = 26; i.tOutside = 32;
  for (const q of O) if (q.net > 0.05) i.components.push({ ...makeComponent("aussenwand"), orientation: q.dir, area: +q.net.toFixed(2), u: +q.u.toFixed(2) }); if (top) i.components.push({ ...makeComponent("dach"), area: +r.area.toFixed(2), u: 0.2 });
  // innenliegender Raum: Die Abschätzung verlangt eine Außenfläche; ohne eigene Außenwand zählen nur innere Lasten
  const calc = { ...i, exterior: i.exterior.length || i.roofExterior ? i.exterior : (["N"] as Orientation[]) }, result = calculate(calc);
  const dT = (use === "bad" ? 24 : 20) - COLD, wall = O.reduce((s, q) => s + q.net * q.u, 0) * dT, win = O.reduce((s, q) => s + q.open.reduce((t, o) => t + ((o.w * o.h) / 1e6) * (o.kind === "fenster" ? (OPENINGS.find((d) => d.kind === o.kind && d.style === o.style)?.u ?? 0.95) : 1.5), 0), 0) * dT, roofW = top ? r.area * 0.2 * dT : 0, floor = !below(h, storey) ? r.area * 0.3 * (dT - 22) : 0, air = 0.34 * 0.5 * V * dT;
  const heatParts = [{ label: "Außenwände", watts: wall }, { label: "Fenster und Türen", watts: win }, { label: "Dach", watts: roofW }, { label: "Boden zum Erdreich", watts: floor }, { label: "Lüftung (halber Luftwechsel)", watts: air }].filter((p) => p.watts > 0);
  return { input: i, result, heat: heatParts.reduce((s, p) => s + p.watts, 0), heatParts, persons, personsGuess: r.info?.persons === undefined, devicesW };
}
export const HEAT_NOTE = `Überschlag bei ${COLD} °C außen, ohne Wärmebrücken und Aufheizzuschlag. Kein Nachweis nach DIN EN 12831.`;

/* ---------- Tabelle ---------- */
const cell = (v: string): string => (/[";\n]/.test(v) || /^[=+\-@]/.test(v) ? `"${(/^[=+\-@]/.test(v) ? "'" : "") + v.replace(/"/g, '""')}"` : v);
export function toCsv(h: House, prices: Record<string, number> = {}): string {
  const n = (v: number, d = 2) => v.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: false }), A = areas(h), L: string[][] = [["Gewerk", "Position", "Menge", "Verschnitt %", "Bestellmenge", "Einheit", "Einzelpreis netto", "Gesamt netto", "Hinweis"]];
  for (const r of quantities(h)) { const q = orderQty(r), p = prices[priceKey(r)]; L.push([r.group, r.name, n(r.qty), n((r.waste ?? 0) * 100, 0), n(q, r.unit === "Stück" ? 0 : 2), r.unit, p === undefined ? "" : n(p), p === undefined ? "" : n(p * q), r.note ?? ""]); }
  L.push([], ["Raum", "Geschoss", "Fläche m²", "Wohnfläche m²", "Volumen m³"]); for (const r of A.rooms) L.push([r.name, storeyOf(h, r.storey).name, n(r.area), n(r.living), n(r.volume)]);
  return `\uFEFF${L.map((r) => r.map(cell).join(";")).join("\r\n")}\r\n`;
}
export const priceKey = (r: Row): string => `${r.group}|${r.name}|${r.unit}`;
export { wallLen };
