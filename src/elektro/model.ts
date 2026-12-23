/** Elektro: Bauteile, Räume und Mindestausstattung. Maße in mm, y nach oben, Höhe über fertigem Fußboden. */
import type { Point } from "../viewport";
import { polygonArea } from "../plan/polygon";
import type { Curve, Phases, Verlegeart } from "./calc";

export type Kind =
  | "steckdose" | "steckdose2" | "steckdose3" | "cee16" | "cee32"
  | "schalter" | "serien" | "wechsel" | "kreuz" | "taster" | "bewegung"
  | "leuchte" | "wandleuchte" | "langfeld" | "hallenstrahler"
  | "herd" | "geraet" | "motor" | "wallbox" | "klima" | "lueftung" | "waermepumpe" | "pv" | "speicher"
  | "lan" | "wlan" | "rauchmelder" | "verteiler";
export type Role = "steckdose" | "licht" | "fest" | "schalter" | "daten" | "melder" | "verteiler";
/** Ausgangswerte beim Setzen: Höhe (DIN 18015-3: Steckdose 30 cm, Schalter 105 cm) und Leistung, alles änderbar */
export const KIND: Record<Kind, { name: string; role: Role; z: number; watt?: number; phases?: Phases; sockets?: number }> = {
  steckdose: { name: "Steckdose", role: "steckdose", z: 300, sockets: 1 },
  steckdose2: { name: "Steckdose 2-fach", role: "steckdose", z: 300, sockets: 2 },
  steckdose3: { name: "Steckdose 3-fach", role: "steckdose", z: 300, sockets: 3 },
  cee16: { name: "CEE-Steckdose 16 A", role: "fest", z: 1200, phases: 3 },
  cee32: { name: "CEE-Steckdose 32 A", role: "fest", z: 1200, phases: 3 },
  schalter: { name: "Ausschalter", role: "schalter", z: 1050 },
  serien: { name: "Serienschalter", role: "schalter", z: 1050 },
  wechsel: { name: "Wechselschalter", role: "schalter", z: 1050 },
  kreuz: { name: "Kreuzschalter", role: "schalter", z: 1050 },
  taster: { name: "Taster", role: "schalter", z: 1050 },
  bewegung: { name: "Bewegungsmelder", role: "schalter", z: 2200 },
  leuchte: { name: "Leuchte", role: "licht", z: 2500, watt: 40 },
  wandleuchte: { name: "Wandleuchte", role: "licht", z: 1900, watt: 20 },
  langfeld: { name: "Langfeldleuchte", role: "licht", z: 2500, watt: 50 },
  hallenstrahler: { name: "Hallenstrahler", role: "licht", z: 6000, watt: 140 },
  herd: { name: "Herd", role: "fest", z: 300, watt: 11000, phases: 3 },
  geraet: { name: "Gerät", role: "fest", z: 300, watt: 2200, phases: 1 },
  motor: { name: "Maschine", role: "fest", z: 1200, watt: 11000, phases: 3 },
  wallbox: { name: "Wallbox", role: "fest", z: 1200, watt: 11000, phases: 3 },
  klima: { name: "Klimagerät", role: "fest", z: 600, watt: 2500, phases: 1 },
  lueftung: { name: "Lüftungsgerät", role: "fest", z: 3000, watt: 5500, phases: 3 },
  waermepumpe: { name: "Wärmepumpe", role: "fest", z: 600, watt: 5000, phases: 3 },
  pv: { name: "PV-Wechselrichter", role: "fest", z: 1500, watt: 10000, phases: 3 },
  speicher: { name: "Batteriespeicher", role: "fest", z: 600, watt: 5000, phases: 3 },
  lan: { name: "Netzwerkdose 2-fach", role: "daten", z: 300 },
  wlan: { name: "WLAN-Zugangspunkt", role: "daten", z: 2500 },
  rauchmelder: { name: "Rauchmelder", role: "melder", z: 2500 },
  verteiler: { name: "Verteiler", role: "verteiler", z: 1400 },
};

/** Bauteil, so wie es im Plan gespeichert ist (Element „edev“). Höhe in mm über Fußboden, Leistung in W; fehlt = Vorgabe aus KIND */
export interface ElDevice {
  id: string; type: "edev"; level?: string; kind: Kind; at: Point;
  /** Richtung in den Raum (Grad); fehlt = Decke oder frei */
  dir?: number;
  name?: string; watt?: number; phases?: Phases; cos?: number; z?: number; curve?: Curve;
  /** Nummer des Stromkreises; fehlt = noch nicht zugeteilt */
  circuit?: number;
}
export interface Dev extends Omit<ElDevice, "type" | "level"> {
  /** Raum, in dem es hängt; "" = außerhalb */
  room: string;
  /** aus einem anderen Bereich übernommen */
  from?: "klima" | "heizung" | "lueftung";
  /** Leistung noch nicht eingetragen: gerechnet wird mit der vollen Sicherung */
  open?: boolean;
}
/** speist ein: zählt nicht als Verbraucher, das Kabel wird trotzdem gerechnet */
export const isSource = (k: Kind): boolean => k === "pv" || k === "speicher";
export const watt = (d: Dev): number => d.watt ?? (d.open ? 0 : KIND[d.kind].watt ?? 0);
export const height = (d: Pick<Dev, "z" | "kind">): number => d.z ?? KIND[d.kind].z;
export const devName = (d: Pick<Dev, "name" | "kind">): string => d.name || KIND[d.kind].name;

export type RoomType = "wohnen" | "kueche" | "schlafen" | "arbeiten" | "bad" | "wc" | "flur" | "hausarbeit" | "hobby" | "halle" | "sonstiges";
export const ROOM_TYPE: Record<RoomType, string> = { wohnen: "Wohnen, Essen", kueche: "Küche", schlafen: "Schlafen, Kind", arbeiten: "Büro, Arbeiten", bad: "Bad", wc: "WC", flur: "Flur, Treppe", hausarbeit: "Hauswirtschaft, Technik", hobby: "Hobby, Keller", halle: "Halle, Werkstatt, Lager", sonstiges: "Anderer Raum" };
export interface Room { id: string; name: string; type: RoomType; /** Umriss innen an der Wand, gegen den Uhrzeigersinn */ pts: Point[]; /** Art noch nicht bestätigt */ guess?: boolean; own?: boolean }
export interface WallDef { a: Point; b: Point; t: number }
/** Öffnung: `at` Mitte in der Wand, `u` entlang der Wand; Türen: `latch` = Griffseite */
export interface OpeningDef { kind: "door" | "window"; at: Point; u: Point; t: number; w: number; h: number; sill: number; latch?: Point }
export interface Tray { id: string; name: string; pts: Point[]; w: number | null; h: number | null }
/** Zuleitung und Rechenwerte des Blatts. Alles Vorgaben, vom Planer änderbar. */
export interface Basis {
  /** Wohnung oder Betrieb: bestimmt Mindestausstattung, Verteilergröße und ob Kabel in oder auf der Wand liegen */
  use: "wohnung" | "betrieb";
  verlegeart: Verlegeart; grouped: number; temp: number;
  /** Schleifenimpedanz bis zum Verteiler in Ω */
  zv: number;
  feederLength: number; feederSection: number; feederFuse: number;
  /** Gleichzeitigkeit 0..1 */
  g: number;
  /** Volllaststunden im Jahr und Strompreis in €/kWh; fehlt = nicht eingetragen */
  hours?: number; price?: number;
  /** Raumhöhe in mm; null = aus den Wänden, sonst Vorgabe */
  ceiling: number | null;
}
export const BASIS: Record<Basis["use"], Basis> = {
  wohnung: { use: "wohnung", verlegeart: "C", grouped: 3, temp: 25, zv: 0.3, feederLength: 8, feederSection: 16, feederFuse: 63, g: 0.4, ceiling: null },
  betrieb: { use: "betrieb", verlegeart: "E", grouped: 6, temp: 30, zv: 0.3, feederLength: 12, feederSection: 25, feederFuse: 80, g: 0.5, ceiling: null },
};
/** eigene Angaben zu einem Stromkreis; fehlt = Vorgabe des Blatts */
export interface CircuitSet { name?: string; verlegeart?: Verlegeart; grouped?: number; temp?: number; curve?: Curve; fuse?: number; section?: number; /** Erdkabel für draußen; fehlt = NYM-J */ cable?: "NYY-J" }
/** Angaben zu einem Gerät, das aus Klima, Heizung oder Lüftung kommt */
export interface LinkSet { watt?: number; phases?: Phases; circuit?: number; off?: boolean }
export interface StoredRoom { id: string; name: string; type: RoomType; /** Punkt im Raum: damit wird der Raum zwischen den Wänden wiedergefunden */ at: Point; /** von Hand gezeichnet */ pts?: Point[] }
export interface Electro { basis: Basis; rooms: StoredRoom[]; circuits: Record<string, CircuitSet>; links: Record<string, LinkSet> }
export const newElectro = (use: Basis["use"] = "wohnung"): Electro => ({ basis: { ...BASIS[use] }, rooms: [], circuits: {}, links: {} });

export interface Site {
  name: string; ceiling: number; routeZ: number; grid: number; basis: Basis;
  rooms: Room[]; walls: WallDef[]; openings: OpeningDef[]; trays: Tray[]; devs: Dev[];
  circuits: Record<string, CircuitSet>;
}
export const isHome = (s: Pick<Site, "basis">): boolean => s.basis.use === "wohnung";

export type Level = 1 | 2 | 3;
export const LEVEL_NAME: Record<Level, string> = { 1: "Mindestens (DIN 18015-2)", 2: "Standard", 3: "Komfort" };
/**
 * Ausstattung je Raum: [Leuchten, Steckdosen allgemein, Steckdosen für TV und IT, Datendosen] für Stufe 1, 2 und 3.
 * Quelle: ELEKTRO+ Raumplaner (DIN 18015-2 und RAL-RG 678); Stufe 1 gegengeprüft mit Hager Tipp 21.
 */
const OUTFIT: Partial<Record<RoomType, { over?: number; small: number[][]; big?: number[][] }>> = {
  wohnen: { over: 20, small: [[1, 4, 3, 1], [2, 8, 4, 1], [3, 10, 8, 1]], big: [[2, 5, 5, 2], [3, 11, 8, 1], [4, 13, 12, 2]] },
  schlafen: { over: 16, small: [[1, 6, 2, 1], [2, 8, 3, 1], [3, 10, 4, 1]], big: [[2, 8, 2, 1], [3, 11, 6, 2], [4, 13, 8, 2]] },
  kueche: { small: [[2, 3, 2, 1], [3, 3, 3, 1], [3, 5, 3, 1]] },
  arbeiten: { small: [[1, 4, 4, 2], [3, 8, 6, 2], [4, 12, 8, 2]] },
  bad: { small: [[2, 2, 0, 1], [3, 4, 0, 1], [3, 5, 3, 1]] },
  wc: { small: [[1, 1, 0, 0], [1, 2, 0, 0], [2, 2, 0, 0]] },
  hobby: { small: [[1, 3, 0, 1], [2, 6, 2, 1], [2, 8, 2, 1]] },
  hausarbeit: { small: [[1, 2, 0, 0], [2, 6, 0, 0], [3, 8, 0, 0]] },
};
export interface Need { light: number; sockets: number; media: number; lan: number }
export const area = (r: Pick<Room, "pts">): number => Math.abs(polygonArea(r.pts)) / 1e6;
export interface Box { x: number; y: number; w: number; h: number }
export function boxOf(P: Point[]): Box { const xs = P.map((p) => p.x), ys = P.map((p) => p.y), x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }; }
/** nicht aufgeführte Räume: mindestens je eine Leuchte, Schaltstelle und Steckdose */
export function need(r: Room, level: Level): Need {
  const o = OUTFIT[r.type], t = o && o.big && area(r) > o.over! ? o.big : o?.small;
  const [light, sockets, media, lan] = t?.[level - 1] ?? [1, 1, 0, 0];
  return { light, sockets, media, lan };
}
/** Mindestzahl Stromkreise für Licht und Steckdosen nach Wohnfläche (DIN 18015-2) */
export const minCircuits = (m2: number): number => (m2 <= 50 ? 3 : m2 <= 75 ? 4 : m2 <= 100 ? 5 : m2 <= 125 ? 6 : 7);

/** Installationszonen in cm (DIN 18015-3): waagerecht unten, Mitte, oben (ab Decke), senkrecht neben Ecken, Türen und Fenstern */
export const ZONES = { low: [15, 45], mid: [100, 130], top: [15, 45], side: [10, 30] } as const;
