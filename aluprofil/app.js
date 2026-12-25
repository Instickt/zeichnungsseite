import { FROM_SHOP, shopLink } from "./shop.js";
import * as THREE from "three";
import { SYSTEMS, systemsFor, TEMPLATES, ITEMS, MATS, FACES, start, build, solids, lists, step, strut, stub, machine, r1 } from "./engine.js";
import { analyse, applyFix, makeFit, hints, WALLS, SNOW, WIND } from "./statik.js";
import { guide, folder, duration } from "./anleitung.js";
import { openView } from "./ar.js";
import { slim } from "./leicht.js";
import * as Bild from "./bild.js";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k in e && k !== "list" ? (e[k] = v) : e.setAttribute(k, v); e.append(...kids); return e; };
const svg = (d) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS(s.namespaceURI, "path"); s.setAttribute("viewBox", "0 0 44 40"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", d); s.append(p); return s; };
const eur = (x) => x.toLocaleString("de-DE", { style: "currency", currency: "EUR" }), num = (x) => x.toLocaleString("de-DE", { maximumFractionDigits: 1 });
const ICONS = { vordach: "M4 8v9M4 9l34 9M38 15v21M4 13l34 9M12 11v5M21 13v5M30 15v5", werkbank: "M3 12h38v4H3zM7 16v20M37 16v20M7 29h30", regal: "M9 3v34M35 3v34M9 7h26M9 16h26M9 25h26M9 34h26", gestell: "M5 9h34v6H5zM8 15v18M36 15v18M8 27h28M5 36h6M33 36h6", haube: "M8 13 22 6l14 7v17l-14 7-14-7zM8 13l14 7 14-7M22 20v17" };
Object.assign(ICONS, { terrasse: "M3 8v28M3 9l38 7M41 16v20M22 13v23M3 13l38 7", carport: "M7 11v25M37 15v21M2 8l40 6M2 12l40 6M7 20l6-6M37 24l-6-7", wagen: "M8 12h28v4H8zM10 16v14M34 16v14M10 27h24M3 10h5M12 34a3 3 0 1 0 .1 0M32 34a3 3 0 1 0 .1 0", frei: "M8 14 20 7h16v18L24 33H8zM8 14h16v19M24 14 36 7" });
const TOOL = { plus: "M22 8v24M10 20h24", size: "M8 10h28v20H8zM8 17h28M17 17v13", load: "M22 5v18M15 17l7 7 7-7M8 33h28", cam: "M6 13h8l3-5h10l3 5h8v20H6zM22 17a6 6 0 1 0 .1 0" };
const CHECK = { ok: "M9 21l8 8 18-19", warn: "M22 7v17M22 32v1", bad: "M10 9l24 23M34 9 10 32", info: "M22 18v14M22 8v1" };

/* ---------- Zustand mit Rückgängig ---------- */
let st = start("vordach"), past = [], future = [], M, sel = null, joinFrom = null, showPlates = true, tab = "sum", loadView = false, stepNo = -1, L, A, G;
const copy = (x) => JSON.parse(JSON.stringify(x));
const key = "bkb-aluprofil-muster-2";
try { const s = JSON.parse(localStorage.getItem(key)); if (s && TEMPLATES[s.t] && systemsFor(s.t).some(([k]) => k === s.sys)) st = { ...start(s.t), ...s }; } catch { /* ohne Speicher: Startbeispiel */ }
function change(fn, { live = false } = {}) { if (!live) { past.push(copy(st)); future = []; } fn(st); render(); }
const back = () => { if (past.length) { future.push(copy(st)); st = past.pop(); closePop(); render(true); } };
const forth = () => { if (future.length) { past.push(copy(st)); st = future.pop(); closePop(); render(true); } };
$("undo").onclick = back; $("redo").onclick = forth;
addEventListener("keydown", (e) => {
  if (e.key === "Escape") { closePop(); return; }
  if (!(e.ctrlKey || e.metaKey) || e.target.matches("input")) return;
  const k = e.key.toLowerCase(); if (k === "z" && !e.shiftKey) { e.preventDefault(); back(); } else if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); forth(); }
});

/* ---------- 3D ---------- */
/** Handy und Tablet: einfachere Formen und Farben, kleinere Auflösung */
const LITE = matchMedia("(pointer:coarse)").matches;
let renderer = null, asked = false, ratio = Math.min(LITE ? 1.5 : 2, devicePixelRatio), slow = 0, last = 0, fresh = null, playFrom = 0;
/** Nur zeichnen, wenn sich etwas geändert hat */
const wake = () => { if (!asked) { asked = true; requestAnimationFrame(paint); } };
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, 10, 60000), group = new THREE.Group(), ray = new THREE.Raycaster();
cam.up.set(0, 0, 1);
const view = { az: -1.02, el: 0.42, dist: 5000, t: new THREE.Vector3() };
scene.add(group, new THREE.HemisphereLight(0xe8f0fa, 0x3a4048, 1.7));
for (const [x, y, z, i] of [[-3, -4, 6, 2.1], [5, -2, 2, 0.8], [0, 5, 3, 0.7]]) { const l = new THREE.DirectionalLight(0xffffff, i); l.position.set(x, y, z); scene.add(l); }
const Mat = (o) => { if (!LITE) return new THREE.MeshStandardMaterial(o); const { metalness, roughness, ...k } = o; return new THREE.MeshLambertMaterial(k); };
const MAT = { beam: Mat({ color: 0xc9d0d8, metalness: 0.35, roughness: 0.42 }), bracket: Mat({ color: 0x7d8894, metalness: 0.3, roughness: 0.5 }), foot: Mat({ color: 0x23262b, roughness: 0.8 }), steel: Mat({ color: 0x9aa3ae, metalness: 0.6, roughness: 0.35 }),
  on: Mat({ color: 0xf59a35, metalness: 0.2, roughness: 0.45 }), from: Mat({ color: 0x4a90d9, metalness: 0.2, roughness: 0.45 }) };
const edgeMat = new THREE.LineBasicMaterial({ color: 0x4d5763, transparent: true, opacity: 0.55 });
const wallMat = new THREE.MeshStandardMaterial({ color: 0x59616b, roughness: 1, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
const cache = new Map();
function geo(s) { // gleiche Form nur einmal aufbauen, Länge über die Skalierung
  const k = JSON.stringify([s.outline, s.circles]); let g = cache.get(k);
  if (!g) {
    const sh = new THREE.Shape(s.outline.map(([x, y]) => new THREE.Vector2(x, y)));
    for (const [x, y, r] of s.circles) { const h = new THREE.Path(); h.absarc(x, y, r, 0, Math.PI * 2, true); sh.holes.push(h); }
    const m = new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false, curveSegments: LITE ? 5 : 10 });
    g = { m, e: new THREE.EdgesGeometry(m, 30) }; if (cache.size > 400) cache.clear(); cache.set(k, g);
  }
  return g;
}
/** Farbe nach Auslastung: blau (wenig) über grün und gelb nach rot (zu viel) */
const heat = (r) => new THREE.Color().setHSL(Math.max(0, 0.6 - Math.min(1.05, r) * 0.57), 0.75, 0.55);
const heatMat = new Map(), heatOf = (r) => { const k = Math.round(Math.min(1.1, r) * 20); let x = heatMat.get(k); if (!x) heatMat.set(k, x = Mat({ color: heat(k / 20), roughness: 0.5 })); return x; };
const plateMat = new Map(), plateOf = (s) => { const k = `${s.color}|${s.opacity}`; let x = plateMat.get(k); if (!x) plateMat.set(k, x = Mat({ color: s.color, roughness: 0.6, transparent: s.opacity < 1, opacity: s.opacity, depthWrite: s.opacity >= 1 })); return x; };
const machMat = new THREE.MeshStandardMaterial({ color: 0x5d7fa3, transparent: true, opacity: 0.3, depthWrite: false, roughness: 0.7 }), ptMat = new THREE.MeshBasicMaterial({ color: 0xf59a35, depthTest: false, transparent: true });
const m4 = (s) => new THREE.Matrix4().makeBasis(new THREE.Vector3(...s.u), new THREE.Vector3(...s.v), new THREE.Vector3(...s.d)).setPosition(...s.o).multiply(new THREE.Matrix4().makeScale(1, 1, s.len));
const tmp = new THREE.Vector3(), nm = new THREE.Matrix3();
/** Kleinteile (Winkel, Füße) zu einem Netz je Farbe zusammenlegen */
function join3(o, g, m) { nm.getNormalMatrix(m); const p = g.attributes.position, q = g.attributes.normal; for (let i = 0; i < p.count; i++) { tmp.fromBufferAttribute(p, i).applyMatrix4(m); o.p.push(tmp.x, tmp.y, tmp.z); tmp.fromBufferAttribute(q, i).applyNormalMatrix(nm); o.n.push(tmp.x, tmp.y, tmp.z); } }
/** Körper eines Modells in eine Gruppe legen; pick(s) liefert das Material oder null zum Weglassen, isNew(s) die gerade dazugekommenen */
function fill(to, pick, isNew) {
  const pts = { old: [], neu: [] }, small = new Map(); fresh = null;
  for (const s0 of solids(M)) {
    const mat = pick(s0); if (!mat) continue; const s = LITE ? slim(s0) : s0, g = geo(s), mesh = new THREE.Mesh(g.m, mat), n = m4(s), now = isNew?.(s0); if (now && !fresh) to.add(fresh = new THREE.Group());
    if (s.kind !== "beam" && s.kind !== "plate" && !s.item) { const k = `${mat.uuid}${!!now}`; let o = small.get(k); if (!o) small.set(k, o = { mat, now, p: [], n: [] }); join3(o, g.m, n); } else {
    mesh.matrixAutoUpdate = false; mesh.matrix.copy(n); mesh.userData = s.kind === "beam" ? { beam: s.id } : s.item ? { item: s.item } : {}; if (s.kind === "plate" && s.opacity < 1) mesh.renderOrder = 2; (now ? fresh : to).add(mesh); }
    if (s.kind !== "bracket") { const p = g.e.attributes.position, o = now ? pts.neu : pts.old; for (let i = 0; i < p.count; i++) { tmp.fromBufferAttribute(p, i).applyMatrix4(n); o.push(tmp.x, tmp.y, tmp.z); } }
  }
  for (const o of small.values()) { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(o.n, 3)); (o.now ? fresh : to).add(own(new THREE.Mesh(g, o.mat))); }
  for (const [k, v] of Object.entries(pts)) if (v.length) { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); (k === "neu" ? fresh : to).add(own(new THREE.LineSegments(g, edgeMat))); } // alle Kanten in einem Zug
}
/** nur für dieses Bild gebaut: beim nächsten Aufbau wieder freigeben */
const own = (m) => { m.userData.own = true; return m; };
const clear = () => { group.traverse((m) => { if (m.userData.own) m.geometry.dispose(); }); group.clear(); };
const box = (w, d, h, x, y, z, mat) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, d, h), mat); b.position.set(x, y, z); return own(b); };
const topZ = () => { const p = M.plates.filter((q) => q.live).at(-1); return p ? p.o[2] + p.size[2] : st.h; };
const still = matchMedia("(prefers-reduced-motion:reduce)").matches;
function draw() {
  clear(); const steps = tab === "steps" && G, normal = (s) => (s.kind === "plate" ? (showPlates && !loadView ? plateOf(s) : null) : s.id === joinFrom ? MAT.from : s.id === sel ? MAT.on : loadView && s.kind === "beam" && A && !A.ohne ? heatOf(A.util.get(s.id) ?? 0) : MAT[s.kind]);
  fill(group, steps ? (s) => { const k = G.of(s); return k > stepNo ? null : k === stepNo && stepNo > 0 ? MAT.on : s.kind === "plate" ? plateOf(s) : MAT[s.kind]; } : normal, steps && stepNo > 0 && !still ? (s) => G.of(s) === stepNo : null); if (fresh) playFrom = performance.now();
  if (st.mach && !(steps && stepNo < G.length - 1)) { const m = st.mach, z = topZ(); if (!loadView) group.add(box(m.w, m.d, m.h, m.x, m.y, z + m.h / 2 + 12, machMat));
    m.pts.forEach(([x, y], i) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(28, 28, 12, 20), ptMat); own(c); c.rotation.x = Math.PI / 2; c.position.set(m.x + x, m.y + y, z + 7); c.renderOrder = 5; c.userData = { pt: i }; group.add(c); }); }
  if (loadView && A?.sls) bend();
  const { w, d } = st, pad = Math.max(w, d) * 0.35, dach = TEMPLATES[st.t].kind === "dach";
  const grid = new THREE.GridHelper(Math.ceil((Math.max(w, d) + 2 * pad) / 500) * 500, Math.ceil((Math.max(w, d) + 2 * pad) / 500) * 2, 0x414a55, 0x2e343c); grid.rotation.x = Math.PI / 2; own(grid); grid.position.set(w / 2, d / 2, -1); group.add(grid);
  if (dach && !TEMPLATES[st.t].free) { const H = Math.max(...M.beams.map((q) => q.p[2])) + 350, wall = new THREE.Mesh(new THREE.PlaneGeometry(w + 2 * pad, H), wallMat); own(wall); wall.rotation.x = Math.PI / 2; wall.position.set(w / 2, -2, H / 2); group.add(wall); }
  wake();
}
/** Biegelinie stark vergrößert */
function bend() {
  const u = A.sls, big = Math.max(...A.P.sys.n ? [...A.P.by.values()].flatMap((B) => B.ts.map((n) => Math.hypot(u[n.u], u[n.u + 1], u[n.u + 2]))) : [1]), f = Math.min(200, Math.max(st.w, st.d) * 0.06 / Math.max(big, 0.05)), pts = [];
  for (const B of A.P.by.values()) for (let i = 0; i + 1 < B.ts.length; i++) for (const n of [B.ts[i], B.ts[i + 1]]) pts.push(...n.p.map((x, k) => x + u[n.u + k] * f));
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3)); const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false })); l.renderOrder = 6; group.add(own(l)); view.scale = f;
}
function fit() { const H = Math.max(st.h, st.mach && M ? topZ() + st.mach.h : 0, ...(M ? M.beams.filter((q) => !q.tilt && q.d[2] > 0.9).map((q) => q.p[2] + q.len) : [])); const low = $("stage").clientHeight < 560 && tab !== "steps"; view.t.set(st.w / 2, st.d / 2, H * (low ? 0.38 : 0.47)); view.dist = (low ? 0.58 : 0.5) * Math.hypot(st.w, st.d, H) * 1.12 / Math.tan(cam.fov * Math.PI / 360) / Math.min(1, cam.aspect * 0.94); wake(); }
function place() { const c = Math.cos(view.el); cam.position.set(view.t.x + view.dist * c * Math.cos(view.az), view.t.y - view.dist * c * Math.sin(-view.az), view.t.z + view.dist * Math.sin(view.el)); cam.lookAt(view.t); cam.updateMatrixWorld(); }
// Vordach: die Vorderseite liegt bei großem y, alle anderen bei kleinem y
const dachT = () => TEMPLATES[st.t].kind === "dach", home = () => { view.az = dachT() ? 0.98 : -1.02; view.el = dachT() ? 0.26 : 0.42; fit(); };
const toScreen = (p) => { const v = new THREE.Vector3(...p).project(cam), r = $("stage"); return [(v.x + 1) / 2 * r.clientWidth, (1 - v.y) / 2 * r.clientHeight]; };

/* Maße am Modell: antippen und ändern */
const DIM = { w: ["Breite", "w"], d: ["Tiefe", "d"], h: ["Höhe", "h"] };
for (const k of ["w", "d", "h"]) { const b = el("button", { id: `dim-${k}` }); b.append(el("span", {}, el("small", { textContent: DIM[k][0] }), el("i", { style: "font-style:normal" }))); b.onclick = () => openDim(k); $("labels").append(b); }
function placeLabels() {
  tags(); if (tab === "steps" || tab === "calc") { for (const k of ["w", "d", "h"]) $(`dim-${k}`).hidden = true; return; } for (const k of ["w", "d", "h"]) $(`dim-${k}`).hidden = false;
  const { w, d, h } = st, front = dachT() ? d : 0, W = $("stage").clientWidth, H = $("stage").clientHeight;
  const at = { w: [w / 2, front, 0], d: [w, d / 2, 0], h: [0, front, h * 0.55] }, taken = [];
  if (Math.cos(view.az) < 0) at.d[0] = 0, at.h[0] = w;
  for (const k of ["h", "w", "d"]) {
    const b = $(`dim-${k}`), [x, y] = toScreen(at[k]), bw = b.offsetWidth; let px = Math.min(W - bw - 8, Math.max(8, x - bw / 2 + (k === "h" ? -60 * Math.sign(W / 2 - x) * -1 : 0))), py = Math.min(H - 158, Math.max(50, y + (k === "h" ? -22 : 6)));
    for (const [tx, ty, tw] of taken) if (Math.abs(py - ty) < 34 && px < tx + tw + 6 && tx < px + bw + 6) py = ty > 90 ? ty - 38 : ty + 38;
    taken.push([px, py, bw]); b.style.transform = `translate(${px}px,${py}px)`;
  }
}
/** Last je Fuß am Modell, solange die Belastung gezeigt wird */
function tags() {
  const want = loadView && A?.feet?.length ? A.feet : [], have = $("labels").querySelectorAll(".tag"); have.forEach((e, i) => { if (i >= want.length) e.remove(); });
  want.forEach((f, i) => { const e = have[i] ?? $("labels").appendChild(el("i", { className: "tag" })); e.textContent = `${Math.round(f.kg)} kg`; const [x, y] = toScreen([f.p[0], f.p[1], 0]); e.style.transform = `translate(${x - e.offsetWidth / 2}px,${y + 4}px)`; });
}
function paint(now) {
  asked = false; if (!renderer) return; place();
  if (fresh) { const t = (now - playFrom) / 1800; if (t < 3) { const f = t % 1; fresh.position.z = 260 * (1 - Math.min(1, f / 0.45)) ** 2; wake(); } else fresh.position.z = 0; }
  renderer.render(scene, cam); placeLabels();
  // wird es beim Drehen zäh, lieber etwas gröber zeichnen als ruckeln
  const dt = now - last; last = now; if (dt > 34 && dt < 400) slow++; else if (dt < 25) slow = Math.max(0, slow - 1); if (slow > 8 && ratio > 0.8) { slow = 0; ratio = Math.max(0.75, ratio - 0.35); size(true); }
}
function size(keep) { const r = $("stage"); if (!renderer || !r.clientWidth) return; renderer.setPixelRatio(ratio); renderer.setSize(r.clientWidth, r.clientHeight, false); cam.aspect = r.clientWidth / r.clientHeight; cam.updateProjectionMatrix(); if (keep === true) wake(); else fit(); }

/* Maus und Finger: ziehen dreht, zwei Finger/Rad zoomt, rechte Taste verschiebt, antippen wählt */
const ptr = new Map(); let moved = 0, pinch = 0, grab = null;
const cv = $("cv");
cv.addEventListener("contextmenu", (e) => e.preventDefault());
cv.addEventListener("pointerdown", (e) => { cv.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); if (ptr.size === 1) { moved = 0; grab = tab === "steps" ? null : pointAt(e); if (grab) { past.push(copy(st)); future = []; } } pinch = 0; });
cv.addEventListener("pointermove", (e) => {
  const p = ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; moved += Math.abs(dx) + Math.abs(dy); ptr.set(e.pointerId, [e.clientX, e.clientY]);
  if (moved < 6) return;
  if (grab && ptr.size === 1) { slide(e); return; }
  if (ptr.size === 1 && !(e.buttons & 6)) { view.az -= dx * 0.008; view.el = Math.min(1.5, Math.max(-0.2, view.el + dy * 0.008)); }
  else { const k = view.dist * Math.tan(cam.fov * Math.PI / 360) * 2 / cv.clientHeight / ptr.size, m = cam.matrixWorld.elements; view.t.addScaledVector(new THREE.Vector3(m[0], m[1], m[2]), -dx * k).addScaledVector(new THREE.Vector3(m[4], m[5], m[6]), dy * k);
    if (ptr.size === 2) { const [a, b] = [...ptr.values()], q = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(pinch / q); pinch = q; } }
  wake();
});
/** Maschinenfuß unter dem Finger */
function pointAt(e) { if (!st.mach) return null; const r = cv.getBoundingClientRect(), touch = e.pointerType !== "mouse" ? 30 : 16, z = topZ(); let best = null; st.mach.pts.forEach(([x, y], i) => { const [a, c] = toScreen([st.mach.x + x, st.mach.y + y, z]), k = Math.hypot(a - e.clientX + r.left, c - e.clientY + r.top); if (k < touch && (!best || k < best.k)) best = { i, k }; }); return best && { i: best.i }; }
function slide(e) { const r = cv.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam); const p = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -topZ()), new THREE.Vector3()); if (!p) return; const m = st.mach, g = (v, hi) => Math.min(hi - 15, Math.max(15, Math.round(v / 5) * 5)); change(() => { m.pts[grab.i] = [g(p.x, st.w) - m.x, g(p.y, st.d) - m.y]; }, { live: true }); hint(`Fuß ${grab.i + 1}: ${num(m.x + m.pts[grab.i][0])} mm von links, ${num(m.y + m.pts[grab.i][1])} mm von vorn`); }
const end = (e) => { if (grab && moved < 6) past.pop(); if (grab && moved >= 6) { hint(); $("undo").disabled = false; } grab = null; if (ptr.delete(e.pointerId) && e.type === "pointerup" && moved < 6 && !ptr.size) tap(e); };
cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
const zoom = (f) => { view.dist = Math.min(40000, Math.max(200, view.dist * f)); wake(); };
cv.addEventListener("wheel", (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.001)); }, { passive: false });
function tap(e) {
  const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; place();
  let hit = null; // dünne Profile auch knapp daneben treffen
  for (const [ox, oy] of [[0, 0], [6, 0], [-6, 0], [0, 6], [0, -6], [11, 11], [-11, -11], [11, -11], [-11, 11]]) { ray.setFromCamera(new THREE.Vector2((x + ox) / r.width * 2 - 1, 1 - (y + oy) / r.height * 2), cam); hit = ray.intersectObjects(group.children.filter((m) => m.userData.beam)).at(0)?.object.userData.beam ?? null; if (hit) break; }
  if (tab === "steps") return;
  if (joinFrom) { if (hit) join(hit); return; }
  if (!hit) { ray.setFromCamera(new THREE.Vector2(x / r.width * 2 - 1, 1 - y / r.height * 2), cam); const it = ray.intersectObjects(group.children.filter((m) => m.isMesh))[0]?.object.userData.item; if (it) { openItem(it, x, y); return; } }
  if (hit) { const q = M.beams.find((b) => b.id === hit); if (q.item) openItem(q.item, x, y, hit); else openBeam(hit, x, y); } else closePop();
}

/* ---------- kleine Fenster an der Arbeitsstelle, rechts dazu das bewegte Bild ---------- */
let help = null;
function setHelp(pic, title, text) { if (help?.pic === pic) return; help = pic ? { pic, node: card(pic, title, text) } : null; $("panel").querySelector(".help")?.remove(); if (help) { $("panel").prepend(help.node); $("panel").scrollTop = 0; if (matchMedia("(max-width:820px)").matches && scrollY > 0) scrollTo(0, 0); } }
const card = (pic, title, text) => { const c = el("section", { className: "help" }); c.innerHTML = Bild[pic](); c.append(el("b", { textContent: title }), el("p", { textContent: text })); return c; };
function closePop() { setHelp(null); $("pop").hidden = true; const was = sel || joinFrom; sel = joinFrom = null; hint(); if (was && M) draw(); }
function openPop(x, y, title, text, ...kids) {
  const p = $("pop"), s = $("stage"); p.replaceChildren(el("h3", { textContent: title }), el("button", { className: "x", textContent: "×", ariaLabel: "Schließen", onclick: closePop }), ...(text ? [el("p", { textContent: text })] : []), ...kids); p.hidden = false;
  p.style.left = `${Math.max(12, Math.min(s.clientWidth - p.offsetWidth - 12, x + 24))}px`; p.style.top = `${Math.max(12, Math.min(s.clientHeight - p.offsetHeight - 12, y - 40))}px`;
}
/** Zahl mit Schieber: Vorschau sofort, ein Rückgängig-Schritt je Öffnen */
function number(id, value, [lo, hi], set, unit = "mm") {
  let first = true; const n = el("input", { type: "number", id, value: Math.round(value), min: Math.ceil(lo), max: Math.floor(hi), inputMode: "decimal" }), r = el("input", { type: "range", min: Math.ceil(lo), max: Math.floor(hi), step: 1, value: Math.round(value), ariaLabel: "Schieber" });
  const go = (v) => { if (!(v >= Math.ceil(lo) && v <= Math.floor(hi))) { n.setAttribute("aria-invalid", "true"); note.textContent = `Möglich sind ${Math.ceil(lo)} bis ${Math.floor(hi)} ${unit}.`; return; } n.removeAttribute("aria-invalid"); note.textContent = ""; change((s) => set(s, v), { live: !first }); first = false; };
  const note = el("p", { style: "color:#ffd166;margin:0" });
  n.oninput = () => { go(+n.value); if (+n.value) r.value = n.value; }; r.oninput = () => { n.value = r.value; go(+r.value); }; n.onkeydown = (e) => { if (e.key === "Enter") closePop(); };
  return [el("div", { className: "num" }, n, unit), r, note];
}
/** Maß ändern: die Maschine bleibt an ihrer Stelle, rückt aber mit, wenn es zu eng wird */
function resize(s, k, v) { const old = s[k]; s[k] = v; if (s.mach && k !== "h") { const a = k === "w" ? "x" : "y", j = k === "w" ? 0 : 1; s.mach[a] *= v / old; for (const p of s.mach.pts) p[j] = Math.min(v - 15 - s.mach[a], Math.max(15 - s.mach[a], p[j])); } if (k === "w" && s.crossX) s.crossX = s.crossX.map((x) => x * v / old); }
function openDim(k) {
  setHelp("size", "Maß ändern", "Zahl eintippen oder Schieber ziehen. Das Gestell ändert sich sofort.");
  sel = joinFrom = null; draw(); const [x, y] = [$(`dim-${k}`).getBoundingClientRect(), $("stage").getBoundingClientRect()].reduce((a, b) => [a.left - b.left, a.top - b.top]);
  openPop(x, y, `${DIM[k][0]} außen`, dachT() && k === "h" ? "Oberkante vorn, vom Boden" : "", ...number("dimin", st[k], TEMPLATES[st.t].lim[k], (s, v) => resize(s, k, v)));
  if (matchMedia("(pointer:fine)").matches) $("dimin").select();
}
function openBeam(id, x, y) {
  setHelp("beam", "Profil ändern", "Verstärken, entfernen oder etwas daran ansetzen.");
  joinFrom = null; sel = id; draw(); const q = M.beams.find((b) => b.id === id), S = SYSTEMS[st.sys]; if (!q) return;
  const acts = el("div", { className: "acts" }), kids = [], u = A?.util.get(id), sag = A?.P.by?.get(id)?.sag;
  if (u !== undefined) kids.push(el("p", { textContent: `Ausgelastet zu ${Math.round(u * 100)} %${sag ? `, biegt sich ${num(r1(sag))} mm durch` : ""}` }));
  if (q.extra && !q.extra.dir) { const A = M.beams.find((b) => b.id === q.extra.a), B = M.beams.find((b) => b.id === q.extra.b), s = strut(A, B, q.extra.at, S.b); if (s) kids.push(el("p", { textContent: "Abstand vom Anfang bis Mitte Strebe", style: "margin-bottom:4px" }), ...number("strutin", q.extra.at, s.range, (z, v) => { z.extras.find((e) => e.id === id).at = v; })); }
  if (q.extra?.dir) { const range = stub(M.beams.find((b) => b.id === q.extra.a), q.extra, S.b)?.range; kids.push(el("p", { textContent: "Länge" }), ...number("lenin", q.extra.len, [50, 3000], (z, v) => { z.extras.find((e) => e.id === id).len = v; })); if (range) kids.push(el("p", { textContent: "Abstand vom Anfang" }), ...number("atin", q.extra.at, range, (z, v) => { z.extras.find((e) => e.id === id).at = v; })); }
  if (!q.tilt) acts.append(el("button", { textContent: "Strebe von hier einsetzen", onclick: () => { joinFrom = id; sel = null; $("pop").hidden = true; hint("Jetzt das gegenüberliegende Profil antippen"); draw(); } }));
  if (!q.tilt) acts.append(el("button", { textContent: "Profil hier frei ansetzen", onclick: () => openStub(id, x, y) }));
  if (/^sparren/.test(id)) acts.append(el("button", { textContent: q.dbl ? "Alle Sparren einfach" : "Alle Sparren doppelt hoch", onclick: () => { change((s) => { s.bigRafter = !q.dbl; }); openBeam(id, x, y); } }));
  else if (/^h?stuetze/.test(id)) acts.append(el("button", { textContent: q.dbl ? "Alle Stützen einfach" : "Alle Stützen doppelt tief", onclick: () => { change((s) => { s.bigPost = !q.dbl; }); openBeam(id, x, y); } }));
  else if (!q.tilt && !/^p_/.test(id)) acts.append(el("button", { textContent: q.dbl ? `Einfaches Profil ${S.b}×${S.b} nehmen` : `Stärker machen: ${S.b}×${2 * S.b}`, onclick: () => { change((s) => { s.doubled[id] = !q.dbl; const pair = { v: "h", h: "v" }[id.at(-1)]; if (st.t === "gestell" && /^oben_[vh]$/.test(id)) s.doubled[id.slice(0, -1) + pair] = !q.dbl; }); openBeam(id, x, y); } }));
  acts.append(el("button", { textContent: "Entfernen", onclick: () => { change((s) => { if (q.extra) s.extras = s.extras.filter((e) => e.id !== id); else s.removed.push(id); }); closePop(); } }));
  openPop(x, y, q.name, `${S.b}×${q.dbl ? 2 * S.b : S.b} ${S.type}, ${num(r1(q.len))} mm`, ...kids, acts);
}
function join(id) {
  const A = M.beams.find((b) => b.id === joinFrom), B = M.beams.find((b) => b.id === id), L = A && B ? Math.min(A.len, B.len) : 0;
  if (!strut(A, B, L / 2, SYSTEMS[st.sys].b)) { hint("Das passt nicht: die beiden Profile müssen sich gerade gegenüberliegen. Tippe ein anderes an."); return; }
  const nid = `x${Date.now()}`; change((s) => { s.extras.push({ id: nid, a: joinFrom, b: id, at: Math.round(L / 2) }); }); joinFrom = null; hint();
  const q = M.beams.find((b) => b.id === nid), p = toScreen(q.p.map((v, i) => v + q.d[i] * q.len / 2)); openBeam(nid, ...p);
}
const hint = (t) => { $("hint").textContent = t ?? (matchMedia("(pointer:fine)").matches ? "Maß oder Profil anklicken zum Ändern, ziehen zum Drehen" : "Maß oder Profil antippen, wischen zum Drehen"); };

/** Freies Profil: Richtung wählen, danach Länge und Lage einstellen */
function openStub(id, x, y) {
  const q = M.beams.find((b) => b.id === id), k = q.d.findIndex((v) => Math.abs(v) > 0.9), names = [["nach links", [-1, 0, 0]], ["nach rechts", [1, 0, 0]], ["nach vorn", [0, -1, 0]], ["nach hinten", [0, 1, 0]], ["nach oben", [0, 0, 1]], ["nach unten", [0, 0, -1]]]; if (dachT()) { names[2][0] = "zur Wand"; names[3][0] = "nach vorn"; }
  openPop(x, y, "In welche Richtung?", "", el("div", { className: "acts two" }, ...names.filter(([, d]) => !d[k]).map(([t, dir]) => el("button", { textContent: t, onclick: () => { const nid = `x${Date.now()}`; change((s) => { s.extras.push({ id: nid, a: id, at: Math.round(q.len / 2), dir, len: 300 }); }); openBeam(nid, x, y); } }))));
}

/* ---------- Werkzeuge unten in der 3D-Ansicht ---------- */
const uid = () => `i${Date.now().toString(36)}${Math.floor(Math.random() * 99)}`;
const mats = (id, list, val, set) => pick(id, "Material", val, list.map((m) => [m, MATS[m].name]), set);
function pick(id, label, val, opts, set) { const s = el("select", { id }, ...opts.map(([v, t]) => el("option", { value: v, textContent: t, selected: String(v) === String(val) }))); s.onchange = () => { change((z) => set(z, s.value)); s.dispatchEvent(new Event("done")); }; return el("label", {}, label, s); }
function field(id, label, val, lo, hi, set, unit = "") { const n = el("input", { type: "number", id, value: Math.round(val * 100) / 100, min: lo, max: hi, inputMode: "decimal" }); let first = true; n.oninput = () => { const v = +n.value; if (n.value === "" || !(v >= lo && v <= hi)) { n.setAttribute("aria-invalid", "true"); return; } n.removeAttribute("aria-invalid"); change((s) => set(s, v), { live: !first }); first = false; }; n.onkeydown = (e) => { if (e.key === "Enter") closePop(); }; return el("label", {}, `${label}${unit ? ` in ${unit}` : ""}`, n); }
const tog = (id, label, val, set) => { const c = el("input", { type: "checkbox", id, checked: val }); c.onchange = () => change((z) => set(z, c.checked)); return el("label", { className: "tog" }, c, label); };
const grid = (...k) => el("div", { className: "opts" }, ...k), near = (b) => { const r = $(b).getBoundingClientRect(), s = $("stage").getBoundingClientRect(); return [r.left - s.left - 24, r.top - s.top - 400]; };
function dock() {
  const tool = (id, icon, label, fn) => el("button", { id, onclick: fn }, svg(TOOL[icon]), label);
  $("dock").replaceChildren(tool("d-add", "plus", "Element", openAdd), tool("d-form", "size", "Ausführung", openForm), tool("d-load", "load", dachT() ? "Schnee und Wind" : "Last und Maschine", openLoad));
}
const html = (t) => { const d = document.createElement("template"); d.innerHTML = t; return d.content.firstChild; };
/** Katalog der Elemente */
function openAdd() {
  closePop(); const T = TEMPLATES[st.t], list = Object.entries(ITEMS).filter(([k, I]) => I.where(T, st.t, st) && !(I.once && st.items.some((i) => i.k === k)));
  openPop(...near("d-add"), "Was kommt dazu?", "", el("div", { className: "acts" }, ...list.map(([k, I]) => el("button", { id: `add-${k}`, className: "pic1", onclick: () => (I.choose === "face" || I.choose === "side" ? openWhere(k) : addItem({ k })) }, html(Bild.item(k)), el("b", { textContent: I.name }), el("small", { textContent: I.text })))), el("p", { textContent: "Einzelne Profile: ein Profil antippen und „Strebe“ oder „frei ansetzen“ wählen.", style: "margin:8px 0 0" }));
}
function openWhere(k) {
  const I = ITEMS[k], T = TEMPLATES[st.t], faces = I.choose === "side" ? { l: "links", r: "rechts" } : T.kind ? (T.free ? { v: "vorn", h: "hinten", l: "an beiden Seiten" } : { v: "vorn" }) : FACES, free = Object.entries(faces).filter(([f]) => !st.items.some((i) => (i.face ?? i.side) === f && (i.k === k || (["wand", "tuer"].includes(k) && ["wand", "tuer"].includes(i.k)))));
  openPop(...near("d-add"), `${I.name}: wo?`, free.length ? "" : "Hier ist schon überall etwas eingesetzt.", el("div", { className: "acts two" }, ...free.map(([f, t]) => el("button", { textContent: t, onclick: () => addItem({ k, [I.choose === "side" ? "side" : "face"]: f }) }))));
}
function addItem(it) { const id = uid(); change((s) => { s.items.push({ id, ...it }); }); const r = $("stage"); if (it.k === "aufsatz") fit(); openItem(id, r.clientWidth * 0.62, 90); if (M.notes.length) hint(M.notes[0]); }
/** Fenster zu einem Element: einstellen oder entfernen */
function openItem(id, x, y, beam) {
  const it = st.items.find((i) => i.id === id); if (!it) return; joinFrom = null; sel = beam ?? M.beams.find((b) => b.item === id)?.id ?? null; draw(); const I = ITEMS[it.k], kids = [], me = (s) => s.items.find((i) => i.id === id);
  if (I.mats) kids.push(mats("itmat", I.mats, it.mat ?? I.mats[0], (s, v) => { me(s).mat = v; }));
  if (it.k === "boden") { const z = M.plates.find((p) => p.item === id)?.o[2] ?? st.h / 2; kids.push(el("p", { textContent: "Höhe über dem Boden" }), ...number("itz", it.z ?? z, [120, st.h - 80], (s, v) => { me(s).z = v; })); }
  const acts = el("div", { className: "acts", style: "margin-top:8px" }); if (beam) acts.append(el("button", { textContent: "Nur dieses Profil bearbeiten", onclick: () => openBeam(beam, x, y) }));
  acts.append(el("button", { textContent: "Element entfernen", onclick: () => { change((s) => { s.items = s.items.filter((i) => i.id !== id); }); closePop(); } }));
  openPop(x, y, `${I.name}${it.face || it.side ? ` ${dachT() && it.face === "l" ? "an den Seiten" : FACES[it.face ?? it.side]}` : ""}`, "", ...kids, acts);
}
/** Ausführung: Profil, Material, Stützen, Füße */
function openForm() {
  closePop(); setHelp("form", "Ausführung wählen", "Dickere Profile tragen mehr. Alles andere passt sich an."); const T = TEMPLATES[st.t], again = (fn) => (s, v) => { fn(s, v); setTimeout(openForm); }, k = [pick("sys", "Profilgröße", st.sys, systemsFor(st.t).map(([v, s]) => [v, `${s.name}: ${s.use}`]), (s, v) => { s.sys = v; })];
  if (T.kind) {
    if (!T.free && st.t === "vordach") k.push(pick("mount", "Getragen von", st.mount, [["stuetzen", "Stützen vorn"], ["streben", "Streben zur Wand"]], again((s, v) => { s.mount = v; s.items = s.items.filter((i) => i.k === "rinne"); })));
    k.push(pick("posts", st.mount === "streben" ? "Streben" : "Stützen", st.posts, [2, 3, 4, 5, 6, 7].map((n) => [n, `${n} Stück`]), (s, v) => { s.posts = +v; }), pick("slope", "Neigung", st.slope, [5, 10, 15, 20].map((n) => [n, `${n}°`]), (s, v) => { s.slope = +v; }));
  } else { if (st.levels) k.push(pick("levels", "Böden", st.levels, [2, 3, 4, 5, 6, 7].map((n) => [n, `${n} Böden`]), (s, v) => { s.levels = +v; }));
    k.push(pick("base", "Steht auf", st.base, [["fuss", "Stellfüßen"], ["rolle", "Rollen"], ["ohne", "direkt am Boden"]], (s, v) => { s.base = v; })); }
  if (T.mats.length) k.push(pick("mat", T.plateName, st.plates ? st.mat : "", [...T.mats.map((m) => [m, MATS[m].name]), ["", "ohne"]], (s, v) => { s.plates = !!v; if (v) s.mat = v; }));
  if (!T.kind) k.push(tog("wallfix", "An der Wand befestigt", st.wallfix, (s, v) => { s.wallfix = v; }));
  openPop(...near("d-form"), "Ausführung", "", grid(...k));
}
/** Last: Maschine mit Füßen, Zusatzlast, Schnee, Wind und Wand */
function openLoad() {
  closePop(); if (TEMPLATES[st.t].kind) setHelp("snow", "Schnee und Wind", "Damit prüft das Programm, ob dein Dach hält."); else setHelp("machine", "Maschine daraufstellen", "Gewicht eintragen, dann die orangen Füße an die richtige Stelle ziehen."); const T = TEMPLATES[st.t], m = st.mach; let kids;
  if (T.kind) kids = [grid(pick("zone", "Schneelastzone", st.zone, Object.keys(SNOW).map((z) => [z, `Zone ${z}`]), (s, v) => { s.zone = v; }), field("alt", "Höhe über dem Meer", st.alt, 0, 1500, (s, v) => { s.alt = v; }, "m"), pick("wind", "Windzone", st.wind, Object.entries(WIND).map(([k, v]) => [k, v[0]]), (s, v) => { s.wind = v; }),
    ...(T.free ? [] : [field("above", "Hauswand darüber", st.above, 0, 20, (s, v) => { s.above = v; }, "m"), pick("wall", "Wand aus", st.wall, Object.entries(WALLS).map(([k, w]) => [k, w.name]), (s, v) => { s.wall = v; })])), el("p", { textContent: "Die Zonen deines Orts findest du mit der Suche „Schneelastzone“ und „Windzone“ plus Landkreis.", style: "margin:8px 0 0" })];
  else {
    const k = [field("load", T.loadName, st.load, 0, 5000, (s, v) => { s.load = v; }, "kg")];
    if (m) k.push(field("mkg", "Maschinengewicht", m.kg, 0, 20000, (s, v) => { s.mach.kg = v; }, "kg"), field("mw", "Breite", m.w, 50, 5000, (s, v) => { s.mach.w = v; }, "mm"), field("md", "Tiefe", m.d, 50, 3000, (s, v) => { s.mach.d = v; }, "mm"), field("mh", "Höhe", m.h, 50, 4000, (s, v) => { s.mach.h = v; }, "mm"), pick("mn", "Aufstellpunkte", m.pts.length, [3, 4, 6].map((n) => [n, `${n} Füße`]), (s, v) => { s.mach = machine(s.mach, s, +v); }));
    kids = [grid(...k), el("div", { className: "acts", style: "margin-top:8px" }, el("button", { id: "mach", textContent: m ? "Maschine entfernen" : "Maschine oder Gerät daraufstellen", onclick: () => { change((s) => { s.mach = m ? null : machine({ kg: 80, w: Math.min(500, s.w), d: Math.min(400, s.d), h: 400 }, s); s.crossX = null; }); openLoad(); fit(); } })), ...(m ? [el("p", { textContent: "Die orangen Punkte sind die Maschinenfüße. Du kannst sie im Bild verschieben.", style: "margin:8px 0 0" })] : [])];
  }
  openPop(...near("d-load"), T.kind ? "Schnee und Wind" : "Last und Maschine", "", ...kids);
}
function view3() {
  closePop();
  openView({ st, name: TEMPLATES[st.t].name, onWall: dachT() && !TEMPLATES[st.t].free, save, solids: () => solids(M), done: () => setTimeout(() => size(true), 60) });
}

/* ---------- Rechte Leiste: Ergebnisse und Hilfe ---------- */
for (const [k, T] of Object.entries(TEMPLATES)) $("tpl").append(el("button", { id: `t-${k}`, onclick: () => { if (st.t === k) return; closePop(); change((s) => { for (const x of Object.keys(s)) delete s[x]; Object.assign(s, start(k)); }); if (tab === "steps") setTab("sum"); home(); $(`t-${k}`).scrollIntoView({ inline: "center", block: "nearest" }); } }, svg(ICONS[k]), el("b", { textContent: T.name }), el("small", { textContent: T.hint })));
const TABS = { sum: "Übersicht", calc: "Berechnung", list: "Stückliste", steps: "Aufbau" };
for (const [k, t] of Object.entries(TABS)) $("tabs").append(el("button", { id: `tab-${k}`, role: "tab", textContent: t, onclick: () => setTab(k) }));
function setTab(k) { closePop(); tab = k; loadView = k === "calc"; if (k === "steps") stepNo = 0; panel(); draw(); }
const FIX = { double: "Stärkeres Profil nehmen", sys: "Größeres Profil nehmen", rafters: "Einen Sparren mehr", posts: "Eine Stütze mehr", bigpost: "Stützen doppelt tief", mitte: "Mittelstütze einsetzen", brace: "Eckstreben einsetzen", dowels: "Mehr Wandanker", cross: "Profile darunter setzen", bolt: "Stützen durchschrauben", wallfix: "An der Wand befestigen", undo: "Zurücknehmen" };
const price = (p) => el("td", { className: "r", textContent: FROM_SHOP ? "" : p === null ? "offen" : eur(p) });
const row = (cells, ids) => { const r = el("tr", {}, ...cells); if (ids) { r.dataset.ids = ids.join(" "); r.onclick = () => show(ids); } return r; };
const table = (...r) => el("table", {}, ...r), sec = (t, ...k) => el("section", {}, ...(t ? [el("h2", { textContent: t })] : []), ...k);
function checkCard(c, bar) {
  const e = el("div", { className: `chk ${c.level}` }, svg(CHECK[c.level]), el("p", {}, el("b", { textContent: c.title }), c.text));
  if (bar && c.value) { const p = Math.round(c.value * 100); e.append(el("div", { className: "bar", role: "img", ariaLabel: `${p} Prozent` }, el("i", { style: `width:${Math.min(100, p)}%` }))); }
  const a = el("div", { className: "do" }); if (c.fix) a.append(el("button", { textContent: FIX[c.fix], onclick: () => { closePop(); if (c.fix === "undo") back(); else change((s) => { applyFix(s, c, M); }); } })); if (c.beam) a.append(el("button", { textContent: "Zeigen", onclick: () => show([c.beam]) }));
  if (a.childElementCount) e.append(a); return e;
}
function panel() {
  for (const k of Object.keys(TABS)) $(`tab-${k}`).setAttribute("aria-selected", String(k === tab)); document.body.dataset.tab = tab; if (!L || !A) return;
  const all = [...A.rows, ...hints(M)], bad = all.filter((r) => r.level === "bad"), warn = all.filter((r) => r.level === "warn"), P = $("panel"), y = P.scrollTop, kids = [];
  if (tab === "sum") {
    const rest = L.open ? `, ${L.open} Positionen noch ohne Preis` : "";
    kids.push(el("section", { className: "sum" }, el("b", { id: "total", textContent: FROM_SHOP ? `${L.parts} Profile` : L.gross === null ? "Preis offen" : eur(L.gross) }), el("span", { textContent: `${FROM_SHOP ? `${num(L.meters)} m` : `${L.parts} Profile`}\n${num(L.kg)} kg Aluminium` }), el("small", { textContent: FROM_SHOP ? "Den Preis siehst du im Shop, bevor du bestellst." : L.gross === null ? `${L.open} Positionen noch ohne Preis` : `mit 19 % MwSt. ${L.ship.total === null ? "ohne Versand (auf Anfrage)" : `und ${eur(L.ship.total * 1.19)} Versand`}${rest}` })));
    const fixable = all.filter((r) => r.fix && r.fix !== "undo" && (r.level === "bad" || ["auflage", "kippen"].includes(r.id) && r.level === "warn")).length;
    kids.push(el("section", { className: `lamp ${bad.length ? "bad" : warn.length ? "warn" : "ok"}` }, svg(CHECK[bad.length ? "bad" : warn.length ? "warn" : "ok"]), el("p", {}, el("b", { textContent: bad.length ? `${bad.length === 1 ? "Ein Punkt passt" : `${bad.length} Punkte passen`} noch nicht` : A.ohne ? "Tragkraft nicht geprüft" : warn.length ? "Hält, mit Hinweis" : "Hält rechnerisch" }), `${Object.keys(A.mass).length ? `Alles zusammen wiegt ${num(Math.round(A.mass.total))} kg.` : ""}`), ...(fixable ? [el("button", { id: "fitall", className: "go", textContent: "Passend machen", onclick: () => { let done = []; closePop(); change((s) => { done = makeFit(s, build); }); hint(done.length ? `Geändert: ${done.join(", ")}` : "Von allein geht hier nichts. Bitte die Maße ändern."); } })] : [])));
    kids.push(...[...bad, ...warn].map((c) => checkCard(c)));
    kids.push(el("section", { className: "out" }, ...(FROM_SHOP ? [el("a", { id: "shop", className: "go shop", textContent: "Preis ansehen und bestellen", href: shopLink(M, L) })] : []), el("button", { id: "book", className: FROM_SHOP ? "" : "go", textContent: "Mappe mit Anleitung speichern", onclick: saveBook }), el("button", { id: "step", textContent: "STEP-Datei speichern", onclick: () => save(`${fileName()}.step`, stepText(), $("step")) }), ...(FROM_SHOP ? [] : [el("button", { id: "copy", textContent: "Bestellliste kopieren", onclick: copyList })])), el("p", { className: "note", textContent: FROM_SHOP ? "Testversion. Profile sind vereinfacht gezeichnet. Die Berechnung ist ein Richtwert und kein Standsicherheitsnachweis." : "Muster mit Beispieldaten. Preise „ab“ aus dem öffentlichen Angebot von motedis.com, abgerufen vom 21. bis 23.12.2026. Kein Angebot und keine Seite von Motedis. Profile sind vereinfacht gezeichnet. Die Berechnung ist ein Richtwert und kein Standsicherheitsnachweis." }));
  } else if (tab === "calc") {
    const m = A.mass, c = A.climate; kids.push(sec("", table(...[["Aluminium", m.frame], ["Platten", m.plates], ...(m.load ? [["Last darauf", m.load]] : []), ["Zusammen", m.total]].map(([t, v]) => row([el("td", { textContent: t }), el("td", { className: "r", textContent: `${num(Math.round(v * 10) / 10)} kg` })])))));
    if (c) kids.push(sec("Schnee und Wind", table(row([el("td", { textContent: "Schnee" }), el("td", { className: "r", textContent: `${num(Math.round(c.s * 102))} kg je m²` })]), row([el("td", { textContent: "Wind von unten" }), el("td", { className: "r", textContent: `${num(Math.round(-c.up * 102))} kg je m²` })])), ...(c.mu > 0.85 ? [el("p", { className: "note", textContent: "Vom Haus darüber kann Schnee auf das Dach wehen. Das ist mitgerechnet." })] : [])));
    kids.push(sec("Prüfung", ...all.map((r) => checkCard(r, true))), ...(A.ohne ? [] : [el("p", { className: "note", textContent: `Im Bild: Farbe zeigt die Auslastung (blau wenig, rot zu viel). Die weiße Linie zeigt die Verformung ${num(Math.round(view.scale || 1))}-fach vergrößert.` }), el("p", { className: "note", textContent: "Gerechnet wird das ganze Gestell als räumliches Stabwerk mit nachgiebigen Winkeln. Die Winkelwerte der 40er-Reihe stammen von item, die der anderen Größen sind geschätzt. Richtwert, kein Standsicherheitsnachweis." })]));
  } else if (tab === "list") {
    const S = SYSTEMS[st.sys], line = (b) => row([el("td", { textContent: `${b.n} ×` }), el("td", {}, b.name, ...(b.why ? [el("small", { textContent: b.why })] : [])), price(b.price)]), tot = (t, v, cls = "") => { const r = row([el("td", { colSpan: 2, textContent: t }), v === null ? el("td", { className: "r", textContent: "auf Anfrage" }) : price(v)]); r.className = `tot ${cls}`; return r; };
    kids.push(sec("Sägeliste", table(...L.cuts.map((c) => row([el("td", { textContent: `${c.n} × ${num(c.len)} mm` }), el("td", {}, `${S.b}×${c.dbl ? 2 * S.b : S.b}`, el("small", { textContent: c.names.join(", ") })), price(c.price)], c.ids)))), sec("Verbinder, Schrauben, Zubehör", table(...L.buy.map(line))), ...(L.other.length ? [sec(FROM_SHOP ? "Das besorgst du selbst" : "Nicht bei Motedis", table(...L.other.map(line)))] : []),
      ...(FROM_SHOP ? [] : [sec("Kosten", table(tot("Profile und Zubehör netto", L.sum), ...L.ship.rows.map(([t, v]) => tot(t, v)), ...(L.extra ? [tot("Nicht bei Motedis, soweit bekannt", L.extra)] : []), tot("Summe netto", L.net), tot("Summe mit 19 % MwSt.", L.gross, "big"))), el("p", { className: "note", textContent: `Versand nach der Preisliste von Motedis für Deutschland (Stand 22.12.2026), als Nettobetrag gerechnet.${L.open ? ` ${L.open} Positionen sind noch ohne Preis und nicht in der Summe.` : ""} Kosten für Zuschnitt und Gewinde nennt der Shop erst im Warenkorb.` })]), el("section", { className: "out" }, ...(FROM_SHOP ? [el("a", { id: "shop", className: "go shop", textContent: "Preis ansehen und bestellen", href: shopLink(M, L) })] : []), ...(FROM_SHOP ? [] : [el("button", { id: "copy", textContent: "Bestellliste kopieren", onclick: copyList })])));
  } else if (G) {
    stepNo = Math.min(G.length - 1, Math.max(0, stepNo)); const s = G[stepNo], go = (n) => { stepNo = n; panel(); draw(); };
    kids.push(el("section", { className: "stepnav" }, el("button", { id: "prev", textContent: "Zurück", disabled: stepNo === 0, onclick: () => go(stepNo - 1) }), el("span", { textContent: `Schritt ${stepNo + 1} von ${G.length}` }), el("button", { id: "next", className: "go", textContent: "Weiter", disabled: stepNo === G.length - 1, onclick: () => go(stepNo + 1) })),
      sec(s.title, el("ul", {}, ...s.text.map((t) => el("li", { textContent: t })))), ...(s.parts.length ? [sec("Dafür brauchst du", table(...s.parts.map((p) => row([el("td", { textContent: `${p.n} ×` }), el("td", { textContent: p.name })]))))] : []), ...(s.tools.length ? [sec("Werkzeug", el("div", { className: "tools" }, ...s.tools.map((t) => el("span", {}, html(Bild.tool(t)), t))))] : []),
      sec("Alle Schritte", el("ol", { className: "all" }, ...G.map((x, i) => el("li", {}, el("button", { textContent: x.title, ariaCurrent: i === stepNo ? "step" : "false", onclick: () => go(i) }))))), el("p", { className: "note", textContent: `Der ganze Aufbau dauert etwa ${duration(G.minutes)}.` }), el("section", { className: "out" }, el("button", { id: "book", textContent: "Mappe mit Anleitung speichern", onclick: saveBook })));
  }
  if (help) kids.unshift(help.node); P.replaceChildren(...kids); P.scrollTop = y;
}
let timer = 0;
/** Rechnen kostet mehr als Zeichnen: beim Ziehen erst nach einer kurzen Pause */
function calc() { timer = 0; A = analyse(M); L = lists(M, A.dowels); G = guide(M, L, A); panel(); if (loadView || tab === "steps") draw(); }
function render(refit) {
  M = build(st); dock(); draw(); if (refit) home();
  for (const k of Object.keys(TEMPLATES)) $(`t-${k}`).setAttribute("aria-pressed", String(k === st.t));
  for (const k of ["w", "d", "h"]) $(`dim-${k}`).querySelector("i").textContent = `${num(st[k])} mm`;
  $("undo").disabled = !past.length; $("redo").disabled = !future.length;
  if (!A) calc(); else { clearTimeout(timer); timer = setTimeout(calc, 40); }
  try { localStorage.setItem(key, JSON.stringify(st)); } catch { /* ohne Speicher */ }
}
let blink = 0;
function show(ids) { closePop(); clearTimeout(blink); const set = new Set(ids); for (const m of group.children) if (m.isMesh && set.has(m.userData.beam)) m.material = MAT.on; wake(); blink = setTimeout(draw, 2200); }

/* ---------- Mitnehmen ---------- */
const fileName = () => `${TEMPLATES[st.t].name}-${st.w}x${st.d}x${st.h}`;
const stepText = () => step(solids(M), fileName());
async function copyList() {
  if (timer) { clearTimeout(timer); calc(); }
  const p = (x) => (x === null ? "Preis offen" : eur(x)), t = [`${TEMPLATES[st.t].name} ${st.w} × ${st.d} × ${st.h} mm`, "", "Menge\tArtikel\tLänge mm\tnetto", ...L.cuts.map((c) => `${c.n}\t${c.art}\t${num(c.len)}\t${p(c.price)}`), ...L.buy.map((b) => `${b.n}\t${b.name}\t\t${p(b.price)}`), ...L.ship.rows.map(([n, v]) => `\t${n}\t\t${v === null ? "auf Anfrage" : eur(v)}`), "", ...(L.other.length ? ["Nicht bei Motedis:", ...L.other.map((b) => `${b.n}\t${b.name}\t\t${p(b.price)}`), ""] : []), `Summe netto\t\t\t${p(L.net)}`, `Summe mit 19 % MwSt.\t\t\t${p(L.gross)}`].join("\n");
  try { await navigator.clipboard.writeText(t); flash($("copy"), "Kopiert"); } catch { flash($("copy"), "Kopieren ging nicht"); }
}
function flash(b, t) { if (!b) return; const o = b.dataset.t ??= b.textContent; b.textContent = t; setTimeout(() => { b.textContent = o; }, 1800); }
let saver = null; window.claude?.use?.("downloads").then((d) => { saver = d; });
async function save(filename, data, btn) {
  try { if (saver) await saver.save({ filename, data }); else { const a = el("a", { href: URL.createObjectURL(data instanceof Blob ? data : new Blob([data])), download: filename }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); } flash(btn, "Gespeichert"); } catch { flash(btn, "Nicht gespeichert"); }
}
/** Mappe: jeder Schritt bekommt ein eigenes Bild aus der 3D-Ansicht */
async function saveBook() {
  const btn = $("book"), was = [tab, stepNo, loadView, { ...view, t: view.t.clone() }]; if (timer) { clearTimeout(timer); calc(); } const shots = [];
  if (renderer) { tab = "steps"; loadView = false; renderer.setPixelRatio(1); renderer.setSize(680, 480, false); cam.aspect = 680 / 480; cam.updateProjectionMatrix(); home(); const bg = scene.background; scene.background = new THREE.Color(0xf3f5f7); for (stepNo = 0; stepNo < G.length; stepNo++) { draw(); if (fresh) fresh.position.z = 0; place(); renderer.render(scene, cam); shots.push(renderer.domElement.toDataURL("image/jpeg", 0.82)); } scene.background = bg; [tab, stepNo, loadView] = was; size(); Object.assign(view, was[3]); draw(); }
  await save(`${fileName()}-Mappe.html`, folder(M, L, A, G, shots), btn);
}
$("d-ar").prepend(svg(TOOL.cam)); $("d-ar").onclick = view3; $("fit").onclick = home; $("hideplates").onclick = () => { showPlates = !showPlates; $("hideplates").setAttribute("aria-pressed", String(!showPlates)); draw(); };

/* ---------- Einstieg in vier bewegten Bildern ---------- */
const INTRO = [["pickIt", "Tippe an, was du bauen willst"], ["size", "Tippe auf ein Maß und ändere es"], ["beam", "Tippe auf ein Profil, um es zu ändern"], ["result", "Preis, Prüfung und Bauplan sind fertig"]];
function intro(n = 0) {
  const b = $("intro"), [pic, text] = INTRO[n], end = () => { b.hidden = true; try { localStorage.setItem("bkb-alu-intro", "1"); } catch { /* ohne Speicher */ } };
  b.hidden = false; const c = el("div", { className: "in" }); c.innerHTML = Bild[pic](); c.append(el("b", { textContent: text }), el("i", { className: "dots", ariaLabel: `Bild ${n + 1} von 4` }, ...INTRO.map((_, i) => el("i", { className: i === n ? "on" : "" }))), el("div", { className: "row" }, el("button", { textContent: n ? "Zurück" : "Überspringen", onclick: () => (n ? intro(n - 1) : end()) }), el("button", { className: "go", id: "intro-next", textContent: n < 3 ? "Weiter" : "Los geht’s", onclick: () => (n < 3 ? intro(n + 1) : end()) }))); b.replaceChildren(c);
}
$("how").onclick = () => intro(0);
let seen = false; try { seen = !!localStorage.getItem("bkb-alu-intro"); } catch { /* ohne Speicher */ } if (!seen) intro(0);

hint();
try { renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: !LITE, powerPreference: LITE ? "default" : "high-performance" }); if (LITE) scene.background = new THREE.Color(0x23282e); cv.addEventListener("webglcontextrestored", wake); $("load3d").remove(); } catch { $("load3d").textContent = "Dieser Browser zeigt keine 3D-Ansicht. Listen, Berechnung und STEP funktionieren trotzdem."; }
render(); size(); home(); { let w = 0, h = 0; new ResizeObserver(() => { const r = $("stage"); if (Math.abs(r.clientWidth - w) + Math.abs(r.clientHeight - h) < 2) return; w = r.clientWidth; h = r.clientHeight; size(); }).observe($("stage")); }
if (/^(localhost|127\.)/.test(location.hostname)) window.__alu = { get M() { return M; }, get st() { return st; }, get A() { return A; }, get L() { return L; }, get G() { return G; }, toScreen, stepText, place, topZ };
