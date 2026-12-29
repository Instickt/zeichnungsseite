/**
 * Smart Assistent: „Was baust du?“ → Höhen → Weg je Innengerät (vorgeschlagen, grob nachgezogen oder Durchbruch angetippt) →
 * Höhensprung → was läuft mit → fertig. Gezeichnet wird erst am Ende, als ein Rückgängig-Schritt.
 */
import { svgEl } from "../canvas";
import { sized, sizes } from "../klima/presets";
import type { Point, Viewport } from "../viewport";
import { wallBodies } from "./building";
import type { PlanEditor } from "./editor";
import { bitsOf, hitsRoof, profile, slopesOf, underRoof } from "./roof";
import { activeLevel, hasLevels, levelOfElement } from "./levels";
import { PIPE_KIND } from "./elements";
import { type Device, type PipeKind } from "./model";
import { INDOOR, nearestOn, onDevice } from "./network";
import { DAIKIN_VRV4, GAP, percent, ratioOf } from "./vrv";
import { setupLock } from "./planLock";
import { sideView } from "./smartSlope";
import { angleOf, buildSmart, cutAt, runOf, lengthOf, trunkOf, vrvBranch, vrvOf, wayLength, type SmartPlan, type SmartWay } from "./smartBuild";
import { crossingAt, holesOf, smartRoute } from "./smartRoute";
import { indoorsAt, nameOfDevice, OUTDOOR } from "./trunk";
import { parsePlanLength } from "./units";

export interface SmartEnv {
  host: HTMLElement; editor: PlanEditor; viewport: () => Viewport;
  toast: (t: string, k?: "info" | "error") => void;
  render: () => void; renderOver: () => void;
  /** Werkzeug an (false = gerade nicht erlaubt) bzw. zurück zur Auswahl */
  start: () => boolean; stop: () => void;
  /** Geräteliste öffnen */
  devices: () => void;
  /** Länge in mm als Text */
  len: (mm: number) => string;
  /** Ausschnitt zeigen, `bottom`/`left` px bleiben frei für das Fenster */
  show: (a: Point, b: Point, bottom: number, left: number) => void;
  open3d: () => void; check: () => void; isTouch: () => boolean;
  /** Kleines Menü an der Maus (Gerät einstellen) offen? */
  menuOpen: () => boolean;
  /** Freihand: gewählte Leitungsart, Anschluss an einem Strichende, Abstand zur Wand, Plan festhalten */
  kind: () => PipeKind; end: (w: Point) => StrokeEnd; clear: () => number; hold: (on: "locked" | "open" | null) => void;
}
/** Anschluss am Ende eines Strichs; `height` über der eigenen Ebene (mm), `other` = Name der anderen Ebene */
export interface StrokeEnd { p: Point; device?: Device; join?: { id: string; atStart: boolean }; other?: string; height?: number | null }
type Kind = "single" | "multi" | "vrv" | "free";
type Step = "free" | "kind" | "wait" | "out" | "heights" | "system" | "way" | "jump" | "slope" | "extra" | "done";
const h = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...c: (Node | string)[]) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) if (k === "text") e.textContent = v; else e.setAttribute(k, v); e.append(...c); return e; };
const PIC = (b: string) => `<svg viewBox="0 0 96 48" aria-hidden="true" fill="none" stroke-linejoin="round" stroke-linecap="round"><rect x="3" y="15" width="16" height="18" rx="3" stroke="#cfd6de" stroke-width="2"/><circle cx="11" cy="24" r="4.500" stroke="#cfd6de" stroke-width="1.500"/>${b}</svg>`;
const IG = (y: number) => `<rect x="76" y="${y - 4}" width="17" height="8" rx="2" fill="#e9eef5"/>`;
const KINDS: [Kind, string, string, string][] = [
  ["single", "Single-Split", "Ein Außengerät, ein Innengerät", PIC(`<path d="M20 24H75" stroke="#4aa3ff" stroke-width="3"/>${IG(24)}`)],
  ["multi", "Multisplit", "Jedes Innengerät hat seine eigene Leitung", PIC(`<path d="M20 20H46V9H75" stroke="#4aa3ff" stroke-width="3"/><path d="M20 24H75" stroke="#ff9f43" stroke-width="3"/><path d="M20 28H46V39H75" stroke="#c58bff" stroke-width="3"/>${IG(9)}${IG(24)}${IG(39)}`)],
  ["vrv", "VRV", "Hauptstrang, von dem jedes Innengerät abgeht", PIC(`<path d="M20 24H46" stroke="#4aa3ff" stroke-width="6"/><path d="M46 24H75M46 24V9H75M60 24V39H75" stroke="#4aa3ff" stroke-width="3"/><circle cx="46" cy="24" r="4" fill="#5fd068"/><circle cx="60" cy="24" r="4" fill="#5fd068"/>${IG(9)}${IG(24)}${IG(39)}`)],
];
const COLORS = ["#4aa3ff", "#ff9f43", "#c58bff", "#5fd0c0", "#ff7a90"];
const CLEAR = 90;
const d2 = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function setupSmart(env: SmartEnv) {
  const { editor } = env;
  let step: Step | null = null, kind: Kind = "single", out: Device | null = null, queue: Device[] = [], at = 0;
  /** so viele freie Innengeräte sollen es sein, bevor es nach dem Setzen weitergeht */
  let want = 1, timer = 0, seen = 0;
  let ways: SmartWay[] = [], cur: SmartWay | null = null, outHeight: number | null = null;
  const heights = new Map<string, number | null>(), extra = { cond: true, elec: true, duct: false };
  let vrv: NonNullable<SmartPlan["vrv"]> = { series: DAIKIN_VRV4, hp: null, index: {} };
  let stroke: Point[] | undefined, through: Point | undefined, alone = false, path: Point[] | null = null, drag = false, where = { page: "", level: "" }, view = "";
  // Freihand
  let tellJump = (): void => {};
  let ends: [StrokeEnd, StrokeEnd] | null = null, raw: Point[] = [], live = 0, typed: number | null = null;
  const mini = h("div", { class: "pl-free-mini", id: "pl-free-mini", "aria-hidden": "true" });
  mini.hidden = true;
  const setLock = setupLock(env.host, "pl-free-lock", (on) => env.hold(on), env.isTouch);
  const pop = h("div", { class: "pl-bld-pop pl-detect-pop pl-smart-pop", id: "pl-smart-pop", role: "dialog", "aria-label": "Smart Assistent" });
  pop.hidden = true;
  env.host.append(pop, mini);

  const devs = () => editor.page.elements.filter((e): e is Device => e.type === "device" && levelOfElement(editor.page, e).id === activeLevel(editor.page).id);
  const outs = () => devs().filter((d) => OUTDOOR.includes(d.kind));
  const free = () => { const done = new Set(editor.page.elements.flatMap((e) => (e.type === "device" && OUTDOOR.includes(e.kind) ? indoorsAt(editor.page, e).map((d) => d.id) : []))); return devs().filter((d) => INDOOR.includes(d.kind) && !done.has(d.id)); };
  const name = (d: Device) => { const same = devs().filter((x) => nameOfDevice(x) === nameOfDevice(d)); return same.length > 1 ? `${nameOfDevice(d)} ${same.indexOf(d) + 1}` : nameOfDevice(d); };
  /** Wände der Ebene; Fenster und Türen zählen dort als Hindernis, wo die Leitung in ihrer Höhe daran vorbeikommt (Höhe offen: 1,20 m) */
  const walls = (z: number | null = null) => {
    const lv = activeLevel(editor.page), run = z ?? (ways.length && !alone ? ways[0].height : queue[at] && heights.get(queue[at].id)) ?? 1200;
    const base = wallBodies(editor.page, lv.height + 5, lv.id), at2 = wallBodies(editor.page, lv.height + run, lv.id), key = (w: { P: Point[] }) => JSON.stringify(w.P);
    const holes = new Map(at2.map((w) => [key(w), w.holes])); return base.map((w) => ({ ...w, holes: holes.get(key(w)) ?? [] }));
  };
  const btn = (id: string, text: string, fn: () => void, primary = false) => { const b = h("button", { type: "button", id, text, ...(primary ? { class: "primary" } : {}) }); b.addEventListener("click", fn); return b; };
  const row = (...b: Node[]) => h("div", { class: "pl-bld-pop-actions" }, ...b);
  const help = (text: string, id = "") => h("p", { class: "pl-bld-pop-help", text, ...(id ? { id } : {}) });
  const sum = (text: string) => h("p", { class: "pl-detect-sum", id: "pl-smart-sum", text });
  const paint = (s: Step, ...c: Node[]) => { step = s; pop.dataset.state = s; pop.style.translate = ""; pop.replaceChildren(...c); pop.hidden = false; env.render(); };
  const planNow = (): SmartPlan => kind === "free" ? { out: ends![1].device?.id ?? "", height: outHeight, ways: [cur!], twin: true, ...extra, pipe: env.kind(), solo: !double(), second: joined().second, ...(ends![0].join ? { join: ends![0].join } : {}), ...(hasLevels(editor.page) ? { level: activeLevel(editor.page).id } : {}) } : ({ out: out!.id, height: outHeight, ways: cur ? [...ways, cur] : ways, twin: sizes().twin, ...extra, ...(kind === "vrv" ? { vrv, duct: false } : {}), ...(hasLevels(editor.page) ? { level: activeLevel(editor.page).id } : {}) });

  /** Doppelleitung: beide Kältemittelrohre in einem Zug */
  const double = () => env.kind() === "kaelte-saug" && sizes().twin;
  /** Was an der Leitung schon mitläuft, an der es weitergeht */
  const joined = () => { const j = ends?.[0].join, e = j && editor.findElement(j.id), B = e && e.type === "pipe" && e.bundle ? editor.page.elements.filter((x) => (x.type === "pipe" || x.type === "duct") && x !== e && x.bundle === e.bundle) : []; const has = (k: PipeKind) => B.some((x) => x.type === "pipe" && x.kind === k); return { cond: has("kondensat"), elec: has("elektro"), duct: B.some((x) => x.type === "duct"), second: B.some((x) => x.type === "pipe" && x.kind.startsWith("kaelte")) }; };
  /** Freihand: mit dem Finger ziehen, daraus wird ein sauberer Weg */
  function startFree(): void {
    kind = "free"; if (step) reset(); kind = "free";
    if (!env.start()) return;
    where = { page: editor.page.id, level: activeLevel(editor.page).id };
    ways = []; cur = null; ends = null; raw = []; at = 0; out = null; queue = []; heights.clear();
    setLock("locked"); askFree();
  }
  function askFree(): void {
    cur = null; ends = null; raw = []; heights.clear(); typed = null;
    paint("free", h("h4", { text: `Freihand: ${double() ? "Doppelleitung" : PIPE_KIND[env.kind()].label}` }), help(`Zieh ${env.isTouch() ? "mit dem Finger" : "mit gedrückter Maus"} grob, wo die Leitung laufen soll. Fang am Gerät an oder am Ende einer Leitung.`), btn("pl-smart-cancel", "Abbrechen", cancel));
  }
  const zOf = (e: StrokeEnd): number | null => (e.device ? e.device.mountHeight : e.height ?? null);
  /** aus dem Strich ein sauberer Weg entlang der Wände; null = zu kurz oder kein Weg */
  function clean(P: Point[]): { points: Point[]; ends: [StrokeEnd, StrokeEnd] } | null {
    let a = env.end(P[0]), b = env.end(P[P.length - 1]), S = P;
    // weitergezeichnet wird vom Ende der vorhandenen Leitung aus, sonst vom Innengerät zum Außengerät
    if (!a.join && (b.join || (a.device && OUTDOOR.includes(a.device.kind) && !(b.device && OUTDOOR.includes(b.device.kind))))) { [a, b] = [b, a]; S = [...P].reverse(); }
    if (b.join) b = { p: b.p, height: b.height };
    if (d2(a.p, b.p) < 50 || (a.device && a.device.id === b.device?.id)) return null;
    const r = smartRoute({ from: a.p, to: b.p, walls: walls(typed ?? zOf(a) ?? zOf(b)), clear: env.clear(), stroke: [a.p, ...S.slice(1, -1), b.p] });
    return r && { points: r.points, ends: [a, b] };
  }
  function takeStroke(P: Point[]): void {
    heights.clear(); typed = null;
    const near = cur && ends && !ends[1].device ? d2(P[0], cur.points[cur.points.length - 1]) * env.viewport().scale < (env.isTouch() ? 40 : 20) : false;
    const all = near ? [...raw, ...P] : P, r = clean(all);
    if (!r) { env.toast(d2(P[0], P[P.length - 1]) * env.viewport().scale < 30 ? "Zieh die Leitung bitte ein Stück weiter." : "Dort komme ich nicht durch. Zieh sie bitte anders.", "error"); if (cur) askLine(); else askFree(); return; }
    // die Rohwerte behalten die Laufrichtung des Wegs
    raw = d2(all[0], r.points[0]) <= d2(all[all.length - 1], r.points[0]) ? all : [...all].reverse(); ends = r.ends;
    let za = zOf(ends[0]), zb = zOf(ends[1]);
    // von einer anderen Ebene kommend: diese Ebene ist das Ziel
    if (ends[0].other && zb === null) zb = 0;
    za ??= zb; zb ??= za;
    cur = { unit: ends[0].device?.id ?? "", points: r.points, joins: false, height: za, jump: null }; outHeight = zb;
    const J = joined(); extra.cond = J.cond; extra.elec = J.elec; extra.duct = J.duct;
    askLine();
  }
  // ---- Dachschräge: passt der Weg darunter? ----
  const floor = () => activeLevel(editor.page).height;
  const hits = (w: SmartWay = cur!) => hitsRoof(slopesOf(editor.page), bitsOf(w, outHeight, floor()));
  const roofLine = (text: string) => { const p = h("p", { class: "pl-smart-fit bad", id: "pl-smart-fit", text }); p.setAttribute("role", "status"); return p; };
  const flatHits = () => (cur!.jump === null || !rises()) && hits({ ...cur!, jump: null }) ? [roofLine(`Auf ${env.len(cur!.height!)} Höhe stößt sie an die Dachschräge.`)] : [];
  const nameEnd = (i: 0 | 1): string => { const e = ends![i]; return e.device ? name(e.device) : e.other ? `Leitung aus ${e.other}` : i ? "Am Ende" : "Am Anfang"; };
  const rises = () => cur!.height !== null && outHeight !== null && Math.abs(cur!.height - outHeight) > 1;
  function askLine(): void {
    cur!.jump = null; delete cur!.run;
    const other = ends![0].other, dz = rises() ? outHeight! - cur!.height! : 0, tell = rises() && other ? `Ab ${other} geht es ${env.len(Math.abs(dz))} ${dz > 0 ? "hoch" : "runter"}. Senkrecht oder schräg, fragt der nächste Schritt.` : rises() ? `Von ${env.len(cur!.height!)} auf ${env.len(outHeight!)} Höhe. Wo und wie, fragt der nächste Schritt.` : ends![1].device ? "Anders gewünscht? Zieh sie einfach neu." : "Weiter? Setz am Ende wieder an. Anders gewünscht? Zieh sie einfach neu.";
    paint("way", h("h4", { text: "Passt die Leitung?" }), sum(facts(cur!)), ...(rises() ? [] : flatHits()), help(tell),
      row(btn("pl-smart-ok", "Passt", () => { if (rises()) startJump(); else freeNext(); }, true), btn("pl-free-height", "Hoch oder runter", askLineHeights)),
      row(btn("pl-free-again", "Neu ziehen", askFree), btn("pl-smart-cancel", "Abbrechen", cancel)));
  }
  function askLineHeights(): void {
    const mk = (i: 0 | 1, v: number | null) => {
      const f = h("input", { type: "text", inputmode: "decimal", autocomplete: "off", placeholder: "z. B. 2,20", id: `pl-free-h${i}`, "aria-label": `Höhe ${nameEnd(i)} in m` });
      if (v !== null) f.value = (v / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
      f.addEventListener("focus", () => f.select()); f.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") ok(); });
      return f;
    };
    const F = [mk(0, cur!.height), mk(1, outHeight)], err = h("div", { class: "field-error", role: "alert", id: "pl-smart-err" });
    const ok = () => {
      const v: number[] = [];
      for (const f of F) { const r = f.value.trim() ? parsePlanLength(f.value, "m") : null; if (!r?.ok) { err.textContent = r ? r.error : "Bitte beide Höhen eintragen."; f.focus(); return; } v.push(r.mm); }
      if (Math.abs(v[0] - v[1]) <= 1) { err.textContent = "Beide Höhen sind gleich. Dann bleibt die Leitung gerade."; return; }
      cur!.height = v[0]; outHeight = v[1];
      ends!.forEach((e, i) => { if (e.device) heights.set(e.device.id, v[i]); });
      // auf dieser Höhe kann ein Fenster im Weg sein
      typed = v[0]; const r = clean(raw); if (r) cur!.points = r.points;
      startJump();
    };
    paint("heights", h("h4", { text: "Von welcher Höhe auf welche?" }), help("Höhe über dem Boden in Metern."), h("div", { class: "pl-smart-heights" }, ...F.map((f, i) => h("label", { class: "pl-bld-pop-field" }, h("span", { text: nameEnd(i as 0 | 1) }), f))), err,
      row(btn("pl-free-heights-ok", "Weiter", ok, true), btn("pl-smart-back", "Zurück", askLine)));
    if (!env.isTouch()) F[0].focus();
  }
  function startJump(): void { cur!.jump = ends![0].other ? 0 : settle(cur!.points, lengthOf(cur!.points) / 2); askJump(); }
  function freeNext(): void { if (double()) askExtra(); else draw(); }
  function drawFree(): void {
    const plan = planNow(), mm = wayLength(plan, cur!);
    editor.commit("Leitung freihand zeichnen", (p) => {
      const pg = p.pages.find((x) => x.id === p.activePageId)!;
      for (const e of pg.elements) if (e.type === "device" && heights.get(e.id) != null) { e.mountHeight = heights.get(e.id)!; e.mountReference ||= "Anschluss"; }
      buildSmart(p, plan, sized);
    });
    cur = null; ends = null; raw = []; heights.clear();
    paint("done", h("h4", { text: "Die Leitung liegt im Plan" }), sum(env.len(mm)), row(btn("pl-free-more", "Nächste Leitung", askFree, true), btn("pl-smart-3d", "In 3D ansehen", () => { env.open3d(); cancel(); }), btn("pl-smart-cancel", "Fertig", cancel)));
  }
  /** kleine Ansicht beim Ziehen: der saubere Weg mit Länge und Bögen */
  function showMini(): void {
    const now = performance.now();
    if (!path || path.length < 3 || now < live) return;
    const P = cur && ends && !ends[1].device && d2(path[0], cur.points[cur.points.length - 1]) * env.viewport().scale < (env.isTouch() ? 40 : 20) ? [...raw, ...path] : path, r = clean(P);
    // auf langsamen Geräten seltener rechnen
    live = performance.now() + Math.max(120, (performance.now() - now) * 4);
    if (!r) return;
    const W = walls().map((w) => w.P), all = r.points, x = all.map((p) => p.x), y = all.map((p) => p.y), pad = 900, x0 = Math.min(...x) - pad, x1 = Math.max(...x) + pad, y0 = Math.min(...y) - pad, y1 = Math.max(...y) + pad, s = Math.min(150 / (x1 - x0), 84 / (y1 - y0));
    const q = (p: Point) => `${(75 + (p.x - (x0 + x1) / 2) * s).toFixed(1)},${(42 - (p.y - (y0 + y1) / 2) * s).toFixed(1)}`, b = Math.max(0, all.length - 2);
    mini.innerHTML = `<svg viewBox="0 0 150 84">${W.map((w) => `<polygon points="${w.map(q).join(" ")}" fill="#7d8896"/>`).join("")}<polyline points="${all.map(q).join(" ")}" fill="none" stroke="#ffcd1e" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
    mini.append(h("span", { text: `${env.len(lengthOf(all))} · ${b} ${b === 1 ? "Bogen" : "Bögen"}` })); mini.hidden = false;
  }

  function open(): void {
    if (kind === "free") kind = "single";
    if (!env.start()) return;
    where = { page: editor.page.id, level: activeLevel(editor.page).id };
    ways = []; cur = null; at = 0; out = null; view = ""; heights.clear(); vrv = { ...vrv, hp: null, index: {} };
    const n = Math.max(free().length, ...outs().map((d) => d.units ?? 0));
    kind = n > 1 ? "multi" : "single";
    askKind();
  }
  function askKind(): void {
    paint("kind", h("h4", { text: "Was baust du?" }), ...KINDS.map(([id, title, text, pic]) => {
      const b = h("button", { type: "button", id: `pl-smart-${id}`, class: "pl-smart-card" + (id === kind ? " on" : "") });
      b.innerHTML = pic;
      b.append(h("span", {}, h("strong", { text: title }), h("small", { text })));
      b.addEventListener("click", () => { kind = id; want = 1; gather(); });
      return b;
    }), btn("pl-smart-cancel", "Abbrechen", cancel));
  }
  /** Gerät gesetzt und eingestellt: weiter im Ablauf */
  function resume(): void {
    if (step !== "wait" || !pop.hidden) return;
    if (env.menuOpen()) { timer = window.setTimeout(resume, 400); return; }
    pop.hidden = false; // zuerst sichtbar, sonst meldet sich die Neuzeichnung gleich wieder hier
    if (env.start()) gather(); else cancel();
  }
  /** Stehen die Geräte schon im Plan? */
  function gather(): void {
    const O = outs(), F = free(), miss = [...(O.length ? [] : ["das Außengerät"]), ...(F.length ? [] : [kind === "single" ? "das Innengerät" : "die Innengeräte"])];
    if (miss.length || F.length < want) {
      want = Math.max(want, 1);
      const more = !miss.length, all = !more && O.length && devs().some((d) => INDOOR.includes(d.kind));
      paint("wait", h("h4", { text: more ? "Setz das nächste Innengerät" : all ? "Alle Innengeräte haben schon eine Leitung" : `Es fehlt noch ${miss.join(" und ")}` }),
        help(all ? "Setz ein weiteres Innengerät in den Plan, dann geht es hier weiter." : "Setz die Geräte dorthin, wo sie hinkommen. Danach geht es hier von selbst weiter."),
        row(btn("pl-smart-device", "Gerät setzen", () => { seen = devs().length; pop.hidden = true; env.devices(); }, true), btn("pl-smart-cancel", "Abbrechen", cancel)));
      return;
    }
    if (O.length > 1 && !out) {
      paint("out", h("h4", { text: "Zu welchem Außengerät?" }), help("Tipp es im Plan an oder hier in der Liste."), ...O.map((d) => btn(`pl-smart-out-${O.indexOf(d)}`, name(d), () => { out = d; gather(); })), btn("pl-smart-cancel", "Abbrechen", cancel));
      return;
    }
    out ??= O[0];
    want = 1;
    // das weiteste Gerät zuerst: Daneben können die anderen mitlaufen
    const far = [...F].sort((a, b) => d2(b.at, out!.at) - d2(a.at, out!.at));
    queue = kind === "single" ? far.slice(-1) : far;
    askHeights();
  }
  function askHeights(): void {
    const field = (d: Device) => {
      const v = heights.has(d.id) ? heights.get(d.id)! : d.mountHeight, i = h("input", { type: "text", inputmode: "decimal", autocomplete: "off", placeholder: "z. B. 2,20", "data-unit": d.id, "aria-label": `Höhe ${name(d)} in m` });
      if (v !== null) i.value = (v / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
      i.addEventListener("focus", () => i.select());
      i.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") ok(); });
      return { d, i, el: h("label", { class: "pl-bld-pop-field" }, h("span", { text: name(d) }), i) };
    };
    const list = [out!, ...queue].map(field), err = h("div", { class: "field-error", role: "alert", id: "pl-smart-err" });
    // erstes Innengerät eingetippt: die übrigen leeren übernehmen es
    list[1].i.addEventListener("change", () => { for (const f of list.slice(2)) if (!f.i.value.trim()) f.i.value = list[1].i.value; });
    const ok = () => {
      const vals: (number | null)[] = [];
      for (const f of list) {
        if (!f.i.value.trim()) { err.textContent = `Bitte die Höhe für „${name(f.d)}“ eintragen oder überspringen.`; f.i.focus(); return; }
        const r = parsePlanLength(f.i.value, "m");
        if (!r.ok) { err.textContent = r.error; f.i.focus(); return; }
        vals.push(r.mm);
      }
      list.forEach((f, i) => heights.set(f.d.id, vals[i]));
      go();
    };
    const go = () => { outHeight = heights.get(out!.id) ?? null; if (outHeight === null) for (const d of queue) heights.set(d.id, null); ways = []; at = 0; if (kind === "vrv") askSystem(); else begin(); };
    paint("heights", h("h4", { text: "Wie hoch ist der Anschluss?" }), help("Höhe über dem Boden in Metern. Daraus kommt das senkrechte Stück."), h("div", { class: "pl-smart-heights" }, ...list.map((f) => f.el)), err,
      row(btn("pl-smart-heights-ok", "Weiter", ok, true), btn("pl-smart-skip", "Überspringen", () => { for (const f of list) heights.set(f.d.id, null); go(); })),
      ...(kind !== "single" ? [btn("pl-smart-more", "Noch ein Innengerät setzen", () => { want = free().length + 1; gather(); })] : []), btn("pl-smart-cancel", "Abbrechen", cancel));
    if (!env.isTouch()) (list.find((f) => !f.i.value) ?? list[0]).i.focus();
  }
  /** VRV: Baureihe, Leistung und Indizes. Daraus kommen Rohrgrößen und Abzweiger */
  function askSystem(): void {
    const pick = (id: string, label: string, opts: [string, string][], value: string, fn: (v: string) => void) => {
      const s = h("select", { id, "aria-label": label }, ...opts.map(([v, text]) => h("option", { value: v, text })));
      s.value = value; s.addEventListener("change", () => fn(s.value));
      return h("label", { class: "pl-bld-pop-field", for: id }, h("span", { text: label }), s);
    };
    const say = sum(""), S = vrv.series, tell = () => { const all = queue.map((d) => vrv.index[d.id] ?? null), r = S && vrv.hp && !all.includes(null) ? ratioOf(all as number[], vrv.hp) : null; say.textContent = r === null ? "" : `Innengeräte zusammen ${percent(r, S!.ratio)} % vom Außengerät`; say.classList.toggle("bad", r !== null && (r < S!.ratio[0] || r > S!.ratio[1])); };
    paint("system", h("h4", { text: "Welches VRV-System?" }), h("div", { class: "pl-smart-heights" },
      pick("pl-smart-series", "Baureihe", [["d", "Daikin VRV IV"], ["", "Anderes"]], S ? "d" : "", (v) => { vrv.series = v ? DAIKIN_VRV4 : null; askSystem(); }),
      ...(S ? [pick("pl-smart-hp", name(out!), [["", "offen"], ...S.outdoor.map((o): [string, string] => [String(o.hp), `${o.hp} HP`])], String(vrv.hp ?? ""), (v) => { vrv.hp = v ? Number(v) : null; tell(); }),
        ...queue.map((d, i) => pick(`pl-smart-index-${i}`, name(d), [["", "offen"], ...S.unit.map((o): [string, string] => [String(o.index), `Index ${o.index}`])], String(vrv.index[d.id] ?? ""), (v) => { vrv.index[d.id] = v ? Number(v) : null; tell(); }))] : [])),
      say, help(S ? "Gilt für die Wärmepumpe RXYQ-U und RYYQ-U mit zwei Rohren. Der Index steht im Namen vom Innengerät, zum Beispiel FXAQ50." : "Rohrgrößen und Abzweiger bleiben offen. Trag sie nach der Anleitung vom Hersteller ein."),
      row(btn("pl-smart-system-ok", "Weiter", () => { ways = []; at = 0; begin(); }, true), btn("pl-smart-back", "Zurück", askHeights)));
    tell();
  }
  /** nächstes Innengerät */
  function begin(): void {
    stroke = through = undefined; alone = false; cur = null;
    find();
    if (cur) askWay(); else { env.toast(kind === "vrv" && at ? "Am Hauptstrang ist kein Platz für den nächsten Abzweiger. Leg ihn länger oder zeichne Punkt für Punkt." : "Hier komme ich mit der Leitung nicht durch. Zeichne sie bitte Punkt für Punkt.", "error"); cancel(); }
  }
  function find(): boolean {
    const d = queue[at], first = ways[0], trunk = first && !alone ? trunkOf(first, outHeight) : undefined;
    const base = { from: d.at, walls: walls(), clear: CLEAR, stroke, through };
    if (kind === "vrv" && first) {
      const P = vrvBranch(base, first.points, lengthOf(trunkOf(first, outHeight)), ways.slice(1).map((w) => w.points[w.points.length - 1]), (p) => devs().some((x) => onDevice(x, p)));
      if (P) cur = { unit: d.id, points: P, joins: true, height: heights.get(d.id) ?? null, jump: null };
      return !!P;
    }
    let r = smartRoute({ ...base, to: out!.at, trunk });
    if (!r && trunk) r = smartRoute({ ...base, to: out!.at });
    if (!r) return false;
    const height = heights.get(d.id) ?? null;
    cur = { unit: d.id, points: r.points, joins: r.joins, height, jump: null };
    if (!r.joins && height !== null && outHeight !== null && height !== outHeight) {
      // üblich ist draußen: gleich hinter dem letzten Durchbruch
      const last = r.holes.map((p) => { const n = nearestOn(p, r!.points); return lengthOf([...r!.points.slice(0, n.seg + 1), n.at]); }).sort((a, b) => b - a)[0];
      cur.jump = last === undefined ? (kind === "vrv" ? lengthOf(cur.points) : 0) : settle(cur.points, last + 1);
    }
    return true;
  }
  /** Der Punkt darf nicht mitten in der Mauer liegen und rastet an Ecken ein */
  function settle(P: Point[], s: number): number {
    const total = lengthOf(P); let v = Math.max(0, Math.min(total, s));
    const W = walls(), inWall = (x: number) => { const p = cutAt(P, x).at; return W.some((w) => { const X = w.P.map((q) => q.x), Y = w.P.map((q) => q.y); return p.x > Math.min(...X) - 30 && p.x < Math.max(...X) + 30 && p.y > Math.min(...Y) - 30 && p.y < Math.max(...Y) + 30; }); };
    if (inWall(v)) { let a = v, b = v; while (a > 0 && inWall(a)) a -= 20; while (b < total && inWall(b)) b += 20; v = b - v <= v - a || a <= 0 ? Math.min(total, b + 40) : Math.max(0, a - 40); }
    let c = 0;
    for (let i = 0; i < P.length; i++) { if (i) c += d2(P[i - 1], P[i]); if (Math.abs(c - v) * env.viewport().scale < 10 && !inWall(c)) return c; }
    return v;
  }
  const facts = (w: SmartWay) => { if (w.joins) return `${env.len(wayLength({ ways, height: outHeight }, w))} bis zum Außengerät`; const b = Math.max(0, w.points.length - 2) + (w.jump !== null ? 2 : 0); return `${env.len(wayLength({ ways: ways.length ? ways : [w], height: outHeight }, w))} · ${b} ${b === 1 ? "Bogen" : "Bögen"}`; };
  function askWay(): void {
    const d = queue[at], n = queue.length, meets = cur!.joins;
    if (view !== where.page) { view = where.page; const P = [out!, ...queue].map((x) => x.at); env.show({ x: Math.min(...P.map((p) => p.x)) - 700, y: Math.min(...P.map((p) => p.y)) - 700 }, { x: Math.max(...P.map((p) => p.x)) + 700, y: Math.max(...P.map((p) => p.y)) + 700 }, env.isTouch() ? 250 : 0, env.isTouch() ? 0 : 320); }
    paint("way", h("h4", { text: kind === "vrv" && !at ? `Hauptstrang bis ${name(d)}` : n > 1 ? `Gerät ${at + 1} von ${n}: ${name(d)}` : "Passt der Weg?" }), sum(facts(cur!)), ...flatHits(),
      help(meets && kind === "vrv" ? "Am grünen Punkt sitzt der Abzweiger. Anders gewünscht? Zieh den Weg grob bis zum Hauptstrang." : meets ? "Ab dem grünen Punkt läuft die Leitung neben der ersten bis zum Außengerät." : `Anders gewünscht? Zieh ${env.isTouch() ? "mit dem Finger" : "mit der Maus"} grob, wo sie laufen soll. Oder tipp auf die Wand, wo es durchgehen soll.`),
      row(btn("pl-smart-ok", "Passt", accept, true), btn("pl-smart-back", "Zurück", back)),
      ...(kind !== "vrv" && ways.length && (meets || alone) ? [btn("pl-smart-alone", meets ? "Lieber ein eigener Weg" : "Doch neben der ersten Leitung", () => { alone = !alone; stroke = through = undefined; find(); askWay(); })] : []));
  }
  function accept(): void { if (cur!.jump !== null) askJump(); else next(); }
  function askJump(): void {
    const up = outHeight! > cur!.height!, from = env.len(Math.abs(outHeight! - cur!.height!));
    delete cur!.run;
    const under = underRoof(slopesOf(editor.page), cur!, outHeight, floor()), deg = under ? Math.round(under.angle) : 0;
    const steep = roofLine(""); tellJump = () => { const bad = hits(); steep.textContent = bad ? "Senkrecht stößt sie hier an die Dachschräge." : ""; steep.hidden = !bad; };
    const along = under ? [btn("pl-smart-under", `Unter dem Dach entlang (${deg}°)`, () => { cur!.jump = under.jump; cur!.run = under.run; askSlope(); }, true)] : [];
    paint("jump", h("h4", { text: `Wo soll es ${up ? "hoch" : "runter"}gehen?` }), sum(under ? `${from} Höhenunterschied` : `${from} senkrecht`), steep, ...along, help(kind === "free" ? "Zieh den gelben Punkt auf der Leitung dorthin." : "Zieh den gelben Punkt auf der Leitung dorthin. Üblich ist draußen an der Hauswand."),
      row(btn("pl-smart-jump-ok", `Hier senkrecht ${up ? "hoch" : "runter"}`, () => { delete cur!.run; next(); }, !under), btn("pl-smart-slope", `Schräg ${up ? "hoch" : "runter"}`, askSlope)), btn("pl-smart-back", "Zurück", kind === "free" ? askLine : askWay));
    tellJump();
  }
  /** Schräg: Blick von der Seite, der grüne Pfeil lässt sich drehen */
  function askSlope(): void {
    const w = cur!, up = outHeight! > w.height!, rise = Math.abs(outHeight! - w.height!), room = lengthOf(w.points) - w.jump!, min = angleOf(rise, room);
    if (min > 80) { env.toast(kind === "free" ? "Ab hier ist zu wenig Platz für eine Schräge. Schieb den Punkt weiter Richtung Anfang." : "Ab hier ist bis zum Außengerät zu wenig Platz für eine Schräge. Schieb den Punkt weiter Richtung Innengerät.", "error"); return; }
    const roofs = slopesOf(editor.page), z0 = w.height! + floor(), under = underRoof(roofs, w, outHeight, floor()), line = profile(roofs, w.points, w.jump!, z0), roofed = line.some((q) => q.some((v) => v.x > 0));
    const fit = roofLine(""); fit.hidden = !roofed;
    const say = sum(""), field = h("input", { type: "text", inputmode: "decimal", autocomplete: "off", id: "pl-smart-angle", "aria-label": "Winkel in Grad" });
    const chips = [30, 45, 60].filter((a) => a >= min).map((a) => { const b = btn(`pl-smart-a${a}`, `${a}°`, () => set(a)); return { a, b }; });
    // der Winkel vom Dach: Dafür rückt auch der gelbe Punkt an die passende Stelle
    if (under) chips.push({ a: under.angle, b: btn("pl-smart-aroof", `Dach ${Math.round(under.angle)}°`, () => { if (Math.abs(w.jump! - under.jump) > 1) { w.jump = under.jump; w.run = under.run; askSlope(); } else set(under.angle); }) });
    const view = sideView(up, (a) => set(a, true), roofed);
    const set = (a: number, turning = false): void => {
      // sanftes Einrasten beim Drehen; flacher als der Platz erlaubt geht es nicht
      if (turning) a = [...(under ? [under.angle] : []), 30, 45, 60].find((x) => Math.abs(x - a) < 3) ?? Math.round(a);
      const v = Math.max(min, Math.min(85, a)); w.run = runOf(rise, v);
      field.value = v.toLocaleString("de-DE", { maximumFractionDigits: 1 });
      say.textContent = `${env.len(Math.hypot(rise, w.run))} schräg, ${env.len(w.run)} weiter`;
      for (const c of chips) c.b.classList.toggle("on", Math.abs(c.a - v) < 0.05);
      view.set(v, env.len(rise), { points: line, len: Math.hypot(rise, w.run) });
      if (roofed) { const bad = hits(); fit.textContent = bad ? "Stößt an die Dachschräge." : "Passt unter die Dachschräge."; fit.classList.toggle("bad", bad); }
      env.renderOver();
    };
    field.addEventListener("focus", () => field.select());
    field.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") { read(); next(); } });
    const read = (): void => { const v = Number(field.value.replace(",", ".").replace("°", "")); set(Number.isFinite(v) && v > 0 ? v : 45); };
    field.addEventListener("change", read);
    paint("slope", h("h4", { text: `Wie schräg ${up ? "hoch" : "runter"}?` }), view.el, say, fit, help("Dreh den grünen Pfeil oder tipp eine Gradzahl an."),
      h("div", { class: "pl-smart-angles" }, ...chips.map((c) => c.b), h("label", { class: "pl-smart-deg" }, field, h("span", { text: "°" }))),
      row(btn("pl-smart-slope-ok", "Passt", () => { read(); next(); }, true), btn("pl-smart-back", "Zurück", () => { delete w.run; askJump(); })));
    set(w.run ? angleOf(rise, w.run) : 45);
  }
  function next(): void {
    if (kind === "free") { freeNext(); return; }
    if (kind === "vrv" && !at && queue.length > 1 && lengthOf(trunkOf(cur!, outHeight)) < GAP * (queue.length + 1)) { env.toast("Der Punkt sitzt zu nah am Innengerät. Davor müssen noch alle Abzweiger Platz haben.", "error"); return; }
    ways.push(cur!); cur = null; at++;
    if (at < queue.length) begin(); else askExtra();
  }
  function back(): void {
    if (kind === "free") { if (rises()) askJump(); else askLine(); return; }
    if (!ways.length) { cur = null; askHeights(); return; }
    // erster Weg geändert: die anderen hängen daran, deshalb einzeln zurück
    at--; cur = ways.pop()!; stroke = through = undefined; alone = !cur.joins && ways.length > 0; askWay();
  }
  function askExtra(): void {
    const bad = kind === "vrv" ? vrvOf(planNow()).result.checks.filter((c) => c.ok === false || c.note) : [];
    const box = (k: keyof typeof extra, text: string) => { const i = h("input", { type: "checkbox", id: `pl-smart-${k}` }); i.checked = extra[k]; i.addEventListener("change", () => (extra[k] = i.checked)); return h("label", { class: "pl-detect-swap", for: `pl-smart-${k}` }, i, h("span", { text })); };
    paint("extra", h("h4", { text: "Was läuft mit?" }), box("cond", "Kondensatleitung"), box("elec", "Strom und Steuerung"), ...(kind === "vrv" ? [] : [box("duct", kind !== "free" && ways.length > 1 ? "Gemeinsamer Kabelkanal" : "Kabelkanal")]),
      ...bad.map((c) => h("p", { class: "pl-smart-line bad" }, h("span", { text: c.note ?? c.text }), h("b", { text: c.value }))),
      help("Kondensat braucht Gefälle. Nach oben geht es nur mit einer Pumpe."),
      row(btn("pl-smart-draw", "Zeichnen", draw, true), btn("pl-smart-back", "Zurück", back)));
  }
  function draw(): void {
    if (kind === "free") { if (same()) drawFree(); else { cancel(); env.toast("Der Plan hat sich geändert. Bitte noch einmal ziehen.", "error"); } return; }
    const plan = planNow(), V = kind === "vrv" ? vrvOf(plan).result : null, total = plan.ways.map((w) => wayLength(plan, w)), names = plan.ways.map((w) => name(devs().find((d) => d.id === w.unit)!));
    if (!same()) { cancel(); env.toast("Der Plan hat sich geändert. Bitte noch einmal starten.", "error"); return; }
    editor.commit(V ? "VRV-Leitungen mit dem Smart Assistenten" : plan.ways.length > 1 ? "Klimaleitungen mit dem Smart Assistenten" : "Klimaleitung mit dem Smart Assistenten", (p) => {
      const pg = p.pages.find((x) => x.id === p.activePageId)!;
      for (const e of pg.elements) if (e.type === "device" && heights.get(e.id) != null) { e.mountHeight = heights.get(e.id)!; e.mountReference ||= "Anschluss"; }
      buildSmart(p, plan, sized);
    });
    ways = [];
    if (V) {
      const n = V.joints.length, kinds = [...new Set(V.joints.map((j) => j.name).filter(Boolean))].map((k) => `${V.joints.filter((j) => j.name === k).length} × ${k}`);
      paint("done", h("h4", { text: `Hauptstrang mit ${n} ${n === 1 ? "Abzweiger" : "Abzweigern"} liegt im Plan` }),
        ...V.checks.map((c) => h("p", { class: "pl-smart-line" + (c.ok === false ? " bad" : "") }, h("span", { text: c.text }), h("b", { text: c.value }))), ...V.checks.filter((c) => c.note).map((c) => help(c.note!)),
        ...(kinds.length ? [help(`Abzweigsätze: ${kinds.join(", ")}`)] : []), help(vrv.series ? "Grenzen und Größen: Daikin RXYQ-U, ein Außengerät. Vergleich sie mit der Anleitung zu deinem Gerät." : "Grenzen stehen in der Anleitung vom Hersteller."),
        row(btn("pl-smart-3d", "In 3D ansehen", () => { cancel(); env.open3d(); }, true), btn("pl-smart-cancel", "Fertig", cancel)));
      return;
    }
    const L = editor.page.elements.find((e): e is Device => e.id === plan.out && e.type === "device")?.lines, max = Math.max(...total), all = total.reduce((s, x) => s + x, 0);
    const line = (text: string, mm: number, lim: number | null | undefined) => h("p", { class: "pl-smart-line" + (lim && mm > lim * 1000 ? " bad" : "") }, h("span", { text }), h("b", { text: lim ? `${env.len(mm)} von ${lim} m` : env.len(mm) }));
    paint("done", h("h4", { text: total.length > 1 ? `${total.length} Leitungen liegen im Plan` : "Die Leitung liegt im Plan" }),
      ...(total.length > 1 ? [...total.map((t, i) => line(names[i], t, null)), line("Längster Weg", max, L?.maxEach), line("Alle zusammen", all, L?.maxTotal)] : [line("Länge", max, L?.maxEach ?? L?.maxTotal)]),
      help(L?.maxEach || L?.maxTotal ? "Verglichen mit den Grenzen aus deinem Datenblatt." : "Ob das zum Gerät passt, zeigt der Leitungscheck mit den Werten aus dem Datenblatt."),
      row(btn("pl-smart-check", "Leitungscheck", () => { cancel(); env.check(); }, true), btn("pl-smart-3d", "In 3D ansehen", () => { cancel(); env.open3d(); }), btn("pl-smart-cancel", "Fertig", cancel)));
  }
  function cancel(): void { if (!step) return; reset(); env.stop(); env.render(); }
  function reset(): void { clearTimeout(timer); if (kind === "free") { setLock(null); mini.hidden = true; pop.style.visibility = ""; ends = null; raw = []; extra.cond = extra.elec = true; extra.duct = false; kind = "single"; } step = null; ways = []; cur = null; path = null; drag = false; pop.hidden = true; pop.replaceChildren(); }
  const same = () => where.page === editor.page.id && where.level === activeLevel(editor.page).id && [...(kind === "free" ? (ends ?? []).flatMap((e) => e.device ?? []) : [out!, ...queue])].every((d) => { const e = editor.findElement(d.id); return e?.type === "device" && d2(e.at, d.at) < 1; });

  let down: Point | null = null;
  const jumpAt = () => (cur && cur.jump !== null ? cutAt(cur.points, cur.jump).at : null);
  const tool = {
    get hint(): string { return kind === "free" && step !== "jump" ? "Freihand: Die Leitung grob ziehen." : step === "jump" ? "Den gelben Punkt auf der Leitung verschieben." : "Smart Assistent: Weg grob ziehen oder die Wand antippen, durch die es gehen soll."; },
    onDown(w: Point): void {
      down = w;
      if (step === "way" || step === "free") path = [w];
      if (step === "jump") { const j = jumpAt()!; drag = d2(j, w) * env.viewport().scale < (env.isTouch() ? 36 : 22); }
    },
    onMove(w: Point): void {
      if (!down) return;
      if (path) { path.push(w); if (kind === "free" && path.length > 2) { pop.style.visibility = "hidden"; showMini(); } env.renderOver(); }
      if (drag && cur) { const n = nearestOn(w, cur.points); cur.jump = settle(cur.points, lengthOf([...cur.points.slice(0, n.seg + 1), n.at])); tellJump(); env.renderOver(); }
    },
    onUp(w: Point): void {
      const P = path, far = down && P && Math.max(...P.map((q) => d2(q, down!))) * env.viewport().scale >= 24;
      path = null; drag = false; pop.style.visibility = ""; mini.hidden = true;
      if (!down) return;
      down = null;
      if (step === "out") { const d = outs().find((x) => onDevice(x, w)); if (d) { out = d; gather(); } return; }
      if (kind === "free" && (step === "way" || step === "free")) { if (far) takeStroke([...P!, w]); else env.renderOver(); return; }
      if (step !== "way") { env.renderOver(); return; }
      const keep = { stroke, through, alone };
      if (far) { stroke = P!; through = undefined; } else {
        const t = crossingAt(walls(), w, CLEAR);
        if (!t || Math.min(d2(t.a, w), d2(t.b, w)) > 600) { env.renderOver(); return; }
        through = w; stroke = undefined; if (cur!.joins && kind !== "vrv") alone = true;
      }
      if (!find()) { ({ stroke, through, alone } = keep); env.toast("Dort komme ich nicht durch. Probier eine andere Stelle.", "error"); }
      askWay();
    },
    onCancel(): void { path = null; drag = false; down = null; pop.style.visibility = ""; mini.hidden = true; },
    overlay(g: SVGGElement): void {
      if (!step) return;
      const vp = env.viewport(), S = (q: Point) => vp.toScreen(q), pts = (P: Point[]) => P.map((q) => { const s = S(q); return `${s.x.toFixed(1)},${s.y.toFixed(1)}`; }).join(" ");
      const line = (P: Point[], stroke: string, width: number, x: Record<string, string | number> = {}) => g.append(svgEl("polyline", { points: pts(P), fill: "none", stroke, "stroke-width": width, "stroke-linejoin": "round", "stroke-linecap": "round", ...x }));
      const dot = (p: Point, r: number, fill: string, stroke: string, x: Record<string, string | number> = {}) => { const s = S(p); g.append(svgEl("circle", { cx: s.x, cy: s.y, r, fill, stroke, "stroke-width": 3, ...x })); };
      ways.forEach((w, i) => line(w.points, COLORS[kind === "vrv" ? 0 : i % COLORS.length], kind === "vrv" && !i ? 9 : 5, { class: "pl-smart-way" }));
      if (cur) {
        const joined = cur.joins ? (() => { const f = ways[0], n = nearestOn(cur!.points[cur!.points.length - 1], f.points); return [n.at, ...f.points.slice(n.seg + 1)]; })() : null;
        if (joined && kind !== "vrv") line(joined, "#ffcd1e", 4, { "stroke-dasharray": "2 9" });
        line(cur.points, "#ffcd1e", 6, { class: "pl-smart-cur" });
        for (const p of holes()) dot(p, 7, "#1c1f24", "#fff");
        if (joined) dot(joined[0], 9, "#5fd068", "#fff");
        if (step === "slope" && cur.run) {
          // schräges Stück mit grünem Pfeil in Laufrichtung
          const P = cutAt(cutAt(cur.points, cur.jump!).b, cur.run).a, e = S(P[P.length - 1]), v = S(P[P.length - 2] ?? P[0]), l = Math.hypot(e.x - v.x, e.y - v.y) || 1, ux = (e.x - v.x) / l, uy = (e.y - v.y) / l;
          line(P, "#5fd068", 7, { class: "pl-smart-slope" });
          g.append(svgEl("path", { d: `M${e.x + ux * 9} ${e.y + uy * 9}L${e.x - ux * 7 - uy * 9} ${e.y - uy * 7 + ux * 9}L${e.x - ux * 7 + uy * 9} ${e.y - uy * 7 - ux * 9}Z`, fill: "#5fd068" }));
          dot(P[0], 9, "#1c1f24", "#ffcd1e");
        }
        const j = step === "jump" ? jumpAt() : null;
        if (j) { dot(j, 24, "rgba(255,205,30,0.25)", "none"); dot(j, 13, "#1c1f24", "#ffcd1e", { class: "pl-smart-jump" }); const s = S(j), k = outHeight! > cur.height! ? -1 : 1; g.append(svgEl("path", { d: `M${s.x} ${s.y - 6 * k}V${s.y + 6 * k}M${s.x - 4} ${s.y + 2 * k}L${s.x} ${s.y + 6 * k}L${s.x + 4} ${s.y + 2 * k}`, stroke: "#ffcd1e", "stroke-width": 2.5, fill: "none", "stroke-linecap": "round" })); }
      }
      if (step === "way" && kind !== "free") dot(queue[at].at, 24, "none", "#ffcd1e", { "stroke-dasharray": "4 5" });
      if (path && path.length > 1) line(path, "#ffffff", 5, { "stroke-opacity": 0.75 });
    },
  };
  const holes = (): Point[] => holesOf(cur!.points, walls());
  return {
    tool, open, cancel, free: startFree,
    get isFree() { return kind === "free"; },
    /** Außengerät und Innengerät ohne Leitung stehen da, der Assistent läuft noch nicht */
    get ready() { return step === null && outs().length > 0 && free().length > 0; },
    get active() { return step !== null; },
    get state() { return { step, ways, cur, out: out?.id ?? null, queue: queue.map((d) => d.id) }; },
    escape(): boolean { if (!step) return false; cancel(); return true; },
    /** anderes Werkzeug: beim Setzen der Geräte warten, sonst beenden */
    leave(): void { if (step === "wait") { pop.hidden = true; return; } if (step) { const had = ways.length || cur, isFree = kind === "free"; reset(); if (had) env.toast(isFree ? "Freihand beendet. Es wurde nichts gezeichnet." : "Smart Assistent beendet. Es wurde nichts gezeichnet."); } },
    /** nach jeder Änderung: Sind die fehlenden Geräte jetzt da? */
    check(): void {
      if (!step || step === "done") return;
      if (where.page !== editor.page.id || where.level !== activeLevel(editor.page).id) { cancel(); return; }
      if (step === "wait") { clearTimeout(timer); if (pop.hidden && devs().length > seen) timer = window.setTimeout(resume, 400); return; }
      if (kind === "free" ? step !== "free" && !same() : out && !["kind", "out"].includes(step) && !same()) cancel();
    },
  };
}
