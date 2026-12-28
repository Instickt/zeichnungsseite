/**
 * Nur zum Testen (`planung.html?gehen`): Das Handy verfolgt seinen Platz im Raum selbst („Google Play-Dienste für AR“ in Chrome auf Android).
 * Im ersten Versuch mussten damit auch Wände erkannt werden, das ging an glatten Wänden schief. Hier stehen die Wände durch die
 * Raummaße fest, gebraucht wird nur die Bewegung. Das Kamerabild zeigt der Browser selbst an, die Seite bekommt es nicht zu sehen.
 */
import * as THREE from "three";
import { EYE_GUESS, rayOf, type Tracker } from "./tracker";

export const wantsWalk = (): boolean => new URLSearchParams(location.search).has("gehen");
export async function canWalk(): Promise<boolean> { try { return !!navigator.xr && await navigator.xr.isSessionSupported("immersive-ar"); } catch { return false; } }

export class ArTracker implements Tracker {
  onSight: Tracker["onSight"] = () => {};
  onEnd = (): void => {};
  readonly walks = true;
  private renderer: THREE.WebGLRenderer | null = null;
  private session: XRSession | null = null;
  private base: XRReferenceSpace | null = null;
  private cam = new THREE.PerspectiveCamera(60, 1, 0.01, 60);
  /** Lage im Raum, wie das Handy sie meldet (Meter), und wo die Seite ihren Nullpunkt hat */
  private raw = new THREE.Vector3(); private zero = new THREE.Vector3();
  constructor(private eye: number = EYE_GUESS) {}
  async start(stage: HTMLElement, scene: THREE.Scene): Promise<void> {
    const root = stage.parentElement!, session = this.session = await navigator.xr!.requestSession("immersive-ar", { requiredFeatures: ["dom-overlay"], optionalFeatures: ["local"], domOverlay: { root } } as XRSessionInit);
    document.documentElement.classList.add("au-ar");
    const r = this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true }); r.setPixelRatio(Math.min(2, devicePixelRatio)); r.setClearColor(0, 0); stage.append(r.domElement);
    r.xr.enabled = true; r.xr.setReferenceSpaceType("local");
    session.addEventListener("end", () => { this.session = null; this.dispose(); this.onEnd(); });
    await r.xr.setSession(session); this.base = await session.requestReferenceSpace("local"); this.shift();
    const m = new THREE.Matrix4(), pos = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    r.setAnimationLoop((_t, frame?: XRFrame) => {
      // three läuft nebenbei auch im Takt der Seite, dort gibt es keine Lage im Raum
      if (!frame || !this.base) return; const now = frame.getViewerPose(this.base), space = r.xr.getReferenceSpace(), pose = space && frame.getViewerPose(space);
      if (now) this.raw.set(now.transform.position.x, now.transform.position.y, now.transform.position.z);
      r.render(scene, this.cam);
      // „emulated“ = nur geraten: Das Handy weiß gerade nicht, wo es ist
      if (!pose || pose.emulatedPosition) { this.onSight(null); return; }
      m.fromArray(pose.transform.matrix).decompose(pos, q, s); this.onSight(rayOf(pos, q));
    });
  }
  /** Nullpunkt auf den Boden unter der Stelle legen, an der man gerade steht */
  private shift(): void { const r = this.renderer; if (!r || !this.base) return; const z = this.zero; r.xr.setReferenceSpace(this.base.getOffsetReferenceSpace(new XRRigidTransform({ x: z.x, y: z.y - this.eye / 1000, z: z.z }))); }
  adjust(_tilt: number, eye = this.eye): void { this.eye = eye; this.shift(); }
  forget(): void { this.zero.set(this.raw.x, this.raw.y, this.raw.z); this.shift(); }
  camera(): THREE.Camera { const r = this.renderer; return r?.xr.isPresenting ? r.xr.getCamera().cameras[0] ?? r.xr.getCamera() : this.cam; }
  private dispose(): void { document.documentElement.classList.remove("au-ar"); const r = this.renderer; if (!r) return; r.setAnimationLoop(null); r.domElement.remove(); r.dispose(); this.renderer = null; }
  stop(): void { const s = this.session; this.onEnd = () => {}; if (s) void s.end().catch(() => {}); this.dispose(); }
}
