/** Erkannte Wände und Öffnungen (Bildpunkte) in Gebäudeelemente des Blatts (mm) umrechnen. Reine Geometrie. */
import type { Point } from "../viewport";
import { DOOR_DEFAULT, doorLeaf, openingGeo, outlineOf, pointInPolygon } from "./building";
import type { Background, Opening, Wall } from "./model";
import type { DetectResult } from "./planDetect";

export interface DetectedPlan {
  walls: Wall[];
  openings: Opening[];
  /** Öffnungen ohne Türzeichen im Plan (Kennung) */
  unsure: Set<string>;
  /** Wände, die es auf der Ebene schon gab */
  skipped: number;
}

/** Türen nach Bogen drehen; ohne Bogen bleibt die Grundstellung. */
function setFlip(o: Opening, wall: Wall, hinge: Point | null): void {
  if (!hinge) return;
  let best = Infinity, flip = 0;
  for (const f of [0, 1]) {
    const g = openingGeo({ ...o, flip: f }, wall);
    if (!g) return;
    const d = Math.hypot(doorLeaf({ ...o, flip: f }, g).hinge.x - hinge.x, doorLeaf({ ...o, flip: f }, g).hinge.y - hinge.y);
    if (d < best) { best = d; flip = f; }
  }
  o.flip = flip;
}

/** Ist die Wand (überwiegend) schon gezeichnet? */
function covered(w: Wall, existing: Wall[]): boolean {
  const P = w.points, a = { x: (P[0].x + P[3].x) / 2, y: (P[0].y + P[3].y) / 2 }, b = { x: (P[1].x + P[2].x) / 2, y: (P[1].y + P[2].y) / 2 };
  let n = 0;
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  existing = existing.filter((e) => e.shape === "round" || (e.points.some((q) => q.x >= x0) && e.points.some((q) => q.x <= x1) && e.points.some((q) => q.y >= y0) && e.points.some((q) => q.y <= y1)));
  for (let i = 0; i < 20; i++) {
    const t = (i + 0.5) / 20, q = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    if (existing.some((e) => pointInPolygon(q, outlineOf(e)))) n++;
  }
  return n >= 12;
}

export function buildDetected(r: DetectResult, bg: Pick<Background, "x" | "y">, mmPerPx: number, existing: Wall[], id: (p: string) => string): DetectedPlan {
  const W = (p: Point): Point => ({ x: Math.round((bg.x ?? 0) + p.x * mmPerPx), y: Math.round((bg.y ?? 0) - p.y * mmPerPx) });
  const walls: Wall[] = [], openings: Opening[] = [], unsure = new Set<string>();
  let skipped = 0;
  r.walls.forEach((f, i) => {
    const wall: Wall = { id: id("wand"), type: "wall", shape: "rect", points: f.points.map(W), height: null };
    if (covered(wall, existing)) { skipped++; return; }
    walls.push(wall);
    for (const q of r.openings) {
      if (q.wall !== i) continue;
      // Breite wie im Bild gemessen, auf ganze Zentimeter
      const width = Math.round((q.width * mmPerPx) / 10) * 10;
      const o: Opening = { id: id(q.kind === "door" ? "tuer" : "fenster"), type: "opening", kind: q.kind, wallId: wall.id, at: W(q.at), angle: 0, width, height: q.kind === "door" ? DOOR_DEFAULT.height : null, sill: q.kind === "door" ? 0 : null, flip: 0 };
      const g = openingGeo(o, wall);
      if (!g) continue;
      o.at = g.at;
      o.angle = (Math.atan2(g.u.y, g.u.x) * 180) / Math.PI;
      if (q.kind === "door") setFlip(o, wall, q.hinge && W(q.hinge));
      if (!q.sure) unsure.add(o.id);
      openings.push(o);
    }
  });
  return { walls, openings, unsure, skipped };
}
