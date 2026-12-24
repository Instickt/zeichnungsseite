/**
 * „Schritt für Schritt“: Erklärung mit bewegten Bildern für die rechte Leiste (2D, 3D, Leitungsplanung).
 * Der aktuelle Schritt ist aufgeklappt und orange hervorgehoben, erledigte Schritte haben einen Haken.
 * Die Bilder sind reine SVG-Animationen (eigene Grafik, laufen in Schleife); Zahlen darin sind Beispiele.
 */
export interface HelpStep { id: string; title: string; text: string; why: string; important: string; svg: () => string }

/* ---------- Bausteine für die bewegten Bilder ---------- */
export const DUR = "7s";
export const anim = (attr: string, values: string, keyTimes: string, extra = "") =>
  `<animate attributeName="${attr}" values="${values}" keyTimes="${keyTimes}" dur="${DUR}" repeatCount="indefinite" ${extra}/>`;
export const move = (values: string, keyTimes: string) =>
  `<animateTransform attributeName="transform" type="translate" values="${values}" keyTimes="${keyTimes}" dur="${DUR}" repeatCount="indefinite"/>`;
export const CURSOR = `<path d="M0 0 L0 16 L4.5 12 L7.5 19 L10 18 L7 11 L13 11 Z" fill="#fff" stroke="#111" stroke-width="1.3" stroke-linejoin="round"/>`;
export const svgFrame = (body: string, label: string, bg = "#f6f7f9") => `<svg viewBox="0 0 260 150" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg" class="pl-help-anim"><rect width="260" height="150" rx="10" fill="${bg}"/>${body}</svg>`;
export const txt = (x: number, y: number, t: string, size = 10, fill = "#333", weight = 400, extra = "") => `<text x="${x}" y="${y}" font-family="system-ui, sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}" ${extra}>${t}</text>`;
/** Klick-Kreis (wird an der Stelle kurz größer) */
export const ripple = (x: number, y: number, at: number, color = "#f57c00") => {
  const a = Math.max(0, at - 0.01), b = Math.min(0.99, at + 0.08);
  return `<circle cx="${x}" cy="${y}" r="4" fill="none" stroke="${color}" stroke-width="2" opacity="0">${anim("opacity", `0;0;1;0;0`, `0;${a};${at};${b};1`)}${anim("r", `4;4;14;14`, `0;${at};${b};1`)}</circle>`;
};

type Attrs = Record<string, string>;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "text") el.textContent = v;
    else el.setAttribute(k, v);
  }
  el.append(...children);
  return el;
}

/* ---------- Hilfe an/aus (orangener Schalter oben rechts in „Schritt für Schritt“) ---------- */
// Gilt für alle Bereiche (bleibt beim Wechsel zwischen den Bereichen), springt beim Neuladen der Seite und bei einem
// neuen Teil wieder auf „an“.
const K_HELP = "bkbcadx-hilfe-aus";
function readHelpOn(): boolean {
  try {
    const nav = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (nav?.type === "reload") sessionStorage.removeItem(K_HELP);
    return sessionStorage.getItem(K_HELP) !== "1";
  } catch { return true; }
}
const switches = new Set<HTMLInputElement>();
let helpIsOn = typeof window === "undefined" ? true : readHelpOn();
function applyHelp(): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("help-off", !helpIsOn);
  for (const c of switches) c.checked = helpIsOn;
}
applyHelp();
export const helpOn = (): boolean => helpIsOn;
export function setHelpOn(on: boolean): void {
  helpIsOn = on;
  try { if (on) sessionStorage.removeItem(K_HELP); else sessionStorage.setItem(K_HELP, "1"); } catch { /* ohne Speicher nur für diese Seite */ }
  applyHelp();
}
/** Neues Teil: Hilfe wieder einschalten. */
export const resetHelp = (): void => setHelpOn(true);
/** Kleiner orangener Schiebeschalter: Hilfe-Bilder und Beschreibungen an/aus. */
export function helpSwitch(id: string): HTMLElement {
  const c = h("input", { type: "checkbox", role: "switch", id, "aria-label": "Hilfe-Bilder und Beschreibungen anzeigen" }) as HTMLInputElement;
  c.checked = helpIsOn;
  switches.add(c);
  // danach Fokus abgeben, damit Tastenkürzel (Strg+Z …) weiter wirken
  c.addEventListener("change", () => { setHelpOn(c.checked); c.blur(); });
  return h("label", { class: "help-switch", title: "Hilfe-Bilder und Beschreibungen an/aus (beim Neuladen oder einem neuen Teil wieder an)" }, c, h("span", { class: "help-switch-track", "aria-hidden": "true" }), h("span", { class: "help-switch-label", text: "Hilfe" }));
}

export interface GuideOptions {
  /** id des Abschnitts (z. B. "pl-level-guide") */
  id: string;
  title?: string;
  steps: HelpStep[];
  /** aktueller Schritt (id); davor = erledigt */
  current: string;
  open: boolean;
  onToggle: () => void;
  /** id des Umschalt-Knopfs */
  toggleId?: string;
  /** zwischen Überschrift und Schritten (z. B. ein Erklärvideo) */
  before?: Node[];
  /** zusätzlich unter dem aktuellen Schritt (z. B. ein Knopf) */
  extra?: Node[];
}

/** Abschnitt „Schritt für Schritt“ (alle Schritte, aktueller aufgeklappt). */
export function guidePanel(o: GuideOptions): HTMLElement {
  // Wunsch Betreiber (20.12.2026): ein- und ausgeklappt wird die ganze rechte Leiste (Knopf oben);
  // „Schritt für Schritt“ selbst ist immer offen.
  o = { ...o, open: true };
  const idx = Math.max(0, o.steps.findIndex((st) => st.id === o.current));
  const det = h("section", { class: "panel-section pl-guide", id: o.id });
  const toggle = h("button", { type: "button", class: "pl-guide-toggle", id: o.toggleId ?? `${o.id}-toggle`, "aria-expanded": String(o.open), text: o.open ? "einklappen" : "aufklappen" });
  toggle.addEventListener("click", o.onToggle);
  void toggle;
  det.append(h("div", { class: "pl-guide-head" }, h("h2", { text: o.title ?? "Schritt für Schritt" }), h("div", { class: "pl-guide-tools" }, helpSwitch(`${o.id}-help`))));
  if (!o.open) {
    // eingeklappt: wenigstens den aktuellen Schritt nennen
    const st = o.steps[idx];
    if (st) det.append(h("p", { class: "pl-guide-now" }, h("span", { class: "pl-guide-mark", text: String(idx + 1) }), h("span", { text: st.title })));
    return det;
  }
  if (o.before?.length) det.append(...o.before);
  const ol = h("ol", { class: "pl-guide-steps" });
  o.steps.forEach((st, i) => {
    const state = i < idx ? "done" : i === idx ? "now" : "next";
    const li = h("li", { class: `pl-guide-step ${state}`, "data-step": st.id });
    const d = h("details") as HTMLDetailsElement;
    d.open = state === "now";
    d.append(h("summary", {}, h("span", { class: "pl-guide-mark", text: state === "done" ? "✓" : String(i + 1) }), h("span", { text: st.title })));
    const svg = st.svg();
    if (svg) { const f = h("div", { class: "pl-help-figure" }); f.innerHTML = svg; d.append(f); }
    d.append(h("p", { class: "pl-guide-text", text: st.text }),
      h("p", { class: "pl-guide-why" }, h("strong", { text: "Warum? " }), st.why),
      h("p", { class: "pl-guide-imp" }, h("strong", { text: "Wichtig: " }), st.important));
    if (state === "now" && o.extra?.length) d.append(h("div", { class: "pl-guide-extra" }, ...o.extra));
    li.append(d);
    ol.append(li);
  });
  det.append(ol);
  return det;
}
