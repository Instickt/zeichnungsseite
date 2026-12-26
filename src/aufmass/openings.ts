/**
 * Türen und Fenster im Kamerabild finden. Läuft ganz auf dem Gerät, die Bilder werden danach verworfen.
 * Der Raum steht schon fest. Jede Wand wird aus den Bildern gerade gerückt, als stünde man genau davor; dort ist eine Tür oder ein Fenster
 * ein Rechteck mit klaren Kanten in üblicher Größe. Ein Schrank oder ein großes Bild kann genauso aussehen: Gefundenes ist nur ein Vorschlag.
 */
import { add, cross, dist, dot, flat, mul, sub, unit, v3, type V3 } from "./geo";
import { edgesOf, type Shape } from "./shape";

/** Ein Bild beim Umdrehen: Graustufen, Standpunkt der Kamera und ihre Achsen (Welt des Aufmaßes) */
export interface View { w: number; h: number; px: ArrayLike<number>; o: V3; /** Blick, rechts, oben */ f: V3; r: V3; u: V3 }
export interface OpeningBox { /** Wand i des Raums */ wall: number; kind: "door" | "window"; /** entlang der Wand ab ihrer ersten Ecke, Höhe über dem Boden (mm) */ x0: number; x1: number; z0: number; z1: number }
export interface Found extends OpeningBox { /** 0…1, so klar sind die Kanten */ sure: number }

/** Rasterweite auf der Wand (mm) */
const CELL = 25;
const at = (v: View, x: number, y: number): number => {
  const i = Math.floor(x), j = Math.floor(y); if (i < 0 || j < 0 || i >= v.w - 1 || j >= v.h - 1) return -1;
  const s = x - i, t = y - j, k = j * v.w + i, P = v.px;
  return (P[k] * (1 - s) + P[k + 1] * s) * (1 - t) + (P[k + v.w] * (1 - s) + P[k + v.w + 1] * s) * t;
};
/** Helligkeit in einer Richtung bzw. an einer Stelle; -1 = nicht im Bild. `k` = Tangens des halben Blickwinkels der langen Seite */
function look(v: View, d: V3, k: number): number {
  const z = dot(d, v.f); if (z <= 0) return -1;
  const m = Math.max(v.w, v.h) / 2 / k;
  return at(v, v.w / 2 - 0.5 + (dot(d, v.r) / z) * m, v.h / 2 - 0.5 - (dot(d, v.u) / z) * m);
}
const RAD = Math.PI / 180;
export const DEFAULT_FOV = 66;
/**
 * Blickwinkel der langen Bildseite (Grad). Kein Browser verrät ihn, aber dieselbe Stelle der Wand sieht auf zwei Bildern nur mit dem
 * richtigen Wert gleich aus. `walls` = Ecken der Wände am Boden in der Welt der Bilder.
 */
export function findFov(views: View[], walls: [V3, V3][], height: number): number {
  const P: V3[] = [];
  for (const [a, b] of walls) { const u = flat(sub(b, a)); if (!u) continue; for (let x = 60; x < dist(a, b); x += 120) for (let z = -40; z < height; z += 120) P.push(z < 0 ? add(a, u, x) : v3(a.x + u.x * x, a.y + u.y * x, a.z + z)); }
  // je Bild: Lage aller Stellen auf der Bildebene; der Blickwinkel streckt sie nur noch
  const seen = views.map((v) => P.map((p) => { const d = sub(p, v.o), z = dot(d, v.f); // nur was bei jedem Blickwinkel im Bild ist: Sonst gewinnt der, bei dem schwierige Stellen herausfallen
    if (z < 1) return null; const q = [dot(d, v.r) / z, dot(d, v.u) / z], m = Math.max(v.w, v.h) / 2 / Math.tan(27 * RAD); return Math.abs(q[0]) * m < v.w / 2 - 2 && Math.abs(q[1]) * m < v.h / 2 - 2 ? q : null; }));
  const pairs: [number, number][] = [];
  views.forEach((a, i) => views.forEach((b, j) => { if (j <= i) return; const c = Math.acos(Math.min(1, dot(a.f, b.f))) / RAD; if (c > 12 && c < 36) pairs.push([i, j]); }));
  if (pairs.length < 3) return DEFAULT_FOV;
  const some = pairs.filter((_, i) => i % Math.ceil(pairs.length / 40) === 0), T: number[] = [];
  const pic = (i: number, n: number, m: number) => { const v = views[i], q = seen[i][n]; return q ? at(v, v.w / 2 - 0.5 + q[0] * m, v.h / 2 - 0.5 - q[1] * m) : -1; };
  for (let fov = 54; fov <= 82; fov++) {
    const k = Math.tan((fov * RAD) / 2); let sum = 0, all = 0;
    for (const [i, j] of some) {
      const m = Math.max(views[i].w, views[i].h) / 2 / k; let n = 0, a = 0, b = 0, aa = 0, bb = 0, ab = 0;
      for (let q = 0; q < P.length; q++) { if (!seen[i][q] || !seen[j][q]) continue; const x = pic(i, q, m), y = pic(j, q, m); if (x < 0 || y < 0) continue; n++; a += x; b += y; aa += x * x; bb += y * y; ab += x * y; }
      if (n < 25) continue;
      const va = aa - (a * a) / n, vb = bb - (b * b) / n, w = Math.sqrt(va * vb); if (w > 0) { sum += ab - (a * b) / n; all += w; }
    }
    T.push(all ? sum / all : -1);
  }
  const i = T.indexOf(Math.max(...T)); if (T[i] <= 0) return DEFAULT_FOV;
  // Scheitel der Parabel durch die drei besten Werte
  const l = T[i - 1], r = T[i + 1], bend = l + r - 2 * T[i]; return 54 + i + (l === undefined || r === undefined || bend >= 0 ? 0 : (0.5 * (l - r)) / bend);
}

/** Eine Wand von vorn: Helligkeit und Kanten je Rasterfeld. seen = Anteil, der auf Bildern zu sehen war */
export interface Front { nx: number; nz: number; lum: Float32Array; gx: Float32Array; gz: Float32Array; seen: number; /** von innen gesehen läuft die Wand von rechts nach links */ flip: boolean }
export function frontOf(a: V3, b: V3, height: number, views: View[], fov: number): Front {
  const u = flat(sub(b, a))!, nx = Math.max(1, Math.floor(dist(a, b) / CELL)), nz = Math.max(1, Math.floor(height / CELL)), k = Math.tan((fov * RAD) / 2);
  const F: Front = { nx, nz, lum: new Float32Array(nx * nz).fill(-1), gx: new Float32Array(nx * nz), gz: new Float32Array(nx * nz), seen: 0, flip: false };
  const n = v3(-u.y, u.x, 0), V = views.filter((v) => Math.abs(dot(sub(v.o, a), n)) > 100);
  if (V[0]) F.flip = dot(sub(a, V[0].o), n) < 0;
  let seen = 0;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const p = v3(a.x + u.x * (i + 0.5) * CELL, a.y + u.y * (i + 0.5) * CELL, a.z + (j + 0.5) * CELL);
    // Das Bild, in dem die Stelle am nächsten zur Mitte liegt: am schärfsten und am wenigsten verzerrt
    let v: View | null = null, near = 0.6; for (const x of V) { const d = sub(p, x.o), c = dot(d, x.f) / Math.hypot(d.x, d.y, d.z); if (c > near) { near = c; v = x; } }
    if (!v) continue;
    const s = (dx: number, dz: number) => look(v!, sub(v3(p.x + u.x * dx, p.y + u.y * dx, p.z + dz), v!.o), k);
    const c = s(0, 0), l = s(-CELL, 0), r = s(CELL, 0), o = s(0, CELL), q = s(0, -CELL); if (Math.min(c, l, r, o, q) < 0) continue;
    // Verhältnis statt Unterschied: gleiche Kante in heller und dunkler Ecke. Beide Werte aus demselben Bild, sonst sieht man Bildränder als Kante
    const g = (x: number, y: number) => Math.log((x + 12) / (y + 12)), at_ = i * nz + j;
    F.lum[at_] = c; F.gx[at_] = Math.abs(g(r, l)); F.gz[at_] = Math.abs(g(o, q)); seen++;
  }
  F.seen = seen / (nx * nz); return F;
}

/** Kantenfelder als Summen: Wie viel einer senkrechten oder waagrechten Linie ist wirklich eine Kante? */
class Lines {
  private up: Float32Array; private side: Float32Array; private upN: Float32Array; private sideN: Float32Array; private lit: Float64Array;
  constructor(private F: Front) {
    const { nx, nz } = F, limit = (g: Float32Array) => { const s = Array.from(g).filter((_, i) => F.lum[i] >= 0).sort((a, b) => a - b); return Math.max(0.05, (s[Math.floor(s.length * 0.6)] ?? 0) * 2.2); };
    const tx = limit(F.gx), tz = limit(F.gz);
    this.up = new Float32Array(nx * (nz + 1)); this.side = new Float32Array((nx + 1) * nz); this.upN = new Float32Array(nx * (nz + 1)); this.sideN = new Float32Array((nx + 1) * nz); this.lit = new Float64Array((nx + 1) * (nz + 1));
    const I = (i: number, j: number) => i * nz + j;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const e = Math.max(F.gx[I(i, j)], i ? F.gx[I(i - 1, j)] : 0, i < nx - 1 ? F.gx[I(i + 1, j)] : 0) > tx, f = Math.max(F.gz[I(i, j)], j ? F.gz[I(i, j - 1)] : 0, j < nz - 1 ? F.gz[I(i, j + 1)] : 0) > tz;
      this.up[i * (nz + 1) + j + 1] = this.up[i * (nz + 1) + j] + (e ? 1 : 0); this.side[(i + 1) * nz + j] = this.side[i * nz + j] + (f ? 1 : 0);
      const ok = F.lum[I(i, j)] >= 0 ? 1 : 0; this.upN[i * (nz + 1) + j + 1] = this.upN[i * (nz + 1) + j] + ok; this.sideN[(i + 1) * nz + j] = this.sideN[i * nz + j] + ok;
      const l = F.lum[I(i, j)], W = nz + 1; this.lit[(i + 1) * W + j + 1] = this.lit[i * W + j + 1] + this.lit[(i + 1) * W + j] - this.lit[i * W + j] + Math.max(0, l);
    }
  }
  /** Anteil an dem, was zu sehen war; ist weniger als die Hälfte zu sehen, zählt das Fehlende dagegen */
  private part(lit: number, seen: number, all: number): number { return all <= 0 ? 0 : lit / Math.max(seen, all / 2); }
  /** senkrechte Linie bei i zwischen j0 und j1 */
  v(i: number, j0: number, j1: number): number { const W = this.F.nz + 1; j0 = Math.max(0, j0); j1 = Math.min(this.F.nz, j1); return i < 0 || i >= this.F.nx || j1 <= j0 ? 0 : this.part(this.up[i * W + j1] - this.up[i * W + j0], this.upN[i * W + j1] - this.upN[i * W + j0], j1 - j0); }
  h(j: number, i0: number, i1: number): number { const n = this.F.nz; i0 = Math.max(0, i0); i1 = Math.min(this.F.nx, i1); return j < 0 || j >= n || i1 <= i0 ? 0 : this.part(this.side[i1 * n + j] - this.side[i0 * n + j], this.sideN[i1 * n + j] - this.sideN[i0 * n + j], i1 - i0); }
  light(i0: number, i1: number, j0: number, j1: number): number { const W = this.F.nz + 1, c = (v: number, m: number) => Math.max(0, Math.min(m, v)); i0 = c(i0, this.F.nx); i1 = c(i1, this.F.nx); j0 = c(j0, this.F.nz); j1 = c(j1, this.F.nz); const a = (i1 - i0) * (j1 - j0); return a > 0 ? (this.lit[i1 * W + j1] - this.lit[i0 * W + j1] - this.lit[i1 * W + j0] + this.lit[i0 * W + j0]) / a : -1; }
}
const cells = (mm: number) => Math.round(mm / CELL);
/** so klar müssen die Kanten sein, damit etwas vorgeschlagen wird */
const SURE = 0.62;
export function openingsIn(F: Front, wall = 0): Found[] {
  if (F.seen < 0.25) return [];
  const L = new Lines(F), all: Found[] = [], { nx, nz } = F;
  const push = (kind: Found["kind"], i0: number, i1: number, j0: number, j1: number, score: number) => all.push({ wall, kind, x0: (i0 + 0.5) * CELL, x1: (i1 + 0.5) * CELL, z0: kind === "door" ? 0 : (j0 + 0.5) * CELL, z1: (j1 + 0.5) * CELL, sure: Math.min(1, score) });
  const peak = (i: number, j0: number, j1: number) => { const v = L.v(i, j0, j1); return v >= 0.55 && v >= L.v(i - 1, j0, j1) && v >= L.v(i + 1, j0, j1); };
  const mix = (...q: number[]) => q.reduce((a, b) => a + b, 0) / q.length * 0.6 + Math.min(...q) * 0.4;
  // Türen: vom Boden bis etwa 2 m
  const low = cells(150), doorTop = [cells(1880), Math.min(nz - 1, cells(2300))];
  const D: number[] = []; for (let i = 1; i < nx - 1; i++) if (peak(i, low, cells(1800))) D.push(i);
  for (const a of D) for (const b of D) {
    if (b - a < cells(600) || b - a > cells(2000)) continue;
    let best = 0, top = 0; for (let j = doorTop[0]; j <= doorTop[1]; j++) {
      // Oben hört eine Tür auf: Laufen die Kanten bis zur Decke weiter, ist es ein Vorsprung
      const t = L.h(j, a + 1, b), over = (L.v(a, j + 4, j + cells(300)) + L.v(b, j + 4, j + cells(300))) / 2, s = mix(L.v(a, low, j), L.v(b, low, j), t) - 0.25 * over; if (s > best) { best = s; top = j; }
    }
    if (best >= SURE) push("door", a, b, 0, top, best - (b - a > cells(1350) ? 0.08 : 0));
  }
  // Fenster: Brüstung, Oberkante, beide Seiten
  const mid0 = cells(1150), mid1 = cells(1650), W: number[] = []; for (let i = 1; i < nx - 1; i++) if (peak(i, mid0, mid1)) W.push(i);
  for (const a of W) for (const b of W) {
    if (b - a < cells(450) || b - a > cells(3200)) continue;
    const row = (j0: number, j1: number) => { const r: { j: number; v: number }[] = []; for (let j = j0; j <= Math.min(nz - 1, j1); j++) { const v = L.h(j, a + 1, b); if (v > 0.6 && v >= L.h(j - 1, a + 1, b) && v >= L.h(j + 1, a + 1, b)) r.push({ j, v }); } return r; };
    for (const s of row(cells(300), cells(1400))) for (const t of row(cells(1600), Math.min(cells(2450), nz - cells(150)))) {
      if (t.j - s.j < cells(450)) continue;
      const over = (L.v(a, t.j + 4, t.j + cells(250)) + L.v(b, t.j + 4, t.j + cells(250)) + L.v(a, s.j - cells(250), s.j - 4) + L.v(b, s.j - cells(250), s.j - 4)) / 4;
      const ins = L.light(a + 2, b - 1, s.j + 2, t.j - 1), out = (L.light(a - 10, a - 2, s.j, t.j) + L.light(b + 2, b + 10, s.j, t.j)) / 2;
      // Glas ist deutlich heller (Tag) oder dunkler (Nacht) als die Wand; ein Bild an der Wand ist das oft nicht
      const glass = out > 0 && ins > 0 ? Math.min(1, Math.abs(Math.log((ins + 12) / (out + 12))) / 0.35) : 0;
      const l = L.v(a, s.j, t.j), r = L.v(b, s.j, t.j); if (Math.min(l, r) < 0.55) continue;
      const score = mix(s.v, t.v, l, r) - 0.25 * over - 0.15 * (1 - glass) + 0.02 * Math.min(1, (b - a) / 40);
      if (score >= SURE) push("window", a, b, s.j, t.j, score);
    }
  }
  // Rahmen und Laibung geben mehrere Rechtecke ineinander: das klarste bleibt
  const area = (o: Found) => (o.x1 - o.x0) * (o.z1 - o.z0), keep: Found[] = [];
  for (const o of all.sort((a, b) => b.sure - a.sure)) if (!keep.some((k) => { const w = Math.min(k.x1, o.x1) - Math.max(k.x0, o.x0), h = Math.min(k.z1, o.z1) - Math.max(k.z0, o.z0); return w > -50 && h > 0 && Math.max(0, w) * h >= 0.15 * Math.min(area(k), area(o)); })) keep.push(o);
  return keep.sort((a, b) => a.x0 - b.x0);
}

/** alle Wände eines Raums absuchen; `world` rechnet Raumpunkte in die Welt der Bilder um */
export function* searchRoom(s: Shape, views: View[], world: (p: V3) => V3): Generator<{ wall: number; front: Front; found: Found[]; fov: number }> {
  const E = edgesOf(s), fov = findFov(views, E.map((e): [V3, V3] => [world(e.a), world(e.b)]), s.height ?? 2500);
  for (let i = 0; i < E.length; i++) { const front = frontOf(world(E[i].a), world(E[i].b), s.height ?? 2500, views, fov); yield { wall: i, front, found: openingsIn(front, i), fov }; }
}
/** Neigungsfehler nachträglich berichtigen (Grad, + = zeigt in Wirklichkeit tiefer) */
export function retilt(v: View, tilt: number, eye: number, reach: number): View {
  const h = flat(v.f); if (!h) return { ...v, o: v3(0, 0, eye) };
  const s = unit(cross(h, v3(0, 0, 1))), c = Math.cos(tilt * RAD), q = Math.sin(tilt * RAD);
  // um die waagrechte Achse quer zum Blick nach unten drehen (Drehformel nach Rodrigues)
  const t = (a: V3) => { const x = cross(s, a); return add(add(mul(a, c), x, -q), s, dot(s, a) * (1 - c)); };
  return { ...v, f: t(v.f), r: t(v.r), u: t(v.u), o: v3(h.x * reach, h.y * reach, eye) };
}
/** Öffnungen bei geänderter Wandlänge an ihrer Stelle halten */
export function keepOpenings(s: Shape, change: () => void): void {
  const L = () => s.pts.map((p, i) => dist(p, s.pts[(i + 1) % s.pts.length])), was = L(); change();
  const now = L(); s.openings?.forEach((o) => { const k = now[o.wall] / was[o.wall]; if (Number.isFinite(k)) { o.x0 *= k; o.x1 *= k; } });
}
