/**
 * Skizzenelemente als Zeichnung für den CAD-Kern: geschlossene Profile (Rechteck, Kreis, Kontur, Kurve, Text)
 * und offene Bahnen (Linienzug mit Radien, glatte Kurve).
 */
import { draw, drawCircle, drawRoundedRectangle, drawText, getFont, type Drawing } from "replicad";
import type { Font } from "opentype.js";
import { fontSizeFor, missingChars } from "./textFont";
import { ExprError, type SketchFeature, type SketchShape } from "./model3d";
import { curveHandles } from "./sketchDims";

/** Elemente einer Skizze (Rechtecke, Kreise) zu einer gemeinsamen Zeichnung vereinigen. */
export function shapesDrawing(all: SketchFeature["shapes"], v: (e: string) => number): Drawing {
  // Hilfslinien (Achsen, Bezüge) gehören nicht zum Körper
  const shapes = all.filter((s) => !s.aux);
  if (!shapes.length) throw new Error("Die Skizze ist leer – Rechteck oder Kreis hinzufügen.");
  let dr: Drawing | null = null;
  shapes.forEach((sh, i) => {
    const x = sh.kind === "poly" ? 0 : v(sh.x), y = sh.kind === "poly" ? 0 : v(sh.y);
    let d: Drawing;
    if (sh.kind === "poly") {
      const raw = (sh.pts ?? []).map((p, j) => {
        const px = v(p.x), py = v(p.y);
        if (!Number.isFinite(px) || !Number.isFinite(py)) throw new ExprError(`Kontur (Element ${i + 1}), Punkt ${j + 1}: Wert fehlt`);
        return [px, py] as [number, number];
      });
      // doppelte Punkte (auch letzter = erster) entfernen
      const pts = raw.filter((p, j) => { const q = raw[(j + 1) % raw.length]; return j === raw.length - 1 ? Math.hypot(p[0] - raw[0][0], p[1] - raw[0][1]) > 1e-9 : Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-9; });
      if (!sh.closed) throw new ExprError(`Element ${i + 1}: Die Kontur ist nicht geschlossen – nur geschlossene Konturen ergeben einen Körper. Bitte „Kontur schließen“.`);
      if (pts.length < 3) throw new ExprError(`Element ${i + 1}: Eine Kontur braucht mindestens 3 Punkte.`);
      const si = sh.curve ? null : polySelfIntersects(pts);
      if (si) throw new ExprError(`Element ${i + 1}: Die Kontur überschneidet sich selbst (Linie ${si[0] + 1} und ${si[1] + 1}).`);
      // Radien/Fasen an den Ecken (Index wie sh.pts); doppelte Punkte wurden oben entfernt
      const keep = raw.map((p, j) => pts.includes(p) ? j : -1).filter((j) => j >= 0);
      const corners = keep.map((j, k) => {
        const c = sh.corners?.[j];
        if (!c || !c.size.trim()) return null;
        const size = v(c.size);
        if (!(size > 0)) throw new ExprError(`Kontur (Element ${i + 1}), Ecke ${j + 1}: ${c.type === "radius" ? "Radius" : "Fase"} muss größer als 0 sein`);
        return { type: c.type, size, k };
      });
      d = (sh.curve ? tracePen(pts, true) : polyWithCorners(pts, corners, i)) as unknown as Drawing;
    } else if (sh.kind === "text") {
      const txt = (sh.text ?? "").replace(/\s+$/, "");
      if (!txt.trim()) throw new ExprError(`Element ${i + 1}: Der Text fehlt.`);
      const hh = v(sh.h);
      if (!(hh > 0)) throw new ExprError(`Element ${i + 1}: Schrifthöhe muss größer als 0 sein`);
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new ExprError(`Element ${i + 1}: Lage des Textes fehlt`);
      const font = getFont() as unknown as Font | undefined;
      if (!font) throw new Error("Die Schrift für den Text ist noch nicht geladen.");
      const miss = missingChars(font, txt);
      if (miss.length) throw new ExprError(`Element ${i + 1}: Diese Zeichen gibt es in der Schrift nicht: ${miss.join(" ")}`);
      d = drawText(txt, { fontSize: fontSizeFor(font, hh) }).translate(x, y);
    } else if (sh.kind === "circle") {
      const dia = v(sh.d);
      if (!(dia > 0)) throw new ExprError(`Element ${i + 1}: Durchmesser muss größer als 0 sein`);
      d = drawCircle(dia / 2).translate(x, y);
    } else {
      const w = v(sh.w), h = v(sh.h), r = sh.r.trim() ? v(sh.r) : 0;
      if (!(w > 0 && h > 0)) throw new ExprError(`Element ${i + 1}: Breite und Höhe müssen größer als 0 sein`);
      if (r < 0 || r * 2 > Math.min(w, h) + 1e-9) throw new ExprError(`Element ${i + 1}: Eckenradius zu groß`);
      d = drawRoundedRectangle(w, h, r > 0 ? r : 0).translate(x, y);
    }
    dr = dr ? dr.fuse(d) : d;
  });
  return dr as unknown as Drawing;
}

/**
 * Geschlossenes Polygon mit Radien/Fasen an einzelnen Ecken zeichnen. Radius: Kreisbogen tangential an
 * beide Linien (Rückversatz R / tan(θ/2)); Fase: gleiche Schenkellänge auf beiden Linien.
 */
export function polyWithCorners(pts: [number, number][], corners: ({ type: "radius" | "chamfer"; size: number } | null)[], el: number) {
  const n = pts.length;
  type C = { inP: [number, number]; outP: [number, number]; mid: [number, number] | null; d: number };
  const cs: C[] = pts.map((P, i) => {
    const c = corners[i];
    const A = pts[(i - 1 + n) % n], B = pts[(i + 1) % n];
    if (!c) return { inP: P, outP: P, mid: null, d: 0 };
    const la = Math.hypot(A[0] - P[0], A[1] - P[1]), lb = Math.hypot(B[0] - P[0], B[1] - P[1]);
    const u1 = [(A[0] - P[0]) / la, (A[1] - P[1]) / la], u2 = [(B[0] - P[0]) / lb, (B[1] - P[1]) / lb];
    const th = Math.acos(Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1])));
    if (th < 1e-3 || Math.PI - th < 1e-3) throw new ExprError(`Kontur (Element ${el + 1}), Ecke ${i + 1}: gerade Linie – dort ist kein ${c.type === "radius" ? "Radius" : "Fase"} möglich`);
    const d = c.type === "chamfer" ? c.size : c.size / Math.tan(th / 2);
    const inP: [number, number] = [P[0] + u1[0] * d, P[1] + u1[1] * d];
    const outP: [number, number] = [P[0] + u2[0] * d, P[1] + u2[1] * d];
    let mid: [number, number] | null = null;
    if (c.type === "radius") {
      const bx = u1[0] + u2[0], by = u1[1] + u2[1], bl = Math.hypot(bx, by);
      const b = [bx / bl, by / bl];
      const cd = c.size / Math.sin(th / 2);
      mid = [P[0] + b[0] * (cd - c.size), P[1] + b[1] * (cd - c.size)];
    }
    return { inP, outP, mid, d };
  });
  // Platz auf jeder Linie prüfen
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const len = Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]);
    if (cs[i].d + cs[j].d > len + 1e-9) throw new ExprError(`Kontur (Element ${el + 1}): Radius/Fase an Ecke ${i + 1} oder ${j + 1} ist zu groß für die Linie dazwischen`);
  }
  // Start in der Mitte der ersten Linie, dann jede Ecke (1 … n-1, 0), zurück zum Start
  const s0: [number, number] = [(cs[0].outP[0] + cs[1 % n].inP[0]) / 2, (cs[0].outP[1] + cs[1 % n].inP[1]) / 2];
  let pen = draw(s0);
  const same = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9;
  let cur = s0;
  for (let k = 1; k <= n; k++) {
    const c = cs[k % n];
    if (!same(cur, c.inP)) { pen = pen.lineTo(c.inP); cur = c.inP; }
    if (c.d > 0) {
      pen = c.mid ? pen.threePointsArcTo(c.outP, c.mid) : pen.lineTo(c.outP);
      cur = c.outP;
    }
  }
  return pen.close();
}

/** Schneiden sich zwei nicht benachbarte Linien eines geschlossenen Polygons? Liefert deren Nummern. */
export function polySelfIntersects(p: [number, number][]): [number, number] | null {
  const n = p.length;
  const cr = (a: number[], b: number[], c: number[]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const on = (a: number[], b: number[], c: number[]) => Math.min(a[0], b[0]) - 1e-9 <= c[0] && c[0] <= Math.max(a[0], b[0]) + 1e-9 && Math.min(a[1], b[1]) - 1e-9 <= c[1] && c[1] <= Math.max(a[1], b[1]) + 1e-9;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (j === i + 1 || (i === 0 && j === n - 1)) continue;
    const a = p[i], b = p[(i + 1) % n], c = p[j], d = p[(j + 1) % n];
    const d1 = cr(c, d, a), d2 = cr(c, d, b), d3 = cr(a, b, c), d4 = cr(a, b, d);
    if (((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9))) return [i, j];
    if ((Math.abs(d1) <= 1e-9 && on(c, d, a)) || (Math.abs(d2) <= 1e-9 && on(c, d, b)) || (Math.abs(d3) <= 1e-9 && on(a, b, c)) || (Math.abs(d4) <= 1e-9 && on(a, b, d))) return [i, j];
  }
  return null;
}

type P2 = [number, number];
const num = (pts: P2[]) => pts.map(([u, v]) => ({ u, v }));

/** Glatte Kurve durch die Punkte (gleiche Rechnung wie die Anzeige). */
export function tracePen(pts: P2[], closed: boolean) {
  const hs = curveHandles(num(pts), closed);
  let pen = draw(pts[0]);
  hs.forEach((q, i) => { const e = pts[(i + 1) % pts.length]; pen = pen.cubicBezierCurveTo(e, [q.c1.u, q.c1.v], [q.c2.u, q.c2.v]); });
  return closed ? pen.close() : pen.done();
}

/** Punkte einer Kontur als Zahlen (doppelte hintereinander entfernt), mit Ecken-Radius/Fase je Punkt. */
export function polyNumbers(sh: SketchShape, v: (e: string) => number): { pts: P2[]; corners: ({ type: "radius" | "chamfer"; size: number } | null)[] } {
  const pts: P2[] = [], corners: ({ type: "radius" | "chamfer"; size: number } | null)[] = [];
  (sh.pts ?? []).forEach((p, j) => {
    const q: P2 = [v(p.x), v(p.y)];
    const l = pts.at(-1);
    if (l && Math.hypot(l[0] - q[0], l[1] - q[1]) < 1e-9) return;
    pts.push(q);
    const c = sh.corners?.[j];
    corners.push(c && c.size.trim() ? { type: c.type, size: v(c.size) } : null);
  });
  return { pts, corners };
}

/** Offener Linienzug (Bahn, Rippenlinie) als Zeichenstift; Radien und Fasen an den inneren Ecken. Der Stift bleibt offen. */
export function openPen(sh: SketchShape, v: (e: string) => number) {
  const { pts, corners } = polyNumbers(sh, v);
  if (pts.length < 2) throw new ExprError("Die Linie braucht mindestens 2 Punkte.");
  let pen = draw(pts[0]);
  if (sh.curve && pts.length > 2) {
    curveHandles(num(pts), false).forEach((q, i) => { pen = pen.cubicBezierCurveTo(pts[i + 1], [q.c1.u, q.c1.v], [q.c2.u, q.c2.v]); });
    return { pen, pts };
  }
  let used = 0; // von der vorigen Ecke auf dieser Linie schon verbraucht
  for (let i = 1; i < pts.length; i++) {
    const P = pts[i], A = pts[i - 1], B = pts[i + 1], c = B ? corners[i] : null;
    const la = Math.hypot(A[0] - P[0], A[1] - P[1]);
    if (!c || !(c.size > 0)) { if (used > la + 1e-9) throw new ExprError(`Radius an Ecke ${i} ist zu groß für die Linie dahinter`); pen = pen.lineTo(P); used = 0; continue; }
    const lb = Math.hypot(B[0] - P[0], B[1] - P[1]);
    const u1: P2 = [(A[0] - P[0]) / la, (A[1] - P[1]) / la], u2: P2 = [(B[0] - P[0]) / lb, (B[1] - P[1]) / lb];
    const th = Math.acos(Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1])));
    if (Math.PI - th < 1e-3) { pen = pen.lineTo(P); used = 0; continue; }
    const d = c.type === "chamfer" ? c.size : c.size / Math.tan(th / 2);
    if (used + d > la + 1e-9 || d > lb + 1e-9) throw new ExprError(`${c.type === "radius" ? "Radius" : "Fase"} an Ecke ${i + 1} ist zu groß für die Linien daneben`);
    const t1: P2 = [P[0] + u1[0] * d, P[1] + u1[1] * d], t2: P2 = [P[0] + u2[0] * d, P[1] + u2[1] * d];
    if (la - used - d > 1e-9) pen = pen.lineTo(t1);
    if (c.type === "chamfer") pen = pen.lineTo(t2);
    else {
      const bx = u1[0] + u2[0], by = u1[1] + u2[1], bl = Math.hypot(bx, by), k = c.size / Math.sin(th / 2) - c.size;
      pen = pen.threePointsArcTo(t2, [P[0] + (bx / bl) * k, P[1] + (by / bl) * k]);
    }
    used = d;
  }
  return { pen, pts };
}
