/**
 * Vor Ort ansehen: das Gestell an der eigenen Wand, ohne Zusatz-App und ohne AR-Dienste.
 * 1. Kamera: das Gestell bleibt an der Wand stehen, während man herumgeht (Bildverfolgung in folgen.js).
 * 2. Foto: schieben, oder mit vier Türecken in genauer Größe.
 * Modell in mm mit z nach oben; draußen in Metern mit y nach oben.
 */
import * as THREE from "three";
import { merged } from "./leicht.js";
import { Follow, mat } from "./folgen.js";
import * as Bild from "./bild.js";

const root = document.getElementById("ar"), el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k in e ? (e[k] = v) : e.setAttribute(k, v); e.append(...kids); return e; };
const light = (s) => { s.add(new THREE.HemisphereLight(0xffffff, 0x777b80, 2.2)); const d = new THREE.DirectionalLight(0xffffff, 1.6); d.position.set(1, 3, 2); s.add(d); };
let opt = null, stop = null;

/** Lage des Modells zur Wand: X nach rechts, Y nach oben, Z von der Wand weg, Nullpunkt am Boden an der Wand, Mitte des Modells bei x = 0 */
export function toWall(st, onWall) {
  const m = new THREE.Matrix4();
  if (onWall) m.set(-1, 0, 0, st.w / 2, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1); else m.set(1, 0, 0, -st.w / 2, 0, 0, 1, 0, 0, -1, 0, st.d, 0, 0, 0, 1);
  return new THREE.Matrix4().makeScale(0.001, 0.001, 0.001).multiply(m);
}
/** ein leichtes Modell, wenige Netze ohne Glanz */
function model(Mat) { const g = merged(opt.solids(), Mat), h = new THREE.Group(); g.matrixAutoUpdate = false; g.matrix.copy(toWall(opt.st, opt.onWall)); h.add(g); return h; }

function close() { stop?.(); stop = null; root.hidden = true; root.replaceChildren(); root.className = ""; document.body.style.overflow = ""; document.body.classList.remove("ar-on"); opt?.done?.(); }
const bar = (title) => el("div", { className: "arhead" }, el("b", { textContent: title }), el("button", { className: "x", ariaLabel: "Schließen", textContent: "×", onclick: close }));
addEventListener("keydown", (e) => { if (e.key === "Escape" && !root.hidden) close(); });

const PAGE = "https://instickt.github.io/zeichnungsseite/aluprofil-test/", inFrame = () => window.self !== window.top || !!window.claude;
/** Foto gleich klein laden: ein volles Handyfoto belegt sonst über 150 MB Speicher */
async function load(f) { try { return await createImageBitmap(f, { resizeWidth: 1400, resizeQuality: "medium", imageOrientation: "from-image" }); } catch { return createImageBitmap(f); } }
/** Knopf, in dem das echte Dateifeld liegt: öffnet auch dort, wo ein Klick aus dem Programm gesperrt ist */
function fileButton(id, text, capture, got) { const i = el("input", { type: "file", accept: "image/*", id, ariaLabel: text }); if (capture) i.setAttribute("capture", "environment"); i.onchange = () => { const f = i.files?.[0]; i.value = ""; if (f) got(f); }; return el("label", { className: "press file" }, text, i); }

/* Lagesensor: Drehung des Handys, Kamera nach Welt (y nach oben) */
let lage = null; const EU = new THREE.Euler(), Q = new THREE.Quaternion(), Q1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), Q2 = new THREE.Quaternion(), AX = new THREE.Vector3(0, 0, 1), M9 = new THREE.Matrix4();
const rows = (m) => { const e = m.elements; return [e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]]; };
function onLage(e) { if (e.beta === null || e.gamma === null) return; const g = Math.PI / 180; EU.set(e.beta * g, (e.alpha ?? 0) * g, -e.gamma * g, "YXZ"); Q.setFromEuler(EU).multiply(Q1).multiply(Q2.setFromAxisAngle(AX, -(screen.orientation?.angle ?? 0) * g)); lage = rows(M9.makeRotationFromQuaternion(Q)); }
/** nur Neigung, Blick geradeaus nach -z */
const level = (R) => { const a = Math.atan2(R[2], R[8]), c = Math.cos(a), s = Math.sin(a); return Math.hypot(R[2], R[8]) < 0.3 ? null : mat([c, 0, -s, 0, 1, 0, s, 0, c], R); };

/**
 * Sofort loslegen, ohne Auswahl: das Gestell steht vor einer gezeichneten Hauswand und lässt sich schieben.
 * Dahinter kommt auf Wunsch die Kamera oder ein Foto. Ein Finger schiebt, zwei Finger machen größer, kleiner und drehen.
 */
export function openView(o) {
  opt = o; root.hidden = false; document.body.style.overflow = "hidden"; document.body.classList.add("ar-on"); root.className = "place";
  const bg = el("canvas"), video = el("video", { muted: true, playsInline: true, autoplay: true }), over = el("canvas", { id: "ar-touch" }), tip = el("div", { className: "arcard" }), state = el("p", { className: "arstate", id: "ar-state", role: "status", hidden: true }), msg = el("p", { id: "ar-msg", role: "status" }), body = el("div", { className: "arstage" }, video, bg, over, tip, state), foot = el("div", { className: "arfoot" });
  const teach = (pic, t) => { tip.innerHTML = Bild[pic](o.onWall); tip.append(el("p", { className: "artip", textContent: t })); tip.hidden = false; }; teach("drag", "Schieb es mit dem Finger"); root.replaceChildren(bar("Vor Ort ansehen"), body, foot);
  let r = null, scene, thing, stream = null, pic = null, box = null, W = 1, H = 1, file = null, F = null, fpx = 1, small = null, shot = null, hold = false, job = 0, weak = 0, moved = false;
  const cam = new THREE.PerspectiveCamera(50, 1, 0.05, 200), EYE = 1.6, at = { p: [0, 0, 0], turn: 0 };
  /** neue Welt: Handy auf Augenhöhe, Gestell geradeaus davor */
  const world = (R) => { F = new Follow(small?.width ?? 180, small?.height ?? 320, 1); F.floor = !o.onWall; if (R) F.R = R; const d = o.onWall ? 5 : Math.max(3.5, o.st.w / 500); at.p = [o.onWall ? 0 : 0.2, 0, -d]; at.turn = 0; wall(); };
  const wall = () => { F.wall = { p: [...at.p], n: [Math.sin(at.turn), 0, Math.cos(at.turn)] }; };
  const draw = () => { if (!r) return; const R = F.R, C = F.C; cam.fov = 2 * Math.atan(H / 2 / fpx) * 180 / Math.PI; cam.aspect = W / H; cam.updateProjectionMatrix(); cam.matrixAutoUpdate = false; cam.matrix.set(R[0], R[1], R[2], C[0], R[3], R[4], R[5], C[1], R[6], R[7], R[8], C[2], 0, 0, 0, 1); cam.matrixWorldNeedsUpdate = true; const s = F.shown(at), m = s.R; thing.matrixAutoUpdate = false; thing.matrix.set(m[0], m[1], m[2], s.p[0], m[3], m[4], m[5], s.p[1], m[6], m[7], m[8], s.p[2], 0, 0, 0, 1); thing.matrixWorldNeedsUpdate = true; r.render(scene, cam); over.style.opacity = stream ? 0 : 1; if (stream) bg.getContext("2d").drawImage(over, 0, 0); };
  /** gezeichnete Hauswand in der gleichen Perspektive, 5 m entfernt */
  const house = (c) => { const k = fpx / 5, X = (x) => W / 2 + x * k, Y = (y) => H / 2 - (y - EYE) * k, R = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(X(x), Y(y + h), w * k, h * k); }; c.fillStyle = "#cfc4b2"; c.fillRect(0, 0, W, H); c.fillStyle = "#8b8f92"; c.fillRect(0, Y(0), W, H); if (o.onWall) R(-0.5, 0, 1, 2.05, "#6b3f28"); for (const x of [-2.2, 1.3]) { R(x - 0.05, 0.95, 1, 1.1, "#fff"); R(x, 1, 0.9, 1, "#2b3d50"); } };
  const cover = () => { const k = Math.max(W / video.videoWidth, H / video.videoHeight), w = video.videoWidth * k, h = video.videoHeight * k; return [(W - w) / 2, (H - h) / 2, w, h]; };
  const back = () => { const c = bg.getContext("2d"); box = [0, 0, W, H]; if (stream) { if (video.videoWidth) c.drawImage(shot ?? video, ...cover()); return; } c.clearRect(0, 0, W, H); if (pic) { const k = Math.min(W / pic.width, H / pic.height); box = [(W - pic.width * k) / 2, (H - pic.height * k) / 2, pic.width * k, pic.height * k]; c.drawImage(pic, ...box); if (!pic.f) fpx = 0.72 * Math.max(box[2], box[3]); else fpx = pic.f * k; } else { fpx = 0.72 * Math.max(W, H); house(c); } };
  const size = () => { const q = Math.min(1.5, devicePixelRatio), w = body.clientWidth, h = body.clientHeight; if (!w || !h) return; W = bg.width = Math.round(w * q); H = bg.height = Math.round(h * q); if (r) r.setSize(W, H, false); if (stream && small) fpx = F.f * cover()[2] / small.width; back(); draw(); };
  const off = () => { hold = false; cancelAnimationFrame(job); video.cancelVideoFrameCallback?.(job); stream?.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; state.hidden = true; small = null; removeEventListener("deviceorientation", onLage); };
  const say = (t) => { msg.textContent = t; };
  const photo = async (x) => { say("Foto wird geladen …"); try { const q = await load(x); off(); pic = q; file = x; world(); back(); say(""); buttons(); draw(); } catch { say("Dieses Bild lässt sich nicht öffnen."); } };
  /** ein Kamerabild: verfolgen, dann Bild und Gestell zusammen zeichnen, damit beides zueinander passt */
  const tick = () => {
    if (!stream) return; again(); if (!video.videoWidth || video.readyState < 2) return; const long = Math.max(video.videoWidth, video.videoHeight), k = 320 / long, w = Math.round(video.videoWidth * k), h = Math.round(video.videoHeight * k);
    if (!small || small.width !== w || small.height !== h) { small = el("canvas", { width: w, height: h }); small.c = small.getContext("2d", { willReadFrequently: true }); const R = lage && level(lage); world(R || null); F.f = 0.76 * 320; }
    // ein einziges festgehaltenes Kamerabild für beides: sonst zeigt der Bildschirm schon das nächste Bild und das Gestell zuckt
    let now = null; try { now = new VideoFrame(video); } catch { /* ältere Browser */ } shot = now ?? video; small.c.imageSmoothingQuality = "medium"; small.c.drawImage(shot, 0, 0, w, h); const g = Follow.gray(small.c.getImageData(0, 0, w, h).data, w * h), ok = F.next(g); if (ok) F.settle(at);
    fpx = F.shown(at).f * cover()[2] / w; weak = F.good < 10 ? weak + 1 : 0; const bad = weak > 12; state.hidden = false; state.classList.toggle("bad", bad); state.textContent = bad ? (o.onWall ? "Tür oder Fenster ins Bild nehmen" : "Mehr vom Boden ins Bild nehmen") : moved ? "Steht fest. Lauf herum!" : "An den Platz schieben"; back(); if (hold) keep(); draw(); shot = null; now?.close();
  };
  const again = () => { job = video.requestVideoFrameCallback ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick); };
  const camera = async () => {
    say("Kamera wird geöffnet. Bitte „Zulassen“ antippen."); try { await window.DeviceOrientationEvent?.requestPermission?.(); } catch { /* geht auch ohne Lagesensor */ }
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: "keine Kamera im Browser" }); const ask = (v) => navigator.mediaDevices.getUserMedia({ audio: false, video: v }); let s; try { s = await ask({ facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }); } catch (e) { if (e?.name === "NotAllowedError") throw e; s = await ask(true); }
      if (root.hidden || !body.isConnected) { s.getTracks().forEach((t) => t.stop()); return; } stream = s; pic = null; lage = null; small = null; moved = false; addEventListener("deviceorientation", onLage); video.srcObject = stream; await video.play().catch(() => {}); await new Promise((z) => setTimeout(z, 250)); if (!stream) return; say(""); buttons(); teach("drag", "Schieb es an seinen Platz"); again();
    } catch (e) { off(); world(); back(); draw(); buttons(true); say(`${e?.name === "NotAllowedError" ? "Die Kamera ist für diese Seite gesperrt." : e?.name === "NotReadableError" ? "Eine andere App benutzt gerade die Kamera." : "Die Kamera geht hier nicht auf."} „Foto machen“ geht trotzdem. (${e?.name ?? "unbekannt"})`); }
  };
  /** Kamerabild anhalten: so wie es auf dem Bildschirm steht */
  const freeze = () => { hold = true; }, keep = () => { hold = false; const c = el("canvas", { width: W, height: H }); c.getContext("2d").drawImage(bg, 0, 0); c.f = fpx; off(); pic = c; file = null; back(); buttons(); draw(); };
  const store = (e) => { const b = e.currentTarget, c = el("canvas", { width: Math.round(box[2]), height: Math.round(box[3]) }), x = c.getContext("2d"); draw(); x.drawImage(bg, -box[0], -box[1]); x.drawImage(over, -box[0], -box[1]); c.toBlob((q) => o.save(`${o.name}-vor-Ort.jpg`, q, b), "image/jpeg", 0.92); };
  const btn = (id, t, fn, cls = "") => el("button", { id, textContent: t, className: cls, onclick: fn }), fresh = () => { off(); pic = file = null; world(); back(); buttons(); draw(); };
  function buttons(noCam) {
    const row = (...k) => el("div", { className: "row" }, ...k); let k;
    if (stream) k = [btn("ar-freeze", "Bild festhalten", freeze, "press"), row(btn("ar-stop", "Kamera aus", fresh), btn("ar-again", "Neu hinstellen", () => { small = null; moved = false; teach("drag", "Schieb es an seinen Platz"); }))];
    else if (pic) k = [btn("ar-save", "Bild speichern", store, "press"), row(btn("ar-new", "Neues Bild", fresh), btn("ar-exact", "Genaue Größe", () => { const p = pic, x = file; stop?.(); stop = null; photoView(p, x); }))];
    else if (inFrame()) k = [el("a", { id: "ar-page", className: "press", href: PAGE, target: "_blank", rel: "noopener", textContent: "Kamera im Browser öffnen" }), fileButton("ar-file", "Foto aus der Galerie", false, photo)];
    else k = noCam ? [fileButton("ar-shot", "Foto machen", true, photo), row(fileButton("ar-file", "Aus der Galerie", false, photo), btn("ar-cam", "Kamera noch mal", camera))] : [btn("ar-cam", "Kamera an", camera, "press"), fileButton("ar-file", "Foto nehmen", false, photo)];
    foot.replaceChildren(msg, ...k);
  }
  /** Punkt unter dem Finger: auf der Wand des Gestells oder auf dem Boden */
  const under = (x, y) => { const b = body.getBoundingClientRect(), q = W / b.width, d = [((x - b.left) * q - W / 2) / fpx, (H / 2 - (y - b.top) * q) / fpx, -1], R = F.R, v = [0, 1, 2].map((i) => R[i * 3] * d[0] + R[i * 3 + 1] * d[1] + R[i * 3 + 2] * d[2]), n = o.onWall ? [Math.sin(at.turn), 0, Math.cos(at.turn)] : [0, 1, 0], k = v[0] * n[0] + v[1] * n[1] + v[2] * n[2]; if (Math.abs(k) < 0.03) return null; const t = [0, 1, 2].reduce((a, i) => a + (at.p[i] - F.C[i]) * n[i], 0) / k; return t > 0 && t < 30 ? v.map((c, i) => F.C[i] + c * t) : null; };
  const far = (k) => { const e = F.C[1] * k; if (e < 0.35 || e > 9) return; at.p = F.zoom(k)(at.p); wall(); }, turn = (a) => { at.turn += a; wall(); if (stream && o.onWall) F.fresh(); };
  /* Finger: einer schiebt, zwei machen größer, kleiner und drehen */
  const P = new Map(); let two = null; const pair = () => { const [a, b] = [...P.values()]; return [Math.hypot(a[0] - b[0], a[1] - b[1]), Math.atan2(b[1] - a[1], b[0] - a[0])]; };
  over.onpointerdown = (e) => { try { over.setPointerCapture(e.pointerId); } catch { /* egal */ } P.set(e.pointerId, [e.clientX, e.clientY]); two = P.size === 2 ? pair() : null; tip.hidden = true; };
  over.onpointermove = (e) => {
    const p = P.get(e.pointerId); if (!p) return; const a = P.size === 1 && under(...p), b = a && under(e.clientX, e.clientY); P.set(e.pointerId, [e.clientX, e.clientY]);
    if (a && b) { at.p = at.p.map((v, i) => v + b[i] - a[i]); if (!o.onWall) at.p[1] = 0; wall(); moved = true; } else if (P.size === 2 && two) { const n = pair(); let t = n[1] - two[1]; if (t > Math.PI) t -= 2 * Math.PI; if (t < -Math.PI) t += 2 * Math.PI; far(two[0] / Math.max(10, n[0])); if (Math.abs(t) > 0.002) turn(-t * 1.5); two = n; moved = true; } if (!stream) draw();
  };
  over.onpointerup = over.onpointercancel = (e) => { P.delete(e.pointerId); two = null; }; over.onwheel = (e) => { e.preventDefault(); far(Math.exp(e.deltaY * 0.001)); if (!stream) draw(); };
  const step = (t, label, fn) => el("button", { textContent: t, ariaLabel: label, onclick: () => { fn(); tip.hidden = true; if (!stream) draw(); } });
  body.append(el("div", { className: "side" }, step("+", "größer", () => far(0.9)), step("−", "kleiner", () => far(1 / 0.9)), step("⟲", "nach links drehen", () => turn(0.12)), step("⟳", "nach rechts drehen", () => turn(-0.12))));
  world(); buttons(); try { r = new THREE.WebGLRenderer({ canvas: over, antialias: true, alpha: true }); scene = new THREE.Scene(); light(scene); scene.add(thing = model()); } catch { say("Dieser Browser zeigt keine 3D-Ansicht."); }
  size(); const ro = new ResizeObserver(size); ro.observe(body); stop = () => { off(); ro.disconnect(); r?.dispose(); r = null; };
  if (/^(localhost|127\.)/.test(location.hostname)) window.__platz = { at, video, get F() { return F; }, get stream() { return !!stream; }, get pic() { return !!pic; } };
}

/* ---------- Foto ---------- */
/** Kameralage aus vier Bildpunkten eines Rechtecks W × H (m): links unten, rechts unten, rechts oben, links oben. Bildpunkte in px, y nach unten */
export function pose(pts, W, H, w, h, known = 0) {
  const n = Math.max(w, h), P = pts.map(([x, y]) => [(x - w / 2) / n, (h / 2 - y) / n]), Q = [[-W / 2, 0], [W / 2, 0], [W / 2, H], [-W / 2, H]], A = [], B = [];
  P.forEach(([u, v], i) => { const [X, Y] = Q[i]; A.push([X, Y, 1, 0, 0, 0, -u * X, -u * Y], [0, 0, 0, X, Y, 1, -v * X, -v * Y]); B.push(u, v); });
  for (let i = 0; i < 8; i++) { let p = i; for (let r = i; r < 8; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; if (Math.abs(A[p][i]) < 1e-9) return null; [A[i], A[p]] = [A[p], A[i]]; [B[i], B[p]] = [B[p], B[i]]; for (let r = 0; r < 8; r++) if (r !== i) { const k = A[r][i] / A[i][i]; for (let c = i; c < 8; c++) A[r][c] -= k * A[i][c]; B[r] -= k * B[i]; } }
  const x = B.map((b, i) => b / A[i][i]), h1 = [x[0], x[3], x[6]], h2 = [x[1], x[4], x[7]], h3 = [x[2], x[5], 1];
  // Brennweite aus der Perspektive, wenn sie im Bild steckt; sonst die übliche Handykamera (26 mm)
  const a1 = h1[0] * h2[0] + h1[1] * h2[1], b1 = h1[2] * h2[2], a2 = h1[0] ** 2 + h1[1] ** 2 - h2[0] ** 2 - h2[1] ** 2, b2 = h1[2] ** 2 - h2[2] ** 2, F0 = 0.72, sure = Math.hypot(b1, b2), k = -(a1 * b1 + a2 * b2) / (a1 * a1 + a2 * a2 + 1e-12); let f = known || F0; if (!known && sure > 0.003 && k > 0) { const g = Math.sqrt(1 / k); if (g > 0.45 && g < 2.2) f = g; }
  let c1 = new THREE.Vector3(h1[0] / f, h1[1] / f, -h1[2]), c2 = new THREE.Vector3(h2[0] / f, h2[1] / f, -h2[2]), t = new THREE.Vector3(h3[0] / f, h3[1] / f, -h3[2]); const s = 2 / (c1.length() + c2.length()) * (t.z > 0 ? -1 : 1);
  c1.multiplyScalar(s); c2.multiplyScalar(s); t.multiplyScalar(s); const Z = c1.clone().cross(c2).normalize(), m = c1.clone().normalize().add(c2.clone().normalize()).normalize(), o = Z.clone().cross(m); // gleichmäßig rechtwinklig machen
  c1 = m.clone().sub(o).normalize(); c2 = m.clone().add(o).normalize(); if (Z.z <= 0) return null; return { view: new THREE.Matrix4().makeBasis(c1, c2, Z).setPosition(t), f: f * n };
}
/** Brennweite (bezogen auf Kleinbild, mm) aus den Bilddaten des Handys, 0 = steht nicht drin */
export function focal35(buf) {
  const v = new DataView(buf); if (v.byteLength < 20 || v.getUint16(0) !== 0xffd8) return 0; let o = 2;
  try { while (o < v.byteLength - 4) { const mk = v.getUint16(o), len = v.getUint16(o + 2); if (mk === 0xffe1 && v.getUint32(o + 4) === 0x45786966) { const t = o + 10, le = v.getUint16(t) === 0x4949, dir = (p) => { const n = v.getUint16(p, le), m = new Map(); for (let i = 0; i < n; i++) { const e = p + 2 + i * 12; m.set(v.getUint16(e, le), v.getUint16(e + 2, le) === 4 ? v.getUint32(e + 8, le) : v.getUint16(e + 8, le)); } return m; }, sub = dir(t + v.getUint32(t + 4, le)).get(0x8769); return sub ? dir(t + sub).get(0xa405) ?? 0 : 0; } if ((mk & 0xff00) !== 0xff00 || mk === 0xffda) return 0; o += 2 + len; } } catch { /* unvollständige Bilddaten */ } return 0;
}
const DOORS = { haus: ["Haustür", 1.0, 2.1], zimmer: ["Zimmertür", 0.86, 1.98], garage: ["Garagentor", 2.5, 2.125], fenster: ["Fenster", 1.2, 1.2] };
/** Genaue Größe: das schon gewählte Bild, dazu vier Ecken der Tür */
async function photoView(img, file) {
  root.className = "photo"; const body = el("div", { className: "arbody" }), foot = el("div", { className: "arfoot" }); root.replaceChildren(bar("Genaue Größe"), body, foot);
  const mm35 = file ? await file.slice(0, 131072).arrayBuffer().then(focal35).catch(() => 0) : 0; edit(img);
  function edit(img) {
    const k = Math.min(1, 1600 / Math.max(img.width, img.height)), w = Math.round(img.width * k), h = Math.round(img.height * k), pic = el("canvas", { width: w, height: h }), over = el("canvas", { width: w, height: h, className: "over" }), wrap = el("div", { className: "pic" }, pic, over); pic.getContext("2d").drawImage(img, 0, 0, w, h);
    const P = [[0.42, 0.78], [0.58, 0.78], [0.58, 0.4], [0.42, 0.4]].map(([x, y]) => [x * w, y * h]), names = ["unten links", "unten rechts", "oben rechts", "oben links"], dots = P.map((_, i) => el("button", { className: "dot", ariaLabel: `Ecke ${names[i]}` })), poly = document.createElementNS("http://www.w3.org/2000/svg", "svg"), shape = document.createElementNS(poly.namespaceURI, "polygon"); poly.append(shape); poly.setAttribute("viewBox", `0 0 ${w} ${h}`); wrap.append(poly, ...dots); const zoom = el("canvas", { width: 120, height: 120, className: "zoom", hidden: true }); wrap.append(zoom); body.replaceChildren(wrap);
    const fit = () => { const W = body.clientWidth, H = body.clientHeight, s = Math.min(W / w, H / h); wrap.style.width = `${w * s}px`; wrap.style.height = `${h * s}px`; }; fit(); const ro = new ResizeObserver(fit); ro.observe(body);
    let r = null, scene, cam, thing, size = [...DOORS.haus.slice(1)], step = 1; const at = { x: 0, y: 0, z: 0 };
    const paint = () => { P.forEach(([x, y], i) => { dots[i].style.left = `${x / w * 100}%`; dots[i].style.top = `${y / h * 100}%`; }); shape.setAttribute("points", P.map((p) => p.join()).join(" ")); };
    dots.forEach((d, i) => { const go = (e) => { const b = wrap.getBoundingClientRect(); P[i] = [Math.min(w, Math.max(0, (e.clientX - b.left) / b.width * w)), Math.min(h, Math.max(0, (e.clientY - b.top) / b.height * h))]; paint(); const z = zoom.getContext("2d"); zoom.hidden = false; zoom.style.left = P[i][0] > w / 2 ? "8px" : "auto"; zoom.style.right = P[i][0] > w / 2 ? "auto" : "8px"; z.fillRect(0, 0, 120, 120); const c = 60 * w / b.width / 2.5; z.drawImage(pic, P[i][0] - c, P[i][1] - c, 2 * c, 2 * c, 0, 0, 120, 120); z.strokeStyle = "#f57c00"; z.lineWidth = 2; z.beginPath(); z.moveTo(60, 40); z.lineTo(60, 80); z.moveTo(40, 60); z.lineTo(80, 60); z.stroke(); }; d.onpointerdown = (e) => { d.setPointerCapture(e.pointerId); e.preventDefault(); d.onpointermove = go; }; d.onpointerup = d.onpointercancel = () => { d.onpointermove = null; zoom.hidden = true; }; d.onkeydown = (e) => { const v = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[e.key]; if (v) { e.preventDefault(); P[i][0] += v[0]; P[i][1] += v[1]; paint(); } }; }); paint();
    const teach = () => { const t = el("div", { className: "teach" }); t.innerHTML = Bild.corners(); t.append(el("b", { textContent: "Zieh die 4 Punkte auf die Ecken der Tür" }), el("button", { className: "go", id: "ar-got", textContent: "Verstanden", onclick: () => t.remove() })); body.append(t); };
    const mark = () => { step = 1; wrap.classList.remove("done"); const sel = el("select", { id: "ar-door" }, ...Object.entries(DOORS).map(([k, d]) => el("option", { value: k, textContent: d[0] }))), a = el("input", { type: "number", id: "ar-w", inputMode: "decimal", value: Math.round(size[0] * 100) }), b = el("input", { type: "number", id: "ar-h", inputMode: "decimal", value: Math.round(size[1] * 100) }); sel.onchange = () => { const d = DOORS[sel.value]; a.value = Math.round(d[1] * 100); b.value = Math.round(d[2] * 100); };
      foot.replaceChildren(el("p", { textContent: "Punkte auf die Ecken ziehen. Dann die Größe der Tür eintragen." }), el("div", { className: "opts three" }, el("label", {}, "Was ist das?", sel), el("label", {}, "Breite in cm", a), el("label", {}, "Höhe in cm", b)), el("button", { className: "go", id: "ar-ok", textContent: "Passt, einsetzen", onclick: () => { size = [+a.value / 100, +b.value / 100]; const q = size[0] > 0.1 && size[1] > 0.1 ? pose(P, ...size, w, h, mm35 > 12 && mm35 < 120 ? mm35 / 43.27 * Math.hypot(w, h) / Math.max(w, h) : 0) : null; if (!q) { foot.firstChild.textContent = "Das ergibt kein Rechteck. Bitte die vier Punkte noch einmal prüfen."; return; } put(q, sel.value === "fenster"); } })); };
    const draw = () => { thing.position.set(at.x, at.y, at.z); r.render(scene, cam); };
    const put = (q, high) => { step = 2; wrap.classList.add("done"); if (!r) { r = new THREE.WebGLRenderer({ canvas: over, antialias: true, alpha: true, powerPreference: "default", preserveDrawingBuffer: true }); r.setSize(w, h, false); scene = new THREE.Scene(); light(scene); thing = model(); scene.add(thing); } cam = new THREE.Camera(); const N = 0.05, F = 200; cam.projectionMatrix.set(2 * q.f / w, 0, 0, 0, 0, 2 * q.f / h, 0, 0, 0, 0, -(F + N) / (F - N), -2 * F * N / (F - N), 0, 0, -1, 0); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.matrixAutoUpdate = false; cam.matrix.copy(q.view).invert(); cam.matrixWorldNeedsUpdate = true;
      at.x = opt.onWall ? 0 : size[0] / 2 + opt.st.w / 2000 + 0.2; at.y = high ? -0.9 : 0; at.z = 0; const s = (id, label, k2, lo, hi) => { const i = el("input", { type: "range", id, min: lo, max: hi, step: 0.01, value: at[k2] }); i.oninput = () => { at[k2] = +i.value; draw(); }; return el("label", {}, label, i); };
      foot.replaceChildren(el("div", { className: "opts three" }, s("ar-x", "links und rechts", "x", -4, 4), s("ar-y", "höher und tiefer", "y", -2, 2), s("ar-z", "Abstand zur Wand", "z", 0, 4)), el("div", { className: "row" }, el("button", { textContent: "Ecken ändern", onclick: mark }), el("button", { className: "go", id: "ar-save", textContent: "Bild speichern", onclick: (e) => { const c = el("canvas", { width: w, height: h }), x = c.getContext("2d"), bt = e.currentTarget; x.drawImage(pic, 0, 0); x.drawImage(over, 0, 0); c.toBlob((b) => opt.save(`${opt.name}-vor-Ort.jpg`, b, bt), "image/jpeg", 0.92); } }))); draw(); };
    mark(); teach(); stop = () => { ro.disconnect(); r?.dispose(); };
    if (/^(localhost|127\.)/.test(location.hostname)) window.__foto = { P, paint, w, h, at, get cam() { return cam; }, get step() { return step; } };
  }
}
