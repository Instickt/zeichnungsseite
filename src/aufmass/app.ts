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
import { MIN_LEG, addLeg, aim, anotherFromStart, connectHole, continueFrom, emptySurvey, endOf, endSurf, endWithDevice, endWithHole, farSide, farSurf, heightIn, jump, lastDir, nextRoomName, onPlane, openHoles, points, readSurvey, rightOf, room, setLength, legList, ratios, refit, spots, startRun, totalLength, type Along, type Heading, type Hole, type Jump, type Spot, type Surface, type Survey } from "./survey";
import { fmt, parseM } from "./text";
import { guide, type Guide } from "./guide";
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
  | { k: "idle" };

export interface AufmassHost {
  finish(s: Survey, then: "plan" | "3d" | "bom" | "sales"): void;
  toast(m: string, error?: boolean): void;
  /** Aufmaß aus dem Plan weiterführen; `straight` = gleich anbieten statt nur als zweiter Knopf */
  resume?: { survey: Survey; name: string; straight: boolean };
  /** weitergeführtes Aufmaß zurück in sein Blatt */
  update?(s: Survey, then: "plan" | "3d" | "bom" | "sales"): void;
  /** Oberfläche ist zu (auch nach „Fertig“) */
  closed?(): void;
}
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
  let startDevice: DeviceKind | null = "aussengeraet", startWall = false;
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
  const sheet = h("div", { class: "au-sheet", id: "au-sheet", role: "dialog", "aria-modal": "false" });
  const show = h("button", { type: "button", class: "au-guide", id: "au-guide", "aria-label": "Anleitung größer oder kleiner" }); show.addEventListener("click", () => show.classList.toggle("big"));
  const note = h("p", { class: "au-note", role: "alert" }); note.hidden = true;
  const ui = h("div", { class: "au-ui" }, tags,
    h("header", { class: "au-top" }, close, h("div", { class: "au-head" }, place, total), undoB, redoB),
    cross, crossTag, live, show, side, note, h("footer", { class: "au-foot" }, hint, h("div", { class: "au-foot-row" }, more, main, done)), sheet);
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

  /* ---------- Stand ---------- */
  const save = () => { if (onward || phase.k === "cal") return; try { if (s.runs.length) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch { /* voll */ } };
  const now = () => JSON.stringify({ s, phase: phase.k === "draw" ? phase : null, frame, wayPoint });
  const step = () => { undoStack.push(now()); redoStack = []; if (undoStack.length > 100) undoStack.shift(); };
  const redraw = () => { note.hidden = true; save(); scene?.draw(blind() ? emptySurvey() : s, here()); update(); };
  /** Der neue Standort ist noch unbekannt: Bis zum bestätigten Punkt wäre jede Markierung an der falschen Stelle */
  const blind = (): boolean => phase.k === "find";
  /** Raum, in dem gerade gemessen wird */
  const here = (): string | null => (phase.k === "draw" ? run()?.room ?? null : phase.k === "find" ? phase.room ?? null : null);
  const run = () => (phase.k === "draw" ? s.runs.find((r) => r.id === (phase as { run: string }).run) ?? null : null);
  const free = (surf: Surface, ref: V3 | null = null): Heading => ({ surf, lock: null, ref });
  const drawOn = (id: string) => { const r = s.runs.find((x) => x.id === id)!; phase = { k: "draw", run: id, heading: free(endSurf(r), lastDir(s, r)) }; base = null; hideSheet(); redraw(); };
  function load(u: string): void {
    const o = JSON.parse(u) as { s: Survey; phase: Phase | null; frame: Frame; wayPoint: string | null };
    s = o.s; frame = o.frame; scene?.setFrame(frame); wayPoint = o.wayPoint; base = null; hideSheet();
    const hole = wayPoint && s.holes.find((x) => x.id === wayPoint);
    phase = o.phase ?? (s.runs.length ? { k: "idle" } : { k: "start", device: startDevice, room: s.rooms[0].id, wall: startWall }); redraw();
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
    } else if (ray && phase.k !== "idle") target = seek(ray);
    scene?.drawLive(phase.k === "draw" ? { from: endOf(run()!), to: target, heading: phase.heading, snapped } : null, s.along);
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
    if (onWall() && base) { p = onPlane(ray, base.p, base.n); n = base.n; }
    else if (phase.k === "find" && phase.surf.kind === "decke") { p = onPlane(ray, phase.p, phase.surf.n); n = phase.surf.n; }
    else { p = ground(ray); n = UP; }
    found = p && { p, n }; return p;
  }
  /** Wand quer zur Blickrichtung */
  const facing = (): V3 => mul(flat(dirToWorld(frame, sight!.d)) ?? v3(0, 1, 0), -1);

  /** welchen Schritt die kleine Figur gerade vormacht */
  function guideFor(): Guide {
    if (phase.k === "start" || phase.k === "find") return onWall() ? (base ? (phase.k === "find" && phase.room === "neu" ? "loch" : "punkt") : "fuss") : phase.k === "find" && phase.surf.kind === "decke" ? "decke" : "boden";
    if (phase.k !== "draw") return phase.k === "cal" ? "band" : "boden";
    const H = phase.heading;
    if (H.surf.kind === "boden") return run()!.device && !run()!.legs.length ? "geraet" : "boden";
    if (H.surf.kind === "decke") return "decke";
    if (!H.lock) return "frei";
    return Math.abs(H.lock.z) > 0.7 ? (H.lock.z > 0 ? "hoch" : "runter") : dot(H.lock, rightOf(H.surf.n)) > 0 ? "rechts" : "links";
  }
  const EDGE = "Stell dich gerade vor die Wand. Ziele auf die Kante, an der die Wand auf den Boden trifft.";
  let guideNow: Guide | null = null;
  function aimText(): void {
    const lost = lostAt > 0 && performance.now() - lostAt > 400;
    const len = phase.k === "draw" && target ? dist(endOf(run()!), target) : null;
    // Die Zahl nur ab und zu erneuern: ruhiger zu lesen, und das Handy muss den Text nicht in jedem Bild neu setzen
    const now = performance.now(), which = phase.k === "draw" && len !== null ? `${phase.run} ${run()!.legs.length}` : "";
    if (which !== liveFor || now - liveAt > LIVE_MS) { const t = len === null ? "" : `≈ ${fmt(len)}`; if (live.textContent !== t) live.textContent = t; if (live.hidden === !!t) live.hidden = !t; liveAt = now; liveFor = which; }
    cross.classList.toggle("ok", !!target); cross.classList.toggle("snap", !!target && snapped);
    let text = "", big = "";
    if (lost) { text = "Der Neigungssensor meldet nichts. Bewege das Handy. Bleibt es dabei, erlaube im Browser „Bewegung und Ausrichtung“ und starte neu."; big = "Warte auf den Sensor …"; }
    else if (phase.k === "start") {
      if (onWall() && !base) { text = EDGE; big = "Wand"; }
      else { text = phase.wall ? "Jetzt auf die Stelle an der Wand zielen, an der die Leitung anfängt." : "Ziele auf den Boden, wo das Außengerät steht."; big = "Start"; }
    } else if (phase.k === "find") {
      const two = onWall(), hole = phase.room === "neu";
      if (two && !base) { text = `Schritt 1 von 2: ${EDGE}`; big = "Wand"; } else { text = phase.text ?? `${two ? "Schritt 2 von 2: " : ""}${hole ? "Zieh das Handy jetzt zum Loch, aus dem die Leitung kommt." : `${phase.what}: Ziele genau auf diese Stelle.`}`; big = hole ? "Hier ist das Loch" : "Hier ist es"; }
    } else if (phase.k === "cal") {
      text = "Handy über den Anfang vom Zollstock halten und genau auf sein Ende zielen."; big = "Hier ist das Ende";
    } else if (phase.k === "draw") {
      const H = phase.heading, k = H.surf.kind;
      text = k === "boden" ? (run()!.device && !run()!.legs.length ? "Bleib am Außengerät stehen. Ziele auf die Kante, an der die Wand auf den Boden trifft, und tippe auf „Wand“." : "Ziele auf die Kante, an der die Wand auf den Boden trifft, und tippe auf „Wand“.")
        : k === "decke" ? "Zieh das Handy an der Decke entlang bis zum nächsten Punkt."
        : H.lock ? (H.lock.z > 0.7 ? "Bleib stehen und zieh das Handy einfach nach oben." : H.lock.z < -0.7 ? "Bleib stehen und zieh das Handy nach unten." : "Bleib stehen und dreh dich mit dem Handy an der Wand entlang.") : "Bleib stehen und zieh das Handy zum nächsten Punkt.";
      if (!target) text = k === "boden" ? "Ziele auf den Boden vor dir." : "Ziele wieder auf die Wand.";
      else if (sight && sight.d.z > STEEP) text = "Das ist sehr steil und wird ungenau. Besser: „Standort“ antippen und ein paar Schritte zurückgehen.";
      else if (sight && dist(toWorld(frame, sight.o), target) > FAR) text = "Das ist weit weg und wird ungenau. Besser: „Standort“ antippen und näher herangehen.";
      big = k === "boden" ? "Wand" : "Punkt setzen";
    }
    if (hint.textContent !== text) hint.textContent = text;
    if (lastBig !== big) { main.textContent = big; lastBig = big; }
    const off = !target || (len !== null && len < MIN_LEG); if (main.disabled !== off) main.disabled = off;
    const g = guideFor(); if (g !== guideNow) { guideNow = g; show.replaceChildren(guide(g)); }
    const tag = phase.k === "start" && (!phase.wall || base) ? (phase.device ? "Außengerät" : "Anfang") : phase.k === "find" && (!onWall() || base) ? phase.what : "";
    if (crossTag.textContent !== tag) crossTag.textContent = tag;
    const noTag = !tag || !sheet.hidden; if (crossTag.hidden !== noTag) crossTag.hidden = noTag;
  }
  function update(): void {
    const r = run(), rm = phase.k === "draw" ? r!.room : phase.k === "start" ? phase.room : s.runs[s.runs.length - 1]?.room ?? s.rooms[0].id;
    place.textContent = room(s, rm).name; total.textContent = `Gesamt ${s.rough ? "≈ " : ""}${fmt(totalLength(s))}`;
    undoB.disabled = !undoStack.length && !base && !(phase.k === "find" && phase.back); redoB.disabled = !redoStack.length;
    side.hidden = more.hidden = done.hidden = phase.k === "cal"; ui.classList.toggle("au-one", phase.k === "cal");
    const d = phase.k === "draw";
    for (const b of side.querySelectorAll("button")) b.disabled = !d && !(b.id === "au-measure" && s.runs.some((x) => x.legs.length));
    more.disabled = !s.runs.length; done.disabled = !s.runs.some((x) => x.legs.length);
    ui.classList.toggle("au-sheeted", !sheet.hidden); size();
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
    if (onWall() && !base) { base = { p: target, n: facing() }; update(); return; }
    if (phase.k === "start") {
      const f = found!; step();
      begun(startRun(s, phase.room, f.p, { kind: phase.wall ? "wand" : "boden", n: f.n! }, phase.device ?? undefined).id);
    } else if (phase.k === "find") phase.done(found!);
    else if (phase.k === "cal") calSheet(target);
    else if (phase.k === "draw" && phase.heading.surf.kind === "boden") toWall();
    else if (phase.k === "draw" && put()) redraw();
  }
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
    const own = num("au-angle-own", "", "°", "Eigener Winkel");
    const chips = h("div", { class: "au-chips", role: "group", "aria-label": "Winkel" });
    const pads = h("div", { class: "au-pad" });
    const go = (k: Jump) => {
      const v = own.i.value.trim() ? Number(own.i.value.replace(",", ".")) : angle;
      if (!(v > 0 && v < 180)) { say("Bitte einen Winkel zwischen 1 und 179 Grad eingeben."); return; }
      const n = jump(k, v, dir, surf, lookDir);
      step(); if (at) addLeg(r, at, surf);
      phase = { k: "draw", run: r.id, heading: n }; hideSheet(); redraw();
      if (n.corner) say(n.corner === "innen" ? "Innenecke: Die nächste Wand kommt auf dich zu." : "Außenecke: Die nächste Wand geht von dir weg.");
    };
    const wall = surf.kind === "wand", level = wall && dir && Math.abs(dir.z) < 0.5;
    const sub = (k: Jump): string => { if (!level || (k !== "links" && k !== "rechts")) return ""; return jump(k, 90, dir, surf, lookDir).corner === "innen" ? "Innenecke" : "Außenecke"; };
    const pad = (k: Jump, icon: string, text: string) => { const b = h("button", { type: "button", class: `au-pad-b au-${k}`, "data-jump": k }, svg(icon), h("b", { text }), h("small", { text: sub(k) })); b.addEventListener("click", () => go(k)); return b; };
    if (surf.kind !== "boden" && surf.kind !== "decke") pads.append(pad("hoch", I.up, "Hoch"));
    pads.append(pad("links", I.left, "Links abbiegen"), pad("rechts", I.right, "Rechts abbiegen"));
    if (surf.kind !== "boden") pads.append(pad("runter", I.down, "Runter"));
    const paint = () => chips.replaceChildren(...[90, 60, 45, 30, 20].map((a) => { const c = btn(`${a}°`, () => { angle = a; own.i.value = ""; paint(); }, angle === a && !own.i.value ? "on" : ""); c.dataset.angle = String(a); return c; }));
    own.i.addEventListener("input", paint); paint();
    showSheet("Abbiegen: Wie geht es weiter?", h("p", { class: "au-p", text: "Winkel ungefähr wählen, dann die Richtung antippen." }), chips, own.el, pads,
      ...(wall ? [row(btn("An der Decke weiter", () => go("decke"), "", "au-to-ceil"), btn("Am Boden weiter", () => go("boden"), "", "au-to-floor"))] : []), row(btn("Abbrechen", hideSheet)));
  }

  function setHole(): void {
    const r = run(); if (!r) return;
    if (!put()) { say("Zieh die Leitung zuerst bis zu der Stelle, an der sie durch die Wand geht."); return; }
    step(); const d = endWithHole(s, r); phase = { k: "idle" }; wayPoint = d.id; redraw(); holeSheet(d);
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
      base = null; wayPoint = null; scene?.setFrame(frame); drawOn(r.id); say(`${name}: Zieh die Leitung jetzt vom Loch aus weiter.`);
    } }; redraw();
  }

  const KINDS: [DeviceKind, string][] = [["wandgeraet", "Wandgerät"], ["truhengeraet", "Truhengerät"], ["kassette", "Deckenkassette"], ["aussengeraet", "Außengerät"]];
  function deviceSheet(): void {
    const r = run(); if (!r) return;
    const at = target && dist(endOf(r), target) >= MIN_LEG ? target : null, H = (phase as { heading: Heading }).heading;
    if (!at && !r.legs.length) { say("Zieh die Leitung zuerst bis zum Anschluss vom Gerät."); return; }
    showSheet("Welches Gerät hängt hier?", h("div", { class: "au-grid" }, ...KINDS.map(([k, t]) => { const b = btn(t, () => {
      step(); if (at) addLeg(r, at, H.surf);
      const d = endWithDevice(s, r, k); phase = { k: "idle" }; redraw();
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
    showSheet("Wo geht es weiter?", h("div", { class: "au-list" }, ...list), row(btn("Neues Außengerät", () => { base = null; phase = { k: "start", device: "aussengeraet", room: s.rooms[0].id, wall: false }; hideSheet(); redraw(); }), ...(phase.k === "draw" ? [btn("Zurück", hideSheet)] : [btn("Fertig", finish)])));
  }
  function goSpot(x: Spot, back: () => void = spotSheet): void {
    const go = () => { step(); drawOn((x.atStart ? anotherFromStart(s, x.run) : continueFrom(s, x.run)).id); };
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
      row(btn("Ich stehe am neuen Platz", () => goSpot({ run: r.id, atStart: false, text: "Letzter Punkt", p: endOf(r), surf: endSurf(r), room: r.room }, moveSheet), "primary", "au-moved")), row(btn("Hier bleiben", hideSheet)));
  }
  more.addEventListener("click", spotSheet);

  /** Was mitläuft, wird erst am Schluss gefragt, damit beim Messen nichts dazwischenkommt */
  function finish(): void { if (s.along === null) alongSheet(summary); else summary(); }
  function summary(): void {
    phase = phase.k === "draw" ? phase : { k: "idle" };
    const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
    const open = s.holes.filter((x) => x.thickness === null).length;
    const list = h("ul", { class: "au-sum" }, h("li", {}, h("b", { id: "au-sum-len", text: `≈ ${fmt(totalLength(s))}` }), " Leitungsweg"),
      h("li", {}, h("b", { text: n(s.devices.length, "Gerät", "Geräte") }), s.devices.length ? `: ${s.devices.map((d) => { const z = heightIn(s, d.room, d.p); return `${d.label}${z !== null && z > 50 ? ` (Höhe ${fmt(z)})` : ""}`; }).join(", ")}` : ""),
      h("li", {}, h("b", { text: n(s.holes.length, "Durchbruch", "Durchbrüche") }), open ? `, davon ${open} ohne Wanddicke` : ""),
      h("li", {}, h("b", { text: n(s.rooms.length, "Bereich", "Bereiche") }), `: ${s.rooms.map((r) => r.name).join(", ")}`));
    const end = (then: "plan" | "3d" | "bom" | "sales") => () => { const out = s, on = onward; if (!on) try { localStorage.removeItem(KEY); } catch { /* egal */ } shut(); if (on) host.update?.(out, then); else host.finish(out, then); };
    showSheet("Aufmaß fertig?", list, h("p", { class: "au-p", text: `Kameramaße sind ungefähr. Wichtige Längen bitte nachmessen und unter „Maße“ berichtigen.` }),
      row(btn("Plan ansehen (2D)", end("plan"), "primary", "au-end-plan"), btn("3D-Ansicht", end("3d"), "", "au-end-3d")), row(btn("Stückliste", end("bom"), "", "au-end-bom"), btn("Angebot / Rechnung", end("sales"), "", "au-end-sales")),
      row(btn("Weiter messen", () => { hideSheet(); if (phase.k === "idle") spotSheet(); }, "", "au-back")));
  }
  done.addEventListener("click", finish);

  /* ---------- Start und Ende ---------- */
  function shut(): void { try { tracker?.stop(); } catch { /* schon zu */ } tracker = null; scene?.dispose(); window.removeEventListener("resize", size); root.remove(); document.documentElement.classList.remove("au-open"); host.closed?.(); }
  close.addEventListener("click", () => {
    if (phase.k === "cal") { stopCal(); return; }
    if (!s.runs.length) { shut(); return; }
    if (onward) { showSheet("Zurück zum Plan?", row(btn("Übernehmen und zum Plan", () => { shut(); host.update?.(s, "plan"); }, "primary", "au-keep")), row(btn("Verwerfen", shut), btn("Weiter messen", () => { hideSheet(); if (phase.k === "idle") spotSheet(); }))); return; }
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
    if (startWall) { phase = { k: "start", device: startDevice, room: s.rooms[0].id, wall: true }; redraw(); }
    else drawOn(startRun(s, s.rooms[0].id, v3(0, 0, 0), { kind: "boden", n: UP }, "aussengeraet").id);
  }
  const failText = (e: unknown): string => { const n = (e as Error)?.name; return /Bewegungssensor/.test((e as Error)?.message ?? "") ? "Der Bewegungssensor wurde nicht freigegeben. Ohne ihn weiß die Seite nicht, wohin das Handy zeigt. Erlaube ihn im Browser für diese Seite und versuche es noch einmal." : n === "NotAllowedError" ? "Die Kamera wurde nicht freigegeben. Erlaube sie im Browser für diese Seite und versuche es noch einmal." : n === "NotFoundError" ? "Auf diesem Gerät wurde keine Kamera gefunden." : "Die Kamera lässt sich gerade nicht starten. Schließe andere Apps, die sie benutzen, und versuche es noch einmal."; };

  const introBox = h("div", { class: "au-start", id: "au-start" });
  function intro(problem = ""): void {
    ui.classList.add("au-off"); root.classList.add("au-intro"); scene?.dispose(); tags.replaceChildren(); sheet.hidden = true;
    const old = onward ? s : s.runs.length ? s : readSurvey(localStorage.getItem(KEY)), from = host.resume;
    const eye = num("au-eye", localStorage.getItem(K_EYE) ?? "", "cm", "So hoch hältst du das Handy");
    const mode = h("p", { class: "au-p au-mode", id: "au-mode", role: "status" }); mode.hidden = true;
    const go = h("button", { type: "button", class: "au-b primary", id: "au-go" }), cont = h("button", { type: "button", class: "au-b", id: "au-resume" }, "Angefangenes Aufmaß fortsetzen");
    const pick = h("div", { class: "au-pick", role: "group", "aria-label": "Wo fängst du an?" }), hang = h("label", { class: "au-check" });
    const hung = h("input", { type: "checkbox", id: "au-hung" }); hang.append(hung, h("span", { text: "Das Außengerät hängt dort an der Wand" }));
    hung.checked = startWall && !!startDevice; hung.addEventListener("change", () => { startDevice = hung.checked ? "aussengeraet" : null; });
    const card = (wall: boolean, g: Guide, title: string, text: string) => { const b = h("button", { type: "button", class: `au-card${startWall === wall ? " on" : ""}`, "data-from": wall ? "wand" : "geraet", "aria-pressed": String(startWall === wall) }, guide(g), h("b", { text: title }), h("span", { text })); b.addEventListener("click", () => { startWall = wall; startDevice = wall && !hung.checked ? null : "aussengeraet"; paint(); }); return b; };
    const paint = () => {
      pick.replaceChildren(card(false, "geraet", "Am Außengerät", "Stell dich direkt ans Gerät."), card(true, "punkt", "An der Wand", "Stell dich gerade davor."));
      hang.hidden = !startWall; go.textContent = startWall ? "Ich stehe vor der Wand" : "Ich stehe am Außengerät";
    };
    paint();
    const more_ = from && !s.runs.length ? h("button", { type: "button", class: `au-b${from.straight ? " primary" : ""}`, id: "au-onward" }, `An „${from.name}“ weitermessen`) : null;
    const set = calibrated(), cal = h("div", { class: "au-cal" }, guide("band"), h("div", {}, h("b", { text: set ? "Handy ist abgeglichen ✓" : "Leg einen Zollstock bereit" }), h("p", { class: "au-p", text: set ? "Das gilt für dieses Handy. Neu abgleichen nur, wenn du es anders hoch hältst oder die Maße nicht passen." : "Vor dem ersten Messen gleichst du dein Handy einmal damit ab. Das dauert nur kurz und macht die Maße genauer." }), ...(set ? [h("button", { type: "button", class: "au-b", id: "au-cal" }, "Neu abgleichen")] : [])));
    const x = h("button", { type: "button", class: "au-x", "aria-label": "Schließen" }, "✕"); x.addEventListener("click", shut);
    introBox.replaceChildren(h("header", {}, h("h2", { text: "Maß nehmen mit Kamera" }), x), ...(problem ? [h("p", { class: "au-warn", id: "au-problem", text: problem })] : []),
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
    go.addEventListener("click", () => { const t = make(); if (!t) return; void begin(t, false, () => { onward = false; s = emptySurvey(); undoStack = []; frame = FRAME0; }); });
    cont.addEventListener("click", () => { const t = make(); if (!t || !old) return; void begin(t, true, () => { s = old; undoStack = []; frame = FRAME0; }); });
    if (!given && !navigator.mediaDevices?.getUserMedia) { tell("Hier ist keine Kamera verfügbar."); go.disabled = cont.disabled = true; }
  }
  intro();
  return { get survey() { return s; }, get phase() { return phase.k; }, close: shut, root } as AufmassHandle;
}
