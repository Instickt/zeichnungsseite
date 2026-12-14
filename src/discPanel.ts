/**
 * Eingaben der Scheibe (flaches Rundteil) in der Eigenschaften-Leiste.
 * Jede Änderung läuft über den Editor (Rückgängig möglich). Leere Felder = Angabe fehlt;
 * die App schlägt keine Werte vor.
 */
import type { Editor } from "./editor";
import { makeDiscBore, makeDiscStep, makeHoleCircle, type Disc, type DiscEdge, type Project } from "./model";
import { formatLength, fromMm, parseLength, type Unit } from "./units";

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "text") el.textContent = v;
    else el.setAttribute(k, v);
  }
  el.append(...children);
  return el;
}

type Kind = "len" | "angle" | "count" | "len0";
interface Bound { id: string; get: (p: Project) => number | string | null; kind: Kind | "text"; required: boolean }

export class DiscPanel {
  private key = "";
  private bound: Bound[] = [];
  private err = h("div", { class: "field-error", role: "alert", id: "dc-err" });

  constructor(private editor: Editor, private getUnit: () => Unit) {}

  private get d(): Disc { return this.editor.project.disc; }

  private structureKey(): string {
    const d = this.d;
    return JSON.stringify([this.getUnit(), !!d.bore, !!d.bore?.thread, !!d.bore?.keyway, d.bore?.edgeTop.type, d.bore?.edgeBottom.type, d.edgeTop.type, d.edgeBottom.type,
      d.flats?.count ?? 0, d.holeCircles.map((x) => [x.id, x.depthType, x.sink?.type ?? "", !!x.thread]), d.steps.map((x) => [x.id, x.side])]);
  }

  render(host: HTMLElement): void {
    const k = this.structureKey();
    if (k !== this.key) {
      this.key = k;
      this.bound = [];
      host.replaceChildren(...this.build());
    }
    this.sync();
  }

  reset(): void { this.key = ""; }

  /** Werte in die Felder übernehmen (z. B. nach Rückgängig), ohne das gerade bearbeitete Feld zu stören. */
  private sync(): void {
    const unit = this.getUnit();
    const p = this.editor.project;
    for (const b of this.bound) {
      const el = document.getElementById(b.id) as HTMLInputElement | null;
      if (!el) continue;
      const v = b.get(p);
      if (document.activeElement !== el) el.value = v === null ? "" : typeof v === "string" ? v : this.show(v, b.kind as Kind, unit);
      el.classList.toggle("sh-missing", b.required && (v === null || (typeof v === "string" && !v.trim())));
    }
  }

  private show(v: number, kind: Kind, unit: Unit): string {
    const n = kind === "len" || kind === "len0" ? fromMm(v, unit) : v;
    return (Math.round(n * 10000) / 10000).toString().replace(".", ",");
  }

  /** Zahlenfeld. kind: Länge (in der gewählten Einheit), Winkel (Grad), Anzahl (ganze Zahl). */
  private num(id: string, label: string, kind: Kind, get: (p: Project) => number | null, set: (p: Project, v: number | null) => void, required: boolean, placeholder = required ? "fehlt" : "keine"): HTMLElement {
    const unit = this.getUnit();
    const inp = h("input", { id, inputmode: "decimal", autocomplete: "off", placeholder });
    this.bound.push({ id, get, kind, required });
    inp.addEventListener("change", () => {
      const t = inp.value.trim();
      if (t === "") {
        this.err.textContent = "";
        if (get(this.editor.project) !== null) this.editor.commit(`${label} entfernen`, (p) => set(p, null));
        return;
      }
      let v: number;
      if (kind === "len" || kind === "len0") {
        const r = parseLength(t, unit);
        if (!r.ok) return void (this.err.textContent = `${label}: ${r.error}`);
        v = r.mm;
        if (kind === "len" ? !(v > 0) : !(v >= 0)) return void (this.err.textContent = `${label}: Der Wert muss größer als 0 sein.`);
      } else {
        v = Number(t.replace(",", "."));
        if (!Number.isFinite(v)) return void (this.err.textContent = `${label}: Bitte eine Zahl eingeben.`);
        if (kind === "count" && !(Number.isInteger(v) && v >= 1 && v <= 360)) return void (this.err.textContent = `${label}: Bitte eine ganze Zahl von 1 bis 360 eingeben.`);
        if (kind === "angle" && !(v > -360 && v < 360)) return void (this.err.textContent = `${label}: Bitte einen Winkel zwischen −360° und 360° eingeben.`);
      }
      this.err.textContent = "";
      const cur = get(this.editor.project);
      if (cur !== null && Math.abs(cur - v) < 1e-9) return;
      this.editor.commit(`${label} = ${kind === "len" || kind === "len0" ? formatLength(v, unit) : kind === "angle" ? `${v}°` : v}`, (p) => set(p, v));
    });
    inp.addEventListener("keydown", (e) => e.key === "Enter" && inp.dispatchEvent(new Event("change")));
    const u = kind === "angle" ? "°" : kind === "count" ? "Stück" : unit;
    return h("label", { for: id }, label, h("span", { class: "dc-inp" }, inp, h("span", { class: "unit", text: u })));
  }

  private text(id: string, label: string, get: (p: Project) => string, set: (p: Project, v: string) => void, required: boolean, placeholder: string): HTMLElement {
    const inp = h("input", { id, autocomplete: "off", placeholder });
    this.bound.push({ id, get, kind: "text", required });
    inp.addEventListener("change", () => {
      const v = inp.value.trim().slice(0, 40);
      if (v === get(this.editor.project)) return;
      this.editor.commit(`${label} ändern`, (p) => set(p, v));
    });
    return h("label", { for: id }, label, inp);
  }

  private edge(id: string, label: string, get: (p: Project) => DiscEdge): HTMLElement {
    const sel = h("select", { id: `${id}-type`, "aria-label": `${label}: Art`, class: "sh-edge-type" },
      h("option", { value: "chamfer", text: "Fase 45°" }), h("option", { value: "radius", text: "Radius" }));
    sel.value = get(this.editor.project).type;
    sel.addEventListener("change", () => this.editor.commit(`${label}: ${sel.value === "radius" ? "Radius" : "Fase"}`, (p) => (get(p).type = sel.value === "radius" ? "radius" : "chamfer")));
    const f = this.num(id, label, "len", (p) => get(p).size, (p, v) => (get(p).size = v), false);
    f.insertBefore(sel, f.lastChild);
    return f;
  }

  private check(id: string, label: string, on: boolean, toggle: (p: Project, on: boolean) => void): HTMLElement {
    const c = h("input", { type: "checkbox", id });
    c.checked = on;
    c.addEventListener("change", () => this.editor.commit(c.checked ? `${label} hinzufügen` : `${label} entfernen`, (p) => toggle(p, c.checked)));
    return h("label", { class: "toggle", for: id }, c, " " + label);
  }

  private build(): HTMLElement[] {
    const d = this.d;
    const unit = this.getUnit();
    const out: HTMLElement[] = [];

    // ---------- Grundform ----------
    const base = h("section", { class: "panel-section", id: "disc-section" }, h("h2", { text: "Scheibe: Grundform" }),
      h("p", { class: "help", text: `Flaches Rundteil, Draufsicht auf die Oberseite. Werte in ${unit}; leere Kanten = scharfkantig.` }),
      h("div", { class: "sh-grid" },
        this.num("dc-D", "Außendurchmesser", "len", (p) => p.disc.outerDiameter, (p, v) => (p.disc.outerDiameter = v), true),
        this.num("dc-t", "Dicke", "len", (p) => p.meta.thickness, (p, v) => (p.meta.thickness = v), true),
        this.text("dc-Dtol", "Toleranz/Passung Ø außen", (p) => p.disc.outerTol, (p, v) => (p.disc.outerTol = v), false, "optional, z. B. h11"),
        h("span"),
        this.edge("dc-et", "Außenkante oben", (p) => p.disc.edgeTop),
        this.edge("dc-eb", "Außenkante unten", (p) => p.disc.edgeBottom)),
      this.check("dc-fl-on", "Abflachung am Rand", !!d.flats, (p, on) => (p.disc.flats = on ? { count: 2, size: null } : null)));
    if (d.flats) {
      const sel = h("select", { id: "dc-fl-count", "aria-label": "Anzahl Abflachungen" }, h("option", { value: "2", text: "2 Flächen gegenüber (Schlüsselweite)" }), h("option", { value: "1", text: "1 Fläche (Abstand Mitte–Fläche)" }));
      sel.value = String(d.flats.count);
      sel.addEventListener("change", () => this.editor.commit("Abflachung ändern", (p) => { if (p.disc.flats) p.disc.flats.count = sel.value === "1" ? 1 : 2; }));
      base.append(h("div", { class: "sh-grid" }, h("label", { for: "dc-fl-count" }, "Art", sel),
        this.num("dc-fl", d.flats.count === 2 ? "Schlüsselweite SW" : "Abstand Mitte–Fläche", "len", (p) => p.disc.flats?.size ?? null, (p, v) => { if (p.disc.flats) p.disc.flats.size = v; }, true)),
        h("p", { class: "help", text: "Die Abflachung liegt rechts (bei 2 Flächen rechts und links), senkrecht zum Schnitt A–A." }));
    }
    out.push(base);

    // ---------- Mittelbohrung ----------
    const bore = h("section", { class: "panel-section", id: "disc-bore" }, h("h2", { text: "Mittelbohrung" }),
      this.check("dc-b-on", "Bohrung in der Mitte", !!d.bore, (p, on) => (p.disc.bore = on ? makeDiscBore() : null)));
    if (d.bore) {
      bore.append(h("div", { class: "sh-grid" },
        this.num("dc-bd", d.bore.thread ? "Kernloch-Ø" : "Durchmesser", "len", (p) => p.disc.bore?.diameter ?? null, (p, v) => { if (p.disc.bore) p.disc.bore.diameter = v; }, true),
        this.text("dc-btol", "Toleranz/Passung", (p) => p.disc.bore?.tol ?? "", (p, v) => { if (p.disc.bore) p.disc.bore.tol = v; }, false, "optional, z. B. H7"),
        this.edge("dc-bet", "Bohrungskante oben", (p) => p.disc.bore!.edgeTop),
        this.edge("dc-beb", "Bohrungskante unten", (p) => p.disc.bore!.edgeBottom)),
        this.check("dc-bt-on", "Innengewinde (durchgehend)", !!d.bore.thread, (p, on) => { if (p.disc.bore) p.disc.bore.thread = on ? { designation: "" } : null; }));
      if (d.bore.thread) bore.append(h("div", { class: "sh-grid" }, this.text("dc-btd", "Gewindebezeichnung", (p) => p.disc.bore?.thread?.designation ?? "", (p, v) => { if (p.disc.bore?.thread) p.disc.bore.thread.designation = v; }, true, "z. B. M20")),
        h("p", { class: "help", text: "Kernloch-Ø bitte aus der Gewindenorm bzw. Tabelle übernehmen – die App ergänzt ihn nicht." }));
      bore.append(this.check("dc-kw-on", "Passfedernut (oben)", !!d.bore.keyway, (p, on) => { if (p.disc.bore) p.disc.bore.keyway = on ? { width: null, hubDim: null } : null; }));
      if (d.bore.keyway) bore.append(h("div", { class: "sh-grid" },
        this.num("dc-kw", "Nutbreite b", "len", (p) => p.disc.bore?.keyway?.width ?? null, (p, v) => { if (p.disc.bore?.keyway) p.disc.bore.keyway.width = v; }, true),
        this.num("dc-kh", "Maß d + t2", "len", (p) => p.disc.bore?.keyway?.hubDim ?? null, (p, v) => { if (p.disc.bore?.keyway) p.disc.bore.keyway.hubDim = v; }, true)),
        h("p", { class: "help", text: "d + t2 = von der gegenüberliegenden Bohrungswand bis zum Nutgrund, wie in der Passfedernorm bzw. deinem Datenblatt angegeben." }));
    }
    out.push(bore);

    // ---------- Lochkreise ----------
    const holes = h("section", { class: "panel-section", id: "disc-holes" }, h("h2", { text: "Lochkreise" }),
      h("p", { class: "help", text: "Bohrungen gleichmäßig auf einem Kreis. Winkel: 0° = rechts auf der Mittellinie, gegen den Uhrzeigersinn." }));
    d.holeCircles.forEach((hc, i) => {
      const get = (p: Project) => p.disc.holeCircles[i];
      const L = `Lochkreis ${i + 1}`;
      const del = h("button", { type: "button", id: `dc-h${i}-del`, "aria-label": `${L} entfernen`, title: `${L} entfernen`, text: "✕" });
      del.addEventListener("click", () => this.editor.commit(`${L} entfernen`, (p) => p.disc.holeCircles.splice(i, 1)));
      const kind = h("select", { id: `dc-h${i}-kind`, "aria-label": `${L}: Art` }, h("option", { value: "through", text: "durchgehend" }), h("option", { value: "blind", text: "Sackloch" }));
      kind.value = hc.depthType;
      kind.addEventListener("change", () => this.editor.commit(`${L}: ${kind.value === "blind" ? "Sackloch" : "durchgehend"}`, (p) => { get(p).depthType = kind.value === "blind" ? "blind" : "through"; if (kind.value !== "blind") get(p).depth = null; }));
      const sink = h("select", { id: `dc-h${i}-sink`, "aria-label": `${L}: Senkung` }, h("option", { value: "", text: "keine Senkung" }), h("option", { value: "flat", text: "Flachsenkung" }), h("option", { value: "cone", text: "Kegelsenkung" }));
      sink.value = hc.sink?.type ?? "";
      sink.addEventListener("change", () => this.editor.commit(`${L}: Senkung`, (p) => {
        get(p).sink = sink.value === "flat" ? { type: "flat", diameter: null, depth: null } : sink.value === "cone" ? { type: "cone", diameter: null, angle: null } : null;
      }));
      const box = h("div", { class: "sh-seg", id: `dc-h${i}` },
        h("div", { class: "sh-seg-head" }, h("span", { text: L }), h("span", { class: "sh-seg-actions" }, del)),
        h("div", { class: "sh-grid" },
          this.num(`dc-h${i}-pcd`, "Lochkreis-Ø", "len", (p) => get(p)?.pcd ?? null, (p, v) => (get(p).pcd = v), true),
          this.num(`dc-h${i}-n`, "Anzahl", "count", (p) => get(p)?.count ?? null, (p, v) => (get(p).count = v), true),
          this.num(`dc-h${i}-d`, hc.thread ? "Kernloch-Ø" : "Bohrungs-Ø", "len", (p) => get(p)?.diameter ?? null, (p, v) => (get(p).diameter = v), true),
          this.num(`dc-h${i}-a`, "Winkel 1. Bohrung", "angle", (p) => get(p)?.startAngle ?? null, (p, v) => (get(p).startAngle = v), true),
          h("label", { for: `dc-h${i}-kind` }, "Bohrung", kind),
          hc.depthType === "blind" ? this.num(`dc-h${i}-depth`, "Bohrtiefe", "len", (p) => get(p)?.depth ?? null, (p, v) => (get(p).depth = v), true) : h("span"),
          h("label", { for: `dc-h${i}-sink` }, "Senkung", sink),
          hc.sink?.type === "flat" ? this.num(`dc-h${i}-sdepth`, "Senktiefe", "len", (p) => { const s = get(p)?.sink; return s?.type === "flat" ? s.depth : null; }, (p, v) => { const s = get(p).sink; if (s?.type === "flat") s.depth = v; }, true)
            : hc.sink?.type === "cone" ? this.num(`dc-h${i}-sangle`, "Senkwinkel (gesamt)", "angle", (p) => { const s = get(p)?.sink; return s?.type === "cone" ? s.angle : null; }, (p, v) => { const s = get(p).sink; if (s?.type === "cone") s.angle = v; }, true)
              : h("span"),
          ...(hc.sink ? [this.num(`dc-h${i}-sd`, "Senk-Ø", "len", (p) => get(p)?.sink?.diameter ?? null, (p, v) => { const s = get(p).sink; if (s) s.diameter = v; }, true)] : [])),
        this.check(`dc-h${i}-t-on`, "Gewinde", !!hc.thread, (p, on) => (get(p).thread = on ? { designation: "", depth: null } : null)));
      if (hc.thread) box.append(h("div", { class: "sh-grid" },
        this.text(`dc-h${i}-td`, "Gewindebezeichnung", (p) => get(p)?.thread?.designation ?? "", (p, v) => { const t = get(p).thread; if (t) t.designation = v; }, true, "z. B. M8"),
        hc.depthType === "blind" ? this.num(`dc-h${i}-tdepth`, "Gewindetiefe", "len", (p) => get(p)?.thread?.depth ?? null, (p, v) => { const t = get(p).thread; if (t) t.depth = v; }, true) : h("span")));
      holes.append(box);
    });
    const addH = h("button", { type: "button", id: "dc-h-add", class: "primary", text: "+ Lochkreis" });
    addH.addEventListener("click", () => this.editor.commit("Lochkreis hinzufügen", (p) => p.disc.holeCircles.push(makeHoleCircle())));
    holes.append(h("div", { class: "edge-actions" }, addH));
    out.push(holes);

    // ---------- Absätze ----------
    const steps = h("section", { class: "panel-section", id: "disc-steps" }, h("h2", { text: "Absätze (Bund, Einsenkung)" }),
      h("p", { class: "help", text: "Ringfläche zwischen Ø innen und Ø außen, auf Ober- oder Unterseite um die Tiefe abgesetzt. Ø innen 0 = ab Mitte; Ø außen = Außendurchmesser ergibt einen Bund." }));
    d.steps.forEach((st, i) => {
      const get = (p: Project) => p.disc.steps[i];
      const L = `Absatz ${i + 1}`;
      const del = h("button", { type: "button", id: `dc-s${i}-del`, "aria-label": `${L} entfernen`, title: `${L} entfernen`, text: "✕" });
      del.addEventListener("click", () => this.editor.commit(`${L} entfernen`, (p) => p.disc.steps.splice(i, 1)));
      const side = h("select", { id: `dc-s${i}-side`, "aria-label": `${L}: Seite` }, h("option", { value: "top", text: "Oberseite" }), h("option", { value: "bottom", text: "Unterseite" }));
      side.value = st.side;
      side.addEventListener("change", () => this.editor.commit(`${L}: Seite`, (p) => (get(p).side = side.value === "bottom" ? "bottom" : "top")));
      steps.append(h("div", { class: "sh-seg", id: `dc-s${i}` },
        h("div", { class: "sh-seg-head" }, h("span", { text: L }), h("span", { class: "sh-seg-actions" }, del)),
        h("div", { class: "sh-grid" },
          h("label", { for: `dc-s${i}-side` }, "Seite", side),
          this.num(`dc-s${i}-t`, "Tiefe", "len", (p) => get(p)?.depth ?? null, (p, v) => (get(p).depth = v), true),
          this.num(`dc-s${i}-i`, "Ø innen", "len0", (p) => get(p)?.inner ?? null, (p, v) => (get(p).inner = v), true),
          this.num(`dc-s${i}-o`, "Ø außen", "len", (p) => get(p)?.outer ?? null, (p, v) => (get(p).outer = v), true))));
    });
    const addS = h("button", { type: "button", id: "dc-s-add", text: "+ Absatz" });
    addS.addEventListener("click", () => this.editor.commit("Absatz hinzufügen", (p) => p.disc.steps.push(makeDiscStep())));
    steps.append(h("div", { class: "edge-actions" }, addS));
    out.push(steps, this.err);
    return out;
  }
}
