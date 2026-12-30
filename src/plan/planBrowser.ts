/**
 * Modellbrowser der Leitungsplanung (links, bkbCAD-X-Design):
 * Elemente des aktuellen Blatts in Ordnern, mit Filter und Status-Punkt.
 * Zeigt nur eingetragene Werte; fehlende stehen als „fehlt“ da.
 */
import { icon } from "../icons";
import { area, offers } from "./areas";
import type { PlanEditor } from "./editor";
import type { PlanElement } from "./model";
import { DEVICE_KIND, FITTING_KIND, MEDIUM, PIPE_KIND, fittingOf } from "./elements";
import { ownLength } from "./levels";
import { planIssues } from "./issues";
import { elementTitle } from "./props";
import { elView } from "../elektro/draw";
import { KIND, area as sqm, devName, height } from "../elektro/model";

interface Folder { key: string; label: string; icon: string; match: (e: PlanElement) => boolean }
const FOLDERS: Folder[] = [
  { key: "pipe", label: "Leitungen", icon: "pipe", match: (e) => e.type === "pipe" },
  { key: "duct", label: "Luftkanäle", icon: "duct", match: (e) => e.type === "duct" && e.medium !== "kabel" },
  { key: "cable", label: "Kabelkanäle", icon: "cable", match: (e) => e.type === "duct" && e.medium === "kabel" },
  { key: "fitting", label: "Formteile", icon: "fitting", match: (e) => e.type === "fitting" },
  { key: "device", label: "Geräte", icon: "device", match: (e) => e.type === "device" },
  { key: "edev", label: "Elektro-Bauteile", icon: "el-socket", match: (e) => e.type === "edev" },
  { key: "note", label: "Hinweise", icon: "note", match: (e) => e.type === "note" },
  { key: "measure", label: "Messungen", icon: "measure", match: (e) => e.type === "measure" },
];

export class PlanBrowser {
  private list: HTMLElement;
  private search: HTMLInputElement;
  private collapsed = new Set<string>();

  constructor(root: HTMLElement, private editor: PlanEditor, private len: (l: number) => string, private onPick: (id: string) => void) {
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
  }

  private describe(e: PlanElement): { label: string; detail: string } {
    const name = "label" in e && e.label.trim() ? e.label.trim() : "";
    switch (e.type) {
      case "pipe": return { label: name || PIPE_KIND[e.kind].label, detail: `${PIPE_KIND[e.kind].short} · ${e.dimension.trim() || (e.diameter == null ? "Dimension fehlt" : `Ø ${e.diameter} mm`)} · ${this.len(ownLength(e))}` };
      case "duct": {
        const size = e.shape === "round" ? (e.diameter == null ? "Ø fehlt" : `Ø ${e.diameter} mm`) : `${e.width ?? "?"} × ${e.height ?? "?"} mm`;
        return { label: name || MEDIUM[e.medium].label, detail: `${size} · ${this.len(ownLength(e))}` };
      }
      case "fitting": return { label: name || FITTING_KIND[e.kind], detail: fittingOf(e).short };
      case "device": return { label: name || e.part?.name || DEVICE_KIND[e.kind].label, detail: [e.part ? "Eigenes Teil" : DEVICE_KIND[e.kind].short, e.model.trim()].filter(Boolean).join(" · ") };
      case "edev": return { label: devName(e), detail: [e.circuit ? `F${e.circuit}` : "", KIND[e.kind].role === "licht" ? "" : `${Math.round(height(e) / 10)} cm`].filter(Boolean).join(" · ") };
      case "note": return { label: e.text.trim().slice(0, 40) || "Hinweis", detail: "Hinweis" };
      case "measure": return { label: "Messung", detail: this.len(Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y)) };
      default: return { label: elementTitle(e as PlanElement), detail: "" };
    }
  }

  /** Bereich Elektro: Stromkreise mit Sicherung und Kabel, Räume mit Fläche */
  private electro(): HTMLElement[] {
    const v = elView(this.editor.page), out: HTMLElement[] = []; if (!v) return out;
    const folder = (key: string, label: string, ic: string, rows: { id: string; name: string; detail: string; color?: string; warn?: boolean }[]) => {
      if (!rows.length) return; const open = !this.collapsed.has(key), fb = document.createElement("button"); fb.type = "button"; fb.className = "mb-folder"; fb.dataset.folder = key; fb.setAttribute("aria-expanded", String(open));
      const c = document.createElement("span"), n = document.createElement("span"); c.className = "mb-caret"; c.textContent = open ? "▾" : "▸"; n.className = "mb-count"; n.textContent = String(rows.length);
      fb.append(c, icon(ic, 16), document.createTextNode(` ${label}`), n); fb.addEventListener("click", () => { if (open) this.collapsed.add(key); else this.collapsed.delete(key); this.render(); }); out.push(fb);
      if (open) for (const r of rows) {
        const b = document.createElement("button"), d = document.createElement("span"), a = document.createElement("span"), t = document.createElement("span"); b.type = "button"; b.className = "mb-item"; b.dataset.id = r.id; b.setAttribute("role", "treeitem"); d.className = `mb-dot ${r.warn ? "warning" : "ok"}`; if (r.color) d.style.background = r.color;
        a.className = "mb-name"; a.textContent = r.name; t.className = "mb-detail"; t.textContent = r.detail; b.append(d, a, t); b.addEventListener("click", () => this.onPick(r.id)); out.push(b);
      }
    };
    folder("el-circuits", "Stromkreise", "el-circuit", (v.plan?.circuits ?? []).map((c) => ({ id: `circuit:${c.no}`, name: `${c.id} ${c.name}`, detail: `${c.cable.curve}${c.cable.fuse} · ${c.cableName.replace("NYM-J ", "")} · ${Math.round(c.route.far)} m`, color: c.cable.ok ? c.color : "#e5534b" })));
    folder("el-rooms", "Räume", "el-room", v.site.rooms.map((r) => { const d = v.site.devs.filter((x) => x.room === r.id), s = d.reduce((k, x) => k + (KIND[x.kind].sockets ?? 0), 0); return { id: `room:${r.id}`, name: r.name, detail: `${sqm(r).toLocaleString("de-DE", { maximumFractionDigits: 1 })} m² · ${s} Dosen`, warn: !s }; }));
    return out;
  }

  render(): void {
    const q = this.search.value.trim().toLowerCase();
    const page = this.editor.page;
    const issues = planIssues(this.editor.project, page);
    const levelOf = (id: string) => {
      const own = issues.filter((i) => i.target === id);
      if (own.some((i) => i.level === "missing")) return "missing";
      // offene Maße (nicht eingetragen) gelb markieren – nie als „vollständig“ ausgeben
      return own.some((i) => i.level === "warning") || open(id) ? "warning" : "ok";
    };
    const open = (id: string) => {
      const e = page.elements.find((x) => x.id === id);
      if (!e) return false;
      if (e.type === "pipe") return !e.dimension.trim() && e.diameter == null;
      if (e.type === "duct") return e.shape === "round" ? e.diameter == null : e.width == null || e.height == null;
      return false;
    };
    const rootItem = document.createElement("div");
    rootItem.className = "mb-root";
    rootItem.append(icon("sheet", 16), document.createTextNode(` ${page.name}`));
    const out: HTMLElement[] = [rootItem, ...(area() === "elektro" && !q ? this.electro() : [])];
    for (const f of FOLDERS) {
      const all = page.elements.filter(f.match).map((e) => ({ e, ...this.describe(e) }));
      const items = q ? all.filter((x) => `${x.label} ${x.detail}`.toLowerCase().includes(q)) : all;
      if (q && items.length === 0) continue;
      if (!q && all.length === 0 && ((f.key === "duct" || f.key === "fitting") && !offers(["lueftung"], area()) || f.key === "measure" || f.key === "note" || f.key === "edev")) continue;
      const open = !this.collapsed.has(f.key) || !!q;
      const fb = document.createElement("button");
      fb.type = "button";
      fb.className = "mb-folder";
      fb.dataset.folder = f.key;
      fb.setAttribute("aria-expanded", String(open));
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
        const d = document.createElement("div");
        d.className = "mb-empty";
        d.textContent = "– keine –";
        out.push(d);
      }
      for (const x of items) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "mb-item";
        b.dataset.id = x.e.id;
        b.setAttribute("role", "treeitem");
        b.setAttribute("aria-selected", String(this.editor.selection === x.e.id));
        const lv = levelOf(x.e.id);
        const dot = document.createElement("span");
        dot.className = `mb-dot ${lv}`;
        dot.title = lv === "missing" ? "Angaben fehlen" : lv === "warning" ? "Maße offen oder bitte prüfen" : "Keine offenen Angaben";
        const name = document.createElement("span");
        name.className = "mb-name";
        name.textContent = x.label;
        const det = document.createElement("span");
        det.className = "mb-detail";
        det.textContent = x.detail;
        b.append(dot, name, det);
        b.addEventListener("click", () => this.onPick(x.e.id));
        out.push(b);
      }
    }
    this.list.replaceChildren(...out);
  }
}
