/**
 * Nachträgliche Angaben auf dem fertigen Zeichnungsblatt: Maß, Durchmesser, Mittellinie, Hinweispfeil.
 * Die Leiste erscheint über der Vorschau. Gezeichnet wird in Blattkoordinaten (mm); die Werte
 * kommen aus dem Abstand auf dem Blatt geteilt durch den Maßstab (nichts wird erfunden).
 * Die Angaben stehen auch im PDF und SVG und lassen sich verschieben, ändern und löschen.
 */
import type { Editor } from "./editor";
import { SHEET_FONTS, SHEET_TEXT_SIZES, newId, type SheetFont, type SheetNote } from "./model";
import { noteText, notePrims, type Primitive, type SheetResult } from "./sheet";
import { sheetFrom3D } from "./cad/views3d";
import type { Point } from "./viewport";

type Tool = "select" | "dim" | "diam" | "center" | "note" | "text";
type TextNote = Extract<SheetNote, { kind: "text" }>;
const NS = "http://www.w3.org/2000/svg";
const SNAP_PX = 12;

const HINT: Record<Tool, string> = {
  select: `Angabe anklicken zum Auswählen, ziehen zum Verschieben, Doppelklick ändert den Text. ${globalThis.document?.documentElement.classList.contains("m") ? "„Löschen“ entfernt sie" : "Entf löscht"}.`,
  dim: "Maß: ersten Punkt anklicken, zweiten Punkt anklicken, dann die Lage der Maßlinie anklicken. Punkte rasten an Ecken und Kreismitten ein.",
  diam: "Durchmesser: auf den Kreis klicken, dann die Lage der Beschriftung anklicken.",
  center: "Mittellinie: Anfang und Ende anklicken. Nahezu waagerecht oder senkrecht wird gerade gezogen.",
  note: "Hinweispfeil: Pfeilspitze anklicken, dann die Lage des Textes anklicken und Text eingeben.",
  text: "Text: auf das Blatt klicken, wo der Text beginnen soll. Dann Text, Schriftart, Größe und Stil wählen.",
};

export class SheetNotesTool {
  private tool: Tool = "select";
  private pts: Point[] = [];
  private circle: { c: Point; r: number } | null = null;
  private sel: string | null = null;
  private drag: { id: string; from: Point; orig: SheetNote; moved: boolean } | null = null;
  private svg: SVGSVGElement | null = null;
  private sheet: SheetResult | null = null;
  private overlay: SVGGElement | null = null;
  private bar: HTMLElement;
  private hint: HTMLElement;
  private snaps: Point[] = [];
  private circles: { c: Point; r: number }[] = [];

  constructor(private editor: Editor, host: HTMLElement) {
    this.bar = document.createElement("div");
    this.bar.className = "sn-bar";
    this.bar.id = "sn-bar";
    this.bar.setAttribute("role", "toolbar");
    this.bar.setAttribute("aria-label", "Angaben auf dem Blatt ergänzen");
    const mk = (id: string, label: string, tool: Tool | null, title: string) => {
      const b = document.createElement("button");
      b.type = "button"; b.id = id; b.textContent = label; b.title = title;
      if (tool) { b.dataset.tool = tool; b.addEventListener("click", () => this.setTool(tool)); }
      this.bar.append(b);
      return b;
    };
    const lab = document.createElement("span");
    lab.className = "sn-label";
    lab.textContent = "Ergänzen:";
    this.bar.append(lab);
    mk("sn-select", "Auswählen", "select", "Angaben auswählen, verschieben, ändern");
    mk("sn-dim", "↔ Maß", "dim", "Längenmaß zwischen zwei Punkten");
    mk("sn-diam", "Ø Durchmesser", "diam", "Durchmesser eines Kreises");
    mk("sn-center", "─·─ Mittellinie", "center", "Mittel- bzw. Symmetrielinie");
    mk("sn-note", "↗ Hinweispfeil", "note", "Pfeil mit Text");
    mk("sn-textbtn", "T Text", "text", "Freier Text mit Schriftart, Größe, fett, kursiv, unterstrichen, durchgestrichen");
    const del = mk("sn-del", "Löschen", null, "Ausgewählte Angabe löschen (Entf)");
    del.addEventListener("click", () => this.deleteSel());
    this.hint = document.createElement("span");
    this.hint.className = "sn-hint";
    this.hint.id = "sn-hint";
    this.bar.append(this.hint);
    host.before(this.bar);
    this.updateBar();
    document.addEventListener("keydown", (e) => {
      if (!this.svg?.isConnected || (e.target as HTMLElement)?.closest?.("input, textarea, select")) return;
      if (e.key === "Escape" && (this.pts.length || this.circle || this.tool !== "select")) { e.preventDefault(); e.stopPropagation(); this.pts = []; this.circle = null; this.setTool("select"); }
      else if ((e.key === "Delete" || e.key === "Backspace") && this.sel) { e.preventDefault(); this.deleteSel(); }
    }, true);
  }

  private notes(): SheetNote[] { return this.editor.project.sheet.notes ?? []; }
  private src(): "2d" | "3d" { return sheetFrom3D() ? "3d" : "2d"; }

  setTool(t: Tool): void {
    this.tool = t; this.pts = []; this.circle = null;
    if (t !== "select") this.sel = null;
    this.updateBar(); this.drawOverlay(null);
  }

  private updateBar(): void {
    for (const b of this.bar.querySelectorAll<HTMLButtonElement>("button[data-tool]")) b.setAttribute("aria-pressed", String(b.dataset.tool === this.tool));
    (this.bar.querySelector("#sn-del") as HTMLButtonElement).disabled = !this.sel;
    this.hint.textContent = HINT[this.tool];
    this.svg?.classList.toggle("sn-drawing", this.tool !== "select");
  }

  /** Nach jedem Neuzeichnen der Vorschau aufrufen. */
  attach(svg: SVGSVGElement, sheet: SheetResult): void {
    this.svg = svg; this.sheet = sheet;
    this.collectSnaps(sheet.primitives);
    if (this.sel && !this.notes().some((n) => n.id === this.sel)) this.sel = null;
    this.overlay = document.createElementNS(NS, "g");
    this.overlay.setAttribute("id", "sn-overlay");
    this.overlay.setAttribute("pointer-events", "none");
    svg.append(this.overlay);
    svg.addEventListener("pointerdown", (e) => this.down(e));
    svg.addEventListener("pointermove", (e) => this.move(e));
    svg.addEventListener("pointerup", (e) => this.up(e));
    svg.addEventListener("dblclick", (e) => this.dbl(e));
    this.updateBar();
    this.drawOverlay(null);
  }

  private collectSnaps(prims: Primitive[]): void {
    const s: Point[] = [], c: { c: Point; r: number }[] = [];
    for (const p of prims) {
      if (p.t === "line" && p.kind !== "frame") s.push(p.a, p.b);
      else if ((p.t === "polyline" || p.t === "polygon") && p.kind !== "frame") {
        s.push(...p.pts);
        // Kreise aus Polylinien erkennen (Ansichten aus dem 3D-Teil): viele Punkte mit gleichem Abstand zur Mitte
        if (p.pts.length >= 12) {
          const cx = p.pts.reduce((a, q) => a + q.x, 0) / p.pts.length, cy = p.pts.reduce((a, q) => a + q.y, 0) / p.pts.length;
          const rs = p.pts.map((q) => Math.hypot(q.x - cx, q.y - cy));
          const r = rs.reduce((a, b) => a + b, 0) / rs.length;
          if (r > 0.3 && rs.every((x) => Math.abs(x - r) < Math.max(0.05, r * 0.03))) { c.push({ c: { x: cx, y: cy }, r }); s.push({ x: cx, y: cy }); }
        }
      } else if (p.t === "circle") { c.push({ c: p.c, r: p.r }); s.push(p.c, { x: p.c.x + p.r, y: p.c.y }, { x: p.c.x - p.r, y: p.c.y }, { x: p.c.x, y: p.c.y + p.r }, { x: p.c.x, y: p.c.y - p.r }); }
    }
    this.snaps = s; this.circles = c;
  }

  private toSheet(e: PointerEvent | MouseEvent): Point {
    const m = this.svg!.getScreenCTM()!.inverse();
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    return { x: p.x, y: p.y };
  }
  private mmPerPx(): number { const m = this.svg!.getScreenCTM()!; return 1 / Math.max(m.a, 1e-6); }
  private snap(p: Point): { p: Point; snapped: boolean } {
    const tol = SNAP_PX * this.mmPerPx();
    let best: Point | null = null, bd = tol;
    for (const q of this.snaps) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = q; } }
    return best ? { p: { ...best }, snapped: true } : { p, snapped: false };
  }
  private pickCircle(p: Point): { c: Point; r: number } | null {
    const tol = SNAP_PX * this.mmPerPx();
    let best: { c: Point; r: number } | null = null, bd = tol;
    for (const k of this.circles) { const d = Math.abs(Math.hypot(p.x - k.c.x, p.y - k.c.y) - k.r); if (d < bd) { bd = d; best = k; } }
    return best;
  }

  /** Abstand eines Punkts zu einer Angabe (für die Auswahl). */
  private hitNote(p: Point): SheetNote | null {
    const tol = 8 * this.mmPerPx() + 0.8;
    const scale = this.sheet?.scale ?? 1;
    let best: SheetNote | null = null, bd = tol;
    for (const n of this.notes()) {
      if (n.src !== this.src()) continue;
      for (const q of notePrims(n, scale)) {
        let d = Infinity;
        if (q.t === "line") d = segDist(p, q.a, q.b);
        else if (q.t === "text" && q.anchor === "start") { const w = q.text.length * q.size * 0.6; d = p.x >= q.p.x - 1 && p.x <= q.p.x + w + 1 && p.y >= q.p.y - q.size - 1 && p.y <= q.p.y + 1 ? 0 : Infinity; }
        else if (q.t === "text") d = Math.hypot(p.x - q.p.x, p.y - (q.p.y - q.size / 2)) - q.text.length * q.size * 0.3;
        else if (q.t === "arrow") d = Math.hypot(p.x - q.tip.x, p.y - q.tip.y);
        if (d < bd) { bd = d; best = n; }
      }
    }
    return best;
  }

  private down(e: PointerEvent): void {
    if (e.button !== 0) return;
    const raw = this.toSheet(e);
    if (this.tool === "select") {
      const n = this.hitNote(raw);
      this.sel = n?.id ?? null;
      if (n) { this.drag = { id: n.id, from: raw, orig: structuredClone(n), moved: false }; this.svg!.setPointerCapture(e.pointerId); }
      this.updateBar(); this.drawOverlay(null);
      e.preventDefault();
      return;
    }
    e.preventDefault();
    const { p } = this.snap(raw);
    const src = this.src();
    if (this.tool === "dim") {
      if (this.pts.length < 2) { if (this.pts.length === 1 && Math.hypot(p.x - this.pts[0].x, p.y - this.pts[0].y) < 0.2) return; this.pts.push(p); this.drawOverlay(raw); return; }
      const n = this.dimFrom(this.pts[0], this.pts[1], raw);
      this.add({ id: newId("sn"), src, ...n });
    } else if (this.tool === "diam") {
      if (!this.circle) { this.circle = this.pickCircle(raw); if (!this.circle) this.flash("Bitte genau auf einen Kreis klicken."); this.drawOverlay(raw); return; }
      this.add({ id: newId("sn"), src, kind: "diam", c: this.circle.c, r: this.circle.r, at: raw, text: "" });
    } else if (this.tool === "center") {
      if (this.pts.length < 1) { this.pts.push(p); this.drawOverlay(raw); return; }
      this.add({ id: newId("sn"), src, kind: "center", a: this.pts[0], b: straighten(this.pts[0], p) });
    } else if (this.tool === "text") {
      const at = raw;
      this.textForm(null, (t) => this.add({ id: newId("sn"), src, kind: "text", at, ...t }));
      return;
    } else if (this.tool === "note") {
      if (this.pts.length < 1) { this.pts.push(p); this.drawOverlay(raw); return; }
      const tip = this.pts[0], at = raw;
      this.pts = [];
      this.askText("", e.clientX, e.clientY, (t) => { if (t.trim()) this.add({ id: newId("sn"), src, kind: "note", tip, at, text: t.trim() }); else this.setTool("select"); });
    }
  }

  private dimFrom(a: Point, b: Point, at: Point): { kind: "dim"; a: Point; b: Point; at: Point; orient: "h" | "v"; text: string } {
    const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y);
    let orient: "h" | "v";
    if (dy < 0.2) orient = "h";
    else if (dx < 0.2) orient = "v";
    else {
      // Lage der Maßlinie entscheidet: außerhalb oben/unten → waagerecht, links/rechts → senkrecht
      const outY = at.y < Math.min(a.y, b.y) || at.y > Math.max(a.y, b.y);
      const outX = at.x < Math.min(a.x, b.x) || at.x > Math.max(a.x, b.x);
      orient = outY && !outX ? "h" : outX && !outY ? "v" : dx >= dy ? "h" : "v";
    }
    return { kind: "dim", a, b, at, orient, text: "" };
  }

  private add(n: SheetNote): void {
    this.editor.commit(n.kind === "dim" ? "Maß ergänzen" : n.kind === "diam" ? "Durchmesser ergänzen" : n.kind === "center" ? "Mittellinie ergänzen" : n.kind === "text" ? "Text ergänzen" : "Hinweis ergänzen", (p) => { (p.sheet.notes ??= []).push(n); });
    // ein Element je Werkzeugwahl, danach auswählen
    this.tool = "select"; this.pts = []; this.circle = null; this.sel = n.id;
    this.updateBar();
  }

  private move(e: PointerEvent): void {
    if (!this.svg) return;
    const raw = this.toSheet(e);
    if (this.drag) {
      const d = { x: raw.x - this.drag.from.x, y: raw.y - this.drag.from.y };
      if (!this.drag.moved && Math.hypot(d.x, d.y) < 2 * this.mmPerPx()) return;
      this.drag.moved = true;
      this.drawOverlay(raw, moved(this.drag.orig, d));
      return;
    }
    if (this.tool !== "select") this.drawOverlay(raw);
  }

  private up(e: PointerEvent): void {
    if (!this.drag) return;
    const dr = this.drag; this.drag = null;
    if (!dr.moved) return;
    const raw = this.toSheet(e);
    const d = { x: raw.x - dr.from.x, y: raw.y - dr.from.y };
    const nn = moved(dr.orig, d);
    this.editor.commit("Angabe verschieben", (p) => { const arr = p.sheet.notes ?? []; const i = arr.findIndex((x) => x.id === dr.id); if (i >= 0) arr[i] = nn; });
  }

  private dbl(e: MouseEvent): void {
    if (this.tool !== "select") return;
    const n = this.hitNote(this.toSheet(e));
    if (!n || n.kind === "center") return;
    if (n.kind === "text") {
      this.textForm(n, (t) => this.editor.commit("Text ändern", (p) => { const x = (p.sheet.notes ?? []).find((q) => q.id === n.id); if (x?.kind === "text") Object.assign(x, t); }));
      return;
    }
    const scale = this.sheet?.scale ?? 1;
    this.askText(noteText(n, scale), e.clientX, e.clientY, (t) => {
      this.editor.commit("Text der Angabe ändern", (p) => {
        const x = (p.sheet.notes ?? []).find((q) => q.id === n.id);
        if (x?.kind === "note") x.text = t.trim() || x.text;
        else if (x && x.kind !== "center") {
          // leer oder gleich dem automatischen Wert → automatisch lassen (passt sich dem Maßstab an)
          const auto = noteText({ ...x, text: "" }, scale);
          x.text = t.trim() === auto ? "" : t.trim();
        }
      });
    });
  }

  private deleteSel(): void {
    const id = this.sel;
    if (!id) return;
    this.sel = null;
    this.editor.commit("Angabe löschen", (p) => { p.sheet.notes = (p.sheet.notes ?? []).filter((n) => n.id !== id); });
    this.updateBar();
  }

  private askText(value: string, cx: number, cy: number, done: (t: string) => void): void {
    document.getElementById("sn-text")?.remove();
    const inp = document.createElement("input");
    inp.id = "sn-text"; inp.className = "dim-edit sn-text"; inp.value = value; inp.autocomplete = "off";
    inp.setAttribute("aria-label", "Text der Angabe");
    inp.placeholder = "Text eingeben, Enter";
    inp.style.left = `${Math.round(cx - 60)}px`; inp.style.top = `${Math.round(cy - 16)}px`;
    (this.svg?.closest("dialog") ?? document.body).append(inp);
    inp.focus(); inp.select();
    let fin = false;
    const finish = (ok: boolean) => { if (fin) return; fin = true; const v = inp.value; inp.remove(); if (ok) done(v); else this.setTool("select"); };
    inp.addEventListener("keydown", (ev) => { ev.stopPropagation(); if (ev.key === "Enter") { ev.preventDefault(); finish(true); } else if (ev.key === "Escape") { ev.preventDefault(); finish(false); } });
    inp.addEventListener("blur", () => finish(true));
  }

  /** Eingabefeld für freien Text: Text (mehrzeilig), Schriftart, Größe, fett/kursiv/unterstrichen/durchgestrichen. */
  private textForm(cur: TextNote | null, done: (t: Omit<TextNote, "id" | "src" | "kind" | "at">) => void): void {
    document.getElementById("sn-textform")?.remove();
    const box = document.createElement("div");
    box.id = "sn-textform"; box.className = "sn-textform"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Text auf dem Blatt");
    const ta = document.createElement("textarea");
    ta.id = "sn-tf-text"; ta.rows = 3; ta.value = cur?.text ?? ""; ta.placeholder = "Text eingeben (Umschalt+Enter = neue Zeile)";
    ta.setAttribute("aria-label", "Text");
    const font = document.createElement("select");
    font.id = "sn-tf-font"; font.setAttribute("aria-label", "Schriftart");
    for (const [k, v] of Object.entries(SHEET_FONTS)) { const o = document.createElement("option"); o.value = k; o.textContent = v.label; o.style.fontFamily = v.css; if ((cur?.font ?? "helvetica") === k) o.selected = true; font.append(o); }
    const size = document.createElement("select");
    size.id = "sn-tf-size"; size.setAttribute("aria-label", "Schrifthöhe in mm");
    for (const z of SHEET_TEXT_SIZES) { const o = document.createElement("option"); o.value = String(z); o.textContent = `${String(z).replace(".", ",")} mm`; if ((cur?.size ?? 3.5) === z) o.selected = true; size.append(o); }
    const tog = (id: string, label: string, title: string, on: boolean, style: string) => {
      const b = document.createElement("button");
      b.type = "button"; b.id = id; b.innerHTML = label; b.title = title; b.className = "sn-tf-tog"; b.setAttribute("aria-pressed", String(on)); b.setAttribute("style", style);
      b.addEventListener("click", () => { b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true")); preview(); });
      return b;
    };
    const bold = tog("sn-tf-bold", "F", "Fett", cur?.bold ?? false, "font-weight:800");
    const italic = tog("sn-tf-italic", "K", "Kursiv", cur?.italic ?? false, "font-style:italic");
    const under = tog("sn-tf-under", "U", "Unterstrichen", cur?.underline ?? false, "text-decoration:underline");
    const strike = tog("sn-tf-strike", "S", "Durchgestrichen", cur?.strike ?? false, "text-decoration:line-through");
    const pv = document.createElement("div");
    pv.className = "sn-tf-preview"; pv.id = "sn-tf-preview";
    const ok = document.createElement("button"); ok.type = "button"; ok.id = "sn-tf-ok"; ok.className = "primary"; ok.textContent = cur ? "Übernehmen" : "Text setzen";
    const cancel = document.createElement("button"); cancel.type = "button"; cancel.id = "sn-tf-cancel"; cancel.textContent = "Abbrechen";
    const on = (b: HTMLElement) => b.getAttribute("aria-pressed") === "true";
    const values = () => ({ text: ta.value.replace(/\s+$/, "").slice(0, 400), font: font.value as SheetFont, size: Number(size.value), bold: on(bold), italic: on(italic), underline: on(under), strike: on(strike) });
    const preview = () => {
      const v = values();
      pv.textContent = v.text || "Vorschau";
      pv.style.fontFamily = SHEET_FONTS[v.font].css; pv.style.fontWeight = v.bold ? "700" : "400"; pv.style.fontStyle = v.italic ? "italic" : "normal";
      pv.style.textDecoration = [v.underline ? "underline" : "", v.strike ? "line-through" : ""].filter(Boolean).join(" ") || "none";
      pv.style.fontSize = `${Math.min(28, 7 + v.size * 1.6)}px`;
    };
    for (const el of [ta, font, size]) el.addEventListener("input", preview);
    const close = () => { box.remove(); };
    const finish = () => {
      const v = values();
      if (!v.text.trim()) { ta.focus(); ta.placeholder = "Bitte Text eingeben"; return; }
      close(); done(v);
    };
    ok.addEventListener("click", finish);
    cancel.addEventListener("click", () => { close(); this.setTool("select"); });
    ta.addEventListener("keydown", (ev) => { ev.stopPropagation(); if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); finish(); } else if (ev.key === "Escape") { ev.preventDefault(); close(); this.setTool("select"); } });
    const row = (...els: HTMLElement[]) => { const d = document.createElement("div"); d.className = "sn-tf-row"; d.append(...els); return d; };
    const title = document.createElement("strong"); title.textContent = cur ? "Text ändern" : "Text auf dem Blatt";
    box.append(title, ta, row(font, size), row(bold, italic, under, strike), pv, row(ok, cancel));
    (this.svg?.closest("dialog") ?? document.body).append(box);
    preview();
    ta.focus();
  }

  private flash(msg: string): void { this.hint.textContent = msg; this.hint.classList.add("sn-warn"); setTimeout(() => { this.hint.classList.remove("sn-warn"); this.hint.textContent = HINT[this.tool]; }, 2500); }

  /** Vorschau beim Zeichnen, Einrastpunkt und Auswahl-Rahmen. */
  private drawOverlay(mouse: Point | null, dragPreview?: SheetNote): void {
    const g = this.overlay;
    if (!g || !this.sheet) return;
    g.replaceChildren();
    const scale = this.sheet.scale;
    const draw = (prims: Primitive[], color: string) => { for (const q of prims) g.append(primEl(q, color)); };
    const sel = this.notes().find((n) => n.id === this.sel);
    if (sel && !dragPreview) {
      for (const q of notePrims(sel, scale)) { const el = primEl(q, "#1a73e8"); el.setAttribute("stroke-width", "0.9"); el.setAttribute("opacity", "0.45"); g.append(el); }
    }
    if (dragPreview) draw(notePrims(dragPreview, scale), "#1a73e8");
    if (!mouse || this.tool === "select") return;
    const sn = this.snap(mouse);
    if (sn.snapped && this.tool !== "diam") {
      const r = 3 * this.mmPerPx();
      const s = document.createElementNS(NS, "rect");
      s.setAttribute("x", String(sn.p.x - r)); s.setAttribute("y", String(sn.p.y - r)); s.setAttribute("width", String(2 * r)); s.setAttribute("height", String(2 * r));
      s.setAttribute("fill", "none"); s.setAttribute("stroke", "#e8710a"); s.setAttribute("stroke-width", String(1.5 * this.mmPerPx()));
      g.append(s);
    }
    const p = sn.p, src = this.src(), id = "preview";
    let pv: SheetNote | null = null;
    if (this.tool === "dim" && this.pts.length === 1) pv = { id, src, kind: "center", a: this.pts[0], b: p };
    else if (this.tool === "dim" && this.pts.length === 2) pv = { id, src, ...this.dimFrom(this.pts[0], this.pts[1], mouse) };
    else if (this.tool === "diam") {
      const c = this.circle ?? this.pickCircle(mouse);
      if (c && this.circle) pv = { id, src, kind: "diam", c: c.c, r: c.r, at: mouse, text: "" };
      else if (c) { const k = document.createElementNS(NS, "circle"); k.setAttribute("cx", String(c.c.x)); k.setAttribute("cy", String(c.c.y)); k.setAttribute("r", String(c.r)); k.setAttribute("fill", "none"); k.setAttribute("stroke", "#e8710a"); k.setAttribute("stroke-width", "0.6"); g.append(k); }
    } else if (this.tool === "center" && this.pts.length === 1) pv = { id, src, kind: "center", a: this.pts[0], b: straighten(this.pts[0], p) };
    else if (this.tool === "note" && this.pts.length === 1) pv = { id, src, kind: "note", tip: this.pts[0], at: mouse, text: "Text" };
    if (pv) draw(notePrims(pv, scale), "#1a73e8");
  }
}

function segDist(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Fast waagerecht/senkrecht → gerade ziehen (bis 4°). */
function straighten(a: Point, b: Point): Point {
  const ang = Math.abs(Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI);
  if (ang < 4 || ang > 176) return { x: b.x, y: a.y };
  if (Math.abs(ang - 90) < 4) return { x: a.x, y: b.y };
  return b;
}

/** Verschieben: Maß → nur die Lage der Maßlinie; Durchmesser/Hinweis → Textlage; Mittellinie → ganz. */
function moved(n: SheetNote, d: Point): SheetNote {
  const add = (p: Point) => ({ x: p.x + d.x, y: p.y + d.y });
  if (n.kind === "dim") return { ...n, at: add(n.at) };
  if (n.kind === "diam") return { ...n, at: add(n.at) };
  if (n.kind === "note") return { ...n, at: add(n.at) };
  if (n.kind === "text") return { ...n, at: add(n.at) };
  return { ...n, a: add(n.a), b: add(n.b) };
}

function primEl(q: Primitive, color: string): SVGElement {
  if (q.t === "line") { const l = document.createElementNS(NS, "line"); l.setAttribute("x1", String(q.a.x)); l.setAttribute("y1", String(q.a.y)); l.setAttribute("x2", String(q.b.x)); l.setAttribute("y2", String(q.b.y)); l.setAttribute("stroke", color); l.setAttribute("stroke-width", "0.35"); if (q.kind === "center") l.setAttribute("stroke-dasharray", "6 1.5 1 1.5"); return l; }
  if (q.t === "arrow") { const s = document.createElementNS(NS, "path"); const L = 3, H = 0.9; const nx = -q.dir.y, ny = q.dir.x; const bx = q.tip.x - q.dir.x * L, by = q.tip.y - q.dir.y * L; s.setAttribute("d", `M${q.tip.x} ${q.tip.y}L${bx + nx * H} ${by + ny * H}L${bx - nx * H} ${by - ny * H}Z`); s.setAttribute("fill", color); return s; }
  if (q.t === "text") { const t = document.createElementNS(NS, "text"); t.setAttribute("x", String(q.p.x)); t.setAttribute("y", String(q.p.y)); t.setAttribute("font-size", String(q.size)); t.setAttribute("text-anchor", q.anchor); t.setAttribute("fill", color); t.setAttribute("font-family", SHEET_FONTS[q.font ?? "helvetica"].css); if (q.bold) t.setAttribute("font-weight", "bold"); if (q.italic) t.setAttribute("font-style", "italic"); if (q.underline || q.strike) t.setAttribute("text-decoration", [q.underline ? "underline" : "", q.strike ? "line-through" : ""].filter(Boolean).join(" ")); if (q.rotate) t.setAttribute("transform", `rotate(${q.rotate} ${q.p.x} ${q.p.y})`); t.textContent = q.text; return t; }
  return document.createElementNS(NS, "g");
}
