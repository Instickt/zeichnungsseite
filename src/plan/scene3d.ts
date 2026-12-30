/**
 * 3D-Szene eines Blatts: Grundriss, Ebenen, Leitungen, Formteile, Geräte und Gebäudeelemente
 * (Wände mit Türen und Fenstern, Decken). Gemeinsam für die 3D-Ansicht und die 3D-Seite im Export.
 * Alles wird auf diesem Gerät gerechnet. Einheit mm, z = Höhe.
 */
import * as THREE from "three";
import { placeholderDevice, fittingPorts } from "./elements";
import { groundLevel, levelOfElement, levelsOf } from "./levels";
import type { Ceiling, Duct, Opening, PlanLevel, PlanPage, Pipe, Wall } from "./model";
import { pageBgRect } from "./planSheet";
import { lineRuns, lineShape, type LineShape, type Pt3 } from "./runs3d";
import { buildDevice, partBody } from "./device3d";
import { openPart } from "./ownPart";
import { addElectro } from "../elektro/scene";
import { overWall, roofTop, slopesOf } from "./roof";
import { autoHoles, openingGeo, openingSize, outlineOf, rectThickness, wallBands } from "./building";

function loadTexture(url: string): Promise<THREE.Texture> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => { const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; res(t); };
    img.onerror = () => rej(new Error("Grundriss konnte nicht geladen werden"));
    img.src = url;
  });
}

export interface PlanRect { minX: number; maxX: number; minY: number; maxY: number }

export interface PlanScene {
  scene: THREE.Scene;
  box: THREE.Box3;
  planRect: PlanRect;
  levels: PlanLevel[];
  /** je Wand eine Gruppe (userData.wallId, userData.levelId) */
  walls: THREE.Group[];
  /** je Decke eine Gruppe (userData.ceilingId, userData.levelId) */
  ceilings: THREE.Group[];
  /** alles, was zu einer Ebene gehört (zum Aus- und Einblenden), userData.levelId */
  byLevel: Map<string, THREE.Object3D[]>;
  /** Punkte entlang aller Leitungen (für „Wand vor der Leitung wird durchsichtig“) */
  samples: { p: THREE.Vector3; levelId: string }[];
  dispose(): void;
}

export interface SceneOptions {
  /** false = Kundenansicht: ohne die durchsichtigen Flächen und Umrisse der Ebenen, der Grundriss am Boden bleibt */
  levelPlanes?: boolean;
  /** Export: Wände fest halbdurchsichtig (keine Bewegung) */
  forExport?: boolean;
}

/**
 * Leitungen aus dem Kamera-Aufmaß liegen genau auf der Wandfläche und stecken deshalb halb in der Wand. Solche Wände
 * rechnen ihre Bildtiefe um diesen Abstand (mm) nach hinten, so bleiben Leitung und Begleitleitungen von beiden Seiten sichtbar.
 */
export const WALL_BACK = 260;
function setBack(m: THREE.Material): void {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vBack;").replace("#include <project_vertex>", `#include <project_vertex>\nvBack = (projectionMatrix * vec4(mvPosition.xy, mvPosition.z - ${WALL_BACK}.0, 1.0)).zw;`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vBack;").replace("void main() {", "void main() {\ngl_FragDepth = clamp(vBack.x / vBack.y * 0.5 + 0.5, 0.0, 1.0);");
  };
  m.customProgramCacheKey = () => "wand-hinten";
}

/** Rohr entlang waagrechter Punkte, an den Ecken auf Gehrung */
function floorTube(P: Pt3[], r: number, seg = 8): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  P.forEach((p, i) => {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / l, ny = (b.x - a.x) / l;
    for (let k = 0; k < seg; k++) { const w = (k / seg) * Math.PI * 2, c = Math.cos(w), s = Math.sin(w); pos.push(p.x + nx * c * r, p.y + ny * c * r, p.z + s * r); nor.push(nx * c, ny * c, s); if (i) { const q = (i - 1) * seg, n = (k + 1) % seg; idx.push(q + k, q + n, q + seg + k, q + n, q + seg + n, q + seg + k); } }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}

export const WALL_COLOR = "#b9bec8";
export const CEILING_3D_COLOR = "#43a047";

export async function buildPlanScene(page: PlanPage, assets: Record<string, string>, opts: SceneOptions = {}): Promise<PlanScene> {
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
  const mat = (color: string, o: THREE.MeshStandardMaterialParameters = {}) => { const m = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05, ...o }); disposables.push(m); return m; };
  const byLevel = new Map<string, THREE.Object3D[]>();
  const add = (obj: THREE.Object3D, levelId: string) => {
    obj.userData.levelId = levelId;
    scene.add(obj);
    const l = byLevel.get(levelId) ?? [];
    l.push(obj);
    byLevel.set(levelId, l);
  };

  // Grundriss (deutlich) und Umriss der Ebenen
  const ground = groundLevel(page);
  const bgr = pageBgRect(page);
  let planRect: PlanRect | null = bgr;
  if (!planRect) {
    // ohne Grundriss: Fläche um die Bauteile
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const e of page.elements) for (const q of "points" in e ? e.points : "at" in e ? [e.at] : []) { minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x); minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y); }
    for (const e of page.elements) if ((e.type === "wall" || e.type === "ceiling") && e.shape === "round") for (const q of outlineOf(e)) { minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x); minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y); }
    if (Number.isFinite(minX)) { const m = Math.max(maxX - minX, maxY - minY) * 0.1 + 500; planRect = { minX: minX - m, maxX: maxX + m, minY: minY - m, maxY: maxY + m }; }
  }
  if (!planRect) planRect = { minX: 0, maxX: 10000, minY: 0, maxY: 6000 };
  const PR = planRect;
  const addPlane = async (levelId: string, z: number, url: string | null, opacity: number, color: string, rect = PR) => {
    if (opts.levelPlanes === false && opacity < 1) return;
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
    mesh.userData.plane = true;
    add(mesh, levelId);
    // vom Gebäude zählt für den Ausschnitt das Haus, nicht der ganze Garten
    if (!page.house) { extend(rect.minX, rect.minY, z); extend(rect.maxX, rect.maxY, z); }
  };
  const outline = (levelId: string, z: number, color: string, opacity: number) => {
    if (opts.levelPlanes === false) return;
    const pts = [[PR.minX, PR.minY], [PR.maxX, PR.minY], [PR.maxX, PR.maxY], [PR.minX, PR.maxY], [PR.minX, PR.minY]].map(([x, y]) => new THREE.Vector3(x, y, z));
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
    disposables.push(g, m);
    add(new THREE.Line(g, m), levelId);
  };
  if (page.background && assets[page.background.assetId] && page.backgroundVisible) await addPlane(ground.id, ground.height, assets[page.background.assetId], 1, "#ffffff", bgr ?? PR);
  else await addPlane(ground.id, ground.height, null, 0.06, ground.color);
  outline(ground.id, ground.height, ground.color, 0.5);
  for (const l of levels) {
    if (l.id === ground.id) continue;
    if (l.background && assets[l.background.assetId]) {
      const s = l.mmPerPx ?? page.calibration?.mmPerPx ?? 1, b = l.background;
      const x = b.x ?? 0, y = b.y ?? 0;
      await addPlane(l.id, l.height, assets[b.assetId], 0.22, l.color, { minX: x, maxX: x + b.widthPx * s, minY: y - b.heightPx * s, maxY: y });
    }
    // Decken-Ebene: keine Fläche über den ganzen Plan, dort zählen die gezeichneten Decken
    if (!l.ceiling) await addPlane(l.id, l.height, null, 0.05, l.color);
    outline(l.id, l.height, l.color, 0.3);
  }

  // Leitungen
  const up = new THREE.Vector3(0, 1, 0);
  const segMesh = (levelId: string, a: THREE.Vector3, b: THREE.Vector3, geoFor: (len: number) => THREE.BufferGeometry, m: THREE.Material, rotZ?: number) => {
    const len = a.distanceTo(b);
    if (len < 1e-3) return;
    const geo = geoFor(len);
    disposables.push(geo);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
    if (rotZ !== undefined) mesh.rotateY(rotZ);
    add(mesh, levelId);
    extend(a.x, a.y, a.z); extend(b.x, b.y, b.z);
  };
  const drawRun = (levelId: string, pts3: THREE.Vector3[], sh: LineShape, m: THREE.Material) => {
    for (let i = 1; i < pts3.length; i++) {
      const a = pts3[i - 1], b = pts3[i];
      if (sh.round) segMesh(levelId, a, b, (len) => new THREE.CylinderGeometry(sh.w / 2, sh.w / 2, len, 20), m);
      else {
        // Rechteckkanal: Breite waagrecht quer zur Achse, Höhe senkrecht (bei senkrechten Stücken Breite in x)
        const vertical = Math.abs(b.z - a.z) > Math.hypot(b.x - a.x, b.y - a.y);
        segMesh(levelId, a, b, (len) => new THREE.BoxGeometry(sh.w, len, sh.h), m, vertical ? 0 : undefined);
      }
    }
    if (sh.round) for (const p of pts3) {
      const g = new THREE.SphereGeometry(sh.w / 2, 16, 12);
      disposables.push(g);
      const s = new THREE.Mesh(g, m);
      s.position.copy(p);
      add(s, levelId);
    } else for (let i = 1; i < pts3.length - 1; i++) {
      const g = new THREE.BoxGeometry(sh.w, sh.w, sh.h);
      disposables.push(g);
      const s = new THREE.Mesh(g, m);
      s.position.copy(pts3[i]);
      add(s, levelId);
    }
  };
  const v3 = (p: Pt3) => new THREE.Vector3(p.x, p.y, p.z);
  const visibleLine = (e: Pipe | Duct) => page.layers[e.type === "duct" ? "kanaele" : e.kind === "kondensat" ? "kondensat" : "rohre"]?.visible !== false;
  const samples: PlanScene["samples"] = [];
  const runs = lineRuns(page, visibleLine), full = new Set(runs.map((r) => r.inside));
  for (const run of runs) {
    const e = run.line;
    // gemeinsame Strecke: je Paket eine Leitung, sonst wird es unübersichtlich; im Kabelkanal liegen sie sichtbar nebeneinander
    const host = run.shared;
    if (host && !run.inside && e.lane) continue;
    const lid = levelOfElement(page, e).id;
    if (e.type === "pipe" && e.kind === "fussboden") {
      // viele kurze Stücke: ein einziger Körper statt hunderter
      const geo = floorTube(run.points, run.shape.w / 2); disposables.push(geo); add(new THREE.Mesh(geo, mat(e.color)), lid);
      let since = 1000; run.points.forEach((q, i) => { extend(q.x, q.y, q.z); if (i) since += Math.hypot(q.x - run.points[i - 1].x, q.y - run.points[i - 1].y); if (since >= 1000) { since = 0; samples.push({ p: v3(q), levelId: lid }); } });
      continue;
    }
    const m = mat(e.color, e.type !== "duct" ? {} : e.medium !== "kabel" ? { transparent: true, opacity: 0.85 } : full.has(e) ? { transparent: true, opacity: 0.35, depthWrite: false } : {});
    drawRun(lid, run.points.map(v3), run.shape, m);
    if (run.riser) {
      drawRun(lid, run.riser.map(v3), run.shape, m);
      // Bogen oben und unten sichtbar machen (Eckstück in Kanalgröße)
      if (!run.shape.round) for (const p of run.riser) {
        const g = new THREE.BoxGeometry(run.shape.w, run.shape.w, run.shape.h);
        disposables.push(g);
        const s3 = new THREE.Mesh(g, m);
        s3.position.copy(v3(p));
        add(s3, lid);
      }
    }
    // Punkte entlang der Leitung (alle ca. 250 mm)
    const all = [...(run.riser ? [run.riser[0]] : []), ...run.points];
    for (let i = 1; i < all.length; i++) {
      const a = v3(all[i - 1]), b = v3(all[i]);
      const n = Math.max(1, Math.ceil(a.distanceTo(b) / 250));
      for (let k = 0; k <= n; k++) samples.push({ p: a.clone().lerp(b, k / n), levelId: lid });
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
    for (const pt of ports) drawRun(lv.id, [new THREE.Vector3(f.at.x, f.at.y, z), new THREE.Vector3(pt.point.x, pt.point.y, z)], sh, m);
    const g = sh.round ? new THREE.SphereGeometry(sh.w / 2, 16, 12) : new THREE.BoxGeometry(sh.w, sh.w, sh.h);
    disposables.push(g);
    const c = new THREE.Mesh(g, m);
    c.position.set(f.at.x, f.at.y, z);
    add(c, lv.id);
  }
  // Geräte (Maße oder Platzhalter aus dem Plan)
  for (const e of page.elements) {
    if (e.type !== "device" || page.layers.geraete?.visible === false) continue;
    const lv = levelOfElement(page, e);
    const ph = placeholderDevice(e);
    const w = e.width ?? ph.w, d = e.depth ?? ph.h;
    const own = e.part ? await openPart(e.part.asset, assets[e.part.asset]) : null, body = own ? partBody(own, w, d) : buildDevice({ kind: e.kind, w, d, color: e.color, mount: e.mount });
    // im verknüpften Gebäude zählt die eingetragene Höhe über dem Fußboden
    const z0 = page.house && e.mountHeight !== null ? ground.height + e.mountHeight : lv.height;
    disposables.push(body);
    body.group.userData.deviceId = e.id;
    body.group.position.set(e.at.x, e.at.y, z0);
    body.group.rotation.z = (e.rotation * Math.PI) / 180;
    add(body.group, lv.id);
    extend(e.at.x - w / 2, e.at.y - d / 2, z0); extend(e.at.x + w / 2, e.at.y + d / 2, z0 + body.height);
  }

  // Gebäudeelemente
  const walls: THREE.Group[] = [], ceilings: THREE.Group[] = [];
  const showBuilding = page.layers.gebaeude?.visible !== false;
  const edgeMat = new THREE.LineBasicMaterial({ color: "#6b7280", transparent: true, opacity: 0.9 });
  disposables.push(edgeMat);
  const shapeOf = (rings: [number, number][][]) => {
    const toV = (r: [number, number][]) => r.slice(0, -1).map(([x, y]) => new THREE.Vector2(x, y));
    const s = new THREE.Shape(toV(rings[0]));
    for (const hole of rings.slice(1)) s.holes.push(new THREE.Path(toV(hole)));
    return s;
  };
  const slopes = showBuilding ? slopesOf(page) : [];
  /** Schnitt entlang des Dachs: Darüber hört die Wand auf */
  const under = (s: (typeof slopes)[number]): THREE.Plane => { const l = Math.hypot(s.tan, 1); return new THREE.Plane(new THREE.Vector3((s.n.x * s.tan) / l, (s.n.y * s.tan) / l, -1 / l), (s.knee - s.tan * (s.a.x * s.n.x + s.a.y * s.n.y)) / l); };
  for (const w0 of page.elements) {
    if (w0.type !== "wall" || !showBuilding || !w0.height) continue;
    const lv = levelOfElement(page, w0), above = overWall(slopes, w0, lv.id);
    // unter dem Dach reicht die Wand bis an die Schräge, höchstens bis zur Raumhöhe
    const w: Wall = above.length ? { ...w0, height: Math.max(...above.map(roofTop)) - lv.height } : w0, clippingPlanes = above.map(under);
    const grp = new THREE.Group();
    grp.userData.wallId = w.id;
    const m = mat(WALL_COLOR, { roughness: 0.85, transparent: true, opacity: opts.forExport ? 0.45 : 1, depthWrite: !opts.forExport, side: THREE.DoubleSide, clippingPlanes });
    const edge = above.length ? new THREE.LineBasicMaterial({ color: "#6b7280", transparent: true, opacity: 0.9, clippingPlanes }) : edgeMat;
    if (edge !== edgeMat) disposables.push(edge);
    if (w.auto) {
      setBack(m); grp.userData.auto = true;
      if (w.auto.room) grp.userData.room = { x: w.auto.room.x, y: w.auto.room.y, at: new THREE.Vector3((w.points[0].x + w.points[2].x) / 2, (w.points[0].y + w.points[2].y) / 2, 0) };
      // Durchbruch: Rosette auf beiden Seiten (Größe nur zur Anschauung)
      const t = rectThickness(w.points), a = w.points[0], b = w.points[3], l = Math.hypot(a.x - b.x, a.y - b.y) || 1, n = new THREE.Vector3((a.x - b.x) / l, (a.y - b.y) / l, 0);
      for (const q of autoHoles(w)) for (const s of [-1, 1]) {
        const ring = new THREE.TorusGeometry(62, 13, 10, 40), core = new THREE.CircleGeometry(60, 40);
        disposables.push(ring, core);
        for (const [geo, color] of [[ring, "#eceff1"], [core, "#23272b"]] as const) {
          const x = new THREE.Mesh(geo, mat(color));
          x.position.set(q.x, q.y, q.z).addScaledVector(n, s * (t / 2 + 2)); x.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n.clone().multiplyScalar(s));
          x.userData.glass = true; grp.add(x);
        }
      }
    }
    for (const band of wallBands(page, w as Wall)) {
      for (const poly of band.shape) {
        const geo = new THREE.ExtrudeGeometry(shapeOf(poly), { depth: band.z1 - band.z0, bevelEnabled: false });
        geo.translate(0, 0, lv.height + band.z0);
        disposables.push(geo);
        const mesh = new THREE.Mesh(geo, m);
        mesh.userData.wallId = w.id;
        grp.add(mesh);
      }
    }
    // Kanten der Wand (oben und unten sowie senkrechte Ecken), damit sie sich vom Hintergrund abhebt
    const P = outlineOf(w);
    const ring = (z: number) => [...P, P[0]].map((q) => new THREE.Vector3(q.x, q.y, z));
    for (const z of [lv.height, lv.height + w.height!]) {
      const g = new THREE.BufferGeometry().setFromPoints(ring(z));
      disposables.push(g);
      grp.add(new THREE.Line(g, edge));
    }
    if (w.shape !== "round") {
      const seg: THREE.Vector3[] = [];
      for (const q of P) seg.push(new THREE.Vector3(q.x, q.y, lv.height), new THREE.Vector3(q.x, q.y, lv.height + w.height!));
      const g = new THREE.BufferGeometry().setFromPoints(seg);
      disposables.push(g);
      grp.add(new THREE.LineSegments(g, edge));
    }
    // Fenster: Glasscheibe in der Öffnung
    for (const o of page.elements) {
      if (o.type !== "opening" || o.wallId !== w.id || o.kind !== "window") continue;
      const g = openingGeo(o as Opening, w as Wall);
      if (!g) continue;
      const s = openingSize(o as Opening);
      const geo = new THREE.BoxGeometry(g.width, Math.max(g.depth * 0.15, 15), s.height);
      disposables.push(geo);
      const glass = new THREE.Mesh(geo, mat("#7fb8ef", { transparent: true, opacity: 0.45, depthWrite: false, clippingPlanes }));
      glass.position.set(g.at.x + g.n.x * g.depth / 2, g.at.y + g.n.y * g.depth / 2, lv.height + s.sill + s.height / 2);
      glass.rotation.z = Math.atan2(g.u.y, g.u.x);
      glass.userData.glass = true;
      grp.add(glass);
    }
    for (const q of P) { extend(q.x, q.y, lv.height); extend(q.x, q.y, lv.height + w.height!); }
    add(grp, lv.id);
    walls.push(grp);
  }
  // Dachschrägen: durchscheinende Platte, von der Außenkante der Wand bis zur geraden Decke bzw. zum First
  for (const s of slopes) {
    const at = (p: { x: number; y: number }, x: number, dz = 0) => new THREE.Vector3(p.x + s.n.x * x, p.y + s.n.y * x, s.knee + x * s.tan + dz), T = 120 * Math.hypot(1, s.tan);
    const Q = [at(s.a, -s.thick), at(s.b, -s.thick), at(s.b, s.run), at(s.a, s.run)], O = Q.map((q) => q.clone().setZ(q.z + T)), V = [...Q, ...O];
    const geo = new THREE.BufferGeometry().setFromPoints(V); geo.setIndex([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 5, 1, 0, 4, 5, 1, 6, 2, 1, 5, 6, 2, 7, 3, 2, 6, 7, 3, 4, 0, 3, 7, 4]); geo.computeVertexNormals();
    const line = new THREE.BufferGeometry().setFromPoints([0, 1, 1, 2, 2, 3, 3, 0, 4, 5, 5, 6, 6, 7, 7, 4, 0, 4, 1, 5, 2, 6, 3, 7].map((i) => V[i])), lm = new THREE.LineBasicMaterial({ color: "#b5532d" });
    disposables.push(geo, line, lm);
    const grp = new THREE.Group(); grp.userData.roof = s.wall.id;
    grp.add(new THREE.Mesh(geo, mat("#d9724a", { transparent: true, opacity: opts.forExport ? 0.25 : 0.32, depthWrite: false, side: THREE.DoubleSide })), new THREE.LineSegments(line, lm));
    for (const v of V) extend(v.x, v.y, v.z);
    add(grp, s.level);
  }
  // Elektro: Kabel liegen in der Wand, deshalb sind die Wände dann durchscheinend
  if (page.layers.elektro?.visible !== false && page.elements.some((e) => e.type === "edev")) {
    addElectro(page, { mat, own: (d) => disposables.push(d), add: (o) => add(o, ground.id), extend, floor: ground.height });
    for (const w of walls) w.traverse((o) => { const m = (o as THREE.Mesh).isMesh && !o.userData.glass ? ((o as THREE.Mesh).material as THREE.MeshStandardMaterial) : null; if (m) { m.opacity = 0.3; m.depthWrite = false; m.userData.see = 0.3; } });
  }
  for (const c of page.elements) {
    if (c.type !== "ceiling" || !showBuilding) continue;
    const lv = levelOfElement(page, c);
    const grp = new THREE.Group();
    grp.userData.ceilingId = c.id;
    const P = outlineOf(c as Ceiling);
    const t = c.thickness ?? 0;
    const m = mat(CEILING_3D_COLOR, { transparent: true, opacity: opts.forExport ? 0.22 : 0.3, depthWrite: false, side: THREE.DoubleSide });
    if (t > 0) {
      const geo = new THREE.ExtrudeGeometry(new THREE.Shape(P.map((q) => new THREE.Vector2(q.x, q.y))), { depth: t, bevelEnabled: false });
      geo.translate(0, 0, lv.height);
      disposables.push(geo);
      const mesh = new THREE.Mesh(geo, m);
      mesh.userData.ceilingId = c.id;
      grp.add(mesh);
    } else {
      // Dicke offen: nur die Fläche (gestrichelter Rand)
      const geo = new THREE.ShapeGeometry(new THREE.Shape(P.map((q) => new THREE.Vector2(q.x, q.y))));
      geo.translate(0, 0, lv.height);
      disposables.push(geo);
      const mesh = new THREE.Mesh(geo, m);
      mesh.userData.ceilingId = c.id;
      grp.add(mesh);
    }
    const g = new THREE.BufferGeometry().setFromPoints([...P, P[0]].map((q) => new THREE.Vector3(q.x, q.y, lv.height + t)));
    disposables.push(g);
    const lm = new THREE.LineBasicMaterial({ color: CEILING_3D_COLOR });
    disposables.push(lm);
    grp.add(new THREE.Line(g, lm));
    for (const q of P) { extend(q.x, q.y, lv.height); extend(q.x, q.y, lv.height + t); }
    add(grp, lv.id);
    ceilings.push(grp);
  }

  if (box.isEmpty()) { extend(PR.minX, PR.minY, ground.height); extend(PR.maxX, PR.maxY, ground.height); }
  return {
    scene, box, planRect: PR, levels, walls, ceilings, byLevel, samples,
    dispose: () => { for (const d of disposables) d.dispose(); },
  };
}
