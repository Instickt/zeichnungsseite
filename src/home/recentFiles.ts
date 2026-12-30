/** Startseite im Windows-Programm: „Zuletzt geöffnet“ – alle Projekte mit Vorschaubild. Im Browser unsichtbar. */
import type { DesktopBridge, RecentDetails, RecentEntry, RecentKind } from "../desktop";

const AREA: Record<RecentKind, { label: string; cls: string }> = {
  "2d": { label: "2D-Zeichnung", cls: "p-2d" }, "3d": { label: "3D-CAD", cls: "p-3d" }, plan: { label: "Leitungsplanung", cls: "p-plan" }, house: { label: "Gebäudeplanung", cls: "p-house" },
  asm: { label: "Baugruppe", cls: "p-asm" }, mindmap: { label: "Mindmap", cls: "p-struktur" }, cooling: { label: "Kühllast", cls: "p-cool" },
};

/** „Heute, 15:40“, „Gestern, 9:05“, sonst Datum */
export function when(at: number, now = Date.now()): string {
  const d = new Date(at), day = (t: Date) => new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime();
  const days = Math.round((day(new Date(now)) - day(d)) / 864e5);
  const time = d.toLocaleTimeString("de-DE", { hour: "numeric", minute: "2-digit" });
  if (days === 0) return `Heute, ${time}`;
  if (days === 1) return `Gestern, ${time}`;
  return d.toLocaleDateString("de-DE", { day: "numeric", month: "long", ...(d.getFullYear() !== new Date(now).getFullYear() ? { year: "numeric" } : {}) });
}

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (k === "text") e.textContent = v; else e.setAttribute(k, v);
  e.append(...kids);
  return e;
}

/** „1,4 MB“, „320 KB“, „312 GB“ */
export function bytes(n: number): string {
  const units = ["Byte", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1000 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toLocaleString("de-DE", { maximumFractionDigits: n < 10 && i > 1 ? 1 : 0 })} ${units[i]}`;
}

/** Klick wählt aus, Doppelklick oder Enter öffnet */
function card(b: DesktopBridge, r: RecentEntry, select: (id: string) => void): HTMLElement {
  const a = AREA[r.kind];
  const open = h("button", { type: "button", class: "recent-open", "aria-pressed": "false", title: "Doppelklick öffnet das Projekt" });
  const art = h("span", { class: "recent-art" });
  if (r.image) art.append(h("img", { src: r.image, alt: "" }));
  open.append(art, h("span", { class: "recent-kind", text: a.label }), h("b", { text: r.name }),
    h("small", { text: `${when(r.at)} · ${r.path ? "als Datei gespeichert" : "automatisch gesichert"}` }));
  open.addEventListener("click", () => select(r.id));
  open.addEventListener("dblclick", () => void b.open(r.id));
  open.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); void b.open(r.id); } });
  const acts = h("span", { class: "recent-acts" });
  if (r.path) {
    const f = h("button", { type: "button", text: "Im Ordner zeigen" });
    f.addEventListener("click", () => void b.showFile(r.id));
    acts.append(f);
  }
  const x = h("button", { type: "button", text: "Entfernen", "aria-label": `„${r.name}“ aus der Liste entfernen` });
  x.addEventListener("click", () => {
    const text = r.path ? `„${r.name}“ aus der Liste entfernen? Die gespeicherte Datei bleibt.` : `„${r.name}“ endgültig löschen? Es gibt dazu keine gespeicherte Datei.`;
    const no = h("button", { type: "button", class: "recent-btn", text: "Abbrechen" }), yes = h("button", { type: "button", class: "recent-btn recent-yes", text: r.path ? "Entfernen" : "Löschen" });
    const dlg = h("dialog", { class: "recent-dlg", "aria-label": "Eintrag entfernen" }, h("p", { text }), h("div", {}, no, yes));
    no.addEventListener("click", () => dlg.close());
    yes.addEventListener("click", () => { dlg.close(); void b.remove(r.id); });
    dlg.addEventListener("close", () => dlg.remove());
    document.body.append(dlg); dlg.showModal();
  });
  acts.append(x);
  return h("article", { class: `recent-card ${a.cls}`, "data-id": r.id }, open, acts);
}

/** Rechts neben der Liste: wo das Projekt liegt und wann daran gearbeitet wurde */
function info(r: RecentEntry, d: RecentDetails | null): Node[] {
  const row = (name: string, value: string) => [h("dt", { text: name }), h("dd", { text: value })];
  const rows = [...row("Bereich", AREA[r.kind].label), ...row("Zuletzt bearbeitet", when(r.at))];
  if (d?.first) rows.push(...row("Angelegt", when(d.first)));
  if (d) {
    if (d.saved) rows.push(...row("Datei gespeichert", when(d.savedAt)));
    rows.push(...row("Laufwerk", d.free ? `${d.drive} (${bytes(d.free)} frei)` : d.drive), ...row("Ordner", d.folder));
    if (d.saved) rows.push(...row("Datei", d.file));
    if (d.size) rows.push(...row("Größe", bytes(d.size)));
  }
  const hint = !d ? "" : d.missing ? `Die Datei liegt nicht mehr hier: ${d.missing}. Geöffnet wird die Sicherung aus dem Programm.`
    : !d.saved ? "Automatisch im Programm gesichert. Als eigene Datei speicherst du es nach dem Öffnen mit „Speichern“."
    : r.at > d.savedAt + 60_000 ? "Nach dem Speichern weiter bearbeitet. Geöffnet wird der neueste Stand." : "";
  return [h("h3", { text: r.name }), h("dl", {}, ...rows), ...(hint ? [h("p", { class: "recent-hint", text: hint })] : [])];
}

export function renderRecent(host: HTMLElement): void {
  const b = window.bkbDesktop;
  if (!b) return;
  document.body.classList.add("in-program");
  const sub = document.querySelector(".hero-sub");
  if (sub) sub.textContent = "Zeichnen, konstruieren, planen und berechnen. Deine Daten bleiben auf deinem Gerät.";
  let all = false, query = "", entries: RecentEntry[] = [], chosen = "";
  const grid = h("div", { class: "recent-grid" });
  const search = h("input", { type: "search", class: "recent-search", placeholder: "Projekt suchen", "aria-label": "Projekt suchen" });
  const more = h("button", { type: "button", class: "recent-btn", id: "recent-all" });
  const file = h("button", { type: "button", class: "recent-btn", id: "recent-file", text: "Datei öffnen …" });
  const folder = h("button", { type: "button", class: "recent-btn", id: "recent-folder", text: "Projektordner" });
  const start = h("button", { type: "button", class: "recent-btn recent-start", id: "recent-start", text: "Öffnen", title: "Erst ein Projekt anklicken" });
  start.disabled = true;
  const side = h("aside", { class: "recent-info", id: "recent-info", "aria-live": "polite", "aria-label": "Angaben zum Projekt" });
  host.append(h("div", { class: "recent-head" }, h("h2", { id: "recent-title", text: "Zuletzt geöffnet" }), search, more, file, folder, start), h("div", { class: "recent-body" }, grid, side));
  host.hidden = false;

  const mark = () => {
    const r = entries.find((e) => e.id === chosen);
    for (const c of grid.querySelectorAll<HTMLElement>(".recent-card")) {
      c.classList.toggle("chosen", c.dataset.id === chosen);
      c.querySelector(".recent-open")!.setAttribute("aria-pressed", String(c.dataset.id === chosen));
    }
    start.disabled = !r;
    start.title = r ? `„${r.name}“ öffnen` : "Erst ein Projekt anklicken";
    side.hidden = !entries.length;
    if (!r) { side.replaceChildren(h("p", { class: "recent-hint", text: "Klick ein Projekt an. Dann steht hier, wo es liegt und wann du zuletzt daran gearbeitet hast. Doppelklick öffnet es." })); return; }
    void b.details(r.id).then((d) => { if (chosen === r.id) side.replaceChildren(...info(r, d)); });
  };
  const select = (id: string) => { chosen = id; mark(); };
  start.addEventListener("click", () => { if (chosen) void b.open(chosen); });

  const paint = () => {
    const hit = entries.filter((e) => `${e.name} ${AREA[e.kind].label}`.toLowerCase().includes(query));
    host.classList.toggle("all", all || !!query);
    search.hidden = entries.length < 6;
    more.hidden = entries.length <= 8;
    more.textContent = all ? "Weniger anzeigen" : `Alle anzeigen (${entries.length})`;
    grid.replaceChildren(...hit.map((e) => card(b, e, select)));
    if (!hit.length) grid.append(h("p", { class: "recent-empty", text: entries.length ? "Kein Projekt mit diesem Namen." : "Noch nichts da. Sobald du etwas zeichnest oder eine Datei öffnest, erscheint es hier mit Vorschaubild." }));
    mark();
  };
  const load = async () => { entries = await b.list(); paint(); };
  search.addEventListener("input", () => { query = search.value.trim().toLowerCase(); paint(); });
  more.addEventListener("click", () => { all = !all; paint(); });
  file.addEventListener("click", () => void b.openFile());
  folder.addEventListener("click", () => void b.showFolder());
  b.onChanged(() => void load());
  void load();
}
