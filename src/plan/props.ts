/**
 * Eigenschaften der Bauteile in der Seitenleiste. Jede Eingabe ist ein
 * Rückgängig-Schritt. Leere Felder bedeuten „offen“ – nichts wird ergänzt.
 */
import { FITTING_KIND, MEDIUM, PIPE_KIND, autoLabel, bendAngles, polylineLength } from "./elements";
import type { PlanEditor } from "./editor";
import type { Duct, Fitting, FittingKind, Flow, Heights, Medium, Pipe, PipeKind, PlanElement, PlanPage, PlanUnit } from "./model";
import { formatPlanLength, formatPlanNumber, parsePlanLength } from "./units";

type Attrs = Record<string, string>;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "text") el.textContent = v;
    else el.setAttribute(k, v);
  }
  el.append(...children);
  return el;
}

export interface PropsEnv {
  editor: PlanEditor;
  page: PlanPage;
  unit: PlanUnit;
  onDelete: () => void;
}

const badge = (open: boolean) => h("span", { class: open ? "badge badge-missing" : "badge badge-ok", text: open ? "offen" : "eingetragen" });

/** Ändert das ausgewählte Element als Rückgängig-Schritt. */
function change<T extends PlanElement>(env: PropsEnv, id: string, label: string, fn: (e: T) => void): void {
  env.editor.commit(label, (p) => {
    const page = p.pages.find((x) => x.id === p.activePageId)!;
    const e = page.elements.find((x) => x.id === id) as T | undefined;
    if (e) fn(e);
  });
}

/** Aktueller Stand des Elements (Felder können nach einer Änderung noch alte Werte im Speicher haben). */
function live<T extends PlanElement>(env: PropsEnv, e: T): T {
  return (env.editor.findElement(e.id) as T | null) ?? e;
}

function textField(env: PropsEnv, e: PlanElement, id: string, label: string, value: string, set: (e: PlanElement, v: string) => void, placeholder = ""): HTMLElement {
  const inp = h("input", { id, type: "text", autocomplete: "off", placeholder });
  inp.value = value;
  inp.addEventListener("change", () => {
    const v = inp.value.trim();
    // Vergleich am aktuellen Stand: einmal auf eine Kopie anwenden und prüfen, ob sich etwas ändert
    const now = live(env, e);
    const probe = structuredClone(now);
    set(probe, v);
    if (JSON.stringify(probe) !== JSON.stringify(now)) change(env, e.id, `${label} ändern`, (el) => set(el, v));
  });
  return h("div", { class: "field" }, h("label", { for: id, text: label }), inp);
}

function selectField<V extends string>(env: PropsEnv, e: PlanElement, id: string, label: string, value: V, options: [V, string][], set: (e: PlanElement, v: V) => void): HTMLElement {
  const sel = h("select", { id });
  for (const [v, t] of options) {
    const o = h("option", { value: v, text: t });
    o.selected = v === value;
    sel.append(o);
  }
  sel.addEventListener("change", () => change(env, e.id, `${label} ändern`, (el) => set(el, sel.value as V)));
  return h("div", { class: "field" }, h("label", { for: id, text: label }), sel);
}

/** Maß in mm (Durchmesser, Kanalmaße). Leer = offen. */
function mmField<T extends PlanElement>(env: PropsEnv, e: T, id: string, label: string, get: (e: T) => number | null, set: (e: PlanElement, v: number | null) => void): HTMLElement {
  const value = get(e);
  const inp = h("input", { id, type: "text", inputmode: "decimal", autocomplete: "off", placeholder: "offen" });
  if (value !== null) inp.value = formatPlanNumber(value, "mm");
  const err = h("div", { class: "field-error", role: "alert" });
  const commit = () => {
    const t = inp.value.trim();
    const value = get(live(env, e));
    if (!t) {
      if (value !== null) change(env, e.id, `${label} entfernen`, (el) => set(el, null));
      return;
    }
    const r = parsePlanLength(t, "mm");
    if (!r.ok) return void (err.textContent = r.error);
    if (value !== null && Math.abs(r.mm - value) < 1e-9) return;
    change(env, e.id, `${label} = ${formatPlanNumber(r.mm, "mm")} mm`, (el) => set(el, r.mm));
  };
  inp.addEventListener("change", commit);
  inp.addEventListener("keydown", (ev) => ev.key === "Enter" && commit());
  return h("div", { class: "field" }, h("label", { for: id }, `${label} (mm) `, badge(value === null)), inp, err);
}

/** Höhe in der Projekteinheit (Eingabe mit Einheit möglich, z. B. „2,8 m“). */
function heightField(env: PropsEnv, e: Pipe | Duct, id: string, label: string, get: (h: Heights) => number | null, set: (h: Heights, v: number | null) => void): HTMLElement {
  const value = get(e.heights);
  const inp = h("input", { id, type: "text", inputmode: "decimal", autocomplete: "off", placeholder: "offen" });
  if (value !== null) inp.value = `${formatPlanNumber(value, env.unit)} ${env.unit}`;
  const err = h("div", { class: "field-error", role: "alert" });
  const commit = () => {
    const t = inp.value.trim();
    const value = get(live(env, e).heights);
    if (!t) {
      if (value !== null) change<Pipe | Duct>(env, e.id, `${label} entfernen`, (el) => set(el.heights, null));
      return;
    }
    const r = /^0+([.,]0*)?\s*(mm|cm|m)?$/.test(t) ? ({ ok: true, mm: 0 } as const) : parsePlanLength(t, env.unit);
    if (!r.ok) return void (err.textContent = r.error);
    if (value !== null && Math.abs(r.mm - value) < 1e-9) return;
    change<Pipe | Duct>(env, e.id, `${label} = ${formatPlanNumber(r.mm, env.unit)} ${env.unit}`, (el) => set(el.heights, r.mm));
  };
  inp.addEventListener("change", commit);
  inp.addEventListener("keydown", (ev) => ev.key === "Enter" && commit());
  return h("div", { class: "field" }, h("label", { for: id }, `${label} `, badge(value === null)), inp, err);
}

function colorField(env: PropsEnv, e: PlanElement & { color: string }, def: string): HTMLElement {
  const inp = h("input", { id: "el-color", type: "color" });
  inp.value = e.color;
  inp.addEventListener("change", () => change<PlanElement & { color: string }>(env, e.id, "Farbe ändern", (el) => (el.color = inp.value)));
  const reset = h("button", { type: "button", text: "Standardfarbe" });
  reset.addEventListener("click", () => change<PlanElement & { color: string }>(env, e.id, "Farbe zurücksetzen", (el) => (el.color = def)));
  return h("div", { class: "field" }, h("label", { for: "el-color", text: "Farbe" }), h("div", { class: "edge-actions" }, inp, reset));
}

const FLOW: [Flow, string][] = [["none", "keine Angabe"], ["forward", "in Zeichenrichtung"], ["backward", "gegen Zeichenrichtung"]];

function heightsBlock(env: PropsEnv, e: Pipe | Duct): HTMLElement[] {
  return [
    h("h3", { class: "sub-h", text: "Höhenlage" }),
    h("p", { class: "help", text: "Aus der Draufsicht nicht erkennbar, deshalb hier eintragen (über Fußboden). Offene Höhen werden nicht geschätzt." }),
    heightField(env, e, "el-h-start", "Höhe am Anfang", (hh) => hh.start, (hh, v) => (hh.start = v)),
    heightField(env, e, "el-h-end", "Höhe am Ende", (hh) => hh.end, (hh, v) => (hh.end = v)),
    heightField(env, e, "el-h-vert", "Zusätzliche Steig-/Fallstrecke", (hh) => hh.vertical, (hh, v) => (hh.vertical = v)),
    textField(env, e, "el-h-ref", "Bezug der Höhe", e.heights.reference, (el, v) => ((el as Pipe | Duct).heights.reference = v), e.type === "pipe" ? "z. B. Rohrachse" : "z. B. Unterkante Kanal"),
  ];
}

function lengthInfo(env: PropsEnv, e: Pipe | Duct): HTMLElement {
  const plan = polylineLength(e.points);
  const lines = [h("p", { class: "pl-big", text: `Planlänge: ${formatPlanLength(plan, env.page, env.unit)}` })];
  if (e.type === "duct") {
    const b = bendAngles(e.points);
    if (b.length) lines.push(h("p", { class: "help", text: `${b.length} Richtungswechsel im Linienzug (${b.map((a) => `${a}°`).join(", ")}) – erscheinen in der Stückliste als Bögen.` }));
  }
  return h("div", {}, ...lines);
}

function pipeSection(env: PropsEnv, e: Pipe): HTMLElement[] {
  return [
    lengthInfo(env, e),
    selectField(env, e, "el-pipe-kind", "Leitungstyp", e.kind, Object.entries(PIPE_KIND).map(([k, v]) => [k as PipeKind, v.label]), (el, v) => {
      const p = el as Pipe;
      if (p.color === PIPE_KIND[p.kind].color) p.color = PIPE_KIND[v].color; // Standardfarbe mitführen
      p.kind = v;
    }),
    mmField(env, e, "el-diameter", "Außendurchmesser", (x) => x.diameter, (el, v) => ((el as Pipe).diameter = v)),
    textField(env, e, "el-dimension", "Dimension (Text)", e.dimension, (el, v) => ((el as Pipe).dimension = v), "z. B. Cu 12×1 oder DN 20"),
    textField(env, e, "el-material", "Material", e.material, (el, v) => ((el as Pipe).material = v), "optional"),
    textField(env, e, "el-insulation", "Dämmung", e.insulation, (el, v) => ((el as Pipe).insulation = v), "optional, z. B. 13 mm"),
    selectField(env, e, "el-flow", "Strömungsrichtung", e.flow, FLOW, (el, v) => ((el as Pipe).flow = v)),
    textField(env, e, "el-label", "Beschriftung", e.label, (el, v) => ((el as Pipe).label = v), autoLabel(e, (mm) => formatPlanNumber(mm, "mm"))),
    colorField(env, e, PIPE_KIND[e.kind].color),
    ...heightsBlock(env, e),
  ];
}

function ductSection(env: PropsEnv, e: Duct): HTMLElement[] {
  const out: HTMLElement[] = [
    lengthInfo(env, e),
    selectField(env, e, "el-medium", "Luftart", e.medium, Object.entries(MEDIUM).map(([k, v]) => [k as Medium, v.label]), (el, v) => {
      const d = el as Duct;
      if (d.color === MEDIUM[d.medium].color) d.color = MEDIUM[v].color;
      d.medium = v;
    }),
    selectField(env, e, "el-shape", "Querschnitt", e.shape, [["rect", "rechteckig"], ["round", "rund"]], (el, v) => ((el as Duct).shape = v)),
  ];
  if (e.shape === "rect") {
    out.push(mmField(env, e, "el-width", "Breite", (x) => x.width, (el, v) => ((el as Duct).width = v)));
    out.push(mmField(env, e, "el-height", "Höhe", (x) => x.height, (el, v) => ((el as Duct).height = v)));
  } else {
    out.push(mmField(env, e, "el-diameter", "Durchmesser", (x) => x.diameter, (el, v) => ((el as Duct).diameter = v)));
  }
  out.push(
    selectField(env, e, "el-basis", "Maße sind", e.basis, [["inner", "Innenmaße (lichte Weite)"], ["outer", "Außenmaße"]], (el, v) => ((el as Duct).basis = v)),
    textField(env, e, "el-material", "Material", e.material, (el, v) => ((el as Duct).material = v), "optional, z. B. verzinktes Blech"),
    textField(env, e, "el-insulation", "Dämmung", e.insulation, (el, v) => ((el as Duct).insulation = v), "optional"),
    selectField(env, e, "el-flow", "Strömungsrichtung", e.flow, FLOW, (el, v) => ((el as Duct).flow = v)),
    textField(env, e, "el-label", "Beschriftung", e.label, (el, v) => ((el as Duct).label = v), autoLabel(e, (mm) => formatPlanNumber(mm, "mm"))),
    colorField(env, e, MEDIUM[e.medium].color),
    ...heightsBlock(env, e),
  );
  return out;
}

function fittingSection(env: PropsEnv, e: Fitting): HTMLElement[] {
  const rot = h("input", { id: "el-rotation", type: "number", step: "15", value: String(e.rotation), inputmode: "numeric" });
  rot.addEventListener("change", () => change<Fitting>(env, e.id, "Drehen", (el) => (el.rotation = ((parseFloat(rot.value) || 0) % 360 + 360) % 360)));
  const turn = h("button", { type: "button", id: "el-rotate-90", text: "↻ 90° drehen" });
  turn.addEventListener("click", () => change<Fitting>(env, e.id, "Drehen", (el) => (el.rotation = (el.rotation + 90) % 360)));
  return [
    selectField(env, e, "el-fitting-kind", "Formteil", e.kind, Object.entries(FITTING_KIND).map(([k, v]) => [k as FittingKind, v]), (el, v) => ((el as Fitting).kind = v)),
    selectField(env, e, "el-medium", "Luftart", e.medium, Object.entries(MEDIUM).map(([k, v]) => [k as Medium, v.label]), (el, v) => {
      const f = el as Fitting;
      if (f.color === MEDIUM[f.medium].color) f.color = MEDIUM[v].color;
      f.medium = v;
    }),
    textField(env, e, "el-angle", "Winkel", e.angle, (el, v) => ((el as Fitting).angle = v), "z. B. 90° (offen, wenn leer)"),
    textField(env, e, "el-dimension", "Maße", e.dimension, (el, v) => ((el as Fitting).dimension = v), "z. B. 400×300 auf 300×200"),
    textField(env, e, "el-label", "Beschriftung", e.label, (el, v) => ((el as Fitting).label = v), "optional"),
    h("div", { class: "field" }, h("label", { for: "el-rotation", text: "Drehung (Grad)" }), rot, h("div", { class: "edge-actions" }, turn)),
    colorField(env, e, MEDIUM[e.medium].color),
  ];
}

export const ELEMENT_TITLE: Record<PlanElement["type"], string> = { measure: "Messstrecke", pipe: "Rohrleitung", duct: "Luftkanal", fitting: "Formteil" };

export function elementSection(env: PropsEnv, e: PlanElement): HTMLElement {
  const sec = h("section", { class: "panel-section" }, h("h2", { text: ELEMENT_TITLE[e.type] }));
  const del = h("button", { type: "button", id: "el-delete", text: "Löschen" });
  del.addEventListener("click", env.onDelete);
  if (e.type === "pipe") sec.append(...pipeSection(env, e));
  else if (e.type === "duct") sec.append(...ductSection(env, e));
  else if (e.type === "fitting") sec.append(...fittingSection(env, e));
  sec.append(h("div", { class: "edge-actions" }, del));
  return sec;
}
