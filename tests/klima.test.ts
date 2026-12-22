import { describe, expect, it } from "vitest";
import { flattenPlan, buildPlan, imageRefs, mergePlans } from "../src/plan/liveDoc";
import { emptyPlanProject } from "../src/plan/model";
import { makeDevice, makePipe } from "../src/plan/elements";
import { parsePlan, serializePlan } from "../src/plan/storage";
import { CHECKS, co2Tons, failures, fromPlan, leakDuty, newProtocol, openPoints, type KlimaProtocol } from "../src/klima/protocol";
import { soundAt, soundDistance, verdict } from "../src/klima/sound";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const filled = (): KlimaProtocol => ({ ...newProtocol(), id: "kp1", title: "AG 1", refrigerant: "R-32", gwp: 675, charge: 1.2, photos: [{ id: "f1", assetId: "img1", text: "Außengerät" }], signCustomer: { name: "Kunde", date: "2026-12-22", assetId: "img2" }, checks: { aussen: "ja", strom: "nein" } });
const withPlan = () => { const p = emptyPlanProject(); p.protocols = [filled()]; return p; };

describe("Montageprotokoll", () => {
  it("leer ist alles offen, nichts ist vorbelegt", () => {
    const p = newProtocol(), o = openPoints(p);
    expect([p.pressure.bar, p.vacuum.value, p.charge, p.gwp, p.length]).toEqual([null, null, null, null, null]);
    expect(o.druck).toHaveLength(4); expect(o.checks).toHaveLength(CHECKS.length); expect(o.blatt).toContain("Unterschrift Kunde");
  });
  it("Dichtheitskontrolle: Grenzen wie beim Umweltbundesamt (R-32 ab 7,41 kg, R-410A ab 2,40 kg, hermetisch doppelt)", () => {
    const d = (gwp: number, charge: number, sealed = false) => leakDuty({ ...newProtocol(), gwp, charge, sealed })!;
    expect(d(675, 7.4).duty).toBe(false); expect(d(675, 7.41)).toMatchObject({ duty: true, months: 12 });
    expect(d(2088, 2.39).duty).toBe(false); expect(d(2088, 2.4).duty).toBe(true); expect(d(675, 14.8, true).duty).toBe(false); expect(d(675, 14.82, true).duty).toBe(true);
    expect(d(2088, 24).months).toBe(6); expect(d(2088, 240).months).toBe(3);
    expect(leakDuty(newProtocol())).toBeNull(); expect(co2Tons({ ...newProtocol(), gwp: 675, charge: 1, added: 0.5 })).toBeCloseTo(1.0125);
  });
  it("Durchgefallenes fällt auf", () => { const p = filled(); p.pressure.tight = "nein"; expect(failures(p)).toEqual(["Druckprobe: nicht dicht", "Nicht erfüllt: Elektrischer Anschluss durch Elektrofachkraft"]); });
  it("Speichern und Öffnen: Protokoll, Fotos und Unterschrift bleiben; fremde Bilder fliegen raus", () => {
    const f = parsePlan(serializePlan({ project: withPlan(), assets: { img1: PNG, img2: PNG, alt: PNG } }));
    expect(f.project.protocols).toEqual([filled()]); expect(Object.keys(f.assets).sort()).toEqual(["img1", "img2"]);
    const kaputt = parsePlan(JSON.stringify({ format: "zeichnungsseite-planung", version: 1, project: { ...withPlan(), protocols: [{ id: "x", charge: "viel", checks: { aussen: "vielleicht" }, photos: [{ assetId: "fehlt" }] }, 7] }, assets: {} }));
    expect(kaputt.project.protocols).toHaveLength(1); expect(kaputt.project.protocols![0]).toMatchObject({ charge: null, checks: {}, photos: [], signTech: null });
    expect(parsePlan(serializePlan({ project: emptyPlanProject(), assets: {} })).project.protocols).toBeUndefined();
  });
  it("gemeinsamer Raum: zwei Personen füllen gleichzeitig verschiedene Schritte aus", () => {
    const p = withPlan(), ord = new Map<string, number>(), a = flattenPlan(p, ord);
    expect(imageRefs(p)).toEqual(new Set(["img1", "img2"])); expect(buildPlan(a)!.protocols).toEqual([filled()]);
    const other = flattenPlan({ ...p, protocols: [{ ...filled(), note: "von B" }] }, ord);
    a.set("kv:kp1:charge", { p: "kp1", v: 2 }); a.set("kv:kp1:note", other.get("kv:kp1:note")!);
    expect(buildPlan(a)!.protocols![0]).toMatchObject({ charge: 2, note: "von B" });
    const m = mergePlans(p, { ...p, protocols: [{ ...filled(), note: "neu" }] }); expect(m.project.protocols![0].note).toBe("neu");
  });
  it("aus dem Plan: Geräte am Kältenetz und die gezeichnete Länge, sonst nichts", () => {
    const p = emptyPlanProject(), g = p.pages[0], ag = makeDevice({ x: 0, y: 0 }, "aussengeraet", "AG 1"), wg = makeDevice({ x: 6000, y: 0 }, "wandgeraet", "WG 1"), fremd = makeDevice({ x: 0, y: 9000 }, "wandgeraet", "WG 9");
    const s = makePipe([{ x: 0, y: 0 }, { x: 6000, y: 0 }], "kaelte-saug"); s.deviceId = ag.id; s.endDeviceId = wg.id; s.dimension = "3/8";
    g.elements.push(ag, wg, fremd, s);
    const r = fromPlan(g, ag.id)!;
    expect(r.units.map((u) => [u.role, u.place, u.serial])).toEqual([["aussen", "AG 1", ""], ["innen", "WG 1", ""]]); expect(r.length).toBe(6); expect(r.size).toBe("3/8");
    g.calibration = null; expect(fromPlan(g, ag.id)!.length).toBeNull();
  });
});

describe("Schall am Außengerät", () => {
  const s = { lw: 60, place: "frei", tone: "hoerbar", zone: "WA" } as const;
  it("Abstände wie in der Tabelle des LAI-Leitfadens (60 dB: 5,9 / 10,9 / 19,7 m), nie darunter", () => {
    for (const [zone, m] of [["MI", 5.9], ["WA", 10.9], ["WR", 19.7]] as const) { const d = soundDistance({ ...s, zone }); expect(d).toBeGreaterThanOrEqual(m); expect(d).toBeLessThan(m * 1.1); }
    for (const [lw, m] of [[48, 2.2], [54, 5.2], [66, 22.2]]) expect(soundDistance({ ...s, lw })).toBeGreaterThanOrEqual(m);
  });
  it("Zuschläge und doppelter Abstand", () => { const a = soundAt({ ...s, distance: 5 }); expect(soundAt({ ...s, distance: 10 })).toBeCloseTo(a - 6.02, 1); expect(soundAt({ ...s, place: "ecke", distance: 5 })).toBeCloseTo(a + 6); expect(soundAt({ ...s, tone: "leise", distance: 5 })).toBeCloseTo(a - 3); });
  it("Urteil passt zur angezeigten Zahl und zum nötigen Abstand", () => {
    const d = verdict({ ...s, distance: 3 }).need; expect(verdict({ ...s, distance: d }).level).toBe("gut"); expect(verdict({ ...s, distance: 3 }).level).toBe("zulaut"); expect(verdict({ ...s, distance: 8 }).level).toBe("knapp");
  });
});
