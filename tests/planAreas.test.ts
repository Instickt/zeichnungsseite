import { describe, expect, it } from "vitest";
import { DEVICE_AREAS, PIPE_AREAS, TOOL_AREAS, belongs, offers } from "../src/plan/areas";
import { TRADES, type TradeId } from "../src/aufmass/trades";
const only = (id: TradeId) => id === "klima", all = () => true;
describe("Bereiche der Leitungsplanung", () => {
  it("Klima und Heizung sind offen", () => expect(TRADES.filter((t) => t.ready).map((t) => t.id)).toEqual(["klima", "heizung"]));
  it("solange die anderen gesperrt sind, bleibt bei Klima alles Gezeichnete sichtbar", () => {
    for (const to of [...Object.values(TOOL_AREAS), ...Object.values(PIPE_AREAS), ...Object.values(DEVICE_AREAS)]) expect(belongs(to!, "klima", only)).toBe(true);
  });
  it("Lüftung wird bei Klima nicht angeboten, Heizung schon, solange sie gesperrt ist", () => {
    for (const to of [TOOL_AREAS.duct!, TOOL_AREAS.fitting!, DEVICE_AREAS.lueftungsgeraet]) expect(offers(to, "klima", only)).toBe(false);
    for (const to of [TOOL_AREAS.pipe!, TOOL_AREAS.cable!, PIPE_AREAS["heizung-vl"], DEVICE_AREAS.kanalgeraet, PIPE_AREAS.sonstige]) expect(offers(to, "klima", only)).toBe(true);
    expect(offers(TOOL_AREAS.duct!, "lueftung", all)).toBe(true);
  });
  it("nach dem Freischalten liegt alles im eigenen Bereich", () => {
    expect(belongs(TOOL_AREAS.duct!, "klima", all)).toBe(false); expect(belongs(TOOL_AREAS.duct!, "lueftung", all)).toBe(true);
    expect(belongs(PIPE_AREAS["heizung-vl"], "klima", all)).toBe(false); expect(belongs(PIPE_AREAS["kaelte-saug"], "klima", all)).toBe(true);
    expect(belongs(DEVICE_AREAS.lueftungsgeraet, "lueftung", all)).toBe(true);
  });
  it("jede Leitung und jedes Gerät hat einen Bereich", () => { for (const to of [...Object.values(PIPE_AREAS), ...Object.values(DEVICE_AREAS)]) expect(to.length).toBeGreaterThan(0); });
});
