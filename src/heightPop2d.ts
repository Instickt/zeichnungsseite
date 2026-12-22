/**
 * 2D-Zeichnung (Platte): Höhe des Teils (Materialstärke) wird nicht mehr rechts in der Leiste eingetragen, sondern
 * in einem kleinen Fenster „Wie hoch?“ abgefragt – von selbst, sobald die Außenkontur geschlossen ist bzw. ein Teil
 * angebaut wird, und jederzeit über das Schild „Höhe …“ oben links auf der Zeichenfläche.
 * Die Werte trägt nur der Nutzer ein; die App schlägt keine Höhe vor.
 */
import type { Editor } from "./editor";
import { autoPopsHeld } from "./toolPop";
import { attachedContours, outerContour } from "./measure";
import type { Contour } from "./model";
import { formatLength, fromMm, parseLength, type Unit } from "./units";

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "text") el.textContent = v;
    else el.setAttribute(k, v);
  }
  el.append(...children);
  return el;
}
const num = (mm: number, unit: Unit) => String(Math.round(fromMm(mm, unit) * 1e6) / 1e6).replace(".", ",");

/** Ereignis, mit dem andere Stellen (z. B. „Fehlende Angaben“) das Fenster öffnen */
export const HEIGHT_POP_EVENT = "bkb-height-pop";

/** Ereignis, mit dem das Fenster „Maße“ für ein Element geöffnet wird (detail = Kennung) */
export const DIMS_POP_EVENT = "bkb-dims-pop";

/** Ereignis für Passfedernut/Einstich der Welle (detail = „kw-Kennung“ bzw. „gr-Kennung“) */
export const SHAFT_CUT_EVENT = "bkb-shaft-cut";

export function setupHeightPop2D(o: { editor: Editor; host: HTMLElement; getUnit: () => Unit; toast: (t: string) => void }): { open(target?: string | null): void; close(): void } {
  const { editor, host } = o;
  const chips = h("div", { class: "h2d-chips", id: "h2d-chips" });
  host.append(chips);
  for (const t of ["pointerdown", "mousedown", "wheel", "dblclick"]) chips.addEventListener(t, (e) => e.stopPropagation());
  let win: HTMLDivElement | null = null;
  let openFor: string | null = null; // "plate" oder Kontur-id
  let dismissedPlate = false;
  let known = new Set<string>();
  let first = true;

  const isPlate = () => editor.project.part === "plate";
  /** Kontur, die eine eigene Höhe haben kann (angebaut oder Außenkontur mit Anbauten) */
  const partContour = (id: string | null): Contour | null => {
    if (!id) return null;
    const p = editor.project, add = attachedContours(p), outer = outerContour(p);
    const c = add.find((a) => a.id === id) ?? (outer?.id === id && add.length ? outer : null);
    return c ?? null;
  };

  const close = () => { win?.remove(); win = null; openFor = null; };
  // Klick daneben (z. B. auf die Zeichenfläche) schließt das Fenster ohne Änderung
  document.addEventListener("pointerdown", (e) => {
    if (!win || win.contains(e.target as Node) || chips.contains(e.target as Node)) return;
    if (openFor === "plate") dismissedPlate = true;
    close();
  }, { capture: true });

  const open = (target: string | null = "plate") => {
    if (!isPlate() || !outerContour(editor.project)) return;
    const c = target && target !== "plate" ? partContour(target) : null;
    close();
    const unit = o.getUnit();
    const plateT = editor.project.meta.thickness;
    openFor = c ? c.id : "plate";
    const inp = h("input", { id: "h2d-height", type: "text", inputmode: "decimal", autocomplete: "off", placeholder: c ? (plateT !== null ? `wie Platte: ${num(plateT, unit)}` : "wie Platte") : "fehlt", "aria-label": `Höhe in ${unit}`, "aria-describedby": "h2d-err" }) as HTMLInputElement;
    const cur = c ? c.thickness : plateT;
    if (cur != null) inp.value = num(cur, unit);
    const err = h("div", { id: "h2d-err", class: "field-error", role: "alert" });
    const x = h("button", { type: "button", class: "w3-pw-x", id: "h2d-x", text: "×", title: "Schließen", "aria-label": "Schließen" });
    const cancel = h("button", { type: "button", id: "h2d-cancel", text: "Abbrechen" });
    const ok = h("button", { type: "button", id: "h2d-ok", class: "btn-create", text: "Übernehmen" });
    const nav = h("div", { class: "w3-pw-nav" }, cancel, ok);
    const body = h("div", { class: "w3-pw-body" },
      h("label", { class: "w3-pw-f w3-hp-f" }, h("span", { text: c ? "Höhe dieses Teils" : "Höhe des Teils (Materialstärke)" }), inp, h("span", { class: "w3-dimu", text: unit })),
      err);
    if (c) {
      const like = h("button", { type: "button", id: "h2d-like-plate", text: "wie Platte" });
      like.addEventListener("click", () => { inp.value = ""; commit(); });
      body.append(h("div", { class: "w3-pw-row" }, like));
    }
    body.append(h("p", { class: "help", text: c ? "Ein angebautes Stück kann höher sein als die Platte. Leer = so hoch wie die Platte." : "Die Höhe ist die Materialstärke der Platte – im 3D-Teil die Richtung nach oben. Später jederzeit über das Schild „Höhe“ oben links änderbar." }), nav);
    const commit = () => {
      const v = inp.value.trim();
      if (c) {
        const live = editor.project.shapes.find((s) => s.id === c.id) as Contour | undefined;
        if (!live) return close();
        if (!v) { if (live.thickness != null) editor.commit("Teil: Höhe wie Platte", (p) => { const cc = p.shapes.find((s) => s.id === c.id) as Contour; delete cc.thickness; }); return close(); }
        const r = parseLength(v, unit);
        if (!r.ok) { err.textContent = r.error; return; }
        if (!(r.mm > 0)) { err.textContent = "Die Höhe muss größer als 0 sein."; return; }
        close();
        if (live.thickness == null || Math.abs(live.thickness - r.mm) > 1e-9) editor.commit(`Teil: Höhe ${formatLength(r.mm, unit)}`, (p) => { (p.shapes.find((s) => s.id === c.id) as Contour).thickness = r.mm; });
        return;
      }
      if (!v) { dismissedPlate = true; close(); if (editor.project.meta.thickness !== null) editor.commit("Höhe entfernen", (p) => (p.meta.thickness = null)); return; }
      const r = parseLength(v, unit);
      if (!r.ok) { err.textContent = r.error; return; }
      if (!(r.mm > 0)) { err.textContent = "Die Höhe muss größer als 0 sein."; return; }
      close();
      if (editor.project.meta.thickness !== r.mm) editor.commit(`Höhe = ${formatLength(r.mm, unit)}`, (p) => (p.meta.thickness = r.mm));
    };
    const dismiss = () => { if (openFor === "plate") dismissedPlate = true; close(); };
    x.addEventListener("click", dismiss);
    cancel.addEventListener("click", dismiss);
    ok.addEventListener("click", commit);
    inp.addEventListener("input", () => (err.textContent = ""));
    const w = h("div", { class: "w3-patwiz w3-hpop h2d-pop", id: "h2d-pop", role: "dialog", "aria-label": "Höhe eingeben" },
      h("div", { class: "w3-pw-head" }, h("strong", { text: c ? "Angebautes Teil – wie hoch?" : "Wie hoch ist das Teil?" }), x), body);
    w.addEventListener("keydown", (e) => {
      e.stopPropagation();
      const mod = e.ctrlKey || e.metaKey;
      // Tastenkürzel der Zeichenfläche (Strg+Z, Esc, Werkzeugbuchstaben …) schließen das Fenster und wirken wie gewohnt
      const passOn = e.key === "Escape" || (mod && /^[a-z]$/i.test(e.key) && !/^[cvx]$/i.test(e.key)) || (!mod && /^[a-z]$/i.test(e.key) && !inp.value.trim());
      if (passOn) {
        e.preventDefault();
        dismiss();
        document.body.dispatchEvent(new KeyboardEvent("keydown", { key: e.key, code: e.code, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, altKey: e.altKey, bubbles: true, cancelable: true }));
      }
      else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); commit(); }
    });
    for (const t of ["pointerdown", "mousedown", "click", "wheel", "dblclick"]) w.addEventListener(t, (e) => e.stopPropagation());
    host.append(w);
    win = w;
    inp.focus(); inp.select();
  };

  /** Welle: vorhandene Passfedernuten und Einstiche zum Ändern */
  const shaftChips = () => {
    const sh = editor.project.shaft;
    const list = [...(sh.keyways ?? []).map((k, i) => [`kw-${k.id}`, `Passfedernut ${i + 1}`, Object.values(k).some((v) => v === null)] as const), ...(sh.grooves ?? []).map((g, i) => [`gr-${g.id}`, `Einstich ${i + 1}`, Object.values(g).some((v) => v === null)] as const)];
    const sig = "shaft§" + JSON.stringify(list);
    if (chips.dataset.sig === sig) return;
    chips.dataset.sig = sig;
    chips.hidden = !list.length;
    chips.replaceChildren(...list.map(([id, name, miss]) => {
      const b = h("button", { type: "button", class: `h2d-chip${miss ? " is-missing" : ""}`, "data-cut": id, title: `${name} ändern oder entfernen` }, h("span", { class: "h2d-k", text: name }), h("span", { class: "h2d-pen", text: "✎" }));
      b.addEventListener("click", () => window.dispatchEvent(new CustomEvent(SHAFT_CUT_EVENT, { detail: id })));
      return b;
    }));
  };

  const updateChips = () => {
    const p = editor.project;
    if (p.part === "shaft") { shaftChips(); return; }
    const outer = outerContour(p);
    // „Maße“ der gewählten Form (Linie, Bogen, Kreis, Ellipse, Ausschnitt …)
    const cur = isPlate() && editor.selected.length === 1 ? editor.findItem(editor.selection) : undefined;
    const dims = cur?.kind === "contour" && cur.origin === "user" && !cur.locked && (cur.edgeStatus.length <= 16 || !!cur.ellipse) ? cur : null;
    if (!isPlate() || (!outer && !dims)) { chips.replaceChildren(); chips.dataset.sig = ""; chips.hidden = true; return; }
    chips.hidden = false;
    const unit = o.getUnit();
    const t = p.meta.thickness;
    const plate = h("button", { type: "button", id: "h2d-chip", class: `h2d-chip${t === null ? " is-missing" : ""}`, title: "Höhe des Teils (Materialstärke) eintragen oder ändern" },
      h("span", { class: "h2d-k", text: "Höhe" }), h("strong", { text: t === null ? "fehlt" : formatLength(t, unit) }), h("span", { class: "h2d-pen", text: "✎" }));
    plate.addEventListener("click", () => open("plate"));
    const kids: HTMLElement[] = outer ? [plate] : [];
    if (dims) {
      const b = h("button", { type: "button", id: "h2d-chip-dims", class: `h2d-chip${dims.edgeStatus.every((s) => s === "confirmed") ? "" : " is-missing"}`, title: "Maße der gewählten Form eintragen" }, h("span", { class: "h2d-k", text: "Maße" }), h("span", { class: "h2d-pen", text: "✎" }));
      b.addEventListener("click", () => window.dispatchEvent(new CustomEvent(DIMS_POP_EVENT, { detail: editor.selection })));
      kids.push(b);
    }
    const sel = partContour(editor.selection);
    if (sel) {
      const b = h("button", { type: "button", id: "h2d-chip-part", class: "h2d-chip", title: "Höhe des gewählten Teils" },
        h("span", { class: "h2d-k", text: "Höhe dieses Teils" }), h("strong", { text: sel.thickness != null ? formatLength(sel.thickness, unit) : "wie Platte" }), h("span", { class: "h2d-pen", text: "✎" }));
      b.addEventListener("click", () => open(sel.id));
      kids.push(b);
    }
    const sig = kids.map((k) => k.id + "|" + k.className + "|" + k.textContent).join("§");
    if (chips.dataset.sig === sig) return;
    chips.dataset.sig = sig;
    chips.replaceChildren(...kids);
  };

  const auto = () => {
    const p = editor.project;
    const outer = isPlate() ? outerContour(p) : null;
    const add = outer ? attachedContours(p) : [];
    const ids = new Set(add.map((a) => a.id));
    if (!outer) { dismissedPlate = false; known = ids; first = false; if (win) close(); return; }
    if (win) {
      if (openFor !== "plate" && !partContour(openFor)) close();
      known = ids; first = false;
      return;
    }
    const fresh = first ? [] : add.filter((a) => !known.has(a.id) && a.thickness == null);
    // solange ein anderes Eingabefenster offen ist, später fragen (dann erneut geprüft)
    if (autoPopsHeld() && !first) return;
    known = ids;
    const wasFirst = first;
    first = false;
    if (p.meta.thickness === null && !dismissedPlate && !wasFirst) { queueMicrotask(() => { if (!win && !autoPopsHeld()) open("plate"); }); return; }
    if (fresh.length) queueMicrotask(() => { if (!win && !autoPopsHeld()) open(fresh[fresh.length - 1].id); });
  };

  editor.subscribe(() => { updateChips(); auto(); });
  window.addEventListener(HEIGHT_POP_EVENT, (e) => open((e as CustomEvent<string | null>).detail ?? "plate"));
  updateChips();
  auto();
  return { open, close };
}
