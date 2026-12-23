/** Beispielplan für die Vorschau aus dem Lieferanten-Konto: zwei Büros mit je einem Klimagerät, nur mit Größen, die es beim Lieferanten gibt. */
import type { PlanEditor } from "../plan/editor";
import type { Device, DeviceKind, PlanElement } from "../plan/model";
import { BOXES, INCH, PAIRS, sizesFor } from "../klima/presets";
import { partner } from "./config";
import { modelsOf, useModel } from "./models";

export function seedDemo(editor: PlanEditor): void {
  if (!partner() || sessionStorage.getItem("px.vorschau") !== "plan" || editor.project.pages.some((p) => p.elements.length)) return;
  const wall = (id: string, x: number, y: number, w: number, h: number) => ({ id, type: "wall", shape: "rect", points: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], height: 2600, level: "l1" });
  const dev = (id: string, kind: string, label: string, x: number, y: number, rotation: number, level: string, mount?: string) => ({ id, type: "device", kind, label, at: { x, y }, rotation, width: null, depth: null, mountHeight: null, mountReference: "", color: kind === "aussengeraet" ? "#37474f" : "#1565c0", model: "", note: "", level, ...(mount ? { mount } : {}) });
  // führt der Lieferant Geräte, stehen gleich seine Modelle im Plan
  const own = (d: Record<string, unknown>, n = 0) => { const m = modelsOf(d.kind as DeviceKind), a = m[n] ?? m[0]; if (a) useModel(d as unknown as Device, a); const c = d.mount ? partner()!.supplier.articles.find((x) => x.show && x.use === d.mount) : undefined; if (c) d.mountItem = { no: c.no, name: c.name }; return d; };
  const line = (id: string, kind: string, color: string, dimension: string, points: number[][], lane: number, extra: object = {}) => ({ id, type: "pipe", kind, points: points.map(([x, y]) => ({ x, y })), label: "", color, diameter: null, dimension, material: "", insulation: "", flow: "none", heights: { start: null, end: null, vertical: null, reference: "" }, level: "l2", bundle: "b1", lane, bent: true, ...extra });
  const pick = (fl: string, sg: string) => PAIRS.find((p) => p.fluessig === fl && p.saug === sg) ?? PAIRS[0], one = pick('1/4"', '3/8"'), two = pick('1/4"', '1/2"'), drains = sizesFor("kondensat"), drain = drains.find((d) => d.text === "16 mm") ?? drains[0], b = BOXES.find((x) => x.w === 80) ?? BOXES[0];
  const mm = (t: string) => INCH[t] ?? (parseFloat(t) || null);
  const pair = (n: string, p: typeof one | undefined, way: number[][]) => (p ? [line(`s${n}`, "kaelte-saug", "#1565c0", p.saug, way, 0, { twin: true, bundle: `b${n}`, diameter: mm(p.saug), deviceId: `ig${n}`, endDeviceId: "ag" }), line(`f${n}`, "kaelte-fluessig", "#6a1b9a", p.fluessig, way, 0, { twin: true, bundle: `b${n}`, diameter: mm(p.fluessig), deviceId: `ig${n}`, endDeviceId: "ag" })] : []);
  const water = (n: string, way: number[][]) => (drain ? [line(n, "kondensat", "#00838f", drain.text, way, 0, { bundle: undefined, diameter: drain.d })] : []);
  editor.commit("Beispiel", (q) => {
    q.meta.name = "Büros Musterstraße"; const g = q.pages[0]; g.name = "Erdgeschoss";
    g.levels = [{ id: "l1", name: "Boden", height: 0, color: "#8d6e63" }, { id: "l2", name: "Unter der Decke", height: 2200, color: "#1565c0" }]; g.activeLevel = "l2";
    g.elements.push(...([wall("w1", 0, 0, 8000, 240), wall("w2", 0, 5760, 8000, 240), wall("w3", 0, 240, 240, 5520), wall("w4", 7760, 240, 240, 5520), wall("w5", 4400, 3600, 120, 2160),
      own(dev("ig1", "wandgeraet", "Büro 1", 1900, 5560, 0, "l2")), own(dev("ig2", "wandgeraet", "Büro 2", 6100, 5560, 0, "l2"), 1), own(dev("ag", "aussengeraet", "AG 1", 8750, 900, 90, "l1", "boden")),
      ...pair("1", one, [[1900, 5400], [1900, 2600], [8600, 2600], [8600, 1500]]), ...pair("2", two, [[6100, 5400], [6100, 2950], [8900, 2950], [8900, 1500]]),
      ...water("k", [[2150, 5400], [2150, 3250], [8400, 3250]]), ...water("k2", [[6350, 5400], [6350, 3450], [8400, 3450]]),
      ...(b ? [{ id: "kk", type: "duct", medium: "kabel", points: [{ x: 1650, y: 5400 }, { x: 1650, y: 2350 }, { x: 7650, y: 2350 }], label: "", color: "#8d6e63", shape: "rect", width: b.w, height: b.h, diameter: null, basis: "inner", material: "", insulation: "", flow: "none", heights: { start: null, end: null, vertical: null, reference: "" }, level: "l2" }] : []),
    ] as unknown as PlanElement[]));
  });
}
