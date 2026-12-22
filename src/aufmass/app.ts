/**
 * Aufmaß mit der Kamera: Oberfläche und Ablauf.
 * Am Außengerät stehen → bis zur Wand zielen → „Wand“ → hochziehen → abbiegen → Durchbruch → nächster Raum → Gerät → Plan.
 * Man bleibt stehen und bewegt nur das Handy; gerechnet wird mit seiner Neigung und der Höhe, in der man es hält.
 * Unten steht immer genau ein großer Knopf für den nächsten Schritt, oben links macht eine kleine Figur den Schritt vor.
 */
import type { DeviceKind } from "../plan/model";
import "./aufmass.css";
import { SurveyScene } from "./draw3d";
import { FRAME0, UP, add, dist, flat, mul, rayToWorld, reanchor, toWorld, dirToWorld, dot, unit, v3, type Frame, type Ray, type V3 } from "./geo";
import { begunAny, shapes, startShape, type Shape, MIN_LEG, addLeg, aim, anotherFromStart, connectHole, continueFrom, emptySurvey, endOf, endSurf, endWithDevice, endWithHole, farSide, farSurf, heightIn, holeWays, type HoleWay, jump, lastDir, nextRoomName, onPlane, openHoles, points, readSurvey, rightOf, room, setLength, legList, ratios, refit, spots, startRun, totalLength, type Along, type Heading, type Hole, type Jump, type Spot, type Surface, type Survey } from "./survey";
import { fmt, parseM } from "./text";
import { TRADES, tradeIcon, type Trade } from "./trades";
import { guide, type Guide } from "./guide";
import { wayMap, wayPic } from "./map";
import { icon } from "../icons";
import { areaOf, cornerTop, hitWall, setWall, squareUp } from "./shape";
import { TiltTracker, tiltFix, type Tracker } from "./tracker";

/** ab hier wird das Messen ungenau: weit weg (mm) bzw. sehr steil nach oben (Anteil der Blickrichtung) */
const FAR = 5000, STEEP = Math.sin((72 * Math.PI) / 180);
/** so oft ändert sich die angezeigte Länge (ms); die Linie selbst läuft flüssig mit */
const LIVE_MS = 500;
const KEY = "bkbcadx.aufmass.v1", K_EYE = "bkbcadx.aufmass.eye", K_TILT = "bkbcadx.aufmass.tilt";
type Attrs = Record<string, string>;
const h = <K extends keyof HTMLElementTagNameMap>(tag: K, a: Attrs = {}, ...c: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(a)) if (k === "text") e.textContent = v; else e.setAttribute(k, v);
  e.append(...c); return e;
};
const svg = (d: string) => { const s = h("span", { class: "au-ic", "aria-hidden": "true" }); s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`; return s; };
const I = {
  jump: '<path d="M4 20h7V6"/><path d="m7 9 4-4 4 4"/><path d="M15 20h5"/>', hole: '<path d="M4 4h6v16H4zM14 4h6v16h-6z" opacity=".5"/><path d="M2 12h17"/><path d="m16 9 3 3-3 3"/>',
  dev: '<rect x="3" y="6" width="18" height="9" rx="2"/><path d="M7 12h10M8 18l-1 2M12 18v2M16 18l1 2"/>', ruler: '<path d="M3 16 16 3l5 5L8 21z"/><path d="m7 12 2 2M10 9l2 2M13 6l2 2"/>',
  go: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 6H14a4 4 0 0 1 0 8h-4a4 4 0 0 0 0 4h5.5"/>', undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>', redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
  move: '<circle cx="12" cy="5" r="2.5"/><path d="M12 8v6M9 20l3-6 3 6M8 11h8"/><path d="m19 14 3 3-3 3M5 14l-3 3 3 3"/>',
  up: '<path d="M12 20V5"/><path d="m6 11 6-6 6 6"/>', down: '<path d="M12 4v15"/><path d="m6 13 6 6 6-6"/>', left: '<path d="M20 12H5"/><path d="m11 6-6 6 6 6"/>', right: '<path d="M4 12h15"/><path d="m13 6 6 6-6 6"/>',
  ceil: '<path d="M3 4h18"/><path d="M12 20V8"/><path d="m8 12 4-4 4 4"/>', floor: '<path d="M3 20h18"/><path d="M12 4v12"/><path d="m8 12 4 4 4-4"/>',
};
/** was gerade zu tun ist */
type Phase =
  | { k: "start"; device: DeviceKind | null; room: string; /** Anfang an der Wand, sonst am Boden */ wall: boolean }
  | { k: "draw"; run: string; heading: Heading }
  /** bekannten Punkt im Kamerabild wiederfinden (nächster Raum, neuer Standort) */
  | { k: "find"; what: string; p: V3; surf: Surface; room?: string; /** eigener Hinweis */ text?: string; /** führt „Zurück“ zum Fenster davor */ back?: () => void; done: (sight: { p: V3; n: V3 | null }) => void }
  /** Handy an einem bekannten Maß auf dem Boden abgleichen */
  | { k: "cal" }
  /** Raum aufnehmen: Ecken am Boden, dann (top) eine Ecke oben */
  | { k: "room"; id: string; top: boolean; tops: number[] }
  | { k: "idle" };

/** Gemeinsam messen: Raum anlegen, Link weitergeben, andere sehen live zu */
export interface Together {
  readonly on: boolean;
  name: string;
  /** so viele sind da, z. B. { now: 1, max: 3 } */
  readonly people: { now: number; max: number };
  /** im Plan ist schon etwas gezeichnet; es kommt mit in den Raum */
  readonly bringsPlan: boolean;
  /** wo der Raum liegt und wer hineinkommt (Datenschutz) */
  readonly note: string;
  open(area: string): Promise<void>;
  leave(): void;
  links(): HTMLElement[];
  /** Teilnehmer haben sich geändert */
  onPeople: (() => void) | null;
}
export interface AufmassHost {
  together?: Together;
  finish(s: Survey, then: "plan" | "3d" | "bom" | "sales"): void;
  toast(m: string, error?: boolean): void;
  /** Aufmaß aus dem Plan weiterführen; `straight` = gleich anbieten statt nur als zweiter Knopf */
  resume?: { survey: Survey; name: string; straight: boolean };
  /** weitergeführtes Aufmaß zurück in sein Blatt */
  update?(s: Survey, then: "plan" | "3d" | "bom" | "sales"): void;
  /** Zwischenblick: Stand in den Plan legen und ihn zeigen. Die Kamera wartet, bis `Away.back` oder `Away.end` gerufen wird */
  peek?(s: Survey, then: "plan" | "3d", away: Away): { sheet: string; yaw?: number } | null;
  /** gemeinsamer Raum: Zwischenstand sofort zeigen; gibt Blatt und Ausrichtung zurück. null = gerade nicht gemeinsam */
  progress?(s: Survey): { sheet: string; yaw?: number } | null;
  shared?(): boolean;
  /** seit dem Öffnen Gemessenes wieder verwerfen */
  drop?(): void;
  /** Oberfläche ist zu (auch nach „Fertig“) */
  closed?(): void;
}
export interface Away {
  /** zurück ins Kamerabild, genau dort weiter */
  back(): void;
  /** Kamera ausschalten; der Stand liegt schon im Plan */
  end(): void;
}
/** so lange wartet die Kamera beim Zwischenblick (ms), danach geht sie aus */
const AWAY_MS = 180_000;
export interface AufmassHandle { survey: Survey; readonly phase: string; close(): void; root: HTMLElement }

export function openAufmass(host: AufmassHost, given?: Tracker): AufmassHandle {
  let s: Survey = emptySurvey(), undoStack: string[] = [], redoStack: string[] = [];
  /** führt ein Aufmaß aus dem Plan weiter */
  let onward = false;
  let phase: Phase = { k: "idle" }, frame: Frame = FRAME0;
  let tracker: Tracker | null = null, scene: SurveyScene | null = null;
  let sight: Ray | null = null, target: V3 | null = null, snapped = false;
  /** Fußpunkt der Wand: Man steht gerade davor, also schaut die Wand zur Kamera zurück */
  let base: { p: V3; n: V3 } | null = null;
  let mustFind = false;
  /** Loch, an dem man gerade steht (Fenster „nächster Raum“ offen) */
  let wayPoint: string | null = null;
  let startDevice: DeviceKind | null = "aussengeraet", startWall = false, startRoom = false;
  let lostAt = 0, liveAt = 0, liveFor = "", viewW = 0, viewH = 0;
  let lastBig = "";

  /* ---------- Gerüst ---------- */
  const stage = h("div", { class: "au-stage" }), tags = h("div", { class: "au-tags", "aria-hidden": "true" });
  const place = h("b", { class: "au-place" }), total = h("span", { class: "au-total", id: "au-total" });
  const close = h("button", { type: "button", class: "au-x", id: "au-close", "aria-label": "Aufmaß schließen" }, "✕");
  const undoB = h("button", { type: "button", class: "au-undo", id: "au-undo", "aria-label": "Letzten Schritt zurücknehmen" }, svg(I.undo));
  const redoB = h("button", { type: "button", class: "au-undo", id: "au-redo", "aria-label": "Schritt wiederholen" }, svg(I.redo));
  const cross = h("button", { type: "button", class: "au-cross", id: "au-cross", "aria-label": "Punkt hier setzen" }, h("i"));
  const crossTag = h("span", { class: "au-cross-tag", id: "au-cross-tag" }), live = h("strong", { class: "au-live", id: "au-live" });
  const hint = h("p", { class: "au-hint", id: "au-hint", role: "status" });
  const side = h("div", { class: "au-side" });
  const main = h("button", { type: "button", class: "au-main", id: "au-main" });
  const more = h("button", { type: "button", class: "au-foot-b", id: "au-more" }, svg(I.go), h("span", { text: "Weiter ab" }));
  const done = h("button", { type: "button", class: "au-foot-b au-done", id: "au-done" }, h("span", { text: "Fertig" }));
  const shut_ = h("button", { type: "button", class: "au-foot-b au-shut", id: "au-room-close" }, h("span", { text: "Raum schließen" })); shut_.hidden = true;
  const sheet = h("div", { class: "au-sheet", id: "au-sheet", role: "dialog", "aria-modal": "false" });
  const show = h("button", { type: "button", class: "au-guide", id: "au-guide", "aria-label": "Anleitung größer oder kleiner" }); show.addEventListener("click", () => show.classList.toggle("big"));
  /** Weg von oben: Man sieht sofort, wenn eine Ecke falsch herum ist */
  const map = h("button", { type: "button", class: "au-map", id: "au-map", "aria-label": "Weg von oben, größer oder kleiner" }); map.hidden = true; map.addEventListener("click", () => map.classList.toggle("big"));
  const note = h("p", { class: "au-note", role: "alert" }); note.hidden = true;
  const ui = h("div", { class: "au-ui" }, tags,
    h("header", { class: "au-top" }, close, h("div", { class: "au-head" }, h("div", { class: "au-where" }, tradeIcon("klima"), place), total), undoB, redoB),
    cross, crossTag, live, show, map, side, note, h("footer", { class: "au-foot" }, hint, h("div", { class: "au-foot-row" }, more, main, shut_, done)), sheet);
  const root = h("div", { class: "au-root", id: "aufmass" }, stage, ui);
  document.body.append(root); document.documentElement.classList.add("au-open");
  sheet.hidden = true; ui.classList.add("au-off");
  let noteT = 0;
  const say = (t: string) => { note.textContent = t; note.hidden = false; clearTimeout(noteT); noteT = window.setTimeout(() => (note.hidden = true), 4200); };

  const sideB = (id: string, icon: string, text: string, fn: () => void) => { const b = h("button", { type: "button", class: "au-side-b", id }, svg(icon), h("span", { text })); b.addEventListener("click", fn); side.append(b); return b; };
  sideB("au-jump", I.jump, "Abbiegen", () => jumpSheet());
  sideB("au-hole", I.hole, "Durch die Wand", () => setHole());
  sideB("au-device", I.dev, "Gerät setzen", () => deviceSheet());
  sideB("au-move", I.move, "Standort", () => moveSheet());
  sideB("au-measure", I.ruler, "Maße", () => lengthSheet());

  const peekB = h("button", { type: "button", class: "au-peek", id: "au-peek", "aria-label": "Plan oder 3D kurz ansehen" }, icon("eye", 24), h("span", { text: "2D / 3D" })); peekB.hidden = true; ui.insertBefore(peekB, side);
  peekB.addEventListener("click", () => showSheet("Kurz ansehen", h("p", { class: "au-p", text: "Bleib so stehen. Mit „Zurück zur Kamera“ misst du genau hier weiter." }), row(btn("Plan (2D)", () => peek("plan"), "primary", "au-peek-plan"), btn("3D-Ansicht", () => peek("3d"), "primary", "au-peek-3d")), row(btn("Weiter messen", hideSheet))));

  /* ---------- Stand ---------- */
  const save = () => { if (onward || phase.k === "cal") return; try { if (begunAny(s)) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch { /* voll */ } };
  const now = () => JSON.stringify({ s, phase: phase.k === "draw" || phase.k === "room" ? phase : null, frame, wayPoint });
  const step = () => { undoStack.push(now()); redoStack = []; if (undoStack.length > 100) undoStack.shift(); };
  const redraw = () => { note.hidden = true; save(); scene?.draw(blind() ? emptySurvey() : s, here()); update(); share(); };
  /* ---------- Gemeinsamer Raum: Die anderen sehen das Aufmaß schon beim Messen wachsen ---------- */
  let sentAt = 0, sentTo: V3 | null = null;
  /** nach jedem gesetzten Punkt, dazwischen mit der laufenden Strecke `to` (höchstens alle 1,2 s) */
  function share(to: V3 | null = null): void {
    if (!host.progress || !host.shared?.() || phase.k === "cal" || phase.k === "find") return;
    const c = structuredClone(s), firm = c.runs.some((r) => r.legs.length) || shapes(c).length > 0;
    if (to && phase.k === "draw") addLeg(c.runs.find((r) => r.id === (phase as { run: string }).run)!, to, phase.heading.surf);
    if (to && phase.k === "room") { const x = c.shapes!.find((y) => y.id === (phase as { id: string }).id)!; if (phase.top) x.height = to.z - x.pts[0].z; else x.pts.push(to); }
    if (!begunAny(c) && !s.sheet) return;
    const got = host.progress(c); if (!got) return;
    s.sheet = got.sheet; if (firm) s.yaw = got.yaw; sentAt = performance.now(); sentTo = to; save();
  }
  function shareLive(): void {
    if (!target || (phase.k !== "draw" && phase.k !== "room") || performance.now() - sentAt < 1200 || (sentTo && dist(sentTo, target) < 100)) return;
    if (!host.shared?.()) return;
    const from = phase.k === "draw" ? endOf(run()!) : phase.top ? null : shape()!.pts.at(-1); if (from === undefined || (from && dist(from, target) < 100)) return;
    share(target);
  }
  /** Der neue Standort ist noch unbekannt: Bis zum bestätigten Punkt wäre jede Markierung an der falschen Stelle */
  const blind = (): boolean => phase.k === "find";
  /** Raum, in dem gerade gemessen wird */
  const here = (): string | null => (phase.k === "draw" ? run()?.room ?? null : phase.k === "find" ? phase.room ?? null : phase.k === "room" ? shape()?.room ?? null : null);
  const shape = (): Shape | null => (phase.k === "room" ? s.shapes?.find((x) => x.id === (phase as { id: string }).id) ?? null : null);
  /** Raum, dessen Wände schon bekannt sind: Dann muss niemand mehr auf die Bodenkante zielen */
  const known = (): Shape | null => (phase.k === "start" && phase.wall ? shapes(s).find((x) => !x.open && x.room === (phase as { room: string }).room) ?? null : null);
  const run = () => (phase.k === "draw" ? s.runs.find((r) => r.id === (phase as { run: string }).run) ?? null : null);
  const free = (surf: Surface, ref: V3 | null = null): Heading => ({ surf, lock: null, ref });
  const drawOn = (id: string) => { const r = s.runs.find((x) => x.id === id)!; phase = { k: "draw", run: id, heading: free(endSurf(r), lastDir(s, r)) }; base = null; hideSheet(); redraw(); };
  function load(u: string): void {
    const o = JSON.parse(u) as { s: Survey; phase: Phase | null; frame: Frame; wayPoint: string | null };
    s = o.s; frame = o.frame; scene?.setFrame(frame); wayPoint = o.wayPoint; base = null; hideSheet();
    const hole = wayPoint && s.holes.find((x) => x.id === wayPoint);
    phase = o.phase ?? (begunAny(s) ? { k: "idle" } : { k: "start", device: startDevice, room: s.rooms[0].id, wall: startWall }); redraw();
    if (phase.k === "idle") { if (hole) holeSheet(hole); else spotSheet(); }
  }
  /** „Zurück“ geht immer genau eine Handlung zurück: Kante, Fenster davor, dann der letzte Punkt */
  undoB.addEventListener("click", () => {
    if (base) { base = null; update(); return; }
    if (phase.k === "find" && phase.back) { phase.back(); return; }
    const u = undoStack.pop(); if (!u) return;
    redoStack.push(now()); load(u);
  });
  redoB.addEventListener("click", () => { const u = redoStack.pop(); if (!u) return; undoStack.push(now()); load(u); });

  /* ---------- Zielen (jedes Bild) ---------- */
  function look(x: Ray | null): void {
    sight = x;
    if (!x) { if (!lostAt) lostAt = performance.now(); } else lostAt = 0;
    const ray = x && rayToWorld(frame, x);
    target = null; snapped = false;
    if (ray && phase.k === "draw") {
      const r = run()!, a = aim(ray, endOf(r), phase.heading.surf, phase.heading.lock, phase.heading.ref);
      target = a?.p ?? null; snapped = !!a?.snapped;
    } else if (ray && phase.k === "room") {
      const r = shape()!; if (phase.top) target = cornerTop(r, ray);
      else { const g = ground(ray), first = r.pts[0]; target = g; if (g && r.pts.length > 2 && dist(g, first) < 250) { target = first; snapped = true; } }
    } else if (ray && phase.k !== "idle") target = seek(ray);
    const rs = shape(), last = rs?.pts.at(-1), foot = rs && phase.k === "room" && phase.top && target ? rs.pts.find((p) => p.x === target!.x && p.y === target!.y) : null;
    scene?.drawLive(phase.k === "draw" ? { from: endOf(run()!), to: target, heading: phase.heading, snapped } : null, s.along, target && foot ? [[foot, target]] : target && last && phase.k === "room" && !phase.top ? [[last, target]] : []);
    shareLive();
    if (scene && tracker) scene.place(tracker.camera(), viewW, viewH);
    aimText();
  }
  const size = () => { viewW = ui.clientWidth; viewH = ui.clientHeight; };
  window.addEventListener("resize", size);
  /** Boden unter dem Handy in der Welt des Aufmaßes */
  const groundZ = () => toWorld(frame, v3(0, 0, 0)).z;
  const ground = (ray: Ray): V3 | null => onPlane(ray, v3(0, 0, groundZ()), UP, 15_000);
  /** Startpunkt oder bekannten Punkt suchen: am Boden direkt, an der Wand erst ihre Unterkante, dann der Punkt darüber */
  let found: { p: V3; n: V3 | null } | null = null;
  const onWall = () => (phase.k === "start" ? phase.wall : phase.k === "find" && phase.surf.kind === "wand");
  function seek(ray: Ray): V3 | null {
    let p: V3 | null, n: V3 | null;
    const k = known(), w = k && hitWall(k, ray); if (k) { found = w; return w?.p ?? null; }
    if (onWall() && base) { p = onPlane(ray, base.p, base.n); n = base.n; }
    else if (phase.k === "find" && phase.surf.kind === "decke") { p = onPlane(ray, phase.p, phase.surf.n); n = phase.surf.n; }
    else { p = ground(ray); n = UP; }
    found = p && { p, n }; return p;
  }
  /** Wand quer zur Blickrichtung */
  const facing = (): V3 => mul(flat(dirToWorld(frame, sight!.d)) ?? v3(0, 1, 0), -1);

  /** welchen Schritt die kleine Figur gerade vormacht */
  function guideFor(): Guide {
    if (phase.k === "room") return phase.top ? "oben" : "ecken";
    if (known()) return "punkt";
    if (phase.k === "start" || phase.k === "find") return onWall() ? (base ? (phase.k === "find" && phase.room === "neu" ? "loch" : "punkt") : "fuss") : phase.k === "find" && phase.surf.kind === "decke" ? "decke" : "boden";
    if (phase.k !== "draw") return phase.k === "cal" ? "band" : "boden";
    const H = phase.heading;
    if (H.surf.kind === "boden") return run()!.device && !run()!.legs.length ? "geraet" : "boden";
    if (H.surf.kind === "decke") return "decke";
    if (!H.lock) return "frei";
    return Math.abs(H.lock.z) > 0.7 ? (H.lock.z > 0 ? "hoch" : "runter") : dot(H.lock, rightOf(H.surf.n)) > 0 ? "rechts" : "links";
  }
  const EDGE = "Stell dich gerade vor die Wand. Ziele auf die Kante, an der die Wand auf den Boden trifft.";
  const needEdge = () => onWall() && !base && !known();
  let guideNow: Guide | null = null;
  /** Karte: Die Wand, vor der man steht, ist oben */
  let mapUp = v3(0, 1, 0);
  function paintMap(): void {
    const r = run(), off = !r || !r.legs.length && !s.holes.length; if (map.hidden !== off) map.hidden = off; if (!r || off || phase.k !== "draw") return;
    const H = phase.heading, from = endOf(r), to = target && dist(from, target) >= MIN_LEG ? target : null;
    if (H.surf.kind === "wand") mapUp = mul(H.surf.n, -1);
    map.replaceChildren(wayMap(s, mapUp, { from, to, surf: H.surf, dir: to ? unit(add(to, from, -1)) : H.lock }));
  }
  function aimText(): void {
    const lost = lostAt > 0 && performance.now() - lostAt > 400;
    const x = shape(), len = phase.k === "draw" && target ? dist(endOf(run()!), target) : x && target && phase.k === "room" ? (phase.top ? target.z - x.pts[0].z : x.pts.length ? dist(x.pts.at(-1)!, target) : null) : null;
    // Die Zahl nur ab und zu erneuern: ruhiger zu lesen, und das Handy muss den Text nicht in jedem Bild neu setzen
    const now = performance.now(), which = len === null ? "" : phase.k === "draw" ? `${phase.run} ${run()!.legs.length}` : `${x!.pts.length} ${(phase as { top?: boolean }).top}`;
    if (which !== liveFor || now - liveAt > LIVE_MS) { const t = len === null || len < MIN_LEG ? "" : `≈ ${fmt(len)}`; if (live.textContent !== t) live.textContent = t; if (live.hidden === !!t) live.hidden = !t; liveAt = now; liveFor = which; paintMap(); }
    cross.classList.toggle("ok", !!target); cross.classList.toggle("snap", !!target && snapped);
    let text = "", big = "";
    if (lost) { text = "Der Neigungssensor meldet nichts. Bewege das Handy. Bleibt es dabei, erlaube im Browser „Bewegung und Ausrichtung“ und starte neu."; big = "Warte auf den Sensor …"; }
    else if (phase.k === "start") {
      if (needEdge()) { text = EDGE; big = "Wand"; }
      else { text = phase.wall ? "Jetzt auf die Stelle an der Wand zielen, an der die Leitung anfängt." : "Ziele auf den Boden, wo das Außengerät steht."; big = "Start"; }
    } else if (phase.k === "find") {
      const two = onWall(), hole = phase.room === "neu";
      if (two && !base) { text = `Schritt 1 von 2: ${EDGE}`; big = "Wand"; } else { text = phase.text ?? `${two ? "Schritt 2 von 2: " : ""}${hole ? "Zieh das Handy jetzt zum Loch, aus dem die Leitung kommt." : `${phase.what}: Ziele genau auf diese Stelle.`}`; big = hole ? "Hier ist das Loch" : "Hier ist es"; }
    } else if (phase.k === "room") {
      const n = x!.pts.length;
      if (phase.top) { text = target ? "Jetzt die Höhe: Ziele auf eine Ecke oben an der Decke, genau über einer Ecke unten." : "Ziele auf eine Ecke vom Raum und zieh das Handy nach oben."; big = "Ecke oben setzen"; }
      else if (snapped) { text = "Das ist wieder die erste Ecke. Tippe, dann ist der Raum geschlossen."; big = "Raum schließen"; }
      else { text = !target ? "Ziele auf den Boden." : n === 0 ? "Bleib an einer Stelle stehen, von der du alle Ecken siehst. Ziele unten in die erste Ecke." : n < 3 ? "Dreh dich weiter und ziele unten in die nächste Ecke." : "Nächste Ecke unten. War das die letzte, tippe auf „Raum schließen“."; big = `Ecke ${n + 1} setzen`; }
      if (target && !phase.top && sight && dist(toWorld(frame, sight.o), target) > FAR) text = "Diese Ecke ist weit weg und wird ungenau. Miss die Wand nach und tippe die Länge am Ende ein.";
    } else if (phase.k === "cal") {
      text = "Handy über den Anfang vom Zollstock halten und genau auf sein Ende zielen."; big = "Hier ist das Ende";
    } else if (phase.k === "draw") {
      const H = phase.heading, k = H.surf.kind;
      text = k === "boden" ? (run()!.device && !run()!.legs.length ? "Bleib am Außengerät stehen. Ziele auf die Kante, an der die Wand auf den Boden trifft, und tippe auf „Wand“." : "Ziele auf die Kante, an der die Wand auf den Boden trifft, und tippe auf „Wand“.")
        : k === "decke" ? "Zieh das Handy an der Decke entlang bis zum nächsten Punkt."
        : H.lock ? (H.lock.z > 0.7 ? "Bleib stehen und zieh das Handy einfach nach oben." : H.lock.z < -0.7 ? "Bleib stehen und zieh das Handy nach unten." : H.corner === "innen" ? "Zieh jetzt an der Wand weiter, die auf dich zukommt." : "Dreh dich mit dem Handy an der Wand entlang. In einer Ecke: „Abbiegen“.") : "Bleib stehen und zieh das Handy zum nächsten Punkt.";
      if (!target) text = k === "boden" ? "Ziele auf den Boden vor dir." : "Ziele wieder auf die Wand.";
      else if (sight && sight.d.z > STEEP) text = "Das ist sehr steil und wird ungenau. Besser: „Standort“ antippen und ein paar Schritte zurückgehen.";
      else if (sight && dist(toWorld(frame, sight.o), target) > FAR) text = "Das ist weit weg und wird ungenau. Besser: „Standort“ antippen und näher herangehen.";
      big = k === "boden" ? "Wand" : "Punkt setzen";
    }
    if (hint.textContent !== text) hint.textContent = text;
    if (lastBig !== big) { main.textContent = big; lastBig = big; }
    const off = !target || (len !== null && len < MIN_LEG); if (main.disabled !== off) main.disabled = off;
    const g = guideFor(); if (g !== guideNow) { guideNow = g; show.replaceChildren(guide(g)); }
    const tag = phase.k === "start" && !needEdge() ? (phase.device ? "Außengerät" : "Anfang") : phase.k === "find" && (!onWall() || base) ? phase.what : "";
    if (crossTag.textContent !== tag) crossTag.textContent = tag;
    const noTag = !tag || !sheet.hidden; if (crossTag.hidden !== noTag) crossTag.hidden = noTag;
  }
  function update(): void {
    const r = run(), rm = phase.k === "draw" ? r!.room : phase.k === "start" ? phase.room : phase.k === "room" ? shape()!.room : s.runs[s.runs.length - 1]?.room ?? s.rooms[0].id;
    place.textContent = room(s, rm).name; total.textContent = phase.k === "room" || !s.runs.length && shapes(s).length ? "Raum aufnehmen" : `Gesamt ${s.rough ? "≈ " : ""}${fmt(totalLength(s))}`;
    undoB.disabled = !undoStack.length && !base && !(phase.k === "find" && phase.back); redoB.disabled = !redoStack.length;
    side.hidden = more.hidden = done.hidden = phase.k === "cal" || phase.k === "room"; ui.classList.toggle("au-one", phase.k === "cal" || phase.k === "room");
    shut_.hidden = !(phase.k === "room" && !phase.top && shape()!.pts.length > 2);
    peekB.hidden = !host.peek || phase.k === "cal" || phase.k === "find" || !(s.runs.some((r) => r.legs.length) || (s.shapes ?? []).some((x) => x.pts.length > 1));
    const d = phase.k === "draw";
    for (const b of side.querySelectorAll("button")) b.disabled = !d && !(b.id === "au-measure" && s.runs.some((x) => x.legs.length));
    more.disabled = !begunAny(s); done.disabled = !s.runs.some((x) => x.legs.length) && !shapes(s).length;
    ui.classList.toggle("au-sheeted", !sheet.hidden); paintMap(); size();
  }

  /* ---------- Punkt setzen ---------- */
  /** Punkt an der gezielten Stelle setzen; true = es gibt jetzt ein Ende, an dem etwas anschließen kann */
  function put(): boolean {
    const r = run(); if (!r || phase.k !== "draw") return false;
    if (target && dist(endOf(r), target) >= MIN_LEG) { step(); addLeg(r, target, phase.heading.surf); phase = { ...phase, heading: free(phase.heading.surf, lastDir(s, r)) }; return true; }
    return r.legs.length > 0;
  }
  function tap(): void {
    if (!target) { say("Ziele zuerst auf den Boden oder auf die Wand."); return; }
    if (needEdge()) { base = { p: target, n: facing() }; update(); return; }
    if (phase.k === "start") {
      const f = found!; step();
      begun(startRun(s, phase.room, f.p, { kind: phase.wall ? "wand" : "boden", n: f.n! }, phase.device ?? undefined).id);
    } else if (phase.k === "find") phase.done(found!);
    else if (phase.k === "room") corner(target);
    else if (phase.k === "cal") calSheet(target);
    else if (phase.k === "draw" && phase.heading.surf.kind === "boden") toWall();
    else if (phase.k === "draw" && put()) redraw();
  }
  /* ---------- Raum aufnehmen ---------- */
  function openRoom(roomId: string): void {
    step(); const x = startShape(s, roomId, sight ? toWorld(frame, { ...sight.o, z: 0 }) : frame.t);
    base = null; phase = { k: "room", id: x.id, top: false, tops: [] }; hideSheet(); redraw();
  }
  function corner(p: V3): void {
    const x = shape()!; if (phase.k !== "room") return;
    if (phase.top) {
      const tops = [...phase.tops, p.z - x.pts[0].z]; step(); x.height = tops.reduce((a, b) => a + b, 0) / tops.length; phase = { ...phase, tops };
      if (x.open) { delete x.open; const q = squareUp(x.pts); if (q) { x.raw = x.pts; x.pts = q; } }
      redraw(); roomSheet(x); return;
    }
    if (snapped) { closeRoom(); return; }
    if (x.pts.some((q) => dist(q, p) < 150)) { say("Hier ist schon eine Ecke. Ziele auf die nächste."); return; }
    step(); x.pts.push(p); redraw();
  }
  function closeRoom(): void { if (phase.k !== "room") return; step(); phase = { ...phase, top: true }; redraw(); }
  shut_.addEventListener("click", closeRoom);
  /** Raum fertig: Maße zeigen und berichtigen, dann Leitung oder Schluss */
  function roomSheet(x: Shape): void {
    const again = phase.k === "room" ? phase : null, body = h("div", { class: "au-list" }), info = h("p", { class: "au-p", id: "au-room-area" });
    const paint = () => {
      info.textContent = `≈ ${(areaOf(x) / 1e6).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} m². Tippe ein Maß ein, wenn du es nachgemessen hast.`;
      const field = (id: string, label: string, mm: number, set: (mm: number) => void) => { const text = fmt(mm).replace(" m", ""), f = num(id, text, "m", label); f.i.addEventListener("change", () => { const v = parseM(f.i.value); if (!v || v < 100) { f.i.value = text; return; } step(); set(v); redraw(); paint(); }); return f.el; };
      body.replaceChildren(...x.pts.map((p, i) => field(`au-wall-${i}`, `Wand ${i + 1}`, dist(p, x.pts[(i + 1) % x.pts.length]), (v) => setWall(x, i, v))), field("au-wall-h", "Raumhöhe", x.height ?? 0, (v) => { x.height = v; }));
    };
    const sq = h("input", { type: "checkbox", id: "au-square" }), q = squareUp(x.raw ?? x.pts); sq.checked = !!q && !!x.raw;
    sq.addEventListener("change", () => { step(); if (sq.checked) { x.raw ??= x.pts; x.pts = squareUp(x.raw) ?? x.pts; } else if (x.raw) { x.pts = x.raw; delete x.raw; } redraw(); paint(); }); paint();
    showSheet(`${room(s, x.room).name} ist aufgenommen`, info, ...(q ? [h("label", { class: "au-check" }, sq, h("span", { text: "Ecken genau rechtwinklig" }))] : []), body,
      row(btn("Fertig", () => { phase = { k: "idle" }; finish(); }, "primary", "au-room-done")),
      row(btn("Leitung hier anfangen", () => lineIn(x.room), "", "au-room-line"), ...(again ? [btn("Noch eine Ecke oben", () => { phase = again; hideSheet(); redraw(); }, "", "au-room-top")] : [])));
  }
  /** Leitung an einer Wand des aufgenommenen Raums anfangen */
  function lineIn(roomId: string): void { base = null; phase = { k: "start", device: null, room: roomId, wall: true }; hideSheet(); redraw(); }
  const begun = (id: string) => { base = null; drawOn(id); };
  /** „Wand“: Die Leitung ist am Boden an der Wand angekommen, ab jetzt geht es an ihr hoch */
  function toWall(): void {
    const r = run()!, from = endOf(r); if (!target || dist(from, target) < MIN_LEG) return;
    const dir = unit(add(target, from, -1)); step(); addLeg(r, target, { kind: "boden", n: UP });
    phase = { k: "draw", run: r.id, heading: jump("hoch", 90, dir, endSurf(r), dir) }; redraw();
  }
  main.addEventListener("click", tap); cross.addEventListener("click", tap);

  /* ---------- Fenster unten ---------- */
  function showSheet(title: string, ...body: (Node | string)[]): void { sheet.replaceChildren(h("h3", { text: title }), ...body); sheet.hidden = false; sheet.scrollTop = 0; update(); }
  function hideSheet(): void { sheet.hidden = true; update(); }
  const btn = (text: string, fn: () => void, cls = "", id = "") => { const b = h("button", { type: "button", class: `au-b ${cls}`, ...(id ? { id } : {}) }, text); b.addEventListener("click", fn); return b; };
  const row = (...b: HTMLElement[]) => h("div", { class: "au-row" }, ...b);
  const num = (id: string, value: string, unit: string, label: string) => { const i = h("input", { id, type: "text", inputmode: "decimal", value, placeholder: "offen", autocomplete: "off" }); return { i, el: h("label", { class: "au-num" }, h("span", { text: label }), i, h("em", { text: unit })) }; };

  let angle = 90;
  function jumpSheet(): void {
    const r = run(); if (!r) return;
    angle = 90;
    // die Strecke endet da, wohin jetzt gezielt wird; während das Fenster offen ist, bleibt der Punkt stehen
    const at = target && dist(endOf(r), target) >= MIN_LEG ? target : null, H0 = (phase as { heading: Heading }).heading;
    const dir = at ? unit(add(at, endOf(r), -1)) : lastDir(s, r), surf = H0.surf;
    const lookDir = sight ? dirToWorld(frame, sight.d) : v3(0, 1, 0);
    // gleich nach einer Ecke umentschieden: noch einmal von der alten Wand aus wählen
    const redo = !at && !!H0.corner, cSurf = redo ? endSurf(r) : surf, on = redo ? H0.lock : dir;
    const own = num("au-angle-own", "", "°", "Eigener Winkel");
    const chips = h("div", { class: "au-chips", role: "group", "aria-label": "Winkel" });
    const pads = h("div", { class: "au-pad" });
    const go = (k: Jump) => {
      const v = own.i.value.trim() ? Number(own.i.value.replace(",", ".")) : angle;
      if (!(v > 0 && v < 180)) { say("Bitte einen Winkel zwischen 1 und 179 Grad eingeben."); return; }
      const turnOff = k === "links" || k === "rechts", n = turnOff ? jump(k, v, dir, cSurf, lookDir) : jump(k, v, on, surf, lookDir);
      step(); if (at) addLeg(r, at, surf);
      phase = { k: "draw", run: r.id, heading: n }; hideSheet(); redraw();
      if (n.corner === "aussen") cornerSheet(r.id, n);
    };
    const wall = surf.kind === "wand", level = wall && dir && Math.abs(dir.z) < 0.5, flatDir = dir && Math.abs(dir.z) < 0.5 ? flat(dir) : null;
    // Waagrecht an der Wand gibt es nur zwei Ecken. „Links“ und „rechts“ ist da missverständlich, das Bild von oben nicht.
    const cornerPad = (k: "links" | "rechts") => {
      const n = jump(k, 90, dir, cSurf, lookDir), inner = n.corner === "innen";
      const b = h("button", { type: "button", class: `au-pad-b au-${k}`, "data-jump": k, "data-corner": n.corner! }, wayPic(mul(cSurf.n, -1), flatDir, n.lock!, [{ n: cSurf.n, from: flatDir, dir: null }, { n: n.surf.n, from: null, dir: n.lock }]), h("b", { text: inner ? "Innenecke" : "Außenecke" }), h("small", { text: inner ? "Wand kommt auf dich zu" : "Wand geht von dir weg" }));
      b.addEventListener("click", () => go(k)); return b;
    };
    const pad = (k: Jump, icon: string, text: string) => { const b = h("button", { type: "button", class: `au-pad-b au-${k}`, "data-jump": k }, svg(icon), h("b", { text })); b.addEventListener("click", () => go(k)); return b; };
    if (surf.kind !== "boden" && surf.kind !== "decke") pads.append(pad("hoch", I.up, "Hoch"));
    if (level) { pads.classList.add("au-corners"); pads.append(cornerPad("links"), cornerPad("rechts")); } else pads.append(pad("links", I.left, "Links abbiegen"), pad("rechts", I.right, "Rechts abbiegen"));
    if (surf.kind !== "boden") pads.append(pad("runter", I.down, "Runter"));
    const paint = () => chips.replaceChildren(...[90, 60, 45, 30, 20].map((a) => { const c = btn(`${a}°`, () => { angle = a; own.i.value = ""; paint(); }, angle === a && !own.i.value ? "on" : ""); c.dataset.angle = String(a); return c; }));
    own.i.addEventListener("input", paint); paint();
    showSheet("Abbiegen: Wie geht es weiter?", h("p", { class: "au-p", text: level ? "So sieht es von oben aus. Tippe an, was bei dir stimmt." : "Winkel ungefähr wählen, dann die Richtung antippen." }), ...(level ? [pads, chips, own.el] : [chips, own.el, pads]),
      ...(wall ? [row(btn("An der Decke weiter", () => go("decke"), "", "au-to-ceil"), btn("Am Boden weiter", () => go("boden"), "", "au-to-floor"))] : []), row(btn("Abbrechen", hideSheet)));
  }

  function setHole(): void {
    const r = run(); if (!r) return;
    if (!put()) { say("Zieh die Leitung zuerst bis zu der Stelle, an der sie durch die Wand geht."); return; }
    const surf = phase.k === "draw" ? phase.heading.surf : endSurf(r), dir = lastDir(s, r);
    // gleich nach einer Ecke ist klar, welche Wand gemeint ist
    const fresh = phase.k === "draw" && !!phase.heading.corner, ways = fresh ? [{ id: "wand", surf } as HoleWay] : holeWays(dir, surf);
    redraw();
    const drill = (w: HoleWay) => { step(); const d = endWithHole(s, r, w.surf, w.surf === surf ? undefined : surf); phase = { k: "idle" }; wayPoint = d.id; redraw(); holeSheet(d); };
    if (ways.length === 1) { drill(ways[0]); return; }
    const up = surf.kind === "wand" ? mul(surf.n, -1) : flat(dir!)!, NAME: Record<HoleWay["id"], string> = { wand: "Durch diese Wand", gerade: "Geradeaus", links: "Nach links", rechts: "Nach rechts", decke: "Hoch durch die Decke", boden: "Runter durch den Boden" };
    showSheet("Durch welche Wand geht es?", h("p", { class: "au-p", text: "So sieht es von oben aus. Der grüne Pfeil geht durch die Wand." }), h("div", { class: "au-pad au-ways" }, ...ways.map((w) => {
      const wallPic = w.surf.kind === "wand" ? [wayPic(up, flat(dir!), mul(w.surf.n, -1), [...(surf.kind === "wand" ? [{ n: surf.n, from: w.id === "gerade" ? flat(dir!) : null, dir: null }] : []), ...(w.surf === surf ? [] : [{ n: w.surf.n, from: null, dir: null }])], true)] : [svg(w.id === "decke" ? I.up : I.down)];
      const b = h("button", { type: "button", class: "au-pad-b", "data-way": w.id }, ...wallPic, h("b", { text: NAME[w.id] })); b.addEventListener("click", () => drill(w)); return b;
    })), row(btn("Abbrechen", hideSheet)));
  }
  /** Außenecke: Die neue Wand sieht man von hier nicht. Erst herumgehen, dann die Ecke noch einmal zeigen. */
  function cornerSheet(id: string, H: Heading): void {
    const r = s.runs.find((x) => x.id === id)!;
    showSheet("Geh um die Ecke", h("p", { class: "au-p", text: "Die nächste Wand siehst du von hier aus nicht. Geh herum, stell dich gerade vor sie und zeig die Ecke noch einmal." }),
      row(btn("Ich stehe vor der neuen Wand", () => goSpot({ run: r.id, atStart: false, text: "Ecke", p: endOf(r), surf: H.surf, room: r.room }, () => cornerSheet(id, H)), "primary", "au-corner-go")), row(btn("Ich sehe sie schon", hideSheet, "", "au-corner-stay"), btn("Falsche Ecke", () => { undoB.click(); }, "", "au-corner-wrong")));
  }
  /** Leitung kam an einer anderen Fläche an: hinter dem Loch an ihr weiter oder an der Wand mit dem Loch entlang? */
  function behindSheet(d: Hole, id: string): void {
    const side = d.side!, go_ = mul(d.surf.n, -1), up = d.surf.n, far = farSurf(d).n, r = rightOf(far), where = side.kind === "wand" ? "an der Seitenwand" : side.kind === "decke" ? "an der Decke" : "am Boden";
    const b = (key: string, pic: SVGSVGElement, t: string, sub: string, fn: () => void) => { const x = h("button", { type: "button", class: "au-pad-b", "data-behind": key }, pic, h("b", { text: t }), h("small", { text: sub })); x.addEventListener("click", fn); return x; };
    const wallHere = { n: far, from: null, dir: null };
    showSheet("Wie geht es hinter dem Loch weiter?", h("p", { class: "au-p", text: "So sieht es von oben aus." }), h("div", { class: "au-pad au-corners" },
      b("wand", wayPic(up, null, r, [wallHere], true), "An dieser Wand", "nach links, rechts, hoch oder runter", hideSheet),
      b("gerade", wayPic(up, null, go_, [wallHere, ...(side.kind === "wand" ? [{ n: side.n, from: null, dir: go_ }] : [])], true), "Geradeaus weiter", where, () => { step(); phase = { k: "draw", run: id, heading: { surf: side, lock: go_, ref: go_ } }; hideSheet(); redraw(); })));
  }
  /** gängige Wanddicken nur zum Antippen (cm); ohne Auswahl bleibt die Dicke offen */
  const THICK = ["11,5", "17,5", "24", "36,5"];
  /** Loch gesetzt: ein Fenster, ein großer Knopf. Dicke und Name sind freiwillig. */
  function holeSheet(d: Hole, name = nextRoomName(s)): void {
    phase = { k: "idle" }; wayPoint = d.id;
    const own = num("au-thick", d.thickness === null ? "" : String(d.thickness / 10).replace(".", ","), "cm", "Andere Dicke"), chips = h("div", { class: "au-chips", role: "group", "aria-label": "Wanddicke" });
    const paint = () => chips.replaceChildren(...["", ...THICK].map((t) => { const c = btn(t || "Weiß nicht", () => { own.i.value = t; paint(); }, own.i.value.trim() === t ? "on" : ""); c.dataset.thick = t; return c; }));
    own.i.addEventListener("input", paint); own.i.addEventListener("change", paint); paint();
    const room_ = h("input", { type: "text", id: "au-room", value: name, maxlength: "40", autocomplete: "off" });
    const extra = h("div", { class: "au-extra" }, h("b", { text: "Wie dick ist die Wand?" }), chips, own.el, h("label", { class: "au-num" }, h("span", { text: "Name vom Raum" }), room_)); extra.hidden = d.thickness === null;
    showSheet(`Loch ${d.n} ist gesetzt`, h("div", { class: "au-show" }, guide("raum")),
      h("ol", { class: "au-way" }, h("li", { text: "Geh in den nächsten Raum." }), h("li", { text: "Stell dich gerade vor die Wand mit dem Loch." }), h("li", { text: "Zeig erst auf die Bodenkante, dann auf das Loch." })),
      row(btn("Ich stehe im nächsten Raum", () => {
        const t = own.i.value.trim(), cm = t ? Number(t.replace(",", ".")) : null;
        if (cm !== null && !(cm > 0 && cm < 200)) { say("Bitte die Dicke in Zentimetern eingeben oder „Weiß nicht“ wählen."); return; }
        d.thickness = cm === null ? null : cm * 10; enterRoom(d, room_.value.trim() || nextRoomName(s));
      }, "primary", "au-next-room")),
      row(btn("Wanddicke und Raumname (freiwillig)", () => { extra.hidden = !extra.hidden; if (!extra.hidden) extra.scrollIntoView({ block: "nearest" }); }, "", "au-extra")), extra,
      row(btn("Zurück", () => undoB.click(), "", "au-hole-back"), btn("Woanders weiter", spotSheet), btn("Fertig", finish)));
  }
  function enterRoom(d: Hole, name: string): void {
    base = null; hideSheet();
    phase = { k: "find", what: `Loch ${d.n}`, p: d.p, surf: farSurf(d), room: "neu", back: () => holeSheet(d, name), done: (f) => {
      step();
      // Kamera-Welt so rücken, dass die Stelle innen genau hinter dem Loch liegt
      const to = farSide(d, d.thickness), n = farSurf(d).n, zFloor = groundZ();
      frame = reanchor(frame, f.p, to, f.n && Math.abs(f.n.z) < 0.5 ? f.n : null, Math.abs(n.z) < 0.5 ? n : null);
      const r = connectHole(s, d.id, name, d.thickness, false, zFloor + (to.z - f.p.z));
      base = null; wayPoint = null; scene?.setFrame(frame); drawOn(r.id); if (d.side && d.surf.kind === "wand") behindSheet(d, r.id); else say(`${name}: Zieh die Leitung jetzt vom Loch aus weiter.`);
    } }; redraw();
  }

  const KINDS: [DeviceKind, string][] = [["wandgeraet", "Wandgerät"], ["truhengeraet", "Truhengerät"], ["kassette", "Deckenkassette"], ["aussengeraet", "Außengerät"], ["deckengeraet", "Deckengerät"], ["einweg-kassette", "Einweg-Kassette"], ["kanalgeraet", "Kanalgerät"], ["standgeraet", "Standgerät"]];
  function deviceSheet(): void {
    const r = run(); if (!r) return;
    const at = target && dist(endOf(r), target) >= MIN_LEG ? target : null, H = (phase as { heading: Heading }).heading;
    if (!at && !r.legs.length) { say("Zieh die Leitung zuerst bis zum Anschluss vom Gerät."); return; }
    showSheet("Welches Gerät hängt hier?", h("div", { class: "au-grid" }, ...KINDS.map(([k, t]) => { const b = btn(t, () => {
      step(); if (at) addLeg(r, at, H.surf);
      const d = endWithDevice(s, r, k, H.surf); phase = { k: "idle" }; redraw();
      const next = () => showSheet(`${d.label} gesetzt`, h("p", { class: "au-p", text: "Geht die Leitung von hier noch weiter?" }), row(btn("Leitung fortführen", () => { step(); drawOn(continueFrom(s, r.id).id); }, "primary", "au-continue")), row(btn("Woanders weiter", spotSheet), btn("Fertig", finish)));
      next();
    }); b.dataset.device = k; return b; })), row(btn("Abbrechen", hideSheet)));
  }

  function alongSheet(then?: () => void): void {
    const a: Along = s.along ?? { second: true, duct: false, cond: false, elec: false };
    const cb = (k: keyof Along, text: string) => { const i = h("input", { type: "checkbox", id: `au-along-${k}` }); i.checked = a[k]; i.addEventListener("change", () => { a[k] = i.checked; }); return h("label", { class: "au-check" }, i, h("span", { text })); };
    showSheet("Was läuft mit?", h("p", { class: "au-p", text: "Zur Saugleitung. Gilt für das ganze Aufmaß und lässt sich später ändern." }),
      cb("second", "Flüssigkeitsleitung"), cb("duct", "Läuft im Kabelkanal"), cb("cond", "Kondensatleitung"), cb("elec", "Strom- und Kommunikationsleitung"),
      row(btn("Übernehmen", () => { s.along = { ...a }; hideSheet(); redraw(); then?.(); }, "primary", "au-along-ok")));
  }

  function lengthSheet(): void {
    const r = run(), H = phase.k === "draw" ? phase.heading : null, at = target;
    const body: Node[] = [];
    if (r && H) {
      const dir = H.lock ?? (at && dist(endOf(r), at) > MIN_LEG ? unit(add(at, endOf(r), -1)) : null);
      if (dir) {
        const f = num("au-len-now", at ? fmt(dist(endOf(r), at)).replace(" m", "") : "", "m", "Diese Strecke"); f.i.step = "0.01";
        body.push(f.el, row(btn("Genau so setzen", () => { const mm = parseM(f.i.value); if (!mm) { say("Bitte eine Länge in Metern eingeben, zum Beispiel 2,45."); return; } step(); addLeg(r, add(endOf(r), dir, mm), H.surf, true, at ? dist(endOf(r), at) : undefined); if (s.fit) refit(s); drawOn(r.id); }, "primary", "au-len-set")));
      }
    }
    if (s.runs.some((x) => x.legs.length)) {
      const fit = h("input", { type: "checkbox", id: "au-fit" }); fit.checked = !!s.fit;
      const list = h("div", { class: "au-list" }), info = h("p", { class: "au-p", id: "au-ratio", role: "status" });
      const paint = () => {
        const k = ratios(s), pct = (x: number) => `${x > 1 ? "+" : "−"}${Math.abs(Math.round((x - 1) * 100))} %`;
        info.textContent = s.fit && k.count ? `Andere Strecken angepasst: waagrecht ${pct(k.flat)}, senkrecht ${pct(k.up)}.` : "Tippe ein nachgemessenes Maß ein. Alles dahinter rückt mit.";
        list.replaceChildren(...legList(s).map((l) => {
          const text = fmt(l.mm).replace(" m", ""), f = num(`au-l-${l.run}-${l.i}`, text, "m", `${l.n}. ${l.name}${l.typed ? " ✓" : ""}`);
          f.i.addEventListener("change", () => { const mm = parseM(f.i.value); if (!mm) { f.i.value = text; return; } step(); setLength(s, l.run, l.i, mm); redraw(); paint(); });
          return f.el;
        }));
      };
      fit.addEventListener("change", () => { step(); s.fit = fit.checked; refit(s); redraw(); paint(); }); paint();
      body.push(h("h4", { text: "Gemessene Strecken" }), info, h("label", { class: "au-check" }, fit, h("span", { text: "Andere Kameramaße im Verhältnis mitrechnen" })), list);
    }
    showSheet("Maße berichtigen", ...body, row(btn("Schließen", hideSheet, "", "au-len-close")));
  }

  function spotSheet(): void {
    wayPoint = null;
    const list: HTMLElement[] = openHoles(s).map((d) => btn(`Loch ${d.n} → nächster Raum`, () => holeSheet(d), "wide"));
    for (const x of spots(s)) { const b = btn(x.text, () => goSpot(x), "wide"); b.dataset.spot = x.text; list.push(b); }
    // Raum aufnehmen und dort anfangen geht nur, solange das Handy seinen Platz kennt
    if (!mustFind) {
      for (const x of shapes(s)) if (!x.open) list.push(btn(`${room(s, x.room).name}: Leitung an der Wand anfangen`, () => lineIn(x.room), "wide"));
      const rm = (phase.k === "draw" ? run()!.room : s.runs[s.runs.length - 1]?.room) ?? s.rooms[0].id;
      if (!shapes(s).some((x) => x.room === rm)) { const b = btn(`Ecken von „${room(s, rm).name}“ aufnehmen`, () => openRoom(rm), "wide"); b.id = "au-spot-room"; list.push(b); }
    }
    showSheet("Wo geht es weiter?", h("div", { class: "au-list" }, ...list), row(btn("Neues Außengerät", () => { base = null; phase = { k: "start", device: "aussengeraet", room: s.rooms[0].id, wall: false }; hideSheet(); redraw(); }), ...(phase.k === "draw" ? [btn("Zurück", hideSheet)] : [btn("Fertig", finish)])));
  }
  function goSpot(x: Spot, back: () => void = spotSheet): void {
    // schon abgebogen, aber noch nichts gezogen: die neue Richtung gilt auch am neuen Platz
    const keep = !x.atStart && phase.k === "draw" && phase.run === x.run && phase.heading.lock ? phase.heading : null;
    if (keep) x = { ...x, surf: keep.surf };
    const go = () => { step(); drawOn((x.atStart ? anotherFromStart(s, x.run) : continueFrom(s, x.run)).id); if (keep && phase.k === "draw") { phase = { ...phase, heading: keep }; redraw(); } };
    // Man kann inzwischen woanders stehen: erst den bekannten Punkt zeigen
    base = null; hideSheet();
    const rm = s.runs.find((r) => r.id === x.run)!.room, what = x.text.replace(/ \(.*/, "");
    const set = (from: V3, nFrom: V3 | null, nTo: V3 | null) => { frame = reanchor(frame, from, x.p, nFrom, nTo); scene?.setFrame(frame); mustFind = false; base = null; go(); };
    const was = phase, ret = () => { base = null; phase = was; redraw(); back(); };
    phase = { k: "find", what, p: x.p, surf: x.surf, room: rm, back: ret, done: (f) => {
      if (x.surf.kind === "wand") { set(f.p, f.n, x.surf.n); return; }
      // Boden/Decke: Nach einem Neustart fehlt die Richtung, die zeigt das andere Ende der Strecke. Sonst kennt das Handy sie noch.
      const o = otherEnd(x), dir = o && flat(add(o, x.p, -1));
      if (!mustFind || !dir || Math.abs(o!.z - x.p.z) > 50) { set(f.p, null, null); return; }
      const p1 = f.p;
      phase = { k: "find", what: "Anderes Ende", p: o!, surf: x.surf, room: rm, back: ret, text: "Jetzt das andere Ende dieser Strecke anzielen.", done: (g) => { const d = flat(add(g.p, p1, -1)); if (!d || dist(g.p, p1) < 200) { say("Das ist noch dieselbe Stelle. Ziele auf das andere Ende."); return; } set(p1, d, dir); } }; redraw();
    } }; redraw();
  }
  const otherEnd = (x: Spot): V3 | null => { const P = points(s.runs.find((r) => r.id === x.run)!); return (x.atStart ? P[1] : P[P.length - 2]) ?? null; };
  /** Leitung am letzten Punkt von einem neuen Standort aus fortsetzen */
  function moveSheet(): void {
    const r = run(); if (!r) return;
    put(); redraw();
    showSheet("Standort wechseln", h("div", { class: "au-show" }, guide("standort")), h("p", { class: "au-p", text: "Merk dir die Stelle, auf die du gerade gezielt hast, zum Beispiel eine Fuge oder ein Stück Klebeband. Geh dann dorthin, wo du besser siehst, und zeig sie noch einmal." }),
      row(btn("Ich stehe am neuen Platz", () => goSpot({ run: r.id, atStart: false, text: "Letzter Punkt", p: endOf(r), surf: (phase as { heading: Heading }).heading.surf, room: r.room }, moveSheet), "primary", "au-moved")), row(btn("Hier bleiben", hideSheet)));
  }
  more.addEventListener("click", spotSheet);

  /** Was mitläuft, wird erst am Schluss gefragt, damit beim Messen nichts dazwischenkommt */
  /** Plan oder 3D zeigen, die Kamera wartet solange im Hintergrund */
  function peek(then: "plan" | "3d"): boolean {
    if (!host.peek) return false;
    const out = structuredClone(s); out.shapes = out.shapes?.filter((x) => x.pts.length > 1);
    let timer = 0, over = false;
    const quit = () => { if (over) return; over = true; clearTimeout(timer); document.removeEventListener("visibilitychange", gone); if (!onward) try { localStorage.removeItem(KEY); } catch { /* egal */ } shut(); };
    const gone = () => { if (document.hidden) quit(); };
    const got = host.peek(out, then, { end: quit, back: () => {
      if (over) return; over = true; clearTimeout(timer); document.removeEventListener("visibilitychange", gone);
      document.body.append(root); document.documentElement.classList.add("au-open"); tracker?.pause?.(false); size(); hideSheet(); redraw();
      if (phase.k === "idle") spotSheet();
    } });
    if (!got) return false;
    s.sheet = got.sheet; if (out.runs.some((r) => r.legs.length) || shapes(out).length) s.yaw = got.yaw;
    save(); hideSheet(); tracker?.pause?.(true); root.remove(); document.documentElement.classList.remove("au-open");
    document.addEventListener("visibilitychange", gone); timer = window.setTimeout(quit, AWAY_MS);
    return true;
  }
  function finish(): void { if (s.along === null && s.runs.length) alongSheet(summary); else summary(); }
  function summary(): void {
    phase = phase.k === "draw" ? phase : { k: "idle" };
    const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
    const open = s.holes.filter((x) => x.thickness === null).length;
    const rooms = shapes(s).filter((x) => !x.open);
    const list = h("ul", { class: "au-sum" }, ...rooms.map((x) => h("li", {}, h("b", { text: room(s, x.room).name }), `: ≈ ${(areaOf(x) / 1e6).toLocaleString("de-DE", { maximumFractionDigits: 1 })} m², Höhe ${x.height === null ? "offen" : fmt(x.height)}`)), h("li", {}, h("b", { id: "au-sum-len", text: `≈ ${fmt(totalLength(s))}` }), " Leitungsweg"),
      h("li", {}, h("b", { text: n(s.devices.length, "Gerät", "Geräte") }), s.devices.length ? `: ${s.devices.map((d) => { const z = heightIn(s, d.room, d.p); return `${d.label}${z !== null && z > 50 ? ` (Höhe ${fmt(z)})` : ""}`; }).join(", ")}` : ""),
      h("li", {}, h("b", { text: n(s.holes.length, "Durchbruch", "Durchbrüche") }), open ? `, davon ${open} ohne Wanddicke` : ""),
      h("li", {}, h("b", { text: n(s.rooms.length, "Bereich", "Bereiche") }), `: ${s.rooms.map((r) => r.name).join(", ")}`));
    const end = (then: "plan" | "3d" | "bom" | "sales") => () => { if ((then === "plan" || then === "3d") && peek(then)) return; const out = s, on = onward; if (!on) try { localStorage.removeItem(KEY); } catch { /* egal */ } shut(); if (on) host.update?.(out, then); else host.finish(out, then); };
    showSheet("Aufmaß fertig?", list, h("p", { class: "au-p", text: `Kameramaße sind ungefähr. Wichtige Längen bitte nachmessen und unter „Maße“ berichtigen.` }),
      row(btn("Plan ansehen (2D)", end("plan"), "primary", "au-end-plan"), btn("3D-Ansicht", end("3d"), "", "au-end-3d")), row(btn("Stückliste", end("bom"), "", "au-end-bom"), btn("Angebot / Rechnung", end("sales"), "", "au-end-sales")),
      row(btn("Weiter messen", () => { hideSheet(); if (phase.k === "idle") spotSheet(); }, "", "au-back")));
  }
  done.addEventListener("click", finish);

  /* ---------- Start und Ende ---------- */
  function shut(): void { try { tracker?.stop(); } catch { /* schon zu */ } tracker = null; scene?.dispose(); window.removeEventListener("resize", size); root.remove(); document.documentElement.classList.remove("au-open"); host.closed?.(); }
  close.addEventListener("click", () => {
    if (phase.k === "cal") { stopCal(); return; }
    if (phase.k === "room" && shape()!.pts.length < 2) { s.shapes = s.shapes?.filter((x) => x.pts.length > 1); }
    if (!begunAny(s)) { host.drop?.(); shut(); return; }
    if (onward) { showSheet("Zurück zum Plan?", row(btn("Übernehmen und zum Plan", () => { shut(); host.update?.(s, "plan"); }, "primary", "au-keep")), row(btn("Verwerfen", () => { host.drop?.(); shut(); }), btn("Weiter messen", () => { hideSheet(); if (phase.k === "idle") spotSheet(); }))); return; }
    showSheet("Aufmaß unterbrechen?", h("p", { class: "au-p", text: "Der Stand bleibt auf diesem Handy gespeichert. Beim nächsten Öffnen kannst du weitermachen." }), row(btn("Unterbrechen", () => { save(); shut(); }, "primary"), btn("Weiter messen", () => { hideSheet(); if (phase.k === "idle") spotSheet(); })));
  });
  /* ---------- Handy abgleichen ---------- */
  const tiltNow = () => { const t = Number(localStorage.getItem(K_TILT)); return Number.isFinite(t) && Math.abs(t) <= 8 ? t : 0; };
  /** Einmal muss das Handy abgeglichen sein, sonst sind lange Strecken deutlich falsch */
  const calibrated = () => localStorage.getItem(K_TILT) !== null;
  let calEye = 0, held: Survey | null = null, afterCal: (() => void) | null = null;
  /** Abgleich vor dem ersten Messen: erklären, zielen, Maß antippen, danach geht es an derselben Stelle gleich los */
  function calIntro(): void {
    const next = afterCal;
    showSheet("Einmal vorab: Handy abgleichen", h("div", { class: "au-show" }, guide("band")),
      h("ol", { class: "au-way" }, h("li", { text: "Leg einen Zollstock ganz ausgeklappt gerade vor dich auf den Boden. Ein Maßband geht auch." }), h("li", { text: "Stell dich an den Anfang. Das Handy ist genau darüber." }), h("li", { text: "Ziele auf das Ende und tippe auf den großen Knopf." })),
      row(btn("Der Zollstock liegt", hideSheet, "primary", "au-cal-go")), ...(next ? [row(btn("Ohne Abgleich messen (ungenauer)", () => { hideSheet(); afterCal = null; held = null; next(); }, "", "au-cal-skip"))] : []));
  }
  function stopCal(): void { afterCal = null; tracker?.stop(); tracker = null; phase = { k: "idle" }; if (held) s = held; held = null; intro(); }
  function calSheet(p: V3): void {
    const far = Math.hypot(p.x, p.y), f = num("au-cal-len", "", "m", "Länge bis dort"), chips = h("div", { class: "au-chips", role: "group", "aria-label": "Länge" });
    const paint = () => chips.replaceChildren(...[["2", "Zollstock 2 m"], ["3", "Maßband 3 m"]].map(([v, t]) => { const c = btn(t, () => { f.i.value = v; paint(); }, f.i.value.trim() === v ? "on" : ""); c.dataset.len = v; return c; }));
    f.i.addEventListener("input", paint); f.i.addEventListener("change", paint); paint();
    showSheet("Wie weit ist es wirklich?", h("p", { class: "au-p", text: `Die Kamera misst ${fmt(far)}.` }), chips, f.el, row(btn("Übernehmen", () => {
      const mm = parseM(f.i.value); if (!mm || mm < 1000) { say("Bitte die Länge in Metern eingeben, mindestens 1 Meter."); return; }
      const t = tiltFix(calEye, far, mm, tiltNow());
      if (t === null) { say("Das passt nicht zusammen. Bitte prüfe die Handyhöhe und das Maß und ziele noch einmal."); return; }
      localStorage.setItem(K_TILT, String(t));
      const next = afterCal; if (!next) { stopCal(); return; }
      afterCal = null; held = null; tracker?.adjust?.(t); hideSheet(); next(); say("Handy ist abgeglichen. Jetzt geht es los.");
    }, "primary", "au-cal-ok")), row(btn("Noch einmal zielen", hideSheet)));
  }
  /** `prep` stellt das Aufmaß ein, sobald gemessen wird; fehlt es, wird nur abgeglichen */
  async function begin(t: Tracker, resume: boolean, prep: (() => void) | null): Promise<void> {
    const cal = !prep || !calibrated();
    if (cal) { held = s; s = emptySurvey(); undoStack = []; frame = FRAME0; phase = { k: "cal" }; } else prep();
    tracker = t; scene = new SurveyScene(tags); scene.setFrame(frame);
    t.onSight = look;
    t.onEnd = () => { tracker = null; save(); if (held) { s = held; held = null; } afterCal = null; phase = { k: "idle" }; intro("Die Kamera wurde beendet. Dein Stand ist noch da."); };
    root.classList.remove("au-intro"); introBox.remove(); ui.classList.remove("au-off");
    try { await t.start(stage, scene.scene); }
    catch (e) { t.stop(); tracker = null; if (held) { s = held; held = null; } phase = { k: "idle" }; intro(failText(e)); return; }
    lostAt = 0; base = null; wayPoint = null; redoStack = [];
    const ready = () => { if (cal) prep!(); measure(resume); };
    if (cal) { afterCal = prep && ready; redraw(); calIntro(); return; }
    ready();
  }
  function measure(resume: boolean): void {
    s.rough = true; s.fit ??= true;
    if (resume) { mustFind = true; phase = { k: "idle" }; redraw(); spotSheet(); return; }
    // Am Außengerät: Wo man steht, fängt die Leitung an. An der Wand wird der Anfang gezeigt.
    if (startRoom) { phase = { k: "idle" }; openRoom(s.rooms[0].id); undoStack = []; update(); }
    else if (startWall) { phase = { k: "start", device: startDevice, room: s.rooms[0].id, wall: true }; redraw(); }
    else drawOn(startRun(s, s.rooms[0].id, v3(0, 0, 0), { kind: "boden", n: UP }, "aussengeraet").id);
  }
  const failText = (e: unknown): string => { const n = (e as Error)?.name; return /Bewegungssensor/.test((e as Error)?.message ?? "") ? "Der Bewegungssensor wurde nicht freigegeben. Ohne ihn weiß die Seite nicht, wohin das Handy zeigt. Erlaube ihn im Browser für diese Seite und versuche es noch einmal." : n === "NotAllowedError" ? "Die Kamera wurde nicht freigegeben. Erlaube sie im Browser für diese Seite und versuche es noch einmal." : n === "NotFoundError" ? "Auf diesem Gerät wurde keine Kamera gefunden." : "Die Kamera lässt sich gerade nicht starten. Schließe andere Apps, die sie benutzen, und versuche es noch einmal."; };

  const introBox = h("div", { class: "au-start", id: "au-start" });
  /** Erste Frage: Für welchen Bereich wird gemessen? Gesperrte Bereiche sind zu sehen, aber nicht wählbar. */
  let shared_ = !!host.together?.on;
  const tint = () => root.classList.toggle("au-shared", shared_);
  function chooseTrade(problem = ""): void {
    ui.classList.add("au-off"); root.classList.add("au-intro"); tint();
    const go = host.together, box = h("div", { class: "au-share-box" });
    const next = async (t: Trade, b: HTMLButtonElement) => {
      if (!go || (!shared_ && !go.on) || (shared_ && go.on)) { intro(); introBox.scrollTop = 0; return; }
      if (!shared_) { go.leave(); intro(); introBox.scrollTop = 0; return; }
      introBox.querySelectorAll("button").forEach((x) => (x.disabled = true)); b.querySelector("span")!.textContent = "Raum wird angelegt …";
      try { await go.open(t.name); roomStep(); }
      catch { chooseTrade("Der gemeinsame Raum ließ sich nicht anlegen. Prüfe die Internetverbindung und versuche es noch einmal, oder miss erst einmal einzeln."); }
    };
    const tile = (t: Trade) => {
      const b = h("button", { type: "button", class: "au-trade", "data-trade": t.id }, tradeIcon(t.id), h("b", { text: t.name }), h("span", { text: t.text }), ...(t.ready ? [] : [h("em", { text: "Coming Soon" })]));
      b.disabled = !t.ready; b.addEventListener("click", () => void next(t, b)); return b;
    };
    const mode = (all: boolean, ic: string, title: string, text: string) => {
      const b = h("button", { type: "button", class: `au-who${all ? " au-who-all" : ""}`, "data-who": all ? "gemeinsam" : "einzeln", "aria-pressed": String(shared_ === all) }, icon(ic, 26), h("b", { text: title }), h("span", { text }));
      b.addEventListener("click", () => { if (shared_ !== all) { shared_ = all; chooseTrade(); } }); return b;
    };
    if (go && shared_ && !go.on) {
      const name = h("input", { type: "text", id: "au-name", value: go.name, maxlength: "40", placeholder: "z. B. Marcel", autocomplete: "nickname" }); name.addEventListener("input", () => { go.name = name.value; });
      box.append(h("label", { class: "au-namerow" }, h("span", { text: "Dein Name im Raum" }), name), h("p", { class: "au-p", id: "au-share-note", text: `${go.bringsPlan ? "Dein aktueller Plan kommt mit in den Raum. " : ""}${go.note}` }));
    } else if (go?.on) box.append(h("p", { class: "au-p", text: shared_ ? "Du bist schon in einem gemeinsamen Raum. Dort misst du weiter." : "Du verlässt dann den gemeinsamen Raum. Er bleibt unter „Räume“ und du kannst wieder hinein." }));
    const x = h("button", { type: "button", class: "au-x", "aria-label": "Schließen" }, "✕"); x.addEventListener("click", shut);
    introBox.replaceChildren(h("header", {}, h("h2", { text: "Maß nehmen mit Kamera" }), x), ...(problem ? [h("p", { class: "au-warn", id: "au-problem", text: problem })] : []),
      ...(go ? [h("div", { class: "au-whos", role: "group", "aria-label": "Einzeln oder gemeinsam" }, mode(false, "person", "Einzeln", "Nur für mich"), mode(true, "people", "Gemeinsam", "Andere sehen live zu")), ...(box.childElementCount ? [box] : [])] : []),
      h("p", { class: "au-q", text: "Für welchen Bereich misst du?" }), h("div", { class: "au-trades", role: "group", "aria-label": "Bereich" }, ...TRADES.map(tile)));
    if (!introBox.isConnected) root.append(introBox);
  }
  /** Raum ist offen: Link weitergeben, dann weiter zum Messen */
  function roomStep(): void {
    const go = host.together!; tint();
    const who = h("p", { class: "au-people", id: "au-people", role: "status" });
    const count = () => { const { now, max } = go.people; who.textContent = now > 1 ? `Im Raum: ${now} von ${max}. ${now === 2 ? "Eine Person sieht" : `${now - 1} Personen sehen`} schon zu.` : `Im Raum: ${now} von ${max}. Es ist noch niemand dazugekommen.`; };
    count(); go.onPeople = () => { if (who.isConnected) count(); };
    const x = h("button", { type: "button", class: "au-x", "aria-label": "Schließen" }, "✕"); x.addEventListener("click", shut);
    const links = go.links();
    introBox.replaceChildren(h("header", {}, h("h2", { text: "Gemeinsamer Raum ist offen" }), x),
      h("p", { class: "au-p", text: links.length ? "Schick den Link weiter. Wer ihn öffnet, sieht live in 3D zu oder arbeitet im Plan mit." : "Links kann nur weitergeben, wer den Raum angelegt hat." }),
      ...links, who, row(btn("Weiter zum Messen", () => { intro(); introBox.scrollTop = 0; }, "primary", "au-room-go")),
      h("p", { class: "au-p", text: "Du musst nicht warten. Wer später dazukommt, sieht sofort den aktuellen Stand." }));
    introBox.scrollTop = 0;
  }
  function intro(problem = ""): void {
    ui.classList.add("au-off"); root.classList.add("au-intro"); scene?.dispose(); tags.replaceChildren(); sheet.hidden = true;
    const old = onward ? s : begunAny(s) ? s : readSurvey(localStorage.getItem(KEY)), from = host.resume;
    const eye = num("au-eye", localStorage.getItem(K_EYE) ?? "", "cm", "So hoch hältst du das Handy");
    // Beispiel im leeren Feld: Dort fängt auch das Drehrad an, sonst dreht man von 10 cm hoch
    eye.i.placeholder = "z. B. 140"; eye.i.min = "50"; eye.i.max = "250";
    const mode = h("p", { class: "au-p au-mode", id: "au-mode", role: "status" }); mode.hidden = true;
    const go = h("button", { type: "button", class: "au-b primary", id: "au-go" }), cont = h("button", { type: "button", class: "au-b", id: "au-resume" }, "Angefangenes Aufmaß fortsetzen");
    const pick = h("div", { class: "au-pick", role: "group", "aria-label": "Wo fängst du an?" }), hang = h("label", { class: "au-check" });
    const hung = h("input", { type: "checkbox", id: "au-hung" }); hang.append(hung, h("span", { text: "Das Außengerät hängt dort an der Wand" }));
    hung.checked = startWall && !!startDevice; hung.addEventListener("change", () => { startDevice = hung.checked ? "aussengeraet" : null; });
    const card = (wall: boolean, g: Guide, title: string, text: string, rm = false) => { const is = startRoom === rm && (rm || startWall === wall), b = h("button", { type: "button", class: `au-card${is ? " on" : ""}${rm ? " au-card-wide" : ""}`, "data-from": rm ? "raum" : wall ? "wand" : "geraet", "aria-pressed": String(is) }, guide(g), h("b", { text: title }), h("span", { text })); b.addEventListener("click", () => { startRoom = rm; startWall = wall; startDevice = wall && !hung.checked ? null : "aussengeraet"; paint(); }); return b; };
    const paint = () => {
      pick.replaceChildren(card(false, "geraet", "Am Außengerät", "Stell dich direkt ans Gerät."), card(true, "punkt", "An der Wand", "Stell dich gerade davor."), card(false, "ecken", "Raum aufnehmen", "Freiwillig: Ecken nacheinander antippen, schon steht der Raum in 3D.", true));
      hang.hidden = !startWall || startRoom; go.textContent = startRoom ? "Ich stehe im Raum" : startWall ? "Ich stehe vor der Wand" : "Ich stehe am Außengerät";
    };
    paint();
    const more_ = from && !begunAny(s) ? h("button", { type: "button", class: `au-b${from.straight ? " primary" : ""}`, id: "au-onward" }, `An „${from.name}“ weitermessen`) : null;
    const set = calibrated(), cal = h("div", { class: "au-cal" }, guide("band"), h("div", {}, h("b", { text: set ? "Handy ist abgeglichen ✓" : "Leg einen Zollstock bereit" }), h("p", { class: "au-p", text: set ? "Das gilt für dieses Handy. Neu abgleichen nur, wenn du es anders hoch hältst oder die Maße nicht passen." : "Vor dem ersten Messen gleichst du dein Handy einmal damit ab. Das dauert nur kurz und macht die Maße genauer." }), ...(set ? [h("button", { type: "button", class: "au-b", id: "au-cal" }, "Neu abgleichen")] : [])));
    const x = h("button", { type: "button", class: "au-x", "aria-label": "Schließen" }, "✕"); x.addEventListener("click", shut);
    const area = h("button", { type: "button", class: "au-area", id: "au-area", "aria-label": "Bereich Klima, ändern" }, tradeIcon("klima"), h("b", { text: "Klima" }), h("span", { text: "Bereich ändern" })); area.addEventListener("click", () => chooseTrade());
    shared_ = !!host.together?.on; tint();
    const together = h("button", { type: "button", class: "au-area au-area-all", id: "au-together" }, icon("people", 26), h("b", { text: "Gemeinsam" }), h("span", { text: "Link zeigen" })); together.addEventListener("click", roomStep);
    introBox.replaceChildren(h("header", {}, h("h2", { text: "Maß nehmen mit Kamera" }), x), ...(host.resume?.straight ? [] : [area]), ...(host.together?.on ? [together] : []), ...(problem ? [h("p", { class: "au-warn", id: "au-problem", text: problem })] : []),
      ...(more_ && from!.straight ? [h("p", { class: "au-p", text: "Du zeigst der Kamera zuerst eine Stelle, die schon im Plan ist. Von dort geht es weiter." })] : [h("p", { class: "au-q", text: "Wo fängst du an?" }), pick, hang]),
      h("div", { class: "au-height" }, guide("hoehe"), h("div", {}, eye.el, h("p", { class: "au-p", text: "Einmal vom Boden bis zum Handy messen. Danach merkt es sich das Handy. Beim Messen immer so halten." }))), mode,
      ...(more_ && from!.straight ? [row(more_)] : [row(go), ...(more_ ? [row(more_)] : []), ...(old ? [row(cont)] : [])]), cal, h("p", { class: "au-p", text: "Du bleibst stehen und bewegst nur das Handy. Das Kamerabild bleibt auf deinem Handy. Es wird nicht gespeichert und nicht verschickt." }));
    if (!introBox.isConnected) root.append(introBox);
    const tell = (t: string) => { mode.textContent = t; mode.hidden = false; };
    const make = (): Tracker | null => {
      if (given) return given;
      const cm = Number(eye.i.value.replace(",", "."));
      if (!(cm >= 50 && cm <= 250)) { tell("Bitte eintragen, wie hoch du das Handy hältst (50 bis 250 cm)."); eye.i.focus(); return null; }
      localStorage.setItem(K_EYE, eye.i.value); calEye = cm * 10; return new TiltTracker(calEye, tiltNow());
    };
    more_?.addEventListener("click", () => { const t = make(); if (!t) return; void begin(t, true, () => { onward = true; s = structuredClone(from!.survey); undoStack = []; frame = FRAME0; }); });
    cal.querySelector("button")?.addEventListener("click", () => { const t = make(); if (t) void begin(t, false, null); });
    go.addEventListener("click", () => { const t = make(); if (!t) return; void begin(t, false, () => { onward = false; s = emptySurvey(startRoom ? "Raum 1" : undefined); undoStack = []; frame = FRAME0; }); });
    cont.addEventListener("click", () => { const t = make(); if (!t || !old) return; void begin(t, true, () => { s = old; undoStack = []; frame = FRAME0; }); });
    if (!given && !navigator.mediaDevices?.getUserMedia) { tell("Hier ist keine Kamera verfügbar."); go.disabled = cont.disabled = true; }
  }
  // Wer im Plan auf „Weiter messen“ tippt, hat den Bereich schon
  if (host.resume?.straight) intro(); else chooseTrade();
  return { get survey() { return s; }, get phase() { return phase.k; }, close: shut, root } as AufmassHandle;
}
