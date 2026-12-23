/** Elektro in der 3D-Ansicht: Kabelwege mit Höhen und die Bauteile an Wand und Decke */
import * as THREE from "three";
import type { PlanPage } from "../plan/model";
import type { Point } from "../viewport";
import { elView } from "./draw";
import { KIND, height, isHome } from "./model";
import { besideWindow } from "./outfit";
import { isLink } from "./site";

export interface SceneOut { mat(color: string, o?: THREE.MeshStandardMaterialParameters): THREE.Material; own(d: { dispose(): void }): void; add(o: THREE.Object3D): void; extend(x: number, y: number, z: number): void; floor: number }
export function addElectro(page: PlanPage, out: SceneOut): void {
  const v = elView(page); if (!v) return;
  const { site, plan } = v, home = isHome(site), F = out.floor, up = new THREE.Vector3(0, 1, 0), V = (q: Point, h: number) => new THREE.Vector3(q.x, q.y, h + F);
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, p: THREE.Vector3, turn = 0) => { out.own(g); const x = new THREE.Mesh(g, m); x.position.copy(p); x.rotation.z = turn; x.userData.glass = true; out.add(x); out.extend(p.x, p.y, p.z); return x; };
  for (const c of plan?.circuits ?? []) {
    const m = out.mat(c.color, { emissive: c.color, emissiveIntensity: 0.25 }), R = home ? 20 : 45, o = (v.lanes.get(c.no) ?? 0) * (home ? 44 : 100), z = site.routeZ + o * 0.35, S = (q: Point) => V({ x: q.x + o, y: q.y + o }, z);
    const tube = (a: THREE.Vector3, b: THREE.Vector3) => { const l = a.distanceTo(b); if (l < 2) return; const t = mesh(new THREE.CylinderGeometry(R, R, l + R, 8), m, a.clone().add(b).multiplyScalar(0.5)); t.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize()); };
    const line = (P: THREE.Vector3[]) => P.forEach((p, i) => { if (i) tube(P[i - 1], p); });
    const b0 = plan!.board, first = c.route.branches[0]; if (first) line([V(b0.at, height(b0)), V(b0.at, z), S(first.pts[0])]);
    for (const b of c.route.branches) {
      const d = c.devs.find((x) => x.id === b.dev); if (!d) continue;
      const q = besideWindow(site, d), end = b.pts[b.pts.length - 1];
      line([...b.pts.map(S), ...(q ? [V(q.at, z), V(q.at, height(d))] : [V(end, z), V(d.at, z)]), V(d.at, height(d))]);
    }
  }
  const white = out.mat("#f4f6f8"), glow = out.mat("#ffe9a8", { emissive: "#ffd766", emissiveIntensity: 0.8 });
  for (const d of site.devs) {
    if (isLink(d.id)) continue;
    const role = KIND[d.kind].role, big = !home && !site.rooms.some((r) => r.id === d.room && r.type === "arbeiten"), S = big ? 3 : 1.7, r = ((d.dir ?? 0) * Math.PI) / 180, z = height(d), k = KIND[d.kind].sockets ?? 1;
    const box = (dep: number, w: number, hh: number, m: THREE.Material) => mesh(new THREE.BoxGeometry(dep, w, hh), m, V({ x: d.at.x + Math.cos(r) * (d.dir === undefined ? 0 : dep / 2), y: d.at.y + Math.sin(r) * (d.dir === undefined ? 0 : dep / 2) }, z), r);
    const disc = (w: number, hh: number, m: THREE.Material) => { const x = mesh(new THREE.CylinderGeometry(w, w, hh, 28), m, V(d.at, Math.min(z, site.ceiling) - hh / 2)); x.rotation.x = Math.PI / 2; };
    if (d.kind === "langfeld") mesh(new THREE.BoxGeometry(1500, 110, 70), glow, V(d.at, Math.min(z, site.ceiling) - 40));
    else if (role === "licht" && d.dir === undefined) disc(d.kind === "hallenstrahler" ? 420 : 170, d.kind === "hallenstrahler" ? 160 : 60, glow);
    else if (role === "melder" || d.kind === "wlan") disc(60 * 1.7, 45, white);
    else if (d.kind === "verteiler") box(130, home ? 420 : 900, home ? 700 : 1500, out.mat("#dfe4e9"));
    else if (/^(wallbox|pv|speicher)$/.test(d.kind)) box(130, 320, 460, out.mat("#3a414a"));
    else if (d.kind === "motor") mesh(new THREE.BoxGeometry(2200, 1500, 1500), out.mat("#5d6b7a"), V(d.at, 750), r);
    else if (/^(herd|geraet)$/.test(d.kind)) mesh(new THREE.BoxGeometry(580, 580, 850), out.mat("#e6eaee"), V({ x: d.at.x + Math.cos(r) * 300, y: d.at.y + Math.sin(r) * 300 }, z > 1200 ? z : 425), r);
    else box(18, (71 * k + 10) * S, 81 * S, /^cee/.test(d.kind) ? out.mat("#d63a34") : role === "licht" ? glow : v.byDev.get(d.id) ? out.mat(v.byDev.get(d.id)!.color) : out.mat("#8a96a3"));
  }
}
