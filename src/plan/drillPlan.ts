/**
 * Bohrplan: für jeden Wanddurchbruch die Maße, die man an der Wand wirklich anreißen kann, von beiden Seiten.
 * Gemessen wird bis zur sichtbaren Ecke (dort, wo die nächste Wand anstößt), nicht bis zum Ende der gezeichneten Wand.
 * Reine Geometrie in mm, keine geschätzten Werte: Was im Plan fehlt, bleibt leer.
 */
import type { Point } from "../viewport";
import { nearestEdge, openingGeo, openingSize, outlineOf, type PassThrough } from "./building";
import { levelOfElement } from "./levels";
import type { Opening, PlanPage, Wall } from "./model";
import { numberedPasses, passSizes } from "./netDraw";
import { lineRuns, type LineRun, type Pt3 } from "./runs3d";

type Numbered = PassThrough & { no: number };
/** Tür oder Fenster in der Wandansicht: Abstand zum Loch entlang der Wand (links negativ) */
export interface SideOpening { kind: "door" | "window"; from: number; to: number; sill: number; height: number; /** Größe nicht eingetragen: nur Anschauung */ rough: boolean }
export interface WallSide {
  /** „innen“/„außen“ nur, wenn der Plan es hergibt, sonst A und B */
  name: string;
  /** Abstand von der Lochmitte zur sichtbaren linken und rechten Ecke; null = Ecke nicht im Plan */
  left: number; right: number;
  openings: SideOpening[];
  /** Blickrichtung auf die Wand (Einheitsvektor im Plan) */
  look: Point;
  /** Lochmitte auf dieser Wandseite: dort, wo die Leitung durch die Fläche geht */
  at: Point;
  /** Mitte über Fußboden; null = bei der Leitung ist keine Höhe eingetragen */
  height: number | null;
  /** warum keine Höhe: nicht eingetragen, oder der Bezug (z. B. „Unterkante Kanal“) ist nicht die Mitte */
  open: "leer" | "bezug" | null;
}
export interface Drill { no: number; key: string; pass: Numbered; wall: Wall; thickness: number; wallHeight: number; /** so weit liegen die Löcher beider Seiten auseinander (Leitung geht schräg durch), sonst 0 */ slant: number; sides: [WallSide, WallSide]; lines: { lineId: string; text: string }[]; /** eingetragener Bohrer */ bit: number | null }

const IN = 4;
/** Schnittstellen einer Geraden (Punkt o, Richtung u) mit einem Vieleck als Strecken [von, bis] auf der Geraden */
function spans(o: Point, u: Point, P: Point[]): [number, number][] {
  const ts: number[] = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    const da = (a.x - o.x) * -u.y + (a.y - o.y) * u.x, db = (b.x - o.x) * -u.y + (b.y - o.y) * u.x;
    if ((da > 0) === (db > 0)) continue;
    const k = da / (da - db);
    ts.push((a.x + (b.x - a.x) * k - o.x) * u.x + (a.y + (b.y - a.y) * k - o.y) * u.y);
  }
  ts.sort((x, y) => x - y);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < ts.length; i += 2) out.push([ts[i], ts[i + 1]]);
  return out;
}

/** Wie weit reicht die sichtbare Wandfläche von `at` aus nach beiden Seiten? u = nach rechts, n = zum Betrachter */
function reach(at: Point, u: Point, n: Point, all: Point[][]): { left: number; right: number } | null {
  // knapp hinter der Fläche: dort ist Mauer (auch über zwei aneinanderstoßende Wände hinweg)
  const back = { x: at.x - n.x * IN, y: at.y - n.y * IN }, front = { x: at.x + n.x * IN, y: at.y + n.y * IN };
  const solid = all.flatMap((P) => spans(back, u, P)).sort((a, b) => a[0] - b[0]);
  let l = 0, r = 0, hit = false;
  const merged: [number, number][] = [];
  for (const s of solid) { const m = merged[merged.length - 1]; if (m && s[0] <= m[1] + 5) m[1] = Math.max(m[1], s[1]); else merged.push([...s]); }
  for (const s of merged) if (s[0] <= 0.5 && s[1] >= -0.5) { l = -s[0]; r = s[1]; hit = true; }
  if (!hit) return null;
  // vor der Fläche: eine anstoßende Wand ist die Ecke, die man sieht
  for (const [a, b] of all.flatMap((P) => spans(front, u, P))) {
    if (a > 0 && a < r) r = a;
    if (b < 0 && -b < l) l = -b;
  }
  return { left: l, right: r };
}

/** Steht vor dieser Seite irgendwann wieder eine Wand? Dann liegt sie im Haus. */
function enclosed(at: Point, n: Point, all: Point[][]): boolean {
  const o = { x: at.x + n.x * IN, y: at.y + n.y * IN };
  return all.some((P) => spans(o, n, P).some(([, b]) => b > 0));
}

/** Stelle auf einer Wandfläche; open = warum dort keine Höhe der Mitte bekannt ist */
type Hit = Pt3 & { open: WallSide["open"] };
/** Gilt die eingetragene Höhe für die Mitte? Rohr: ohne Angabe ja. Kanal: nur wenn es dabeisteht, üblich ist dort die Unterkante. */
const openHeight = (l: LineRun["line"]): WallSide["open"] => {
  const h = l.heights, ref = h.reference.trim();
  if (h.start === null && h.end === null) return "leer";
  return /achse|mitte/i.test(ref) || (l.type === "pipe" && !ref) ? null : "bezug";
};
/** Von der Lochmitte aus der Leitung nach, bis sie durch eine der beiden Wandflächen geht. t0/t1 = Lage der Flächen entlang n */
function faces(p: PassThrough, n: Point, t0: number, t1: number, runs: LineRun[]): { t0: Hit; t1: Hit } | null {
  const dist = (q: Point) => (q.x - p.x) * n.x + (q.y - p.y) * n.y, far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  // auf der gemeinsamen Strecke liegt die Leitung neben einer anderen, dann gelten deren Höhen
  const state = (r: LineRun) => openHeight(r.shared ?? r.line), known = (r: LineRun) => state(r) !== "leer";
  let run: LineRun | null = null, seg = 0, best = 5;
  for (const r of runs) if (r.line.id === p.lineId) for (let i = 0; i + 1 < r.points.length; i++) {
    const a = r.points[i], b = r.points[i + 1], L = far(a, b);
    const k = L > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (L * L))) : 0;
    const d = Math.hypot(a.x + (b.x - a.x) * k - p.x, a.y + (b.y - a.y) * k - p.y, L > 0 ? a.z + (b.z - a.z) * k - p.z : 0);
    if (d < best) { best = d; seg = i; run = r; }
  }
  if (!run) return null;
  const own = run, first = known(own);
  const cross = (from: Pt3, way: Pt3[], open: WallSide["open"]): { t: 0 | 1; q: Hit } | null => {
    let a = from;
    for (const b of way) {
      const da = dist(a), db = dist(b);
      for (const t of [0, 1] as const) {
        const lim = t ? t1 : t0;
        if (t ? db >= lim && da < lim : db <= lim && da > lim) { const k = (lim - da) / (db - da); return { t, q: { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, open } }; }
      }
      a = b;
    }
    return null;
  };
  const walk = (way: Pt3[]): { t: 0 | 1; q: Hit }[] => {
    const hit = cross({ x: p.x, y: p.y, z: p.z }, way, state(own));
    if (hit) return [hit];
    // Die Leitung endet in der Wand: weiter mit der, die dort anschließt. Sind beide Höhen eingetragen, müssen sie zusammenpassen.
    const end = way[way.length - 1];
    return runs.filter((x) => x.line.id !== own.line.id).flatMap((x) => [x.points, [...x.points].reverse()].flatMap((P) => {
      const h = far(P[0], end) < 25 && (!first || !known(x) || Math.abs(P[0].z - end.z) < 25) ? cross(end, P, state(x)) : null;
      return h ? [h] : [];
    }));
  };
  const P = own.points, back = walk(P.slice(0, seg + 1).reverse());
  for (const f of walk(P.slice(seg + 1))) for (const b of back) if (f.t !== b.t) return f.t ? { t1: f.q, t0: b.q } : { t0: f.q, t1: b.q };
  return null;
}

/** Liegt die Stelle auf einer Kante der Wand, die in Richtung u läuft? Bei schief gezeichneten Wänden sind die Seiten nicht parallel. */
const onFace = (P: Point[], q: Point, u: Point): boolean => P.some((a, i) => {
  const b = P[(i + 1) % P.length], L = Math.hypot(b.x - a.x, b.y - a.y);
  if (L < 1) return false;
  const v = { x: (b.x - a.x) / L, y: (b.y - a.y) / L }, t = (q.x - a.x) * v.x + (q.y - a.y) * v.y;
  return Math.abs(v.x * u.y - v.y * u.x) < 0.003 && t > -2 && t < L + 2 && Math.abs((q.x - a.x) * v.y - (q.y - a.y) * v.x) < 2;
});

export const drillKey = (p: PassThrough): string => `${p.elementId}|${p.lineId}`;

/** Bohrer eintragen oder löschen. Alte Einträge derselben Leitung, zu denen kein Loch mehr gehört, fallen weg. */
export function setDrillBit(page: PlanPage, d: Drill, mm: number | null): void {
  const keys = new Set(drills(page).list.map((x) => x.key)), own = drillKey(d.pass);
  const m = Object.fromEntries(Object.entries(page.drillBits ?? {}).filter(([k]) => keys.has(k) || (k !== own && !k.startsWith(`${own}|`))));
  if (mm) m[d.key] = mm; else delete m[d.key];
  if (Object.keys(m).length) page.drillBits = m; else delete page.drillBits;
}

export function drills(page: PlanPage): { list: Drill[]; /** Löcher ohne verlässliche Maße: Kamera-Aufmaß, runde Wände, Decken */ skipped: { no: number; why: string }[] } {
  const list: Drill[] = [], skipped: { no: number; why: string }[] = [];
  const runs = lineRuns(page), passes = numberedPasses(page);
  for (const p of passes) {
    if (p.kind === "decke") { skipped.push({ no: p.no, why: "Deckendurchbruch: bitte im Grundriss anreißen" }); continue; }
    const wall = page.elements.find((e): e is Wall => e.id === p.elementId && e.type === "wall");
    if (!wall || !wall.height) continue;
    if (wall.auto) { skipped.push({ no: p.no, why: "Wand aus der Kamera, ihre Länge ist nicht gemessen" }); continue; }
    if (wall.shape === "round") { skipped.push({ no: p.no, why: "runde Wand" }); continue; }
    const floor = levelOfElement(page, wall).height, P = outlineOf(wall);
    const near = page.elements.filter((x): x is Wall => x.type === "wall" && !x.auto && !!x.height && levelOfElement(page, x).height <= p.z && levelOfElement(page, x).height + x.height >= p.z);
    const all = near.map(outlineOf);
    // Türen und Fenster der ganzen sichtbaren Wand, auch wenn sie aus mehreren Stücken gezeichnet ist
    const ops = near.flatMap((o, i) => page.elements.flatMap((x) => (x.type === "opening" && x.wallId === o.id ? [{ o: x as Opening, wall: o, Q: all[i], up: levelOfElement(page, o).height - floor }] : [])));
    /** Maße quer zu einer Wandrichtung; null = die Leitung geht dort nicht von Fläche zu Fläche */
    const measure = (nn: Point): { a: WallSide; b: WallSide; thickness: number } | null => {
      // Wanddicke an dieser Stelle, senkrecht zur Fläche
      const own = spans(p, nn, P).find(([a, b]) => a <= 1 && b >= -1);
      if (!own) return null;
      // Wand aus mehreren Schalen: bis zu den Flächen, an die man wirklich herankommt
      const layers = all.flatMap((Q) => spans(p, nn, Q));
      for (let more = true; more;) { more = false; for (const [a, b] of layers) if (a <= own[1] + 1 && b >= own[0] - 1 && (a < own[0] - 0.01 || b > own[1] + 0.01)) { own[0] = Math.min(own[0], a); own[1] = Math.max(own[1], b); more = true; } }
      // schräg durch die Wand: Jede Seite hat ihre eigene Stelle, nicht die Mitte der Wand gerade nach vorne geschoben
      const hit = faces(p, nn, own[0], own[1], runs);
      if (!hit) return null;
      const make = (n: Point, at3: Hit): WallSide | null => {
        const at = { x: at3.x, y: at3.y }, u = { x: -n.y, y: n.x }, r = all.some((Q) => onFace(Q, at, u)) ? reach(at, u, n, all) : null;
        if (!r) return null;
        const openings = ops.flatMap(({ o, wall: w, Q, up }): SideOpening[] => {
          const g = openingGeo(o, w), s = openingSize(o);
          if (!g) return [];
          const c = (g.at.x - at.x) * u.x + (g.at.y - at.y) * u.y;
          // nur was in dieser Fläche liegt
          if (c < -r.left || c > r.right || !onFace(Q, { x: at.x + u.x * c, y: at.y + u.y * c }, u)) return [];
          return [{ kind: o.kind, from: c - g.width / 2, to: c + g.width / 2, sill: s.sill + up, height: s.height, rough: s.placeholder }];
        }).sort((a, b) => a.from - b.from);
        return { name: "", ...r, openings, look: { x: -n.x, y: -n.y }, at, /* ohne eingetragene Höhe liegt die Leitung im Plan auf dem Fußboden: kein Maß zum Bohren */ height: at3.open ? null : at3.z - floor, open: at3.open };
      };
      const a = make(nn, hit.t1), b = make({ x: -nn.x, y: -nn.y }, hit.t0);
      return a && b ? { a, b, thickness: own[1] - own[0] } : null;
    };
    // nächste Kante zuerst; dicht am freien Wandende ist das die Stirnseite, dann zählt die nächste Richtung
    const dirs: { n: Point; dist: number }[] = [];
    P.forEach((q, i) => { const e = nearestEdge([q, P[(i + 1) % P.length]], p); if (e) dirs.push({ n: e.n, dist: e.dist }); });
    dirs.sort((x, y) => x.dist - y.dist);
    let got: ReturnType<typeof measure> = null;
    for (const d of dirs) if ((got = measure(d.n))) break;
    if (!got) { skipped.push({ no: p.no, why: "Leitung geht nicht gerade von Wandseite zu Wandseite, oder die Seiten sind nicht parallel" }); continue; }
    const { a, b } = got, n = { x: -a.look.x, y: -a.look.y };
    if ([a, b].some((s) => s.height !== null && (s.height < 0 || s.height > wall.height!))) { skipped.push({ no: p.no, why: "Leitung liegt an einer Wandseite über oder unter der Wand" }); continue; }
    const ia = enclosed(a.at, { x: -a.look.x, y: -a.look.y }, all), ib = enclosed(b.at, { x: -b.look.x, y: -b.look.y }, all);
    if (ia !== ib) { a.name = ia ? "Von innen" : "Von außen"; b.name = ib ? "Von innen" : "Von außen"; }
    else { a.name = "Seite A"; b.name = "Seite B"; }
    // Dieselbe Leitung geht mehrmals durch dieselbe Wand: Der Bohrer hängt an der Stelle, nicht an der Reihenfolge.
    // Wird die Leitung verschoben, bleibt das Feld leer, statt den Bohrer des Nachbarlochs zu zeigen.
    const many = passes.filter((q) => q.kind === p.kind && drillKey(q) === drillKey(p)).length > 1, key = drillKey(p) + (many ? `|${Math.round(p.x)}|${Math.round(p.y)}|${Math.round(p.z)}` : "");
    const off = Math.abs((a.at.x - b.at.x) * -n.y + (a.at.y - b.at.y) * n.x);
    list.push({ no: p.no, key, pass: p, wall, thickness: got.thickness, wallHeight: wall.height, slant: off < 5 ? 0 : off, sides: ia || !ib ? [a, b] : [b, a], lines: passSizes(page, p), bit: page.drillBits?.[key] ?? null });
  }
  return { list, skipped };
}

/* ---------- Zeichnung: ein Satz Striche für Bildschirm und PDF ---------- */
export type Ink = { k: "line"; a: Point; b: Point; w: number; c: string; dash?: boolean } | { k: "rect"; x: number; y: number; w: number; h: number; fill: string | null; stroke: string | null; dash?: boolean } | { k: "circle"; x: number; y: number; r: number; fill: string | null; stroke: string; sw: number } | { k: "text"; x: number; y: number; t: string; size: number; c: string; bold?: boolean; align: "center" | "left" | "right" };

/** Wandansicht auf eine Fläche w × h (gleiche Einheit wie die Rückgabe, y nach unten) */
export function elevation(d: Drill, s: WallSide, w: number, h: number, len: (mm: number) => string): Ink[] {
  const out: Ink[] = [], f = w / 100, m = { l: 9 * f, r: 9 * f, t: 6 * f, b: 13 * f }, W = s.left + s.right;
  const k = Math.min((w - m.l - m.r) / W, (h - m.t - m.b) / d.wallHeight), x0 = (w - W * k) / 2, y0 = m.t + d.wallHeight * k;
  const X = (v: number) => x0 + (s.left + v) * k, Y = (v: number) => y0 - v * k;
  const dim = "#0d47a1", red = "#c62828", ts = 3.1 * f;
  const line = (a: Point, b: Point, c = dim, sw = 0.25 * f, dash = false) => out.push({ k: "line", a, b, w: sw, c, dash });
  const text = (x: number, y: number, t: string, c = dim, size = ts, align: "center" | "left" | "right" = "center", bold = true) => out.push({ k: "text", x, y, t, size, c, bold, align });
  out.push({ k: "rect", x: X(-s.left), y: Y(d.wallHeight), w: W * k, h: d.wallHeight * k, fill: "#eceff1", stroke: "#455a64" });
  line({ x: X(-s.left) - 4 * f, y: y0 }, { x: X(s.right) + 4 * f, y: y0 }, "#263238", 0.7 * f);
  for (const o of s.openings) {
    const a = Math.max(o.from, -s.left), b = Math.min(o.to, s.right);
    if (b - a < 1) continue;
    out.push({ k: "rect", x: X(a), y: Y(o.sill + o.height), w: (b - a) * k, h: o.height * k, fill: "#ffffff", stroke: "#78909c", dash: o.rough });
    if ((b - a) * k > 11 * f) text((X(a) + X(b)) / 2, Y(o.sill + o.height / 2) + ts / 3, o.kind === "door" ? "Tür" : "Fenster", "#607d8b", ts * 0.85, "center", false);
  }
  const hx = X(0), hy = Y(s.height ?? d.wallHeight / 2), r = Math.max(1.5 * f, ((d.bit ?? 0) / 2) * k), tick = 1.1 * f;
  const arrows = (a: Point, b: Point, t: string, vertical: boolean) => {
    line(a, b);
    for (const q of [a, b]) line({ x: q.x - tick, y: q.y + tick }, { x: q.x + tick, y: q.y - tick }, dim, 0.45 * f);
    if (vertical) {
      const tw = t.length * ts * 0.58;
      out.push({ k: "rect", x: a.x + 0.9 * f, y: (a.y + b.y) / 2 - ts * 0.75, w: tw + 1.4 * f, h: ts * 1.45, fill: "#ffffff", stroke: null });
      text(a.x + 1.6 * f, (a.y + b.y) / 2 + ts / 3, t, dim, ts, "left");
    } else {
      // kurzes Maß: Zahl daneben statt über den Strichen
      const wide = Math.abs(b.x - a.x) > t.length * ts * 0.58, mid = (a.x + b.x) / 2;
      if (wide) text(mid, a.y - 1.1 * f, t); else text(mid, a.y + ts + 0.8 * f, t);
    }
  };
  const yd = y0 + 7 * f;
  for (const x of [X(-s.left), hx, X(s.right)]) line({ x, y: x === hx ? hy + r : y0 }, { x, y: yd + 1.6 * f }, x === hx ? red : dim, 0.2 * f, true);
  arrows({ x: X(-s.left), y: yd }, { x: hx, y: yd }, len(s.left), false);
  arrows({ x: hx, y: yd }, { x: X(s.right), y: yd }, len(s.right), false);
  const side = s.right * k > 17 * f ? 1 : -1, xv = hx + side * (side > 0 ? 5 * f : 15 * f);
  if (s.height === null) {
    // nur die Lage links/rechts ist bekannt
    line({ x: hx, y: Y(d.wallHeight) }, { x: hx, y: y0 }, red, 0.4 * f, true);
    out.push({ k: "rect", x: hx - 11 * f, y: hy - 3.4 * f, w: 22 * f, h: 5.4 * f, fill: "#ffffff", stroke: red });
    text(hx, hy + 0.4 * f, "Höhe offen", red);
    text(hx, Y(d.wallHeight) - 1.4 * f, `WD ${d.no}`, red, ts * 1.1);
    return out;
  }
  line({ x: hx, y: hy }, { x: xv + (side > 0 ? 1.5 : -1.5) * f, y: hy }, red, 0.2 * f, true);
  arrows({ x: xv, y: hy }, { x: xv, y: y0 }, len(s.height), true);
  out.push({ k: "circle", x: hx, y: hy, r, fill: "#ffffff", stroke: red, sw: 0.6 * f });
  line({ x: hx - r - 1.2 * f, y: hy }, { x: hx + r + 1.2 * f, y: hy }, red, 0.25 * f);
  line({ x: hx, y: hy - r - 1.2 * f }, { x: hx, y: hy + r + 1.2 * f }, red, 0.25 * f);
  text(hx, hy - r - 2 * f, `WD ${d.no}`, red, ts * 1.1);
  return out;
}

/** kleiner Grundriss mit Pfeil: Von wo schaut man auf die Wand? */
export function keyPlan(page: PlanPage, d: Drill, s: WallSide, w: number, h: number): Ink[] {
  const walls = page.elements.filter((x): x is Wall => x.type === "wall" && !x.auto && levelOfElement(page, x).id === levelOfElement(page, d.wall).id).map((x) => ({ x, P: outlineOf(x) }));
  const all = walls.flatMap((x) => x.P), xs = all.map((p) => p.x), ys = all.map((p) => p.y), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), e = Math.max(...ys);
  const pad = w * 0.18, k = Math.min((w - 2 * pad) / Math.max(1, b - a), (h - 2 * pad) / Math.max(1, e - c)), T = (p: Point) => ({ x: w / 2 + (p.x - (a + b) / 2) * k, y: h / 2 - (p.y - (c + e) / 2) * k });
  const out: Ink[] = [];
  for (const { x, P } of walls) P.forEach((p, i) => out.push({ k: "line", a: T(p), b: T(P[(i + 1) % P.length]), w: w * (x.id === d.wall.id ? 0.022 : 0.01), c: x.id === d.wall.id ? "#263238" : "#90a4ae" }));
  const q = T(s.at), v = { x: s.look.x, y: -s.look.y }, L = w * 0.17, from = { x: q.x - v.x * L, y: q.y - v.y * L }, tip = { x: q.x - v.x * w * 0.02, y: q.y - v.y * w * 0.02 };
  out.push({ k: "line", a: from, b: tip, w: w * 0.028, c: "#c62828" });
  for (const z of [1, -1]) out.push({ k: "line", a: tip, b: { x: tip.x - v.x * w * 0.06 + -v.y * z * w * 0.045, y: tip.y - v.y * w * 0.06 + v.x * z * w * 0.045 }, w: w * 0.028, c: "#c62828" });
  return out;
}
