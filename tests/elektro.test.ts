import { describe, expect, it } from "vitest";
import { current, dropPercent, faultCurrent, groupFactor, iz, luminaires, sizeCable, tempFactor } from "../src/elektro/calc";
import { bom } from "../src/elektro/circuits";
import { halle, haus } from "../src/elektro/examples";
import { KIND, need, minCircuits } from "../src/elektro/model";
import { outfit } from "../src/elektro/outfit";
import { boxOf } from "../src/elektro/model";
import { siteOf } from "../src/elektro/site";
import { dataOf, planOf, settle } from "../src/elektro/store";
import { snapTo } from "../src/elektro/place";
import { elView, lanesOf } from "../src/elektro/draw";
import { electroPlans } from "../src/elektro/sheets";
import { bonding, feederOf, protective, targetOf, yearly } from "../src/elektro/feeder";
import { needsOf } from "../src/shop/needs";
import { computeBom } from "../src/plan/bom";
import { buildPlan, flattenPlan } from "../src/plan/liveDoc";
import { parsePlan, serializePlan } from "../src/plan/storage";

describe("Kabel berechnen", () => {
  it("trifft die Längen aus der ABB-Tabelle 11 (3 % Spannungsfall, 400 V, 16 A)", () => {
    for (const [a, l] of [[1.5, 34], [2.5, 56]]) { expect(dropPercent(16, l, a, 3)).toBeLessThanOrEqual(3.03); expect(dropPercent(16, l + 1, a, 3)).toBeGreaterThan(3); }
  });
  it("trifft die Längen aus der ABB-Tabelle 13 (B16 löst aus, Zv = 300 mΩ)", () => {
    for (const [a, l] of [[1.5, 82], [2.5, 137]]) { expect(faultCurrent(l, a, 0.3)).toBeGreaterThanOrEqual(79.8); expect(faultCurrent(l + 2, a, 0.3)).toBeLessThan(80); }
  });
  it("Tabellenwerte und Faktoren", () => {
    expect(iz("C", 2.5, 1)).toBe(29); expect(iz("B2", 1.5, 3)).toBe(16); expect(groupFactor(3)).toBe(0.7); expect(groupFactor(7)).toBe(0.52); expect(tempFactor(25)).toBe(1); expect(tempFactor(30)).toBeCloseTo(0.943, 3);
  });
  it("Ströme", () => { expect(current(2300, 1)).toBeCloseTo(10); expect(current(11000, 3)).toBeCloseTo(15.88, 2); });
  const base = { phases: 1 as const, length: 12, verlegeart: "C" as const, grouped: 1, temp: 25, curve: "B" as const, zv: 0.3, fuse: 16, watt: null };
  it("kurz und einzeln reicht 1,5 mm², gebündelt oder lang wird es dicker", () => {
    expect(sizeCable(base)).toMatchObject({ ok: true, section: 1.5 });
    expect(sizeCable({ ...base, grouped: 3 })).toMatchObject({ section: 2.5, reason: "belastbarkeit" });
    expect(sizeCable({ ...base, length: 26 })).toMatchObject({ section: 2.5, reason: "spannungsfall" });
    expect(sizeCable({ ...base, length: 90, curve: "C", watt: 200 })).toMatchObject({ reason: "abschaltung" });
    expect(sizeCable({ ...base, length: 900 }).ok).toBe(false);
  });
  it("maximale Länge ist wirklich die Grenze", () => {
    const m = sizeCable(base).maxLength;
    expect(sizeCable({ ...base, length: m - 0.1 }).section).toBe(1.5); expect(sizeCable({ ...base, length: m + 0.1 }).section).toBe(2.5);
  });
  it("Leuchten: 960 m² mit 300 lx", () => { const n = luminaires(300, 24, 40, 20000, 0.85, 0.8); expect(n.rows * n.cols).toBeGreaterThanOrEqual(n.need); expect(n.lux).toBeGreaterThanOrEqual(300); expect(n.lux).toBeLessThan(360); });
});

describe("Ausstattung", () => {
  it("setzt genau die geforderte Zahl", () => {
    const s = siteOf(haus().pages[0]);
    for (const r of s.rooms) for (const l of [1, 2, 3] as const) {
      const d = outfit(s, r, l), n = need(r, l);
      expect(d.reduce((x, y) => x + (KIND[y.kind].sockets ?? 0), 0), `${r.name} ${l}`).toBeGreaterThanOrEqual(n.sockets + n.media);
      expect(d.filter((x) => KIND[x.kind].role === "licht").length).toBe(n.light);
      const b = boxOf(r.pts); for (const x of d) { expect(x.at.x).toBeGreaterThanOrEqual(b.x - 1); expect(x.at.x).toBeLessThanOrEqual(b.x + b.w + 1); expect(x.at.y).toBeGreaterThanOrEqual(b.y - 1); expect(x.at.y).toBeLessThanOrEqual(b.y + b.h + 1); }
    }
  });
  it("Stromkreise nach Fläche", () => expect([50, 51, 100, 120, 130].map(minCircuits)).toEqual([3, 4, 5, 6, 7]));
});

for (const [name, make] of [["Haus", haus], ["Halle", halle]] as const) describe(name, () => {
  const p = planOf(make().pages[0])!;
  it("jedes Bauteil mit Strom hängt an genau einem Kreis und ist verlegt", () => {
    for (const d of p.site.devs) if (!/daten|verteiler/.test(KIND[d.kind].role)) expect(p.circuits.filter((c) => c.route.branches.some((b) => b.dev === d.id)).length, d.id).toBe(1);
    for (const c of p.circuits) for (const b of c.route.branches) for (let i = 1; i < b.pts.length; i++) expect(Math.min(Math.abs(b.pts[i].x - b.pts[i - 1].x), Math.abs(b.pts[i].y - b.pts[i - 1].y)) < 0.01).toBe(true);
  });
  it("alle Kabel passen", () => expect(p.circuits.filter((c) => !c.cable.ok).map((c) => `${c.id} ${c.name} ${c.route.far} ${c.cable.reason}`)).toEqual([]));
  it("Verteiler: Reihen voll belegt, höchstens 6 Kreise je FI, 20 % Reserve", () => {
    const w = p.rows[0].reduce((s, m) => s + m.te, 0);
    for (const r of p.rows) expect(r.reduce((s, m) => s + m.te, 0)).toBe(w);
    expect(p.free).toBeGreaterThanOrEqual(0.2);
    expect(p.rows.flat().filter((m) => m.circuit).length).toBe(p.circuits.length);
    for (const f of new Set(p.circuits.map((c) => c.rcd))) if (f.startsWith("FI")) expect(p.circuits.filter((c) => c.rcd === f).length).toBeLessThanOrEqual(6);
  });
  it("Lasten halbwegs gleich verteilt, Stückliste vollständig", () => { expect(Math.max(...p.load.l) / Math.min(...p.load.l)).toBeLessThan(1.2); expect(bom(p).some((r) => r.group === "Kabel" && r.qty > 20)).toBe(true); });
});

for (const [name, make] of [["Haus", haus], ["Halle", halle]] as const) describe(`${name} im Projekt`, () => {
  const plan = (p: ReturnType<typeof make>) => planOf(p.pages[0])!.circuits.map((c) => [c.id, c.name, c.cableName, c.route.far, c.cable.fuse]);
  it("Speichern und Öffnen ändert nichts", () => {
    const p = make(), q = parsePlan(serializePlan({ project: p } as Parameters<typeof serializePlan>[0])).project;
    expect(q.pages[0].electro).toEqual(p.pages[0].electro);
    expect(q.pages[0].elements.filter((e) => e.type === "edev")).toEqual(p.pages[0].elements.filter((e) => e.type === "edev"));
    expect(plan(q)).toEqual(plan(p));
  });
  it("gemeinsames Arbeiten überträgt alles", () => {
    const p = make(), q = buildPlan(flattenPlan(p, new Map() as never))!;
    const el = (x: typeof p) => { const e = x.pages[0].electro!; return { ...e, rooms: [...e.rooms].sort((a, b) => (a.id < b.id ? -1 : 1)) }; };
    expect(el(q)).toEqual(el(p)); expect(plan(q).sort()).toEqual(plan(p).sort());
  });
  it("Nummern bleiben, wenn etwas dazukommt oder wegfällt", () => {
    const p = make(), g = p.pages[0], nos = () => new Map(g.elements.flatMap((e) => (e.type === "edev" && e.circuit ? [[e.id, e.circuit]] : []))); settle(g); const old = nos();
    const s = g.elements.find((e) => e.type === "edev" && e.kind.startsWith("steckdose"))!; g.elements = g.elements.filter((e) => e !== s);
    g.elements.push({ id: "neu", type: "edev", kind: "geraet", name: "Neu", at: { ...(s as { at: { x: number; y: number } }).at }, watt: 2000 }); g.elements = [...g.elements]; settle(g);
    const now = nos(); for (const [id, n] of old) if (id !== s.id) expect(now.get(id)).toBe(n);
    expect([...old.values()]).not.toContain(now.get("neu"));
  });
  it("Stückliste und PDF bekommen Bauteile, Verteiler und Kabel", () => {
    const p = make(), b = computeBom(p), text = JSON.stringify(b);
    expect(b.some((r) => /NYM-J/.test(r.text + r.spec) && (r.qty ?? 0) > 0)).toBe(true); expect(text).toMatch(/Steckdose/); expect(text).toMatch(/Leitungsschutz|FI/);
    expect(electroPlans(p)).toHaveLength(1); expect(lanesOf(planOf(p.pages[0])!).size).toBeGreaterThan(0); expect(elView(p.pages[0])!.byDev.size).toBeGreaterThan(0);
  });
});

describe("Räume und Setzen", () => {
  it("erkennt die Räume zwischen den Wänden", () => expect(dataOf(haus().pages[0])!.site.rooms.map((r) => r.name).sort()).toEqual(["Bad", "Büro", "Flur", "Küche", "Schlafen", "Technik", "Wohnen"]));
  it("Steckdose rastet an der Wand ein, Leuchte bleibt im Raum", () => {
    const s = siteOf(haus().pages[0]), r = s.rooms.find((x) => x.name === "Wohnen")!, b = boxOf(r.pts), p = { x: b.x + b.w * 0.4, y: b.y + 260 };
    const w = snapTo(s, "steckdose2", p); expect(w.room).toBe(r.id); expect(w.dir).toBeDefined(); expect(Math.abs(w.at.y - b.y)).toBeLessThan(60);
    const l = snapTo(s, "leuchte", { x: b.x + b.w / 2, y: b.y + b.h / 2 }); expect(l.room).toBe(r.id); expect(l.dir).toBeUndefined();
  });
  it("Wohnung: so viele Kreise, wie die Fläche verlangt, und kein Raum bleibt als Rest übrig", () => {
    const p = planOf(haus().pages[0])!, m2 = p.site.rooms.reduce((a, r) => a + r.pts.reduce((q, u, i) => { const v = r.pts[(i + 1) % r.pts.length]; return q + u.x * v.y - v.x * u.y; }, 0) / 2e6, 0);
    expect(p.circuits.filter((c) => c.role === "licht" || c.role === "steckdose").length).toBeGreaterThanOrEqual(minCircuits(Math.abs(m2)));
  });
});

describe("Zuleitung, Einspeisung, Messen", () => {
  it("Schutzleiter und Potentialausgleich", () => { expect([10, 16, 25, 35, 50, 95].map(protective)).toEqual([10, 16, 16, 16, 25, 50]); expect([4, 16, 25, 35, 95].map(bonding)).toEqual([6, 10, 16, 25, 25]); });
  it("zu dünne Zuleitung wird gemeldet und der richtige Querschnitt genannt", () => {
    const p = haus(), b = p.pages[0].electro!.basis; expect(feederOf(planOf(p.pages[0])!)).toMatchObject({ ok: true, breaking: 6 });
    b.feederSection = 10; b.feederFuse = 80; const q = planOf(p.pages[0])!; expect(feederOf(q)).toMatchObject({ ok: false, need: 16 }); expect(q.checks.some((c) => c.level === "fehler" && /Zuleitung zu dünn/.test(c.title))).toBe(true);
  });
  it("PV und Speicher zählen nicht als Verbraucher, bekommen aber Kabel und Sicherung", () => {
    const p = haus(), g = p.pages[0], a = planOf(g)!, at = a.board.at; g.elements = [...g.elements, { id: "pv", type: "edev", kind: "pv", at: { x: at.x, y: at.y - 900 } }, { id: "sp", type: "edev", kind: "speicher", at: { x: at.x, y: at.y - 1500 }, phases: 1, watt: 5000 }]; settle(g);
    const q = planOf(g)!, c = q.circuits.find((x) => x.devs[0].id === "pv")!; expect(q.load).toEqual(a.load); expect(q.source).toBe(15000); expect(c.cable.fuse).toBe(16); expect(c.cable.ok).toBe(true);
    expect(q.checks.filter((x) => /4,6 kW|Einspeisung/.test(x.title))).toHaveLength(2); expect(q.rows.flat().filter((m) => m.kind === "ls")).toHaveLength(q.circuits.length);
  });
  it("Stromkosten erst mit eigenen Angaben", () => { const p = haus(), b = p.pages[0].electro!.basis; expect(yearly(planOf(p.pages[0])!)).toBeNull(); b.hours = 1000; b.price = 0.3; const y = yearly(planOf(p.pages[0])!)!; expect(y.euro).toBeCloseTo(y.kwh * 0.3); expect(parsePlan(serializePlan({ project: p } as Parameters<typeof serializePlan>[0])).project.pages[0].electro!.basis).toEqual(b); });
  it("Messziel: jeder gerechnete Kreis liegt unter dem erlaubten Wert", () => { for (const c of planOf(halle().pages[0])!.circuits) { const t = targetOf(c); expect(t.zcalc).toBeLessThan(t.zmax); if (c.cable.fuse === 16 && c.cable.curve === "B") expect(t.zmax).toBeCloseTo(2.875); } });
  it("Erdkabel und Netzwerk in der Stückliste, NYM im Warenkorb", () => {
    const p = haus(), g = p.pages[0], w = planOf(g)!.circuits.find((c) => c.devs[0].kind === "wallbox")!; g.electro!.circuits[w.no] = { cable: "NYY-J" }; const t = computeBom(p).map((r) => `${r.text} ${r.spec}`);
    expect(t.some((x) => /NYY-J 5×2,5/.test(x))).toBe(true); expect(t.some((x) => /Netzwerkkabel Cat 7/.test(x))).toBe(true);
    const n = needsOf(p).items; expect(n.find((x) => x.what?.type === "power" && x.what.cores === "3x2.5")!.qty).toBeGreaterThan(50); expect(n.some((x) => /Schutzschalter|Steckdose/.test(x.text))).toBe(false);
  });
});
