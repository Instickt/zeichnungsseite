import { describe, expect, it } from "vitest";
import { emptyHouse, parse, serialize, type House, type Item, type Step, type Wall } from "../src/gebaeude/model";
import { CATALOG } from "../src/gebaeude/catalog";
import { Kit } from "../src/gebaeude/kit";
import { floorHoles, inRoom, level, roofLight, roofPartAt, terrain } from "../src/gebaeude/geo";
import { setbacks, setbackChecks, crossing, plotOf } from "../src/gebaeude/setback";
import { klasse, ruleChecks } from "../src/gebaeude/rules";
import { mu, slabFor, snowGround, staticChecks } from "../src/gebaeude/statics";
import { classOf, energy, energyChecks } from "../src/gebaeude/energy";
import { flowChecks, line, machineChecks, trial, ways, workTime } from "../src/gebaeude/factory";
import { isStation, MACHINES } from "../src/gebaeude/machines";
import { offerPositions } from "../src/gebaeude/toOffer";
import { arcOf, bendWall, fitRoof } from "../src/gebaeude/ops";
import { quantities } from "../src/gebaeude/quant";

let n = 0;
const wall = (h: House, ax: number, ay: number, bx: number, by: number, t = 300, type = "frei", storey = h.storeys[0].id): Wall => { const w: Wall = { id: `w${n++}`, storey, a: { x: ax, y: ay }, b: { x: bx, y: by }, t, type }; h.walls.push(w); return w; };
const box = (W = 10000, D = 8000): House => { const h = emptyHouse(); wall(h, 0, 0, W, 0); wall(h, W, 0, W, D); wall(h, W, D, 0, D); wall(h, 0, D, 0, 0); return h; };
const item = (h: House, def: string, x: number, y: number, storey = h.storeys[0].id): Item => { const d = CATALOG.get(def)!, i: Item = { id: `i${n++}`, storey, def, x, y, rot: 0, z: d.z, w: d.w, d: d.d, h: d.h }; h.items.push(i); return i; };
const step = (o: Partial<Step>): Step => ({ id: `s${n++}`, name: "Platz", cycle: 60, n: 1, men: 1, avail: 100, good: 100, setup: 0, buffer: 5, ...o });
const plot = (h: House, m: number) => { h.zones.push({ id: "g1", type: "grundstueck", pts: [{ x: -m, y: -m }, { x: 10000 + m, y: -m }, { x: 10000 + m, y: 8000 + m }, { x: -m, y: 8000 + m }], mat: "rasen", roads: [], roadW: 6000 } as never); };

describe("Fertigung", () => {
  const flow = (...S: Partial<Step>[]) => ({ ...emptyHouse().flow, demand: 400, shifts: 1, hours: 8, brk: 45, lot: 100, steps: S.map(step) });
  it("rechnet Kundentakt, Engpass und Stückzahl", () => {
    const f = flow({ cycle: 30 }, { cycle: 80, name: "Eng" }, { cycle: 50 }), L = line(f)!;
    expect(workTime(f)).toBe(8 * 3600 - 45 * 60); expect(L.takt).toBeCloseTo(26100 / 400, 6);
    expect(L.neck).toBe(1); expect(L.out).toBe(Math.floor(26100 / 80)); expect(L.enough).toBe(false); expect(L.st[1].need).toBe(2);
  });
  it("berücksichtigt Verfügbarkeit, Ausschuss dahinter, Rüsten und mehrere Plätze", () => {
    const L = line(flow({ cycle: 60, avail: 80, setup: 10, n: 2 }, { cycle: 10, good: 90 }))!;
    expect(L.st[0].t).toBeCloseTo(66, 6); expect(L.st[0].eff).toBeCloseTo(66 / (2 * 0.8 * 0.9), 6); expect(L.yield).toBeCloseTo(0.9, 6);
  });
  it("spielt auch sehr schnelle Takte bis zum Feierabend durch", () => {
    const f = { ...flow({ cycle: 0.5 }, { cycle: 0.4 }), demand: 40000 }, L = line(f)!, t = trial(f)!; expect(L.out).toBe(52200);
    expect(t.out).toBeGreaterThan(L.out * 0.99); expect(t.out).toBeLessThanOrEqual(L.out); expect(t.busy[0]).toBeGreaterThan(0.99); expect(flowChecks({ ...emptyHouse(), flow: f }, []).some((c) => c.level === "warn" && c.title.startsWith("Probetag"))).toBe(false);
  });
  it("kommt beim Probetag auf dieselbe Größenordnung und nie auf mehr", () => {
    for (const f of [flow({ cycle: 30 }, { cycle: 80 }, { cycle: 50 }), flow({ cycle: 55, avail: 90, good: 98 }, { cycle: 100, n: 2, avail: 92 }, { cycle: 40, good: 97 })]) { const L = line(f)!, t = trial(f)!; expect(t.out).toBeLessThanOrEqual(L.out * 1.04); expect(t.out).toBeGreaterThan(L.out * 0.85); expect(Math.max(...t.busy)).toBeLessThanOrEqual(1.0001); }
  });
  it("misst Wege durch das Tor und meldet, wenn keiner frei ist", () => {
    const h = box(20000, 10000), a = item(h, "bandsaege", 3000, 5000), b = item(h, "cnc", 16000, 5000); wall(h, 10000, 0, 10000, 10000, 200);
    h.flow.steps = [step({ item: a.id }), step({ item: b.id })]; expect(ways(h)[0]).toBeNaN();
    h.openings.push({ id: "o1", wall: h.walls.at(-1)!.id, kind: "tuer", style: "tor", s: 5000, w: 3000, h: 3000, sill: 0 } as never); const w = ways(h)[0]; expect(w).toBeGreaterThan(8); expect(w).toBeLessThan(20);
    expect(flowChecks(h, ways(h)).some((c) => c.title.startsWith("Kein Weg"))).toBe(false);
  });
  it("prüft Abstände, Schutzzaun und Raumhöhe an Maschinen", () => {
    const h = box(20000, 10000); item(h, "stanze", 4000, 5000); const q = item(h, "cnc", 0, 5000); q.x = 4000 + 900 + 1400 + 300; const C = machineChecks(h);
    expect(C.some((c) => c.law === "ASR A1.8" && c.level === "warn")).toBe(true); expect(C.some((c) => c.title === "Noch kein Schutzzaun")).toBe(true); expect(C.some((c) => c.title.includes("zu hoch"))).toBe(true);
  });
  it("hat zu jeder Maschine ein Aussehen mit gültigen Maßen", () => {
    for (const id of Object.keys(MACHINES)) { const d = CATALOG.get(id); expect(d, id).toBeTruthy(); const k = new Kit(d!.c); d!.build(k, d!); expect(k.ops.length, id).toBeGreaterThan(1); expect(JSON.stringify(k.ops), id).not.toMatch(/null/); }
    expect(isStation("foerderband")).toBe(false);
  });
});

describe("Baurecht", () => {
  it("rechnet Abstandsflächen mit Mindesttiefe und meldet die Grenze", () => {
    const h = box(); const S = setbacks(h); expect(S.length).toBeGreaterThanOrEqual(4); for (const s of S) expect(s.depth).toBeGreaterThanOrEqual(2500);
    plot(h, 2000); expect(crossing(setbacks(h), plotOf(h)!).filter((x) => x.over).length).toBeGreaterThan(0); h.zones = []; plot(h, 9000); expect(crossing(setbacks(h), plotOf(h)!).filter((x) => x.over)).toHaveLength(0); expect(setbackChecks(h).length).toBeGreaterThan(0);
  });
  it("erkennt die Gebäudeklasse und das Hochhaus", () => {
    const h = box(); expect(klasse(h).gk).toBeLessThanOrEqual(3); const g = h.storeys[0]; for (let i = 1; i < 12; i++) { const id = `s${i}`; h.storeys.push({ ...g, id, name: `${i}. OG` }); for (const w of h.walls.filter((x) => x.storey === g.id)) h.walls.push({ ...w, id: `${w.id}-${i}`, storey: id }); }
    const k = klasse(h); expect(k.tower).toBe(true); expect(k.gk).toBe(5); expect(ruleChecks(h).some((c) => /[Hh]ochhaus/.test(c.title + c.text))).toBe(true);
  });
  it("öffnet den Schacht nur, wo der Aufzug auch oben hält", () => {
    const h = box(), g = h.storeys[0]; h.storeys.push({ ...g, id: "og", name: "OG" }); item(h, "aufzug", 5000, 4000); expect(floorHoles(h, "og")).toHaveLength(0); item(h, "aufzug", 5000, 4000, "og"); expect(floorHoles(h, "og")).toHaveLength(1);
  });
});

describe("Dachfenster", () => {
  it("zählen nur für den Raum darunter", () => {
    const h = box(), id = h.storeys[0].id; wall(h, 5000, 0, 5000, 8000); const roof = { ...fitRoof(h, id, "sattel")!, storey: id }; h.roofs = [roof];
    roof.parts = [{ id: "p", kind: "fenster", face: 0, u: -3000, v: -2500, w: 1000, h: 2000 }]; const at = roofPartAt(roof, roof.parts[0])!, R = level(h, id).rooms; expect(R).toHaveLength(2);
    expect(R.map((r) => roofLight(h, id, r)).sort()).toEqual([0, 2]); expect(roofLight(h, id, R.find((r) => inRoom(r, at))!)).toBe(2);
    roof.parts[0].kind = "pv"; expect(R.map((r) => roofLight(h, id, r))).toEqual([0, 0]);
  });
});

describe("Statik und Energie", () => {
  it("rechnet Schnee, Dachbeiwert und Deckendicke", () => { const h = box(); h.site.snow = "2"; h.site.sk = 0; expect(snowGround(h)).toBeCloseTo(0.85, 6); expect(mu(30)).toBe(0.8); expect(mu(45)).toBeCloseTo(0.4, 6); expect(mu(60)).toBe(0); expect(slabFor(4000)).toBe(160); expect(slabFor(7000)).toBeGreaterThan(280); });
  it("meldet zu große Spannweiten", () => { const big = box(20000, 14000); big.storeys.push({ ...big.storeys[0], id: "og" }); for (const w of [...big.walls]) big.walls.push({ ...w, id: `${w.id}o`, storey: "og" }); expect(staticChecks(big).some((c) => c.level === "warn")).toBe(true); });
  it("vergleicht die Hülle mit dem Referenzgebäude", () => {
    const h = box(), e = energy(h)!; expect(e.parts.map((p) => p.name)).toEqual(expect.arrayContaining(["Bodenplatte", "Oberste Decke"])); expect(e.A).toBeGreaterThan(200); expect(e.Qh).toBeGreaterThan(0); expect(energy(h, "gas")!.qe).toBeGreaterThan(energy(h, "wp-luft")!.qe); expect(energyChecks(h).length).toBeGreaterThan(0); expect(energy(emptyHouse())).toBeNull(); expect([classOf(20), classOf(74), classOf(400)]).toEqual(["A+", "B", "H"]);
  });
});

describe("Gelände und runde Wände", () => {
  it("fällt am Hang in die richtige Richtung", () => { const h = box(); h.slope = { pct: 10, dir: 0 }; const T = terrain(h); expect(T({ x: 20000, y: 4000 }) - T({ x: 0, y: 4000 })).toBeCloseTo(-2000, -2); });
  it("lässt Innenwände bis zur Rundung laufen, damit die Räume getrennt bleiben", () => {
    const h = box(); wall(h, 5000, 0, 5000, 8000); const w = h.walls[0], end = () => h.walls.filter((x) => x.a.x === 5000 && x.b.x === 5000).flatMap((x) => [x.a.y, x.b.y]).sort((a, b) => a - b); expect(level(h, h.ground).rooms.length).toBe(2);
    let ids = bendWall(h, new Set([w.id]), -1200); expect(level(h, h.ground).rooms.length).toBe(2); expect(end()[0]).toBeLessThan(-1100); ids = bendWall(h, new Set(ids), 900); expect(level(h, h.ground).rooms.length).toBe(2); expect(end()[0]).toBeGreaterThan(800); bendWall(h, new Set(ids), 0); expect(level(h, h.ground).rooms.length).toBe(2); expect(end()).toEqual([0, 8000]);
  });
  it("schließt Räume auch mit runder Wand und speichert alles", () => {
    const h = box(); const before = level(h, h.ground).rooms[0].area; const ids = bendWall(h, new Set([h.walls[1].id]), 2000); expect(ids.length).toBeGreaterThan(3); expect(arcOf(h, new Set(ids))!.sag).toBeCloseTo(2000, 0); expect(Math.abs(level(h, h.ground).rooms[0].area - before)).toBeGreaterThan(5);
    h.flow.steps = [step({ name: "Sägen" })]; h.site.land = "BY"; const r = parse(serialize({ house: h, assets: {} })).house; expect(r.walls.filter((w) => w.arc).length).toBe(ids.length); expect(r.flow.steps[0].name).toBe("Sägen"); expect(r.site.land).toBe("BY");
  });
});

describe("Angebot aus den Mengen", () => {
  it("übernimmt jede Zeile mit Überschrift und lässt fehlende Preise leer", () => {
    const rows = quantities(box()); const P = offerPositions({ newPos: (vat: unknown, kind = "artikel") => ({ kind, vat }) } as never, rows, { liste: [], gepflegt: true, konto: "", neu: [], weg: [] }, {}, 19 as never);
    expect(P.length).toBe(rows.length + new Set(rows.map((r) => r.group)).size); expect(P.some((p) => p.price === null)).toBe(true);
  });
});
