/**
 * Datenmodell der Leitungs- und Fotoplanung.
 *
 * Grundsätze (wie im Zeichnungsteil):
 * - Nichts wird erfunden: fehlende Maße, Höhen oder Mengen bleiben `null` und gelten als „offen“.
 * - Koordinaten in Millimetern, sobald ein Maßstab festgelegt ist. Ohne Maßstab sind es
 *   Bildpunkte des Hintergrunds; Längen gelten dann als unbekannt.
 * - Hintergründe (Pläne, Fotos) liegen getrennt in `assets`, damit Rückgängig/Wiederholen
 *   nicht jedes Mal das ganze Bild kopiert. Das Original bleibt immer unverändert erhalten.
 */
import type { Point } from "../viewport";
import type { Survey } from "../aufmass/survey";
import type { KlimaProtocol } from "../klima/protocol";
import type { CustomerPage } from "./customerPage";
import type { HeatPlan } from "../heizung/calc";
import type { ElDevice, Electro } from "../elektro/model";

export const PLAN_FORMAT = "zeichnungsseite-planung";
export const PLAN_VERSION = 1;

export type PlanUnit = "mm" | "cm" | "m";
export const PLAN_UNIT_MM: Record<PlanUnit, number> = { mm: 1, cm: 10, m: 1000 };

export interface PlanMeta {
  /** Projektname */
  name: string;
  /** Objekt / Baustelle */
  object: string;
  /** Datum JJJJ-MM-TT */
  date: string;
  /** Planstand, z. B. „A“ oder „Index 2“ */
  revision: string;
  author: string;
  note: string;
}

export interface Background {
  assetId: string;
  /** Dateiname des Originals */
  name: string;
  source: "image" | "pdf";
  widthPx: number;
  heightPx: number;
  /** nur PDF: Seitennummer und PDF-Punkte je Bildpunkt (für „Planmaßstab 1:x“) */
  pdfPage?: number;
  pdfPtPerPx?: number;
  locked: boolean;
  /** Lage der linken oberen Ecke (Welt), Standard 0/0 */
  x?: number;
  y?: number;
  /** 0..1 */
  opacity: number;
  /** Fotos: unverändertes Original, wenn gedreht/entzerrt wurde */
  originalAssetId?: string;
  originalWidthPx?: number;
  originalHeightPx?: number;
  /** durchgeführte Schritte in Klartext, z. B. „gedreht um 90°“, „entzerrt über Fläche 2,4 × 1,2 m“ */
  photoSteps?: string[];
  /** Perspektive entzerrt: Referenzfläche (mm) oder null = ohne Maße, nur ungefähr */
  plane?: { widthMm: number; heightMm: number } | null;
  /** Abbildung Original-Bildpunkte → aktuelle Bildpunkte (3×3, zeilenweise) */
  fromOriginal?: number[];
}

export interface Calibration {
  /** Millimeter je Bildpunkt des Hintergrunds */
  mmPerPx: number;
  method: "known-length" | "pdf-scale" | "blank" | "rectified" | "image-size";
  /** Klartext, z. B. „Strecke 12,5 m angegeben“ */
  note: string;
}

export interface MeasureLine extends OnLevel {
  id: string;
  type: "measure";
  a: Point;
  b: Point;
}

/** Strömungsrichtung bezogen auf die Zeichenrichtung (Anfang -> Ende). */
export type Flow = "none" | "forward" | "backward";

/**
 * Höhenangaben. Aus einer Draufsicht nicht ablesbar, deshalb separat einzutragen.
 * null = offen (wird nie geschätzt).
 */
export interface Heights {
  /** Höhe am Anfang über Fußboden (mm), Bezug: Rohrachse bzw. Kanalunterkante – siehe `reference` */
  start: number | null;
  end: number | null;
  /** zusätzliche senkrechte Strecke (Steig-/Fallstrecke) in mm, die in der Draufsicht nicht sichtbar ist */
  vertical: number | null;
  /** Bezug der Höhenangabe, Freitext, z. B. „Achse“, „UK Kanal“ */
  reference: string;
}

export const emptyHeights = (): Heights => ({ start: null, end: null, vertical: null, reference: "" });

export type PipeKind = "kaelte-saug" | "kaelte-fluessig" | "kondensat" | "elektro" | "heizung-vl" | "heizung-rl" | "fussboden" | "kaltwasser-vl" | "kaltwasser-rl" | "trinkwasser" | "abwasser" | "sonstige";

/** Gemeinsame Angaben aller Bauteile, die auf einer Ebene (Einbauhöhe) liegen. */
export interface OnLevel {
  /** Ebene (Einbauhöhe); fehlt = unterste Ebene */
  level?: string;
}

/**
 * Leitung setzt eine Leitung einer anderen Ebene fort: Ihr Anfang schließt senkrecht an
 * das Ende (`atStart` = false) bzw. den Anfang (`atStart` = true) der Leitung `id` an.
 */
export interface Join { id: string; atStart: boolean; /** nur beim Rechnen übers ganze Haus: festes senkrechtes Stück (mm) */ dz?: number }

/**
 * Eigene Leitung neben einer anderen: Ihr Ende (`atStart` = Anfang) liegt auf der Leitung `id` und läuft ab dort daneben weiter,
 * zu deren Anfang (`toStart`) oder Ende, bis zum Gerät. Kein Abzweig. Weg und Länge rechnet trunk.ts.
 */
export interface Along { id: string; atStart: boolean; toStart: boolean }

/** Gemeinsame Angaben von Rohren und Kanälen für Ebenen und Begleitleitungen. */
/** Ende geht in einem anderen Geschoss weiter (Leitung auf dem Blatt `page`); `dz` = Höhenunterschied dorthin in mm */
export interface FloorEnd { page: string; id: string; atStart: boolean; dz: number }

export interface LineExtras extends OnLevel {
  floors?: { start?: FloorEnd; end?: FloorEnd };
  join?: Join | null;
  along?: Along | null;
  /** Begleitleitungen derselben Bahn teilen sich eine Bündel-Kennung */
  bundle?: string;
  /** Spur im Bündel (nur Darstellung): 0 = Mitte, ±1, ±2 … nebeneinander */
  lane?: number;
  /** Name des Systems (Kreis, Strang), z. B. „Kälte 1“; fehlt = fortlaufend benannt */
  system?: string;
  /** Kreuzungen: Diese Leitung läuft über den genannten Leitungen (vom Nutzer festgelegt) */
  over?: string[];
  /** Rohr wird gebogen: Richtungswechsel brauchen kein Formteil */
  bent?: boolean;
  /**
   * Gerades Stück im Raum, schräg oder senkrecht (Kamera-Aufmaß): läuft gleichmäßig von heights.start nach heights.end.
   * Die Länge ist die wirkliche schräge Länge, nicht Draufsicht plus Höhenunterschied.
   */
  slope?: boolean;
}

export interface Pipe extends LineExtras {
  id: string;
  type: "pipe";
  points: Point[];
  kind: PipeKind;
  /** eigene Beschriftung; leer = automatisch aus Typ und Maß */
  label: string;
  color: string;
  /** Außendurchmesser in mm; null = offen */
  diameter: number | null;
  /** Dimension als Text, z. B. „Cu 12×1“ oder „DN 20“ (optional) */
  dimension: string;
  material: string;
  insulation: string;
  flow: Flow;
  heights: Heights;
  /** Gerät, an dem die Leitung beginnt */
  deviceId?: string | null;
  /** Gerät, an dem die Leitung endet */
  endDeviceId?: string | null;
  /** Saug- und Flüssigkeitsleitung sind zusammen ein fertiges Doppelrohr: in der Stückliste eine Position */
  twin?: boolean;
}

export type Medium = "zuluft" | "abluft" | "aussenluft" | "fortluft" | "umluft" | "sonstige" | "kabel";

export interface Duct extends LineExtras {
  id: string;
  type: "duct";
  points: Point[];
  medium: Medium;
  label: string;
  color: string;
  shape: "rect" | "round";
  /** Rechteckkanal: Breite (in der Draufsicht sichtbar) und Höhe in mm; null = offen */
  width: number | null;
  height: number | null;
  /** Rundrohr: Durchmesser in mm */
  diameter: number | null;
  /** Bezieht sich das Maß auf innen (lichte Weite) oder außen? */
  basis: "inner" | "outer";
  material: string;
  insulation: string;
  flow: Flow;
  heights: Heights;
  /** Gerät, an dem der Kanal beginnt bzw. endet */
  deviceId?: string | null;
  endDeviceId?: string | null;
}

export type FittingKind = "bogen" | "abzweig" | "t-stueck" | "kreuz" | "hosenstueck" | "reduzierung" | "erweiterung" | "uebergang" | "gerade" | "verbinder" | "endkappe";

/** Formteil eines Luftkanals oder Rohrs als Symbol. Maße als Text, weil sie je Formteil verschieden sind. */
export interface Fitting extends OnLevel {
  id: string;
  type: "fitting";
  at: Point;
  /** Drehung des Symbols in Grad */
  rotation: number;
  kind: FittingKind;
  medium: Medium;
  color: string;
  /** z. B. „90°“ beim Bogen; leer = offen */
  angle: string;
  /** Maße, z. B. „400×300 auf 300×200“; leer = offen */
  dimension: string;
  label: string;
  /** Abzweig: Richtung in Zeichenrichtung */
  side?: "links" | "rechts";
  /** Formteil einer Rohrleitung (statt eines Luftkanals): Leitungstyp */
  pipeKind?: PipeKind;
}

export type DeviceKind = "aussengeraet" | "wandgeraet" | "kassette" | "truhengeraet" | "aussengeraet-gross" | "einweg-kassette" | "deckengeraet" | "kanalgeraet" | "standgeraet" | "verteiler" | "lueftungsgeraet" | "kondensatpumpe" | HeatDevice | "sonstiges";
/** Geräte rund um die Wärmepumpe */
export type HeatDevice = "waermepumpe" | "wp-innen" | "pufferspeicher" | "warmwasserspeicher" | "heizkreisverteiler" | "ausdehnungsgefaess" | "heizkoerper";

/** Gerät als Symbol. Größe nur, wenn der Nutzer sie einträgt; sonst Symbol in fester Bildschirmgröße. */
export type DeviceMount = "boden" | "wand";

export interface Device extends OnLevel {
  id: string;
  type: "device";
  at: Point;
  /** Drehung in Grad */
  rotation: number;
  kind: DeviceKind;
  /** Bezeichnung im Plan, z. B. „IG 1“ */
  label: string;
  /** Hersteller/Typ als Freitext, optional */
  model: string;
  /** Außenmaße in der Draufsicht in mm; null = offen */
  width: number | null;
  depth: number | null;
  /** Montagehöhe in mm über Fußboden; null = offen */
  mountHeight: number | null;
  /** Bezug der Montagehöhe, z. B. „UK Gerät“ */
  mountReference: string;
  color: string;
  note: string;
  /** Aufstellung auf Boden- oder Wandkonsole; fehlt = nicht angegeben */
  mount?: DeviceMount | null;
  /** gewählte Ausführung aus der Artikelliste des Lieferanten; nur in der Kundenansicht */
  mountItem?: { no: string; name: string };
  /** gewähltes Modell aus der Artikelliste des Lieferanten; nur in der Kundenansicht */
  item?: { no: string; name: string };
  /** Außengerät: so viele Innengeräte sollen dran (Multi-Split); fehlt = nicht angegeben */
  units?: number;
  /** Schall nachts beim Nachbarn (nur Außengerät, freiwillig) */
  sound?: SoundPlan;
  /** eigenes Teil aus dem 3D-CAD oder eine Baugruppe */
  part?: DevicePart;
  /** Grenzen aus dem Datenblatt für den Leitungscheck (nur Außengerät, freiwillig) */
  lines?: LinePlan;
}

/** eigenes 3D-Teil: Netz in `assets`, dazu Höhe (mm) und Umriss von oben (−0,5 … 0,5 je Breite und Tiefe) */
export interface DevicePart { id: string; asset: string; name: string; h: number; hull: [number, number][] }

/** Angaben für den Leitungscheck, Längen in m, Kältemittel in g je m; null = noch nicht eingetragen */
export interface LinePlan { maxEach: number | null; maxTotal: number | null; maxRise: number | null; preLength: number | null; perMeter: number | null; /** selbst gemessen, geht vor dem Plan */ rise: number | null; /** senkrechte Stücke, die der Plan nicht kennt */ extra: number | null }

/** Angaben für die Schall-Abschätzung; null = noch nicht eingetragen */
export interface SoundPlan { lw: number | null; distance: number | null; place: "frei" | "wand" | "ecke" | null; tone: "leise" | "hoerbar" | "deutlich" | null; zone: "WR" | "WA" | "MI" | null }

/** Hinweis mit Pfeil: Pfeilspitze zeigt auf `tip`, Text steht bei `at`. */
export interface Note extends OnLevel {
  id: string;
  type: "note";
  tip: Point;
  at: Point;
  text: string;
  color: string;
}

/** Grundform eines Gebäudeelements: Rechteck (4 Ecken), rund (Mitte + Punkt am Rand) oder Kontur (Punkte). */
export type BuildingShape = "rect" | "round" | "contour";

/** Dachschräge: Höhe an der Wand und Raumhöhe oben (mm über dem Boden der Ebene), Neigung in Grad; `side` = lange Kante, hinter der der Raum liegt */
export interface Roof { knee: number; angle: number; top: number; side: 1 | -1 }

/** Wand (Grundfläche in der Draufsicht, senkrecht hochgezogen). */
export interface Wall extends OnLevel {
  id: string;
  type: "wall";
  shape: BuildingShape;
  /** rect: 4 Ecken · round: [Mitte, Punkt am Rand] · contour: Umriss */
  points: Point[];
  /** Höhe der Wand in mm (vom Nutzer); null = offen */
  height: number | null;
  /** mit „Haus aufzeichnen“ entstanden: Der Plan hat damit auch mit einer Ebene eine 3D-Ansicht */
  sketched?: true;
  /** Dachschräge, die von dieser Wand in den Raum ansteigt */
  roof?: Roof;
  /** automatisch zum Kamera-Aufmaß erzeugt: Länge und Höhe sind nur Anschauung, kein Maß; dazu die Mitte der Durchbrüche (mm) */
  auto?: { holes: { x: number; y: number; z: number }[]; /** Wand eines aufgenommenen Raums: Richtung nach außen, Länge aus der Kamera (mm) */ room?: { x: number; y: number; len: number; /** Länge eingetippt, nicht aus der Kamera */ typed?: boolean } };
}

/** Tür oder Fenster in einer Wand. Liegt auf einer Außenkante der Wand und geht ganz durch. */
export interface Opening extends OnLevel {
  id: string;
  type: "opening";
  kind: "door" | "window";
  wallId: string;
  /** Mitte der Öffnung auf der Wandkante */
  at: Point;
  /** Richtung der Wandkante in Grad */
  angle: number;
  /** Breite und Höhe in mm; null = offen (Fenster) */
  width: number | null;
  height: number | null;
  /** Fenster: Brüstungshöhe in mm; null = offen */
  sill: number | null;
  /** Tür: Bit 1 = Anschlag auf der anderen Seite, Bit 2 = öffnet zur anderen Seite */
  flip: number;
}

/** Decke als Fläche auf einer Decken-Ebene (liegt oben drauf). */
export interface Ceiling extends OnLevel {
  id: string;
  type: "ceiling";
  shape: BuildingShape;
  points: Point[];
  /** Dicke in mm; null = offen */
  thickness: number | null;
}

export type BuildingElement = Wall | Opening | Ceiling;

export type PlanElement = MeasureLine | Pipe | Duct | Fitting | Device | Note | Wall | Opening | Ceiling | ElDevice;

/** Ebenen nach Art der Bauteile. */
export type LayerId = "kanaele" | "rohre" | "kondensat" | "geraete" | "elektro" | "hinweise" | "messen" | "gebaeude";
export interface LayerState { visible: boolean; locked: boolean }
export const LAYER_IDS: LayerId[] = ["gebaeude", "kanaele", "rohre", "kondensat", "elektro", "geraete", "hinweise", "messen"];
export const LAYER_LABEL: Record<LayerId, string> = {
  kanaele: "Luftkanäle und Formteile",
  rohre: "Rohrleitungen",
  kondensat: "Kondensatleitungen",
  geraete: "Geräte",
  elektro: "Elektro (Bauteile und Kabel)",
  hinweise: "Hinweise",
  messen: "Messstrecken",
  gebaeude: "Gebäude (Wände, Türen, Fenster, Decken)",
};
export function defaultLayers(): Record<LayerId, LayerState> {
  return Object.fromEntries(LAYER_IDS.map((l) => [l, { visible: true, locked: false }])) as Record<LayerId, LayerState>;
}
export function layerOf(e: PlanElement): LayerId {
  switch (e.type) {
    case "duct": case "fitting": return "kanaele";
    case "pipe": return e.kind === "kondensat" ? "kondensat" : "rohre";
    case "device": return "geraete";
    case "edev": return "elektro";
    case "note": return "hinweise";
    case "wall": case "opening": case "ceiling": return "gebaeude";
    default: return "messen";
  }
}

export type PageKind = "plan" | "photo";

export interface PlanPage {
  id: string;
  kind: PageKind;
  name: string;
  background: Background | null;
  /** null = Maßstab nicht festgelegt */
  calibration: Calibration | null;
  elements: PlanElement[];
  /** Sichtbarkeit und Sperre je Ebene; Hintergrund zusätzlich über `backgroundVisible` */
  layers: Record<LayerId, LayerState>;
  backgroundVisible: boolean;
  /** Blatt aus „Maß nehmen mit Kamera“ (echte Maße; ein Grundriss kommt auf ein eigenes Blatt) */
  camera?: boolean;
  /** das Aufmaß dazu: damit lassen sich Maße anpassen und mit der Kamera weitermessen */
  survey?: Survey;
  /** Standort: hier fängt man vor Ort mit der Kamera an (mm im Plan) */
  stand?: Point & { /** Fußboden des Stockwerks (mm), nur wenn es mehrere gibt */ z?: number };
  /** Ebenen (Einbauhöhen); fehlt = nur eine Ebene auf Bodenhöhe */
  levels?: PlanLevel[];
  /** aktuell bearbeitete Ebene */
  activeLevel?: string;
  /** Zuschlag je Seite für Durchbrüche in mm (vom Nutzer); fehlt = Größe des Durchbruchs offen */
  passGap?: number | null;
  /** Bohrplan: eingetragener Bohrer je Wanddurchbruch (Wand|Leitung → mm) */
  drillBits?: Record<string, number>;
  /** Geschoss aus der Gebäudeplanung: Wände, Türen, Fenster und Decke gehören dorthin (houseLink.ts) */
  house?: PageHouse;
  /** Bereich Elektro: Räume, Stromkreise und Rechenwerte dieses Blatts (freiwillig) */
  electro?: Electro;
}

/** `at` = letzter Abgleich (Zeitpunkt), daran fällt ein älterer Stand auf; `z` = Fußboden über dem Erdgeschoss (mm) */
export interface PageHouse { id: string; name: string; storey: string; z: number; rev: string; at: number }

/**
 * Ebene = Einbauhöhe (kein Stockwerk). Die unterste Ebene nutzt den Grundriss des Blatts;
 * jede weitere Ebene kann einen eigenen Grundriss mit eigenem Maßstab bekommen.
 */
export interface PlanLevel {
  id: string;
  name: string;
  /** Höhe über Fußboden in mm */
  height: number;
  color: string;
  /** eigener Grundriss dieser Ebene (nicht für die unterste Ebene) */
  background?: Background | null;
  /** Millimeter je Bildpunkt des eigenen Grundrisses; null = noch nicht festgelegt */
  mmPerPx?: number | null;
  /** Decken-Ebene (Gebäudeelemente): liegt oben drauf, im Ebenen-Stapel grün */
  ceiling?: boolean;
  /** Vorgabe für die Dicke neuer Decken auf dieser Ebene (mm) */
  ceilingThickness?: number | null;
}

/** Von Hand ergänzte Position der Stückliste (z. B. Befestigungsmaterial). */
export interface BomManualItem {
  id: string;
  text: string;
  spec: string;
  /** null = Menge offen */
  qty: number | null;
  unit: string;
  note: string;
}

/** Änderung an einer automatisch ermittelten Position (Schlüssel = Gruppe). */
export interface BomOverride {
  /** von Hand gesetzte Menge; null/undefined = automatische Menge */
  qty?: number | null;
  note?: string;
  /** Position nicht in die Stückliste übernehmen */
  excluded?: boolean;
}

export interface Bom {
  manual: BomManualItem[];
  overrides: Record<string, BomOverride>;
}

/** Ein Arbeitsschritt der Montage. Alle Angaben vom Nutzer; leer = offen. */
export interface AssemblyStep {
  id: string;
  title: string;
  /** betroffene Bauteile / Bereich, Freitext */
  scope: string;
  /** JJJJ-MM-TT oder leer */
  start: string;
  end: string;
  /** Anzahl Monteure; null = offen */
  crew: number | null;
  /** Namen oder Firma, Freitext */
  staff: string;
  note: string;
  done: boolean;
}

export interface Assembly {
  steps: AssemblyStep[];
  /** allgemeine Hinweise (Zufahrt, Hebebühne, Ansprechpartner …) */
  notes: string;
}

/** Abgeschlossener (eingefrorener) Planstand. Pläne/Fotos werden über die assetId geteilt. */
export interface PlanRevision {
  id: string;
  /** Bezeichnung des Stands, z. B. „A“ */
  revision: string;
  /** Datum des Stands (aus den Projektdaten) */
  date: string;
  /** Änderungsvermerk */
  note: string;
  /** Zeitpunkt des Abschließens (ISO) */
  savedAt: string;
  meta: PlanMeta;
  unit: PlanUnit;
  pages: PlanPage[];
  bom: Bom;
}

export interface PlanOrder { choice: Record<string, string>; amount: Record<string, number>; extra: { no: string; n: number }[] }

export interface PlanProject {
  format: typeof PLAN_FORMAT;
  version: number;
  meta: PlanMeta;
  unit: PlanUnit;
  pages: PlanPage[];
  activePageId: string;
  bom: Bom;
  /** frühere, abgeschlossene Planstände (ältester zuerst) */
  revisions: PlanRevision[];
  /** Montageplanung (freiwillig) */
  assembly: Assembly;
  /** Montage- und Inbetriebnahmeprotokolle Klima (freiwillig) */
  protocols?: KlimaProtocol[];
  /** Kennung des Plans in der Betriebs-App. Name und Anschrift des Kunden stehen nie im Plan, nur im Konto. */
  appPlan?: string;
  /** Kennung der letzten Füllung vom Shop-Warenkorb aus diesem Plan. Daran fällt ein älterer Stand auf (shop/cartGuard.ts). */
  cartFill?: string;
  /** Kundenübersicht: offene Punkte, Auswahl und Link (freiwillig) */
  customer?: CustomerPage;
  /** Bestellliste bei einem Lieferanten: gewählte Artikel, eigene Mengen und was dazukommt (freiwillig) */
  order?: PlanOrder;
  /** Bereich Heizung: Haus, Räume und Auslegung (freiwillig) */
  heating?: HeatPlan;
}

let counter = 0;
export function newId(prefix: string): string {
  counter = (counter + 1) % 1_000_000;
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function makePage(kind: PageKind, name: string): PlanPage {
  return { id: newId("p"), kind, name, background: null, calibration: kind === "plan" ? { mmPerPx: 1, method: "blank", note: "leeres Blatt, gezeichnet in Millimetern" } : null, elements: [], layers: defaultLayers(), backgroundVisible: true };
}

export function emptyPlanProject(): PlanProject {
  const page = makePage("plan", "Hallenplan 1");
  return {
    format: PLAN_FORMAT,
    version: PLAN_VERSION,
    meta: { name: "", object: "", date: todayIso(), revision: "A", author: "", note: "" },
    unit: "m",
    pages: [page],
    activePageId: page.id,
    bom: { manual: [], overrides: {} },
    revisions: [],
    assembly: { steps: [], notes: "" },
  };
}

/** Ist der Maßstab der Seite verlässlich festgelegt? */
export function hasScale(page: PlanPage): boolean {
  return page.calibration !== null;
}
