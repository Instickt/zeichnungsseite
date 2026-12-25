/** Nachgestellter Raum als Kamerabild (reine Rechnung): für die Suche nach Türen und Fenstern */
import type { V3 } from "../src/aufmass/geo";
import type { View } from "../src/aufmass/openings";

export interface Panel { wall: number; x0: number; x1: number; z0: number; z1: number; /** Grauwert */ tone: number; /** steht so weit vor der Wand (mm) */ out?: number; frame?: number }
const RAD = Math.PI / 180;
export function rng(seed: number): () => number { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
/** Ein Bild: Räume sind Rechtecke 0…w × 0…d; Wand 0 = y 0 von links, dann rundum */
export function shoot(room: { w: number; d: number; h: number; wall: number }, panels: Panel[], cam: { x: number; y: number; z: number; yaw: number; pitch: number; fov: number }, size: [number, number], noise: number, rnd: () => number): View {
  const P = [[0, 0], [room.w, 0], [room.w, room.d], [0, room.d]], c = Math.cos(cam.pitch * RAD), s = Math.sin(cam.pitch * RAD), cy = Math.cos(cam.yaw * RAD), sy = Math.sin(cam.yaw * RAD);
  const f: V3 = { x: cy * c, y: sy * c, z: s }, r: V3 = { x: sy, y: -cy, z: 0 }, u: V3 = { x: -cy * s, y: -sy * s, z: c }, [W, H] = size, m = Math.max(W, H) / 2 / Math.tan((cam.fov * RAD) / 2), px = new Uint8Array(W * H);
  const gain = 0.8 + 0.4 * rnd();
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const a = (i + 0.5 - W / 2) / m, b = -(j + 0.5 - H / 2) / m, d = { x: f.x + r.x * a + u.x * b, y: f.y + r.y * a + u.y * b, z: f.z + r.z * a + u.z * b };
    let t = d.z < 0 ? -cam.z / d.z : d.z > 0 ? (room.h - cam.z) / d.z : Infinity, v = d.z < 0 ? 95 : 235;
    if (d.z < 0) { const x = cam.x + d.x * t; v = Math.floor(x / 180) % 2 ? 100 : 88; }
    for (let k = 0; k < 4; k++) {
      const A = P[k], B = P[(k + 1) % 4], L = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L, nx = -uy, ny = ux, q = d.x * nx + d.y * ny, away = (cam.x - A[0]) * nx + (cam.y - A[1]) * ny;
      const hit = (out: number) => { const T = -(away - out) / q; return { T, x: (cam.x + d.x * T - A[0]) * ux + (cam.y + d.y * T - A[1]) * uy, z: cam.z + d.z * T }; };
      if (q >= 0) continue;
      const w = hit(0); if (w.T > 0 && w.T <= t) {
        t = w.T; v = room.wall * (0.86 + 0.14 * Math.cos(k * 1.9 + 0.4)) * (1 - 0.1 * w.x / L); if (w.z < 60) v = 215;
        for (const p of panels) if (p.wall === k && !p.out && w.x > p.x0 && w.x < p.x1 && w.z > p.z0 && w.z < p.z1) { const e = p.frame ?? 0; v = e && (w.x < p.x0 + e || w.x > p.x1 - e || w.z > p.z1 - e || (p.z0 > 0 && w.z < p.z0 + e)) ? 225 : p.tone; }
      }
      for (const p of panels) if (p.wall === k && p.out) { const o = hit(p.out); if (o.T > 0 && o.T < t && o.x > p.x0 && o.x < p.x1 && o.z > p.z0 && o.z < p.z1) { t = o.T; v = p.tone; } }
    }
    px[j * W + i] = Math.max(0, Math.min(255, v * gain + (rnd() + rnd() - 1) * noise));
  }
  return { w: W, h: H, px, o: { x: cam.x, y: cam.y, z: cam.z }, f, r, u };
}
