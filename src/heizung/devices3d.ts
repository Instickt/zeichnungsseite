/**
 * Geräte rund um die Wärmepumpe in 3D, neutral und ohne Marke. Wie in device3d.ts: Einheit mm, z = Höhe,
 * Ursprung = Mitte der Unterkante, Vorderseite zeigt nach −y. Höhe und Einzelheiten sind nur Anschauung.
 */
import * as THREE from "three";
import type { DeviceKind } from "../plan/model";
import type { Kit } from "../plan/device3d";

/** kleine Teile: nur Bild in der Liste, kein Gerät im Plan */
export type SmallKind = "pumpengruppe" | "umschaltventil" | "sicherheitsgruppe" | "schlammabscheider" | "raumthermostat";
export const SMALL_MM: Record<SmallKind, { w: number; d: number }> = { pumpengruppe: { w: 250, d: 230 }, umschaltventil: { w: 130, d: 80 }, sicherheitsgruppe: { w: 220, d: 70 }, schlammabscheider: { w: 120, d: 120 }, raumthermostat: { w: 86, d: 26 } };

export function heatHeight(k: DeviceKind | SmallKind, w: number, d: number): number | null {
  const m = Math.min(w, d);
  switch (k) {
    case "waermepumpe": return Math.min(1500, w * 0.86);
    case "wp-innen": return 1750;
    case "pufferspeicher": return m * 1.9;
    case "warmwasserspeicher": return m * 2.7;
    case "heizkreisverteiler": return 620;
    case "ausdehnungsgefaess": return m * 1.35;
    case "heizkoerper": return 600;
    case "pumpengruppe": return 400;
    case "umschaltventil": return 170;
    case "sicherheitsgruppe": return 190;
    case "schlammabscheider": return 230;
    case "raumthermostat": return 86;
    default: return null;
  }
}

/** Rohr senkrecht (z) oder waagrecht */
const tube = (k: Kit, look: Parameters<Kit["add"]>[0], r: number, l: number, x: number, y: number, z: number, axis: "x" | "y" | "z" = "z", seg = 24) =>
  k.add(look, new THREE.CylinderGeometry(r, r, l, seg), x, y, z, (g) => { if (axis === "z") g.rotateX(Math.PI / 2); else if (axis === "x") g.rotateZ(Math.PI / 2); });
/** runder Körper mit gewölbtem Boden und Deckel */
function tank(k: Kit, look: Parameters<Kit["add"]>[0], r: number, z0: number, z1: number, dome: number): void {
  const p: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) { const a = (i / 10) * (Math.PI / 2); p.push(new THREE.Vector2(Math.max(0.01, r * Math.sin(a)), z0 + dome * (1 - Math.cos(a)))); }
  for (let i = 0; i <= 10; i++) { const a = (i / 10) * (Math.PI / 2); p.push(new THREE.Vector2(Math.max(0.01, r * Math.cos(a)), z1 - dome * (1 - Math.sin(a)))); }
  k.add(look, new THREE.LatheGeometry(p, 72), 0, 0, 0, (g) => g.rotateX(Math.PI / 2));
}

function heatPump(k: Kit, w: number, d: number, h: number): void {
  const f = -d / 2, foot = 60, H = h - foot, z = foot + H / 2;
  k.box("case", w, d, H, 0, 0, z, 26);
  // breite dunkle Front mit waagrechten Lamellen, dahinter der große Lüfter
  const gw = w * 0.9, gh = H * 0.8, r = Math.min(gw, gh) * 0.46;
  k.box("deep", gw, 10, gh, 0, f - 1, z, 5);
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Shape(); s.moveTo(r * 0.14, -r * 0.1); s.bezierCurveTo(r * 0.45, -r * 0.4, r * 0.85, -r * 0.32, r * 0.95, -r * 0.02); s.bezierCurveTo(r * 0.85, r * 0.24, r * 0.45, r * 0.24, r * 0.14, r * 0.1);
    k.add("dark", new THREE.ExtrudeGeometry(s, { depth: 3, bevelEnabled: false, curveSegments: 12 }), 0, f - 8, z, (g) => { g.rotateZ((i * Math.PI * 2) / 5); g.rotateX(Math.PI / 2); });
  }
  k.disc("dark", r * 0.18, 8, 0, f - 10, z, 32); k.ring("dark", r, 5, 0, f - 8, z);
  const n = Math.round(gh / 36);
  for (let i = 0; i <= n; i++) k.add("dark", new THREE.BoxGeometry(gw, 16, 5), 0, f - 18, z - gh / 2 + (gh * i) / n, (g) => g.rotateX(0.5));
  for (const s of [-1, 0, 1]) k.box("dark", 8, 14, gh, s * gw * 0.49, f - 18, z);
  // Deckel mit Überstand, Lamellen hinten, zwei Wasseranschlüsse, Füße
  k.box("dark", w + 12, d + 12, 26, 0, 0, h - 8, 10);
  for (let x = -w / 2 + 50; x < w / 2 - 40; x += 16) k.box("dark", 5, 6, H - 100, x, d / 2 + 1, z);
  tube(k, "red", 17, 60, w / 2 - 70, d / 2 + 30, foot + 160, "y"); tube(k, "blue", 17, 60, w / 2 - 70, d / 2 + 30, foot + 90, "y");
  for (const s of [-1, 1]) k.box("dark", 90, d + 60, foot, s * w * 0.34, 0, foot / 2, 8);
}
function indoor(k: Kit, w: number, d: number, h: number): void {
  const f = -d / 2;
  k.box("dark", w * 0.94, d * 0.92, 50, 0, 0, 25); k.box("case", w, d, h - 40, 0, 0, 40 + (h - 40) / 2, 20);
  k.box("trim", w - 30, 3, 4, 0, f - 0.6, h * 0.66);
  k.box("deep", w * 0.42, 6, h * 0.07, 0, f - 1.5, h * 0.76, 3); k.box("light", w * 0.05, 3, h * 0.008, w * 0.12, f - 5, h * 0.76);
  [["red", -0.3], ["blue", -0.1], ["red", 0.1], ["blue", 0.3]].forEach(([c, x]) => tube(k, c as "red", 14, 90, (x as number) * w, d * 0.2, h + 40));
}
function store(k: Kit, w: number, d: number, h: number, water: boolean): void {
  const r = Math.min(w, d) / 2;
  for (let i = 0; i < 3; i++) { const a = (i * 2 * Math.PI) / 3 + 0.5; tube(k, "dark", 22, 60, Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7, 30); }
  tank(k, "case", r, 45, h, r * 0.16);
  k.add("trim", new THREE.TorusGeometry(r + 1, 4, 8, 72), 0, 0, h * 0.93); k.add("trim", new THREE.TorusGeometry(r + 1, 4, 8, 72), 0, 0, 100);
  // Anschlüsse rechts: oben warm, unten kühl; Thermometer vorn
  for (const [c, z] of water ? ([["red", 0.86], ["red", 0.6], ["blue", 0.3], ["blue", 0.12]] as const) : ([["red", 0.84], ["red", 0.72], ["blue", 0.24], ["blue", 0.12]] as const)) { tube(k, "brass", 24, 30, r + 8, 0, h * z, "x", 6); tube(k, c, 16, 70, r + 50, 0, h * z, "x"); }
  k.disc("trim", r * 0.17, 14, 0, -r - 2, h * 0.7); k.disc("case", r * 0.14, 16, 0, -r - 3, h * 0.7); k.box("red", 4, 4, r * 0.12, 0, -r - 12, h * 0.7 + r * 0.05);
  if (water) { k.disc("trim", r * 0.36, 26, 0, -r + 4, h * 0.2); for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; k.disc("metal", r * 0.035, 34, Math.cos(a) * r * 0.29, -r + 2, h * 0.2 + Math.sin(a) * r * 0.29, 6); } }
}
function manifold(k: Kit, w: number, d: number, h: number): void {
  // offener Schrank mit zwei Balken, je Kreis Durchflussmesser und Stellantrieb
  const t = 14, b = d / 2;
  k.box("trim", w, 6, h, 0, b - 3, h / 2); for (const s of [-1, 1]) { k.box("case", t, d, h, (s * (w - t)) / 2, 0, h / 2, 3); k.box("case", w, d, t, 0, 0, s > 0 ? h - t / 2 : t / 2, 3); }
  const n = Math.max(2, Math.min(12, Math.round((w - 240) / 70))), x0 = -((n - 1) * 60) / 2 + 30;
  for (const [c, z] of [["red", 0.68], ["blue", 0.4]] as const) {
    tube(k, "metal", 19, n * 60 + 60, 30, 0, h * z, "x"); tube(k, "brass", 23, 34, 30 - (n * 60 + 60) / 2 - 14, 0, h * z, "x", 6); k.box(c, 60, 14, 12, 30 - (n * 60 + 60) / 2 - 24, -26, h * z, 3);
    tube(k, "brass", 14, 60, 30 - (n * 60 + 60) / 2 - 56, 0, h * z, "x");
    for (let i = 0; i < n; i++) {
      const x = x0 + i * 60;
      if (c === "red") { tube(k, "light", 9, 52, x, 0, h * z + 42); tube(k, "deep", 11, 8, x, 0, h * z + 70); } else { tube(k, "case", 19, 56, x, 0, h * z + 44); tube(k, "trim", 20, 6, x, 0, h * z + 28); }
      const y = c === "red" ? -14 : 12; tube(k, "brass", 12, 22, x, y, h * z - 26, "z", 6); tube(k, c, 8, h * z - 40, x + (c === "red" ? 0 : 20), y, (h * z - 40) / 2 + 4);
    }
  }
}
function vessel(k: Kit, w: number, d: number, h: number): void {
  const r = Math.min(w, d) / 2;
  for (let i = 0; i < 3; i++) { const a = (i * 2 * Math.PI) / 3 - Math.PI / 2; k.box("dark", 26, 26, h * 0.24, Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72, h * 0.12, 4); }
  tank(k, "red", r, h * 0.12, h * 0.93, r * 0.5);
  k.add("dark", new THREE.TorusGeometry(r + 1, 5, 8, 72), 0, 0, h * 0.52);
  tube(k, "brass", 16, h * 0.1, 0, 0, h * 0.96, "z", 6);
}
function radiator(k: Kit, w: number, d: number, h: number): void {
  const t = d * 0.2;
  for (const s of [-1, 1]) { k.box("case", w, t, h - 30, 0, (s * (d - t)) / 2, (h - 30) / 2 + 10, 6); for (let x = -w / 2 + 30; x < w / 2 - 15; x += 34) k.box("case", 20, 6, h - 90, x, s * (d / 2 + 1), h / 2, 3); }
  for (let x = -w / 2 + 26; x < w / 2 - 14; x += 17) k.box("trim", 3, d - 2 * t, h - 90, x, 0, h / 2);
  k.box("case", w, d, 16, 0, 0, h - 14, 3); for (let x = -w / 2 + 20; x < w / 2 - 10; x += 24) k.box("dark", 14, d * 0.7, 2, x, 0, h - 5);
  tube(k, "trim", 21, 70, w / 2 + 38, 0, h - 70, "x"); tube(k, "red", 8, 70, w / 2 - 60, 0, -20); tube(k, "blue", 8, 70, w / 2 - 110, 0, -20);
}
function pumpGroup(k: Kit, w: number, d: number, h: number): void {
  k.box("dark", w, d * 0.6, h * 0.8, 0, d * 0.18, h * 0.5, 22);
  for (const [c, s] of [["red", -1], ["blue", 1]] as const) {
    tube(k, "metal", 15, h, s * w * 0.25, d * 0.12, h / 2); tube(k, "brass", 22, 30, s * w * 0.25, d * 0.12, h - 14, "z", 6); tube(k, "brass", 22, 30, s * w * 0.25, d * 0.12, 14, "z", 6);
    k.disc("case", w * 0.12, 16, s * w * 0.25, -d * 0.15, h * 0.76); k.ring(c, w * 0.12, 5, s * w * 0.25, -d * 0.16, h * 0.76); k.box(c, 4, 4, w * 0.09, s * w * 0.25, -d * 0.2, h * 0.79);
  }
  k.disc("metal", w * 0.19, d * 0.3, -w * 0.25, -d * 0.2, h * 0.38); k.box("red", w * 0.4, d * 0.22, w * 0.4, -w * 0.25, -d * 0.4, h * 0.38, 14); k.disc("light", 7, 4, -w * 0.25, -d * 0.52, h * 0.43);
}
function valve(k: Kit, w: number, _d: number, h: number): void {
  tube(k, "brass", 17, w, 0, 0, h * 0.34, "x"); tube(k, "brass", 17, h * 0.3, 0, 0, h * 0.17); for (const s of [-1, 1]) tube(k, "brass", 24, 24, s * (w / 2 - 12), 0, h * 0.34, "x", 6);
  tube(k, "brass", 24, 22, 0, 0, 11, "z", 6); tube(k, "metal", 15, 26, 0, 0, h * 0.5); k.box("case", w * 0.7, 66, h * 0.42, 0, 0, h * 0.79, 10); k.box("dark", w * 0.3, 4, h * 0.1, 0, -34, h * 0.82, 2);
}
function safety(k: Kit, w: number, _d: number, h: number): void {
  const z = h * 0.34;
  tube(k, "brass", 17, w * 0.9, 0, 0, z, "x"); tube(k, "brass", 17, z, 0, 0, z / 2); tube(k, "brass", 24, 24, 0, 0, 12, "z", 6);
  // Entlüfter, Manometer, Sicherheitsventil
  tube(k, "brass", 20, h * 0.38, -w * 0.32, 0, z + h * 0.25); tube(k, "metal", 6, 16, -w * 0.32, 0, z + h * 0.48);
  tube(k, "brass", 9, h * 0.2, 0, 0, z + h * 0.12); k.disc("deep", h * 0.2, 28, 0, -4, z + h * 0.4); k.disc("case", h * 0.175, 30, 0, -5, z + h * 0.4); k.add("red", new THREE.BoxGeometry(4, 3, h * 0.15), 0, -21, z + h * 0.4, (g) => { g.translate(0, 0, h * 0.05); g.rotateY(0.7); });
  tube(k, "brass", 21, h * 0.22, w * 0.32, 0, z + h * 0.16); tube(k, "red", 24, h * 0.2, w * 0.32, 0, z + h * 0.36, "z", 10); tube(k, "brass", 15, 40, w * 0.32 + 30, 0, z + h * 0.1, "x");
}
function sludge(k: Kit, w: number, _d: number, h: number): void {
  const r = w * 0.36;
  tank(k, "brass", r, h * 0.14, h * 0.86, r * 0.35); tube(k, "deep", r + 5, h * 0.24, 0, 0, h * 0.34); tube(k, "red", r + 6, 7, 0, 0, h * 0.34);
  for (const s of [-1, 1]) { tube(k, "brass", 19, 44, s * (r + 14), 0, h * 0.66, "x"); tube(k, "brass", 25, 20, s * (r + 32), 0, h * 0.66, "x", 6); }
  tube(k, "metal", 9, h * 0.12, 0, 0, h * 0.92); tube(k, "brass", 11, h * 0.14, 0, 0, h * 0.08); k.box("blue", 50, 8, 10, 14, -14, h * 0.06, 3);
}
function thermostat(k: Kit, w: number, d: number, h: number): void {
  k.box("case", w, d, h, 0, 0, h / 2, 9); k.box("deep", w * 0.74, 3, h * 0.5, 0, -d / 2 - 0.5, h * 0.58, 1);
  // „21“ aus kleinen Balken
  const y = -d / 2 - 2.6, z = h * 0.58, b = (x: number, zz: number, ww: number, hh: number) => k.box("light", ww, 1.5, hh, x, y, zz);
  for (const q of [-1, 0, 1]) b(-w * 0.12, z + q * h * 0.13, w * 0.14, 2.4); b(-w * 0.05, z + h * 0.065, 2.4, h * 0.13); b(-w * 0.19, z - h * 0.065, 2.4, h * 0.13); b(w * 0.12, z, 2.4, h * 0.27);
  for (const s of [-1, 1]) k.disc("trim", w * 0.055, 3, s * w * 0.2, -d / 2 - 0.5, h * 0.17);
}
/** false = kein Gerät aus diesem Bereich */
export function heatBody(k: Kit, kind: DeviceKind | SmallKind, w: number, d: number, h: number): boolean {
  switch (kind) {
    case "waermepumpe": heatPump(k, w, d, h); return true;
    case "wp-innen": indoor(k, w, d, h); return true;
    case "pufferspeicher": store(k, w, d, h, false); return true;
    case "warmwasserspeicher": store(k, w, d, h, true); return true;
    case "heizkreisverteiler": manifold(k, w, d, h); return true;
    case "ausdehnungsgefaess": vessel(k, w, d, h); return true;
    case "heizkoerper": radiator(k, w, d, h); return true;
    case "pumpengruppe": pumpGroup(k, w, d, h); return true;
    case "umschaltventil": valve(k, w, d, h); return true;
    case "sicherheitsgruppe": safety(k, w, d, h); return true;
    case "schlammabscheider": sludge(k, w, d, h); return true;
    case "raumthermostat": thermostat(k, w, d, h); return true;
    default: return false;
  }
}
