/** FEM-Analyse: von den Eingaben zum Auftrag, Einlesen aus Dateien, Auswertung und Form beim Leichtbau */
import { describe, expect, it } from "vitest";
import { baueAuftrag, type FemGeo, type Orte } from "../src/cad/fem/auftrag";
import { dauerGrenze, felder, minmax, zahl } from "../src/cad/fem/auswertung";
import { stl, topoNetz } from "../src/cad/fem/leichtbau";
import { emptyFem, leseFem, type FemSetup, type KernErgebnis, type Last } from "../src/cad/fem/typen";
import { FEM_WERKSTOFFE, findeWerkstoff } from "../src/cad/fem/werkstoffe";
import { parseProject, serializeProject } from "../src/storage";
import { emptyProject } from "../src/model";
import type { Feature3D } from "../src/cad/model3d";

const leer = { pos: [], nrm: [], tri: [], tag: [], volumen: 1000, flaeche: 600 };
const geo: FemGeo = { koerper: [{ id: "a", ...leer }], box: [[0, 0, 0], [10, 10, 10]], flaechen: [{ tag: 0, koerper: 0, typ: "PLANE", mitte: [0, 5, 5], n: [-1, 0, 0], inhalt: 100 }, { tag: 1, koerper: 0, typ: "PLANE", mitte: [10, 5, 5], n: [1, 0, 0], inhalt: 100 }] };
const orte: Orte = new Map([["l", { flaechen: [0], kanten: [], fehlt: 0 }], ["k", { flaechen: [1], kanten: [], fehlt: 0 }]]);
const setup = (last: Partial<Last>, x: Partial<FemSetup> = {}): FemSetup => ({ ...emptyFem(), werkstoff: "Baustahl S235JR", lager: [{ id: "l", art: "fest", orte: [] }], lasten: [{ id: "k", art: "kraft", orte: [], wert: "", ...last }], ...x });
const last = (l: Partial<Last>, werte = {}, x: Partial<FemSetup> = {}) => { const b = baueAuftrag(setup(l, x), geo, orte, werte); expect(b.fehlt).toEqual([]); return b.auftrag!.lasten[0]; };

describe("FEM: Eingaben", () => {
  it("nennt einzeln, was noch fehlt", () => {
    const f = baueAuftrag(emptyFem(), geo, new Map(), {}).fehlt.map((x) => x.bei);
    expect(f).toEqual(["werkstoff", "lager", "lasten"]);
    expect(baueAuftrag(setup({ wert: "" }), geo, orte, {}).fehlt[0].text).toMatch(/Kraft.*fehlt/);
    expect(baueAuftrag(setup({ wert: "5" }), geo, new Map([...orte, ["k", { flaechen: [], kanten: [], fehlt: 1 }]]), {}).fehlt[0].text).toMatch(/gibt es am Teil nicht mehr/);
  });
  it("rechnet Einheiten um: Nm, W, g-fache, Drehzahl, Dichte", () => {
    expect(last({ art: "kraft", wert: "100", richtung: "-z" })).toMatchObject({ F: [0, 0, -100].map((x) => expect.closeTo(x)) });
    expect(last({ art: "kraft", wert: "F*2", richtung: "x" }, { F: 50 })).toMatchObject({ F: [100, 0, 0] });
    expect(last({ art: "moment", wert: "5", richtung: "x" })).toMatchObject({ M: [5000, 0, 0] });
    expect(last({ art: "gewicht", wert: "", richtung: "-z" })).toMatchObject({ a: [0, 0, -9810].map((x) => expect.closeTo(x)) });
    expect((last({ art: "drehzahl", wert: "3000", richtung: "z" }) as { omega: number }).omega).toBeCloseTo(314.159, 2);
    expect(last({ art: "leistung", wert: "10" }, {}, { studie: "waerme", lasten: [{ id: "k", art: "leistung", orte: [], wert: "10" }, { id: "l", art: "tfest", orte: [], wert: "20" }] })).toMatchObject({ P: 10000 });
  });
  it("Wärme ohne Ausgang wird vor dem Rechnen gemeldet", () => {
    expect(baueAuftrag(setup({ art: "leistung", wert: "10" }, { studie: "waerme" }), geo, orte, {}).fehlt[0].text).toMatch(/kann nirgends hin/);
  });
  it("steht im Projekt und übersteht Speichern und Öffnen; Unsinn fällt heraus", () => {
    const p = emptyProject(), f = setup({ wert: "100", orte: [{ art: "flaeche", ref: { at: [{ frac: 0.5 }, { frac: 0.5 }, { from: "max", off: 0 }], n: [0, 0, 1] } }] });
    p.model3d = { features: [{ id: "b", type: "base", name: "Grundkörper" } as unknown as Feature3D], parameters: [], material: { name: "", density: null }, fem: f };
    expect(parseProject(serializeProject(p)).model3d?.fem).toEqual(f);
    const q = leseFem({ studie: "quatsch", lager: [{ art: "nix" }, 3, { id: "a", art: "fest", orte: [{ art: "flaeche", ref: null }] }], lasten: "x", netz: null, opt: [] })!;
    expect(q).toMatchObject({ studie: "festigkeit", lager: [{ id: "a", orte: [] }], lasten: [], netz: { stufe: "normal", auto: true }, opt: {} });
    expect(leseFem("x")).toBeUndefined();
  });
  it("Werkstoffe sind vollständig und liegen im sinnvollen Bereich", () => {
    for (const w of FEM_WERKSTOFFE) { expect(w.E, w.name).toBeGreaterThan(100); expect(w.nu).toBeLessThan(0.5); expect(w.rho).toBeGreaterThan(0.5); expect(w.rho).toBeLessThan(12); expect(w.rm, w.name).toBeGreaterThanOrEqual(w.re); }
  });
});

/** ein gerader 10-Knoten-Tetraeder */
function tet(x: Partial<KernErgebnis>): KernErgebnis {
  const E = [[0, 0, 0], [10, 0, 0], [0, 10, 0], [0, 0, 10]], m = (a: number, b: number) => E[a].map((v, i) => (v + E[b][i]) / 2), X = [...E, m(0, 1), m(1, 2), m(0, 2), m(0, 3), m(1, 3), m(2, 3)].flat();
  return { knoten: 10, elemente: 1, X: Float32Array.from(X), tets: Int32Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), tetKoerper: Int32Array.from([0]), tri: Int32Array.from([0, 2, 1, 6, 5, 4, 0, 1, 3, 4, 8, 7, 1, 2, 3, 5, 9, 8, 0, 3, 2, 7, 9, 6]), triTag: Int32Array.from([0, 1, 2, 3]), ...x } as unknown as KernErgebnis;
}
describe("FEM: Auswertung", () => {
  it("Vergleichsspannung, Sicherheit und Hauptspannung bei reinem Zug", () => {
    const S = new Float32Array(60); for (let i = 0; i < 10; i++) S[6 * i] = 117.5;
    const w = findeWerkstoff("Baustahl S235JR")!, f = felder(tet({ U: new Float32Array(30), S }), emptyFem(), [w]), v = (id: string) => minmax(f.find((x) => x.id === id)!.werte()).max;
    expect(v("mises")).toBeCloseTo(117.5, 3); expect(v("sicher")).toBeCloseTo(w.re / 117.5, 3); expect(v("s1")).toBeCloseTo(117.5, 3);
  });
  it("Dauerfestigkeit: rauer hält weniger, schwellend als Oberspannung mehr als wechselnd", () => {
    const w = findeWerkstoff("Baustahl S235JR")!;
    expect(dauerGrenze(w, "wechselnd", 1)).toBeCloseTo(w.fw! * w.rm, 3);
    expect(dauerGrenze(w, "wechselnd", 100)!).toBeLessThan(dauerGrenze(w, "wechselnd", 6)!);
    expect(dauerGrenze(w, "schwellend", 25)!).toBeGreaterThan(dauerGrenze(w, "wechselnd", 25)!);
  });
  it("Zahlen in deutscher Schreibweise", () => { expect(zahl(0)).toBe("0"); expect(zahl(1.2345)).toBe("1,23"); expect(zahl(NaN)).toBe("–"); });
  it("Leichtbau: volle Dichte ergibt den ganzen Körper, das STL hat je Dreieck 50 Byte", () => {
    const n = topoNetz(tet({ dichte: new Float32Array(10).fill(1) }), 0.5);
    expect(n.volumen).toBeCloseTo(1000 / 6, 2); expect(stl(n).length).toBe(84 + 50 * (n.idx.length / 3));
  });
});
