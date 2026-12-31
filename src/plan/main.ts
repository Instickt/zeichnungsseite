import "../partner/early";
import "../pruefen";
import "../dragPopups";
import "../ribbonFit";
/**
 * Leitungs- und Fotoplanung – Einstieg.
 * Schritt 1/2: Bereiche, Projektdaten, Blätter, Hallenplan/Foto als Hintergrund,
 * Maßstab über bekanntes Maß oder Planmaßstab (PDF), Messen, Raster, Rückgängig.
 */
import { withoutLink } from "./customerPage";
import { setupShare } from "../share";
import { appHere } from "./appLink";
import { programAccount } from "../shop/cart";
import { samePlan } from "./liveDoc";
import { setupPlanApp } from "./planApp";
import { loadRights, onRights, rights } from "./appRights";
import { resetHelp } from "../guide";
import "../style.css";
import "./plan.css";
import "../klima/tools.css";
import { setupToolBox } from "../klima/toolBox";
import { BOXES, saveSizes, sized, sizes } from "../klima/presets";
import "../bkb.css";
import { applyIcons, icon } from "../icons";
import { propertiesHeader, setupCommandSearch, setupRibbon } from "../ribbon";
import { PlanBrowser } from "./planBrowser";
import { setupPanelToggle, setupViewBar } from "../layout";
import { RecentList } from "../recent";
import { DrawingCanvas, svgEl, type ToolHandler } from "../canvas";
import { dist, snapToGrid } from "../geometry";
import type { Point } from "../viewport";
import { ACCEPT_PLAN, loadPlanFile, type LoadedImage } from "./background";
import { PlanEditor } from "./editor";
import { PLAN_UNIT_MM, emptyPlanProject, makePage, newId, todayIso, LAYER_IDS, LAYER_LABEL, layerOf, type Device, type DeviceKind, type DevicePart, type Duct, type Note, type Pipe, type FittingKind, type Medium, type MeasureLine, type PipeKind, type PlanElement, type PlanPage, type PlanProject, type PlanUnit } from "./model";
import { setupSaveReminder } from "../saveReminder";
import { jumpPending } from "../commandJump";
import { reviewing } from "../pruefen/zugang";
import { setupStartChoice } from "./startChoice";
import { clipButton, clipsFor } from "../videos/videos";
import { packPart, pageAssets } from "./ownPart";
import { autosavePlan, loadAutosavePlan, parsePlan, planFilename, serializePlan } from "./storage";
import { formatPlanLength, formatPlanNumber, parsePlanLength } from "./units";
import { planIssues } from "./issues";
import { AIR_MEDIA, DEVICE_KIND, HEAT_DEVICES, placeholderDevice, FITTING_KIND, MEDIUM, PIPE_KIND, legendEntries, type LegendEntry, makeDevice, makeNote, nextDeviceLabel, distToPolyline, distToSeg, ductPlanWidth, ductPlaceholder, handlesOf, mapElement, makeDuct, makeFitting, makePipe, makePipeFitting, polylineLength, scaleElement, setHandle, translateElement, twinOf } from "./elements";
import { elementSection } from "./props";
import { computeBom } from "./bom";
import { partner } from "../partner/config";
import { modelKind, type Article } from "../partner/config";
import { modelTiles, useModel } from "../partner/models";
import { applyH, cornersFromEdges, imageDataToUrl, invert, loadImageData, planRectify, rotationPlan, straightenAngle, warpImage, type Mat3 } from "./photo";
import { diffPages, diffText, freezeRevision, nextRevisionName, projectAtRevision } from "./revisions";
import "../klima/klima.css";
import { setupStand } from "./standUi";
import { firmWalls, gapInto, intoPage, intoSite, siteOf, standStorey, storeysOf } from "../aufmass/site";
import { NEEDS_SCALE, buildScaleGuide } from "./scaleGuide";
import { ASSISTANT_DISCLAIMER, assistantFindings, nextStep, type Finding, type FindingLevel } from "./assistant";
import { DEVICE_AREAS, PIPE_AREAS, TOOL_AREAS, area, belongs, elementAreas, inArea, offers } from "./areas";
import { mountAreas } from "./areaUi";
import { drawMany, isMany, wallMap } from "./drawMany";
import { deviceGlyph, deviceScreenSize, drawElement, drawHandles, drawRoofs, fittingScale, type DrawCtx } from "./draw";
import { floorEnds, floorOf, linkFloors, neighbours, storeyName, syncFloors } from "./floors";
import { activeLevel, endTaken, freePorts, portMarker, groundLevel, hasLevels, levelBackground, levelById, levelsOf, looseEnds, onLevel, sameLineKind, type FreePort, type Line, type LooseEnd, levelOfElement } from "./levels";
import { drawFittingPorts, drawLevelMarks } from "./levelDraw";
import { connectMessage, connectReport } from "./connect";
import { setupLevelsUi } from "./levelsUi";
import { growOutdoor } from "./trunk";
import { addCompanions, markTwins, setupMouseMenu } from "./mouseMenu";
import { setupBuildingUi } from "./buildingUi";
import { isCut } from "./detectArea";
import { setupDetectUi } from "./detectUi";
import { tiltAt } from "./tilt";
import { setupTilt } from "./tiltUi";
import { setupSketch } from "./sketchUi";
import { setupHeatSketch } from "../heizung/sketchUi";
import { slopesOf } from "./roof";
import { setupRoof } from "./roofUi";
import { setupSmart, type StrokeEnd } from "./smartUi";
import { LIVE, liveOn } from "../live/config";
import type { LivePlan } from "./livePlan";
import { drawMark } from "./liveMark";
import { lazyView3d } from "./lazy3d";
import { whenIdle } from "../idle";
import { lazyDialog } from "./lazyDialog";
import { setupNetUi } from "./netUi";
import { drawNet, drawPasses, tidyLabels } from "./netDraw";
import { applyLinks, captureLinks, deviceAccepts, endPoint, familyOf, lineFam, nearestOn, networkOf, type EndRef, type Links } from "./network";
import { dragRectCorner, pointInPolygon, reattachOpening, snapToWall, wallBodies } from "./building";
import { LANE_MM, lineShape } from "./runs3d";
import { alignToWalls, passesOf, trackWall, type WallBody } from "./wallTrack";
import "../mobile/shell";
import { drawCables, drawDims, drawGhosts, drawRooms, drawTags, elState, elView } from "../elektro/draw";
import { lazyButton, lazyPart } from "./lazyPart";
import { resnap } from "../elektro/place";
import { ElTool, RoomTool, type ToolEnv } from "../elektro/tool";
import type { Dev } from "../elektro/model";
import { countVisit } from "../live/visits";
import { checkFresh, onSave } from "../fresh";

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

/* ---------------- Grundaufbau ---------------- */
const editor = new PlanEditor(emptyPlanProject());
editor.tidy = syncFloors;
/** Gemeinsam bearbeiten (Live-Raum), wird am Ende eingerichtet */
let live: LivePlan | null = null;
/** Kamera offen: Der Plan darunter ist verdeckt und wird erst beim Schließen neu gezeichnet, sonst ruckelt das Kamerabild */
let measuring = false, want3d = false;
/** Kamera wartet im Hintergrund (Zwischenblick): Blatt, Stand beim Verlassen und der Weg zurück */
let away: { page: string; was: string; back(): void; end(): void } | null = null;
/** zuletzt gesehene Aufmaße im gemeinsamen Raum (für den Hinweis „wird gerade gemessen“) */
let seenRoom: unknown = null, seenSurveys = new Map<string, string>(), watchTimer = 0, watchOff = "";
/** Im Team der Betriebs-App: darf nur ansehen. Im gemeinsamen Raum gelten die Regeln vom Raum. */
const teamLocked = (): boolean => { const r = rights(); return !!r && r.plan !== "bearbeiten" && !live?.session; };
const viewOnly = (): boolean => !!live?.readOnly || teamLocked();
const canvas = new DrawingCanvas($("pl-canvas-host"));
canvas.viewport.minScale = 0.0005;
canvas.viewport.maxScale = 400;
const bgLayer = svgEl("g", { class: "layer-background" });
canvas.svg.insertBefore(bgLayer, canvas.gridLayer);
const bgImage = svgEl("image", { preserveAspectRatio: "none" });
bgLayer.append(bgImage);
let shownAsset = "";

/** Früher eigener Bereich „Fotoplanung“; jetzt ist alles in der Leitungsplanung. Alte Links mit #foto öffnen ein Fotoblatt. */
const wantsPhoto = (): boolean => location.hash === "#foto";
const toast = (text: string, kind: "info" | "error" = "info") => {
  const t = $("toast");
  t.textContent = text;
  t.className = "toast" + (kind === "error" ? " error" : "");
  t.hidden = false;
  clearTimeout((toast as unknown as { timer?: number }).timer);
  (toast as unknown as { timer?: number }).timer = window.setTimeout(() => (t.hidden = true), 4500);
};

/** Welt-Einheiten: mm mit Maßstab, sonst Bildpunkte. */
const k = (page: PlanPage) => page.calibration?.mmPerPx ?? 1;
const unit = () => editor.project.unit;

/* ---------------- Fang ---------------- */
const opts = { snap: true, angle: true };
function gridStepWorld(): number {
  const page = editor.page;
  canvas.gridUnitMm = page.calibration ? PLAN_UNIT_MM[unit()] : 1;
  return canvas.currentGridStep();
}
/** raster = false: nur an vorhandenen Punkten einrasten. So bleibt genau, was man im Bild antippt. */
function snapPoint(p: Point, ignore?: Point, raster = true): Point {
  if (!opts.snap) return p;
  const r = 10 / canvas.viewport.scale;
  for (const e of editor.page.elements) {
    if (!visible(e)) continue;
    for (const q of handlesOf(e)) if (q !== ignore && dist(q, p) < r) return { ...q };
  }
  return raster ? snapToGrid(p, gridStepWorld()) : p;
}
/** Winkelfang: Richtung auf 15°-Schritte, Länge bleibt. */
function snapAngle(from: Point, p: Point): Point {
  if (!opts.angle) return p;
  const d = dist(from, p);
  if (d === 0) return p;
  const a = Math.atan2(p.y - from.y, p.x - from.x);
  const step = Math.PI / 12;
  const s = Math.round(a / step) * step;
  return { x: from.x + Math.cos(s) * d, y: from.y + Math.sin(s) * d };
}

/* ---------- Fang für Leitungen: Gerät, Formteil, Leitungsende, Abzweig ---------- */
interface LineSnap { p: Point; /** Klartext am Fangpunkt */ text: string; /** false = hier entsteht keine Verbindung */ ok: boolean; kind: "device" | "port" | "end" | "branch" | "other" | "wall" | "pass"; device?: Device; line?: Line }
type LineFam = { pipe: PipeKind } | { duct: Medium };
const famKey = (f: LineFam): string => ("pipe" in f ? `rohr|${f.pipe}` : f.duct === "kabel" ? "kabelkanal" : `luft|${f.duct}`);
const famName = (f: LineFam): string => ("pipe" in f ? PIPE_KIND[f.pipe].label : MEDIUM[f.duct].label);
/** Finger brauchen einen größeren Fangbereich als die Maus */
const snapRadius = (): number => (document.documentElement.classList.contains("m") ? 24 : 14) / canvas.viewport.scale;
/**
 * Fangpunkt für einen Leitungspunkt. Verbunden wird nur, was zusammenpasst (gleiche Leitungsart, Gerät mit passendem
 * Anschluss). `last` = vorheriger Punkt: Abzweige treffen die andere Leitung dann im eingestellten Winkel.
 */
function snapLine(w: Point, fam: LineFam, last: Point | null, ignore?: Set<string>): LineSnap | null {
  if (!opts.snap) return null;
  const page = editor.page, r = snapRadius(), key = famKey(fam);
  const dev = deviceAt(w);
  if (dev) return deviceAccepts(dev.kind, fam) ? { p: { ...dev.at }, text: `Anschluss an ${dev.label || DEVICE_KIND[dev.kind].label}`, ok: true, kind: "device", device: dev } : { p: w, text: `${dev.label || "Das Gerät"} hat keinen Anschluss für ${famName(fam)}`, ok: false, kind: "other" };
  let best: LineSnap | null = null, bd = r;
  for (const fp of freePorts(page, activeLevel(page).id)) {
    const f = fp.fitting;
    if ((f.pipeKind ? `rohr|${f.pipeKind}` : f.medium === "kabel" ? "kabelkanal" : `luft|${f.medium}`) !== key) continue;
    const d = Math.min(dist(portMarker(fp, canvas.viewport.scale), w), dist(fp.port.point, w));
    if (d < bd) { bd = d; best = { p: { ...fp.port.point }, text: `Abgang: ${f.label || FITTING_KIND[f.kind]}`, ok: true, kind: "port" }; }
  }
  if (best) return best;
  const lines = page.elements.filter((e): e is Line => (e.type === "pipe" || e.type === "duct") && visible(e) && !ignore?.has(e.id));
  const name = (l: Line) => l.label || networkOf(page).systemOf.get(l.id)?.name || (l.type === "pipe" ? PIPE_KIND[l.kind].short : MEDIUM[l.medium].short);
  for (const l of lines) if (familyOf(l) === key) for (const atStart of [true, false]) {
    const p = endPoint(l, atStart), d = dist(p, w);
    if (d < bd) { bd = d; best = { p: { ...p }, text: `Weiter an ${name(l)}`, ok: true, kind: "end", line: l }; }
  }
  if (best) return best;
  for (const l of lines) if (familyOf(l) === key) {
    const q = nearestOn(w, l.points);
    if (q.dist >= bd) continue;
    let p = q.at;
    if (last && opts.angle) {
      // Schnitt der gerasteten Richtung mit der anderen Leitung: der Abzweig sitzt genau im Winkel
      const s = snapAngle(last, w), a = l.points[q.seg], b = l.points[q.seg + 1];
      const ux = s.x - last.x, uy = s.y - last.y, vx = b.x - a.x, vy = b.y - a.y, den = ux * vy - uy * vx;
      if (Math.abs(den) > 1e-6 * Math.hypot(ux, uy) * Math.hypot(vx, vy)) {
        const t = ((a.x - last.x) * uy - (a.y - last.y) * ux) / den, x = { x: a.x + vx * t, y: a.y + vy * t };
        if (t >= 0 && t <= 1 && dist(x, w) < r * 2) p = x;
      }
    }
    bd = q.dist;
    best = { p: { ...p }, text: `Abzweig an ${name(l)}`, ok: true, kind: "branch", line: l };
  }
  if (best) return best;
  // andere Leitungsart unter dem Punkt: sagen, dass hier nichts verbunden wird
  for (const l of lines) for (const p of [endPoint(l, true), endPoint(l, false)]) if (dist(p, w) < r * 0.7) return { p: w, text: `${name(l)}: andere Leitungsart, keine Verbindung`, ok: false, kind: "other" };
  return null;
}
/* ---------- Leitung an der Wand entlang ---------- */
/** Wände in Höhe der Leitung; ohne eigene Höhe zählt die Ebene, auf der gezeichnet wird */
function wallsFor(l?: Line): WallBody[] {
  const page = editor.page, lv = l ? levelOfElement(page, l) : activeLevel(page);
  if (!page.calibration || !page.layers.gebaeude?.visible || (l?.type === "pipe" && l.kind === "fussboden")) return [];
  return wallBodies(page, (l && (l.heights.start ?? l.heights.end)) ?? lv.height + 5, lv.id);
}
/** Abstand der Leitungsachse von der Wand: Leitung samt Begleitleitungen liegt davor, dazu etwas Luft für die Schellen */
function wallGap(l: Line): number {
  const lanes = l.bundle ? Math.max(0, ...editor.page.elements.map((x) => ((x.type === "pipe" || x.type === "duct") && x.bundle === l.bundle ? Math.abs(x.lane ?? 0) : 0))) : 0;
  const own = lineShape(l).w / 2 + 20 + lanes * LANE_MM;
  // neben einer Klimaleitung laufen fast immer Kondensat und Strom mit
  return l.type === "pipe" && l.kind.startsWith("kaelte") ? Math.max(own, 90) : own;
}
/** höchstens 30 cm, auch wenn der Plan weit weg ist */
const wallReach = (): number => Math.min(snapRadius(), 300);
function snapWall(w: Point, last: Point | null, walls: WallBody[], clear: number): LineSnap | null {
  if (!opts.snap || !walls.length) return null;
  const t = trackWall(walls, w, last, { clear, reach: wallReach(), base: snapToGrid(w, gridStepWorld()), turned: last && opts.angle ? snapAngle(last, w) : undefined });
  return t && { p: t.p, text: t.corner ? "An der Wand, in der Ecke" : "An der Wand entlang", ok: true, kind: "wall" };
}
/** Das Stück bis hierher geht durch eine Wand: beim Zeichnen gleich sagen */
function passHint(last: Point | null, p: Point, walls: WallBody[]): LineSnap | null {
  if (!last || !walls.length) return null;
  const n = passesOf(walls, [last, p], (x) => { const q = { x: last.x + (p.x - last.x) * x.t, y: last.y + (p.y - last.y) * x.t }; return !walls[x.wall].holes.some((o) => pointInPolygon(q, o)); }).through.length;
  return n ? { p, text: n === 1 ? "Wanddurchbruch" : `${n} Wanddurchbrüche`, ok: false, kind: "pass" } : null;
}
function drawLineSnap(g: SVGGElement, s: LineSnap | null): void {
  if (!s) return;
  const P = canvas.viewport.toScreen(s.p), col = s.ok ? "#2e7d32" : "#b26a00", W = s.text.length * 7.4 + 18;
  const x = P.x + 18 + W > canvas.viewport.width ? P.x - 18 - W : P.x + 18, y = Math.max(4, P.y - 40);
  const grp = svgEl("g", { class: `pl-snap pl-snap-${s.kind}`, "pointer-events": "none" });
  if (s.ok) grp.append(svgEl("circle", { cx: P.x, cy: P.y, r: 11, fill: "none", stroke: "#fff", "stroke-width": 6 }), svgEl("circle", { cx: P.x, cy: P.y, r: 11, fill: "none", stroke: col, "stroke-width": 3 }));
  grp.append(svgEl("rect", { x, y, width: W, height: 23, rx: 6, fill: col }));
  const t = svgEl("text", { x: x + 8, y: y + 16, style: "font:600 12.5px system-ui,sans-serif;fill:#fff" });
  t.textContent = s.text;
  grp.append(t);
  g.append(grp);
}

/* ---------------- Werkzeuge ---------------- */
type ToolId = "select" | "measure" | "calibrate" | "pipe" | "duct" | "cable" | "fitting" | "device" | "note" | "straighten" | "rect4" | "rectEdges" | "building" | "detect" | "edev" | "elroom" | "stand" | "smart" | "sketch" | "roof" | "heat";
interface PlanTool extends ToolHandler { hint: string; overlay(g: SVGGElement): void }

/** Kunde aus der Betriebs-App, dem dieser Plan zugeordnet ist (leer = keiner) */
let planCustomer = (): string => "";
/** Fenster des Bereichs Elektro erst laden, wenn man dort arbeitet */
let loadElectro: () => void = () => {};
let pendingCalibration: { a: Point; b: Point } | null = null;

class LineDrawTool implements PlanTool {
  private a: Point | null = null;
  private b: Point | null = null;
  /** wo Maus oder Finger gerade gedrückt sind */
  private down: Point | null = null;
  /** Anfang nur angetippt: das nächste Antippen setzt das Ende */
  private waiting = false;
  /** free: der Strich folgt einer Kante im Bild, Raster und Winkelfang würden ihn verfälschen. „raster“: nur das Raster ist aus. */
  constructor(public hint: string, private done: (a: Point, b: Point) => void, private free: () => boolean | "raster" = () => false) {}
  onDown(w: Point): void {
    this.down = snapPoint(w, undefined, !this.free());
    if (this.waiting) this.onMove(w);
    else { this.a = this.down; this.b = this.a; }
  }
  onMove(w: Point): void {
    if (!this.a) return;
    const free = this.free();
    let p = snapPoint(w, undefined, !free);
    // nach einem Antippen doch gezogen: dann gilt die gezogene Strecke
    if (this.waiting && this.down && dist(this.down, p) * canvas.viewport.scale >= 6) { this.a = this.down; this.waiting = false; }
    if (opts.angle && free !== true) p = snapAngle(this.a, p);
    this.b = p;
    renderOver();
  }
  onUp(w: Point): void {
    if (!this.a || !this.down) return;
    this.onMove(w);
    this.down = null;
    const a = this.a, b = this.b!;
    if (dist(a, b) * canvas.viewport.scale < 6) { this.waiting = true; this.b = a; render(); return; }
    this.reset();
    this.done(a, b);
  }
  reset(): void { this.a = this.b = this.down = null; this.waiting = false; }
  onCancel(): void { this.reset(); render(); }
  overlay(g: SVGGElement): void {
    if (!this.a || !this.b) return;
    const A = canvas.viewport.toScreen(this.a), B = canvas.viewport.toScreen(this.b);
    if (this.waiting) g.append(svgEl("circle", { cx: A.x, cy: A.y, r: 4, class: "preview-line" }));
    if (Math.hypot(B.x - A.x, B.y - A.y) < 1) return;
    g.append(svgEl("line", { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: "preview-line" }));
    const t = svgEl("text", { x: (A.x + B.x) / 2 + 8, y: (A.y + B.y) / 2 - 8, class: "pl-live-label" });
    t.textContent = formatPlanLength(dist(this.a, this.b), editor.page, unit());
    g.append(t);
  }
}

/** Finger hat die Ansicht verschoben: das Loslassen ist dann kein Antippen */
let panned = false;
/** Elektro-Bauteil, das gerade gezogen wird (mit Abständen zu den Ecken) */
let elDrag: string | null = null;
function moveEl(el: Extract<PlanElement, { type: "edev" }>, w: Point): void { const v = elView(editor.page); if (v) resnap(v.site, el, w); elDrag = el.id; }

/** steht schon in planung.html, damit man ihn liest, während das Programm noch lädt */
const START_HINT = document.querySelector(`#pl-hint .hint-${document.documentElement.classList.contains("m") ? "touch" : "pc"}`)?.textContent ?? "";
class SelectTool implements PlanTool {
  hint = START_HINT;
  /** angetipptes freies Ende einer anderen Ebene: beim Loslassen dort weiterzeichnen */
  private loose: LooseEnd | null = null;
  private port: FreePort | null = null;
  /** Verbindungen vor dem Ziehen (Angeschlossenes geht mit) */
  private links: Links | null = null;
  /** gezogene Leitungsenden: das gewählte und die gleich verlaufenden im Leitungspaket */
  private ends: EndRef[] = [];
  private snap: LineSnap | null = null;
  /** Versatz, mit dem die verschobene Leitung gerade neben der Wand liegt */
  private nudge: Point = { x: 0, y: 0 };
  private hold(): void { this.links = captureLinks(editor.page); this.ends = []; this.snap = null; this.nudge = { x: 0, y: 0 }; }
  /** Leitungen im selben Paket mit gleicher Bahn */
  private siblings(l: Line): Line[] { const p = JSON.stringify(l.points); return l.bundle ? editor.page.elements.filter((e): e is Line => (e.type === "pipe" || e.type === "duct") && e.id !== l.id && e.bundle === l.bundle && JSON.stringify(e.points) === p && !locked(e)) : []; }
  private pack: string[] = [];
  private drag:
    | { id: string; end: number | null; last: Point; moved: boolean }
    | { ids: string[]; last: Point; moved: boolean }
    | { pan: Point }
    | { bg: Point; moved: boolean }
    | { box: Point; to: Point; add: boolean }
    | null = null;
  onDown(w: Point, ev: PointerEvent): void {
    panned = false;
    const r = (ev.pointerType === "touch" ? 20 : 10) / canvas.viewport.scale;
    const add = ev.ctrlKey || ev.metaKey;
    if (!add && stand.tap(w)) { this.drag = { pan: canvas.viewport.toScreen(w) }; return; }
    const sel = editor.findElement(editor.selection);
    if (!add && sel && !locked(sel) && !editor.multi.length && !viewOnly()) {
      const hs = handlesOf(sel);
      // nächstgelegener Griff (bei schmalen Wänden liegen zwei Ecken dicht beieinander)
      let end = -1;
      hs.forEach((q, i) => { if (dist(q, w) <= r && (end < 0 || dist(q, w) < dist(hs[end], w))) end = i; });
      if (end >= 0) {
        editor.beginLive();
        this.hold();
        this.pack = [];
        if (sel.type === "pipe" || sel.type === "duct") {
          const sib = this.siblings(sel);
          this.pack = sib.map((x) => x.id);
          if (end === 0 || end === sel.points.length - 1) this.ends = [sel, ...sib].map((x) => ({ id: x.id, atStart: end === 0 }));
        }
        this.drag = { id: sel.id, end, last: w, moved: false };
        return;
      }
    }
    const le = !add && !viewOnly() ? looseEndAt(w) : null;
    if (le) { this.loose = le; return; }
    const fp = !add && !viewOnly() ? portAt(w) : null;
    if (fp) { this.port = fp; return; }
    const hit = hitTest(w, r);
    if (hit) {
      if (add) { editor.toggle(hit); return; }
      // Mehrfachauswahl: Ziehen an einem ausgewählten Element verschiebt alle
      if (!viewOnly() && editor.multi.length && editor.multi.includes(hit)) {
        const ids = editor.multi.filter((id) => { const e = editor.findElement(id); return e && !locked(e); });
        editor.beginLive();
        this.hold();
        this.drag = { ids, last: snapPoint(w), moved: false };
        return;
      }
      editor.select(hit);
      if (viewOnly() || locked(editor.findElement(hit)!)) { this.drag = { pan: canvas.viewport.toScreen(w) }; return; }
      editor.beginLive();
      this.hold();
      const el = editor.findElement(hit)!;
      this.pack = el.type === "pipe" || el.type === "duct" ? this.siblings(el).map((x) => x.id) : [];
      this.drag = { id: hit, end: null, last: snapPoint(w), moved: false };
      return;
    }
    // freie Fläche: mit der Maus Rahmen aufziehen, mit dem Finger Ansicht verschieben
    if (ev.pointerType !== "touch") {
      if (!add) editor.select(null);
      this.drag = { box: w, to: w, add };
      return;
    }
    editor.select(null);
    const bg = curBg()?.bg;
    if (bg && !bg.locked && !viewOnly() && insideBackground(w)) {
      editor.beginLive();
      this.drag = { bg: w, moved: false };
      return;
    }
    this.drag = { pan: canvas.viewport.toScreen(w) };
  }
  onMove(w: Point): void {
    const d = this.drag;
    if (!d) return;
    if ("box" in d) { d.to = w; renderOver(); return; }
    if ("pan" in d) {
      const s = canvas.viewport.toScreen(w);
      if (Math.hypot(s.x - d.pan.x, s.y - d.pan.y) > 2) panned = true;
      canvas.viewport.panBy(s.x - d.pan.x, s.y - d.pan.y);
      d.pan = s;
      canvas.glide();
      return;
    }
    if ("bg" in d) {
      const bg = curBg()!.bg;
      const dx = w.x - d.bg.x, dy = w.y - d.bg.y;
      bg.x = (bg.x ?? 0) + dx;
      bg.y = (bg.y ?? 0) + dy;
      d.bg = w;
      d.moved = true;
      render();
      return;
    }
    if ("ids" in d) {
      const p = snapPoint(w);
      const dx = p.x - d.last.x, dy = p.y - d.last.y;
      if (dx === 0 && dy === 0) return;
      const set = new Set(d.ids);
      for (const id of d.ids) {
        const el = editor.findElement(id);
        if (!el) continue;
        translateElement(el, dx, dy);
        if (el.type === "wall") moveWallOpenings(editor.page, el.id, dx, dy, set);
      }
      // Angeschlossenes geht mit: Leitungen am Gerät, Abzweige, Formteile
      if (this.links) applyLinks(editor.page, this.links, set, [], locked);
      d.last = p;
      d.moved = true;
      editor.notify();
      return;
    }
    const el = editor.findElement(d.id);
    if (!el) return;
    if (d.end !== null) {
      const hs = handlesOf(el);
      const cur = hs[d.end];
      const nb = hs[d.end - 1] ?? hs[d.end + 1];
      let p = snapPoint(w, cur);
      const lineEnd = (el.type === "pipe" || el.type === "duct") && (d.end === 0 || d.end === hs.length - 1);
      this.snap = lineEnd ? snapLine(w, lineFam(el as Line), nb ?? null, new Set([el.id, ...this.pack, ...this.attached(el as Line, d.end === 0)])) : null;
      if (this.snap?.ok) p = this.snap.p;
      else {
        const line = el.type === "pipe" || el.type === "duct" ? el : null, after = hs[d.end + 1];
        const walls = line && !this.snap ? wallsFor(line) : [], wall = line && walls.length ? snapWall(w, nb ?? null, walls, wallGap(line)) ?? (after && after !== nb ? snapWall(w, after, walls, wallGap(line)) : null) : null;
        if (wall) { this.snap = wall; p = wall.p; }
        else if (opts.angle && nb && (line || el.type === "measure")) p = snapAngle(nb, p);
        if (line && !this.snap) this.snap = passHint(nb ?? null, p, walls) ?? (after && after !== nb ? passHint(after, p, walls) : null);
      }
      if ((el.type === "wall" || el.type === "ceiling") && el.shape === "round" && d.end === 0) {
        // runde Form: Mitte verschiebt das Ganze, Randpunkt ändert die Größe
        const dx = p.x - el.points[0].x, dy = p.y - el.points[0].y;
        translateElement(el, dx, dy);
        if (el.type === "wall") moveWallOpenings(editor.page, el.id, dx, dy);
      } else if ((el.type === "wall" || el.type === "ceiling") && el.shape === "rect" && el.points.length === 4) {
        // Rechteck bleibt rechteckig: Ecke ziehen ändert Breite und Länge
        el.points = dragRectCorner(el.points, d.end, p);
      } else if (el.type === "edev") moveEl(el, w);
      else setHandle(el, d.end, p);
      if (el.type === "pipe" || el.type === "duct") for (const id of this.pack) { const x = editor.findElement(id); if (x?.type === "pipe" || x?.type === "duct") x.points = el.points.map((q) => ({ ...q })); }
      if (el.type === "wall") refitOpenings(editor.page, el.id);
      if (el.type === "opening") { const wl = editor.page.elements.find((x) => x.type === "wall" && x.id === el.wallId); if (wl?.type === "wall") reattachOpening(el, wl); }
    } else if (el.type === "edev") moveEl(el, w);
    else {
      const p = snapPoint(w);
      const dx = p.x - d.last.x, dy = p.y - d.last.y;
      if (dx === 0 && dy === 0) return;
      let mx = dx, my = dy;
      this.snap = null;
      if (el.type === "pipe" || el.type === "duct") {
        // frei verschieben, dann neben die Wand rücken (den letzten Rückversatz dabei wieder herausnehmen)
        const old = this.nudge, walls = opts.snap ? wallsFor(el) : [], free = el.points.map((q) => ({ x: q.x + dx - old.x, y: q.y + dy - old.y }));
        this.nudge = walls.length ? alignToWalls(walls, free, { clear: wallGap(el), reach: wallReach() }) : { x: 0, y: 0 };
        mx += this.nudge.x - old.x; my += this.nudge.y - old.y;
        if (this.nudge.x || this.nudge.y) this.snap = { p: { x: w.x + this.nudge.x, y: w.y + this.nudge.y }, text: "An der Wand entlang", ok: true, kind: "wall" };
      }
      translateElement(el, mx, my);
      for (const id of this.pack) { const x = editor.findElement(id); if (x) translateElement(x, mx, my); }
      if (el.type === "wall") moveWallOpenings(editor.page, el.id, dx, dy);
      if (el.type === "opening") { const wl = editor.page.elements.find((x) => x.type === "wall" && x.id === el.wallId); if (wl?.type === "wall") reattachOpening(el, wl); }
      d.last = p;
    }
    if (this.links) applyLinks(editor.page, this.links, new Set([d.id, ...this.pack]), this.ends, locked);
    d.moved = true;
    editor.notify();
  }
  /** Leitungen, die am gezogenen Ende schon hängen und mitgehen (dort nicht wieder fangen) */
  private attached(l: Line, atStart: boolean): string[] {
    const n = this.links?.nodes.find((x) => x.ends.some((r) => r.id === l.id && r.atStart === atStart));
    return n && !n.through.length ? n.ends.map((r) => r.id) : [];
  }
  /** Leitungsende losgelassen: am Gerät anschließen oder die alte Verbindung vergessen */
  private bindEnds(): void {
    for (const r of this.ends) {
      const l = editor.findElement(r.id);
      if (l?.type !== "pipe" && l?.type !== "duct") continue;
      const dev = deviceAt(endPoint(l, r.atStart)), id = dev && deviceAccepts(dev.kind, lineFam(l)) ? dev.id : null;
      if (r.atStart) { if (id || l.deviceId) l.deviceId = id; } else if (id || l.endDeviceId) l.endDeviceId = id;
    }
  }
  onUp(w: Point): void {
    if (this.port) {
      const fp = this.port;
      this.port = null;
      startFromPort(fp);
      return;
    }
    if (this.loose) {
      const le = this.loose;
      this.loose = null;
      const tid = lineToolKind(le.line);
      adoptTemplate(le.line);
      setTool(tid);
      (tools[tid] as PolylineTool).startFromEnd(le);
      toast(`Leitung aus ${le.level.name}: jetzt Punkte antippen und mit „Setzen“ abschließen.`);
      return;
    }
    const d = this.drag;
    this.drag = null;
    this.snap = null;
    floatAnchor = w;
    if (d && "id" in d && d.moved && d.end !== null) this.bindEnds();
    this.links = null;
    if (d && "id" in d && d.moved) elDrag = null;
    // Übersicht „Leitungsnetz“ offen: angetippte Kreuzung, Formteil oder Durchbruch zeigen
    const px = d && "box" in d ? Math.hypot(d.to.x - d.box.x, d.to.y - d.box.y) * canvas.viewport.scale : 0;
    if ((!d || "pan" in d || ("box" in d && px < 4) || ("moved" in d && !d.moved)) && netUi.tap(w, document.documentElement.classList.contains("m") ? 22 : 13)) { if (d && "moved" in d) editor.cancelLive(); render(); return; }
    // Bereich Elektro: angetippter Raum, Kabel oder Gerät aus einem anderen Bereich
    if ((!d || "pan" in d || ("box" in d && px < 4)) && !(d && "pan" in d && panned) && elTap(w)) { render(); return; }
    if (!d || "pan" in d) return;
    if ("box" in d) {
      const px = Math.hypot(d.to.x - d.box.x, d.to.y - d.box.y) * canvas.viewport.scale;
      if (px >= 4) {
        const ids = boxSelectPlan(d.box, d.to);
        editor.selectMany(d.add ? [...editor.selectedIds(), ...ids] : ids);
      }
      render();
      return;
    }
    if ("bg" in d) editor.endLive("Hintergrund verschieben", d.moved);
    else if ("ids" in d) editor.endLive(`${d.ids.length} Elemente verschieben`, d.moved);
    else editor.endLive(d.end !== null ? "Punkt verschieben" : "Verschieben", d.moved);
  }
  onCancel(): void {
    if (this.drag && !("pan" in this.drag) && !("box" in this.drag)) editor.cancelLive();
    this.drag = null;
    this.links = null;
    this.snap = null;
    elDrag = null;
    render();
  }
  overlay(g: SVGGElement): void {
    const d = this.drag;
    const ed = elDrag ? elView(editor.page)?.devs.get(elDrag) : undefined;
    if (ed) drawDims(g, elCtx(), ed);
    drawLineSnap(g, this.snap);
    if (!d || !("box" in d)) return;
    const a = canvas.viewport.toScreen(d.box), b = canvas.viewport.toScreen(d.to);
    // von links nach rechts: nur vollständig umschlossene Elemente; von rechts nach links: auch berührte
    const crossing = d.to.x < d.box.x;
    g.append(svgEl("rect", { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y), class: "select-box" + (crossing ? " crossing" : ""), "data-testid": "pl-select-box" }));
  }
}

/** Auswahlrahmen wie in bkbCAD X: nach rechts gezogen = vollständig innen, nach links = berührt. */
function boxSelectPlan(from: Point, to: Point): string[] {
  const x0 = Math.min(from.x, to.x), x1 = Math.max(from.x, to.x), y0 = Math.min(from.y, to.y), y1 = Math.max(from.y, to.y);
  const crossing = to.x < from.x;
  const inside = (q: Point) => q.x >= x0 && q.x <= x1 && q.y >= y0 && q.y <= y1;
  const out: string[] = [];
  for (const e of editor.page.elements) {
    if (!visible(e) || locked(e)) continue;
    const pts = handlesOf(e);
    if (!pts.length) continue;
    if (crossing) {
      const bx0 = Math.min(...pts.map((q) => q.x)), bx1 = Math.max(...pts.map((q) => q.x));
      const by0 = Math.min(...pts.map((q) => q.y)), by1 = Math.max(...pts.map((q) => q.y));
      if (bx0 <= x1 && bx1 >= x0 && by0 <= y1 && by1 >= y0) out.push(e.id);
    } else if (pts.every(inside)) out.push(e.id);
  }
  return out;
}

/** Vorlage für neue Bauteile (Auswahl in der Seitenleiste, solange das Werkzeug aktiv ist). */
const template = { pipeKind: "kaelte-saug" as PipeKind, medium: "zuluft" as Medium, ductShape: "rect" as "rect" | "round", fittingKind: "bogen" as FittingKind, deviceKind: "wandgeraet" as DeviceKind, /** Modell des Lieferanten, nur in der Kundenansicht */ model: null as Article | null };

/** Linienzug: Punkte antippen, mit „Fertig“, Doppeltipp auf den letzten Punkt oder Enter abschließen. */
/** woran eine neue Leitung anschließt; `floor` = Blatt, wenn das Ende in einem anderen Geschoss liegt */
interface JoinRef { id: string; atStart: boolean; floor?: string }
class PolylineTool implements PlanTool {
  pts: Point[] = [];
  hover: Point | null = null;
  private lastRaw: Point | null = null;
  /** Gerät, an dem der Linienzug beginnt (nur Rohrleitungen) */
  deviceId: string | null = null;
  /** „Erweitern“: bestehende Leitung wird weitergezogen (am Ende oder, wenn atStart, am Anfang) */
  extend: { id: string; atStart: boolean } | null = null;
  /** Fortsetzung einer Leitung von einer anderen Ebene (Anfang liegt auf deren freiem Ende) */
  join: JoinRef | null = null;
  /** Bildschirmposition des Mauszeigers (für den mitfahrenden „Setzen“-Knopf) */
  cursor: Point | null = null;
  /** Fangpunkt unter dem Zeiger */
  private snap: LineSnap | null = null;
  /** Art der Leitung, die gerade entsteht: nur Gleiches wird verbunden */
  fam(): LineFam {
    const e = this.extend ? editor.findElement(this.extend.id) : undefined;
    if (e?.type === "pipe" || e?.type === "duct") return lineFam(e);
    return this.kind === "pipe" ? { pipe: template.pipeKind } : { duct: this.kind === "cable" ? "kabel" : template.medium };
  }
  private extended(): Line | null { const e = this.extend ? editor.findElement(this.extend.id) : undefined; return e?.type === "pipe" || e?.type === "duct" ? e : null; }
  private walls(): WallBody[] { return !this.extend && this.kind === "pipe" && template.pipeKind === "fussboden" ? [] : wallsFor(this.extended() ?? undefined); }
  private gap(): number {
    const pts = [{ x: 0, y: 0 }, { x: 1, y: 0 }], old = this.extended();
    return wallGap(old ?? (this.kind === "pipe" ? sized(makePipe(pts, template.pipeKind)) : this.kind === "cable" ? sized(makeDuct(pts, "kabel", "rect")) : makeDuct(pts, template.medium, template.ductShape)));
  }
  /** Bestehende Leitung weiterzeichnen: die vorhandenen Punkte sind schon gesetzt. */
  beginExtend(e: Pipe | Duct, atStart: boolean): void {
    this.pts = (atStart ? [...e.points].reverse() : e.points).map((q) => ({ ...q }));
    this.lastRaw = { ...this.pts[this.pts.length - 1] };
    this.deviceId = null;
    this.extend = { id: e.id, atStart };
    updateHintActions();
    render();
  }
  reset(): void {
    this.pts = []; this.lastRaw = null; this.deviceId = null; this.hover = null; this.extend = null; this.join = null; this.snap = null;
    updateHintActions();
    render();
  }
  constructor(public hint: string, private create: (pts: Point[], deviceId: string | null, endDeviceId: string | null) => void, private connects = false, public kind: "pipe" | "duct" | "cable" = "pipe") {}
  /** Freies Ende einer Leitung von einer anderen Ebene: hier weiterzeichnen. */
  startFromEnd(le: LooseEnd): void {
    this.pts = [{ ...le.point }];
    this.lastRaw = { ...le.point };
    this.deviceId = null;
    this.join = { id: le.id, atStart: le.atStart, ...(le.floor ? { floor: le.floor } : {}) };
    updateHintActions();
    render();
  }
  /** Linienzug an einem freien Punkt beginnen (Abgang eines Formteils). */
  startAtPoint(p: Point): void {
    this.pts = [{ ...p }];
    this.lastRaw = { ...p };
    this.deviceId = null;
    this.join = null;
    updateHintActions();
    render();
  }
  /** Linienzug an einem Gerät beginnen (z. B. Kondensat anschließen). */
  startAt(p: Point, deviceId: string): void {
    this.pts = [{ ...p }];
    this.lastRaw = { ...p };
    this.deviceId = deviceId;
    updateHintActions();
    render();
  }
  onDown(): void {}
  onMove(w: Point): void {
    const last = this.pts[this.pts.length - 1];
    // ausgeblendete Bauteile eines Pakets und die eigene Leitung nicht fangen
    this.snap = snapLine(w, this.fam(), last ?? null, this.extend ? new Set([this.extend.id]) : undefined);
    if (this.snap?.ok && last && dist(last, this.snap.p) < 1e-6) this.snap = null;
    const walls = this.snap ? [] : this.walls(), wall = walls.length ? snapWall(w, last ?? null, walls, this.gap()) : null;
    if (wall && !(last && dist(last, wall.p) < 1e-6)) this.snap = wall;
    let p = this.snap?.ok ? this.snap.p : snapPoint(w);
    if (!this.snap?.ok && last && opts.angle) p = snapAngle(last, p);
    if (!this.snap && last) this.snap = passHint(last, p, walls);
    this.hover = p;
    this.cursor = canvas.viewport.toScreen(w);
    renderOver();
  }
  onUp(w: Point): void {
    this.onMove(w);
    const p = this.hover!;
    const last = this.pts[this.pts.length - 1];
    // erneutes Antippen des letzten Punkts: am Fingerpunkt messen, nicht am gefangenen Punkt
    if (last && Math.min(dist(last, p), this.lastRaw ? dist(this.lastRaw, w) : Infinity) * canvas.viewport.scale < 12) {
      this.finish(); // erneutes Antippen des letzten Punkts beendet
      return;
    }
    if (!this.pts.length) {
      // erster Punkt auf dem freien Ende einer Leitung einer anderen Ebene: dort fortsetzen
      const le = looseEndAt(w, this.kind);
      if (le) { this.startFromEnd(le); adoptTemplate(le.line); return; }
      // erster Punkt auf dem freien Abgang eines Formteils: dort beginnen
      const near = portAt(w), fp = near && !!near.fitting.pipeKind === (this.kind === "pipe") ? near : null;
      if (fp) { if (fp.fitting.pipeKind) template.pipeKind = fp.fitting.pipeKind; else if (fp.fitting.medium !== "kabel") template.medium = fp.fitting.medium; this.startAtPoint(fp.port.point); return; }
    }
    if (!this.pts.length && this.connects) {
      // erster Punkt auf einem Gerät: dort anschließen
      const dev = deviceAt(w);
      if (dev && deviceAccepts(dev.kind, this.fam())) { this.startAt(dev.at, dev.id); return; }
      if (dev) toast(`${dev.label || "Dieses Gerät"} hat keinen Anschluss für ${famName(this.fam())}. Die Leitung beginnt hier ohne Verbindung.`, "error");
    }
    this.pts.push(p);
    this.lastRaw = w;
    updateHintActions();
    render();
  }
  finish(): void {
    let endId: string | null = null;
    const ext = this.extend ? editor.findElement(this.extend.id) : undefined;
    if (this.connects && this.pts.length >= 2) {
      // letzter Punkt auf einem Gerät: dort anschließen
      const dev = deviceAt(this.pts[this.pts.length - 1]);
      const other = ext && (ext.type === "pipe" || ext.type === "duct") ? (this.extend!.atStart ? ext.endDeviceId : ext.deviceId) : this.deviceId;
      if (dev && dev.id !== other && deviceAccepts(dev.kind, this.fam())) { endId = dev.id; this.pts[this.pts.length - 1] = { ...dev.at }; }
    }
    if (this.extend && ext && (ext.type === "pipe" || ext.type === "duct")) {
      const atStart = this.extend.atStart;
      const pts = atStart ? [...this.pts].reverse() : [...this.pts];
      if (pts.length >= 2 && JSON.stringify(pts) !== JSON.stringify(ext.points)) {
        const id = ext.id;
        const before = JSON.stringify(ext.points);
        const bundle = ext.bundle;
        editor.commit(bundle ? "Leitungspaket erweitern" : ext.type === "pipe" ? "Leitung erweitern" : "Kanal erweitern", (pr) => {
          const els = active(pr).elements;
          const el = els.find((x) => x.id === id);
          if (!el || (el.type !== "pipe" && el.type !== "duct")) return;
          el.points = pts;
          if (endId) { if (atStart) el.deviceId = endId; else el.endDeviceId = endId; }
          // Leitungspaket: alle Leitungen derselben Bahn laufen mit
          if (bundle) for (const o of els) {
            if (o.id === id || (o.type !== "pipe" && o.type !== "duct") || o.bundle !== bundle) continue;
            if (JSON.stringify(o.points) === before) o.points = pts.map((q) => ({ ...q }));
          }
          growOutdoor(active(pr));
        });
      }
      this.reset();
      lastLine = ext.id;
      if (!climbing) queueMicrotask(() => { if (currentTool !== "select") setTool("select"); editor.select(ext.id); mouseMenu.meet(ext.id, false); });
      return;
    }
    if (this.pts.length >= 2) { nextJoin = this.join; this.create(this.pts, this.deviceId, endId); nextJoin = null; }
    this.pts = [];
    this.lastRaw = null;
    this.deviceId = null;
    this.hover = null;
    this.extend = null;
    this.join = null;
    this.snap = null;
    updateHintActions();
    render();
  }
  /** Geschoss gewechselt, während gezeichnet wird: Die Leitung geht dort an derselben Stelle weiter. false = nichts zu tun */
  climb(to: string): boolean {
    const target = editor.project.pages.find((g) => g.id === to), from = editor.page; if (!target?.house || target.house.id !== from.house?.id || !this.pts.length || target === from) return false;
    let le: LooseEnd | null = null;
    if (this.pts.length < 2) {
      // nur durch dieses Geschoss hindurch: unten anschließen und gleich weiter
      const j = this.join; if (!j?.floor || j.floor === to) { if (this.pts.length && !j) { toast(`Zeichne erst bis zu der Stelle, an der die Leitung ins ${storeyName(target)} geht. Tippe dann noch einmal darauf.`); return true; } return false; }
      le = this.endOn(j.floor, j.id, j.atStart);
      this.reset();
    } else {
      const end = this.extend ? this.extend.atStart : false; climbing = true;
      try { this.finish(); } finally { climbing = false; }
      le = this.endOn(from.id, lastLine, end);
    }
    switchPage(to, false);
    if (!le) { askLater = false; toast("Diese Leitung ist an ihrem Ende schon angeschlossen. Hier beginnt eine neue.", "error"); return true; }
    this.startFromEnd(le);
    toast(`${storeyName(target)}: Die Leitung geht hier weiter. Tippe die nächsten Punkte an.`);
    return true;
  }
  private endOn(page: string, id: string, atStart: boolean): LooseEnd | null {
    const g = editor.project.pages.find((x) => x.id === page), le = g && looseEnds(g, "", false).find((x) => x.id === id && x.atStart === atStart);
    return le ? { ...le, floor: page } : null;
  }
  removeLast(): void {
    this.pts.pop();
    if (!this.pts.length) { this.deviceId = null; this.join = null; }
    updateHintActions();
    render();
  }
  onCancel(): void { /* Linienzug bleibt bei Zwei-Finger-Zoom erhalten */ }
  overlay(g: SVGGElement): void {
    const all = this.hover ? [...this.pts, this.hover] : this.pts;
    drawLineSnap(g, this.snap);
    if (!all.length) return;
    const S = all.map((q) => canvas.viewport.toScreen(q));
    g.append(svgEl("polyline", { points: S.map((q) => `${q.x},${q.y}`).join(" "), class: "preview-line", fill: "none" }));
    for (const q of S.slice(0, this.pts.length)) g.append(svgEl("circle", { cx: q.x, cy: q.y, r: 4, class: "pl-vertex" }));
    if (this.pts.length && this.hover) {
      const t = svgEl("text", { x: S[S.length - 1].x + 10, y: S[S.length - 1].y - 10, class: "pl-live-label" });
      t.textContent = formatPlanLength(polylineLength(all), editor.page, unit());
      g.append(t);
    }
  }
}

class FittingTool implements PlanTool {
  hint = "Formteil in der Seitenleiste wählen und auf das Rohr oder den Kanal tippen. Danach lässt es sich drehen und mit Maßen versehen.";
  onDown(): void {}
  onMove(): void {}
  onUp(w: Point): void {
    const seg = nearestDuctSegment(w), pipe = seg ? null : nearestPipe(w);
    if (pipe) {
      // Auf einem Rohr: genau auf die Leitung, passend gedreht
      const f = makePipeFitting(pipe.at, template.fittingKind, pipe.line.kind);
      f.rotation = Math.round((Math.atan2(pipe.line.points[pipe.seg + 1].y - pipe.line.points[pipe.seg].y, pipe.line.points[pipe.seg + 1].x - pipe.line.points[pipe.seg].x) * 180) / Math.PI);
      f.color = pipe.line.color;
      addElement("Formteil setzen", f);
      return;
    }
    // Auf dem Kanal: genau auf die Kanalachse setzen
    const f = makeFitting(seg ? projectOnSeg(w, seg.a, seg.b) : snapPoint(w), template.fittingKind, template.medium);
    // Drehung an den Kanalabschnitt anpassen
    if (seg) f.rotation = Math.round((Math.atan2(seg.b.y - seg.a.y, seg.b.x - seg.a.x) * 180) / Math.PI / 15) * 15;
    if (seg) { f.medium = seg.duct.medium; f.color = seg.duct.color; }
    addElement("Formteil setzen", f);
  }
  onCancel(): void {}
  overlay(): void {}
}
class DeviceTool implements PlanTool {
  hint = "Gerät in der Übersicht (oder rechts in der Leiste) wählen und an die Einbaustelle tippen. Gleich danach fragt ein Menü am Gerät: drehen (90° oder Winkel), Breite und Tiefe, Konsole. Später wieder per Doppelklick aufs Gerät.";
  onDown(): void {}
  onMove(): void {}
  onUp(w: Point): void {
    if (ownPart) { const o = ownPart, d = { ...makeDevice(snapPoint(w), "sonstiges", o.part.name), width: o.w, depth: o.d, part: o.part }; ownPart = null; addElement("Eigenes Teil setzen", d); return; }
    const d = makeDevice(snapPoint(w), template.deviceKind, nextDeviceLabel(editor.page.elements, template.deviceKind));
    if (template.model && modelKind(template.model.use) === d.kind) useModel(d, template.model);
    addElement("Gerät setzen", d);
  }
  onCancel(): void {}
  overlay(): void {}
}
/** Gerät unter dem Punkt (Welt), oberstes zuerst. */
function deviceAt(w: Point, extraPx = 0): Device | null {
  const els = editor.page.elements;
  for (let i = els.length - 1; i >= 0; i--) {
    const e = els[i];
    if (e.type !== "device" || !visible(e)) continue;
    const { w: sw, h: sh } = deviceScreenSize(e, { vp: canvas.viewport, page: editor.page });
    const P = canvas.viewport.toScreen(e.at), Q = canvas.viewport.toScreen(w);
    const a = (e.rotation * Math.PI) / 180;
    // in lokale Koordinaten des Symbols drehen (Bildschirm: y nach unten, Drehung gegen den Uhrzeigersinn)
    const dx = Q.x - P.x, dy = Q.y - P.y;
    const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
    if (Math.abs(lx) <= sw / 2 + extraPx && Math.abs(ly) <= sh / 2 + extraPx) return e;
  }
  return null;
}
function noteTextHit(e: Note, w: Point): boolean {
  const el = canvas.contentLayer.querySelector(`.pl-note[data-id="${e.id}"] text`) as SVGTextElement | null;
  if (!el) return false;
  const b = el.getBBox(), Q = canvas.viewport.toScreen(w);
  return Q.x >= b.x - 6 && Q.x <= b.x + b.width + 6 && Q.y >= b.y - 6 && Q.y <= b.y + b.height + 6;
}
/** Hinweis mit Pfeil: von der Pfeilspitze zur Textstelle ziehen (oder nur antippen). */
class NoteTool implements PlanTool {
  hint = "Hinweis: auf die Stelle tippen, auf die der Pfeil zeigen soll, und zur Textposition ziehen. Danach den Text in der Seitenleiste eingeben.";
  private a: Point | null = null;
  private b: Point | null = null;
  onDown(w: Point): void { this.a = snapPoint(w); this.b = this.a; }
  onMove(w: Point): void { if (this.a) { this.b = w; renderOver(); } }
  onUp(w: Point): void {
    if (!this.a) return;
    let a = this.a, b = w;
    this.a = this.b = null;
    // nur angetippt: Text schräg oben rechts daneben
    if (dist(a, b) * canvas.viewport.scale < 12) b = canvas.viewport.toWorld({ x: canvas.viewport.toScreen(a).x + 70, y: canvas.viewport.toScreen(a).y - 50 });
    const n = makeNote(a, b);
    addElement("Hinweis setzen", n);
    setTimeout(() => $<HTMLTextAreaElement>("el-note-text")?.focus(), 0);
  }
  onCancel(): void { this.a = this.b = null; render(); }
  overlay(g: SVGGElement): void {
    if (!this.a || !this.b) return;
    const A = canvas.viewport.toScreen(this.a), B = canvas.viewport.toScreen(this.b);
    g.append(svgEl("line", { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: "preview-line" }));
  }
}
/* ---------------- Foto: Punkte für die Entzerrung wählen ---------------- */
let pendingRectify: { corners: Point[]; from: "corners" | "edges" } | null = null;
/** 4 Ecken einer rechteckigen Fläche antippen */
class CornerPickTool implements PlanTool {
  hint = "Entzerren: die 4 Ecken einer in Wirklichkeit rechteckigen Fläche antippen (z. B. Wand, Tor, Fenster) – Reihenfolge egal.";
  pts: Point[] = [];
  onDown(): void {}
  onMove(): void {}
  onUp(w: Point): void {
    if (this.pts.length >= 4) this.pts = [];
    this.pts.push(w);
    if (this.pts.length === 4) { pendingRectify = { corners: this.pts.map(worldToImg), from: "corners" }; renderPanel(); setTimeout(() => $<HTMLInputElement>("pl-rect-w")?.focus(), 0); }
    render();
  }
  onCancel(): void {}
  overlay(g: SVGGElement): void {
    const S = this.pts.map((q) => canvas.viewport.toScreen(q));
    if (S.length > 1) g.append(svgEl("polygon", { points: S.map((q) => `${q.x},${q.y}`).join(" "), class: "pl-rect-poly" }));
    S.forEach((q, i) => {
      g.append(svgEl("circle", { cx: q.x, cy: q.y, r: 7, class: "pl-vertex" }));
      const t = svgEl("text", { x: q.x + 10, y: q.y - 10, class: "pl-live-label" });
      t.textContent = String(i + 1);
      g.append(t);
    });
  }
}
/** 2 Kantenpaare nachziehen: erst zwei parallele Kanten, dann zwei weitere parallele Kanten */
class EdgePickTool implements PlanTool {
  hint = "Entzerren über Kanten: zuerst zwei Kanten nachziehen, die in Wirklichkeit parallel sind (z. B. Ober- und Unterkante der Wand), dann zwei weitere parallele Kanten quer dazu (z. B. linke und rechte Wandkante).";
  edges: [Point, Point][] = [];
  private a: Point | null = null;
  private b: Point | null = null;
  onDown(w: Point): void { if (this.edges.length >= 4) this.edges = []; this.a = w; this.b = w; }
  onMove(w: Point): void { if (this.a) { this.b = w; renderOver(); } }
  onUp(w: Point): void {
    if (!this.a) return;
    const a = this.a;
    this.a = this.b = null;
    if (dist(a, w) * canvas.viewport.scale < 12) { render(); return; }
    this.edges.push([a, w]);
    if (this.edges.length === 4) {
      try {
        pendingRectify = { corners: cornersFromEdges(this.edges.map(([p, q]) => [worldToImg(p), worldToImg(q)] as [Point, Point])), from: "edges" };
      } catch (e) {
        toast(e instanceof Error ? e.message : String(e), "error");
        this.edges = [];
      }
      renderPanel();
      setTimeout(() => $<HTMLInputElement>("pl-rect-w")?.focus(), 0);
    }
    $("pl-hint").textContent = this.edges.length < 2 ? `${this.hint} (Kante ${this.edges.length + 1} von 4)` : this.edges.length < 4 ? `Jetzt das zweite Kantenpaar quer dazu (Kante ${this.edges.length + 1} von 4).` : "Vier Kanten gewählt. Maße der Fläche in der Seitenleiste eintragen.";
    render();
  }
  onCancel(): void { this.a = this.b = null; render(); }
  overlay(g: SVGGElement): void {
    const all = this.a && this.b ? [...this.edges, [this.a, this.b] as [Point, Point]] : this.edges;
    all.forEach(([p, q], i) => {
      const A = canvas.viewport.toScreen(p), B = canvas.viewport.toScreen(q);
      g.append(svgEl("line", { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: i < 2 ? "pl-edge-a" : "pl-edge-b" }));
    });
  }
}
/** Welt → Bildpunkte des aktuellen Hintergrunds */
function worldToImg(w: Point): Point {
  const bg = editor.page.background!;
  const s = k(editor.page);
  return { x: (w.x - (bg.x ?? 0)) / s, y: ((bg.y ?? 0) - w.y) / s };
}

/** Rohrleitung unter dem Punkt */
function nearestPipe(w: Point): { line: Pipe; seg: number; at: Point } | null {
  let best: { line: Pipe; seg: number; at: Point } | null = null, bd = snapRadius() * 1.4;
  for (const e of editor.page.elements) {
    if (e.type !== "pipe" || !visible(e)) continue;
    const q = nearestOn(w, e.points);
    if (q.dist < bd) { bd = q.dist; best = { line: e, seg: q.seg, at: q.at }; }
  }
  return best;
}

/** Türen und Fenster wandern mit ihrer Wand. */
function moveWallOpenings(page: PlanPage, wallId: string, dx: number, dy: number, skip?: Set<string>): void {
  for (const o of page.elements) if (o.type === "opening" && o.wallId === wallId && !skip?.has(o.id)) translateElement(o, dx, dy);
}
/** Nach dem Ändern der Wandecken: Türen und Fenster wieder auf die Wandkante setzen. */
function refitOpenings(page: PlanPage, wallId: string): void {
  const w = page.elements.find((x) => x.id === wallId);
  if (w?.type !== "wall") return;
  for (const o of page.elements) if (o.type === "opening" && o.wallId === wallId) reattachOpening(o, w);
}
function projectOnSeg(p: Point, a: Point, b: Point): Point {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return { x: a.x + t * dx, y: a.y + t * dy };
}
function nearestDuctSegment(w: Point): { a: Point; b: Point; duct: Duct } | null {
  const r = 20 / canvas.viewport.scale;
  let best: { a: Point; b: Point; duct: Duct } | null = null, bd = Infinity;
  for (const e of editor.page.elements) {
    if (e.type !== "duct" || e.medium === "kabel") continue;
    for (let i = 1; i < e.points.length; i++) {
      const d = distToSeg(w, e.points[i - 1], e.points[i]);
      if (d < bd && d < r + (ductPlanWidth(e) ?? 0)) { bd = d; best = { a: e.points[i - 1], b: e.points[i], duct: e }; }
    }
  }
  return best;
}

/* ---------------- Ebenen: Fortsetzungen und Begleitleitungen ---------------- */
/** Fortsetzung, die das nächste neue Rohr / der nächste Kanal bekommt */
let nextJoin: JoinRef | null = null;
/** Beim Zeichnen das Geschoss gewechselt: Die Leitung unten wird fertig, ohne nach Begleitleitungen zu fragen. Das kommt am Schluss. */
let climbing = false, askLater = false, lastLine = "";
const lineToolKind = (e: Line): "pipe" | "duct" | "cable" => (e.type === "pipe" ? "pipe" : e.medium === "kabel" ? "cable" : "duct");
/** Freies Leitungsende einer anderen Ebene unter dem Punkt (Bildschirmradius 14 px). */
function looseEndAt(w: Point, kind?: "pipe" | "duct" | "cable"): LooseEnd | null {
  const page = editor.page;
  if (!hasLevels(page)) return null;
  const r = 14 / canvas.viewport.scale;
  let best: LooseEnd | null = null, bd = Infinity;
  for (const le of [...looseEnds(page, activeLevel(page).id, !kind), ...(kind && page.house ? floorEnds(editor.project, page, false) : [])]) {
    if (kind && lineToolKind(le.line) !== kind) continue;
    const d = dist(le.point, w);
    if (d <= r && d < bd) { bd = d; best = le; }
  }
  return best;
}
/** Freihand: Woran hängt das Ende eines Strichs? Gerät, freies Leitungsende (auch einer anderen Ebene), Wand oder nichts. */
function strokeEnd(w: Point): StrokeEnd {
  const fam: LineFam = { pipe: template.pipeKind }, dev = deviceAt(w, 14);
  if (dev && deviceAccepts(dev.kind, fam) && levelOfElement(editor.page, dev).id === activeLevel(editor.page).id) return { p: { ...dev.at }, device: dev };
  const r = (document.documentElement.classList.contains("m") ? 26 : 16) / canvas.viewport.scale, page = editor.page, here = activeLevel(page);
  let best: StrokeEnd | null = null, bd = r;
  for (const e of page.elements) {
    if (e.type !== "pipe" || e.kind !== template.pipeKind || (e.bundle && (e.lane ?? 0) !== 0)) continue;
    const lv = levelOfElement(page, e);
    if (lv.id === here.id ? !visible(e) : !page.layers[layerOf(e)]?.visible) continue;
    for (const atStart of [false, true]) {
      const p = atStart ? e.points[0] : e.points[e.points.length - 1], d = dist(p, w);
      if (d > bd || endTaken(page, e, atStart)) continue;
      const z = atStart ? e.heights.start : e.heights.end;
      bd = d; best = { p: { ...p }, join: { id: e.id, atStart }, other: lv.id !== here.id ? lv.name : undefined, height: lv.id !== here.id ? (e.slope && z !== null ? z : lv.height) - here.height : z === null ? null : z - here.height };
    }
  }
  if (best) return best;
  return { p: (snapWall(w, null, wallsFor(), wallGap(sized(makePipe([{ x: 0, y: 0 }, { x: 1, y: 0 }], template.pipeKind)))) ?? { p: snapPoint(w) }).p };
}
/** Freier Abgang eines Formteils unter dem Punkt (Bildschirmradius 12 px). */
function portAt(w: Point): FreePort | null {
  const page = editor.page;
  const r = 12 / canvas.viewport.scale;
  let best: FreePort | null = null, bd = Infinity;
  for (const fp of freePorts(page, activeLevel(page).id)) {
    const fe = editor.findElement(fp.fitting.id);
    if (fe && locked(fe)) continue;
    const d = dist(portMarker(fp, canvas.viewport.scale), w);
    if (d <= r && d < bd) { bd = d; best = fp; }
  }
  return best;
}
function startFromPort(fp: FreePort): void {
  const tid = fp.fitting.pipeKind ? "pipe" : fp.fitting.medium === "kabel" ? "cable" : "duct";
  if (fp.fitting.pipeKind) template.pipeKind = fp.fitting.pipeKind;
  else if (fp.fitting.medium !== "kabel") template.medium = fp.fitting.medium;
  setTool(tid);
  (tools[tid] as PolylineTool).startAtPoint(fp.port.point);
  toast("Abgang: jetzt Punkte antippen und mit „Setzen“ abschließen. Maße des Abgangs trägst du danach ein.");
}
/** Vorlage an die fortgesetzte Leitung anpassen (gleicher Typ, gleiche Luftart). */
function adoptTemplate(src: Line): void {
  if (src.type === "pipe") template.pipeKind = src.kind;
  else if (src.medium !== "kabel") { template.medium = src.medium; template.ductShape = src.shape; }
}
const pageOfJoin = (p: PlanProject, j: JoinRef): PlanPage => (j.floor ? p.pages.find((g) => g.id === j.floor) : undefined) ?? active(p);
/** Neue Fortsetzung übernimmt Maße und Angaben der fortgesetzten Leitung. */
function adoptFromJoined(e: Line, join: JoinRef): void {
  const src = pageOfJoin(editor.project, join).elements.find((x) => x.id === join.id);
  if (!src || (src.type !== "pipe" && src.type !== "duct") || !sameLineKind(src, e)) return;
  e.color = src.color; e.label = src.label; e.material = src.material; e.insulation = src.insulation; e.flow = src.flow;
  e.bundle = src.bundle; e.lane = src.lane;
  if (e.type === "pipe" && src.type === "pipe") { if (src.twin) e.twin = true; e.kind = src.kind; e.diameter = src.diameter; e.dimension = src.dimension; }
  if (e.type === "duct" && src.type === "duct") { e.medium = src.medium; e.shape = src.shape; e.width = src.width; e.height = src.height; e.diameter = src.diameter; e.basis = src.basis; }
}
/** Begleitleitungen (gleiches Bündel) der fortgesetzten Leitung auf der neuen Bahn weiterführen. */
function continueBundle(pg: PlanPage, e: Line, join: JoinRef, from = pg): void {
  const src = from.elements.find((x) => x.id === join.id);
  if (!src || (src.type !== "pipe" && src.type !== "duct") || !src.bundle) return;
  const level = e.level;
  for (const m of from.elements.slice()) {
    if (m.id === src.id || (m.type !== "pipe" && m.type !== "duct") || m.bundle !== src.bundle) continue;
    if (levelById(from, m.level).id !== levelById(from, src.level).id) continue;
    // nur, wenn das passende Ende noch frei ist
    if (from !== pg ? endTaken(from, m, join.atStart) : pg.elements.some((x) => (x.type === "pipe" || x.type === "duct") && x.join?.id === m.id && x.join.atStart === join.atStart)) continue;
    const copy = structuredClone(m) as Line;
    copy.id = newId(m.type === "pipe" ? "r" : "k");
    copy.points = e.points.map((q) => ({ ...q }));
    copy.join = from === pg ? { id: m.id, atStart: join.atStart } : null;
    delete copy.floors;
    // anderes Geschoss: Die Begleitleitungen verbindet `syncFloors`, Höhen und gemeinsame Strecken gelten nur unten
    if (from !== pg) { copy.heights = { ...copy.heights, start: null, end: null, vertical: null }; delete copy.slope; delete copy.along; delete copy.over; }
    copy.level = level;
    if (copy.type === "pipe") { copy.deviceId = null; copy.endDeviceId = null; }
    pg.elements.push(copy);
  }
}
let mouseMenu: ReturnType<typeof setupMouseMenu>;
function afterLineCreated(e: Line, joined: boolean, floor = false): void {
  if (joined && floor) { toast(`Weitergeführt${e.bundle ? ", mit allem, was mitläuft" : ""}. Das senkrechte Stück zwischen den Geschossen zählt zur Länge.`); return; }
  if (joined) {
    if (e.bundle) toast("Fortgesetzt: Begleitleitungen wurden mit auf die neue Ebene geführt. Das senkrechte Stück zählt zur Länge.");
    else toast("Fortgesetzt: Das senkrechte Stück zwischen den Ebenen zählt zur Länge.");
    return;
  }
  // trifft auf eine andere Klimaleitung: erst klären, ob sie einzeln bis zum Außengerät weiterläuft
  if (e.type === "pipe" && (!e.bundle || e.twin) && mouseMenu.meet(e.id, true)) return;
  // bei jeder Leitung fragen, was mitläuft (gleich aufgeklappt, damit man es nicht übersieht)
  if (e.type === "pipe" && (!e.bundle || e.twin)) mouseMenu.companions(e.id, true);
  // Kabelkanal: fragen, welche Leitungen darin liegen
  else if (e.type === "duct" && e.medium === "kabel" && !e.bundle) mouseMenu.companions(e.id, true);
}
function afterDevicePlaced(e: Device): void {
  // gleich nach dem Setzen fragen: Wie soll es stehen (Drehung), welche Größe, welche Konsole
  mouseMenu.device(e.id);
}

const tools: Record<ToolId, PlanTool> = {
  select: new SelectTool(),
  measure: new LineDrawTool("Strecke messen: vom Anfangs- zum Endpunkt ziehen. Raster, Endpunkte und Winkelfang (15°) helfen beim genauen Zeichnen.", (a, b) => {
    const m: MeasureLine = { id: newId("m"), type: "measure", a, b };
    addElement("Strecke messen", m);
  }, () => (curBg() ? "raster" : false)),
  pipe: new PolylineTool("Leitung: Punkte nacheinander antippen. Beginnt sie auf einem Gerät, ist sie dort angeschlossen. Zum Abschließen den letzten Punkt erneut antippen oder „Fertig“.", (pts, deviceId, endDeviceId) => {
    const e = sized(makePipe(pts, template.pipeKind));
    e.deviceId = deviceId;
    e.endDeviceId = endDeviceId;
    addElement("Leitung zeichnen", e);
  }, true),
  duct: new PolylineTool("Luftkanal: Punkte nacheinander antippen (Kanalachse). Zum Abschließen den letzten Punkt erneut antippen oder „Fertig“. Luftart in der Seitenleiste wählen.", (pts, deviceId, endDeviceId) => {
    const e = makeDuct(pts, template.medium, template.ductShape);
    if (deviceId) e.deviceId = deviceId;
    if (endDeviceId) e.endDeviceId = endDeviceId;
    addElement("Luftkanal zeichnen", e);
  }, true, "duct"),
  cable: new PolylineTool("Kabelkanal: Punkte nacheinander antippen (Verlauf). Zum Abschließen den letzten Punkt erneut antippen oder „Fertig“. Breite und Höhe danach in der Seitenleiste.", (pts) => {
    const e = sized(makeDuct(pts, "kabel", "rect"));
    e.basis = "outer";
    addElement("Kabelkanal zeichnen", e);
  }, false, "cable"),
  fitting: new FittingTool(),
  device: new DeviceTool(),
  note: new NoteTool(),
  straighten: new LineDrawTool("Ausrichten: eine Kante nachziehen, die in Wirklichkeit waagrecht oder senkrecht ist (z. B. Wandkante, Fensterbank). Das Foto wird so gedreht, dass sie gerade liegt.", (a, b) => void straightenPhoto(a, b), () => true),
  rect4: new CornerPickTool(),
  rectEdges: new EdgePickTool(),
  building: null as unknown as PlanTool, // wird unten mit dem Werkzeug „Gebäudeelemente“ belegt
  edev: new ElTool(elToolEnv()),
  elroom: new RoomTool(elToolEnv(), (p) => snapPoint(p)),
  stand: null as unknown as PlanTool, // … mit „Standort setzen“
  roof: null as unknown as PlanTool, // … mit „Dachschräge“
  sketch: null as unknown as PlanTool, // … und Haus aufzeichnen
  heat: null as unknown as PlanTool, // … und Heizung zeichnen
  smart: null as unknown as PlanTool, // … mit dem Smart Assistenten
  detect: null as unknown as PlanTool, // … und mit der Vorschau von „Aus Grundriss zeichnen“
  calibrate: new LineDrawTool("Maßstab festlegen: eine Strecke nachziehen, deren echte Länge du kennst (z. B. ein bemaßtes Hallenmaß). Danach im Fenster die Länge eintragen.", (a, b) => {
    pendingCalibration = { a, b };
    renderPanel();
    render();
    // immer als Fenster: die Seitenleiste ist am Handy zu und kann auch am PC ausgeblendet sein
    calPop();
  }, () => true),
};
let currentTool: ToolId = "select";
/** Fenster „Wie lang ist die Strecke?“ – füllt das Feld in der Leiste und löst dort „Maßstab übernehmen“ aus. */
function calPop(): void {
  document.getElementById("pl-cal-pop")?.remove();
  const pop = h("div", { class: "pl-cal-pop", id: "pl-cal-pop", role: "dialog", "aria-label": "Länge der Strecke" });
  const inp = h("input", { id: "pl-cal-pop-len", type: "text", inputmode: "decimal", autocomplete: "off", placeholder: `z. B. 12,5 ${unit()}`, "aria-label": `Echte Länge der Strecke in ${unit()}` }) as HTMLInputElement;
  const err = h("div", { class: "pl-cal-err", role: "alert" });
  const ok = h("button", { type: "button", class: "primary", id: "pl-cal-pop-ok", text: "Maßstab übernehmen" });
  const cancel = h("button", { type: "button", text: "Abbrechen" });
  const close = () => pop.remove();
  const apply = () => {
    const field = document.getElementById("pl-cal-len") as HTMLInputElement | null;
    if (!field) return close();
    field.value = inp.value;
    document.getElementById("pl-cal-ok")?.click();
    if (!pendingCalibration) { close(); return; }
    err.textContent = (document.getElementById("pl-cal-len")?.parentElement?.querySelector(".field-error")?.textContent || document.querySelector("#pl-panel .field-error:not(:empty)")?.textContent || "Bitte eine Länge eintragen, z. B. 12,5").trim();
  };
  ok.addEventListener("click", apply);
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") apply(); else if (e.key === "Escape") { e.stopPropagation(); cancel.click(); } });
  cancel.addEventListener("click", () => { pendingCalibration = null; renderPanel(); render(); close(); });
  pop.append(h("strong", { text: "Wie lang ist die Strecke in Wirklichkeit?" }), h("p", { text: `Die eben gezogene Linie – Länge in ${unit()} eintragen (z. B. ein bemaßtes Hallenmaß).` }), inp, err, h("div", { class: "pl-cal-act" }, cancel, ok));
  for (const t of ["pointerdown", "mousedown", "click", "wheel"]) pop.addEventListener(t, (e) => e.stopPropagation());
  document.body.append(pop);
  if (document.documentElement.classList.contains("m")) return; // Handy: fester Platz über dem Dock
  // PC: direkt unter die Strecke (kein Platz: darüber), innerhalb der Zeichenfläche
  const box = $("pl-canvas-host").getBoundingClientRect(), r = pop.getBoundingClientRect();
  const A = canvas.viewport.toScreen(pendingCalibration!.a), B = canvas.viewport.toScreen(pendingCalibration!.b);
  const inside = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const below = box.top + Math.max(A.y, B.y) + 24;
  const y = below + r.height + 8 <= box.bottom ? below : box.top + Math.min(A.y, B.y) - r.height - 24;
  pop.style.left = `${inside(box.left + (A.x + B.x) / 2 - r.width / 2, box.left + 8, box.right - r.width - 8)}px`;
  pop.style.top = `${inside(y, box.top + 8, box.bottom - r.height - 8)}px`;
  setTimeout(() => inp.focus({ preventScroll: true }), 0);
}
/* ---------- Gebäudeelemente (Wände, Türen, Fenster, Decken) ---------- */
const building = setupBuildingUi({
  host: $("pl-canvas-host"), editor, viewport: () => canvas.viewport, toast,
  snap: (p) => snapPoint(p), angleSnap: (a, p) => (opts.angle ? snapAngle(a, p) : p),
  render: () => render(), renderOver: () => renderOver(),
  drawPreview: (g, e) => drawElement(g, e, { vp: canvas.viewport, page: editor.page, isSelected: () => false, len: (l) => formatPlanLength(l, editor.page, unit()), fmt: (mm) => formatPlanNumber(mm, "mm") }),
  switchLevel: (id) => switchLevel(id),
  isActive: () => currentTool === "building",
  isSelectTool: () => currentTool === "select",
  // Wunsch Betreiber: nach dem Platzieren nicht im Modus bleiben, sondern zur Auswahl – Wand gleich verschiebbar
  placed: (id) => { setTool("select"); editor.select(id); },
  pick: (w, ev) => { setTool("select"); tools.select.onDown(w, ev); },
  fromPlan: () => detect.begin(), sketch: () => sketch.open(), roof: (id) => roof.open(id),
});
tools.building = building.tool;
/** Ausschnitt zeigen, `bottom`/`left` px bleiben frei für das Fenster */
function showArea(a: Point, b: Point, bottom: number, left: number): void {
  const vp = canvas.viewport, w = vp.width - left - 40, hh = vp.height - bottom - 60;
  if (w < 120 || hh < 80) return;
  vp.scale = Math.max(vp.minScale, Math.min(vp.maxScale, w / (b.x - a.x), hh / (b.y - a.y)));
  vp.center = { x: (a.x + b.x) / 2 - left / 2 / vp.scale, y: (a.y + b.y) / 2 - bottom / 2 / vp.scale };
}
/* ---------- Haus ohne Grundriss: Wände grob aufzeichnen ---------- */
const sketch = setupSketch({
  host: $("pl-canvas-host"), editor, viewport: () => canvas.viewport, toast, render: () => render(), renderOver: () => renderOver(),
  start: () => { if (viewOnly()) { toast("Du kannst hier gerade nur ansehen.", "error"); return false; } setTool("sketch"); return currentTool === "sketch"; },
  stop: () => { if (currentTool === "sketch") setTool("select"); },
  devices: () => { setTool("device"); openDevList(); }, roof: () => roof.open(), show: showArea,
  drawPreview: (g, e) => drawElement(g, e, { vp: canvas.viewport, page: editor.page, isSelected: () => false, len: (l) => formatPlanLength(l, editor.page, unit()), fmt: (mm) => formatPlanNumber(mm, "mm") }),
  hold: (on) => { canvas.hold = on; }, isTouch: () => document.documentElement.classList.contains("m"),
  hasPlan: () => !!curBg() || editor.page.elements.some((e) => e.type === "wall" && levelOfElement(editor.page, e).id === activeLevel(editor.page).id),
});
tools.sketch = sketch.tool;
/* ---------- Heizung mit Finger oder Stift zeichnen ---------- */
const heatSketch = setupHeatSketch({
  host: $("pl-canvas-host"), editor, viewport: () => canvas.viewport, toast, render: () => render(), renderOver: () => renderOver(),
  start: () => { if (viewOnly()) { toast("Du kannst hier gerade nur ansehen.", "error"); return false; } setTool("heat"); return currentTool === "heat"; },
  stop: () => { if (currentTool === "heat") setTool("select"); }, walls: () => sketch.open(), show: showArea, undo: () => editor.undo(),
  draw: (g, e, page) => drawElement(g, e, { vp: canvas.viewport, page, isSelected: () => false, len: (l) => formatPlanLength(l, page, unit()), fmt: (mm) => formatPlanNumber(mm, "mm") }),
  len: (mm) => formatPlanLength(mm, editor.page, unit()), sized, isTouch: () => document.documentElement.classList.contains("m"),
});
tools.heat = heatSketch.tool;
/* ---------- Dachschräge an einer Wand ---------- */
const roof = setupRoof({
  host: $("pl-canvas-host"), editor, viewport: () => canvas.viewport, toast, render: () => render(),
  start: () => { if (viewOnly()) { toast("Du kannst hier gerade nur ansehen.", "error"); return false; } setTool("roof"); return currentTool === "roof"; },
  stop: () => { if (currentTool === "roof") setTool("select"); },
  hold: (on) => { canvas.hold = on ? "open" : null; }, isTouch: () => document.documentElement.classList.contains("m"),
  wallAt: (w) => { const e = building.buildingAt(w); return e?.type === "wall" ? e : snapToWall(editor.page, activeLevel(editor.page).id, w, 24 / canvas.viewport.scale, 100)?.wall ?? null; },
  show: (bottom, left) => { const P = editor.page.elements.flatMap((e) => (e.type === "wall" && levelOfElement(editor.page, e).id === activeLevel(editor.page).id ? e.points : [])), x = P.map((q) => q.x), y = P.map((q) => q.y); showArea({ x: Math.min(...x), y: Math.min(...y) }, { x: Math.max(...x), y: Math.max(...y) }, bottom, left); },
  draw: () => document.querySelector<HTMLElement>('[data-ptool="pipe"]')?.click(),
});
tools.roof = roof.tool;
/* ---------- Aus Grundriss zeichnen (Wände, Türen, Fenster erkennen) ---------- */
const detect = setupDetectUi({
  host: $("pl-canvas-host"), editor, viewport: () => canvas.viewport, toast,
  render: () => render(), renderOver: () => renderOver(),
  draw: (g, e, page) => drawElement(g, e, { vp: canvas.viewport, page, isSelected: () => false, len: (l) => formatPlanLength(l, page, unit()), fmt: (mm) => formatPlanNumber(mm, "mm") }),
  scaleMissing: () => scaleFirst(),
  // auf einer oberen Ebene gehört der Grundriss zu dieser Ebene
  pickPlan: () => { if (activeLevel(editor.page).id !== groundLevel(editor.page).id) fileLevelBg.click(); else pickBackground(); },
  startScale: () => setTool("calibrate"),
  start: () => { if (viewOnly()) { toast("Du kannst hier gerade nur ansehen.", "error"); return false; } setTool("detect"); return true; },
  stop: () => { if (currentTool === "detect") setTool("select"); },
  idle: () => setTool("select"),
  fit: () => fitAll(true),
  quiet: () => { $("toast").hidden = true; },
  isTouch: () => document.documentElement.classList.contains("m"),
});
tools.detect = detect.tool;
/* ---------- Smart Assistent: Klimaleitung legen lassen ---------- */
const smart = setupSmart({
  host: $("pl-canvas-host"), editor, viewport: () => canvas.viewport, toast, render: () => render(), renderOver: () => renderOver(),
  start: () => { if (viewOnly()) { toast("Du kannst hier gerade nur ansehen.", "error"); return false; } setTool("smart"); return currentTool === "smart"; },
  stop: () => { if (currentTool === "smart") setTool("select"); },
  devices: () => openDevList(), len: (mm) => formatPlanLength(mm, editor.page, unit()),
  show: showArea,
  open3d: () => $("pl-3d-open").click(), check: () => $("kl-open-btn").click(), isTouch: () => document.documentElement.classList.contains("m"),
  menuOpen: () => !$("pl-mm").hidden,
  kind: () => template.pipeKind, end: (w) => strokeEnd(w), clear: () => wallGap(sized(makePipe([{ x: 0, y: 0 }, { x: 1, y: 0 }], template.pipeKind))),
  hold: (on) => { canvas.hold = on; },
});
canvas.onPen = () => toast("Stift erkannt: Der Stift zeichnet, mit dem Finger verschiebst du den Plan.");
canvas.onTwist = () => $("pl-3d-open").click();
tools.smart = smart.tool;
const tilt = setupTilt({ host: $("pl-canvas-host"), editor, ready: () => currentTool === "select", hold: (on) => { canvas.hold = on ? "open" : null; }, len: (mm) => formatPlanLength(mm, editor.page, unit()), render: () => render() });
/* ---------- Standort: hier fängt man vor Ort mit der Kamera an ---------- */
const stand = setupStand({
  host: $("pl-canvas-host"), editor, viewport: () => canvas.viewport, canEdit: () => !viewOnly(), touch: () => document.documentElement.classList.contains("m"),
  room: () => (liveOn() && live ? !!live.session : null), camera: () => openCamera(true), share: () => $("pl-live").click(),
  detect: () => void detect.run(), walls: () => setTool("building"), done: () => setTool("select"), render: () => renderOver(),
});
tools.stand = stand.tool;
/* ---------- 3D-Ansicht (nur ansehen) ---------- */
const customerShare = lazyDialog(() => import("./customerShare").then((m) => m.setupCustomerShare({ editor, toast })), toast);
const view3d = lazyView3d(() => editor.page, () => editor.assets, toast, { onShare: () => customerShare.open(), camera: { label: () => cameraLabel(), go: () => toCamera() } });
{
  const btn = $("pl-3d-open");
  btn.addEventListener("click", () => {
    if (!can3d(editor.page)) { toast("Die 3D-Ansicht gibt es ab vier Wänden oder zwei Ebenen. Zeichne zuerst Wände oder lege rechts unter „Ebenen“ eine zweite Ebene an.", "error"); return; }
    planCmdHelp = "view3d";
    renderPanel();
    void view3d.open();
  });
}
/** ab zwei Ebenen oder vier Wänden (gezeichnet oder aus dem Grundriss erkannt); ein mit der Kamera aufgenommener Raum hat Wände und zählt auch, ebenso Geräte der Heizung */
function can3d(g: PlanPage): boolean { return hasLevels(g) || g.elements.filter((e) => e.type === "wall").length >= 4 || g.elements.some((e) => e.type === "device" && e.part) || g.elements.some((e) => e.type === "pipe" && e.slope) || (smart?.isFree && g.elements.some((e) => e.type === "wall")) || g.elements.some((e) => e.type === "wall" && (e.sketched || e.roof)) || (!!g.survey && g.elements.some((e) => e.type === "wall")) || g.elements.some((e) => e.type === "device" && HEAT_DEVICES.includes(e.kind)) || (area() === "elektro" && g.elements.some((e) => e.type === "edev")); }
function update3dButton(): void {
  const btn = document.getElementById("pl-3d-open");
  if (!btn) return;
  const on = can3d(editor.page) && editor.page.kind !== "photo";
  btn.classList.toggle("pl-3d-ready", on);
  btn.setAttribute("aria-disabled", String(!on));
  btn.title = on ? "3D-Ansicht: den ganzen Plan in 3D ansehen (drehen, von unten, zoomen) – nur ansehen" : "3D-Ansicht: ab vier Wänden oder zwei Ebenen";
}
mouseMenu = setupMouseMenu({
  host: $("pl-canvas-host"), editor, viewport: () => canvas.viewport, toast, len: (l) => formatPlanLength(l, editor.page, unit()), twin: () => sizes().twin, smart: { ready: () => smart.ready, open: () => smart.open() },
  ductDrawing: () => { const t = tools[currentTool]; return currentTool === "duct" && t instanceof PolylineTool && t.cursor ? { cursor: t.cursor, pts: t.pts } : null; },
  addFitting: (kind, angle, side) => {
    const t = tools.duct as PolylineTool;
    const at = t.pts[t.pts.length - 1];
    if (!at) return;
    const prev = t.pts[t.pts.length - 2];
    const dir = prev ? { x: at.x - prev.x, y: at.y - prev.y } : t.hover ? { x: t.hover.x - at.x, y: t.hover.y - at.y } : { x: 1, y: 0 };
    const f = makeFitting({ ...at }, kind, template.medium);
    f.rotation = Math.round((Math.atan2(dir.y, dir.x) * 180) / Math.PI / 15) * 15;
    f.angle = angle;
    if (side) f.side = side;
    if (hasLevels(editor.page)) f.level = activeLevel(editor.page).id;
    editor.commit(`${FITTING_KIND[kind]} einfügen`, (pr) => { active(pr).elements.push(f); active(pr).layers.kanaele = { visible: true, locked: false }; });
    // T-Stück und Hosenstück teilen den Kanal: er endet hier, weiter geht es an den Abgängen
    if ((kind === "t-stueck" || kind === "hosenstueck") && t.pts.length >= 2) { t.finish(); mouseMenu.hide(); }
  },
});
/* ---------- Leitungsnetz: Übersicht und kleine Fenster an der Leitung ---------- */
const netUi = setupNetUi({
  host: $("pl-canvas-host"), button: $("pl-net"), editor, viewport: () => canvas.viewport, render: () => render(), toast,
  visible: (e) => visible(e), readOnly: viewOnly, len: (l) => formatPlanLength(l, editor.page, unit()),
  switchLevel: (id) => switchLevel(id),
  continueFrom: (ref) => {
    const le = looseEnds(editor.page, activeLevel(editor.page).id, false).find((x) => x.id === ref.id && x.atStart === ref.atStart);
    if (!le) return;
    const tid = lineToolKind(le.line);
    adoptTemplate(le.line);
    setTool(tid);
    (tools[tid] as PolylineTool).startFromEnd(le);
  },
  climb: (ref, to) => {
    const e = editor.findElement(ref.id); if (e?.type !== "pipe" && e?.type !== "duct") return;
    const le = looseEnds(editor.page, "", false).find((x) => x.id === ref.id && x.atStart === ref.atStart), from = editor.page.id; if (!le) return;
    const tid = lineToolKind(e); adoptTemplate(e); switchPage(to, false); setTool(tid);
    (tools[tid] as PolylineTool).startFromEnd({ ...le, floor: from });
    toast(`${storeyName(editor.page)}: Die Leitung geht hier weiter. Tippe die nächsten Punkte an.`);
  },
  goFloor: (id) => switchPage(id, false),
  help: (id) => { planCmdHelp = id; renderPanel(); if (id) panelHost.scrollTop = 0; },
  isTouch: () => document.documentElement.classList.contains("m"),
});
/** Hochgeladener Plan/Foto ohne Maßstab: erst den Maßstab festlegen. */
function scaleFirst(): boolean {
  const cb = curBg();
  if (cb?.own) return !activeLevel(editor.page).mmPerPx;
  return !!editor.page.background && !editor.page.calibration;
}
function setTool(t: ToolId): void {
  if (NEEDS_SCALE.has(t) && scaleFirst()) {
    toast("Bitte zuerst den Maßstab festlegen. Links steht, wie es geht.", "error");
    t = "calibrate";
  }
  if (viewOnly() && t !== "select") { toast("Du kannst hier gerade nur ansehen.", "error"); t = "select"; }
  if (t !== "select") netUi.closePop();
  tools[currentTool].onCancel();
  const cur = tools[currentTool];
  if (cur instanceof PolylineTool && t !== currentTool) cur.finish();
  if (t !== "device") { closeDevList(); ownPart = null; }
  if (t !== "pipe" && t !== "cable") toolBox.close();
  if (currentTool === "building" && t !== "building") building.deactivate();
  if (currentTool === "detect" && t !== "detect") detect.leave();
  if (currentTool === "smart" && t !== "smart") smart.leave();
  if (currentTool === "sketch" && t !== "sketch") sketch.leave();
  if (currentTool === "roof" && t !== "roof") roof.leave();
  if (currentTool === "heat" && t !== "heat") heatSketch.leave();
  if (t !== "select" && t !== "detect") detect.hideOffer();
  currentTool = t;
  canvas.tool = tools[t];
  canvas.penDraws = ["heat", "smart", "sketch"].includes(t);
  if (t !== "select") stand.close();
  if (t === "building") { building.activate(); planCmdHelp = "building"; }
  else if (t === "sketch" || t === "roof") planCmdHelp = t;
  else if (t === "stand") planCmdHelp = "stand";
  else if (t === "heat") planCmdHelp = "heat-sketch";
  else if (t === "detect") planCmdHelp = "detect";
  else if (t === "smart") planCmdHelp = smart.isFree ? "freihand" : "smart";
  else if (t === "pipe" || t === "cable") planCmdHelp = t;
  else if (["building", "detect", "pipe", "cable", "planphoto", "smart", "freihand", "sketch", "roof", "heat-sketch"].includes(planCmdHelp ?? "")) planCmdHelp = null;
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-ptool]")) b.setAttribute("aria-pressed", String(b.dataset.ptool === t));
  $("pl-hint").textContent = tools[t].hint;
  if (cur instanceof LineDrawTool) cur.reset();
  if (t !== "calibrate") pendingCalibration = null;
  if (t === "rect4") (tools.rect4 as CornerPickTool).pts = [];
  if (t === "rectEdges") (tools.rectEdges as EdgePickTool).edges = [];
  if (t !== "rect4" && t !== "rectEdges") pendingRectify = null;
  if (t !== "select") editor.selection = null;
  updateHintActions();
  renderPanel();
  render();
}
/* ---------- Knöpfe direkt an der Maus bzw. am Element ---------- */
/** Weltpunkt des letzten Antippens (dort erscheinen „Löschen“/„Erweitern“) */
let floatAnchor: Point | null = null;
const floatSet = h("button", { type: "button", class: "pl-float pl-float-set primary", id: "pl-float-set", text: "Setzen", title: "Leitung fertigstellen (wie „Fertig“, Enter)" });
floatSet.hidden = true;
floatSet.addEventListener("pointerdown", (e) => e.stopPropagation());
floatSet.addEventListener("click", () => { const t = tools[currentTool]; if (t instanceof PolylineTool) t.finish(); });
const floatEdit = h("div", { class: "pl-float pl-float-edit", id: "pl-float-edit", role: "toolbar", "aria-label": "Leitung bearbeiten" });
floatEdit.hidden = true;
floatEdit.addEventListener("pointerdown", (e) => e.stopPropagation());
/** neben „Setzen“: gleich ins Geschoss darüber oder darunter weiter */
const floatFloor = h("div", { class: "pl-float pl-float-edit", id: "pl-float-floor", role: "toolbar", "aria-label": "Im anderen Geschoss weiter" });
floatFloor.hidden = true;
floatFloor.addEventListener("pointerdown", (e) => e.stopPropagation());
$("pl-canvas-host").append(floatSet, floatFloor, floatEdit);
let floatSetPos: Point | null = null;
const floatSizes = new WeakMap<HTMLElement, { key: string; w: number; h: number }>();
function updateFloats(): void {
  // Größe aus der Ansicht statt vom Bildschirm gemessen: Messen direkt nach dem Zeichnen kostet am Handy die meiste Zeit
  const { width: W, height: H } = canvas.viewport;
  const size = (el: HTMLElement) => {
    const key = `${el.dataset.key ?? ""}|${el.childNodes.length}|${W}`, old = floatSizes.get(el);
    if (old?.key === key) return old;
    const now = { key, w: el.offsetWidth || 80, h: el.offsetHeight || 32 }; if (el.offsetWidth) floatSizes.set(el, now); return now;
  };
  const clamp = (p: Point, el: HTMLElement): Point => ({ x: Math.max(4, Math.min(W - size(el).w - 4, p.x)), y: Math.max(4, Math.min(H - size(el).h - 4, p.y)) });
  // 1. Beim Zeichnen: „Setzen“ fährt an der Maus mit (bleibt stehen, wenn man darauf zufährt)
  const t = tools[currentTool];
  if (t instanceof PolylineTool && t.pts.length >= 1 && t.cursor) {
    floatSet.hidden = false;
    const c = t.cursor;
    const want = { x: c.x + 22, y: c.y + 22 };
    const near = floatSetPos && c.x > floatSetPos.x - 50 && c.x < floatSetPos.x + size(floatSet).w + 20 && c.y > floatSetPos.y - 50 && c.y < floatSetPos.y + size(floatSet).h + 20;
    if (!floatSetPos || !near) floatSetPos = clamp(want, floatSet);
    const nb = editor.page.house && (t.pts.length > 1 || t.join?.floor) ? neighbours(editor.project, editor.page) : {}, key = [nb.up, nb.down].map((g) => (g ? g.id + g.name : "")).join("|");
    floatFloor.hidden = key === "|";
    if (floatFloor.dataset.key !== key) {
      floatFloor.dataset.key = key;
      floatFloor.replaceChildren(...([["↑", nb.up], ["↓", nb.down]] as const).flatMap(([s, g]) => { if (!g) return []; const b = h("button", { type: "button", "data-floor": s === "↑" ? "up" : "down", text: `${s} ${storeyName(g)}`, title: `Leitung hier ins Geschoss „${storeyName(g)}“ weiterführen` }); b.addEventListener("click", () => { const q = tools[currentTool]; if (q instanceof PolylineTool) q.climb(g.id); }); return [b]; }));
    }
    if (!floatFloor.hidden) {
      // beide zusammen im Bild halten: darunter, sonst darüber
      const S = size(floatSet), F = size(floatFloor); floatSetPos = { x: Math.max(4, Math.min(floatSetPos.x, W - Math.max(S.w, F.w) - 4)), y: Math.max(4, Math.min(floatSetPos.y, H - S.h - F.h - 10)) };
      floatFloor.style.left = `${floatSetPos.x}px`; floatFloor.style.top = `${floatSetPos.y + S.h + 6}px`;
    }
    floatSet.style.left = `${floatSetPos.x}px`; floatSet.style.top = `${floatSetPos.y}px`;
  } else { floatSet.hidden = true; floatFloor.hidden = true; floatSetPos = null; }
  // 2. Angetipptes Element (Auswahl-Werkzeug): „Löschen“ und bei Leitungen „Erweitern“
  const e = currentTool === "select" && !editor.multi.length ? editor.findElement(editor.selection) : undefined;
  if (!e || e.type === "edev" || locked(e) || viewOnly() || netUi.popOpen() || tilt.active) { floatEdit.hidden = true; floatEdit.replaceChildren(); delete floatEdit.dataset.key; return; }
  const line = e.type === "pipe" || e.type === "duct";
  const slant = e.type === "pipe" ? tiltAt(editor.page, e.id) : null, key = `${e.id}|${line}|${slant ? Math.round(slant.angle) : ""}`;
  if (floatEdit.dataset.key !== key) {
    floatEdit.dataset.key = key;
    const del = h("button", { type: "button", id: "pl-fe-del", text: "Löschen", title: "Ausgewähltes Element löschen (Entf)" });
    del.addEventListener("click", () => deleteSelected());
    floatEdit.replaceChildren(del);
    if (line) {
      const ext = h("button", { type: "button", id: "pl-fe-ext", class: "primary", text: "Erweitern", title: "Leitung am näheren Ende weiterzeichnen" });
      ext.addEventListener("click", () => extendSelected());
      const props = h("button", { type: "button", id: "pl-fe-props", text: "Eigenschaften", title: "System, Dimension, Material, Höhen und Anschlüsse dieser Leitung" });
      props.addEventListener("click", () => netUi.lineProps(e.id, floatAnchor ?? undefined));
      floatEdit.append(ext, props);
      if (slant) {
        const b = h("button", { type: "button", id: "pl-tilt", text: `Winkel ändern (${slant.angle >= 89 ? "senkrecht" : `${Math.round(slant.angle)}°`})`, title: "Höhensprung steiler, flacher oder senkrecht" });
        b.addEventListener("click", () => tilt.open());
        floatEdit.append(b);
      }
      if (e.type === "pipe" || e.bundle || (e.type === "duct" && e.medium === "kabel")) {
        const comp = h("button", { type: "button", id: "pl-fe-comp", class: "pl-fe-comp", text: e.type === "duct" && !e.bundle ? "Was liegt im Kanal?" : "Was läuft mit?", title: "Begleitleitungen (Kältemittel, Kabelkanal, Kondensat, Strom, zweite Leitung) ergänzen oder entfernen" });
        comp.addEventListener("click", () => mouseMenu.companions(e.id, true));
        floatEdit.append(comp);
      }
    }
  }
  if (e.type === "device") {
    // Gerät: Einstellen-Menü offen → keine zweite Leiste daneben
    if (mouseMenu.deviceOpenFor() === e.id) { floatEdit.hidden = true; return; }
    if (!floatEdit.querySelector("#pl-fe-dev")) {
      const dv = h("button", { type: "button", id: "pl-fe-dev", class: "primary", text: "Drehen / Größe", title: "Gerät drehen und Größe einstellen (auch per Doppelklick aufs Gerät)" });
      dv.addEventListener("click", () => mouseMenu.device(e.id));
      floatEdit.append(dv);
    }
  }
  const hs = handlesOf(e);
  const anchor = floatAnchor ?? hs[hs.length - 1];
  const s = canvas.viewport.toScreen(anchor);
  floatEdit.hidden = false;
  const p = clamp({ x: s.x + 16, y: s.y + 16 }, floatEdit);
  floatEdit.style.left = `${p.x}px`; floatEdit.style.top = `${p.y}px`;
}
/** „Erweitern“: Leitung am Ende, das näher am Antipppunkt liegt, weiterzeichnen. */
function extendSelected(): void {
  const e = editor.findElement(editor.selection);
  if (!e || (e.type !== "pipe" && e.type !== "duct") || locked(e)) return;
  const a = floatAnchor ?? e.points[e.points.length - 1];
  let atStart = dist(a, e.points[0]) < dist(a, e.points[e.points.length - 1]);
  // dieses Ende geht schon in einem anderen Geschoss weiter: das andere nehmen
  if (floorOf(e, atStart)) { if (floorOf(e, !atStart)) { toast("Beide Enden gehen schon in einem anderen Geschoss weiter."); return; } atStart = !atStart; }
  const tid: ToolId = e.type === "pipe" ? "pipe" : e.medium === "kabel" ? "cable" : "duct";
  if (e.type === "pipe") template.pipeKind = e.kind; else if (e.medium !== "kabel") { template.medium = e.medium; template.ductShape = e.shape; }
  setTool(tid);
  (tools[tid] as PolylineTool).beginExtend(e, atStart);
  toast(`Weiterzeichnen am ${atStart ? "Anfang" : "Ende"}: Punkte antippen, dann „Setzen“.`);
}

function updateHintActions(): void {
  const t = tools[currentTool];
  const box = $("pl-hint-actions");
  box.hidden = !(t instanceof PolylineTool && t.pts.length > 0);
}
$("pl-poly-done").addEventListener("click", () => { const t = tools[currentTool]; if (t instanceof PolylineTool) t.finish(); });
$("pl-poly-back").addEventListener("click", () => { const t = tools[currentTool]; if (t instanceof PolylineTool) t.removeLast(); });
// Werkzeug im Menüband gewählt: offene Frage an der Maus (Was läuft mit?/Konsole) schließen, sie steht nicht im Weg
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-ptool]")) b.addEventListener("click", () => { mouseMenu.dismissFixed(); setTool(b.dataset.ptool as ToolId); if ((currentTool === "pipe" || currentTool === "cable") && currentTool === b.dataset.ptool) toolBox.open(currentTool); });

const active = (p: PlanProject) => p.pages.find((x) => x.id === p.activePageId)!;

function hitTest(w: Point, r: number): string | null {
  // Symbole (Geräte, Formteile, Messstrecken) vor Leitungen, damit angeschlossene Leitungen sie nicht verdecken
  const els = [...editor.page.elements].sort((a, b) => Number(a.type !== "pipe" && a.type !== "duct") - Number(b.type !== "pipe" && b.type !== "duct"));
  for (let i = els.length - 1; i >= 0; i--) {
    const e = els[i];
    if (!visible(e) || locked(e)) continue;
    if (e.type === "note" && (distToSeg(w, e.tip, e.at) <= r || noteTextHit(e, w))) return e.id;
    if (e.type === "measure" && distToSeg(w, e.a, e.b) <= r) return e.id;
    if (e.type === "fitting" && dist(w, e.at) <= r + (18 * fittingScale({ vp: canvas.viewport, page: editor.page })) / canvas.viewport.scale) return e.id;
    if (e.type === "device" && deviceAt(w, r * canvas.viewport.scale)?.id === e.id) return e.id;
    if (e.type === "edev" && Math.hypot(e.at.x + Math.cos(((e.dir ?? 0) * Math.PI) / 180) * (e.dir === undefined ? 0 : 8) / canvas.viewport.scale - w.x, e.at.y + Math.sin(((e.dir ?? 0) * Math.PI) / 180) * (e.dir === undefined ? 0 : 8) / canvas.viewport.scale - w.y) <= r + 8 / canvas.viewport.scale) return nearestEl(w, e.id);
    if (e.type === "pipe" && distToPolyline(w, e.points) <= r) return e.id;
    if (e.type === "duct") {
      const half = e.shape === "round" ? e.diameter : e.width;
      const extra = editor.page.calibration ? (half ?? ductPlaceholder(e)) / 2 : 6 / canvas.viewport.scale;
      if (distToPolyline(w, e.points) <= r + extra) return e.id;
    }
  }
  // Gebäudeelemente liegen unter allem anderen
  const b = building.buildingAt(w);
  if (b && !locked(b)) return b.id;
  return null;
}
/** dicht nebeneinander liegende Dosen: die nächste zählt, nicht die oberste */
function nearestEl(w: Point, id: string): string {
  let best = id, bd = Infinity;
  for (const e of editor.page.elements) if (e.type === "edev" && visible(e)) { const d = dist(e.at, w); if (d < bd) { bd = d; best = e.id; } }
  return best;
}
function visible(e: PlanElement): boolean { return editor.page.layers[layerOf(e)].visible && onLevel(editor.page, e, activeLevel(editor.page).id); }
function locked(e: PlanElement): boolean { return editor.page.layers[layerOf(e)].locked; }
/** Neues Element: ist seine Ebene ausgeblendet oder gesperrt, wird sie wieder eingeblendet bzw. entsperrt. */
function addElement(label: string, e: PlanElement): void {
  const l = layerOf(e);
  const st = editor.page.layers[l];
  const wasOff = !st.visible || st.locked;
  if (hasLevels(editor.page)) e.level = activeLevel(editor.page).id;
  if ((e.type === "pipe" || e.type === "duct") && nextJoin) { if (!nextJoin.floor) e.join = nextJoin; adoptFromJoined(e, nextJoin); }
  const join = (e.type === "pipe" || e.type === "duct") ? nextJoin : null;
  nextJoin = null;
  editor.commit(label, (p) => {
    const pg = active(p);
    pg.elements.push(e);
    pg.layers[l] = { visible: true, locked: false };
    // Begleitleitungen der fortgesetzten Leitung auf derselben neuen Bahn mitführen
    if (join && (e.type === "pipe" || e.type === "duct")) {
      continueBundle(pg, e, join, pageOfJoin(p, join));
      if (join.floor) linkFloors(p, { page: join.floor, id: join.id, atStart: join.atStart }, { page: pg.id, id: e.id, atStart: true });
    }
    // Standard „Doppelleitung“: beide Rohre in einem Zug
    else if (e.type === "pipe" && e.kind === "kaelte-saug" && sizes().twin) { addCompanions(p, e.id, "kaelte-fluessig", { second: true, refr: false, duct: false, cond: false, elec: false }, sized); markTwins(p, e.id, true); }
    if (e.type === "pipe") growOutdoor(pg);
  });
  if (e.type === "pipe" || e.type === "duct") lastLine = e.id;
  if (climbing) { askLater ||= !join; return; }
  if (e.type === "pipe" || e.type === "duct") afterLineCreated(e, !!join && !askLater, !!join?.floor);
  askLater = false;
  if (e.type === "device") afterDevicePlaced(e);
  editor.select(e.id);
  // Nach dem Anlegen zurück auf „Auswählen“, damit ein weiterer Klick nichts Neues setzt
  queueMicrotask(() => { if (currentTool !== "select") setTool("select"); editor.select(e.id); });
  if (wasOff) toast(`Die Gruppe „${LAYER_LABEL[l]}“ war aus- oder gesperrt und ist jetzt wieder eingeblendet und bearbeitbar.`);
}
/** Grundriss, der auf der aktuellen Ebene zu sehen ist (eigener Grundriss der Ebene oder der des Blatts). */
function curBg(page: PlanPage = editor.page) {
  return levelBackground(page, activeLevel(page));
}
function bgRect(page: PlanPage) {
  const cb = curBg(page)!;
  const bg = cb.bg, s = cb.mmPerPx;
  const x = bg.x ?? 0, y = bg.y ?? 0;
  return { minX: x, maxX: x + bg.widthPx * s, minY: y - bg.heightPx * s, maxY: y };
}
function insideBackground(w: Point): boolean {
  if (!curBg()) return false;
  const r = bgRect(editor.page);
  return w.x >= r.minX && w.x <= r.maxX && w.y >= r.minY && w.y <= r.maxY;
}

/* ---------------- Zeichnen ---------------- */
function render(): void {
  const page = editor.page;
  const vp = canvas.viewport;
  renderLegend();
  // Hintergrund
  const cb = curBg(page);
  if (cb && page.backgroundVisible && editor.assets[cb.bg.assetId]) {
    if (shownAsset !== cb.bg.assetId) {
      bgImage.setAttribute("href", editor.assets[cb.bg.assetId]);
      shownAsset = cb.bg.assetId;
    }
    const r = bgRect(page);
    const tl = vp.toScreen({ x: r.minX, y: r.maxY });
    bgImage.setAttribute("x", String(tl.x));
    bgImage.setAttribute("y", String(tl.y));
    bgImage.setAttribute("width", String((r.maxX - r.minX) * vp.scale));
    bgImage.setAttribute("height", String((r.maxY - r.minY) * vp.scale));
    bgImage.setAttribute("opacity", String(cb.bg.opacity));
    bgImage.style.display = "";
  } else {
    bgImage.style.display = "none";
  }
  $("pl-canvas-host").classList.toggle("has-bg", bgImage.style.display !== "none");
  gridStepWorld();
  // Elemente
  const g = canvas.contentLayer;
  g.replaceChildren();
  const inEl = area() === "elektro", showEl = page.layers.elektro.visible, el = showEl && (inEl || page.elements.some((e) => e.type === "edev")) ? elView(page) : null;
  const many = isMany(page), house = (e: PlanElement) => e.type === "wall" || e.type === "opening";
  const dctx: DrawCtx = { vp, page, walls: wallMap(page.elements), light: elLight(), el, isSelected: (id) => editor.isSelected(id), net: networkOf(page), len: (l) => formatPlanLength(l, page, unit()), fmt: (mm) => formatPlanNumber(mm, "mm") };
  // Zeichenreihenfolge: Kanäle, Leitungen, Formteile, Geräte, Messstrecken (Symbole über den Leitungen)
  const ORDER: Record<PlanElement["type"], number> = { ceiling: -3, wall: -2, opening: -1, duct: 0, pipe: 1, fitting: 2, device: 3, edev: 3, measure: 4, note: 5 };
  const ordered = page.elements.map((e, i) => ({ e, i })).sort((a, b) => ORDER[a.e.type] - ORDER[b.e.type] || a.i - b.i).map((x) => x.e);
  const lvl = activeLevel(page);
  if (hasLevels(page)) {
    // Ebene als leicht farbige, durchscheinende Fläche; andere Ebenen nur ganz blass
    const tint = svgEl("rect", { x: -vp.width, y: -vp.height, width: vp.width * 3, height: vp.height * 3, fill: lvl.color, "fill-opacity": lvl.id === groundLevel(page).id ? 0.04 : 0.1, class: "pl-level-tint", "pointer-events": "none" });
    g.append(tint);
    // Im Grundriss gemessen: Die Leitung wechselt die Höhe, Wände und alle Stücke sollen zusammen zu erkennen sein
    const ghost = svgEl("g", { class: "pl-level-ghost", opacity: page.survey?.on ? 0.75 : 0.16, "pointer-events": "none" });
    const gctx: DrawCtx = { ...dctx, isSelected: () => false };
    const rest = ordered.filter((e) => page.layers[layerOf(e)].visible && !onLevel(page, e, lvl.id) && e.type !== "measure" && e.type !== "note");
    if (many) drawMany(ghost, rest, gctx); else for (const e of rest) drawElement(ghost, e, gctx);
    g.append(ghost);
  }
  // Dachschrägen gelten für alle Ebenen: Auch oben will man sehen, wo es niedrig wird
  if (page.layers.gebaeude.visible) drawRoofs(g, slopesOf(page), vp);
  netUi.under(g, dctx);
  let netDone = false;
  const netOnce = () => { if (!netDone) { netDone = true; drawNet(g, dctx, { levelId: lvl.id, visible, labels: netUi.on }); if (el && inEl) { drawRooms(g, dctx); drawCables(g, dctx); } } };
  let lot = many ? ordered.filter((e) => house(e) && visible(e) && !live?.marked.has(e.id)) : null;
  for (const e of ordered) {
    if (!visible(e)) continue;
    if (lot && ORDER[e.type] >= ORDER.wall) { drawMany(g, lot, dctx); lot = null; }
    if (many && house(e) && !live?.marked.has(e.id)) continue;
    if (ORDER[e.type] > ORDER.pipe) netOnce(); // Kreuzungen und Formteile über den Leitungen, unter den Geräten
    // Vorschau (gemeinsamer Raum): neue und geänderte Bauteile gelb hinterlegen
    if (live?.marked.has(e.id)) drawMark(g, e, vp, page);
    if (e.type !== "measure") {
      // Bauteile anderer Bereiche bleiben zu sehen, treten aber zurück
      const other = !belongs(elementAreas(e), area()) && !editor.isSelected(e.id), at = other ? svgEl("g", { class: "pl-other", opacity: 0.35 }) : g;
      if (other) g.append(at);
      drawElement(at, e, dctx);
      continue;
    }
    const A = vp.toScreen(e.a), B = vp.toScreen(e.b);
    const sel = editor.isSelected(e.id);
    g.append(svgEl("line", { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: "pl-measure" + (sel ? " selected" : ""), "data-id": e.id }));
    const len = Math.hypot(B.x - A.x, B.y - A.y) || 1;
    const nx = -(B.y - A.y) / len, ny = (B.x - A.x) / len;
    for (const P of [A, B]) g.append(svgEl("line", { x1: P.x - nx * 7, y1: P.y - ny * 7, x2: P.x + nx * 7, y2: P.y + ny * 7, class: "pl-measure" }));
    const t = svgEl("text", { x: (A.x + B.x) / 2 + nx * 12, y: (A.y + B.y) / 2 + ny * 12, class: "pl-label" + (page.calibration ? "" : " pl-unknown"), "text-anchor": "middle" });
    t.textContent = formatPlanLength(dist(e.a, e.b), page, unit());
    g.append(t);
    if (sel && !editor.multi.length) for (const P of [A, B]) g.append(svgEl("circle", { cx: P.x, cy: P.y, r: 7, class: "handle" }));
  }
  netOnce();
  if (el && inEl) { drawTags(g, dctx); drawGhosts(g, dctx); }
  if (netUi.on && page.layers.gebaeude.visible) drawPasses(g, dctx, lvl.id);
  if (hasLevels(page)) drawLevelMarks(g, page, lvl.id, vp, { highlight: currentTool === "select" || currentTool === "pipe" || currentTool === "duct" || currentTool === "cable", ...(page.house ? { floors: { ends: currentTool === "pipe" || currentTool === "duct" || currentTool === "cable" ? floorEnds(editor.project, page).filter((le) => lineToolKind(le.line) === currentTool && !(tools[currentTool] as PolylineTool).pts.length) : [], name: (id) => { const x = editor.project.pages.find((q) => q.id === id); return x ? storeyName(x) : ""; } } } : {}) });
  if (currentTool === "select" || currentTool === "duct") drawFittingPorts(g, page, lvl.id, vp);
  drawConnectMarks(g);
  netUi.over(g, dctx, lvl.id);
  tidyLabels(g);
  const selEl = editor.findElement(editor.selection);
  if (selEl && selEl.type !== "measure" && selEl.type !== "edev") drawHandles(g, vp, handlesOf(selEl));
  if (!pendingCalibration) document.getElementById("pl-cal-pop")?.remove();
  if (pendingCalibration) {
    const A = vp.toScreen(pendingCalibration.a), B = vp.toScreen(pendingCalibration.b);
    g.append(svgEl("line", { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: "pl-calibration" }));
  }
  renderOver();
  renderStatus();
  netUi.update();
  levelsUi.renderStack();
  applyGridOpacity();
  update3dButton();
}
/** Nur, was der Maus folgt: Vorschau des Werkzeugs und Knöpfe daneben. Der Plan selbst bleibt stehen, solange sich an ihm nichts ändert. */
function renderOver(): void {
  const o = canvas.overlayLayer;
  o.replaceChildren();
  tools[currentTool].overlay(o);
  drawSurveyMarks(o); stand.draw(o);
  updateFloats();
  mouseMenu.update();
}
canvas.onViewChange = () => render();
canvas.glideWheel = true;
canvas.onGlide = (t) => { if (t) { bgLayer.setAttribute("transform", t); updateFloats(); mouseMenu.update(); } else bgLayer.removeAttribute("transform"); };
canvas.onCursor = (w) => {
  const el = $("pl-status-cursor");
  if (!w) return void (el.textContent = "");
  const page = editor.page;
  el.textContent = page.calibration ? `x ${formatPlanNumber(w.x, unit())}  y ${formatPlanNumber(w.y, unit())} ${unit()}` : "";
};
function renderStatus(): void {
  const page = editor.page;
  const el = $("pl-status-scale");
  el.textContent = page.calibration ? `Maßstab: ${page.calibration.note}` : "Maßstab fehlt – Längen sind unbekannt";
  el.className = page.calibration ? "" : "pl-warn-text";
  $<HTMLButtonElement>("pl-undo").disabled = !editor.canUndo();
  $<HTMLButtonElement>("pl-redo").disabled = !editor.canRedo();
  $<HTMLButtonElement>("pl-undo").title = editor.canUndo() ? `Rückgängig: ${editor.undoLabel()} (Strg+Z)` : "Nichts rückgängig zu machen";
  $<HTMLButtonElement>("pl-redo").title = editor.canRedo() ? `Wiederholen: ${editor.redoLabel()} (Strg+Y)` : "Nichts zu wiederholen";
  $<HTMLButtonElement>("pl-delete").disabled = !editor.selectedIds().length;
}

function fitAll(tight = false): void {
  const page = editor.page;
  const pts: Point[] = page.elements.flatMap((e) => {
    // der Text zur Fußbodenheizung hat mehrere Zeilen und steht unter dem Raum
    if (e.type === "note" && e.id.startsWith("fbh-")) return [e.tip, { x: e.at.x, y: e.at.y - 1300 }];
    // Geräte der Heizung stehen oft allein auf dem Blatt: mit ihrer ganzen Größe und Beschriftung zeigen
    if (e.type !== "device" || !HEAT_DEVICES.includes(e.kind)) return handlesOf(e);
    const mm = placeholderDevice(e), r = Math.max(e.width ?? mm.w, e.depth ?? mm.h) / 2; return [{ x: e.at.x - r, y: e.at.y - r - 250 }, { x: e.at.x + r, y: e.at.y + r }];
  });
  // vom Gebäude zählt das Haus, nicht der ganze Garten
  if (curBg(page) && !(page.house && pts.length)) {
    const r = bgRect(page);
    pts.push({ x: r.minX, y: r.minY }, { x: r.maxX, y: r.maxY });
  }
  if (!pts.length) {
    // leeres Blatt: 20 m × 12 m bzw. 2000 × 1200 Bildpunkte
    const s = page.calibration ? 1000 : 100;
    canvas.viewport.fitRect(-s, -s, 20 * s, 12 * s);
  } else {
    // Schleife statt Math.min(...): bei zehntausenden Punkten bricht der Aufruf sonst ab
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    canvas.viewport.fitRect(x0, y0, x1, y1, tight ? 8 : 30);
  }
  canvas.render();
}

/* ---------------- Foto ausrichten und entzerren ---------------- */
function mul(A: number[], B: number[]): Mat3 {
  const r: number[] = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r.push(A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]);
  return r as Mat3;
}
const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
let photoBusy = false;
/**
 * Wendet eine Bildumrechnung (aktuelle Bildpunkte → neue Bildpunkte) auf den Fotohintergrund an:
 * neues Bild, gezeichnete Elemente werden mitgeführt, Original bleibt erhalten.
 */
async function transformPhoto(H: Mat3, outW: number, outH: number, step: string, scale: { mmPerPx: number; note: string } | "keep" | null, plane: { widthMm: number; heightMm: number } | null | "keep"): Promise<void> {
  const page = editor.page;
  const bg = page.background;
  if (!bg || photoBusy) return;
  photoBusy = true;
  toast("Foto wird umgerechnet …");
  try {
    const src = await loadImageData(editor.assets[bg.assetId]);
    const url = imageDataToUrl(warpImage(src, H, outW, outH));
    const assetId = newId("bild");
    editor.assets[assetId] = url;
    const oldK = k(page), ox = bg.x ?? 0, oy = bg.y ?? 0;
    const newK = scale === "keep" ? oldK : scale ? scale.mmPerPx : 1;
    const map = (w: Point): Point => {
      const q = applyH(H, { x: (w.x - ox) / oldK, y: (oy - w.y) / oldK });
      return { x: q.x * newK, y: -q.y * newK };
    };
    editor.commit(step, (pr) => {
      const pg = active(pr);
      const b = pg.background!;
      for (const e of pg.elements) mapElement(e, map);
      pg.background = {
        ...b, assetId, widthPx: outW, heightPx: outH, x: 0, y: 0,
        originalAssetId: b.originalAssetId ?? b.assetId,
        originalWidthPx: b.originalWidthPx ?? b.widthPx, originalHeightPx: b.originalHeightPx ?? b.heightPx,
        photoSteps: [...(b.photoSteps ?? []), step],
        fromOriginal: mul(H, b.fromOriginal ?? IDENTITY),
        plane: plane === "keep" ? b.plane : plane,
      };
      if (scale !== "keep") pg.calibration = scale ? { mmPerPx: scale.mmPerPx, method: "rectified", note: scale.note } : null;
    });
    fitAll();
    toast(`${step}. Das Original bleibt erhalten.`);
  } catch (e) {
    toast(e instanceof Error ? e.message : "Umrechnen fehlgeschlagen.", "error");
  } finally {
    photoBusy = false;
  }
}
function rotatePhoto(deg: number): void {
  const bg = editor.page.background;
  if (!bg) return;
  const r = rotationPlan(bg.widthPx, bg.heightPx, deg);
  void transformPhoto(r.H, r.outW, r.outH, `Foto um ${(Math.round(Math.abs(deg) * 10) / 10).toString().replace(".", ",")}° ${deg > 0 ? "im Uhrzeigersinn" : "gegen den Uhrzeigersinn"} gedreht`, "keep", "keep");
}
async function straightenPhoto(a: Point, b: Point): Promise<void> {
  const deg = straightenAngle(worldToImg(a), worldToImg(b));
  setTool("select");
  if (Math.abs(deg) < 0.05) { toast("Die Kante liegt schon gerade."); return; }
  rotatePhoto(Math.round(deg * 100) / 100);
}
let photoToolsOpen = false;
function photoSection(): HTMLElement {
  const page = editor.page;
  const bg = page.background;
  if (!bg) return h("div");
  const sec = h("details", { class: "pl-details", id: "pl-photo-tools" }, h("summary", { text: "Bild drehen, ausrichten und entzerren" }));
  if (page.kind === "photo" || (bg.photoSteps?.length && !isCut(bg)) || pendingRectify || photoToolsOpen) (sec as HTMLDetailsElement).open = true;
  sec.addEventListener("toggle", () => (photoToolsOpen = (sec as HTMLDetailsElement).open));
  const btn = (id: string, text: string, fn: () => void, cls = "") => { const b = h("button", { type: "button", id, text, class: cls }); b.addEventListener("click", fn); return b; };
  if (bg.photoSteps?.length) {
    const ul = h("ul", { class: "pl-steps" });
    for (const s of bg.photoSteps) ul.append(h("li", { text: s }));
    sec.append(h("p", { class: "help", text: "Bisher:" }), ul);
  } else sec.append(h("p", { class: "help", text: "Das Bild ist unverändert. Vor allem für Fotos: drehen, an einer Kante gerade ausrichten oder schräg fotografierte Flächen entzerren. Für Maße: eine rechteckige Fläche bekannter Größe entzerren (Wand, Tor, Fenster). Die Maße gelten danach nur in der Ebene dieser Fläche." }));
  sec.append(
    h("div", { class: "edge-actions" }, btn("pl-photo-rot-l", "↺ 90°", () => rotatePhoto(-90)), btn("pl-photo-rot-r", "↻ 90°", () => rotatePhoto(90)), btn("pl-photo-straighten", "An Kante ausrichten", () => setTool("straighten"))),
    h("div", { class: "edge-actions" }, btn("pl-photo-rect4", "Fläche entzerren: 4 Ecken", () => setTool("rect4"), "primary"), btn("pl-photo-edges", "… über 2 Kantenpaare", () => setTool("rectEdges"))),
  );
  if (pendingRectify) {
    const wIn = h("input", { id: "pl-rect-w", type: "text", inputmode: "decimal", autocomplete: "off", placeholder: `z. B. 2,4 ${unit()}` }) as HTMLInputElement;
    const hIn = h("input", { id: "pl-rect-h", type: "text", inputmode: "decimal", autocomplete: "off", placeholder: `z. B. 1,2 ${unit()}` }) as HTMLInputElement;
    const err = h("div", { class: "field-error", role: "alert" });
    const go = btn("pl-rect-ok", "Entzerren", () => {
      const tw = wIn.value.trim(), th = hIn.value.trim();
      let wmm: number | null = null, hmm: number | null = null;
      if (tw || th) {
        const rw = parsePlanLength(tw, unit()), rh = parsePlanLength(th, unit());
        if (!rw.ok) return void (err.textContent = `Breite: ${rw.error}`);
        if (!rh.ok) return void (err.textContent = `Höhe: ${rh.error}`);
        wmm = rw.mm; hmm = rh.mm;
      } else if (!approx.checked) return void (err.textContent = "Bitte Breite und Höhe der Fläche eintragen – oder „Maße unbekannt“ wählen.");
      const b = editor.page.background!;
      let plan;
      try { plan = planRectify(pendingRectify!.corners, b.widthPx, b.heightPx, wmm, hmm); } catch (e) { return void (err.textContent = e instanceof Error ? e.message : String(e)); }
      const dims = wmm && hmm ? `${formatPlanNumber(wmm, unit())} × ${formatPlanNumber(hmm, unit())} ${unit()}` : null;
      const step = dims ? `Perspektive entzerrt über Fläche ${dims}${plan.cropped ? " (Randbereiche abgeschnitten)" : ""}` : `Perspektive ungefähr entzerrt (Maße unbekannt)${plan.cropped ? ", Randbereiche abgeschnitten" : ""}`;
      pendingRectify = null;
      setTool("select");
      void transformPhoto(plan.H, plan.outW, plan.outH, step, plan.pxPerMm ? { mmPerPx: 1 / plan.pxPerMm, note: `aus entzerrter Fläche ${dims} – gilt nur in dieser Ebene` } : null, wmm && hmm ? { widthMm: wmm, heightMm: hmm } : null);
    }, "primary");
    const approx = h("input", { type: "checkbox", id: "pl-rect-approx" }) as HTMLInputElement;
    const cancel = btn("pl-rect-cancel", "Abbrechen", () => { pendingRectify = null; setTool("select"); });
    sec.append(h("div", { class: "pl-cal" },
      h("p", { text: pendingRectify.from === "edges" ? "Vier Kanten gewählt." : "Vier Ecken gewählt." }),
      h("div", { class: "field" }, h("label", { for: "pl-rect-w", text: "Breite der Fläche in Wirklichkeit" }), wIn),
      h("div", { class: "field" }, h("label", { for: "pl-rect-h", text: "Höhe der Fläche in Wirklichkeit" }), hIn),
      h("label", { class: "toggle" }, approx, " Maße unbekannt – nur die Perspektive ungefähr gerade richten (danach kein Maßstab)"),
      err, h("div", { class: "edge-actions" }, go, cancel)));
  }
  const more: HTMLElement[] = [];
  if (bg.originalAssetId && !isCut(bg)) more.push(btn("pl-photo-reset", "Original wiederherstellen", () => {
    const b = editor.page.background!;
    const inv = invert((b.fromOriginal ?? IDENTITY) as Mat3);
    const oldK = k(editor.page), ox = b.x ?? 0, oy = b.y ?? 0;
    editor.commit("Foto-Original wiederherstellen", (pr) => {
      const pg = active(pr);
      const cur = pg.background!;
      // Elemente zurück in die Bildpunkte des Originals (ohne Maßstab: Welt = Bildpunkte)
      for (const e of pg.elements) mapElement(e, (w) => { const q = applyH(inv, { x: (w.x - ox) / oldK, y: (oy - w.y) / oldK }); return { x: q.x, y: -q.y }; });
      pg.background = { ...cur, assetId: cur.originalAssetId!, widthPx: cur.originalWidthPx ?? cur.widthPx, heightPx: cur.originalHeightPx ?? cur.heightPx, x: 0, y: 0, originalAssetId: undefined, originalWidthPx: undefined, originalHeightPx: undefined, photoSteps: [], fromOriginal: undefined, plane: undefined };
      pg.calibration = null;
    });
    fitAll();
    toast("Original wiederhergestellt. Der Maßstab muss neu festgelegt werden.");
  }));
  more.push(btn("pl-photo-more", "Weitere Fläche aus diesem Foto", () => {
    const b = editor.page.background!;
    const n = editor.project.pages.filter((x) => x.kind === "photo").length + 1;
    const pg = makePage("photo", `Fläche ${n}`); // eigenes Blatt mit demselben Original
    pg.background = { assetId: b.originalAssetId ?? b.assetId, name: b.name, source: "image", widthPx: b.originalWidthPx ?? b.widthPx, heightPx: b.originalHeightPx ?? b.heightPx, locked: true, opacity: 1, x: 0, y: 0 };
    editor.commit("Weitere Fläche aus Foto", (pr) => { pr.pages.push(pg); pr.activePageId = pg.id; });
    fitAll();
    toast(`Neues Blatt „${pg.name}“ mit demselben Original. Jetzt die nächste Fläche entzerren.`);
  }));
  sec.append(h("div", { class: "edge-actions" }, ...more));
  return sec;
}

/* ---------------- Maßstab ---------------- */
/** Skaliert alle Inhalte der Seite, wenn sich mm je Bildpunkt ändert. */
function applyScale(page: PlanPage, newMmPerPx: number, method: "known-length" | "pdf-scale" | "image-size", note: string): void {
  const f = newMmPerPx / k(page);
  for (const e of page.elements) scaleElement(e, f);
  if (page.background) { page.background.x = (page.background.x ?? 0) * f; page.background.y = (page.background.y ?? 0) * f; }
  page.calibration = { mmPerPx: newMmPerPx, method, note };
}

/* ---------------- Seitenleiste ---------------- */
// Eigenschaften-Leiste (bkbCAD X): Kopf mit Sprungregistern, darunter der Inhalt
const panelHost = $("pl-panel");
const panel = h("div", { id: "pl-panel-body" });
const byTitle = (t: string) => () => [...panel.querySelectorAll("h2")].find((x) => x.textContent?.startsWith(t)) ?? null;
panelHost.append(propertiesHeader(panelHost, [
  { label: "Auswahl", find: () => panel.querySelector("section") },
  { label: "Blätter", find: byTitle("Blätter") },
  { label: "Prüfung", find: byTitle("Hinweise") },
  { label: "Projekt", find: byTitle("Projektdaten") },
]), panel);
let afterPanel: () => void = () => {};
/** zuletzt angeklickte/platzierte Elemente – stehen in der rechten Leiste ganz oben */
const recent = new RecentList();
let panelLater = false;
panel.addEventListener("focusout", () => { if (panelLater) setTimeout(() => { if (panelLater) renderPanel(); }, 0); });
/** Eingabe der eigenen Person nicht unterbrechen, wenn gerade Änderungen der anderen ankommen */
function renderPanelRemote(): void {
  const a = document.activeElement;
  if (a && panel.contains(a) && a.matches("input[type=text], input[type=number], textarea, select")) { panelLater = true; afterPanel(); return; }
  renderPanel();
}
function renderPanel(): void {
  panelLater = false;
  const focusId = document.activeElement && panel.contains(document.activeElement) ? document.activeElement.id : null;
  const fresh = recent.touch(editor.selection);
  const drawingTool = currentTool === "pipe" || currentTool === "duct" || currentTool === "cable" || currentTool === "fitting" || currentTool === "device" || currentTool === "note";
  const sel = selectionSection();
  // Ausgewähltes bzw. gerade platziertes Element (oder die Vorlage beim Zeichnen) ganz oben
  const top = editor.selection || drawingTool;
  panel.replaceChildren(...planCmdHelpSection(), ...(planCmdHelp || top ? [] : clipSection(null)), ...(editor.page.kind === "photo" ? [] : [area() === "elektro" ? electroGuide() : levelsUi.guideSection()]), ...(top ? [sel] : []), pagesSection(), levelsUi.section(), backgroundSection(), scaleSection(), ...(top ? [] : [sel]), layersSection(), issuesSection(), legendSection(), metaSection(), revisionsSection());
  if (fresh) panelHost.scrollTop = 0;
  afterPanel();
  if (focusId) {
    const el = document.getElementById(focusId) as HTMLInputElement | null;
    if (el) { el.focus(); if ("value" in el && el.type === "text") el.setSelectionRange?.(el.value.length, el.value.length); }
  }
}

function section(title: string, ...children: (Node | string)[]): HTMLElement {
  return h("section", { class: "panel-section" }, h("h2", { text: title }), ...children);
}

function pagesSection(): HTMLElement {
  const pages = editor.project.pages;
  const list = h("div", { class: "pl-pages" });
  for (const p of pages) {
    const b = h("button", { type: "button", class: "pl-page" + (p.id === editor.project.activePageId ? " active" : ""), text: p.name, title: p.kind === "photo" ? "Foto-Blatt" : "Plan-Blatt" });
    if (live?.marked.size && p.elements.some((e) => live!.marked.has(e.id))) b.classList.add("pl-page-fresh");
    if (p.kind === "photo") b.prepend(h("span", { class: "pl-page-tag", text: "Foto" }));
    b.addEventListener("click", () => switchPage(p.id));
    list.append(b);
  }
  const add = h("button", { type: "button", id: "pl-add-page", text: "+ Neues Blatt" });
  add.addEventListener("click", () => {
    const page = makePage("plan", `Blatt ${pages.length + 1}`);
    editor.commit("Blatt hinzufügen", (pr) => { pr.pages.push(page); pr.activePageId = page.id; });
    fitAll();
  });
  const page = editor.page;
  const name = h("input", { id: "pl-page-name", type: "text", value: page.name, autocomplete: "off" });
  name.addEventListener("change", () => {
    const v = name.value.trim();
    if (v && v !== page.name) editor.commit("Blatt umbenennen", (pr) => (active(pr).name = v));
  });
  const del = h("button", { type: "button", id: "pl-del-page", class: "danger", text: "Blatt löschen" });
  del.disabled = pages.length <= 1;
  del.addEventListener("click", () => {
    if (!confirm(`„${page.name}“ mit allen Einzeichnungen löschen? (Rückgängig ist möglich.)`)) return;
    editor.commit("Blatt löschen", (pr) => {
      pr.pages = pr.pages.filter((x) => x.id !== page.id);
      pr.activePageId = pr.pages[0].id;
    });
    fitAll();
  });
  return section("Blätter",
    h("p", { class: "help", text: "Jedes Blatt hat einen eigenen Hintergrund (Hallenplan, Grundriss oder Foto) und einen eigenen Maßstab." }),
    list, h("div", { class: "edge-actions" }, add),
    h("div", { class: "field" }, h("label", { for: "pl-page-name", text: "Name des Blatts" }), name), h("div", { class: "edge-actions" }, del));
}

function switchPage(id: string, fit = true): void {
  if (editor.project.activePageId === id) return;
  editor.project.activePageId = id; // Blattwechsel ist kein Rückgängig-Schritt
  editor.selection = null;
  pendingCalibration = null;
  editor.notify();
  if (fit) fitAll();
}

const fileBg = h("input", { type: "file", id: "pl-file-bg", accept: ACCEPT_PLAN, hidden: "" });
document.body.append(fileBg);
const fileLevelBg = h("input", { type: "file", id: "pl-file-level-bg", accept: ACCEPT_PLAN, hidden: "" });
document.body.append(fileLevelBg);
fileLevelBg.addEventListener("change", () => {
  const f = fileLevelBg.files?.[0];
  fileLevelBg.value = "";
  if (f) void loadBackgroundFile(f, activeLevel(editor.page).id);
});
let pdfPageWanted = 1;
fileBg.addEventListener("change", () => {
  const f = fileBg.files?.[0];
  fileBg.value = "";
  if (f) void loadBackgroundFile(f);
});
/** Papierplan abfotografieren: am Handy die Kamera, am PC ein Foto aussuchen */
const filePhoto = h("input", { type: "file", id: "pl-file-photo", accept: "image/*", hidden: "" });
document.body.append(filePhoto);
filePhoto.addEventListener("change", () => {
  const f = filePhoto.files?.[0];
  filePhoto.value = "";
  if (f) void loadPlanPhoto(f);
});
function photographPlan(): void {
  if (viewOnly()) { toast("Du kannst hier gerade nur ansehen.", "error"); return; }
  const page = editor.page, upper = activeLevel(page).id !== groundLevel(page).id, there = upper ? activeLevel(page).background : page.background;
  if (page.kind === "plan" && !page.camera && there && page.elements.length && !confirm("Der Hintergrund wird ersetzt. Die Einzeichnungen bleiben, passen aber evtl. nicht mehr dazu. Fortfahren?")) return;
  if (document.documentElement.classList.contains("m")) filePhoto.setAttribute("capture", "environment"); else filePhoto.removeAttribute("capture");
  filePhoto.click();
}
async function loadPlanPhoto(f: File): Promise<void> {
  const page = editor.page.id;
  try {
    const img = await (await import("./planPhoto")).straightenPhoto(f, { again: () => filePhoto.click() });
    if (!img || img === "so") return;
    if (viewOnly() || editor.page.id !== page) { toast("Der Plan hat sich geändert. Bitte noch einmal fotografieren.", "error"); return; }
    const l = activeLevel(editor.page);
    await loadBackgroundFile(f, l.id !== groundLevel(editor.page).id ? l.id : undefined, img);
  } catch (e) { checkFresh(); toast((e as Error).message || "Das Foto konnte nicht geladen werden.", "error"); }
}
/** Hochgeladenes Handyfoto vom Papierplan: anbieten, es gerade auszurichten (Scans und Bildschirmfotos bleiben, wie sie sind) */
async function maybePhoto(f: File): Promise<LoadedImage | "so" | null> {
  if (!/^image\/(jpe?g|webp|hei[cf])$/.test(f.type)) return "so";
  try { return await (await import("./planPhoto")).straightenPhoto(f, { ask: true }); } catch { return "so"; }
}
async function loadBackgroundFile(f: File, levelId?: string, ready?: LoadedImage): Promise<void> {
  if (!ready) toast("Datei wird geladen …");
  try {
    const flat = ready ?? (editor.page.kind === "photo" && !levelId ? "so" : await maybePhoto(f));
    if (!flat) { $("toast").hidden = true; return; }
    const img = flat === "so" ? await loadPlanFile(f, pdfPageWanted) : flat;
    const assetId = newId("bild");
    editor.assets[assetId] = img.dataUrl;
    if (levelId) {
      // eigener Grundriss einer Ebene: eigener Maßstab, Lage zunächst wie der Grundriss von Ebene 1
      editor.commit("Grundriss der Ebene laden", (pr) => {
        const page = active(pr);
        const l = levelsOf(page).find((x) => x.id === levelId);
        if (!l) return;
        l.background = { assetId, name: f.name, source: img.source, widthPx: img.widthPx, heightPx: img.heightPx, pdfPage: img.pdfPage, pdfPtPerPx: img.pdfPtPerPx, locked: true, opacity: 1, x: page.background?.x ?? 0, y: page.background?.y ?? 0 };
        l.mmPerPx = null;
      });
      requestAnimationFrame(() => { canvas.resize(); fitAll(true); });
      setTool("calibrate");
      toast("Grundriss für diese Ebene geladen. Lege jetzt seinen Maßstab fest: eine bekannte Strecke nachziehen.");
      return;
    }
    const photo = editor.page.kind === "photo" && !ready;
    editor.commit(photo ? "Foto laden" : "Plan laden", (pr) => {
      // Kamera-Aufmaß hat echte Maße: der Grundriss bekommt ein eigenes Blatt
      if (active(pr).camera || (ready && active(pr).kind === "photo")) { const g = makePage("plan", "Grundriss"); pr.pages.push(g); pr.activePageId = g.id; }
      const page = active(pr);
      const s = k(page);
      page.background = {
        assetId, name: f.name, source: img.source, widthPx: img.widthPx, heightPx: img.heightPx,
        pdfPage: img.pdfPage, pdfPtPerPx: img.pdfPtPerPx, locked: true, opacity: 1, x: 0, y: 0,
      };
      // Ein neuer Hintergrund hat einen neuen, noch unbekannten Maßstab
      if (page.calibration?.method !== "blank" || page.elements.length === 0) page.calibration = null;
      void s;
    });
    updateScaleGuide();
    if (scaleFirst() && !photo) setTool("calibrate");
    // Bild möglichst groß, fast randlos zeigen (nach dem Umbau der Spalten)
    requestAnimationFrame(() => { canvas.resize(); fitAll(true); });
    toast(img.source === "pdf" ? `PDF-Seite ${img.pdfPage} von ${img.pdfPageCount} geladen. Lege jetzt den Maßstab fest.` : `${photo ? "Foto" : "Plan"} geladen. Lege jetzt den Maßstab fest.`);
  } catch (e) {
    toast((e as Error).message || "Die Datei konnte nicht geladen werden.", "error");
  }
}
/** Ziehen & Ablegen sowie Einfügen aus der Zwischenablage (nur lokal). */
function isPlanFile(f: File): boolean {
  return /^image\//.test(f.type) || f.type === "application/pdf" || /\.(pdf|png|jpe?g|webp|gif|bmp|svg)$/i.test(f.name);
}
function offerBackground(f: File): void {
  if (!isPlanFile(f)) return void toast("Bitte eine PDF- oder Bilddatei verwenden.", "error");
  if (editor.page.background && editor.page.elements.length && !confirm("Der Hintergrund wird ersetzt. Die Einzeichnungen bleiben, passen aber evtl. nicht mehr dazu. Fortfahren?")) return;
  void loadBackgroundFile(f);
}
{
  const host = $("pl-canvas-host");
  host.addEventListener("dragover", (ev) => {
    if (!ev.dataTransfer?.types.includes("Files")) return;
    ev.preventDefault();
    host.classList.add("pl-drop");
  });
  host.addEventListener("dragleave", (ev) => { if (ev.target === host || !host.contains(ev.relatedTarget as Node)) host.classList.remove("pl-drop"); });
  host.addEventListener("drop", (ev) => {
    host.classList.remove("pl-drop");
    const f = ev.dataTransfer?.files?.[0];
    if (!f) return;
    ev.preventDefault();
    offerBackground(f);
  });
  window.addEventListener("paste", (ev) => {
    const t = ev.target as HTMLElement;
    if (t?.matches?.("input, textarea") || document.querySelector("dialog[open]")) return;
    const f = [...(ev.clipboardData?.files ?? [])][0];
    if (!f) return;
    ev.preventDefault();
    offerBackground(f);
  });
}

function backgroundSection(): HTMLElement {
  const page = editor.page;
  const bg = page.background;
  const load = h("button", { type: "button", id: "pl-load-bg", class: "primary", text: bg ? "Anderen Grundriss / Hallenplan einfügen" : "Grundriss / Hallenplan einfügen" });
  load.addEventListener("click", () => pickBackground());
  const pdfPage = h("input", { id: "pl-pdf-page", type: "number", min: "1", value: String(pdfPageWanted), inputmode: "numeric" });
  pdfPage.addEventListener("change", () => (pdfPageWanted = Math.max(1, parseInt(pdfPage.value, 10) || 1)));
  const sec = section("Hallenplan, Grundriss oder Foto",
    h("p", { class: "help", text: `PDF oder Bild (PNG, JPG, WebP, GIF, BMP, SVG). Du kannst die Datei auch auf die Zeichenfläche ziehen oder mit Strg+V einfügen. ${live?.session ? "Im gemeinsamen Raum wird sie verschlüsselt auf den Raum-Server gelegt, damit die anderen sie sehen." : planCustomer() ? "Sie wird mit dem Plan in deiner Betriebs-App gespeichert." : "Sie bleibt auf diesem Gerät, bis du den Plan selbst teilst oder in deiner Betriebs-App speicherst."}` }),
    h("div", { class: "edge-actions" }, load),
    h("div", { class: "field" }, h("label", { for: "pl-pdf-page", text: "PDF-Seite (bei mehrseitigen PDFs)" }), pdfPage));
  if (bg) {
    const lock = h("input", { type: "checkbox", id: "pl-bg-lock" });
    lock.checked = bg.locked;
    lock.addEventListener("change", () => editor.commit(lock.checked ? "Hintergrund sperren" : "Hintergrund entsperren", (pr) => (active(pr).background!.locked = lock.checked)));
    const isPhoto = h("input", { type: "checkbox", id: "pl-bg-photo" });
    isPhoto.checked = page.kind === "photo";
    isPhoto.addEventListener("change", () => editor.commit(isPhoto.checked ? "Als Foto kennzeichnen" : "Nicht mehr als Foto kennzeichnen", (pr) => (active(pr).kind = isPhoto.checked ? "photo" : "plan")));
    const op = h("input", { type: "range", id: "pl-bg-opacity", min: "0.2", max: "1", step: "0.1", value: String(bg.opacity) });
    op.addEventListener("change", () => editor.commit("Deckkraft ändern", (pr) => (active(pr).background!.opacity = parseFloat(op.value))));
    const rm = h("button", { type: "button", id: "pl-bg-remove", class: "danger", text: "Hintergrund entfernen" });
    rm.addEventListener("click", () => editor.commit("Hintergrund entfernen", (pr) => { const pg = active(pr); pg.background = null; }));
    sec.append(
      h("p", { class: "pl-file", text: `${bg.name} · ${bg.widthPx} × ${bg.heightPx} Bildpunkte${bg.source === "pdf" ? ` · PDF-Seite ${bg.pdfPage}` : ""}` }),
      sizeBlock(page),
      h("label", { class: "toggle" }, lock, " gesperrt (beim Zeichnen nicht verschiebbar)"),
      h("label", { class: "toggle" }, isPhoto, " Das Bild ist ein Foto (mit Perspektive)"),
      h("div", { class: "field" }, h("label", { for: "pl-bg-opacity", text: "Deckkraft" }), op),
      photoSection(),
      h("div", { class: "edge-actions" }, rm));
  }
  return sec;
}

/** Bildgröße in Wirklichkeit (m oder mm). Breite und Höhe sind über das Seitenverhältnis des Bildes gekoppelt. */
let sizeUnit: "m" | "mm" = "m";
function sizeFmt(mm: number, u: "m" | "mm"): string {
  const v = mm / PLAN_UNIT_MM[u];
  return v.toLocaleString("de-DE", { useGrouping: false, maximumFractionDigits: u === "m" ? 3 : 1 });
}
function sizeBlock(page: PlanPage): HTMLElement {
  const bg = page.background!;
  const c = page.calibration;
  const realW = c ? bg.widthPx * c.mmPerPx : null;
  const realH = c ? bg.heightPx * c.mmPerPx : null;
  const box = h("div", { class: "pl-size" });
  box.append(h("p", { class: c ? "pl-size-now" : "pl-size-now pl-size-none", id: "pl-bg-size-now", text: c && realW && realH ? `Bild in Wirklichkeit: ${sizeFmt(realW, sizeUnit)} × ${sizeFmt(realH, sizeUnit)} ${sizeUnit}` : "Die Größe des Bildes in Wirklichkeit ist noch nicht festgelegt." }));
  const sel = h("select", { id: "pl-bg-size-unit", "aria-label": "Einheit der Bildgröße" }, h("option", { value: "m", text: "m" }), h("option", { value: "mm", text: "mm" })) as HTMLSelectElement;
  sel.value = sizeUnit;
  const wIn = h("input", { id: "pl-bg-real-w", type: "text", inputmode: "decimal", autocomplete: "off", placeholder: sizeUnit === "m" ? "z. B. 40" : "z. B. 40000" }) as HTMLInputElement;
  const hIn = h("input", { id: "pl-bg-real-h", type: "text", inputmode: "decimal", autocomplete: "off", placeholder: "folgt" }) as HTMLInputElement;
  if (realW && realH) { wIn.value = sizeFmt(realW, sizeUnit); hIn.value = sizeFmt(realH, sizeUnit); }
  const err = h("div", { class: "field-error", role: "alert" });
  const num = (t: string): number | null => { const r = parsePlanLength(t, sizeUnit); return r.ok ? r.mm : null; };
  wIn.addEventListener("input", () => { const mm = num(wIn.value); hIn.value = mm ? sizeFmt((mm * bg.heightPx) / bg.widthPx, sizeUnit) : ""; err.textContent = ""; });
  hIn.addEventListener("input", () => { const mm = num(hIn.value); wIn.value = mm ? sizeFmt((mm * bg.widthPx) / bg.heightPx, sizeUnit) : ""; err.textContent = ""; });
  sel.addEventListener("change", () => {
    const old = sizeUnit, mmW = parsePlanLength(wIn.value, old), mmH = parsePlanLength(hIn.value, old);
    sizeUnit = sel.value === "mm" ? "mm" : "m";
    if (mmW.ok) wIn.value = sizeFmt(mmW.mm, sizeUnit);
    if (mmH.ok) hIn.value = sizeFmt(mmH.mm, sizeUnit);
    wIn.placeholder = sizeUnit === "m" ? "z. B. 40" : "z. B. 40000";
    for (const el of box.querySelectorAll(".pl-size-unit")) el.textContent = sizeUnit;
    if (realW && realH) $("pl-bg-size-now").textContent = `Bild in Wirklichkeit: ${sizeFmt(realW, sizeUnit)} × ${sizeFmt(realH, sizeUnit)} ${sizeUnit}`;
  });
  const apply = () => {
    const r = parsePlanLength(wIn.value, sizeUnit);
    if (!r.ok) return void (err.textContent = wIn.value.trim() ? `Breite: ${r.error}` : "Bitte die Breite oder die Höhe eintragen.");
    const mmPerPx = r.mm / bg.widthPx;
    const note = `Bildgröße ${sizeFmt(r.mm, sizeUnit)} × ${sizeFmt(bg.heightPx * mmPerPx, sizeUnit)} ${sizeUnit} angegeben`;
    editor.commit("Bildgröße festlegen", (pr) => applyScale(active(pr), mmPerPx, "image-size", note));
    fitAll();
    toast("Bildgröße übernommen. Längen werden jetzt angezeigt.");
  };
  for (const el of [wIn, hIn]) el.addEventListener("keydown", (e) => e.key === "Enter" && apply());
  const ok = h("button", { type: "button", id: "pl-bg-size-ok", class: "primary", text: "Größe übernehmen" });
  ok.addEventListener("click", apply);
  box.append(
    h("div", { class: "pl-size-grid" },
      h("label", { for: "pl-bg-real-w", text: "Breite" }), h("label", { for: "pl-bg-real-h", text: "Höhe" }), h("label", { for: "pl-bg-size-unit", text: "Einheit" }),
      wIn, hIn, sel),
    h("p", { class: "help", text: "Trage die echte Breite oder Höhe des ganzen Bildes ein. Der andere Wert folgt aus dem Seitenverhältnis. Hat der Plan einen Rand, ist ein bekanntes Maß im Plan genauer (Abschnitt „Maßstab“)." }),
    err, h("div", { class: "edge-actions" }, ok));
  return box;
}

function pickBackground(): void {
  const page = editor.page;
  if (page.background && page.elements.length && !confirm("Der Hintergrund wird ersetzt. Die Einzeichnungen bleiben, passen aber evtl. nicht mehr dazu. Fortfahren?")) return;
  fileBg.click();
}

function scaleSection(): HTMLElement {
  const page = editor.page;
  const c = page.calibration;
  const own = curBg()?.own ? activeLevel(page) : null;
  if (own) return levelScaleSection(own.id);
  const sec = section("Maßstab");
  if (c) {
    sec.append(h("p", { class: "pl-ok", text: `Festgelegt: ${c.note}` }));
    if (page.kind === "photo" && c.method !== "rectified") sec.append(h("p", { class: "pl-warn", text: "Achtung Foto: Der Maßstab gilt nur in der Ebene der Referenzstrecke und nur, wenn das Foto gerade (ohne Perspektive) aufgenommen ist. Für maßgenauere Planung das Foto entzerren („Bild drehen, ausrichten und entzerren“ unter dem Hintergrund) oder vor Ort messen." }));
    if (page.kind === "photo" && c.method === "rectified") sec.append(h("p", { class: "pl-warn", text: "Der Maßstab gilt nur in der Ebene der entzerrten Fläche." }));
  } else {
    sec.append(h("p", { class: "pl-warn", text: "Kein Maßstab festgelegt. Längen werden deshalb nicht angezeigt und Mengen bleiben offen." }));
  }
  if (page.background || c?.method !== "blank") {
    const b = h("button", { type: "button", id: "pl-start-cal", text: c ? "Maßstab neu festlegen" : "Maßstab über bekanntes Maß festlegen" });
    b.addEventListener("click", () => setTool("calibrate"));
    sec.append(h("div", { class: "edge-actions" }, b));
  }
  if (pendingCalibration) {
    const cur = dist(pendingCalibration.a, pendingCalibration.b);
    const inp = h("input", { id: "pl-cal-len", type: "text", inputmode: "decimal", autocomplete: "off", placeholder: `z. B. 12,5 ${unit()}` });
    const err = h("div", { class: "field-error", role: "alert" });
    const ok = h("button", { type: "button", id: "pl-cal-ok", class: "primary", text: "Maßstab übernehmen" });
    const cancel = h("button", { type: "button", text: "Abbrechen" });
    const apply = () => {
      const r = parsePlanLength(inp.value, unit());
      if (!r.ok) return void (err.textContent = r.error);
      const pxLen = cur / k(page); // Länge in Bildpunkten
      const mmPerPx = r.mm / pxLen;
      const note = `Strecke ${formatPlanNumber(r.mm, unit())} ${unit()} angegeben`;
      pendingCalibration = null;
      editor.commit("Maßstab festlegen", (pr) => applyScale(active(pr), mmPerPx, "known-length", note));
      fitAll();
      setTool("select");
      toast("Maßstab festgelegt. Längen werden jetzt in der gewählten Einheit angezeigt.");
    };
    inp.addEventListener("keydown", (e) => e.key === "Enter" && apply());
    ok.addEventListener("click", apply);
    cancel.addEventListener("click", () => { pendingCalibration = null; renderPanel(); render(); });
    sec.append(h("div", { class: "pl-cal" }, h("label", { for: "pl-cal-len", text: "Wie lang ist die markierte Strecke in Wirklichkeit?" }), inp, err, h("div", { class: "edge-actions" }, ok, cancel)));
  }
  const bg = page.background;
  if (bg?.source === "pdf" && bg.pdfPtPerPx) {
    const inp = h("input", { id: "pl-pdf-scale", type: "text", inputmode: "numeric", placeholder: "z. B. 100", autocomplete: "off" });
    const err = h("div", { class: "field-error", role: "alert" });
    const ok = h("button", { type: "button", id: "pl-pdf-scale-ok", text: "Übernehmen" });
    const apply = () => {
      const n = parseFloat(inp.value.replace(",", "."));
      if (!(n > 0)) return void (err.textContent = "Bitte die Zahl hinter „1:“ eingeben, z. B. 100.");
      const mmPerPx = bg.pdfPtPerPx! * (25.4 / 72) * n;
      editor.commit(`Planmaßstab 1:${n}`, (pr) => applyScale(active(pr), mmPerPx, "pdf-scale", `Planmaßstab 1:${n} (laut PDF, bitte an einem Maß prüfen)`));
      fitAll();
    };
    inp.addEventListener("keydown", (e) => e.key === "Enter" && apply());
    ok.addEventListener("click", apply);
    sec.append(h("div", { class: "field" }, h("label", { for: "pl-pdf-scale", text: "Oder Planmaßstab des PDF (nur wenn maßstäblich gedruckt), 1:" }), inp), err, h("div", { class: "edge-actions" }, ok));
  }
  return sec;
}

/** Maßstab für den eigenen Grundriss einer Ebene (Bauteile bleiben, wo sie sind). */
function levelScaleSection(levelId: string): HTMLElement {
  const page = editor.page;
  const l = levelsOf(page).find((x) => x.id === levelId)!;
  const sec = section(`Maßstab – Grundriss von ${l.name}`);
  sec.append(h("p", { class: l.mmPerPx ? "pl-ok" : "pl-warn", text: l.mmPerPx ? "Festgelegt. Der Grundriss dieser Ebene passt zu den Maßen des Blatts." : "Der eigene Grundriss dieser Ebene hat noch keinen Maßstab. Zieh eine Strecke nach, deren echte Länge du kennst." }));
  const b = h("button", { type: "button", id: "pl-start-cal", text: l.mmPerPx ? "Maßstab neu festlegen" : "Maßstab über bekanntes Maß festlegen" });
  b.addEventListener("click", () => setTool("calibrate"));
  sec.append(h("div", { class: "edge-actions" }, b));
  if (pendingCalibration) {
    const cur = dist(pendingCalibration.a, pendingCalibration.b);
    const inp = h("input", { id: "pl-cal-len", type: "text", inputmode: "decimal", autocomplete: "off", placeholder: `z. B. 12,5 ${unit()}` });
    const err = h("div", { class: "field-error", role: "alert" });
    const ok = h("button", { type: "button", id: "pl-cal-ok", class: "primary", text: "Maßstab übernehmen" });
    const apply = () => {
      const r = parsePlanLength(inp.value, unit());
      if (!r.ok) return void (err.textContent = r.error);
      const pxLen = cur / curBg()!.mmPerPx;
      const mmPerPx = r.mm / pxLen;
      pendingCalibration = null;
      editor.commit("Maßstab des Grundrisses festlegen", (pr) => { const x = levelsOf(active(pr)).find((q) => q.id === levelId); if (x) x.mmPerPx = mmPerPx; });
      fitAll();
      setTool("select");
      toast("Maßstab festgelegt. Zum Ausrichten an Ebene 1: rechts „gesperrt“ abhaken und das Bild ziehen.");
    };
    inp.addEventListener("keydown", (e) => e.key === "Enter" && apply());
    ok.addEventListener("click", apply);
    sec.append(h("div", { class: "pl-cal" }, h("label", { for: "pl-cal-len", text: "Wie lang ist die markierte Strecke in Wirklichkeit?" }), inp, err, h("div", { class: "edge-actions" }, ok)));
  }
  return sec;
}

const levelsUi = setupLevelsUi({
  host: $("pl-canvas-host"), editor, toast,
  switchLevel: (id) => switchLevel(id),
  pickLevelPlan: () => fileLevelBg.click(),
  startCalibrate: () => setTool("calibrate"),
  refresh: () => renderPanel(),
});
/** In eine Ebene springen (kein Rückgängig-Schritt, wie der Blattwechsel). */
function switchLevel(id: string): void {
  const page = editor.page;
  if (activeLevel(page).id === id) return;
  const t = tools[currentTool];
  if (t instanceof PolylineTool && t.pts.length) t.finish();
  page.activeLevel = id;
  editor.selection = null;
  pendingCalibration = null;
  shownAsset = "";
  mouseMenu.hide();
  editor.notify();
  const lv = activeLevel(page);
  const n = looseEnds(page, id).length;
  toast(`${lv.name} (${(lv.height / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2 })} m)${n ? ` – ${n === 1 ? "ein leuchtendes Leitungsende" : `${n} leuchtende Leitungsenden`} aus anderen Ebenen: antippen zum Weiterzeichnen.` : ""}`);
}

function propsEnv() {
  return { editor, page: editor.page, unit: unit(), onDelete: deleteSelected, onConnectCondensate: connectCondensate, onCompanions: (id: string) => mouseMenu.companions(id, true), onDeviceEdit: (id: string) => mouseMenu.device(id), onBuildingEdit: (id: string) => building.edit(id) };
}
function connectCondensate(deviceId: string): void {
  const d = editor.findElement(deviceId);
  if (!d || d.type !== "device") return;
  template.pipeKind = "kondensat";
  setTool("pipe");
  (tools.pipe as PolylineTool).startAt(d.at, d.id);
  toast("Kondensatleitung beginnt am Gerät. Weitere Punkte antippen, dann „Fertig“.");
}
function selectionSection(): HTMLElement {
  const drawing = currentTool === "pipe" || currentTool === "duct" || currentTool === "cable" || currentTool === "fitting" || currentTool === "device";
  if (currentTool === "note") {
    const n = editor.findElement(editor.selection);
    return n && n.type === "note" ? elementSection(propsEnv(), n) : h("div");
  }
  if (editor.multi.length) {
    const del = h("button", { type: "button", id: "pl-multi-delete", text: "Alle löschen" });
    del.addEventListener("click", deleteSelected);
    const none = h("button", { type: "button", text: "Auswahl aufheben" });
    none.addEventListener("click", () => editor.select(null));
    return section(`${editor.multi.length} Elemente ausgewählt`, h("p", { class: "help", text: "Ziehen an einem ausgewählten Element verschiebt alle zusammen. Strg + Klick nimmt einzelne heraus oder fügt hinzu." }), h("div", { class: "edge-actions" }, del, none));
  }
  const e = editor.findElement(editor.selection);
  if (e?.type === "edev") return h("div"); // Eingaben stehen im kleinen Fenster am Bauteil
  // Beim Zeichnen: Vorlage für neue Bauteile, darunter das eben gezeichnete Bauteil zum Ausfüllen
  if (drawing) return e && e.type !== "measure" ? h("div", {}, templateSection(), elementSection(propsEnv(), e)) : templateSection();
  if (!e) return h("div");
  if (e.type !== "measure") return elementSection(propsEnv(), e);
  const del = h("button", { type: "button", text: "Löschen" });
  del.addEventListener("click", deleteSelected);
  return section("Messstrecke", h("p", { class: "pl-big", text: formatPlanLength(dist(e.a, e.b), editor.page, unit()) }), h("div", { class: "edge-actions" }, del));
}

function templateSection(): HTMLElement {
  const sel = <V extends string>(id: string, label: string, value: V, options: [V, string][], set: (v: V) => void) => {
    const s = h("select", { id });
    for (const [v, t] of options) { const o = h("option", { value: v, text: t }); o.selected = v === value; s.append(o); }
    s.addEventListener("change", () => { set(s.value as V); renderPanel(); });
    return h("div", { class: "field" }, h("label", { for: id, text: label }), s);
  };
  if (currentTool === "pipe") return section("Neue Leitung",
    sel("tpl-pipe-kind", "Leitungstyp", template.pipeKind, inArea(PIPE_KIND, PIPE_AREAS, template.pipeKind).map((k) => [k, PIPE_KIND[k].label] as [PipeKind, string]), (v) => (template.pipeKind = v)),
    h("p", { class: "help", text: `Die Größe wählst du beim Antippen von „${area() === "heizung" ? "Heizungsrohr" : "Klimaleitung"}“. Material, Dämmung und Höhen trägst du nach dem Zeichnen ein. Bis dahin sind sie offen.` }));
  if (currentTool === "duct") return section("Neuer Luftkanal",
    sel("tpl-medium", "Luftart", template.medium, AIR_MEDIA.map((k) => [k, MEDIUM[k].label] as [Medium, string]), (v) => (template.medium = v)),
    sel("tpl-shape", "Querschnitt", template.ductShape, [["rect", "rechteckig"], ["round", "rund"]], (v) => (template.ductShape = v)),
    h("p", { class: "help", text: "Zeichne die Kanalachse. Richtungswechsel werden als Bögen gezählt. Maße (innen/außen) und Höhen trägst du danach ein." }));
  if (currentTool === "cable") return section("Neuer Kabelkanal",
    h("p", { class: "help", text: "Zeichne den Verlauf des Kabelkanals. Danach lassen sich Eckpunkte verschieben sowie Breite, Höhe und Montagehöhe eintragen. Maße werden nicht geschätzt." }));
  if (currentTool === "device") return section("Neues Gerät",
    sel("tpl-device-kind", "Gerät", template.deviceKind, inArea(DEVICE_KIND, DEVICE_AREAS, template.deviceKind).map((k) => [k, DEVICE_KIND[k].label] as [DeviceKind, string]), (v) => { template.deviceKind = v; template.model = null; }),
    h("p", { class: "help", text: "Die Bezeichnung (z. B. „WG 1“) wird fortlaufend vergeben und ist änderbar. Technische Daten ergänzt die App nicht." }));
  return section("Neues Formteil",
    sel("tpl-fitting", "Formteil", template.fittingKind, Object.entries(FITTING_KIND).map(([k, v]) => [k as FittingKind, v]), (v) => (template.fittingKind = v)),
    sel("tpl-medium", "Luftart (wird vom Kanal übernommen, wenn du darauf tippst)", template.medium, AIR_MEDIA.map((k) => [k, MEDIUM[k].label] as [Medium, string]), (v) => (template.medium = v)));
}

/* ---------------- Ebenen ---------------- */
function layersSection(): HTMLElement {
  const page = editor.page;
  const sec = section("Sichtbarkeit der Bauteile");
  const table = h("table", { class: "pl-layers" });
  table.append(h("thead", {}, h("tr", {}, h("th", { text: "Bauteile" }), h("th", { text: "sichtbar" }), h("th", { text: "gesperrt" }))));
  const tb = h("tbody");
  const row = (id: string, label: string, count: number, vis: boolean, lock: boolean | null, setVis: (v: boolean) => void, setLock: ((v: boolean) => void) | null) => {
    const v = h("input", { type: "checkbox", id: `pl-layer-vis-${id}`, "aria-label": `${label} sichtbar` }) as HTMLInputElement;
    v.checked = vis;
    v.addEventListener("change", () => setVis(v.checked));
    const cells = [h("td", {}, h("label", { for: `pl-layer-vis-${id}`, text: `${label}${count ? ` (${count})` : ""}` })), h("td", {}, v)];
    if (setLock) {
      const l = h("input", { type: "checkbox", id: `pl-layer-lock-${id}`, "aria-label": `${label} gesperrt` }) as HTMLInputElement;
      l.checked = !!lock;
      l.addEventListener("change", () => setLock(l.checked));
      cells.push(h("td", {}, l));
    } else cells.push(h("td"));
    tb.append(h("tr", {}, ...cells));
  };
  if (page.background) row("bg", page.kind === "photo" ? "Foto" : "Hallenplan", 0, page.backgroundVisible, page.background.locked,
    (v) => editor.commit(v ? "Hintergrund einblenden" : "Hintergrund ausblenden", (p) => (active(p).backgroundVisible = v)),
    (v) => editor.commit(v ? "Hintergrund sperren" : "Hintergrund entsperren", (p) => (active(p).background!.locked = v)));
  for (const l of LAYER_IDS) {
    const n = page.elements.filter((e) => layerOf(e) === l).length;
    const st = page.layers[l];
    if (l === "kanaele" && !n && !offers(TOOL_AREAS.duct!, area())) continue;
    row(l, LAYER_LABEL[l], n, st.visible, st.locked,
      (v) => { editor.commit(`${LAYER_LABEL[l]} ${v ? "einblenden" : "ausblenden"}`, (p) => { active(p).layers[l].visible = v; }); dropHiddenSelection(); },
      (v) => { editor.commit(`${LAYER_LABEL[l]} ${v ? "sperren" : "entsperren"}`, (p) => { active(p).layers[l].locked = v; }); dropHiddenSelection(); });
  }
  table.append(tb);
  sec.append(table, h("p", { class: "help", text: "Gesperrte Bauteilgruppen bleiben sichtbar, lassen sich aber nicht auswählen oder verschieben. Ausgeblendete erscheinen auch nicht in der Legende." }));
  return sec;
}

function dropHiddenSelection(): void {
  const e = editor.findElement(editor.selection);
  if (e && (!visible(e) || locked(e))) editor.select(null);
}

/* ---------------- Legende ---------------- */
let showLegend = true;
function legendSwatch(e: LegendEntry): SVGSVGElement {
  const sv = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  sv.setAttribute("width", "34"); sv.setAttribute("height", "16"); sv.setAttribute("aria-hidden", "true");
  if (e.kind === "duct") sv.append(svgEl("rect", { x: 1, y: 3, width: 32, height: 10, fill: e.color, "fill-opacity": 0.3, stroke: e.color, "stroke-width": 1.5 }));
  else if (e.kind === "pipe") sv.append(svgEl("line", { x1: 1, y1: 8, x2: 33, y2: 8, stroke: e.color, "stroke-width": 3, "stroke-dasharray": e.dashed ? "6 3" : "none" }));
  else if (e.kind === "device") sv.append(svgEl("rect", { x: 7, y: 1, width: 20, height: 14, fill: "#fff", stroke: e.color, "stroke-width": 2 }));
  else sv.append(svgEl("circle", { cx: 17, cy: 8, r: 5, fill: "#fff", stroke: e.color, "stroke-width": 2 }));
  return sv;
}
function legendList(entries: LegendEntry[]): HTMLElement {
  const ul = h("ul", { class: "pl-legend-list" });
  for (const e of entries) {
    const li = h("li");
    li.append(legendSwatch(e), h("span", { text: e.text }));
    ul.append(li);
  }
  return ul;
}
function legendSection(): HTMLElement {
  const entries = legendEntries(editor.page.elements.filter(visible));
  const sec = section("Legende");
  if (!entries.length) {
    sec.append(h("p", { class: "help", text: "Erscheint automatisch, sobald Leitungen oder Geräte gezeichnet sind." }));
    return sec;
  }
  const cb = h("input", { type: "checkbox", id: "pl-legend-show" }) as HTMLInputElement;
  cb.checked = showLegend;
  cb.addEventListener("change", () => { showLegend = cb.checked; render(); });
  sec.append(h("label", { class: "toggle" }, cb, " auf der Zeichenfläche zeigen"), legendList(entries));
  return sec;
}
const legendBox = h("div", { id: "pl-legend", class: "pl-legend", "aria-label": "Legende" });
$("pl-canvas-host").append(legendBox);
function renderLegend(): void {
  const entries = legendEntries(editor.page.elements.filter(visible));
  legendBox.hidden = !showLegend || !entries.length;
  if (legendBox.hidden) return;
  legendBox.replaceChildren(h("strong", { text: "Legende" }), legendList(entries));
}

function issuesSection(): HTMLElement {
  const list = recent.sort(planIssues(editor.project, editor.page), (i) => i.target);
  const sec = section("Hinweise");
  if (!list.length) sec.append(h("p", { class: "help", text: "Keine offenen Hinweise auf diesem Blatt." }));
  const ul = h("ul", { class: "issue-list" });
  const LEVEL = { missing: "fehlt", warning: "prüfen", info: "Tipp" } as const;
  for (const i of list) {
    const li = h("li", { class: `issue issue-${i.level}` }, h("span", { class: "issue-level", text: LEVEL[i.level] }), h("span", { text: i.text }));
    if (i.field || i.target) {
      li.tabIndex = 0;
      li.addEventListener("click", () => {
        if (i.target) editor.select(i.target);
        if (i.field) document.getElementById(i.field)?.focus();
      });
    }
    ul.append(li);
  }
  sec.append(ul, h("p", { class: "help", text: "Hinweise blockieren nichts. Sie zeigen, was für eine verlässliche Planung noch fehlt. Diese Anwendung ist eine Planungs- und Dokumentationshilfe; sie prüft keine Ausführungsplanung." }));
  return sec;
}

function metaSection(): HTMLElement {
  const m = editor.project.meta;
  const field = (id: string, label: string, key: keyof typeof m, type = "text") => {
    const inp = h("input", { id, type, autocomplete: "off" });
    inp.value = m[key];
    inp.addEventListener("change", () => {
      if (inp.value === editor.project.meta[key]) return;
      editor.commit(`${label} ändern`, (pr) => (pr.meta[key] = inp.value.trim()));
    });
    return h("div", { class: "field" }, h("label", { for: id, text: label }), inp);
  };
  const note = h("textarea", { id: "pl-meta-note", rows: "3" });
  note.value = m.note;
  note.addEventListener("change", () => note.value !== editor.project.meta.note && editor.commit("Notiz ändern", (pr) => (pr.meta.note = note.value)));
  return section("Projektdaten",
    field("pl-meta-name", "Projektname", "name"),
    field("pl-meta-object", "Objekt / Baustelle", "object"),
    field("pl-meta-date", "Datum", "date", "date"),
    field("pl-meta-revision", "Planstand", "revision"),
    field("pl-meta-author", "Bearbeitet von", "author"),
    h("div", { class: "field" }, h("label", { for: "pl-meta-note", text: "Notizen" }), note));
}

/* ---------------- Planstände ---------------- */
function revisionsSection(): HTMLElement {
  const p = editor.project;
  const cur = p.meta.revision.trim();
  const sec = section("Planstände");
  sec.append(h("p", { class: "help", text: "Ein abgeschlossener Planstand wird eingefroren und bleibt unverändert im Projekt. Danach arbeitest du am nächsten Stand weiter. Frühere Stände lassen sich jederzeit ansehen, vergleichen und einzeln speichern." }));
  sec.append(h("p", { class: "pl-big", id: "pl-rev-current", text: cur ? `In Bearbeitung: Stand ${cur}` : "Planstand fehlt" }));
  const note = h("textarea", { id: "pl-rev-note", rows: "2", placeholder: "z. B. Kanalführung Halle 2 geändert" }) as HTMLTextAreaElement;
  const next = h("input", { id: "pl-rev-next", type: "text", autocomplete: "off" }) as HTMLInputElement;
  next.value = nextRevisionName(cur);
  const err = h("div", { class: "field-error", role: "alert" });
  const freeze = h("button", { type: "button", id: "pl-rev-freeze", class: "primary", text: cur ? `Stand ${cur} abschließen` : "Stand abschließen" });
  freeze.addEventListener("click", () => {
    if (!cur) { err.textContent = "Bitte zuerst unter Projektdaten einen Planstand eintragen (z. B. „A“)."; $("pl-meta-revision")?.focus(); return; }
    const nx = next.value.trim();
    if (!nx) { err.textContent = "Bitte die Bezeichnung des nächsten Stands eintragen."; next.focus(); return; }
    if (nx === cur || p.revisions.some((r) => r.revision === nx)) { err.textContent = `„${nx}“ ist schon vergeben. Bitte eine andere Bezeichnung wählen.`; next.focus(); return; }
    const rev = freezeRevision(p, note.value.trim(), new Date().toISOString());
    editor.commit(`Stand ${cur} abschließen`, (pr) => {
      pr.revisions.push(rev);
      pr.meta.revision = nx;
      pr.meta.date = todayIso();
    });
    toast(`Stand ${cur} ist abgeschlossen. Du arbeitest jetzt an Stand ${nx}.`);
  });
  sec.append(
    h("div", { class: "field" }, h("label", { for: "pl-rev-note", text: `Änderungsvermerk für Stand ${cur || "…"}` }), note),
    h("div", { class: "field" }, h("label", { for: "pl-rev-next", text: "Bezeichnung des nächsten Stands" }), next),
    err, h("div", { class: "edge-actions" }, freeze));
  if (p.revisions.length) {
    const ul = h("ul", { class: "pl-rev-list" });
    for (const r of [...p.revisions].reverse()) {
      const d = diffPages(r.pages, p.pages);
      const save = h("button", { type: "button", class: "pl-rev-save", text: "Als Datei speichern" });
      save.addEventListener("click", () => {
        const pp = projectAtRevision(p, r.id);
        if (!pp) return;
        const used = new Set([...pp.pages, ...pp.revisions.flatMap((v) => v.pages)].flatMap(pageAssets));
        const assets = Object.fromEntries(Object.entries(editor.assets).filter(([k]) => used.has(k)));
        download(planFilename(pp), serializePlan({ project: pp, assets }), "application/json");
        toast(`Stand ${r.revision} als eigene Datei gespeichert.`);
      });
      const restore = h("button", { type: "button", class: "pl-rev-restore", text: "Als Arbeitsstand übernehmen" });
      restore.addEventListener("click", () => {
        editor.commit(`Inhalt von Stand ${r.revision} übernehmen`, (pr) => {
          pr.pages = JSON.parse(JSON.stringify(r.pages));
          pr.bom = JSON.parse(JSON.stringify(r.bom));
          pr.unit = r.unit;
          pr.activePageId = pr.pages[0].id;
        });
        toast(`Inhalt von Stand ${r.revision} übernommen (als Stand ${editor.project.meta.revision}). Rückgängig ist möglich.`);
      });
      ul.append(h("li", {},
        h("strong", { text: `Stand ${r.revision}` }), ` · ${r.date ? r.date.split("-").reverse().join(".") : "ohne Datum"}`,
        r.note ? h("div", { text: r.note }) : h("div", { class: "help", text: "ohne Vermerk" }),
        h("div", { class: "help", text: `Bis zum aktuellen Stand: ${diffText(d)}` }),
        h("div", { class: "edge-actions" }, save, restore)));
    }
    sec.append(h("h3", { class: "sub-h", text: "Frühere Stände" }), ul);
  }
  return sec;
}

/* ---------------- Bearbeiten, Datei ---------------- */
function deleteSelected(): void {
  const ids = new Set(editor.selectedIds().filter((id) => { const e = editor.findElement(id); return e && !locked(e); }));
  if (!ids.size) return;
  // Doppelleitung ist ein Teil: beide Rohre zusammen löschen
  for (const id of [...ids]) { const e = editor.findElement(id), t = e?.type === "pipe" ? twinOf(editor.page.elements, e) : null; if (t) ids.add(t.id); }
  editor.commit(ids.size > 1 ? `${ids.size} Elemente löschen` : "Löschen", (pr) => {
    const pg = active(pr);
    pg.elements = pg.elements.filter((e) => !ids.has(e.id));
    // Türen und Fenster gehören zu ihrer Wand
    pg.elements = pg.elements.filter((e) => e.type !== "opening" || !ids.has(e.wallId));
    // Leitungen bleiben erhalten, nur die Verbindung zum gelöschten Gerät entfällt
    for (const e of pg.elements) if ((e.type === "pipe" || e.type === "duct") && e.join && ids.has(e.join.id)) e.join = null;
    for (const e of pg.elements) if ((e.type === "pipe" || e.type === "duct") && e.along && ids.has(e.along.id)) delete e.along;
    for (const e of pg.elements) if (e.type === "pipe" || e.type === "duct") {
      if (e.deviceId && ids.has(e.deviceId)) e.deviceId = null;
      if (e.endDeviceId && ids.has(e.endDeviceId)) e.endDeviceId = null;
    }
  });
}
$("pl-undo").addEventListener("click", () => editor.undo());
$("pl-redo").addEventListener("click", () => editor.redo());
$("pl-delete").addEventListener("click", deleteSelected);
$("pl-zoom-in").addEventListener("click", () => canvas.zoomBy(1.4));
$("pl-zoom-out").addEventListener("click", () => canvas.zoomBy(1 / 1.4));
$("pl-fit").addEventListener("click", () => fitAll());
/* Keine graue Hinweisleiste mehr (mehr Zeichenfläche): der Hinweis steht als dezente Schrift unten links
   auf der Zeichenfläche, „Fertig“/„Letzten Punkt entfernen“ schweben beim Zeichnen unten in der Mitte. */
{
  const hint = $("pl-hint");
  $("pl-canvas-host").append(hint);
  // Ansichtsleiste (Zoom, Raster, Einheit …) rechts in die Reiterzeile des Menübands: belegt keine Zeichenfläche
  const bar = document.querySelector<HTMLElement>("#pl-canvas-host .view-bar"), tabs = document.querySelector<HTMLElement>(".bkb-tabs");
  // (auf Handy/Tablet bleibt sie auf der Zeichenfläche – die Reiterzeile gibt es dort nicht)
  if (bar && tabs && !document.documentElement.classList.contains("m")) { bar.classList.add("view-bar-tabs"); tabs.append(bar); }
  new MutationObserver(() => { hint.title = hint.textContent ?? ""; }).observe(hint, { childList: true, characterData: true, subtree: true });
}
/* Doppelklick aufs Gerät: direkt drehen und Größe einstellen.
   Eigene Erkennung (zwei Klicks kurz hintereinander an derselben Stelle), weil das Symbol beim ersten Klick
   (Auswahl) neu gezeichnet wird und der Browser dann kein „dblclick“ meldet. */
{
  const host = $("pl-canvas-host");
  let last = { t: 0, x: 0, y: 0 }, armed: string | null = null;
  const devUnder = (ev: PointerEvent) => {
    const r = canvas.svg.getBoundingClientRect();
    return deviceAt(canvas.viewport.toWorld({ x: ev.clientX - r.left, y: ev.clientY - r.top }), 4);
  };
  host.addEventListener("pointerdown", (ev) => {
    armed = null;
    if (ev.button !== 0 || currentTool !== "select" || (ev.target as Element).closest?.(".pl-mm, .pl-float")) { last.t = 0; return; }
    const now = performance.now();
    const dbl = now - last.t < 450 && Math.hypot(ev.clientX - last.x, ev.clientY - last.y) < 8;
    last = dbl ? { t: 0, x: 0, y: 0 } : { t: now, x: ev.clientX, y: ev.clientY };
    if (!dbl) return;
    const dev = devUnder(ev);
    if (dev && !locked(dev)) armed = dev.id;
  }, true);
  host.addEventListener("pointerup", (ev) => {
    if (!armed || ev.button !== 0) return;
    const id = armed;
    armed = null;
    editor.select(id);
    mouseMenu.device(id);
  });
}
/* Doppelklick mit dem Mausrad: ganzen Plan groß einpassen (auch mitten im Zeichnen, Werkzeug bleibt) */
{
  let last = { t: 0, x: 0, y: 0 };
  let down = { x: 0, y: 0 };
  const host = $("pl-canvas-host");
  host.addEventListener("pointerdown", (ev) => { if (ev.button === 1) down = { x: ev.clientX, y: ev.clientY }; }, true);
  host.addEventListener("pointerup", (ev) => {
    if (ev.button !== 1) return;
    if (Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 6) { last.t = 0; return; } // war ein Verschieben
    const now = performance.now();
    if (now - last.t < 450 && Math.hypot(ev.clientX - last.x, ev.clientY - last.y) < 12) {
      last.t = 0;
      fitAll(true);
    } else last = { t: now, x: ev.clientX, y: ev.clientY };
  }, true);
  host.addEventListener("auxclick", (ev) => { if (ev.button === 1) ev.preventDefault(); });
}
$<HTMLInputElement>("pl-grid").addEventListener("change", (e) => { canvas.showGrid = (e.target as HTMLInputElement).checked; canvas.render(); });
$<HTMLInputElement>("pl-snap").addEventListener("change", (e) => (opts.snap = (e.target as HTMLInputElement).checked));
$<HTMLInputElement>("pl-angle").addEventListener("change", (e) => (opts.angle = (e.target as HTMLInputElement).checked));
const selUnit = $<HTMLSelectElement>("pl-unit");
selUnit.addEventListener("change", () => editor.commit("Einheit ändern", (pr) => (pr.unit = selUnit.value as PlanUnit)));

function download(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
function save(): void {
  download(planFilename(editor.project), serializePlan({ project: editor.project, assets: editor.assets }), "application/json");
  reminder.saved();
  toast("Projekt als Datei gespeichert (inklusive Pläne und Fotos).");
}
$("pl-save").addEventListener("click", save);
let markLoaded: () => void = () => {};
const planLoaded = new Promise<void>((res) => (markLoaded = res));
setupShare({
  what: "der Plan", ready: planLoaded, button: $("pl-share"), fileInput: $<HTMLInputElement>("pl-file-open"),
  getFile: () => ({ name: planFilename(editor.project), text: serializePlan({ project: withoutLink(editor.project), assets: editor.assets }) }),
  save, toast: (t, e) => toast(t, e ? "error" : "info"),
});
const bomDialog = lazyDialog(() => import("./bomView").then((m) => m.setupBomDialog(editor, download, () => planFilename(editor.project).replace(/\.planung\.json$/, ""))), toast);
$("pl-bom-open").addEventListener("click", () => bomDialog.open());
const drillDialog = lazyDialog(() => import("./drillView").then((m) => m.setupDrillDialog({ editor, readOnly: viewOnly, toast, saveBlob: (blob, name) => { const url = URL.createObjectURL(blob), a = h("a", { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000); } })), toast);
$("pl-drill-open").addEventListener("click", () => { planCmdHelp = "bohrplan"; renderPanel(); drillDialog.open(); });
/** Nicht geladener Programmteil: gleicher Hinweis wie bei den Fenstern */
const notLoaded = () => toast("Das Fenster konnte nicht geladen werden. Bitte prüfe die Internetverbindung und versuche es noch einmal.", "error");
const shop = partner() ? null : lazyPart(() => import("../shop/view").then((m) => m.setupShop({ editor, host: $("pl-canvas-host"), button: $("sc-open-btn"), viewport: () => canvas.viewport, toast, help: () => { planCmdHelp = "korb"; renderPanel(); } })));
if (shop) {
  lazyButton($("sc-open-btn"), shop, notLoaded);
  // Steht schon etwas im Plan, kommt der Preis gleich dazu, sonst in Ruhe
  const quiet = () => void shop.get().catch(() => { /* lädt dann beim Antippen */ });
  void planLoaded.then(() => { if (editor.project.pages.some((p) => p.elements.length)) quiet(); else whenIdle(quiet, 500); });
}
const exportDialog = lazyDialog(() => import("./exportView").then((m) => m.setupExportDialog({
  editor,
  viewCenter: () => ({ ...canvas.viewport.center }),
  saveBlob: (blob, name) => {
    const url = URL.createObjectURL(blob);
    const a = h("a", { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
  toast,
})), toast);
$("pl-export-open").addEventListener("click", () => exportDialog.open());
const assemblyDialog = lazyDialog(() => import("./assemblyView").then((m) => m.setupAssemblyDialog({
  editor, download, toast,
  saveBlob: (blob, name) => {
    const url = URL.createObjectURL(blob);
    const a = h("a", { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
  filenameBase: () => planFilename(editor.project).replace(/\.planung\.json$/, ""),
})), toast);
$("pl-asm-open").addEventListener("click", () => assemblyDialog.open());
const overview = lazyDialog(() => import("./overviewView").then((m) => m.setupOverview({ editor, toast, openAssembly: () => assemblyDialog.open() })), toast);
$("ko-open-btn").hidden = !liveOn();
$("ko-open-btn").addEventListener("click", () => { planCmdHelp = "kunde"; renderPanel(); overview.open(); });
const protocol = lazyDialog(() => import("../klima/view").then((m) => m.setupProtocol({
  editor, toast, canEdit: () => !editor.guard,
  saveBlob: (blob, name) => {
    const url = URL.createObjectURL(blob), a = h("a", { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
})), toast);
const soundDialog = lazyDialog(() => import("../klima/soundView").then((m) => m.setupSound({ editor })), toast);
const lineDialog = lazyDialog(() => import("../klima/lineCheckView").then((m) => m.setupLineCheck({ editor })), toast);
$("kl-open-btn").addEventListener("click", () => { planCmdHelp = "leitungscheck"; renderPanel(); lineDialog.open(); });
$("kp-open-btn").addEventListener("click", () => { planCmdHelp = "protokoll"; renderPanel(); protocol.open(); });
$("ks-open-btn").addEventListener("click", () => { planCmdHelp = "schall"; renderPanel(); soundDialog.open(); });

/* ---------------- Assistent (lokal) ---------------- */
const asDlg = h("dialog", { id: "pl-assist", class: "small-dialog pl-assist", "aria-label": "Assistent" });
document.body.append(asDlg);
function showFinding(f: Finding): void {
  asDlg.close();
  if (f.open === "bom") return bomDialog.open();
  if (f.open === "assembly") return assemblyDialog.open();
  if (f.pageId) {
    const pg = editor.project.pages.find((x) => x.id === f.pageId);
    if (pg) {
      switchPage(pg.id);
    }
  }
  setTool("select");
  if (f.elementId) {
    editor.select(f.elementId);
    const e = editor.findElement(f.elementId);
    if (e) {
      const pts = handlesOf(e);
      const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
      const pad = editor.page.calibration ? 1500 : 150; // Welt-mm bzw. Bildpunkte
      canvas.viewport.fitRect(Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad, 60);
      canvas.render();
    }
  }
  if (f.field) setTimeout(() => { const el = document.getElementById(f.field!); el?.scrollIntoView({ block: "center" }); el?.focus(); }, 50);
}
function openAssistant(): void {
  const list = assistantFindings(editor.project);
  const LEVEL: Record<FindingLevel, string> = { fehlt: "fehlt", "prüfen": "prüfen", tipp: "Tipp" };
  const close = h("button", { type: "button", id: "pl-assist-close", text: "Schließen" });
  close.addEventListener("click", () => asDlg.close());
  const ul = h("ul", { class: "issue-list" });
  for (const lv of ["fehlt", "prüfen", "tipp"] as FindingLevel[]) for (const f of list.filter((x) => x.level === lv)) {
    const li = h("li", { class: `issue issue-${lv === "fehlt" ? "missing" : lv === "prüfen" ? "warning" : "info"}` }, h("span", { class: "issue-level", text: LEVEL[lv] }), h("span", { text: f.text }));
    if (f.elementId || f.field || f.pageId || f.open) {
      const b = h("button", { type: "button", class: "pl-assist-show", text: "Zeigen" });
      b.addEventListener("click", () => showFinding(f));
      li.append(b);
    }
    ul.append(li);
  }
  asDlg.replaceChildren(
    h("h2", { text: "Assistent" }),
    h("p", { class: "pl-ok", id: "pl-assist-next", text: nextStep(editor.project) }),
    list.length ? ul : h("p", { text: "Keine Lücken oder Widersprüche in den Eingaben gefunden." }),
    h("p", { class: "help", text: ASSISTANT_DISCLAIMER }),
    h("div", { class: "dialog-actions" }, close),
  );
  asDlg.showModal();
}
$("pl-assist-open").addEventListener("click", openAssistant);
$("pl-insert-bg").addEventListener("click", (e) => { (e.currentTarget as HTMLElement).blur(); pickBackground(); });
$("pl-photo-plan").addEventListener("click", (e) => { (e.currentTarget as HTMLElement).blur(); planCmdHelp = "planphoto"; renderPanel(); photographPlan(); });
setupPanelToggle($<HTMLButtonElement>("pl-panel-toggle"));
setupViewBar();
$("pl-open").addEventListener("click", () => $("pl-file-open").click());
$<HTMLInputElement>("pl-file-open").addEventListener("change", async (ev) => {
  const input = ev.target as HTMLInputElement;
  const f = input.files?.[0];
  input.value = "";
  if (!f) return;
  // im gemeinsamen Raum: Datei einbringen (gelbe Vorschau, die anderen stimmen ab)
  if (live?.session) { live.propose(f.name, await f.text()); return; }
  try {
    const pf = parsePlan(await f.text());
    editor.load(pf.project, pf.assets);
    fitAll();
    toast(`„${f.name}“ geöffnet.`);
  } catch (e) {
    toast((e as Error).message, "error");
  }
});
const dlgNew = $<HTMLDialogElement>("pl-confirm-new");
$("pl-new").addEventListener("click", () => { if (live?.session) { toast("Du bist in einem gemeinsamen Raum. Verlasse ihn zuerst, dann kannst du ein neues Projekt beginnen.", "error"); return; } dlgNew.showModal(); });
dlgNew.addEventListener("close", () => {
  if (dlgNew.returnValue !== "ok") return;
  resetHelp();
  const p = emptyPlanProject();
  editor.load(p, {});
  fitAll();
  offerStart();
});

window.addEventListener("keydown", (ev) => {
  const t = ev.target as HTMLElement;
  if (t.matches("input, select, textarea")) return;
  if (document.querySelector("dialog[open]")) return;
  const mod = ev.ctrlKey || ev.metaKey;
  const key = ev.key.toLowerCase();
  if (mod && key === "z" && !ev.shiftKey) { ev.preventDefault(); editor.undo(); }
  else if (mod && (key === "y" || (key === "z" && ev.shiftKey))) { ev.preventDefault(); editor.redo(); }
  else if (mod && key === "s") { ev.preventDefault(); save(); }
  else if (key === "delete" || key === "backspace") { ev.preventDefault(); deleteSelected(); }
  else if (key === "enter") { const t = tools[currentTool]; if (t instanceof PolylineTool) t.finish(); else building.enter(); }
  else if (key === "escape" && elUi?.close()) { /* Fenster im Bereich Elektro geschlossen */ }
  else if (key === "escape" && !devList.hidden) closeDevList();
  else if (key === "escape" && netUi.escape()) { /* Fenster oder Übersicht „Leitungsnetz“ geschlossen */ }
  else if (key === "escape" && toolBox.shown) toolBox.close();
  else if (key === "escape" && connectOn) setConnect(false);
  else if (key === "escape" && tilt.escape()) { /* Winkel bleibt, wie er war */ }
  else if (key === "escape" && roof.escape()) { /* Dachschräge bleibt, wie sie war */ }
  else if (key === "escape" && sketch.escape()) { /* Haus aufzeichnen beendet */ }
  else if (key === "escape" && heatSketch.escape()) { /* Vorschlag verworfen bzw. Heizung zeichnen beendet */ }
  else if (key === "escape" && smart.escape()) { /* Smart Assistent beendet */ }
  else if (key === "escape" && detect.escape()) { /* Vorschau „Aus Grundriss zeichnen“ verworfen */ }
  else if (key === "escape" && currentTool === "building" && building.escape()) { /* laufende Form verworfen */ }
  else if (key === "escape") { pendingCalibration = null; editor.select(null); const t = tools[currentTool]; if (t instanceof PolylineTool) t.reset(); else setTool("select"); }
  else if (!mod && key === "v") setTool("select");
  else if (!mod && key === "m") setTool("measure");
  else if (!mod && key === "r") { setTool("pipe"); toolBox.open("pipe"); }
  else if (!mod && key === "k") { if (offers(TOOL_AREAS.duct!, area())) setTool("duct"); else if (!partner() || BOXES.length) { setTool("cable"); toolBox.open("cable"); } }
  else if (!mod && key === "g" && area() === "elektro") $("pl-el-geraet").click();
  else if (!mod && key === "g") { setTool("device"); openDevList(); }
  else if (!mod && key === "h") setTool("note");
});

/* ---------------- Alte Links auf die frühere Fotoplanung ---------------- */
function applyLegacyHash(): void {
  if (!wantsPhoto()) return;
  history.replaceState(null, "", location.pathname + location.search);
  if (editor.page.kind === "photo") return;
  const page = editor.project.pages.find((p) => p.kind === "photo");
  if (page) switchPage(page.id);
}
window.addEventListener("hashchange", applyLegacyHash);
/** Bild aus der Betriebs-App im Shop (?appbild=…). Es kommt immer auf ein eigenes Fotoblatt, damit der angefangene Plan bleibt. */
async function openAppImage(): Promise<void> {
  const id = new URLSearchParams(location.search).get("appbild");
  if (!id) return;
  history.replaceState(null, "", location.pathname + location.hash); // beim Neuladen nicht noch einmal
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return;
  try {
    const r = await fetch("/api/app?bild=" + id);
    if (!r.ok || r.headers.get("content-type") !== "image/jpeg") throw new Error();
    const title = decodeURIComponent(r.headers.get("x-titel") ?? "").trim() || "Bild vom Kunden";
    const file = new File([await r.blob()], `${title}.jpg`, { type: "image/jpeg" });
    const page = makePage("photo", title);
    editor.commit("Bild vom Kunden übernehmen", (pr) => { pr.pages.push(page); pr.activePageId = page.id; if (!pr.meta.name) pr.meta.name = title; });
    await loadBackgroundFile(file);
  } catch {
    toast("Das Bild konnte nicht geladen werden. Bitte melde dich in der Betriebs-App an und öffne es dort noch einmal.", "error");
  }
}


/* ---------------- Verbinden: Geräte ohne Leitung, offene Enden (Wunsch 18.12.2026) ---------------- */
let connectOn = false;
/** „So geht’s“-Hinweis rechts zum zuletzt angetippten Knopf */
let planCmdHelp: string | null = null;
const connectBar = h("div", { id: "pl-connect-bar", class: "pl-connect-bar", role: "status", hidden: "" });
$("pl-canvas-host").append(connectBar);
function setConnect(on: boolean): void {
  connectOn = on;
  $("pl-connect").setAttribute("aria-pressed", String(on));
  if (on) planCmdHelp = "connect";
  else if (planCmdHelp === "connect") planCmdHelp = null;
  if (on) {
    const r = connectReport(editor.page);
    if (!r.devices.length && !r.ends.length) { toast(connectMessage(r, editor.page)); connectOn = false; $("pl-connect").setAttribute("aria-pressed", "false"); }
  }
  if (!connectOn) connectBar.hidden = true;
  render();
  renderPanel();
  if (connectOn) panelHost.scrollTop = 0;
}
$("pl-connect").addEventListener("click", () => setConnect(!connectOn));
/** Blinkende Markierungen auf der sichtbaren Ebene und die Liste oben. */
function drawConnectMarks(g: SVGGElement): void {
  if (!connectOn) return;
  const page = editor.page, vp = canvas.viewport, lvl = activeLevel(page).id;
  const r = connectReport(page);
  if (!r.devices.length && !r.ends.length) {
    connectOn = false;
    $("pl-connect").setAttribute("aria-pressed", "false");
    connectBar.hidden = true;
    if (planCmdHelp === "connect") planCmdHelp = null;
    toast(connectMessage(r, page));
    queueMicrotask(() => renderPanel());
    return;
  }
  for (const { device: d, level } of r.devices) {
    if (level.id !== lvl || !visible(d)) continue;
    const P = vp.toScreen(d.at);
    const { w, h: hh } = deviceScreenSize(d, { vp, page });
    const grp = svgEl("g", { class: "pl-connect-dev", "data-connect-dev": d.id, transform: `translate(${P.x.toFixed(1)} ${P.y.toFixed(1)}) rotate(${-d.rotation})`, "pointer-events": "none" });
    grp.append(svgEl("rect", { x: -w / 2 - 8, y: -hh / 2 - 8, width: w + 16, height: hh + 16, rx: 6, fill: "none", stroke: "#c62828", "stroke-width": 3, class: "pl-connect-pulse" }));
    g.append(grp);
  }
  for (const e of r.ends) {
    if (e.level.id !== lvl) continue;
    const P = vp.toScreen(e.point);
    const c = svgEl("circle", { cx: P.x, cy: P.y, r: 14, fill: "none", stroke: "#f57c00", "stroke-width": 3, class: "pl-loose-pulse pl-connect-end", "data-connect-end": `${e.line.id}|${e.atStart ? "a" : "e"}`, "pointer-events": "none" });
    g.append(c);
  }
  // Liste oben: Meldung, Geräte zum Antippen, Schließen
  const key = JSON.stringify([r.devices.map((x) => x.device.id + x.device.label), r.ends.length, lvl]);
  if (connectBar.dataset.key !== key) {
    connectBar.dataset.key = key;
    const close = h("button", { type: "button", id: "pl-connect-close", class: "pl-connect-x", text: "×", title: "Prüfung beenden (Esc)", "aria-label": "Prüfung beenden" });
    close.addEventListener("click", () => setConnect(false));
    const devs = r.devices.map(({ device: d, level }) => {
      const b = h("button", { type: "button", class: "pl-connect-goto", "data-id": d.id, text: d.label || DEVICE_KIND[d.kind].label, title: "Zum Gerät" });
      b.addEventListener("click", () => {
        if (level.id !== activeLevel(page).id) editor.commit("Ebene wechseln", (p) => { const pg = p.pages.find((x) => x.id === p.activePageId)!; pg.activeLevel = level.id; });
        editor.select(d.id);
        canvas.viewport.center = { ...d.at };
        render();
      });
      return b;
    });
    const nd = r.devices.length, ne = r.ends.length, here = r.ends.filter((e) => e.level.id === lvl).length;
    const devText = nd ? h("span", { class: "pl-connect-msg", text: `${nd === 1 ? "1 Gerät" : `${nd} Geräte`} ohne Leitung:` }) : null;
    const endText = ne ? h("span", { class: "pl-connect-ends", text: `${nd ? "· " : ""}${ne === 1 ? "1 offenes Leitungsende" : `${ne} offene Leitungsenden`}${here ? " (blinken orange)" : " (auf anderen Ebenen)"}` }) : null;
    connectBar.replaceChildren(h("strong", { text: "Verbinden" }), ...(devText ? [devText, h("span", { class: "pl-connect-list" }, ...devs)] : []), ...(endText ? [endText] : []), close);
  }
  connectBar.hidden = false;
}

/* ---------------- Klimaleitung und Kabelkanal: Art und Größe zum Antippen ---------------- */
const toolBox = setupToolBox({
  host: $("pl-canvas-host"), toast, kind: () => template.pipeKind, heating: () => area() === "heizung",
  setKind: (k) => { template.pipeKind = k; renderPanel(); }, smart: () => (area() === "heizung" ? heatSketch.open() : smart.open()), free: () => smart.free(),
  others: () => inArea(PIPE_KIND, PIPE_AREAS).filter((k) => (area() === "heizung" ? !k.startsWith("heizung") && k !== "trinkwasser" && k !== "fussboden" : k !== "kondensat" && k !== "elektro" && !k.startsWith("kaelte"))),
});

/* ---------------- Geräte: Übersicht aller Gerätearten ---------------- */
const devList = h("div", { id: "pl-devlist", class: "pl-devlist", role: "dialog", "aria-label": "Geräte", hidden: "" });
$("pl-canvas-host").append(devList);
function openDevList(): void {
  const counts = new Map<string, number>();
  for (const e of editor.page.elements) if (e.type === "device") counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1);
  const ORDER: DeviceKind[] = ["aussengeraet", "aussengeraet-gross", "wandgeraet", "kassette", "einweg-kassette", "deckengeraet", "truhengeraet", "kanalgeraet", "standgeraet", "verteiler", "kondensatpumpe"], rank = (k: DeviceKind) => { const i = ORDER.indexOf(k); return i < 0 ? 99 : i; };
  const tiles = inArea(DEVICE_KIND, DEVICE_AREAS).sort((a, b) => rank(a) - rank(b)).map((k) => {
    const v = DEVICE_KIND[k];
    let pic: Element;
    if (k === "sonstiges") { pic = svgEl("svg", { viewBox: "-30 -20 60 40", width: "100", height: "72", "aria-hidden": "true" }); pic.append(...deviceGlyph(makeDevice({ x: 0, y: 0 }, k, ""), 50, 30, true)); }
    else pic = h("img", { src: `./geraete/${k}.webp`, alt: "", class: "pl-devtile-pic", width: "100", height: "72", loading: "lazy" });
    const b = h("button", { type: "button", class: "pl-devtile" + (k === template.deviceKind ? " active" : ""), id: `pl-dev-${k}`, "data-kind": k, title: `${v.label} setzen` });
    b.append(pic, h("span", { class: "pl-devtile-name", text: v.label.replace(/ \(.*\)/, "").replace(/(?<=\p{L}{5})(speicher|gefäß|verteiler)/u, "\u00ad$1") }), h("span", { class: "pl-devtile-sub", text: [/\(Innengerät/.test(v.label) ? "Innengerät" : "", counts.get(k) ? `${counts.get(k)} im Plan` : ""].filter(Boolean).join(" · ") || " " }));
    b.addEventListener("click", () => {
      template.deviceKind = k; template.model = null; ownPart = null;
      const sel = document.getElementById("tpl-device-kind") as HTMLSelectElement | null;
      if (sel) sel.value = k;
      closeDevList();
      if (currentTool !== "device") setTool("device");
      renderPanel();
      toast(`${v.label}: im Plan an die richtige Stelle tippen.`);
    });
    return b;
  });
  const close = h("button", { type: "button", id: "pl-devlist-close", class: "pl-connect-x", text: "×", title: "Schließen (Esc)", "aria-label": "Schließen" });
  close.addEventListener("click", closeDevList);
  const own = modelTiles((a) => { closeDevList(); pickModel(a); });
  devList.replaceChildren(h("div", { class: "pl-devlist-head" }, h("strong", { text: own ? "Gerät antippen, dann im Plan setzen" : "Geräte – Art antippen, dann im Plan setzen" }), close), ...(own ? [own, h("p", { class: "px-models-more", text: "Schon vorhanden oder von woanders? Nur in den Plan setzen, ohne Bestellung:" })] : []), h("div", { class: "pl-devlist-grid kt-devs" }, ...tiles));
  devList.hidden = false;
  planCmdHelp = "devices";
  renderPanel();
  panelHost.scrollTop = 0;
}
/** Modell des Lieferanten zum Setzen vormerken */
function pickModel(a: Article): void {
  template.deviceKind = modelKind(a.use)!; template.model = a;
  setTool("device"); renderPanel();
  toast(`${a.name}: im Plan an die richtige Stelle tippen.`);
}
function closeDevList(): void {
  if (devList.hidden) return;
  devList.hidden = true;
  if (planCmdHelp === "devices") { planCmdHelp = null; renderPanel(); }
}
$("pl-devices").addEventListener("click", () => openDevList());
// Gerät rechts in der Leiste gewählt: Übersicht ist nicht mehr nötig
document.addEventListener("change", (e) => { if ((e.target as HTMLElement).id === "tpl-device-kind") closeDevList(); });
$("pl-canvas-host").addEventListener("pointerdown", (e) => { if (!devList.contains(e.target as Node)) closeDevList(); }, true);
/** Hinweisbild zum Knopf oben (rechts ganz oben) */
const cmdHelp = lazyPart(() => import("./cmdHelp").then((m) => m.CMD_HELP_PLAN));
/** Schritte für den Bereich Elektro, laden erst dort */
const electroHelp = lazyPart(() => import("../elektro/help"));
function electroGuide(): Node | string {
  if (electroHelp.now) return electroHelp.now.electroGuide(editor.page);
  void electroHelp.get().then(() => renderPanel(), () => { /* ohne Internet fehlt nur die Hilfe */ });
  return "";
}
whenIdle(() => void cmdHelp.get().catch(() => { /* lädt dann beim nächsten Knopf */ }), 1000);
function planCmdHelpSection(): HTMLElement[] {
  if (planCmdHelp && !cmdHelp.now) { void cmdHelp.get().then(() => renderPanel(), () => { /* ohne Internet fehlt nur das Hinweisbild */ }); return []; }
  const ch = planCmdHelp ? cmdHelp.now![planCmdHelp === "pipe" && area() === "heizung" ? "heatpipe" : planCmdHelp] : null;
  if (!ch) return [];
  const x = h("button", { type: "button", class: "w3-cmdhelp-x", id: "pl-cmdhelp-close", text: "×", title: "Hinweis ausblenden", "aria-label": "Hinweis ausblenden" });
  x.addEventListener("click", () => { planCmdHelp = null; renderPanel(); });
  const fig = h("div", { class: "pl-help-figure" });
  fig.innerHTML = ch.svg();
  return [h("section", { class: "panel-section w3-cmdhelp", id: "pl-cmdhelp", "data-cmd": ch.id },
    h("div", { class: "w3-cmdhelp-head" }, h("h2", { text: `So geht’s: ${ch.title}` }), x), fig,
    h("p", { class: "pl-guide-text", text: ch.text }),
    h("p", { class: "pl-guide-why" }, h("strong", { text: "Warum? " }), ch.why),
    h("p", { class: "pl-guide-imp" }, h("strong", { text: "Wichtig: " }), ch.important), ...clipSection(planCmdHelp))];
}
/** Kurze Erklärvideos zur Hilfe (nur Klima, dafür gibt es sie; sie werben für den Shop, daher nicht im Lieferanten-Zugang) */
function clipSection(command: string | null): HTMLElement[] {
  const clips = area() === "klima" && !partner() ? clipsFor(command) : [];
  if (!clips.length) return [];
  const list = h("div", { class: "clip-list" }, ...clips.map(clipButton));
  return [command ? list : h("section", { class: "panel-section clip-help" }, h("h2", { text: "Kurz ansehen" }), list)];
}

/* ---------------- Start ---------------- */
let saveTimer = 0;
const reminder = setupSaveReminder(() => save(), "„Öffnen“");
editor.onChange(() => {
  const shared = live?.changed() ?? false;
  if (!shared) reminder.changed();
  view3d.closeText(live?.session ? "Zum Plan" : "Schließen");
  if (!measuring) {
    selUnit.value = editor.project.unit;
    render();
    if (live?.remote) renderPanelRemote(); else renderPanel();
    view3d.sync();
    watchSurvey();
  }
  if (shared) return;
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveLocal, 300);
});
function saveLocal(): void {
  clearTimeout(saveTimer);
  // im gemeinsamen Raum und während einer Vorschau bleibt der eigene gespeicherte Plan unberührt
  if (live?.session) { live.session.persistNow(); return; }
  if (live?.previewing) return;
  house?.stamp();
  void autosavePlan({ project: editor.project, assets: editor.assets }).then(() => house?.push()).catch(() => toast("Lokale Sicherung fehlgeschlagen (Speicher voll?). Bitte das Projekt als Datei speichern.", "error"));
}
document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && saveLocal());
let ownLoaded = false;
/** erst nach dem Laden des eigenen Plans, sonst würde ein leerer ihn überschreiben */
onSave(async () => { if (!ownLoaded || live?.session || live?.previewing) return; clearTimeout(saveTimer); await autosavePlan({ project: editor.project, assets: editor.assets }); });

/* ---------------- Gebäudeplanung: Geschosse als Blätter, erst laden, wenn eins dazugehört ---------------- */
let house: import("./houseLink").HouseLink | null = null, houseLoad: Promise<import("./houseLink").HouseLink> | null = null;
const loadHouse = () => (houseLoad ??= import("./houseLink").then((m) => (house = m.setupHouseLink({
  editor, toast, host: $("pl-canvas-host"), paused: () => !!live?.session || !!live?.previewing || !!partner(), fit: () => { shownAsset = ""; render(); fitAll(); }, go: (id) => { const t = tools[currentTool]; if (t instanceof PolylineTool && t.climb(id)) return; const same = editor.page.house && editor.project.pages.find((g) => g.id === id)?.house?.id === editor.page.house.id; finishLine(); switchPage(id, !same); },
  save: async () => { clearTimeout(saveTimer); house?.stamp(); await autosavePlan({ project: editor.project, assets: editor.assets }); house?.push(); }, download: () => save(),
}))));
function finishLine(): void { const t = tools[currentTool]; if (t instanceof PolylineTool && t.pts.length) t.finish(); }
editor.onChange(() => { if (!houseLoad && editor.project.pages.some((g) => g.house)) void loadHouse(); });
async function askedHouse(): Promise<void> { if (partner()) return; const { peekAsk } = await import("../houseBridge"); if (await peekAsk()) { startChoice.hide(); await (await loadHouse()).ask(); if (editor.page.house) { planCmdHelp = "house"; renderPanel(); panelHost.scrollTop = 0; } } }
$("pl-house-open").addEventListener("click", () => {
  if (live?.session) { toast("Im gemeinsamen Raum geht das nicht. Verlasse ihn zuerst.", "error"); return; }
  void (async () => { clearTimeout(saveTimer); await autosavePlan({ project: editor.project, assets: editor.assets }); location.href = "./gebaeude.html#leitungsplan"; })();
});

/* ---------------- Eigenes Teil aus dem 3D-CAD oder eine Baugruppe ---------------- */
let ownPart: { part: DevicePart; w: number; d: number } | null = null;
function openOwnPart(file?: File): void {
  document.getElementById("pl-own-win")?.remove(); const x = h("button", { type: "button", class: "pl-connect-x", text: "×", "aria-label": "Schließen" }), box = h("div", { id: "pl-own-win", class: "pl-own-win", role: "dialog", "aria-label": "Eigenes Teil einsetzen" }, h("div", { class: "pl-devlist-head" }, h("strong", { text: "Eigenes Teil einsetzen" }), x));
  x.addEventListener("click", () => box.remove()); $("pl-canvas-host").append(box); planCmdHelp = "ownpart"; renderPanel(); panelHost.scrollTop = 0;
  void import("../ownPartUi").then((m) => box.append(m.ownPartBody((q) => void packPart(q).then(({ part, url }) => { editor.assets[part.asset] = url; ownPart = { part, w: q.w, d: q.d }; box.remove(); template.model = null; setTool("device"); renderPanel(); toast(`„${q.name}“ ist da. Tippe im Plan an die richtige Stelle.`); }), (t) => toast(t, "error"), file))).catch(() => { box.remove(); toast("Das Fenster konnte nicht geladen werden. Bitte prüfe die Internetverbindung.", "error"); });
}
$("pl-own-part").addEventListener("click", () => { closeDevList(); openOwnPart(); });

/* ---------------- Betriebs-App: Plan einem Kunden zuordnen ---------------- */
const planApp = setupPlanApp({ editor, toast, shop: async () => (await (await shop?.get())?.lines()) ?? [], button: $("pl-app-open"), busy: () => !!live?.session || !!live?.previewing, loaded: () => { fitAll(); reminder.saved(); }, keep: save, leave: (to) => { saveLocal(); void (live?.session ? Promise.resolve() : autosavePlan({ project: editor.project, assets: editor.assets }).catch(() => undefined)).then(() => { reminder.saved(); location.href = to; }); } });
planCustomer = planApp.customer;
/* Rechte im Team der Betriebs-App */
let lastLocked = 0;
editor.teamGuard = (a, b) => {
  if (!teamLocked() || samePlan(a, b)) return false;
  if (Date.now() - lastLocked > 1500) { lastLocked = Date.now(); toast("In deinem Team darfst du Pläne nur ansehen.", "error"); }
  return true;
};
const showRights = () => {
  const r = rights(), hide = (b: HTMLElement, off: boolean) => { if (b.dataset.team || off) { b.hidden = off; b.dataset.team = off ? "1" : ""; } };
  document.body.classList.toggle("team-readonly", teamLocked());
  hide($("pl-camera"), !!r && !r.aufmass); hide($("pl-camera").closest<HTMLElement>(".bkb-group")!, !!r && !r.aufmass); hide($("pl-sales-open"), !!r && !r.angebote && !r.rechnungen && !r.euer);
  $("pl-app-open").hidden = !appHere() || (!!r && r.plan !== "bearbeiten");
  if (teamLocked() && currentTool !== "select") setTool("select");
  syncSurvey(); renderPanel();
};
onRights(showRights);
void loadRights();
programAccount()?.onChange(() => { void loadRights(); showRights(); planApp.redraw(); });
$("pl-app-open").addEventListener("click", () => { planCmdHelp = "appkunde"; renderPanel(); planApp.open(); });
type Sales = ReturnType<typeof import("./salesView").setupSalesDialog>;
/** Aus der Betriebs-App: ?papier=… öffnet ein Angebot, eine Rechnung oder die EÜR, ?plan=… einen Plan, ?kunde=… einen neuen Plan für diesen Kunden */
async function openFromApp(): Promise<void> {
  const q = new URLSearchParams(location.search), paper = q.get("papier"), plan = q.get("plan"), customer = q.get("kunde");
  q.delete("papier"); q.delete("plan"); q.delete("kunde"); history.replaceState(null, "", location.pathname + (q.size ? `?${q}` : "") + location.hash);
  const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
  if (plan) { if (uuid.test(plan)) await planApp.openRemote(plan); return; }
  if (customer) { if (uuid.test(customer) && (await planApp.openFor(customer))) offerStart(); return; }
  const s = (await salesDialog.get()) as Sales | null;
  if (!s) { toast("Das Fenster konnte nicht geladen werden. Bitte prüfe die Internetverbindung und versuche es noch einmal.", "error"); return; }
  if (paper === "euer" && rights()?.euer !== false) s.openEuer(); else s.open(paper === "neu" ? "" : paper ?? "");
}
const salesDialog = lazyDialog(() => import("./salesView").then((m) => m.setupSalesDialog({ editor, toast, today: todayIso, planCustomer: planApp.customer })), toast);
$("pl-sales-open").addEventListener("click", () => salesDialog.open());
/* ---------- Aufmaß mit der Kamera (Klimaleitung) ---------- */
type Aufmass = typeof import("../aufmass/open");
let aufmass: Aufmass | null = null, surveyEdit: { refresh(): void; close(): void } | null = null;
const loadAufmass = async (): Promise<Aufmass> => (aufmass ??= await import("../aufmass/open"));
const noAufmass = () => toast("Das Aufmaß konnte nicht geladen werden. Bitte prüfe die Internetverbindung.", "error");
/** Kamera öffnen; `straight` = am Aufmaß dieses Blatts weitermessen */
function openCamera(straight: boolean): void {
  if (viewOnly()) { toast("Hier kannst du nur ansehen."); return; }
  away?.end();
  planCmdHelp = "camera"; renderPanel(); surveyEdit?.close();
  const page = editor.page, survey = page.survey, /* Sind Wände da, zeigt man immer erst zwei Ecken. Sonst weiß das Handy nicht, wo es steht, und alles läge irgendwo im Bild */ onPlan = straight && firmWalls(page).length > 0, yaw = survey?.yaw ?? 0;
  /** Standort, an dem man inzwischen steht; kommt mit dem nächsten Stand in den Plan */
  let spot: PlanPage["stand"] | null = null;
  const show = (then: "plan" | "3d" | "bom" | "sales", text: string) => {
    setTool("select"); fitAll();
    if (then === "3d") void view3d.open(); else if (then === "bom") bomDialog.open(); else if (then === "sales") salesDialog.open(); else toast(text);
  };
  void Promise.all([loadAufmass(), livePlan.get().catch(() => null)]).then(([m]) => {
    /** im gemeinsamen Raum liegt das Aufmaß schon beim Messen im Plan; alles zusammen ist ein Rückgängig-Schritt */
    let draft = false;
    const label = straight ? "Weiter gemessen" : "Maß nehmen mit Kamera";
    const place = (p: typeof editor.project, s: Parameters<typeof m.insertSurvey>[1]): PlanPage => {
      // Das Blatt mit dem Grundriss gibt es nicht mehr: Das Aufmaß bekommt ein eigenes
      if (s.on && !(s.sheet && m.openOn(p, s.sheet, s))) delete s.on;
      if (spot) { const g = p.pages.find((x) => x.id === page.id); if (g) g.stand = spot; }
      const have = s.sheet && p.pages.find((g) => g.id === s.sheet && g.survey);
      return have && m.updateSurvey(p, have.id, s, sizes().twin) ? have : m.insertSurvey(p, s, sizes().twin);
    };
    const settle = () => { if (draft) { draft = false; editor.endLive(label, true); } };
    const done = (s: Parameters<typeof m.insertSurvey>[1], then: "plan" | "3d" | "bom" | "sales", text: (had: boolean) => string) => {
      if (viewOnly()) { settle(); toast("Hier kannst du nur ansehen.", "error"); return; }
      const had = draft || editor.project.pages.some((g) => g.id === s.sheet && g.survey);
      if (draft) { place(editor.project, s); settle(); } else editor.commit(label, (p) => { place(p, s); });
      show(then, text(had));
    };
    return m.start({
      together: liveOn() && live ? together(live) : undefined,
      toast: (t, e) => toast(t, e ? "error" : "info"),
      // „Fertig“ kommt direkt danach und gehört noch zum selben Rückgängig-Schritt
      closed: () => { measuring = false; away = null; syncCameraWay(); setTimeout(() => { settle(); editor.notify(); offerStart(); }, 0); },
      plan: onPlan ? {
        name: page.name, site: siteOf(page, yaw), at: page.stand ? intoSite(page.stand, yaw) : null, floor: standStorey(page)?.floor ?? 0,
        ...(page.stand || survey ? {} : { without: () => openCamera(false) }),
        survey: survey ? { ...structuredClone(survey), sheet: page.id } : { ...m.emptySurvey(), on: true, yaw: 0, sheet: page.id },
        opening: (o) => {
          if (viewOnly()) return "Hier kannst du nur ansehen.";
          const id = newId("oeffnung"), x = gapInto(editor.project.pages.find((g) => g.id === page.id) ?? page, yaw, o, id); if (typeof x === "string") return x;
          if (!draft) { editor.beginLive(); draft = true; }
          const g = editor.project.pages.find((q) => q.id === page.id); if (!g) return "Das Blatt gibt es nicht mehr.";
          g.elements.push(x); editor.notify(); return { site: siteOf(g, yaw), id };
        },
        unopen: (id) => { const g = editor.project.pages.find((q) => q.id === page.id) ?? page; g.elements = g.elements.filter((e) => e.id !== id); editor.notify(); return siteOf(g, yaw); },
        moved: (q, floor) => {
          spot = { ...intoPage(q, yaw), ...(storeysOf(page).length > 1 ? { z: floor } : {}) };
          // die anderen im Raum sehen sofort, wo man steht
          if (!live?.session || viewOnly()) return;
          if (!draft) { editor.beginLive(); draft = true; }
          const g = editor.project.pages.find((x) => x.id === page.id); if (g) { g.stand = spot; editor.notify(); }
        },
      } : undefined,
      resume: survey && !onPlan ? { survey: { ...structuredClone(survey), sheet: page.id }, name: page.name, straight, walled: firmWalls(page).length > 0 } : undefined,
      walls: () => openCamera(true),
      shared: () => !!live?.session && !viewOnly(),
      progress: (s) => {
        if (!live?.session || viewOnly()) return null;
        if (!draft) { editor.beginLive(); draft = true; }
        const g = place(editor.project, s);
        editor.notify();
        return { sheet: g.id, yaw: s.yaw };
      },
      peek: (s, then, way) => {
        if (viewOnly()) return null;
        if (draft) { place(editor.project, s); settle(); } else editor.commit(label, (p) => { place(p, s); });
        measuring = false;
        const g = editor.page; away = { page: g.id, was: JSON.stringify(g.survey), ...way };
        editor.notify(); syncCameraWay(); show(then, "Mit „Zurück zur Kamera“ misst du genau dort weiter.");
        return { sheet: g.id, yaw: g.survey?.yaw };
      },
      drop: () => { if (draft) { draft = false; editor.cancelLive(); } },
      finish: (s, then) => done(s, then, (had) => had ? `„${editor.page.name}“ ist ergänzt.` : "Aufmaß als neues Blatt eingefügt. „Rückgängig“ nimmt es wieder heraus."),
      update: (s, then) => done(s, then, (had) => (had ? `„${editor.page.name}“ ist ergänzt.` : "Das alte Blatt gibt es nicht mehr. Das Aufmaß liegt auf einem neuen Blatt.")),
    }).then(() => { measuring = true; });
  }).catch(noAufmass);
}
/** Sind auf dem Blatt schon Wände gezeichnet, geht es am Handy gleich im Grundriss los */
$("pl-camera").addEventListener("click", () => { const g = editor.page; openCamera(document.documentElement.classList.contains("m") && !g.camera && (!g.survey || !!g.survey.on) && firmWalls(g).some((w) => !w.auto)); });
/** Weg zurück in die Kamera, in 2D und 3D gleich */
const cameraLabel = (): string | null => {
  const g = editor.page, s = g.survey; if (viewOnly() || !document.documentElement.classList.contains("m")) return null;
  if (s && away?.page === g.id) return "Zurück zur Kamera";
  if (s && !s.on) return "Weiter messen";
  return (s || g.stand) && firmWalls(g).length ? (s?.runs.length ? "Weiter messen" : "Kamera ab Standort") : null;
};
function syncCameraWay(): void {
  const b = $("pl-survey-more"), t = cameraLabel(); b.hidden = !t; b.replaceChildren(icon("camera", 22), t ?? "Weiter messen"); view3d.syncCamera();
}
function toCamera(): void {
  const w = away, g = editor.page;
  // unverändert: sofort genau dort weiter. Sonst neu ansetzen, weil sich Maße im Plan geändert haben
  if (w && w.page === g.id && JSON.stringify(g.survey) === w.was) { away = null; surveyEdit?.close(); setTool("select"); measuring = true; w.back(); return; }
  openCamera(true);
}
$("pl-survey-more").addEventListener("click", toCamera);
$("pl-survey-edit-btn").addEventListener("click", () => {
  if (surveyEdit) { surveyEdit.close(); return; }
  if (viewOnly()) { toast("Hier kannst du nur ansehen."); return; }
  const id = editor.page.id;
  void loadAufmass().then((m) => {
    surveyEdit = m.openPlanEdit({
      survey: () => (editor.page.id === id && !viewOnly() ? editor.page.survey ?? null : null),
      apply: (label, fn) => editor.commit(label, (p) => { const g = p.pages.find((x) => x.id === id), s = g?.survey && structuredClone(g.survey); if (s) { fn(s); m.updateSurvey(p, id, s); } }),
      closed: () => { surveyEdit = null; render(); },
    });
    render();
  }).catch(noAufmass);
});
/** Leiste über dem Blatt nur bei einem Kamera-Aufmaß; offenes Maß-Fenster folgt Änderungen (auch von anderen) */
function syncSurvey(): void { if (away && !editor.project.pages.some((g) => g.id === away!.page)) away.end(); syncCameraWay(); { const s = editor.page.survey; $("pl-survey-bar").hidden = viewOnly() || (!s && !cameraLabel()); $("pl-survey-edit-btn").hidden = !s || !!s.on; } surveyEdit?.refresh(); }
editor.onChange(syncSurvey); syncSurvey();
/** Nummern der Strecken, solange das Maß-Fenster offen ist */
function drawSurveyMarks(g: SVGGElement): void {
  const s = surveyEdit && editor.page.survey; if (!s || !aufmass) return;
  const used: Point[] = [];
  for (const m of aufmass.legMarks(s)) {
    const p = canvas.viewport.toScreen(m); if (m.up) p.x += 26;
    while (used.some((u) => Math.hypot(u.x - p.x, u.y - p.y) < 24)) p.y += 25;
    used.push(p);
    const t = svgEl("text", { x: p.x, y: p.y + 5, class: "pl-leg-no" }); t.textContent = String(m.n);
    g.append(svgEl("circle", { cx: p.x, cy: p.y, r: 12, class: "pl-leg-dot" }), t);
  }
}
/* ---------- Gemeinsam messen: Raum gleich beim Start der Kamera ---------- */
let peopleHook: (() => void) | null = null;
function together(l: LivePlan): import("../aufmass/app").Together {
  return {
    get on() { return !!l.session; },
    get name() { return localStorage.getItem("bkbcadx.live.name") ?? ""; }, set name(n) { l.rename(n); },
    get people() { return { now: l.session?.people.length ?? 0, max: l.session?.rules.max ?? 0 }; },
    get bringsPlan() { return editor.project.pages.some((g) => g.elements.length || g.background); },
    note: `Der Plan liegt dafür verschlüsselt auf ${LIVE.name}. Dein Kamerabild bleibt auf deinem Handy. Bei Missbrauch kann der Betreiber den Raum öffnen und sichtbar beitreten.`,
    open: (area) => l.create(`${area} ${new Date().toLocaleDateString("de-DE")}`),
    leave: () => l.leave(), links: () => l.links(),
    get onPeople() { return peopleHook; }, set onPeople(f) { peopleHook = f; },
  };
}
/* ---------- Bereich Heizung ---------- */
{
  type HeatView = import("../heizung/ui").View;
  let heatWatch: (() => void) | null = null;
  editor.onChange(() => heatWatch?.());
  const open = (view: HeatView, help: string) => {
    planCmdHelp = help; renderPanel(); panelHost.scrollTop = 0;
    void import("../heizung/ui").then((m) => m.openHeating({
      project: () => editor.project, commit: (label, fn, group) => editor.commit(label, fn, group), watch: (fn) => { heatWatch = fn; }, help: (id) => { if (planCmdHelp !== id) { planCmdHelp = id; renderPanel(); } }, canEdit: () => !viewOnly(), camera: () => openCamera(false), toast: (t, e) => toast(t, e ? "error" : "info"),
      show: (then, text) => { setTool("select"); fitAll(); if (then === "3d") void view3d.open(); else if (then === "bom") bomDialog.open(); else toast(text); },
    }, view)).catch(() => toast("Der Bereich Heizung konnte nicht geladen werden. Bitte prüfe die Internetverbindung.", "error"));
  };
  // nur zwei Einstiege; alle weiteren Schritte stehen im Fenster links
  const list: [string, string, string, HeatView, string, string][] = [["pl-heating", "Heizung\nplanen", "radiator", "start", "heating", "Heizung planen: Haus, Räume, Heizkörper, Wärmepumpe und alle Schritte auf einen Blick"], ["pl-heat-floor", "Fußboden-\nheizung", "floorheat", "floor", "heat-floor", "Fußbodenheizung verlegen und Rohrlänge berechnen"]];
  const box = h("div", { class: "group" }), g = h("div", { class: "bkb-group", "data-ribbon-panel": "start", "data-only-area": "heizung", role: "group", "aria-label": "Heizung" }, box, h("span", { class: "bkb-label", text: "Heizung" }));
  for (const [id, text, icon, view, help, title] of list) { const b = h("button", { type: "button", class: "rb rb-2line", id, "data-icon": icon, title }); b.append(...text.split("\n").flatMap((t, i) => (i ? [document.createElement("br"), t] : [t]))); b.addEventListener("click", () => open(view, help)); box.append(b); }
  const pen = h("button", { type: "button", class: "rb rb-2line", id: "pl-heat-sketch", "data-icon": "heatpen", title: "Heizung mit Finger, Stift oder Maus zeichnen: Strich, Tippen, Kringel, Kritzeln" }, "Heizung", document.createElement("br"), "zeichnen");
  pen.addEventListener("click", () => heatSketch.open()); box.prepend(pen);
  document.querySelector("#pl-camera")!.closest(".bkb-group")!.after(g);
}
/* ---------- Bereich Elektro ---------- */
type ElUi = import("../elektro/ui").ElUi;
let elUi: ElUi | null = null;
function elLight(): boolean { return $("pl-canvas-host").classList.contains("has-bg"); }
function elCtx() { return { vp: canvas.viewport, page: editor.page, light: elLight() }; }
function elToolEnv(): ToolEnv {
  return { page: () => editor.page, vp: () => canvas.viewport, render: () => render(), light: elLight, over: () => renderOver(), place: (d: Dev) => elUi?.placed(d), room: (a, b) => elUi?.roomDrawn(a, b) };
}
function elTap(w: Point): boolean {
  if (area() !== "elektro" || !elUi) return false;
  return elUi.tap(w, document.documentElement.classList.contains("m") ? 16 : 8);
}
{
  let loading: Promise<ElUi> | null = null;
  const load = (): Promise<ElUi> => (loading ??= import("../elektro/ui").then((m) => (elUi = m.setupElectro({
    host: $("pl-canvas-host"), page: () => editor.page, vp: () => canvas.viewport, canEdit: () => !viewOnly(), touch: () => document.documentElement.classList.contains("m"),
    commit: (label, fn, group) => editor.commit(label, (p) => fn(active(p)), group), selected: () => editor.selection, select: (id) => editor.select(id), tool: () => currentTool,
    setTool: (t) => { if (t === "edev" && hasLevels(editor.page) && activeLevel(editor.page).id !== groundLevel(editor.page).id) switchLevel(groundLevel(editor.page).id); setTool(t); },
    render: () => render(), toast: (t, e) => toast(t, e ? "error" : "info"), help: (id) => { if (planCmdHelp !== id) { planCmdHelp = id; renderPanel(); panelHost.scrollTop = 0; } },
    zoomTo: (P) => { canvas.viewport.fitRect(Math.min(...P.map((q) => q.x)), Math.min(...P.map((q) => q.y)), Math.max(...P.map((q) => q.x)), Math.max(...P.map((q) => q.y)), 30); canvas.render(); },
    bom: () => bomDialog.open(), print: () => $("pl-export-open").click(), sales: () => salesDialog.open(), view3d: () => void view3d.open(), walls: () => setTool("building"),
  }))));
  loadElectro = () => { void load().then(() => elUi?.changed()).catch(() => { loading = null; toast("Der Bereich Elektro konnte nicht geladen werden. Bitte prüfe die Internetverbindung.", "error"); }); };
  editor.onChange(() => { if (area() === "elektro") elUi?.changed(); });
  type Cmd = import("../elektro/ui").Cmd;
  const GROUPS: [string, [Cmd, string, string, string][]][] = [
    ["Räume", [["outfit", "Raum\nausstatten", "el-room", "Raum antippen: Steckdosen, Schalter und Leuchten setzen sich auf einmal"], ["room", "Raum\naufziehen", "el-draw", "Raum auf einem Grundriss aufziehen, wenn keine Wände gezeichnet sind"], ["light", "Licht\nberechnen", "el-light", "Zahl und Raster der Leuchten für einen Raum berechnen"]]],
    ["Bauteile setzen", [["steckdose", "Steckdose", "el-socket", "Steckdose an die Wand setzen, auch CEE"], ["schalter", "Schalter", "el-switch", "Schalter, Taster oder Bewegungsmelder setzen"], ["leuchte", "Leuchte", "el-lamp", "Leuchte an Decke oder Wand setzen"], ["geraet", "Gerät", "el-machine", "Herd, Waschmaschine, Wallbox oder Maschine mit eigenem Stromkreis setzen"], ["daten", "Daten,\nMelder", "el-lan", "Netzwerkdose, WLAN oder Rauchmelder setzen"], ["verteiler", "Verteiler", "el-board", "Verteiler setzen: ab hier legen sich die Kabel von selbst"]]],
    ["Berechnen und prüfen", [["board", "Stromkreise", "el-circuit", "Verteiler, Sicherungen und alle Stromkreise ansehen"], ["calc", "Kabel\nberechnen", "calc", "Querschnitt, Sicherung und Spannungsfall je Stromkreis"], ["wall", "Wand\nansehen", "el-wall", "Wand von vorn mit Höhen, Abständen und Kabelzonen"], ["basis", "Zuleitung", "el-feed", "Zuleitung, Gleichzeitigkeit und Raumhöhe"], ["check", "Plan\nprüfen", "check", "Zeigt, was fehlt oder nicht passt"]]],
  ];
  let last: Element = document.querySelector("#pl-camera")!.closest(".bkb-group")!;
  for (const [name, list] of GROUPS) {
    const box = h("div", { class: "group" }), g = h("div", { class: "bkb-group", "data-ribbon-panel": "start", "data-only-area": "elektro", role: "group", "aria-label": name }, box, h("span", { class: "bkb-label", text: name }));
    for (const [cmd, text, icon, title] of list) {
      const b = h("button", { type: "button", class: `rb${text.includes("\n") ? " rb-2line" : ""}`, id: `pl-el-${cmd}`, "data-icon": icon, title }); b.append(...text.split("\n").flatMap((t, i) => (i ? [document.createElement("br"), t] : [t])));
      b.addEventListener("click", () => { mouseMenu.dismissFixed(); void load().then((u) => u.run(cmd)).catch(() => { loading = null; toast("Der Bereich Elektro konnte nicht geladen werden. Bitte prüfe die Internetverbindung.", "error"); }); }); box.append(b);
    }
    if (name.startsWith("Berechnen")) { const b = h("button", { type: "button", class: "rb rb-2line", id: "pl-el-cables", "data-icon": "cable", title: "Kabel im Plan zeigen oder ausblenden", "aria-pressed": "true" }, "Kabel", h("br"), "zeigen"); b.addEventListener("click", () => { elState.cables = !elState.cables; b.setAttribute("aria-pressed", String(elState.cables)); render(); }); box.append(b); }
    last.after(g); last = g;
  }
}
/* ---------- Jemand misst gerade: live in 3D zusehen ---------- */
const watchBar = h("div", { class: "pl-watch", id: "pl-watch", role: "status" });
watchBar.hidden = true;
$("pl-canvas-host").append(watchBar);
function watchSurvey(): void {
  const room = live?.session ?? null;
  const now = new Map(editor.project.pages.filter((g) => g.survey).map((g) => [g.id, JSON.stringify(g.survey)]));
  const fresh = room && room === seenRoom && live?.remote ? editor.project.pages.find((g) => g.survey && seenSurveys.get(g.id) !== now.get(g.id)) : undefined;
  // der Stand beim Beitreten zählt nicht als „misst gerade“
  if (room !== seenRoom) { watchBar.hidden = true; watchOff = ""; }
  seenRoom = room;
  seenSurveys = now;
  if (!room) return;
  if (want3d) { followIn3d(); return; }
  if (!fresh) return;
  view3d.pulse();
  clearTimeout(watchTimer);
  watchTimer = window.setTimeout(() => { watchBar.hidden = true; watchOff = ""; }, 60_000);
  if (watchOff === fresh.id) return;
  const go = h("button", { type: "button", id: "pl-watch-3d", class: "primary", text: "Live in 3D zusehen" }), no = h("button", { type: "button", id: "pl-watch-no", "aria-label": "Hinweis schließen", text: "✕" });
  const id = fresh.id;
  go.addEventListener("click", () => { watchBar.hidden = true; watchOff = id; if (!editor.project.pages.some((g) => g.id === id)) return; editor.project.activePageId = id; editor.notify(); fitAll(); void view3d.open(); });
  no.addEventListener("click", () => { watchBar.hidden = true; watchOff = id; });
  watchBar.replaceChildren(h("span", { class: "pl-watch-dot" }), h("span", { text: `„${fresh.name}“ wird gerade gemessen` }), go, no);
  watchBar.hidden = false;
}
/** Einladung mit „Live in 3D zusehen“ angenommen: 3D öffnen, sobald es etwas zu sehen gibt */
function followIn3d(): void {
  const g = [editor.page, ...editor.project.pages].find((x) => x.survey && can3d(x)) ?? [editor.page, ...editor.project.pages].find(can3d);
  if (g) {
    want3d = false; watchBar.hidden = true; watchOff = g.id;
    if (editor.project.activePageId !== g.id) { editor.project.activePageId = g.id; editor.notify(); }
    fitAll(); void view3d.open();
    toast("Mit „Zum Plan“ kommst du in den normalen Plan (2D). Zurück geht es mit „3D-Ansicht“."); return;
  }
  const no = h("button", { type: "button", id: "pl-watch-plan", text: "Lieber zum Plan" }); no.addEventListener("click", () => { want3d = false; watchBar.hidden = true; });
  watchBar.replaceChildren(h("span", { class: "pl-watch-dot" }), h("span", { text: "Die 3D-Ansicht öffnet sich, sobald gemessen wird." }), no);
  watchBar.hidden = false;
}
/* ---------- Auswahl beim Start auf Handy und Tablet ---------- */
const startChoice = setupStartChoice({
  camera: () => $("pl-camera").click(), plan: () => pickBackground(), photo: () => photographPlan(), open: () => $<HTMLInputElement>("pl-file-open").click(),
  sketch: () => sketch.open(), blank: () => setTool("pipe"),
});
/** nur bei leerem Projekt, nicht im gemeinsamen Raum und nicht bei einem geteilten Link */
function offerStart(): void {
  const empty = editor.project.pages.every((g) => g.kind === "plan" && !g.elements.length && !g.background && !g.levels?.some((l) => l.background));
  if (reviewing() || jumpPending() || !empty || live?.session || live?.previewing || /[=]|^#foto/.test(location.hash) || !document.documentElement.classList.contains("m") || document.getElementById("aufmass")) return;
  startChoice.show();
}
/* Rasterstärke über einem eingefügten Plan/Bild (ohne Bild: volles Raster). Gilt für dieses Gerät. */
const gridOpacity = $<HTMLInputElement>("pl-grid-opacity");
{ const saved = Number(localStorage.getItem("bkbcadx-plan-grid-opacity")); if (localStorage.getItem("bkbcadx-plan-grid-opacity") !== null && saved >= 0 && saved <= 100) gridOpacity.value = String(saved); }
gridOpacity.addEventListener("input", () => { localStorage.setItem("bkbcadx-plan-grid-opacity", gridOpacity.value); applyGridOpacity(); });
function applyGridOpacity(): void {
  const gridOpacity = document.getElementById("pl-grid-opacity") as HTMLInputElement;
  const page = editor.page;
  const onImage = !!(page.background && page.backgroundVisible);
  canvas.gridLayer.style.opacity = onImage ? String(Number(gridOpacity.value) / 100) : "";
  const lab = gridOpacity.closest("label")!; if (lab.hidden === onImage) lab.hidden = !onImage;
}

// bkbCAD X: Symbole, Menüband, Befehlssuche, Modellbrowser, Titel, Statusleiste
applyIcons();
setupRibbon();
setupCommandSearch($<HTMLInputElement>("cmd-search"), $<HTMLUListElement>("cmd-results"), () => planLoaded);
const browser = new PlanBrowser($("model-browser"), editor, (l) => formatPlanLength(l, editor.page, unit()), (id) => {
  if (/^(circuit|room):/.test(id)) { elUi?.pick(id); return; }
  if (currentTool !== "select") setTool("select");
  editor.select(id);
});
{
  const btn = $<HTMLButtonElement>("pl-browser");
  const KEY = "zeichnungsseite:planung-modellbrowser";
  const apply = (hidden: boolean) => { document.body.classList.toggle("browser-hidden", hidden); btn.setAttribute("aria-pressed", String(!hidden)); };
  let hidden = false;
  try { hidden = localStorage.getItem(KEY) === "aus"; } catch { /* privates Fenster */ }
  apply(hidden);
  btn.addEventListener("click", () => {
    hidden = !document.body.classList.contains("browser-hidden");
    apply(hidden);
    try { localStorage.setItem(KEY, hidden ? "aus" : "an"); } catch { /* egal */ }
  });
}
const docTitle = $("doc-title");
const statusAids = $("status-aids");
const scaleGuide = buildScaleGuide({ startCalibrate: () => setTool("calibrate") });
$("model-browser").after(scaleGuide);
/** Grundriss, der noch auf seinen Maßstab wartet */
let scaleWaiting: string | null = null;
function updateScaleGuide(): void {
  const on = scaleFirst();
  // Maßstab gerade festgelegt: anbieten, Wände, Türen und Fenster aus dem Grundriss zu zeichnen
  const asset = curBg()?.bg.assetId ?? null;
  if (on) scaleWaiting = asset;
  else if (asset && asset === scaleWaiting) { scaleWaiting = null; setTimeout(() => { if (!viewOnly()) detect.offer(); }, 0); }
  detect.check();
  smart.check(); sketch.check(); heatSketch.check(); roof.check(); tilt.check();
  if (scaleGuide.hidden === !on) return;
  scaleGuide.hidden = !on;
  scaleGuide.classList.remove("is-on");
  document.body.classList.toggle("scale-first", on);
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-ptool]")) {
    if (NEEDS_SCALE.has(b.dataset.ptool ?? "")) b.classList.toggle("pl-needs-scale", on);
  }
}
afterPanel = () => {
  updateScaleGuide();
  browser.render();
  docTitle.textContent = `${editor.project.meta.name.trim() || "Unbenannt"} — ${editor.page.name}`;
  const on = (id: string) => ($<HTMLInputElement>(id).checked ? "ein" : "aus");
  statusAids.textContent = `Raster ${on("pl-grid")} · Fang ${on("pl-snap")} · Winkelfang ${on("pl-angle")} · Einheit ${unit()}`;
};
for (const id of ["pl-grid", "pl-snap", "pl-angle", "pl-unit"]) $(id).addEventListener("change", () => afterPanel());
afterPanel();

/* ---------------- Gemeinsam bearbeiten (Live-Raum) ---------------- */
const liveBtn = $("pl-live");
liveBtn.hidden = !liveOn();
liveBtn.addEventListener("click", () => { planCmdHelp = "live"; renderPanel(); panelHost.scrollTop = 0; });
const peopleSlot = h("div", { id: "pl-people" });
$("model-browser").prepend(peopleSlot);
/** erst nach dem Laden des eigenen Plans, sonst würde der den Raum überschreiben */
const livePlan = lazyPart(async () => {
  // auch bei einem frühen Tipp auf „Gemeinsam“ oder die Kamera: Ein Raum darf nie auf den noch leeren Plan treffen
  const [{ setupLivePlan }] = await Promise.all([import("./livePlan"), planLoaded]);
  live = setupLivePlan({
    editor, button: liveBtn, toast: (t, e) => toast(t, e ? "error" : "info"),
    download: (name, text) => download(name, text, "application/json"),
    saveOwn: saveLocal, fit: () => fitAll(), redraw: () => { shownAsset = ""; render(); },
    stopWork: () => {
      pendingCalibration = null; closeDevList(); mouseMenu.dismissFixed(); netUi.closePop();
      const t = tools[currentTool];
      if (t instanceof PolylineTool) t.reset();
      if (connectOn) setConnect(false);
      setTool("select");
    },
    locked: syncSurvey,
    entered: (v) => { want3d = v === "3d"; },
    // am Handy steht die Teilnehmerliste hinter dem Personen-Symbol oben
    people: (el, inRoom) => { peopleHook?.(); if (inRoom && document.documentElement.classList.contains("m")) peopleSlot.replaceChildren(); else if (el.childElementCount) peopleSlot.replaceChildren(el); else peopleSlot.replaceChildren(); },
  });
  render(); // die Hinweise im Plan bieten jetzt auch das Teilen an
});
lazyButton(liveBtn, livePlan, notLoaded);

setTool("select");
loadAutosavePlan().then(async (pf) => {
  if (pf) {
    editor.load(pf.project, pf.assets);
    toast("Letzter Stand wiederhergestellt (lokal auf diesem Gerät gespeichert).");
  }
  ownLoaded = true;
  applyLegacyHash();
  if (partner()) (await import("../partner/demo")).seedDemo(editor);
  editor.notify();
  fitAll();
  void askedHouse();
  if (partner()) (await import("../partner/order")).setupPartner({ editor, toast, draw: (a) => {
    if (modelKind(a.use)) { pickModel(a); return; }
    const s = sizes(), [fl, sg = fl] = a.size.split(" + "); s.twin = a.use === "pair" || (a.use !== "cold" && s.twin);
    if (a.use === "drain") s.pick.kondensat = fl; else { s.pick["kaelte-fluessig"] = fl; s.pick["kaelte-saug"] = sg; }
    saveSizes(); template.pipeKind = a.use === "drain" ? "kondensat" : "kaelte-saug"; setTool("pipe"); toolBox.open("pipe");
  } });
  // Der eigene Plan ist da. Gemeinsames Arbeiten kommt gleich dazu, ohne dass jemand darauf wartet
  void livePlan.get().catch(() => { /* lädt dann beim Antippen */ });
  if (/[?&]appbild=/.test(location.search)) void openAppImage(); else if (/[?&](papier|plan|kunde)=/.test(location.search) && !partner()) void openFromApp(); else offerStart();
}).finally(() => { $("pl-wait").remove(); markLoaded(); });

declare global {
  interface Window { __plan?: unknown }
}
window.__plan = { editor, canvas, setTool, fitAll, tools, computeBom, get tool() { return currentTool; }, view3d, building, detect, smart, sketch, heatSketch, roof, netUi, get live() { return live; } };

/* ---------------- Bereiche: Klima, Heizung, Elektro, Lüftung ---------------- */
function applyArea(): void {
  // eigene Klasse statt `hidden`: das setzt schon die Umschaltung Start/Ansicht
  for (const b of document.querySelectorAll<HTMLElement>(".bkb-bar [data-ptool]")) { const to = TOOL_AREAS[b.dataset.ptool!]; b.classList.toggle("pl-not-here", !!to && !offers(to, area())); }
  const heat = area() === "heizung", line = [...(document.querySelector('.bkb-bar [data-ptool="pipe"]')?.childNodes ?? [])].filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()).at(-1);
  if (line) line.textContent = area() === "klima" ? "Klimaleitung" : heat ? "Heizungsrohr" : "Leitung";
  // Gruppen, die nur zu einem Bereich gehören: data-only-area="heizung" usw.
  for (const g of document.querySelectorAll<HTMLElement>(".bkb-bar > [data-only-area]")) g.classList.toggle("pl-not-here", g.dataset.onlyArea !== area());
  if (!offers(PIPE_AREAS[template.pipeKind], area())) template.pipeKind = heat ? "heizung-vl" : inArea(PIPE_KIND, PIPE_AREAS)[0];
  if (!offers(DEVICE_AREAS[template.deviceKind], area())) template.deviceKind = inArea(DEVICE_KIND, DEVICE_AREAS)[0];
}
mountAreas(() => {
  applyArea(); closeDevList();
  if (currentTool === "heat" && area() !== "heizung") setTool("select");
  if (area() === "elektro") loadElectro(); else { elUi?.close(); if (currentTool === "edev" || currentTool === "elroom") setTool("select"); }
  const to = TOOL_AREAS[currentTool];
  if (to && !offers(to, area())) setTool("select");
  renderPanel(); render();
});
applyArea();
if (area() === "elektro") loadElectro();

countVisit("leitungsplan");
