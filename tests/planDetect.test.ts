import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { detectPlan } from "../src/plan/planDetect";
import { areaPx, bgArea, cutBackground, isCut, wholeBackground } from "../src/plan/detectArea";
import { buildDetected } from "../src/plan/detectBuild";
import { doorLeaf, openingGeo } from "../src/plan/building";

const S = 10; // mm je Bildpunkt
/** kleines Haus 8 × 6 m, frei gezeichnet: Außenwand 30 cm, Innenwand 12 cm */
function paint(style: "solid" | "double") {
  const w = 1000, h = 800, data = new Uint8ClampedArray(w * h * 4).fill(255);
  const px = (x: number, y: number, v = 20) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < w && y < h) { const i = (y * w + x) * 4; data[i] = data[i + 1] = data[i + 2] = v; } };
  const rect = (x: number, y: number, a: number, b: number, v = 20) => { for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) px(x + i, y + j, v); };
  const wall = (x: number, y: number, a: number, b: number) => { rect(x, y, a, b); if (style === "double") rect(x + 2, y + 2, a - 4, b - 4, 255); };
  // außen, oben ein Fenster 1,50 m (x 300…450), unten eine Tür 1,00 m (x 500…600, Band links, nach innen)
  wall(100, 100, 200, 30); wall(450, 100, 450, 30); wall(100, 130, 30, 540); wall(870, 130, 30, 540); wall(100, 670, 400, 30); wall(600, 670, 300, 30);
  for (const y of [100, 113, 117, 128]) rect(300, y, 150, 2);
  rect(500, 570, 2, 100);
  for (let t = 0; t <= 90; t += 0.2) { const a = (t * Math.PI) / 180; px(500 + 100 * Math.cos(a), 670 - 100 * Math.sin(a)); px(500 + 101 * Math.cos(a), 670 - 101 * Math.sin(a)); }
  // Innenwand mit leerer Lücke 90 cm (ohne Türzeichen)
  wall(400, 130, 12, 200); wall(400, 420, 12, 250);
  // Beiwerk: Maßlinie, Möbel, Treppe
  rect(100, 740, 800, 1); rect(600, 200, 120, 1); rect(600, 280, 120, 1); rect(600, 200, 1, 80); rect(720, 200, 1, 81);
  for (let i = 0; i < 8; i++) rect(180 + i * 27, 250, 1, 90);
  rect(180, 250, 190, 1); rect(180, 340, 190, 1);
  return { width: w, height: h, data, mmPerPx: S };
}

describe("Wände, Türen und Fenster im Grundriss erkennen", () => {
  for (const style of ["solid", "double"] as const) it(`${style === "solid" ? "gefüllte Wände" : "Doppellinien"}: 5 Wände, 1 Fenster, 1 Tür, 1 unsichere Lücke`, () => {
    const r = detectPlan(paint(style));
    expect(r.walls).toHaveLength(5);
    const win = r.openings.filter((o) => o.kind === "window"), door = r.openings.filter((o) => o.kind === "door" && o.sure), gap = r.openings.filter((o) => !o.sure);
    expect([win.length, door.length, gap.length]).toEqual([1, 1, 1]);
    expect(Math.abs(win[0].width - 150)).toBeLessThanOrEqual(5);
    expect(Math.abs(door[0].width - 100)).toBeLessThanOrEqual(5);
    expect(Math.abs(gap[0].width - 90)).toBeLessThanOrEqual(4);
    expect(Math.abs(door[0].hinge!.x - 500)).toBeLessThanOrEqual(6);
    expect(Math.abs(door[0].hinge!.y - 670)).toBeLessThanOrEqual(3);
  });
  it("leeres Blatt und reiner Text: nichts erfinden", () => {
    const p = paint("solid");
    p.data.fill(255);
    expect(detectPlan(p).walls).toHaveLength(0);
    for (let i = 0; i < 40; i++) for (let y = 0; y < 14; y++) for (let x = 0; x < 3; x++) { const q = ((300 + y) * p.width + 200 + i * 9 + x) * 4; p.data[q] = p.data[q + 1] = p.data[q + 2] = 0; }
    expect(detectPlan(p)).toMatchObject({ walls: [], openings: [] });
  });
});

/** Graustufen-PNG (8 Bit) lesen */
function readPng(name: string) {
  const b = readFileSync(new URL(`./e2e/assets/${name}`, import.meta.url)), w = b.readUInt32BE(16), h = b.readUInt32BE(20), parts: Buffer[] = [];
  expect([b[24], b[25]]).toEqual([8, 0]);
  for (let i = 8; i < b.length;) { const n = b.readUInt32BE(i); if (b.toString("latin1", i + 4, i + 8) === "IDAT") parts.push(b.subarray(i + 8, i + 8 + n)); i += 12 + n; }
  const raw = inflateSync(Buffer.concat(parts)), g = new Uint8Array(w * h), data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, a = x ? g[i - 1] : 0, u = y ? g[i - w] : 0, c = x && y ? g[i - w - 1] : 0, p = a + u - c;
    const pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c), f = raw[y * (w + 1)];
    g[i] = raw[y * (w + 1) + 1 + x] + [0, a, u, (a + u) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? u : c][f];
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = g[i];
  }
  return { width: w, height: h, data };
}

describe("Dunkle, farbige und fotografierte Pläne, schräge Wände", () => {
  // Haus mit abgeschrägter Ecke, schräger Innenwand und Erker: 14 Wände, 6 Fenster, 3 Türen
  const plan = (name: string, colour: (v: number) => [number, number, number]) => {
    const p = readPng(`${name}.png`);
    for (let i = 0; i < p.data.length; i += 4) { const [r, g, b] = colour(p.data[i] / 255); p.data[i] = r; p.data[i + 1] = g; p.data[i + 2] = b; }
    return detectPlan({ ...p, mmPerPx: (name === "erker-foto" ? 15500 * 1.12 : 15500) / p.width });
  };
  const mix = (a: number[], b: number[]) => (v: number) => a.map((q, i) => q + (b[i] - q) * v) as [number, number, number];
  for (const [title, name, ink, paper] of [
    ["volle Wände", "erker-voll", [0, 0, 0], [255, 255, 255]],
    ["Doppellinien", "erker-linie", [0, 0, 0], [255, 255, 255]],
    ["CAD-Bildschirm: helle Wände auf dunklem Grund", "erker-voll", [240, 240, 240], [20, 22, 28]],
    ["Blaupause", "erker-linie", [255, 255, 255], [35, 79, 143]],
    ["rote Wände", "erker-voll", [210, 40, 30], [255, 255, 255]],
    ["Handyfoto mit Tisch und Schatten", "erker-foto", [0, 0, 0], [255, 255, 255]],
  ] as const) it(title, () => {
    const r = plan(name, mix([...ink], [...paper]));
    const slanted = r.walls.filter(({ points: [a, b] }) => { const d = (Math.abs(Math.atan2(b.y - a.y, b.x - a.x)) * 180) / Math.PI % 90; return Math.min(d, 90 - d) > 10; });
    expect(slanted).toHaveLength(4);
    expect(r.walls.length).toBeGreaterThanOrEqual(13);
    expect(r.walls.length).toBeLessThanOrEqual(14);
    expect(r.openings.length).toBeGreaterThanOrEqual(9);
    expect(r.openings.length).toBeLessThanOrEqual(name === "erker-foto" ? 12 : 9);
  }, 60_000);
});

describe("möblierter Grundriss: Bett, Sofa, Schrank, Küche, Bad und Treppe sind keine Wände", { timeout: 60000 }, () => {
  // Wohnung 12 × 9 m, 15,6 m Bildbreite: 9 Wände, 6 Fenster, 6 Türen
  for (const name of ["moebel-doppellinie", "moebel-fett", "moebel-dunkel", "moebel-schraffur"]) it(name, () => {
    const p = readPng(`${name}.png`), r = detectPlan({ ...p, mmPerPx: 15600 / p.width });
    expect(r.walls).toHaveLength(9);
    // alle Wände haben eine der beiden Wandstärken (36,5 und 11,5 cm)
    for (const w of r.walls) {
      const mm = (Math.min(Math.hypot(w.points[1].x - w.points[0].x, w.points[1].y - w.points[0].y), Math.hypot(w.points[2].x - w.points[1].x, w.points[2].y - w.points[1].y)) * 15600) / p.width;
      expect(Math.min(Math.abs(mm - 365), Math.abs(mm - 115))).toBeLessThan(45);
    }
    expect(r.openings.length).toBeGreaterThanOrEqual(11);
    expect(r.openings.length).toBeLessThanOrEqual(12);
  });
  it("Maßstab um eine Kommastelle daneben: Hinweis statt tausender Wände", () => {
    const p = readPng("moebel-doppellinie.png");
    expect(detectPlan({ ...p, mmPerPx: 156000 / p.width })).toMatchObject({ walls: [], scaleHint: 0.1 });
    expect(detectPlan({ ...p, mmPerPx: 1560 / p.width })).toMatchObject({ walls: [], scaleHint: 10 });
  }, 20_000); // zwei große Bilder: braucht je nach Rechner um die 5 Sekunden
});

describe("Pläne, wie sie im Internet und im Exposé stehen", { timeout: 60000 }, () => {
  it("graue Wände auf Holz- und Fliesenboden, dunkle Möbel mit Schatten", () => {
    // 11 × 8,5 m: 7 Wände, 6 Fenster, 4 Türen mit hellen Bögen
    const r = detectPlan({ ...readPng("expose-boden.png"), mmPerPx: 12500 / 1500 });
    expect(r.walls).toHaveLength(7);
    expect(r.openings.filter((o) => o.kind === "door")).toHaveLength(4);
    expect(r.openings.filter((o) => o.kind === "window")).toHaveLength(6);
  });
  it("Türen mit gezeichneter Zarge", () => {
    const r = detectPlan({ ...readPng("tueren-zarge.png"), mmPerPx: 8 });
    expect(r.walls).toHaveLength(6);
    expect(r.openings).toHaveLength(4);
    for (const o of r.openings) { expect(o.kind).toBe("door"); expect(o.hinge).not.toBeNull(); expect(Math.abs(o.width * 8 - 920)).toBeLessThan(40); }
  });
});

describe("Hallen und Büros: Tore, Fensterbänder und Stützen, aber keine Regale, Maschinen und Schreibtische", () => {
  // [Datei, Bildbreite in mm, Wände, Türen und Tore, Fenster]. Winkelhalle: Die 4 Außenfenster; die Sichtscheibe in der
  // 10 cm dünnen Bürowand wird nicht als Fenster erkannt und bleibt Wand.
  for (const [name, width, walls, doors, windows] of [["halle-stahl", 68500, [10, 11], [10, 11], 6], ["halle-beton", 56500, [8, 8], [10, 10], 2], ["buero-grossraum", 35000, [12, 12], [6, 6], 21], ["halle-winkel", 47000, [14, 14], [7, 9], 4]] as const) it(name, () => {
    const p = readPng(`${name}.png`), r = detectPlan({ ...p, mmPerPx: width / p.width }), d = r.openings.filter((o) => o.kind === "door").length;
    expect(r.walls.length).toBeGreaterThanOrEqual(walls[0]);
    expect(r.walls.length).toBeLessThanOrEqual(walls[1]);
    expect(d).toBeGreaterThanOrEqual(doors[0]);
    expect(d).toBeLessThanOrEqual(doors[1]);
    expect(r.openings.length - d).toBe(windows);
  }, 20000);
});

describe("Bereich eines großen Plans", () => {
  const bg = { assetId: "a", name: "Halle", source: "image", widthPx: 4000, heightPx: 2000, locked: true, opacity: 1, x: 100, y: 50 } as const;
  it("Zuschneiden und zurück: Lage und Größe wie vorher, auch nach zweimal", () => {
    const one = cutBackground({ ...bg }, "b", { x: 500, y: 300, w: 2000, h: 1000 }, 10), two = cutBackground(one, "c", { x: 100, y: 40, w: 600, h: 400 }, 10);
    expect([one.x, one.y, two.x, two.y]).toEqual([5100, -2950, 6100, -3350]);
    expect([isCut(bg), isCut(two)]).toEqual([false, true]);
    for (const c of [one, two]) expect(wholeBackground(c, 10)).toMatchObject(bg);
  });
  it("Rahmen in Bildpunkte, am Rand begrenzt", () => {
    const all = bgArea({ ...bg }, 10);
    expect(areaPx({ x0: 5100, x1: 25100, y0: -12950, y1: -2950 }, all, 4000, 2000)).toEqual({ x: 500, y: 300, w: 2000, h: 1000 });
    expect(areaPx({ x0: -900, x1: 99999, y0: -99999, y1: 999 }, all, 4000, 2000)).toEqual({ x: 0, y: 0, w: 4000, h: 2000 });
  });
});

describe("Übernehmen in den Plan", () => {
  it("rechnet in mm um, dreht die Tür nach dem Bogen und lässt Vorhandenes weg", () => {
    const r = detectPlan(paint("solid"));
    let n = 0;
    const id = (p: string) => `${p}-${++n}`;
    const d = buildDetected(r, { x: 1000, y: 500 }, S, [], id);
    expect(d.walls).toHaveLength(5);
    const xs = d.walls.flatMap((w) => w.points.map((q) => q.x)), ys = d.walls.flatMap((w) => w.points.map((q) => q.y));
    expect(Math.abs(Math.max(...xs) - Math.min(...xs) - 8000)).toBeLessThanOrEqual(30);
    expect(Math.abs(Math.max(...ys) - Math.min(...ys) - 6000)).toBeLessThanOrEqual(30);
    expect(Math.abs(Math.min(...xs) - 2000)).toBeLessThanOrEqual(20);
    expect(Math.abs(Math.max(...ys) - -500)).toBeLessThanOrEqual(20);
    // Höhe wird nie erfunden: Wände und Fenster offen, Tür mit Standardhöhe
    expect(d.walls.every((w) => w.height === null)).toBe(true);
    const win = d.openings.find((o) => o.kind === "window")!, door = d.openings.find((o) => o.kind === "door" && !d.unsure.has(o.id))!;
    expect([win.height, win.sill, door.height]).toEqual([null, null, 2200]);
    const leaf = doorLeaf(door, openingGeo(door, d.walls.find((w) => w.id === door.wallId)!)!);
    expect(Math.hypot(leaf.hinge.x - 6000, leaf.hinge.y - -6200)).toBeLessThan(80);
    expect(leaf.open.y).toBeGreaterThan(leaf.hinge.y + 800); // geht nach innen (oben) auf
    const again = buildDetected(r, { x: 1000, y: 500 }, S, d.walls, id);
    expect([again.walls.length, again.skipped]).toEqual([0, 5]);
  });
});
