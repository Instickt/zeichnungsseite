import "../pruefen";
import "../dragPopups";
import "../ribbonFit";
/**
 * Kühllast-Werkzeug – Einstieg.
 * Alle Daten bleiben im Browser (Autospeicher im lokalen Speicher, Dateien nur
 * auf Wunsch zum Herunterladen). Es wird nichts an Server gesendet.
 */
import { areaClips } from "../videos/videos";
import { setupShare } from "../share";
import "../style.css";
import "./kuehllast.css";
import "../bkb.css";
import { applyIcons, icon } from "../icons";
import { setupCommandSearch, setupRibbon } from "../ribbon";
import { loadBrand } from "../branding";
import { setupBranding } from "../brandingDialog";
import { ASSUMED, DISCLAIMER, G_VALUE, QUELLEN, SHADING, calculate, formatSolarHour, requiredMissing, sourceText, windowArea, type CoolingResult } from "./calc";
import { COMPONENT_LABEL, ORIENTATIONS, WINDOW_ORIENTATION_LABEL, emptyInput, makeComponent, makeWindow, type ComponentKind, type CoolingInput, type Orientation, type WindowOrientation } from "./model";
import { DEVICE_NOTE, VDI_NOTE, exportReport } from "./report";
import { loadPdf } from "../pdf";
import { AUTOSAVE_KEY, coolingFilename, parseCooling, serializeCooling } from "./storage";
import { setupSaveReminder } from "../saveReminder";
import "../mobile/shell";
import { countVisit } from "../live/visits";
import { onSave } from "../fresh";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "text") el.textContent = v;
    else el.setAttribute(k, v);
  }
  el.append(...children);
  return el;
}
const fmt = (n: number, d = 0) => n.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });
const todayIso = () => new Date().toISOString().slice(0, 10);

/** Zahl aus Eingabe (Komma oder Punkt). Leer = null, ungültig = NaN. */
export function parseNum(s: string): number | null {
  const t = s.trim().replace(/\s/g, "").replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}
const showNum = (n: number | null) => (n === null ? "" : String(n).replace(".", ","));

let input: CoolingInput = emptyInput();
let result: CoolingResult | null = null;
let stale = false;

function toast(msg: string, error = false): void {
  const t = $("kl-toast");
  t.textContent = msg;
  t.classList.toggle("error", error);
  t.hidden = false;
  clearTimeout((toast as unknown as { timer?: number }).timer);
  (toast as unknown as { timer?: number }).timer = window.setTimeout(() => (t.hidden = true), error ? 7000 : 3500);
}

function autosave(): void {
  try { localStorage.setItem(AUTOSAVE_KEY, serializeCooling(input, result)); } catch { /* privates Fenster */ }
}
onSave(() => { if (!document.body.classList.contains("share-previewing")) localStorage.setItem(AUTOSAVE_KEY, serializeCooling(input, result)); });

const reminder = setupSaveReminder(() => $("kl-save").click(), "„Öffnen“");
function changed(): void {
  reminder.changed();
  if (result) stale = true;
  autosave();
  renderStatus();
  renderResult();
}

/* ---------------- Formular-Bausteine ---------------- */

type NumKey = { [K in keyof CoolingInput]: CoolingInput[K] extends number | null ? K : never }[keyof CoolingInput];
type StrKey = "roomName" | "usage" | "location" | "presence" | "ventilationNote" | "usageTimes" | "notes";

function numField(key: NumKey, label: string, unit: string, help = "", placeholder = ""): HTMLElement {
  const id = `kl-${key}`;
  const inp = h("input", { id, type: "text", inputmode: "decimal", autocomplete: "off", placeholder });
  inp.value = showNum(input[key] as number | null);
  const err = h("div", { class: "field-error", id: `${id}-err` });
  inp.addEventListener("input", () => {
    const v = parseNum(inp.value);
    if (v !== null && Number.isNaN(v)) { err.textContent = "Bitte eine Zahl eingeben (z. B. 2,5)."; return; }
    err.textContent = "";
    (input as unknown as Record<string, unknown>)[key] = v;
    changed();
  });
  return h("div", { class: "field" }, h("label", { for: id, text: label }), h("div", { class: "kl-unit" }, inp, h("span", { text: unit })), ...(help ? [h("small", { class: "kl-help", text: help })] : []), err);
}

function textField(key: StrKey, label: string, placeholder = "", area = false): HTMLElement {
  const id = `kl-${key}`;
  const el = area ? h("textarea", { id, rows: "2", placeholder }) : h("input", { id, type: "text", placeholder });
  el.value = input[key];
  el.addEventListener("input", () => { input[key] = el.value; changed(); });
  return h("div", { class: "field" }, h("label", { for: id, text: label }), el);
}

function selectField<T extends string>(id: string, label: string, options: [T, string][], get: () => T, set: (v: T) => void, help = ""): HTMLElement {
  const sel = h("select", { id });
  for (const [v, l] of options) sel.append(h("option", { value: v, text: l }));
  sel.value = get();
  sel.addEventListener("change", () => { set(sel.value as T); changed(); render(); });
  return h("div", { class: "field" }, h("label", { for: id, text: label }), sel, ...(help ? [h("small", { class: "kl-help", text: help })] : []));
}

function badge(kind: "pflicht" | "optional"): HTMLElement {
  return h("span", { class: `kl-badge kl-${kind}`, text: kind === "pflicht" ? "Pflicht" : "optional" });
}

function cell(label: string, el: HTMLElement): HTMLElement {
  return h("label", { class: "kl-cell" }, h("span", { text: label }), el);
}

function numInput(id: string, value: number | null, set: (v: number | null) => void, placeholder = ""): HTMLInputElement {
  const el = h("input", { id, type: "text", inputmode: "decimal", autocomplete: "off", placeholder });
  el.value = showNum(value);
  el.addEventListener("input", () => {
    const v = parseNum(el.value);
    el.classList.toggle("invalid", v !== null && Number.isNaN(v));
    if (v !== null && Number.isNaN(v)) return;
    set(v);
    changed();
  });
  return el;
}

/* ---------------- Pflichtangaben ---------------- */

function requiredSection(): HTMLElement {
  const sec = h("section", { class: "panel-section kl-required", id: "kl-sec-required" });
  sec.append(h("h2", {}, "Pflichtangaben ", badge("pflicht")));
  sec.append(h("p", { class: "kl-help", text: "Diese Angaben reichen für eine erste Berechnung. Alles Weitere ist freiwillig." }));
  const row = h("div", { class: "kl-row" });
  row.append(numField("area", "Raumfläche *", "m²"), numField("height", "Raumhöhe *", "m"));
  sec.append(row);

  // Außenflächen
  const ext = h("fieldset", { class: "kl-fieldset", id: "kl-exterior" });
  ext.append(h("legend", { text: "Ausrichtung der Außenflächen *" }));
  ext.append(h("small", { class: "kl-help", text: "Welche Wände des Raums grenzen nach außen? Mehrfachauswahl möglich." }));
  const grid = h("div", { class: "kl-checks" });
  for (const o of ORIENTATIONS) {
    const cb = h("input", { type: "checkbox", id: `kl-ext-${o.id}` });
    cb.checked = input.exterior.includes(o.id);
    cb.addEventListener("change", () => {
      input.exterior = ORIENTATIONS.map((x) => x.id).filter((id) => (id === o.id ? cb.checked : input.exterior.includes(id)));
      changed();
    });
    grid.append(h("label", { class: "kl-check" }, cb, ` ${o.label}`));
  }
  const roof = h("input", { type: "checkbox", id: "kl-ext-roof" });
  roof.checked = input.roofExterior;
  roof.addEventListener("change", () => { input.roofExterior = roof.checked; changed(); });
  grid.append(h("label", { class: "kl-check" }, roof, " Dach liegt außen"));
  ext.append(grid);
  sec.append(ext);

  // Fenster
  const win = h("fieldset", { class: "kl-fieldset", id: "kl-windows" });
  win.append(h("legend", { text: "Fenster: Himmelsrichtung, Anzahl und Größe *" }));
  const none = h("input", { type: "checkbox", id: "kl-no-windows" });
  none.checked = input.noWindows;
  none.addEventListener("change", () => { input.noWindows = none.checked; changed(); render(); });
  win.append(h("label", { class: "kl-check" }, none, " Der Raum hat keine Fenster"));
  if (!input.noWindows) {
    input.windows.forEach((w, i) => {
      const sel = h("select", { id: `kl-win-${i}-dir` });
      for (const [v, l] of Object.entries(WINDOW_ORIENTATION_LABEL)) sel.append(h("option", { value: v, text: l }));
      sel.value = w.orientation;
      sel.addEventListener("change", () => { w.orientation = sel.value as WindowOrientation; changed(); });
      const del = h("button", { type: "button", class: "kl-del", id: `kl-win-${i}-del`, "aria-label": "Fenstergruppe entfernen", title: "Entfernen", text: "✕" });
      del.addEventListener("click", () => { input.windows.splice(i, 1); changed(); render(); });
      const area = windowArea(w);
      win.append(h("div", { class: "kl-win" },
        cell("Richtung", sel),
        cell("Anzahl", numInput(`kl-win-${i}-n`, w.count, (v) => (w.count = v), "z. B. 2")),
        cell("Breite je Fenster (m)", numInput(`kl-win-${i}-w`, w.width, (v) => (w.width = v), "z. B. 1,2")),
        cell("Höhe je Fenster (m)", numInput(`kl-win-${i}-h`, w.height, (v) => (w.height = v), "z. B. 1,4")),
        del,
        h("small", { class: "kl-help kl-win-area", id: `kl-win-${i}-area`, text: area !== null ? `= ${fmt(area, 2)} m²` : "" }),
      ));
    });
    const add = h("button", { type: "button", id: "kl-win-add", text: "+ Fenster mit anderer Richtung oder Größe" });
    add.addEventListener("click", () => { input.windows.push(makeWindow(input.exterior[0] ?? "S")); changed(); render(); });
    win.append(add);
  }
  sec.append(win);

  // Sonnenschutz
  if (!input.noWindows) {
    const sun = h("fieldset", { class: "kl-fieldset", id: "kl-shading" });
    sun.append(h("legend", { text: "Sonnenschutz vorhanden? *" }));
    sun.append(h("small", { class: "kl-help", text: "z. B. Außenjalousien, Rollläden oder Markisen" }));
    const radios = h("div", { class: "kl-checks" });
    for (const [v, l] of [["ja", "Ja"], ["nein", "Nein"]] as const) {
      const r = h("input", { type: "radio", name: "kl-shading", id: `kl-shading-${v}`, value: v });
      r.checked = input.shading === v;
      r.addEventListener("change", () => { input.shading = v; changed(); render(); });
      radios.append(h("label", { class: "kl-check" }, r, ` ${l}`));
    }
    sun.append(radios);
    sec.append(sun);
  }

  sec.append(numField("persons", "Übliche Anzahl Personen im Raum *", "Personen"));
  return sec;
}

/* ---------------- Optionale Angaben ---------------- */

const openGroups = new Set<string>();

function group(id: string, title: string, ...content: HTMLElement[]): HTMLElement {
  const d = h("details", { class: "kl-group", id });
  if (openGroups.has(id)) d.open = true;
  d.addEventListener("toggle", () => (d.open ? openGroups.add(id) : openGroups.delete(id)));
  d.append(h("summary", {}, title, " ", badge("optional")), ...content);
  return d;
}

function componentsBlock(): HTMLElement {
  const box = h("div", { id: "kl-components" });
  box.append(h("p", { class: "kl-help", text: "Fläche und U-Wert stehen z. B. im Energieausweis oder in der Bauakte. Ohne Angabe wird das Bauteil nicht berücksichtigt – es werden keine Werte erfunden." }));
  input.components.forEach((c, i) => {
    const kind = h("select", { id: `kl-comp-${i}-kind` });
    for (const [v, l] of Object.entries(COMPONENT_LABEL)) kind.append(h("option", { value: v, text: l }));
    kind.value = c.kind;
    kind.addEventListener("change", () => { c.kind = kind.value as ComponentKind; changed(); render(); });
    const del = h("button", { type: "button", class: "kl-del", id: `kl-comp-${i}-del`, "aria-label": "Bauteil entfernen", title: "Entfernen", text: "✕" });
    del.addEventListener("click", () => { input.components.splice(i, 1); changed(); render(); });
    const row = h("div", { class: "kl-comp" }, cell("Bauteil", kind));
    if (c.kind === "aussenwand") {
      const dir = h("select", { id: `kl-comp-${i}-dir` });
      dir.append(h("option", { value: "", text: "–" }));
      for (const o of ORIENTATIONS) dir.append(h("option", { value: o.id, text: o.label }));
      dir.value = c.orientation;
      dir.addEventListener("change", () => { c.orientation = dir.value as Orientation | ""; changed(); });
      row.append(cell("Richtung", dir));
    }
    row.append(
      cell("Fläche (m²)", numInput(`kl-comp-${i}-a`, c.area, (v) => (c.area = v))),
      cell("U-Wert W/(m²·K)", numInput(`kl-comp-${i}-u`, c.u, (v) => (c.u = v))),
    );
    if (c.kind !== "aussenwand" && c.kind !== "dach") {
      const st = h("select", { id: `kl-comp-${i}-state` });
      for (const [v, l] of [["", "–"], ["beheizt", "beheizt"], ["unbeheizt", "unbeheizt"], ["gekuehlt", "gekühlt"]]) st.append(h("option", { value: v, text: l }));
      st.value = c.adjacentState;
      st.addEventListener("change", () => { c.adjacentState = st.value as typeof c.adjacentState; changed(); });
      row.append(cell("Nachbarraum", st), cell("Temperatur dort (°C)", numInput(`kl-comp-${i}-t`, c.adjacentTemp, (v) => (c.adjacentTemp = v))));
    }
    row.append(del);
    box.append(row);
  });
  const add = h("button", { type: "button", id: "kl-comp-add", text: "+ Bauteil hinzufügen" });
  add.addEventListener("click", () => {
    const c = makeComponent(input.components.length === 0 ? "aussenwand" : "dach");
    if (c.kind === "aussenwand") c.orientation = input.exterior[0] ?? "";
    input.components.push(c);
    changed();
    render();
  });
  box.append(add);
  return box;
}

function optionalSection(): HTMLElement {
  const sec = h("section", { class: "panel-section kl-optional", id: "kl-sec-optional" });
  sec.append(h("h2", {}, "Genauere Berechnung ", badge("optional")));
  sec.append(h("p", { class: "kl-help", text: "Freiwillig. Jede Angabe ersetzt eine Annahme und verbessert die Einschätzung." }));

  sec.append(group("kl-g-room", "Raum und Standort",
    numField("volume", "Raumvolumen", "m³", "Leer lassen: wird aus Fläche × Höhe berechnet.", input.area !== null && input.height !== null ? fmt(input.area * input.height, 1) : ""),
    textField("roomName", "Raumname", "z. B. Büro 2.14"),
    textField("usage", "Raumnutzung", "z. B. Büro, Besprechung, Laden"),
    textField("location", "Standort", "z. B. Ort oder Adresse (nur für den Bericht)"),
    numField("latitude", "Geografische Breite", "° Nord", `Für den Sonnenstand. Ohne Angabe: ${ASSUMED.latitude}° (etwa Mitte Deutschlands).`),
  ));

  const glazing = selectField("kl-glazing", "Art der Verglasung", [["", "nicht angegeben"], ["2fach", `Zweifach-Wärmeschutz (g ≈ ${G_VALUE["2fach"]})`], ["3fach", `Dreifach-Wärmeschutz (g ≈ ${G_VALUE["3fach"]})`], ["eigen", "eigener g-Wert (Herstellerangabe)"]], () => input.glazing, (v) => (input.glazing = v));
  const winContent: HTMLElement[] = [glazing];
  if (input.glazing === "eigen") winContent.push(numField("gValue", "g-Wert der Verglasung", "", "Gesamtenergiedurchlassgrad laut Hersteller, z. B. 0,5"));
  winContent.push(numField("uWindow", "U-Wert der Fenster", "W/(m²·K)", "Für den Wärmedurchgang durch die Fenster."));
  if (input.shading === "ja") {
    winContent.push(selectField("kl-shading-type", "Art des Sonnenschutzes", [["", "nicht angegeben"], ...Object.entries(SHADING).map(([k, v]) => [k, `${v.label} (F_C ${String(v.fc).replace(".", ",")})`] as [string, string])] as [typeof input.shadingType, string][], () => input.shadingType, (v) => (input.shadingType = v)));
  }
  sec.append(group("kl-g-window", "Fenster und Verglasung", ...winContent));
  sec.append(group("kl-g-build", "Wände, Dach, Decke und Nachbarräume", componentsBlock()));
  sec.append(group("kl-g-people", "Personen und Nutzungszeiten",
    textField("presence", "Aufenthaltsdauer der Personen", "z. B. 8–17 Uhr, 2 Std. Besprechung"),
    textField("usageTimes", "Typische Nutzungszeiten des Raums", "z. B. Mo–Fr 7–18 Uhr"),
    h("small", { class: "kl-help", text: "Wird im Bericht dokumentiert. Die Spitzenlast rechnet weiterhin mit allen Personen gleichzeitig." }),
  ));
  sec.append(group("kl-g-internal", "Geräte, Beleuchtung und sonstige Wärmequellen",
    numField("devicesW", "Geräte (Summe)", "W", "Leistung laut Typenschild, z. B. PCs, Bildschirme, Drucker. 0 = keine."),
    numField("lightingW", "Beleuchtung (Summe)", "W", "0 = aus bzw. keine zur Spitzenzeit."),
    numField("otherW", "Sonstige Wärmequellen", "W", "z. B. Server, Kühlschrank, Maschinen, Kochgeräte."),
  ));
  sec.append(group("kl-g-air", "Lüftung und Luftzufuhr",
    numField("outdoorAir", "Außenluft, die ungekühlt in den Raum gelangt", "m³/h", "z. B. Fensterlüftung oder Lüftungsanlage ohne Kühlung."),
    numField("airChange", "oder Luftwechsel", "1/h", "Wird mit dem Raumvolumen umgerechnet, falls oben nichts steht."),
    textField("ventilationNote", "Fenstertüren, weitere Luftzufuhr", "z. B. Terrassentür oft offen", true),
  ));
  sec.append(group("kl-g-climate", "Raumklima und Auslegung",
    numField("tInside", "Gewünschte Raumtemperatur", "°C", `Ohne Angabe: ${ASSUMED.tInside} °C (Annahme).`),
    numField("rhInside", "Gewünschte Luftfeuchte", "%", "Nur für den Bericht; die Entfeuchtung wird nicht berechnet."),
    numField("tOutside", "Außentemperatur für die Auslegung", "°C", `Ohne Angabe: ${ASSUMED.tOutside} °C (Annahme).`),
    numField("safetyPercent", "Zuschlag auf die Kühllast", "%", "Entscheidet der Fachbetrieb. Ohne Angabe: kein Zuschlag."),
    textField("notes", "Notizen", "", true),
  ));
  return sec;
}

/* ---------------- Ergebnis ---------------- */

function renderStatus(): void {
  const miss = requiredMissing(input);
  const btn = $("kl-calc") as HTMLButtonElement;
  const st = $("kl-status");
  st.textContent = miss.length ? `Noch nötig: ${miss.join(", ")}` : result && !stale ? "Ergebnis aktuell" : "Alle Pflichtangaben vorhanden – jetzt berechnen.";
  st.className = miss.length ? "kl-status warn" : "kl-status ok";
  btn.setAttribute("aria-describedby", "kl-status");
  renderOutline();
}

function openGroup(field: string): void {
  const map: Record<string, string> = {
    uWindow: "kl-g-window", glazing: "kl-g-window", shadingType: "kl-g-window", components: "kl-g-build", presence: "kl-g-people", usageTimes: "kl-g-people",
    devicesW: "kl-g-internal", lightingW: "kl-g-internal", otherW: "kl-g-internal", outdoorAir: "kl-g-air", tInside: "kl-g-climate", latitude: "kl-g-room",
  };
  const id = map[field];
  if (!id) return;
  openGroups.add(id);
  const d = $(id) as HTMLDetailsElement;
  d.open = true;
  d.scrollIntoView({ behavior: "smooth", block: "start" });
  const target = d.querySelector<HTMLElement>(`#kl-${field}, input, select`);
  target?.focus({ preventScroll: true });
}

function renderResult(): void {
  const box = $("kl-result");
  box.replaceChildren();
  if (!result) {
    box.append(h("div", { class: "kl-empty" },
      h("h2", { text: "Ergebnis" }),
      h("p", { text: "Pflichtangaben ausfüllen und auf „Kühllast berechnen“ klicken." }),
      h("p", { class: "kl-help", text: DISCLAIMER }),
    ));
    return;
  }
  const r = result;
  if (stale) box.append(h("p", { class: "kl-stale", id: "kl-stale", text: "Eingaben wurden geändert – bitte neu berechnen, das Ergebnis unten ist veraltet." }));
  box.append(h("p", { class: `kl-quality q-${r.quality.level}`, id: "kl-quality" }, h("strong", { text: r.quality.label }), ` · ${r.quality.score} von ${r.quality.max} Zusatzbereichen angegeben`));
  const big = h("div", { class: "kl-big" },
    h("div", { class: "kl-kpi", id: "kl-kpi-load" }, h("span", { text: "Kühllast des Raums" }), h("strong", { id: "kl-total", text: `${fmt(r.total / 1000, 2)} kW` }), h("small", { text: `trocken ${fmt(r.sensible / 1000, 2)} kW · feucht ${fmt(r.latent / 1000, 2)} kW · ${fmt(r.perM2 ?? 0, 0)} W/m²` })),
    h("div", { class: "kl-kpi", id: "kl-kpi-required" }, h("span", { text: "Erforderliche Kühlleistung" }), h("strong", { id: "kl-required", text: `${fmt(r.required_kw, 2)} kW` }), h("small", { text: r.safetyPercent ? `inkl. ${fmt(r.safetyPercent)} % Zuschlag (Ihre Angabe)` : "ohne Zuschlag – Zuschlag optional unter „Raumklima und Auslegung“" })),
  );
  box.append(big);
  box.append(h("p", { class: "kl-disclaimer", text: DISCLAIMER }));
  box.append(h("details", { class: "kl-device", open: "" }, h("summary", { text: "Kühllast ist nicht die Gerätenennleistung" }), h("p", { text: DEVICE_NOTE })));
  if (r.peak) box.append(h("p", { class: "kl-help", text: `Spitzenzeit der Sonnenlast: ${r.peak.dayLabel}, ${formatSolarHour(r.peak.solarHour)} Sonnenzeit (wahre Ortszeit).` }));

  const tbl = h("table", { class: "kl-table", id: "kl-lines" }, h("thead", {}, h("tr", {}, h("th", { text: "Anteil" }), h("th", { text: "W" }), h("th", { text: "Rechenweg" }))));
  const tb = h("tbody");
  for (const l of r.lines) tb.append(h("tr", {}, h("td", { text: l.label }), h("td", { class: "num", text: fmt(l.watts) }), h("td", { class: "kl-detail", text: l.detail })));
  tb.append(h("tr", { class: "sum" }, h("td", { text: "Summe" }), h("td", { class: "num", text: fmt(r.total) }), h("td")));
  tbl.append(tb);
  box.append(h("h3", { text: "Lastanteile zur Spitzenzeit" }), tbl);

  if (r.missing.length) {
    const ul = h("ul", { class: "kl-missing", id: "kl-missing" });
    for (const m of r.missing) {
      const b = h("button", { type: "button", class: "kl-link", text: "ergänzen" });
      b.addEventListener("click", () => openGroup(m.field));
      ul.append(h("li", {}, m.text, " ", b));
    }
    box.append(h("h3", { text: "Für eine genauere Berechnung (freiwillig)" }), ul);
  }
  if (r.warnings.length) box.append(h("h3", { text: "Hinweise zu den Eingaben" }), h("ul", { class: "kl-warnings", id: "kl-warnings" }, ...r.warnings.map((w) => h("li", { text: w }))));
  box.append(h("h3", { text: "Verwendete Annahmen" }), h("ul", { class: "kl-assumptions", id: "kl-assumptions" }, ...r.assumptions.map((a) => h("li", {}, a.text, " ", h("span", { class: "kl-src", text: sourceText(a.source) })))));
  box.append(h("details", { class: "kl-vdi" }, h("summary", { text: "Verfahren, VDI 2078 und Quellen" }), h("p", { text: VDI_NOTE }), h("ol", {}, ...QUELLEN.map((q) => h("li", { text: q.text })))));
}

/* ---------------- Ablauf ---------------- */

let brandOpen: () => void = () => {};
/** Kasten oben im Formular: eigenes Firmenlogo für den Bericht (bleibt auf diesem Gerät). */
function brandSection(): HTMLElement {
  const b = loadBrand();
  const box = h("section", { class: "kl-brand", id: "kl-brand", "aria-label": "Dein Logo im Bericht" });
  const prev = h("div", { class: "kl-brand-prev" });
  if (b.logo) prev.append(h("img", { src: b.logo, alt: "Dein Logo" }));
  else prev.append(h("span", { text: b.name || "Kein Logo" }));
  const btn = h("button", { type: "button", id: "kl-brand-btn", text: b.logo ? "Logo ändern" : "Logo hochladen" });
  btn.addEventListener("click", () => brandOpen());
  box.append(
    prev,
    h("div", { class: "kl-brand-text" },
      h("strong", { text: "Dein Logo im Bericht" }),
      h("span", { text: b.logo || b.name ? "Erscheint oben rechts im Bericht (PDF und HTML)." : "Lade dein Firmenlogo hoch – es erscheint oben rechts im Bericht. Es bleibt auf diesem Gerät." })),
    btn,
  );
  return box;
}
function renderBrandBox(): void {
  const old = document.getElementById("kl-brand");
  if (old) old.replaceWith(brandSection());
}

function render(): void {
  const form = $("kl-form");
  const scroll = form.scrollTop;
  form.replaceChildren(...areaClips("kuehllast"), brandSection(), requiredSection(), optionalSection());
  form.scrollTop = scroll;
  renderStatus();
  renderResult();
}

/** bkbCAD X: Gliederung links – springt zu den Abschnitten, Punkte zeigen den Stand. */
function renderOutline(): void {
  const host = $("kl-outline");
  const miss = requiredMissing(input).length > 0;
  const item = (label: string, lv: "ok" | "missing" | "warning" | "", go: () => void, sub = false) => {
    const b = h("button", { type: "button", class: "mb-item" + (sub ? " kl-sub" : "") });
    b.append(h("span", { class: `mb-dot ${lv || "none"}` }), h("span", { class: "mb-name", text: label }));
    b.addEventListener("click", go);
    return b;
  };
  const jump = (el: Element | null) => el?.scrollIntoView({ behavior: "smooth", block: "start" });
  const head = h("div", { class: "mb-head" }, h("span", { class: "mb-title" }, icon("tree", 16), " Gliederung"));
  const out: HTMLElement[] = [head];
  const folder = (label: string, ic: string) => { const f = h("div", { class: "mb-folder" }); f.append(icon(ic, 16), " " + label); return f; };
  out.push(folder("Pflichtangaben", "warn"));
  out.push(item("Raum und Personen", miss ? "missing" : "ok", () => jump($("kl-sec-required"))));
  for (const fs of document.querySelectorAll<HTMLFieldSetElement>("#kl-sec-required fieldset.kl-fieldset")) {
    out.push(item(fs.querySelector("legend")?.textContent ?? "", "", () => jump(fs), true));
  }
  out.push(folder("Genauere Berechnung (optional)", "list"));
  for (const d of document.querySelectorAll<HTMLDetailsElement>("#kl-sec-optional details.kl-group")) {
    const title = (d.querySelector("summary")?.firstChild?.textContent ?? "").trim();
    out.push(item(title, "", () => { d.open = true; openGroups.add(d.id); jump(d); }, true));
  }
  out.push(folder("Ergebnis", "calc"));
  out.push(item(result ? (stale ? "Ergebnis veraltet" : "Ergebnis aktuell") : "Noch nicht berechnet", result && !stale ? "ok" : "warning", () => jump($("kl-result"))));
  host.replaceChildren(...out);
  const room = input.roomName.trim();
  $("doc-title").textContent = room ? `Kühllast — ${room}` : "Kühllast-Abschätzung";
}

/** Erste Pflichtangabe, die noch fehlt (gleiche Reihenfolge wie im Formular). */
function firstMissing(): HTMLElement | null {
  const empty = (v: number | null, min: number) => v === null || !Number.isFinite(v) || v < min;
  const id = empty(input.area, Number.MIN_VALUE) ? "kl-area"
    : empty(input.height, Number.MIN_VALUE) ? "kl-height"
    : !input.exterior.length && !input.roofExterior ? "kl-exterior"
    : !input.noWindows && (!input.windows.length || input.windows.some((w) => windowArea(w) === null)) ? "kl-windows"
    : !input.noWindows && input.shading === "" ? "kl-shading" : "kl-persons";
  return document.getElementById(id);
}

function calculateNow(): void {
  const miss = requiredMissing(input);
  if (miss.length) {
    toast(`Für die Berechnung fehlen noch: ${miss.join(", ")}.`, true);
    firstMissing()?.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  result = calculate(input);
  stale = false;
  $("kl-toast").hidden = true;
  autosave();
  renderStatus();
  renderResult();
  $("kl-result").scrollTop = 0;
  if (window.matchMedia("(max-width: 900px)").matches) $("kl-result").scrollIntoView({ behavior: "smooth" });
}

function download(blob: Blob, name: string): void {
  const a = h("a", { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

async function exportAs(kind: "pdf" | "html"): Promise<void> {
  if (!result || stale) {
    toast(result ? "Bitte zuerst neu berechnen – das Ergebnis ist veraltet." : "Bitte zuerst „Kühllast berechnen“.", true);
    return;
  }
  try {
    if (kind === "pdf") await loadPdf();
    if (!result) return;
    const f = exportReport(kind, input, result, loadBrand(), todayIso(), coolingFilename(input, kind === "pdf" ? "pdf" : "html", todayIso()));
    download(f.blob, f.filename);
    toast(`${kind === "pdf" ? "PDF" : "Bericht"} gespeichert${loadBrand().logo || loadBrand().name ? " (mit deinem Logo oben rechts)" : ""}.`);
    (window as unknown as { __lastReport?: unknown }).__lastReport = { kind, bytes: f.bytes, filename: f.filename };
  } catch (e) {
    toast((e as Error).message, true);
  }
}

function setup(): void {
  applyIcons();
  const branding = setupBranding(() => renderBrandBox());
  brandOpen = branding.open;
  setupRibbon();
  setupCommandSearch($("cmd-search") as HTMLInputElement, $("cmd-results") as HTMLUListElement);
  try {
    const saved = localStorage.getItem(AUTOSAVE_KEY);
    if (saved) {
      const { input: inp, hadResult } = parseCooling(saved);
      input = inp;
      if (hadResult && requiredMissing(input).length === 0) result = calculate(input);
    }
  } catch { /* nichts gespeichert */ }

  $("kl-calc").addEventListener("click", calculateNow);
  $("kl-new").addEventListener("click", () => {
    if (!confirmNew()) return;
    input = emptyInput();
    result = null;
    stale = false;
    openGroups.clear();
    autosave();
    render();
  });
  $("kl-save").addEventListener("click", () => {
    download(new Blob([serializeCooling(input, stale ? null : result)], { type: "application/json" }), coolingFilename(input, "kuehllast.json", todayIso()));
    reminder.saved();
    toast(stale ? "Eingaben gespeichert (ohne veraltetes Ergebnis)." : "Eingaben und Ergebnis gespeichert.");
  });
  const file = $("kl-file") as HTMLInputElement;
  $("kl-open").addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const f = file.files?.[0];
    file.value = "";
    if (!f) return;
    try {
      const { input: inp, hadResult } = parseCooling(await f.text());
      input = inp;
      result = hadResult && requiredMissing(input).length === 0 ? calculate(input) : null;
      stale = false;
      autosave();
      render();
      toast(`„${f.name}“ geöffnet.`);
    } catch (e) {
      toast((e as Error).message, true);
    }
  });
  setupShare({
    what: "die Berechnung", button: $("kl-share"), fileInput: file,
    getFile: () => ({ name: coolingFilename(input, "kuehllast.json", todayIso()), text: serializeCooling(input, stale ? null : result) }),
    save: () => $("kl-save").click(), toast,
  });
  $("kl-pdf").addEventListener("click", () => exportAs("pdf"));
  $("kl-html").addEventListener("click", () => exportAs("html"));
  render();


  (window as unknown as { __kl: unknown }).__kl = { get input() { return input; }, get result() { return result; }, calculate: calculateNow };
}

function confirmNew(): boolean {
  const empty = JSON.stringify({ ...emptyInput(), windows: [] }) === JSON.stringify({ ...input, windows: [] }) && input.windows.every((w) => w.count === null && w.width === null && w.height === null);
  return empty || window.confirm("Alle Eingaben verwerfen und neu beginnen?");
}

setup();

countVisit("kuehllast");
