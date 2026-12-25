/**
 * FEM-Rechenkern gegen Lehrbuch- und Prüfaufgaben mit bekannter Lösung (Handrechnung, Lamé, Euler, Lamb, NAFEMS).
 * Kleine Netze, damit der Lauf kurz bleibt; die Toleranz steht bei jeder Aufgabe dabei.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { FemFehler } from "../src/cad/fem/rechner";
import type { KernErgebnis, KernLast, V3 } from "../src/cad/fem/typen";
import { R, STAHL, art, auftrag, bereit, box, fl, kern, lager, teil, wert, zyl } from "./fem/hilfe";

const E = STAHL.E, Z: V3 = [0, 0, 1], O: V3 = [0, 0, 0];
const kraft = (flaechen: number[], F: V3, kanten: number[][] = []): KernLast => ({ art: "kraft", flaechen, kanten, F });
const genau = (ist: number, soll: number, prozent: number): void => { expect(Math.abs(ist / soll - 1) * 100, `ist ${ist}, soll ${soll}`).toBeLessThan(prozent); };
const summe = (e: KernErgebnis): V3 => (e.auflager ?? []).reduce((s, a) => [s[0] + a.F[0], s[1] + a.F[1], s[2] + a.F[2]] as V3, [0, 0, 0] as V3);
const symmetrie = (t: ReturnType<typeof teil>) => [lager(1, "gleit", fl(t, "x", 0)), lager(2, "gleit", fl(t, "y", 0)), lager(3, "gleit", fl(t, "z", 0))];

beforeAll(bereit, 60000);

describe("FEM: Festigkeit", { timeout: 90000 }, () => {
  it("Zugstab: Spannung, Verlängerung und Auflagerkraft genau", async () => {
    const t = teil(box(100, 10, 10)), e = (await kern()).rechne(auftrag(t, { studie: { art: "festigkeit" }, lager: symmetrie(t), lasten: [kraft(fl(t, "x", 100), [10000, 0, 0])] }, 4000));
    genau(e.S![0], 100, 0.01); genau(wert(e, e.U!, 3, [100, 5, 5])[0], (100 / E) * 100, 0.01); genau(e.auflager![0].F[0], -10000, 0.01);
  });
  it("Kragarm: Durchbiegung (mit Schub), Spannung und Einspannmoment", async () => {
    const t = teil(box(100, 10, 10)), e = (await kern()).rechne(auftrag(t, { studie: { art: "festigkeit" }, lager: [lager(1, "fest", fl(t, "x", 0))], lasten: [kraft(fl(t, "x", 100), [0, 0, -1000])] }, 12000));
    genau(-wert(e, e.U!, 3, [100, 5, 5])[2], 1.9196, 1.2); genau(wert(e, e.S!, 6, [50, 5, 10])[0], 300, 0.5); genau(e.auflager![0].F[2], 1000, 0.01);
  });
  it("Kraft auf eine Kante wirkt wie die Kraft auf die Fläche", async () => {
    const t = teil(box(100, 10, 10)), kante = Array.from({ length: 11 }, (_, i) => [100, i, 10]).flat();
    const e = (await kern()).rechne(auftrag(t, { studie: { art: "festigkeit" }, lager: [lager(1, "fest", fl(t, "x", 0))], lasten: [kraft([], [0, 0, -1000], [kante])] }, 8000));
    genau(-wert(e, e.U!, 3, [100, 5, 5])[2], 1.9196, 2); genau(e.auflager![0].F[2], 1000, 0.01);
  });
  it("Rohr mit Innendruck (Lamé)", async () => {
    const t = teil(zyl(20, 40).cut(zyl(10, 60, [0, 0, -10]))), k = await kern(), soll = (100 * 500) / 300;
    const st = art(t, "CYLINDRE").map((c) => { const e = k.rechne(auftrag(t, { studie: { art: "festigkeit" }, lager: [lager(1, "gleit", fl(t, "z", 0)), lager(2, "zylinder", fl(t, "z", 0), { achse: { p: O, d: Z }, dreh: true })], lasten: [{ art: "druck", flaechen: [c], p: 100 }] }, 18000)); return wert(e, e.S!, 6, [10, 0, 20])[1]; });
    genau(Math.max(...st), soll, 1.5); genau(Math.min(...st), (-2 * 100 * 400) / 300, 1);
  });
  it("Lochplatte: Kerbwirkung mit automatischer Verfeinerung", async () => {
    const t = teil(box(200, 100, 5).cut(zyl(5, 20, [100, 50, -5])));
    const e = (await kern()).rechne(auftrag(t, { netz: { ziel: 22000, auto: true }, studie: { art: "festigkeit" }, lager: symmetrie(t), lasten: [kraft(fl(t, "x", 200), [50000, 0, 0])] }));
    genau(wert(e, e.S!, 6, [100, 55, 2.5])[0] / 100, 3.03, 3); expect(e.genau!.stufen.length).toBeGreaterThan(1);
  });
  it("Wärmespannung im eingespannten Stab", async () => {
    const t = teil(box(100, 10, 10)), e = (await kern()).rechne(auftrag(t, { studie: { art: "festigkeit" }, lager: [lager(1, "gleit", [...fl(t, "x", 0), ...fl(t, "x", 100), ...fl(t, "y", 0), ...fl(t, "z", 0)])], lasten: [{ art: "temperatur", T: 70, ref: 20 }] }, 3000));
    genau(e.S![0], -E * 1.2e-5 * 50, 0.01);
  });
  it("drehende Scheibe mit Loch", async () => {
    const t = teil(zyl(100, 5).cut(zyl(20, 20, [0, 0, -5])));
    const e = (await kern()).rechne(auftrag(t, { studie: { art: "festigkeit" }, lager: [lager(1, "gleit", fl(t, "z", 0)), lager(2, "zylinder", fl(t, "z", 0), { achse: { p: O, d: Z }, dreh: true })], lasten: [{ art: "masse", a: O, p: O, d: Z, omega: 1000 }] }, 16000));
    genau(wert(e, e.S!, 6, [20, 0, 2.5])[1], ((7.85e-9 * 1e6) / 4) * (3.3 * 1e4 + 0.7 * 400), 1.5);
  });
  it("NAFEMS LE1: elliptische Membran", async () => {
    const el = (a: number, b: number) => R.drawEllipse(a, b).sketchOnPlane("XY").extrude(100) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    const t = teil(el(3250, 2750).cut(el(2000, 1000)).intersect(box(4000, 4000, 100)));
    const aussen = t.flaechen.map((f, i) => ({ f, i })).filter(({ f }) => f.typ !== "PLANE").sort((p, q) => Math.hypot(...q.f.mitte) - Math.hypot(...p.f.mitte))[0].i;
    const e = (await kern()).rechne(auftrag(t, { netz: { ziel: 25000, auto: true }, studie: { art: "festigkeit" }, lager: symmetrie(t), lasten: [{ art: "druck", flaechen: [aussen], p: -10 }] }));
    genau(wert(e, e.S!, 6, [2000, 0, 50])[1], 92.7, 1.5);
  });
  it("Fließen: Dehnung unter Last und bleibende Dehnung", async () => {
    const t = teil(box(100, 10, 10)), e = (await kern()).rechne(auftrag(t, { werkstoffe: [{ ...STAHL, re: 200, H: 2000 }], studie: { art: "festigkeit", plastisch: true, stufen: 6, entlasten: true }, lager: symmetrie(t), lasten: [kraft(fl(t, "x", 100), [22000, 0, 0])] }, 2500));
    genau(wert(e, e.U!, 3, [100, 5, 5])[0], (220 / E + 20 / 2000) * 100, 0.1); genau(wert(e, e.Urest!, 3, [100, 5, 5])[0], 1, 0.1);
  });
  it("große Verformung: weicher Kragarm (Mattiasson)", async () => {
    const L = 200, P = (E * (10 * 64)) / 12 / L ** 2, t = teil(box(L, 10, 4));
    const e = (await kern()).rechne(auftrag(t, { studie: { art: "festigkeit", gross: true, stufen: 4 }, lager: [lager(1, "fest", fl(t, "x", 0))], lasten: [kraft(fl(t, "x", L), [0, 0, -P])] }, 9000)), u = wert(e, e.U!, 3, [L, 5, 2]);
    genau(-u[2] / L, 0.30172, 1); genau(-u[0] / L, 0.05643, 1.5);
  });
});

describe("FEM: mehrere Körper und Lagerung", { timeout: 90000 }, () => {
  it.each([0, 1, 2] as const)("Kontakt Art %i überträgt den Druck, auch bei ungleichen Größen", async (typ) => {
    const a = teil(box(20, 20, 10)), b = teil(box(20, 20, 10).translate(0, 0, 10), 100), fb = (c: "x" | "y" | "z", v: number) => fl(b, c, v).map((x) => x + 100);
    const e = (await kern()).rechne(auftrag([a, b], { kontakt: { typ, tol: 0.05 }, studie: { art: "festigkeit" }, lager: [lager(1, "gleit", fl(a, "z", 0)), lager(2, "gleit", [...fl(a, "x", 0), ...fb("x", 0)]), lager(3, "gleit", [...fl(a, "y", 0), ...fb("y", 0)])], lasten: [kraft(fb("z", 20), [0, 0, -40000])] }, 5000));
    genau(-wert(e, e.U!, 3, [10, 10, 20])[2], (100 * 20) / E, 1); genau(wert(e, e.S!, 6, [10, 10, 9])[2], -100, 0.5);
  });
  it("Auflage trägt nur Druck", async () => {
    const t = teil(box(100, 20, 10)), e = (await kern()).rechne(auftrag(t, { studie: { art: "festigkeit" }, lager: [lager(1, "auflage", fl(t, "z", 0)), lager(2, "gleit", [...fl(t, "x", 0), ...fl(t, "y", 0)])], lasten: [{ art: "druck", flaechen: fl(t, "z", 10), p: 10 }] }, 5000));
    genau(e.auflager!.find((x) => x.id === 1)!.F[2], 20000, 0.1);
  });
  it("erkennt, wohin sich ein nicht genug gelagertes Teil bewegen kann", async () => {
    const t = teil(box(100, 20, 10)), k = await kern();
    try { k.rechne(auftrag(t, { studie: { art: "festigkeit" }, lager: [lager(1, "gleit", [...fl(t, "z", 0), ...fl(t, "y", 0)])], lasten: [kraft(fl(t, "x", 100), [100, 0, 0])] }, 3000)); expect.unreachable(); }
    catch (f) { expect(f).toBeInstanceOf(FemFehler); expect((f as FemFehler).code).toBe("beweglich"); expect((f as FemFehler).frei).toHaveLength(1); expect(Math.abs((f as FemFehler).frei![0].schub[0])).toBeGreaterThan(0.99); }
  });
  it("Kegelspitze und winzige Rundungen lassen sich vernetzen, Kräfte im Gleichgewicht", async () => {
    const kegel = teil(R.draw([0, 0]).lineTo([20, 0]).lineTo([0, 50]).close().sketchOnPlane("XZ").revolve());
    const e = (await kern()).rechne(auftrag(kegel, { studie: { art: "festigkeit" }, lager: [lager(1, "fest", fl(kegel, "z", 0))], lasten: [{ art: "masse", a: [0, 0, -9810], p: O, d: Z, omega: 0 }] }, 6000));
    genau(summe(e)[2], 7.85e-9 * kegel.k.volumen * 9810, 1);
  });
});

describe("FEM: Schwingung und Knicken", { timeout: 90000 }, () => {
  it("Kragarm: erste Eigenfrequenzen in beiden Richtungen", async () => {
    const t = teil(box(200, 10, 20)), e = (await kern()).rechne(auftrag(t, { studie: { art: "schwingung", anzahl: 3 }, lager: [lager(1, "fest", fl(t, "x", 0))] }, 10000));
    const f = (h: number) => ((1.8751 ** 2 / (2 * Math.PI)) * Math.sqrt((E * h * h) / 12 / 7.85e-9)) / 200 ** 2;
    genau(e.formen![0].wert, f(10), 1); genau(e.formen![1].wert, f(20), 1.5); genau(e.masse!, 7.85e-9 * 40000, 0.1);
  });
  it("freie Kugel (Lamb)", async () => {
    const t = teil(R.makeSphere(50)), e = (await kern()).rechne(auftrag(t, { studie: { art: "schwingung", anzahl: 6 } }, 9000));
    genau(e.formen![0].wert, (2.5011 * Math.sqrt(E / 2.6 / 7.85e-9)) / 50 / 2 / Math.PI, 1);
  });
  it("Knickstab (Euler)", async () => {
    const t = teil(box(400, 10, 20)), e = (await kern()).rechne(auftrag(t, { studie: { art: "knicken", anzahl: 2 }, lager: [lager(1, "fest", fl(t, "x", 0))], lasten: [kraft(fl(t, "x", 400), [-1000, 0, 0])] }, 10000));
    genau(e.formen![0].wert, (Math.PI ** 2 * E * 20000) / 12 / (4 * 160000) / 1000, 1);
  });
});

describe("FEM: Wärme und Leichtbau", { timeout: 90000 }, () => {
  it("Rohrwand: Temperatur und Wärmestrom", async () => {
    const t = teil(zyl(20, 40).cut(zyl(10, 60, [0, 0, -10]))), k = await kern(), c = art(t, "CYLINDRE");
    const e = k.rechne(auftrag(t, { studie: { art: "waerme" }, lasten: [{ art: "tfest", flaechen: [c[0]], T: 20 }, { art: "tfest", flaechen: [c[1]], T: 100 }] }, 12000));
    const mitte = wert(e, e.T!, 1, [15, 0, 20])[0], x = (80 * Math.log(1.5)) / Math.log(2);
    expect(Math.min(Math.abs(mitte - (100 - x)), Math.abs(mitte - (20 + x)))).toBeLessThan(0.3);
    genau(Math.abs(wert(e, e.q!, 3, [10, 0, 20])[0]), (50 * 80) / Math.log(2) / 10, 2);
  });
  it("NAFEMS T4: Wärmeabgabe an die Luft", async () => {
    const t = teil(box(600, 1000, 50)), e = (await kern()).rechne(auftrag(t, { werkstoffe: [{ ...STAHL, k: 52 }], netz: { ziel: 16000, auto: true }, studie: { art: "waerme" }, lasten: [{ art: "tfest", flaechen: fl(t, "y", 0), T: 100 }, { art: "film", flaechen: [...fl(t, "x", 600), ...fl(t, "y", 1000)], h: 0.75, Ta: 0, eps: 0 }] }));
    genau(wert(e, e.T!, 1, [600, 200, 25])[0], 18.3, 1.5);
  });
  it("Abstrahlung und Aufheizen über die Zeit", async () => {
    const t = teil(box(100, 10, 10)), k = await kern(), P = 5000;
    const s = k.rechne(auftrag(t, { studie: { art: "waerme" }, lasten: [{ art: "strom", flaechen: fl(t, "x", 0), P }, { art: "film", flaechen: fl(t, "x", 100), h: 0, Ta: 20, eps: 0.9 }] }, 3000));
    genau(wert(s, s.T!, 1, [100, 5, 5])[0], (P / 100 / 0.9 / 5.670374419e-11 + 293.15 ** 4) ** 0.25 - 273.15, 0.2);
    const z = k.rechne(auftrag(t, { studie: { art: "waerme", zeit: 60, schritte: 60, start: 20 }, lasten: [{ art: "tfest", flaechen: fl(t, "x", 0), T: 100 }] }, 4000)), a = 50 / (7.85e-9 * 4.6e8);
    let x = 0; for (let n = 0; n < 60; n++) { const m = ((2 * n + 1) * Math.PI) / 2; x += (2 / m) * Math.sin(m * 0.5) * Math.exp((-m * m * a * 60) / 1e4); }
    genau(wert(z, z.T!, 1, [50, 5, 5])[0], 100 - 80 * x, 1);
  });
  it("Leichtbau hält die Restmenge ein und findet ein klares Tragwerk", async () => {
    const t = teil(box(120, 20, 60)), e = (await kern()).rechne(auftrag(t, { studie: { art: "leichtbau", rest: 0.4, runden: 45 }, lager: [lager(1, "fest", fl(t, "x", 0))], lasten: [kraft(fl(t, "x", 120), [0, 0, -1000])] }, 14000));
    const v = e.verlauf!; expect(v[v.length - 1]).toBeCloseTo(0.4, 2); expect(v[v.length - 2]).toBeGreaterThan(1); expect(v[v.length - 2]).toBeLessThan(3); expect(Math.min(...e.dichte!)).toBeLessThan(0.1); expect(Math.max(...e.dichte!)).toBeGreaterThan(0.9);
  });
});
