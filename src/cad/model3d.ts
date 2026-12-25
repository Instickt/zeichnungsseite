/**
 * Parametrisches 3D-Modell (Konstruktionsbaum).
 *
 * Grundsätze:
 * - Das Modell ist eine geordnete Liste von Konstruktionsschritten (Features). Bei jeder Änderung
 *   wird der Volumenkörper im CAD-Kern (OpenCascade) von vorn neu berechnet.
 * - Der erste Schritt „Grundkörper“ übernimmt die 2D-Konstruktion (Platte, Welle, Scheibe) live:
 *   ändert sich die 2D-Zeichnung, ändert sich der Körper.
 * - Zahlenfelder sind Ausdrücke (z. B. „12“, „dicke / 2“). Leer = fehlt; es wird nichts angenommen.
 * - Ein fehlerhafter Schritt zerstört das Modell nicht: er wird übersprungen und gemeldet,
 *   der letzte gültige Körper bleibt erhalten.
 */
import { newId } from "../model";

import type { HoleTilt } from "./tilt";
import type { SkConstraint } from "./constraints";
export type { SkConstraint };
export type Expr = string;

export type EdgeSet = "vertical" | "top" | "bottom" | "all" | "picked";
export const EDGE_SET_LABEL: Record<EdgeSet, string> = {
  vertical: "senkrechte Außenkanten",
  top: "Kanten der Oberseite",
  bottom: "Kanten der Unterseite",
  all: "alle Kanten",
  picked: "angetippte Kanten",
};

/** Lage einer Koordinate bezogen auf den Hüllquader des Grundkörpers. */
export type AxisRef = { from: "min" | "max"; off: number } | { frac: number };
/**
 * Angetippte Kante: Mittelpunkt der Kante, je Achse bezogen auf den Grundkörper. Läuft die Kante entlang
 * einer Achse, wird dort der Anteil gespeichert (Kante wächst mit), sonst der Abstand zur nächsten Seite.
 * So findet die Neuberechnung dieselbe Kante auch nach Maßänderungen wieder.
 */
export interface EdgeRef { at: [AxisRef, AxisRef, AxisRef]; kind: string }

export function makeEdgeRef(mid: [number, number, number], dir: [number, number, number], kind: string, box: Box3): EdgeRef {
  const at = [0, 1, 2].map((i): AxisRef => {
    const lo = box[0][i], hi = box[1][i], span = hi - lo;
    if (Math.abs(dir[i]) > 0.7 && span > 1e-9) return { frac: Math.round(((mid[i] - lo) / span) * 1e9) / 1e9 };
    const d0 = mid[i] - lo, d1 = hi - mid[i];
    return Math.abs(d0) <= Math.abs(d1) ? { from: "min", off: Math.round(d0 * 1e6) / 1e6 } : { from: "max", off: Math.round(d1 * 1e6) / 1e6 };
  }) as [AxisRef, AxisRef, AxisRef];
  return { at, kind };
}

export function resolveEdgeRef(r: EdgeRef, box: Box3): [number, number, number] {
  return r.at.map((a, i) => ("frac" in a ? box[0][i] + a.frac * (box[1][i] - box[0][i]) : a.from === "min" ? box[0][i] + a.off : box[1][i] - a.off)) as [number, number, number];
}

/** Angetippte Fläche merken: quer zur Fläche als Abstand zur nächsten Seite, in der Fläche als Anteil (wächst mit). */
export function makeFaceRef(p: [number, number, number], n: [number, number, number], box: Box3): FaceRef {
  const flat: [number, number, number] = [0, 1, 2].map((i) => (Math.abs(n[i]) > 0.3 ? 0 : 1)) as [number, number, number];
  return { at: makeEdgeRef(p, flat, "", box).at, n: n.map((x) => Math.round(x * 1e6) / 1e6) as [number, number, number] };
}

interface FeatureBase {
  id: string;
  name: string;
  /** unterdrückt = wird bei der Berechnung übersprungen */
  suppressed?: boolean;
  /** Körper, an dem der Schritt arbeitet (ID des Schritts, der ihn erzeugt hat); fehlt = Hauptkörper */
  body?: string;
}

/** Was ein neu erzeugter Körper mit dem Teil macht (newBody: bleibt als eigener, benannter Körper stehen). */
export interface BodyUse { operation: "add" | "cut"; newBody?: boolean }

/** Grundkörper aus der 2D-Konstruktion. */
export interface BaseFeature extends FeatureBase {
  type: "base";
  /** Platte/Scheibe: Extrusion; Welle: Rotation um die Mittellinie; sketch = eigenständiges 3D-Teil aus der Grundskizze */
  mode: "extrude" | "revolve" | "sketch" | "import";
  /** nur mode "sketch": Elemente der Grundskizze (Ebene XY) und Höhe */
  shapes?: SketchShape[];
  height?: Expr;
  /** Extrusion: Richtung ab der Skizzenebene */
  direction: "up" | "down" | "symmetric";
  /** Rotation: Winkel in Grad (Standard 360) */
  angle: Expr;
  /** nur mode "sketch": Grundskizze um eine Achse drehen statt hochziehen */
  turn?: TurnAxis;
  /** nur mode "sketch": geometrische Bedingungen der Grundskizze */
  constraints?: SkConstraint[];
}
export interface FilletFeature extends FeatureBase { type: "fillet"; radius: Expr; edges: EdgeSet; picked?: EdgeRef[] }
export interface ChamferFeature extends FeatureBase { type: "chamfer"; size: Expr; edges: EdgeSet; picked?: EdgeRef[] }
/** Bohrung senkrecht in die Oberseite; Lage ab linker unterer Ecke des Teils (Platte) bzw. Mitte (Scheibe). */
export type HoleFace = "top" | "front" | "back" | "left" | "right";
export const HOLE_FACE_LABEL: Record<HoleFace, string> = { top: "Oberseite", front: "Vorderseite", back: "Rückseite", left: "linke Seite", right: "rechte Seite" };
export interface HoleFeature extends FeatureBase {
  type: "hole";
  /** Fläche, in die gebohrt wird (Hüllquader des Körpers). x = waagrecht auf der Fläche (von links), y = Oberseite: von vorn, Seiten: Höhe von unten */
  face: HoleFace;
  x: Expr; y: Expr;
  diameter: Expr;
  depthType: "through" | "blind";
  depth: Expr;
  counterbore: { diameter: Expr; depth: Expr } | null;
  /** Gewindebezeichnung (z. B. M10); im Volumenkörper vereinfacht (Kernloch), nicht ausmodelliert */
  thread: string;
  /** Auf einer angetippten Fläche gesetzt (wie eine Skizze): x/y sind dann Flächenkoordinaten dieser Fläche */
  at?: PlaceAt;
  /** Kegelsenkung: Ø oben und Senkwinkel (z. B. 90°) */
  countersink?: { diameter: Expr; angle: Expr } | null;
  /** Fase an der Bohrungskante (45°), Breite in mm; null/fehlt = keine Fase */
  edgeChamfer?: Expr | null;
  /** Spitzenwinkel des Bohrers bei Sacklochbohrung (leer = 118°) */
  tipAngle?: Expr;
  /** Gewindetiefe (Angabe für Zeichnung und Liste; leer = ganze Bohrung) */
  threadDepth?: Expr;
  /** Bohrung im Winkel: Achse gekippt gegen Bezugskante bzw. Bezugsfläche (nur auf einer angetippten Fläche) */
  tilt?: HoleTilt | null;
}
/** Lage auf einer Fläche – wie bei einer Flächenskizze */
export interface PlaceAt { face: SketchFace; level: string; plane?: string; planeLabel?: string }
/** Rechteckige Tasche von der Oberseite. */
export interface PocketFeature extends FeatureBase {
  type: "pocket";
  /** Auf einer angetippten Fläche gesetzt: x/y = linke untere Ecke in Flächenkoordinaten */
  at?: PlaceAt;
  x: Expr; y: Expr; width: Expr; length: Expr; depth: Expr;
  /** Eckenradius der Tasche (0 = scharf) */
  radius: Expr;
}
/** Muster eines vorhandenen Schritts (Bohrung, Tasche, Skizze als Nut/Absatz/Aufsatz oder Einstich). Kopien übernehmen alle Angaben der Vorlage (Senkung, Fase, Gewinde …). */
export interface PatternFeature extends FeatureBase {
  type: "pattern";
  source: string;
  kind: "rect" | "circular" | "path";
  /** Pfadmuster: Skizze mit der Linie oder Kurve; Kopien drehen sich auf Wunsch mit */
  path?: string; align?: boolean;
  countX: Expr; countY: Expr; dx: Expr; dy: Expr;
  /** Kreismuster: Anzahl, Mittelpunkt, Gesamtwinkel */
  count: Expr; cx: Expr; cy: Expr; angle: Expr;
}
/** Umlaufender Einstich (Rotationsausschnitt) an einer Welle: Lage ab linker Stirnseite, Breite, Tiefe (radial). */
export interface GrooveFeature extends FeatureBase { type: "groove"; x: Expr; width: Expr; depth: Expr }
/** Aushöhlen: Wandstärke, Oberseite offen. */
export interface ShellFeature extends FeatureBase { type: "shell"; thickness: Expr }
/**
 * Gewinde auf einer angetippten Zylinderfläche (ISO-Regelgewinde, als Bild auf der Fläche dargestellt).
 * Die Fläche wird beim Berechnen über Achse und Radius wiedergefunden.
 */
export interface ThreadFeature extends FeatureBase {
  type: "thread";
  /** z. B. "M8"; leer = noch nicht gewählt */
  size: string;
  kind: "external" | "internal";
  /** Achse der Zylinderfläche: "px;py;pz;dx;dy;dz" (Punkt und Richtung) */
  axis: string;
  /** Radius der Zylinderfläche in mm (Zahl als Text) */
  cylR: string;
  /** ganze Fläche oder ab einem Ende mit Länge */
  lengthMode: "full" | "start" | "end";
  length: Expr;
}

/** Fläche des Grundkörpers, auf der eine Skizze liegt (Hüllquader des Grundkörpers). */
export type SketchFace = "top" | "bottom" | "front" | "back" | "left" | "right";
export const SKETCH_FACE_LABEL: Record<SketchFace, string> = { top: "Oberseite", bottom: "Unterseite", front: "Vorderseite", back: "Rückseite", left: "linke Seite", right: "rechte Seite" };
/** Element einer Skizze; x/y = Mitte des Elements in Flächenkoordinaten. */
export interface SketchCorner { type: "radius" | "chamfer"; size: Expr }
export interface SketchShape {
  id: string;
  kind: "rect" | "circle" | "poly" | "text";
  /** Rechteck/Kreis: Mitte; Text: Anfang der Grundlinie (links) */
  x: Expr; y: Expr;
  /** Text: der Text (eine Zeile); Schrifthöhe = h (Versalhöhe in mm) */
  text?: string;
  /** Kontur (freie Linienzüge): Eckpunkte; nur geschlossene Konturen ergeben einen Körper */
  pts?: { x: Expr; y: Expr }[];
  closed?: boolean;
  /** Kontur: Radius oder Fase je Eckpunkt (Index wie pts), aus zwei gewählten Linien gesetzt */
  corners?: (SketchCorner | null)[];
  /** Rechteck: Breite (x), Höhe (y), Eckenradius */
  w: Expr; h: Expr; r: Expr;
  /** Kreis: Durchmesser */
  d: Expr;
  /** Kontur: glatte Kurve durch die Punkte statt gerader Linien */
  curve?: boolean;
  /** Hilfslinie (Konstruktionsgeometrie): gibt keinen Körper, dient als Achse oder Bezug */
  aux?: boolean;
  /** Aus den Kanten des Bauteils übernommen („Kanten übernehmen“): Rand der Fläche, nur zum Bilden von Bereichen */
  ref?: boolean;
}
/**
 * Skizze auf einer Fläche mit anschließendem Aufsetzen (Extrusion nach außen) oder Ausschneiden (nach innen).
 * Die Ebene hängt am Grundkörper: `level` = Abstand nach außen von dessen Fläche (0 = direkt auf der Fläche).
 * Ändert sich der Grundkörper (z. B. die Dicke in 2D), wandert die Skizze mit.
 */
export interface SketchFeature extends FeatureBase {
  type: "sketch";
  face: SketchFace;
  level: Expr;
  shapes: SketchShape[];
  operation: "add" | "cut";
  /** Höhe (Aufsetzen) bzw. Tiefe (Ausschneiden) */
  height: Expr;
  /** Ausschneiden durch den ganzen Körper */
  through: boolean;
  /**
   * Freie Ebene statt einer der sechs Hauptflächen (z. B. schräge Seite eines Sechsecks, Ebene im Inneren):
   * "ox;oy;oz;xx;xy;xz;nx;ny;nz" (Ursprung, x-Richtung, Normale nach außen). `level` verschiebt entlang der Normalen.
   */
  plane?: string;
  /** Anzeigename der freien Ebene, z. B. „schräge Fläche“ */
  planeLabel?: string;
  /** Skizze liegt auf einer selbst erstellten Ebene (Schritt „Ebene“); dann gelten face/level/plane nicht. */
  planeRef?: string;
  /** Nur auf eigener Ebene: Richtung der Extrusion – nach außen (Normale), nach innen oder beidseitig. */
  side?: "out" | "in" | "both";
  /** Gewählte Bereiche (Schlüssel aus regions.ts); leer = alle eigenen Elemente wie gezeichnet */
  regions?: string[];
  /** nur Vorlage (Profil, Bahn oder Linie) für Drehkörper, Bahnkörper, Übergang, Rippe – ergibt selbst keinen Körper */
  profileOnly?: boolean;
  /** Aufsetzen als eigener Körper statt mit dem Teil zu verbinden */
  newBody?: boolean;
  /** geometrische Bedingungen und Maße zwischen Elementen (siehe constraints.ts) */
  constraints?: SkConstraint[];
}

/* ---------------- Körper aus Skizzen: Drehen, Bahn, Übergang, Rippe ---------------- */

/** Drehachse in der Skizzenebene: Rand des Profils, Achse durch den Nullpunkt oder eine gezeichnete Linie. */
export interface TurnAxis {
  at: "left" | "right" | "bottom" | "top" | "v0" | "u0" | "line";
  /** Abstand vom Profil nach außen bzw. vom Nullpunkt (leer = 0) */
  offset: Expr;
  /** at "line": Element der Skizze (gerade Linie) */
  line?: string;
}
export const TURN_AXIS_LABEL: Record<TurnAxis["at"], string> = {
  left: "linke Kante des Profils", right: "rechte Kante des Profils", bottom: "untere Kante des Profils", top: "obere Kante des Profils",
  v0: "senkrecht durch den Nullpunkt", u0: "waagrecht durch den Nullpunkt", line: "gezeichnete Linie",
};
/** Drehkörper: Profil um eine Achse gedreht. */
export interface RevolveFeature extends FeatureBase, BodyUse { type: "revolve"; profile: string; axis: TurnAxis; angle: Expr; symmetric?: boolean }
/** Bahnkörper: Profil entlang einer Linie oder Kurve. Rund/Rohr/Rechteck brauchen keine eigene Profilskizze. */
export interface SweepFeature extends FeatureBase, BodyUse {
  type: "sweep";
  shape: "round" | "tube" | "rect" | "sketch";
  /** shape "sketch": Profilskizze (wird mit ihrer Mitte an den Anfang der Bahn gesetzt) */
  profile: string;
  path: string;
  d: Expr; wall: Expr; w: Expr; h: Expr;
}
/** Übergang: mehrere Profile auf verschiedenen Ebenen verbinden. */
export interface LoftFeature extends FeatureBase, BodyUse { type: "loft"; profiles: string[]; ruled: boolean }
/**
 * Rippe: Linie in der Skizze, Material in der Skizzenebene bis zum Teil, Dicke quer dazu.
 * Steg: Linie(n) von oben gesehen, Dicke in der Skizzenebene, Material senkrecht nach unten bis zum Teil.
 */
export interface RibFeature extends FeatureBase { type: "rib"; kind: "rib" | "web"; line: string; thickness: Expr; flip?: boolean; /** Steg: Enden bis an die Wände verlängern */ extend?: boolean }
/** Fläche, wiedergefunden über Punkt (bezogen auf den Grundkörper) und Richtung. */
export interface FaceRef { at: [AxisRef, AxisRef, AxisRef]; n: [number, number, number] }
/** Formschräge: Seitenflächen neigen; die neutrale Seite behält ihr Maß. */
export interface DraftFeature extends FeatureBase { type: "draft"; angle: Expr; neutral: "bottom" | "top"; faces: "sides" | "picked"; picked?: FaceRef[]; outward?: boolean }
/** Spiegeln einzelner Schritte oder des ganzen Körpers. */
export interface MirrorFeature extends FeatureBase {
  type: "mirror";
  scope: "features" | "body";
  sources: string[];
  /** Mittelebene des Grundkörpers (x = links/rechts, y = vorn/hinten, z = oben/unten), Fläche oder Hilfsebene */
  plane: "x" | "y" | "z" | "face" | "ref";
  at?: PlaceAt; planeRef?: string;
  newBody?: boolean;
}
/** Körper verrechnen: vereinigen, abziehen, Schnittmenge. */
export interface CombineFeature extends FeatureBase { type: "combine"; op: "union" | "subtract" | "intersect"; target: string; tools: string[]; keep?: boolean }
export const COMBINE_LABEL: Record<CombineFeature["op"], string> = { union: "Vereinigen", subtract: "Abziehen", intersect: "Schnittmenge" };

/** Angaben zu einem Körper (Schlüssel = ID des erzeugenden Schritts). */
export interface BodyInfo { name?: string; hidden?: boolean }

/**
 * Hilfsebene zum Skizzieren, z. B. im Inneren des Teils (Hohlraum) oder außerhalb (zusätzlicher Körper).
 * mode "face": parallel zu einer Fläche (face/level/plane wie bei der Skizze), um `offset` verschoben
 * (+ nach außen, − ins Teil). mode "axis": durch die Achse einer runden Fläche, um `angle` (Grad) gedreht.
 */
export interface PlaneFeature extends FeatureBase {
  type: "plane";
  mode: "face" | "axis";
  face: SketchFace;
  level: Expr;
  plane?: string;
  planeLabel?: string;
  offset: Expr;
  /** mode "axis": "px;py;pz;dx;dy;dz" */
  axis?: string;
  angle: Expr;
}

export type Feature3D = BaseFeature | FilletFeature | ChamferFeature | HoleFeature | PocketFeature | PatternFeature | ShellFeature | GrooveFeature | SketchFeature | ThreadFeature | PlaneFeature | RevolveFeature | SweepFeature | LoftFeature | RibFeature | DraftFeature | MirrorFeature | CombineFeature;

/** Koordinatensystem einer Skizzenfläche: Ursprung, x-Richtung, Normale (nach außen); y = Normale × x. */
export interface FaceFrame { origin: [number, number, number]; xDir: [number, number, number]; normal: [number, number, number]; yDir: [number, number, number] }
export type Box3 = [[number, number, number], [number, number, number]];
/**
 * Flächenkoordinaten: Oberseite x nach rechts, y nach hinten, Ursprung linke vordere Ecke (Scheibe: Mitte);
 * Seitenflächen: x waagrecht von links aus Sicht vor der Fläche, y = Höhe ab Unterseite
 * (Welle: Stirnseiten mit Ursprung auf der Achse).
 */
export function faceFrame(face: SketchFace, level: number, box: Box3, kind: "plate" | "disc" | "shaft" | "solid" | "missing", ref: { x: number; y: number }): FaceFrame {
  const [[x0, y0, z0], [x1, y1, z1]] = box;
  const L = level;
  const center = kind === "shaft"; // Stirnseiten der Welle: Ursprung auf der Achse
  let o: [number, number, number], xd: [number, number, number], n: [number, number, number];
  switch (face) {
    case "top": o = [ref.x, ref.y, z1 + L]; xd = [1, 0, 0]; n = [0, 0, 1]; break;
    case "bottom": o = [ref.x, kind === "disc" ? ref.y : y1, z0 - L]; xd = [1, 0, 0]; n = [0, 0, -1]; break;
    case "front": o = [x0, y0 - L, z0]; xd = [1, 0, 0]; n = [0, -1, 0]; break;
    case "back": o = [x1, y1 + L, z0]; xd = [-1, 0, 0]; n = [0, 1, 0]; break;
    case "left": o = center ? [x0 - L, 0, 0] : [x0 - L, y1, z0]; xd = [0, -1, 0]; n = [-1, 0, 0]; break;
    case "right": o = center ? [x1 + L, 0, 0] : [x1 + L, y0, z0]; xd = [0, 1, 0]; n = [1, 0, 0]; break;
  }
  const yd: [number, number, number] = [n[1] * xd[2] - n[2] * xd[1], n[2] * xd[0] - n[0] * xd[2], n[0] * xd[1] - n[1] * xd[0]];
  return { origin: o, xDir: xd, normal: n, yDir: yd };
}

/** Welche Skizzenfläche passt zu einer Flächennormale (nur achsparallele ebene Flächen). */
export function faceFromNormal(n: [number, number, number]): SketchFace | null {
  const [x, y, z] = n;
  return z > 0.999 ? "top" : z < -0.999 ? "bottom" : y < -0.999 ? "front" : y > 0.999 ? "back" : x < -0.999 ? "left" : x > 0.999 ? "right" : null;
}

export const FEATURE_LABEL: Record<Feature3D["type"], string> = {
  base: "Grundkörper",
  fillet: "Verrundung",
  chamfer: "Fase",
  hole: "Bohrung",
  pocket: "Tasche",
  pattern: "Muster",
  shell: "Aushöhlen",
  groove: "Einstich",
  sketch: "Skizze",
  thread: "Gewinde",
  plane: "Ebene",
  revolve: "Drehkörper",
  sweep: "Bahnkörper",
  loft: "Übergang",
  rib: "Rippe",
  draft: "Formschräge",
  mirror: "Spiegeln",
  combine: "Körper verrechnen",
};

export interface Parameter { name: string; expr: Expr; note?: string }

export interface Material {
  name: string;
  /** Dichte in g/cm³; null = nicht angegeben (dann kein Gewicht) */
  density: number | null;
}

/**
 * Richtwerte der Dichte bei Raumtemperatur (g/cm³) für die Werkstoffauswahl. Sie sind
 * nachvollziehbar angegeben und im Modell jederzeit änderbar; maßgeblich ist das Datenblatt
 * des tatsächlich verwendeten Werkstoffs.
 */
export const MATERIALS: { name: string; density: number; source: string }[] = [
  { name: "Stahl (unlegiert, z. B. S235, C45)", density: 7.85, source: "EN 10025 / EN 10083 Richtwert" },
  { name: "Edelstahl 1.4301", density: 7.9, source: "EN 10088-1 Richtwert" },
  { name: "Edelstahl 1.4404", density: 8.0, source: "EN 10088-1 Richtwert" },
  { name: "Aluminium EN AW-6060/6082", density: 2.7, source: "EN 573 / Herstellerangaben Richtwert" },
  { name: "Messing CuZn39Pb3", density: 8.47, source: "Kupferinstitut-Datenblatt Richtwert" },
  { name: "Kupfer Cu-ETP", density: 8.93, source: "Kupferinstitut-Datenblatt Richtwert" },
  { name: "PA 6", density: 1.14, source: "Herstellerangaben Richtwert" },
  { name: "POM-C", density: 1.41, source: "Herstellerangaben Richtwert" },
  { name: "PE-HD", density: 0.95, source: "Herstellerangaben Richtwert" },
];

/** Aussehen im 3D-Fenster (nur Darstellung, ändert keine Geometrie und keinen Export). */
export interface Look3D {
  /** Farbe des ganzen Bauteils (#rrggbb); leer = Standardgrau */
  color?: string;
  /** Deckkraft 0,1…1 (1 = undurchsichtig) */
  opacity?: number;
  /** einzelne Flächen: gemerkt über einen Punkt auf der Fläche und ihre Richtung (bleibt nach Änderungen am Teil erhalten, solange die Fläche dort liegt) */
  faces?: { p: [number, number, number]; n: [number, number, number]; color: string }[];
}

export interface Model3D {
  /** Aussehen (Farben, durchsichtig) */
  look?: Look3D;
  /** übernommene 2D-Grundform (2D und 3D laufen getrennt) */
  source?: import("./base").BaseSource;
  features: Feature3D[];
  parameters: Parameter[];
  material: Material;
  /** Namen und Sichtbarkeit der Körper (nur nötig, wenn vom Standard abgewichen wird) */
  bodies?: Record<string, BodyInfo>;
  /** FEM-Analyse: Werkstoff, Lager, Lasten und Einstellungen (Ergebnisse werden neu gerechnet) */
  fem?: import("./fem/typen").FemSetup;
}

/** Neues eigenständiges 3D-Teil: Grundskizze leer, Höhe fehlt – nichts wird vorgegeben. */
export function emptySolidModel(): Model3D {
  return {
    source: { spec: { kind: "solid" }, warnings: [], missing: [], thickness: null, at: new Date().toISOString() },
    features: [{ id: newId("f"), type: "base", name: "Grundkörper", mode: "sketch", direction: "up", angle: "360", shapes: [], height: "" }],
    parameters: [],
    material: { name: "", density: null },
  };
}

export function emptyModel3D(mode: BaseFeature["mode"]): Model3D {
  return {
    features: [{ id: newId("f"), type: "base", name: "Grundkörper", mode, direction: "up", angle: "360" }],
    parameters: [],
    material: { name: "", density: null },
  };
}

export function makeSketchShape(kind: SketchShape["kind"]): SketchShape {
  const s: SketchShape = { id: newId("s"), kind, x: "", y: "", w: "", h: "", r: "0", d: "" };
  if (kind === "poly") { s.pts = []; s.closed = false; }
  return s;
}

export function makeFeature(type: Exclude<Feature3D["type"], "base">, n: number): Feature3D {
  const id = newId("f");
  const name = `${FEATURE_LABEL[type]} ${n}`;
  switch (type) {
    case "fillet": return { id, name, type, radius: "", edges: "vertical" };
    case "chamfer": return { id, name, type, size: "", edges: "top" };
    case "hole": return { id, name, type, face: "top", x: "", y: "", diameter: "", depthType: "through", depth: "", counterbore: null, thread: "" };
    case "pocket": return { id, name, type, x: "", y: "", width: "", length: "", depth: "", radius: "0" };
    case "pattern": return { id, name, type, source: "", kind: "rect", countX: "2", countY: "2", dx: "", dy: "", count: "", cx: "", cy: "", angle: "360" };
    case "shell": return { id, name, type, thickness: "" };
    case "groove": return { id, name, type, x: "", width: "", depth: "" };
    case "thread": return { id, name, type, size: "", kind: "external", axis: "", cylR: "", lengthMode: "full", length: "" };
    case "sketch": return { id, name, type, face: "top", level: "0", shapes: [], operation: "add", height: "", through: false };
    case "plane": return { id, name, type, mode: "face", face: "top", level: "0", offset: "", angle: "0" };
    case "revolve": return { id, name, type, profile: "", axis: { at: "left", offset: "" }, angle: "360", operation: "add" };
    case "sweep": return { id, name, type, shape: "round", profile: "", path: "", d: "", wall: "", w: "", h: "", operation: "add" };
    case "loft": return { id, name, type, profiles: [], ruled: false, operation: "add" };
    case "rib": return { id, name, type, kind: "rib", line: "", thickness: "" };
    case "draft": return { id, name, type, angle: "", neutral: "bottom", faces: "sides" };
    case "mirror": return { id, name, type, scope: "features", sources: [], plane: "x" };
    case "combine": return { id, name, type, op: "union", target: "", tools: [] };
  }
}

/* ---------------- Ausdrücke und Parameter ---------------- */

export class ExprError extends Error {}

/** Sicherer Rechner: Zahlen (auch mit Komma), + − × ÷, Klammern, Parameternamen. Kein eval. */
export function evalExpr(src: string, vars: Record<string, number>): number {
  const s = src.replace(/,/g, ".").trim();
  if (!s) throw new ExprError("Wert fehlt");
  let i = 0;
  const peek = () => s[i];
  const skip = () => { while (s[i] === " ") i++; };
  const num = (): number => {
    skip();
    if (peek() === "(") { i++; const v = add(); skip(); if (s[i] !== ")") throw new ExprError("Klammer fehlt"); i++; return v; }
    if (peek() === "-") { i++; return -num(); }
    if (peek() === "+") { i++; return num(); }
    const m = /^(\d+(\.\d+)?|\.\d+)/.exec(s.slice(i));
    if (m) { i += m[0].length; return parseFloat(m[0]); }
    const n = /^[A-Za-zÄÖÜäöüß_][A-Za-z0-9ÄÖÜäöüß_]*/.exec(s.slice(i));
    if (n) {
      i += n[0].length;
      if (!(n[0] in vars)) throw new ExprError(`Unbekannter Parameter „${n[0]}“`);
      return vars[n[0]];
    }
    throw new ExprError(`Unerwartetes Zeichen „${peek() ?? ""}“`);
  };
  const mul = (): number => {
    let v = num();
    for (;;) {
      skip();
      const c = peek();
      if (c === "*" || c === "×") { i++; v *= num(); }
      else if (c === "/" || c === "÷") { i++; const d = num(); if (d === 0) throw new ExprError("Division durch 0"); v /= d; }
      else return v;
    }
  };
  const add = (): number => {
    let v = mul();
    for (;;) {
      skip();
      const c = peek();
      if (c === "+") { i++; v += mul(); }
      else if (c === "-" || c === "−") { i++; v -= mul(); }
      else return v;
    }
  };
  const v = add();
  skip();
  if (i < s.length) throw new ExprError(`Unerwartetes Zeichen „${s[i]}“`);
  if (!Number.isFinite(v)) throw new ExprError("Ergebnis ist keine Zahl");
  return v;
}

/** Parameternamen, die ein Ausdruck verwendet. */
export function exprRefs(src: string): string[] {
  return [...src.matchAll(/[A-Za-zÄÖÜäöüß_][A-Za-z0-9ÄÖÜäöüß_]*/g)].map((m) => m[0]);
}

export interface ParamResult { values: Record<string, number>; errors: Record<string, string>; order: string[] }

/**
 * Parameter auswerten (Formeln dürfen andere Parameter verwenden). Kreisbezüge werden erkannt
 * und gemeldet. `builtin` sind feste Werte aus der 2D-Konstruktion (z. B. dicke).
 */
export function evalParameters(params: Parameter[], builtin: Record<string, number>): ParamResult {
  const values: Record<string, number> = { ...builtin };
  const errors: Record<string, string> = {};
  const order: string[] = [];
  const byName = new Map(params.map((p) => [p.name, p]));
  const state = new Map<string, "visiting" | "done">();
  const visit = (name: string, chain: string[]): void => {
    if (state.get(name) === "done") return;
    if (state.get(name) === "visiting") { errors[name] = `Kreisbezug: ${[...chain, name].join(" → ")}`; return; }
    const p = byName.get(name);
    if (!p) return;
    state.set(name, "visiting");
    for (const r of exprRefs(p.expr)) if (byName.has(r)) visit(r, [...chain, name]);
    state.set(name, "done");
    if (errors[name]) return;
    try { values[name] = evalExpr(p.expr, values); order.push(name); }
    catch (e) { errors[name] = e instanceof Error ? e.message : String(e); }
  };
  for (const p of params) {
    if (!/^[A-Za-zÄÖÜäöüß_][A-Za-z0-9ÄÖÜäöüß_]*$/.test(p.name)) { errors[p.name] = "Name: nur Buchstaben, Ziffern, _ (nicht am Anfang eine Ziffer)"; continue; }
    if (p.name in builtin) { errors[p.name] = `„${p.name}“ ist schon aus der 2D-Konstruktion belegt`; continue; }
    visit(p.name, []);
  }
  return { values, errors, order };
}

/** Alle Formeln eines Schritts (auch in Unterangaben wie Senkung, Achse, Skizzenelementen und Bedingungen). */
function exprsOf(f: Feature3D): string[] {
  const out = Object.entries(f).filter(([k, v]) => typeof v === "string" && !NOT_EXPR.has(k)).map(([, v]) => v as string);
  if (f.type === "hole" && f.counterbore) out.push(f.counterbore.diameter, f.counterbore.depth);
  if (f.type === "hole" && f.countersink) out.push(f.countersink.diameter, f.countersink.angle);
  if (f.type === "hole" && f.tilt) out.push(f.tilt.angle);
  if (f.type === "revolve") out.push(f.axis.offset);
  if (f.type === "base" && f.turn) out.push(f.turn.offset);
  for (const sh of (f.type === "sketch" || f.type === "base" ? f.shapes : undefined) ?? []) {
    out.push(sh.x, sh.y, sh.w, sh.h, sh.r, sh.d);
    for (const p of sh.pts ?? []) out.push(p.x, p.y);
    for (const c of sh.corners ?? []) if (c) out.push(c.size);
  }
  if (f.type === "sketch" || f.type === "base") for (const c of f.constraints ?? []) if (c.value) out.push(c.value);
  return out;
}
/** Textfelder eines Schritts, die keine Formeln sind */
export const NOT_EXPR = new Set(["id", "name", "type", "mode", "direction", "edges", "depthType", "kind", "face", "thread", "source", "size", "axis", "cylR", "lengthMode", "plane", "planeLabel", "planeRef", "side", "body", "profile", "path", "line", "shape", "operation", "scope", "op", "target", "neutral", "faces"]);

/** Parameternamen in allen Formeln eines Schritts umbenennen (auch in Unterangaben). */
export function renameParam(f: Feature3D, rename: (e: string) => string): void {
  const rec = f as unknown as Record<string, unknown>;
  // „size“ ist bei der Fase eine Formel, beim Gewinde eine Bezeichnung
  for (const [k, v] of Object.entries(rec)) if (typeof v === "string" && (!NOT_EXPR.has(k) || (k === "size" && f.type === "chamfer"))) rec[k] = rename(v);
  const sub = (o: object | null | undefined, keys: string[]) => { if (!o) return; const q = o as Record<string, unknown>; for (const k of keys) if (typeof q[k] === "string") q[k] = rename(q[k] as string); };
  if (f.type === "hole") { sub(f.counterbore, ["diameter", "depth"]); sub(f.countersink, ["diameter", "angle"]); sub(f.tilt, ["angle"]); }
  if (f.type === "revolve") sub(f.axis, ["offset"]);
  if (f.type === "base") sub(f.turn, ["offset"]);
  if (f.type === "sketch" || f.type === "base") for (const sh of f.shapes ?? []) {
    sub(sh, ["x", "y", "w", "h", "r", "d"]);
    for (const p of sh.pts ?? []) sub(p, ["x", "y"]);
    for (const c of sh.corners ?? []) sub(c, ["size"]);
  }
  if (f.type === "sketch" || f.type === "base") for (const c of f.constraints ?? []) sub(c, ["value"]);
}

/** Schritte, die ein Schritt ausdrücklich verwendet (Profil, Bahn, Vorlage, Ebene, Körper). */
export function refsOf(f: Feature3D): string[] {
  const out: string[] = [];
  if (f.body) out.push(f.body);
  switch (f.type) {
    case "pattern": out.push(f.source); if (f.kind === "path" && f.path) out.push(f.path); break;
    case "sketch": if (f.planeRef) out.push(f.planeRef); break;
    case "revolve": out.push(f.profile); break;
    case "sweep": if (f.shape === "sketch") out.push(f.profile); out.push(f.path); break;
    case "loft": out.push(...f.profiles); break;
    case "rib": out.push(f.line); break;
    case "mirror": if (f.scope === "features") out.push(...f.sources); if (f.plane === "ref" && f.planeRef) out.push(f.planeRef); break;
    case "combine": out.push(f.target, ...f.tools); break;
  }
  return [...new Set(out.filter(Boolean))];
}

/** Schritte, von denen ein Schritt abhängt (für Abhängigkeitsprüfung und Anzeige). */
export function dependencies(m: Model3D, f: Feature3D): { features: string[]; params: string[] } {
  const exprs = [...exprsOf(f), ...(f.type === "chamfer" ? [f.size] : [])];
  const params = [...new Set(exprs.flatMap(exprRefs).filter((n) => m.parameters.some((p) => p.name === n) || n === "dicke"))];
  const features = [m.features[0]?.id].filter((x): x is string => !!x && x !== f.id);
  features.push(...refsOf(f));
  return { features: [...new Set(features)], params };
}

/** Spätere Schritte, die (auch über Zwischenschritte) auf diesen Schritt aufbauen – in Baumreihenfolge. */
export function dependents(m: Model3D, id: string): Feature3D[] {
  const hit = new Set([id]);
  let grew = true;
  while (grew) { grew = false; for (const f of m.features) if (!hit.has(f.id) && refsOf(f).some((r) => hit.has(r))) { hit.add(f.id); grew = true; } }
  return m.features.filter((f) => f.id !== id && hit.has(f.id));
}

/** Darf der Schritt an diese Stelle? Alles, was er verwendet, muss davor stehen, alles, was ihn verwendet, danach. */
export function canMoveTo(m: Model3D, id: string, to: number): boolean {
  const i = m.features.findIndex((f) => f.id === id);
  if (i < 1 || to < 1 || to >= m.features.length) return false;
  const arr = [...m.features];
  const [f] = arr.splice(i, 1);
  arr.splice(to, 0, f);
  const pos = new Map(arr.map((x, k) => [x.id, k]));
  return arr.every((x, k) => refsOf(x).every((r) => !pos.has(r) || pos.get(r)! < k));
}

/** Erzeugt der Schritt einen eigenen Körper? */
export function makesBody(f: Feature3D): boolean {
  if (f.type === "base") return true;
  if (f.type === "sketch") return !f.profileOnly && f.operation === "add" && !!f.newBody;
  if (f.type === "mirror") return f.scope === "body" && !!f.newBody;
  return (f.type === "revolve" || f.type === "sweep" || f.type === "loft") && f.operation === "add" && !!f.newBody;
}
/** Name eines Körpers: eigener Name oder der des erzeugenden Schritts. */
export function bodyName(m: Model3D, id: string): string {
  return m.bodies?.[id]?.name?.trim() || (m.features[0]?.id === id ? "Hauptkörper" : m.features.find((f) => f.id === id)?.name ?? "Körper");
}

type V3 = [number, number, number];
/** Freie Ebene lesen (siehe SketchFeature.plane). */
export function parsePlane(s: string | undefined): FaceFrame | null {
  if (!s) return null;
  const n = s.split(";").map(Number);
  if (n.length !== 9 || n.some((x) => !Number.isFinite(x))) return null;
  const nz = (v: number[]): V3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const xd = nz(n.slice(3, 6)), nm = nz(n.slice(6, 9));
  const yd: V3 = [nm[1] * xd[2] - nm[2] * xd[1], nm[2] * xd[0] - nm[0] * xd[2], nm[0] * xd[1] - nm[1] * xd[0]];
  return { origin: [n[0], n[1], n[2]], xDir: xd, normal: nm, yDir: yd };
}
export function formatPlane(o: V3, xd: V3, n: V3): string {
  return [...o, ...xd, ...n].map((x) => String(Math.round(x * 1e6) / 1e6 + 0)).join(";");
}
/** Koordinatensystem einer Skizze: freie Ebene (um `level` entlang der Normalen verschoben) oder Hauptfläche. */
export function sketchFrame(f: { face: SketchFace; plane?: string }, level: number, box: Box3, kind: "plate" | "disc" | "shaft" | "solid" | "missing", ref: { x: number; y: number }): FaceFrame {
  const fr = parsePlane(f.plane);
  if (!fr) return faceFrame(f.face, level, box, kind, ref);
  return { ...fr, origin: [fr.origin[0] + fr.normal[0] * level, fr.origin[1] + fr.normal[1] * level, fr.origin[2] + fr.normal[2] * level] };
}
/** Name der Skizzenfläche für Baum und Zeichnung. */
export function sketchPlaneLabel(f: { face: SketchFace; plane?: string; planeLabel?: string }): string {
  return f.plane ? f.planeLabel || "freie Ebene" : SKETCH_FACE_LABEL[f.face];
}

/**
 * Koordinatensystem einer Hilfsebene. Fläche: wie eine Skizze dort, um offset entlang der Normalen verschoben.
 * Achse: Ebene enthält die Achse; Normale bei 0° waagrecht (bei senkrechter Achse nach vorn, −y),
 * um `angle` Grad um die Achse gedreht; y-Richtung = Achsrichtung, Ursprung auf der Achse.
 */
export function planeFrame(p: PlaneFeature, v: (e: string) => number, box: Box3, kind: "plate" | "disc" | "shaft" | "solid" | "missing", ref: { x: number; y: number }): FaceFrame {
  const off = p.offset.trim() ? v(p.offset) : 0;
  if (p.mode === "axis") {
    const a = (p.axis ?? "").split(";").map(Number);
    if (a.length !== 6 || a.some((x) => !Number.isFinite(x))) throw new ExprError("Achse fehlt – runde Fläche antippen und „Ebene durch Achse“ wählen.");
    const nz = (q: number[]): V3 => { const l = Math.hypot(q[0], q[1], q[2]) || 1; return [q[0] / l, q[1] / l, q[2] / l]; };
    const cross = (x: number[], y: number[]): V3 => [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    let d = nz(a.slice(3, 6));
    // Achsrichtung „nach oben“ bzw. nach hinten/rechts drehen, damit die Skizze aufrecht liegt
    const k = Math.abs(d[2]) > 1e-6 ? 2 : Math.abs(d[1]) > 1e-6 ? 1 : 0;
    if (d[k] < 0) d = [-d[0], -d[1], -d[2]];
    // Start-Normale: waagrecht und senkrecht zur Achse; bei senkrechter Achse nach vorn (−y)
    let n0 = cross(d, [0, 0, 1]);
    n0 = Math.hypot(...n0) < 1e-6 ? [0, -1, 0] : nz(n0);
    const t = ((p.angle.trim() ? v(p.angle) : 0) * Math.PI) / 180;
    // Rodrigues: n0 um d drehen (n0 ⟂ d)
    const dn = cross(d, n0);
    const n: V3 = nz([n0[0] * Math.cos(t) + dn[0] * Math.sin(t), n0[1] * Math.cos(t) + dn[1] * Math.sin(t), n0[2] * Math.cos(t) + dn[2] * Math.sin(t)]);
    const x = cross(d, n); // so dass n × x = d (y-Richtung = Achse)
    const o: V3 = [a[0] + n[0] * off, a[1] + n[1] * off, a[2] + n[2] * off];
    return { origin: o, xDir: x, normal: n, yDir: d };
  }
  return sketchFrame(p, (p.level.trim() ? v(p.level) : 0) + off, box, kind, ref);
}
/** Name der Hilfsebene für Baum und Zeichnung. */
export function planeFeatureLabel(p: PlaneFeature): string {
  return p.mode === "axis" ? `durch Achse, ${p.angle || "0"}°` : `${sketchPlaneLabel(p)}${p.offset && p.offset !== "0" ? ` ${p.offset.trim().startsWith("-") ? "" : "+"}${p.offset}` : ""}`;
}
/** Skizze auf einer Hilfsebene: als freie Ebene ausdrücken (für Aufbau, Anzeige, Ansichten). */
export function resolveSketchPlane<T extends SketchFeature>(f: T, m: { features: Feature3D[] }, v: (e: string) => number, box: Box3, kind: "plate" | "disc" | "shaft" | "solid" | "missing", ref: { x: number; y: number }): T {
  if (!f.planeRef) return f;
  const p = m.features.find((x): x is PlaneFeature => x.id === f.planeRef && x.type === "plane");
  if (!p) throw new ExprError("Die Ebene dieser Skizze gibt es nicht mehr.");
  const fr = planeFrame(p, v, box, kind, ref);
  return { ...f, plane: formatPlane(fr.origin, fr.xDir, fr.normal), level: "0", planeLabel: p.name };
}
