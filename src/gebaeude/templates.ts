/** Vorlagen zum Loslegen und der Haus-Assistent: Maße eingeben, fertiges Haus bekommen */
import { CATALOG } from "./catalog";
import { furnish } from "./furnish";
import { inRoom, level } from "./geo";
import { ROOF, emptyHouse, newId, type House, type Item, type Opening, type RoofKind, type RoomInfo, type RoomUse, type Storey, type Wall, type Zone } from "./model";
import { OPENINGS } from "./openings";
import { thicknessOf } from "./wallTypes";

type P = [number, number];
export class Maker {
  constructor(readonly h: House, public storey: string) {}
  wall(a: P, b: P, type: string): Wall { const w: Wall = { id: newId("w"), storey: this.storey, a: { x: a[0], y: a[1] }, b: { x: b[0], y: b[1] }, t: thicknessOf(type), type }; this.h.walls.push(w); return w; }
  /** Außenwände als Rechteck, Maße außen gemessen */
  shell(x0: number, y0: number, x1: number, y1: number, type: string): Wall[] { const t = thicknessOf(type) / 2, A: P = [x0 + t, y0 + t], B: P = [x1 - t, y0 + t], C: P = [x1 - t, y1 - t], D: P = [x0 + t, y1 - t]; return [this.wall(A, B, type), this.wall(B, C, type), this.wall(C, D, type), this.wall(D, A, type)]; }
  /** Öffnung an der Stelle x/y (nächste Wand) */
  open(style: string, x: number, y: number, flip = 0, w?: number): Opening | null {
    const d = OPENINGS.find((q) => q.style === style && (!w || q.w === w)) ?? OPENINGS.find((q) => q.style === style)!; let best: { w: Wall; s: number; d: number } | null = null;
    for (const q of this.h.walls) { if (q.storey !== this.storey) continue; const L = Math.hypot(q.b.x - q.a.x, q.b.y - q.a.y), u = { x: (q.b.x - q.a.x) / L, y: (q.b.y - q.a.y) / L }, s = Math.max(d.w / 2, Math.min(L - d.w / 2, (x - q.a.x) * u.x + (y - q.a.y) * u.y)), e = Math.hypot(q.a.x + u.x * s - x, q.a.y + u.y * s - y); if (!best || e < best.d) best = { w: q, s, d: e }; }
    if (!best) return null; const o: Opening = { id: newId("o"), wall: best.w.id, kind: d.kind, style: d.style, s: best.s, w: w ?? d.w, h: d.h, sill: d.sill, flip }; this.h.openings.push(o); return o;
  }
  room(name: string, use: RoomUse, x: number, y: number, more: Partial<RoomInfo> = {}): void { this.h.rooms.push({ id: newId("r"), storey: this.storey, at: { x, y }, name, use, ...more }); }
  item(def: string, x: number, y: number, rot = 0, more: Partial<Item> = {}): Item { const d = CATALOG.get(def)!, it: Item = { id: newId("m"), storey: this.storey, def, x, y, rot, z: d.z, w: d.w, d: d.d, h: d.h, ...more }; this.h.items.push(it); return it; }
  zone(type: Zone["type"], pts: P[], mat: string, more: Partial<Zone> = {}): void { this.h.zones.push({ id: newId("z"), storey: this.storey, type, pts: pts.map(([x, y]) => ({ x, y })), z: 0, h: 60, mat, ...more }); }
  roof(kind: RoofKind, x0: number, y0: number, x1: number, y1: number, knee: number, mat: string, pitch = ROOF[kind].pitch): void { const w = x1 - x0, d = y1 - y0, turn = d > w; this.h.roofs.push({ id: newId("d"), storey: this.storey, kind, x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: turn ? d : w, d: turn ? w : d, rot: turn ? 90 : 0, pitch, knee, eave: kind === "flach" ? 0 : 600, verge: kind === "flach" ? 0 : 350, t: kind === "flach" ? 350 : 280, mat, parts: [] }); }
  furnishAll(skip: string[] = []): void { for (const s of this.h.storeys) for (const r of level(this.h, s.id).rooms) if (r.info?.use && !skip.includes(r.info.name ?? "")) this.h.items.push(...furnish(this.h, s.id, r, r.info.use)); }
}
const storey = (name: string, h = 2800, slab = 250): Storey => ({ id: newId("g"), name, h, slab });
const base = (name: string, storeys: Storey[], more: Partial<House> = {}): House => ({ ...emptyHouse(), storeys, ground: storeys[0].id, ...more, meta: { ...emptyHouse().meta, name } });

export function familyHouse(): House {
  const eg = storey("Erdgeschoss", 2800), og = storey("Dachgeschoss", 2700), h = base("Einfamilienhaus", [eg, og], { ext: "putz:weiss", lawn: "rasen:gruen" }), m = new Maker(h, eg.id), W = 10800, D = 8800, A = "ks-wdvs", I = "ks115", T = "ks175";
  m.shell(0, 0, W, D, A);
  // Erdgeschoss: unten Wohnen/Essen/Küche nach Süden, oben Flur, WC, Technik, Büro
  m.wall([183, 4900], [W - 183, 4900], T); m.wall([3300, 4900], [3300, D - 183], I); m.wall([7300, 4900], [7300, D - 183], T); m.wall([5150, 7300], [7300, 7300], I); m.wall([5150, 7300], [5150, D - 183], I);
  m.wall([7100, 183], [7100, 4900], I);
  m.open("haus", 4200, D, 2); m.open("glatt", 3300, 5500, 1); m.open("glatt", 5700, 7300, 3); m.open("glatt", 7300, 5500, 2); m.open("licht", 4250, 4900, 1, 885); m.open("breit", 7100, 1650);
  m.open("hebeschiebe", 3000, 0); m.open("2fl", 0, 2500); m.open("boden2", W, 3300); m.open("2fl", 9000, 0); m.open("2fl", 1700, D); m.open("klein", 6200, D); m.open("2fl", 9000, D); m.open("1fl", W, 6800); m.open("1fl", 0, 6800);
  m.room("Wohnen", "wohnen", 3000, 2500, { floor: "fischgraet:eiche" }); m.room("Küche", "kueche", 9000, 2500, { floor: "fliese60:hellgrau", wall: "farbe:greige" }); m.room("Büro", "buero", 1700, 7000, { wall: "farbe:salbei" }); m.room("Flur", "flur", 4200, 6000, { floor: "fliese60:hellgrau" }); m.room("WC", "wc", 6200, 8000, { floor: "sechseck:petrol", wall: "farbe:hellgrau" }); m.room("Technik", "technik", 9000, 7000, { floor: "fliese30:grau" });
  const st = m.item("treppe-gerade", 6720, 6100 - 900 + 1000, 0, { w: 950, d: 1 }); h.items.pop(); void st;
  m.item("treppe-l", 5950, 6100, 180, { w: 2550, d: 2250, h: 2800 });
  m.storey = og.id; m.shell(0, 0, W, D, A);
  m.wall([183, 4900], [W - 183, 4900], T); m.wall([5200, 183], [5200, 4900], I); m.wall([3300, 4900], [3300, D - 183], I); m.wall([7300, 4900], [7300, D - 183], I);
  m.open("glatt", 2500, 4900, 0); h.openings.pop(); m.open("glatt", 3300, 5500, 1); m.open("glatt", 4350, 4900, 1); m.open("glatt", 7300, 5400, 2); m.open("glatt", 5800, 4900, 0); h.openings.pop();
  m.open("boden2", 0, 2700); m.open("boden2", W, 2700); m.open("1fl", 0, 6500); m.open("klein", W, 6300);
  m.open("glatt", 5200, 4300, 2);
  m.room("Schlafen", "schlafen", 2500, 2500, { floor: "dielen:eiche-hell", wall: "farbe:taube" }); m.room("Kind", "kind", 8000, 2500, { floor: "dielen:ahorn", wall: "farbe:mint" }); m.room("Kind 2", "kind", 1700, 6500, { floor: "dielen:ahorn", wall: "punkte:ocker" }); m.room("Galerie", "sonstiges", 5000, 5400); m.room("Bad", "bad", 9000, 6500, { floor: "fliese60:anthrazit", wall: "fliese60:weiss" });
  m.roof("sattel", 0, 0, W, D, 1300, "dachziegel:anthrazit", 38);
  h.roofs[0].parts.push({ id: newId("p"), kind: "pv", face: 0, u: 0, v: -2900, w: 6800, h: 3500, nx: 6, ny: 2 }, { id: newId("p"), kind: "fenster", face: 1, u: -3300, v: -2700, w: 940, h: 1400 }, { id: newId("p"), kind: "fenster", face: 1, u: 3500, v: -2700, w: 940, h: 1400 });
  m.storey = eg.id; m.furnishAll();
  garden(m, W, D); m.storey = eg.id; m.item("mann", 3900, 6400, 40, { walks: true }); m.item("frau", 5200, 1500, 200, { walks: true }); m.storey = og.id; m.item("maedchen", 8300, 2400, 120, { walks: true });
  return h;
}
function garden(m: Maker, W: number, D: number): void {
  m.storey = m.h.ground;
  m.zone("flaeche", [[300, -4200], [W * 0.62, -4200], [W * 0.62, -60], [300, -60]], "bodendielen:bangkirai", { h: 110, name: "Terrasse" }); m.zone("flaeche", [[3300, D + 60], [5100, D + 60], [5100, D + 6000], [3300, D + 6000]], "pflaster:grau", { name: "Weg" }); m.zone("flaeche", [[W + 800, D - 1200], [W + 4600, D - 1200], [W + 4600, D + 6000], [W + 800, D + 6000]], "pflaster:anthrazit", { name: "Einfahrt" });
  m.zone("pool", [[W * 0.7, -9000], [W * 0.7 + 3800, -9000], [W * 0.7 + 3800, -3200], [W * 0.7, -3200]], "mosaik:blau", { h: 1450, name: "Pool" }); m.zone("hecke", [[-4500, D + 6000], [-4500, -11500], [W + 6200, -11500], [W + 6200, D - 1500]], "hecke:gruen", { h: 1700 }); m.zone("beet", [[-3600, -2800], [-1900, -2800], [-1900, 3600], [-3600, 3600]], "erde:braun", { h: 180, name: "Beet" }); m.zone("zaun", [[-4500, D + 6000], [3000, D + 6000]], "zaun:anthrazit", { h: 1100 });
  const z = -m.h.terrain; for (const [id, x, y, r] of [["baum", -900, -8600, 20], ["bluetenbaum", -1800, D + 3400, 0], ["obstbaum", W + 3600, -9200, 0], ["hortensie", -900, -700, 0], ["hortensie", 7600, -900, 40], ["busch", W + 800, -1400, 0], ["liege", W * 0.7 - 1700, -7600, -90], ["liege", W * 0.7 - 1700, -6400, -90], ["sonnenschirm", W * 0.7 - 1500, -5300, 0], ["auto", W + 2700, D + 2300, 180], ["muelltonnen", 700, D + 600, 180], ["briefkasten", 5700, D + 5700, 180], ["buchsbaum", 3000, D + 700, 0], ["buchsbaum", 5400, D + 700, 0], ["aussengeraet", W + 480, 6900, 90]] as const) m.item(id, x, y, r, { z: id === "aussengeraet" ? 0 : z });
  for (const [id, x, y, r] of [["gartenset", 2000, -2300, 0], ["grill", 5600, -3700, 180], ["buchsbaum", 700, -500, 0]] as const) m.item(id, x, y, r, { z: z + 110 });
}
export function bungalow(): House {
  const eg = storey("Erdgeschoss", 2800), h = base("Bungalow", [eg], { ext: "klinker:sand" }), m = new Maker(h, eg.id), W = 13800, D = 9600, A = "klinker", I = "ks115", T = "ks175";
  m.shell(0, 0, W, D, A); m.wall([232, 5200], [W - 232, 5200], T); m.wall([8200, 232], [8200, 5200], T); m.wall([4000, 5200], [4000, D - 232], I); m.wall([6300, 6700], [6300, D - 232], I); m.wall([4000, 6700], [W - 232, 6700], I); m.wall([9700, 6700], [9700, D - 232], I);
  m.open("haus", W, 5950, 2); m.open("hebeschiebe", 3500, 0); m.open("boden2", 6900, 0); m.open("boden2", 0, 2600); m.open("boden2", 11000, 0); m.open("2fl", W, 2600); m.open("2fl", 2000, D); m.open("klein", 5200, D); m.open("2fl", 8000, D); m.open("2fl", 11700, D); m.open("1fl", 0, 7400);
  m.open("licht", 6900, 5200, 0, 885); m.open("glatt", 8900, 5200, 2); m.open("glatt", 4000, 5950, 1); m.open("glatt", 5700, 6700, 0); m.open("glatt", 9000, 6700, 1); m.open("glatt", 10400, 6700, 0);
  m.room("Wohnen und Kochen", "wohnen", 4000, 2500, { floor: "dielen:raeucher" }); m.room("Schlafen", "schlafen", 11000, 2500, { wall: "farbe:altrosa" }); m.room("Küche", "kueche", 2000, 7400, { floor: "schach:anthrazit" }); m.room("Bad", "bad", 5200, 8200, { floor: "marmor:carrara", wall: "metro:petrol" }); m.room("Kind", "kind", 8000, 8200, { wall: "farbe:gelb" }); m.room("Büro", "buero", 11700, 8200); m.room("Flur", "flur", 7000, 5950, { floor: "zement:petrol" });
  m.roof("walm", 0, 0, W, D, 2800, "frankfurter:anthrazit", 25); m.furnishAll(); garden(m, W, D); m.storey = eg.id; m.item("senior", 5000, 2600, 0, { walks: true }); m.item("hund", 3000, -5600, 60, { z: -150 }); return h;
}
export function flat(): House {
  const s = storey("Wohnung", 2700, 200), h = base("3-Zimmer-Wohnung", [s], { ext: "putz:sand", floor: "schiffsboden:eiche" }), m = new Maker(h, s.id), W = 10200, D = 8200, A = "ks-wdvs", I = "gk100";
  m.shell(0, 0, W, D, A); m.wall([5300, 183], [5300, 4300], I); m.wall([183, 4300], [W - 183, 4300], "ks175"); m.wall([3300, 4300], [3300, D - 183], I); m.wall([7000, 4300], [7000, D - 183], I); m.wall([3300, 6400], [5200, 6400], I); m.wall([5200, 6400], [5200, D - 183], I);
  m.open("haus", 6100, D, 2); m.open("hebeschiebe", 2700, 0); m.open("boden2", 7700, 0); m.open("2fl", 0, 2300); m.open("2fl", 1700, D); m.open("klein", 4250, D); m.open("2fl", 8600, D); m.open("licht", 4300, 4300, 0, 885); m.open("glatt", 6100, 4300, 1); m.open("glatt", 3300, 5200, 1); m.open("glatt", 4500, 6400, 0); m.open("glatt", 7000, 5200, 2);
  m.room("Wohnen", "wohnen", 2700, 2300); m.room("Schlafen", "schlafen", 7700, 2300, { wall: "farbe:nacht" }); m.room("Küche", "kueche", 1700, 6300, { floor: "fliese60:beige" }); m.room("Bad", "bad", 4250, 7300, { floor: "fliese60:anthrazit", wall: "fliese60:weiss" }); m.room("Kind", "kind", 8600, 6300, { wall: "farbe:himmel" }); m.room("Flur", "flur", 6100, 5400); m.furnishAll(); m.item("frau", 2700, 2700, 0, { walks: true }); return h;
}
export function hall(): House {
  const eg = storey("Halle", 6500, 250), h = base("Halle mit Büro", [eg], { ext: "trapez:silber", floor: "estrich:grau", int: "farbe:hellgrau", lawn: "asphalt:grau" }), m = new Maker(h, eg.id), W = 24000, D = 15000;
  m.shell(0, 0, W, D, "beton-wdvs"); m.wall([18000, 183], [18000, D - 183], "ks240"); m.wall([18000, 5000], [W - 183, 5000], "gk125"); m.wall([18000, 7000], [W - 183, 7000], "gk125");
  m.open("hallentor", 6000, 0); m.open("hallentor", 12500, 0); m.open("haus", W, 6000, 2); m.open("stahl", 18000, 6000, 2); m.open("glas", 20500, 5000, 0); m.open("glas", 20500, 7000, 1); m.open("band", 5000, D); m.open("band", 10000, D); m.open("band", 14500, D); m.open("3fl", W, 2500); m.open("3fl", W, 10500); m.open("3fl", 21000, 0); m.open("3fl", 21000, D);
  m.room("Produktion", "halle", 9000, 8000); m.room("Büro", "buero", 21000, 2500, { floor: "teppich:anthrazit" }); m.room("Empfang", "flur", 21000, 6000, { floor: "fliese60:hellgrau" }); m.room("Besprechung", "essen", 21000, 10500, { floor: "teppich:blau" }); m.roof("flach", 0, 0, W, D, 6700, "kies:hellgrau", 0); m.furnishAll(["Besprechung"]); m.item("konferenz", 21000, 10800, 90); m.item("whiteboard", 21000, D - 210, 0, { rot: 0 }); m.item("handwerker", 9000, 5000, 0, { walks: true }); m.item("mann2", 21000, 6000, 0, { walks: true });
  m.zone("flaeche", [[2000, -9000], [17000, -9000], [17000, -60], [2000, -60]], "pflaster:grau", { name: "Hof" }); m.item("transporter", 5000, -5000, 160, { z: -90 }); return h;
}
export interface Wizard { w: number; d: number; storeys: number; cellar: boolean; roof: RoofKind; pitch: number; knee: number; ext: string; mat: string; wall: string; h: number }
export const WIZARD: Wizard = { w: 10500, d: 8500, storeys: 2, cellar: false, roof: "sattel", pitch: 38, knee: 1200, ext: "putz:weiss", mat: "dachziegel:anthrazit", wall: "ks-wdvs", h: 2800 };
/** Rohbau nach Maß: Außenwände, Geschosse, Dach, Haustür und Fenster, noch ohne Innenwände */
export function shellHouse(o: Wizard): House {
  const S: Storey[] = []; if (o.cellar) S.push(storey("Keller", 2600)); const names = ["Erdgeschoss", "Obergeschoss", "2. Obergeschoss", "3. Obergeschoss", "4. Obergeschoss", "5. Obergeschoss"], sloped = o.roof !== "flach" && o.storeys > 1 && o.knee < o.h - 300; for (let i = 0; i < o.storeys; i++) S.push(storey(i === o.storeys - 1 && sloped ? "Dachgeschoss" : names[i] ?? `${i}. Obergeschoss`, o.h));
  const h = base("Mein Haus", S, { ext: o.ext }); h.ground = S[o.cellar ? 1 : 0].id; const m = new Maker(h, h.ground);
  for (const [i, s] of S.entries()) {
    m.storey = s.id; m.shell(0, 0, o.w, o.d, s.id === h.ground || !o.cellar || i ? o.wall : "beton-wdvs"); const top = i === S.length - 1 && sloped; if (o.cellar && !i) { m.open("keller", o.w * 0.25, 0); m.open("keller", o.w * 0.75, 0); continue; }
    if (s.id === h.ground) { m.open("haus", o.w * 0.5, o.d, 2); if (o.w > 6000) m.open("hebeschiebe", o.w * 0.35, 0); m.open("2fl", o.w * 0.82, 0); }
    else if (!top) { m.open("2fl", o.w * 0.25, 0); m.open("2fl", o.w * 0.75, 0); m.open("2fl", o.w * 0.5, o.d); }
    for (const x of [0, o.w]) m.open("2fl", x, o.d * 0.5); if (!top) { m.open("2fl", o.w * 0.2, o.d); m.open("2fl", o.w * 0.8, o.d); }
    if (i + 1 < S.length) m.item("treppe-u", o.w * 0.5, o.d - 183 - 1600, 180, { h: s.h });
  }
  if (o.cellar) { m.storey = S[0].id; m.item("treppe-u", o.w * 0.5, o.d - 1800, 180, { h: S[0].h }); } m.storey = S.at(-1)!.id; m.roof(o.roof, 0, 0, o.w, o.d, o.roof === "flach" ? o.h + 200 : S.length > (o.cellar ? 2 : 1) ? o.knee : o.h, o.roof === "flach" ? "kies:hellgrau" : o.mat, o.pitch); return h;
}
export const TEMPLATES: { id: string; name: string; text: string; make: () => House }[] = [
  { id: "haus", name: "Einfamilienhaus", text: "Zwei Geschosse, Satteldach, Garten mit Pool, eingerichtet", make: familyHouse }, { id: "bungalow", name: "Bungalow", text: "Alles auf einer Ebene, Walmdach, Klinker", make: bungalow }, { id: "wohnung", name: "Wohnung", text: "Drei Zimmer, Küche, Bad, für den Umbau", make: flat }, { id: "halle", name: "Halle mit Büro", text: "Produktion mit Toren, Büro und Besprechung", make: hall },
];
export const roomAtInfo = (h: House, storeyId: string, r: RoomInfo): boolean => level(h, storeyId).rooms.some((x) => inRoom(x, r.at));
