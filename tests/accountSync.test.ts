import { describe, expect, it } from "vitest";
import type { AccountItem } from "../src/account";
import { mergeMeetings } from "../src/besprechung/accountSync";
import { emptyPlanProject } from "../src/plan/model";
import { makeDevice } from "../src/plan/elements";
import { computeBom } from "../src/plan/bom";
import { materialRows } from "../src/plan/planApp";
import type { ShopLine } from "../src/shop/view";

const here = (room: string, leit = "") => ({ room, title: room, leit, at: 1 });
const there = (room: string, leit?: string): AccountItem => ({ id: room, art: "besprechung", name: `${room} im Konto`, am: "2026-12-25T10:00:00Z", team: false, mein: !!leit, room, leit });

describe("Besprechungen im Konto", () => {
  it("lädt neue hoch, aber nur die, die man selbst leitet", () => {
    const p = mergeMeetings([here("a", "x"), here("gast")], [], []);
    expect(p.push.map((b) => b.room)).toEqual(["a"]); expect(p.list.map((b) => b.room)).toEqual(["a", "gast"]);
  });
  it("nimmt auf, was im Konto dazukam, und behält die eigene Leitung", () => {
    const p = mergeMeetings([here("a", "x")], [there("a"), there("b", "y")], ["a"]);
    expect(p.push).toEqual([]); expect(p.list.map((b) => [b.room, b.leit])).toEqual([["a", "x"], ["b", "y"]]);
  });
  it("lädt nicht wieder hoch, was anderswo gelöscht wurde", () => {
    const p = mergeMeetings([here("a", "x")], [], ["a"]);
    expect(p.push).toEqual([]); expect(p.list).toEqual([]);
  });
});

describe("Stückliste für das Angebot in der App", () => {
  const plan = emptyPlanProject(); plan.pages[0].elements.push(makeDevice({ x: 1000, y: 1000 }, "aussengeraet", "IG 1"));
  const keys = computeBom(plan).filter((r) => !r.excluded).map((r) => r.key);
  const line = (x: Partial<ShopLine>): ShopLine => ({ from: [], text: "Artikel", spec: "", qty: 1, unit: "Stk", takes: [], inside: false, ...x });

  it("bleibt ohne Auswahl im Shop wie bisher", () => {
    expect(keys.length).toBeGreaterThan(0); expect(materialRows(plan).every((r) => r.a === undefined)).toBe(true);
    expect(materialRows(plan, [line({ from: keys })]).every((r) => r.a === undefined)).toBe(true);
  });
  it("hängt die Artikel an ihre Zeile und Zubehör hinten an, ohne Preise", () => {
    const rows = materialRows(plan, [line({ from: [keys[0]], takes: [["p", "v", 2]] }), line({ text: "Konsole", takes: [["k", "w", 1]] })]);
    expect(rows[0].a).toEqual([["p", "v", 2]]); expect(rows.at(-1)).toMatchObject({ g: "Passend dazu", t: "Konsole", a: [["k", "w", 1]] });
    expect(JSON.stringify(rows)).not.toMatch(/preis|€/i);
  });
});
