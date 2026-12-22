/** Kleine Raum-Rechnung für das Kamera-Aufmaß. Alles in Millimetern, z = Höhe. */
export interface V3 { x: number; y: number; z: number }
export const v3 = (x: number, y: number, z: number): V3 => ({ x, y, z });
export const UP = v3(0, 0, 1);
export const add = (a: V3, b: V3, k = 1): V3 => v3(a.x + b.x * k, a.y + b.y * k, a.z + b.z * k);
export const sub = (a: V3, b: V3): V3 => add(a, b, -1);
export const mul = (a: V3, k: number): V3 => v3(a.x * k, a.y * k, a.z * k);
export const dot = (a: V3, b: V3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: V3, b: V3): V3 => v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const len = (a: V3): number => Math.hypot(a.x, a.y, a.z);
export const dist = (a: V3, b: V3): number => len(sub(a, b));
export const unit = (a: V3): V3 => { const l = len(a); return l < 1e-9 ? v3(0, 0, 0) : mul(a, 1 / l); };
/** waagrechter Anteil, auf Länge 1 (null = zeigt senkrecht) */
export const flat = (a: V3): V3 | null => { const l = Math.hypot(a.x, a.y); return l < 1e-6 ? null : v3(a.x / l, a.y / l, 0); };
/** um die Senkrechte drehen, Grad, gegen den Uhrzeigersinn von oben gesehen */
export const turn = (a: V3, deg: number): V3 => { const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r); return v3(a.x * c - a.y * s, a.x * s + a.y * c, a.z); };
export const yawOf = (a: V3): number => (Math.atan2(a.y, a.x) * 180) / Math.PI;

/** Blickstrahl der Kamera (Mitte des Bildes) */
export interface Ray { o: V3; d: V3 }

/** Lage der Kamera-Welt (nach dem Start der Kamera beliebig) in der Welt des Aufmaßes */
export interface Frame { yaw: number; t: V3 }
export const FRAME0: Frame = { yaw: 0, t: v3(0, 0, 0) };
export const toWorld = (f: Frame, p: V3): V3 => add(turn(p, f.yaw), f.t);
export const dirToWorld = (f: Frame, d: V3): V3 => turn(d, f.yaw);
export const rayToWorld = (f: Frame, r: Ray): Ray => ({ o: toWorld(f, r.o), d: dirToWorld(f, r.d) });
/**
 * Neu ausrichten: Der Punkt `from` (samt Wandrichtung) liegt in Wirklichkeit bei `to`.
 * Ohne Richtungen wird nur verschoben.
 */
export function reanchor(f: Frame, from: V3, to: V3, nFrom?: V3 | null, nTo?: V3 | null): Frame {
  const a = nFrom && flat(nFrom), b = nTo && flat(nTo);
  const yaw = f.yaw + (a && b ? yawOf(b) - yawOf(a) : 0);
  // `from` ist in der alten Lage angegeben: zurück in die Kamera-Welt und mit neuer Drehung nach `to`
  const cam = turn(sub(from, f.t), -f.yaw);
  return { yaw, t: sub(to, turn(cam, yaw)) };
}
