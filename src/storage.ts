/**
 * Projektdatei (.zeichnung.json) speichern/öffnen und automatische Sicherung im Browser.
 * Alles bleibt auf dem Gerät – es wird nichts an einen Server gesendet.
 */
import type { Feature3D, Model3D } from "./cad/model3d";
import { takeSource, type BaseSource, type BaseSpec } from "./cad/base";
import { PROJECT_FORMAT, PROJECT_VERSION, emptyProject, emptyDisc, newId, type Disc, type DiscEdge, type DiscSink, type Contour, type Corner, type Project, type Shape, type SketchStroke, type SheetNote } from "./model";
import type { Point } from "./viewport";
import { leseFem } from "./cad/fem/typen";

export const AUTOSAVE_KEY = "zeichnungsseite:autosave";
export const FILE_EXTENSION = ".zeichnung.json";

export class ProjectFileError extends Error {}

export const BKBCADX_FORMAT = "bkbcadx";
export const BKBCADX_VERSION = 1;
export interface HistoryEntry { label: string; at: string }

/** .bkbcadx: Projekt mit 2D, Maßen, Konstruktionsbaum, Parametern, Werkstoff und Änderungsverlauf. */
export function serializeBkbcadx(p: Project, history: HistoryEntry[]): string {
  return JSON.stringify({ format: BKBCADX_FORMAT, formatVersion: BKBCADX_VERSION, app: "bkbCAD X (Zeichnungsseite)", projectFormat: PROJECT_FORMAT, projectVersion: PROJECT_VERSION, savedAt: new Date().toISOString(), history, project: p }, null, 2) + "\n";
}

/** Änderungsverlauf aus einer .bkbcadx-Datei (leer bei anderen Dateien). */
export function parseHistory(text: string): HistoryEntry[] {
  try {
    const raw = JSON.parse(text);
    if (!isObj(raw) || raw.format !== BKBCADX_FORMAT || !Array.isArray(raw.history)) return [];
    return raw.history.filter(isObj).filter((h) => typeof h.label === "string" && typeof h.at === "string").slice(-2000).map((h) => ({ label: h.label as string, at: h.at as string }));
  } catch { return []; }
}

const FEATURE_TYPES = ["base", "fillet", "chamfer", "hole", "pocket", "pattern", "shell", "groove", "sketch", "thread", "plane", "revolve", "sweep", "loft", "rib", "draft", "mirror", "combine"];
/** 3D-Modell prüfen und nur bekannte Felder übernehmen. */
export function parseModel3D(raw: unknown): Model3D | null {
  if (!isObj(raw) || !Array.isArray(raw.features)) return null;
  const str = (v: unknown, d = "") => (typeof v === "string" ? v.slice(0, 200) : typeof v === "number" ? String(v) : d);
  const features = raw.features.filter(isObj).filter((f) => FEATURE_TYPES.includes(f.type as string)).slice(0, 500).map((f) => {
    const out: Record<string, unknown> = { id: str(f.id) || newId("f"), name: str(f.name, "Schritt"), type: f.type };
    if (f.suppressed === true) out.suppressed = true;
    for (const [k, v] of Object.entries(f)) {
      if (k in out || k === "suppressed") continue;
      if (typeof v === "string" || typeof v === "number") out[k] = str(v);
      else if (v === null) out[k] = null;
      else if (k === "counterbore" && isObj(v)) out[k] = { diameter: str(v.diameter), depth: str(v.depth) };
      else if (typeof v === "boolean") out[k] = v;
      else if (k === "picked" && Array.isArray(v)) out[k] = v.filter(isObj).slice(0, 500).filter((r) => Array.isArray(r.at) && r.at.length === 3).map((r) => ({
        ...(typeof r.kind === "string" ? { kind: str(r.kind) } : {}), ...(Array.isArray(r.n) ? { n: cleanData(r.n) } : {}),
        at: (r.at as unknown[]).map((a) => isObj(a) && isNum(a.frac) ? { frac: a.frac } : isObj(a) && isNum(a.off) ? { from: a.from === "max" ? "max" : "min", off: a.off } : { frac: 0 }),
      }));
      else if (k === "shapes" && Array.isArray(v)) out[k] = v.filter(isObj).slice(0, 200).map((q) => ({
        id: str(q.id) || newId("s"), kind: q.kind === "circle" ? "circle" : q.kind === "poly" ? "poly" : q.kind === "text" ? "text" : "rect", x: str(q.x), y: str(q.y), w: str(q.w), h: str(q.h), r: str(q.r, "0"), d: str(q.d),
        ...(q.kind === "text" ? { text: str(q.text).slice(0, 200) } : {}),
        ...(q.ref === true ? { ref: true } : {}), ...(q.aux === true ? { aux: true } : {}), ...(q.curve === true ? { curve: true } : {}),
        ...(q.kind === "poly" ? { pts: (Array.isArray(q.pts) ? q.pts : []).filter(isObj).slice(0, 500).map((p) => ({ x: str(p.x), y: str(p.y) })), closed: q.closed === true, ...(Array.isArray(q.corners) ? { corners: q.corners.slice(0, 500).map((k: unknown) => (isObj(k) && (k.type === "radius" || k.type === "chamfer") ? { type: k.type as "radius" | "chamfer", size: str(k.size) } : null)) } : {}) } : {}),
      }));
      else if (k === "regions" && Array.isArray(v)) out[k] = v.filter((x) => typeof x === "string").slice(0, 100).map((x) => (x as string).slice(0, 2000));
      // übrige Unterangaben (Lage auf der Fläche, Senkung, Winkel, Achse, Quellen, Bedingungen …) unverändert übernehmen
      else if (Array.isArray(v) || isObj(v)) out[k] = cleanData(v);
    }
    return out as unknown as Feature3D;
  });
  if (!features.length || features[0].type !== "base") return null;
  const parameters = (Array.isArray(raw.parameters) ? raw.parameters : []).filter(isObj).slice(0, 200).map((q) => ({ name: str(q.name), expr: str(q.expr), ...(typeof q.note === "string" ? { note: q.note.slice(0, 200) } : {}) }));
  const mat = isObj(raw.material) ? raw.material : {};
  const src = parseSource(raw.source);
  const more: Partial<Model3D> = {};
  const fem = isObj(raw.fem) ? leseFem(cleanData(raw.fem)) : undefined;
  if (fem) more.fem = fem;
  if (isObj(raw.look)) more.look = cleanData(raw.look) as Model3D["look"];
  if (isObj(raw.bodies)) more.bodies = Object.fromEntries(Object.entries(raw.bodies).slice(0, 200).filter((e): e is [string, Record<string, unknown>] => isObj(e[1])).map(([k, b]) => [k, { ...(typeof b.name === "string" ? { name: b.name.slice(0, 200) } : {}), ...(b.hidden === true ? { hidden: true } : {}) }]));
  return { ...(src ? { source: src } : {}), ...more, features, parameters, material: { name: str(mat.name), density: isNum(mat.density) && mat.density > 0 ? mat.density : null } };
}

/** Daten aus einer Datei: nur Zahlen, Zeichenketten, Listen und Objekte daraus (keine Funktionen, begrenzte Größe). */
function cleanData(v: unknown, depth = 0): unknown {
  if (depth > 8) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") return v.slice(0, 200);
  if (typeof v === "boolean" || v === null) return v;
  if (Array.isArray(v)) return v.slice(0, 5000).map((x) => cleanData(x, depth + 1));
  if (isObj(v)) return Object.fromEntries(Object.entries(v).slice(0, 50).map(([k, x]) => [k, cleanData(x, depth + 1)]));
  return null;
}
const BASE_KINDS = ["plate", "shaft", "disc", "solid", "import", "missing"];
/** Übernommene 2D-Grundform: nur Zahlen, Zeichenketten und Listen/Objekte daraus (keine Funktionen, begrenzte Größe). */
function parseSource(raw: unknown): BaseSource | null {
  if (!isObj(raw) || !isObj(raw.spec) || !BASE_KINDS.includes(raw.spec.kind as string)) return null;
  // eingelesene Datei (STEP/STL): Inhalt vollständig behalten, sonst fehlt nach dem Öffnen der Grundkörper
  const sp = raw.spec, imp = sp.kind === "import";
  if (imp && (typeof sp.data !== "string" || typeof sp.name !== "string" || (sp.format !== "step" && sp.format !== "stl"))) return null;
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 100).map((x) => (x as string).slice(0, 300)) : []);
  return {
    spec: (imp ? { kind: "import", name: (sp.name as string).slice(0, 200), format: sp.format, data: sp.data } : cleanData(sp)) as BaseSpec,
    warnings: list(raw.warnings), missing: list(raw.missing),
    thickness: isNum(raw.thickness) && raw.thickness > 0 ? raw.thickness : null,
    at: typeof raw.at === "string" ? raw.at.slice(0, 40) : "",
  };
}

export function serializeProject(p: Project): string {
  return JSON.stringify(p, null, 2) + "\n";
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function point(v: unknown, where: string): Point {
  if (!isObj(v) || !isNum(v.x) || !isNum(v.y)) throw new ProjectFileError(`Ungültiger Punkt in ${where}.`);
  return { x: v.x, y: v.y };
}

function status(v: unknown): "estimated" | "confirmed" {
  return v === "confirmed" ? "confirmed" : "estimated";
}

/**
 * Liest eine Projektdatei, prüft sie und ergänzt fehlende Felder älterer Versionen.
 * Wirft `ProjectFileError` mit einer verständlichen Meldung.
 */
export function parseProject(text: string): Project {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ProjectFileError("Die Datei ist keine gültige Projektdatei (kein lesbares JSON). Ist es vielleicht eine PDF- oder SVG-Datei?");
  }
  // bkbCAD-X-Projektdatei (.bkbcadx): Hülle mit Formatversion und Änderungsverlauf
  if (isObj(raw) && raw.format === BKBCADX_FORMAT) {
    if (!isNum(raw.formatVersion) || raw.formatVersion > BKBCADX_VERSION) throw new ProjectFileError(`Die .bkbcadx-Datei stammt aus einer neueren Version (Format ${String(raw.formatVersion)}). Bitte die Anwendung aktualisieren.`);
    raw = raw.project;
  }
  if (!isObj(raw) || raw.format !== PROJECT_FORMAT) {
    throw new ProjectFileError("Diese Datei ist keine Projektdatei der Zeichnungsseite.");
  }
  if (!isNum(raw.version) || raw.version > PROJECT_VERSION) {
    throw new ProjectFileError(`Die Projektdatei stammt aus einer neueren Version (Format ${String(raw.version)}). Bitte die Anwendung aktualisieren.`);
  }
  const p = emptyProject();
  const meta = isObj(raw.meta) ? raw.meta : {};
  p.meta = {
    title: typeof meta.title === "string" ? meta.title : "",
    material: typeof meta.material === "string" ? meta.material : "",
    author: typeof meta.author === "string" ? meta.author : "",
    generalTolerance: typeof meta.generalTolerance === "string" ? meta.generalTolerance : "",
    thickness: isNum(meta.thickness) && meta.thickness > 0 ? meta.thickness : null,
  };
  if (!Array.isArray(raw.sketch) || !Array.isArray(raw.shapes)) throw new ProjectFileError("Die Projektdatei ist unvollständig (Skizze oder Geometrie fehlt).");
  const ids = new Set<string>();
  const id = (v: unknown, where: string) => {
    if (typeof v !== "string" || v === "" || ids.has(v)) throw new ProjectFileError(`Fehlende oder doppelte Kennung in ${where}.`);
    ids.add(v);
    return v;
  };
  p.sketch = raw.sketch.map((s, i): SketchStroke => {
    const where = `Skizzenstrich ${i + 1}`;
    if (!isObj(s) || !Array.isArray(s.points)) throw new ProjectFileError(`${where} ist beschädigt.`);
    return { id: id(s.id, where), kind: "stroke", points: s.points.map((q) => point(q, where)), recognized: s.recognized === true };
  });
  p.shapes = raw.shapes.map((s, i): Shape => {
    const where = `Element ${i + 1}`;
    if (!isObj(s)) throw new ProjectFileError(`${where} ist beschädigt.`);
    const origin = s.origin === "suggestion" ? "suggestion" : "user";
    const extra = {
      note: typeof s.note === "string" ? s.note : undefined,
      sourceIds: Array.isArray(s.sourceIds) ? s.sourceIds.filter((x): x is string => typeof x === "string") : undefined,
    };
    if (s.kind === "contour") {
      if (!Array.isArray(s.points) || s.points.length < 2) throw new ProjectFileError(`${where}: Kontur hat zu wenige Punkte.`);
      const points = s.points.map((q) => point(q, where));
      const closed = s.closed === true;
      const n = closed ? points.length : points.length - 1;
      const es = Array.isArray(s.edgeStatus) ? s.edgeStatus : [];
      const rawCorners = Array.isArray(s.corners) ? s.corners : [];
      const corners = closed
        ? points.map((_, k): Corner | null => {
            const c = rawCorners[k];
            if (!isObj(c) || (c.type !== "chamfer" && c.type !== "radius")) return null;
            return { type: c.type, size: isNum(c.size) && c.size > 0 ? c.size : null };
          })
        : [];
      const contour: Contour = { id: id(s.id, where), kind: "contour", origin, points, closed, edgeStatus: Array.from({ length: n }, (_, k) => status(es[k])), ...extra };
      if (corners.some((c) => c !== null)) contour.corners = corners;
      if (closed && isNum(s.thickness) && s.thickness > 0) contour.thickness = s.thickness;
      if (Array.isArray(s.bulges)) {
        const raws = s.bulges;
        const bulges = Array.from({ length: n }, (_, k) => (isNum(raws[k]) && Math.abs(raws[k]) < 1e4 ? raws[k] : 0));
        if (bulges.some((b) => b !== 0)) contour.bulges = bulges;
      }
      const el = s.ellipse;
      if (closed && contour.bulges && isObj(el) && isNum(el.w) && isNum(el.h) && el.w > 0 && el.h > 0) contour.ellipse = { center: point(el.center, where), w: el.w, h: el.h, rot: isNum(el.rot) ? el.rot : 0 };
      if (s.construction === true) contour.construction = true;
      if (s.positionStatus === "confirmed") contour.positionStatus = "confirmed";
      return contour;
    }
    if (s.kind === "hole") {
      if (!isNum(s.diameter) || s.diameter <= 0) throw new ProjectFileError(`${where}: Bohrung hat keinen gültigen Durchmesser.`);
      const pos = (v: unknown) => (isNum(v) && v > 0 ? v : null);
      const cb = isObj(s.counterbore) ? { diameter: pos(s.counterbore.diameter), depth: pos(s.counterbore.depth) } : null;
      const th = isObj(s.thread) ? { designation: typeof s.thread.designation === "string" ? s.thread.designation : "", depth: pos(s.thread.depth) } : null;
      return {
        id: id(s.id, where), kind: "hole", origin, center: point(s.center, where), diameter: s.diameter,
        diameterStatus: status(s.diameterStatus), positionStatus: status(s.positionStatus),
        depthType: s.depthType === "blind" ? "blind" : "through", depth: pos(s.depth), counterbore: cb, thread: th, ...extra,
      };
    }
    if (s.kind === "notch") {
      const pos = (v: unknown) => isNum(v) && v > 0;
      if (!pos(s.width) || !pos(s.length)) throw new ProjectFileError(`${where}: offene Nut hat keine gültigen Maße.`);
      const side = s.side === "top" || s.side === "left" || s.side === "right" ? s.side : "bottom";
      return {
        id: id(s.id, where), kind: "notch", origin: "user", side, offset: isNum(s.offset) ? s.offset : 0, width: s.width as number, length: s.length as number,
        widthStatus: status(s.widthStatus), lengthStatus: status(s.lengthStatus), positionStatus: status(s.positionStatus),
        depthType: s.depthType === "blind" ? "blind" : "through", depth: isNum(s.depth) && s.depth > 0 ? s.depth : null,
      };
    }
    if (s.kind === "step") {
      if (!isNum(s.width) || s.width <= 0) throw new ProjectFileError(`${where}: Absatz hat keine gültige Breite.`);
      const side = s.side === "top" || s.side === "left" || s.side === "right" ? s.side : "bottom";
      return { id: id(s.id, where), kind: "step", origin: "user", side, width: s.width, widthStatus: status(s.widthStatus), depth: isNum(s.depth) && s.depth > 0 ? s.depth : null };
    }
    if (s.kind === "slot") {
      if (!isNum(s.width) || s.width <= 0) throw new ProjectFileError(`${where}: Nut hat keine gültige Breite.`);
      return {
        id: id(s.id, where), kind: "slot", origin: "user", start: point(s.start, where), end: point(s.end, where), width: s.width,
        widthStatus: status(s.widthStatus), lengthStatus: status(s.lengthStatus), positionStatus: status(s.positionStatus),
        depthType: s.depthType === "blind" ? "blind" : "through", depth: isNum(s.depth) && s.depth > 0 ? s.depth : null,
      };
    }
    throw new ProjectFileError(`${where} hat einen unbekannten Typ.`);
  });
  // Fixierung und Gruppen übernehmen (fehlt = nicht fixiert, keine Gruppe)
  const flagsOf = (s: unknown): { locked?: true; group?: string } => {
    if (!isObj(s)) return {};
    const f: { locked?: true; group?: string } = {};
    if (s.locked === true) f.locked = true;
    if (typeof s.group === "string" && s.group.length > 0 && s.group.length < 80) f.group = s.group;
    return f;
  };
  p.sketch.forEach((it, i) => Object.assign(it, flagsOf((raw.sketch as unknown[])[i])));
  p.shapes.forEach((it, i) => Object.assign(it, flagsOf((raw.shapes as unknown[])[i])));
  const m3 = parseModel3D(raw.model3d);
  if (m3) p.model3d = m3;
  p.part = raw.part === "shaft" ? "shaft" : raw.part === "disc" ? "disc" : "plate";
  p.disc = parseDisc(raw.disc);
  p.lines = (Array.isArray(raw.lines) ? raw.lines : []).filter(isObj).slice(0, 200).flatMap((l, i) => {
    const type = l.type === "symmetry" || l.type === "section" ? l.type : l.type === "center" ? "center" : null;
    if (!type) return [];
    const where = `Hilfslinie ${i + 1}`;
    const a = point(l.a, where), b = point(l.b, where);
    if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-9) return [];
    return [{ id: id(l.id, where), kind: "refline" as const, origin: "user" as const, type: type as "center" | "symmetry" | "section", a, b, flip: l.flip === true, ...flagsOf(l) }];
  });
  const sh = isObj(raw.shaft) && Array.isArray(raw.shaft.segments) ? raw.shaft.segments : [];
  const posOrNull = (v: unknown) => (isNum(v) && v > 0 ? v : null);
  p.shaft = {
    segments: sh.map((s, i) => {
      const where = `Wellenabsatz ${i + 1}`;
      if (!isObj(s)) throw new ProjectFileError(`${where} ist beschädigt.`);
      const t = s.thread;
      const thread = isObj(t) ? { designation: typeof t.designation === "string" ? t.designation.slice(0, 40) : "", length: posOrNull(t.length), side: t.side === "right" ? "right" as const : "left" as const, minor: posOrNull(t.minor) } : null;
      const edge = (v: unknown) => (v === "radius" ? "radius" as const : "chamfer" as const);
      return { id: id(s.id, where), diameter: posOrNull(s.diameter), length: posOrNull(s.length), chamferLeft: posOrNull(s.chamferLeft), chamferRight: posOrNull(s.chamferRight), thread, edgeLeft: edge(s.edgeLeft), edgeRight: edge(s.edgeRight) };
    }),
    bores: (isObj(raw.shaft) && Array.isArray(raw.shaft.bores) ? raw.shaft.bores : []).filter(isObj).slice(0, 2).map((b) => {
      const sk = b.sink;
      const sink = isObj(sk) ? (sk.type === "cone" ? { type: "cone" as const, diameter: posOrNull(sk.diameter), angle: isNum(sk.angle) && sk.angle > 0 && sk.angle < 90 ? sk.angle : null } : { type: "flat" as const, diameter: posOrNull(sk.diameter), depth: posOrNull(sk.depth) }) : null;
      const th = b.thread;
      return {
        side: b.side === "right" ? "right" as const : "left" as const, diameter: posOrNull(b.diameter), through: b.through === true, depth: posOrNull(b.depth), sink,
        thread: isObj(th) ? { designation: typeof th.designation === "string" ? th.designation.slice(0, 40) : "", depth: posOrNull(th.depth) } : null,
      };
    }).filter((b, k, arr) => arr.findIndex((x) => x.side === b.side) === k),
  };
  // Passfedernuten und Einstiche: nur auf vorhandenen Absätzen
  const segIds = new Set(p.shaft.segments.map((s) => s.id));
  const zeroOrPos = (v: unknown) => (isNum(v) && v >= 0 ? v : null);
  const onSegs = (list: unknown) => (Array.isArray(list) ? list : []).filter(isObj).slice(0, 50).filter((k) => typeof k.seg === "string" && segIds.has(k.seg));
  const rawShaft = isObj(raw.shaft) ? raw.shaft : {};
  const keyways = onSegs(rawShaft.keyways).map((k, i) => ({ id: id(k.id, `Passfedernut ${i + 1}`), seg: k.seg as string, from: zeroOrPos(k.from), length: posOrNull(k.length), width: posOrNull(k.width), depth: posOrNull(k.depth) }));
  const grooves = onSegs(rawShaft.grooves).map((k, i) => ({ id: id(k.id, `Einstich ${i + 1}`), seg: k.seg as string, from: zeroOrPos(k.from), width: posOrNull(k.width), diameter: posOrNull(k.diameter) }));
  if (keyways.length) p.shaft.keyways = keyways;
  if (grooves.length) p.shaft.grooves = grooves;
  const sheet = isObj(raw.sheet) ? raw.sheet : {};
  p.sheet = {
    format: sheet.format === "A3" ? "A3" : "A4",
    scale: isNum(sheet.scale) && sheet.scale > 0 ? sheet.scale : null,
    ...(sheet.views === "3d" ? { views: "3d" as const } : {}),
  };
  const notes = parseSheetNotes(sheet.notes);
  if (notes.length) p.sheet.notes = notes;
  const rv = raw.review;
  p.review = isObj(rv) && typeof rv.by === "string" && typeof rv.date === "string" && typeof rv.fingerprint === "string" ? { by: rv.by, date: rv.date, fingerprint: rv.fingerprint } : null;
  // ältere Dateien: 3D-Modell war fest mit 2D verknüpft → jetzige 2D-Konstruktion als Grundform übernehmen
  if (p.model3d && !p.model3d.source) p.model3d.source = takeSource(p);
  return p;
}

export function projectFilename(p: Project): string {
  const base = (p.meta.title || "projekt").replace(/ß/g, "ss").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^\w-]+/g, "_").replace(/^_+|_+$/g, "") || "projekt";
  return base + FILE_EXTENSION;
}

/* ---------------- automatische Sicherung im Browser ---------------- */

export function autosave(p: Project, storage: Storage = localStorage): { ok: true } | { ok: false; error: string } {
  try {
    storage.setItem(AUTOSAVE_KEY, JSON.stringify({ savedAt: new Date().toISOString(), project: p }));
    return { ok: true };
  } catch (e) {
    const quota = e instanceof DOMException && (e.name === "QuotaExceededError" || e.code === 22);
    return {
      ok: false,
      error: quota
        ? "Automatische Sicherung im Browser nicht möglich: Der Speicher ist voll. Bitte das Projekt als Datei speichern."
        : "Automatische Sicherung im Browser nicht möglich (z. B. privates Fenster). Bitte das Projekt als Datei speichern.",
    };
  }
}

export function loadAutosave(storage: Storage = localStorage): { project: Project; savedAt: string } | null {
  let text: string | null = null;
  try {
    text = storage.getItem(AUTOSAVE_KEY);
  } catch {
    return null;
  }
  if (!text) return null;
  try {
    const raw = JSON.parse(text) as { savedAt?: string; project?: unknown };
    return { project: parseProject(JSON.stringify(raw.project)), savedAt: raw.savedAt ?? "" };
  } catch {
    return null;
  }
}

export function clearAutosave(storage: Storage = localStorage): void {
  try {
    storage.removeItem(AUTOSAVE_KEY);
  } catch {
    /* nichts zu tun */
  }
}

/** Scheibe einlesen; Unbekanntes oder Ungültiges wird verworfen (nie ergänzt). */
function parseDisc(raw: unknown): Disc {
  const d = emptyDisc();
  if (!isObj(raw)) return d;
  const pos = (v: unknown) => (isNum(v) && v > 0 ? v : null);
  const nonNeg = (v: unknown) => (isNum(v) && v >= 0 ? v : null);
  const txt = (v: unknown, n = 40) => (typeof v === "string" ? v.slice(0, n) : "");
  const edge = (v: unknown): DiscEdge => (isObj(v) ? { type: v.type === "radius" ? "radius" : "chamfer", size: pos(v.size) } : { type: "chamfer", size: null });
  const sink = (v: unknown): DiscSink | null => !isObj(v) ? null : v.type === "cone"
    ? { type: "cone", diameter: pos(v.diameter), angle: isNum(v.angle) && v.angle > 0 && v.angle < 180 ? v.angle : null }
    : { type: "flat", diameter: pos(v.diameter), depth: pos(v.depth) };
  const sid = (v: unknown, prefix: string) => (typeof v === "string" && v.length > 0 && v.length < 80 ? v : newId(prefix));
  d.outerDiameter = pos(raw.outerDiameter);
  d.outerTol = txt(raw.outerTol, 20);
  d.edgeTop = edge(raw.edgeTop);
  d.edgeBottom = edge(raw.edgeBottom);
  const b = raw.bore;
  if (isObj(b)) {
    const kw = b.keyway;
    d.bore = {
      diameter: pos(b.diameter), tol: txt(b.tol, 20),
      thread: isObj(b.thread) ? { designation: txt(b.thread.designation) } : null,
      edgeTop: edge(b.edgeTop), edgeBottom: edge(b.edgeBottom),
      keyway: isObj(kw) ? { width: pos(kw.width), hubDim: pos(kw.hubDim) } : null,
    };
  }
  d.holeCircles = (Array.isArray(raw.holeCircles) ? raw.holeCircles : []).filter(isObj).slice(0, 10).map((h) => ({
    id: sid(h.id, "lk"), pcd: pos(h.pcd), count: isNum(h.count) && h.count >= 1 && h.count <= 360 ? Math.round(h.count) : null, diameter: pos(h.diameter),
    startAngle: isNum(h.startAngle) ? h.startAngle : null, depthType: h.depthType === "blind" ? "blind" as const : "through" as const, depth: pos(h.depth),
    sink: sink(h.sink), thread: isObj(h.thread) ? { designation: txt(h.thread.designation), depth: pos(h.thread.depth) } : null,
  }));
  d.steps = (Array.isArray(raw.steps) ? raw.steps : []).filter(isObj).slice(0, 10).map((st) => ({
    id: sid(st.id, "ds"), side: st.side === "bottom" ? "bottom" as const : "top" as const, inner: nonNeg(st.inner), outer: pos(st.outer), depth: pos(st.depth),
  }));
  const f = raw.flats;
  d.flats = isObj(f) ? { count: f.count === 2 ? 2 : 1, size: pos(f.size) } : null;
  return d;
}

/** Von Hand ergänzte Blatt-Angaben einlesen; Ungültiges wird verworfen. */
function parseSheetNotes(raw: unknown): SheetNote[] {
  if (!Array.isArray(raw)) return [];
  const pt = (v: unknown): Point | null => (isObj(v) && isNum(v.x) && isNum(v.y) ? { x: v.x, y: v.y } : null);
  const txt = (v: unknown) => (typeof v === "string" ? v.slice(0, 120) : "");
  const out: SheetNote[] = [];
  for (const n of raw.slice(0, 500)) {
    if (!isObj(n) || typeof n.id !== "string") continue;
    const src = n.src === "3d" ? "3d" as const : "2d" as const;
    const id = n.id.slice(0, 60);
    if (n.kind === "dim") { const a = pt(n.a), b = pt(n.b), at = pt(n.at); if (a && b && at) out.push({ id, src, kind: "dim", a, b, at, orient: n.orient === "v" ? "v" : "h", text: txt(n.text) }); }
    else if (n.kind === "diam") { const c = pt(n.c), at = pt(n.at); if (c && at && isNum(n.r) && n.r > 0) out.push({ id, src, kind: "diam", c, r: n.r, at, text: txt(n.text) }); }
    else if (n.kind === "center") { const a = pt(n.a), b = pt(n.b); if (a && b) out.push({ id, src, kind: "center", a, b }); }
    else if (n.kind === "text") { const at = pt(n.at); const font = n.font === "times" || n.font === "courier" ? n.font : "helvetica"; if (at && txt(n.text).trim()) out.push({ id, src, kind: "text", at, text: txt(n.text), font, size: isNum(n.size) && n.size >= 1 && n.size <= 40 ? n.size : 3.5, bold: n.bold === true, italic: n.italic === true, underline: n.underline === true, strike: n.strike === true }); }
    else if (n.kind === "note") { const tip = pt(n.tip), at = pt(n.at); if (tip && at && txt(n.text).trim()) out.push({ id, src, kind: "note", tip, at, text: txt(n.text) }); }
  }
  return out;
}
