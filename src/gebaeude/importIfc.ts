/** IFC lesen (IFC2x3 und IFC4, das Austauschformat der Architekturprogramme) und als bearbeitbares Gebäude aufbauen */
import { emptyHouse, newId, storeyOf, type House, type RoofKind, type Storey } from "./model";
import type { Point } from "../viewport";
import { mergeLayers, named, placeWalls, type RawHole, type RawWall } from "./importWalls";
import { fitRoof, newItem } from "./ops";
import { inRoom, level } from "./geo";
import { CATALOG } from "./catalog";

export interface ImportReport { house: House; name: string; got: { label: string; n: number }[]; left: { label: string; n: number }[]; notes: string[] }
type V3 = [number, number, number];
type Arg = null | number | string | Ref | Enum | Typed | Arg[];
class Ref { id: number; constructor(id: number) { this.id = id; } }
class Enum { v: string; constructor(v: string) { this.v = v; } }
class Typed { t: string; a: Arg[]; constructor(t: string, a: Arg[]) { this.t = t; this.a = a; } }
interface Ent { id: number; t: string; a: Arg[] }
interface Mat { o: V3; x: V3; y: V3; z: V3 }

/* ---------- Datei zerlegen ---------- */
export const ifcDecode = (s: string): string => s.replace(/\\X2\\([0-9A-F]+)\\X0\\/gi, (_, h: string) => (h.match(/.{4}/g) ?? []).map((c) => String.fromCharCode(parseInt(c, 16))).join("")).replace(/\\X\\([0-9A-F]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16))).replace(/\\S\\(.)/g, (_, c: string) => String.fromCharCode(c.charCodeAt(0) + 128)).replace(/\\P[A-I]\\/g, "").replace(/\\\\/g, "\\");
export class Step {
  raw = new Map<number, string>(); byType = new Map<string, number[]>(); private seen = new Map<number, Ent>();
  constructor(text: string) {
    if (!/ISO-10303-21/i.test(text.slice(0, 4000))) throw new Error("Das ist keine IFC-Datei, die sich lesen lässt. Bitte als IFC (STEP, Endung .ifc) exportieren.");
    let i = text.indexOf("DATA;"); if (i < 0) throw new Error("Die IFC-Datei ist unvollständig."); i += 5; const n = text.length;
    while (i < n) {
      while (i < n && text.charCodeAt(i) !== 35) { if (text.startsWith("ENDSEC", i)) return; if (text.startsWith("/*", i)) { const e = text.indexOf("*/", i); i = e < 0 ? n : e + 1; } i++; }
      const st = i; let q = false; while (i < n) { const c = text.charCodeAt(i); if (c === 39) q = !q; else if (c === 59 && !q) break; i++; }
      const line = text.slice(st, i), m = /^#(\d+)\s*=\s*([A-Za-z0-9_]+)\s*/.exec(line); i++; if (!m) continue;
      const id = +m[1], t = m[2].toUpperCase(); this.raw.set(id, line.slice(m[0].length)); const l = this.byType.get(t); if (l) l.push(id); else this.byType.set(t, [id]); this.kind.set(id, t);
    }
  }
  private kind = new Map<number, string>();
  typeOf(id: number): string { return this.kind.get(id) ?? ""; }
  get(r: Arg | number | undefined): Ent | null {
    const id = r instanceof Ref ? r.id : typeof r === "number" ? r : NaN, c = this.seen.get(id); if (c) return c; const s = this.raw.get(id); if (s === undefined) return null;
    const e = { id, t: this.typeOf(id), a: parseArgs(s) }; this.seen.set(id, e); return e;
  }
  all(...t: string[]): Ent[] { return t.flatMap((k) => (this.byType.get(k) ?? []).map((i) => this.get(i)!)); }
}
function parseArgs(s: string): Arg[] {
  let i = 0; const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  const list = (): Arg[] => { const o: Arg[] = []; i++; for (;;) { ws(); if (i >= s.length) return o; if (s[i] === ")") { i++; return o; } if (s[i] === ",") { i++; continue; } o.push(val()); } };
  const val = (): Arg => {
    ws(); const c = s[i];
    if (c === "(") return list(); if (c === "$" || c === "*") { i++; return null; }
    if (c === "'") { let o = ""; i++; for (;;) { const e = s.indexOf("'", i); if (e < 0) { i = s.length; break; } o += s.slice(i, e); i = e + 1; if (s[i] === "'") { o += "'"; i++; } else break; } return ifcDecode(o); }
    if (c === '"') { const e = s.indexOf('"', i + 1), o = s.slice(i + 1, e); i = e < 0 ? s.length : e + 1; return o; }
    if (c === "#") { const m = /^#(\d+)/.exec(s.slice(i, i + 16)); i += m ? m[0].length : 1; return m ? new Ref(+m[1]) : null; }
    if (c === ".") { const e = s.indexOf(".", i + 1), o = s.slice(i + 1, e); i = e < 0 ? s.length : e + 1; return new Enum(o.toUpperCase()); }
    let j = i; while (j < s.length && !/[,()\s]/.test(s[j])) j++; const w = s.slice(i, j); if (j === i) { i++; return null; } i = j; ws(); if (s[i] === "(" && /^[A-Za-z]/.test(w)) return new Typed(w.toUpperCase(), list()); const v = Number(w); return Number.isFinite(v) ? v : null;
  };
  ws(); return s[i] === "(" ? list() : [];
}

/* ---------- Rechnen ---------- */
const ID: Mat = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const vec = (m: Mat, p: V3): V3 => [m.x[0] * p[0] + m.y[0] * p[1] + m.z[0] * p[2], m.x[1] * p[0] + m.y[1] * p[1] + m.z[1] * p[2], m.x[2] * p[0] + m.y[2] * p[1] + m.z[2] * p[2]], use = (m: Mat, p: V3): V3 => { const v = vec(m, p); return [v[0] + m.o[0], v[1] + m.o[1], v[2] + m.o[2]]; };
const mul = (a: Mat, b: Mat): Mat => ({ o: use(a, b.o), x: vec(a, b.x), y: vec(a, b.y), z: vec(a, b.z) });
const num = (a: Arg | undefined, d = 0): number => (typeof a === "number" ? a : a instanceof Typed && typeof a.a[0] === "number" ? a.a[0] : d), txt = (a: Arg | undefined): string => (typeof a === "string" ? a.trim() : ""), arr = (a: Arg | undefined): Arg[] => (Array.isArray(a) ? a : []), en = (a: Arg | undefined): string => (a instanceof Enum ? a.v : "");
/** Punkte und geneigte Flächen eines Körpers */
interface Body { pts: V3[]; faces: { n: V3; area: number }[] }

export function fromIfc(text: string, file = ""): ImportReport {
  const f = new Step(text), notes: string[] = [];
  if (!f.byType.has("IFCPROJECT")) throw new Error("In der IFC-Datei steckt kein Gebäude.");
  /* Einheit */
  let k = 1000, deg = 1; const PRE: Record<string, number> = { MILLI: 1e-3, CENTI: 1e-2, DECI: 0.1, KILO: 1e3 };
  const si = (e: Ent | null): number => (e?.t === "IFCSIUNIT" ? PRE[en(e.a[2])] ?? 1 : e?.t === "IFCCONVERSIONBASEDUNIT" ? (() => { const m = f.get(e.a[3]); return num(m?.a[0], 1) * si(f.get(m?.a[1])); })() : 1);
  for (const u of arr(f.get(f.all("IFCPROJECT")[0].a[8])?.a[0])) { const e = f.get(u), w = en(e?.a[1]); if (w === "LENGTHUNIT") k = si(e) * 1000; if (w === "PLANEANGLEUNIT") deg = si(e); }
  const P3 = (r: Arg | undefined): V3 => { const a = arr(f.get(r as Arg)?.a[0]); return [num(a[0]) * k, num(a[1]) * k, num(a[2]) * k]; }, D3 = (r: Arg | undefined, d: V3): V3 => { const e = r ? f.get(r) : null, a = arr(e?.a[0]); return e ? norm([num(a[0]), num(a[1]), num(a[2])]) : d; };
  const axis = (r: Arg | undefined): Mat => {
    const e = r ? f.get(r) : null; if (!e) return ID;
    if (e.t === "IFCAXIS2PLACEMENT2D") { const x = D3(e.a[1], [1, 0, 0]); return { o: P3(e.a[0]), x, y: [-x[1], x[0], 0], z: [0, 0, 1] }; }
    const z = D3(e.a[1], [0, 0, 1]), rx = D3(e.a[2], Math.abs(z[0]) > 0.99 ? [0, 0, 1] : [1, 0, 0]), dz = dot(rx, z), x = norm([rx[0] - z[0] * dz, rx[1] - z[1] * dz, rx[2] - z[2] * dz]); return { o: P3(e.a[0]), x, y: cross(z, x), z };
  };
  const places = new Map<number, Mat>(); const place = (r: Arg | undefined, depth = 0): Mat => { const e = r ? f.get(r) : null; if (!e || e.t !== "IFCLOCALPLACEMENT" || depth > 40) return ID; const c = places.get(e.id); if (c) return c; const m = mul(e.a[0] ? place(e.a[0], depth + 1) : ID, axis(e.a[1])); places.set(e.id, m); return m; };

  /* Linien und Körper */
  const curve = (r: Arg | undefined, depth = 0): V3[] => {
    const e = r ? f.get(r) : null; if (!e || depth > 12) return [];
    if (e.t === "IFCPOLYLINE") return arr(e.a[0]).map(P3);
    if (e.t === "IFCINDEXEDPOLYCURVE") { const l = f.get(e.a[0]), P = arr(l?.a[0]).map((q): V3 => { const a = arr(q); return [num(a[0]) * k, num(a[1]) * k, num(a[2]) * k]; }); if (!arr(e.a[1]).length) return P; return arr(e.a[1]).flatMap((s) => (s instanceof Typed ? arr(s.a[0]).map((i) => P[num(i) - 1]).filter(Boolean) : [])); }
    if (e.t === "IFCCOMPOSITECURVE") return arr(e.a[0]).flatMap((s) => { const q = f.get(s), L = curve(q?.a[2], depth + 1); return en(q?.a[1]) === "F" ? L.reverse() : L; });
    if (e.t === "IFCTRIMMEDCURVE") {
      const b = f.get(e.a[0]), same = en(e.a[3]) !== "F"; if (b?.t !== "IFCCIRCLE" && b?.t !== "IFCELLIPSE") return [e.a[1], e.a[2]].flatMap((t) => { const q = arr(t).find((x) => x instanceof Ref); return q ? [P3(q)] : []; });
      const m = axis(b.a[0]), rx = num(b.a[1]) * k, ry = b.t === "IFCCIRCLE" ? rx : num(b.a[2]) * k, ang = (t: Arg): number => { const v = arr(t).find((x) => x instanceof Typed || typeof x === "number"); if (v !== undefined) return num(v) * deg; const p = P3(arr(t)[0]), d: V3 = [p[0] - m.o[0], p[1] - m.o[1], p[2] - m.o[2]]; return Math.atan2(dot(d, m.y) / ry, dot(d, m.x) / rx); };
      const a = ang(e.a[1]); let z = ang(e.a[2]); if (same) while (z <= a + 1e-9) z += Math.PI * 2; else while (z >= a - 1e-9) z -= Math.PI * 2; const n = Math.max(2, Math.ceil(Math.abs(z - a) / (Math.PI / 18))); return Array.from({ length: n + 1 }, (_, i) => { const q = a + ((z - a) * i) / n; return use(m, [Math.cos(q) * rx, Math.sin(q) * ry, 0]); });
    }
    if (e.t === "IFCCIRCLE") { const m = axis(e.a[0]), R = num(e.a[1]) * k; return Array.from({ length: 24 }, (_, i) => use(m, [Math.cos((i * Math.PI) / 12) * R, Math.sin((i * Math.PI) / 12) * R, 0])); }
    return [];
  };
  const profile = (r: Arg | undefined): V3[] => {
    const e = f.get(r as Arg); if (!e) return []; if (/ARBITRARYCLOSED|WITHVOIDS/.test(e.t)) return curve(e.a[2]); if (e.t === "IFCDERIVEDPROFILEDEF") return profile(e.a[2]);
    const m = e.a[2] ? axis(e.a[2]) : ID, R = num(e.a[3]) * k; if (/CIRCLE/.test(e.t)) return Array.from({ length: 16 }, (_, i) => use(m, [Math.cos((i * Math.PI) / 8) * R, Math.sin((i * Math.PI) / 8) * R, 0]));
    const x = R / 2, y = (num(e.a[4], num(e.a[3])) * k) / 2; return ([[-x, -y, 0], [x, -y, 0], [x, y, 0], [-x, y, 0]] as V3[]).map((p) => use(m, p));
  };
  const poly = (P: V3[]): { n: V3; area: number } => { const s: V3 = [0, 0, 0]; P.forEach((p, i) => { const c = cross(p, P[(i + 1) % P.length]); s[0] += c[0]; s[1] += c[1]; s[2] += c[2]; }); const l = Math.hypot(...s); return { n: norm(s), area: l / 2 }; };
  const solid = (r: Arg | undefined, m: Mat, out: Body, depth = 0): void => {
    const e = r ? f.get(r) : null; if (!e || depth > 14) return; const add = (P: V3[]) => { for (const p of P) out.pts.push(p); }, face = (P: V3[]) => { if (P.length > 2) out.faces.push(poly(P)); };
    if (/^IFCEXTRUDEDAREASOLID/.test(e.t)) { const q = mul(m, axis(e.a[1])), d = vec(q, D3(e.a[2], [0, 0, 1])), L = num(e.a[3]) * k, P = profile(e.a[0]).map((p) => use(q, p)); add(P); add(P.map((p): V3 => [p[0] + d[0] * L, p[1] + d[1] * L, p[2] + d[2] * L])); face(P); return; }
    if (/BOOLEAN/.test(e.t)) return solid(e.a[1], m, out, depth + 1);
    if (e.t === "IFCMAPPEDITEM") {
      const s = f.get(e.a[0]), t = f.get(e.a[1]); let q = m;
      if (t) { const x = D3(t.a[0], [1, 0, 0]), y = D3(t.a[1], [-x[1], x[0], 0]), z = D3(t.a[4], cross(x, y)), g = num(t.a[3], 1), sc = (v: V3, w: number): V3 => [v[0] * w, v[1] * w, v[2] * w]; q = mul(m, { o: P3(t.a[2]), x: sc(x, g), y: sc(y, /NONUNIFORM/.test(t.t) ? num(t.a[5], g) : g), z: sc(z, /NONUNIFORM/.test(t.t) ? num(t.a[6], g) : g) }); }
      for (const i of arr(f.get(s?.a[1])?.a[3])) solid(i, mul(q, axis(s?.a[0])), out, depth + 1); return;
    }
    if (e.t === "IFCTRIANGULATEDFACESET" || e.t === "IFCPOLYGONALFACESET") {
      const P = arr(f.get(e.a[0])?.a[0]).map((q) => { const a = arr(q); return use(m, [num(a[0]) * k, num(a[1]) * k, num(a[2]) * k]); }), T = e.t === "IFCTRIANGULATEDFACESET" ? arr(e.a[3]).map((t) => arr(t)) : arr(e.a[2]).map((t) => arr(f.get(t)?.a[0])); add(P); for (const t of T) face(t.map((i) => P[num(i) - 1]).filter(Boolean)); return;
    }
    if (e.t === "IFCFACETEDBREP" || e.t === "IFCSHELLBASEDSURFACEMODEL" || e.t === "IFCFACEBASEDSURFACEMODEL" || /ADVANCEDBREP/.test(e.t)) {
      const shells = e.t === "IFCFACETEDBREP" || /ADVANCED/.test(e.t) ? [e.a[0]] : arr(e.a[0]);
      for (const s of shells) for (const g of arr(f.get(s)?.a[0])) for (const b of arr(f.get(g)?.a[0])) { const l = f.get(f.get(b)?.a[0] ?? null); if (!l) continue; const P = (l.t === "IFCPOLYLOOP" ? arr(l.a[0]).map(P3) : arr(l.a[0]).flatMap((o) => { const oe = f.get(o), ec = f.get(oe?.a[2] ?? null); return [ec?.a[0], ec?.a[1]].flatMap((v) => { const x = f.get((v ?? null) as Arg); return x ? [P3(x.a[0])] : []; }); })).map((p) => use(m, p)); add(P); if (l.t === "IFCPOLYLOOP") face(P); }
      return;
    }
    if (e.t === "IFCGEOMETRICSET" || e.t === "IFCGEOMETRICCURVESET") for (const i of arr(e.a[0])) add(curve(i).map((p) => use(m, p)));
  };
  const reps = (e: Ent, name: string): Ent[] => arr(f.get(e.a[6])?.a[2]).map((r) => f.get(r)).filter((r): r is Ent => !!r && txt(r.a[1]).toLowerCase() === name);
  const bodyOf = (e: Ent, deep = true): Body => { const o: Body = { pts: [], faces: [] }, m = place(e.a[5]); for (const r of reps(e, "body").length ? reps(e, "body") : reps(e, "facetation")) for (const i of arr(r.a[3])) solid(i, m, o); if (deep) for (const c of kids.get(e.id) ?? []) { const x = f.get(c); if (x) { const q = bodyOf(x); for (const p of q.pts) o.pts.push(p); o.faces.push(...q.faces); } } return o; };

  /* Zusammenhänge */
  const kids = new Map<number, number[]>(), parent = new Map<number, number>(), home = new Map<number, number>(), holes = new Map<number, Ent[]>(), fill = new Map<number, Ent>();
  for (const r of f.all("IFCRELAGGREGATES")) { const w = r.a[4]; if (!(w instanceof Ref)) continue; for (const c of arr(r.a[5])) if (c instanceof Ref) { kids.set(w.id, [...(kids.get(w.id) ?? []), c.id]); parent.set(c.id, w.id); } }
  for (const r of f.all("IFCRELCONTAINEDINSPATIALSTRUCTURE")) if (r.a[5] instanceof Ref) for (const c of arr(r.a[4])) if (c instanceof Ref) home.set(c.id, r.a[5].id);
  for (const r of f.all("IFCRELVOIDSELEMENT")) { const o = f.get(r.a[5]); if (r.a[4] instanceof Ref && o) holes.set(r.a[4].id, [...(holes.get(r.a[4].id) ?? []), o]); }
  for (const r of f.all("IFCRELFILLSELEMENT")) { const e = f.get(r.a[5]); if (r.a[4] instanceof Ref && e) fill.set(r.a[4].id, e); }
  const stOf = (id: number): number | null => { let c: number | undefined = id; for (let i = 0; c !== undefined && i < 12; i++) { if (f.typeOf(c) === "IFCBUILDINGSTOREY") return c; c = home.get(c) ?? parent.get(c); } return null; };

  /* Geschosse */
  const levels = f.all("IFCBUILDINGSTOREY").map((e) => ({ e, z: place(e.a[5]).o[2] || num(e.a[9]) * k })).sort((a, b) => a.z - b.z); if (!levels.length) throw new Error("In der IFC-Datei sind keine Geschosse angelegt. Bitte beim Export Geschosse mitgeben.");
  const wallsE = f.all("IFCWALL", "IFCWALLSTANDARDCASE", "IFCWALLELEMENTEDCASE"), near = (z: number) => levels.reduce((b, s) => (Math.abs(s.z - z) < Math.abs(b.z - z) ? s : b)).e.id;
  const raw = new Map<number, RawWall[]>(), tops = new Map<number, number>(), count = { wand: 0, fern: 0, vor: 0 }; let skippedWalls = 0;
  for (const e of [...wallsE, ...f.all("IFCCURTAINWALL")]) {
    const glass = e.t === "IFCCURTAINWALL"; if (!glass && parent.has(e.id) && f.typeOf(parent.get(e.id)!) === "IFCCURTAINWALL") continue;
    const B = bodyOf(e); if (B.pts.length < 4) { skippedWalls++; continue; } let z0 = Infinity, z1 = -Infinity; for (const p of B.pts) { z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); }
    const st = stOf(e.id) ?? near(z0), base = levels.find((s) => s.e.id === st)?.z ?? z0; tops.set(st, Math.max(tops.get(st) ?? 0, z1 - base)); const list = raw.get(st) ?? []; raw.set(st, list);
    const hAll = z1 - Math.min(z0, base), round = ring(e, B); count.wand++;
    if (round) { list.push(...round.map((w) => ({ ...w, h: hAll }))); continue; }
    /* Richtung mit der kleinsten Hüllfläche */
    const q = place(e.a[5]), dirs: number[] = [Math.atan2(q.x[1], q.x[0])], seen = new Set<number>(); for (const g of B.faces) if (Math.abs(g.n[2]) < 0.2) { const a = Math.atan2(g.n[1], g.n[0]), key = Math.round((((a % Math.PI) + Math.PI) % (Math.PI / 2)) * 500); if (!seen.has(key) && seen.size < 12) { seen.add(key); dirs.push(a); } }
    const hull = B.pts.slice(0, 40); for (let i = 1; i < Math.min(9, hull.length); i++) { const x = hull[i][0] - hull[i - 1][0], y = hull[i][1] - hull[i - 1][1]; if (Math.hypot(x, y) > 100) dirs.push(Math.atan2(y, x)); }
    let best = { A: Infinity, a: 0, x0: 0, x1: 0, y0: 0, y1: 0 }; for (const a of dirs) { const c = Math.cos(a), s = Math.sin(a); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const p of B.pts) { const x = p[0] * c + p[1] * s, y = p[1] * c - p[0] * s; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } const A = (x1 - x0) * (y1 - y0); if (A < best.A * 0.999) best = { A, a, x0, x1, y0, y1 }; }
    let { a, x0, x1, y0, y1 } = best; const tx = Math.atan2(q.x[1], q.x[0]); if (y1 - y0 > x1 - x0 && !(Math.abs(Math.sin(a - tx)) < 0.01 && y1 - y0 < 700)) { a += Math.PI / 2; [x0, x1, y0, y1] = [y0, y1, -x1, -x0]; } else if (Math.abs(Math.sin(a - tx)) > 0.99 && y1 - y0 > 0.6 * (x1 - x0)) { a += Math.PI / 2; [x0, x1, y0, y1] = [y0, y1, -x1, -x0]; } if (Math.cos(a - tx) < -0.5) { a += Math.PI; [x0, x1, y0, y1] = [-x1, -x0, -y1, -y0]; }
    const c = Math.cos(a), s = Math.sin(a), m = (y0 + y1) / 2, at = (x: number): Point => ({ x: x * c - m * s, y: x * s + m * c }), t = y1 - y0; if (t > 1500 || x1 - x0 < 60) { skippedWalls++; count.wand--; continue; }
    const H: RawHole[] = [];
    for (const o of holes.get(e.id) ?? []) {
      const F = fill.get(o.id); let O = bodyOf(o); if (O.pts.length < 4 && F) O = bodyOf(F); let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity; for (const p of O.pts) { const x = p[0] * c + p[1] * s; u0 = Math.min(u0, x); u1 = Math.max(u1, x); v0 = Math.min(v0, p[2]); v1 = Math.max(v1, p[2]); } if (!(u1 > u0)) continue;
      const door = !!F && /DOOR/.test(F.t), win = !!F && /WINDOW/.test(F.t), w = u1 - u0, hh = v1 - v0; if (!F && (w < 500 || hh < 500 || v0 - base > 1200)) continue;
      H.push({ s: (u0 + u1) / 2 - x0, w, h: hh, sill: Math.max(0, v0 - base), kind: door ? (F.a.some((q) => en(q) === "GATE") || w > 2200 ? "tor" : "tuer") : win ? "fenster" : "durchgang" }); count.fern++;
    }
    if (glass) { count.vor++; H.push({ s: (x1 - x0) / 2, w: x1 - x0 - 120, h: Math.max(300, z1 - z0 - 200), sill: Math.max(0, z0 - base), kind: "fenster" }); }
    list.push({ a: at(x0), b: at(x1), t: Math.max(glass ? 100 : 40, t), h: hAll, holes: H });
  }
  /** runde Wand: aus der Achslinie oder dem Grundriss-Bogen */
  function ring(e: Ent, B: Body): RawWall[] | null {
    const ax = reps(e, "axis").flatMap((r) => arr(r.a[3])).find((i) => /TRIMMED|COMPOSITE|INDEXED/.test(f.get(i)?.t ?? "")); if (!ax) return null; const m = place(e.a[5]), P = curve(ax).map((p) => use(m, p)); if (P.length < 4) return null;
    const [p, q, r] = [P[0], P[Math.floor(P.length / 2)], P[P.length - 1]], d = 2 * (p[0] * (q[1] - r[1]) + q[0] * (r[1] - p[1]) + r[0] * (p[1] - q[1])); if (Math.abs(d) < 1e-6) return null; const s = (v: V3) => v[0] ** 2 + v[1] ** 2, C = { x: (s(p) * (q[1] - r[1]) + s(q) * (r[1] - p[1]) + s(r) * (p[1] - q[1])) / d, y: (s(p) * (r[0] - q[0]) + s(q) * (p[0] - r[0]) + s(r) * (q[0] - p[0])) / d };
    const R = Math.hypot(p[0] - C.x, p[1] - C.y); if (R > 2e5 || P.some((v) => Math.abs(Math.hypot(v[0] - C.x, v[1] - C.y) - R) > 30)) return null; let lo = Infinity, hi = -Infinity; for (const v of B.pts) { const l = Math.hypot(v[0] - C.x, v[1] - C.y); lo = Math.min(lo, l); hi = Math.max(hi, l); } if (hi - lo < 20 || hi - lo > 1200) return null;
    const M = (lo + hi) / 2, arc = newId("r"), Q = P.map((v): Point => ({ x: C.x + ((v[0] - C.x) * M) / R, y: C.y + ((v[1] - C.y) * M) / R })); return Q.slice(1).map((b, i) => ({ a: Q[i], b, t: hi - lo, arc, holes: [] }));
  }
  if (!count.wand) throw new Error("In der IFC-Datei sind keine Wände, die sich übernehmen lassen.");

  /* Gebäude aufbauen */
  const h = emptyHouse(), keep = levels.filter((s) => raw.get(s.e.id)?.length), all = [...raw.values()].flat(), X = all.flatMap((w) => [w.a.x, w.b.x]), Y = all.flatMap((w) => [w.a.y, w.b.y]), lohi = (v: number[]) => v.reduce((r, x) => [Math.min(r[0], x), Math.max(r[1], x)], [Infinity, -Infinity]), [ax, bx] = lohi(X), [ay, by] = lohi(Y);
  const far = Math.max(Math.abs(ax), Math.abs(bx), Math.abs(ay), Math.abs(by)) > 1e5, off = far ? { x: Math.round((ax + bx) / 2), y: Math.round((ay + by) / 2) } : { x: 0, y: 0 }; if (far) notes.push("Der Plan lag weit weg vom Nullpunkt und wurde in die Mitte geholt."); const mv = (p: Point): Point => ({ x: p.x - off.x, y: p.y - off.y });
  const plates = f.all("IFCSLAB", "IFCSLABSTANDARDCASE").filter((e) => !e.a.some((q) => en(q) === "ROOF")), thick: number[] = plates.map((e) => { const Z = bodyOf(e).pts.map((p) => p[2]); return Z.length ? lohi(Z)[1] - lohi(Z)[0] : 0; }).filter((t) => t >= 80 && t <= 600).sort((a, b) => a - b), slab = Math.round(thick[thick.length >> 1] ?? 250);
  const roofs = [...f.all("IFCROOF"), ...f.all("IFCSLAB").filter((e) => e.a.some((q) => en(q) === "ROOF") && f.typeOf(parent.get(e.id) ?? -1) !== "IFCROOF")], B: Body = { pts: [], faces: [] }; for (const e of roofs) { const q = bodyOf(e); for (const p of q.pts) B.pts.push(p); for (const g of q.faces) B.faces.push(g); }
  const lean = B.faces.map((g) => ({ a: g.area, p: (Math.acos(Math.min(1, Math.abs(g.n[2]))) * 180) / Math.PI, d: (Math.atan2(g.n[1] * Math.sign(g.n[2] || 1), g.n[0] * Math.sign(g.n[2] || 1)) * 180) / Math.PI })).filter((g) => g.p < 78), sum = lean.reduce((s, g) => s + g.a, 0) || 1, tilt = lean.filter((g) => g.p > 4), pitched = tilt.reduce((s, g) => s + g.a, 0) >= 0.4 * sum;
  h.storeys = keep.map((s, i): Storey => { const next = keep[i + 1], H = next ? next.z - s.z : Math.min(tops.get(s.e.id) ?? 2800, pitched ? 2800 : 12000); return { id: newId("g"), name: txt(s.e.a[2]) || txt(s.e.a[7]) || `Geschoss ${i + 1}`, h: Math.round(Math.max(1500, H)), slab }; });
  const zero = keep.reduce((b, s, i) => (Math.abs(s.z) < Math.abs(keep[b].z) - 1 ? i : b), 0); h.ground = h.storeys[zero].id; const sid = new Map(keep.map((s, i) => [s.e.id, h.storeys[i].id])), floorZ = new Map(keep.map((s, i) => [h.storeys[i].id, s.z])), sidNear = (id: number | null, z: number): string => (id !== null ? sid.get(id) : undefined) ?? h.storeys[keep.reduce((b, s, i) => (s.z <= z + 300 ? i : b), 0)].id;
  let nw = 0, no = 0; for (const [i, s] of keep.entries()) { const S = h.storeys[i], L = mergeLayers(raw.get(s.e.id)!).map((w) => ({ ...w, a: mv(w.a), b: mv(w.b), h: w.h && w.h < S.h - S.slab - 250 ? w.h : undefined })), r = placeWalls(h, S.id, L); nw += r.walls.length; no += r.openings; }
  /* Räume benennen */
  let nr = 0; for (const e of f.all("IFCSPACE")) { const n = txt(e.a[7]) || txt(e.a[2]); if (!n) continue; const P = bodyOf(e).pts; if (P.length < 3) continue; const S = sidNear(stOf(e.id), P[0][2]), c = mv({ x: P.reduce((s, p) => s + p[0], 0) / P.length, y: P.reduce((s, p) => s + p[1], 0) / P.length }), T = [c, ...P.slice(0, 24).map((p) => { const q = mv({ x: p[0], y: p[1] }); return { x: q.x * 0.85 + c.x * 0.15, y: q.y * 0.85 + c.y * 0.15 }; })], R = level(h, S).rooms, at = T.find((t) => R.some((r) => inRoom(r, t))); if (at) { h.rooms.push({ id: newId("z"), storey: S, at: { x: Math.round(at.x), y: Math.round(at.y) }, name: n.slice(0, 60), ...named(n) }); nr++; } }
  /* Dach */
  let nd = 0;
  if (roofs.length) {
    const flat = !pitched, pitch = Math.round(tilt.reduce((s, g) => s + g.a * g.p, 0) / (tilt.reduce((s, g) => s + g.a, 0) || 1)), ways: { d: number; a: number }[] = []; for (const g of tilt) { const w = ways.find((q) => Math.abs((((g.d - q.d) % 360) + 540) % 360 - 180) < 12); if (w) w.a += g.a; else ways.push({ d: g.d, a: g.a }); } const main = ways.filter((w) => w.a > 0.06 * sum).length;
    const hint: Record<string, RoofKind> = { GABLE_ROOF: "sattel", HIP_ROOF: "walm", HIPPED_GABLE_ROOF: "krueppel", PAVILION_ROOF: "zelt", SHED_ROOF: "pult", MANSARD_ROOF: "mansarde", FLAT_ROOF: "flach" }, told = roofs.flatMap((e) => e.a.map((q) => hint[en(q)])).find(Boolean), kind: RoofKind = told ?? (flat ? "flach" : main <= 1 ? "pult" : main === 2 ? "sattel" : "walm");
    if (B.pts.length) { const Z = lohi(B.pts.map((p) => p[2])), S = h.storeys[h.storeys.length - 1], z = floorZ.get(S.id) ?? 0, r = fitRoof(h, S.id, kind, kind === "flach" || pitch < 3 ? {} : { pitch: Math.min(65, pitch) }); if (r) { if (r.rot > 179.5) r.rot = 0; if (kind !== "flach" && kind !== "mansarde") { const rise = (kind === "pult" ? r.d : r.d / 2) * Math.tan((r.pitch * Math.PI) / 180), kn = Math.round(Z[1] - z - rise); if (kn > 200 && kn < storeyOf(h, S.id).h + 2500) r.knee = kn; } h.roofs.push(r); nd = 1; } }
  }
  /* Treppen und Stützen */
  const box = (e: Ent) => { const P = bodyOf(e).pts; if (P.length < 4) return null; const m = place(e.a[5]), a = Math.atan2(m.x[1], m.x[0]), c = Math.cos(a), s = Math.sin(a), U = lohi(P.map((p) => p[0] * c + p[1] * s)), V = lohi(P.map((p) => p[1] * c - p[0] * s)), Z = lohi(P.map((p) => p[2])), x = (U[0] + U[1]) / 2, y = (V[0] + V[1]) / 2; return { P, a, w: U[1] - U[0], d: V[1] - V[0], h: Z[1] - Z[0], z: Z[0], top: Z[1], c: mv({ x: x * c - y * s, y: x * s + y * c }) }; };
  let nt = 0, ns = 0; for (const e of f.all("IFCSTAIR")) { const b = box(e); if (!b || b.h < 400 || b.w < 500 || b.d < 500) continue; const long = Math.max(b.w, b.d), wide = Math.min(b.w, b.d), D = CATALOG.get(long / wide > 1.7 ? "treppe-gerade" : "treppe-u"), S = sidNear(stOf(e.id), b.z); if (!D) continue; const hi = b.P.filter((p) => p[2] > b.top - b.h * 0.3), t = mv({ x: hi.reduce((s, p) => s + p[0], 0) / hi.length, y: hi.reduce((s, p) => s + p[1], 0) / hi.length }), axisA = b.d >= b.w ? b.a + Math.PI / 2 : b.a, up = Math.cos(axisA) * (t.x - b.c.x) + Math.sin(axisA) * (t.y - b.c.y) >= 0 ? axisA : axisA + Math.PI; h.items.push({ ...newItem(D, S, b.c, Math.round((up * 180) / Math.PI - 90)), w: Math.round(wide), d: Math.round(long), h: storeyOf(h, S).h, z: 0 }); nt++; }
  for (const e of f.all("IFCCOLUMN", "IFCCOLUMNSTANDARDCASE")) { const b = box(e); if (!b || b.w > 3000 || b.d > 3000 || b.h < 500) continue; const D = CATALOG.get("stuetze"), S = sidNear(stOf(e.id), b.z); if (!D) continue; h.items.push({ ...newItem(D, S, b.c, Math.round((b.a * 180) / Math.PI)), w: Math.round(b.w), d: Math.round(b.d), h: Math.round(b.h), z: Math.max(0, Math.round(b.z - (floorZ.get(S) ?? 0))) }); ns++; }
  /* Lage und Name */
  const site = f.all("IFCSITE")[0], la = arr(site?.a[9]); if (la.length >= 2) { const v = num(la[0]) + num(la[1]) / 60 + num(la[2]) / 3600; if (v > 35 && v < 72) h.lat = Math.round(v * 100) / 100; }
  const tn = f.all("IFCGEOMETRICREPRESENTATIONCONTEXT").map((e) => f.get(e.a[5])).find((e) => e?.t === "IFCDIRECTION"); if (tn) { const d = arr(tn.a[0]); h.north = Math.round(((Math.atan2(num(d[0]), num(d[1])) * 180) / Math.PI) * 10) / 10; if (h.north < 0) h.north += 360; }
  const pr = f.all("IFCPROJECT")[0], bl = f.all("IFCBUILDING")[0], name = [txt(bl?.a[7]), txt(bl?.a[2]), txt(pr.a[7]), txt(pr.a[2])].find((n) => n && !/^(default|unnamed|project|building|gebäude)$/i.test(n)) ?? file.replace(/\.ifc$/i, ""); h.meta.name = name.slice(0, 80); const ad = f.all("IFCPOSTALADDRESS")[0]; if (ad) h.meta.address = [arr(ad.a[4]).map(txt).join(" "), [txt(ad.a[8]), txt(ad.a[6])].filter(Boolean).join(" ")].filter(Boolean).join(", ").slice(0, 120);
  if (roofs.length > 1 || (roofs.length && !nd)) notes.push("Das Dach wurde aus Form und Neigung nachgebaut. Vergleiche es mit dem Original."); if (count.vor) notes.push("Glasfassaden sind jetzt Wände mit großem Fensterband."); if (skippedWalls) notes.push(`${skippedWalls} ${skippedWalls === 1 ? "Wand hatte" : "Wände hatten"} keine lesbare Form und ${skippedWalls === 1 ? "fehlt" : "fehlen"}.`);
  const rooms = h.storeys.reduce((s, q) => s + level(h, q.id).rooms.length, 0), n = (...t: string[]) => t.reduce((s, q) => s + (f.byType.get(q)?.length ?? 0), 0), some = (L: { label: string; n: number }[]) => L.filter((x) => x.n > 0);
  if (nr < f.all("IFCSPACE").length && rooms < f.all("IFCSPACE").length) notes.push("Nicht jeder Raum ist geschlossen. Schau dir die Wandecken im Grundriss an.");
  return { house: h, name: h.meta.name, notes, got: some([{ label: "Geschosse", n: h.storeys.length }, { label: "Wände", n: nw }, { label: "Türen und Fenster", n: no }, { label: "Räume", n: rooms }, { label: "Dach", n: nd }, { label: "Treppen", n: nt }, { label: "Stützen", n: ns }]), left: some([{ label: "Möbel", n: n("IFCFURNITURE", "IFCFURNISHINGELEMENT", "IFCSYSTEMFURNITUREELEMENT") }, { label: "Träger", n: n("IFCBEAM", "IFCBEAMSTANDARDCASE", "IFCMEMBER") }, { label: "Leitungen und Geräte", n: n("IFCPIPESEGMENT", "IFCDUCTSEGMENT", "IFCFLOWSEGMENT", "IFCFLOWTERMINAL", "IFCFLOWFITTING", "IFCSANITARYTERMINAL", "IFCCABLECARRIERSEGMENT") }, { label: "Sonstige Bauteile", n: n("IFCBUILDINGELEMENTPROXY", "IFCRAILING", "IFCCOVERING") }]) };
}
