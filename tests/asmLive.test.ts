import { describe, expect, it } from "vitest";
import { blobId, buildAsm, flattenAsm, packText, unpackText } from "../src/asm/liveDoc";
import { changesBetween, type Order } from "../src/live/order";
import type { AsmDoc } from "../src/asm/model";

const pose = (x = 0) => ({ p: [x, 0, 0], q: [0, 0, 0, 1] }) as AsmDoc["parts"][0]["pose"];
const doc = (): AsmDoc => ({ version: 1, title: "Halter", files: { "file:a1": { name: "platte.step", text: "GEHEIMER-STEP" }, "file:alt": { name: "alt.step", text: "x" } },
  parts: [{ id: "p1", name: "Platte", geom: "file:a1", color: "#5b8def", fixed: true, pose: pose(), file: "platte.step" }, { id: "p2", name: "Schraube", geom: "std:x", color: "#c9ced4", fixed: false, pose: pose(12.5), hidden: true, std: { kind: "ISO4762", size: "M6", length: 20 } as never }],
  constraints: [{ id: "c1", type: "anlage", a: { part: "p1", kind: "face", id: 1 }, b: { part: "p2", kind: "face", id: 2 }, value: 0 }], groups: [], items: {}, steps: [] });

describe("Baugruppe gemeinsam", () => {
  it("hin und zurück bleibt gleich, Datei-Inhalt und Ausgeblendetes stehen nicht im Raum", () => {
    const ord: Order = new Map(), a = flattenAsm(doc(), ord);
    expect(JSON.stringify([...a])).not.toMatch(/GEHEIMER|hidden|file:alt/);
    const b = buildAsm(a, { "file:a1": "GEHEIMER-STEP" }, new Set(["p2"]))!;
    expect(b.parts.map((p) => [p.name, p.hidden])).toEqual([["Platte", false], ["Schraube", true]]);
    expect(b.files["file:a1"].text).toBe("GEHEIMER-STEP");
    expect(changesBetween(a, flattenAsm(b, new Map(ord))).size).toBe(0);
  });
  it("Schieben und Umbenennen desselben Teils stören sich nicht", () => {
    const ord: Order = new Map(), a = flattenAsm(doc(), ord), one = doc(), two = doc();
    one.parts[1].pose = pose(40); two.parts[1].name = "Schraube lang";
    const d1 = changesBetween(a, flattenAsm(one, new Map(ord))), d2 = changesBetween(a, flattenAsm(two, new Map(ord)));
    expect([...d1.keys()]).toEqual(["x:p2"]); expect([...d2.keys()]).toEqual(["p:p2"]);
  });
  it("Einfügen am Ende ändert die anderen nicht, Löschen nimmt Lage und Abhängigkeit mit", () => {
    const ord: Order = new Map(), a = flattenAsm(doc(), ord), d = doc();
    d.parts.push({ ...d.parts[1], id: "p3" });
    expect([...changesBetween(a, flattenAsm(d, new Map(ord))).keys()]).toEqual(["p:p3", "x:p3"]);
    const e = doc(); e.parts.pop();
    expect([...changesBetween(a, flattenAsm(e, new Map(ord))).entries()].map(([k, v]) => `${k}${v ? "" : "-"}`).sort()).toEqual(["c:c1-", "p:p2-", "x:p2-"]);
  });
  it("kaputte Einträge machen nichts kaputt", () => {
    const e = new Map([["title", { v: "T" }], ["p:x", { o: "?", f: { geom: 5 } }], ["p:y", { o: 1, f: { geom: "std:z", color: "rot" } }], ["x:y", { v: ["a", null] }], ["c:1", { f: { type: "boese" } }]] as [string, Record<string, unknown>][]);
    const d = buildAsm(e)!;
    expect(d.parts).toHaveLength(1); expect(d.parts[0].pose.p).toEqual([0, 0, 0]); expect(d.constraints).toHaveLength(0);
    expect(buildAsm(new Map())).toBeNull();
  });
  it("STEP-Text packen und wieder auspacken, mit Größengrenze", async () => {
    const t = "ISO-10303-21;\nÄ#1=POINT(0.,0.);\n".repeat(2000), z = await packText(t);
    expect(z.length).toBeLessThan(t.length / 5); expect(await unpackText(z)).toBe(t);
    expect(await unpackText(z, 1000)).toBeNull(); expect(await unpackText("data:image/png;base64,AAAA")).toBeNull();
    expect(blobId("file:mab12")).toBe("mab12");
  });
});
