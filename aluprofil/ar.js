/**
 * Vor Ort ansehen: das Gestell in echter Größe an der eigenen Wand.
 * 1. Live (WebXR, Android mit Chrome): bleibt stehen, man kann darum herumgehen. Zwei Punkte am Boden legen die Wand fest,
 *    das klappt sicherer als eine kahle Wand zu erkennen.
 * 2. iPhone und iPad: Übergabe an die AR-Ansicht von Apple (USDZ).
 * 3. Foto: ein Rechteck mit bekannter Größe (Tür, Fenster) ergibt Kameraposition und Maßstab. Geht auf jedem Gerät.
 * Modell in mm mit z nach oben; draußen in Metern mit y nach oben.
 */
import * as THREE from "three";
import { merged, nearest } from "./leicht.js";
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

const FLAG = "bkb-alu-live", mem = (v) => { try { if (v === undefined) return localStorage.getItem(FLAG); v ? localStorage.setItem(FLAG, v) : localStorage.removeItem(FLAG); } catch { /* ohne Speicher */ } return null; };
/** Die 3D-App von Google: läuft neben dem Browser und deshalb flüssig. Sie öffnet nur fertige Dateien aus dem Netz. */
function google() {
  const n = nearest(opt.st), here = new URL(".", location.href), file = new URL(`ar/${n.file}`, here).href, cm = (x) => (x / 10).toLocaleString("de-DE");
  const q = new URLSearchParams({ file, mode: "ar_preferred", title: `${opt.name} ${cm(n.w)} × ${cm(n.d)} cm`, resizable: "false" }), back = new URL("#kein-ar", location.href).href;
  return { ...n, same: n.w === opt.st.w && n.d === opt.st.d, cm, url: `intent://arvr.google.com/scene-viewer/1.0?${q.toString().replaceAll("+", "%20")}#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(back)};end;` };
}
addEventListener("hashchange", () => { if (location.hash === "#kein-ar" && !root.hidden) { history.replaceState(null, "", location.pathname + location.search); (root.querySelector("#ar-msg") ?? {}).textContent = "Dein Handy hat die 3D-App von Google nicht. Geh bitte zurück zum Bild."; } });

/** Ein Bild, das beide Handgriffe nacheinander zeigt, und genau ein Weg weiter */
function walkView(g) {
  const pic = el("div"), text = el("b"), show = (k) => { pic.innerHTML = Bild[k ? "drag" : "scan"](opt.onWall); text.textContent = k ? (opt.onWall ? "Dann mit dem Finger an die Wand schieben" : "Dann mit dem Finger an den Platz schieben") : "Erst das Handy langsam hin und her bewegen"; };
  let k = 0; show(0); const timer = setInterval(() => show(k = 1 - k), 5000); stop = () => clearInterval(timer);
  const msg = el("p", { id: "ar-msg", role: "status", textContent: g.same ? "" : `Gezeigt wird ${g.cm(g.w)} × ${g.cm(g.d)} cm in einfacher Ausführung.` });
  const go = el("a", { id: "ar-go", className: "press", href: g.url, textContent: "Kamera öffnen", onclick: () => setTimeout(() => { if (document.visibilityState === "visible" && msg.isConnected) msg.textContent = "Öffnet sich nichts? Dann geh zurück zum Bild."; }, 3000) });
  root.replaceChildren(bar("Herumlaufen"), el("div", { className: "scroll one" }, pic, text), el("div", { className: "arfoot" }, msg, go, el("button", { id: "ar-photo", textContent: "Zurück zum Bild", onclick: () => { stop?.(); openView(opt); } })));
  navigator.xr?.isSessionSupported("immersive-ar").then((ok) => { if (ok && go.isConnected) root.querySelector(".arfoot").append(el("button", { id: "ar-live", className: "plain", textContent: mem() ? "Im Browser mit genauem Maß (ging zuletzt nicht)" : "Im Browser mit genauem Maß (für starke Handys)", onclick: () => { stop?.(); stop = null; liveView(); } })); }).catch(() => {});
}
const PAGE = "https://instickt.github.io/zeichnungsseite/aluprofil-test/", inFrame = () => window.self !== window.top || !!window.claude;
/** Foto gleich klein laden: ein volles Handyfoto belegt sonst über 150 MB Speicher */
async function load(f) { try { return await createImageBitmap(f, { resizeWidth: 1400, resizeQuality: "medium", imageOrientation: "from-image" }); } catch { return createImageBitmap(f); } }
/** Knopf, in dem das echte Dateifeld liegt: öffnet auch dort, wo ein Klick aus dem Programm gesperrt ist */
function fileButton(id, text, capture, got) { const i = el("input", { type: "file", accept: "image/*", id, ariaLabel: text }); if (capture) i.setAttribute("capture", "environment"); i.onchange = () => { const f = i.files?.[0]; i.value = ""; if (f) got(f); }; return el("label", { className: "press file" }, text, i); }

/**
 * Sofort loslegen, ohne Auswahl: das Gestell steht vor einer gezeichneten Hauswand und lässt sich schieben.
 * Dahinter kommt auf Wunsch die Kamera oder ein Foto. Ein Finger schiebt, zwei Finger machen größer, kleiner und drehen.
 */
export function openView(o) {
  opt = o; root.hidden = false; document.body.style.overflow = "hidden"; document.body.classList.add("ar-on"); root.className = "place";
  const bg = el("canvas"), video = el("video", { muted: true, playsInline: true, autoplay: true, hidden: true }), over = el("canvas", { id: "ar-touch" }), tip = el("div", { className: "arcard" }), msg = el("p", { id: "ar-msg", role: "status" }), body = el("div", { className: "arstage" }, bg, video, over, tip), foot = el("div", { className: "arfoot" });
  tip.innerHTML = Bild.drag(o.onWall); tip.append(el("p", { className: "artip", textContent: "Schieb es mit dem Finger" })); root.replaceChildren(bar("Vor Ort ansehen"), body, foot);
  let r = null, scene, thing, stream = null, pic = null, box = null, W = 1, H = 1, file = null; const cam = new THREE.PerspectiveCamera(50, 1, 0.05, 200), at = { x: 0, y: 0, dist: 5, turn: 0 }, EYE = 1.6, start = () => Object.assign(at, { x: o.onWall ? 0 : 0.2, y: 0, dist: o.onWall ? 5 : Math.max(3.5, o.st.w / 500), turn: 0 });
  const f = () => 0.72 * Math.max(W, H), draw = () => { if (!r) return; thing.position.set(at.x, at.y - EYE, -at.dist); thing.rotation.y = at.turn; r.render(scene, cam); };
  /** gezeichnete Hauswand in der gleichen Perspektive, 5 m entfernt */
  const house = (c) => { const k = f() / 5, X = (x) => W / 2 + x * k, Y = (y) => H / 2 - (y - EYE) * k, R = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(X(x), Y(y + h), w * k, h * k); }; c.fillStyle = "#cfc4b2"; c.fillRect(0, 0, W, H); c.fillStyle = "#8b8f92"; c.fillRect(0, Y(0), W, H); if (o.onWall) R(-0.5, 0, 1, 2.05, "#6b3f28"); for (const x of [-2.2, 1.3]) { R(x - 0.05, 0.95, 1, 1.1, "#fff"); R(x, 1, 0.9, 1, "#2b3d50"); } };
  const back = () => { const c = bg.getContext("2d"); c.clearRect(0, 0, W, H); box = [0, 0, W, H]; if (pic) { const k = Math.min(W / pic.width, H / pic.height); box = [(W - pic.width * k) / 2, (H - pic.height * k) / 2, pic.width * k, pic.height * k]; c.drawImage(pic, ...box); } else if (!stream) house(c); };
  const size = () => { const q = Math.min(1.5, devicePixelRatio), w = body.clientWidth, h = body.clientHeight; if (!w || !h) return; W = bg.width = Math.round(w * q); H = bg.height = Math.round(h * q); if (r) r.setSize(W, H, false); cam.aspect = W / H; cam.fov = 2 * Math.atan(H / 2 / f()) * 180 / Math.PI; cam.updateProjectionMatrix(); back(); draw(); };
  const off = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; video.hidden = true; };
  const say = (t) => { msg.textContent = t; };
  const photo = async (x) => { say("Foto wird geladen …"); try { pic = await load(x); file = x; off(); back(); say(""); buttons(); draw(); } catch { say("Dieses Bild lässt sich nicht öffnen."); } };
  const camera = async () => {
    say("Kamera wird geöffnet. Bitte „Zulassen“ antippen."); try { if (!navigator.mediaDevices?.getUserMedia) throw new Error("fehlt"); stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } }); if (root.hidden || !body.isConnected) { off(); return; } pic = null; video.srcObject = stream; video.hidden = false; await video.play().catch(() => {}); back(); say(""); buttons(); }
    catch (e) { off(); back(); buttons(true); say(e?.name === "NotAllowedError" ? "Die Kamera ist gesperrt. Tippe auf „Foto machen“, das geht auch ohne Freigabe." : e?.name === "NotReadableError" ? "Eine andere App benutzt gerade die Kamera. Tippe auf „Foto machen“." : "Die Kamera geht hier nicht auf. Tippe auf „Foto machen“."); }
  };
  /** Kamerabild anhalten: so wie es auf dem Bildschirm steht */
  const freeze = () => { const c = el("canvas", { width: W, height: H }), k = Math.max(W / video.videoWidth, H / video.videoHeight), w = video.videoWidth * k, h = video.videoHeight * k; c.getContext("2d").drawImage(video, (W - w) / 2, (H - h) / 2, w, h); pic = c; file = null; off(); back(); buttons(); draw(); };
  const store = (e) => { const b = e.currentTarget, c = el("canvas", { width: Math.round(box[2]), height: Math.round(box[3]) }), x = c.getContext("2d"); draw(); x.drawImage(bg, -box[0], -box[1]); x.drawImage(over, -box[0], -box[1]); c.toBlob((q) => o.save(`${o.name}-vor-Ort.jpg`, q, b), "image/jpeg", 0.92); };
  const btn = (id, t, fn, cls = "") => el("button", { id, textContent: t, className: cls, onclick: fn }), walk = () => { const ios = document.createElement("a").relList?.supports?.("ar"); if (ios) return btn("ar-ios", "Herumlaufen", (e) => quickLook(e.currentTarget)); return /Android/i.test(navigator.userAgent) && !inFrame() ? btn("ar-walk", "Herumlaufen", () => { stop?.(); stop = null; walkView(google()); }) : null; };
  function buttons(noCam) {
    const row = (...k) => el("div", { className: "row" }, ...k.filter(Boolean)); let k;
    if (stream) k = [btn("ar-freeze", "Bild festhalten", freeze, "press"), row(btn("ar-stop", "Kamera aus", () => { off(); back(); buttons(); draw(); }), walk())];
    else if (pic) k = [btn("ar-save", "Bild speichern", store, "press"), row(btn("ar-new", "Neues Bild", () => { pic = file = null; back(); buttons(); draw(); }), btn("ar-exact", "Genaue Größe", () => { const p = pic, x = file; stop?.(); stop = null; photoView(p, x); }))];
    else if (inFrame()) k = [el("a", { id: "ar-page", className: "press", href: PAGE, target: "_blank", rel: "noopener", textContent: "Kamera im Browser öffnen" }), fileButton("ar-file", "Foto aus der Galerie", false, photo)];
    else k = noCam ? [fileButton("ar-shot", "Foto machen", true, photo), row(fileButton("ar-file", "Aus der Galerie", false, photo), walk())] : [btn("ar-cam", "Kamera an", camera, "press"), row(fileButton("ar-file", "Foto nehmen", false, photo), walk())];
    foot.replaceChildren(msg, ...k);
  }
  /* Finger: einer schiebt, zwei machen größer, kleiner und drehen */
  const P = new Map(); let two = null; const pair = () => { const [a, b] = [...P.values()]; return [Math.hypot(a[0] - b[0], a[1] - b[1]), Math.atan2(b[1] - a[1], b[0] - a[0])]; };
  over.onpointerdown = (e) => { try { over.setPointerCapture(e.pointerId); } catch { /* egal */ } P.set(e.pointerId, [e.clientX, e.clientY]); two = P.size === 2 ? pair() : null; tip.hidden = true; };
  over.onpointermove = (e) => { const p = P.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; P.set(e.pointerId, [e.clientX, e.clientY]); const m = at.dist / f() * (W / body.clientWidth) / P.size; at.x += dx * m; at.y -= dy * m; if (P.size === 2 && two) { const n = pair(), k = two[0] / Math.max(10, n[0]); let t = n[1] - two[1]; if (t > Math.PI) t -= 2 * Math.PI; if (t < -Math.PI) t += 2 * Math.PI; const d = Math.min(25, Math.max(1.2, at.dist * k)); at.x *= d / at.dist; at.y = EYE + (at.y - EYE) * d / at.dist; at.dist = d; at.turn = Math.max(-1.4, Math.min(1.4, at.turn - t * 1.5)); two = n; } draw(); };
  over.onpointerup = over.onpointercancel = (e) => { P.delete(e.pointerId); two = null; }; over.onwheel = (e) => { e.preventDefault(); at.dist = Math.min(25, Math.max(1.2, at.dist * Math.exp(e.deltaY * 0.001))); draw(); };
  const step = (t, label, fn) => el("button", { textContent: t, ariaLabel: label, onclick: () => { fn(); tip.hidden = true; draw(); } }), far = (k) => { const d = Math.min(25, Math.max(1.2, at.dist * k)); at.x *= d / at.dist; at.y = EYE + (at.y - EYE) * d / at.dist; at.dist = d; };
  body.append(el("div", { className: "side" }, step("+", "größer", () => far(0.9)), step("−", "kleiner", () => far(1 / 0.9)), step("⟲", "nach links drehen", () => { at.turn += 0.12; }), step("⟳", "nach rechts drehen", () => { at.turn -= 0.12; })));
  start(); buttons(); try { r = new THREE.WebGLRenderer({ canvas: over, antialias: true, alpha: true }); scene = new THREE.Scene(); light(scene); scene.add(thing = model()); } catch { say("Dieser Browser zeigt keine 3D-Ansicht."); }
  size(); const ro = new ResizeObserver(size); ro.observe(body); stop = () => { off(); ro.disconnect(); r?.dispose(); r = null; };
  if (/^(localhost|127\.)/.test(location.hostname)) window.__platz = { at, get stream() { return !!stream; }, get pic() { return !!pic; } };
}

/* ---------- iPhone ---------- */
async function quickLook(btn) {
  btn.disabled = true; try { const { USDZExporter } = await import("./USDZExporter.js"), s = new THREE.Scene(); s.add(model(THREE.MeshStandardMaterial)); s.updateMatrixWorld(true); const data = await new USDZExporter().parseAsync(s, { ar: { anchoring: { type: "plane" }, planeAnchoring: { alignment: "horizontal" } }, quickLookCompatible: true }), a = el("a", { rel: "ar", href: URL.createObjectURL(new Blob([data], { type: "model/vnd.usdz+zip" })) }); a.append(el("img", { alt: "" })); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
  catch { btn.textContent = "Geht hier nicht"; } btn.disabled = false;
}

/* ---------- Live ---------- */
async function liveView() {
  opt.free?.();
  mem("1"); const ui = el("div", { className: "arui" }), pic = el("div", { className: "arpic" }), tip = el("p", { className: "artip", role: "status" }), ctl = el("div", { className: "arctl" }); ui.append(el("div", { className: "arcard" }, pic, tip), ctl); root.className = "live"; root.replaceChildren(ui);
  const r = new THREE.WebGLRenderer({ antialias: false, alpha: true, stencil: false }), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(); r.xr.enabled = true; r.setPixelRatio(1); r.setSize(320, 320); r.xr.setFramebufferScaleFactor(0.6); light(scene);
  let session; try { session = await navigator.xr.requestSession("immersive-ar", { requiredFeatures: ["hit-test"], optionalFeatures: ["dom-overlay", "anchors"], domOverlay: { root } }); } catch (e) { mem(""); root.className = "menu"; root.replaceChildren(bar("Vor Ort ansehen"), el("p", { textContent: e?.name === "NotAllowedError" ? "Die Kamera wurde nicht freigegeben. Bitte in den Einstellungen des Browsers erlauben." : "Die Kamera-Ansicht startet auf diesem Gerät nicht. Bitte ein Foto nehmen." }), el("div", { className: "choice" }, el("button", { className: "press", textContent: "Zurück zum Bild", onclick: () => openView(opt) }))); r.dispose(); return; }
  r.xr.setReferenceSpaceType("local"); await r.xr.setSession(session);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.08, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf57c00 })), line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xf57c00 })), thing = model(), base = new THREE.Group(); ring.visible = line.visible = base.visible = false; base.add(thing); scene.add(ring, line, base);
  const space = await session.requestReferenceSpace("viewer"); let src = await session.requestHitTestSource({ space }); const move = { x: 0, y: 0, z: 0, a: 0 }; let hit = null, first = null, anchor = null, rel = null, placed = false, want = null;
  let shown = ""; const say = () => { const k = placed ? "" : !hit ? "scan" : first ? "spot2" : "spot1"; tip.textContent = placed ? "Steht fest. Lauf herum!" : !hit ? "Handy langsam hin und her" : !opt.onWall ? "Auf den Boden tippen" : first ? "Weiter rechts noch einmal tippen" : "Boden an der Wand antippen"; if (k === shown) return; shown = k; pic.innerHTML = k === "scan" ? Bild.scan() : k ? Bild.spot(k === "spot2" ? 2 : 1, opt.onWall) : ""; };
  const nudge = () => { thing.position.set(move.x, move.y, move.z); thing.rotation.y = move.a; }, b = (t, label, fn) => el("button", { textContent: t, ariaLabel: label, onclick: () => { fn(); nudge(); } });
  const controls = () => { ctl.replaceChildren(...(placed ? [b("←", "nach links", () => { move.x -= 0.05; }), b("→", "nach rechts", () => { move.x += 0.05; }), b("↑", "höher", () => { move.y += 0.05; }), b("↓", "tiefer", () => { move.y -= 0.05; }), ...(opt.onWall ? [] : [b("⟲", "drehen", () => { move.a += Math.PI / 12; })]), el("button", { textContent: "Neu setzen", onclick: async () => { src = await session.requestHitTestSource({ space }); hit = null; placed = false; first = null; anchor?.delete?.(); anchor = null; base.visible = line.visible = false; Object.assign(move, { x: 0, y: 0, z: 0, a: 0 }); nudge(); controls(); say(); } })] : []), el("button", { textContent: "Beenden", onclick: () => session.end() })); };
  ctl.addEventListener("beforexrselect", (e) => e.preventDefault()); controls(); say();
  const put = (p, dir) => { const Y = new THREE.Vector3(0, 1, 0), X = dir.clone().setY(0).normalize(), Z = X.clone().cross(Y); base.matrixAutoUpdate = false; base.matrix.makeBasis(X, Y, Z).setPosition(p); base.visible = placed = true; line.visible = ring.visible = false; want = p.clone(); src.cancel?.(); controls(); say(); };
  session.addEventListener("select", () => {
    if (placed || !ring.visible) return; const p = ring.position.clone(), eye = r.xr.getCamera().getWorldPosition(new THREE.Vector3());
    if (!opt.onWall) { const look = p.clone().sub(eye).setY(0); put(p, new THREE.Vector3(-look.z, 0, look.x)); return; }
    if (!first) { first = p; say(); return; } if (p.distanceTo(first) < 0.25) { tip.textContent = "Bitte etwas weiter entfernt tippen, mindestens 30 cm."; return; }
    const d = p.clone().sub(first), q = eye.clone().sub(first); if (d.clone().cross(new THREE.Vector3(0, 1, 0)).dot(q) < 0) d.negate(); put(first, d); // vorn ist dort, wo man steht
  });
  let lastSay = 0, n0 = 0, t0 = 0; r.setAnimationLoop((t, frame) => {
    if (!t0) t0 = t; else if (++n0 === 90 && (t - t0) / 90 > 66) tip.textContent = "Dein Handy ist hier zu langsam. Besser: mit einem Foto.";
    if (frame) { const ref = r.xr.getReferenceSpace(), was = !!hit; if (!placed) { hit = frame.getHitTestResults(src)[0] ?? null; const pose = hit?.getPose(ref), up = pose ? new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion().copy(pose.transform.orientation)).y : 0; ring.visible = !!pose && up > 0.8; if (ring.visible) ring.position.copy(pose.transform.position); else hit = null; if (was !== !!hit && t - lastSay > 700) { lastSay = t; say(); } if (first && hit) { line.geometry.setFromPoints([first, ring.position]); line.visible = true; } }
      else if (want) { const p = want; want = null; try { frame.createAnchor?.(new XRRigidTransform({ x: p.x, y: p.y, z: p.z }), ref)?.then((x) => { rel = new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z).multiply(base.matrix); anchor = x; }).catch(() => {}); } catch { /* ohne Anker bleibt die Stelle trotzdem fest, nur ungenauer */ } }
      else if (anchor && rel) { const pose = frame.getPose(anchor.anchorSpace, ref); if (pose) base.matrix.fromArray(pose.transform.matrix).multiply(rel); } }
    r.render(scene, cam);
  });
  session.addEventListener("end", () => { mem(""); r.setAnimationLoop(null); r.dispose(); stop = null; if (!root.hidden) close(); }); stop = () => session.end().catch(() => {});
  if (/^(localhost|127\.)/.test(location.hostname)) window.__ar = { base, ring, thing, session, get placed() { return placed; } };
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
