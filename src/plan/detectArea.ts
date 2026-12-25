/**
 * Rahmen über einem großen Grundriss: nur dieser Bereich wird erkannt und auf Wunsch gezeigt (z. B. eine Halle vom Werksplan).
 * Ziehen an Ecke oder Kante ändert die Größe, in der Mitte verschiebt es, daneben beginnt ein neuer Rahmen.
 */
import { svgEl } from "../canvas";
import type { Point, Viewport } from "../viewport";
import type { Background } from "./model";
import { applyH, invert, type Mat3 } from "./photo";

export interface Area { x0: number; y0: number; x1: number; y1: number }
/** Kennzeichen in photoSteps: Bild wurde nur zugeschnitten, der ganze Plan lässt sich ohne Verlust zurückholen */
export const CUT_STEP = "Auf einen Bereich zugeschnitten";
/** ab dieser Seitenlänge (mm) wird der Bereich angeboten */
export const BIG_PLAN = 25_000;
const MIN = 2000;

export const bgArea = (bg: Background, mm: number): Area => { const x = bg.x ?? 0, y = bg.y ?? 0; return { x0: x, x1: x + bg.widthPx * mm, y0: y - bg.heightPx * mm, y1: y }; };
/** Bereich in ganzen Bildpunkten des Bildes (w × h) */
export function areaPx(a: Area, all: Area, w: number, h: number): { x: number; y: number; w: number; h: number } {
  const kx = w / (all.x1 - all.x0), ky = h / (all.y1 - all.y0), lim = (v: number, m: number) => Math.max(0, Math.min(m, Math.round(v)));
  const x = lim((a.x0 - all.x0) * kx, w - 1), y = lim((all.y1 - a.y1) * ky, h - 1);
  return { x, y, w: Math.max(1, lim((a.x1 - all.x0) * kx, w) - x), h: Math.max(1, lim((all.y1 - a.y0) * ky, h) - y) };
}
export function cutPixels(d: { width: number; data: Uint8ClampedArray }, c: { x: number; y: number; w: number; h: number }): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(c.w * c.h * 4);
  for (let y = 0; y < c.h; y++) { const i = ((c.y + y) * d.width + c.x) * 4; out.set(d.data.subarray(i, i + c.w * 4), y * c.w * 4); }
  return out;
}
/** Hintergrund auf den Bereich zuschneiden; das ganze Bild bleibt als Original erhalten */
export function cutBackground(b: Background, assetId: string, c: { x: number; y: number; w: number; h: number }, mm: number): Background {
  const f = (b.fromOriginal ?? [1, 0, 0, 0, 1, 0, 0, 0, 1]) as Mat3;
  const moved = [f[0] - c.x * f[6], f[1] - c.x * f[7], f[2] - c.x * f[8], f[3] - c.y * f[6], f[4] - c.y * f[7], f[5] - c.y * f[8], f[6], f[7], f[8]];
  return { ...b, assetId, widthPx: c.w, heightPx: c.h, x: (b.x ?? 0) + c.x * mm, y: (b.y ?? 0) - c.y * mm,
    originalAssetId: b.originalAssetId ?? b.assetId, originalWidthPx: b.originalWidthPx ?? b.widthPx, originalHeightPx: b.originalHeightPx ?? b.heightPx,
    photoSteps: [...(b.photoSteps ?? []), CUT_STEP], fromOriginal: moved };
}
export const isCut = (b: Background | null | undefined): boolean => !!b?.originalAssetId && !!b.photoSteps?.length && b.photoSteps.every((t) => t === CUT_STEP);
/** ganzen Plan wieder zeigen: Maßstab und alles Gezeichnete bleiben an ihrem Platz */
export function wholeBackground(b: Background, mm: number): Background {
  const o = applyH(invert((b.fromOriginal ?? [1, 0, 0, 0, 1, 0, 0, 0, 1]) as Mat3), { x: 0, y: 0 });
  return { ...b, assetId: b.originalAssetId!, widthPx: b.originalWidthPx ?? b.widthPx, heightPx: b.originalHeightPx ?? b.heightPx, x: (b.x ?? 0) - o.x * mm, y: (b.y ?? 0) + o.y * mm,
    originalAssetId: undefined, originalWidthPx: undefined, originalHeightPx: undefined, photoSteps: undefined, fromOriginal: undefined };
}

export function areaFrame(all: Area, env: { viewport: () => Viewport; isTouch: () => boolean; changed: () => void }) {
  const w = all.x1 - all.x0, h = all.y1 - all.y0;
  let a: Area = { x0: all.x0 + w * 0.25, x1: all.x1 - w * 0.25, y0: all.y0 + h * 0.25, y1: all.y1 - h * 0.25 };
  /** gezogene Seiten: −1 = links/unten, 1 = rechts/oben, 0 = keine */
  let drag: { sx: number; sy: number; from: Point; start: Area; move: boolean; fresh: boolean } | null = null;
  const cl = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v)), minW = Math.min(MIN, w), minH = Math.min(MIN, h);
  return {
    get area() { return a; },
    onDown(p: Point): void {
      const t = (env.isTouch() ? 28 : 12) / env.viewport().scale;
      const inX = p.x > a.x0 - t && p.x < a.x1 + t, inY = p.y > a.y0 - t && p.y < a.y1 + t;
      const near = (v: number, lo: number, hi: number) => (Math.min(Math.abs(v - lo), Math.abs(v - hi)) > t ? 0 : Math.abs(v - lo) < Math.abs(v - hi) ? -1 : 1);
      const sx = inX && inY ? near(p.x, a.x0, a.x1) : 0, sy = inX && inY ? near(p.y, a.y0, a.y1) : 0;
      drag = { sx, sy, from: p, start: a, move: inX && inY && !sx && !sy, fresh: !(inX && inY) };
    },
    onMove(p: Point): void {
      if (!drag) return;
      const { start: s, from } = drag, dx = p.x - from.x, dy = p.y - from.y;
      if (drag.fresh) {
        // erst ab einem deutlichen Zug, damit ein Antippen den Rahmen nicht wegnimmt
        if (Math.hypot(dx, dy) * env.viewport().scale < 24) return;
        const q = { x: cl(p.x, all.x0, all.x1), y: cl(p.y, all.y0, all.y1) }, f = { x: cl(from.x, all.x0, all.x1), y: cl(from.y, all.y0, all.y1) };
        const side = (u: number, v: number, m: number, lo: number, hi: number): [number, number] => { const b = v >= u ? Math.max(v, u + m) : Math.min(v, u - m), c = Math.min(u, b), d = Math.max(u, b), k = Math.max(0, lo - c) - Math.max(0, d - hi); return [c + k, d + k]; };
        const [x0, x1] = side(f.x, q.x, minW, all.x0, all.x1), [y0, y1] = side(f.y, q.y, minH, all.y0, all.y1);
        a = { x0, x1, y0, y1 };
      } else if (drag.move) {
        const mx = cl(dx, all.x0 - s.x0, all.x1 - s.x1), my = cl(dy, all.y0 - s.y0, all.y1 - s.y1);
        a = { x0: s.x0 + mx, x1: s.x1 + mx, y0: s.y0 + my, y1: s.y1 + my };
      } else a = {
        x0: drag.sx < 0 ? cl(s.x0 + dx, all.x0, s.x1 - minW) : s.x0, x1: drag.sx > 0 ? cl(s.x1 + dx, s.x0 + minW, all.x1) : s.x1,
        y0: drag.sy < 0 ? cl(s.y0 + dy, all.y0, s.y1 - minH) : s.y0, y1: drag.sy > 0 ? cl(s.y1 + dy, s.y0 + minH, all.y1) : s.y1,
      };
      env.changed();
    },
    onUp(): void { drag = null; },
    overlay(host: SVGGElement): void {
      // Finger und Maus gehen an die Zeichenfläche: Die Griffe werden beim Ziehen laufend neu gezeichnet
      const g = svgEl("g", { "pointer-events": "none" });
      host.append(g);
      const vp = env.viewport(), P = vp.toScreen({ x: a.x0, y: a.y1 }), Q = vp.toScreen({ x: a.x1, y: a.y0 }), A = vp.toScreen({ x: all.x0, y: all.y1 }), B = vp.toScreen({ x: all.x1, y: all.y0 });
      g.append(svgEl("path", { d: `M${A.x} ${A.y}H${B.x}V${B.y}H${A.x}ZM${P.x} ${P.y}V${Q.y}H${Q.x}V${P.y}Z`, "fill-rule": "evenodd", fill: "rgba(18,22,30,0.62)" }),
        svgEl("rect", { x: P.x, y: P.y, width: Q.x - P.x, height: Q.y - P.y, fill: "none", stroke: "#f2a91c", "stroke-width": 2.5, class: "pl-area-frame" }));
      const r = env.isTouch() ? 11 : 7;
      for (const [x, y] of [[P.x, P.y], [Q.x, P.y], [Q.x, Q.y], [P.x, Q.y]]) g.append(svgEl("circle", { cx: x, cy: y, r, fill: "#f2a91c", stroke: "#fff", "stroke-width": 2, class: "pl-area-grip" }));
    },
  };
}
