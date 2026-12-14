/**
 * Dreiecksnetz: Prüfung für den STL-Export und Schreiben als STL (binär/ASCII).
 * Das geprüfte Netz ist genau das Netz, das exportiert wird.
 */
export interface Mesh { vertices: Float32Array | number[]; triangles: Uint32Array | number[] }

export interface MeshCheck {
  triangles: number;
  vertices: number;
  /** Kanten, die nur zu einem Dreieck gehören (Löcher im Netz) */
  boundaryEdges: number;
  /** Kanten mit mehr als zwei Dreiecken (nicht mannigfaltig) */
  nonManifoldEdges: number;
  /** Kanten, die in beiden Dreiecken gleich laufen (Normalen uneinheitlich) */
  flippedEdges: number;
  degenerate: number;
  /** Paare sich schneidender Dreiecke (ohne gemeinsame Ecken) */
  selfIntersections: number;
  /** false = Prüfung auf Selbstüberschneidung wegen Größe abgebrochen */
  selfIntersectionChecked: boolean;
  /** Volumen aus dem Netz (mm³); > 0 = Normalen zeigen nach außen */
  volume: number;
  closed: boolean;
  normalsOutward: boolean;
  ok: boolean;
}

/** Netz zusammenführen: gleiche Punkte (auf 1e-6 mm) zu einem Eckpunkt. */
export function weld(m: Mesh): { pos: number[]; tri: number[] } {
  const map = new Map<string, number>();
  const pos: number[] = [];
  const idx: number[] = [];
  const v = m.vertices;
  for (let i = 0; i < v.length / 3; i++) {
    const k = `${Math.round(v[i * 3] * 1e6)},${Math.round(v[i * 3 + 1] * 1e6)},${Math.round(v[i * 3 + 2] * 1e6)}`;
    let j = map.get(k);
    if (j === undefined) { j = pos.length / 3; map.set(k, j); pos.push(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]); }
    idx.push(j);
  }
  const tri: number[] = [];
  for (let t = 0; t < m.triangles.length; t++) tri.push(idx[m.triangles[t]]);
  return { pos, tri };
}

export function checkMesh(m: Mesh, maxPairs = 4_000_000): MeshCheck {
  const { pos, tri } = weld(m);
  const n = tri.length / 3;
  const edges = new Map<string, { count: number; dir: number }>();
  let degenerate = 0, volume = 0;
  const P = (i: number): [number, number, number] => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  for (let t = 0; t < n; t++) {
    const a = tri[t * 3], b = tri[t * 3 + 1], c = tri[t * 3 + 2];
    const A = P(a), B = P(b), C = P(c);
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (a === b || b === c || a === c || Math.hypot(cx, cy, cz) < 1e-12) degenerate++;
    volume += (A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0])) / 6;
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const k = p < q ? `${p}_${q}` : `${q}_${p}`;
      const e = edges.get(k) ?? { count: 0, dir: 0 };
      e.count++; e.dir += p < q ? 1 : -1;
      edges.set(k, e);
    }
  }
  let boundaryEdges = 0, nonManifoldEdges = 0, flippedEdges = 0;
  for (const e of edges.values()) {
    if (e.count === 1) boundaryEdges++;
    else if (e.count > 2) nonManifoldEdges++;
    else if (e.dir !== 0) flippedEdges++;
  }
  const si = selfIntersections(pos, tri, maxPairs);
  const closed = boundaryEdges === 0 && nonManifoldEdges === 0;
  const normalsOutward = flippedEdges === 0 && volume > 0;
  return {
    triangles: n, vertices: pos.length / 3, boundaryEdges, nonManifoldEdges, flippedEdges, degenerate,
    selfIntersections: si.count, selfIntersectionChecked: si.checked, volume, closed, normalsOutward,
    ok: closed && normalsOutward && degenerate === 0 && si.count === 0 && si.checked,
  };
}

/** Selbstüberschneidung: Raster über die Dreiecke, exakter Dreieck-Dreieck-Test (Möller). */
function selfIntersections(pos: number[], tri: number[], maxPairs: number): { count: number; checked: boolean } {
  const n = tri.length / 3;
  if (!n) return { count: 0, checked: true };
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    minX = Math.min(minX, pos[i]); maxX = Math.max(maxX, pos[i]);
    minY = Math.min(minY, pos[i + 1]); maxY = Math.max(maxY, pos[i + 1]);
    minZ = Math.min(minZ, pos[i + 2]); maxZ = Math.max(maxZ, pos[i + 2]);
  }
  const cells = Math.max(1, Math.round(Math.cbrt(n)));
  const sx = (maxX - minX) / cells || 1, sy = (maxY - minY) / cells || 1, sz = (maxZ - minZ) / cells || 1;
  const grid = new Map<number, number[]>();
  const boxes: number[][] = [];
  for (let t = 0; t < n; t++) {
    const xs = [0, 1, 2].map((k) => pos[tri[t * 3 + k] * 3]), ys = [0, 1, 2].map((k) => pos[tri[t * 3 + k] * 3 + 1]), zs = [0, 1, 2].map((k) => pos[tri[t * 3 + k] * 3 + 2]);
    const b = [Math.min(...xs), Math.min(...ys), Math.min(...zs), Math.max(...xs), Math.max(...ys), Math.max(...zs)];
    boxes.push(b);
    const c0 = [Math.floor((b[0] - minX) / sx), Math.floor((b[1] - minY) / sy), Math.floor((b[2] - minZ) / sz)];
    const c1 = [Math.floor((b[3] - minX) / sx), Math.floor((b[4] - minY) / sy), Math.floor((b[5] - minZ) / sz)];
    for (let i = c0[0]; i <= Math.min(c1[0], cells); i++) for (let j = c0[1]; j <= Math.min(c1[1], cells); j++) for (let k = c0[2]; k <= Math.min(c1[2], cells); k++) {
      const key = (i * (cells + 1) + j) * (cells + 1) + k;
      const l = grid.get(key);
      if (l) l.push(t); else grid.set(key, [t]);
    }
  }
  let count = 0, pairs = 0;
  const seen = new Set<number>();
  const V = (t: number, k: number): number[] => { const i = tri[t * 3 + k] * 3; return [pos[i], pos[i + 1], pos[i + 2]]; };
  for (const list of grid.values()) {
    for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
      const s = list[a], t = list[b];
      if (++pairs > maxPairs) return { count, checked: false };
      const key = s < t ? s * n + t : t * n + s;
      if (seen.has(key)) continue;
      seen.add(key);
      const A = boxes[s], B = boxes[t];
      if (A[3] < B[0] || B[3] < A[0] || A[4] < B[1] || B[4] < A[1] || A[5] < B[2] || B[5] < A[2]) continue;
      // Dreiecke mit gemeinsamer Ecke berühren sich zulässig
      const sv = [tri[s * 3], tri[s * 3 + 1], tri[s * 3 + 2]], tv = [tri[t * 3], tri[t * 3 + 1], tri[t * 3 + 2]];
      if (sv.some((x) => tv.includes(x))) continue;
      if (triTri([V(s, 0), V(s, 1), V(s, 2)], [V(t, 0), V(t, 1), V(t, 2)])) count++;
    }
  }
  return { count, checked: true };
}

const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Echter Schnitt zweier Dreiecke (Berührung innerhalb 1e-9 zählt nicht). */
function triTri(T: number[][], U: number[][]): boolean {
  const EPS = 1e-9;
  const n1 = cross(sub(T[1], T[0]), sub(T[2], T[0]));
  const du = U.map((p) => dot(n1, sub(p, T[0])));
  if ((du[0] > EPS && du[1] > EPS && du[2] > EPS) || (du[0] < -EPS && du[1] < -EPS && du[2] < -EPS)) return false;
  const n2 = cross(sub(U[1], U[0]), sub(U[2], U[0]));
  const dt = T.map((p) => dot(n2, sub(p, U[0])));
  if ((dt[0] > EPS && dt[1] > EPS && dt[2] > EPS) || (dt[0] < -EPS && dt[1] < -EPS && dt[2] < -EPS)) return false;
  if (du.every((d) => Math.abs(d) <= EPS)) return false; // in einer Ebene: Netzflächen grenzen nur an
  const D = cross(n1, n2);
  const interval = (P: number[][], d: number[]): [number, number] | null => {
    const p = P.map((q) => dot(D, q));
    const ts: number[] = [];
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      if ((d[i] > EPS && d[j] < -EPS) || (d[i] < -EPS && d[j] > EPS)) ts.push(p[i] + ((p[j] - p[i]) * d[i]) / (d[i] - d[j]));
      else if (Math.abs(d[i]) <= EPS) ts.push(p[i]);
    }
    if (ts.length < 2) return null;
    return [Math.min(...ts), Math.max(...ts)];
  };
  const a = interval(T, dt), b = interval(U, du);
  if (!a || !b) return false;
  const scale = Math.hypot(...D) || 1;
  return Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > 1e-7 * scale;
}

/** STL schreiben. `scale` = Faktor auf die mm-Werte (1 = Ausgabe in mm). */
export function writeSTL(m: Mesh, opts: { binary: boolean; scale: number; name: string }): Uint8Array {
  const v = m.vertices, t = m.triangles, s = opts.scale;
  const n = t.length / 3;
  const normal = (i: number) => {
    const a = t[i * 3] * 3, b = t[i * 3 + 1] * 3, c = t[i * 3 + 2] * 3;
    const u = [v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]], w = [v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]];
    const nn = cross(u, w);
    const l = Math.hypot(...nn) || 1;
    return nn.map((x) => x / l);
  };
  if (opts.binary) {
    const buf = new ArrayBuffer(84 + n * 50);
    const dv = new DataView(buf);
    const head = `bkbCAD X STL, Einheit: ${s === 1 ? "mm" : `mm x ${s}`}`.slice(0, 80);
    for (let i = 0; i < head.length; i++) dv.setUint8(i, head.charCodeAt(i) & 0x7f);
    dv.setUint32(80, n, true);
    let o = 84;
    for (let i = 0; i < n; i++) {
      for (const x of normal(i)) { dv.setFloat32(o, x, true); o += 4; }
      for (let k = 0; k < 3; k++) { const j = t[i * 3 + k] * 3; for (let q = 0; q < 3; q++) { dv.setFloat32(o, v[j + q] * s, true); o += 4; } }
      dv.setUint16(o, 0, true); o += 2;
    }
    return new Uint8Array(buf);
  }
  const lines = [`solid ${opts.name}`];
  const f = (x: number) => x.toExponential(6);
  for (let i = 0; i < n; i++) {
    lines.push(`  facet normal ${normal(i).map(f).join(" ")}`, "    outer loop");
    for (let k = 0; k < 3; k++) { const j = t[i * 3 + k] * 3; lines.push(`      vertex ${f(v[j] * s)} ${f(v[j + 1] * s)} ${f(v[j + 2] * s)}`); }
    lines.push("    endloop", "  endfacet");
  }
  lines.push(`endsolid ${opts.name}`);
  return new TextEncoder().encode(lines.join("\n") + "\n");
}

/** STL wieder einlesen (für die Prüfung nach dem Export und für den Import). */
export function readSTL(data: Uint8Array): Mesh {
  const head = new TextDecoder().decode(data.slice(0, Math.min(data.length, 512)));
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const isBinary = data.length >= 84 && 84 + dv.getUint32(80, true) * 50 === data.length;
  const vertices: number[] = [], triangles: number[] = [];
  if (isBinary || !/^\s*solid/.test(head)) {
    const n = dv.getUint32(80, true);
    for (let i = 0; i < n; i++) {
      const o = 84 + i * 50 + 12;
      for (let k = 0; k < 9; k++) vertices.push(dv.getFloat32(o + k * 4, true));
      triangles.push(i * 3, i * 3 + 1, i * 3 + 2);
    }
  } else {
    const txt = new TextDecoder().decode(data);
    for (const m of txt.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)) { vertices.push(+m[1], +m[2], +m[3]); }
    for (let i = 0; i < vertices.length / 3; i++) triangles.push(i);
  }
  return { vertices, triangles };
}

/** Qualitätsstufen (maximale Sehnenabweichung in mm, Winkeltoleranz in rad). */
export const STL_QUALITY = {
  grob: { tolerance: 0.1, angular: 0.5, label: "Grob (0,1 mm, 29°)" },
  mittel: { tolerance: 0.02, angular: 0.25, label: "Mittel (0,02 mm, 14°)" },
  fein: { tolerance: 0.005, angular: 0.1, label: "Fein (0,005 mm, 6°)" },
} as const;
