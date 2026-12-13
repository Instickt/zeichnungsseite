/**
 * Kühllast-Abschätzung – Datenmodell.
 *
 * Alle Zahlenfelder sind `null`, solange nichts eingegeben wurde. So lässt sich
 * „nicht angegeben“ sauber von „0“ unterscheiden (z. B. 0 Geräte).
 */

export type Orientation = "N" | "NO" | "O" | "SO" | "S" | "SW" | "W" | "NW";
export type WindowOrientation = Orientation | "H";

export const ORIENTATIONS: { id: Orientation; label: string; azimuth: number }[] = [
  // Azimut von Süden aus gemessen, Westen positiv (Grad)
  { id: "N", label: "Nord", azimuth: 180 },
  { id: "NO", label: "Nordost", azimuth: -135 },
  { id: "O", label: "Ost", azimuth: -90 },
  { id: "SO", label: "Südost", azimuth: -45 },
  { id: "S", label: "Süd", azimuth: 0 },
  { id: "SW", label: "Südwest", azimuth: 45 },
  { id: "W", label: "West", azimuth: 90 },
  { id: "NW", label: "Nordwest", azimuth: 135 },
];

export const WINDOW_ORIENTATION_LABEL: Record<WindowOrientation, string> = {
  N: "Nord", NO: "Nordost", O: "Ost", SO: "Südost", S: "Süd", SW: "Südwest", W: "West", NW: "Nordwest", H: "Dachfenster (waagerecht)",
};

export interface WindowGroup {
  id: string;
  orientation: WindowOrientation;
  count: number | null;
  /** Breite und Höhe eines Fensters in m (Rohbau-/Fenstermaß inkl. Rahmen) */
  width: number | null;
  height: number | null;
}

export type ComponentKind = "aussenwand" | "dach" | "decke" | "boden" | "innenwand";
export const COMPONENT_LABEL: Record<ComponentKind, string> = {
  aussenwand: "Außenwand",
  dach: "Dach",
  decke: "Decke zu Raum darüber",
  boden: "Boden zu Raum darunter",
  innenwand: "Innenwand zu Nachbarraum",
};

export interface Component {
  id: string;
  kind: ComponentKind;
  /** nur für Außenwand: Himmelsrichtung (nur zur Dokumentation) */
  orientation: Orientation | "";
  area: number | null;
  /** U-Wert in W/(m²·K) */
  u: number | null;
  /**
   * Nur für Bauteile zu Nachbarräumen: Temperatur des Nachbarraums in °C.
   * Bei Außenwand und Dach wird die Außentemperatur verwendet.
   */
  adjacentTemp: number | null;
  /** beheizt / unbeheizt (Dokumentation) */
  adjacentState: "" | "beheizt" | "unbeheizt" | "gekuehlt";
}

/** Verglasung: g-Werte nach Quelle (siehe calc.ts, QUELLEN). */
export type Glazing = "" | "2fach" | "3fach" | "eigen";

/** Art des Sonnenschutzes – Abminderungsfaktoren F_C nach DIN 4108-2 (siehe calc.ts). */
export type ShadingType =
  | ""
  | "aussen-lamellen"
  | "aussen-jalousie-gering"
  | "aussen-jalousie"
  | "aussen-rolllaeden"
  | "markise-ventiliert"
  | "markise"
  | "vordach"
  | "innen-weiss"
  | "innen-hell"
  | "innen-dunkel";

export interface CoolingInput {
  format: "zeichnungsseite-kuehllast";
  version: 1;
  /* ---- Pflichtangaben ---- */
  area: number | null;
  height: number | null;
  /** Himmelsrichtungen der Außenwände */
  exterior: Orientation[];
  /** Dach liegt direkt über dem Raum (Außenfläche) */
  roofExterior: boolean;
  /** true = Raum hat ausdrücklich keine Fenster */
  noWindows: boolean;
  windows: WindowGroup[];
  shading: "" | "ja" | "nein";
  persons: number | null;

  /* ---- optional ---- */
  volume: number | null;
  roomName: string;
  usage: string;
  location: string;
  /** geografische Breite in Grad Nord */
  latitude: number | null;
  glazing: Glazing;
  /** eigener g-Wert (bei glazing = "eigen") */
  gValue: number | null;
  /** U-Wert der Fenster in W/(m²·K) */
  uWindow: number | null;
  shadingType: ShadingType;
  components: Component[];
  /** Aufenthaltsdauer der Personen (Text, z. B. „8–17 Uhr“) */
  presence: string;
  devicesW: number | null;
  lightingW: number | null;
  otherW: number | null;
  /** Außenluft, die ungekühlt in den Raum gelangt, m³/h */
  outdoorAir: number | null;
  /** alternativ: Luftwechsel in 1/h (bezogen auf das Raumvolumen) */
  airChange: number | null;
  /** Fenstertüren, Lüftungsart usw. als Text */
  ventilationNote: string;
  /** gewünschte Raumtemperatur °C */
  tInside: number | null;
  /** gewünschte relative Luftfeuchte % (nur Dokumentation) */
  rhInside: number | null;
  /** Außentemperatur für die Auslegung °C */
  tOutside: number | null;
  usageTimes: string;
  /** vom Fachbetrieb gewählter Zuschlag in % (kein Vorgabewert) */
  safetyPercent: number | null;
  notes: string;
}

let counter = 0;
export function newId(prefix: string): string {
  counter++;
  return `${prefix}${Date.now().toString(36)}${counter}`;
}

export function makeWindow(orientation: WindowOrientation = "S"): WindowGroup {
  return { id: newId("f"), orientation, count: null, width: null, height: null };
}

export function makeComponent(kind: ComponentKind = "aussenwand"): Component {
  return { id: newId("b"), kind, orientation: "", area: null, u: null, adjacentTemp: null, adjacentState: "" };
}

export function emptyInput(): CoolingInput {
  return {
    format: "zeichnungsseite-kuehllast",
    version: 1,
    area: null,
    height: null,
    exterior: [],
    roofExterior: false,
    noWindows: false,
    windows: [makeWindow()],
    shading: "",
    persons: null,
    volume: null,
    roomName: "",
    usage: "",
    location: "",
    latitude: null,
    glazing: "",
    gValue: null,
    uWindow: null,
    shadingType: "",
    components: [],
    presence: "",
    devicesW: null,
    lightingW: null,
    otherW: null,
    outdoorAir: null,
    airChange: null,
    ventilationNote: "",
    tInside: null,
    rhInside: null,
    tOutside: null,
    usageTimes: "",
    safetyPercent: null,
    notes: "",
  };
}
