/** Zwei Beispielprojekte für den Entwurf: Einfamilienhaus (Erdgeschoss) und Produktionshalle. Frei erfunden. */
import { luminaires } from "./calc";
import type { Dev, Kind, OpeningDef, Site, WallDef } from "./model";
import { outfit } from "./outfit";

const W = (id: string, x1: number, y1: number, x2: number, y2: number, t: number): WallDef => ({ id, a: { x: x1, y: y1 }, b: { x: x2, y: y2 }, t });

export function haus(): Site {
  const openings: OpeningDef[] = [
    { wall: "S", kind: "window", at: 2000, w: 2400, h: 2100 }, { wall: "S", kind: "window", at: 5000, w: 1400, h: 1300, sill: 900 }, { wall: "S", kind: "window", at: 9200, w: 1800, h: 1200, sill: 1000 },
    { wall: "N", kind: "window", at: 2100, w: 1600, h: 1300, sill: 900 }, { wall: "N", kind: "window", at: 5900, w: 800, h: 800, sill: 1400 }, { wall: "N", kind: "window", at: 10400, w: 1400, h: 1300, sill: 900 },
    { wall: "W", kind: "door", at: 5300, w: 1010, h: 2100, hinge: -1, into: -1 }, { wall: "O", kind: "window", at: 2300, w: 1400, h: 1300, sill: 900 },
    { wall: "I1", kind: "door", at: 3700, w: 885, h: 2010, hinge: 1, into: -1 }, { wall: "I1", kind: "door", at: 7700, w: 885, h: 2010, hinge: -1, into: -1 },
    { wall: "I2", kind: "door", at: 3300, w: 885, h: 2010, hinge: -1, into: 1 }, { wall: "I2", kind: "door", at: 6200, w: 760, h: 2010, hinge: 1, into: 1 },
    { wall: "I2", kind: "door", at: 7900, w: 760, h: 2010, hinge: 1, into: 1 }, { wall: "I2", kind: "door", at: 9900, w: 885, h: 2010, hinge: 1, into: 1 },
  ];
  const s: Site = {
    name: "Einfamilienhaus, Erdgeschoss", wohnung: true, ceiling: 2500, routeZ: 2200, grid: 100,
    rooms: [
      { id: "wo", name: "Wohnen", type: "wohnen", x: 0, y: 0, w: 6600, h: 4600 }, { id: "ku", name: "Küche", type: "kueche", x: 6600, y: 0, w: 5400, h: 4600 },
      { id: "fl", name: "Flur", type: "flur", x: 0, y: 4600, w: 12000, h: 1500 }, { id: "sl", name: "Schlafen", type: "schlafen", x: 0, y: 6100, w: 4400, h: 3900 },
      { id: "ba", name: "Bad", type: "bad", x: 4400, y: 6100, w: 2700, h: 3900 }, { id: "te", name: "Technik", type: "hausarbeit", x: 7100, y: 6100, w: 1900, h: 3900 },
      { id: "bu", name: "Büro", type: "arbeiten", x: 9000, y: 6100, w: 3000, h: 3900 },
    ],
    walls: [W("S", 0, 0, 12000, 0, 300), W("O", 12000, 0, 12000, 10000, 300), W("N", 0, 10000, 12000, 10000, 300), W("W", 0, 0, 0, 10000, 300), W("I1", 0, 4600, 12000, 4600, 150), W("I2", 0, 6100, 12000, 6100, 150), W("V1", 6600, 0, 6600, 4600, 150), W("V2", 4400, 6100, 4400, 10000, 150), W("V3", 7100, 6100, 7100, 10000, 150), W("V4", 9000, 6100, 9000, 10000, 150)],
    openings, trays: [], blocks: [], devs: [], verlegeart: "C", grouped: 3, temp: 25, zv: 0.3, feeder: { length: 8, section: 16, fuse: 63 }, g: 0.4,
  };
  let i = 0;
  const add = (kind: Kind, room: string, x: number, y: number, dir: number | undefined, more: Partial<Dev> = {}) => s.devs.push({ id: `h${++i}`, kind, room, at: { x, y }, dir, ...more });
  add("verteiler", "te", 7100, 8900, 0, { name: "Verteiler UV 1" });
  for (const r of s.rooms) if (r.id !== "bu") s.devs.push(...outfit(s, r, r.id === "wo" ? 2 : 1));
  add("herd", "ku", 12000, 3700, 180); add("geraet", "ku", 11300, 0, 90, { name: "Geschirrspüler", watt: 2200 }); add("geraet", "ku", 12000, 900, 180, { name: "Mikrowelle", watt: 1800, z: 1500 });
  add("geraet", "te", 9000, 9300, 180, { name: "Waschmaschine", watt: 2300, z: 600 }); add("geraet", "te", 9000, 8500, 180, { name: "Trockner", watt: 2600, z: 1500 });
  add("wallbox", "fl", 12000, 5000, 0, { name: "Wallbox außen" });
  add("klima", "sl", 0, 9200, 180, { name: "Klima Außengerät", watt: 2500, from: "klima" });
  add("wlan", "fl", 5000, 5350, undefined);
  return s;
}

export function halle(): Site {
  const s: Site = {
    name: "Produktionshalle", wohnung: false, ceiling: 7000, routeZ: 5000, grid: 250,
    rooms: [{ id: "ha", name: "Produktion", type: "halle", x: 0, y: 0, w: 40000, h: 24000 }, { id: "bu", name: "Büro", type: "arbeiten", x: 40000, y: 14000, w: 8000, h: 10000 }, { id: "la", name: "Lager", type: "halle", x: 40000, y: 0, w: 8000, h: 14000 }],
    walls: [W("S", 0, 0, 48000, 0, 300), W("O", 48000, 0, 48000, 24000, 300), W("N", 0, 24000, 48000, 24000, 300), W("W", 0, 0, 0, 24000, 300), W("I1", 40000, 0, 40000, 24000, 240), W("I2", 40000, 14000, 48000, 14000, 240)],
    openings: [
      { wall: "S", kind: "door", at: 6000, w: 4000, h: 4500 }, { wall: "S", kind: "door", at: 44000, w: 3500, h: 4000 }, { wall: "I1", kind: "door", at: 6000, w: 3000, h: 3000 }, { wall: "I1", kind: "door", at: 16000, w: 1010, h: 2100, hinge: 1, into: -1 },
      ...[6000, 14000, 22000, 30000].map((at) => ({ wall: "N", kind: "window" as const, at, w: 4000, h: 1500, sill: 3500 })), { wall: "O", kind: "window", at: 17000, w: 2400, h: 1300, sill: 900 }, { wall: "O", kind: "window", at: 21000, w: 2400, h: 1300, sill: 900 },
    ],
    trays: [{ name: "Kabelrinne Hauptweg", pts: [{ x: 1500, y: 12000 }, { x: 40000, y: 12000 }], w: 200, h: 60 }, { name: "Kabelrinne Nord", pts: [{ x: 20000, y: 12000 }, { x: 20000, y: 24000 }], w: 100, h: 60 }, { name: "Kabelrinne Süd", pts: [{ x: 28000, y: 12000 }, { x: 28000, y: 0 }], w: 100, h: 60 }],
    blocks: [{ x: 6000, y: 15500, w: 5000, h: 2600, name: "Drehmaschine" }, { x: 14000, y: 15500, w: 3600, h: 3000, name: "Fräszentrum" }, { x: 24000, y: 15800, w: 4500, h: 2400, name: "Laser" }, { x: 13000, y: 5200, w: 4000, h: 2200, name: "Abkantpresse" }, { x: 33000, y: 17600, w: 3000, h: 2200, name: "Kompressor" }],
    devs: [], verlegeart: "E", grouped: 6, temp: 30, zv: 0.12, feeder: { length: 12, section: 25, fuse: 80 }, g: 0.5,
  };
  let i = 0;
  const add = (kind: Kind, room: string, x: number, y: number, dir: number | undefined, more: Partial<Dev> = {}) => s.devs.push({ id: `p${++i}`, kind, room, at: { x, y }, dir, ...more });
  add("verteiler", "ha", 40000, 11000, 180, { name: "Unterverteilung Halle" });
  const n = luminaires(300, 24, 40, 20000, 0.85, 0.8);
  for (let r = 0; r < n.rows; r++) for (let c = 0; c < n.cols; c++) add("hallenstrahler", "ha", ((c + 0.5) * 40000) / n.cols, ((r + 0.5) * 24000) / n.rows, undefined);
  add("taster", "ha", 40000, 7750, 180); add("taster", "ha", 8300, 0, 90);
  for (const y of [2500, 7000, 11500]) add("langfeld", "la", 44000, y, undefined); add("bewegung", "la", 40000, 3800, 0, { z: 2400 });
  add("motor", "ha", 8500, 15500, 270, { name: "Drehmaschine", watt: 18500 }); add("motor", "ha", 15800, 15500, 270, { name: "Fräszentrum", watt: 15000 }); add("motor", "ha", 26200, 15800, 270, { name: "Laser", watt: 12000, cos: 0.9 });
  add("motor", "ha", 15000, 7400, 90, { name: "Abkantpresse", watt: 11000 }); add("motor", "ha", 34500, 17600, 270, { name: "Kompressor", watt: 7500 });
  add("cee16", "ha", 11500, 0, 90); add("cee16", "ha", 0, 14000, 0); add("cee32", "ha", 24000, 0, 90); add("cee16", "ha", 22000, 24000, 270);
  add("lueftung", "ha", 30000, 21500, undefined, { name: "Lüftungsgerät", watt: 5500, from: "lueftung", z: 5500 }); add("klima", "bu", 48000, 14900, 0, { name: "Klima Büro", watt: 2800, from: "klima" });
  for (const [x, y, d] of [[3000, 0, 90], [18000, 0, 90], [33000, 0, 90], [0, 20000, 0], [10000, 24000, 270], [36500, 24000, 270], [40000, 20000, 180]] as const) add("steckdose2", "ha", x, y, d, { z: 1200 });
  add("steckdose2", "la", 48000, 3000, 180, { z: 1200 }); add("steckdose2", "la", 48000, 10000, 180, { z: 1200 });
  s.devs.push(...outfit(s, s.rooms[1], 2).map((d) => (d.kind === "leuchte" ? { ...d, kind: "langfeld" as Kind } : d)));
  return s;
}
