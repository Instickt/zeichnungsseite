/**
 * Festhalten am Kamerabild: Das Programm sucht sich im Bild selbst Bezugspunkte (Ecken und Kanten von Türen, Bildern, Möbeln, Steckdosen …)
 * und findet sie in jedem weiteren Bild wieder. Daraus folgt, wohin das Handy wirklich zeigt, auch während man sich dreht. Mit berichtigt werden:
 * die Drehung in allen Richtungen, kleine Schritte und Armbewegungen, der Blickwinkel der Kamera und wie viel später das Bild kommt als der Sensor.
 * Der Sensor bleibt die Grundlage; wo es nichts zu sehen gibt, gilt er allein. Bilder bleiben im Arbeitsspeicher dieses Geräts.
 *
 * Rechnung: erweitertes Kalman-Filter mit 9 Unbekannten (Drehung 3, Ort 3, Blickwinkel, Zeitversatz, Fehler des Drehsensors je Drehung). Jeder Bezugspunkt hat dazu seine Entfernung.
 */
import type { View } from "./openings";
import { add, cross, dot, mul, unit, v3, type V3 } from "./geo";
import { curveOf, patchOf, peakOf, type Patch } from "./anchor";

/** so weit darf der Sensor nach einer Runde danebenliegen (Grad) */
const SEEK = 24;
/** so weit ist eine Wand vermutlich weg (mm) */
const FARWALL = 2800;
/** Der Körper steht: So weit weicht er üblicherweise vom gedachten Kreis ab, und so schnell wandert er (mm, mm je Wurzel Sekunde) */
const PULL = 70, DRIFT = 30;
/**
 * Wie weit das Bild dem Drehsensor widersprechen darf (Anteil der Drehung). Sehr wenig: Nahe Wände ziehen im Bild schneller vorbei, und solange
 * ihre Entfernung nur geschätzt ist, sieht das genauso aus wie ein falscher Drehsensor. Erst eine ganze Runde zeigt dessen Fehler wirklich
 */
const GAIN = 0.0015, TURN = 0.004, LEARN = 0.002;
/** So unsicher ist die vermutete Entfernung der Wände: gemeinsam für alle, je Drehung um 57 Grad dazu, und für den einzelnen Punkt (Anteil) */
const WIDE = 0.35, NEXT = 0.2, COMMON = 0.1;
const RAD = Math.PI / 180, N = 10, wrap = (d: number) => ((d % 360) + 540) % 360 - 180;
/** Lage laut Sensor: Blick, rechts, oben */
export interface Axes { f: V3; r: V3; u: V3 }
export interface Pic { w: number; h: number; px: ArrayLike<number> }
interface Mark {
  /** von hier aus zuerst gesehen, in dieser Richtung, 1/Entfernung (1/mm) mit Unsicherheit */
  o: V3; rho: number; vr: number;
  /** Lage und Stelle im Bild beim ersten Sehen (Bildpunkte neben der Mitte): Mit dem Blickwinkel ändert sich auch die Richtung */
  f: V3; r: V3; u: V3; x: number; y: number;
  patch: Float32Array;
  /** nur quer zur Kante genau: Richtung im Ausschnitt; null = in beide Richtungen */
  n: [number, number] | null;
  /** Unsicherheit der Richtung beim ersten Sehen (rad²) */
  va: number;
  /** Drehweg beim ersten Sehen (Grad) */
  way: number;
  tried: number; found: number; seen: number;
  /** Entfernung nur vermutet (Wand), nicht aus der Handyhöhe (Boden) */
  free: boolean;
}
/**
 * Drehweg vom Start bis zu einer Richtung (Grad), wenn man sich zwischen `least` und `most` bewegt hat. Kurz vor der Startrichtung: am Anfang
 * gesetzt, wenn man dort schon hingeschaut hat, sonst erst am Ende der Runde
 */
export function wayTo(deg: number, least: number, most: number): number { const d = ((deg % 360) + 360) % 360, up = d <= most + 8, down = d - 360 >= least - 8; return up && !(down && d > 180) ? d : d - 360; }
/** Rauschen der Kamera glätten (1-2-1 in beide Richtungen) */
function soft({ w, h, px }: Pic): Float32Array {
  const a = new Float32Array(w * h), b = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; a[i] = (px[x ? i - 1 : i] + 2 * px[i] + px[x < w - 1 ? i + 1 : i]) / 4; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; b[i] = (a[y ? i - w : i] + 2 * a[i] + a[y < h - 1 ? i + w : i]) / 4; }
  return b;
}
const spin = (w: V3, v: V3): V3 => { const a = Math.hypot(w.x, w.y, w.z); if (a < 1e-9) return v; const k = mul(w, 1 / a), c = Math.cos(a), s = Math.sin(a); return add(add(mul(v, c), cross(k, v), s), k, dot(k, v) * (1 - c)); };
/** Ausschnitt: halbe Breite beim Vergleichen und beim Merken (Bildpunkte) */
const HALF = 5, BIG = 9, SIDE = 2 * BIG + 1, CELL = 18;
/** so genau wird ein Punkt wiedergefunden (Bildpunkte) */
const PIX = 0.6;

export class Hold {
  /** Berichtigung der Drehung: Bilder der drei Achsen */
  private C: [V3, V3, V3] = [v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1)];
  /** Abweichung vom gedachten Kreis (mm) */
  p = v3(0, 0, 0);
  /** So viel näher sind die Wände als vermutet (Logarithmus). Gemeinsam für alle, sonst hält man nahe Wände für einen falschen Drehsensor */
  private wide = 0;
  /** Blickwinkel: ln(Brennweite / angenommene Brennweite) */
  zoom = 0;
  /** So viel später kommt das Bild (s) */
  lag: number;
  /** Anteil, den der Drehsensor je Drehung zu viel zeigt */
  gain = 0;
  private way = 0; private last: number | null = null; private closed = false; private closing: { sum: number; n: number; way: number } | null = null; private sum = 0; /** Stimmen je Blickrichtung: Um wie viel Grad liegt der Sensor daneben? */ private votes = new Map<number, Float32Array>(); private fresh = 0; private from = { yaw: 0, way: 0 }; private keys: (Patch & { way: number; v: View; fov: number })[] = [];
  /** Einmal ganz herum: Was unterwegs gesetzt ist, liegt anteilig daneben. `by` = so viel muss es gedreht werden (Grad), je nach Richtung */
  onRound: (by: (yaw: number) => number) => void = () => {};
  private most = 0; private least = 0;
  private P: number[][];
  private marks: Mark[] = [];
  private n = 0;
  /** so viele Bezugspunkte passten im letzten Bild */
  good = 0;
  constructor(private o: { eye: number; reach: number; fov: number; /** Blickwinkel ist schon bekannt */ sureFov?: boolean; lag?: number }) {
    this.lag = o.lag ?? 0.05;
    const s = [0.02, 0.02, 0.001, 60, 60, 20, o.sureFov ? 0.02 : 0.1, 0.04, GAIN, WIDE];
    this.P = s.map((x, i) => s.map((_, j) => (i === j ? x * x : 0)));
  }
  get fov(): number { return 2 * Math.atan(Math.tan(this.o.fov * RAD / 2) / Math.exp(this.zoom)) / RAD; }
  get count(): number { return this.marks.length; }
  /** So genau ist der Blickwinkel bekannt (Anteil) */
  get fovSure(): number { return Math.sqrt(this.P[6][6]); }
  /** Blickwinkel aus einer anderen Quelle */
  setFov(fov: number): void { this.zoom = Math.log(Math.tan(this.o.fov * RAD / 2) / Math.tan(fov * RAD / 2)); for (let i = 0; i < N; i++) this.P[6][i] = this.P[i][6] = 0; this.P[6][6] = 0.02 ** 2; }
  /** Handyhöhe und Neigung sind jetzt genauer bekannt: Die gemerkten Punkte wandern mit. `tilt` = so viel tiefer als bisher (Grad) */
  refit(eye: number, tilt: number): void {
    const k = eye / this.o.eye; this.o.eye = eye;
    for (const m of this.marks) { const l = Math.hypot(m.f.x, m.f.y); m.o = v3(m.o.x, m.o.y, m.o.z * k); m.rho /= k; m.vr /= k * k; if (tilt && l > 0.05) { const w = mul(v3(-m.f.y / l, m.f.x / l, 0), tilt * RAD); m.f = spin(w, m.f); m.r = spin(w, m.r); m.u = spin(w, m.u); } }
  }
  /** Von einer anderen Stelle aus sieht alles anders aus */
  forget(): void { this.marks = []; this.keys = []; this.votes.clear(); this.way = 0; this.last = null; this.closed = false; this.closing = null; this.p = v3(0, 0, 0); }
  /** Von außen gedreht (Grad um die Senkrechte) */
  turnBy(deg: number): void { const w = v3(0, 0, deg * RAD); this.C = this.C.map((c) => spin(w, c)) as [V3, V3, V3]; this.P[2][2] += (0.5 * RAD) ** 2; }
  /** Der Fehler ist nach und nach beim Drehen entstanden (Grad je Grad): auch die gemerkten Punkte anteilig drehen */
  private spread(rate: number): void {
    this.closed = true; this.closing = null;
    for (const k of this.marks) { const w = v3(0, 0, rate * (k.way - this.from.way) * RAD); if (w.z) { k.o = spin(w, k.o); k.f = spin(w, k.f); k.r = spin(w, k.r); k.u = spin(w, k.u); } }
  }
  private fix(v: V3): V3 { const [a, b, c] = this.C; return add(add(mul(a, v.x), b, v.y), c, v.z); }
  /** berichtigte Achsen */
  axes(s: Axes): Axes { return { f: this.fix(s.f), r: this.fix(s.r), u: this.fix(s.u) }; }
  /** Ort des Handys bei dieser (berichtigten) Blickrichtung */
  place(f: V3): V3 { const l = Math.hypot(f.x, f.y); return l > 0.05 ? v3((f.x / l) * this.o.reach + this.p.x, (f.y / l) * this.o.reach + this.p.y, this.o.eye + this.p.z) : v3(this.p.x, this.p.y, this.o.eye + this.p.z); }

  /** Ein neues Bild; `s` = Sensorlage beim Aufnehmen (Zeitversatz schon berücksichtigt), `w` = Drehgeschwindigkeit (rad/s, Welt) */
  see(pic: Pic, s: Axes, w: V3, dt: number): void {
    this.n++;
    // Der Drehsensor zeigt je Drehung etwas zu viel oder zu wenig
    const dz = w.z * dt; this.C = this.C.map((c) => spin(v3(0, 0, -this.gain * dz), c)) as [V3, V3, V3]; for (let i = 0; i < N; i++) this.P[2][i] -= dz * this.P[8][i]; for (let i = 0; i < N; i++) this.P[i][2] -= dz * this.P[i][8];
    const { w: W, h: H } = pic, cx = W / 2 - 0.5, cy = H / 2 - 0.5, m0 = Math.max(W, H) / 2 / Math.tan((this.o.fov * RAD) / 2), T = this.axes(s), speed = Math.hypot(w.x, w.y, w.z), turned = speed * dt, P = this.P;
    // Zwischen zwei Bildern: Der Drehsensor läuft beim Drehen weg, der Körper wandert etwas
    const jog = Math.min(0.5, dt), q = [0.004, 0.004, 0.0015].map((x) => x * x * jog); q[2] += (TURN * turned) ** 2 + 1e-9; q[0] += (0.01 * turned) ** 2; q[1] += (0.01 * turned) ** 2;
    for (let i = 0; i < 3; i++) P[i][i] += q[i]; for (let i = 3; i < 6; i++) P[i][i] += (i < 5 ? DRIFT : 15) ** 2 * jog; P[7][7] += 1e-6 * jog; P[9][9] = Math.min(WIDE * WIDE, P[9][9] + NEXT * NEXT * turned);
    // Ohne Halt zieht es langsam zurück zum gedachten Kreis; oben und unten kennt der Sensor
    const lean = cross(v3(0, 0, 1), this.fix(v3(0, 0, 1)));
    const at = (X: V3, D: number[] | null): [number, number] | null => {
      const e = D ? v3(D[0] + w.x * -D[7], D[1] + w.y * -D[7], D[2] + w.z * -D[7]) : null, f = e ? spin(e, T.f) : T.f, r = e ? spin(e, T.r) : T.r, u = e ? spin(e, T.u) : T.u, o = this.place(f), k = m0 * Math.exp(this.zoom + (D ? D[6] : 0));
      const v = v3(X.x - o.x - (D ? D[3] : 0), X.y - o.y - (D ? D[4] : 0), X.z - o.z - (D ? D[5] : 0)), z = dot(v, f); return z < 50 ? null : [cx + (dot(v, r) / z) * k, cy - (dot(v, u) / z) * k];
    };
    const dir = (k: Mark, x = k.x, y = k.y, dz = 0): V3 => { const m = m0 * Math.exp(this.zoom + dz); return unit(add(add(k.f, k.r, x / m), k.u, -y / m)); };
    const near = (k: Mark, rho = k.rho, dn = 0) => (k.free ? rho * Math.exp(this.wide + dn) : rho), pos = (k: Mark, rho = k.rho, dz = 0, dn = 0): V3 => add(k.o, dir(k, k.x, k.y, dz), 1 / near(k, rho, dn)), EPS = [1e-3, 1e-3, 1e-3, 10, 10, 10, 1e-2, speed > 0.05 ? 1e-2 : 0, 0, 1e-2];
    { const y = Math.atan2(T.f.y, T.f.x) / RAD; if (this.last !== null) this.way += wrap(y - this.last); this.last = y; if (!this.marks.length) { this.from = { yaw: y, way: this.way }; this.most = this.least = this.way; } if (!this.closed) { this.most = Math.max(this.most, this.way); this.least = Math.min(this.least, this.way); } }
    const L = soft(pic);
    const inside = (x: number, y: number, b: number) => x > b && y > b && x < W - 1 - b && y < H - 1 - b;

    /* ---------- Bekannte Punkte wiederfinden ---------- */
    type Hit = { k: Mark; J: number[][]; jr: [number, number]; dx: number; dy: number; n: [number, number] | null; s: number };
    const list: { k: Mark; x: number; y: number }[] = [];
    for (const k of this.marks) { if (dot(k.f, T.f) < 0.3) continue; const q = at(pos(k), null); if (q && inside(q[0], q[1], HALF + 2)) list.push({ k, x: q[0], y: q[1] }); }
    // Gut verteilt, die ältesten zuerst: Die halten alles an der ursprünglichen Stelle
    list.sort((a, b) => a.k.va - b.k.va || b.k.found - a.k.found); const busy = new Map<number, number>(), cell = (x: number, y: number) => Math.floor(y / 30) * 64 + Math.floor(x / 30), use = list.filter((l) => { const c = cell(l.x, l.y), n = busy.get(c) ?? 0; busy.set(c, n + 1); return n < 3; }).slice(0, 45);
    const hits: Hit[] = [], tpl = new Float32Array((2 * HALF + 1) ** 2);
    for (const { k, x, y } of use) {
      const J: number[][] = [[], []]; let bad = false;
      for (let i = 0; i < N; i++) { if (!EPS[i]) { J[0].push(0); J[1].push(0); continue; } const D = new Array(N).fill(0); D[i] = EPS[i]; const q = at(pos(k, k.rho, D[6], D[9]), D); if (!q) { bad = true; break; } J[0].push((q[0] - x) / EPS[i]); J[1].push((q[1] - y) / EPS[i]); }
      if (bad) continue; const er = k.rho * 0.01, qr = at(pos(k, k.rho + er), null); if (!qr) continue; const jr: [number, number] = [(qr[0] - x) / er, (qr[1] - y) / er];
      const PJ = J.map((j) => P.map((row) => row.reduce((a, v, i) => a + v * j[i], 0))), sxx = J[0].reduce((a, v, i) => a + v * PJ[0][i], 0) + jr[0] ** 2 * k.vr + k.va * m0 * m0, syy = J[1].reduce((a, v, i) => a + v * PJ[1][i], 0) + jr[1] ** 2 * k.vr + k.va * m0 * m0;
      const rx = Math.min(16, Math.ceil(2.6 * Math.sqrt(sxx) + 1.5)), ry = Math.min(16, Math.ceil(2.6 * Math.sqrt(syy) + 1.5));
      // So sieht der gemerkte Ausschnitt von hier aus aus
      const qa = at(add(k.o, dir(k, k.x + 6), 1 / near(k)), null), qb = at(add(k.o, dir(k, k.x, k.y + 6), 1 / near(k)), null); if (!qa || !qb) continue;
      const a = (qa[0] - x) / 6, c = (qa[1] - y) / 6, b = (qb[0] - x) / 6, d = (qb[1] - y) / 6, det = a * d - b * c; if (det < 0.4 || det > 2.5) continue;
      let mean = 0, i = 0, out = false; for (let v = -HALF; v <= HALF && !out; v++) for (let h = -HALF; h <= HALF; h++) { const sx = (d * h - b * v) / det + BIG, sy = (-c * h + a * v) / det + BIG, ix = Math.floor(sx), iy = Math.floor(sy); if (ix < 0 || iy < 0 || ix >= SIDE - 1 || iy >= SIDE - 1) { out = true; break; } const fx = sx - ix, fy = sy - iy, g = iy * SIDE + ix, G = k.patch; mean += tpl[i++] = (G[g] * (1 - fx) + G[g + 1] * fx) * (1 - fy) + (G[g + SIDE] * (1 - fx) + G[g + SIDE + 1] * fx) * fy; }
      if (out) continue; mean /= i; let tt = 0; for (let j = 0; j < i; j++) { tpl[j] -= mean; tt += tpl[j] ** 2; } if (tt < 200) continue;
      let nn: [number, number] | null = null; if (k.n) { const x1 = (d * k.n[0] - c * k.n[1]) / det, y1 = (-b * k.n[0] + a * k.n[1]) / det, l = Math.hypot(x1, y1); nn = [x1 / l, y1 / l]; }
      k.tried++; const X = Math.round(x), Y = Math.round(y);
      const score = (X1: number, Y1: number): number => { if (!inside(X1, Y1, HALF)) return -1; let s1 = 0, s2 = 0, st = 0, j = 0; for (let v = -HALF; v <= HALF; v++) { let g = (Y1 + v) * W + X1 - HALF; for (let h = -HALF; h <= HALF; h++) { const l = L[g++]; s1 += l; s2 += l * l; st += l * tpl[j++]; } } const vv = s2 - (s1 * s1) / j; return vv < 60 ? -1 : st / Math.sqrt(vv * tt); };
      let best = -1, bx = 0, by = 0; const R: { x: number; y: number; s: number }[] = [];
      if (nn) { const r = Math.max(rx, ry); for (let t = -r; t <= r; t++) { const X1 = Math.round(x + nn[0] * t), Y1 = Math.round(y + nn[1] * t), s1 = score(X1, Y1); R.push({ x: X1, y: Y1, s: s1 }); if (s1 > best) { best = s1; bx = X1; by = Y1; } } }
      else for (let v = -ry; v <= ry; v++) for (let h = -rx; h <= rx; h++) { const s1 = score(X + h, Y + v); if (s1 > 0.6) R.push({ x: X + h, y: Y + v, s: s1 }); if (s1 > best) { best = s1; bx = X + h; by = Y + v; } }
      if (best < 0.8 || R.some((z) => z.s > best - 0.06 && Math.hypot(z.x - bx, z.y - by) > 3)) continue;
      const peak = (l: number, r: number) => { const q = l - 2 * best + r; return l < 0 || r < 0 || q >= 0 ? 0 : Math.max(-0.5, Math.min(0.5, (l - r) / (2 * q))); };
      hits.push({ k, J, jr, dx: bx + peak(score(bx - 1, by), score(bx + 1, by)) - x, dy: by + peak(score(bx, by - 1), score(bx, by + 1)) - y, n: nn, s: best });
    }
    // Was sich anders bewegt als die Mehrheit (Menschen, Spiegelungen, Verwechslungen), zählt nicht
    let keep = hits; const two = hits.filter((h) => !h.n);
    if (hits.length > 4) { let top: Hit[] = []; const near = (a: Hit, dx: number, dy: number) => (a.n ? Math.abs((a.dx - dx) * a.n[0] + (a.dy - dy) * a.n[1]) : Math.hypot(a.dx - dx, a.dy - dy)) < 2.2 + Math.min(4, 1.5 * Math.hypot(...a.jr) * Math.sqrt(a.k.vr)); for (const c of two) { const g = hits.filter((h) => near(h, c.dx, c.dy)); if (g.length > top.length) top = g; } if (two.length) keep = top; }
    // Einmal herum: Was am Anfang gemerkt wurde, hat das letzte Wort. Vorher muss das ganze Bild sagen, wie weit der Sensor danebenliegt
    const far = (way: number) => Math.abs(this.way - way) > 200;
    if (!this.closed && !this.closing) {
      if (!list.some((l) => far(l.k.way)) && !this.votes.size) this.fresh = this.sum;
      keep = keep.filter((h) => !far(h.k.way));
      if (speed < 0.8 && (this.n % 2 === 0 || this.keys.some((k) => far(k.way)))) {
        const yaw = Math.atan2(T.f.y, T.f.x) / RAD, v = { ...pic, px: soft({ w: W, h: H, px: L }), o: this.place(T.f), ...T }, me = patchOf(v, yaw, this.fov), old = this.keys.filter((k) => far(k.way) && Math.abs(wrap(k.yaw - yaw)) < 2 * SEEK - 8), near = [...new Set([0, -6, 6, -12, 12, -18, 18].map((o) => old.reduce<(typeof old)[0] | null>((b, k) => { const d = Math.abs(wrap(k.yaw - yaw - o)); return d < 4 && (!b || d < Math.abs(wrap(b.yaw - yaw - o))) ? k : b; }, null)).filter((k) => !!k))];
        // Erst wenn auch die andere Seite im Bild ist, sonst passt zufällig eine einzelne Kante am Bildrand
        if (near.some((k) => Math.abs(wrap(k.yaw - yaw)) < 13)) {
          // Früh gemerkte Bilder kannten den Blickwinkel noch nicht genau: neu auslegen
          for (const k of near) if (Math.abs(k.fov - this.fov) > 0.5) { Object.assign(k, patchOf(k.v, k.yaw, this.fov)); k.fov = this.fov; }
          // Alle gemerkten Bilder der Gegend stimmen gemeinsam ab, jede Blickrichtung zählt einmal
          const C = near.map((k) => curveOf(k, me, SEEK)), len = C[0].r.length, vote = new Float32Array(len).fill(-1);
          // Beim Drehen wandert das Handy auf dem Kreis mit: Ein seitlich davon gemerktes Bild ist deshalb etwas verschoben
          const slide = (this.o.reach * Math.exp(this.wide)) / FARWALL, mid = (len - 1) / 2, step = SEEK / mid;
          for (let i = 0; i < len; i++) { let a = 0, n = 0; C.forEach((c, j) => { const deg = (i - mid) * step, l = Math.round((deg - slide * wrap(near[j].yaw - yaw - deg)) / step + mid); if (c.n[l]) { a += c.r[l] * c.n[l]; n += c.n[l]; } }); if (n) vote[i] = a / n; }
          // Kahle Wand: keine Stimme, sonst überstimmt sie später die Tür daneben
          if (vote.some((x) => x > -1)) this.votes.set(Math.round(yaw / 2), vote);
          const all = new Float32Array(len).fill(-1); for (let i = 0; i < len; i++) { let a = 0, n = 0; for (const v of this.votes.values()) if (v[i] > -1) { a += Math.max(0, v[i]); n++; } if (n >= this.votes.size / 2) all[i] = a / n; }
          const hit = peakOf(all, 0.14, 0.03);
          // Eine einzelne Säule oder Kante sieht der nächsten oft gleich: Ist es nicht ganz deutlich, müssen mindestens drei Blickrichtungen dasselbe sagen
          if (hit && (this.votes.size >= 3 || (hit.sure > 0.6 && hit.lead > 0.35)) && hit.lead * Math.sqrt(this.votes.size) > 0.24) {
            const from = near.reduce((b, k) => (Math.abs(wrap(k.yaw - yaw - hit.deg)) < Math.abs(wrap(b.yaw - yaw - hit.deg)) ? k : b));
            this.closing = { sum: this.fresh, n: 0, way: from.way }; const g = P[2][2] + (0.6 * RAD) ** 2, D = P.map((row) => (row[2] / g) * hit.deg * RAD); D[0] = D[1] = D[3] = D[4] = D[5] = D[7] = D[9] = 0; D[2] = hit.deg * RAD; this.apply(D); this.sum += hit.deg; this.last = wrap(yaw + hit.deg);
            for (let i = 0; i < N; i++) if (i !== 2) P[i][2] = P[2][i] = 0; P[2][2] = (0.6 * RAD) ** 2; this.votes.clear(); this.good = 0; return;
          }
        }
        if (!this.keys.some((k) => Math.abs(wrap(k.yaw - yaw)) < 4 && Math.abs(k.way - this.way) < 180)) this.keys.push({ ...me, way: this.way, v, fov: this.fov });
      }
    }
    this.good = keep.length;
    // Passt nur ein kleiner Teil, zeigt das Bild etwas anderes als den ruhenden Raum: dann gilt der Sensor allein
    if (keep.length >= 6 && keep.length > use.length * 0.45) {
      // Beim Schwenken auf dem Kreis verschiebt sich Nahes stärker als Fernes. Alle Entfernungen sind ähnlich falsch geschätzt: Das mittelt sich nicht heraus
      const D = new Array(N).fill(0) as number[], common = keep.length * 4;
      for (const h of keep) {
        const rows: [number, number][] = h.n ? [h.n] : [[1, 0], [0, 1]]; h.k.found++; h.k.seen = this.n;
        for (const [a, b] of rows) {
          const j = h.J[0].map((v, i) => a * v + b * h.J[1][i]), jr = a * h.jr[0] + b * h.jr[1], Pj = P.map((row) => row.reduce((s1, v, i) => s1 + v * j[i], 0));
          const S = j.reduce((s1, v, i) => s1 + v * Pj[i], 0) + jr * jr * h.k.vr + PIX * PIX + common * (COMMON * jr * h.k.rho) ** 2 + h.k.va * m0 * m0, res = a * h.dx + b * h.dy - j.reduce((s1, v, i) => s1 + v * D[i], 0), e = Math.abs(res) / Math.sqrt(S); if (e > 4) continue; const wgt = e > 1.5 ? 1.5 / e : 1;
          for (let i = 0; i < N; i++) D[i] += (Pj[i] / S) * res * wgt; for (let i = 0; i < N; i++) for (let l = 0; l < N; l++) P[i][l] -= (Pj[i] * Pj[l] * wgt) / S;
          h.k.rho = Math.max(1 / 15000, Math.min(1 / 300, h.k.rho + ((h.k.vr * jr) / S) * res * wgt)); h.k.vr = Math.max((h.k.rho * 0.03) ** 2, h.k.vr - ((h.k.vr * jr) ** 2 / S) * wgt);
        }
      }
      this.apply(D); this.sum += D[2] / RAD;
      if (this.closing && ++this.closing.n > 6) {
        const c = this.closing, miss = this.sum - c.sum, way = this.way - c.way, rate = miss / way, more = rate * (c.way - this.from.way); this.spread(rate); this.turnBy(more); this.last = wrap(this.last! + more); this.gain = Math.max(-0.08, Math.min(0.08, this.gain - rate * 0.7)); P[8][8] = LEARN ** 2;
        if (Math.abs(miss) > 0.15) { const { yaw, way: w0 } = this.from, least = this.least - w0, most = this.most - w0; this.onRound((y) => rate * wayTo(y - yaw, least, most)); }
      }
      // Genauer als die Punkte selbst kann die Richtung nicht werden
      const va = Math.min(...keep.map((h) => h.k.va)); P[2][2] = Math.max(P[2][2], va * 0.8 + 1e-7);
    }
    // Vorwissen: Lot vom Sensor, Ort nahe am Kreis
    const weak = Math.min(1, dt); this.known(0, lean.x, (1.2 * RAD) ** 2 / weak); this.known(1, lean.y, (1.2 * RAD) ** 2 / weak);
    this.known(3, this.p.x, PULL ** 2 / weak); this.known(4, this.p.y, PULL ** 2 / weak); this.known(5, this.p.z, 40 ** 2 / weak);

    this.marks = this.marks.filter((k) => k.tried < 8 || k.found / k.tried > 0.3);
    // Neue Punkte nur aus ruhigen Bildern, sonst sind sie verwischt
    if (speed < 0.6 || (speed < 1.6 && list.length < 14)) this.gather(L, W, H, this.axes(s), m0 * Math.exp(this.zoom), list.map((l) => { const q = at(pos(l.k), null); return q ?? [l.x, l.y]; }));
  }
  private known(i: number, value: number, R: number): void {
    const P = this.P, S = P[i][i] + R, g = P.map((r) => r[i]); this.apply(g.map((x) => (-x * value) / S)); for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) P[a][b] -= (g[a] * g[b]) / S;
  }
  private apply(D: number[]): void {
    const w = v3(D[0], D[1], D[2]); this.C = this.C.map((c) => spin(w, c)) as [V3, V3, V3]; const x = unit(this.C[0]), z = unit(cross(x, this.C[1])); this.C = [x, cross(z, x), z];
    this.p = v3(this.p.x + D[3], this.p.y + D[4], this.p.z + D[5]); this.zoom = Math.max(-0.3, Math.min(0.3, this.zoom + D[6])); this.lag = Math.max(-0.05, Math.min(0.25, this.lag + D[7])); this.gain = Math.max(-0.08, Math.min(0.08, this.gain + D[8])); this.wide = Math.max(-1.2, Math.min(1.2, this.wide + D[9]));
  }
  /** Neue Bezugspunkte dort, wo noch keine sind */
  private gather(L: Float32Array, W: number, H: number, T: Axes, m: number, have: number[][]): void {
    if (this.marks.length > 700) this.marks.splice(300, 40);
    const cx = W / 2 - 0.5, cy = H / 2 - 0.5, o = this.place(T.f), gx = new Float32Array(W * H), gy = new Float32Array(W * H), B = BIG + 1;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; gx[i] = (L[i + 1] - L[i - 1]) / 2; gy[i] = (L[i + W] - L[i - W]) / 2; }
    const spots: { x: number; y: number; lo: number; ex: number; ey: number; hi: number; edge: [number, number] }[] = [];
    for (let Y = B; Y < H - B; Y += CELL) for (let X = B; X < W - B; X += CELL) {
      let lo = 0, x0 = X, y0 = Y, hi = 0, ex = X, ey = Y, edge: [number, number] = [1, 0];
      for (let y = Y; y < Math.min(Y + CELL, H - B); y += 2) for (let x = X; x < Math.min(X + CELL, W - B); x += 2) {
        let a = 0, b = 0, c = 0; for (let v = -3; v <= 3; v++) for (let h = -3; h <= 3; h++) { const i = (y + v) * W + x + h; a += gx[i] * gx[i]; b += gx[i] * gy[i]; c += gy[i] * gy[i]; }
        const t = (a + c) / 2, r = Math.hypot((a - c) / 2, b); if (t - r > lo) { lo = t - r; x0 = x; y0 = y; } if (t + r > hi) { hi = t + r; ex = x; ey = y; const A = 0.5 * Math.atan2(2 * b, a - c); edge = [Math.cos(A), Math.sin(A)]; }
      }
      spots.push({ x: x0, y: y0, lo, ex, ey, hi, edge });
    }
    // Glatte Flächen zeigen, wie stark die Kamera rauscht
    const noise = spots.map((q) => q.lo).sort((a, b) => a - b)[spots.length >> 2], min = Math.max(90, noise * 3.5);
    for (const q of spots) {
      const corner = q.lo > min; if (!corner && q.hi < min * 5) continue; const x = corner ? q.x : q.ex, y = corner ? q.y : q.ey; if (have.some((z) => Math.hypot(z[0] - x, z[1] - y) < CELL * 0.8)) continue;
      const patch = new Float32Array(SIDE * SIDE); for (let v = 0; v < SIDE; v++) for (let h = 0; h < SIDE; h++) patch[v * SIDE + h] = L[(y - BIG + v) * W + x - BIG + h];
      const d = unit(add(add(T.f, T.r, (x - W / 2 + 0.5) / m), T.u, -(y - H / 2 + 0.5) / m)), down = d.z < -0.1 ? o.z / -d.z : Infinity, far = Math.min(down, FARWALL / Math.max(0.3, Math.hypot(d.x, d.y))), floor = down <= far;
      this.marks.push({ o, f: T.f, x: x - cx, y: y - cy, rho: 1 / far, vr: ((floor ? 0.3 : 0.5) / far) ** 2, r: T.r, u: T.u, patch, n: corner ? null : q.edge, va: this.P[2][2], way: this.way, tried: 0, found: 0, seen: this.n, free: !floor });
    }
  }
}
