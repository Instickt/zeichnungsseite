/** Fußbodenheizung und Geräte in den Plan übernehmen. Alles sind normale Bauteile: 2D, 3D, Stückliste und Angebot arbeiten damit. */
import { turn, v3 } from "../aufmass/geo";
import { edgesOf } from "../aufmass/shape";
import { emptySurvey, room, shapes, type Shape } from "../aufmass/survey";
import { insertSurvey } from "../aufmass/toPlan";
import { makeDevice, makeNote, makePipe, nextDeviceLabel } from "../plan/elements";
import { GROUND_ID, levelsOf } from "../plan/levels";
import { makePage, type Device, type DeviceKind, type PlanPage, type PlanProject } from "../plan/model";
import type { Point } from "../viewport";
import { pathLength, type FloorLayout } from "./floor";
import { pipeName, type FloorPipe } from "./rules";
import type { Part } from "./parts";
import { PIPES, RAD_DEPTH, isOpen, radiatorOf, bufferTank, hotWater, pumpSize, runs, vessel, type HeatPlan } from "./calc";

/** aufgenommener Raum, so gedreht wie im Plan */
export interface HeatRoom { id: string; page: string; name: string; pts: Point[]; /** Maße kommen aus der Kamera */ rough: boolean; /** lichte Höhe mm */ height?: number | null; /** Ebene; ohne Angabe sagt es die Aufnahme, sonst das Erdgeschoss */ level?: string }
const outline = (x: Shape, yaw: number): Point[] => x.pts.map((p) => { const q = turn(p, yaw); return { x: q.x, y: q.y }; });
export function heatRooms(p: PlanProject): HeatRoom[] {
  return p.pages.flatMap((g) => (g.survey ? shapes(g.survey).filter((x) => !x.open && x.pts.length > 2).map((x) => ({ id: x.id, page: g.id, name: room(g.survey!, x.room).name, pts: outline(x, g.survey!.yaw ?? 0), rough: !x.typed, height: x.height })) : []));
}
/** Rechteckiger Raum mit eingetippten Maßen; Höhe bleibt offen */
export const typedRoom = (w: number, d: number): HeatRoom => ({ id: "", page: "", name: "Raum 1", pts: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: d }, { x: 0, y: d }], rough: false });
/** getippten Raum als eigenes Blatt mit Wänden anlegen */
export function addTypedRoom(p: PlanProject, r: HeatRoom): HeatRoom {
  const s = emptySurvey(r.name), n = Date.now().toString(36);
  s.yaw = 0; s.shapes = [{ id: `e${n}`, room: s.rooms[0].id, pts: r.pts.map((q) => v3(q.x, q.y, 0)), height: r.height ?? null, typed: true, at: v3(r.pts[2].x / 2, r.pts[2].y / 2, 0) }];
  const page = insertSurvey(p, s);
  return { ...r, id: `e${n}`, page: page.id };
}

/** Weg bei der halben Länge teilen: vorne Vorlauf (warm), hinten Rücklauf (kühler) */
export function halves(P: Point[]): [Point[], Point[]] {
  const half = pathLength(P) / 2; let s = 0;
  for (let i = 1; i < P.length; i++) {
    const l = Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y);
    if (s + l >= half) { const t = l ? (half - s) / l : 0, m = { x: P[i - 1].x + (P[i].x - P[i - 1].x) * t, y: P[i - 1].y + (P[i].y - P[i - 1].y) * t }; return [[...P.slice(0, i), m], [m, ...P.slice(i)]]; }
    s += l;
  }
  return [P, P.slice(-1)];
}
export const RETURN_COLOR = "#2f74c8";
const m1 = (mm: number) => (mm / 1000).toLocaleString("de-DE", { maximumFractionDigits: 1 });
export interface FloorChoice { pipe: FloorPipe; spacing: number; /** einfacher Weg zum Verteiler, null = offen */ feed: number | null }
/** Ebene, auf der die Heizkreise dieses Raums liegen */
export function floorLevel(page: PlanPage, r: HeatRoom): string {
  const z = page.survey && shapes(page.survey).find((x) => x.id === r.id)?.pts[0].z, L = levelsOf(page);
  return (z === undefined ? L.find((l) => l.id === (r.level ?? GROUND_ID)) ?? L[0] : L.reduce((a, b) => (Math.abs(b.height - z) < Math.abs(a.height - z) ? b : a))).id;
}
/** Heizkreise in den Raum legen; eine frühere Verlegung in diesem Raum wird ersetzt */
export function insertFloor(p: PlanProject, r: HeatRoom, f: FloorLayout, c: FloorChoice): PlanPage | null {
  const page = p.pages.find((g) => g.id === r.page); if (!page) return null;
  const pre = `fbh-${r.id}-`, level = floorLevel(page, r);
  page.elements = page.elements.filter((e) => !e.id.startsWith(pre));
  f.circuits.forEach((k, i) => halves(k.path).forEach((pts, back) => {
    const e = makePipe(pts.map((q) => ({ x: Math.round(q.x * 10) / 10, y: Math.round(q.y * 10) / 10 })), "fussboden");
    e.id = `${pre}${i + 1}${back ? "r" : "v"}`; e.level = level; e.diameter = c.pipe.outer; e.dimension = `${pipeName(c.pipe)} mm`; e.heights = { ...e.heights, start: 0, end: 0 };
    if (back) { e.color = RETURN_COLOR; e.join = { id: `${pre}${i + 1}v`, atStart: false }; }
    page.elements.push(e);
  }));
  // unter dem Raum, damit der Text in seiner Breite bleibt
  const low = r.pts.reduce((a, q) => (q.y < a.y - 1 || (Math.abs(q.y - a.y) <= 1 && q.x < a.x) ? q : a)), n = f.circuits.length, e = makeNote({ x: low.x + 150, y: low.y + 60 }, { x: low.x + 500, y: low.y - 1000 });
  e.id = `${pre}text`; e.level = level; e.color = "#c62828";
  e.text = `Fußbodenheizung ${r.name}: ${n === 1 ? "1 Heizkreis" : `${n} Heizkreise`}\nRohr ${pipeName(c.pipe)} mm, Abstand ${c.spacing / 10} cm\n${f.circuits.map((k, i) => `HK ${i + 1}: ${m1(k.length)} m`).join(" · ")}${c.feed === null ? "\nWeg zum Verteiler offen" : ""}`;
  page.elements.push(e);
  const id = `${pre}weg`, qty = c.feed === null ? null : (2 * c.feed * n) / 1000;
  p.bom.manual = p.bom.manual.filter((x) => x.id !== id);
  if (qty !== 0) p.bom.manual.push({ id, text: "Fußbodenheizung, Rohr bis zum Verteiler", spec: `${pipeName(c.pipe)} mm`, qty, unit: "m", note: `${r.name}: Vor- und Rücklauf für ${n === 1 ? "1 Heizkreis" : `${n} Heizkreise`}` });
  p.activePageId = page.id;
  return page;
}

/** eigenes Blatt „Heizung“; ein leeres aktuelles Blatt wird dafür genommen */
function heatPage(p: PlanProject): PlanPage {
  const have = p.pages.find((g) => g.name === "Heizung"); if (have) return have;
  const cur = p.pages.find((g) => g.id === p.activePageId)!, page = makePage("plan", "Heizung");
  if (!cur.elements.length && !cur.background && cur.kind === "plan") p.pages[p.pages.indexOf(cur)] = page; else p.pages.push(page);
  return page;
}
/** so viele Geräte dieser Art, wie gebraucht werden; Vorhandene bleiben stehen */
function ensure(p: PlanProject, page: PlanPage, kind: DeviceKind, qty: number): Device[] {
  const mine = () => page.elements.filter((e): e is Device => e.type === "device" && e.kind === kind);
  for (let i = mine().length; i < qty; i++) { const k = page.elements.filter((q) => q.type === "device").length, e = makeDevice({ x: (k % 3) * 1700, y: -Math.floor(k / 3) * 1700 }, kind, nextDeviceLabel(p.pages.flatMap((g) => g.elements).concat(page.elements), kind)); if (kind === "waermepumpe") e.mount = "boden"; page.elements.push(e); }
  return mine();
}
const kwText = (v: number) => v.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/**
 * Ergebnis der Planung übernehmen: Wärmepumpe und Speicher mit ihrer Größe, Heizkörper im Raum an der Außenwand,
 * Rohre in die Stückliste (Länge offen). Räume ohne Zeichnung kommen nur in die Stückliste. Gibt die Zahl der gesetzten Heizkörper zurück.
 */
export function insertPlanned(p: PlanProject, plan: HeatPlan): number {
  const page = heatPage(p), w = hotWater(plan), b = bufferTank(plan), v = vessel(plan), own = "Aus der Heizungsplanung, Hersteller offen.";
  // eine eingetragene Marke bleibt; nur leere Felder und die eigenen Größen werden geschrieben
  const size = (kind: DeviceKind, text: string, more = "") => { const e = ensure(p, page, kind, 1)[0]; if (e.model.trim() && !e.note.startsWith(own)) return; e.model = text; e.note = [own, more].filter(Boolean).join(" "); };
  size("waermepumpe", `mindestens ${kwText(pumpSize(plan))} kW`, `Bei ${String(plan.outside).replace("-", "−")} °C draußen.`);
  if (plan.persons && w.size) size("warmwasserspeicher", `${w.size} l`, `Wärmetauscher mindestens ${kwText(w.coil)} m².`);
  if (plan.buffer && b.size) size("pufferspeicher", `${b.size} l`);
  if (v.size && !isOpen(plan, "rise")) size("ausdehnungsgefaess", `${v.size} l`, `Vordruck ${kwText(v.pre)} bar.`);
  const pre = "hzhk-", mine = "hzrohr-"; p.bom.manual = p.bom.manual.filter((m) => !m.id.startsWith(pre) && !m.id.startsWith(mine));
  const rooms = heatRooms(p); let n = 0;
  for (const g of p.pages) g.elements = g.elements.filter((e) => !(e.id.startsWith(pre) && !plan.rooms.some((r) => !r.floor && radiatorOf(r) && e.id === pre + r.id)));
  for (const r of plan.rooms) {
    const x = radiatorOf(r), id = pre + r.id; if (r.floor || !x) continue;
    const spec = `Typ ${x.type}, ${x.height} × ${x.length} mm`, f = rooms.find((q) => q.id === r.from), g = f && p.pages.find((q) => q.id === f.page);
    if (!f || !g) { p.bom.manual.push({ id, text: "Heizkörper", spec, qty: 1, unit: "Stk", note: r.name }); continue; }
    const old = g.elements.find((e): e is Device => e.type === "device" && e.id === id), walls = wallsOf(f.pts), k = walls[r.outer.length ? r.outer.reduce((a, i) => (walls[i] && walls[i].mm > (walls[a]?.mm ?? 0) ? i : a), r.outer[0]) : 0];
    const e = old ?? makeDevice({ x: (k.a.x + k.b.x) / 2 - k.out.x * (RAD_DEPTH[x.type] / 2 + 40), y: (k.a.y + k.b.y) / 2 - k.out.y * (RAD_DEPTH[x.type] / 2 + 40) }, "heizkoerper", nextDeviceLabel(p.pages.flatMap((q) => q.elements), "heizkoerper"));
    if (!old) { e.id = id; e.rotation = Math.round((Math.atan2(-k.out.x, k.out.y) * 180) / Math.PI); g.elements.push(e); }
    e.width = x.length; e.depth = RAD_DEPTH[x.type]; e.model = spec; n++;
  }
  const by = new Map<string, string[]>(); for (const r of runs(plan)) by.set(r.size.name, [...(by.get(r.size.name) ?? []), r.name]);
  for (const [name, where] of by) p.bom.manual.push({ id: mine + name.replace(/\W+/g, "-"), text: `Heizungsrohr ${PIPES[plan.pipe].name}`, spec: `${name} mm`, qty: null, unit: "m", note: where.join(", ").slice(0, 480) });
  p.activePageId = n ? p.pages.find((g) => g.elements.some((e) => e.id.startsWith(pre)))!.id : page.id;
  return n;
}

/** Geräte in Reihen auf ein eigenes Blatt stellen (zum Verschieben), Kleinteile in die Stückliste. Schon Vorhandenes bleibt. */
export function insertParts(p: PlanProject, list: { part: Part; qty: number }[]): PlanPage {
  const page = heatPage(p);
  for (const { part, qty } of list) {
    if (part.device) { ensure(p, page, part.device, qty); continue; }
    const id = `heizung-${part.id}`, old = p.bom.manual.find((m) => m.id === id), open = part.unit === "m";
    if (old) { if (!open) old.qty = qty; } else p.bom.manual.push({ id, text: part.name, spec: "Ausführung offen", qty: open ? null : qty, unit: part.unit ?? "Stk", note: "" });
  }
  const keep = new Set(list.map((l) => `heizung-${l.part.id}`));
  p.bom.manual = p.bom.manual.filter((m) => !m.id.startsWith("heizung-") || keep.has(m.id));
  p.activePageId = page.id;
  return page;
}
/** Wandlängen des Raums der Reihe nach (für die Beschriftung) */
export const wallsOf = (pts: Point[]): { a: Point; b: Point; out: Point; mm: number }[] =>
  edgesOf({ id: "", room: "", pts: pts.map((q) => v3(q.x, q.y, 0)), height: null, at: v3(0, 0, 0) }).map((e) => ({ a: e.a, b: e.b, out: e.out, mm: Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y) }));
