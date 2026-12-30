/** Statik als Vordimensionierung mit Faustformeln (Skript „Vordimensionierung“, Hochschule Bochum; Schnee nach DIN EN 1991-1-3). Zum Planen gedacht, der Nachweis kommt vom Tragwerksplaner. */
import { pointInPolygon, polygonArea } from "../plan/polygon";
import type { Point } from "../viewport";
import { de, mt, type Check } from "./checks";
import { inRoom, isStair, level, outerWalls, segDist, turn, type Room } from "./geo";
import { above, below, clearHeight, elevation, storeyOf, type House, type SnowZone } from "./model";

/** Mindestwert der Schneelast am Boden je Zone in kN/m² */
export const SNOW: Record<SnowZone, number> = { "1": 0.65, "1a": 0.65 * 1.25, "2": 0.85, "2a": 0.85 * 1.25, "3": 1.1 };
export const snowGround = (h: House): number => Math.max(SNOW[h.site.snow], h.site.sk || 0);
/** Formbeiwert µ1 */
export const mu = (pitch: number): number => (pitch <= 30 ? 0.8 : pitch < 60 ? (0.8 * (60 - pitch)) / 30 : 0);
/** nötige Dicke einer Stahlbetondecke in mm; `l` = Stützweite in mm, `k` = Anteil der Ersatzstützweite */
export function slabFor(l: number, k = 0.9): number { const li = (l / 1000) * k, d = li < 4.29 ? li / 35 : (li * li) / 150; return Math.max(160, Math.ceil((d * 1000 + 30) / 10) * 10); }
/** kleinste Breite eines Raums über alle Richtungen seiner Wände: So weit spannt die Decke */
export function spanOf(P: Point[]): number { let best = Infinity; P.forEach((a, i) => { const b = P[(i + 1) % P.length], w = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI, Y = P.map((p) => turn(p, -w).y); if (Math.hypot(b.x - a.x, b.y - a.y) > 200) best = Math.min(best, Math.max(...Y) - Math.min(...Y)); }); return Number.isFinite(best) ? best : 0; }
/** Gesamtlast je m² Geschossfläche in kN, Eigengewicht und Nutzung zusammen */
export const loadOf = (h: House): number => (h.site.use === "gewerbe" ? 13 : h.site.use === "wohnen" ? 10 : 11);
const COLS = /^(stuetze|saeule|stahlstuetze)/; export const isColumn = (def: string): boolean => COLS.test(def);

export interface Column { id: string; storey: string; at: Point; /** Einflussfläche in m² */ area: number; /** Geschosse darüber, die mit auf ihr stehen */ floors: number; F: number; /** nötiger Querschnitt Stahlbeton in cm² */ need: number; have: number; steel: boolean }
/** Einflussfläche jeder Stütze: Jeder Punkt der Decke geht zur nächsten Stütze oder Wand */
export function columns(h: House): Column[] {
  const out: Column[] = [];
  h.storeys.forEach((s, si) => {
    const C = h.items.filter((i) => i.storey === s.id && isColumn(i.def)); if (!C.length) return; const lv = level(h, s.id), W = lv.walls.filter((w) => w.h === undefined && w.t >= 115), O = lv.outline, P = O.flat(); if (!P.length) return;
    const X = P.map((p) => p.x), Y = P.map((p) => p.y), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), st = Math.max(200, Math.max(x1 - x0, y1 - y0) / 90), A = new Map<string, number>();
    for (let x = x0 + st / 2; x < x1; x += st) for (let y = y0 + st / 2; y < y1; y += st) { const p = { x, y }; if (!O.some((o) => pointInPolygon(p, o))) continue; let m = Infinity, id = ""; for (const c of C) { const d = Math.hypot(c.x - x, c.y - y); if (d < m) { m = d; id = c.id; } } for (const w of W) if (segDist(p, w.a, w.b) < m) { id = ""; break; } if (id) A.set(id, (A.get(id) ?? 0) + (st * st) / 1e6); }
    // zählt nur Geschosse, die wirklich darüber liegen
    for (const c of C) { const floors = Math.max(1, h.storeys.slice(si + 1).filter((u) => level(h, u.id).outline.some((o) => pointInPolygon(c, o))).length + (h.roofs.length ? 0.4 : 0.6)), a = A.get(c.id) ?? 0, F = a * loadOf(h) * floors; out.push({ id: c.id, storey: s.id, at: { x: c.x, y: c.y }, area: a, floors, F, need: Math.max(400, 0.59 * F), have: (c.w * c.d * (c.def === "saeule" ? Math.PI / 4 : 1)) / 100, steel: c.def === "stahlstuetze" }); }
  });
  return out;
}
export interface Span { storey: string; room: Room; l: number; need: number; have: number }
/** Decken über jedem Raum; Stützen im Raum teilen die Spannweite */
export function spans(h: House): Span[] {
  return h.storeys.flatMap((s) => { const up = above(h, s.id); if (!up || !level(h, up.id).outline.length) return []; return level(h, s.id).rooms.filter((r) => r.area > 3 && r.info?.use !== "terrasse").map((r) => { const C = h.items.filter((i) => i.storey === s.id && isColumn(i.def) && inRoom(r, i)).length, l0 = spanOf(r.pts), l = C ? Math.min(l0, Math.sqrt((r.area * 1e6) / (C + 1)) * 1.1) : l0; return { storey: s.id, room: r, l, need: C ? Math.max(200, slabFor(l, 0.8)) : slabFor(l), have: up.slab }; }); });
}
export interface Ground { /** gesamtes Gewicht in kN */ N: number; foot: number; /** Pressung unter einer durchgehenden Platte in kN/m² */ p: number; wall: number; /** Breite Streifenfundament in mm */ strip: number; raft: number; piles: boolean }
export function foundation(h: House): Ground {
  const g = Math.max(0, h.storeys.findIndex((s) => level(h, s.id).outline.length)), low = h.storeys[g] ?? h.storeys[0], foot = level(h, low.id).outline.reduce((s, o) => s + Math.abs(polygonArea(o)), 0) / 1e6, floors = h.storeys.filter((s) => level(h, s.id).outline.length), N = floors.reduce((s, x) => s + level(h, x.id).outline.reduce((q, o) => q + Math.abs(polygonArea(o)), 0) / 1e6, 0) * loadOf(h);
  const W = level(h, low.id).walls.filter((w) => w.h === undefined && w.t >= 175), L = W.reduce((s, w) => s + Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y), 0) / 1000, wall = L ? N / L : 0, sigma = Math.max(50, h.site.soil), p = foot ? N / foot : 0;
  return { N, foot, p, wall, strip: Math.max(500, Math.ceil(((1.2 * wall) / sigma) * 20) * 50), raft: Math.max(300, floors.length * 100), piles: p * 1.2 > sigma };
}

const FAUST = "Faustformel, Hochschule Bochum";
export function staticChecks(h: House): Check[] {
  const out: Check[] = []; if (!h.walls.length) return [{ level: "info", title: "Noch kein Gebäude", text: "Zeichne zuerst Wände oder einen Raum." }];
  const sk = snowGround(h); for (const r of h.roofs) { const s = mu(r.pitch) * sk, l = Math.min(r.w, r.d); out.push({ level: s > 1.2 ? "info" : "ok", title: `Schnee auf dem Dach: ${de(s)} kN/m²`, text: `Das sind rund ${de(s * 100, 0)} kg je m². ${l <= 7500 ? "Sparren- oder Pfettendach aus Holz ist möglich." : l <= 15000 ? "Bei dieser Breite braucht das Dach Binder oder eine Mittelpfette mit Stützen." : `Bei ${mt(l)} m Breite: Fachwerkbinder, etwa ${de(l / 15000, 1)} bis ${de(l / 10000, 1)} m hoch, oder Stahlrahmen mit etwa ${de(l / 350, 0)} cm Trägerhöhe.`}`, law: "DIN EN 1991-1-3, Schneezone " + h.site.snow, storey: r.storey, ids: [r.id], at: { x: r.x, y: r.y } }); }
  const S = spans(h), byRoom = new Map<string, Span & { n: number }>(); for (const s of S) if (s.need > s.have + 5) { const k = `${Math.round(s.room.center.x / 200)},${Math.round(s.room.center.y / 200)},${s.need}`, w = byRoom.get(k); if (w) w.n++; else byRoom.set(k, { ...s, n: 1 }); }
  for (const s of [...byRoom.values()].sort((a, b) => b.l - a.l).slice(0, 8)) out.push({ level: "warn", title: `Decke über ${s.room.name} spannt ${mt(s.l)} m`, text: `${s.l <= 6500 ? `Stahlbeton braucht etwa ${de(s.need / 10, 0)} cm, geplant sind ${de(s.have / 10, 0)} cm. Mach die Decke dicker oder stell eine tragende Wand oder Stütze darunter.` : `Zu weit für eine einfache Decke. Möglich sind Stützen mit Unterzug (Höhe etwa ${de(s.l / 100, 0)} cm), Spannbeton-Hohldielen bis 15 m oder ein Stahlträger (etwa ${de(s.l / 200, 0)} cm).`}${s.n > 1 ? ` Gilt für ${s.n} Geschosse.` : ""}`, law: FAUST, storey: s.storey, at: s.room.center });
  if (S.length && !byRoom.size) out.push({ level: "ok", title: "Decken", text: `Größte Spannweite ${mt(Math.max(...S.map((s) => s.l)))} m, die geplante Dicke reicht nach Faustformel.`, law: FAUST });
  const C = columns(h), thin = C.filter((c) => !c.steel && c.need > c.have + 1).sort((a, b) => b.F - a.F); for (const c of thin.slice(0, 6)) { const a = Math.ceil(Math.sqrt(c.need) / 5) * 5; out.push({ level: "warn", title: `Stütze in ${storeyOf(h, c.storey).name} zu schlank`, text: `Trägt etwa ${de(c.F, 0)} kN aus ${de(c.area, 0)} m² und ${de(Math.floor(c.floors), 0)} ${c.floors < 2 ? "Geschoss" : "Geschossen"}. Nötig sind rund ${a} × ${a} cm Stahlbeton C30/37.`, law: FAUST, storey: c.storey, ids: [c.id], at: c.at }); }
  if (C.length && !thin.length) out.push({ level: "ok", title: "Stützen", text: `${C.length} Stützen, größte Last etwa ${de(Math.max(...C.map((c) => c.F)), 0)} kN.${C.some((c) => c.steel) ? " Stahlstützen legt der Statiker nach Knicken aus." : ""}`, law: FAUST });
  // tragende Wände übereinander
  let float = 0; for (const s of h.storeys) { const low = below(h, s.id); if (!low) continue; const L = level(h, low.id).walls, o = outerWalls(level(h, s.id)); for (const w of level(h, s.id).walls) { if (w.h !== undefined || w.t < 175 || (!o.has(w.id) && w.t < 175)) continue; const M = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 }; if (L.some((q) => segDist(M, q.a, q.b) < 250) || h.items.some((i) => i.storey === low.id && isColumn(i.def) && segDist(i, w.a, w.b) < 400) || !level(h, low.id).outline.length) continue; if (++float <= 4) out.push({ level: "warn", title: `Wand in ${s.name} steht auf keiner Wand`, text: "Darunter fehlt eine tragende Wand oder ein Unterzug. Schieb sie über eine Wand oder plan einen Träger ein.", storey: s.id, ids: [w.id], at: M }); } }
  const g = foundation(h); out.push({ level: g.piles ? "warn" : "info", title: g.piles ? "Boden reicht für eine Platte allein nicht" : `Gründung: Streifen etwa ${de(g.strip / 10, 0)} cm breit oder Platte ab ${de(g.raft / 10, 0)} cm`, text: `Das Gebäude wiegt mit Nutzung rund ${de(g.N / 10, 0)} t, das sind ${de(g.p, 0)} kN/m² unter der Platte bei ${de(h.site.soil, 0)} kN/m² zulässig. ${g.piles ? "Plan Pfähle, Keller oder eine größere Platte ein." : "Unterkante mindestens 80 cm tief, damit nichts auffriert."} Den Boden prüft ein Baugrundgutachten.`, law: FAUST });
  const top = Math.max(...h.storeys.map((s) => elevation(h, s.id) + s.h)), w = Math.max(...level(h, h.ground).outline.map((o) => spanOf(o)), 0) || Infinity; if (Number.isFinite(w) && top / w > 4) out.push({ level: "info", title: `Schlankes Gebäude (Höhe ${de(top / w, 1)}-mal die Breite)`, text: "Hier bestimmen Wind und Schwingungen die Statik. Plan einen steifen Kern um Treppen und Aufzüge, und lass die Windlast früh berechnen." });
  const st = h.items.filter((i) => isStair(i.def)).length, tall = h.storeys.find((s) => clearHeight(h, s.id) > 4000 && C.some((c) => c.storey === s.id)); if (st && tall) out.push({ level: "info", title: "Hohe Stützen", text: "Über 4 m Höhe entscheidet das Knicken. Als Faustwert ist eine Stütze mindestens so dick wie Höhe durch 13." });
  return out;
}
