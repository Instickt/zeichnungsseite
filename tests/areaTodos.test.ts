import { describe, expect, it } from "vitest";
import { areaItems, completeItem, datedItems, loadDoc, dateRange } from "../src/areaTodos";

class Mem implements Storage {
  m = new Map<string, string>();
  get length() { return this.m.size; }
  clear() { this.m.clear(); }
  getItem(k: string) { return this.m.get(k) ?? null; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  removeItem(k: string) { this.m.delete(k); }
  setItem(k: string, v: string) { this.m.set(k, v); }
}
const t = (id: string, text: string, extra = {}, children: unknown[] = []) => ({ id, text, children, ...extra });
const doc = { version: 1, title: "P", view: "mindmap", root: t("r", "P", {}, [t("b", "Ast", {}, [
  t("a1", "Platte", { link: "area:2d", start: "2027-01-04", end: "2027-01-08" }),
  t("a2", "Werkstoff klären", { link: "area:2d", status: "offen" }),
  t("a3", "Fertig", { link: "area:2d", status: "erledigt" }),
  t("a4", "Abnahme", { start: "2027-02-01" }),
])]) };

describe("Mindmap-Punkte in den Bereichen und Roadmap", () => {
  it("zeigt offene Punkte eines Bereichs, Erledigtes nicht", () => {
    const s = new Mem(); s.setItem("bkbcadx.struktur.v1", JSON.stringify(doc));
    expect(areaItems(loadDoc(s)!, "area:2d").map((x) => x.text)).toEqual(["Platte", "Werkstoff klären"]);
    expect(areaItems(loadDoc(s)!, "area:3d")).toHaveLength(0);
  });
  it("Roadmap: nur Themen mit Termin, nach Beginn sortiert", () => {
    const s = new Mem(); s.setItem("bkbcadx.struktur.v1", JSON.stringify(doc));
    expect(datedItems(loadDoc(s)!).map((x) => x.id)).toEqual(["a1", "a4"]);
    expect(dateRange({ start: "2027-01-04", end: "2027-01-08" })).toBe("04.01.2027 – 08.01.2027");
  });
  it("Abhaken setzt „erledigt“ in der Mindmap – der Punkt verschwindet", () => {
    const s = new Mem(); s.setItem("bkbcadx.struktur.v1", JSON.stringify(doc));
    expect(completeItem("a2", s)).toBe(true);
    expect(areaItems(loadDoc(s)!, "area:2d").map((x) => x.id)).toEqual(["a1"]);
    expect(completeItem("nix", s)).toBe(false);
  });
});
