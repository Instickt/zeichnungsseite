/** „Prüfen“: ein Fenster für alles. Erst der Überblick mit einer Zeile je Thema, beim Antippen die Einzelheiten */
import { icon } from "../icons";
import { de, worst, type Check, type CheckLevel } from "./checks";
import { clashes, type Clash } from "./clash";
import { button, el, numField, openWin, select, winOpen } from "./dom";
import { CLASSES, energy, energyChecks, ENERGY_NOTE, HEATS } from "./energy";
import { flowChecks, FLOW_NOTE, machineChecks, ways } from "./factory";
import { isStation } from "./machines";
import { storeyOf, type Heat, type Site } from "./model";
import { over } from "./overlay";
import type { Nav } from "./people";
import { ruleChecks } from "./rules";
import { allowed, crossing, LANDS, plotOf, setbackChecks, setbacks, USES } from "./setback";
import { snowGround, staticChecks } from "./statics";
import type { Part } from "./sheets";
import { S } from "./store";

export interface CheckEnv { focus: (c: Clash) => void; redraw: () => void; clashes: () => Clash[]; openClash: () => void; openFlow: () => void; press: (id: string) => void; nav: () => Nav | null; report: () => void }
type Topic = "recht" | "abstand" | "statik" | "energie" | "fertigung";
interface Row { id: Topic | "lage"; name: string; icon: string; level: CheckLevel; line: string; n: number }
const ID = "gb-check-win", RANK: Record<CheckLevel, number> = { warn: 0, info: 1, ok: 2 }, WORD: Record<CheckLevel, string> = { warn: "ansehen", info: "Hinweis", ok: "in Ordnung" };
const NAME: Record<Topic, [string, string]> = { recht: ["Bauordnung und Rettungswege", "gb-law"], abstand: ["Abstand zum Nachbarn", "gb-plot"], statik: ["Statik", "gb-column"], energie: ["Energie", "gb-energy"], fertigung: ["Maschinen und Fertigung", "gb-flow"] };
const NOTE: Record<Topic, string> = {
  recht: "Geprüft wird nach der Musterbauordnung. Dein Bundesland und der Bebauungsplan können anderes verlangen. Verbindlich entscheidet das Bauamt, den Bauantrag unterschreibt eine bauvorlageberechtigte Person.",
  abstand: "Verbindlich sind nur die Landesbauordnung, der Bebauungsplan und der amtliche Lageplan. Grenzen bitte vom Vermessungsbüro bestätigen lassen.",
  statik: "Das ist eine Vorbemessung zum Planen, kein Standsicherheitsnachweis. Bevor gebaut oder eine Wand entfernt wird, rechnet und unterschreibt ein Tragwerksplaner.",
  energie: ENERGY_NOTE, fertigung: FLOW_NOTE,
};
let E: CheckEnv, at: Topic | null = null, watching = false;

/** Gleiches in vielen Geschossen nur einmal nennen */
export function fold(L: Check[]): Check[] {
  const M = new Map<string, Check[]>(); for (const c of L) { const k = `${c.level}|${c.text}`; M.set(k, [...(M.get(k) ?? []), c]); }
  return [...M.values()].flatMap((G) => (G.length < 3 ? G : [{ ...G[0], text: `${G[0].text} Betrifft ${G.length} Stellen${new Set(G.map((c) => c.storey)).size > 1 ? ` in ${new Set(G.map((c) => c.storey)).size} Geschossen` : ""}.`, ids: G.flatMap((c) => c.ids ?? []) }]));
}
export const checksOf = (t: Topic, nav: Nav | null = null): Check[] => fold(raw(t, nav));
function raw(t: Topic, nav: Nav | null): Check[] {
  const h = S.h; switch (t) { case "recht": return ruleChecks(h); case "abstand": return setbackChecks(h); case "statik": return staticChecks(h); case "energie": return energyChecks(h); case "fertigung": return [...(h.flow.steps.length ? flowChecks(h, ways(h, nav ?? undefined)) : []), ...machineChecks(h)]; }
}
/** Fertigung nur zeigen, wenn es dort etwas zu prüfen gibt */
export const topics = (): Topic[] => ["recht", "abstand", "statik", "energie", ...(S.h.flow.steps.length || S.h.items.some((i) => isStation(i.def)) ? (["fertigung"] as const) : [])];

function rows(): Row[] {
  const C = E.clashes(), hard = C.filter((c) => c.level === "fehler").length;
  return [{ id: "lage", name: "Kollisionen", icon: "collide", level: hard ? "warn" : C.length ? "info" : "ok", line: hard ? `${hard} ${hard === 1 ? "Sache liegt" : "Sachen liegen"} ineinander` : C.length ? `${C.length} ${C.length === 1 ? "Hinweis" : "Hinweise"}` : "Nichts liegt ineinander", n: hard },
    ...topics().map((t): Row => { const L = checksOf(t, E.nav()), w = L.filter((c) => c.level === "warn"), l = worst(L); return { id: t, name: NAME[t][0], icon: NAME[t][1], level: l, line: (l === "ok" ? "Nichts aufgefallen" : [...L].sort((a, b) => RANK[a.level] - RANK[b.level])[0]?.title) ?? "Noch nichts zu prüfen", n: w.length }; })];
}
const dot = (l: CheckLevel) => el("i", { class: `gb-dot is-${l}`, role: "img", "aria-label": WORD[l] }, icon(l === "ok" ? "check" : l === "warn" ? "warn" : "gb-info", 14));

function overview(): void {
  const R = rows(), n = R.reduce((a, r) => a + r.n, 0); at = null; show();
  openWin(ID, "Prüfen", [
    el("div", { class: `gb-sum is-${n ? "warn" : "ok"}` }, icon(n ? "warn" : "check", 26), el("div", {}, el("b", { text: n ? (n === 1 ? "1 Punkt ansehen" : `${n} Punkte ansehen`) : "Nichts Auffälliges gefunden" }), el("small", { text: n ? "Tipp auf eine Zeile, dann steht dort, was zu tun ist." : "Ändert sich der Plan, wird sofort neu geprüft." }))),
    el("div", { class: "gb-topics" }, ...R.map((r) => { const b = el("button", { type: "button", class: "gb-topic", "data-topic": r.id }, el("span", { class: "gb-topic-ic" }, icon(r.icon, 22)), el("span", { class: "gb-topic-t" }, el("b", { text: r.name }), el("small", { text: r.line })), dot(r.level)); b.addEventListener("click", () => { if (r.id === "lage") E.openClash(); else detail(r.id); }); return b; })),
    el("div", { class: "gb-row" }, button("Prüfbericht als PDF", E.report, { icon: "report", id: "gb-report" })),
    el("p", { class: "gb-legal", text: "Die Prüfung hilft beim Planen. Sie ersetzt keine Fachleute und keine Genehmigung." }),
  ], { cls: "gb-win-check", close: () => { at = null; show(); } });
}
const site = (f: (s: Site) => void) => { S.edit((h) => f(h.site)); };
const pick = (label: string, s: HTMLElement) => el("label", { class: "gb-num" }, el("span", { text: label }), s);
const landPick = () => pick("Bundesland", select(Object.entries(LANDS).map(([k, l]) => [k, l.name]), S.h.site.land, (v) => site((s) => { s.land = v; }), "Bundesland"));
const usePick = () => pick("Gebiet", select(USES, S.h.site.use, (v) => site((s) => { s.use = v as Site["use"]; }), "Art vom Gebiet"));

function fields(t: Topic): Node[] {
  const s = S.h.site;
  if (t === "recht") return [el("div", { class: "gb-fields" }, landPick(), usePick(), numField("Wohnungen je Geschoss", "", 1, s.flats, (v, done) => { if (done) site((x) => { x.flats = Math.round(v); }); }, { min: 0, max: 200, digits: 0 }))];
  if (t === "abstand") return [el("div", { class: "gb-fields" }, landPick(), usePick()), ...(plotOf(S.h) ? [] : [el("div", { class: "gb-row" }, button("Grundstück zeichnen", () => E.press("gb-plot"), { icon: "gb-plot", cls: "primary" }))])];
  if (t === "statik") return [el("div", { class: "gb-fields" },
    pick("Schneezone", select([["1", "1"], ["1a", "1a"], ["2", "2"], ["2a", "2a"], ["3", "3"]], s.snow, (v) => site((x) => { x.snow = v as Site["snow"]; }), "Schneezone")),
    numField("Schnee am Boden", "kN/m²", 1, snowGround(S.h), (v, done) => { if (done) site((x) => { x.sk = v; }); }, { min: 0, max: 20, digits: 2 }),
    numField("Boden trägt", "kN/m²", 1, s.soil, (v, done) => { if (done) site((x) => { x.soil = v; }); }, { min: 20, max: 5000, digits: 0 }))];
  if (t === "energie") { const e = energy(S.h); return [pick("Heizung", select(Object.entries(HEATS).map(([k, x]) => [k, x.name]), s.heat, (v) => site((x) => { x.heat = v as Heat; }), "Heizung")), ...(e ? [band(e.cls, e.qe), bars(e)] : [])]; }
  return [el("div", { class: "gb-row" }, button(S.h.flow.steps.length ? "Fertigungsstraße öffnen" : "Fertigungsstraße anlegen", E.openFlow, { icon: "gb-flow", cls: "primary" }))];
}
/** farbiges Band wie auf dem Energieausweis */
const band = (cls: string, q: number) => el("div", { class: "gb-band", role: "img", "aria-label": `Klasse ${cls}, ${de(q, 0)} kWh je m² und Jahr` }, ...CLASSES.map(([c], i) => el("span", { style: `--c:hsl(${Math.round(135 - i * 16.5)} 62% 42%)`, class: c === cls ? "on" : "" }, el("b", { text: c }))), el("em", { text: `${de(q, 0)} kWh/(m²a)` }));
function bars(e: NonNullable<ReturnType<typeof energy>>): HTMLElement { const L = e.parts.map((p) => ({ n: p.name, v: p.area * p.u, bad: p.u > p.ref * 1.05 })).sort((a, b) => b.v - a.v), m = L.reduce((a, p) => a + p.v, 0) || 1; return el("div", { class: "gb-bars" }, el("small", { text: "Wo die Wärme durch die Hülle verloren geht" }), ...L.filter((p) => p.v / m > 0.01).map((p) => el("div", {}, el("span", { text: p.n }), el("i", { style: `--w:${Math.round((p.v / L[0].v) * 100)}%`, class: p.bad ? "bad" : "" }), el("b", { text: `${Math.round((p.v / m) * 100)} %` })))); }

function detail(t: Topic): void {
  at = t; show(); const L = checksOf(t, E.nav()).sort((a, b) => RANK[a.level] - RANK[b.level]), back = button("Alle Prüfungen", overview, { icon: "gb-back", cls: "gb-back" });
  const line = (c: Check) => { const go = !!(c.at && c.storey), b = el(go ? "button" : "div", { class: `gb-chk is-${c.level}`, ...(go ? { type: "button", title: "Im Plan zeigen" } : {}) }, dot(c.level), el("span", {}, el("b", { text: c.title }), el("small", { text: `${c.storey && S.h.storeys.length > 1 ? `${storeyOf(S.h, c.storey).name}: ` : ""}${c.text}` }), c.law ? el("em", { text: c.law }) : null)); if (go) b.addEventListener("click", () => E.focus({ level: "hinweis", title: c.title, text: c.text, storey: c.storey!, ids: c.ids ?? [], at: c.at! } as Clash)); return b; };
  openWin(ID, NAME[t][0], [back, ...fields(t), el("div", { class: "gb-chks" }, ...L.slice(0, 80).map(line), L.length ? null : el("p", { class: "gb-note", text: "Hier gibt es noch nichts zu prüfen." })), el("p", { class: "gb-legal", text: NOTE[t] })], { cls: "gb-win-check", close: () => { at = null; show(); } });
}
/** Abstandsflächen liegen nur im Plan, solange ihre Prüfung offen ist */
function show(): void { const on = at === "abstand", z = on ? plotOf(S.h) : null; const L = on ? setbacks(S.h) : []; over.setbacks = on ? (z ? crossing(L, z) : L) : null; over.plot = z; over.allowed = z ? allowed(z) : []; E.redraw(); }

export function openCheck(env: CheckEnv, topic?: Topic): void {
  E = env; if (!watching) { watching = true; let t = 0; S.on((why) => { if (why !== "haus" || !winOpen(ID)) return; clearTimeout(t); t = window.setTimeout(() => { if (!winOpen(ID) || document.getElementById(ID)?.contains(document.activeElement) && document.activeElement?.tagName === "INPUT") return; if (at) detail(at); else overview(); }, 300); }); }
  if (topic) detail(topic); else overview();
}
/** alles Geprüfte für den Bericht als PDF */
export function reportParts(): Part[] {
  const C = clashes(S.h).map((c): Check => ({ level: c.level === "fehler" ? "warn" : "info", title: c.title, text: c.text, storey: c.storey }));
  return [{ name: "Kollisionen und Lage", note: "Geprüft wird, was gezeichnet ist: Möbel, Geräte, Maschinen, Türen und Treppen.", checks: C.length ? C : [{ level: "ok", title: "Nichts liegt ineinander", text: "Alle Teile haben genug Platz." }] }, ...topics().map((t) => ({ name: NAME[t][0], note: NOTE[t], checks: checksOf(t, (E as CheckEnv | undefined)?.nav() ?? null) }))];
}
