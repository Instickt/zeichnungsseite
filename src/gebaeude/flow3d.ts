/** Teile, die in 3D die Fertigungsstraße entlanglaufen (Zeitraffer), am Platz kurz warten und weiterwandern */
import * as THREE from "three";
import { flowPath } from "./factory";
import { itemBase } from "./geo";
import type { House } from "./model";
import type { Nav } from "./people";
const PACE = 2600, STAY = 0.9, UP = 1000;
export class Flow3 {
  readonly group = new THREE.Group(); private mesh: THREE.InstancedMesh | null = null; private path: { p: THREE.Vector3; t: number }[] = []; private total = 0; private time = 0; private m = new THREE.Matrix4(); private v = new THREE.Vector3();
  clear(): void { if (!this.mesh) return; this.group.clear(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); this.mesh = null; this.path = []; }
  set(h: House, nav: Nav | null): void {
    this.clear(); const P = flowPath(h); if (P.length < 2) return; let t = 0; const add = (x: number, y: number, z: number, wait = 0) => { const p = new THREE.Vector3(x, y, z + UP), L = this.path[this.path.length - 1]; if (L) t += L.p.distanceTo(p) / PACE; this.path.push({ p, t }); if (wait) { t += wait; this.path.push({ p: p.clone(), t }); } };
    P.forEach(({ item: a }, i) => { add(a.x, a.y, itemBase(h, a), STAY); const b = P[i + 1]?.item; if (!b || !nav) return; const si = nav.grids.findIndex((g) => g.storey === a.storey), ti = nav.grids.findIndex((g) => g.storey === b.storey), r = si >= 0 && ti >= 0 ? nav.route(si, a, ti, b) : null; r?.forEach((s) => add(s.x, s.y, s.z)); });
    this.total = t; const n = Math.max(3, Math.min(60, Math.round(t / 2.2))); this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(320, 320, 240), new THREE.MeshStandardMaterial({ color: "#f57c00", roughness: 0.55 }), n); this.mesh.frustumCulled = false; this.group.add(this.mesh); this.place();
  }
  private place(): void { if (!this.mesh) return; const n = this.mesh.count; for (let i = 0; i < n; i++) { const t = (this.time + (i * this.total) / n) % this.total; let k = 1; while (k < this.path.length - 1 && this.path[k].t < t) k++; const a = this.path[k - 1], b = this.path[k], f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 1; this.v.lerpVectors(a.p, b.p, Math.min(1, Math.max(0, f))); const s = Math.min(1, t / 0.4, (this.total - t) / 0.4); this.m.makeScale(s, s, s).setPosition(this.v); this.mesh.setMatrixAt(i, this.m); } this.mesh.instanceMatrix.needsUpdate = true; }
  step(dt: number): boolean { if (!this.mesh || !this.total) return false; this.time += dt; this.place(); return true; }
}
