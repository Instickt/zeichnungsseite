/** Bauordnung und Rettungswege als Vorprüfung nach Musterbauordnung, Muster-Hochhaus-Richtlinie, DIN 18065 und Arbeitsstättenregeln. Ersetzt keinen Bauantrag. */
import { polygonArea } from "../plan/polygon";
import type { Point } from "../viewport";
import { de, mt, type Check } from "./checks";
import { dist, inRoom, isStair, level, onWall, stair, terrain, terrainAround, type Room } from "./geo";
import { clearHeight, elevation, type House, type RoomUse } from "./model";
import { roomVolume } from "./quant";

const LIVE: ReadonlySet<RoomUse> = new Set<RoomUse>(["wohnen", "kueche", "essen", "schlafen", "kind", "buero", "halle"]);
export interface Klasse { gk: 1 | 2 | 3 | 4 | 5; /** Fußboden des höchsten Geschosses mit Aufenthaltsräumen über Gelände */ top: number; tower: boolean; units: number | null; gross: number; height: number; /** Grundfläche */ foot: number }
const footOf = (h: House, id: string): number => level(h, id).outline.reduce((s, o) => s + Math.abs(polygonArea(o)), 0) / 1e6;
export function klasse(h: House): Klasse {
  const g0 = h.storeys.findIndex((s) => s.id === h.ground), up = h.storeys.slice(g0), t = terrainAround(h).mean, live = up.filter((s) => level(h, s.id).rooms.some((r) => !r.info?.use || LIVE.has(r.info.use))), last = live.at(-1) ?? up[0];
  const top = elevation(h, last.id) - t, gross = up.reduce((s, x) => s + footOf(h, x.id), 0), units = h.site.flats ? h.site.flats * up.length : null, foot = Math.max(0, ...up.map((s) => footOf(h, s.id))), hi = up.at(-1)!, height = elevation(h, hi.id) + hi.h - t;
  const small = (units ?? 1) <= 2 && gross <= 400, gk = top <= 7000 ? (small ? 1 : 3) : top <= 13000 && (units === null || gross / Math.max(1, units) <= 400) ? 4 : 5;
  return { gk: gk as Klasse["gk"], top, tower: top > 22000, units, gross, foot, height };
}
const far = (r: Room, P: Point[]): { d: number; at: Point } => r.pts.reduce((m, c) => { const d = P.length ? Math.min(...P.map((p) => dist(p, c))) : Infinity; return d > m.d ? { d, at: c } : m; }, { d: -1, at: r.center });
/** Türen nach draußen mit ihrer Breite */
export function exits(h: House): { p: Point; w: number; id: string }[] {
  const lv = level(h, h.ground), O = new Set(lv.faces.filter((f) => f.side && !f.room).map((f) => f.wall.id)); return h.openings.flatMap((o) => { const w = lv.walls.find((x) => x.id === o.wall); return w && O.has(w.id) && o.kind !== "fenster" ? [{ p: onWall(w, o.s), w: o.w, id: o.id }] : []; });
}
/** Mindestbreite einer Tür im Fluchtweg nach ASR A1.8 */
export const doorFor = (n: number): number => (n <= 5 ? 800 : n <= 50 ? 900 : n <= 100 ? 1000 : n <= 200 ? 1050 : n <= 300 ? 1650 : 2250);

export function ruleChecks(h: House): Check[] {
  const g0 = h.storeys.findIndex((s) => s.id === h.ground), up = h.storeys.slice(g0), W: Check[] = [], I: Check[] = [], G: Check[] = []; if (!h.storeys.some((s) => level(h, s.id).rooms.length)) return [{ level: "info", title: "Noch keine Räume", text: "Zieh zuerst einen Raum auf. Danach prüft das Programm jeden Raum." }];
  const k = klasse(h), ground = terrain(h), out = exits(h), works = h.flow.steps.length > 0 || h.site.use === "gewerbe" || h.storeys.some((s) => level(h, s.id).rooms.some((r) => r.info?.use === "halle"));
  const warn = (c: Omit<Check, "level">) => W.push({ level: "warn", ...c }), info = (c: Omit<Check, "level">) => I.push({ level: "info", ...c }), good = (title: string, text: string, law: string) => G.push({ level: "ok", title, text, law });
  let small = 0, dark = 0, low = 0, escape = 0, reach = 0, tested = 0;
  for (const s of h.storeys) {
    const lv = level(h, s.id), z = elevation(h, s.id), its = h.items.filter((i) => i.storey === s.id), below = h.items.filter((i) => isStair(i.def) && h.storeys[h.storeys.findIndex((x) => x.id === i.storey) + 1]?.id === s.id), ST = [...its.filter((i) => isStair(i.def)), ...below], goal: Point[] = [...(s.id === h.ground ? out.map((o) => o.p) : []), ...ST.map((i) => ({ x: i.x, y: i.y }))], inUse = lv.rooms.filter((r) => r.info?.use !== "terrasse");
    if (s.id !== h.ground && inUse.length && !ST.length) warn({ title: `${s.name}: keine Treppe`, text: "Ohne Treppe fehlt der erste Rettungsweg. Setz eine Treppe ein.", law: "§ 33 MBO", storey: s.id, at: inUse[0].center });
    for (const r of inUse) {
      const use = r.info?.use, live = !!use && LIVE.has(use), at = { storey: s.id, at: r.center }, H = Math.min(clearHeight(h, s.id), roomVolume(h, s.id, r) / Math.max(0.1, r.area) * 1000);
      const open = h.openings.filter((o) => { const w = lv.walls.find((x) => x.id === o.wall); return w && lv.faces.some((f) => f.wall.id === w.id && f.room === r) && lv.faces.some((f) => f.wall.id === w.id && !f.room && f.side) && (() => { const c = onWall(w, o.s, w.t / 2 + 60), d = onWall(w, o.s, -w.t / 2 - 60); return inRoom(r, c) || inRoom(r, d); })(); });
      const win = open.filter((o) => o.kind === "fenster" || o.style === "licht" || o.style === "hausseite"), light = win.reduce((a, o) => a + (o.w * o.h) / 1e6, 0) + h.roofs.filter((q) => q.storey === s.id).reduce((a, q) => a + q.parts.filter((p) => p.kind !== "pv").reduce((b, p) => b + (p.w * p.h) / 1e6, 0), 0);
      if (live && use !== "halle") {
        tested++;
        if (H < 2395) {
          // Ausnahme der Musterbauordnung: kleine Wohnhäuser (Gebäudeklassen 1 und 2) und Räume im Dach
          const roofed = h.roofs.some((q) => q.storey === s.id), free = roofed || (k.gk <= 2 && h.site.use === "wohnen"); low++;
          (free ? info : warn)({ title: `${r.name}: im Mittel ${mt(H)} m hoch`, text: free ? `${roofed ? "Unter dem Dach" : "In kleinen Wohnhäusern"} geht das nach der Musterbauordnung. Manche Länder verlangen im Dach 2,20 bis 2,30 m über der halben Fläche.` : "Aufenthaltsräume brauchen mindestens 2,40 m lichte Höhe.", law: "§ 47 MBO", ...at });
        }
        if (light < r.area / 8 - 0.01) { dark++; warn({ title: `${r.name}: zu wenig Fenster`, text: `${de(light)} m² Fenster, nötig sind ${de(r.area / 8)} m² (ein Achtel der Fläche).`, law: "§ 47 MBO", ...at }); }
        if (use !== "kueche" && use !== "essen" && s.id !== h.ground && !h.storeys.slice(0, g0).includes(s) && !k.tower && ST.length < 2 && !win.some((o) => o.w >= 900 && o.h >= 1200 && o.sill <= 1200)) { escape++; info({ title: `${r.name}: kein Rettungsfenster`, text: "Je Wohnung und Geschoss braucht es einen zweiten Rettungsweg. Ein Fenster mit 90 × 120 cm und Brüstung bis 1,20 m reicht, wenn die Feuerwehr es erreicht.", law: "§§ 33, 37 MBO", ...at }); }
      }
      if (goal.length && r.area > 4) { const q = far(r, goal); if (q.d > 35000) { reach++; warn({ title: `${r.name}: Weg zu Treppe oder Ausgang ${de(q.d / 1000, 0)} m`, text: "Erlaubt sind höchstens 35 m Luftlinie. Setz einen weiteren Ausgang oder eine weitere Treppe näher heran.", law: "§ 35 MBO, ASR A2.3", storey: s.id, at: q.at }); } }
      if (use === "halle" || (works && use === "buero")) { const min = r.area <= 50 ? 2500 : r.area <= 100 ? 2750 : r.area <= 2000 ? 3000 : 3250; if (H < min - 5) warn({ title: `${r.name}: als Arbeitsraum zu niedrig`, text: `${mt(H)} m, für ${de(r.area, 0)} m² sind ${mt(min)} m vorgesehen.`, law: "ASR A1.2", ...at }); }
      if (use === "halle" && r.area > 200 && s.id === h.ground && open.filter((o) => o.kind !== "fenster").length < 2) warn({ title: `${r.name}: nur ein Ausgang`, text: "Große Hallen brauchen zwei Fluchtwege in verschiedene Richtungen. Ein Tor allein zählt nur mit Schlupftür.", law: "ASR A2.3", ...at });
      for (const o of win) { const w = lv.walls.find((x) => x.id === o.wall)!, p = onWall(w, o.s), fall = z + o.sill - ground(p), need = fall > 12000 ? 900 : 800; if (o.style !== "fest" && fall > 1000 && z - ground(p) > 1000 && o.sill < need) { small++; if (small <= 3) info({ title: `${r.name}: Brüstung nur ${de(o.sill / 10, 0)} cm`, text: `Hier braucht das Fenster ein Geländer oder festes Glas bis ${need / 10} cm.`, law: "§ 37 MBO", storey: s.id, ids: [o.id], at: p }); } }
    }
    for (const i of its) if (isStair(i.def)) { const t = stair(i), units = k.units ?? (k.gk <= 2 ? 1 : 3), home = units <= 2 && !works, maxR = home ? 200 : 190, minG = home ? 230 : 260, minW = home ? 800 : 1000, sw = i.def.includes("gerade") ? i.w : 0, bad: string[] = [];
      if (t.rise > maxR + 1) bad.push(`Stufenhöhe ${de(t.rise / 10, 1)} cm, erlaubt ${maxR / 10} cm`); if (t.going < minG - 1) bad.push(`Auftritt ${de(t.going / 10, 1)} cm, nötig ${minG / 10} cm`); if (sw && sw < minW) bad.push(`Breite ${de(sw / 10, 0)} cm, nötig ${minW / 10} cm`);
      if (bad.length) warn({ title: `Treppe in ${s.name}`, text: `${bad.join("; ")}.`, law: "DIN 18065", storey: s.id, ids: [i.id], at: { x: i.x, y: i.y } }); }
    // zwei Rettungswege je Geschoss im Hochhaus
    if (k.tower && s.id !== h.ground && up.includes(s) && ST.length && ST.length < 2) { if (!W.some((c) => c.title.startsWith("Hochhaus: zweite"))) warn({ title: "Hochhaus: zweite Treppe fehlt", text: k.top > 60000 ? "Über 60 m sind mindestens zwei Sicherheitstreppenräume nötig." : "Nötig sind zwei Treppenräume. Bis 60 m reicht einer, wenn er ein Sicherheitstreppenraum ist.", law: "Muster-Hochhaus-Richtlinie 4.2", storey: s.id }); }
  }
  if (tested && !low && !dark) good("Aufenthaltsräume", `${tested} Räume: Höhe und Fensterfläche reichen.`, "§ 47 MBO"); if (!reach) good("Erster Rettungsweg", "Aus jedem Raum sind es höchstens 35 m bis zu einer Treppe oder einem Ausgang (Luftlinie).", "§ 35 MBO"); if (!out.length) warn({ title: "Kein Ausgang", text: "Setz im Erdgeschoss eine Tür in eine Außenwand.", law: "§ 33 MBO", storey: h.ground });
  // Aufzug
  const lifts = h.items.filter((i) => i.def.startsWith("aufzug")), big = lifts.some((i) => i.w >= 1500 && i.d >= 2500);
  if (k.top > 13000) { if (!lifts.length) warn({ title: "Aufzug fehlt", text: "Ab 13 m Höhe ist ein Aufzug vorgeschrieben, einer davon mit Platz für eine Trage.", law: "§ 39 MBO" }); else if (!big) warn({ title: "Aufzug zu klein für eine Trage", text: "Mindestens eine Kabine braucht 1,10 × 2,10 m innen. Nimm den Aufzug mit großer Kabine.", law: "§ 39 MBO", ids: [lifts[0].id], storey: lifts[0].storey, at: lifts[0] }); else good("Aufzug", "Ein Aufzug mit Platz für eine Trage ist geplant.", "§ 39 MBO"); }
  if (k.tower) { if (!h.items.some((i) => i.def === "aufzug-feuerwehr")) warn({ title: "Feuerwehraufzug fehlt", text: "Jedes Hochhaus braucht einen Feuerwehraufzug mit eigenem Schacht und Halt in jedem Geschoss, höchstens 50 m von jeder Stelle entfernt.", law: "Muster-Hochhaus-Richtlinie 6.1" }); info({ title: "Hochhaus: Sprinkler und Brandschutzkonzept", text: "Vorgeschrieben sind eine Löschanlage in allen Räumen, eine Brandmeldeanlage und Notstrom. Das plant ein Brandschutzbüro.", law: "Muster-Hochhaus-Richtlinie 6.3" }); }
  // Brandwand: Außenkanten und Gebäudelänge
  const O = level(h, h.ground).outline, len = Math.max(0, ...O.map((o) => Math.max(...o.flatMap((a) => o.map((b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))))))); if (len > 40000) info({ title: `Gebäude ${de(len / 1000, 0)} m lang`, text: "Alle 40 m ist eine innere Brandwand nötig. Für Industriehallen gibt es mit Brandschutzkonzept größere Abschnitte.", law: "§ 30 MBO, Industriebau-Richtlinie" });
  // Türbreite nach Personen
  const n = h.storeys.reduce((s, x) => s + level(h, x.id).rooms.reduce((q, r) => q + (r.info?.persons ?? 0), 0), 0) + 0, men = h.flow.steps.reduce((s, x) => s + x.men, 0), P = Math.ceil(Math.max(n, men) - 0.01); if (works && P > 5 && out.length) { const best = Math.max(...out.map((o) => o.w)); if (best < doorFor(P)) warn({ title: `Ausgang zu schmal für ${P} Personen`, text: `Der breiteste Ausgang hat ${de(best / 10, 0)} cm, nötig sind ${doorFor(P) / 10} cm.`, law: "ASR A1.8", storey: h.ground }); else good("Ausgangsbreite", `Reicht für ${P} Personen.`, "ASR A1.8"); }
  const sonder: string[] = []; if (k.tower) sonder.push("Hochhaus über 22 m"); if (k.height > 30000) sonder.push("höher als 30 m"); if (k.foot > 1600) sonder.push("Grundfläche über 1.600 m²"); if (h.items.some((i) => /regal/.test(i.def) && i.h > 7500)) sonder.push("Regallager über 7,50 m");
  const head: Check = { level: "info", title: `Gebäudeklasse ${k.gk}${sonder.length ? ", Sonderbau" : ""}`, text: `Oberster Fußboden ${mt(k.top)} m über Gelände, ${de(k.gross, 0)} m² Grundfläche in allen Geschossen.${sonder.length ? ` Sonderbau: ${sonder.join(", ")}. Dafür sind ein Brandschutzkonzept und eigene Regeln nötig.` : ""}${k.units === null && k.gk > 2 ? " Trag die Zahl der Wohnungen ein, dann wird die Einstufung genauer." : ""}`, law: "§ 2 MBO" };
  return [head, ...W.slice(0, 40), ...I.slice(0, 25), ...G];
}
