/**
 * Woher weiß das Programm, wohin die Kamera zeigt? Aus Neigung und Drehung des Handys und der Höhe, in der man es hält.
 * Eine Raumerkennung (WebXR) gibt es bewusst nicht: Sie braucht helle, gemusterte Räume und lief auf echten Handys zu unzuverlässig.
 * Der Drehsensor läuft beim Umdrehen langsam weg, der Blickwinkel ist je Handy anders, und das Bild kommt später als der Sensor.
 * Das alles berichtigt `hold.ts` an Bezugspunkten im Kamerabild.
 * Kamera-Welt: Millimeter, z = Höhe über dem Boden, Ursprung unter dem Handy. Das Kamerabild bleibt auf dem Gerät und wird nicht gespeichert.
 */
import * as THREE from "three";
import { add, cross, v3, type Ray, type V3 } from "./geo";
import { Hold, type Axes } from "./hold";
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
  /** Hält sich selbst an Bezugspunkten im Bild fest */
  readonly holds?: { /** so viele Bezugspunkte passten zuletzt */ good: number; /** Blickwinkel, sobald er sicher ist (Grad) */ fov: number | null };
  /** Einmal ganz herum: Was unterwegs gesetzt ist, liegt anteilig daneben und wird je nach Richtung zurückgedreht (Grad) */
  onRound?: (by: (yaw: number) => number) => void;
  /** Neuer Standort: Bezugspunkte neu suchen */
  forget?(): void;
  /** Man geht gerade umher: solange nichts festhalten */
  rest?(on: boolean): void;
  /** So schnell dreht sich das Handy (Grad je Sekunde) */
  speed?(): number;
  /** Bild der Kamera, verkleinert und in Graustufen, für die Suche nach Türen und Fenstern. null = gerade keins */
  grab?(): View | null;
  /** Kamera für die Beschriftungen */
  camera(): THREE.Camera;
  /** Kennt auch den Platz im Raum: Man darf herumgehen */
  readonly walks?: boolean;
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
/** so schnell gleitet eine Berichtigung ins Bild (ms), so oft wird ein Kamerabild ausgewertet (ms) */
const GLIDE = 90, EVERY = 60;
/** Sensorwerte der letzten Zeit (ms) */
const KEPT = 600;
const axesOf = (q: THREE.Quaternion): Axes => { const a = (x: number, y: number, z: number) => fromThree(new THREE.Vector3(x, y, z).applyQuaternion(q), 1); return { f: a(0, 0, -1), r: a(1, 0, 0), u: a(0, 1, 0) }; };
const quatOf = (s: Axes): THREE.Quaternion => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(toThree(s.r, 1), toThree(s.u, 1), toThree(s.f, -1)));
/** Drehgeschwindigkeit (rad/s) aus zwei Lagen kurz nacheinander */
function turnRate(a: Axes, b: Axes, dt: number): V3 { let w = v3(0, 0, 0); for (const k of ["f", "r", "u"] as const) w = add(w, cross(a[k], b[k]), 0.5 / dt); return w; }
type FrameInfo = { captureTime?: number };
type FrameVideo = { requestVideoFrameCallback?: (f: (now: number, m: FrameInfo) => void) => number };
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
  constructor(private eye: number, private tilt = 0) { this.hold = new Hold({ eye, reach: REACH, fov: LONG_FOV }); }
  readonly reach = REACH;
  private long = LONG_FOV; private size = () => {};
  private hold: Hold;
  private resting = false; private past: { t: number; q: THREE.Quaternion }[] = [];
  onRound: NonNullable<Tracker["onRound"]> = () => {};
  get holds(): NonNullable<Tracker["holds"]> { return { good: this.hold.good, fov: this.hold.fovSure < 0.03 ? this.hold.fov : null }; }
  lens(fov: number): void { if (this.hold.fovSure < 0.02) return; this.hold.setFov(fov); this.long = fov; this.size(); }
  forget(): void { this.hold.forget(); }
  rest(on: boolean): void { this.resting = on; }
  speed(): number { const a = this.past.at(-1), b = a && this.past.find((x) => x.t > a.t - 180); return a && b && a.t - b.t > 30 ? (a.q.angleTo(b.q) * 180 / Math.PI) / ((a.t - b.t) / 1000) : 0; }
  /** Sensorlage zu einem Zeitpunkt (ms) */
  private at(t: number): THREE.Quaternion {
    const P = this.past; let i = P.length - 1; while (i > 0 && P[i - 1].t > t) i--; if (i <= 0) return P[0].q; const a = P[i - 1], b = P[i]; return a.q.clone().slerp(b.q, Math.max(0, Math.min(1, (t - a.t) / Math.max(1, b.t - a.t))));
  }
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
    this.hold.onRound = (by) => this.onRound(by);
    const e = new THREE.Euler(), goal = new THREE.Quaternion(), back = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), z = new THREE.Vector3(0, 0, 1), scr = new THREE.Quaternion(), fix = new THREE.Quaternion(), fwd = new THREE.Vector3(), side = new THREE.Vector3();
    const turn = (ev: DeviceOrientationEvent) => {
      if (ev.beta === null || ev.gamma === null) return;
      const k = Math.PI / 180;
      e.set(ev.beta * k, (ev.alpha ?? 0) * k, -ev.gamma * k, "YXZ");
      goal.setFromEuler(e).multiply(back).multiply(scr.setFromAxisAngle(z, -(screen.orientation?.angle ?? 0) * k));
      if (this.tilt) { fwd.set(0, 0, -1).applyQuaternion(goal); side.set(-fwd.z, 0, fwd.x); if (side.lengthSq() > 1e-6) goal.premultiply(fix.setFromAxisAngle(side.normalize(), -this.tilt * k)); }
      const t = ev.timeStamp > 0 && Math.abs(performance.now() - ev.timeStamp) < 1000 ? ev.timeStamp : performance.now(); if (this.past.length && t <= this.past.at(-1)!.t) return;
      this.past.push({ t, q: goal.clone() }); while (this.past.length > 2 && this.past[1].t < t - KEPT) this.past.shift();
      this.seen = true;
    };
    window.addEventListener("deviceorientation", turn); this.off.push(() => window.removeEventListener("deviceorientation", turn));
    // Zu jedem Kamerabild gehört die Sensorlage von dem Moment, in dem es aufgenommen wurde: So kleben die Linien am Bild
    let last = 0, shot_ = 0, done = 0, fresh = false, ticks = -1, own: boolean | null = null; const F = v as unknown as FrameVideo, shown = new THREE.Quaternion(), want = new THREE.Quaternion(); let first = true;
    const frame = (now: number, m: FrameInfo) => {
      const c = m.captureTime, ok = c !== undefined && now - c > -5 && now - c < 400; own ??= ok; shot_ = own && ok ? c! : now; fresh = true;
      if (this.renderer) F.requestVideoFrameCallback?.(frame);
    };
    F.requestVideoFrameCallback?.(frame);
    this.loop = (now: number) => {
      if (!F.requestVideoFrameCallback && v.currentTime !== ticks) { ticks = v.currentTime; shot_ = now; fresh = true; }
      if (this.seen) {
        // Bleiben die Bilder aus, geht es mit dem Sensor allein weiter
        const at = now - shot_ < 250 ? shot_ - this.hold.lag * 1000 : now, q = this.at(at);
        if (fresh && now - done >= EVERY && !this.resting && v.readyState > 1) {
          fresh = false; const D = 25, a = axesOf(this.at(at - D)), b = axesOf(this.at(at + D)), w = turnRate(a, b, (2 * D) / 1000), pic = shot(v, v.videoWidth, v.videoHeight, this.cam, this.pad);
          if (pic) { this.hold.see(pic, axesOf(q), w, done ? Math.min(0.5, (now - done) / 1000) : 0.1); if (this.hold.fovSure < 0.04 && Math.abs(this.hold.fov - this.long) > 0.4) { this.long = this.hold.fov; size(); } }
          done = now;
        }
        // Die Berichtigung gleitet hinein, die Bewegung der Hand kommt sofort
        want.copy(quatOf(this.hold.axes(axesOf(q)))).multiply(q.clone().invert()); if (first) { shown.copy(want); first = false; } else shown.slerp(want, 1 - Math.exp(-Math.min(200, now - last) / GLIDE)); this.cam.quaternion.copy(shown).multiply(q);
      }
      last = now; const o = this.hold.place(axesOf(this.cam.quaternion).f); this.cam.position.lerp(toThree(o), this.placed ? 1 - Math.exp(-1 / 4) : 1); this.placed = this.seen;
      this.cam.updateMatrixWorld(); this.onSight(this.seen ? rayOf(this.cam.position, this.cam.quaternion) : null); r.render(scene, this.cam);
    };
    r.setAnimationLoop(this.loop);
  }
  camera(): THREE.Camera { return this.cam; }
  private placed = false;
  adjust(tilt: number, eye = this.eye): void { this.hold.refit(eye, tilt - this.tilt); const k = tilt - this.tilt; this.tilt = tilt; this.eye = eye; this.past = this.past.map((x) => { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(x.q), s = new THREE.Vector3(-f.z, 0, f.x); return s.lengthSq() < 1e-6 ? x : { t: x.t, q: x.q.clone().premultiply(new THREE.Quaternion().setFromAxisAngle(s.normalize(), (-k * Math.PI) / 180)) }; }); this.placed = false; }
  pause(on: boolean): void {
    this.stream?.getVideoTracks().forEach((t) => (t.enabled = !on)); this.renderer?.setAnimationLoop(on ? null : this.loop);
    if (on) this.video?.pause(); else void this.video?.play().catch(() => {});
  }
  stop(): void {
    this.onEnd = () => {}; this.off.forEach((f) => f()); this.stream?.getTracks().forEach((t) => t.stop());
    this.video?.remove(); const r = this.renderer; if (r) { r.setAnimationLoop(null); r.domElement.remove(); r.dispose(); } this.renderer = null;
  }
}
