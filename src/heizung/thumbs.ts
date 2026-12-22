/** Kleine 3D-Bilder der Geräte für die Liste. Ein einziger Zeichner für alle, danach wird er wieder freigegeben. */
import * as THREE from "three";
import { buildDevice } from "../plan/device3d";
import { PLACEHOLDER_DEVICE_MM } from "../plan/elements";
import type { DeviceKind } from "../plan/model";
import { SMALL_MM, type SmallKind } from "./devices3d";

export type Look = DeviceKind | SmallKind;
const cache = new Map<Look, string>();
export const thumb = (k: Look): string | undefined => cache.get(k);
/** Bilder nacheinander erzeugen, dazwischen bleibt die Seite bedienbar. Ohne WebGL bleibt es beim Symbol. */
export async function makeThumbs(kinds: Look[], ready: (k: Look, url: string) => void, size = 320): Promise<void> {
  const todo = kinds.filter((k) => !cache.has(k)); if (!todo.length) return;
  let gl: THREE.WebGLRenderer; try { gl = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch { return; }
  gl.setSize(size, size, false); gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.15;
  for (const k of todo) {
    const mm = k in SMALL_MM ? SMALL_MM[k as SmallKind] : { w: PLACEHOLDER_DEVICE_MM[k as DeviceKind].w, d: PLACEHOLDER_DEVICE_MM[k as DeviceKind].h };
    const body = buildDevice({ kind: k as DeviceKind, w: mm.w, d: mm.d }), scene = new THREE.Scene(); scene.add(body.group);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a94a0, 2.1)); const sun = new THREE.DirectionalLight(0xffffff, 2.6); sun.position.set(-0.6, -1, 1.3); scene.add(sun); const side = new THREE.DirectionalLight(0xffffff, 0.8); side.position.set(1, -0.4, 0.3); scene.add(side);
    const box = new THREE.Box3().setFromObject(body.group), c = box.getCenter(new THREE.Vector3()), dir = new THREE.Vector3(0.52, -1, 0.34).normalize();
    const cam = new THREE.PerspectiveCamera(24, 1, 1, 60_000); cam.up.set(0, 0, 1);
    // so nah, dass alle Ecken gerade ins Bild passen
    const right = new THREE.Vector3().crossVectors(cam.up, dir).normalize(), up = new THREE.Vector3().crossVectors(dir, right), tan = Math.tan((12 * Math.PI) / 180) * 0.94; let far = 0;
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) { const q = new THREE.Vector3(x, y, z).sub(c); far = Math.max(far, q.dot(dir) + Math.max(Math.abs(q.dot(right)), Math.abs(q.dot(up))) / tan); }
    cam.position.copy(c).addScaledVector(dir, far); cam.lookAt(c); gl.render(scene, cam);
    const url = gl.domElement.toDataURL("image/png"); cache.set(k, url); body.dispose(); ready(k, url);
    await new Promise((r) => setTimeout(r));
  }
  gl.dispose(); gl.forceContextLoss();
}
