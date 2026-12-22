/**
 * Seitenleiste: Eigenschaften des ausgewählten Elements, Teiledaten und
 * die Liste „Fehlende Angaben“. Alle Eingaben laufen über den Editor (Rückgängig möglich).
 */
import { guidePanel } from "./guide";
import { STEPS_2D, step2d } from "./help2d";
import type { Editor } from "./editor";
import { attachedContours, outerContour, referencePoint } from "./measure";
import { REFLINE_LABEL, type RefLine } from "./model";
import { isVertical, sectionLetter } from "./refline";
import { edgeLength, findIssues, holeOffset, setSlotPosition, slotOffset, holeTemplateOf, setEdgeLength, setEdgeRadius, setHoleDiameter, setHolePosition, setHoleType, threadNominal, type Issue } from "./measure";
import { makeBore } from "./shaft";
import { makeShaftSegment, type PlateStep, CORNER_LABEL, NOTCH_SIDE_LABEL, edgeCount, type Notch, type NotchSide, holeKindLabel, slotLength, type Contour, type Corner, type Hole, type HoleDepthType, type HoleTemplate, type Slot } from "./model";
import { SLOT_DEPTH_LABEL, isSlotAxisAligned, setSlotLength, setSlotWidth } from "./slot";
import { cornerAt, touchesArc } from "./corners";
import { formatLength, fromMm, parseLength, type Unit } from "./units";
import { RecentList } from "./recent";
import { DiscPanel } from "./discPanel";
import { CONTOUR_KIND_LABEL, circleOf, contourKind, edgeArc, isArcEdge } from "./arcs";
import { CMD_HELP_2D } from "./help2dCmd";
import { DIMS_POP_EVENT, HEIGHT_POP_EVENT, SHAFT_CUT_EVENT } from "./heightPop2d";

export interface PanelEnv {
  editor: Editor;
  getUnit: () => Unit;
  toast: (text: string, kind?: "info" | "error") => void;
  /** Ist gerade das Werkzeug „Bohrung“ aktiv? */
  isHoleTool: () => boolean;
  getHoleTemplate: () => HoleTemplate;
  setHoleTemplate: (t: HoleTemplate) => void;
  /** Ist gerade das Werkzeug „Nut“ aktiv? */
  isSlotTool: () => boolean;
  getSlotDepthType: () => HoleDepthType;
  setSlotDepthType: (t: HoleDepthType) => void;
}

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "text") el.textContent = v;
    else el.setAttribute(k, v);
  }
  el.append(...children);
  return el;
}

/** Zahl in der gewählten Einheit, ohne Einheitenzeichen, mit Dezimalkomma. */
function num(mm: number, unit: Unit): string {
  const v = fromMm(mm, unit);
  return (Math.round(v * 10000) / 10000).toString().replace(".", ",");
}

function statusBadge(status: "estimated" | "confirmed"): HTMLElement {
  return status === "confirmed"
    ? h("span", { class: "badge badge-ok", text: "bestätigt" })
    : h("span", { class: "badge badge-est", text: "geschätzt" });
}

export class Panel {
  private selectionHost = h("div");
  /** „Schritt für Schritt“ mit bewegten Bildern */
  private guideHost = h("div");
  private guideKey = "";
  private guideOpen = true;
  private shaftHost = h("div");
  private shaftKey = "";
  private issuesHost = h("div");
  private metaHost = h("div");
  private metaUnit: Unit | null = null;

  /** zuletzt angeklickte/platzierte Elemente – stehen in der Leiste ganz oben */
  readonly recent = new RecentList();

  private discPanel: DiscPanel;
  constructor(private root: HTMLElement, private env: PanelEnv) {
    this.discPanel = new DiscPanel(env.editor, env.getUnit);
    root.append(this.guideHost, this.shaftHost, this.selectionHost, this.issuesHost, this.metaHost);
  }

  /** Komplett neu aufbauen (bei Auswahl- oder Projektänderung). Fokus bleibt erhalten. */
  render(): void {
    const focused = document.activeElement as HTMLElement | null;
    const focusId = focused && this.root.contains(focused) ? focused.id : null;
    const { editor } = this.env;
    const item = editor.findItem(editor.selection);
    const fresh = this.recent.touch(item?.id);
    // Ausgewähltes bzw. gerade platziertes Element steht immer ganz oben in der Leiste
    if (this.cmdHelp) { if (this.root.firstElementChild !== this.guideHost) this.root.prepend(this.guideHost); }
    else if (item && this.root.firstElementChild !== this.selectionHost) this.root.prepend(this.selectionHost);
    else if (!item && this.root.firstElementChild !== this.shaftHost) this.root.prepend(this.shaftHost);
    if (fresh) this.root.scrollTop = 0;
    this.selectionHost.replaceChildren();
    this.renderShaft();
    if (editor.project.part !== "plate") { /* Welle/Scheibe: Platten-Elemente werden nicht bearbeitet */ }
    else if (editor.selected.length > 1) this.selectionHost.append(this.multiSection());
    else if (item?.kind === "refline") this.selectionHost.append(this.refLineSection(item));
    else if (item && item.kind !== "stroke" && item.kind !== "slot" && item.kind !== "notch" && item.kind !== "step" && item.origin === "suggestion") this.selectionHost.append(this.suggestionSection(item));
    else if (item?.kind !== "slot" && item?.kind !== "notch" && item?.kind !== "step" && this.env.isSlotTool()) this.selectionHost.append(this.slotTypeSection());
    else if (item?.kind === "notch") this.selectionHost.append(this.notchSection(item));
    else if (item?.kind === "step") this.selectionHost.append(this.stepSection(item));
    else if (item?.kind === "slot") this.selectionHost.append(this.slotSection(item));
    else if (item?.kind !== "hole" && this.env.isHoleTool()) this.selectionHost.append(this.holeTypeSection(this.env.getHoleTemplate(), (t) => { this.env.setHoleTemplate(t); this.render(); }, "Bohrungsart wählen", "Gilt für die nächsten Bohrungen, die du zeichnest. Danach den Mittelpunkt antippen und nach außen ziehen."));
    else if (item?.kind === "contour") this.selectionHost.append(this.contourSection(item));
    else if (item?.kind === "hole") this.selectionHost.append(this.holeSection(item));
    else if (item?.kind === "stroke") {
      this.selectionHost.append(h("section", { class: "panel-section" },
        h("h2", { text: "Skizzenstrich" }),
        h("p", { text: "Teil der ursprünglichen Skizze. Er wird nicht verändert und erscheint nicht in der technischen Zeichnung." })));
    }
    if (editor.project.part === "plate" && item && editor.selected.length === 1) this.decorateSingle(item);
    this.renderGuide();
    this.issuesHost.replaceChildren(this.issuesSection());
    // Teiledaten nur bei Einheitenwechsel neu aufbauen, sonst nur Werte aktualisieren –
    // so gehen Eingaben beim Wechsel zwischen Feldern nicht verloren.
    if (this.metaUnit !== this.env.getUnit()) {
      this.metaUnit = this.env.getUnit();
      this.metaHost.replaceChildren(this.metaSection());
    } else this.syncMeta();
    if (focusId && document.activeElement !== document.getElementById(focusId)) document.getElementById(focusId)?.focus();
  }

  /** Erklärung nur neu bauen, wenn sich der Schritt ändert (die Animationen laufen sonst weiter). */
  private renderGuide(): void {
    const cur = step2d(this.env.editor.project);
    const key = `${cur}|${this.guideOpen}|${this.cmdHelp}`;
    if (key === this.guideKey) return;
    this.guideKey = key;
    this.guideHost.replaceChildren(...this.cmdCard(), guidePanel({ id: "guide-2d", toggleId: "guide-2d-toggle", steps: STEPS_2D, current: cur, open: this.guideOpen,
      onToggle: () => { this.guideOpen = !this.guideOpen; this.render(); } }));
  }

  private cmdHelp: string | null = null;
  /** Hinweisbild zu einem Befehl aus dem Menüband zeigen (steht ganz oben in „Schritt für Schritt“). */
  showCommandHelp(cmd: string | null): void {
    const id = cmd && CMD_HELP_2D[cmd] ? cmd : null;
    if (id === this.cmdHelp) return;
    this.cmdHelp = id;
    this.renderGuide();
    if (id) { this.root.prepend(this.guideHost); this.root.scrollTop = 0; }
    else if (this.root.firstElementChild === this.guideHost) this.render();
  }
  private cmdCard(): HTMLElement[] {
    const c = this.cmdHelp ? CMD_HELP_2D[this.cmdHelp] : null;
    if (!c) return [];
    const x = h("button", { type: "button", class: "w3-cmdhelp-x", id: "cmdhelp-2d-close", text: "×", title: "Hinweis ausblenden", "aria-label": "Hinweis ausblenden" });
    x.addEventListener("click", () => this.showCommandHelp(null));
    const fig = h("div", { class: "pl-help-figure" });
    fig.innerHTML = c.svg();
    return [h("section", { class: "panel-section w3-cmdhelp", id: "cmdhelp-2d", "data-cmd": c.id },
      h("div", { class: "w3-cmdhelp-head" }, h("h2", { text: `So geht’s: ${c.title}` }), x), fig,
      h("p", { class: "pl-guide-text", text: c.text }),
      h("p", { class: "pl-guide-why" }, h("strong", { text: "Warum? " }), c.why),
      h("p", { class: "pl-guide-imp" }, h("strong", { text: "Wichtig: " }), c.important))];
  }

  /** Knopf, der einen Befehl aus dem Menüband auslöst (gleiche Logik, keine Doppelung). */
  private cmd(id: string, text: string, cls = ""): HTMLButtonElement {
    const b = h("button", { type: "button", id: `${id}-p`, text, ...(cls ? { class: cls } : {}) });
    b.addEventListener("click", () => document.getElementById(id)?.click());
    return b;
  }

  /** Mehrfachauswahl: Anzahl, Gruppen, Fixierung und die passenden Befehle. */
  private multiSection(): HTMLElement {
    const { editor } = this.env;
    const items = editor.selectedItems();
    const locked = items.filter((x) => x.locked).length;
    const groups = new Set(items.map((x) => x.group).filter(Boolean));
    const sec = h("section", { class: "panel-section", id: "multi-section" }, h("h2", { text: `Auswahl: ${items.length} Elemente` }));
    const lines = [
      groups.size ? `Enthält ${groups.size === 1 ? "eine Gruppe" : `${groups.size} Gruppen`}.` : "Noch nicht gruppiert.",
      locked ? `${locked} davon fixiert – die Auswahl lässt sich nicht verschieben.` : "Nichts fixiert. Ziehen an einem ausgewählten Element verschiebt alle gemeinsam.",
    ];
    for (const l of lines) sec.append(h("p", { class: "help", text: l }));
    sec.append(h("div", { class: "edge-actions" },
      this.cmd("btn-group", "Gruppieren"),
      ...(groups.size ? [this.cmd("btn-ungroup", "Gruppe auflösen")] : []),
      ...(locked < items.length ? [this.cmd("btn-lock", "Fixieren")] : []),
      ...(locked ? [this.cmd("btn-unlock", "Fixierung lösen")] : []),
      ...(locked < items.length ? [this.cmd("btn-delete", "Löschen", "danger")] : [])));
    return sec;
  }

  /** Einzelnes Element: Hinweis auf Gruppe/Fixierung; fixierte Elemente sind schreibgeschützt. */
  private decorateSingle(item: NonNullable<ReturnType<Editor["findItem"]>>): void {
    const { editor } = this.env;
    const box = h("div", { class: "item-flags", id: "item-flags" });
    if (item.group) box.append(h("p", { class: "help", text: `Teil von Gruppe ${editor.groupNumber(item.group)}.` }));
    if (item.locked) {
      box.classList.add("is-locked");
      box.append(h("p", { class: "help", text: "Fixiert: Lage und Maße sind gesperrt, damit nichts unbeabsichtigt verschoben wird." }));
    }
    box.append(h("div", { class: "edge-actions" },
      ...(item.locked ? [this.cmd("btn-unlock", "Fixierung lösen")] : [this.cmd("btn-lock", "Fixieren")]),
      ...(item.group ? [this.cmd("btn-ungroup", "Gruppe auflösen")] : [])));
    const first = this.selectionHost.firstElementChild;
    if (item.locked && first) {
      for (const el of first.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLSelectElement>("input, button, select, textarea")) el.disabled = true;
    }
    if (first) first.insertBefore(box, first.children[1] ?? null);
    else this.selectionHost.append(h("section", { class: "panel-section" }, box));
  }

  focusField(field: string): void {
    // Höhe wird im Fenster „Wie hoch?“ abgefragt (nicht mehr hier in der Leiste)
    if (field === "meta-thickness") { window.dispatchEvent(new CustomEvent(HEIGHT_POP_EVENT, { detail: "plate" })); return; }
    // Maße gezeichneter Formen sowie Nuten der Welle stehen im Fenster an der Arbeitsstelle
    if (field === "shape-dims") { window.dispatchEvent(new CustomEvent(DIMS_POP_EVENT, { detail: this.env.editor.selection })); return; }
    if (/^(kw|gr)-/.test(field)) { window.dispatchEvent(new CustomEvent(SHAFT_CUT_EVENT, { detail: field })); return; }
    const el = document.getElementById(field) as HTMLInputElement | null;
    el?.focus();
    el?.scrollIntoView({ block: "nearest" });
  }

  /* ---------------- Vorschlag ---------------- */
  private suggestionSection(s: Contour | Hole): HTMLElement {
    const unit = this.env.getUnit();
    const { editor } = this.env;
    const what = s.kind === "hole"
      ? `Bohrung, ungefähr Ø ${formatLength(s.diameter, unit)}`
      : `Kontur mit ${s.points.length} Ecken`;
    const sec = h("section", { class: "panel-section suggestion" },
      h("h2", { text: "Vorschlag aus der Skizze" }),
      h("p", { text: `Automatisch erkannt: ${what}. Alle Maße sind nur geschätzt.` }));
    if (s.note) sec.append(h("p", { class: "note-uncertain", text: s.note }));
    const ok = h("button", { type: "button", class: "primary", text: "Übernehmen" });
    ok.addEventListener("click", () => editor.acceptSuggestion(s.id));
    const no = h("button", { type: "button", text: "Verwerfen" });
    no.addEventListener("click", () => editor.rejectSuggestion(s.id));
    sec.append(h("div", { class: "edge-actions" }, ok, no),
      h("p", { class: "help", text: "Nach dem Übernehmen kannst du die Maße wie gewohnt eingeben und bestätigen. Die Skizze bleibt unverändert erhalten." }));
    return sec;
  }

  /* ---------------- Kontur ---------------- */
  private contourSection(c: Contour): HTMLElement {
    const unit = this.env.getUnit();
    const kind = contourKind(c), round = circleOf(c);
    if (round || c.ellipse || c.construction || c.edgeStatus.length > 40) {
      const text = round ? `Durchmesser ${formatLength(2 * round.r, unit)}` : c.ellipse ? `Breite ${formatLength(c.ellipse.w, unit)}, Höhe ${formatLength(c.ellipse.h, unit)}` : c.construction ? "Nur zum Konstruieren – erscheint nicht auf der Zeichnung und nicht im 3D-Teil." : `${c.edgeStatus.length} Kanten`;
      const b = h("button", { type: "button", id: "panel-dims", text: "Maße eintragen …" });
      b.addEventListener("click", () => window.dispatchEvent(new CustomEvent(DIMS_POP_EVENT, { detail: c.id })));
      return h("section", { class: "panel-section" }, h("h2", { text: `${c.construction ? "Hilfslinie: " : ""}${CONTOUR_KIND_LABEL[kind]}` }), h("p", { class: "help", text }), h("div", { class: "edge-actions" }, b));
    }
    const sec = h("section", { class: "panel-section" }, h("h2", { text: CONTOUR_KIND_LABEL[kind] }),
      h("p", { class: "help", text: `Länge eingeben (in ${unit}) und mit Enter oder „Setzen“ bestätigen. „≈ übernehmen“ bestätigt den abgelesenen Wert unverändert.` }));
    const list = h("div", { class: "edge-list" });
    for (let i = 0; i < edgeCount(c); i++) {
      const arc = isArcEdge(c, i) ? edgeArc(c, i) : null;
      const len = arc ? arc.r : edgeLength(c, i);
      const confirmed = c.edgeStatus[i] === "confirmed";
      const id = `edge-${i}`;
      const input = h("input", { id, inputmode: "decimal", autocomplete: "off", placeholder: `≈ ${num(len, unit)}`, "aria-describedby": `${id}-err` });
      if (confirmed) input.value = num(len, unit);
      const err = h("div", { id: `${id}-err`, class: "field-error", role: "alert" });
      const apply = () => this.applyEdge(c.id, i, input.value, err);
      input.addEventListener("keydown", (e) => e.key === "Enter" && apply());
      const row = h("div", { class: "edge-row" },
        h("label", { for: id, text: arc ? `Kante ${i + 1}: R` : `Kante ${i + 1}` }),
        input,
        h("span", { class: "unit", text: unit }),
        statusBadge(c.edgeStatus[i]));
      const btnSet = h("button", { type: "button", text: "Setzen" });
      btnSet.addEventListener("click", apply);
      const actions = h("div", { class: "edge-actions" }, btnSet);
      if (!confirmed) {
        const btnAccept = h("button", { type: "button", text: `≈ ${formatLength(len, unit)} übernehmen` });
        btnAccept.addEventListener("click", () => this.applyEdgeMm(c.id, i, len, err));
        actions.append(btnAccept);
      }
      list.append(h("div", { class: "edge-item" + (confirmed ? " is-confirmed" : "") }, row, actions, err));
    }
    sec.append(list);
    const pj = this.env.editor.project;
    if (c.closed && c.origin === "user" && pj.part === "plate" && (attachedContours(pj).some((a) => a.id === c.id) || (outerContour(pj)?.id === c.id && attachedContours(pj).length))) {
      const b = h("button", { type: "button", id: "contour-height-open", text: `Höhe dieses Teils: ${c.thickness != null ? formatLength(c.thickness, unit) : "wie Platte"} – ändern …` });
      b.addEventListener("click", () => window.dispatchEvent(new CustomEvent(HEIGHT_POP_EVENT, { detail: c.id })));
      sec.append(h("div", { class: "edge-actions" }, b));
    }
    if (c.closed && c.origin === "user") sec.append(this.cornerSection(c));
    return sec;
  }



  /* ---------------- Ecken: Fase / Radius ---------------- */
  private cornerSection(c: Contour): HTMLElement {
    const unit = this.env.getUnit();
    const { editor } = this.env;
    const box = h("div", { class: "corner-list" },
      h("h3", { class: "sub-h", text: "Ecken: Fase oder Radius" }),
      h("p", { class: "help", text: "Die Ecken sind auf der Zeichenfläche mit E1, E2 … beschriftet. Art wählen und Maß eingeben. Fase = Schenkellänge (bei rechtwinkliger Ecke z. B. 2×45°), Radius = R." }));
    const update = (i: number, fn: (k: Corner | null) => Corner | null, label: string) =>
      editor.commit(label, (p) => {
        const cc = p.shapes.find((s) => s.id === c.id) as Contour;
        const arr = cc.points.map((_, k) => cc.corners?.[k] ?? null);
        arr[i] = fn(arr[i]);
        if (arr.some((k) => k !== null)) cc.corners = arr;
        else delete cc.corners;
      });
    c.points.forEach((_, i) => {
      if (touchesArc(c, i)) return; // an Bögen gibt es keine Ecke
      const k = cornerAt(c, i);
      const sel = h("select", { id: `corner-type-${i}`, "aria-label": `Ecke ${i + 1}: Art` });
      for (const [v, t] of [["none", "scharf"], ["chamfer", "Fase"], ["radius", "Radius"]]) {
        const o = h("option", { value: v, text: t });
        if ((k?.type ?? "none") === v) o.selected = true;
        sel.append(o);
      }
      sel.addEventListener("change", () => {
        const v = sel.value;
        update(i, (old) => (v === "none" ? null : { type: v as Corner["type"], size: old?.size ?? null }), `Ecke ${i + 1}: ${v === "none" ? "scharf" : CORNER_LABEL[v as Corner["type"]]}`);
      });
      const row = h("div", { class: "edge-row" }, h("label", { for: `corner-type-${i}`, text: `Ecke ${i + 1}` }), sel);
      const item = h("div", { class: "edge-item" + (k && k.size !== null ? " is-confirmed" : "") }, row);
      if (k) {
        const inp = h("input", { id: `corner-${i}`, inputmode: "decimal", autocomplete: "off", placeholder: "fehlt", "aria-label": `Ecke ${i + 1}: ${k.type === "chamfer" ? "Fasenmaß" : "Radius"}` });
        if (k.size !== null) inp.value = num(k.size, unit);
        const err = h("div", { class: "field-error", role: "alert" });
        const commit = () => {
          // aktuellen Wert aus dem Projekt lesen (das Feld kann älter sein als der Projektstand)
          const live = cornerAt(editor.findItem(c.id) as Contour, i);
          if (!live) return;
          if (inp.value.trim() === "") {
            if (live.size !== null) update(i, (o) => (o ? { ...o, size: null } : o), `Ecke ${i + 1}: Maß entfernen`);
            return;
          }
          const r = parseLength(inp.value, unit);
          if (!r.ok) return void (err.textContent = r.error);
          if (!(r.mm > 0)) return void (err.textContent = "Der Wert muss größer als 0 sein.");
          if (live.size !== null && Math.abs(r.mm - live.size) < 1e-9) return;
          update(i, (o) => (o ? { ...o, size: r.mm } : o), `Ecke ${i + 1}: ${k.type === "chamfer" ? "Fase" : "R"} ${formatLength(r.mm, unit)}`);
        };
        inp.addEventListener("change", commit);
        inp.addEventListener("keydown", (e) => e.key === "Enter" && commit());
        item.append(h("div", { class: "edge-row" }, h("label", { for: `corner-${i}`, text: k.type === "chamfer" ? "Fase" : "Radius R" }), inp, h("span", { class: "unit", text: unit }),
          k.size !== null ? h("span", { class: "badge badge-ok", text: "bestätigt" }) : h("span", { class: "badge badge-missing", text: "fehlt" })), err);
      }
      box.append(item);
    });
    return box;
  }

  private applyEdge(id: string, i: number, text: string, err: HTMLElement): void {
    const r = parseLength(text, this.env.getUnit());
    if (!r.ok) {
      err.textContent = r.error;
      return;
    }
    this.applyEdgeMm(id, i, r.mm, err);
  }

  private applyEdgeMm(id: string, i: number, mm: number, err: HTMLElement): void {
    const { editor } = this.env;
    let result: ReturnType<typeof setEdgeLength> | null = null;
    // erst auf einer Kopie prüfen, damit ungültige Eingaben keinen Rückgängig-Schritt erzeugen
    const probe = structuredClone(editor.findItem(id) as Contour);
    if (isArcEdge(probe, i)) {
      const e = setEdgeRadius(probe, i, mm);
      if (e) { err.textContent = e; return; }
      editor.commit(`Kante ${i + 1}: Radius ${formatLength(mm, this.env.getUnit())}`, (p) => { setEdgeRadius(p.shapes.find((s) => s.id === id) as Contour, i, mm); });
      return;
    }
    const test = setEdgeLength(probe, i, mm);
    if (!test.ok) {
      err.textContent = test.error ?? "Ungültige Länge.";
      return;
    }
    editor.commit(`Kante ${i + 1} = ${formatLength(mm, this.env.getUnit())}`, (p) => {
      const c = p.shapes.find((s) => s.id === id) as Contour;
      result = setEdgeLength(c, i, mm);
    });
    const res = result as ReturnType<typeof setEdgeLength> | null;
    if (res && res.unconfirmed.length > 0) {
      this.env.toast(`Achtung: ${res.unconfirmed.map((k) => `Kante ${k + 1}`).join(", ")} hat sich dadurch verändert und muss neu bestätigt werden.`, "error");
    } else if (res && res.affected.length > 0) {
      this.env.toast(`${res.affected.map((k) => `Kante ${k + 1}`).join(", ")} wurde passend mitverschoben.`);
    }
  }

  /* ---------------- Nut ---------------- */
  private depthTypeChooser(name: string, value: HoleDepthType, onChange: (t: HoleDepthType) => void): HTMLElement {
    const box = h("div", { class: "hole-type", role: "radiogroup", "aria-label": "Art der Nut" });
    for (const t of ["through", "blind"] as const) {
      const id = `${name}-${t}`;
      const r = h("input", { type: "radio", name, id, value: t });
      r.checked = value === t;
      r.addEventListener("change", () => r.checked && onChange(t));
      box.append(h("label", { for: id, class: "choice" }, r, h("span", {}, h("strong", { text: t === "through" ? "Durchgehend" : "Mit Tiefe" }), h("small", { text: t === "through" ? "geht durch die ganze Platte" : "nicht durchgehend, Tiefe wird angegeben" }))));
    }
    return box;
  }

  private slotTypeSection(): HTMLElement {
    return h("section", { class: "panel-section" }, h("h2", { text: "Nut: Art wählen" }),
      h("p", { class: "help", text: "Gilt für die nächsten Nuten, die du zeichnest. Danach vom Mittelpunkt der einen Endrundung zum Mittelpunkt der anderen ziehen." }),
      this.depthTypeChooser("st-new", this.env.getSlotDepthType(), (t) => { this.env.setSlotDepthType(t); this.render(); }));
  }

  private slotSection(slot: Slot): HTMLElement {
    const unit = this.env.getUnit();
    const { editor } = this.env;
    const find = (p: { shapes: { id: string }[] }) => p.shapes.find((x) => x.id === slot.id) as Slot;
    const sec = h("section", { class: "panel-section" }, h("h2", { text: slot.depthType === "through" ? "Langloch (durchgehend)" : `Nut (${SLOT_DEPTH_LABEL[slot.depthType]})` }));
    sec.append(this.depthTypeChooser("st-sel", slot.depthType, (t) =>
      editor.commit(`Nut: ${SLOT_DEPTH_LABEL[t]}`, (p) => { const s = find(p); s.depthType = t; if (t === "through") s.depth = null; })));

    /** Ein Maß mit „Setzen“ und „≈ übernehmen“. apply liefert eine Fehlermeldung oder null. */
    const valueRow = (id: string, label: string, estimate: number, confirmed: boolean, apply: (s: Slot, mm: number) => string | null) => {
      const inp = h("input", { id, inputmode: "decimal", autocomplete: "off", placeholder: `≈ ${num(estimate, unit)}` });
      if (confirmed) inp.value = num(estimate, unit);
      const err = h("div", { class: "field-error", role: "alert" });
      const run = (mm?: number) => {
        let v = mm;
        if (v === undefined) {
          const r = parseLength(inp.value, unit);
          if (!r.ok) return void (err.textContent = r.error);
          v = r.mm;
        }
        const val = v;
        const probe = structuredClone(editor.findItem(slot.id) as Slot);
        const msg = apply(probe, val);
        if (msg) return void (err.textContent = msg);
        editor.commit(`${label} = ${formatLength(val, unit)}`, (p) => void apply(find(p), val));
      };
      inp.addEventListener("keydown", (e) => e.key === "Enter" && run());
      const set = h("button", { type: "button", text: "Setzen" });
      set.addEventListener("click", () => run());
      const actions = h("div", { class: "edge-actions" }, set);
      if (!confirmed) {
        const b = h("button", { type: "button", text: `≈ ${formatLength(estimate, unit)} übernehmen` });
        b.addEventListener("click", () => run(estimate));
        actions.append(b);
      }
      return h("div", { class: "edge-item" + (confirmed ? " is-confirmed" : "") },
        h("div", { class: "edge-row" }, h("label", { for: id, text: label }), inp, h("span", { class: "unit", text: unit }), statusBadge(confirmed ? "confirmed" : "estimated")),
        actions, err);
    };
    sec.append(valueRow("slot-w", "Breite", slot.width, slot.widthStatus === "confirmed", (s, mm) => setSlotWidth(s, mm)));
    sec.append(valueRow("slot-l", "Länge gesamt", slotLength(slot), slot.lengthStatus === "confirmed", (s, mm) => setSlotLength(s, mm)));

    // Lage des Startpunkts
    const off = slotOffset(editor.project, slot);
    const xIn = h("input", { id: "slot-x", inputmode: "decimal", autocomplete: "off", placeholder: `≈ ${num(off.x, unit)}` });
    const yIn = h("input", { id: "slot-y", inputmode: "decimal", autocomplete: "off", placeholder: `≈ ${num(off.y, unit)}` });
    if (slot.positionStatus === "confirmed") { xIn.value = num(off.x, unit); yIn.value = num(off.y, unit); }
    const pErr = h("div", { class: "field-error", role: "alert" });
    const applyP = (mx?: number, my?: number) => {
      let x = mx, y = my;
      if (x === undefined || y === undefined) {
        const rx = parseLength(xIn.value, unit), ry = parseLength(yIn.value, unit);
        if (!rx.ok) return void (pErr.textContent = `Abstand von links: ${rx.error}`);
        if (!ry.ok) return void (pErr.textContent = `Abstand von unten: ${ry.error}`);
        x = rx.mm; y = ry.mm;
      }
      const fx = x, fy = y;
      editor.commit("Lage der Nut setzen", (p) => setSlotPosition(p as Parameters<typeof setSlotPosition>[0], find(p), fx, fy));
    };
    for (const el of [xIn, yIn]) el.addEventListener("keydown", (e) => e.key === "Enter" && applyP());
    const pSet = h("button", { type: "button", text: "Lage setzen" });
    pSet.addEventListener("click", () => applyP());
    const pActions = h("div", { class: "edge-actions" }, pSet);
    if (slot.positionStatus !== "confirmed") {
      const b = h("button", { type: "button", text: "≈ Lage übernehmen" });
      b.addEventListener("click", () => applyP(off.x, off.y));
      pActions.append(b);
    }
    sec.append(h("div", { class: "edge-item" },
      h("p", { class: "help", text: `Lage des Mittelpunkts der ${Math.abs(slot.start.y - slot.end.y) < 1e-9 ? "linken" : "unteren"} Endrundung, gemessen von der linken unteren Ecke der Außenkontur.` }),
      h("div", { class: "edge-row" }, h("label", { for: "slot-x", text: "Abstand von links" }), xIn, h("span", { class: "unit", text: unit }), statusBadge(slot.positionStatus)),
      h("div", { class: "edge-row" }, h("label", { for: "slot-y", text: "Abstand von unten" }), yIn, h("span", { class: "unit", text: unit })),
      pActions, pErr));

    if (slot.depthType === "blind") {
      const inp = h("input", { id: "slot-depth", inputmode: "decimal", autocomplete: "off", placeholder: "fehlt" });
      if (slot.depth !== null) inp.value = num(slot.depth, unit);
      const err = h("div", { class: "field-error", role: "alert" });
      const commit = () => {
        const live = editor.findItem(slot.id) as Slot | undefined;
        if (!live) return;
        if (inp.value.trim() === "") {
          if (live.depth !== null) editor.commit("Nuttiefe entfernen", (p) => (find(p).depth = null));
          return;
        }
        const r = parseLength(inp.value, unit);
        if (!r.ok) return void (err.textContent = r.error);
        if (!(r.mm > 0)) return void (err.textContent = "Der Wert muss größer als 0 sein.");
        if (live.depth !== null && Math.abs(r.mm - live.depth) < 1e-9) return;
        editor.commit(`Nuttiefe = ${formatLength(r.mm, unit)}`, (p) => (find(p).depth = r.mm));
      };
      inp.addEventListener("change", commit);
      inp.addEventListener("keydown", (e) => e.key === "Enter" && commit());
      sec.append(h("div", { class: "edge-item" + (slot.depth !== null ? " is-confirmed" : "") },
        h("div", { class: "edge-row" }, h("label", { for: "slot-depth", text: "Nuttiefe" }), inp, h("span", { class: "unit", text: unit }),
          slot.depth !== null ? h("span", { class: "badge badge-ok", text: "bestätigt" }) : h("span", { class: "badge badge-missing", text: "fehlt" })), err));
    }
    if (!isSlotAxisAligned(slot)) sec.append(h("p", { class: "help", text: "Die Nut liegt schräg. Ihr Winkel lässt sich noch nicht bemaßen; zeichne sie am besten waagrecht oder senkrecht." }));
    return sec;
  }

  /* ---------------- Offene Nut ---------------- */
  private notchSection(n: Notch): HTMLElement {
    const unit = this.env.getUnit();
    const { editor } = this.env;
    const find = (p: { shapes: { id: string }[] }) => p.shapes.find((x) => x.id === n.id) as Notch;
    const sec = h("section", { class: "panel-section" }, h("h2", { text: `Offene Nut (${SLOT_DEPTH_LABEL[n.depthType]})` }));
    sec.append(this.depthTypeChooser("nt-sel", n.depthType, (t) =>
      editor.commit(`Offene Nut: ${SLOT_DEPTH_LABEL[t]}`, (p) => { const s = find(p); s.depthType = t; if (t === "through") s.depth = null; })));
    const sideSel = h("select", { id: "notch-side" });
    for (const sd of ["bottom", "top", "left", "right"] as const) {
      const o = h("option", { value: sd, text: `offen nach ${NOTCH_SIDE_LABEL[sd]}` });
      o.selected = n.side === sd;
      sideSel.append(o);
    }
    sideSel.addEventListener("change", () => editor.commit("Seite der offenen Nut", (p) => { const s = find(p); s.side = sideSel.value as NotchSide; s.positionStatus = "estimated"; }));
    sec.append(h("div", { class: "edge-item" }, h("div", { class: "edge-row" }, h("label", { for: "notch-side", text: "Rand" }), sideSel)));

    const horiz = n.side === "bottom" || n.side === "top";
    const row = (id: string, label: string, value: number, confirmed: boolean, apply: (s: Notch, mm: number) => string | null, help = "") => {
      const inp = h("input", { id, inputmode: "decimal", autocomplete: "off", placeholder: `≈ ${num(value, unit)}` });
      if (confirmed) inp.value = num(value, unit);
      const err = h("div", { class: "field-error", role: "alert" });
      const run = (mm?: number) => {
        let v = mm;
        if (v === undefined) {
          const r = parseLength(inp.value, unit);
          if (!r.ok) return void (err.textContent = r.error);
          v = r.mm;
        }
        const val = v;
        const msg = apply(structuredClone(editor.findItem(n.id) as Notch), val);
        if (msg) return void (err.textContent = msg);
        editor.commit(`${label} = ${formatLength(val, unit)}`, (p) => void apply(find(p), val));
      };
      inp.addEventListener("keydown", (e) => e.key === "Enter" && run());
      const set = h("button", { type: "button", text: "Setzen" });
      set.addEventListener("click", () => run());
      const actions = h("div", { class: "edge-actions" }, set);
      if (!confirmed) {
        const b = h("button", { type: "button", text: `≈ ${formatLength(value, unit)} übernehmen` });
        b.addEventListener("click", () => run(value));
        actions.append(b);
      }
      const item = h("div", { class: "edge-item" + (confirmed ? " is-confirmed" : "") },
        h("div", { class: "edge-row" }, h("label", { for: id, text: label }), inp, h("span", { class: "unit", text: unit }), statusBadge(confirmed ? "confirmed" : "estimated")));
      if (help) item.append(h("p", { class: "help", text: help }));
      item.append(actions, err);
      return item;
    };
    const positive = (msg: string) => (mm: number) => (mm > 0 ? null : msg);
    sec.append(row("notch-w", "Breite", n.width, n.widthStatus === "confirmed", (s, mm) => positive("Die Breite muss größer als 0 sein.")(mm) ?? ((s.width = mm), (s.widthStatus = "confirmed"), null), "Entlang der Kante gemessen."));
    sec.append(row("notch-l", "Länge", n.length, n.lengthStatus === "confirmed", (s, mm) => positive("Die Länge muss größer als 0 sein.")(mm) ?? ((s.length = mm), (s.lengthStatus = "confirmed"), null), "Von der Kante ins Teil hinein gemessen."));
    sec.append(row("notch-o", horiz ? "Abstand von links" : "Abstand von unten", n.offset, n.positionStatus === "confirmed", (s, mm) => (mm >= 0 ? ((s.offset = mm), (s.positionStatus = "confirmed"), null) : "Der Abstand darf nicht negativ sein."),
      `Lage der ${horiz ? "linken" : "unteren"} Flanke, gemessen von der linken unteren Ecke der Außenkontur.`));
    if (n.depthType === "blind") {
      sec.append(row("notch-depth", "Nuttiefe", n.depth ?? 0, n.depth !== null, (s, mm) => positive("Der Wert muss größer als 0 sein.")(mm) ?? ((s.depth = mm), null)));
    }
    return sec;
  }

  /* ---------------- Absatz an der Platte ---------------- */
  private stepSection(st: PlateStep): HTMLElement {
    const unit = this.env.getUnit();
    const { editor } = this.env;
    const find = (p: { shapes: { id: string }[] }) => p.shapes.find((x) => x.id === st.id) as PlateStep;
    const t = editor.project.meta.thickness;
    const sec = h("section", { class: "panel-section" }, h("h2", { text: "Absatz" }),
      h("p", { class: "help", text: "Stufe über die ganze Kante: dort ist die Platte von oben um die Absatztiefe dünner." }));
    const sideSel = h("select", { id: "step-side" });
    for (const sd of ["bottom", "top", "left", "right"] as const) {
      const o = h("option", { value: sd, text: `am Rand ${NOTCH_SIDE_LABEL[sd]}` });
      o.selected = st.side === sd;
      sideSel.append(o);
    }
    sideSel.addEventListener("change", () => editor.commit("Seite des Absatzes", (p) => (find(p).side = sideSel.value as NotchSide)));
    sec.append(h("div", { class: "edge-item" }, h("div", { class: "edge-row" }, h("label", { for: "step-side", text: "Rand" }), sideSel)));
    const row = (id: string, label: string, value: number | null, confirmed: boolean, apply: (s: PlateStep, mm: number) => string | null, help: string) => {
      const inp = h("input", { id, inputmode: "decimal", autocomplete: "off", placeholder: value !== null ? `≈ ${num(value, unit)}` : "fehlt" });
      if (confirmed && value !== null) inp.value = num(value, unit);
      const err = h("div", { class: "field-error", role: "alert" });
      const run = (mm?: number) => {
        let v = mm;
        if (v === undefined) {
          const r = parseLength(inp.value, unit);
          if (!r.ok) return void (err.textContent = r.error);
          v = r.mm;
        }
        const val = v;
        const msg = apply(structuredClone(editor.findItem(st.id) as PlateStep), val);
        if (msg) return void (err.textContent = msg);
        editor.commit(`Absatz: ${label} = ${formatLength(val, unit)}`, (p) => void apply(find(p), val));
      };
      inp.addEventListener("keydown", (e) => e.key === "Enter" && run());
      const set = h("button", { type: "button", text: "Setzen" });
      set.addEventListener("click", () => run());
      const actions = h("div", { class: "edge-actions" }, set);
      if (!confirmed && value !== null) {
        const b = h("button", { type: "button", text: `≈ ${formatLength(value, unit)} übernehmen` });
        b.addEventListener("click", () => run(value));
        actions.append(b);
      }
      const badge = confirmed ? h("span", { class: "badge badge-ok", text: "bestätigt" }) : value !== null ? statusBadge("estimated") : h("span", { class: "badge badge-missing", text: "fehlt" });
      return h("div", { class: "edge-item" + (confirmed ? " is-confirmed" : "") },
        h("div", { class: "edge-row" }, h("label", { for: id, text: label }), inp, h("span", { class: "unit", text: unit }), badge),
        h("p", { class: "help", text: help }), actions, err);
    };
    sec.append(row("step-w", "Breite", st.width, st.widthStatus === "confirmed", (s, mm) => (mm > 0 ? ((s.width = mm), (s.widthStatus = "confirmed"), null) : "Die Breite muss größer als 0 sein."), "Vom Rand ins Teil hinein gemessen."));
    sec.append(row("step-depth", "Tiefe", st.depth, st.depth !== null, (s, mm) => (mm > 0 ? ((s.depth = mm), null) : "Die Tiefe muss größer als 0 sein."),
      t !== null && st.depth !== null ? `Von der Oberseite. Restdicke am Absatz: ${formatLength(t - st.depth, unit)}.` : "Von der Oberseite gemessen."));
    return sec;
  }

  /* ---------------- Bohrung ---------------- */
  /* ---------------- Mittellinie, Symmetrielinie, Schnitt ---------------- */
  private refLineSection(l: RefLine): HTMLElement {
    const { editor } = this.env;
    const unit = this.env.getUnit();
    const p = editor.project;
    const ref = referencePoint(p);
    const title = l.type === "section" ? `Schnittverlauf ${sectionLetter(p, l)}–${sectionLetter(p, l)}` : REFLINE_LABEL[l.type];
    const sec = h("section", { class: "panel-section", id: "refline-section" }, h("h2", { text: title }));
    const err = h("div", { class: "field-error", role: "alert" });
    const find = (pp: typeof p) => pp.lines.find((x) => x.id === l.id)!;
    const numField = (id: string, label: string, value: number, apply: (pp: typeof p, mm: number) => void) => {
      const inp = h("input", { id, inputmode: "decimal", autocomplete: "off" });
      inp.value = num(value, unit);
      inp.addEventListener("change", () => {
        const r = parseLength(inp.value, unit);
        if (!r.ok) return void (err.textContent = `${label}: ${r.error}`);
        err.textContent = "";
        editor.commit(`${title}: ${label} = ${formatLength(r.mm, unit)}`, (pp) => apply(pp, r.mm));
      });
      inp.addEventListener("keydown", (e) => e.key === "Enter" && inp.dispatchEvent(new Event("change")));
      return h("div", { class: "field" }, h("label", { for: id, text: `${label} (${unit})` }), inp);
    };
    if (l.type === "section") {
      const vert = isVertical(l);
      sec.append(h("p", { class: "help", text: vert
        ? "Senkrechter Schnitt. Auf der Zeichnung ersetzt die Schnittansicht die Seitenansicht. Lage = Abstand von der linken Kante des Teils."
        : "Waagrechter Schnitt. Auf der Zeichnung ersetzt die Schnittansicht die Vorderansicht. Lage = Abstand von der unteren Kante des Teils." }));
      sec.append(numField("rl-pos", "Lage", vert ? l.a.x - ref.x : l.a.y - ref.y, (pp, mm) => {
        const x = find(pp);
        if (vert) { x.a.x = ref.x + mm; x.b.x = ref.x + mm; } else { x.a.y = ref.y + mm; x.b.y = ref.y + mm; }
      }));
      const flip = h("button", { type: "button", id: "rl-flip", text: "Blickrichtung umkehren" });
      flip.addEventListener("click", () => editor.commit(`${title}: Blickrichtung umkehren`, (pp) => { const x = find(pp); x.flip = !x.flip; }));
      sec.append(h("p", { class: "help", text: `Pfeile zeigen die Blickrichtung (${vert ? (l.flip ? "nach links" : "nach rechts") : (l.flip ? "nach unten" : "nach oben")}).` }), h("div", { class: "edge-actions" }, flip));
    } else {
      sec.append(h("p", { class: "help", text: (l.type === "center" ? "Mittellinie (schmale Strich-Punkt-Linie)." : "Symmetrielinie: Strich-Punkt-Linie mit je zwei kurzen Querstrichen an den Enden.") + " Koordinaten gemessen von der linken unteren Ecke des Teils." }));
      const grid = h("div", { class: "sh-grid" },
        numField("rl-ax", "Anfang x", l.a.x - ref.x, (pp, mm) => (find(pp).a.x = ref.x + mm)),
        numField("rl-ay", "Anfang y", l.a.y - ref.y, (pp, mm) => (find(pp).a.y = ref.y + mm)),
        numField("rl-bx", "Ende x", l.b.x - ref.x, (pp, mm) => (find(pp).b.x = ref.x + mm)),
        numField("rl-by", "Ende y", l.b.y - ref.y, (pp, mm) => (find(pp).b.y = ref.y + mm)));
      sec.append(grid);
      const other = l.type === "center" ? "symmetry" : "center";
      const sw = h("button", { type: "button", id: "rl-switch", text: l.type === "center" ? "Als Symmetrielinie" : "Als Mittellinie" });
      sw.addEventListener("click", () => editor.commit(`In ${REFLINE_LABEL[other]} ändern`, (pp) => (find(pp).type = other)));
      sec.append(h("div", { class: "edge-actions" }, sw));
    }
    const del = h("button", { type: "button", id: "rl-delete", class: "danger", text: "Löschen" });
    del.addEventListener("click", () => editor.deleteSelected());
    sec.append(err, h("div", { class: "edge-actions" }, del));
    return sec;
  }

  private holeSection(hole: Hole): HTMLElement {
    const unit = this.env.getUnit();
    const { editor } = this.env;
    const off = holeOffset(editor.project, hole);
    const sec = h("section", { class: "panel-section" }, h("h2", { text: `Bohrung: ${holeKindLabel(hole)}` }));
    sec.append(this.holeTypeSection(holeTemplateOf(hole), (t) => {
      editor.commit("Bohrungsart ändern", (p) => setHoleType(p.shapes.find((x) => x.id === hole.id) as Hole, t));
    }, "Art", "", true));

    // Durchmesser
    const dIn = h("input", { id: "hole-d", inputmode: "decimal", autocomplete: "off", placeholder: `≈ ${num(hole.diameter, unit)}`, "aria-describedby": "hole-d-err" });
    if (hole.diameterStatus === "confirmed") dIn.value = num(hole.diameter, unit);
    const dErr = h("div", { id: "hole-d-err", class: "field-error", role: "alert" });
    const applyD = (mm?: number) => {
      let v = mm;
      if (v === undefined) {
        const r = parseLength(dIn.value, unit);
        if (!r.ok) return void (dErr.textContent = r.error);
        v = r.mm;
      }
      if (!(v > 0)) return void (dErr.textContent = "Der Durchmesser muss größer als 0 sein.");
      const val = v;
      editor.commit(`Durchmesser = ${formatLength(val, unit)}`, (p) => setHoleDiameter(p.shapes.find((s) => s.id === hole.id) as Hole, val));
    };
    dIn.addEventListener("keydown", (e) => e.key === "Enter" && applyD());
    const dSet = h("button", { type: "button", text: "Setzen" });
    dSet.addEventListener("click", () => applyD());
    const dActions = h("div", { class: "edge-actions" }, dSet);
    if (hole.diameterStatus !== "confirmed") {
      const b = h("button", { type: "button", text: `≈ Ø ${formatLength(hole.diameter, unit)} übernehmen` });
      b.addEventListener("click", () => applyD(hole.diameter));
      dActions.append(b);
    }
    sec.append(h("div", { class: "edge-item" },
      h("div", { class: "edge-row" }, h("label", { for: "hole-d", text: hole.thread ? "Kernloch Ø" : "Durchmesser Ø" }), dIn, h("span", { class: "unit", text: unit }), statusBadge(hole.diameterStatus)),
      dActions, dErr));

    // Lage
    const xIn = h("input", { id: "hole-x", inputmode: "decimal", autocomplete: "off", placeholder: `≈ ${num(off.x, unit)}` });
    const yIn = h("input", { id: "hole-y", inputmode: "decimal", autocomplete: "off", placeholder: `≈ ${num(off.y, unit)}` });
    if (hole.positionStatus === "confirmed") {
      xIn.value = num(off.x, unit);
      yIn.value = num(off.y, unit);
    }
    const pErr = h("div", { id: "hole-p-err", class: "field-error", role: "alert" });
    const applyP = (mx?: number, my?: number) => {
      let x = mx, y = my;
      if (x === undefined || y === undefined) {
        const rx = parseLength(xIn.value, unit);
        const ry = parseLength(yIn.value, unit);
        if (!rx.ok) return void (pErr.textContent = `Abstand von links: ${rx.error}`);
        if (!ry.ok) return void (pErr.textContent = `Abstand von unten: ${ry.error}`);
        x = rx.mm; y = ry.mm;
      }
      const fx = x, fy = y;
      editor.commit("Lage der Bohrung setzen", (p) => setHolePosition(p, p.shapes.find((s) => s.id === hole.id) as Hole, fx, fy));
    };
    for (const el of [xIn, yIn]) el.addEventListener("keydown", (e) => e.key === "Enter" && applyP());
    const pSet = h("button", { type: "button", text: "Lage setzen" });
    pSet.addEventListener("click", () => applyP());
    const pActions = h("div", { class: "edge-actions" }, pSet);
    if (hole.positionStatus !== "confirmed") {
      const b = h("button", { type: "button", text: "≈ Lage übernehmen" });
      b.addEventListener("click", () => applyP(off.x, off.y));
      pActions.append(b);
    }
    sec.append(h("div", { class: "edge-item" },
      h("p", { class: "help", text: "Lage des Mittelpunkts, gemessen von der linken unteren Ecke der Außenkontur." }),
      h("div", { class: "edge-row" }, h("label", { for: "hole-x", text: "Abstand von links" }), xIn, h("span", { class: "unit", text: unit }), statusBadge(hole.positionStatus)),
      h("div", { class: "edge-row" }, h("label", { for: "hole-y", text: "Abstand von unten" }), yIn, h("span", { class: "unit", text: unit })),
      pActions, pErr));
    sec.append(...this.holeDetailFields(hole));
    return sec;
  }

  /** Auswahl der Bohrungsart (Durchgang/Sackloch, Flachsenkung, Gewinde). */
  private holeTypeSection(t: HoleTemplate, onChange: (t: HoleTemplate) => void, title: string, help: string, compact = false): HTMLElement {
    const box = h(compact ? "fieldset" : "section", { class: compact ? "hole-type compact" : "panel-section hole-type" });
    box.append(h(compact ? "legend" : "h2", { text: title }));
    if (help) box.append(h("p", { class: "help", text: help }));
    const radio = (value: "through" | "blind", label: string, desc: string) => {
      const id = `ht-${compact ? "sel" : "new"}-${value}`;
      const inp = h("input", { type: "radio", name: `ht-${compact ? "sel" : "new"}`, id, value });
      inp.checked = t.depthType === value;
      inp.addEventListener("change", () => onChange({ ...t, depthType: value }));
      return h("label", { class: "choice", for: id }, inp, h("span", {}, h("strong", { text: label }), h("small", { text: desc })));
    };
    const check = (key: "counterbore" | "thread", label: string, desc: string) => {
      const id = `ht-${compact ? "sel" : "new"}-${key}`;
      const inp = h("input", { type: "checkbox", id });
      inp.checked = t[key];
      inp.addEventListener("change", () => onChange({ ...t, [key]: inp.checked }));
      return h("label", { class: "choice", for: id }, inp, h("span", {}, h("strong", { text: label }), h("small", { text: desc })));
    };
    box.append(
      radio("through", "Durchgangsbohrung", "geht durch die ganze Platte"),
      radio("blind", "Sacklochbohrung", "endet in der Platte, Tiefe nötig"),
      check("counterbore", "Flachsenkung", "zylindrische Senkung, z. B. für Zylinderschrauben"),
      check("thread", "Gewinde", "Innengewinde, z. B. M8"),
    );
    return box;
  }

  /** Zusätzliche Maße je nach Bohrungsart. Eingaben gelten als bestätigt, leere Felder als „fehlt“. */
  private holeDetailFields(hole: Hole): HTMLElement[] {
    const unit = this.env.getUnit();
    const { editor } = this.env;
    const out: HTMLElement[] = [];
    const lengthField = (id: string, label: string, get: (hh: Hole) => number | null, apply: (hh: Hole, mm: number | null) => void, help = "") => {
      const value = get(hole);
      const inp = h("input", { id, inputmode: "decimal", autocomplete: "off", placeholder: "fehlt" });
      if (value !== null) inp.value = num(value, unit);
      const err = h("div", { class: "field-error", role: "alert" });
      const commit = () => {
        // aktuellen Projektstand lesen (das Feld kann älter sein, z. B. nach „Rückgängig“)
        const liveHole = editor.findItem(hole.id) as Hole | null;
        if (!liveHole) return;
        let value: number | null;
        try { value = get(liveHole); } catch { return; }
        if (inp.value.trim() === "") {
          if (value !== null) editor.commit(`${label} entfernen`, (p) => apply(p.shapes.find((x) => x.id === hole.id) as Hole, null));
          return;
        }
        const r = parseLength(inp.value, unit);
        if (!r.ok) return void (err.textContent = r.error);
        if (!(r.mm > 0)) return void (err.textContent = "Der Wert muss größer als 0 sein.");
        if (value !== null && Math.abs(r.mm - value) < 1e-9) return;
        editor.commit(`${label} = ${formatLength(r.mm, unit)}`, (p) => apply(p.shapes.find((x) => x.id === hole.id) as Hole, r.mm));
      };
      inp.addEventListener("change", commit);
      inp.addEventListener("keydown", (e) => e.key === "Enter" && commit());
      const item = h("div", { class: "edge-item" + (value !== null ? " is-confirmed" : "") },
        h("div", { class: "edge-row" }, h("label", { for: id, text: label }), inp, h("span", { class: "unit", text: unit }),
          value !== null ? h("span", { class: "badge badge-ok", text: "bestätigt" }) : h("span", { class: "badge badge-missing", text: "fehlt" })));
      if (help) item.append(h("p", { class: "help", text: help }));
      item.append(err);
      return item;
    };
    if (hole.depthType === "blind") {
      out.push(lengthField("hole-depth", "Bohrtiefe", (hh) => hh.depth, (hh, v) => (hh.depth = v), "Tiefe der Bohrung (zylindrischer Teil, ohne Bohrspitze)."));
    }
    if (hole.counterbore) {
      out.push(h("h3", { class: "sub-h", text: "Flachsenkung" }));
      out.push(lengthField("cb-d", "Senkung Ø", (hh) => hh.counterbore!.diameter, (hh, v) => (hh.counterbore!.diameter = v)));
      out.push(lengthField("cb-depth", "Senktiefe", (hh) => hh.counterbore!.depth, (hh, v) => (hh.counterbore!.depth = v), "Maße der Senkung bitte z. B. aus der Schraubentabelle übernehmen – die App schlägt keine Werte vor."));
    }
    if (hole.thread) {
      out.push(h("h3", { class: "sub-h", text: "Gewinde" }));
      const des = h("input", { id: "th-des", autocomplete: "off", placeholder: "z. B. M8 oder M10x1,25" });
      des.value = hole.thread.designation;
      const nom = threadNominal(hole.thread.designation);
      des.addEventListener("change", () => {
        const v = des.value.trim();
        if (v === hole.thread!.designation) return;
        editor.commit(`Gewinde = ${v || "leer"}`, (p) => ((p.shapes.find((x) => x.id === hole.id) as Hole).thread!.designation = v));
      });
      des.addEventListener("keydown", (e) => e.key === "Enter" && des.dispatchEvent(new Event("change")));
      out.push(h("div", { class: "edge-item" + (hole.thread.designation ? " is-confirmed" : "") },
        h("div", { class: "edge-row" }, h("label", { for: "th-des", text: "Bezeichnung" }), des, h("span"),
          hole.thread.designation ? h("span", { class: "badge badge-ok", text: "eingegeben" }) : h("span", { class: "badge badge-missing", text: "fehlt" })),
        h("p", { class: "help", text: nom !== null
          ? `Nenndurchmesser ${formatLength(nom, unit)}. Den Kernlochdurchmesser oben bitte selbst eintragen (z. B. aus einer Gewindetabelle) – die App ergänzt ihn nicht.`
          : "Metrische Gewinde als „M…“ eingeben. Andere Bezeichnungen werden übernommen, aber nicht geprüft." })));
      if (hole.depthType === "blind") {
        out.push(lengthField("th-depth", "Gewindetiefe", (hh) => hh.thread!.depth, (hh, v) => (hh.thread!.depth = v), "Nutzbare Gewindelänge."));
      }
    }
    return out;
  }

  /* ---------------- Fehlende Angaben ---------------- */
  private issuesSection(): HTMLElement {
    const unit = this.env.getUnit();
    const issues = this.recent.sort(findIssues(this.env.editor.project, (mm) => formatLength(mm, unit)), (i) => i.target);
    const missing = issues.filter((i) => i.level === "missing").length;
    const sec = h("section", { class: "panel-section issues", "aria-labelledby": "issues-h" });
    sec.append(h("h2", { id: "issues-h", text: missing > 0 ? `Fehlende Angaben (${missing})` : "Fehlende Angaben" }));
    if (issues.length === 0) {
      sec.append(h("p", { class: "all-good", text: "Alle für das MVP nötigen Angaben sind bestätigt. Die Zeichnung bleibt trotzdem ein Entwurf, bis sie fachlich geprüft ist." }));
      return sec;
    }
    const ul = h("ul", { class: "issue-list" });
    const labels: Record<Issue["level"], string> = { missing: "fehlt", warning: "Warnung", limit: "Grenze" };
    for (const is of issues) {
      const btn = h("button", { type: "button", class: `issue issue-${is.level}` },
        h("span", { class: "issue-level", text: labels[is.level] }), h("span", { text: is.text }));
      btn.addEventListener("click", () => {
        if (is.target) this.env.editor.select(is.target);
        if (is.field) requestAnimationFrame(() => this.focusField(is.field!));
      });
      ul.append(h("li", {}, btn));
    }
    sec.append(ul);
    if (this.env.editor.project.shapes.some((x) => x.origin === "suggestion")) {
      const a = h("button", { type: "button", text: "Alle Vorschläge übernehmen" });
      a.addEventListener("click", () => this.env.editor.acceptAllSuggestions());
      const r = h("button", { type: "button", text: "Alle Vorschläge verwerfen" });
      r.addEventListener("click", () => this.env.editor.rejectAllSuggestions());
      sec.append(h("div", { class: "edge-actions", style: "margin-top:0.5rem" }, a, r));
    }
    return sec;
  }

  private syncMeta(): void {
    const m = this.env.editor.project.meta;
    const set = (id: string, v: string) => {
      const el = document.getElementById(id) as HTMLInputElement | null;
      if (el && document.activeElement !== el) el.value = v;
    };
    set("meta-title", m.title);
    set("meta-material", m.material);
    set("meta-author", m.author);
    set("meta-tolerance", m.generalTolerance);
  }

  /* ---------------- Welle ---------------- */
  private renderShaft(): void {
    const p = this.env.editor.project;
    const unit = this.env.getUnit();
    if (p.part === "disc") {
      this.shaftKey = "";
      this.discPanel.render(this.shaftHost);
      return;
    }
    this.discPanel.reset();
    if (p.part !== "shaft") {
      this.shaftHost.replaceChildren();
      this.shaftKey = "";
      return;
    }
    const key = unit + "|" + p.shaft.segments.map((x) => x.id + (x.thread ? "+g" : "")).join(",") + "|" + JSON.stringify((p.shaft.bores ?? []).map((b) => [b.side, b.through, b.sink?.type, !!b.thread]));
    if (key !== this.shaftKey) {
      this.shaftKey = key;
      this.shaftHost.replaceChildren(this.shaftSection());
    }
    // Werte abgleichen (z. B. nach Rückgängig), ohne gerade bearbeitete Felder zu stören
    p.shaft.segments.forEach((seg, i) => {
      for (const [suf, v, required] of [["d", seg.diameter, true], ["l", seg.length, true], ["cl", seg.chamferLeft, false], ["cr", seg.chamferRight, false]] as const) {
        const el = document.getElementById(`sh-${i}-${suf}`) as HTMLInputElement | null;
        if (!el) continue;
        if (document.activeElement !== el) el.value = v === null ? "" : num(v, unit);
        el.classList.toggle("sh-missing", required && v === null);
      }
      const th = seg.thread;
      if (!th) return;
      for (const [suf, v, required] of [["tlen", th.length, false], ["tmin", th.minor, true]] as const) {
        const el = document.getElementById(`sh-${i}-${suf}`) as HTMLInputElement | null;
        if (!el) continue;
        if (document.activeElement !== el) el.value = v === null ? "" : num(v, unit);
        el.classList.toggle("sh-missing", required && v === null);
      }
      const des = document.getElementById(`sh-${i}-tdes`) as HTMLInputElement | null;
      if (des && document.activeElement !== des) des.value = th.designation;
      des?.classList.toggle("sh-missing", !th.designation.trim());
      const side = document.getElementById(`sh-${i}-tside`) as HTMLSelectElement | null;
      if (side) side.value = th.side;
    });
    for (const b of p.shaft.bores ?? []) {
      const vals: [string, number | null, boolean][] = [["d", b.diameter, true], ["depth", b.depth, true], ["sd", b.sink?.diameter ?? null, true],
        ["sdepth", b.sink?.type === "flat" ? b.sink.depth : null, true], ["sangle", b.sink?.type === "cone" ? b.sink.angle : null, true], ["tdepth", b.thread?.depth ?? null, true]];
      for (const [suf, v, req] of vals) {
        const el = document.getElementById(`bo-${b.side}-${suf}`) as HTMLInputElement | null;
        if (!el) continue;
        if (document.activeElement !== el) el.value = v === null ? "" : suf === "sangle" ? String(v).replace(".", ",") : num(v, unit);
        el.classList.toggle("sh-missing", req && v === null);
      }
      const des = document.getElementById(`bo-${b.side}-tdes`) as HTMLInputElement | null;
      if (des && b.thread) { if (document.activeElement !== des) des.value = b.thread.designation; des.classList.toggle("sh-missing", !b.thread.designation.trim()); }
    }
  }

  private shaftSection(): HTMLElement {
    const { editor } = this.env;
    const unit = this.env.getUnit();
    const segs = editor.project.shaft.segments;
    const sec = h("section", { class: "panel-section", id: "shaft-section" }, h("h2", { text: "Welle: Absätze von links nach rechts" }),
      h("p", { class: "help", text: `Jeder Absatz ist ein zylindrischer Abschnitt. Durchmesser und Länge in ${unit} eintragen. Kante links/rechts: Fase (45°) oder Radius wählen; leer = scharfe Kante.` }));
    const err = h("div", { class: "field-error", role: "alert", id: "sh-err" });
    type Key = "diameter" | "length" | "chamferLeft" | "chamferRight";
    const field = (i: number, suf: string, label: string, k: Key, placeholder: string) => {
      const inp = h("input", { id: `sh-${i}-${suf}`, inputmode: "decimal", autocomplete: "off", placeholder });
      const v = segs[i][k];
      if (v !== null) inp.value = num(v, unit);
      inp.addEventListener("change", () => {
        const cur = editor.project.shaft.segments[i];
        if (!cur) return;
        const t = inp.value.trim();
        if (t === "") {
          err.textContent = "";
          if (cur[k] !== null) editor.commit(`Absatz ${i + 1}: ${label} entfernen`, (pp) => (pp.shaft.segments[i][k] = null));
          return;
        }
        const r = parseLength(t, unit);
        if (!r.ok) return void (err.textContent = `Absatz ${i + 1}, ${label}: ${r.error}`);
        if (!(r.mm > 0)) return void (err.textContent = `Absatz ${i + 1}, ${label}: Der Wert muss größer als 0 sein.`);
        err.textContent = "";
        if (cur[k] !== null && Math.abs((cur[k] as number) - r.mm) < 1e-9) return;
        editor.commit(`Absatz ${i + 1}: ${label} = ${formatLength(r.mm, unit)}`, (pp) => (pp.shaft.segments[i][k] = r.mm));
      });
      inp.addEventListener("keydown", (e) => e.key === "Enter" && inp.dispatchEvent(new Event("change")));
      return h("label", { for: `sh-${i}-${suf}` }, label, inp);
    };
    segs.forEach((_seg, i) => {
      const del = h("button", { type: "button", id: `sh-${i}-del`, title: `Absatz ${i + 1} entfernen`, "aria-label": `Absatz ${i + 1} entfernen`, text: "✕" });
      del.addEventListener("click", () => editor.commit(`Absatz ${i + 1} entfernen`, (pp) => {
        const [gone] = pp.shaft.segments.splice(i, 1);
        // Nuten auf diesem Absatz gehen mit
        for (const key of ["keyways", "grooves"] as const) {
          const list = (pp.shaft[key] as { seg: string }[] | undefined)?.filter((c) => c.seg !== gone.id);
          if (list?.length) (pp.shaft[key] as { seg: string }[]) = list; else delete pp.shaft[key];
        }
      }));
      const ins = h("button", { type: "button", id: `sh-${i}-ins`, title: `Neuen Absatz links von Absatz ${i + 1} einfügen`, text: "+ davor" });
      ins.addEventListener("click", () => editor.commit("Absatz einfügen", (pp) => pp.shaft.segments.splice(i, 0, makeShaftSegment())));
      const where = segs.length === 1 ? "" : i === 0 ? " (links)" : i === segs.length - 1 ? " (rechts)" : "";
      sec.append(h("div", { class: "sh-seg", id: `sh-${i}` },
        h("div", { class: "sh-seg-head" }, h("span", { text: `Absatz ${i + 1}${where}` }), h("span", { class: "sh-seg-actions" }, ins, del)),
        h("div", { class: "sh-grid" },
          field(i, "d", "Durchmesser", "diameter", "fehlt"), field(i, "l", "Länge", "length", "fehlt"),
          this.edgeField(field(i, "cl", "Kante links", "chamferLeft", "keine"), i, "left"), this.edgeField(field(i, "cr", "Kante rechts", "chamferRight", "keine"), i, "right")),
        this.threadBlock(i, err)));
    });
    const add = h("button", { type: "button", id: "sh-add", class: "primary", text: "+ Absatz anhängen" });
    add.addEventListener("click", () => editor.commit("Absatz anhängen", (pp) => pp.shaft.segments.push(makeShaftSegment())));
    sec.append(err, h("div", { class: "edge-actions" }, add));
    return h("div", {}, sec, this.boreSection());
  }

  /** Auswahl Fase/Radius über dem Eingabefeld einer Kante. */
  private edgeField(label: HTMLElement, i: number, side: "left" | "right"): HTMLElement {
    const { editor } = this.env;
    const seg = editor.project.shaft.segments[i];
    const key = side === "left" ? "edgeLeft" : "edgeRight";
    const sel = h("select", { id: `sh-${i}-${side === "left" ? "cl" : "cr"}-type`, "aria-label": `Art der Kante ${side === "left" ? "links" : "rechts"}`, class: "sh-edge-type" },
      h("option", { value: "chamfer", text: "Fase 45°" }), h("option", { value: "radius", text: "Radius" }));
    sel.value = seg[key] ?? "chamfer";
    sel.addEventListener("change", () => editor.commit(`Absatz ${i + 1}: Kante ${side === "left" ? "links" : "rechts"} ${sel.value === "radius" ? "Radius" : "Fase"}`, (pp) => (pp.shaft.segments[i][key] = sel.value === "radius" ? "radius" : "chamfer")));
    label.insertBefore(sel, label.lastChild);
    return label;
  }

  /* ---------- Innenbohrungen der Welle ---------- */
  private boreSection(): HTMLElement {
    const { editor } = this.env;
    const unit = this.env.getUnit();
    const sec = h("section", { class: "panel-section", id: "bore-section" }, h("h2", { text: "Innenbohrung (zentrisch)" }),
      h("p", { class: "help", text: "Bohrung von einem Wellenende aus, optional mit Senkung und Innengewinde. Alle Werte trägst du selbst ein." }));
    const err = h("div", { class: "field-error", role: "alert" });
    for (const side of ["left", "right"] as const) {
      const sideTxt = side === "left" ? "links" : "rechts";
      const idx = () => (editor.project.shaft.bores ?? []).findIndex((x) => x.side === side);
      const b = (editor.project.shaft.bores ?? []).find((x) => x.side === side);
      const on = h("input", { type: "checkbox", id: `bo-${side}-on` });
      on.checked = !!b;
      on.addEventListener("change", () => editor.commit(on.checked ? `Innenbohrung ${sideTxt}` : `Innenbohrung ${sideTxt} entfernen`, (pp) => {
        pp.shaft.bores = (pp.shaft.bores ?? []).filter((x) => x.side !== side);
        if (on.checked) pp.shaft.bores.push(makeBore(side));
      }));
      const box = h("div", { class: "sh-seg", id: `bo-${side}` }, h("label", { class: "toggle" }, on, ` Innenbohrung am ${side === "left" ? "linken" : "rechten"} Ende`));
      sec.append(box);
      if (!b) continue;
      type B = NonNullable<typeof b>;
      const numF = (suf: string, label: string, get: (x: B) => number | null, set: (x: B, v: number | null) => void, placeholder: string, max?: number) => {
        const inp = h("input", { id: `bo-${side}-${suf}`, inputmode: "decimal", autocomplete: "off", placeholder });
        const v = get(b);
        if (v !== null) inp.value = suf === "sangle" ? String(v).replace(".", ",") : num(v, unit);
        if (v === null && placeholder === "fehlt") inp.classList.add("sh-missing");
        inp.addEventListener("change", () => {
          const t = inp.value.trim();
          if (t === "") { err.textContent = ""; return void editor.commit(`Innenbohrung ${sideTxt}: ${label} entfernen`, (pp) => set(pp.shaft.bores![idx()], null)); }
          let mm: number;
          if (suf === "sangle") {
            mm = parseFloat(t.replace("°", "").replace(",", "."));
            if (!(mm > 0 && mm < 90)) return void (err.textContent = `${label}: bitte einen Winkel zwischen 0 und 90° eingeben.`);
          } else {
            const r = parseLength(t, unit);
            if (!r.ok) return void (err.textContent = `${label}: ${r.error}`);
            if (!(r.mm > 0)) return void (err.textContent = `${label}: Der Wert muss größer als 0 sein.`);
            mm = r.mm;
          }
          err.textContent = "";
          if (max !== undefined && mm > max) return;
          editor.commit(`Innenbohrung ${sideTxt}: ${label} = ${suf === "sangle" ? mm + "°" : formatLength(mm, unit)}`, (pp) => set(pp.shaft.bores![idx()], mm));
        });
        inp.addEventListener("keydown", (e) => e.key === "Enter" && inp.dispatchEvent(new Event("change")));
        return h("label", { for: `bo-${side}-${suf}` }, label, inp);
      };
      const commitB = (label: string, fn: (x: B) => void) => editor.commit(`Innenbohrung ${sideTxt}: ${label}`, (pp) => fn(pp.shaft.bores![idx()]));
      const through = h("input", { type: "checkbox", id: `bo-${side}-through` });
      through.checked = b.through;
      through.addEventListener("change", () => commitB(through.checked ? "durchgehend" : "mit Tiefe", (x) => { x.through = through.checked; if (x.through) x.depth = null; }));
      const grid = h("div", { class: "sh-grid" }, numF("d", b.thread ? "Kernloch-Ø" : "Durchmesser", (x) => x.diameter, (x, v) => (x.diameter = v), "fehlt"));
      if (!b.through) grid.append(numF("depth", "Bohrtiefe", (x) => x.depth, (x, v) => (x.depth = v), "fehlt"));
      box.append(grid, h("label", { class: "toggle" }, through, " durchgehend"));
      // Senkung
      const sink = h("select", { id: `bo-${side}-sink` }, h("option", { value: "", text: "keine Senkung" }), h("option", { value: "flat", text: "Flachsenkung" }), h("option", { value: "cone", text: "Kegelsenkung" }));
      sink.value = b.sink?.type ?? "";
      sink.addEventListener("change", () => commitB(sink.value ? (sink.value === "flat" ? "Flachsenkung" : "Kegelsenkung") : "ohne Senkung", (x) => {
        x.sink = sink.value === "flat" ? { type: "flat", diameter: x.sink?.diameter ?? null, depth: null } : sink.value === "cone" ? { type: "cone", diameter: x.sink?.diameter ?? null, angle: null } : null;
      }));
      box.append(h("div", { class: "field" }, h("label", { for: `bo-${side}-sink`, text: "Senkung" }), sink));
      if (b.sink) {
        const sg = h("div", { class: "sh-grid" }, numF("sd", "Senk-Ø", (x) => x.sink?.diameter ?? null, (x, v) => x.sink && (x.sink.diameter = v), "fehlt"));
        if (b.sink.type === "flat") sg.append(numF("sdepth", "Senktiefe", (x) => (x.sink?.type === "flat" ? x.sink.depth : null), (x, v) => x.sink?.type === "flat" && (x.sink.depth = v), "fehlt"));
        else {
          const ang = numF("sangle", "Winkel zur Achse (°)", (x) => (x.sink?.type === "cone" ? x.sink.angle : null), (x, v) => x.sink?.type === "cone" && (x.sink.angle = v), "fehlt");
          const quick = h("span", { class: "sh-quick" });
          for (const a of [30, 45]) {
            const qb = h("button", { type: "button", id: `bo-${side}-a${a}`, text: `${a}°` });
            qb.addEventListener("click", () => commitB(`Senkwinkel ${a}°`, (x) => x.sink?.type === "cone" && (x.sink.angle = a)));
            quick.append(qb);
          }
          ang.append(quick);
          sg.append(ang);
        }
        box.append(sg);
        if (b.sink.type === "cone") box.append(h("p", { class: "help", text: "Winkel zwischen Senkfläche und Bohrungsachse: 45° entspricht einer 45°-Fase, 30° ist steiler und tiefer. Oder einen eigenen Wert eintragen." }));
      }
      // Innengewinde
      const thr = h("input", { type: "checkbox", id: `bo-${side}-thr` });
      thr.checked = !!b.thread;
      thr.addEventListener("change", () => commitB(thr.checked ? "Innengewinde" : "ohne Gewinde", (x) => (x.thread = thr.checked ? { designation: "", depth: null } : null)));
      box.append(h("label", { class: "toggle" }, thr, " Innengewinde"));
      if (b.thread) {
        const des = h("input", { id: `bo-${side}-tdes`, autocomplete: "off", placeholder: "z. B. M10" });
        des.value = b.thread.designation;
        if (!b.thread.designation.trim()) des.classList.add("sh-missing");
        des.addEventListener("change", () => commitB(`Gewinde ${des.value.trim()}`, (x) => x.thread && (x.thread.designation = des.value.trim())));
        const tg = h("div", { class: "sh-grid" }, h("label", { for: `bo-${side}-tdes` }, "Gewinde", des));
        if (!b.through) tg.append(numF("tdepth", "Gewindetiefe", (x) => x.thread?.depth ?? null, (x, v) => x.thread && (x.thread.depth = v), "fehlt"));
        box.append(tg, h("p", { class: "help", text: "Bei Gewinde ist der Durchmesser oben der Kernlochdurchmesser (aus der Gewindetabelle, wird nicht ergänzt)." }));
      }
    }
    sec.append(err);
    return sec;
  }

  /** Außengewinde auf einem Wellenabsatz: an-/abwählen und Werte eintragen. */
  private threadBlock(i: number, err: HTMLElement): HTMLElement {
    const { editor } = this.env;
    const unit = this.env.getUnit();
    const seg = editor.project.shaft.segments[i];
    const n = editor.project.shaft.segments.length;
    const chk = h("input", { type: "checkbox", id: `sh-${i}-thr` });
    chk.checked = !!seg.thread;
    chk.addEventListener("change", () => editor.commit(chk.checked ? `Absatz ${i + 1}: Gewinde` : `Absatz ${i + 1}: Gewinde entfernen`, (pp) => {
      pp.shaft.segments[i].thread = chk.checked ? { designation: "", length: null, side: i === n - 1 && n > 1 ? "right" : "left", minor: null } : null;
    }));
    const box = h("div", { class: "sh-thread" }, h("label", { class: "toggle" }, chk, " Außengewinde auf diesem Absatz"));
    const th = seg.thread;
    if (!th) return box;
    const des = h("input", { id: `sh-${i}-tdes`, autocomplete: "off", placeholder: "z. B. M20" });
    des.value = th.designation;
    des.addEventListener("change", () => {
      const v = des.value.trim();
      if (v !== editor.project.shaft.segments[i]?.thread?.designation) editor.commit(`Absatz ${i + 1}: Gewinde ${v}`, (pp) => (pp.shaft.segments[i].thread!.designation = v));
    });
    const len = (suf: string, label: string, k: "length" | "minor", placeholder: string) => {
      const inp = h("input", { id: `sh-${i}-${suf}`, inputmode: "decimal", autocomplete: "off", placeholder });
      if (th[k] !== null) inp.value = num(th[k] as number, unit);
      inp.addEventListener("change", () => {
        const cur = editor.project.shaft.segments[i]?.thread;
        if (!cur) return;
        const t = inp.value.trim();
        if (t === "") {
          err.textContent = "";
          if (cur[k] !== null) editor.commit(`Absatz ${i + 1}: ${label} entfernen`, (pp) => (pp.shaft.segments[i].thread![k] = null));
          return;
        }
        const r = parseLength(t, unit);
        if (!r.ok) return void (err.textContent = `Absatz ${i + 1}, ${label}: ${r.error}`);
        if (!(r.mm > 0)) return void (err.textContent = `Absatz ${i + 1}, ${label}: Der Wert muss größer als 0 sein.`);
        err.textContent = "";
        if (cur[k] !== null && Math.abs((cur[k] as number) - r.mm) < 1e-9) return;
        editor.commit(`Absatz ${i + 1}: ${label} = ${formatLength(r.mm, unit)}`, (pp) => (pp.shaft.segments[i].thread![k] = r.mm));
      });
      inp.addEventListener("keydown", (e) => e.key === "Enter" && inp.dispatchEvent(new Event("change")));
      return h("label", { for: `sh-${i}-${suf}` }, label, inp);
    };
    const side = h("select", { id: `sh-${i}-tside` }, h("option", { value: "left", text: "vom linken Ende" }), h("option", { value: "right", text: "vom rechten Ende" }));
    side.value = th.side;
    side.addEventListener("change", () => editor.commit(`Absatz ${i + 1}: Gewinde ${side.value === "left" ? "links" : "rechts"}`, (pp) => (pp.shaft.segments[i].thread!.side = side.value === "right" ? "right" : "left")));
    box.append(h("div", { class: "sh-grid" },
      h("label", { for: `sh-${i}-tdes` }, "Gewinde", des),
      len("tlen", "Gewindelänge", "length", "ganzer Absatz"),
      h("label", { for: `sh-${i}-tside` }, "Beginnt", side),
      len("tmin", "Kerndurchmesser", "minor", "fehlt")),
      h("p", { class: "help", text: "Kerndurchmesser bitte aus der Gewindenorm bzw. Tabelle übernehmen – die App ergänzt ihn nicht." }));
    return box;
  }

  /* ---------------- Teiledaten ---------------- */
  private metaSection(): HTMLElement {
    const { editor } = this.env;
    const m = editor.project.meta;
    const sec = h("section", { class: "panel-section" }, h("h2", { text: "Angaben zum Teil" }));
    const text = (id: string, label: string, value: string, key: "title" | "material" | "author" | "generalTolerance", hint: string) => {
      const input = h("input", { id, autocomplete: "off" });
      input.value = value;
      input.addEventListener("change", () => {
        const v = input.value.trim();
        if (v === editor.project.meta[key]) return;
        editor.commit(`${label} ändern`, (p) => (p.meta[key] = v));
      });
      sec.append(h("div", { class: "field" }, h("label", { for: id, text: label }), input, h("div", { class: "help", text: hint })));
    };
    text("meta-title", "Benennung", m.title, "title", "z. B. Halteplatte");
    text("meta-material", "Werkstoff", m.material, "material", "Bezeichnung wie vom Lieferanten/Normblatt, z. B. S235JR oder EN AW-5754. Wird nicht geprüft.");
    text("meta-tolerance", "Allgemeintoleranz", m.generalTolerance, "generalTolerance", "optional, z. B. Verweis auf die vereinbarte Toleranznorm und -klasse. Leer = „nicht angegeben“; die App schlägt nichts vor.");
    text("meta-author", "Erstellt von", m.author, "author", "optional");
    return sec;
  }
}
