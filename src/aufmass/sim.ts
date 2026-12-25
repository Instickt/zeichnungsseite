/**
 * Nachgestelltes Haus statt echter Kamera – nur für Prüfungen und Beispielbilder (VITE_AUFMASS_SIM), nie in der veröffentlichten Seite.
 * Maße in mm: außen y < 0, Außenwand 300 dick, Raum 1 x 0…4000, Innenwand 120, Raum 2 x 4120…7500, Räume y 300…3800, Höhe 2500.
 */
import * as THREE from "three";
import { v3, type V3 } from "./geo";
import type { View } from "./openings";
import { rayOf, shot, toThree, type Tracker } from "./tracker";

function plaster(base: string, spots: number, lines = false): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d")!;
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < spots; i++) { g.fillStyle = rnd() > 0.5 ? "rgba(255,255,255,.10)" : "rgba(0,0,0,.07)"; g.fillRect(rnd() * 256, rnd() * 256, 2 + rnd() * 3, 2 + rnd() * 3); }
  if (lines) { g.strokeStyle = "rgba(60,30,10,.45)"; for (let y = 0; y < 256; y += 32) { g.strokeRect(-2, y, 260, 32); const x = (y * 5) % 256; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 32); g.stroke(); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
export class SimTracker implements Tracker {
  onSight: Tracker["onSight"] = () => {};
  onEnd = (): void => {};
  lost = false;
  /** Kamera im Haus und dieselbe Kamera, wie das Aufmaß sie kennt: nur Höhe und Blickrichtung, nicht der Standort */
  private eye = new THREE.PerspectiveCamera(66, 1, 0.02, 60);
  private cam = new THREE.PerspectiveCamera(66, 1, 0.02, 60);
  private house = new THREE.Scene();
  private last: THREE.Mesh | null = null;
  private r: THREE.WebGLRenderer | null = null;
  private box(x: [number, number], y: [number, number], z: [number, number], tex: THREE.Texture | string): void {
    const w = x[1] - x[0], d = y[1] - y[0], h = z[1] - z[0];
    const map = typeof tex === "string" ? null : tex.clone(); if (map) { map.repeat.set(Math.max(w, d) / 1200, (h > 100 ? h : Math.min(w, d)) / 1200); map.needsUpdate = true; }
    const m = new THREE.Mesh(new THREE.BoxGeometry(w / 1000, h / 1000, d / 1000), new THREE.MeshStandardMaterial(map ? { map, roughness: 0.95 } : { color: tex as string, roughness: 0.6 }));
    m.position.copy(toThree(v3((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2))); this.house.add(m); this.last = m;
  }
  constructor() {
    this.house.background = new THREE.Color("#b9d3ea");
    this.house.add(new THREE.HemisphereLight("#ffffff", "#9a8f80", 2.2)); const s = new THREE.DirectionalLight("#fff4de", 1.5); s.position.set(-2, 4, 5); this.house.add(s);
    const out = plaster("#d9cdb8", 1500), inn = plaster("#e9e7e2", 900), room2 = plaster("#dbe4e2", 900), wood = plaster("#a9794c", 700, true), stone = plaster("#97999a", 2600, true);
    this.box([-3000, 11000], [-7000, 0], [-100, 0], stone);
    this.box([-1500, 9000], [0, 300], [0, 2900], out);
    this.box([0, 7500], [300, 3800], [-60, 0.5], wood); this.box([0, 7500], [300, 3800], [2500, 2560], "#f4f3ef"); this.last!.material = new THREE.MeshBasicMaterial({ color: "#d9d7d2" });
    this.box([-120, 0], [300, 3800], [0, 2500], inn); this.box([4000, 4120], [300, 3800], [0, 2500], inn); this.box([7500, 7620], [300, 3800], [0, 2500], room2);
    this.box([0, 4000], [3800, 3920], [0, 2500], inn); this.box([4120, 7500], [3800, 3920], [0, 2500], room2); this.box([0, 4000], [294, 300], [0, 2500], inn); this.box([4120, 7500], [294, 300], [0, 2500], room2);
    // Außengerät auf Konsole, Fenster, Möbel (nur zum Ansehen)
    this.box([560, 1360], [-420, -100], [120, 760], "#eceff1"); this.box([620, 1000], [-428, -420], [180, 700], "#6d757d"); this.box([560, 1360], [-460, -60], [60, 120], "#5b6168");
    this.box([4600, 5900], [-14, 0], [1000, 2150], "#6f93ad"); this.box([4540, 5960], [-20, -13], [2150, 2210], "#ffffff"); this.box([4540, 5960], [-20, -13], [940, 1000], "#ffffff");
    // Tür und Fenster in Raum 1
    this.box([2600, 3620], [3788, 3800], [0, 2110], "#f7f7f5"); this.box([2660, 3560], [3780, 3790], [0, 2050], "#b98d5f"); this.box([3440, 3520], [3750, 3782], [1030, 1050], "#50565c");
    this.box([0, 12], [1140, 2460], [840, 2160], "#fbfbfa"); this.box([10, 20], [1200, 2400], [900, 2100], "#6f93ad"); this.last!.material = new THREE.MeshBasicMaterial({ color: "#eaf5ff" }); this.box([18, 26], [1775, 1825], [900, 2100], "#fbfbfa");
    this.box([300, 2100], [2900, 3750], [0, 420], "#71808d"); this.box([300, 2100], [3560, 3750], [420, 820], "#66747f");
    this.box([5200, 6700], [2900, 3600], [700, 740], "#8a6238"); for (const x of [5250, 6600]) this.box([x, x + 50], [3200, 3250], [0, 700], "#54402b");
  }
  /** Handyhöhe, die die Seite annimmt (mm); null = die echte. Dazu Abstand zum Körper, wenn das Handy auf einem Kreis wandert */
  guess: number | null = null; reach = 0; tilt = 0; private error = 0;
  adjust(tilt: number, eye?: number): void { this.tilt = tilt; if (eye) this.guess = eye; this.aim(); }
  /** So viel tiefer zeigt das Handy in Wirklichkeit, als der Sensor meldet (Grad) */
  bias(deg: number): void { this.error = deg; this.aim(); }
  /** So weit ist der Drehsensor weggelaufen (Grad); die Seite dreht mit `turnBy` dagegen */
  drift(deg: number): void { this.gone = deg; this.aim(); }
  turnBy(deg: number): void { this.turned += deg; this.aim(); }
  private gone = 0; turned = 0;
  private pad = document.createElement("canvas");
  grab(): View | null { const c = this.r?.domElement; if (!c) return null; this.r!.clear(); this.r!.render(this.house, this.cam); return shot(c, c.width, c.height, this.eye, this.pad); }
  private aim(): void {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ((this.gone + this.turned) * Math.PI) / 180).multiply(this.cam.quaternion), f = new THREE.Vector3(0, 0, -1).applyQuaternion(q), l = Math.hypot(f.x, f.z) || 1, k = this.reach / 1000 / l;
    this.eye.quaternion.setFromAxisAngle(new THREE.Vector3(-f.z / l, 0, f.x / l), ((this.error - this.tilt) * Math.PI) / 180).multiply(q);
    this.eye.position.set(f.x * k, this.guess === null ? this.cam.position.y : this.guess / 1000, f.z * k); this.eye.updateMatrixWorld(true);
  }
  /** Standort und Blickpunkt in mm */
  look(p: V3, at: V3): void { this.cam.position.copy(toThree(p)); this.cam.lookAt(toThree(at)); this.cam.updateMatrixWorld(true); this.aim(); }
  async start(stage: HTMLElement, scene: THREE.Scene): Promise<void> {
    const r = this.r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setPixelRatio(Math.min(2, devicePixelRatio)); r.autoClear = false; stage.append(r.domElement);
    if (this.cam.position.lengthSq() === 0) this.look(v3(1500, -2600, 1500), v3(1360, -260, 500));
    const size = () => { r.setSize(stage.clientWidth, stage.clientHeight); this.cam.aspect = stage.clientWidth / stage.clientHeight; /* wie beim Handy gilt der Blickwinkel für die lange Seite */ this.cam.fov = this.eye.fov = this.cam.aspect > 1 && document.documentElement.classList.contains("m") ? (Math.atan(Math.tan((33 * Math.PI) / 180) / this.cam.aspect) * 360) / Math.PI : 66; this.cam.updateProjectionMatrix(); this.eye.aspect = this.cam.aspect; this.eye.updateProjectionMatrix(); }; size(); addEventListener("resize", size);
    this.loop = () => {
      this.onSight(this.lost ? null : rayOf(this.eye.position, this.eye.quaternion));
      r.clear(); r.render(this.house, this.cam); r.clearDepth(); r.render(scene, this.eye);
    };
    r.setAnimationLoop(this.loop);
  }
  camera(): THREE.Camera { return this.eye; }
  private loop: (() => void) | null = null;
  pause(on: boolean): void { this.r?.setAnimationLoop(on ? null : this.loop); }
  stop(): void { this.onEnd = () => {}; this.r?.setAnimationLoop(null); this.r?.domElement.remove(); this.r?.dispose(); this.r = null; }
}
