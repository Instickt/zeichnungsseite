/**
 * bkbCAD X auf Handy und Tablet (html.m, wird im <head> gesetzt).
 * Gleiche Seite, eigene Bedienung für Finger:
 *  - Kopfleiste: Menü (Bereiche, Suche, Rechtliches), Titel, Rückgängig/Wiederholen, Baum, Infos
 *  - Werkzeug-Dock unten: alle Befehle des Menübands als wischbare Leiste, Gruppen als Sprungmarken
 *  - Baum und Eigenschaften/Hilfe als Leisten, die von unten hereinkommen (Tablet: seitlich)
 *  - Auswahllisten und Zahlenfelder mit Drehrad
 * Die Desktop-Ansicht bleibt unverändert. Kein Umschalten: Handy/Tablet bekommt immer diese Ansicht, der PC immer die Desktop-Ansicht.
 */
import { icon } from "../icons";
import { numericValue, openNumberWheel, openSelectWheel } from "./wheel";
import { setupDiag } from "./diag";
import "./mobile.css";
import { installMeetBadge } from "../besprechung/aktiv";
import "../animPause";

/** Rückgängig/Wiederholen der jeweiligen Seite (2D/3D, Leitungsplanung, Baugruppen, Mindmap) */
const UNDO_IDS = ["btn-undo", "pl-undo", "asm-undo", "sm-undo"];
const REDO_IDS = ["btn-redo", "pl-redo", "asm-redo", "sm-redo"];
const firstEl = (ids: string[]) => ids.map((i) => document.getElementById(i) as HTMLButtonElement | null).find((x) => !!x) ?? null;

export const isMobileUI = (): boolean => document.documentElement.classList.contains("m");

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "text") e.textContent = v;
    else if (k === "html") e.innerHTML = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids);
  return e;
};

const MENU_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
const CLOSE_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const AREA_ICONS: Record<string, string> = { "area-home": "logo", "area-2d": "sheet", "area-3d": "cube", "area-asm": "assembly", "area-plan": "pipe", "area-struktur": "mindmap", "area-cooling": "snow", "area-meet": "meet", "area-profil": "profile" };

/* ---------------- Kopfleiste und Menü ---------------- */

function areaName(): string {
  const cur = document.querySelector<HTMLAnchorElement>(".areas .area[aria-current='page']");
  return cur?.textContent?.replace(/[❄]/g, "").trim() || "bkbCAD X";
}

function buildDrawer(): { open: () => void } {
  const back = h("div", { class: "m-drawer-back" });
  const panel = h("nav", { class: "m-drawer", "aria-label": "Menü" });
  const head = h("div", { class: "m-drawer-head" });
  const brand = h("span", { class: "m-drawer-brand" }, icon("logo", 22), h("b", { text: "bkbCAD X" }));
  const x = h("button", { type: "button", class: "m-icon-btn", "aria-label": "Menü schließen", html: CLOSE_SVG });
  head.append(brand, x);
  panel.append(head);
  // Befehlssuche: das vorhandene Suchfeld wandert ins Menü (gleiche Funktion)
  const search = document.querySelector<HTMLElement>(".bkb-titlebar .bkb-search");
  if (search) panel.append(h("div", { class: "m-drawer-search" }, search));
  panel.append(h("p", { class: "m-drawer-cap", text: "Bereiche" }));
  const list = h("div", { class: "m-drawer-areas" });
  for (const a of document.querySelectorAll<HTMLElement>(".bkb-titlebar .area")) {
    if (a.getAttribute("aria-disabled") === "true") {
      // angekündigter Bereich: sichtbar, aber noch nicht zu öffnen
      const soon = h("button", { type: "button", class: "m-area m-area-soon", "data-area": a.id }, icon(AREA_ICONS[a.id] ?? "folder", 22), h("span", { text: a.firstChild?.textContent?.trim() ?? "" }), h("em", { text: a.querySelector("em")?.textContent ?? "" }));
      soon.disabled = true;
      list.append(soon);
      continue;
    }
    const item = h("button", { type: "button", class: "m-area" + (a.getAttribute("aria-current") === "page" ? " is-on" : "") });
    item.append(icon(AREA_ICONS[a.id] ?? "folder", 22), h("span", { text: a.textContent?.replace(/[❄]/g, "").trim() ?? "" }));
    item.addEventListener("click", () => { close(); a.click(); });
    list.append(item);
    new MutationObserver(() => item.classList.toggle("is-on", a.getAttribute("aria-current") === "page")).observe(a, { attributes: true, attributeFilter: ["aria-current"] });
  }
  panel.append(list);
  // Weg für Lieferanten; wer selbst über einen Lieferanten kommt (html.px), sieht ihn nie
  if (!document.documentElement.classList.contains("px")) panel.append(h("a", { class: "m-drawer-lief", href: "./lieferanten-angebot.html" }, h("b", { text: "Für Lieferanten" }), h("span", { text: "Dieser Planer mit deinem Logo" })));
  // Rechtliches und Datenschutz aus der Statusleiste
  const legal = h("div", { class: "m-drawer-legal" });
  const priv = document.querySelector(".statusbar .privacy, .home-foot");
  for (const a of document.querySelectorAll<HTMLAnchorElement | HTMLButtonElement>(".statusbar a, .statusbar .privacy button, .home-foot a:not([href*=lieferanten])")) {
    const b = h("button", { type: "button", text: a.textContent?.trim() ?? "" });
    b.addEventListener("click", () => { close(); a.click(); });
    legal.append(b);
  }
  if (legal.childElementCount) panel.append(legal);
  const note = priv?.firstChild?.textContent?.trim();
  panel.append(h("p", { class: "m-drawer-note", text: note && note.length < 140 ? note.replace(/·\s*$/, "") : "Ohne Anmeldung · Daten bleiben auf diesem Gerät · Keine Werbe-Cookies" }));
  document.body.append(back, panel);
  const close = () => { document.documentElement.classList.remove("m-drawer-open"); };
  back.addEventListener("click", close);
  x.addEventListener("click", close);
  // nach links wischen schließt
  let sx = 0, sy = 0;
  panel.addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  panel.addEventListener("touchend", (e) => { const t = e.changedTouches[0]; if (sx - t.clientX > 60 && Math.abs(t.clientY - sy) < 50) close(); }, { passive: true });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  return { open: () => document.documentElement.classList.add("m-drawer-open") };
}

function forward(btn: HTMLButtonElement, target: HTMLButtonElement | null): void {
  if (!target) { btn.hidden = true; return; }
  btn.addEventListener("click", () => target.click());
  const sync = () => { btn.disabled = target.disabled; };
  new MutationObserver(sync).observe(target, { attributes: true, attributeFilter: ["disabled"] });
  sync();
}

/* ---------------- Leisten (Baum / Infos) ---------------- */

type SheetKind = "tree" | "info";
const TREE = ["#model-browser", "#asm-tree", "#sm-outline", "#kl-outline", "#ws3d .w3-left"];
const INFO = ["main > aside.panel", "#kl-result", "#ws3d .w3-right"];

function inOpen3d(el: Element): boolean { return !!el.closest("#ws3d"); }
function ws3dOpen(): boolean { const w = document.getElementById("ws3d"); return !!w && !w.hidden; }

function tagSheets(): void {
  for (const sel of [...TREE, ...INFO]) document.querySelector(sel)?.classList.add("m-sheet");
}

function candidate(kind: SheetKind): HTMLElement | null {
  tagSheets();
  for (const sel of kind === "tree" ? TREE : INFO) {
    const el = document.querySelector<HTMLElement>(sel);
    if (!el) continue;
    if (inOpen3d(el) !== ws3dOpen()) continue;
    return el;
  }
  return null;
}

const SHEET_TITLES: Record<string, string> = {
  "model-browser": "Modellbrowser", "asm-tree": "Baugruppenbaum", "sm-outline": "Gliederung", "kl-outline": "Gliederung",
  "kl-result": "Ergebnis", "panel": "Eigenschaften & Hilfe", "pl-panel": "Eigenschaften & Hilfe", "asm-panel": "Eigenschaften & Hilfe", "sm-panel": "Eigenschaften & Hilfe",
};

function sheetTitle(kind: SheetKind, el: HTMLElement): string {
  if (el.classList.contains("w3-left")) return "Konstruktionsbaum";
  if (el.classList.contains("w3-right")) return "Hilfe & Eigenschaften";
  return SHEET_TITLES[el.id] ?? (kind === "tree" ? "Übersicht" : "Eigenschaften & Hilfe");
}

function setupSheets(treeBtn: HTMLButtonElement, infoBtn: HTMLButtonElement): (k: SheetKind | null) => void {
  const root = document.documentElement;
  const grab = h("div", { class: "m-grab", role: "toolbar", "aria-label": "Leiste" });
  const handle = h("span", { class: "m-grab-handle", "aria-hidden": "true" });
  const title = h("strong", { class: "m-grab-title" });
  const size = h("button", { type: "button", class: "m-icon-btn m-grab-size", "aria-label": "Leiste größer oder kleiner" });
  const x = h("button", { type: "button", class: "m-icon-btn", "aria-label": "Leiste schließen", html: CLOSE_SVG });
  grab.append(handle, title, size, x);
  document.body.append(grab);
  tagSheets();
  let tt = 0;
  new MutationObserver(() => { clearTimeout(tt); tt = window.setTimeout(tagSheets, 50); }).observe(document.querySelector("main") ?? document.body, { childList: true, subtree: true });

  let open: SheetKind | null = null;
  let el: HTMLElement | null = null;
  let full = false;
  const avail = () => window.innerHeight - (parseFloat(getComputedStyle(root).getPropertyValue("--m-top-h")) || 52) - (parseFloat(getComputedStyle(root).getPropertyValue("--m-dock-h")) || 110);
  const setH = (px: number) => root.style.setProperty("--m-sheet-h", `${Math.round(px)}px`);
  const snap = () => setH(full ? avail() - 8 : Math.min(avail() - 8, Math.max(220, avail() * 0.5)));
  size.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 14 5-5 5 5"/></svg>';
  const set = (k: SheetKind | null) => {
    el?.classList.remove("m-sheet-open");
    el = k ? candidate(k) : null;
    open = el ? k : null;
    root.dataset.mSheet = open ?? "";
    root.classList.toggle("m-sheet-shown", !!open);
    treeBtn.setAttribute("aria-pressed", String(open === "tree"));
    infoBtn.setAttribute("aria-pressed", String(open === "info"));
    if (!el || !open) return;
    grab.dataset.side = open === "tree" ? "left" : "right";
    title.textContent = sheetTitle(open, el);
    el.classList.add("m-sheet-open");
    snap();
  };
  treeBtn.addEventListener("click", () => set(open === "tree" ? null : "tree"));
  infoBtn.addEventListener("click", () => set(open === "info" ? null : "info"));
  x.addEventListener("click", () => set(null));
  size.addEventListener("click", () => { full = !full; grab.classList.toggle("is-full", full); snap(); });
  // Ziehen am Griff: Höhe frei, beim Loslassen einrasten (halb / ganz / zu)
  let drag: { y: number; h: number } | null = null;
  grab.addEventListener("pointerdown", (e) => {
    if ((e.target as Element).closest("button") || matchMedia("(min-width: 760px)").matches) return;
    drag = { y: e.clientY, h: parseFloat(root.style.getPropertyValue("--m-sheet-h")) || avail() / 2 };
    grab.setPointerCapture(e.pointerId);
    root.classList.add("m-sheet-drag");
  });
  grab.addEventListener("pointermove", (e) => { if (drag) setH(Math.max(60, Math.min(avail() - 8, drag.h + drag.y - e.clientY))); });
  const end = () => {
    if (!drag) return;
    root.classList.remove("m-sheet-drag");
    const hNow = parseFloat(root.style.getPropertyValue("--m-sheet-h"));
    drag = null;
    if (hNow < 150) { set(null); return; }
    full = hNow > avail() * 0.72;
    grab.classList.toggle("is-full", full);
    snap();
  };
  grab.addEventListener("pointerup", end);
  grab.addEventListener("pointercancel", end);
  window.addEventListener("resize", () => { if (open) snap(); });
  // 2D ↔ 3D gewechselt: passende Leiste zeigen
  const ws = document.getElementById("ws3d");
  if (ws) new MutationObserver(() => { if (open) set(open); }).observe(ws, { attributes: true, attributeFilter: ["hidden"] });
  return set;
}

/* ---------------- Werkzeug-Dock ---------------- */

function setupDock(ribbon: HTMLElement): void {
  const bar = ribbon.querySelector<HTMLElement>(".bkb-bar");
  if (!bar) return;
  // Zoom, Einpassen, Raster, Einrasten, Einheit: nicht auf der Fläche, sondern als Gruppe „Ansicht“ im Dock
  // (immer da, egal welches Register gewählt ist)
  const vb = document.querySelector<HTMLElement>(".canvas-host > .view-bar, .bkb-tabs > .view-bar");
  if (vb) {
    const grp = h("div", { class: "bkb-group m-viewgroup", role: "group", "aria-label": "Zoom und Raster" });
    for (const g of vb.querySelectorAll<HTMLElement>(":scope > .group")) grp.append(g);
    grp.append(h("span", { class: "bkb-label", text: "Zoom & Raster" }));
    bar.append(grp);
    vb.remove();
  }
  // Rückgängig / Wiederholen ganz vorn in der Leiste (immer da)
  const ut = firstEl(UNDO_IDS), rt = firstEl(REDO_IDS);
  if (ut) {
    const grp = h("div", { class: "bkb-group m-undogroup", role: "group", "aria-label": "Rückgängig" });
    const row = h("div", { class: "group" });
    const mk = (target: HTMLButtonElement, ic: string, label: string, id: string) => {
      const b = h("button", { type: "button", class: "rb", id, title: label }, icon(ic, 22), h("span", { text: label }));
      forward(b, target);
      row.append(b);
    };
    mk(ut, "undo", "Rückgängig", "m-dock-undo");
    if (rt) mk(rt, "redo", "Wiederholen", "m-dock-redo");
    grp.append(row, h("span", { class: "bkb-label", text: "Rückgängig" }));
    bar.prepend(grp);
  }
  const chips = h("div", { class: "m-chips", role: "tablist", "aria-label": "Gruppen" });
  ribbon.prepend(chips);
  const visible = (el: HTMLElement) => !el.hidden && getComputedStyle(el).display !== "none";
  const tabs = () => [...ribbon.querySelectorAll<HTMLButtonElement>(".bkb-tabs [data-ribbon]")].filter(visible);
  const groups = () => [...bar.querySelectorAll<HTMLElement>(":scope > .bkb-group:not(.kl-status-group)")].filter(visible);
  let chipFor = new Map<HTMLElement, HTMLButtonElement>();
  const render = () => {
    const ts = tabs();
    const cur = ts.find((t) => t.getAttribute("aria-selected") === "true") ?? ts[0];
    const kids: HTMLElement[] = [];
    if (ts.length > 1 && cur) {
      // Register (Start / Ansicht …) als Drehrad – wie eine iPhone-Auswahl
      const sel = h("select", { class: "m-tabsel", "aria-label": "Register im Menüband" });
      for (const t of ts) sel.append(h("option", { value: t.dataset.ribbon!, text: t.textContent!.trim() }));
      sel.value = cur.dataset.ribbon!;
      sel.addEventListener("change", () => { ts.find((t) => t.dataset.ribbon === sel.value)?.click(); bar.scrollLeft = 0; render(); });
      const wrap = h("label", { class: "m-chip m-tabchip" }, h("span", { text: cur.textContent!.trim() }), h("span", { class: "m-caret", "aria-hidden": "true", text: "▾" }), sel);
      kids.push(wrap);
    }
    chipFor = new Map();
    for (const g of groups()) {
      const name = g.querySelector(".bkb-label")?.textContent?.trim() || g.getAttribute("aria-label") || "";
      if (!name) continue;
      const c = h("button", { type: "button", class: "m-chip", role: "tab", text: name });
      c.addEventListener("click", () => {
        bar.scrollTo({ left: g.offsetLeft - bar.offsetLeft - 6, behavior: "smooth" });
      });
      chipFor.set(g, c);
      kids.push(c);
    }
    chips.replaceChildren(...kids);
    mark();
  };
  const mark = () => {
    const left = bar.scrollLeft + 24;
    let best: HTMLElement | null = null;
    for (const g of chipFor.keys()) if (g.offsetLeft - bar.offsetLeft <= left) best = g;
    best ??= [...chipFor.keys()][0] ?? null;
    if (bar.scrollLeft + bar.clientWidth >= bar.scrollWidth - 4) best = [...chipFor.keys()].pop() ?? best;
    for (const [g, c] of chipFor) {
      const on = g === best;
      if (on !== c.classList.contains("on")) { c.classList.toggle("on", on); c.setAttribute("aria-selected", String(on)); if (on) showChip(c); }
    }
  };
  // Nur die Chip-Zeile selbst nachführen – kein scrollIntoView, das würde den Schwung der Leiste abbrechen
  const showChip = (c: HTMLElement) => {
    const l = c.offsetLeft - chips.offsetLeft, r = l + c.offsetWidth;
    if (l < chips.scrollLeft) chips.scrollLeft = Math.max(0, l - 8);
    else if (r > chips.scrollLeft + chips.clientWidth) chips.scrollLeft = r - chips.clientWidth + 8;
  };
  let raf = 0;
  bar.addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; mark(); }); }, { passive: true });
  let t = 0;
  // derselbe Wert noch einmal gesetzt (z. B. bei jedem Neuzeichnen): nichts zu tun
  const same = (m: MutationRecord) => (m.target as Element).getAttribute(m.attributeName!) === m.oldValue;
  // Änderungen an den Chips selbst (z. B. Markierung beim Schieben) dürfen das Dock nicht neu aufbauen
  new MutationObserver((ms) => { if (ms.every((m) => chips.contains(m.target) || same(m))) return; clearTimeout(t); t = window.setTimeout(render, 30); }).observe(ribbon, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ["hidden", "aria-selected", "class"] });
  const bodyObs = new MutationObserver((ms) => { if (ms.every(same)) return; clearTimeout(t); t = window.setTimeout(render, 30); });
  bodyObs.observe(document.body, { attributes: true, attributeOldValue: true, attributeFilter: ["class"] });
  render();
  // Dock-Höhe für Leisten und Fenster
  new ResizeObserver(() => document.documentElement.style.setProperty("--m-dock-h", `${ribbon.offsetHeight}px`)).observe(ribbon);
}

/* ---------------- Drehrad für Auswahl und Zahlen ---------------- */

function eligibleInput(t: EventTarget | null): HTMLInputElement | HTMLSelectElement | null {
  const el = (t as Element | null)?.closest?.("select, input") as HTMLInputElement | HTMLSelectElement | null;
  if (!el || el.disabled || el.closest(".m-picker-wrap, [data-m-native]")) return null;
  if (el instanceof HTMLSelectElement) return el.multiple || el.size > 1 ? null : el;
  if ((el as HTMLInputElement).readOnly) return null;
  const im = el.dataset.mIm || el.getAttribute("inputmode");
  if (el.type !== "number" && !(el.type === "text" && (im === "decimal" || im === "numeric"))) return null;
  if (el.dataset.mTyping) return null;
  return numericValue(el as HTMLInputElement) ? el : null;
}

function setupPickers(): void {
  // Tippen im Drehrad zählt nicht als „daneben getippt“ (sonst schließen sich Fenster wie „Wie hoch?“)
  for (const t of ["pointerdown", "mousedown", "touchstart"]) {
    window.addEventListener(t, (e) => { if ((e.target as Element | null)?.closest?.(".m-picker-wrap")) e.stopPropagation(); }, true);
  }
  let down: { el: HTMLElement; x: number; y: number } | null = null;
  let last = 0;
  const open = (el: HTMLInputElement | HTMLSelectElement) => {
    if (Date.now() - last < 450) return;
    last = Date.now();
    if (el instanceof HTMLSelectElement) openSelectWheel(el);
    else openNumberWheel(el, () => {
      // „Eintippen“: Tastatur für dieses Feld, bis es verlassen wird
      el.dataset.mTyping = "1";
      el.setAttribute("inputmode", el.dataset.mIm || "decimal");
      el.focus();
      try { el.select(); } catch { /* egal */ }
      el.addEventListener("blur", () => { delete el.dataset.mTyping; quiet(el); }, { once: true });
    });
  };
  // Zahlenfelder: keine Bildschirmtastatur beim Antippen (die kommt nur über „Eintippen“)
  const quiet = (el: HTMLInputElement) => {
    if (el.dataset.mTyping) return;
    const im = el.getAttribute("inputmode");
    if (im && im !== "none") el.dataset.mIm = im;
    el.setAttribute("inputmode", "none");
  };
  document.addEventListener("pointerdown", (e) => {
    if (!isMobileUI()) return;
    const el = eligibleInput(e.target);
    if (!el) { down = null; return; }
    down = { el, x: e.clientX, y: e.clientY };
    if (el instanceof HTMLSelectElement) e.preventDefault();
    else quiet(el as HTMLInputElement);
  }, true);
  document.addEventListener("pointermove", (e) => { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) down = null; }, true);
  // Wischen (z. B. über die Leiste) ist kein Antippen: der Browser bricht den Zeiger dann ab
  document.addEventListener("pointercancel", () => { down = null; }, true);
  document.addEventListener("touchmove", (e) => { const t = e.touches[0]; if (down && t && Math.hypot(t.clientX - down.x, t.clientY - down.y) > 10) down = null; }, { capture: true, passive: true });
  document.addEventListener("mousedown", (e) => { if (isMobileUI() && eligibleInput(e.target) instanceof HTMLSelectElement) e.preventDefault(); }, true);
  document.addEventListener("touchend", (e) => {
    if (!down || !isMobileUI()) return;
    const el = eligibleInput(e.target);
    if (el && el === down.el) { e.preventDefault(); open(el); }
    down = null;
  }, { capture: true, passive: false });
  document.addEventListener("click", (e) => {
    if (!isMobileUI()) return;
    const el = eligibleInput(e.target);
    if (!el) return;
    e.preventDefault();
    open(el);
  }, true);
  // Tastatur-Bedienung (z. B. Tablet mit Tastatur): Leertaste/Enter auf Auswahlliste öffnet das Rad
  document.addEventListener("keydown", (e) => {
    if (!isMobileUI() || (e.key !== " " && e.key !== "Enter")) return;
    const el = eligibleInput(e.target);
    if (el instanceof HTMLSelectElement) { e.preventDefault(); open(el); }
  }, true);
}

/* ---------------- Fenster an der Arbeitsstelle im Blick halten ---------------- */

function keepFloatsVisible(): void {
  // kleine Fenster (Höhe, Muster, Maus-Menü …) werden auf dem Handy unten über dem Dock angezeigt (CSS);
  // die Tastatur schiebt sie mit nach oben.
  const vv = window.visualViewport;
  if (!vv) return;
  const upd = () => document.documentElement.style.setProperty("--m-kb", `${Math.max(0, window.innerHeight - vv.height - vv.offsetTop)}px`);
  vv.addEventListener("resize", upd);
  vv.addEventListener("scroll", upd);
}

/* ---------------- Start ---------------- */

function appShell(): void {
  const titlebar = document.querySelector<HTMLElement>(".bkb-titlebar");
  const ribbon = document.querySelector<HTMLElement>(".bkb-ribbon");
  const top = h("header", { class: "m-top" });
  const menu = h("button", { type: "button", class: "m-icon-btn", "aria-label": "Menü: Bereiche, Suche, Einstellungen", html: MENU_SVG });
  const title = h("div", { class: "m-title" });
  const tArea = h("b", { text: areaName() });
  const tDoc = h("small");
  title.append(tArea, tDoc);
  const undo = h("button", { type: "button", class: "m-icon-btn", "aria-label": "Rückgängig" }, icon("undo", 20));
  const redo = h("button", { type: "button", class: "m-icon-btn", "aria-label": "Wiederholen" }, icon("redo", 20));
  forward(undo, firstEl(UNDO_IDS));
  forward(redo, firstEl(REDO_IDS));
  const treeBtn = h("button", { type: "button", class: "m-icon-btn m-tree-btn", "aria-label": "Baum / Übersicht", "aria-pressed": "false" }, icon("tree", 21));
  const infoBtn = h("button", { type: "button", class: "m-icon-btn m-info-btn", "aria-label": "Eigenschaften und Hilfe", "aria-pressed": "false" }, icon("help", 21));
  top.append(menu, title, undo, redo, treeBtn, infoBtn);
  document.body.prepend(top);
  const doc = document.getElementById("doc-title");
  const syncTitle = () => {
    tArea.textContent = areaName();
    tDoc.textContent = (doc?.textContent ?? "").replace(/\s*—\s*.*$/, "").trim();
  };
  if (doc) new MutationObserver(syncTitle).observe(doc, { childList: true, characterData: true, subtree: true });
  if (titlebar) new MutationObserver(syncTitle).observe(titlebar, { subtree: true, attributes: true, attributeFilter: ["aria-current"] });
  syncTitle();
  const drawer = buildDrawer();
  menu.addEventListener("click", () => drawer.open());
  const sheet = setupSheets(treeBtn, infoBtn);
  if (!candidate("tree") && !document.getElementById("ws3d")) treeBtn.hidden = true;
  if (ribbon) setupDock(ribbon);
  new ResizeObserver(() => document.documentElement.style.setProperty("--m-top-h", `${top.offsetHeight}px`)).observe(top);
  // Hilfe-Leiste beim ersten Besuch einmal kurz zeigen? Nein – Platz zum Arbeiten geht vor. Der „?“-Knopf pulsiert einmal.
  infoBtn.classList.add("m-hello");
  setTimeout(() => infoBtn.classList.remove("m-hello"), 4200);
  // Kühllast: Ergebnis-Leiste statt Hilfe; nach „Berechnen“ geht sie von selbst auf
  if (document.getElementById("kl-result")) {
    infoBtn.replaceChildren(icon("calc", 21));
    infoBtn.setAttribute("aria-label", "Ergebnis");
    document.getElementById("kl-calc")?.addEventListener("click", () => setTimeout(() => {
      if (!document.querySelector(".kl-form .invalid")) sheet("info");
    }, 60));
  }
}

function homeShell(): void {
  const titlebar = document.querySelector<HTMLElement>(".bkb-titlebar");
  if (!titlebar) return;
  const top = h("header", { class: "m-top m-top-home" });
  const menu = h("button", { type: "button", class: "m-icon-btn", "aria-label": "Menü: Bereiche", html: MENU_SVG });
  const brand = h("span", { class: "m-home-brand" }, icon("logo", 22), h("b", { text: "bkbCAD X" }));
  top.append(menu, brand);
  document.body.insertBefore(top, titlebar);
  const drawer = buildDrawer();
  menu.addEventListener("click", () => drawer.open());
  // Alle Bereiche als App-Symbole direkt unter der Begrüßung – ein Tipp und man ist drin
  const hero = document.querySelector(".hero");
  const APPS: [string, string, string][] = [["pillar-2d", "sheet", "#4a90d9"], ["pillar-3d", "cube", "#7c6cf2"], ["pillar-asm", "assembly", "#d9a520"], ["pillar-plan", "pipe", "#36a873"], ["pillar-struktur", "mindmap", "#e0609f"], ["pillar-cool", "snow", "#3fb4e6"], ["pillar-meet", "meet", "#22c55e"]];
  if (hero) {
    const grid = h("nav", { class: "m-apps", "aria-label": "Bereiche öffnen" });
    for (const [id, ic, color] of APPS) {
      const p = document.getElementById(id) as HTMLAnchorElement | null;
      if (!p) continue;
      const a = h("a", { class: "m-app", href: p.getAttribute("href") ?? "#" });
      const tile = h("span", { class: "m-app-icon" }, icon(ic, 30));
      tile.style.setProperty("--c", color);
      a.append(tile, h("span", { class: "m-app-name", text: p.querySelector("h2")?.textContent?.replace("Mindmap & Struktur", "Mindmap") ?? "" }));
      grid.append(a);
    }
    hero.after(grid);
  }
}

/** Besprechung: nur Menü und Titel oben (keine Werkzeuge, kein Rückgängig) */
function meetShell(): void {
  const top = h("header", { class: "m-top m-top-meet" });
  const menu = h("button", { type: "button", class: "m-icon-btn", "aria-label": "Menü: Bereiche, Suche, Rechtliches", html: MENU_SVG });
  const title = h("div", { class: "m-title" });
  const tArea = h("b", { text: areaName() });
  const tDoc = h("small");
  title.append(tArea, tDoc);
  // rechts oben das Logo (führt zur Startseite; während einer Besprechung in einem neuen Tab)
  const brand = h("a", { class: "m-meet-brand", href: "./index.html", "aria-label": "bkbCAD X – zur Startseite" }, icon("logo", 22), h("b", { text: "bkbCAD X" }));
  top.append(menu, title, brand);
  document.body.prepend(top);
  const doc = document.getElementById("doc-title");
  const sync = () => { tDoc.textContent = (doc?.textContent ?? "").trim() === "Besprechung" ? "" : (doc?.textContent ?? "").trim(); };
  if (doc) new MutationObserver(sync).observe(doc, { childList: true, characterData: true, subtree: true });
  sync();
  const drawer = buildDrawer();
  menu.addEventListener("click", () => drawer.open());
  new ResizeObserver(() => document.documentElement.style.setProperty("--m-top-h", `${top.offsetHeight}px`)).observe(top);
}

function init(): void {
  installMeetBadge(); // „Besprechung läuft“ in allen Bereichen (Desktop und Touch)
  try { setupDiag(); } catch { /* nur Fehlersuche */ }
  if (!isMobileUI()) {
    return;
  }
  document.body.classList.add("m-ui");
  if (!document.body.classList.contains("home")) document.documentElement.classList.add("m-app");
  if (document.body.classList.contains("home")) homeShell();
  else if (document.querySelector(".bkb-ribbon")) appShell();
  else if (document.body.classList.contains("meet-app")) meetShell();
  setupPickers();
  keepFloatsVisible();
}

// nach dem Aufbau der Seite (die Bereiche bauen ihre Oberfläche beim Laden)
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => setTimeout(init, 0));
else setTimeout(init, 0);
