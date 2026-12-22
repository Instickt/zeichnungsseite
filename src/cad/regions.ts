/**
 * Bereiche einer Skizze: geschlossene Elemente (Rechteck, Kreis, Kontur, übernommene Kanten) teilen die Fläche in
 * Bereiche. Ein Bereich ist eindeutig durch die Elemente bestimmt, in denen er liegt („Schlüssel“ = deren ids,
 * sortiert, mit „+“ verbunden). Beispiel Fläche mit Kreis: „fläche“ = Fläche ohne Kreis, „fläche+kreis“ = Kreis.
 * Für die Anzeige werden die Bereiche als Vielecke angenähert; der 3D-Kern rechnet sie exakt (Schnitt/Abzug).
 */
import polygonClipping, { type MultiPolygon, type Polygon } from "polygon-clipping";
import { ExprError, type SketchFeature, type SketchShape, type TurnAxis } from "./model3d";
import { geoOf, linePoints, type UV } from "./sketchDims";

/** Elemente, die eine Fläche umschließen (offene Linienzüge zählen nicht) */
export function closedShapes(shapes: SketchShape[]): SketchShape[] {
  return shapes.filter((s) => !s.aux && (s.kind !== "poly" || (s.closed && (s.pts?.length ?? 0) >= 3)));
}

/** Umriss eines Elements als Vieleck (Kreis angenähert) */
export function shapeRing(sh: SketchShape, val: (e: string) => number): UV[] | null {
  const g = geoOf(sh, val);
  if (!g) return null;
  if (g.kind === "circle") return Array.from({ length: 72 }, (_, i) => ({ u: g.cx + (g.d / 2) * Math.cos((i / 72) * 2 * Math.PI), v: g.cy + (g.d / 2) * Math.sin((i / 72) * 2 * Math.PI) }));
  if (g.kind === "poly") return g.closed && g.pts.length >= 3 ? g.pts : null;
  return [{ u: g.x0, v: g.y0 }, { u: g.x1, v: g.y0 }, { u: g.x1, v: g.y1 }, { u: g.x0, v: g.y1 }];
}

function inRing(r: UV[], p: UV): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if ((a.v > p.v) !== (b.v > p.v) && p.u < ((b.u - a.u) * (p.v - a.v)) / (b.v - a.v) + a.u) inside = !inside;
  }
  return inside;
}

export const regionKey = (ids: string[]): string => [...ids].sort().join("+");
export const regionIds = (key: string): string[] => key.split("+").filter(Boolean);

/** Bereich unter dem Punkt (null = außerhalb aller Elemente) */
export function regionAt(shapes: SketchShape[], val: (e: string) => number, p: UV): string | null {
  const ids = closedShapes(shapes).filter((s) => { const r = shapeRing(s, val); return !!r && inRing(r, p); }).map((s) => s.id);
  return ids.length ? regionKey(ids) : null;
}

/** Gewählte Bereiche, deren Elemente es noch alle gibt */
export function activeRegions(f: Pick<SketchFeature, "shapes" | "regions">): string[] {
  const ids = new Set(closedShapes(f.shapes).map((s) => s.id));
  return (f.regions ?? []).filter((k) => { const l = regionIds(k); return l.length > 0 && l.every((i) => ids.has(i)); });
}

/** Fläche eines Bereichs (angenähert): Schnitt seiner Elemente minus alle anderen */
export function regionPolygons(shapes: SketchShape[], val: (e: string) => number, key: string): MultiPolygon {
  const ins = new Set(regionIds(key));
  const rings = new Map<string, Polygon>();
  for (const s of closedShapes(shapes)) { const r = shapeRing(s, val); if (r) rings.set(s.id, [r.map((q) => [q.u, q.v] as [number, number])]); }
  const inside = [...ins].map((i) => rings.get(i)).filter((x): x is Polygon => !!x);
  if (inside.length !== ins.size || !inside.length) return [];
  let res: MultiPolygon = [inside[0]];
  try {
    for (const q of inside.slice(1)) res = polygonClipping.intersection(res, q);
    for (const [id, q] of rings) if (!ins.has(id) && res.length) res = polygonClipping.difference(res, q);
  } catch { return []; }
  return res;
}

/** Alle Bereiche, in die die Elemente die Fläche teilen (für Tests und die Anzeige) */
export function allRegions(shapes: SketchShape[], val: (e: string) => number): string[] {
  const cs = closedShapes(shapes), out = new Set<string>();
  const n = cs.length;
  if (n > 10) return [];
  for (let m = 1; m < 1 << n; m++) {
    const key = regionKey(cs.filter((_, i) => m & (1 << i)).map((s) => s.id));
    if (regionPolygons(shapes, val, key).length) out.add(key);
  }
  return [...out];
}

/**
 * Fläche aus den Dreiecken eines Netzes, die in der Ebene liegen und nach außen (Normale) zeigen: Umrisse als
 * geschlossene Konturen (außen und Löcher), in Ebenenkoordinaten. Punkte auf einer Geraden werden zusammengefasst.
 */
export function faceOutline(tris: [UV, UV, UV][]): UV[][] {
  if (!tris.length) return [];
  const polys: Polygon[] = tris.map((t) => [t.map((q) => [q.u, q.v] as [number, number])]);
  let u: MultiPolygon = [];
  try {
    // in Häppchen vereinigen (schneller und stabiler als alles auf einmal)
    for (let i = 0; i < polys.length; i += 200) u = polygonClipping.union(u, ...polys.slice(i, i + 200));
  } catch { return []; }
  const out: UV[][] = [];
  for (const poly of u) for (const ring of poly) {
    let pts = ring.slice(0, -1).map(([a, b]) => ({ u: Math.round(a * 1000) / 1000, v: Math.round(b * 1000) / 1000 }));
    // Punkte auf einer Geraden entfernen
    let changed = true;
    while (changed && pts.length > 3) {
      changed = false;
      for (let i = 0; i < pts.length && pts.length > 3; i++) {
        const a = pts[(i + pts.length - 1) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
        const cr = (b.u - a.u) * (c.v - a.v) - (b.v - a.v) * (c.u - a.u);
        const len = Math.hypot(c.u - a.u, c.v - a.v);
        if (Math.hypot(b.u - a.u, b.v - a.v) < 1e-6 || Math.abs(cr) / (len || 1) < 1e-4) { pts.splice(i, 1); changed = true; i--; }
      }
    }
    if (pts.length >= 3) out.push(pts);
  }
  return out;
}

/* ---------------- Drehachse und Bahn einer Vorlage (auch für die Anzeige ohne CAD-Kern) ---------------- */

const quiet = (v: (e: string) => number) => (e: string) => { try { return v(e); } catch { return NaN; } };
/** Drehachse in Skizzenkoordinaten: Punkt und Richtung. */
export function turnAxis2d(shapes: SketchShape[], a: TurnAxis, v: (e: string) => number): { p: UV; d: UV } {
  const off = a.offset.trim() ? v(a.offset) : 0;
  if (a.at === "v0") return { p: { u: off, v: 0 }, d: { u: 0, v: 1 } };
  if (a.at === "u0") return { p: { u: 0, v: off }, d: { u: 1, v: 0 } };
  if (a.at === "line") {
    const l = shapes.find((s) => s.id === a.line);
    if (!l) throw new ExprError("Die Linie für die Drehachse gibt es nicht mehr – bitte die Achse neu wählen.");
    const g = geoOf(l, quiet(v));
    if (!g || g.kind !== "poly" || g.pts.length < 2) throw new ExprError("Die Linie für die Drehachse hat keine vollständigen Maße.");
    const [p, q] = g.pts, L = Math.hypot(q.u - p.u, q.v - p.v);
    if (L < 1e-9) throw new ExprError("Die Linie für die Drehachse hat keine Länge.");
    const d = { u: (q.u - p.u) / L, v: (q.v - p.v) / L };
    return { p: { u: p.u - d.v * off, v: p.v + d.u * off }, d };
  }
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const s of closedShapes(shapes)) {
    if (s.aux || s.ref) continue;
    for (const q of linePoints(s, quiet(v))?.pts ?? []) { u0 = Math.min(u0, q.u); u1 = Math.max(u1, q.u); v0 = Math.min(v0, q.v); v1 = Math.max(v1, q.v); }
  }
  if (!Number.isFinite(u0)) throw new ExprError("Das Profil hat noch keine vollständigen Maße.");
  if (off < 0) throw new ExprError("Abstand zur Achse bitte ohne Vorzeichen eintragen (0 = Achse am Profilrand).");
  if (a.at === "left") return { p: { u: u0 - off, v: 0 }, d: { u: 0, v: 1 } };
  if (a.at === "right") return { p: { u: u1 + off, v: 0 }, d: { u: 0, v: 1 } };
  if (a.at === "bottom") return { p: { u: 0, v: v0 - off }, d: { u: 1, v: 0 } };
  return { p: { u: 0, v: v1 + off }, d: { u: 1, v: 0 } };
}

/** Bahn einer Skizze: erste passende Linie (offen bevorzugt, sonst geschlossene Form als Ring). */
export function pathShape(f: SketchFeature): SketchShape {
  const own = f.shapes.filter((s) => !s.ref && s.kind !== "text");
  const open = own.filter((s) => s.kind === "poly" && !s.closed && !s.aux);
  const s = open[0] ?? own.find((x) => !x.aux) ?? own[0];
  if (!s) throw new ExprError(`„${f.name}“ enthält keine Linie – für die Bahn eine Linie oder Kurve zeichnen.`);
  if (open.length > 1) throw new ExprError(`„${f.name}“ enthält ${open.length} getrennte Linien – die Bahn muss eine durchgehende Linie sein.`);
  return s;
}
