/**
 * Nachgestelltes Haus statt echter Kamera – nur für Prüfungen und Beispielbilder (VITE_AUFMASS_SIM), nie in der veröffentlichten Seite.
 * Maße in mm: außen y < 0, Außenwand 300 dick, Raum 1 x 0…4000, Innenwand 120, Raum 2 x 4120…7500, Räume y 300…3800, Höhe 2500.
 */
import * as THREE from "three";
import { unit, v3, type V3 } from "./geo";
import { fromThree, toThree, type Tracker } from "./tracker";

function plaster(base: string, spots: number, lines = false): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d")!;
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < spots; i++) { g.fillStyle = rnd() > 0.5 ? "rgba(255,255,255,.10)" : "rgba(0,0,0,.07)"; g.fillRect(rnd() * 256, rnd() * 256, 2 + rnd() * 3, 2 + rnd() * 3); }
  if (lines) { g.strokeStyle = "rgba(60,30,10,.45)"; for (let y = 0; y < 256; y += 32) { g.strokeRect(-2, y, 260, 32); const x = (y * 5) % 256; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 32); g.stroke(); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
export class SimTracker implements Tracker {
  readonly kind = "sim" as const;
  onSight: Tracker["onSight"] = () => {};
  onEnd = (): void => {};
  lost = false;
  /** glatte Wände: nur waagrechte Flächen werden erkannt; „nichts“ = gar keine Fläche */
  sees: "alles" | "boden" | "nichts" = "alles";
  private cam = new THREE.PerspectiveCamera(66, 1, 0.02, 60);
  private house = new THREE.Scene();
  private solid: THREE.Mesh[] = [];
  private r: THREE.WebGLRenderer | null = null;
  private box(x: [number, number], y: [number, number], z: [number, number], tex: THREE.Texture | string, solid = true): void {
    const w = x[1] - x[0], d = y[1] - y[0], h = z[1] - z[0];
    const map = typeof tex === "string" ? null : tex.clone(); if (map) { map.repeat.set(Math.max(w, d) / 1200, (h > 100 ? h : Math.min(w, d)) / 1200); map.needsUpdate = true; }
    const m = new THREE.Mesh(new THREE.BoxGeometry(w / 1000, h / 1000, d / 1000), new THREE.MeshStandardMaterial(map ? { map, roughness: 0.95 } : { color: tex as string, roughness: 0.6 }));
    m.position.copy(toThree(v3((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2))); this.house.add(m); if (solid) this.solid.push(m);
  }
  constructor() {
    this.house.background = new THREE.Color("#b9d3ea");
    this.house.add(new THREE.HemisphereLight("#ffffff", "#9a8f80", 2.2)); const s = new THREE.DirectionalLight("#fff4de", 1.5); s.position.set(-2, 4, 5); this.house.add(s);
    const out = plaster("#d9cdb8", 1500), inn = plaster("#e9e7e2", 900), room2 = plaster("#dbe4e2", 900), wood = plaster("#a9794c", 700, true), stone = plaster("#97999a", 2600, true);
    this.box([-3000, 11000], [-7000, 0], [-100, 0], stone);
    this.box([-1500, 9000], [0, 300], [0, 2900], out);
    this.box([0, 7500], [300, 3800], [-60, 0.5], wood); this.box([0, 7500], [300, 3800], [2500, 2560], "#f4f3ef"); this.solid.at(-1)!.material = new THREE.MeshBasicMaterial({ color: "#d9d7d2" });
    this.box([-120, 0], [300, 3800], [0, 2500], inn); this.box([4000, 4120], [300, 3800], [0, 2500], inn); this.box([7500, 7620], [300, 3800], [0, 2500], room2);
    this.box([0, 4000], [3800, 3920], [0, 2500], inn); this.box([4120, 7500], [3800, 3920], [0, 2500], room2); this.box([0, 4000], [294, 300], [0, 2500], inn, false); this.box([4120, 7500], [294, 300], [0, 2500], room2, false);
    // Außengerät auf Konsole, Fenster, Möbel (nur zum Ansehen)
    this.box([560, 1360], [-420, -100], [120, 760], "#eceff1"); this.box([620, 1000], [-428, -420], [180, 700], "#6d757d", false); this.box([560, 1360], [-460, -60], [60, 120], "#5b6168");
    this.box([4600, 5900], [-14, 0], [1000, 2150], "#6f93ad", false); this.box([4540, 5960], [-20, -13], [2150, 2210], "#ffffff", false); this.box([4540, 5960], [-20, -13], [940, 1000], "#ffffff", false);
    this.box([300, 2100], [2900, 3750], [0, 420], "#71808d"); this.box([300, 2100], [3560, 3750], [420, 820], "#66747f");
    this.box([5200, 6700], [2900, 3600], [700, 740], "#8a6238"); for (const x of [5250, 6600]) this.box([x, x + 50], [3200, 3250], [0, 700], "#54402b");
  }
  /** Standort und Blickpunkt in mm */
  look(p: V3, at: V3): void { this.cam.position.copy(toThree(p)); this.cam.lookAt(toThree(at)); this.cam.updateMatrixWorld(true); }
  async start(_ui: HTMLElement, stage: HTMLElement, scene: THREE.Scene): Promise<void> {
    const r = this.r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setPixelRatio(Math.min(2, devicePixelRatio)); r.autoClear = false; stage.append(r.domElement);
    if (this.cam.position.lengthSq() === 0) this.look(v3(1500, -2600, 1500), v3(1360, -260, 500));
    const c = new THREE.Raycaster();
    const size = () => { r.setSize(stage.clientWidth, stage.clientHeight); this.cam.aspect = stage.clientWidth / stage.clientHeight; this.cam.updateProjectionMatrix(); }; size(); addEventListener("resize", size);
    r.setAnimationLoop(() => {
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.cam.quaternion); c.set(this.cam.position, dir);
      const h = c.intersectObjects(this.solid, false)[0], ok = h && this.sees !== "nichts" && (this.sees === "alles" || h.face!.normal.y > 0.9);
      this.onSight(this.lost ? null : { ray: { o: fromThree(this.cam.position), d: fromThree(dir, 1) }, hit: ok ? { p: fromThree(h.point), n: unit(fromThree(h.face!.normal, 1)) } : null });
      r.clear(); r.render(this.house, this.cam); r.clearDepth(); r.render(scene, this.cam);
    });
  }
  camera(): THREE.Camera { return this.cam; }
  stop(): void { this.onEnd = () => {}; this.r?.setAnimationLoop(null); this.r?.domElement.remove(); this.r?.dispose(); this.r = null; }
}
