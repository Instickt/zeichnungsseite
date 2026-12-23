/** Oberfläche des Prüf-Zugangs: sperrt fremde Bereiche und zeigt, was zu prüfen ist. Auf jeder Seite gleich hinter `dragPopups` eingebunden. */
import { keepReviewArea, lockedAt, pageName, reviewing } from "./zugang";
import "./pruefen.css";

const page = typeof location === "undefined" ? "" : pageName(location.pathname);
const locked = (): boolean => lockedAt(page, document.body?.dataset.area);

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids); return el;
}

/** Was auch in einem gesperrten Bereich geht: Bereiche wechseln, Menü, Leisten ansehen, Rechtliches, Fenster schließen */
const FREE = "[data-pruefen], a.area, .m-area, .pl-areas, .pl-area-chip, .pl-area-dlg, .m-drawer-back, .m-drawer-legal, .m-drawer-head, .m-top [aria-label^='Menü'], .m-tree-btn, .m-info-btn, .m-sheet > .m-grab, .m-sheet-back, .bkb-tab, .statusbar a, .home-foot";
const CLOSE = /^(✕|×|schließen|abbrechen|später|menü schließen|leiste schließen)$/i;
function free(t: EventTarget | null): boolean {
  if (!(t instanceof Element)) return false;
  if (t.closest(FREE)) return true;
  const b = t.closest("button");
  return !!b && (CLOSE.test(b.textContent?.trim() ?? "") || CLOSE.test(b.getAttribute("aria-label") ?? ""));
}

const POINTS: { id: string; name: string; hint: string; list: string[] }[] = [
  { id: "elektro", name: "Elektro", hint: "Alle Befehle stehen im Menüband. „Plan prüfen“ zeigt, was fehlt.", list: [
    "Kabel: Querschnitt, Sicherung und Spannungsfall je Stromkreis",
    "Verteiler: Aufteilung der Stromkreise, FI-Schalter und Reserve",
    "Zuleitung, Schutzleiter, Potentialausgleich und Kurzschlussstrom",
    "Annahmen: Leistung der Geräte und wie viel gleichzeitig läuft",
    "Räume: Zahl der Steckdosen und Leuchten, Höhen und Kabelzonen in der Wand",
    "Messblatt und Beschriftung: Fehlt ein Feld?",
  ] },
  { id: "heizung", name: "Heizung", hint: "„Heizung planen“ antippen. Dort gibt es auch ein Beispielhaus.", list: [
    "Heizlast: am besten ein schon gerechnetes Haus eingeben und vergleichen",
    "Heizkörper: Sind Typ, Länge und Spreizung praxisnah?",
    "Fußbodenheizung: Verlegung, Rohrlänge und größte Kreislänge",
    "Wärmepumpe: Zuschlag für Warmwasser, Sperrzeit, Heizstab und Schall",
    "Rohre: Sind die Durchmesser zu groß gewählt?",
    "Speicher, Puffer und Ausdehnungsgefäß",
  ] },
];

function go(id: string, dlg?: HTMLDialogElement): void {
  dlg?.close();
  if (page !== "planung") { keepReviewArea(id); location.href = "./planung.html?pruefen"; return; }
  const b = document.querySelector<HTMLButtonElement>(`#pl-areas [data-area="${id}"]`);
  if (document.body.dataset.area !== id) b?.click();
}

interface PlanApi { editor: { project: { pages: { elements: unknown[]; background?: unknown }[] }; load(p: unknown, assets: Record<string, never>): void }; fitAll(): void; live?: { session?: unknown } }
/** Beispielhaus nur in einen leeren Plan, damit nichts verloren geht */
async function example(dlg: HTMLDialogElement, note: HTMLElement): Promise<void> {
  const api = window.__plan as PlanApi | undefined;
  if (!api) return;
  if (api.live?.session || api.editor.project.pages.some((g) => g.elements.length || g.background)) { note.textContent = "Im Plan ist schon etwas gezeichnet. Tippe zuerst oben auf „Neu“, dann geht das Beispielhaus."; return; }
  try {
    const { haus } = await import("../elektro/examples");
    api.editor.load(haus(), {}); go("elektro", dlg); requestAnimationFrame(() => api.fitAll());
  } catch { note.textContent = "Das Beispielhaus konnte nicht geladen werden. Bitte prüfe die Internetverbindung."; }
}

function dialog(): HTMLDialogElement {
  const dlg = h("dialog", { id: "pruefen-dlg", class: "sheet-dialog pruefen-dlg", "aria-label": "Prüf-Zugang", "data-pruefen": "" });
  const x = h("button", { type: "button", "aria-label": "Schließen" }, "Schließen"); x.addEventListener("click", () => dlg.close());
  const cards = POINTS.map((p) => {
    const b = h("button", { type: "button", class: "primary", "data-go": p.id }, `${p.name} prüfen`); b.addEventListener("click", () => go(p.id, dlg));
    const note = h("p", { class: "pruefen-note", role: "status" }), row = h("div", { class: "pruefen-row" }, b);
    if (p.id === "elektro" && page === "planung") { const e = h("button", { type: "button", id: "pruefen-haus" }, "Beispielhaus laden"); e.addEventListener("click", () => void example(dlg, note)); row.append(e); }
    return h("section", { "data-card": p.id }, h("h3", {}, p.name), h("p", {}, p.hint), h("ul", {}, ...p.list.map((t) => h("li", {}, t))), row, note);
  });
  dlg.append(h("div", { class: "sheet-head" }, h("h2", {}, "Prüf-Zugang"), x), h("div", { class: "pruefen-body" },
    h("p", {}, "Bitte prüfe Elektro und Heizung. Die anderen Bereiche kannst du ansehen, ihre Funktionen sind gesperrt. Was du zeichnest, bleibt auf deinem Gerät."), h("div", { class: "pruefen-cards" }, ...cards)));
  document.body.append(dlg); return dlg;
}

function mount(): void {
  const root = document.documentElement, dlg = dialog(), open = () => { if (!dlg.open) dlg.showModal(); };
  const say = h("span", {});
  const info = h("button", { type: "button", id: "pruefen-info" }, "Was prüfen?"); info.addEventListener("click", open);
  const jump = POINTS.map((p) => { const b = h("button", { type: "button", "data-go": p.id }, p.name); b.addEventListener("click", () => go(p.id)); return b; });
  const bar = h("div", { id: "pruefen-bar", role: "status", "data-pruefen": "" }, say, ...jump, info);
  document.body.append(bar);
  const paint = () => {
    const l = locked(); root.classList.toggle("pruefen-zu", l);
    say.textContent = l ? "Nur zum Ansehen, Funktionen gesperrt" : "Prüf-Zugang";
    for (const b of jump) b.hidden = !l && page === "planung";
  };
  paint(); new MutationObserver(paint).observe(document.body, { attributes: true, attributeFilter: ["data-area"] });
  // Startfenster (z. B. Vorlage der Mindmap) würden den Weg zu den Bereichen verdecken
  const shut = () => { if (locked()) for (const d of document.querySelectorAll<HTMLDialogElement>("dialog[open]:not([data-pruefen], .pl-area-dlg)")) d.close(); };
  shut(); new MutationObserver(shut).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });
  let t = 0;
  document.addEventListener("pruefen-gesperrt", () => { bar.classList.remove("ruft"); void bar.offsetWidth; bar.classList.add("ruft"); clearTimeout(t); t = window.setTimeout(() => bar.classList.remove("ruft"), 700); });
  try { if (page === "planung" && !sessionStorage.getItem("bkb-pruefen-begruesst")) { sessionStorage.setItem("bkb-pruefen-begruesst", "1"); open(); } } catch { /* dann nur über den Knopf */ }
}

if (reviewing()) {
  // als Erstes am Fenster angemeldet: kommt vor jeder Bedienung der Seite selbst
  const stop = (e: Event) => {
    if (!locked() || free(e.target)) return;
    const k = e instanceof KeyboardEvent ? e : null;
    // Tab, Escape und Neuladen gehören dem Browser
    if (k && ["Tab", "Escape", "F5", "F11", "F12"].includes(k.key)) return;
    e.stopImmediatePropagation();
    // Wischen durch die Leisten bleibt möglich
    if (e.type !== "touchstart" && e.type !== "touchmove" && e.type !== "pointerdown" && !(k && (k.ctrlKey || k.metaKey) && ["r", "l", "t", "w"].includes(k.key.toLowerCase())) && e.cancelable) e.preventDefault();
    if (e.type === "click" && e.isTrusted) document.dispatchEvent(new Event("pruefen-gesperrt"));
  };
  for (const t of ["pointerdown", "mousedown", "touchstart", "touchmove", "touchend", "click", "dblclick", "auxclick", "contextmenu", "keydown", "beforeinput", "input", "change", "submit", "dragstart", "dragover", "drop", "paste", "cut"]) window.addEventListener(t, stop, { capture: true, passive: false });
  if (document.readyState === "complete") mount(); else window.addEventListener("load", mount, { once: true });
}
