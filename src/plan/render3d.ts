/**
 * 3D-Gesamtansicht der Ebenen für den Export (erste PDF-Seite ab zwei Ebenen).
 * Grundriss deutlich, Ebenen nur ganz blass angedeutet, Leitungen maßstäblich in ihrer Form:
 * Rohre rund, Luft- und Kabelkanäle rechteckig bzw. rund. Fehlen Maße, wird die gleiche
 * Platzhaltergröße wie in der Draufsicht gezeigt (nur Darstellung, kein Maß).
 * Alles wird auf diesem Gerät gerechnet.
 */
import * as THREE from "three";
import type { Point } from "../viewport";
import { PLACEHOLDER_DEVICE_MM, PLACEHOLDER_PIPE_MM, ductPlaceholder, fittingPorts } from "./elements";
import { formatHeight, groundLevel, levelOfElement, levelsOf, riserOf } from "./levels";
import type { Duct, PlanPage, Pipe } from "./model";
import { pageBgRect } from "./exportPlan";

/** Abstand der Begleitleitungen nebeneinander (mm, nur Darstellung) */
const LANE_MM = 70;

function offsetWorld(P: Point[], d: number): Point[] {
  if (!d || P.length < 2) return P;
  const nrm = (a: Point, b: Point) => { const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: -(b.y - a.y) / l, y: (b.x - a.x) / l }; };
  return P.map((p, i) => {
    const n1 = i > 0 ? nrm(P[i - 1], p) : null, n2 = i < P.length - 1 ? nrm(p, P[i + 1]) : null;
    if (!n1) return { x: p.x + n2!.x * d, y: p.y + n2!.y * d };
    if (!n2) return { x: p.x + n1.x * d, y: p.y + n1.y * d };
    const mx = n1.x + n2.x, my = n1.y + n2.y, ml = Math.hypot(mx, my) || 1;
    const cos = (mx / ml) * n1.x + (my / ml) * n1.y;
    const k = d / Math.max(cos, 0.3);
    return { x: p.x + (mx / ml) * k, y: p.y + (my / ml) * k };
  });
}

function loadTexture(url: string): Promise<THREE.Texture> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => { const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; res(t); };
    img.onerror = () => rej(new Error("Grundriss konnte nicht geladen werden"));
    img.src = url;
  });
}

export interface Render3dResult { url: string; width: number; height: number }

export async function renderLevels3d(page: PlanPage, assets: Record<string, string>, width = 2400, height = 1500): Promise<Render3dResult> {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#ffffff");
  scene.add(new THREE.AmbientLight(0xffffff, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.position.set(-0.5, -1, 2);
  scene.add(sun);
  const levels = levelsOf(page);
  const box = new THREE.Box3();
  const extend = (x: number, y: number, z: number) => box.expandByPoint(new THREE.Vector3(x, y, z));
  const disposables: { dispose(): void }[] = [];
  const mat = (color: string, opts: THREE.MeshStandardMaterialParameters = {}) => { const m = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05, ...opts }); disposables.push(m); return m; };

  // Grundriss (deutlich) und Umriss der Ebenen
  const ground = groundLevel(page);
  const bgr = pageBgRect(page);
  let planRect = bgr;
  if (!planRect) {
    // ohne Grundriss: Fläche um die Bauteile
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const e of page.elements) for (const q of "points" in e ? e.points : "at" in e ? [e.at] : []) { minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x); minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y); }
    if (Number.isFinite(minX)) { const m = Math.max(maxX - minX, maxY - minY) * 0.1 + 500; planRect = { minX: minX - m, maxX: maxX + m, minY: minY - m, maxY: maxY + m }; }
  }
  if (!planRect) planRect = { minX: 0, maxX: 10000, minY: 0, maxY: 6000 };
  const pw = planRect.maxX - planRect.minX, ph = planRect.maxY - planRect.minY;
  const addPlane = async (z: number, url: string | null, opacity: number, color: string, rect = planRect!) => {
    const w = rect.maxX - rect.minX, hgt = rect.maxY - rect.minY;
    const geo = new THREE.PlaneGeometry(w, hgt);
    disposables.push(geo);
    let m: THREE.Material;
    if (url) {
      const tex = await loadTexture(url);
      disposables.push(tex);
      m = new THREE.MeshBasicMaterial({ map: tex, transparent: opacity < 1, opacity, side: THREE.DoubleSide, depthWrite: opacity >= 1 });
    } else m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false });
    disposables.push(m);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set((rect.minX + rect.maxX) / 2, (rect.minY + rect.maxY) / 2, z);
    scene.add(mesh);
    extend(rect.minX, rect.minY, z); extend(rect.maxX, rect.maxY, z);
  };
  const outline = (z: number, color: string, opacity: number) => {
    const pts = [[planRect!.minX, planRect!.minY], [planRect!.maxX, planRect!.minY], [planRect!.maxX, planRect!.maxY], [planRect!.minX, planRect!.maxY], [planRect!.minX, planRect!.minY]].map(([x, y]) => new THREE.Vector3(x, y, z));
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
    disposables.push(g, m);
    scene.add(new THREE.Line(g, m));
  };
  if (page.background && assets[page.background.assetId] && page.backgroundVisible) await addPlane(ground.height, assets[page.background.assetId], 1, "#ffffff", bgr ?? planRect);
  else await addPlane(ground.height, null, 0.06, ground.color);
  outline(ground.height, ground.color, 0.5);
  for (const l of levels) {
    if (l.id === ground.id) continue;
    if (l.background && assets[l.background.assetId]) {
      const s = l.mmPerPx ?? page.calibration?.mmPerPx ?? 1, b = l.background;
      const x = b.x ?? 0, y = b.y ?? 0;
      await addPlane(l.height, assets[b.assetId], 0.22, l.color, { minX: x, maxX: x + b.widthPx * s, minY: y - b.heightPx * s, maxY: y });
    }
    await addPlane(l.height, null, 0.05, l.color);
    outline(l.height, l.color, 0.3);
  }

  // Leitungen
  const up = new THREE.Vector3(0, 1, 0);
  const segMesh = (a: THREE.Vector3, b: THREE.Vector3, geoFor: (len: number) => THREE.BufferGeometry, m: THREE.Material, rotZ?: number) => {
    const len = a.distanceTo(b);
    if (len < 1e-3) return;
    const geo = geoFor(len);
    disposables.push(geo);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
    if (rotZ !== undefined) mesh.rotateY(rotZ);
    scene.add(mesh);
    extend(a.x, a.y, a.z); extend(b.x, b.y, b.z);
  };
  const lineShape = (e: Pipe | Duct): { round: boolean; w: number; h: number } => {
    if (e.type === "pipe") { const d = e.diameter ?? (e.kind === "elektro" ? 14 : PLACEHOLDER_PIPE_MM); return { round: true, w: d, h: d }; }
    if (e.shape === "round" && e.medium !== "kabel") { const d = e.diameter ?? ductPlaceholder(e); return { round: true, w: d, h: d }; }
    const w = e.width ?? ductPlaceholder(e);
    return { round: false, w, h: e.height ?? (e.medium === "kabel" ? 60 : w) };
  };
  const drawRun = (pts3: THREE.Vector3[], e: Pipe | Duct, m: THREE.Material) => {
    const sh = lineShape(e);
    for (let i = 1; i < pts3.length; i++) {
      const a = pts3[i - 1], b = pts3[i];
      if (sh.round) segMesh(a, b, (len) => new THREE.CylinderGeometry(sh.w / 2, sh.w / 2, len + (e.type === "pipe" ? 0 : 0), 20), m);
      else {
        // Rechteckkanal: Breite waagrecht quer zur Achse, Höhe senkrecht (bei senkrechten Stücken Breite in x)
        const vertical = Math.abs(b.z - a.z) > Math.hypot(b.x - a.x, b.y - a.y);
        segMesh(a, b, (len) => new THREE.BoxGeometry(sh.w, len + (vertical ? 0 : sh.h * 0), sh.h), m, vertical ? 0 : undefined);
      }
    }
    if (sh.round) for (const p of pts3) {
      const g = new THREE.SphereGeometry(sh.w / 2, 16, 12);
      disposables.push(g);
      const s = new THREE.Mesh(g, m);
      s.position.copy(p);
      scene.add(s);
    } else for (let i = 1; i < pts3.length - 1; i++) {
      const g = new THREE.BoxGeometry(sh.w, sh.w, sh.h);
      disposables.push(g);
      const s = new THREE.Mesh(g, m);
      s.position.copy(pts3[i]);
      scene.add(s);
    }
  };
  const visible = (e: Pipe | Duct) => page.layers[e.type === "duct" ? "kanaele" : e.kind === "kondensat" ? "kondensat" : "rohre"]?.visible !== false;
  for (const e of page.elements) {
    if ((e.type !== "pipe" && e.type !== "duct") || !visible(e)) continue;
    const lv = levelOfElement(page, e);
    const sh = lineShape(e);
    // Kanäle liegen mit ihrer Unterkante auf der Ebene, Rohre mit der Achse knapp darüber
    const z = lv.height + (e.type === "duct" ? sh.h / 2 : sh.w / 2 + 2);
    const P = offsetWorld(e.points, (e.lane ?? 0) * LANE_MM);
    const m = mat(e.color, e.type === "duct" && e.medium !== "kabel" ? { transparent: true, opacity: 0.85 } : {});
    drawRun(P.map((q) => new THREE.Vector3(q.x, q.y, z)), e, m);
    const r = riserOf(page, e);
    if (r) {
      const fromSh = lineShape(r.from);
      const z0 = r.fromLevel.height + (r.from.type === "duct" ? fromSh.h / 2 : fromSh.w / 2 + 2);
      drawRun([new THREE.Vector3(P[0].x, P[0].y, z0), new THREE.Vector3(P[0].x, P[0].y, z)], e, m);
      // Bogen oben und unten sichtbar machen (Eckstück in Kanalgröße)
      if (!sh.round) for (const zz of [z0, z]) {
        const g = new THREE.BoxGeometry(sh.w, sh.w, sh.h);
        disposables.push(g);
        const s3 = new THREE.Mesh(g, m);
        s3.position.set(P[0].x, P[0].y, zz);
        scene.add(s3);
      }
    }
  }
  // Abgänge von Formteilen (T-Stück, Abzweig, Kreuzstück, Hosenstück): kurzes Stück in der Größe des Kanals
  for (const f of page.elements) {
    if (f.type !== "fitting" || page.layers.kanaele?.visible === false) continue;
    const ports = fittingPorts(f);
    if (!ports.length) continue;
    const lv = levelOfElement(page, f);
    const host = page.elements.find((x): x is Duct => x.type === "duct" && levelOfElement(page, x).id === lv.id && x.points.some((q) => Math.hypot(q.x - f.at.x, q.y - f.at.y) < 1));
    if (!host) continue;
    const sh = lineShape(host);
    const z = lv.height + sh.h / 2;
    const m = mat(host.color, host.medium !== "kabel" ? { transparent: true, opacity: 0.85 } : {});
    for (const pt of ports) drawRun([new THREE.Vector3(f.at.x, f.at.y, z), new THREE.Vector3(pt.point.x, pt.point.y, z)], host, m);
    const g = sh.round ? new THREE.SphereGeometry(sh.w / 2, 16, 12) : new THREE.BoxGeometry(sh.w, sh.w, sh.h);
    disposables.push(g);
    const c = new THREE.Mesh(g, m);
    c.position.set(f.at.x, f.at.y, z);
    scene.add(c);
  }
  // Geräte als Quader (Maße oder Platzhalter)
  for (const e of page.elements) {
    if (e.type !== "device" || page.layers.geraete?.visible === false) continue;
    const lv = levelOfElement(page, e);
    const ph = PLACEHOLDER_DEVICE_MM[e.kind] ?? PLACEHOLDER_DEVICE_MM.sonstiges;
    const w = e.width ?? ph.w, d = e.depth ?? ph.h, hh = Math.min(w, d) * 0.8;
    const g = new THREE.BoxGeometry(w, d, hh);
    disposables.push(g);
    const m = new THREE.Mesh(g, mat(e.color, { transparent: true, opacity: 0.9 }));
    m.position.set(e.at.x, e.at.y, lv.height + hh / 2);
    m.rotation.z = (e.rotation * Math.PI) / 180;
    scene.add(m);
    extend(e.at.x - w / 2, e.at.y - d / 2, lv.height); extend(e.at.x + w / 2, e.at.y + d / 2, lv.height + hh);
  }

  // Kamera: schräg von vorn rechts oben, alles im Bild
  const center = box.getCenter(new THREE.Vector3());
  const maxPlan = Math.max(pw, ph, 1);
  const zScale = 1; // maßstabsgetreu: Höhen wie im Grundriss
  scene.scale.set(1, 1, zScale);
  center.z *= zScale;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1e7, 1e7);
  cam.up.set(0, 0, 1);
  const dir = new THREE.Vector3(0.75, -1.1, 1.05).normalize();
  cam.position.copy(center).add(dir.multiplyScalar(maxPlan * 3));
  cam.lookAt(center);
  cam.updateMatrixWorld();
  // Ausdehnung im Kamerabild bestimmen
  const corners: THREE.Vector3[] = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z * zScale));
  const inv = cam.matrixWorldInverse;
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const c of corners) { const v = c.clone().applyMatrix4(inv); minU = Math.min(minU, v.x); maxU = Math.max(maxU, v.x); minV = Math.min(minV, v.y); maxV = Math.max(maxV, v.y); }
  const aspect = width / height;
  let hw = (maxU - minU) / 2 * 1.08, hh = (maxV - minV) / 2 * 1.12;
  if (hw / hh > aspect) hh = hw / aspect; else hw = hh * aspect;
  const mu = (minU + maxU) / 2, mv = (minV + maxV) / 2;
  cam.left = mu - hw; cam.right = mu + hw; cam.top = mv + hh; cam.bottom = mv - hh;
  cam.updateProjectionMatrix();

  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(width, height, false);
  renderer.render(scene, cam);
  // Beschriftung der Ebenen (Name und Höhe) an der linken vorderen Ecke
  const out = document.createElement("canvas");
  out.width = width; out.height = height;
  const ctx = out.getContext("2d")!;
  ctx.drawImage(canvas, 0, 0);
  ctx.font = `600 ${Math.round(height / 42)}px Helvetica, Arial, sans-serif`;
  ctx.textBaseline = "middle";
  for (const l of levels) {
    const p = new THREE.Vector3(planRect.minX, planRect.minY, l.height * zScale).project(cam);
    const sx = (p.x + 1) / 2 * width, sy = (1 - p.y) / 2 * height;
    const text = `${l.name} (${formatHeight(l.height)})`;
    const tw = ctx.measureText(text).width;
    const x = Math.max(8, sx - tw - 18);
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillRect(x - 6, sy - height / 60, tw + 12, height / 30);
    ctx.fillStyle = l.color;
    ctx.fillText(text, x, sy);
  }
  const url = out.toDataURL("image/png");
  renderer.dispose();
  for (const d of disposables) d.dispose();
  return { url, width, height };
}
