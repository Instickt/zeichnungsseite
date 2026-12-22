/**
 * Überschlag für eine Heizung mit Wärmepumpe: Heizlast je Raum, Heizkörper, Wärmepumpe, Schall, Rohre, Speicher.
 * Reine Rechnung ohne Oberfläche. Das ist eine Vorplanung mit Richtwerten, kein Nachweis nach DIN EN 12831.
 * Woher die Werte kommen, steht in CALC_SOURCES und in der Oberfläche.
 */
import type { Source } from "./rules";
import type { Point } from "../viewport";

export interface Age { id: string; name: string; wall: number; roof: number; base: number; window: number }
/** U-Werte in W/(m²·K) nach Baujahr: Außenwand (Hochlochziegel), Dach (Holz), Kellerdecke (massiv), Fenster (Holz, zweifach) */
export const AGES: Age[] = [
  { id: "1918", name: "bis 1918", wall: 1.4, roof: 2.6, base: 1.6, window: 2.7 },
  { id: "1948", name: "1919 bis 1948", wall: 1.4, roof: 1.4, base: 1.6, window: 2.7 },
  { id: "1957", name: "1949 bis 1957", wall: 1.4, roof: 1.4, base: 2.3, window: 2.7 },
  { id: "1968", name: "1958 bis 1968", wall: 1.4, roof: 1.4, base: 1.0, window: 2.7 },
  { id: "1978", name: "1969 bis 1978", wall: 1.0, roof: 0.8, base: 1.0, window: 2.7 },
  { id: "1983", name: "1979 bis 1983", wall: 0.8, roof: 0.7, base: 0.8, window: 2.7 },
  { id: "1994", name: "1984 bis 1994", wall: 0.6, roof: 0.5, base: 0.6, window: 2.7 },
  { id: "2001", name: "1995 bis 2001", wall: 0.5, roof: 0.3, base: 0.6, window: 1.6 },
  { id: "2002", name: "ab 2002", wall: 0.4, roof: 0.2, base: 0.5, window: 1.5 },
];
/** nachträglich gedämmt bzw. erneuert: eigene Annahmen, etwa heutige Anforderung an die Sanierung */
export const RENEWED = { wall: 0.24, roof: 0.2, base: 0.3, window: 1.3 };
/** Auslegungstemperatur draußen, auf ganze Grad zur kalten Seite gerundet */
export const CITIES: [string, number][] = [["Berlin", -12], ["Bremen", -9], ["Dortmund", -8], ["Dresden", -13], ["Erfurt", -13], ["Essen", -8], ["Frankfurt am Main", -9], ["Hamburg", -9], ["Hannover", -11], ["Kassel", -11], ["Köln", -7], ["Leipzig", -13], ["München", -12], ["Nürnberg", -12], ["Rostock", -11], ["Stuttgart", -10]];
export type RoomKind = "wohnen" | "schlafen" | "kueche" | "bad" | "flur" | "buero";
export const ROOM_KINDS: Record<RoomKind, { name: string; temp: number }> = {
  wohnen: { name: "Wohnen", temp: 20 }, schlafen: { name: "Schlafen", temp: 20 }, kueche: { name: "Küche", temp: 20 }, bad: { name: "Bad", temp: 24 }, flur: { name: "Flur", temp: 15 }, buero: { name: "Büro", temp: 20 },
};
export type Above = "warm" | "dach";
export type Below = "warm" | "kalt";
export type RadType = 11 | 21 | 22 | 33;
export interface Radiator { type: RadType; height: number; length: number }
/** Angaben zum Raum, ohne die nicht gerechnet wird */
export type RoomOpen = "w" | "d" | "height" | "outer" | "glass" | "above" | "below";
export const ROOM_OPEN: Record<RoomOpen, string> = { w: "Länge", d: "Breite", height: "Höhe", outer: "Außenwände", glass: "Fenster", above: "was darüber ist", below: "was darunter ist" };
/** Angaben zum Haus, die der Nutzer selbst machen muss */
export type HouseOpen = "age" | "outside" | "persons" | "place" | "distance" | "zone" | "rise";
export const HOUSE_OPEN: Record<HouseOpen, string> = { age: "Baujahr", outside: "Ort oder kältester Tag", persons: "Personen", place: "Standort der Wärmepumpe", distance: "Abstand zum Nachbarn", zone: "Art des Gebiets", rise: "Höhe bis zum obersten Heizkörper" };
/** Beim Eintragen eines vorhandenen Heizkörpers: noch nicht gewählt */
export type RadOpen = "type" | "height" | "length";
export interface RoomPlan {
  id: string; name: string; kind: RoomKind; pts: Point[];
  /** aufgenommener Raum im Plan */
  from?: string;
  /** lichte Höhe mm */
  height: number;
  /** Nummern der Wände, die nach draußen zeigen */
  outer: number[];
  /** Fensterfläche m² */
  glass: number;
  above: Above; below: Below; temp: number;
  /** Fußbodenheizung oder Heizkörper */
  floor: boolean; radiator: Radiator | null;
  /** noch offen: der Wert im Feld ist nur ein Platzhalter und wird nie angezeigt oder gerechnet */
  open?: RoomOpen[]; radOpen?: RadOpen[];
}
export type Place = "frei" | "wand" | "ecke";
export type Zone = "WR" | "WA" | "MI";
export interface HeatPlan {
  age: string; renewed: { wall: boolean; roof: boolean; base: boolean; window: boolean };
  outside: number; air: number; persons: number; rooms: RoomPlan[];
  /** Vorlauf der Heizkörper °C */
  flow: number;
  /** Sperrzeit h am Tag */
  block: number;
  /** Datenblatt des Geräts: Leistung in kW bei −7 und +2 °C, Schallleistung dB(A) */
  pump: { cold: number | null; mild: number | null; sound: number | null; distance: number; place: Place; zone: Zone };
  pipe: PipeMaterial;
  /** höchster Punkt der Heizung über dem Ausdehnungsgefäß, m */
  rise: number; tank: number; buffer: boolean;
  /** noch offen, siehe RoomPlan.open */
  open?: HouseOpen[];
}
export const newPlan = (): HeatPlan => ({ age: "1978", renewed: { wall: false, roof: false, base: false, window: false }, outside: -12, air: 0.5, persons: 4, rooms: [], flow: 45, block: 0, pump: { cold: null, mild: null, sound: null, distance: 5, place: "wand", zone: "WA" }, pipe: "kupfer", rise: 6, tank: 50, buffer: false, open: Object.keys(HOUSE_OPEN) as HouseOpen[] });
export const isOpen = (x: { open?: string[] }, k: HouseOpen | RoomOpen): boolean => !!x.open?.includes(k);
/** Angabe gemacht (oder wieder geleert) */
export function mark<K extends string>(x: { open?: K[] }, k: K, open = false): void {
  const rest = (x.open ?? []).filter((q) => q !== k); if (open) rest.push(k); if (rest.length) x.open = rest; else delete x.open;
}
export interface Missing { /** null = das Haus */ room: RoomPlan | null; text: string }
/** Was für die Heizlast (und mit `persons` für Warmwasser und Wärmepumpe) noch fehlt */
export function missing(p: HeatPlan, persons = false): Missing[] {
  const house = (["age", "outside", ...(persons ? ["persons"] : [])] as HouseOpen[]).filter((k) => isOpen(p, k)).map((k) => HOUSE_OPEN[k]);
  return [...(house.length ? [{ room: null, text: house.join(", ") }] : []), ...p.rooms.filter((r) => r.open?.length).map((r) => ({ room: r, text: (Object.keys(ROOM_OPEN) as RoomOpen[]).filter((k) => r.open!.includes(k)).map((k) => ROOM_OPEN[k]).join(", ") }))];
}
export const ready = (p: HeatPlan, persons = false): boolean => p.rooms.length > 0 && !missing(p, persons).length;
/** Heizkörper ist ganz eingetragen */
export const radiatorOf = (r: RoomPlan): Radiator | null => (r.radOpen?.length ? null : r.radiator);
/** Heizlast eines Raums ist rechenbar */
export const roomReady = (p: HeatPlan, r: RoomPlan): boolean => !r.open?.length && !isOpen(p, "age") && !isOpen(p, "outside");

export const areaOf = (P: Point[]): number => Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2e6;
export const wallLength = (P: Point[], i: number): number => Math.hypot(P[(i + 1) % P.length].x - P[i].x, P[(i + 1) % P.length].y - P[i].y) / 1000;

/* ---------- Heizlast ---------- */
/** Zuschlag auf jeden U-Wert für Wärmebrücken */
export const BRIDGE = 0.1;
/** Decke zum unbeheizten Keller oder Boden auf dem Erdreich: nur ein Teil des Temperaturunterschieds */
export const COLD_CELLAR = 0.5;
export const uValues = (p: HeatPlan): Record<"wall" | "roof" | "base" | "window", number> => {
  const a = AGES.find((x) => x.id === p.age) ?? AGES[4], r = p.renewed, use = (k: "wall" | "roof" | "base" | "window") => (r[k] ? Math.min(RENEWED[k], a[k]) : a[k]);
  return { wall: use("wall"), roof: use("roof"), base: use("base"), window: use("window") };
};
export interface Loss { wall: number; window: number; roof: number; base: number; air: number; total: number; area: number; perArea: number; wallArea: number }
export function roomLoss(p: HeatPlan, r: RoomPlan): Loss {
  const U = uValues(p), dT = Math.max(0, r.temp - p.outside), area = areaOf(r.pts), h = r.height / 1000;
  const gross = r.outer.reduce((s, i) => s + (i < r.pts.length ? wallLength(r.pts, i) * h : 0), 0), glass = Math.min(r.glass, gross), wallArea = gross - glass;
  const wall = wallArea * (U.wall + BRIDGE) * dT, window = glass * (U.window + BRIDGE) * dT;
  const roof = r.above === "dach" ? area * (U.roof + BRIDGE) * dT : 0, base = r.below === "kalt" ? area * (U.base + BRIDGE) * COLD_CELLAR * dT : 0;
  const air = 0.34 * area * h * p.air * dT, total = wall + window + roof + base + air;
  return { wall, window, roof, base, air, total, area, perArea: area ? total / area : 0, wallArea };
}
export const houseLoad = (p: HeatPlan): number => p.rooms.reduce((s, r) => s + roomLoss(p, r).total, 0);

/* ---------- Heizkörper (EN 442) ---------- */
export const RAD_HEIGHTS = [300, 400, 500, 600, 900];
export const RAD_LENGTHS = [400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1400, 1600, 1800, 2000, 2300, 2600, 3000];
/** Watt je Meter bei 75/65/20 °C, Mittel aus drei Herstellern */
export const RAD_WATT: Record<RadType, number[]> = { 11: [550, 705, 854, 998, 1412], 21: [743, 922, 1116, 1290, 1801], 22: [967, 1217, 1456, 1688, 2354], 33: [1356, 1699, 2024, 2334, 3142] };
export const RAD_DEPTH: Record<RadType, number> = { 11: 60, 21: 70, 22: 100, 33: 155 };
export const RAD_EXP = 1.3;
export const FLOWS = [35, 40, 45, 50, 55, 60, 65, 70];
/** Vorlauf minus Rücklauf */
export const spreadOf = (flow: number): number => (flow <= 40 ? 5 : flow <= 50 ? 7 : 10);
const over = (flow: number, back: number, room: number): number => (back <= room || flow <= room ? 0 : flow - back < 1e-6 ? flow - room : (flow - back) / Math.log((flow - room) / (back - room)));
const NORM = over(75, 65, 20);
export function radiatorPower(x: Radiator, flow: number, room: number): number {
  const w = RAD_WATT[x.type][RAD_HEIGHTS.indexOf(x.height)] ?? 0;
  return (w * x.length) / 1000 * (over(flow, flow - spreadOf(flow), room) / NORM) ** RAD_EXP;
}
/** kleinster ganzer Vorlauf, mit dem der Heizkörper reicht; null = auch mit 75 °C nicht */
export function flowNeeded(x: Radiator, watt: number, room: number): number | null {
  for (let f = 30; f <= 75; f++) if (radiatorPower(x, f, room) >= watt) return f;
  return null;
}
/** passender Heizkörper: so schmal wie möglich gebaut, höchstens so lang wie der Platz */
export function suggestRadiator(watt: number, flow: number, room: number, height = 600, maxLength = 2000): Radiator | null {
  for (const type of [22, 33] as RadType[]) for (const length of RAD_LENGTHS) { const x = { type, height, length }; if (length <= maxLength && radiatorPower(x, flow, room) >= watt) return x; }
  return null;
}
/** mehr gibt ein Fußboden mit Rücksicht auf warme Füße nicht her: 9 K über Raumtemperatur, 8,92 · 9^1,1 */
export const FLOOR_LIMIT = 100;

/* ---------- Wassermenge und Rohre ---------- */
/** Liter je Stunde */
export const litres = (watt: number, spread: number): number => watt / (1.163 * spread);
export type PipeMaterial = "kupfer" | "verbund";
export interface PipeSize { name: string; inner: number }
export const PIPES: Record<PipeMaterial, { name: string; rough: number; sizes: PipeSize[] }> = {
  kupfer: { name: "Kupfer", rough: 0.0015, sizes: [["12 × 1", 10], ["15 × 1", 13], ["18 × 1", 16], ["22 × 1", 20], ["28 × 1,5", 25], ["35 × 1,5", 32], ["42 × 1,5", 39], ["54 × 2", 50]].map(([name, inner]) => ({ name: name as string, inner: inner as number })) },
  verbund: { name: "Verbundrohr", rough: 0.007, sizes: [["16 × 2", 12], ["20 × 2", 16], ["26 × 3", 20], ["32 × 3", 26], ["40 × 3,5", 33], ["50 × 4", 42], ["63 × 4,5", 54]].map(([name, inner]) => ({ name: name as string, inner: inner as number })) },
};
/** Druckverlust je Meter höchstens */
export const MAX_DROP = 100;
export interface Flow { speed: number; drop: number }
/** Geschwindigkeit m/s und Druckverlust Pa/m bei 40 °C (Darcy-Weisbach, Swamee-Jain) */
export function pipeFlow(lph: number, inner: number, rough: number): Flow {
  const d = inner / 1000, v = lph / 3_600_000 / ((Math.PI * d * d) / 4), Re = (v * d) / 0.658e-6; if (!lph) return { speed: 0, drop: 0 };
  const f = Re < 2300 ? 64 / Re : 0.25 / Math.log10(rough / (3.7 * inner) + 5.74 / Re ** 0.9) ** 2;
  return { speed: v, drop: (f / d) * 992 * v * v / 2 };
}
/** kleinstes Rohr, das leise bleibt und wenig bremst */
export function pickPipe(lph: number, m: PipeMaterial, maxSpeed: number): { size: PipeSize; flow: Flow; ok: boolean } {
  const P = PIPES[m];
  for (const size of P.sizes) { const flow = pipeFlow(lph, size.inner, P.rough); if (flow.speed <= maxSpeed && flow.drop <= MAX_DROP) return { size, flow, ok: true }; }
  const size = P.sizes[P.sizes.length - 1]; return { size, flow: pipeFlow(lph, size.inner, P.rough), ok: false };
}
export interface Run { id: string; name: string; watt: number; spread: number; lph: number; size: PipeSize; flow: Flow; ok: boolean }
/** Strecken von der Wärmepumpe bis in die Räume. In Wohnräumen fließt das Wasser langsamer, damit man nichts hört. */
export function runs(p: HeatPlan): Run[] {
  const load = houseLoad(p), out: Run[] = [], add = (id: string, name: string, watt: number, spread: number, max: number) => { const lph = litres(watt, spread); out.push({ id, name, watt, spread, lph, ...pickPipe(lph, p.pipe, max) }); };
  if (!load) return out;
  add("wp", "Wärmepumpe bis Technikraum", pumpSize(p) * 1000, 5, 1);
  const fl = p.rooms.filter((r) => r.floor), ra = p.rooms.filter((r) => !r.floor), sum = (R: RoomPlan[]) => R.reduce((s, r) => s + roomLoss(p, r).total, 0);
  if (fl.length) add("fbh", "Technikraum bis Heizkreisverteiler", sum(fl), 5, 1);
  if (ra.length) add("hk", "Hauptleitung der Heizkörper", sum(ra), spreadOf(p.flow), 1);
  for (const r of ra) add(`r:${r.id}`, `Heizkörper ${r.name}`, roomLoss(p, r).total, spreadOf(p.flow), 0.4);
  return out;
}

/* ---------- Wärmepumpe ---------- */
export const HOT_WATER_KW = 0.2;
export const BLOCK: Record<number, number> = { 0: 1, 2: 1.1, 4: 1.2, 6: 1.3 };
/** nötige Leistung kW bei Auslegungstemperatur */
export const pumpSize = (p: HeatPlan): number => (houseLoad(p) / 1000 + HOT_WATER_KW * p.persons) * (BLOCK[p.block] ?? 1);
/** ab dieser Außentemperatur wird nicht geheizt */
export const HEAT_LIMIT = 15;
export const needAt = (p: HeatPlan, t: number): number => { const full = pumpSize(p), warm = HOT_WATER_KW * p.persons * (BLOCK[p.block] ?? 1); return t >= HEAT_LIMIT ? warm : warm + ((full - warm) * (HEAT_LIMIT - t)) / (HEAT_LIMIT - p.outside); };
/** Leistung des Geräts, gerade Linie durch die zwei Werte aus dem Datenblatt */
export const pumpAt = (p: HeatPlan, t: number): number | null => (p.pump.cold === null || p.pump.mild === null ? null : Math.max(0, p.pump.cold + ((p.pump.mild - p.pump.cold) * (t + 7)) / 9));
/** Bivalenzpunkt: darunter hilft der Heizstab. null = Werte fehlen */
export function bivalence(p: HeatPlan): { temp: number; rod: number } | null {
  if (pumpAt(p, 0) === null) return null;
  const rod = Math.max(0, needAt(p, p.outside) - pumpAt(p, p.outside)!); if (!rod) return { temp: p.outside, rod: 0 };
  for (let t = p.outside; t <= HEAT_LIMIT; t += 0.1) if (pumpAt(p, t)! >= needAt(p, t)) return { temp: t, rod };
  return { temp: HEAT_LIMIT, rod };
}
/** Schall nachts beim Nachbarn */
export const NIGHT: Record<Zone, { name: string; limit: number }> = { WR: { name: "Reines Wohngebiet", limit: 35 }, WA: { name: "Allgemeines Wohngebiet", limit: 40 }, MI: { name: "Mischgebiet", limit: 45 } };
export const REFLECT: Record<Place, { name: string; db: number }> = { frei: { name: "Frei im Garten", db: 0 }, wand: { name: "Vor einer Wand", db: 3 }, ecke: { name: "In einer Ecke", db: 6 } };
/** Zuschlag für hörbaren Ton; Abstand zum Richtwert, damit weitere Geräte in der Nachbarschaft Platz haben */
export const TONE = 3, MARGIN = 6;
export const soundAt = (lw: number, place: Place, m: number): number => lw + REFLECT[place].db + TONE - 8 - 20 * Math.log10(Math.max(1, m));
export const soundDistance = (lw: number, place: Place, zone: Zone, margin = MARGIN): number => Math.max(1, 10 ** ((lw + REFLECT[place].db + TONE - 8 - (NIGHT[zone].limit - margin)) / 20));

/* ---------- Speicher und Druck ---------- */
export const TANKS = [150, 200, 250, 300, 400, 500, 750, 1000], BUFFERS = [50, 100, 200, 300, 500, 800, 1000], VESSELS = [8, 12, 18, 25, 35, 50, 80, 100, 140, 200, 250, 300];
const next = (list: number[], v: number): number | null => list.find((x) => x >= v - 1e-9) ?? null;
/** 25 l mit 60 °C je Person am Tag, doppelt bevorratet */
export function hotWater(p: HeatPlan): { need: number; size: number | null; coil: number } { const need = (2 * 25 * p.persons * 50) / (p.tank - 10); return { need, size: next(TANKS, need), coil: 0.25 * pumpSize(p) }; }
export function bufferTank(p: HeatPlan): { need: number; size: number | null } { const need = (20 * houseLoad(p)) / 1000; return { need, size: next(BUFFERS, need) }; }
const GROW: [number, number][] = [[10, 0], [30, 0.004], [40, 0.008], [50, 0.012], [60, 0.017], [70, 0.023], [80, 0.029], [90, 0.036]];
const grow = (t: number): number => { for (let i = 1; i < GROW.length; i++) if (t <= GROW[i][0]) { const [a, x] = GROW[i - 1], [b, y] = GROW[i]; return x + ((y - x) * (t - a)) / (b - a); } return 0.036; };
export interface Vessel { volume: number; grow: number; reserve: number; pre: number; end: number; need: number; size: number | null }
/** Ausdehnungsgefäß mit Sicherheitsventil 3 bar; gerechnet wird mit der höchsten Wassertemperatur der Anlage */
export function vessel(p: HeatPlan): Vessel {
  const kw = (f: boolean) => p.rooms.filter((r) => r.floor === f).reduce((s, r) => s + roomLoss(p, r).total, 0) / 1000;
  const volume = 22 * kw(true) + 9 * kw(false) + (p.buffer ? bufferTank(p).size ?? bufferTank(p).need : 0), g = volume * grow(Math.max(p.flow, p.tank + 5)), reserve = Math.max(3, volume * 0.005);
  const pre = p.rise * 0.1 + 0.3, end = 2.5, need = end > pre ? ((g + reserve) * (end + 1)) / (end - pre) : Infinity;
  return { volume, grow: g, reserve, pre, end, need, size: next(VESSELS, need) };
}

/* ---------- Sichern ---------- */
const num = (v: unknown, d: number, a: number, b: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d);
const opt = (v: unknown, a: number, b: number): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : null);
const one = <T>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
const some = <T extends string, K extends string>(v: unknown, list: readonly T[], key: K): Partial<Record<K, T[]>> => { const L = Array.isArray(v) ? list.filter((k) => v.includes(k)) : []; return (L.length ? { [key]: L } : {}) as Partial<Record<K, T[]>>; };
const str = (v: unknown, d: string): string => (typeof v === "string" ? v.slice(0, 80) : d);
/** aus einer Datei oder einem gemeinsamen Raum: nur bekannte Angaben, in vernünftigen Grenzen */
export function parseHeating(v: unknown): HeatPlan | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, any>, n = newPlan(), re = o.renewed ?? {}, pu = o.pump ?? {};
  const rooms: RoomPlan[] = (Array.isArray(o.rooms) ? o.rooms : []).slice(0, 200).flatMap((r: any) => {
    const pts = (Array.isArray(r?.pts) ? r.pts : []).slice(0, 60).filter((q: any) => Number.isFinite(q?.x) && Number.isFinite(q?.y)).map((q: any) => ({ x: q.x, y: q.y })); if (pts.length < 3 || typeof r.id !== "string") return [];
    const x = r.radiator, kind = one(r.kind, Object.keys(ROOM_KINDS) as RoomKind[], "wohnen");
    return [{ id: str(r.id, ""), name: str(r.name, "Raum"), kind, pts, ...(typeof r.from === "string" ? { from: r.from.slice(0, 80) } : {}), height: num(r.height, 2500, 1000, 20_000), outer: [...new Set<number>((Array.isArray(r.outer) ? r.outer : []).filter((i: unknown) => Number.isInteger(i) && (i as number) >= 0 && (i as number) < pts.length))], glass: num(r.glass, 0, 0, 500), above: one(r.above, ["warm", "dach"] as const, "warm"), below: one(r.below, ["warm", "kalt"] as const, "warm"), temp: num(r.temp, ROOM_KINDS[kind].temp, 5, 30), floor: r.floor === true,
      radiator: x && typeof x === "object" && RAD_HEIGHTS.includes(x.height) && x.type in RAD_WATT ? { type: x.type, height: x.height, length: num(x.length, 1000, 200, 6000) } : null, ...some(r.open, Object.keys(ROOM_OPEN) as RoomOpen[], "open"), ...some(r.radOpen, ["type", "height", "length"] as RadOpen[], "radOpen") }];
  });
  return {
    age: one(o.age, AGES.map((a) => a.id), n.age), renewed: { wall: re.wall === true, roof: re.roof === true, base: re.base === true, window: re.window === true }, outside: num(o.outside, n.outside, -30, 5), air: num(o.air, n.air, 0, 5), persons: Math.round(num(o.persons, n.persons, 0, 60)), rooms,
    flow: one(o.flow, FLOWS, n.flow), block: one(o.block, [0, 2, 4, 6], 0), pump: { cold: opt(pu.cold, 0, 500), mild: opt(pu.mild, 0, 500), sound: opt(pu.sound, 20, 110), distance: num(pu.distance, 5, 1, 200), place: one(pu.place, ["frei", "wand", "ecke"] as const, "wand"), zone: one(pu.zone, ["WR", "WA", "MI"] as const, "WA") },
    pipe: one(o.pipe, ["kupfer", "verbund"] as const, "kupfer"), rise: num(o.rise, n.rise, 0, 20), tank: one(o.tank, [45, 50, 55, 60], n.tank), buffer: o.buffer === true, ...some(o.open, Object.keys(HOUSE_OPEN) as HouseOpen[], "open"),
  };
}

/* ---------- Gemeinsam bearbeiten ---------- */
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** eigene und fremde Änderungen zusammenführen; beim selben Feld gilt die eigene */
function join(base: unknown, mine: unknown, theirs: unknown): unknown {
  if (same(mine, base)) return theirs;
  if (same(theirs, base) || same(mine, theirs)) return mine;
  if (obj(base) && obj(mine) && obj(theirs)) return Object.fromEntries([...new Set([...Object.keys(theirs), ...Object.keys(mine)])].map((k) => [k, k === "open" || k === "radOpen" ? joinSet(base[k], mine[k], theirs[k]) : join(base[k], mine[k], theirs[k])]).filter(([, v]) => v !== undefined));
  return mine;
}
function joinSet(base: unknown, mine: unknown, theirs: unknown): string[] | undefined {
  const B = (base ?? []) as string[], M = (mine ?? []) as string[], T = (theirs ?? []) as string[], out = [...new Set([...M, ...T])].filter((k) => (B.includes(k) ? M.includes(k) && T.includes(k) : true));
  return out.length ? out : undefined;
}
export function mergeHeating(base: HeatPlan, mine: HeatPlan, theirs: HeatPlan): HeatPlan {
  const { rooms: B, ...b } = base, { rooms: M, ...m } = mine, { rooms: T, ...t } = theirs, at = (L: RoomPlan[], id: string) => L.find((r) => r.id === id);
  const rooms = [...T, ...M.filter((r) => !at(T, r.id))].flatMap((x) => {
    const o = at(B, x.id), a = at(M, x.id), c = at(T, x.id);
    if (!o) return [(a && c ? join({}, a, c) : a ?? c) as RoomPlan];
    if (!a) return []; // selbst gelöscht
    if (!c) return same(a, o) ? [] : [a]; // von anderen gelöscht, hier aber gerade geändert
    return [join(o, a, c) as RoomPlan];
  });
  return structuredClone({ ...(join(b, m, t) as Omit<HeatPlan, "rooms">), rooms });
}

/** Beispielhaus zum Ausprobieren: acht Räume auf zwei Etagen, Baujahr 1969 bis 1978, neue Fenster */
export function sampleHouse(): HeatPlan {
  const p = newPlan(), box = (w: number, d: number): Point[] => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: d }, { x: 0, y: d }];
  const R = (id: string, name: string, kind: RoomKind, w: number, d: number, outer: number[], glass: number, up: boolean, floor: boolean, radiator: Radiator | null): RoomPlan => ({ id, name, kind, pts: box(w, d), height: 2500, outer, glass, above: up ? "dach" : "warm", below: up ? "warm" : "kalt", temp: ROOM_KINDS[kind].temp, floor, radiator });
  p.renewed.window = true; delete p.open;
  p.rooms = [
    R("b1", "Wohnzimmer", "wohnen", 6000, 4500, [0, 1], 7, false, true, null), R("b2", "Küche", "kueche", 3800, 3200, [2, 3], 2, false, true, null), R("b3", "Arbeitszimmer", "buero", 3200, 3000, [1], 1.6, false, false, { type: 22, height: 600, length: 1000 }), R("b4", "Flur", "flur", 4000, 2200, [3], 1, false, false, { type: 11, height: 600, length: 600 }),
    R("b5", "Schlafzimmer", "schlafen", 4500, 4000, [0, 1], 3, true, false, { type: 22, height: 600, length: 1200 }), R("b6", "Kinderzimmer 1", "schlafen", 4000, 3500, [1, 2], 2, true, false, { type: 22, height: 600, length: 1000 }), R("b7", "Kinderzimmer 2", "schlafen", 4000, 3500, [2, 3], 2, true, false, { type: 33, height: 600, length: 1400 }), R("b8", "Bad", "bad", 3000, 2800, [3], 1, true, false, { type: 22, height: 600, length: 1400 }),
  ];
  return p;
}

export const CALC_SOURCES: Source[] = [
  { text: "Dämmwerte von Wand, Dach, Kellerdecke und Fenstern nach Baujahr (Tabellen 2 und 3)", name: "Bundesanzeiger, Datenaufnahme im Wohngebäudebestand 2020", url: "https://www.bundesanzeiger.de/pub/publication/qzQUGd8A3unSCCbVMcf/content/qzQUGd8A3unSCCbVMcf/BAnz%20AT%2004.12.2020%20B1.pdf" },
  { text: "Rechenweg für die Heizlast je Raum, Zuschlag für Wärmebrücken 0,10, Kellerdecke mit Faktor 0,5", name: "Heat Kings, Heizlast raumweise", url: "https://www.heat-kings.de/blog/heizlast-raumweise-berechnen-din-12831.html" },
  { text: "Luftwechsel 0,5 je Stunde als Vorschlag", name: "Danfoss, Heizlast vereinfacht", url: "https://assets.danfoss.com/documents/latest/98014/AD334352187699de-DE0101.pdf" },
  { text: "Temperatur draußen je Stadt, hier auf ganze Grad gerundet; kein Tabellenwert der Norm", name: "mepbau, Norm-Außentemperatur", url: "https://mepbau.com/loesungen/heizlast/norm-aussentemperatur" },
  { text: "Leistung von Plattenheizkörpern je Meter, Mittel aus Kermi, Buderus und Purmo", name: "Calxia, Heizkörper-Leistung", url: "https://calxia.com/de/haustechnik/heizkoerper-leistung-rechner/" },
  { text: "Warmwasser 0,2 kW je Person, Faktoren für Sperrzeiten", name: "Dimplex, Projektierungshandbuch", url: "https://www.dimplex.eu/sites/g/files/emiian586/files/2024-12/Projektierungshandbuch_20241217_DE_final_1.pdf" },
  { text: "Warmwasserspeicher, Fläche des Wärmetauschers, Pufferspeicher 20 l je kW", name: "IKZ-Haustechnik 14/2022", url: "https://www.ikz.de/fileadmin/Kundenbereich/Medien/IKZ-Haustechnik/IKZ_22_14/Auslegung_Teil_3.pdf" },
  { text: "Geschwindigkeit und Druckverlust im Rohr", name: "HaustechnikDialog, Rohrnetzberechnung", url: "https://www.haustechnikdialog.de/SHKwissen/1407/Rohrnetzberechnung" },
  { text: "Ausdehnung des Wassers, Inhalt der Anlage je kW, Vordruck", name: "HaustechnikDialog, Ausdehnungsvolumen", url: "https://www.haustechnikdialog.de/SHKwissen/1143/Berechnung-des-Ausdehnungsvolumens" },
  { text: "Schall: Zuschläge, 6 dB unter dem Richtwert, Abstandstabelle", name: "LAI-Leitfaden stationäre Geräte", url: "https://umwelt.bremen.de/sixcms/media.php/13/Leitfaden-LAI-Stationaere.pdf" },
  { text: "Hydraulischer Abgleich nach Verfahren B mit Heizlast je Raum", name: "mepbau, Gebäudemodernisierungsgesetz", url: "https://mepbau.com/wissen/geg-2026-aenderungen" },
];
