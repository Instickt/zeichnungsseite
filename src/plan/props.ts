/**
 * Eigenschaften der Bauteile in der Seitenleiste. Jede Eingabe ist ein
 * Rückgängig-Schritt. Leere Felder bedeuten „offen“ – nichts wird ergänzt.
 */
import { floorRise } from "./floors";
import { markTwins } from "./mouseMenu";
import { BOXES, setSize, sizes, sizesFor } from "../klima/presets";
import { AIR_MEDIA, DEVICE_KIND, FITTING_KIND, MEDIUM, PIPE_KIND, placeholderDevice, PLACEHOLDER_PIPE_MM, autoLabel, bendAngles, ductPlaceholder, fittingOf, fittingSizeMm, sizeOpen } from "./elements";
import type { PlanEditor } from "./editor";
import type { Device, DeviceKind, Duct, Fitting, FittingKind, Flow, Medium, Note, Pipe, PipeKind, PlanElement, PlanPage, PlanUnit } from "./model";
import { formatPlanLength, formatPlanNumber, parsePlanLength } from "./units";
import { nameOfDevice, routeOf } from "./trunk";
import { hasLevels, ownLength, riserOf, strandLength, strandOf } from "./levels";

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
  /** Kondensatleitung an einem Gerät beginnen */
  onConnectCondensate: (deviceId: string) => void;
  /** Begleitleitungen (Kabelkanal, Kondensat, Strom …) nachträglich ergänzen */
  onCompanions?: (pipeId: string) => void;
  /** Gerät direkt am Plan einstellen (Drehung, Größe, Konsole) */
  onDeviceEdit?: (deviceId: string) => void;
  /** Gebäudeelement im kleinen Fenster bearbeiten (Höhe, Maße, Öffnungsrichtung) */
  onBuildingEdit?: (id: string) => void;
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
function heightField<T extends PlanElement>(env: PropsEnv, e: T, id: string, label: string, get: (e: T) => number | null, set: (e: T, v: number | null) => void): HTMLElement {
  const value = get(e);
  const inp = h("input", { id, type: "text", inputmode: "decimal", autocomplete: "off", placeholder: "offen" });
  if (value !== null) inp.value = `${formatPlanNumber(value, env.unit)} ${env.unit}`;
  const err = h("div", { class: "field-error", role: "alert" });
  const commit = () => {
    const t = inp.value.trim();
    const value = get(live(env, e));
    if (!t) {
      if (value !== null) change<T>(env, e.id, `${label} entfernen`, (el) => set(el, null));
      return;
    }
    const r = /^0+([.,]0*)?\s*(mm|cm|m)?$/.test(t) ? ({ ok: true, mm: 0 } as const) : parsePlanLength(t, env.unit);
    if (!r.ok) return void (err.textContent = r.error);
    if (value !== null && Math.abs(r.mm - value) < 1e-9) return;
    change<T>(env, e.id, `${label} = ${formatPlanNumber(r.mm, env.unit)} ${env.unit}`, (el) => set(el, r.mm));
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
    heightField(env, e, "el-h-start", "Höhe am Anfang", (x) => x.heights.start, (x, v) => (x.heights.start = v)),
    heightField(env, e, "el-h-end", "Höhe am Ende", (x) => x.heights.end, (x, v) => (x.heights.end = v)),
    heightField(env, e, "el-h-vert", "Zusätzliche Steig-/Fallstrecke", (x) => x.heights.vertical, (x, v) => (x.heights.vertical = v)),
    textField(env, e, "el-h-ref", "Bezug der Höhe", e.heights.reference, (el, v) => ((el as Pipe | Duct).heights.reference = v), e.type === "pipe" ? "z. B. Rohrachse" : "z. B. Unterkante Kanal"),
  ];
}

function lengthInfo(env: PropsEnv, e: Pipe | Duct): HTMLElement {
  const plan = ownLength(e);
  const lines = [h("p", { class: "pl-big", text: `${e.slope ? "Länge (schräg gemessen)" : "Planlänge"}: ${formatPlanLength(plan, env.page, env.unit)}` })];
  const own = routeOf(env.page, e);
  if (own) lines.push(h("p", { class: "pl-ok", id: "el-along", text: `Läuft einzeln weiter bis ${own.device ? nameOfDevice(own.device) : "zum Außengerät"}: ${formatPlanLength(own.length, env.page, env.unit)} neben einer anderen Leitung, zählt zur Länge dazu.` }));
  const r = riserOf(env.page, e);
  if (r) lines.push(h("p", { class: "pl-ok", id: "el-riser", text: `Setzt eine Leitung von ${r.fromLevel.name} fort: senkrechtes Stück ${formatPlanLength(r.length, env.page, env.unit)} – zählt zur Länge${e.type === "duct" && e.medium !== "kabel" ? ", dazu 2 Bögen 90° in der Stückliste" : ""}.` }));
  if (hasLevels(env.page) && strandOf(env.page, e).length > 1) lines.push(h("p", { class: "help", id: "el-strand", text: `Ganzer Strang über alle Ebenen: ${formatPlanLength(strandLength(env.page, e), env.page, env.unit)} (inkl. senkrechter Stücke).` }));
  if (floorRise(e)) lines.push(h("p", { class: "pl-ok", id: "el-floors", text: `Geht ins Geschoss darüber: ${formatPlanLength(floorRise(e), env.page, env.unit)} senkrecht, zählt zur Länge.` }));
  if (e.bundle) lines.push(h("p", { class: "help", text: "Liegt mit Begleitleitungen auf derselben Bahn (Kabelkanal, Kondensat, Strom …). Jede Leitung ist einzeln änderbar." }));
  if ((e.type === "pipe" || e.bundle) && env.onCompanions) {
    const b = h("button", { type: "button", id: "el-companions", class: "primary pl-comp-btn", text: e.bundle ? "Was läuft mit? Begleitleitungen ändern …" : "Was läuft mit? Begleitleitungen ergänzen …" });
    b.addEventListener("click", () => env.onCompanions!(e.id));
    lines.push(h("div", { class: "edge-actions" }, b), h("p", { class: "help", text: "Ergänzt Kabelkanal, Kondensat-, Strom- oder die zweite Leitung (z. B. Rücklauf) nachträglich – auf allen Ebenen dieses Strangs." }));
  }
  if (e.type === "duct") {
    const b = bendAngles(e.points);
    if (b.length) lines.push(h("p", { class: "help", text: `${b.length} Richtungswechsel im Linienzug (${b.map((a) => `${a}°`).join(", ")}) – erscheinen in der Stückliste als Bögen.` }));
  }
  return h("div", {}, ...lines);
}

/** gängige Größen zum Antippen; die Felder darunter bleiben für alles andere */
function sizeRow(env: PropsEnv, e: Pipe | Duct, list: [string, boolean, (el: PlanElement) => void][]): HTMLElement {
  if (!list.length) return h("div");
  return h("div", { class: "field" }, h("label", { text: "Häufige Größen" }), h("div", { class: "pl-size-row", role: "group", "aria-label": "Häufige Größen" }, ...list.map(([text, on, set]) => {
    const b = h("button", { type: "button", text, class: on ? "on" : "", "aria-pressed": String(on), "data-size": text }); b.addEventListener("click", () => change(env, e.id, `Größe ${text}`, set)); return b;
  })));
}

/** Saug- und Flüssigkeitsleitung liegen zusammen: fertiges Doppelrohr oder zwei einzelne Rohre? */
function twinRow(env: PropsEnv, e: Pipe): HTMLElement[] {
  const pair = e.bundle && e.kind.startsWith("kaelte") && env.page.elements.some((x) => x.type === "pipe" && x !== e && x.bundle === e.bundle && x.kind !== e.kind && x.kind.startsWith("kaelte"));
  if (!pair) return [];
  const b = (on: boolean, text: string) => { const q = h("button", { type: "button", text, class: !!e.twin === on ? "on" : "", "aria-pressed": String(!!e.twin === on), "data-twin": on ? "doppel" : "einzel" }); q.addEventListener("click", () => env.editor.commit(text, (p) => markTwins(p, e.id, on))); return q; };
  return [h("div", { class: "field" }, h("label", { text: "Verlegt als" }), h("div", { class: "pl-size-row", role: "group", "aria-label": "Verlegt als" }, b(true, "Doppelleitung"), b(false, "Einzelleitungen")))];
}

function pipeSection(env: PropsEnv, e: Pipe): HTMLElement[] {
  return [
    lengthInfo(env, e),
    ...connectionInfo(env, e),
    selectField(env, e, "el-pipe-kind", "Leitungstyp", e.kind, Object.entries(PIPE_KIND).map(([k, v]) => [k as PipeKind, v.label]), (el, v) => {
      const p = el as Pipe;
      if (p.color === PIPE_KIND[p.kind].color) p.color = PIPE_KIND[v].color; // Standardfarbe mitführen
      p.kind = v;
    }),
    ...twinRow(env, e),
    sizeRow(env, e, sizesFor(e.kind).map((s) => [s.text, e.dimension === s.text, (el: PlanElement) => setSize(el as Pipe, s.text)])),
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

function cableSection(env: PropsEnv, e: Duct): HTMLElement[] {
  return [
    lengthInfo(env, e),
    h("p", { class: "help", text: "Verlauf: Eckpunkte auf der Zeichenfläche ziehen. Breite und Höhe nur eintragen, wenn bekannt – sonst bleibt das Maß offen." }),
    sizeRow(env, e, [...BOXES, ...sizes().own.boxes].map((b) => [`${b.w} × ${b.h} mm`, e.width === b.w && e.height === b.h, (el: PlanElement) => { (el as Duct).width = b.w; (el as Duct).height = b.h; }])),
    mmField(env, e, "el-width", "Breite", (x) => x.width, (el, v) => ((el as Duct).width = v)),
    mmField(env, e, "el-height", "Höhe", (x) => x.height, (el, v) => ((el as Duct).height = v)),
    selectField(env, e, "el-basis", "Maße sind", e.basis, [["outer", "Außenmaße"], ["inner", "Innenmaße (nutzbarer Querschnitt)"]], (el, v) => ((el as Duct).basis = v)),
    textField(env, e, "el-material", "Material / Typ", e.material, (el, v) => ((el as Duct).material = v), "optional, z. B. PVC, Stahlblech, mit Deckel"),
    textField(env, e, "el-label", "Beschriftung", e.label, (el, v) => ((el as Duct).label = v), autoLabel(e, (mm) => formatPlanNumber(mm, "mm"))),
    colorField(env, e, MEDIUM.kabel.color),
    ...heightsBlock(env, e),
  ];
}

function ductSection(env: PropsEnv, e: Duct): HTMLElement[] {
  if (e.medium === "kabel") return cableSection(env, e);
  const out: HTMLElement[] = [
    lengthInfo(env, e),
    selectField(env, e, "el-medium", "Luftart", e.medium, AIR_MEDIA.map((k) => [k, MEDIUM[k].label] as [Medium, string]), (el, v) => {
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

function rotationField(env: PropsEnv, e: Fitting | Device): HTMLElement {
  const rot = h("input", { id: "el-rotation", type: "number", step: "15", value: String(e.rotation), inputmode: "numeric" });
  rot.addEventListener("change", () => change<Fitting | Device>(env, e.id, "Drehen", (el) => (el.rotation = ((parseFloat(rot.value) || 0) % 360 + 360) % 360)));
  const turn = h("button", { type: "button", id: "el-rotate-90", text: "↻ 90° drehen" });
  turn.addEventListener("click", () => change<Fitting | Device>(env, e.id, "Drehen", (el) => (el.rotation = (el.rotation + 90) % 360)));
  return h("div", { class: "field" }, h("label", { for: "el-rotation", text: "Drehung (Grad)" }), rot, h("div", { class: "edge-actions" }, turn));
}

function deviceSection(env: PropsEnv, e: Device): HTMLElement[] {
  const quick: HTMLElement[] = [];
  if (env.onDeviceEdit) {
    const b = h("button", { type: "button", id: "el-device-edit", class: "primary", text: "Am Gerät drehen / Größe einstellen" });
    b.addEventListener("click", () => env.onDeviceEdit!(e.id));
    quick.push(h("div", { class: "pl-dev-tip", id: "el-device-tip" },
      h("p", { class: "help", text: "Tipp: Doppelklick auf das Gerät im Plan öffnet das Einstellen direkt am Gerät – drehen (90° oder beliebiger Winkel), Breite und Tiefe ändern, Konsole wählen. Nach dem Setzen erscheint es von selbst." }),
      h("div", { class: "edge-actions" }, b)));
  }
  const out: HTMLElement[] = [
    ...quick,
    selectField(env, e, "el-device-kind", "Gerät", e.kind, Object.entries(DEVICE_KIND).map(([k, v]) => [k as DeviceKind, v.label]), (el, v) => {
      const d = el as Device;
      if (d.color === DEVICE_KIND[d.kind].color) d.color = DEVICE_KIND[v].color;
      d.kind = v;
      delete d.item;
    }),
    textField(env, e, "el-label", "Bezeichnung im Plan", e.label, (el, v) => ((el as Device).label = v), "z. B. IG 1"),
    textField(env, e, "el-model", "Hersteller / Typ", e.model, (el, v) => ((el as Device).model = v), "optional, nur wenn bekannt"),
    h("h3", { class: "sub-h", text: "Größe in der Draufsicht" }),
    h("p", { class: "help", text: "Nur eintragen, wenn bekannt (z. B. aus dem Datenblatt). Ohne Maße zeigt der Plan eine gestrichelte Platzhaltergröße, die beim Zoomen mitwächst." }),
    mmField(env, e, "el-dev-w", "Breite", (x) => x.width, (el, v) => ((el as Device).width = v)),
    mmField(env, e, "el-dev-d", "Tiefe", (x) => x.depth, (el, v) => ((el as Device).depth = v)),
    rotationField(env, e),
    h("h3", { class: "sub-h", text: "Montage" }),
    heightField(env, e, "el-dev-mount", "Montagehöhe über Fußboden", (x) => x.mountHeight, (x, v) => (x.mountHeight = v)),
    textField(env, e, "el-dev-mount-ref", "Bezug der Montagehöhe", e.mountReference, (el, v) => ((el as Device).mountReference = v), "z. B. Unterkante Gerät"),
    selectField(env, e, "el-dev-console", "Konsole", (e.mount ?? "") as "" | "boden" | "wand", [["", "keine / nicht angegeben"], ["boden", "Bodenkonsole"], ["wand", "Wandkonsole"]], (el, v) => { (el as Device).mount = v || null; delete (el as Device).mountItem; }),
    textField(env, e, "el-note", "Notiz", e.note, (el, v) => ((el as Device).note = v), "optional"),
    colorField(env, e, DEVICE_KIND[e.kind].color),
  ];
  // angeschlossene Leitungen
  const conn = env.page.elements.filter((x): x is Pipe | Duct => (x.type === "pipe" || x.type === "duct") && (x.deviceId === e.id || x.endDeviceId === e.id));
  const box = h("div", { class: "pl-conn" }, h("h3", { class: "sub-h", text: "Angeschlossene Leitungen" }));
  if (conn.length) for (const c of conn) box.append(h("p", { class: "help", text: `${c.type === "pipe" ? PIPE_KIND[c.kind].label : MEDIUM[c.medium].label}: ${c.label || autoLabel(c, (mm) => formatPlanNumber(mm, "mm"))}` }));
  else box.append(h("p", { class: "help", text: "Noch keine Leitung angeschlossen." }));
  const btn = h("button", { type: "button", id: "el-connect-condensate", class: DEVICE_KIND[e.kind].condensate && !conn.some((c) => c.type === "pipe" && c.kind === "kondensat") ? "primary" : "", text: "Kondensatleitung anschließen" });
  btn.addEventListener("click", () => env.onConnectCondensate(e.id));
  box.append(h("div", { class: "edge-actions" }, btn), h("p", { class: "help", text: "Eine Leitung, deren erster oder letzter Punkt auf dem Gerät liegt, ist angeschlossen und wandert beim Verschieben des Geräts mit." }));
  out.splice(3 + quick.length, 0, box);
  return out;
}

function connectionInfo(env: PropsEnv, e: Pipe): HTMLElement[] {
  const name = (id: string | null | undefined) => {
    const d = id ? env.page.elements.find((x): x is Device => x.type === "device" && x.id === id) : undefined;
    return d ? d.label || DEVICE_KIND[d.kind].label : null;
  };
  const a = name(e.deviceId), b = name(e.endDeviceId);
  if (!a && !b) return [];
  const off = h("button", { type: "button", id: "el-disconnect", text: "Verbindung lösen" });
  off.addEventListener("click", () => change<Pipe>(env, e.id, "Verbindung lösen", (el) => { el.deviceId = null; el.endDeviceId = null; }));
  const text = a && b ? `Angeschlossen an ${a} (Anfang) und ${b} (Ende)` : a ? `Angeschlossen an ${a}` : `Angeschlossen an ${b} (Ende)`;
  return [h("p", { class: "pl-ok", text }), h("div", { class: "edge-actions" }, off)];
}

function noteSection(env: PropsEnv, e: Note): HTMLElement[] {
  const ta = h("textarea", { id: "el-note-text", rows: "4", placeholder: "z. B. Durchbruch prüfen, Bestand klären …" });
  ta.value = e.text;
  ta.addEventListener("change", () => {
    const v = ta.value.replace(/\s+$/, "");
    if (v !== live(env, e).text) change<Note>(env, e.id, "Hinweistext ändern", (el) => (el.text = v));
  });
  return [
    h("div", { class: "field" }, h("label", { for: "el-note-text", text: "Text" }), ta),
    h("p", { class: "help", text: "Pfeilspitze und Textposition lassen sich einzeln ziehen." }),
    colorField(env, e, "#c62828"),
  ];
}

function fittingSection(env: PropsEnv, e: Fitting): HTMLElement[] {
  return [
    selectField(env, e, "el-fitting-kind", "Formteil", e.kind, Object.entries(FITTING_KIND).map(([k, v]) => [k as FittingKind, v]), (el, v) => ((el as Fitting).kind = v)),
    e.pipeKind ? selectField(env, e, "el-medium", "Leitungsart", e.pipeKind, Object.entries(PIPE_KIND).map(([k, v]) => [k as PipeKind, v.label]), (el, v) => {
      const f = el as Fitting;
      if (f.color === PIPE_KIND[f.pipeKind!].color) f.color = PIPE_KIND[v].color;
      f.pipeKind = v;
    }) : selectField(env, e, "el-medium", "Luftart", e.medium, AIR_MEDIA.map((k) => [k, MEDIUM[k].label] as [Medium, string]), (el, v) => {
      const f = el as Fitting;
      if (f.color === MEDIUM[f.medium].color) f.color = MEDIUM[v].color;
      f.medium = v;
    }),
    textField(env, e, "el-angle", "Winkel", e.angle, (el, v) => ((el as Fitting).angle = v), "z. B. 90° (offen, wenn leer)"),
    textField(env, e, "el-dimension", "Maße", e.dimension, (el, v) => ((el as Fitting).dimension = v), "z. B. 400×300 auf 300×200"),
    textField(env, e, "el-label", "Beschriftung", e.label, (el, v) => ((el as Fitting).label = v), "optional"),
    rotationField(env, e),
    colorField(env, e, fittingOf(e).color),
  ];
}

export const ELEMENT_TITLE: Record<PlanElement["type"], string> = { measure: "Messstrecke", pipe: "Leitung", duct: "Luftkanal", fitting: "Formteil", edev: "Elektro-Bauteil", device: "Gerät", note: "Hinweis", wall: "Wand", opening: "Öffnung", ceiling: "Decke" };
export const elementTitle = (e: PlanElement): string => (e.type === "duct" && e.medium === "kabel" ? "Kabelkanal" : e.type === "opening" ? (e.kind === "door" ? "Tür" : "Fenster") : ELEMENT_TITLE[e.type]);

export function elementSection(env: PropsEnv, e: PlanElement): HTMLElement {
  const sec = h("section", { class: "panel-section" }, h("h2", { text: elementTitle(e) }));
  if (sizeOpen(e)) sec.append(h("p", { class: "pl-size-hint", id: "el-size-hint", role: "status", text: sizeHint(e) }));
  const del = h("button", { type: "button", id: "el-delete", text: "Löschen" });
  del.addEventListener("click", env.onDelete);
  if (e.type === "pipe") sec.append(...pipeSection(env, e));
  else if (e.type === "duct") sec.append(...ductSection(env, e));
  else if (e.type === "fitting") sec.append(...fittingSection(env, e));
  else if (e.type === "device") sec.append(...deviceSection(env, e));
  else if (e.type === "note") sec.append(...noteSection(env, e));
  else if (e.type === "wall" || e.type === "opening" || e.type === "ceiling") {
    sec.append(h("p", { class: "help", text: "Maße ändern: doppelt auf das Element klicken. Eckpunkte verschieben: Punkt anfassen und ziehen." }));
    if (env.onBuildingEdit) {
      const ed = h("button", { type: "button", id: "el-building-edit", class: "primary", text: "Maße ändern" });
      ed.addEventListener("click", () => env.onBuildingEdit!(e.id));
      sec.append(h("div", { class: "edge-actions" }, ed, del));
      return sec;
    }
  }
  sec.append(h("div", { class: "edge-actions" }, del));
  return sec;
}

/** Hinweis „Bitte Größe anpassen“ mit der aktuell gezeigten Platzhaltergröße. */
export function sizeHint(e: PlanElement): string {
  const tail = " Bis dahin zeigt der Plan eine gestrichelte Platzhaltergröße, die beim Zoomen maßstäblich mitwächst. Sie zählt nicht als echtes Maß.";
  if (e.type === "device") {
    const ph = placeholderDevice(e);
    return `Bitte die Größe des Geräts anpassen (Breite und Tiefe unten eintragen). Platzhalter: ${ph.w} × ${ph.h} mm.` + tail;
  }
  if (e.type === "duct") return `Bitte die Größe des ${e.medium === "kabel" ? "Kabelkanals" : "Kanals"} anpassen (${e.shape === "round" ? "Durchmesser" : "Breite und Höhe"} unten eintragen). Platzhalter: ${ductPlaceholder(e)} mm.` + tail;
  if (e.type === "pipe") return `Bitte die Größe der Leitung anpassen (Durchmesser oder Dimension unten eintragen). Platzhalter: Ø ${PLACEHOLDER_PIPE_MM} mm.` + tail;
  if (e.type === "fitting") return `Bitte die Maße des Formteils anpassen (unten unter „Maße“ eintragen). Platzhalter: ca. ${fittingSizeMm(e)} mm.` + tail;
  return "";
}
