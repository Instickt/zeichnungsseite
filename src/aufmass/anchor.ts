/**
 * Am Kamerabild ausrichten: Der Drehsensor kennt oben und unten genau, aber keine feste Himmelsrichtung. Beim Umdrehen läuft er
 * langsam weg, und alles Gezeichnete verschiebt sich. Wer an einer Stelle stehen bleibt, sieht in derselben Richtung aber immer
 * dasselbe Bild. Deshalb merkt sich das Programm beim Drehen kleine Ausschnitte und vergleicht: Um wie viel Grad liegt das Bild daneben?
 * Bilder bleiben im Arbeitsspeicher dieses Geräts. Glatte Wände ohne Muster geben nichts her, dann gilt solange der Sensor.
 */
import { dot, v3 } from "./geo";
import { DEFAULT_FOV, type View } from "./openings";

const RAD = Math.PI / 180, wrap = (d: number) => ((d % 360) + 540) % 360 - 180;
/** Ausschnitt in Himmelsrichtung × Höhe: Schrittweite, halbe Breite, Höhen von … bis (Grad) */
const STEP = 0.5, HALF = 19, LOW = -54, HIGH = 44, ROW = 2, COLS = (2 * HALF) / STEP + 1, ROWS = (HIGH - LOW) / ROW + 1;
/** so weit darf der Sensor auf einmal danebenliegen (Grad) */
const FAR = 14;
export interface Patch { yaw: number; g: Float32Array; ok: Uint8Array }

/** Waagrechte Helligkeitsänderung rund um die Blickrichtung; `yaw` = Richtung, in die laut Rechnung geschaut wird */
export function patchOf(v: View, yaw: number, fov = DEFAULT_FOV): Patch {
  const m = Math.max(v.w, v.h) / 2 / Math.tan((fov * RAD) / 2), g = new Float32Array(COLS * ROWS), ok = new Uint8Array(COLS * ROWS), az = Math.atan2(v.f.y, v.f.x), lum = new Float32Array(COLS + 2);
  for (let j = 0; j < ROWS; j++) {
    const e = (LOW + j * ROW) * RAD, ce = Math.cos(e), se = Math.sin(e);
    for (let i = -1; i <= COLS; i++) {
      const a = az + (-HALF + i * STEP) * RAD, d = v3(Math.cos(a) * ce, Math.sin(a) * ce, se), z = dot(d, v.f); let L = -1;
      if (z > 0.4) { const x = v.w / 2 - 0.5 + (dot(d, v.r) / z) * m, y = v.h / 2 - 0.5 - (dot(d, v.u) / z) * m, p = Math.floor(x), q = Math.floor(y); if (p >= 0 && q >= 0 && p < v.w - 1 && q < v.h - 1) { const s = x - p, t = y - q, k = q * v.w + p, P = v.px; L = Math.log((P[k] * (1 - s) + P[k + 1] * s) * (1 - t) + (P[k + v.w] * (1 - s) + P[k + v.w + 1] * s) * t + 16); } }
      lum[i + 1] = L;
    }
    for (let i = 0; i < COLS; i++) if (lum[i] >= 0 && lum[i + 2] >= 0) { g[j * COLS + i] = Math.max(-0.25, Math.min(0.25, lum[i + 2] - lum[i])); ok[j * COLS + i] = 1; }
  }
  return { yaw, g, ok };
}
/** Wie gut passt `b` auf `a`, wenn man es um −reach … +reach Grad dreht? −1 = zu wenig zu erkennen. `n` = so viele Stellen verglichen */
export function curveOf(a: Patch, b: Patch, reach = FAR): { r: Float32Array; n: Float32Array } {
  const mid = Math.round(wrap(b.yaw - a.yaw) / STEP), N = reach / STEP, r = new Float32Array(2 * N + 1).fill(-1), m = new Float32Array(2 * N + 1);
  for (let n = -N; n <= N; n++) {
    // Spalte i in b liegt in a bei i + s
    const s = mid + n, i0 = Math.max(0, -s), i1 = Math.min(COLS, COLS - s); if (i1 - i0 < COLS * 0.4) continue;
    let ab = 0, aa = 0, bb = 0, c = 0;
    for (let j = 0; j < ROWS; j++) for (let i = i0; i < i1; i++) { const p = j * COLS + i + s, q = j * COLS + i; if (!a.ok[p] || !b.ok[q]) continue; const x = a.g[p], y = b.g[q]; ab += x * y; aa += x * x; bb += y * y; c++; }
    if (c < 500 || Math.min(aa, bb) / c < 1.2e-4) continue; r[n + N] = ab / Math.sqrt(aa * bb); m[n + N] = c;
  }
  return { r, n: m };
}
/** Höchste Stelle einer Kurve, wenn sie eindeutig ist: `lead` = so viel besser als jede andere Stelle */
export function peakOf(R: Float32Array, min: number, lead: number): { deg: number; sure: number; lead: number } | null {
  const N = (R.length - 1) / 2; let k = 0; R.forEach((x, i) => { if (x > R[k]) k = i; }); if (R[k] < min || k === 0 || k === 2 * N) return null;
  let other = -1; R.forEach((x, i) => { if (Math.abs(i - k) * STEP > 2) other = Math.max(other, x); }); if (R[k] - other < lead) return null;
  const l = R[k - 1], r = R[k + 1], d = l - 2 * R[k] + r, f = d < 0 && l > -1 && r > -1 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * d))) : 0;
  return { deg: (k + f - N) * STEP, sure: R[k], lead: R[k] - other };
}
/** Um wie viel Grad muss die Richtung von `b` gedreht werden, damit es auf `a` liegt? null = zu wenig zu erkennen oder nicht eindeutig */
export const shiftOf = (a: Patch, b: Patch, min = 0.5, lead = 0.18) => peakOf(curveOf(a, b).r, min, lead);

/** Rundum gemerkte Ausschnitte. `off` wird zur Richtung des Sensors dazugezählt */
export class Anchor {
  off = 0;
  constructor(private fov = DEFAULT_FOV) {}
  /** gerade am Berichtigen: gleich noch ein Bild */
  get busy(): boolean { return !!this.hope; }
  private map: (Patch & { /** Drehweg, bei dem er entstanden ist (Grad) */ way: number })[] = [];
  private way = 0; private last: number | null = null; private closed = false;
  private hope: { deg: number; n: number } | null = null;
  /** Einmal ganz herum: So viel fehlte am Schluss, `start` = Richtung, in der sie anfing, `sign` = Drehsinn. Was unterwegs gesetzt ist, liegt anteilig daneben */
  onRound: (start: number, miss: number, sign: number) => void = () => {};
  reset(): void { this.map = []; this.way = 0; this.last = null; this.closed = false; this.hope = null; }
  /** `yaw` = Richtung mit der bisherigen Berichtigung. Gibt zurück, um wie viel Grad gerade berichtigt wurde */
  see(v: View, yaw: number): number {
    if (Math.hypot(v.f.x, v.f.y) < 0.6) return 0;
    if (this.last !== null) this.way += wrap(yaw - this.last); this.last = yaw;
    // Der Arm schwenkt das Handy im Kreis: Nur Bilder aus fast derselben Richtung sind wirklich gleich. Deshalb nach dem ersten Treffer das nächstliegende nehmen
    const p = patchOf(v, yaw, this.fov), nearest = (at: number, far: number) => { let q: (Patch & { way: number }) | null = null, m = far; for (const x of this.map) { const d = Math.abs(wrap(x.yaw - at)); if (d < m && Math.abs(x.way - this.way) > 20) { m = d; q = x; } } return q; };
    let old: ReturnType<typeof nearest> = null, hit: ReturnType<typeof shiftOf> = null;
    // Das nächstliegende kann schon zu weit daneben liegen, um es zu erkennen: dann die anderen in der Nähe
    for (const x of this.map.filter((x) => Math.abs(wrap(x.yaw - yaw)) < 12 && Math.abs(x.way - this.way) > 20).sort((a, b) => Math.abs(wrap(a.yaw - yaw)) - Math.abs(wrap(b.yaw - yaw))).slice(0, 6)) { hit = shiftOf(x, p); if (hit) { old = x; break; } }
    for (let n = 0; hit && n < 3; n++) { const q = nearest(yaw + hit.deg, 6); if (!q || q === old) break; const h = shiftOf(q, p); if (!h) break; old = q; hit = h; }
    let fix = 0;
    if (hit) {
      const round = !this.closed && Math.abs(this.way - old!.way) > 200;
      if (Math.abs(hit.deg) < 0.12) this.hope = null;
      else if (this.hope && Math.abs(this.hope.deg - hit.deg) < 0.8) {
        // Erst wenn mehrere Bilder dasselbe sagen
        this.hope = { deg: hit.deg, n: this.hope.n + 1 };
        if (this.hope.n >= 2) {
          if (round) this.round(hit.deg, old!);
          fix = round || Math.abs(hit.deg) < 1.5 ? hit.deg : hit.deg * 0.6; this.off = wrap(this.off + fix); this.last = wrap(this.last! + fix); this.way += fix; this.hope = null;
        }
      } else this.hope = { deg: hit.deg, n: 1 };
    }
    if (!fix && !this.hope && !this.map.some((x) => Math.abs(wrap(x.yaw - yaw)) < 3.5)) { this.map.push({ ...p, way: this.way }); if (this.map.length > 140) this.map.shift(); }
    return fix;
  }
  /** Der Fehler ist auf der ganzen Runde entstanden: anteilig verteilen, auch auf die gemerkten Bilder */
  private round(miss: number, old: { yaw: number; way: number }): void {
    this.closed = true; const w = old.way, all = this.way - w, start = old.yaw; for (const x of this.map) x.yaw = wrap(x.yaw + miss * Math.max(0, Math.min(1, (x.way - w) / all))); this.onRound(start, miss, Math.sign(all));
  }
}
/** Wie weit ist eine Richtung auf der Runde (0…1)? */
export const share = (yaw: number, start: number, sign: number): number => { const d = (((yaw - start) * sign) % 360 + 360) % 360; return d > 352 ? 0 : d / 360; };
