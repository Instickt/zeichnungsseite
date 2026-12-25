import { describe, expect, it } from "vitest";
import { Anchor, share } from "../src/aufmass/anchor";
import { gripTo, moveGrip, runGrips, swing } from "../src/aufmass/grips";
import { v3 } from "../src/aufmass/geo";
import { emptySurvey, addLeg, startRun } from "../src/aufmass/survey";
import { rng, shoot, type Panel } from "./aufmassBild";

const R = Math.PI / 180, wrap = (d: number) => ((d % 360) + 540) % 360 - 180;
const things: Panel[] = [{ wall: 0, x0: 600, x1: 1500, z0: 0, z1: 2050, tone: 140, frame: 70 }, { wall: 1, x0: 700, x1: 1900, z0: 900, z1: 2150, tone: 250, frame: 60 }];
/** Wer sich dreht: `path` = wahre Richtungen, der Sensor meldet `drift`-mal so viel. Zurück kommt der Fehler nach jedem Bild */
function turnAround(path: number[], drift: number, T = things, aside = (_i: number) => 0) {
  const rnd = rng(5), G = () => rnd() + rnd() + rnd() - 1.5, A = new Anchor(), errors: number[] = []; let sensor = path[0], last = path[0], closed = -1; A.onRound = () => { closed = errors.length; };
  path.forEach((y0, i) => {
    const y = y0 + G(); sensor += (y - last) * drift; last = y; const pitch = -12 + 8 * Math.sin(i / 9), q = pitch * R;
    const v = shoot({ w: 4200, d: 3400, h: 2500, wall: 200 }, T, { x: 2100 + aside(i) + Math.cos(y * R) * 300 + 25 * G(), y: 1700 + Math.sin(y * R) * 300 + 25 * G(), z: 1500, yaw: y, pitch, fov: 66 }, [135, 240], 10, rnd);
    for (let k = 0; k < 4; k++) { const c = wrap(sensor + A.off), a = c * R; A.see({ ...v, f: v3(Math.cos(a) * Math.cos(q), Math.sin(a) * Math.cos(q), Math.sin(q)), r: v3(Math.sin(a), -Math.cos(a), 0), u: v3(-Math.cos(a) * Math.sin(q), -Math.sin(a) * Math.sin(q), Math.cos(q)) }, c); }
    errors.push(Math.abs(wrap(sensor + A.off - y)));
  });
  return { errors, closed, raw: Math.abs(wrap(sensor - last)) };
}
const round = Array.from({ length: 95 }, (_, i) => i * 6);
describe("am Kamerabild ausrichten", () => {
  for (const drift of [0.975, 1.025]) it(`nach einer Umdrehung liegt nichts mehr daneben (Sensor × ${drift})`, () => {
    const t = turnAround(round, drift), after = t.errors.slice(t.closed + 1);
    expect(t.raw).toBeGreaterThan(12); expect(t.closed).toBeGreaterThan(40); expect(t.closed).toBeLessThan(66); expect(Math.max(...after)).toBeLessThan(4); expect(after.sort((a, b) => a - b)[after.length >> 1]).toBeLessThan(1.5);
  });
  it("ohne Fehler im Sensor wird nichts verdreht, auch nicht nach einem Schritt zur Seite", () => {
    const there = Array.from({ length: 60 }, (_, i) => (i < 30 ? i * 4 : 120 - (i - 30) * 4));
    expect(Math.max(...turnAround(there, 1).errors)).toBeLessThan(1); expect(Math.max(...turnAround(there, 1, things, (i) => (i < 30 ? 0 : 600)).errors)).toBeLessThan(3);
  });
  it("gleichmäßige Fliesen führen nicht in die Irre", () => {
    const tiles: Panel[] = [0, 1, 2, 3].flatMap((wall) => Array.from({ length: 10 }, (_, i) => ({ wall, x0: i * 400, x1: i * 400 + 200, z0: 0, z1: 2500, tone: 120 })));
    expect(Math.max(...turnAround(Array.from({ length: 50 }, (_, i) => (i < 25 ? i * 4 : 100 - (i - 25) * 4)), 1, tiles).errors)).toBeLessThan(2);
  });
  it("verteilt den Fehler einer Runde anteilig", () => { expect(share(90, 0, 1)).toBeCloseTo(0.25); expect(share(-90, 0, -1)).toBeCloseTo(0.25); expect(share(359, 0, 1)).toBe(0); expect(swing(v3(0, 1000, 0), v3(0, 0, 0), (a) => a)).toMatchObject({ x: expect.closeTo(-1000), y: expect.closeTo(0) }); });
});
describe("Punkte verschieben", () => {
  const wall = { kind: "wand" as const, n: v3(0, -1, 0) }, ceil = { kind: "decke" as const, n: v3(0, 0, -1) };
  const make = () => { const s = emptySurvey(), r = startRun(s, s.rooms[0].id, v3(0, 2000, 500), wall, "aussengeraet"); addLeg(r, v3(0, 2000, 2500), wall, true); addLeg(r, v3(0, 500, 2500), ceil); return { s, r }; };
  it("an der Wand frei, rastet senkrecht ein und nimmt das Gerät mit", () => {
    const { s, r } = make(), g = runGrips(s, null).find((x) => x.p === r.start)!, to = gripTo(s, g, { o: v3(0, 0, 700), d: v3(0.02, 1, 0) })!;
    expect(to).toMatchObject({ x: expect.closeTo(0), y: 2000, z: expect.closeTo(700) }); moveGrip(s, g, to); expect(r.start).toEqual(to); expect(s.devices[0].p).toEqual(to); expect(r.legs[0].typed).toBeUndefined();
    expect(gripTo(s, g, { o: v3(0, 0, 700), d: v3(0.3, 1, 0) })!.x).toBeCloseTo(600);
  });
  it("wo Wand und Decke zusammenstoßen, nur entlang der Kante", () => { const { s, r } = make(), to = gripTo(s, runGrips(s, null).find((x) => x.p === r.legs[0].to)!, { o: v3(300, 0, 1500), d: v3(0, 0.9, 0.436) })!; expect(to.x).toBeCloseTo(300, 0); expect(to.y).toBeCloseTo(2000); expect(to.z).toBeCloseTo(2500); });
  it("was am Loch hängt, bleibt", () => { const { s, r } = make(); s.holes.push({ id: "h", n: 1, p: r.legs[1].to, surf: ceil, thickness: null, room: r.room }); expect(runGrips(s, null)).toHaveLength(2); });
});
