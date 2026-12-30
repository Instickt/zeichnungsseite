/**
 * Gebäudeplanung – Datenmodell.
 *
 * Maße in Millimetern, y nach oben (wie im Leitungsplan), z = Höhe. Fußboden im Erdgeschoss = 0.
 * Räume werden nicht gezeichnet, sondern aus den Wänden erkannt; gespeichert ist nur, was der Nutzer dazu festlegt
 * (Name, Nutzung, Oberflächen) zusammen mit einem Punkt im Raum.
 */
import type { Point } from "../viewport";
import { WALL_TYPES } from "./wallTypes";

export const HOUSE_FORMAT = "bkbcadx-gebaeude";
export const HOUSE_VERSION = 1;

export interface Meta { name: string; address: string; client: string; author: string; date: string; note: string }

/** Geschoss; `storeys` steht von unten nach oben */
export interface Storey {
  id: string; name: string;
  /** Geschosshöhe: Fußboden bis Fußboden darüber */
  h: number;
  /** Dicke der Decke bzw. Bodenplatte unter diesem Geschoss */
  slab: number;
}

/** Wand: Achse von a nach b. `l` und `r` = Oberfläche links und rechts der Zeichenrichtung, fehlt = Vorgabe von Raum oder Haus */
export interface Wall { id: string; storey: string; a: Point; b: Point; t: number; type: string; /** eigene Höhe (Brüstung, Gartenmauer); fehlt = Geschosshöhe */ h?: number; l?: string; r?: string; /** gehört mit den anderen Wänden dieser Kennung zu einer runden Wand */ arc?: string }

export type OpeningKind = "tuer" | "fenster" | "durchgang" | "tor";
export interface Opening {
  id: string; wall: string; kind: OpeningKind; style: string;
  /** Mitte der Öffnung, gemessen von a entlang der Achse */
  s: number; w: number; h: number; sill: number;
  /** Bit 1 = Anschlag auf der anderen Seite, Bit 2 = öffnet zur anderen Seite */
  flip: number;
  color?: string;
  /** Rollladen oder Raffstore außen */
  shade?: boolean;
}

export type RoomUse = "wohnen" | "kueche" | "essen" | "schlafen" | "kind" | "bad" | "wc" | "flur" | "buero" | "technik" | "abstell" | "garage" | "keller" | "terrasse" | "halle" | "sonstiges";
export const ROOM_USE: Record<RoomUse, string> = {
  wohnen: "Wohnen", kueche: "Küche", essen: "Essen", schlafen: "Schlafen", kind: "Kind", bad: "Bad", wc: "WC", flur: "Flur", buero: "Büro",
  technik: "Technik", abstell: "Abstellraum", garage: "Garage", keller: "Keller", terrasse: "Terrasse, Balkon", halle: "Halle, Werkstatt", sonstiges: "Raum",
};
export interface RoomInfo { id: string; storey: string; at: Point; name?: string; use?: RoomUse; floor?: string; wall?: string; ceil?: string; /** Sockelleiste */ skirt?: boolean; persons?: number; devicesW?: number }

/** Einrichtung, Gerät, Treppe, Pflanze, Person … aus dem Katalog; Ursprung = Mitte der Unterkante, Vorderseite zeigt nach −y */
export interface Item {
  id: string; storey: string; def: string; x: number; y: number;
  /** Drehung in Grad, gegen den Uhrzeigersinn */
  rot: number;
  /** Unterkante über dem Fußboden */
  z: number;
  w: number; d: number; h: number;
  c?: string[]; label?: string;
  /** Kennung des zugehörigen Geräts im Leitungsplan, wenn es dort entstanden ist */
  planId?: string;
  /** Oberfläche bei Teppichen und Bildern */
  mat?: string;
  /** Person: läuft im Haus umher */
  walks?: boolean;
}

export type ZoneType = "flaeche" | "koerper" | "pool" | "beet" | "zaun" | "hecke" | "gelaender" | "grundstueck";
export const ZONE: Record<ZoneType, { name: string; line: boolean; z: number; h: number; mat: string }> = {
  flaeche: { name: "Fläche", line: false, z: 0, h: 60, mat: "pflaster:grau" },
  koerper: { name: "Eigener Körper", line: false, z: 0, h: 1000, mat: "putz:weiss" },
  pool: { name: "Pool", line: false, z: 0, h: 1500, mat: "mosaik:blau" },
  beet: { name: "Beet", line: false, z: 0, h: 200, mat: "erde:braun" },
  zaun: { name: "Zaun", line: true, z: 0, h: 1200, mat: "zaun:anthrazit" },
  hecke: { name: "Hecke", line: true, z: 0, h: 1600, mat: "hecke:gruen" },
  gelaender: { name: "Geländer", line: true, z: 0, h: 1000, mat: "zaun:edelstahl" },
  grundstueck: { name: "Grundstück", line: false, z: 0, h: 1, mat: "rasen:gruen" },
};
/** gezeichnete Fläche, eigener Körper oder Linie (Zaun, Hecke, Geländer) */
export interface Zone { id: string; storey: string; type: ZoneType; pts: Point[]; z: number; h: number; mat: string; name?: string; /** Grundstück: Kanten an einer öffentlichen Straße (Nummer der Kante) und deren Breite in mm */ roads?: number[]; roadW?: number }

export type RoofKind = "sattel" | "walm" | "krueppel" | "zelt" | "pult" | "mansarde" | "flach";
export const ROOF: Record<RoofKind, { name: string; pitch: number }> = {
  sattel: { name: "Satteldach", pitch: 38 }, walm: { name: "Walmdach", pitch: 30 }, krueppel: { name: "Krüppelwalmdach", pitch: 42 }, zelt: { name: "Zeltdach", pitch: 25 },
  pult: { name: "Pultdach", pitch: 12 }, mansarde: { name: "Mansarddach", pitch: 65 }, flach: { name: "Flachdach", pitch: 0 },
};
/** Bauteil auf einer Dachfläche: `u` entlang der Traufe, `v` die Schräge hinauf (Mitte des Bauteils) */
export interface RoofPart { id: string; kind: "fenster" | "gaube" | "pv"; face: number; u: number; v: number; w: number; h: number; /** Photovoltaik: Spalten und Reihen */ nx?: number; ny?: number }
export interface Roof {
  id: string; storey: string; kind: RoofKind;
  /** Mitte, Länge in Firstrichtung (w), Tiefe (d) – Außenkante der Wände – und Drehung */
  x: number; y: number; w: number; d: number; rot: number;
  pitch: number;
  /** Höhe über dem Fußboden, in der die Dachhaut die Außenkante der Wand trifft (Kniestock) */
  knee: number;
  /** Überstand an Traufe und Giebel */
  eave: number; verge: number;
  t: number; mat: string; parts: RoofPart[];
}

export interface Dim { id: string; storey: string; a: Point; b: Point; off: number }
export interface Label { id: string; storey: string; at: Point; text: string }
/** Grundriss als Bild zum Abpausen */
export interface Underlay { id: string; storey: string; asset: string; x: number; y: number; /** mm je Bildpunkt */ k: number; w: number; h: number; op: number }
/** eigenes Bauteil aus dem 3D-CAD: Dreiecke, je Ecke drei Zahlen in mm */
export interface Part { id: string; name: string; w: number; d: number; h: number; tri: string; /** Farben: ab dem wievielten Dreieck welche */ cols?: [number, string][] }

/** Leitung aus dem Leitungsplan (nur Kopie zum Ansehen und Prüfen) */
export interface PlanLine { id: string; name: string; color: string; round: boolean; w: number; h: number; pts: [number, number, number][]; sort: "rohr" | "kanal" | "kabel"; /** liegt in diesem Kabelkanal */ tray?: string }

/** Lage für Bauordnung, Schnee, Wind und Boden */
export type SiteUse = "wohnen" | "misch" | "kern" | "gewerbe";
export type SnowZone = "1" | "1a" | "2" | "2a" | "3";
export const HEAT_KEYS = ["wp-luft", "wp-sole", "gas", "pellets", "fern", "strom"] as const; export type Heat = (typeof HEAT_KEYS)[number];
export interface Site { /** Kürzel des Bundeslands, "" = Musterbauordnung */ land: string; use: SiteUse; snow: SnowZone; /** Schneelast am Boden in kN/m², 0 = Mindestwert der Zone */ sk: number; /** Windzone 1–4 */ wind: number; /** zulässiger Bodendruck in kN/m² */ soil: number; /** Wohnungen je Geschoss, 0 = noch offen */ flats: number; /** Heizung für den Energie-Überblick */ heat: Heat }
/** Gelände am Hang: Neigung in Prozent und Richtung, in die es abfällt (Grad, 0 = im Plan nach rechts, gegen den Uhrzeigersinn) */
export interface Slope { pct: number; dir: number }
/** gemessener Höhenpunkt; z = Höhe über dem Fußboden vom Erdgeschoss */
export interface Spot { id: string; x: number; y: number; z: number }
/** Arbeitsgang einer Fertigung. Steht er an einer Maschine im Plan, zählt deren Platz für die Wege. */
export interface Step { id: string; item?: string; name: string; /** Bearbeitung je Teil in Sekunden */ cycle: number; /** gleiche Plätze nebeneinander */ n: number; /** Personen über alle Plätze */ men: number; /** Verfügbarkeit in % */ avail: number; /** Gutteile in % */ good: number; /** Rüsten je Los in Minuten */ setup: number; /** Teile, die davor warten dürfen */ buffer: number }
export interface Flow { product: string; /** Gutteile je Arbeitstag */ demand: number; shifts: number; hours: number; /** Pausen je Schicht in Minuten */ brk: number; /** Teile je Los */ lot: number; /** Transport zwischen den Plätzen in m/s */ speed: number; /** Teile je Fahrt */ load: number; steps: Step[] }
export const SITE: Site = { land: "", use: "wohnen", snow: "2", sk: 0, wind: 2, soil: 200, flats: 0, heat: "wp-luft" };
export const FLOW: Omit<Flow, "steps"> = { product: "", demand: 400, shifts: 1, hours: 8, brk: 45, lot: 100, speed: 1, load: 1 };

export interface House {
  format: typeof HOUSE_FORMAT; version: number; id: string;
  meta: Meta;
  storeys: Storey[]; ground: string;
  walls: Wall[]; openings: Opening[]; rooms: RoomInfo[]; items: Item[]; zones: Zone[]; roofs: Roof[]; dims: Dim[]; labels: Label[]; underlays: Underlay[]; parts: Part[]; lines: PlanLine[]; /** letzter Abgleich mit dem Leitungsplan (Zeitpunkt), damit ein älterer Stand auffällt */ link?: number;
  /** Grad im Uhrzeigersinn: Richtung, in die im Plan Norden zeigt (0 = oben) */
  north: number;
  /** geografische Breite für Sonnenstand und Kühllast */
  lat: number;
  /** Gelände unter dem Fußboden vom Erdgeschoss */
  terrain: number;
  ext: string; int: string; floor: string; ceil: string; lawn: string;
  site: Site; slope: Slope; spots: Spot[]; flow: Flow;
}

export const MAX_STOREYS = 150;
let n = 0;
export const newId = (p: string): string => `${p}${Date.now().toString(36)}${(n = (n + 1) % 46656).toString(36)}${Math.random().toString(36).slice(2, 5)}`;
export const today = (): string => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export function emptyHouse(): House {
  const eg: Storey = { id: newId("g"), name: "Erdgeschoss", h: 2800, slab: 250 };
  return {
    format: HOUSE_FORMAT, version: HOUSE_VERSION, id: newId("h"), meta: { name: "", address: "", client: "", author: "", date: today(), note: "" },
    storeys: [eg], ground: eg.id, walls: [], openings: [], rooms: [], items: [], zones: [], roofs: [], dims: [], labels: [], underlays: [], parts: [], lines: [],
    north: 0, lat: 51, terrain: 150, ext: "putz:weiss", int: "farbe:weiss", floor: "dielen:eiche", ceil: "farbe:weiss", lawn: "rasen:gruen",
    site: { ...SITE }, slope: { pct: 0, dir: 0 }, spots: [], flow: { ...FLOW, steps: [] },
  };
}

/* ---------- Geschosse ---------- */
/** Höhe des Fußbodens über dem Fußboden im Erdgeschoss */
export function elevation(h: House, id: string): number {
  const g = Math.max(0, h.storeys.findIndex((s) => s.id === h.ground)), i = h.storeys.findIndex((s) => s.id === id);
  let z = 0;
  if (i > g) for (let k = g; k < i; k++) z += h.storeys[k].h;
  else for (let k = i; k >= 0 && k < g; k++) z -= h.storeys[k].h;
  return z;
}
export const storeyOf = (h: House, id: string): Storey => h.storeys.find((s) => s.id === id) ?? h.storeys[0];
export const above = (h: House, id: string): Storey | null => h.storeys[h.storeys.findIndex((s) => s.id === id) + 1] ?? null;
export const below = (h: House, id: string): Storey | null => h.storeys[h.storeys.findIndex((s) => s.id === id) - 1] ?? null;
/** lichte Raumhöhe: bis unter die Decke, ohne Geschoss darüber die ganze Höhe */
export const clearHeight = (h: House, id: string): number => storeyOf(h, id).h - (above(h, id)?.slab ?? 0);
export const isTop = (h: House, id: string): boolean => h.storeys.at(-1)?.id === id;
export const wallLen = (w: Wall): number => Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);

/* ---------- Datei ---------- */
export class HouseFileError extends Error {}
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max = 200): string => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v: unknown, d: number, lo = -1e7, hi = 1e7): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const pt = (v: unknown): Point | null => (isObj(v) && typeof v.x === "number" && typeof v.y === "number" && Number.isFinite(v.x) && Number.isFinite(v.y) ? { x: num(v.x, 0), y: num(v.y, 0) } : null);
const MAT = /^[a-z0-9-]{1,40}:(#[0-9a-fA-F]{6}|[a-z0-9-]{1,40})$/, COLOR = /^#[0-9a-fA-F]{6}$/, ID = /^[\w:|.-]{1,80}$/;
const mat = (v: unknown, d: string): string => (typeof v === "string" && MAT.test(v) ? v : d);
const optMat = (k: string, v: unknown): Obj => (typeof v === "string" && MAT.test(v) ? { [k]: v } : {});
const list = (v: unknown, max = 20000): Obj[] => { const seen = new Set<unknown>(); return (Array.isArray(v) ? v.slice(0, max) : []).filter((x): x is Obj => isObj(x) && typeof x.id === "string" && ID.test(x.id) && !seen.has(x.id) && !!seen.add(x.id)); };

/** Gespeicherten Stand prüfen: Unbekanntes und Beschädigtes fällt weg, damit fremde Dateien nichts kaputt machen */
export function readHouse(raw: unknown): House {
  if (!isObj(raw) || raw.format !== HOUSE_FORMAT) throw new HouseFileError("Die Datei ist kein Gebäude aus der Gebäudeplanung.");
  if (num(raw.version, 1) > HOUSE_VERSION) throw new HouseFileError("Die Datei stammt aus einer neueren Version. Bitte die Seite neu laden.");
  const h = emptyHouse(), m = isObj(raw.meta) ? raw.meta : {};
  if (typeof raw.id === "string" && ID.test(raw.id)) h.id = raw.id;
  h.meta = { name: str(m.name), address: str(m.address), client: str(m.client), author: str(m.author), date: str(m.date, 20) || h.meta.date, note: str(m.note, 2000) };
  const st = list(raw.storeys, MAX_STOREYS).map((s, i): Storey => ({ id: s.id as string, name: str(s.name, 60) || `Geschoss ${i + 1}`, h: num(s.h, 2800, 500, 30000), slab: num(s.slab, 250, 0, 2000) }));
  if (st.length) h.storeys = st;
  h.ground = h.storeys.some((s) => s.id === raw.ground) ? (raw.ground as string) : h.storeys[0].id;
  const ids = new Set(h.storeys.map((s) => s.id)), at = (o: Obj) => (ids.has(o.storey as string) ? (o.storey as string) : null);
  const on = <T>(v: unknown, f: (o: Obj, storey: string) => T | null): T[] => list(v).flatMap((o) => { const s = at(o), x = s ? f(o, s) : null; return x ? [x] : []; });
  h.walls = on<Wall>(raw.walls, (o, storey) => {
    const a = pt(o.a), b = pt(o.b);
    return a && b && Math.hypot(a.x - b.x, a.y - b.y) > 1 ? { id: o.id as string, storey, a, b, t: num(o.t, 115, 1, 2000), type: typeof o.type === "string" && o.type in WALL_TYPES ? o.type : "ks115", ...(typeof o.h === "number" ? { h: num(o.h, 2500, 10, 30000) } : {}), ...optMat("l", o.l), ...optMat("r", o.r), ...(typeof o.arc === "string" && ID.test(o.arc) ? { arc: o.arc } : {}) } : null;
  });
  const walls = new Map(h.walls.map((w) => [w.id, w]));
  h.openings = list(raw.openings).flatMap((o): Opening[] => {
    const w = walls.get(o.wall as string);
    if (!w) return [];
    const kind = (["tuer", "fenster", "durchgang", "tor"] as const).find((k) => k === o.kind) ?? "fenster";
    return [{ id: o.id as string, wall: w.id, kind, style: str(o.style, 40).replace(/[^a-z0-9-]/g, ""), s: num(o.s, wallLen(w) / 2), w: num(o.w, 1000, 100, 20000), h: num(o.h, 1200, 100, 20000), sill: num(o.sill, 0, 0, 20000), flip: num(o.flip, 0, 0, 3) | 0, ...(typeof o.color === "string" && COLOR.test(o.color) ? { color: o.color } : {}), ...(o.shade === true ? { shade: true } : {}) }];
  });
  h.rooms = on<RoomInfo>(raw.rooms, (o, storey) => {
    const p = pt(o.at);
    return p && { id: o.id as string, storey, at: p, ...(str(o.name) ? { name: str(o.name, 80) } : {}), ...(typeof o.use === "string" && o.use in ROOM_USE ? { use: o.use as RoomUse } : {}), ...optMat("floor", o.floor), ...optMat("wall", o.wall), ...optMat("ceil", o.ceil), ...(o.skirt === false ? { skirt: false } : {}), ...(typeof o.persons === "number" ? { persons: num(o.persons, 0, 0, 10000) } : {}), ...(typeof o.devicesW === "number" ? { devicesW: num(o.devicesW, 0, 0, 1e6) } : {}) };
  });
  h.items = on<Item>(raw.items, (o, storey) => ({
    id: o.id as string, storey, def: str(o.def, 80).replace(/[^\w:.-]/g, ""), x: num(o.x, 0), y: num(o.y, 0), rot: num(o.rot, 0), z: num(o.z, 0, -20000, 50000), w: num(o.w, 500, 1, 50000), d: num(o.d, 500, 1, 50000), h: num(o.h, 500, 1, 50000),
    ...(Array.isArray(o.c) ? { c: o.c.slice(0, 4).map((c) => (typeof c === "string" && COLOR.test(c) ? c : "")) } : {}), ...(str(o.label) ? { label: str(o.label, 100) } : {}), ...(typeof o.planId === "string" && ID.test(o.planId) ? { planId: o.planId } : {}), ...(o.walks === true ? { walks: true } : {}), ...optMat("mat", o.mat),
  }));
  h.zones = on<Zone>(raw.zones, (o, storey) => {
    const type = (typeof o.type === "string" && o.type in ZONE ? o.type : "flaeche") as ZoneType, pts = (Array.isArray(o.pts) ? o.pts.slice(0, 500) : []).map(pt).filter((p): p is Point => !!p), z = ZONE[type];
    return pts.length >= (z.line ? 2 : 3) ? { id: o.id as string, storey, type, pts, z: num(o.z, 0, -20000, 50000), h: num(o.h, z.h, 1, 50000), mat: mat(o.mat, z.mat), ...(str(o.name) ? { name: str(o.name, 80) } : {}), ...(type === "grundstueck" && Array.isArray(o.roads) ? { roads: o.roads.filter((q): q is number => Number.isInteger(q) && q >= 0 && q < pts.length) } : {}), ...(type === "grundstueck" && typeof o.roadW === "number" ? { roadW: num(o.roadW, 6000, 1000, 100000) } : {}) } : null;
  });
  h.roofs = on<Roof>(raw.roofs, (o, storey) => ({
    id: o.id as string, storey, kind: (typeof o.kind === "string" && o.kind in ROOF ? o.kind : "sattel") as RoofKind, x: num(o.x, 0), y: num(o.y, 0), w: num(o.w, 8000, 200, 200000), d: num(o.d, 8000, 200, 200000), rot: num(o.rot, 0), pitch: num(o.pitch, 35, 0, 80), knee: num(o.knee, 2800, -5000, 50000),
    eave: num(o.eave, 500, 0, 5000), verge: num(o.verge, 300, 0, 5000), t: num(o.t, 300, 20, 2000), mat: mat(o.mat, "dachziegel:rot"),
    parts: list(o.parts, 200).map((p): RoofPart => ({ id: p.id as string, kind: p.kind === "gaube" ? "gaube" : p.kind === "pv" ? "pv" : "fenster", face: num(p.face, 0, 0, 7) | 0, u: num(p.u, 0), v: num(p.v, 0), w: num(p.w, 780, 100, 50000), h: num(p.h, 1180, 100, 50000), ...(p.kind === "pv" ? { nx: Math.round(num(p.nx, 4, 1, 60)), ny: Math.round(num(p.ny, 2, 1, 30)) } : {}) })),
  }));
  h.dims = on<Dim>(raw.dims, (o, storey) => { const a = pt(o.a), b = pt(o.b); return a && b && { id: o.id as string, storey, a, b, off: num(o.off, 500) }; });
  h.labels = on<Label>(raw.labels, (o, storey) => { const p = pt(o.at); return p && { id: o.id as string, storey, at: p, text: str(o.text, 500) }; });
  h.underlays = on<Underlay>(raw.underlays, (o, storey) => (typeof o.asset === "string" && ID.test(o.asset) ? { id: o.id as string, storey, asset: o.asset, x: num(o.x, 0), y: num(o.y, 0), k: num(o.k, 10, 1e-4, 1e5), w: num(o.w, 100, 1, 50000), h: num(o.h, 100, 1, 50000), op: num(o.op, 0.5, 0.05, 1) } : null));
  h.parts = list(raw.parts, 500).flatMap((o): Part[] => (typeof o.tri === "string" && o.tri.length < 12e6 && /^[A-Za-z0-9+/=]+$/.test(o.tri) ? [{ id: o.id as string, name: str(o.name, 80) || "Eigenes Bauteil", w: num(o.w, 100, 0.1, 1e5), d: num(o.d, 100, 0.1, 1e5), h: num(o.h, 100, 0.1, 1e5), tri: o.tri, ...(Array.isArray(o.cols) ? { cols: (o.cols as unknown[]).slice(0, 2000).flatMap((c): [number, string][] => (Array.isArray(c) && Number.isFinite(c[0]) && /^#[0-9a-f]{6}$/i.test(String(c[1])) ? [[c[0] as number, c[1] as string]] : [])) } : {}) }] : []));
  h.lines = list(raw.lines, 5000).flatMap((o): PlanLine[] => {
    const pts = (Array.isArray(o.pts) ? o.pts.slice(0, 2000) : []).filter((p): p is [number, number, number] => Array.isArray(p) && p.length === 3 && p.every((x) => typeof x === "number" && Number.isFinite(x)));
    return pts.length < 2 ? [] : [{ id: o.id as string, name: str(o.name, 100), color: typeof o.color === "string" && COLOR.test(o.color) ? o.color : "#888888", round: o.round === true, w: num(o.w, 20, 1, 5000), h: num(o.h, 20, 1, 5000), pts, sort: o.sort === "kanal" ? "kanal" : o.sort === "kabel" ? "kabel" : "rohr", ...(typeof o.tray === "string" ? { tray: o.tray.slice(0, 80) } : {}) }];
  });
  if (typeof raw.link === "number" && Number.isFinite(raw.link)) h.link = raw.link;
  h.north = ((num(raw.north, 0) % 360) + 360) % 360; h.lat = num(raw.lat, 51, -85, 85); h.terrain = num(raw.terrain, 150, -5000, 5000);
  const si = isObj(raw.site) ? raw.site : {}, sl = isObj(raw.slope) ? raw.slope : {}, fl = isObj(raw.flow) ? raw.flow : {}, int = (v: unknown, d: number, lo: number, hi: number) => Math.round(num(v, d, lo, hi));
  h.site = { land: /^[A-Z]{2}$/.test(str(si.land)) ? str(si.land) : "", use: (["wohnen", "misch", "kern", "gewerbe"] as const).find((k) => k === si.use) ?? "wohnen", snow: (["1", "1a", "2", "2a", "3"] as const).find((k) => k === si.snow) ?? "2", sk: num(si.sk, 0, 0, 20), wind: int(si.wind, 2, 1, 4), soil: num(si.soil, 200, 20, 5000), flats: int(si.flats, 0, 0, 200), heat: HEAT_KEYS.find((k) => k === si.heat) ?? "wp-luft" };
  h.slope = { pct: num(sl.pct, 0, 0, 100), dir: ((num(sl.dir, 0) % 360) + 360) % 360 };
  h.spots = list(raw.spots, 400).map((o) => ({ id: o.id as string, x: num(o.x, 0), y: num(o.y, 0), z: num(o.z, 0, -200000, 200000) }));
  h.flow = {
    product: str(fl.product, 80), demand: num(fl.demand, FLOW.demand, 0, 1e7), shifts: int(fl.shifts, 1, 1, 3), hours: num(fl.hours, 8, 0.5, 24), brk: num(fl.brk, 45, 0, 600), lot: int(fl.lot, 100, 1, 1e6), speed: num(fl.speed, 1, 0.05, 20), load: int(fl.load, 1, 1, 1e5),
    steps: list(fl.steps, 200).map((o): Step => ({ id: o.id as string, ...(typeof o.item === "string" && ID.test(o.item) ? { item: o.item } : {}), name: str(o.name, 80), cycle: num(o.cycle, 60, 0.1, 1e6), n: int(o.n, 1, 1, 200), men: num(o.men, 1, 0, 500), avail: num(o.avail, 90, 1, 100), good: num(o.good, 99, 1, 100), setup: num(o.setup, 0, 0, 1e5), buffer: int(o.buffer, 0, 0, 1e6) })),
  };
  for (const k of ["ext", "int", "floor", "ceil", "lawn"] as const) h[k] = mat(raw[k], h[k]);
  return h;
}

export interface HouseFile { house: House; assets: Record<string, string> }
/** Ist schon etwas gezeichnet, eingesetzt oder unterlegt? */
export const hasWork = (h: House): boolean => LISTS.some((k) => h[k].length > 0);
/** Bilder, die das Gebäude benutzt */
export const imageRefs = (h: House): Set<string> => new Set(h.underlays.map((u) => u.asset));
export function serialize(f: HouseFile): string {
  const used = imageRefs(f.house);
  return JSON.stringify({ ...f.house, assets: Object.fromEntries(Object.entries(f.assets).filter(([k]) => used.has(k))) });
}
export function parse(text: string): HouseFile {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new HouseFileError("Die Datei ist beschädigt oder kein Gebäude."); }
  const house = readHouse(raw), a = (raw as Obj).assets, assets: Record<string, string> = {};
  if (isObj(a)) for (const [k, v] of Object.entries(a)) if (typeof v === "string" && /^data:image\/(png|jpeg|webp|gif);base64,/.test(v)) assets[k] = v;
  return { house, assets };
}
export function fileName(h: House, ext: string): string {
  const t = (h.meta.name || "Gebaeude").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/Ä/g, "Ae").replace(/Ö/g, "Oe").replace(/Ü/g, "Ue").replace(/ß/g, "ss").replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "Gebaeude";
  return `${t}.${ext}`;
}
/** Bauteil mit dieser Kennung samt seiner Liste */
export const LISTS = ["walls", "openings", "items", "zones", "roofs", "dims", "labels", "underlays"] as const;
export type ListName = (typeof LISTS)[number];
export type Element = Wall | Opening | Item | Zone | Roof | Dim | Label | Underlay;
export function findElement(h: House, id: string): { list: ListName; el: Element } | null {
  for (const list of LISTS) { const el = (h[list] as Element[]).find((e) => e.id === id); if (el) return { list, el }; }
  return null;
}
export function removeElements(h: House, ids: Set<string>): void {
  for (const l of LISTS) (h[l] as Element[]) = (h[l] as Element[]).filter((e) => !ids.has(e.id)) as never;
  const w = new Set(h.walls.map((x) => x.id));
  h.openings = h.openings.filter((o) => w.has(o.wall));
}
