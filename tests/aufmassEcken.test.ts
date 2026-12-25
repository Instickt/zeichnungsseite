// Standort im Grundriss aus gezeigten Ecken, und die senkrechte Raumkante im Kamerabild.
import { describe, expect, it } from "vitest";
import { edgeNear, solveSpot, sortLooks, vague, type Look } from "../src/aufmass/locate";
import { Walk, type P2, type Site } from "../src/aufmass/walk";
import { rng, shoot, type Panel } from "./aufmassBild";

const RAD = Math.PI / 180, turnTo = (a: number, b: number) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
const ROOM: P2[] = [{ x: 0, y: 0 }, { x: 4500, y: 0 }, { x: 4500, y: 3500 }, { x: 0, y: 3500 }];
const show = (c: P2, me: P2, yaw: number, wrong = 0, far: number | null = null): Look => ({ az: Math.atan2(c.y - me.y, c.x - me.x) / RAD - yaw + wrong, far: far === null ? null : Math.hypot(c.x - me.x, c.y - me.y) * far });
const site = (w: number, d: number): Site => ({ storeys: [{ floor: 0, name: "EG", top: 2500 }], levels: [], gaps: [], floor: 0, marks: [], lines: [], walls: [[-200, -200, w + 200, 0], [-200, d, w + 200, d + 200], [-200, 0, 0, d], [w, 0, w + 200, d]].map(([a, b, c, e]) => ({ outline: [{ x: a, y: b }, { x: c, y: b }, { x: c, y: e }, { x: a, y: e }], z0: 0, z1: 2500 })) });

describe("Ecken mit Grundriss", () => {
  it("drei Ecken in beliebiger Höhe reichen, auch wenn der angetippte Standort 1 m daneben liegt", () => {
    const rnd = rng(4), g = () => rnd() + rnd() + rnd() - 1.5;
    for (let k = 0; k < 60; k++) {
      const me = { x: 1000 + 2400 * rnd(), y: 900 + 1700 * rnd() }, yaw = 360 * rnd(), s = solveSpot(ROOM.slice(0, 3).map((c) => show(c, me, yaw, 0.6 * g())), ROOM.slice(0, 3), { x: me.x + 700 * g(), y: me.y + 700 * g() }, 0);
      expect(Math.hypot(s.frame.t.x - me.x, s.frame.t.y - me.y)).toBeLessThan(160); expect(turnTo(s.frame.yaw, yaw)).toBeLessThan(2.5);
    }
  });
  it("vertauschte Ecken werden richtig zugeordnet", () => {
    const me = { x: 2000, y: 1500 }, C = [ROOM[0], ROOM[1], ROOM[2]], r = sortLooks([C[1], C[0], C[2]].map((c) => show(c, me, 70)), C, { x: 2400, y: 1300 }, 0);
    expect(Math.hypot(r.spot.frame.t.x - me.x, r.spot.frame.t.y - me.y)).toBeLessThan(60); expect(turnTo(r.spot.frame.yaw, 70)).toBeLessThan(1);
  });
  it("mit bekannter Blickrichtung reichen zwei Ecken", () => {
    const me = { x: 1500, y: 2200 }, r = solveSpot([ROOM[1], ROOM[2]].map((c) => show(c, me, 200)), [ROOM[1], ROOM[2]], { x: 2100, y: 1800 }, 0, 200);
    expect(Math.hypot(r.frame.t.x - me.x, r.frame.t.y - me.y)).toBeLessThan(120);
  });
  it("in einer Halle und ganz nah an der Ecke gibt es trotzdem Ecken", () => {
    expect(new Walk(site(30_000, 24_000), { x: 15_000, y: 12_000 }).corners().length).toBe(4);
    const w = new Walk(site(4500, 3500), { x: 2000, y: 1500 }), [a, b] = w.pairs()[0], c = w.another([a, b]); expect(c).not.toBeNull(); expect([a, b]).not.toContain(c);
  });
  it("nimmt als dritte Ecke die, mit der der Platz am genauesten wird, und kennt den tückischen Kreis", () => {
    // Rechteck: alle vier Ecken auf einem Kreis. Steht man genau darauf, legen drei Richtungen den Platz nicht fest
    const on = { x: 2250 + 2850 * Math.cos(200 * RAD), y: 1750 + 2850 * Math.sin(200 * RAD) }; expect(vague(ROOM.slice(0, 3), on)).toBeGreaterThan(vague(ROOM.slice(0, 3), { x: 2250, y: 1750 }) * 5);
    const me = { x: 700, y: 900 }, w = new Walk(site(4500, 3500), me), pair = w.pairs()[0], c = w.another(pair)!, others = w.corners().filter((o) => !pair.includes(o)); for (const o of others) expect(vague([...pair, c].map((q) => q.p), me)).toBeLessThan(vague([...pair, o].map((q) => q.p), me) * 1.6);
  });
  it("eine große Halle ist drinnen, kleine Zacken sind keine Ecken", () => {
    expect(new Walk(site(60_000, 30_000), { x: 30_000, y: 15_000 }).indoors).toBe(true);
    const S = site(4500, 3500); S.walls.push({ outline: [{ x: 1500, y: 0 }, { x: 2200, y: 0 }, { x: 2200, y: 40 }, { x: 1500, y: 40 }], z0: 0, z1: 2500 }); expect(new Walk(S, { x: 2000, y: 1500 }).corners().length).toBe(4);
  });
  it("die Raumkante neben dem Fadenkreuz wird im Bild gefunden, auf glatter Wand keine", () => {
    const rnd = rng(9); let hit = 0, wrong = 0, idle = 0; const N = 60;
    for (let k = 0; k < N; k++) {
      const me = { x: 1500 + 1500 * rnd(), y: 1000 + 1400 * rnd() }, c = ROOM[k % 4], fov = 60 + 12 * rnd(), room = { w: 4500, d: 3500, h: 2500, wall: 200 }, T: Panel[] = [{ wall: 0, x0: 300, x1: 1500, z0: 0, z1: 800, tone: 80, out: 500 }];
      const az = Math.atan2(c.y - me.y, c.x - me.x) / RAD, by = 3 * rnd() - 1.5, v = shoot(room, T, { ...me, z: 1450, yaw: az - by, pitch: -25 + 30 * rnd(), fov }, [135, 240], 8, rnd), e = edgeNear(v);
      if (e === null) continue; if (Math.abs(e - by) < 0.7) hit++; else wrong++;
    }
    for (let k = 0; k < 20; k++) { const v = shoot({ w: 4500, d: 3500, h: 2500, wall: 200 }, [], { x: 2250, y: 1750, z: 1450, yaw: 90 * (k % 4) + 8 * rnd() - 4, pitch: -15 + 20 * rnd(), fov: 66 }, [135, 240], 8, rnd); if (edgeNear(v) !== null) idle++; }
    console.log("Kante", hit, wrong, "leer", idle); expect(hit).toBeGreaterThan(N * 0.6); expect(wrong).toBeLessThan(N * 0.1); expect(idle).toBeLessThan(3);
  });
});
