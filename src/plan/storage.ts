/**
 * Planungsprojekte speichern und öffnen – nur lokal.
 * Datei: `.planung.json` mit Projekt und eingebetteten Plänen/Fotos (Originale).
 * Automatische Sicherung im Browser (IndexedDB) – verlässt das Gerät nicht.
 */
import { syncFloors } from "./floors";
import { partner } from "../partner/config";
import { parseCustomer } from "./customerPage";
import { parseHeating } from "../heizung/calc";
import { parseElDevice, parseElectro } from "../elektro/store";
import { PLAN_FORMAT, PLAN_VERSION, emptyPlanProject, type PlanElement, type PlanPage, type PlanProject, type PlanUnit } from "./model";
import type { Point } from "../viewport";
import { DEVICE_KIND, FITTING_KIND, MEDIUM, PIPE_KIND } from "./elements";
import { GZIP, pageAssets, partOf } from "./ownPart";
import { readSurvey, type Survey } from "../aufmass/survey";
import { parseProtocols, protocolImages } from "../klima/protocol";
import { LAYER_IDS, defaultLayers, type Flow, type Heights, type PageHouse, type PlanLevel, type Roof } from "./model";

export interface PlanFile {
  project: PlanProject;
  assets: Record<string, string>;
}

export class PlanFileError extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const str = (v: unknown, max = 500) => (typeof v === "string" ? v.slice(0, max) : "");

function point(v: unknown, where: string): Point {
  if (!isObj(v) || !isNum(v.x) || !isNum(v.y)) throw new PlanFileError(`${where}: ungültiger Punkt.`);
  return { x: v.x, y: v.y };
}

const posNum = (v: unknown): number | null => (isNum(v) && v > 0 ? v : null);
const anyNum = (v: unknown): number | null => (isNum(v) ? v : null);
const color = (v: unknown, fallback: string) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : fallback);
const flow = (v: unknown): Flow => (v === "forward" || v === "backward" ? v : "none");
function heights(v: unknown): Heights {
  const h = isObj(v) ? v : {};
  return { start: anyNum(h.start), end: anyNum(h.end), vertical: anyNum(h.vertical), reference: str(h.reference, 100) };
}

export function serializePlan(f: PlanFile): string {
  return JSON.stringify({ format: PLAN_FORMAT, version: PLAN_VERSION, project: f.project, assets: f.assets });
}

function parseElement(e: unknown, where: string): PlanElement | null {
  if (!isObj(e) || typeof e.id !== "string") throw new PlanFileError(`${where} ist beschädigt.`);
  if (e.type === "measure") return { id: e.id, type: "measure", a: point(e.a, where), b: point(e.b, where) };
  if (e.type === "pipe" || e.type === "duct") {
    if (!Array.isArray(e.points) || e.points.length < 2) throw new PlanFileError(`${where}: Leitung ohne Punkte.`);
    const points = e.points.slice(0, 2000).map((q) => point(q, where));
    const common = { id: e.id, points, label: str(e.label, 200), material: str(e.material, 200), insulation: str(e.insulation, 200), flow: flow(e.flow), heights: heights(e.heights) };
    if (e.type === "pipe") {
      const kind = typeof e.kind === "string" && e.kind in PIPE_KIND ? (e.kind as keyof typeof PIPE_KIND) : "sonstige";
      return { ...common, type: "pipe", kind, color: color(e.color, PIPE_KIND[kind].color), diameter: posNum(e.diameter), dimension: str(e.dimension, 100), deviceId: typeof e.deviceId === "string" ? e.deviceId : null, endDeviceId: typeof e.endDeviceId === "string" ? e.endDeviceId : null };
    }
    const medium = typeof e.medium === "string" && e.medium in MEDIUM ? (e.medium as keyof typeof MEDIUM) : "sonstige";
    return { ...common, type: "duct", medium, color: color(e.color, MEDIUM[medium].color), shape: e.shape === "round" ? "round" : "rect", width: posNum(e.width), height: posNum(e.height), diameter: posNum(e.diameter), basis: e.basis === "outer" ? "outer" : "inner", ...(typeof e.deviceId === "string" ? { deviceId: e.deviceId } : {}), ...(typeof e.endDeviceId === "string" ? { endDeviceId: e.endDeviceId } : {}) };
  }
  if (e.type === "fitting") {
    const medium = typeof e.medium === "string" && e.medium in MEDIUM ? (e.medium as keyof typeof MEDIUM) : "sonstige";
    const kind = typeof e.kind === "string" && e.kind in FITTING_KIND ? (e.kind as keyof typeof FITTING_KIND) : "gerade";
    return { id: e.id, type: "fitting", at: point(e.at, where), rotation: isNum(e.rotation) ? e.rotation : 0, kind, medium, color: color(e.color, MEDIUM[medium].color), angle: str(e.angle, 40), dimension: str(e.dimension, 100), label: str(e.label, 200) };
  }
  if (e.type === "device") {
    const kind = typeof e.kind === "string" && e.kind in DEVICE_KIND ? (e.kind as keyof typeof DEVICE_KIND) : "sonstiges";
    return { id: e.id, type: "device", at: point(e.at, where), rotation: isNum(e.rotation) ? e.rotation : 0, kind, label: str(e.label, 100), model: str(e.model, 200), width: posNum(e.width), depth: posNum(e.depth), mountHeight: anyNum(e.mountHeight), mountReference: str(e.mountReference, 100), color: color(e.color, DEVICE_KIND[kind].color), note: str(e.note, 2000) };
  }
  if (e.type === "edev") return parseElDevice(e);
  if (e.type === "note") return { id: e.id, type: "note", tip: point(e.tip, where), at: point(e.at, where), text: str(e.text, 2000), color: color(e.color, "#c62828") };
  if (e.type === "wall" || e.type === "ceiling") {
    const shape = e.shape === "round" || e.shape === "contour" ? e.shape : "rect";
    if (!Array.isArray(e.points)) throw new PlanFileError(`${where}: ${e.type === "wall" ? "Wand" : "Decke"} ohne Punkte.`);
    const points = e.points.slice(0, 2000).map((q) => point(q, where));
    if (points.length < (shape === "round" ? 2 : 3)) throw new PlanFileError(`${where}: ${e.type === "wall" ? "Wand" : "Decke"} mit zu wenigen Punkten.`);
    if (e.type === "wall") {
      const a = e.auto as { holes?: unknown; room?: { x: number; y: number; len: number; typed?: boolean } } | undefined, rm = a?.room;
      const auto = a && typeof a === "object" ? { auto: { holes: (Array.isArray(a.holes) ? a.holes : []).filter((q) => q && isNum(q.x) && isNum(q.y) && isNum(q.z)).slice(0, 200).map((q) => ({ x: q.x, y: q.y, z: q.z })), ...(rm && isNum(rm.x) && isNum(rm.y) && isNum(rm.len) ? { room: { x: rm.x, y: rm.y, len: rm.len, ...(rm.typed === true ? { typed: true } : {}) } } : {}) } } : {};
      return { id: e.id, type: "wall", shape, points, height: posNum(e.height), ...(e.sketched === true ? { sketched: true as const } : {}), ...roofOf(e.roof), ...auto };
    }
    return { id: e.id, type: "ceiling", shape, points, thickness: posNum(e.thickness) };
  }
  if (e.type === "opening") {
    if (typeof e.wallId !== "string") throw new PlanFileError(`${where}: Öffnung ohne Wand.`);
    return { id: e.id, type: "opening", kind: e.kind === "window" ? "window" : "door", wallId: e.wallId, at: point(e.at, where), angle: isNum(e.angle) ? e.angle : 0, width: posNum(e.width), height: posNum(e.height), sill: isNum(e.sill) && e.sill >= 0 ? e.sill : null, flip: isNum(e.flip) ? Math.max(0, Math.min(3, Math.round(e.flip))) : 0 };
  }
  return null; // unbekannte (neuere) Elementtypen werden übersprungen
}

function parseBackground(v: unknown, assets: Record<string, string>): PlanPage["background"] {
  if (!isObj(v) || typeof v.assetId !== "string" || !assets[v.assetId]) return null;
  const b = v;
  const background: NonNullable<PlanPage["background"]> = {
    assetId: b.assetId as string, name: str(b.name), source: b.source === "pdf" ? "pdf" : "image",
    widthPx: isNum(b.widthPx) ? b.widthPx : 1000, heightPx: isNum(b.heightPx) ? b.heightPx : 1000,
    pdfPage: isNum(b.pdfPage) ? b.pdfPage : undefined, pdfPtPerPx: isNum(b.pdfPtPerPx) ? b.pdfPtPerPx : undefined,
    locked: b.locked !== false, x: isNum(b.x) ? b.x : 0, y: isNum(b.y) ? b.y : 0, opacity: isNum(b.opacity) ? Math.min(1, Math.max(0.1, b.opacity)) : 1,
  };
  if (typeof b.originalAssetId === "string" && assets[b.originalAssetId]) {
    background.originalAssetId = b.originalAssetId;
    background.originalWidthPx = isNum(b.originalWidthPx) ? b.originalWidthPx : undefined;
    background.originalHeightPx = isNum(b.originalHeightPx) ? b.originalHeightPx : undefined;
    background.photoSteps = Array.isArray(b.photoSteps) ? b.photoSteps.filter((x): x is string => typeof x === "string").slice(0, 50).map((x) => x.slice(0, 200)) : [];
    background.fromOriginal = Array.isArray(b.fromOriginal) && b.fromOriginal.length === 9 && b.fromOriginal.every(isNum) ? (b.fromOriginal as number[]) : undefined;
    background.plane = isObj(b.plane) && isNum(b.plane.widthMm) && isNum(b.plane.heightMm) ? { widthMm: b.plane.widthMm, heightMm: b.plane.heightMm } : b.plane === null ? null : undefined;
  }
  return background;
}

function parseLevels(v: unknown, assets: Record<string, string>): PlanLevel[] | undefined {
  if (!Array.isArray(v) || !v.length) return undefined;
  const out: PlanLevel[] = [];
  for (const l of v.slice(0, 100)) {
    if (!isObj(l) || typeof l.id !== "string" || !isNum(l.height)) continue;
    if (out.some((x) => x.id === l.id)) continue;
    out.push({ id: l.id.slice(0, 80), name: str(l.name, 80) || `Ebene ${out.length + 1}`, height: l.height, color: color(l.color, "#8d6e63"), background: parseBackground(l.background, assets), mmPerPx: posNum(l.mmPerPx), ...(l.ceiling === true ? { ceiling: true, ceilingThickness: posNum(l.ceilingThickness) } : {}) });
  }
  return out.length ? out : undefined;
}

/** Ebenen-Angaben eines Bauteils übernehmen (nur wenn vorhanden). */
function levelExtras<T extends PlanElement>(el: T, e: Record<string, unknown>): T {
  if (typeof e.level === "string") el.level = e.level.slice(0, 80);
  if (el.type === "pipe" || el.type === "duct") {
    if (isObj(e.join) && typeof e.join.id === "string") el.join = { id: e.join.id, atStart: e.join.atStart === true };
    if (isObj(e.floors)) {
      const end = (v: unknown) => (isObj(v) && typeof v.page === "string" && typeof v.id === "string" ? { page: v.page, id: v.id, atStart: v.atStart === true, dz: isNum(v.dz) ? v.dz : 0 } : undefined), start = end(e.floors.start), stop = end(e.floors.end);
      if (start || stop) el.floors = { ...(start ? { start } : {}), ...(stop ? { end: stop } : {}) };
    }
    if (isObj(e.along) && typeof e.along.id === "string") el.along = { id: e.along.id, atStart: e.along.atStart === true, toStart: e.along.toStart === true };
    if (typeof e.bundle === "string") el.bundle = e.bundle.slice(0, 80);
    if (el.type === "pipe" && e.twin === true && el.bundle) el.twin = true;
    if (e.slope === true && el.points.length === 2 && el.heights.start !== null && el.heights.end !== null) el.slope = true;
    if (isNum(e.lane)) el.lane = Math.max(-6, Math.min(6, Math.round(e.lane)));
    if (str(e.system).trim()) el.system = str(e.system, 60).trim();
    if (Array.isArray(e.over)) { const over = e.over.filter((x): x is string => typeof x === "string").slice(0, 200); if (over.length) el.over = over; }
    if (e.bent === true) el.bent = true;
  }
  if (el.type === "device" && (e.mount === "boden" || e.mount === "wand")) el.mount = e.mount;
  if (el.type === "device" && isNum(e.units) && e.units >= 1) el.units = Math.min(64, Math.round(e.units));
  if (el.type === "device" && isObj(e.item) && str(e.item.no).trim()) el.item = { no: str(e.item.no, 60), name: str(e.item.name, 200) };
  if (el.type === "device" && el.mount && isObj(e.mountItem) && str(e.mountItem.no).trim()) el.mountItem = { no: str(e.mountItem.no, 60), name: str(e.mountItem.name, 200) };
  if (el.type === "device" && isObj(e.sound)) {
    const s = e.sound, one = <T extends string>(v: unknown, l: readonly T[]): T | null => (l.includes(v as T) ? (v as T) : null), n = (v: unknown, a: number, b: number) => (isNum(v) && v >= a && v <= b ? v : null);
    el.sound = { lw: n(s.lw, 20, 110), distance: n(s.distance, 1, 500), place: one(s.place, ["frei", "wand", "ecke"] as const), tone: one(s.tone, ["leise", "hoerbar", "deutlich"] as const), zone: one(s.zone, ["WR", "WA", "MI"] as const) };
  }
  if (el.type === "device" && isObj(e.lines)) {
    const s = e.lines, n = (v: unknown, b: number) => (isNum(v) && v >= 0 && v <= b ? v : null);
    el.lines = { maxEach: n(s.maxEach, 1000), maxTotal: n(s.maxTotal, 5000), maxRise: n(s.maxRise, 500), preLength: n(s.preLength, 1000), perMeter: n(s.perMeter, 1000), rise: n(s.rise, 500), extra: n(s.extra, 500) };
  }
  if (el.type === "fitting" && (e.side === "links" || e.side === "rechts")) el.side = e.side;
  if (el.type === "fitting" && typeof e.pipeKind === "string" && e.pipeKind in PIPE_KIND) {
    el.pipeKind = e.pipeKind as keyof typeof PIPE_KIND;
    el.color = color(e.color, PIPE_KIND[el.pipeKind].color);
  }
  return el;
}

function parsePages(arr: unknown[], assets: Record<string, string>, prefix = ""): PlanPage[] {
  return arr.map((pg, i): PlanPage => {
    const where = `${prefix}Blatt ${i + 1}`;
    if (!isObj(pg) || typeof pg.id !== "string") throw new PlanFileError(`${where} ist beschädigt.`);
    const background = parseBackground(pg.background, assets);
    let calibration: PlanPage["calibration"] = null;
    if (isObj(pg.calibration) && isNum(pg.calibration.mmPerPx) && pg.calibration.mmPerPx > 0) {
      const c = pg.calibration;
      calibration = { mmPerPx: c.mmPerPx as number, method: c.method === "pdf-scale" ? "pdf-scale" : c.method === "blank" ? "blank" : c.method === "rectified" ? "rectified" : c.method === "image-size" ? "image-size" : "known-length", note: str(c.note) };
    }
    const elements = Array.isArray(pg.elements) ? pg.elements.map((e, k) => { const el = parseElement(e, `${where}, Element ${k + 1}`); if (el?.type === "device") { const part = partOf((e as { part?: unknown }).part, (a) => a in assets); if (part) el.part = part; } return el && levelExtras(el, e as Record<string, unknown>); }).filter((e): e is PlanElement => e !== null) : [];
    const levels = parseLevels(pg.levels, assets);
    if (levels) {
      const ids = new Set(levels.map((l) => l.id));
      for (const x of elements) if (x.level && !ids.has(x.level)) delete x.level;
    } else for (const x of elements) delete x.level;
    const lineIds = new Set(elements.filter((x) => x.type === "pipe" || x.type === "duct").map((x) => x.id));
    for (const x of elements) if ((x.type === "pipe" || x.type === "duct") && x.join && !lineIds.has(x.join.id)) x.join = null;
    for (const x of elements) if ((x.type === "pipe" || x.type === "duct") && x.along && !lineIds.has(x.along.id)) delete x.along;
    // Türen und Fenster ohne ihre Wand fallen weg
    const walls = new Set(elements.filter((x) => x.type === "wall").map((x) => x.id));
    for (let k = elements.length - 1; k >= 0; k--) { const x = elements[k]; if (x.type === "opening" && !walls.has(x.wallId)) elements.splice(k, 1); }
    const devices = new Set(elements.filter((x) => x.type === "device").map((x) => x.id));
    for (const x of elements) if ((x.type === "pipe" || x.type === "duct") && x.deviceId && !devices.has(x.deviceId)) x.deviceId = null;
    for (const x of elements) if ((x.type === "pipe" || x.type === "duct") && x.endDeviceId && !devices.has(x.endDeviceId)) x.endDeviceId = null;
    // Kreuzungen mit gelöschten Leitungen vergessen
    for (const x of elements) if ((x.type === "pipe" || x.type === "duct") && x.over) { x.over = x.over.filter((id) => lineIds.has(id)); if (!x.over.length) delete x.over; }
    const layers = defaultLayers();
    if (isObj(pg.layers)) for (const l of LAYER_IDS) {
      const v = pg.layers[l];
      if (isObj(v)) layers[l] = { visible: v.visible !== false, locked: v.locked === true };
    }
    const electro = parseElectro(pg.electro);
    return { id: pg.id, kind: pg.kind === "photo" ? "photo" : "plan", name: str(pg.name, 120) || where, background, calibration, elements, layers, backgroundVisible: pg.backgroundVisible !== false, ...(pg.camera === true ? { camera: true, ...surveyOf(pg.survey) } : isObj(pg.survey) && pg.survey.on === true ? surveyOf(pg.survey) : {}), ...(isObj(pg.stand) && isNum(pg.stand.x) && isNum(pg.stand.y) ? { stand: { x: pg.stand.x, y: pg.stand.y, ...(isNum(pg.stand.z) ? { z: pg.stand.z } : {}) } } : {}),
      ...(isObj(pg.drillBits) ? { drillBits: Object.fromEntries(Object.entries(pg.drillBits).filter((e): e is [string, number] => isNum(e[1]) && e[1] > 0).slice(0, 500)) } : {}),
      ...(isNum(pg.passGap) && pg.passGap >= 0 ? { passGap: pg.passGap } : {}), ...(electro ? { electro } : {}), ...houseOf(pg.house),
      ...(levels ? { levels, activeLevel: typeof pg.activeLevel === "string" && levels.some((l) => l.id === pg.activeLevel) ? pg.activeLevel : levels[0].id } : {}) };
  });
}

/** Aufmaß nur übernehmen, wenn es vollständig stimmt; sonst bleibt der gezeichnete Plan ohne es */
function houseOf(v: unknown): { house?: PageHouse } { return isObj(v) && typeof v.id === "string" && typeof v.storey === "string" ? { house: { id: v.id.slice(0, 80), name: str(v.name, 200), storey: v.storey.slice(0, 80), z: isNum(v.z) ? v.z : 0, rev: str(v.rev, 40), at: isNum(v.at) ? v.at : 0 } } : {}; }
/** Dachschräge an einer Wand; unsinnige Werte fallen weg */
function roofOf(v: unknown): { roof?: Roof } { return isObj(v) && isNum(v.knee) && isNum(v.angle) && isNum(v.top) && v.knee >= 0 && v.angle >= 5 && v.angle <= 80 && v.top > v.knee ? { roof: { knee: v.knee, angle: v.angle, top: v.top, side: v.side === -1 ? -1 : 1 } } : {}; }
function surveyOf(v: unknown): { survey?: Survey } { const s = isObj(v) ? readSurvey(JSON.stringify(v)) : null; return s ? { survey: s } : {}; }

function parseMeta(v: unknown): PlanProject["meta"] {
  const m = isObj(v) ? v : {};
  return { name: str(m.name, 200), object: str(m.object, 200), date: str(m.date, 20), revision: str(m.revision, 40), author: str(m.author, 200), note: str(m.note, 2000) };
}

function parseRevisions(v: unknown, assets: Record<string, string>): PlanProject["revisions"] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 200).filter(isObj).map((r, i) => {
    const pages = Array.isArray(r.pages) ? parsePages(r.pages, assets, `Planstand ${i + 1}, `) : [];
    return {
      id: typeof r.id === "string" ? r.id : `v-${i}`,
      revision: str(r.revision, 40), date: str(r.date, 20), note: str(r.note, 2000), savedAt: str(r.savedAt, 40),
      meta: parseMeta(r.meta), unit: (r.unit === "mm" || r.unit === "cm" ? r.unit : "m") as PlanUnit, pages, bom: parseBom(r.bom),
    };
  }).filter((r) => r.pages.length > 0);
}

function parseAssembly(v: unknown): PlanProject["assembly"] {
  const a = isObj(v) ? v : {};
  const date = (x: unknown) => (typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : "");
  const steps = Array.isArray(a.steps) ? a.steps.slice(0, 500).filter(isObj).map((s, i) => ({
    id: typeof s.id === "string" ? s.id : `s-${i}`, title: str(s.title, 200), scope: str(s.scope, 500), start: date(s.start), end: date(s.end),
    crew: isNum(s.crew) && s.crew >= 0 ? Math.round(s.crew) : null, staff: str(s.staff, 300), note: str(s.note, 2000), done: s.done === true,
  })) : [];
  return { steps, notes: str(a.notes, 5000) };
}

function parseBom(v: unknown): PlanProject["bom"] {
  const b = isObj(v) ? v : {};
  const manual = Array.isArray(b.manual) ? b.manual.slice(0, 500).filter(isObj).map((m) => ({
    id: typeof m.id === "string" ? m.id : `b-${Math.random().toString(36).slice(2, 8)}`,
    text: str(m.text, 200), spec: str(m.spec, 200), qty: isNum(m.qty) && m.qty >= 0 ? m.qty : null, unit: str(m.unit, 20) || "Stk", note: str(m.note, 500),
  })) : [];
  const overrides: PlanProject["bom"]["overrides"] = {};
  if (isObj(b.overrides)) for (const [k, o] of Object.entries(b.overrides).slice(0, 1000)) {
    if (!isObj(o)) continue;
    overrides[k.slice(0, 300)] = { qty: isNum(o.qty) && o.qty >= 0 ? o.qty : null, note: str(o.note, 500), excluded: o.excluded === true };
  }
  return { manual, overrides };
}

export function parsePlan(text: string): PlanFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new PlanFileError("Die Datei ist kein gültiges Planungsprojekt (kein JSON).");
  }
  if (!isObj(raw) || raw.format !== PLAN_FORMAT) throw new PlanFileError("Die Datei ist kein Planungsprojekt dieser Anwendung.");
  if (!isNum(raw.version) || raw.version > PLAN_VERSION) throw new PlanFileError("Die Datei stammt aus einer neueren Version der Anwendung.");
  const pr = raw.project;
  if (!isObj(pr) || !Array.isArray(pr.pages)) throw new PlanFileError("Das Projekt ist beschädigt.");
  const assetsRaw = isObj(raw.assets) ? raw.assets : {};
  const assets: Record<string, string> = {};
  for (const [k, v] of Object.entries(assetsRaw)) if (typeof v === "string" && (v.startsWith("data:image/") || v.startsWith(GZIP))) assets[k] = v;

  const base = emptyPlanProject();
  const m = isObj(pr.meta) ? pr.meta : {};
  const pages: PlanPage[] = parsePages(pr.pages, assets);
  if (!pages.length) pages.push(base.pages[0]);
  const unit: PlanUnit = pr.unit === "mm" || pr.unit === "cm" ? pr.unit : "m";
  const heating = parseHeating(pr.heating);
  const project: PlanProject = {
    format: PLAN_FORMAT, version: PLAN_VERSION,
    meta: { name: str(m.name, 200), object: str(m.object, 200), date: str(m.date, 20) || base.meta.date, revision: str(m.revision, 40), author: str(m.author, 200), note: str(m.note, 2000) },
    unit, pages, bom: parseBom(pr.bom), revisions: parseRevisions(pr.revisions, assets), assembly: parseAssembly(pr.assembly), ...(heating ? { heating } : {}),
    activePageId: typeof pr.activePageId === "string" && pages.some((p) => p.id === pr.activePageId) ? pr.activePageId : pages[0].id,
  };
  const protocols = parseProtocols(pr.protocols, (id) => id in assets);
  if (protocols.length) project.protocols = protocols;
  const customer = parseCustomer(pr.customer);
  if (customer) project.customer = customer;
  if (typeof pr.appPlan === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(pr.appPlan)) project.appPlan = pr.appPlan;
  if (typeof pr.cartFill === "string" && /^korb-[0-9a-z-]{1,60}$/.test(pr.cartFill)) project.cartFill = pr.cartFill;
  if (isObj(pr.order)) {
    const o = pr.order, map = <T extends string | number>(v: unknown, type: "string" | "number") => Object.fromEntries(Object.entries(isObj(v) ? v : {}).filter(([k, x]) => typeof x === type && (typeof x !== "number" || (Number.isInteger(x) && x >= 0)) && k !== "__proto__").slice(0, 500)) as Record<string, T>;
    project.order = { choice: map<string>(o.choice, "string"), amount: map<number>(o.amount, "number"), extra: (Array.isArray(o.extra) ? o.extra : []).filter((e) => isObj(e) && typeof e.no === "string" && Number.isInteger(e.n) && (e.n as number) > 0).slice(0, 500).map((e) => ({ no: String(e.no).slice(0, 60), n: Number(e.n) })) };
  }
  syncFloors(project);
  // nur benutzte Bilder behalten
  const used = new Set([...pages, ...project.revisions.flatMap((r) => r.pages)].flatMap(pageAssets));
  for (const id of protocols.flatMap(protocolImages)) used.add(id);
  for (const k of Object.keys(assets)) if (!used.has(k)) delete assets[k];
  return { project, assets };
}

export function planFilename(p: PlanProject): string {
  const ascii = (t: string) => t.replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/Ä/g, "Ae").replace(/Ö/g, "Oe").replace(/Ü/g, "Ue").replace(/ß/g, "ss");
  const base = ascii(p.meta.name || "Planung").replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "Planung";
  const rev = p.meta.revision ? `_Stand-${ascii(p.meta.revision).replace(/[^A-Za-z0-9]+/g, "")}` : "";
  return `${base}${rev}_${p.meta.date || "ohne-Datum"}.planung.json`;
}

/* ---------------- automatische Sicherung (IndexedDB) ---------------- */
// Kunden eines Lieferanten haben ihren eigenen Plan, getrennt vom normalen Programm
const DB = partner() ? `planung-${partner()!.client.code}` : "zeichnungsseite-planung";
const STORE = "autosave";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function autosavePlan(f: PlanFile): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(serializePlan(f), "current");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function loadAutosavePlan(): Promise<PlanFile | null> {
  try {
    const db = await openDb();
    const text = await new Promise<string | undefined>((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).get("current");
      req.onsuccess = () => resolve(req.result as string | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return text ? parsePlan(text) : null;
  } catch {
    return null;
  }
}
