import { describe, expect, it } from "vitest";
import { applyChanges, diffLocal, emptyState, liveEntries, packState, type Change } from "../src/live/sync";
import { importKey, open, openBytes, randomCode, seal, sealBytes } from "../src/live/crypto";
import { NO_IMAGE, buildPlan, changesBetween, flattenPlan, imageRefs, mergePlans, type Order } from "../src/plan/liveDoc";
import { emptyPlanProject, makePage, newId, type PlanProject } from "../src/plan/model";
import { makeDevice, makeNote, makePipe } from "../src/plan/elements";
import { PlanEditor } from "../src/plan/editor";

const pipe = (y: number) => makePipe([{ x: 0, y }, { x: 1000, y }], "kaelte-saug");
function sample(): PlanProject {
  const p = emptyPlanProject();
  p.meta.name = "Kühlraum";
  p.pages[0].elements.push(pipe(0), pipe(100), makeDevice({ x: 5, y: 5 }, "wandgeraet", "IG 1"));
  p.pages[0].background = { assetId: "bild-1", name: "halle.png", source: "image", widthPx: 800, heightPx: 600, locked: true, opacity: 1, x: 0, y: 0 };
  p.pages[0].levels = [{ id: "l1", name: "Boden", height: 0, color: "#8d6e63" }, { id: "l2", name: "Decke", height: 3000, color: "#1565c0" }];
  p.pages[0].activeLevel = "l1";
  p.pages.push(makePage("photo", "Foto"));
  p.bom.manual.push({ id: "b1", text: "Schelle", spec: "", qty: null, unit: "Stk", note: "" });
  p.bom.overrides["rohr|x"] = { note: "prüfen" };
  p.assembly.steps.push({ id: "s1", title: "Aufbau", scope: "", start: "", end: "", crew: null, staff: "", note: "", done: false });
  p.revisions.push({ id: "v1", revision: "A", date: "2026-12-01", note: "", savedAt: "", meta: p.meta, unit: "m", pages: structuredClone(p.pages), bom: { manual: [], overrides: {} } });
  return p;
}
/** ein Gerät im Raum */
function device(me: string, start: Change[]) {
  const st = emptyState(), ord: Order = new Map();
  applyChanges(st, start);
  let p = buildPlan(liveEntries(st), null, {}, ord)!;
  return {
    st, get p() { return p; },
    edit(fn: (p: PlanProject) => void): Change[] { fn(p); return diffLocal(st, flattenPlan(p, ord), me); },
    receive(ch: Change[]) { applyChanges(st, ch); p = buildPlan(liveEntries(st), p, {}, ord)!; },
    idle(): Change[] { return diffLocal(st, flattenPlan(p, ord), me); },
  };
}
const room = () => { const s = emptyState(); diffLocal(s, flattenPlan(sample(), new Map()), "o"); const ch = packState(s).ch; return ["A", "B", "C"].map((m) => device(m, ch)); };

describe("Leitungsplan im gemeinsamen Raum", () => {
  it("zerlegt und baut den ganzen Plan verlustfrei auf, auch mit noch fehlendem Grundriss", () => {
    const p = sample(), ord: Order = new Map(), e = flattenPlan(p, ord);
    const back = buildPlan(e, p)!;
    expect(back.pages[0].elements.map((x) => x.id)).toEqual(p.pages[0].elements.map((x) => x.id));
    expect(back.pages[0].background?.assetId).toBe("bild-1");
    expect(back.pages[0].levels).toHaveLength(2);
    expect(back.bom.manual).toHaveLength(1);
    expect(back.bom.overrides["rohr|x"].note).toBe("prüfen");
    expect(back.assembly.steps[0].title).toBe("Aufbau");
    expect(back.revisions).toHaveLength(1);
    expect([...imageRefs(back)]).toEqual(["bild-1"]);
    expect(changesBetween(e, flattenPlan(back, new Map(ord))).size).toBe(0);
  });
  it("wer nur empfängt, schickt nichts zurück (kein Hin und Her)", () => {
    const [A, B] = room();
    expect(B.idle()).toEqual([]);
    B.receive(A.edit((p) => p.pages[0].elements.splice(1, 0, pipe(50))));
    expect(B.idle()).toEqual([]);
  });
  it("gleichzeitiges Zeichnen: alle haben am Ende denselben Plan in derselben Reihenfolge", () => {
    const [A, B, C] = room();
    const a = A.edit((p) => { p.pages[0].elements.push(pipe(200)); p.meta.object = "Halle 3"; });
    const b = B.edit((p) => { p.pages[0].elements.push(makeNote({ x: 1, y: 1 }, { x: 9, y: 9 })); p.pages[0].elements.splice(0, 1); p.meta.author = "Kollege"; });
    A.receive(b); B.receive(a); C.receive(b); C.receive(a);
    const ids = (p: PlanProject) => p.pages[0].elements.map((x) => x.id);
    expect(ids(A.p)).toEqual(ids(B.p)); expect(ids(C.p)).toEqual(ids(A.p));
    expect(ids(A.p)).toHaveLength(4);
    expect([C.p.meta.object, C.p.meta.author]).toEqual(["Halle 3", "Kollege"]);
    for (const d of [A, B, C]) expect(d.idle()).toEqual([]);
  });
  it("Blatt, Ebene und Ausgeblendetes bleiben persönlich", () => {
    const [A, B] = room();
    expect(A.edit((p) => { p.activePageId = p.pages[1].id; p.pages[0].activeLevel = "l2"; p.pages[0].layers.rohre.visible = false; })).toEqual([]);
    A.receive(B.edit((p) => { p.pages[0].name = "Halle"; }));
    expect(A.p.activePageId).toBe(A.p.pages[1].id);
    expect(A.p.pages[0].activeLevel).toBe("l2");
    expect(A.p.pages[0].layers.rohre.visible).toBe(false);
    expect(A.p.pages[0].name).toBe("Halle");
  });
  it("Wand gelöscht, während ein anderer eine Tür einsetzt: alle bleiben gleich", () => {
    const [A, B] = room();
    const wall = { id: newId("w"), type: "wall" as const, shape: "rect" as const, points: [{ x: 0, y: 0 }, { x: 9, y: 0 }, { x: 9, y: 1 }, { x: 0, y: 1 }], height: null };
    B.receive(A.edit((p) => p.pages[0].elements.push(wall)));
    const a = A.edit((p) => { p.pages[0].elements = p.pages[0].elements.filter((e) => e.id !== wall.id); });
    const b = B.edit((p) => p.pages[0].elements.push({ id: "t1", type: "opening", kind: "door", wallId: wall.id, at: { x: 4, y: 0 }, angle: 0, width: null, height: null, sill: null, flip: 0 }));
    A.receive(b); B.receive(a);
    expect(A.p.pages[0].elements.map((e) => e.id)).toEqual(B.p.pages[0].elements.map((e) => e.id));
    expect(A.p.pages[0].elements.some((e) => e.type === "opening")).toBe(false);
  });
  it("Einarbeiten: Neues und Geändertes kommt dazu, Eigenes bleibt, nichts wird gelöscht", () => {
    const mine = sample(), other = structuredClone(mine);
    mine.pages[0].elements.push(pipe(700)); const own = mine.pages[0].elements.at(-1)!.id;
    other.pages[0].elements.push(pipe(300)); const neu = other.pages[0].elements.at(-1)!.id;
    const d = other.pages[0].elements[2]; if (d.type === "device") d.label = "IG 7";
    other.pages[0].elements.shift();
    const r = mergePlans(mine, other);
    expect(r.count).toBe(2);
    expect(r.ids).toEqual(new Set([neu, d.id]));
    const ids = r.project.pages[0].elements.map((e) => e.id);
    expect(ids).toContain(own); expect(ids).toContain(neu); expect(ids).toHaveLength(5);
    expect(mergePlans(r.project, other).count).toBe(0);
  });
  it("Einarbeiten in einen leeren Plan und mit fremdem Blatt", () => {
    const r = mergePlans(emptyPlanProject(), sample());
    expect(r.project.pages).toHaveLength(2); expect(r.project.meta.name).toBe("Kühlraum");
    const q = mergePlans(sample(), sample());
    expect(q.project.pages.length).toBeGreaterThanOrEqual(3);
  });
  it("Rückgängig nimmt nur eigene Schritte zurück, nicht die der anderen", () => {
    const ed = new PlanEditor(sample()), ord: Order = new Map(); flattenPlan(ed.project, ord);
    const patches: Map<string, unknown>[] = [];
    ed.rebase = (p, from) => { const e = flattenPlan(p, new Map(ord)); for (const x of patches.slice(from)) for (const [k, v] of x) if (v) e.set(k, v as never); else e.delete(k); return buildPlan(e, ed.project)!; };
    ed.commit("Rohr", (p) => p.pages[0].elements.push({ ...pipe(400), id: "mein" }));
    const now = flattenPlan(ed.project, ord), next = new Map(now), pg = ed.project.pages[0].id;
    next.set(`e:${pg}:fremd`, { p: pg, o: 99, f: { ...pipe(500), id: "fremd" } });
    patches.push(changesBetween(now, next)); ed.replace(buildPlan(next, ed.project, {}, ord)!, true);
    const ids = () => ed.project.pages[0].elements.map((e) => e.id);
    expect(ids()).toEqual(expect.arrayContaining(["mein", "fremd"]));
    ed.undo(); expect(ids()).toContain("fremd"); expect(ids()).not.toContain("mein");
    ed.redo(); expect(ids()).toEqual(expect.arrayContaining(["mein", "fremd"]));
  });
});

describe("Übertragung", () => {
  it("große Stände werden verkleinert, Bilder in Teilen verschlüsselt", async () => {
    const key = await importKey(randomCode(16));
    const big = { t: "x".repeat(300_000) }, e = await seal(key, big);
    expect(e.z).toBe(1); expect(e.ct.length).toBeLessThan(5000); expect(await open(key, e)).toEqual(big);
    expect((await seal(key, { a: 1 })).z).toBeUndefined();
    const b = new Uint8Array([1, 2, 255, 0]); expect([...await openBytes(key, await sealBytes(key, b))]).toEqual([...b]);
    expect(NO_IMAGE.startsWith("data:image/")).toBe(true);
  });
  it("Bild einpacken und auspacken", async () => {
    (globalThis as { window?: unknown }).window ??= { addEventListener() {} };
    const { packImage, unpackImage } = await import("../src/plan/liveImages");
    expect(unpackImage(packImage(NO_IMAGE)!)).toBe(NO_IMAGE);
    expect(unpackImage(new TextEncoder().encode("text/html\n<script>"))).toBeNull();
  });
});
