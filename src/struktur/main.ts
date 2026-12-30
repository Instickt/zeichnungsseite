import "../pruefen";
import "../dragPopups";
import "../ribbonFit";
/**
 * Bereich 5 „Mindmap & Struktur“ – Einstieg.
 * Ein Baum aus Themen, vier Ansichten (Mindmap, Strukturplan, Roadmap, Fischgräte).
 * Alle Daten bleiben im Browser (Autospeicher im lokalen Speicher, Dateien nur auf Wunsch).
 */
import { setupPanelToggle } from "../layout";
import { setupShare } from "../share";
import { setupLive } from "../live/ui";
import { liveOn } from "../live/config";
import { buildDoc, flattenDoc } from "./liveDoc";
import type { LiveSession } from "../live/session";
import { MAX_GUESTS, guestMay, guestRestore, tagNew } from "./guest";
import { GuestShares, sweepShares } from "./guestShare";
import "../style.css";
import "../bkb.css";
import "./struktur.css";
import { jsPDF, loadPdf } from "../pdf";
import { applyIcons } from "../icons";
import { setupCommandSearch, setupRibbon } from "../ribbon";
import { guidePanel } from "../guide";
import { areaClips } from "../videos/videos";
import {
  AREA_LINKS, clearFresh, mergeDocs, AUTOSAVE_KEY, BRANCH_COLORS, MARK_LABEL, STATUS_LABEL, TEMPLATES, VIEWS, addChild, addSibling, count, emptyDoc, fileName, find, fmtDate,
  fromTemplate, move, numbering, parentOf, parse, parseOutline, pathTo, progress, remove, serialize, shift, tasks, tasksCsv, toOutline, walk,
  type Mark, type Shape, type Status, type StrukturDoc, type TemplateId, type Topic, type ViewKind,
} from "./model";
import { layout, type Layout, type TextWidth } from "./layout";
import { DARK, LIGHT, contentSvg, defs, nodeSvg, setPeople, standaloneSvg } from "./render";
import { assign, byName, openPerson } from "./person";
import { openBoard } from "../team/fenster";
import { onTeam, teamNow, type Mensch } from "../team/daten";
import { reachable, syncing } from "../account";
import { STEPS_SM } from "./help";
import { setupSaveReminder } from "../saveReminder";
import "../mobile/shell";
import { countVisit } from "../live/visits";
import { setupMapSync, type MapSync } from "./accountSync";
import { onSave } from "../fresh";
const reminder = setupSaveReminder(() => save(), "„Öffnen“");

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
type Attrs = Record<string, string>;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === "text") el.textContent = v; else el.setAttribute(k, v); }
  el.append(...children);
  return el;
}

/* ---------- Zustand ---------- */
let doc: StrukturDoc = emptyDoc();
let selected: string | null = null;
let focusId: string | null = null;
let L: Layout | null = null;
const undoStack: string[] = [], redoStack: string[] = [];
const session = { viewSwitched: false, exported: false, moved: false };
let guideOpen = true;

const host = $("sm-host"), svg = $("sm-svg") as unknown as SVGSVGElement, vp = $("sm-vp") as unknown as SVGGElement;
const vpState = { x: 0, y: 0, k: 1 };

/* ---------- Textbreite messen ---------- */
const ctx = document.createElement("canvas").getContext("2d")!;
const widthCache = new Map<string, number>();
const measure: TextWidth = (s, font) => {
  const key = `${font}|${s}`;
  let w = widthCache.get(key);
  if (w === undefined) { ctx.font = font; w = ctx.measureText(s).width; widthCache.set(key, w); if (widthCache.size > 5000) widthCache.clear(); }
  return w;
};

/* ---------- Meldungen ---------- */
let toastTimer = 0;
/** Das Team aus „Mein Betrieb“, sobald es geladen ist */
let teamList: Mensch[] = [];
function toast(msg: string, error = false): void {
  const t = $("toast");
  t.textContent = msg; t.classList.toggle("error", error); t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (t.hidden = true), error ? 6000 : 3200);
}

/* ---------- Ändern, Rückgängig, Autospeicher ---------- */
function snapshot(): string { return JSON.stringify(doc); }
/** Live-Raum: nur ansehen (Ansehen-Link, Spielregel oder gelbe Vorschau offen) */
let readOnly = false;
function locked(): boolean {
  if (!readOnly) return false;
  toast(document.body.classList.contains("share-previewing") ? "Erst die gelbe Vorschau übernehmen oder verwerfen." : "Du siehst in diesem Raum nur zu – ändern geht nicht.", true);
  return true;
}
/* ---------- Als Gast in einem freigegebenen Ast: nur eigene Punkte ändern ---------- */
/** Kennung, wenn ich hier Gast bin (sonst null) */
const guestMe = (): string | null => { const s = live.session; return s && doc.root.gr && s.role !== "owner" && !s.operator ? s.me : null; };
const foreign = (t: Topic | null | undefined): boolean => { const me = guestMe(); return !!me && !!t && t.gast?.id !== me; };
const GUEST_NO = "Als Gast änderst du nur deine eigenen Punkte. Mit „+ Unterthema“ hängst du etwas dazu.";
/** Änderung ausführen; als Gast zurücknehmen, wenn sie fremde Punkte trifft */
function guarded(fn: () => void): boolean {
  const me = guestMe();
  if (!me) { fn(); return true; }
  const was = snapshot(), flat = flattenDoc(doc);
  fn();
  tagNew(doc.root, flat, me, live.session!.name());
  if (guestMay(flat, flattenDoc(doc), me)) return true;
  doc = JSON.parse(was) as StrukturDoc;
  toast(GUEST_NO, true);
  return false;
}
function commit(fn: () => void, opts: { animate?: boolean } = {}): void {
  if (locked()) { render(false); return; }
  const before = snapshot();
  if (!guarded(fn)) { panelKey = ""; render(false); return; }
  if (snapshot() === before) { render(opts.animate ?? true); return; }
  undoStack.push(before); if (undoStack.length > 200) undoStack.shift();
  redoStack.length = 0;
  doc.title = doc.root.text;
  helpFor = "";
  autosave();
  reminder.changed();
  render(opts.animate ?? true);
}
function restore(s: string): void {
  if (locked()) return;
  if (!live.session) konto?.back(s);
  const me = guestMe(), old = JSON.parse(s) as StrukturDoc;
  doc = me ? guestRestore(doc, old, me, old.view) : old;
  if (selected && !find(doc.root, selected)) selected = doc.root.id;
  if (focusId && !find(doc.root, focusId)) focusId = null;
  autosave(); render(true);
}
function undo(): void { const s = undoStack.pop(); if (!s) return; redoStack.push(snapshot()); restore(s); toast("Rückgängig"); }
function redo(): void { const s = redoStack.pop(); if (!s) return; undoStack.push(snapshot()); restore(s); toast("Wiederholt"); }
function autosave(): void {
  // im Live-Raum: in den Raum (und dessen Kopie auf diesem Gerät), die eigene Mindmap bleibt unberührt
  if (live.session) { live.session.changed(); return; }
  try { localStorage.setItem(AUTOSAVE_KEY, serialize(doc)); } catch { /* privates Fenster */ }
  konto?.changed();
}
onSave(() => { if (live.session || document.body.classList.contains("share-previewing")) return; stopEdit(true); localStorage.setItem(AUTOSAVE_KEY, serialize(doc)); });
/** Mindmap im Konto von „Mein Betrieb“ */
let konto: MapSync | null = null;

/* ---------- Ansicht (Verschieben/Zoomen) ---------- */
function applyVp(smooth = false): void {
  vp.style.transition = smooth ? "transform 0.55s cubic-bezier(.2,.8,.2,1)" : "none";
  vp.style.transform = `translate(${vpState.x}px, ${vpState.y}px) scale(${vpState.k})`;
  $("sm-z-val").textContent = `${Math.round(vpState.k * 100)} %`;
  positionFloat();
}
function fit(smooth = true): void {
  if (!L) return;
  const r = host.getBoundingClientRect();
  const pad = 34, bottom = 40;
  const k = Math.max(0.15, Math.min(1.4, Math.min((r.width - pad * 2) / Math.max(L.box.w, 1), (r.height - pad * 2 - bottom) / Math.max(L.box.h, 1))));
  vpState.k = k;
  vpState.x = r.width / 2 - (L.box.x + L.box.w / 2) * k;
  vpState.y = (r.height - bottom) / 2 - (L.box.y + L.box.h / 2) * k;
  applyVp(smooth);
}
function zoomAt(f: number, cx?: number, cy?: number): void {
  const r = host.getBoundingClientRect();
  const px = cx ?? r.width / 2, py = cy ?? r.height / 2;
  const k = Math.max(0.15, Math.min(3, vpState.k * f));
  vpState.x = px - (px - vpState.x) * (k / vpState.k);
  vpState.y = py - (py - vpState.y) * (k / vpState.k);
  vpState.k = k;
  applyVp(false);
}
const toScreen = (x: number, y: number) => ({ x: x * vpState.k + vpState.x, y: y * vpState.k + vpState.y });
/** Markiertes Thema sichtbar halten */
function keepVisible(id: string): void {
  const n = L?.nodes.get(id);
  if (!n) return;
  const r = host.getBoundingClientRect();
  const a = toScreen(n.x - n.w / 2, n.y - n.h / 2), b = toScreen(n.x + n.w / 2, n.y + n.h / 2);
  let dx = 0, dy = 0;
  if (a.x < 30) dx = 30 - a.x; else if (b.x > r.width - 30) dx = r.width - 30 - b.x;
  if (a.y < 30) dy = 30 - a.y; else if (b.y > r.height - 70) dy = r.height - 70 - b.y;
  if (dx || dy) { vpState.x += dx; vpState.y += dy; applyVp(true); }
}

/* ---------- Zeichnen ---------- */
const byId = () => { const m = new Map<string, Topic>(); walk(doc.root, (t) => m.set(t.id, t)); return m; };
const shownRoot = () => (focusId ? find(doc.root, focusId) ?? doc.root : doc.root);

function render(animate = false): void {
  const prev = new Map<string, { x: number; y: number }>();
  if (L && animate) for (const n of L.nodes.values()) prev.set(n.id, { x: n.x, y: n.y });
  const prevView = L?.view;
  const root = shownRoot();
  L = layout(root, doc.view, measure);
  const nums = numbering(root);
  vp.innerHTML = contentSvg(L, byId(), DARK, selected, nums, true);
  if (animate) {
    // Themen gleiten von der alten an die neue Stelle; neue Themen wachsen aus ihrem Elternthema
    const groups = vp.querySelectorAll<SVGGElement>(".sm-node");
    for (const g of groups) {
      const id = g.dataset.id!, n = L.nodes.get(id)!;
      let p = prev.get(id);
      if (!p) { const par = parentOf(doc.root, id); p = par ? prev.get(par.id) ?? L.nodes.get(par.id) : undefined; if (p) g.classList.add("sm-born"); }
      if (!p || (p.x === n.x && p.y === n.y)) continue;
      g.style.transition = "none";
      g.style.transform = `translate(${p.x - n.x}px, ${p.y - n.y}px)`;
    }
    const edges = vp.querySelector<SVGGElement>(".sm-edges")!, deco = vp.querySelector<SVGGElement>(".sm-deco")!;
    edges.classList.add("sm-fadein"); if (prevView !== doc.view) deco.classList.add("sm-fadein");
    void vp.getBoundingClientRect();
    for (const g of groups) { g.style.transition = ""; g.style.transform = ""; }
  }
  if (prevView !== doc.view && prevView) { showViewChip(); fit(true); }
  renderRibbon(); renderOutline(); renderPanel(); renderStatus(); renderFloat();
  $("doc-title").textContent = `${doc.root.text || "Unbenannt"} — ${VIEWS.find((v) => v.id === doc.view)!.label}`;
}
function showViewChip(): void {
  const c = $("sm-viewchip"), v = VIEWS.find((x) => x.id === doc.view)!;
  c.innerHTML = ""; c.append(h("b", { text: v.label }), h("span", { text: v.hint }));
  c.classList.remove("show"); void c.offsetWidth; c.classList.add("show");
}
function renderRibbon(): void {
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-view]")) b.setAttribute("aria-pressed", String(b.dataset.view === doc.view));
  $("sm-focus").setAttribute("aria-pressed", String(!!focusId));
  ($("sm-undo") as HTMLButtonElement).disabled = !undoStack.length;
  ($("sm-redo") as HTMLButtonElement).disabled = !redoStack.length;
  const sel = selected ? find(doc.root, selected) : null;
  ($("sm-delete") as HTMLButtonElement).disabled = !sel || sel === doc.root;
  ($("sm-add-sibling") as HTMLButtonElement).disabled = !sel;
  ($("sm-add-child") as HTMLButtonElement).disabled = !sel;
  ($("sm-task") as HTMLButtonElement).disabled = !sel;
  $("sm-task").setAttribute("aria-pressed", String(!!sel?.status));
  ($("sm-person") as HTMLButtonElement).disabled = !sel; $("sm-person").setAttribute("aria-pressed", String(!!sel?.owner));
  const gb = $("sm-guest") as HTMLButtonElement;
  gb.hidden = !liveOn() || !!guestMe() || (!!live.session && live.session.role !== "owner");
  gb.disabled = !sel || !canShare(sel);
  if (foreign(sel)) for (const id of ["sm-delete", "sm-task", "sm-person"]) ($(id) as HTMLButtonElement).disabled = true;
  if (readOnly) for (const id of ["sm-delete", "sm-add-sibling", "sm-add-child", "sm-task", "sm-person", "sm-paste", "sm-expand", "sm-new", "sm-open", "sm-undo", "sm-redo"]) ($(id) as HTMLButtonElement).disabled = true;
  else for (const id of ["sm-paste", "sm-expand", "sm-new", "sm-open"]) ($(id) as HTMLButtonElement).disabled = false;
  if (guestMe()) for (const id of ["sm-new", "sm-open"]) ($(id) as HTMLButtonElement).disabled = true;
}
function renderStatus(): void {
  const all = tasks(doc.root), done = all.filter((x) => x.t.status === "erledigt").length;
  updateFreshBtn();
  $("sm-status").textContent = `${count(doc.root)} Themen · ${all.length} ${all.length === 1 ? "Aufgabe" : "Aufgaben"}${all.length ? ` (${done} erledigt)` : ""}${focusId ? " · Ast im Fokus" : ""}`;
}

/* ---------- „Neu aus dem Link“ (grün) gesehen ---------- */
const freshBtn = h("button", { type: "button", id: "sm-fresh-seen", class: "sm-fresh-seen", text: "" });
freshBtn.hidden = true;
freshBtn.addEventListener("click", () => commit(() => { clearFresh(doc.root); }, { animate: false }));
document.body.append(freshBtn);
function updateFreshBtn(): void {
  let n = 0;
  walk(doc.root, (t) => { if (t.fresh) n++; });
  freshBtn.hidden = n === 0;
  freshBtn.textContent = `✓ ${n} neue ${n === 1 ? "Ast" : "Äste"} aus dem Link gesehen`;
}

/* ---------- Gliederung links ---------- */
let livePeople: HTMLElement | null = null;
function renderOutline(): void {
  const box = $("sm-outline");
  const scroll = box.scrollTop;
  box.replaceChildren();
  // im Live-Raum: Teilnehmer oben links (am Handy über das Personen-Symbol oben)
  // nicht im Raum: „Meine Räume“ (auch am Handy in der Übersicht); im Raum am Handy über das Personen-Symbol oben
  if (livePeople?.childElementCount && !(live.session && document.documentElement.classList.contains("m"))) box.append(livePeople);
  const head = h("div", { class: "mb-head" }, h("span", { class: "mb-title", text: "Gliederung" }));
  box.append(head);
  const nums = numbering(doc.root);
  const list = h("div", { class: "sm-ol", role: "tree" });
  const colors = new Map<string, string>();
  doc.root.children.forEach((b, i) => walk(b, (t) => colors.set(t.id, b.color ?? BRANCH_COLORS[i % BRANCH_COLORS.length])));
  const rec = (t: Topic, d: number) => {
    const row = h("button", { type: "button", class: "sm-ol-row", role: "treeitem", "data-id": t.id, "aria-selected": String(t.id === selected), style: `padding-left:${0.5 + d * 0.9}rem` });
    const caret = h("span", { class: "sm-ol-caret", text: t.children.length ? (t.collapsed ? "▸" : "▾") : "" });
    caret.addEventListener("click", (e) => { e.stopPropagation(); if (t.children.length) commit(() => { t.collapsed = !t.collapsed; }); });
    const dot = h("span", { class: "sm-ol-dot", style: `background:${d === 0 ? "#f57c00" : colors.get(t.id) ?? "#888"}` });
    row.append(caret, dot);
    if (nums.get(t.id)) row.append(h("span", { class: "sm-ol-num", text: nums.get(t.id)! }));
    row.append(h("span", { class: "sm-ol-text", text: t.text || "(ohne Text)" }));
    if (t.status) row.append(h("span", { class: `sm-ol-st st-${t.status}`, title: STATUS_LABEL[t.status], text: t.status === "erledigt" ? "✓" : t.status === "arbeit" ? "▶" : "○" }));
    row.addEventListener("click", () => { select(t.id); keepVisible(t.id); });
    row.addEventListener("dblclick", () => { select(t.id); startEdit(t.id); });
    list.append(row);
    if (!t.collapsed) for (const c of t.children) rec(c, d + 1);
  };
  rec(doc.root, 0);
  box.append(list);
  const p = progress(doc.root);
  if (p.total) {
    const pct = Math.round((p.done / p.total) * 100);
    box.append(h("div", { class: "sm-ol-prog" }, h("span", { text: `Fortschritt: ${p.done} von ${p.total} Aufgaben erledigt` }), h("div", { class: "sm-bar" }, h("i", { style: `width:${pct}%` }))));
  }
  box.scrollTop = scroll;
}

/* ---------- Eigenschaften rechts ---------- */
let panelKey = "";
let liveHelp = false;
/** Hilfe zu einem gerade benutzten Knopf, bis zur nächsten Änderung am Thema */
let helpFor = "";
function guideStep(): string {
  if (liveHelp) return "live";
  if (helpFor) return helpFor;
  const r = doc.root;
  const defaultNames = new Set(["Hauptthema", ...TEMPLATES.map((t) => fromTemplate(t.id).root.text)]);
  if (defaultNames.has(r.text)) return "name";
  if (count(r) < 6) return "branches";
  if (!session.moved && count(r) < 10) return "move";
  if (!session.viewSwitched) return "view";
  if (!tasks(r).length) return "tasks";
  if (!session.exported) return "export";
  return "done";
}
function renderPanel(): void {
  const panel = $("sm-panel");
  const t = selected ? find(doc.root, selected) : null;
  const key = `${selected}|${JSON.stringify(t ? { ...t, children: t.children.length } : null)}|${guideStep()}|${guideOpen}|${doc.view}|${focusId}|${guestMe()}`;
  if (key === panelKey) return;
  // Eingabe gerade aktiv: nicht neu aufbauen (sonst springt der Cursor)
  const active = document.activeElement as HTMLElement | null;
  if (active && panel.contains(active) && active.matches("input[type=text], textarea") && panelKey.startsWith(`${selected}|`)) { panelKey = key; return; }
  panelKey = key;
  const scroll = panel.scrollTop;
  panel.replaceChildren();
  const step = guideStep();
  const guide = guidePanel({ id: "sm-guide", steps: STEPS_SM.filter((x) => (liveOn() || (x.id !== "live" && x.id !== "guest")) && (x.id !== "konto" || !$("sm-konto").hidden) && (x.id !== "team" || !$("sm-team").hidden)), current: step === "done" ? "" : step, open: guideOpen, before: areaClips("struktur"), onToggle: () => { guideOpen = !guideOpen; panelKey = ""; renderPanel(); } });
  if (step === "done") guide.querySelectorAll(".pl-guide-step").forEach((li) => { li.classList.remove("now", "next"); li.classList.add("done"); const m = li.querySelector(".pl-guide-mark"); if (m) m.textContent = "✓"; li.querySelector("details")?.removeAttribute("open"); });
  if (!t) { panel.append(guide, h("section", { class: "panel-section" }, h("h2", { text: "Eigenschaften" }), h("p", { class: "help", text: "Tippe ein Thema an, um es zu bearbeiten." }))); panel.scrollTop = scroll; return; }
  const sec = h("section", { class: "panel-section sm-props", id: "sm-props" });
  const isRoot = t === doc.root;
  const path = pathTo(doc.root, t.id).map((x) => x.text);
  sec.append(h("h2", { text: isRoot ? (doc.view === "fishbone" ? "Hauptthema (Wirkung)" : "Hauptthema") : doc.view === "roadmap" && pathTo(doc.root, t.id).length === 2 ? "Bahn (Hauptast)" : doc.view === "fishbone" && pathTo(doc.root, t.id).length === 2 ? "Gräte (Kategorie)" : "Thema" }));
  if (path.length > 1) sec.append(h("p", { class: "sm-path", text: path.slice(0, -1).join(" › ") }));
  const field = (label: string, el: HTMLElement, id?: string) => { const l = h("label", { class: "sm-field" }, h("span", { text: label }), el); if (id) el.id = id; return l; };
  const text = h("textarea", { rows: "2", id: "sm-p-text" }) as HTMLTextAreaElement;
  text.value = t.text;
  text.addEventListener("input", () => commitQuiet(() => { t.text = text.value.replace(/\n/g, " "); }));
  text.addEventListener("change", () => checkpoint());
  sec.append(field("Text", text));
  // Farbe
  if (!isRoot) {
    const sw = h("div", { class: "sm-swatches", role: "radiogroup", "aria-label": "Farbe" });
    const auto = h("button", { type: "button", class: `sm-sw sm-sw-auto${t.color ? "" : " on"}`, title: "Automatisch (Farbe des Hauptasts)", "data-color": "", text: "A" });
    sw.append(auto);
    for (const c of BRANCH_COLORS) sw.append(h("button", { type: "button", class: `sm-sw${t.color === c ? " on" : ""}`, "data-color": c, title: c, style: `background:${c}` }));
    sw.addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-color]"); if (!b) return; commit(() => { if (b.dataset.color) t.color = b.dataset.color; else delete t.color; }); });
    sec.append(field(pathTo(doc.root, t.id).length === 2 ? "Farbe des Asts" : "Farbe", sw));
  }
  // Form und Symbol
  const shapeSel = h("select", { id: "sm-p-shape" }) as HTMLSelectElement;
  for (const [v, l] of [["", "Automatisch"], ["pill", "Kapsel"], ["rect", "Rechteck"], ["ellipse", "Oval"], ["plain", "Nur Text mit Linie"]]) shapeSel.append(h("option", { value: v, text: l }));
  shapeSel.value = t.shape ?? "";
  shapeSel.addEventListener("change", () => commit(() => { if (shapeSel.value) t.shape = shapeSel.value as Shape; else delete t.shape; }));
  const markSel = h("select", { id: "sm-p-mark" }) as HTMLSelectElement;
  markSel.append(h("option", { value: "", text: "keins" }));
  for (const [v, l] of Object.entries(MARK_LABEL)) markSel.append(h("option", { value: v, text: l }));
  markSel.value = t.mark ?? "";
  markSel.addEventListener("change", () => commit(() => { if (markSel.value) t.mark = markSel.value as Mark; else delete t.mark; }));
  sec.append(h("div", { class: "sm-row2" }, field("Form", shapeSel), field("Symbol", markSel)));
  panel.append(sec);

  // Aufgabe
  const task = h("section", { class: "panel-section sm-props", id: "sm-task-sec" }, h("h2", { text: "Als Aufgabe" }));
  const st = h("select", { id: "sm-p-status" }) as HTMLSelectElement;
  for (const [v, l] of [["", "keine Aufgabe"], ["offen", "offen"], ["arbeit", "in Arbeit"], ["erledigt", "erledigt"]]) st.append(h("option", { value: v, text: l }));
  st.value = t.status ?? "";
  st.addEventListener("change", () => commit(() => { if (st.value) t.status = st.value as Status; else delete t.status; }));
  task.append(field("Status", st));
  const date = (v: string | undefined, id: string, set: (s: string) => void) => {
    const i = h("input", { type: "date", id }) as HTMLInputElement;
    i.value = v ?? "";
    i.addEventListener("change", () => commit(() => set(i.value)));
    return i;
  };
  task.append(h("div", { class: "sm-row2" },
    field("Beginn", date(t.start, "sm-p-start", (s) => { if (s) t.start = s; else delete t.start; })),
    field("Ende", date(t.end, "sm-p-end", (s) => { if (s) t.end = s; else delete t.end; }))));
  if (t.start && t.end && t.end < t.start) task.append(h("p", { class: "sm-warn", text: "Das Ende liegt vor dem Beginn – bitte prüfen." }));
  const owner = h("input", { type: "text", id: "sm-p-owner", placeholder: "offen" }) as HTMLInputElement;
  owner.value = t.owner ?? "";
  owner.addEventListener("input", () => commitQuiet(() => { if (owner.value !== t.owner) delete t.who; if (owner.value.trim()) t.owner = owner.value; else delete t.owner; }));
  owner.addEventListener("change", () => {
    // steht der Name im Team von „Mein Betrieb“, gehört die Aufgabe ab jetzt dieser Person; Rückgängig nimmt Namen und Person zusammen zurück
    const name = owner.value, m = name.trim() && !t.who && syncing("mindmap") ? byName(teamList, name) : null;
    if (m) commitQuiet(() => assign(t, m));
    checkpoint();
    if (m) { panelKey = ""; render(false); toast(`${m.name} bekommt die Aufgabe in „Mein Betrieb“.`); }
  });
  task.append(field("Verantwortlich", owner));
  const p = progress(t);
  if (t.children.length && p.total) {
    const pct = Math.round((p.done / p.total) * 100);
    task.append(h("div", { class: "sm-ol-prog" }, h("span", { text: `In diesem Ast: ${p.done} von ${p.total} erledigt (${pct} %)` }), h("div", { class: "sm-bar" }, h("i", { style: `width:${pct}%` }))));
  }
  if (doc.view === "roadmap" && !isRoot && pathTo(doc.root, t.id).length > 2 && !t.start && !t.end) task.append(h("p", { class: "help", text: "In der Roadmap: mit Beginn und Ende wird es ein Balken, mit nur einem Datum ein Meilenstein." }));
  panel.append(task);

  // Notiz und Verknüpfung
  const more = h("section", { class: "panel-section sm-props" }, h("h2", { text: "Notiz und Verknüpfung" }));
  const note = h("textarea", { rows: "3", id: "sm-p-note", placeholder: "Freitext …" }) as HTMLTextAreaElement;
  note.value = t.note ?? "";
  note.addEventListener("input", () => commitQuiet(() => { if (note.value.trim()) t.note = note.value; else delete t.note; }));
  note.addEventListener("change", () => checkpoint());
  more.append(field("Notiz", note));
  const linkSel = h("select", { id: "sm-p-link" }) as HTMLSelectElement;
  linkSel.append(h("option", { value: "", text: "keine" }));
  for (const a of AREA_LINKS) linkSel.append(h("option", { value: a.id, text: `Bereich ${a.label}` }));
  linkSel.append(h("option", { value: "web", text: "Webadresse …" }));
  const isWeb = !!t.link && !t.link.startsWith("area:");
  linkSel.value = isWeb ? "web" : t.link ?? "";
  const url = h("input", { type: "url", id: "sm-p-url", placeholder: "https://…" }) as HTMLInputElement;
  url.value = isWeb ? t.link! : "";
  url.hidden = !isWeb;
  linkSel.addEventListener("change", () => {
    if (linkSel.value === "web") { url.hidden = false; url.focus(); return; }
    commit(() => { if (linkSel.value) t.link = linkSel.value; else delete t.link; });
  });
  url.addEventListener("change", () => { const v = url.value.trim(); if (v && !/^https?:\/\//.test(v)) { toast("Bitte eine Adresse mit https:// angeben.", true); return; } commit(() => { if (v) t.link = v; else delete t.link; }); });
  more.append(field("Verknüpfung", linkSel), url);
  if (t.link) {
    const go = h("button", { type: "button", id: "sm-p-open", class: "primary", text: "Verknüpfung öffnen" });
    go.addEventListener("click", () => openLink(t));
    more.append(go);
  }
  panel.append(more);
  if (t.gast) sec.append(h("p", { class: "help", id: "sm-p-gast", text: t.gast.id === guestMe() ? "Das ist dein Punkt." : `Beitrag von Gast${t.gast.n === "Gast" ? "" : ` ${t.gast.n}`}.` }));
  if (foreign(t)) {
    sec.append(h("p", { class: "help", id: "sm-p-foreign", text: "Dieser Punkt ist nicht von dir – du kannst ihn lesen und mit „+ Unterthema“ etwas dazuhängen." }));
    for (const x of [sec, task, more]) for (const el of x.querySelectorAll<HTMLInputElement>("input, textarea, select, .sm-sw")) el.disabled = true;
  }
  // Hilfe oben, wenn noch am Anfang; sonst unter den Eigenschaften
  panel.prepend(guide);
  panel.scrollTop = scroll;
}
/** Tippen im Feld: sofort zeichnen, aber erst beim Verlassen einen Rückgängig-Schritt anlegen */
let pendingBefore: string | null = null;
function commitQuiet(fn: () => void): void {
  if (locked()) { panelKey = ""; renderPanel(); return; }
  const before = snapshot();
  if (!guarded(fn)) { panelKey = ""; render(false); return; }
  if (pendingBefore === null) pendingBefore = before;
  doc.title = doc.root.text; autosave();
  render(false);
}
function checkpoint(): void {
  if (pendingBefore !== null && pendingBefore !== snapshot()) { undoStack.push(pendingBefore); redoStack.length = 0; }
  pendingBefore = null;
  renderRibbon();
}
function openLink(t: Topic): void {
  if (!t.link) return;
  const a = AREA_LINKS.find((x) => x.id === t.link);
  window.open(a ? a.href : t.link, "_blank", "noopener");
}

/* ---------- Auswahl, Bearbeiten ---------- */
function select(id: string | null): void {
  const typed = pendingBefore !== null;
  if (typed) checkpoint();
  const was = selected;
  selected = id;
  // nur markiert, am Plan selbst ist nichts anders: die zwei betroffenen Themen neu zeichnen statt alles
  const box = vp.querySelector(".sm-nodes");
  if (!L || !box || typed) { render(false); return; }
  const topics = byId(), nums = numbering(shownRoot());
  for (const x of new Set([was, id])) {
    const n = x ? L.nodes.get(x) : undefined, t = x ? topics.get(x) : undefined, old = x ? box.querySelector(`.sm-node[data-id="${CSS.escape(x)}"]`) : null;
    if (!n || !t || !old) continue;
    const tmp = document.createElementNS("http://www.w3.org/2000/svg", "g");
    tmp.innerHTML = nodeSvg(n, t, DARK, x === id, L.view === "struktur" ? nums.get(n.id) ?? "" : undefined, true);
    old.replaceWith(tmp.firstElementChild!);
  }
  for (const row of $("sm-outline").querySelectorAll<HTMLElement>(".sm-ol-row")) { const on = String(row.dataset.id === id); if (row.getAttribute("aria-selected") !== on) row.setAttribute("aria-selected", on); }
  renderRibbon(); renderPanel(); renderFloat();
}
let editing: { id: string; el: HTMLTextAreaElement; was: string } | null = null;
function startEdit(id: string, initial?: string): void {
  stopEdit(true);
  if (locked()) return;
  const n = L?.nodes.get(id), t = find(doc.root, id);
  if (!n || !t) return;
  if (foreign(t)) { toast(GUEST_NO, true); return; }
  const r = host.getBoundingClientRect();
  const s = toScreen(n.x - Math.max(n.w, 140) / 2, n.y - n.h / 2);
  const ta = h("textarea", { class: "sm-edit", id: "sm-edit", rows: "1", "aria-label": "Text des Themas" }) as HTMLTextAreaElement;
  ta.value = initial ?? t.text;
  const w = Math.max(n.w, 140) * vpState.k;
  Object.assign(ta.style, { left: `${Math.max(4, Math.min(r.width - w - 4, s.x))}px`, top: `${s.y}px`, width: `${w}px`, minHeight: `${Math.max(30, n.h * vpState.k)}px`, fontSize: `${Math.max(12, n.size * vpState.k)}px` });
  host.append(ta);
  ta.focus({ preventScroll: true });
  if (initial === undefined) ta.select(); else ta.setSelectionRange(ta.value.length, ta.value.length);
  editing = { id, el: ta, was: t.text };
  // im gemeinsamen Raum sehen die anderen den Text schon beim Tippen (nicht erst nach Enter)
  ta.addEventListener("input", () => {
    const v = ta.value.replace(/\s+/g, " ").trim(), cur = find(doc.root, id);
    if (live.session && editing?.el === ta && v && cur && cur.text !== v) commitQuiet(() => { cur.text = v; });
  });
  // Handy-Tastaturen melden die Eingabetaste oft nur als „Zeilenumbruch“
  ta.addEventListener("beforeinput", (e) => { if (e.inputType === "insertLineBreak" || e.inputType === "insertParagraph") { e.preventDefault(); stopEdit(true); } });
  ta.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); stopEdit(true); }
    else if (e.key === "Escape") { e.preventDefault(); stopEdit(false); }
    else if (e.key === "Tab") { e.preventDefault(); stopEdit(true); addChildTo(id); }
    e.stopPropagation();
  });
  ta.addEventListener("blur", () => stopEdit(true));
}
function stopEdit(save: boolean): void {
  if (!editing) return;
  const { id, el, was } = editing;
  editing = null;
  const v = el.value.replace(/\s+/g, " ").trim();
  el.remove();
  const t = find(doc.root, id);
  if (!save && t && t.text !== was && pendingBefore !== null) commitQuiet(() => { t.text = was; });
  if (pendingBefore !== null) checkpoint();
  if (save && t && v && v !== t.text) commit(() => { t.text = v; }, { animate: true });
  host.focus({ preventScroll: true });
}
function addChildTo(id: string): void {
  let nt: Topic | null = null;
  commit(() => { nt = addChild(doc.root, id); });
  if (nt) { selected = (nt as Topic).id; render(false); keepVisible(selected); startEdit(selected); }
}
function addSiblingTo(id: string): void {
  if (id === doc.root.id || id === focusId) return addChildTo(id);
  let nt: Topic | null = null;
  commit(() => { nt = addSibling(doc.root, id); });
  if (nt) { selected = (nt as Topic).id; render(false); keepVisible(selected); startEdit(selected); }
}
function deleteSelected(): void {
  if (!selected || selected === doc.root.id) return;
  const t = find(doc.root, selected);
  const n = t ? count(t) : 0;
  let next: string | null = null;
  if (focusId && (focusId === selected || pathTo(doc.root, focusId).some((x) => x.id === selected))) focusId = null;
  const had = !!t && !!find(doc.root, selected);
  commit(() => { next = remove(doc.root, selected!); });
  // nicht erlaubt (Gast, nur Ansehen): das Thema steht noch da
  if (had && find(doc.root, selected)) { render(false); return; }
  selected = next;
  render(false);
  toast(n > 1 ? `Thema mit ${n - 1} Unterthemen gelöscht – Strg+Z holt es zurück.` : "Thema gelöscht – Strg+Z holt es zurück.");
}
function setView(v: ViewKind): void {
  if (doc.view === v) return;
  session.viewSwitched = true;
  commit(() => { doc.view = v; });
}
function toggleTask(): void {
  const t = selected ? find(doc.root, selected) : null;
  if (!t) return;
  commit(() => { if (t.status) delete t.status; else t.status = "offen"; });
}
/** „Person“: kleines Fenster am Thema */
function person(): void {
  const id = selected, t = id ? find(doc.root, id) : null; helpFor = "person"; panelKey = ""; renderPanel();
  if (!id || !t) { toast("Markiere zuerst ein Thema, dann „Person“."); return; } if (locked()) return; if (foreign(t)) { toast(GUEST_NO, true); return; }
  openPerson({
    topic: () => find(doc.root, id), commit: (change) => commit(() => { const q = find(doc.root, id); if (q) change(q); }), names: () => [...new Set(tasks(doc.root).map((q) => q.t.owner ?? "").filter(Boolean))].sort((a, b) => a.localeCompare(b, "de")),
    at: () => { const n = L?.nodes.get(id), r = host.getBoundingClientRect(); if (!n) return null; const p = toScreen(n.x + n.w / 2, n.y); return { x: r.left + p.x, y: r.top + p.y }; }, account: () => $("sm-konto").click(),
  });
}
function toggleFocus(): void {
  if (focusId) focusId = null; else if (selected && selected !== doc.root.id) focusId = selected; else { toast("Erst einen Ast markieren, dann „Ast fokussieren“."); return; }
  render(true); fit(true);
}

/* ---------- Kleines Menü am Thema ---------- */
const float = $("sm-float");
function renderFloat(): void {
  const t = selected ? find(doc.root, selected) : null;
  if (!t || !L?.nodes.get(t.id) || editing || dragging) { float.hidden = true; return; }
  const alien = foreign(t), shared = guests?.get(t.id);
  const key = `${t.id}|${t.status}|${t.owner}|${t === doc.root}|${alien}|${canShare(t)}|${!!shared}`;
  if (float.dataset.key !== key) {
    float.dataset.key = key;
    float.replaceChildren();
    const b = (id: string, label: string, title: string, fn: () => void, cls = "") => { const x = h("button", { type: "button", id, class: cls, title, text: label }); x.addEventListener("click", (e) => { e.stopPropagation(); fn(); }); return x; };
    float.append(b("sm-f-child", "+ Unterthema", "Unterthema anlegen (Tab)", () => addChildTo(t.id), "primary"));
    if (t !== doc.root) float.append(b("sm-f-sib", "+ Nachbar", "Nachbarthema anlegen (Enter)", () => addSiblingTo(t.id)));
    if (canShare(t)) float.append(b("sm-f-guest", shared ? "Gast-Link" : "Für Gast", "Für Gast freigeben: Gäste sehen nur diesen Ast und ändern nur ihre eigenen Punkte", () => void openGuest(t.id), shared ? "on" : ""));
    if (!alien) float.append(b("sm-f-task", t.status ? "✓ Aufgabe" : "Aufgabe", "Als Aufgabe markieren (Status offen) oder Aufgabe entfernen", toggleTask, t.status ? "on" : ""));
    if (!alien) float.append(b("sm-f-person", t.owner ? "✓ Person" : "Person", t.owner ? `${t.owner} macht das. Antippen zum Ändern.` : "Wer macht das? Person und Termin festlegen (F4)", person, t.owner ? "on" : ""));
    if (t !== doc.root && !alien) float.append(b("sm-f-del", document.documentElement.classList.contains("m") ? "Löschen" : "✕", "Thema löschen (Entf)", deleteSelected, "danger"));
  }
  float.hidden = false;
  positionFloat();
}
function positionFloat(): void {
  if (float.hidden || !selected || !L) return;
  const n = L.nodes.get(selected);
  if (!n) return;
  const r = host.getBoundingClientRect();
  // über dem Thema (darunter liegen in Strukturplan und Mindmap oft die Unterthemen)
  const s = toScreen(n.x, n.y - n.h / 2);
  const fw = float.offsetWidth || 300, fh = float.offsetHeight || 34;
  const x = Math.max(6, Math.min(r.width - fw - 6, s.x - fw / 2)), over = s.y - fh - 12, under = toScreen(n.x, n.y + n.h / 2).y + 12;
  // dahin, wo es am wenigsten andere Themen verdeckt; im Zweifel darüber
  const hides = (y: number) => {
    let sum = 0;
    for (const [id, q] of L!.nodes) {
      if (id === selected) continue;
      const a = toScreen(q.x - q.w / 2, q.y - q.h / 2), b = toScreen(q.x + q.w / 2, q.y + q.h / 2);
      sum += Math.max(0, Math.min(x + fw, b.x) - Math.max(x, a.x)) * Math.max(0, Math.min(y + fh, b.y) - Math.max(y, a.y));
    }
    return sum;
  };
  let y = over < 8 || (under + fh < r.height - 6 && hides(under) < hides(over)) ? under : over;
  y = Math.max(6, Math.min(r.height - fh - 6, y));
  float.style.left = `${x}px`; float.style.top = `${y}px`;
}

/* ---------- Maus: auswählen, ziehen, verschieben, zoomen ---------- */
let dragging: { id: string; sx: number; sy: number; ghost: SVGGElement | null; target: string | null } | null = null;
let panning: { sx: number; sy: number; x: number; y: number; moved: boolean } | null = null;
const nodeAt = (el: EventTarget | null) => (el as Element | null)?.closest?.<SVGGElement>(".sm-node") ?? null;
/* Zwei Finger (Handy/Tablet): verschieben und zoomen; bricht Ziehen/Verschieben mit einem Finger ab */
const touchPts = new Map<number, { x: number; y: number }>();
let pinch: { d: number; mx: number; my: number } | null = null;
const pinchInfo = () => { const [a, b] = [...touchPts.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; };
svg.addEventListener("pointerdown", (e) => {
  if (e.pointerType !== "touch") return;
  touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touchPts.size < 2) return;
  if (dragging?.ghost) { dragging.ghost.remove(); vp.querySelector(".sm-dragsrc")?.classList.remove("sm-dragsrc"); }
  dragging = null; panning = null;
  svg.classList.remove("sm-panning");
  pinch = pinchInfo();
  svg.setPointerCapture(e.pointerId);
  e.stopImmediatePropagation();
}, true);
svg.addEventListener("pointermove", (e) => {
  if (!touchPts.has(e.pointerId)) return;
  touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (!pinch || touchPts.size < 2) return;
  e.stopImmediatePropagation();
  const now = pinchInfo();
  const r = host.getBoundingClientRect();
  vpState.x += now.mx - pinch.mx; vpState.y += now.my - pinch.my;
  if (pinch.d > 0) zoomAt(now.d / pinch.d, now.mx - r.left, now.my - r.top); else applyVp(false);
  pinch = now;
}, true);
const touchEnd = (e: PointerEvent) => {
  if (!touchPts.delete(e.pointerId)) return;
  if (pinch) { e.stopImmediatePropagation(); if (touchPts.size < 2) pinch = null; }
};
svg.addEventListener("pointerup", touchEnd, true);
svg.addEventListener("pointercancel", touchEnd, true);
svg.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  host.focus({ preventScroll: true });
  const g = nodeAt(e.target);
  if (g) {
    const id = g.dataset.id!;
    if ((e.target as Element).closest("[data-link]")) { const t = find(doc.root, id); if (t) openLink(t); return; }
    if ((e.target as Element).closest("[data-more]")) { const t = find(doc.root, id); if (t) commit(() => { t.collapsed = false; }); return; }
    if (selected !== id) select(id);
    dragging = { id, sx: e.clientX, sy: e.clientY, ghost: null, target: null };
  } else {
    panning = { sx: e.clientX, sy: e.clientY, x: vpState.x, y: vpState.y, moved: false };
    svg.classList.add("sm-panning");
  }
  svg.setPointerCapture(e.pointerId);
});
svg.addEventListener("pointermove", (e) => {
  if (panning) {
    const dx = e.clientX - panning.sx, dy = e.clientY - panning.sy;
    if (Math.abs(dx) + Math.abs(dy) > 3) panning.moved = true;
    vpState.x = panning.x + dx; vpState.y = panning.y + dy; applyVp(false);
    return;
  }
  if (!dragging) return;
  const dx = e.clientX - dragging.sx, dy = e.clientY - dragging.sy;
  if (!dragging.ghost && Math.hypot(dx, dy) < 6) return;
  if (dragging.id === doc.root.id || dragging.id === focusId) return;
  if (!dragging.ghost) {
    const g = vp.querySelector<SVGGElement>(`.sm-node[data-id="${CSS.escape(dragging.id)}"]`);
    if (!g) return;
    dragging.ghost = g.cloneNode(true) as SVGGElement;
    dragging.ghost.classList.add("sm-ghost");
    vp.append(dragging.ghost);
    g.classList.add("sm-dragsrc");
    float.hidden = true;
  }
  dragging.ghost.setAttribute("transform", `translate(${dx / vpState.k} ${dy / vpState.k})`);
  // Ziel unter der Maus (das Geisterbild ignoriert Zeiger)
  const under = document.elementFromPoint(e.clientX, e.clientY);
  const tg = nodeAt(under);
  const tid = tg && tg !== dragging.ghost ? tg.dataset.id! : null;
  const ok = tid && tid !== dragging.id && !find(find(doc.root, dragging.id)!, tid);
  for (const x of vp.querySelectorAll(".sm-droptarget")) x.classList.remove("sm-droptarget");
  dragging.target = ok ? tid : null;
  if (ok) tg!.classList.add("sm-droptarget");
});
svg.addEventListener("pointerup", (e) => {
  svg.classList.remove("sm-panning");
  if (panning) {
    if (!panning.moved && !nodeAt(e.target)) select(null);
    panning = null; return;
  }
  if (!dragging) return;
  const d = dragging; dragging = null;
  if (d.ghost) {
    d.ghost.remove();
    if (d.target) {
      const tgt = find(doc.root, d.target)!;
      session.moved = true;
      commit(() => { move(doc.root, d.id, d.target!); });
      if (parentOf(doc.root, d.id)?.id !== d.target) { renderFloat(); return; }
      toast(`„${find(doc.root, d.id)?.text}“ hängt jetzt unter „${tgt.text}“.`);
    } else render(true);
  }
  renderFloat();
});
svg.addEventListener("dblclick", (e) => {
  const g = nodeAt(e.target);
  if (g) { startEdit(g.dataset.id!); return; }
  // Doppelklick ins Leere: neues Thema am Hauptthema
  addChildTo(focusId ?? doc.root.id);
});
host.addEventListener("wheel", (e) => {
  e.preventDefault();
  const r = host.getBoundingClientRect();
  if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top);
  else { vpState.x -= e.deltaX; applyVp(false); }
}, { passive: false });
new ResizeObserver(() => positionFloat()).observe(host);
// die Fläche selbst scrollt nie (sonst verrutscht alles, z. B. wenn der Browser ein Eingabefeld sichtbar machen will)
host.addEventListener("scroll", () => { host.scrollTop = 0; host.scrollLeft = 0; });

/* ---------- Tastatur ---------- */
function navigate(key: string): void {
  if (!L || !selected) { select(shownRoot().id); return; }
  const cur = L.nodes.get(selected);
  if (!cur) return;
  // räumlich: nächstes Thema in Pfeilrichtung
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key]!;
  let best: string | null = null, bestScore = Infinity;
  for (const n of L.nodes.values()) {
    if (n.id === cur.id) continue;
    const dx = n.x - cur.x, dy = n.y - cur.y;
    const along = dx * dir[0] + dy * dir[1];
    if (along <= 4) continue;
    const across = Math.abs(dx * dir[1] - dy * dir[0]);
    const score = along + across * 2.2;
    if (score < bestScore) { bestScore = score; best = n.id; }
  }
  if (best) { select(best); keepVisible(best); }
}
document.addEventListener("keydown", (e) => {
  const tgt = e.target as HTMLElement;
  const typing = tgt.matches("input, textarea, select") || tgt.isContentEditable;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); save(); return; }
  if (document.querySelector("dialog[open]")) return;
  if (mod && !typing && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
  if (mod && !typing && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
  if (typing) return;
  const t = selected ? find(doc.root, selected) : null;
  // auf Knöpfen/Links: Enter und Leertaste lösen den Knopf aus
  if ((e.key === "Enter" || e.key === " ") && tgt.closest("button, a, summary")) return;
  if (e.key === "Tab" && t) { e.preventDefault(); addChildTo(t.id); return; }
  if (e.key === "Enter" && t) { e.preventDefault(); addSiblingTo(t.id); return; }
  if (e.key === "F2" && t) { e.preventDefault(); startEdit(t.id); return; }
  if (e.key === "F4" && t) { e.preventDefault(); person(); return; }
  if ((e.key === "Delete" || e.key === "Backspace") && t) { e.preventDefault(); deleteSelected(); return; }
  if (e.key === " " && t) { e.preventDefault(); if (t.children.length) commit(() => { t.collapsed = !t.collapsed; }); return; }
  if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown") && t) { e.preventDefault(); session.moved = true; commit(() => { shift(doc.root, t.id, e.key === "ArrowUp" ? -1 : 1); }); return; }
  if (e.key.startsWith("Arrow")) { e.preventDefault(); navigate(e.key); return; }
  if (e.key === "Escape") { if (focusId) { toggleFocus(); return; } select(null); return; }
  if (!mod && !e.altKey && ["1", "2", "3", "4"].includes(e.key) && !t) { setView(VIEWS[Number(e.key) - 1].id); return; }
  if (!mod && !e.altKey && e.key === "0") { fit(true); return; }
  if (!mod && !e.altKey && (e.key === "+" || e.key === "-")) { zoomAt(e.key === "+" ? 1.2 : 1 / 1.2); return; }
  // einfach lostippen = Text ersetzen
  if (t && !mod && !e.altKey && e.key.length === 1 && e.key !== " ") { e.preventDefault(); startEdit(t.id, e.key); }
});
// Liste aus der Zwischenablage einfügen
document.addEventListener("paste", (e) => {
  const tgt = e.target as HTMLElement;
  if (tgt.matches("input, textarea") || document.querySelector("dialog[open]")) return;
  const text = e.clipboardData?.getData("text/plain") ?? "";
  if (!text.trim()) return;
  e.preventDefault();
  insertList(text, selected ?? doc.root.id);
});
function insertList(text: string, parentId: string): void {
  const items = parseOutline(text);
  if (!items.length) return;
  const p = find(doc.root, parentId) ?? doc.root;
  let n = 0;
  for (const it of items) walk(it, () => n++);
  commit(() => { p.children.push(...items); p.collapsed = false; });
  fit(true);
  toast(`${n} ${n === 1 ? "Thema" : "Themen"} unter „${p.text}“ eingefügt.`);
}

/* ---------- Datei ---------- */
function download(name: string, data: Blob): void {
  const a = h("a", { download: name, href: URL.createObjectURL(data) });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function save(): void {
  download(fileName(doc, "mindmap.json"), new Blob([serialize(doc)], { type: "application/json" }));
  reminder.saved();
  toast("Datei gespeichert – sie liegt jetzt in deinem Download-Ordner.");
}
function load(d: StrukturDoc, msg?: string): void {
  if (locked()) return;
  if (count(doc.root) > 1 || doc.root.children.length) undoStack.push(snapshot());
  konto?.leave(snapshot());
  doc = d; selected = d.root.id; focusId = null; L = null;
  autosave(); render(false); fit(false);
  if (msg) toast(msg);
}

/* ---------- Neu (Vorlagen) ---------- */
const PREVIEW: Record<TemplateId, string> = {
  leer: `<rect x="40" y="38" width="50" height="18" rx="9" fill="#f57c00"/><path d="M90 47 C105 47 105 25 118 25 M90 47 C105 47 105 69 118 69 M40 47 C25 47 25 25 12 25 M40 47 C25 47 25 69 12 69" stroke="#4aa3ff" stroke-width="2" fill="none" class="sm-tp-grow"/>`,
  struktur: `<rect x="45" y="8" width="40" height="14" rx="4" fill="#f57c00"/><path d="M65 22 V32 M20 32 H110 M20 32 V40 M50 32 V40 M80 32 V40 M110 32 V40" stroke="#8a94a0" stroke-width="1.5" fill="none"/>${[5, 35, 65, 95].map((x, i) => `<rect x="${x}" y="40" width="30" height="12" rx="3" fill="${BRANCH_COLORS[i]}" opacity=".9"/><rect x="${x + 6}" y="57" width="24" height="8" rx="2" fill="#3a4048" class="sm-tp-grow"/><rect x="${x + 6}" y="69" width="24" height="8" rx="2" fill="#3a4048" class="sm-tp-grow"/>`).join("")}`,
  roadmap: `${[0, 1, 2].map((i) => `<rect x="4" y="${10 + i * 26}" width="122" height="22" fill="${i % 2 ? "#23282e" : "#2a2f36"}"/><rect x="4" y="${10 + i * 26}" width="3" height="22" fill="${BRANCH_COLORS[i]}"/><rect x="${30 + i * 25}" y="${16 + i * 26}" width="${40 + i * 8}" height="10" rx="4" fill="${BRANCH_COLORS[i]}" class="sm-tp-bar"/>`).join("")}<path d="M80 6 V88" stroke="#f57c00" stroke-dasharray="3 3"/>`,
  fishbone: `<path d="M8 47 H98" stroke="#c9d1da" stroke-width="3"/><rect x="98" y="35" width="28" height="24" rx="7" fill="#f57c00"/>${[0, 1, 2].map((k) => [-1, 1].map((d) => `<path d="M${88 - k * 28} 47 L${74 - k * 28} ${47 + d * 32}" stroke="${BRANCH_COLORS[k * 2 + (d + 1) / 2]}" stroke-width="2" class="sm-tp-grow"/>`).join("")).join("")}`,
};
function openNewDialog(first = false): void {
  const dlg = $("sm-new-dialog") as HTMLDialogElement;
  const list = $("sm-templates");
  list.replaceChildren();
  $("sm-new-warn").hidden = first || (count(doc.root) <= 1);
  for (const tp of TEMPLATES) {
    const b = h("button", { type: "button", class: "sm-tp", "data-template": tp.id });
    const art = h("div", { class: "sm-tp-art" }); art.innerHTML = `<svg viewBox="0 0 130 94" aria-hidden="true">${PREVIEW[tp.id]}</svg>`;
    b.append(art, h("b", { text: tp.label }), h("span", { text: tp.text }));
    b.addEventListener("click", () => {
      dlg.close();
      load(fromTemplate(tp.id), tp.id === "leer" ? "Leere Mindmap – benenne zuerst das Hauptthema." : `Vorlage „${tp.label}“ geladen.`);
      if (tp.id !== "leer") session.viewSwitched = session.viewSwitched || tp.view !== "mindmap";
    });
    list.append(b);
  }
  dlg.showModal();
}

/* ---------- Export ---------- */
function exportLayout(): Layout { return layout(shownRoot(), doc.view, measure); }
async function svgToPng(svgText: string, w: number, h: number, scale = 2): Promise<Blob> {
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svgText], { type: "image/svg+xml" }));
  try {
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("Bild konnte nicht erzeugt werden.")); img.src = url; });
    const c = document.createElement("canvas");
    const s = Math.min(scale, 8000 / Math.max(w, h));
    c.width = Math.round(w * s); c.height = Math.round(h * s);
    const g = c.getContext("2d")!;
    g.scale(s, s); g.drawImage(img, 0, 0, w, h);
    return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("PNG fehlgeschlagen"))), "image/png"));
  } finally { URL.revokeObjectURL(url); }
}
async function doExport(kind: string): Promise<void> {
  const light = ($("sm-exp-light") as HTMLInputElement).checked;
  const th = light ? LIGHT : DARK;
  const base = fileName(doc, "").replace(/\.$/, "");
  const view = VIEWS.find((v) => v.id === doc.view)!.label.toLowerCase();
  session.exported = true;
  try {
    if (kind === "txt") { download(`${base}-gliederung.txt`, new Blob([toOutline(doc.root)], { type: "text/plain;charset=utf-8" })); toast("Gliederung gespeichert."); }
    else if (kind === "csv") {
      if (!tasks(doc.root).length) { toast("Noch keine Aufgaben – markiere Themen rechts unter „Als Aufgabe“.", true); return; }
      download(`${base}-aufgaben.csv`, new Blob(["﻿" + tasksCsv(doc.root)], { type: "text/csv;charset=utf-8" })); toast("Aufgabenliste als CSV gespeichert.");
    } else {
      const lay = exportLayout();
      const s = standaloneSvg(lay, byId(), th, numbering(shownRoot()));
      if (kind === "svg") { download(`${base}-${view}.svg`, new Blob([s.svg], { type: "image/svg+xml" })); toast("SVG gespeichert."); }
      else if (kind === "png") { download(`${base}-${view}.png`, await svgToPng(s.svg, s.w, s.h)); toast("PNG gespeichert."); }
      else if (kind === "pdf") {
        await loadPdf();
        const png = await svgToPng(s.svg, s.w, s.h, 2.5);
        const data = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(png); });
        const landscape = s.w >= s.h;
        const big = Math.max(s.w, s.h) > 1700;
        const pdf = new jsPDF({ orientation: landscape ? "landscape" : "portrait", unit: "mm", format: big ? "a3" : "a4" });
        const pw = pdf.internal.pageSize.getWidth(), ph = pdf.internal.pageSize.getHeight();
        const m = 12;
        pdf.setFont("helvetica", "bold"); pdf.setFontSize(14); pdf.setTextColor(30, 32, 37);
        pdf.text(doc.root.text || "Mindmap", m, m + 4);
        pdf.setFont("helvetica", "normal"); pdf.setFontSize(9); pdf.setTextColor(100, 106, 114);
        pdf.text(`${VIEWS.find((v) => v.id === doc.view)!.label} · Stand ${new Date().toLocaleDateString("de-DE")}`, m, m + 9);
        pdf.text("Erstellt mit bkbCAD X", pw - m, ph - 6, { align: "right" });
        const aw = pw - m * 2, ah = ph - m * 2 - 14;
        const k = Math.min(aw / s.w, ah / s.h);
        pdf.addImage(data, "PNG", m + (aw - s.w * k) / 2, m + 13 + (ah - s.h * k) / 2, s.w * k, s.h * k);
        pdf.save(`${base}-${view}.pdf`);
        toast("PDF gespeichert.");
      }
    }
  } catch (err) { toast(`Export fehlgeschlagen: ${(err as Error).message}`, true); }
  panelKey = ""; renderPanel();
}

/* ---------- Aufgabenliste ---------- */
function openTasks(): void {
  const body = $("sm-tasks-body");
  body.replaceChildren();
  const all = tasks(doc.root), nums = numbering(doc.root);
  if (!all.length) body.append(h("p", { class: "help", text: "Noch keine Aufgaben. Markiere ein Thema und wähle rechts „Als Aufgabe“ einen Status – oder drücke oben „Aufgabe“." }));
  else {
    const tb = h("table", { class: "sm-task-table" });
    tb.append(h("thead", {}, h("tr", {}, ...["Nr.", "Aufgabe", "Ast", "Status", "Beginn", "Ende", "Verantwortlich"].map((x) => h("th", { text: x })))));
    const tbody = h("tbody");
    for (const { t, path } of all) {
      const tr = h("tr", { "data-id": t.id });
      tr.append(h("td", { text: nums.get(t.id) ?? "" }), h("td", { text: t.text }), h("td", { text: path.slice(1).join(" › ") || "–" }),
        h("td", {}, h("span", { class: `sm-chip st-${t.status}`, text: STATUS_LABEL[t.status as Exclude<Status, "">] })),
        h("td", { text: t.start ? fmtDate(t.start) : "offen", class: t.start ? "" : "sm-open" }), h("td", { text: t.end ? fmtDate(t.end) : "offen", class: t.end ? "" : "sm-open" }), h("td", { text: t.owner || "offen", class: t.owner ? "" : "sm-open" }));
      tr.addEventListener("click", () => { ($("sm-tasks-dialog") as HTMLDialogElement).close(); select(t.id); keepVisible(t.id); });
      tbody.append(tr);
    }
    tb.append(tbody);
    body.append(tb, h("p", { class: "help", text: "„offen“ heißt: nicht eingetragen. Zeile antippen springt zum Thema." }));
  }
  ($("sm-tasks-dialog") as HTMLDialogElement).showModal();
}

/* ---------- Knöpfe verbinden ---------- */
applyIcons(document);
setupRibbon();
setupCommandSearch($("cmd-search") as HTMLInputElement, $("cmd-results") as HTMLUListElement);
$("sm-undo").addEventListener("click", undo);
$("sm-redo").addEventListener("click", redo);
$("sm-new").addEventListener("click", () => openNewDialog());
$("sm-open").addEventListener("click", () => $("sm-file").click());
$("sm-file").addEventListener("change", async () => {
  const inp = $("sm-file") as HTMLInputElement;
  const file = inp.files?.[0]; inp.value = "";
  if (!file) return;
  // im Raum: nicht ersetzen, sondern zum Einfügen vorschlagen – die anderen stimmen ab
  if (live.session) { try { const t = await file.text(); parse(t); void live.propose(file.name, t); } catch (err) { toast(`Datei konnte nicht geöffnet werden: ${(err as Error).message}`, true); } return; }
  try { load(parse(await file.text()), `„${file.name}“ geöffnet.`); } catch (err) { toast(`Datei konnte nicht geöffnet werden: ${(err as Error).message}`, true); }
});
$("sm-save").addEventListener("click", save);
setupShare({
  what: "die Mindmap", button: $("sm-share"), fileInput: $("sm-file") as HTMLInputElement,
  getFile: () => ({ name: fileName(doc, "mindmap.json"), text: serialize(doc) }),
  save, toast,
  merge: {
    has: () => count(doc.root) > 1,
    label: "Zusammenführen",
    note: "Zusammenführen: Gleiche Äste werden erkannt und nicht doppelt angelegt, Neues hängt sich an die passende Stelle (grün markiert). Von deiner Mindmap wird nichts gelöscht.",
    run: (text) => {
      const r = mergeDocs(doc, parse(text));
      undoStack.push(snapshot());
      doc = r.doc;
      autosave(); render(false); fit(false);
      toast(r.added ? `Zusammengeführt: ${r.added} ${r.added === 1 ? "neuer Ast" : "neue Äste"} (${document.body.classList.contains("share-previewing") ? "gelb" : "grün"})${r.notes ? `, ${r.notes} abweichende Angaben als Notiz` : ""}. Rückgängig geht mit Strg+Z.` : "Nichts Neues – alle Äste aus dem Link gab es schon.");
    },
  },
});
/* ---------- Gemeinsam bearbeiten (Live-Raum) ---------- */
const liveBtn = $("sm-live");
liveBtn.hidden = !liveOn();
liveBtn.addEventListener("click", () => { liveHelp = true; panelKey = ""; renderPanel(); });
const live = setupLive({
  kind: "mindmap", what: "dieser Mindmap", button: liveBtn, toast,
  words: { the: "Die Mindmap", own: "deine eigene Mindmap", intoOwn: "deine eigene Mindmap", invite: "zur gemeinsamen Mindmap", unit: ["Thema", "Themen"] },
  adapter: {
    flatten: () => flattenDoc(doc),
    title: () => doc.root.text,
    show: (entries, mark) => {
      const old = new Map<string, Topic>(); walk(doc.root, (t) => old.set(t.id, t));
      const d = buildDoc(entries, doc.view, (id) => ({ ...(old.get(id)?.collapsed ? { collapsed: true } : {}), ...(mark?.has(id) ? { fresh: true } : {}) }));
      if (!d) return;
      // vorhandene Themen weiterverwenden: offene Eingabefelder hängen an ihnen, sonst ginge gerade Getipptes verloren
      const adopt = (n: Topic): Topic => {
        const kids = n.children.map(adopt), o = old.get(n.id) as Record<string, unknown> | undefined;
        if (!o) { n.children = kids; return n; }
        for (const k of Object.keys(o)) delete o[k];
        return Object.assign(o, n, { children: kids }) as unknown as Topic;
      };
      d.root = adopt(d.root);
      doc = d;
      // fremde Änderungen: alte Rückgängig-Schritte passen nicht mehr
      undoStack.length = 0; redoStack.length = 0; pendingBefore = null;
      if (!selected || !find(doc.root, selected)) selected = doc.root.id;
      if (focusId && !find(doc.root, focusId)) focusId = null;
      render(false);
    },
  },
  enter: () => {
    stopEdit(true); liveHelp = true; panelKey = "";
    try { localStorage.setItem(AUTOSAVE_KEY, serialize(doc)); } catch { /* egal */ }
    undoStack.length = 0; redoStack.length = 0;
    ($("sm-new-dialog") as HTMLDialogElement).close();
    requestAnimationFrame(() => fit(false));
  },
  leave: () => {
    guestsFor(null);
    stopEdit(false); liveHelp = false;
    let own: StrukturDoc | null = null;
    try { const t = localStorage.getItem(AUTOSAVE_KEY); if (t) own = parse(t); } catch { /* defekt */ }
    doc = own ?? emptyDoc(); selected = doc.root.id; focusId = null;
    undoStack.length = 0; redoStack.length = 0;
    render(false); fit(false);
  },
  lock: (ro) => {
    if (readOnly === ro) return;
    readOnly = ro; document.body.classList.toggle("live-readonly", ro);
    if (ro) stopEdit(false);
    renderRibbon();
  },
  merge: {
    unit: ["neuer Ast", "neue Äste"],
    preview: (text) => {
      let r; try { r = mergeDocs(doc, parse(text)); } catch { return null; }
      doc = r.doc; render(false); return r.added;
    },
    apply: (text) => {
      let r; try { r = mergeDocs(doc, parse(text)); } catch { return null; }
      doc = r.doc; autosave(); render(false); return r.added;
    },
  },
  joined: (s) => {
    guestsFor(s);
    let told = false;
    const ui = s.onUi;
    s.onUi = (what, data) => {
      ui(what, data);
      if (what === "peers" || what === "rules") guests?.schedule();
      if (what !== "hello" || told || !guestMe()) return;
      told = true; panelKey = ""; render(false); fit(false);
      if (localStorage.getItem("bkbcadx.live.name")) toast(`Du siehst nur den Ast „${doc.root.text}“. Eigene Punkte kannst du anlegen und wieder löschen.`);
      else live.openDialog();
    };
  },
  peopleChanged: () => renderOutline(),
  guests: () => (guests?.all ?? []).map((g) => ({ id: g.id, name: g.name, at: find(doc.root, g.topic)?.text || "Ast" })),
  mergeOwn: (entries, title) => {
    const room = buildDoc(entries, doc.view);
    if (!room) return;
    const before = snapshot();
    const r = mergeDocs(doc, room);
    if (!r.added && !r.notes) { toast(`Nichts Neues – alles aus „${title}“ steht schon in deiner Mindmap.`); return; }
    doc = r.doc; readOnly = true; document.body.classList.add("share-previewing", "live-readonly");
    render(false); fit(false);
    const bar = h("div", { class: "share-preview", id: "live-take-bar", role: "alert" });
    const done = (take: boolean) => {
      bar.remove(); readOnly = false; document.body.classList.remove("share-previewing", "live-readonly");
      if (take) { undoStack.push(before); redoStack.length = 0; autosave(); toast(`Übernommen: ${r.added} ${r.added === 1 ? "neuer Ast" : "neue Äste"} aus „${title}“. Rückgängig geht mit Strg+Z.`); }
      else { doc = parse(before); toast("Abgebrochen – deine Mindmap ist wie vorher."); }
      render(false);
    };
    const ok = h("button", { type: "button", class: "primary", id: "live-take-ok", text: "Übernehmen" }), no = h("button", { type: "button", id: "live-take-no", text: "Abbrechen" });
    ok.addEventListener("click", () => done(true)); no.addEventListener("click", () => done(false));
    const t = h("span", {}); t.innerHTML = `Aus dem Raum „${title.replace(/[<>&]/g, "")}“ kämen <b>${r.added} ${r.added === 1 ? "neuer Ast" : "neue Äste"} (gelb)</b> in deine Mindmap.`;
    bar.append(t, ok, no); document.body.append(bar);
  },
  saveCopy: (entries) => {
    const d = buildDoc(entries, doc.view);
    if (!d) return;
    download(fileName(d, "mindmap.json"), new Blob([serialize(d)], { type: "application/json" }));
    toast("Kopie gespeichert – sie liegt in deinem Download-Ordner. Mit „Öffnen“ machst du sie zu deiner eigenen Mindmap.");
  },
});
livePeople = live.people;

/* ---------- Einen Ast für Gäste freigeben (nur Besitzer des Raums) ---------- */
let guests: GuestShares | null = null;
const canShare = (t: Topic): boolean => liveOn() && t !== doc.root && !readOnly && !doc.root.gr && (!live.session || live.session.role === "owner");
/** zum gerade offenen Raum gehört genau ein Abgleich mit den Gast-Räumen */
function guestsFor(s: LiveSession | null): void {
  if ((guests?.session ?? null) === s) return;
  guests?.stop(); guests = null;
  if (s) { guests = new GuestShares(s, toast); guests.onUi = () => { if (guestDlg.open) drawGuest(); live.guestsChanged(); }; }
}
const guestDlg = h("dialog", { id: "sm-guest-dialog", class: "sm-dialog live-dlg" }) as HTMLDialogElement;
document.body.append(guestDlg);
let guestTopic = "";
async function openGuest(id: string): Promise<void> {
  if (pendingBefore !== null) checkpoint();
  stopEdit(true);
  guestTopic = id; drawGuest(); if (!guestDlg.open) guestDlg.showModal();
}
function drawGuest(): void {
  const t = find(doc.root, guestTopic); if (!t) { guestDlg.close(); return; }
  const share = guests?.get(t.id), err = h("p", { class: "sm-dialog-warn", id: "sm-guest-err" }); err.hidden = true;
  const actions = h("div", { class: "dialog-actions live-actions" });
  const f = h("form", { method: "dialog" }, h("h2", { text: `Für Gast freigeben: ${t.text || "Ast"}` }),
    h("p", { class: "sm-dialog-sub", text: `Ein Gast sieht nur „${t.text}“ mit allem darunter, auch Notizen und Aufgaben – vom Rest der Mindmap nichts. Er legt eigene Punkte an und löscht nur seine eigenen. Bis zu ${MAX_GUESTS} Gäste gleichzeitig, zusätzlich zu den Personen im Raum.` }));
  if (share) {
    const n = guests!.guests(t.id);
    f.append(live.linkRow("Gast-Link", "Nur diesen Link an den Gast schicken.", live.linkUrl({ room: share.room, key: share.key, token: share.edit }), "sm-guest-link"),
      h("p", { class: "help", id: "sm-guest-who", text: n.length ? `Gerade da: ${n.map((p) => p.name).join(", ")}` : "Gerade ist kein Gast da." }),
      h("p", { class: "help", text: "Neue Punkte vom Gast erscheinen in deiner Mindmap, solange du sie offen hast. Warst du weg, kommen sie beim nächsten Öffnen dazu." }));
    const end = h("button", { type: "button", id: "sm-guest-end", class: "danger", text: "Freigabe beenden" });
    end.addEventListener("click", async () => {
      if (!confirm("Freigabe beenden? Der Gast-Link gilt dann nicht mehr. Was der Gast beigetragen hat, bleibt in deiner Mindmap.")) return;
      end.disabled = true;
      if (await guests?.end(t.id)) { guestDlg.close(); toast("Freigabe beendet. Der Gast-Link gilt nicht mehr."); } else { end.disabled = false; toast("Beenden ging nicht – Server nicht erreichbar.", true); }
    });
    actions.append(end);
  } else {
    if (!live.session) f.append(h("p", { class: "help", id: "sm-guest-room", text: "Deine Mindmap wird dafür als gemeinsamer Raum angelegt (verschlüsselt auf dem bkbCAD-X-Server). Du bist der Besitzer." }));
    const go = h("button", { type: "button", id: "sm-guest-go", class: "primary", text: "Freigeben und Link erzeugen" });
    go.addEventListener("click", async () => {
      go.disabled = true; go.textContent = "Lege Link an …"; err.hidden = true;
      try {
        if (!live.session) await live.create();
        guestsFor(live.session);
        if (!guests?.own) throw new Error("nur der Besitzer des Raums kann freigeben");
        for (let i = 0; i < 80 && !guests.session.online; i++) await new Promise((r) => setTimeout(r, 100));
        await guests.share(t.id); drawGuest();
      } catch (e) { err.textContent = `Freigeben ging nicht: ${(e as Error).message}.`; err.hidden = false; go.disabled = false; go.textContent = "Freigeben und Link erzeugen"; }
    });
    actions.append(go);
  }
  actions.append(h("button", { value: "cancel", text: "Schließen" }));
  f.append(err, actions);
  guestDlg.replaceChildren(f);
}
$("sm-guest").addEventListener("click", () => { if (selected && canShare(find(doc.root, selected)!)) void openGuest(selected); });
const sweep = () => void sweepShares(live.name());
window.addEventListener("live-room-gone", sweep); window.addEventListener("live-room-forgotten", sweep);
window.setTimeout(sweep, 3000);
$("sm-add-child").addEventListener("click", () => addChildTo(selected ?? doc.root.id));
$("sm-add-sibling").addEventListener("click", () => selected && addSiblingTo(selected));
$("sm-delete").addEventListener("click", deleteSelected);
$("sm-paste").addEventListener("click", () => {
  const p = find(doc.root, selected ?? doc.root.id) ?? doc.root;
  $("sm-paste-target").textContent = `Wird eingefügt unter: „${p.text}“`;
  ($("sm-paste-text") as HTMLTextAreaElement).value = "";
  ($("sm-paste-dialog") as HTMLDialogElement).showModal();
});
($("sm-paste-dialog") as HTMLDialogElement).addEventListener("close", () => {
  const d = $("sm-paste-dialog") as HTMLDialogElement;
  if (d.returnValue === "ok") insertList(($("sm-paste-text") as HTMLTextAreaElement).value, selected ?? doc.root.id);
});
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-view]")) b.addEventListener("click", () => setView(b.dataset.view as ViewKind));
$("sm-focus").addEventListener("click", toggleFocus);
$("sm-expand").addEventListener("click", () => commit(() => walk(doc.root, (t) => { delete t.collapsed; })));
$("sm-task").addEventListener("click", toggleTask);
$("sm-person").addEventListener("click", person);
$("sm-team").addEventListener("click", () => { helpFor = "team"; panelKey = ""; renderPanel(); void openBoard({ oeffne: (map, topic) => void konto?.goTo(map, topic), fehler: (s) => toast(s, true), ticked: () => void konto?.sync() }); });
onTeam((l) => { teamList = l; setPeople(l); $("sm-team").hidden = false; render(false); });
if (reachable()) void teamNow().catch(() => { /* ohne „Mein Betrieb“ bleibt der Knopf weg */ });
$("sm-tasks").addEventListener("click", openTasks);
$("sm-tasks-csv").addEventListener("click", () => doExport("csv"));
$("sm-export").addEventListener("click", () => {
  $("sm-export-sub").textContent = `Aktuelle Ansicht: ${VIEWS.find((v) => v.id === doc.view)!.label}${focusId ? " (nur der fokussierte Ast)" : ""}. Die Datei wird nur auf diesem Gerät gespeichert.`;
  ($("sm-export-dialog") as HTMLDialogElement).showModal();
});
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-exp]")) b.addEventListener("click", () => doExport(b.dataset.exp!));
for (const [id, fn] of [["sm-zoom-in", () => zoomAt(1.2)], ["sm-z-in", () => zoomAt(1.2)], ["sm-zoom-out", () => zoomAt(1 / 1.2)], ["sm-z-out", () => zoomAt(1 / 1.2)], ["sm-fit", () => fit(true)], ["sm-z-fit", () => fit(true)]] as const) $(id).addEventListener("click", fn);
$("sm-browser-toggle").addEventListener("click", () => { const on = document.body.classList.toggle("browser-hidden"); $("sm-browser-toggle").setAttribute("aria-pressed", String(!on)); });
setupPanelToggle($("sm-panel-toggle") as HTMLButtonElement);

// Nach einem Klick im Menüband zurück zur Zeichenfläche, damit Tab/Enter sofort wirken
document.querySelector(".bkb-bar")!.addEventListener("click", (e) => { const b = (e.target as Element).closest("button.rb"); if (b && !document.querySelector("dialog[open]")) setTimeout(() => { if (document.activeElement === b) host.focus({ preventScroll: true }); }, 0); });

/* ---------- Start ---------- */
svg.insertAdjacentHTML("afterbegin", defs());
let restored = false;
try {
  const s = localStorage.getItem(AUTOSAVE_KEY);
  if (s) { doc = parse(s); restored = true; }
} catch { /* defekt: neu beginnen */ }
selected = doc.root.id;
render(false);
requestAnimationFrame(() => fit(false));
if (restored && location.hash === "#roadmap" && doc.view !== "roadmap") setView("roadmap"); // von der Roadmap auf der Startseite
if (!restored && !(liveOn() && /[#&]live=/.test(location.hash))) openNewDialog(true);
// in einem anderen Bereich abgehakt (anderer Tab): Stand übernehmen
window.addEventListener("storage", (e) => {
  if (e.key !== AUTOSAVE_KEY || !e.newValue || live.session) return;
  try { doc = parse(e.newValue); render(false); konto?.changed(); } catch { /* ignorieren */ }
});
konto = setupMapSync({
  doc: () => doc, busy: () => !!live.session || !!editing || !!dragging || pendingBefore !== null, save, toast, button: $("sm-konto") as HTMLButtonElement,
  newMap: () => openNewDialog(), help: () => { helpFor = "konto"; panelKey = ""; renderPanel(); },
  open: (d, name) => load(d, `„${name}“ geöffnet.`),
  show: (id) => { if (!find(doc.root, id)) return; focusId = null; for (const p of pathTo(doc.root, id).slice(0, -1)) delete p.collapsed; select(id); render(false); keepVisible(id); },
  take: (d) => {
    doc = d; undoStack.length = 0; redoStack.length = 0;
    if (!selected || !find(doc.root, selected)) selected = doc.root.id;
    if (focusId && !find(doc.root, focusId)) focusId = null;
    try { localStorage.setItem(AUTOSAVE_KEY, serialize(doc)); } catch { /* privates Fenster */ }
    render(false);
  },
});

// Testzugang (nur lesend/steuernd, keine Daten nach außen)
(window as unknown as { __sm: unknown }).__sm = {
  get doc() { return doc; }, get layout() { return L; }, get selected() { return selected; }, get vp() { return { ...vpState }; },
  get undoDepth() { return undoStack.length; }, get live() { return live.session; }, get readOnly() { return readOnly; }, select, setView, undo, redo, fit, load: (json: string) => load(parse(json)), insertList, addChildTo,
  findText: (s: string) => { let id: string | null = null; walk(doc.root, (t) => { if (!id && t.text === s) id = t.id; }); return id; },
  screenOf: (id: string) => { const n = L?.nodes.get(id); if (!n) return null; const r = host.getBoundingClientRect(); const p = toScreen(n.x, n.y); return { x: r.left + p.x, y: r.top + p.y }; },
};

countVisit("mindmap");
