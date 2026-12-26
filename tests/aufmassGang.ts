/** Nachgestellter Rundgang: Jemand dreht sich im Raum, das Handy misst mit den üblichen Fehlern. Für die Prüfung von `hold.ts` */
import { add, dot, turn, unit, v3, yawOf, type V3 } from "../src/aufmass/geo";
import { Hold, type Axes } from "../src/aufmass/hold";
import { rng, shoot, type Panel } from "./aufmassBild";

const R = Math.PI / 180;
export interface Fault { /** Drehsensor zeigt so viel zu viel (Anteil) */ gain: number; /** Neigung falsch (Grad) */ tilt: number; /** Bild kommt später (s) */ lag: number; fov: number; reach: number; /** so weit wandert der Körper (mm) */ sway: number; noise: number }
export const FAULT: Fault = { gain: 0.015, tilt: 0.6, lag: 0.09, fov: 68, reach: 220, sway: 60, noise: 8 };
export const ROOM = { w: 4200, d: 3600, h: 2500, wall: 205 };
export const FURNISHED: Panel[] = [
  { wall: 0, x0: 2700, x1: 3650, z0: 0, z1: 2050, tone: 150, frame: 70 }, { wall: 0, x0: 2520, x1: 2600, z0: 1050, z1: 1130, tone: 245, frame: 0 }, { wall: 0, x0: 700, x1: 1300, z0: 1300, z1: 1750, tone: 90, frame: 40 },
  { wall: 1, x0: 900, x1: 2300, z0: 900, z1: 2100, tone: 240, frame: 60 }, { wall: 1, x0: 2900, x1: 2980, z0: 300, z1: 380, tone: 160 }, { wall: 1, x0: 1000, x1: 2200, z0: 150, z1: 700, tone: 180, out: 100 },
  { wall: 2, x0: 500, x1: 2500, z0: 0, z1: 780, tone: 80, out: 850 }, { wall: 2, x0: 3000, x1: 3500, z0: 1200, z1: 1800, tone: 120, frame: 30 }, { wall: 3, x0: 300, x1: 1200, z0: 0, z1: 1900, tone: 125, out: 400 }, { wall: 3, x0: 2200, x1: 2280, z0: 1050, z1: 1130, tone: 150 },
];
/** nur Tür und Steckdose: fast leerer Raum */
export const EMPTY: Panel[] = [FURNISHED[0], FURNISHED[1], FURNISHED[4], FURNISHED[3]];
const axesOf = (yaw: number, pitch: number, roll = 0): Axes => { const c = Math.cos(pitch * R), s = Math.sin(pitch * R), cy = Math.cos(yaw * R), sy = Math.sin(yaw * R), r0 = v3(sy, -cy, 0), u0 = v3(-cy * s, -sy * s, c), a = Math.cos(roll * R), b = Math.sin(roll * R); return { f: v3(cy * c, sy * c, s), r: add(v3(r0.x * a, r0.y * a, r0.z * a), u0, b), u: add(v3(u0.x * a, u0.y * a, u0.z * a), r0, -b) }; };

/** Fährt die vier Ecken ab, danach noch einmal. Ergebnis: Wie weit liegen die gesetzten Ecken beim Wiederkommen neben den echten (Grad)? */
export function walk(panels: Panel[], fault: Fault, on: boolean, seed = 5, secs = 40, fps = 12, log?: (s: string) => void): { miss: number[]; /** so weit lagen die Ecken beim ersten Mal schief (Grad, gegen die erste) */ skew: number[]; hold: Hold; ms: number } {
  const rnd = rng(seed), C = [[0, 0], [ROOM.w, 0], [ROOM.w, ROOM.d], [0, ROOM.d]], me = { x: 1900, y: 1700 }, eye = 1450;
  // Blickrichtung über die Zeit: in jeder Ecke 2 s ruhig, dazwischen drehen
  const stops = [...C, ...C, C[0]].map(([x, y]) => ({ az: Math.atan2(y - me.y, x - me.x) / R, el: -Math.atan2(eye, Math.hypot(x - me.x, y - me.y)) / R })); for (let i = 1; i < stops.length; i++) while (stops[i].az < stops[i - 1].az) stops[i].az += 360;
  const leg = secs / (stops.length - 1), ease = (x: number) => x * x * (3 - 2 * x), sw = [rnd() * 6, rnd() * 6, rnd() * 6];
  const pose = (t: number) => { const i = Math.max(0, Math.min(stops.length - 2, Math.floor(t / leg))), k = ease(Math.max(0, Math.min(1, (t - i * leg - 1.2) / (leg - 1.6)))), a = stops[i], b = stops[i + 1], up = 14 * Math.sin(Math.PI * k), yaw = a.az + (b.az - a.az) * k + 0.4 * Math.sin(t * 5), pitch = a.el + (b.el - a.el) * k + up + 0.3 * Math.sin(t * 6.1 + 1);
    return { yaw, pitch, x: me.x + Math.cos(yaw * R) * fault.reach + fault.sway * Math.sin(t * 0.31 + sw[0]) - fault.sway * Math.sin(sw[0]), y: me.y + Math.sin(yaw * R) * fault.reach + fault.sway * Math.sin(t * 0.27 + sw[1]) - fault.sway * Math.sin(sw[1]), z: eye + fault.sway * 0.4 * Math.sin(t * 0.4 + sw[2]) }; };
  const sensor = (t: number): Axes => { const p = pose(t); return axesOf(stops[0].az + (p.yaw - stops[0].az) * (1 + fault.gain), p.pitch + fault.tilt * Math.sin(t * 0.2), 0.5 * Math.sin(t * 0.17)); };
  const h = new Hold({ eye, reach: 300, fov: 62 }), put: (V3 | null)[] = [null, null, null, null], miss: number[] = [], skew: number[] = []; let ms = 0;
  h.onRound = (by) => put.forEach((q, i) => { if (!q) return; const a = by(yawOf(add(q, h.p, -1))); put[i] = turn(q, a); skew[i] += a; });
  for (let n = 0; n <= secs * fps; n++) {
    const t = n / fps, p = pose(t - fault.lag), at = t - (on ? h.lag : 0.05), s = sensor(at), s2 = sensor(at + 0.02), s1 = sensor(at - 0.02);
    if (on) { const pic = shoot(ROOM, panels, { ...p, fov: fault.fov }, [135, 240], fault.noise, rnd), t0 = performance.now(), d = (a: V3, b: V3) => v3((b.x - a.x) / 0.04, (b.y - a.y) / 0.04, (b.z - a.z) / 0.04), c = (a: V3, b: V3) => v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x), w = [c(s.f, d(s1.f, s2.f)), c(s.r, d(s1.r, s2.r)), c(s.u, d(s1.u, s2.u))].reduce((a, b) => add(a, b, 0.5), v3(0, 0, 0)); h.see(pic, s, w, 1 / fps); ms += performance.now() - t0; if (log) { const T = h.axes(s); log(`${t.toFixed(1)} v${Math.hypot(w.x, w.y, w.z).toFixed(2)} yaw ${(((yawOf(T.f) - p.yaw) % 360 + 540) % 360 - 180).toFixed(2)} el ${(Math.asin(T.f.z) / R - p.pitch).toFixed(2)} gut ${h.good} fov ${h.fov.toFixed(1)} lag ${h.lag.toFixed(3)} gain ${h.gain.toFixed(3)} p ${[h.p.x, h.p.y, h.p.z].map(Math.round)} da ${h.count}`); } }
    // Ruhiger Moment kurz vor dem Weiterdrehen: Ecke in Bildmitte setzen oder nachsehen
    const i = Math.round(t / leg - 0.8 / leg), k = i % 4; if (Math.abs(t - i * leg - 0.8) > 0.5 / fps) continue;
    const T = h.axes(s), o = h.place(T.f), real = unit(v3(C[k][0] - p.x, C[k][1] - p.y, -p.z)), P = axesOf(p.yaw, p.pitch), z = dot(real, P.f), kf = Math.tan(fault.fov * R / 2) / Math.tan(h.fov * R / 2), d = unit(add(add(T.f, T.r, (dot(real, P.r) / z) / kf * 1), T.u, (dot(real, P.u) / z) / kf));
    if (!put[k]) { put[k] = add(o, d, o.z / -d.z); skew.push(((yawOf(d) - yawOf(real) + 540) % 360) - 180); } else { const q = unit(add(put[k]!, o, -1)); miss.push(Math.acos(Math.min(1, dot(q, d))) / R); }
  }
  return { miss, skew: skew.map((x) => x - skew[0]), hold: h, ms: ms / (secs * fps) };
}
