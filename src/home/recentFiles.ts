/** Startseite im Windows-Programm: „Zuletzt geöffnet“ – alle Projekte mit Vorschaubild. Im Browser unsichtbar. */
import type { DesktopBridge, RecentEntry, RecentKind } from "../desktop";

const AREA: Record<RecentKind, { label: string; cls: string }> = {
  "2d": { label: "2D-Zeichnung", cls: "p-2d" }, "3d": { label: "3D-CAD", cls: "p-3d" }, plan: { label: "Leitungsplanung", cls: "p-plan" },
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

function card(b: DesktopBridge, r: RecentEntry): HTMLElement {
  const a = AREA[r.kind];
  const open = h("button", { type: "button", class: "recent-open", title: r.path || "Automatisch im Programm gesichert" });
  const art = h("span", { class: "recent-art" });
  if (r.image) art.append(h("img", { src: r.image, alt: "" }));
  open.append(art, h("span", { class: "recent-kind", text: a.label }), h("b", { text: r.name }),
    h("small", { text: `${when(r.at)} · ${r.path ? "als Datei gespeichert" : "automatisch gesichert"}` }));
  open.addEventListener("click", () => void b.open(r.id));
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
  return h("article", { class: `recent-card ${a.cls}` }, open, acts);
}

export function renderRecent(host: HTMLElement): void {
  const b = window.bkbDesktop;
  if (!b) return;
  document.body.classList.add("in-program");
  const sub = document.querySelector(".hero-sub");
  if (sub) sub.textContent = "Zeichnen, konstruieren, planen und berechnen. Deine Daten bleiben auf deinem Gerät.";
  let all = false, query = "", entries: RecentEntry[] = [];
  const grid = h("div", { class: "recent-grid" });
  const search = h("input", { type: "search", class: "recent-search", placeholder: "Projekt suchen", "aria-label": "Projekt suchen" });
  const more = h("button", { type: "button", class: "recent-btn", id: "recent-all" });
  const file = h("button", { type: "button", class: "recent-btn", id: "recent-file", text: "Datei öffnen …" });
  const folder = h("button", { type: "button", class: "recent-btn", id: "recent-folder", text: "Projektordner" });
  host.append(h("div", { class: "recent-head" }, h("h2", { id: "recent-title", text: "Zuletzt geöffnet" }), search, more, file, folder), grid);
  host.hidden = false;

  const news = h("div", { class: "recent-update", id: "recent-update", role: "status" });
  news.hidden = true;
  host.prepend(news);
  const showUpdate = (state: string) => {
    news.hidden = state !== "bereit" && state !== "setup";
    if (news.hidden) return;
    news.replaceChildren(h("span", { text: state === "bereit" ? "Eine neue Version ist geladen. Sie ist beim nächsten Start da." : "Es gibt eine neue Fassung des Programms. Dafür brauchst du einmal eine neue Setup-Datei." }));
    if (state !== "bereit") return;
    const go = h("button", { type: "button", class: "recent-btn", id: "recent-restart", text: "Jetzt neu starten" });
    go.addEventListener("click", () => void b.restart());
    news.append(go);
  };
  b.onUpdate(showUpdate);
  void b.updateState().then(showUpdate);

  const paint = () => {
    const hit = entries.filter((e) => `${e.name} ${AREA[e.kind].label}`.toLowerCase().includes(query));
    host.classList.toggle("all", all || !!query);
    search.hidden = entries.length < 6;
    more.hidden = entries.length < 6;
    more.textContent = all ? "Weniger anzeigen" : `Alle anzeigen (${entries.length})`;
    grid.replaceChildren(...hit.map((e) => card(b, e)));
    if (!hit.length) grid.append(h("p", { class: "recent-empty", text: entries.length ? "Kein Projekt mit diesem Namen." : "Noch nichts da. Sobald du etwas zeichnest oder eine Datei öffnest, erscheint es hier mit Vorschaubild." }));
  };
  const load = async () => { entries = await b.list(); paint(); };
  search.addEventListener("input", () => { query = search.value.trim().toLowerCase(); paint(); });
  more.addEventListener("click", () => { all = !all; paint(); });
  file.addEventListener("click", () => void b.openFile());
  folder.addEventListener("click", () => void b.showFolder());
  b.onChanged(() => void load());
  void load();
}
