/**
 * Wände von Möbeln unterscheiden (Grundriss-Erkennung). Reine Geometrie.
 *
 * Die Bilderkennung liefert gerade, dicke Stücke. Das können Wände sein, aber auch Schränke, Sofas, Betten, Stufen oder
 * dick gezeichnete Umrisse. Wände erkennt man nicht am einzelnen Stück, sondern am Zusammenhang:
 * - Wände bilden ein Netz: Ihre Enden stoßen an andere Wände oder an eine Tür bzw. ein Fenster.
 * - Ein Haus kommt mit wenigen Wandstärken aus. Möbel haben andere.
 * - Möbel stehen frei im Raum oder dicht vor einer Wand (parallel, kürzer).
 * - Eine leere Lücke zwischen zwei Möbeln ist keine Tür.
 */

export interface NetOpening { kind: "door" | "window"; a: number; b: number; sure: boolean; arc?: boolean; gate?: boolean }
export interface NetWall<O extends NetOpening> { a: number; b: number; y0: number; y1: number; vertical: boolean; openings: O[] }

interface Piece<O extends NetOpening> {
  wall: NetWall<O>;
  /** Reihenfolge im Wandzug */
  k: number;
  a: number; b: number; y0: number; y1: number; v: boolean;
  t: number; len: number;
  /** Öffnung davor / dahinter (Kennung des Nachbarstücks) */
  prev: { p: number; o: O } | null;
  next: { p: number; o: O } | null;
  /** quer anstoßende Stücke am Anfang / Ende / mittendrin */
  atA: number[]; atB: number[]; mid: number[];
  on: boolean;
}
export interface NetResult<O extends NetOpening> { walls: NetWall<O>[]; score: number }

/** Raster zum schnellen Finden von Nachbarn (statt jeder mit jedem) */
class Grid {
  private cells = new Map<number, number[]>();
  private size: number;
  constructor(size: number) { this.size = size; }
  private each(x0: number, y0: number, x1: number, y1: number, f: (k: number) => void): void {
    const s = this.size;
    for (let y = Math.floor(y0 / s); y <= Math.floor(y1 / s); y++) for (let x = Math.floor(x0 / s); x <= Math.floor(x1 / s); x++) f(y * 65536 + x);
  }
  add(id: number, x0: number, y0: number, x1: number, y1: number): void {
    this.each(x0, y0, x1, y1, (k) => { const c = this.cells.get(k); if (c) c.push(id); else this.cells.set(k, [id]); });
  }
  near(x0: number, y0: number, x1: number, y1: number): Set<number> {
    const out = new Set<number>();
    this.each(x0, y0, x1, y1, (k) => { for (const i of this.cells.get(k) ?? []) out.add(i); });
    return out;
  }
}

const like = (a: number, b: number, tol: number) => Math.abs(a - b) <= Math.max(tol, 0.16 * Math.max(a, b));

export function wallNet<O extends NetOpening>(R: NetWall<O>[], s: number): NetResult<O> {
  const P: Piece<O>[] = [];
  for (const wall of R) {
    const ops = [...wall.openings].sort((p, q) => p.a - q.a);
    let a = wall.a, prev: Piece<O>["prev"] = null;
    for (let k = 0; k <= ops.length; k++) {
      const b = k < ops.length ? ops[k].a : wall.b, i = P.length;
      const p: Piece<O> = { wall, k, a, b, y0: wall.y0, y1: wall.y1, v: wall.vertical, t: wall.y1 - wall.y0, len: Math.max(0, b - a), prev, next: null, atA: [], atB: [], mid: [], on: true };
      P.push(p);
      if (prev) P[prev.p].next = { p: i, o: prev.o };
      if (k < ops.length) { prev = { p: i, o: ops[k] }; a = ops[k].b; }
    }
  }
  if (!P.length) return { walls: [], score: 0 };
  const box = (p: Piece<O>) => (p.v ? [p.y0, p.a, p.y1, p.b] : [p.a, p.y0, p.b, p.y1]) as [number, number, number, number];
  const grid = new Grid(1500 / s), tol = Math.max(2, 45 / s);
  P.forEach((p, i) => grid.add(i, ...box(p)));
  const around = (p: Piece<O>, m: number) => { const [x0, y0, x1, y1] = box(p); return grid.near(x0 - m, y0 - m, x1 + m, y1 + m); };

  // Stützen in den Ecken einer Halle lassen das Wandende etwas über die querende Wand hinausstehen
  const span = (lo: (b: number[]) => number, hi: (b: number[]) => number) => { let a = Infinity, b = -Infinity; for (const p of P) { const q = box(p); a = Math.min(a, lo(q)); b = Math.max(b, hi(q)); } return (b - a) * s; };
  const over = Math.max(span((b) => b[0], (b) => b[2]), span((b) => b[1], (b) => b[3])) > 25_000 ? Math.max(tol, 160 / s) : 0;
  // Stöße: Ein Ende liegt an oder in einem quer laufenden Stück
  P.forEach((p, i) => {
    const c = (p.y0 + p.y1) / 2;
    for (const j of around(p, tol * 2)) {
      const q = P[j];
      if (q.v === p.v || q.a - tol > c || q.b + tol < c) continue;
      // q läuft quer: q.y0..q.y1 liegt auf der Längsachse von p
      const n = tol;
      if (Math.abs(p.a - q.y0) <= n || Math.abs(p.a - q.y1) <= n || (p.a >= q.y0 - over && p.a <= q.y1)) { p.atA.push(j); if (!q.mid.includes(i)) q.mid.push(i); }
      else if (Math.abs(p.b - q.y0) <= n || Math.abs(p.b - q.y1) <= n || (p.b >= q.y0 && p.b <= q.y1 + over)) { p.atB.push(j); if (!q.mid.includes(i)) q.mid.push(i); }
    }
  });

  /** Stücke in Außenwänden und deren Stärken (Fenster zählen nur in so dicken Wänden, sonst täuschen Möbel welche vor) */
  const outer = new Set<number>();
  let outerT: number[] = [];
  const alive = (ids: number[]) => ids.some((j) => P[j].on);
  /** Wandzug von hier nach vorn/hinten bis zur nächsten querenden Wand oder Tür verfolgen */
  const anchored = (p: Piece<O>, end: "a" | "b"): boolean => {
    for (let q = p; ;) {
      if (alive(end === "a" ? q.atA : q.atB) || alive(q.mid)) return true;
      const l = end === "a" ? q.prev : q.next;
      if (!l || !P[l.p].on || !l.o.sure) return false;
      if (l.o.arc) return true;
      q = P[l.p];
    }
  };
  const sure = (p: Piece<O>, l: NonNullable<Piece<O>["prev"]>) => l.o.sure && (l.o.kind === "door" || outer.has(l.p) || outer.has(P.indexOf(p))
    || (outerT.some((t) => like(t, p.t, 1.2)) && anchored(p, l === p.prev ? "b" : "a") && anchored(P[l.p], l === p.prev ? "a" : "b")));
  /** Ende hält: andere Wand quer oder sichere Tür bzw. Fenster, dahinter geht es weiter */
  const held = (p: Piece<O>, end: "a" | "b") => {
    const l = end === "a" ? p.prev : p.next;
    return alive(end === "a" ? p.atA : p.atB) || (!!l && sure(p, l) && P[l.p].on);
  };
  /** leere Lücke: zählt nur, wenn das Gegenstück selbst fest im Netz sitzt */
  const gap = (p: Piece<O>, end: "a" | "b") => {
    const l = end === "a" ? p.prev : p.next;
    if (!l || sure(p, l) || !P[l.p].on) return false;
    return held(P[l.p], end);
  };

  /** zusammenhängende Netze (über Lücken ohne Türbogen hinweg hängt noch nichts zusammen) */
  const nets = (): number[][] => {
    const seen = new Set<number>(), out: number[][] = [];
    P.forEach((p0, i0) => {
      if (!p0.on || seen.has(i0)) return;
      const g = [i0];
      seen.add(i0);
      for (let n = 0; n < g.length; n++) {
        const p = P[g[n]];
        for (const j of [...p.atA, ...p.atB, ...p.mid, ...[p.prev, p.next].flatMap((l) => (l && l.o.sure && (l.o.arc || l.o.kind === "window") ? [l.p] : []))]) if (P[j].on && !seen.has(j)) { seen.add(j); g.push(j); }
      }
      out.push(g);
    });
    return out;
  };
  const total = (g: number[]) => g.reduce((n, i) => n + P[i].len, 0);
  const bounds = (g: number[]) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const i of g) { const b = box(P[i]); x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]); } return { x0, y0, x1, y1 }; };

  /** Außenwände: Auf einer Seite kommt bis zum Blattrand (fast) nichts mehr */
  const hull = () => {
    outer.clear();
    const live = P.map((p, i) => ({ p, i, b: box(p) })).filter((q) => q.p.on);
    // auch Türen und Fenster zwischen zwei Stücken verstellen den Blick nach draußen
    const block = [...live.map((q) => ({ i: q.i, b: q.b })), ...live.filter((q) => q.p.next && P[q.p.next.p].on).map(({ p }) => ({ i: -1, b: box({ ...p, a: p.b, b: P[p.next!.p].a }) }))];
    // nach Streifen sortiert, damit nicht jedes Stück mit jedem verglichen wird
    const S = 2000 / s, strips = [new Map<number, typeof block>(), new Map<number, typeof block>()];
    for (const q of block) for (const d of [0, 1]) for (let k = Math.floor((q.b[d] - 1) / S); k <= Math.floor((q.b[d + 2] + 1) / S); k++) { const l = strips[d].get(k); if (l) l.push(q); else strips[d].set(k, [q]); }
    for (const { p, i, b } of live) {
      const n = 9, free = [0, 0];
      const c = p.v ? [b[0], b[2]] : [b[1], b[3]];
      for (let k = 0; k < n; k++) {
        const m = p.a + ((k + 0.5) / n) * p.len, hit = [false, false];
        for (const q of strips[p.v ? 1 : 0].get(Math.floor(m / S)) ?? []) {
          if (q.i === i) continue;
          const [lo, hi, u0, u1] = p.v ? [q.b[1], q.b[3], q.b[0], q.b[2]] : [q.b[0], q.b[2], q.b[1], q.b[3]];
          if (m < lo || m > hi) continue;
          if (u0 < c[0] - tol) hit[0] = true;
          if (u1 > c[1] + tol) hit[1] = true;
        }
        if (!hit[0]) free[0]++;
        if (!hit[1]) free[1]++;
      }
      if (Math.max(...free) >= n * 0.6) outer.add(i);
    }
    outerT = [];
    for (const i of [...outer].sort((p, q) => P[q].len - P[p].len)) if (P[i].len * s >= 1000 && !outerT.some((t) => like(t, P[i].t, 1.2))) outerT.push(P[i].t);
  };
  /** Sichere Tür in diesem Wandzug (Fenster zählen nur in Außenwänden, innen täuschen Möbel leicht welche vor) */
  const proof = (p: Piece<O>) => outer.has(P.indexOf(p)) || [p.prev, p.next].some((l) => l && l.o.arc && (l.o.b - l.o.a) * s >= 580 && P[l.p].on && Math.max(p.len, P[l.p].len) * s >= 500);
  /** Wandstärken dieses Hauses: von Außenwänden und Wänden mit Tür abgelesen, je Stärke die Länge */
  let common: number[] = [];
  const thickness = () => {
    const bins: { t: number; len: number }[] = [];
    // innen ist keine Wand dicker als die dickste Außenwand (sonst: Küchenzeile, Schrank)
    const most = Math.max(0, ...P.filter((q, i) => q.on && outer.has(i)).map((q) => q.t)) * 1.1;
    for (const p of P.filter((q, i) => q.on && proof(q) && (outer.has(i) || q.t <= most)).sort((q, r) => r.len - q.len)) {
      const b = bins.find((x) => like(x.t, p.t, 1.2));
      if (b) b.len += p.len; else bins.push({ t: p.t, len: p.len });
    }
    if (!P.some((p, i) => p.on && !outer.has(i) && proof(p))) {
      // Plan ohne Türbögen: lange, schlanke Stücke, die von einer Wand abgehen
      for (const p of P.filter((q, i) => q.on && !outer.has(i) && q.t <= most && q.t * s >= 70 && q.len * s >= 1200 && q.len >= q.t * 8 && (alive(q.atA) || alive(q.atB))).sort((q, r) => r.len - q.len)) {
        const b = bins.find((x) => like(x.t, p.t, 1.2));
        if (b) b.len += p.len; else bins.push({ t: p.t, len: p.len });
      }
    }
    const all = bins.reduce((n, b) => n + b.len, 0);
    common = bins.filter((b) => b.len >= (b.t * s < 80 ? all * 0.12 : Math.min(all * 0.04, 2400 / s)) && b.len * s >= 1000).map((b) => b.t);
  };
  const usual = (p: Piece<O>) => common.some((t) => like(t, p.t, 1.2));
  /** andere Stärke, aber glaubhaft: zwischen dünnster und dickster Wand, lang und an beiden Enden angeschlossen */
  const plausible = (p: Piece<O>) => p.t >= Math.min(...common) * 0.85 && p.t <= Math.max(...common) * 1.15 && p.len * s >= 1500 && p.len >= p.t * 5 && alive(p.atA) && alive(p.atB);

  /** Länge ohne Öffnungen */
  const body = (w: NetWall<O>) => w.openings.reduce((n, o) => n - (o.b - o.a), w.b - w.a);
  /** dicht vor einer längeren Wand, parallel dazu: Schrank, Sofa, Küchenzeile */
  const leaning = (p: Piece<O>): boolean => {
    for (const j of around(p, 160 / s)) {
      const q = P[j];
      if (!q.on || q === p || q.v !== p.v || q.wall === p.wall) continue;
      const g = Math.max(q.y0 - p.y1, p.y0 - q.y1);
      if (g > 130 / s || g < -Math.min(p.t, q.t) * 0.7) continue;
      const lo = Math.max(p.wall.a, q.wall.a), hi = Math.min(p.wall.b, q.wall.b);
      const pl = body(p.wall), ql = body(q.wall);
      if (hi - lo >= (p.wall.b - p.wall.a) * 0.6 && (pl < ql * 0.75 || (pl < ql && !usual(p) && usual(q)))) return true;
    }
    return false;
  };

  for (let round = 0; round < 12; round++) {
    let changed = false;
    const off = (p: Piece<O>) => { if (p.on) { p.on = false; changed = true; } };
    hull();
    thickness();
    // kleine Netze ohne sichere Verbindung zum Gebäude: freistehende Möbel
    const G = nets().map((g) => ({ g, len: total(g), ...bounds(g) })).sort((p, q) => q.len - p.len), main = G[0];
    if (!main) break;
    // Kern (Treppenhaus, WC) frei im Großraum: in beide Richtungen groß, mit Tür, überwiegend übliche Wandstärken
    const core = (n: (typeof G)[number]) => Math.min(n.x1 - n.x0, n.y1 - n.y0) * s >= 1500 && Math.max(n.x1 - n.x0, n.y1 - n.y0) * s >= 3200
      && n.g.some((i) => P[i].next?.o.arc && P[P[i].next!.p].on) && n.g.reduce((l, i) => l + (usual(P[i]) ? P[i].len : 0), 0) >= n.len * 0.7;
    for (const n of G.slice(1)) {
      const w = (n.x1 - n.x0) * s, h = (n.y1 - n.y0) * s, inside = n.x0 >= main.x0 && n.x1 <= main.x1 && n.y0 >= main.y0 && n.y1 <= main.y1;
      if (n.len >= main.len * 0.3 && Math.max(w, h) > 4000) continue;
      const free = n.g.length === 1 && usual(P[n.g[0]]) && P[n.g[0]].len * s >= 1200 && P[n.g[0]].len > P[n.g[0]].t * 5;
      const gaps = n.g.some((i) => [P[i].prev, P[i].next].some((l) => l && P[l.p].on && main.g.includes(l.p)));
      if (inside && (free || (gaps && n.g.every((i) => usual(P[i]))) || (Math.max(w, h) >= 3200 && n.g.every((i) => usual(P[i]))) || core(n))) continue;
      for (const i of n.g) off(P[i]);
    }
    for (const p of P) {
      if (!p.on) continue;
      const A = held(p, "a"), B = held(p, "b"), firm = (A || gap(p, "a") ? 1 : 0) + (B || gap(p, "b") ? 1 : 0), u = usual(p);
      // Rest eines Zuges, der nur in einer querenden Wand steckt
      const inCross = p.atA.some((j) => P[j].on && p.a >= P[j].y0 - tol && p.b <= P[j].y1 + tol) && ![p.prev, p.next].some((l) => l?.o.arc);
      if (inCross || leaning(p) || (!u && !outer.has(P.indexOf(p)) && !plausible(p))) off(p);
      else if (firm === 0 && !(u && p.len * s >= 1200 && p.len > p.t * 5)) off(p);
      else if (firm === 1 && !(u && p.len * s >= 300 && (p.len > p.t * 4 || !!p.prev || !!p.next))) off(p);
      else if (firm === 2 && !u && p.len < p.t * 2.5 && !p.prev && !p.next) off(p);
    }
    if (!changed) break;
  }

  // Züge neu zusammensetzen: über Öffnungen hinweg nur, wenn beide Seiten Wand sind
  const walls: NetWall<O>[] = [];
  let run: Piece<O>[] = [], score = 0;
  const flush = () => {
    if (run.length) {
      const l = run[run.length - 1];
      walls.push({ ...run[0].wall, a: run[0].a, b: l.b, openings: run.slice(0, -1).map((p) => p.next!.o) });
    }
    run = [];
  };
  P.forEach((p) => {
    if (!p.on) return flush();
    const l = run[run.length - 1];
    // breite leere Lücke: in der Außenwand ein Tor, innen ein offener Durchgang
    if (l && (!(l.wall === p.wall && l.k === p.k - 1) || (l.next?.o.gate && !l.next.o.sure && !(outer.has(P.indexOf(l)) && outer.has(P.indexOf(p)))))) flush();
    run.push(p);
    const firm = (held(p, "a") ? 1 : 0) + (held(p, "b") ? 1 : 0);
    // sehr dünne Striche sprechen kaum für Wände
    const solid = Math.max(0, Math.min(1, (p.t * s - 60) / 40));
    score += p.len * s * (firm === 2 ? solid : firm === 1 ? 0.2 * solid : -0.5) + (p.next && P[p.next.p].on ? (sure(p, p.next) ? 800 : -200) : 0) - 500;
  });
  flush();
  // im Zweifel die Lesart mit weniger Wänden
  return { walls, score: score - walls.length * 700 };
}
