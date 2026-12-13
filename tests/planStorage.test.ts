import { describe, expect, it } from "vitest";
import { emptyPlanProject } from "../src/plan/model";
import { makeDuct, makeFitting, makePipe } from "../src/plan/elements";
import { parsePlan, serializePlan } from "../src/plan/storage";
import { planIssues } from "../src/plan/issues";

describe("Planung: Leitungen speichern", () => {
  it("speichert Rohr, Kanal und Formteil ohne Verlust und ohne Ergänzungen", () => {
    const p = emptyPlanProject();
    const pipe = makePipe([{ x: 0, y: 0 }, { x: 1000, y: 0 }], "kondensat");
    pipe.diameter = 22;
    pipe.heights.start = 2800;
    pipe.heights.end = 0;
    const duct = makeDuct([{ x: 0, y: 500 }, { x: 3000, y: 500 }], "abluft", "round");
    const fit = makeFitting({ x: 100, y: 500 }, "bogen", "abluft");
    p.pages[0].elements.push(pipe, duct, fit);
    const back = parsePlan(serializePlan({ project: p, assets: {} }));
    const [a, b, c] = back.project.pages[0].elements;
    expect(a).toEqual(pipe);
    expect(b).toEqual(duct);
    expect(c).toEqual(fit);
    expect(b.type === "duct" && b.diameter).toBe(null); // bleibt offen
  });
  it("weist auf offene Maße und Höhen hin", () => {
    const p = emptyPlanProject();
    p.pages[0].elements.push(makePipe([{ x: 0, y: 0 }, { x: 1, y: 0 }], "kaelte-saug"));
    const t = planIssues(p, p.pages[0]).map((i) => i.text).join(" | ");
    expect(t).toContain("1 Leitung ohne Maß");
    expect(t).toContain("ohne Höhenangabe");
  });
});

import { legendEntries, makeDevice, nextDeviceLabel } from "../src/plan/elements";
describe("Planung: Geräte", () => {
  it("vergibt fortlaufende Bezeichnungen und speichert Verbindungen", () => {
    const p = emptyPlanProject();
    const els = p.pages[0].elements;
    const d1 = makeDevice({ x: 0, y: 0 }, "wandgeraet", nextDeviceLabel(els, "wandgeraet"));
    els.push(d1);
    expect(d1.label).toBe("WG 1");
    expect(nextDeviceLabel(els, "wandgeraet")).toBe("WG 2");
    const k = makePipe([{ x: 0, y: 0 }, { x: 0, y: -500 }], "kondensat");
    k.deviceId = d1.id;
    els.push(k);
    const back = parsePlan(serializePlan({ project: p, assets: {} })).project.pages[0].elements;
    expect(back[0]).toEqual(d1);
    expect(back[1]).toEqual(k);
    expect(planIssues(back.length ? { ...p, pages: [{ ...p.pages[0], elements: back }] } : p, { ...p.pages[0], elements: back }).some((i) => i.text.includes("Kondensat"))).toBe(false);
  });
  it("entfernt Verbindungen zu fehlenden Geräten beim Öffnen", () => {
    const p = emptyPlanProject();
    const k = makePipe([{ x: 0, y: 0 }, { x: 1, y: 0 }], "kondensat");
    k.deviceId = "gibt-es-nicht";
    p.pages[0].elements.push(k);
    const back = parsePlan(serializePlan({ project: p, assets: {} })).project.pages[0].elements[0];
    expect(back.type === "pipe" && back.deviceId).toBe(null);
  });
  it("Legende listet jede verwendete Art einmal", () => {
    const els = [makePipe([{ x: 0, y: 0 }, { x: 1, y: 0 }], "kondensat"), makePipe([{ x: 0, y: 0 }, { x: 1, y: 0 }], "kondensat"), makeDevice({ x: 0, y: 0 }, "aussengeraet", "AG 1")];
    expect(legendEntries(els).map((e) => e.text)).toEqual(["Kondensatleitung (KON)", "Außengerät (AG)"]);
  });
});
