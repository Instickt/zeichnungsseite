/**
 * Logo des Lieferanten so aufbereiten, dass es ohne Kasten in der Oberfläche sitzt: weißer Hintergrund weg, Rand abgeschnitten,
 * und für dunkle Flächen eine Fassung, in der dunkle Schrift hell wird. Farbige Schilder und Fotos bleiben, wie sie sind.
 */
export interface Pixels { data: Uint8ClampedArray; width: number; height: number }
export interface Logos { /** für dunkle Flächen */ dark: string; /** für helle Flächen */ clear: string }

const WHITE = 240, NEAR = 3;
/** zusammenhängende Flächen aller Punkte, für die `on` gilt */
function areas(w: number, h: number, on: (i: number) => boolean): { of: Int32Array; list: { px: number[]; x0: number; y0: number; x1: number; y1: number; rim: boolean }[] } {
  const of = new Int32Array(w * h).fill(-1), list: { px: number[]; x0: number; y0: number; x1: number; y1: number; rim: boolean }[] = [];
  for (let s = 0; s < w * h; s++) {
    if (of[s] >= 0 || !on(s)) continue;
    const a = { px: [s], x0: w, y0: h, x1: 0, y1: 0, rim: false }, id = list.push(a) - 1; of[s] = id;
    for (let k = 0; k < a.px.length; k++) {
      const i = a.px[k], x = i % w, y = (i / w) | 0;
      a.x0 = Math.min(a.x0, x); a.x1 = Math.max(a.x1, x); a.y0 = Math.min(a.y0, y); a.y1 = Math.max(a.y1, y);
      if (!x || !y || x === w - 1 || y === h - 1) a.rim = true;
      for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && of[j] < 0 && on(j)) { of[j] = id; a.px.push(j); }
    }
  }
  return { of, list };
}
const box = (a: { x0: number; y0: number; x1: number; y1: number }) => (a.x1 - a.x0 + 1) * (a.y1 - a.y0 + 1);

/** Weißen Hintergrund durchsichtig machen. „fest“ = das Logo ist ein farbiges Schild oder ein Foto und bleibt unverändert. */
export function clearWhite(p: Pixels): "frei" | "fest" {
  const { data: d, width: w, height: h } = p, n = w * h, low = (i: number) => Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]), solid = (i: number) => d[i * 4 + 3] > 127;
  let rim = 0, open = 0, white = 0;
  for (let i = 0; i < n; i++) { const x = i % w, y = (i / w) | 0; if (x && y && x < w - 1 && y < h - 1) continue; rim++; if (!solid(i)) open++; else if (low(i) >= WHITE) white++; }
  if (open > rim * 0.5) return "frei";
  if (open + white < rim * 0.6) return "fest";
  const whites = areas(w, h, (i) => solid(i) && low(i) >= WHITE), ink = areas(w, h, (i) => solid(i) && low(i) < WHITE), gone = new Uint8Array(n), holes = new Map<number, number[]>();
  whites.list.forEach((a, k) => { if (a.rim) for (const i of a.px) gone[i] = 1; else { const l = a.px[0] % w ? ink.of[a.px[0] - 1] : -1; holes.set(l, [...(holes.get(l) ?? []), k]); } });
  // Eingeschlossenes Weiß: im Buchstaben (O, A) ist es Hintergrund, auf einem farbigen Schild ist es Schrift
  for (const [l, ks] of holes) {
    const a = ink.list[l], inside = ks.reduce((s, k) => s + whites.list[k].px.length, 0), sign = !!a && ks.length >= 3 && (a.px.length + inside) / box(a) > 0.6 && ks.every((k) => box(whites.list[k]) < box(a) * 0.2);
    if (!sign) for (const k of ks) for (const i of whites.list[k].px) gone[i] = 1;
  }
  // Ränder sind mit Weiß gemischt: Farbe der Nachbarn nehmen und das Weiß herausrechnen
  const src = d.slice();
  for (let i = 0; i < n; i++) {
    if (gone[i]) { d[i * 4 + 3] = 0; continue; }
    const x = i % w, y = (i / w) | 0; let edge = false, best = i, min = 256;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const u = x + dx, v = y + dy; if (u < 0 || v < 0 || u >= w || v >= h) continue; const j = v * w + u; if (gone[j]) edge = true; else { const m = Math.min(src[j * 4], src[j * 4 + 1], src[j * 4 + 2]); if (m < min) { min = m; best = j; } } }
    if (!edge || min > 230) continue;
    const a = Math.min(1, (255 - Math.min(src[i * 4], src[i * 4 + 1], src[i * 4 + 2])) / (255 - min));
    if (a < 0.97) { for (let c = 0; c < 3; c++) d[i * 4 + c] = src[best * 4 + c]; d[i * 4 + 3] = Math.round(src[i * 4 + 3] * a); }
  }
  return "frei";
}

const lin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const light = (r: number, g: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
/** Kontrast zur dunklen Oberfläche (#1d2125) */
export const onDark = (r: number, g: number, b: number): number => (light(r, g, b) + 0.05) / (light(29, 33, 37) + 0.05);
/** Helle Firmenfarbe (Gelb, Orange): Darauf braucht es dunkle statt weißer Schrift */
export const isLight = (color: string): boolean => onDark(...([1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) as [number, number, number])) > 6;
/** Schwarz und Grau werden hell, dunkle Farben nur so viel heller, dass man sie gut sieht */
export function lift(r: number, g: number, b: number): [number, number, number] {
  if (onDark(r, g, b) >= NEAR) return [r, g, b];
  if (Math.max(r, g, b) - Math.min(r, g, b) < 36) { const v = 246 - (r + g + b) / 8; return [v, v, v]; }
  // Kräftige Farben bleiben nah am Original, gedeckte (z. B. Dunkelblau) dürfen deutlich heller werden
  const goal = Math.max(r, g, b) - Math.min(r, g, b) > 120 ? NEAR : 6;
  for (let k = 0.04; k < 1; k += 0.04) { const c = [r, g, b].map((v) => v + (255 - v) * k) as [number, number, number]; if (onDark(...c) >= goal) return c; }
  return [255, 255, 255];
}
/** Dunkles aufhellen, das direkt auf dem Hintergrund steht; dunkle Schrift auf einem farbigen Schild bleibt dunkel */
export function forDark(p: Pixels): void {
  const { data: d, width: w, height: h } = p, dim = (i: number) => d[i * 4 + 3] > 20 && onDark(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) < NEAR;
  for (const a of areas(w, h, dim).list) {
    let free = 0, inside = 0;
    for (const i of a.px) { const x = i % w, y = (i / w) | 0; for (const [dx, dy] of [[-3, 0], [3, 0], [0, -3], [0, 3]]) { const u = x + dx, v = y + dy, j = v * w + u; if (u < 0 || v < 0 || u >= w || v >= h || d[j * 4 + 3] < 40) free++; else if (!dim(j)) inside++; } }
    if (free >= inside) for (const i of a.px) { const c = lift(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); for (let k = 0; k < 3; k++) d[i * 4 + k] = c[k]; }
  }
}

/** beide Fassungen als Bild; geht etwas schief, bleibt das Logo, wie es ist */
export async function logosOf(src: string): Promise<Logos> {
  try {
    const img = new Image(); img.src = src; await img.decode();
    const k = Math.min(1, 640 / (img.naturalWidth || 640), 400 / (img.naturalHeight || 400)), c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true })!;
    c.width = Math.max(1, Math.round((img.naturalWidth || 640) * k)); c.height = Math.max(1, Math.round((img.naturalHeight || 256) * k)); g.drawImage(img, 0, 0, c.width, c.height);
    const p = g.getImageData(0, 0, c.width, c.height); if (clearWhite(p) === "fest") return { dark: src, clear: src };
    let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
    for (let i = 0; i < c.width * c.height; i++) if (p.data[i * 4 + 3] > 12) { const x = i % c.width, y = (i / c.width) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (x1 < x0) return { dark: src, clear: src };
    const out = () => { c.width = x1 - x0 + 1; c.height = y1 - y0 + 1; g.putImageData(p, -x0, -y0); return c.toDataURL("image/png"); }, clear = out();
    forDark(p); return { dark: out(), clear };
  } catch { return { dark: src, clear: src }; }
}
