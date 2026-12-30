/**
 * Ebenen der Leitungsplanung: Einbauhöhen auf demselben Grundriss.
 *
 * - Ohne angelegte Ebenen hat jedes Blatt genau eine Ebene auf Bodenhöhe (0 m). Alte Pläne
 *   bleiben dadurch unverändert gültig.
 * - Bauteile ohne `level` gehören zur untersten Ebene.
 * - Eine Leitung kann eine Leitung einer anderen Ebene fortsetzen (`join`). Dazwischen liegt ein
 *   senkrechtes Stück, dessen Länge sich aus den beiden Ebenenhöhen ergibt.
 * Höhen werden nie geschätzt: Jede Ebene bekommt ihre Höhe vom Nutzer.
 */
import type { Point } from "../viewport";
import { fittingPorts, fittingSizeMm, polylineLength, type FittingPort } from "./elements";
import { newId, type Background, type Duct, type Fitting, type Pipe, type PlanElement, type PlanLevel, type PlanPage } from "./model";

/** Farben der Ebenen (der Reihe nach). Nur Darstellung. */
export const LEVEL_COLORS = ["#8d6e63", "#1e88e5", "#43a047", "#8e24aa", "#f4511e", "#00897b", "#c0ca33", "#d81b60", "#5e35b1", "#fb8c00"];

export const GROUND_ID = "ebene-0";

/** Ebenen des Blatts, nach Höhe sortiert. Ohne angelegte Ebenen: nur die Bodenebene. */
export function levelsOf(page: PlanPage): PlanLevel[] {
  if (page.levels?.length) return [...page.levels].sort((a, b) => a.height - b.height);
  return [{ id: GROUND_ID, name: "Ebene 1", height: 0, color: LEVEL_COLORS[0], background: null, mmPerPx: null }];
}

/** Ebenen anlegen, falls noch nicht geschehen (verändert das Blatt). */
export function ensureLevels(page: PlanPage): PlanLevel[] {
  if (!page.levels?.length) page.levels = levelsOf(page);
  return page.levels;
}

/** Unterste Ebene (nutzt den Grundriss des Blatts). */
export function groundLevel(page: PlanPage): PlanLevel {
  return levelsOf(page)[0];
}

export function activeLevel(page: PlanPage): PlanLevel {
  const ls = levelsOf(page);
  return ls.find((l) => l.id === page.activeLevel) ?? (page.camera ? fullest(page, ls) : ls[0]);
}
/** Kamera-Aufmaß beim Empfänger: der Boden ist meist leer, deshalb zuerst die Ebene mit den meisten Teilen */
function fullest(page: PlanPage, ls: PlanLevel[]): PlanLevel {
  const n = (l: PlanLevel) => page.elements.filter((e) => e.level === l.id).length;
  return ls.reduce((a, b) => (n(b) > n(a) ? b : a));
}

export function levelById(page: PlanPage, id: string | undefined): PlanLevel {
  const ls = levelsOf(page);
  return ls.find((l) => l.id === id) ?? ls[0];
}

/** Ebene eines Bauteils (ohne Angabe: unterste Ebene). */
export function levelOfElement(page: PlanPage, e: PlanElement): PlanLevel {
  return levelById(page, e.level);
}

export function onLevel(page: PlanPage, e: PlanElement, levelId: string): boolean {
  return levelOfElement(page, e).id === levelId;
}

export function hasLevels(page: PlanPage): boolean {
  return (page.levels?.length ?? 0) > 1;
}

/** Nächste freie Farbe. */
export function nextLevelColor(page: PlanPage): string {
  const used = new Set(levelsOf(page).map((l) => l.color));
  return LEVEL_COLORS.find((c) => !used.has(c)) ?? LEVEL_COLORS[levelsOf(page).length % LEVEL_COLORS.length];
}

/** Nächster freier Name „Ebene n“. */
export function nextLevelName(page: PlanPage): string {
  const used = new Set(levelsOf(page).map((l) => l.name));
  let n = levelsOf(page).length + 1;
  while (used.has(`Ebene ${n}`)) n++;
  return `Ebene ${n}`;
}

/** Neue Ebene anlegen und aktivieren (verändert das Blatt). Fehler als Text, sonst null. */
export function addLevel(page: PlanPage, heightMm: number, name?: string): { level: PlanLevel } | { error: string } {
  if (!Number.isFinite(heightMm)) return { error: "Bitte eine Höhe eingeben." };
  const ls = ensureLevels(page);
  if (ls.some((l) => Math.abs(l.height - heightMm) < 0.5)) return { error: "Auf dieser Höhe gibt es schon eine Ebene." };
  const level: PlanLevel = { id: newId("ebene"), name: (name ?? "").trim() || nextLevelName(page), height: heightMm, color: nextLevelColor(page), background: null, mmPerPx: null };
  ls.push(level);
  page.activeLevel = level.id;
  return { level };
}

/** Ebene löschen (nicht die unterste) – samt ihrer Bauteile. Fortsetzungen darauf werden gelöst. */
export function removeLevel(page: PlanPage, id: string): boolean {
  const ls = ensureLevels(page);
  if (groundLevel(page).id === id) return false;
  const gone = new Set(page.elements.filter((e) => onLevel(page, e, id)).map((e) => e.id));
  page.elements = page.elements.filter((e) => !gone.has(e.id));
  for (const e of page.elements) if ((e.type === "pipe" || e.type === "duct") && e.join && gone.has(e.join.id)) e.join = null;
  page.levels = ls.filter((l) => l.id !== id);
  if (page.activeLevel === id) page.activeLevel = groundLevel(page).id;
  return true;
}

export type Line = Pipe | Duct;
const isLine = (e: PlanElement): e is Line => e.type === "pipe" || e.type === "duct";

/** Gleiche Art von Leitung (Rohr mit Rohr, Luftkanal mit Luftkanal, Kabelkanal mit Kabelkanal)? */
export function sameLineKind(a: Line, b: Line): boolean {
  if (a.type !== b.type) return false;
  if (a.type === "duct" && b.type === "duct") return (a.medium === "kabel") === (b.medium === "kabel");
  return true;
}

export interface LooseEnd {
  /** Leitung auf der anderen Ebene */
  id: string;
  /** true = ihr Anfang, false = ihr Ende */
  atStart: boolean;
  point: Point;
  level: PlanLevel;
  line: Line;
  /** Blatt, wenn die Leitung in einem anderen Geschoss liegt */
  floor?: string;
}

/** Ist dieses Leitungsende schon belegt (Gerät, Fortsetzung oder selbst eine Fortsetzung)? */
export function endTaken(page: PlanPage, e: Line, atStart: boolean): boolean {
  if (atStart ? e.deviceId : e.endDeviceId) return true;
  if (atStart ? e.floors?.start : e.floors?.end) return true; // geht in einem anderen Geschoss weiter
  if (atStart && e.join) return true; // Anfang einer Fortsetzung hängt schon an der Leitung darunter/darüber
  return page.elements.some((x) => isLine(x) && x.join?.id === e.id && x.join.atStart === atStart);
}

/**
 * Freie Leitungsenden der anderen Ebenen – dort kann man auf der aktuellen Ebene weiterzeichnen.
 * Bündel (Begleitleitungen) zeigen nur ein Ende, nämlich das der Leitung in der Mitte bzw. der ersten.
 */
export function looseEnds(page: PlanPage, levelId: string, dedupe = true): LooseEnd[] {
  const out: LooseEnd[] = [];
  const seenBundle = new Set<string>();
  // im Bündel zuerst die Rohrleitung in der Mitte (nicht den Kabelkanal)
  const rank = (e: Line) => Math.abs(e.lane ?? 0) * 2 + (e.type === "duct" ? 1 : 0);
  // Heizrohre im Boden enden am Verteiler, nicht auf einer anderen Ebene
  const lines = page.elements.filter(isLine).filter((e) => !(e.type === "pipe" && e.kind === "fussboden")).sort((a, b) => rank(a) - rank(b));
  for (const e of lines) {
    const lv = levelOfElement(page, e);
    if (lv.id === levelId) continue;
    for (const atStart of [false, true]) {
      if (endTaken(page, e, atStart)) continue;
      if (e.bundle && dedupe) {
        const key = `${e.bundle}|${atStart}`;
        if (seenBundle.has(key)) continue;
        seenBundle.add(key);
      }
      out.push({ id: e.id, atStart, point: atStart ? e.points[0] : e.points[e.points.length - 1], level: lv, line: e });
    }
  }
  return out;
}

export interface Riser {
  /** Leitung, die fortsetzt (ihr Anfang liegt auf ihrer Ebene) */
  line: Line;
  /** fortgesetzte Leitung auf der anderen Ebene */
  from: Line;
  point: Point;
  fromLevel: PlanLevel;
  toLevel: PlanLevel;
  /** Länge des senkrechten Stücks in mm */
  length: number;
}

/** Senkrechtes Stück einer Fortsetzung (oder null, wenn die Leitung nichts fortsetzt). */
export function riserOf(page: PlanPage, e: PlanElement): Riser | null {
  if (!isLine(e) || !e.join) return null;
  const from = page.elements.find((x) => x.id === e.join!.id);
  if (!from || !isLine(from)) return null;
  const fromLevel = levelOfElement(page, from), toLevel = levelOfElement(page, e);
  // schräges oder senkrechtes Stück: endet auf seiner eigenen Höhe
  // auf derselben Ebene zählt neben einem senkrechten Stück auch die eingetragene Höhe der waagrechten Leitung
  const near = fromLevel.id === toLevel.id && !!(from.slope || e.slope);
  const z0 = from.slope || near ? (e.join.atStart ? from.heights.start : from.heights.end) ?? fromLevel.height : fromLevel.height;
  const z1 = e.slope || near ? e.heights.start ?? toLevel.height : toLevel.height;
  return { line: e, from, point: e.points[0], fromLevel, toLevel, length: Math.abs(e.join.dz ?? z1 - z0) };
}

export function risersOf(page: PlanPage): Riser[] {
  return page.elements.map((e) => riserOf(page, e)).filter((r): r is Riser => r !== null);
}

/** Länge der Leitung selbst: Draufsicht, bei schrägen und senkrechten Stücken die wirkliche Länge im Raum (Welt-mm). */
export function ownLength(e: Line): number {
  const l = polylineLength(e.points);
  return e.slope && e.heights.start !== null && e.heights.end !== null ? Math.hypot(l, e.heights.end - e.heights.start) : l;
}

/** Länge einer Leitung inklusive senkrechtem Stück zur fortgesetzten Leitung (Welt-mm). */
export function lineLengthWithRiser(page: PlanPage, e: Line): number {
  return ownLength(e) + (riserOf(page, e)?.length ?? 0) + Math.max(0, e.floors?.start?.dz ?? 0) + Math.max(0, e.floors?.end?.dz ?? 0);
}

/** Ganzer Strang über alle Ebenen (Leitungen, die sich gegenseitig fortsetzen). */
export function strandOf(page: PlanPage, e: Line): Line[] {
  const lines = page.elements.filter(isLine);
  const out = new Set<Line>([e]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const x of lines) {
      if (out.has(x)) continue;
      const linked = [...out].some((y) => x.join?.id === y.id || y.join?.id === x.id);
      if (linked) { out.add(x); grew = true; }
    }
  }
  return [...out];
}

/** Gesamtlänge eines Strangs über alle Ebenen inkl. senkrechter Stücke (mm). */
export function strandLength(page: PlanPage, e: Line): number {
  return strandOf(page, e).reduce((s, x) => s + lineLengthWithRiser(page, x), 0);
}

/** Grundriss, der auf einer Ebene gezeigt wird: eigener Grundriss oder der des Blatts. */
export function levelBackground(page: PlanPage, level: PlanLevel): { bg: Background; mmPerPx: number; own: boolean } | null {
  if (level.background && level.id !== groundLevel(page).id) return { bg: level.background, mmPerPx: level.mmPerPx ?? page.calibration?.mmPerPx ?? 1, own: true };
  if (page.background) return { bg: page.background, mmPerPx: page.calibration?.mmPerPx ?? 1, own: false };
  return null;
}

/** Ein Blatt, das nur die Bauteile einer Ebene zeigt (für Export und Prüfung). */
export function levelView(page: PlanPage, levelId: string): PlanPage {
  const level = levelById(page, levelId);
  const lb = levelBackground(page, level);
  const ratio = lb && page.calibration ? lb.mmPerPx / page.calibration.mmPerPx : 1;
  const background = lb ? { ...lb.bg } : null;
  const view: PlanPage = { ...page, elements: page.elements.filter((e) => onLevel(page, e, level.id)), background, activeLevel: level.id };
  // Ein eigener Grundriss hat einen eigenen Maßstab: für die Ansicht in Bildpunkte des Blatts umrechnen
  if (background && lb?.own && ratio !== 1) {
    background.widthPx *= ratio;
    background.heightPx *= ratio;
  }
  return view;
}

/** Höhe als Text, z. B. „+2,50 m“. */
export function formatHeight(mm: number): string {
  const v = mm / 1000;
  const t = v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
  return `${v > 0 ? "+" : v < 0 ? "−" : "±"}${t.replace("-", "")} m`;
}

/** Bezeichnung „Ebene 2 (+2,50 m)“. */
export function levelLabel(l: PlanLevel): string {
  return `${l.name} (${formatHeight(l.height)})`;
}

export interface FreePort { fitting: Fitting; port: FittingPort }

/** Abgänge von Formteilen auf dieser Ebene, an denen noch keine Leitung beginnt oder endet. */
export function freePorts(page: PlanPage, levelId: string): FreePort[] {
  const lines = page.elements.filter((e): e is Line => isLine(e) && onLevel(page, e, levelId));
  const out: FreePort[] = [];
  for (const f of page.elements) {
    if (f.type !== "fitting" || !onLevel(page, f, levelId)) continue;
    // Rohrformteile sind klein: Leitungen dürfen auch in ihrer Mitte enden, sonst nur am Abgang
    const tol = fittingSizeMm(f) * 0.25;
    const fits = lines.filter((e) => (f.pipeKind ? e.type === "pipe" && e.kind === f.pipeKind : true));
    const ends = fits.flatMap((e) => [e.points[0], e.points[e.points.length - 1]]);
    const taken = (d: Point) => !!f.pipeKind && fits.some((e) => ([[e.points[0], e.points[1]], [e.points[e.points.length - 1], e.points[e.points.length - 2]]] as const).some(([p, q]) => Math.hypot(p.x - f.at.x, p.y - f.at.y) <= 25 && ((q.x - p.x) * d.x + (q.y - p.y) * d.y) > 0.7 * Math.hypot(q.x - p.x, q.y - p.y)));
    for (const port of fittingPorts(f)) if (!taken(port.dir) && !ends.some((q) => Math.hypot(q.x - port.point.x, q.y - port.point.y) <= tol)) out.push({ fitting: f, port });
  }
  return out;
}

/** Lage des anklickbaren Markers eines Abgangs: mindestens 24 Bildschirmpunkte vom Formteil entfernt (Welt-mm). */
export function portMarker(fp: FreePort, scale: number): Point {
  const d = Math.max(fittingSizeMm(fp.fitting) / 2, 24 / Math.max(scale, 1e-9));
  return { x: fp.fitting.at.x + fp.port.dir.x * d, y: fp.fitting.at.y + fp.port.dir.y * d };
}
