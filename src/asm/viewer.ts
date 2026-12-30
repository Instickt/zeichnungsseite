/**
 * 3D-Ansicht der Baugruppe (three.js). Zeigt die Netze aller Teile in ihrer Lage, hebt Flächen und ganze Kanten
 * unter dem Mauszeiger hervor und meldet Klicks und Ziehen. Rechnen tut sie nichts – das macht der Löser.
 * Bedienung: links ziehen auf leerer Fläche = drehen, rechts/mittel = verschieben, Rad = zoomen,
 * links ziehen auf einem beweglichen Teil = Teil verschieben bzw. drehen.
 */
import { paced } from "../pace";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Pivot } from "../cad/pivot";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import type { PartGeom } from "./topo";
import { cadMouse } from "../cad/mouseNav";
import type { Ref } from "./model";
import { poseMatrix, type Pose, type V3 } from "./vec";

export interface PartView { id: string; group: THREE.Group; mesh: THREE.Mesh; edges: THREE.LineSegments; geom: PartGeom; mat: THREE.MeshStandardMaterial; pose: Pose; offset: THREE.Vector3; axes: AxisSeg[]; axisLines: LineSegments2 | null }
/** Mittellinie eines Teils (Bauteil-Koordinaten): Zylinderflächen mit gemeinsamer Achse zusammengefasst */
export interface AxisSeg { a: V3; b: V3; faces: number[] }

/** Mittellinien aller Zylinderflächen (Bohrungen, Schäfte), fluchtende zu einer Linie zusammengefasst */
export function axisSegments(geom: PartGeom): AxisSeg[] {
  const out: { p: V3; d: V3; t0: number; t1: number; faces: number[] }[] = [];
  for (const f of geom.faces) {
    if (f.kind !== "cyl" || !f.axis) continue;
    const d = f.axis, ext = Math.max(4, 0.6 * (f.r ?? 0));
    const t0 = (f.t0 ?? -5) - ext, t1 = (f.t1 ?? 5) + ext;
    const hit = out.find((o) => {
      if (Math.abs(Math.abs(o.d[0] * d[0] + o.d[1] * d[1] + o.d[2] * d[2]) - 1) > 1e-6) return false;
      const w = [f.p[0] - o.p[0], f.p[1] - o.p[1], f.p[2] - o.p[2]];
      const k = w[0] * o.d[0] + w[1] * o.d[1] + w[2] * o.d[2];
      return Math.hypot(w[0] - k * o.d[0], w[1] - k * o.d[1], w[2] - k * o.d[2]) < 0.01;
    });
    if (hit) {
      const k = (f.p[0] - hit.p[0]) * hit.d[0] + (f.p[1] - hit.p[1]) * hit.d[1] + (f.p[2] - hit.p[2]) * hit.d[2];
      const s = Math.sign(hit.d[0] * d[0] + hit.d[1] * d[1] + hit.d[2] * d[2]) || 1;
      const a0 = k + s * t0, a1 = k + s * t1;
      hit.t0 = Math.min(hit.t0, a0, a1); hit.t1 = Math.max(hit.t1, a0, a1); hit.faces.push(f.id);
    } else out.push({ p: f.p, d, t0, t1, faces: [f.id] });
  }
  return out.map((o) => ({ a: [o.p[0] + o.t0 * o.d[0], o.p[1] + o.t0 * o.d[1], o.p[2] + o.t0 * o.d[2]], b: [o.p[0] + o.t1 * o.d[0], o.p[1] + o.t1 * o.d[1], o.p[2] + o.t1 * o.d[2]], faces: o.faces }));
}
export type Filter = (ref: Ref) => boolean;
export type Mark = { ref: Ref; color: string };
export interface RotAxis { d: V3; color: string; label: string }
export interface Tag { p: V3; text: string; color: string }
/** Positionsnummern links und rechts neben dem Bild anordnen, nach Höhe sortiert, ohne Überlappung */
export function layoutBalloons<T extends { x: number; y: number }>(pts: T[], box: { x0: number; x1: number; y0: number; y1: number }, gap: number): { p: T; bx: number; by: number }[] {
  const cx = (box.x0 + box.x1) / 2, out: { p: T; bx: number; by: number }[] = [];
  const side = pts.map((p) => p.x < cx);
  // eine Seite überfüllt: die mittleren Punkte auf die andere Seite geben
  const cap = Math.max(1, Math.floor((box.y1 - box.y0) / gap) + 1);
  for (const left of [true, false]) {
    const over = pts.map((p, i) => ({ i, d: Math.abs(p.x - cx) })).filter((x) => side[x.i] === left).sort((a, b) => a.d - b.d);
    const need = Math.max(over.length - cap, Math.floor((over.length * 2 - pts.length) / 2) - 2);
    for (const x of over.slice(0, Math.max(0, need))) side[x.i] = !left;
  }
  for (const left of [true, false]) {
    const col = pts.filter((_, i) => side[i] === left).sort((a, b) => a.y - b.y);
    const ys = col.map((k) => Math.min(box.y1, Math.max(box.y0, k.y)));
    for (let k = 1; k < ys.length; k++) ys[k] = Math.max(ys[k], ys[k - 1] + gap);
    const over = ys.length ? ys[ys.length - 1] - box.y1 : 0;
    if (over > 0) for (let k = ys.length - 1; k >= 0; k--) ys[k] = Math.min(ys[k], k < ys.length - 1 ? ys[k + 1] - gap : box.y1);
    col.forEach((p, k) => out.push({ p, bx: left ? box.x0 : box.x1, by: ys[k] }));
  }
  return out;
}

export class AsmViewer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly parts = new Map<string, PartView>();
  private root = new THREE.Group();
  private marks = new THREE.Group();
  private hover = new THREE.Group();
  private grid: THREE.GridHelper;
  private ray = new THREE.Raycaster();
  hoverRef: Ref | null = null;
  /** Nur passende Elemente hervorheben (z. B. bei gewählter Abhängigkeitsart) */
  filter: Filter | null = null;
  /** zusätzliche Hervorhebung: ganze Teile (Auswahl, Kollision) */
  partTint = new Map<string, string>();
  /** Ziehen mit der linken Taste: aus (Standard), frei im Raum, entlang einer Achse (Pfeile) oder drehen */
  dragMode: "none" | "move" | "axis" | "rotate" = "none";
  /** Teil mit Achsen-Pfeilen (Verschieben auf Achse) */
  private gizmo: THREE.Group | null = null;
  private gizmoPart: string | null = null;
  canDrag: (part: string) => boolean = () => true;
  onHover: (ref: Ref | null) => void = () => {};
  onClick: (ref: Ref | null, part: string | null, ev: PointerEvent) => void = () => {};
  onDragStart: (part: string, grabLocal: V3) => void = () => {};
  onDrag: (part: string, target: V3) => void = () => {};
  onDragEnd: (part: string) => void = () => {};
  /** Drehen: Teil angefasst – Ringe dafür zeigen; false = lässt sich nicht drehen */
  onRotatePick: (part: string) => boolean = () => false;
  onRotateStart: (axis: number) => void = () => {};
  /** Winkel seit dem Anfassen (rad); fine = ohne Einrasten (Umschalt-Taste) */
  onRotate: (axis: number, angle: number, fine: boolean) => void = () => {};
  onRotateEnd: (axis: number, moved: boolean) => void = () => {};
  private needs = true;
  private drag: { part: string; plane: THREE.Plane; start: { x: number; y: number }; moved: boolean; active: boolean; grabLocal: V3; ev: PointerEvent; axis?: { o: THREE.Vector3; d: THREE.Vector3; t0: number } } | null = null;

  /** Hintergrund der Ansicht (im gemeinsamen Raum leicht grün) */
  private bg = 0x1d2126;
  setBackground(c: number): void { if (c === this.bg) return; this.bg = c; this.renderer.setClearColor(c); this.request(); }
  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setClearColor(this.bg);
    this.renderer.domElement.className = "asm-canvas";
    host.prepend(this.renderer.domElement);
    this.camera = new THREE.PerspectiveCamera(32, 1, 1, 1e5);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(-320, -420, 300);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = false;
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN };
    cadMouse(this.renderer.domElement, this.controls);
    this.pivot = new Pivot(this.camera, this.controls, () => this.request());
    const moved = paced(this.renderer, () => this.frame()); this.controls.addEventListener("change", () => { if (this.placing) this.request(); else moved(); });
    this.scene.add(new THREE.HemisphereLight(0xdfe8f2, 0x2a2f36, 1.15));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(-1, -1.4, 2.2); this.camera.add(sun); this.scene.add(this.camera);
    const fill = new THREE.DirectionalLight(0xbfd4ff, 0.45); fill.position.set(1.5, 1, -0.5); this.scene.add(fill);
    this.grid = new THREE.GridHelper(2000, 80, 0x3a414a, 0x2a3037);
    this.grid.rotation.x = Math.PI / 2;
    (this.grid.material as THREE.Material).transparent = true; (this.grid.material as THREE.Material).opacity = 0.55;
    // Achsen am Nullpunkt (rot = X, grün = Y, blau = Z) – Bezug für „Winkel um X/Y/Z“
    const axes = this.axesHelper = new THREE.AxesHelper(45);
    (axes.material as THREE.LineBasicMaterial).depthTest = false; axes.renderOrder = 5;
    this.scene.add(this.grid, this.root, this.marks, this.hover, axes);
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    const el = this.renderer.domElement;
    el.addEventListener("pointermove", (e) => this.pointerMove(e));
    el.addEventListener("pointerdown", (e) => this.pointerDown(e), { capture: true });
    el.addEventListener("pointerup", (e) => this.pointerUp(e));
    el.addEventListener("pointercancel", (e) => { if (this.rdrag) this.pointerUp(e); });
    el.addEventListener("pointerleave", () => { if (!this.drag) this.setHover(null); });
    el.addEventListener("contextmenu", (e) => e.preventDefault());
    const loop = () => { if (this.needs) this.frame(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  private axesHelper!: THREE.AxesHelper;
  private frame(): void { this.needs = false; this.unshift(); this.renderer.render(this.scene, this.camera); this.placeMeasureLabel(); this.placeOverlay(); }
  /** Ansicht im Programm gesetzt: ein Bild reicht */ private placing = false;
  request(): void { this.needs = true; }
  /** Drehpunkt (Mitte der Baugruppe bzw. des gewählten Bauteils) */
  pivot!: Pivot;
  renderNow(): void { this.renderer.render(this.scene, this.camera); }
  private resize(): void {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = w + "px"; this.renderer.domElement.style.height = h + "px";
    this.camera.aspect = w / h; this.setShift(this.shift.x, this.shift.y); this.camera.updateProjectionMatrix();
    this.refreshLineRes();
    this.request();
  }
  private refreshLineRes(): void {
    const r = new THREE.Vector2(); this.renderer.getDrawingBufferSize(r);
    this.axisMat?.resolution.copy(r);
    for (const g of [this.marks, this.hover, this.pathObj, this.rotObj]) g?.traverse((o) => { const m = (o as LineSegments2).material as LineMaterial | undefined; if (m && "resolution" in m) m.resolution.copy(r); });
  }

  /* ---------- Teile ---------- */
  setPart(id: string, geom: PartGeom, color: string, pose: Pose): void {
    this.removePart(id);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(geom.mesh.vertices, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(geom.mesh.normals, 3));
    g.setIndex(new THREE.BufferAttribute(geom.mesh.triangles, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    const mat = new THREE.MeshStandardMaterial({ color, metalness: 0.15, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const mesh = new THREE.Mesh(g, mat);
    mesh.userData.part = id;
    const eg = new THREE.BufferGeometry();
    eg.setAttribute("position", new THREE.BufferAttribute(geom.mesh.lines, 3));
    const idx: number[] = [];
    for (const grp of geom.mesh.edgeGroups) for (let i = grp.start; i < grp.start + grp.count - 1; i++) idx.push(i, i + 1);
    eg.setIndex(idx);
    const edges = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: 0x15181c, transparent: true, opacity: 0.85 }));
    const group = new THREE.Group();
    group.matrixAutoUpdate = false;
    group.add(mesh, edges);
    this.root.add(group);
    const pv: PartView = { id, group, mesh, edges, geom, mat, pose, offset: new THREE.Vector3(), axes: axisSegments(geom), axisLines: null };
    this.parts.set(id, pv);
    this.applyAxes(pv);
    this.setPose(id, pose);
  }
  /* ---------- Messen: Maßlinie mit Wert ---------- */
  private measureObj: THREE.Group | null = null;
  private measureLabel: HTMLElement | null = null;
  private measureMid: V3 | null = null;
  setMeasure(m: { a: V3; b: V3; text: string } | null): void {
    if (this.measureObj) { this.scene.remove(this.measureObj); this.measureObj.traverse((o) => disposeObj(o)); this.measureObj = null; }
    this.measureLabel?.remove(); this.measureLabel = null; this.measureMid = null;
    if (m) {
      const g = new THREE.Group();
      const geo = new LineSegmentsGeometry(); geo.setPositions([...m.a, ...m.b]);
      const l = new LineSegments2(geo, this.lineMat("#ffd54a", 2.5)); l.renderOrder = 7; g.add(l);
      const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.Float32BufferAttribute([...m.a, ...m.b], 3));
      const pts = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xffd54a, size: 9, sizeAttenuation: false, depthTest: false }));
      pts.renderOrder = 7; g.add(pts);
      this.scene.add(g); this.measureObj = g;
      const lab = document.createElement("div"); lab.className = "asm-measure-label"; lab.id = "asm-measure-label"; lab.textContent = m.text;
      this.host.append(lab); this.measureLabel = lab;
      this.measureMid = [(m.a[0] + m.b[0]) / 2, (m.a[1] + m.b[1]) / 2, (m.a[2] + m.b[2]) / 2];
    }
    this.request();
  }
  private placeMeasureLabel(): void {
    if (!this.measureLabel || !this.measureMid) return;
    const r = this.renderer.domElement.getBoundingClientRect(), hr = this.host.getBoundingClientRect();
    const s = this.screenOf(this.measureMid);
    this.measureLabel.style.left = `${s.x - hr.left}px`; this.measureLabel.style.top = `${s.y - hr.top}px`;
    this.measureLabel.hidden = s.x < r.left || s.x > r.right || s.y < r.top || s.y > r.bottom;
  }

  /** Mittellinien einblenden (gestrichelt, immer sichtbar) – sie lassen sich dann direkt antippen */
  axesOn = false;
  showAxes(on: boolean): void {
    if (on === this.axesOn) return;
    this.axesOn = on;
    for (const p of this.parts.values()) this.applyAxes(p);
    this.request();
  }
  private applyAxes(p: PartView): void {
    if (p.axisLines) { p.group.remove(p.axisLines); p.axisLines.geometry.dispose(); p.axisLines = null; }
    if (!this.axesOn || !p.axes.length) return;
    const g = new LineSegmentsGeometry();
    g.setPositions(p.axes.flatMap((s) => [...s.a, ...s.b]));
    if (!this.axisMat) { this.axisMat = this.lineMat("#ffb020", 2.2); this.axisMat.dashed = true; this.axisMat.dashSize = 7; this.axisMat.gapSize = 2.5; this.axisMat.needsUpdate = true; }
    const l = new LineSegments2(g, this.axisMat);
    l.computeLineDistances();
    l.renderOrder = 6;
    l.userData.axisLines = true;
    p.group.add(l);
    p.axisLines = l;
  }
  private axisMat: LineMaterial | null = null;
  removePart(id: string): void {
    const p = this.parts.get(id);
    if (!p) return;
    this.root.remove(p.group);
    p.mesh.geometry.dispose(); p.edges.geometry.dispose(); p.mat.dispose(); p.axisLines?.geometry.dispose();
    this.parts.delete(id);
    this.request();
  }
  setPose(id: string, pose: Pose): void {
    const p = this.parts.get(id);
    if (!p) return;
    p.pose = pose;
    const m = new THREE.Matrix4().fromArray(poseMatrix(pose));
    m.premultiply(new THREE.Matrix4().makeTranslation(p.offset.x, p.offset.y, p.offset.z));
    p.group.matrix.copy(m);
    p.group.matrixWorldNeedsUpdate = true;
    if (this.gizmoPart === id) this.followGizmo();
    if (this.hoverRef?.part === id) this.setHover(this.hoverRef, true); // Vorschau mitnehmen, kein Rest an der alten Stelle
    this.request();
  }
  setLook(id: string, color: string, hidden: boolean, ghost = false): void {
    const p = this.parts.get(id);
    if (!p) return;
    p.mat.color.set(color);
    p.mat.transparent = ghost; p.mat.opacity = ghost ? 0.25 : 1; p.mat.depthWrite = !ghost;
    p.group.visible = !hidden;
    this.request();
  }
  /** Explosionsansicht: Teile von der Mitte weg schieben (nur Anzeige) */
  /** Normteile fahren entlang ihrer Achse heraus (Schraube/Mutter weiter als Scheibe), Teile von der Mitte weg */
  axial = new Map<string, number>();
  setExplode(f: number): void {
    const c = this.center();
    for (const p of this.parts.values()) {
      const k = this.axial.get(p.id);
      if (k !== undefined) {
        const ax = new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion(...p.pose.q));
        p.offset.copy(ax.multiplyScalar(f * k));
      } else {
        const pc = this.partCenter(p);
        p.offset.copy(pc.sub(c).multiplyScalar(f * 0.9));
      }
      this.setPose(p.id, p.pose);
    }
    this.refreshMarks();
  }
  /** Verschiebung je Teil setzen (gespeicherte Explosionsschritte); fehlt ein Teil, bleibt es an seinem Platz */
  setOffsets(m: Map<string, V3>): void {
    for (const p of this.parts.values()) { p.offset.set(...(m.get(p.id) ?? [0, 0, 0] as V3)); this.setPose(p.id, p.pose); }
    this.refreshMarks();
  }
  offsetOf(id: string): V3 { const o = this.parts.get(id)?.offset; return o ? [o.x, o.y, o.z] : [0, 0, 0]; }
  /** Mitte eines Teils in eingebauter Lage (ohne Explosion) */
  homeCenter(id: string): V3 | null { const p = this.parts.get(id); return p ? this.partCenter(p).toArray() as V3 : null; }

  /* ---------- Verbindungslinien der Explosion ---------- */
  private pathObj: THREE.Group | null = null;
  setPaths(paths: V3[][]): void {
    if (this.pathObj) { this.scene.remove(this.pathObj); this.pathObj.traverse((o) => disposeObj(o)); this.pathObj = null; }
    const pts = paths.flatMap((l) => l.slice(1).flatMap((b, i) => [...l[i], ...b]));
    if (pts.length) {
      const g = new LineSegmentsGeometry(); g.setPositions(pts);
      const m = this.lineMat("#ff9f1c", 1.6, true); m.dashed = true; m.dashSize = 5; m.gapSize = 3; m.needsUpdate = true;
      const l = new LineSegments2(g, m); l.computeLineDistances(); l.renderOrder = 3;
      this.pathObj = new THREE.Group(); this.pathObj.add(l); this.scene.add(this.pathObj);
    }
    this.request();
  }

  /* ---------- Vorschau-Teile (durchscheinend) ---------- */
  private ghostObj: THREE.Group | null = null;
  setGhosts(list: { geom: PartGeom; pose: Pose; color: string }[]): void {
    if (this.ghostObj) { this.scene.remove(this.ghostObj); this.ghostObj.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }); this.ghostObj = null; }
    if (list.length) {
      const g = new THREE.Group();
      for (const x of list) {
        const bg = new THREE.BufferGeometry();
        bg.setAttribute("position", new THREE.BufferAttribute(x.geom.mesh.vertices, 3)); bg.setAttribute("normal", new THREE.BufferAttribute(x.geom.mesh.normals, 3)); bg.setIndex(new THREE.BufferAttribute(x.geom.mesh.triangles, 1));
        const eg = new THREE.BufferGeometry(); eg.setAttribute("position", new THREE.BufferAttribute(x.geom.mesh.lines, 3));
        const idx: number[] = []; for (const e of x.geom.mesh.edgeGroups) for (let i = e.start; i < e.start + e.count - 1; i++) idx.push(i, i + 1);
        eg.setIndex(idx);
        const o = new THREE.Group();
        const m = new THREE.Mesh(bg, new THREE.MeshStandardMaterial({ color: x.color, transparent: true, opacity: 0.6, depthTest: false, depthWrite: false })); m.renderOrder = 8;
        const e = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: x.color, depthTest: false, transparent: true })); e.renderOrder = 9;
        o.add(m, e); o.matrixAutoUpdate = false; o.matrix.fromArray(poseMatrix(x.pose)); g.add(o);
      }
      this.ghostObj = g; this.scene.add(g);
    }
    this.request();
  }

  /* ---------- Beschriftung über dem Bild: Positionsnummern und Marken ---------- */
  private overlay: SVGSVGElement | null = null;
  private balloons: { part: string; text: string }[] = [];
  private tags: Tag[] = [];
  setBalloons(b: { part: string; text: string }[]): void { this.balloons = b; this.request(); }
  setTags(t: Tag[]): void { this.tags = t; this.request(); }
  private overlaySvg(w: number, h: number): string {
    const at = (p: V3) => { const v = new THREE.Vector3(...p).project(this.camera); return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h }; };
    let s = "";
    const pts = this.balloons.flatMap((b) => { const c = this.centerOf(b.part); return c ? [{ ...at(c), text: b.text }] : []; });
    if (pts.length) {
      const box = this.bounds(); let x0 = w, x1 = 0, y0 = h, y1 = 0;
      for (let i = 0; i < 8; i++) { const q = at([i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z]); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
      const pad = this.pad(), low = h - pad.bottom - (pad.bottom ? 20 : 62);
      x0 = Math.max(pad.left + 20, x0 - 34); x1 = Math.min(w - pad.right - 20, x1 + 34); y0 = Math.max(20, y0); y1 = Math.min(low, y1);
      const need = 32 * Math.ceil(pts.length / 2);
      if (y1 - y0 < need) { const m = (y0 + y1) / 2; y0 = Math.max(20, m - need / 2); y1 = Math.min(low, m + need / 2); }
      for (const b of layoutBalloons(pts, { x0, x1, y0, y1 }, 30)) {
        const dx = b.p.x - b.bx, dy = b.p.y - b.by, l = Math.hypot(dx, dy) || 1;
        s += `<g class="asm-balloon"><path d="M${b.bx + dx / l * 13} ${b.by + dy / l * 13} L${b.p.x} ${b.p.y}" stroke="#ffd166" stroke-width="1.4"/><circle cx="${b.p.x}" cy="${b.p.y}" r="2.6" fill="#ffd166"/><circle cx="${b.bx}" cy="${b.by}" r="13" fill="#14171b" stroke="#ffd166" stroke-width="1.8"/><text x="${b.bx}" y="${b.by + 4.5}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="#fff">${esc(b.p.text)}</text></g>`;
      }
    }
    for (const t of this.tags) { const p = at(t.p); s += `<g class="asm-tag"><path d="M${p.x} ${p.y} V${p.y - 24}" stroke="${t.color}" stroke-width="2"/><circle cx="${p.x}" cy="${p.y - 34}" r="12" fill="${t.color}"/><text x="${p.x}" y="${p.y - 29.5}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" font-weight="800" fill="#14171b">${esc(t.text)}</text></g>`; }
    return s;
  }
  private placeOverlay(): void {
    if (!this.balloons.length && !this.tags.length) { if (this.overlay?.childNodes.length) this.overlay.replaceChildren(); return; }
    if (!this.overlay) { this.overlay = document.createElementNS("http://www.w3.org/2000/svg", "svg"); this.overlay.setAttribute("class", "asm-overlay"); this.renderer.domElement.after(this.overlay); }
    this.overlay.innerHTML = this.overlaySvg(this.host.clientWidth, this.host.clientHeight);
  }

  /* ---------- Drehen mit Ringen ---------- */
  private rotObj: THREE.Group | null = null;
  private rot: { part: string; c: THREE.Vector3; r: number; axes: RotAxis[] } | null = null;
  private rotFan: THREE.Object3D | null = null;
  private rotFrom = new THREE.Vector3(1, 0, 0);
  private rdrag: { i: number; ring: boolean; sum: number; last: number; start: { x: number; y: number }; lin: { x: number; y: number } | null; active: boolean; pick: PointerEvent } | null = null;
  /** Ringe um die möglichen Drehachsen zeigen; null = weg */
  showRotate(o: { part: string; c: V3; axes: RotAxis[] } | null): void {
    if (this.rotObj) { this.scene.remove(this.rotObj); this.rotObj.traverse((x) => disposeObj(x)); this.rotObj = null; }
    this.rot = null; this.rotFan = null;
    this.setRotateLabel("");
    const box = o && this.partBox(o.part);
    if (o && box && !box.isEmpty()) {
      const c = new THREE.Vector3(...o.c);
      // Ring so groß wie das Teil, aber nie kleiner als mit dem Finger greifbar und nie größer als das Bild
      const px = 2 * this.camera.position.distanceTo(c) * Math.tan((this.camera.fov * Math.PI) / 360) / Math.max(1, this.host.clientHeight);
      const half = Math.min(this.host.clientHeight, this.host.clientWidth) / 2;
      const r = Math.max(70 * px, Math.min(box.getSize(new THREE.Vector3()).length() * 0.55, half * 0.8 * px));
      this.rot = { part: o.part, c, r, axes: o.axes };
      this.rotObj = new THREE.Group(); this.rotObj.name = "asm-rings";
      o.axes.forEach((a) => {
        const { u, v } = basisOf(a.d), pts: number[] = [], P = (t: number) => c.clone().addScaledVector(u, r * Math.cos(t)).addScaledVector(v, r * Math.sin(t));
        for (let k = 0; k < 96; k++) pts.push(...P((k * Math.PI) / 48).toArray(), ...P(((k + 1) * Math.PI) / 48).toArray());
        const g = new LineSegmentsGeometry(); g.setPositions(pts);
        const l = new LineSegments2(g, this.lineMat(a.color, 4)); l.renderOrder = 20; this.rotObj!.add(l);
      });
      const dot = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(c.toArray(), 3)), new THREE.PointsMaterial({ color: 0xffffff, size: 7, sizeAttenuation: false, depthTest: false }));
      dot.renderOrder = 21; this.rotObj.add(dot);
      this.scene.add(this.rotObj);
    }
    this.request();
  }
  get rotating(): boolean { return !!this.rdrag?.active; }
  /** gedrehten Winkel als Fächer im Ring zeigen */
  showAngle(i: number, rad: number, text: string, blocked = false): void {
    if (this.rotFan) { this.rotObj?.remove(this.rotFan); disposeObj(this.rotFan); this.rotFan = null; }
    if (!this.rot || !this.rotObj) return;
    this.rotObj.children.forEach((o, k) => { const m = (o as LineSegments2).material as LineMaterial; if (k < this.rot!.axes.length) { m.opacity = k === i ? 1 : 0.18; m.linewidth = k === i ? 5 : 3; } });
    const a = this.rot.axes[i], d = new THREE.Vector3(...a.d), n = Math.max(2, Math.ceil(Math.abs(rad) / 0.08)), pos: number[] = [], full = Math.max(-2 * Math.PI, Math.min(2 * Math.PI, rad));
    const at = (t: number) => this.rot!.c.clone().add(this.rotFrom.clone().applyAxisAngle(d, t).multiplyScalar(this.rot!.r * 0.97));
    for (let k = 0; k < n; k++) pos.push(...this.rot.c.toArray(), ...at((full * k) / n).toArray(), ...at((full * (k + 1)) / n).toArray());
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    this.rotFan = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: blocked ? "#ff5b4f" : a.color, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthTest: false }));
    this.rotFan.renderOrder = 19; this.rotObj.add(this.rotFan);
    this.setRotateLabel(text, at(full), blocked);
    this.request();
  }
  private rotLabel: HTMLElement | null = null;
  private setRotateLabel(text: string, at?: THREE.Vector3, blocked = false): void {
    if (!text || !at) { this.rotLabel?.remove(); this.rotLabel = null; return; }
    if (!this.rotLabel) { this.rotLabel = document.createElement("div"); this.rotLabel.id = "asm-rot-label"; this.host.append(this.rotLabel); }
    const s = this.screenOf([at.x, at.y, at.z]), hr = this.host.getBoundingClientRect();
    this.rotLabel.className = `asm-measure-label asm-rot-label${blocked ? " blocked" : ""}`;
    this.rotLabel.textContent = text;
    this.rotLabel.style.left = `${Math.min(hr.width - 60, Math.max(60, s.x - hr.left))}px`; this.rotLabel.style.top = `${Math.min(hr.height - 10, Math.max(50, s.y - hr.top))}px`;
  }
  /** Winkel eines Mausstrahls in der Ringebene; null = Ring steht fast auf der Kante */
  private ringAngle(i: number, e: PointerEvent): number | null {
    const { c, axes } = this.rot!, d = new THREE.Vector3(...axes[i].d), { u, v } = basisOf(axes[i].d);
    this.ray.setFromCamera(this.ndc(e), this.camera);
    if (Math.abs(this.ray.ray.direction.dot(d)) < 0.25) return null;
    const q = this.ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(d, c), new THREE.Vector3());
    if (!q) return null;
    q.sub(c);
    return Math.atan2(q.dot(v), q.dot(u));
  }
  /** Punkt auf einem Ring in Bildschirmnähe */
  private ringHit(e: PointerEvent): { i: number; t: number } | null {
    if (!this.rot) return null;
    let best: { i: number; t: number; d: number } | null = null;
    const tol = e.pointerType === "touch" ? 24 : 10;
    this.rot.axes.forEach((_, i) => { for (let k = 0; k < 120; k++) { const t = (k * Math.PI) / 60, s = this.ringPoint(i, t), d = Math.hypot(s.x - e.clientX, s.y - e.clientY); if (d < tol && (!best || d < best.d)) best = { i, t, d }; } });
    return best;
  }
  /** Bildschirmlage eines Punkts auf dem Ring (auch für Tests) */
  ringPoint(i: number, t: number): { x: number; y: number } {
    const { u, v } = basisOf(this.rot!.axes[i].d), p = this.rot!.c.clone().addScaledVector(u, this.rot!.r * Math.cos(t)).addScaledVector(v, this.rot!.r * Math.sin(t));
    return this.screenOf([p.x, p.y, p.z]);
  }
  private startRotate(e: PointerEvent, i: number, ring: boolean, t = 0): void {
    const a = this.rot!.axes[i], { u, v } = basisOf(a.d);
    this.rotFrom = u.clone().multiplyScalar(Math.cos(t)).addScaledVector(v, Math.sin(t));
    let lin: { x: number; y: number } | null = null;
    const last = ring ? this.ringAngle(i, e) : null;
    if (ring && last === null) {
      // Ring von der Seite gesehen: entlang der sichtbaren Linie ziehen, ein Ringradius = 1 rad
      const p0 = this.ringPoint(i, t), p1 = this.ringPoint(i, t + 0.02), dx = (p1.x - p0.x) / 0.02, dy = (p1.y - p0.y) / 0.02, l2 = Math.max(dx * dx + dy * dy, 50 * 50);
      lin = { x: dx / l2, y: dy / l2 };
    }
    this.rdrag = { i, ring, sum: 0, last: last ?? 0, start: { x: e.clientX, y: e.clientY }, lin, active: false, pick: e };
    this.controls.enabled = false;
    this.renderer.domElement.setPointerCapture(e.pointerId);
    e.stopPropagation();
  }
  private moveRotate(e: PointerEvent): void {
    const d = this.rdrag!, dx = e.clientX - d.start.x, dy = e.clientY - d.start.y;
    if (!d.active) {
      if (Math.hypot(dx, dy) < (d.ring ? 3 : 8)) return;
      if (!d.ring) {
        // am Teil gezogen: genau eine Achse, passend zur Zugrichtung – bleibt bis zum Loslassen
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
        const flat = Math.abs(dx) >= Math.abs(dy), want = flat ? up : right;
        const rate = (0.35 * Math.PI) / 180; // ruhig: 0,35° je Bildpunkt
        const dots = this.rot!.axes.map((a) => new THREE.Vector3(...a.d).dot(want));
        d.i = dots.reduce((m, x, k) => (Math.abs(x) > Math.abs(dots[m]) ? k : m), 0);
        const s = dots[d.i] < 0 ? -rate : rate;
        d.lin = flat ? { x: s, y: 0 } : { x: 0, y: s };
        const { u, v } = basisOf(this.rot!.axes[d.i].d), toCam = this.camera.position.clone().sub(this.rot!.c);
        this.rotFrom = u.clone().multiplyScalar(toCam.dot(u)).addScaledVector(v, toCam.dot(v));
        if (this.rotFrom.lengthSq() < 1e-9) this.rotFrom = u; this.rotFrom.normalize();
        d.start = { x: e.clientX, y: e.clientY };
      }
      d.active = true;
      this.onRotateStart(d.i);
    }
    if (d.lin) d.sum = (e.clientX - d.start.x) * d.lin.x + (e.clientY - d.start.y) * d.lin.y;
    else {
      const a = this.ringAngle(d.i, e);
      if (a !== null) { let w = a - d.last; if (w > Math.PI) w -= 2 * Math.PI; if (w < -Math.PI) w += 2 * Math.PI; d.sum += w; d.last = a; }
    }
    this.onRotate(d.i, d.sum, e.shiftKey);
  }

  private partCenter(p: PartView): THREE.Vector3 {
    const bb = p.mesh.geometry.boundingBox!;
    const c = bb.getCenter(new THREE.Vector3());
    return c.applyMatrix4(new THREE.Matrix4().fromArray(poseMatrix(p.pose)));
  }
  private center(): THREE.Vector3 {
    const box = new THREE.Box3();
    for (const p of this.parts.values()) if (p.group.visible) box.expandByPoint(this.partCenter(p));
    return box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());
  }
  bounds(only?: Set<string>): THREE.Box3 {
    const box = new THREE.Box3();
    for (const p of this.parts.values()) if (p.group.visible && (!only || only.has(p.id))) { p.group.updateMatrixWorld(true); box.expandByObject(p.mesh); }
    return box;
  }
  /** von offenen Fenstern verdeckter Rand (Bildpunkte) – beim Einpassen bleibt der Rest frei */
  pad: () => { left: number; right: number; bottom: number } = () => ({ left: 0, right: 0, bottom: 0 });
  /** einpassen; mit `only` nur auf diese Teile */
  fit(dir?: V3, only?: Set<string>): void {
    const box = this.bounds(only);
    if (box.isEmpty()) { box.set(new THREE.Vector3(-100, -100, 0), new THREE.Vector3(100, 100, 60)); }
    const c = box.getCenter(new THREE.Vector3()), r = Math.max(20, box.getSize(new THREE.Vector3()).length() / 2);
    const d = dir ? new THREE.Vector3(...dir).normalize() : this.camera.position.clone().sub(this.controls.target).normalize();
    const dist = Math.max(this.frameDist(box, c, d) * (only ? 1.3 : 1.12), r * 1.05);
    this.controls.target.copy(c);
    this.camera.position.copy(c).addScaledVector(d, dist);
    this.camera.near = Math.max(0.5, dist / 200); this.camera.far = dist * 50; this.camera.updateProjectionMatrix();
    if (dir && Math.abs(d.z) > 0.999) this.camera.up.set(0, 1, 0); else this.camera.up.set(0, 0, 1);
    this.camera.lookAt(c);
    this.camera.updateMatrixWorld();
    const pad = this.pad();
    this.setShift((pad.left - pad.right) / 2, -pad.bottom / 2);
    if (!only) this.grid.position.set(Math.round(c.x / 25) * 25, Math.round(c.y / 25) * 25, box.min.z - 0.05);
    this.placing = true; this.controls.update(); this.placing = false;
    this.request();
  }

  /**
   * Bild um offene Fenster herumschieben (Bildpunkte nach rechts/unten). Der Drehpunkt bleibt dabei die Mitte des Teils,
   * nur der Ausschnitt wandert – sonst zöge der Drehpunkt das Teil gleich wieder unter das Fenster.
   */
  private shift = { x: 0, y: 0 };
  private setShift(x: number, y: number): void {
    this.shift = { x, y };
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    if (x || y) this.camera.setViewOffset(w, h, -x, -y, w, h); else this.camera.clearViewOffset();
  }
  /** kein Fenster mehr offen: wieder mittig */
  private unshift(): void {
    if (!this.shift.x && !this.shift.y) return;
    const p = this.pad();
    if (!p.left && !p.right && !p.bottom) this.setShift(0, 0);
  }

  /** kleinster Abstand, bei dem alle Ecken im freien Teil der Ansicht liegen – hochkant (Handy) begrenzt die Breite */
  private frameDist(box: THREE.Box3, c: THREE.Vector3, d: THREE.Vector3): number {
    const p = this.pad(), W = Math.max(1, this.host.clientWidth), H = Math.max(1, this.host.clientHeight);
    const t = Math.tan((this.camera.fov * Math.PI) / 360), tx = (t * Math.max(80, W - p.left - p.right)) / H, ty = (t * Math.max(80, H - p.bottom)) / H;
    const right = new THREE.Vector3(0, 0, 1).cross(d); if (right.lengthSq() < 1e-6) right.set(1, 0, 0); right.normalize();
    const up = d.clone().cross(right), v = new THREE.Vector3();
    let far = 0;
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      v.set(x, y, z).sub(c);
      far = Math.max(far, v.dot(d) + Math.max(Math.abs(v.dot(right)) / tx, Math.abs(v.dot(up)) / ty));
    }
    return far;
  }

  /* ---------- Hervorheben ---------- */
  private lineMat(color: string, width: number, depth = false): LineMaterial {
    const r = new THREE.Vector2(); this.renderer.getDrawingBufferSize(r);
    const m = new LineMaterial({ color: new THREE.Color(color).getHex(), linewidth: width, depthTest: depth, transparent: true });
    m.resolution.copy(r);
    return m;
  }
  /** Objekt (Fläche oder Kante) als eigenes Hervorhebungs-Objekt bauen */
  private refObject(ref: Ref, color: string, strong: boolean): THREE.Object3D | null {
    const p = this.parts.get(ref.part);
    if (!p || !p.group.visible) return null;
    const M = p.group.matrix;
    if (ref.kind === "face") {
      const grp = p.geom.mesh.faceGroups[ref.id];
      if (!grp) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", p.mesh.geometry.getAttribute("position"));
      g.setAttribute("normal", p.mesh.geometry.getAttribute("normal"));
      g.setIndex(Array.from(p.geom.mesh.triangles.subarray(grp.start, grp.start + grp.count)));
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: strong ? 0.62 : 0.4, depthTest: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide }));
      m.matrixAutoUpdate = false; m.matrix.copy(M);
      m.renderOrder = 5;
      return m;
    }
    const grp = p.geom.mesh.edgeGroups[ref.id];
    if (!grp) return null;
    const pts: number[] = [];
    const L = p.geom.mesh.lines, v = new THREE.Vector3();
    for (let i = grp.start; i < grp.start + grp.count - 1; i++) for (const k of [i, i + 1]) { v.set(L[3 * k], L[3 * k + 1], L[3 * k + 2]).applyMatrix4(M); pts.push(v.x, v.y, v.z); }
    const g = new LineSegmentsGeometry(); g.setPositions(pts);
    const l = new LineSegments2(g, this.lineMat(color, strong ? 5 : 4));
    l.renderOrder = 6;
    return l;
  }
  private markList: Mark[] = [];
  setMarks(m: Mark[]): void { this.markList = m; this.refreshMarks(); }
  private refreshMarks(): void {
    for (const o of [...this.marks.children]) { this.marks.remove(o); disposeObj(o); }
    for (const m of this.markList) { const o = this.refObject(m.ref, m.color, true); if (o) this.marks.add(o); }
    for (const [id, color] of this.partTint) {
      const p = this.parts.get(id);
      if (!p || !p.group.visible) continue;
      const e = new THREE.LineSegments(p.edges.geometry, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1, depthTest: false }));
      e.matrixAutoUpdate = false; e.matrix.copy(p.group.matrix); e.renderOrder = 4;
      this.marks.add(e);
    }
    this.request();
  }
  refresh(): void { this.refreshMarks(); this.setHover(this.hoverRef, true); }
  private setHover(ref: Ref | null, force = false): void {
    const same = ref && this.hoverRef && ref.part === this.hoverRef.part && ref.kind === this.hoverRef.kind && ref.id === this.hoverRef.id;
    if (same && !force) return;
    if (!ref && !this.hoverRef && !force) return;
    this.hoverRef = ref;
    for (const o of [...this.hover.children]) { this.hover.remove(o); if (!(o as THREE.LineSegments).geometry || o.userData.shared !== true) disposeObj(o); }
    if (ref) { const o = this.refObject(ref, "#ffd54a", false); if (o) this.hover.add(o); }
    this.renderer.domElement.style.cursor = ref ? "pointer" : "";
    this.onHover(ref);
    this.request();
  }

  /* ---------- Picken ---------- */
  private ndc(e: PointerEvent | MouseEvent): THREE.Vector2 {
    const r = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }
  /** Was liegt unter dem Punkt? Kante (wenn nah genug, ganze Kante) vor Fläche. */
  pick(e: { clientX: number; clientY: number }): { ref: Ref | null; part: string | null; point: THREE.Vector3 | null } {
    const r = this.renderer.domElement.getBoundingClientRect();
    const n = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(n, this.camera);
    const meshes = [...this.parts.values()].filter((p) => p.group.visible).map((p) => p.mesh);
    for (const p of this.parts.values()) p.group.updateMatrixWorld(true);
    const hits = this.ray.intersectObjects(meshes, false);
    const hit = hits[0];
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    // Eingeblendete Mittellinien zuerst: Linie antippen = zugehörige Zylinderfläche (Bohrung/Schaft)
    if (this.axesOn) {
      let best: { ref: Ref; d: number } | null = null;
      const a = new THREE.Vector3(), b = new THREE.Vector3();
      for (const p of this.parts.values()) {
        if (!p.group.visible) continue;
        for (const s of p.axes) {
          const fid = s.faces.find((f) => !this.filter || this.filter({ part: p.id, kind: "face", id: f }));
          if (fid === undefined) continue;
          a.set(...s.a).applyMatrix4(p.group.matrixWorld).project(this.camera);
          b.set(...s.b).applyMatrix4(p.group.matrixWorld).project(this.camera);
          const d = segDist2(sx, sy, (a.x + 1) / 2 * r.width, (1 - a.y) / 2 * r.height, (b.x + 1) / 2 * r.width, (1 - b.y) / 2 * r.height);
          if (d < 7 && (!best || d < best.d)) best = { ref: { part: p.id, kind: "face", id: fid }, d };
        }
      }
      if (best) return { ref: best.ref, part: best.ref.part, point: hit?.point ?? null };
    }
    // Kanten in Bildschirmnähe (6 px) – nur am getroffenen Teil oder, ohne Treffer, an allen
    let bestEdge: { ref: Ref; d: number; depth: number } | null = null;
    const cand = hit ? [this.parts.get(hit.object.userData.part as string)!] : [...this.parts.values()].filter((p) => p.group.visible);
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (const p of cand) {
      const L = p.geom.mesh.lines, M = p.group.matrixWorld;
      p.geom.mesh.edgeGroups.forEach((grp, ei) => {
        const ref: Ref = { part: p.id, kind: "edge", id: ei };
        if (this.filter && !this.filter(ref)) return;
        for (let i = grp.start; i < grp.start + grp.count - 1; i++) {
          a.set(L[3 * i], L[3 * i + 1], L[3 * i + 2]).applyMatrix4(M);
          b.set(L[3 * i + 3], L[3 * i + 4], L[3 * i + 5]).applyMatrix4(M);
          const depth = a.distanceTo(this.camera.position);
          a.project(this.camera); b.project(this.camera);
          const ax = (a.x + 1) / 2 * r.width, ay = (1 - a.y) / 2 * r.height, bx = (b.x + 1) / 2 * r.width, by = (1 - b.y) / 2 * r.height;
          const d = segDist2(sx, sy, ax, ay, bx, by);
          if (d < 6 && (!bestEdge || d < bestEdge.d - 0.5)) bestEdge = { ref, d, depth };
        }
      });
    }
    if (bestEdge && (!hit || (bestEdge as { depth: number }).depth <= hit.distance + 2)) return { ref: (bestEdge as { ref: Ref }).ref, part: (bestEdge as { ref: Ref }).ref.part, point: hit?.point ?? null };
    if (!hit) return { ref: null, part: null, point: null };
    const pid = hit.object.userData.part as string;
    const p = this.parts.get(pid)!;
    const tri = (hit.faceIndex ?? 0) * 3;
    const fi = p.geom.mesh.faceGroups.findIndex((g) => tri >= g.start && tri < g.start + g.count);
    const ref: Ref | null = fi >= 0 ? { part: pid, kind: "face", id: fi } : null;
    if (ref && this.filter && !this.filter(ref)) return { ref: null, part: pid, point: hit.point };
    return { ref, part: pid, point: hit.point };
  }
  /** Bildschirmposition eines Weltpunkts (für Tests und Beschriftungen) */
  screenOf(p: V3): { x: number; y: number } {
    const r = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector3(...p).project(this.camera);
    return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
  }

  private pointerMove(e: PointerEvent): void {
    if (this.rdrag) { this.moveRotate(e); return; }
    if (this.drag) {
      const d = this.drag;
      if (!d.active && Math.hypot(e.clientX - d.start.x, e.clientY - d.start.y) > 4) {
        d.active = true; d.moved = true;
        this.onDragStart(d.part, d.grabLocal);
      }
      if (d.active) {
        this.ray.setFromCamera(this.ndc(e), this.camera);
        if (d.axis) {
          const t = this.axisParam(d.axis.o, d.axis.d);
          if (t !== null) { const w = d.axis.o.clone().addScaledVector(d.axis.d, Math.round(t - d.axis.t0)); this.onDrag(d.part, [w.x, w.y, w.z]); }
        } else {
          const t = new THREE.Vector3();
          if (this.ray.ray.intersectPlane(d.plane, t)) this.onDrag(d.part, [t.x, t.y, t.z]);
        }
      }
      return;
    }
    if (e.buttons) return;
    this.setHover(this.pick(e).ref);
  }
  private pointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    // Achsen-Pfeil angefasst: Teil nur entlang dieser Achse ziehen
    if (this.dragMode === "axis" && this.gizmo && this.gizmoPart && this.canDrag(this.gizmoPart)) {
      this.ray.setFromCamera(this.ndc(e), this.camera);
      const hit = this.ray.intersectObjects(this.gizmo.children, true)[0];
      const ax = hit?.object.userData.axis as V3 | undefined;
      if (ax) {
        const p = this.parts.get(this.gizmoPart)!;
        const o = this.gizmo.position.clone(), dvec = new THREE.Vector3(...ax);
        const t0 = this.axisParam(o, dvec) ?? 0;
        const inv = new THREE.Matrix4().fromArray(poseMatrix(p.pose)).invert();
        const loc = o.clone().sub(p.offset).applyMatrix4(inv);
        this.drag = { part: this.gizmoPart, plane: new THREE.Plane(), start: { x: e.clientX, y: e.clientY }, moved: false, active: false, grabLocal: [loc.x, loc.y, loc.z], ev: e, axis: { o, d: dvec, t0 } };
        this.controls.enabled = false;
        this.renderer.domElement.setPointerCapture(e.pointerId);
        e.stopPropagation();
        return;
      }
    }
    if (this.dragMode === "rotate") {
      const hit = this.ringHit(e);
      if (hit) { this.startRotate(e, hit.i, true, hit.t); return; }
    }
    const pk = this.pick(e);
    if (this.dragMode === "rotate" && pk.part && this.canDrag(pk.part) && this.onRotatePick(pk.part) && this.rot) { this.startRotate(e, 0, false); return; }
    if (this.dragMode === "move" && pk.part && pk.point && this.canDrag(pk.part)) {
      const p = this.parts.get(pk.part)!;
      const n = this.camera.getWorldDirection(new THREE.Vector3());
      const inv = new THREE.Matrix4().fromArray(poseMatrix(p.pose)).invert();
      const loc = pk.point.clone().sub(p.offset).applyMatrix4(inv);
      this.drag = { part: pk.part, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(n, pk.point), start: { x: e.clientX, y: e.clientY }, moved: false, active: false, grabLocal: [loc.x, loc.y, loc.z], ev: e };
      this.controls.enabled = false;
      this.renderer.domElement.setPointerCapture(e.pointerId);
      e.stopPropagation();
    } else {
      this.downAt = { x: e.clientX, y: e.clientY };
    }
  }
  private downAt: { x: number; y: number } | null = null;
  private pointerUp(e: PointerEvent): void {
    if (this.rdrag && e.type !== "pointermove") {
      const d = this.rdrag;
      this.rdrag = null; this.controls.enabled = true;
      this.onRotateEnd(d.i, d.active);
      if (!d.active && !d.ring) { const pk = this.pick(e); this.onClick(pk.ref, pk.part, e); }
      return;
    }
    if (e.button !== 0) return;
    if (this.drag) {
      const d = this.drag;
      this.drag = null;
      this.controls.enabled = true;
      if (d.active) { this.onDragEnd(d.part); this.followGizmo(); }
      else if (!d.axis) { const pk = this.pick(e); this.onClick(pk.ref, pk.part, e); }
      return;
    }
    if (this.downAt && Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y) < 4) { const pk = this.pick(e); this.onClick(pk.ref, pk.part, e); }
    this.downAt = null;
  }
  /** Lage auf der Achse (o + t·d), die dem Mausstrahl am nächsten liegt */
  private axisParam(o: THREE.Vector3, d: THREE.Vector3): number | null {
    const r = this.ray.ray, w0 = o.clone().sub(r.origin);
    const b = d.dot(r.direction), dd = d.dot(w0), e = r.direction.dot(w0);
    const den = 1 - b * b;
    if (den < 1e-6) return null;
    return (b * e - dd) / den;
  }
  /** Umgebender Quader eines Teils in Weltkoordinaten */
  partBox(id: string): THREE.Box3 | null {
    const p = this.parts.get(id);
    return p ? new THREE.Box3().setFromObject(p.group) : null;
  }
  /** Achsen-Pfeile (X rot, Y grün, Z blau) an einem Teil zeigen oder ausblenden */
  showGizmo(part: string | null): void {
    if (this.gizmo) { this.scene.remove(this.gizmo); this.gizmo = null; }
    this.gizmoPart = part;
    const p = part ? this.parts.get(part) : null;
    if (p) {
      const box = new THREE.Box3().setFromObject(p.group);
      const c = box.getCenter(new THREE.Vector3());
      const L = Math.max(20, box.getSize(new THREE.Vector3()).length() * 0.6);
      const g = new THREE.Group();
      g.name = "asm-gizmo";
      for (const [ax, col] of [[[1, 0, 0], 0xe53935], [[0, 1, 0], 0x43a047], [[0, 0, 1], 0x1e88e5]] as [V3, number][]) {
        const m = new THREE.MeshBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.95 });
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(L * 0.025, L * 0.025, L, 10), m);
        const tip = new THREE.Mesh(new THREE.ConeGeometry(L * 0.07, L * 0.2, 16), m);
        shaft.position.y = L / 2; tip.position.y = L + L * 0.1;
        // dicker, unsichtbarer Griff zum leichteren Anfassen
        const grip = new THREE.Mesh(new THREE.CylinderGeometry(L * 0.09, L * 0.09, L * 1.2, 8), new THREE.MeshBasicMaterial({ visible: false }));
        grip.position.y = L * 0.6;
        const arm = new THREE.Group();
        arm.add(shaft, tip, grip);
        for (const o of [shaft, tip, grip]) { o.userData.axis = ax; o.renderOrder = 999; }
        arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...ax));
        g.add(arm);
      }
      g.position.copy(c);
      this.gizmo = g;
      this.scene.add(g);
    }
    this.needs = true;
  }
  /** Pfeile dem Teil nachführen (nach dem Verschieben) */
  private followGizmo(): void { if (this.gizmoPart) this.showGizmo(this.gizmoPart); }
  /** Bildschirmposition der Pfeilspitze einer Achse (für Tests) */
  gizmoTip(i: 0 | 1 | 2): { x: number; y: number } | null {
    const arm = this.gizmo?.children[i] as THREE.Group | undefined;
    const grip = arm?.children[2];
    if (!grip) return null;
    const w = grip.getWorldPosition(new THREE.Vector3());
    return this.screenOf([w.x, w.y, w.z]);
  }

  /** Ansicht für Zeichnung/PDF: parallele Projektion, heller Hintergrund, ohne Raster und Markierungen.
   *  `project` rechnet Weltpunkte in Bildpixel (für Positionsnummern). */
  snapshot(dir: V3, up: V3, w: number, h: number): { url: string; project: (p: V3) => { x: number; y: number } } {
    const box = this.bounds();
    if (box.isEmpty()) box.set(new THREE.Vector3(-50, -50, 0), new THREE.Vector3(50, 50, 30));
    const c = box.getCenter(new THREE.Vector3());
    const d = new THREE.Vector3(...dir).normalize();
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1e6);
    cam.up.set(...up);
    const r = box.getSize(new THREE.Vector3()).length();
    cam.position.copy(c).addScaledVector(d, r * 2 + 10); cam.lookAt(c); cam.updateMatrixWorld(true);
    // Ausdehnung im Kamerasystem bestimmen
    const inv = cam.matrixWorldInverse; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const q = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(inv);
      x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
    }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    let hw = Math.max(1, (x1 - x0) / 2) * 1.08, hh = Math.max(1, (y1 - y0) / 2) * 1.08;
    if (hw / hh > w / h) hh = hw * h / w; else hw = hh * w / h;
    cam.left = cx - hw; cam.right = cx + hw; cam.top = cy + hh; cam.bottom = cy - hh; cam.far = r * 6 + 100; cam.updateProjectionMatrix();
    const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(-1, -1.4, 2.2); cam.add(sun); this.scene.add(cam);
    const old = { size: this.renderer.getSize(new THREE.Vector2()), ratio: this.renderer.getPixelRatio(), grid: this.grid.visible, marks: this.marks.visible, hover: this.hover.visible, axes: this.axesHelper.visible };
    const extra = [this.rotObj, this.ghostObj, this.gizmo, this.measureObj].filter((o): o is THREE.Group => !!o && o.visible);
    for (const o of extra) o.visible = false;
    const pathMat = this.pathObj && ((this.pathObj.children[0] as LineSegments2).material as LineMaterial);
    if (pathMat) { pathMat.resolution.set(w, h); pathMat.linewidth = 3; pathMat.color.set("#d9730d"); }
    this.axesHelper.visible = false; this.grid.visible = false; this.marks.visible = false; this.hover.visible = false;
    this.renderer.setPixelRatio(1); this.renderer.setSize(w, h, false); this.renderer.setClearColor(0xffffff);
    this.renderer.render(this.scene, cam);
    const url = this.renderer.domElement.toDataURL("image/png");
    this.scene.remove(cam);
    this.renderer.setClearColor(this.bg); this.renderer.setPixelRatio(old.ratio); this.renderer.setSize(old.size.x, old.size.y, false);
    this.grid.visible = old.grid; this.marks.visible = old.marks; this.hover.visible = old.hover; this.axesHelper.visible = old.axes;
    for (const o of extra) o.visible = true;
    if (pathMat) { pathMat.linewidth = 1.6; pathMat.color.set("#ff9f1c"); this.refreshLineRes(); }
    this.renderNow();
    const project = (p: V3) => { const v = new THREE.Vector3(...p).project(cam); return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h }; };
    return { url, project };
  }
  /** Mittelpunkt eines Teils in Weltkoordinaten (sichtbare Lage, auch bei Explosion) */
  centerOf(id: string): V3 | null {
    const p = this.parts.get(id); if (!p || !p.group.visible) return null;
    p.group.updateMatrixWorld(true); const c = new THREE.Box3().setFromObject(p.mesh).getCenter(new THREE.Vector3()); return [c.x, c.y, c.z];
  }
  /** Weltlage aller sichtbaren Dreiecke (für STL, sichtbare Lage auch bei Explosion) */
  worldTriangles(): { vertices: number[]; triangles: number[] } {
    const vertices: number[] = [], triangles: number[] = [];
    for (const p of this.parts.values()) {
      if (!p.group.visible) continue;
      p.group.updateMatrixWorld(true);
      const g = p.mesh.geometry as THREE.BufferGeometry, pos = g.getAttribute("position"), idx = g.getIndex();
      const off = vertices.length / 3, v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(p.mesh.matrixWorld); vertices.push(v.x, v.y, v.z); }
      if (idx) for (let i = 0; i < idx.count; i++) triangles.push(off + idx.getX(i)); else for (let i = 0; i < pos.count; i++) triangles.push(off + i);
    }
    return { vertices, triangles };
  }
  toPng(): string { this.renderNow(); return this.renderer.domElement.toDataURL("image/png"); }
  /** Bild der Ansicht samt Positionsnummern */
  async toPngLabeled(): Promise<string> {
    const url = this.toPng();
    if (!this.balloons.length && !this.tags.length) return url;
    const load = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("Bild konnte nicht erstellt werden")); i.src = src; });
    const w = this.host.clientWidth, h = this.host.clientHeight, base = await load(url);
    const svg = await load(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${base.width}" height="${base.height}" viewBox="0 0 ${w} ${h}" fill="none">${this.overlaySvg(w, h)}</svg>`)}`);
    const c = document.createElement("canvas"); c.width = base.width; c.height = base.height;
    const g = c.getContext("2d")!; g.drawImage(base, 0, 0); g.drawImage(svg, 0, 0);
    return c.toDataURL("image/png");
  }
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
/** zwei Richtungen quer zur Achse (rechtshändig) */
function basisOf(axis: V3): { u: THREE.Vector3; v: THREE.Vector3 } {
  const d = new THREE.Vector3(...axis).normalize();
  const u = Math.abs(d.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  u.addScaledVector(d, -u.dot(d)).normalize();
  return { u, v: d.clone().cross(u) };
}
function segDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
function disposeObj(o: THREE.Object3D): void {
  const m = o as THREE.Mesh;
  if (m.geometry && !(o instanceof THREE.LineSegments && !(o instanceof LineSegments2))) m.geometry.dispose?.();
  const mat = m.material as THREE.Material | THREE.Material[] | undefined;
  if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose?.();
}
