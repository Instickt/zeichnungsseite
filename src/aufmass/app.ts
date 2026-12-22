/**
 * Aufmaß mit der Kamera: Oberfläche und Ablauf.
 * Start → Leitung ziehen → Wandsprung → Durchbruch → nächster Raum → Gerät → … → Plan.
 * Unten steht immer genau ein großer Knopf für den nächsten Schritt, darüber ein kurzer Satz, was zu tun ist.
 */
import type { DeviceKind } from "../plan/model";
import "./aufmass.css";
import { SurveyScene } from "./draw3d";
import { FRAME0, UP, add, dist, dot, flat, mul, rayToWorld, reanchor, toWorld, dirToWorld, unit, v3, type Frame, type Ray, type V3 } from "./geo";
import { MIN_LEG, addLeg, aim, anotherFromStart, connectHole, continueFrom, emptySurvey, endOf, endSurf, endWithDevice, endWithHole, farSide, farSurf, heightIn, jump, lastDir, layOnWall, sameWall, legLength, nextRoomName, onPlane, openHoles, points, readSurvey, room, setLength, spots, startRun, totalLength, type Along, type Heading, type Hole, type Jump, type Spot, type Surface, type Survey } from "./survey";
import { fmt, parseM } from "./text";
import { ArTracker, TiltTracker, arAvailable, type Sight, type Tracker } from "./tracker";

/** ab hier wird das einfache Messen ungenau (mm) */
const FAR = 6000;
const KEY = "bkbcadx.aufmass.v1", K_EYE = "bkbcadx.aufmass.eye";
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
  go: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 6H14a4 4 0 0 1 0 8h-4a4 4 0 0 0 0 4h5.5"/>', undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  move: '<circle cx="12" cy="5" r="2.5"/><path d="M12 8v6M9 20l3-6 3 6M8 11h8"/><path d="m19 14 3 3-3 3M5 14l-3 3 3 3"/>',
  up: '<path d="M12 20V5"/><path d="m6 11 6-6 6 6"/>', down: '<path d="M12 4v15"/><path d="m6 13 6 6 6-6"/>', left: '<path d="M20 12H5"/><path d="m11 6-6 6 6 6"/>', right: '<path d="M4 12h15"/><path d="m13 6 6 6-6 6"/>',
  ceil: '<path d="M3 4h18"/><path d="M12 20V8"/><path d="m8 12 4-4 4 4"/>', floor: '<path d="M3 20h18"/><path d="M12 4v12"/><path d="m8 12 4 4 4-4"/>',
};
/** was gerade zu tun ist */
type Phase =
  | { k: "start"; device: DeviceKind | null; room: string }
  | { k: "draw"; run: string; heading: Heading }
  /** bekannten Punkt im Kamerabild wiederfinden (nächster Raum, neu ausrichten, einfaches Messen) */
  | { k: "find"; what: string; p: V3; surf: Surface; room?: string; /** eigener Hinweis und Knopf */ text?: string; big?: string; /** Standort ist noch derselbe, Markierungen stimmen */ keep?: boolean; done: (sight: { p: V3; n: V3 | null }) => void }
  | { k: "idle" };

export interface AufmassHost {
  finish(s: Survey, then: "plan" | "3d" | "bom" | "sales"): void;
  toast(m: string, error?: boolean): void;
  /** Oberfläche ist zu (auch nach „Fertig“) */
  closed?(): void;
}
export interface AufmassHandle { survey: Survey; readonly phase: string; close(): void; root: HTMLElement }

export function openAufmass(host: AufmassHost, given?: Tracker): AufmassHandle {
  let s: Survey = emptySurvey(), undoStack: string[] = [];
  let phase: Phase = { k: "idle" }, frame: Frame = FRAME0;
  let tracker: Tracker | null = null, scene: SurveyScene | null = null;
  let sight: Sight | null = null, target: V3 | null = null, snapped = false;
  /** Fußpunkt der Wand beim zweistufigen Suchen */
  let base: { p: V3; n: V3 } | null = null, foot: V3 | null = null;
  let useBase = false, floorCam: number | null = null, lostAt = 0, emptyAt = 0;
  /** tiefster waagrechter Treffer seit dem Betreten des Raums */
  let lastBig = "";

  /* ---------- Gerüst ---------- */
  const stage = h("div", { class: "au-stage" }), tags = h("div", { class: "au-tags", "aria-hidden": "true" });
  const place = h("b", { class: "au-place" }), total = h("span", { class: "au-total", id: "au-total" });
  const close = h("button", { type: "button", class: "au-x", id: "au-close", "aria-label": "Aufmaß schließen" }, "✕");
  const undoB = h("button", { type: "button", class: "au-undo", id: "au-undo", "aria-label": "Letzten Schritt zurücknehmen" }, svg(I.undo));
  const cross = h("button", { type: "button", class: "au-cross", id: "au-cross", "aria-label": "Punkt hier setzen" }, h("i"));
  const crossTag = h("span", { class: "au-cross-tag", id: "au-cross-tag" }), live = h("strong", { class: "au-live", id: "au-live" });
  const hint = h("p", { class: "au-hint", id: "au-hint", role: "status" });
  const side = h("div", { class: "au-side" });
  const main = h("button", { type: "button", class: "au-main", id: "au-main" });
  const more = h("button", { type: "button", class: "au-foot-b", id: "au-more" }, svg(I.go), h("span", { text: "Weiter ab" }));
  const done = h("button", { type: "button", class: "au-foot-b au-done", id: "au-done" }, h("span", { text: "Fertig" }));
  const sheet = h("div", { class: "au-sheet", id: "au-sheet", role: "dialog", "aria-modal": "false" });
  const help = h("button", { type: "button", class: "au-b au-help", id: "au-help" }); help.hidden = true;
  const note = h("p", { class: "au-note", role: "alert" }); note.hidden = true;
  const ui = h("div", { class: "au-ui" }, tags,
    h("header", { class: "au-top" }, close, h("div", { class: "au-head" }, place, total), undoB),
    cross, crossTag, live, side, note, h("footer", { class: "au-foot" }, help, hint, h("div", { class: "au-foot-row" }, more, main, done)), sheet);
  const root = h("div", { class: "au-root", id: "aufmass" }, stage, ui);
  document.body.append(root); document.documentElement.classList.add("au-open");
  sheet.hidden = true; ui.classList.add("au-off");
  // Tippen auf Knöpfe zählt in der AR-Ansicht nicht als Tippen in den Raum
  ui.addEventListener("beforexrselect", (e) => e.preventDefault());
  let noteT = 0;
  const say = (t: string) => { note.textContent = t; note.hidden = false; clearTimeout(noteT); noteT = window.setTimeout(() => (note.hidden = true), 4200); };

  const sideB = (id: string, icon: string, text: string, fn: () => void) => { const b = h("button", { type: "button", class: "au-side-b", id }, svg(icon), h("span", { text })); b.addEventListener("click", fn); side.append(b); return b; };
  sideB("au-jump", I.jump, "Wandsprung", () => jumpSheet());
  sideB("au-hole", I.hole, "Durchbruch", () => setHole());
  sideB("au-device", I.dev, "Gerät", () => deviceSheet());
  const moveB = sideB("au-move", I.move, "Standort", () => moveSheet()); moveB.hidden = true;
  sideB("au-measure", I.ruler, "Maß eintippen", () => lengthSheet());

  /* ---------- Stand ---------- */
  const save = () => { try { if (s.runs.length) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch { /* voll */ } };
  const step = () => { undoStack.push(JSON.stringify({ s, phase: phase.k === "draw" ? phase : null })); if (undoStack.length > 100) undoStack.shift(); };
  const redraw = () => { note.hidden = true; save(); scene?.draw(blind() ? emptySurvey() : s, here()); update(); };
  /** Einfaches Messen kennt den neuen Standort nicht: Bis zum bestätigten Punkt wäre jede Markierung an der falschen Stelle */
  const blind = (): boolean => phase.k === "find" && !phase.keep && tracker?.kind === "tilt";
  /** Raum, in dem gerade gemessen wird */
  const here = (): string | null => (phase.k === "draw" ? run()?.room ?? null : phase.k === "find" ? phase.room ?? null : null);
  const run = () => (phase.k === "draw" ? s.runs.find((r) => r.id === (phase as { run: string }).run) ?? null : null);
  const free = (surf: Surface, ref: V3 | null = null): Heading => ({ surf, lock: null, ref });
  const drawOn = (id: string) => { const r = s.runs.find((x) => x.id === id)!; phase = { k: "draw", run: id, heading: free(endSurf(r), lastDir(s, r)) }; base = foot = null; useBase = false; hideSheet(); redraw(); };
  undoB.addEventListener("click", () => {
    const u = undoStack.pop(); if (!u) return;
    const o = JSON.parse(u) as { s: Survey; phase: Phase | null };
    s = o.s; phase = o.phase ?? (s.runs.length ? { k: "idle" } : { k: "start", device: "aussengeraet", room: s.rooms[0].id }); base = foot = null; hideSheet(); redraw();
    if (phase.k === "idle") spotSheet();
  });

  /* ---------- Zielen (jedes Bild) ---------- */
  function look(x: Sight | null): void {
    sight = x;
    if (!x) { if (!lostAt) lostAt = performance.now(); } else lostAt = 0;
    const ray = x && rayToWorld(frame, x.ray), hit = x?.hit && { p: toWorld(frame, x.hit.p), n: dirToWorld(frame, x.hit.n) };
    if (x?.hit && x.hit.n.z > 0.95 && x.hit.p.z < x.ray.o.z - 500) floorCam = floorCam === null ? x.hit.p.z : Math.min(floorCam, x.hit.p.z);
    target = null; snapped = false;
    if (phase.k === "draw" && phase.heading.wall === "angenommen" && sheet.hidden) watchWall(hit ?? null);
    if (ray && phase.k === "draw") {
      const r = run()!, a = aim(ray, endOf(r), phase.heading.surf, phase.heading.lock, phase.heading.ref);
      target = a?.p ?? null; snapped = !!a?.snapped;
    } else if (ray && (phase.k === "start" || phase.k === "find")) target = seek(ray, hit ?? null);
    if (x && !target && (phase.k === "start" || phase.k === "find")) { if (!emptyAt) emptyAt = performance.now(); } else emptyAt = 0;
    scene?.drawLive(phase.k === "draw" ? { from: endOf(run()!), to: target, heading: phase.heading, snapped } : null, s.along);
    if (scene && tracker) scene.place(tracker.camera(), ui.clientWidth, ui.clientHeight);
    aimText();
  }
  /** Nach dem Wandsprung: Sieht das Handy die neue Wand eine Weile ruhig, legt sich die Leitung genau darauf */
  let seen: V3[] = [];
  function watchWall(hit: { p: V3; n: V3 } | null): void {
    if (phase.k !== "draw") return;
    if (!hit || !sameWall(phase.heading, endOf(run()!), hit)) { seen = []; return; }
    seen.push(flat(hit.n)!); if (seen.length < 12) return;
    const mid = flat(seen.reduce((a, b) => add(a, b), v3(0, 0, 0)))!;
    if (seen.some((n) => dot(n, mid) < Math.cos(Math.PI / 45))) { seen.shift(); return; }
    phase = { ...phase, heading: layOnWall(phase.heading, mid) }; seen = [];
  }
  const floorZ = () => (floorCam === null ? null : toWorld(frame, v3(0, 0, floorCam)).z);
  /** Startpunkt oder bekannten Punkt suchen: echte Fläche, sonst über den Fußpunkt der Wand */
  let found: { p: V3; n: V3 | null } | null = null;
  function seek(ray: Ray, hit: { p: V3; n: V3 } | null): V3 | null {
    found = null;
    const wall = phase.k === "find" ? phase.surf.kind === "wand" : useBase;
    const two = tracker!.kind === "tilt" || useBase;
    if (wall && two) {
      if (!base) { const p = hit && hit.n.z > 0.9 ? hit.p : ground(ray); if (p) found = { p, n: null }; }
      else { const p = onPlane(ray, base.p, base.n); if (p) found = { p, n: base.n }; }
    } else if (hit) {
      const up = Math.abs(hit.n.z) > 0.7;
      if (phase.k !== "find" || up !== wall) found = { p: hit.p, n: up ? v3(0, 0, Math.sign(hit.n.z)) : flat(hit.n) };
    } else if (tracker!.kind === "tilt" && phase.k === "find" && phase.surf.kind === "decke") { const p = onPlane(ray, phase.p, phase.surf.n); if (p) found = { p, n: phase.surf.n };
    } else if (tracker!.kind === "tilt" && !wall) { const p = ground(ray); if (p) found = { p, n: UP }; }
    return found?.p ?? null;
  }
  const ground = (ray: Ray): V3 | null => { const z = tracker!.kind === "tilt" ? toWorld(frame, v3(0, 0, 0)).z : floorZ(); return z === null ? null : onPlane(ray, v3(0, 0, z), UP, 15_000); };

  /** Wandkante am Boden an zwei Stellen: daraus ergeben sich Lage und Richtung der Wand */
  const footText = () => (foot ? "Jetzt dieselbe Kante ein bis zwei Meter weiter rechts oder links." : "Ziele auf die Kante, an der die Wand auf den Boden trifft.");
  const footBig = () => (foot ? "Kante, 2. Stelle" : "Kante, 1. Stelle");
  /** Wandrichtung aus zwei Stellen der Kante, zur Kamera zeigend */
  function wallFrom(a: V3, b: V3): V3 | null {
    const d = flat(add(b, a, -1)); if (!d || dist(a, b) < 400 || !sight) { say("Die beiden Stellen liegen zu nah beieinander. Ziele mindestens einen halben Meter daneben."); return null; }
    const n = v3(-d.y, d.x, 0), me = add(toWorld(frame, sight.ray.o), a, -1);
    return dot(n, me) < 0 ? mul(n, -1) : n;
  }
  function tapFoot(p: V3): void { if (!foot) { foot = p; return; } const n = wallFrom(foot, p); if (n) base = { p: foot, n }; }

  /** Kommt das Handy nicht weiter (glatte Wand, wenig Licht), gibt es immer einen Ausweg */
  type Help = "boden" | "direkt" | "einfach";
  const HELP: Record<Help, string> = { boden: "Wand wird nicht erkannt? Über den Boden zeigen", direkt: "Doch direkt auf die Wand zielen", einfach: "Ohne Raumerkennung messen" };
  let helpKind: Help | null = null;
  function helpFor(): Help | null {
    const now = performance.now(), aiming = phase.k === "start" || phase.k === "find";
    if (!tracker || tracker.kind === "tilt" || !sheet.hidden) return null;
    if (lostAt && now - lostAt > 6000) return "einfach";
    if (aiming && useBase) return "direkt";
    if (!emptyAt) return null;
    if (floorCam === null) return now - emptyAt > 10_000 ? "einfach" : null;
    return now - emptyAt > 2500 && (phase.k === "start" || (phase.k === "find" && phase.surf.kind === "wand")) ? "boden" : null;
  }
  help.addEventListener("click", () => {
    if (helpKind === "einfach") { save(); tracker?.stop(); tracker = null; simple = true; intro(); return; }
    useBase = helpKind === "boden"; base = foot = null; emptyAt = 0; aimText();
  });

  function aimText(): void {
    const lost = lostAt > 0 && performance.now() - lostAt > 400;
    helpKind = helpFor(); help.hidden = !helpKind; if (helpKind && help.textContent !== HELP[helpKind]) help.textContent = HELP[helpKind];
    const len = phase.k === "draw" && target ? dist(endOf(run()!), target) : null;
    const t = len !== null ? `${tracker?.kind === "tilt" ? "≈ " : ""}${fmt(len)}` : "";
    if (live.textContent !== t) live.textContent = t;
    live.hidden = !t;
    cross.classList.toggle("ok", !!target); cross.classList.toggle("snap", !!target && snapped);
    let text = "", big = "";
    if (lost) text = tracker?.kind === "tilt" ? "Der Neigungssensor meldet nichts. Bewege das Handy. Bleibt es dabei, erlaube im Browser „Bewegung und Ausrichtung“ und starte neu." : performance.now() - lostAt > 6000 ? "Ich erkenne den Raum noch nicht. Mach mehr Licht an, zeig auf den Boden oder auf Möbel und geh dabei einen Schritt zur Seite." : "Zeig auf den Boden vor dir und bewege das Handy langsam nach links und rechts.";
    else if (tracker?.kind !== "tilt" && floorCam === null && !target && (phase.k === "start" || phase.k === "find")) {
      text = "Zeig zuerst kurz auf den Boden und bewege das Handy langsam nach links und rechts."; big = "Suche Boden …";
    } else if (phase.k === "start") {
      if (useBase && !base) { text = footText(); big = footBig(); }
      else { text = useBase ? "Jetzt auf den Punkt an der Wand zielen." : phase.device ? `Ziele auf den Leitungsanschluss vom ${phase.device === "aussengeraet" ? "Außengerät" : "Gerät"}.` : "Ziele auf den Anfang der Leitung."; big = "Start"; }
      if (!target) text = tracker?.kind === "tilt" ? "Ziele auf den Boden vor dir." : `${text} Bewege das Handy langsam, bis der Kreis grün wird.`;
    } else if (phase.k === "find") {
      const two = phase.surf.kind === "wand" && (tracker!.kind === "tilt" || useBase);
      text = phase.text ?? (two && !base ? footText() : `${phase.what}: Ziele genau auf diese Stelle.`);
      big = phase.big ?? (two && !base ? footBig() : "Hier ist es");
      if (!target && tracker!.kind !== "tilt") text += " Bewege das Handy langsam, bis der Kreis grün wird.";
    } else if (phase.k === "draw") {
      const H = phase.heading;
      text = H.lock ? "Zieh die Kamera an der gelben Linie entlang und setze den Punkt am Ende." : H.surf.kind === "wand" ? "Zieh die Kamera an der Wand entlang. Ecke oder neue Richtung: „Wandsprung“." : "Zieh die Kamera bis zur Wand. Dort „Wandsprung“ antippen.";
      if (!target) text = "Ziele wieder auf die Fläche, auf der die Leitung läuft.";
      else if (tracker!.kind === "tilt" && sight && dist(toWorld(frame, sight.ray.o), target) > FAR) text = "Das ist weit weg und wird ungenau. Besser: „Standort“ antippen und näher herangehen.";
      big = "Punkt setzen";
    }
    if (lost) big = tracker?.kind === "tilt" ? "Warte auf den Sensor …" : "Suche Raum …";
    if (hint.textContent !== text) hint.textContent = text;
    if (lastBig !== big) { main.textContent = big; lastBig = big; }
    main.disabled = !target || (len !== null && len < MIN_LEG);
    crossTag.textContent = phase.k === "start" ? (phase.device === "aussengeraet" ? "Punkt Außengerät" : phase.device ? "Punkt Gerät" : "Start") : phase.k === "find" ? phase.what : phase.k === "draw" && phase.heading.wall === "erkannt" ? "Wand erkannt" : "";
    crossTag.classList.toggle("wall", phase.k === "draw");
    crossTag.hidden = !crossTag.textContent || !sheet.hidden;
  }
  function update(): void {
    const r = run(), rm = phase.k === "draw" ? r!.room : phase.k === "start" ? phase.room : s.runs[s.runs.length - 1]?.room ?? s.rooms[0].id;
    place.textContent = room(s, rm).name; total.textContent = `Gesamt ${s.rough ? "≈ " : ""}${fmt(totalLength(s))}`;
    undoB.disabled = !undoStack.length;
    const d = phase.k === "draw";
    for (const b of side.querySelectorAll("button")) b.disabled = !d && !(b.id === "au-measure" && s.runs.some((x) => x.legs.length));
    more.disabled = !s.runs.length; done.disabled = !s.runs.some((x) => x.legs.length);
    ui.classList.toggle("au-sheeted", !sheet.hidden);
  }

  /* ---------- Punkt setzen ---------- */
  /** Punkt an der gezielten Stelle setzen; true = es gibt jetzt ein Ende, an dem etwas anschließen kann */
  function put(): boolean {
    const r = run(); if (!r || phase.k !== "draw") return false;
    if (target && dist(endOf(r), target) >= MIN_LEG) { step(); addLeg(r, target, phase.heading.surf); phase = { ...phase, heading: free(phase.heading.surf, lastDir(s, r)) }; return true; }
    return r.legs.length > 0;
  }
  function tap(): void {
    if (!target) { say(lostAt ? "Der Raum wird noch gesucht. Zeig auf den Boden und bewege das Handy langsam zur Seite." : "Hier ist noch keine Fläche erkannt. Der Kreis muss erst grün werden."); return; }
    if (phase.k === "start") {
      if (useBase && !base) { tapFoot(target); return; }
      const f = found!; step();
      const surf: Surface = f.n && Math.abs(f.n.z) < 0.5 ? { kind: "wand", n: f.n } : { kind: (f.n?.z ?? 1) < 0 ? "decke" : "boden", n: v3(0, 0, (f.n?.z ?? 1) < 0 ? -1 : 1) };
      // Boden = Höhe 0; hängt das Gerät an der Wand, zählt der gemessene Boden
      const z0 = surf.kind === "boden" ? f.p.z : base ? base.p.z : floorZ();
      if (z0 === null) { undoStack.pop(); say("Zeig einmal kurz auf den Boden, damit die Höhe stimmt. Dann noch einmal „Start“."); return; }
      if (!s.runs.length) frame = { ...frame, t: v3(frame.t.x, frame.t.y, frame.t.z - z0) };
      const p = v3(f.p.x, f.p.y, s.runs.length ? f.p.z : f.p.z - z0), rn = startRun(s, phase.room, p, surf, phase.device ?? undefined);
      base = foot = null; useBase = false; s.rough ||= tracker!.kind === "tilt"; scene?.setFrame(frame); drawOn(rn.id);
    } else if (phase.k === "find") {
      if (phase.surf.kind === "wand" && (tracker!.kind === "tilt" || useBase) && !base) { tapFoot(target); return; }
      phase.done(found!);
    } else if (phase.k === "draw" && put()) { redraw(); if (s.along === null) alongSheet(); }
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
    const wallN = sight?.hit && Math.abs(sight.hit.n.z) < 0.3 ? flat(dirToWorld(frame, sight.hit.n)) : null;
    const lookDir = sight ? dirToWorld(frame, sight.ray.d) : v3(0, 1, 0);
    const own = num("au-angle-own", "", "°", "Eigener Winkel");
    const chips = h("div", { class: "au-chips", role: "group", "aria-label": "Winkel" });
    const pads = h("div", { class: "au-pad" });
    const go = (k: Jump) => {
      const v = own.i.value.trim() ? Number(own.i.value.replace(",", ".")) : angle;
      if (!(v > 0 && v < 180)) { say("Bitte einen Winkel zwischen 1 und 179 Grad eingeben."); return; }
      const n = jump(k, v, dir, surf, lookDir, wallN);
      step(); if (at) addLeg(r, at, surf);
      const P = endOf(r);
      if (tracker!.kind === "tilt" && surf.kind === "boden" && n.surf.kind === "wand") {
        // Neigung allein kennt die Richtung der Wand nicht: eine zweite Stelle an der Kante genügt
        const ask = () => { phase = { k: "find", what: "Wandkante", p: P, surf: { kind: "boden", n: UP }, room: r.room, keep: true, big: "Kante antippen", text: "Wie verläuft die Wand? Ziele auf die Kante zum Boden, ein bis zwei Meter neben deinem Punkt.", done: (f) => {
          const w = wallFrom(P, f.p); if (!w) return;
          phase = { k: "draw", run: r.id, heading: jump(k, v, dir, surf, lookDir, w) }; redraw(); if (s.along === null && r.legs.length) alongSheet();
        } }; hideSheet(); redraw(); };
        ask(); return;
      }
      seen = [];
      // Wandrichtung kommt aus dem Winkel: ansehen und bei Bedarf nachführen (gleiche Wand bleibt, wie sie ist)
      const assumed = n.surf.kind === "wand" && n.surf !== surf && tracker!.kind !== "tilt";
      phase = { k: "draw", run: r.id, heading: assumed ? { ...n, wall: "angenommen" } : n }; hideSheet(); redraw();
      if (n.corner) say(n.corner === "innen" ? "Innenecke: Die nächste Wand kommt auf dich zu." : "Außenecke: Die nächste Wand geht von dir weg.");
      if (s.along === null && r.legs.length) alongSheet();
    };
    const wall = surf.kind === "wand", level = wall && dir && Math.abs(dir.z) < 0.5;
    const sub = (k: Jump): string => { if (!level || (k !== "links" && k !== "rechts")) return ""; return jump(k, 90, dir, surf, lookDir).corner === "innen" ? "Innenecke" : "Außenecke"; };
    const pad = (k: Jump, icon: string, text: string) => { const b = h("button", { type: "button", class: `au-pad-b au-${k}`, "data-jump": k }, svg(icon), h("b", { text }), h("small", { text: sub(k) })); b.addEventListener("click", () => go(k)); return b; };
    pads.append(pad("hoch", I.up, "Hoch"), pad("links", I.left, "Links abbiegen"), pad("rechts", I.right, "Rechts abbiegen"), pad("runter", I.down, "Runter"));
    const paint = () => chips.replaceChildren(...[90, 60, 45, 30, 20].map((a) => { const c = btn(`${a}°`, () => { angle = a; own.i.value = ""; paint(); }, angle === a && !own.i.value ? "on" : ""); c.dataset.angle = String(a); return c; }));
    own.i.addEventListener("input", paint); paint();
    showSheet("Wandsprung: Wie geht es weiter?", h("p", { class: "au-p", text: "Winkel ungefähr wählen, dann die Richtung antippen." }), chips, own.el, pads,
      row(...(surf.kind !== "decke" ? [btn("An der Decke weiter", () => go("decke"), "", "au-to-ceil")] : []), ...(surf.kind !== "boden" ? [btn("Am Boden weiter", () => go("boden"), "", "au-to-floor")] : [])), row(btn("Abbrechen", hideSheet)));
  }

  function setHole(): void {
    const r = run(); if (!r) return;
    if (!put()) { say("Zieh die Leitung zuerst bis zu der Stelle, an der sie durch die Wand geht."); return; }
    step(); const d = endWithHole(s, r); phase = { k: "idle" }; redraw();
    if (s.along === null) alongSheet(() => holeSheet(d)); else holeSheet(d);
  }
  function holeSheet(d: Hole): void {
    const name = h("input", { type: "text", id: "au-room", value: nextRoomName(s), maxlength: "40", autocomplete: "off" });
    showSheet(`Durchbruch ${d.n} gesetzt`,
      h("p", { class: "au-p", text: "Geh jetzt in den nächsten Raum. Dort zeigst du auf die Stelle, an der die Leitung aus der Wand kommt." }),
      h("label", { class: "au-num" }, h("span", { text: "Name vom Raum" }), name),
      row(btn("Nächster Raum", () => enterRoom(d, name.value.trim() || nextRoomName(s)), "primary", "au-next-room")),
      row(btn("Woanders weiter", spotSheet), btn("Fertig", summary)));
  }
  function enterRoom(d: Hole, name: string): void {
    base = foot = null; useBase = false; hideSheet(); floorCam = null;
    // Boden nicht neu gesehen? Dann gilt keine Raumhöhe als gemessen
    phase = { k: "find", what: `Durchbruch ${d.n} innen`, p: d.p, surf: farSurf(d), room: "neu", done: (f) => connectSheet(d, name, f) }; redraw();
  }
  function connectSheet(first: Hole, name: string, f: { p: V3; n: V3 | null }): void {
    let d = first;
    const cam = base; phase = { k: "idle" };
    // Lief die Kamera durch, ergibt sich die Wanddicke aus beiden Seiten; sie bleibt änderbar
    const gauge = (x: Hole): number | null => { const t = -dot(add(f.p, x.p, -1), x.surf.n); return tracker!.kind !== "tilt" && t > 30 && t < 1500 ? Math.round(t / 10) * 10 : null; };
    const g = gauge(d), thick = num("au-thick", g ? String(g / 10).replace(".", ",") : "", "cm", d.surf.kind === "wand" ? "Wanddicke" : "Deckendicke");
    const info = h("p", { class: "au-p", text: g ? "Die Dicke ist mit der Kamera gemessen. Bitte prüfen." : "Die Dicke kannst du eintippen oder offen lassen." });
    const list = h("div", { class: "au-chips" });
    const holes = openHoles(s);
    const paint = () => list.replaceChildren(...holes.map((x) => { const b = btn(`Durchbruch ${x.n}`, () => { d = x; const v = gauge(x); thick.i.value = v ? String(v / 10).replace(".", ",") : ""; paint(); }, x === d ? "on" : ""); b.dataset.hole = String(x.n); return b; }));
    paint();
    showSheet(`${name}: Mit welchem Durchbruch verbinden?`, list, thick.el, info, row(btn("Verbinden", () => {
      const cm = thick.i.value.trim() ? Number(thick.i.value.replace(",", ".")) : null;
      if (cm !== null && !(cm > 0 && cm < 200)) { say("Bitte die Dicke in Zentimetern eingeben oder das Feld leer lassen."); return; }
      const mm = cm === null ? null : cm * 10, own = gauge(d) !== null && mm === gauge(d);
      step();
      // Kamera-Welt so rücken, dass die Stelle innen genau hinter dem Durchbruch liegt
      const to = farSide(d, mm), n = farSurf(d).n;
      const zFloor = cam ? cam.p.z : floorZ();
      const from = f.p;
      frame = reanchor(frame, from, to, f.n && Math.abs(f.n.z) < 0.5 ? f.n : null, Math.abs(n.z) < 0.5 ? n : null);
      const r = connectHole(s, d.id, name, mm, own, zFloor === null ? null : zFloor + (to.z - from.z));
      base = foot = null; scene?.setFrame(frame); drawOn(r.id); say(`Verbunden mit Durchbruch ${d.n}. Zieh die Leitung innen weiter.`);
    }, "primary", "au-connect")), row(btn("Noch einmal zielen", () => enterRoom(d, name))));
  }

  const KINDS: [DeviceKind, string][] = [["wandgeraet", "Wandgerät"], ["truhengeraet", "Truhengerät"], ["kassette", "Deckenkassette"], ["aussengeraet", "Außengerät"]];
  function deviceSheet(): void {
    const r = run(); if (!r) return;
    const at = target && dist(endOf(r), target) >= MIN_LEG ? target : null, H = (phase as { heading: Heading }).heading;
    if (!at && !r.legs.length) { say("Zieh die Leitung zuerst bis zum Anschluss vom Gerät."); return; }
    showSheet("Welches Gerät hängt hier?", h("div", { class: "au-grid" }, ...KINDS.map(([k, t]) => { const b = btn(t, () => {
      step(); if (at) addLeg(r, at, H.surf);
      const d = endWithDevice(s, r, k); phase = { k: "idle" }; redraw();
      const next = () => showSheet(`${d.label} gesetzt`, h("p", { class: "au-p", text: "Geht die Leitung von hier noch weiter?" }), row(btn("Leitung fortführen", () => { step(); drawOn(continueFrom(s, r.id).id); }, "primary", "au-continue")), row(btn("Woanders weiter", spotSheet), btn("Fertig", summary)));
      if (s.along === null) alongSheet(next); else next();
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
        body.push(f.el, row(btn("Genau so setzen", () => { const mm = parseM(f.i.value); if (!mm) { say("Bitte eine Länge in Metern eingeben, zum Beispiel 2,45."); return; } step(); addLeg(r, add(endOf(r), dir, mm), H.surf, true); drawOn(r.id); if (s.along === null) alongSheet(); }, "primary", "au-len-set")));
      }
    }
    const list = h("div", { class: "au-list" });
    const starts = s.runs.filter((x) => !x.from && x.legs.length);
    s.runs.forEach((x) => { if (starts.length > 1 && starts.includes(x)) list.append(h("h5", { text: `Leitung ${starts.indexOf(x) + 1}` })); let no = 0; x.legs.forEach((l, i) => { if (!l.through) no++;
      const f = num(`au-l-${x.id}-${i}`, fmt(legLength(x, i)).replace(" m", ""), "m", l.through ? `Durchbruch ${l.through} (Wand)` : `${room(s, x.room).name}, Strecke ${no}${l.typed ? "" : " (Kamera)"}`);
      f.i.step = "0.01"; f.i.addEventListener("change", () => { const mm = parseM(f.i.value); if (!mm) { f.i.value = fmt(legLength(x, i)).replace(" m", ""); return; } step(); setLength(s, x.id, i, mm); redraw(); });
      list.append(f.el);
    }); });
    if (list.children.length) body.push(h("h4", { text: "Gemessene Strecken berichtigen" }), h("p", { class: "au-p", text: "Alles dahinter rückt mit." }), list);
    showSheet("Maß eintippen", ...body, row(btn("Schließen", hideSheet, "", "au-len-close")));
  }

  function spotSheet(): void {
    const list: HTMLElement[] = openHoles(s).map((d) => btn(`Durchbruch ${d.n} → nächster Raum`, () => holeSheet(d), "wide"));
    for (const x of spots(s)) { const b = btn(x.text, () => goSpot(x), "wide"); b.dataset.spot = x.text; list.push(b); }
    showSheet("Wo geht es weiter?", h("div", { class: "au-list" }, ...list), row(btn("Neues Außengerät", () => { base = foot = null; phase = { k: "start", device: "aussengeraet", room: s.rooms[0].id }; hideSheet(); }), ...(phase.k === "draw" ? [btn("Zurück", hideSheet)] : [btn("Fertig", summary)])));
  }
  let mustFind = false;
  function goSpot(x: Spot): void {
    const go = () => { step(); drawOn((x.atStart ? anotherFromStart(s, x.run) : continueFrom(s, x.run)).id); };
    // Kamera neu gestartet oder an einer anderen Stelle: erst den bekannten Punkt zeigen
    if (!mustFind && tracker?.kind !== "tilt") { go(); return; }
    base = foot = null; useBase = false; hideSheet();
    const rm = s.runs.find((r) => r.id === x.run)!.room, what = x.text.replace(/ \(.*/, "");
    const set = (from: V3, nFrom: V3 | null, nTo: V3 | null) => { frame = reanchor(frame, from, x.p, nFrom, nTo); scene?.setFrame(frame); mustFind = false; base = foot = null; go(); };
    phase = { k: "find", what, p: x.p, surf: x.surf, room: rm, done: (f) => {
      if (x.surf.kind === "wand") { set(f.p, f.n, x.surf.n); return; }
      // Boden/Decke: Nach einem Neustart fehlt die Richtung, die zeigt das andere Ende der Strecke. Sonst kennt das Handy sie noch.
      const o = otherEnd(x), dir = o && flat(add(o, x.p, -1));
      if (!mustFind || !dir || Math.abs(o!.z - x.p.z) > 50) { set(f.p, null, null); return; }
      const p1 = f.p;
      phase = { k: "find", what: "Anderes Ende", p: o!, surf: x.surf, room: rm, text: "Jetzt das andere Ende dieser Strecke anzielen.", done: (g) => { const d = flat(add(g.p, p1, -1)); if (!d || dist(g.p, p1) < 200) { say("Das ist noch dieselbe Stelle. Ziele auf das andere Ende."); return; } set(p1, d, dir); } }; redraw();
    } }; redraw();
  }
  const otherEnd = (x: Spot): V3 | null => { const P = points(s.runs.find((r) => r.id === x.run)!); return (x.atStart ? P[1] : P[P.length - 2]) ?? null; };
  /** Einfaches Messen: Leitung am letzten Punkt von einem neuen Standort aus fortsetzen */
  function moveSheet(): void {
    const r = run(); if (!r) return;
    put(); redraw();
    showSheet("Standort wechseln", h("p", { class: "au-p", text: "Merk dir die Stelle, auf die du gerade gezielt hast, zum Beispiel eine Fuge oder ein Stück Klebeband. Geh dann näher heran und zeig sie noch einmal." }),
      row(btn("Ich stehe am neuen Platz", () => goSpot({ run: r.id, atStart: false, text: "Letzter Punkt", p: endOf(r), surf: endSurf(r), room: r.room }), "primary", "au-moved")), row(btn("Hier bleiben", () => { hideSheet(); if (s.along === null && r.legs.length) alongSheet(); })));
  }
  more.addEventListener("click", spotSheet);

  function summary(): void {
    phase = phase.k === "draw" ? phase : { k: "idle" };
    const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
    const open = s.holes.filter((x) => x.thickness === null).length;
    const list = h("ul", { class: "au-sum" }, h("li", {}, h("b", { id: "au-sum-len", text: `${s.rough ? "≈ " : ""}${fmt(totalLength(s))}` }), " Leitungsweg"),
      h("li", {}, h("b", { text: n(s.devices.length, "Gerät", "Geräte") }), s.devices.length ? `: ${s.devices.map((d) => { const z = heightIn(s, d.room, d.p); return `${d.label}${z !== null && z > 50 ? ` (Höhe ${fmt(z)})` : ""}`; }).join(", ")}` : ""),
      h("li", {}, h("b", { text: n(s.holes.length, "Durchbruch", "Durchbrüche") }), open ? `, davon ${open} ohne Wanddicke` : ""),
      h("li", {}, h("b", { text: n(s.rooms.length, "Bereich", "Bereiche") }), `: ${s.rooms.map((r) => r.name).join(", ")}`));
    const end = (then: "plan" | "3d" | "bom" | "sales") => () => { const out = s; try { localStorage.removeItem(KEY); } catch { /* egal */ } shut(); host.finish(out, then); };
    showSheet("Aufmaß fertig?", list, h("p", { class: "au-p", text: `Kameramaße sind ungefähr${s.rough ? ", beim einfachen Messen deutlich ungenauer" : ""}. Wichtige Längen bitte nachmessen und unter „Maß eintippen“ berichtigen.` }),
      row(btn("Plan ansehen (2D)", end("plan"), "primary", "au-end-plan"), btn("3D-Ansicht", end("3d"), "", "au-end-3d")), row(btn("Stückliste", end("bom"), "", "au-end-bom"), btn("Angebot / Rechnung", end("sales"), "", "au-end-sales")),
      row(btn("Weiter messen", () => { hideSheet(); if (phase.k === "idle") spotSheet(); }, "", "au-back")));
  }
  done.addEventListener("click", summary);

  /* ---------- Start und Ende ---------- */
  function shut(): void { try { tracker?.stop(); } catch { /* schon zu */ } tracker = null; scene?.dispose(); root.remove(); document.documentElement.classList.remove("au-open"); host.closed?.(); }
  close.addEventListener("click", () => {
    if (!s.runs.length) { shut(); return; }
    showSheet("Aufmaß unterbrechen?", h("p", { class: "au-p", text: "Der Stand bleibt auf diesem Handy gespeichert. Beim nächsten Öffnen kannst du weitermachen." }), row(btn("Unterbrechen", () => { save(); shut(); }, "primary"), btn("Weiter messen", () => { hideSheet(); if (phase.k === "idle") spotSheet(); })));
  });
  async function begin(t: Tracker, resume: boolean): Promise<void> {
    tracker = t; scene = new SurveyScene(tags); scene.setFrame(frame);
    t.onSight = look;
    t.onEnd = () => { tracker = null; save(); intro("Die Kamera wurde beendet. Dein Stand ist gespeichert."); };
    root.classList.remove("au-intro"); introBox.remove(); ui.classList.remove("au-off");
    try { await t.start(ui, stage, scene.scene); }
    catch (e) { t.stop(); tracker = null; intro(failText(e)); return; }
    root.classList.toggle("au-ar", t.kind === "ar"); moveB.hidden = t.kind !== "tilt";
    floorCam = null; lostAt = emptyAt = 0; base = foot = null; useBase = false;
    if (resume) { s.rough ||= t.kind === "tilt"; mustFind = true; phase = { k: "idle" }; redraw(); spotSheet(); } else { phase = { k: "start", device: startDevice, room: s.rooms[0].id }; useBase = startWall && t.kind === "tilt"; redraw(); }
  }
  const failText = (e: unknown): string => { const n = (e as Error)?.name; return /Bewegungssensor/.test((e as Error)?.message ?? "") ? "Der Bewegungssensor wurde nicht freigegeben. Ohne ihn weiß die Seite nicht, wohin das Handy zeigt. Erlaube ihn im Browser für diese Seite und versuche es noch einmal." : n === "NotAllowedError" ? "Die Kamera wurde nicht freigegeben. Erlaube sie im Browser für diese Seite und versuche es noch einmal." : n === "NotFoundError" ? "Auf diesem Gerät wurde keine Kamera gefunden." : "Die Kamera lässt sich gerade nicht starten. Schließe andere Apps, die sie benutzen, und versuche es noch einmal."; };

  let startDevice: DeviceKind | null = "aussengeraet", startWall = false;
  /** auf Wunsch ohne Raumerkennung, auch wenn das Handy sie kann */
  let simple = false;
  const introBox = h("div", { class: "au-start", id: "au-start" });
  function intro(problem = ""): void {
    ui.classList.add("au-off"); root.classList.add("au-intro"); scene?.dispose(); tags.replaceChildren(); sheet.hidden = true;
    const old = s.runs.length ? s : readSurvey(localStorage.getItem(KEY));
    const eye = num("au-eye", localStorage.getItem(K_EYE) ?? "", "cm", "So hoch hältst du das Handy"), eyeBox = h("div", {}, eye.el, h("p", { class: "au-p", text: "Miss einmal vom Boden bis zum Handy vor deinen Augen und halte es dann immer etwa so hoch. Bleib beim Messen stehen und dreh dich nur. Zum Weitergehen gibt es den Knopf „Standort“." })); eyeBox.hidden = true;
    const mode = h("p", { class: "au-p au-mode", id: "au-mode", text: "Kamera wird geprüft …" });
    const go = h("button", { type: "button", class: "au-b primary", id: "au-go", disabled: "" }, "Kamera starten"), cont = h("button", { type: "button", class: "au-b", id: "au-resume", disabled: "" }, "Angefangenes Aufmaß fortsetzen");
    const swap = h("button", { type: "button", class: "au-b", id: "au-swap" }); swap.hidden = true; swap.addEventListener("click", () => { simple = !simple; intro(); });
    const pick = h("div", { class: "au-chips", role: "group", "aria-label": "Womit beginnt die Leitung?" });
    const where = h("div", { class: "au-chips", role: "group", "aria-label": "Wo ist der Anfang?" });
    const paint = () => {
      pick.replaceChildren(btn("Außengerät", () => { startDevice = "aussengeraet"; paint(); }, startDevice ? "on" : ""), btn("Nur ein Punkt", () => { startDevice = null; paint(); }, startDevice ? "" : "on"));
      where.replaceChildren(btn("am Boden", () => { startWall = false; paint(); }, startWall ? "" : "on"), btn("an der Wand", () => { startWall = true; paint(); }, startWall ? "on" : ""));
    };
    paint();
    const x = h("button", { type: "button", class: "au-x", "aria-label": "Schließen" }, "✕"); x.addEventListener("click", shut);
    introBox.replaceChildren(h("header", {}, h("h2", { text: "Maß nehmen mit Kamera" }), x), ...(problem ? [h("p", { class: "au-warn", id: "au-problem", text: problem })] : []),
      h("ol", { class: "au-steps" }, h("li", { text: "Außengerät anzielen und „Start“ antippen." }), h("li", { text: "Kamera an der Leitung entlangziehen. Die Länge läuft mit." }), h("li", { text: "An Wand und Ecke „Wandsprung“, durch die Wand „Durchbruch“." })),
      h("p", { class: "au-q", text: "Womit beginnt die Leitung?" }), pick, h("div", { class: "au-where" }, h("p", { class: "au-q", text: "Wo ist der Anfang?" }), where), mode, eyeBox,
      row(go), ...(old ? [row(cont)] : []), row(swap), h("p", { class: "au-p", text: "Das Kamerabild bleibt auf deinem Handy. Es wird nicht gespeichert und nicht verschickt." }));
    if (!introBox.isConnected) root.append(introBox);
    let ar = false;
    const make = (): Tracker | null => {
      if (given && ar) return given;
      if (ar) return new ArTracker();
      const cm = Number(eye.i.value.replace(",", "."));
      if (!(cm >= 50 && cm <= 250)) { mode.textContent = "Bitte eintragen, wie hoch du das Handy hältst (50 bis 250 cm)."; eye.i.focus(); return null; }
      localStorage.setItem(K_EYE, eye.i.value); return new TiltTracker(cm * 10);
    };
    go.addEventListener("click", () => { const t = make(); if (!t) return; s = emptySurvey(); undoStack = []; frame = FRAME0; void begin(t, false); });
    cont.addEventListener("click", () => { const t = make(); if (!t || !old) return; s = old; undoStack = []; frame = FRAME0; void begin(t, true); });
    void (async () => {
      const can = !!given || await arAvailable(); ar = can && !simple;
      const cam = !!navigator.mediaDevices?.getUserMedia;
      mode.textContent = ar ? "Dein Handy kann den Raum erkennen. Du darfst beim Messen herumgehen. Mach helles Licht an und zeig am Anfang auf den Boden." : cam && can ? "Ohne Raumerkennung misst du ungefähr und bleibst dabei stehen." : cam ? "Dein Browser kann den Raum nicht erkennen. Es geht nur das einfache, ungefähre Messen." : "Hier ist keine Kamera verfügbar.";
      swap.hidden = !can || !cam; swap.textContent = simple ? "Doch mit Raumerkennung messen" : "Ohne Raumerkennung messen"; eyeBox.hidden = ar || !cam; introBox.querySelector<HTMLElement>(".au-where")!.hidden = ar; go.disabled = cont.disabled = !ar && !cam;
    })();
  }
  intro();
  return { get survey() { return s; }, get phase() { return phase.k; }, close: shut, root } as AufmassHandle;
}
