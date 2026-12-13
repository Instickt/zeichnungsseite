/**
 * Lokale Skizzenerkennung – läuft vollständig im Browser, ohne KI-Dienst.
 *
 * Aus einem Freihand-Strich wird nach festen, nachvollziehbaren Regeln ein
 * VORSCHLAG erzeugt: entweder ein Kreis (Bohrung) oder ein Vieleck (Kontur).
 * Vorschläge sind immer „geschätzt“ und müssen vom Nutzer übernommen werden.
 * Ist die Einordnung unsicher, wird das im Hinweistext (`note`) gesagt.
 */
import { bounds, dist, distToSegment, roundTo } from "./geometry";
import type { Point } from "./viewport";

export type Recognition =
  | { kind: "circle"; center: Point; diameter: number; note?: string }
  | { kind: "polygon"; points: Point[]; note?: string }
  | { kind: "none"; reason: string };

function pathLength(pts: Point[]): number {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i]);
  return l;
}

/** Ramer-Douglas-Peucker: vereinfacht einen Linienzug auf seine Eckpunkte. */
export function simplify(pts: Point[], eps: number): Point[] {
  if (pts.length < 3) return pts.slice();
  let maxD = 0;
  let idx = 0;
  const a = pts[0], b = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) {
    const d = distToSegment(pts[i], a, b);
    if (d > maxD) {
      maxD = d;
      idx = i;
    }
  }
  if (maxD <= eps) return [a, b];
  const left = simplify(pts.slice(0, idx + 1), eps);
  const right = simplify(pts.slice(idx), eps);
  return left.slice(0, -1).concat(right);
}

function round(p: Point, step: number): Point {
  return { x: roundTo(Math.round(p.x / step) * step), y: roundTo(Math.round(p.y / step) * step) };
}

/**
 * Erkennt einen einzelnen Strich.
 * @param roundStep  auf dieses Raster (mm) werden die Vorschlagswerte gerundet
 */
export function recognizeStroke(raw: Point[], roundStep = 1): Recognition {
  if (raw.length < 5) return { kind: "none", reason: "Der Strich ist zu kurz, um eine Form zu erkennen." };
  const b = bounds(raw)!;
  const diag = Math.hypot(b.maxX - b.minX, b.maxY - b.minY);
  if (diag < 2) return { kind: "none", reason: "Der Strich ist zu klein (unter 2 mm)." };
  const len = pathLength(raw);
  const gap = dist(raw[0], raw[raw.length - 1]);
  const closedRatio = gap / len;
  if (closedRatio > 0.2) {
    return { kind: "none", reason: "Der Strich ist nicht geschlossen. Für eine Kontur bitte die Form in einem Zug umrunden, sodass Anfang und Ende zusammentreffen." };
  }
  const notes: string[] = [];
  if (closedRatio > 0.06) notes.push(`Anfang und Ende liegen etwa ${Math.round(gap)} mm auseinander – als geschlossen angenommen.`);

  // --- Kreistest: Abweichung der Punktabstände vom Mittelpunkt ---
  const cx = raw.reduce((s, p) => s + p.x, 0) / raw.length;
  const cy = raw.reduce((s, p) => s + p.y, 0) / raw.length;
  const radii = raw.map((p) => Math.hypot(p.x - cx, p.y - cy));
  const meanR = radii.reduce((s, r) => s + r, 0) / radii.length;
  const sd = Math.sqrt(radii.reduce((s, r) => s + (r - meanR) ** 2, 0) / radii.length);
  const circleError = sd / meanR;

  // --- Vielecktest ---
  const eps = Math.max(diag * 0.04, 0.5);
  let poly = simplify([...raw, raw[0]], eps);
  poly = poly.slice(0, -1); // geschlossen: letzter = erster
  // sehr nahe Punkte zusammenfassen
  poly = poly.filter((p, i) => i === 0 || dist(p, poly[i - 1]) > diag * 0.05);
  if (poly.length > 1 && dist(poly[0], poly[poly.length - 1]) < diag * 0.05) poly.pop();
  poly = removeCollinear(poly, 12);

  const looksCircle = circleError < 0.08 && poly.length >= 5;
  const maybeCircle = circleError < 0.15;

  if (looksCircle || (maybeCircle && poly.length < 3)) {
    const d = Math.max(roundStep, roundTo(Math.round((meanR * 2) / roundStep) * roundStep));
    if (circleError > 0.08) notes.push("Unsicher: Die Form ist nicht eindeutig rund.");
    return { kind: "circle", center: round({ x: cx, y: cy }, roundStep), diameter: d, note: notes.join(" ") || undefined };
  }
  if (poly.length < 3) return { kind: "none", reason: "Aus dem Strich ließ sich keine Form mit mindestens 3 Ecken ableiten." };

  // Nahezu waagrechte/senkrechte Kanten gerade ausrichten (±10°)
  const straight = axisAlign(poly, 10);
  if (straight.slanted > 0) notes.push(`${straight.slanted} Kante(n) bleiben schräg.`);
  if (maybeCircle && poly.length >= 5) notes.push("Unsicher: Könnte auch eine runde Form sein.");
  const pts = straight.points.map((p) => round(p, roundStep));
  // doppelte Punkte nach dem Runden entfernen
  const clean = pts.filter((p, i) => dist(p, pts[(i + pts.length - 1) % pts.length]) > 1e-9);
  if (clean.length < 3) return { kind: "none", reason: "Die erkannte Form ist zu klein für das gewählte Raster." };
  return { kind: "polygon", points: clean, note: notes.join(" ") || undefined };
}

/** Entfernt Eckpunkte, an denen sich die Richtung um weniger als `deg` Grad ändert. */
function removeCollinear(pts: Point[], deg: number): Point[] {
  let changed = true;
  let out = pts.slice();
  while (changed && out.length > 3) {
    changed = false;
    for (let i = 0; i < out.length; i++) {
      const a = out[(i - 1 + out.length) % out.length], p = out[i], c = out[(i + 1) % out.length];
      const ang1 = Math.atan2(p.y - a.y, p.x - a.x);
      const ang2 = Math.atan2(c.y - p.y, c.x - p.x);
      let d = Math.abs(ang2 - ang1) * (180 / Math.PI);
      if (d > 180) d = 360 - d;
      if (d < deg) {
        out.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  return out;
}

/**
 * Richtet fast waagrechte/senkrechte Kanten exakt aus. Dazu werden die
 * Koordinaten der beteiligten Eckpunkte gemittelt.
 */
function axisAlign(pts: Point[], tolDeg: number): { points: Point[]; slanted: number } {
  const out = pts.map((p) => ({ ...p }));
  const n = out.length;
  const tol = Math.tan((tolDeg * Math.PI) / 180);
  let slanted = 0;
  for (let i = 0; i < n; i++) {
    const a = out[i], b = out[(i + 1) % n];
    const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y);
    if (dy <= dx * tol) {
      const y = (a.y + b.y) / 2;
      a.y = y; b.y = y;
    } else if (dx <= dy * tol) {
      const x = (a.x + b.x) / 2;
      a.x = x; b.x = x;
    } else slanted++;
  }
  return { points: out, slanted };
}
