import { describe, expect, it } from "vitest";
import { mergeDevs, sig, type HouseOut, type PlanOut } from "../src/houseBridge";
import { houseOut, applyDevs as toHouse, defFor, devsOf as houseDevs } from "../src/gebaeude/linkOut";
import { applyDevs, devsOf, dressProject } from "../src/plan/houseLink";
import { PlanEditor } from "../src/plan/editor";
import { emptyPlanProject, type Device } from "../src/plan/model";
import { parsePlan, serializePlan } from "../src/plan/storage";
import { packPart, openPart } from "../src/plan/ownPart";
import { packTriangles } from "../src/ownPartMesh";
import { familyHouse as buildHouse } from "../src/gebaeude/templates";
import { DEVICE_KIND } from "../src/plan/elements";

const start = () => { const h = buildHouse(), o = { ...houseOut(h, {}), at: 1 } as HouseOut, p = emptyPlanProject(); dressProject(p, o); applyDevs(p, h.id, structuredClone(o.devs), [], [], new Map()); return { h, o, p }; };
describe("Gebäude im Leitungsplan", () => {
  it("legt je Geschoss ein Blatt mit Wänden, Öffnungen und Decke an", () => {
    const { h, o, p } = start(), pages = p.pages.filter((g) => g.house); expect(pages.map((g) => g.house!.storey)).toEqual(h.storeys.map((s) => s.id));
    const g = pages[0], n = (t: string) => g.elements.filter((e) => e.type === t).length; expect(n("wall")).toBe(o.walls.filter((w) => w.storey === h.storeys[0].id).length); expect(n("opening")).toBeGreaterThan(5); expect(n("ceiling")).toBeGreaterThan(0); expect(g.layers.gebaeude.locked).toBe(true);
  });
  it("Speichern und Öffnen behält alles", () => { const { p } = start(), q = parsePlan(serializePlan({ project: p, assets: {} })).project; expect(q.pages.map((g) => [g.house, g.elements.length])).toEqual(p.pages.map((g) => [g.house, g.elements.length])); });
  it("Geräte kommen unverändert zurück", () => { const { h, o, p } = start(), pages = p.pages.filter((g) => g.house), known = new Map(o.devs.map((d) => [d.id, d])), back = devsOf(pages, known); expect(back.map((d) => sig({ ...d, label: "" })).sort()).toEqual(houseDevs(h).map((d) => sig({ ...d, label: "" })).sort()); });
  it("Gerät aus dem Plan steht im Haus, gelöschtes verschwindet", () => {
    const { h, o, p } = start(), g = p.pages.find((x) => x.house)!, d: Device = { id: "neu", type: "device", at: { x: 2000, y: 2000 }, rotation: 90, kind: "kassette", label: "IG 9", model: "", width: null, depth: null, mountHeight: null, mountReference: "", color: "#000000", note: "" };
    g.elements.push(d); const gone = g.elements.find((e) => e.type === "device" && e.id !== "neu")!; g.elements = g.elements.filter((e) => e !== gone);
    const seen = Object.fromEntries(o.devs.map((x) => [x.id, sig(x)])), out: PlanOut = { id: h.id, at: 2, page: "", plan: "", devs: devsOf(p.pages.filter((x) => x.house), new Map(o.devs.map((x) => [x.id, x]))), parts: [], lines: [], seen }, r = toHouse(h, out, {}); r.run(h);
    expect(h.items.find((i) => i.id === "neu")).toMatchObject({ def: "kassette", x: 2000, y: 2000, rot: 90, label: "IG 9" }); expect(h.items.some((i) => i.id === gone.id)).toBe(false);
  });
  it("jedes Gerät vom Leitungsplan hat ein Gegenstück", () => { for (const k of Object.keys(DEVICE_KIND)) if (k !== "sonstiges") expect(defFor(`dev:${k}`), k).toBeTruthy(); });
  it("neuer Baukörper behält eigene Leitungen, gelöschtes Geschoss mit Arbeit bleibt als Blatt", () => {
    const { o, p } = start(), g = p.pages.filter((x) => x.house)[1]; g.elements.push({ id: "n", type: "note", tip: { x: 0, y: 0 }, at: { x: 0, y: 0 }, text: "x", color: "#000000" });
    dressProject(p, { ...o, rev: "b", storeys: o.storeys.slice(0, 1) }); expect(p.pages.filter((x) => x.house)).toHaveLength(1); expect(p.pages.find((x) => x.id === g.id)?.elements.some((e) => e.id === "n")).toBe(true);
  });
  it("Rückgängig nimmt nur die eigene Arbeit zurück", () => {
    const e = new PlanEditor(emptyPlanProject()); e.commit("a", (p) => { p.meta.name = "A"; }); e.fromOutside((p) => { p.meta.object = "Haus"; }); e.undo(); expect([e.project.meta.name, e.project.meta.object]).toEqual(["", "Haus"]); e.redo(); expect([e.project.meta.name, e.project.meta.object]).toEqual(["A", "Haus"]);
  });
  it("zwei Seiten kommen zur Ruhe", () => { const { o, p } = start(), known = new Map(o.devs.map((d) => [d.id, d])), m = mergeDevs(devsOf(p.pages.filter((g) => g.house), known), o.devs, Object.fromEntries(o.devs.map((d) => [d.id, sig(d)])), o.seen, false); expect([m.add.length, m.change.length, m.remove.length]).toEqual([0, 0, 0]); });
});
describe("Eigene Teile", () => {
  it("Netz bleibt beim Speichern erhalten, fremde Anhänge nicht", async () => {
    const m = { name: "Halter", w: 10, d: 20, h: 5, tri: packTriangles(new Float32Array([-5, -10, 0, 5, -10, 0, 5, 10, 0, -5, -10, 0, 5, 10, 0, -5, 10, 5])) }, { part, url } = await packPart(m), p = emptyPlanProject();
    p.pages[0].elements.push({ id: "t", type: "device", at: { x: 0, y: 0 }, rotation: 0, kind: "sonstiges", label: "", model: "", width: 10, depth: 20, mountHeight: null, mountReference: "", color: "#000000", note: "", part });
    const f = parsePlan(serializePlan({ project: p, assets: { [part.asset]: url, boese: "data:text/html;base64,AAAA" } })), e = f.project.pages[0].elements[0] as Device; expect(e.part).toEqual(part); expect(Object.keys(f.assets)).toEqual([part.asset]); expect(await openPart(part.asset, f.assets[part.asset])).toEqual(m);
    const ohne = parsePlan(serializePlan({ project: p, assets: {} })).project.pages[0].elements[0] as Device; expect(ohne.part).toBeUndefined();
  });
});
