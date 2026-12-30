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
  /** Lochmitte auf dieser Wandseite */
  at: Point;
}
export interface Drill { no: number; key: string; pass: Numbered; wall: Wall; thickness: number; wallHeight: number; /** Mitte über Fußboden; null = bei der Leitung ist keine Höhe eingetragen */ height: number | null; sides: [WallSide, WallSide]; lines: { lineId: string; text: string }[]; /** eingetragener Bohrer */ bit: number | null }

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

export const drillKey = (p: PassThrough): string => `${p.elementId}|${p.lineId}`;

export function drills(page: PlanPage): { list: Drill[]; /** Löcher ohne verlässliche Maße: Kamera-Aufmaß, runde Wände, Decken */ skipped: { no: number; why: string }[] } {
  const list: Drill[] = [], skipped: { no: number; why: string }[] = [];
  for (const p of numberedPasses(page)) {
    if (p.kind === "decke") { skipped.push({ no: p.no, why: "Deckendurchbruch: bitte im Grundriss anreißen" }); continue; }
    const wall = page.elements.find((e): e is Wall => e.id === p.elementId && e.type === "wall");
    if (!wall || !wall.height) continue;
    if (wall.auto) { skipped.push({ no: p.no, why: "Wand aus der Kamera, ihre Länge ist nicht gemessen" }); continue; }
    if (wall.shape === "round") { skipped.push({ no: p.no, why: "runde Wand" }); continue; }
    const floor = levelOfElement(page, wall).height, P = outlineOf(wall), e = nearestEdge(P, p);
    if (!e) continue;
    const near = page.elements.filter((x): x is Wall => x.type === "wall" && !x.auto && !!x.height && levelOfElement(page, x).height <= p.z && levelOfElement(page, x).height + x.height >= p.z);
    const all = near.map(outlineOf);
    // Wanddicke an dieser Stelle, senkrecht zur Fläche
    const own = spans(p, e.n, P).find(([a, b]) => a <= 1 && b >= -1);
    if (!own) continue;
    const ops = page.elements.filter((x): x is Opening => x.type === "opening" && x.wallId === wall.id);
    const make = (n: Point, t: number): WallSide | null => {
      const at = { x: p.x + n.x * t, y: p.y + n.y * t }, u = { x: -n.y, y: n.x }, r = reach(at, u, n, all);
      if (!r) return null;
      const openings = ops.flatMap((o): SideOpening[] => {
        const g = openingGeo(o, wall), s = openingSize(o);
        if (!g) return [];
        const c = (g.at.x - at.x) * u.x + (g.at.y - at.y) * u.y;
        return [{ kind: o.kind, from: c - g.width / 2, to: c + g.width / 2, sill: s.sill, height: s.height, rough: s.placeholder }];
      }).sort((a, b) => a.from - b.from);
      return { name: "", ...r, openings, look: { x: -n.x, y: -n.y }, at };
    };
    const a = make(e.n, own[1]), b = make({ x: -e.n.x, y: -e.n.y }, -own[0]);
    if (!a || !b) { skipped.push({ no: p.no, why: "Wandseite nicht eindeutig" }); continue; }
    const ia = enclosed(a.at, { x: -a.look.x, y: -a.look.y }, all), ib = enclosed(b.at, { x: -b.look.x, y: -b.look.y }, all);
    if (ia !== ib) { a.name = ia ? "Von innen" : "Von außen"; b.name = ib ? "Von innen" : "Von außen"; }
    else { a.name = "Seite A"; b.name = "Seite B"; }
    // Leitung ohne eingetragene Höhe liegt im Plan auf dem Fußboden: Das ist kein Maß zum Bohren
    const line = page.elements.find((x) => x.id === p.lineId), hs = line && (line.type === "pipe" || line.type === "duct") ? line.heights : null;
    const open = p.z - floor < 60 && (!hs || (hs.start === null && hs.end === null));
    // dieselbe Leitung geht zweimal durch dieselbe Wand: jede Stelle hat ihren eigenen Bohrer
    const again = list.filter((d) => drillKey(d.pass) === drillKey(p)).length, key = drillKey(p) + (again ? `|${again + 1}` : "");
    list.push({ no: p.no, key, pass: p, wall, thickness: own[1] - own[0], wallHeight: wall.height, height: open ? null : p.z - floor, sides: ia || !ib ? [a, b] : [b, a], lines: passSizes(page, p), bit: page.drillBits?.[key] ?? null });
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
  const hx = X(0), hy = Y(d.height ?? d.wallHeight / 2), r = Math.max(1.5 * f, ((d.bit ?? 0) / 2) * k), tick = 1.1 * f;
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
  if (d.height === null) {
    // nur die Lage links/rechts ist bekannt
    line({ x: hx, y: Y(d.wallHeight) }, { x: hx, y: y0 }, red, 0.4 * f, true);
    out.push({ k: "rect", x: hx - 11 * f, y: hy - 3.4 * f, w: 22 * f, h: 5.4 * f, fill: "#ffffff", stroke: red });
    text(hx, hy + 0.4 * f, "Höhe offen", red);
    text(hx, Y(d.wallHeight) - 1.4 * f, `WD ${d.no}`, red, ts * 1.1);
    return out;
  }
  line({ x: hx, y: hy }, { x: xv + (side > 0 ? 1.5 : -1.5) * f, y: hy }, red, 0.2 * f, true);
  arrows({ x: xv, y: hy }, { x: xv, y: y0 }, len(d.height), true);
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
