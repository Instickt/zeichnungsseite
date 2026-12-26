/**
 * Heizung planen: Haus und Räume, Heizkörper, Wärmepumpe, Rohre, Speicher und das Ergebnis als Blatt.
 * Jede Ansicht füllt das Fenster aus ui.ts; gerechnet wird in calc.ts.
 */
import { AGES, BLOCK, CALC_SOURCES, CITIES, FLOOR_LIMIT, FLOWS, HEAT_LIMIT, HOUSE_OPEN, HOT_WATER_KW, isOpen, mark, missing, radiatorOf, ready, roomReady, MARGIN, NIGHT, PIPES, RAD_HEIGHTS, RAD_LENGTHS, REFLECT, ROOM_KINDS, bivalence, bufferTank, flowNeeded, hotWater, houseLoad, litres, needAt, pipeFlow, pumpAt, pumpSize, radiatorPower, roomLoss, runs, sampleHouse, soundAt, soundDistance, spreadOf, suggestRadiator, uValues, vessel, type Above, type Below, type HeatPlan, type PipeMaterial, type Place, type HouseOpen, type RadOpen, type RadType, type RoomKind, type RoomOpen, type RoomPlan, type Zone } from "./calc";
import { COIL, PUMP, RADIATOR, btn, h, m2, svg, type Kid } from "./dom";
import { heatRooms, insertPlanned, wallsOf } from "./toPlan";
import { makeThumbs, thumb, type Look } from "./thumbs";
import type { Source } from "./rules";
import type { HeatHost } from "./ui";
import { ask as needs } from "../missing";
import type { PlanProject } from "../plan/model";

export type PlanView = "start" | "haus" | "koerper" | "pumpe" | "rohre" | "speicher" | "blatt";
export interface Ctx {
  host: HeatHost; body: HTMLElement; plan: HeatPlan;
  go(v: PlanView | "floor" | "parts"): void;
  /** Angaben haben sich geändert */
  touch(): void;
  sources(list: Source[], note: string): HTMLElement;
  guard(): boolean;
  /** offene Eingaben gleich mit in diesen Schritt nehmen */
  keep(p: PlanProject): void;
  /** diesen Raum (Kennung, leer = Haus) gleich öffnen */
  jump?: string;
  /** andere haben etwas geändert; typing = gerade wird in ein Feld getippt */
  refresh?: (typing: boolean) => void;
  /** Fenster schließen und dabei sichern */
  close(): void;
}
export const n0 = (v: number): string => Math.round(v).toLocaleString("de-DE");
export const n1 = (v: number): string => v.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const n2 = (v: number): string => v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const kw = (w: number): string => `${n1(w / 1000)} kW`;
const deg = (t: number): string => `${t < 0 ? "−" : ""}${Math.abs(Math.round(t * 10) / 10).toLocaleString("de-DE")} °C`;
const NOTE = "Das ist eine Vorplanung mit Richtwerten. Sie hilft beim Beraten, Aufmessen und beim Angebot. Für den Antrag auf Förderung und den hydraulischen Abgleich braucht es die Heizlast nach DIN EN 12831 vom Fachbetrieb. Decken und Wände zu anderen beheizten Räumen zählen als gleich warm.";
const PARTS = [["wall", "Außenwand", "#e08a4f"], ["window", "Fenster", "#6fb0ff"], ["roof", "Dach", "#d6625a"], ["base", "Boden", "#b69a6b"], ["air", "Lüften", "#7fc8b4"]] as const;
const DROP = '<g fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><rect x="12" y="5" width="24" height="36" rx="10"/><path d="M17 41v3M31 41v3"/><path d="M24 15c5 6 6.5 8.500 6.500 11.500a6.500 6.500 0 0 1-13 0C17.500 23.500 19 21 24 15z" stroke="#6fb0ff"/></g>';
const HOUSE = '<g fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path d="M5 23 24 7l19 16M10 20v21h28V20"/><path d="M24 34c5 0 6-6 2-10 0 3-2 3-2 5-2-1-2-3-2-3-4 3-4 8 0 8z" stroke="#ff9d4d"/></g>';
const TUBE = '<g fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path d="M5 14h18a6 6 0 0 1 6 6v22M5 24h10a4 4 0 0 1 4 4v14"/><circle cx="38" cy="13" r="6.500" stroke="#ff9d4d"/><circle cx="38" cy="13" r="2.500" stroke="#ff9d4d"/></g>';
const SHEET = '<g fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path d="M10 4h20l8 8v32H10z"/><path d="M17 20h14M17 28h14M17 36h8"/></g>';

export interface Step { view: PlanView | "floor" | "parts"; icon: string; name: string; id: string; say(p: HeatPlan): string; done(p: HeatPlan): boolean }
const some = (p: HeatPlan, f: boolean): RoomPlan[] => p.rooms.filter((r) => r.floor === f);
/** höchster Vorlauf, den die gewählten Heizkörper brauchen */
export function worstFlow(p: HeatPlan): { flow: number | null; room: RoomPlan } | null {
  let out: { flow: number | null; room: RoomPlan } | null = null;
  for (const r of some(p, false)) { const x = radiatorOf(r); if (!x) continue; const f = flowNeeded(x, roomLoss(p, r).total, r.temp); if (!out || (f ?? 99) > (out.flow ?? 99)) out = { flow: f, room: r }; }
  return out;
}
const fits = (p: HeatPlan, r: RoomPlan): boolean => { const x = radiatorOf(r); return !!x && radiatorPower(x, p.flow, r.temp) >= roomLoss(p, r).total; };
export const OPEN = "Angaben fehlen noch";
export const STEPS: Step[] = [
  { view: "haus", id: "hz-go-haus", icon: HOUSE, name: "Haus und Heizlast", say: (p) => (ready(p) ? kw(houseLoad(p)) : p.rooms.length ? OPEN : "Räume eintragen"), done: (p) => ready(p) },
  { view: "koerper", id: "hz-go-koerper", icon: RADIATOR, name: "Heizkörper", say: (p) => { const R = some(p, false); if (!p.rooms.length) return "nach den Räumen"; if (!R.length) return "keine"; if (!ready(p)) return OPEN; const ok = R.filter((r) => fits(p, r)).length; return `${ok} von ${R.length} groß genug`; }, done: (p) => { const R = some(p, false); return ready(p) && !!R.length && R.every((r) => fits(p, r)); } },
  { view: "floor", id: "hz-go-floor", icon: COIL, name: "Fußbodenheizung", say: (p) => { const n = some(p, true).length; return n ? `${n === 1 ? "1 Raum" : `${n} Räume`} verlegen` : "Rohrlänge und Verlegung"; }, done: () => false },
  { view: "pumpe", id: "hz-go-pumpe", icon: PUMP, name: "Wärmepumpe", say: (p) => (ready(p, true) ? `mindestens ${n1(pumpSize(p))} kW` : p.rooms.length ? OPEN : "Größe und Schall"), done: (p) => ready(p, true) && pumpAt(p, 0) !== null },
  { view: "rohre", id: "hz-go-rohre", icon: TUBE, name: "Rohre", say: (p) => (ready(p, true) ? `${runs(p).length} Strecken` : p.rooms.length ? OPEN : "Durchmesser je Strecke"), done: (p) => ready(p, true) },
  { view: "speicher", id: "hz-go-speicher", icon: DROP, name: "Speicher und Druck", say: (p) => (p.persons && ready(p, true) ? `Warmwasser ${hotWater(p).size ?? "über 1000"} l` : p.rooms.length && !ready(p, true) ? OPEN : "Warmwasser, Puffer"), done: (p) => ready(p, true) && !isOpen(p, "rise") },
  { view: "parts", id: "hz-go-parts", icon: '<g fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><rect x="5" y="7" width="16" height="16" rx="3"/><rect x="5" y="28" width="16" height="13" rx="3"/><path d="M28 12h15M28 19h10M28 32h15M28 39h10"/></g>', name: "Geräteliste", say: () => "alles, was dazugehört", done: () => false },
  { view: "blatt", id: "hz-go-blatt", icon: SHEET, name: "Ergebnis", say: (p) => (ready(p, true) ? "drucken, in den Plan" : p.rooms.length ? OPEN : "alles auf einem Blatt"), done: () => false },
];
export const isPlanView = (v: string): v is PlanView => ["start", "haus", "koerper", "pumpe", "rohre", "speicher", "blatt"].includes(v);

/* ---------- Bedienteile ---------- */
function field(id: string, label: string, unit: string, value: number | null, fn: (v: number | null) => void, o: { hint?: string; hold?: string; min?: number; max?: number; step?: number; open?: () => boolean } = {}): HTMLElement {
  const i = h("input", { id, inputmode: "decimal", autocomplete: "off", placeholder: o.hold ?? "", value: value === null ? "" : value.toLocaleString("de-DE", { maximumFractionDigits: 2, useGrouping: false }), ...(o.min === undefined ? {} : { min: String(o.min) }), ...(o.max === undefined ? {} : { max: String(o.max) }), ...(o.step === undefined ? {} : { step: String(o.step) }) });
  i.setAttribute("aria-label", label);
  i.addEventListener("input", () => { const t = i.value.trim().replace("−", "-"), v = Number(t.replace(",", ".")); fn(t && Number.isFinite(v) ? v : null); }); if (o.open) needs(i, o.open);
  return h("label", { class: "hz-field" }, h("span", {}, label, o.hint ? h("small", { text: o.hint }) : null), h("span", { class: "hz-unit" }, i, unit));
}
function pick<T extends string | number>(id: string, label: string, value: T, list: readonly [T, string][], fn: (v: T) => void, hint = "", open?: () => boolean): HTMLElement {
  const s = h("select", { id }, ...list.map(([v, t]) => { const o = h("option", { value: String(v), text: t }); o.selected = v === value; return o; }));
  s.addEventListener("change", () => fn(list[s.selectedIndex][0])); if (open) needs(s, open);
  return h("label", { class: "hz-field" }, h("span", {}, label, hint && h("small", { text: hint })), s);
}
function chips<T>(label: string, value: () => T, list: [T, string, string?][], fn: (v: T) => void): HTMLElement {
  const row = h("div", { class: "hz-chips", role: "group", "aria-label": label }), paint = () => row.replaceChildren(...list.map(([v, t, id]) => { const on = value() === v, b = btn(t, () => { fn(v); paint(); }, `hz-chip${on ? " on" : ""}`, id); b.setAttribute("aria-pressed", String(on)); return b; }));
  paint(); return needs(h("div", { class: "hz-ask" }, h("span", { text: label }), row), () => value() === null);
}
const LEN = { hold: "offen", min: 0.5, max: 60, step: 0.01 };
const sec = (title: string, ...kids: Kid[]): HTMLElement => h("section", { class: "hz-sec hz-stack" }, h("h3", { text: title }), ...kids);
const big = (id: string, value: string, side: string): HTMLElement => h("p", { class: "hz-big" }, h("strong", { id, text: value }), h("span", { text: side }));
/** Solange etwas fehlt, wird nichts gerechnet: zeigt, was fehlt, und führt mit einem Tippen hin */
function gate(c: Ctx, persons = false): boolean {
  const p = c.plan; if (ready(p, persons)) return false;
  const list = missing(p, persons);
  c.body.append(h("div", { class: "hz-first" }, svg(HOUSE, "0 0 48 48", "hz-first-ic"), h("p", { text: p.rooms.length ? "Hier fehlen noch Angaben. Tippe darauf, um sie einzutragen." : "Trage zuerst die Räume ein. Daraus wird alles Weitere gerechnet." }),
    ...(p.rooms.length ? list.slice(0, 12).map((m) => { const b = h("button", { type: "button", class: "hz-miss", "data-miss": m.room?.id ?? "haus" }, h("strong", { text: m.room?.name ?? "Das Haus" }), h("small", { text: m.text })); b.addEventListener("click", () => { c.jump = m.room?.id ?? ""; c.go("haus"); }); return needs(b, () => true); }) : [btn("Zu den Räumen", () => c.go("haus"), "hz-main", "hz-to-rooms")])));
  return true;
}

/* ---------- Start: das Haus als Wegweiser ---------- */
export function start(c: Ctx): void {
  const p = c.plan, spot = (v: Step["view"], x: number, y: number, w: number, hh: number) => `<rect class="hz-spot" data-go="${v}" x="${x}" y="${y}" width="${w}" height="${hh}" rx="10"/>`;
  const rad = (x: number, y: number) => `<g transform="translate(${x} ${y})"><rect width="46" height="26" rx="3" fill="#f3f0ea"/><path d="M8 2v22M15 2v22M23 2v22M31 2v22M38 2v22" stroke="#b9b2a5" stroke-width="2"/><path class="hz-warmth" d="M10 -5c-4-4 4-5 0-10M23 -5c-4-4 4-5 0-10M36 -5c-4-4 4-5 0-10" fill="none" stroke="#ff9d4d" stroke-width="2.500" stroke-linecap="round"/></g>`;
  const tag = (x: number, y: number, t: string, a = "middle") => { const w = t.length * 7.4 + 18; return `<g pointer-events="none"><rect x="${a === "middle" ? x - w / 2 : x}" y="${y - 15}" width="${w}" height="22" rx="11" fill="#14181d"/><text x="${a === "middle" ? x : x + w / 2}" y="${y}" text-anchor="middle" font-size="13" font-weight="700" fill="#fff">${t}</text></g>`; };
  const pic = svg(
    `<rect width="640" height="440" fill="#10151b"/><rect y="352" width="640" height="88" fill="#1c2620"/>` +
    `<path d="M196 150 372 44l176 106z" fill="#8a4b3c"/><path d="M214 150h316v202H214z" fill="#e9e3d7"/><path d="M196 150 372 44l176 106" fill="none" stroke="#a65f4d" stroke-width="7" stroke-linejoin="round"/>` +
    `<path d="M222 158h146v86H222zM376 158h146v86H376zM222 254h176v90H222zM406 254h116v90H406z" fill="#f8f4ec"/>` +
    `<path d="M238 172h34v38h-34zM470 172h34v38h-34zM238 268h48v42h-48z" fill="#9fcaf2" stroke="#fff" stroke-width="3"/>` + rad(296, 208) + rad(400, 208) +
    // Fußbodenheizung unter dem Wohnzimmer
    `<path d="M222 336h176v12H222z" fill="#cfc4ae"/>` + Array.from({ length: 11 }, (_, i) => `<circle cx="${232 + i * 15.6}" cy="342" r="3.600" fill="${i % 2 ? "#2f74c8" : "#de3f34"}"/>`).join("") +
    // Technikraum
    `<g><rect x="418" y="276" width="30" height="66" rx="12" fill="#fff" stroke="#b7c0c9" stroke-width="2"/><path d="M433 296c5 6 6 8 6 11a6 6 0 0 1-12 0c0-3 1-5 6-11z" fill="#4b94ea"/><rect x="456" y="292" width="24" height="50" rx="10" fill="#fff" stroke="#b7c0c9" stroke-width="2"/><circle cx="500" cy="302" r="10" fill="#d23b30"/></g>` +
    `<path d="M406 334H150M412 326H150" fill="none" stroke-width="3" stroke="#de3f34"/><path d="M412 326H150" stroke="#2f74c8" stroke-width="3"/><path d="M433 276v-20H323v-20M456 262H423v-26" fill="none" stroke="#de3f34" stroke-width="3"/>` +
    // Außengerät
    `<g><rect x="66" y="288" width="92" height="60" rx="6" fill="#dfe4e8"/><circle cx="102" cy="318" r="23" fill="#2c343c"/><g class="hz-fan"><path d="M99.5 318C97.5 312 95.5 304.5 99.5 298.1A20 20 0 0 1 111.5 300.4C112.5 307 107 312 104.5 318ZM103.3 315.8C109.4 317.1 116.9 319.1 120.4 325.8A20 20 0 0 1 112.5 335C106.3 332.6 104.7 325.3 100.8 320.2ZM103.3 320.2C99.1 324.9 93.6 330.4 86.1 330.1A20 20 0 0 1 82 318.6C87.2 314.4 94.3 316.7 100.8 315.8Z" fill="#8fa0af"/></g><circle cx="102" cy="318" r="4" fill="#dfe4e8"/><path d="M134 300h16M134 308h16M134 316h16" stroke="#97a3ae" stroke-width="3"/><path d="M74 348v6M150 348v6" stroke="#6d7883" stroke-width="6"/></g>` +
    spot("haus", 200, 46, 344, 106) + spot("koerper", 222, 158, 300, 86) + spot("floor", 222, 254, 176, 94) + spot("speicher", 406, 254, 116, 90) + spot("pumpe", 58, 280, 108, 76) + spot("rohre", 168, 316, 44, 28) +
    tag(372, 118, ready(p) ? `Heizlast ${kw(houseLoad(p))}` : p.rooms.length ? "Angaben fehlen" : "1. Räume eintragen") + tag(372, 182, "Heizkörper") + tag(310, 326, "Fußbodenheizung") + tag(464, 268, "Technikraum") + tag(112, 272, ready(p, true) ? `ab ${n1(pumpSize(p))} kW` : "Wärmepumpe"), "0 0 640 440", "hz-house");
  pic.addEventListener("click", (e) => { const t = (e.target as Element).closest<SVGElement>("[data-go]"); if (t) c.go(t.dataset.go as Step["view"]); });
  const cards = h("div", { class: "hz-steps" }, ...STEPS.map((s, i) => { const b = h("button", { type: "button", id: s.id, class: `hz-card${s.done(p) ? " done" : ""}` }, svg(s.icon, "0 0 48 48", "hz-card-ic"), h("span", {}, h("strong", { text: `${i + 1}. ${s.name}` }), h("small", { text: s.say(p) }))); b.addEventListener("click", () => c.go(s.view)); return b; }));
  c.body.append(h("div", { class: "hz-home" }, pic, h("p", { class: "hz-small", text: p.rooms.length ? "Tippe ins Haus oder auf einen Schritt." : "Tippe ins Haus oder auf einen Schritt. Am besten fängst du mit den Räumen an." }), p.rooms.length ? null : btn("Beispielhaus ansehen", () => { delete p.open; Object.assign(p, sampleHouse()); c.touch(); c.go("haus"); }, "", "hz-sample")), cards);
}

/* ---------- Haus und Räume ---------- */
let nr = 0;
const roomId = () => `z${Date.now().toString(36)}${(nr++).toString(36)}`;
export function haus(c: Ctx): void {
  const p = c.plan, left = h("div", { class: "hz-list" }), side = h("div", { class: "hz-side" }); let sel: RoomPlan | null = null;
  c.body.append(left, side);
  // Räume aus dem Aufmaß: Form immer vom aktuellen Plan
  const found = heatRooms(c.host.project()); for (const r of p.rooms) { const f = r.from && found.find((x) => x.id === r.from); if (f) r.pts = f.pts; }
  const fresh = found.filter((f) => !p.rooms.some((r) => r.from === f.id));
  for (const r of p.rooms) { const f = r.from && found.find((x) => x.id === r.from); if (f && f.height && isOpen(r, "height")) { r.height = f.height; mark(r, "height"); } }
  const change = () => { c.touch(); list(); };
  const open = (r: RoomPlan | null) => { sel = r; c.body.classList.toggle("hz-sel", !!r); list(); form(); side.scrollTop = 0; if (r && matchMedia("(max-width: 760px)").matches) c.body.scrollTop = 0; };
  // Alles ist zuerst offen. Höhe, Dach und Keller sind meist im ganzen Haus gleich: was du im letzten Raum eingetragen hast, gilt als Vorschlag weiter.
  const add = (r: Partial<RoomPlan>) => {
    const last = p.rooms[p.rooms.length - 1], open: RoomOpen[] = r.pts ? ["outer", "glass"] : ["w", "d", "outer", "glass"]; if (!r.height && (!last || isOpen(last, "height"))) open.push("height"); for (const k of ["above", "below"] as const) if (!last || isOpen(last, k)) open.push(k);
    const x: RoomPlan = { id: roomId(), name: `Raum ${p.rooms.length + 1}`, kind: "wohnen", pts: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 4000 }, { x: 0, y: 4000 }], outer: [], glass: 0, above: last?.above ?? "warm", below: last?.below ?? "warm", temp: ROOM_KINDS.wohnen.temp, floor: false, radiator: null, ...r, height: r.height || last?.height || 2500, open }; p.rooms.push(x); return x;
  };
  function list(): void {
    const zero = { wall: 0, window: 0, roof: 0, base: 0, air: 0, total: 0, area: 0, perArea: 0, wallArea: 0 }, all = ready(p), L = p.rooms.map((r) => (roomReady(p, r) ? roomLoss(p, r) : zero)), total = L.reduce((s, l) => s + l.total, 0), top = Math.max(1, ...L.map((l) => l.total)), area = L.reduce((s, l) => s + l.area, 0);
    const row = (r: RoomPlan, i: number) => {
      const l = L[i], bar = h("span", { class: "hz-stackbar", "aria-hidden": "true" }); for (const [k, , col] of PARTS) { const x = h("i"); x.style.width = `${(l[k] / top) * 100}%`; x.style.background = col; bar.append(x); }
      const b = h("button", { type: "button", class: `hz-row${r === sel ? " on" : ""}`, "data-room": r.id, "aria-pressed": String(r === sel) }, h("span", { class: "hz-row-n" }, h("strong", { text: r.name }), h("small", { class: r.open?.length ? "hz-may" : "", text: r.open?.length ? `fehlt: ${missing({ ...p, rooms: [r] }).find((m) => m.room)!.text}` : roomReady(p, r) ? `${n1(l.area)} m² · ${r.temp} °C · ${n0(l.perArea)} W/m²` : `${r.temp} °C` })), h("b", { text: roomReady(p, r) ? `${n0(l.total)} W` : "offen" }), bar);
      b.addEventListener("click", () => open(r)); return needs(b, () => r !== sel && !!r.open?.length);
    };
    const house = h("button", { type: "button", class: `hz-row hz-row-house${sel ? "" : " on"}`, id: "hz-house", "aria-pressed": String(!sel) }, svg(HOUSE, "0 0 48 48", "hz-row-ic"), h("span", { class: "hz-row-n" }, h("strong", { text: "Das Haus" }), h("small", { class: isOpen(p, "age") || isOpen(p, "outside") ? "hz-may" : "", text: isOpen(p, "age") || isOpen(p, "outside") ? `fehlt: ${missing({ ...p, rooms: [] })[0].text}` : `Baujahr ${AGES.find((a) => a.id === p.age)!.name} · draußen ${deg(p.outside)}` }))); house.addEventListener("click", () => open(null)); needs(house, () => !!sel && (isOpen(p, "age") || isOpen(p, "outside")));
    const act = h("div", { class: "hz-chips" }, btn("+ Raum", () => { const r = add({}); change(); open(r); }, "hz-main", "hz-add"), fresh.some((f) => !p.rooms.some((r) => r.from === f.id)) && btn(fresh.length === 1 ? "Raum aus dem Aufmaß holen" : `${fresh.length} Räume aus dem Aufmaß holen`, () => { let r: RoomPlan | null = null; for (const f of fresh) if (!p.rooms.some((x) => x.from === f.id)) r = add({ name: f.name, pts: f.pts, from: f.id, height: f.height ?? 0 }); change(); open(r); }, "", "hz-fetch"), !p.rooms.length && btn("Beispielhaus", () => { delete p.open; Object.assign(p, sampleHouse()); change(); open(null); }, "", "hz-sample"));
    left.replaceChildren(big("hz-load", all ? kw(total) : "offen", !all && p.rooms.length ? "Die Heizlast erscheint, sobald nichts mehr fehlt." : p.rooms.length ? `Heizlast bei ${deg(p.outside)} · ${n0(area)} m² · ${n0(area ? total / area : 0)} W/m²` : "Noch keine Räume"), h("p", { class: "hz-legend" }, ...PARTS.map(([, t, col]) => { const i = h("i"); i.style.background = col; return h("span", {}, i, t); })), house, ...p.rooms.map(row), act);
  }
  function form(): void {
    if (!sel) {
      const u = h("p", { class: "hz-small" }), say = () => { u.hidden = isOpen(p, "age"); const U = uValues(p); u.textContent = `Gerechnet wird mit diesen Dämmwerten in W/(m²·K): Wand ${n2(U.wall)}, Fenster ${n2(U.window)}, Dach ${n2(U.roof)}, Boden ${n2(U.base)}. Je kleiner, desto besser gedämmt.`; }; say();
      const re = (k: keyof HeatPlan["renewed"], t: string) => { const b = btn(t, () => { p.renewed[k] = !p.renewed[k]; b.classList.toggle("on", p.renewed[k]); b.setAttribute("aria-pressed", String(p.renewed[k])); say(); change(); }, `hz-chip${p.renewed[k] ? " on" : ""}`, `hz-re-${k}`); b.setAttribute("aria-pressed", String(p.renewed[k])); return b; };
      const temp = field("hz-out", "Kältester Tag draußen", "°C", isOpen(p, "outside") ? null : p.outside, (v) => { const ok = v !== null && v >= -30 && v <= 5; if (ok) p.outside = v; mark<HouseOpen>(p, "outside", !ok); change(); }, { hold: "offen", min: -30, max: 5, open: () => isOpen(p, "outside") });
      side.replaceChildren(sec("Wie alt ist das Haus?", pick("hz-age", "Baujahr", isOpen(p, "age") ? "" : p.age, [["", "auswählen"], ...AGES.map((a) => [a.id, a.name] as [string, string])], (v) => { if (v) p.age = v; mark<HouseOpen>(p, "age", !v); say(); change(); }, "", () => isOpen(p, "age")), h("div", { class: "hz-ask" }, h("span", { text: "Was wurde später gedämmt oder erneuert?" }), h("div", { class: "hz-chips" }, re("wall", "Außenwand"), re("window", "Fenster"), re("roof", "Dach"), re("base", "Kellerdecke"))), u),
        sec("Wo steht es?", pick("hz-city", "Stadt in der Nähe", "", [["", "auswählen"], ...CITIES.map(([n, t]) => [n, `${n} (${deg(t)})`] as [string, string])], (v) => { const t = CITIES.find((x) => x[0] === v)?.[1]; if (t !== undefined) { p.outside = t; mark<HouseOpen>(p, "outside"); temp.querySelector("input")!.value = String(t); change(); } }, "", () => isOpen(p, "outside")), temp, field("hz-air", "Luftwechsel", "je Stunde", p.air, (v) => { if (v !== null && v >= 0 && v <= 5) { p.air = v; change(); } }, { hint: "0,5 ist üblich" })),
        sec("Wer wohnt dort?", field("hz-persons", "Personen", "", isOpen(p, "persons") ? null : p.persons, (v) => { const ok = v !== null && v >= 0 && v <= 60; if (ok) p.persons = Math.round(v); mark<HouseOpen>(p, "persons", !ok); change(); }, { hint: "für das warme Wasser", hold: "offen", min: 0, max: 60, step: 1, open: () => isOpen(p, "persons") })), c.sources(CALC_SOURCES, NOTE));
      return;
    }
    const r = sel, none = btn("Keine Wand geht nach draußen", () => { r.outer = []; mark<RoomOpen>(r, "outer"); paint(); upd(); }, "hz-chip", "hz-none"), map = needs(h("div", { class: "hz-mini" }), () => isOpen(r, "outer")), detail = h("p", { class: "hz-small" });
    const say = () => { if (!roomReady(p, r)) { detail.textContent = r.open?.length ? `Es fehlt noch: ${missing({ ...p, rooms: [r] }).find((m) => m.room)!.text}.` : "Es fehlen noch Angaben zum Haus."; return; } const l = roomLoss(p, r); detail.textContent = `${n0(l.total)} W: ${PARTS.filter(([k]) => l[k] > 0).map(([k, t]) => `${t} ${n0(l[k])} W`).join(", ")}.`; };
    const upd = () => { say(); change(); };
    const paint = () => {
      const P = r.pts, xs = P.map((q) => q.x), ys = P.map((q) => q.y), x0 = Math.min(...xs), y1 = Math.max(...ys), W = Math.max(...xs) - x0, H = y1 - Math.min(...ys), k = Math.max(W, H) / 100;
      const s = `<polygon points="${P.map((q) => `${q.x - x0},${y1 - q.y}`).join(" ")}" fill="#ece7dc"/>` + wallsOf(P).map((w, i) => { const on = r.outer.includes(i), q = { x: (w.a.x + w.b.x) / 2 - x0 + w.out.x * 7 * k, y: y1 - (w.a.y + w.b.y) / 2 - w.out.y * 7 * k }, v = Math.abs(w.b.y - w.a.y) > Math.abs(w.b.x - w.a.x); return `<line x1="${w.a.x - x0}" y1="${y1 - w.a.y}" x2="${w.b.x - x0}" y2="${y1 - w.b.y}" stroke="${on ? "#e08a4f" : "#7a8592"}" stroke-width="${(on ? 4.5 : 2) * k}" stroke-linecap="round"/><text class="hz-dim" font-size="${5.2 * k}" transform="translate(${q.x} ${q.y}) rotate(${v ? -90 : 0})" y="${1.8 * k}">${!r.from && isOpen(r, i % 2 ? "d" : "w") ? "offen" : `${m2(w.mm)} m`}</text><line class="hz-wall" data-wall="${i}" x1="${w.a.x - x0}" y1="${y1 - w.a.y}" x2="${w.b.x - x0}" y2="${y1 - w.b.y}" stroke-width="${18 * k}"/>`; }).join("");
      const box = svg(s, `${-13 * k} ${-13 * k} ${W + 26 * k} ${H + 26 * k}`, "hz-mini-svg"); box.removeAttribute("aria-hidden"); box.setAttribute("role", "img"); box.setAttribute("aria-label", "Raum von oben, Außenwände orange");
      box.addEventListener("click", (e) => { const t = (e.target as Element).closest<SVGElement>("[data-wall]"); if (!t) return; const i = Number(t.dataset.wall); r.outer = r.outer.includes(i) ? r.outer.filter((x) => x !== i) : [...r.outer, i]; mark<RoomOpen>(r, "outer", !r.outer.length); paint(); upd(); });
      map.replaceChildren(box, h("p", { class: "hz-tip", text: "Tippe die Wände an, die nach draußen gehen. Sie werden orange." }), none);
      const no = !r.outer.length && !isOpen(r, "outer"); none.classList.toggle("on", no); none.setAttribute("aria-pressed", String(no));
    };
    const name = h("input", { id: "hz-name", value: r.name, maxlength: "60", autocomplete: "off" }); name.addEventListener("input", () => { r.name = name.value.trim() || "Raum"; change(); });
    const xs = r.pts.map((q) => q.x), ys = r.pts.map((q) => q.y); let w = Math.max(...xs) - Math.min(...xs), d = Math.max(...ys) - Math.min(...ys);
    const size = () => { r.pts = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: d }, { x: 0, y: d }]; paint(); upd(); }, okLen = (v: number | null): v is number => v !== null && v >= 0.5 && v <= 60;
    const glass = field("hz-glass", "Fenster und Glastüren zusammen", "m²", isOpen(r, "glass") ? null : r.glass, (v) => { const ok = v !== null && v >= 0; r.glass = ok ? v : 0; mark<RoomOpen>(r, "glass", !ok); upd(); }, { hold: "offen", min: 0, step: 0.01, open: () => isOpen(r, "glass") }), more = (t: string, a: number, id: string) => btn(t, () => { r.glass = a ? Math.round((r.glass + a) * 100) / 100 : 0; mark<RoomOpen>(r, "glass"); glass.querySelector("input")!.value = r.glass.toLocaleString("de-DE"); upd(); }, "hz-chip", id);
    const temp = field("hz-temp", "Temperatur im Raum", "°C", r.temp, (v) => { if (v !== null && v >= 5 && v <= 30) { r.temp = v; upd(); } }, { min: 5, max: 30, hint: "üblich für diese Nutzung, änderbar" });
    const back = needs(btn("‹ Alle Räume", () => open(null), "hz-only-phone", "hz-rooms-back"), () => !r.open?.length && !!missing(p).length), del = btn("Raum löschen", () => { p.rooms = p.rooms.filter((x) => x !== r); change(); open(null); }, "", "hz-del");
    side.replaceChildren(back, sec(r.name, detail, map), sec("Raum", h("label", { class: "hz-field" }, h("span", { text: "Name" }), name), pick("hz-kind", "Nutzung", r.kind, (Object.keys(ROOM_KINDS) as RoomKind[]).map((k) => [k, ROOM_KINDS[k].name] as [RoomKind, string]), (v) => { r.kind = v; r.temp = ROOM_KINDS[v].temp; temp.querySelector("input")!.value = String(r.temp); upd(); }), temp,
      !r.from && h("div", { class: "hz-two" }, field("hz-rw", "Länge", "m", isOpen(r, "w") ? null : w / 1000, (v) => { if (okLen(v)) w = v * 1000; mark<RoomOpen>(r, "w", !okLen(v)); size(); }, { ...LEN, open: () => isOpen(r, "w") }), field("hz-rd", "Breite", "m", isOpen(r, "d") ? null : d / 1000, (v) => { if (okLen(v)) d = v * 1000; mark<RoomOpen>(r, "d", !okLen(v)); size(); }, { ...LEN, open: () => isOpen(r, "d") })), field("hz-rh", "Höhe", "m", isOpen(r, "height") ? null : r.height / 1000, (v) => { const ok = v !== null && v >= 1 && v <= 20; if (ok) r.height = v * 1000; mark<RoomOpen>(r, "height", !ok); upd(); }, { hold: "offen", min: 1, max: 20, step: 0.01, open: () => isOpen(r, "height") })),
      sec("Fenster", h("div", { class: "hz-chips" }, more("Kein Fenster", 0, "hz-nowin"), more("+ Fenster 1,2 × 1,3", 1.56, "hz-win"), more("+ Balkontür 1,0 × 2,1", 2.1, "hz-door"), more("+ Glasfront 2,5 × 2,2", 5.5, "hz-front")), glass),
      sec("Darüber und darunter", chips<Above | null>("Was ist über dem Raum?", () => (isOpen(r, "above") ? null : r.above), [["warm", "Beheizter Raum"], ["dach", "Dach oder kalter Speicher"]], (v) => { r.above = v!; mark<RoomOpen>(r, "above"); upd(); }), chips<Below | null>("Was ist unter dem Raum?", () => (isOpen(r, "below") ? null : r.below), [["warm", "Beheizter Raum"], ["kalt", "Keller oder Erdreich"]], (v) => { r.below = v!; mark<RoomOpen>(r, "below"); upd(); })),
      sec("Wie wird geheizt?", chips("Wärme kommt aus", () => r.floor, [[false, "Heizkörper", "hz-r-hk"], [true, "Fußboden", "hz-r-fbh"]], (v) => { r.floor = v; upd(); })), del);
    say(); paint();
  }
  const jump = c.jump; c.jump = undefined; open(p.rooms.find((r) => r.id === jump) ?? null);
  if (jump === "") side.scrollIntoView({ block: "nearest" });
  c.refresh = (typing) => { if (sel && !p.rooms.includes(sel)) open(null); else { list(); if (!typing) form(); } };
}

/* ---------- Heizkörper ---------- */
export function koerper(c: Ctx): void {
  const p = c.plan; if (gate(c)) return;
  const top = h("div", { class: "hz-topbar" }), cards = h("div", { class: "hz-rads" }), R = some(p, false), F = some(p, true);
  const upd = () => { c.touch(); head(); draw(); };
  const fit = (r: RoomPlan) => { const l = roomLoss(p, r).total; return suggestRadiator(l, p.flow, r.temp, r.radiator?.height ?? 600) ?? suggestRadiator(l, p.flow, r.temp, 900, 3000); };
  function head(): void {
    const w = worstFlow(p), open = R.filter((r) => !radiatorOf(r)).length;
    const text = !R.length ? "Alle Räume haben Fußbodenheizung." : open ? `${open === 1 ? "In 1 Raum" : `In ${open} Räumen`} ist noch kein Heizkörper gewählt.` : w!.flow === null ? `Der Heizkörper in „${w!.room.name}“ ist auch mit 75 °C zu klein.` : w!.flow <= p.flow ? `Alle Räume werden mit ${p.flow} °C warm.` : `So wie jetzt muss das Wasser ${w!.flow} °C warm sein. Es liegt an „${w!.room.name}“.`;
    const good = !!R.length && !open && w!.flow !== null && w!.flow <= p.flow;
    top.replaceChildren(h("div", { class: "hz-flow" }, h("span", { text: "Vorlauf: so warm kommt das Wasser" }), h("div", { class: "hz-chips", role: "group", "aria-label": "Vorlauf" }, ...FLOWS.map((f) => { const b = btn(`${f} °C`, () => { p.flow = f; upd(); }, `hz-chip${f === p.flow ? " on" : ""}`); b.dataset.flow = String(f); b.setAttribute("aria-pressed", String(f === p.flow)); return b; }))), h("p", { class: good ? "hz-good" : "hz-warn", id: "hz-verdict", text }), h("p", { class: "hz-small", text: "Bis 55 °C arbeitet eine Wärmepumpe gut. Je kälter das Wasser sein darf, desto weniger Strom braucht sie." }), R.length ? btn("Überall passende wählen", () => { for (const r of R) { const l = roomLoss(p, r).total; const x = radiatorOf(r); if (!x || radiatorPower(x, p.flow, r.temp) < l) { const n = fit(r); if (n) { r.radiator = n; delete r.radOpen; } } } upd(); }, "hz-main", "hz-fit-all") : "");
  }
  function draw(): void {
    cards.replaceChildren(...R.map((r) => {
      const l = roomLoss(p, r).total, y = r.radiator, ro = r.radOpen ?? [], x = radiatorOf(r), got = x ? radiatorPower(x, p.flow, r.temp) : 0, ok = got >= l, need = x ? flowNeeded(x, l, r.temp) : null, s = fit(r);
      const bar = h("i"); bar.style.width = `${Math.min(100, (got / l) * 100)}%`;
      const sel = (id: string, label: string, v: number, list: [number, string][], fn: (n: number) => void) => { const e = pick(`${id}-${r.id}`, label, v, list, fn, "", () => v === 0); e.classList.add("hz-mini-field"); return e; }, base = y ?? { type: 22 as RadType, height: 600, length: 1000 }, set = (k: RadOpen, v: number) => { r.radiator = { ...base, ...(v ? { [k]: v } : {}) }; const rest = ro.filter((o) => o !== k); if (!v) rest.push(k); if (rest.length) r.radOpen = rest; else delete r.radOpen; upd(); }, ask = (k: RadOpen, L: [number, string][]): [number, string][] => (ro.includes(k) ? [[0, "wählen"], ...L] : L), val = (k: RadOpen) => (ro.includes(k) ? 0 : base[k]);
      return needs(h("article", { class: `hz-rad${x ? (ok ? " ok" : " bad") : ""}`, "data-rad": r.id },
        h("header", {}, h("strong", { text: r.name }), h("span", { text: `braucht ${n0(l)} W bei ${r.temp} °C` })),
        x ? h("div", { class: "hz-rad-pic", "aria-hidden": "true" }, radPic(x.type, x.height, x.length)) : null,
        y ? h("div", { class: "hz-three" }, sel("hz-t", "Typ", val("type"), ask("type", [[11, "Typ 11"], [21, "Typ 21"], [22, "Typ 22"], [33, "Typ 33"]]), (v) => set("type", v)), sel("hz-h", "Höhe", val("height"), ask("height", RAD_HEIGHTS.map((v) => [v, `${v} mm`])), (v) => set("height", v)), sel("hz-l", "Länge", val("length"), ask("length", [...new Set([...RAD_LENGTHS, y.length])].sort((a, b) => a - b).map((v) => [v, `${v} mm`])), (v) => set("length", v))) : null,
        y && !x ? h("p", { class: "hz-may", text: "Wähle Typ, Höhe und Länge. Der Typ steht auf dem Typenschild oder du zählst Platten und Bleche von oben." }) : null,
        x ? h("div", { class: "hz-rad-out" }, h("span", { class: "hz-bar" }, bar), h("b", { text: `${n0(got)} W` })) : null,
        x ? h("p", { class: ok ? "hz-yes" : "hz-may", text: ok ? `reicht, auch noch mit ${need} °C` : need === null ? "zu klein, auch mit 75 °C" : `zu klein, reicht erst ab ${need} °C` }) : null,
        !ok && (s ? btn(`Typ ${s.type}, ${s.height} × ${s.length} nehmen`, () => { r.radiator = s; delete r.radOpen; upd(); }, "") : h("p", { class: "hz-small", text: "Ein einzelner Heizkörper reicht bei diesem Vorlauf nicht. Zwei Heizkörper, Fußbodenheizung oder mehr Dämmung helfen." })),
        !y && btn("Vorhandenen eintragen", () => { r.radiator = { ...base }; r.radOpen = ["type", "height", "length"]; upd(); }, "", `hz-have-${r.id}`)), () => !y);
    }), ...F.map((r) => { const l = roomLoss(p, r), hot = l.perArea > FLOOR_LIMIT; return h("article", { class: `hz-rad ${hot ? "bad" : "ok"}` }, h("header", {}, h("strong", { text: r.name }), h("span", { text: `braucht ${n0(l.total)} W bei ${r.temp} °C` })), h("div", { class: "hz-rad-pic" }, svg(COIL, "0 0 48 48", "hz-coil")), h("p", { class: hot ? "hz-may" : "hz-yes", text: hot ? `Fußbodenheizung: ${n0(l.perArea)} W/m² sind zu viel, höchstens etwa ${FLOOR_LIMIT}. Hier braucht es zusätzlich einen Heizkörper.` : `Fußbodenheizung: ${n0(l.perArea)} W/m², das schafft der Boden (höchstens etwa ${FLOOR_LIMIT}).` }), btn("Rohre verlegen", () => c.go("floor"), "")); }));
  }
  head(); draw(); c.body.append(top, cards, c.sources(CALC_SOURCES, NOTE));
}
/** Heizkörper im richtigen Verhältnis: vorn die Platte, rechts der Schnitt mit Platten und Blechen */
function radPic(type: RadType, hh: number, l: number): HTMLElement {
  const n = Math.round(l / 50), plates = Math.floor(type / 10), fins = type % 10; let s = `<rect width="${l}" height="${hh}" rx="14" fill="#f3f1ec" stroke="#9aa4ae" stroke-width="8"/>`;
  for (let i = 1; i < n; i++) s += `<path d="M${(l / n) * i} 40V${hh - 40}" stroke="#cbc6bb" stroke-width="9"/>`;
  const x0 = 3150; for (let i = 0; i < plates; i++) s += `<rect x="${x0 + i * 75}" width="26" height="${hh}" rx="10" fill="#f3f1ec"/>`;
  for (let i = 0; i < fins; i++) s += `<path d="M${x0 + 34 + i * 75} 40V${hh - 40}" stroke="#ff9d4d" stroke-width="18" stroke-dasharray="26 16"/>`;
  return svg(s, `-10 ${hh - 910} 3420 920`, "hz-rad-svg");
}

/* ---------- Wärmepumpe ---------- */
export function pumpe(c: Ctx): void {
  const p = c.plan; if (gate(c, true)) return;
  const left = h("div", { class: "hz-list" }), side = h("div", { class: "hz-side" }), upd = () => { c.touch(); draw(); };
  c.body.append(left, side);
  function draw(): void {
    const need = pumpSize(p), b = bivalence(p), f = BLOCK[p.block], lw = p.pump.sound, miss = (["place", "distance", "zone"] as HouseOpen[]).filter((k) => isOpen(p, k)), lp = lw === null || miss.length ? null : soundAt(lw, p.pump.place, p.pump.distance), lim = NIGHT[p.pump.zone].limit, far = lw === null ? null : soundDistance(lw, p.pump.place, p.pump.zone);
    left.replaceChildren(big("hz-pump-kw", `mindestens ${n1(need)} kW`, `bei ${deg(p.outside)} draußen`), h("p", { class: "hz-small", text: `Heizlast ${kw(houseLoad(p))} + Warmwasser für ${p.persons} Personen ${n1(HOT_WATER_KW * p.persons)} kW${f > 1 ? `, mal ${n1(f)} wegen der Sperrzeit` : ""}. Größer als nötig ist nicht besser: Zu große Geräte gehen ständig an und aus.` }), chart(p),
      b ? h("p", { class: b.rod > 0 && b.temp > -2 ? "hz-warn" : "hz-good", id: "hz-biv", text: b.rod <= 0 ? "Das Gerät schafft auch den kältesten Tag allein." : `Bis ${deg(b.temp)} schafft das Gerät alles allein. Am kältesten Tag hilft der Heizstab mit ${n1(b.rod)} kW.${b.temp > -2 ? " Der Punkt sollte zwischen −2 und −5 °C oder darunter liegen. Nimm lieber ein größeres Gerät." : ""}` }) : h("p", { class: "hz-small", id: "hz-biv", text: "Trage die Leistung aus dem Datenblatt ein. Dann siehst du, ab welcher Temperatur der Heizstab helfen muss." }),
      h("h3", { class: "hz-gap-top", text: "Schall beim Nachbarn in der Nacht" }), soundPic(p, lp),
      lp === null ? h("p", { class: "hz-small", id: "hz-sound", text: lw === null ? "Trage den Schallleistungspegel aus dem Datenblatt ein. Es zählt der Wert für die Nacht." : `Es fehlt noch: ${miss.map((k) => HOUSE_OPEN[k]).join(", ")}.` }) : h("p", { class: lp <= lim - MARGIN ? "hz-good" : "hz-warn", id: "hz-sound", text: lp <= lim - MARGIN ? `Beim Nachbarn kommen etwa ${n0(lp)} dB(A) an. Erlaubt sind nachts ${lim}. Das passt mit genug Abstand.` : `Beim Nachbarn kommen etwa ${n0(lp)} dB(A) an, erlaubt sind nachts ${lim}. Empfohlen sind ${MARGIN} dB weniger. Dafür braucht es ${n1(Math.ceil(far! * 10) / 10)} m Abstand oder ein leiseres Gerät.` }));
  }
  const kwf = (id: string, t: string, k: "cold" | "mild") => field(id, t, "kW", p.pump[k], (v) => { p.pump[k] = v !== null && v > 0 && v <= 500 ? v : null; upd(); }, { hold: "offen", open: () => p.pump[k] === null });
  side.append(sec("Aus dem Datenblatt", h("p", { class: "hz-small", text: `Heizleistung bei der Wassertemperatur, die du brauchst (Heizkörper ${p.flow} °C, Fußboden 35 °C).` }), kwf("hz-cold", "Leistung bei −7 °C", "cold"), kwf("hz-mild", "Leistung bei +2 °C", "mild"), field("hz-lw", "Schallleistung nachts", "dB(A)", p.pump.sound, (v) => { p.pump.sound = v !== null && v >= 20 && v <= 110 ? v : null; upd(); }, { hold: "offen", open: () => p.pump.sound === null })),
    sec("Strom", chips("Sperrzeit vom Stromanbieter am Tag", () => p.block, [[0, "keine"], [2, "2 Stunden"], [4, "4 Stunden"], [6, "6 Stunden"]], (v) => { p.block = v; upd(); })),
    sec("Aufstellung", chips<Place | null>("Wo steht das Gerät?", () => (isOpen(p, "place") ? null : p.pump.place), (Object.keys(REFLECT) as Place[]).map((k) => [k, REFLECT[k].name, `hz-p-${k}`]), (v) => { p.pump.place = v!; mark<HouseOpen>(p, "place"); upd(); }), field("hz-dist", "Abstand zum Fenster des Nachbarn", "m", isOpen(p, "distance") ? null : p.pump.distance, (v) => { const ok = v !== null && v >= 1; if (ok) p.pump.distance = v; mark<HouseOpen>(p, "distance", !ok); upd(); }, { hold: "offen", min: 1, open: () => isOpen(p, "distance") }), chips<Zone | null>("Was für ein Gebiet ist es?", () => (isOpen(p, "zone") ? null : p.pump.zone), (Object.keys(NIGHT) as Zone[]).map((k) => [k, NIGHT[k].name, `hz-z-${k}`]), (v) => { p.pump.zone = v!; mark<HouseOpen>(p, "zone"); upd(); })), c.sources(CALC_SOURCES, `${NOTE} Beim Schall ist 3 dB Zuschlag für brummende Töne eingerechnet. Tiefe Töne und Mauern dazwischen sind nicht berücksichtigt.`));
  draw();
}
function chart(p: HeatPlan): HTMLElement {
  const a = Math.min(p.outside, -8) - 2, b = HEAT_LIMIT + 3, top = Math.max(pumpSize(p), pumpAt(p, 7) ?? 0) * 1.18, X = (t: number) => 46 + ((t - a) / (b - a)) * 500, Y = (k: number) => 226 - (k / top) * 200, step = [1, 2, 5, 10, 20, 50, 100].find((s) => top / s <= 6) ?? 200; let s = "";
  for (let k = 0; k <= top; k += step) s += `<path d="M46 ${Y(k)}H546" stroke="#2b343e"/><text x="38" y="${Y(k) + 4.5}" text-anchor="end">${k}</text>`;
  for (let t = Math.ceil(a / 5) * 5; t <= b; t += 5) s += `<text x="${X(t)}" y="246" text-anchor="middle">${t < 0 ? "−" : ""}${Math.abs(t)}</text>`;
  s += `<text x="546" y="264" text-anchor="end">draußen in °C</text><text x="10" y="16">kW</text>`;
  const line = `M${X(p.outside)} ${Y(needAt(p, p.outside))}L${X(HEAT_LIMIT)} ${Y(needAt(p, HEAT_LIMIT))}L${X(b)} ${Y(needAt(p, b))}`, bi = bivalence(p);
  if (bi && bi.rod > 0) s += `<path d="M${X(p.outside)} ${Y(needAt(p, p.outside))}L${X(bi.temp)} ${Y(needAt(p, bi.temp))}L${X(p.outside)} ${Y(pumpAt(p, p.outside)!)}z" fill="#ff9d4d" opacity=".35"/>`;
  s += `<path d="${line}" fill="none" stroke="#ff8a5c" stroke-width="4" stroke-linejoin="round"/>`;
  const label = (x: number, y: number, t: string, col: string, an = "start") => `<text x="${x}" y="${y}" fill="${col}" class="hz-ch" text-anchor="${an}">${t}</text>`;
  s += label(X(3) + 6, Y(needAt(p, 3)) - 12, "braucht das Haus", "#ffab88");
  if (pumpAt(p, 0) !== null) s += `<path d="M${X(p.outside)} ${Y(pumpAt(p, p.outside)!)}L${X(7)} ${Y(pumpAt(p, 7)!)}" fill="none" stroke="#6fb0ff" stroke-width="4"/>` + label(X(7) + 8, Y(pumpAt(p, 7)!) + 5, "schafft das Gerät", "#9ccaff");
  if (bi && bi.rod > 0) s += `<circle cx="${X(bi.temp)}" cy="${Y(needAt(p, bi.temp))}" r="7" fill="#ffd166" stroke="#14181d" stroke-width="2"/>`;
  const e = svg(s, "0 0 600 270", "hz-chart"); e.removeAttribute("aria-hidden"); e.setAttribute("role", "img"); e.setAttribute("aria-label", "Kennlinie: Bedarf des Hauses und Leistung der Wärmepumpe über der Außentemperatur"); return e;
}
function soundPic(p: HeatPlan, lp: number | null): HTMLElement {
  const ok = lp !== null && lp <= NIGHT[p.pump.zone].limit - MARGIN, col = lp === null ? "#93a0ad" : ok ? "#43b871" : "#f0883e";
  return svg(`<rect y="112" width="600" height="28" fill="#1c2620"/>${p.pump.place !== "frei" ? '<path d="M26 22h22v90H26z" fill="#b9a78c"/>' : ""}${p.pump.place === "ecke" ? '<path d="M48 22h70v90H48z" fill="#cbbb9f" opacity=".55"/>' : ""}<rect x="58" y="72" width="58" height="38" rx="4" fill="#dfe4e8"/><circle cx="81" cy="91" r="14" fill="#2c343c"/>${[0, 1, 2, 3].map((i) => `<path d="M${136 + i * 34} ${84 - i * 7}q${10 + i * 4} ${10 + i * 6} 0 ${20 + i * 12}" fill="none" stroke="${col}" stroke-width="4" stroke-linecap="round" opacity="${1 - i * 0.2}"/>`).join("")}<path d="M456 60 508 22l52 38v52H456z" fill="#e9e3d7"/><path d="M448 64 508 20l60 44" fill="none" stroke="#a65f4d" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/><rect x="474" y="66" width="26" height="26" fill="#9fcaf2" stroke="#fff" stroke-width="3"/><path d="M118 126H474M118 120v12M474 120v12" stroke="#eef2f6" stroke-width="2"/><rect x="258" y="115" width="84" height="22" rx="11" fill="#14181d"/><text x="300" y="131" text-anchor="middle" font-size="14" font-weight="700" fill="#fff">${isOpen(p, "distance") ? "offen" : `${n1(p.pump.distance)} m`}</text>${lp === null ? "" : `<rect x="342" y="50" width="96" height="30" rx="15" fill="${col}"/><text x="390" y="70" text-anchor="middle" font-size="15" font-weight="800" fill="#10151b">${n0(lp)} dB(A)</text>`}`, "0 0 600 140", "hz-soundpic");
}

/* ---------- Rohre ---------- */
export function rohre(c: Ctx): void {
  const p = c.plan; if (gate(c, true)) return;
  const list = h("div", { class: "hz-runs" }), draw = () => list.replaceChildren(...runs(p).map((r) => {
    const S = PIPES[p.pipe].sizes, i = S.indexOf(r.size), less = i > 0 ? S[i - 1] : null, f = less && pipeFlow(r.lph, less.inner, PIPES[p.pipe].rough), out = Number(r.size.name.split(" ")[0]), k = 20 / 63;
    return h("article", { class: "hz-run-row", "data-run": r.id }, svg(`<circle cx="24" cy="24" r="${Math.max(6, out * k + 2)}" fill="${p.pipe === "kupfer" ? "#c9793f" : "#e8e4da"}"/><circle cx="24" cy="24" r="${Math.max(6, out * k + 2) * (r.size.inner / out)}" fill="#1f5fae"/>`, "0 0 48 48", "hz-run-ic"), h("div", {}, h("strong", { text: r.name }), h("small", { text: `${kw(r.watt)} · ${n0(r.lph)} Liter je Stunde · ${r.spread} °C Unterschied zwischen Vor- und Rücklauf` })), h("div", { class: "hz-run-size" }, h("b", { text: r.ok ? r.size.name : `größer als ${r.size.name}` }), h("small", { text: `${n2(r.flow.speed)} m/s · ${n0(r.flow.drop)} Pa/m` }), f && less && f.drop < 160 && f.speed < 1 ? h("small", { class: "hz-may", text: `knapp darunter: ${less.name} mit ${n0(f.drop)} Pa/m` }) : null));
  }));
  c.body.append(h("div", { class: "hz-topbar" }, chips("Welches Rohr nimmst du?", () => p.pipe, (Object.keys(PIPES) as PipeMaterial[]).map((k) => [k, PIPES[k].name, `hz-m-${k}`]), (v) => { p.pipe = v; c.touch(); draw(); }), h("p", { class: "hz-small", text: "Vorgeschlagen wird das kleinste Rohr, das leise bleibt (im Raum höchstens 0,4 m/s, im Keller 1 m/s) und höchstens 100 Pascal je Meter bremst. Geht der Hersteller der Wärmepumpe größer, gilt seine Angabe." })), list, c.sources(CALC_SOURCES, `${NOTE} Bögen, Ventile und die Pumpe sind nicht eingerechnet.`)); draw();
}

/* ---------- Speicher und Druck ---------- */
export function speicher(c: Ctx): void {
  const p = c.plan; if (gate(c, true)) return;
  const grid = h("div", { class: "hz-tanks" });
  const pic = (k: Look) => { const url = thumb(k); return h("span", { class: "hz-tank-pic", "data-look": k }, url ? h("img", { src: url, alt: "" }) : null); };
  const outs = { ww: h("div"), pu: h("div"), mag: h("div") };
  const draw = () => {
    const w = hotWater(p), b = bufferTank(p), v = vessel(p);
    outs.ww.replaceChildren(big("hz-ww-l", !p.persons ? "nicht nötig" : w.size ? `${n0(w.size)} l` : "über 1.000 l", p.persons ? `gerechnet ${n0(w.need)} l` : ""), h("p", { class: "hz-small", text: p.persons ? `Reicht für ${p.persons} Personen für den ganzen Tag. Der Wärmetauscher im Speicher braucht mindestens ${n1(w.coil)} m² Fläche.` : "Es wohnt niemand im Haus, der warmes Wasser braucht." }));
    outs.pu.replaceChildren(big("hz-pu-l", p.buffer ? (b.size ? `${n0(b.size)} l` : "über 1.000 l") : "ohne", p.buffer ? `gerechnet ${n0(b.need)} l` : ""), h("p", { class: "hz-small", text: p.buffer ? "20 Liter je kW Heizlast. Gut, wenn viele Räume einzeln abschalten." : "Fußbodenheizung speichert selbst viel Wärme. Ob das Gerät einen Puffer braucht, steht in seiner Anleitung." }));
    if (isOpen(p, "rise")) outs.mag.replaceChildren(big("hz-mag-l", "offen", ""), h("p", { class: "hz-small", text: "Trage ein, wie hoch der oberste Heizkörper über dem Gefäß hängt. Daraus folgt der Vordruck." }));
    else outs.mag.replaceChildren(big("hz-mag-l", v.size ? `${n0(v.size)} l` : "nicht möglich", v.size ? `gerechnet ${n1(v.need)} l` : ""), h("p", { class: "hz-small", text: `Vordruck ${n1(v.pre)} bar, Sicherheitsventil 3 bar. In der Heizung sind etwa ${n0(v.volume)} l Wasser, warm dehnen sie sich um ${n1(v.grow)} l aus.` }));
  }, upd = () => { c.touch(); draw(); };
  grid.append(h("article", { class: "hz-tank" }, pic("warmwasserspeicher"), h("h3", { text: "Warmwasserspeicher" }), outs.ww, field("hz-p2", "Personen", "", p.persons, (v) => { if (v !== null && v >= 0 && v <= 60) { p.persons = Math.round(v); upd(); } }), chips("Wasser im Speicher", () => p.tank, [[50, "50 °C"], [55, "55 °C"], [60, "60 °C"]], (v) => { p.tank = v; upd(); })),
    h("article", { class: "hz-tank" }, pic("pufferspeicher"), h("h3", { text: "Pufferspeicher" }), outs.pu, chips("Einen Puffer einplanen?", () => p.buffer, [[false, "Nein", "hz-pu-no"], [true, "Ja", "hz-pu-yes"]], (v) => { p.buffer = v; upd(); })),
    h("article", { class: "hz-tank" }, pic("ausdehnungsgefaess"), h("h3", { text: "Ausdehnungsgefäß" }), outs.mag, field("hz-rise", "Höhe bis zum obersten Heizkörper", "m", isOpen(p, "rise") ? null : p.rise, (v) => { const ok = v !== null && v >= 0 && v <= 20; if (ok) p.rise = v; mark<HouseOpen>(p, "rise", !ok); upd(); }, { hint: "vom Gefäß aus gemessen", hold: "offen", min: 0, max: 20, open: () => isOpen(p, "rise") })));
  c.body.append(grid, c.sources(CALC_SOURCES, `${NOTE} Ab 400 Litern Speicherinhalt oder mehr als 3 Litern in der Leitung bis zum Hahn gelten im Mehrfamilienhaus eigene Regeln gegen Legionellen.`)); draw();
  void makeThumbs(["warmwasserspeicher", "pufferspeicher", "ausdehnungsgefaess"], (k, url) => { for (const e of c.body.querySelectorAll(`[data-look="${k}"]`)) if (!e.firstChild) e.append(h("img", { src: url, alt: "" })); }).then(() => { c.body.dataset.pics = "ok"; });
}

/* ---------- Ergebnis ---------- */
/** Tabellen für Ansicht und Druck */
export function sheet(p: HeatPlan): HTMLElement {
  const table = (id: string, head: string[], rows: string[][]) => h("div", { class: "hz-scroll" }, h("table", { id }, h("thead", {}, h("tr", {}, ...head.map((t) => h("th", { text: t })))), h("tbody", {}, ...rows.map((r) => h("tr", {}, ...r.map((t) => h("td", { text: t })))))));
  const w = hotWater(p), v = vessel(p), b = bufferTank(p), bi = bivalence(p), kv = (rows: [string, string][]) => h("dl", {}, ...rows.map(([k, t]) => h("div", {}, h("dt", { text: k }), h("dd", { text: t }))));
  return h("div", { class: "hz-sheet" },
    kv([["Heizlast des Hauses", `${kw(houseLoad(p))} bei ${deg(p.outside)}`], ["Wärmepumpe", `mindestens ${n1(pumpSize(p))} kW${bi ? (bi.rod > 0 ? `, Heizstab ab ${deg(bi.temp)}` : ", ohne Heizstab") : ""}`], ["Vorlauf der Heizkörper", some(p, false).length ? `${p.flow} °C, Rücklauf ${p.flow - spreadOf(p.flow)} °C` : "keine Heizkörper"], ["Warmwasserspeicher", p.persons ? (w.size ? `${n0(w.size)} l` : "über 1.000 l") : "nicht nötig"], ["Pufferspeicher", p.buffer ? (b.size ? `${n0(b.size)} l` : "über 1.000 l") : "nicht eingeplant"], ["Ausdehnungsgefäß", v.size && !isOpen(p, "rise") ? `${n0(v.size)} l, Vordruck ${n1(v.pre)} bar` : "offen"]]),
    h("h3", { text: "Räume und Wassermenge zum Einstellen" }),
    table("hz-t-rooms", ["Raum", "Fläche", "Temperatur", "Heizlast", "Heizfläche", "Wassermenge"], p.rooms.map((r) => { const l = roomLoss(p, r), x = radiatorOf(r); return [r.name, `${n1(l.area)} m²`, `${r.temp} °C`, `${n0(l.total)} W`, r.floor ? "Fußbodenheizung" : x ? `Typ ${x.type}, ${x.height} × ${x.length}${radiatorPower(x, p.flow, r.temp) < l.total ? " (zu klein)" : ""}` : "offen", `${n0(litres(l.total, r.floor ? 5 : spreadOf(p.flow)))} l/h`]; })),
    h("h3", { text: `Rohre (${PIPES[p.pipe].name})` }), table("hz-t-pipes", ["Strecke", "Leistung", "Wassermenge", "Rohr", "Geschwindigkeit"], runs(p).map((r) => [r.name, kw(r.watt), `${n0(r.lph)} l/h`, r.size.name, `${n2(r.flow.speed)} m/s`])),
    h("p", { class: "hz-small", text: "Vorplanung mit Richtwerten, kein Nachweis nach DIN EN 12831 und kein Ersatz für die Planung durch den Fachbetrieb." }));
}
export function blatt(c: Ctx): void {
  const p = c.plan; if (gate(c, true)) return;
  const print = () => {
    const f = h("iframe", { title: "Druck", "aria-hidden": "true", style: "position:fixed;width:0;height:0;border:0" }); document.body.append(f); const D = f.contentDocument!, m = c.host.project().meta;
    const css = D.createElement("style"); css.textContent = "body{font:11pt/1.4 system-ui,sans-serif;color:#111;margin:0}h1{font-size:18pt;margin:0 0 2pt}h3{margin:14pt 0 4pt;font-size:12pt}table{border-collapse:collapse;width:100%}th,td{border-bottom:.5pt solid #999;text-align:left;padding:4pt 6pt}dl{display:grid;grid-template-columns:1fr 1fr;gap:4pt 20pt}dl div{display:flex;justify-content:space-between;border-bottom:.5pt solid #ccc}dd{margin:0;font-weight:700}@page{margin:16mm}";
    D.head.append(css); D.title = "Heizung"; const t = D.createElement("h1"); t.textContent = "Heizung: Vorplanung"; const s = D.createElement("p"); s.textContent = [m.name, m.object, m.date.split("-").reverse().join(".")].filter(Boolean).join(" · "); D.body.append(t, s, D.importNode(sheet(p), true));
    f.contentWindow!.addEventListener("afterprint", () => f.remove()); f.contentWindow!.focus(); f.contentWindow!.print();
  };
  const put = () => { if (!c.guard()) return; let n = 0; c.host.commit("Heizung in den Plan", (q) => { c.keep(q); n = insertPlanned(q, p); }); c.close(); c.host.show("plan", n ? `Größen stehen in der Stückliste, ${n === 1 ? "1 Heizkörper steht" : `${n} Heizkörper stehen`} im Raum.` : "Geräte und Größen stehen im Plan und in der Stückliste."); };
  c.body.append(sheet(p), h("footer", { class: "hz-foot" }, btn("Drucken / PDF", print, "", "hz-print"), btn("In Plan und Stückliste", put, "hz-main", "hz-put")));
}
