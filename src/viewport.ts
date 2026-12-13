/**
 * Ansicht (Viewport): rechnet zwischen Bildschirm-Pixeln und Zeichnungs-Koordinaten um.
 *
 * Zeichnungs-Koordinaten sind immer Millimeter, die y-Achse zeigt nach OBEN
 * (wie in technischen Zeichnungen üblich). Der Bildschirm hat y nach UNTEN.
 */

export interface Point {
  x: number;
  y: number;
}

export const MIN_SCALE = 0.05; // Pixel pro mm (stark herausgezoomt)
export const MAX_SCALE = 200; // Pixel pro mm (stark hineingezoomt)

export class Viewport {
  /** Mittelpunkt der Ansicht in mm */
  center: Point = { x: 0, y: 0 };
  /** Pixel pro Millimeter */
  scale = 4;
  /** Zoomgrenzen (Pixel pro mm); die Planung braucht für große Hallen kleinere Werte */
  minScale = MIN_SCALE;
  maxScale = MAX_SCALE;
  /** Größe der Zeichenfläche in Pixeln */
  width = 800;
  height = 600;

  setSize(width: number, height: number): void {
    this.width = width;
    this.height = height;
  }

  toScreen(p: Point): Point {
    return {
      x: (p.x - this.center.x) * this.scale + this.width / 2,
      y: this.height / 2 - (p.y - this.center.y) * this.scale,
    };
  }

  toWorld(p: Point): Point {
    return {
      x: (p.x - this.width / 2) / this.scale + this.center.x,
      y: (this.height / 2 - p.y) / this.scale + this.center.y,
    };
  }

  /** Verschiebt die Ansicht um dx/dy Bildschirm-Pixel. */
  panBy(dxPx: number, dyPx: number): void {
    this.center = {
      x: this.center.x - dxPx / this.scale,
      y: this.center.y + dyPx / this.scale,
    };
  }

  /**
   * Zoomt um den Faktor `factor`, wobei der Bildschirmpunkt `anchor`
   * an derselben Stelle der Zeichnung bleibt (z. B. unter dem Mauszeiger).
   */
  zoomAt(anchor: Point, factor: number): void {
    const before = this.toWorld(anchor);
    this.scale = clamp(this.scale * factor, this.minScale, this.maxScale);
    const after = this.toWorld(anchor);
    this.center = {
      x: this.center.x + (before.x - after.x),
      y: this.center.y + (before.y - after.y),
    };
  }

  /** Sichtbarer Bereich in mm. */
  visibleWorldRect(): { minX: number; minY: number; maxX: number; maxY: number } {
    const a = this.toWorld({ x: 0, y: this.height });
    const b = this.toWorld({ x: this.width, y: 0 });
    return { minX: a.x, minY: a.y, maxX: b.x, maxY: b.y };
  }

  /** Passt die Ansicht so an, dass das Rechteck (mm) vollständig sichtbar ist. */
  fitRect(minX: number, minY: number, maxX: number, maxY: number, paddingPx = 40): void {
    const w = Math.max(maxX - minX, 1);
    const h = Math.max(maxY - minY, 1);
    const sx = (this.width - 2 * paddingPx) / w;
    const sy = (this.height - 2 * paddingPx) / h;
    this.scale = clamp(Math.min(sx, sy), this.minScale, this.maxScale);
    this.center = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  }
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * Wählt einen Rasterabstand aus der Reihe 1–2–5 (in der gewählten Einheit),
 * sodass die Linien auf dem Bildschirm mindestens `minPx` Pixel auseinanderliegen.
 * Rückgabe in mm. `mmPerUnit` = 1 für mm, 10 für cm, 25,4 für Zoll.
 */
export function gridStep(scale: number, minPx = 12, mmPerUnit = 1): number {
  const steps = [1, 2, 5];
  let magnitude = 0.001;
  for (let i = 0; i < 60; i++) {
    for (const s of steps) {
      const stepUnit = roundNice(s * magnitude);
      if (stepUnit * mmPerUnit * scale >= minPx) return stepUnit * mmPerUnit;
    }
    magnitude *= 10;
  }
  return 1000 * mmPerUnit;
}

function roundNice(v: number): number {
  return Math.round(v * 1e6) / 1e6;
}
