import { describe, expect, it } from "vitest";
import { axes, cornerOf, edgeOf, guess, lengthSeen, onWall, project, roomOf, solve, tiltOf, type Mark, type Photo, type Pose, type WallSize } from "../src/aufmass/wandfoto";
import { v3, dist, dot, cross } from "../src/aufmass/geo";
import { rng } from "./aufmassBild";
import * as THREE from "three";

const S: WallSize = { len: 5550, height: 2500 }, W = 1600, H = 1200, f = 1150;
const pose = (yaw: number, pitch: number, roll: number, x: number, y: number, z: number): Pose => ({ yaw, pitch, roll, at: v3(x, y, z), f });
/** Punkte so gezeigt, wie ein Finger sie trifft: ein paar Bildpunkte daneben */
const seen = (p: Pose, ids: number[], off = 0, rnd = () => 0.5): Mark[] => ids.map((corner) => { const q = project(p, { w: W, h: H }, cornerOf(S, corner))!; return { corner, at: { x: q.x + (rnd() - 0.5) * 2 * off, y: q.y + (rnd() - 0.5) * 2 * off } }; });
const miss = (p: Pose, r: Pose, x: number, z: number) => { const w = onWall(r, { w: W, h: H }, project(p, { w: W, h: H }, v3(x, 0, z))!)!; return Math.hypot(w.x - x, w.z - z); };

describe("Wand für Wand: Foto auf die gemessene Wand legen", () => {
  it("Achsen stehen senkrecht aufeinander, rechts ist rechts und oben ist oben", () => {
    const A = axes({ yaw: 0, pitch: 0, roll: 0 }); expect(A.f.y).toBeCloseTo(1); expect(A.r.x).toBeCloseTo(1); expect(A.u.z).toBeCloseTo(1);
    const B = axes({ yaw: 25, pitch: -10, roll: 7 }); expect(dot(B.f, B.r)).toBeCloseTo(0); expect(dot(B.r, B.u)).toBeCloseTo(0); expect(dot(cross(B.r, B.f), B.u)).toBeCloseTo(1);
  });
  it("zwei Ecken oben genügen, wenn der Sensor die Neigung kennt", () => {
    const p = pose(12, 4, 1, 3100, -4300, 1500), ph: Photo = { w: W, h: H, tilt: { pitch: 4, roll: 1 } }, r = solve(ph, S, seen(p, [2, 3]));
    expect(r.sure).toBe(true); expect(miss(p, r.pose, 1500, 1200)).toBeLessThan(120); expect(miss(p, r.pose, 4300, 2000)).toBeLessThan(60);
  });
  it("vier Ecken: ohne Sensor auf wenige Zentimeter, auch schräg und mit ungenauem Finger", () => {
    const rnd = rng(3), all: number[] = [];
    for (let i = 0; i < 25; i++) {
      const p = pose(-25 + 50 * rnd(), -8 + 12 * rnd(), -4 + 8 * rnd(), 1800 + 2000 * rnd(), -(4200 + 900 * rnd()), 1300 + 400 * rnd()), ph: Photo = { w: W, h: H, tilt: null }, m = seen(p, [0, 1, 2, 3], 5, rnd), r = solve(ph, S, m);
      for (const [x, z] of [[1000, 1000], [2800, 1250], [4500, 2100]]) all.push(miss(p, r.pose, x, z));
    }
    all.sort((a, b) => a - b); expect(all[Math.floor(all.length / 2)]).toBeLessThan(15); expect(all.at(-1)!).toBeLessThan(60);
  });
  it("Kante statt verdeckter Ecke: Decke und linke Raumkante", () => {
    const p = pose(-15, 3, 0, 3300, -4400, 1500), ph: Photo = { w: W, h: H, tilt: { pitch: 3, roll: 0 } };
    const on = (k: number, t: number): Mark => { const [a, b] = edgeOf(S, k), q = project(p, ph, v3(a.x + (b.x - a.x) * t, 0, a.z + (b.z - a.z) * t))!; return { edge: k, at: q }; };
    const r = solve(ph, S, [...seen(p, [3]), on(2, 0.4), on(3, 0.4), on(0, 0.5)]); expect(r.sure).toBe(true); expect(miss(p, r.pose, 2000, 1200)).toBeLessThan(80);
  });
  it("zu wenig gezeigt: sagt es", () => {
    const ph: Photo = { w: W, h: H, tilt: null }, p = pose(0, 0, 0, 2700, -4500, 1500); expect(solve(ph, S, seen(p, [2, 3])).sure).toBe(false); expect(solve(ph, S, []).pose.at.y).toBeCloseTo(guess(ph, S).at.y, 0);
  });
  it("Gegenprobe merkt, wenn die falsche Wandlänge eingetippt ist", () => {
    const p = pose(8, 2, 0, 2700, -4600, 1500), ph: Photo = { w: W, h: H, tilt: { pitch: 2, roll: 0 } }, m = seen(p, [0, 1, 2, 3]), wrong = { ...S, len: 5060 }, r = solve(ph, wrong, m);
    expect(Math.abs(lengthSeen(ph, wrong, m, r.pose)! - 5550)).toBeLessThan(120); expect(lengthSeen(ph, S, m.slice(1), r.pose)).toBeNull();
  });
  it("Neigung aus dem Bewegungssensor: hoch und quer gehalten", () => {
    // aufrecht vor der Wand
    let t = tiltOf(90, 0, 0); expect(t.pitch).toBeCloseTo(0); expect(t.roll).toBeCloseTo(0);
    // Kamera schaut nach unten, wenn das Handy flach liegt, und nach oben, wenn man es zurückkippt
    expect(tiltOf(60, 0, 0).pitch).toBeCloseTo(-30); expect(tiltOf(110, 0, 0).pitch).toBeCloseTo(20);
    // quer nach links gedreht (Anzeige 90 Grad)
    t = tiltOf(0, -90, 90); expect(t.pitch).toBeCloseTo(0); expect(Math.abs(t.roll)).toBeLessThan(1e-6);
    t = tiltOf(0, 90, 270); expect(t.pitch).toBeCloseTo(0); expect(Math.abs(t.roll)).toBeLessThan(1e-6);
  });
  it("Neigung aus dem Bewegungssensor passt zur Kamera-Steuerung beim Drehen", () => {
    const rnd = rng(9), k = Math.PI / 180, z = new THREE.Vector3(0, 0, 1);
    for (let i = 0; i < 60; i++) {
      const turn = [0, 90, 270][i % 3], base = turn === 0 ? [85, 0] : turn === 90 ? [0, -85] : [0, 85], b = base[0] + 30 * (rnd() - 0.5), g = base[1] + 9 * (rnd() - 0.5);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(b * k, 77 * k, -g * k, "YXZ")).multiply(new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2)).multiply(new THREE.Quaternion().setFromAxisAngle(z, -turn * k));
      const f = new THREE.Vector3(0, 0, -1).applyQuaternion(q), r = new THREE.Vector3(1, 0, 0).applyQuaternion(q), u = new THREE.Vector3(0, 1, 0).applyQuaternion(q), t = tiltOf(b, g, turn);
      expect(t.pitch).toBeCloseTo(Math.asin(f.y) / k, 4); expect(t.roll).toBeCloseTo(Math.atan2(-r.y, u.y) / k, 4);
    }
  });
  it("Raum aus getippten Maßen, rechtwinklig und mit Diagonale", () => {
    const P = roomOf([5550, 5060], null)!; expect(dist(P[0], P[1])).toBeCloseTo(5550); expect(dist(P[1], P[2])).toBeCloseTo(5060); expect(dist(P[0], P[2])).toBeCloseTo(Math.hypot(5550, 5060));
    const Q = roomOf([5200, 3900, 4800, 3700], 6300)!; [5200, 3900, 4800, 3700].forEach((l, i) => expect(dist(Q[i], Q[(i + 1) % 4])).toBeCloseTo(l, 3)); expect(dist(Q[0], Q[2])).toBeCloseTo(6300, 3);
    // im Uhrzeigersinn und nicht überschlagen
    const area = (X: typeof Q) => X.reduce((s, p, i) => { const q = X[(i + 1) % 4]; return s + p.x * q.y - q.x * p.y; }, 0) / 2; expect(area(P)).toBeLessThan(0); expect(area(Q)).toBeLessThan(-15e6);
    expect(roomOf([5200, 3900, 4800, 3700], 9500)).toBeNull();
  });
});
