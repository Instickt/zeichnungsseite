/** Türen, Fenster, Durchgänge und Tore: Auswahl und Aufbau. Örtlich: x entlang der Wand, y quer (vorn = rechte Wandseite), z = Höhe */
import { Kit, type Op } from "./kit";
import type { Opening, OpeningKind } from "./model";

export interface OpeningDef { kind: OpeningKind; style: string; name: string; w: number; h: number; sill: number; color: string; /** Schall- und Wärmewert vom Fenster (Orientierung) */ u?: number }
const F = (style: string, name: string, w: number, h: number, sill: number): OpeningDef => ({ kind: "fenster", style, name, w, h, sill, color: "#f4f4f1", u: 0.95 }), T = (style: string, name: string, w: number, h = 2010, color = "#f1f0ec"): OpeningDef => ({ kind: "tuer", style, name, w, h, sill: 0, color });
export const OPENINGS: OpeningDef[] = [
  F("1fl", "Fenster 1-flügelig", 1010, 1260, 900), F("2fl", "Fenster 2-flügelig", 1510, 1260, 900), F("3fl", "Fenster 3-flügelig", 2260, 1260, 900), F("fest", "Festverglasung", 1510, 1260, 900), F("sprossen", "Sprossenfenster", 1260, 1385, 850), F("band", "Lichtband", 2500, 600, 1600), F("klein", "Badfenster", 760, 760, 1350), F("rund", "Achteckfenster", 800, 800, 1200),
  F("boden1", "Bodentiefes Fenster", 1010, 2260, 0), F("boden2", "Terrassentür 2-flügelig", 2010, 2260, 0), F("hebeschiebe", "Hebe-Schiebetür", 3510, 2260, 0), F("keller", "Kellerfenster", 1000, 500, 1700),
  T("glatt", "Zimmertür", 885), T("glatt", "Breite Tür (barrierefrei)", 1010), T("licht", "Tür mit Glas", 885), T("glas", "Glastür", 885, 2010, "#cfe3ea"), T("schiebe", "Schiebetür vor der Wand", 950), T("tasche", "Schiebetür in der Wand", 885), T("doppel", "Doppeltür", 1510), T("landhaus", "Landhaustür", 885), T("holz", "Holztür Eiche", 885, 2010, "#b98d5b"), T("stahl", "Stahltür", 1010, 2010, "#8d979d"),
  T("haus", "Haustür", 1110, 2130, "#43484c"), T("hausseite", "Haustür mit Seitenteil", 1635, 2130, "#43484c"),
  { kind: "durchgang", style: "offen", name: "Durchgang", w: 1010, h: 2130, sill: 0, color: "#f1f0ec" }, { kind: "durchgang", style: "breit", name: "Breiter Durchgang", w: 2010, h: 2260, sill: 0, color: "#f1f0ec" }, { kind: "durchgang", style: "nische", name: "Durchreiche", w: 1200, h: 1000, sill: 1000, color: "#f1f0ec" },
  { kind: "tor", style: "sektional", name: "Garagentor", w: 2500, h: 2125, sill: 0, color: "#eceeee" }, { kind: "tor", style: "sektional", name: "Doppelgaragentor", w: 5000, h: 2125, sill: 0, color: "#eceeee" }, { kind: "tor", style: "hallentor", name: "Hallentor", w: 4000, h: 4500, sill: 0, color: "#b5babd" }, { kind: "tor", style: "rolltor", name: "Rolltor", w: 3000, h: 3000, sill: 0, color: "#b5babd" },
];
export const openingName = (o: Opening): string => (OPENINGS.find((d) => d.kind === o.kind && d.style === o.style && d.w === o.w) ?? OPENINGS.find((d) => d.kind === o.kind && d.style === o.style))?.name ?? { tuer: "Tür", fenster: "Fenster", durchgang: "Durchgang", tor: "Tor" }[o.kind];
export const openingColor = (o: Opening): string => o.color ?? OPENINGS.find((d) => d.kind === o.kind && d.style === o.style)?.color ?? "#f4f4f1";
/** schwenkt um eine Kante */
export const swings = (o: Opening): boolean => o.kind === "tuer" && !["schiebe", "tasche"].includes(o.style);
export const slides = (o: Opening): boolean => o.kind === "tuer" && ["schiebe", "tasche"].includes(o.style);

export interface Leaf { ops: Op[]; /** Angel bei x */ x: number; y: number; /** 1 = öffnet mit positivem Winkel */ dir: number; slide?: number }
/** fester Teil (Rahmen, Glas, Fensterbank) und bewegliche Flügel; `out` = Außenseite: 1 = links, −1 = rechts, 0 = innen */
export function buildOpening(o: Opening, t: number, out: 1 | -1 | 0): { fixed: Op[]; leaves: Leaf[] } {
  const c = openingColor(o), k = new Kit([c]), leaves: Leaf[] = [], W = o.w / 2, z0 = o.sill, H = o.h, STEEL = "#b9bec2", GLASS = "#bfdbe6";
  const y = out ? out * (t / 2 - Math.min(90, t * 0.32)) : 0;
  const sash = (q: Kit, x0: number, x1: number, a: number, b: number, yy: number, f = 62, d = 70, handle = 0) => {
    const m = (x0 + x1) / 2, w = x1 - x0; q.box("1", x0 + f / 2, yy, a, f, d, b - a, 4).box("1", x1 - f / 2, yy, a, f, d, b - a, 4).box("1", m, yy, a, w - 2 * f, d, f, 4).box("1", m, yy, b - f, w - 2 * f, d, f, 4).box(GLASS, m, yy, a + f, w - 2 * f, 22, b - a - 2 * f, 0, "glas");
    if (handle) { const i = out ? -out : -1; q.box(STEEL, handle > 0 ? x1 - f / 2 : x0 + f / 2, yy + i * (d / 2 + 14), (a + b) / 2 - 20, 16, 24, 110, 6, "metall"); }
  };
  if (o.kind === "fenster") {
    const s = o.style;
    if (s === "rund") {
      const n = 8, f = 66; for (let i = 0; i < n; i++) { const a = (i * Math.PI) / 4, R = W - f / 2; k.box("1", Math.cos(a) * R, y, z0 + H / 2 + Math.sin(a) * R - f / 2, f * 1.05, 70, f, 0, "matt", { ry: (-a * 180) / Math.PI }); } k.cyl(GLASS, 0, y, z0 + H / 2, W - 30, 22, "glas", W - 30, "y");
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.poly("1", 0, 0.1, [[0, 0], [1, 0], [0, 1]], "matt", sx * 1e-3, sz * 1e-3);
      k.ops = k.ops.filter((p) => p.t !== "poly"); k.ring("1", 0, y, z0 + H / 2, W - 34, 34, "y", "matt");
      sash(k, -W, W, z0, z0 + H, y, 20, 60);
    } else if (s === "hebeschiebe") { sash(k, -W, W, z0, z0 + H, y, 50, 150); sash(k, -W + 40, 40, z0 + 40, z0 + H - 40, y - 34, 80, 60, 1); sash(k, -40, W - 40, z0 + 40, z0 + H - 40, y + 34, 80, 60); }
    else {
      const n = s === "3fl" ? 3 : s === "2fl" || s === "boden2" ? 2 : 1, f = 40, w = (o.w - 2 * f) / n; sash(k, -W, W, z0, z0 + H, y, f, 90);
      for (let i = 0; i < n; i++) { const a = -W + f + w * i; sash(k, a, a + w, z0 + f, z0 + H - f, y, s === "fest" || s === "band" ? 30 : 68, 76, s === "fest" || s === "band" ? 0 : n > 1 && i === 0 ? 1 : -1); if (s === "sprossen") { k.box("1", a + w / 2, y, z0 + f, 26, 50, H - 2 * f); for (const q of [1 / 3, 2 / 3]) k.box("1", a + w / 2, y, z0 + f + (H - 2 * f) * q, w, 50, 26); } }
    }
    // Fensterbänke innen und außen
    if (out && z0 > 100) { k.box("#8f979c", 0, out * (t / 2 + 5), z0 - 22, o.w + 60, Math.abs(t / 2 - Math.abs(y)) * 1 + 90, 20, 3, "metall"); k.box("#e7e3da", 0, -out * (t / 4 + 20), z0 - 22, o.w + 40, t / 2 + 80 - Math.min(90, t * 0.32) / 2, 24, 4, "glanz"); }
    if (o.shade && out) { k.box("#d5d8da", 0, out * (t / 2 + 40), z0 + H - 20, o.w + 60, 160, 200, 8); for (let i = 0; i < 6; i++) k.box("#c3c8cb", 0, out * (t / 2 + 60), z0 + H - 60 - i * 42, o.w + 10, 12, 38, 3); for (const x of [-1, 1]) k.box("#d5d8da", x * (W + 14), out * (t / 2 + 40), z0, 34, 60, H); }
  } else if (o.kind === "tuer") {
    const s = o.style, zarge = 60, d = t + 24, frame = s === "glas" ? "#b9bec2" : c;
    if (s !== "schiebe") { for (const x of [-1, 1]) k.box(frame, x * (W - 12), 0, 0, 24, d, H); k.box(frame, 0, 0, H - 24, o.w, d, 24); for (const q of [-1, 1]) { for (const x of [-1, 1]) k.box(frame, x * (W + zarge / 2 - 14), q * (t / 2 + 8), 0, zarge, 16, H + zarge - 14, 3); k.box(frame, 0, q * (t / 2 + 8), H - 14, o.w + zarge * 2 - 28, 16, zarge, 3); } }
    const side = s === "hausseite" ? o.w * 0.3 : 0; if (side) sash(k, W - side - 12, W - 24, 20, H - 24, 0, 60, 80);
    const lw0 = o.w - 48 - side, two = s === "doppel", lw = two ? lw0 / 2 : lw0, flipX = o.flip & 1 ? -1 : 1, open = o.flip & 2 ? -1 : 1;
    const make = (hx: number, sx: number, w: number): Leaf => {
      // Blatt hängt bei x = 0 und reicht nach sx
      const q = new Kit([c]), m = (sx * w) / 2, dk = 42, hh = H - 34;
      if (s === "glas") { q.box(GLASS, m, 0, 8, w, 10, hh, 0, "glas"); q.box(STEEL, m, 0, 8, w, 14, 40, 0, "metall"); }
      else if (s === "licht") { const f = 130; q.box("1", m, 0, 8, w, dk, 260, 2).box("1", m, 0, hh - 122, w, dk, 130, 2); for (const e of [-1, 1]) q.box("1", m + (e * (w - f)) / 2, 0, 260, f, dk, hh - 380, 2); q.box("#dcebee", m, 0, 260, w - 2 * f, 10, hh - 380, 0, "glas"); }
      else { q.box("1", m, 0, 8, w, s.startsWith("haus") ? 68 : dk, hh, 2); if (s === "landhaus" || two) for (const [a, b] of [[0.08, 0.42], [0.5, 0.92]]) for (const e of [-1, 1]) { q.box("1", m, e * (dk / 2 + 3), hh * a, w - 200, 8, hh * (b - a), 3); q.box("1", m, e * (dk / 2 + 6), hh * a + 45, w - 290, 8, hh * (b - a) - 90, 3); } if (s.startsWith("haus")) { q.box("#26323a", m - sx * w * 0.2, 0, hh * 0.15, 130, 74, hh * 0.7, 0, "glanz"); q.box(STEEL, m + sx * (w / 2 - 110), 34 * open * -1 + 0, hh * 0.25, 30, 60, hh * 0.5, 12, "metall"); } }
      if (!slides(o)) for (const e of [-1, 1]) { q.box(STEEL, sx * (w - 60), e * 46, 1040, 18, 50, 18, 4, "metall"); q.box(STEEL, sx * (w - 115), e * 68, 1040, 130, 16, 18, 6, "metall"); } else for (const e of [-1, 1]) q.box("#3a3f43", sx * (w - 60), e * 23, 950, 24, 8, 180, 3, "metall");
      return { ops: q.ops, x: hx, y: 0, dir: sx * open };
    };
    if (slides(o)) { const l = make(-flipX * (o.w / 2), flipX, s === "schiebe" ? o.w + 60 : o.w - 24); if (s === "schiebe") { l.y = open * (t / 2 + 34); k.box("#3a3f43", (-flipX * o.w) / 2, l.y, H + 30, o.w * 2, 20, 50, 0, "metall"); } leaves.push({ ...l, slide: -flipX * (o.w - 80) }); }
    else if (two) { leaves.push(make(-W + 24, 1, lw)); leaves.push({ ...make(W - 24, -1, lw), dir: -open }); }
    else leaves.push(make(flipX > 0 ? -W + 24 : W - 24 - side, flipX, lw));
  } else if (o.kind === "tor") {
    const n = o.style === "rolltor" ? Math.round(H / 100) : Math.max(4, Math.round(H / 500)), yy = out ? out * (t / 2 - 90) : 0;
    for (let i = 0; i < n; i++) { k.box("1", 0, yy, (i * H) / n + 2, o.w, 45, H / n - 5, o.style === "rolltor" ? 8 : 3, o.style === "rolltor" ? "metall" : "matt"); if (o.style === "hallentor" && i === 3) for (let j = 0; j < 5; j++) k.box("#26323a", (j - 2) * o.w * 0.18, yy, (i * H) / n + 90, o.w * 0.14, 52, H / n - 190, 20, "glanz"); }
    for (const x of [-1, 1]) k.box("#8d979d", x * (W + 20), -yy * 0.2, 0, 60, 60, H, 0, "metall");
  }
  return { fixed: k.ops, leaves };
}
/** Drehflügel in Wandkoordinaten: Angel, geschlossenes und offenes Ende */
export function swing(o: Opening): { hinge: [number, number]; shut: [number, number]; open: [number, number]; r: number }[] {
  if (!swings(o)) return [];
  const W = o.w / 2, side = o.style === "hausseite" ? o.w * 0.3 : 0, w = o.w - 48 - side, y = o.flip & 2 ? -1 : 1, one = (hx: number, sx: number, r: number) => ({ hinge: [hx, 0] as [number, number], shut: [hx + sx * r, 0] as [number, number], open: [hx, y * r] as [number, number], r });
  if (o.style === "doppel") return [one(-W + 24, 1, w / 2), one(W - 24, -1, w / 2)];
  return [o.flip & 1 ? one(W - 24 - side, -1, w) : one(-W + 24, 1, w)];
}
