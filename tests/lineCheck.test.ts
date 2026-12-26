import { describe, expect, it } from "vitest";
import { checkLines, emptyLinePlan, runsOf } from "../src/klima/lineCheck";
import { grams, verdictText } from "../src/klima/lineCheckView";
import { customerPlan } from "../src/plan/customerShare";
import { makeDevice, makePipe } from "../src/plan/elements";
import { emptyPlanProject, type Device, type LinePlan, type Pipe } from "../src/plan/model";
import { parsePlan, serializePlan } from "../src/plan/storage";
import { meetingOf, setAlong } from "../src/plan/trunk";

const at = (x: number, y: number) => ({ x, y });
const line = (id: string, p: [number, number][], from: string | null, to: string | null, kind: Pipe["kind"] = "kaelte-saug"): Pipe => ({ ...makePipe(p.map(([x, y]) => at(x, y)), kind), id, deviceId: from, endDeviceId: to });
function plan(scale = true) {
  const p = emptyPlanProject(), g = p.pages[0];
  g.calibration = scale ? ({ mmPerPx: 1, method: "blank", note: "" } as never) : null;
  const dev = (id: string, kind: Device["kind"], x: number, y: number): Device => ({ ...makeDevice(at(x, y), kind, id.toUpperCase()), id });
  g.elements = [dev("ag", "aussengeraet", 0, 0), dev("w1", "wandgeraet", 10000, 0), line("a", [[0, 0], [10000, 0]], "ag", "w1"), line("a2", [[0, 40], [10000, 40]], "ag", "w1", "kaelte-fluessig")];
  return { p, g, ag: g.elements[0] as Device, add: () => { g.elements.push(dev("w2", "wandgeraet", 6000, 3000), line("b", [[6000, 3000], [6000, 0]], "w2", null)); setAlong(g, "b", false, meetingOf(g, "b", false)); } };
}
const data = (x: Partial<LinePlan>): LinePlan => ({ ...emptyLinePlan(), ...x });

describe("Leitungscheck", () => {
  it("nimmt die Länge aus dem Plan und zählt Saug- und Flüssigkeitsleitung nicht doppelt", () => {
    const { g, ag } = plan();
    expect(runsOf(g, ag)).toEqual([{ id: "w1", name: "W1", length: 10, rise: null }]);
  });
  it("zählt bei mehreren Innengeräten jede Leitung ganz bis zum Außengerät", () => {
    const x = plan(); x.add();
    expect(runsOf(x.g, x.ag).map((r) => [r.name, r.length]).sort()).toEqual([["W1", 10], ["W2", 9]]);
    const c = checkLines(runsOf(x.g, x.ag), data({ maxEach: 25, maxTotal: 18, preLength: 15, perMeter: 20 }));
    expect(c.total).toBe(19);
    expect(c.totalLevel).toBe("zulang");
    expect(c.refill).toBe(80);
  });
  it("liest senkrechte Stücke und Höhenunterschied aus eingetragenen Höhen", () => {
    const { g, ag } = plan();
    for (const e of g.elements) if (e.type === "pipe") { e.heights.start = 300; e.heights.end = 2800; }
    expect(runsOf(g, ag)[0]).toMatchObject({ length: 12.5, rise: 2.5 });
  });
  it("erfindet nichts: ohne Maßstab oder Datenblatt bleibt es offen", () => {
    const { g, ag } = plan(false), c = checkLines(runsOf(g, ag), data({}));
    expect(c).toMatchObject({ total: null, refill: null, rise: null, riseLevel: "offen" });
    const y = plan();
    expect(verdictText(checkLines(runsOf(y.g, y.ag), data({})), data({})).text).toMatch(/Es fehlt noch: größte Leitungslänge/);
  });
  it("sagt klar, was nicht passt und wie viel nachkommt", () => {
    const { g, ag } = plan(), runs = runsOf(g, ag);
    const ok = data({ maxEach: 20, maxRise: 10, preLength: 5, perMeter: 20, rise: 3, extra: 2 });
    expect(checkLines(runs, ok)).toMatchObject({ total: 12, over: 7, refill: 140 });
    expect(verdictText(checkLines(runs, ok), ok).text).toBe("Länge und Höhe passen zum Datenblatt. Für 7 m füllst du 140 g Kältemittel nach.");
    const bad = { ...ok, maxEach: 11, maxRise: 2 };
    expect(verdictText(checkLines(runs, bad), bad)).toMatchObject({ cls: "bad", text: "Das passt nicht zum Datenblatt. W1 ist 1 m zu weit weg. Der Höhenunterschied ist 1 m zu groß." });
    const none = { ...ok, preLength: 15 };
    expect(verdictText(checkLines(runs, none), none).text).toMatch(/Nachfüllen musst du nichts/);
  });
  it("bleibt in der Datei, geht aber nicht an den Kunden", () => {
    const { p, ag } = plan(); ag.lines = data({ maxEach: 20, perMeter: 20 });
    expect((parsePlan(serializePlan({ project: p } as never)).project.pages[0].elements[0] as Device).lines).toEqual(ag.lines);
    expect(customerPlan(p, p.pages[0], {}, false, "Kunde")).not.toContain("perMeter");
  });
  it("schreibt Gramm und Kilogramm lesbar", () => { expect(grams(140)).toBe("140 g"); expect(grams(1250)).toBe("1,25 kg"); });
});
