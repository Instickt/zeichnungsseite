/** Bilder wie Fotos: viele Aufnahmen mit leicht versetzter Sonne und Licht aus dem ganzen Himmel werden übereinandergelegt.
 *  So entstehen weiche Schatten, helle Fenster und Spiegelungen, ohne Zusatzprogramm und auf jedem Gerät. */
import * as THREE from "three";
import { sunPosition } from "../kuehllast/calc";
import { hilly, level, terrain, type Room } from "./geo";
import { surface } from "./mesh";
import { parseMat } from "./materials";
import { elevation, storeyOf, type House, type Item } from "./model";
import { defOf } from "./catalog";
import { materialOf } from "./mesh";
import { special } from "./build3d";
import type { View3, ViewState } from "./view3d";

export type PhotoLight = "tag" | "abend" | "nacht";
export interface PhotoOpts { from: "jetzt" | "aussen" | string; light: PhotoLight; w: number; h: number; fine: boolean }

const SKY = `
uniform vec3 zen; uniform vec3 hor; uniform vec3 glow; uniform vec3 sunD; uniform float cloud; uniform float dim; varying vec3 v;
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float fb(vec2 p){ float a=.5,s=0.; for(int i=0;i<6;i++){ s+=a*ns(p); p=p*2.03+vec2(17.1,9.2); a*=.5; } return s; }
void main(){ vec3 d=normalize(v); float z=max(d.z,0.); vec3 c=mix(hor,zen,pow(z,.48)); float s=max(dot(d,sunD),0.); c+=glow*(pow(s,6.)*.22+pow(s,60.)*.5+pow(s,900.)*4.);
 if(d.z>.015){ vec2 p=d.xy/(d.z+.12)*.85+vec2(3.7,1.3); float n=fb(p+fb(p*1.7)*.45), k=smoothstep(.47,.78,n)*cloud*smoothstep(.015,.2,d.z), sh=smoothstep(.5,.95,fb(p+sunD.xy*.16)); vec3 w=mix(vec3(1.05)*dim,hor*.75,sh*.55)*(.75+.25*length(hor))+glow*.12*pow(s,3.); c=mix(c,w,k*.86); }
 gl_FragColor=vec4(c,1.); }`;
const FULL = "varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }";
const DEVELOP = `
uniform sampler2D t; uniform float ex; uniform float bloom; uniform float asp; varying vec2 u;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){ vec3 c=texture2D(t,u).rgb; vec3 b=vec3(0.); for(int i=3;i<8;i++) b+=max(textureLod(t,u,float(i)).rgb-vec3(.9/ex),0.); c+=b*bloom; c*=ex;
 vec2 q=(u-.5)*vec2(asp,1.); c*=1.-.2*smoothstep(.35,1.15,length(q)); float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,1.06); c=aces(c*.72);
 c=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(vec3(.0031308),c)); float g=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5; gl_FragColor=vec4(c+g/255.,1.); }`;

const inPoly = (P: { x: number; y: number }[], x: number, y: number): boolean => { let on = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i].y > y !== P[j].y > y && x < ((P[j].x - P[i].x) * (y - P[i].y)) / (P[j].y - P[i].y) + P[i].x) on = !on; return on; };
const onItem = (i: Item, x: number, y: number, pad: number): boolean => { const a = (-i.rot * Math.PI) / 180, dx = x - i.x, dy = y - i.y; return Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) < i.w / 2 + pad && Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) < i.d / 2 + pad; };

/** Uhrzeit (Sonnenzeit), zu der die Sonne nachmittags auf dieser Höhe steht */
export function hourAt(lat: number, month: number, alt: number): number { const n = Math.round((month - 0.5) * 30.4); let best = 12, d = Infinity; for (let t = 12; t <= 23.9; t += 0.05) { const q = Math.abs(sunPosition(lat, n, t).altitude - alt); if (q < d) { d = q; best = t; } } return best; }

export interface Spot { pos: THREE.Vector3; look: THREE.Vector3; fov: number; inside: boolean }
/** bester Platz im Raum: von einer Ecke aus möglichst weit sehen, nicht im Schrank stehen, Fenster im Blick */
export function roomSpot(h: House, storey: string, r: Room): Spot {
  const z = elevation(h, storey), H = storeyOf(h, storey).h, eye = Math.min(1450, H * 0.6), P = r.pts, C = r.center, its = h.items.filter((i) => i.storey === storey && i.z < eye), tall = its.filter((i) => i.z + i.h > eye - 250), X = P.map((p) => p.x), Y = P.map((p) => p.y), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y);
  const walls = new Map(h.walls.filter((w) => w.storey === storey).map((w) => [w.id, w])), win = h.openings.filter((o) => o.kind === "fenster" && walls.has(o.wall)).map((o) => { const w = walls.get(o.wall)!, l = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y); return { x: w.a.x + ((w.b.x - w.a.x) * o.s) / l, y: w.a.y + ((w.b.y - w.a.y) * o.s) / l, w: o.w }; }).filter((q) => P.some((p, i) => { const e = P[(i + 1) % P.length], L = Math.hypot(e.x - p.x, e.y - p.y) || 1, t = ((q.x - p.x) * (e.x - p.x) + (q.y - p.y) * (e.y - p.y)) / L; return t > 0 && t < L && Math.abs((q.x - p.x) * (e.y - p.y) - (q.y - p.y) * (e.x - p.x)) / L < 420; }));
  const ray = (x: number, y: number, dx: number, dy: number) => { let s = 150; for (; s < 30000; s += 150) { const a = x + dx * s, b = y + dy * s; if (!inPoly(P, a, b) || r.holes.some((q) => inPoly(q, a, b)) || tall.some((i) => onItem(i, a, b, 0))) break; } return s; };
  let best: Spot | null = null, bs = -Infinity;
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
    const x = x0 + ((x1 - x0) * (i + 0.5)) / 9, y = y0 + ((y1 - y0) * (j + 0.5)) / 9; if (!inPoly(P, x, y) || r.holes.some((q) => inPoly(q, x, y)) || its.some((k) => onItem(k, x, y, k.z + k.h > 700 ? 260 : 30)) || P.some((p, n) => { const e = P[(n + 1) % P.length], L = Math.hypot(e.x - p.x, e.y - p.y) || 1, t = Math.max(0, Math.min(1, ((x - p.x) * (e.x - p.x) + (y - p.y) * (e.y - p.y)) / L / L)); return Math.hypot(x - p.x - (e.x - p.x) * t, y - p.y - (e.y - p.y) * t) < 240; })) continue;
    for (let a = 0; a < 24; a++) { const w = (a * Math.PI) / 12, dx = Math.cos(w), dy = Math.sin(w); let far = 0; for (const o of [-0.5, -0.25, 0, 0.25, 0.5]) far += Math.min(9000, ray(x, y, Math.cos(w + o), Math.sin(w + o))); let s = far / 5; for (const q of win) { const qx = q.x - x, qy = q.y - y, L = Math.hypot(qx, qy), c = (qx * dx + qy * dy) / L; if (c > 0.72) s += Math.min(700, q.w * 0.3); } for (const k of its) { const qx = k.x - x, qy = k.y - y, L = Math.hypot(qx, qy); if ((qx * dx + qy * dy) / L > 0.78 && L > 700) s += 90; if (L < 900 && (qx * dx + qy * dy) / L > 0.6) s -= 500; } if (s > bs) { bs = s; best = { pos: new THREE.Vector3(x, y, z + eye), look: new THREE.Vector3(x + dx * 4000, y + dy * 4000, z + eye - 420), fov: 62, inside: true }; } }
  }
  return best ?? { pos: new THREE.Vector3(C.x, C.y, z + eye), look: new THREE.Vector3(C.x + 1000, C.y + 1000, z + eye - 100), fov: 70, inside: true };
}

/** Punkte in der Raummitte, von denen das Licht zurückkommt, das Wände und Decke abgeben. Abstand zu den Flächen, sonst gibt es dort helle Flecken */
function bounceSpots(r: Room, z: number, H: number): THREE.Vector3[] {
  const X = r.pts.map((p) => p.x), Y = r.pts.map((p) => p.y), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), out: THREE.Vector3[] = [], away = (p: { x: number; y: number }) => Math.min(...[r.pts, ...r.holes].flatMap((q) => q.map((a, i) => { const b = q[(i + 1) % q.length], dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); })));
  for (let gap = 1100; gap > 60 && out.length < 40; gap *= 0.7) { out.length = 0; for (let i = 1; i < 1500 && out.length < 127; i++) { const p = { x: x0 + (x1 - x0) * halton(i, 2), y: y0 + (y1 - y0) * halton(i, 3) }; if (inPoly(r.pts, p.x, p.y) && !r.holes.some((q) => inPoly(q, p.x, p.y)) && away(p) >= gap) out.push(new THREE.Vector3(p.x, p.y, z + H * (0.42 + 0.22 * halton(i, 5)))); } }
  return out;
}
/** Gras in der Nähe und ein Waldrand in der Ferne, nur fürs Foto */
function outdoors(h: House, cam: THREE.PerspectiveCamera, inside: boolean, grass: boolean, fine: boolean, dark: boolean, low: boolean): THREE.Group {
  const G = new THREE.Group(), lv = level(h, h.ground), Z = terrain(h), flat = !hilly(h), c = lv.outline.flat()[0] ?? { x: 0, y: 0 }; let s = 4711; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  /* Waldrand: zwei Reihen, die hintere blasser */
  for (const [R, H, tone, a] of [[230000, 26000, dark ? "#1a2028" : low ? "#7d7a6c" : "#7f9a94", 0.9], [165000, 17000, dark ? "#12171b" : low ? "#53583c" : "#4c6b45", 1]] as const) {
    const W = 4096, q = document.createElement("canvas"); q.width = W; q.height = 256; const g = q.getContext("2d")!; const base = new THREE.Color(tone); for (let i = 0; i < 2600; i++) { const x = rnd() * W, tall = 0.42 + 0.3 * Math.sin((x / W) * Math.PI * 6 + R) * Math.sin((x / W) * Math.PI * 14) + 0.22 * rnd(), y = 256 - 256 * Math.max(0.12, tall) * Math.pow(rnd(), 0.35), r = 7 + rnd() * 15, l = 0.78 + (1 - y / 256) * 0.32 + (rnd() - 0.5) * 0.18; g.fillStyle = `#${base.clone().multiplyScalar(l).getHexString()}`; for (const dx of [-W, 0, W]) { g.beginPath(); g.ellipse(x + dx, y + r, r, r * 0.85, 0, 0, 7); g.fill(); } } g.fillStyle = tone; g.fillRect(0, 222, W, 34);
    const t = new THREE.CanvasTexture(q); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.set(3, 1); const m = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 96, 1, true), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: a, side: THREE.BackSide, fog: false, alphaTest: 0.35 })); m.rotation.x = Math.PI / 2; m.position.set(c.x, c.y, (flat ? -h.terrain : Math.min(...[0, 1.57, 3.14, 4.71].map((w) => Z({ x: c.x + Math.cos(w) * R, y: c.y + Math.sin(w) * R })))) + H / 2 - 900); G.add(m);
  }
  if (!grass || inside || !flat && cam.position.z > 60000 || cam.position.z > 30000) return G;
  /* Büschel, zur Kamera hin dichter */
  const n = fine ? 75000 : 26000, v: number[] = [], nn: number[] = [], col: number[] = []; for (let i = 0; i < 7; i++) { const a = rnd() * 6.283, r = rnd() * 42, x = Math.cos(a) * r, y = Math.sin(a) * r, H = 38 + rnd() * 42, b = rnd() * 6.283, w = 5 + rnd() * 3, dx = Math.cos(b) * w, dy = Math.sin(b) * w, lx = (rnd() - 0.5) * 44, ly = (rnd() - 0.5) * 44; v.push(x - dx, y - dy, 0, x + dx, y + dy, 0, x + lx, y + ly, H); nn.push(0, 0, 1, 0, 0, 1, 0, 0, 1); col.push(0.5, 0.52, 0.42, 0.5, 0.52, 0.42, 1.12, 1.1, 0.94); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); geo.setAttribute("normal", new THREE.Float32BufferAttribute(nn, 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), n), dir = cam.getWorldDirection(new THREE.Vector3()), yaw = Math.atan2(dir.y, dir.x), half = Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect) + 0.12, tone = new THREE.Color(parseMat(h.lawn).color), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 0, 1), e = new THREE.Vector3(), z0 = Math.max(1500, cam.position.z - Z(cam.position)), r0 = Math.max(900, z0 / Math.tan(Math.max(0.12, (cam.fov * Math.PI) / 360 + Math.asin(-Math.min(0, dir.z))))), r1 = Math.max(r0 * 5, 42000);
  const zones = h.zones.filter((z) => z.storey === h.ground).map((z) => ({ p: z.pts, x0: Math.min(...z.pts.map((p) => p.x)) - 60, x1: Math.max(...z.pts.map((p) => p.x)) + 60, y0: Math.min(...z.pts.map((p) => p.y)) - 60, y1: Math.max(...z.pts.map((p) => p.y)) + 60 })), P = new THREE.Vector3(); let k = 0;
  for (let i = 0; i < n * 2 && k < n; i++) { const a = yaw + (rnd() * 2 - 1) * half, r = r0 * Math.pow(r1 / r0, rnd() * 0.92 + 0.02), x = cam.position.x + Math.cos(a) * r, y = cam.position.y + Math.sin(a) * r; if (lv.outline.some((o) => inPoly(o, x, y)) || zones.some((z) => x > z.x0 && x < z.x1 && y > z.y0 && y < z.y1 && inPoly(z.p, x, y))) continue; const f = Math.min(3.2, 0.8 + r / 14000) * (0.8 + rnd() * 0.5); mesh.setMatrixAt(k, m.compose(P.set(x, y, (flat ? -h.terrain : Z({ x, y })) - 4), q.setFromAxisAngle(up, rnd() * 6.283), e.set(f, f, 0.85 + rnd() * 0.5))); const w = 0.9 + 0.22 * Math.sin(x / 2600) * Math.sin(y / 3100) + (rnd() - 0.5) * 0.3; mesh.setColorAt(k++, new THREE.Color(tone.r * w * (1.02 + rnd() * 0.16), tone.g * w, tone.b * w * 0.8)); }
  mesh.count = k; mesh.receiveShadow = true; mesh.frustumCulled = false; G.add(mesh); return G;
}

/** Länger als eine Minute rechnet kein Gerät an einem Foto. */
const LONGEST = 60000;
export class Photo {
  readonly canvas = document.createElement("canvas"); private g = this.canvas.getContext("2d")!; private raf = 0; private wait = 0; private i = 0; private n = 0; private stopRun: (() => void) | null = null;
  onProgress: (k: number) => void = () => {};
  constructor(private v3: View3, private restore: () => void) {}
  get done(): boolean { return this.n > 0 && this.i >= this.n; }
  stop(): void { cancelAnimationFrame(this.raf); clearTimeout(this.wait); this.raf = 0; this.stopRun?.(); this.stopRun = null; }

  start(h: House, st: ViewState, o: PhotoOpts): void {
    this.stop(); const v = this.v3, r = v.renderer, scene = v.scene, W = (this.canvas.width = o.w), H = (this.canvas.height = o.h); v.paused = true;
    const mode = o.from === "jetzt" && !v.walk ? st.mode : "haus", month = o.light === "nacht" ? 6 : st.month, day = sunPosition(h.lat, Math.round((st.month - 0.5) * 30.4), st.hour).altitude, hour = o.light === "abend" ? hourAt(h.lat, month, 9) : o.light === "nacht" ? hourAt(h.lat, month, -5) : day > 22 ? st.hour : hourAt(h.lat, month, 30) > 12.1 ? hourAt(h.lat, month, 32) : 12;
    v.update(h, { ...st, mode, month, hour, sel: new Set(), bad: new Set(), lines: false }); const L = v.stage(), { sun, hemi, sky, marks } = L;
    const box = v.bounds(), mid = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    /* Kamera */
    const cam = new THREE.PerspectiveCamera(45, W / H, 60, 400000); cam.up.set(0, 0, 1); let inside = false, focus = mid.clone(); const room = o.from !== "jetzt" && o.from !== "aussen" ? level(h, st.active).rooms.find((q) => q.key === o.from) : undefined;
    if (room) { const s = roomSpot(h, st.active, room); cam.position.copy(s.pos); cam.fov = W < H ? 78 : s.fov; cam.lookAt(s.look); inside = true; focus.set(room.center.x, room.center.y, s.pos.z - 200); }
    else if (o.from === "aussen") { const s = this.outside(h, box, sun.position.clone().sub(sun.target.position).normalize(), W / H); cam.position.copy(s.pos); cam.fov = s.fov; cam.lookAt(s.look); }
    else { cam.position.copy(v.camera.position); cam.quaternion.copy(v.camera.quaternion); cam.fov = v.camera.fov; const p = cam.position, lv = v.walk ? level(h, v.walk.storey).rooms.some((q) => inPoly(q.pts, p.x, p.y)) : false; inside = lv; if (inside) focus.copy(p); }
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    /* Licht vormerken, damit danach alles wieder steht wie zuvor */
    const keep = { env: scene.environment, ei: scene.environmentIntensity, si: sun.intensity, sp: sun.position.clone(), sc: sun.color.clone(), hi: hemi.intensity, hc: hemi.color.clone(), hg: hemi.groundColor.clone(), fog: scene.fog, sky: sky.visible, sm: sun.shadow.mapSize.x, cam: { ...pickCam(sun.shadow.camera) }, tgt: sun.target.position.clone(), nb: sun.shadow.normalBias, bias: sun.shadow.bias };
    const alt = sunPosition(h.lat, Math.round((month - 0.5) * 30.4), hour).altitude, up = Math.max(0, Math.min(1, (alt + 1) / 14)), dark = o.light === "nacht", D = keep.sp.clone().sub(keep.tgt).normalize(), T = inside ? focus.clone() : keep.tgt.clone(), R = inside ? Math.min(16000, Math.max(9000, Math.max(size.x, size.y) * 0.62)) : Math.min(sun.shadow.camera.right, Math.max(size.x, size.y, size.z) * 0.75 + 9000), far = 90000, map = Math.min(o.fine ? 4096 : 2048, r.capabilities.maxTextureSize);
    v.photoShadows(true); marks.visible = false; sky.visible = false; if (!inside && scene.fog) scene.fog = null; for (const l of L.lamps) scene.remove(l);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { zen: { value: new THREE.Color(dark ? "#1d3357" : alt < 12 ? "#4b78ad" : "#3f7fc8") }, hor: { value: new THREE.Color(dark ? "#8d8fb0" : alt < 12 ? "#ffd2a0" : "#d5e7f3") }, glow: { value: new THREE.Color(dark ? "#c8754a" : alt < 12 ? "#ffb060" : "#fff2d8").multiplyScalar(dark ? 0.35 : 1) }, sunD: { value: D.clone() }, cloud: { value: dark ? 0.6 : 0.9 }, dim: { value: dark ? 0.12 : 1 } }, vertexShader: "varying vec3 v; void main(){ v=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: SKY }));
    dome.renderOrder = -10; dome.frustumCulled = false; dome.scale.setScalar(5000); dome.onBeforeRender = (_r, _s, c) => { dome.position.setFromMatrixPosition(c.matrixWorld); dome.updateMatrixWorld(); dome.modelViewMatrix.multiplyMatrices(c.matrixWorldInverse, dome.matrixWorld); }; scene.add(dome);
    if (dark) { const u = (dome.material as THREE.ShaderMaterial).uniforms; u.zen.value.multiplyScalar(0.4); u.hor.value.multiplyScalar(0.34); }
    const skyL = new THREE.DirectionalLight("#fff", 1), SH = (l: THREE.DirectionalLight, q: number) => { l.castShadow = true; l.shadow.mapSize.set(q, q); l.shadow.map?.dispose(); l.shadow.map = null; l.shadow.bias = -0.00015; l.shadow.normalBias = inside ? 18 : 30; const c = l.shadow.camera; c.left = c.bottom = -R; c.right = c.top = R; c.near = 1000; c.far = far * 2; c.updateProjectionMatrix(); };
    SH(sun, map); SH(skyL, Math.min(map, 2048)); sun.target.position.copy(T); skyL.target.position.copy(T); scene.add(skyL, skyL.target);
    const bulbs = (dark ? h.items.filter((i) => defOf(h, i.def).cat === "licht" || defOf(h, i.def).edev === "langfeld") : []).map((i) => ({ i, d: Math.hypot(i.x - (inside ? focus.x : cam.position.x), i.y - (inside ? focus.y : cam.position.y)) + (i.storey === st.active ? 0 : inside ? 1e6 : 3000) })).sort((a, b) => a.d - b.d).slice(0, inside ? 10 : 28).map((x) => x.i), lamp = bulbs.length || inside ? new THREE.PointLight("#ffd29a", 0, 14000, 2) : null, here = inside ? (room ?? level(h, v.walk?.storey ?? st.active).rooms.find((q) => inPoly(q.pts, cam.position.x, cam.position.y))) : undefined, top = here ? storeyOf(h, v.walk?.storey ?? st.active).h - 260 : 0, base = here ? elevation(h, v.walk?.storey ?? st.active) : 0, spots = here ? bounceSpots(here, base, top) : []; if (lamp) { lamp.castShadow = true; lamp.shadow.mapSize.set(512, 512); lamp.shadow.bias = -0.004; lamp.shadow.normalBias = 30; lamp.shadow.camera.near = 60; scene.add(lamp); }
    const glow = materialOf("licht"), glass = [materialOf("glas"), special("@glas") as THREE.MeshStandardMaterial], keepG = glass.map((m) => ({ e: m.emissiveIntensity, o: m.opacity, r: m.roughness, x: m.envMapIntensity, c: m.color.clone() })), keepE = glow.emissiveIntensity; glow.emissiveIntensity = dark ? 5 : 0.6; for (const m of glass) { m.emissiveIntensity = 0; m.opacity = inside ? 0.05 : dark ? 0.16 : 0.42; m.roughness = inside ? 0.55 : 0.015; m.color.set(inside ? "#eef6f6" : "#26343a"); m.envMapIntensity = inside ? 0.25 : 2.1; }
    const lawn = surface(h.lawn), keepL = lawn.color.clone(), grass = parseMat(h.lawn).fam === parseMat("rasen:gruen").fam && cam.position.z - box.min.z < 11000, near = v.persons().filter((q) => q.visible && Math.hypot(q.position.x - cam.position.x, q.position.y - cam.position.y) < (inside ? 2300 : 1200)); for (const q of near) q.visible = false; if (grass) lawn.color.set("#c8b795");
    const extra = mode === "haus" || !inside ? outdoors(h, cam, inside, grass, o.fine, dark, alt < 12 && !dark) : null; if (extra) scene.add(extra);
    const total = o.fine ? (inside ? 260 : 144) : inside ? 130 : 72; this.n = total; this.i = 0;
    const type = r.extensions.has("EXT_float_blend") && r.extensions.has("EXT_color_buffer_float") ? THREE.FloatType : THREE.HalfFloatType, one = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 0 }), sum = new THREE.WebGLRenderTarget(W, H, { type, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), half = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }), out = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false }), meter = new THREE.WebGLRenderTarget(32, 18, { type: THREE.FloatType, depthBuffer: false });
    const quad = (frag: string, u: Record<string, THREE.IUniform>, add = false) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: FULL, fragmentShader: frag, depthTest: false, depthWrite: false, ...(add ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation } : {}) });
    const addM = quad("uniform sampler2D t; varying vec2 u; void main(){ gl_FragColor=vec4(min(texture2D(t,u).rgb,vec3(24.)),1.); }", { t: { value: one.texture } }, true), copyM = quad("uniform sampler2D t; uniform float k; varying vec2 u; void main(){ gl_FragColor=vec4(texture2D(t,u).rgb*k,1.); }", { t: { value: sum.texture }, k: { value: 1 } }), devM = quad(DEVELOP, { t: { value: half.texture }, ex: { value: 1 }, bloom: { value: dark ? 0.05 : 0.022 }, asp: { value: W / H } }), lumM = quad("uniform sampler2D t; varying vec2 u; void main(){ gl_FragColor=vec4(textureLod(t,u,5.).rgb,1.); }", { t: { value: half.texture } });
    const qs = new THREE.Scene(), qm = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), addM), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); qm.frustumCulled = false; qs.add(qm); const pass = (m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget) => { qm.material = m; r.setRenderTarget(to); r.render(qs, qc); };
    const auto = r.autoClear, shadow = () => { sun.shadow.needsUpdate = true; r.shadowMap.needsUpdate = true; }, sunI = dark ? 0 : alt < 12 ? 4.4 : 4.2, skyI = dark ? 0.5 : 1.15 + 1.15 * up;
    /* Umgebung aus der Szene selbst: Spiegelungen in Glas und Metall, Farbe der Nachbarflächen */
    sun.intensity = sunI; hemi.color.set(dark ? "#7d93c0" : "#e4eef8"); hemi.groundColor.set("#a59c8c"); const shine = () => { sun.position.copy(T).addScaledVector(D, far); }; shine();
    const cube = new THREE.WebGLCubeRenderTarget(inside ? 128 : 256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), eye = new THREE.CubeCamera(60, 300000, cube), pm = new THREE.PMREMGenerator(r); if (inside) eye.position.copy(focus); else eye.position.copy(mid).lerp(cam.position, 0.55).setZ(Math.max(box.min.z + 2500, Math.min(cam.position.z, box.min.z + 6000))); scene.add(eye); let env: THREE.WebGLRenderTarget | null = null;
    const capture = () => { skyL.intensity = 0; hemi.intensity = inside ? (dark ? 0.1 : 0.9) : skyI; if (lamp) lamp.intensity = 0; shadow(); r.setRenderTarget(null); eye.update(r, scene); const e = pm.fromCubemap(cube.texture); env?.dispose(); env = e; scene.environment = e.texture; scene.environmentIntensity = inside ? 0.3 : 0.38; };
    scene.environmentIntensity = 0.3; capture(); if (inside) capture();
    const skyCol = [new THREE.Color(dark ? "#4f6ca8" : alt < 12 ? "#86a9d6" : "#a9cdf2"), new THREE.Color(dark ? "#8f86a0" : alt < 12 ? "#ffd9b4" : "#eef5fa")], X = new THREE.Vector3(-D.y, D.x, 0).normalize(), Y = new THREE.Vector3().crossVectors(D, X), GA = Math.PI * (3 - Math.sqrt(5)), order = shuffle(total); let ex = 0, end = total, last = performance.now(); const t0 = last;
    r.setRenderTarget(sum); r.setClearColor(0, 0); r.clear();
    const step = () => {
      const i = this.i, k = order[i], z = Math.max(0.045, (k + 0.5) / total), a = k * GA, q = Math.sqrt(1 - z * z), d = new THREE.Vector3(Math.cos(a) * q, Math.sin(a) * q, z);
      skyL.position.copy(T).addScaledVector(d, far); skyL.color.copy(skyCol[1]).lerp(skyCol[0], Math.sqrt(z)); skyL.intensity = skyI * 2 * (inside ? 2 : 1); const s = Math.sqrt((i + 0.5) / total) * (alt < 12 ? 0.022 : 0.012), b = i * GA; sun.position.copy(T).addScaledVector(D.clone().addScaledVector(X, Math.cos(b) * s).addScaledVector(Y, Math.sin(b) * s).normalize(), far); sun.intensity = sunI; hemi.intensity = inside ? (dark ? 0.08 : 0.3) : dark ? 0.08 : 0.24;
      if (lamp) {
        const own = bulbs.length && (!spots.length || i % 2 === 0); // im Raum wechseln sich Lampen und das Licht ab, das Wände und Decke zurückwerfen
        if (own) { const it = bulbs[(spots.length ? i >> 1 : i) % bulbs.length], j = (n: number) => (halton(i + 1, n) - 0.5) * 160; lamp.position.set(it.x + j(2), it.y + j(3), elevation(h, it.storey) + it.z + (defOf(h, it.def).mount === "decke" ? -110 : it.h * 0.85 + 60)); lamp.color.set("#ffd29a"); lamp.intensity = 3.2e6 * bulbs.length * (spots.length ? 2 : 1); }
        else { const q = spots[(i * 29) % spots.length]; lamp.position.copy(q); lamp.color.set(dark ? "#ffdcb4" : "#fff6ea"); lamp.intensity = (dark ? 1.5e6 : 5e6) * (bulbs.length ? 2 : 1) * Math.max(0.7, here!.area / 22); }
      }
      shadow(); cam.setViewOffset(W, H, halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5, W, H); r.setRenderTarget(one); r.autoClear = true; r.render(scene, cam); r.autoClear = false; pass(addM, sum); r.autoClear = auto; this.i++;
    };
    const px = new Uint8ClampedArray(W * H * 4), lum = new Float32Array(32 * 18 * 4), img = new ImageData(px, W, H), show = () => {
      copyM.uniforms.k.value = 1 / this.i; pass(copyM, half); pass(lumM, meter); r.readRenderTargetPixels(meter, 0, 0, 32, 18, lum); let m = 0, c = 0; for (let y = 0; y < 18; y++) for (let x = 0; x < 32; x++) { const e = (y * 32 + x) * 4, w = 1 - Math.hypot((x - 15.5) / 30, (y - 8.5) / 17), l = lum[e] * 0.21 + lum[e + 1] * 0.72 + lum[e + 2] * 0.07; m += Math.log(l + 0.004) * w; c += w; } const g = Math.exp(m / c); ex = dark ? Math.min(9, Math.max(0.7, 0.17 / g)) : inside ? Math.min(9, Math.max(0.6, 0.36 / g)) : Math.min(1.9, Math.max(0.7, 0.4 / g));
      devM.uniforms.ex.value = ex; pass(devM, out); r.readRenderTargetPixels(out, 0, 0, W, H, px); flip(px, W, H); this.g.putImageData(img, 0, 0); r.setRenderTarget(null); this.canvas.dataset.k = String(this.i); this.onProgress(this.i >= end ? 1 : Math.max(this.i / total, Math.min(0.99, (performance.now() - t0) / LONGEST)));
    };
    /* Schwache Geräte: nach langen Schritten kurz Luft lassen, damit Knöpfe reagieren, und nach einer Minute aufhören. Die Reihenfolge ist gemischt, das Bild ist dann schon rund. */
    const loop = () => { const now = performance.now(), took = now - last; last = now; this.raf = 0; if (now - t0 > LONGEST && this.i >= 24) end = this.i + 1; step(); if (this.i === 2 || this.i % 16 === 0 || this.i === end) show(); if (this.i >= end) { this.stop(); return; } if (took > 160) r.readRenderTargetPixels(meter, 0, 0, 1, 1, lum); /* wartet auf die Grafik, damit sich nichts staut */ if (took > 160) this.wait = window.setTimeout(() => { last = performance.now(); this.raf = requestAnimationFrame(loop); }, Math.min(500, took / 2)); else this.raf = requestAnimationFrame(loop); };
    this.stopRun = () => {
      scene.remove(dome, skyL, skyL.target, eye); dome.geometry.dispose(); (dome.material as THREE.Material).dispose(); skyL.shadow.map?.dispose(); skyL.dispose(); if (lamp) { scene.remove(lamp); lamp.shadow.map?.dispose(); lamp.dispose(); } env?.dispose(); cube.dispose(); pm.dispose(); for (const t of [one, sum, half, out, meter]) t.dispose(); for (const m of [addM, copyM, devM, lumM]) m.dispose(); qm.geometry.dispose();
      scene.environment = keep.env; scene.environmentIntensity = keep.ei; scene.fog = keep.fog; sky.visible = keep.sky; marks.visible = true; hemi.intensity = keep.hi; hemi.color.copy(keep.hc); hemi.groundColor.copy(keep.hg); sun.intensity = keep.si; sun.position.copy(keep.sp); sun.target.position.copy(keep.tgt); sun.color.copy(keep.sc); sun.shadow.map?.dispose(); sun.shadow.map = null; sun.shadow.mapSize.set(keep.sm, keep.sm); sun.shadow.normalBias = keep.nb; sun.shadow.bias = keep.bias; Object.assign(sun.shadow.camera, keep.cam); sun.shadow.camera.updateProjectionMatrix(); glow.emissiveIntensity = keepE; glass.forEach((m, j) => { const q = keepG[j]; m.emissiveIntensity = q.e; m.opacity = q.o; m.roughness = q.r; m.envMapIntensity = q.x; m.color.copy(q.c); }); lawn.color.copy(keepL); for (const q of near) q.visible = true; if (extra) { scene.remove(extra); extra.traverse((x) => { if (x instanceof THREE.Mesh) { x.geometry.dispose(); const m = x.material as THREE.MeshBasicMaterial; m.map?.dispose(); m.dispose(); (x as THREE.InstancedMesh).dispose?.(); } }); } for (const l of L.lamps) scene.add(l);
      r.setRenderTarget(null); r.autoClear = auto; r.shadowMap.needsUpdate = true; v.photoShadows(false); v.paused = false; v.relight(); this.restore();
    };
    this.raf = requestAnimationFrame(loop);
  }

  /** schönster Blick von außen: Sonnenseite, viele Fenster, kein Baum davor */
  private outside(h: House, box: THREE.Box3, D: THREE.Vector3, asp: number): Spot {
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()), tall = s.z > Math.max(s.x, s.y) * 1.1, big = Math.max(s.x, s.y) > 30000, fov = 36, z0 = box.min.z, t = Math.tan((fov * Math.PI) / 360), ray = new THREE.Raycaster(), ground = h.storeys.findIndex((x) => x.id === h.ground); let best: Spot | null = null, bs = -Infinity; void ground;
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8 + Math.PI / 16, n = new THREE.Vector3(Math.cos(a), Math.sin(a), 0), wide = Math.abs(n.y) * s.x + Math.abs(n.x) * s.y, deep = (Math.abs(n.x) * s.x + Math.abs(n.y) * s.y) / 2, dist = deep + Math.max((wide * 0.56) / (t * asp), (s.z * (tall ? 0.6 : 0.85)) / t), eye = z0 + (tall ? s.z * 0.28 : big ? Math.max(7000, s.z * 1.7) : Math.max(2600, s.z * 0.62)), pos = new THREE.Vector3(c.x + n.x * dist, c.y + n.y * dist, eye), look = new THREE.Vector3(c.x, c.y, z0 + s.z * (tall ? 0.48 : 0.4));
      let v = 0; for (const o of h.openings) { const w = h.walls.find((x) => x.id === o.wall); if (!w) continue; const nx = w.b.y - w.a.y, ny = w.a.x - w.b.x, l = Math.hypot(nx, ny), m = { x: (w.a.x + w.b.x) / 2 - c.x, y: (w.a.y + w.b.y) / 2 - c.y }, sgn = Math.sign(nx * m.x + ny * m.y) || 1, f = ((nx * n.x + ny * n.y) / l) * sgn; if (f > 0.2) v += f * o.w * o.h * (o.kind === "fenster" ? 1 : 1.3); }
      let sc = v / 1e6 + (D.x * n.x + D.y * n.y) * 8 - Math.abs(Math.abs(n.x) - Math.abs(n.y)) * 3; for (const [px, pz] of [[0, 0.3], [-0.3, 0.35], [0.3, 0.35], [0, 0.75], [-0.38, 0.7], [0.38, 0.7]]) { const p = new THREE.Vector3(c.x - n.y * wide * px, c.y + n.x * wide * px, z0 + s.z * pz), d = p.clone().sub(pos), len = d.length(); ray.set(pos, d.normalize()); ray.far = len - deep * 1.25; if (ray.far > 0 && ray.intersectObjects(this.v3.solids(), true).length) sc -= 9; } if (sc > bs) { bs = sc; best = { pos, look, fov, inside: false }; }
    }
    return best!;
  }
}
const pickCam = (c: THREE.OrthographicCamera) => ({ left: c.left, right: c.right, top: c.top, bottom: c.bottom, near: c.near, far: c.far });
const halton = (i: number, b: number): number => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const shuffle = (n: number): number[] => { const a = Array.from({ length: n }, (_, i) => i); let s = 7; for (let i = n - 1; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function flip(p: Uint8ClampedArray, w: number, h: number): void { const l = w * 4, t = new Uint8ClampedArray(l); for (let y = 0; y < h >> 1; y++) { const a = y * l, b = (h - 1 - y) * l; t.set(p.subarray(a, a + l)); p.copyWithin(a, b, b + l); p.set(t, b); } }
