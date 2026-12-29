/**
 * Werkzeug „Gebäudeelemente“ der Leitungsplanung: Wände, Türen, Fenster und Decken zeichnen.
 *
 * - Leiste oben auf der Zeichenfläche: Element (Wand, Tür, Fenster, Decke) und Form (Rechteck, rund, Kontur).
 * - Wand/Decke: Form aufziehen (Rechteck/rund: ziehen oder zwei Klicks; Kontur: Punkte, Enter schließt).
 *   Danach fragt ein kleines Fenster an der Stelle nach der Höhe bzw. Dicke.
 * - Tür/Fenster: rastet an der nächsten Wand ein. Tür: 90 × 220 cm (Vorgabe), Leertaste dreht die Öffnung.
 * - Decke: braucht eine eigene Ebene (grün im Ebenen-Stapel); das Fenster dazu erklärt es mit Animation.
 * - Doppelklick auf ein Gebäudeelement: Maße im kleinen Fenster ändern.
 * Eingaben stehen nie in der rechten Leiste (Wunsch des Betreibers).
 */
import { wallMap } from "./drawMany";
import { svgEl } from "../canvas";
import type { Point, Viewport } from "../viewport";
import { CEILING_COLOR, DOOR_DEFAULT, ceilingLevels, isBuilding, nearestEdge, openingGeo, outlineOf, pointInPolygon, reattachOpening, rectFromCorners, rectThickness, setRectThickness, snapToWall } from "./building";
import { helpCeilingLevel } from "./buildingHelp";
import type { PlanEditor } from "./editor";
import { activeLevel, addLevel, formatHeight, hasLevels, levelOfElement, levelsOf } from "./levels";
import { newId, type BuildingShape, type Ceiling, type Opening, type PlanElement, type PlanPage, type PlanProject, type Wall } from "./model";
import { parsePlanLength } from "./units";

type Kind = "wall" | "door" | "window" | "ceiling";

export interface BuildingEnv {
  host: HTMLElement;
  editor: PlanEditor;
  viewport: () => Viewport;
  toast: (t: string, k?: "info" | "error") => void;
  snap: (p: Point) => Point;
  angleSnap: (from: Point, p: Point) => Point;
  render: () => void;
  /** nur die Vorschau neu zeichnen (die Maus hat sich bewegt, am Plan ändert sich nichts) */
  renderOver: () => void;
  /** Vorschau eines Elements in die Überlagerung zeichnen */
  drawPreview: (g: SVGGElement, e: PlanElement) => void;
  switchLevel: (id: string) => void;
  /** ist das Werkzeug gerade aktiv? */
  isActive: () => boolean;
  /** ist „Auswahl“ aktiv? */
  isSelectTool: () => boolean;
  /** Element fertig platziert: zurück zu „Auswahl“, das neue Element bleibt ausgewählt */
  placed: (id: string) => void;
  /** im Modus Gebäudeelemente auf ein vorhandenes Element getippt: zur Auswahl, Element greifen (ziehen = verschieben) */
  pick: (w: Point, ev: PointerEvent) => void;
  /** Wände, Türen und Fenster aus dem Grundriss erkennen */
  fromPlan: () => void;
  /** Haus grob mit dem Finger aufzeichnen */
  sketch: () => void;
  /** Dachschräge an einer Wand (ohne Angabe: Wand antippen) */
  roof: (wallId?: string) => void;
}

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (k === "text") el.textContent = v; else el.setAttribute(k, v);
  el.append(...children);
  return el;
};
const active = (p: PlanProject) => p.pages.find((x) => x.id === p.activePageId)!;
const parseM = (t: string) => parsePlanLength(t, "m");
const parseCm = (t: string) => parsePlanLength(t, "cm");
const fmtM = (mm: number) => (mm / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
const fmtCm = (mm: number) => (mm / 10).toLocaleString("de-DE", { maximumFractionDigits: 1 });

export function setupBuildingUi(env: BuildingEnv) {
  const { editor } = env;
  let kind: Kind = "wall";
  let shape: BuildingShape = "rect";
  /** Vorgaben für neue Türen und Fenster (mm); Tür: Standard des Betreibers */
  const doorSize = { width: DOOR_DEFAULT.width as number, height: DOOR_DEFAULT.height as number };
  const winSize: { width: number | null; height: number | null; sill: number | null } = { width: null, height: null, sill: null };
  let flip = 0;
  let lastWallHeight: number | null = null;
  let lastCeilingThickness: number | null = null;

  /* ---------- Leiste oben auf der Zeichenfläche ---------- */
  const bar = h("div", { class: "pl-bld-bar", id: "pl-bld-bar", role: "toolbar", "aria-label": "Gebäudeelemente" });
  bar.hidden = true;
  env.host.append(bar);
  const seg = (items: [string, string, string][], cur: string, pick: (v: string) => void) => {
    const s = h("div", { class: "pl-bld-seg" });
    for (const [v, id, label] of items) {
      const b = h("button", { type: "button", id, "aria-pressed": String(v === cur), text: label });
      b.addEventListener("click", () => { pick(v); renderBar(); env.render(); });
      s.append(b);
    }
    return s;
  };
  const numField = (id: string, label: string, value: number | null, unit: "cm" | "m", set: (v: number | null) => void, placeholder = "offen") => {
    const inp = h("input", { id, type: "text", inputmode: "decimal", autocomplete: "off", placeholder, class: "pl-bld-num" }) as HTMLInputElement;
    inp.value = value === null ? "" : unit === "m" ? fmtM(value) : fmtCm(value);
    inp.addEventListener("change", () => {
      if (!inp.value.trim()) { set(null); return; }
      const r = unit === "m" ? parseM(inp.value) : parseCm(inp.value);
      if (!r.ok) { env.toast(r.error, "error"); inp.value = value === null ? "" : unit === "m" ? fmtM(value) : fmtCm(value); return; }
      set(r.mm);
      env.render();
    });
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") inp.blur(); e.stopPropagation(); });
    return h("label", { class: "pl-bld-field", for: id }, label, inp, h("span", { class: "pl-bld-unit", text: unit }));
  };
  function renderBar(): void {
    const parts: HTMLElement[] = [h("span", { class: "pl-bld-lbl", text: "Element" }),
      seg([["wall", "pl-bld-wall", "Wand"], ["door", "pl-bld-door", "Tür"], ["window", "pl-bld-window", "Fenster"], ["ceiling", "pl-bld-ceiling", "Decke"]], kind, (v) => pickKind(v as Kind))];
    if (kind === "wall" || kind === "ceiling") {
      parts.push(h("span", { class: "pl-bld-lbl", text: "Form" }),
        seg([["rect", "pl-bld-rect", "Rechteck"], ["round", "pl-bld-round", "Rund"], ["contour", "pl-bld-contour", "Kontur (Punkte)"]], shape, (v) => { shape = v as BuildingShape; tool.reset(); }));
      if (shape === "contour" && tool.pts.length >= 3) {
        const done = h("button", { type: "button", id: "pl-bld-done", class: "primary", text: "Fertig (Enter)" });
        done.addEventListener("click", () => tool.finishContour());
        parts.push(done);
      }
    } else if (kind === "door") {
      parts.push(h("span", { class: "pl-bld-lbl", text: "Tür" }),
        numField("pl-bld-w", "Breite", doorSize.width, "cm", (v) => (doorSize.width = v ?? DOOR_DEFAULT.width), "90"),
        numField("pl-bld-h", "Höhe", doorSize.height, "cm", (v) => (doorSize.height = v ?? DOOR_DEFAULT.height), "220"),
        h("span", { class: "pl-bld-note", text: "Standard 90 × 220 cm, änderbar" }));
      const fl = h("button", { type: "button", id: "pl-bld-flip", text: "↻ Öffnung drehen (Leertaste)" });
      fl.addEventListener("click", () => { flip = (flip + 1) % 4; env.render(); });
      parts.push(fl);
    } else {
      parts.push(h("span", { class: "pl-bld-lbl", text: "Fenster" }),
        numField("pl-bld-w", "Breite", winSize.width, "cm", (v) => (winSize.width = v)),
        numField("pl-bld-h", "Höhe", winSize.height, "cm", (v) => (winSize.height = v)),
        numField("pl-bld-sill", "Brüstung", winSize.sill, "cm", (v) => (winSize.sill = v)),
        h("span", { class: "pl-bld-note", text: "freiwillig – leer = gestrichelter Platzhalter" }));
    }
    const auto = h("button", { type: "button", id: "pl-bld-auto", class: "pl-bld-auto", title: "Wände, Türen und Fenster im Grundriss erkennen und als Vorschau zeigen", text: "Aus Grundriss zeichnen" });
    auto.addEventListener("click", () => env.fromPlan());
    const free = h("button", { type: "button", id: "pl-bld-sketch", class: "pl-bld-auto", title: "Wände grob mit Finger oder Maus ziehen, dann Breite und Wandstärke eingeben", text: "Haus aufzeichnen" });
    free.addEventListener("click", () => env.sketch());
    const roof = h("button", { type: "button", id: "pl-bld-roof", class: "pl-bld-auto", title: "Wand antippen, dann Höhe an der Wand und Dachneigung eingeben", text: "Dachschräge" });
    roof.addEventListener("click", () => env.roof());
    bar.replaceChildren(auto, free, roof, ...parts);
  }
  function pickKind(k: Kind): void {
    kind = k;
    tool.reset();
    if (k === "ceiling") ensureCeilingLevel();
  }

  /* ---------- kleines Fenster an der Arbeitsstelle ---------- */
  const pop = h("div", { class: "pl-bld-pop", id: "pl-bld-pop", role: "dialog", "aria-label": "Gebäudeelement" });
  pop.hidden = true;
  env.host.append(pop);
  let popCancel: (() => void) | null = null;
  function closePop(cancelled: boolean): void {
    if (pop.hidden) return;
    pop.hidden = true;
    const c = popCancel;
    popCancel = null;
    if (cancelled) c?.();
  }
  function openPop(at: Point, title: string, fields: { id: string; label: string; unit: "m" | "cm"; value: number | null; required: boolean; placeholder?: string }[], extra: HTMLElement[], ok: (vals: (number | null)[]) => string | null, onCancel?: () => void): void {
    closePop(true);
    popCancel = onCancel ?? null;
    const inputs = fields.map((f) => {
      const inp = h("input", { id: f.id, type: "text", inputmode: "decimal", autocomplete: "off", placeholder: f.placeholder ?? (f.unit === "m" ? "z. B. 2,80" : "") }) as HTMLInputElement;
      if (f.value !== null) inp.value = f.unit === "m" ? fmtM(f.value) : fmtCm(f.value);
      return inp;
    });
    const err = h("div", { class: "field-error", role: "alert", id: "pl-bld-err" });
    const okB = h("button", { type: "button", id: "pl-bld-ok", class: "primary", text: "OK (Enter)" });
    const cancel = h("button", { type: "button", id: "pl-bld-cancel", text: "Abbrechen" });
    const apply = () => {
      const vals: (number | null)[] = [];
      for (let i = 0; i < fields.length; i++) {
        const f = fields[i], t = inputs[i].value;
        if (!t.trim()) {
          if (f.required) { err.textContent = `Bitte ${f.label} eingeben.`; inputs[i].focus(); return; }
          vals.push(null);
          continue;
        }
        const r = f.unit === "m" ? parseM(t) : parseCm(t);
        if (!r.ok) { err.textContent = r.error; inputs[i].focus(); return; }
        vals.push(r.mm);
      }
      const msg = ok(vals);
      if (msg) { err.textContent = msg; return; }
      popCancel = null;
      closePop(false);
    };
    okB.addEventListener("click", apply);
    cancel.addEventListener("click", () => closePop(true));
    for (const inp of inputs) inp.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") { e.preventDefault(); apply(); }
      else if (e.key === "Escape") { e.preventDefault(); closePop(true); }
    });
    pop.replaceChildren(h("h4", { text: title }),
      ...fields.map((f, i) => h("label", { class: "pl-bld-pop-field", for: f.id }, h("span", { text: `${f.label} in ${f.unit}${f.required ? "" : " (freiwillig)"}` }), inputs[i])),
      ...extra, err, h("div", { class: "pl-bld-pop-actions" }, okB, cancel));
    pop.hidden = false;
    // an die Stelle setzen, an der gearbeitet wird – im sichtbaren Bereich
    const vp = env.viewport();
    const s = vp.toScreen(at);
    const hr = env.host.getBoundingClientRect();
    const pr = pop.getBoundingClientRect();
    const x = Math.min(Math.max(8, s.x + 18), hr.width - pr.width - 8);
    const y = Math.min(Math.max(56, s.y + 18), hr.height - pr.height - 8);
    pop.style.left = `${x}px`;
    pop.style.top = `${y}px`;
    inputs[0]?.focus();
    inputs[0]?.select();
  }
  // Klick daneben schließt das Fenster (wie „Abbrechen“)
  env.host.addEventListener("pointerdown", (e) => { if (!pop.hidden && !pop.contains(e.target as Node)) closePop(true); }, true);

  /* ---------- Speichern ---------- */
  function commitElement(label: string, e: Wall | Ceiling | Opening): void {
    const page = editor.page;
    if (hasLevels(page) && e.type !== "opening") e.level = activeLevel(page).id;
    if (e.type === "opening") {
      const w = page.elements.find((x) => x.id === e.wallId);
      if (w?.level) e.level = w.level;
    }
    editor.commit(label, (p) => {
      const pg = active(p);
      pg.elements.push(e);
      pg.layers.gebaeude = { visible: true, locked: false };
    });
    editor.select(e.id);
    env.placed(e.id);
  }

  function askWallHeight(w: Wall, at: Point): void {
    pending = w;
    env.render();
    openPop(at, "Wie hoch soll die Wand sein?", [{ id: "pl-bld-height", label: "Höhe der Wand", unit: "m", value: lastWallHeight, required: true }], [],
      ([v]) => {
        w.height = v;
        lastWallHeight = v;
        pending = null;
        commitElement("Wand zeichnen", w);
        env.toast(`Wand gezeichnet (Höhe ${formatHeight(v!).replace("+", "")}). Nächste Wand aufziehen oder oben Tür/Fenster wählen.`);
        return null;
      }, () => { pending = null; env.render(); });
  }
  function askCeilingThickness(c: Ceiling, at: Point): void {
    pending = c;
    env.render();
    const lv = activeLevel(editor.page);
    openPop(at, "Wie dick ist die Decke?", [{ id: "pl-bld-thick", label: "Dicke der Decke", unit: "cm", value: lv.ceilingThickness ?? lastCeilingThickness, required: true, placeholder: "z. B. 20" }], [],
      ([v]) => {
        c.thickness = v;
        lastCeilingThickness = v;
        pending = null;
        commitElement("Decke zeichnen", c);
        env.toast("Decke gezeichnet. In der 3D-Ansicht liegt sie oben drauf.");
        return null;
      }, () => { pending = null; env.render(); });
  }

  /* ---------- Decke: eigene Ebene ---------- */
  const dlg = h("dialog", { id: "pl-ceil-dlg", class: "small-dialog pl-level-dlg", "aria-label": "Decke: eigene Ebene" });
  document.body.append(dlg);
  /** Ist eine Decken-Ebene aktiv? Sonst Fenster zum Anlegen bzw. Wechseln. */
  function ensureCeilingLevel(): boolean {
    const page = editor.page;
    if (activeLevel(page).ceiling) return true;
    if (!page.calibration) { env.toast("Bitte zuerst den Maßstab festlegen. Ohne Maßstab gibt es keine Höhen.", "error"); return false; }
    const anim = h("div", { class: "pl-help-figure", id: "pl-ceil-anim" });
    anim.innerHTML = helpCeilingLevel();
    const name = h("input", { id: "pl-ceil-name", type: "text", autocomplete: "off", value: "Decke" }) as HTMLInputElement;
    const hei = h("input", { id: "pl-ceil-height", type: "text", inputmode: "decimal", autocomplete: "off", placeholder: "z. B. 3,00" }) as HTMLInputElement;
    const thick = h("input", { id: "pl-ceil-thick", type: "text", inputmode: "decimal", autocomplete: "off", placeholder: "z. B. 20" }) as HTMLInputElement;
    const err = h("div", { class: "field-error", role: "alert", id: "pl-ceil-err" });
    const ok = h("button", { type: "button", id: "pl-ceil-ok", class: "primary", text: "Ebene „Decke“ anlegen" });
    const cancel = h("button", { type: "button", id: "pl-ceil-cancel", text: "Abbrechen" });
    const apply = () => {
      if (!hei.value.trim()) return void (err.textContent = "Bitte die Höhe der Decke über dem Fußboden eingeben (Unterkante der Decke).");
      const r = parseM(hei.value);
      if (!r.ok) return void (err.textContent = r.error);
      let t: number | null = null;
      if (thick.value.trim()) { const q = parseCm(thick.value); if (!q.ok) return void (err.textContent = q.error); t = q.mm; }
      if (levelsOf(editor.page).some((l) => Math.abs(l.height - r.mm) < 0.5)) return void (err.textContent = "Auf dieser Höhe gibt es schon eine Ebene.");
      editor.commit("Decken-Ebene anlegen", (p) => {
        const res = addLevel(active(p), r.mm, name.value.trim() || "Decke");
        if ("level" in res) { res.level.ceiling = true; res.level.color = CEILING_COLOR; res.level.ceilingThickness = t; }
      });
      if (t !== null) lastCeilingThickness = t;
      dlg.close();
      editor.select(null);
      env.toast(`Ebene „${name.value.trim() || "Decke"}“ angelegt (grün im Ebenen-Stapel). Jetzt die Fläche der Decke aufziehen.`);
      renderBar();
      env.render();
    };
    for (const el of [name, hei, thick]) el.addEventListener("keydown", (e) => { if (e.key === "Enter") apply(); });
    ok.addEventListener("click", apply);
    cancel.addEventListener("click", () => { dlg.close(); kind = "wall"; renderBar(); env.render(); });
    const existing = ceilingLevels(page).map((l, i) => {
      const b = h("button", { type: "button", id: `pl-ceil-goto-${i}`, text: `Zu „${l.name}“ (${formatHeight(l.height)}) wechseln` });
      b.addEventListener("click", () => { dlg.close(); env.switchLevel(l.id); renderBar(); env.render(); });
      return b;
    });
    dlg.replaceChildren(
      h("h2", { text: "Decke braucht eine eigene Ebene" }), anim,
      h("p", { class: "help", text: "Die Decke liegt oben drauf. Dafür wird eine eigene Ebene angelegt; im Ebenen-Stapel ist sie grün. Auf dieser Ebene kannst du wie gewohnt weiterzeichnen, z. B. Leitungen über der Decke." }),
      ...(existing.length ? [h("div", { class: "edge-actions pl-ceil-existing" }, ...existing), h("p", { class: "help", text: "Oder eine weitere Decken-Ebene anlegen:" })] : []),
      h("div", { class: "field" }, h("label", { for: "pl-ceil-name", text: "Name der Ebene" }), name),
      h("div", { class: "field" }, h("label", { for: "pl-ceil-height", text: "Höhe der Ebene über Fußboden in m (Unterkante der Decke)" }), hei),
      h("div", { class: "field" }, h("label", { for: "pl-ceil-thick", text: "Dicke der Decke in cm (freiwillig, wird beim Zeichnen nochmal gefragt)" }), thick),
      err, h("div", { class: "edge-actions" }, ok, cancel));
    dlg.showModal();
    setTimeout(() => hei.focus(), 0);
    return false;
  }

  /* ---------- Werkzeug ---------- */
  let pending: Wall | Ceiling | null = null;
  class BuildingTool {
    hint = "Gebäudeelemente: oben Wand, Tür, Fenster oder Decke wählen. Wand und Decke: Form aufziehen (Kontur: Punkte antippen, Enter schließt). Tür und Fenster rasten an der Wand ein, Leertaste dreht die Tür. Vorhandenes Element antippen: Maße ändern, ziehen: verschieben.";
    a: Point | null = null;
    b: Point | null = null;
    pts: Point[] = [];
    hover: Point | null = null;
    private moved = false;
    reset(): void { this.a = this.b = null; this.pts = []; this.moved = false; renderBar(); env.render(); }
    busy(): boolean { return !!this.a || this.pts.length > 0; }
    onDown(w: Point, ev?: PointerEvent): void {
      if (!pop.hidden) return;
      // vorhandenes Element antippen: greifen und verschieben bzw. Maße ändern (Wunsch Betreiber)
      if (!this.busy() && ev) {
        const hit = buildingAt(w);
        // an Ecken vorhandener Wände/Decken beginnt weiterhin eine neue Form (Wände setzen aneinander an)
        const nearCorner = (kind === "wall" || kind === "ceiling") && editor.page.elements.some((x) => (x.type === "wall" || x.type === "ceiling") && outlineOf(x).length <= 8 && outlineOf(x).some((q) => Math.hypot(q.x - w.x, q.y - w.y) * env.viewport().scale < 14));
        if (hit && !nearCorner && (kind === "wall" || kind === "ceiling" || hit.type === "opening")) { pickedAt = performance.now(); env.pick(w, ev); return; }
      }
      if (kind === "ceiling" && !activeLevel(editor.page).ceiling) { ensureCeilingLevel(); return; }
      const p = env.snap(w);
      if (kind === "door" || kind === "window") return;
      if (shape === "contour") {
        const first = this.pts[0];
        const vp = env.viewport();
        if (first && this.pts.length >= 3 && Math.hypot(p.x - first.x, p.y - first.y) * vp.scale < 10) { this.finishContour(); return; }
        const last = this.pts[this.pts.length - 1];
        this.pts.push(last ? env.angleSnap(last, p) : p);
        renderBar();
        env.render();
        return;
      }
      if (!this.a) { this.a = p; this.b = p; this.moved = false; }
      else this.b = p; // zweiter Klick
    }
    onMove(w: Point): void {
      const p = env.snap(w);
      this.hover = p;
      if (this.a && (kind === "wall" || kind === "ceiling") && shape !== "contour") {
        if (Math.hypot(p.x - this.a.x, p.y - this.a.y) * env.viewport().scale > 4) this.moved = true;
        this.b = p;
      }
      env.renderOver();
    }
    onUp(w: Point): void {
      const p = env.snap(w);
      if (kind === "door" || kind === "window") { this.placeOpening(w); return; }
      if (shape === "contour" || !this.a) return;
      this.b = p;
      const big = Math.hypot(p.x - this.a.x, p.y - this.a.y) * env.viewport().scale > 6;
      if (!big) return; // erster Klick: auf den zweiten warten
      if (!this.moved && !big) return;
      const a = this.a, b = p;
      this.a = this.b = null;
      const points = shape === "rect" ? rectFromCorners(a, b) : [a, b];
      this.finishShape(points, b);
    }
    finishContour(): void {
      if (this.pts.length < 3) { env.toast("Für eine Kontur bitte mindestens drei Punkte antippen.", "error"); return; }
      const pts = this.pts;
      this.pts = [];
      renderBar();
      this.finishShape(pts, pts[pts.length - 1]);
    }
    private finishShape(points: Point[], at: Point): void {
      if (kind === "wall") askWallHeight({ id: newId("wand"), type: "wall", shape, points, height: null }, at);
      else askCeilingThickness({ id: newId("decke"), type: "ceiling", shape, points, thickness: null }, at);
    }
    private openingPreview(w: Point): Opening | null {
      const page = editor.page;
      const width = kind === "door" ? doorSize.width : winSize.width ?? 1000;
      const s = snapToWall(page, activeLevel(page).id, w, 40 / env.viewport().scale, width);
      if (!s) return null;
      return { id: "preview", type: "opening", kind: kind === "door" ? "door" : "window", wallId: s.wall.id, at: s.at, angle: s.angle,
        width: kind === "door" ? doorSize.width : winSize.width, height: kind === "door" ? doorSize.height : winSize.height, sill: kind === "door" ? 0 : winSize.sill, flip };
    }
    private placeOpening(w: Point): void {
      const o = this.openingPreview(w);
      if (!o) {
        const anyWall = editor.page.elements.some((x) => x.type === "wall" && levelOfElement(editor.page, x).id === activeLevel(editor.page).id);
        env.toast(anyWall ? "Tür und Fenster sitzen immer in einer Wand: bitte direkt auf eine Wand tippen." : "Hier gibt es noch keine Wand. Bitte zuerst oben „Wand“ wählen und eine Wand zeichnen.", "error");
        return;
      }
      o.id = newId(o.kind === "door" ? "tuer" : "fenster");
      commitElement(o.kind === "door" ? "Tür setzen" : "Fenster setzen", o);
    }
    onCancel(): void { this.a = this.b = null; this.moved = false; env.render(); }
    overlay(g: SVGGElement): void {
      const vp = env.viewport();
      const gold = { fill: "rgba(242,169,28,0.22)", stroke: "#f2a91c", "stroke-width": 2.5, "stroke-dasharray": "7 4", class: "pl-bld-preview" };
      const poly = (P: Point[]) => g.append(svgEl("polygon", { points: P.map((q) => { const s = vp.toScreen(q); return `${s.x.toFixed(1)},${s.y.toFixed(1)}`; }).join(" "), ...gold }));
      if (pending) { poly(outlineOf(pending)); return; }
      if ((kind === "door" || kind === "window") && this.hover) {
        const o = this.openingPreview(this.hover);
        if (o) { const pg = svgEl("g", { class: "pl-bld-preview" }); env.drawPreview(pg, o); g.append(pg); }
        return;
      }
      if (shape === "contour" && this.pts.length) {
        const P = [...this.pts, ...(this.hover ? [env.angleSnap(this.pts[this.pts.length - 1], this.hover)] : [])];
        const S = P.map((q) => vp.toScreen(q));
        g.append(svgEl("polyline", { points: S.map((s) => `${s.x.toFixed(1)},${s.y.toFixed(1)}`).join(" "), ...gold, fill: "rgba(242,169,28,0.12)" }));
        for (const s of S.slice(0, -1)) g.append(svgEl("circle", { cx: s.x, cy: s.y, r: 4, fill: "#f2a91c" }));
        return;
      }
      if (this.a && this.b) {
        if (shape === "rect") poly(rectFromCorners(this.a, this.b));
        else poly(outlineOf({ id: "", type: "wall", shape: "round", points: [this.a, this.b], height: null }));
      }
    }
    flip(): void { flip = (flip + 1) % 4; env.render(); }
  }
  /** Zeitpunkt, zu dem das Werkzeug zuletzt ein vorhandenes Element gegriffen hat */
  let pickedAt = -1;
  const tool = new BuildingTool();

  /* ---------- Bearbeiten per Antippen ---------- */
  function edit(id: string): void {
    const page = editor.page;
    const e = page.elements.find((x) => x.id === id);
    if (!e || !isBuilding(e)) return;
    editor.select(id);
    const at = e.type === "opening" ? e.at : outlineOf(e)[0];
    const set = (label: string, fn: (x: PlanElement) => void) => editor.commit(label, (p) => { const x = active(p).elements.find((y) => y.id === id); if (x) fn(x); });
    if (e.type === "wall") {
      const rect = e.shape === "rect" && e.points.length === 4;
      const fields: { id: string; label: string; unit: "m" | "cm"; value: number | null; required: boolean }[] = [{ id: "pl-bld-height", label: "Höhe der Wand", unit: "m", value: e.height, required: true }];
      if (rect) fields.push({ id: "pl-bld-thick", label: "Wandstärke (Breite)", unit: "cm", value: Math.round(rectThickness(e.points)), required: true });
      openPop(at, "Wand ändern", fields,
        [...(e.auto ? [h("p", { class: "pl-bld-pop-help", text: e.auto.room ? "Aus dem Kamera-Aufmaß: Länge ungefähr, die Wandstärke ist nur Anschauung, wenn sie nicht eingetragen wurde." : "Aus dem Kamera-Aufmaß, nur zur Anschauung: Länge und Höhe sind nicht gemessen, die Wandstärke nur, wenn sie beim Durchbruch eingetragen wurde." })] : []), h("p", { class: "pl-bld-pop-help", text: rect ? "Breite auch ziehen: an den runden Eckpunkten ziehen, die Wand bleibt rechteckig. Ganze Wand ziehen = verschieben." : "Eckpunkte verschieben: an den runden Punkten ziehen. Ganze Wand ziehen = verschieben." }), ...(rect ? [roofBtn(id, !!e.roof)] : [])],
        ([v, t]) => {
          if (rect && t !== null && t !== undefined && t < 10) return "Bitte eine Wandstärke ab 1 cm eingeben.";
          set("Wand ändern", (x) => { (x as Wall).height = v; if (rect && t) (x as Wall).points = setRectThickness((x as Wall).points, t); fitAllOpenings(active(editor.project), x.id); });
          lastWallHeight = v;
          return null;
        });
    } else if (e.type === "ceiling") {
      openPop(at, "Decke ändern", [{ id: "pl-bld-thick", label: "Dicke der Decke", unit: "cm", value: e.thickness, required: true }], [],
        ([v]) => { set("Deckendicke ändern", (x) => ((x as Ceiling).thickness = v)); return null; });
    } else if (e.kind === "door") {
      const fl = h("button", { type: "button", id: "pl-bld-pop-flip", text: "↻ Öffnung drehen" });
      fl.addEventListener("click", () => set("Tür drehen", (x) => ((x as Opening).flip = ((x as Opening).flip + 1) % 4)));
      openPop(at, "Tür ändern", [
        { id: "pl-bld-pop-w", label: "Breite", unit: "cm", value: e.width ?? DOOR_DEFAULT.width, required: true },
        { id: "pl-bld-pop-h", label: "Höhe", unit: "cm", value: e.height ?? DOOR_DEFAULT.height, required: true }], [fl],
        ([w, hh]) => { set("Tür ändern", (x) => { (x as Opening).width = w; (x as Opening).height = hh; fitOpening(active(editor.project), x as Opening); }); return null; });
    } else {
      openPop(at, "Fenster ändern", [
        { id: "pl-bld-pop-w", label: "Breite", unit: "cm", value: e.width, required: false },
        { id: "pl-bld-pop-h", label: "Höhe", unit: "cm", value: e.height, required: false },
        { id: "pl-bld-pop-sill", label: "Brüstung", unit: "cm", value: e.sill, required: false }],
        [h("p", { class: "pl-bld-pop-help", text: "Leer gelassen zeigt der Plan einen gestrichelten Platzhalter (kein echtes Maß)." })],
        ([w, hh, s]) => { set("Fenster ändern", (x) => { (x as Opening).width = w; (x as Opening).height = hh; (x as Opening).sill = s; fitOpening(active(editor.project), x as Opening); }); return null; });
    }
  }
  const roofBtn = (id: string, had: boolean): HTMLElement => { const b = h("button", { type: "button", id: "pl-bld-pop-roof", text: had ? "Dachschräge ändern" : "Dachschräge an dieser Wand" }); b.addEventListener("click", () => { closePop(true); env.roof(id); }); return b; };
  function fitAllOpenings(page: PlanPage, wallId: string): void {
    for (const o of page.elements) if (o.type === "opening" && o.wallId === wallId) fitOpening(page, o);
  }
  function fitOpening(page: PlanPage, o: Opening): void {
    const w = page.elements.find((x): x is Wall => x.type === "wall" && x.id === o.wallId);
    if (w) reattachOpening(o, w);
  }

  /** Gebäudeelement unter dem Punkt (Öffnungen zuerst), nur auf der aktuellen Ebene. */
  function buildingAt(w: Point): PlanElement | null {
    const page = editor.page;
    const lv = activeLevel(page).id;
    const on = (e: PlanElement) => levelOfElement(page, e).id === lv && page.layers.gebaeude?.visible !== false;
    const tol = 6 / env.viewport().scale, walls = wallMap(page.elements);
    for (const e of page.elements) {
      if (e.type !== "opening" || !on(e)) continue;
      const wall = walls.get(e.wallId);
      const g = wall && openingGeo(e, wall);
      // auch knapp neben der schmalen Wand: sonst käme eine zweite Tür auf die erste
      if (g && (pointInPolygon(w, g.rect) || (nearestEdge(g.rect, w)?.dist ?? Infinity) <= tol)) return e;
    }
    for (const t of ["wall", "ceiling"] as const) for (let i = page.elements.length - 1; i >= 0; i--) {
      const e = page.elements[i];
      if (e.type !== t || !on(e)) continue;
      const P = outlineOf(e);
      if (pointInPolygon(w, P) || (nearestEdge(P, w)?.dist ?? Infinity) <= tol) return e;
    }
    return null;
  }

  // Antippen (ohne Ziehen) eines Gebäudeelements mit „Auswahl“: Fenster „… ändern“ (Eigenschaften)
  {
    let down: { x: number; y: number; id: string; select: boolean; t: number } | null = null;
    env.host.addEventListener("pointerdown", (ev) => {
      down = null;
      if (ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || (ev.target as Element).closest?.(".pl-bld-pop, .pl-bld-bar, .pl-mm, .pl-float")) return;
      const svg = env.host.querySelector(":scope > svg"); // nicht das Bild auf einem Knopf
      if (!svg) return;
      const r = svg.getBoundingClientRect();
      const e = buildingAt(env.viewport().toWorld({ x: ev.clientX - r.left, y: ev.clientY - r.top }));
      if (!e) return;
      // läuft vor dem Werkzeug: im Modus Gebäudeelemente zählt es nur, wenn das Werkzeug das Element gegriffen hat
      down = { x: ev.clientX, y: ev.clientY, id: e.id, select: env.isSelectTool(), t: performance.now() };
    }, true);
    window.addEventListener("pointerup", (ev) => {
      const d = down;
      down = null;
      if (!d || !(d.select || pickedAt >= d.t) || !env.isSelectTool() || Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 5) return;
      if (editor.selection !== d.id) return;
      setTimeout(() => edit(d.id), 0);
    });
  }

  // Leertaste: Tür beim Setzen drehen bzw. ausgewählte Tür drehen; Enter schließt die Kontur
  window.addEventListener("keydown", (ev) => {
    const t = ev.target as HTMLElement;
    if (t.matches?.("input, select, textarea") || document.querySelector("dialog[open]")) return;
    if (ev.key === " " || ev.code === "Space") {
      if (env.isActive() && kind === "door") { ev.preventDefault(); tool.flip(); return; }
      const sel = editor.findElement(editor.selection);
      if (env.isSelectTool() && sel?.type === "opening" && sel.kind === "door") {
        ev.preventDefault();
        editor.commit("Tür drehen", (p) => { const x = active(p).elements.find((y) => y.id === sel.id); if (x?.type === "opening") x.flip = (x.flip + 1) % 4; });
      }
    }
  });

  return {
    tool, bar, edit, buildingAt,
    activate(): void { bar.hidden = false; renderBar(); if (kind === "ceiling" && !activeLevel(editor.page).ceiling) kind = "wall"; renderBar(); },
    deactivate(): void { bar.hidden = true; closePop(true); tool.reset(); },
    /** Enter: Kontur abschließen; true = erledigt */
    enter(): boolean { if (env.isActive() && shape === "contour" && tool.pts.length) { tool.finishContour(); return true; } return false; },
    /** Esc: laufende Form verwerfen; true = es gab etwas zu verwerfen */
    escape(): boolean { if (!pop.hidden) { closePop(true); return true; } if (tool.busy()) { tool.reset(); return true; } return false; },
    get kind() { return kind; },
    renderBar,
  };
}
