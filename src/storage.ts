/**
 * Projektdatei (.zeichnung.json) speichern/öffnen und automatische Sicherung im Browser.
 * Alles bleibt auf dem Gerät – es wird nichts an einen Server gesendet.
 */
import { PROJECT_FORMAT, PROJECT_VERSION, emptyProject, type Contour, type Corner, type Project, type Shape, type SketchStroke } from "./model";
import type { Point } from "./viewport";

export const AUTOSAVE_KEY = "zeichnungsseite:autosave";
export const FILE_EXTENSION = ".zeichnung.json";

export class ProjectFileError extends Error {}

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
      return contour;
    }
    if (s.kind === "hole") {
      if (!isNum(s.diameter) || s.diameter <= 0) throw new ProjectFileError(`${where}: Bohrung hat keinen gültigen Durchmesser.`);
      const pos = (v: unknown) => (isNum(v) && v > 0 ? v : null);
      const cb = isObj(s.counterbore) ? { diameter: pos(s.counterbore.diameter), depth: pos(s.counterbore.depth) } : null;
      const cs = isObj(s.countersink) ? { diameter: pos(s.countersink.diameter), angle: isNum(s.countersink.angle) && s.countersink.angle > 0 && s.countersink.angle < 180 ? s.countersink.angle : null } : null;
      const th = isObj(s.thread) ? { designation: typeof s.thread.designation === "string" ? s.thread.designation : "", depth: pos(s.thread.depth) } : null;
      return {
        id: id(s.id, where), kind: "hole", origin, center: point(s.center, where), diameter: s.diameter,
        diameterStatus: status(s.diameterStatus), positionStatus: status(s.positionStatus),
        depthType: s.depthType === "blind" ? "blind" : "through", depth: pos(s.depth), counterbore: cb, countersink: cs, thread: th, ...extra,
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
  p.part = raw.part === "shaft" ? "shaft" : "plate";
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
  const sheet = isObj(raw.sheet) ? raw.sheet : {};
  p.sheet = {
    format: sheet.format === "A3" ? "A3" : "A4",
    scale: isNum(sheet.scale) && sheet.scale > 0 ? sheet.scale : null,
  };
  const shapeIds = new Set(p.shapes.map((s) => s.id));
  p.groups = Array.isArray(raw.groups)
    ? raw.groups
        .filter(isObj)
        .map((g, i) => ({ id: typeof g.id === "string" ? g.id : `g${i}`, members: Array.isArray(g.members) ? g.members.filter((m: unknown): m is string => typeof m === "string" && shapeIds.has(m)) : [] }))
        .filter((g) => g.members.length > 1)
    : [];
  const rv = raw.review;
  p.review = isObj(rv) && typeof rv.by === "string" && typeof rv.date === "string" && typeof rv.fingerprint === "string" ? { by: rv.by, date: rv.date, fingerprint: rv.fingerprint } : null;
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
