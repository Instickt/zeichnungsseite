/** DXF-Grundrisse lesen: Linien maßstäblich unterlegen und aus parallelen Linien Wände, Türen und Fenster erkennen */
import DxfParser from "dxf-parser";
import { emptyHouse, newId, type House, type Storey } from "./model";
import type { Point } from "../viewport";
import { mergeLayers, named, placeWalls, type RawHole, type RawWall } from "./importWalls";
import { inRoom, level } from "./geo";
import type { ImportReport } from "./importIfc";

export interface Seg { a: Point; b: Point; layer: string }
export interface Arc { c: Point; r: number; a0: number; a1: number; layer: string }
export interface DxfPlan { segs: Seg[]; arcs: Arc[]; texts: { p: Point; t: string; layer: string }[]; /** angegebene Einheit in mm, 0 = unbekannt */ unit: number; /** beste Schätzung in mm */ guess: number; layers: { name: string; n: number }[] }
const UNIT: Record<number, number> = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 14: 100 };
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function readDxf(text: string): DxfPlan {
  if (/^AC10\d\d/.test(text.slice(0, 6))) throw new Error("Das ist eine DWG-Datei. Speichere sie im anderen Programm als DXF, dann klappt es hier.");
  if (/^AutoCAD Binary DXF/.test(text)) throw new Error("Das ist eine binäre DXF-Datei. Speichere sie bitte als DXF im Textformat (ASCII).");
  let d; try { d = new DxfParser().parseSync(text); } catch { throw new Error("Die DXF-Datei lässt sich nicht lesen. Speichere sie am besten im Format „DXF 2010“ oder „DXF R12“."); }
  if (!d) throw new Error("Die DXF-Datei ist leer."); const segs: Seg[] = [], arcs: Arc[] = [], texts: DxfPlan["texts"] = []; type Tf = (p: Point) => Point;
  const line = (P: Point[], layer: string) => { for (let i = 1; i < P.length; i++) if (dist(P[i - 1], P[i]) > 1e-9) segs.push({ a: P[i - 1], b: P[i], layer }); };
  const bow = (c: Point, r: number, a0: number, a1: number, tf: Tf, layer: string, r2 = r, turn = 0) => {
    let s = a1 - a0; while (s <= 1e-9) s += Math.PI * 2; const n = Math.max(3, Math.ceil(s / (Math.PI / 16))), P = Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (s * i) / n, x = Math.cos(a) * r, y = Math.sin(a) * r2; return tf({ x: c.x + x * Math.cos(turn) - y * Math.sin(turn), y: c.y + x * Math.sin(turn) + y * Math.cos(turn) }); });
    const C = tf(c); arcs.push({ c: C, r: dist(C, P[0]), a0: Math.atan2(P[0].y - C.y, P[0].x - C.x), a1: Math.atan2(P[n].y - C.y, P[n].x - C.x), layer }); for (let i = 1; i <= n; i++) segs.push({ a: P[i - 1], b: P[i], layer: `${layer}\u0000` });
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const walk = (E: any[], tf: Tf, depth: number, parent: string) => {
    for (const e of E ?? []) {
      if (e.visible === false || e.inPaperSpace || segs.length > 400000) continue; const layer: string = e.layer === "0" && parent ? parent : e.layer ?? "0", L = d!.tables?.layer?.layers?.[layer]; if (L && (L.visible === false || L.frozen)) continue;
      const mir = (e.extrusionDirectionZ ?? e.extrusionDirection?.z ?? 1) < 0, T: Tf = mir ? (p) => tf({ x: -p.x, y: p.y }) : tf;
      if (e.type === "INSERT") {
        const b = d!.blocks?.[e.name]; if (!b || depth > 6 || !e.position) continue; const o = b.position ?? { x: 0, y: 0 }, r = ((e.rotation ?? 0) * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r), sx = e.xScale ?? 1, sy = e.yScale ?? 1;
        for (let i = 0; i < Math.min(50, Math.max(1, e.columnCount ?? 1)); i++) for (let j = 0; j < Math.min(50, Math.max(1, e.rowCount ?? 1)); j++) walk(b.entities, (p) => { const x = (p.x - o.x) * sx + i * (e.columnSpacing ?? 0), y = (p.y - o.y) * sy + j * (e.rowSpacing ?? 0); return T({ x: e.position.x + x * c - y * s, y: e.position.y + x * s + y * c }); }, depth + 1, layer);
      } else if (e.type === "LINE" && e.vertices?.length > 1) line([T(e.vertices[0]), T(e.vertices[1])], layer);
      else if ((e.type === "LWPOLYLINE" || e.type === "POLYLINE") && e.vertices?.length) {
        const V = e.vertices, n = e.shape ? V.length : V.length - 1; for (let i = 0; i < n; i++) { const a = V[i], b = V[(i + 1) % V.length], g = a.bulge ?? 0; if (Math.abs(g) < 1e-6) { line([T(a), T(b)], layer); continue; }
          const w = 4 * Math.atan(g), l = dist(a, b), r = l / 2 / Math.sin(Math.abs(w) / 2); if (!(l > 1e-9)) continue; const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, h = Math.sqrt(Math.max(0, r * r - (l * l) / 4)) * (Math.abs(w) > Math.PI ? -1 : 1) * Math.sign(g), c = { x: m.x - ((b.y - a.y) / l) * h, y: m.y + ((b.x - a.x) / l) * h }, A = Math.atan2(a.y - c.y, a.x - c.x), B = Math.atan2(b.y - c.y, b.x - c.x); if (g > 0) bow(c, r, A, B, T, layer); else bow(c, r, B, A, T, layer); }
      } else if (e.type === "ARC" && e.center) bow(e.center, e.radius, e.startAngle, e.endAngle, T, layer);
      else if (e.type === "CIRCLE" && e.center) bow(e.center, e.radius, 0, Math.PI * 2, T, layer);
      else if (e.type === "ELLIPSE" && e.center && e.majorAxisEndPoint) { const r = Math.hypot(e.majorAxisEndPoint.x, e.majorAxisEndPoint.y); bow(e.center, r, e.startAngle ?? 0, e.endAngle ?? Math.PI * 2, T, layer, r * (e.axisRatio ?? 1), Math.atan2(e.majorAxisEndPoint.y, e.majorAxisEndPoint.x)); }
      else if (e.type === "SPLINE") { const P = e.fitPoints?.length ? e.fitPoints : e.controlPoints; if (P?.length > 1) line(P.map(T), layer); }
      else if ((e.type === "TEXT" || e.type === "MTEXT") && e.text) { const p = e.endPoint && (e.halign ?? 0) > 0 ? e.endPoint : e.startPoint ?? e.position; if (p) texts.push({ p: T(p), t: String(e.text).replace(/\\P/g, " ").replace(/\\[A-Za-z][^;\\]*;|[{}]/g, "").replace(/\\U\+([0-9A-F]{4})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16))).trim(), layer }); }
    }
  };
  walk(d.entities, (p) => ({ x: p.x, y: p.y }), 0, ""); if (!segs.length) throw new Error("In der DXF-Datei sind keine Linien, die sich lesen lassen.");
  const names = new Map<string, number>(); for (const s of segs) { const l = s.layer.replace("\u0000", ""); names.set(l, (names.get(l) ?? 0) + 1); }
  const unit = UNIT[Number(d.header?.["$INSUNITS"] ?? 0)] ?? 0, X = segs.map((s) => s.a.x).sort((a, b) => a - b), Y = segs.map((s) => s.a.y).sort((a, b) => a - b), at = (v: number[], q: number) => v[Math.floor((v.length - 1) * q)], size = Math.max(at(X, 0.98) - at(X, 0.02), at(Y, 0.98) - at(Y, 0.02)), fits = (k: number) => size * k > 2500 && size * k < 1e6, guess = unit && fits(unit) ? unit : size < 250 ? 1000 : size < 2500 ? 10 : 1;
  return { segs, arcs, texts, unit, guess, layers: [...names].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n) };
}

const WALLISH = /wand|wänd|waend|wall|mauer|tragend|rohbau/i, NOT = /text|bema|maß|mass|dim|möbel|moebel|einricht|furn|sanit|trepp|stair|dach|roof|achs|axis|raster|grid|hatch|schraff|leitung|elektro|außen|aussen|defpoints|rahmen|pflanz|anschlag/i;
/** Layer mit den Wänden, sonst alle außer Möbel, Maße, Text … */
export function wallLayers(p: DxfPlan): Set<string> { const L = p.layers.map((l) => l.name), W = L.filter((l) => WALLISH.test(l) && !/text|bema|dim|hatch|schraff/i.test(l)); return new Set(W.length ? W : L.filter((l) => !NOT.test(l))); }
/** Layernamen wie „EG_WAND“ oder „1.OG Wände“ sagen das Geschoss */
const LEVELS: [RegExp, number, string][] = [[/^(kg|ug|keller|untergesch)/i, -1, "Kellergeschoss"], [/^(eg|erdg)/i, 0, "Erdgeschoss"], [/^(\d+)[._ ]*(og|oberg)/i, 1, "Obergeschoss"], [/^og[._ ]?(\d+)/i, 1, "Obergeschoss"], [/^(og|oberg)/i, 1, "Obergeschoss"], [/^(dg|dachg)/i, 90, "Dachgeschoss"]];
const floorOf = (l: string): { z: number; name: string } | null => { for (const [re, z, name] of LEVELS) { const m = re.exec(l); if (m) { const n = Number(m[1]); return name === "Obergeschoss" && n > 0 ? { z: n, name: `${n}. Obergeschoss` } : { z, name }; } } return null; };

interface Band { s0: number; s1: number; o0: number; o1: number }
/** Wände aus parallelen Linienpaaren, in mm */
export function findWalls(segs: Seg[], arcs: Arc[], all: Seg[], mixed = false): RawWall[] {
  const groups = new Map<number, Seg[]>(); for (const s of segs) { if (s.layer.endsWith("\u0000")) continue; const l = dist(s.a, s.b); if (l < 15) continue; let a = (Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x) * 180) / Math.PI; a = ((a % 180) + 180) % 180; const k = Math.round(a * 2) % 360; groups.set(k, [...(groups.get(k) ?? []), s]); }
  const done = new Set<number>(); let found: Found[] = [];
  for (const [k] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
    if (done.has(k)) continue; done.add(k); const S = [...groups.get(k)!]; for (const n of [(k + 1) % 360, (k + 359) % 360]) if (groups.has(n) && !done.has(n)) { done.add(n); S.push(...groups.get(n)!); }
    const w = (k * Math.PI) / 360, u = { x: Math.cos(w), y: Math.sin(w) }, n = { x: -u.y, y: u.x }, loc = (p: Point) => ({ s: p.x * u.x + p.y * u.y, o: p.x * n.x + p.y * n.y });
    /* gleiche Fluchten zusammenfassen */
    const L = S.map((s) => { const a = loc(s.a), b = loc(s.b); return { s0: Math.min(a.s, b.s), s1: Math.max(a.s, b.s), o: (a.o + b.o) / 2 }; }).sort((a, b) => a.o - b.o || a.s0 - b.s0), rows: { o: number; iv: [number, number][] }[] = [];
    for (const l of L) { const r = rows[rows.length - 1]; if (r && l.o - r.o < 6) r.iv.push([l.s0, l.s1]); else rows.push({ o: l.o, iv: [[l.s0, l.s1]] }); }
    for (const r of rows) { r.iv.sort((a, b) => a[0] - b[0]); const m: [number, number][] = []; for (const [a, b] of r.iv) { const z = m[m.length - 1]; if (z && a <= z[1] + 12) z[1] = Math.max(z[1], b); else m.push([a, b]); } r.iv = m; }
    /* Bänder zwischen Nachbarlinien */
    let bands: Band[] = [];
    rows.forEach((r, i) => { for (const [a, b] of r.iv) { let free: [number, number][] = [[a, b]]; for (let j = i + 1; j < rows.length && free.length; j++) { const d = rows[j].o - r.o; if (d > 620) break; const rest: [number, number][] = []; for (const [p, q] of free) { let c = p; for (const [e, f] of rows[j].iv) { const lo = Math.max(c, e), hi = Math.min(q, f); if (hi - lo < 12) continue; if (d > 8) bands.push({ s0: lo, s1: hi, o0: r.o, o1: rows[j].o }); if (lo - c > 12) rest.push([c, lo]); c = hi; } if (q - c > 12) rest.push([c, q]); } free = rest; } } });
    /* Schichten nebeneinander gehören zusammen; Treppen und Schraffuren fallen dabei heraus */
    for (let again = !mixed, guard = 0; again && guard < 12; guard++) { again = false; bands.sort((a, b) => a.o0 - b.o0); const next: Band[] = []; for (const b of bands) { const h = next.find((q) => Math.abs(q.o1 - b.o0) < 6 && Math.min(q.s1, b.s1) - Math.max(q.s0, b.s0) > 0.8 * Math.max(q.s1 - q.s0, b.s1 - b.s0)); if (h) { h.o1 = b.o1; h.s0 = Math.min(h.s0, b.s0); h.s1 = Math.max(h.s1, b.s1); again = true; } else next.push({ ...b }); } bands = next; }
    bands = bands.filter((b) => b.o1 - b.o0 >= 55 && b.o1 - b.o0 <= 620); const solid = (b: Band) => b.s1 - b.s0 >= Math.max(150, (b.o1 - b.o0) * 0.6);
    /* in Laufrichtung verbinden, Lücken werden Türen, Fenster oder Durchgänge; kurze Pfeiler zählen nur dazwischen mit */
    bands.sort((a, b) => a.s0 - b.s0); const used = new Set<Band>();
    for (const b0 of bands) {
      if (used.has(b0)) continue; let end = b0.s1, real = solid(b0); const mine = [b0], o = (b0.o0 + b0.o1) / 2, t = b0.o1 - b0.o0, H: Gap[] = [];
      for (;;) {
        const nx = bands.filter((q) => !used.has(q) && !mine.includes(q) && Math.abs((q.o0 + q.o1) / 2 - o) < 25 && Math.abs(q.o1 - q.o0 - t) < 40 && q.s0 > end - 50 && q.s0 - end < 6200).sort((a, b) => a.s0 - b.s0)[0]; if (!nx) break; const gap = nx.s0 - end;
        if (gap > 60) { const g = look(u, n, o, t, end, nx.s0); if (!g && (gap > 3200 || (gap > 620 && (!solid(nx) || !real)))) break; if (g || gap > 620) H.push(g ?? { m: (nx.s0 + end) / 2, w: gap, kind: "durchgang" }); }
        mine.push(nx); if (solid(nx)) real = true; end = Math.max(end, nx.s1);
      }
      if (!real || end - b0.s0 < 250) continue; for (const q of mine) used.add(q); found.push({ u, n, o, t, s0: b0.s0, s1: end, H });
    }
  }
  /** Was ist in dieser Lücke? Türbogen, Glaslinien oder nichts Eindeutiges */
  function look(u: Point, n: Point, o: number, t: number, s0: number, s1: number): Gap | null {
    const gap = s1 - s0, m = (s0 + s1) / 2, loc = (p: Point) => ({ s: p.x * u.x + p.y * u.y, o: p.x * n.x + p.y * n.y }), P = { x: u.x * m + n.x * o, y: u.y * m + n.y * o }; if (gap < 380) return null;
    const near = all.filter((s) => Math.abs(s.a.x - P.x) < gap * 1.6 + t && Math.abs(s.a.y - P.y) < gap * 1.6 + t || Math.abs(s.b.x - P.x) < gap && Math.abs(s.b.y - P.y) < gap);
    const L = near.filter((s) => { const p = loc(s.a), q = loc(s.b), len = Math.abs(p.s - q.s); return Math.abs(p.o - q.o) < 8 && Math.abs((p.o + q.o) / 2 - o) < t / 2 + 40 && len > gap * 0.55 && len < gap * 1.4 && Math.abs((p.s + q.s) / 2 - m) < gap * 0.3; }); const glass = L.some((s) => Math.abs((loc(s.a).o + loc(s.b).o) / 2 - o) < t / 2 - 12); if (glass) return { m, w: gap, kind: "fenster" };
    if (gap > 520 && gap < 2700 && (swung(near, loc, s0, s1, o, t) || arcs.some((a) => a.r > 450 && a.r < 1600 && Math.abs(a.r - gap) < Math.max(220, gap * 0.62) && dist(a.c, P) < gap / 2 + t + 160 && Math.abs(Math.abs(turnOf(a)) - Math.PI / 2) < 0.9))) return { m, w: gap, kind: "tuer" }; if (!L.length) return null;
    /* Glas liegt in der Wandmitte; nur die beiden Wandkanten allein sind ein Tor oder Durchgang */
    return { m, w: gap, kind: gap > 2200 ? "tor" : "durchgang" };
  }
  if (mixed) found = onlyWalls(found);
  /* Öffnung direkt an der Ecke: bis zur nächsten Querwand weiterführen */
  const pt = (f: Found, s: number): Point => ({ x: f.u.x * s + f.n.x * f.o, y: f.u.y * s + f.n.y * f.o });
  for (const f of found) for (const dir of [-1, 1]) {
    const e = dir < 0 ? f.s0 : f.s1, E = pt(f, e); let face = Infinity, axis = 0;
    for (const g of found) { if (g === f) continue; const c = (f.u.x * g.n.x + f.u.y * g.n.y) * dir; if (Math.abs(c) < 0.5) continue; const d0 = g.o - (E.x * g.n.x + E.y * g.n.y), k = d0 / c, q = { x: E.x + f.u.x * dir * k, y: E.y + f.u.y * dir * k }, s = q.x * g.u.x + q.y * g.u.y; if (s < g.s0 - f.t - 700 || s > g.s1 + f.t + 700) continue; const near = k - g.t / 2 / Math.abs(c); if (k > -g.t && near < face) { face = near; axis = k; } }
    if (face < 380 || face > 5600) continue; const g = dir > 0 ? look(f.u, f.n, f.o, f.t, e, e + face) : look(f.u, f.n, f.o, f.t, e - face, e); if (!g) continue; f.H.push(g); if (dir < 0) f.s0 = e - axis; else f.s1 = e + axis;
  }
  /* Laibungen und Ecken, die schon in einer längeren Wand liegen */
  const covered = (f: Found) => { const L = f.s1 - f.s0; return [0.1, 0.3, 0.5, 0.7, 0.9].every((q) => { const p = pt(f, f.s0 + L * q); return found.some((g) => { if (g === f || g.s1 - g.s0 <= L) return false; const s = p.x * g.u.x + p.y * g.u.y, o = p.x * g.n.x + p.y * g.n.y; return Math.abs(o - g.o) < g.t / 2 + 5 && s > g.s0 - f.t - 10 && s < g.s1 + f.t + 10; }); }); };
  return found.filter((f) => !covered(f)).map((f) => ({ a: pt(f, f.s0), b: pt(f, f.s1), t: f.t, holes: f.H.map((q) => ({ s: q.m - f.s0, w: q.w, kind: q.kind, h: q.kind === "fenster" ? 1260 : q.kind === "tor" ? 2500 : 2130, sill: q.kind === "fenster" ? 900 : 0 })) }));
}
interface Gap { m: number; w: number; kind: RawHole["kind"] }
interface Found { u: Point; n: Point; o: number; t: number; s0: number; s1: number; H: Gap[] }
/** Alles auf einem Layer: Möbel und Treppen aussortieren. Wände haben wiederkehrende Dicken und hängen zusammen */
function onlyWalls(F: Found[]): Found[] {
  const len = (f: Found) => f.s1 - f.s0, at = (f: Found, s: number): Point => ({ x: f.u.x * s + f.n.x * f.o, y: f.u.y * s + f.n.y * f.o }), on = (g: Found, p: Point, r: number) => { const s = p.x * g.u.x + p.y * g.u.y; return Math.abs(p.x * g.n.x + p.y * g.n.y - g.o) < g.t / 2 + r && s > g.s0 - r && s < g.s1 + r; };
  const same = (a: Found, b: Found) => Math.abs(a.t - b.t) < 6, W = (f: Found) => F.reduce((s, g) => s + (same(f, g) && len(g) > g.t * 3 ? len(g) : 0), 0), top = Math.max(...F.map(W), 1); let L = F.filter((f) => len(f) > Math.max(500, f.t * 1.8) && W(f) > 0.14 * top && f.t <= 520);
  for (let k = 0; k < 4; k++) { const n = L.length; L = L.filter((f) => { const e = [f.s0, f.s1].filter((s) => L.some((g) => g !== f && Math.abs(g.u.x * f.u.y - g.u.y * f.u.x) > 0.3 && on(g, at(f, s), f.t / 2 + 120))).length; return e > 1 || len(f) > 2500 || (e && len(f) > 1200); }); if (L.length === n) break; }
  const seen = new Set<Found>(), parts: Found[][] = []; for (const f of L) { if (seen.has(f)) continue; const P = [f]; seen.add(f); for (const p of P) for (const g of L) if (!seen.has(g) && ([p.s0, p.s1].some((s) => on(g, at(p, s), p.t / 2 + 120)) || [g.s0, g.s1].some((s) => on(p, at(g, s), g.t / 2 + 120)))) { seen.add(g); P.push(g); } parts.push(P); }
  const size = (P: Found[]) => P.reduce((s, f) => s + len(f), 0), big = Math.max(0, ...parts.map(size)); return parts.filter((P) => size(P) > 0.3 * big).flat();
}
/** Türanschlag: mehrere Punkte außerhalb der Wand liegen im Abstand der Türbreite um eine der beiden Laibungen */
function swung(all: Seg[], loc: (p: Point) => { s: number; o: number }, s0: number, s1: number, o: number, t: number): boolean {
  const g = s1 - s0, hits = [0, 0, 0, 0].map(() => new Set<number>()); for (const s of all) { const p = loc(s.a); if (p.s < s0 - 80 || p.s > s1 + 80) continue; const off = Math.abs(p.o - o) - t / 2; if (off < 0.12 * g || off > 1.15 * g) continue; [g, g, g / 2, g / 2].forEach((r, i) => { const x = Math.abs(p.s - (i % 2 ? s1 : s0)); if ([0, t / 2, t].some((e) => Math.abs(Math.hypot(x, off + e) - r) < r * 0.07)) hits[i].add(Math.round((Math.atan2(off, x) * 18) / Math.PI)); }); }
  return hits.some((h) => h.size >= 4);
}
const turnOf = (a: Arc): number => { let d = a.a1 - a.a0; while (d <= 0) d += Math.PI * 2; return d > Math.PI ? d - Math.PI * 2 : d; };

export interface DxfChoice { k: number; layers: Set<string>; walls: boolean }
/** Gebäude aus dem Plan; ohne Wände entsteht nur die Vorlage zum Abpausen (die legt das Fenster darunter) */
export function fromDxf(p: DxfPlan, c: DxfChoice, file = ""): ImportReport & { shift: Point; floors: { id: string; test: (layer: string) => boolean }[] } {
  const k = c.k, mm = (q: Point): Point => ({ x: q.x * k, y: q.y * k }), pick = p.segs.filter((s) => c.layers.has(s.layer.replace("\u0000", ""))), base = pick.length ? pick : p.segs, xs = base.map((s) => s.a.x * k).sort((a, b) => a - b), ys = base.map((s) => s.a.y * k).sort((a, b) => a - b), mid = (v: number[]) => Math.round((v[Math.floor(v.length * 0.02)] + v[Math.floor((v.length - 1) * 0.98)]) / 2), cx = mid(xs), cy = mid(ys), far = Math.max(Math.abs(cx), Math.abs(cy)) > 1e5, shift = far ? { x: cx, y: cy } : { x: 0, y: 0 }, mv = (q: Point): Point => { const z = mm(q); return { x: z.x - shift.x, y: z.y - shift.y }; };
  const h: House = emptyHouse(); h.meta.name = file.replace(/\.dxf$/i, "").slice(0, 80); const F = new Map<string, { z: number; name: string }>(); for (const l of c.layers) { const f = floorOf(l); if (f) F.set(f.name, f); }
  const lev = F.size > 1 ? [...F.values()].sort((a, b) => a.z - b.z) : [{ z: 0, name: [...F.values()][0]?.name ?? "Erdgeschoss" }]; h.storeys = lev.map((f): Storey => ({ id: newId("g"), name: f.name, h: 2800, slab: 250 })); h.ground = h.storeys[Math.max(0, lev.findIndex((f) => f.z === 0))].id;
  const floors = h.storeys.map((s, i) => ({ id: s.id, test: (l: string) => lev.length < 2 || floorOf(l)?.name === lev[i].name })); let nw = 0, no = 0, nr = 0;
  if (c.walls) for (const f of floors) {
    const on = (l: string) => f.test(l.replace("\u0000", "")), m = (s: Seg): Seg => ({ a: mv(s.a), b: mv(s.b), layer: s.layer }), all = p.segs.filter((s) => on(s.layer)).map(m), W = findWalls(all.filter((s) => c.layers.has(s.layer.replace("\u0000", ""))), p.arcs.filter((a) => on(a.layer)).map((a) => ({ ...a, c: mv(a.c), r: a.r * k })), all, !p.layers.some((l) => WALLISH.test(l.name))), r = placeWalls(h, f.id, mergeLayers(W)); nw += r.walls.length; no += r.openings;
    const R = level(h, f.id).rooms; for (const t of p.texts) { if (!on(t.layer) || /\d[.,]\d|m²|^\W*\d+\W*$/.test(t.t) || t.t.length < 2 || t.t.length > 40) continue; const q = mv(t.p), z = R.find((r) => inRoom(r, q)); if (z && !h.rooms.some((x) => x.storey === f.id && inRoom(z, x.at))) { h.rooms.push({ id: newId("z"), storey: f.id, at: { x: Math.round(q.x), y: Math.round(q.y) }, name: t.t, ...named(t.t) }); nr++; } }
  }
  const rooms = h.storeys.reduce((s, q) => s + level(h, q.id).rooms.length, 0), some = (L: { label: string; n: number }[]) => L.filter((x) => x.n > 0);
  return { house: h, name: h.meta.name, shift, floors, notes: c.walls ? ["Eine DXF-Datei hat keine Höhen. Geschosshöhe 2,80 m, Türen und Brüstungen sind Annahmen."] : [], got: some([{ label: "Geschosse", n: h.storeys.length }, { label: "Wände", n: nw }, { label: "Türen und Fenster", n: no }, { label: "Räume", n: rooms }]), left: [] };
}
/** Linien eines Geschosses als Bild zum Unterlegen */
export function dxfSvg(p: DxfPlan, k: number, shift: Point, test: (layer: string) => boolean, px = 2400, strong?: Set<string>): { svg: string; x: number; y: number; k: number; w: number; h: number } | null {
  const S = p.segs.filter((s) => test(s.layer.replace("\u0000", ""))); if (!S.length) return null; const X = S.flatMap((s) => [s.a.x, s.b.x]).sort((a, b) => a - b), Y = S.flatMap((s) => [s.a.y, s.b.y]).sort((a, b) => a - b), q = (v: number[], f: number) => v[Math[f > 0.5 ? "ceil" : "floor"]((v.length - 1) * f)], ex = (q(X, 0.99) - q(X, 0.01)) * 0.25, ey = (q(Y, 0.99) - q(Y, 0.01)) * 0.25, x0 = Math.max(X[0], q(X, 0.01) - ex), x1 = Math.min(X[X.length - 1], q(X, 0.99) + ex), y0 = Math.max(Y[0], q(Y, 0.01) - ey), y1 = Math.min(Y[Y.length - 1], q(Y, 0.99) + ey), W = Math.max(x1 - x0, 1e-6) * 1.04, H = Math.max(y1 - y0, 1e-6) * 1.04, ox = (x0 + x1) / 2 - W / 2, oy = (y0 + y1) / 2 + H / 2, f = px / Math.max(W, H), w = Math.max(1, Math.round(W * f)), h = Math.max(1, Math.round(H * f)), r = (v: number) => Math.round(v * 10) / 10;
  const path = (L: Seg[]) => L.map((s) => `M${r((s.a.x - ox) * f)} ${r((oy - s.a.y) * f)}L${r((s.b.x - ox) * f)} ${r((oy - s.b.y) * f)}`).join(""), on = strong ? S.filter((s) => strong.has(s.layer.replace("\u0000", ""))) : S, off = strong ? S.filter((s) => !strong.has(s.layer.replace("\u0000", ""))) : [], lw = Math.max(1, px / 900);
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="#fff"/><path d="${path(off)}" stroke="#b9c2c8" stroke-width="${lw}" fill="none"/><path d="${path(on)}" stroke="#1f2a30" stroke-width="${lw * (strong ? 1.8 : 1)}" fill="none"/></svg>`, x: ox * k - shift.x, y: oy * k - shift.y, k: k / f, w, h };
}
