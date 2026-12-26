/**
 * Wände, Türen und Fenster in einem Grundriss-Bild erkennen – rein rechnerisch und nur auf diesem Gerät
 * (keine KI, kein Server). Ergebnis in Bildpunkten des Bildes (y nach unten); die Maße entstehen erst durch
 * den vom Nutzer festgelegten Maßstab.
 *
 * Ablauf: Papierhelligkeit ausgleichen → Striche → Schieflage bestimmen → Wandflächen (gefüllt, schraffiert oder als
 * Doppellinie) → waagrechte/senkrechte Wandzüge → Lücken und Abschnitte darin als Tür oder Fenster einordnen.
 * Was nicht eindeutig ist, wird als „unsicher“ gemeldet oder weggelassen – nie geraten.
 */
import type { Point } from "../viewport";
import { wallNet } from "./wallNet";

export interface DetectInput {
  width: number;
  height: number;
  /** RGBA, 4 Werte je Bildpunkt */
  data: Uint8ClampedArray;
  /** Maßstab: mm in Wirklichkeit je Bildpunkt */
  mmPerPx: number;
}
export interface FoundWall {
  /** 4 Ecken, Bildpunkte */
  points: Point[];
}
export interface FoundOpening {
  kind: "door" | "window";
  /** Index in walls */
  wall: number;
  /** Mitte der Öffnung auf der Wandseite, zu der die Tür aufgeht (sonst: eine der beiden Wandseiten) */
  at: Point;
  /** Breite in Bildpunkten */
  width: number;
  /** Türband (Drehpunkt), wenn der Türbogen erkannt wurde */
  hinge: Point | null;
  /** false = Lücke in der Wand ohne Türzeichen */
  sure: boolean;
}
export interface DetectResult {
  walls: FoundWall[];
  openings: FoundOpening[];
  /** Schieflage des Plans in Grad (0 = gerade) */
  skew: number;
  /** Maßstab passt offensichtlich nicht: um diesen Faktor geändert ergäbe sich ein stimmiges Haus (z. B. 0,1) */
  scaleHint?: number;
}

type Mask = Uint8Array;
interface Img { /** aus dem Wandton gelesen */ tone?: boolean; /** nur ausprobieren: zählt es überhaupt? */ probe?: boolean; /** dieselbe Ansicht mit blasseren Strichen: für Fenster und Türbögen, die viel feiner gezeichnet sind als die Wände */ pale?: Mask; w: number; h: number; s: number; ink: Mask; blue: Mask }
interface Seg { a: number; b: number; y0: number; y1: number }
interface LineOpening { kind: "door" | "window"; a: number; b: number; hinge: "a" | "b" | null; side: -1 | 1; sure: boolean; /** Türbogen im Plan zu sehen (nicht nur ein Strich) */ arc?: boolean; /** breite Lücke ohne Türbogen: Tor oder offener Durchgang */ gate?: boolean }
interface LineWall extends Seg { openings: LineOpening[] }

/* Grenzen in mm – nur zum Aussortieren, sie werden nie als Maß eingetragen */
const MIN_THICK = 55, MAX_THICK = 650, MAX_HOLLOW = 540, MIN_WALL = 500, MIN_OPEN = 400, MAX_OPEN = 5000;
const EMPTY_DOOR: [number, number] = [600, 1350];
/** Hallentore und lange Fensterbänder */
const GATE: [number, number] = [2200, 6500], MAX_BAND = 30_000, HALL = 28_000;
const MAX_SIDE = 2200, MAX_SIDE_BIG = 4000, FINE_MM = 18;

const median = (v: number[]): number => { const s = [...v].sort((a, b) => a - b); return s[s.length >> 1] ?? 0; };

/* ---------- Bild vorbereiten ---------- */

interface Work { w: number; h: number; lum: Uint8Array; blue: Mask; f: number; strong: number; rgb: Uint8Array; inside?: Mask }

/** Papierfarbe: häufigster Farbton. Dunkel mit hellen Linien darauf (CAD-Bildschirm, Blaupause) → umgekehrt lesen. */
function darkPaper(inp: DetectInput): number | null {
  const d = inp.data, step = Math.max(1, Math.floor((inp.width * inp.height) / 200_000)), hist = new Uint32Array(256);
  let n = 0;
  for (let i = 0; i < inp.width * inp.height; i += step) {
    const a = d[i * 4 + 3] / 255, l = (0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2]) * a + 255 * (1 - a);
    hist[Math.round(l)]++; n++;
  }
  let c = 0, mid = 0;
  while ((c += hist[mid]) < n / 2) mid++;
  if (mid > 140) return null;
  let up = 0, down = 0;
  hist.forEach((q, v) => { if (v > mid) up += q * (v - mid); else down += q * (mid - v); });
  return up > down * 1.5 ? mid : null;
}

/** Verkleinern; dünne Striche bleiben dabei dunkel genug (halb Mittelwert, halb dunkelster Punkt). `colour`: kräftige Farben zählen als Strich, z. B. rote neue Wände im Umbauplan. */
function prepare(inp: DetectInput, colour = false): Work {
  // große Gebäude feiner lesen, sonst sind dünne Innenwände nur noch zwei Punkte breit
  const side = Math.max(inp.width, inp.height), top = Math.max(MAX_SIDE, Math.min(MAX_SIDE_BIG, (side * inp.mmPerPx) / FINE_MM));
  const f = Math.max(1, side / top, 8 / inp.mmPerPx > 1 ? Math.min(8 / inp.mmPerPx, 4) : 1);
  const w = Math.max(1, Math.floor(inp.width / f)), h = Math.max(1, Math.floor(inp.height / f));
  const lum = new Uint8Array(w * h), blue = new Uint8Array(w * h), rgb = new Uint8Array(w * h * 3), d = inp.data;
  const dark = darkPaper(inp);
  let strong = 0;
  for (let y = 0; y < h; y++) {
    const ya = Math.floor(y * f), yb = Math.max(ya + 1, Math.min(inp.height, Math.floor((y + 1) * f)));
    for (let x = 0; x < w; x++) {
      const xa = Math.floor(x * f), xb = Math.max(xa + 1, Math.min(inp.width, Math.floor((x + 1) * f)));
      let sum = 0, min = 255, n = 0, bl = 0, R = 0, G = 0, B = 0;
      for (let yy = ya; yy < yb; yy++) for (let xx = xa; xx < xb; xx++) {
        const i = (yy * inp.width + xx) * 4, a = d[i + 3] / 255;
        const r = d[i] * a + 255 * (1 - a), g = d[i + 1] * a + 255 * (1 - a), b = d[i + 2] * a + 255 * (1 - a);
        R += r; G += g; B += b;
        const grey = 0.3 * r + 0.59 * g + 0.11 * b;
        if (dark !== null) { const l = 255 - Math.max(0, ((grey - dark) * 255) / (255 - dark)); sum += l; n++; if (l < min) min = l; continue; }
        const vivid = Math.max(r, g, b) - Math.min(r, g, b) > 110;
        const isBlue = !colour && b - r > 35 && b > g + 8 && b > 90;
        // kräftige Farben (rote Maßlinien, blaue Fenster) sind keine Wand
        const l = isBlue || (vivid && !colour) ? 255 : grey;
        if ((vivid || isBlue) && grey < 170) strong++;
        sum += l; n++;
        if (l < min) min = l;
        if (isBlue) bl++;
      }
      lum[y * w + x] = f > 1 ? (sum / n + min) / 2 : min;
      blue[y * w + x] = bl * 2 >= n ? 1 : 0;
      const q = (y * w + x) * 3;
      rgb[q] = R / n; rgb[q + 1] = G / n; rgb[q + 2] = B / n;
    }
  }
  return { w, h, lum: denoise(lum, w, h), blue, rgb, f, strong: strong / (inp.width * inp.height) };
}

/** Fotos rauschen: ist die Papierfläche körnig, leicht glätten. Saubere Pläne bleiben unverändert. */
function denoise(lum: Uint8Array, w: number, h: number): Uint8Array {
  const diff: number[] = [];
  for (let i = 0; i + 1 < lum.length; i += 97) diff.push(Math.abs(lum[i] - lum[i + 1]));
  let cur = lum;
  for (let n = median(diff); n >= 4; n /= 3) {
    const src = cur, out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0, c = 0;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) { const g = xx === x && yy === y ? 2 : 1; s += src[yy * w + xx] * g; c += g; }
      out[y * w + x] = s / c;
    }
    cur = out;
  }
  return cur;
}

/** Papierhelligkeit je Kachel (gleicht Schatten auf Fotos aus), dann Striche = deutlich dunkler als das Papier. */
function inkMask(k: Work, level: number): Mask {
  const { w, h, lum } = k, T = 64, gw = Math.ceil(w / T), gh = Math.ceil(h / T);
  const pct = (hist: Uint32Array, n: number, q: number) => { let c = 0; for (let v = 0; v < 256; v++) { c += hist[v]; if (c >= n * q) return v; } return 255; };
  const all = new Uint32Array(256);
  for (let i = 0; i < lum.length; i++) all[lum[i]]++;
  const global = pct(all, lum.length, 0.85);
  const raw = new Float32Array(gw * gh), grid = new Float32Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const hist = new Uint32Array(256);
    let n = 0;
    for (let y = gy * T; y < Math.min(h, (gy + 1) * T); y++) for (let x = gx * T; x < Math.min(w, (gx + 1) * T); x++) { hist[lum[y * w + x]]++; n++; }
    raw[gy * gw + gx] = pct(hist, n, 0.9);
  }
  // Kachel ganz in einer dunklen Fläche: am hellsten Nachbarn orientieren
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    let m = 0;
    for (let y = Math.max(0, gy - 1); y <= Math.min(gh - 1, gy + 1); y++) for (let x = Math.max(0, gx - 1); x <= Math.min(gw - 1, gx + 1); x++) m = Math.max(m, raw[y * gw + x]);
    grid[gy * gw + gx] = Math.max(raw[gy * gw + gx], m * 0.85, global * 0.35);
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.max(0, Math.min(gh - 1, y / T - 0.5)), y0 = Math.floor(fy), y1 = Math.min(gh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.max(0, Math.min(gw - 1, x / T - 0.5)), x0 = Math.floor(fx), x1 = Math.min(gw - 1, x0 + 1), tx = fx - x0;
      const p = (grid[y0 * gw + x0] * (1 - tx) + grid[y0 * gw + x1] * tx) * (1 - ty) + (grid[y1 * gw + x0] * (1 - tx) + grid[y1 * gw + x1] * tx) * ty;
      out[y * w + x] = lum[y * w + x] < p * level && (!k.inside || k.inside[y * w + x]) ? 1 : 0;
    }
  }
  return out;
}

/** Hauptrichtung der Striche in Grad (−45 … 45): die Richtung, in der sich die Striche am stärksten sammeln. */
function mainAngle(m: Mask, w: number, h: number, skip: number[] = []): { angle: number; count: number } {
  const xs: number[] = [], ys: number[] = [];
  let count = 0;
  for (let i = 0; i < m.length; i++) count += m[i];
  // nur Randpunkte, sonst überwiegen große Flächen
  const step = Math.max(1, Math.floor(count / 60000));
  let c = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (!m[i] || (m[i - 1] && m[i + 1] && m[i - w] && m[i + w])) continue;
    if (c++ % step === 0) { xs.push(x); ys.push(y); }
  }
  if (xs.length < 50) return { angle: 0, count };
  const R = Math.ceil(Math.hypot(w, h)) + 2;
  const score = (deg: number) => {
    const a = (deg * Math.PI) / 180, co = Math.cos(a), si = Math.sin(a);
    const H = new Uint32Array(R * 2), V = new Uint32Array(R * 2);
    for (let i = 0; i < xs.length; i++) { H[Math.round(-xs[i] * si + ys[i] * co) + R]++; V[Math.round(xs[i] * co + ys[i] * si) + R]++; }
    let t = 0;
    for (let i = 0; i < R * 2; i++) t += H[i] * H[i] + V[i] * V[i];
    return t;
  };
  let best = 0, bs = score(0) * 1.02;
  for (let d = -45; d < 45; d += 0.5) {
    if (skip.some((q) => Math.abs(q - d) < 3)) continue;
    const s = score(d); if (s > bs) { bs = s; best = d; }
  }
  for (const st of [0.2, 0.1, 0.05]) for (const d of [best - 2 * st, best - st, best + st, best + 2 * st]) { const s = score(d); if (s > bs) { bs = s; best = d; } }
  return { angle: Math.abs(best) < 0.12 ? 0 : best, count };
}

interface Turn { fwd: (x: number, y: number) => [number, number]; back: (x: number, y: number) => [number, number]; w: number; h: number }
function turnBy(w: number, h: number, deg: number): Turn {
  const a = (deg * Math.PI) / 180, co = Math.cos(a), si = Math.sin(a);
  const W = Math.ceil(Math.abs(w * co) + Math.abs(h * si)) + 4, H = Math.ceil(Math.abs(w * si) + Math.abs(h * co)) + 4;
  return {
    w: W, h: H,
    fwd: (x, y) => { const dx = x - w / 2, dy = y - h / 2; return [dx * co + dy * si + W / 2, -dx * si + dy * co + H / 2]; },
    back: (x, y) => { const dx = x - W / 2, dy = y - H / 2; return [dx * co - dy * si + w / 2, dx * si + dy * co + h / 2]; },
  };
}
function turnGray(src: Uint8Array, w: number, h: number, t: Turn, edge: boolean): Uint8Array {
  // edge: über den Bildrand hinaus gilt die Helligkeit des Randes (Schatten auf Fotos), sonst 0
  const out = new Uint8Array(t.w * t.h);
  for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) {
    const [sx, sy] = t.back(x + 0.5, y + 0.5);
    let fx = sx - 0.5, fy = sy - 0.5;
    if (fx < 0 || fy < 0 || fx >= w - 1 || fy >= h - 1) {
      if (!edge) continue;
      fx = Math.max(0, Math.min(w - 1.001, fx)); fy = Math.max(0, Math.min(h - 1.001, fy));
    }
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0, i = y0 * w + x0;
    out[y * t.w + x] = (src[i] * (1 - tx) + src[i + 1] * tx) * (1 - ty) + (src[i + w] * (1 - tx) + src[i + w + 1] * tx) * ty;
  }
  return out;
}

/* ---------- Flächen ---------- */

function integral(m: Mask, w: number, h: number): Int32Array {
  const I = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let r = 0; for (let x = 0; x < w; x++) { r += m[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + r; } }
  return I;
}
/** Summe im Rechteck [x0,x1) × [y0,y1), am Bildrand abgeschnitten */
function boxSum(I: Int32Array, w: number, h: number, x0: number, y0: number, x1: number, y1: number): number {
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(w, x1); y1 = Math.min(h, y1);
  if (x1 <= x0 || y1 <= y0) return 0;
  const W = w + 1;
  return I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0];
}
/** Öffnen mit einem k×k-Quadrat: dünne Striche (Maßlinien, Text, Möbel) fallen weg, dicke Flächen bleiben. */
function openSquare(m: Mask, w: number, h: number, k: number): Mask {
  if (k <= 1) return m.slice();
  const I = integral(m, w, h), D = new Int32Array((w + 1) * (h + 1)), out = new Uint8Array(w * h), W = w + 1;
  for (let y = 0; y + k <= h; y++) for (let x = 0; x + k <= w; x++) {
    if (boxSum(I, w, h, x, y, x + k, y + k) === k * k) { D[y * W + x]++; D[y * W + x + k]--; D[(y + k) * W + x]--; D[(y + k) * W + x + k]++; }
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (x) D[y * W + x] += D[y * W + x - 1];
  }
  for (let y = 1; y < h; y++) for (let x = 0; x < w; x++) D[y * W + x] += D[(y - 1) * W + x];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = D[y * W + x] > 0 ? 1 : 0;
  return out;
}
/** Helle Flecken in dunklen Flächen füllen (alter Scan, Staub, Bildfehler): ringsum geschlossene Löcher bis `n` Punkte Kantenlänge */
function fillSpecks(m: Mask, w: number, h: number, n: number): Mask {
  const out = m.slice(), seen = new Uint8Array(w * h), g: number[] = [];
  for (let i0 = w + 1; i0 < w * (h - 1); i0++) {
    if (m[i0] || seen[i0] || !m[i0 - 1] || !m[i0 - w]) continue;
    const x0 = i0 % w, y0 = (i0 / w) | 0;
    let ok = true;
    g.length = 0; g.push(i0); seen[i0] = 1;
    for (let k = 0; k < g.length; k++) {
      const i = g[k], x = i % w, y = (i / w) | 0;
      if (Math.abs(x - x0) >= n || y - y0 >= n || !x || x === w - 1 || y === h - 1) { ok = false; break; }
      for (const j of [i - 1, i + 1, i - w, i + w]) if (!m[j] && !seen[j]) { seen[j] = 1; g.push(j); }
    }
    // zu groß: Markierungen zurücknehmen, sonst gälte ein Teil davon später als kleines Loch
    if (ok) for (const i of g) out[i] = 1; else for (const i of g) seen[i] = 0;
  }
  return out;
}
/** kleine Unterbrechungen (1–2 Punkte) in Linien schließen */
function seal(m: Mask, w: number, h: number): Mask {
  const I = integral(m, w, h), d = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] = boxSum(I, w, h, x - 1, y - 1, x + 2, y + 2) > 0 ? 1 : 0;
  const J = integral(d, w, h), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = m[y * w + x] || (x > 0 && y > 0 && x < w - 1 && y < h - 1 && boxSum(J, w, h, x - 1, y - 1, x + 2, y + 2) === 9) ? 1 : 0;
  return out;
}

/** Striche plus alle schmalen, ringsum geschlossenen Flächen: Doppellinien-, schraffierte und graue Wände (und Fenster darin). */
function fillNarrow(ink: Mask, w: number, h: number, s: number): Mask {
  const m = seal(ink, w, h), N = w * h;
  // Abstand zur nächsten Linie (Schachbrett-Näherung 3/4)
  const D = new Uint16Array(N);
  for (let i = 0; i < N; i++) D[i] = m[i] ? 0 : 60000;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!D[i]) continue;
    let v = Math.min(x ? D[i - 1] : 0, y ? D[i - w] : 0) + 3;
    if (x && y) v = Math.min(v, D[i - w - 1] + 4);
    if (y && x < w - 1) v = Math.min(v, D[i - w + 1] + 4);
    D[i] = Math.min(D[i], v);
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x;
    if (!D[i]) continue;
    let v = Math.min(x < w - 1 ? D[i + 1] : 0, y < h - 1 ? D[i + w] : 0) + 3;
    if (x < w - 1 && y < h - 1) v = Math.min(v, D[i + w + 1] + 4);
    if (y < h - 1 && x) v = Math.min(v, D[i + w - 1] + 4);
    D[i] = Math.min(D[i], v);
  }
  const lab = new Int32Array(N), stack = new Int32Array(N);
  interface Comp { id: number; n: number; max: number; x0: number; x1: number; y0: number; y1: number; edge: boolean }
  const comps: Comp[] = [];
  for (let i0 = 0; i0 < N; i0++) {
    if (m[i0] || lab[i0]) continue;
    const c: Comp = { id: comps.length + 1, n: 0, max: 0, x0: w, x1: 0, y0: h, y1: 0, edge: false };
    let sp = 0;
    stack[sp++] = i0; lab[i0] = c.id;
    while (sp) {
      const i = stack[--sp], x = i % w, y = (i / w) | 0;
      c.n++;
      if (D[i] > c.max) c.max = D[i];
      if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      if (!x || !y || x === w - 1 || y === h - 1) c.edge = true;
      if (x && !m[i - 1] && !lab[i - 1]) { lab[i - 1] = c.id; stack[sp++] = i - 1; }
      if (x < w - 1 && !m[i + 1] && !lab[i + 1]) { lab[i + 1] = c.id; stack[sp++] = i + 1; }
      if (y && !m[i - w] && !lab[i - w]) { lab[i - w] = c.id; stack[sp++] = i - w; }
      if (y < h - 1 && !m[i + w] && !lab[i + w]) { lab[i + w] = c.id; stack[sp++] = i + w; }
    }
    comps.push(c);
  }
  const ok = new Uint8Array(comps.length + 1);
  const narrow = comps.filter((c) => !c.edge && ((c.max / 3) * 2) * s <= MAX_HOLLOW);
  for (const c of narrow) ok[c.id] = 1;
  // Treppen, Fliesen, Regale: viele gleich große Felder nebeneinander sind keine Wand
  const big = narrow.filter((c) => Math.min(c.x1 - c.x0, c.y1 - c.y0) * s >= 140 && Math.max(c.x1 - c.x0, c.y1 - c.y0) * s <= 2500
    // schräge Schraffurstreifen in einer Wand füllen ihr Umrechteck kaum
    && c.n >= (c.x1 - c.x0 + 1) * (c.y1 - c.y0 + 1) * 0.6);
  const same = (a: number, b: number) => Math.abs(a - b) <= Math.max(2, 0.12 * Math.max(a, b));
  const next = (c: Comp, d: Comp): boolean => {
    const cw = c.x1 - c.x0, ch = c.y1 - c.y0, gap = Math.max(4, 60 / s);
    if (!same(cw, d.x1 - d.x0) || !same(ch, d.y1 - d.y0)) return false;
    return (Math.abs(c.y0 - d.y0) <= 3 && d.x0 > c.x1 && d.x0 - c.x1 <= gap) || (Math.abs(c.x0 - d.x0) <= 3 && d.y0 > c.y1 && d.y0 - c.y1 <= gap);
  };
  const links = big.map((c) => big.filter((d) => d !== c && (next(c, d) || next(d, c))));
  const ladder: Comp[] = [];
  const drop = (c: Comp) => { if (ok[c.id]) { ok[c.id] = 0; ladder.push(c); } };
  big.forEach((c, i) => { if (links[i].length >= 2) { drop(c); links[i].forEach(drop); } });
  // angeschnittene Felder daneben (z. B. eine Stufe unter einem Türbogen) gehören dazu
  for (let i = 0; i < ladder.length && i < 400; i++) {
    const c = ladder[i], g = Math.max(4, 60 / s);
    for (const d of narrow) {
      if (!ok[d.id] || d.x1 - d.x0 > (c.x1 - c.x0) * 1.1 || d.y1 - d.y0 > (c.y1 - c.y0) * 1.1) continue;
      const side = d.y0 >= c.y0 - 3 && d.y1 <= c.y1 + 3 && d.x0 <= c.x1 + g && d.x1 >= c.x0 - g, over = d.x0 >= c.x0 - 3 && d.x1 <= c.x1 + 3 && d.y0 <= c.y1 + g && d.y1 >= c.y0 - g;
      if (side || over) drop(d);
    }
  }
  const out = new Uint8Array(N);
  for (let i = 0; i < N; i++) out[i] = m[i] || ok[lab[i]] ? 1 : 0;
  // reine Striche ohne Fläche fallen weg
  return openSquare(out, w, h, Math.max(2, Math.round(MIN_THICK / s)));
}

/* ---------- Wandzüge in einer Richtung (waagrecht; senkrecht über das gespiegelte Bild) ---------- */

function segments(M: Mask, w: number, h: number, s: number): Seg[] {
  const L = Math.max(10, Math.round(MIN_WALL / s)), maxT = MAX_THICK / s, minT = Math.max(2, Math.floor(MIN_THICK / s));
  const H = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w;) {
    if (!M[y * w + x]) { x++; continue; }
    let e = x;
    while (e < w && M[y * w + e]) e++;
    if (e - x >= L) H.fill(1, y * w + x, y * w + e);
    x = e;
  }
  interface Open { a: number; last: number; Y0: number[]; Y1: number[] }
  let open: Open[] = [];
  const done: Seg[] = [], tol = Math.max(1.5, 15 / s);
  const close = (o: Open) => { done.push({ a: o.a, b: o.last + 1, y0: median(o.Y0), y1: median(o.Y1) }); };
  for (let x = 0; x < w; x++) {
    const cur: [number, number][] = [];
    for (let y = 0; y < h;) {
      if (!H[y * w + x]) { y++; continue; }
      let e = y;
      while (e < h && H[e * w + x]) e++;
      if (e - y >= minT && e - y <= maxT) cur.push([y, e]);
      y = e;
    }
    const keep: Open[] = [];
    for (const [y0, y1] of cur) {
      const o = open.find((q) => q.last === x - 1 && Math.abs(q.Y0[q.Y0.length - 1] - y0) <= tol && Math.abs(q.Y1[q.Y1.length - 1] - y1) <= tol);
      if (o) { o.last = x; o.Y0.push(y0); o.Y1.push(y1); keep.push(o); } else keep.push({ a: x, last: x, Y0: [y0], Y1: [y1] });
    }
    for (const o of open) if (o.last !== x) close(o);
    open = keep;
  }
  open.forEach(close);
  // Stücke, die nur durch Bildrauschen getrennt sind, wieder verbinden
  const alike = (p: Seg, q: Seg) => { const t = Math.min(p.y1 - p.y0, q.y1 - q.y0), T = Math.max(p.y1 - p.y0, q.y1 - q.y0); return Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0) >= t * 0.75 && T <= t * 1.35 + 1; };
  done.sort((p, q) => p.a - q.a);
  for (let i = 0; i < done.length; i++) for (let j = i + 1; j < done.length; j++) {
    const p = done[i], q = done[j];
    if (q.a - p.b > 60 / s) break;
    if (q.a < p.b - 2 || !alike(p, q)) continue;
    const lp = p.b - p.a, lq = q.b - q.a;
    done[i] = { a: p.a, b: Math.max(p.b, q.b), y0: lp >= lq ? p.y0 : q.y0, y1: lp >= lq ? p.y1 : q.y1 };
    done.splice(j, 1);
    j = i;
  }
  return done.filter((g) => g.b - g.a >= L && g.b - g.a >= (g.y1 - g.y0) * 1.15);
}

/** Türbogen oder offenes Türblatt an einer Öffnung [a,b] in der Wand y0..y1 suchen. */
function findSwing(im: Img, a: number, b: number, y0: number, y1: number, leaf: boolean): { hinge: "a" | "b" | null; side: -1 | 1; arc: boolean } | null {
  const { ink, w, h, s } = im, W = b - a, tol = Math.max(1, Math.round(22 / s));
  const at = (x: number, y: number) => { const X = Math.round(x), Y = Math.round(y); return X >= 0 && Y >= 0 && X < w && Y < h && ink[Y * w + X] === 1; };
  const arc = (cx: number, cy: number, dir: number, side: number, R: number): number => {
    let hit = 0, clear = 0;
    const n = 26, need = Math.ceil(n * 0.74);
    for (let i = 0; i < n; i++) {
      const t = ((12 + (66 * i) / (n - 1)) * Math.PI) / 180, co = Math.cos(t) * dir, si = Math.sin(t) * side;
      let on = false;
      for (let d = -tol; d <= tol && !on; d++) on = at(cx + co * (R + d), cy + si * (R + d));
      if (on) hit++; else if (hit + n - 1 - i < need) return 0; // reicht nicht mehr
      if (!at(cx + co * (R - 3 * tol - 2), cy + si * (R - 3 * tol - 2)) || !at(cx + co * (R + 3 * tol + 2), cy + si * (R + 3 * tol + 2))) clear++;
    }
    return clear >= n * 0.7 ? hit / n : 0;
  };
  let best: { hinge: "a" | "b" | null; side: -1 | 1; arc: true; q: number } | null = null;
  const T = y1 - y0;
  for (const side of [-1, 1] as const) for (const cy of [side < 0 ? y0 : y1, (y0 + y1) / 2, side < 0 ? y1 : y0]) {
    for (let r = 0.82; r <= 1.12; r += 0.02) for (const hinge of ["a", "b"] as const) for (const off of [0, 0.06]) {
      const cx = hinge === "a" ? a + W * off : b - W * off, q = arc(cx, cy, hinge === "a" ? 1 : -1, side, W * r);
      if (q > (best?.q ?? 0.74)) best = { hinge, side, arc: true, q };
    }
    // zweiflügelig: zwei Bögen mit halber Breite
    if (W * s >= 1100) for (let r = 0.42; r <= 0.54; r += 0.02) {
      const q = Math.min(arc(a, cy, 1, side, W * r), arc(b, cy, -1, side, W * r));
      if (q > (best?.q ?? 0.74)) best = { hinge: null, side, arc: true, q };
    }
  }
  if (best || !leaf) return best;
  // nur ein Türblatt: gerader Strich vom Rand der Öffnung in den Raum, etwa so lang wie die Öffnung breit ist
  for (const side of [-1, 1] as const) for (const hinge of ["a", "b"] as const) {
    const x = hinge === "a" ? a : b, y = side < 0 ? y0 : y1;
    for (let d = -tol * 2; d <= tol * 2; d++) {
      let n = 0, len = 0;
      const from = Math.max(2, T * 0.15), to = W * 0.85;
      for (let t = from; t < to; t++) { len++; if (at(x + d, y + side * t)) n++; }
      if (len > 6 && n / len > 0.9 && !at(x + d, y + side * W * 1.3) && !at(x + d - tol * 3 - 2, y + side * W * 0.5) && !at(x + d + tol * 3 + 2, y + side * W * 0.5)) return { hinge, side, arc: false };
    }
  }
  return null;
}

/** Tor im Plan: Von beiden Rändern der Öffnung führt eine gestrichelte Linie in den Raum (Laufschienen, offenes Torblatt). */
function dashedGate(im: Img, a: number, b: number, y0: number, y1: number): -1 | 1 | 0 {
  const { ink, w, h, s } = im, W = b - a, tol = Math.max(1, Math.round(22 / s)), from = Math.round(W * 0.08), to = Math.round(W * 0.75);
  const share = (x: number, side: number) => {
    let n = 0, parts = 0, was = false;
    for (let t = from; t < to; t++) {
      const y = Math.round(side < 0 ? y0 - 1 - t : y1 + t), on = x >= 0 && x < w && y >= 0 && y < h && ink[y * w + x] === 1;
      if (on) { n++; if (!was) parts++; }
      was = on;
    }
    return { q: n / (to - from), parts };
  };
  const dashed = (x: number, side: number) => {
    for (let d = -tol * 2; d <= tol * 2; d++) {
      const { q, parts } = share(x + d, side);
      if (q >= 0.35 && q <= 0.85 && parts >= 4 && share(x + d - tol * 3 - 2, side).q < 0.2 && share(x + d + tol * 3 + 2, side).q < 0.2) return true;
    }
    return false;
  };
  for (const side of [-1, 1] as const) if (dashed(Math.round(a), side) && dashed(Math.round(b), side)) return side;
  return 0;
}

/** Alle Wände einer Richtung mit ihren Öffnungen. */
function scanLines(im: Img, M: Mask, solid: boolean): LineWall[] {
  const { w, h, s, ink, blue } = im;
  const segs = segments(M, w, h, s).sort((p, q) => q.b - q.a - (p.b - p.a));
  // Papierrauschen im Ton der Wände: tausende Krümel, das ist kein Plan aus gefüllten Wänden
  if (im.tone && segs.length > (im.probe ? 500 : 1500)) return [];
  const IM = integral(M, w, h), sharp = integral(ink, w, h), soft: Img | null = im.pale ? { ...im, ink: im.pale } : null, IP = im.pale && integral(im.pale, w, h), IB = integral(blue, w, h);
  const tracks: { y0: number; y1: number; segs: Seg[] }[] = [];
  for (const g of segs) {
    const t = tracks.find((q) => { const a = g.y1 - g.y0, b = q.y1 - q.y0; return Math.min(g.y1, q.y1) - Math.max(g.y0, q.y0) >= Math.min(a, b) * 0.65 && Math.max(a, b) <= Math.min(a, b) * 1.4 + 1; });
    if (t) t.segs.push(g); else tracks.push({ y0: g.y0, y1: g.y1, segs: [g] });
  }
  const out: LineWall[] = [];
  const small = Math.max(2, Math.round(60 / s));
  for (const t of tracks) {
    const y0 = Math.round(t.y0), y1 = Math.max(y0 + 1, Math.round(t.y1)), T = y1 - y0;
    const full = new Uint8Array(w), fill = new Float32Array(w);
    for (let x = 0; x < w; x++) {
      full[x] = boxSum(sharp, w, h, x, y0, x + 1, y1) >= T * 0.85 ? 1 : 0;
      fill[x] = boxSum(IM, w, h, x, y0, x + 1, y1) / T;
    }
    const solidAt = (a: number, b: number) => boxSum(IM, w, h, a, y0, b, y1) >= (b - a) * T * 0.7;
    type Item = { a: number; b: number; type: "wall" | "break" | "open"; mid?: number; faces?: boolean; o?: LineOpening };
    const items: Item[] = [];
    for (let x = 0; x < w;) {
      let e = x;
      if (full[x]) { while (e < w && full[e]) e++; items.push({ a: x, b: e, type: fill.subarray(x, e).reduce((p, v) => p + v, 0) / (e - x) >= 0.6 ? "wall" : "break" }); x = e; continue; }
      while (e < w && !full[e]) e++;
      // ohne Strich dazwischen kann die Fläche trotzdem aufhören (Doppellinie, die offen endet): dort teilen
      let q = x;
      while (q < e) { const on = fill[q] >= 0.8; let z = q; while (z < e && fill[z] >= 0.8 === on) z++; items.push(classify(q, z, on)); q = z; }
      x = e;
    }
    // Türsymbol mit Zarge: Links und rechts der Lücke steht je ein kleines Kästchen, erst dahinter beginnt die Wand
    for (let i = 1; solid && i < items.length - 1; i++) {
      const it = items[i], mm = (it.b - it.a) * s;
      if (it.type !== "break" || mm < EMPTY_DOOR[0] || mm > 2600) continue;
      const jamb = (dir: -1 | 1): Item[] | null => {
        const g: Item[] = [];
        for (let j = i + dir, n = 0; items[j]; j += dir) {
          const q = items[j];
          if (q.type === "wall" && (q.b - q.a) * s >= 100) return g.length && (dir < 0 ? solidAt(q.b - small, q.b) : solidAt(q.a, q.a + small)) ? g : null;
          if ((n += q.b - q.a) * s > 220 || q.type === "open") return null;
          g.push(q);
        }
        return null;
      };
      const left = jamb(-1), right = left && jamb(1);
      if (!left || !right) continue;
      let sw: ReturnType<typeof findSwing> = null;
      for (const out of [0, 20, 45, 70]) if ((sw = findSwing(im, it.a, it.b, y0 - out / s, y1 + out / s, false))) break;
      if (!sw) continue;
      it.type = "open"; it.o = { kind: "door", a: it.a, b: it.b, ...sw, sure: true };
      for (const q of [...left, ...right]) q.type = "wall";
    }
    function classify(a: number, b: number, on: boolean): Item {
      const W = b - a, mm = W * s;
      if (mm < MIN_OPEN) return { a, b, type: on || W <= 2 ? "wall" : "break" };
      // eine Öffnung braucht auf beiden Seiten Wand
      const firm = solidAt(a - small, a) && solidAt(b, b + small);
      if (!on && !firm) return { a, b, type: "break" };
      let i = look(a, b, on, im, sharp);
      // Lücke in einer dunklen Wand, in der nichts Sicheres zu sehen ist: auch blasse Striche ansehen. Nur Türbogen oder
      // Scheibe zählen, blasse Linien an den Wandkanten sind meist nur die Schwelle eines Durchgangs.
      if (soft && !on && !i.o?.sure) { const j = look(a, b, on, soft, IP!); if (j.o?.sure && (j.o.gate || j.mid || (j.o.arc && mm <= EMPTY_DOOR[1]))) i = j; }
      return i.type === "open" && !firm ? { a, b, type: "break" } : i;
    }
    function look(a: number, b: number, on: boolean, im: Img, II: Int32Array): Item {
      const W = b - a, mm = W * s;
      const e = Math.max(1, Math.round(W * 0.06));
      const m = Math.max(1, Math.round(T * 0.12));
      let blank = 0, dark = 0, lines = 0, mid = 0, faces = 0, inLine = false;
      for (let y = y0 - m; y < y1 + m; y++) {
        const c = boxSum(II, w, h, a + e, y, b - e, y + 1) / (W - 2 * e);
        const inside = y >= y0 && y < y1;
        if (inside && c <= 0.15) blank++;
        if (inside && c >= 0.85) dark++;
        const line = c >= 0.85;
        if (line && !inLine) { lines++; if (y > y0 + T * 0.2 && y < y1 - T * 0.2 - 1) mid++; else faces++; }
        inLine = line;
      }
      const bl = boxSum(IB, w, h, a + e, y0 - m, b - e, y1 + m) / ((W - 2 * e) * T);
      const base = { a, b };
      // Fensterband: Linien an beiden Wandseiten und dazwischen, dazwischen Papier
      const band = faces >= 2 && mid >= 1 && dark <= T * 0.5 && blank >= T * 0.25;
      const filled = boxSum(IM, w, h, a + e, y0, b - e, y1) / ((W - 2 * e) * T);
      if (!on && mm >= GATE[0] && mm <= GATE[1] && blank >= T * 0.5 && filled < 0.3) {
        const side = dashedGate(im, a, b, y0, y1);
        if (side) return { ...base, type: "open", o: { kind: "door", a, b, hinge: null, side, sure: true, arc: true, gate: true } };
        // ohne Zeichen: nur in großen Gebäuden (im Wohnhaus sind breite Lücken offene Durchgänge), zwischen zwei
        // längeren, dicken Wandstücken und wenn dort wirklich nichts liegt
        const m = Math.round(1000 / s);
        if (!on && Math.max(w, h) * s > HALL && T * s >= 120 && blank >= T * 0.85 && filled < 0.08 && solidAt(a - m, a) && solidAt(b, b + m)) return { ...base, type: "open", o: { kind: "door", a, b, hinge: null, side: 1, sure: false, gate: true } };
      }
      if (mm > MAX_OPEN && !(band && mm <= MAX_BAND)) return { ...base, type: on ? "wall" : "break" };
      const win = (sure = true): Item => ({ ...base, type: "open", mid, o: { kind: "window", a, b, hinge: null, side: 1, sure } });
      if (bl >= 0.3) return win();
      if (on) {
        // geschlossene Fläche: Tür mit Schwelle, Fenster (Linien in der Mitte) oder einfach Wand
        const sw = blank >= T * 0.35 && mm <= 2600 ? findSwing(im, a, b, y0, y1, false) : null;
        if (sw) return { ...base, type: "open", o: { kind: "door", a, b, ...sw, sure: true } };
        if (blank >= T * 0.25 && mid >= 1 && dark <= T * 0.5) return win();
        if (solid && blank >= T * 0.4 && faces >= 2) return win();
        return { ...base, type: "wall" };
      }
      const sw = mm <= 2600 ? findSwing(im, a, b, y0, y1, mm <= EMPTY_DOOR[1]) : null;
      // ein Bett oder Schrank unter dem Fenster sieht aus wie ein Türblatt: die Linien in der Wand zählen mehr
      if (sw && (sw.arc || !(faces >= 2 && mid >= 1))) return { ...base, type: "open", o: { kind: "door", a, b, ...sw, sure: true } };
      // eine einzelne lange Linie mitten in der Lücke ist eher eine Achse als ein Fenster
      if (lines >= 1 && (!im.tone || mid >= 1) && dark <= Math.max(2, T * 0.4) && blank >= T * 0.2 && !(lines === 1 && mid === 1 && mm > 2600 && Math.max(w, h) * s > HALL)) return win();
      if (blank >= T * 0.85 && mm >= EMPTY_DOOR[0] && mm <= EMPTY_DOOR[1]) return { ...base, type: "open", o: { kind: "door", a, b, hinge: null, side: 1, sure: false } };
      return { ...base, type: "break" };
    }
    // mehrschalige Wand (Linie läuft überall durch): nur Abschnitte mit mehr Linien sind Fenster
    const len = (f: (i: Item) => boolean) => items.filter(f).reduce((p, i) => p + i.b - i.a, 0);
    const winLen = len((i) => i.o?.kind === "window" && !!i.mid), body = len((i) => i.type === "wall") + winLen;
    // Wechseln sich Fenster und Wandstücke ohne Linie ab, sind es wirklich Fenster (Büro mit Fensterreihe)
    const plain = items.filter((i) => i.type === "wall" && (i.b - i.a) * s >= 250), row = plain.length >= 3 && plain.reduce((n, i) => n + i.b - i.a, 0) >= body * 0.12;
    if (!solid && winLen > body * 0.6 && !row) {
      const byMid = new Map<number, number>();
      for (const i of items) if (i.o?.kind === "window") byMid.set(i.mid!, (byMid.get(i.mid!) ?? 0) + i.b - i.a);
      const usual = [...byMid].sort((p, q) => q[1] - p[1])[0]?.[0] ?? 0;
      for (const i of items) if (i.o?.kind === "window" && i.mid! <= usual && fill[(i.a + i.b) >> 1] >= 0.8) { i.type = "wall"; i.o = undefined; }
    }
    // Züge ohne Unterbrechung
    let run: Item[] = [];
    const flush = () => {
      while (run.length && run[run.length - 1].type === "open") run.pop();
      while (run.length && run[0].type === "open") run.shift();
      if (run.length) {
        const a = run[0].a, b = run[run.length - 1].b;
        const own = t.segs.filter((g) => g.b > a && g.a < b);
        if (own.length) {
          const lead = own.reduce((p, q) => (q.b - q.a > p.b - p.a ? q : p));
          out.push({ a, b, y0: lead.y0, y1: lead.y1, openings: run.filter((i) => i.type === "open").map((i) => i.o!) });
        }
      }
      run = [];
    };
    for (const i of items) if (i.type === "break") flush(); else run.push(i);
    flush();
  }
  // Überlappen sich zwei Züge (dünne Wand läuft in eine dicke), behält die dickere den Platz
  // (kurze Stummel, z. B. Stahlstützen an der Hallenwand, kommen zuletzt und zerschneiden keine lange Wand)
  const stub = (l: LineWall) => (l.b - l.a < (l.y1 - l.y0) * 3 && (l.b - l.a) * s < 1500 ? 1 : 0);
  out.sort((p, q) => stub(p) - stub(q) || q.y1 - q.y0 - (p.y1 - p.y0));
  const res: LineWall[] = [];
  for (const c of out) {
    let parts = [c];
    for (const k of res) parts = parts.flatMap((p) => {
      const ov = Math.min(p.y1, k.y1) - Math.max(p.y0, k.y0);
      if (ov < (p.y1 - p.y0) * 0.4 || k.b <= p.a || k.a >= p.b) return [p];
      const cut = (a: number, b: number): LineWall => ({ ...p, a, b, openings: p.openings.filter((o) => o.a >= a && o.b <= b) });
      return [cut(p.a, k.a), cut(k.b, p.b)].filter((q) => q.b - q.a >= MIN_WALL / s / 2);
    });
    res.push(...parts);
  }
  return res;
}

const flipXY = (m: Uint8Array, w: number, h: number): Uint8Array => { const o = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[x * h + y] = m[y * w + x]; return o; };

interface Rect extends LineWall { vertical: boolean }

function scanBoth(im: Img, M: Mask, solid: boolean): Rect[] {
  const V: Img = { w: im.h, h: im.w, s: im.s, ink: flipXY(im.ink, im.w, im.h), tone: im.tone, probe: im.probe, blue: flipXY(im.blue, im.w, im.h), pale: im.pale && flipXY(im.pale, im.w, im.h) };
  return [...scanLines(im, M, solid).map((l) => ({ ...l, vertical: false })), ...scanLines(V, flipXY(M, im.w, im.h), solid).map((l) => ({ ...l, vertical: true }))];
}
const box = (r: Rect) => (r.vertical ? { x0: r.y0, x1: r.y1, y0: r.a, y1: r.b } : { x0: r.a, x1: r.b, y0: r.y0, y1: r.y1 });
const lenSum = (R: Rect[]) => R.reduce((p, r) => p + r.b - r.a, 0);

/** Blattrahmen: zusammenhängende dünne Fläche fast so groß wie das Bild, in der noch deutlich mehr liegt → weg damit. */
function dropFrame(M: Mask, w: number, h: number): Mask {
  const seen = new Uint8Array(w * h), stack = new Int32Array(w * h);
  const total = M.reduce((p, v) => p + v, 0);
  const out = M.slice(), sizes: { x: number; y: number }[] = [], frames: { list: number[]; w: number; h: number; at: number }[] = [];
  for (let i0 = 0; i0 < M.length; i0++) {
    if (!M[i0] || seen[i0]) continue;
    let sp = 0, top = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
    stack[sp++] = i0; seen[i0] = 1;
    const list: number[] = [];
    while (sp) {
      const i = stack[--sp], x = i % w, y = (i / w) | 0;
      list.push(i); top++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && M[j] && !seen[j]) { seen[j] = 1; stack[sp++] = j; }
    }
    if (x1 - x0 > w * 0.85 && y1 - y0 > h * 0.8 && total - top > top * 0.4) {
      // nur wenn die Fläche wirklich außen am Rand läuft
      const m = 0.12, edge = list.filter((i) => { const x = i % w, y = (i / w) | 0; return x < x0 + w * m || x > x1 - w * m || y < y0 + h * m || y > y1 - h * m; }).length;
      if (edge > top * 0.85) frames.push({ list, w: x1 - x0, h: y1 - y0, at: sizes.length });
    }
    sizes.push({ x: x1 - x0, y: y1 - y0 });
  }
  // Ein Rahmen umschließt ein ganzes Gebäude. Liegt innen nur Kleineres (Kern, Tische), ist es selbst die Außenwand.
  for (const f of frames) if (sizes.some((q, i) => i !== f.at && q.x > f.w * 0.4 && q.y > f.h * 0.4)) for (const i of f.list) out[i] = 0;
  return out;
}

/** Nur zusammenhängende Gebäude behalten: Überschriften, Legenden, Maßstabsleisten und Blattrahmen fallen weg. */
function keepBuilding(R: Rect[], w: number, h: number, s: number, solid: boolean): Rect[] {
  const near = 150 / s, id = R.map((_, i) => i);
  const root = (i: number): number => (id[i] === i ? i : (id[i] = root(id[i])));
  const B = R.map(box);
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
    const p = B[i], q = B[j];
    if (p.x0 - near < q.x1 && q.x0 - near < p.x1 && p.y0 - near < q.y1 && q.y0 - near < p.y1) id[root(i)] = root(j);
  }
  const groups = new Map<number, number[]>();
  R.forEach((_, i) => { const k = root(i); groups.set(k, [...(groups.get(k) ?? []), i]); });
  let G = [...groups.values()].map((ix) => ({ ix, len: ix.reduce((p, i) => p + R[i].b - R[i].a, 0),
    x0: Math.min(...ix.map((i) => B[i].x0)), x1: Math.max(...ix.map((i) => B[i].x1)), y0: Math.min(...ix.map((i) => B[i].y0)), y1: Math.max(...ix.map((i) => B[i].y1)) }));
  // Blattrahmen: Rechteck fast so groß wie das Bild, ohne Öffnungen, mit einem Gebäude darin
  G = G.filter((g) => !(g.ix.length <= 6 && g.x1 - g.x0 > w * 0.85 && g.y1 - g.y0 > h * 0.8 && g.ix.every((i) => !R[i].openings.length)
    && G.some((o) => o !== g && o.ix.length >= 3 && o.x0 > g.x0 && o.x1 < g.x1 && o.y0 > g.y0 && o.y1 < g.y1)));
  if (!G.length) return [];
  const main = G.reduce((p, q) => (q.len > p.len ? q : p));
  return G.filter((g) => g === main || g.len >= main.len * 0.3 || ((solid || g.ix.length >= 3) && g.len * s >= 1000 && g.x0 >= main.x0 && g.x1 <= main.x1 && g.y0 >= main.y0 && g.y1 <= main.y1)).flatMap((g) => g.ix.map((i) => R[i]));
}

/** Sind die „gefüllten Wände“ in Wahrheit nur dick gezeichnete Doppellinien? */
function pairedLines(R: Rect[], s: number): boolean {
  let paired = 0;
  for (const r of R) {
    const t = r.y1 - r.y0;
    if (t * s > 140) continue;
    if (R.some((q) => q !== r && q.vertical === r.vertical && (q.y1 - q.y0) * s <= 140 && Math.min(q.b, r.b) - Math.max(q.a, r.a) > (r.b - r.a) * 0.6
      && (() => { const g = Math.max(q.y0 - r.y1, r.y0 - q.y1) * s; return g > 20 && g < MAX_HOLLOW; })())) paired += r.b - r.a;
  }
  return paired > lenSum(R) * 0.55;
}

/**
 * Handyfoto vom Papierplan: Tisch oder Boden rund ums Blatt. Große dunkle Flächen am Bildrand werden samt Papierkante
 * ausgeblendet, sonst gelten Papierkante und Tisch als Wand und verfälschen die Richtung schräger Wände.
 */
function paperOnly(k: Work, s: number): Mask | undefined {
  const { w, h, lum } = k, T = Math.max(6, Math.round(Math.max(w, h) / 160)), gw = Math.ceil(w / T), gh = Math.ceil(h / T);
  const bright = [...Array(2000).keys()].map((i) => lum[Math.floor(((i + 0.5) / 2000) * lum.length)]).sort((a, b) => a - b)[1700];
  const dark = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    let n = 0, all = 0;
    for (let y = gy * T; y < Math.min(h, (gy + 1) * T); y += 2) for (let x = gx * T; x < Math.min(w, (gx + 1) * T); x += 2) { all++; if (lum[y * w + x] < bright * 0.5) n++; }
    dark[gy * gw + gx] = n >= all * 0.95 ? 1 : 0;
  }
  const table = new Uint8Array(gw * gh);
  for (let i0 = 0; i0 < dark.length; i0++) {
    const onEdge = (i: number) => i % gw === 0 || i % gw === gw - 1 || i < gw || i >= gw * (gh - 1);
    if (!dark[i0] || !onEdge(i0)) continue;
    const g = [i0];
    dark[i0] = 0;
    let rim = 0;
    for (let n = 0; n < g.length; n++) {
      const i = g[n], x = i % gw;
      if (onEdge(i)) rim++;
      for (const j of [x ? i - 1 : -1, x < gw - 1 ? i + 1 : -1, i - gw, i + gw]) if (j >= 0 && j < dark.length && dark[j]) { dark[j] = 0; g.push(j); }
    }
    // viel Rand und dicker als jede Wand: keine Wand, die zufällig am Bildrand liegt
    if (rim >= (gw + gh) * 0.15 && (g.length / rim) * T * s > MAX_THICK) for (const i of g) table[i] = 1;
  }
  if (!table.includes(1)) return undefined;
  const inside = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const gx = (x / T) | 0, gy = (y / T) | 0;
    let hit = 0;
    for (let v = Math.max(0, gy - 1); v <= Math.min(gh - 1, gy + 1); v++) for (let u = Math.max(0, gx - 1); u <= Math.min(gw - 1, gx + 1); u++) hit |= table[v * gw + u];
    inside[y * w + x] = hit ? 0 : 1;
  }
  return inside;
}

/** Alle waagerechten und senkrechten Striche ab `n` Punkten entfernen; übrig bleiben schräge Linien, Bögen und Schrift. */
function dropAxisLines(ink: Mask, w: number, h: number, n: number): Mask {
  const out = ink.slice();
  const run = (len: number, at: (i: number) => number) => {
    for (let i = 0, a = 0; i <= len; i++) {
      if (i < len && ink[at(i)]) continue;
      if (i - a >= n) for (let j = a; j < i; j++) out[at(j)] = 0;
      a = i + 1;
    }
  };
  for (let y = 0; y < h; y++) run(w, (i) => y * w + i);
  for (let x = 0; x < w; x++) run(h, (i) => i * w + x);
  return out;
}

interface Try { back?: (x: number, y: number) => [number, number]; lum: Uint8Array; rects: Rect[]; found: Rect[]; im: Img; solid: boolean; score: number; clean: boolean }
/** Eine Lesart des Plans: alle Striche dunkler als `level`, Wände als volle Flächen (`solid`) oder als Doppellinie/Schraffur. */
function detectAt(k: Work, s: number, level: number, solid: boolean): Try {
  const im: Img = { w: k.w, h: k.h, s, ink: inkMask(k, level), blue: k.blue, pale: solid && level < 0.88 ? inkMask(k, 0.88) : undefined };
  const M = solid ? openSquare(fillSpecks(im.ink, k.w, k.h, Math.max(3, Math.round(70 / s))), k.w, k.h, Math.max(2, Math.round(MIN_THICK / s))) : fillNarrow(im.ink, k.w, k.h, s);
  const found = scanBoth(im, dropFrame(M, k.w, k.h), solid);
  const net = wallNet(keepBuilding(found, k.w, k.h, s, solid), s);
  const rects = net.walls as Rect[], paired = solid && pairedLines(rects, s);
  return { lum: k.lum, rects, found, im, solid, score: paired ? net.score * 0.3 : net.score, clean: solid && !paired && rects.length >= 4 && lenSum(rects) > lenSum(found) * 0.9 };
}
/** Sind die Räume zwischen den Wänden eingefärbt (Bodenbelag, Exposé) statt papierweiß? */
function colouredFloor(t: Try, k: Work): boolean {
  if (t.back || !t.rects.length) return false;
  const bb = t.rects.map(box), x0 = Math.min(...bb.map((b) => b.x0)), x1 = Math.max(...bb.map((b) => b.x1)), y0 = Math.min(...bb.map((b) => b.y0)), y1 = Math.max(...bb.map((b) => b.y1));
  const all = [...Array(2000).keys()].map((i) => t.lum[Math.floor(((i + 0.5) / 2000) * t.lum.length)]).sort((a, b) => a - b), paper = all[1900];
  let n = 0, tinted = 0;
  for (let y = 0; y < 60; y++) for (let x = 0; x < 60; x++) {
    const v = t.lum[Math.round(y0 + ((y + 0.5) / 60) * (y1 - y0)) * k.w + Math.round(x0 + ((x + 0.5) / 60) * (x1 - x0))];
    if (v === undefined) continue;
    n++; if (v < paper - 14) tinted++;
  }
  return tinted > n * 0.55;
}
const corners = (R: Rect[]): Point[][] => R.map((r) => { const b = box(r); return [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }]; });
/** Wie gut füllen die Wände ein Haus? Lange Wände im Verhältnis zur Hausgröße zählen, viele kurze Stücke nicht. */
function quality(W: Point[][], mm: number): number {
  if (!W.length) return 0;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, len = 0;
  for (const P of W) {
    for (const p of P) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    len += Math.max(Math.hypot(P[1].x - P[0].x, P[1].y - P[0].y), Math.hypot(P[2].x - P[1].x, P[2].y - P[1].y));
  }
  // je Stück zählt nur, was über 1,5 m hinausgeht – gemessen an der Hausgröße
  return Math.max(0, len - (W.length * (x1 - x0 + y1 - y0)) / 14) / Math.max(1, x1 - x0 + y1 - y0, 3000 / mm);
}

/* ---------- Wandton: gleichmäßig gefüllte Wände ---------- */

/** Farbtöne, die im Plan als ruhige Fläche vorkommen, häufigste zuerst */
function flatTones(k: Work): [number, number, number][] {
  const { w, h, rgb } = k, H = new Map<number, [number, number, number, number]>();
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    const i = (y * w + x) * 3;
    let flat = !k.inside || !!k.inside[y * w + x];
    for (let c = 0; flat && c < 3; c++) if (Math.abs(rgb[i + c] - rgb[i + 3 + c]) > 8 || Math.abs(rgb[i + c] - rgb[i + w * 3 + c]) > 8) flat = false;
    if (!flat) continue;
    const id = (rgb[i] >> 3) * 1024 + (rgb[i + 1] >> 3) * 32 + (rgb[i + 2] >> 3), e = H.get(id);
    if (e) { e[0]++; e[1] += rgb[i]; e[2] += rgb[i + 1]; e[3] += rgb[i + 2]; } else H.set(id, [1, rgb[i], rgb[i + 1], rgb[i + 2]]);
  }
  const out: [number, number, number][] = [];
  for (const e of [...H.values()].sort((a, b) => b[0] - a[0])) {
    if (e[0] < w * h * 0.0008 || out.length >= 16) break;
    const c: [number, number, number] = [e[1] / e[0], e[2] / e[0], e[3] / e[0]];
    if (!out.some((o) => Math.max(...o.map((v, i) => Math.abs(v - c[i]))) < 12)) out.push(c);
  }
  return out;
}

/** Feine Striche auf beliebigem Grund: deutlich dunkler als die Umgebung (Schließen minus Bild) */
function fineLines(lum: Uint8Array, w: number, h: number, n: number): Mask {
  const slide = (src: Uint8Array, len: number, lines: number, at: (l: number, i: number) => number, max: boolean) => {
    const out = new Uint8Array(src.length), q = new Int32Array(len);
    for (let l = 0; l < lines; l++) {
      let a = 0, b = 0;
      for (let i = 0; i < len + n; i++) {
        if (i < len) { const v = src[at(l, i)]; while (b > a && (max ? src[at(l, q[b - 1])] <= v : src[at(l, q[b - 1])] >= v)) b--; q[b++] = i; }
        const c = i - n;
        if (c < 0) continue;
        while (q[a] < c - n) a++;
        out[at(l, c)] = src[at(l, q[a])];
      }
    }
    return out;
  };
  const both = (src: Uint8Array, max: boolean) => slide(slide(src, w, h, (l, i) => l * w + i, max), h, w, (l, i) => i * w + l, max);
  const closed = both(both(lum, true), false), out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = closed[i] - lum[i] > 28 ? 1 : 0;
  return out;
}

/** Länge aller Wände ohne Öffnungen */
const wallLength = (R: Rect[]): number => R.reduce((n, r) => n + r.b - r.a - r.openings.reduce((q, o) => q + o.b - o.a, 0), 0);

/** übliche Wandstärken: zusammen mindestens die Hälfte der Länge */
function usualThick(R: Rect[]): number[] {
  const out: number[] = [];
  let left = [...R];
  while (left.length && out.length < 3) {
    const of = (r: Rect) => left.filter((q) => Math.abs(q.y1 - q.y0 - (r.y1 - r.y0)) <= Math.max(1, (r.y1 - r.y0) * 0.25));
    const top = left.reduce((p, r) => (lenSum(of(r)) > lenSum(of(p)) ? r : p)), g = of(top);
    if (lenSum(g) < lenSum(R) * 0.15) break;
    out.push(top.y1 - top.y0);
    left = left.filter((q) => !g.includes(q));
  }
  return out;
}

/**
 * Viele echte Pläne (Exposé, Einrichtungsplan) haben graue Böden, Schatten und Möbel in allen Farben. Die Wände sind
 * dort durchgehend im selben Ton gefüllt. Gesucht ist der Ton, dessen Flächen lange schmale Bänder bilden, die
 * aneinanderstoßen und dunkler sind als das, was links und rechts davon liegt.
 */
function detectTone(k: Work, s0: number): (Try & { worth: number }) | null {
  // Den Ton im verkleinerten Bild suchen (viele Versuche), die Wände danach im genauen Bild lesen
  const g = Math.max(1, Math.min(Math.floor(Math.max(k.w, k.h) / 700), Math.floor(30 / s0))), s = s0 * g, w = Math.floor(k.w / g), h = Math.floor(k.h / g);
  let rgb = k.rgb, inside = k.inside;
  if (g > 1) {
    rgb = new Uint8Array(w * h * 3);
    inside = k.inside && new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * g * k.w + x * g, j = y * w + x;
      for (let c = 0; c < 3; c++) rgb[j * 3 + c] = k.rgb[i * 3 + c];
      if (inside) inside[j] = k.inside![i];
    }
  }
  const grey = greyOf(rgb), min = Math.max(2, Math.round(MIN_THICK / s)), none = new Uint8Array(w * h), side = Math.max(3, Math.round(80 / s));
  interface Tone { worth: number; colour: number[]; R: Rect[]; pure: number }
  const tried: Tone[] = [];
  for (const c of flatTones({ ...k, w, h, rgb, inside })) {
    const raw = ofTone(rgb, c, inside), M = openSquare(raw, w, h, min), R = scanBoth({ w, h, s, ink: M, blue: none, tone: true, probe: true }, M, true);
    // hunderte Krümel: Rauschen oder Papier, keine Wände
    if (R.length < 4 || R.length > 500 || lenSum(R) * s < R.length * 600) continue;
    const thick = openSquare(raw, w, h, Math.max(4, Math.round(700 / s)));
    let area = 0, blob = 0, contrast = 0, n = 0, joined = 0, total = 0;
    for (let i = 0; i < M.length; i++) { area += M[i]; blob += thick[i]; }
    const tone = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
    for (const r of R) {
      const len = r.b - r.a - r.openings.reduce((q, o) => q + o.b - o.a, 0), mid = (r.y0 + r.y1) / 2;
      total += len;
      if ([r.a, r.b].some((e) => R.some((q) => q.vertical !== r.vertical && e >= q.y0 - 3 && e <= q.y1 + 3 && mid >= q.a - 3 && mid <= q.b + 3))) joined += len;
      for (let u = Math.ceil(r.a) + 1; u < r.b - 1; u += 2) for (const v of [r.y0 - side, r.y1 + side - 1]) {
        const x = Math.round(r.vertical ? v : u), y = Math.round(r.vertical ? u : v);
        contrast += (x < 0 || y < 0 || x >= w || y >= h ? 255 : grey[y * w + x]) - tone; n++;
      }
    }
    // rein: schmale Bänder statt breiter Flächen, dunkler als die Umgebung
    const pure = (1 - blob / Math.max(1, area)) ** 2 * Math.min(1, (total * 190) / s / Math.max(1, area)) * Math.max(0, Math.min(1, contrast / Math.max(1, n) / 60));
    tried.push({ worth: ((joined * s) / 1000) * pure, colour: c, R, pure });
  }
  const best = tried.reduce<Tone | null>((p, q) => (q.worth > (p?.worth ?? 0) ? q : p), null);
  if (!best) return null;
  // Zweiter Wandton (tragende Wände schwarz, die übrigen grau): nicht dicker, setzt die Wände des ersten fort
  const near = Math.max(3, 60 / s), usual = Math.max(...usualThick(best.R)), colours = [best.colour];
  for (const q of tried) {
    if (q === best || q.pure < 0.25) continue;
    const own = q.R.filter((r) => r.b - r.a > (r.y1 - r.y0) * 2 && (r.y1 - r.y0) * s >= 60 && r.y1 - r.y0 <= usual * 1.35 + 1);
    const linked = own.filter((r) => { const b = box(r); return best.R.some((o) => { const c = box(o); return Math.min(b.x1, c.x1) - Math.max(b.x0, c.x0) > -near && Math.min(b.y1, c.y1) - Math.max(b.y0, c.y0) > -near; }); });
    if (lenSum(own) >= lenSum(q.R) * 0.6 && lenSum(linked) >= lenSum(q.R) * 0.5 && lenSum(linked) >= lenSum(best.R) * 0.1) colours.push(q.colour);
  }
  return readTone(k, s0, colours, best.worth);
}

const greyOf = (rgb: Uint8Array): Uint8Array => { const o = new Uint8Array(rgb.length / 3); for (let i = 0; i < o.length; i++) o[i] = 0.3 * rgb[i * 3] + 0.59 * rgb[i * 3 + 1] + 0.11 * rgb[i * 3 + 2]; return o; };
/** Bildpunkte in (ungefähr) diesem Ton */
function ofTone(rgb: Uint8Array, c: number[], inside?: Mask): Mask {
  const o = new Uint8Array(rgb.length / 3);
  for (let i = 0; i < o.length; i++) o[i] = Math.abs(rgb[i * 3] - c[0]) <= 16 && Math.abs(rgb[i * 3 + 1] - c[1]) <= 16 && Math.abs(rgb[i * 3 + 2] - c[2]) <= 16 && (!inside || inside[i]) ? 1 : 0;
  return o;
}

/** Wände in den gefundenen Tönen lesen, Türen und Fenster an den feinen Strichen darin */
function readTone(k: Work, s: number, colours: number[][], worth: number): Try & { worth: number } {
  const { w, h } = k, min = Math.max(2, Math.round(MIN_THICK / s)), grey = greyOf(k.rgb), best = { worth, mask: colours.map((c) => ofTone(k.rgb, c, k.inside)).reduce((p, q) => p.map((v, i) => v | q[i])) };
  const { angle } = mainAngle(openSquare(best.mask, w, h, min), w, h), t = turnBy(w, h, angle);
  const bin = (m: Mask) => (angle ? turnGray(m.map((v) => v * 255), w, h, t, false).map((v) => (v > 127 ? 1 : 0)) : m);
  const lum = angle ? turnGray(grey, w, h, t, true) : grey, W = angle ? t.w : w, H = angle ? t.h : h;
  const raw = bin(best.mask), M = openSquare(fillSpecks(raw, W, H, Math.max(3, Math.round(70 / s))), W, H, min);
  const lines = fineLines(lum, W, H, Math.max(2, Math.round(60 / s))), ink = M.map((v, i) => v | lines[i]);
  const im: Img = { w: W, h: H, s, ink, blue: bin(k.blue), tone: true }, found = scanBoth(im, M, true), far = 1500 / s;
  // Einzelne kurze Stücke weit weg von allem anderen: Möbel oder Beschriftung im selben Ton
  const rects = found.filter((r) => {
    const b = box(r), own = r.b - r.a, touch = Math.max(2, 60 / s);
    // frei stehendes Stück, neben dem es auf einer Seite noch dunkler ist: Schatten oder Rand eines Möbels
    if (own * s < 2500 && !found.some((o) => { const c = box(o); return o !== r && Math.min(b.x1, c.x1) - Math.max(b.x0, c.x0) > -touch && Math.min(b.y1, c.y1) - Math.max(b.y0, c.y0) > -touch; })) {
      const at = (v: number) => {
        const q: number[] = [];
        for (let i = 0.1; i < 0.95; i += 0.1) { const u = Math.round(r.a + i * own), x = r.vertical ? Math.round(v) : u, y = r.vertical ? u : Math.round(v); if (x >= 0 && y >= 0 && x < W && y < H) q.push(lum[y * W + x]); }
        return q.length ? median(q) : 255;
      };
      const mid = at((r.y0 + r.y1) / 2);
      if (Math.min(at(r.y0 - touch - 1), at(r.y1 + touch)) < mid - 12) return false;
    }
    return own * s >= 1000 || found.some((o) => { const c = box(o); return o !== r && Math.min(b.x1, c.x1) - Math.max(b.x0, c.x0) > -far && Math.min(b.y1, c.y1) - Math.max(b.y0, c.y0) > -far; });
  });
  return { rects, found, im, lum, solid: true, score: 0, clean: false, worth: best.worth, back: angle ? t.back : (x, y) => [x, y] };
}

export function detectPlan(inp: DetectInput, checkScale = true): DetectResult {
  const k0 = prepare(inp), s = inp.mmPerPx * k0.f;
  // farbige Wände: nur wenn es kräftige Farbflächen gibt, wird der Plan zusätzlich mit Farbe gelesen
  const c0 = k0.strong > 0.001 ? prepare(inp, true) : null;
  k0.inside = paperOnly(k0, s);
  if (c0) c0.inside = k0.inside;
  const { angle } = mainAngle(inkMask(c0 ?? k0, 0.72), k0.w, k0.h);
  const turn = turnBy(k0.w, k0.h, angle);
  const turned = (k: Work, t: Turn): Work => {
    const bl = turnGray(k.blue.map((v) => v * 255), k.w, k.h, t, false);
    const inside = turnGray(k.inside ? k.inside.map((v) => v * 255) : new Uint8Array(k.w * k.h).fill(255), k.w, k.h, t, false).map((v) => (v ? 1 : 0));
    return { w: t.w, h: t.h, inside, lum: turnGray(k.lum, k.w, k.h, t, true), blue: bl.map((v) => (v > 127 ? 1 : 0)), f: k.f, strong: k.strong, rgb: k.rgb };
  };
  const k = angle ? turned(k0, turn) : k0, kc = c0 && (angle ? turned(c0, turn) : c0);
  // Der Plan wird auf mehrere Arten gelesen; es gewinnt die Lesart, deren Wände am besten zusammenhängen
  // Zehnerfehler beim Maßstab (cm statt m eingetippt): Bild riesig oder winzig, um eine Kommastelle verschoben aber stimmig
  const side = Math.max(inp.width, inp.height) * inp.mmPerPx;
  const hint = checkScale ? [0.1, 0.01, 0.001, 10, 100, 1000].find((f) => (side > 100_000 || side < 5000) && side * f >= 6000 && side * f <= 100_000) : undefined;
  if (hint) {
    const other = detectPlan({ ...inp, mmPerPx: inp.mmPerPx * hint }, false), q = quality(other.walls.map((x) => x.points), inp.mmPerPx * hint);
    // eindeutig stimmig: die Gegenprobe mit dem falschen Maßstab dauert lange und ist unnötig
    const mine = q > 1.6 ? 0 : Math.max(...[true, false].map((solid) => quality(corners(detectAt(k, s, 0.72, solid).rects), s)));
    if (other.walls.length >= 4 && q > 1 && q > mine * 1.5) return { walls: [], openings: [], skew: angle, scaleHint: hint };
  }
  let best: Try | null = null;
  for (const work of kc ? [k, kc] : [k]) for (const [level, solid] of [[0.72, true], [0.88, true], [0.35, true], [0.52, true], [0.72, false], [0.45, false], [0.88, false]] as const) {
    const t = detectAt(work, s, level, solid);
    if (!best || t.score > best.score * 1.04) best = t;
    // volle Wände, bei denen kaum etwas aussortiert wurde: eindeutig, weitere Lesarten sparen
    if (level === 0.88 && solid && best.clean) break;
  }
  // Kaum etwas hängt zusammen (graue Böden, Schatten, nur angedeutete Türen): Wände an ihrem Farbton erkennen
  const holes = (R: Rect[]) => R.reduce((n, r) => n + r.openings.length, 0);
  const weak = !best || best.score <= wallLength(best.rects) * s * 0.5 || (best.rects.length < 6 && !best.clean);
  if (weak || (!best!.clean && colouredFloor(best!, k))) {
    const tone = detectTone(k0, s);
    if (tone && tone.worth >= 3 && tone.worth * 1000 >= wallLength(tone.rects) * s * 0.18 && (weak || (lenSum(tone.rects) > lenSum(best!.rects) * 1.05 && holes(tone.rects) >= holes(best!.rects)))) best = tone;
  }
  if (!best) return { walls: [], openings: [], skew: angle };

  const walls: FoundWall[] = [], openings: FoundOpening[] = [];
  const add = (R: Rect[], toImage: (x: number, y: number) => [number, number]) => {
    for (const r of R) {
      const P = (along: number, across: number): Point => { const [x, y] = r.vertical ? toImage(across, along) : toImage(along, across); return { x: x * k0.f, y: y * k0.f }; };
      walls.push({ points: [P(r.a, r.y0), P(r.b, r.y0), P(r.b, r.y1), P(r.a, r.y1)] });
      for (const o of r.openings) {
        const face = o.side < 0 ? r.y0 : r.y1;
        openings.push({ kind: o.kind, wall: walls.length - 1, at: P((o.a + o.b) / 2, face), width: (o.b - o.a) * k0.f, hinge: o.hinge ? P(o.hinge === "a" ? o.a : o.b, face) : null, sure: o.sure });
      }
    }
  };
  const back = best.back ?? ((x: number, y: number): [number, number] => (angle ? turn.back(x, y) : [x, y]));
  add(best.rects, back);

  // schräge Wände (z. B. Erker): gefundene Wände entfernen und den Rest Richtung für Richtung in seiner eigenen Lage lesen
  if (best.rects.length) {
    const { im, solid } = best, size = Math.max(2, Math.round(MIN_THICK / s));
    let rest = solid ? im.ink : dropAxisLines(im.ink, im.w, im.h, Math.round(300 / s));
    const m = Math.ceil(80 / s), bb = best.rects.map(box), z = 3000 / s;
    const X0 = Math.min(...bb.map((b) => b.x0)) - z, X1 = Math.max(...bb.map((b) => b.x1)) + z, Y0 = Math.min(...bb.map((b) => b.y0)) - z, Y1 = Math.max(...bb.map((b) => b.y1)) + z;
    // Der Rand eines Schattens auf dem Foto ist viel heller als die Wände: solche Punkte zählen nicht
    const { lum } = best, tone = (r: Rect) => {
      const v: number[] = [];
      for (let i = 0; i < 60; i++) for (const q of [0.35, 0.65]) {
        const u = Math.round(r.a + ((i + 0.5) / 60) * (r.b - r.a)), c = Math.round(r.y0 + q * (r.y1 - r.y0));
        if (!r.openings.some((o) => u > o.a && u < o.b)) v.push(lum[r.vertical ? u * im.w + c : c * im.w + u]);
      }
      return median(v);
    };
    const wallTone = median(best.rects.map(tone)), paper = [...Array(2000).keys()].map((i) => lum[Math.floor(((i + 0.5) / 2000) * lum.length)]).sort((a, b) => a - b)[1700];
    if (solid) rest = openSquare(rest.map((v, i) => (v && lum[i] <= wallTone + (paper - wallTone) * 0.4 ? 1 : 0)), im.w, im.h, size);
    for (const b of bb) for (let y = Math.max(0, Math.floor(b.y0) - m); y < Math.min(im.h, b.y1 + m); y++) rest.fill(0, y * im.w + Math.max(0, Math.floor(b.x0) - m), y * im.w + Math.min(im.w, Math.ceil(b.x1) + m));
    const skip: number[] = [], ends: [number, number][] = [];
    for (let round = 0; round < 5; round++) {
      const g = mainAngle(rest, im.w, im.h, skip);
      if (Math.abs(g.angle) <= 4 || g.count * s * s <= (solid ? 1000 * 150 : 4000 * s)) break;
      const t2 = turnBy(im.w, im.h, g.angle);
      const bin = (q: Mask) => turnGray(q.map((v) => v * 255), im.w, im.h, t2, false).map((v) => (v > (solid ? 127 : 60) ? 1 : 0));
      const im2: Img = { w: t2.w, h: t2.h, s, ink: bin(im.ink), blue: bin(im.blue) }, r2 = bin(rest);
      const R2 = integral(r2, t2.w, t2.h), e = Math.max(2, Math.round(40 / s));
      // Doppellinie: beide Wandseiten müssen aus übrigen schrägen Strichen bestehen
      const faces = (r: Rect) => [r.y0, r.y1].every((y) => {
        let n = 0;
        for (let i = Math.round(r.a); i < r.b; i++) n += boxSum(R2, t2.w, t2.h, ...(r.vertical ? [y - e, i, y + e, i + 1] : [i, y - e, i + 1, y + e]).map(Math.round) as [number, number, number, number]) ? 1 : 0;
        return n >= (r.b - r.a) * 0.5;
      });
      const S = scanBoth(im2, solid ? r2 : fillNarrow(im2.ink, t2.w, t2.h, s), solid).filter((r) => {
        if ((r.b - r.a) * s < 1000 || (!solid && !faces(r)) || r.b - r.a < (r.y1 - r.y0) * 2.5) return false;
        const b = box(r), [cx, cy] = t2.back((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
        return cx > X0 && cx < X1 && cy > Y0 && cy < Y1;
      });
      // Richtung ohne Wand (z. B. die Falte einer Bettdecke): die nächste versuchen
      if (!S.length) { skip.push(g.angle); continue; }
      add(S, (x, y) => back(...t2.back(x, y)));
      for (const r of S) {
        const b = box(r), c = (r.y0 + r.y1) / 2;
        for (const v of [r.a, r.b]) ends.push(r.vertical ? t2.back(c, v) : t2.back(v, c));
        for (let y = b.y0 - m; y < b.y1 + m; y += 0.7) for (let x = b.x0 - m; x < b.x1 + m; x += 0.7) {
          const [px, py] = t2.back(x, y).map(Math.round);
          if (px >= 0 && py >= 0 && px < im.w && py < im.h) rest[py * im.w + px] = 0;
        }
      }
    }
    // gerades Stück zwischen zwei schrägen Wänden (Stirnseite eines Erkers): hängt an keiner anderen geraden Wand
    const hits = (x: number, y: number) => ends.some((q) => Math.hypot(q[0] - x, q[1] - y) * s < 600);
    add(best.found.filter((r) => {
      const c = (r.y0 + r.y1) / 2;
      return !bb.some((b) => { const o = box(r); return Math.min(o.x1, b.x1) - Math.max(o.x0, b.x0) > 0 && Math.min(o.y1, b.y1) - Math.max(o.y0, b.y0) > 0; })
        && [r.a, r.b].every((v) => (r.vertical ? hits(c, v) : hits(v, c)));
    }), back);
  }
  return { walls, openings, skew: angle };
}
