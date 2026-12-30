/**
 * Leitungsnetz: macht aus gezeichneten Linien verbundene Leitungen.
 *
 * Verbindungen werden aus der Lage berechnet, nicht gespeichert: Zwei Leitungen derselben Art gehören zusammen,
 * wenn ihre Enden aufeinanderliegen, ein Ende auf der anderen Leitung sitzt oder ein Formteil dazwischen ist.
 * Dadurch gilt das auch für ältere Pläne und beim gemeinsamen Zeichnen gibt es nichts, was auseinanderlaufen kann.
 *
 * Daraus ergeben sich Abzweige, Kreuzungen, Richtungs- und Niveauwechsel, Formteile, Systeme und die Fließrichtung.
 * Höhen und Maße werden nie geschätzt: Was nicht eingetragen ist, bleibt offen (null).
 */
import type { Point } from "../viewport";
import { DEVICE_KIND, MEDIUM, PIPE_KIND, placeholderDevice, bendCorners, fittingPorts, polylineLength } from "./elements";
import { leads, ridersOf } from "./trunk";
import { hasLevels, levelOfElement, lineLengthWithRiser, riserOf, type Line } from "./levels";
import type { Device, DeviceKind, Duct, Fitting, FittingKind, Flow, Medium, Pipe, PipeKind, PlanElement, PlanLevel, PlanPage } from "./model";

export interface EndRef { id: string; atStart: boolean }
export interface OnLine { id: string; seg: number; t: number }

export interface NetNode {
  id: number;
  at: Point;
  levelId: string;
  family: string;
  ends: EndRef[];
  through: OnLine[];
  /** von Hand gesetztes Formteil an dieser Stelle */
  fitting?: string;
  /** Gerät, an dem die Leitung hier angeschlossen ist */
  device?: string;
  /** eigene Leitung, die hier dazukommt und neben `through` weiterläuft, ohne Verbindung (trunk.ts); `target` = Gerät am Ende des Wegs */
  along?: boolean;
  target?: string;
  /** senkrechte Verbindung zu einer anderen Ebene */
  riser?: boolean;
  /** Zahl der Leitungsstücke, die hier zusammenkommen */
  degree: number;
  /** nichts angeschlossen */
  open: boolean;
}

/** „dose“ = Abzweigdose bei Strom- und Kommunikationsleitungen */
export type PartKind = FittingKind | "dose";
export interface AutoPart {
  key: string;
  kind: PartKind;
  at: Point;
  levelId: string;
  /** Leitung, nach der sich Farbe und Lage richten */
  line: Line;
  /** Ecke im Linienzug (nur Richtungswechsel innerhalb einer Leitung) */
  vertex?: number;
  angle: number | null;
  /** Maße der angeschlossenen Leitungen; null = offen */
  dims: (string | null)[];
  count: number;
  riser: boolean;
  /** wird schon an anderer Stelle gezeichnet und gezählt (Bögen der Kanäle) */
  counted: boolean;
}

export interface Crossing {
  key: string;
  at: Point;
  levelId: string;
  a: Line;
  b: Line;
  segA: number;
  segB: number;
  /** Leitung, die oben liegt; null = nicht festgelegt */
  upper: string | null;
  /** woher die Angabe kommt */
  source: "hoehe" | "hand" | null;
  /** lichter Abstand in mm, wenn Höhen und Maße bekannt sind (negativ = stoßen zusammen) */
  gap: number | null;
  /** gleiche Art: ließe sich verbinden */
  joinable: boolean;
}

export interface LevelChange { key: string; at: Point; levelId: string; line: Line; from: number; to: number; kind: "steigleitung" | "gefaelle" | "sprung"; other?: Line }

export interface NetSystem {
  key: string;
  family: string;
  name: string;
  named: boolean;
  label: string;
  color: string;
  lines: Line[];
  /** Planlänge inkl. senkrechter Stücke zwischen den Ebenen (Welt) */
  length: number;
  devices: Device[];
  /** offene Enden */
  open: NetNode[];
  /** eingetragene Fließrichtungen passen nicht zusammen */
  conflict: boolean;
}

export interface FlowInfo { flow: Flow; /** true = berechnet, false = eingetragen */ auto: boolean; /** Klartext, woraus berechnet */ why: string }

export interface Network {
  nodes: NetNode[];
  parts: AutoPart[];
  crossings: Crossing[];
  changes: LevelChange[];
  systems: NetSystem[];
  systemOf: Map<string, NetSystem>;
  flows: Map<string, FlowInfo>;
  /** Leitungen, die neben einer anderen laufen, nach deren Kennung (je Paket eine) */
  riders: Map<string, { line: Line; points: (Point & { f: number })[] }[]>;
  nodeOf: (id: string, atStart: boolean) => NetNode | undefined;
}

const isLine = (e: PlanElement): e is Line => e.type === "pipe" || e.type === "duct";
const d2 = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
/** Fangweite für „liegt aufeinander“: 25 mm, ohne Maßstab 2 Bildpunkte */
export const linkTol = (page: PlanPage): number => (page.calibration ? 25 : 2);

/** Leitungen derselben Art: nur sie werden miteinander verbunden. */
export function familyOf(e: Line): string {
  return e.type === "pipe" ? `rohr|${e.kind}` : e.medium === "kabel" ? "kabelkanal" : `luft|${e.medium}`;
}
export const familyLabel = (e: Line): { label: string; short: string; color: string } => (e.type === "pipe" ? PIPE_KIND[e.kind] : MEDIUM[e.medium]);
const isElectric = (e: Line) => (e.type === "pipe" && e.kind === "elektro") || (e.type === "duct" && e.medium === "kabel");

/** Passt das Formteil zu dieser Leitung? */
export function fittingFits(f: Fitting, e: Line): boolean {
  // ein Abzweigsatz enthält beide Teile, für Gas und Flüssigkeit
  if (f.label === "Abzweigsatz" && f.pipeKind?.startsWith("kaelte")) return e.type === "pipe" && e.kind.startsWith("kaelte");
  return f.pipeKind ? e.type === "pipe" && e.kind === f.pipeKind : e.type === "duct" && e.medium === f.medium;
}

const REFRIG: PipeKind[] = ["kaelte-saug", "kaelte-fluessig"], WATER: PipeKind[] = ["heizung-vl", "heizung-rl", "kaltwasser-vl", "kaltwasser-rl"];
const ACCEPT: Record<DeviceKind, { pipes: PipeKind[]; air: boolean }> = {
  aussengeraet: { pipes: [...REFRIG, ...WATER, "kondensat", "elektro", "sonstige"], air: false },
  wandgeraet: { pipes: [...REFRIG, ...WATER, "kondensat", "elektro", "sonstige"], air: false },
  "aussengeraet-gross": { pipes: [...REFRIG, ...WATER, "kondensat", "elektro", "sonstige"], air: false },
  "einweg-kassette": { pipes: [...REFRIG, ...WATER, "kondensat", "elektro", "sonstige"], air: false },
  deckengeraet: { pipes: [...REFRIG, ...WATER, "kondensat", "elektro", "sonstige"], air: false },
  kanalgeraet: { pipes: [...REFRIG, ...WATER, "kondensat", "elektro", "sonstige"], air: true },
  standgeraet: { pipes: [...REFRIG, ...WATER, "kondensat", "elektro", "sonstige"], air: false },
  verteiler: { pipes: [...REFRIG, "elektro", "sonstige"], air: false },
  kassette: { pipes: [...REFRIG, ...WATER, "kondensat", "elektro", "sonstige"], air: true },
  truhengeraet: { pipes: [...REFRIG, ...WATER, "kondensat", "elektro", "sonstige"], air: false },
  lueftungsgeraet: { pipes: [...REFRIG, ...WATER, "kondensat", "elektro", "sonstige"], air: true },
  kondensatpumpe: { pipes: ["kondensat", "elektro"], air: false },
  waermepumpe: { pipes: [...REFRIG, ...WATER, "kondensat", "elektro", "sonstige"], air: false },
  "wp-innen": { pipes: [...REFRIG, ...WATER, "kondensat", "elektro", "sonstige"], air: false },
  pufferspeicher: { pipes: [...WATER, "elektro", "sonstige"], air: false },
  warmwasserspeicher: { pipes: [...WATER, "elektro", "sonstige"], air: false },
  heizkreisverteiler: { pipes: [...WATER, "fussboden", "elektro", "sonstige"], air: false },
  ausdehnungsgefaess: { pipes: [...WATER, "sonstige"], air: false },
  heizkoerper: { pipes: [...WATER, "sonstige"], air: false },
  sonstiges: { pipes: Object.keys(PIPE_KIND) as PipeKind[], air: true },
};
/** Welche Leitungen passen an welches Gerät? Kabelkanäle dürfen überall enden. */
export function deviceAccepts(kind: DeviceKind, fam: { pipe: PipeKind } | { duct: Medium }): boolean {
  if ("pipe" in fam) return ACCEPT[kind].pipes.includes(fam.pipe);
  return fam.duct === "kabel" || ACCEPT[kind].air;
}
export const lineFam = (e: Line): { pipe: PipeKind } | { duct: Medium } => (e.type === "pipe" ? { pipe: e.kind } : { duct: e.medium });

/** Dimension als Text; null = offen */
export function dimOf(e: Line): string | null {
  const n = (v: number) => v.toLocaleString("de-DE", { maximumFractionDigits: 2, useGrouping: false });
  if (e.type === "pipe") return e.dimension.trim() || (e.diameter !== null ? `Ø ${n(e.diameter)}` : null);
  if (e.shape === "round") return e.diameter !== null ? `Ø ${n(e.diameter)}` : null;
  return e.width !== null && e.height !== null ? `${n(e.width)}×${n(e.height)}` : null;
}
/** Größe quer zur Leitung in der Höhe (mm); null = offen */
const thickOf = (e: Line): number | null => (e.type === "pipe" || e.shape === "round" ? e.diameter : e.height);
/** Vergleichsgröße für „kleiner/größer“; null = offen */
const sizeOf = (e: Line): number | null => (e.type === "pipe" || e.shape === "round" ? e.diameter : e.width !== null && e.height !== null ? e.width * e.height : null);

/** Höhe eines Leitungsendes in mm: eingetragen, sonst die Höhe der Ebene (wenn es Ebenen gibt), sonst offen. */
export function endHeight(page: PlanPage, e: Line, atStart: boolean): number | null {
  const v = atStart ? e.heights.start : e.heights.end;
  if (v !== null) return v;
  const other = atStart ? e.heights.end : e.heights.start;
  if (other !== null) return null; // ein Ende eingetragen, das andere wirklich offen
  return hasLevels(page) ? levelOfElement(page, e).height : null;
}
/** Höhe an einer Stelle der Leitung (gleichmäßig zwischen Anfang und Ende); null = offen */
function heightAt(page: PlanPage, e: Line, seg: number, t: number): number | null {
  const a = endHeight(page, e, true), b = endHeight(page, e, false);
  if (a === null || b === null) return a ?? b;
  if (a === b) return a;
  const total = polylineLength(e.points) || 1;
  const s = polylineLength(e.points.slice(0, seg + 1)) + d2(e.points[seg], e.points[seg + 1]) * t;
  return a + ((b - a) * s) / total;
}

export const endPoint = (e: Line, atStart: boolean): Point => (atStart ? e.points[0] : e.points[e.points.length - 1]);
export const pointOn = (e: Line, o: { seg: number; t: number }): Point => {
  const a = e.points[Math.min(o.seg, e.points.length - 2)], b = e.points[Math.min(o.seg, e.points.length - 2) + 1];
  return { x: a.x + (b.x - a.x) * o.t, y: a.y + (b.y - a.y) * o.t };
};
/** Nächste Stelle auf einem Linienzug */
export function nearestOn(p: Point, pts: Point[]): { seg: number; t: number; dist: number; at: Point } {
  let best = { seg: 0, t: 0, dist: Infinity, at: pts[0] };
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
    const at = { x: a.x + dx * t, y: a.y + dy * t }, dist = d2(p, at);
    if (dist < best.dist - 1e-9) best = { seg: i - 1, t, dist, at };
  }
  return best;
}

/** Liegt der Punkt auf dem Gerät (Grundfläche, ohne Maße die Platzhaltergröße)? */
export function onDevice(d: Device, p: Point): boolean {
  const ph = placeholderDevice(d);
  const w = d.width ?? ph.w, h = d.depth ?? ph.h, a = (d.rotation * Math.PI) / 180;
  const dx = p.x - d.at.x, dy = p.y - d.at.y;
  return Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) <= w / 2 && Math.abs(-dx * Math.sin(a) + dy * Math.cos(a)) <= h / 2;
}
/** Gerät, an dem dieses Leitungsende sitzt */
export function deviceOfEnd(page: PlanPage, e: Line, atStart: boolean): Device | null {
  const id = atStart ? e.deviceId : e.endDeviceId;
  if (id) return page.elements.find((x): x is Device => x.type === "device" && x.id === id) ?? null;
  if (!page.calibration) return null;
  const p = endPoint(e, atStart), lv = levelOfElement(page, e).id;
  return page.elements.find((x): x is Device => x.type === "device" && levelOfElement(page, x).id === lv && deviceAccepts(x.kind, lineFam(e)) && onDevice(x, p)) ?? null;
}

let cacheKey = "", cached: Network | null = null;
/** Leitungsnetz des Blatts. Solange sich nichts ändert, wird das letzte Ergebnis benutzt (jede Mausbewegung zeichnet neu). */
export function networkOf(page: PlanPage): Network {
  const key = page.id + (page.calibration ? 1 : 0) + JSON.stringify(page.levels?.map((l) => [l.id, l.height])) + JSON.stringify(page.elements.filter((e) => isLine(e) || e.type === "device" || e.type === "fitting"));
  if (cached && key === cacheKey) return cached;
  cached = buildNetwork(page);
  cacheKey = key;
  return cached;
}

/** Winkel im Raum zwischen zwei Leitungen, jeweils vom gemeinsamen Ende weg (180° = läuft gerade durch) */
function angle3(page: PlanPage, a: Line, aStart: boolean, b: Line, bStart: boolean): number {
  const dir = (l: Line, atStart: boolean) => {
    const p = endPoint(l, atStart), q = l.points[atStart ? 1 : l.points.length - 2];
    const dz = l.slope ? (endHeight(page, l, !atStart) ?? 0) - (endHeight(page, l, atStart) ?? 0) : 0;
    const v = [q.x - p.x, q.y - p.y, dz], n = Math.hypot(...v) || 1;
    return v.map((x) => x / n);
  };
  const u = dir(a, aStart), w = dir(b, bStart);
  return (Math.acos(Math.max(-1, Math.min(1, u[0] * w[0] + u[1] * w[1] + u[2] * w[2]))) * 180) / Math.PI;
}

export function buildNetwork(page: PlanPage): Network {
  const tol = linkTol(page);
  const lines = page.elements.filter(isLine).filter((l) => l.points.length > 1 && !(l.type === "pipe" && l.kind === "fussboden")); // Heizrohr im Boden ist je Kreis ein Stück ohne Formteile
  const byId = new Map(lines.map((l) => [l.id, l]));
  const devices = page.elements.filter((e): e is Device => e.type === "device");
  const fittings = page.elements.filter((e): e is Fitting => e.type === "fitting");
  const lv = new Map<string, PlanLevel>([...lines, ...fittings].map((e) => [e.id, levelOfElement(page, e)]));
  const levelId = (id: string) => lv.get(id)!.id;
  const nodes: NetNode[] = [], endNode = new Map<string, NetNode>();
  const ek = (id: string, atStart: boolean) => `${id}|${atStart ? "a" : "e"}`;
  const put = (n: NetNode, r: EndRef) => { n.ends.push(r); endNode.set(ek(r.id, r.atStart), n); };
  const make = (at: Point, level: string, family: string, o: Partial<NetNode> = {}): NetNode => {
    const n: NetNode = { id: nodes.length, at, levelId: level, family, ends: [], through: [], degree: 0, open: false, ...o };
    nodes.push(n);
    return n;
  };

  // 1. Anschlüsse an Geräten (jede Leitung für sich: zwei Leitungen am selben Gerät sind zwei Anschlüsse)
  for (const l of lines) for (const atStart of [true, false]) {
    if (atStart && l.join && byId.has(l.join.id)) continue;
    // senkrechtes Stück direkt am Gerät: Am unteren Ende geht die Leitung weiter, dort ist kein zweiter Anschluss
    if (!atStart && l.slope && lines.some((x) => x.join?.id === l.id && !x.join.atStart)) continue;
    const dev = deviceOfEnd(page, l, atStart);
    if (dev) put(make(endPoint(l, atStart), levelId(l.id), familyOf(l), { device: dev.id }), { id: l.id, atStart });
  }
  // 2. senkrechte Fortsetzungen auf einer anderen Ebene
  for (const l of lines) {
    const from = l.join ? byId.get(l.join.id) : undefined;
    if (!from || familyOf(from) !== familyOf(l)) continue;
    let n = endNode.get(ek(from.id, l.join!.atStart));
    if (!n) { n = make(endPoint(from, l.join!.atStart), levelId(from.id), familyOf(l)); put(n, { id: from.id, atStart: l.join!.atStart }); }
    n.riser = true;
    put(n, { id: l.id, atStart: true });
  }
  // Schräge und senkrechte Stücke (Aufmaß): In der Draufsicht können Enden verschiedener Höhe übereinander liegen
  const sameHeight = (n: NetNode, l: Line, z: number | null): boolean => {
    const at = n.ends.map((q) => ({ o: byId.get(q.id)!, atStart: q.atStart }));
    if (!l.slope && !at.some((q) => q.o.slope)) return true;
    return at.every((q) => { const zq = endHeight(page, q.o, q.atStart); return z === null || zq === null || Math.abs(z - zq) <= tol; });
  };
  // eigene Leitungen auf gemeinsamer Strecke: treffen sich, sind aber nicht verbunden
  const riders: Network["riders"] = new Map(), all = ridersOf(page).filter((r) => byId.has(r.line.id));
  for (const { line: l, route } of all) {
    const { atStart, id } = l.along!;
    if (endNode.has(ek(l.id, atStart)) || !byId.has(id)) continue;
    const q = nearestOn(endPoint(l, atStart), byId.get(id)!.points);
    put(make(endPoint(l, atStart), levelId(l.id), familyOf(l), { along: true, target: route.device?.id, through: [{ id, seg: q.seg, t: q.t }], degree: 1 }), { id: l.id, atStart });
    if (leads(l)) for (const leg of route.legs) if (leg.points.length > 1) (riders.get(leg.line.id) ?? riders.set(leg.line.id, []).get(leg.line.id)!).push({ line: l, points: leg.points });
  }
  // 3. übrige Enden: Formteil, anderes Ende oder mitten auf einer Leitung
  const fitAt = (l: Line, p: Point) => fittings.find((f) => levelId(f.id) === levelId(l.id) && fittingFits(f, l) && (d2(f.at, p) <= tol || fittingPorts(f).some((q) => d2(q.point, p) <= tol)));
  for (const l of lines) for (const atStart of [true, false]) {
    if (endNode.has(ek(l.id, atStart))) continue;
    const p = endPoint(l, atStart), level = levelId(l.id), fam = familyOf(l);
    const f = fitAt(l, p);
    const n = nodes.find((x) => !x.device && !x.along && x.family === fam && x.levelId === level && (f && !(x.riser && d2(x.at, f.at) <= tol && d2(x.at, p) <= tol && sameHeight(x, l, endHeight(page, l, atStart))) ? x.fitting === f.id : d2(x.at, p) <= tol && !x.ends.some((r) => r.id === l.id || sameBundle(byId.get(r.id)!, l)) && sameHeight(x, l, endHeight(page, l, atStart))))
      ?? make(f ? { ...f.at } : { ...p }, level, fam, f ? { fitting: f.id } : {});
    if (f && n.riser) n.fitting ??= f.id;
    put(n, { id: l.id, atStart });
  }
  // 4. Leitungen, die durch einen Knoten hindurchlaufen
  for (const n of nodes) {
    if (n.device || n.along) continue;
    for (const l of lines) {
      if (familyOf(l) !== n.family || levelId(l.id) !== n.levelId || n.ends.some((r) => r.id === l.id || (n.ends.length === 1 && sameBundle(byId.get(r.id)!, l)))) continue;
      const q = nearestOn(n.at, l.points);
      if (q.dist <= tol && d2(q.at, endPoint(l, true)) > tol && d2(q.at, endPoint(l, false)) > tol && sameHeight(n, l, heightAt(page, l, q.seg, q.t))) n.through.push({ id: l.id, seg: q.seg, t: q.t });
    }
    n.degree = n.ends.length + n.through.length * 2;
    n.open = n.degree === 1 && !n.fitting && !n.riser && !n.along && !n.ends.some((r) => { const f = byId.get(r.id)?.floors; return r.atStart ? f?.start : f?.end; });
  }

  /* ---------- Formteile ---------- */
  const parts: AutoPart[] = [];
  const manualAt = (l: Line, p: Point) => fittings.some((f) => levelId(f.id) === levelId(l.id) && fittingFits(f, l) && d2(f.at, p) <= tol);
  const part = (o: Omit<AutoPart, "count" | "riser" | "counted" | "levelId"> & Partial<AutoPart>) => parts.push({ count: 1, riser: false, counted: false, levelId: levelId(o.line.id), ...o });
  for (const l of lines) {
    if (l.type === "pipe" && (l.kind === "elektro" || l.bent)) continue;
    for (const c of bendCorners(l.points)) {
      // Ecke, an der etwas abzweigt: dort sitzt das Formteil des Abzweigs
      if (nodes.some((n) => !n.along && n.through.some((o) => o.id === l.id) && d2(n.at, c.at) <= tol) || manualAt(l, c.at)) continue;
      part({ key: `v|${l.id}|${c.i}`, kind: "bogen", at: c.at, line: l, vertex: c.i, angle: c.angle, dims: [dimOf(l)], counted: l.type === "duct" });
    }
    const r = riserOf(page, l);
    if (r?.length) part({ key: `s|${l.id}`, kind: "bogen", at: r.point, line: l, angle: 90, dims: [dimOf(l)], count: 2, riser: true, counted: l.type === "duct" });
    else if (r && (l.slope || r.from.slope)) {
      // Übergang in ein schräges oder senkrechtes Stück: Winkel im Raum
      const turn = Math.round(180 - angle3(page, l, true, r.from, l.join!.atStart));
      if (turn > 1) part({ key: `t|${l.id}`, kind: "bogen", at: r.point, line: l, angle: turn, dims: [dimOf(l)], riser: true });
    }
  }
  for (const n of nodes) {
    if (n.device || n.along || n.fitting || n.degree < 2) continue;
    const refs = [...n.ends.filter((r) => levelId(r.id) === n.levelId).map((r) => ({ line: byId.get(r.id)!, dir: outDir(byId.get(r.id)!, r.atStart) })), ...n.through.flatMap((o) => { const l = byId.get(o.id)!; return throughDirs(l, o).map((dir) => ({ line: l, dir })); })];
    if (refs.length < 2) continue;
    const host = n.through.length ? byId.get(n.through[0].id)! : refs[0].line;
    if (manualAt(host, n.at)) continue;
    // Hauptachse: das Paar, das am ehesten gerade durchläuft
    let axis = [0, 1], best = -1;
    for (let i = 0; i < refs.length; i++) for (let j = i + 1; j < refs.length; j++) { const a = between(refs[i].dir, refs[j].dir); if (a > best + 0.5) { best = a; axis = [i, j]; } }
    const [A, B] = axis.map((i) => refs[i]), rest = refs.filter((_, i) => !axis.includes(i));
    const dims = [dimOf(A.line), ...rest.map((r) => dimOf(r.line)), dimOf(B.line)];
    const key = `n|${n.family}|${n.levelId}|${Math.round(n.at.x)}|${Math.round(n.at.y)}`;
    const el = isElectric(host) && host.type === "pipe";
    if (refs.length === 2) {
      if (el || n.riser) continue;
      const turn = Math.round(180 - best);
      if (turn > 1 && !(A.line.type === "pipe" && A.line.bent)) part({ key: `${key}|b`, kind: "bogen", at: n.at, line: host, angle: turn, dims: [dimOf(A.line)] });
      if (dims[0] && dims[1] && dims[0] !== dims[1]) {
        const [s0, s1] = [sizeOf(A.line), sizeOf(B.line)];
        part({ key: `${key}|r`, kind: "reduzierung", at: n.at, line: host, angle: null, dims: s0 !== null && s1 !== null && s0 < s1 ? [dims[1], dims[0]] : dims });
      } else if (turn <= 1) part({ key: `${key}|m`, kind: "verbinder", at: n.at, line: host, angle: null, dims: [dims[0] ?? dims[1]] });
      continue;
    }
    if (el) { part({ key, kind: "dose", at: n.at, line: host, angle: null, dims: [] }); continue; }
    const side = Math.round(Math.min(between(rest[0].dir, A.dir), between(rest[0].dir, B.dir)));
    if (refs.length === 3 && side < 10) continue; // läuft auf der anderen Leitung entlang, kein Abzweig
    part({ key, kind: refs.length === 3 ? (side >= 85 ? "t-stueck" : "abzweig") : "kreuz", at: n.at, line: host, angle: refs.length === 3 ? side : null, dims });
  }

  /* ---------- Kreuzungen ---------- */
  const crossings: Crossing[] = [], seen = new Set<string>();
  const boxes = lines.map((l) => ({ l, x0: Math.min(...l.points.map((p) => p.x)), x1: Math.max(...l.points.map((p) => p.x)), y0: Math.min(...l.points.map((p) => p.y)), y1: Math.max(...l.points.map((p) => p.y)) }));
  // im Leitungspaket steht die Leitung in der Mitte für alle
  boxes.sort((a, b) => Math.abs(a.l.lane ?? 0) - Math.abs(b.l.lane ?? 0));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const X = boxes[i], Y = boxes[j], a = X.l, b = Y.l;
    if (X.x1 < Y.x0 || Y.x1 < X.x0 || X.y1 < Y.y0 || Y.y1 < X.y0 || sameBundle(a, b) || levelId(a.id) !== levelId(b.id)) continue;
    for (let s = 1; s < a.points.length; s++) for (let t = 1; t < b.points.length; t++) {
      const hit = segCross(a.points[s - 1], a.points[s], b.points[t - 1], b.points[t]);
      if (!hit) continue;
      const near = (l: Line) => d2(hit.at, endPoint(l, true)) <= tol || d2(hit.at, endPoint(l, false)) <= tol;
      if (near(a) || near(b)) continue;
      if (fittings.some((f) => levelId(f.id) === levelId(a.id) && d2(f.at, hit.at) <= tol && fittingFits(f, a) && fittingFits(f, b))) continue;
      // Paket kreuzt Paket: eine Meldung je Stelle
      const key = `${[a.bundle ?? a.id, b.bundle ?? b.id].sort().join("|")}|${s}|${t}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const ha = heightAt(page, a, s - 1, hit.t), hb = heightAt(page, b, t - 1, hit.u);
      const own = a.heights.start !== null || a.heights.end !== null || b.heights.start !== null || b.heights.end !== null;
      let upper: string | null = null, source: Crossing["source"] = null, gap: number | null = null;
      if (own && ha !== null && hb !== null) {
        const ta = thickOf(a), tb = thickOf(b);
        if (ta !== null && tb !== null) gap = Math.abs(ha - hb) - (ta + tb) / 2;
        if (Math.abs(ha - hb) > 0.5) { upper = ha > hb ? a.id : b.id; source = "hoehe"; }
      }
      if (!upper) { if (a.over?.includes(b.id)) { upper = a.id; source = "hand"; } else if (b.over?.includes(a.id)) { upper = b.id; source = "hand"; } }
      crossings.push({ key: `x|${a.id}|${b.id}|${s}|${t}`, at: hit.at, levelId: levelId(a.id), a, b, segA: s - 1, segB: t - 1, upper, source, gap, joinable: familyOf(a) === familyOf(b) });
    }
  }

  /* ---------- Niveauwechsel ---------- */
  const changes: LevelChange[] = [];
  for (const l of lines) {
    const r = riserOf(page, l);
    if (r?.length) changes.push({ key: `s|${l.id}`, at: r.point, levelId: r.fromLevel.id, line: l, from: endHeight(page, r.from, l.join!.atStart) ?? r.fromLevel.height, to: endHeight(page, l, true) ?? r.toLevel.height, kind: "steigleitung", other: r.from });
    for (const s of [true, false]) { const f = s ? l.floors?.start : l.floors?.end; if (f && Math.abs(f.dz) > 1) { const z = endHeight(page, l, s) ?? 0; changes.push({ key: `f|${l.id}|${s}`, at: endPoint(l, s), levelId: levelId(l.id), line: l, from: z, to: z + f.dz, kind: "steigleitung" }); } }
    const { start, end } = l.heights;
    if (start !== null && end !== null && start !== end) changes.push({ key: `g|${l.id}`, at: midOf(l), levelId: levelId(l.id), line: l, from: start, to: end, kind: "gefaelle" });
  }
  for (const n of nodes) {
    if (n.riser || n.device || n.degree < 2) continue;
    const hs = [...n.ends.map((r) => ({ l: byId.get(r.id)!, z: endHeight(page, byId.get(r.id)!, r.atStart) })), ...n.through.map((o) => ({ l: byId.get(o.id)!, z: heightAt(page, byId.get(o.id)!, o.seg, o.t) }))].filter((x): x is { l: Line; z: number } => x.z !== null);
    const lo = hs.reduce((a, b) => (b.z < a.z ? b : a), hs[0]), hi = hs.reduce((a, b) => (b.z > a.z ? b : a), hs[0]);
    if (lo && hi.z - lo.z > 0.5) changes.push({ key: `j|${n.id}`, at: n.at, levelId: n.levelId, line: lo.l, from: lo.z, to: hi.z, kind: "sprung", other: hi.l });
  }

  /* ---------- Systeme ---------- */
  const parent = new Map(lines.map((l) => [l.id, l.id]));
  const root = (id: string): string => { let r = id; while (parent.get(r) !== r) r = parent.get(r)!; parent.set(id, r); return r; };
  for (const n of nodes) { if (n.device || n.along) continue; const ids = [...n.ends, ...n.through].map((r) => r.id); for (const id of ids) parent.set(root(id), root(ids[0])); }
  const groups = new Map<string, Line[]>();
  for (const l of lines) { const r = root(l.id); (groups.get(r) ?? groups.set(r, []).get(r)!).push(l); }
  const systems: NetSystem[] = [], systemOf = new Map<string, NetSystem>(), flows = new Map<string, FlowInfo>();
  const counts = new Map<string, number>();
  const taken = new Set(lines.map((l) => l.system).filter(Boolean));
  for (const g of groups.values()) {
    const l0 = g[0], fam = familyLabel(l0), named = g.find((l) => l.system)?.system;
    let name = named ?? "";
    while (!name) { const k = (counts.get(fam.short) ?? 0) + 1; counts.set(fam.short, k); if (!taken.has(`${fam.short} ${k}`)) name = `${fam.short} ${k}`; }
    const ids = new Set(g.map((l) => l.id)), own = nodes.filter((n) => n.ends.some((r) => ids.has(r.id)));
    const sys: NetSystem = {
      key: l0.id, family: familyOf(l0), name, named: !!named, label: fam.label, color: l0.color, lines: g,
      length: g.reduce((s, l) => s + lineLengthWithRiser(page, l) + (l.along ? all.find((r) => r.line.id === l.id)?.route.length ?? 0 : 0), 0),
      devices: devices.filter((d) => own.some((n) => (n.device ?? n.target) === d.id)), open: own.filter((n) => n.open), conflict: false,
    };
    systems.push(sys);
    for (const l of g) systemOf.set(l.id, sys);
    if (!isElectric(l0)) sys.conflict = orient(sys, own, nodes, devices, endNode, ek, flows);
  }
  systems.sort((a, b) => Number(a.family.startsWith("rohr")) * -1 - Number(b.family.startsWith("rohr")) * -1 || a.label.localeCompare(b.label, "de") || a.name.localeCompare(b.name, "de", { numeric: true }));
  return { nodes, parts, crossings, changes, systems, systemOf, flows, riders, nodeOf: (id, atStart) => endNode.get(ek(id, atStart)) };
}

function sameBundle(a: Line, b: Line): boolean { return !!a.bundle && a.bundle === b.bundle; }
/** Richtung vom Leitungsende in die Leitung hinein */
function outDir(l: Line, atStart: boolean): Point {
  const p = endPoint(l, atStart), q = atStart ? l.points[1] : l.points[l.points.length - 2], n = d2(p, q) || 1;
  return { x: (q.x - p.x) / n, y: (q.y - p.y) / n };
}
function throughDirs(l: Line, o: { seg: number; t: number }): Point[] {
  const P = l.points, u = (a: Point, b: Point) => { const n = d2(a, b) || 1; return { x: (b.x - a.x) / n, y: (b.y - a.y) / n }; };
  const at = pointOn(l, o);
  // sitzt der Knoten auf einer Ecke, zählt die Richtung der angrenzenden Abschnitte
  if (o.seg > 0 && d2(at, P[o.seg]) < 1e-6) return [u(at, P[o.seg - 1]), u(at, P[o.seg + 1])];
  if (o.seg + 2 < P.length && d2(at, P[o.seg + 1]) < 1e-6) return [u(at, P[o.seg]), u(at, P[o.seg + 2])];
  return [u(P[o.seg + 1], P[o.seg]), u(P[o.seg], P[o.seg + 1])];
}
/** Winkel zwischen zwei Richtungen in Grad (180 = läuft gerade durch) */
const between = (a: Point, b: Point): number => (Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y))) * 180) / Math.PI;
function segCross(a: Point, b: Point, c: Point, d: Point): { at: Point; t: number; u: number } | null {
  const rx = b.x - a.x, ry = b.y - a.y, sx = d.x - c.x, sy = d.y - c.y, den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9 * (Math.hypot(rx, ry) * Math.hypot(sx, sy) + 1)) return null;
  const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / den, u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { at: { x: a.x + rx * t, y: a.y + ry * t }, t, u };
}
function midOf(l: Line): Point {
  let rest = polylineLength(l.points) / 2;
  for (let i = 1; i < l.points.length; i++) {
    const s = d2(l.points[i - 1], l.points[i]);
    if (rest <= s && s > 0) return pointOn(l, { seg: i - 1, t: rest / s });
    rest -= s;
  }
  return l.points[0];
}

/* ---------------- Fließrichtung ---------------- */
/** Fließt bei dieser Leitungsart alles zusammen (Sammelleitung) oder wird verteilt? */
function collects(fam: string): boolean {
  return /^(rohr\|(kaelte-saug|kondensat|heizung-rl|kaltwasser-rl|abwasser)|luft\|(abluft|aussenluft))$/.test(fam);
}
export const INDOOR: DeviceKind[] = ["wandgeraet", "kassette", "einweg-kassette", "truhengeraet", "deckengeraet", "kanalgeraet", "standgeraet"];
/** Ist das Gerät für diese Leitungsart die Hauptstelle (Verteiler bzw. Sammelstelle)? */
function isHead(fam: string, d: Device): boolean {
  if (/^luft\|(zuluft|abluft|aussenluft|fortluft)$/.test(fam)) return d.kind === "lueftungsgeraet";
  if (/^rohr\|(kaelte|heizung|kaltwasser)/.test(fam)) return d.kind.startsWith("aussengeraet");
  return fam === "rohr|kondensat" && d.kind === "kondensatpumpe";
}
/**
 * Richtet alle Leitungen eines Systems aus. Ausgangspunkt ist die Hauptstelle (z. B. Außengerät) oder das einzige
 * freie Ende; eingetragene Richtungen haben immer Vorrang. Bleibt es mehrdeutig, wird nichts angegeben.
 * Ergebnis: true, wenn sich eingetragene Richtungen widersprechen.
 */
function orient(sys: NetSystem, own: NetNode[], all: NetNode[], devices: Device[], endNode: Map<string, NetNode>, ek: (id: string, s: boolean) => string, flows: Map<string, FlowInfo>): boolean {
  const fam = sys.family, collect = collects(fam), given = sys.lines.filter((l) => l.flow !== "none");
  for (const l of given) flows.set(l.id, { flow: l.flow, auto: false, why: "eingetragen" });
  const terminals = own.filter((n) => n.ends.length === 1 && (n.along || !n.through.length) && !n.riser && !n.fitting);
  const dev = (n: NetNode) => devices.find((d) => d.id === (n.device ?? n.target));
  const heads = terminals.filter((n) => { const d = dev(n); return d && isHead(fam, d); });
  const free = terminals.filter((n) => !n.device && !n.target);
  const fromIndoor = terminals.some((n) => { const d = dev(n); return d && (INDOOR.includes(d.kind) || d.kind === "lueftungsgeraet"); });
  const name = (d: Device) => d.label || DEVICE_KIND[d.kind].label;
  let roots: NetNode[] = [], why = "";
  const airSide = /^luft\|(zuluft|abluft|aussenluft|fortluft)$/.test(fam);
  if (heads.length === 1 && (fam !== "rohr|kondensat" || fromIndoor)) { roots = heads; why = `${collect ? "zu" : "von"} ${name(dev(heads[0])!)}`; }
  else if (!heads.length && fam === "rohr|kondensat" && fromIndoor && free.length === 1) { roots = free; why = "vom Gerät zum freien Ende"; }
  else if (!heads.length && !airSide && /^rohr\|(kaelte|heizung|kaltwasser)/.test(fam) && fromIndoor && free.length === 1) { roots = free; why = collect ? "vom Innengerät zum freien Ende" : "vom freien Ende zum Innengerät"; }
  if (/^rohr\|kaelte/.test(fam) && why) why += " (Kühlbetrieb)";
  if (!roots.length && given.length) { roots = terminals; why = "aus der eingetragenen Richtung im selben System"; }
  if (!roots.length) return false;
  /** Richtungen, wenn alles an `r` zusammenläuft (Sammeln) bzw. von dort ausgeht (Verteilen) */
  const from = (r: NetNode, sign: boolean): Map<string, Flow> => {
    const out = new Map<string, Flow>(), done = new Set<number>([r.id]), todo = [r];
    while (todo.length) {
      const n = todo.shift()!;
      for (const ref of n.ends) {
        if (out.has(ref.id)) continue;
        // die Leitung läuft vom Knoten weg: Anfang hier = Zeichenrichtung zeigt weg
        out.set(ref.id, ref.atStart === !sign ? "forward" : "backward");
        const far = endNode.get(ek(ref.id, !ref.atStart));
        for (const m of [far, ...all.filter((x) => !x.along && x.through.some((o) => o.id === ref.id))]) if (m && !done.has(m.id) && !m.device) { done.add(m.id); todo.push(m); }
      }
    }
    return out;
  };
  // strict: Eine Leitung, in deren Mitte eingespeist würde, hätte zwei Richtungen; das widerspricht der eingetragenen einen
  const wrong = (m: Map<string, Flow>, strict = true) => given.filter((l) => (strict || m.has(l.id)) && m.get(l.id) !== l.flow).length;
  // Vorgabe aus Geräten und Vorgabe von Hand passen nicht zusammen: die Hand gewinnt
  let options = roots.map((r) => from(r, collect));
  if (given.length) {
    if (options.some((m) => wrong(m, roots === terminals))) {
      // zuerst das ganze System umgekehrt (alles zum Gerät statt vom Gerät weg), sonst jedes offene Ende als Quelle
      const whole = roots === terminals ? [] : roots.map((r) => from(r, !collect)).filter((m) => !wrong(m));
      options = whole.length ? whole : terminals.map((r) => from(r, collect));
      if (roots !== terminals) why = "aus der eingetragenen Richtung im selben System";
    }
    const ok = options.filter((m) => !wrong(m, options.length > 1));
    if (!ok.length) {
      // auch andersherum denkbar (z. B. Umluft, Sonstige)
      const turned = terminals.map((r) => from(r, !collect)).filter((m) => !wrong(m));
      if (!turned.length) return true;
      options = turned;
    } else options = ok;
  }
  for (const l of sys.lines) {
    if (l.flow !== "none") continue;
    const s = new Set(options.map((m) => m.get(l.id) ?? "none"));
    const only = s.size === 1 ? [...s][0] : "none";
    if (only !== "none") flows.set(l.id, { flow: only, auto: true, why });
  }
  return false;
}

/** Richtung einer Leitung: eingetragen oder berechnet */
export const flowOf = (net: Network, e: Line): FlowInfo => net.flows.get(e.id) ?? { flow: e.flow, auto: false, why: e.flow === "none" ? "" : "eingetragen" };

/* ---------------- Mitführen beim Verschieben ---------------- */
interface Link { ends: EndRef[]; through: OnLine[]; fitting?: string; offsets: Point[]; joined: string[] }
export interface Links { nodes: Link[]; devices: { id: string; ends: (EndRef & { dx: number; dy: number })[] }[]; loose: { fitting: string; on: OnLine }[] }

/** Verbindungen vor dem Ziehen festhalten. */
export function captureLinks(page: PlanPage): Links {
  const net = buildNetwork(page), tol = linkTol(page);
  const line = (id: string) => page.elements.find((e): e is Line => isLine(e) && e.id === id)!;
  const out: Links = { nodes: [], devices: [], loose: [] };
  for (const n of net.nodes) {
    if (n.device) {
      const d = page.elements.find((e): e is Device => e.id === n.device && e.type === "device")!;
      for (const r of n.ends) { const p = endPoint(line(r.id), r.atStart); let g = out.devices.find((x) => x.id === d.id); if (!g) out.devices.push((g = { id: d.id, ends: [] })); g.ends.push({ ...r, dx: p.x - d.at.x, dy: p.y - d.at.y }); }
      continue;
    }
    if (n.ends.length + n.through.length < 2 && !n.fitting) continue;
    out.nodes.push({ ends: n.ends, through: n.through, fitting: n.fitting, joined: [], offsets: n.ends.map((r) => { const p = endPoint(line(r.id), r.atStart); return { x: p.x - n.at.x, y: p.y - n.at.y }; }) });
  }
  // Formteile, die nur auf einer Leitung sitzen (Ecke oder gerade Strecke)
  for (const f of page.elements) {
    if (f.type !== "fitting" || out.nodes.some((n) => n.fitting === f.id && n.through.length)) continue;
    const lv = levelOfElement(page, f).id;
    for (const l of page.elements) {
      if (!isLine(l) || !fittingFits(f, l) || levelOfElement(page, l).id !== lv) continue;
      const q = nearestOn(f.at, l.points);
      if (q.dist <= tol) { out.loose.push({ fitting: f.id, on: { id: l.id, seg: q.seg, t: q.t } }); break; }
    }
  }
  return out;
}

const setEnd = (e: Line, atStart: boolean, p: Point): void => {
  // senkrechtes Stück (Aufmaß) bleibt senkrecht: beide Enden gehen mit
  if (e.slope && d2(e.points[0], e.points[e.points.length - 1]) < 1) e.points = e.points.map(() => ({ x: p.x, y: p.y }));
  else e.points[atStart ? 0 : e.points.length - 1] = { x: p.x, y: p.y };
};

/**
 * Nach dem Verschieben alles Angeschlossene nachführen.
 * `moved`: vom Nutzer bewegte Bauteile; `ends`: nur diese Leitungsenden wurden gezogen (mehrere bei einem Leitungspaket).
 */
export function applyLinks(page: PlanPage, links: Links, moved: Set<string>, ends: EndRef[] = [], frozen: (e: PlanElement) => boolean = () => false): void {
  const at = new Map(page.elements.map((e) => [e.id, e]));
  const line = (id: string) => { const e = at.get(id); return e && isLine(e) ? e : null; };
  const changed = new Set(moved);
  const isDragged = (r: EndRef) => ends.some((e) => e.id === r.id && e.atStart === r.atStart);
  // Leitungsenden bleiben am Gerät (oder gehen mit ihm)
  for (const g of links.devices) {
    const d = at.get(g.id);
    if (d?.type !== "device") continue;
    for (const r of g.ends) {
      const l = line(r.id);
      if (!l || isDragged(r) || frozen(l)) continue;
      const p = { x: d.at.x + r.dx, y: d.at.y + r.dy };
      if (d2(endPoint(l, r.atStart), p) > 1e-6) { setEnd(l, r.atStart, p); changed.add(l.id); }
    }
  }
  const done = new Set<Link>();
  for (let pass = 0; pass < 12; pass++) {
    let again = false;
    for (const n of links.nodes) {
      if (done.has(n)) continue;
      const dragged = n.ends.findIndex(isDragged);
      const host = n.through.map((o) => ({ o, l: line(o.id) })).find((x) => x.l);
      let to: Point | null = null, only = false;
      const fit = n.fitting ? at.get(n.fitting) : undefined;
      if (fit?.type === "fitting" && moved.has(fit.id)) to = fit.at;
      else if (dragged >= 0 && host) { done.add(n); continue; } // Abzweig wird bewusst von der Leitung gezogen
      else if (dragged >= 0) { const p = endPoint(line(n.ends[dragged].id)!, n.ends[dragged].atStart); to = { x: p.x - n.offsets[dragged].x, y: p.y - n.offsets[dragged].y }; }
      else if (host && changed.has(host.o.id)) to = pointOn(host.l!, host.o);
      else {
        const i = n.ends.findIndex((r) => changed.has(r.id));
        if (i < 0) continue;
        const l = line(n.ends[i].id)!, p = endPoint(l, n.ends[i].atStart);
        to = { x: p.x - n.offsets[i].x, y: p.y - n.offsets[i].y };
        // Leitung mit Abzweigende verschoben: Ende gleitet auf der durchlaufenden Leitung mit
        if (host) { const q = nearestOn(to, host.l!.points); to = q.at; host.o.seg = q.seg; host.o.t = q.t; only = true; }
      }
      n.ends.forEach((r, i) => {
        const l = line(r.id);
        if (!l || (frozen(l) && !moved.has(l.id))) return;
        const p = { x: to!.x + n.offsets[i].x, y: to!.y + n.offsets[i].y };
        if (d2(endPoint(l, r.atStart), p) > 1e-6) { setEnd(l, r.atStart, p); if (!changed.has(l.id)) { changed.add(l.id); again = true; } }
      });
      if (fit?.type === "fitting" && !frozen(fit)) fit.at = { ...to };
      if (!only || !ends.length) done.add(n);
    }
    if (!again) break;
  }
  for (const f of links.loose) {
    const l = line(f.on.id), x = at.get(f.fitting);
    if (l && x?.type === "fitting" && changed.has(l.id) && !moved.has(x.id) && !frozen(x)) x.at = pointOn(l, f.on);
  }
}

/* ---------------- Bearbeiten ---------------- */
/** Leitung an einer Stelle teilen. Ergebnis: das neue, hintere Stück (oder null, wenn die Stelle am Ende liegt). */
export function splitLine(page: PlanPage, id: string, at: Point, newId: string): Line | null {
  const l = page.elements.find((e): e is Line => isLine(e) && e.id === id);
  if (!l) return null;
  const q = nearestOn(at, l.points), tol = linkTol(page);
  if (d2(q.at, endPoint(l, true)) <= tol || d2(q.at, endPoint(l, false)) <= tol) return null;
  const mid = heightAt(page, l, q.seg, q.t);
  const back = structuredClone(l);
  back.id = newId;
  const tail = l.points.slice(q.seg + 1), head = l.points.slice(0, q.seg + 1);
  back.points = [{ ...q.at }, ...tail.filter((p, i) => i > 0 || d2(p, q.at) > 1e-6)];
  l.points = [...head.filter((p, i) => i === 0 || i < head.length - 1 || d2(p, q.at) > 1e-6), { ...q.at }];
  back.join = null;
  if (l.floors) { const { start, end } = l.floors; if (start) l.floors = { start }; else delete l.floors; if (end) back.floors = { end }; else delete back.floors; }
  // gemeinsame Strecke: gehört zum Stück mit diesem Ende; wer hier dazukommt, bleibt an seiner Stelle
  if (l.along) { if (l.along.atStart) delete back.along; else delete l.along; }
  for (const e of page.elements) if (isLine(e) && e !== l && e.along?.id === id && nearestOn(endPoint(e, e.along.atStart), back.points).dist < nearestOn(endPoint(e, e.along.atStart), l.points).dist) e.along = { ...e.along, id: newId };
  back.deviceId = null;
  l.endDeviceId = null;
  // Höhen auf beide Stücke verteilen; die zusätzliche Steigstrecke bleibt beim vorderen Stück
  if (l.heights.start !== null && l.heights.end !== null) { l.heights.end = mid; back.heights.start = mid; }
  back.heights.vertical = null;
  // Fortsetzungen am früheren Ende hängen jetzt am hinteren Stück
  for (const e of page.elements) if (isLine(e) && e.join?.id === id && !e.join.atStart) e.join = { id: newId, atStart: false };
  for (const e of page.elements) if (isLine(e) && e.over?.includes(id)) e.over.push(newId);
  page.elements.push(back);
  return back;
}

/** Zwei Leitungen, deren Enden aufeinanderliegen, wieder zu einer machen (Angaben der ersten gelten). */
export function mergeLines(page: PlanPage, a: EndRef, b: EndRef): boolean {
  const la = page.elements.find((e): e is Line => isLine(e) && e.id === a.id), lb = page.elements.find((e): e is Line => isLine(e) && e.id === b.id);
  if (!la || !lb || la === lb || familyOf(la) !== familyOf(lb) || (b.atStart && lb.join) || (a.atStart && la.join) || la.slope || lb.slope) return false;
  const P = a.atStart ? [...la.points].reverse() : la.points, Q = b.atStart ? lb.points : [...lb.points].reverse();
  const farDev = b.atStart ? lb.endDeviceId : lb.deviceId, farZ = b.atStart ? lb.heights.end : lb.heights.start;
  const farJoin = b.atStart ? null : lb.join, farFloor = b.atStart ? lb.floors?.end : lb.floors?.start;
  if ((a.atStart ? la.floors?.start : la.floors?.end) || (b.atStart ? lb.floors?.start : lb.floors?.end)) return false;
  if (farJoin && !a.atStart) return false; // Fortsetzung hängt immer am Anfang einer Leitung
  const pts = [...P, ...Q.slice(1)].map((p) => ({ ...p }));
  // gerade durchlaufende Naht: Punkt weglassen
  const k = P.length - 1;
  if (k > 0 && k < pts.length - 1 && nearestOn(pts[k], [pts[k - 1], pts[k + 1]]).dist < 0.5) pts.splice(k, 1);
  la.points = a.atStart ? pts.reverse() : pts;
  if (a.atStart) { la.deviceId = farDev ?? null; la.heights.start = farZ; if (farJoin) la.join = farJoin; } else { la.endDeviceId = farDev ?? null; la.heights.end = farZ; }
  if (lb.heights.vertical) la.heights.vertical = (la.heights.vertical ?? 0) + lb.heights.vertical;
  if (farFloor) la.floors = { ...la.floors, [a.atStart ? "start" : "end"]: farFloor };
  if (lb.along) la.along = { ...lb.along, atStart: a.atStart };
  for (const e of page.elements) if (isLine(e) && e.along?.id === lb.id) e.along = { ...e.along, id: la.id, toStart: e.along.toStart === b.atStart ? !a.atStart : a.atStart };
  page.elements = page.elements.filter((e) => e.id !== lb.id);
  for (const e of page.elements) if (isLine(e) && e.join?.id === lb.id) e.join = { id: la.id, atStart: a.atStart };
  return true;
}

/** Fließrichtung eines ganzen Systems festlegen: diese Leitung so, die übrigen passend dazu. */
export function setSystemFlow(page: PlanPage, id: string, flow: Flow): void {
  const sys = buildNetwork(page).systemOf.get(id);
  if (!sys) return;
  for (const s of sys.lines) { const l = page.elements.find((e): e is Line => isLine(e) && e.id === s.id); if (l) l.flow = l.id === id ? flow : "none"; }
}

/** Umkehr einer Richtung */
export const reverseFlow = (f: Flow): Flow => (f === "forward" ? "backward" : "forward");
export type { Pipe, Duct };

/** Bögen auf gemeinsamen Strecken: Jede eigene Leitung braucht sie noch einmal (nur für die Stückliste, im Plan sitzen sie an der anderen Leitung) */
export function sharedBends(page: PlanPage): AutoPart[] {
  return ridersOf(page).flatMap(({ line, route }) => {
    if (line.type !== "pipe" || line.kind === "elektro" || line.bent) return [];
    const one = (key: string, at: Point, angle: number, count: number, riser: boolean): AutoPart => ({ key: `g|${line.id}|${key}`, kind: "bogen", at, line, angle, dims: [dimOf(line)], count, riser, counted: false, levelId: levelOfElement(page, line).id });
    return [...route.legs.flatMap((g) => bendCorners(g.points).map((c) => one(`${g.line.id}|${c.i}`, c.at, c.angle, 1, false))), ...route.risers.map((r) => one(`s|${r.id}`, r.points[0], 90, 2, true))];
  });
}
