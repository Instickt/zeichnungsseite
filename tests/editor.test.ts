import { describe, expect, it } from "vitest";
import { Editor } from "../src/editor";
import { makeContour, makeHole } from "../src/model";

describe("Editor: Rückgängig/Wiederholen", () => {
  it("macht Hinzufügen und Löschen rückgängig und wiederholt es", () => {
    const e = new Editor();
    const c = makeContour([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }], true);
    e.commit("Kontur", (p) => p.shapes.push(c));
    e.commit("Bohrung", (p) => p.shapes.push(makeHole({ x: 5, y: 2 }, 2)));
    expect(e.project.shapes).toHaveLength(2);
    e.select(c.id);
    e.deleteSelected();
    expect(e.project.shapes).toHaveLength(1);
    expect(e.selection).toBeNull();
    e.undo();
    expect(e.project.shapes).toHaveLength(2);
    e.undo();
    e.undo();
    expect(e.project.shapes).toHaveLength(0);
    expect(e.canUndo()).toBe(false);
    e.redo();
    e.redo();
    expect(e.project.shapes).toHaveLength(2);
  });

  it("neue Änderung verwirft den Wiederholen-Stapel", () => {
    const e = new Editor();
    e.commit("a", (p) => p.shapes.push(makeHole({ x: 0, y: 0 }, 1)));
    e.undo();
    expect(e.canRedo()).toBe(true);
    e.commit("b", (p) => p.shapes.push(makeHole({ x: 1, y: 1 }, 1)));
    expect(e.canRedo()).toBe(false);
  });

  it("Ziehen ergibt genau einen Rückgängig-Schritt", () => {
    const e = new Editor();
    e.commit("a", (p) => p.shapes.push(makeHole({ x: 0, y: 0 }, 1)));
    e.beginLive();
    for (let i = 1; i <= 5; i++) (e.project.shapes[0] as ReturnType<typeof makeHole>).center = { x: i, y: 0 };
    e.endLive("Verschieben", true);
    e.undo();
    expect((e.project.shapes[0] as ReturnType<typeof makeHole>).center).toEqual({ x: 0, y: 0 });
  });

  it("neue Konturen haben unbestätigte Kantenmaße", () => {
    const c = makeContour([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }, { x: 0, y: 5 }], true);
    expect(c.edgeStatus).toEqual(["estimated", "estimated", "estimated", "estimated"]);
  });
});
