/**
 * Gebäudeelemente der Leitungsplanung: Wände, Türen, Fenster und Decken.
 *
 * Reine Geometrie (ohne Bildschirm), damit sie in Plan, 3D-Ansicht und Tests gleich gerechnet wird.
 * - Wände und Decken sind Flächen in der Draufsicht (Rechteck, rund oder Kontur).
 * - Türen und Fenster sitzen auf einer Außenkante einer Wand und gehen quer ganz durch die Wand.
 * - Maße kommen vom Nutzer. Einzige Vorgabe ist die Standardtür 90 × 220 cm (Wunsch des Betreibers);
 *   ein Fenster ohne Maße wird nur als Platzhalter gezeigt und zählt nicht als Maß.
 */
import polygonClipping, { type MultiPolygon, type Polygon } from "polygon-clipping";
import type { Point } from "../viewport";
import { levelOfElement, levelsOf, riserOf } from "./levels";
import type { Ceiling, Opening, PlanElement, PlanPage, Wall } from "./model";
import { pointInPolygon, polygonArea } from "./polygon";
import { lineRuns, type Pt3 } from "./runs3d";
import { ridersOf } from "./trunk";
import { halvesCross, passesOf, type Stretch, type WallBody } from "./wallTrack";

export { pointInPolygon, polygonArea } from "./polygon";

/** Standardtür (Vorgabe des Betreibers, 20.12.2026): 90 cm breit, 2,20 m hoch. */
export const DOOR_DEFAULT = { width: 900, height: 2200 } as const;
/** Fenster ohne eingetragene Maße: nur Darstellung (gestrichelt), kein Maß. */
export const WINDOW_PLACEHOLDER = { width: 1000, height: 1000, sill: 1000 } as const;
/** Grüne Farbe der Decken-Ebene */
export const CEILING_COLOR = "#43a047";

const ROUND_SEGMENTS = 48;

export function rectFromCorners(a: Point, b: Point): Point[] {
  return [{ x: a.x, y: a.y }, { x: b.x, y: a.y }, { x: b.x, y: b.y }, { x: a.x, y: b.y }];
}

/** Umriss eines Gebäudeelements als geschlossener Linienzug (ohne doppelten Endpunkt). */
export function outlineOf(e: Wall | Ceiling): Point[] {
  if (e.shape === "round") {
    const c = e.points[0], r = Math.hypot(e.points[1].x - c.x, e.points[1].y - c.y);
    return Array.from({ length: ROUND_SEGMENTS }, (_, i) => {
      const a = (i / ROUND_SEGMENTS) * Math.PI * 2;
      return { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r };
    });
  }
  return e.points;
}

export interface EdgeHit {
  /** Index der Kante (von P[i] nach P[i+1]) */
  i: number;
  /** nächster Punkt auf der Kante */
  q: Point;
  dist: number;
  /** Einheitsrichtung der Kante */
  u: Point;
  /** Einheitsnormale ins Innere der Fläche */
  n: Point;
  length: number;
}

/** Nächste Kante eines Umrisses. */
export function nearestEdge(P: Point[], p: Point, minLength = 0): EdgeHit | null {
  const ccw = polygonArea(P) > 0;
  let best: EdgeHit | null = null;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy);
    if (L < 1e-9 || L < minLength) continue;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (L * L)));
    const q = { x: a.x + dx * t, y: a.y + dy * t };
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (best && d >= best.dist) continue;
    const u = { x: dx / L, y: dy / L };
    // bei Umlauf gegen den Uhrzeigersinn liegt das Innere links der Kante
    const n = ccw ? { x: -u.y, y: u.x } : { x: u.y, y: -u.x };
    best = { i, q, dist: d, u, n, length: L };
  }
  return best;
}

/** Abstand von p (auf dem Rand) in Richtung n quer durch die Fläche bis zum nächsten Rand. */
export function depthThrough(P: Point[], p: Point, n: Point): number {
  let best = Infinity;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    const ex = b.x - a.x, ey = b.y - a.y;
    const den = n.x * ey - n.y * ex;
    if (Math.abs(den) < 1e-12) continue;
    const wx = a.x - p.x, wy = a.y - p.y;
    const t = (wx * ey - wy * ex) / den;
    const s = (wx * n.y - wy * n.x) / den;
    if (t > 1e-6 && s >= -1e-9 && s <= 1 + 1e-9) best = Math.min(best, t);
  }
  return Number.isFinite(best) ? best : 0;
}

/** Stärke (kürzere Seite) einer rechteckigen Wand. */
export function rectThickness(P: Point[]): number {
  return Math.min(Math.hypot(P[1].x - P[0].x, P[1].y - P[0].y), Math.hypot(P[2].x - P[1].x, P[2].y - P[1].y));
}

/** Rechteckige Wand auf neue Stärke bringen; die Mittellinie bleibt, die Länge auch. */
export function setRectThickness(P: Point[], t: number): Point[] {
  const l01 = Math.hypot(P[1].x - P[0].x, P[1].y - P[0].y), l12 = Math.hypot(P[2].x - P[1].x, P[2].y - P[1].y);
  // kurze Seiten: 0–1 und 3–2 bzw. 1–2 und 0–3
  const pairs: [number, number][] = l01 <= l12 ? [[0, 1], [3, 2]] : [[1, 2], [0, 3]];
  const out = P.map((q) => ({ ...q }));
  for (const [i, j] of pairs) {
    const a = P[i], b = P[j];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    out[i] = { x: m.x - (u.x * t) / 2, y: m.y - (u.y * t) / 2 };
    out[j] = { x: m.x + (u.x * t) / 2, y: m.y + (u.y * t) / 2 };
  }
  return out;
}

/** Eckpunkt i einer rechteckigen Form ziehen: gegenüberliegende Ecke bleibt, Form bleibt rechteckig. */
export function dragRectCorner(P: Point[], i: number, p: Point): Point[] {
  const o = P[(i + 2) % 4], n1 = P[(i + 1) % 4], n3 = P[(i + 3) % 4];
  const unit = (q: Point) => { const l = Math.hypot(q.x - o.x, q.y - o.y); return l > 1e-9 ? { x: (q.x - o.x) / l, y: (q.y - o.y) / l } : null; };
  const d1 = unit(n1), d3 = unit(n3);
  if (!d1 || !d3) { const out = P.map((q) => ({ ...q })); out[i] = p; return out; }
  const a = (p.x - o.x) * d1.x + (p.y - o.y) * d1.y, b = (p.x - o.x) * d3.x + (p.y - o.y) * d3.y;
  // nicht durch die gegenüberliegende Ecke klappen
  const A = Math.max(a, 1), B = Math.max(b, 1);
  const out = P.map((q) => ({ ...q }));
  out[(i + 1) % 4] = { x: o.x + d1.x * A, y: o.y + d1.y * A };
  out[(i + 3) % 4] = { x: o.x + d3.x * B, y: o.y + d3.y * B };
  out[i] = { x: o.x + d1.x * A + d3.x * B, y: o.y + d1.y * A + d3.y * B };
  return out;
}

/** Tatsächliche Maße einer Öffnung (Fenster ohne Angaben: Platzhalter). */
export function openingSize(o: Opening): { width: number; height: number; sill: number; placeholder: boolean } {
  if (o.kind === "door") return { width: o.width ?? DOOR_DEFAULT.width, height: o.height ?? DOOR_DEFAULT.height, sill: 0, placeholder: false };
  return { width: o.width ?? WINDOW_PLACEHOLDER.width, height: o.height ?? WINDOW_PLACEHOLDER.height, sill: o.sill ?? WINDOW_PLACEHOLDER.sill, placeholder: o.width === null || o.height === null || o.sill === null };
}

export interface OpeningGeo {
  /** Rechteck der Öffnung in der Draufsicht (quer etwas über die Wand hinaus, damit sie sicher ganz durchgeht) */
  rect: Point[];
  /** Wandstärke an dieser Stelle */
  depth: number;
  u: Point;
  n: Point;
  /** Mitte auf der Kante */
  at: Point;
  width: number;
}

/** Lage einer Öffnung in ihrer Wand (null, wenn die Wand fehlt). */
export function openingGeo(o: Opening, wall: Wall): OpeningGeo | null {
  const P = outlineOf(wall);
  const hit = nearestEdge(P, o.at);
  if (!hit) return null;
  const u = hit.u, n = hit.n;
  const depth = depthThrough(P, { x: hit.q.x + n.x * 1e-3, y: hit.q.y + n.y * 1e-3 }, n);
  const { width } = openingSize(o);
  const m = Math.max(depth * 0.05, 5);
  const c0 = { x: hit.q.x - n.x * m, y: hit.q.y - n.y * m }, c1 = { x: hit.q.x + n.x * (depth + m), y: hit.q.y + n.y * (depth + m) };
  const hw = width / 2;
  const rect = [
    { x: c0.x - u.x * hw, y: c0.y - u.y * hw }, { x: c0.x + u.x * hw, y: c0.y + u.y * hw },
    { x: c1.x + u.x * hw, y: c1.y + u.y * hw }, { x: c1.x - u.x * hw, y: c1.y - u.y * hw },
  ];
  return { rect, depth, u, n, at: hit.q, width };
}

export interface WallSnap {
  wall: Wall;
  at: Point;
  angle: number;
  dist: number;
}

/** Nächste Wandkante zum Punkt (für Tür/Fenster), nur auf der gegebenen Ebene. */
export function snapToWall(page: PlanPage, levelId: string, p: Point, maxDist: number, width: number): WallSnap | null {
  let best: WallSnap | null = null;
  for (const w of page.elements) {
    if (w.type !== "wall" || levelOfElement(page, w).id !== levelId) continue;
    const P = outlineOf(w);
    // bevorzugt Kanten, auf die die Öffnung passt
    const hit = nearestEdge(P, p, width * 0.9) ?? nearestEdge(P, p);
    if (!hit || hit.dist > maxDist || (best && hit.dist >= best.dist)) continue;
    // Öffnung bleibt ganz auf der Kante, sofern sie passt
    const a = P[hit.i];
    let t = (hit.q.x - a.x) * hit.u.x + (hit.q.y - a.y) * hit.u.y;
    if (hit.length >= width) t = Math.max(width / 2, Math.min(hit.length - width / 2, t));
    const at = { x: a.x + hit.u.x * t, y: a.y + hit.u.y * t };
    best = { wall: w, at, angle: (Math.atan2(hit.u.y, hit.u.x) * 180) / Math.PI, dist: hit.dist };
  }
  return best;
}

/** Öffnung nach dem Verschieben oder Ändern der Wand wieder auf die Wandkante setzen. */
export function reattachOpening(o: Opening, wall: Wall): void {
  const s = nearestEdge(outlineOf(wall), o.at);
  if (!s) return;
  o.at = s.q;
  o.angle = (Math.atan2(s.u.y, s.u.x) * 180) / Math.PI;
}

/** Türblatt: Drehpunkt (Band), Endpunkt des offenen Flügels und das andere Ende der Öffnung. */
export function doorLeaf(o: Opening, g: OpeningGeo): { hinge: Point; open: Point; closed: Point } {
  const hw = g.width / 2;
  const side = o.flip & 1 ? 1 : -1;
  // Bit 2: öffnet zur anderen Wandseite (in die Fläche hinein bzw. heraus)
  const inward = (o.flip & 2) !== 0;
  const face = inward ? { x: g.at.x + g.n.x * g.depth, y: g.at.y + g.n.y * g.depth } : g.at;
  const out = inward ? g.n : { x: -g.n.x, y: -g.n.y };
  const hinge = { x: face.x + g.u.x * hw * side, y: face.y + g.u.y * hw * side };
  const closed = { x: face.x - g.u.x * hw * side, y: face.y - g.u.y * hw * side };
  const open = { x: hinge.x + out.x * g.width, y: hinge.y + out.y * g.width };
  return { hinge, open, closed };
}

const toRing = (P: Point[]): [number, number][] => {
  const r = P.map((q) => [q.x, q.y] as [number, number]);
  r.push(r[0]);
  return r;
};

/** Grundfläche einer Wand in einem Höhenband ohne die Öffnungen, die dort liegen. */
export function wallFootprint(wall: Wall, cut: Point[][]): MultiPolygon {
  const base: Polygon = [toRing(outlineOf(wall))];
  if (!cut.length) return [base];
  return polygonClipping.difference(base, ...cut.map((c): Polygon => [toRing(c)]));
}

export interface WallBand { z0: number; z1: number; shape: MultiPolygon }

/**
 * Wand in waagrechte Bänder zerlegt: In jedem Band ist die Grundfläche um die Öffnungen gekürzt,
 * die in dieser Höhe liegen. Höhen relativ zur Unterkante der Wand.
 */
export function wallBands(page: PlanPage, wall: Wall): WallBand[] {
  const H = wall.height;
  if (!H) return [];
  const ops = page.elements.filter((x): x is Opening => x.type === "opening" && x.wallId === wall.id)
    .map((o) => { const g = openingGeo(o, wall); const s = openingSize(o); return g ? { rect: g.rect, z0: Math.max(0, s.sill), z1: Math.min(H, s.sill + s.height) } : null; })
    .filter((x): x is { rect: Point[]; z0: number; z1: number } => x !== null && x.z1 > x.z0);
  const cuts = [...new Set([0, H, ...ops.flatMap((o) => [o.z0, o.z1])])].filter((z) => z >= 0 && z <= H).sort((a, b) => a - b);
  const out: WallBand[] = [];
  for (let k = 1; k < cuts.length; k++) {
    const z0 = cuts[k - 1], z1 = cuts[k];
    if (z1 - z0 < 1e-6) continue;
    const mid = (z0 + z1) / 2;
    const active = ops.filter((o) => o.z0 < mid && o.z1 > mid).map((o) => o.rect);
    const shape = wallFootprint(wall, active);
    if (shape.length) out.push({ z0, z1, shape });
  }
  return out;
}

export interface PassThrough {
  kind: "wand" | "decke";
  x: number;
  y: number;
  z: number;
  /** Leitung, die hindurchgeht */
  lineId: string;
  /** Wand bzw. Decke */
  elementId: string;
  /** Fußboden der Ebene, auf der die Wand steht (mm) – Höhe ab Boden = z − floorZ */
  floorZ?: number;
  /** nur Wand: nächste Wandecke auf derselben Wandseite und Abstand dorthin entlang der Wand (mm) */
  corner?: Point;
  edgeDist?: number;
  /** weitere Leitungen an derselben Stelle (Leitungspaket) */
  alsoIds?: string[];
}

/** Wände, an denen eine Leitung in Höhe z vorbeiläuft (ohne Wandhöhe: die Wände ihrer Ebene) */
export function wallBodies(page: PlanPage, z: number, levelId: string): WallBody[] {
  const out: WallBody[] = [];
  for (const w of page.elements) {
    if (w.type !== "wall") continue;
    const lv = levelOfElement(page, w);
    if (w.height ? z < lv.height || z > lv.height + w.height : lv.id !== levelId) continue;
    const holes = page.elements.flatMap((o) => {
      if (o.type !== "opening" || o.wallId !== w.id) return [];
      const g = openingGeo(o, w), s = openingSize(o);
      return g && z >= lv.height + s.sill && z <= lv.height + s.sill + s.height ? [g.rect] : [];
    });
    out.push({ P: outlineOf(w), t: w.shape === "rect" ? rectThickness(w.points) : 0, holes });
  }
  return out;
}

/**
 * Stellen, an denen Leitungen durch Wände oder Decken gehen. Wanddurchgang: Die Leitung geht auf der einen
 * Wandseite hinein und auf der anderen heraus, in der Höhe der Wand und nicht in einer Tür- oder Fensteröffnung.
 * Was an der Wand entlangläuft oder sie nur streift, zählt nicht. Deckendurchgang:
 * senkrechtes Stück zwischen zwei Ebenen geht durch eine gezeichnete Decke.
 */
export function passThroughs(page: PlanPage): PassThrough[] {
  const out: PassThrough[] = [], runs = lineRuns(page), riders = ridersOf(page);
  const walls = page.elements.filter((x): x is Wall => x.type === "wall" && !!x.height);
  const ceilings = page.elements.filter((x): x is Ceiling => x.type === "ceiling");
  const openings = page.elements.filter((x): x is Opening => x.type === "opening");
  const wallInfo = walls.map((w) => {
    const base = levelOfElement(page, w).height;
    const P = outlineOf(w);
    const ops = openings.filter((o) => o.wallId === w.id).map((o) => { const g = openingGeo(o, w); const s = openingSize(o); return g ? { rect: g.rect, z0: base + s.sill, z1: base + s.sill + s.height } : null; }).filter((x) => x !== null);
    return { w, P, z0: base, z1: base + w.height!, ops };
  });
  // Begleitleitungen folgen der Hauptleitung. Läuft diese dicht an der Wand, liegt die Spur daneben rechnerisch in ihr: kein eigener Durchgang
  const led = new Set(page.elements.flatMap((x) => (x.type === "pipe" && x.bundle && !x.lane ? [x.bundle] : [])));
  const beside = new Set(page.elements.flatMap((x) => ((x.type === "pipe" || x.type === "duct") && x.bundle && x.lane && led.has(x.bundle) ? [x.id] : [])));
  const push = (m: PassThrough) => {
    // Begleitleitungen im Bündel: nur ein Hinweis je Stelle
    const same = out.find((x) => x.kind === m.kind && x.elementId === m.elementId && Math.hypot(x.x - m.x, x.y - m.y) < 400 && Math.abs(x.z - m.z) < 400);
    if (same) { if (same.lineId !== m.lineId && !same.alsoIds?.includes(m.lineId)) (same.alsoIds ??= []).push(m.lineId); return; }
    if (!beside.has(m.lineId)) out.push(m);
  };
  // Wände aus dem Kamera-Aufmaß: Die Leitung läuft genau auf der Wandfläche, die Durchgänge sind bekannt.
  // Kein Abstand zur Kante, denn die Länge dieser Wände ist nicht gemessen.
  for (const wi of wallInfo) for (const q of autoHoles(wi.w)) push({ kind: "wand", x: q.x, y: q.y, z: q.z, lineId: "", elementId: wi.w.id, floorZ: wi.z0 });
  const solid = wallInfo.filter((wi) => !wi.w.auto), bodies = solid.map((wi): WallBody => ({ P: wi.P, t: wi.w.shape === "rect" ? rectThickness(wi.w.points) : 0, holes: [] }));
  const halves: { x: Stretch; pts: Pt3[]; end: Pt3; lineId: string }[] = [];
  /** Punkt auf dem Stück; Leitungen mit Gefälle: Höhe an der Wand */
  const spot = (x: Stretch, pts: Pt3[], t = x.t): Pt3 => { const a = pts[x.seg], b = pts[x.seg + 1]; return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t }; };
  const inWall = (x: Stretch, pts: Pt3[]): boolean => {
    const wi = solid[x.wall], m = spot(x, pts);
    return m.z >= wi.z0 && m.z <= wi.z1 && !wi.ops.some((o) => m.z >= o!.z0 && m.z <= o!.z1 && pointInPolygon(m, o!.rect));
  };
  const pushWall = (x: Stretch, pts: Pt3[], lineId: string) => {
    const wi = solid[x.wall], m = spot(x, pts);
    // Bemaßung: Abstand zur nächsten Ecke der Wandseite, durch die die Leitung eintritt
    const e = nearestEdge(wi.P, spot(x, pts, Math.max(0, x.t - 1e-3)));
    let corner: Point | undefined, edgeDist: number | undefined;
    if (e) {
      const p0 = wi.P[e.i], p1 = wi.P[(e.i + 1) % wi.P.length];
      const d0 = Math.hypot(e.q.x - p0.x, e.q.y - p0.y), d1 = Math.hypot(e.q.x - p1.x, e.q.y - p1.y);
      corner = d0 <= d1 ? p0 : p1;
      edgeDist = Math.min(d0, d1);
    }
    push({ kind: "wand", ...m, lineId, elementId: wi.w.id, floorZ: wi.z0, corner, edgeDist });
  };
  if (solid.length) for (const run of runs) {
    const { through, half } = passesOf(bodies, run.points, (x) => inWall(x, run.points));
    for (const x of through) pushWall(x, run.points, run.line.id);
    for (const x of half) halves.push({ x, pts: run.points, end: run.points[x.nIn ? run.points.length - 1 : 0], lineId: run.line.id });
  }
  // Zwei Leitungen treffen sich mitten in der Wand: zusammen ein Durchbruch
  halves.forEach((a, i) => {
    const b = halves.slice(i + 1).find((q) => q.x.wall === a.x.wall && q.lineId !== a.lineId && Math.hypot(q.end.x - a.end.x, q.end.y - a.end.y) < 25 && halvesCross(a.x, q.x));
    if (b) pushWall(a.x, a.pts, a.lineId);
  });
  // senkrechte Stücke (Fortsetzung auf einer anderen Ebene) durch Decken
  for (const e of page.elements) {
    const r = riserOf(page, e);
    if (!r) continue;
    const run = runs.find((x) => x.line.id === e.id);
    const z0 = Math.min(r.fromLevel.height, r.toLevel.height), z1 = Math.max(r.fromLevel.height, r.toLevel.height);
    const p = run?.points[0] ?? { ...r.point, z: 0 };
    for (const c of ceilings) {
      const lv = levelOfElement(page, c);
      const t = c.thickness ?? 0;
      const c0 = lv.height, c1 = lv.height + t;
      if (c1 < z0 || c0 > z1) continue;
      if (!pointInPolygon(p, outlineOf(c))) continue;
      push({ kind: "decke", x: p.x, y: p.y, z: Math.min(Math.max(lv.height + t / 2, z0), z1), lineId: e.id, elementId: c.id });
      for (const x of riders) if (x.route.risers.some((q) => q.id === e.id)) push({ kind: "decke", x: p.x, y: p.y, z: Math.min(Math.max(lv.height + t / 2, z0), z1), lineId: x.line.id, elementId: c.id });
    }
  }
  // Leitung geht ins Geschoss darüber: durch die Decke
  for (const run of runs) for (const [a, b] of [run.floor ? run.points : [], run.line.floors?.start && run.riser ? [run.riser[1], run.riser[0]] : []] as Pt3[][]) if (a && b) for (const c of ceilings) {
    const z = levelOfElement(page, c).height, t = c.thickness ?? 0;
    if (z + t >= a.z && z <= b.z && pointInPolygon(a, outlineOf(c))) push({ kind: "decke", x: a.x, y: a.y, z: z + t / 2, lineId: run.line.id, elementId: c.id });
  }
  return out;
}

/** Durchbrüche einer Wand aus dem Kamera-Aufmaß, soweit sie noch in der Wand liegen (die Wand kann verschoben sein) */
export const autoHoles = (w: Wall) => { const P = outlineOf(w); return (w.auto?.holes ?? []).filter((q) => pointInPolygon(q, P)); };

/** Gibt es auf dem Blatt Gebäudeelemente? */
export const hasWalls = (page: PlanPage) => page.elements.some((e) => e.type === "wall");
export const hasCeilings = (page: PlanPage) => page.elements.some((e) => e.type === "ceiling");
export const isBuilding = (e: PlanElement): e is Wall | Opening | Ceiling => e.type === "wall" || e.type === "opening" || e.type === "ceiling";

/** Decken-Ebenen des Blatts (unterste zuerst). */
export const ceilingLevels = (page: PlanPage) => levelsOf(page).filter((l) => l.ceiling);
