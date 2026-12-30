/** 3D-Ansicht der Gebäudeplanung: gezeichnet wird nur, wenn sich etwas ändert; je Geschoss wird nur neu gebaut, was sich geändert hat */
import { Pace } from "../pace";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { sunPosition } from "../kuehllast/calc";
import { unpackTriangles } from "../ownPartMesh";
import type { Point } from "../viewport";
import { buildGround, buildLines, buildStorey, hitAt, setDoor, type Built, type Hit, special } from "./build3d";
import { CATALOG, colorsOf, defOf, figure, opsOf, shapeKey, type Body, partVersion } from "./catalog";
import { hilly, itemBase, lift, terrainZ, isStair, itemWorld, level, onWall, stair } from "./geo";
import { geometryOf, lite, materialOf, surface, type Geo } from "./mesh";
import { elevation, storeyOf, type House, type Item } from "./model";
import { Flow3 } from "./flow3d";
import type { Crowd } from "./people";

export type ShowMode = "haus" | "offen" | "schnitt";
export interface ViewState { active: string; mode: ShowMode; sel: ReadonlySet<string>; bad: ReadonlySet<string>; lines: boolean; month: number; hour: number }
export interface Pick3 { point: THREE.Vector3; hit: Hit | null; item: string | null }
interface PersonMesh { group: THREE.Group; limbs: { part: Body["part"]; g: THREE.Group }[]; key: string }

const geoCache = new Map<string, Geo>();
function itemGeo(h: House, it: Item): Geo {
  const k = shapeKey(it); let g = geoCache.get(k);
  if (!g) { const own = it.def.startsWith("part:") ? partGeo(h, it) : null; g = own ?? geometryOf(opsOf(h, it)); if (geoCache.size > 600) { const [a, b] = geoCache.entries().next().value!; b.forEach((x) => x.dispose()); geoCache.delete(a); } geoCache.set(k, g); }
  return g;
}
function partGeo(h: House, it: Item): Geo | null {
  const p = h.parts.find((x) => `part:${x.id}` === it.def); if (!p) return null;
  const g = new THREE.BufferGeometry(), pos = unpackTriangles(p.tri).slice(); for (let i = 0; i < pos.length; i += 3) { pos[i] *= it.w / p.w; pos[i + 1] *= it.d / p.d; pos[i + 2] *= it.h / p.h; }
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.computeVertexNormals(); const c = new THREE.Color(it.c?.[0] || p.cols?.[0]?.[1] || "#a9b0b6"), col = new Float32Array(pos.length); let run = 1; for (let i = 0; i < pos.length; i += 3) { if (!it.c?.[0] && p.cols?.[run] && i >= p.cols[run][0] * 9) c.set(p.cols[run++][1]); c.toArray(col, i); } g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.computeBoundingSphere(); g.computeBoundingBox(); return new Map([["matt", g]]);
}

const BLOB = new THREE.CircleGeometry(1, 24), blobMat = new THREE.MeshBasicMaterial({ color: "#101418", transparent: true, opacity: 0.22, depthWrite: false });

export class View3 {
  readonly renderer: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(45, 1, 60, 400000); readonly controls: OrbitControls;
  private storeys = new Map<string, { key: string; b: Built; items: THREE.Group; itemKey: string }>(); private ground: THREE.Group | null = null; private groundKey = ""; private sunKey = ""; private lines: THREE.Group | null = null; private lineKey = "";
  private sun = new THREE.DirectionalLight("#fff4e2", 2.6); private hemi = new THREE.HemisphereLight("#eef5fb", "#c4c0b8", 1.2); private lamps: THREE.PointLight[] = []; private marks = new THREE.Group(); private sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, toneMapped: false, uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() } }, vertexShader: "varying vec3 v; void main(){ v=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }", fragmentShader: "varying vec3 v; uniform vec3 a; uniform vec3 b; void main(){ float t=pow(clamp(normalize(v).z*1.25,0.0,1.0),0.6); gl_FragColor=linearToOutputTexel(vec4(mix(b,a,t),1.0)); }" })); private people = new Map<string, PersonMesh>(); private ghost: THREE.Group | null = null;
  private h: House | null = null; private s: ViewState | null = null; private dirty = true; private raf = 0; private last = 0; private pace = new Pace(); private ray = new THREE.Raycaster(); private fly: { t: number; p0: THREE.Vector3; p1: THREE.Vector3; q0: THREE.Vector3; q1: THREE.Vector3 } | null = null;
  readonly flow = new Flow3();
  walk: { x: number; y: number; z: number; yaw: number; pitch: number; keys: Set<string>; joy: Point; storey: string } | null = null;
  /** Dauer der letzten Bilder in ms */ frames: number[] = []; visible = true; onWalk: (storey: string) => void = () => {}; onFrame: () => void = () => {};
  constructor(private host: HTMLElement, readonly crowd: Crowd) {
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" }));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.02; r.setPixelRatio(this.pace.ratio);
    r.domElement.className = "gb-gl"; r.domElement.setAttribute("aria-label", "3D-Ansicht vom Gebäude"); host.append(r.domElement);
    const pm = new THREE.PMREMGenerator(r); this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; this.scene.environmentIntensity = 0.42; pm.dispose();
    this.scene.add(this.flow.group); this.camera.up.set(0, 0, 1); this.camera.position.set(14000, -17000, 13000);
    this.sun.castShadow = true; this.sun.shadow.mapSize.setScalar(lite ? 1024 : 2048); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 40; this.sky.renderOrder = -10; this.sky.frustumCulled = false; this.sky.onBeforeRender = (_r, _s, cam) => { this.sky.position.copy(cam.position); }; this.sky.scale.setScalar(5000); this.scene.fog = new THREE.Fog("#dfeaf0", 60000, 230000); this.scene.add(this.sky, this.sun, this.sun.target, this.hemi, this.marks);
    const c = (this.controls = new OrbitControls(this.camera, r.domElement)); c.enableDamping = true; c.dampingFactor = 0.12; c.maxPolarAngle = Math.PI * 0.497; c.minDistance = 900; c.maxDistance = 150000; c.zoomToCursor = true; c.screenSpacePanning = false; c.addEventListener("change", () => this.need());
    new ResizeObserver(() => this.resize()).observe(host); this.resize();
    r.domElement.addEventListener("webglcontextlost", (e) => e.preventDefault()); r.domElement.addEventListener("webglcontextrestored", () => { r.shadowMap.needsUpdate = true; this.need(); });
  }
  /** ruht, solange ein Foto entsteht */ paused = false;
  stage() { return { sun: this.sun, hemi: this.hemi, sky: this.sky, marks: this.marks, lamps: this.lamps }; }
  persons(): THREE.Object3D[] { return [...this.people.values()].map((x) => x.group); }
  /** Handy: für ein Foto werfen Personen echte Schatten, sonst nur den runden Fleck */
  photoShadows(on: boolean): void { if (lite) for (const p of this.people.values()) p.group.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; if (o.material === blobMat) o.visible = !on; else o.castShadow = on; }); }
  /** alles, was im Freien im Weg stehen kann */
  solids(): THREE.Object3D[] { return [...this.storeys.values()].filter((x) => x.items.visible).map((x) => x.items); }
  /** Licht und Größe nach einem Foto wieder herstellen */
  relight(): void { this.sunKey = ""; this.resize(); }
  need(): void { this.dirty = true; if (this.paused) return; if (!this.raf && this.visible) { this.last = performance.now(); this.raf = requestAnimationFrame(this.loop); } }
  show(on: boolean): void { this.visible = on; if (on) { this.resize(); this.need(); } else { cancelAnimationFrame(this.raf); this.raf = 0; } }
  resize(): void { const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.need(); }
  private loop = (now: number): void => {
    this.raf = 0; if (this.paused) return; const raw = now - this.last, dt = Math.min(0.08, Math.max(0, raw / 1000)); this.last = now; let go = false;
    if (this.fly || this.walk) this.camAt = now;
    if (this.fly) { const f = this.fly; f.t = Math.min(1, f.t + dt / 0.55); const k = 1 - (1 - f.t) ** 3; this.camera.position.lerpVectors(f.p0, f.p1, k); this.controls.target.lerpVectors(f.q0, f.q1, k); if (f.t >= 1) this.fly = null; go = this.dirty = true; }
    if (this.walk) { if (this.stepWalk(dt)) this.dirty = true; if (this.walk.keys.size || this.walk.joy.x || this.walk.joy.y) go = true; } else if (this.controls.update(dt)) { go = this.dirty = true; this.camAt = now; }
    if (this.crowd.step(dt)) go = this.dirty = true;
    if (this.flow.step(dt)) go = this.dirty = true;
    if (this.placePeople(dt)) go = this.dirty = true;
    if (this.dirty) {
      this.dirty = false; if (go && this.going && raw > 0 && raw < 500) { this.frames.push(raw); if (this.frames.length > 240) this.frames.shift(); const calm = now - this.camAt > 500; if (!calm) this.pace.note(raw); else if (this.calm > 0.85 && (this.lag = raw > 90 ? this.lag + 1 : 0) > 8) { this.calm = this.calm > 1 ? 1 : 0.85; this.lag = 0; } const want = calm ? Math.min(this.pace.max, Math.max(this.pace.ratio, this.calm)) : this.pace.ratio; if (this.renderer.getPixelRatio() !== want) this.renderer.setPixelRatio(want); } this.fitClip(); this.renderer.render(this.scene, this.camera); this.onFrame();
    }
    this.going = go; if (go) this.need(); else if (this.pace.ratio < this.pace.max && !this.walk) { this.sharpen(); }
  };
  private sharpTimer = 0;
  /** lief schon beim vorigen Bild eine Bewegung? Nur dann sagt der Abstand etwas über das Tempo. */ private going = false;
  /** Kamera steht, nur Personen laufen: feiner zeichnen als beim Drehen (`lag` zählt zu langsame Bilder) */
  private camAt = 0; private calm = 1.5; private lag = 0;
  /** steht das Bild, wird es wieder ganz scharf */
  private sharpen(): void { clearTimeout(this.sharpTimer); this.sharpTimer = window.setTimeout(() => { if (this.raf || !this.visible || this.paused) return; this.renderer.setPixelRatio(this.pace.max); this.renderer.setSize(this.host.clientWidth, this.host.clientHeight, false); this.renderer.render(this.scene, this.camera); this.renderer.domElement.dataset.sharp = "1"; const back = () => { this.controls.removeEventListener("start", back); this.renderer.setPixelRatio(this.pace.ratio); this.need(); }; this.controls.addEventListener("start", back); }, lite ? 300 : 220); }
  private fitClip(): void { if (this.walk) { this.camera.near = 60; this.camera.far = 320000; } else { const d = this.camera.position.distanceTo(this.controls.target); this.camera.near = Math.max(40, d / 120); this.camera.far = d * 4 + 320000; } const fog = this.scene.fog as THREE.Fog | null, away = this.walk ? 0 : this.camera.position.distanceTo(this.controls.target); if (fog) { fog.near = 60000 + away * 1.3; fog.far = 230000 + away * 3; } this.camera.updateProjectionMatrix(); }

  /* ---------- Gebäude ---------- */
  /** `only`: beim Ziehen einer Wand vorerst nur dieses Geschoss neu bauen, die anderen folgen beim Loslassen */
  update(h: House, s: ViewState, only?: string): void {
    this.h = h; const old = this.s; this.s = s; const ai = h.storeys.findIndex((x) => x.id === s.active), ids = new Set(h.storeys.map((x) => x.id)); let changed = !old || old.mode !== s.mode || old.active !== s.active || old.lines !== s.lines;
    for (const [id, x] of this.storeys) if (!ids.has(id)) { this.drop(x); this.storeys.delete(id); changed = true; }
    const parts = h.parts.map((p) => p.id + partVersion(p.id)).join();
    const g0 = h.storeys.findIndex((x) => x.id === h.ground), tall = h.storeys.length > 14;
    h.storeys.forEach((st, i) => {
      if (only && st.id !== only && this.storeys.has(st.id)) return;
      const cut = s.mode === "schnitt" && i === ai ? 1150 : Infinity, wIds = new Set(h.walls.filter((w) => w.storey === st.id).map((w) => w.id)), near = h.storeys.slice(Math.max(0, i - 1), i + 2).map((x) => x.id);
      const key = JSON.stringify([cut === Infinity ? 0 : cut, h.storeys.slice(Math.max(0, i - 1), i + 2), elevation(h, st.id), h.ground, h.terrain, i === g0 && hilly(h) ? [h.slope, h.spots] : 0, h.walls.filter((w) => near.includes(w.storey)), h.openings.filter((o) => wIds.has(o.wall)), h.rooms.filter((r) => r.storey === st.id), h.roofs.filter((r) => r.storey === st.id), h.zones.filter((z) => z.storey === st.id), h.items.filter((x) => near.includes(x.storey) && (isStair(x.def) || x.def.startsWith("aufzug"))), h.ext, h.int, h.floor, h.ceil]);
      let x = this.storeys.get(st.id);
      if (!x || x.key !== key) { const items = x?.items ?? new THREE.Group(); if (x) { this.scene.remove(x.b.group); x.b.dispose(); } const b = buildStorey(h, st.id, cut); x = { key, b, items, itemKey: x?.itemKey ?? "" }; this.storeys.set(st.id, x); this.scene.add(b.group, items); changed = true; }
      const its = h.items.filter((q) => q.storey === st.id && !defOf(h, q.def).person), ik = JSON.stringify([its, elevation(h, st.id), parts, i === g0 && hilly(h) ? [h.terrain, h.slope, h.spots, h.walls.filter((w) => w.storey === st.id)] : 0]);
      if (x.itemKey !== ik) { x.itemKey = ik; this.fillItems(h, x.items, its, elevation(h, st.id)); changed = true; }
      const on = s.mode === "haus" || i <= ai; x.b.group.visible = on; /* Hochhaus: Möbel nur in der Nähe des gewählten Geschosses, sonst wird es zäh */ x.items.visible = on && (!tall || Math.abs(i - ai) < 4 || i === g0); x.b.roof.visible = s.mode === "haus"; x.b.cap.visible = s.mode === "haus" ? i === h.storeys.length - 1 : i === ai; x.b.ceil.visible = s.mode === "haus" || i < ai;
    });
    const gk = JSON.stringify([h.terrain, h.slope, h.spots, h.lawn, h.walls.filter((w) => w.storey === h.ground), h.zones, h.ground, h.items.length]);
    if (gk !== this.groundKey && !only) { this.groundKey = gk; if (this.ground) { this.scene.remove(this.ground); this.ground.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose()); } this.ground = buildGround(h); this.scene.add(this.ground); changed = true; }
    this.ground!.visible = s.mode === "haus" || ai >= h.storeys.findIndex((x) => x.id === h.ground);
    const lk = JSON.stringify(h.lines); if (lk !== this.lineKey) { this.lineKey = lk; if (this.lines) { this.scene.remove(this.lines); this.lines.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose()); } this.lines = buildLines(h); this.scene.add(this.lines); changed = true; } this.lines!.visible = s.lines;
    this.syncPeople(h); const sk = [s.month, s.hour, h.north, h.lat].join(); if (changed || !old || old.mode !== s.mode || sk !== this.sunKey) { this.sunKey = sk; this.light(h, s); }
    this.mark(h, s); this.need();
  }
  private drop(x: { b: Built; items: THREE.Group }): void { this.scene.remove(x.b.group, x.items); x.b.dispose(); }
  private fillItems(h: House, to: THREE.Group, its: Item[], z: number): void {
    for (const c of to.children) (c as THREE.InstancedMesh).dispose?.(); to.clear();
    const by = new Map<string, Item[]>(); for (const i of its) { const k = shapeKey(i); by.set(k, [...(by.get(k) ?? []), i]); }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 0, 1), one = new THREE.Vector3(1, 1, 1);
    for (const l of by.values()) for (const [cls, g] of itemGeo(h, l[0])) { const mesh = new THREE.InstancedMesh(g, cls === "muster" ? surface(l[0].mat ?? defOf(h, l[0].def).mat ?? "teppich:natur") : materialOf(cls), l.length); l.forEach((it, i) => mesh.setMatrixAt(i, m.compose(new THREE.Vector3(it.x, it.y, z + it.z + lift(h, it) + (cls === "muster" ? 2 : 0)), q.setFromAxisAngle(up, (it.rot * Math.PI) / 180), one))); mesh.castShadow = cls !== "glas" && cls !== "muster"; mesh.receiveShadow = cls !== "glas"; mesh.userData = { items: l.map((x) => x.id) }; mesh.computeBoundingSphere(); to.add(mesh); }
  }
  /** Sonne nach Nordrichtung, Monat und Uhrzeit (Sonnenzeit) */
  private light(h: House, s: ViewState): void {
    const { altitude, azimuth } = sunPosition(h.lat, Math.round((s.month - 0.5) * 30.4), s.hour), a = Math.max(altitude, 4) * (Math.PI / 180), dir = ((180 + azimuth + h.north) * Math.PI) / 180, day = Math.max(0, Math.min(1, (altitude + 4) / 14));
    const c = this.ground?.userData.center as Point | undefined, tall = Math.max(0, ...h.storeys.map((x) => elevation(h, x.id) + x.h)), R = Math.min(70000, Math.max(11000, Math.min(26000, ((this.ground?.userData.radius as number) ?? 22000) * 0.62), tall * 0.75)), far = Math.max(60000, R * 2.2), t = this.sun.target.position.set(c?.x ?? 0, c?.y ?? 0, tall > 20000 ? tall / 2 : 0);
    this.sun.position.set(t.x + Math.sin(dir) * Math.cos(a) * far, t.y + Math.cos(dir) * Math.cos(a) * far, t.z + Math.sin(a) * far); this.sun.intensity = 3 * day; this.sun.color.set(altitude < 12 ? "#ffcf9e" : "#fff4e2"); const sc = this.sun.shadow.camera; sc.left = sc.bottom = -R; sc.right = sc.top = R; sc.near = 1000; sc.far = far * 2.2; sc.updateProjectionMatrix();
    this.hemi.intensity = 0.25 + 1.15 * day; this.scene.environmentIntensity = 0.14 + 0.3 * day; materialOf("licht").emissiveIntensity = day > 0.6 ? 0.55 : 2.2; this.renderer.toneMappingExposure = day > 0.6 ? 1.02 : 1.15; this.host.dataset.day = day > 0.6 ? "tag" : day > 0.1 ? "abend" : "nacht";
    // abends leuchten die Fenster warm
    const warm = Math.max(0, 1 - day / 0.35); for (const g of [materialOf("glas"), special("@glas") as THREE.MeshStandardMaterial]) { g.emissive.set("#ffb763"); g.emissiveIntensity = s.mode === "haus" ? 0.85 * warm : 0.18 * warm; g.opacity = 0.3 + (s.mode === "haus" ? 0.4 * warm : 0); }
    this.tint(day, altitude);
    for (const l of this.lamps) this.scene.remove(l); this.lamps = [];
    if (day < 0.6) { const L = h.items.filter((i) => defOf(h, i.def).cat === "licht" || defOf(h, i.def).edev === "langfeld"), pick = L.sort((p, q) => Number(q.storey === s.active) - Number(p.storey === s.active)).slice(0, 8); for (const i of pick) { const p = new THREE.PointLight("#ffdca6", 5.5e6, 9000, 2); p.position.set(i.x, i.y, elevation(h, i.storey) + i.z + (defOf(h, i.def).mount === "decke" ? -80 : i.h * 0.8)); this.lamps.push(p); this.scene.add(p); } }
    this.renderer.shadowMap.needsUpdate = true; this.sun.shadow.needsUpdate = true;
  }
  /** Himmel nach Tageszeit; im gemeinsamen Raum leicht grün, als Betreiber leicht rötlich */
  private tint(day: number, altitude: number): void {
    const u = (this.sky.material as THREE.ShaderMaterial).uniforms, set = (a: string, b: string) => { u.a.value.set(a); u.b.value.set(b); (this.scene.fog as THREE.Fog).color.set(b); }, c = document.body.classList;
    if (c.contains("live-operator")) set("#2a1c1d", "#4a3133"); else if (c.contains("live-on")) set("#1d2b24", "#3b5a4a"); else if (day < 0.12) set("#0b1424", "#25344a"); else if (altitude < 12) set("#5f86b3", "#f3c9a2"); else set("#6fa8dc", "#e3eef4");
  }
  retint(): void { if (this.h && this.s) { this.light(this.h, this.s); this.need(); } }
  private mark(h: House, s: ViewState): void {
    this.marks.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose(); }); this.marks.clear();
    const box = (it: Item, color: string) => { const g = new THREE.EdgesGeometry(new THREE.BoxGeometry(it.w + 30, it.d + 30, it.h + 30)), l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true })); const w = this.crowd.walkers.get(it.id); l.position.set(w?.x ?? it.x, w?.y ?? it.y, (w?.z ?? itemBase(h, it)) + it.h / 2); l.rotation.z = ((w?.rot ?? it.rot) * Math.PI) / 180; l.renderOrder = 9; l.userData.item = it.id; this.marks.add(l); };
    for (const it of h.items) if (s.sel.has(it.id)) box(it, "#36a3ff"); else if (s.bad.has(it.id)) box(it, "#ff4b3e");
    for (const w of h.walls) if (s.sel.has(w.id)) { const H = w.h ?? storeyOf(h, w.storey).h, a = onWall(w, 0), b = onWall(w, Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y)), m = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(b.x - a.x, b.y - a.y) + 12, w.t + 24, H + 12), new THREE.MeshBasicMaterial({ color: "#36a3ff", transparent: true, opacity: 0.22, depthWrite: false })); m.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, elevation(h, w.storey) + H / 2); m.rotation.z = Math.atan2(b.y - a.y, b.x - a.x); this.marks.add(m); }
    for (const [ids, color] of [[s.sel, "#36a3ff"], [s.bad, "#ff4b3e"]] as const) for (const o of h.openings) { if (!ids.has(o.id)) continue; const w = h.walls.find((x) => x.id === o.wall); if (!w) continue; const p = onWall(w, o.s), l = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(o.w + 60, w.t + 80, o.h + 60)), new THREE.LineBasicMaterial({ color, depthTest: false })); l.position.set(p.x, p.y, elevation(h, w.storey) + o.sill + o.h / 2); l.rotation.z = Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x); l.renderOrder = 9; this.marks.add(l); }
  }
  /** Vorschau beim Einsetzen */
  preview(it: Item | null, bad = false): void {
    if (this.ghost) { this.scene.remove(this.ghost); this.ghost = null; } if (it && this.h) { const g = new THREE.Group(); for (const [, x] of itemGeo(this.h, it)) g.add(new THREE.Mesh(x, new THREE.MeshStandardMaterial({ color: bad ? "#ff5a4d" : "#5fb8ff", transparent: true, opacity: 0.62, depthWrite: false }))); g.position.set(it.x, it.y, itemBase(this.h, it)); g.rotation.z = (it.rot * Math.PI) / 180; this.scene.add(g); this.ghost = g; } this.need();
  }

  /* ---------- Personen und Türen ---------- */
  private syncPeople(h: House): void {
    this.crowd.sync(h); const P = h.items.filter((i) => defOf(h, i.def).person), ids = new Set(P.map((p) => p.id));
    for (const [id, m] of this.people) if (!ids.has(id)) { this.scene.remove(m.group); this.people.delete(id); }
    for (const it of P) { const key = shapeKey(it); let m = this.people.get(it.id); if (m?.key === key) continue; if (m) this.scene.remove(m.group); const d = CATALOG.get(it.def)!, g = new THREE.Group(); m = { group: g, limbs: [], key }; for (const b of figure(d.person!, it.h, colorsOf(d, it))) { const l = new THREE.Group(); l.position.set(b.x, 0, b.z); for (const [cls, x] of geometryOf(b.ops)) { const q = new THREE.Mesh(x, materialOf(cls)); q.castShadow = !lite; q.userData.items = [it.id]; l.add(q); } g.add(l); m.limbs.push({ part: b.part, g: l }); } if (lite) { const o = new THREE.Mesh(BLOB, blobMat); o.position.z = 14; o.scale.setScalar(it.h * 0.17); o.raycast = () => {}; g.add(o); } this.people.set(it.id, m); this.scene.add(g); }
  }
  private placePeople(dt: number): boolean {
    const h = this.h, s = this.s; if (!h || !s) return false; let busy = false, moved = false; const ai = h.storeys.findIndex((x) => x.id === s.active);
    for (const [id, m] of this.people) {
      const w = this.crowd.walkers.get(id); if (!w) continue; m.group.position.set(w.x, w.y, w.z); m.group.rotation.z = (w.rot * Math.PI) / 180; m.group.visible = s.mode === "haus" || h.storeys.findIndex((x) => x.id === w.storey) <= ai;
      const a = w.moving ? Math.sin(w.phase) * 0.55 : 0; for (const l of m.limbs) l.g.rotation.x = l.part === "beinL" ? a : l.part === "beinR" ? -a : l.part === "armL" ? -a * 0.8 : l.part === "armR" ? a * 0.8 : 0; if (w.moving) { m.group.position.z += Math.abs(Math.cos(w.phase)) * 18; moved = true; }
      if (s.sel.has(id)) for (const l of this.marks.children) if (l.userData.item === id) { const it = h.items.find((x) => x.id === id)!; l.position.set(w.x, w.y, w.z + it.h / 2); l.rotation.z = m.group.rotation.z; }
    }
    for (const [sid, x] of this.storeys) for (const d of x.b.doors) { if (d.opening.kind !== "tuer") continue; const c = onWall(d.wall, d.opening.s), near = [...this.crowd.walkers.values()].some((w) => w.storey === sid && w.moving && Math.hypot(w.x - c.x, w.y - c.y) < 1150) || (this.walk?.storey === sid && Math.hypot(this.walk.x - c.x, this.walk.y - c.y) < 1500), want = near ? 1 : 0; if (Math.abs(d.open - want) > 0.004) { setDoor(d, d.open + (want - d.open) * Math.min(1, dt * 7)); busy = true; } else if (d.open !== want) setDoor(d, want); }
    /* Handy: der Schatten vom Haus steht still, Personen haben einen eigenen runden Schatten */ if (lite ? this.wasBusy && !busy : moved || busy) { if (lite) this.shadowTick = 2; this.shadowTick = (this.shadowTick + 1) % 3; if (!this.shadowTick) this.renderer.shadowMap.needsUpdate = true; }
    this.wasBusy = busy; return busy;
  }
  private shadowTick = 0; private wasBusy = false;

  /* ---------- Begehen ---------- */
  enterWalk(p: Point, storey: string, yaw = 0): void { const h = this.h; if (!h) return; const n = this.crowd.map, i = h.storeys.findIndex((s) => s.id === storey), k = n ? n.near(i, p, 6000) : -1, q = n && k >= 0 ? n.pos(i * n.grids[0].nx * n.grids[0].ny + k) : { ...p, z: elevation(h, storey) }; this.walk = { x: q.x, y: q.y, z: q.z, yaw, pitch: 0, keys: new Set(), joy: { x: 0, y: 0 }, storey }; this.controls.enabled = false; this.camera.fov = 68; this.placeEye(); this.need(); }
  leaveWalk(): void { if (!this.walk) return; const w = this.walk; this.walk = null; this.controls.enabled = true; this.camera.fov = 45; this.controls.target.set(w.x, w.y, w.z); this.camera.position.set(w.x + 6000, w.y - 9000, w.z + 8000); this.need(); }
  private placeEye(): void { const w = this.walk!; this.camera.position.set(w.x, w.y, w.z + 1640); const c = Math.cos(w.pitch); this.camera.lookAt(w.x + Math.sin(w.yaw) * c * 1000, w.y + Math.cos(w.yaw) * c * 1000, w.z + 1640 + Math.sin(w.pitch) * 1000); }
  look(dx: number, dy: number): void { const w = this.walk; if (!w) return; w.yaw += dx * 0.0042; w.pitch = Math.max(-1.3, Math.min(1.3, w.pitch - dy * 0.0036)); this.placeEye(); this.need(); }
  private stepWalk(dt: number): boolean {
    const w = this.walk!, h = this.h!, k = w.keys, f = (k.has("w") || k.has("arrowup") ? 1 : 0) - (k.has("s") || k.has("arrowdown") ? 1 : 0) - w.joy.y, r = (k.has("d") ? 1 : 0) - (k.has("a") ? 1 : 0) + w.joy.x, t = (k.has("arrowright") ? 1 : 0) - (k.has("arrowleft") ? 1 : 0);
    if (t) w.yaw += t * dt * 1.9; if (!f && !r) { if (t) this.placeEye(); return !!t; }
    const v = (k.has("shift") ? 4200 : 2100) * dt, l = Math.max(1, Math.hypot(f, r)), dx = ((Math.sin(w.yaw) * f + Math.cos(w.yaw) * r) / l) * v, dy = ((Math.cos(w.yaw) * f - Math.sin(w.yaw) * r) / l) * v, n = this.crowd.map, i = h.storeys.findIndex((s) => s.id === w.storey), can = (x: number, y: number) => this.onStair(x, y, w.z) !== null || !n || n.isFree(i, { x, y });
    if (can(w.x + dx, w.y + dy) || !can(w.x, w.y)) { w.x += dx; w.y += dy; } else if (can(w.x + dx, w.y)) w.x += dx; else if (can(w.x, w.y + dy)) w.y += dy;
    const z = this.onStair(w.x, w.y, w.z); if (z !== null) { w.z = z; } else w.z = this.outside(w) ? terrainZ(h, w) : elevation(h, w.storey);
    let best = w.storey, bd = Infinity; for (const s of h.storeys) { const d = Math.abs(elevation(h, s.id) - w.z); if (d < bd) { bd = d; best = s.id; } } if (best !== w.storey && z !== null) { w.storey = best; this.onWalk(best); }
    this.placeEye(); return true;
  }
  private outside(w: { x: number; y: number; storey: string }): boolean { const h = this.h!; return w.storey === h.ground && !level(h, h.ground).outline.some((o) => { let c = false; for (let i = 0, j = o.length - 1; i < o.length; j = i++) if (o[i].y > w.y !== o[j].y > w.y && w.x < ((o[j].x - o[i].x) * (w.y - o[i].y)) / (o[j].y - o[i].y) + o[i].x) c = !c; return c; }); }
  /** Höhe auf einer Treppe an dieser Stelle, null = keine */
  private onStair(x: number, y: number, z: number): number | null {
    const h = this.h!; let best: number | null = null;
    for (const it of h.items) { if (!isStair(it.def)) continue; const base = elevation(h, it.storey) + it.z; if (z < base - 400 || z > base + it.h + 400) continue; const P = stair(it).path.map((p) => ({ ...itemWorld(it, p), z: base + p.z })); for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l)) : 0, d = Math.hypot(x - a.x - dx * t, y - a.y - dy * t), q = a.z + (b.z - a.z) * t; if (d < 420 && Math.abs(q - z) < 420 && (best === null || Math.abs(q - z) < Math.abs(best - z))) best = q; } }
    return best;
  }

  /* ---------- Zeigen und Blicke ---------- */
  private aim(x: number, y: number): void { const r = this.renderer.domElement.getBoundingClientRect(); this.camera.updateMatrixWorld(); this.ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), this.camera); }
  pick(x: number, y: number): Pick3 | null {
    this.aim(x, y); const roots: THREE.Object3D[] = []; for (const s of this.storeys.values()) if (s.b.group.visible) roots.push(s.b.group, s.items); for (const p of this.people.values()) if (p.group.visible) roots.push(p.group); if (this.ground?.visible) roots.push(this.ground); if (this.lines?.visible) roots.push(this.lines);
    const shown = (o: THREE.Object3D | null): boolean => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
    for (const i of this.ray.intersectObjects(roots, true)) { if (!shown(i.object)) continue; const its = i.object.userData.items as string[] | undefined; if (its) return { point: i.point, hit: null, item: its[i.instanceId ?? 0] ?? null }; const hit = hitAt(i.object, i.faceIndex ?? 0); if (hit) return { point: i.point, hit, item: null }; }
    return null;
  }
  /** Punkt auf dem Fußboden in Höhe z */
  onPlane(x: number, y: number, z: number): Point | null { this.aim(x, y); const p = this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -z), new THREE.Vector3()); return p && p.distanceTo(this.camera.position) < 200000 ? { x: p.x, y: p.y } : null; }
  project(x: number, y: number, z: number): Point | null { const v = new THREE.Vector3(x, y, z).project(this.camera); if (v.z > 1) return null; return { x: ((v.x + 1) / 2) * this.host.clientWidth, y: ((1 - v.y) / 2) * this.host.clientHeight }; }
  bounds(): THREE.Box3 { const b = new THREE.Box3(); for (const [id, s] of this.storeys) if (s.b.group.visible) { for (const c of s.b.group.children) if (c.visible && (c.userData.role !== "zone" || this.wide) && !(c.userData.own && !this.wide && (c.userData.hits as Hit[] | undefined)?.[0]?.kind === "zone")) b.expandByObject(c); void id; } if (b.isEmpty()) for (const s of this.storeys.values()) b.expandByObject(s.items); if (b.isEmpty()) b.set(new THREE.Vector3(-4000, -4000, 0), new THREE.Vector3(4000, 4000, 3000)); return b; }
  /** Garten beim Einpassen mitnehmen */ wide = false;
  /** alles ins Bild; `dir` = Blickrichtung (Süden, Osten, Norden, Westen, von oben, schräg) */
  fit(dir: "iso" | "s" | "o" | "n" | "w" | "oben" = "iso", smooth = true): void {
    const b = this.bounds(), c = b.getCenter(new THREE.Vector3()), z = b.getSize(new THREE.Vector3()), r = z.length() / 2, tall = z.z > Math.max(z.x, z.y) * 1.2; let dist = (r / Math.sin((this.camera.fov * Math.PI) / 360)) * Math.max(0.8, 0.84 / Math.min(1, this.camera.aspect)); const D = { iso: [0.62, -0.9, tall ? 0.34 : 0.62], s: [0, -1, 0.08], n: [0, 1, 0.08], o: [1, 0, 0.08], w: [-1, 0, 0.08], oben: [0, -0.02, 1] }[dir], n = new THREE.Vector3(...(D as [number, number, number])).normalize(), p = n.clone().multiplyScalar(dist).add(c);
    // hohe Häuser und schmale Fenster: so weit weg, bis alle Ecken im Bild sind
    if (tall || this.camera.aspect < 1.2) { const cam = this.camera.clone(); for (let i = 0; i < 30; i++) { cam.position.copy(p); cam.lookAt(c); cam.updateMatrixWorld(); cam.updateProjectionMatrix(); let out = false; for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const q of [b.min.z, b.max.z]) { const v = new THREE.Vector3(x, y, q).project(cam); if (Math.abs(v.x) > 0.92 || v.y > 0.74 || v.y < -0.84) out = true; } if (!out) break; dist *= 1.05; p.copy(n).multiplyScalar(dist).add(c); } }
    if (!smooth) { this.camera.position.copy(p); this.controls.target.copy(c); this.controls.update(); this.need(); return; } this.fly = { t: 0, p0: this.camera.position.clone(), p1: p, q0: this.controls.target.clone(), q1: c }; this.need();
  }
  /** ist das Dach oben aus dem Bild gelaufen, wird neu eingepasst */
  showRoof(): void { const b = this.bounds(), c = b.getCenter(new THREE.Vector3()), out = [b.min.z, b.max.z].some((z) => { const p = new THREE.Vector3(c.x, c.y, z).project(this.camera); return Math.abs(p.x) > 0.9 || Math.abs(p.y) > 0.9; }); if (out) this.fit("iso"); }
  /** schräges Bild vom ganzen Haus, ohne die Ansicht des Nutzers zu verändern */
  picture(w: number, h: number): HTMLCanvasElement { const p = this.camera.position.clone(), q = this.controls.target.clone(), a = this.camera.aspect, fly = this.fly; this.fly = null; this.camera.aspect = w / h; this.fit("iso", false); this.camera.aspect = a; const c = this.shot(w, h); this.camera.position.copy(p); this.controls.target.copy(q); this.controls.update(); this.fly = fly; this.need(); return c; }
  size(): { w: number; d: number; h: number } { const s = this.bounds().getSize(new THREE.Vector3()); return { w: s.x, d: s.y, h: s.z }; }
  /** maßstäbliche Ansicht von einer Seite; `k` = mm je Bildpunkt */
  facade(dir: "s" | "o" | "n" | "w", w: number, h: number, k: number, cut?: { at: number; u: number; z: number }): HTMLCanvasElement {
    const b = this.bounds(), c = b.getCenter(new THREE.Vector3()), v = { s: [0, -1], n: [0, 1], o: [1, 0], w: [-1, 0] }[dir], cam = new THREE.OrthographicCamera((-w * k) / 2, (w * k) / 2, (h * k) / 2, (-h * k) / 2, 10, 160000), r = this.renderer, keep = r.getPixelRatio(), fog = this.scene.fog, sky = this.sky.visible, sun = this.sun.position.clone(), power = this.sun.intensity, tg = this.sun.target.position;
    // Schnitt: alles vor der Schnittebene fällt weg, die Bildmitte ist vorgegeben
    if (cut) { if (v[0]) c.y = cut.u; else c.x = cut.u; cam.near = v[0] ? c.x + v[0] * 60000 - cut.at : cut.at - (c.y + v[1] * 60000); cam.near = Math.max(10, Math.abs(cam.near)); cam.updateProjectionMatrix(); }
    // etwas Gelände unter dem Haus zeigen
    const z = cut ? cut.z : Math.min(c.z, b.min.z - 500 + (h * k) / 2); cam.up.set(0, 0, 1); cam.position.set(c.x + v[0] * 60000, c.y + v[1] * 60000, z); cam.lookAt(c.x, c.y, z); const off: THREE.Object3D[] = [], hide = (o: THREE.Object3D) => { if (o.visible) { o.visible = false; off.push(o); } };
    // Garten und Einrichtung verdecken sonst die Fassade
    for (const x of this.storeys.values()) { if (!cut) hide(x.items); for (const o of x.b.group.children) if (o.userData.role === "zone" || (o.userData.hits as Hit[] | undefined)?.[0]?.kind === "zone") hide(o); } if (this.ground) hide(this.ground); this.marks.visible = this.sky.visible = false; this.scene.fog = null;
    this.sun.position.set(tg.x + v[0] * 40000 - v[1] * 46000, tg.y + v[1] * 40000 + v[0] * 46000, 52000); this.sun.intensity = 2.6; const env = this.scene.environmentIntensity; this.scene.environmentIntensity = 0.12; const amb = this.hemi.intensity; this.hemi.intensity = amb * 1.25; r.shadowMap.needsUpdate = true; r.setPixelRatio(1); r.setSize(w, h, false); r.render(this.scene, cam);
    const o = document.createElement("canvas"); o.width = w; o.height = h; const g = o.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(r.domElement, 0, 0); if (cut) g.fillStyle = "#ffffff8c", g.fillRect(0, 0, w, h); const gy = cut ? h + 9 : h / 2 + (z + (this.h?.terrain ?? 0)) / k; g.fillStyle = "#fff"; g.fillRect(0, gy, w, h - gy); g.fillStyle = "#3a3f44"; g.fillRect(0, gy, w, Math.max(2, 25 / k)); for (const x of off) x.visible = true;
    this.sun.position.copy(sun); this.sun.intensity = power; this.scene.environmentIntensity = env; this.hemi.intensity = amb; this.scene.fog = fog; this.sky.visible = sky; this.marks.visible = true; r.shadowMap.needsUpdate = true; r.setPixelRatio(keep); this.resize(); return o;
  }
  /** Bild der Ansicht als Leinwand */
  shot(w: number, hh: number, bg = true): HTMLCanvasElement {
    const r = this.renderer, a = this.camera.aspect, keep = r.getPixelRatio(); this.marks.visible = false; r.setPixelRatio(1); r.setSize(w, hh, false); this.camera.aspect = w / hh; this.fitClip(); r.render(this.scene, this.camera);
    const c = document.createElement("canvas"); c.width = w; c.height = hh; const g = c.getContext("2d")!; if (bg) { const q = g.createLinearGradient(0, 0, 0, hh); q.addColorStop(0, "#a9cdea"); q.addColorStop(1, "#eef4f7"); g.fillStyle = q; g.fillRect(0, 0, w, hh); } g.drawImage(r.domElement, 0, 0); this.marks.visible = true; this.camera.aspect = a; r.setPixelRatio(keep); this.resize(); return c;
  }
}

/** kleine Bilder für den Katalog, eines nach dem anderen im Leerlauf */
export class Thumbs {
  private r: THREE.WebGLRenderer | null = null; private s = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(28, 1, 10, 100000); private done = new Map<string, string>(); private queue: { id: string; it: Item; h: House; img: HTMLImageElement }[] = []; private busy = false;
  want(h: House, it: Item, img: HTMLImageElement): void { const id = shapeKey(it), hit = this.done.get(id); if (hit) { img.src = hit; return; } this.queue.push({ id, it, h, img }); if (!this.busy) { this.busy = true; requestAnimationFrame(this.next); } }
  clear(): void { this.queue = []; }
  private next = (): void => {
    const t0 = performance.now(); while (this.queue.length && performance.now() - t0 < 10) { const q = this.queue.shift()!; if (q.img.isConnected) q.img.src = this.done.get(q.id) ?? this.make(q.id, q.h, q.it); } if (this.queue.length) requestAnimationFrame(this.next); else this.busy = false;
  };
  private make(id: string, h: House, it: Item): string {
    if (!this.r) { const r = (this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })); r.setSize(176, 176, false); r.toneMapping = THREE.NeutralToneMapping; const pm = new THREE.PMREMGenerator(r); this.s.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; this.s.environmentIntensity = 0.55; pm.dispose(); const l = new THREE.DirectionalLight("#fff6e8", 2.4); l.position.set(-3, -5, 6); this.s.add(l, new THREE.HemisphereLight("#ffffff", "#b8b0a2", 0.9)); this.cam.up.set(0, 0, 1); }
    const g = new THREE.Group(); for (const [cls, x] of itemGeo(h, it)) g.add(new THREE.Mesh(x, cls === "muster" ? surface(it.mat ?? defOf(h, it.def).mat ?? "teppich:natur") : materialOf(cls))); this.s.add(g);
    const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3()), d = b.getSize(new THREE.Vector3()).length(), low = defOf(h, it.def).mount === "decke" ? -0.35 : 0.5, v = new THREE.Vector3(0.6, -1, low).normalize().multiplyScalar(d * 2.05); this.cam.position.copy(c).add(v); this.cam.near = d / 10; this.cam.far = d * 8; this.cam.updateProjectionMatrix(); this.cam.lookAt(c);
    this.r.render(this.s, this.cam); this.s.remove(g); const url = this.r.domElement.toDataURL("image/webp", 0.86); if (this.done.size > 700) this.done.clear(); this.done.set(id, url); return url;
  }
}
