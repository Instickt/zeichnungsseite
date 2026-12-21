/**
 * Schräge gelbe Vorschau zu „Aus Grundriss zeichnen“: Der Grundriss kippt in die Schräge, die erkannten Wände stehen
 * darauf und wachsen mit der Höhe, die gerade eingetippt wird. Drehen und Zoomen wie in der 3D-Ansicht; Antippen meldet
 * Wand oder Öffnung zurück. Nur Darstellung – solange keine Höhe eingetragen ist, stehen die Wände als flacher Sockel da.
 */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { Point } from "../viewport";
import { cadMouse } from "../cad/mouseNav";
import { openingGeo, openingSize, wallBands } from "./building";
import type { DetectedPlan } from "./detectBuild";
import type { PlanPage, Wall } from "./model";

/** Sockel ohne eingetragene Höhe und größte dargestellte Höhe (nur Anzeige, mm) */
const STUB = 200, SHOW_MAX = 12000;
const DIR = new THREE.Vector3(0.75, -1.1, 1.05).normalize();
const YELLOW = "#ffc928", EDGE = "#b86f00";

export interface Room { l: number; r: number; t: number; b: number }
export interface Detect3dOptions {
  host: HTMLElement;
  plan: DetectedPlan;
  image: { url: string; minX: number; maxX: number; minY: number; maxY: number };
  off: Set<string>;
  /** freier Platz neben dem Fenster (Bildschirmpunkte in host) */
  room: () => Room;
  onTap: (id: string) => void;
}

export async function openDetect3d(o: Detect3dOptions) {
  const box = document.createElement("div");
  box.className = "pl-detect-3d";
  box.id = "pl-detect-3d";
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  const marks = document.createElement("div");
  marks.className = "pl-3d-marks";
  box.append(renderer.domElement, marks);

  const scene = new THREE.Scene();
  scene.add(new THREE.AmbientLight(0xffffff, 1.7));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(-0.5, -1, 2);
  scene.add(sun);
  const mats = {
    wall: new THREE.MeshStandardMaterial({ color: YELLOW, roughness: 0.6, metalness: 0 }),
    edge: new THREE.LineBasicMaterial({ color: EDGE }),
    glass: new THREE.MeshStandardMaterial({ color: "#7cc4ff", transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
    off: new THREE.LineDashedMaterial({ color: "#8a8f98", dashSize: 150, gapSize: 120 }),
    pick: new THREE.MeshBasicMaterial({ visible: false }),
  };
  const tex = await new THREE.TextureLoader().loadAsync(o.image.url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const I = o.image;
  const floorGeo = new THREE.PlaneGeometry(I.maxX - I.minX, I.maxY - I.minY), floorMat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.set((I.minX + I.maxX) / 2, (I.minY + I.maxY) / 2, -8);
  scene.add(floor);

  const camera = new THREE.PerspectiveCamera(32, 1, 10, 1e7);
  camera.up.set(0, 0, 1);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.maxPolarAngle = Math.PI * 0.49;
  cadMouse(renderer.domElement, controls);

  let walls = new THREE.Group();
  scene.add(walls);
  let shown = STUB, target = STUB, known = false, raf = 0, closed = false;
  let tilt: { start: number } | null = null, dist = 1;
  const drop = (g: THREE.Object3D) => g.traverse((x) => { (x as THREE.Mesh).geometry?.dispose(); });
  const quad = (P: Point[], z0: number, z1: number) => {
    const s = new THREE.Shape(P.map((q) => new THREE.Vector2(q.x, q.y)));
    const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(1, z1 - z0), bevelEnabled: false });
    g.translate(0, 0, z0);
    return g;
  };

  function build(): void {
    scene.remove(walls);
    drop(walls);
    walls = new THREE.Group();
    const page = { elements: [...o.plan.walls, ...o.plan.openings.filter((x) => !o.off.has(x.id))] } as unknown as PlanPage;
    for (const w of o.plan.walls) {
      if (o.off.has(w.id)) {
        const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([...w.points, w.points[0]].map((q) => new THREE.Vector3(q.x, q.y, 2))), mats.off);
        l.computeLineDistances();
        const p = new THREE.Mesh(quad(w.points, 0, 1), mats.pick);
        p.userData.id = w.id;
        walls.add(l, p);
        continue;
      }
      const wall: Wall = { ...w, height: shown };
      for (const b of wallBands(page, wall)) for (const poly of b.shape) {
        const ring = (r: [number, number][]) => r.slice(0, -1).map(([x, y]) => new THREE.Vector2(x, y));
        const s = new THREE.Shape(ring(poly[0] as [number, number][]));
        for (const hole of poly.slice(1)) s.holes.push(new THREE.Path(ring(hole as [number, number][])));
        const g = new THREE.ExtrudeGeometry(s, { depth: b.z1 - b.z0, bevelEnabled: false });
        g.translate(0, 0, b.z0);
        const m = new THREE.Mesh(g, mats.wall);
        m.userData.id = w.id;
        walls.add(m, new THREE.LineSegments(new THREE.EdgesGeometry(g, 30), mats.edge));
      }
      for (const op of o.plan.openings) {
        if (op.wallId !== w.id) continue;
        const geo = openingGeo(op, wall), size = openingSize(op);
        if (!geo) continue;
        const z0 = Math.min(size.sill, shown), z1 = Math.min(size.sill + size.height, shown);
        if (op.kind === "window" && !o.off.has(op.id) && z1 > z0 + 1) {
          const m = geo.depth / 2, hw = geo.width / 2, c = { x: geo.at.x + geo.n.x * m, y: geo.at.y + geo.n.y * m }, t = 15;
          const at = (a: number, b: number) => ({ x: c.x + geo.u.x * a + geo.n.x * b, y: c.y + geo.u.y * a + geo.n.y * b });
          walls.add(new THREE.Mesh(quad([at(-hw, -t), at(hw, -t), at(hw, t), at(-hw, t)], z0, z1), mats.glass));
        }
        // unsichtbare Fläche zum Antippen, auch wenn die Öffnung gerade weggelassen ist
        const pick = new THREE.Mesh(quad(geo.rect, 0, Math.max(shown, 1)), mats.pick);
        pick.userData.id = op.id;
        walls.add(pick);
      }
    }
    scene.add(walls);
    marks.replaceChildren(...o.plan.openings.filter((x) => o.plan.unsure.has(x.id) && !o.off.has(x.id) && !o.off.has(x.wallId)).map((x) => {
      const el = document.createElement("div");
      el.className = "pl-detect-q";
      el.textContent = "?";
      el.dataset.x = String(x.at.x); el.dataset.y = String(x.at.y);
      return el;
    }));
  }

  function render(): void {
    renderer.render(scene, camera);
    for (const el of marks.children as unknown as HTMLElement[]) {
      const v = new THREE.Vector3(Number(el.dataset.x), Number(el.dataset.y), Math.min(shown, 1100)).project(camera);
      el.style.left = `${((v.x + 1) / 2) * box.clientWidth}px`;
      el.style.top = `${((1 - v.y) / 2) * box.clientHeight}px`;
    }
  }

  const P = o.plan.walls.flatMap((w) => w.points);
  const bb = { x0: Math.min(...P.map((q) => q.x)), x1: Math.max(...P.map((q) => q.x)), y0: Math.min(...P.map((q) => q.y)), y1: Math.max(...P.map((q) => q.y)) };
  const centre = new THREE.Vector3((bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2, 900);
  const corners = [bb.x0, bb.x1].flatMap((x) => [bb.y0, bb.y1].flatMap((y) => [0, 3000].map((z) => new THREE.Vector3(x, y, z))));
  const place = (dir: THREE.Vector3, d: number) => { camera.position.copy(centre).addScaledVector(dir, d); camera.lookAt(centre); camera.updateMatrixWorld(); };
  /** Größe, bei der das ganze Haus in den freien Platz neben dem Fenster passt */
  function fit(): void {
    const w = o.host.clientWidth, h = o.host.clientHeight;
    if (w < 2 || h < 2) return;
    renderer.setSize(w, h, false);
    const r = o.room(), rw = Math.max(80, r.r - r.l), rh = Math.max(80, r.b - r.t);
    camera.aspect = w / h;
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
    let lo = 100, hi = 1e6;
    for (let i = 0; i < 40; i++) {
      const d = Math.sqrt(lo * hi);
      place(DIR, d);
      const ok = corners.every((c) => { const v = c.clone().applyMatrix4(camera.matrixWorldInverse); if (v.z > -1) return false; v.applyMatrix4(camera.projectionMatrix); return Math.abs(v.x) * w <= rw && Math.abs(v.y) * h <= rh; });
      if (ok) hi = d; else lo = d;
    }
    dist = hi;
    camera.near = dist / 200;
    camera.far = dist * 20;
    // Bildmitte in den freien Platz schieben
    camera.setViewOffset(w, h, w / 2 - (r.l + r.r) / 2, h / 2 - (r.t + r.b) / 2, w, h);
    controls.target.copy(centre);
  }

  const ease = (t: number) => t * t * (3 - 2 * t);
  function frame(now: number): void {
    raf = 0;
    if (closed) return;
    let more = false;
    if (tilt) {
      const t = Math.min(1, (now - tilt.start) / 900), e = ease(Math.max(0, t));
      const pol = Math.acos(DIR.z) * e + 0.01 * (1 - e), azi = Math.atan2(DIR.x, -DIR.y) * e;
      place(new THREE.Vector3(Math.sin(pol) * Math.sin(azi), -Math.sin(pol) * Math.cos(azi), Math.cos(pol)), dist);
      if (t >= 1) { tilt = null; controls.enabled = true; controls.update(); } else more = true;
    }
    if (Math.abs(shown - target) > 1) { shown += (target - shown) * 0.28; if (Math.abs(shown - target) <= 12) shown = target; else more = true; build(); }
    render();
    if (more) kick();
  }
  function kick(): void { if (!raf && !closed) raf = requestAnimationFrame(frame); }

  // Antippen (ohne Ziehen) = Wand oder Öffnung ändern
  let down: { x: number; y: number } | null = null;
  const el = renderer.domElement;
  el.addEventListener("pointerdown", (e) => { down = e.button === 0 && e.isPrimary ? { x: e.clientX, y: e.clientY } : null; });
  el.addEventListener("pointerup", (e) => {
    const d = down;
    down = null;
    if (!d || !e.isPrimary || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) return;
    const r = el.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
    const hits = ray.intersectObjects(walls.children, false).filter((x) => x.object.userData.id);
    if (!hits.length) return;
    // Öffnung und ihre Wand liegen fast gleich weit weg: dann zählt die Öffnung
    const near = hits.filter((x) => x.distance - hits[0].distance < 60), op = near.find((x) => o.plan.openings.some((q) => q.id === x.object.userData.id));
    o.onTap((op ?? hits[0]).object.userData.id as string);
  });
  controls.addEventListener("change", kick);
  const ro = new ResizeObserver(() => { fit(); if (!tilt) place(DIR, dist); kick(); });

  o.host.append(box);
  build();
  fit();
  controls.enabled = false;
  place(new THREE.Vector3(0, -0.01, 1).normalize(), dist);
  tilt = { start: performance.now() + 250 };
  ro.observe(o.host);
  kick();

  return {
    /** eingetippte Höhe in mm; null = (noch) keine */
    setHeight(mm: number | null): void { known = mm !== null; target = mm === null ? STUB : Math.max(50, Math.min(SHOW_MAX, mm)); kick(); },
    refresh(): void { build(); kick(); },
    close(): void {
      closed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      drop(walls);
      floorGeo.dispose(); floorMat.dispose(); tex.dispose();
      for (const m of Object.values(mats)) m.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      box.remove();
    },
    /** für Tests */
    info: () => ({ shown, target, known, tilting: !!tilt, polar: controls.getPolarAngle() }),
    screenOf(x: number, y: number, z: number): Point { const v = new THREE.Vector3(x, y, z).project(camera), r = el.getBoundingClientRect(); return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height }; },
  };
}
export type Detect3d = Awaited<ReturnType<typeof openDetect3d>>;
