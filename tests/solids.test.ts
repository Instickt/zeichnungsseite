import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import opencascade from "replicad-opencascadejs";
import { setOC } from "replicad";
import { buildModel, setBuildOC, isValidSolid, type BuildResult } from "../src/cad/build";
import { volumeOf } from "../src/cad/solids";
import { emptySolidModel, formatPlane, makeFeature, makeSketchShape, canMoveTo, dependents, type Feature3D, type Model3D, type SketchFeature, type SketchShape } from "../src/cad/model3d";

beforeAll(async () => {
  const oc = await (opencascade as unknown as (o: object) => Promise<unknown>)({ wasmBinary: readFileSync("node_modules/replicad-opencascadejs/dist/replicad_single.wasm") });
  setOC(oc as never);
  setBuildOC(oc);
}, 60000);

type Of<T extends Feature3D["type"]> = Extract<Feature3D, { type: T }>;
const rect = (x: number, y: number, w: number, h: number): SketchShape => Object.assign(makeSketchShape("rect"), { x: String(x), y: String(y), w: String(w), h: String(h) });
const circle = (x: number, y: number, d: number): SketchShape => Object.assign(makeSketchShape("circle"), { x: String(x), y: String(y), d: String(d) });
const poly = (pts: [number, number][], closed = false, more: Partial<SketchShape> = {}): SketchShape => Object.assign(makeSketchShape("poly"), { pts: pts.map(([x, y]) => ({ x: String(x), y: String(y) })), closed }, more);
/** Platte 100 × 60 × 10, linke vordere Ecke im Nullpunkt */
function plate(w = 100, l = 60, t = 10): Model3D {
  const m = emptySolidModel(), b = m.features[0] as Of<"base">;
  b.shapes = [rect(w / 2, l / 2, w, l)]; b.height = String(t);
  return m;
}
function add<T extends Exclude<Feature3D["type"], "base">>(m: Model3D, type: T, o: Partial<Of<T>>): Of<T> {
  const f = Object.assign(makeFeature(type, m.features.filter((x) => x.type === type).length + 1), o) as Of<T>;
  m.features.push(f);
  return f;
}
/** Vorlage auf der Mittelebene vorn (x nach rechts, y nach oben) */
const FRONT = (y = 30) => ({ plane: formatPlane([0, y, 0], [1, 0, 0], [0, -1, 0]), planeLabel: "Mittelebene" });
const TOPZ = (z: number) => ({ plane: formatPlane([0, 0, z], [1, 0, 0], [0, 0, 1]), planeLabel: "Ebene" });
const tmpl = (m: Model3D, shapes: SketchShape[], o: Partial<SketchFeature> = {}) => add(m, "sketch", { shapes, profileOnly: true, ...o });
let chain = 0;
const run = (m: Model3D): BuildResult => buildModel(m, { kind: "solid" }, {}, [], [], `t${chain++}`);
const st = (r: BuildResult, f: Feature3D) => r.status.find((s) => s.id === f.id)!;
const ok = (r: BuildResult) => { const bad = r.status.filter((s) => !s.ok); expect(bad.map((s) => s.message)).toEqual([]); expect(isValidSolid(r.shape!)).toBe(true); };
const P0 = 100 * 60 * 10;

describe("Drehkörper", () => {
  it("Rechteck 10 × 30 mit Abstand 5 zur Achse: Rohr, Volumen exakt", () => {
    const m = plate(), s = tmpl(m, [rect(50 + 10, 10 + 15, 10, 30)], FRONT());
    add(m, "revolve", { profile: s.id, axis: { at: "left", offset: "5" } });
    const r = run(m); ok(r);
    expect(volumeOf(r.shape!)).toBeCloseTo(P0 + Math.PI * (15 ** 2 - 5 ** 2) * 30, 3);
  });
  it("90° symmetrisch und als Ausschnitt", () => {
    const m = plate(), s = tmpl(m, [rect(55, 5, 10, 10)], FRONT());
    const f = add(m, "revolve", { profile: s.id, axis: { at: "left", offset: "" }, angle: "90", symmetric: true, operation: "cut" });
    const r = run(m); ok(r);
    expect(volumeOf(r.shape!)).toBeCloseTo(P0 - (Math.PI * 100 * 10) / 4, 3);
    f.angle = "400";
    expect(st(run(m), f).message).toMatch(/360/);
  });
  it("gezeichnete Hilfslinie als Achse; Profil auf beiden Seiten wird gemeldet", () => {
    const m = plate(), ax = poly([[50, 0], [50, 50]], false, { aux: true });
    const s = tmpl(m, [rect(55, 20, 10, 20), ax], FRONT());
    const f = add(m, "revolve", { profile: s.id, axis: { at: "line", offset: "", line: ax.id } });
    const r = run(m); ok(r);
    expect(volumeOf(r.shape!)).toBeCloseTo(P0 + Math.PI * 100 * 20, 3);
    f.axis = { at: "v0", offset: "55" };
    expect(st(run(m), f).message).toMatch(/beiden Seiten/);
  });
  it("Neues Teil direkt als Drehteil", () => {
    const m = emptySolidModel(), b = m.features[0] as Of<"base">;
    b.shapes = [rect(10, 20, 20, 40)]; b.turn = { at: "left", offset: "" }; b.angle = "360";
    const r = run(m); ok(r);
    expect(volumeOf(r.shape!)).toBeCloseTo(Math.PI * 400 * 40, 3);
  });
});

describe("Bahnkörper", () => {
  it("Rundstab gerade und um eine Ecke mit Radius", () => {
    const m = plate(), p = tmpl(m, [poly([[50, 0], [50, 60], [110, 60]], false, { corners: [null, { type: "radius", size: "20" }, null] })], FRONT());
    const f = add(m, "sweep", { path: p.id, d: "8" });
    const r = run(m); ok(r);
    const L = 40 + 40 + Math.PI * 10;
    // 10 mm stecken in der Platte
    expect(volumeOf(r.shape!)).toBeCloseTo(P0 + Math.PI * 16 * (L - 10), 1);
    Object.assign(f, { shape: "tube", wall: "1" });
    const r2 = run(m); ok(r2);
    expect(volumeOf(r2.shape!)).toBeCloseTo(P0 + Math.PI * (16 - 9) * (L - 10), 1);
    Object.assign(f, { shape: "rect", w: "8", h: "4" });
    const r3 = run(m); ok(r3);
    expect(volumeOf(r3.shape!)).toBeCloseTo(P0 + 32 * (L - 10), 1);
  });
  it("scharfe Ecke (Gehrung), glatte Kurve und Ring", () => {
    const m = plate(), p = tmpl(m, [poly([[50, 0], [50, 60], [110, 60]])], FRONT());
    add(m, "sweep", { path: p.id, d: "8" });
    const r = run(m); ok(r);
    expect(volumeOf(r.shape!)).toBeCloseTo(P0 + Math.PI * 16 * 110, 1);
    p.shapes = [poly([[50, 0], [60, 40], [90, 60], [120, 40]], false, { curve: true })];
    ok(run(m));
    p.shapes = [circle(50, 40, 60)];
    const r2 = run(m); ok(r2);
    expect(volumeOf(r2.shape!)).toBeGreaterThan(P0);
  });
  it("eigenes Profil: wird auf den Anfang gesetzt", () => {
    const m = plate(), prof = tmpl(m, [rect(200, 200, 6, 12)], TOPZ(0)), p = tmpl(m, [poly([[50, 0], [50, 60], [110, 60]], false, { corners: [null, { type: "radius", size: "20" }, null] })], FRONT());
    add(m, "sweep", { shape: "sketch", profile: prof.id, path: p.id });
    const r = run(m); ok(r);
    expect(volumeOf(r.shape!)).toBeCloseTo(P0 + 72 * (70 + Math.PI * 10), 1);
  });
});

describe("Übergang", () => {
  it("Pyramidenstumpf exakt; rechteckig auf rund gültig; gleiche Ebene wird gemeldet", () => {
    const m = plate(), a = tmpl(m, [rect(50, 30, 40, 40)], TOPZ(10)), b = tmpl(m, [rect(50, 30, 20, 20)], TOPZ(40));
    const f = add(m, "loft", { profiles: [a.id, b.id], ruled: true });
    const r = run(m); ok(r);
    expect(volumeOf(r.shape!)).toBeCloseTo(P0 + (30 / 3) * (1600 + 400 + 800), 2);
    b.shapes = [circle(50, 30, 30)];
    const r2 = run(m); ok(r2);
    const v = volumeOf(r2.shape!) - P0;
    expect(v).toBeGreaterThan(30 * 700); expect(v).toBeLessThan(30 * 1600);
    Object.assign(b, TOPZ(10));
    expect(st(run(m), f).message).toMatch(/derselben Ebene/);
  });
  it("Kanal-Übergang mit Loch in jedem Profil", () => {
    const m = plate(), a = tmpl(m, [rect(50, 30, 40, 40), rect(50, 30, 36, 36)], TOPZ(10)), b = tmpl(m, [rect(50, 30, 20, 20), rect(50, 30, 16, 16)], TOPZ(40));
    add(m, "loft", { profiles: [a.id, b.id], ruled: true });
    const r = run(m); ok(r);
    expect(volumeOf(r.shape!)).toBeCloseTo(P0 + 28000 - (30 / 3) * (1296 + 256 + 576), 2);
  });
});

describe("Rippe und Steg", () => {
  it("Rippe in der Ecke eines Winkels", () => {
    const m = plate();
    add(m, "sketch", { shapes: [rect(5, 30, 10, 60)], operation: "add", height: "40" });
    const l = tmpl(m, [poly([[10, 40], [40, 10]])], FRONT());
    const f = add(m, "rib", { line: l.id, thickness: "6" });
    const r = run(m); ok(r);
    expect(volumeOf(r.shape!)).toBeCloseTo(P0 + 10 * 60 * 40 + 450 * 6, 2);
    f.flip = true;
    expect(st(run(m), f).ok).toBe(false);
  });
  it("Steg im Gehäuse bis an die Wände", () => {
    const m = plate(100, 60, 40);
    add(m, "shell", { thickness: "5" });
    const l = tmpl(m, [poly([[40, 30], [60, 30]])], TOPZ(25));
    const f = add(m, "rib", { kind: "web", line: l.id, thickness: "4", extend: true });
    const r = run(m); ok(r);
    expect(volumeOf(r.shape!)).toBeCloseTo(100 * 60 * 40 - 90 * 50 * 35 + 90 * 4 * 20, 2);
    Object.assign(l, TOPZ(45));
    expect(st(run(m), f).message).toMatch(/Wand/);
  });
});

describe("Formschräge", () => {
  it("alle Seiten 5°, unten maßhaltig: Pyramidenstumpf", () => {
    const m = plate(100, 60, 20);
    const f = add(m, "draft", { angle: "5" });
    const r = run(m); ok(r);
    const k = 2 * 20 * Math.tan((5 * Math.PI) / 180), A1 = 6000, A2 = (100 - k) * (60 - k), Am = (100 - k / 2) * (60 - k / 2);
    expect(volumeOf(r.shape!)).toBeCloseTo((20 / 6) * (A1 + 4 * Am + A2), 2);
    f.outward = true;
    const r2 = run(m); ok(r2);
    expect(volumeOf(r2.shape!)).toBeGreaterThan(120000);
  });
  it("mit Bohrung und nur eine Fläche", () => {
    const m = plate(100, 60, 20);
    add(m, "hole", { x: "50", y: "30", diameter: "20" });
    const f = add(m, "draft", { angle: "3", faces: "picked", picked: [{ at: [{ from: "min", off: 0 }, { frac: 0.5 }, { frac: 0.5 }], n: [-1, 0, 0] }] });
    const r = run(m); ok(r);
    expect(volumeOf(r.shape!)).toBeCloseTo(120000 - Math.PI * 100 * 20 - 0.5 * 20 * 20 * Math.tan((3 * Math.PI) / 180) * 60, 2);
    f.faces = "sides";
    ok(run(m));
  });
});

describe("Spiegeln und Pfadmuster", () => {
  it("Bohrung und Aufsatz an der Mitte spiegeln", () => {
    const m = plate(), h = add(m, "hole", { x: "20", y: "30", diameter: "10" }), s = add(m, "sketch", { shapes: [rect(20, 10, 10, 10)], height: "5" });
    const f = add(m, "mirror", { sources: [h.id, s.id], plane: "x" });
    const r = run(m); ok(r);
    expect(volumeOf(r.shape!)).toBeCloseTo(P0 - 2 * Math.PI * 25 * 10 + 2 * 500, 3);
    m.features = m.features.filter((x) => x.id !== s.id);
    const e = st(run(m), f);
    expect(e.ok).toBe(false); expect(e.cause).toBe(s.id);
  });
  it("ganzer Körper an einer Fläche, verbunden oder als eigener Körper", () => {
    const m = plate(), f = add(m, "mirror", { scope: "body", plane: "face", at: { face: "right", level: "0" } });
    const r = run(m); ok(r);
    expect(volumeOf(r.shape!)).toBeCloseTo(2 * P0, 3); expect(r.bodies.length).toBe(1);
    f.newBody = true;
    expect(run(m).bodies.length).toBe(2);
  });
  it("Bohrungen entlang einer Linie mit Radius", () => {
    const m = plate(), h = add(m, "hole", { x: "10", y: "10", diameter: "6" });
    const p = tmpl(m, [poly([[10, 10], [90, 10], [90, 50]])], TOPZ(10));
    const f = add(m, "pattern", { source: h.id, kind: "path", path: p.id, count: "5" });
    const r = run(m); ok(r);
    expect(volumeOf(r.shape!)).toBeCloseTo(P0 - 5 * Math.PI * 9 * 10, 3);
    f.count = "3"; f.dx = "40";
    expect(volumeOf(run(m).shape!)).toBeCloseTo(P0 - 3 * Math.PI * 9 * 10, 3);
  });
});

describe("Mehrere Körper", () => {
  function two() {
    const m = plate(), s = add(m, "sketch", { shapes: [circle(50, 30, 20)], height: "30", newBody: true, level: "-5" });
    return { m, s };
  }
  it("eigener Körper bleibt getrennt; Vereinigen, Abziehen, Schnittmenge", () => {
    const { m, s } = two(), base = m.features[0].id;
    const r = run(m); ok(r);
    expect(r.bodies.map((b) => Math.round(volumeOf(b.shape)))).toEqual([P0, Math.round(Math.PI * 100 * 30)]);
    const c = add(m, "combine", { target: base, tools: [s.id], op: "union" });
    const A = Math.PI * 100;
    for (const [op, exp] of [["union", P0 + A * 25], ["subtract", P0 - A * 5], ["intersect", A * 5]] as const) {
      c.op = op;
      const q = run(m); ok(q);
      expect(q.bodies.length).toBe(1);
      expect(volumeOf(q.shape!)).toBeCloseTo(exp, 2);
    }
    c.op = "subtract"; c.keep = true;
    expect(run(m).bodies.length).toBe(2);
  });
  it("Bohrung nur im gewählten Körper; danach verrechneter Körper wird als Ursache genannt", () => {
    const { m, s } = two();
    add(m, "hole", { x: "50", y: "30", diameter: "10", body: s.id });
    const r = run(m); ok(r);
    expect(volumeOf(r.bodies[0].shape)).toBeCloseTo(P0, 3);
    expect(volumeOf(r.bodies[1].shape)).toBeCloseTo(Math.PI * 75 * 30, 2);
    add(m, "combine", { target: m.features[0].id, tools: [s.id], op: "union" });
    const late = add(m, "hole", { x: "50", y: "30", diameter: "4", body: s.id });
    expect(st(run(m), late).message).toMatch(/aufgegangen/);
  });
});

describe("Abhängigkeiten", () => {
  it("Ursache, betroffene Schritte und Reihenfolge", () => {
    const m = plate(), s = tmpl(m, [rect(55, 20, 10, 20)], FRONT());
    const f = add(m, "revolve", { profile: s.id, axis: { at: "left", offset: "" } });
    const mi = add(m, "mirror", { sources: [f.id], plane: "x" });
    expect(dependents(m, s.id).map((x) => x.id)).toEqual([f.id, mi.id]);
    expect(canMoveTo(m, s.id, 2)).toBe(false);
    s.suppressed = true;
    const r = run(m);
    expect(st(r, f)).toMatchObject({ ok: false, cause: s.id });
    expect(st(r, mi)).toMatchObject({ ok: false, cause: f.id });
    expect(volumeOf(r.shape!)).toBeCloseTo(P0, 3);
  });
});
