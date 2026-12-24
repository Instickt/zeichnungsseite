/** 3D-Bühne der Konfiguratoren: hell, mit weichem Schatten; gezeichnet wird nur, wenn sich etwas bewegt. */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export const mat = (color: number | string, more: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...more });
const cube = new THREE.BoxGeometry(1, 1, 1);
/** Kasten mit Mitte (x, y, z) in Metern */
export function box(to: THREE.Object3D, m: THREE.Material, w: number, h: number, d: number, x = 0, y = 0, z = 0): THREE.Mesh { const b = new THREE.Mesh(cube, m); b.scale.set(w, h, d); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; to.add(b); return b; }
export interface Tag { text: string; at: THREE.Vector3 }
export interface Scene3 {
  /** baut den Inhalt neu; size = halbe Größe zum Einpassen, mid = Blickpunkt */
  show(g: THREE.Group, o: { key: string; size: number; mid: THREE.Vector3; from: THREE.Vector3; tags?: Tag[] }): void;
  /** Bild für die PDF */ shot(): string;
  /** wird gezeichnet, solange step true liefert */ run(step: (t: number) => boolean): void;
  camera: THREE.PerspectiveCamera; onView(fn: () => void): void;
}
export function stage(el: HTMLElement): Scene3 | null {
  let gl: THREE.WebGLRenderer; try { gl = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch { return null; }
  gl.setPixelRatio(Math.min(2, devicePixelRatio)); gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap; gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05;
  const labels = document.createElement("div"); labels.className = "kf-tags"; labels.setAttribute("aria-hidden", "true"); el.append(gl.domElement, labels);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.1, 200), orbit = new OrbitControls(cam, gl.domElement), pm = new THREE.PMREMGenerator(gl);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.55;
  const sun = new THREE.DirectionalLight(0xffffff, 2.1); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 5; scene.add(sun, sun.target);
  orbit.enablePan = false; orbit.minPolarAngle = 0.25; orbit.maxPolarAngle = 1.5; orbit.enableDamping = false;
  let g: THREE.Group | null = null, tags: { e: HTMLElement; at: THREE.Vector3 }[] = [], key = "", fit = { size: 1, mid: new THREE.Vector3(), from: new THREE.Vector3(1, 1, 1) }, step: ((t: number) => boolean) | null = null, start = 0, queued = false; const views: (() => void)[] = [], v = new THREE.Vector3();
  const draw = (t: number) => {
    queued = false; if (step) { if (!start) start = t; if (step((t - start) / 1000)) ask(); else step = null; }
    for (const f of views) f(); gl.render(scene, cam); const W = el.clientWidth, H = el.clientHeight;
    for (const x of tags) { v.copy(x.at).project(cam); x.e.style.transform = `translate(-50%,-50%) translate(${(((v.x + 1) / 2) * W).toFixed(1)}px,${(((1 - v.y) / 2) * H).toFixed(1)}px)`; }
  };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };
  const aim = (reset: boolean) => {
    const f = Math.tan((cam.fov * Math.PI) / 360), D = (fit.size / Math.min(f, f * cam.aspect)) * 1.08, dir = reset ? fit.from.clone() : cam.position.clone().sub(orbit.target); orbit.minDistance = D * 0.35; orbit.maxDistance = D * 1.6;
    orbit.target.copy(fit.mid); cam.position.copy(fit.mid).add(dir.setLength(D)); orbit.update(); ask();
  };
  const size = () => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; gl.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); aim(false); };
  orbit.addEventListener("change", ask); new ResizeObserver(size).observe(el); size();
  return {
    camera: cam, onView: (f) => void views.push(f),
    show(next, o) {
      if (g) scene.remove(g); g?.traverse((x) => { const m = x as THREE.Mesh; if (m.geometry && m.geometry !== cube) m.geometry.dispose(); }); g = next; scene.add(g);
      labels.replaceChildren(); tags = (o.tags ?? []).map((t) => { const e = document.createElement("span"); e.textContent = t.text; labels.append(e); return { e, at: t.at }; });
      const s = o.size * 1.4; sun.position.copy(o.mid).add(new THREE.Vector3(0.7, 1.7, 1).setLength(s * 3)); sun.target.position.copy(o.mid); Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 0.1, far: s * 7 }); sun.shadow.camera.updateProjectionMatrix();
      const first = o.key.split(":")[0] !== key.split(":")[0], other = o.key !== key; key = o.key; fit = { size: o.size, mid: o.mid, from: o.from }; if (other) aim(first); ask();
    },
    run(f) { start = 0; step = matchMedia("(prefers-reduced-motion: reduce)").matches ? (t) => f(99 + t) : f; ask(); },
    shot() { for (const f of views) f(); gl.render(scene, cam); const c = document.createElement("canvas"), k = Math.min(1, 1400 / gl.domElement.width); c.width = Math.round(gl.domElement.width * k); c.height = Math.round(gl.domElement.height * k); const x = c.getContext("2d")!; x.fillStyle = "#eef3f6"; x.fillRect(0, 0, c.width, c.height); x.drawImage(gl.domElement, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", 0.86); },
  };
}
