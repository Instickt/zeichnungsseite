/** Fenster „Fertigungsstraße“: Plätze in Reihenfolge antippen, Zeiten eintragen, sofort sehen, ob es reicht */
import { icon } from "../icons";
import { de } from "./checks";
import { button, el, numField, openWin, toast, winOpen } from "./dom";
import { flowChecks, line, span, stepFor, ways, type Line } from "./factory";
import { isStation } from "./machines";
import type { Flow, Step } from "./model";
import { over } from "./overlay";
import type { Nav } from "./people";
import { S } from "./store";
import type { Tools } from "./tools";
export interface FlowEnv { tools: Tools; nav: () => Nav | null; redraw: () => void; machines: () => void; check: () => void; show3: () => void }
const ID = "gb-flow-win"; let E: FlowEnv, open: string | null = null, more = false, watching = false;
const edit = (f: (x: Flow) => void, key = "") => S.edit((h) => f(h.flow), key);
const one = (id: string, f: (s: Step) => void, key = "") => edit((x) => { const s = x.steps.find((q) => q.id === id); if (s) f(s); }, key);
const picking = () => E.tools.tool.t === "flow";

/** Maschine im Plan angetippt: kommt als nächster Platz dazu */
export function addStation(id: string): void { const it = S.h.items.find((i) => i.id === id); if (!it) return; const L = S.h.flow.steps, was = L.findIndex((s) => s.item === id); if (was >= 0 && was === L.length - 1) { toast(`Ist schon Platz ${was + 1}.`); return; } edit((f) => f.steps.push(stepFor(it))); }
/** Vorschlag: am weitesten links beginnen und immer zur nächsten Maschine gehen */
export function guessOrder(): boolean {
  const L = S.h.items.filter((i) => isStation(i.def)); if (L.length < 2) return false; const X = L.map((i) => i.x), Y = L.map((i) => i.y), wide = Math.max(...X) - Math.min(...X) >= Math.max(...Y) - Math.min(...Y); let now = [...L].sort((a, b) => (wide ? a.x - b.x : b.y - a.y))[0]; const out = [now], rest = new Set(L.filter((i) => i !== now));
  while (rest.size) { let best = Infinity, n = now; for (const i of rest) { const d = Math.hypot(i.x - now.x, i.y - now.y) + (i.storey === now.storey ? 0 : 50000); if (d < best) { best = d; n = i; } } rest.delete(n); out.push(n); now = n; }
  edit((f) => { f.steps = out.map((i) => stepFor(i)); }); return true;
}
function pickMode(): void { if (picking()) E.tools.set({ t: "select" }); else E.tools.set({ t: "flow" }); render(); }

function head(L: Line): HTMLElement {
  const f = S.h.flow, N = L.st[L.neck], k = (t: string, v: string) => el("div", {}, el("small", { text: t }), el("b", { text: v }));
  return el("div", { class: `gb-flow-head is-${L.enough ? "ok" : "warn"}` }, el("div", { class: "gb-sum" }, icon(L.enough ? "check" : "warn", 26), el("div", {}, el("b", { text: L.enough ? "Die Zeiten passen" : `Es fehlen ${de(Math.ceil(f.demand - L.out), 0)} Stück am Tag` }), el("small", { text: L.enough ? `Der langsamste Platz ist ${N.step.name}.` : `${N.step.name} ist zu langsam.` }))),
    el("div", { class: "gb-kpi" }, k("Schafft am Tag", `${de(Math.floor(L.out), 0)} Stück`), k("Takt nötig", span(L.takt)), k("Platz braucht", span(N.eff)), k("Teil ist fertig nach", span(L.lead)), k("Personen", de(Math.ceil(L.men - 0.01), 0))));
}
function row(L: Line, i: number, top: number): HTMLElement {
  const st = L.st[i], s = st.step, neck = i === L.neck && L.st.length > 1, on = open === s.id, b = el("button", { type: "button", class: "gb-st-go", "aria-expanded": String(on) }, el("em", { text: String(i + 1) }), el("span", { class: "gb-st-t" }, el("b", { text: s.name || "Platz" }), el("i", { class: "gb-st-bar" }, el("u", { style: `--w:${Math.min(100, (st.eff / top) * 100)}%` }), el("s", { style: `--x:${Math.min(100, (L.takt / top) * 100)}%` }))), el("small", { text: span(st.eff) }));
  b.addEventListener("click", () => { open = on ? null : s.id; if (!on && s.item) S.select([s.item]); render(); });
  const num = (label: string, unit: string, k: keyof Step, min: number, max: number, digits = 0) => numField(label, unit, 1, s[k] as number, (v, done) => one(s.id, (q) => { (q as unknown as Record<string, unknown>)[k] = digits ? v : Math.round(v); }, done ? "" : `st-${k}`), { min, max, digits });
  const move = (d: number) => edit((f) => { const k = f.steps.findIndex((q) => q.id === s.id), [x] = f.steps.splice(k, 1); f.steps.splice(k + d, 0, x); });
  return el("div", { class: `gb-st ${st.use > 1.0001 ? "is-warn" : st.use > 0.9 ? "is-info" : "is-ok"}${neck ? " is-neck" : ""}${on ? " on" : ""}` }, b,
    st.use > 1.0001 && st.need > s.n ? button(st.need - s.n === 1 ? "Noch einen Platz dazu" : `Auf ${st.need} Plätze erhöhen`, () => one(s.id, (q) => { q.men = (q.men / q.n) * st.need; q.n = st.need; }), { icon: "gb-smart", cls: "gb-fix" }) : null,
    on ? el("div", { class: "gb-st-edit" }, el("div", { class: "gb-fields" }, num("Zeit je Teil", "s", "cycle", 0.1, 1e6, 1), num("Gleiche Plätze", "", "n", 1, 200), num("Personen", "", "men", 0, 500, 1)),
      el("details", {}, el("summary", { text: "Rüsten, Störungen, Ausschuss" }), el("div", { class: "gb-fields" }, num("Rüsten je Los", "min", "setup", 0, 1e5, 1), num("Läuft ohne Störung", "%", "avail", 1, 100, 1), num("Gute Teile", "%", "good", 1, 100, 1), num("Puffer davor", "Stück", "buffer", 0, 1e6))),
      el("div", { class: "gb-row" }, i ? button("Früher", () => move(-1), { title: "Eine Stelle nach vorn" }) : null, i < L.st.length - 1 ? button("Später", () => move(1), { title: "Eine Stelle nach hinten" }) : null, button("Entfernen", () => edit((f) => { f.steps = f.steps.filter((q) => q.id !== s.id); }), { icon: "delete" }))) : null);
}
function render(): void {
  over.flow = true; const f = S.h.flow, W = ways(S.h, E.nav() ?? undefined), L = line(f, W), has = S.h.items.some((i) => isStation(i.def)), body: Node[] = [];
  const picked = button(picking() ? "Fertig" : L ? "Weitere antippen" : "Maschinen antippen", pickMode, { icon: picking() ? "check" : "gb-flow", cls: picking() || !L ? "primary" : "", id: "gb-flow-pick" });
  if (!L) body.push(el("div", { class: "gb-empty" }, icon("gb-flow", 40), el("b", { text: "Wie läuft ein Teil durch die Halle?" }), el("p", { text: has ? "Tipp die Maschinen in der Reihenfolge an, in der ein Teil durchläuft. Das Programm rechnet dann, ob die Zeiten passen." : "Stell zuerst ein paar Maschinen auf. Danach verbindest du sie hier." })), el("div", { class: "gb-row" }, ...(has ? [picked, button("Reihenfolge vorschlagen", () => { if (!guessOrder()) toast("Dafür braucht es mindestens zwei Maschinen."); }, { icon: "gb-smart", id: "gb-flow-guess" })] : [button("Maschinen aussuchen", E.machines, { icon: "gb-mach", cls: "primary" })])));
  else {
    const top = Math.max(L.takt * 1.25, ...L.st.map((s) => s.eff)); body.push(head(L), el("div", { class: "gb-fields" }, numField("Gebraucht am Tag", "Stück", 1, f.demand, (v, done) => edit((x) => { x.demand = v; }, done ? "" : "bedarf"), { min: 0, max: 1e7, digits: 0, id: "gb-demand" }), numField("Schichten", "", 1, f.shifts, (v, done) => { if (done) edit((x) => { x.shifts = Math.round(v); }); }, { min: 1, max: 3, digits: 0 })),
      el("div", { class: "gb-sts" }, el("small", { class: "gb-st-legend", text: "Der Balken ist die Zeit je Teil. Der Strich ist der nötige Takt." }), ...L.st.map((_, i) => row(L, i, top))),
      el("div", { class: "gb-row" }, picked, button("Handarbeit", () => { const s = stepFor(undefined); edit((x) => x.steps.push(s)); open = s.id; render(); }, { icon: "plus", title: "Platz ohne Maschine dazu" }), button("In 3D laufen lassen", E.show3, { icon: "play", id: "gb-flow-3d" }), button("Prüfen", E.check, { icon: "gb-check" })));
    const d = el("details", { class: "gb-flow-more", ...(more ? { open: "" } : {}) }, el("summary", { text: "Arbeitszeit und Transport" }), el("div", { class: "gb-fields" }, ...([["Stunden je Schicht", "h", "hours", 0.5, 24, 2], ["Pausen je Schicht", "min", "brk", 0, 600, 0], ["Teile je Los", "", "lot", 1, 1e6, 0], ["Transport", "m/s", "speed", 0.05, 20, 2], ["Teile je Fahrt", "", "load", 1, 1e5, 0]] as [string, string, "hours" | "brk" | "lot" | "speed" | "load", number, number, number][]).map(([t, u, k, a, b, g]) => numField(t, u, 1, f[k], (v, done) => edit((x) => { x[k] = g ? v : Math.round(v); }, done ? "" : `f-${k}`), { min: a, max: b, digits: g })))); d.addEventListener("toggle", () => { more = d.open; }); body.push(d);
    const C = flowChecks(S.h, W, L).filter((c) => c.level === "warn" && !/^(Zu langsam|Engpass)/.test(c.title)); if (C.length) body.push(el("div", { class: "gb-chks" }, ...C.slice(0, 4).map((c) => el("div", { class: "gb-chk is-warn" }, icon("warn", 18), el("span", {}, el("b", { text: c.title }), el("small", { text: c.text }))))));
    body.push(el("p", { class: "gb-legal", text: "Die Vorgaben sind Beispielwerte. Miss die Zeiten an der echten Maschine. Arbeitsschutz und CE prüft vor dem Start eine Fachkraft." }));
  }
  openWin(ID, "Fertigungsstraße", body, { cls: "gb-win-check gb-win-flow", close: () => { over.flow = false; if (picking()) E.tools.set({ t: "select" }); E.redraw(); } }); E.redraw();
}
export function openFlow(env: FlowEnv): void {
  E = env; if (!watching) { watching = true; let t = 0; S.on((why) => { if (why !== "haus" || !winOpen(ID)) return; clearTimeout(t); t = window.setTimeout(() => { const a = document.activeElement; if (!winOpen(ID) || (a?.tagName === "INPUT" && document.getElementById(ID)?.contains(a))) { E.redraw(); return; } render(); }, 160); }); } render();
}
