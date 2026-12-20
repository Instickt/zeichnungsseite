/**
 * Drehpunkt (Hotfix 20.12.2026): Gedreht wird immer um die Mitte des Teils bzw. der Baugruppe. Ist eine Fläche,
 * Kante oder (in der Baugruppe) ein Bauteil gewählt, wird um dessen Mitte gedreht. Der Drehpunkt rückt dabei
 * weich in die Bildmitte (nur Verschieben, die Blickrichtung bleibt). Auswahl aufheben = wieder die Teilmitte.
 */
import * as THREE from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";

export class Pivot {
  private raf = 0;
  private key = "";
  animating = false;
  constructor(private camera: THREE.Camera, private controls: OrbitControls, private render: () => void) {}

  /** Drehpunkt setzen, wenn sich die Auswahl (key) geändert hat */
  set(key: string, p: THREE.Vector3 | null, ms = 260): void {
    if (key === this.key) return;
    this.key = key;
    if (!p || !Number.isFinite(p.x + p.y + p.z)) return;
    this.panTo(p, ms);
  }
  /** Auswahl zurücksetzen, ohne zu verschieben (z. B. nach „Einpassen“ oder neuer Ansicht) */
  reset(key = ""): void { this.key = key; }

  private panTo(p: THREE.Vector3, ms: number): void {
    cancelAnimationFrame(this.raf);
    const start = this.controls.target.clone(), t0 = performance.now();
    if (start.distanceTo(p) < 1e-9) { this.animating = false; return; }
    this.animating = true;
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / ms), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      const want = start.clone().lerp(p, e);
      const d = want.sub(this.controls.target);
      this.camera.position.add(d);
      this.controls.target.add(d);
      this.controls.update();
      this.render();
      if (k < 1) this.raf = requestAnimationFrame(step);
      else this.animating = false;
    };
    this.raf = requestAnimationFrame(step);
  }
}
