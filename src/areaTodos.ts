/**
 * Aufgaben und Termine aus „Mindmap & Struktur“ in den anderen Bereichen:
 * – Themen, die mit einem Bereich verknüpft sind, stehen klein oben rechts unter „Befehl suchen“
 *   (mit Termin als kleine Zeitleiste, sonst als Aufgabenpunkt) und lassen sich abhaken – dann verschwinden sie.
 * – Alle Themen mit Termin ergeben die Roadmap auf der Startseite.
 * Die Daten liegen nur in diesem Browser (dieselbe Mindmap wie im Bereich „Mindmap & Struktur“).
 */
import { AUTOSAVE_KEY, AREA_LINKS, BRANCH_COLORS, fmtDate, parse, serialize, walk, type StrukturDoc, type Topic } from "./struktur/model";

export interface TodoItem { id: string; text: string; start?: string; end?: string; status: string; branch: string; color: string; link?: string }

export function loadDoc(storage: Storage = localStorage): StrukturDoc | null {
  try { const s = storage.getItem(AUTOSAVE_KEY); return s ? parse(s) : null; } catch { return null; }
}

/** Alle offenen Themen (nicht erledigt) mit Ast-Name und Ast-Farbe */
export function openItems(doc: StrukturDoc): TodoItem[] {
  const out: TodoItem[] = [];
  doc.root.children.forEach((br, i) => {
    const color = br.color ?? BRANCH_COLORS[i % BRANCH_COLORS.length];
    walk(br, (t: Topic) => {
      if (t.status === "erledigt") return;
      out.push({ id: t.id, text: t.text || "(ohne Text)", start: t.start, end: t.end, status: t.status ?? "", branch: br.text, color, link: t.link });
    });
  });
  return out;
}

/** Themen eines Bereichs (Verknüpfung „area:…“): Aufgaben und Termine */
export const areaItems = (doc: StrukturDoc, area: string): TodoItem[] => openItems(doc).filter((x) => x.link === area);
/** Themen mit Termin (für die Roadmap), nach Beginn sortiert */
export const datedItems = (doc: StrukturDoc): TodoItem[] => openItems(doc).filter((x) => x.start || x.end).sort((a, b) => (a.start ?? a.end!).localeCompare(b.start ?? b.end!));

/** Thema abhaken (Status „erledigt“) und speichern. */
export function completeItem(id: string, storage: Storage = localStorage): boolean {
  const doc = loadDoc(storage);
  if (!doc) return false;
  let hit = false;
  walk(doc.root, (t) => { if (t.id === id) { t.status = "erledigt"; hit = true; } });
  if (!hit) return false;
  try { storage.setItem(AUTOSAVE_KEY, serialize(doc)); } catch { return false; }
  return true;
}

export const dateRange = (x: { start?: string; end?: string }): string =>
  x.start && x.end ? `${fmtDate(x.start)} – ${fmtDate(x.end)}` : x.start ? `ab ${fmtDate(x.start)}` : x.end ? `bis ${fmtDate(x.end)}` : "";

/* ---------- kleine Liste oben rechts in einem Bereich ---------- */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === "text") e.textContent = v; else e.setAttribute(k, v); }
  e.append(...kids);
  return e;
}

/** Welcher Bereich ist gerade offen? */
export function currentArea(): string | null {
  const p = location.pathname;
  if (/planung\.html$/.test(p)) return "area:plan";
  if (/gebaeude\.html$/.test(p)) return "area:house";
  if (/kuehllast\.html$/.test(p)) return "area:cool";
  if (/baugruppe\.html$/.test(p)) return "area:asm";
  if (/zeichnen\.html$/.test(p)) return document.body.classList.contains("mode-3d") ? "area:3d" : "area:2d";
  return null;
}

export function mountAreaTodos(anchor: HTMLElement): void {
  const box = el("div", { class: "area-todos", id: "area-todos", hidden: "" });
  anchor.append(box);
  let open = false;
  const draw = () => {
    const area = currentArea();
    const doc = loadDoc();
    const items = area && doc ? areaItems(doc, area) : [];
    if (!items.length) { box.hidden = true; box.replaceChildren(); return; }
    box.hidden = false;
    const label = AREA_LINKS.find((a) => a.id === area)?.label ?? "";
    const toggle = el("button", { type: "button", class: "area-todos-chip", id: "area-todos-chip", "aria-expanded": String(open), title: `Aufgaben und Termine aus der Mindmap für ${label}` },
      el("span", { class: "area-todos-dot" }), `${items.length} ${items.length === 1 ? "Punkt" : "Punkte"} aus der Mindmap`);
    toggle.addEventListener("click", () => { open = !open; draw(); });
    const kids: Node[] = [toggle];
    if (open) {
      const ul = el("ul", { class: "area-todos-list" });
      for (const it of items) {
        const cb = el("input", { type: "checkbox", id: `area-todo-${it.id}`, "aria-label": `„${it.text}“ abhaken` }) as HTMLInputElement;
        cb.addEventListener("change", () => { if (cb.checked && completeItem(it.id)) draw(); });
        const when = dateRange(it);
        const li = el("li", { class: "area-todo" + (when ? " dated" : ""), "data-id": it.id, style: `--c:${it.color}` },
          el("label", {}, cb, el("span", { class: "area-todo-text", text: it.text })),
          ...(when ? [el("span", { class: "area-todo-when", text: when })] : [el("span", { class: "area-todo-when", text: it.status === "arbeit" ? "in Arbeit" : "Aufgabe" })]));
        ul.append(li);
      }
      const go = el("a", { class: "area-todos-more", href: "./struktur.html", text: "In der Mindmap öffnen →" });
      kids.push(el("div", { class: "area-todos-pop" }, ul, go));
    }
    box.replaceChildren(...kids);
  };
  draw();
  window.addEventListener("storage", (e) => { if (e.key === AUTOSAVE_KEY) draw(); });
  window.addEventListener("hashchange", () => setTimeout(draw, 0));
  new MutationObserver(() => draw()).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  document.addEventListener("pointerdown", (e) => { if (open && !box.contains(e.target as Node)) { open = false; draw(); } });
}
