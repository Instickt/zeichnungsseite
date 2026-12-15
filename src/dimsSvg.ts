/**
 * Maßlinien zeichnen (gemeinsam für die 2D-Zeichnung und die Skizzen im 3D-CAD): Maßhilfslinien,
 * Maßlinie mit Schrägstrichen, Zahl auf hellem Grund. Änderbare Maße bekommen die Klasse „is-edit“
 * und lösen bei Doppelklick `onEdit` aus.
 */
import type { DimItem, UV } from "./cad/sketchDims";

const NS = "http://www.w3.org/2000/svg";
const el = (tag: string, a: Record<string, string | number>) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); return e; };

/** `map` = Weltpunkt → Koordinaten von `parent`; `px` = Einheiten von `parent` je Bildschirmpixel. */
export function renderDimItems(parent: Element, items: DimItem[], map: (q: UV) => { x: number; y: number }, px: number, onEdit?: (it: DimItem, anchor: Element) => void): void {
  parent.replaceChildren();
  const line = (a: { x: number; y: number }, b: { x: number; y: number }, cls: string) => parent.append(el("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: cls, "stroke-width": 1.2 * px }));
  items.forEach((it, i) => {
    let mid: { x: number; y: number };
    if (it.axis === "label") {
      const A = map(it.a), B = map(it.b);
      mid = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
    } else {
      const A2: UV = it.axis === "x" ? { u: it.a.u, v: it.level } : { u: it.level, v: it.a.v };
      const B2: UV = it.axis === "x" ? { u: it.b.u, v: it.level } : { u: it.level, v: it.b.v };
      const a = map(it.a), b = map(it.b), A = map(A2), B = map(B2);
      line(a, A, "dimx-ext"); line(b, B, "dimx-ext"); line(A, B, "dimx-line");
      const t = 4 * px;
      for (const P of [A, B]) line({ x: P.x - t, y: P.y + t }, { x: P.x + t, y: P.y - t }, "dimx-line");
      mid = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
    }
    const fs = 11 * px;
    const w = (it.text.length * 0.62 + 0.8) * fs, hgt = fs * 1.45;
    const grp = el("g", { class: `dimx${it.edit && onEdit ? " is-edit" : ""}`, "data-dim": i, ...(it.edit ? { "data-field": it.edit.field, "data-sid": it.edit.sid } : {}) });
    grp.append(el("rect", { x: mid.x - w / 2, y: mid.y - hgt / 2, width: w, height: hgt, rx: 3 * px, class: "dimx-bg", "stroke-width": 0.6 * px }));
    const tx = el("text", { x: mid.x, y: mid.y + fs * 0.36, "font-size": fs, "text-anchor": "middle", class: "dimx-txt" });
    tx.textContent = it.text;
    grp.append(tx);
    if (it.edit && onEdit) {
      const title = el("title", {});
      title.textContent = "Doppelklick: Maß ändern";
      grp.append(title);
      grp.addEventListener("pointerdown", (e) => e.stopPropagation());
      grp.addEventListener("dblclick", (e) => { e.stopPropagation(); onEdit(it, grp); });
    }
    parent.append(grp);
  });
}

/** Kleines Eingabefeld direkt am Maß. Enter oder Verlassen übernimmt, Esc bricht ab. */
export function openDimInput(anchor: Element, value: number, apply: (v: number, raw: string) => void): void {
  document.getElementById("dim-edit")?.remove();
  const r = anchor.getBoundingClientRect();
  const inp = document.createElement("input");
  inp.id = "dim-edit"; inp.className = "dim-edit";
  inp.value = String(Math.round(value * 100) / 100).replace(".", ",");
  inp.setAttribute("inputmode", "decimal"); inp.setAttribute("autocomplete", "off"); inp.setAttribute("aria-label", "Maß in mm");
  inp.style.left = `${Math.round(r.left + r.width / 2 - 40)}px`; inp.style.top = `${Math.round(r.top + r.height / 2 - 14)}px`;
  document.body.append(inp);
  inp.focus(); inp.select();
  let done = false;
  const finish = (ok: boolean) => {
    if (done) return; done = true;
    inp.remove();
    if (ok) apply(Number(inp.value.trim().replace(",", ".")), inp.value);
  };
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); finish(true); } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(false); } e.stopPropagation(); });
  inp.addEventListener("blur", () => finish(true));
}
