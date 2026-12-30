/** Aus Bauteilen (kit.ts) werden 3D-Körper: alles einer Oberfläche in einem Stück, damit viele Gegenstände flüssig bleiben */
import { isWeak } from "../pace";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { buildDevice } from "../plan/device3d";
import type { Cls, Op } from "./kit";
import { parseMat, picture } from "./materials";

export type Geo = Map<Cls, THREE.BufferGeometry>;
const RAD = Math.PI / 180, white = new THREE.Color();

function paint(g: THREE.BufferGeometry, c: THREE.Color): THREE.BufferGeometry {
  const q = g.index ? g.toNonIndexed() : g; if (q !== g) g.dispose();
  const n = q.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  q.setAttribute("color", new THREE.BufferAttribute(a, 3));
  if (!q.attributes.uv) q.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2).fill(0.012), 2));
  for (const k of Object.keys(q.attributes)) if (!["position", "normal", "color", "uv"].includes(k)) q.deleteAttribute(k);
  return q;
}
function shape(o: Op): THREE.BufferGeometry | null {
  switch (o.t) {
    case "box": { const r = Math.min(o.r, o.w / 2 - 0.1, o.d / 2 - 0.1, o.h / 2 - 0.1), g = r > 1 ? new RoundedBoxGeometry(o.w, o.d, o.h, r > 20 ? 3 : 1, r) : new THREE.BoxGeometry(o.w, o.d, o.h); turn(g, o); return g.translate(o.x, o.y, o.z + o.h / 2); }
    case "cyl": { const seg = Math.max(o.r1, o.r2) > 120 ? 40 : Math.max(o.r1, o.r2) > 30 ? 20 : 10, g = new THREE.CylinderGeometry(o.r2, o.r1, o.h, seg); g.rotateX(Math.PI / 2); if (o.axis === "x") g.rotateY(Math.PI / 2); else if (o.axis === "y") g.rotateX(Math.PI / 2); return g.translate(o.x, o.y, o.axis === "z" ? o.z + o.h / 2 : o.z); }
    case "ball": {
      if (!o.rough) { const g = new THREE.SphereGeometry(1, Math.max(o.a, o.b) > 60 ? 24 : 12, Math.max(o.a, o.b) > 60 ? 16 : 8); g.scale(o.a, o.b, o.h); g.rotateX(0); return g.translate(o.x, o.y, o.z); }
      if (o.m !== "blatt") { const g = mergeVertices(new THREE.IcosahedronGeometry(1, 4).deleteAttribute("normal").deleteAttribute("uv")), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.1 * Math.sin(x * 5 + o.x) * Math.cos(y * 4 + o.y) + 0.06 * Math.sin(z * 9 + x * 7); p.setXYZ(i, x * k, y * k, z * k); } g.scale(o.a, o.b, o.h); g.computeVertexNormals(); return g.translate(o.x, o.y, o.z); }
      return foliage(o.a, o.b, o.h, o.x * 7 + o.y * 3 + o.z).translate(o.x, o.y, o.z);
    }
    case "lathe": { const g = new THREE.LatheGeometry(o.pts.map(([r, z]) => new THREE.Vector2(r, z)), Math.max(...o.pts.map((p) => p[0])) > 150 ? 36 : 20); g.rotateX(Math.PI / 2); return g.translate(o.x, o.y, o.z); }
    case "poly": { const s = new THREE.Shape(o.pts.map(([x, y]) => new THREE.Vector2(x, y))); return new THREE.ExtrudeGeometry(s, { depth: o.h, bevelEnabled: false }).translate(o.x, o.y, o.z); }
    case "side": { const g = new THREE.ExtrudeGeometry(new THREE.Shape(o.pts.map(([y, z]) => new THREE.Vector2(y, z))), { depth: o.w - 2 * (o.bevel ?? 0), bevelEnabled: !!o.bevel, bevelThickness: o.bevel, bevelSize: o.bevel, bevelOffset: -(o.bevel ?? 0), bevelSegments: 3 }); if (o.bevel) g.translate(0, 0, o.bevel); if (o.taper) { const p = g.attributes.position, Z = o.pts.map((q) => q[1]), a = Math.min(...Z), b = Math.max(...Z); for (let i = 0; i < p.count; i++) p.setZ(i, o.w / 2 + (p.getZ(i) - o.w / 2) * (1 - (o.taper * (p.getY(i) - a)) / (b - a))); g.computeVertexNormals(); } g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0))); return g.translate(o.x - o.w / 2, 0, o.z); }
    case "ring": { const g = new THREE.TorusGeometry(o.r, o.k, 8, o.r > 60 ? 40 : 20); if (o.axis === "x") g.rotateY(Math.PI / 2); else if (o.axis === "y") g.rotateX(Math.PI / 2); return g.translate(o.x, o.y, o.z); }
    case "tube": { const c = new THREE.CatmullRomCurve3(o.pts.map((p) => new THREE.Vector3(...p)), false, "catmullrom", 0.12); return new THREE.TubeGeometry(c, Math.max(2, (o.pts.length - 1) * (o.pts.length > 2 ? 5 : 1)), o.r, o.r > 25 ? 12 : 7).translate(o.x, o.y, o.z); }
    case "device": return null;
  }
}
/** Laub: viele kleine Blattbüschel auf einer Hülle; die Normalen zeigen nach außen, damit die Krone weich wirkt */
function foliage(a: number, b: number, h: number, seed: number): THREE.BufferGeometry {
  let s = Math.abs(Math.round(seed)) % 2147483646 + 1; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), n = 74, pos: number[] = [], nor: number[] = [], uv: number[] = [], v = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3(), q = new THREE.Vector3(), size = (a + b + h) / 3;
  const quad = (c: THREE.Vector3, u: THREE.Vector3, w: THREE.Vector3, m: THREE.Vector3) => { for (const [i, k] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { pos.push(c.x + u.x * i + w.x * k, c.y + u.y * i + w.y * k, c.z + u.z * i + w.z * k); nor.push(m.x, m.y, m.z); uv.push(0.12 + ((i + 1) / 2) * 0.88, 0.12 + ((k + 1) / 2) * 0.88); } };
  for (let i = 0; i < n; i++) { const z = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - z * z), t = i * 2.39996 + rnd() * 0.5; v.set(Math.cos(t) * r, Math.sin(t) * r, z); const k = 0.8 + rnd() * 0.26, e = size * (0.26 + rnd() * 0.12); q.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(1.1).add(v).normalize(); x.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(q).normalize().multiplyScalar(e); y.crossVectors(q, x); quad(new THREE.Vector3(v.x * a * k, v.y * b * k, v.z * h * k), x, y, v); }
  const core = new THREE.IcosahedronGeometry(0.74, 2), cp = core.attributes.position; for (let i = 0; i < cp.count; i++) { pos.push(cp.getX(i) * a, cp.getY(i) * b, cp.getZ(i) * h); v.set(cp.getX(i), cp.getY(i), cp.getZ(i)).normalize(); nor.push(v.x, v.y, v.z); uv.push(0.06, 0.02); } core.dispose();
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); return g;
}
function turn(g: THREE.BufferGeometry, o: Op): void { if (o.rx) g.rotateX(o.rx * RAD); if (o.ry) g.rotateY(o.ry * RAD); if (o.rz) g.rotateZ(o.rz * RAD); }

export function geometryOf(ops: Op[]): Geo {
  const parts = new Map<Cls, THREE.BufferGeometry[]>(), put = (m: Cls, g: THREE.BufferGeometry, c: THREE.Color) => { const l = parts.get(m) ?? []; l.push(paint(g, c)); parts.set(m, l); };
  for (const o of ops) {
    if (o.t === "device") {
      const b = buildDevice({ kind: o.kind, w: o.w, d: o.d, color: o.c });
      b.group.updateMatrixWorld(true);
      b.group.traverse((x) => { if (!(x instanceof THREE.Mesh) || !(x.material instanceof THREE.MeshStandardMaterial)) return; const m = x.material, g = (x.geometry as THREE.BufferGeometry).clone().applyMatrix4(x.matrixWorld); put(m.metalness > 0.3 ? "metall" : m.emissiveIntensity > 0.5 && m.emissive.getHex() ? "licht" : m.roughness < 0.45 ? "glanz" : "matt", g, m.color); });
      b.dispose(); continue;
    }
    const g = shape(o); if (!g) continue;
    if (o.m === "muster") { const p = g.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = p.getY(i); } g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); put("muster", g, white.set("#ffffff")); }
    else { if (o.m === "blatt" && !(o.t === "ball" && o.rough)) g.deleteAttribute("uv"); put(o.m, g, white.set(o.c)); }
  }
  const out: Geo = new Map();
  for (const [m, l] of parts) { const g = l.length === 1 ? l[0] : mergeGeometries(l, false); if (l.length > 1) l.forEach((x) => x.dispose()); g.computeBoundingSphere(); g.computeBoundingBox(); out.set(m, g); }
  return out;
}

/* ---------- Werkstoffe, einmal für alle ---------- */
let leaf: THREE.Texture | null = null;
function leafMap(): THREE.Texture {
  if (leaf) return leaf;
  // Büschel aus einzelnen Blättern; unten links ein weißes Feld für einfarbige Teile, daneben ein dunkles für das Innere der Krone
  const n = 256, c = document.createElement("canvas"); c.width = c.height = n; const g = c.getContext("2d")!; let s = 11; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 46; i++) { const a = r() * 7, q = Math.sqrt(r()) * 84, x = 144 + Math.cos(a) * q, y = 112 + Math.sin(a) * q, l = 16 + r() * 14, k = 150 + r() * 105; g.save(); g.translate(x, y); g.rotate(a + r() * 1.6); g.fillStyle = `rgb(${k},${k},${k * 0.94})`; g.beginPath(); g.moveTo(-l, 0); g.quadraticCurveTo(0, -l * 0.62, l, 0); g.quadraticCurveTo(0, l * 0.62, -l, 0); g.fill(); g.strokeStyle = "rgba(60,70,40,.35)"; g.beginPath(); g.moveTo(-l, 0); g.lineTo(l, 0); g.stroke(); g.restore(); }
  g.fillStyle = "#fff"; g.fillRect(0, n - 26, 10, 26); g.fillStyle = "#7d8276"; g.fillRect(10, n - 26, 16, 26);
  leaf = new THREE.CanvasTexture(c); leaf.minFilter = THREE.LinearFilter; leaf.generateMipmaps = false; leaf.colorSpace = THREE.SRGBColorSpace; return leaf;
}
const classMat = new Map<Cls, THREE.MeshStandardMaterial>();
export function materialOf(m: Cls): THREE.MeshStandardMaterial {
  let x = classMat.get(m); if (x) return x;
  const P: Record<Cls, THREE.MeshStandardMaterialParameters> = {
    matt: { roughness: 0.62, metalness: 0 }, glanz: { roughness: 0.18, metalness: 0.02 }, metall: { roughness: 0.32, metalness: 0.62 }, stoff: { roughness: 1, metalness: 0 }, muster: { roughness: 1 },
    glas: { roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }, licht: { roughness: 0.5, emissive: "#fff2d8", emissiveIntensity: 0.55 }, blatt: { roughness: 0.95, ...(m === "blatt" ? { map: leafMap() } : {}), alphaTest: 0.5, side: THREE.DoubleSide },
  };
  x = new THREE.MeshStandardMaterial({ vertexColors: true, ...P[m] }); classMat.set(m, x); return x;
}
const surf = new Map<string, THREE.MeshStandardMaterial>();
/** Handy, Tablet und schwache PCs: ohne Prägung und mit einfacherer Glättung, das spart den größten Teil der Rechenzeit je Bildpunkt */
export const lite = isWeak();
/** Oberfläche mit Muster; UV in mm */
export function surface(id: string, maxAniso = lite ? 2 : 8): THREE.MeshStandardMaterial {
  let m = surf.get(id); if (m) return m;
  const { fam } = parseMat(id), t = new THREE.CanvasTexture(picture(id, 1024));
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; t.repeat.set(1 / fam.w, 1 / fam.h);
  m = new THREE.MeshStandardMaterial({ map: t, roughness: fam.rough, metalness: fam.metal ?? 0, ...(fam.bump && !lite ? { bumpMap: t, bumpScale: fam.bump * 1.4 } : {}) });
  if (surf.size > 160) { const [k, old] = surf.entries().next().value!; old.map?.dispose(); old.dispose(); surf.delete(k); }
  surf.set(id, m); return m;
}
