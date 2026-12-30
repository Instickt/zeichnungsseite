import { openLand, openShape, setupLand, spotSet } from "./land";
import "../pruefen";
import "../dragPopups";
import "../ribbonFit";
/**
 * Bereich „Gebäudeplanung“: Einstieg. Verdrahtet Grundriss, 3D-Ansicht, Smart-Menü und Fenster.
 * Alles bleibt im Browser: Autospeicher in IndexedDB, Dateien nur auf Wunsch.
 */
import "../style.css";
import "../bkb.css";
import "../struktur/struktur.css";
import "./gebaeude.css";
import "../mobile/shell";
import { applyIcons, icon } from "../icons";
import { setupCommandSearch, setupRibbon } from "../ribbon";
import { setupPanelToggle } from "../layout";
import { setupShare } from "../share";
import { setupSaveReminder } from "../saveReminder";
import { countVisit } from "../live/visits";
import { onSave } from "../fresh";
import { guidePanel } from "../guide";
import { describe } from "../commandJump";
import { ACCEPT_PLAN, loadPlanFile } from "../plan/background";
import { furnishAll, furnishRoom, nextSteps, place, renderBubble, setupBubble } from "./bubble";
import { defOf } from "./catalog";
import { clashes, type Clash } from "./clash";
import { $, button, closeWin, download, el, hold, isM, openWin, toast, winOpen } from "./dom";
import { itemQuad, level } from "./geo";
import { BUTTON_HELP, STEPS, helpStep } from "./help";
import { ZONE, fileName, newId, type Item, type ZoneType } from "./model";
import { Crowd } from "./people";
import { m2 } from "./plan2d";
import { Plan2, type PlanState } from "./plan2d";
import { toMm, understand, type Button, type Cmd } from "./smart";
import { KEY, S, idbGet, idbSet, setRoom, type ViewKind } from "./store";
import { Tools, type Env, type Tool } from "./tools";
import { renderFloors, renderTree, setPeople, storeyAdd } from "./tree";
import { View3, Thumbs, type ShowMode } from "./view3d";
import type { CheckEnv } from "./checkWin";
import { allClashes, openCatalog, openClash, openLoad, openMaterials, openOpenings, openQuant, openRoof, openSite, openStairs, openStart, openWalls, setWizard, setupWindows, wallType } from "./windows";
import { WALL_TYPES } from "./wallTypes";
import { hasWork, ROOF, ROOM_USE } from "./model";
import { fitRoof } from "./ops";
import { shellHouse } from "./templates";
import { openParts, setupParts } from "./parts";
import { openIfc, openPdf } from "./export";
import { proposeHouse, setupHouseLive, liveSession, liveChanged } from "./liveUi";
import { linkChanged, openPlanLink, setupPlanLink } from "./planLink";

const host = $("gb-host"), app = document.body; applyIcons(); setupRibbon();
const reminder = setupSaveReminder(() => save(), "„Öffnen“");
/* ---------- Ansichten ---------- */
const crowd = new Crowd(), plan = new Plan2($("gb-2d")), v3 = new View3($("gb-3d"), crowd), thumbs = new Thumbs(); let bad = new Set<string>(), found: Clash[] = [];
const planState = (): PlanState => ({ storey: S.active, sel: S.sel, room: S.room, hover: tools.hover, bad, opts: S.opts, images: S.images, ghost: tools.ghost, people: crowd.walkers, marks: marks() });
const checkEnv = (): CheckEnv => ({ focus, redraw: () => { plan.set(S.h, planState()); plan.need(); if (S.view !== "2d") flow3(); }, clashes: allClashes, openClash, openFlow: () => { void flowWin(); }, press: (id) => { closeWin(); $(id).click(); }, nav: () => crowd.map, report: () => openPdf(plan, v3, "bericht") });
const checkWin = async (t?: Parameters<typeof import("./checkWin")["openCheck"]>[1]) => { const m = await import("./checkWin"); m.openCheck(checkEnv(), t); };
const flowMod = () => import("./flowWin"), flowWin = async () => { const m = await flowMod(); m.openFlow({ tools, nav: () => crowd.map, redraw: checkEnv().redraw, machines: () => openCatalog("gewerbe"), check: () => { void checkWin("fertigung"); }, show3: () => { if (S.view === "2d") setView(isM() && innerWidth < 760 ? "3d" : "both"); flow3(true); if (isM()) closeWin("gb-flow-win"); } }); requestAnimationFrame(() => plan.beside(S.h.flow.steps.flatMap((s) => { const i = S.h.items.find((x) => x.id === s.item && x.storey === S.active); return i ? itemQuad(i) : []; }), document.getElementById("gb-flow-win"))); };
/** Teile in 3D laufen lassen; solange sich an der Straße nichts ändert, bleiben sie einfach unterwegs */
let flowKey = "", flowRun = false; function flow3(on = false): void { flowRun = on || (flowRun && S.h.flow.steps.length > 1); const k = flowRun ? JSON.stringify([S.h.flow.steps.map((s) => s.item), S.h.items.length, S.h.walls.length, S.h.items.filter((i) => S.h.flow.steps.some((s) => s.item === i.id)).map((i) => [i.x, i.y, i.storey])]) : ""; if (k === flowKey) return; flowKey = k; if (k) v3.flow.set(S.h, crowd.map); else v3.flow.clear(); v3.need(); }
const marks = () => found.filter((c) => c.level === "fehler" && c.storey === S.active).slice(0, 40).map((c, i) => ({ at: { x: c.at.x, y: c.at.y }, n: i + 1 }));
let at3 = 0, t3 = 0, cost3 = 0; const draw3 = (only?: string) => { if (v3.paused) return; const t0 = performance.now(); t3 = 0; if (S.view !== "2d") v3.update(S.h, { active: S.active, mode: v3.walk ? "haus" : S.mode, sel: S.room ? new Set([S.room]) : S.sel, bad, lines: S.opts.lines, month: S.month, hour: S.hour }, only); at3 = performance.now(); cost3 = at3 - t0; };
/** 3D-Ansicht beim Ziehen gedrosselt nachführen, damit der Zeiger nie wartet */
const soon3 = (ms: number, shell = false) => { if (t3) return; t3 = window.setTimeout(() => draw3(shell && S.dragging ? S.active : undefined), Math.max(0, Math.max(ms, cost3 * 2) - (performance.now() - at3))); };
const env: Env = { plan, v3, crowd, state: planState, hint: (t) => { $("gb-hint").firstElementChild!.textContent = t; }, changedTool, spotSet, station: (id) => { void flowMod().then((m) => m.addStation(id)); }, askText, askLength, menu: () => { renderBubble(true); }, startWalk: (p) => { tools.set({ t: "select" }); startWalk(p); }, picked: () => { renderBubble(true); } };
$("gb-hint").append(el("span"), el("div", { class: "gb-next", id: "gb-next" }));
const tools: Tools = new Tools(env); setupLand(tools); setupBubble({ tools, v3, plan, crowd, ask: (p, was, id) => askText(p, was, id), walkAs, fit, press: (id) => $(id).click() });
setupWindows({ offer: (url) => { void write().then(() => { location.href = url; }); }, tools, v3, thumbs, focus, tool: (id) => $(id).click(), own: openParts, ribbon: (n) => document.querySelector<HTMLButtonElement>(`[data-ribbon="${n}"]`)?.click() });
setupParts((d) => tools.startItem(defOf(S.h, d))); let bubbleTick = 0; v3.onFrame = () => { if (S.view === "3d") place(); if (S.view !== "3d" && crowd.walkers.size && ++bubbleTick % 3 === 0 && [...crowd.walkers.values()].some((w) => w.moving)) plan.need(); };
v3.onWalk = (st) => { S.active = st; S.tell("auswahl"); };
const vpNeed = plan.need.bind(plan); plan.need = () => { vpNeed(); place(); }; const vpGlide = plan.glide.bind(plan); plan.glide = () => { vpGlide(); place(); };

S.locked = () => toast(app.classList.contains("share-previewing") ? "Erst die Vorschau übernehmen oder verwerfen." : "Du siehst in diesem Raum nur zu. Ändern geht nicht.", true);
const steps = hold(() => { const b = $("gb-next"); b.replaceChildren(...(tools.tool.t === "select" && !S.sel.size && !S.room && !v3.walk ? nextSteps(S.h, (id) => $(id).click()).map((n) => button(n.label, n.run, { icon: n.icon })) : [])); }, 120);
const check = hold(() => { found = clashes(S.h); bad = new Set(found.filter((c) => c.level === "fehler").flatMap((c) => c.ids)); const n = found.filter((c) => c.level === "fehler").length, w = $("gb-warn"); w.hidden = !n; if (n) w.replaceChildren(icon("collide", 18), el("span", { text: n === 1 ? "1 Kollision" : `${n} Kollisionen` })); plan.set(S.h, planState()); soon3(0); if (winOpen("gb-clash-win")) openClash(); status(); steps(); }, 260);
const saver = hold(() => { void write(); }, 500); async function write(): Promise<void> { if (liveSession() || app.classList.contains("share-previewing")) return; try { await idbSet(KEY, S.text()); linkChanged(); } catch { /* privates Fenster */ } }
onSave(write); addEventListener("pagehide", () => { void write(); });
const slow = hold(() => { renderTree(); }, 60);
let hadWalls = false; S.on((why) => {
  if (S.h.walls.length > 0 && !hadWalls && !S.dragging && S.view !== "2d") setTimeout(() => { if (!v3.walk) v3.fit("iso"); }, 60); hadWalls = S.h.walls.length > 0;
  if (why === "ziehen") { plan.set(S.h, planState()); if (S.dragging) { const w = [...S.sel].some((id) => S.h.walls.some((x) => x.id === id) || S.h.openings.some((x) => x.wall === id || x.id === id)); soon3(w ? 80 : 40, w); } if (!$("gb-bubble").hidden && S.dragging) $("gb-bubble").hidden = true; return; }
  crowd.sync(S.h); plan.set(S.h, planState()); if (flowRun && why === "haus") flow3(); draw3(); renderFloors(); buttons(); if (why === "haus") { if (!S.blank) { saver(); reminder.changed(); } liveChanged(); check(); slow(); renderBubble(); title(); } else { slow(); renderBubble(); steps(); status(); }
});

function title(): void { $("doc-title").textContent = S.h.meta.name || "Unbenannt"; }
function status(): void { const lv = level(S.h, S.active), a = lv.rooms.reduce((s, r) => s + r.area, 0), n = S.h.items.filter((i) => i.storey === S.active).length; $("gb-status").textContent = `${lv.storey.name}: ${lv.rooms.length} ${lv.rooms.length === 1 ? "Raum" : "Räume"}, ${m2(a)} m² · ${n} Teile`; }
function buttons(): void {
  ($("gb-undo") as HTMLButtonElement).disabled = !S.canUndo; ($("gb-redo") as HTMLButtonElement).disabled = !S.canRedo; for (const k of ["2d", "both", "3d"] as ViewKind[]) $(`gb-v-${k}`).setAttribute("aria-pressed", String(S.view === k)); for (const k of ["floor", "items", "dims", "lines", "below", "roof"] as const) $(`gb-o-${k}`).setAttribute("aria-pressed", String(S.opts[k])); ($("gb-furnish") as HTMLButtonElement).title = S.room ? "Markierten Raum automatisch einrichten" : "Alle Räume mit Nutzung automatisch einrichten"; views();
}

/* ---------- Werkzeug und Hilfe ---------- */
let help = "room", helpOpen = true; const TOOL_BTN: Partial<Record<Tool["t"], string>> = { wall: "gb-wall", room: "gb-room", dim: "gb-dim", text: "gb-text", spot: "gb-land", flow: "gb-flow", paint: "gb-paint", select: "gb-select" };
function changedTool(t: Tool): void { const id = t.t === "opening" ? (t.def.kind === "fenster" ? "gb-window" : "gb-door") : t.t === "zone" ? { flaeche: "gb-area", koerper: "gb-body", pool: "gb-pool", beet: "gb-bed", zaun: "gb-fence", hecke: "gb-hedge", gelaender: "gb-rail", grundstueck: "gb-plot" }[t.type] : TOOL_BTN[t.t]; for (const b of document.querySelectorAll<HTMLButtonElement>('[data-ribbon-panel="start"] .rb, [data-ribbon-panel="fit"] .rb, [data-ribbon-panel="out"] .rb')) b.setAttribute("aria-pressed", String(b.id === id)); $("gb-3d").style.cursor = $("gb-2d").style.cursor = t.t === "select" ? "" : "crosshair"; plan.canvas.style.cursor = t.t === "select" ? "default" : "crosshair"; if (t.t !== "opening") closeWin("gb-open-win"); if (t.t !== "wall" && t.t !== "room") closeWin("gb-wall-win"); if (t.t !== "paint" && winOpen("gb-mat-win") && t.t !== "select") closeWin("gb-mat-win"); renderBubble(true); steps(); }
function panel(): void { const p = $("gb-panel"), extra = STEPS.some((s) => s.id === help) ? null : helpStep(help); p.replaceChildren(guidePanel({ id: "gb-guide", steps: extra ? [extra, ...STEPS] : STEPS, current: help, open: helpOpen, onToggle: () => { helpOpen = !helpOpen; panel(); } })); if (extra) p.scrollTop = 0; }
document.querySelector(".bkb-bar")!.addEventListener("click", (e) => { const b = (e.target as Element).closest<HTMLButtonElement>("button.rb"); if (!b) return; const h = BUTTON_HELP[b.id]; if (h && h !== help) { help = h; panel(); requestAnimationFrame(() => $("gb-panel").querySelector(".pl-guide-step.now")?.scrollIntoView({ block: "nearest" })); } if (!document.querySelector("dialog[open]")) setTimeout(() => { if (document.activeElement === b) host.focus({ preventScroll: true }); }, 0); });

/* ---------- Ansicht: Grundriss, beides, 3D ---------- */
/** Haus wurde in 3D noch nie gezeigt: beim ersten Mal ganz ins Bild holen */ let unseen = true;
function setView(v: ViewKind): void { if (isM() && v === "both" && innerWidth < 760) v = "3d"; S.view = v; host.dataset.view = v; const on = v !== "2d"; if (!on && v3.walk) leaveWalk(); v3.show(on); plan.resize(); if (on) { v3.resize(); draw3(); if (unseen && S.h.walls.length && !v3.walk) v3.fit("iso", false); unseen = false; } buttons(); renderBubble(true); }
let vKey = ""; function views(): void {
  const box = $("gb-views"), k = `${S.view}|${S.mode}|${S.month}|${S.hour}|${!!v3.walk}|${isM()}`; if (k === vKey) return; vKey = k; if (box.contains(document.activeElement) && document.activeElement?.tagName === "INPUT") return;
  const seg = el("div", { class: "gb-seg" }, ...(([["2d", "Grundriss"], ...(isM() && innerWidth < 760 ? [] : [["both", "Beides"]]), ["3d", "3D"]] as [ViewKind, string][]).map(([v, t]) => button(t, () => setView(v), { on: S.view === v })))); const kids: Node[] = [seg];
  if (S.view !== "2d") { kids.push(el("div", { class: "gb-seg gb-modes" }, ...(([["haus", "Haus"], ["offen", "Offen"], ["schnitt", "Schnitt"]] as [ShowMode, string][]).map(([m, t]) => button(t, () => { S.mode = m; v3.wide = m === "haus"; S.tell("ansicht"); if (m === "haus" && !v3.walk) { draw3(); v3.showRoof(); } }, { on: S.mode === m, title: { haus: "Ganzes Haus mit Dach", offen: "Bis zum gewählten Geschoss, von oben offen", schnitt: "Haus aufgeschnitten" }[m] })))), el("div", { class: "gb-seg gb-cam" }, button("", () => openSun(), { icon: "gb-compass", title: "Sonne: Monat und Uhrzeit" }), button("", () => $("gb-walk").click(), { icon: "gb-walk", title: v3.walk ? "Rundgang beenden" : "Herumlaufen", on: !!v3.walk }), button("", fit, { icon: "fit", title: "Alles anzeigen" }))); } else kids.push(el("div", { class: "gb-seg gb-cam" }, button("", fit, { icon: "fit", title: "Alles anzeigen" }))); box.replaceChildren(...kids);
}
function openSun(): void { const MON = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"], r = (label: string, min: number, max: number, st: number, v: number, text: (n: number) => string, set: (n: number) => void) => { const i = el("input", { type: "range", min: String(min), max: String(max), step: String(st), value: String(v), "aria-label": label }), o = el("b", { text: text(v) }); i.addEventListener("input", () => { o.textContent = text(+i.value); set(+i.value); soon3(30); }); return el("label", { class: "gb-range" }, el("span", { text: label }), i, o); }; openWin("gb-sun-win", "Sonne und Schatten", [r("Monat", 1, 12, 1, S.month, (n) => MON[n - 1], (n) => { S.month = n; }), r("Uhrzeit", 0, 23.5, 0.5, S.hour, (n) => `${Math.floor(n)}:${n % 1 ? "30" : "00"} Uhr`, (n) => { S.hour = n; }), el("div", { class: "gb-row" }, ...([["Morgen", 8], ["Mittag", 13], ["Abend", 19], ["Nacht", 23]] as const).map(([t, hr]) => button(t, () => { S.hour = hr; openSun(); draw3(); }))), el("p", { class: "help", text: "Die Uhrzeit ist Sonnenzeit am eingestellten Standort. Die Himmelsrichtung stellst du unter „Lage und Norden“ ein." })], { cls: "gb-win-small", keep: [] }); }
function fit(): void { plan.fit(S.h, S.active, S.mode === "haus" && S.view === "2d"); if (S.view !== "2d" && !v3.walk) v3.fit("iso"); place(); }
{ // Trennlinie
  const b = $("gb-splitbar"); b.addEventListener("pointerdown", (e) => { b.setPointerCapture(e.pointerId); e.preventDefault(); }); b.addEventListener("pointermove", (e) => { if (!b.hasPointerCapture(e.pointerId)) return; const r = host.getBoundingClientRect(); host.style.setProperty("--gb-cut", `${Math.max(20, Math.min(80, ((e.clientX - r.left) / r.width) * 100))}%`); }); b.addEventListener("dblclick", () => host.style.removeProperty("--gb-cut"));
}
function focus(c: Clash): void { if (S.active !== c.storey) S.active = c.storey; const room = c.ids.length === 1 && level(S.h, c.storey).rooms.find((r) => r.key === c.ids[0]); S.select(room ? [] : c.ids, room ? room.key : null); const p = plan.vp.toScreen(c.at); if (p.x < 60 || p.y < 60 || p.x > plan.vp.width - 60 || p.y > plan.vp.height - 60) { plan.vp.panBy(plan.vp.width / 2 - p.x, plan.vp.height / 2 - p.y); plan.need(); } }


/* ---------- Herumlaufen ---------- */
/** Blickrichtung mit der längsten freien Sicht, damit man nicht vor einer Wand startet */
function freeView(storey: string, p?: { x: number; y: number }): number {
  const lv = level(S.h, storey), r = p ? null : walkRoom(storey), c = p ?? r?.center; if (!c) return 0; let best = -1, yaw = 0;
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, dx = Math.sin(a), dy = Math.cos(a); let far = 20000; for (const f of lv.faces) { const ex = f.p1.x - f.p0.x, ey = f.p1.y - f.p0.y, q = dx * ey - dy * ex; if (Math.abs(q) < 1e-9) continue; const t = ((f.p0.x - c.x) * ey - (f.p0.y - c.y) * ex) / q, u = ((f.p0.x - c.x) * dy - (f.p0.y - c.y) * dx) / q; if (t > 0 && u >= 0 && u <= 1) far = Math.min(far, t); } if (far > best) { best = far; yaw = a; } }
  return yaw;
}
const walkRoom = (storey: string) => { const R = level(S.h, storey).rooms; return R.find((r) => r.info?.use === "wohnen") ?? R.find((r) => r.info?.use === "flur") ?? R[0]; };
function startWalk(p?: { x: number; y: number }, storey = S.active, yaw = freeView(storey, p)): void { if (!S.h.walls.length) { toast("Zeichne zuerst einen Raum."); return; } if (S.view === "2d") setView(isM() ? "3d" : "both"); S.select(); const q = p ?? walkRoom(storey)?.center ?? { x: 0, y: 0 }; v3.enterWalk(q, storey, yaw); draw3(); app.classList.add("gb-walking"); $("gb-walk").setAttribute("aria-pressed", "true"); env.hint(isM() ? "Links laufen, rechts umschauen. Oben beenden." : "Pfeiltasten oder W A S D laufen, Ziehen dreht den Blick, Umschalt rennt. Esc beendet."); $("gb-joy").hidden = !isM(); renderBubble(true); steps(); views(); (document.activeElement as HTMLElement | null)?.blur(); }
function walkAs(id: string): void { const w = crowd.walkers.get(id); if (w) startWalk(w, w.storey, ((w.rot - 180) * -Math.PI) / 180); }
function leaveWalk(): void { if (!v3.walk) return; v3.leaveWalk(); app.classList.remove("gb-walking"); $("gb-walk").setAttribute("aria-pressed", "false"); $("gb-joy").hidden = true; draw3(); v3.fit("iso"); tools.hintFor(); steps(); views(); }
{ const J = el("div", { class: "gb-joy", id: "gb-joy", "aria-hidden": "true" }, el("i")), dot = J.firstElementChild as HTMLElement; J.hidden = true; host.append(J); let id = -1; const mv = (e: PointerEvent) => { if (e.pointerId !== id || !v3.walk) return; const r = J.getBoundingClientRect(), x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2), l = Math.max(1, Math.hypot(x, y)); v3.walk.joy = { x: x / l, y: y / l }; dot.style.transform = `translate(${(x / l) * 34}px, ${(y / l) * 34}px)`; v3.need(); }, up = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; if (v3.walk) v3.walk.joy = { x: 0, y: 0 }; dot.style.transform = ""; }; J.addEventListener("pointerdown", (e) => { id = e.pointerId; J.setPointerCapture(id); mv(e); e.stopPropagation(); }); J.addEventListener("pointermove", mv); J.addEventListener("pointerup", up); J.addEventListener("pointercancel", up); }
const WALK = new Set(["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift"]); window.addEventListener("keydown", (e) => { const k = e.key.toLowerCase(); if (!v3.walk || !WALK.has(k) || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName ?? "")) return; e.preventDefault(); v3.walk.keys.add(k); v3.need(); }); window.addEventListener("keyup", (e) => { v3.walk?.keys.delete(e.key.toLowerCase()); }); window.addEventListener("blur", () => v3.walk?.keys.clear());

/* ---------- kleine Eingaben ---------- */
function ask(title: string, label: string, value: string, ok: (v: string) => void, o: { hint?: string; cancel?: () => void; mode?: string } = {}): void { const i = el("input", { type: "text", value, "aria-label": label, autocomplete: "off", ...(o.mode ? { inputmode: o.mode } : {}) }); let done = false; const go = () => { done = true; closeWin("gb-ask-win"); ok(i.value.trim()); host.focus({ preventScroll: true }); }; i.addEventListener("keydown", (e) => { if (e.key !== "Escape") e.stopPropagation(); if (e.key === "Enter") go(); }); openWin("gb-ask-win", title, [el("label", { class: "gb-textf" }, el("span", { text: label }), i), o.hint ? el("p", { class: "help", text: o.hint }) : el("i"), el("div", { class: "gb-row" }, button("Übernehmen", go, { cls: "primary", id: "gb-ask-ok" }))], { cls: "gb-win-small", close: () => { if (!done) o.cancel?.(); } }); i.focus(); i.select(); }
function askText(p: { x: number; y: number }, was = "", id = ""): void { ask(id ? "Text ändern" : "Text in den Plan", "Text", was, (v) => { if (!v) return; if (id) S.edit((h) => { h.labels.find((l) => l.id === id)!.text = v; }); else { const n = newId("t"); S.edit((h) => h.labels.push({ id: n, storey: S.active, at: { x: Math.round(p.x), y: Math.round(p.y) }, text: v })); S.select([n]); } }); }
function askLength(mm: number, done: (v: number | null) => void): void { ask("Wie lang ist diese Strecke wirklich?", "Länge in Metern", (mm / 1000).toLocaleString("de-DE", { maximumFractionDigits: 2, useGrouping: false }), (v) => { const n = toMm(v, "m"); if (!(n > 10)) { toast("Bitte eine Länge in Metern eintragen, zum Beispiel 4,25.", true); done(null); } else done(n); }, { hint: "Am genauesten ist eine lange Strecke, zum Beispiel eine Außenwand.", cancel: () => done(null), mode: "decimal" }); }

/* ---------- Smart-Menü zum Schreiben ---------- */
const allButtons = (): Button[] => [...document.querySelectorAll<HTMLButtonElement>(".bkb-bar [data-ribbon-panel] button.rb")].filter((b) => !b.hidden).map((b) => { const d = describe(b); return { id: b.id, label: d.label, hint: d.hint, icon: b.dataset.icon ?? "gb-smart" }; });
function openSmart(text = ""): void {
  const q = el("input", { type: "text", id: "gb-smart-q", value: text, placeholder: "Was möchtest du? Zum Beispiel: Zimmer 4 x 5", "aria-label": "Smart-Menü", autocomplete: "off", spellcheck: "false" }), list = el("div", { class: "gb-smart-list", role: "listbox" }); let idx = 0, L: { title: string; text: string; icon: string; run: () => void }[] = [];
  const room = S.roomNow(), sugg = (): typeof L => { if (q.value.trim()) return understand(q.value, allButtons()).map((s) => ({ title: s.title, text: s.text, icon: s.icon, run: () => run(s.cmd) })); const N = nextSteps(S.h, (id) => $(id).click()).map((n) => ({ title: n.label, text: "Vorschlag für den nächsten Schritt", icon: n.icon, run: n.run })); return [...(room?.info?.use ? [{ title: `${room.name} einrichten`, text: "Möbel automatisch aufstellen", icon: "gb-bed", run: () => furnishRoom(room) }] : []), ...N, ...["Zimmer 4 x 5", "Haus 11 x 9 mit 2 Geschossen und Satteldach", "Fassade Klinker rot", "Alle Räume einrichten"].map((t) => ({ title: t, text: "Beispiel, zum Ausprobieren antippen", icon: "gb-smart", run: () => { openSmart(t); } }))].slice(0, 8); };
  const paint = () => { L = sugg(); idx = Math.min(idx, Math.max(0, L.length - 1)); list.replaceChildren(...L.map((s, i) => { const b = el("button", { type: "button", role: "option", class: i === idx ? "on" : "", "aria-selected": String(i === idx) }, icon(s.icon, 22), el("span", {}, el("b", { text: s.title }), el("small", { text: s.text }))); b.addEventListener("click", () => { if (!s.text.startsWith("Beispiel")) closeWin("gb-smart-win"); s.run(); }); return b; }), ...(L.length ? [] : [el("p", { class: "help", text: "Das kenne ich noch nicht. Versuch es kürzer, zum Beispiel „Bad 2,5 x 3“, „Sofa“ oder „Walmdach“." })])); };
  q.addEventListener("input", () => { idx = 0; paint(); }); q.addEventListener("keydown", (e) => { if (e.key !== "Escape") e.stopPropagation(); if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); idx = (idx + (e.key === "ArrowDown" ? 1 : L.length - 1)) % Math.max(1, L.length); paint(); } if (e.key === "Enter") { e.preventDefault(); (list.children[idx] as HTMLElement | undefined)?.click(); } }); openWin("gb-smart-win", "Smart-Menü", [el("div", { class: "gb-smart" }, q, list)], { cls: "gb-win-smart" }); paint(); q.focus(); if (text) q.setSelectionRange(text.length, text.length);
}
function run(c: Cmd): void {
  if (c.do === "raum") tools.set({ t: "room", type: outerWall(), a: null, size: { w: c.w, d: c.d }, use: c.use });
  else if (c.do === "haus") { if (c.w < 3000 || c.d < 3000 || c.w > 80000 || c.d > 80000) { toast("Ein Haus braucht mindestens 3 × 3 m.", true); return; } S.load(shellHouse(setWizard({ w: c.w, d: c.d, storeys: c.storeys, cellar: c.cellar, ...(c.roof ? { roof: c.roof, pitch: ROOF[c.roof].pitch } : {}) })), {}, true); newHouse(); toast("Rohbau steht. Rückgängig mit Strg+Z."); }
  else if (c.do === "oeffnung") tools.set({ t: "opening", def: { ...c.def, ...(c.w ? { w: c.w } : {}), ...(c.h ? { h: c.h } : {}) } });
  else if (c.do === "dach") { const top = S.h.storeys[S.h.storeys.length - 1].id, r = fitRoof(S.h, top, c.kind, c.pitch ? { pitch: Math.min(75, c.pitch) } : {}); if (!r) { toast("Für ein Dach braucht das oberste Geschoss geschlossene Außenwände.", true); return; } S.edit((h) => { h.roofs = [...h.roofs.filter((x) => x.storey !== top), r]; }); openRoof(r.id); }
  else if (c.do === "einrichten") { if (c.all) { furnishAll(); return; } const R = level(S.h, S.active).rooms, r = (c.use && R.find((x) => x.info?.use === c.use)) || S.roomNow() || R.find((x) => x.info?.use) || R[0]; if (!r) { toast("Zeichne zuerst einen geschlossenen Raum.", true); return; } S.select([], r.key); if (c.use && r.info?.use !== c.use) S.edit((h) => setRoom(h, S.active, r, { use: c.use, name: undefined })); furnishRoom(S.roomNow() ?? r, c.use ?? r.info?.use); }
  else if (c.do === "nutzung") { const r = S.roomNow(); if (!r) { toast("Klicke zuerst in den Raum, dann noch einmal."); return; } S.edit((h) => setRoom(h, S.active, r, { use: c.use, name: undefined })); toast(`Der Raum heißt jetzt „${ROOM_USE[c.use]}“.`); }
  else if (c.do === "gegenstand") tools.startItem(c.def); else if (c.do === "farbe") { openMaterials(c.where); tools.set({ t: "paint", mat: c.mat, whole: true }); } else if (c.do === "knopf") $(c.id).click(); else if (c.do === "geschoss") { if (c.what === "neu") storeyAdd(true); else if (c.what === "keller") storeyAdd(false); } else if (c.do === "norden") S.edit((h) => { h.north = ((c.deg % 360) + 360) % 360; });
}
/** Außenwandart, mit der das Haus angefangen wurde */
const outerWall = () => S.h.walls.find((w) => WALL_TYPES[w.type]?.group === "Außenwand")?.type ?? wallType;

/* ---------- Datei ---------- */
function save(): void { download(fileName(S.h, "gebaeude.json"), new Blob([S.text()], { type: "application/json" })); reminder.saved(); toast("Gespeichert. Die Datei liegt in deinem Download-Ordner."); }
function newHouse(): void { tools.set({ t: "select" }); if (S.h.storeys.length > 6 && S.mode === "offen") { S.mode = "haus"; S.tell("ansicht"); } v3.wide = S.mode === "haus"; draw3(); requestAnimationFrame(() => { plan.fit(S.h, S.active); if (S.view !== "2d") v3.fit("iso", false); else unseen = true; }); }
document.addEventListener("gb-new-house", newHouse);
function openText(t: string, name = ""): boolean { if (proposeHouse(name || "Gebäude", t)) return true; let f; try { f = S.read(t); } catch (e) { toast(e instanceof Error ? e.message : "Die Datei lässt sich nicht lesen.", true); return false; } closeWin(); S.load(f.house, f.assets, S.h.walls.length > 0); newHouse(); toast(`${name ? `„${name}“` : "Gebäude"} geöffnet.`); return true; }
const file = $("gb-file") as HTMLInputElement; file.addEventListener("change", async () => { const f = file.files?.[0]; file.value = ""; if (f) await openAny(f); });
const image = $("gb-image") as HTMLInputElement; image.accept = isM() ? "" : `${ACCEPT_PLAN},.ifc,.dxf,.dwg`; if (isM()) file.accept = ""; image.addEventListener("change", async () => { const f = image.files?.[0]; image.value = ""; if (f) await openAny(f); });
/** Alles, was man öffnen oder hineinziehen kann: eigenes Gebäude, Plan aus einem anderen Programm, 3D-Teil, Bild oder PDF */
async function openAny(f: File): Promise<void> {
  if (/\.json$/i.test(f.name)) { openText(await f.text(), f.name); return; } if (/\.(step|stp|stl)$/i.test(f.name)) { openParts(f); return; }
  if (!/\.(ifc|dxf|dwg|ifczip|ifcxml)$/i.test(f.name)) { await underlay(f); return; }
  if (liveSession()) { toast("Im gemeinsamen Raum bleibt das Haus stehen. Verlasse zuerst den Raum."); return; } const { openForeign } = await import("./importWin"); await openForeign(f);
}
async function underlay(f: File): Promise<void> { try { const i = await loadPlanFile(f), a = newId("a"), id = newId("u"), k = 12000 / i.widthPx; S.assets[a] = i.dataUrl; S.loadImages(); S.edit((h) => { h.underlays = h.underlays.filter((u) => u.storey !== S.active); h.underlays.push({ id, storey: S.active, asset: a, x: -6000, y: (i.heightPx * k) / 2, k, w: i.widthPx, h: i.heightPx, op: 0.55 }); }); if (S.view === "3d") setView("2d"); plan.fit(S.h, S.active); tools.set({ t: "calib", id, a: null }); } catch (e) { toast(e instanceof Error ? e.message : "Das Bild lässt sich nicht laden.", true); } }
host.addEventListener("dragover", (e) => { if (e.dataTransfer?.types.includes("Files")) e.preventDefault(); }); host.addEventListener("drop", async (e) => { const f = e.dataTransfer?.files[0]; if (!f) return; e.preventDefault(); await openAny(f); });

/* ---------- Knöpfe ---------- */
const need = (): boolean => { if (S.readOnly) { S.locked(); return false; } leaveWalk(); return true; };
const zone = (type: ZoneType, mat = ZONE[type].mat, h = ZONE[type].h, name?: string) => () => { if (need()) { closeWin(); tools.set({ t: "zone", type, mat, h, ...(name ? { name } : {}), pts: [] }); } };
const ACT: Record<string, () => void> = {
  "gb-undo": () => S.undo(), "gb-redo": () => S.redo(), "gb-new": () => { if (liveSession()) { toast("Im gemeinsamen Raum bleibt das Haus stehen. Verlasse zuerst den Raum."); return; } openStart(); }, "gb-open": () => file.click(), "gb-save": save, "gb-select": () => { closeWin(); tools.set({ t: "select" }); },
  "gb-wall": () => { if (!need()) return; tools.set({ t: "wall", type: wallType, from: null, first: null }); openWalls(); }, "gb-room": () => { if (!need()) return; closeWin(); tools.set({ t: "room", type: outerWall(), a: null }); openShape(); }, "gb-door": () => { if (need()) openOpenings("tuer"); }, "gb-window": () => { if (need()) openOpenings("fenster"); }, "gb-stairs": () => { if (need()) openStairs(); }, "gb-roof": () => { if (!need()) return; tools.set({ t: "select" }); if (S.mode !== "haus") { S.mode = "haus"; S.tell("ansicht"); } openRoof(); }, "gb-trace": () => { if (need()) image.click(); }, "gb-smart": () => { if (need()) openSmart(); }, "gb-dim": () => { if (need()) tools.set({ t: "dim", a: null }); }, "gb-text": () => { if (need()) tools.set({ t: "text" }); }, "gb-toplan": () => openPlanLink(),
  "gb-cat": () => { if (need()) { tools.set({ t: "select" }); S.select(); openCatalog("wohnen"); } }, "gb-tech": () => { if (need()) { tools.set({ t: "select" }); S.select(); openCatalog("klima", true); } }, "gb-people": () => { if (need()) { tools.set({ t: "select" }); S.select(); openCatalog("personen"); } }, "gb-furnish": () => { if (!need()) return; const r = S.roomNow(); if (r) furnishRoom(r); else furnishAll(); }, "gb-paint": () => { if (need()) { tools.set({ t: "select" }); S.select(); openMaterials(); } }, "gb-body": zone("koerper"), "gb-own": () => { if (need()) openParts(); }, "gb-area": () => { if (!need()) return; zone("flaeche")(); openMaterials("garten", { name: "Fläche", now: ZONE.flaeche.mat, set: (m) => { if (tools.tool.t === "zone") tools.tool.mat = m; } }); }, "gb-pool": zone("pool"), "gb-bed": zone("beet"), "gb-hedge": zone("hecke"), "gb-fence": zone("zaun"), "gb-rail": zone("gelaender"), "gb-garden": () => { if (need()) openCatalog("garten"); }, "gb-site": () => { if (need()) openSite(); },
  "gb-plot": zone("grundstueck"), "gb-land": () => { if (need()) openLand(); },
  "gb-check": () => { if (need()) void checkWin(); }, "gb-mach": () => { if (need()) { tools.set({ t: "select" }); S.select(); openCatalog("gewerbe"); } }, "gb-flow": () => { if (need()) void flowWin(); }, "gb-warn": openClash, "gb-quant": openQuant, "gb-load": () => openLoad(S.room ?? undefined), "gb-pdf": () => openPdf(plan, v3), "gb-ifc": openIfc, "gb-shot": () => { if (!S.h.walls.length && !S.h.items.length) { toast("Zeichne zuerst etwas, dann kannst du es fotografieren."); return; } const flat = S.view === "2d"; if (flat) setView("3d"); draw3(); void import("./photoWin").then((m) => m.openPhoto(v3, fileName(S.h, "jpg"), flat ? "aussen" : "jetzt", draw3), () => toast("Das Foto lässt sich gerade nicht laden. Prüfe die Internetverbindung.", true)); },
  "gb-v-2d": () => setView("2d"), "gb-v-both": () => setView("both"), "gb-v-3d": () => setView("3d"), "gb-fit": fit, "gb-walk": () => { if (v3.walk) leaveWalk(); else startWalk(); }, "gb-browser-toggle": () => { const on = app.classList.toggle("browser-hidden"); $("gb-browser-toggle").setAttribute("aria-pressed", String(!on)); },
}; const CALM = new Set(["gb-land", "gb-site", "gb-check", "gb-quant", "gb-pdf", "gb-ifc", "gb-shot", "gb-flow", "gb-people"]); for (const [id, f] of Object.entries(ACT)) $(id).addEventListener("click", (e) => { if (CALM.has(id) && S.sel.size) S.select([]); (f as (e: Event) => void)(e); }); for (const k of ["floor", "items", "dims", "lines", "below", "roof"] as const) $(`gb-o-${k}`).addEventListener("click", () => { S.opts[k] = !S.opts[k]; S.tell("ansicht"); }); setupPanelToggle($("gb-panel-toggle") as HTMLButtonElement);
const KEYS: Record<string, string> = { w: "gb-wall", r: "gb-room", t: "gb-door", f: "gb-window", k: "gb-cat", b: "gb-paint", m: "gb-dim", " ": "gb-smart", "1": "gb-v-2d", "2": "gb-v-both", "3": "gb-v-3d", "0": "gb-fit" };
let clip: string | null = null; tools.onKey = (k, e) => { const mod = e.ctrlKey || e.metaKey; if (k === "escape") { if (v3.walk && !v3.paused) leaveWalk(); else closeWin(); return true; } if (mod) { if (k === "z") { if (e.shiftKey) S.redo(); else S.undo(); return true; } if (k === "y") { S.redo(); return true; } if (k === "s") { save(); return true; } if (k === "o") { file.click(); return true; } if (k === "a") { S.select(S.h.items.filter((i) => i.storey === S.active).map((i) => i.id)); return true; } if (k === "c" && S.items().length) { clip = JSON.stringify(S.items()); toast("Kopiert. Mit Strg+V einfügen, auch in ein anderes Geschoss."); return true; } if (k === "v" && clip) { const I = (JSON.parse(clip) as Item[]).map((i) => { const n = { ...i, id: newId("m"), storey: S.active, x: i.x + (i.storey === S.active ? 300 : 0), y: i.y - (i.storey === S.active ? 300 : 0) }; delete n.planId; return n; }); S.edit((h) => h.items.push(...I)); S.select(I.map((i) => i.id)); return true; } return false; }
  if (k === "r" && S.items().length) { S.edit((h) => { for (const i of h.items) if (S.sel.has(i.id)) i.rot = (i.rot + (e.shiftKey ? 15 : 90)) % 360; }, ""); renderBubble(true); return true; } if (k === "pageup" || k === "pagedown") { const i = S.h.storeys.findIndex((s) => s.id === S.active) + (k === "pageup" ? 1 : -1); if (S.h.storeys[i]) S.storey(S.h.storeys[i].id); return true; } const id = KEYS[k]; if (id && !e.altKey) { $(id).click(); return true; } return false; };

/* ---------- Teilen und gemeinsam ---------- */
const start = (async () => { let ok = false; try { const t = await idbGet(KEY); if (t) { const f = S.read(t); S.load(f.house, f.assets); ok = hasWork(f.house); } } catch { /* defekter Stand: neu anfangen */ } return ok; })();
setupShare({ what: "das Gebäude", button: $("gb-share"), fileInput: file, getFile: () => ({ name: fileName(S.h, "gebaeude.json"), text: S.text() }), save, toast, ready: start });
setupHouseLive({ fit: newHouse, people: (p) => { setPeople(p); renderTree(); } }); setupPlanLink({ ready: start, plan });
setupCommandSearch($("cmd-search") as HTMLInputElement, $("cmd-results") as HTMLUListElement, () => start);
new MutationObserver(() => { v3.retint(); plan.need(); }).observe(app, { attributes: true, attributeFilter: ["class"] });
new ResizeObserver(() => { views(); place(); }).observe(host);

/* ---------- Start ---------- */
panel(); if (isM()) { S.opts.dims = innerWidth >= 760; } setView(isM() && innerWidth < 760 ? "2d" : "both"); tools.set({ t: "select" }); title();
void start.then((ok) => { S.tell("haus"); newHouse(); if (!ok && !/[#&](k|teilen|live)=/.test(location.hash)) openStart(true); });
countVisit("gebaeude");
// Testzugang (nur auf diesem Gerät)
(window as unknown as { __gb: unknown }).__gb = { S, plan, v3, crowd, tools, run, openSmart, understand, fit, get found() { return found; }, get ready() { return start; }, openText, get live() { return liveSession(); } };
