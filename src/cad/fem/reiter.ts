/**
 * Reiter „FEM-Analyse“ im 3D-CAD: Baum links, kleine Fenster an der Arbeitsstelle, Rechnen im Hintergrund, Ergebnis am Teil.
 * Alle Angaben stehen im Projekt (Model3D.fem) und gehen über denselben Weg wie jeder andere Schritt (Rückgängig, gemeinsames Arbeiten).
 * Rechts in der Leiste steht nur Hilfe.
 */
import { checkFresh } from "../../fresh";
import type { Model3D } from "../model3d";
import { bodyName, evalExpr, makeEdgeRef, makeFaceRef, resolveEdgeRef } from "../model3d";
import { newId } from "../../model";
import type { Viewer3D } from "../viewer";
import { FemAnzeige, SICHER_STUFEN, farben, type Skala, type Zeichen } from "./anzeige";
import { felder, minmax, spitze, zahl, type Feld } from "./auswertung";
import { LAGER, LASTEN, NETZSTUFEN, Werte, baueAuftrag, lastFuer, lesbar, passt, richtung, type Bereit, type Orte } from "./auftrag";
import type { FemMeldung } from "./femWorker";
import type { GeoAntwort } from "./geo";
import { stl, topoNetz, type TopoNetz } from "./leichtbau";
import { STUDIEN, emptyFem, type FemSetup, type FemWerkstoff, type Frei, type KernErgebnis, type Lager, type LagerArt, type Last, type LastArt, type Netzstufe, type Ort, type Richtung, type StudienArt, type V3, type WaermeArt } from "./typen";
import { FEM_WERKSTOFFE, WERKSTOFF_LEER, findeWerkstoff, grenze, vorschlag } from "./werkstoffe";
import "./fem.css";

export interface FemHost {
  view: HTMLElement;
  baum: HTMLElement;
  viewer(): Viewer3D | null;
  model(): Model3D | null;
  /** Kennung der Geometrie; ändert sich mit jeder Formänderung */
  formKey(): string;
  /** Teil fertig berechnet und keine Berechnung mehr offen */
  fertig(): boolean;
  facetten(): boolean;
  werte(): Record<string, number>;
  geo(facetten: boolean): Promise<GeoAntwort>;
  change(label: string, fn: (m: Model3D) => void): void;
  toast(t: string, kind?: "info" | "error"): void;
  download(name: string, blob: Blob): void;
  hilfe(cmd: string): void;
  render(): void;
  titel(): string;
}
interface Fein { id: string; orte: Ort[]; groesse: string }
type Fenster =
  | { art: "werkstoff"; d: FemSetup; koerper: string }
  | { art: "lager"; d: Lager; neu: boolean }
  | { art: "last"; d: Last; neu: boolean }
  | { art: "fein"; d: Fein; neu: boolean }
  | { art: "netz" | "opt" | "kontakt"; d: FemSetup }
  | { art: "wahl"; ort: Ort };
interface Erg { key: string; formKey: string; e: KernErgebnis; setup: FemSetup; mat: (FemWerkstoff | null)[]; geo: GeoAntwort; vorlaeufig: boolean; /** Flächen mit Lagern */ gelagert: number[] }

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (k === "text") el.textContent = v; else el.setAttribute(k, v);
  el.append(...children);
  return el;
}
const knopf = (text: string, fn: () => void, attrs: Record<string, string> = {}): HTMLButtonElement => { const b = h("button", { type: "button", text, ...attrs }); b.addEventListener("click", fn); return b; };
const kopie = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const F_LAGER = 0x35b5e5, F_LAST = 0xff7a2f, F_WARM = 0xff4d4d, F_KALT = 0x4aa3ff, F_NETZ = 0xb48cff;
const RICHTUNG: [Richtung, string][] = [["normal", "senkrecht auf die Fläche"], ["x", "x (nach rechts)"], ["-x", "−x (nach links)"], ["y", "y (nach hinten)"], ["-y", "−y (nach vorn)"], ["z", "z (nach oben)"], ["-z", "−z (nach unten)"], ["frei", "frei (x | y | z)"]];
const dauerText = (s: number): string => (s < 90 ? `${zahl(s)} s` : s < 5400 ? `${zahl(s / 60)} min` : `${zahl(s / 3600)} h`);

export class FemReiter {
  aktiv = false;
  private win = Object.assign(h("div", { class: "w3-patwiz w3-bodywin fem-win", id: "fem-win", role: "dialog", "aria-label": "FEM-Analyse" }), { hidden: true });
  private karte = Object.assign(h("div", { class: "fem-karte", id: "fem-karte", "data-drag-popup": "" }), { hidden: true });
  private hintenUhr = 0;
  private legende = Object.assign(h("div", { class: "fem-legende", id: "fem-legende" }), { hidden: true });
  private marken = h("div", { class: "fem-marken", id: "fem-marken" });
  private lauf = Object.assign(h("div", { class: "fem-lauf", id: "fem-lauf", role: "status" }), { hidden: true });
  private bild: FemAnzeige | null = null;
  private geo: GeoAntwort | null = null;
  private geoKey = "";
  private geoLaeuft = false;
  private geoFehler = "";
  private tags = new Map<number, number[]>();
  private ortCache = new Map<string, { flaechen: number[]; kante: number[] | null }>();
  private f: Fenster | null = null;
  private fPos: V3 | null = null;
  private ergs = new Map<StudienArt, Erg>();
  private ansicht: "teil" | "ergebnis" = "teil";
  private worker: Worker | null = null;
  private job: { studie: StudienArt; anteil: number; was: string; start: number } | null = null;
  private fehler: { titel: string; text: string; frei?: Frei[] } | null = null;
  private freiNr = 0;
  // Ergebnis-Ansicht
  private feldId = "";
  private form = 0;
  private zeitBild = -1;
  private rest = false;
  private weg: "aus" | "echt" | "deutlich" | "stark" = "deutlich";
  private schnitt: { achse: "" | "x" | "y" | "z"; pos: number; um: boolean } = { achse: "", pos: 0.5, um: false };
  private maxEigen = "";
  private grenzeTopo = 0.5;
  private topo: { e: KernErgebnis; g: number; n: TopoNetz } | null = null;
  private sonden: { p: V3; knoten: [number, number, number]; g: V3 }[] = [];
  private feldCache = new Map<string, Float32Array>();
  private feld: Feld | null = null;
  private skala: Skala = { art: "folge", min: 0, max: 1 };
  private klein = false;
  private zeigt: Erg | null = null;
  private spiel = 0;

  constructor(private host: FemHost) {
    host.view.append(this.marken, this.legende, this.karte, this.lauf, this.win);
    for (const el of [this.win, this.karte, this.legende, this.lauf]) el.addEventListener("pointerdown", (e) => e.stopPropagation());
    this.win.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") { e.preventDefault(); this.schliesse(); }
      else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement) && !(e.target instanceof HTMLSelectElement)) { e.preventDefault(); this.uebernehmen(); }
    });
    this.karte.addEventListener("keydown", (e) => e.stopPropagation());
  }

  /* ---------------- An und aus ---------------- */
  start(): void {
    if (this.aktiv) return;
    this.aktiv = true;
    document.body.classList.add("mode-fem");
    const v = this.host.viewer();
    if (v) { this.bild ??= new FemAnzeige(v); v.tapFirst = (x, y) => this.tippe(x, y); }
    this.host.hilfe("fem-start");
    this.hole();
    this.render();
  }
  stop(): void {
    if (!this.aktiv) return;
    this.aktiv = false; this.f = null;
    document.body.classList.remove("mode-fem");
    this.halte();
    const v = this.host.viewer();
    if (v) { v.tapFirst = null; v.edgePick = true; v.setSection(null); v.setModelHidden(false); v.markFaces([]); v.setRaum(0, 0); }
    this.zeigt = null;
    this.bild?.leer();
    for (const el of [this.win, this.karte, this.legende, this.lauf]) el.hidden = true;
    this.marken.replaceChildren();
  }
  /** Teil wurde neu berechnet */
  teilNeu(): void { if (this.aktiv) { this.hole(); } }
  get setup(): FemSetup { const m = this.host.model(); return m?.fem ?? { ...emptyFem(), werkstoff: vorschlag(m?.material?.name ?? "") }; }
  get studie(): StudienArt { return this.setup.studie; }

  /** Feine Oberfläche vom CAD-Kern holen */
  private hole(): void {
    const key = this.host.formKey();
    if (!this.host.model() || !this.host.fertig() || this.geoLaeuft || (this.geo && this.geoKey === key)) return;
    this.geoLaeuft = true; this.geoFehler = "";
    this.host.geo(this.host.facetten()).then((g) => {
      this.geo = g; this.geoKey = key; this.ortCache.clear();
      this.tags = new Map(); for (const [, t] of g.gruppe) for (const x of t) if (!this.tags.has(x) || this.tags.get(x)!.length < t.length) this.tags.set(x, t);
    }).catch((e) => { this.geo = null; this.geoFehler = e instanceof Error ? e.message : String(e); }).finally(() => {
      this.geoLaeuft = false;
      if (!this.aktiv) return;
      if (this.host.fertig() && this.host.formKey() !== key) this.hole();
      this.render();
    });
  }

  private change(label: string, fn: (s: FemSetup) => void): void {
    this.host.change(`FEM: ${label}`, (m) => { m.fem ??= kopie(this.setup); fn(m.fem); });
  }
  setzeStudie(st: StudienArt): void {
    this.f = null; this.fehler = null;
    if (st !== this.studie) this.change(STUDIEN.find((x) => x.id === st)!.name, (s) => { s.studie = st; });
    this.ansicht = this.ergs.has(st) ? this.ansicht : "teil";
    this.zeigt = null;
    this.render();
  }

  /* ---------------- Stellen am Teil ---------------- */
  private stelle(o: Ort): { flaechen: number[]; kante: number[] | null } {
    const g = this.geo; if (!g) return { flaechen: [], kante: null };
    const key = JSON.stringify(o); let r = this.ortCache.get(key);
    if (r) return r;
    const p = resolveEdgeRef({ at: o.ref.at, kind: "" }, g.box), L = Math.hypot(...[0, 1, 2].map((i) => g.box[1][i] - g.box[0][i]));
    if (o.art === "flaeche") { const t = naechsteFlaeche(g, p, o.ref.n, L * 0.01); r = { flaechen: t === null ? [] : this.tags.get(t) ?? [t], kante: null }; }
    else { let b: { d: number; p: number[] } | null = null; for (const k of g.kanten) { const d = Math.hypot(k.m[0] - p[0], k.m[1] - p[1], k.m[2] - p[2]); if (d < L * 0.004 + 0.02 && (!b || d < b.d)) b = { d, p: Array.from(k.p) }; } r = { flaechen: [], kante: b?.p ?? null }; }
    this.ortCache.set(key, r);
    return r;
  }
  private stellen(orte: Ort[]): { flaechen: number[]; kanten: number[][]; fehlt: number } {
    const out = { flaechen: [] as number[], kanten: [] as number[][], fehlt: 0 };
    for (const o of orte) { const s = this.stelle(o); if (!s.flaechen.length && !s.kante) out.fehlt++; for (const t of s.flaechen) if (!out.flaechen.includes(t)) out.flaechen.push(t); if (s.kante) out.kanten.push(s.kante); }
    return out;
  }
  private alleOrte(s: FemSetup): Orte { const m: Orte = new Map(); for (const x of [...s.lager, ...s.lasten, ...(s.netz.fein ?? [])]) m.set(x.id, this.stellen(x.orte)); return m; }

  onPick(id: number | null, p: V3 | null, n: V3 | null): void {
    if (this.ansicht === "ergebnis" || !this.geo) return;
    if (id === null || !p || !n) { if (this.f?.art === "wahl") this.schliesse(); return; }
    this.nimm({ art: "flaeche", ref: makeFaceRef(p, n, this.geo.box) }, p);
  }
  onPickEdge(p: V3): void {
    const g = this.geo; if (this.ansicht === "ergebnis" || !g) return;
    let b: { d: number; k: GeoAntwort["kanten"][number] } | null = null;
    for (const k of g.kanten) for (let i = 0; i + 5 < k.p.length; i += 3) { const d = abstand(p, [k.p[i], k.p[i + 1], k.p[i + 2]], [k.p[i + 3], k.p[i + 4], k.p[i + 5]]); if (!b || d < b.d) b = { d, k }; }
    if (b) this.nimm({ art: "kante", ref: makeEdgeRef(b.k.m, b.k.d, b.k.art, g.box) }, p);
  }
  private nimm(o: Ort, p: V3): void {
    const f = this.f; this.fPos = p;
    if (!f || f.art === "wahl" || !("orte" in f.d)) { if (f && f.art !== "wahl") return; this.f = { art: "wahl", ort: o }; this.render(); return; }
    // schon gewählt: wieder abwählen
    const neu = JSON.stringify(this.stelle(o)), i = f.d.orte.findIndex((x) => JSON.stringify(this.stelle(x)) === neu);
    if (i >= 0) f.d.orte.splice(i, 1); else f.d.orte.push(o);
    this.render();
  }
  /** Kanten antippen nur, wo eine Kante etwas nützt */
  private kanteErlaubt(): boolean { const f = this.f; return !f || f.art === "wahl" || (f.art === "lager" && LAGER[f.d.art].kante) || (f.art === "last" && !!LASTEN[f.d.art].kante); }

  /* ---------------- Befehle aus dem Menüband ---------------- */
  private vorwahl(kante: boolean): Ort[] { const f = this.f; return f?.art === "wahl" && (kante || f.ort.art === "flaeche") ? [f.ort] : []; }
  lager(art: LagerArt): void {
    if (!this.geht()) return;
    this.f = { art: "lager", neu: true, d: { id: newId("fl"), art, orte: this.vorwahl(LAGER[art].kante), ...(art === "zylinder" ? { radial: true } : art === "weg" ? { weg: ["", "", ""] as [string, string, string] } : art === "feder" ? { kn: "", kt: "" } : {}) } };
    this.zeigeTeil();
  }
  last(art: LastArt | WaermeArt): void {
    if (!this.geht()) return;
    if (!passt(this.studie, art)) { this.host.toast(LASTEN[art].waerme ? "Das gehört zur Studie „Wärme“. Oben „Wärme“ wählen." : "In der Studie „Wärme“ gibt es keine Kräfte."); return; }
    const d: Last = { id: newId("fk"), art, orte: LASTEN[art].ganz ? [] : this.vorwahl(!!LASTEN[art].kante), wert: art === "gewicht" ? "1" : art === "wasser" ? "1" : "" };
    if (art === "kraft" || art === "moment" || art === "drehzahl") d.richtung = "normal";
    if (art === "lagerkraft") d.richtung = "-z";
    if (art === "gewicht") d.richtung = "-z";
    if (art === "luft") { d.wert = ""; d.umgebung = "20"; } if (art === "strahlung") { d.eps = "0.9"; d.umgebung = "20"; }
    if (art === "wasser" && this.geo) d.z = String(Math.round(this.geo.box[1][2] * 100) / 100);
    if (art === "temperatur") d.umgebung = "20";
    this.f = { art: "last", neu: true, d };
    this.zeigeTeil();
  }
  fenster(art: "werkstoff" | "netz" | "opt" | "kontakt" | "fein"): void {
    if (!this.geht()) return;
    if (art === "fein") this.f = { art, neu: true, d: { id: newId("fn"), orte: this.vorwahl(false), groesse: "" } };
    else if (art === "werkstoff") this.f = { art, d: kopie(this.setup), koerper: "" };
    else if (art === "kontakt" && (this.geo?.koerper.length ?? 1) < 2) { this.host.toast("Kontakt braucht mindestens zwei Körper. Sie entstehen im 3D-CAD mit „Eigener Körper“."); return; }
    else this.f = { art, d: kopie(this.setup) };
    this.fPos = null;
    this.zeigeTeil();
  }
  private geht(): boolean { if (this.geo) return true; this.host.toast(this.host.model() ? this.geoFehler || "Das Teil wird noch vorbereitet. Einen Moment bitte." : "Es gibt noch kein 3D-Teil. Zuerst im 3D-CAD ein Teil zeichnen oder eine STEP-Datei öffnen."); return false; }
  zeigeTeil(): void { this.ansicht = "teil"; this.fehler = null; this.render(); }
  zeigeErgebnis(): void {
    if (this.ansicht === "ergebnis") { this.zeigeTeil(); return; }
    if (!this.ergs.has(this.studie)) { this.host.toast("Noch kein Ergebnis. Zuerst „Rechnen“ antippen."); return; }
    this.f = null; this.fehler = null; this.ansicht = "ergebnis"; this.render();
  }
  escape(): void { if (this.f) this.schliesse(); else if (this.fehler) { this.fehler = null; this.render(); } }
  private schliesse(): void { this.f = null; this.fPos = null; this.render(); }

  /* ---------------- Fenster: übernehmen ---------------- */
  private pruefeFenster(): string {
    const f = this.f; if (!f || !this.geo || f.art === "wahl") return "";
    const w = new Werte(this.host.werte());
    try {
      if (f.art === "fein") { if (!f.d.orte.length) return "Fläche antippen."; w.zahl(f.d.groesse, "Elementgröße", { ueber: 0 }); return ""; }
      const s = f.art === "lager" ? { ...this.setup, lager: [f.d], lasten: [] } : f.art === "last" ? { ...this.setup, lager: [], lasten: [f.d] } : f.d;
      const b = baueAuftrag(s, this.geo, f.art === "lager" || f.art === "last" ? new Map([[f.d.id, this.stellen(f.d.orte)]]) : this.alleOrte(s), this.host.werte(), this.host.facetten());
      const bei = f.art === "lager" || f.art === "last" ? f.d.id : f.art === "opt" ? "optionen" : f.art;
      return b.fehlt.find((x) => x.bei === bei)?.text ?? "";
    } catch (e) { return e instanceof Error ? e.message : String(e); }
  }
  private uebernehmen(): void {
    const f = this.f; if (!f) return;
    if (f.art === "wahl") return;
    const fehlt = this.pruefeFenster();
    if (fehlt) { this.info(fehlt, true); return; }
    this.f = null;
    if (f.art === "lager") this.change(LAGER[f.d.art].name, (s) => { const i = s.lager.findIndex((x) => x.id === f.d.id); if (i >= 0) s.lager[i] = f.d; else s.lager.push(f.d); });
    else if (f.art === "last") this.change(LASTEN[f.d.art].name, (s) => { const i = s.lasten.findIndex((x) => x.id === f.d.id); if (i >= 0) s.lasten[i] = f.d; else s.lasten.push(f.d); });
    else if (f.art === "fein") this.change("Netz an einer Stelle feiner", (s) => { const l = (s.netz.fein ??= []), i = l.findIndex((x) => x.id === f.d.id); if (i >= 0) l[i] = f.d; else l.push(f.d); });
    else this.change({ werkstoff: "Werkstoff", netz: "Netz", opt: "Einstellungen", kontakt: "Kontakt" }[f.art], (s) => { Object.assign(s, { werkstoff: f.d.werkstoff, eigen: f.d.eigen, proKoerper: f.d.proKoerper, netz: f.d.netz, opt: f.d.opt, kontakt: f.d.kontakt }); });
    this.fPos = null;
    this.render();
  }
  private info(t: string, fehlt: boolean): void { const p = this.win.querySelector(".w3-pw-info"); if (p) { p.textContent = t; p.classList.toggle("is-missing", fehlt); } }

  /* ---------------- Rechnen ---------------- */
  private bereit(): Bereit | null { return this.geo ? baueAuftrag(this.setup, this.geo, this.alleOrte(this.setup), this.host.werte(), this.host.facetten()) : null; }
  private key(s = this.setup): string { return JSON.stringify([this.geoKey, s.studie, s.werkstoff, s.eigen, s.proKoerper, s.studie === "waerme" && !s.opt.waermespannung ? 0 : s.lager, s.lasten.filter((l) => passt(s.studie, l.art)), s.netz, s.kontakt, s.opt, this.host.werte()]); }
  rechne(): void {
    if (this.job) { this.halte(); this.host.toast("Rechnung abgebrochen."); this.render(); return; }
    if (!this.geht()) return;
    this.f = null; this.fehler = null;
    const b = this.bereit()!;
    if (!b.auftrag) { this.ansicht = "teil"; this.host.toast(`Es fehlt noch etwas: ${b.fehlt[0].text}`); this.render(); this.host.baum.querySelector(".fem-fehlt")?.classList.add("fem-blink"); return; }
    const setup = kopie(this.setup), key = this.key(), formKey = this.geoKey, geo = this.geo!, st = setup.studie, gelagert = b.auftrag.lager.flatMap((l) => l.flaechen);
    const w = (this.worker = new Worker(new URL("./femWorker.ts", import.meta.url), { type: "module" }));
    this.job = { studie: st, anteil: 0, was: "Wird vorbereitet", start: performance.now() };
    const nimm = (e: KernErgebnis, vorlaeufig: boolean): void => {
      const erstes = this.zeigt?.e !== this.ergs.get(st)?.e || this.ansicht === "teil";
      this.ergs.set(st, { key, formKey, e, setup, gelagert, mat: b.werkstoffe, geo, vorlaeufig });
      if (this.studie !== st || !this.aktiv) return;
      if (erstes || !vorlaeufig) { this.feldId = this.feldId && erstes ? this.feldId : ""; this.form = 0; this.zeitBild = -1; this.rest = false; this.sonden = []; this.maxEigen = ""; }
      if (!this.f) { this.ansicht = "ergebnis"; this.host.hilfe("fem-ergebnis"); }
    };
    const ende = (): void => { w.terminate(); if (this.worker === w) { this.worker = null; this.job = null; } };
    w.onmessage = (ev: MessageEvent<FemMeldung>) => {
      if (this.worker !== w) return;
      const m = ev.data;
      if (m.type === "fortschritt") { Object.assign(this.job!, { anteil: m.anteil, was: m.was }); this.renderLauf(); return; }
      if (m.type === "zwischen") nimm(m.ergebnis, true);
      else if (m.type === "fertig") { ende(); nimm(m.ergebnis, false); }
      else { ende(); this.ergs.delete(st); this.meldeFehler(m.code, m.text, m.frei); }
      this.render();
    };
    w.onerror = (ev) => { if (this.worker !== w) return; if (!ev.message) checkFresh(); ende(); this.meldeFehler("unbekannt", ev.message || "Der Rechenkern konnte nicht geladen werden."); this.render(); };
    w.postMessage(b.auftrag);
    this.render();
  }
  private halte(): void { this.worker?.terminate(); this.worker = null; this.job = null; }
  private meldeFehler(code: string, text: string, frei?: Frei[]): void {
    this.ansicht = "teil"; this.freiNr = 0; this.zeigt = null;
    const T: Record<string, [string, string]> = {
      beweglich: ["Das Teil ist noch nicht festgehalten", "So kann es sich noch bewegen (rot, am Teil zu sehen). Ein Lager dazusetzen, das genau das verhindert."],
      offen: ["Das Teil ist nicht geschlossen", "Die Oberfläche hat Löcher. Bei STL-Dateien hilft es, das Netz im Ursprungsprogramm zu reparieren oder eine STEP-Datei zu nehmen."],
      flaeche: ["Die Oberfläche ließ sich nicht in ein Netz zerlegen", "Meist sind das sehr kleine oder sich berührende Einzelheiten. Netz „Fein“ wählen oder die Stelle im 3D-CAD vereinfachen (Schritt unterdrücken)."],
      netz: ["Das Teil ließ sich nicht mit Elementen füllen", "Netz „Fein“ wählen oder sehr kleine Einzelheiten im 3D-CAD unterdrücken und noch einmal rechnen."],
      singulaer: ["Die Rechnung hat keine eindeutige Lösung", "Meist fehlt ein Lager, oder zwei Körper berühren sich nicht. Lager und Kontakt prüfen."],
      konvergenz: ["Die Rechnung kommt nicht zur Ruhe", "Die Last ist zu groß für das Teil, oder es kippt ohne Halt. Last verkleinern, Lager prüfen oder „Große Verformung“ ausschalten."],
      last: ["Die Last kommt nicht am Teil an", "Eine Last oder ihre Richtung ist null. Werte prüfen."],
      waermefrei: ["Die Wärme kann nirgends hin", "Feste Temperatur, Luft oder Abstrahlung dazusetzen oder einen Zeitverlauf rechnen."],
      speicher: ["Der Speicher reicht nicht", "Netz „Normal“ oder „Schnell“ wählen. Am PC geht mehr als am Handy."],
    };
    const [titel, t] = T[code] ?? ["Die Rechnung ist fehlgeschlagen", text];
    this.fehler = { titel, text: t, frei };
  }

  /* ---------------- Darstellen ---------------- */
  render(): void {
    if (!this.aktiv) return;
    const v = this.host.viewer(); if (!v) return;
    this.bild ??= new FemAnzeige(v);
    if (this.ansicht === "ergebnis" && !this.ergs.has(this.studie)) this.ansicht = "teil";
    const erg = this.ansicht === "ergebnis" ? this.ergs.get(this.studie)! : null;
    v.edgePick = !erg && this.kanteErlaubt();
    this.renderBand(); this.renderBaum(); this.renderFenster(); this.renderLauf();
    if (erg) {
      if (this.zeigt !== erg) { this.bild.setzeZeichen(null, []); this.bild.zeigeFrei(null, null); this.bild.setzeErgebnis(erg.e); this.feldCache.clear(); this.zeigt = erg; v.setModelHidden(true); this.zeichne(); }
      this.renderKarte(erg);
    } else {
      if (this.zeigt || this.bild.ergebnis) { this.zeigt = null; this.spiel = clearTimer(this.spiel); v.setSection(null); this.schnitt.achse = ""; this.bild.setzeErgebnis(null); }
      const frei = this.fehler?.frei?.[this.freiNr];
      v.setModelHidden(!!frei); this.bild.zeigeFrei(frei ? this.geo : null, frei ?? null);
      this.symbole(); this.renderKarte(null); this.legende.hidden = true; this.marken.replaceChildren();
    }
  }
  /** Kopfzeile oben: Studie gedrückt, Knöpfe passend */
  private renderBand(): void {
    const st = this.studie;
    for (const b of document.querySelectorAll<HTMLButtonElement>("[data-fem-studie]")) b.setAttribute("aria-pressed", String(b.dataset.femStudie === st));
    for (const g of document.querySelectorAll<HTMLElement>("[data-fem-gruppe]")) g.classList.toggle("fem-weg", (g.dataset.femGruppe === "lasten" && st === "waerme") || (g.dataset.femGruppe === "waerme" && st !== "waerme"));
    const r = document.getElementById("btn-fem-rechnen"); if (r) { r.classList.toggle("is-running", !!this.job); r.title = this.job ? "Rechnung abbrechen" : "Rechnen: alles läuft auf deinem Gerät"; }
    const e = document.getElementById("btn-fem-ergebnis"); if (e) { e.setAttribute("aria-pressed", String(this.ansicht === "ergebnis")); (e as HTMLButtonElement).disabled = !this.ergs.has(st); }
    const p = document.getElementById("btn-fem-bericht") as HTMLButtonElement | null; if (p) p.disabled = !this.ergs.has(st) || this.ergs.get(st)!.vorlaeufig;
    const k = document.getElementById("btn-fem-kontakt") as HTMLButtonElement | null; if (k) k.disabled = (this.geo?.koerper.length ?? 1) < 2;
  }

  private symbole(): void {
    if (!this.geo || !this.bild) { this.bild?.setzeZeichen(null, []); return; }
    const s = this.setup, f = this.f, z: Zeichen[] = [];
    const lager = s.lager.filter((l) => !l.aus && !(f?.art === "lager" && f.d.id === l.id)), lasten = s.lasten.filter((l) => !l.aus && passt(s.studie, l.art) && !(f?.art === "last" && f.d.id === l.id));
    if (s.studie !== "waerme" || s.opt.waermespannung) for (const l of lager) z.push(this.lagerZeichen(l, false));
    for (const l of lasten) z.push(...this.lastZeichen(l, false));
    if (f?.art === "lager") z.push(this.lagerZeichen(f.d, true));
    if (f?.art === "last") z.push(...this.lastZeichen(f.d, true));
    if (f?.art === "fein") z.push({ farbe: F_NETZ, form: "kugel", ...this.stellen(f.d.orte), aktiv: true });
    if (f?.art === "netz") for (const x of s.netz.fein ?? []) z.push({ farbe: F_NETZ, form: "kugel", ...this.stellen(x.orte) });
    if (f?.art === "wahl") z.push({ farbe: 0x3d8bfd, form: "kugel", ...this.stellen([f.ort]), einzeln: true, aktiv: true });
    this.bild.setzeZeichen(this.geo, z);
  }
  private lagerZeichen(l: Lager, aktiv: boolean): Zeichen {
    const o = this.stellen(l.orte), form = l.art === "fest" ? "kegel" as const : l.art === "feder" ? "feder" as const : l.art === "weg" ? "pfeil" as const : "kugel" as const;
    let dir: V3 | undefined;
    if (l.art === "weg") { const v = (l.weg ?? []).map((x) => { try { return evalExpr(x, this.host.werte()); } catch { return 0; } }); const L = Math.hypot(...v); if (L > 0) dir = v.map((x) => x / L) as V3; else return { farbe: F_LAGER, form: "kegel", ...o, aktiv }; }
    return { farbe: F_LAGER, form, ...o, aktiv, ...(dir ? { dir } : {}) };
  }
  private lastZeichen(l: Last, aktiv: boolean): Zeichen[] {
    const g = this.geo!, o = this.stellen(l.orte), w = new Werte(this.host.werte()), info = LASTEN[l.art], mitte = [0, 1, 2].map((i) => (g.box[0][i] + g.box[1][i]) / 2) as V3;
    let k: ReturnType<typeof lastFuer> | null = null;
    try { k = lastFuer(l.wert.trim() ? l : { ...l, wert: "1" }, o, g, w); } catch { /* noch nicht fertig eingetragen */ }
    if (info.waerme) {
      if (info.ganz) return [];
      const kalt = l.art === "luft" || l.art === "strahlung" || (l.art === "tfest" && Number(l.wert.replace(",", ".")) < 20) || (l.art === "leistung" && l.wert.trim().startsWith("-"));
      return [{ farbe: kalt ? F_KALT : F_WARM, form: "welle", ...o, aktiv }];
    }
    if (l.art === "gewicht") { const d = k && k.art === "masse" ? einheit(k.a) : null; return d ? [{ farbe: F_LAST, form: "pfeil", flaechen: [], kanten: [], punkt: [mitte[0], mitte[1], mitte[2]], dir: d, aktiv }] : []; }
    if (l.art === "drehzahl") { const L = Math.hypot(...[0, 1, 2].map((i) => g.box[1][i] - g.box[0][i])); return k && k.art === "masse" ? [{ farbe: F_LAST, form: "pfeil", flaechen: o.flaechen, kanten: [], einzeln: true, drehung: { p: this.fuss(mitte, k.p, k.d), d: k.d, r: L * 0.3 }, dir: k.d, punkt: this.fuss(mitte, k.p, k.d), aktiv }] : []; }
    if (l.art === "temperatur") return [];
    if (l.art === "moment") { const f0 = o.flaechen.map((t) => g.flaechen[t]).find(Boolean); return [{ farbe: F_LAST, form: "kugel", ...o, einzeln: true, aktiv, ...(k && k.art === "moment" && f0 ? { drehung: { p: f0.achse ? this.fuss(f0.mitte, f0.achse.p, f0.achse.d) : f0.mitte, d: einheit(k.M) ?? [0, 0, 1], r: f0.achse ? f0.achse.r * 1.35 : 0 } } : {}) }]; }
    let dir: V3 | undefined, hinein = true;
    if (k?.art === "kraft" || k?.art === "lagerkraft") dir = einheit(k.F) ?? undefined;
    if (k?.art === "normalkraft") hinein = k.N >= 0; if (k?.art === "druck") hinein = k.p >= 0;
    if (!k && l.richtung && l.richtung !== "normal") { try { dir = richtung(l.richtung, l.vektor, w, null) ?? undefined; } catch { /* unvollständig */ } }
    return [{ farbe: F_LAST, form: "pfeil", ...o, aktiv, hinein, ...(dir ? { dir } : {}), ...(k?.art === "kraft" && k.punkt ? { punkt: k.punkt } : {}) }];
  }
  /** Lotpunkt von m auf die Achse */
  private fuss(m: V3, p: V3, d: V3): V3 { const t = d[0] * (m[0] - p[0]) + d[1] * (m[1] - p[1]) + d[2] * (m[2] - p[2]); return [p[0] + t * d[0], p[1] + t * d[1], p[2] + t * d[2]]; }

  /* ---------------- Baum links ---------------- */
  private baumKey = "";
  private renderBaum(): void {
    const s = this.setup, st = STUDIEN.find((x) => x.id === s.studie)!, b = this.bereit(), out: HTMLElement[] = [], fehlt = b?.fehlt ?? [], erg = this.ergs.get(s.studie);
    const veraltet = !!erg && erg.key !== this.key();
    const kopf = (t: string, plus?: [string, () => void, string]): HTMLElement => { const z = h("div", { class: "fem-kopf" }, h("span", { text: t })); if (plus) z.append(knopf(plus[0], plus[1], { class: "fem-plus", id: plus[2] })); return z; };
    const punkt = (bei: string[]): string => (fehlt.some((x) => bei.includes(x.bei)) ? "missing" : "ok");
    const zeile = (o: { id: string; dot: string; name: string; det: string; fn: () => void; aus?: boolean; kipp?: () => void; weg?: () => void }): HTMLElement => {
      const n = h("button", { type: "button", class: `w3-node fem-node${o.aus ? " is-off" : ""}`, "data-fem": o.id }, h("span", { class: `mb-dot ${o.aus ? "off" : o.dot}` }), h("span", { class: "w3-name", text: o.name }), h("span", { class: "w3-detail", text: o.det }));
      n.addEventListener("click", o.fn);
      const r = h("div", { class: "w3-treerow fem-row" }, n);
      if (o.kipp) r.append(knopf(o.aus ? "○" : "◉", o.kipp, { class: "w3-more", title: o.aus ? "Wieder mitrechnen" : "Beim Rechnen weglassen", "aria-label": `${o.name} ${o.aus ? "einschalten" : "ausschalten"}` }));
      if (o.weg) r.append(knopf("×", o.weg, { class: "w3-more", title: "Löschen", "aria-label": `${o.name} löschen` }));
      return r;
    };
    if (!this.host.model()) { this.setzeBaum([h("p", { class: "help fem-pad", text: "Es gibt noch kein 3D-Teil. Zuerst im Reiter „3D-CAD“ ein Teil zeichnen oder eine STEP-Datei öffnen." })]); return; }
    out.push(h("div", { class: "fem-studie" }, h("strong", { text: st.name }), h("span", { text: st.kurz })));
    if (this.geoFehler) out.push(h("p", { class: "w3-err fem-pad", text: `Das Teil lässt sich nicht vorbereiten: ${this.geoFehler}` }));
    else if (!this.geo) out.push(h("p", { class: "help fem-pad", text: "Das Teil wird vorbereitet …" }));
    const mat = findeWerkstoff(s.werkstoff, s.eigen), g = mat && grenze(mat), ko = Object.keys(s.proKoerper ?? {}).length;
    out.push(kopf("Teil"), zeile({ id: "werkstoff", dot: punkt(["werkstoff"]), name: mat ? mat.name : "Werkstoff wählen", det: mat ? `E ${zahl(mat.E)} MPa${g && g.wert ? ` · ${g.name} ${zahl(g.wert)} MPa` : ""}${ko ? ` · ${ko} abweichend` : ""}` : "Woraus ist das Teil?", fn: () => this.fenster("werkstoff") }));
    if ((this.geo?.koerper.length ?? 1) > 1) out.push(zeile({ id: "kontakt", dot: "ok", name: "Kontakt der Körper", det: { fest: "fest verbunden", gleiten: "gleiten aufeinander", abheben: "drücken, dürfen abheben" }[s.kontakt ?? "fest"], fn: () => this.fenster("kontakt") }));
    const mitLager = s.studie !== "waerme" || !!s.opt.waermespannung;
    if (mitLager) {
      out.push(kopf("Lager", ["+ Einspannung", () => this.befehl("fem-fest", () => this.lager("fest")), "fem-plus-lager"]));
      for (const l of s.lager) out.push(zeile({ id: l.id, dot: punkt([l.id]), name: LAGER[l.art].name, det: this.ortText(l.orte) + this.lagerText(l), aus: l.aus, fn: () => { this.f = { art: "lager", neu: false, d: kopie(l) }; this.fPos = null; this.zeigeTeil(); }, kipp: () => this.change(l.aus ? "Lager einschalten" : "Lager ausschalten", (q) => { const x = q.lager.find((y) => y.id === l.id); if (x) { if (x.aus) delete x.aus; else x.aus = true; } }), weg: () => this.change("Lager löschen", (q) => { q.lager = q.lager.filter((y) => y.id !== l.id); }) }));
      if (!s.lager.length) out.push(h("p", { class: "help fem-pad", text: "Wo ist das Teil befestigt? Fläche am Teil antippen oder oben ein Lager wählen." }));
    }
    const ls = s.lasten.filter((l) => passt(s.studie, l.art));
    out.push(kopf(s.studie === "waerme" ? "Wärme" : "Lasten", s.studie === "waerme" ? ["+ Temperatur", () => this.befehl("fem-tfest", () => this.last("tfest")), "fem-plus-last"] : ["+ Kraft", () => this.befehl("fem-kraft", () => this.last("kraft")), "fem-plus-last"]));
    for (const l of ls) out.push(zeile({ id: l.id, dot: punkt([l.id]), name: LASTEN[l.art].name, det: `${l.art === "strahlung" ? `ε ${l.eps ?? ""}` : l.art === "gewicht" ? `${l.wert || "1"} g` : `${l.wert} ${LASTEN[l.art].einheit}`}${LASTEN[l.art].ganz ? " · ganzes Teil" : ` · ${this.ortText(l.orte)}`}`, aus: l.aus, fn: () => { this.f = { art: "last", neu: false, d: kopie(l) }; this.fPos = null; this.zeigeTeil(); }, kipp: () => this.change(l.aus ? "Last einschalten" : "Last ausschalten", (q) => { const x = q.lasten.find((y) => y.id === l.id); if (x) { if (x.aus) delete x.aus; else x.aus = true; } }), weg: () => this.change("Last löschen", (q) => { q.lasten = q.lasten.filter((y) => y.id !== l.id); }) }));
    if (!ls.length) out.push(h("p", { class: "help fem-pad", text: s.studie === "waerme" ? "Wo kommt Wärme herein, wo geht sie hinaus?" : s.studie === "schwingung" ? "Für Eigenfrequenzen braucht es keine Last." : "Was drückt oder zieht am Teil?" }));
    out.push(kopf("Rechnung"),
      zeile({ id: "netz", dot: punkt(["netz"]), name: "Netz", det: s.netz.groesse?.trim() ? `Elemente ${s.netz.groesse} mm` : `${NETZSTUFEN[s.netz.stufe].name}${s.netz.auto && (s.studie === "festigkeit" || s.studie === "waerme") ? ", verfeinert sich selbst" : ""}${s.netz.fein?.length ? ` · ${s.netz.fein.length} Stelle${s.netz.fein.length > 1 ? "n" : ""} feiner` : ""}`, fn: () => this.fenster("netz") }),
      zeile({ id: "opt", dot: punkt(["optionen"]), name: "Einstellungen", det: this.optText(s), fn: () => this.fenster("opt") }));
    const los = knopf(this.job ? "Abbrechen" : veraltet ? "Neu rechnen" : "Rechnen", () => this.befehl("fem-rechnen", () => this.rechne()), { class: `btn-create fem-los${this.job ? " is-running" : ""}`, id: "fem-los" });
    out.push(h("div", { class: "fem-pad" }, los));
    if (fehlt.length && this.geo) { const l = h("div", { class: "fem-fehlt fem-pad" }, h("strong", { text: "Das fehlt noch:" })); for (const x of fehlt.slice(0, 6)) l.append(knopf(x.text, () => this.oeffne(x.bei), { class: "fem-fehltz" })); out.push(l); }
    if (erg && !this.job) {
      const z = this.kurz(erg);
      out.push(kopf("Ergebnis"), zeile({ id: "ergebnis", dot: veraltet ? "warning" : z.dot, name: veraltet ? "Nicht mehr aktuell" : z.titel, det: veraltet ? "Teil oder Angaben haben sich geändert" : z.det, fn: () => { if (this.ansicht !== "ergebnis") this.zeigeErgebnis(); } }));
    }
    this.setzeBaum(out);
  }
  private setzeBaum(out: HTMLElement[]): void {
    const key = out.map((e) => e.outerHTML).join("") + JSON.stringify(this.host.model()?.fem ?? null);
    if (key === this.baumKey && this.host.baum.childElementCount) return;
    this.baumKey = key; this.host.baum.replaceChildren(...out);
  }
  /** wie ein Knopf im Menüband: rechts das Hinweisbild, dann der Befehl */
  private befehl(hilfe: string, fn: () => void): void { this.host.hilfe(hilfe); fn(); }
  private oeffne(bei: string): void {
    const s = this.setup, l = s.lager.find((x) => x.id === bei), k = s.lasten.find((x) => x.id === bei);
    if (l) { this.f = { art: "lager", neu: false, d: kopie(l) }; this.zeigeTeil(); } else if (k) { this.f = { art: "last", neu: false, d: kopie(k) }; this.zeigeTeil(); }
    else if (bei === "lager") this.befehl("fem-fest", () => this.lager("fest")); else if (bei === "lasten") this.befehl(s.studie === "waerme" ? "fem-tfest" : "fem-kraft", () => this.last(s.studie === "waerme" ? "tfest" : "kraft"));
    else this.fenster(bei === "optionen" ? "opt" : bei === "netz" ? "netz" : "werkstoff");
  }
  private ortText(o: Ort[]): string { const f = o.filter((x) => x.art === "flaeche").length, k = o.length - f; return [f ? `${f} Fläche${f > 1 ? "n" : ""}` : "", k ? `${k} Kante${k > 1 ? "n" : ""}` : ""].filter(Boolean).join(", ") || "noch keine Stelle"; }
  private lagerText(l: Lager): string {
    if (l.art === "zylinder") return ` · ${[l.radial !== false ? "radial" : "", l.axial ? "längs" : "", l.dreh ? "Drehung" : ""].filter(Boolean).join(", ")} fest`;
    if (l.art === "weg") return ` · ${(l.weg ?? []).map((x, i) => (x.trim() ? `${"xyz"[i]} ${x}` : "")).filter(Boolean).join(", ")} mm`;
    return l.art === "feder" ? ` · ${l.kn} N/mm³` : "";
  }
  private optText(s: FemSetup): string {
    const o = s.opt;
    if (s.studie === "festigkeit") return [o.grosseVerformung ? "große Verformung" : "", o.fliessen ? "Fließen" : "", o.dauer ? `Dauerfestigkeit ${o.dauer}` : ""].filter(Boolean).join(", ") || "Standard";
    if (s.studie === "schwingung") return `${o.anzahl ?? 6} Frequenzen${o.vorspannung ? ", mit Vorspannung" : ""}`;
    if (s.studie === "knicken") return `${o.anzahl ?? 3} Formen`;
    if (s.studie === "leichtbau") return `${o.rest ?? 40} % Material bleibt`;
    return [o.zeit?.trim() ? `Verlauf über ${o.zeit} s` : "Endzustand", o.waermespannung ? "mit Wärmespannung" : ""].filter(Boolean).join(", ");
  }

  /* ---------------- Fenster an der Arbeitsstelle ---------------- */
  private winKey = "";
  private renderFenster(): void {
    const f = this.f;
    if (!f) { this.win.hidden = true; this.win.replaceChildren(); this.winKey = ""; return; }
    const fokus = this.win.contains(document.activeElement) ? document.activeElement!.id : "";
    const neu = `${f.art}|${"id" in ((f as { d?: object }).d ?? {}) ? (f as { d: { id: string } }).d.id : ""}` !== this.winKey;
    this.winKey = `${f.art}|${"id" in ((f as { d?: object }).d ?? {}) ? (f as { d: { id: string } }).d.id : ""}`;
    const [titel, body] = this.inhalt(f);
    const x = knopf("×", () => this.schliesse(), { class: "w3-pw-x", id: "fem-win-x", "aria-label": "Schließen", title: "Schließen (Esc)" });
    const teil = h("div", { class: "w3-pw-body" }, ...body);
    if (f.art !== "wahl") {
      const fe = this.pruefeFenster();
      teil.append(h("p", { class: `w3-pw-info${fe ? " is-missing" : ""}`, text: fe }), h("div", { class: "w3-pw-nav" }, knopf("Abbrechen", () => this.schliesse(), { id: "fem-win-ab" }), knopf("Übernehmen", () => this.uebernehmen(), { class: "btn-create", id: "fem-win-ok" })));
    }
    this.win.setAttribute("aria-label", titel);
    const grip = this.win.querySelector(".pop-griff");
    this.win.replaceChildren(...(grip ? [grip] : []), h("div", { class: "w3-pw-head" }, h("span", { text: titel }), x), teil);
    this.win.hidden = false;
    if (neu) { this.win.style.translate = ""; this.setzeOrt(this.win); }
    const el = fokus ? this.win.querySelector<HTMLElement>(`#${CSS.escape(fokus)}`) : neu && !document.documentElement.classList.contains("m") ? this.win.querySelector<HTMLElement>("input[inputmode]") : null;
    if (el) requestAnimationFrame(() => el.focus({ preventScroll: true }));
  }
  private setzeOrt(el: HTMLElement): void {
    const v = this.host.viewer(), W = this.host.view.clientWidth, H = this.host.view.clientHeight, w = el.offsetWidth || 330, hh = el.offsetHeight || 260;
    const p = this.fPos && v ? v.toScreen(this.fPos) : { x: 0, y: 40 };
    el.style.left = `${Math.max(8, Math.min(W - w - 8, p.x + 18))}px`; el.style.top = `${Math.max(36, Math.min(Math.max(36, H - hh - 8), p.y + 14))}px`;
  }
  /** nach dem Tippen: Zeichen am Teil und Hinweis auffrischen, Fenster stehen lassen */
  private getippt(): void { const fe = this.pruefeFenster(); this.info(fe, !!fe); this.symbole(); }

  private eingabe(id: string, label: string, wert: string | undefined, einheit: string, setze: (v: string) => void, o: { platz?: string; umrechnung?: (v: number) => string } = {}): HTMLElement {
    const i = h("input", { id, type: "text", inputmode: "decimal", autocomplete: "off", value: wert ?? "", placeholder: o.platz ?? "", "aria-label": `${label}${einheit ? ` in ${einheit}` : ""}` });
    const um = h("span", { class: "fem-um" }), zeig = (): void => { if (!o.umrechnung) return; try { um.textContent = i.value.trim() ? o.umrechnung(evalExpr(i.value, this.host.werte())) : ""; } catch { um.textContent = ""; } };
    i.addEventListener("input", () => { setze(i.value); zeig(); this.getippt(); }); zeig();
    return h("label", { class: "w3-pw-f" }, h("span", { text: label }), i, h("span", { class: "fem-einh", text: einheit }), ...(o.umrechnung ? [um] : []));
  }
  private liste<T extends string>(id: string, label: string, wert: T, l: [T, string][], setze: (v: T) => void): HTMLElement {
    const s = h("select", { id }); for (const [v, t] of l) s.append(h("option", { value: v, text: t })); s.value = wert;
    s.addEventListener("change", () => { setze(s.value as T); this.render(); });
    return h("label", { class: "w3-bw-sel" }, h("span", { text: label }), s);
  }
  private haken(id: string, label: string, an: boolean, setze: (v: boolean) => void): HTMLElement { const i = h("input", { id, type: "checkbox" }); i.checked = an; i.addEventListener("change", () => { setze(i.checked); this.render(); }); return h("label", { class: "w3-bw-check" }, i, h("span", { text: label })); }
  private hinweis = (t: string): HTMLElement => h("p", { class: "w3-pw-note", text: t });
  private orte(o: Ort[], kante: boolean, rund = false): HTMLElement[] {
    const l = h("div", { class: "fem-orte" });
    o.forEach((x, i) => { const s = this.stelle(x), weg = !s.flaechen.length && !s.kante, f = s.flaechen.length ? this.geo!.flaechen[s.flaechen[0]] : null; const name = weg ? "nicht mehr da" : x.art === "kante" ? "Kante" : f?.achse ? `Ø ${zahl(2 * f.achse.r)}` : `Fläche ${zahl(s.flaechen.reduce((a, t) => a + this.geo!.flaechen[t].inhalt, 0))} mm²`; l.append(knopf(`${name} ×`, () => { o.splice(i, 1); this.render(); }, { class: `fem-ort${weg ? " is-weg" : ""}`, title: "Stelle entfernen" })); });
    return [h("p", { class: "w3-pw-q", text: o.length ? "Weitere Stellen antippen oder abwählen:" : rund ? "Bohrung oder Bolzen am Teil antippen." : kante ? "Fläche oder Kante am Teil antippen." : "Fläche am Teil antippen." }), ...(o.length ? [l] : [])];
  }
  private dreifach(id: string, label: string, w: [string, string, string] | undefined, einheit: string, setze: (v: [string, string, string]) => void, platz = ""): HTMLElement {
    const v = [...(w ?? ["", "", ""])] as [string, string, string];
    return h("div", { class: "fem-drei" }, h("span", { class: "fem-dreit", text: label }), ...[0, 1, 2].map((i) => this.eingabe(`${id}-${"xyz"[i]}`, "xyz"[i], v[i], einheit, (t) => { v[i] = t; setze([...v]); }, { platz })));
  }

  private inhalt(f: Fenster): [string, HTMLElement[]] {
    if (f.art === "wahl") {
      const st = this.studie, kante = f.ort.art === "kante", b = (t: string, id: string, fn: () => void, heiss = false): HTMLElement => knopf(t, () => this.befehl(id, fn), { "data-fem-wahl": id, class: heiss ? "btn-create" : "" }), out: HTMLElement[] = [];
      const s = this.stelle(f.ort), rund = s.flaechen.some((t) => this.geo!.flaechen[t].achse);
      if (st !== "waerme" || this.setup.opt.waermespannung) { out.push(b("Hier festhalten", "fem-fest", () => this.lager("fest"), true)); if (rund) out.push(b("Bolzen / Welle", "fem-zylinder", () => this.lager("zylinder"))); else if (!kante) out.push(b("Gleitlager", "fem-gleit", () => this.lager("gleit"))); }
      if (st === "waerme") { out.push(b("Feste Temperatur", "fem-tfest", () => this.last("tfest"), true), b("Wärmeleistung", "fem-leistung", () => this.last("leistung")), b("Luft / Flüssigkeit", "fem-luft", () => this.last("luft"))); }
      else { out.push(b("Kraft", "fem-kraft", () => this.last("kraft"))); if (!kante) out.push(b("Druck", "fem-druck", () => this.last("druck"))); if (rund) out.push(b("Lagerkraft", "fem-lagerkraft", () => this.last("lagerkraft")), b("Drehmoment", "fem-moment", () => this.last("moment"))); }
      if (!kante) out.push(b("Netz hier feiner", "fem-fein", () => this.fenster("fein")));
      return [kante ? "Kante" : rund ? "Runde Fläche" : "Fläche", [h("p", { class: "w3-pw-q", text: "Was passiert hier?" }), h("div", { class: "fem-wahl" }, ...out)]];
    }
    if (f.art === "lager") return [LAGER[f.d.art].name, this.lagerFelder(f.d)];
    if (f.art === "last") return [LASTEN[f.d.art].name, this.lastFelder(f.d)];
    if (f.art === "fein") return ["Netz hier feiner", [...this.orte(f.d.orte, false), this.eingabe("fem-fein-g", "Größe der Elemente", f.d.groesse, "mm", (v) => { f.d.groesse = v; }), this.hinweis("Nur nötig, wenn dich genau diese Stelle interessiert. Sonst findet die Rechnung die wichtigen Stellen selbst.")]];
    if (f.art === "werkstoff") return ["Werkstoff", this.werkstoffFelder(f)];
    if (f.art === "kontakt") return ["Kontakt der Körper", [this.liste("fem-kontakt", "Wo sich Körper berühren …", f.d.kontakt ?? "fest", [["fest", "sind sie fest verbunden (verschweißt, verklebt)"], ["gleiten", "gleiten sie, bleiben aber aneinander"], ["abheben", "drücken sie und dürfen abheben"]], (v) => { f.d.kontakt = v; }), this.hinweis(f.d.kontakt === "abheben" ? "Reibung wird nicht gerechnet. Jeder Körper braucht selbst Halt oder muss gegen einen gehaltenen Körper gedrückt werden. Dauert länger." : "Gilt überall, wo sich Flächen verschiedener Körper berühren.")]];
    if (f.art === "netz") return ["Netz", this.netzFelder(f.d)];
    return ["Einstellungen", this.optFelder(f.d)];
  }
  private lagerFelder(l: Lager): HTMLElement[] {
    const out = this.orte(l.orte, LAGER[l.art].kante, l.art === "zylinder");
    out.push(this.liste("fem-lager-art", "Art", l.art, (Object.keys(LAGER) as LagerArt[]).map((a) => [a, LAGER[a].name]), (a) => { l.art = a; if (a === "zylinder") l.radial ??= true; if (a === "weg") l.weg ??= ["", "", ""]; if (!LAGER[a].kante) l.orte = l.orte.filter((o) => o.art === "flaeche"); }));
    if (l.art === "zylinder") out.push(this.haken("fem-rad", "radial festhalten", l.radial !== false, (v) => { l.radial = v; }), this.haken("fem-ax", "längs der Achse festhalten", !!l.axial, (v) => { l.axial = v; }), this.haken("fem-dr", "Drehung sperren", !!l.dreh, (v) => { l.dreh = v; }));
    if (l.art === "weg") out.push(this.dreifach("fem-weg", "Weg", l.weg, "mm", (v) => { l.weg = v; }, "frei"), this.hinweis("Leer = in dieser Richtung frei, 0 = festgehalten."));
    if (l.art === "feder") out.push(this.eingabe("fem-kn", "Steifigkeit senkrecht", l.kn, "N/mm³", (v) => { l.kn = v; }), this.eingabe("fem-kt", "Steifigkeit quer", l.kt, "N/mm³", (v) => { l.kt = v; }, { platz: "0" }));
    if (["fest", "gleit", "auflage"].includes(l.art)) out.push(this.hinweis({ fest: "Die Stelle bewegt sich gar nicht: angeschweißt oder fest verschraubt.", gleit: "Die Fläche bleibt in ihrer Ebene, verschiebt sich aber seitlich frei. Auch für Symmetrie-Schnitte.", auflage: "Das Teil liegt nur auf. Wo es hochkommt, hebt es ab. Es darf dabei nicht frei wegrutschen, dafür braucht es ein zweites Lager." }[l.art as "fest"]));
    return out;
  }
  private lastFelder(l: Last): HTMLElement[] {
    const i = LASTEN[l.art], out = i.ganz ? [h("p", { class: "w3-pw-q", text: l.art === "drehzahl" ? "Wirkt auf das ganze Teil." : i.kurz[0].toUpperCase() + i.kurz.slice(1) + "." })] : this.orte(l.orte, !!i.kante, l.art === "lagerkraft");
    const nr = this.stellen(l.orte).flaechen.map((t) => this.geo!.flaechen[t]), rund = nr.some((x) => x?.achse);
    const wert = (label: string, platz = ""): void => { out.push(this.eingabe("fem-wert", label, l.wert, i.einheit, (v) => { l.wert = v; }, { platz, umrechnung: (v) => lesbar(l.art, v) })); };
    const ri = (l0: [Richtung, string][], label = "Richtung"): void => { out.push(this.liste("fem-richtung", label, l.richtung ?? "normal", l0, (v) => { l.richtung = v; })); if (l.richtung === "frei") out.push(this.dreifach("fem-vek", "Richtung", l.vektor, "", (v) => { l.vektor = v; }, "0")); };
    const ohne = (t: string): [Richtung, string][] => RICHTUNG.map(([a, b]) => (a === "normal" ? [a, t] : [a, b]));
    switch (l.art) {
      case "kraft": {
        wert("Kraft insgesamt"); if (l.orte.some((o) => o.art === "kante") && (l.richtung ?? "normal") === "normal") l.richtung = "-z";
        ri(RICHTUNG);
        if (l.richtung !== "normal") { out.push(this.haken("fem-hebel", "Kraft greift außerhalb an (Hebelarm)", !!l.punkt, (v) => { const m = nr[0]?.mitte ?? [0, 0, 0]; l.punkt = v ? (m.map((x) => String(Math.round(x * 100) / 100)) as [string, string, string]) : null; })); if (l.punkt) out.push(this.dreifach("fem-pkt", "Angriffspunkt", l.punkt, "mm", (v) => { l.punkt = v; })); }
        out.push(this.hinweis("Minus dreht die Richtung um. Mehrere Flächen teilen sich die Kraft.")); break;
      }
      case "druck": wert("Druck"); out.push(this.hinweis("1 MPa = 10 bar = 1 N/mm². Minus = Sog.")); break;
      case "moment": wert("Drehmoment"); ri(ohne(rund ? "um die Achse der runden Fläche" : "senkrecht auf der Fläche"), "Drehachse"); out.push(this.hinweis("Minus dreht andersherum. Der Ring am Teil zeigt die Drehrichtung.")); break;
      case "lagerkraft": wert("Kraft"); ri(RICHTUNG.slice(1)); out.push(this.hinweis("Wie ein Bolzen: drückt nur auf die Hälfte der Bohrung, in Kraftrichtung.")); break;
      case "wasser": out.push(this.eingabe("fem-wert", "Dichte der Flüssigkeit", l.wert, "g/cm³", (v) => { l.wert = v; }, { platz: "1" }), this.eingabe("fem-spiegel", "Höhe vom Spiegel (z)", l.z, "mm", (v) => { l.z = v; }), this.hinweis("Unter dem Spiegel wächst der Druck mit der Tiefe, darüber ist er null. Unten ist −z.")); break;
      case "gewicht": wert("Vielfaches der Erdbeschleunigung", "1"); ri(RICHTUNG.slice(1)); out.push(this.hinweis("1 = normales Eigengewicht. Für Stöße oder Fahrzeuge höher, z. B. 3.")); break;
      case "drehzahl": wert("Drehzahl"); ri(ohne("Achse der angetippten Bohrung oder z"), "Drehachse"); if (l.richtung !== "normal" || !rund) out.push(this.dreifach("fem-pkt", "Achse geht durch", l.punkt ?? ["0", "0", "0"], "mm", (v) => { l.punkt = v; })); out.unshift(...this.orte(l.orte, false, true)); break;
      case "temperatur": wert("Temperatur im Betrieb"); out.push(this.eingabe("fem-umg", "Spannungsfrei bei", l.umgebung, "°C", (v) => { l.umgebung = v; }, { platz: "20" })); break;
      case "tfest": wert("Temperatur"); break;
      case "leistung": wert("Leistung"); out.push(this.hinweis("Gesamte Leistung für alle gewählten Flächen. Minus = Wärme wird entzogen.")); break;
      case "luft": wert("Wärmeübergang", "10"); out.push(this.eingabe("fem-umg", "Temperatur der Luft / Flüssigkeit", l.umgebung, "°C", (v) => { l.umgebung = v; }, { platz: "20" }), this.hinweis("Richtwerte: ruhige Luft 5 bis 10, Lüfter 25 bis 100, Wasser 500 bis 5000 W/(m²K).")); break;
      case "strahlung": out.push(this.eingabe("fem-eps", "Emissionsgrad (0 bis 1)", l.eps, "", (v) => { l.eps = v; }), this.eingabe("fem-umg", "Temperatur der Umgebung", l.umgebung, "°C", (v) => { l.umgebung = v; }, { platz: "20" }), this.hinweis("Richtwerte: lackiert oder oxidiert 0,8 bis 0,95, blankes Metall 0,05 bis 0,3.")); break;
      case "quelle": wert("Leistung im ganzen Teil"); break;
    }
    return out;
  }
  private werkstoffFelder(f: Extract<Fenster, { art: "werkstoff" }>): HTMLElement[] {
    const d = f.d, m = this.host.model()!, ks = this.geo?.koerper ?? [], out: HTMLElement[] = [], ist = f.koerper ? d.proKoerper?.[f.koerper] ?? "" : d.werkstoff;
    if (ks.length > 1) out.push(this.liste("fem-mat-k", "Für", f.koerper, [["", "alle Körper"], ...ks.map((k): [string, string] => [k.id, bodyName(m, k.id)])], (v) => { f.koerper = v; }));
    const s = h("select", { id: "fem-mat" }); s.append(h("option", { value: "", text: f.koerper ? "wie alle anderen" : "bitte wählen" }));
    for (const g of [...new Set(FEM_WERKSTOFFE.map((x) => x.gruppe))]) { const o = h("optgroup", { label: g }); for (const w of FEM_WERKSTOFFE.filter((x) => x.gruppe === g)) o.append(h("option", { value: w.name, text: w.name })); s.append(o); }
    s.append(h("option", { value: "eigen", text: "Eigener Werkstoff …" })); s.value = ist;
    s.addEventListener("change", () => {
      if (s.value === "eigen" && !d.eigen) { const v = findeWerkstoff(ist, d.eigen); d.eigen = v ? { ...kopie(v), name: `${v.name} (angepasst)`, quelle: "eigene Angabe" } : { ...WERKSTOFF_LEER }; }
      if (f.koerper) { d.proKoerper = { ...(d.proKoerper ?? {}) }; if (s.value) d.proKoerper[f.koerper] = s.value; else delete d.proKoerper[f.koerper]; if (!Object.keys(d.proKoerper).length) delete d.proKoerper; } else d.werkstoff = s.value;
      this.render();
    });
    out.push(h("label", { class: "w3-bw-sel" }, h("span", { text: "Werkstoff" }), s));
    const w = findeWerkstoff(ist, d.eigen);
    if (ist === "eigen" && d.eigen) {
      const e = d.eigen, zahlFeld = (id: string, label: string, k: "E" | "nu" | "rho" | "alpha" | "k" | "cp" | "re" | "rm", einh: string): HTMLElement => this.eingabe(id, label, e[k] ? String(e[k]).replace(".", ",") : "", einh, (v) => { try { e[k] = v.trim() ? evalExpr(v, this.host.werte()) : 0; } catch { e[k] = NaN; } });
      const n = h("input", { id: "fem-e-name", type: "text", value: e.name, "aria-label": "Name" }); n.addEventListener("input", () => { e.name = n.value; });
      out.push(h("label", { class: "w3-pw-f fem-name" }, h("span", { text: "Name" }), n), h("div", { class: "w3-pw-grid" }, zahlFeld("fem-e-E", "E-Modul", "E", "MPa"), zahlFeld("fem-e-nu", "Querkontraktion", "nu", ""), zahlFeld("fem-e-re", "Streckgrenze", "re", "MPa"), zahlFeld("fem-e-rm", "Zugfestigkeit", "rm", "MPa"), zahlFeld("fem-e-rho", "Dichte", "rho", "g/cm³"), zahlFeld("fem-e-al", "Wärmedehnung", "alpha", "10⁻⁶/K"), zahlFeld("fem-e-k", "Wärmeleitung", "k", "W/(mK)"), zahlFeld("fem-e-cp", "Wärmekapazität", "cp", "J/(kgK)")));
      out.push(this.haken("fem-e-sp", "spröde (gegen Zugfestigkeit prüfen)", !!e.sproede, (v) => { if (v) e.sproede = true; else delete e.sproede; }));
    } else if (w) {
      const z = (a: string, b: string): HTMLElement => h("div", {}, h("dt", { text: a }), h("dd", { text: b }));
      out.push(h("dl", { class: "fem-dl" }, z("E-Modul", `${zahl(w.E)} MPa`), z("Streckgrenze", w.re ? `${zahl(w.re)} MPa` : "keine (spröde)"), z("Zugfestigkeit", `${zahl(w.rm)} MPa`), z("Dichte", `${zahl(w.rho)} g/cm³`), z("Wärmedehnung", `${zahl(w.alpha)} · 10⁻⁶/K`), z("Wärmeleitung", `${zahl(w.k)} W/(mK)`)), this.hinweis(`Richtwerte: ${w.quelle}. Maßgeblich ist das Zeugnis deines Materials.`));
    }
    return out;
  }
  private netzFelder(d: FemSetup): HTMLElement[] {
    const n = d.netz, out: HTMLElement[] = [this.liste("fem-netz-st", "Wie fein?", n.stufe, (Object.keys(NETZSTUFEN) as Netzstufe[]).map((k) => [k, `${NETZSTUFEN[k].name}: ${NETZSTUFEN[k].kurz}`]), (v) => { n.stufe = v; })];
    if (d.studie === "festigkeit" || d.studie === "waerme") out.push(this.haken("fem-netz-auto", "an wichtigen Stellen selbst verfeinern", n.auto, (v) => { n.auto = v; }));
    out.push(this.eingabe("fem-netz-g", "Elementgröße von Hand", n.groesse, "mm", (v) => { n.groesse = v; }, { platz: "automatisch" }));
    const l = h("div", { class: "fem-orte" }); (n.fein ?? []).forEach((x, i) => l.append(knopf(`${this.ortText(x.orte)}: ${x.groesse} mm ×`, () => { n.fein!.splice(i, 1); this.render(); }, { class: "fem-ort", title: "Entfernen" })));
    if (n.fein?.length) out.push(h("span", { class: "w3-pw-label", text: "Feinere Stellen" }), l);
    out.push(this.hinweis("Jedes Element ist ein kleiner Tetraeder mit gekrümmten Seiten, damit Bohrungen und Radien rund bleiben. „Selbst verfeinern“ rechnet mehrmals und macht das Netz dort feiner, wo es das Ergebnis verbessert."));
    return out;
  }
  private optFelder(d: FemSetup): HTMLElement[] {
    const o = d.opt, out: HTMLElement[] = [];
    if (d.studie === "festigkeit") {
      out.push(this.haken("fem-o-gross", "Große Verformung (dünne, weiche Teile)", !!o.grosseVerformung, (v) => { o.grosseVerformung = v; }), this.haken("fem-o-fl", "Fließen: bleibende Verformung mitrechnen", !!o.fliessen, (v) => { o.fliessen = v; }));
      if (o.fliessen) out.push(this.haken("fem-o-ent", "danach entlasten (Was bleibt krumm?)", o.entlasten !== false, (v) => { o.entlasten = v; }));
      out.push(this.liste("fem-o-dauer", "Dauerfestigkeit", o.dauer ?? "", [["", "nicht prüfen"], ["schwellend", "Last geht an und aus (schwellend)"], ["wechselnd", "Last wechselt die Richtung (wechselnd)"]], (v) => { o.dauer = v; }));
      if (o.dauer) out.push(this.liste("fem-o-rz", "Oberfläche", String(o.rz ?? 25) as string, [["1", "poliert"], ["6.3", "geschliffen, Rz 6,3"], ["25", "gedreht oder gefräst, Rz 25"], ["100", "grob bearbeitet, Rz 100"], ["200", "Walz- oder Gusshaut, Rz 200"]], (v) => { o.rz = Number(v); }), this.hinweis("Überschlag nach den Werten der FKM-Richtlinie, ohne Schweißnähte. Ersetzt keinen Nachweis."));
    } else if (d.studie === "schwingung" || d.studie === "knicken") {
      out.push(this.liste("fem-o-n", d.studie === "knicken" ? "Wie viele Knickformen?" : "Wie viele Frequenzen?", String(o.anzahl ?? (d.studie === "knicken" ? 3 : 6)), (d.studie === "knicken" ? ["1", "3", "5", "10"] : ["3", "6", "10", "15", "20"]).map((x) => [x, x]), (v) => { o.anzahl = Number(v); }));
      if (d.studie === "schwingung") out.push(this.haken("fem-o-vor", "Lasten als Vorspannung mitrechnen", !!o.vorspannung, (v) => { o.vorspannung = v; }), this.hinweis("Zug macht ein Teil steifer (wie eine Saite), Druck weicher. Ohne Lager schwingt das Teil frei in der Luft."));
      else out.push(this.hinweis("Das Ergebnis sagt, beim Wievielfachen der Last das Teil ausweicht. Unter 1 knickt es schon jetzt."));
    } else if (d.studie === "leichtbau") {
      out.push(this.liste("fem-o-rest", "So viel Material soll bleiben", String(o.rest ?? 40), [20, 30, 40, 50, 60, 70].map((x) => [String(x), `${x} %`]), (v) => { o.rest = Number(v); }), this.hinweis("Gesucht wird die Verteilung, mit der das Teil bei dieser Last am steifsten bleibt. Flächen mit Lagern und Lasten bleiben immer stehen. Das ist ein Vorschlag für die Form: danach nachbauen und auf Festigkeit rechnen."));
    } else {
      out.push(this.eingabe("fem-o-zeit", "Zeitverlauf über", o.zeit, "s", (v) => { o.zeit = v; }, { platz: "Endzustand", umrechnung: (v) => dauerText(v) }), this.eingabe("fem-o-start", "Temperatur am Anfang", o.start, "°C", (v) => { o.start = v; }, { platz: "20" }), this.haken("fem-o-ws", "Spannung durch die Wärme mitrechnen", !!o.waermespannung, (v) => { o.waermespannung = v; }));
      if (o.waermespannung) out.push(this.eingabe("fem-o-bez", "Spannungsfrei bei", o.bezug, "°C", (v) => { o.bezug = v; }, { platz: "20" }), this.hinweis("Dafür braucht das Teil auch Lager (Gruppe „Lager“ oben)."));
    }
    return out;
  }

  /* ---------------- Fortschritt ---------------- */
  private renderLauf(): void {
    const j = this.job;
    this.lauf.hidden = !j;
    if (!j) { this.lauf.replaceChildren(); return; }
    if (!this.lauf.firstChild) this.lauf.append(h("div", { class: "fem-lauf-t" }), h("div", { class: "fem-balken" }, h("i")), knopf("Abbrechen", () => this.rechne(), { id: "fem-abbruch" }));
    const s = (performance.now() - j.start) / 1000;
    this.lauf.querySelector(".fem-lauf-t")!.textContent = `${j.was} · ${Math.round(j.anteil * 100)} % · ${Math.round(s)} s`;
    (this.lauf.querySelector("i") as HTMLElement).style.width = `${Math.round(j.anteil * 100)}%`;
  }

  /* ---------------- Ergebnis ---------------- */
  /** Kernaussage in einem Satz */
  private kurz(r: Erg): { titel: string; det: string; dot: string; art: "gut" | "knapp" | "schlecht" | "info" } {
    const e = r.e, st = r.setup.studie;
    if (st === "schwingung") { const f = e.formen?.find((x) => x.wert > 0.5); return { titel: f ? `Erste Frequenz ${zahl(f.wert)} Hz` : "Keine Frequenz gefunden", det: `${e.formen?.length ?? 0} Formen berechnet`, dot: "ok", art: "info" }; }
    if (st === "knicken") { const w = e.formen?.[0]?.wert; if (w === undefined) return { titel: "Knickt unter dieser Last nicht", det: "Es gibt keine Knickform mit dieser Lastrichtung", dot: "ok", art: "gut" }; return { titel: w < 1 ? "Knickt schon vorher aus" : `Knickt bei ${zahl(w)}-facher Last`, det: w < 3 ? "wenig Abstand zur Knicklast" : "deutlicher Abstand zur Knicklast", dot: w < 1 ? "missing" : w < 3 ? "warning" : "ok", art: w < 1 ? "schlecht" : w < 3 ? "knapp" : "gut" }; }
    if (st === "leichtbau") { const n = this.topoFuer(r); return { titel: `${zahl(100 - (n.volumen / r.geo.koerper.reduce((a, k) => a + k.volumen, 0)) * 100)} % Material gespart`, det: "Formvorschlag bei dieser Last", dot: "ok", art: "info" }; }
    if (st === "waerme" && e.T) { const m = minmax(e.T); return { titel: `Höchstens ${zahl(m.max)} °C`, det: `mindestens ${zahl(m.min)} °C`, dot: "ok", art: "info" }; }
    const f = felder(e, r.setup, r.mat), si = f.find((x) => x.id === "sicher"), mi = f.find((x) => x.id === "mises"), u = f.find((x) => x.id === "u");
    if (!si || !mi || !u) return { titel: "Ergebnis", det: "", dot: "ok", art: "info" };
    const sp = spitze(e) && !r.setup.opt.fliessen, s = minmax(si.werte()).min, smax = minmax(mi.werte()).max, w = sp ? abseits(r, si.werte()) : null, sw = sp && w !== null ? w : s;
    const det = `${zahl(smax)} MPa · ${zahl(minmax(u.werte()).max)} mm${sp && w !== null ? " · ohne die Spitze an der Kante" : ""}`;
    if (r.setup.opt.fliessen) { const p = e.ep ? minmax(e.ep).max * 100 : 0; if ((e.erreicht ?? 1) < 0.999) return { titel: `Trägt nur ${zahl((e.erreicht ?? 0) * 100)} % der Last`, det, dot: "missing", art: "schlecht" }; return p > 0.2 ? { titel: `Verformt sich bleibend (${zahl(p)} %)`, det, dot: "warning", art: "knapp" } : p > 0.002 ? { titel: `Fließt nur wenig (${zahl(p)} %)`, det, dot: "ok", art: "gut" } : { titel: "Bleibt elastisch", det, dot: "ok", art: "gut" }; }
    return sw < 1 ? { titel: `Überlastet: Sicherheit ${zahl(sw)}`, det, dot: "missing", art: "schlecht" } : sw < 1.5 ? { titel: `Knapp: Sicherheit ${zahl(sw)}`, det, dot: "warning", art: "knapp" } : { titel: `Hält rechnerisch: Sicherheit ${sw >= 10 ? "über 10" : zahl(sw)}`, det, dot: "ok", art: "gut" };
  }
  private topoFuer(r: Erg): TopoNetz { if (this.topo?.e !== r.e || this.topo.g !== this.grenzeTopo) this.topo = { e: r.e, g: this.grenzeTopo, n: topoNetz(r.e, this.grenzeTopo) }; return this.topo.n; }
  private felderFuer(r: Erg): Feld[] { return felder(r.e, r.setup, r.mat, this.form, this.zeitBild, this.rest); }
  private weglaenge(r: Erg): { U: Float32Array | undefined; max: number } { const e = r.e, U = e.formen?.[this.form]?.U ?? (this.rest ? e.Urest : e.U); let m = 0; if (U) for (let i = 0; i < U.length; i += 3) m = Math.max(m, Math.hypot(U[i], U[i + 1], U[i + 2])); return { U, max: m }; }
  private faktor(r: Erg, max: number): number {
    if (!(max > 0) || this.weg === "aus") return 0;
    const L = Math.hypot(...[0, 1, 2].map((i) => r.geo.box[1][i] - r.geo.box[0][i]));
    if (r.e.formen) return ((this.weg === "stark" ? 0.16 : 0.08) * L) / max;
    if (this.weg === "echt") return 1;
    const f = ((this.weg === "stark" ? 0.18 : 0.06) * L) / max;
    if (f <= 1) return 1;
    const z = 10 ** Math.floor(Math.log10(f)), q = f / z; return (q >= 5 ? 5 : q >= 2 ? 2 : 1) * z;
  }
  /** Farben, Verformung und Schnitt neu auftragen */
  private zeichne(): void {
    const r = this.zeigt, b = this.bild; if (!r || !b) return;
    const fs = this.felderFuer(r);
    const vor = { festigkeit: "mises", schwingung: "u", knicken: "u", waerme: "T", leichtbau: "form" }[r.setup.studie];
    if (r.setup.studie === "leichtbau" && (this.feldId === "" || this.feldId === "form")) { this.feldId = "form"; this.feld = null; b.zeigeTopo(this.topoFuer(r)); this.legende.hidden = true; this.marken.replaceChildren(); return; }
    b.zeigeTopo(null);
    const f = (this.feld = fs.find((x) => x.id === this.feldId) ?? fs.find((x) => x.id === vor) ?? fs[0] ?? null);
    if (!f) return;
    this.feldId = f.id;
    const ck = `${f.id}|${this.form}|${this.zeitBild}|${this.rest}`; let w = this.feldCache.get(ck); if (!w) { w = f.werte(); this.feldCache.set(ck, w); }
    let { min, max } = minmax(w);
    // Zeitverlauf: über alle Zeitpunkte dieselbe Skala
    if (f.id === "T" && r.e.bilder?.length) for (const x of r.e.bilder) { const q = minmax(x.T); min = Math.min(min, q.min); max = Math.max(max, q.max); }
    if (f.skala === "folge") min = Math.min(0, min);
    if (f.skala === "zweiseitig") { max = Math.max(Math.abs(min), Math.abs(max)); min = -max; }
    let eigen = NaN; try { if (this.maxEigen.trim()) eigen = evalExpr(this.maxEigen, {}); } catch { /* ungültig: automatische Skala */ }
    if (Number.isFinite(eigen) && eigen > 0 && f.skala !== "sicherheit") { max = eigen; if (f.skala === "zweiseitig") min = -eigen; }
    if (!(max > min)) max = min + 1e-9;
    this.skala = { art: f.skala, min, max };
    const { U, max: um } = this.weglaenge(r);
    b.zeigeWerte(w, this.skala); if (!b.bewegt) b.zeigeWeg(U, this.faktor(r, um));
    this.renderLegende(); this.setzeMarken(); this.nachfuehren();
  }
  private renderLegende(): void {
    const f = this.feld, s = this.skala; if (!f) { this.legende.hidden = true; return; }
    const c = farben(s.art), n = c.length, z = h("div", { class: "fem-leg-z" }), b = h("div", { class: "fem-leg-b" });
    for (let i = n - 1; i >= 0; i--) b.append(h("i", { style: `background:${c[i]}` }));
    for (let i = n; i >= 0; i--) z.append(h("span", { text: s.art === "sicherheit" ? (i === n ? "über 10" : zahl(SICHER_STUFEN[i])) : zahl(s.min + ((s.max - s.min) * i) / n) }));
    this.legende.replaceChildren(h("div", { class: "fem-leg-t" }, h("strong", { text: f.name.replace("spannung", "\u00adspannung") }), h("span", { text: f.einheit })), h("div", { class: "fem-leg-k" }, b, z));
    this.legende.hidden = false;
  }
  /** Schilder am Teil: größter Wert (bei der Sicherheit der kleinste) und eigene Messpunkte */
  private setzeMarken(): void {
    const r = this.zeigt, f = this.feld; if (!r || !f) { this.marken.replaceChildren(); return; }
    const w = this.feldCache.get(`${f.id}|${this.form}|${this.zeitBild}|${this.rest}`)!, m = minmax(w), out: HTMLElement[] = [], schild = (k: string, v: number, art: string, weg?: () => void): void => { const d = h("div", { class: `fem-schild ${art}`, "data-k": k }, h("span", { text: `${art === "max" ? "größter Wert " : art === "min" ? "kleinster Wert " : ""}${zahl(v)} ${f.einheit === "relativ" || f.einheit === "fach" ? "" : f.einheit}`.trim() })); if (weg) d.append(knopf("×", weg, { "aria-label": "Messpunkt entfernen" })); out.push(d); };
    if (!r.e.formen) { if (f.skala !== "sicherheit") schild(`n${m.imax}`, m.max, "max"); if (f.skala === "sicherheit" || f.skala === "zweiseitig" || f.skala === "warm") schild(`n${m.imin}`, m.min, "min"); }
    this.sonden.forEach((s, i) => { const v = s.knoten[0] >= 0 ? s.knoten.reduce((a, k, j) => a + s.g[j] * w[k], 0) : NaN; if (Number.isFinite(v)) schild(`s${i}`, v, "sonde", () => { this.sonden.splice(i, 1); this.setzeMarken(); this.nachfuehren(); }); });
    this.marken.replaceChildren(...out);
  }
  /** Schilder an ihre Stelle rücken (nach jedem Bild) */
  nachfuehren(): void {
    const v = this.host.viewer(), b = this.bild; if (!v || !b?.ergebnis || !this.marken.childElementCount) return;
    for (const d of this.marken.children as HTMLCollectionOf<HTMLElement>) {
      const k = d.dataset.k!, i = Number(k.slice(1)), s = this.sonden[i], p: V3 | null = k[0] === "n" ? b.knotenOrt(i) : s ? ([0, 1, 2].map((c) => s.knoten.reduce((a, q, j) => a + s.g[j] * b.knotenOrt(q)[c], 0)) as V3) : null;
      if (!p) continue;
      const q = v.toScreen(p); d.style.transform = `translate(${Math.round(q.x)}px, ${Math.round(q.y)}px)`;
    }
    // Schilder auf der Rückseite blass zeigen, sobald die Ansicht still steht
    clearTimeout(this.hintenUhr);
    this.hintenUhr = window.setTimeout(() => {
      if (!this.bild?.ergebnis) return;
      const r = v.renderer.domElement.getBoundingClientRect();
      for (const d of this.marken.children as HTMLCollectionOf<HTMLElement>) {
        const k = d.dataset.k!, i = Number(k.slice(1)), s = this.sonden[i], p = k[0] === "n" ? b.knotenOrt(i) : s?.p; if (!p) continue;
        const q = v.toScreen(p); d.classList.toggle("hinten", b.verdeckt(r.left + q.x, r.top + q.y, p));
      }
    }, 120);
  }
  /** Antippen in der Ergebnis-Ansicht: Messpunkt setzen */
  private tippe(x: number, y: number): boolean {
    if (this.ansicht !== "ergebnis" || !this.bild?.ergebnis) return false;
    const s = this.bild.sonde(x, y);
    if (s && this.feld) { if (s.knoten[0] < 0) this.host.toast(`Hier im Schnitt: ${zahl(s.wert)} ${this.feld.einheit}`); else { this.sonden.push({ p: s.p, knoten: s.knoten, g: s.g }); if (this.sonden.length > 8) this.sonden.shift(); this.setzeMarken(); this.nachfuehren(); } }
    return true;
  }
  setzeSchnitt(): void { const s = this.schnitt; this.host.viewer()?.setSection(s.achse || null, s.pos, s.um); this.bild?.schneide(); this.host.viewer()?.render(); }
  /** Ergebnis zeigen, falls es noch nicht zu sehen ist; false = es gibt keins */
  private zurAnsicht(): boolean { if (this.ansicht === "teil") this.zeigeErgebnis(); return (this.ansicht as string) === "ergebnis"; }
  /** Knopf „Schnitt“ oben */
  schnittKnopf(): void { if (!this.zurAnsicht()) return; this.schnitt.achse = this.schnitt.achse ? "" : "y"; this.klein = false; this.setzeSchnitt(); this.render(); }
  bewegenKnopf(): void { if (!this.zurAnsicht()) return; this.bewege(); this.render(); }
  netzKnopf(): void { if (!this.zurAnsicht()) return; this.bild!.netz(!this.bild!.netzAn); document.getElementById("btn-fem-netzlinien")?.setAttribute("aria-pressed", String(this.bild!.netzAn)); }
  private bewege(): void {
    const r = this.zeigt, b = this.bild; if (!r || !b) return;
    if (r.e.bilder?.length && r.setup.studie === "waerme" && !this.felderFuer(r).find((x) => x.id === this.feldId && x.id !== "T")) { this.spieleZeit(); return; }
    if (!b.bewegt && this.weg === "aus") this.weg = "deutlich";
    const { U, max } = this.weglaenge(r); if (!b.bewegt) b.zeigeWeg(U, this.faktor(r, max));
    b.bewege(!b.bewegt, !!r.e.formen);
  }
  private spieleZeit(): void {
    if (this.spiel) { this.spiel = clearTimer(this.spiel); return; }
    const n = this.zeigt!.e.bilder!.length; if (this.zeitBild < 0 || this.zeitBild >= n - 1) this.zeitBild = 0;
    this.spiel = window.setInterval(() => { if (!this.zeigt?.e.bilder || this.zeitBild >= n - 1) { this.spiel = clearTimer(this.spiel); this.render(); return; } this.zeitBild++; this.zeichne(); this.zeitAnzeige(); }, 110);
  }
  private zeitAnzeige(): void { const e = this.zeigt?.e, i = this.karte.querySelector<HTMLInputElement>("#fem-zeit"), t = this.karte.querySelector("#fem-zeit-t"); if (!e?.bilder) return; const k = this.zeitBild < 0 ? e.bilder.length - 1 : this.zeitBild; if (i) i.value = String(k); if (t) t.textContent = dauerText(e.bilder[k].t); }

  private renderKarte(r: Erg | null): void {
    const K = this.karte, grip = K.querySelector(".pop-griff");
    queueMicrotask(() => this.raum());
    if (!r) {
      const f = this.fehler;
      if (!this.host.model()) { K.replaceChildren(h("div", { class: "fem-k-kopf" }, h("strong", { text: "Zuerst ein 3D-Teil" })), h("p", { text: "Die FEM-Analyse rechnet mit dem Teil aus dem 3D-CAD. Zeichne eins oder öffne eine Datei." }), h("div", { class: "fem-k-zeile" }, knopf("Teil zeichnen", () => document.getElementById("tab-3d")?.click(), { class: "btn-create" }), knopf("STEP/STL öffnen", () => document.getElementById("btn-3d-import")?.click()))); K.hidden = false; return; }
      if (!f) { K.hidden = true; K.replaceChildren(); return; }
      const teile: HTMLElement[] = [h("div", { class: "fem-k-kopf schlecht" }, h("strong", { text: f.titel }), knopf("×", () => { this.fehler = null; this.render(); }, { class: "w3-pw-x", "aria-label": "Schließen" })), h("p", { text: f.text })];
      if (f.frei?.length) { const x = f.frei[this.freiNr]; teile.push(h("p", { class: "fem-frei", text: freiText(x) })); const nav = h("div", { class: "fem-k-zeile" }); if (f.frei.length > 1) nav.append(knopf(`Nächste Bewegung (${this.freiNr + 1} von ${f.frei.length})`, () => { this.freiNr = (this.freiNr + 1) % f.frei!.length; this.render(); }, { id: "fem-frei-n" })); nav.append(knopf("Lager setzen", () => this.befehl("fem-fest", () => this.lager("fest")), { class: "btn-create" })); teile.push(nav); }
      K.replaceChildren(...(grip ? [grip] : []), ...teile); K.hidden = false; K.classList.remove("klein"); return;
    }
    const e = r.e, st = r.setup.studie, k = this.kurz(r), veraltet = r.key !== this.key(), out: HTMLElement[] = [];
    out.push(h("div", { class: `fem-k-kopf ${veraltet ? "alt" : k.art}` }, h("strong", { text: veraltet ? "Nicht mehr aktuell" : k.titel }), knopf(this.klein ? "+" : "–", () => { this.klein = !this.klein; this.render(); }, { class: "w3-pw-x", id: "fem-klein", "aria-label": this.klein ? "Aufklappen" : "Einklappen", title: this.klein ? "Aufklappen" : "Einklappen" })));
    if (veraltet) out.push(h("p", { class: "fem-warn" }, "Teil oder Angaben haben sich geändert. ", knopf("Neu rechnen", () => this.rechne(), { class: "btn-create", id: "fem-neu" })));
    if (r.vorlaeufig) out.push(h("p", { class: "fem-zw", text: "Erster Zwischenstand. Das Netz wird gerade noch feiner, die Werte ändern sich noch." }));
    const fs = this.felderFuer(r), wahl: [string, string][] = [...(st === "leichtbau" ? [["form", "Vorschlag für die Form"] as [string, string]] : []), ...fs.map((x): [string, string] => [x.id, x.name])];
    const haupt = h("div", { class: "fem-k-body" });
    if (e.formen?.length) {
      const l = h("div", { class: "fem-formen" });
      e.formen.forEach((x, i) => { const b = knopf(st === "knicken" ? `${zahl(x.wert)}-fach` : `${zahl(x.wert)} Hz`, () => { this.form = i; this.feldCache.clear(); const an = this.bild!.bewegt; if (an) this.bild!.bewege(false, true); this.zeichne(); if (an) this.bild!.bewege(true, true); this.render(); }, { "aria-pressed": String(i === this.form), "data-form": String(i) }); l.append(b); });
      haupt.append(h("span", { class: "w3-pw-label", text: st === "knicken" ? "Knickformen (Vielfaches der Last)" : "Eigenfrequenzen" }), l);
      if (st === "schwingung") {
        const x = e.formen[this.form]; if (x) haupt.append(h("p", { class: "w3-pw-note", text: x.wert < 0.5 ? "Freie Bewegung ohne Verformung: Das Teil ist hier nicht festgehalten." : `Entspricht einer Anregung mit ${zahl(x.wert * 60)} Umdrehungen pro Minute.${x.anteil ? ` Bewegte Masse in x ${Math.round(x.anteil[0] * 100)} %, y ${Math.round(x.anteil[1] * 100)} %, z ${Math.round(x.anteil[2] * 100)} %.` : ""}` }));
        const i = h("input", { id: "fem-anreg", inputmode: "decimal", autocomplete: "off", value: this.anregung, placeholder: "z. B. 1500", "aria-label": "Drehzahl der Anregung in U/min" }), t = h("p", { class: "w3-pw-note", id: "fem-anreg-t" });
        const pr = (): void => { let n = NaN; try { n = this.anregung.trim() ? evalExpr(this.anregung, {}) : NaN; } catch { /* unvollständig */ } if (!(n > 0)) { t.textContent = ""; return; } const f = n / 60, na = e.formen!.filter((x) => x.wert > 0.5).sort((a, b) => Math.abs(a.wert - f) - Math.abs(b.wert - f))[0]; if (!na) return; const ab = Math.abs(na.wert - f) / na.wert; t.textContent = `${zahl(f)} Hz. ${ab < 0.2 ? `Achtung: nah an ${zahl(na.wert)} Hz, das Teil kann sich aufschaukeln. Üblich sind mindestens 20 % Abstand.` : `Abstand zur nächsten Eigenfrequenz ${zahl(ab * 100)} %.`}`; t.classList.toggle("fem-rot", ab < 0.2); };
        i.addEventListener("input", () => { this.anregung = i.value; pr(); }); pr();
        haupt.append(h("label", { class: "w3-pw-f" }, h("span", { text: "Motor oder Welle in der Nähe?" }), i, h("span", { class: "fem-einh", text: "U/min" })), t);
      }
    }
    if (wahl.length > 1) { const s = h("select", { id: "fem-feld" }); for (const [a, b] of wahl) s.append(h("option", { value: a, text: b })); s.value = this.feldId; s.addEventListener("change", () => { this.feldId = s.value; this.maxEigen = ""; this.zeichne(); this.render(); }); haupt.append(h("label", { class: "w3-bw-sel" }, h("span", { text: "Anzeigen" }), s)); }
    if (this.feld) haupt.append(h("p", { class: "w3-pw-note", text: this.feld.hilfe }));
    if (st === "leichtbau") {
      const g = h("input", { id: "fem-topo-g", type: "range", min: "0.2", max: "0.8", step: "0.05", value: String(this.grenzeTopo), "aria-label": "Wie viel stehen bleibt" }); g.addEventListener("change", () => { this.grenzeTopo = Number(g.value); this.zeichne(); this.render(); });
      const n = this.topoFuer(r), v0 = r.geo.koerper.reduce((a, x) => a + x.volumen, 0);
      haupt.append(h("label", { class: "w3-bw-sel" }, h("span", { text: "Mehr oder weniger stehen lassen" }), g), h("p", { class: "w3-pw-note", text: `${zahl(n.volumen / 1000)} von ${zahl(v0 / 1000)} cm³ bleiben.` }), knopf("Form als STL speichern", () => this.host.download(`${this.host.titel()}-leichtbau.stl`, new Blob([stl(n) as BlobPart], { type: "model/stl" })), { id: "fem-stl" }));
    }
    if (e.bilder?.length && this.feldId === "T") {
      const i = h("input", { id: "fem-zeit", type: "range", min: "0", max: String(e.bilder.length - 1), step: "1", value: String(this.zeitBild < 0 ? e.bilder.length - 1 : this.zeitBild), "aria-label": "Zeitpunkt" }); i.addEventListener("input", () => { this.spiel = clearTimer(this.spiel); this.zeitBild = Number(i.value); this.zeichne(); this.zeitAnzeige(); });
      haupt.append(h("label", { class: "w3-bw-sel" }, h("span", {}, "Zeitpunkt: ", h("b", { id: "fem-zeit-t", text: dauerText(e.bilder[this.zeitBild < 0 ? e.bilder.length - 1 : this.zeitBild].t) })), i), verlauf(e.verlauf ?? []));
    }
    const zeigtWeg = !!this.weglaenge(r).U && this.feldId !== "form";
    if (zeigtWeg) {
      const f = this.faktor(r, this.weglaenge(r).max), s = h("select", { id: "fem-weg" }); for (const [a, b] of [["aus", "nicht zeigen"], ...(e.formen ? [] : [["echt", "in echter Größe"]]), ["deutlich", "gut sichtbar"], ["stark", "stark übertrieben"]]) s.append(h("option", { value: a, text: b })); s.value = this.weg; s.addEventListener("change", () => { this.weg = s.value as typeof this.weg; const an = this.bild!.bewegt; if (an) this.bild!.bewege(false, false); this.zeichne(); this.render(); });
      haupt.append(h("div", { class: "fem-k-zeile" }, h("label", { class: "w3-bw-sel" }, h("span", { text: `Verformung${!e.formen && f > 1 ? ` (${zahl(f)}-fach vergrößert)` : ""}` }), s), knopf(this.bild!.bewegt ? "Anhalten" : "Bewegen", () => { this.bewege(); this.render(); }, { id: "fem-bewegen" })));
    } else if (e.bilder?.length && this.feldId === "T") haupt.append(h("div", { class: "fem-k-zeile" }, knopf(this.spiel ? "Anhalten" : "Abspielen", () => { this.bewege(); this.render(); }, { id: "fem-bewegen" })));
    if (e.Urest) haupt.append(this.haken("fem-rest", "nach dem Entlasten (was bleibt)", this.rest, (v) => { this.rest = v; this.feldCache.clear(); this.zeichne(); }));
    {
      const a = h("select", { id: "fem-schnitt" }); for (const [x, t] of [["", "ohne"], ["x", "quer zu x"], ["y", "quer zu y"], ["z", "quer zu z"]]) a.append(h("option", { value: x, text: t })); a.value = this.schnitt.achse; a.addEventListener("change", () => { this.schnitt.achse = a.value as ""; this.setzeSchnitt(); this.render(); });
      const z = h("div", { class: "fem-k-zeile" }, h("label", { class: "w3-bw-sel" }, h("span", { text: "Schnitt" }), a));
      if (this.schnitt.achse) { const p = h("input", { id: "fem-schnitt-p", type: "range", min: "2", max: "98", value: String(this.schnitt.pos * 100), "aria-label": "Lage vom Schnitt" }); p.addEventListener("input", () => { this.schnitt.pos = Number(p.value) / 100; this.setzeSchnitt(); }); z.append(p, knopf("⇄", () => { this.schnitt.um = !this.schnitt.um; this.setzeSchnitt(); }, { title: "Andere Seite zeigen", "aria-label": "Andere Seite zeigen" })); }
      haupt.append(z);
    }
    if (this.feld && this.feld.skala !== "sicherheit" && !e.formen) { const i = h("input", { id: "fem-max", inputmode: "decimal", autocomplete: "off", value: this.maxEigen, placeholder: "automatisch", "aria-label": "Farbskala bis" }); i.addEventListener("change", () => { this.maxEigen = i.value; this.zeichne(); }); haupt.append(h("label", { class: "w3-pw-f" }, h("span", { text: "Farben bis" }), i, h("span", { class: "fem-einh", text: this.feld.einheit }))); }
    if (this.feld) haupt.append(h("p", { class: "w3-pw-note", text: "Teil antippen: Wert an dieser Stelle." }));
    haupt.append(...this.hinweise(r), this.genau(r));
    if (e.auflager?.length) {
      const d = h("details", { class: "fem-det" }, h("summary", { text: "Kräfte, mit denen die Lager halten" })), t = h("table", {}, h("tr", {}, ...["Lager", "Fx", "Fy", "Fz", "gesamt"].map((x) => h("th", { text: x }))));
      for (const a of e.auflager) { const l = r.setup.lager[a.id - 1]; t.append(h("tr", {}, h("td", { text: l ? LAGER[l.art].name : "Kontakt" }), ...[...a.F, Math.hypot(...a.F)].map((x) => h("td", { text: `${zahl(Math.abs(x) < 1e-3 * Math.hypot(...a.F) ? 0 : x)} N` })))); }
      d.append(t); haupt.append(d);
    }
    haupt.append(h("div", { class: "fem-k-zeile" }, knopf("Zurück zum Teil", () => this.zeigeTeil(), { id: "fem-zurueck" }), ...(r.vorlaeufig ? [] : [knopf("Bericht (PDF)", () => void this.bericht(), { id: "fem-bericht", class: "btn-create" })])));
    const offen = !!K.querySelector<HTMLDetailsElement>("details.fem-genau")?.open, oben = K.scrollTop;
    if (!this.klein) out.push(haupt);
    K.classList.toggle("klein", this.klein);
    K.replaceChildren(...(grip ? [grip] : []), ...out); K.hidden = false; if (offen) K.querySelector<HTMLDetailsElement>("details.fem-genau")!.open = true; K.scrollTop = oben;
  }
  /** Teil neben die Karte rücken (am Handy darüber) */
  private raum(): void {
    const v = this.host.viewer(); if (!v) return;
    const K = this.karte, an = this.aktiv && !K.hidden && this.ansicht === "ergebnis", m = window.matchMedia("(max-width: 759px)").matches && document.documentElement.classList.contains("m");
    if (!an) v.setRaum(0, 0); else if (m) { const a = K.getBoundingClientRect(), b = this.host.view.getBoundingClientRect(); v.setRaum(0, Math.max(0, Math.round(b.bottom - a.top)), 60); } else v.setRaum(this.klein ? 0 : K.offsetWidth + 10, 0, 110);
  }
  private anregung = "";
  /** Was man zum Ergebnis wissen muss */
  private hinweisTexte(r: Erg): string[] {
    const e = r.e, st = r.setup.studie, out: string[] = [];
    if (r.vorlaeufig) return out;
    if (((st === "festigkeit" && !r.setup.opt.fliessen) || (st === "waerme" && e.S)) && spitze(e)) { const w = e.S ? abseits(r, felder(e, r.setup, r.mat).find((x) => x.id === "mises")!.werte(), true) : null; out.push(`Am größten Wert steigt die Spannung mit jedem feineren Netz weiter. Das passiert an scharfen Innenkanten und am Rand von Einspannungen: Dort hat die Rechnung keinen festen Endwert.${w !== null ? ` Abseits dieser Stelle sind es höchstens ${zahl(w)} MPa.` : ""} Für einen echten Wert dort im 3D-CAD einen Radius anlegen.`); }
    if (st === "festigkeit" && !r.setup.opt.fliessen && e.S) { const s = felder(e, r.setup, r.mat).find((x) => x.id === "sicher"); if (s && minmax(s.werte()).min < 1 && !spitze(e)) out.push("Über der Streckgrenze rechnet diese Einstellung so weiter, als bliebe das Material elastisch. Mit „Fließen“ (Einstellungen) siehst du, was wirklich bleibt."); }
    if (st === "festigkeit" && !r.setup.opt.grosseVerformung && e.U) { const L = Math.hypot(...[0, 1, 2].map((i) => r.geo.box[1][i] - r.geo.box[0][i])); let u = 0; for (let i = 0; i < e.U.length; i += 3) u = Math.max(u, Math.hypot(e.U[i], e.U[i + 1], e.U[i + 2])); if (u > 0.03 * L) out.push("Das Teil verformt sich stark. „Große Verformung“ (Einstellungen) einschalten, dann stimmt das Ergebnis auch dafür."); }
    if (e.meldung === "konvergenz" || (e.erreicht !== undefined && e.erreicht < 0.999)) out.push(`Die Rechnung kam nur bis ${zahl((e.erreicht ?? 0) * 100)} % der Last. Darüber findet das Teil kein Gleichgewicht mehr: Es fließt durch, kippt oder knickt.`);
    if (st === "leichtbau") out.push("Das ist ein Formvorschlag, kein fertiges Bauteil. Nachbauen und danach unter „Festigkeit“ prüfen.");
    if (r.mat.some((m) => m && /gedruckt/.test(m.name))) out.push("3D-Druck ist quer zu den Schichten deutlich schwächer. Die Rechnung nimmt überall gleiches Material an.");
    return out;
  }
  private hinweise(r: Erg): HTMLElement[] { return this.hinweisTexte(r).map((t) => h("p", { class: "fem-warn", text: t })); }
  private genau(r: Erg): HTMLElement {
    const e = r.e, d = h("details", { class: "fem-det fem-genau" }, h("summary", { text: this.genauText(r) })), s = e.genau?.stufen ?? [];
    if (s.length > 1) { const w = r.setup.studie === "waerme" && !e.S, t = h("table", {}, h("tr", {}, ...["Netz", "Punkte", w ? "größte Temperatur" : "größte Spannung", ...(w ? [] : ["Verformung"])].map((x) => h("th", { text: x })))); s.forEach((x, i) => t.append(h("tr", {}, h("td", { text: `${i + 1}.` }), h("td", { text: x.knoten.toLocaleString("de-DE") }), h("td", { text: `${zahl(x.smax)} ${w ? "°C" : "MPa"}` }), ...(w ? [] : [h("td", { text: `${zahl(x.umax)} mm` })])))); d.append(t); }
    d.append(h("p", { class: "w3-pw-note", text: `${e.knoten.toLocaleString("de-DE")} Punkte, ${e.elemente.toLocaleString("de-DE")} Elemente, ${zahl((e.ms.netz + e.ms.rechnen) / 1000)} s auf deinem Gerät gerechnet.` }), h("p", { class: "w3-pw-note", text: "Das Ergebnis gilt für die Lager, Lasten und Werkstoffwerte, die du eingetragen hast. Für sicherheitsrelevante Teile braucht es zusätzlich den Nachweis durch eine Fachperson." }));
    return d;
  }
  private genauText(r: Erg): string { const g = r.e.genau, f = g?.fehler; if (f === undefined || !Number.isFinite(f)) return "Netz und Rechenzeit"; return `Geschätzter Netzfehler im Mittel ${zahl(Math.max(0.1, f * 100))} %`; }

  async bericht(): Promise<void> {
    const r = this.ergs.get(this.studie), v = this.host.viewer(); if (!r || !v) return;
    if (this.ansicht !== "ergebnis") { this.ansicht = "ergebnis"; this.render(); }
    try {
      const { femBericht } = await import("./bericht");
      const s = this.setup, k = this.kurz(r);
      const zeilen: [string, string][] = [], mats = [...new Set(r.mat.map((m) => m?.name ?? ""))];
      zeilen.push(["Studie", STUDIEN.find((x) => x.id === r.setup.studie)!.name], ["Werkstoff", mats.join(", ")]);
      if (r.setup.studie !== "waerme" || s.opt.waermespannung) for (const l of r.setup.lager) if (!l.aus) zeilen.push(["Lager", `${LAGER[l.art].name}: ${this.ortText(l.orte)}${this.lagerText(l)}`]);
      for (const l of r.setup.lasten) if (!l.aus && passt(r.setup.studie, l.art)) zeilen.push([LASTEN[l.art].waerme ? "Wärme" : "Last", `${LASTEN[l.art].name}: ${l.wert} ${LASTEN[l.art].einheit}${l.richtung && l.richtung !== "normal" ? `, Richtung ${l.richtung === "frei" ? (l.vektor ?? []).join(" | ") : l.richtung}` : ""}${LASTEN[l.art].ganz ? "" : `, ${this.ortText(l.orte)}`}`]);
      zeilen.push(["Einstellungen", this.optText(r.setup)], ["Netz", `${r.e.knoten.toLocaleString("de-DE")} Punkte, ${r.e.elemente.toLocaleString("de-DE")} Elemente mit quadratischem Ansatz. ${this.genauText(r)}`]);
      const erg: [string, string][] = [["Ergebnis", `${k.titel}${k.det ? ` (${k.det})` : ""}`]];
      if (r.e.formen) r.e.formen.forEach((x, i) => erg.push([`Form ${i + 1}`, r.setup.studie === "knicken" ? `${zahl(x.wert)}-fache Last` : `${zahl(x.wert)} Hz`]));
      else for (const f of felder(r.e, r.setup, r.mat).filter((x) => ["mises", "sicher", "dauer", "u", "s1", "s3", "T", "q", "ep"].includes(x.id))) { const m = minmax(f.werte()); erg.push([f.name, f.skala === "sicherheit" ? `mindestens ${zahl(m.min)}` : f.skala === "folge" ? `höchstens ${zahl(m.max)} ${f.einheit}` : `${zahl(m.min)} bis ${zahl(m.max)} ${f.einheit}`]); }
      for (const a of r.e.auflager ?? []) { const l = r.setup.lager[a.id - 1]; if (l) erg.push([`Kraft im Lager (${LAGER[l.art].name})`, a.F.map((x, i) => `${"xyz"[i]} ${zahl(Math.abs(x) < 1e-3 * Math.hypot(...a.F) ? 0 : x)} N`).join(", ")]); }
      const blob = await femBericht({ titel: this.host.titel(), bild: v.bild(1540, 1100), legende: this.feld ? { name: this.feld.name, einheit: this.feld.einheit, farben: farben(this.skala.art), werte: Array.from({ length: farben(this.skala.art).length + 1 }, (_, i) => (this.skala.art === "sicherheit" ? (i === 6 ? "über 10" : zahl(SICHER_STUFEN[i])) : zahl(this.skala.min + ((this.skala.max - this.skala.min) * i) / farben(this.skala.art).length))) } : null, angaben: zeilen, ergebnis: erg, hinweise: this.hinweisTexte(r), veraltet: r.key !== this.key() });
      this.host.download(`${this.host.titel()}-fem-bericht.pdf`, blob);
    } catch (e) { this.host.toast(e instanceof Error ? e.message : String(e), "error"); }
  }
  /** Schritt für die Erklärung rechts */
  schritt(): string {
    const s = this.setup, m = findeWerkstoff(s.werkstoff, s.eigen);
    if (this.ansicht === "ergebnis") return "fem-s-ergebnis";
    if (!m) return "fem-s-werkstoff";
    if ((s.studie !== "waerme" && s.studie !== "schwingung") && !s.lager.length) return "fem-s-lager";
    if (s.studie !== "schwingung" && !s.lasten.some((l) => passt(s.studie, l.art))) return "fem-s-last";
    return "fem-s-rechnen";
  }
  /** Für Tests: Zustand in Zahlen */
  get zustand(): { rechnet: boolean; bereit: boolean; fehlt: string[]; fehler: string; ergebnis: { knoten: number; smax: number; umax: number; vorlaeufig: boolean; formen: number[]; Tmax: number } | null } {
    const r = this.ergs.get(this.studie), e = r?.e; let s = 0, u = 0;
    if (e?.S && e.U) { const f = felder(e, r!.setup, r!.mat); s = minmax(f.find((x) => x.id === "mises")!.werte()).max; u = minmax(f.find((x) => x.id === "u")!.werte()).max; }
    return { rechnet: !!this.job, bereit: this.host.fertig() && !!this.geo && !this.geoLaeuft && this.geoKey === this.host.formKey(), fehlt: this.bereit()?.fehlt.map((x) => x.text) ?? [], fehler: this.fehler?.titel ?? "", ergebnis: e ? { knoten: e.knoten, smax: s, umax: u, vorlaeufig: r!.vorlaeufig, formen: e.formen?.map((x) => x.wert) ?? [], Tmax: e.T ? minmax(e.T).max : NaN } : null };
  }
}

const clearTimer = (t: number): number => { if (t) clearInterval(t); return 0; };
const einheit = (v: V3): V3 | null => { const l = Math.hypot(...v); return l > 0 ? [v[0] / l, v[1] / l, v[2] / l] : null; };
function abstand(p: V3, a: V3, b: V3): number { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, t = l > 0 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / l)) : 0; return Math.hypot(a[0] + t * d[0] - p[0], a[1] + t * d[1] - p[1], a[2] + t * d[2] - p[2]); }
/** Fläche, auf der der Punkt liegt und deren Richtung passt */
function naechsteFlaeche(g: GeoAntwort, p: V3, n: V3, tol: number): number | null {
  let best = tol, tag: number | null = null;
  for (const k of g.koerper) for (let t = 0; t < k.tag.length; t++) {
    const [A, B, C] = [0, 1, 2].map((c) => { const i = 3 * k.tri[3 * t + c]; return [k.pos[i], k.pos[i + 1], k.pos[i + 2]] as V3; });
    if (Math.min(A[0], B[0], C[0]) - p[0] > best || p[0] - Math.max(A[0], B[0], C[0]) > best || Math.min(A[1], B[1], C[1]) - p[1] > best || p[1] - Math.max(A[1], B[1], C[1]) > best || Math.min(A[2], B[2], C[2]) - p[2] > best || p[2] - Math.max(A[2], B[2], C[2]) > best) continue;
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...N); if (!(l > 0)) continue;
    if ((N[0] * n[0] + N[1] * n[1] + N[2] * n[2]) / l < 0.8) continue;
    const w = [p[0] - A[0], p[1] - A[1], p[2] - A[2]], h0 = (w[0] * N[0] + w[1] * N[1] + w[2] * N[2]) / l, uu = dot(u, u), uv = dot(u, v), vv = dot(v, v), wu = dot(w, u), wv = dot(w, v), D = uv * uv - uu * vv, s = (uv * wv - vv * wu) / D, q = (uv * wu - uu * wv) / D;
    const d = s >= 0 && q >= 0 && s + q <= 1 ? Math.abs(h0) : Math.min(abstand(p, A, B), abstand(p, B, C), abstand(p, C, A));
    if (d < best) { best = d; tag = k.tag[t]; }
  }
  return tag;
}
const dot = (a: number[], b: number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/**
 * kleinster (gross = größter) Wert abseits der Linien, an denen die Spannung rechnerisch keine Grenze hat: scharfe Innenkanten
 * und der Rand von Lagern. Gibt es dort keine solche Linie, kommt null zurück und der größte Wert zählt.
 */
function abseits(r: { e: KernErgebnis; gelagert: number[]; geo: GeoAntwort }, w: Float32Array, gross = false): number | null {
  const e = r.e, X = e.X, o = e.genau?.ort; if (!o) return null;
  const P = (k: number): V3 => [X[3 * k], X[3 * k + 1], X[3 * k + 2]], minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], kreuz = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  let L = 0; for (let c = 0; c < 3; c++) { let a = Infinity, b = -Infinity; for (let i = c; i < X.length; i += 3) { a = Math.min(a, X[i]); b = Math.max(b, X[i]); } L = Math.hypot(L, b - a); }
  const kante = new Map<number, { t: number; n: V3; m: V3 }>(), linie: V3[] = [], halt = new Set(r.gelagert), R = 0.035 * L, mehrere = r.geo.koerper.length > 1, stoss: { p: V3; k: number }[] = [];
  for (let t = 0; t < e.triTag.length; t++) {
    const k = [0, 1, 2].map((i) => P(e.tri[6 * t + i])), n = kreuz(minus(k[1], k[0]), minus(k[2], k[0])), l = Math.hypot(...n) || 1, N: V3 = [n[0] / l, n[1] / l, n[2] / l], m: V3 = [0, 1, 2].map((c) => (k[0][c] + k[1][c] + k[2][c]) / 3) as V3;
    for (let q = 3; q < 6; q++) {
      const key = e.tri[6 * t + q], a = kante.get(key);
      if (!a) { kante.set(key, { t: e.triTag[t], n: N, m }); continue; }
      if (a.t === e.triTag[t]) continue;
      // Innenkante: Die Nachbarfläche steigt über die eigene hinaus
      const c = dot(N, a.n), innen = dot(minus(m, a.m), a.n) > 0 && c < 0.9;
      if (mehrere && c < 0.9) stoss.push({ p: P(key), k: r.geo.flaechen[a.t]?.koerper ?? 0 });
      if (innen || ((halt.has(a.t) || halt.has(e.triTag[t])) && c < 0.9)) linie.push(P(key));
    }
  }
  // mehrere Körper: Kanten, die an einem anderen Körper anstehen, wirken wie Innenkanten
  if (stoss.length) for (const q of stoss) { let an = false; for (let t = 0; t < e.triTag.length && !an; t++) if (r.geo.flaechen[e.triTag[t]]?.koerper !== q.k) { const a = P(e.tri[6 * t]), b = P(e.tri[6 * t + 1]), c = P(e.tri[6 * t + 2]); if (Math.min(a[0], b[0], c[0]) - q.p[0] < 1e-3 * L && q.p[0] - Math.max(a[0], b[0], c[0]) < 1e-3 * L && Math.min(a[1], b[1], c[1]) - q.p[1] < 1e-3 * L && q.p[1] - Math.max(a[1], b[1], c[1]) < 1e-3 * L && Math.min(a[2], b[2], c[2]) - q.p[2] < 1e-3 * L && q.p[2] - Math.max(a[2], b[2], c[2]) < 1e-3 * L) an = true; } if (an) linie.push(q.p); }
  const nah = (p: V3): boolean => linie.some((q) => Math.abs(q[0] - p[0]) < R && Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < R);
  if (!nah(o)) return null;
  const oberflaeche = new Set(e.tri); let v = gross ? -Infinity : Infinity;
  for (const i of oberflaeche) { if (gross ? w[i] <= v : w[i] >= v) continue; if (!nah(P(i))) v = w[i]; }
  return Number.isFinite(v) ? v : null;
}
function freiText(f: Frei): string {
  const n = (v: V3): string => { const l = Math.hypot(...v), i = v.findIndex((x) => Math.abs(x) > 0.97 * l); return i < 0 ? "schräg" : "xyz"[i]; };
  const d = Math.hypot(...f.drehung), s = Math.hypot(...f.schub);
  return d > 1e-6 * (s || 1) && d > 1e-9 ? `Es kann sich noch drehen${n(f.drehung) === "schräg" ? "" : ` (um eine Achse in Richtung ${n(f.drehung)})`}.` : `Es kann noch rutschen${n(f.schub) === "schräg" ? " (schräg)" : ` (in Richtung ${n(f.schub)})`}.`;
}
/** kleine Kurve: kleinste und größte Temperatur über der Zeit */
function verlauf(v: number[]): HTMLElement {
  const n = Math.floor(v.length / 3), B = 250, H = 64, box = h("div", { class: "fem-kurve" }); if (n < 2) return box;
  let a = Infinity, b = -Infinity; for (let i = 0; i < n; i++) { a = Math.min(a, v[3 * i + 1]); b = Math.max(b, v[3 * i + 2]); }
  const x = (i: number): string => ((v[3 * i] / v[3 * (n - 1)]) * (B - 6) + 3).toFixed(1), y = (t: number): string => (H - 5 - ((t - a) / (b - a || 1)) * (H - 10)).toFixed(1), p = (c: number): string => Array.from({ length: n }, (_, i) => `${x(i)},${y(v[3 * i + c])}`).join(" ");
  box.innerHTML = `<svg viewBox="0 0 ${B} ${H}" role="img" aria-label="Temperatur über der Zeit"><polyline points="${p(1)}" fill="none" stroke="#4aa3ff" stroke-width="2"/><polyline points="${p(2)}" fill="none" stroke="#ff7a5a" stroke-width="2"/></svg>`;
  box.append(h("span", { text: `wärmste Stelle ${zahl(v[3 * n - 1])} °C, kälteste ${zahl(v[3 * n - 2])} °C am Ende` }));
  return box;
}
