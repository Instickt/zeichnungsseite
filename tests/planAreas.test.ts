import { describe, expect, it } from "vitest";
import { DEVICE_AREAS, PIPE_AREAS, TOOL_AREAS, belongs } from "../src/plan/areas";
import { TRADES, type TradeId } from "../src/aufmass/trades";
const only = (id: TradeId) => id === "klima", all = () => true;
describe("Bereiche der Leitungsplanung", () => {
  it("nur Klima ist offen", () => expect(TRADES.filter((t) => t.ready).map((t) => t.id)).toEqual(["klima"]));
  it("solange die anderen gesperrt sind, fehlt bei Klima nichts", () => {
    for (const to of [...Object.values(TOOL_AREAS), ...Object.values(PIPE_AREAS), ...Object.values(DEVICE_AREAS)]) expect(belongs(to!, "klima", only)).toBe(true);
  });
  it("nach dem Freischalten liegt alles im eigenen Bereich", () => {
    expect(belongs(TOOL_AREAS.duct!, "klima", all)).toBe(false); expect(belongs(TOOL_AREAS.duct!, "lueftung", all)).toBe(true);
    expect(belongs(PIPE_AREAS["heizung-vl"], "klima", all)).toBe(false); expect(belongs(PIPE_AREAS["kaelte-saug"], "klima", all)).toBe(true);
    expect(belongs(DEVICE_AREAS.lueftungsgeraet, "lueftung", all)).toBe(true);
  });
  it("jede Leitung und jedes Gerät hat einen Bereich", () => { for (const to of [...Object.values(PIPE_AREAS), ...Object.values(DEVICE_AREAS)]) expect(to.length).toBeGreaterThan(0); });
});
