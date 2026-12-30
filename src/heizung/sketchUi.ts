/**
 * „Heizung zeichnen“: Mit Finger, Stift oder Maus in den Plan malen. Strich = Hauptleitung, Tippen an die Wand = Heizkörper oder
 * Verteiler, Kringel im Raum = Fußbodenheizung, Kritzeln = löschen. Erst die Vorschau, übernommen wird mit „Passt“ als ein Schritt.
 */
import { svgEl } from "../canvas";
import type { PlanEditor } from "../plan/editor";
import { activeLevel } from "../plan/levels";
import type { PlanElement, PlanPage, Pipe } from "../plan/model";
import { onDevice } from "../plan/network";
import type { Point, Viewport } from "../viewport";
import { SCREED, SPACINGS } from "./rules";
import { applyChange, applyErase, attachLoose, findErase, floorsIn, heatSite, holesIn, insertDevice, insertFloorPlan, insertMain, lengthOf, looseRadiators, midOf, placeAt, planFloor, pipesLocked, planMain, readGesture, roomOf, sourcesOf, tryOut, wallFace, type Change, type FloorPlan, type HeatSite, type Sized } from "./sketch";

export interface HeatSketchEnv {
  host: HTMLElement; editor: PlanEditor; viewport: () => Viewport; toast: (t: string, k?: "info" | "error") => void;
  render: () => void; renderOver: () => void; start: () => boolean; stop: () => void; /** Haus aufzeichnen, wenn noch Wände fehlen */ walls: () => void;
  draw: (g: SVGGElement, e: PlanElement, page: PlanPage) => void; show: (a: Point, b: Point, bottom: number, left: number) => void;
  len: (mm: number) => string; sized: Sized; isTouch: () => boolean; undo: () => void;
}
const h = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...c: (Node | string)[]) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) if (k === "text") e.textContent = v; else e.setAttribute(k, v); e.append(...c); return e; };
/** Zeichen der vier Bewegungen, auch im Hinweisbild */
const SIGN: [string, string, string][] = [
  ["Strich", "Hauptleitung", `<path d="M4 20C12 6 22 24 40 8"/>`], ["Tippen", "Heizkörper", `<circle cx="22" cy="14" r="4.500" fill="currentColor"/><circle cx="22" cy="14" r="10" opacity="0.6"/>`],
  ["Kringel", "Fußboden", `<path d="M30 7C18 1 7 8 9 16S28 27 34 18 32 5 24 6"/>`], ["Kritzeln", "Löschen", `<path d="M5 20L14 6L17 21L26 6L29 21L38 7"/>`],
];
const n1 = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

interface Choice { label: string; list: [string | number, string][]; value: () => string | number; set: (v: string | number) => void }
interface Offer { title: string; change: Change; text: string; warn?: string; ok: string; choices: Choice[]; focus: Point[]; way?: Point[]; erase?: boolean }

export function setupHeatSketch(env: HeatSketchEnv) {
  const { editor } = env;
  let on = false, path: Point[] | null = null, offer: Offer | null = null, again: (() => Offer | string) | null = null, where = { page: "", level: "" }, busy = false;
  /** eigene Schritte: „Zurück“ nimmt nie etwas anderes zurück, auch nicht nach Strg + Z */
  let mine = new WeakSet<object>();
  const canBack = (): boolean => { const g = editor.undoGroup(); return !!g && mine.has(g); };
  /** zuletzt gewählt gilt weiter */
  const last = { width: 1000, spacing: 150, loose: "ja" };
  let home: { x: number; y: number; scale: number; now: string } | null = null;
  const pop = h("div", { class: "pl-bld-pop pl-detect-pop pl-smart-pop pl-heat-pop", id: "pl-heatsketch-pop", role: "dialog", "aria-label": "Heizung zeichnen" });
  pop.hidden = true; env.host.append(pop);
  const btn = (id: string, text: string, fn: () => void, primary = false) => { const b = h("button", { type: "button", id, text, ...(primary ? { class: "primary" } : {}) }); b.addEventListener("click", fn); return b; };
  const row = (...b: Node[]) => h("div", { class: "pl-bld-pop-actions" }, ...b);
  const show = (state: string, ...c: Node[]) => { pop.dataset.state = state; pop.style.translate = ""; pop.style.visibility = ""; pop.replaceChildren(...c); pop.hidden = false; };
  const px = (touch: number, mouse: number): number => (env.isTouch() ? touch : mouse) / env.viewport().scale;
  const level = () => activeLevel(editor.page).id, site = (): HeatSite => heatSite(editor.page, level());
  const same = (): boolean => where.page === editor.page.id && where.level === level();

  function open(): void {
    reset();
    if (!env.start()) return;
    on = true; mine = new WeakSet(); where = { page: editor.page.id, level: level() }; idle();
    // das ganze Haus über bzw. neben dem Fenster zeigen, sonst liegt die untere Wand darunter
    dodge(site().walls.flatMap((w) => w.P), 250); home = null;
  }
  function idle(): void {
    offer = null; again = null; back();
    const s = site(), src = sourcesOf(s).length > 0;
    if (!s.walls.length) {
      show("walls", h("h4", { text: "Zuerst die Wände" }), h("p", { class: "pl-bld-pop-help", text: "Die Heizung legt sich an die Wände. Zeichne sie grob auf oder lade einen Grundriss." }), row(btn("pl-heat-walls", "Haus aufzeichnen", () => { cancel(); env.walls(); }, true), btn("pl-heat-done", "Schließen", cancel)));
      env.render(); return;
    }
    const signs = h("div", { class: "pl-heat-signs" }, ...SIGN.map(([a, b, d]) => { const e = h("div", { class: "pl-heat-sign" }); e.innerHTML = `<svg viewBox="0 0 44 28" width="44" height="28" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`; e.append(h("b", { text: a }), h("small", { text: b })); return e; }));
    const next = !src && !s.mains.length ? "Tipp zuerst an die Wand, wo der Verteiler hängt." : !s.mains.length ? "Zieh jetzt grob die Hauptleitung oder tipp an die Wand für einen Heizkörper." : "Zeichne einfach weiter. Neues hängt sich selbst an.";
    show("idle", h("h4", { text: "Heizung zeichnen" }), signs, h("p", { class: "pl-bld-pop-help", id: "pl-heat-next", text: next }), row(btn("pl-heat-done", "Fertig", cancel, true), ...(canBack() ? [btn("pl-heat-undo", "Zurück", () => { if (canBack()) env.undo(); idle(); })] : [])));
    env.render();
  }
  /** Vorschlag rechnen und zeigen; bei einem Text statt Vorschlag geht es ohne Fenster weiter */
  function propose(make: () => Offer | string): void {
    const x = make();
    if (typeof x === "string") { env.toast(x, "error"); idle(); return; }
    offer = x; again = make;
    const chips = x.choices.map((c) => h("div", { class: "pl-heat-choice" }, h("span", { text: c.label }), h("div", { class: "pl-heat-chips", role: "group", "aria-label": c.label }, ...c.list.map(([v, t]) => { const b = h("button", { type: "button", text: t, "data-v": String(v), "aria-pressed": String(c.value() === v), ...(c.value() === v ? { class: "on" } : {}) }); b.addEventListener("click", () => { c.set(v); propose(make); }); return b; }))));
    const ok = btn("pl-heat-ok", x.ok, take, true);
    show("offer", h("h4", { text: x.title }), h("p", { class: "pl-detect-sum", id: "pl-heat-sum", text: x.text }), ...(x.warn ? [h("p", { class: "pl-heat-warn", text: x.warn })] : []), ...chips, row(ok, btn("pl-heat-no", x.erase ? "Behalten" : "Verwerfen", idle)));
    env.render(); dodge(x.focus);
    if (!env.isTouch()) ok.focus({ preventScroll: true });
  }
  function take(): void {
    if (!offer) return;
    if (!same()) { cancel(); env.toast("Der Plan hat sich geändert. Bitte noch einmal zeichnen.", "error"); return; }
    const { change, title, erase } = offer; busy = true;
    const step = {}; mine.add(step);
    editor.commit(erase ? "Heizung: gelöscht" : title, (p) => applyChange(p, change), step); busy = false;
    idle();
  }

  /** Vorschau nicht unter dem Fenster verstecken; danach steht der Plan wieder wie vorher */
  const stand = (): string => { const v = env.viewport(); return `${v.center.x.toFixed(1)}|${v.center.y.toFixed(1)}|${v.scale.toFixed(5)}`; };
  function dodge(P: Point[], pad = 700): void {
    if (!P.length) return;
    const v = env.viewport(), r = pop.getBoundingClientRect(), k = env.host.getBoundingClientRect(), S = P.map((q) => v.toScreen(q)), top = r.top - k.top, right = r.right - k.left;
    const hidden = S.some((q) => q.y > top - 10 && q.x < right + 10), out = S.some((q) => q.x < 0 || q.y < 0 || q.x > v.width || q.y > v.height);
    if (!hidden && !out) return;
    home ??= { x: v.center.x, y: v.center.y, scale: v.scale, now: "" };
    const X = P.map((q) => q.x), Y = P.map((q) => q.y), a = { x: Math.min(...X) - pad, y: Math.min(...Y) - pad }, b = { x: Math.max(...X) + pad, y: Math.max(...Y) + pad }, old = v.scale, wide = env.isTouch() && r.width > k.width * 0.6;
    env.show(a, b, wide ? k.bottom - r.top : 0, wide ? 0 : right);
    // nur verschieben und höchstens herauszoomen, sonst springt das Bild
    if (v.scale > old) { const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; v.scale = old; v.center = { x: c.x - (wide ? 0 : right / 2 / old), y: c.y - (wide ? (k.bottom - r.top) / 2 / old : 0) }; }
    home.now = stand(); env.render();
  }
  function back(): void {
    const v = env.viewport();
    if (home && home.now === stand()) { v.scale = home.scale; v.center = { x: home.x, y: home.y }; }
    home = null;
  }

  /* ---------- Die vier Bewegungen ---------- */
  function gesture(P: Point[]): void {
    const what = readGesture(P, env.viewport().scale), s = site();
    if (!s.walls.length) { idle(); return; }
    if (what === "kritzeln") propose(() => erase(P));
    else if (what === "kringel") {
      const r = roomOf(s, midOf(P));
      if (!r) { env.toast(s.rooms.length ? "Mach den Kringel bitte in einen Raum." : "Hier ist noch kein Raum. Er braucht Wände rundum.", "error"); idle(); return; }
      propose(() => floor(r.pts, P));
    } else if (what === "tippen") tap(P[P.length - 1]);
    else { last.loose = "ja"; const reach = Math.min(1200, Math.max(150, px(26, 16))); propose(() => main(P, reach)); }
  }
  function main(P: Point[], reach: number): Offer | string {
    const s = site(), m = planMain(s, P, reach, env.sized);
    if (!m) return lengthOf(P) < 600 ? "Zieh die Leitung bitte ein Stück weiter." : "Dort komme ich nicht durch. Zieh sie bitte anders.";
    const loose = looseRadiators(s).length, join = loose > 0 && last.loose === "ja"; let hung = 0;
    const change = tryOut(editor.project, (p) => { insertMain(p, level(), m, env.sized); if (join) hung = attachLoose(p, level(), env.sized); });
    const bends = Math.max(0, m.points.length - 2), holes = holesIn(s, m.points), free = !m.from.device && !m.from.line;
    return {
      title: "Hauptleitung", change, ok: "Passt", focus: m.points, text: `${env.len(lengthOf(m.points))}, Vor- und Rücklauf, ${n1(bends, "Bogen", "Bögen")}, ${n1(holes, "Wanddurchbruch", "Wanddurchbrüche")}.`,
      ...(free ? { warn: "Der Anfang hängt noch an nichts. Fang am Verteiler an, dann ist alles verbunden." } : join && hung < loose ? { warn: `${n1(loose - hung, "Heizkörper bleibt", "Heizkörper bleiben")} ohne Leitung, dorthin finde ich keinen Weg.` } : {}),
      choices: loose ? [{ label: `${n1(loose, "Heizkörper", "Heizkörper")} ohne Leitung`, list: [["ja", "mit anschließen"], ["nein", "so lassen"]], value: () => last.loose, set: (v) => { last.loose = String(v); } }] : [],
    };
  }
  function tap(w: Point): void {
    const s = site(), hit = s.devices.find((d) => (d.kind === "heizkoerper" || d.kind === "heizkreisverteiler") && onDevice(d, w)), f = wallFace(s, w);
    if (hit) { env.toast(`Da hängt schon ${hit.kind === "heizkoerper" ? "ein Heizkörper" : "ein Verteiler"}. Zum Löschen kritzel darüber.`); idle(); return; }
    if (!f || f.d > Math.min(1500, Math.max(500, px(26, 16)))) { env.toast("Tipp an eine Wand, dann kommt dort ein Heizkörper hin.", "error"); idle(); return; }
    // ohne Verteiler kommt er zuerst, umschalten geht mit einem Tipp
    let kind: "heizkoerper" | "heizkreisverteiler" = sourcesOf(s).length || s.mains.length ? "heizkoerper" : "heizkreisverteiler";
    propose((): Offer | string => {
      const s = site(), rad = kind === "heizkoerper", f = wallFace(s, w), x = f && placeAt(s, f, kind, rad ? last.width : 700);
      if (!f) return "Die Wand gibt es nicht mehr. Bitte noch einmal tippen.";
      if (!x) return rad ? "Hier ist kein Platz für diesen Heizkörper. Tipp auf eine freie Stelle der Wand." : "Hier ist kein Platz für den Verteiler. Tipp auf eine freie Stelle der Wand.";
      let linked = false; const change = tryOut(editor.project, (p) => { linked = insertDevice(p, level(), kind, x, env.sized); }), pipe = change.add.find((e): e is Pipe => e.type === "pipe" && e.kind === "heizung-vl");
      const place = x.window ? "Unter dem Fenster" : "An der Wand";
      return {
        title: rad ? "Heizkörper" : "Verteiler", change, ok: "Passt", focus: [x.at, ...(pipe?.points ?? [])],
        text: !rad ? `${place}. Von hier gehen die Leitungen weg.` : linked && pipe ? `${place}. ${env.len(lengthOf(pipe.points))} bis ${pipe.endDeviceId ? "zum Verteiler" : "zur Hauptleitung"}.` : `${place}.`,
        ...(rad && !linked ? { warn: "Noch ohne Leitung. Zieh danach die Hauptleitung, dann schließe ich ihn an." } : {}),
        choices: [{ label: "Was kommt hierhin?", list: [["heizkoerper", "Heizkörper"], ["heizkreisverteiler", "Verteiler"]], value: () => kind, set: (v) => { kind = v as typeof kind; } }, ...(rad ? [{ label: "Breite in cm", list: [600, 800, 1000, 1200, 1400].map((v): [number, string] => [v, String(v / 10)]), value: () => last.width, set: (v: string | number) => { last.width = Number(v); } }] : [])],
      };
    });
  }
  function floor(pts: Point[], P: Point[]): Offer | string {
    const s = site(), r = s.rooms.find((q) => q.pts === pts) ?? roomOf(s, midOf(P));
    if (!r) return "Hier ist noch kein Raum. Er braucht Wände rundum.";
    const f: FloorPlan | null = planFloor(s, r, last.spacing); if (!f) return "In diesen Raum passt mit diesem Abstand kein Rohr.";
    if (floorsIn(s, r).length && pipesLocked(s.page)) return "Hier liegt schon eine Fußbodenheizung, und die Rohre sind gesperrt.";
    const old = floorsIn(s, r).length > 0, C = f.layout.circuits, long = Math.max(...C.map((c) => c.length)), warn = [
      ...(f.feed === null ? ["Der Weg zum Verteiler ist noch offen und fehlt in der Länge."] : []), ...(f.layout.ok ? [] : ["Ein Heizkreis ist länger als 100 m. Nimm einen größeren Abstand."]),
      ...(f.layout.area / 1e6 > SCREED.area || Math.max(f.size.width, f.size.depth) > SCREED.side * 1000 ? ["So ein großer Raum braucht eine Fuge im Estrich."] : [])];
    return {
      title: `Fußbodenheizung ${r.name}`, ok: old ? "Ersetzen" : "Passt", focus: r.pts, ...(f.way ? { way: f.way } : {}), change: tryOut(editor.project, (p) => insertFloorPlan(p, s, r, f)),
      text: `${n1(C.length, "Heizkreis", "Heizkreise")}, der längste ${env.len(long)}${f.feed === null ? "" : " mit Weg zum Verteiler"}. Rohr 16 × 2 mm.`, ...(warn.length ? { warn: warn.join(" ") } : {}),
      choices: [{ label: "Abstand der Rohre", list: SPACINGS.map((x): [number, string] => [x.mm, x.name]), value: () => last.spacing, set: (v) => { last.spacing = Number(v); } }],
    };
  }
  function erase(P: Point[]): Offer | string {
    const x = findErase(site(), P), rad = x.devices.filter((d) => d.kind === "heizkoerper").length, ver = x.devices.length - rad, lines = new Set(x.lines.map((l) => l.bundle ?? l.id)).size;
    const parts = [...(rad ? [n1(rad, "Heizkörper", "Heizkörper")] : []), ...(ver ? [n1(ver, "Verteiler", "Verteiler")] : []), ...(lines ? [rad ? "die Leitung dazu" : n1(lines, "Leitung", "Leitungen")] : []), ...(x.floors.length ? ["die Fußbodenheizung in diesem Raum"] : [])];
    if (!parts.length) return "Dort ist nichts von der Heizung zum Löschen.";
    const text = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} und ${parts[parts.length - 1]}` : parts[0];
    return { title: "Löschen?", erase: true, ok: "Löschen", text: `${text[0].toUpperCase()}${text.slice(1)}.`, change: tryOut(editor.project, (p) => applyErase(p, x)), choices: [], focus: [...x.devices.map((d) => d.at), ...x.lines.flatMap((l) => l.points)] };
  }

  function reset(): void { on = false; path = null; offer = null; again = null; pop.hidden = true; pop.replaceChildren(); }
  function cancel(): void { if (!on) return; back(); reset(); env.stop(); env.render(); }
  // Rückgängig oder jemand anderes im gemeinsamen Raum: Vorschlag am neuen Stand rechnen
  editor.onChange(() => { if (!on || busy || path) return; if (!same()) { cancel(); return; } if (!offer && canBack() !== !!pop.querySelector("#pl-heat-undo") && pop.dataset.state === "idle") { queueMicrotask(() => { if (on && !offer && !path && !busy) idle(); }); return; } if (again) { const f = again; queueMicrotask(() => { if (on && again === f && !busy) propose(f); }); } });

  const tool = {
    get hint(): string { return "Heizung zeichnen: Strich, Tippen, Kringel oder Kritzeln."; },
    onDown(w: Point): void { if (on) path = [w]; },
    onMove(w: Point, ev?: PointerEvent): void {
      if (!path) return;
      // Der Stift meldet mehr Punkte, als Bilder gezeichnet werden: alle nehmen, dann bleibt ein schneller Kringel rund
      const r = env.host.getBoundingClientRect(), more = ev?.getCoalescedEvents?.() ?? [];
      if (more.length > 1) for (const e of more) path.push(env.viewport().toWorld({ x: e.clientX - r.left, y: e.clientY - r.top })); else path.push(w);
      if (path.length > 2) pop.style.visibility = "hidden";
      env.renderOver();
    },
    onUp(w: Point): void { const P = path; path = null; pop.style.visibility = ""; if (!P) return; offer = null; again = null; back(); gesture([...P, w]); },
    onCancel(): void { path = null; pop.style.visibility = ""; env.renderOver(); },
    overlay(g: SVGGElement): void {
      if (!on) return;
      const vp = env.viewport(), pts = (P: Point[]) => P.map((q) => { const s = vp.toScreen(q); return `${s.x.toFixed(1)},${s.y.toFixed(1)}`; }).join(" ");
      const line = (P: Point[], stroke: string, width: number, op = 1, dash = "") => g.append(svgEl("polyline", { points: pts(P), fill: "none", stroke, "stroke-width": width, "stroke-opacity": op, "stroke-linejoin": "round", "stroke-linecap": "round", ...(dash ? { "stroke-dasharray": dash } : {}) }));
      if (offer && !path) {
        const glow = (e: PlanElement, col: string) => {
          if (e.type === "pipe" && e.kind !== "fussboden" && !e.lane) line(e.points, col, 14, 0.4);
          else if (e.type === "device") { const c = vp.toScreen(e.at); g.append(svgEl("rect", { x: c.x - ((e.width ?? 1000) / 2) * vp.scale - 5, y: c.y - ((e.depth ?? 130) / 2) * vp.scale - 5, width: (e.width ?? 1000) * vp.scale + 10, height: (e.depth ?? 130) * vp.scale + 10, rx: 4, fill: col, "fill-opacity": 0.45, transform: `rotate(${-e.rotation} ${c.x} ${c.y})` })); }
        };
        const c = offer.change, gone = new Set(c.remove);
        if (offer.erase) for (const e of editor.page.elements) if (gone.has(e.id)) { glow(e, "#ff5a4d"); if (e.type === "pipe" && e.kind === "fussboden") line(e.points, "#ff5a4d", 3, 0.7); }
        for (const e of c.add) glow(e, "#ffcd1e");
        if (offer.way) line(offer.way, "#ffcd1e", 3, 0.9, "8 6");
        for (const e of [...c.add, ...(offer.erase ? [] : c.edit)]) env.draw(g, e, c.page);
      }
      if (path && path.length > 1) { line(path, "#10141a", 9, 0.35); line(path, "#ffcd1e", 5, 0.95); }
    },
  };
  return {
    tool, open, cancel,
    get active() { return on; },
    get state() { return { offer: offer && { title: offer.title, text: offer.text, warn: offer.warn, erase: !!offer.erase }, idle: on && !offer }; },
    escape(): boolean { if (!on) return false; if (offer) idle(); else cancel(); return true; },
    leave(): void { if (on) { back(); reset(); } },
    check(): void { if (on && !same()) cancel(); },
  };
}
export type HeatSketch = ReturnType<typeof setupHeatSketch>;
