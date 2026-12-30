/**
 * Leitungsnetz bedienen: Übersicht (Systeme, Abzweige, Kreuzungen, Höhen, Durchbrüche) und die kleinen Fenster
 * direkt an der Leitung (Eigenschaften, Steigleitung, Formteil, Kreuzung, Durchbruch).
 */
import { floorOf, neighbours, storeyName, unlinkFloor } from "./floors";
import { svgEl } from "../canvas";
import type { Point, Viewport } from "../viewport";
import { outlineOf } from "./building";
import type { DrawCtx } from "./draw";
import { lineScreen, lineWidthPx } from "./draw";
import type { PlanEditor } from "./editor";
import { AIR_MEDIA, DEVICE_KIND, FITTING_KIND, MEDIUM, PIPE_KIND, makeFitting, makePipeFitting } from "./elements";
import { activeLevel, addLevel, formatHeight, hasLevels, levelOfElement, levelsOf, onLevel, type Line } from "./levels";
import { ROUND_DUCTS, materialsFor, sizesFor } from "./lineSizes";
import { newId, type Device, type FittingKind, type Medium, type PipeKind, type PlanElement, type PlanPage } from "./model";
import { crossingText, numberedPasses, partText, passLevel, passSizes } from "./netDraw";
import { endHeight, endPoint, flowOf, mergeLines, networkOf, reverseFlow, setSystemFlow, splitLine, type AutoPart, type Crossing, type EndRef, type NetSystem, type Network } from "./network";
import { growOutdoor, meetingOf, nameOfDevice, routeOf, setAlong } from "./trunk";
import { formatPlanNumber, parsePlanLength } from "./units";

type Attrs = Record<string, string>;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === "text") el.textContent = v; else el.setAttribute(k, v); }
  el.append(...children);
  return el;
}
const button = (id: string, text: string, fn: () => void, cls = "", title = "") => { const b = h("button", { type: "button", id, text, class: cls, ...(title ? { title } : {}) }); b.addEventListener("click", fn); return b; };

export interface NetUiEnv {
  host: HTMLElement;
  button: HTMLElement;
  editor: PlanEditor;
  viewport: () => Viewport;
  render: () => void;
  toast: (t: string, kind?: "info" | "error") => void;
  visible: (e: PlanElement) => boolean;
  readOnly: () => boolean;
  /** Länge (Welt) als Text */
  len: (world: number) => string;
  switchLevel: (id: string) => void;
  /** an einem Leitungsende auf der aktuellen Ebene weiterzeichnen */
  continueFrom: (ref: EndRef) => void;
  /** im anderen Geschoss an derselben Stelle weiterzeichnen */
  climb: (ref: EndRef, page: string) => void;
  goFloor: (page: string) => void;
  /** Hinweisbild rechts zeigen bzw. ausblenden */
  help: (id: string | null) => void;
  isTouch: () => boolean;
}
type Tab = "systeme" | "abzweige" | "kreuzungen" | "bogen" | "hoehen" | "durch" | "offen";

const ONE: Record<Tab, string> = { systeme: "System", abzweige: "Abzweig / Formteil", kreuzungen: "Kreuzung", bogen: "Richtungswechsel", hoehen: "Höhenwechsel", durch: "Durchbruch", offen: "Offenes Ende" };

export function setupNetUi(env: NetUiEnv) {
  const { editor } = env;
  let on = false, tab: Tab = "systeme", focus: string | null = null, spot: { at: Point; levelId: string } | null = null;
  const box = h("div", { id: "pl-net-box", class: "pl-net-box", role: "dialog", "aria-label": "Leitungsnetz", hidden: "" });
  const pop = h("div", { id: "pl-net-pop", class: "pl-net-pop", role: "dialog", "aria-label": "Leitung", hidden: "" });
  for (const el of [box, pop]) for (const t of ["pointerdown", "wheel", "dblclick"]) el.addEventListener(t, (e) => e.stopPropagation());
  env.host.append(box);
  document.body.append(pop);

  // Tippen in den Plan schließt das kleine Fenster
  env.host.addEventListener("pointerdown", (e) => { if (!pop.hidden && !box.contains(e.target as Node)) closePop(); }, true);

  const page = (): PlanPage => editor.page;
  const net = (): Network => networkOf(page());
  const commit = (label: string, fn: (pg: PlanPage) => void) => editor.commit(label, (p) => fn(p.pages.find((x) => x.id === p.activePageId)!));
  const lineOf = (id: string): Line | null => { const e = editor.findElement(id); return e && (e.type === "pipe" || e.type === "duct") ? e : null; };
  const sysName = (l: Line): string => net().systemOf.get(l.id)?.name ?? "";
  const nameOf = (l: Line): string => l.label.trim() || sysName(l);
  const fmtH = (mm: number | null): string => (mm === null ? "offen" : formatHeight(mm));

  /* ---------------- Fenster an der Arbeitsstelle ---------------- */
  let popKind: string | null = null, popAt: Point | null = null;
  function openPop(kind: string, at: Point, title: string, ...body: (HTMLElement | null)[]): void {
    popKind = kind; popAt = at;
    pop.dataset.kind = kind;
    const x = button("pl-net-pop-x", "×", closePop, "pl-net-x", "Schließen (Esc)");
    x.setAttribute("aria-label", "Schließen");
    pop.replaceChildren(h("div", { class: "pl-net-head", "data-drag-handle": "" }, h("strong", { text: title }), x), h("div", { class: "pl-net-body" }, ...body.filter((b): b is HTMLElement => !!b)));
    pop.hidden = false;
    pop.style.translate = "";
    pop.scrollTop = 0;
    place();
  }
  function place(): void {
    if (pop.hidden || !popAt) return;
    if (env.isTouch()) {
      // Handy: fester Platz über dem Dock; liegt die Stelle darunter, rückt der Plan nach oben
      pop.style.left = pop.style.top = "";
      const r = env.host.getBoundingClientRect(), P = env.viewport().toScreen(popAt), low = pop.getBoundingClientRect();
      if (r.left + P.x > low.left && r.left + P.x < low.right && r.top + P.y > low.top - 30) env.viewport().panBy(0, Math.max(50, (low.top - r.top) / 2) - P.y);
      return;
    }
    const r = env.host.getBoundingClientRect(), P = env.viewport().toScreen(popAt), w = pop.offsetWidth, hh = pop.offsetHeight;
    // unter oder über der Stelle, damit die Leitung sichtbar bleibt; ist dort kein Platz, daneben
    const x = r.left + P.x, y = r.top + P.y, below = y + 36 + hh <= r.bottom - 8, above = y - 36 - hh >= r.top + 8;
    const left = below || above ? x - w / 2 : x + 60 + w <= r.right - 8 ? x + 60 : x - 60 - w;
    const min = r.left + (on && box.offsetWidth + w + 24 < r.width ? box.offsetWidth + 20 : 8); // Übersicht links freilassen
    pop.style.left = `${Math.max(min, Math.min(r.right - w - 8, left))}px`;
    pop.style.top = `${below ? y + 36 : above ? y - 36 - hh : Math.max(r.top + 8, Math.min(r.bottom - hh - 8, y - hh / 2))}px`;
  }
  function closePop(): void { if (pop.hidden) return; pop.hidden = true; popKind = null; popAt = null; spot = null; env.render(); }

  /* ---------- Eigenschaften der Leitung ---------- */
  const field = (id: string, label: string, el: HTMLElement, wide = false) => h("div", { class: "pl-net-field" + (wide ? " wide" : "") }, h("label", { for: id, text: label }), el);
  function choice(id: string, options: [string, string][], value: string): HTMLSelectElement {
    const s = h("select", { id });
    for (const [v, t] of options) s.append(h("option", { value: v, text: t }));
    s.value = value;
    return s;
  }
  /** Auswahlliste mit „eigene Angabe …“: dann erscheint ein Textfeld */
  function withOwn(id: string, options: string[], value: string, empty: string): { el: HTMLElement; get: () => string } {
    const known = !value || options.includes(value);
    const sel = choice(id, [["", empty], ...options.map((o): [string, string] => [o, o]), ["*", "eigene Angabe …"]], known ? value : "*");
    const inp = h("input", { id: `${id}-own`, type: "text", autocomplete: "off", placeholder: "eintragen", "aria-label": "eigene Angabe" }) as HTMLInputElement;
    inp.value = known ? "" : value;
    inp.hidden = known;
    sel.addEventListener("change", () => { inp.hidden = sel.value !== "*"; if (!inp.hidden) inp.focus(); });
    return { el: h("div", { class: "pl-net-own" }, sel, inp), get: () => (sel.value === "*" ? inp.value.trim() : sel.value) };
  }
  const numberInput = (id: string, value: string, placeholder = "offen") => { const i = h("input", { id, type: "text", inputmode: "decimal", autocomplete: "off", placeholder }) as HTMLInputElement; i.value = value; return i; };

  function endText(l: Line, atStart: boolean): string {
    const n = net().nodeOf(l.id, atStart), pg = page();
    const f = floorOf(l, atStart), fp = f && editor.project.pages.find((g) => g.id === f.page);
    if (f && fp) return `geht weiter: ${storeyName(fp)}, ${env.len(Math.abs(f.dz))} ${f.dz > 0 ? "nach oben" : "nach unten"}`;
    if (!n) return "offen";
    if (n.device) { const d = pg.elements.find((e): e is Device => e.id === n.device && e.type === "device"); return d ? d.label || DEVICE_KIND[d.kind].label : "Gerät"; }
    if (n.along) { const d = routeOf(pg, l)?.device; return `läuft einzeln weiter bis ${d ? nameOfDevice(d) : "zum Außengerät"}`; }
    const others = [...n.ends.filter((r) => r.id !== l.id), ...n.through].map((r) => lineOf(r.id)).filter((x): x is Line => !!x);
    if (n.riser) { const o = others.find((x) => levelOfElement(pg, x).id !== levelOfElement(pg, l).id); return o ? `Steigleitung zu ${levelOfElement(pg, o).name}` : "Steigleitung"; }
    if (n.fitting) { const f = editor.findElement(n.fitting); return f?.type === "fitting" ? `${FITTING_KIND[f.kind]} (von Hand)` : "Formteil"; }
    if (n.degree >= 3) return n.through.length ? `zweigt ab von ${nameOf(others.find((o) => n.through.some((t) => t.id === o.id)) ?? others[0])}` : `Abzweig mit ${others.length} Leitungen`;
    return others.length ? `weiter mit ${PIPE_OR_AIR(others[0])}` : "offen";
  }
  const PIPE_OR_AIR = (l: Line) => (l.type === "pipe" ? PIPE_KIND[l.kind].short : MEDIUM[l.medium].short) + (l.type === "pipe" && (l.dimension || l.diameter !== null) ? ` ${l.dimension || `Ø ${formatPlanNumber(l.diameter!, "mm")}`}` : "");

  function lineProps(id: string, at?: Point): void {
    const l = lineOf(id);
    if (!l) return;
    const sys = net().systemOf.get(id), unit = editor.project.unit, ro = env.readOnly();
    const many = (sys?.lines.length ?? 1) > 1;
    const sysIn = h("input", { id: "pl-lp-system", type: "text", autocomplete: "off", placeholder: sys?.name ?? "" }) as HTMLInputElement;
    sysIn.value = l.system ?? (sys?.named ? sys.name : "");
    const kind = l.type === "pipe"
      ? choice("pl-lp-kind", Object.entries(PIPE_KIND).map(([k, v]) => [k, v.label]), l.kind)
      : l.medium === "kabel" ? null : choice("pl-lp-kind", AIR_MEDIA.map((k) => [k, MEDIUM[k].label]), l.medium);
    const rows: HTMLElement[] = [];
    let readDim: (x: Line) => string | null = () => null;
    const mm = (v: number | null) => (v === null ? "" : formatPlanNumber(v, "mm"));
    const readMm = (i: HTMLInputElement, name: string): { v: number | null } | string => { const t = i.value.trim(); if (!t) return { v: null }; const r = parsePlanLength(t, "mm"); return r.ok ? { v: r.mm } : `${name}: ${r.error}`; };
    if (l.type === "pipe") {
      const sizes = sizesFor(l.kind), now = l.dimension || (l.diameter !== null ? `Ø ${mm(l.diameter)}` : "");
      const dim = withOwn("pl-lp-dim", sizes.map((s) => s.text), now, "Maß offen");
      rows.push(field("pl-lp-dim", l.kind === "elektro" ? "Querschnitt / Typ" : "Dimension", dim.el));
      readDim = (x) => {
        if (x.type !== "pipe") return null;
        const t = dim.get(), s = sizes.find((q) => q.text === t);
        if (t === now) return null;
        if (s) { x.dimension = s.text; x.diameter = s.diameter; return null; }
        // „Ø 22“ oder „22“ ist ein Durchmesser, alles andere bleibt Text
        const m = /^(?:Ø\s*)?(\d+(?:[.,]\d+)?)\s*(?:mm)?$/.exec(t);
        x.dimension = m ? "" : t;
        x.diameter = m ? Number(m[1].replace(",", ".")) : null;
        return null;
      };
    } else if (l.shape === "round") {
      const dim = withOwn("pl-lp-dim", ROUND_DUCTS.map(String), mm(l.diameter), "Maß offen");
      rows.push(field("pl-lp-dim", "Durchmesser (mm)", dim.el));
      readDim = (x) => { if (x.type !== "duct") return null; const t = dim.get(); if (!t) { x.diameter = null; return null; } const r = parsePlanLength(t, "mm"); if (!r.ok) return `Durchmesser: ${r.error}`; x.diameter = r.mm; return null; };
    } else {
      const w = numberInput("pl-lp-w", mm(l.width)), hh = numberInput("pl-lp-hh", mm(l.height));
      rows.push(field("pl-lp-w", "Breite (mm)", w), field("pl-lp-hh", "Höhe (mm)", hh));
      readDim = (x) => { if (x.type !== "duct") return null; const a = readMm(w, "Breite"), b = readMm(hh, "Höhe"); if (typeof a === "string") return a; if (typeof b === "string") return b; x.width = a.v; x.height = b.v; return null; };
    }
    const mat = withOwn("pl-lp-mat", materialsFor(l.type === "pipe" ? l.kind : l.medium === "kabel" ? "kabel" : "luft"), l.material, "offen");
    rows.push(field("pl-lp-mat", l.type === "pipe" && l.kind === "elektro" ? "Leitung" : "Material", mat.el));
    const hv = (v: number | null) => (v === null ? "" : `${formatPlanNumber(v, unit)} ${unit}`);
    const auto = (s: boolean) => { const z = endHeight(page(), l, s); return z === null ? "offen" : `Ebene: ${formatHeight(z)}`; };
    const hs = numberInput("pl-lp-hs", hv(l.heights.start), auto(true)), he = numberInput("pl-lp-he", hv(l.heights.end), auto(false));
    rows.push(field("pl-lp-hs", "Höhe am Anfang (A)", hs), field("pl-lp-he", "Höhe am Ende (B)", he));
    const bent = h("input", { type: "checkbox", id: "pl-lp-bent" }) as HTMLInputElement;
    bent.checked = !!l.bent;
    const all = h("input", { type: "checkbox", id: "pl-lp-all" }) as HTMLInputElement;
    const err = h("div", { class: "field-error", role: "alert", id: "pl-lp-err" });

    const end = (atStart: boolean) => {
      const n = net().nodeOf(id, atStart), text = endText(l, atStart), linked = !!n && !n.open;
      const acts: HTMLElement[] = [];
      const fl = floorOf(l, atStart), nb = !ro && n?.open && page().house ? neighbours(editor.project, page()) : {};
      if (fl) acts.push(button(`pl-lp-go-${atStart ? "a" : "e"}`, "Ansehen", () => { closePop(); env.goFloor(fl.page); editor.select(fl.id); }, "", "In das andere Geschoss wechseln"));
      for (const [s, g] of [["↑", nb.up], ["↓", nb.down]] as const) if (g) acts.push(button(`pl-lp-floor-${s === "↑" ? "up" : "down"}-${atStart ? "a" : "e"}`, `${s} ${storeyName(g)}`, () => { closePop(); if (env.isTouch()) set(false); env.climb({ id, atStart }, g.id); }, "", `Hier ins Geschoss „${storeyName(g)}“ weiterführen`));
      if (!ro && linked && !n!.riser) acts.push(button(`pl-lp-off-${atStart ? "a" : "e"}`, "Lösen", () => detach(id, atStart), "", "Verbindung an diesem Ende trennen"));
      if (!ro && n?.along) acts.push(button(`pl-lp-tee-${atStart ? "a" : "e"}`, "Abzweig", () => { commit("Abzweig statt eigener Leitung", (pg) => setAlong(pg, id, atStart, null)); lineProps(id, at); }, "", "Ab hier eine gemeinsame Leitung mit Abzweig"));
      if (!ro && n?.open && page().kind !== "photo") acts.push(button(`pl-lp-up-${atStart ? "a" : "e"}`, "↕ Steigleitung", () => riserPop({ id, atStart }), "", "Von hier nach oben oder unten auf eine andere Einbauhöhe weiterführen"));
      return h("div", { class: "pl-net-end" }, h("b", { text: atStart ? "A" : "B" }), h("span", { class: linked ? "" : "pl-net-open", text }), ...acts);
    };
    const f = flowOf(net(), l), hasFlow = !(l.type === "pipe" && l.kind === "elektro") && !(l.type === "duct" && l.medium === "kabel");
    const flowRow = hasFlow ? h("div", { class: "pl-net-end" }, h("b", { text: "➤" }),
      h("span", { id: "pl-lp-flow", text: f.flow === "none" ? "Fließrichtung offen" : `fließt von ${f.flow === "forward" ? "A nach B" : "B nach A"} · ${f.auto ? `berechnet ${f.why}` : "von dir eingetragen"}` }),
      ...(ro ? [] : [button("pl-lp-turn", f.flow === "none" ? "A → B" : "Umkehren", () => { commit("Fließrichtung ändern", (pg) => setSystemFlow(pg, id, f.flow === "none" ? "forward" : reverseFlow(f.flow))); lineProps(id, at); }, "", "Gilt für das ganze System"),
        ...(!f.auto && f.flow !== "none" ? [button("pl-lp-auto", "Automatisch", () => { commit("Fließrichtung automatisch", (pg) => setSystemFlow(pg, id, "none")); lineProps(id, at); })] : [])])) : null;

    const ok = button("pl-lp-ok", "Übernehmen", () => {
      const probe = structuredClone(lineOf(id)!);
      const e1 = readDim(probe);
      const height = (i: HTMLInputElement, name: string): number | null | string => {
        const t = i.value.trim();
        if (!t) return null;
        if (/^[-−]?0+([.,]0*)?\s*(mm|cm|m)?$/.test(t)) return 0;
        const neg = /^[-−]/.test(t), r = parsePlanLength(t.replace(/^[-−+]/, ""), unit);
        return r.ok ? (neg ? -r.mm : r.mm) : `${name}: ${r.error}`;
      };
      const a = height(hs, "Höhe am Anfang"), b = height(he, "Höhe am Ende");
      const bad = e1 ?? (typeof a === "string" ? a : typeof b === "string" ? b : null);
      if (bad) { err.textContent = bad; return; }
      const ids = new Set(all.checked && sys ? sys.lines.map((x) => x.id) : [id]);
      const sysIds = new Set(sys?.lines.map((x) => x.id) ?? [id]), name = sysIn.value.trim();
      commit(ids.size > 1 ? "System ändern" : "Leitung ändern", (pg) => {
        for (const x of pg.elements) {
          if (x.type !== "pipe" && x.type !== "duct") continue;
          // Name und Leitungsart gelten immer für das ganze System, sonst fiele es auseinander
          if (sysIds.has(x.id)) {
            if (name) x.system = name; else delete x.system;
            if (kind && x.type === "pipe") { const k = kind.value as PipeKind; if (x.kind !== k) { if (x.color === PIPE_KIND[x.kind].color) x.color = PIPE_KIND[k].color; x.kind = k; } }
            if (kind && x.type === "duct") { const k = kind.value as Medium; if (x.medium !== k) { if (x.color === MEDIUM[x.medium].color) x.color = MEDIUM[k].color; x.medium = k; } }
          }
          if (!ids.has(x.id)) continue;
          if (x.type === "pipe" && probe.type === "pipe") { x.dimension = probe.dimension; x.diameter = probe.diameter; }
          if (x.type === "duct" && probe.type === "duct" && x.shape === probe.shape) { x.width = probe.width; x.height = probe.height; x.diameter = probe.diameter; }
          x.material = mat.get();
          if (bent.checked) x.bent = true; else delete x.bent;
          if (x.id === id) { x.heights.start = a as number | null; x.heights.end = b as number | null; }
        }
      });
      closePop();
      env.toast(ids.size > 1 ? `Für ${ids.size} Leitungen übernommen.` : "Übernommen.");
    }, "primary");
    const cut = button("pl-lp-cut", "Hier teilen", () => {
      const p = at ?? midPoint(l);
      let made = "";
      commit("Leitung teilen", (pg) => { made = splitLine(pg, id, p, newId(l.type === "pipe" ? "r" : "k"))?.id ?? ""; });
      if (!made) { env.toast("Diese Stelle liegt am Ende der Leitung. Tippe die Leitung weiter in der Mitte an.", "error"); return; }
      editor.select(made);
      lineProps(made, p);
      env.toast("Geteilt. Gib dem hinteren Stück eine andere Dimension, dann entsteht dort eine Reduzierung.");
    }, "", "An der angetippten Stelle in zwei Leitungen teilen, z. B. für eine andere Dimension");
    openPop("line", at ?? midPoint(l), `${l.type === "pipe" ? "Rohrleitung" : l.medium === "kabel" ? "Kabelkanal" : "Luftkanal"} · ${sys?.name ?? ""}`,
      h("div", { class: "pl-net-ends" }, end(true), end(false), ...(flowRow ? [flowRow] : [])),
      h("div", { class: "pl-net-grid" }, field("pl-lp-system", "System (Name)", sysIn), ...(kind ? [field("pl-lp-kind", l.type === "pipe" ? "Leitungsart" : "Luftart", kind)] : []), ...rows),
      l.type === "pipe" && l.kind !== "elektro" ? h("label", { class: "toggle" }, bent, " Rohr wird gebogen, keine Bögen als Formteil") : null,
      many ? h("label", { class: "toggle", title: "Dimension, Material und Biegen für alle Leitungen dieses Systems" }, all, ` Maß und Material für alle ${sys!.lines.length} Leitungen im System`) : null,
      err, ro ? null : h("div", { class: "pl-net-act" }, cut, ok));
    env.render(); // A und B an der Leitung zeigen
  }
  const midPoint = (l: Line): Point => { const i = Math.max(1, Math.floor(l.points.length / 2)); return { x: (l.points[i - 1].x + l.points[i].x) / 2, y: (l.points[i - 1].y + l.points[i].y) / 2 }; };

  function detach(id: string, atStart: boolean): void {
    const fl = lineOf(id);
    if (fl && floorOf(fl, atStart)) { editor.commit("Verbindung ins andere Geschoss lösen", (p) => unlinkFloor(p, { page: p.activePageId, id, atStart })); env.toast("Verbindung ins andere Geschoss gelöst."); lineProps(id); return; }
    commit("Verbindung lösen", (pg) => {
      const l = pg.elements.find((e): e is Line => e.id === id && (e.type === "pipe" || e.type === "duct"));
      if (!l) return;
      const i = atStart ? 0 : l.points.length - 1, p = l.points[i], q = l.points[atStart ? 1 : i - 1], len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      // Ende ein Stück zurücksetzen, damit man sieht, dass es lose ist (aus dem Gerät ganz heraus)
      const n = networkOf(pg).nodeOf(id, atStart), d = n?.device ? pg.elements.find((e): e is Device => e.id === n.device && e.type === "device") : undefined;
      if (atStart) l.deviceId = null; else l.endDeviceId = null;
      if (l.along?.atStart === atStart) setAlong(pg, id, atStart, null);
      const gap = Math.min(len / 2, (pg.calibration ? 200 : 20) + (d ? Math.max(d.width ?? 900, d.depth ?? 350) / 2 : 0));
      l.points[i] = { x: p.x + ((q.x - p.x) / len) * gap, y: p.y + ((q.y - p.y) / len) * gap };
    });
    env.toast("Verbindung gelöst. Zieh das Ende auf eine andere Stelle, um es neu anzuschließen.");
    lineProps(id);
  }

  /* ---------- Steigleitung ---------- */
  function riserPop(ref: EndRef): void {
    const l = lineOf(ref.id);
    if (!l) return;
    const pg = page(), from = levelOfElement(pg, l), z0 = endHeight(pg, l, ref.atStart) ?? from.height, unit = editor.project.unit, at = endPoint(l, ref.atStart);
    const targets = levelsOf(pg).filter((x) => x.id !== from.id && !x.ceiling);
    const sel = choice("pl-riser-to", [...targets.map((x): [string, string] => [x.id, `${x.name} (${formatHeight(x.height)})`]), ["*", "neue Einbauhöhe …"]], (targets.find((x) => x.height > from.height) ?? targets[0])?.id ?? "*");
    const inp = numberInput("pl-riser-h", "", `z. B. 2,8 ${unit}`);
    const own = field("pl-riser-h", `Höhe über Fußboden (${unit})`, inp);
    const info = h("p", { class: "pl-net-note", id: "pl-riser-info" }), err = h("div", { class: "field-error", role: "alert" });
    const target = (): number | null => { if (sel.value !== "*") return targets.find((x) => x.id === sel.value)!.height; const t = inp.value.trim(); if (/^0+([.,]0*)?$/.test(t)) return 0; const r = parsePlanLength(t, unit); return r.ok ? r.mm : null; };
    const upd = () => {
      own.hidden = sel.value !== "*";
      const z = target();
      if (z === null) { info.textContent = `Startet bei ${formatHeight(z0)}. Trage ein, auf welcher Höhe es weitergeht.`; return; }
      const lo = Math.min(z0, z), hi = Math.max(z0, z);
      const through = pg.elements.filter((e) => e.type === "ceiling").filter((c) => { const b = levelOfElement(pg, c).height; return b >= lo && b <= hi && inside(at, outlineOf(c)); }).length;
      info.textContent = `Von ${formatHeight(z0)} ${z >= z0 ? "hinauf" : "hinunter"} auf ${formatHeight(z)}: ${env.len(hi - lo)} senkrecht${l.type === "pipe" && l.kind === "elektro" ? "" : ", 2 Bögen 90°"}.${through ? ` Geht durch ${through === 1 ? "eine Decke: Deckendurchbruch wird eingetragen." : `${through} Decken: Durchbrüche werden eingetragen.`}` : ""}`;
    };
    sel.addEventListener("change", () => { upd(); if (sel.value === "*") inp.focus(); });
    inp.addEventListener("input", upd);
    const go = () => {
      const z = target();
      if (z === null) { err.textContent = "Bitte eine Höhe eintragen, z. B. 2,8."; return; }
      if (Math.abs(z - from.height) < 0.5) { err.textContent = "Auf dieser Höhe liegt die Leitung schon."; return; }
      let to = levelsOf(page()).find((x) => !x.ceiling && Math.abs(x.height - z) < 0.5)?.id;
      if (!to) commit("Einbauhöhe anlegen", (p) => { const active = p.activeLevel, r = addLevel(p, z); if ("level" in r) to = r.level.id; else err.textContent = r.error; p.activeLevel = active; });
      if (!to) return;
      closePop();
      if (env.isTouch()) set(false); // Platz zum Weiterzeichnen
      env.switchLevel(to);
      const vp = env.viewport(), P = vp.toScreen(at);
      if (P.x < 60 || P.x > vp.width - 60 || P.y < (env.isTouch() ? 160 : 60) || P.y > vp.height - 60) vp.panBy(vp.width / 2 - P.x, vp.height / 2 - P.y);
      env.continueFrom(ref);
      env.toast(`Steigleitung bis ${formatHeight(z)}. Tippe jetzt an, wo es dort weitergeht, dann „Setzen“.`);
    };
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    openPop("riser", at, "Steigleitung", field("pl-riser-to", "Weiter auf", sel, true), own, info, err, h("div", { class: "pl-net-act" }, button("pl-riser-ok", "Weiterzeichnen", go, "primary")));
    upd();
    place();
    if (sel.value === "*" && !env.isTouch()) inp.focus({ preventScroll: true });
  }

  /* ---------- Formteil, Kreuzung, Durchbruch ---------- */
  function partPop(p: AutoPart): void {
    const l = p.line, ro = env.readOnly(), pipe = l.type === "pipe";
    const kinds: FittingKind[] = ["bogen", "t-stueck", "abzweig", "kreuz", "reduzierung", ...(pipe ? [] : (["hosenstueck", "uebergang"] as FittingKind[])), "verbinder", "gerade"];
    const sel = choice("pl-part-kind", kinds.map((k) => [k, FITTING_KIND[k]]), p.kind === "dose" ? "verbinder" : p.kind);
    const set = () => {
      const kind = sel.value as FittingKind;
      const f = l.type === "pipe" ? makePipeFitting({ ...p.at }, kind, l.kind) : makeFitting({ ...p.at }, kind, l.medium);
      const q = nearestDir(l, p.at);
      f.rotation = Math.round((Math.atan2(q.y, q.x) * 180) / Math.PI);
      if (p.angle && (kind === "bogen" || kind === "abzweig")) f.angle = `${p.angle}°`;
      const known = p.dims.filter((d): d is string => !!d);
      if (known.length === p.dims.length && known.length) f.dimension = [...new Set(known)].join(kind === "reduzierung" ? " auf " : " / ");
      if (l.level) f.level = l.level;
      commit("Formteil von Hand festlegen", (pg) => pg.elements.push(f));
      closePop();
      editor.select(f.id);
      env.toast("Formteil von Hand gesetzt. Löschst du es, gilt wieder das automatische.");
    };
    const n = net().nodes.find((x) => x.ends.length === 2 && !x.through.length && !x.riser && !x.device && Math.hypot(x.at.x - p.at.x, x.at.y - p.at.y) < 1 && x.levelId === p.levelId);
    const acts: HTMLElement[] = [];
    if (!ro && n && p.kind !== "reduzierung") acts.push(button("pl-part-merge", "Leitungen zusammenfassen", () => { let ok = false; commit("Leitungen zusammenfassen", (pg) => { ok = mergeLines(pg, n.ends[0], n.ends[1]) || mergeLines(pg, n.ends[1], n.ends[0]); }); closePop(); env.toast(ok ? "Zu einer Leitung zusammengefasst." : "Diese Leitungen lassen sich nicht zusammenfassen.", ok ? "info" : "error"); }));
    if (!ro && pipe && p.kind === "bogen" && p.vertex !== undefined) acts.push(button("pl-part-bent", "Rohr biegen statt Bogen", () => { commit("Rohr biegen", (pg) => { const x = pg.elements.find((e) => e.id === l.id); if (x?.type === "pipe") x.bent = true; }); closePop(); env.toast("Die Bögen dieser Leitung zählen nicht mehr als Formteile."); }));
    // mehrere Innengeräte: statt Abzweig je Gerät eine eigene Leitung bis zum Außengerät
    const tee = pipe && l.kind.startsWith("kaelte") && (p.kind === "t-stueck" || p.kind === "abzweig") ? net().nodes.find((x) => !x.device && x.degree >= 3 && x.levelId === p.levelId && Math.hypot(x.at.x - p.at.x, x.at.y - p.at.y) < 1) : undefined;
    const alone = tee?.ends.map((r) => ({ r, m: meetingOf(page(), r.id, r.atStart) })).find((x) => x.m?.device);
    if (!ro && alone) acts.push(button("pl-part-own", `Eigene Leitung bis ${nameOfDevice(alone.m!.device!)}`, () => { commit("Eigene Leitung bis zum Außengerät", (pg) => { setAlong(pg, alone.r.id, alone.r.atStart, alone.m); growOutdoor(pg); }); closePop(); env.toast("Die Leitung läuft jetzt einzeln daneben weiter und zählt mit ihrer ganzen Länge."); }));
    openPop("part", p.at, partText(p, false),
      h("p", { class: "pl-net-note", text: `${nameOf(l)} · ${p.dims.length ? p.dims.map((d) => d ?? "Maß offen").join(" / ") : "ohne Maß"}. Automatisch aus den Verbindungen erkannt und in der Stückliste gezählt.` }),
      acts.length ? h("div", { class: "pl-net-act left" }, ...acts) : null,
      ro || p.riser ? null : field("pl-part-kind", "Anderes Formteil", sel, true),
      ro || p.riser ? null : h("div", { class: "pl-net-act" }, button("pl-part-set", "Von Hand setzen", set, "primary")));
  }
  const nearestDir = (l: Line, at: Point): Point => {
    let best = { d: Infinity, x: 1, y: 0 };
    for (let i = 1; i < l.points.length; i++) {
      const a = l.points[i - 1], b = l.points[i], l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1, t = Math.max(0, Math.min(1, ((at.x - a.x) * (b.x - a.x) + (at.y - a.y) * (b.y - a.y)) / l2));
      const d = Math.hypot(a.x + (b.x - a.x) * t - at.x, a.y + (b.y - a.y) * t - at.y);
      if (d < best.d) best = { d, x: b.x - a.x, y: b.y - a.y };
    }
    return best;
  };

  function crossPop(x: Crossing): void {
    const over = (top: Line, low: Line) => button(top === x.a ? "pl-cross-a" : "pl-cross-b", `${nameOf(top)} oben`, () => {
      commit("Kreuzung festlegen", (pg) => {
        const of = (l: Line) => pg.elements.filter((e): e is Line => (e.type === "pipe" || e.type === "duct") && (e.id === l.id || (!!l.bundle && e.bundle === l.bundle)));
        const T = of(top), L = of(low);
        for (const t of T) t.over = [...new Set([...(t.over ?? []), ...L.map((e) => e.id)])];
        for (const b of L) { b.over = (b.over ?? []).filter((i) => !T.some((t) => t.id === i)); if (!b.over.length) delete b.over; }
      });
      closePop();
    }, x.upper === top.id ? "primary" : "");
    const byHeight = x.source === "hoehe", clash = x.gap !== null && x.gap < 0;
    openPop("cross", x.at, `Kreuzung ${nameOf(x.a)} / ${nameOf(x.b)}`,
      h("p", { class: "pl-net-note" + (clash ? " pl-net-bad" : ""), text: `${crossingText(x, nameOf)[0].toUpperCase()}${crossingText(x, nameOf).slice(1)}.${byHeight ? " Berechnet aus den eingetragenen Höhen." : " Mit eingetragenen Höhen berechnet das Programm den Abstand."}` }),
      env.readOnly() || byHeight ? null : h("div", { class: "pl-net-act left" }, over(x.a, x.b), over(x.b, x.a)),
      env.readOnly() || !x.joinable ? null : h("div", { class: "pl-net-act left" }, button("pl-cross-join", "Verbinden (Kreuzstück)", () => { commit("Kreuzung verbinden", (pg) => splitLine(pg, x.a.id, x.at, newId(x.a.type === "pipe" ? "r" : "k"))); closePop(); env.toast("Verbunden. An der Stelle sitzt jetzt ein Kreuzstück."); })));
  }

  function passPop(no: number): void {
    const p = numberedPasses(page()).find((x) => x.no === no);
    if (!p) return;
    const sizes = passSizes(page(), p), named = (id: string) => { const l = lineOf(id); return l ? nameOf(l) : "Leitung"; };
    const inp = numberInput("pl-pass-gap", page().passGap === undefined || page().passGap === null ? "" : formatPlanNumber(page().passGap!, "mm"), "z. B. 20");
    const err = h("div", { class: "field-error", role: "alert" });
    const go = () => {
      const t = inp.value.trim(), r = t && !/^0+$/.test(t) ? parsePlanLength(t, "mm") : null;
      if (r && !r.ok) { err.textContent = r.error; return; }
      commit("Zuschlag für Durchbrüche", (pg) => { if (!t) delete pg.passGap; else pg.passGap = r ? r.mm : 0; });
      passPop(no);
    };
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    const facts = [sizes.length > 1 ? `${sizes.length} Leitungen nebeneinander` : `Leitung: ${named(p.lineId)}`, `Höhe: ${p.floorZ !== undefined ? `${env.len(p.z - p.floorZ)} über Fußboden` : formatHeight(p.z)}`, p.edgeDist !== undefined ? `Abstand zur Wandecke: ${env.len(p.edgeDist)}` : "", ...sizes.map((s) => `Durchbruch${sizes.length > 1 ? ` ${named(s.lineId)}` : ""}: ${s.text}${s.text.includes("mm") ? " (Leitung + Zuschlag)" : ""}`)].filter(Boolean);
    openPop("pass", p, `${p.kind === "wand" ? "Wanddurchbruch" : "Deckendurchbruch"} ${no}`,
      h("ul", { class: "pl-net-facts" }, ...facts.map((f) => h("li", { text: f }))),
      env.readOnly() ? null : field("pl-pass-gap", "Zuschlag je Seite für Dämmung und Luft (mm)", inp, true), err,
      env.readOnly() ? null : h("div", { class: "pl-net-act" }, button("pl-pass-ok", "Übernehmen", go, "primary")),
      h("p", { class: "pl-net-note", text: "Der Zuschlag gilt für alle Durchbrüche auf diesem Blatt. Statik und Brandschutz prüft das Programm nicht." }));
  }

  /* ---------------- Übersicht ---------------- */
  function goTo(at: Point, levelId: string): void {
    if (activeLevel(page()).id !== levelId) env.switchLevel(levelId);
    spot = { at, levelId };
    const vp = env.viewport(), P = vp.toScreen(at);
    // nur verschieben, wenn die Stelle nicht gut zu sehen ist (links liegt die Übersicht, am Handy unten)
    const left = env.isTouch() ? 30 : Math.min(box.offsetWidth + 40, vp.width / 2), low = env.isTouch() ? vp.height * 0.45 : vp.height - 60;
    if (P.x < left || P.x > vp.width - 60 || P.y < 60 || P.y > low) { const m = env.isTouch() ? { x: vp.width / 2, y: vp.height * 0.25 } : { x: (left + vp.width) / 2, y: vp.height / 2 }; vp.panBy(m.x - P.x, m.y - P.y); }
    env.render();
  }
  const row = (id: string, color: string, title: string, sub: string, fn: () => void, state = "") => {
    const b = h("button", { type: "button", class: `pl-net-row ${state}`, "data-key": id }, h("i", { style: `background:${color}` }), h("span", {}, h("b", { text: title }), h("small", { text: sub })));
    b.addEventListener("click", fn);
    return b;
  };
  function sysRow(s: NetSystem): HTMLElement {
    const dev = s.devices.map((d) => d.label || DEVICE_KIND[d.kind].label), f = net().flows.get(s.lines[0].id);
    const sub = [s.name.startsWith(s.label) ? "" : s.label, page().calibration ? env.len(s.length) : "ohne Maßstab", dev.length ? dev.join(", ") : "kein Gerät", s.open.length ? `${s.open.length} ${s.open.length === 1 ? "offenes Ende" : "offene Enden"}` : "", s.conflict ? "Fließrichtung widersprüchlich" : f && f.flow !== "none" && f.auto ? `fließt ${f.why}` : ""].filter(Boolean).join(" · ");
    return row(s.key, s.color, s.name, sub, () => {
      focus = focus === s.key ? null : s.key;
      if (focus && !s.lines.some((l) => onLevel(page(), l, activeLevel(page()).id))) env.switchLevel(levelOfElement(page(), s.lines[0]).id);
      refresh(); env.render();
    }, `${focus === s.key ? "active" : ""} ${s.conflict ? "bad" : s.open.length ? "warn" : ""}`);
  }
  let boxKey = "";
  function refresh(): void {
    if (!on) return;
    const n = net(), pg = page(), passes = numberedPasses(pg), multi = hasLevels(pg);
    const lvl = (id: string) => (multi ? ` · ${levelsOf(pg).find((x) => x.id === id)?.name ?? ""}` : "");
    const parts = n.parts.filter((p) => p.kind !== "bogen"), bends = n.parts.filter((p) => p.kind === "bogen"), open = n.nodes.filter((x) => x.open);
    const tabs: [Tab, string, number, boolean][] = [["systeme", "Systeme", n.systems.length, false], ["abzweige", "Abzweige und Formteile", parts.length, false], ["kreuzungen", "Kreuzungen", n.crossings.length, n.crossings.some((x) => !x.upper || (x.gap !== null && x.gap < 0))], ["bogen", "Richtungswechsel", bends.reduce((s, b) => s + b.count, 0), false], ["hoehen", "Höhenwechsel", n.changes.length, n.changes.some((x) => x.kind === "sprung")], ["durch", "Durchbrüche", passes.length, false], ["offen", "Offene Enden", open.length, open.length > 0]];
    const key = JSON.stringify([tab, focus, spot, tabs, pg.id, editor.project.unit, pg.passGap, n.systems.map((s) => [s.name, s.length, s.open.length, s.conflict, s.devices.map((d) => d.label)]), n.crossings.map((x) => [x.key, x.upper, x.gap]), parts.map(partKey), n.changes.map((x) => [x.key, x.from, x.to]), passes.map((p) => [p.x, p.y, p.z])]);
    if (key === boxKey && box.childElementCount) return;
    boxKey = key;
    const keep = box.querySelector(".pl-net-list")?.scrollTop ?? 0;
    const chips = tabs.map(([t, label, c, warn]) => { const b = h("button", { type: "button", class: "pl-net-chip" + (warn ? " warn" : ""), id: `pl-net-tab-${t}`, "aria-pressed": String(tab === t) }, h("b", { text: String(c) }), ` ${c === 1 ? ONE[t] : label}`); b.addEventListener("click", () => { tab = t; spot = null; refresh(); env.render(); }); return b; });
    let list: HTMLElement[] = [], none = "";
    if (tab === "systeme") { list = n.systems.map(sysRow); none = "Noch keine Leitungen gezeichnet."; }
    else if (tab === "abzweige") { list = parts.map((p) => row(p.key, p.line.color, partText(p), `${nameOf(p.line)}${lvl(p.levelId)}`, () => { goTo(p.at, p.levelId); partPop(p); })); none = "Noch keine Abzweige. Beginne eine Leitung auf einer anderen derselben Art."; }
    else if (tab === "bogen") { list = bends.map((p) => row(p.key, p.line.color, `${p.count > 1 ? `${p.count} × ` : ""}${partText(p)}`, `${nameOf(p.line)}${p.riser ? " · an der Steigleitung" : ""}${lvl(p.levelId)}`, () => { goTo(p.at, p.levelId); partPop(p); })); none = "Keine Richtungswechsel."; }
    else if (tab === "kreuzungen") { list = n.crossings.map((x) => row(x.key, x.a.color, `${nameOf(x.a)} × ${nameOf(x.b)}`, crossingText(x, nameOf) + lvl(x.levelId), () => { goTo(x.at, x.levelId); crossPop(x); }, x.gap !== null && x.gap < 0 ? "bad" : x.upper ? "" : "warn")); none = "Keine Kreuzungen."; }
    else if (tab === "hoehen") { list = n.changes.map((x) => row(x.key, x.line.color, `${fmtH(x.from)} → ${fmtH(x.to)}`, `${x.kind === "steigleitung" ? "Steigleitung" : x.kind === "gefaelle" ? (x.to > x.from ? "steigt an" : "fällt ab") : "Höhen passen an der Verbindung nicht zusammen"} · ${nameOf(x.line)} · ${env.len(Math.abs(x.to - x.from))}${lvl(x.levelId)}`, () => { goTo(x.at, x.levelId); }, x.kind === "sprung" ? "warn" : "")); none = "Keine Höhenwechsel eingetragen."; }
    else if (tab === "durch") { list = passes.map((p) => { const l = lineOf(p.lineId); return row(String(p.no), l?.color ?? "#b71c1c", `${p.kind === "wand" ? "Wanddurchbruch" : "Deckendurchbruch"} ${p.no}`, `${passSizes(pg, p).map((q) => { const o = lineOf(q.lineId); return `${o ? nameOf(o) : ""} ${q.text}`; }).join(", ")}${lvl(passLevel(pg, p))}`, () => { goTo(p, passLevel(pg, p)); passPop(p.no); }); }); none = "Keine Durchbrüche. Dafür müssen Wände mit Höhe oder Decken gezeichnet sein."; }
    else { list = open.map((o) => { const l = lineOf(o.ends[0].id)!; return row(String(o.id), l.color, nameOf(l), `Ende ${o.ends[0].atStart ? "A" : "B"} ist nicht angeschlossen${lvl(o.levelId)}`, () => { goTo(o.at, o.levelId); editor.select(l.id); lineProps(l.id, o.at); }, "warn"); }); none = "Alles angeschlossen."; }
    const x = button("pl-net-close", "×", () => set(false), "pl-net-x", "Leitungsnetz schließen (Esc)");
    x.setAttribute("aria-label", "Leitungsnetz schließen");
    const ul = h("div", { class: "pl-net-list" }, ...(list.length ? list : [h("p", { class: "pl-net-note", text: none })]));
    box.replaceChildren(h("div", { class: "pl-net-head", "data-drag-handle": "" }, h("strong", { text: "Leitungsnetz" }), x), h("div", { class: "pl-net-chips" }, ...chips), ul);
    ul.scrollTop = keep;
  }
  const partKey = (p: AutoPart) => [p.key, p.dims, p.angle];

  function set(v: boolean): void {
    if (v === on) return;
    on = v;
    env.button.setAttribute("aria-pressed", String(v));
    box.hidden = !v;
    boxKey = "";
    if (!v) { focus = null; spot = null; closePop(); }
    env.help(v ? "net" : null);
    refresh();
    env.render();
  }
  env.button.addEventListener("click", () => set(!on));

  return {
    get on() { return on; },
    set,
    closePop,
    lineProps,
    riserPop,
    popOpen: () => !pop.hidden,
    /** Esc: erst das kleine Fenster, dann die Übersicht */
    escape(): boolean { if (!pop.hidden) { closePop(); return true; } if (on) { set(false); return true; } return false; },
    /** unter den Leitungen: gewähltes System leuchtet */
    under(g: SVGGElement, c: DrawCtx): void {
      if (!on || !focus) return;
      const s = c.net!.systems.find((x) => x.key === focus);
      if (!s) { focus = null; return; }
      for (const l of s.lines) if (env.visible(l)) g.append(svgEl("polyline", { points: lineScreen(c.vp, l).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" "), fill: "none", stroke: "#ffb300", "stroke-opacity": 0.55, "stroke-width": lineWidthPx(l, c) + 14, "stroke-linecap": "round", "stroke-linejoin": "round", class: "pl-net-focus", "pointer-events": "none" }));
    },
    /** über allem: offene Kreuzungen, gewählte Stelle, A/B der geöffneten Leitung */
    over(g: SVGGElement, c: DrawCtx, levelId: string): void {
      if (on) for (const x of c.net!.crossings) {
        const clash = x.gap !== null && x.gap < 0;
        if (x.levelId !== levelId || (x.upper && !clash) || !env.visible(x.a) || !env.visible(x.b)) continue;
        const P = c.vp.toScreen(x.at), grp = svgEl("g", { class: "pl-cross-open", "data-cross": x.key, "pointer-events": "none" });
        grp.append(svgEl("circle", { cx: P.x, cy: P.y, r: 10, fill: clash ? "#c62828" : "#f57c00", stroke: "#fff", "stroke-width": 2 }));
        const t = svgEl("text", { x: P.x, y: P.y + 5, "text-anchor": "middle", style: "font:700 14px system-ui,sans-serif;fill:#fff" });
        t.textContent = clash ? "!" : "?";
        grp.append(t);
        g.append(grp);
      }
      if (spot && spot.levelId === levelId) { const P = c.vp.toScreen(spot.at); g.append(svgEl("circle", { cx: P.x, cy: P.y, r: 19, fill: "none", stroke: "#ffb300", "stroke-width": 4, "pointer-events": "none" })); }
      if (popKind === "line") {
        const l = lineOf(editor.selection ?? "");
        if (l) { const S = lineScreen(c.vp, l); [S[0], S[S.length - 1]].forEach((P, i) => { const q = i ? S[S.length - 2] : S[1], d = Math.hypot(P.x - q.x, P.y - q.y) || 1, C = { x: P.x + ((P.x - q.x) / d) * 22, y: P.y + ((P.y - q.y) / d) * 22 }; g.append(svgEl("circle", { cx: C.x, cy: C.y, r: 10, fill: "#1b1e24", stroke: "#ffb300", "stroke-width": 2 })); const t = svgEl("text", { x: C.x, y: C.y + 4.5, "text-anchor": "middle", style: "font:700 12px system-ui,sans-serif;fill:#fff" }); t.textContent = i ? "B" : "A"; g.append(t); }); }
      }
    },
    /** nach jedem Neuzeichnen */
    update(): void {
      if (popKind === "line" && !lineOf(editor.selection ?? "")) closePop();
      refresh();
    },
    /** Antippen im Plan bei offener Übersicht: Kreuzung, Durchbruch oder Formteil öffnen */
    tap(w: Point, radiusPx: number): boolean {
      if (!on) return false;
      const vp = env.viewport(), lv = activeLevel(page()).id, n = net(), near = (p: Point) => Math.hypot(p.x - w.x, p.y - w.y) * vp.scale;
      const best = <T extends { at: Point }>(xs: T[]): T | null => xs.map((x) => ({ x, d: near(x.at) })).filter((q) => q.d <= radiusPx).sort((a, b) => a.d - b.d)[0]?.x ?? null;
      const x = best(n.crossings.filter((q) => q.levelId === lv));
      if (x) { crossPop(x); return true; }
      const ps = best(numberedPasses(page()).filter((p) => passLevel(page(), p) === lv).map((p) => ({ at: { x: p.x, y: p.y }, no: p.no })));
      if (ps) { passPop(ps.no); return true; }
      const p = best(n.parts.filter((q) => q.levelId === lv && env.visible(q.line)));
      if (p) { partPop(p); return true; }
      return false;
    },
  };
}
function inside(p: Point, P: Point[]): boolean {
  let r = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i].y > p.y !== P[j].y > p.y && p.x < ((P[j].x - P[i].x) * (p.y - P[i].y)) / (P[j].y - P[i].y) + P[i].x) r = !r;
  return r;
}
