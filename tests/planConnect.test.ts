import { describe, expect, it } from "vitest";
import { emptyPlanProject } from "../src/plan/model";
import { makeDevice, makePipe } from "../src/plan/elements";
import { connectMessage, connectReport } from "../src/plan/connect";
import { addCompanions } from "../src/plan/mouseMenu";

describe("Verbinden: Geräte ohne Leitung und offene Enden", () => {
  it("meldet Geräte ohne Leitung, die Kondensatpumpe nicht", () => {
    const p = emptyPlanProject(); const pg = p.pages[0];
    const ag = makeDevice({ x: 0, y: 0 }, "aussengeraet", "AG 1");
    const wg = makeDevice({ x: 5000, y: 0 }, "wandgeraet", "WG 1");
    const wg2 = makeDevice({ x: 9000, y: 3000 }, "wandgeraet", "WG 2");
    const kp = makeDevice({ x: 9000, y: 0 }, "kondensatpumpe", "KP 1");
    const l = makePipe([{ x: 0, y: 0 }, { x: 5000, y: 0 }], "kaelte-saug");
    l.deviceId = ag.id; l.endDeviceId = wg.id;
    pg.elements.push(ag, wg, wg2, kp, l);
    const r = connectReport(pg);
    expect(r.devices.map((x) => x.device.label)).toEqual(["WG 2"]);
    expect(r.ends).toHaveLength(0);
    expect(connectMessage(r, pg)).toContain("WG 2");
  });

  it("erkennt eine Leitung, die auf dem Gerät endet, auch ohne feste Verknüpfung", () => {
    const p = emptyPlanProject(); const pg = p.pages[0];
    const lg = makeDevice({ x: 0, y: 0 }, "lueftungsgeraet", "LG 1");
    const l = makePipe([{ x: 50, y: 20 }, { x: 3000, y: 0 }], "sonstige");
    pg.elements.push(lg, l);
    const r = connectReport(pg);
    expect(r.devices).toHaveLength(0);
    expect(r.ends).toHaveLength(1);
    expect(r.ends[0].atStart).toBe(false);
  });

  it("zeigt ein offenes Ende je Leitungspaket nur einmal", () => {
    const p = emptyPlanProject(); const pg = p.pages[0];
    const l = makePipe([{ x: 0, y: 0 }, { x: 3000, y: 0 }], "kaelte-saug");
    pg.elements.push(l);
    addCompanions(p, l.id, "kaelte-fluessig", { second: true, duct: true, cond: true, elec: true });
    const r = connectReport(pg);
    expect(r.ends).toHaveLength(2);
    expect(connectMessage({ devices: [], ends: [] }, pg)).toContain("Alles verbunden");
  });
});
