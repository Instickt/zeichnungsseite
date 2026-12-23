/** Zwei erfundene Beispielpläne für Tests und Bilder: Einfamilienhaus (Erdgeschoss) und Produktionshalle, gezeichnet wie von Hand. */
import { makeDevice, makeDuct } from "../plan/elements";
import { emptyPlanProject, type Opening, type PlanProject, type Wall } from "../plan/model";
import type { Point } from "../viewport";
import { luminaires } from "./calc";
import { BASIS, newElectro, type Dev, type ElDevice, type Kind, type Level, type RoomType } from "./model";
import { outfit } from "./outfit";
import { settle } from "./store";
import { siteOf } from "./site";

type W = [string, number, number, number, number, number];
interface O { wall: string; kind: "door" | "window"; at: number; w: number; h: number; sill?: number; flip?: number }
function shell(name: string, height: number, walls: W[], openings: O[]): PlanProject {
  const p = emptyPlanProject(), g = p.pages[0]; p.meta.name = name; g.name = "Erdgeschoss";
  const T = new Map(walls.map((w) => [w[0], w]));
  for (const [id, x1, y1, x2, y2, t] of walls) { const e = t >= 240 ? t / 2 : 0, h = t / 2, across = x1 === x2; g.elements.push({ id, type: "wall", shape: "rect", height, points: across ? [{ x: x1 - h, y: y1 - e }, { x: x1 + h, y: y1 - e }, { x: x1 + h, y: y2 + e }, { x: x1 - h, y: y2 + e }] : [{ x: x1 - e, y: y1 - h }, { x: x2 + e, y: y1 - h }, { x: x2 + e, y: y1 + h }, { x: x1 - e, y: y1 + h }] } as Wall); }
  openings.forEach((o, i) => { const [, x1, y1, x2, , t] = T.get(o.wall)!, across = x1 === x2, at: Point = across ? { x: x1 - t / 2, y: y1 + o.at } : { x: x1 + o.at, y: y1 - t / 2 }; g.elements.push({ id: `o${i}`, type: "opening", kind: o.kind, wallId: o.wall, at, angle: across ? 90 : 0, width: o.w, height: o.h, sill: o.kind === "window" ? o.sill ?? 0 : null, flip: o.flip ?? 0 } as Opening); });
  return p;
}
const strip = ({ room: _r, from: _f, open: _o, ...d }: Dev): ElDevice => ({ type: "edev", ...d });

export function haus(): PlanProject {
  const p = shell("Einfamilienhaus", 2500,
    [["S", 0, 0, 12000, 0, 300], ["O", 12000, 0, 12000, 10000, 300], ["N", 0, 10000, 12000, 10000, 300], ["W", 0, 0, 0, 10000, 300], ["I1", 0, 4600, 12000, 4600, 150], ["I2", 0, 6100, 12000, 6100, 150], ["V1", 6600, 0, 6600, 4600, 150], ["V2", 4400, 6100, 4400, 10000, 150], ["V3", 7100, 6100, 7100, 10000, 150], ["V4", 9000, 6100, 9000, 10000, 150]],
    [{ wall: "S", kind: "window", at: 2000, w: 2400, h: 2100 }, { wall: "S", kind: "window", at: 5000, w: 1400, h: 1300, sill: 900 }, { wall: "S", kind: "window", at: 9200, w: 1800, h: 1200, sill: 1000 },
      { wall: "N", kind: "window", at: 2100, w: 1600, h: 1300, sill: 900 }, { wall: "N", kind: "window", at: 5900, w: 800, h: 800, sill: 1400 }, { wall: "N", kind: "window", at: 10400, w: 1400, h: 1300, sill: 900 },
      { wall: "W", kind: "door", at: 5350, w: 1010, h: 2100, flip: 3 }, { wall: "O", kind: "window", at: 2300, w: 1400, h: 1300, sill: 900 },
      { wall: "I1", kind: "door", at: 3700, w: 885, h: 2010, flip: 1 }, { wall: "I1", kind: "door", at: 7700, w: 885, h: 2010 },
      { wall: "I2", kind: "door", at: 3300, w: 885, h: 2010, flip: 2 }, { wall: "I2", kind: "door", at: 6200, w: 760, h: 2010, flip: 3 }, { wall: "I2", kind: "door", at: 7900, w: 760, h: 2010, flip: 3 }, { wall: "I2", kind: "door", at: 9900, w: 885, h: 2010, flip: 3 }]);
  const g = p.pages[0], el = (g.electro = newElectro("wohnung"));
  for (const [id, name, type, x, y] of [["wo", "Wohnen", "wohnen", 3000, 2000], ["ku", "Küche", "kueche", 9000, 2000], ["fl", "Flur", "flur", 6000, 5300], ["sl", "Schlafen", "schlafen", 2000, 8000], ["ba", "Bad", "bad", 5700, 8000], ["te", "Technik", "hausarbeit", 8000, 8000], ["bu", "Büro", "arbeiten", 10500, 8000]] as [string, string, RoomType, number, number][]) el.rooms.push({ id, name, type, at: { x, y } });
  let i = 0;
  const add = (kind: Kind, x: number, y: number, dir: number | undefined, more: Partial<ElDevice> = {}) => g.elements.push({ id: `h${++i}`, type: "edev", kind, at: { x, y }, dir, ...more });
  add("verteiler", 7175, 8900, 0, { name: "Verteiler UV 1" });
  const s = siteOf(g);
  for (const r of s.rooms) if (r.id !== "bu") g.elements.push(...outfit(s, r, (r.id === "wo" ? 2 : 1) as Level).map(strip));
  add("herd", 11850, 3900, 180); add("geraet", 11300, 150, 90, { name: "Geschirrspüler", watt: 2200 }); add("geraet", 11850, 900, 180, { name: "Mikrowelle", watt: 1800, z: 1500 });
  add("geraet", 8925, 9300, 180, { name: "Waschmaschine", watt: 2300, z: 600 }); add("geraet", 8925, 8500, 180, { name: "Trockner", watt: 2600, z: 1500 });
  add("wallbox", 12150, 5000, 0, { name: "Wallbox außen" }); add("wlan", 5000, 5350, undefined);
  const k = makeDevice({ x: -500, y: 9200 }, "aussengeraet", "AG 1"); k.id = "ag1"; k.rotation = 90; k.width = 800; k.depth = 300; k.mountHeight = 600; g.elements.push(k); el.links.ag1 = { watt: 2500 };
  p.pages.forEach(settle);
  return p;
}

export function halle(): PlanProject {
  const p = shell("Produktionshalle", 7000, [["S", 0, 0, 48000, 0, 300], ["O", 48000, 0, 48000, 24000, 300], ["N", 0, 24000, 48000, 24000, 300], ["W", 0, 0, 0, 24000, 300], ["I1", 40000, 0, 40000, 24000, 240], ["I2", 40000, 14000, 48000, 14000, 240]],
    [{ wall: "S", kind: "door", at: 6000, w: 4000, h: 4500 }, { wall: "S", kind: "door", at: 44000, w: 3500, h: 4000 }, { wall: "I1", kind: "door", at: 6000, w: 3000, h: 3000 }, { wall: "I1", kind: "door", at: 16000, w: 1010, h: 2100, flip: 2 },
      ...[6000, 14000, 22000, 30000].map((at) => ({ wall: "N", kind: "window" as const, at, w: 4000, h: 1500, sill: 3500 })), { wall: "O", kind: "window", at: 17000, w: 2400, h: 1300, sill: 900 }, { wall: "O", kind: "window", at: 21000, w: 2400, h: 1300, sill: 900 }]);
  const g = p.pages[0], el = (g.electro = { ...newElectro("betrieb"), basis: { ...BASIS.betrieb, zv: 0.12 } }); g.name = "Halle 1";
  el.rooms.push({ id: "ha", name: "Produktion", type: "halle", at: { x: 20000, y: 10000 } }, { id: "bu", name: "Büro", type: "arbeiten", at: { x: 44000, y: 19000 } }, { id: "la", name: "Lager", type: "halle", at: { x: 44000, y: 7000 } });
  for (const [name, a, b, w] of [["Kabelrinne Hauptweg", { x: 1500, y: 12000 }, { x: 39800, y: 12000 }, 200], ["Kabelrinne Nord", { x: 20000, y: 12000 }, { x: 20000, y: 23800 }, 100], ["Kabelrinne Süd", { x: 28000, y: 12000 }, { x: 28000, y: 200 }, 100]] as [string, Point, Point, number][]) { const d = makeDuct([a, b], "kabel", "rect"); d.id = name; d.label = name; d.width = w; d.height = 60; d.basis = "outer"; d.heights.start = d.heights.end = 5000; g.elements.push(d); }
  let i = 0;
  const add = (kind: Kind, x: number, y: number, dir: number | undefined, more: Partial<ElDevice> = {}) => g.elements.push({ id: `p${++i}`, type: "edev", kind, at: { x, y }, dir, ...more });
  add("verteiler", 39880, 11000, 180, { name: "Unterverteilung Halle" });
  const n = luminaires(300, 24, 40, 20000, 0.85, 0.8);
  for (let r = 0; r < n.rows; r++) for (let c = 0; c < n.cols; c++) add("hallenstrahler", ((c + 0.5) * 40000) / n.cols, ((r + 0.5) * 24000) / n.rows, undefined);
  add("taster", 39880, 7850, 180); add("taster", 8300, 150, 90);
  for (const y of [2500, 7000, 11500]) add("langfeld", 44000, y, undefined);
  add("bewegung", 40120, 3800, 0, { z: 2400 });
  add("motor", 8500, 15500, undefined, { name: "Drehmaschine", watt: 18500 }); add("motor", 15800, 15500, undefined, { name: "Fräszentrum", watt: 15000 }); add("motor", 26200, 15800, undefined, { name: "Laser", watt: 12000, cos: 0.9 });
  add("motor", 15000, 7400, undefined, { name: "Abkantpresse", watt: 11000 }); add("motor", 34500, 17600, undefined, { name: "Kompressor", watt: 7500 });
  add("cee16", 11500, 150, 90); add("cee16", 150, 14000, 0); add("cee32", 24000, 150, 90); add("cee16", 22000, 23850, 270);
  for (const [x, y, d] of [[3000, 150, 90], [18000, 150, 90], [33000, 150, 90], [150, 20000, 0], [10000, 23850, 270], [36500, 23850, 270], [39880, 20000, 180], [47850, 3000, 180], [47850, 10000, 180]] as const) add("steckdose2", x, y, d, { z: 1200 });
  const v = makeDevice({ x: 30000, y: 21500 }, "lueftungsgeraet", "LG 1"); v.id = "lg1"; v.width = 2400; v.depth = 1200; v.mountHeight = 5500; g.elements.push(v); el.links.lg1 = { watt: 5500 };
  const k = makeDevice({ x: 48500, y: 14900 }, "aussengeraet", "AG 1"); k.id = "ag1"; k.rotation = 90; k.width = 800; k.depth = 300; k.mountHeight = 600; g.elements.push(k); el.links.ag1 = { watt: 2800 };
  const s = siteOf(g); g.elements.push(...outfit(s, s.rooms.find((r) => r.id === "bu")!, 2).map((d) => strip(d.kind === "leuchte" ? { ...d, kind: "langfeld" } : d)));
  p.pages.forEach(settle);
  return p;
}
