/**
 * Woher weiß das Programm, wohin die Kamera zeigt? Aus Neigung und Drehung des Handys und der Höhe, in der man es hält.
 * Eine Raumerkennung (WebXR) gibt es bewusst nicht: Sie braucht helle, gemusterte Räume und lief auf echten Handys zu unzuverlässig.
 * Der Drehsensor läuft beim Umdrehen langsam weg; das berichtigt `anchor.ts` am Kamerabild (`turnBy`).
 * Kamera-Welt: Millimeter, z = Höhe über dem Boden, Ursprung unter dem Handy. Das Kamerabild bleibt auf dem Gerät und wird nicht gespeichert.
 */
import * as THREE from "three";
import { v3, type Ray, type V3 } from "./geo";
import type { View } from "./openings";

export interface Tracker {
  /** Blickstrahl, null = Lage gerade unbekannt */
  onSight: (ray: Ray | null) => void;
  /** Kamera kann nicht weiter (vom System beendet) */
  onEnd: () => void;
  start(stage: HTMLElement, scene: THREE.Scene): Promise<void>;
  /** Neigungsfehler (Grad) und Höhe des Handys (mm) nach dem Abgleich */
  adjust?(tilt: number, eye?: number): void;
  /** So weit hält man das Handy vor sich (mm). Beim Umdrehen wandert es auf einem Kreis um den Körper */
  readonly reach?: number;
  /** Blickwinkel der langen Bildseite (Grad), wenn er aus den Bildern bekannt ist: Dann liegen die Linien genau auf den Wänden */
  lens?(fov: number): void;
  /** Der Drehsensor ist weggelaufen: ab jetzt so viel weiter drehen (Grad, von oben gegen den Uhrzeigersinn) */
  turnBy?(deg: number): void;
  /** Bild der Kamera, verkleinert und in Graustufen, für die Suche nach Türen und Fenstern. null = gerade keins */
  grab?(): View | null;
  /** Kamera für die Beschriftungen */
  camera(): THREE.Camera;
  /** Kurz weg vom Kamerabild: kein Bild aufnehmen, die Lage aber weiter mitführen */
  pause?(on: boolean): void;
  stop(): void;
}
/** three (Meter, y hoch) ⇄ Aufmaß (mm, z hoch) */
export const fromThree = (p: { x: number; y: number; z: number }, k = 1000): V3 => v3(p.x * k, -p.z * k, p.y * k);
export const toThree = (p: V3, k = 0.001): THREE.Vector3 => new THREE.Vector3(p.x * k, p.z * k, -p.y * k);
export const rayOf = (pos: THREE.Vector3, q: THREE.Quaternion): Ray => ({ o: fromThree(pos), d: fromThree(new THREE.Vector3(0, 0, -1).applyQuaternion(q), 1) });
/** Blick durch eine Stelle im Bild (−1…1, y nach oben) */
export const rayThrough = (cam: THREE.Camera, x: number, y: number): Ray => { const d = new THREE.Vector3(x, y, 0.5).unproject(cam).sub(cam.position).normalize(); return { o: fromThree(cam.position), d: fromThree(d, 1) }; };
/** Wo im Bild liegt eine Blickrichtung? */
export const screenOf = (cam: THREE.Camera, d: V3, w: number, h: number): { x: number; y: number } => { const p = toThree(d, 3).add(cam.position).project(cam); return { x: ((p.x + 1) / 2) * w, y: ((1 - p.y) / 2) * h }; };

function makeRenderer(): THREE.WebGLRenderer {
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
  // feiner sieht man über dem Videobild nicht, kostet aber doppelt so viel Rechenzeit
  r.setPixelRatio(Math.min(1.5, window.devicePixelRatio)); r.setClearColor(0, 0);
  return r;
}

/** Blickwinkel der langen Bildseite, üblich für die Hauptkamera im Videobild (nur für die Lage der Markierungen, nicht fürs Messen) */
const LONG_FOV = 62;
/** senkrechter Blickwinkel, wenn das Video die Fläche füllt und an einer Seite abgeschnitten wird */
export function fovFor(screen: number, video: number, long = LONG_FOV): number {
  const k = Math.tan((long * Math.PI) / 360), v = video >= 1 ? k / video : k;
  return (Math.atan(screen <= video ? v : (v * video) / screen) * 360) / Math.PI;
}
/**
 * Abgleich an einem bekannten Maß auf dem Boden: Wie weit zeigt das Handy in Wirklichkeit tiefer, als sein Sensor meldet?
 * `old` = Abgleich, mit dem gemessen wurde. null = die Zahlen passen nicht zusammen (Handyhöhe oder Maß falsch).
 */
export function tiltFix(eye: number, measured: number, real: number, old: number): number | null {
  const t = old + ((Math.atan2(eye, real) - Math.atan2(eye, measured)) * 180) / Math.PI;
  return Number.isFinite(t) && Math.abs(t) <= 8 ? t : null;
}
/** Handyhöhe, bis sie gemessen oder aus einer echten Wand gerechnet ist (mm) */
export const EYE_GUESS = 1400;
/** üblicher Abstand vom Körper zum Handy (mm) */
export const REACH = 300;
/** Kamerabild klein und grau; der Standpunkt und die Blickachsen kommen mit */
export function shot(img: CanvasImageSource, w: number, h: number, cam: THREE.Camera, pad: HTMLCanvasElement): View | null {
  if (!w || !h) return null;
  const k = 240 / Math.max(w, h); pad.width = Math.round(w * k); pad.height = Math.round(h * k);
  const g = pad.getContext("2d", { willReadFrequently: true })!; g.drawImage(img, 0, 0, pad.width, pad.height);
  const c = g.getImageData(0, 0, pad.width, pad.height).data, px = new Uint8Array(pad.width * pad.height);
  for (let i = 0; i < px.length; i++) px[i] = (c[i * 4] * 77 + c[i * 4 + 1] * 150 + c[i * 4 + 2] * 29) >> 8;
  const axis = (x: number, y: number, z: number) => fromThree(new THREE.Vector3(x, y, z).applyQuaternion(cam.quaternion), 1);
  return { w: pad.width, h: pad.height, px, o: fromThree(cam.position), f: axis(0, 0, -1), r: axis(1, 0, 0), u: axis(0, 1, 0) };
}
/** so schnell folgt das Bild der Hand (ms) */
const CALM = 70;
type AskMotion = { requestPermission?: () => Promise<"granted" | "denied"> };
export class TiltTracker implements Tracker {
  onSight: Tracker["onSight"] = () => {};
  onEnd = (): void => {};
  private cam = new THREE.PerspectiveCamera(62, 1, 0.01, 60);
  private renderer: THREE.WebGLRenderer | null = null;
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private seen = false;
  private off: (() => void)[] = [];
  private loop: ((now: number) => void) | null = null;
  /** eye = Höhe des Handys über dem Boden (mm), vom Nutzer; tilt = Neigungsfehler aus dem Abgleich (Grad, + = zeigt in Wirklichkeit tiefer) */
  constructor(private eye: number, private tilt = 0) {}
  readonly reach = REACH;
  private long = LONG_FOV; private size = () => {};
  lens(fov: number): void { this.long = fov; this.size(); }
  private yaw = 0; private goal = new THREE.Quaternion();
  turnBy(deg: number): void { this.yaw += deg * Math.PI / 180; this.goal.premultiply(new THREE.Quaternion().setFromAxisAngle(this.cam.up, deg * Math.PI / 180)); }
  private pad = document.createElement("canvas");
  grab(): View | null { const v = this.video; return v && this.seen && v.readyState > 1 ? shot(v, v.videoWidth, v.videoHeight, this.cam, this.pad) : null; }
  async start(stage: HTMLElement, scene: THREE.Scene): Promise<void> {
    // iPhone: Bewegungssensor muss direkt beim Antippen erlaubt werden
    const ask = (window.DeviceOrientationEvent as unknown as AskMotion | undefined)?.requestPermission;
    if (ask && await ask.call(window.DeviceOrientationEvent) !== "granted") throw new Error("Bewegungssensor nicht erlaubt");
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } });
    const v = this.video = document.createElement("video");
    v.playsInline = true; v.muted = true; v.srcObject = this.stream; v.className = "au-video"; stage.append(v);
    await v.play().catch(() => {});
    this.stream.getVideoTracks()[0]?.addEventListener("ended", () => this.onEnd());
    const r = this.renderer = makeRenderer(); stage.append(r.domElement);
    const size = () => { const w = stage.clientWidth || innerWidth, h = stage.clientHeight || innerHeight; r.setSize(w, h); this.cam.aspect = w / h; this.cam.fov = fovFor(w / h, v.videoWidth / v.videoHeight || w / h, this.long); this.cam.updateProjectionMatrix(); };
    this.size = size; size(); v.addEventListener("resize", size); window.addEventListener("resize", size); this.off.push(() => window.removeEventListener("resize", size));
    this.cam.position.set(0, this.eye / 1000, 0);
    const e = new THREE.Euler(), back = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), z = new THREE.Vector3(0, 0, 1), scr = new THREE.Quaternion(), goal = this.goal, up = new THREE.Vector3(0, 1, 0), fix = new THREE.Quaternion(), fwd = new THREE.Vector3(), side = new THREE.Vector3();
    const turn = (ev: DeviceOrientationEvent) => {
      if (ev.beta === null || ev.gamma === null) return;
      const k = Math.PI / 180;
      e.set(ev.beta * k, (ev.alpha ?? 0) * k, -ev.gamma * k, "YXZ");
      goal.setFromEuler(e).multiply(back).multiply(scr.setFromAxisAngle(z, -(screen.orientation?.angle ?? 0) * k));
      if (this.tilt) { fwd.set(0, 0, -1).applyQuaternion(goal); side.set(-fwd.z, 0, fwd.x); if (side.lengthSq() > 1e-6) goal.premultiply(fix.setFromAxisAngle(side.normalize(), -this.tilt * k)); }
      if (this.yaw) goal.premultiply(fix.setFromAxisAngle(up, this.yaw));
      if (!this.seen) this.cam.quaternion.copy(goal);
      this.seen = true;
    };
    window.addEventListener("deviceorientation", turn); this.off.push(() => window.removeEventListener("deviceorientation", turn));
    let last = 0;
    this.loop = (now: number) => {
      // Zittern der Hand und des Sensors glätten
      if (this.seen) this.cam.quaternion.slerp(goal, 1 - Math.exp(-Math.min(200, now - last) / CALM)); last = now;
      fwd.set(0, 0, -1).applyQuaternion(this.cam.quaternion); const l = Math.hypot(fwd.x, fwd.z);
      // Senkrecht nach oben oder unten gibt es keine Richtung: Abstand beibehalten
      if (l > 0.05) this.cam.position.set((fwd.x / l) * this.reach / 1000, this.eye / 1000, (fwd.z / l) * this.reach / 1000);
      this.cam.updateMatrixWorld(); this.onSight(this.seen ? rayOf(this.cam.position, this.cam.quaternion) : null); r.render(scene, this.cam);
    };
    r.setAnimationLoop(this.loop);
  }
  camera(): THREE.Camera { return this.cam; }
  adjust(tilt: number, eye = this.eye): void { this.tilt = tilt; this.eye = eye; this.cam.position.y = eye / 1000; }
  pause(on: boolean): void {
    this.stream?.getVideoTracks().forEach((t) => (t.enabled = !on)); this.renderer?.setAnimationLoop(on ? null : this.loop);
    if (on) this.video?.pause(); else void this.video?.play().catch(() => {});
  }
  stop(): void {
    this.onEnd = () => {}; this.off.forEach((f) => f()); this.stream?.getTracks().forEach((t) => t.stop());
    this.video?.remove(); const r = this.renderer; if (r) { r.setAnimationLoop(null); r.domElement.remove(); r.dispose(); } this.renderer = null;
  }
}
