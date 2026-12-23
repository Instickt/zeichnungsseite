/** Logo des Lieferanten als Schild auf den Geräten der 3D-Ansicht (nur in dessen Kundenansicht). */
import * as THREE from "three";
import type { DeviceKind } from "../plan/model";
import { partner } from "./config";

const P = partner();
let picture: HTMLImageElement | null = null;
if (P) { const i = new Image(); i.onload = () => (picture = i); i.src = P.logo; }

/** Mitte (x, z) und größte Breite/Höhe des Schilds auf der Vorderseite, als Anteil von Breite und Höhe */
const SPOT: Partial<Record<DeviceKind, [number, number, number, number]>> = {
  aussengeraet: [0.355, 0.6, 0.26, 0.24], "aussengeraet-gross": [0.36, 0.62, 0.23, 0.12], wandgeraet: [-0.29, 0.58, 0.32, 0.4], truhengeraet: [0, 0.58, 0.4, 0.2], standgeraet: [0, 0.53, 0.55, 0.08], lueftungsgeraet: [0.2, 0.7, 0.3, 0.2], kondensatpumpe: [-0.1, 0.72, 0.6, 0.35], waermepumpe: [0.36, 0.62, 0.23, 0.14],
};
export function partnerSign(o: { kind: DeviceKind; w: number; d: number }, height: number): { mesh: THREE.Mesh; dispose(): void } | null {
  const at = SPOT[o.kind]; if (!P || !picture || !at) return null;
  const a = picture.naturalHeight / picture.naturalWidth, w = Math.min(o.w * at[2], (height * at[3]) / a);
  const t = new THREE.Texture(picture); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true;
  const g = new THREE.PlaneGeometry(w, w * a), m = new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const mesh = new THREE.Mesh(g, m); mesh.rotation.x = Math.PI / 2; mesh.position.set(o.w * at[0], -o.d / 2 - 5, height * at[1]);
  return { mesh, dispose: () => { g.dispose(); m.dispose(); t.dispose(); } };
}
