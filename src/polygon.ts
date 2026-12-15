/* Regelmäßiges Vieleck – reine Geometrie (2D-Zeichnung und 3D-Skizze). */
type Pt = { x: number; y: number };

/** Eckpunkte eines regelmäßigen Vielecks mit Umkreisradius R; eine Seite liegt unten waagerecht. */
export function regularPolygon(c: Pt, n: number, R: number): Pt[] {
  const out: Pt[] = [];
  const a0 = -Math.PI / 2 - Math.PI / n;
  for (let k = 0; k < n; k++) {
    const a = a0 + (2 * Math.PI * k) / n;
    out.push({ x: Math.round((c.x + R * Math.cos(a)) * 1e6) / 1e6, y: Math.round((c.y + R * Math.sin(a)) * 1e6) / 1e6 });
  }
  return out;
}
/** Seitenlänge und Schlüsselweite (Abstand gegenüberliegender Seiten bzw. Inkreis-Ø) aus dem Umkreisradius. */
export function polygonSizes(n: number, R: number): { side: number; flats: number } {
  return { side: 2 * R * Math.sin(Math.PI / n), flats: 2 * R * Math.cos(Math.PI / n) };
}
/** Umkreisradius aus der Schlüsselweite (Inkreis-Ø). */
export function radiusFromFlats(n: number, flats: number): number {
  return flats / 2 / Math.cos(Math.PI / n);
}

