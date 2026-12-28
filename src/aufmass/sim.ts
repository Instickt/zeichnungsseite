/**
 * Nachgestelltes Haus statt echter Kamera – nur für Prüfungen und Beispielbilder (VITE_AUFMASS_SIM), nie in der veröffentlichten Seite.
 * Maße in mm: außen y < 0, Außenwand 300 dick, Raum 1 x 0…4000, Innenwand 120, Raum 2 x 4120…7500, Räume y 300…3800, Höhe 2500.
 */
import * as THREE from "three";
import { v3, type V3 } from "./geo";
import type { View } from "./openings";
import { wantsWalk } from "./artracker";
import { EYE_GUESS, rayOf, shot, toThree, type Tracker } from "./tracker";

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
  /** wie ein Handy, das seinen Platz im Raum kennt (`?gehen`) */
  walks = wantsWalk(); private y0: number | null = null; private zero = new THREE.Vector3();
  forget(): void { this.zero.copy(this.cam.position); this.aim(); }
  private pad = document.createElement("canvas");
  grab(): View | null { const c = this.r?.domElement; if (!c) return null; this.r!.clear(); this.r!.render(this.house, this.cam); return shot(c, c.width, c.height, this.eye, this.pad); }
  private aim(): void {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ((this.gone + this.turned) * Math.PI) / 180).multiply(this.cam.quaternion), f = new THREE.Vector3(0, 0, -1).applyQuaternion(q), l = Math.hypot(f.x, f.z) || 1, k = this.reach / 1000 / l;
    this.eye.quaternion.setFromAxisAngle(new THREE.Vector3(-f.z / l, 0, f.x / l), ((this.error - this.tilt) * Math.PI) / 180).multiply(q);
    if (this.walks) { const c = this.cam.position; this.y0 ??= c.y; this.eye.position.set(c.x - this.zero.x, (this.guess ?? EYE_GUESS) / 1000 + c.y - this.y0, c.z - this.zero.z); this.eye.updateMatrixWorld(true); return; }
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
  /**
   * Nachgestelltes Handy: Video aus dem Haus und Meldungen vom Lagesensor, mit den Fehlern echter Geräte. `turn` dreht in `ms` zu einem Blickpunkt.
   * `gain` = Drehsensor zeigt je Drehung zu viel (Anteil), `late` = Video kommt später (ms), `fov` = Blickwinkel, `reach` = Handy vor dem Körper, `sway` = Wanken (mm)
   */
  phone(): { gain: number; late: number; fov: number; reach: number; sway: number; at: V3; turn(to: V3, ms: number): Promise<void>; off(to: V3): V3; /** wo der Punkt gerade im Video ist, von der Mitte aus, in halben Bildhöhen */ seen(to: V3): { x: number; y: number } } {
    const c = document.createElement("canvas"), r = new THREE.WebGLRenderer({ canvas: c, antialias: true, preserveDrawingBuffer: true }), cam = new THREE.PerspectiveCamera(66, 9 / 16, 0.02, 60); r.setSize(405, 720, false);
    let yaw = -60, pitch = -30, zero: number | null = null; const past: { t: number; p: THREE.Vector3; q: THREE.Quaternion }[] = [], e = new THREE.Euler(), k = Math.PI / 180;
    const me = { gain: 0.015, late: 60, fov: 68, reach: 220, sway: 40, at: v3(1900, 1900, 1450),
      seen: (to: V3) => { const q = toThree(to).applyMatrix4(cam.matrixWorldInverse), h = Math.tan(cam.fov * k / 2); return { x: q.x / -q.z / h, y: -q.y / -q.z / h }; },
      off: (to: V3): V3 => v3(Math.atan2(to.y - me.at.y, to.x - me.at.x) / k, Math.atan2(to.z - me.at.z, Math.hypot(to.x - me.at.x, to.y - me.at.y)) / k, 0),
      turn: (to: V3, ms: number): Promise<void> => new Promise((ok) => {
        // Das Handy ist auf dem Kreis: so drehen, dass die Mitte den Punkt trifft
        const o = me.off(to), y0 = yaw, p0 = pitch, dy = ((o.x - y0) % 360 + 540) % 360 - 180, far = Math.hypot(to.x - me.at.x, to.y - me.at.y), p1 = Math.atan2(to.z - me.at.z, far - me.reach) / k, t0 = performance.now();
        const go = () => { const x = ms ? Math.min(1, (performance.now() - t0) / ms) : 1, s = x * x * (3 - 2 * x); yaw = y0 + dy * s; pitch = p0 + (p1 - p0) * s; if (x < 1) setTimeout(go, 8); else ok(); }; go();
      }) };
    const step = () => {
      const t = performance.now(), y = (yaw + 0.25 * Math.sin(t / 210)) * k, p = (pitch + 0.2 * Math.sin(t / 170)) * k, sw = (w: number) => me.sway * Math.sin(t / w);
      const q = new THREE.Quaternion().setFromEuler(e.set(p, y - Math.PI / 2, 0, "YXZ")), pos = toThree(v3(me.at.x + Math.cos(y) * me.reach + sw(3100), me.at.y + Math.sin(y) * me.reach + sw(3900), me.at.z + sw(2700) * 0.4));
      past.push({ t, p: pos, q }); while (past.length > 200) past.shift(); zero ??= yaw;
      // Lage so melden, wie der Browser es tut (alpha, beta, gamma); der Drehsensor läuft beim Drehen weg
      const s = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (yaw - zero) * me.gain * k).multiply(q).multiply(new THREE.Quaternion(Math.SQRT1_2, 0, 0, Math.SQRT1_2)), a = new THREE.Euler().setFromQuaternion(s, "YXZ");
      window.dispatchEvent(new DeviceOrientationEvent("deviceorientation", { alpha: a.y / k, beta: a.x / k, gamma: -a.z / k }));
    };
    const film = () => { const t = performance.now() - me.late, x = past.filter((q) => q.t <= t).pop() ?? past[0]; if (!x) return; cam.fov = me.fov; cam.updateProjectionMatrix(); cam.position.copy(x.p); cam.quaternion.copy(x.q); cam.updateMatrixWorld(true); r.render(this.house, cam); };
    setInterval(step, 16); setInterval(film, 40); const stream = c.captureStream(25);
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: async () => stream }, configurable: true });
    return me;
  }
  camera(): THREE.Camera { return this.eye; }
  private loop: (() => void) | null = null;
  pause(on: boolean): void { this.r?.setAnimationLoop(on ? null : this.loop); }
  stop(): void { this.onEnd = () => {}; this.r?.setAnimationLoop(null); this.r?.domElement.remove(); this.r?.dispose(); this.r = null; }
}
