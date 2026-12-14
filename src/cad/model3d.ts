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

export type Expr = string;

export type EdgeSet = "vertical" | "top" | "bottom" | "all";
export const EDGE_SET_LABEL: Record<EdgeSet, string> = {
  vertical: "senkrechte Außenkanten",
  top: "Kanten der Oberseite",
  bottom: "Kanten der Unterseite",
  all: "alle Kanten",
};

interface FeatureBase {
  id: string;
  name: string;
  /** unterdrückt = wird bei der Berechnung übersprungen */
  suppressed?: boolean;
}

/** Grundkörper aus der 2D-Konstruktion. */
export interface BaseFeature extends FeatureBase {
  type: "base";
  /** Platte/Scheibe: Extrusion; Welle: Rotation um die Mittellinie */
  mode: "extrude" | "revolve";
  /** Extrusion: Richtung ab der Skizzenebene */
  direction: "up" | "down" | "symmetric";
  /** Rotation: Winkel in Grad (Standard 360) */
  angle: Expr;
}
export interface FilletFeature extends FeatureBase { type: "fillet"; radius: Expr; edges: EdgeSet }
export interface ChamferFeature extends FeatureBase { type: "chamfer"; size: Expr; edges: EdgeSet }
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
}
/** Rechteckige Tasche von der Oberseite. */
export interface PocketFeature extends FeatureBase {
  type: "pocket";
  x: Expr; y: Expr; width: Expr; length: Expr; depth: Expr;
  /** Eckenradius der Tasche (0 = scharf) */
  radius: Expr;
}
/** Muster eines vorhandenen Schritts (Bohrung oder Tasche). */
export interface PatternFeature extends FeatureBase {
  type: "pattern";
  source: string;
  kind: "rect" | "circular";
  countX: Expr; countY: Expr; dx: Expr; dy: Expr;
  /** Kreismuster: Anzahl, Mittelpunkt, Gesamtwinkel */
  count: Expr; cx: Expr; cy: Expr; angle: Expr;
}
/** Umlaufender Einstich (Rotationsausschnitt) an einer Welle: Lage ab linker Stirnseite, Breite, Tiefe (radial). */
export interface GrooveFeature extends FeatureBase { type: "groove"; x: Expr; width: Expr; depth: Expr }
/** Aushöhlen: Wandstärke, Oberseite offen. */
export interface ShellFeature extends FeatureBase { type: "shell"; thickness: Expr }

export type Feature3D = BaseFeature | FilletFeature | ChamferFeature | HoleFeature | PocketFeature | PatternFeature | ShellFeature | GrooveFeature;

export const FEATURE_LABEL: Record<Feature3D["type"], string> = {
  base: "Grundkörper",
  fillet: "Verrundung",
  chamfer: "Fase",
  hole: "Bohrung",
  pocket: "Tasche",
  pattern: "Muster",
  shell: "Aushöhlen",
  groove: "Einstich",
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

export interface Model3D {
  features: Feature3D[];
  parameters: Parameter[];
  material: Material;
}

export function emptyModel3D(mode: BaseFeature["mode"]): Model3D {
  return {
    features: [{ id: newId("f"), type: "base", name: "Grundkörper", mode, direction: "up", angle: "360" }],
    parameters: [],
    material: { name: "", density: null },
  };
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

/** Schritte, von denen ein Schritt abhängt (für Abhängigkeitsprüfung und Anzeige). */
export function dependencies(m: Model3D, f: Feature3D): { features: string[]; params: string[] } {
  const exprs = Object.values(f).filter((v): v is string => typeof v === "string");
  if (f.type === "hole" && f.counterbore) exprs.push(f.counterbore.diameter, f.counterbore.depth);
  const params = [...new Set(exprs.flatMap(exprRefs).filter((n) => m.parameters.some((p) => p.name === n) || n === "dicke"))];
  const features = [m.features[0]?.id].filter((x): x is string => !!x && x !== f.id);
  if (f.type === "pattern" && f.source) features.push(f.source);
  return { features: [...new Set(features)], params };
}
