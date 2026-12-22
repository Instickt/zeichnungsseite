/**
 * Woher weiß das Programm, wohin die Kamera zeigt?
 *  - ArTracker: WebXR („Google Play-Dienste für AR“ auf Android). Das Handy verfolgt seine Lage im Raum, man darf herumgehen.
 *  - TiltTracker: überall sonst. Nur die Neigung des Handys zählt, dafür muss man an einer Stelle stehen bleiben und
 *    eingeben, wie hoch man das Handy hält. Das ist deutlich ungenauer.
 * Kamera-Welt: Millimeter, z = Höhe. Das Kamerabild bleibt auf dem Gerät und wird nicht gespeichert.
 */
import * as THREE from "three";
import { v3, type Ray, type V3 } from "./geo";

export interface Sight {
  ray: Ray;
  /** getroffene echte Fläche (nur WebXR) */
  hit: { p: V3; n: V3 } | null;
}
export interface Tracker {
  kind: "ar" | "tilt" | "sim";
  /** null = Lage gerade unbekannt */
  onSight: (s: Sight | null) => void;
  /** Kamera kann nicht weiter (vom System beendet) */
  onEnd: () => void;
  start(ui: HTMLElement, stage: HTMLElement, scene: THREE.Scene): Promise<void>;
  /** Kamera für die Beschriftungen */
  camera(): THREE.Camera;
  stop(): void;
}
/** three (Meter, y hoch) ⇄ Aufmaß (mm, z hoch) */
export const fromThree = (p: { x: number; y: number; z: number }, k = 1000): V3 => v3(p.x * k, -p.z * k, p.y * k);
export const toThree = (p: V3, k = 0.001): THREE.Vector3 => new THREE.Vector3(p.x * k, p.z * k, -p.y * k);
const rayOf = (pos: THREE.Vector3, q: THREE.Quaternion): Ray => ({ o: fromThree(pos), d: fromThree(new THREE.Vector3(0, 0, -1).applyQuaternion(q), 1) });

export async function arAvailable(): Promise<boolean> {
  try { return !!navigator.xr && await navigator.xr.isSessionSupported("immersive-ar"); } catch { return false; }
}
function makeRenderer(): THREE.WebGLRenderer {
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  r.setPixelRatio(Math.min(2, window.devicePixelRatio)); r.setClearColor(0, 0);
  return r;
}

export class ArTracker implements Tracker {
  readonly kind = "ar" as const;
  onSight: Tracker["onSight"] = () => {};
  onEnd = (): void => {};
  private renderer: THREE.WebGLRenderer | null = null;
  private session: XRSession | null = null;
  private cam = new THREE.PerspectiveCamera(60, 1, 0.01, 60);
  async start(ui: HTMLElement, stage: HTMLElement, scene: THREE.Scene): Promise<void> {
    const session = await navigator.xr!.requestSession("immersive-ar", { requiredFeatures: ["hit-test", "dom-overlay"], optionalFeatures: ["local-floor"], domOverlay: { root: ui } } as XRSessionInit);
    this.session = session;
    const r = this.renderer = makeRenderer();
    stage.append(r.domElement);
    r.xr.enabled = true; r.xr.setReferenceSpaceType("local");
    session.addEventListener("end", () => { this.session = null; this.dispose(); this.onEnd(); });
    await r.xr.setSession(session);
    const viewer = await session.requestReferenceSpace("viewer"), source = await session.requestHitTestSource!({ space: viewer });
    const m = new THREE.Matrix4(), pos = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    r.setAnimationLoop((_t, frame?: XRFrame) => {
      // three.js läuft nebenbei auch im Takt der Seite; dort gibt es keine Lage im Raum
      if (!frame) return;
      const space = r.xr.getReferenceSpace(), pose = space ? frame.getViewerPose(space) : null;
      if (!pose || !space) { this.onSight(null); r.render(scene, this.cam); return; }
      m.fromArray(pose.transform.matrix).decompose(pos, q, s);
      const ray = rayOf(pos, q);
      let hit: Sight["hit"] = null;
      const h = source ? frame.getHitTestResults(source)[0]?.getPose(space) : null;
      if (h) { m.fromArray(h.transform.matrix).decompose(pos, q, s); hit = { p: fromThree(pos), n: fromThree(new THREE.Vector3(0, 1, 0).applyQuaternion(q), 1) }; }
      // bei „emulated“ ist die Lage nur geraten
      this.onSight(pose.emulatedPosition ? null : { ray, hit });
      r.render(scene, this.cam);
    });
  }
  camera(): THREE.Camera { return this.renderer?.xr.isPresenting ? this.renderer.xr.getCamera().cameras[0] ?? this.renderer.xr.getCamera() : this.cam; }
  private dispose(): void { const r = this.renderer; if (!r) return; r.setAnimationLoop(null); r.domElement.remove(); r.dispose(); this.renderer = null; }
  stop(): void { const s = this.session; this.onEnd = () => {}; if (s) void s.end().catch(() => {}); else this.dispose(); }
}

/** Blickwinkel der langen Bildseite, üblich für die Hauptkamera im Videobild (nur für die Lage der Markierungen, nicht fürs Messen) */
const LONG_FOV = 62;
/** senkrechter Blickwinkel, wenn das Video die Fläche füllt und an einer Seite abgeschnitten wird */
export function fovFor(screen: number, video: number): number {
  const k = Math.tan((LONG_FOV * Math.PI) / 360), v = video >= 1 ? k / video : k;
  return (Math.atan(screen <= video ? v : (v * video) / screen) * 360) / Math.PI;
}
type AskMotion = { requestPermission?: () => Promise<"granted" | "denied"> };
export class TiltTracker implements Tracker {
  readonly kind = "tilt" as const;
  onSight: Tracker["onSight"] = () => {};
  onEnd = (): void => {};
  private cam = new THREE.PerspectiveCamera(62, 1, 0.01, 60);
  private renderer: THREE.WebGLRenderer | null = null;
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private seen = false;
  private off: (() => void)[] = [];
  /** eye = Höhe des Handys über dem Boden (mm), vom Nutzer */
  constructor(private eye: number) {}
  async start(_ui: HTMLElement, stage: HTMLElement, scene: THREE.Scene): Promise<void> {
    // iPhone: Bewegungssensor muss direkt beim Antippen erlaubt werden
    const ask = (window.DeviceOrientationEvent as unknown as AskMotion | undefined)?.requestPermission;
    if (ask && await ask.call(window.DeviceOrientationEvent) !== "granted") throw new Error("Bewegungssensor nicht erlaubt");
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } });
    const v = this.video = document.createElement("video");
    v.playsInline = true; v.muted = true; v.srcObject = this.stream; v.className = "au-video"; stage.append(v);
    await v.play().catch(() => {});
    this.stream.getVideoTracks()[0]?.addEventListener("ended", () => this.onEnd());
    const r = this.renderer = makeRenderer(); stage.append(r.domElement);
    const size = () => { const w = stage.clientWidth || innerWidth, h = stage.clientHeight || innerHeight; r.setSize(w, h); this.cam.aspect = w / h; this.cam.fov = fovFor(w / h, v.videoWidth / v.videoHeight || w / h); this.cam.updateProjectionMatrix(); };
    size(); v.addEventListener("resize", size); window.addEventListener("resize", size); this.off.push(() => window.removeEventListener("resize", size));
    this.cam.position.set(0, this.eye / 1000, 0);
    const e = new THREE.Euler(), back = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), z = new THREE.Vector3(0, 0, 1), scr = new THREE.Quaternion();
    const turn = (ev: DeviceOrientationEvent) => {
      if (ev.beta === null || ev.gamma === null) return;
      const k = Math.PI / 180;
      e.set(ev.beta * k, (ev.alpha ?? 0) * k, -ev.gamma * k, "YXZ");
      this.cam.quaternion.setFromEuler(e).multiply(back).multiply(scr.setFromAxisAngle(z, -(screen.orientation?.angle ?? 0) * k));
      this.seen = true;
    };
    window.addEventListener("deviceorientation", turn); this.off.push(() => window.removeEventListener("deviceorientation", turn));
    r.setAnimationLoop(() => { this.cam.updateMatrixWorld(); this.onSight(this.seen ? { ray: rayOf(this.cam.position, this.cam.quaternion), hit: null } : null); r.render(scene, this.cam); });
  }
  camera(): THREE.Camera { return this.cam; }
  stop(): void {
    this.onEnd = () => {}; this.off.forEach((f) => f()); this.stream?.getTracks().forEach((t) => t.stop());
    this.video?.remove(); const r = this.renderer; if (r) { r.setAnimationLoop(null); r.domElement.remove(); r.dispose(); } this.renderer = null;
  }
}
