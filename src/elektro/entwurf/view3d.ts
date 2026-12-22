/** 3D im Entwurf: Gebäude aus der vorhandenen 3D-Szene, dazu Kabel mit Höhen und die Bauteile an der Wand. */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { makePage, type Opening, type Wall } from "../../plan/model";
import { buildPlanScene } from "../../plan/scene3d";
import type { Plan } from "../circuits";
import { KIND, height, type Site } from "../model";
import { besideWindow } from "../outfit";

function page(site: Site) {
  const p = makePage("plan", "Entwurf");
  const at = new Map<string, { u: { x: number; y: number }; n: { x: number; y: number }; w: Site["walls"][number] }>();
  for (const w of site.walls) {
    const l = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y), u = { x: (w.b.x - w.a.x) / l, y: (w.b.y - w.a.y) / l }, n = { x: -u.y, y: u.x }, k = w.t / 2;
    const P = (q: { x: number; y: number }, s: number) => ({ x: q.x + n.x * k * s, y: q.y + n.y * k * s });
    at.set(w.id, { u, n, w });
    p.elements.push({ id: w.id, type: "wall", shape: "rect", points: [P(w.a, 1), P(w.b, 1), P(w.b, -1), P(w.a, -1)], height: site.ceiling } as Wall);
  }
  site.openings.forEach((o, i) => {
    const { u, n, w } = at.get(o.wall)!;
    p.elements.push({ id: `op${i}`, type: "opening", kind: o.kind, wallId: o.wall, at: { x: w.a.x + u.x * o.at + (n.x * w.t) / 2, y: w.a.y + u.y * o.at + (n.y * w.t) / 2 }, angle: (Math.atan2(u.y, u.x) * 180) / Math.PI, width: o.w, height: o.h, sill: o.sill ?? 0, flip: 0 } as Opening);
  });
  return p;
}

export async function show3d(host: HTMLElement, plan: Plan, lane: Map<string, number>, opt: { inside?: { eye: [number, number, number]; to: [number, number, number]; fov: number }; focus?: string } = {}): Promise<() => void> {
  const { site } = plan, ps = await buildPlanScene(page(site), {}, {}), sc = ps.scene, inside = !!opt.inside, big = site.ceiling > 4000;
  sc.background = new THREE.Color(inside ? "#cfd6dc" : "#1a1d21");
  sc.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (o.userData.wallId && m) { m.color.set(inside ? "#f1efe9" : "#8d97a5"); m.opacity = inside ? 1 : big ? 0.16 : 0.26; m.transparent = !inside; m.depthWrite = inside; } if (o.userData.plane || ((o as THREE.Line).isLine && o.parent === sc)) o.visible = false; });
  const mat = (c: string, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, ...o });
  const box = (w: number, d: number, h: number, m: THREE.Material, x: number, y: number, z: number, rot = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, d, h), m); b.position.set(x, y, z); b.rotation.z = rot; sc.add(b); return b; };
  const xs = site.walls.flatMap((w) => [w.a.x, w.b.x]), ys = site.walls.flatMap((w) => [w.a.y, w.b.y]), X = Math.max(...xs), Y = Math.max(...ys);
  box(X + 300, Y + 300, 60, mat(inside ? "#b79a74" : "#262b32"), X / 2, Y / 2, -32);
  if (inside) { box(X, Y, 40, mat("#fbfbf9"), X / 2, Y / 2, site.ceiling + 20); sc.add(new THREE.HemisphereLight(0xffffff, 0xbfae95, 0.9)); }
  const R = big ? 45 : 14, up = new THREE.Vector3(0, 1, 0), tube = (a: THREE.Vector3, b: THREE.Vector3, m: THREE.Material, r = R) => { const l = a.distanceTo(b); if (l < 1) return; const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l + r, 10), m); t.position.copy(a).add(b).multiplyScalar(0.5); t.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize()); sc.add(t); };
  if (!inside) for (const c of plan.circuits) {
    const dim = opt.focus && opt.focus !== c.id, m = mat(c.color, { emissive: c.color, emissiveIntensity: 0.35, transparent: !!dim, opacity: dim ? 0.12 : 1 }), o = (lane.get(c.id) ?? 0) * (big ? 110 : 36), z = site.routeZ + o * 0.35;
    const V = (q: { x: number; y: number }, h = z) => new THREE.Vector3(q.x + o, q.y + o, h);
    tube(new THREE.Vector3(plan.board.at.x + o * 0.4, plan.board.at.y + o * 0.6, height(plan.board)), V(c.route.branches[0].pts[0]), m);
    for (const b of c.route.branches) {
      for (let i = 1; i < b.pts.length; i++) tube(V(b.pts[i - 1]), V(b.pts[i]), m);
      const d = c.devs.find((x) => x.id === b.dev)!, q = besideWindow(site, d), e = q?.at ?? b.pts[b.pts.length - 1];
      const l = V(b.pts[b.pts.length - 1]), P = q ? [l, new THREE.Vector3(q.at.x, q.at.y, z), new THREE.Vector3(q.at.x, q.at.y, height(d)), new THREE.Vector3(d.at.x, d.at.y, height(d))] : [l, new THREE.Vector3(e.x, e.y, z), new THREE.Vector3(d.at.x, d.at.y, z), new THREE.Vector3(d.at.x, d.at.y, height(d))];
      for (let i = 1; i < P.length; i++) tube(P[i - 1], P[i], m);
    }
  }
  for (const t of site.trays) for (let i = 1; i < t.pts.length; i++) { const a = t.pts[i - 1], b = t.pts[i], l = Math.hypot(b.x - a.x, b.y - a.y); box(l, t.w * 3.4, 40, mat("#9aa3ae", { metalness: 0.5, transparent: true, opacity: 0.45 }), (a.x + b.x) / 2, (a.y + b.y) / 2, site.routeZ - 230, Math.atan2(b.y - a.y, b.x - a.x)); }
  for (const b of site.blocks) box(b.w, b.h, 1900, mat("#4b5663"), b.x + b.w / 2, b.y + b.h / 2, 950);
  const white = mat("#f7f8f9", inside ? {} : { emissive: "#ffffff", emissiveIntensity: 0.35 }), glow = mat("#fff3c4", { emissive: "#ffd766", emissiveIntensity: 0.9 }), S = big ? 4 : inside ? 1 : 1.7;
  for (const d of site.devs) {
    const role = KIND[d.kind].role, z = height(d), r = ((d.dir ?? 0) * Math.PI) / 180, off = d.dir === undefined ? 0 : (site.walls.find((w) => Math.abs((w.b.x - w.a.x) * (d.at.y - w.a.y) - (w.b.y - w.a.y) * (d.at.x - w.a.x)) / Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) < 30)?.t ?? 150) / 2 + 6;
    const x = d.at.x + Math.cos(r) * off, y = d.at.y + Math.sin(r) * off, n = KIND[d.kind].sockets ?? 1;
    if (role === "licht" && d.dir === undefined) { const m = new THREE.Mesh(new THREE.CylinderGeometry(big ? 420 : 170, big ? 420 : 170, big ? 160 : 60, 32), glow); m.rotation.x = Math.PI / 2; m.position.set(x, y, Math.min(z, site.ceiling) - 40); sc.add(m); }
    else if (d.kind === "verteiler") box(120 * (big ? 3 : 1), 560 * (big ? 2.4 : 1), 900 * (big ? 2.2 : 1), mat("#e8ebee"), x, y, z, r);
    else if (d.kind === "wallbox") box(130, 320, 460, mat("#2f343b"), x, y, z, r);
    else if (d.kind === "klima") box(320, 850, 620, white, x + Math.cos(r) * 200, y + Math.sin(r) * 200, z, r);
    else if (d.kind === "lueftung") box(3200, 1500, 1100, mat("#c5ccd4"), x, y, z);
    else if (role === "melder") { const m = new THREE.Mesh(new THREE.CylinderGeometry(55 * S, 55 * S, 40, 24), white); m.rotation.x = Math.PI / 2; m.position.set(x, y, z - 25); sc.add(m); }
    else if (role === "steckdose" || role === "schalter" || role === "daten" || /^cee/.test(d.kind)) {
      const w = (71 * n + 10) * S, cee = /^cee/.test(d.kind);
      if (d.dir === undefined) continue;
      box(14, w, 81 * S, cee ? mat("#d63a34") : white, x, y, z, r);
      if (inside) for (let i = 0; i < n; i++) { const t = (i - (n - 1) / 2) * 71, k = role === "schalter" ? new THREE.BoxGeometry(6, 55, 55) : new THREE.CylinderGeometry(20, 20, 6, 24); const c = new THREE.Mesh(k, mat(role === "schalter" ? "#ffffff" : "#cdd3d8")); c.position.set(x + Math.cos(r) * 9 - Math.sin(r) * t, y + Math.sin(r) * 9 + Math.cos(r) * t, z); c.rotation.set(0, 0, r); if (role !== "schalter") c.rotateZ(Math.PI / 2); sc.add(c); }
    }
  }
  const ren = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }), cam = new THREE.PerspectiveCamera(opt.inside?.fov ?? 34, 1, 10, 400000);
  cam.up.set(0, 0, 1); host.append(ren.domElement);
  const target = new THREE.Vector3(X / 2, Y / 2, big ? 1500 : 700);
  if (opt.inside) { cam.position.set(...opt.inside.eye); target.set(...opt.inside.to); }
  const draw = () => { cam.lookAt(target); ren.render(sc, cam); };
  const size = () => {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
    ren.setPixelRatio(devicePixelRatio); ren.setSize(w, h); cam.aspect = w / h;
    if (!opt.inside) { const k = Math.max(X / Math.min(1.5, cam.aspect) , Y) * (big ? 1.5 : 1.62); cam.position.set(X / 2 - k * 0.42, Y / 2 - k * 1.05, k * 0.98); }
    if (!opt.inside && w > 800) cam.setViewOffset(w, h, -w * 0.08, h * 0.02, w, h);
    cam.updateProjectionMatrix(); draw();
  };
  const ctl = new OrbitControls(cam, ren.domElement); ctl.target.copy(target); ctl.addEventListener("change", () => ren.render(sc, cam));
  const ro = new ResizeObserver(size); ro.observe(host); size();
  return () => { ro.disconnect(); ctl.dispose(); ren.dispose(); ps.dispose(); ren.domElement.remove(); };
}
