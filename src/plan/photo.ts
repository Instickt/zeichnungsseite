/**
 * Fotos ausrichten und entzerren – alles lokal im Browser.
 *
 * - Drehen (90°-Schritte oder so, dass eine markierte Kante waagrecht/senkrecht liegt)
 * - Perspektive entzerren über eine rechteckige Fläche: 4 Ecken antippen oder zwei Kantenpaare
 *   (je zwei in Wirklichkeit parallele Kanten) nachziehen. Mit bekannter Breite und Höhe der
 *   Fläche ergibt sich auch der Maßstab – gültig nur in der Ebene dieser Fläche.
 * Das Original bleibt immer erhalten.
 */
import type { Point } from "../viewport";

/** 3×3-Matrix zeilenweise */
export type Mat3 = [number, number, number, number, number, number, number, number, number];

/** Homographie, die die 4 Quellpunkte auf die 4 Zielpunkte abbildet (DLT, h33 = 1). */
export function homography(src: Point[], dst: Point[]): Mat3 {
  if (src.length !== 4 || dst.length !== 4) throw new Error("Es werden genau 4 Punkte gebraucht.");
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i], { x: u, y: v } = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  const h = solve(A, b);
  if (!h) throw new Error("Die 4 Punkte liegen (fast) auf einer Linie. Bitte die Ecken einer Fläche wählen.");
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-12) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}

export function applyH(H: Mat3, p: Point): Point & { w: number } {
  const w = H[6] * p.x + H[7] * p.y + H[8];
  return { x: (H[0] * p.x + H[1] * p.y + H[2]) / w, y: (H[3] * p.x + H[4] * p.y + H[5]) / w, w };
}

export function invert(H: Mat3): Mat3 {
  const [a, b, c, d, e, f, g, h, i] = H;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-15) throw new Error("Die Entzerrung ist nicht umkehrbar.");
  const inv = [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map((v) => v / det);
  return inv as Mat3;
}

/** Schnittpunkt zweier Geraden (je durch zwei Punkte); null, wenn (fast) parallel. */
export function intersect(a1: Point, a2: Point, b1: Point, b2: Point): Point | null {
  const d = (a1.x - a2.x) * (b1.y - b2.y) - (a1.y - a2.y) * (b1.x - b2.x);
  if (Math.abs(d) < 1e-9) return null;
  const t = ((a1.x - b1.x) * (b1.y - b2.y) - (a1.y - b1.y) * (b1.x - b2.x)) / d;
  return { x: a1.x + t * (a2.x - a1.x), y: a1.y + t * (a2.y - a1.y) };
}

/** Ecken aus zwei Kantenpaaren: Paar 1 (z. B. oben/unten), Paar 2 (links/rechts). */
export function cornersFromEdges(e: [Point, Point][]): Point[] {
  if (e.length !== 4) throw new Error("Es werden vier Kanten gebraucht.");
  const [p1, p2, q1, q2] = e;
  const c = [intersect(...p1, ...q1), intersect(...p1, ...q2), intersect(...p2, ...q2), intersect(...p2, ...q1)];
  if (c.some((x) => x === null)) throw new Error("Zwei Kanten aus verschiedenen Paaren schneiden sich nicht. Bitte die Kanten prüfen.");
  return orderCorners(c as Point[]);
}

/** Ecken im Uhrzeigersinn ab oben links (Bildkoordinaten, y nach unten). */
export function orderCorners(pts: Point[]): Point[] {
  const cx = pts.reduce((s, p) => s + p.x, 0) / 4, cy = pts.reduce((s, p) => s + p.y, 0) / 4;
  const sorted = [...pts].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  // atan2 aufsteigend: links oben (≈ -135°) zuerst … im Uhrzeigersinn bei y nach unten
  let start = 0, best = Infinity;
  sorted.forEach((p, i) => { const s = p.x + p.y; if (s < best) { best = s; start = i; } });
  return [...sorted.slice(start), ...sorted.slice(0, start)];
}

/** Prüft, ob die vier Ecken ein konvexes Viereck bilden (sonst ist die Auswahl falsch). */
export function isConvex(pts: Point[]): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = pts[i], b = pts[(i + 1) % 4], c = pts[(i + 2) % 4];
    const z = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(z) < 1e-9) return false;
    if (sign === 0) sign = Math.sign(z);
    else if (Math.sign(z) !== sign) return false;
  }
  return true;
}

export interface RectifyPlan {
  /** Abbildung Quellbild → Zielbild */
  H: Mat3;
  outW: number;
  outH: number;
  /** Ecken der Referenzfläche im Zielbild */
  rect: { x: number; y: number; w: number; h: number };
  /** Bildpunkte je mm in der Referenzebene (nur wenn Maße bekannt) */
  pxPerMm: number | null;
  /** Ausschnitt wurde begrenzt (Bildteile weit außerhalb der Fläche weggelassen) */
  cropped: boolean;
}

const MAX_SIDE = 4000;

/**
 * Plant die Entzerrung: Die Referenzfläche wird ein Rechteck mit dem Seitenverhältnis Breite:Höhe
 * (bekannt) bzw. – ohne Maße – dem mittleren Seitenverhältnis im Foto (nur ungefähr).
 */
export function planRectify(corners: Point[], imgW: number, imgH: number, widthMm: number | null, heightMm: number | null): RectifyPlan {
  const c = orderCorners(corners);
  if (!isConvex(c)) throw new Error("Die vier Ecken ergeben kein Viereck. Bitte die Ecken der Fläche der Reihe nach wählen.");
  const d = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  const sideW = (d(c[0], c[1]) + d(c[3], c[2])) / 2, sideH = (d(c[0], c[3]) + d(c[1], c[2])) / 2;
  const aspect = widthMm && heightMm ? widthMm / heightMm : sideW / sideH;
  // Auflösung der Fläche im Ergebnis ≈ ihre mittlere Auflösung im Foto
  let rw = Math.max(sideW, sideH * aspect), rh = rw / aspect;
  // Ausdehnung: Bildecken abbilden; begrenzen auf die Fläche ± 1,5-fache Größe
  const unit = homography(c, [{ x: 0, y: 0 }, { x: rw, y: 0 }, { x: rw, y: rh }, { x: 0, y: rh }]);
  let minX = 0, minY = 0, maxX = rw, maxY = rh, cropped = false;
  for (const p of [{ x: 0, y: 0 }, { x: imgW, y: 0 }, { x: imgW, y: imgH }, { x: 0, y: imgH }]) {
    const q = applyH(unit, p);
    if (q.w <= 0 || !Number.isFinite(q.x) || !Number.isFinite(q.y)) { cropped = true; continue; }
    minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x); minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y);
  }
  const lim = 1.5;
  if (minX < -lim * rw) { minX = -lim * rw; cropped = true; }
  if (minY < -lim * rh) { minY = -lim * rh; cropped = true; }
  if (maxX > rw * (1 + lim)) { maxX = rw * (1 + lim); cropped = true; }
  if (maxY > rh * (1 + lim)) { maxY = rh * (1 + lim); cropped = true; }
  // Größe begrenzen
  let k = Math.min(1, MAX_SIDE / Math.max(maxX - minX, maxY - minY));
  rw *= k; rh *= k; minX *= k; minY *= k; maxX *= k; maxY *= k;
  const outW = Math.max(1, Math.round(maxX - minX)), outH = Math.max(1, Math.round(maxY - minY));
  const rect = { x: -minX, y: -minY, w: rw, h: rh };
  const H = homography(c, [{ x: rect.x, y: rect.y }, { x: rect.x + rw, y: rect.y }, { x: rect.x + rw, y: rect.y + rh }, { x: rect.x, y: rect.y + rh }]);
  return { H, outW, outH, rect, pxPerMm: widthMm && heightMm ? rw / widthMm : null, cropped };
}

/** Bild per Homographie umrechnen (bilinear). */
export function warpImage(src: ImageData, H: Mat3, outW: number, outH: number): ImageData {
  const inv = invert(H);
  const out = new ImageData(outW, outH);
  out.data.fill(255); // außerhalb des Fotos weiß
  const s = src.data, o = out.data, sw = src.width, sh = src.height;
  for (let y = 0; y < outH; y++) {
    // Zeilenweise inkrementell
    let X = inv[0] * 0 + inv[1] * (y + 0.5) + inv[2] + inv[0] * 0.5;
    let Y = inv[3] * 0 + inv[4] * (y + 0.5) + inv[5] + inv[3] * 0.5;
    let W = inv[6] * 0 + inv[7] * (y + 0.5) + inv[8] + inv[6] * 0.5;
    for (let x = 0; x < outW; x++, X += inv[0], Y += inv[3], W += inv[6]) {
      const i = (y * outW + x) * 4;
      if (W <= 0) continue;
      const u = X / W - 0.5, v = Y / W - 0.5;
      if (u < -0.5 || v < -0.5 || u > sw - 0.5 || v > sh - 0.5) continue;
      const x0 = Math.max(0, Math.min(sw - 1, Math.floor(u))), y0 = Math.max(0, Math.min(sh - 1, Math.floor(v)));
      const x1 = Math.min(sw - 1, x0 + 1), y1 = Math.min(sh - 1, y0 + 1);
      const fx = Math.max(0, Math.min(1, u - x0)), fy = Math.max(0, Math.min(1, v - y0));
      const a = (y0 * sw + x0) * 4, b = (y0 * sw + x1) * 4, c = (y1 * sw + x0) * 4, d = (y1 * sw + x1) * 4;
      for (let ch = 0; ch < 4; ch++) {
        const top = s[a + ch] + (s[b + ch] - s[a + ch]) * fx;
        const bot = s[c + ch] + (s[d + ch] - s[c + ch]) * fx;
        o[i + ch] = top + (bot - top) * fy;
      }
    }
  }
  return out;
}

/** Drehung um den Bildmittelpunkt als Homographie (Grad, im Uhrzeigersinn bei y nach unten), mit neuer Bildgröße. */
export function rotationPlan(imgW: number, imgH: number, deg: number): { H: Mat3; outW: number; outH: number } {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  // exakte 90°-Schritte ohne Rundungsfehler
  const cr = Math.abs(c) < 1e-12 ? 0 : c, sr = Math.abs(s) < 1e-12 ? 0 : s;
  const outW = Math.round(Math.abs(cr) * imgW + Math.abs(sr) * imgH), outH = Math.round(Math.abs(sr) * imgW + Math.abs(cr) * imgH);
  const cx = imgW / 2, cy = imgH / 2, ox = outW / 2, oy = outH / 2;
  const H: Mat3 = [cr, -sr, ox - cr * cx + sr * cy, sr, cr, oy - sr * cx - cr * cy, 0, 0, 1];
  return { H, outW, outH };
}

/** Winkel (Grad), um den gedreht werden muss, damit die Kante a→b waagrecht bzw. senkrecht liegt (Bildkoordinaten). */
export function straightenAngle(a: Point, b: Point): number {
  let ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI; // −180…180
  // auf die nächste Achse beziehen
  while (ang > 45) ang -= 90;
  while (ang < -45) ang += 90;
  return -ang;
}

/** Bild (data-URL) → ImageData */
export async function loadImageData(dataUrl: string): Promise<ImageData> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, c.width, c.height);
}

export function imageDataToUrl(d: ImageData): string {
  const c = document.createElement("canvas");
  c.width = d.width;
  c.height = d.height;
  c.getContext("2d")!.putImageData(d, 0, 0);
  return c.toDataURL("image/jpeg", 0.9);
}
