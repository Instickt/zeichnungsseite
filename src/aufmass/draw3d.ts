/** Leitungen, Geräte und Durchbrüche über dem Kamerabild (three.js) mit Beschriftungen als HTML. */
import * as THREE from "three";
import { DEVICE_KIND, MEDIUM, PIPE_KIND, PLACEHOLDER_DEVICE_MM } from "../plan/elements";
import { buildDevice } from "../plan/device3d";
import { cross, dist, mul, add, sub, unit, UP, v3, type Frame, type V3 } from "./geo";
import { fmt } from "./text";
import { farSide, farSurf, legLength, type Along, type Heading, type Surface, type Survey } from "./survey";
import { runGrips } from "./grips";
import { toThree } from "./tracker";
import type { Face, SiteLevel } from "./walk";

/** auf dem Kamerabild kräftiger als im Plan */
const BRIGHT: Record<string, string> = { "#1565c0": "#3d9bff", "#6a1b9a": "#c77dff", "#00838f": "#2fd3e0", "#ef6c00": "#ffa040", "#6d6f73": "#d5d8dc" };
const bright = (c: string) => BRIGHT[c] ?? c;
interface Lane { color: string; off: number; r: number }
/** gemeinsam verlegte Leitungen, nur Darstellung nebeneinander (mm) */
function lanes(a: Along | null): Lane[] {
  const l: Lane[] = [{ color: bright(PIPE_KIND["kaelte-saug"].color), off: 0, r: 13 }];
  if (a?.second) l.push({ color: bright(PIPE_KIND["kaelte-fluessig"].color), off: 34, r: 9 });
  if (a?.cond) l.push({ color: bright(PIPE_KIND.kondensat.color), off: a.second ? 64 : 34, r: 10 });
  if (a?.elec) l.push({ color: bright(PIPE_KIND.elektro.color), off: -30, r: 7 });
  return l;
}
export interface Label { p: V3; text: string; cls: string }
export interface Live { from: V3; to: V3 | null; heading: Heading; snapped: boolean }

export class SurveyScene {
  readonly scene = new THREE.Scene();
  private root = new THREE.Group();
  private fixed = new THREE.Group();
  private moving = new THREE.Group();
  private tags: { el: HTMLElement; p: V3 }[] = [];
  private tagHost: HTMLElement;
  constructor(host: HTMLElement) {
    this.tagHost = host;
    this.root.matrixAutoUpdate = false; this.root.add(this.fixed, this.moving);
    this.scene.add(this.root, new THREE.HemisphereLight("#ffffff", "#8a929c", 2.4));
    const sun = new THREE.DirectionalLight("#ffffff", 1.6); sun.position.set(1, 3, 2); this.scene.add(sun);
  }
  /** Aufmaß-Welt in die Kamera-Welt drehen */
  setFrame(f: Frame): void {
    const r = (f.yaw * Math.PI) / 180;
    this.root.matrix.makeRotationY(r).setPosition(toThree(f.t)).invert(); this.root.matrixWorldNeedsUpdate = true;
  }
  /** Farben und Grundkörper werden wiederverwendet: Beim Ziehen entsteht in jedem Bild sonst alles neu, das ruckelt */
  private mats = new Map<string, THREE.MeshLambertMaterial>();
  private rod = new THREE.CylinderGeometry(1, 1, 1, 10);
  private cube = new THREE.BoxGeometry(1, 1, 1);
  private spare: THREE.Mesh[] = [];
  private used = 0;
  private clear(g: THREE.Group): void { g.traverse((o) => { if (o instanceof THREE.Mesh && o.geometry !== this.rod && o.geometry !== this.cube) o.geometry.dispose(); }); g.clear(); }
  private mat(color: string, opacity = 1): THREE.MeshLambertMaterial {
    const k = `${color} ${opacity}`; let m = this.mats.get(k);
    if (!m) this.mats.set(k, m = new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.3, transparent: opacity < 1, opacity }));
    return m;
  }
  /** Teil der laufenden Linie: vorhandene Körper weiterbenutzen */
  private part(g: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
    if (g !== this.moving) { const m = new THREE.Mesh(geo, mat); g.add(m); return m; }
    let m = this.spare[this.used++]; if (!m) { m = new THREE.Mesh(geo, mat); this.spare.push(m); g.add(m); }
    m.geometry = geo; m.material = mat; m.visible = true; m.scale.set(1, 1, 1); return m;
  }
  private tube(g: THREE.Group, a: V3, b: V3, r: number, color: string, opacity = 1): void {
    const l = dist(a, b); if (l < 1) return;
    const live = g === this.moving, m = this.part(g, live ? this.rod : new THREE.CapsuleGeometry(r / 1000, l / 1000, 4, 12), this.mat(color, opacity));
    if (live) m.scale.set(r / 1000, l / 1000, r / 1000);
    m.position.copy(toThree(mul(add(a, b), 0.5))); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), toThree(unit(sub(b, a)), 1));
  }
  /** Geräte sehen hier aus wie in der 3D-Ansicht des Plans (dort mm und z hoch) */
  private bodies: { dispose(): void }[] = [];
  private device(d: Survey["devices"][number], p: V3, w: number, depth: number): number {
    const b = buildDevice({ kind: d.kind, w, d: depth }), m = new THREE.Group(); this.bodies.push(b);
    b.group.rotation.x = -Math.PI / 2; b.group.scale.setScalar(0.001);
    m.add(b.group); m.position.copy(toThree(p)); m.rotation.y = d.surf.kind === "wand" ? Math.atan2(d.surf.n.y, d.surf.n.x) + Math.PI / 2 : 0; this.fixed.add(m);
    return b.height;
  }
  /** Bündel entlang einer Strecke; sitzt auf der Fläche auf */
  private bundle(g: THREE.Group, a: V3, b: V3, surf: Surface, along: Along | null, opacity = 1): void {
    const dir = unit(sub(b, a)); let side = cross(surf.n, dir); if (Math.hypot(side.x, side.y, side.z) < 0.1) side = cross(dir, Math.abs(dir.z) > 0.9 ? v3(1, 0, 0) : UP);
    const lift = 22;
    for (const l of lanes(along)) { const o = add(mul(side, l.off), surf.n, lift); this.tube(g, add(a, o), add(b, o), l.r, l.color, opacity); }
    if (along?.duct) {
      // Kabelkanal liegt dahinter, durchscheinend
      const L = dist(a, b) / 1000; if (L < 0.001) return;
      const m = this.part(g, this.cube, this.mat(bright(MEDIUM.kabel.color), 0.32)); m.scale.set(0.13, L, 0.05);
      const X = toThree(side, 1), Y = toThree(dir, 1);
      m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, new THREE.Vector3().crossVectors(X, Y)));
      m.position.copy(toThree(add(add(mul(add(a, b), 0.5), side, 17), surf.n, 25)));
    }
  }
  /** Bekannte Wände, Türen und geplante Leitungen aus dem Grundriss: feine Linien im Kamerabild */
  private known = new THREE.Group();
  private marks: Label[] = [];
  /** Wände als durchscheinende Flächen; was dahinter liegt, verdecken sie */
  private faces = new THREE.Group();
  private veil = new THREE.MeshBasicMaterial({ color: "#6fb1ff", transparent: true, opacity: 0.26, depthWrite: false });
  private glow = new THREE.MeshBasicMaterial({ color: "#ff9f2e", transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide });
  private grid = new THREE.LineBasicMaterial({ color: "#dcecff", transparent: true, opacity: 0.55, depthWrite: false });
  private block = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  showWalls(on: boolean): void { this.faces.visible = on; }
  private face(e: Face): void {
    // Fläche in Metern: x an der Wand entlang, y hoch, Türen und Fenster ausgespart
    const L = dist(e.a, e.b) / 1000, H = ((e.top ?? e.a.z + 2500) - e.a.z) / 1000; if (L < 0.02 || H < 0.02) return;
    const s = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(L, 0), new THREE.Vector2(L, H), new THREE.Vector2(0, H)]), E = 0.002;
    const gaps = e.open.map((o) => ({ x0: Math.max(E, o.x0 / 1000), x1: Math.min(L - E, o.x1 / 1000), y0: Math.max(E, (o.z0 - e.a.z) / 1000), y1: Math.min(H - E, (o.z1 - e.a.z) / 1000) })).filter((o) => o.x1 > o.x0 && o.y1 > o.y0);
    for (const o of gaps) s.holes.push(new THREE.Path([new THREE.Vector2(o.x0, o.y0), new THREE.Vector2(o.x0, o.y1), new THREE.Vector2(o.x1, o.y1), new THREE.Vector2(o.x1, o.y0)]));
    const g = new THREE.Group(), geo = new THREE.ShapeGeometry(s), hide = new THREE.Mesh(geo, this.block), veil = new THREE.Mesh(geo, this.veil); hide.renderOrder = -2; this.veil.side = THREE.DoubleSide;
    // Raster von einem Meter: So sieht man, ob die Fläche wirklich auf der Wand liegt
    const pts: THREE.Vector3[] = [], cut = (at: number, len: number, up: boolean) => { let from = 0; const B = gaps.filter((o) => (up ? at > o.x0 && at < o.x1 : at > o.y0 && at < o.y1)).map((o) => (up ? [o.y0, o.y1] : [o.x0, o.x1])).sort((a, b) => a[0] - b[0]); for (const [p, q] of [...B, [len, len]]) { if (p > from) pts.push(up ? new THREE.Vector3(at, from, 0) : new THREE.Vector3(from, at, 0), up ? new THREE.Vector3(at, p, 0) : new THREE.Vector3(p, at, 0)); from = Math.max(from, q); } };
    for (let x = 1; x < L; x++) cut(x, H, true); for (let y = 1; y < H; y++) cut(y, L, false);
    for (const o of gaps) pts.push(...[[o.x0, o.y0], [o.x0, o.y1], [o.x0, o.y1], [o.x1, o.y1], [o.x1, o.y1], [o.x1, o.y0], [o.x1, o.y0], [o.x0, o.y0]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
    g.add(hide, veil, new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), this.grid));
    const X = toThree(unit(sub(e.b, e.a)), 1), Y = toThree(UP, 1); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, new THREE.Vector3().crossVectors(X, Y))); g.position.copy(toThree(e.a));
    this.faces.add(g);
  }
  site(edges: Face[], lines: { pts: V3[]; color: string }[], marks: Label[], levels: SiteLevel[] = []): void {
    this.known.clear(); this.faces.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose(); }); this.faces.clear(); this.root.add(this.known, this.faces);
    edges.forEach((e) => this.face(e));
    // Ebenen des Plans als farbiger Strich rundum, beschriftet an den zwei längsten Wänden
    const long = [...edges].sort((a, b) => dist(b.a, b.b) - dist(a.a, a.b)).slice(0, 2);
    this.marks = [...marks, ...levels.flatMap((l) => long.filter((e) => e.top === null || l.z <= e.top).map((e) => ({ p: { ...mul(add(e.a, e.b), 0.5), z: l.z }, text: `${l.name} · ${fmt(l.z - e.a.z)}`, cls: "au-level" })))];
    const rod = (a: V3, b: V3, r: number, color: string, o: number) => { const l = dist(a, b); if (l < 1) return; const m = new THREE.Mesh(this.rod, this.mat(color, o)); m.scale.set(r / 1000, l / 1000, r / 1000); m.position.copy(toThree(mul(add(a, b), 0.5))); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), toThree(unit(sub(b, a)), 1)); this.known.add(m); };
    for (const e of edges) {
      const up = (p: V3, z: number) => ({ ...p, z }), t = e.top ?? e.a.z + 600;
      rod(e.a, e.b, 7, "#ffd166", 0.85); if (e.top !== null) rod(up(e.a, t), up(e.b, t), 5, "#ffd166", 0.5);
      rod(e.a, up(e.a, t), 5, "#ffd166", 0.6); rod(e.b, up(e.b, t), 5, "#ffd166", 0.6);
    }
    for (const l of levels) for (const e of edges) if (e.top === null || l.z <= e.top) rod(add({ ...e.a, z: l.z }, e.n, 4), add({ ...e.b, z: l.z }, e.n, 4), 5, l.color, 0.9);
    for (const l of lines) l.pts.forEach((p, i) => i && rod(l.pts[i - 1], p, 11, bright(l.color), 0.45));
  }
  /** here = Raum, in dem gerade gemessen wird; alles andere liegt hinter der Wand und wird blass */
  draw(s: Survey, here: string | null = null): void {
    this.clear(this.fixed); this.bodies.forEach((b) => b.dispose()); this.bodies = []; this.tagHost.replaceChildren(); this.tags = [];
    const tag = (l: Label) => { const el = document.createElement("span"); el.className = `au-tag ${l.cls}`; el.textContent = l.text; this.tagHost.append(el); this.tags.push({ el, p: l.p }); };
    this.marks.forEach(tag);
    for (const r of s.runs) r.legs.forEach((l, i) => {
      const near = !here || r.room === here;
      const a = i ? r.legs[i - 1].to : r.start;
      this.bundle(this.fixed, a, l.to, l.surf, s.along, near ? 1 : 0.16);
      if (!l.through && near) tag({ p: mul(add(a, l.to), 0.5), text: fmt(legLength(r, i)), cls: l.typed ? "au-len au-typed" : "au-len" });
    });
    for (const g of runGrips(s, here)) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 10), this.mat("#ffffff")); m.position.copy(toThree(g.p)); this.fixed.add(m); }
    this.drawShapes(s, here, tag);
    for (const h of s.holes) {
      if (here && h.room !== here && h.toRoom !== here && !(here === "neu" && !h.toRoom)) continue;
      const inside = here !== null && h.toRoom === here, at = inside ? farSide(h, h.thickness) : h.p, n = inside ? farSurf(h).n : h.surf.n;
      const m = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 10, 28), this.mat("#ff5a4f"));
      m.position.copy(toThree(add(at, n, 12))); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), toThree(n, 1)); this.fixed.add(m);
      tag({ p: at, text: `Loch ${h.n}`, cls: "au-hole" });
    }
    for (const d of s.devices) {
      if (here && d.room !== here) continue;
      // das Außengerät steht schon da und ist im Kamerabild zu sehen
      const ph = PLACEHOLDER_DEVICE_MM[d.kind], c = d.surf.kind === "wand" ? add(d.p, d.surf.n, ph.h / 2) : d.p, hh = d.kind === "aussengeraet" ? 0 : this.device(d, c, ph.w, ph.h);
      tag({ p: d.kind === "aussengeraet" ? add(d.p, UP, 130) : add(c, UP, hh + 60), text: `${d.label} · ${DEVICE_KIND[d.kind].label.replace(/ \(.*/, "")}`, cls: "au-dev" });
    }
  }
  /** diese Wand leuchtet: Sie soll nachgemessen werden */
  focus: { id: string; wall: number } | null = null;
  focusText = "";
  /** Raumkanten; `extra` = laufende Kanten beim Aufnehmen */
  private drawShapes(s: Survey, here: string | null, tag: (l: Label) => void): void {
    for (const x of s.shapes ?? []) {
      if (here && x.room !== here) continue;
      const n = x.pts.length, up = (p: V3) => add(p, UP, x.height ?? 0);
      x.pts.forEach((p, i) => {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.04, 16, 12), this.mat("#3ddc84")); m.position.copy(toThree(p)); this.fixed.add(m);
        if (x.height) this.tube(this.fixed, p, up(p), 8, "#ffd166", 0.8);
        if (i === n - 1 && x.open) return;
        const q = x.pts[(i + 1) % n]; this.tube(this.fixed, p, q, 10, "#ffd166"); if (x.height) this.tube(this.fixed, up(p), up(q), 8, "#ffd166", 0.8);
        const hot = this.focus?.id === x.id && this.focus.wall === i;
        if (hot) {
          const L = dist(p, q) / 1000, H = (x.height ?? 2500) / 1000, m = new THREE.Mesh(new THREE.PlaneGeometry(L, H), this.glow), X = toThree(unit(sub(q, p)), 1), Y = toThree(UP, 1);
          m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, new THREE.Vector3().crossVectors(X, Y))); m.position.copy(toThree(add(mul(add(p, q), 0.5), UP, H * 500))); m.renderOrder = -1; this.fixed.add(m);
          this.tube(this.fixed, p, q, 22, "#ff9f2e"); tag({ p: add(mul(add(p, q), 0.5), UP, 900), text: this.focusText ? `Wand ${i + 1}: ${this.focusText}` : `Wand ${i + 1}`, cls: "au-dev au-hot" });
        } else tag({ p: mul(add(p, q), 0.5), text: `${n > 2 && !x.open ? `Wand ${i + 1} · ` : ""}${fmt(dist(p, q))}`, cls: x.cam?.truth.walls.some((w) => w.i === i) ? "au-len au-typed" : "au-len" });
        for (const o of x.openings ?? []) if (o.wall === i) {
          const u = unit(sub(q, p)), c = (a: number, z: number) => add(add(p, u, a), UP, z), A = c(o.x0, o.z0), B = c(o.x1, o.z0), C = c(o.x1, o.z1), D = c(o.x0, o.z1);
          for (const [a, b] of [[A, B], [B, C], [C, D], [D, A]]) this.tube(this.fixed, a, b, 9, "#5fd0ff");
          tag({ p: c((o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2), text: `${o.kind === "door" ? "Tür" : "Fenster"} ${fmt(o.x1 - o.x0)}`, cls: "au-dev" });
        }
      });
    }
  }
  drawLive(l: Live | null, along: Along | null, edges: [V3, V3][] = []): void {
    this.used = 0;
    for (const [a, b] of edges) this.tube(this.moving, a, b, 9, "#ffd166");
    // erlaubte Richtung als dünne gelbe Linie
    if (l?.heading.lock) this.tube(this.moving, l.from, add(l.from, l.heading.lock, 5000), 3, "#ffd166", 0.55);
    if (l?.to) { this.bundle(this.moving, l.from, l.to, l.heading.surf, along, 0.7); this.tube(this.moving, l.from, l.to, 5, "#ffd166"); }
    for (let i = this.used; i < this.spare.length; i++) this.spare[i].visible = false;
  }
  /** Wo im Bild liegt der Punkt? null = hinter der Kamera */
  spot(t: V3, cam: THREE.Camera, w: number, h: number): { x: number; y: number } | null {
    this.root.updateWorldMatrix(true, false); const p = toThree(t).applyMatrix4(this.root.matrixWorld).applyMatrix4(cam.matrixWorldInverse); if (p.z > -0.15) return null;
    p.applyMatrix4(cam.projectionMatrix); return { x: ((p.x + 1) / 2) * w, y: ((1 - p.y) / 2) * h };
  }
  /** Beschriftungen an ihre Stelle im Bild rücken */
  place(cam: THREE.Camera, w: number, h: number): void {
    const p = new THREE.Vector3(), used: { x: number; y: number }[] = [];
    this.root.updateWorldMatrix(true, false);
    for (const t of this.tags) {
      p.copy(toThree(t.p)).applyMatrix4(this.root.matrixWorld).applyMatrix4(cam.matrixWorldInverse);
      const front = p.z < -0.15; p.applyMatrix4(cam.projectionMatrix);
      const x = ((p.x + 1) / 2) * w; let y = ((1 - p.y) / 2) * h;
      const show = front && x > -20 && x < w + 20 && y > 60 && y < h - 130;
      if (show) { while (used.some((u) => Math.abs(u.x - x) < 74 && Math.abs(u.y - y) < 20)) y += 21; used.push({ x, y }); }
      if (t.el.hidden === show) t.el.hidden = !show;
      if (show) t.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
    }
  }
  dispose(): void { this.clear(this.fixed); this.bodies.forEach((b) => b.dispose()); this.clear(this.moving); this.site([], [], []); for (const m of [this.veil, this.glow, this.grid, this.block]) m.dispose(); this.rod.dispose(); this.cube.dispose(); this.mats.forEach((m) => m.dispose()); this.mats.clear(); this.spare = []; }
}
