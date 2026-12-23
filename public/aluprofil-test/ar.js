/**
 * Vor Ort ansehen: das Gestell in echter Größe an der eigenen Wand.
 * 1. Live (WebXR, Android mit Chrome): bleibt stehen, man kann darum herumgehen. Zwei Punkte am Boden legen die Wand fest,
 *    das klappt sicherer als eine kahle Wand zu erkennen.
 * 2. iPhone und iPad: Übergabe an die AR-Ansicht von Apple (USDZ).
 * 3. Foto: ein Rechteck mit bekannter Größe (Tür, Fenster) ergibt Kameraposition und Maßstab. Geht auf jedem Gerät.
 * Modell in mm mit z nach oben; draußen in Metern mit y nach oben.
 */
import * as THREE from "three";

const root = document.getElementById("ar"), el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k in e ? (e[k] = v) : e.setAttribute(k, v); e.append(...kids); return e; };
const light = (s) => { s.add(new THREE.HemisphereLight(0xffffff, 0x777b80, 2.2)); const d = new THREE.DirectionalLight(0xffffff, 1.6); d.position.set(1, 3, 2); s.add(d); };
let opt = null, stop = null;

/** Lage des Modells zur Wand: X nach rechts, Y nach oben, Z von der Wand weg, Nullpunkt am Boden an der Wand, Mitte des Modells bei x = 0 */
export function toWall(st, onWall) {
  const m = new THREE.Matrix4();
  if (onWall) m.set(-1, 0, 0, st.w / 2, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1); else m.set(1, 0, 0, -st.w / 2, 0, 0, 1, 0, 0, -1, 0, st.d, 0, 0, 0, 1);
  return new THREE.Matrix4().makeScale(0.001, 0.001, 0.001).multiply(m);
}
function model() { const g = opt.make(), h = new THREE.Group(); g.matrixAutoUpdate = false; g.matrix.copy(toWall(opt.st, opt.onWall)); h.add(g); return h; }

function close() { stop?.(); stop = null; root.hidden = true; root.replaceChildren(); root.className = ""; document.body.style.overflow = ""; }
const bar = (title) => el("div", { className: "arhead" }, el("b", { textContent: title }), el("button", { className: "x", ariaLabel: "Schließen", textContent: "×", onclick: close }));
addEventListener("keydown", (e) => { if (e.key === "Escape" && !root.hidden) close(); });

export async function openView(o) {
  opt = o; root.hidden = false; document.body.style.overflow = "hidden"; root.className = "menu";
  const live = el("button", { id: "ar-live", disabled: true }, el("b", { textContent: "Live durch die Kamera" }), el("small", { textContent: "wird geprüft …" })), photo = el("button", { id: "ar-photo", onclick: () => photoView() }, el("b", { textContent: "Mit einem Foto" }), el("small", { textContent: "Wand fotografieren, Tür markieren, fertig" })), list = el("div", { className: "choice" }, live, photo);
  root.replaceChildren(bar("Vor Ort ansehen"), el("p", { textContent: `${o.name} in echter Größe ${o.onWall ? "an deiner Wand" : "bei dir"}.` }), list);
  const quick = document.createElement("a"); if (quick.relList?.supports?.("ar")) list.prepend(el("button", { id: "ar-ios", onclick: (e) => quickLook(e.currentTarget) }, el("b", { textContent: "Mit iPhone oder iPad ansehen" }), el("small", { textContent: "öffnet die AR-Ansicht von Apple" })));
  let ok = false; try { ok = !!(await navigator.xr?.isSessionSupported("immersive-ar")); } catch { /* im Rahmen gesperrt */ }
  const note = live.querySelector("small"); if (ok) { live.disabled = false; live.onclick = liveView; note.textContent = "Handy bewegen, Dach bleibt stehen, herumlaufen"; if (!o.onWall) note.textContent = "Handy bewegen, es bleibt stehen, herumlaufen"; } else note.textContent = "Geht nur mit Android und Chrome auf einer eigenen Internetseite. Hier bitte ein Foto nehmen.";
}

/* ---------- iPhone ---------- */
async function quickLook(btn) {
  btn.disabled = true; try { const { USDZExporter } = await import("./USDZExporter.js"), s = new THREE.Scene(); s.add(model()); s.updateMatrixWorld(true); const data = await new USDZExporter().parseAsync(s, { ar: { anchoring: { type: "plane" }, planeAnchoring: { alignment: "horizontal" } }, quickLookCompatible: true }), a = el("a", { rel: "ar", href: URL.createObjectURL(new Blob([data], { type: "model/vnd.usdz+zip" })) }); a.append(el("img", { alt: "" })); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
  catch { btn.querySelector("small").textContent = "Das ging hier nicht. Bitte ein Foto nehmen."; } btn.disabled = false;
}

/* ---------- Live ---------- */
async function liveView() {
  const ui = el("div", { className: "arui" }), tip = el("p", { className: "artip", role: "status" }), ctl = el("div", { className: "arctl" }); ui.append(tip, ctl); root.className = "live"; root.replaceChildren(ui);
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true }), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(); r.xr.enabled = true; r.setPixelRatio(Math.min(2, devicePixelRatio)); r.setSize(innerWidth, innerHeight); light(scene);
  let session; try { session = await navigator.xr.requestSession("immersive-ar", { requiredFeatures: ["hit-test"], optionalFeatures: ["dom-overlay", "local-floor", "anchors"], domOverlay: { root } }); } catch (e) { root.className = "menu"; root.replaceChildren(bar("Vor Ort ansehen"), el("p", { textContent: e?.name === "NotAllowedError" ? "Die Kamera wurde nicht freigegeben. Bitte in den Einstellungen des Browsers erlauben." : "Die Kamera-Ansicht startet auf diesem Gerät nicht. Bitte ein Foto nehmen." }), el("div", { className: "choice" }, el("button", { onclick: () => photoView() }, el("b", { textContent: "Mit einem Foto" })))); r.dispose(); return; }
  r.xr.setReferenceSpaceType("local"); await r.xr.setSession(session);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.08, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf57c00 })), line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xf57c00 })), thing = model(), base = new THREE.Group(); ring.visible = line.visible = base.visible = false; base.add(thing); scene.add(ring, line, base);
  const src = await session.requestHitTestSource({ space: await session.requestReferenceSpace("viewer") }), move = { x: 0, y: 0, z: 0, a: 0 }; let hit = null, first = null, anchor = null, rel = null, placed = false, want = null;
  const say = () => { tip.textContent = placed ? "Steht fest. Geh ruhig näher heran und darum herum." : !hit ? "Handy langsam über den Boden bewegen, bis ein oranger Ring erscheint." : !opt.onWall ? "Ring dorthin zielen, wo es stehen soll, und tippen." : first ? "Jetzt weiter rechts an der Wand entlang auf den Boden zielen und tippen." : "Auf den Boden direkt an der Wand zielen, dort wo die Mitte sein soll, und tippen."; };
  const nudge = () => { thing.position.set(move.x, move.y, move.z); thing.rotation.y = move.a; }, b = (t, label, fn) => el("button", { textContent: t, ariaLabel: label, onclick: () => { fn(); nudge(); } });
  const controls = () => { ctl.replaceChildren(...(placed ? [b("←", "nach links", () => { move.x -= 0.05; }), b("→", "nach rechts", () => { move.x += 0.05; }), b("↑", "höher", () => { move.y += 0.05; }), b("↓", "tiefer", () => { move.y -= 0.05; }), ...(opt.onWall ? [] : [b("⟲", "drehen", () => { move.a += Math.PI / 12; })]), el("button", { textContent: "Neu setzen", onclick: () => { placed = false; first = null; anchor?.delete?.(); anchor = null; base.visible = line.visible = false; Object.assign(move, { x: 0, y: 0, z: 0, a: 0 }); nudge(); controls(); say(); } })] : []), el("button", { textContent: "Beenden", onclick: () => session.end() })); };
  ctl.addEventListener("beforexrselect", (e) => e.preventDefault()); controls(); say();
  const put = (p, dir) => { const Y = new THREE.Vector3(0, 1, 0), X = dir.clone().setY(0).normalize(), Z = X.clone().cross(Y); base.matrixAutoUpdate = false; base.matrix.makeBasis(X, Y, Z).setPosition(p); base.visible = placed = true; line.visible = ring.visible = false; want = p.clone(); controls(); say(); };
  session.addEventListener("select", () => {
    if (placed || !ring.visible) return; const p = ring.position.clone(), eye = r.xr.getCamera().getWorldPosition(new THREE.Vector3());
    if (!opt.onWall) { const look = p.clone().sub(eye).setY(0); put(p, new THREE.Vector3(-look.z, 0, look.x)); return; }
    if (!first) { first = p; say(); return; } if (p.distanceTo(first) < 0.25) { tip.textContent = "Bitte etwas weiter entfernt tippen, mindestens 30 cm."; return; }
    const d = p.clone().sub(first), q = eye.clone().sub(first); if (d.clone().cross(new THREE.Vector3(0, 1, 0)).dot(q) < 0) d.negate(); put(first, d); // vorn ist dort, wo man steht
  });
  r.setAnimationLoop((t, frame) => {
    if (frame) { const ref = r.xr.getReferenceSpace(), was = !!hit; if (!placed) { hit = frame.getHitTestResults(src)[0] ?? null; const pose = hit?.getPose(ref), up = pose ? new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion().copy(pose.transform.orientation)).y : 0; ring.visible = !!pose && up > 0.8; if (ring.visible) ring.position.copy(pose.transform.position); else hit = null; if (was !== !!hit) say(); if (first && hit) { line.geometry.setFromPoints([first, ring.position]); line.visible = true; } }
      else if (want) { const p = want; want = null; try { frame.createAnchor?.(new XRRigidTransform({ x: p.x, y: p.y, z: p.z }), ref)?.then((x) => { rel = new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z).multiply(base.matrix); anchor = x; }).catch(() => {}); } catch { /* ohne Anker bleibt die Stelle trotzdem fest, nur ungenauer */ } }
      else if (anchor && rel) { const pose = frame.getPose(anchor.anchorSpace, ref); if (pose) base.matrix.fromArray(pose.transform.matrix).multiply(rel); } }
    r.render(scene, cam);
  });
  session.addEventListener("end", () => { r.setAnimationLoop(null); r.dispose(); stop = null; if (!root.hidden) close(); }); stop = () => session.end().catch(() => {});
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
function photoView() {
  root.className = "photo"; let mm35 = 0; const input = el("input", { type: "file", accept: "image/*", id: "ar-file", hidden: true }), body = el("div", { className: "arbody" }), foot = el("div", { className: "arfoot" });
  root.replaceChildren(bar("Mit einem Foto"), body, foot, input);
  body.append(el("div", { className: "howto" }, el("p", { textContent: opt.onWall ? "Fotografiere die Wand so, dass die ganze Tür und der Boden davor zu sehen sind. Am besten 4 bis 6 m Abstand und leicht schräg." : "Fotografiere die Stelle mit einer Tür oder einem Fenster daneben. Daran erkennt das Programm die Größe." }), el("button", { className: "go", id: "ar-pick", textContent: "Foto aufnehmen oder auswählen", onclick: () => input.click() })));
  input.onchange = () => { const f = input.files?.[0]; if (!f) return; mm35 = 0; f.slice(0, 131072).arrayBuffer().then((b) => { mm35 = focal35(b); }).catch(() => {}); const img = new Image(); img.onload = () => edit(img); img.onerror = () => { foot.textContent = "Dieses Bild lässt sich nicht öffnen."; }; img.src = URL.createObjectURL(f); };
  function edit(img) {
    const max = 1800, k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k), pic = el("canvas", { width: w, height: h }), over = el("canvas", { width: w, height: h, className: "over" }), wrap = el("div", { className: "pic" }, pic, over); pic.getContext("2d").drawImage(img, 0, 0, w, h); URL.revokeObjectURL(img.src);
    const P = [[0.42, 0.78], [0.58, 0.78], [0.58, 0.4], [0.42, 0.4]].map(([x, y]) => [x * w, y * h]), names = ["unten links", "unten rechts", "oben rechts", "oben links"], dots = P.map((_, i) => el("button", { className: "dot", ariaLabel: `Ecke ${names[i]}` })), poly = document.createElementNS("http://www.w3.org/2000/svg", "svg"), shape = document.createElementNS(poly.namespaceURI, "polygon"); poly.append(shape); poly.setAttribute("viewBox", `0 0 ${w} ${h}`); wrap.append(poly, ...dots); const zoom = el("canvas", { width: 120, height: 120, className: "zoom", hidden: true }); wrap.append(zoom); body.replaceChildren(wrap);
    const fit = () => { const W = body.clientWidth, H = body.clientHeight, s = Math.min(W / w, H / h); wrap.style.width = `${w * s}px`; wrap.style.height = `${h * s}px`; }; fit(); const ro = new ResizeObserver(fit); ro.observe(body);
    let r = null, scene, cam, thing, size = [...DOORS.haus.slice(1)], step = 1; const at = { x: 0, y: 0, z: 0 };
    const paint = () => { P.forEach(([x, y], i) => { dots[i].style.left = `${x / w * 100}%`; dots[i].style.top = `${y / h * 100}%`; }); shape.setAttribute("points", P.map((p) => p.join()).join(" ")); };
    dots.forEach((d, i) => { const go = (e) => { const b = wrap.getBoundingClientRect(); P[i] = [Math.min(w, Math.max(0, (e.clientX - b.left) / b.width * w)), Math.min(h, Math.max(0, (e.clientY - b.top) / b.height * h))]; paint(); const z = zoom.getContext("2d"); zoom.hidden = false; zoom.style.left = P[i][0] > w / 2 ? "8px" : "auto"; zoom.style.right = P[i][0] > w / 2 ? "auto" : "8px"; z.fillRect(0, 0, 120, 120); const c = 60 * w / b.width / 2.5; z.drawImage(pic, P[i][0] - c, P[i][1] - c, 2 * c, 2 * c, 0, 0, 120, 120); z.strokeStyle = "#f57c00"; z.lineWidth = 2; z.beginPath(); z.moveTo(60, 40); z.lineTo(60, 80); z.moveTo(40, 60); z.lineTo(80, 60); z.stroke(); }; d.onpointerdown = (e) => { d.setPointerCapture(e.pointerId); e.preventDefault(); d.onpointermove = go; }; d.onpointerup = d.onpointercancel = () => { d.onpointermove = null; zoom.hidden = true; }; d.onkeydown = (e) => { const v = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[e.key]; if (v) { e.preventDefault(); P[i][0] += v[0]; P[i][1] += v[1]; paint(); } }; }); paint();
    const mark = () => { step = 1; wrap.classList.remove("done"); const sel = el("select", { id: "ar-door" }, ...Object.entries(DOORS).map(([k, d]) => el("option", { value: k, textContent: d[0] }))), a = el("input", { type: "number", id: "ar-w", inputMode: "decimal", value: Math.round(size[0] * 100) }), b = el("input", { type: "number", id: "ar-h", inputMode: "decimal", value: Math.round(size[1] * 100) }); sel.onchange = () => { const d = DOORS[sel.value]; a.value = Math.round(d[1] * 100); b.value = Math.round(d[2] * 100); };
      foot.replaceChildren(el("p", { textContent: "Zieh die vier Punkte auf die Ecken der Türöffnung und gib ihre Größe ein." }), el("div", { className: "opts three" }, el("label", {}, "Was ist das?", sel), el("label", {}, "Breite in cm", a), el("label", {}, "Höhe in cm", b)), el("button", { className: "go", id: "ar-ok", textContent: "Passt, einsetzen", onclick: () => { size = [+a.value / 100, +b.value / 100]; const q = size[0] > 0.1 && size[1] > 0.1 ? pose(P, ...size, w, h, mm35 > 12 && mm35 < 120 ? mm35 / 43.27 * Math.hypot(w, h) / Math.max(w, h) : 0) : null; if (!q) { foot.firstChild.textContent = "Das ergibt kein Rechteck. Bitte die vier Punkte noch einmal prüfen."; return; } put(q, sel.value === "fenster"); } })); };
    const draw = () => { thing.position.set(at.x, at.y, at.z); r.render(scene, cam); };
    const put = (q, high) => { step = 2; wrap.classList.add("done"); if (!r) { r = new THREE.WebGLRenderer({ canvas: over, antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setSize(w, h, false); scene = new THREE.Scene(); light(scene); thing = model(); scene.add(thing); } cam = new THREE.Camera(); const N = 0.05, F = 200; cam.projectionMatrix.set(2 * q.f / w, 0, 0, 0, 0, 2 * q.f / h, 0, 0, 0, 0, -(F + N) / (F - N), -2 * F * N / (F - N), 0, 0, -1, 0); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.matrixAutoUpdate = false; cam.matrix.copy(q.view).invert(); cam.matrixWorldNeedsUpdate = true;
      at.x = opt.onWall ? 0 : size[0] / 2 + opt.st.w / 2000 + 0.2; at.y = high ? -0.9 : 0; at.z = 0; const s = (id, label, k2, lo, hi) => { const i = el("input", { type: "range", id, min: lo, max: hi, step: 0.01, value: at[k2] }); i.oninput = () => { at[k2] = +i.value; draw(); }; return el("label", {}, label, i); };
      foot.replaceChildren(el("div", { className: "opts three" }, s("ar-x", "links und rechts", "x", -4, 4), s("ar-y", "höher und tiefer", "y", -2, 2), s("ar-z", "Abstand zur Wand", "z", 0, 4)), el("div", { className: "row" }, el("button", { textContent: "Ecken ändern", onclick: mark }), el("button", { className: "go", id: "ar-save", textContent: "Bild speichern", onclick: (e) => { const c = el("canvas", { width: w, height: h }), x = c.getContext("2d"), bt = e.currentTarget; x.drawImage(pic, 0, 0); x.drawImage(over, 0, 0); c.toBlob((b) => opt.save(`${opt.name}-vor-Ort.jpg`, b, bt), "image/jpeg", 0.92); } }))); draw(); };
    mark(); stop = () => { ro.disconnect(); r?.dispose(); };
    if (/^(localhost|127\.)/.test(location.hostname)) window.__foto = { P, paint, w, h, at, get cam() { return cam; }, get step() { return step; } };
  }
}
