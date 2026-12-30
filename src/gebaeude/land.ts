/** Fenster „Gelände“ (Gefälle und Höhenpunkte) und „Welche Form?“ für Räume */
import { button, closeWin, el, isM, numField, openWin, select, winOpen } from "./dom";
import { terrainAround } from "./geo";
import { height } from "./plan2d";
import { S } from "./store";
import type { Tools } from "./tools";
const DIRS: [string, string][] = [["0", "nach rechts"], ["45", "nach rechts oben"], ["90", "nach oben"], ["135", "nach links oben"], ["180", "nach links"], ["225", "nach links unten"], ["270", "nach unten"], ["315", "nach rechts unten"]];
let T: Tools | null = null; export const setupLand = (t: Tools): void => { T = t; };
const pick = (label: string, s: HTMLElement) => el("label", { class: "gb-num" }, el("span", { text: label }), s);

export function openLand(): void {
  const h = S.h, info = el("p", { class: "gb-note" }), say = () => { const a = terrainAround(S.h); info.textContent = S.h.slope.pct || S.h.spots.length ? `Am Haus liegt das Gelände zwischen ${height(a.lo)} m und ${height(a.hi)} m. Null ist der Fußboden im Erdgeschoss.` : "Das Gelände ist eben."; };
  const setting = !!T && T.tool.t === "spot";
  const list = h.spots.map((p, i) => el("div", { class: "gb-spotrow" }, el("b", { text: `Punkt ${i + 1}` }), numField("Höhe", "m", 1000, p.z, (v, done) => { S.edit((x) => { const q = x.spots.find((s) => s.id === p.id); if (q) q.z = v; }, done ? "" : "punkt"); say(); }, { min: -50000, max: 50000, digits: 2 }), button("", () => { S.edit((x) => { x.spots = x.spots.filter((s) => s.id !== p.id); }); openLand(); }, { icon: "delete", title: `Punkt ${i + 1} löschen` })));
  openWin("gb-land-win", "Gelände", [
    el("div", { class: "gb-fields" },
      numField("Gefälle", "%", 1, h.slope.pct, (v, done) => { S.edit((x) => { x.slope.pct = v; }, done ? "" : "gefaelle"); say(); }, { min: 0, max: 100, digits: 1, id: "gb-slope" }),
      pick("Fällt ab", select(DIRS, String((Math.round(h.slope.dir / 45) * 45 + 360) % 360), (v) => { S.edit((x) => { x.slope.dir = +v; }); say(); }, "Richtung, in die das Gelände abfällt")),
      numField("Fußboden über Gelände", "cm", 10, h.terrain, (v, done) => { S.edit((x) => { x.terrain = v; }, done ? "" : "gelaende"); say(); }, { min: -3000, max: 3000, digits: 0 })),
    el("div", { class: "gb-row" }, button(setting ? "Fertig mit Punkten" : "Höhenpunkte setzen", () => { if (!T) return; T.set(setting ? { t: "select" } : { t: "spot" }); if (isM() && !setting) closeWin("gb-land-win"); else openLand(); }, { icon: "gb-land", cls: setting ? "primary" : "", id: "gb-spot" })),
    ...list, info, ...(list.length ? [] : [el("p", { class: "gb-note", text: "Du hast einen Lageplan mit gemessenen Höhen? Dann setz die Punkte einzeln, das Gelände läuft weich dazwischen." })]),
  ], { cls: "gb-win-small", close: () => { if (T?.tool.t === "spot" && !isM()) T.set({ t: "select" }); } }); say();
}
/** nach einem gesetzten Punkt die Liste erneuern */
export const spotSet = (): void => { if (!isM() || winOpen("gb-land-win")) openLand(); };

/** Eckig oder rund; am Handy als schmale Leiste, damit der Plan frei bleibt */
export function openShape(): void {
  const t = T?.tool; if (!T || t?.t !== "room") return; const on = !!t.round, go = (round: boolean) => () => { const q = T!.tool; if (q.t === "room") { T!.set({ ...q, round, a: null }); openShape(); } };
  openWin("gb-shape", "Welche Form?", [el("div", { class: "gb-row gb-shape" }, button("Eckig", go(false), { icon: "gb-room", on: !on }), button("Rund", go(true), { icon: "gb-arc", on, id: "gb-round" }))], { cls: "gb-win-small gb-win-slim" });
}
