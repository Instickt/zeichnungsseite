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
}

export interface Calibration {
  /** Millimeter je Bildpunkt des Hintergrunds */
  mmPerPx: number;
  method: "known-length" | "pdf-scale" | "blank";
  /** Klartext, z. B. „Strecke 12,5 m angegeben“ */
  note: string;
}

export interface MeasureLine {
  id: string;
  type: "measure";
  a: Point;
  b: Point;
}

export type PlanElement = MeasureLine;

export type PageKind = "plan" | "photo";

export interface PlanPage {
  id: string;
  kind: PageKind;
  name: string;
  background: Background | null;
  /** null = Maßstab nicht festgelegt */
  calibration: Calibration | null;
  elements: PlanElement[];
}

export interface PlanProject {
  format: typeof PLAN_FORMAT;
  version: number;
  meta: PlanMeta;
  unit: PlanUnit;
  pages: PlanPage[];
  activePageId: string;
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
  return { id: newId("p"), kind, name, background: null, calibration: kind === "plan" ? { mmPerPx: 1, method: "blank", note: "leeres Blatt, gezeichnet in Millimetern" } : null, elements: [] };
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
  };
}

/** Ist der Maßstab der Seite verlässlich festgelegt? */
export function hasScale(page: PlanPage): boolean {
  return page.calibration !== null;
}
