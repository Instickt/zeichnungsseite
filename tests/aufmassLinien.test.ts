import { describe, expect, it } from "vitest";
import { cornerNear } from "../src/aufmass/corner";
import { squareShape, type Shape } from "../src/aufmass/shape";
import { v3 } from "../src/aufmass/geo";
import { rng, shoot, type Panel } from "./aufmassBild";

const R = Math.PI / 180, wrap = (d: number) => ((d % 360) + 540) % 360 - 180;
const door = (wall: number): Panel => ({ wall, x0: 900, x1: 1900, z0: 0, z1: 2050, tone: 140, frame: 70 });
describe("Raumecke aus drei Linien", () => {
  for (const up of [false, true]) it(`${up ? "oben an der Decke" : "unten am Boden"}, auch wenn man bis zu 4 Grad daneben zielt`, () => {
    const rnd = rng(9); let ok = 0; const off: number[] = [], bend: number[] = [];
    for (let k = 0; k < 40; k++) {
      const w = 3000 + 2500 * rnd(), d = 2600 + 2000 * rnd(), h = 2400 + 300 * rnd(), c = [[0, 0], [w, 0], [w, d], [0, d]][k % 4], me = { x: w * (0.35 + 0.3 * rnd()), y: d * (0.35 + 0.3 * rnd()), z: 1350 + 250 * rnd() }, fov = 60 + 10 * rnd();
      const az = Math.atan2(c[1] - me.y, c[0] - me.x) / R, el = Math.atan2((up ? h : 0) - me.z, Math.hypot(c[0] - me.x, c[1] - me.y)) / R, s = cornerNear(shoot({ w, d, h, wall: 200 }, [door(0)], { ...me, yaw: az + 6 * rnd() - 3, pitch: el + 6 * rnd() - 3, fov }, [135, 240], 10, rnd), up, fov);
      if (!s) continue; const e = Math.hypot(wrap(Math.atan2(s.dir.y, s.dir.x) / R - az), Math.asin(s.dir.z) / R - el); if (e < 2) { ok++; off.push(e); bend.push(Math.abs(s.angle - 90)); }
    }
    const mid = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1]; expect(ok).toBeGreaterThanOrEqual(36); expect(mid(off)).toBeLessThan(0.5); expect(mid(bend)).toBeLessThan(3);
  });
  it("Türen, Möbel und leere Wände sind keine Ecke", () => {
    const rnd = rng(4); let wrong = 0;
    for (let k = 0; k < 40; k++) { const T = k < 20 ? [] : [door(k % 4), { wall: k % 4, x0: 2200, x1: 3200, z0: 0, z1: 850, tone: 80, out: 500 }]; for (const up of [false, true]) if (cornerNear(shoot({ w: 4500, d: 3800, h: 2500, wall: 200 }, T, { x: 2250, y: 1900, z: 1450, yaw: 90 * (k % 4) - 90 + 16 * rnd() - 8, pitch: (up ? 25 : -35) + 8 * rnd(), fov: 66 }, [135, 240], 10, rnd), up)) wrong++; }
    expect(wrong).toBeLessThanOrEqual(6);
  });
  it("gleich helle Wände: zwei Linien reichen", () => {
    // Bild mit Boden und Wand in je einem Ton, keine senkrechte Kante
    const w = 135, h = 240, px = new Uint8Array(w * h), m = 120 / Math.tan(33 * R), e = -28 * R, c = Math.cos(e), s = Math.sin(e), f = v3(c, 0, s), r = v3(0, -1, 0), u = v3(-s, 0, c), z = 1500, D = 2821;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const a = (i - w / 2 + 0.5) / m, b = -(j - h / 2 + 0.5) / m, d = v3(f.x + r.x * a + u.x * b, f.y + r.y * a + u.y * b, f.z + r.z * a + u.z * b), t = d.z < 0 ? z / -d.z : 1e9, X = d.x * t, Y = d.y * t; px[j * w + i] = d.z < 0 && X + Math.abs(Y) < D ? 95 : 200; }
    const got = cornerNear({ w, h, px, o: v3(0, 0, z), f, r, u }, false); expect(got).not.toBeNull(); expect(got!.angle).toBeGreaterThan(84); expect(got!.angle).toBeLessThan(96);
    expect(Math.abs(Math.asin(got!.dir.z) / R + 28)).toBeLessThan(0.6);
  });
  it("die Antwort zum rechten Winkel gilt", () => {
    const pts = [v3(0, 0, 0), v3(4000, 700, 0), v3(4100, 3500, 0), v3(0, 3500, 0)], x = (right?: (boolean | null)[]): Shape => ({ id: "a", room: "r", pts, height: null, at: v3(2000, 2000, 0), right });
    expect(squareShape(x([true, true, true, true]))).not.toBeNull(); expect(squareShape(x([true, false, true, true]))).toBeNull();
  });
});
