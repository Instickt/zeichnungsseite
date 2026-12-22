/** Konstruktionsbaum: Menü „⋯“ je Schritt und Rückfrage, wenn spätere Schritte betroffen sind. */
import type { Feature3D } from "./model3d";

function el<K extends keyof HTMLElementTagNameMap>(tag: K, a: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(a)) if (k === "text") e.textContent = v; else e.setAttribute(k, v);
  e.append(...kids);
  return e;
}
export interface MenuItem { id: string; text: string; run: () => void; off?: string; danger?: boolean }

/** kleines Menü am Knopf; schließt sich beim Antippen daneben */
export function treeMenu(anchor: HTMLElement, title: string, items: MenuItem[]): void {
  document.getElementById("w3-treemenu")?.remove();
  const box = el("div", { class: "w3-treemenu", id: "w3-treemenu", role: "menu", "aria-label": title }, el("div", { class: "w3-tm-title", text: title }));
  const close = () => { box.remove(); document.removeEventListener("pointerdown", out, true); };
  const out = (e: Event) => { if (!box.contains(e.target as Node)) close(); };
  for (const it of items) {
    const b = el("button", { type: "button", role: "menuitem", id: `w3-tm-${it.id}`, text: it.text, class: it.danger ? "danger" : "" });
    if (it.off) { b.disabled = true; b.title = it.off; }
    b.addEventListener("click", () => { close(); it.run(); });
    box.append(b);
  }
  box.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); anchor.focus(); } });
  document.body.append(box);
  const r = anchor.getBoundingClientRect();
  box.style.left = `${Math.max(8, Math.min(innerWidth - box.offsetWidth - 8, r.left))}px`;
  box.style.top = `${Math.max(8, Math.min(innerHeight - box.offsetHeight - 8, r.bottom + 2))}px`;
  setTimeout(() => document.addEventListener("pointerdown", out, true), 0);
  box.querySelector<HTMLElement>("button:not(:disabled)")?.focus({ preventScroll: true });
}

/** Vor dem Löschen/Unterdrücken: welche späteren Schritte darauf aufbauen und was mit ihnen geschehen soll. */
export function affectedDialog(o: { what: "delete" | "suppress"; name: string; affected: Feature3D[]; all: () => void; only: () => void }): void {
  document.getElementById("w3-affected")?.remove();
  const n = o.affected.length, verb = o.what === "delete" ? "löschen" : "unterdrücken";
  const dlg = el("dialog", { class: "w3-affected", id: "w3-affected", "aria-label": "Betroffene Schritte" });
  const btn = (id: string, text: string, cls: string, fn: () => void) => { const b = el("button", { type: "button", id, class: cls, text }); b.addEventListener("click", () => { dlg.close(); dlg.remove(); fn(); }); return b; };
  dlg.append(
    el("h2", { text: `„${o.name}“ ${verb}?` }),
    el("p", { text: n === 1 ? "Ein späterer Schritt baut darauf auf:" : `${n} spätere Schritte bauen darauf auf:` }),
    el("ul", { id: "w3-affected-list" }, ...o.affected.map((f) => el("li", { text: f.name }))),
    el("p", { class: "help", text: `Wird nur „${o.name}“ ${o.what === "delete" ? "gelöscht" : "unterdrückt"}, ${n === 1 ? "bleibt der andere Schritt" : "bleiben die anderen Schritte"} im Baum stehen, wird rot angezeigt und nicht berechnet, bis du ihm eine neue Grundlage gibst. Rückgängig holt alles zurück.` }),
    el("div", { class: "edge-actions" },
      btn("w3-affected-all", `Alle ${n + 1} ${verb}`, "btn-create", o.all),
      btn("w3-affected-only", `Nur diesen ${verb}`, "", o.only),
      btn("w3-affected-cancel", "Abbrechen", "", () => { /* nichts */ })));
  dlg.addEventListener("cancel", () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}
