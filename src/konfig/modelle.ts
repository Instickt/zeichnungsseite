/** 3D-Modelle der Konfiguratoren: Raum mit Regalen, Tür mit Scharnieren, Öffnung mit Streifenvorhang. Alles aus einfachen Körpern, mit dem Logo des Lieferanten. */
import * as THREE from "three";
import { box, mat, type Scene3, type Tag } from "./buehne";
import type { Result } from "./eigen";
import { curtain, doorLoad, doorOf, type Curtain, type Door, type Plan, type Room, type Wall } from "./kern";

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const M = {
  floor: mat(0xd3dbe0, { roughness: 0.9 }), wall: mat(0xf7f9fa, { roughness: 0.7 }), seam: mat(0xd5dde2), steel: mat(0xc9ced2, { metalness: 0.75, roughness: 0.32 }), post: mat(0xb9c1c7, { metalness: 0.55, roughness: 0.4 }), board: mat(0xe4e8eb, { metalness: 0.2, roughness: 0.5 }), dark: mat(0x2b3238, { roughness: 0.5 }),
  strip: new THREE.MeshPhysicalMaterial({ color: 0xbfe3f2, transparent: true, opacity: 0.36, roughness: 0.12, side: THREE.DoubleSide, depthWrite: false, clearcoat: 1, envMapIntensity: 1.6 }),
};
const GOODS = [0xe0a458, 0x5b8fb0, 0x7aa874, 0xc9c2b4, 0xb8604c].map((c) => mat(c, { roughness: 0.85 }));
let sign: { tex: THREE.Texture; ratio: number } | null = null, accent = mat(0x1f6fb2);
/** Logo und Farbe des Lieferanten; das Bild muss geladen sein */
export function brand(img: HTMLImageElement | null, color: string): void {
  accent = mat(color, { roughness: 0.5 }); if (!img?.naturalWidth) return;
  // Vektorlogos haben keine feste Größe: erst in ein Bild zeichnen, dann bleibt es überall scharf
  const c = document.createElement("canvas"), k = Math.min(1024 / img.naturalWidth, 512 / img.naturalHeight); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k)); c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; sign = { tex, ratio: c.width / c.height };
}
/** Schild mit Logo, Blick nach vorn (+z), höchstens w × h Meter */
function plate(to: THREE.Object3D, w: number, h: number, x: number, y: number, z: number): void {
  if (!sign) return; const b = Math.min(w, h * sign.ratio), t = b / sign.ratio, pad = Math.min(0.035, t * 0.25);
  box(to, M.wall, b + 2 * pad, t + 2 * pad, 0.012, x, y, z); const m = new THREE.Mesh(new THREE.PlaneGeometry(b, t), new THREE.MeshBasicMaterial({ map: sign.tex, transparent: true, toneMapped: false })); m.position.set(x, y, z + 0.008); to.add(m);
}
/** ein Regal, Mitte unten im Ursprung, Länge entlang x */
export function rack(l: number, t: number, h: number, n: number, seed = 1): THREE.Group {
  const g = new THREE.Group(), P = 0.032; for (const x of [-1, 1]) for (const z of [-1, 1]) box(g, M.post, P, h, P, x * (l / 2 - P / 2), h / 2, z * (t / 2 - P / 2));
  let q = (seed * 7 + 3) % 11;
  for (let i = 0; i < n; i++) {
    const y = 0.14 + ((h - 0.2) * i) / Math.max(1, n - 1), free = i < n - 1 ? (h - 0.2) / (n - 1) - 0.07 : 0.34;
    box(g, M.board, l - 0.01, 0.024, t - 0.01, 0, y, 0); for (const z of [-1, 1]) box(g, M.post, l - P * 2, 0.045, 0.016, 0, y - 0.012, z * (t / 2 - 0.008));
    let x = -l / 2 + 0.06; if (free < 0.1) continue;
    for (;;) { const w = 0.2 + (q % 4) * 0.055, b = Math.min(free, 0.13 + ((q * 5) % 7) * 0.036); q = (q * 5 + 3) % 11; if (x + w > l / 2 - 0.05) break; if (q % 5) { const o = box(g, GOODS[(q + i) % 5], w, b, Math.min(t - 0.08, 0.28 + (q % 3) * 0.05), x + w / 2, y + 0.012 + b / 2, 0); if (q % 2) box(o, M.wall, 0.45, 0.35, 0.01, 0, 0.05, 0.501); } x += w + 0.03; }
  }
  return g;
}
export function showRoom(s: Scene3, r: Room, p: Plan): void {
  const g = new THREE.Group(), B = r.b / 1000, T = r.t / 1000, H = Math.max(2.5, r.hoch / 1000 + 0.45), D = 0.08, tags: Tag[] = [], sides: { g: THREE.Group; n: THREE.Vector3; at: THREE.Vector3 }[] = [];
  box(g, M.floor, B + 2 * D, 0.1, T + 2 * D, 0, -0.05, 0);
  const wall = (n: THREE.Vector3, at: THREE.Vector3, len: number) => { const w = new THREE.Group(), turn = n.x !== 0; w.position.copy(at); if (turn) w.rotation.y = (Math.PI / 2) * Math.sign(n.x); else if (n.z < 0) w.rotation.y = Math.PI; const k = box(w, M.wall, len, H, D, 0, H / 2, -D / 2); k.castShadow = false; for (let i = 1; i < Math.round(len); i++) box(w, M.seam, 0.006, H, D + 0.004, -len / 2 + (len * i) / Math.round(len), H / 2, -D / 2).castShadow = false; g.add(w); sides.push({ g: w, n, at }); return w; };
  const back = wall(V(0, 0, 1), V(0, 0, -T / 2), B + 2 * D); wall(V(1, 0, 0), V(-B / 2, 0, 0), T); wall(V(-1, 0, 0), V(B / 2, 0, 0), T);
  plate(back, Math.min(1.5, B * 0.5), 0.26, 0, H - 0.24, 0.007);
  // Tür als Schwelle mit offenem Blatt, damit man von vorn hineinsieht
  const d = doorOf(r), x0 = d.x / 1000 - B / 2, w = d.b / 1000; box(g, accent, w, 0.014, D + 0.04, x0 + w / 2, 0.007, T / 2 + D / 2);
  const leaf = new THREE.MeshPhysicalMaterial({ color: 0xcfe2ea, transparent: true, opacity: 0.5, roughness: 0.3, depthWrite: false }), wing = box(g, leaf, 0.05, 2, w, x0 - 0.025, 1, T / 2 + D + w / 2); wing.castShadow = false; box(g, M.dark, 0.05, 0.2, 0.03, x0 + 0.02, 1.02, T / 2 + D + w - 0.09);
  for (const u of p.units) {
    const m = rack(u.l / 1000, r.tief / 1000, r.hoch / 1000, r.boeden + r.mehr, u.nr), turn: Record<Wall, number> = { h: 0, l: Math.PI / 2, r: -Math.PI / 2, m: Math.PI / 2 }, cx = (u.x + u.bx / 2) / 1000 - B / 2, cz = (u.y + u.by / 2) / 1000 - T / 2;
    m.position.set(cx, 0, cz); m.rotation.y = turn[u.w]; g.add(m); tags.push({ text: `${Math.round(u.l / 10)} cm`, at: V(cx, r.hoch / 1000 + 0.2, cz) });
  }
  walls = sides; cam = s.camera; const size = Math.hypot(B, T + 0.5, H * 0.9) / 2; s.show(g, { key: `raum:${r.b},${r.t},${H}`, size, mid: V(0, H * 0.36, 0.1), from: V(0.38, 0.72, 1), tags });
}
let walls: { g: THREE.Group; n: THREE.Vector3; at: THREE.Vector3 }[] = [], cam: THREE.Camera | null = null;
/** Wände, auf deren Rückseite man schaut, werden ausgeblendet */
export const hideWalls = (): void => { if (cam) for (const w of walls) w.g.visible = cam.position.clone().sub(w.at).dot(w.n) > 0; };

/** Wandstück mit Öffnung b × h, Vorderseite bei z = 0 */
function opening(g: THREE.Object3D, b: number, h: number, D = 0.12): { W: number; H: number } {
  const side = 0.55, top = 0.5, W = b + 2 * side, H = h + top; const s = new THREE.Shape([[-W / 2, 0], [-b / 2, 0], [-b / 2, h], [b / 2, h], [b / 2, 0], [W / 2, 0], [W / 2, H], [-W / 2, H]].map(([x, y]) => new THREE.Vector2(x, y))), m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: D, bevelEnabled: false }), M.wall); m.position.z = -D; m.castShadow = m.receiveShadow = true; g.add(m); box(g, M.floor, W + 0.4, 0.06, 2.6, 0, -0.03, -0.1); return { W, H };
}
let opened = false;
export function showDoor(s: Scene3, t: Door): void {
  const g = new THREE.Group(), b = t.b / 1000, h = t.h / 1000, d = Math.max(0.01, Math.min(0.2, t.d / 1000)), { n, kg } = doorLoad(t), left = t.seite === "links" ? 1 : -1, { H } = opening(g, b - 0.04, h - 0.02), wing = new THREE.Group();
  const skin = t.art === "glas" ? new THREE.MeshPhysicalMaterial({ color: 0xc4e4e6, transparent: true, opacity: 0.38, roughness: 0.05, clearcoat: 1 }) : mat({ kuehl: 0xf3f6f8, holz: 0xb98d5f, stahl: 0x9aa6af }[t.art], { roughness: t.art === "holz" ? 0.7 : 0.35, metalness: t.art === "stahl" ? 0.3 : 0 });
  for (const x of [-1, 1]) box(g, M.steel, 0.06, h + 0.05, 0.03, x * (b / 2 + 0.02), h / 2, 0.012); box(g, M.steel, b + 0.1, 0.06, 0.03, 0, h + 0.02, 0.012);
  // Drehpunkt an der Bandseite; die Tür schlägt außen auf
  const X = -left * (b / 2); wing.position.set(X, 0, 0.03); box(wing, skin, b, h, d, (left * b) / 2, h / 2 + 0.01, d / 2);
  const f = d + 0.012; box(wing, M.steel, 0.03, 0.3, 0.02, left * (b - 0.09), 1.05, f + 0.045); for (const y of [0.93, 1.17]) box(wing, M.steel, 0.024, 0.024, 0.05, left * (b - 0.09), y, f + 0.02);
  plate(wing, b * 0.5, h * 0.12, (left * b) / 2, h * 0.76, d + 0.006);
  const pin = new THREE.CylinderGeometry(0.014, 0.014, 0.15, 20), at = n === 3 ? [0.14, 0.5, 0.86] : [0.14, 0.86], tags: Tag[] = [];
  for (const k of at) { const y = h * k, c = new THREE.Mesh(pin, accent); c.position.set(X, y, 0.03 + d + 0.014); c.castShadow = true; g.add(c); box(g, M.steel, 0.075, 0.11, 0.012, X - left * 0.055, y, 0.034); box(g, M.steel, 0.02, 0.11, d + 0.02, X - left * 0.018, y, 0.03 + d / 2); box(wing, accent, 0.15, 0.085, 0.014, left * 0.09, y, d + 0.008); for (const q of [0.06, 0.13]) box(wing, M.dark, 0.012, 0.012, 0.004, left * q, y, d + 0.017); }
  tags.push({ text: `rund ${kg} kg`, at: V((left * b) / 6, h * 0.45, d + 0.2) }); g.add(wing);
  const pose = (a: number) => (wing.rotation.y = -left * a), goal = 0.62; pose(opened ? goal : 0);
  s.show(g, { key: `tuer:${t.b},${t.h},${t.seite}`, size: Math.max(H, b + 1.1) / 2 + 0.1, mid: V(0, H / 2 - 0.05, 0), from: V(left * -0.55, 0.22, 1), tags });
  if (!opened) { opened = true; s.run((x) => { const e = Math.min(1, x / 1.6); pose(goal * (1 - (1 - e) ** 3)); return e < 1; }); }
}
export function showCurtain(s: Scene3, c: Curtain): void {
  const g = new THREE.Group(), v = curtain(c), b = c.b / 1000, h = c.h / 1000, { H, W } = opening(g, b, h, 0.16), z = c.lage === "vor" ? 0.045 : -0.08, rail = v.schiene / 1000, len = v.lang / 1000, top = c.lage === "vor" ? h + 0.075 : h - 0.03, w = c.w / 1000;
  // dahinter ein Raum mit Ware, damit man die Streifen sieht
  const room = rack(Math.min(1.6, Math.max(0.9, b * 0.8)), 0.45, 1.8, 4, 5); room.position.set(b * 0.12, 0, -1); g.add(room);
  box(g, M.steel, rail, 0.05, 0.05, 0, top + 0.012, z); box(g, accent, rail, 0.012, 0.054, 0, top + 0.043, z); plate(g, Math.min(1.1, b * 0.6), 0.2, 0, h + 0.31, 0.007);
  const strips: THREE.Mesh[] = [];
  for (let i = 0; i < v.n; i++) { const geo = new THREE.PlaneGeometry(w, len, 4, 16), p = geo.attributes.position as THREE.BufferAttribute; for (let k = 0; k < p.count; k++) { const x = p.getX(k) / w; p.setZ(k, 0.012 * (1 - 4 * x * x)); p.setY(k, p.getY(k) - len / 2); } geo.computeVertexNormals(); const m = new THREE.Mesh(geo, M.strip); m.position.set(-rail / 2 + w / 2 + (i * v.step) / 1000, top, z + (i % 2 ? 0.014 : 0)); m.castShadow = false; m.renderOrder = i % 2; g.add(m); strips.push(m); box(m, M.steel, w * 0.7, 0.035, 0.006, 0, -0.005, 0.012); }
  s.show(g, { key: `vorhang:${c.b},${c.h}`, size: Math.max(H, W) / 2 + 0.15, mid: V(0, H / 2 - 0.05, 0), from: V(-0.5, 0.2, 1), tags: [{ text: `${v.n} Streifen`, at: V(0, h * 0.45, 0.25) }] });
  s.run((t) => { const a = Math.max(0, 1 - t / 3.2) ** 2 * 0.09; strips.forEach((m, i) => (m.rotation.x = a * Math.sin(t * 3.4 + i * 0.55))); return t < 3.2; });
}
const paint = new Map<string, THREE.Material>();
/** Eigener Konfigurator: Körper aus seiner Beschreibung, in mm um die Mitte, y nach oben */
export function showOwn(s: Scene3, id: string, r: Result): void {
  const g = new THREE.Group(), all = new THREE.Box3(), k = 0.001;
  for (const o of r.shapes) {
    if (!paint.has(o.farbe)) paint.set(o.farbe, o.farbe === "glas" ? new THREE.MeshPhysicalMaterial({ color: 0xc4e4e6, transparent: true, opacity: 0.38, roughness: 0.05, clearcoat: 1 }) : mat(/^#[0-9a-f]{6}$/i.test(o.farbe) ? o.farbe : 0xc9ced2, { roughness: 0.5 }));
    const m = o.farbe === "marke" ? accent : paint.get(o.farbe)!, at = V(o.x * k, o.y * k, o.z * k), size = V(o.b * k, o.h * k, o.t * k);
    if (o.form === "kasten") box(g, m, size.x, size.y, size.z, at.x, at.y, at.z);
    else { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 32), m), len = { x: size.x, y: size.y, z: size.z }[o.achse], [p, q] = o.achse === "x" ? [size.y, size.z] : o.achse === "y" ? [size.x, size.z] : [size.x, size.y]; c.scale.set(p, len, q); if (o.achse === "x") c.rotation.z = Math.PI / 2; if (o.achse === "z") c.rotation.x = Math.PI / 2; c.position.copy(at); c.castShadow = c.receiveShadow = true; g.add(c); }
    all.expandByPoint(at.clone().addScaledVector(size, 0.5)).expandByPoint(at.clone().addScaledVector(size, -0.5));
  }
  if (all.isEmpty()) all.set(V(-0.5, 0, -0.5), V(0.5, 1, 0.5)); const d = all.getSize(V(0, 0, 0)), mid = all.getCenter(V(0, 0, 0)), wide = Math.max(d.x, d.y, d.z);
  if (r.sign) plate(g, r.sign.b * k, r.sign.h * k, r.sign.x * k, r.sign.y * k, r.sign.z * k);
  box(g, M.floor, d.x + wide * 0.5, wide * 0.02, d.z + wide * 0.5, mid.x, all.min.y - wide * 0.01, mid.z);
  s.show(g, { key: `eigen-${id}:${d.toArray().map((x) => x.toFixed(2)).join()}`, size: d.length() / 2 + wide * 0.08, mid, from: V(-0.55, 0.4, 1) });
}
