/**
 * Ansichten aus dem 3D-Modell (verdeckte Kanten berechnet im CAD-Kern) für die 2D-Ansicht und die Zeichnung.
 * Dieses Modul lädt keinen CAD-Kern; es hält nur das zuletzt berechnete Ergebnis und prüft,
 * ob es noch zum aktuellen Projekt passt (sonst wird es nicht verwendet – nie veraltete Ansichten).
 */
import { bodyFeatureText } from "./featureText";
import type { Project } from "../model";
import { baseOf, importKey, thicknessOf } from "./base";
import { sketchPlaneLabel, EDGE_SET_LABEL, HOLE_FACE_LABEL, evalExpr, evalParameters, type Box3, type Feature3D, type Model3D, type SketchShape } from "./model3d";

/** Polylinie als flache Liste x0, y0, x1, y1, … (Ansichtskoordinaten in mm, y nach oben). */
export type Poly = number[];
export interface ViewLines { visible: Poly[]; hidden: Poly[] }
/**
 * Projektionsmethode 1: Vorderansicht (x = X, y = Z), Draufsicht (x = X, y = −Y, liegt unter der Vorderansicht),
 * Seitenansicht von links (x = −Y, y = Z, liegt rechts der Vorderansicht).
 */
export interface Views3D { key: string; front: ViewLines; top: ViewLines; left: ViewLines; bbox: Box3 }

/** Hat das Modell Schritte, die die Grundform aus 2D verändern? */
export function hasExtras(m: Model3D | null | undefined): boolean {
  return !!m && m.features.some((f) => f.type !== "base" && !f.suppressed);
}

/** Gibt es ein 3D-Teil, aus dem Ansichten berechnet werden? */
export function wants3DViews(p: Project): boolean {
  return !!p.model3d;
}

/** Woher kommt die gerade geöffnete Zeichnung? 2D-Zeichnung → 2D-Ansichten, 3D-CAD → Ansichten des 3D-Teils. */
let sheetSource: "2d" | "3d" = "2d";
export function setSheetSource(s: "2d" | "3d"): void { sheetSource = s; }
export function sheetFrom3D(): boolean { return sheetSource === "3d"; }

/** Schlüssel: Modell + Grundform. Ändert sich eines davon, gelten alte Ansichten nicht mehr. */
export function viewsKey(p: Project): string {
  // Aussehen (Farben) ändert keine Geometrie: nicht neu rechnen
  return JSON.stringify([p.model3d ? { ...p.model3d, look: undefined, fem: undefined, source: undefined } : null, specKey(baseOf(p).spec), thicknessOf(p)]);
}
/** Grundform als Schlüssel; eingelesene Dateien nur über ihren Kurzschlüssel (nicht den ganzen Inhalt) */
export function specKey(s: ReturnType<typeof baseOf>["spec"]): unknown {
  return s.kind === "import" ? { kind: s.kind, format: s.format, key: importKey(s.name, s.data) } : s;
}

let current: Views3D | null = null;
const listeners = new Set<() => void>();
export const views3dStore = {
  set(v: Views3D | null): void { current = v; for (const fn of listeners) fn(); },
  subscribe(fn: () => void): () => void { listeners.add(fn); return () => listeners.delete(fn); },
  /** Ansichten nur, wenn sie zum aktuellen Projekt gehören. */
  for(p: Project): Views3D | null { return current && wants3DViews(p) && current.key === viewsKey(p) ? current : null; },
  /** Zeichnung aus dem 3D-CAD, Ansichten aber noch nicht berechnet */
  pending(p: Project): boolean { return sheetFrom3D() && wants3DViews(p) && !(current && current.key === viewsKey(p)); },
};

const n = (x: number) => (Math.round(x * 1000) / 1000).toString().replace(".", ",");

/** Beschreibung der 3D-Schritte mit ihren ausgerechneten Werten (für das Zeichnungsblatt). Nur eingetragene Werte. */
export function featureLines(p: Project): string[] {
  const m = p.model3d;
  if (!m) return [];
  const t = thicknessOf(p);
  const pr = evalParameters(m.parameters, t ? { dicke: t } : {});
  const v = (e: string) => { try { return n(evalExpr(e, pr.values)); } catch { return "fehlt"; } };
  const out: string[] = [];
  const shapesText = (shapes: SketchShape[]) => shapes.map((s) => s.kind === "poly" ? `Kontur ${(s.pts ?? []).map((q) => `${v(q.x)}/${v(q.y)}`).join(" – ")}${s.closed ? " (geschlossen)" : " (OFFEN)"}` : s.kind === "text" ? `Text „${s.text ?? ""}“ Schrifthöhe ${v(s.h)} ab ${v(s.x)} / ${v(s.y)}` : s.kind === "circle" ? `Kreis Ø${v(s.d)} bei ${v(s.x)} / ${v(s.y)}` : `Rechteck ${v(s.w)} × ${v(s.h)}${s.r && s.r !== "0" ? ` R${v(s.r)}` : ""} Mitte ${v(s.x)} / ${v(s.y)}`).join("; ");
  const line = (f: Feature3D): string | null => {
    if (f.type === "sketch" && f.profileOnly) return null; // Vorlage: steht beim Schritt, der sie verwendet
    const own = bodyFeatureText(f, m, v);
    if (own !== null) return f.type === "base" ? `${own}: ${shapesText(f.shapes ?? [])}` : own;
    switch (f.type) {
      case "base": return f.mode === "sketch" ? `Grundskizze ${shapesText(f.shapes ?? [])}, Höhe ${v(f.height ?? "")}${f.direction === "down" ? " nach unten" : f.direction === "symmetric" ? " symmetrisch" : ""}` : null;
      case "fillet": return `Verrundung R${v(f.radius)}: ${EDGE_SET_LABEL[f.edges]}`;
      case "chamfer": return `Fase ${v(f.size)} × 45°: ${EDGE_SET_LABEL[f.edges]}`;
      case "hole": return `Bohrung Ø${v(f.diameter)}${f.thread ? ` (${f.thread}${f.threadDepth?.trim() ? ` × ${v(f.threadDepth)}` : ""})` : ""} ${f.depthType === "through" ? "durch" : `tief ${v(f.depth)}${f.tipAngle?.trim() ? `, Spitze ${v(f.tipAngle)}°` : ""}`}${f.counterbore ? `, Senkung Ø${v(f.counterbore.diameter)} × ${v(f.counterbore.depth)}` : ""}${f.countersink ? `, Kegelsenkung Ø${v(f.countersink.diameter)} × ${v(f.countersink.angle)}°` : ""}${f.edgeChamfer != null ? `, Fase ${v(f.edgeChamfer)} × 45°` : ""}, ${f.at ? sketchPlaneLabel(f.at) : HOLE_FACE_LABEL[f.face ?? "top"]}, x ${v(f.x)} / y ${v(f.y)}`;
      case "pocket": return `Tasche ${v(f.width)} × ${v(f.length)}, tief ${v(f.depth)}, R${v(f.radius || "0")}, Ecke x ${v(f.x)} / y ${v(f.y)}`;
      case "pattern": {
        const src = m.features.find((x) => x.id === f.source)?.name ?? "?";
        return f.kind === "rect" ? `Muster von „${src}“: ${v(f.countX)} × ${v(f.countY)}, Abstand ${v(f.dx || "0")} / ${v(f.dy || "0")}` : `Kreismuster von „${src}“: ${v(f.count)} Stück, Mitte x ${v(f.cx)} / y ${v(f.cy)}, ${v(f.angle || "360")}°`;
      }
      case "shell": return `Ausgehöhlt, Wand ${v(f.thickness)}, oben offen`;
      case "groove": return `Einstich bei ${v(f.x)}, Breite ${v(f.width)}, Tiefe ${v(f.depth)}`;
      case "thread": return `Gewinde ${f.size || "(Größe fehlt)"} ${f.kind === "internal" ? "innen" : "außen"}, ${f.lengthMode === "full" ? "ganze Fläche" : `Länge ${v(f.length)}`}`;
      case "sketch": {
        const els = shapesText(f.shapes);
        const op = f.operation === "add" ? `${f.newBody ? "eigener Körper" : "aufgesetzt"}, Höhe ${v(f.height)}` : f.through ? "ausgeschnitten, durch" : `ausgeschnitten, tief ${v(f.height)}`;
        const dir = f.planeRef ? (f.side === "both" ? ", beidseitig" : (f.side ?? (f.operation === "add" ? "out" : "in")) === "out" ? ", nach außen" : ", nach innen") : "";
        if (f.planeRef) return `auf ${m.features.find((x) => x.id === f.planeRef)?.name ?? "Ebene"}: ${els}, ${op}${dir}`;
        return `${sketchPlaneLabel(f)}${f.level && f.level !== "0" ? ` (+${v(f.level)})` : ""}: ${els}, ${op}`;
      }
      default: return null; // Hilfsebene: keine Bearbeitung
    }
  };
  m.features.forEach((f) => { if (f.suppressed) return; const l = line(f); if (l) out.push(`${out.length + 1}. ${f.name}: ${l}`); });
  return out;
}
