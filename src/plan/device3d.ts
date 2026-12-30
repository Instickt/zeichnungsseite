/**
 * Geräte in 3D: Außengerät, Wandgerät, Deckenkassette, Truhengerät, Lüftungsgerät und Kondensatpumpe als erkennbare Körper.
 * Breite und Tiefe kommen aus dem Plan (oder sind der dortige Platzhalter). Höhe und Einzelheiten wie Lüfter, Gitter und
 * Lamellen sind nur Anschauung – neutral, ohne Marke, und zählen nirgends als Maß.
 * Einheit mm, z = Höhe, Ursprung = Mitte der Unterkante, Vorderseite zeigt nach −y.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { heatBody } from "../heizung/devices3d";
import { deviceHeight } from "./deviceHeight";
import { DEVICE_KIND } from "./elements";
import type { DeviceKind, DeviceMount } from "./model";
import { unpackTriangles, type OwnMesh } from "../ownPartMesh";
import { partnerSign } from "../partner/sign3d";

export interface DeviceLook { kind: DeviceKind; w: number; d: number; /** eigene Farbe aus dem Plan */ color?: string; mount?: DeviceMount | null }
export interface DeviceBody { group: THREE.Group; height: number; dispose(): void }


export type Look = "red" | "blue" | "case" | "trim" | "dark" | "deep" | "metal" | "brass" | "light";
const LOOK: Record<Look, THREE.MeshStandardMaterialParameters> = {
  case: { color: "#f3f5f6", roughness: 0.42, metalness: 0.02 },
  trim: { color: "#cfd4d8", roughness: 0.5, metalness: 0.05 },
  dark: { color: "#4a5158", roughness: 0.6, metalness: 0.1 },
  deep: { color: "#1d2125", roughness: 0.9, metalness: 0 },
  metal: { color: "#a9b0b6", roughness: 0.38, metalness: 0.35 },
  brass: { color: "#c49a4a", roughness: 0.35, metalness: 0.4 },
  red: { color: "#c9382e", roughness: 0.42, metalness: 0.05 },
  blue: { color: "#2f74c8", roughness: 0.42, metalness: 0.05 },
  light: { color: "#5fd08a", roughness: 0.4, metalness: 0, emissive: "#2fae62", emissiveIntensity: 0.6 },
};

/** sammelt Teile je Material und fasst sie zu wenigen Körpern zusammen (viele Lamellen, aber schnell zu zeichnen) */
export class Kit {
  private parts = new Map<Look, THREE.BufferGeometry[]>();
  add(look: Look, g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rot?: (g: THREE.BufferGeometry) => void): void {
    rot?.(g);
    g.translate(x, y, z);
    const q = g.index ? g.toNonIndexed() : g;
    if (q !== g) g.dispose();
    for (const n of Object.keys(q.attributes)) if (n !== "position" && n !== "normal") q.deleteAttribute(n);
    const l = this.parts.get(look) ?? [];
    l.push(q);
    this.parts.set(look, l);
  }
  /** Kasten mit gerundeten Kanten; Mitte bei x, y, z */
  box(look: Look, w: number, d: number, h: number, x: number, y: number, z: number, r = 0): void {
    const k = Math.min(r, w / 2 - 0.1, d / 2 - 0.1, h / 2 - 0.1);
    this.add(look, k > 1 ? new RoundedBoxGeometry(w, d, h, 4, k) : new THREE.BoxGeometry(w, d, h), x, y, z);
  }
  /** Scheibe/Walze quer zur Vorderseite (Achse = y) */
  disc(look: Look, r: number, depth: number, x: number, y: number, z: number, seg = 48): void { this.add(look, new THREE.CylinderGeometry(r, r, depth, seg), x, y, z); }
  /** Ring in der Ebene der Vorderseite */
  ring(look: Look, r: number, t: number, x: number, y: number, z: number): void { this.add(look, new THREE.TorusGeometry(r, t, 6, 56), x, y, z, (g) => g.rotateX(Math.PI / 2)); }
  /** Umriss in der Seitenansicht (y, z), über die Breite gezogen */
  profile(look: Look, w: number, shape: THREE.Shape, r = 0): void {
    const g = new THREE.ExtrudeGeometry(shape, { depth: w - 2 * r, bevelEnabled: r > 0, bevelSize: r, bevelThickness: r, bevelOffset: -r, bevelSegments: 4, curveSegments: 14 });
    // Shape liegt in (x, y) und wird nach z gezogen → (Breite, Tiefe, Höhe)
    g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)));
    this.add(look, g, -(w - 2 * r) / 2);
  }
  build(color: string | undefined): DeviceBody & { group: THREE.Group } {
    const group = new THREE.Group(), trash: { dispose(): void }[] = [];
    for (const [look, l] of this.parts) {
      const g = mergeGeometries(l, false); l.forEach((x) => x.dispose());
      const m = new THREE.MeshStandardMaterial({ ...LOOK[look], ...(look === "case" && color ? { color } : {}) });
      trash.push(g, m); group.add(new THREE.Mesh(g, m));
    }
    return { group, height: 0, dispose: () => trash.forEach((x) => x.dispose()) };
  }
}

function outdoor(k: Kit, w: number, d: number, h: number, mount?: DeviceMount | null, fans = 1): void {
  const foot = Math.min(45, h * 0.07), z0 = foot, H = h - foot, f = -d / 2, r = Math.min(w * 0.33, (H * 0.42) / (fans > 1 ? 1.85 : 1)), fx = -w / 2 + r + w * 0.045;
  k.box("case", w, d, H, 0, 0, z0 + H / 2, 16);
  // Deckel mit kleinem Überstand, Fuge darunter
  k.box("deep", w - 6, d - 6, 4, 0, 0, h - 34); k.box("case", w + 8, d + 8, 32, 0, 0, h - 16, 12);
  // Lüfter: Mulde, Flügel, Nabe, Schutzgitter
  for (const fz of fans > 1 ? [z0 + H * 0.26, z0 + H * 0.72] : [z0 + H * 0.5]) {
  k.disc("trim", r * 1.05, 8, fx, f - 2, fz); k.disc("deep", r, 10, fx, f - 3, fz);
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Shape(); s.moveTo(r * 0.16, -r * 0.1); s.bezierCurveTo(r * 0.45, -r * 0.42, r * 0.85, -r * 0.36, r * 0.92, -r * 0.05); s.bezierCurveTo(r * 0.86, r * 0.3, r * 0.45, r * 0.3, r * 0.16, r * 0.1);
    k.add("dark", new THREE.ExtrudeGeometry(s, { depth: 3, bevelEnabled: false, curveSegments: 14 }), fx, f - 9, fz, (g) => { g.rotateZ((i * Math.PI * 2) / 3 + 0.4); g.rotateX(Math.PI / 2); });
  }
  k.disc("dark", r * 0.2, 8, fx, f - 12, fz, 32);
  const n = Math.max(6, Math.round(r / 26));
  for (let i = 1; i <= n; i++) k.ring("trim", (r * i) / n, 2.2, fx, f - 20, fz);
  for (let i = 0; i < 12; i++) k.add("trim", new THREE.BoxGeometry(r, 3.4, 3.4), fx, f - 19, fz, (g) => { g.translate(r / 2, 0, 0); g.rotateY((i * Math.PI) / 6); });
  k.disc("trim", r * 0.14, 6, fx, f - 21, fz, 28);
  }
  // Fuge zum Technikteil, Griffmulde, Ventilabdeckung mit zwei Anschlüssen an der Seite
  const sx = fx + r * 1.05 + (w / 2 - fx - r * 1.05) * 0.16;
  k.box("trim", 3, 3, H - 60, sx, f - 0.5, z0 + (H - 40) / 2);
  const px = (sx + w / 2) / 2, pw = Math.max(20, (w / 2 - sx) * 0.62);
  k.box("trim", pw, 4, 26, px, f - 1, h - 90, 2); k.box("deep", pw * 0.86, 4, 14, px, f - 2.5, h - 90);
  for (let i = 0; i < 5; i++) k.box("trim", pw, 3, 4, px, f - 1, z0 + H * 0.2 + i * 14);
  const vz = z0 + H * 0.2; k.box("case", 34, d * 0.42, H * 0.3, w / 2 + 14, d * 0.12, vz + 20, 10);
  for (const [i, rr] of [[0, 13], [1, 9]] as const) { k.add("brass", new THREE.CylinderGeometry(rr, rr, 46, 6), w / 2 + 18, d * 0.02 + i * d * 0.17, vz - H * 0.13 - 14, (g) => g.rotateX(Math.PI / 2)); }
  // Wärmetauscher hinten und an der linken Seite: feine Lamellen
  for (let x = -w / 2 + 40; x < w / 2 - 60; x += 14) k.box("dark", 4, 6, H - 90, x, d / 2 + 1, z0 + H / 2 - 10);
  for (let y = -d / 2 + 60; y < d / 2 - 24; y += 14) k.box("dark", 6, 4, H - 90, -w / 2 - 1, y, z0 + H / 2 - 10);
  // Füße; Konsole nur, wenn sie im Plan angegeben ist
  for (const s of [-1, 1]) k.box("dark", 60, d + 40, foot, s * w * 0.32, 0, foot / 2, 6);
  if (mount === "boden") for (const s of [-1, 1]) k.box("dark", 90, d + 160, 70, s * w * 0.32, 0, -35, 8);
  if (mount === "wand") for (const s of [-1, 1]) { k.box("metal", 40, d + 90, 40, s * w * 0.32, 25, -20); k.box("metal", 40, 40, 380, s * w * 0.32, d / 2 + 50, 130); }
}

function wallUnit(k: Kit, w: number, d: number, h: number): void {
  const b = d / 2, f = -d / 2, s = new THREE.Shape();
  // Seitenansicht: gerader Rücken, gewölbte Front, unten schräg zum Luftauslass
  s.moveTo(b, 0); s.lineTo(b, h); s.lineTo(f + d * 0.3, h); s.bezierCurveTo(f + d * 0.08, h, f, h * 0.93, f, h * 0.8); s.lineTo(f, h * 0.34); s.bezierCurveTo(f, h * 0.2, f + d * 0.1, h * 0.12, f + d * 0.24, h * 0.06); s.lineTo(f + d * 0.62, 0); s.lineTo(b, 0);
  k.profile("case", w, s, 9);
  // Luftauslass mit Lamelle (leicht geöffnet) und senkrechten Leitblechen
  const a = Math.atan2(h * 0.17, d * 0.3), cx = f + d * 0.19, cz = h * 0.115, L = Math.hypot(h * 0.15, d * 0.33);
  const tilt = (dy: number) => (g: THREE.BufferGeometry) => { g.translate(0, 0, dy); g.rotateX(-a); };
  k.add("deep", new THREE.BoxGeometry(w * 0.9, L, 6), 0, cx, cz, tilt(-1));
  for (let x = -w * 0.42; x <= w * 0.42; x += w * 0.06) k.add("dark", new THREE.BoxGeometry(2.5, L * 0.8, 5), x, cx, cz, tilt(-4));
  k.add("case", new RoundedBoxGeometry(w * 0.89, L * 0.62, 7, 3, 3), 0, cx - 6, cz - 12, (g) => g.rotateX(-a + 0.42));
  // Fuge der Frontklappe, Ansauggitter oben, Anzeige
  k.box("trim", w - 14, 2.5, 3, 0, f - 0.4, h * 0.36);
  k.box("deep", w * 0.9, d * 0.5, 2, 0, b - d * 0.34, h + 0.2);
  for (let y = b - d * 0.57; y < b - d * 0.1; y += 9) k.box("trim", w * 0.9, 3.2, 4, 0, y, h + 1.5);
  for (let x = -w * 0.45; x <= w * 0.46; x += w * 0.1) k.box("trim", 4, d * 0.5, 4.5, x, b - d * 0.34, h + 1.5);
  k.box("light", 12, 2.5, 3.5, w * 0.4, f - 0.6, h * 0.42);
}

function cassette(k: Kit, w: number, d: number, h: number): void {
  // Blende sitzt unten in der Decke, das Gehäuse darüber
  const p = 28, W = w / 2, D = d / 2, s = Math.min(w, d);
  k.box("metal", w * 0.88, d * 0.88, h - p, 0, 0, p + (h - p) / 2, 6);
  for (const x of [-1, 1]) for (const y of [-1, 1]) k.box("dark", 44, 44, 6, x * w * 0.45, y * d * 0.45, h * 0.7);
  k.box("case", w, d, p, 0, 0, p / 2, 12);
  // vier Luftauslässe mit Lamellen, Ansauggitter in der Mitte
  const g = s * 0.29;
  for (const y of [-1, 1]) { k.box("deep", w * 0.6, s * 0.075, 4, 0, y * (D - s * 0.105), 0); k.add("case", new RoundedBoxGeometry(w * 0.59, s * 0.06, 5, 3, 2), 0, y * (D - s * 0.105), -6, (q) => q.rotateX(y * 0.38)); }
  for (const x of [-1, 1]) { k.box("deep", s * 0.075, d * 0.6, 4, x * (W - s * 0.105), 0, 0); k.add("case", new RoundedBoxGeometry(s * 0.06, d * 0.59, 5, 3, 2), x * (W - s * 0.105), 0, -6, (q) => q.rotateY(-x * 0.38)); }
  k.box("trim", g * 2 + 12, g * 2 + 12, 5, 0, 0, -1, 2); k.box("deep", g * 2, g * 2, 5, 0, 0, -2.5);
  for (let y = -g + 9; y < g; y += 16) k.box("trim", g * 2, 7, 4, 0, y, -5);
  for (const x of [-g / 3, g / 3]) k.box("trim", 5, g * 2, 5, x, 0, -5);
}

function floorUnit(k: Kit, w: number, d: number, h: number): void {
  const f = -d / 2;
  k.box("dark", w * 0.94, d * 0.86, 40, 0, d * 0.04, 20);
  k.box("case", w, d, h - 30, 0, 0, 30 + (h - 30) / 2, 22);
  // Luftauslass oben
  k.box("deep", w * 0.84, d * 0.4, 3, 0, 0, h + 0.2);
  for (let y = -d * 0.17; y <= d * 0.18; y += 13) k.add("trim", new THREE.BoxGeometry(w * 0.84, 3, 12), 0, y, h + 3, (g) => g.rotateX(0.5));
  for (let x = -w * 0.42; x <= w * 0.43; x += w * 0.14) k.box("trim", 4, d * 0.4, 6, x, 0, h + 1);
  // Frontplatte mit Fugen, Ansaugung unten, zweiter schmaler Auslass, Anzeige
  k.box("trim", w - 40, 3, 3, 0, f - 0.4, h * 0.84); k.box("trim", w - 40, 3, 3, 0, f - 0.4, h * 0.3);
  k.box("deep", w * 0.84, 4, h * 0.15, 0, f - 0.6, h * 0.18);
  for (let z = h * 0.115; z < h * 0.255; z += 12) k.add("trim", new THREE.BoxGeometry(w * 0.84, 8, 3), 0, f - 3, z, (g) => g.rotateX(0.35));
  k.box("light", 12, 2.5, 3.5, w * 0.38, f - 0.6, h * 0.89);
}

function ventilation(k: Kit, w: number, d: number, h: number): void {
  const f = -d / 2, e = 26, foot = 60, z0 = foot, H = h - foot, n = Math.max(2, Math.round(w / 600));
  k.box("case", w - 12, d - 12, H - 12, 0, 0, z0 + H / 2);
  // Rahmen aus Profilen
  for (const y of [-1, 1]) for (const z of [z0 + e / 2, h - e / 2]) k.box("metal", w, e, e, 0, y * (d - e) / 2, z, 4);
  for (const x of [-1, 1]) for (const z of [z0 + e / 2, h - e / 2]) k.box("metal", e, d, e, x * (w - e) / 2, 0, z, 4);
  for (const x of [-1, 1]) for (const y of [-1, 1]) { k.box("metal", e, e, H, x * (w - e) / 2, y * (d - e) / 2, z0 + H / 2, 4); k.box("dark", 70, 70, foot, x * (w / 2 - 50), y * (d / 2 - 50), foot / 2, 5); }
  // Türen mit Scharnieren und Griffen
  const tw = (w - 2 * e) / n;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + e + tw * (i + 0.5);
    k.box("trim", tw - 12, 10, H - 2 * e - 12, x, f + 2, z0 + H / 2, 5);
    k.box("dark", 16, 22, H * 0.2, x + tw / 2 - 34, f - 12, z0 + H / 2, 6);
    for (const s of [-1, 1]) k.box("dark", 12, 12, 46, x - tw / 2 + 16, f - 5, z0 + H / 2 + s * H * 0.3, 4);
  }
}

function pump(k: Kit, w: number, d: number, h: number): void {
  k.box("dark", w, d, h * 0.5, 0, 0, h * 0.25, 8); k.box("case", w * 0.98, d * 0.98, h * 0.52, 0, 0, h * 0.72, 10);
  for (const s of [-1, 1]) k.add("metal", new THREE.CylinderGeometry(h * 0.07, h * 0.07, 24, 16), s * w * 0.28, 0, h + 8, (g) => g.rotateX(Math.PI / 2));
  k.box("light", 9, 2.5, 3, w * 0.34, -d / 2, h * 0.8);
}

function slimCassette(k: Kit, w: number, d: number, h: number): void {
  const p = 26, f = -d / 2;
  k.box("metal", w * 0.9, d * 0.84, h - p, 0, 0, p + (h - p) / 2, 6); k.box("case", w, d, p, 0, 0, p / 2, 12);
  k.box("deep", w * 0.82, d * 0.15, 4, 0, f + d * 0.17, 0); k.add("case", new RoundedBoxGeometry(w * 0.81, d * 0.12, 5, 3, 2), 0, f + d * 0.17, -7, (g) => g.rotateX(0.35));
  k.box("deep", w * 0.82, d * 0.4, 4, 0, d * 0.12, 0); for (let y = -d * 0.06; y < d * 0.31; y += 15) k.box("trim", w * 0.82, 6, 5, 0, y, -2);
  k.box("light", 12, 3, 3, w * 0.45, f + d * 0.17, -1);
}
function ceilingUnit(k: Kit, w: number, d: number, h: number): void {
  const b = d / 2, f = -d / 2, s = new THREE.Shape();
  s.moveTo(b, h * 0.1); s.lineTo(b, h); s.lineTo(f + 20, h); s.quadraticCurveTo(f, h, f, h * 0.86); s.lineTo(f, h * 0.6); s.quadraticCurveTo(f + d * 0.04, h * 0.2, f + d * 0.22, 0); s.lineTo(b - 20, 0); s.closePath(); k.profile("case", w, s, 10);
  const a = Math.atan2(h * 0.55, d * 0.2); k.add("deep", new THREE.BoxGeometry(w * 0.86, Math.hypot(h * 0.42, d * 0.14), 6), 0, f + d * 0.09, h * 0.3, (g) => g.rotateX(-a)); k.add("case", new RoundedBoxGeometry(w * 0.85, h * 0.32, 7, 3, 3), 0, f + d * 0.075, h * 0.27, (g) => g.rotateX(-a + 0.35));
  for (let y = -d * 0.12; y < d * 0.36; y += 18) k.box("trim", w * 0.84, 8, 4, 0, y, -1); k.box("light", 12, 3, 3, w * 0.42, f - 0.5, h * 0.72);
}
function ductUnit(k: Kit, w: number, d: number, h: number): void {
  const f = -d / 2; k.box("metal", w, d * 0.8, h, 0, 0, h / 2, 5);
  // Ausblasstutzen vorn, Ansaugung hinten
  for (const s of [-1, 1]) { k.box("metal", w * 0.84, d * 0.1, h * 0.68, 0, s * d * 0.45, h / 2, 2); k.box("deep", w * 0.8, 6, h * 0.6, 0, s * (d / 2 - 1), h / 2); }
  for (let x = -w * 0.36; x < w * 0.4; x += w * 0.09) k.box("trim", 5, 8, h * 0.6, x, f - 1, h / 2);
  k.box("trim", 60, d * 0.36, h * 0.7, w / 2 + 28, 0, h / 2, 4); for (const y of [-d * 0.26, d * 0.26]) for (const x of [-1, 1]) k.box("dark", 44, 40, 6, x * (w / 2 + 18), y, h * 0.86);
  for (const [z, r] of [[h * 0.32, 13], [h * 0.56, 9]] as const) k.add("brass", new THREE.CylinderGeometry(r, r, 70, 18), -w / 2 - 30, d * 0.12, z, (g) => g.rotateZ(Math.PI / 2));
}
function columnUnit(k: Kit, w: number, d: number, h: number): void {
  const f = -d / 2; k.box("dark", w * 0.94, d * 0.9, 50, 0, 0, 25); k.box("case", w, d, h - 40, 0, 0, 40 + (h - 40) / 2, 26);
  k.box("deep", w * 0.82, 6, h * 0.2, 0, f - 1, h * 0.84); for (let z = h * 0.755; z < h * 0.935; z += 26) k.add("case", new THREE.BoxGeometry(w * 0.82, 16, 5), 0, f - 6, z, (g) => g.rotateX(0.5));
  k.box("dark", w * 0.44, 5, 60, 0, f - 1, h * 0.68, 2); k.box("light", 34, 3, 9, 0, f - 4, h * 0.68); k.box("deep", w * 0.82, 6, h * 0.34, 0, f - 1, h * 0.24); for (let z = h * 0.08; z < h * 0.41; z += 24) k.box("trim", w * 0.82, 9, 9, 0, f - 3, z);
}
function branchBox(k: Kit, w: number, d: number, h: number): void {
  k.box("metal", w, d, h, 0, 0, h / 2, 6); k.box("trim", w * 0.9, 5, h * 0.8, 0, -d / 2 - 1, h / 2, 2);
  for (const z of [h * 0.35, h * 0.68]) { for (let i = 0; i < 4; i++) k.add("brass", new THREE.CylinderGeometry(9, 9, 60, 14), w / 2 + 28, -d * 0.33 + i * d * 0.22, z, (g) => g.rotateZ(Math.PI / 2)); k.add("brass", new THREE.CylinderGeometry(12, 12, 60, 14), -w / 2 - 28, 0, z, (g) => g.rotateZ(Math.PI / 2)); }
}

/** Körper eines Geräts; Aufrufer setzt Lage und Drehung */
export function buildDevice(o: DeviceLook): DeviceBody {
  const k = new Kit(), h = deviceHeight(o.kind, o.w, o.d);
  switch (o.kind) {
    case "aussengeraet": outdoor(k, o.w, o.d, h, o.mount); break;
    case "wandgeraet": wallUnit(k, o.w, o.d, h); break;
    case "kassette": cassette(k, o.w, o.d, h); break;
    case "truhengeraet": floorUnit(k, o.w, o.d, h); break;
    case "aussengeraet-gross": outdoor(k, o.w, o.d, h, o.mount, 2); break;
    case "einweg-kassette": slimCassette(k, o.w, o.d, h); break;
    case "deckengeraet": ceilingUnit(k, o.w, o.d, h); break;
    case "kanalgeraet": ductUnit(k, o.w, o.d, h); break;
    case "standgeraet": columnUnit(k, o.w, o.d, h); break;
    case "verteiler": branchBox(k, o.w, o.d, h); break;
    case "lueftungsgeraet": ventilation(k, o.w, o.d, h); break;
    case "kondensatpumpe": pump(k, o.w, o.d, h); break;
    default: if (heatBody(k, o.kind, o.w, o.d, h)) break; k.box("case", o.w, o.d, h, 0, 0, h / 2, 14); k.box("trim", o.w * 0.86, 4, h * 0.7, 0, -o.d / 2 - 0.5, h / 2, 2);
  }
  // Die Standardfarbe gehört zum Symbol im Plan; nur eine selbst gewählte Farbe färbt das Gehäuse
  const own = o.color && o.color.toLowerCase() !== DEVICE_KIND[o.kind].color.toLowerCase() ? o.color : undefined;
  const body = k.build(own), sign = partnerSign(o, h);
  if (sign) body.group.add(sign.mesh);
  return { ...body, dispose: () => { body.dispose(); sign?.dispose(); }, height: h };
}

/** eigenes Teil aus dem 3D-CAD oder eine Baugruppe, auf Breite und Tiefe aus dem Plan gezogen */
export function partBody(m: OwnMesh, w: number, d: number): DeviceBody {
  const g = new THREE.BufferGeometry(), pos = unpackTriangles(m.tri).slice(), col = new Float32Array(pos.length), c = new THREE.Color(m.cols?.[0]?.[1] || "#a9b0b6"); let run = 1;
  for (let i = 0; i < pos.length; i += 3) { pos[i] *= w / m.w; pos[i + 1] *= d / m.d; if (m.cols?.[run] && i >= m.cols[run][0] * 9) c.set(m.cols[run++][1]); c.toArray(col, i); }
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15, side: THREE.DoubleSide }), group = new THREE.Group(); group.add(new THREE.Mesh(g, mat));
  return { group, height: m.h, dispose: () => { g.dispose(); mat.dispose(); } };
}
