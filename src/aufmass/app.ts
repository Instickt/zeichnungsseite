/**
 * Aufmaß mit der Kamera: Oberfläche und Ablauf.
 * Am Außengerät stehen → bis zur Wand zielen → „Wand“ → hochziehen → abbiegen → Durchbruch → nächster Raum → Gerät → Plan.
 * Man bleibt stehen und bewegt nur das Handy; gerechnet wird mit seiner Neigung und der Höhe, in der man es hält.
 * Unten steht immer genau ein großer Knopf für den nächsten Schritt, oben links macht eine kleine Figur den Schritt vor.
 */
import type { DeviceKind } from "../plan/model";
import "./aufmass.css";
import { SurveyScene } from "./draw3d";
import { FRAME0, UP, add, dist, flat, mul, sub, rayToWorld, turn, reanchor, toWorld, dirToWorld, dot, unit, v3, yawOf, type Frame, type Ray, type V3 } from "./geo";
import { begunAny, shapes, startShape, type Shape, MIN_LEG, addLeg, aim, anotherFromStart, connectHole, continueFrom, emptySurvey, endOf, endSurf, endWithDevice, endWithHole, farSide, farSurf, heightIn, holeWays, type HoleWay, jump, lastDir, roomAtSpot, nextRoomName, onPlane, openHoles, points, readSurvey, rightOf, room, setLength, legList, ratios, refit, rescale, wallKnown, spots, startRun, totalLength, type Along, type Heading, type Hole, type Jump, type Spot, type Surface, type Survey } from "./survey";
import { fmt, parseM } from "./text";
import { TRADES, tradeIcon, type Trade } from "./trades";
import { guide, type Guide } from "./guide";
import { roomPic, wayMap, wayPic } from "./map";
import { FloorMap, pickable } from "./floormap";
import { OFF, Walk, alignOne, alignTwo, onStorey, storeyAt, type Corner, type P2, type Route, type Site } from "./walk";
import { icon } from "../icons";
import { Anchor, share as shareOf } from "./anchor";
import { CORNER_NEAR, cornerNear, type Seen } from "./corner";
import { gripTo, moveGrip, runGrips, swing, type Grip } from "./grips";
import { areaOf, cornerTop, edgesOf, hitWall, setWall, squareShape, squareTol, wallFoot } from "./shape";
import { edgeNear, solveSpot, sortLooks, vague, type Look } from "./locate";
import { fitShot, recast, wallsToMeasure, type Truth } from "./scale";
import { keepOpenings, retilt, searchRoom, type Front, type OpeningBox, type View } from "./openings";
import { openWalls } from "./wandUi";
import { rayThrough, screenOf, EYE_GUESS, TiltTracker, tiltFix, type Tracker, fromThree } from "./tracker";
import type { NewGap } from "./site";
import { ArTracker, canWalk, wantsWalk } from "./artracker";
import { withPin, type Pin, type Pinned } from "./pins";

/** ab hier wird das Messen ungenau: weit weg (mm) bzw. sehr steil nach oben (Anteil der Blickrichtung) */
const FAR = 5000, STEEP = Math.sin((72 * Math.PI) / 180);
/** so oft ändert sich die angezeigte Länge (ms); die Linie selbst läuft flüssig mit */
const LIVE_MS = 500;
const KEY = "bkbcadx.aufmass.v1", K_EYE = "bkbcadx.aufmass.eye", K_TILT = "bkbcadx.aufmass.tilt", K_FOV = "bkbcadx.aufmass.blick", K_WAY = "bkbcadx.aufmass.art", K_WALLS = "bkbcadx.aufmass.walls", K_GRIP = "bkbcadx.aufmass.griff";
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
  walls: '<path d="M3 5l7 3v11l-7 3zM21 5l-7 3v11l7 3z" opacity=".5"/><path d="M10 8h4M10 19h4"/><path d="M3 5l7 3v11l-7 3zM21 5l-7 3v11l7 3z"/>',
  up: '<path d="M12 20V5"/><path d="m6 11 6-6 6 6"/>', down: '<path d="M12 4v15"/><path d="m6 13 6 6 6-6"/>', left: '<path d="M20 12H5"/><path d="m11 6-6 6 6 6"/>', right: '<path d="M4 12h15"/><path d="m13 6 6 6-6 6"/>',
  pins: '<path d="M8 3v11h13M8 14l-5 6"/><circle cx="8" cy="14" r="3"/><path d="m14 7 3-3 3 3M17 4v6"/>',
  ceil: '<path d="M3 4h18"/><path d="M12 20V8"/><path d="m8 12 4-4 4 4"/>', floor: '<path d="M3 20h18"/><path d="M12 4v12"/><path d="m8 12 4 4 4-4"/>',
};
/** So weit ist es ungefähr vom Handy bis zur Decke (mm), bis der Boden unter einer Wand gezeigt ist */
const UP_GAP = 1100;
/** gezeigte Ecke: Richtung, dazu der Punkt am Boden, falls darauf gezielt */
type Shown = Look & { p: V3 | null };
/** was gerade zu tun ist */
type Phase =
  | { k: "start"; device: DeviceKind | null; room: string; /** Anfang an der Wand, sonst am Boden */ wall: boolean }
  | { k: "draw"; run: string; heading: Heading }
  /** bekannten Punkt im Kamerabild wiederfinden (nächster Raum, neuer Standort) */
  | { k: "find"; what: string; p: V3; surf: Surface; room?: string; /** eigener Hinweis */ text?: string; /** führt „Zurück“ zum Fenster davor */ back?: () => void; done: (sight: { p: V3; n: V3 | null }) => void }
  /** Handy an einem bekannten Maß auf dem Boden abgleichen */
  | { k: "cal" }
  /** Raum aufnehmen: Ecken am Boden, dann (top) eine Ecke oben */
  | { k: "room"; id: string; top: boolean; tops: number[]; /** Ecken oben an der Decke statt unten am Boden; `top` ist dann der Boden unter einer Wand */ up: boolean }
  /** einmal umdrehen: Bilder für die Suche nach Türen und Fenstern sammeln */
  | { k: "sweep"; id: string; done: () => void }
  /** Wand mit dem Durchbruch: ihre linke und rechte Ecke zeigen. Die Wand selbst ist schon bekannt, es zählt nur die Richtung */
  | { k: "span"; hole: Hole; surf: Surface; p: V3; room: string; far: boolean; got: V3[]; then: () => void }
  /** Tür oder Fenster selbst zeigen: eine Ecke unten, die Ecke schräg gegenüber oben */
  | { k: "box"; id: string; first: { wall: number; x: number; z: number } | null }
  /** Mit Grundriss: Fenster oder Tür in einer Wand aus dem Plan zeigen, zwei Ecken schräg gegenüber */
  | { k: "gap"; first: { p: V3; n: V3 } | null }
  /** Mit Grundriss: Ecken anzielen, die im Plan bekannt sind; daraus folgen Standort und Blickrichtung. `got` = Stellen, vom Handy aus gemessen */
  | { k: "stand"; want: Corner[]; got: Shown[]; then: () => void }
  /** Mit Grundriss: Ecken aus dem Plan mit dem Finger in die echten Ecken ziehen, `back` = was vorher lief */
  | { k: "align"; up: boolean; back: Phase | null; then: () => void }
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
/** Messen auf einem Blatt, dessen Wände schon gezeichnet sind */
export interface PlanStart {
  name: string; site: Site; survey: Survey;
  /** Standort aus dem Plan, null = erst auf der Karte zeigen */
  at: P2 | null;
  /** Stockwerk, auf dem man anfängt (Höhe des Fußbodens) */
  floor: number;
  /** Standort hat sich geändert */
  moved(p: P2, floor: number): void;
  /** Fenster oder Tür in den Plan setzen (Ecken an der Wandfläche, Höhen über dem Fußboden der Wand); Text = geht nicht */
  opening?(o: NewGap): { site: Site; id: string } | string;
  /** wieder herausnehmen */
  unopen?(id: string): Site;
  /** lieber wie sonst ohne Grundriss messen */
  without?(): void;
}
export interface AufmassHost {
  plan?: PlanStart;
  together?: Together;
  finish(s: Survey, then: "plan" | "3d" | "bom" | "sales"): void;
  toast(m: string, error?: boolean): void;
  /** Aufmaß aus dem Plan weiterführen; `straight` = gleich anbieten statt nur als zweiter Knopf */
  resume?: { survey: Survey; name: string; straight: boolean; /** es gibt gemessene Wände */ walled?: boolean };
  /** Blatt mit gemessenen Wänden neu öffnen und den Standort über zwei Ecken finden */
  walls?(): void;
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
export interface AufmassHandle { survey: Survey; readonly phase: string; /** noch anzuzielende Ecken im Plan */ readonly stand: V3[] | null; readonly frame: Frame; readonly cam: ReturnType<Tracker["camera"]> | null; /** Ecken aus dem Plan im Bild (px), zum Ziehen */ readonly dots: { p: V3; x: number; y: number }[]; /** wo die gesetzten Ecken gerade im Bild liegen, gemessen vom Fadenkreuz */ readonly spots: ({ x: number; y: number } | null)[]; close(): void; root: HTMLElement }

/** Wie der Maßstab entsteht: Maße eintippen und je Wand ein Foto, Wände grob und eine nachmessen, zuerst eine Wand, oder nur über die Handyhöhe */
type Way = "fotos" | "grob" | "wand" | "hoehe";
/** so viele Richtungen (je 20°) sieht man beim Umdrehen */
const TURN = 18;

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
  let scaleBy: Way = (["fotos", "grob", "wand", "hoehe"] as const).find((x) => x === localStorage.getItem(K_WAY)) ?? "fotos";
  /** Handyhöhe und Neigung, mit denen gerade gerechnet wird; `left` = zum Messen weggegangen, der Standort stimmt nicht mehr */
  let eyeOn = EYE_GUESS, tiltOn = 0, left = false;
  /** Bilder vom Umdrehen, nur im Arbeitsspeicher, und Ausschnitte der gefundenen Türen und Fenster */
  let views: View[] = [], thumbs = new Map<string, string>(), lastView = { t: 0, f: v3(0, 0, 0) };
  let lostAt = 0, liveAt = 0, liveFor = "", viewW = 0, viewH = 0;
  let lastBig = "";

  /* ---------- Mit Grundriss: bekannte Wände, Standort ---------- */
  const plan = host.plan;
  let walk: Walk | null = null, way: Route | null = null, wrong: "raum" | "weg" | null = null, onLevel = "", turned = false, pairNo = 0, setAsk = false;
  /** nur das Stockwerk, auf dem man steht */
  let site: Site | null = plan ? onStorey(plan.site, plan.floor) : null, wallsOn = localStorage.getItem(K_WALLS) !== "aus";
  const setAt = (p: P2, floor = site!.floor) => { if (floor !== site!.floor) { site = onStorey(plan!.site, floor); floorMap!.show(site); } walk = new Walk(site!, p); anchor?.reset(); plan!.moved(p, floor); };
  const storeyName = (z: number) => (plan!.site.storeys.length > 1 ? storeyAt(plan!.site, z)?.name ?? "" : "");
  /** Raum, in dem man laut Plan steht */
  const roomHere = (): string => { const w = walk!; return roomAtSpot(s, w.at, w.indoors ? null : w.closed ? "Außen" : "Vor Ort", w.site.floor, (p) => w.roomAt(p) === w.here).id; };
  /** im Plan vorbereitetes Gerät bei diesem Punkt */
  const markAt = (p: V3 | null) => (p && site ? site.marks.map((m) => ({ m, d: Math.hypot(m.p.x - p.x, m.p.y - p.y) })).filter((x) => x.d < 800).sort((a, b) => a.d - b.d)[0]?.m ?? null : null);

  /* ---------- Gerüst ---------- */
  const stage = h("div", { class: "au-stage" }), tags = h("div", { class: "au-tags", "aria-hidden": "true" });
  const place = h("b", { class: "au-place" }), total = h("span", { class: "au-total", id: "au-total" });
  const close = h("button", { type: "button", class: "au-x", id: "au-close", "aria-label": "Aufmaß schließen" }, "✕");
  const undoB = h("button", { type: "button", class: "au-undo", id: "au-undo", "aria-label": "Letzten Schritt zurücknehmen" }, svg(I.undo));
  const redoB = h("button", { type: "button", class: "au-undo", id: "au-redo", "aria-label": "Schritt wiederholen" }, svg(I.redo));
  const cross = h("button", { type: "button", class: "au-cross", id: "au-cross", "aria-label": "Punkt hier setzen" }, h("i"));
  /** grüner Strich auf der erkannten Raumkante */
  const edgeLine = h("i", { class: "au-edge", id: "au-edge" }); edgeLine.hidden = true;
  /** Umriss der gemeinten Ecke rund ums Fadenkreuz: So muss es im Kamerabild aussehen */
  const ghost = h("div", { class: "au-ghost", id: "au-ghost", "aria-hidden": "true" }); ghost.hidden = true;
  /** wo die nächste Ecke aus dem Plan ungefähr ist, oder wohin man sich dafür drehen muss */
  const there = h("div", { class: "au-there", id: "au-there", role: "status" }); there.hidden = true;
  /** Raum unten am Boden oder oben an der Decke zeichnen, wählbar vor der ersten Ecke */
  let drawUp = false;
  const upBtn = (id: string, up: boolean, icon: string, text: string) => { const b = h("button", { type: "button", role: "radio", id }, svg(icon), h("span", { text })); b.addEventListener("click", () => { if (phase.k !== "room" && phase.k !== "align") return; drawUp = up; phase = { ...phase, up }; redraw(); }); return b; };
  const upDown = h("div", { class: "au-updown", id: "au-updown", role: "radiogroup", "aria-label": "Wo zeigst du die Ecken?" }, upBtn("au-down", false, I.floor, "Unten am Boden"), upBtn("au-up", true, I.ceil, "Oben an der Decke")); upDown.hidden = true;
  /** Erkannte Ecke: ihre drei Linien liegen grün auf dem Kamerabild */
  const found3 = document.createElementNS("http://www.w3.org/2000/svg", "svg"); found3.setAttribute("class", "au-corner"); found3.id = "au-corner"; found3.setAttribute("aria-hidden", "true"); found3.innerHTML = '<path class="o"/><path/><circle r="9"/>'; found3.style.display = "none";
  /** Frage zur gerade gesetzten Ecke; wer sie nicht beantwortet, misst einfach weiter */
  const askText = h("p"), ask90 = h("div", { class: "au-ask", id: "au-ask", role: "group", "aria-label": "Rechter Winkel?" }, askText); ask90.hidden = true;
  const crossTag = h("span", { class: "au-cross-tag", id: "au-cross-tag" }), live = h("strong", { class: "au-live", id: "au-live" });
  const hint = h("p", { class: "au-hint", id: "au-hint", role: "status" });
  /** Tempo beim Drehen: Der Zeiger wandert von grün nach rot */
  const paceText = h("b"), paceDot = h("i"), pace = h("div", { class: "au-pace", id: "au-pace", role: "status" }, h("span", { class: "au-pace-bar", "aria-hidden": "true" }, paceDot), paceText); pace.hidden = true;
  const side = h("div", { class: "au-side" });
  const main = h("button", { type: "button", class: "au-main", id: "au-main" });
  const more = h("button", { type: "button", class: "au-foot-b", id: "au-more" }, svg(I.go), h("span", { text: "Weiter ab" }));
  const done = h("button", { type: "button", class: "au-foot-b au-done", id: "au-done" }, h("span", { text: "Fertig" }));
  const shut_ = h("button", { type: "button", class: "au-foot-b au-shut", id: "au-room-close" }, h("span", { text: "Raum schließen" })); shut_.hidden = true;
  const sheet = h("div", { class: "au-sheet", id: "au-sheet", role: "dialog", "aria-modal": "false" });
  const show = h("button", { type: "button", class: "au-guide", id: "au-guide", "aria-label": "Anleitung größer oder kleiner" }); show.addEventListener("click", () => { bigBy = "hand"; show.classList.toggle("big"); }); let bigBy = "";
  /** Weg von oben: Man sieht sofort, wenn eine Ecke falsch herum ist */
  const map = h("button", { type: "button", class: "au-map", id: "au-map", "aria-label": "Weg von oben, größer oder kleiner" }); map.hidden = true; map.addEventListener("click", () => map.classList.toggle("big"));
  const floorMap = plan ? new FloorMap(site!, 104) : null;
  const note = h("p", { class: "au-note", role: "alert" }); note.hidden = true;
  const ui = h("div", { class: "au-ui" }, tags,
    h("header", { class: "au-top" }, close, h("div", { class: "au-head" }, h("div", { class: "au-where" }, tradeIcon("klima"), place), total), undoB, redoB),
    there, found3, ghost, edgeLine, cross, crossTag, live, show, map, side, note, h("footer", { class: "au-foot" }, pace, ask90, upDown, hint, h("div", { class: "au-foot-row" }, more, main, shut_, done)), sheet);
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
  sideB("au-pins", I.pins, "Ecken ziehen", () => pullCorners());
  sideB("au-swap", I.go, "Andere Ecken", () => { pairNo++; distrust = true; misses = 0; aimStand((phase as { then: () => void }).then, true); });
  sideB("au-measure", I.ruler, "Maße", () => lengthSheet());
  const wallsB = plan && sideB("au-walls", I.walls, "Wände", () => { wallsOn = !wallsOn; localStorage.setItem(K_WALLS, wallsOn ? "an" : "aus"); syncWalls(); });
  const syncWalls = () => { scene?.showWalls(wallsOn); wallsB?.setAttribute("aria-pressed", String(wallsOn)); };

  const peekB = h("button", { type: "button", class: "au-peek", id: "au-peek", "aria-label": "Plan oder 3D kurz ansehen" }, icon("eye", 24), h("span", { text: "2D / 3D" })); peekB.hidden = true; ui.insertBefore(peekB, side);
  peekB.addEventListener("click", () => showSheet("Kurz ansehen", h("p", { class: "au-p", text: "Bleib so stehen. Mit „Zurück zur Kamera“ misst du genau hier weiter." }), row(btn("Plan (2D)", () => peek("plan"), "primary", "au-peek-plan"), btn("3D-Ansicht", () => peek("3d"), "primary", "au-peek-3d")), row(btn("Weiter messen", hideSheet))));

  /* ---------- Stand ---------- */
  const save = () => { if (onward || phase.k === "cal") return; try { if (begunAny(s)) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch { /* voll */ } };
  const now = () => JSON.stringify({ s, phase: phase.k === "draw" || phase.k === "room" || (plan && phase.k === "start") ? phase : null, frame, wayPoint, eyeOn, tiltOn, left, lost: mustFind });
  const step = () => { undoStack.push(now()); redoStack = []; if (undoStack.length > 100) undoStack.shift(); };
  const redraw = () => { note.hidden = true; save(); scene?.draw(blind() ? emptySurvey() : s, here()); update(); share(); };
  /* ---------- Gemeinsamer Raum: Die anderen sehen das Aufmaß schon beim Messen wachsen ---------- */
  let sentAt = 0, sentTo: V3 | null = null;
  /** nach jedem gesetzten Punkt, dazwischen mit der laufenden Strecke `to` (höchstens alle 1,2 s) */
  function share(to: V3 | null = null): void {
    if (!host.progress || !host.shared?.() || phase.k === "cal" || phase.k === "find" || phase.k === "stand" || phase.k === "align") return;
    const c = structuredClone(s), firm = c.runs.some((r) => r.legs.length) || shapes(c).length > 0;
    if (to && phase.k === "draw" && walk) { const r = c.runs.find((r) => r.id === (phase as { run: string }).run)!; way?.legs.forEach((l) => addLeg(r, l.to, l.surf)); }
    else if (to && phase.k === "draw") addLeg(c.runs.find((r) => r.id === (phase as { run: string }).run)!, to, phase.heading.surf);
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
  /** Weiß das Handy (noch) nicht, wo es steht, bleibt alles Gemessene verborgen: Es läge sonst irgendwo im Bild */
  const blind = (): boolean => phase.k === "find" || phase.k === "stand" || mustFind || (!!plan && !turned && phase.k !== "align");
  /** Raum, in dem gerade gemessen wird */
  const here = (): string | null => (phase.k === "draw" ? run()?.room ?? null : phase.k === "find" ? phase.room ?? null : phase.k === "span" ? phase.room : shape()?.room ?? null);
  const shape = (): Shape | null => (phase.k === "room" || phase.k === "sweep" || phase.k === "box" ? s.shapes?.find((x) => x.id === (phase as { id: string }).id) ?? null : null);
  /** Raum, dessen Wände schon bekannt sind: Dann muss niemand mehr auf die Bodenkante zielen */
  const known = (): Shape | null => (!walk && phase.k === "start" && phase.wall ? shapes(s).find((x) => (x.wall ? !!sight && !!hitWall(x, rayToWorld(frame, sight)) : !x.open) && x.room === (phase as { room: string }).room) ?? null : null);
  const run = () => (phase.k === "draw" ? s.runs.find((r) => r.id === (phase as { run: string }).run) ?? null : null);
  const free = (surf: Surface, ref: V3 | null = null): Heading => ({ surf, lock: null, ref });
  const drawOn = (id: string) => { const r = s.runs.find((x) => x.id === id)!; phase = { k: "draw", run: id, heading: free(endSurf(r), lastDir(s, r)) }; base = null; hideSheet(); redraw(); };
  function load(u: string): void {
    const o = JSON.parse(u) as { s: Survey; phase: Phase | null; frame: Frame; wayPoint: string | null; eyeOn: number; tiltOn: number; left: boolean; lost?: boolean };
    // Mit Grundriss steht man, wo man steht: Rückgängig ändert daran nichts
    if (!plan && (o.eyeOn !== eyeOn || o.tiltOn !== tiltOn)) setEye(o.eyeOn, o.tiltOn); left = o.left; mustFind = !plan && !!o.lost; if (scene) scene.focus = null;
    // Der Zug von eben kann im früheren Stand fehlen
    phase = { k: "idle" }; s = o.s; if (!plan) { frame = o.frame; scene?.setFrame(frame); } wayPoint = o.wayPoint; base = null; hideSheet();
    const hole = wayPoint && s.holes.find((x) => x.id === wayPoint);
    phase = o.phase ?? (begunAny(s) ? { k: "idle" } : { k: "start", device: startDevice, room: s.rooms[0].id, wall: startWall }); redraw();
    if (plan && phase.k === "start" && !o.phase) { firstSheet(); return; }
    if (phase.k === "idle") { if (hole) holeSheet(hole); else spotSheet(); }
  }
  /** „Zurück“ geht immer genau eine Handlung zurück: Kante, Fenster davor, dann der letzte Punkt */
  undoB.addEventListener("click", () => {
    if (base) { base = null; update(); return; }
    if (phase.k === "stand") { if (phase.got.length) { phase = { ...phase, got: [] }; redraw(); } return; }
    if (phase.k === "align") { const u = pinsWas.pop(); if (u) { pins = u.pins; turned = u.turned; setEye(u.eye, tiltOn); setFrame(u.frame); standHere(me()); redraw(); } return; }
    if (phase.k === "find" && phase.back) { phase.back(); return; }
    const u = undoStack.pop(); if (!u) return;
    redoStack.push(now()); load(u);
  });
  redoB.addEventListener("click", () => { const u = redoStack.pop(); if (!u) return; undoStack.push(now()); load(u); });

  /* ---------- Zielen (jedes Bild) ---------- */
  /* ---------- Am Kamerabild ausrichten: Beim Drehen auf der Stelle darf nichts wegrutschen ---------- */
  let anchor: Anchor | null = null, dirAt = 0, dirLast: V3 | null = null, still = 0, seenAt = 0;
  function hold(x: Ray): void {
    if (tracker?.holds) { tracker.rest?.(left); return; }
    const t = performance.now(), dt = t - dirAt; if (dt < 100) return;
    // Das Kamerabild kommt etwas später als der Sensor: nur vergleichen, wenn das Handy ruhig ist
    still = dirLast && Math.acos(Math.min(1, dot(x.d, dirLast))) * 180 / Math.PI / dt < 0.012 ? still + 1 : 0; dirAt = t; dirLast = x.d;
    // Zum Nachmessen geht man weg, dann stimmt der Platz nicht mehr
    if (!anchor || !tracker?.turnBy || still < 2 || left || phase.k === "cal" || root.querySelector("#au-true-ok, #au-pick-map") || (!anchor.busy && t - seenAt < 350)) return;
    seenAt = t; const v = tracker.grab?.(), fix = v ? anchor.see(v, yawOf(v.f)) : 0; if (fix) { tracker.turnBy(fix); cor = corWas = null; }
  }
  /** Einmal ganz herum fehlten ein paar Grad: Die Ecken dazwischen liegen anteilig daneben, also anteilig zurückdrehen */
  function round(by: (yaw: number) => number): void {
    if (plan || (phase.k !== "room" && phase.k !== "sweep")) return; const id = phase.id;
    const fix = (o: Survey, f: Frame) => { const x = o.shapes?.find((y) => y.id === id); if (!x) return; const go = (p: V3, c: V3) => swing(p, c, (a) => by(a - f.yaw)); if (x.raw) { x.raw = x.raw.map((p) => go(p, x.at)); x.pts = squareShape(x) ?? x.raw; } else x.pts = x.pts.map((p) => go(p, x.at)); if (x.cam) x.cam.pts = x.cam.pts.map((p) => go(p, v3(0, 0, 0))); };
    fix(s, frame); undoStack = undoStack.map((u) => { const o = JSON.parse(u) as { s: Survey; frame: Frame }; fix(o.s, o.frame); return JSON.stringify(o); });
    views = views.map((v) => { const a = by(yawOf(v.f)); return { ...v, o: turn(v.o, a), f: turn(v.f, a), r: turn(v.r, a), u: turn(v.u, a) }; }); redraw();
  }

  /* ---------- Gesetzte Punkte mit dem Finger verschieben ---------- */
  const gripRing = h("i", { class: "au-grip", id: "au-grip" }); gripRing.hidden = true; ui.append(gripRing);
  let grab: { id: number; g: Grip; pull?: Pull; x: number; y: number; dx: number; dy: number; on: boolean } | null = null, dragged = 0;
  const grips = (): Grip[] => (!sheet.hidden || blind() || !scene || !tracker ? [] : phase.k === "room" ? (phase.top ? [] : shape()!.pts.map((p) => ({ p, shape: shape()!.id }))) : phase.k === "draw" || phase.k === "idle" || phase.k === "start" ? runGrips(s, here()) : []);
  const rayAt = (x: number, y: number): Ray => rayToWorld(frame, rayThrough(tracker!.camera(), (x / viewW) * 2 - 1, 1 - (y / viewH) * 2));
  ui.addEventListener("pointerdown", (e) => {
    if (grab || !e.isPrimary || !(e.target === ui || cross.contains(e.target as Node))) return;
    const b = ui.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; let best: { g: Grip; x: number; y: number; d: number; plan?: boolean } | null = null;
    for (const g of grips()) { const q = scene!.spot(g.p, tracker!.camera(), viewW, viewH), d = q ? Math.hypot(q.x - x, q.y - y) : 1e9; if (d < 34 && (!best || d < best.d)) best = { g, ...q!, d }; }
    // Ecken aus dem Plan: Liegt ein Punkt der Leitung darauf, geht er vor
    if (!best || phase.k === "align") for (const p of plansCorners()) { const q = scene!.spot(p, tracker!.camera(), viewW, viewH), d = q ? Math.hypot(q.x - x, q.y - y) : 1e9; if (d < 34 && (!best || d < best.d)) best = { g: { p }, ...q!, d, plan: true }; }
    if (!best) return; grab = { id: e.pointerId, g: best.g, ...(best.plan ? { pull: { p: best.g.p, frame, eye: eyeNow(), got: null } } : {}), x, y, dx: best.x - x, dy: best.y - y, on: false }; ui.setPointerCapture(e.pointerId);
  });
  ui.addEventListener("pointermove", (e) => {
    if (!grab || e.pointerId !== grab.id || !tracker) return; const b = ui.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    if (!grab.on) { if (Math.hypot(x - grab.x, y - grab.y) < (/* beim Ausrichten zählt auch ein kleiner Schubs */ phase.k === "align" ? 2 : 8)) return; grab.on = true; if (grab.pull) startPull(grab.pull); else step(); }
    if (grab.pull) { pull(grab.pull, x + grab.dx, y + grab.dy); return; }
    const ray = rayAt(x + grab.dx, y + grab.dy), to = gripTo(s, grab.g, ray), hit = to && walk && !grab.g.shape ? walk.aim({ o: ray.o, d: unit(add(to, ray.o, -1)) }) : null;
    // Mit Grundriss bleibt der Punkt auf seiner Wand
    if (!to || (walk && !grab.g.shape && !(hit && dist(hit.p, to) < 120))) return;
    moveGrip(s, grab.g, to); scene!.draw(s, here()); const q = scene!.spot(to, tracker.camera(), viewW, viewH); gripRing.hidden = !q; if (q) gripRing.style.transform = `translate(${q.x}px, ${q.y}px)`;
  });
  /** Einmal je Handy sagen, dass es geht */
  const tellGrip = () => { try { if (localStorage.getItem(K_GRIP)) return; localStorage.setItem(K_GRIP, "1"); } catch { return; } say("Sitzt ein Punkt nicht genau? Schieb ihn mit dem Finger an die richtige Stelle."); };
  const drop = (e: PointerEvent) => { if (!grab || e.pointerId !== grab.id) return; const { pull: q, x, y, dx, dy } = grab; let { on } = grab; grab = null;
    // Nur angetippt: Der Punkt sitzt schon richtig
    if (q && !on && phase.k === "align" && e.type === "pointerup") { on = true; startPull(q); pull(q, x + dx, y + dy); }
    if (on) { dragged = performance.now(); base = null; if (q) endPull(q); redraw(); } gripRing.hidden = true; };
  /* ---------- Ecken aus dem Plan in die echten Ecken ziehen: Der Raum bleibt, der Standort richtet sich aus ---------- */
  interface Pull { p: V3; frame: Frame; eye: number; got: { pins: Pin[]; got: Pinned } | null }
  let pins: Pin[] = [], pinsWas: { pins: Pin[]; frame: Frame; eye: number; turned: boolean }[] = [], planEnds: V3[] = [];
  const eyeNow = () => (tracker?.holds || tracker?.walks ? eyeOn : fromThree(tracker!.camera().position).z);
  const setFrame = (f: Frame) => { frame = f; scene?.setFrame(f); };
  /** Steht der errechnete Platz in einer Wand, etwas zurück zum bisherigen */
  const standHere = (t: P2) => { const w = walk!; let at: P2 = { x: t.x, y: t.y }; for (let k = 1; k <= 8 && w.solid(at); k++) at = { x: t.x + (w.at.x - t.x) * k / 8, y: t.y + (w.at.y - t.y) * k / 8 }; setAt(at); paintSite(); };
  /** wo man im Plan gerade steht; wer herumgehen darf, ist nicht mehr am Nullpunkt */
  const me = (): V3 => (tracker?.walks ? toWorld(frame, fromThree(tracker.camera().position)) : frame.t);
  let strollAt = 0;
  /** Beim Herumgehen mitkommen: Welche Wände sind von hier zu sehen? */
  function stroll(): void {
    if (!tracker?.walks || !walk || !turned || grab || phase.k === "stand" || !sheet.hidden || performance.now() - strollAt < 700) return;
    const p = me(); if (Math.hypot(p.x - walk.at.x, p.y - walk.at.y) < 350 || walk.solid(p)) return; strollAt = performance.now(); setAt({ x: p.x, y: p.y }); paintSite();
  }
  const plansCorners = (): V3[] => (!walk || !scene || !tracker || !sheet.hidden || blind() ? [] : phase.k === "align" ? planEnds.filter((p) => (p.z > walk!.site.floor + 1) === (phase as { up: boolean }).up || !planEnds.some((q) => q.z > walk!.site.floor + 1)) : phase.k === "start" || phase.k === "draw" ? planEnds : []);
  function pullCorners(): void {
    if (!walk || !sight) return; const w = walk;
    if (phase.k === "stand") {
      // Noch keine Richtung bekannt: die erste Ecke dorthin legen, wo das Handy gerade hinschaut
      const { then, want } = phase, d = flat(sight.d); if (!turned || distrust) setFrame({ yaw: yawOf(add(want[0].p, v3(w.at.x, w.at.y, want[0].p.z), -1)) - (d ? yawOf(d) : 0), t: v3(w.at.x, w.at.y, w.site.floor) });
      pins = []; pinsWas = []; phase = { k: "align", up: drawUp, back: null, then };
    } else { const back = phase; pinsWas = []; fade(); phase = { k: "align", up: drawUp, back, then: () => {} }; }
    base = null; hideSheet(); paintSite(); redraw();
  }
  /** Seit dem letzten Ausrichten kann das Handy gewandert sein: Frühere Ecken sind nur noch ein Anhalt */
  const fade = () => { pins = pins.map((x) => ({ ...x, soft: true })); };
  const startPull = (q: Pull) => { if (phase.k !== "align") { pinsWas = []; fade(); phase = { k: "align", up: q.p.z > walk!.site.floor + 1, back: phase, then: () => {} }; } pinsWas.push({ pins, frame, eye: eyeOn, turned }); update(); };
  function pull(q: Pull, x: number, y: number): void {
    const r = rayThrough(tracker!.camera(), (x / viewW) * 2 - 1, 1 - (y / viewH) * 2);
    q.got = withPin(pins, { p: q.p, d: r.d, off: v3(r.o.x, r.o.y, r.o.z - q.eye) }, q.frame, q.eye);
    // Während des Ziehens bleibt die Kamera, der Plan rückt entsprechend tiefer oder höher
    const { frame: f, eye } = q.got.got; setFrame({ yaw: f.yaw, t: { ...f.t, z: f.t.z + eye - q.eye } });
    gripRing.hidden = false; gripRing.style.transform = `translate(${x}px, ${y}px)`;
  }
  function endPull(q: Pull): void {
    if (!q.got) { pinsWas.pop(); return; }
    const { frame: f, eye } = q.got.got;
    if (Math.hypot(f.t.x - q.frame.t.x, f.t.y - q.frame.t.y) > 4000 || (!tracker?.walks && walk!.solid(f.t))) { pinsWas.pop(); setFrame(q.frame); redraw(); say("Das passt nicht zum Plan. Schau auf der Karte, welche Ecke das ist, oder zieh zuerst eine andere."); return; }
    pins = q.got.pins; turned = true; distrust = false; if (Math.abs(eye - q.eye) > 1) setEye(eye, tiltOn); setFrame(f); standHere(me());
  }
  const pullFrom = (then: () => void) => { pinsWas = []; fade(); phase = { k: "align", up: drawUp, back: null, then }; base = null; hideSheet(); paintSite(); redraw(); };
  /** „Passt so“: weiter, wo man war */
  function aligned(): void {
    if (phase.k !== "align") return; const { back, then } = phase; pinsWas = []; pairNo = 0; misses = 0;
    if (back) { phase = back; redraw(); } else { phase = { k: "idle" }; then(); }
  }
  /** Gelbe Punkte auf den Ecken; beim Zeichnen klein, beim Ausrichten groß */
  const dots = h("div", { class: "au-dots", id: "au-dots", "aria-hidden": "true" }); ui.prepend(dots);
  function paintDots(): void {
    const P = plansCorners(); while (dots.children.length < P.length) dots.append(h("i")); dots.classList.toggle("big", phase.k === "align");
    [...dots.children].forEach((e, i) => { const q = P[i] && scene!.spot(P[i], tracker!.camera(), viewW, viewH), on = !!q && q.x > -20 && q.y > -20 && q.x < viewW + 20 && q.y < viewH + 20, el = e as HTMLElement; if (el.hidden === on) el.hidden = !on; if (on) { el.style.transform = `translate(${q!.x.toFixed(1)}px, ${q!.y.toFixed(1)}px)`; el.classList.toggle("set", pins.some((x) => !x.soft && dist(x.p, P[i]) < 5)); } });
  }
  ui.addEventListener("pointerup", drop); ui.addEventListener("pointercancel", drop);
  ui.addEventListener("click", (e) => { if (performance.now() - dragged < 350) { e.stopPropagation(); e.preventDefault(); } dragged = 0; }, true);

  function look(x: Ray | null): void {
    sight = x; if (x) hold(x);
    if (!x) { if (!lostAt) lostAt = performance.now(); } else lostAt = 0;
    const ray = x && rayToWorld(frame, x);
    target = null; snapped = false; way = null; wrong = null; onLevel = "";
    if (x && (phase.k === "room" || phase.k === "sweep")) gather(x);
    const sought = !!x && (phase.k === "stand" || phase.k === "span" || (phase.k === "room" && !(phase.top && phase.up)));
    if (sought) seeEdge(); else if (edge !== null || cor) { edge = null; edgeLine.hidden = true; cor = null; }
    // Ist die Ecke erkannt, zählt sie und nicht das Fadenkreuz daneben
    const hit = x && atCorner(x), world = hit && rayToWorld(frame, hit); paintCorner();
    if (x && phase.k === "stand") { target = onPlane(hit!, v3(0, 0, 0), UP, 15_000) ?? (flat(x.d) && add(x.o, x.d, 3000)); snapped = edge !== null || !!cor; }
    else if (ray && phase.k === "draw" && walk) {
      const hit = walk.aim(ray), got = hit && walk.route(endOf(run()!), phase.heading.surf, hit);
      if (typeof got === "string") wrong = got; else if (got) { way = got; onLevel = hit?.level?.name ?? ""; target = got.legs.at(-1)?.to ?? endOf(run()!); snapped = true; }
    } else if (ray && phase.k === "draw") {
      const r = run()!, a = aim(ray, endOf(r), phase.heading.surf, phase.heading.lock, phase.heading.ref);
      target = a?.p ?? null; snapped = !!a?.snapped;
    } else if (ray && phase.k === "room") {
      const r = shape()!; if (phase.top && phase.up) { const w = wallFoot(r.pts, !!r.wall, ray); target = w && ray.o.z - w.p.z > 400 ? w.p : null; }
      else if (phase.top) target = cornerTop(r, world!);
      else { const g = phase.up ? onPlane(world!, v3(0, 0, groundZ() + upHigh()), v3(0, 0, -1), 15_000) : ground(world!), first = r.pts[0] && { ...r.pts[0], z: g?.z ?? 0 }; target = g; if (g && r.pts.length > 2 && dist(g, first) < 250) { target = first; snapped = true; } }
    } else if (ray && phase.k === "span") target = onSpan(ray, phase.p, phase.surf.n);
    else if (ray && phase.k === "gap") { const f = phase.first; target = f ? onWallPlane(ray, f.p, f.n) : onWallHere(ray)?.p ?? null; if (target && target.z < site!.floor) target = { ...target, z: site!.floor }; }
    else if (ray && phase.k === "box") target = hitWall(shape()!, ray)?.p ?? null;
    else if (ray && phase.k === "sweep") target = ray.o;
    else if (ray && phase.k === "align") target = turned ? ray.o : null;
    else if (ray && phase.k !== "idle") target = seek(ray);
    const rs = shape(), last = rs?.pts.at(-1), foot = rs && phase.k === "room" && phase.top && target ? rs.pts.find((p) => p.x === target!.x && p.y === target!.y) : null;
    if (walk && phase.k === "draw") { let a = endOf(run()!); scene?.drawLive(null, s.along, (way?.legs ?? []).map((l) => { const e: [V3, V3] = [a, l.to]; a = l.to; return e; })); }
    else scene?.drawLive(phase.k === "draw" ? { from: endOf(run()!), to: target, heading: phase.heading, snapped } : null, s.along, phase.k === "span" ? (target && phase.got[0] ? [[phase.got[0], target]] : []) : phase.k === "box" ? boxLines() : phase.k === "gap" ? gapLines() : target && foot ? [[foot, target]] : target && last && phase.k === "room" && !phase.top ? [[{ ...last, z: target.z }, target]] : []);
    shareLive();
    if (scene && tracker) { scene.place(tracker.camera(), viewW, viewH); paintDots(); stroll(); }
    if (turnPic && ray) turnPic(ray);
    aimText();
  }
  /** solange ein Fenster mit dem Bild vom Raum offen ist: zeigt, auf welche Wand das Handy gerade schaut */
  let turnPic: ((ray: Ray) => void) | null = null;
  /** angenommene Höhe der Decke über dem Boden, bis der Boden unter einer Wand gezeigt ist */
  const upHigh = () => eyeOn + UP_GAP;
  const size = () => { viewW = ui.clientWidth; viewH = ui.clientHeight; };
  window.addEventListener("resize", size);
  /** Boden unter dem Handy in der Welt des Aufmaßes */
  const groundZ = () => toWorld(frame, v3(0, 0, 0)).z;
  const ground = (ray: Ray): V3 | null => onPlane(ray, v3(0, 0, groundZ()), UP, 15_000);
  /** Startpunkt oder bekannten Punkt suchen: am Boden direkt, an der Wand erst ihre Unterkante, dann der Punkt darüber */
  let found: { p: V3; n: V3 | null } | null = null;
  const onWall = () => (walk ? false : phase.k === "start" ? phase.wall : phase.k === "find" && phase.surf.kind === "wand");
  function seek(ray: Ray): V3 | null {
    let p: V3 | null, n: V3 | null;
    if (walk) { const x = walk.aim(ray); onLevel = x?.level?.name ?? ""; found = x && { p: x.p, n: x.surf.n }; return x?.p ?? null; }
    const k = known(), w = k && hitWall(k, ray); if (k) { found = w; return w?.p ?? null; }
    if (onWall() && base) { p = onPlane(ray, base.p, base.n); n = base.n; }
    else if (phase.k === "find" && phase.surf.kind === "decke") { p = onPlane(ray, phase.p, phase.surf.n); n = phase.surf.n; }
    else { p = ground(ray); n = UP; }
    found = p && { p, n }; return p;
  }
  /** Wand quer zur Blickrichtung */
  const facing = (): V3 => mul(flat(dirToWorld(frame, sight!.d)) ?? v3(0, 1, 0), -1);

  /** Raumecke auf der bekannten Wand: Es zählt nur die Richtung, ein Schrank davor stört nicht */
  function onSpan(ray: Ray, p: V3, n: V3): V3 | null {
    const d = flat(ray.d), k = d ? dot(d, n) : 0; if (!d || k > -0.05) return null;
    const q = add(ray.o, d, dot(add(p, ray.o, -1), n) / k); return dist({ ...q, z: ray.o.z }, ray.o) < 20_000 ? { ...q, z: groundZ() } : null;
  }
  /** Bild merken, wenn das Handy eine neue Richtung sieht und gerade ruhig ist */
  function gather(x: Ray): void {
    const t = performance.now(), dt = t - lastView.t; if (dt < 90) return;
    const calm = (Math.acos(Math.min(1, dot(x.d, lastView.f))) * 180) / Math.PI / dt < 0.045; lastView = { t, f: x.d };
    if (!calm || views.length > 80 || views.some((v) => dot(v.f, x.d) > 0.987)) return;
    const v = tracker?.grab?.(); if (v) views.push(v);
  }
  /** so weit ist man herum (0…1): Richtungen, in denen das Handy etwa gerade gehalten wurde */
  const turnedBy = () => new Set(views.filter((v) => Math.abs(v.f.z) < 0.5).map((v) => Math.floor(((Math.atan2(v.f.y, v.f.x) / Math.PI + 1) * TURN) / 2) % TURN)).size / TURN;
  const boxAt = (x: Shape, p: V3) => { const E = edgesOf(x), i = E.map((e, i) => ({ i, d: Math.abs(dot(add(p, e.a, -1), e.out)) + (dot(add(p, e.a, -1), add(e.b, e.a, -1)) < 0 || dot(add(p, e.b, -1), add(e.a, e.b, -1)) < 0 ? 1e4 : 0) })).sort((a, b) => a.d - b.d)[0].i, e = E[i]; return { wall: i, x: dot(add(p, e.a, -1), unit(add(e.b, e.a, -1))), z: p.z - e.a.z }; };
  /** Blick auf die Wandebene, auch wenn er knapp am Wandende vorbeigeht */
  function onWallPlane(ray: Ray, p: V3, n: V3): V3 | null { const k = dot(ray.d, n); if (k > -0.05) return null; const t = dot(sub(p, ray.o), n) / k; return t > 0 && t < 20_000 ? add(ray.o, ray.d, t) : null; }
  /** Wand, auf die man zielt. Trifft der Blick knapp davor den Boden (untere Ecke einer Tür), zählt der Fuß der Wand */
  function onWallHere(ray: Ray): { p: V3; n: V3 } | null {
    const x = walk!.hit(ray); if (x?.surf.kind === "wand") return { p: add(x.p, x.surf.n, -OFF), n: x.surf.n }; const d = flat(ray.d); if (x?.surf.kind !== "boden" || !d) return null;
    const w = walk!.hit({ o: ray.o, d }), k = w?.surf.kind === "wand" ? dot(sub(x.p, w.p), w.surf.n) : Infinity; return w && Math.abs(k) < 250 ? { p: { ...add(x.p, w.surf.n, -k - OFF), z: site!.floor }, n: w.surf.n } : null;
  }
  /** Rechteck vom Fenster, solange man die zweite Ecke sucht */
  function gapLines(): [V3, V3][] { if (phase.k !== "gap" || !phase.first || !target) return []; const a = phase.first.p, c = target, b = { ...c, z: a.z }, d = { ...a, z: c.z }; return [[a, b], [b, c], [c, d], [d, a]]; }
  function boxLines(): [V3, V3][] {
    const x = shape(); if (phase.k !== "box" || !phase.first || !x || !target) return [];
    const a = phase.first, b = boxAt(x, target), e = edgesOf(x)[a.wall], u = unit(add(e.b, e.a, -1)); if (b.wall !== a.wall) return [];
    const c = (q: number, z: number) => add(add(e.a, u, q), UP, z), A = c(a.x, a.z), B = c(b.x, a.z), C = c(b.x, b.z), D = c(a.x, b.z); return [[A, B], [B, C], [C, D], [D, A]];
  }

  /** welchen Schritt die kleine Figur gerade vormacht */
  function guideFor(): Guide {
    if (phase.k === "stand") return "eckenah";
    if (phase.k === "align") return "ziehen";
    if (phase.k === "gap") return "kasten";
    if (walk) return "frei";
    if (phase.k === "sweep") return "schwenk";
    if (phase.k === "span") return "wandecken";
    if (phase.k === "box") return "kasten";
    if (phase.k === "room" && !phase.top && !shape()!.wall && !shape()!.pts.length) return phase.up ? "deckenah" : "eckenah";
    if (phase.k === "room" && phase.up) return phase.top ? "deckerunter" : "deckecken";
    if (phase.k === "room" && shape()!.wall && !phase.top) return "wandecken";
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
    if (floorMap && walk) {
      const st = phase.k === "stand" ? phase : null; if (map.hidden) map.hidden = false; map.classList.toggle("au-map-stand", !!st); if (map.firstChild !== floorMap.el) map.replaceChildren(floorMap.el);
      const f = !st && sight ? flat(dirToWorld(frame, sight.d)) : null, far = st ? Math.max(...st.want.map((c) => c.far)) : 3800;
      floorMap.view(walk.at, far * 2.5);
      floorMap.set({ at: phase.k === "align" || tracker?.walks ? me() : walk.at, look: f && (Math.atan2(f.y, f.x) * 180) / Math.PI, runs: s.runs.map(points), holes: s.holes.map((x) => x.p), live: phase.k === "draw" && way ? [endOf(run()!), ...way.legs.map((l) => l.to)] : [], ...(st ? { corners: st.want.map((c) => c.p), now: st.got.length } : grab?.pull ? { corners: [grab.pull.p], now: 0 } : {}) });
      return;
    }
    const r = run(), off = !r || !r.legs.length && !s.holes.length; if (map.hidden !== off) map.hidden = off; if (!r || off || phase.k !== "draw") return;
    const H = phase.heading, from = endOf(r), to = target && dist(from, target) >= MIN_LEG ? target : null;
    if (H.surf.kind === "wand") mapUp = mul(H.surf.n, -1);
    map.replaceChildren(wayMap(s, mapUp, { from, to, surf: H.surf, dir: to ? unit(add(to, from, -1)) : H.lock }));
  }
  /** so schnell darf man sich drehen, ohne dass das Bild verwischt; darüber ist es zu schnell (Grad je Sekunde) */
  const CALM = 35, FAST = 60;
  let fast = 0, movedAt = 0, paceAt = 0, paceNow = "";
  function paintPace(): void {
    const t = performance.now(), v = tracker?.speed?.(); if (v === undefined || t - paceAt < 90) return; paceAt = t;
    fast += (v - fast) * (v > fast ? 0.45 : 0.35); if (fast > 6) movedAt = t;
    // Nach jedem Halt noch kurz stehen lassen, sonst flackert es
    const on = sheet.hidden && !blindWalk() && t - movedAt < 1000, was = paceNow, k = !on ? "" : fast > (was === "fast" ? FAST - 10 : FAST) ? "fast" : fast > (was && was !== "good" ? CALM - 7 : CALM) ? "more" : "good";
    paceDot.style.left = `${Math.min(100, (fast / 90) * 100).toFixed(0)}%`; if (k === was) return; paceNow = k; pace.hidden = !k; if (k) { pace.dataset.pace = k; paceText.textContent = k === "good" ? "Tempo passt" : k === "more" ? "Etwas langsamer drehen" : "Zu schnell! Langsamer drehen"; }
  }
  /** Wer den Standort wechselt, geht umher */
  const blindWalk = () => left || phase.k === "cal";
  function aimText(): void {
    paintPace();
    const lost = lostAt > 0 && performance.now() - lostAt > 400;
    const x = shape(), len = phase.k === "draw" && target ? (walk ? way!.len : dist(endOf(run()!), target)) : x && target && phase.k === "room" ? (phase.top ? (phase.up ? null : target.z - x.pts[0].z) : x.pts.length ? dist({ ...x.pts.at(-1)!, z: target.z }, target) : null) : null;
    // Die Zahl nur ab und zu erneuern: ruhiger zu lesen, und das Handy muss den Text nicht in jedem Bild neu setzen
    const now = performance.now(), which = len === null ? "" : phase.k === "draw" ? `${phase.run} ${run()!.legs.length}` : `${x!.pts.length} ${(phase as { top?: boolean }).top}`;
    if (which !== liveFor || now - liveAt > LIVE_MS) { const t = len === null || len < MIN_LEG ? "" : `≈ ${fmt(len)}`; if (live.textContent !== t) live.textContent = t; if (live.hidden === !!t) live.hidden = !t; liveAt = now; liveFor = which; paintMap(); }
    cross.classList.toggle("ok", !!target); cross.classList.toggle("snap", !!target && snapped && phase.k !== "stand");
    let text = "", big = "";
    if (lost) { text = "Der Neigungssensor meldet nichts. Bewege das Handy. Bleibt es dabei, erlaube im Browser „Bewegung und Ausrichtung“ und starte neu."; big = "Warte auf den Sensor …"; }
    else if (phase.k === "start") {
      if (walk) { text = phase.device ? "Ziele auf die Stelle, an der das Außengerät steht oder hängt." : "Ziele auf die Stelle, an der die Leitung anfängt."; big = "Start"; }
      else if (needEdge()) { text = EDGE; big = "Wand"; }
      else { text = phase.device && known() ? "Ziele auf die Stelle an der Wand, an der das Außengerät sitzt." : phase.wall ? "Jetzt auf die Stelle an der Wand zielen, an der die Leitung anfängt." : "Ziele auf den Boden, wo das Außengerät steht."; big = "Start"; }
    } else if (phase.k === "find") {
      const two = onWall(), hole = phase.room === "neu";
      if (two && !base) { text = `Schritt 1 von 2: ${EDGE}`; big = "Wand"; } else { text = phase.text ?? `${two ? "Schritt 2 von 2: " : ""}${hole ? "Zieh das Handy jetzt zum Loch, aus dem die Leitung kommt." : `${phase.what}: Ziele genau auf diese Stelle.`}`; big = hole ? "Hier ist das Loch" : "Hier ist es"; }
    } else if (phase.k === "room") {
      const n = x!.pts.length;
      if (phase.up && phase.top) { text = target ? "Jetzt an einer Wand runter: Ziele auf die Stelle, an der eine Wand auf den Boden trifft. Egal welche, Hauptsache du siehst den Boden." : "Zieh das Handy an einer freien Wand nach unten, bis zum Boden."; big = "Boden ist hier"; }
      else if (phase.up && x!.wall) { text = !target ? "Zieh das Handy nach oben, bis zur Oberkante der Wand." : `Ziele oben in die ${n ? "rechte" : "linke"} Ecke der Wand.`; big = `${n ? "Rechte" : "Linke"} Ecke setzen`; }
      else if (phase.up && !snapped) { text = !target ? "Zieh das Handy nach oben, bis zur Decke." : n === 0 ? "Bleib stehen. Ziele auf den Punkt ganz oben in der Raumecke, wo zwei Wände und die Decke zusammentreffen." : n < 3 ? "Dreh dich weiter und ziele oben in die nächste Ecke." : "Nächste Ecke oben. War das die letzte, tippe auf „Raum schließen“."; big = `Ecke ${n + 1} setzen`; }
      else if (x!.wall) { text = !target ? (phase.top ? "Ziele auf eine Ecke der Wand und zieh das Handy nach oben." : "Ziele auf den Boden.") : phase.top ? "Jetzt die Höhe: Ziele auf die Oberkante der Wand, genau über einer der beiden Ecken." : `Stell dich so, dass du die ganze Wand siehst. Ziele unten in die ${n ? "rechte" : "linke"} Ecke.`; big = phase.top ? "Oberkante setzen" : `${n ? "Rechte" : "Linke"} Ecke setzen`; }
      else if (phase.top) { text = target ? "Jetzt die Höhe: Ziele auf eine Ecke oben an der Decke, genau über einer Ecke unten." : "Ziele auf eine Ecke vom Raum und zieh das Handy nach oben."; big = "Ecke oben setzen"; }
      else if (snapped) { text = "Das ist wieder die erste Ecke. Tippe, dann ist der Raum geschlossen."; big = "Raum schließen"; }
      else { text = !target ? (n ? "Ziele auf den Boden." : "Halte das Handy nach unten zum Boden, dorthin, wo zwei Wände zusammenstoßen.") : n === 0 ? "Bleib stehen. Ziele auf den Punkt ganz unten in der Raumecke, wo zwei Wände und der Boden zusammentreffen." : n < 3 ? "Dreh dich weiter zur nächsten Raumecke und ziele wieder unten auf den Punkt." : "Nächste Ecke unten. War das die letzte, tippe auf „Raum schließen“."; big = `Ecke ${n + 1} setzen`; }
      if (target && !phase.top && sight && dist(toWorld(frame, sight.o), target) > FAR) text = "Diese Ecke ist weit weg und wird ungenau. Miss die Wand nach und tippe die Länge am Ende ein.";
    } else if (phase.k === "sweep") {
      const k = turnedBy(); text = "Halte das Handy gerade nach vorn und dreh dich einmal langsam rundum. Ich suche dabei Türen und Fenster."; big = `Umdrehen: ${Math.round(k * 100)} %`;
      if (k >= 0.95) { const f = phase.done; phase = { k: "idle" }; f(); return; }
    } else if (phase.k === "span") {
      const l = phase.got.length ? "rechte" : "linke"; text = target ? `Ziele auf die ${l} Raumecke dieser Wand. Oben oder unten ist egal, ein Schrank davor stört nicht.` : "Ziele auf die Wand mit dem Loch."; big = `${phase.got.length ? "Rechte" : "Linke"} Ecke setzen`;
    } else if (phase.k === "box") {
      text = !target ? "Ziele auf eine Wand vom Raum." : phase.first ? "Jetzt auf die Ecke schräg gegenüber oben." : "Ziele auf eine untere Ecke der Tür oder vom Fenster."; big = phase.first ? "Ecke oben setzen" : "Ecke unten setzen";
    } else if (phase.k === "gap") {
      text = !target ? "Ziele auf die Wand mit dem Fenster oder der Tür." : phase.first ? "Jetzt auf die Ecke schräg gegenüber, wieder auf die Mauerkante." : "Ziele auf eine untere Ecke der Öffnung: auf die Mauerkante, nicht auf den Rahmen dahinter."; big = phase.first ? "Zweite Ecke setzen" : "Erste Ecke setzen";
    } else if (phase.k === "stand") {
      const n = phase.got.length, c = phase.want[n];
      text = target ? `${n === 2 ? "Gut. Noch eine Ecke, dann sitzt es. " : phase.want.length > 1 ? `Ecke ${n + 1}: ` : ""}Ziele auf den Punkt ganz unten ${c.door ? "an der Türkante, wo sie auf den Boden trifft" : "in der Raumecke, wo zwei Wände und der Boden zusammentreffen"}. Steht etwas davor, ziele weiter oben auf die Ecke.` : "Halte das Handy gerade nach vorn."; big = `Ecke ${n + 1} ist hier`;
    } else if (phase.k === "align") {
      const n = pins.filter((x) => !x.soft).length; big = "Passt so";
      text = grab?.on ? "Genau in die echte Ecke legen und loslassen. Die Maße vom Raum bleiben." : !n ? `${turned ? "Liegen die gelben Linien auf den echten Kanten? Dann „Passt so“. Sonst zieh" : "Bleib stehen. Zieh"} einen gelben Punkt mit dem Finger in die echte Ecke ${phase.up ? "an der Decke" : "am Boden"}.` : n === 1 ? "Gut. Dreh dich und zieh noch eine zweite Ecke, dann stimmt auch dein Standort." : n === 2 && !walk!.closed ? "Fast fertig. Zieh noch einen Punkt an seine Stelle, oben oder unten, dann wird es genau. Sitzt er schon, tippe ihn an." : tracker?.walks ? "Dein Standort sitzt. Geh ruhig herum und schau, ob die gelben Linien auf den Kanten bleiben." : "Dein Standort sitzt. Liegt eine Ecke noch daneben, zieh sie auch hinein.";
    } else if (phase.k === "cal") {
      text = "Handy über den Anfang vom Zollstock halten und genau auf sein Ende zielen."; big = "Hier ist das Ende";
    } else if (phase.k === "draw" && walk) {
      const l = way?.legs ?? [], turns = l.some((x, i) => i > 0 && x.surf.kind === "wand" && l[i - 1].surf.kind === "wand" && dot(x.surf.n, l[i - 1].surf.n) < 0.9);
      text = wrong === "raum" ? "Das ist ein anderer Raum. Setz den Punkt an der Wand dorthin und tippe auf „Durch die Wand“." : !target ? "Zeig auf eine Wand, die im Plan ist." : way!.over ? `Vorsicht, hier ist ein${way!.over === "Tür" ? "e Tür" : " Fenster"}. Oberkante ${fmt(way!.above! - walk.site.floor)}: Führ die Leitung darüber.`
        : turns ? "Die Leitung geht an der Wand entlang um die Ecke. Passt es, setz den Punkt." : "Zeig dorthin, wo die Leitung hin soll. Sie legt sich an die Wand.";
      big = "Punkt setzen";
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
    if (phase.k === "sweep") target = null;
    // Die Ecke ist gefunden: Das Hilfsbild muss nichts mehr verdecken
    if (cor && bigBy === "auto") { bigBy = "done"; show.classList.remove("big"); }
    if (lastBig !== big) { main.textContent = big; lastBig = big; }
    const off = !target || (len !== null && len < MIN_LEG); if (main.disabled !== off) main.disabled = off;
    const g = guideFor(); if (g !== guideNow) {
      // Bei der ersten Ecke groß, danach wieder klein, außer man hat selbst getippt
      const first = g === "eckenah" || g === "deckenah"; if (first && !bigBy && phase.k !== "stand") { bigBy = "auto"; show.classList.add("big"); } else if (!first && bigBy === "auto") { bigBy = "done"; show.classList.remove("big"); }
      guideNow = g; show.replaceChildren(guide(g));
    }
    paintGhost();
    const tag = phase.k === "start" && !needEdge() ? ((walk && markAt(target)?.label) || (phase.device ? "Außengerät" : onLevel || "Anfang")) : phase.k === "draw" && walk ? onLevel : phase.k === "find" && (!onWall() || base) ? phase.what : cor && !snapped_() ? "Ecke erkannt ✓" : edge !== null && (phase.k === "stand" || phase.k === "span" || (phase.k === "room" && !snapped)) ? "Rastet ein ✓" : "";
    if (crossTag.textContent !== tag) crossTag.textContent = tag;
    const noTag = !tag || !sheet.hidden; if (crossTag.hidden !== noTag) crossTag.hidden = noTag;
  }
  const snapped_ = () => phase.k === "room" && snapped;
  let ghostNow = "";
  function paintGhost(): void {
    const x = shape(), low = !sight || sight.d.z < 0.12, k = !sheet.hidden ? "" : phase.k === "stand" ? (target ? (low ? "boden" : "kante") : "") : phase.k === "span" ? "kante" : phase.k === "room" && !phase.top && !snapped ? `${phase.up ? "decke" : "boden"}${x!.wall ? (x!.pts.length ? " rechts" : " links") : ""}` : "";
    if (k !== ghostNow) {
      ghostNow = k; ghost.hidden = !k; const up = k.startsWith("decke"), y = (v: number) => (up ? 240 - v : v), left = !k.endsWith("rechts"), right = !k.endsWith("links"), line = k === "kante" ? "M120 10V96M120 144V230" : `M120 ${y(10)}V${y(96)}${left && !k.endsWith("links") || k.endsWith("rechts") ? `M100 ${y(131)}L18 ${y(178)}` : ""}${right && !k.endsWith("rechts") || k.endsWith("links") ? `M140 ${y(131)}L222 ${y(178)}` : ""}`;
      const word = (px: number, py: number, t: string) => `<text x="${px}" y="${y(py) + 5}">${t}</text>`, one = / /.test(k);
      ghost.innerHTML = k ? `<svg viewBox="0 0 240 240"><path class="o" d="${line}"/><path d="${line}"/>${one ? word(k.endsWith("links") ? 196 : 44, 30, "Wand") : word(44, 30, "Wand") + word(196, 30, "Wand")}${k === "kante" ? "" : word(120, 214, up ? (one ? "Oberkante" : "Decke") : "Boden")}</svg>` : "";
    }
    if (ghost.classList.contains("seen") !== !!cor) ghost.classList.toggle("seen", !!cor);
    const on = edge !== null && !!k; edgeLine.dataset.at = k.startsWith("boden") ? "up" : k.startsWith("decke") ? "down" : ""; if (ghost.classList.contains("ok") !== on) ghost.classList.toggle("ok", on);
    paintThere();
  }
  /** Ist schon eine Ecke gezeigt (oder die Richtung noch bekannt), weiß die Seite ungefähr, wo die nächste ist */
  function paintThere(): void {
    const c = phase.k === "stand" ? phase.want[phase.got.length] : null, dir = sight && flat(sight.d), from = walk?.at;
    let yaw: number | null = null; if (phase.k === "stand" && from && c && dir) { const g = phase.got[0], c0 = phase.want[0]; yaw = turned && !distrust ? frame.yaw : g ? yawOf(add(c0.p, v3(from.x, from.y, c0.p.z), -1)) - g.az : null; }
    if (yaw === null || !sheet.hidden || !c || !from || !dir) { if (!there.hidden) there.hidden = true; return; }
    const cam = tracker?.camera() as { fov?: number; aspect?: number } | undefined, half = Math.tan(((cam?.fov ?? 60) * Math.PI) / 360) * (cam?.aspect ?? 1), n = (phase as { got: Shown[] }).got.length + 1;
    const off = ((yawOf(add(c.p, v3(from.x, from.y, c.p.z), -1)) - yaw - yawOf(dir)) % 360 + 540) % 360 - 180, x = Math.abs(off) < 80 ? (-Math.tan((off * Math.PI) / 180) / half) * (viewW / 2) : Infinity, inside = Math.abs(x) < viewW / 2 - 24;
    const text = inside ? `Ecke ${n} ist ungefähr hier` : off > 0 ? "← Weiter nach links drehen" : "Weiter nach rechts drehen →"; there.hidden = false; there.classList.toggle("in", inside); if (there.textContent !== text) there.textContent = text; there.style.setProperty("--x", inside ? `${x.toFixed(0)}px` : "0px");
  }
  function update(): void {
    const r = run(), rm = phase.k === "draw" ? r!.room : phase.k === "start" ? phase.room : phase.k === "span" ? phase.room : shape() ? shape()!.room : s.runs[s.runs.length - 1]?.room ?? s.rooms[0].id;
    const al = phase.k === "align", st0 = phase.k === "stand" || al;
    place.textContent = st0 || (walk && !s.runs.length) ? "Vor Ort" : room(s, rm).name; total.textContent = st0 ? "Standort finden" : phase.k === "span" || shape()?.wall ? "Wand zeigen" : phase.k === "sweep" || phase.k === "box" || phase.k === "gap" ? "Türen und Fenster" : phase.k === "room" || !s.runs.length && shapes(s).some((x) => !x.wall) ? "Raum aufnehmen" : `Gesamt ${s.rough ? "≈ " : ""}${fmt(totalLength(s))}`;
    undoB.disabled = phase.k === "align" ? !pinsWas.length : !undoStack.length && !base && !(phase.k === "find" && phase.back); redoB.disabled = phase.k === "align" || !redoStack.length;
    const st = phase.k === "stand"; if (phase.k === "idle") { edge = null; edgeLine.hidden = true; }
    const extra = phase.k === "sweep" || phase.k === "span" || phase.k === "box" || phase.k === "gap"; more.hidden = done.hidden = phase.k === "cal" || phase.k === "room" || extra || st || al; side.hidden = more.hidden && !st0; ui.classList.toggle("au-one", more.hidden);
    for (const b of side.children) (b as HTMLElement).hidden = b.id === "au-pins" ? !walk || al : b.id === "au-swap" ? !st : b.id === "au-move" ? false : b.id === "au-walls" ? !walk || st0 : st0 || (!!plan && b.id === "au-jump");
    const only = phase.k === "room" && (!!shape()!.wall || (phase.up && phase.top)), noFloor = phase.k === "room" && phase.up && phase.top, word = extra || only ? (phase.k === "box" || phase.k === "gap" ? "Abbrechen" : noFloor ? "Boden nicht zu sehen" : only ? "Höhe weglassen" : "Überspringen") : "Raum schließen";
    if (shut_.textContent !== word) shut_.replaceChildren(h("span", { text: word }));
    shut_.classList.toggle("au-plain", extra || only); shut_.hidden = !(extra || (phase.k === "room" && (only ? phase.top : !phase.top && shape()!.pts.length > 2)));
    peekB.hidden = !host.peek || !!tracker?.walks || phase.k === "cal" || phase.k === "find" || extra || st0 || !(s.runs.some((r) => r.legs.length) || (s.shapes ?? []).some((x) => x.pts.length > 1));
    const d = phase.k === "draw";
    for (const b of side.querySelectorAll("button")) b.disabled = !d && !st0 && b.id !== "au-walls" && b.id !== "au-pins" && !(plan && b.id === "au-move" && turned) && !(b.id === "au-measure" && s.runs.some((x) => x.legs.length));
    more.disabled = !begunAny(s); done.disabled = !s.runs.some((x) => x.legs.length) && !shapes(s).length;
    { const r = phase.k === "room" && !phase.top && !shape()!.pts.length ? phase : phase.k === "align" && planEnds.some((p) => p.z > walk!.site.floor + 1) ? phase : null; upDown.hidden = !r; if (r) for (const b of upDown.children) b.setAttribute("aria-checked", String((b.id === "au-up") === r.up)); }
    if (!ask90.hidden && (!sheet.hidden || phase.k !== "room" || shape()!.pts.length !== Number(ask90.dataset.n) + 1)) ask90.hidden = true;
    ui.classList.toggle("au-sheeted", !sheet.hidden); paintMap(); size();
  }

  /* ---------- Punkt setzen ---------- */
  /** Punkt an der gezielten Stelle setzen; true = es gibt jetzt ein Ende, an dem etwas anschließen kann */
  function put(): boolean {
    const r = run(); if (!r || phase.k !== "draw") return false;
    if (walk) {
      if (way && way.len >= MIN_LEG) { step(); way.legs.forEach((l) => addLeg(r, l.to, l.surf)); phase = { ...phase, heading: free(endSurf(r), lastDir(s, r)) }; return true; }
      return r.legs.length > 0;
    }
    if (target && dist(endOf(r), target) >= MIN_LEG) { step(); addLeg(r, target, phase.heading.surf); phase = { ...phase, heading: free(phase.heading.surf, lastDir(s, r)) }; return true; }
    return r.legs.length > 0;
  }
  function tap(): void {
    if (phase.k === "align") { aligned(); return; }
    if (!target) { say("Ziele zuerst auf den Boden oder auf die Wand."); return; }
    if (needEdge()) { base = { p: target, n: facing() }; update(); return; }
    if (phase.k === "stand") { aimed(); return; }
    if (phase.k === "start" && walk) {
      const f = found!, m = markAt(f.p), kind = Math.abs(f.n!.z) < 0.5 ? "wand" : f.n!.z > 0 ? "boden" : "decke"; step();
      const r = startRun(s, roomHere(), f.p, { kind, n: f.n! }, m ? undefined : phase.device ?? undefined); if (m) r.at = m.id;
      begun(r.id);
    } else if (phase.k === "start") {
      const f = found!; step();
      begun(startRun(s, phase.room, f.p, { kind: phase.wall ? "wand" : "boden", n: f.n! }, phase.device ?? undefined).id);
    } else if (phase.k === "find") phase.done(found!);
    else if (phase.k === "room") corner(target);
    else if (phase.k === "span") spanned(target);
    else if (phase.k === "gap") gapped(target);
    else if (phase.k === "box") boxed(target);
    else if (phase.k === "cal") calSheet(target);
    else if (phase.k === "draw" && !walk && phase.heading.surf.kind === "boden") toWall();
    else if (phase.k === "draw" && put()) { redraw(); tellGrip(); }
  }
  /* ---------- Standort im Grundriss ---------- */
  const paintSite = () => { const w = walk!, ends = w.seen().flatMap((e) => (e.top === null ? [e.a, e.b] : [e.a, e.b, { ...e.a, z: e.top }, { ...e.b, z: e.top }])); planEnds = ends.filter((p, i) => ends.findIndex((q) => dist(p, q) < 20) === i); const near = (p: P2) => Math.hypot(p.x - w.at.x, p.y - w.at.y) < 9000; scene?.site(w.seen(), w.site.lines.filter((l) => l.pts.some((p) => near(p) && w.clear(w.at, p, 200))), [...w.doors().map((p) => ({ p, text: "Tür", cls: "au-door" })), ...w.site.marks.filter((m) => near(m.p) && w.clear(w.at, m.p, 500)).map((m) => ({ p: { ...m.p, z: m.z ?? w.site.floor + 1200 }, text: `${m.label} (Plan)`, cls: "au-dev" }))], w.levels); syncWalls(); };
  /** Ecken zeigen lassen. Ist die Richtung noch von vorhin bekannt, reicht eine */
  /** Blickrichtung von vorhin nicht mehr glauben */
  let distrust = false;
  function aimStand(then: () => void, two = false): void {
    const w = walk!, used = new Set<Corner>(), sets = w.pairs().filter((p) => { const fresh = p.some((c) => !used.has(c)); if (fresh) p.forEach((c) => used.add(c)); return fresh; }), one = w.corners();
    if (!one.length) { standPick(then, w.at, "Von hier ist im Plan keine Ecke zu sehen. Wähl einen Platz, von dem du eine Raumecke oder Tür siehst."); return; }
    const pair: Corner[] = sets.length ? sets[pairNo % sets.length] : [one[pairNo % one.length]];
    phase = { k: "stand", want: turned && !two ? pair.slice(0, 1) : pair, got: [], then }; base = null; scene?.site([], [], []); hideSheet(); redraw();
  }
  /** Raumkante neben dem Fadenkreuz (Grad daneben), ein paar Mal in der Sekunde neu gesucht und als grüner Strich gezeigt */
  let edge: number | null = null, edgeAt = 0, edgeFor: Ray | null = null;
  let cor: Seen | null = null, corWas: Seen | null = null, corFrom: V3 | null = null;
  /** Feiner als etwa 0,3 Grad löst das Bild nicht auf: Wer schon so genau zielt, dessen Fadenkreuz zählt */
  const atCorner = (x: Ray): Ray => cor && dot(cor.dir, x.d) < Math.cos(0.3 * Math.PI / 180) ? { o: x.o, d: cor.dir } : x;
  function seeEdge(): void {
    const known_ = tracker?.holds?.fov; if (known_ && Math.abs(known_ - Number(localStorage.getItem(K_FOV))) > 0.3) localStorage.setItem(K_FOV, known_.toFixed(1));
    const lens = Number(localStorage.getItem(K_FOV)), fov = lens > 50 && lens < 85 ? lens : undefined, now = performance.now();
    if (cor && sight && Math.acos(Math.min(1, dot(cor.dir, sight.d))) * 180 / Math.PI > CORNER_NEAR + 2) cor = null;
    // Von einer anderen Stelle aus liegt die Ecke in einer anderen Richtung
    if (cor && sight && corFrom && dist(sight.o, corFrom) > 60) cor = corWas = null;
    // Weitergedreht: Die Kante vom vorigen Bild gilt hier nicht mehr
    if (edge !== null && sight && edgeFor && (dot(edgeFor.d, sight.d) < 0.9998 || dist(edgeFor.o, sight.o) > 60)) { edge = null; edgeLine.hidden = true; }
    if (now - edgeAt < 180) return;
    edgeAt = now; const v = sheet.hidden ? tracker?.grab?.() : null, up = (phase.k === "room" && (phase.up || phase.top)) || (phase.k === "stand" && sight!.d.z > 0.12);
    // Eine einzelne Wand hat freie Enden und keine Raumecke
    const at = phase, lone = at.k === "room" && !!s.shapes?.find((q) => q.id === at.id)?.wall;
    // Zweimal nacheinander an derselben Stelle, dann ist es keine Täuschung
    const c = v && phase.k !== "span" && !lone ? cornerNear(v, up, fov) : null, near = (a: Seen | null) => !!a && !!c && dot(a.dir, c.dir) > 0.9994; cor = c && (near(corWas) || near(cor)) ? c : c && cor ? cor : null; corWas = c; if (cor === c) corFrom = sight!.o;
    edge = v && !cor ? edgeNear(v, fov) : null; edgeFor = sight;
    const cam = tracker?.camera() as { fov?: number; aspect?: number } | undefined, half = Math.tan(((cam?.fov ?? 60) * Math.PI) / 360) * (cam?.aspect ?? 1), x = edge === null ? 0 : (-Math.tan((edge * Math.PI) / 180) / half) * (viewW / 2);
    edgeLine.hidden = edge === null; if (edge !== null) edgeLine.style.transform = `translateX(${x.toFixed(1)}px)`;
  }
  /** die drei Linien der erkannten Ecke auf dem Kamerabild */
  function paintCorner(): void {
    const c = sheet.hidden && sight && cor; if (found3.style.display !== (c ? "" : "none")) found3.style.display = c ? "" : "none"; if (!c) return;
    const P = [c.dir, ...c.ends].map((d) => screenOf(tracker!.camera(), d, viewW, viewH)), d = P.slice(1).map((q) => `M${P[0].x.toFixed(1)} ${P[0].y.toFixed(1)}L${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join("");
    for (const e of found3.querySelectorAll("path")) e.setAttribute("d", d); const o = found3.querySelector("circle")!; o.setAttribute("cx", P[0].x.toFixed(1)); o.setAttribute("cy", P[0].y.toFixed(1));
  }
  /** „Stehen die Wände im rechten Winkel?“ zur Ecke `i` */
  function askRight(x: Shape, i: number, seen: number | null): void {
    askText.textContent = `Ecke ${i + 1}: Stehen die beiden Wände im 90-Grad-Winkel?${seen !== null && Math.abs(seen - 90) > 12 ? ` Ich sehe etwa ${Math.round(seen / 5) * 5} Grad.` : ""}`;
    const put = (v: boolean) => () => { const now = s.shapes?.find((y) => y.id === x.id); if (now && now.pts.length > i) { const a = Array.from({ length: now.pts.length }, (_, k) => now.right?.[k] ?? null); a[i] = v; now.right = a; } ask90.hidden = true; redraw(); };
    ask90.replaceChildren(askText, btn("Ja, 90 Grad", put(true), "primary", "au-right-yes"), btn("Nein, schräg", put(false), "", "au-right-no")); ask90.dataset.n = String(i); ask90.hidden = false;
  }
  /** wie oft es hier schon nicht gepasst hat */
  let misses = 0;
  function aimed(): void {
    if (phase.k !== "stand" || !walk || !sight) return;
    const turnedZ = edge === null ? 0 : edge, aimedAt = atCorner(sight), dir = flat(aimedAt.d); if (!dir) return;
    const floor = onPlane(aimedAt, v3(0, 0, 0), UP, 15_000), p = floor && turn(floor, turnedZ), one: Shown = { az: yawOf(dir) + turnedZ, far: p ? Math.hypot(p.x, p.y) : null, p };
    const { want, then } = phase, got = [...phase.got, one], w = walk;
    if (got.length < want.length) { phase = { ...phase, got }; redraw(); return; }
    const yaw = turned && !distrust ? frame.yaw : null, reach = tracker?.reach ?? 0, P = want.map((c) => c.p), z = w.site.floor;
    const off = (f: Frame) => Math.hypot(f.t.x - w.at.x, f.t.y - w.at.y), take = (f: Frame, text = tracker?.walks ? "Standort sitzt. Du darfst jetzt herumgehen." : "Standort sitzt. Bleib hier stehen. Gehst du woanders hin, tippe auf „Standort“.") => {
      frame = f; scene?.setFrame(f); turned = true; distrust = false; pairNo = 0; misses = 0; edgeLine.hidden = true;
      pins = []; standHere(f.t); phase = { k: "idle" }; then(); say(text);
    };
    const miss = () => {
      phase = { ...(phase as Extract<Phase, { k: "stand" }>), want: want.slice(0, 2), got: [] }; redraw(); if (++misses < 2) { say("Das passt nicht zum Plan. Versuch es noch einmal oder tippe auf „Andere Ecken“."); return; }
      const best = sortLooks(got.map((g) => ({ az: g.az, far: null })), P, w.at, z, yaw).spot.frame, again = () => { hideSheet(); redraw(); };
      showSheet("Die Ecken passen noch nicht", h("p", { class: "au-p", text: "Meist stimmt der Standort auf der Karte nicht, oder es war eine andere Ecke. Die gelbe Ecke auf der Karte ist gemeint." }),
        row(btn("Standort neu antippen", () => standPick(then, w.at), "primary", "au-miss-spot"), btn("Andere Ecken", () => { pairNo++; distrust = true; aimStand(then, true); }, "", "au-miss-swap")),
        row(btn("Noch einmal", again, "", "au-miss-again"), ...(w.solid(best.t) ? [] : [btn("Trotzdem weiter", () => { hideSheet(); take(best, "Stimmen die gelben Linien nicht mit den Wänden überein, tippe auf „Standort“."); }, "", "au-miss-go")])));
    };
    const more = () => { const c = w.another(want); if (!c) return false; phase = { k: "stand", want: [...want, c], got, then }; redraw(); return true; };
    if (want.length === 1) {
      const f = one.p && (yaw === null ? alignOne(one.p, P[0], { at: w.at }) : alignOne(one.p, P[0], { yaw }));
      if (f && off(f) <= 2000 && !w.solid(f.t)) { take(f); return; }
      if (more()) return;
      take({ yaw: yawOf(add(P[0], v3(w.at.x, w.at.y, z), -1)) - one.az, t: v3(w.at.x, w.at.y, z) }); return;
    }
    const L = sortLooks(got, P, w.at, z, yaw).looks as Shown[];
    if (want.length === 2 && L[0].p && L[1].p) {
      // Zwei Ecken aus dem Plan sind ein echtes Maß: Daraus folgt die Handyhöhe. Ist sie schon genau bekannt, nur bei deutlichem Unterschied
      const wall = dist(P[0], P[1]), pts = [L[0].p, L[1].p]; let a = alignTwo(pts[0], pts[1], P[0], P[1]), fit: ReturnType<typeof fitShot> = null;
      if (a.stretch > 0.65 && a.stretch < 1.5 && Math.abs(a.stretch - 1) > (calibrated() ? 0.06 : 0.01)) { fit = fitShot({ eye: sight.o.z, reach, pts, tops: [], open: true }, { walls: [{ i: 0, mm: wall }], height: null }); if (fit && fit.eye > 700 && fit.eye < 2300) a = alignTwo(fit.pts[0], fit.pts[1], P[0], P[1]); else fit = null; }
      if (a.stretch > 0.72 && a.stretch < 1.38 && off(a.frame) <= 2000 && !w.solid(a.frame.t)) { if (fit) setEye(fit.eye, tiltOn + fit.tilt); take(a.frame); return; }
    }
    // Wer auf den Boden gezielt hat, gibt auch die Entfernung her. Passt sie nicht zu den Richtungen, war es doch nicht der Boden
    const only = solveSpot(L.map((l) => ({ az: l.az, far: null })), P, w.at, z, yaw), full = L.some((l) => l.far !== null) ? solveSpot(L, P, w.at, z, yaw) : null, floorOk = !!full && full.miss < 1.5 && full.scale! > 0.72 && full.scale! < 1.38 && L.every((l, i) => l.far === null || Math.abs(Math.log(Math.hypot(P[i].x - full.frame.t.x, P[i].y - full.frame.t.y) / l.far / full.scale!)) < 0.1), spot = floorOk ? full! : only;
    const wrap = (d: number) => Math.abs(((d % 360) + 540) % 360 - 180);
    // Weit weg vom angetippten Platz gezeigt: Das war eine andere Ecke
    const seen = wrap(L[1].az - L[0].az), should = wrap(yawOf(add(P[1], v3(w.at.x, w.at.y, z), -1)) - yawOf(add(P[0], v3(w.at.x, w.at.y, z), -1)));
    if (want.length === 2 && Math.abs(seen - should) > 60) { miss(); return; }
    if (want.length === 2 && yaw === null && more()) return;
    if (spot.miss > 4 || off(spot.frame) > 2500 || w.solid(spot.frame.t)) { miss(); return; }
    const k = L.flatMap((l, i) => (l.far === null ? [] : [Math.max(1, Math.hypot(P[i].x - spot.frame.t.x, P[i].y - spot.frame.t.y) - reach) / Math.max(1, l.far - reach)])).sort((a, b) => a - b), mid = k[k.length >> 1];
    if (k.length > 1 && k[k.length - 1] / k[0] < 1.12) {
      if (mid > 0.72 && mid < 1.38) { if (Math.abs(mid - 1) > 0.02) setEye(Math.max(700, Math.min(2300, eyeOn * mid)), tiltOn); }
      else if (k.length > 2) { const big = mid > 1; take(spot.frame); showSheet("Stimmt der Maßstab vom Grundriss?", h("p", { class: "au-p", text: `Im Plan ist der Raum ungefähr ${(big ? mid : 1 / mid).toLocaleString("de-DE", { maximumFractionDigits: 1 })}-mal so ${big ? "groß" : "klein"} wie in echt. Leg den Maßstab im Plan neu fest, sonst werden die Längen falsch.` }), row(btn("Zum Plan", () => close.click(), "primary", "au-scale-plan"), btn("Trotzdem weiter", () => { hideSheet(); setEye(Math.max(700, Math.min(4000, eyeOn * mid)), tiltOn); then(); }, "", "au-scale-go"))); return; }
    }
    take(spot.frame, !floorOk && yaw === null && vague(P, spot.frame.t) > 200 ? "Standort sitzt ungefähr. Liegen die gelben Linien neben den Wänden, stell dich mehr in die Mitte und tippe auf „Standort“." : undefined);
  }
  /** Karte zum Antippen: Wo stehst du? */
  function standPick(then: () => void, at: P2 | null, text = "", back: (() => void) | null = null, floor = site!.floor): void {
    const site = onStorey(plan!.site, floor), storeys = plan!.site.storeys, all = site.walls.flatMap((w) => w.outline), box = h("div", { class: "au-pick-map", id: "au-pick-map" }), m = new FloorMap(site, 360, "au-floor au-floor-big");
    const xs = all.map((p) => p.x), ys = all.map((p) => p.y), lo = { x: xs.reduce((a, b) => Math.min(a, b), Infinity), y: ys.reduce((a, b) => Math.min(a, b), Infinity) }, hi = { x: xs.reduce((a, b) => Math.max(a, b), -Infinity), y: ys.reduce((a, b) => Math.max(a, b), -Infinity) };
    let me = at; const ok = btn("Hier stehe ich", () => { if (!me) return; box.remove(); ui.classList.remove("au-picking"); setAt(me, floor); tracker?.forget?.(); pins = []; pinsWas = []; pairNo = 0; misses = 0; aimStand(then); }, "primary", "au-pick-ok"), info = h("p", { class: "au-p", role: "status", id: "au-pick-info" });
    const paint = () => { ok.disabled = !me; info.textContent = text || (me ? "Der blaue Punkt bist du. Ungefähr reicht, danach zeigst du mir eine Ecke." : "Tippe auf die Stelle, an der du gerade stehst."); m.set({ at: me, runs: s.runs.map(points), holes: s.holes.map((x) => x.p) }); };
    const zoom = (k: number, id: string, t: string, name: string) => { const b = h("button", { type: "button", class: "au-x", id, "aria-label": name }, t); b.addEventListener("click", () => m.view(m.center, m.width * k)); return b; };
    pickable(m, (p) => { if (new Walk(site, p).solid(p)) { text = "Da ist eine Wand. Tippe daneben, wo du wirklich stehst."; paint(); text = ""; return; } text = ""; me = p; paint(); });
    m.view(at ?? { x: (lo.x + hi.x) / 2, y: (lo.y + hi.y) / 2 }, at ? 11_000 : Math.max(hi.x - lo.x, hi.y - lo.y, /* einzelne Wände: davor muss Platz zum Antippen sein */ new Walk(site, { x: (lo.x + hi.x) / 2, y: (lo.y + hi.y) / 2 }).closed ? 0 : 8000) * 1.15);
    hideSheet(); ui.classList.add("au-picking");
    const tabs = h("div", { class: "au-storeys", role: "group", "aria-label": "Stockwerk" }, ...(storeys.length > 1 ? storeys.map((x) => { const b = h("button", { type: "button", "aria-pressed": String(x.floor === floor) }, x.name); b.addEventListener("click", () => { if (x.floor !== floor) standPick(then, me, "", back, x.floor); }); return b; }) : []));
    box.append(h("h3", { text: "Wo stehst du gerade?" }), h("div", { class: "au-pick-top" }, info, tabs), h("div", { class: "au-pick-pic" }, m.el, h("div", { class: "au-zoom" }, zoom(1 / 1.5, "au-zoom-in", "+", "Näher"), zoom(1.5, "au-zoom-out", "−", "Weiter weg"))), row(...(back ? [btn("Abbrechen", () => { box.remove(); ui.classList.remove("au-picking"); back(); }, "", "au-pick-back")] : []), ok));
    ui.querySelector("#au-pick-map")?.remove(); ui.append(box); paint();
  }
  /** Standort sitzt: Womit geht es los? */
  function firstSheet(): void {
    phase = { k: "idle" }; const go = (device: DeviceKind | null) => { startDevice = device; phase = { k: "start", device, room: s.rooms[0].id, wall: true }; hideSheet(); redraw(); };
    showSheet("Womit fängst du an?", h("p", { class: "au-p", text: site!.marks.length ? "Geräte aus deinem Plan siehst du im Bild. Fang einfach dort an." : "Danach zeigst du nur noch, wo die Leitung lang soll." }),
      row(btn("Am Außengerät", () => go("aussengeraet"), "primary", "au-first-device")), row(btn("Leitung an einer Stelle anfangen", () => go(null), "", "au-first-line")), ...gapButtons(), row(btn("Ecken in die echten Ecken ziehen", () => { phase = { k: "idle" }; pullFrom(firstSheet); }, "", "au-first-pins")), row(btn("Standort ändern", () => standPick(firstSheet, walk!.at, "", firstSheet)), btn("Zum Plan", () => close.click())));
  }
  /* Fenster und Türen mit der Kamera in eine Wand aus dem Plan setzen */
  const gapsAdded: string[] = [];
  const gapButtons = () => (plan!.opening ? [row(btn("Fenster oder Tür zeigen", showGap, "", "au-first-gap"), ...(gapsAdded.length && plan!.unopen ? [btn("Letztes wieder entfernen", () => { newSite(plan!.unopen!(gapsAdded.pop()!)); say("Wieder entfernt."); firstSheet(); }, "", "au-gap-undo")] : []))] : []);
  /** Der Plan hat sich geändert: Wände, Karte und Bild neu, der Standort bleibt */
  function newSite(x: Site): void { plan!.site = x; site = onStorey(x, site!.floor); floorMap!.show(site); walk = new Walk(site, walk!.at); paintSite(); redraw(); }
  function showGap(): void { base = null; phase = { k: "gap", first: null }; hideSheet(); redraw(); }
  function gapped(p: V3): void {
    if (phase.k !== "gap") return; const a = phase.first;
    if (!a) { const n = sight && onWallHere(rayToWorld(frame, sight))?.n; if (n) { phase = { k: "gap", first: { p, n } }; update(); } return; }
    if (Math.hypot(p.x - a.p.x, p.y - a.p.y) < 250 || Math.abs(p.z - a.p.z) < 250) { say("Das ist zu klein. Ziele auf die Ecke schräg gegenüber."); return; }
    gapSheet(a.p, p, a.n);
  }
  /** Gemessenes prüfen; wer den Laser zur Hand hat, tippt die genauen Maße ein */
  function gapSheet(a: V3, b: V3, n: V3): void {
    // Von innen gesehen links zuerst
    const R = rightOf(n), [l, r] = dot(sub(b, a), R) >= 0 ? [a, b] : [b, a], floor = site!.floor, low = Math.min(a.z, b.z) - floor, cm = (v: number) => Math.round(v / 10) * 10, m = (v: number) => fmt(v).replace(" m", "");
    let door = low < 250; const w0 = cm(dot(sub(r, l), R)), z1 = cm(Math.max(a.z, b.z) - floor), W = num("au-gap-w", m(w0), "m", "Breite"), H = num("au-gap-h", m(door ? z1 : z1 - cm(low)), "m", "Höhe"), Z = num("au-gap-z", m(door ? 0 : cm(low)), "m", "Unterkante über dem Boden"), note = h("p", { class: "au-p", id: "au-gap-note", role: "status" });
    const kinds = h("div", { class: "wf-parts wf-two", role: "group", "aria-label": "Was ist es?" }, ...([[false, "Fenster"], [true, "Tür"]] as const).map(([v, text]) => { const k = h("button", { type: "button", id: v ? "au-gap-door" : "au-gap-window", "aria-pressed": String(door === v) }, text); k.addEventListener("click", () => { door = v; for (const c of kinds.children) c.setAttribute("aria-pressed", String(c === k)); Z.el.hidden = door; }); return k; })); Z.el.hidden = door;
    phase = { k: "idle" }; redraw();
    showSheet("Fenster oder Tür", kinds, h("p", { class: "au-p", text: "So hat es die Kamera gemessen. Hast du mit dem Laser gemessen, tippe die genauen Maße ein, von Mauerkante zu Mauerkante. Die Mitte bleibt, wo du sie gezeigt hast." }), W.el, H.el, Z.el, note, row(btn("Noch einmal zeigen", showGap, "", "au-gap-again"), btn("In den Plan", () => {
      const w = parseM(W.i.value), hh = parseM(H.i.value), z = door ? 0 : Number(Z.i.value.trim().replace(",", ".")) * 1000; if (!w || !hh || w < 200 || hh < 200 || !(z >= 0)) { note.textContent = "Bitte Breite, Höhe und Unterkante in Metern eintragen, zum Beispiel 1,20."; return; }
      const mid = add(l, sub(r, l), 0.5), got = plan!.opening!({ kind: door ? "door" : "window", at: { x: mid.x, y: mid.y }, width: Math.round(w), height: Math.round(hh), sill: Math.round(z), floor }); if (typeof got === "string") { note.textContent = got; return; }
      gapsAdded.push(got.id); newSite(got.site); say(`${door ? "Tür" : "Fenster"} steht im Plan.`); goOn();
    }, "primary", "au-gap-ok")));
  }
  const goOn = () => { if (s.runs.length) spotSheet(); else firstSheet(); };
  /** Durch die Wand: Dicke und die andere Seite stehen im Plan */
  function planHole(r: ReturnType<typeof startRun>): void {
    const surf = endSurf(r); step();
    const d = endWithHole(s, r, surf);
    if (surf.kind === "wand") { const face = walk!.onFace(endOf(r), surf.n); r.legs[r.legs.length - 1].to = face; d.p = face; d.thickness = walk!.behind(face, surf.n).thickness; }
    else d.thickness = slab(surf.kind === "decke");
    phase = { k: "idle" }; wayPoint = d.id; redraw(); planHoleSheet(d);
  }
  /** Dicke der Decke zwischen zwei Stockwerken: vom Ende der Wände unten bis zum Fußboden oben */
  function slab(up: boolean): number | null {
    const S = plan!.site.storeys, i = S.findIndex((x) => x.floor === walk!.site.floor), low = S[up ? i : i - 1], high = S[up ? i + 1 : i], top = up ? walk!.top : low?.top;
    const t = low && high && top != null ? high.floor - top : 0; return t >= 20 && t < 1500 ? Math.round(t) : null;
  }
  function planHoleSheet(d: Hole): void {
    phase = { k: "idle" }; wayPoint = d.id;
    // Decke oder Fußboden: Darüber oder darunter liegt das nächste Stockwerk
    const S = plan!.site.storeys, me = S.findIndex((x) => x.floor === walk!.site.floor), next = d.surf.kind === "wand" ? null : S[me + (d.surf.kind === "decke" ? 1 : -1)] ?? null;
    const wall = d.surf.kind === "wand", b = wall ? walk!.behind(d.p, d.surf.n) : null, own = num("au-thick", d.thickness === null ? "" : String(d.thickness / 10).replace(".", ","), "cm", wall ? "Wanddicke" : "Dicke der Decke");
    showSheet(`Loch ${d.n} ist gesetzt`, h("div", { class: "au-show" }, guide("raum")), h("p", { class: "au-p", id: "au-behind", text: `${d.thickness === null ? "Wie dick es hier ist, steht nicht im Plan. Du kannst es offen lassen." : "Die Dicke kommt aus dem Plan."}${b ? ` Auf der anderen Seite ist laut Plan ${b.indoors ? "der nächste Raum" : walk!.closed ? "draußen" : "noch kein geschlossener Raum gezeichnet"}.` : next ? ` ${d.surf.kind === "decke" ? "Darüber" : "Darunter"} liegt „${next.name}“.` : ""}` }), own.el,
      row(btn(next ? `Ich stehe in „${next.name}“` : "Ich stehe auf der anderen Seite", () => {
        const t = own.i.value.trim(), cm = t ? Number(t.replace(",", ".")) : null; if (cm !== null && !(cm > 0 && cm < 200)) { say("Bitte die Dicke in Zentimetern eingeben oder leer lassen."); return; }
        d.thickness = cm === null ? null : cm * 10;
        standPick(() => { step(); const r = connectHole(s, d.id, room(s, roomHere()).name, d.thickness, false, walk!.site.floor); wayPoint = null; drawOn(r.id); }, b?.stand ?? (next ? { x: d.p.x, y: d.p.y } : walk!.at), next ? `Tippe an, wo du in „${next.name}“ stehst. Das Loch siehst du auf der Karte.` : "Hier müsstest du jetzt stehen. Stimmt das nicht, tippe auf deine Stelle.", () => planHoleSheet(d), next?.floor);
      }, "primary", "au-next-room")), row(btn("Zurück", () => undoB.click(), "", "au-hole-back"), btn("Woanders weiter", spotSheet), btn("Fertig", finish)));
  }

  /* ---------- Raum oder Wand aufnehmen ---------- */
  /** Handyhöhe und Neigung ab jetzt so rechnen und für das nächste Mal merken */
  function setEye(eye: number, tilt: number): void {
    eyeOn = eye; tiltOn = tilt; tracker?.adjust?.(tilt, eye);
    localStorage.setItem(K_EYE, String(Math.round(eye) / 10).replace(".", ",")); localStorage.setItem(K_TILT, String(tilt));
  }
  function openRoom(roomId: string, wall = false): void {
    step(); if (sight) eyeOn = sight.o.z; views = []; thumbs.clear(); left = false; if (scene) scene.focus = null;
    const x = startShape(s, roomId, toWorld(frame, v3(0, 0, 0)), wall);
    base = null; phase = { k: "room", id: x.id, top: false, tops: [], up: drawUp }; hideSheet(); redraw();
  }
  function corner(p: V3): void {
    const x = shape()!; if (phase.k !== "room") return;
    if (phase.top && phase.up) { floorUnder(x); return; }
    if (phase.up && !snapped) p = { ...p, z: groundZ() };
    if (phase.top) {
      const raw = x.raw ?? x.pts, i = Math.max(0, x.pts.findIndex((q) => q.x === p.x && q.y === p.y)), o = toWorld(frame, sight!.o), far = (q: V3) => Math.hypot(q.x - o.x, q.y - o.y);
      step(); phase = { ...phase, tops: [...phase.tops, i] };
      // Höhe auf die gemessene Ecke umrechnen, nicht auf die begradigte
      const z = o.z + ((p.z - o.z) * far(raw[i])) / Math.max(1, far(x.pts[i])) - raw[i].z;
      x.cam ??= camOf(x); x.cam.tops.push({ i, z });
      if (x.cam.truth.walls.length && calc(x)) { redraw(); roomSheet(x); return; }
      x.height = x.cam.tops.reduce((a, t) => a + t.z, 0) / x.cam.tops.length;
      if (x.wall) { wallDone(x); return; }
      if (x.open) { delete x.open; const q = squareShape(x); if (q) { x.raw = x.pts; x.pts = q; } }
      redraw(); if (tracker?.grab) { phase = { k: "sweep", id: x.id, done: () => measureSheet(x) }; redraw(); } else measureSheet(x); return;
    }
    if (snapped) { closeRoom(); return; }
    if (x.pts.some((q) => dist(q, p) < 150)) { say("Hier ist schon eine Ecke. Ziele auf die nächste."); return; }
    const angle = cor?.angle ?? null; step(); if (phase.up) x.height = upHigh(); x.pts.push(p); if (x.wall && x.pts.length === 2) phase = { ...phase, top: true }; redraw(); if (x.pts.length === 2 && !x.wall) tellGrip();
    if (!x.wall) askRight(x, x.pts.length - 1, angle);
  }
  /** Ecken oben gezeigt, jetzt der Boden unter einer Wand: Damit steht fest, wie weit es vom Handy zur Decke und zum Boden ist */
  function floorUnder(x: Shape, skip = false): void {
    if (phase.k !== "room" || !sight) return;
    const c = x.cam ?? { ...camOf(x), eye: UP_GAP, up: true as const }, w = skip ? null : wallFoot(x.pts, !!x.wall, rayToWorld(frame, sight)); if (!skip && !w) return;
    step(); x.cam = c;
    if (w) {
      // Die Handyhöhe gilt, der Abstand zur Decke richtet sich danach
      const drop = toWorld(frame, sight.o).z - w.p.z, k = eyeOn / drop, r = recast(c, c.eye * k, 0);
      c.tops = [{ i: w.i, u: w.u, z: c.eye + drop }]; if (r) { c.tops = [{ i: w.i, u: w.u, z: c.eye * k + eyeOn }]; c.eye *= k; c.pts = r.pts; x.pts = r.pts.map((p) => add(x.at, p)); }
      x.height = c.tops[0].z;
    } else x.height = c.eye + eyeOn;
    if (x.wall) { wallDone(x); return; }
    delete x.open; const q = squareShape(x); if (q) { x.raw = x.pts; x.pts = q; }
    redraw(); if (tracker?.grab) { phase = { k: "sweep", id: x.id, done: () => measureSheet(x) }; redraw(); } else measureSheet(x);
  }
  function closeRoom(): void { if (phase.k !== "room") return; step(); phase = { ...phase, top: true }; redraw(); }
  function wallDone(x: Shape): void { x.cam ??= camOf(x); redraw(); measureSheet(x); }
  shut_.addEventListener("click", () => {
    if (phase.k === "sweep" || phase.k === "span") { const f = phase.k === "sweep" ? phase.done : phase.then; phase = { k: "idle" }; f(); }
    else if (phase.k === "gap") goOn();
    else if (phase.k === "box") roomSheet(shape()!);
    else if (phase.k === "room" && phase.up && phase.top) floorUnder(shape()!, true);
    else if (phase.k === "room" && shape()!.wall) wallDone(shape()!);
    else closeRoom();
  });
  /** Blicke so festhalten, wie die Kamera sie gesehen hat */
  const camOf = (x: Shape): NonNullable<Shape["cam"]> => ({ eye: eyeOn, reach: tracker?.reach ?? 0, tilt: tiltOn, pts: (x.raw ?? x.pts).map((p) => ({ ...add(p, x.at, -1), z: 0 })), tops: [], ...(x.wall ? { open: true } : {}), truth: { walls: [], height: null } });
  /** Raum aus den Blicken und den echten Maßen neu rechnen. false = die Maße passen nicht zu dem, was die Kamera gesehen hat */
  function calc(x: Shape): boolean {
    const c = x.cam!, r = fitShot(c, c.truth, squareTol(x)), eye = !r ? 0 : c.up ? (r.height ?? 0) - r.eye : r.eye; if (!r || eye < 700 || eye > 2300) return false;
    const k = eye / eyeOn, tilt = c.tilt + (c.up ? -r.tilt : r.tilt), far = !s.scaled && !onward && !s.runs.some((q) => q.legs.some((l) => l.typed || l.through));
    // Was vorher mit der alten Handyhöhe gemessen ist, wächst im selben Verhältnis mit
    if (far && Math.abs(k - 1) > 0.002) { const mine = s.shapes; s.shapes = mine?.filter((y) => y !== x); rescale(s, k, x.at); s.shapes = mine; }
    x.raw = r.pts.map((p) => add(x.at, p)); if (r.height) x.height = r.height;
    keepOpenings(x, () => { x.pts = r.square?.map((p) => add(x.at, p)) ?? (x.open ? null : squareShape(x)) ?? x.raw!; for (const w of c.truth.walls) exact(x, w.i, w.mm); });
    s.scaled = true; setEye(eye, Math.max(-8, Math.min(8, tilt))); return true;
  }
  /** Eine einzelne Wand rückt an beiden Ecken gleich weit, im Raum rücken die Nachbarn mit */
  function exact(x: Shape, i: number, mm: number): void { if (!x.open) { setWall(x, i, mm); return; } const [a, b] = x.pts, m = mul(add(a, b), 0.5), d = unit(add(b, a, -1)); x.pts = [add(m, d, -mm / 2), add(m, d, mm / 2)]; }
  const known_ = (x: Shape, i: number) => x.cam?.truth.walls.find((w) => w.i === i);
  /** wo man beim Raum gerade ist */
  const stepsBar = (n: number) => h("ol", { class: "au-steps", "aria-label": "Ablauf" }, ...["Raum", "Messen", "Prüfen", "Leitung"].map((t, i) => h("li", { class: i < n ? "done" : i === n ? "now" : "", ...(i === n ? { "aria-current": "step" } : {}) }, t)));
  /** Raum von oben mit Wandnummern. Der Pfeil dreht sich mit dem Handy, darunter steht, auf welche Wand man gerade schaut */
  function seeing(x: Shape, hot: number, pick: (i: number) => void): { el: HTMLElement; mark: (i: number) => void } {
    const host_ = h("div", { class: "au-see-pic" }), text = h("p", { class: "au-see", id: "au-see", role: "status" }, "Dreh dich mit dem Handy: Der blaue Pfeil zeigt, wohin du schaust."), el = h("div", { class: "au-see-box" }, host_, text); let now = -1, arrow: Element | null = null;
    const mark = (i: number) => { hot = i; const pic = roomPic(x.pts, i, left ? null : x.at); host_.replaceChildren(pic); arrow = pic.querySelector(".m-look"); now = -1; pic.querySelectorAll<SVGElement>("[data-w]").forEach((g) => g.addEventListener("click", () => pick(Number(g.dataset.w)))); };
    mark(hot);
    turnPic = (ray) => {
      if (!el.isConnected || sheet.hidden) { if (sheet.hidden) turnPic = null; return; }
      if (left) { text.textContent = ""; return; }
      const d = flat(ray.d), w = d && wallFoot(x.pts, false, { o: { ...x.at, z: 0 }, d }); if (!d || !w) return;
      const at = arrow?.getAttribute("transform")?.replace(/ rotate.*/, ""); if (at) arrow!.setAttribute("transform", `${at} rotate(${(-yawOf(d)).toFixed(0)})`);
      if (w.i === now) return; now = w.i; host_.querySelectorAll<SVGElement>("[data-w]").forEach((g) => g.classList.toggle("see", Number(g.dataset.w) === now));
      text.textContent = hot < 0 ? `Du schaust gerade auf Wand ${now + 1}.` : now === hot ? `Du schaust gerade auf Wand ${now + 1}. Das ist sie.` : `Du schaust gerade auf Wand ${now + 1}. Dreh dich zu Wand ${hot + 1}.`; text.classList.toggle("ok", now === hot);
    };
    return { el, mark };
  }
  /** Genau eine Wand zeigen, die nachgemessen werden soll; daraus folgt der Maßstab für alles */
  function measureSheet(x: Shape, no = 0): void {
    phase = { k: "idle" };
    const c = x.cam!, order = x.wall ? [0] : wallsToMeasure(c), i = order[no % order.length], len = dist(x.pts[i], x.pts[(i + 1) % x.pts.length]);
    if (scene) { scene.focus = { id: x.id, wall: i }; scene.focusText = "diese messen"; } redraw(); const see = seeing(x, i, () => {}), high = !!c.up && !c.tops.length;
    const f = num("au-true-len", "", "m", "Länge der Wand"), hh = num("au-true-h", "", "m", `${x.wall ? "Höhe der Wand" : "Raumhöhe"}${high ? "" : " (freiwillig)"}`); f.i.placeholder = `≈ ${fmt(len).replace(" m", "")}`; if (x.height) hh.i.placeholder = `≈ ${fmt(x.height).replace(" m", "")}`;
    const on = () => { turnPic = null; if (scene) scene.focus = null; redraw(); if (x.wall) { afterWall(); return; } void search(x); };
    showSheet(x.wall ? "Miss jetzt diese Wand" : `Miss jetzt nur Wand ${i + 1}`,
      ...(x.wall ? [h("div", { class: "au-meas" }, guide("mass"), h("p", { class: "au-p", text: "Miss sie von Ecke zu Ecke, mit Maßband oder Laser. Danach stimmt der Maßstab." }))]
        : [stepsBar(1), see.el, h("p", { class: "au-p", text: `Wand ${i + 1} ist orange, hier im Bild und auch in der Kamera. Miss sie von Ecke zu Ecke. Alles andere rechne ich daraus.` })]), f.el, hh.el,
      row(btn("Maß übernehmen", () => {
        const mm = parseM(f.i.value), hm = hh.i.value.trim() ? parseM(hh.i.value) : null; if (high && !hm) { say("Den Boden habe ich nicht gesehen. Trag bitte noch die Höhe ein, zum Beispiel 2,50."); return; }
        if (!mm || mm < 500 || (hh.i.value.trim() && (!hm || hm < 1000))) { say("Bitte die Länge in Metern eingeben, zum Beispiel 4,20."); return; }
        step(); const was = structuredClone(c.truth); c.truth = { walls: [{ i, mm }], height: hm };
        if (!calc(x)) { c.truth = was; undoStack.pop(); say(`Das passt nicht zu dem, was die Kamera gesehen hat (≈ ${fmt(len)}). Ist es die richtige Wand?`); return; }
        left = true; on();
      }, "primary", "au-true-ok")),
      row(...(order.length > 1 ? [btn("Andere Wand", () => measureSheet(x, no + 1), "", "au-true-other")] : []), btn("Ohne Nachmessen (könnte ungenau sein)", on, "", "au-true-skip")));
  }
  /** Bilder vom Umdrehen absuchen, Wand für Wand, damit das Handy nicht stockt */
  async function search(x: Shape): Promise<void> {
    if (views.length < 4) { roomSheet(x); return; }
    const c = x.cam!, eye = eyeOn, V = views.map((v) => retilt(v, tiltOn - c.tilt, eye, c.reach)), text = h("p", { class: "au-p", role: "status", id: "au-search" }), found: OpeningBox[] = [];
    showSheet("Ich suche Türen und Fenster …", text); views = []; let n = 0;
    try {
      const all = searchRoom(x, V, (p) => turn(add(p, frame.t, -1), -frame.yaw));
      for (;;) {
        text.textContent = `Wand ${++n} von ${x.pts.length}`; await new Promise((r) => setTimeout(r, 30));
        const r = all.next(); if (r.done) break;
        if (n === 1) { tracker?.lens?.(r.value.fov); localStorage.setItem(K_FOV, r.value.fov.toFixed(1)); }
        for (const o of r.value.found) { const { sure: _, ...box } = o; void _; found.push(box); thumbs.set(boxKey(box), thumb(r.value.front, o)); }
      }
    } catch { /* ohne Vorschläge weiter */ }
    if (!tracker || !s.shapes?.includes(x)) return;
    x.openings = [...(x.openings ?? []), ...found]; redraw(); roomSheet(x);
  }
  const boxKey = (o: OpeningBox) => `${o.wall} ${Math.round(o.z0)} ${Math.round(o.z1)}`;
  /** Ausschnitt aus dem Kamerabild: So erkennt man sofort, was gemeint ist */
  function thumb(F: Front, o: OpeningBox): string {
    const m = 14, i0 = Math.max(0, Math.round(o.x0 / 25) - m), i1 = Math.min(F.nx, Math.round(o.x1 / 25) + m), j1 = Math.min(F.nz, Math.round(o.z1 / 25) + m), j0 = Math.max(0, Math.round(o.z0 / 25) - m), c = document.createElement("canvas"); c.width = i1 - i0; c.height = j1 - j0;
    const g = c.getContext("2d")!, d = g.createImageData(c.width, c.height);
    // von innen gesehen: Die Ecken laufen je nach Aufnahme links oder rechts herum
    for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) { const v = Math.max(0, F.lum[i * F.nz + j]), k = ((j1 - 1 - j) * c.width + (F.flip ? i1 - 1 - i : i - i0)) * 4; d.data[k] = d.data[k + 1] = d.data[k + 2] = v; d.data[k + 3] = 255; }
    g.putImageData(d, 0, 0); g.strokeStyle = "#5fd0ff"; g.lineWidth = 2; const x0 = Math.round(o.x0 / 25) - i0, w = Math.round((o.x1 - o.x0) / 25); g.strokeRect(F.flip ? c.width - x0 - w : x0, j1 - Math.round(o.z1 / 25), w, Math.round((o.z1 - o.z0) / 25)); return c.toDataURL("image/png");
  }
  /** Zum Nachmessen ist man weggegangen: Eine bekannte Ecke zeigt, wo man jetzt steht. Die Richtung kennt das Handy noch */
  function ensureSpot(x: Shape, then: () => void): void {
    if (!left) { then(); return; }
    const w = x.cam?.truth.walls.at(-1)?.i ?? 0, e = edgesOf(x)[w], p = dot(add(e.b, e.a, -1), rightOf(mul(e.out, -1))) > 0 ? e.a : e.b, what = x.wall ? "" : ` (Wand ${w + 1})`, high = !!x.cam?.up && !!x.height, side = high ? "oben" : "unten";
    showSheet("Zeig mir kurz, wo du stehst", h("div", { class: "au-show" }, guide("wandecken")), h("p", { class: "au-p", text: `Stell dich so hin, dass du die gemessene Wand siehst${what}. Ziele dann ${side} in ihre linke Ecke.` }),
      row(btn("Linke Ecke zeigen", () => {
        base = null; hideSheet(); phase = { k: "find", what: "Linke Ecke", p: high ? add(p, UP, x.height!) : p, surf: high ? { kind: "decke", n: v3(0, 0, -1) } : { kind: "boden", n: UP }, text: `Ziele ${side} in die linke Ecke der Wand, die du gemessen hast${what}.`, back: () => { phase = { k: "idle" }; redraw(); ensureSpot(x, then); }, done: (f) => { anchor?.reset(); frame = reanchor(frame, f.p, high ? add(p, UP, x.height!) : p); scene?.setFrame(frame); left = mustFind = false; then(); } }; redraw();
      }, "primary", "au-spot-go")), row(btn("Ich stehe noch genau am selben Platz", () => { left = false; then(); }, "", "au-spot-same")));
  }
  const placed = (then: () => void): void => { const x = left ? shapes(s).filter((y) => y.cam?.truth.walls.length).at(-1) : null; if (x) ensureSpot(x, then); else then(); };
  /** Raum fertig: Maße zeigen und berichtigen, Türen und Fenster prüfen, dann Leitung oder Schluss */
  function roomSheet(x: Shape): void {
    phase = { k: "idle" }; if (scene) scene.focus = null; redraw();
    const mark = (i: number, go = false) => { see.mark(i); if (scene) { scene.focus = i < 0 ? null : { id: x.id, wall: i }; scene.focusText = ""; } redraw(); if (go) body.querySelector<HTMLInputElement>(`#au-wall-${i}`)?.focus(); }, see = seeing(x, -1, (i) => mark(i, true));
    const body = h("div", { class: "au-list" }), info = h("p", { class: "au-p", id: "au-room-area" }), holes = h("div", { class: "au-list au-found", id: "au-found" });
    const paint = () => {
      info.textContent = `≈ ${(areaOf(x) / 1e6).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} m². ${x.cam?.truth.walls.length ? "Der Maßstab kommt von deinem Maß. Jede weitere nachgemessene Wand macht alles noch genauer." : "Tippe ein Maß ein, wenn du es nachgemessen hast. Der ganze Raum richtet sich danach."}`;
      const field = (id: string, label: string, mm: number, set: (mm: number) => void) => { const text = fmt(mm).replace(" m", ""), f = num(id, text, "m", label); f.i.addEventListener("change", () => { const v = parseM(f.i.value); if (!v || v < 100) { f.i.value = text; return; } step(); set(v); redraw(); paint(); }); const wall = /^au-wall-(\d+)$/.exec(id); f.i.addEventListener("focus", () => mark(wall ? Number(wall[1]) : -1)); return f.el; };
      const truth = (put: (t: Truth) => void, plain: () => void) => { const c = x.cam; if (!c) { plain(); return; } const was = structuredClone(c.truth); put(c.truth); if (!calc(x)) { c.truth = was; plain(); } };
      body.replaceChildren(...x.pts.map((p, i) => field(`au-wall-${i}`, `Wand ${i + 1}${known_(x, i) ? " ✓" : ""}`, dist(p, x.pts[(i + 1) % x.pts.length]), (v) => truth((t) => { t.walls = [...t.walls.filter((w) => w.i !== i), { i, mm: v }]; }, () => keepOpenings(x, () => setWall(x, i, v))))), field("au-wall-h", `Raumhöhe${x.cam?.truth.height ? " ✓" : ""}`, x.height ?? 0, (v) => truth((t) => { t.height = v; }, () => { x.height = v; })));
      see.mark(-1); if (scene) scene.focus = null; paintHoles(); paintProof();
    };
    // Kontrollmaß: Eine zweite Wand zeigt, wie gut der ganze Raum stimmt
    const proof = h("div", { class: "au-check-card", id: "au-proof" });
    const paintProof = () => {
      const c = x.cam, got = c?.truth.walls ?? []; proof.hidden = !c || !got.length || proof.dataset.done === "1"; if (proof.hidden) return;
      // Eine Wand quer zu den schon gemessenen, die längste: Gegenüberliegende sind im rechtwinkligen Raum ohnehin gleich lang
      const E = edgesOf(x), i = E.map((e, k) => ({ k, l: dist(e.a, e.b), q: Math.max(...got.map((w) => Math.abs(dot(e.out, E[w.i].out)))) })).filter((e) => !known_(x, e.k) && e.q < 0.7).sort((a, b) => b.l - a.l)[0]?.k; if (i === undefined) { proof.hidden = true; return; }
      const f = num("au-proof-len", "", "m", `Wand ${i + 1} nachgemessen`);
      proof.replaceChildren(h("b", { text: "Kontrollmaß" }), h("p", { class: "au-p", text: `Miss zur Sicherheit noch Wand ${i + 1} nach. Dann siehst du, wie genau der Raum stimmt.` }), f.el, row(btn("Prüfen", () => {
        const mm = parseM(f.i.value); if (!mm || mm < 300) { say("Bitte die Länge in Metern eingeben, zum Beispiel 3,40."); return; }
        const was = dist(x.pts[i], x.pts[(i + 1) % x.pts.length]), off = Math.abs(was - mm), k = off / mm, good = off <= 30 || k <= 0.01, ok = k <= 0.03, old = structuredClone(c!.truth); step();
        c!.truth.walls = [...c!.truth.walls, { i, mm }]; const fits = calc(x); if (!fits) c!.truth = old;
        redraw(); paint(); proof.dataset.done = "1"; proof.hidden = false; proof.classList.toggle("good", ok); proof.classList.toggle("bad", !ok);
        proof.replaceChildren(h("b", { text: good ? "Der Raum stimmt ✓" : ok ? "Der Raum stimmt ungefähr" : "Der Raum stimmt noch nicht" }), h("p", { class: "au-p", id: "au-proof-text", text: `Wand ${i + 1}: gerechnet ${fmt(was)}, gemessen ${fmt(mm)}. ${off < 10 ? "Weniger als 1 cm" : `${Math.round(off / 10)} cm`} Unterschied. ${ok ? "Dein Maß ist übernommen." : `${fits ? "Dein Maß ist übernommen. " : ""}Miss bitte jede Wand nach, bevor du damit rechnest, oder zeig die Ecken noch einmal.`}` }));
      }, "primary", "au-proof-ok")));
    };
    const paintHoles = () => holes.replaceChildren(h("h4", { text: "Türen und Fenster" }), ...(x.openings?.length ? [h("p", { class: "au-p", text: "Das habe ich erkannt. Bitte prüfen: Ein Schrank oder Bild kann genauso aussehen." })] : [h("p", { class: "au-p", text: "Nichts erkannt. Du kannst sie selbst zeigen." })]),
      ...(x.openings ?? []).map((o, i) => {
        const src = thumbs.get(boxKey(o)), name = o.kind === "door" ? "Tür" : "Fenster", el = h("div", { class: "au-open", "data-open": o.kind }, ...(src ? [h("img", { src, alt: "" })] : [h("span", { class: "au-open-pic" }, name[0])]), h("div", {}, h("b", { text: `${name} in Wand ${o.wall + 1}` }), h("span", { text: `${fmt(o.x1 - o.x0)} breit, ${fmt(o.z1 - o.z0)} hoch` })));
        const swap = btn(o.kind === "door" ? "Ist ein Fenster" : "Ist eine Tür", () => { step(); if (o.kind === "door") { o.kind = "window"; if (o.z0 < 50) o.z0 = Math.min(900, o.z1 - 500); } else { o.kind = "door"; o.z0 = 0; } redraw(); paintHoles(); }, "au-swap-kind"), off = btn("Entfernen", () => { step(); x.openings!.splice(i, 1); redraw(); paintHoles(); }, "au-open-off");
        el.append(h("div", { class: "au-open-row" }, swap, off)); return el;
      }), row(btn("Tür oder Fenster zeigen", () => ensureSpot(x, () => { phase = { k: "box", id: x.id, first: null }; hideSheet(); redraw(); }), "", "au-open-add")));
    const sq = h("input", { type: "checkbox", id: "au-square" }), q = squareShape(x); sq.checked = !!q && !!x.raw;
    sq.addEventListener("change", () => { step(); keepOpenings(x, () => { if (sq.checked) { x.raw ??= x.pts; x.pts = squareShape(x) ?? x.pts; } else if (x.raw) { x.pts = x.raw; delete x.raw; } }); redraw(); paint(); }); paint();
    showSheet(`${room(s, x.room).name} steht. Passt alles?`, stepsBar(2), see.el, info, proof, ...(q ? [h("label", { class: "au-check" }, sq, h("span", { text: "Ecken genau rechtwinklig" }))] : []), body, holes,
      h("div", { class: "au-next" }, row(btn("Weiter: Außengerät und Leitung", () => nextSheet(x), "primary", "au-room-next")), row(btn("Nur den Raum, fertig", finish, "", "au-room-done"), ...(left || x.cam?.up ? [] : [btn("Noch eine Ecke oben", () => { phase = { k: "room", id: x.id, top: true, tops: [], up: false }; hideSheet(); redraw(); }, "", "au-room-top")]))));
  }
  /** Raum ist geprüft: Womit fängt die Leitung an? */
  function nextSheet(x: Shape): void {
    phase = { k: "idle" }; if (scene) scene.focus = null; redraw();
    const card = (id: string, g: Guide, title: string, text: string, device: DeviceKind | null) => { const b = h("button", { type: "button", class: "au-card", id }, guide(g), h("b", { text: title }), h("span", { text })); b.addEventListener("click", () => lineIn(x.room, device)); return b; };
    showSheet("Womit fängt die Leitung an?", stepsBar(3), h("p", { class: "au-p", text: "Tippe an, was du zuerst setzen willst. Danach zielst du auf die Stelle an der Wand und ziehst die Leitung mit dem Handy weiter." }),
      h("div", { class: "au-pick au-pick-next" }, card("au-next-device", "punkt", "Außengerät setzen", "Es hängt oder steht an dieser Wand.", "aussengeraet"), card("au-room-line", "loch", "Leitung anfangen", "Zum Beispiel am Innengerät oder am Loch. Das Außengerät setzt du später.", null)),
      row(btn("Zurück", () => roomSheet(x), "", "au-next-back"), btn("Fertig", finish)));
  }
  /** Tür oder Fenster aus zwei schräg gegenüberliegenden Ecken */
  function boxed(p: V3): void {
    const x = shape()!; if (phase.k !== "box") return; const b = boxAt(x, p), a = phase.first;
    if (!a) { phase = { ...phase, first: { ...b, z: b.z < 200 ? 0 : b.z } }; update(); return; }
    const w = Math.abs(b.x - a.x), hh = Math.abs(b.z - a.z); if (b.wall !== a.wall) { say("Das ist eine andere Wand. Ziele auf die Ecke schräg gegenüber."); return; }
    if (w < 300 || hh < 300) { say("Das ist zu klein. Ziele auf die Ecke schräg gegenüber."); return; }
    step(); const z0 = Math.min(a.z, b.z); (x.openings ??= []).push({ wall: a.wall, kind: z0 < 200 ? "door" : "window", x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0, z1: Math.max(a.z, b.z) }); redraw(); roomSheet(x);
  }
  /** Einzelne Wand ist gemessen: jetzt dort anfangen, wo man es am Anfang gewählt hat */
  function afterWall(): void { ensureSpot(shapes(s).at(-1)!, startLine); }
  function startLine(): void {
    hideSheet();
    if (startWall) { base = null; phase = { k: "start", device: startDevice, room: s.rooms[0].id, wall: true }; redraw(); }
    else drawOn(startRun(s, s.rooms[0].id, frame.t, { kind: "boden", n: UP }, "aussengeraet").id);
  }

  /* ---------- Wand mit dem Durchbruch ---------- */
  /** linke und rechte Ecke der Wand zeigen, `far` = schon auf der anderen Seite */
  function openSpan(d: Hole, far: boolean, then: () => void): void {
    const surf = far ? farSurf(d) : d.surf, p = far ? farSide(d, d.thickness) : d.p; hideSheet(); base = null;
    phase = { k: "span", hole: d, surf, p, room: far ? d.toRoom! : d.room, far, got: [], then }; redraw();
  }
  function spanned(p: V3): void {
    if (phase.k !== "span") return; const { got, surf, then } = phase;
    if (!got.length) { phase = { ...phase, got: [p] }; update(); return; }
    if (dot(add(p, got[0], -1), rightOf(surf.n)) < 300) { say("Das ist noch dieselbe Ecke. Dreh dich nach rechts bis zur anderen."); return; }
    const { hole: d, far } = phase, P = phase, inside = dot(add(d.p, got[0], -1), rightOf(surf.n)) > -50 && dot(add(p, d.p, -1), rightOf(surf.n)) > -50;
    if (!inside) { say("Das Loch muss zwischen den beiden Ecken liegen. Zeig die Ecken bitte noch einmal."); phase = { ...phase, got: [] }; update(); return; }
    step(); const x = startShape(s, P.room, toWorld(frame, v3(0, 0, 0)), true); x.pts = [got[0], p]; redraw();
    const len = dist(got[0], p), f = num("au-span-len", "", "m", "Länge nachgemessen"), hh = num("au-span-h", "", "m", "Raumhöhe"); f.i.placeholder = `≈ ${fmt(len).replace(" m", "")}`;
    phase = { k: "idle" };
    showSheet("Die Wand steht", h("p", { class: "au-p", id: "au-span-info", text: `≈ ${fmt(len)} lang. Tippst du die echte Länge ein, stimmt der Maßstab ${far ? "auch in diesem Raum" : "auf beiden Seiten"} noch genauer.` }), f.el, hh.el,
      row(btn("Weiter", () => {
        const mm = f.i.value.trim() ? parseM(f.i.value) : null, hm = hh.i.value.trim() ? parseM(hh.i.value) : null; if ((f.i.value.trim() && !mm) || (hh.i.value.trim() && !hm)) { say("Bitte in Metern eingeben, zum Beispiel 4,20."); return; }
        if (mm) {
          const k = mm / len; if (k < 0.7 || k > 1.4) { say(`Das passt nicht zu dem, was die Kamera gesehen hat (≈ ${fmt(len)}). Bitte prüfe das Maß.`); return; }
          scaleSpan(x, k, d, far);
        }
        if (hm) x.height = hm; then();
      }, "primary", "au-span-ok")));
  }
  function scaleSpan(x: Shape, k: number, d: Hole, far: boolean): void {
    const all = !far && !s.scaled && !onward && !s.runs.some((r) => r.legs.some((l) => l.typed || l.through)), pivot = far ? farSide(d, d.thickness) : { ...d.p, z: groundZ() };
    rescale(s, k, pivot, all ? undefined : { shape: x, room: far ? x.room : "" });
    // Steht der Maßstab hier noch nicht fest, stimmt ab jetzt auch die Handyhöhe
    if (far || all) { frame = { ...frame, t: add(pivot, add(frame.t, pivot, -1), k) }; scene?.setFrame(frame); setEye(eyeOn * k, tiltOn); }
    s.scaled = true;
  }
  /** Leitung an einer Wand des aufgenommenen Raums anfangen */
  function lineIn(roomId: string, device: DeviceKind | null = null): void { const x = shapes(s).find((y) => y.room === roomId && !y.open); if (x && left) { ensureSpot(x, () => lineIn(roomId, device)); return; } base = null; phase = { k: "start", device, room: roomId, wall: true }; hideSheet(); redraw(); }
  const begun = (id: string) => { base = null; drawOn(id); };
  /** „Wand“: Die Leitung ist am Boden an der Wand angekommen, ab jetzt geht es an ihr hoch */
  function toWall(): void {
    const r = run()!, from = endOf(r); if (!target || dist(from, target) < MIN_LEG) return;
    const dir = unit(add(target, from, -1)); step(); addLeg(r, target, { kind: "boden", n: UP });
    phase = { k: "draw", run: r.id, heading: jump("hoch", 90, dir, endSurf(r), dir) }; redraw();
  }
  main.addEventListener("click", tap); cross.addEventListener("click", () => { if (phase.k !== "align") tap(); });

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
    if (walk) { planHole(r); return; }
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
    if (walk) { planHoleSheet(d); return; }
    phase = { k: "idle" }; wayPoint = d.id;
    const own = num("au-thick", d.thickness === null ? "" : String(d.thickness / 10).replace(".", ","), "cm", "Andere Dicke"), chips = h("div", { class: "au-chips", role: "group", "aria-label": "Wanddicke" });
    const paint = () => chips.replaceChildren(...["", ...THICK].map((t) => { const c = btn(t || "Weiß nicht", () => { own.i.value = t; paint(); }, own.i.value.trim() === t ? "on" : ""); c.dataset.thick = t; return c; }));
    own.i.addEventListener("input", paint); own.i.addEventListener("change", paint); paint();
    const room_ = h("input", { type: "text", id: "au-room", value: name, maxlength: "40", autocomplete: "off" });
    const extra = h("div", { class: "au-extra" }, h("b", { text: "Wie dick ist die Wand?" }), chips, own.el, h("label", { class: "au-num" }, h("span", { text: "Name vom Raum" }), room_)); extra.hidden = d.thickness === null;
    // Die Wand mit dem Loch erst mit ihren Ecken zeigen: Sie steht dann im Plan, und auf der anderen Seite passt alles zusammen
    const ask = d.surf.kind === "wand" && !left && !wallKnown(s, d.room, d.p, d.surf.n);
    showSheet(`Loch ${d.n} ist gesetzt`, ...(ask ? [h("p", { class: "au-p", text: "Zeig mir zuerst diese Wand mit ihren Ecken. Dann passt der Maßstab auch auf der anderen Seite, und die Wand steht gleich im Plan." }), row(btn("Ecken der Wand zeigen", () => openSpan(d, false, () => holeSheet(d, name)), "primary", "au-hole-wall"))] : []), h("div", { class: "au-show" }, guide("raum")),
      h("ol", { class: "au-way" }, h("li", { text: "Geh in den nächsten Raum." }), h("li", { text: "Stell dich gerade vor die Wand mit dem Loch." }), h("li", { text: "Zeig erst auf die Bodenkante, dann auf das Loch." })),
      row(btn("Ich stehe im nächsten Raum", () => {
        const t = own.i.value.trim(), cm = t ? Number(t.replace(",", ".")) : null;
        if (cm !== null && !(cm > 0 && cm < 200)) { say("Bitte die Dicke in Zentimetern eingeben oder „Weiß nicht“ wählen."); return; }
        d.thickness = cm === null ? null : cm * 10; enterRoom(d, room_.value.trim() || nextRoomName(s));
      }, ask ? "" : "primary", "au-next-room")),
      row(btn("Wanddicke und Raumname (freiwillig)", () => { extra.hidden = !extra.hidden; if (!extra.hidden) extra.scrollIntoView({ block: "nearest" }); }, "", "au-extra")), extra,
      row(btn("Zurück", () => undoB.click(), "", "au-hole-back"), btn("Woanders weiter", spotSheet), btn("Fertig", finish)));
  }
  function enterRoom(d: Hole, name: string): void {
    base = null; hideSheet();
    phase = { k: "find", what: `Loch ${d.n}`, p: d.p, surf: farSurf(d), room: "neu", back: () => holeSheet(d, name), done: (f) => {
      step();
      // Kamera-Welt so rücken, dass die Stelle innen genau hinter dem Loch liegt
      const to = farSide(d, d.thickness), n = farSurf(d).n, zFloor = groundZ();
      anchor?.reset(); tracker?.forget?.(); frame = reanchor(frame, f.p, to, f.n && Math.abs(f.n.z) < 0.5 ? f.n : null, Math.abs(n.z) < 0.5 ? n : null);
      const r = connectHole(s, d.id, name, d.thickness, false, zFloor + (to.z - f.p.z));
      base = null; wayPoint = null; scene?.setFrame(frame); mustFind = false;
      const on = () => { drawOn(r.id); if (d.side && d.surf.kind === "wand") behindSheet(d, r.id); else say(`${name}: Zieh die Leitung jetzt vom Loch aus weiter.`); };
      // Auf der ersten Seite sind die Ecken gezeigt: hier genauso, dann steht die Wand von beiden Seiten
      if (d.surf.kind === "wand" && wallKnown(s, d.room, d.p, d.surf.n) && !wallKnown(s, r.room, to, n)) openSpan(d, true, on); else on();
    } }; redraw();
  }

  const KINDS: [DeviceKind, string][] = [["wandgeraet", "Wandgerät"], ["truhengeraet", "Truhengerät"], ["kassette", "Deckenkassette"], ["aussengeraet", "Außengerät"], ["deckengeraet", "Deckengerät"], ["einweg-kassette", "Einweg-Kassette"], ["kanalgeraet", "Kanalgerät"], ["standgeraet", "Standgerät"]];
  function deviceSheet(): void {
    const r = run(); if (!r) return;
    const at = target && dist(endOf(r), target) >= MIN_LEG ? target : null, H = (phase as { heading: Heading }).heading, legs = way?.legs ?? [], mark = markAt(at ?? endOf(r));
    const reach = () => { if (walk) legs.forEach((l) => addLeg(r, l.to, l.surf)); else if (at) addLeg(r, at, H.surf); };
    if (!at && !r.legs.length) { say("Zieh die Leitung zuerst bis zum Anschluss vom Gerät."); return; }
    const known = mark && btn(`${mark.label} aus dem Plan`, () => { step(); reach(); const e = endOf(r), f = endSurf(r); if (f.kind === "wand" && mark.z !== null && Math.abs(mark.z - e.z) >= MIN_LEG) addLeg(r, { ...e, z: mark.z }, f); r.end = { kind: "plan", id: mark.id }; phase = { k: "idle" }; redraw(); showSheet(`${mark.label} ist angeschlossen`, row(btn("Woanders weiter", spotSheet), btn("Fertig", finish, "primary", "au-mark-done"))); }, "primary", "au-mark");
    showSheet("Welches Gerät hängt hier?", ...(known ? [row(known)] : []), h("div", { class: "au-grid" }, ...KINDS.map(([k, t]) => { const b = btn(t, () => {
      step(); reach();
      const d = endWithDevice(s, r, k, walk ? endSurf(r) : H.surf); phase = { k: "idle" }; redraw();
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
    // mit Grundriss läuft die Leitung vielleicht um Ecken: Ein einzelnes Maß passt nur zu einer geraden Strecke
    const r = walk && way?.legs.length !== 1 ? null : run(), H = phase.k !== "draw" ? null : walk && way?.legs[0] ? { ...phase.heading, surf: way.legs[0].surf } : phase.heading, at = target;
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
    if (plan) list.push(btn("Neue Leitung anfangen", firstSheet, "wide"), ...(plan.opening ? [btn("Fenster oder Tür zeigen", showGap, "wide", "au-spot-gap")] : []), btn("Standort wechseln", () => standPick(spotSheet, walk!.at, "", spotSheet), "wide"));
    // Raum aufnehmen und dort anfangen geht nur, solange das Handy seinen Platz kennt
    else if (!mustFind) {
      for (const x of shapes(s)) if (!x.open) list.push(btn(`${room(s, x.room).name}: Leitung an der Wand anfangen`, () => lineIn(x.room), "wide"));
      const rm = (phase.k === "draw" ? run()!.room : s.runs[s.runs.length - 1]?.room) ?? s.rooms[0].id;
      if (!shapes(s).some((x) => x.room === rm && !x.wall)) { const b = btn(`Ecken von „${room(s, rm).name}“ aufnehmen`, () => placed(() => openRoom(rm)), "wide"); b.id = "au-spot-room"; list.push(b); }
    }
    showSheet("Wo geht es weiter?", h("div", { class: "au-list" }, ...list), row(/* Ohne bekannten Platz läge das neue Gerät irgendwo: erst an einer bekannten Stelle ansetzen */ ...(plan || (mustFind && (spots(s).length || openHoles(s).length)) ? [] : [btn("Neues Außengerät", () => placed(() => { mustFind = false; base = null; phase = { k: "start", device: "aussengeraet", room: s.rooms[0].id, wall: false }; hideSheet(); redraw(); }))]), ...(phase.k === "draw" ? [btn("Zurück", hideSheet)] : [btn("Fertig", finish)])));
  }
  function goSpot(x: Spot, back: () => void = spotSheet): void {
    // schon abgebogen, aber noch nichts gezogen: die neue Richtung gilt auch am neuen Platz
    const keep = !x.atStart && phase.k === "draw" && phase.run === x.run && phase.heading.lock ? phase.heading : null;
    if (walk) { step(); drawOn((x.atStart ? anotherFromStart(s, x.run) : continueFrom(s, x.run)).id); return; }
    if (keep) x = { ...x, surf: keep.surf };
    const go = () => { step(); drawOn((x.atStart ? anotherFromStart(s, x.run) : continueFrom(s, x.run)).id); if (keep && phase.k === "draw") { phase = { ...phase, heading: keep }; redraw(); } };
    // Man kann inzwischen woanders stehen: erst den bekannten Punkt zeigen
    base = null; hideSheet();
    const rm = s.runs.find((r) => r.id === x.run)!.room, what = x.text.replace(/ \(.*/, "");
    const set = (from: V3, nFrom: V3 | null, nTo: V3 | null) => { anchor?.reset(); tracker?.forget?.(); frame = reanchor(frame, from, x.p, nFrom, nTo); scene?.setFrame(frame); mustFind = false; left = false; base = null; go(); };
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
    if (walk) { const was = phase, back = () => { phase = was; paintSite(); redraw(); }, then = phase.k === "stand" ? phase.then : back; standPick(then, walk.at, "", phase.k === "stand" ? () => redraw() : back); return; }
    const r = run(); if (!r) return;
    put(); redraw();
    showSheet("Standort wechseln", h("div", { class: "au-show" }, guide("standort")), h("p", { class: "au-p", text: "Merk dir die Stelle, auf die du gerade gezielt hast, zum Beispiel eine Fuge oder ein Stück Klebeband. Geh dann dorthin, wo du besser siehst, und zeig sie noch einmal." }),
      row(btn("Ich stehe am neuen Platz", () => goSpot({ run: r.id, atStart: false, text: "Letzter Punkt", p: endOf(r), surf: (phase as { heading: Heading }).heading.surf, room: r.room }, moveSheet), "primary", "au-moved")), row(btn("Hier bleiben", hideSheet)));
  }
  more.addEventListener("click", spotSheet);

  /** Was mitläuft, wird erst am Schluss gefragt, damit beim Messen nichts dazwischenkommt */
  /** Plan oder 3D zeigen, die Kamera wartet solange im Hintergrund */
  function peek(then: "plan" | "3d"): boolean {
    // Beim Herumgehen (`?gehen`) zeigt der Browser nur die Kamera-Seite: Plan und 3D gibt es dann erst nach dem Messen
    if (!host.peek || tracker?.walks) return false;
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
  let walls_: { stop(): void } | null = null;
  function shut(): void { walls_?.stop(); walls_ = null; try { tracker?.stop(); } catch { /* schon zu */ } tracker = null; scene?.dispose(); window.removeEventListener("resize", size); root.remove(); document.documentElement.classList.remove("au-open"); host.closed?.(); }
  close.addEventListener("click", () => {
    if (phase.k === "cal") { stopCal(); return; }
    if (phase.k === "room" && shape()!.pts.length < 2) { s.shapes = s.shapes?.filter((x) => x.pts.length > 1); }
    // Nur Fenster oder Türen gezeigt: Die stehen schon im Plan und bleiben
    if (!begunAny(s)) { if (!gapsAdded.length) host.drop?.(); shut(); return; }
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
    const far = Math.hypot(p.x, p.y) - (tracker?.reach ?? 0), f = num("au-cal-len", "", "m", "Länge bis dort"), chips = h("div", { class: "au-chips", role: "group", "aria-label": "Länge" });
    const paint = () => chips.replaceChildren(...[["2", "Zollstock 2 m"], ["3", "Maßband 3 m"]].map(([v, t]) => { const c = btn(t, () => { f.i.value = v; paint(); }, f.i.value.trim() === v ? "on" : ""); c.dataset.len = v; return c; }));
    f.i.addEventListener("input", paint); f.i.addEventListener("change", paint); paint();
    showSheet("Wie weit ist es wirklich?", h("p", { class: "au-p", text: `Die Kamera misst ${fmt(far)}.` }), chips, f.el, row(btn("Übernehmen", () => {
      const mm = parseM(f.i.value); if (!mm || mm < 1000) { say("Bitte die Länge in Metern eingeben, mindestens 1 Meter."); return; }
      const t = tiltFix(calEye, far, mm, tiltNow());
      if (t === null) { say("Das passt nicht zusammen. Bitte prüfe die Handyhöhe und das Maß und ziele noch einmal."); return; }
      localStorage.setItem(K_TILT, String(t));
      const next = afterCal; if (!next) { stopCal(); return; }
      afterCal = null; held = null; tiltOn = t; tracker?.adjust?.(t); hideSheet(); next(); say("Handy ist abgeglichen. Jetzt geht es los.");
    }, "primary", "au-cal-ok")), row(btn("Noch einmal zielen", hideSheet)));
  }
  /** `prep` stellt das Aufmaß ein, sobald gemessen wird; fehlt es, wird nur abgeglichen */
  async function begin(t: Tracker, resume: boolean, prep: (() => void) | null): Promise<void> {
    // Mit Grundriss kommt der Maßstab aus dem Plan, sonst aus einer nachgemessenen Wand: Der Zollstock ist nur für den Weg über die Handyhöhe
    const cal = !prep || (!plan && (resume || scaleBy === "hoehe") && !calibrated());
    if (cal) { held = s; s = emptySurvey(); undoStack = []; frame = FRAME0; phase = { k: "cal" }; } else prep();
    eyeOn = calEye || EYE_GUESS; tiltOn = tiltNow(); left = false; views = []; thumbs.clear();
    const fov = Number(localStorage.getItem(K_FOV)); if (fov > 50 && fov < 85) t.lens?.(fov);
    tracker = t; scene = new SurveyScene(tags); scene.setFrame(frame);
    anchor = new Anchor(fov > 50 && fov < 85 ? fov : undefined); anchor.onRound = (start, miss, sign) => round((yaw) => miss * shareOf(yaw, start, sign)); t.onRound = round; dirLast = null; still = 0;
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
    s.rough = true; s.fit ??= !plan;
    // Vor der Leitung sieht man, ob alles auf den echten Wänden liegt, und zieht es sonst zurecht
    const fits = () => (pins.some((x) => !x.soft) ? goOn() : pullFrom(goOn));
    if (plan) { phase = { k: "idle" }; turned = false; redraw(); if (plan.at && !setAsk) { setAsk = true; setAt(plan.at); if (!walk!.solid(plan.at)) { aimStand(fits); return; } } standPick(fits, walk?.at ?? null); return; }
    mustFind = resume; if (resume) { phase = { k: "idle" }; redraw(); spotSheet(); return; }
    // Am Außengerät: Wo man steht, fängt die Leitung an. An der Wand wird der Anfang gezeigt.
    if (scaleBy !== "hoehe") { phase = { k: "idle" }; openRoom(s.rooms[0].id, scaleBy === "wand"); undoStack = []; update(); }
    else startLine();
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
  /** Mit Grundriss: kurze Startseite, der Standort steht schon im Plan */
  /** Vor dem Start: wo man steht und wie man sich bewegt */
  const howTo = (where: string): HTMLElement => h("div", { class: "au-how", id: "au-how" }, guide("mitte"), h("div", {}, h("b", { text: "So bleibt alles an seiner Stelle" }), h("ol", {}, h("li", { text: where }), h("li", { text: "Bleib auf der Stelle. Dreh dich mit dem ganzen Körper und halte das Handy nah vor dir." }), h("li", { text: "Dreh dich langsam, eine Runde dauert etwa 30 Sekunden. In jeder Ecke kurz still halten." }), h("li", { text: "Licht an. Unten siehst du beim Drehen, ob dein Tempo passt." }))));
  function introPlan(problem: string): void {
    ui.classList.add("au-off"); root.classList.add("au-intro"); scene?.dispose(); tags.replaceChildren(); sheet.hidden = true; shared_ = !!host.together?.on; tint();
    const x = h("button", { type: "button", class: "au-x", "aria-label": "Schließen" }, "✕"), go = h("button", { type: "button", class: "au-b primary", id: "au-go" }, "Kamera starten"), m = new FloorMap(site!, 320, "au-floor au-floor-big"), at = plan!.at, all = site!.walls.flatMap((w) => w.outline), mode = h("p", { class: "au-p au-mode", id: "au-mode", role: "status" }); mode.hidden = true;
    const X = all.map((q) => q.x), Y = all.map((q) => q.y), mid = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2, wide = (v: number[]) => Math.max(...v) - Math.min(...v);
    m.view(at ?? { x: mid(X), y: mid(Y) }, at ? 12_000 : Math.min(20_000, Math.max(4000, 1.3 * wide(X), 2.4 * wide(Y)))); m.set({ at, runs: plan!.survey.runs.map(points) }); x.addEventListener("click", shut);
    const tell = (t: string) => { mode.textContent = t; mode.hidden = false; };
    /* versteckter Test: Handy verfolgt seinen Platz selbst */ let free = false; if (wantsWalk() && !given) void canWalk().then((v) => { free = v; tell(v ? "Test: Du darfst beim Messen herumgehen. Halte das Handy am Anfang kurz auf Boden und Möbel." : "Test: Dieses Handy oder dieser Browser kann den Platz im Raum nicht verfolgen. Nimm Chrome auf Android."); });
    const make = (): Tracker | null => {
      if (given) return given; if (free) { calEye = EYE_GUESS; return new ArTracker(); } const cm = Number((localStorage.getItem(K_EYE) ?? "").replace(",", ".")); calEye = cm >= 50 && cm <= 250 ? cm * 10 : EYE_GUESS; return new TiltTracker(calEye, tiltNow());
    };
    const together = h("button", { type: "button", class: "au-area au-area-all", id: "au-together" }, icon("people", 26), h("b", { text: "Gemeinsam" }), h("span", { text: "Link zeigen" })); together.addEventListener("click", roomStep);
    go.addEventListener("click", () => { const t = make(); if (!t) return; void begin(t, false, () => { onward = true; if (!begunAny(s)) s = structuredClone(plan!.survey); undoStack = []; frame = FRAME0; }); });
    introBox.replaceChildren(h("header", {}, h("h2", { text: `Vor Ort im Grundriss${storeyName(site!.floor) ? `: ${storeyName(site!.floor)}` : ""}` }), x), ...(shared_ ? [together] : []), ...(problem ? [h("p", { class: "au-warn", id: "au-problem", text: problem })] : []),
      h("div", { class: "au-pick-pic au-pick-small" }, m.el), h("ol", { class: "au-way" }, h("li", { text: at ? "Stell dich an den blauen Punkt." : "Zeig gleich auf der Karte, wo du stehst." }), h("li", { text: "Ziele auf zwei Ecken, die auf der Karte gelb sind." }), h("li", { text: "Zeig, wo die Leitung lang soll. Um Ecken geht sie von selbst." })),
      h("p", { class: "au-p", text: "Der Maßstab kommt aus dem Plan. Messen musst du nichts, halte das Handy nur immer etwa gleich hoch." }), howTo("Stell dich genau dorthin, wo du auf der Karte stehst."), mode, row(go), ...(plan!.without ? [row(btn("Ohne Grundriss messen", () => { shut(); plan!.without!(); }, "", "au-without"))] : []), h("p", { class: "au-p", text: "Das Kamerabild bleibt auf deinem Handy. Es wird nicht gespeichert und nicht verschickt." }));
    if (!introBox.isConnected) root.append(introBox);
    if (!given && !navigator.mediaDevices?.getUserMedia) { tell("Hier ist keine Kamera verfügbar."); go.disabled = true; }
  }
  function intro(problem = ""): void {
    if (plan) { introPlan(problem); return; }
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
    const ways = h("div", { class: "au-ways-pick", role: "radiogroup", "aria-label": "Wie soll der Maßstab stimmen?" }), WAYS: [Way, Guide, string, string, string][] = [
      ["fotos", "mass", "Wand für Wand", "Länge, Breite und Höhe mit dem Laser messen, dann von jeder Wand ein Foto. Nichts kann verrutschen.", "Am genauesten"],
      ["grob", "ecken", "Umdrehen und Ecken zeigen", "Zeig die Ecken der Reihe nach. Dann sage ich dir, welche eine Wand du nachmisst, und rechne alles hoch.", "Schnell, aber ungenauer"],
      ["wand", "mass", "Zuerst eine Wand mit Maßen", "Eine Wand zeigen, Länge und Höhe eintippen, dann gleich die Leitung. Gut für draußen.", "Könnte etwas ungenauer sein"],
      ["hoehe", "hoehe", "Nur mit der Handyhöhe", "Ohne eine Wand zu messen. Dafür gleichst du das Handy einmal mit dem Zollstock ab.", "Könnte ungenau sein"]];
    const card = (wall: boolean, g: Guide, title: string, text: string) => { const is = startWall === wall, b = h("button", { type: "button", class: `au-card${is ? " on" : ""}`, "data-from": wall ? "wand" : "geraet", "aria-pressed": String(is) }, guide(g), h("b", { text: title }), h("span", { text })); b.addEventListener("click", () => { startWall = wall; startDevice = wall && !hung.checked ? null : "aussengeraet"; paint(); }); return b; };
    const paint = () => {
      ways.replaceChildren(...WAYS.map(([id, g, title, text, tip]) => { const on = scaleBy === id, b = h("button", { type: "button", role: "radio", class: `au-way-b${on ? " on" : ""}${id === "fotos" ? " best" : ""}`, "data-way": id, "aria-checked": String(on) }, guide(g), h("b", { text: title }), h("em", { text: tip }), h("span", { text })); b.addEventListener("click", () => { scaleBy = id; localStorage.setItem(K_WAY, id); paint(); ways.querySelector<HTMLElement>(".on")?.focus(); }); return b; }));
      const tilt = scaleBy === "hoehe"; from_.hidden = scaleBy === "grob" || scaleBy === "fotos"; how.hidden = scaleBy === "fotos"; stay.hidden = scaleBy === "fotos"; if (!keepEye) { height.hidden = !tilt; cal.hidden = !tilt; }
      pick.replaceChildren(card(false, "geraet", "Am Außengerät", "Stell dich direkt ans Gerät."), card(true, "punkt", "An der Wand", "Stell dich gerade davor."));
      hang.hidden = !startWall; go.textContent = scaleBy === "fotos" ? "Los geht es" : scaleBy === "grob" ? "Ich stehe im Raum" : scaleBy === "wand" ? "Ich sehe die ganze Wand" : startWall ? "Ich stehe vor der Wand" : "Ich stehe am Außengerät";
    };
    const more_ = from && !begunAny(s) ? h("button", { type: "button", class: `au-b${from.straight ? " primary" : ""}`, id: "au-onward" }, `An „${from.name}“ weitermessen`) : null;
    const set = calibrated(), cal = h("div", { class: "au-cal" }, guide("band"), h("div", {}, h("b", { text: set ? "Handy ist abgeglichen ✓" : "Leg einen Zollstock bereit" }), h("p", { class: "au-p", text: set ? "Das gilt für dieses Handy. Neu abgleichen nur, wenn du es anders hoch hältst oder die Maße nicht passen." : "Vor dem ersten Messen gleichst du dein Handy einmal damit ab. Das dauert nur kurz und macht die Maße genauer." }), ...(set ? [h("button", { type: "button", class: "au-b", id: "au-cal" }, "Neu abgleichen")] : [])));
    const keepEye = !!(more_ && from!.straight), height = h("div", { class: "au-height" }, guide("hoehe"), h("div", {}, eye.el, h("p", { class: "au-p", text: "Einmal vom Boden bis zum Handy messen. Danach merkt es sich das Handy. Beim Messen immer so halten." })));
    const from_ = h("div", { class: "au-from" }, h("p", { class: "au-q", text: "Wo fängt die Leitung an?" }), pick, hang), how = howTo(""), stay = h("p", { class: "au-p", text: "Du bleibst stehen und bewegst nur das Handy." }); paint();
    const howNow = () => how.replaceChildren(...howTo(scaleBy === "grob" ? "Stell dich etwa in die Mitte vom Raum. Alle Ecken sollten zu sehen sein, am Boden oder an der Decke." : scaleBy === "wand" ? "Stell dich so vor die Wand, dass du sie ganz siehst." : "Bleib dort stehen, wo die Leitung anfängt.").children); howNow(); ways.addEventListener("click", howNow);
    const x = h("button", { type: "button", class: "au-x", "aria-label": "Schließen" }, "✕"); x.addEventListener("click", shut);
    const area = h("button", { type: "button", class: "au-area", id: "au-area", "aria-label": "Bereich Klima, ändern" }, tradeIcon("klima"), h("b", { text: "Klima" }), h("span", { text: "Bereich ändern" })); area.addEventListener("click", () => chooseTrade());
    shared_ = !!host.together?.on; tint();
    const together = h("button", { type: "button", class: "au-area au-area-all", id: "au-together" }, icon("people", 26), h("b", { text: "Gemeinsam" }), h("span", { text: "Link zeigen" })); together.addEventListener("click", roomStep);
    introBox.replaceChildren(h("header", {}, h("h2", { text: "Maß nehmen mit Kamera" }), x), ...(host.resume?.straight ? [] : [area]), ...(host.together?.on ? [together] : []), ...(problem ? [h("p", { class: "au-warn", id: "au-problem", text: problem })] : []),
      ...(more_ && from!.straight ? [h("p", { class: "au-p", text: "Du zeigst der Kamera zuerst eine Stelle, die schon im Plan ist. Von dort geht es weiter." })] : [h("p", { class: "au-q", text: "Wie soll der Maßstab stimmen?" }), ways, from_]),
      height, how, mode,
      ...(more_ && from!.straight ? [row(more_)] : [row(go), ...(more_ ? [row(more_)] : []), ...(old ? [row(cont)] : [])]), cal, stay, h("p", { class: "au-p", text: "Das Kamerabild bleibt auf deinem Handy. Es wird nicht gespeichert und nicht verschickt." }));
    if (!introBox.isConnected) root.append(introBox);
    const tell = (t: string) => { mode.textContent = t; mode.hidden = false; };
    const make = (resume = false): Tracker | null => {
      if (given) return given;
      const cm = Number(eye.i.value.replace(",", ".")), ask = keepEye || resume || scaleBy === "hoehe";
      if (!ask) { calEye = cm >= 50 && cm <= 250 ? cm * 10 : EYE_GUESS; return new TiltTracker(calEye, tiltNow()); }
      if (!(cm >= 50 && cm <= 250)) { height.hidden = false; tell("Bitte eintragen, wie hoch du das Handy hältst (50 bis 250 cm)."); eye.i.focus(); return null; }
      localStorage.setItem(K_EYE, eye.i.value); calEye = cm * 10; return new TiltTracker(calEye, tiltNow());
    };
    more_?.addEventListener("click", () => { if (from!.walled && host.walls) { shut(); host.walls(); return; } const t = make(); if (!t) return; void begin(t, true, () => { onward = true; s = structuredClone(from!.survey); undoStack = []; frame = FRAME0; }); });
    cal.querySelector("button")?.addEventListener("click", () => { const t = make(); if (t) void begin(t, false, null); });
    go.addEventListener("click", () => { if (scaleBy === "fotos") { byWalls(); return; } const t = make(); if (!t) return; void begin(t, false, () => { onward = false; s = emptySurvey(scaleBy === "grob" ? "Raum 1" : undefined); undoStack = []; frame = FRAME0; }); });
    cont.addEventListener("click", () => { if (old && host.walls && shapes(old).some((x) => x.pts.length > 1)) { try { localStorage.removeItem(KEY); } catch { /* egal */ } shut(); host.finish(old, "plan"); host.walls(); return; } const t = make(true); if (!t || !old) return; void begin(t, true, () => { s = old; undoStack = []; frame = FRAME0; }); });
    if (!given && !navigator.mediaDevices?.getUserMedia) { tell("Hier ist keine Kamera verfügbar."); go.disabled = scaleBy !== "fotos"; cont.disabled = true; }
  }
  /** Wand für Wand: ohne Nachführen beim Drehen, jedes Foto gilt für sich */
  function byWalls(): void {
    const share_ = (x: Survey) => { x.sheet = s.sheet; x.yaw = s.yaw; const on = host.progress?.(structuredClone(x)); if (on) { s.sheet = x.sheet = on.sheet; s.yaw = x.yaw = on.yaw; } };
    s = emptySurvey("Raum 1"); walls_ = openWalls({ box: introBox, close: () => { host.drop?.(); shut(); }, back: () => { host.drop?.(); s = emptySurvey("Raum 1"); walls_ = null; introBox.className = "au-start"; intro(); introBox.scrollTop = 0; }, share: share_, done: (x, then) => { x.sheet = s.sheet; x.yaw = s.yaw; shut(); host.finish(x, then); }, ...(host.walls ? { go: (x: Survey) => { x.sheet = s.sheet; x.yaw = s.yaw; shut(); host.finish(x, "plan"); host.walls!(); } } : {}) });
  }
  // Wer im Plan auf „Weiter messen“ tippt, hat den Bereich schon
  if (plan || host.resume?.straight) intro(); else chooseTrade();
  return { get survey() { return s; }, get phase() { return phase.k; }, get stand() { return phase.k === "stand" ? phase.want.slice(phase.got.length).map((c) => c.p) : null; }, get spots() { const x = s.shapes?.at(-1), c = tracker?.camera(); return x && c ? x.pts.map((p) => { const q = scene?.spot(p, c, viewW, viewH); return q ? { x: q.x - viewW / 2, y: q.y - viewH / 2 } : null; }) : []; }, get frame() { return frame; }, get cam() { return tracker?.camera() ?? null; }, get dots() { const c = tracker?.camera(); return c ? plansCorners().flatMap((p) => { const q = scene?.spot(p, c, viewW, viewH); return q ? [{ p, ...q }] : []; }) : []; }, close: shut, root } as AufmassHandle;
}
