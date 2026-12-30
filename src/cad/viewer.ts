/**
 * 3D-Arbeitsfläche (Darstellung mit three.js). Zeigt nur das Netz, das der CAD-Kern liefert –
 * die exakte Geometrie bleibt im Kern. Bedienung: linke Maustaste (auf dem Teil) oder Mausrad gedrückt
 * (auch mit Strg) drehen, rechte verschieben, Mausrad zoomen; am Handy ein Finger drehen, zwei Finger zoomen/verschieben.
 */
import { paced } from "../pace";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Pivot } from "./pivot";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import type { Look3D } from "./model3d";
import { cadMouse } from "./mouseNav";

export type DisplayMode = "shaded-edges" | "shaded" | "wire" | "transparent" | "hidden";
export type ViewName = "front" | "back" | "top" | "bottom" | "left" | "right" | "iso";
export const VIEW_LABEL: Record<ViewName, string> = { front: "Vorderansicht", back: "Rückansicht", top: "Draufsicht", bottom: "Unteransicht", left: "Linksansicht", right: "Rechtsansicht", iso: "Isometrie" };
/** Blickrichtung (vom Betrachter zum Modell) je Ansicht; z = oben. */
const VIEW_DIR: Record<ViewName, [number, number, number]> = {
  front: [0, 1, 0], back: [0, -1, 0], top: [0, 0, -1], bottom: [0, 0, 1], left: [1, 0, 0], right: [-1, 0, 0], iso: [-1, 1, -1],
};

export interface MeshData { vertices: Float32Array; normals: Float32Array; triangles: Uint32Array; faceGroups: { start: number; count: number; faceId: number }[] }
export interface EdgeData { lines: Float32Array; edgeGroups: { start: number; count: number; edgeId: number }[] }

export const DEFAULT_PART_COLOR = "#b8c2cc";

export class Viewer3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.OrthographicCamera;
  readonly controls: OrbitControls;
  private model = new THREE.Group();
  private meshObj: THREE.Mesh | null = null;
  private edgeObj: THREE.LineSegments | null = null;
  private hiddenEdgeObj: THREE.LineSegments | null = null;
  private highlight: THREE.Mesh | null = null;
  private edgeGroups: EdgeData["edgeGroups"] = [];
  private edgeLines: Float32Array | null = null;
  private edgeHighlight: LineSegments2 | null = null;
  /** Vorschau unter dem Mauszeiger: Kante (dicker, hell) oder Fläche (leicht getönt) */
  private hoverEdge: LineSegments2 | null = null;
  private hoverFace: THREE.Mesh | null = null;
  /** aktuell hervorgehoben: "e<n>", "f<n>" oder "" */
  hoverKey = "";
  /** gewählte Kanten (Index in edgeGroups) */
  selectedEdges: number[] = [];
  /** Kanten antippen erlaubt (aus beim Messen) */
  edgePick = true;
  onPickEdge: (group: number, point: THREE.Vector3, additive: boolean) => void = () => {};
  private grid: THREE.GridHelper;
  private axes: THREE.AxesHelper;
  private ground: THREE.Mesh;
  private sun: THREE.DirectionalLight;
  private cubeScene = new THREE.Scene();
  private cubeCam = new THREE.OrthographicCamera(-1.6, 1.6, 1.6, -1.6, 0.1, 10);
  private cube: THREE.Mesh;
  /** Schnittebene; ohne Schnitt weit außerhalb (schneidet nichts ab). */
  private clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e9);
  private clipOn = false;
  private size = 100;
  private faceGroups: MeshData["faceGroups"] = [];
  mode: DisplayMode = "shaded-edges";
  /** Aussehen (Farbe, durchsichtig, gefärbte Flächen) */
  private look: Look3D | null = null;
  private lookObjs: THREE.Mesh[] = [];
  /** ganzes Bauteil markiert (Rahmen oder „Markieren“) */
  partSelected = false;
  private partMark: THREE.Mesh | null = null;
  /** Rahmen mit der linken Maustaste (beginnt neben dem Teil): true = das Teil liegt im Rahmen */
  onBoxSelect: (hit: boolean) => void = () => {};
  private boxEl: HTMLDivElement | null = null;
  selectedFace: number | null = null;
  onPickFace: (faceId: number | null, point: THREE.Vector3 | null, normal: THREE.Vector3 | null) => void = () => {};
  onViewChange: () => void = () => {};
  /** nach jedem Bild (z. B. Skizze auf dem Bauteil nachführen) */
  onRender: () => void = () => {};
  /** Skizzieren auf dem Bauteil: Drehen gesperrt, kein Antippen/Hervorheben; Zoomen und Verschieben bleiben */
  sketchMode = false;
  setSketchMode(on: boolean): void {
    if (this.sketchMode === on) return;
    this.sketchMode = on;
    this.controls.enableRotate = !on;
    if (on) this.clearHover();
  }

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.localClippingEnabled = true;
    this.renderer.autoClear = false;
    this.renderer.domElement.className = "viewer3d-canvas";
    host.append(this.renderer.domElement);
    this.scene.background = new THREE.Color(0x2a2f36);
    this.camera = new THREE.OrthographicCamera(-100, 100, 100, -100, -100000, 100000);
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = false;
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN };
    cadMouse(this.renderer.domElement, this.controls);
    this.pivot = new Pivot(this.camera, this.controls, () => this.render());
    // beim Drehen: ein Bild je Bildschirmtakt, der Schatten bleibt stehen (er hängt nicht von der Kamera ab)
    const moved = paced(this.renderer, (still) => { this.renderer.shadowMap.autoUpdate = still; this.draw(); this.renderer.shadowMap.autoUpdate = true; });
    this.controls.addEventListener("change", () => { if (!this.placing) moved(); this.onViewChange(); });
    // Licht: dezent, von oben vorn links
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3f46, 1.1));
    this.sun = new THREE.DirectionalLight(0xffffff, 1.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    this.scene.add(this.sun, this.sun.target);
    this.grid = new THREE.GridHelper(1000, 100, 0x55606c, 0x3a414a);
    this.grid.rotation.x = Math.PI / 2;
    this.axes = new THREE.AxesHelper(30);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.25 }));
    this.ground.receiveShadow = true;
    this.scene.add(this.grid, this.axes, this.ground, this.model);
    // Ansichtswürfel
    this.cube = makeViewCube();
    this.cubeScene.add(this.cube, new THREE.AmbientLight(0xffffff, 2.2));
    this.cubeScene.add(new THREE.AxesHelper(1.25).translateX(-0.5).translateY(-0.5).translateZ(-0.5));
    this.bindPointer();
    new ResizeObserver(() => { const b = host.getBoundingClientRect(), s = this.renderer.getSize(new THREE.Vector2()); if (Math.floor(b.width) !== Math.floor(s.x) || Math.floor(b.height) !== Math.floor(s.y)) this.resize(); }).observe(host);
    this.resize();
    this.setView("iso");
  }

  dispose(): void { cancelAnimationFrame(this.pending); this.renderer.dispose(); this.renderer.domElement.remove(); }

  resize(): void {
    const r = this.host.getBoundingClientRect();
    const w = Math.max(1, r.width), h = Math.max(1, r.height);
    this.renderer.setSize(w, h, false);
    for (const l of [this.edgeHighlight, this.hoverEdge]) if (l) (l.material as LineMaterial).resolution.set(w * this.renderer.getPixelRatio(), h * this.renderer.getPixelRatio());
    this.renderer.domElement.style.width = w + "px";
    this.renderer.domElement.style.height = h + "px";
    const half = this.camera.top;
    const aspect = w / h;
    this.camera.left = -half * aspect; this.camera.right = half * aspect;
    this.applyRaum();
    this.draw(); // neue Größe leert das Bild, darum sofort
  }

  setGrid(on: boolean): void { this.grid.visible = on; this.render(); }
  setAxes(on: boolean): void { this.axes.visible = on; this.render(); }

  /** Neues Netz vom Kern übernehmen. `fit` = Ansicht einpassen. */
  setModel(mesh: MeshData | null, edges: EdgeData | null, fit: boolean): void {
    this.model.clear();
    this.meshObj = this.edgeObj = this.hiddenEdgeObj = this.highlight = null;
    this.faceGroups = mesh?.faceGroups ?? [];
    this.edgeGroups = edges?.edgeGroups ?? [];
    this.edgeLines = edges?.lines ?? null;
    this.edgeHighlight = null;
    this.hoverEdge = null; this.hoverFace = null; this.hoverKey = ""; this.faceMarks = [];
    this.lookObjs = []; this.partMark = null;
    this.featureMark = null; this.featureKey = "";
    this.selectedEdges = [];
    if (mesh) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(mesh.vertices, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(mesh.normals, 3));
      g.setIndex(new THREE.BufferAttribute(mesh.triangles, 1));
      g.computeBoundingBox();
      this.meshObj = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xb8c2cc, metalness: 0.15, roughness: 0.55, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, clippingPlanes: [this.clip] }));
      this.meshObj.castShadow = true;
      this.meshObj.receiveShadow = false; // kein Eigenschatten (vermeidet Streifen auf den Flächen)
      this.model.add(this.meshObj);
    }
    if (edges) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(edges.lines, 3));
      this.edgeObj = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x111418, clippingPlanes: [this.clip] }));
      this.hiddenEdgeObj = new THREE.LineSegments(g, new THREE.LineDashedMaterial({ color: 0x9aa4ae, dashSize: 2, gapSize: 1.5, depthFunc: THREE.GreaterDepth, depthWrite: false, clippingPlanes: [this.clip] }));
      this.hiddenEdgeObj.computeLineDistances();
      this.model.add(this.edgeObj, this.hiddenEdgeObj);
    }
    this.buildLook();
    if (this.partSelected) this.setPartSelected(true);
    this.applyMode();
    const bb = this.bounds();
    if (bb) {
      const s = bb.getSize(new THREE.Vector3());
      this.size = Math.max(s.x, s.y, s.z, 1);
      const c = bb.getCenter(new THREE.Vector3());
      this.ground.position.set(c.x, c.y, bb.min.z - 0.01);
      this.ground.scale.set(this.size * 4, this.size * 4, 1);
      this.sun.position.set(c.x - this.size, c.y - this.size * 1.5, c.z + this.size * 3);
      this.sun.target.position.copy(c);
      const sc = this.sun.shadow.camera;
      sc.left = sc.bottom = -this.size * 2; sc.right = sc.top = this.size * 2; sc.near = 0.1; sc.far = this.size * 10;
      sc.updateProjectionMatrix();
      this.axes.scale.setScalar(Math.max(this.size * 0.25, 5) / 30);
    }
    if (fit) this.fit();
    if (this.selectedFace !== null) this.selectFace(this.selectedFace);
    this.render();
  }

  /**
   * Gewinde als Bild: ein Streifenmuster (Schraubenlinie mit der Steigung P) auf der Zylinderfläche. Kein
   * ausmodelliertes Gewinde – das rechnete im CAD-Kern sehr lange. Klicks gehen durch das Bild auf das Teil.
   */
  setThreads(list: { p: [number, number, number]; dir: [number, number, number]; a: number; b: number; R: number; P: number; internal: boolean }[]): void {
    this.model.children.filter((o) => o.userData.thread).forEach((o) => { this.model.remove(o); (o as THREE.Mesh).geometry.dispose(); });
    for (const t of list) {
      const L = t.b - t.a;
      if (!(L > 0) || !(t.R > 0) || !(t.P > 0)) continue;
      const seg = Math.min(128, Math.max(32, Math.round(t.R * 6)));
      const g = new THREE.CylinderGeometry(t.R, t.R, L, seg, 1, true);
      const mat = new THREE.MeshStandardMaterial({
        map: threadTexture(), color: 0xffffff, metalness: 0.2, roughness: 0.5, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, clippingPlanes: [this.clip],
      });
      // eine Kachel = eine Umdrehung und eine Steigung: die diagonale Linie steigt je Umdrehung um P
      mat.map = mat.map!.clone();
      mat.map.repeat.set(1, L / t.P);
      mat.map.needsUpdate = true;
      const m = new THREE.Mesh(g, mat);
      m.userData.thread = true;
      m.raycast = () => {};
      const d = new THREE.Vector3(...t.dir).normalize();
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
      m.position.set(t.p[0], t.p[1], t.p[2]).addScaledVector(d, (t.a + t.b) / 2);
      this.model.add(m);
    }
    this.render();
  }

  /** Vorschau eines geänderten Teils (golden), solange ein Wert eingetippt wird; null = wieder das echte Teil */
  private ghost: THREE.Group | null = null;
  setGhost(mesh: MeshData | null, edges: EdgeData | null): void {
    if (this.ghost) {
      this.scene.remove(this.ghost);
      this.ghost.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose?.(); });
      this.ghost = null;
    }
    this.model.visible = !mesh && !this.modelHidden;
    if (mesh) {
      const grp = new THREE.Group();
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(mesh.vertices, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(mesh.normals, 3));
      g.setIndex(new THREE.BufferAttribute(mesh.triangles, 1));
      grp.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xffd166, metalness: 0.1, roughness: 0.5, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, clippingPlanes: [this.clip] })));
      if (edges) {
        const eg = new THREE.BufferGeometry();
        eg.setAttribute("position", new THREE.BufferAttribute(edges.lines, 3));
        grp.add(new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: 0x5c4200, clippingPlanes: [this.clip] })));
      }
      grp.name = "vorschau";
      this.ghost = grp;
      this.scene.add(grp);
    }
    this.render();
  }
  get ghostOn(): boolean { return !!this.ghost; }
  /** Teil ausblenden, solange ein FEM-Ergebnis an seiner Stelle steht */
  setModelHidden(hidden: boolean): void { this.modelHidden = hidden; this.model.visible = !hidden && !this.ghost; this.render(); }
  private modelHidden = false;
  /** Dreieck unter dem Zeiger in einer fremden Geometrie (Pixel in der Zeichenfläche) */
  rayAt(clientX: number, clientY: number): THREE.Raycaster {
    const r = this.renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), this.camera);
    return ray;
  }
  /** true = der Klick ist verarbeitet (z. B. Messpunkt auf dem FEM-Ergebnis), keine Auswahl am Teil */
  tapFirst: ((clientX: number, clientY: number) => boolean) | null = null;

  /** Drehpunkt: Mitte des Teils bzw. der gewählten Fläche/Kante */
  pivot!: Pivot;
  /** Mitte einer Fläche (Index im Netz) */
  faceCenter(faceId: number): THREE.Vector3 | null {
    const g = this.faceGroups.find((x) => x.faceId === faceId), geo = this.meshObj?.geometry;
    if (!g || !geo) return null;
    const pos = geo.getAttribute("position"), idx = geo.getIndex()!;
    const b = new THREE.Box3();
    for (let k = g.start; k < g.start + g.count; k++) b.expandByPoint(new THREE.Vector3().fromBufferAttribute(pos, idx.getX(k)));
    return b.isEmpty() ? null : b.getCenter(new THREE.Vector3());
  }
  /** Mitte einer Kante (Index in edgeGroups) */
  edgeCenter(group: number): THREE.Vector3 | null {
    const g = this.edgeGroups[group], L = this.edgeLines;
    if (!g || !L) return null;
    const b = new THREE.Box3();
    for (let k = g.start; k < g.start + g.count; k++) b.expandByPoint(new THREE.Vector3(L[k * 3], L[k * 3 + 1], L[k * 3 + 2]));
    return b.isEmpty() ? null : b.getCenter(new THREE.Vector3());
  }
  /** Mitte des ganzen Teils */
  partCenter(): THREE.Vector3 | null { const b = this.meshObj ? new THREE.Box3().setFromObject(this.meshObj) : null; return b && !b.isEmpty() ? b.getCenter(new THREE.Vector3()) : null; }

  /** Zusätzlicher Bereich, der beim Einpassen mit sichtbar sein soll (z. B. Grundskizze ohne Körper) */
  extraBounds: THREE.Box3 | null = null;
  setExtraBounds(b: [[number, number, number], [number, number, number]] | null): void { this.extraBounds = b ? new THREE.Box3(new THREE.Vector3(...b[0]), new THREE.Vector3(...b[1])) : null; }
  bounds(): THREE.Box3 | null {
    const b = this.meshObj ? new THREE.Box3().setFromObject(this.meshObj) : null;
    if (this.extraBounds) return b ? b.union(this.extraBounds) : this.extraBounds.clone();
    return b;
  }

  setMode(m: DisplayMode): void { this.mode = m; this.applyMode(); this.render(); }

  private applyMode(): void {
    const mat = this.meshObj?.material as THREE.MeshStandardMaterial | undefined;
    const lookOp = Math.max(0.1, Math.min(1, this.look?.opacity ?? 1));
    if (mat) {
      mat.color.set(this.look?.color || DEFAULT_PART_COLOR);
      mat.wireframe = this.mode === "wire";
      const op = (this.mode === "transparent" ? 0.35 : this.mode === "hidden" ? 0.12 : 1) * (this.mode === "hidden" ? 1 : lookOp);
      mat.transparent = op < 1;
      mat.opacity = op;
      mat.depthWrite = !mat.transparent;
      mat.visible = true;
      if (this.mode === "hidden") { mat.depthWrite = true; mat.colorWrite = false; } else mat.colorWrite = true;
      mat.needsUpdate = true;
    }
    for (const o of this.lookObjs) {
      const m = o.material as THREE.MeshStandardMaterial;
      o.visible = this.mode !== "wire" && this.mode !== "hidden";
      const op = (this.mode === "transparent" ? 0.35 : 1) * lookOp;
      m.transparent = op < 1; m.opacity = op; m.depthWrite = !m.transparent; m.needsUpdate = true;
    }
    if (this.edgeObj) this.edgeObj.visible = this.mode !== "shaded" && this.mode !== "wire";
    if (this.hiddenEdgeObj) this.hiddenEdgeObj.visible = this.mode === "hidden";
  }

  /** Aussehen übernehmen (Farbe, Deckkraft, gefärbte Flächen). */
  setLook(look: Look3D | null | undefined): void {
    this.look = look ?? null;
    this.buildLook();
    this.applyMode();
    this.render();
  }

  private buildLook(): void {
    for (const o of this.lookObjs) { this.model.remove(o); o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
    this.lookObjs = [];
    if (!this.meshObj || !this.look?.faces?.length) return;
    const done = new Set<number>();
    // spätere Einträge gewinnen (zuletzt gewählte Farbe)
    for (const fc of [...this.look.faces].reverse()) {
      const grp = this.faceAt(fc.p, fc.n);
      if (!grp || done.has(grp.faceId)) continue;
      done.add(grp.faceId);
      const src = this.meshObj.geometry;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", src.getAttribute("position"));
      g.setAttribute("normal", src.getAttribute("normal"));
      g.setIndex(new THREE.BufferAttribute((src.getIndex()!.array as Uint32Array).slice(grp.start, grp.start + grp.count), 1));
      const o = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: fc.color, metalness: 0.15, roughness: 0.55, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -0.5, clippingPlanes: [this.clip] }));
      o.name = "look-face";
      this.lookObjs.push(o);
      this.model.add(o);
    }
  }

  /** Fläche, auf der der Punkt liegt (Richtung passt), sonst null. */
  faceAt(p: [number, number, number], n: [number, number, number]): { faceId: number; start: number; count: number } | null {
    if (!this.meshObj) return null;
    const pos = this.meshObj.geometry.getAttribute("position") as THREE.BufferAttribute;
    const idx = this.meshObj.geometry.getIndex()!.array as Uint32Array;
    const P = new THREE.Vector3(...p), N = new THREE.Vector3(...n).normalize();
    const tri = new THREE.Triangle(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), q = new THREE.Vector3(), tn = new THREE.Vector3();
    const tol = Math.max(0.02, this.size * 1e-3);
    let best: { d: number; g: { faceId: number; start: number; count: number } } | null = null;
    for (const g of this.faceGroups) {
      for (let i = g.start; i < g.start + g.count; i += 3) {
        a.fromBufferAttribute(pos, idx[i]); b.fromBufferAttribute(pos, idx[i + 1]); c.fromBufferAttribute(pos, idx[i + 2]);
        tri.set(a, b, c);
        const d = tri.closestPointToPoint(P, q).distanceTo(P);
        if (d > tol || (best && d >= best.d)) continue;
        tri.getNormal(tn);
        if (Math.abs(tn.dot(N)) < 0.9) continue;
        best = { d, g };
      }
    }
    return best?.g ?? null;
  }

  /** Ganzes Bauteil markieren (blaue Tönung über alle Flächen). */
  setPartSelected(on: boolean): void {
    this.partSelected = on;
    if (this.partMark) { this.model.remove(this.partMark); this.partMark = null; }
    if (on && this.meshObj) {
      this.partMark = new THREE.Mesh(this.meshObj.geometry, new THREE.MeshBasicMaterial({ color: 0x3d8bfd, transparent: true, opacity: 0.16, depthTest: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, clippingPlanes: [this.clip] }));
      this.partMark.name = "part-mark";
      this.model.add(this.partMark);
    }
    this.render();
  }

  /** Liegt das Teil (ein Teil davon) im Rechteck (Pixel in der Zeichenfläche)? */
  partInRect(x0: number, y0: number, x1: number, y1: number): boolean {
    if (!this.meshObj) return false;
    const r = this.renderer.domElement.getBoundingClientRect();
    const pos = this.meshObj.geometry.getAttribute("position") as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    const step = Math.max(1, Math.floor(pos.count / 20000));
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i).project(this.camera);
      const sx = (v.x + 1) / 2 * r.width, sy = (1 - v.y) / 2 * r.height;
      if (sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1) return true;
    }
    return false;
  }

  /** Hilfsebene (Schritt „Ebene“): durchscheinend zeigen und das Teil dort aufschneiden (vorne weg). */
  private planeObj: THREE.Group | null = null;
  private planeClip: { origin: [number, number, number]; normal: [number, number, number]; xDir: [number, number, number]; yDir: [number, number, number] } | null = null;
  private userSection: { axis: "x" | "y" | "z" | null; pos: number; flip: boolean } = { axis: null, pos: 0.5, flip: false };
  showPlane(fr: { origin: [number, number, number]; normal: [number, number, number]; xDir: [number, number, number]; yDir: [number, number, number] } | null): void {
    if (this.planeObj) { this.scene.remove(this.planeObj); this.planeObj.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose?.(); }); this.planeObj = null; }
    this.planeClip = fr;
    if (fr) {
      const bb = this.bounds();
      const o = new THREE.Vector3(...fr.origin), X = new THREE.Vector3(...fr.xDir), Y = new THREE.Vector3(...fr.yDir), N = new THREE.Vector3(...fr.normal);
      let u0 = -50, u1 = 50, v0 = -50, v1 = 50;
      if (bb) {
        u0 = v0 = Infinity; u1 = v1 = -Infinity;
        for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
          const d = new THREE.Vector3(x, y, z).sub(o);
          u0 = Math.min(u0, d.dot(X)); u1 = Math.max(u1, d.dot(X)); v0 = Math.min(v0, d.dot(Y)); v1 = Math.max(v1, d.dot(Y));
        }
        const m = 0.12 * Math.max(u1 - u0, v1 - v0, 10);
        u0 -= m; u1 += m; v0 -= m; v1 += m;
      }
      const P = (u: number, v: number) => o.clone().addScaledVector(X, u).addScaledVector(Y, v);
      const c = [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)];
      const g = new THREE.BufferGeometry().setFromPoints([c[0], c[1], c[2], c[0], c[2], c[3]]);
      const grp = new THREE.Group();
      grp.name = "aux-plane";
      grp.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xff9f1c, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })));
      grp.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(c), new THREE.LineBasicMaterial({ color: 0xff9f1c })));
      // Pfeil = Richtung „nach außen“
      const mid = P((u0 + u1) / 2, (v0 + v1) / 2), L = 0.15 * Math.max(u1 - u0, v1 - v0);
      grp.add(new THREE.ArrowHelper(N, mid, L, 0xff9f1c, L * 0.3, L * 0.18));
      this.planeObj = grp;
      this.scene.add(grp);
    }
    this.applyClip();
  }

  private applyClip(): void {
    const fr = this.planeClip;
    if (fr) {
      // vor der Ebene (in Pfeilrichtung) wegschneiden; 0,01 mm Luft, damit Flächen genau in der Ebene sichtbar bleiben
      const n = new THREE.Vector3(...fr.normal);
      this.clip.set(n.clone().negate(), n.dot(new THREE.Vector3(...fr.origin)) + 0.01);
      this.clipOn = true;
      this.render();
      return;
    }
    const { axis, pos, flip } = this.userSection;
    const bb = this.bounds();
    this.clipOn = !!axis && !!bb;
    if (!axis || !bb) { this.clip.set(new THREE.Vector3(0, 0, -1), 1e9); this.render(); return; }
    this.sectionAt(axis, pos, flip, bb);
  }

  /** Dynamischer Schnitt: Ebene senkrecht zu x, y oder z an Position `pos` (0…1 über den Körper). */
  setSection(axis: "x" | "y" | "z" | null, pos = 0.5, flip = false): void {
    this.userSection = { axis, pos, flip };
    this.applyClip();
  }

  private sectionAt(axis: "x" | "y" | "z", pos: number, flip: boolean, bb: THREE.Box3): void {
    const n = new THREE.Vector3(axis === "x" ? -1 : 0, axis === "y" ? -1 : 0, axis === "z" ? -1 : 0);
    if (flip) n.negate();
    const lo = bb.min[axis], hi = bb.max[axis];
    const at = lo + (hi - lo) * pos;
    this.clip.set(n, -n.dot(new THREE.Vector3(axis === "x" ? at : 0, axis === "y" ? at : 0, axis === "z" ? at : 0)));
    this.render();
  }
  /** Schnittebene (für das FEM-Ergebnis, das am selben Schnitt aufgeschnitten wird); null = kein Schnitt */
  get sectionPlane(): THREE.Plane | null { return this.clipOn ? this.clip : null; }
  /** dieselbe Ebene zum Eintragen in Materialien (liegt ohne Schnitt weit außerhalb) */
  get clipEbene(): THREE.Plane { return this.clip; }
  get sectionActive(): boolean { return this.clipOn && !this.planeClip; }

  /** Entlang einer Richtung auf das Teil schauen (Blick gegen `normal`, `up` zeigt nach oben). */
  lookAlong(normal: [number, number, number], up: [number, number, number]): void {
    const bb = this.bounds();
    const c = bb ? bb.getCenter(new THREE.Vector3()) : new THREE.Vector3();
    this.controls.target.copy(c);
    this.camera.position.copy(c).addScaledVector(new THREE.Vector3(...normal).normalize(), this.size * 4);
    this.camera.up.set(...up);
    this.camera.lookAt(c);
    this.place();
    this.fit(false);
  }

  /** Kamera merken/zurücksetzen (z. B. kurze Schrägansicht beim Extrudieren) */
  getCam(): { pos: number[]; target: number[]; up: number[]; zoom: number; half: number; extra: THREE.Box3 | null } {
    return { pos: this.camera.position.toArray(), target: this.controls.target.toArray(), up: this.camera.up.toArray(), zoom: this.camera.zoom / this.raumFaktor(), half: this.camera.top, extra: this.extraBounds?.clone() ?? null };
  }
  setCam(c: { pos: number[]; target: number[]; up: number[]; zoom: number; half: number; extra: THREE.Box3 | null }): void {
    this.extraBounds = c.extra;
    this.camera.position.fromArray(c.pos);
    this.controls.target.fromArray(c.target);
    this.camera.up.fromArray(c.up);
    this.camera.lookAt(this.controls.target);
    const host = this.host.getBoundingClientRect();
    const aspect = Math.max(host.width, 1) / Math.max(host.height, 1);
    this.camera.top = c.half; this.camera.bottom = -c.half;
    this.camera.left = -c.half * aspect; this.camera.right = c.half * aspect;
    this.camera.zoom = c.zoom * this.raumFaktor();
    this.camera.updateProjectionMatrix();
    this.place();
    this.render();
  }

  /** Platz zum Zeichnen neben dem Teil: etwas kleiner zeigen und das Teil nach unten rücken (Anteil der Bildhöhe) */
  giveRoom(scale: number, down: number): void {
    this.camera.zoom *= scale;
    const move = this.camera.up.clone().normalize().multiplyScalar(((this.camera.top - this.camera.bottom) / this.camera.zoom) * down);
    this.controls.target.add(move); this.camera.position.add(move);
    this.camera.updateProjectionMatrix();
    this.place();
    this.render();
  }

  setView(v: ViewName): void {
    const d = new THREE.Vector3(...VIEW_DIR[v]).normalize();
    const bb = this.bounds();
    const c = bb ? bb.getCenter(new THREE.Vector3()) : new THREE.Vector3();
    this.controls.target.copy(c);
    this.camera.position.copy(c).addScaledVector(d, -this.size * 4);
    this.camera.up.set(0, 0, 1);
    if (v === "top" || v === "bottom") this.camera.up.set(0, 1, 0);
    this.camera.lookAt(c);
    this.place();
    this.fit(false);
  }

  /** Platz, den eine Karte über der Ansicht verdeckt (Pixel): Das Teil rückt in den freien Bereich. */
  private raum = { l: 0, u: 0, r: 0 };
  setRaum(links: number, unten: number, rechts = 0): void {
    if (this.raum.l === links && this.raum.u === unten && this.raum.r === rechts) return;
    const vor = this.raumFaktor(); this.raum = { l: links, u: unten, r: rechts };
    this.camera.zoom *= this.raumFaktor() / vor;
    this.applyRaum(); this.render();
  }
  private raumFaktor(): number {
    const r = this.host.getBoundingClientRect(), fw = 1 - (this.raum.l + this.raum.r) / Math.max(r.width, 1), fh = 1 - this.raum.u / Math.max(r.height, 1), aspect = Math.max(r.width, 1) / Math.max(r.height, 1);
    // hochkant begrenzt die Breite: Unten verdeckter Platz kostet erst etwas, wenn der Rest flacher als breit ist
    return Math.max(0.3, aspect < 1 ? Math.min(fw, fh / aspect) : Math.min(fw, fh));
  }
  private applyRaum(): void {
    const r = this.host.getBoundingClientRect(), w = Math.max(1, r.width), h = Math.max(1, r.height);
    if (this.raum.l || this.raum.u || this.raum.r) this.camera.setViewOffset(w, h, (this.raum.r - this.raum.l) / 2, this.raum.u / 2, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  /** Alles anzeigen. */
  fit(keepDir = true): void {
    const bb = this.bounds();
    if (!bb) { this.render(); return; }
    const c = bb.getCenter(new THREE.Vector3());
    if (keepDir) {
      const d = new THREE.Vector3().subVectors(this.camera.position, this.controls.target).normalize();
      this.controls.target.copy(c);
      this.camera.position.copy(c).addScaledVector(d, this.size * 4);
    }
    const r = bb.getSize(new THREE.Vector3()).length() / 2;
    const host = this.host.getBoundingClientRect();
    const aspect = Math.max(host.width, 1) / Math.max(host.height, 1);
    const half = (r * 1.15) / Math.min(1, aspect); // hochkant (Handy) muss auch die Breite passen
    this.camera.top = half; this.camera.bottom = -half;
    this.camera.left = -half * aspect; this.camera.right = half * aspect;
    this.camera.zoom = this.raumFaktor();
    this.camera.updateProjectionMatrix();
    this.place();
    this.render();
  }

  /** Bild für einen Bericht: weißer Grund, ohne Raster und Würfel, Teil füllt das Bild. Die Ansicht bleibt danach, wie sie war. */
  bild(breite: number, hoehe: number): string {
    const cam = this.getCam(), raum = this.raum, grund = this.scene.background, an = [this.grid, this.axes, this.ground].map((o) => o.visible), size = this.renderer.getSize(new THREE.Vector2()), pr = this.renderer.getPixelRatio();
    this.raum = { l: 0, u: 0, r: 0 }; this.camera.clearViewOffset();
    this.scene.background = new THREE.Color(0xffffff); for (const o of [this.grid, this.axes, this.ground]) o.visible = false;
    this.renderer.setPixelRatio(1); this.renderer.setSize(breite, hoehe, false);
    this.fit();
    const half = this.camera.top * Math.min(1, this.camera.right / this.camera.top), k = Math.max(1, hoehe / breite); this.camera.left = (-half * breite) / hoehe * k; this.camera.right = (half * breite) / hoehe * k; this.camera.top = half * k; this.camera.bottom = -half * k; this.camera.zoom = 1.05; this.camera.updateProjectionMatrix();
    this.renderer.setViewport(0, 0, breite, hoehe); this.renderer.setScissorTest(false); this.renderer.clear(); this.renderer.render(this.scene, this.camera);
    const url = this.renderer.domElement.toDataURL("image/jpeg", 0.92);
    this.scene.background = grund; [this.grid, this.axes, this.ground].forEach((o, i) => { o.visible = an[i]; });
    this.renderer.setPixelRatio(pr); this.renderer.setSize(size.x, size.y, false);
    this.raum = raum; this.setCam(cam); this.applyRaum(); this.draw();
    return url;
  }

  zoomBy(f: number): void { this.camera.zoom *= f; this.camera.updateProjectionMatrix(); this.render(); }

  /** Fläche hervorheben (faceId aus dem Kern). */
  selectFace(faceId: number | null): void {
    this.selectedFace = faceId;
    if (this.highlight) { this.model.remove(this.highlight); this.highlight = null; }
    const grp = faceId === null ? null : this.faceGroups.find((g) => g.faceId === faceId);
    if (grp) {
      this.highlight = this.faceOverlay(grp, 0x3d8bfd, 0.55);
      if (this.highlight) this.model.add(this.highlight);
    }
    this.render();
  }

  /** Kennung (wie im CAD-Kern) der Kante mit Index `group`. */
  edgeIdOf(group: number): number | null { return this.edgeGroups[group]?.edgeId ?? null; }
  private faceMarks: THREE.Mesh[] = [];
  /** Flächen zum Messen markieren (orange). */
  markFaces(ids: number[]): void {
    for (const m of this.faceMarks) this.model.remove(m);
    this.faceMarks = [];
    for (const id of ids) {
      const grp = this.faceGroups.find((g) => g.faceId === id);
      const o = grp ? this.faceOverlay(grp, 0xff9f1c, 0.5) : null;
      if (o) { this.model.add(o); this.faceMarks.push(o); }
    }
    this.render();
  }

  /** Im Konstruktionsbaum gewählter Schritt: seine Flächen leicht hervorheben (eine gemeinsame Einfärbung). */
  private featureMark: THREE.Mesh | null = null;
  featureKey = "";
  markFeature(ids: number[]): void {
    const key = ids.join(",");
    if (key === this.featureKey) return;
    this.featureKey = key;
    if (this.featureMark) { this.model.remove(this.featureMark); this.featureMark = null; }
    const grps = ids.map((id) => this.faceGroups.find((g) => g.faceId === id)).filter((g): g is NonNullable<typeof g> => !!g);
    if (grps.length && this.meshObj) {
      const all = this.meshObj.geometry.getIndex()!.array as Uint32Array;
      const idx = new Uint32Array(grps.reduce((n, g) => n + g.count, 0));
      let o = 0;
      for (const g of grps) { idx.set(all.subarray(g.start, g.start + g.count), o); o += g.count; }
      const src = this.meshObj.geometry;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", src.getAttribute("position"));
      geo.setAttribute("normal", src.getAttribute("normal"));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      this.featureMark = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x3d8bfd, transparent: true, opacity: 0.3, depthTest: true, polygonOffset: true, polygonOffsetFactor: -1, clippingPlanes: [this.clip] }));
      this.featureMark.name = "feature-mark";
      this.model.add(this.featureMark);
    }
    this.render();
  }

  /** Weltpunkt → Pixel in der Zeichenfläche (oben links = 0|0). */
  toScreen(p: [number, number, number]): { x: number; y: number } {
    const v = new THREE.Vector3(...p).project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: (v.x + 1) / 2 * r.width, y: (1 - v.y) / 2 * r.height };
  }

  /** Durchsichtige Einfärbung einer Fläche (Index-Bereich des Netzes). */
  private faceOverlay(grp: { start: number; count: number }, color: number, opacity: number): THREE.Mesh | null {
    if (!this.meshObj) return null;
    const src = this.meshObj.geometry;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", src.getAttribute("position"));
    g.setAttribute("normal", src.getAttribute("normal"));
    const idx = (src.getIndex()!.array as Uint32Array).slice(grp.start, grp.start + grp.count);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: true, polygonOffset: true, polygonOffsetFactor: -1, clippingPlanes: [this.clip] }));
  }

  /** Breite Linie über die Kanten (Index in edgeGroups). */
  private edgeOverlay(groups: number[], color: number, width: number): LineSegments2 | null {
    const L = this.edgeLines;
    if (!L || !groups.length) return null;
    const pts: number[] = [];
    for (const gi of groups) { const g = this.edgeGroups[gi]; if (g) for (let i = g.start; i < g.start + g.count; i++) pts.push(L[i * 3], L[i * 3 + 1], L[i * 3 + 2]); }
    if (!pts.length) return null;
    const geo = new LineSegmentsGeometry().setPositions(pts);
    const r = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const mat = new LineMaterial({ color, linewidth: width, depthTest: false, transparent: true });
    mat.resolution.set(r.x, r.y);
    const line = new LineSegments2(geo, mat);
    line.renderOrder = 10;
    return line;
  }

  /** Was liegt unter dem Zeiger? Kante (wenn erlaubt) vor Fläche. */
  hoverAt(lx: number, ly: number, w: number, h: number): void {
    let key = "";
    let edge: number | null = null, face: { faceId: number; start: number; count: number } | null = null;
    if (this.meshObj && !this.modelHidden) {
      const eg = this.edgePick ? this.pickEdge(lx, ly, w, h) : null;
      if (eg) { edge = eg.group; key = "e" + eg.group; }
      else {
        const ray = new THREE.Raycaster();
        ray.setFromCamera(new THREE.Vector2((lx / w) * 2 - 1, -(ly / h) * 2 + 1), this.camera);
        const hit = ray.intersectObject(this.meshObj).find((x) => !this.clipOn || this.clip.distanceToPoint(x.point) >= 0);
        if (hit && hit.faceIndex !== undefined && hit.faceIndex !== null) {
          const tri = hit.faceIndex * 3;
          const grp = this.faceGroups.find((g) => tri >= g.start && tri < g.start + g.count);
          if (grp) { face = grp; key = "f" + grp.faceId; }
        }
      }
    }
    if (key === this.hoverKey) return;
    this.hoverKey = key;
    if (this.hoverEdge) { this.model.remove(this.hoverEdge); this.hoverEdge = null; }
    if (this.hoverFace) { this.model.remove(this.hoverFace); this.hoverFace = null; }
    if (edge !== null) { this.hoverEdge = this.edgeOverlay([edge], 0xffd166, 4); if (this.hoverEdge) { this.hoverEdge.renderOrder = 9; this.model.add(this.hoverEdge); } }
    if (face && face.faceId !== this.selectedFace) { this.hoverFace = this.faceOverlay(face, 0x9cc7ff, 0.28); if (this.hoverFace) this.model.add(this.hoverFace); }
    this.renderer.domElement.style.cursor = key ? "pointer" : "";
    this.render();
  }

  private bindPointer(): void {
    const el = this.renderer.domElement;
    let down: { x: number; y: number } | null = null;
    let pending: { x: number; y: number } | null = null;
    // Rahmen aufziehen: linke Maustaste neben dem Teil (auf dem Hintergrund) gedrückt halten und ziehen.
    // Auf dem Teil begonnen dreht die linke Maustaste wie bisher.
    let box: { x: number; y: number; id: number } | null = null;
    // Laptop/Touchpad: Doppelklick auf den Hintergrund und beim zweiten Mal gedrückt halten = Ansicht drehen
    let lastBg: { x: number; y: number; t: number } | null = null;
    this.host.addEventListener("pointerdown", (e) => {
      if (e.target !== el || e.button !== 0 || e.pointerType === "touch" || this.sketchMode || !this.meshObj) return;
      const r = el.getBoundingClientRect();
      const lx = e.clientX - r.left, ly = e.clientY - r.top;
      const cs = this.cubeSize();
      if (lx > r.width - cs - 10 && ly < cs + 10) return;
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((lx / r.width) * 2 - 1, -(ly / r.height) * 2 + 1), this.camera);
      if (ray.intersectObject(this.meshObj).some((x) => !this.clipOn || this.clip.distanceToPoint(x.point) >= 0)) return;
      if (this.edgePick && this.pickEdge(lx, ly, r.width, r.height)) return;
      const now = performance.now();
      if (lastBg && now - lastBg.t < 400 && Math.hypot(lx - lastBg.x, ly - lastBg.y) < 8) { lastBg = null; return; } // drehen statt Rahmen
      lastBg = { x: lx, y: ly, t: now };
      box = { x: lx, y: ly, id: e.pointerId };
      this.controls.enabled = false;
    }, { capture: true });
    const boxRect = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const lx = e.clientX - r.left, ly = e.clientY - r.top;
      return { x0: Math.min(box!.x, lx), y0: Math.min(box!.y, ly), x1: Math.max(box!.x, lx), y1: Math.max(box!.y, ly) };
    };
    window.addEventListener("pointermove", (e) => {
      if (!box || e.pointerId !== box.id) return;
      const b = boxRect(e);
      if (b.x1 - b.x0 < 4 && b.y1 - b.y0 < 4) return;
      if (!this.boxEl) { this.boxEl = document.createElement("div"); this.boxEl.className = "w3-boxsel"; this.boxEl.id = "w3-boxsel"; this.host.append(this.boxEl); }
      Object.assign(this.boxEl.style, { left: `${b.x0}px`, top: `${b.y0}px`, width: `${b.x1 - b.x0}px`, height: `${b.y1 - b.y0}px` });
      this.boxEl.classList.toggle("hit", this.partInRect(b.x0, b.y0, b.x1, b.y1));
    });
    window.addEventListener("pointerup", (e) => {
      if (!box || e.pointerId !== box.id) return;
      const b = boxRect(e);
      box = null;
      this.controls.enabled = true;
      this.boxEl?.remove(); this.boxEl = null;
      if (b.x1 - b.x0 < 4 && b.y1 - b.y0 < 4) return; // nur getippt: wie bisher (Auswahl aufheben)
      down = null;
      this.onBoxSelect(this.partInRect(b.x0, b.y0, b.x1, b.y1));
    });
    el.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY }; this.clearHover(); });
    // Vorschau beim Überfahren (nur Maus/Stift ohne gedrückte Taste), höchstens einmal je Bild
    el.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch" || e.buttons || this.sketchMode) return;
      const first = !pending;
      pending = { x: e.clientX, y: e.clientY };
      if (!first) return;
      requestAnimationFrame(() => {
        const p = pending; pending = null;
        if (!p) return;
        const r = el.getBoundingClientRect();
        const lx = p.x - r.left, ly = p.y - r.top;
        const cs = this.cubeSize();
        if (lx > r.width - cs - 10 && ly < cs + 10) { this.clearHover(); return; }
        this.hoverAt(lx, ly, r.width, r.height);
      });
    });
    el.addEventListener("pointerleave", () => { pending = null; this.clearHover(); });
    el.addEventListener("pointerup", (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4 || e.button !== 0 || this.sketchMode) { down = null; return; }
      down = null;
      const r = el.getBoundingClientRect();
      // Klick in den Ansichtswürfel?
      const cs = this.cubeSize();
      const lx = e.clientX - r.left, ly = e.clientY - r.top;
      if (lx > r.width - cs - 10 && ly < cs + 10) {
        const ndc = new THREE.Vector2(((lx - (r.width - cs - 10)) / cs) * 2 - 1, -(((ly - 10) / cs) * 2 - 1));
        const ray = new THREE.Raycaster();
        ray.setFromCamera(ndc, this.cubeCam);
        const hit = ray.intersectObject(this.cube)[0];
        if (hit?.face) {
          const n = hit.face.normal;
          const v: ViewName = n.x > 0.5 ? "right" : n.x < -0.5 ? "left" : n.y > 0.5 ? "back" : n.y < -0.5 ? "front" : n.z > 0.5 ? "top" : "bottom";
          this.setView(v);
        }
        return;
      }
      if (this.tapFirst?.(e.clientX, e.clientY)) return;
      const ndc = new THREE.Vector2((lx / r.width) * 2 - 1, -(ly / r.height) * 2 + 1);
      if (this.edgePick) {
        const eg = this.pickEdge(lx, ly, r.width, r.height);
        if (eg) { this.onPickEdge(eg.group, eg.point, e.ctrlKey || e.shiftKey || e.metaKey); return; }
      }
      this.pick(ndc);
    });
  }

  /** Fläche unter dem Zeiger bestimmen (Bildschirmkoordinaten −1…1). */
  pick(ndc: THREE.Vector2): void {
    if (!this.meshObj) return;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const hits = ray.intersectObject(this.meshObj).filter((h) => !this.clipOn || this.clip.distanceToPoint(h.point) >= 0);
    const hit = hits[0];
    if (!hit || hit.faceIndex === undefined || hit.faceIndex === null) { this.selectFace(null); this.onPickFace(null, null, null); return; }
    const tri = hit.faceIndex * 3;
    const grp = this.faceGroups.find((g) => tri >= g.start && tri < g.start + g.count);
    const fid = grp ? grp.faceId : null;
    this.selectFace(fid);
    this.onPickFace(fid, hit.point.clone(), hit.face ? hit.face.normal.clone() : null);
  }

  /** Sichtbare Kante nahe am Zeiger (höchstens 8 Pixel), sonst null. */
  pickEdge(lx: number, ly: number, w: number, h: number): { group: number; point: THREE.Vector3 } | null {
    const L = this.edgeLines;
    if (!L || !this.meshObj) return null;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), pa = new THREE.Vector3(), pb = new THREE.Vector3();
    const toPx = (v: THREE.Vector3, out: THREE.Vector3) => { out.copy(v).project(this.camera); out.set((out.x + 1) / 2 * w, (1 - out.y) / 2 * h, 0); return out; };
    const cand: { d: number; group: number; point: THREE.Vector3 }[] = [];
    this.edgeGroups.forEach((g, gi) => {
      let best: { d: number; point: THREE.Vector3 } | null = null;
      for (let i = g.start; i + 1 < g.start + g.count; i += 2) {
        a.fromArray(L, i * 3); b.fromArray(L, (i + 1) * 3);
        if (this.clipOn && (this.clip.distanceToPoint(a) < 0 && this.clip.distanceToPoint(b) < 0)) continue;
        toPx(a, pa); toPx(b, pb);
        const dx = pb.x - pa.x, dy = pb.y - pa.y, l2 = dx * dx + dy * dy;
        const t = l2 > 0 ? Math.max(0, Math.min(1, ((lx - pa.x) * dx + (ly - pa.y) * dy) / l2)) : 0;
        const d = Math.hypot(pa.x + dx * t - lx, pa.y + dy * t - ly);
        if (d <= 10 && (!best || d < best.d)) best = { d, point: a.clone().lerp(b, t) };
      }
      if (best) cand.push({ d: best.d, group: gi, point: best.point });
    });
    cand.sort((x, y) => x.d - y.d);
    // verdeckte Kanten nicht wählen: zwischen Kamera und Kantenpunkt darf keine Fläche liegen
    const ray = new THREE.Raycaster();
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    for (const c of cand) {
      const origin = c.point.clone().addScaledVector(dir, -this.size * 10);
      ray.set(origin, dir);
      const hit = ray.intersectObject(this.meshObj).find((x) => !this.clipOn || this.clip.distanceToPoint(x.point) >= 0);
      const dist = origin.distanceTo(c.point);
      if (!hit || hit.distance >= dist - Math.max(0.2, this.size * 0.002)) return { group: c.group, point: c.point };
    }
    return null;
  }

  clearHover(): void {
    if (!this.hoverKey && !this.hoverEdge && !this.hoverFace) return;
    this.hoverKey = "";
    if (this.hoverEdge) { this.model.remove(this.hoverEdge); this.hoverEdge = null; }
    if (this.hoverFace) { this.model.remove(this.hoverFace); this.hoverFace = null; }
    this.renderer.domElement.style.cursor = "";
    this.render();
  }

  /** Gewählte Kanten hervorheben. */
  setSelectedEdges(groups: number[]): void {
    this.selectedEdges = groups;
    if (this.edgeHighlight) { this.model.remove(this.edgeHighlight); this.edgeHighlight = null; }
    this.edgeHighlight = this.edgeOverlay(groups, 0xff9f1c, 6);
    if (this.edgeHighlight) this.model.add(this.edgeHighlight);
    this.render();
  }

  private cubeSize(): number { return Math.min(110, Math.max(70, this.host.getBoundingClientRect().width * 0.12)); }

  private pending = 0; private placing = false;
  /** Ansicht im Programm gesetzt (nicht von Hand gedreht): ein Bild reicht */
  private place(): void { this.placing = true; try { this.controls.update(); } finally { this.placing = false; } }
  /** Bild anfordern. Mehrere Änderungen hintereinander ergeben ein Bild im nächsten Bildschirmtakt, sonst staut es sich auf PCs ohne Grafikkarte. */
  render(): void {
    this.camera.updateMatrixWorld(); this.scene.updateMatrixWorld(); // Auswahl und Maße rechnen sofort mit der neuen Ansicht
    if (!this.pending) this.pending = requestAnimationFrame(() => this.draw());
  }
  private draw(): void {
    cancelAnimationFrame(this.pending); this.pending = 0;
    const r = this.renderer;
    const size = r.getSize(new THREE.Vector2());
    r.setScissorTest(false);
    r.setViewport(0, 0, size.x, size.y);
    r.clear();
    r.render(this.scene, this.camera);
    // Ansichtswürfel oben rechts, dreht mit der Kamera
    const cs = this.cubeSize();
    const dir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target).normalize();
    this.cubeCam.position.copy(dir.multiplyScalar(4));
    this.cubeCam.up.copy(this.camera.up);
    this.cubeCam.lookAt(0, 0, 0);
    r.setScissorTest(true);
    r.setScissor(size.x - cs - 10, size.y - cs - 10, cs, cs);
    r.setViewport(size.x - cs - 10, size.y - cs - 10, cs, cs);
    r.clearDepth();
    r.render(this.cubeScene, this.cubeCam);
    r.setScissorTest(false);
    this.onRender();
  }
}

/** Würfel mit beschrifteten Seiten (eigene Gestaltung). */
function makeViewCube(): THREE.Mesh {
  const labels: [string, string][] = [["RECHTS", "#3d5a80"], ["LINKS", "#3d5a80"], ["HINTEN", "#4a6a4a"], ["VORNE", "#4a6a4a"], ["OBEN", "#6a4a4a"], ["UNTEN", "#6a4a4a"]];
  const mats = labels.map(([t, col]) => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    g.fillStyle = "#dfe5ec"; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = col; g.lineWidth = 8; g.strokeRect(4, 4, 120, 120);
    g.fillStyle = "#1f2328"; g.font = "bold 22px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(t, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshBasicMaterial({ map: tex });
  });
  // BoxGeometry-Reihenfolge: +x, −x, +y, −y, +z, −z; Beschriftung der Ober-/Unterseite passend drehen
  const geo = new THREE.BoxGeometry(1.6, 1.6, 1.6);
  return new THREE.Mesh(geo, mats);
}

let threadTex: THREE.CanvasTexture | null = null;
/** Kachel für das Gewindebild: Gänge als helle Flanken und dunkle Rillen, diagonal (nahtlos kachelbar). */
function threadTexture(): THREE.CanvasTexture {
  if (threadTex) return threadTex;
  const n = 128;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    // Lage im Gang (0…1): steigt mit x und y – eine Diagonale je Kachel
    const ph = (((x + y) / n) % 1 + 1) % 1;
    const tri = 1 - Math.abs(ph * 2 - 1); // 0 in der Rille, 1 auf der Spitze
    const v = Math.round(95 + 150 * Math.pow(tri, 0.7) * (ph < 0.5 ? 1 : 0.8));
    const i = (y * n + x) * 4;
    img.data[i] = v; img.data[i + 1] = v + 6; img.data[i + 2] = v + 12; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  threadTex = new THREE.CanvasTexture(c);
  threadTex.wrapS = threadTex.wrapT = THREE.RepeatWrapping;
  threadTex.colorSpace = THREE.SRGBColorSpace;
  threadTex.anisotropy = 4;
  return threadTex;
}
