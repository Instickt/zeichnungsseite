/**
 * Modellbrowser (links): alle Elemente der Zeichnung als Baum mit Ordnern.
 * Antippen wählt das Element auf der Zeichenfläche aus. Ein Punkt zeigt,
 * ob zu dem Element noch Angaben fehlen (aus der Prüfung „Fehlende Angaben“).
 * Es werden keine Werte erfunden – angezeigt wird nur, was der Nutzer eingetragen hat.
 */
import type { Editor } from "./editor";
import { findIssues } from "./measure";
import { holeKindLabel, type Shape } from "./model";
import { SLOT_DEPTH_LABEL } from "./slot";
import { icon } from "./icons";

interface Leaf { id: string; label: string; detail: string; issue: "missing" | "warning" | null; suggestion: boolean; focus?: string }
interface Folder { key: string; label: string; icon: string; items: Leaf[] }

const KEY = "zeichnungsseite:modellbrowser";

export class ModelBrowser {
  private list: HTMLElement;
  private search: HTMLInputElement;
  private collapsed = new Set<string>();

  constructor(root: HTMLElement, private editor: Editor, private fmt: () => (mm: number) => string) {
    const head = document.createElement("div");
    head.className = "mb-head";
    const title = document.createElement("span");
    title.className = "mb-title";
    title.append(icon("tree", 16), document.createTextNode(" Modellbrowser"));
    head.append(title);
    this.search = document.createElement("input");
    this.search.type = "search";
    this.search.id = "mb-search";
    this.search.placeholder = "Elemente filtern …";
    this.search.setAttribute("aria-label", "Elemente im Modellbrowser filtern");
    this.search.addEventListener("input", () => this.render());
    this.list = document.createElement("div");
    this.list.className = "mb-tree";
    this.list.setAttribute("role", "tree");
    root.append(head, this.search, this.list);
    editor.subscribe(() => this.render());
  }

  /** Sichtbarkeit des Modellbrowsers (lokal gemerkt). */
  static setupToggle(button: HTMLButtonElement): void {
    const apply = (hidden: boolean) => {
      document.body.classList.toggle("browser-hidden", hidden);
      button.setAttribute("aria-pressed", String(!hidden));
    };
    let hidden = false;
    try { hidden = localStorage.getItem(KEY) === "aus"; } catch { /* privates Fenster */ }
    apply(hidden);
    button.addEventListener("click", () => {
      hidden = !document.body.classList.contains("browser-hidden");
      apply(hidden);
      try { localStorage.setItem(KEY, hidden ? "aus" : "an"); } catch { /* egal */ }
    });
  }

  private folders(): Folder[] {
    const p = this.editor.project;
    const fmt = this.fmt();
    const issues = findIssues(p, fmt);
    const issueOf = (id: string): Leaf["issue"] => {
      const own = issues.filter((i) => i.target === id);
      if (own.some((i) => i.level === "missing")) return "missing";
      return own.some((i) => i.level === "warning") ? "warning" : null;
    };
    const num = (v: number | null | undefined) => (v == null ? "fehlt" : fmt(v));
    // geschätzte (nur gezeichnete) Werte mit „≈“ kennzeichnen, bestätigte ohne
    const val = (v: number, st: "estimated" | "confirmed") => (st === "confirmed" ? fmt(v) : `≈ ${fmt(v)}`);
    if (p.part === "shaft") {
      const segs: Leaf[] = p.shaft.segments.map((s, i) => ({
        id: s.id, label: `Absatz ${i + 1}`, detail: `Ø ${num(s.diameter)} · L ${num(s.length)}`,
        issue: s.diameter == null || s.length == null ? "missing" : null, suggestion: false, focus: `sh-${i}-d`,
      }));
      return [{ key: "shaft", label: "Welle – Absätze", icon: "shaft", items: segs }];
    }
    const by = (k: Shape["kind"]) => p.shapes.filter((s) => s.kind === k);
    const leaf = (s: Shape, label: string, detail: string): Leaf => ({ id: s.id, label, detail, issue: issueOf(s.id), suggestion: s.origin === "suggestion" });
    const contours = by("contour").map((s, i) => s.kind === "contour"
      ? leaf(s, i === 0 ? "Außenkontur" : `Kontur ${i + 1}`, `${s.points.length} Eckpunkte${s.closed ? "" : " · offen"}`) : null!);
    const holes = by("hole").map((s, i) => s.kind === "hole" ? leaf(s, `Bohrung ${i + 1}`, `Ø ${val(s.diameter, s.diameterStatus)} · ${holeKindLabel(s)}`) : null!);
    const slots = by("slot").map((s, i) => s.kind === "slot"
      ? leaf(s, s.depthType === "through" ? `Langloch ${i + 1}` : `Nut ${i + 1}`, `B ${val(s.width, s.widthStatus)} · ${SLOT_DEPTH_LABEL[s.depthType]}`) : null!);
    const notches = by("notch").map((s, i) => s.kind === "notch" ? leaf(s, `Offene Nut ${i + 1}`, `B ${val(s.width, s.widthStatus)} · T ${val(s.length, s.lengthStatus)}`) : null!);
    const steps = by("step").map((s, i) => s.kind === "step" ? leaf(s, `Absatz ${i + 1}`, `B ${val(s.width, s.widthStatus)}`) : null!);
    const sketch: Leaf[] = p.sketch.map((s, i) => ({ id: s.id, label: `Strich ${i + 1}`, detail: `${s.points.length} Punkte`, issue: null, suggestion: false }));
    return [
      { key: "contour", label: "Konturen", icon: "contour", items: contours },
      { key: "hole", label: "Bohrungen", icon: "hole", items: holes },
      { key: "slot", label: "Langlöcher und Nuten", icon: "langloch", items: slots },
      { key: "notch", label: "Offene Nuten", icon: "notch", items: notches },
      { key: "step", label: "Absätze", icon: "step", items: steps },
      { key: "sketch", label: "Skizze", icon: "sketch", items: sketch },
    ];
  }

  render(): void {
    const q = this.search.value.trim().toLowerCase();
    const sel = this.editor.selection;
    const p = this.editor.project;
    const rootItem = document.createElement("div");
    rootItem.className = "mb-root";
    rootItem.append(icon("part", 16), document.createTextNode(` ${p.meta.title.trim() || "Unbenanntes Teil"} (${p.part === "shaft" ? "Welle" : "Platte"})`));
    const out: HTMLElement[] = [rootItem];
    for (const f of this.folders()) {
      const items = q ? f.items.filter((l) => `${l.label} ${l.detail}`.toLowerCase().includes(q)) : f.items;
      if (q && items.length === 0) continue;
      const open = !this.collapsed.has(f.key) || !!q;
      const fb = document.createElement("button");
      fb.type = "button";
      fb.className = "mb-folder";
      fb.setAttribute("aria-expanded", String(open));
      fb.dataset.folder = f.key;
      const caret = document.createElement("span");
      caret.className = "mb-caret";
      caret.textContent = open ? "▾" : "▸";
      const count = document.createElement("span");
      count.className = "mb-count";
      count.textContent = String(items.length);
      fb.append(caret, icon(f.icon, 16), document.createTextNode(" " + f.label), count);
      fb.addEventListener("click", () => {
        if (this.collapsed.has(f.key)) this.collapsed.delete(f.key); else this.collapsed.add(f.key);
        this.render();
      });
      out.push(fb);
      if (!open) continue;
      if (items.length === 0) {
        const e = document.createElement("div");
        e.className = "mb-empty";
        e.textContent = "– keine –";
        out.push(e);
      }
      for (const l of items) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "mb-item" + (l.suggestion ? " is-suggestion" : "");
        b.setAttribute("role", "treeitem");
        b.setAttribute("aria-selected", String(sel === l.id));
        b.dataset.id = l.id;
        const dot = document.createElement("span");
        dot.className = "mb-dot " + (l.issue ?? "ok");
        dot.title = l.issue === "missing" ? "Angaben fehlen" : l.issue === "warning" ? "Bitte prüfen" : "Vollständig";
        const name = document.createElement("span");
        name.className = "mb-name";
        name.textContent = l.label + (l.suggestion ? " (Vorschlag)" : "");
        const det = document.createElement("span");
        det.className = "mb-detail";
        det.textContent = l.detail;
        b.append(dot, name, det);
        b.addEventListener("click", () => {
          if (l.focus) document.getElementById(l.focus)?.focus();
          else this.editor.select(l.id);
        });
        out.push(b);
      }
    }
    this.list.replaceChildren(...out);
  }
}
