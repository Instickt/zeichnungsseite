/**
 * Nut mit runden Enden: Geometrie, Maße setzen, Beschriftung, Prüfungen.
 * Alle Werte in mm. Reine Logik ohne Oberfläche.
 */
import { dist, distToSegment, roundTo } from "./geometry";
import { slotLength, type Slot } from "./model";
import type { Point } from "./viewport";

const EPS = 1e-6;

/** Richtung vom Start- zum Endpunkt (Einheitsvektor); bei Länge 0 waagrecht. */
export function slotDir(s: Slot): Point {
  const l = dist(s.start, s.end);
  return l < EPS ? { x: 1, y: 0 } : { x: (s.end.x - s.start.x) / l, y: (s.end.y - s.start.y) / l };
}

export function isSlotAxisAligned(s: Slot): boolean {
  return Math.abs(s.start.x - s.end.x) < EPS || Math.abs(s.start.y - s.end.y) < EPS;
}

/** Umriss als Polygon (zwei Halbkreise und zwei Geraden). */
export function slotOutline(s: Slot, segments = 16): Point[] {
  const d = slotDir(s);
  const r = s.width / 2;
  const base = Math.atan2(d.y, d.x);
  const arc = (c: Point, from: number) =>
    Array.from({ length: segments + 1 }, (_, i) => {
      const a = from + (Math.PI * i) / segments;
      return { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) };
    });
  // Ende: von −90° bis +90° relativ zur Richtung, Anfang: von +90° bis +270°
  return [...arc(s.end, base - Math.PI / 2), ...arc(s.start, base + Math.PI / 2)];
}

export function hitSlot(s: Slot, p: Point, r: number): boolean {
  const d = distToSegment(p, s.start, s.end);
  return d <= s.width / 2 + r;
}

/** Setzt die Gesamtlänge (Startpunkt bleibt). */
export function setSlotLength(s: Slot, length: number): string | null {
  if (!(length > s.width + EPS)) return "Die Länge muss größer als die Breite sein.";
  const d = slotDir(s);
  const c = length - s.width;
  s.end = { x: roundTo(s.start.x + d.x * c), y: roundTo(s.start.y + d.y * c) };
  s.lengthStatus = "confirmed";
  return null;
}

/** Setzt die Breite. Ist die Länge schon bestätigt, bleibt die Gesamtlänge gleich. */
export function setSlotWidth(s: Slot, width: number): string | null {
  if (!(width > 0)) return "Die Breite muss größer als 0 sein.";
  const L = slotLength(s);
  if (s.lengthStatus === "confirmed") {
    if (!(L > width + EPS)) return "Die Breite muss kleiner als die bestätigte Länge sein.";
    s.width = width;
    const d = slotDir(s);
    s.end = { x: roundTo(s.start.x + d.x * (L - width)), y: roundTo(s.start.y + d.y * (L - width)) };
  } else s.width = width;
  s.widthStatus = "confirmed";
  return null;
}

/** Durchgehend = Langloch, mit Tiefe = Nut. */
export function slotName(s: Pick<Slot, "depthType">): "Langloch" | "Nut" {
  return s.depthType === "through" ? "Langloch" : "Nut";
}

/** Beschriftung nur aus bestätigten bzw. eingegebenen Werten. */
export function slotCalloutLines(s: Slot, f: (mm: number) => string, drawn = false): string[] {
  const parts: string[] = [];
  if (s.widthStatus === "confirmed") parts.push(`Breite ${f(s.width)}`);
  else if (drawn) parts.push(`Breite ≈${f(s.width)}`);
  if (s.lengthStatus === "confirmed") parts.push(`Länge ${f(slotLength(s))}`);
  else if (drawn) parts.push(`Länge ≈${f(slotLength(s))}`);
  const depth = s.depthType === "through" ? "" : s.depth !== null ? `tief ${f(s.depth)}` : "";
  const lines = [`${slotName(s)}${parts.length ? " " + parts.join(" × ") : ""}`];
  if (depth) lines.push(depth);
  return parts.length ? lines : [];
}

export const SLOT_DEPTH_LABEL = { through: "durchgehend", blind: "mit Tiefe (nicht durchgehend)" } as const;
