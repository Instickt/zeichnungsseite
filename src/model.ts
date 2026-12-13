/**
 * Datenmodell eines Zeichnungsprojekts.
 *
 * Grundsätze:
 * - Alle Längen in Millimetern, y-Achse nach oben.
 * - Die ursprüngliche Skizze (`sketch`) wird nie verändert, nur ergänzt oder gelöscht.
 * - Jede Geometrie trägt ihre Herkunft (`origin`):
 *     "user"       = vom Nutzer mit einem Werkzeug gezeichnet
 *     "suggestion" = automatisch aus der Skizze erkannt, noch NICHT übernommen
 * - Jedes Maß trägt einen Status:
 *     "estimated"  = aus der Zeichnung abgelesen/geschätzt, nicht bestätigt
 *     "confirmed"  = vom Nutzer als exakter Wert eingegeben oder bestätigt
 */
import type { Point } from "./viewport";

export const PROJECT_FORMAT = "zeichnungsseite-projekt";
export const PROJECT_VERSION = 1;

export type Origin = "user" | "suggestion";
export type ValueStatus = "estimated" | "confirmed";

export interface SketchStroke {
  id: string;
  kind: "stroke";
  points: Point[];
  /** Wurde die Erkennung für diesen Strich schon ausgeführt? */
  recognized?: boolean;
}

/** Zusatzinfos für automatisch erkannte Vorschläge. */
interface SuggestionInfo {
  /** Hinweis auf Unsicherheiten der Erkennung */
  note?: string;
  /** Skizzenstriche, aus denen der Vorschlag entstand */
  sourceIds?: string[];
}

export interface Contour extends SuggestionInfo {
  id: string;
  kind: "contour";
  origin: Origin;
  /** Eckpunkte; bei geschlossener Kontur ist der letzte NICHT gleich dem ersten. */
  points: Point[];
  closed: boolean;
  /** Status je Kante i (von Punkt i zu Punkt i+1). */
  edgeStatus: ValueStatus[];
  /** Eckenbearbeitung je Eckpunkt i (nur geschlossene Kontur); fehlt/null = scharfe Ecke. */
  corners?: (Corner | null)[];
}

/**
 * Fase (gleichschenklig, Schenkellänge `size`) oder Radius (`size` = Radius) an einer Ecke.
 * Der Wert kommt nur vom Nutzer; null = Art gewählt, Maß fehlt noch.
 */
export interface Corner {
  type: "chamfer" | "radius";
  size: number | null;
}

export const CORNER_LABEL: Record<Corner["type"], string> = { chamfer: "Fase", radius: "Radius" };

/** Durchgangsbohrung oder Sacklochbohrung (Grundloch). */
export type HoleDepthType = "through" | "blind";

/** Flachsenkung (zylindrische Senkung). Werte nur vom Nutzer; null = fehlt. */
export interface Counterbore {
  diameter: number | null;
  depth: number | null;
}

/** Kegelsenkung (z. B. für Senkschrauben). Werte nur vom Nutzer; null = fehlt. */
export interface Countersink {
  /** äußerer Senkdurchmesser an der Oberfläche */
  diameter: number | null;
  /** Senkwinkel (Spitzenwinkel) in Grad */
  angle: number | null;
}

/** Gewinde. Bezeichnung wie vom Nutzer eingegeben (z. B. „M8“); wird nicht aus Tabellen ergänzt. */
export interface Thread {
  designation: string;
  /** nutzbare Gewindetiefe in mm; nur bei Sackloch nötig. null = fehlt */
  depth: number | null;
}

/** Vorlage für neue Bohrungen (Auswahl beim Werkzeug „Bohrung“). */
export interface HoleTemplate {
  depthType: HoleDepthType;
  counterbore: boolean;
  /** Kegelsenkung (schließt Flachsenkung aus) */
  countersink?: boolean;
  thread: boolean;
}

export interface Hole extends SuggestionInfo {
  id: string;
  kind: "hole";
  origin: Origin;
  center: Point;
  /** Bohrungsdurchmesser; bei Gewinde = Kernlochdurchmesser */
  diameter: number;
  diameterStatus: ValueStatus;
  positionStatus: ValueStatus;
  depthType: HoleDepthType;
  /** Bohrtiefe bei Sackloch in mm (vom Nutzer); null = fehlt */
  depth: number | null;
  counterbore: Counterbore | null;
  countersink: Countersink | null;
  thread: Thread | null;
}

export const HOLE_TYPE_LABEL: Record<HoleDepthType, string> = {
  through: "Durchgangsbohrung",
  blind: "Sacklochbohrung",
};

export function holeKindLabel(h: Pick<Hole, "depthType" | "counterbore" | "thread"> & { countersink?: Countersink | null }): string {
  const parts: string[] = [h.thread ? (h.depthType === "blind" ? "Gewinde-Sackloch" : "Durchgangsgewinde") : HOLE_TYPE_LABEL[h.depthType]];
  if (h.counterbore) parts.push("mit Flachsenkung");
  if (h.countersink) parts.push("mit Kegelsenkung");
  return parts.join(" ");
}

/**
 * Nut mit runden Enden (gefräst, wie ein Langloch). `start`/`end` sind die
 * Mittelpunkte der beiden Endrundungen. Gesamtlänge = Mittenabstand + Breite.
 */
export interface Slot extends SuggestionInfo {
  id: string;
  kind: "slot";
  origin: Origin;
  start: Point;
  end: Point;
  width: number;
  widthStatus: ValueStatus;
  lengthStatus: ValueStatus;
  /** Lage des Startpunkts (linke bzw. untere Endrundung) */
  positionStatus: ValueStatus;
  depthType: HoleDepthType;
  /** Nuttiefe bei nicht durchgehender Nut; null = fehlt */
  depth: number | null;
}

export function makeSlot(start: Point, end: Point, width: number, depthType: HoleDepthType = "through", origin: Origin = "user"): Slot {
  // Startpunkt = linkes (bzw. unteres) Ende, damit die Lage eindeutig bemaßt werden kann
  const swap = end.x < start.x - 1e-9 || (Math.abs(end.x - start.x) < 1e-9 && end.y < start.y);
  return {
    id: newId("n"),
    kind: "slot",
    origin,
    start: { ...(swap ? end : start) },
    end: { ...(swap ? start : end) },
    width,
    widthStatus: "estimated",
    lengthStatus: "estimated",
    positionStatus: "estimated",
    depthType,
    depth: null,
  };
}

export function slotLength(s: Pick<Slot, "start" | "end" | "width">): number {
  return Math.hypot(s.end.x - s.start.x, s.end.y - s.start.y) + s.width;
}

/** Kante des umschreibenden Rechtecks, an der eine offene Nut beginnt. */
export type NotchSide = "bottom" | "top" | "left" | "right";

/**
 * Offene Nut vom Rand: rechteckiger Einschnitt, der an einer Außenkante beginnt.
 * Lage, Breite und Länge beziehen sich auf das umschreibende Rechteck der Außenkontur,
 * die Nut wandert also mit, wenn die Kontur geändert wird.
 */
export interface Notch extends SuggestionInfo {
  id: string;
  kind: "notch";
  origin: Origin;
  side: NotchSide;
  /** Abstand der linken (bzw. unteren) Nutflanke vom Bezugspunkt, entlang der Kante */
  offset: number;
  /** Breite entlang der Kante */
  width: number;
  /** Länge von der Kante ins Teil hinein */
  length: number;
  widthStatus: ValueStatus;
  lengthStatus: ValueStatus;
  positionStatus: ValueStatus;
  depthType: HoleDepthType;
  depth: number | null;
}

export const NOTCH_SIDE_LABEL: Record<NotchSide, string> = { bottom: "unten", top: "oben", left: "links", right: "rechts" };

export function makeNotch(side: NotchSide, offset: number, width: number, length: number, depthType: HoleDepthType = "through"): Notch {
  return {
    id: newId("o"), kind: "notch", origin: "user", side, offset, width, length,
    widthStatus: "estimated", lengthStatus: "estimated", positionStatus: "estimated", depthType, depth: null,
  };
}

/**
 * Absatz an der Platte: Stufe über die ganze Länge einer Außenkante, von oben
 * um `depth` abgesetzt (dünnere Stelle). `width` = Breite vom Rand ins Teil.
 */
export interface PlateStep {
  id: string;
  kind: "step";
  origin: "user";
  side: NotchSide;
  width: number;
  widthStatus: ValueStatus;
  /** Absatztiefe von der Oberseite; null = fehlt */
  depth: number | null;
}

export function makePlateStep(side: NotchSide, width: number): PlateStep {
  return { id: newId("a"), kind: "step", origin: "user", side, width, widthStatus: "estimated", depth: null };
}

export type Shape = Contour | Hole | Slot | Notch | PlateStep;

export interface ProjectMeta {
  title: string;
  /** Dicke in mm; null = fehlt */
  thickness: number | null;
  material: string;
  author: string;
  /** Freitext, z. B. Verweis auf eine Allgemeintoleranz. Leer = nicht angegeben. */
  generalTolerance: string;
}

/** Manuell eingetragene fachliche Prüfung. Gilt nur für genau den geprüften Stand. */
export interface Review {
  by: string;
  date: string; // JJJJ-MM-TT
  /** Fingerabdruck des geprüften Inhalts; ändert sich der Inhalt, ist die Prüfung hinfällig */
  fingerprint: string;
}

export type SheetFormat = "A4" | "A3";

export interface SheetSettings {
  format: SheetFormat;
  /** Maßstab als Verhältnis Zeichnung:Wirklichkeit, z. B. 0.5 für 1:2. null = automatisch */
  scale: number | null;
}

/** Art des Teils: ebene Platte (Draufsicht) oder Welle (Drehteil mit Absätzen). */
export type PartType = "plate" | "shaft";

/**
 * Ein Absatz der Welle (zylindrischer Abschnitt), von links nach rechts.
 * Werte nur vom Nutzer; null = fehlt (Durchmesser, Länge) bzw. keine Fase.
 * Fasen sind gleichschenklig (45°), `chamferLeft/Right` = Fasenbreite.
 */
export interface ShaftSegment {
  id: string;
  diameter: number | null;
  length: number | null;
  chamferLeft: number | null;
  chamferRight: number | null;
  /** Außengewinde auf diesem Absatz; null = kein Gewinde */
  thread?: ShaftThread | null;
  /** Art der Kantenbearbeitung links/rechts (Wert in chamferLeft/-Right); fehlt = Fase */
  edgeLeft?: ShaftEdgeType;
  edgeRight?: ShaftEdgeType;
}

export type ShaftEdgeType = "chamfer" | "radius";

/** Senkung an einer Innenbohrung. Werte nur vom Nutzer; null = fehlt. */
export type ShaftSink =
  | { type: "flat"; diameter: number | null; depth: number | null }
  /** Kegelsenkung: `angle` = Winkel der Senkfläche zur Achse (45° wie eine 45°-Fase) */
  | { type: "cone"; diameter: number | null; angle: number | null };

/** Innenbohrung von einem Wellenende aus (zentrisch). */
export interface ShaftBore {
  side: "left" | "right";
  /** Bohrungsdurchmesser; bei Gewinde = Kernlochdurchmesser */
  diameter: number | null;
  through: boolean;
  /** Bohrtiefe (bei nicht durchgehender Bohrung); null = fehlt */
  depth: number | null;
  sink: ShaftSink | null;
  /** Innengewinde: Bezeichnung (z. B. M10) und nutzbare Gewindetiefe */
  thread: { designation: string; depth: number | null } | null;
}

/**
 * Außengewinde auf einem Wellenabsatz. Alle Werte vom Nutzer:
 * `length` null = über den ganzen Absatz; `minor` = Kerndurchmesser (Normwert, wird nicht ergänzt).
 */
export interface ShaftThread {
  designation: string;
  length: number | null;
  side: "left" | "right";
  minor: number | null;
}

export interface Shaft {
  segments: ShaftSegment[];
  /** höchstens eine Innenbohrung je Ende */
  bores?: ShaftBore[];
}

export function makeShaftSegment(): ShaftSegment {
  return { id: newId("w"), diameter: null, length: null, chamferLeft: null, chamferRight: null, thread: null, edgeLeft: "chamfer", edgeRight: "chamfer" };
}

export interface Project {
  format: typeof PROJECT_FORMAT;
  /** Platte (Standard) oder Welle */
  part: PartType;
  shaft: Shaft;
  version: number;
  meta: ProjectMeta;
  sketch: SketchStroke[];
  shapes: Shape[];
  sheet: SheetSettings;
  review: Review | null;
  /** Gruppen von Elementen (werden gemeinsam ausgewählt und bearbeitet) */
  groups?: ShapeGroup[];
}

export interface ShapeGroup {
  id: string;
  members: string[];
}

export function emptyProject(): Project {
  return {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    part: "plate",
    shaft: { segments: [], bores: [] },
    meta: { title: "", thickness: null, material: "", author: "", generalTolerance: "" },
    sketch: [],
    shapes: [],
    sheet: { format: "A4", scale: null },
    review: null,
    groups: [],
  };
}

let counter = 0;
export function newId(prefix: string): string {
  counter = (counter + 1) % 1_000_000;
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function makeContour(points: Point[], closed: boolean, origin: Origin = "user"): Contour {
  const edges = closed ? points.length : Math.max(points.length - 1, 0);
  return {
    id: newId("k"),
    kind: "contour",
    origin,
    points: points.map((p) => ({ ...p })),
    closed,
    edgeStatus: Array.from({ length: edges }, () => "estimated" as const),
  };
}

export const DEFAULT_HOLE_TEMPLATE: HoleTemplate = { depthType: "through", counterbore: false, thread: false };

export function makeHole(center: Point, diameter: number, origin: Origin = "user", template: HoleTemplate = DEFAULT_HOLE_TEMPLATE): Hole {
  return {
    id: newId("b"),
    kind: "hole",
    origin,
    center: { ...center },
    diameter,
    diameterStatus: "estimated",
    positionStatus: "estimated",
    depthType: template.depthType,
    depth: null,
    counterbore: template.counterbore ? { diameter: null, depth: null } : null,
    countersink: template.countersink ? { diameter: null, angle: null } : null,
    thread: template.thread ? { designation: "", depth: null } : null,
  };
}

export function edgeCount(c: Contour): number {
  return c.closed ? c.points.length : Math.max(c.points.length - 1, 0);
}

export function edgeEnds(c: Contour, i: number): [Point, Point] {
  return [c.points[i], c.points[(i + 1) % c.points.length]];
}

export function cloneProject(p: Project): Project {
  return structuredClone(p);
}
