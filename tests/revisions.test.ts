import { describe, expect, it } from "vitest";
import { emptyPlanProject } from "../src/plan/model";
import { makePipe } from "../src/plan/elements";
import { diffPages, freezeRevision, nextRevisionName, projectAtRevision } from "../src/plan/revisions";
import { parsePlan, serializePlan } from "../src/plan/storage";

describe("Planstände", () => {
  it("schlägt den nächsten Stand vor", () => {
    expect(nextRevisionName("A")).toBe("B");
    expect(nextRevisionName("Z")).toBe("AA");
    expect(nextRevisionName("AZ")).toBe("BA");
    expect(nextRevisionName("b")).toBe("c");
    expect(nextRevisionName("Index 2")).toBe("Index 3");
    expect(nextRevisionName("09")).toBe("10");
    expect(nextRevisionName("")).toBe("A");
    expect(nextRevisionName("Entwurf")).toBe("");
  });
  it("friert einen Stand ein, der sich danach nicht mehr ändert", () => {
    const p = emptyPlanProject();
    const a = makePipe([{ x: 0, y: 0 }, { x: 1000, y: 0 }], "kondensat");
    p.pages[0].elements.push(a);
    const r = freezeRevision(p, "erste Planung", "2026-12-13T10:00:00Z");
    p.revisions.push(r);
    (p.pages[0].elements[0] as typeof a).diameter = 32;
    p.pages[0].elements.push(makePipe([{ x: 0, y: 0 }, { x: 1, y: 0 }], "trinkwasser"));
    expect((r.pages[0].elements[0] as typeof a).diameter).toBe(null);
    expect(diffPages(r.pages, p.pages)).toMatchObject({ added: 1, changed: 1, removed: 0 });
  });
  it("speichert Stände in der Datei und stellt einen Stand als eigenes Projekt bereit", () => {
    const p = emptyPlanProject();
    p.meta.revision = "A";
    p.revisions.push(freezeRevision(p, "Stand A", "x"));
    p.meta.revision = "B";
    p.revisions.push(freezeRevision(p, "Stand B", "y"));
    p.meta.revision = "C";
    const back = parsePlan(serializePlan({ project: p, assets: {} })).project;
    expect(back.revisions.map((r) => r.revision)).toEqual(["A", "B"]);
    const atB = projectAtRevision(back, back.revisions[1].id)!;
    expect(atB.meta.revision).toBe("B");
    expect(atB.revisions.map((r) => r.revision)).toEqual(["A"]);
  });
});
