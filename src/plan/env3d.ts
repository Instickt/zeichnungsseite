/**
 * Einfache Umgebung für die 3D-Ansicht: grüne Wiese, ein paar Bäume, blauer Himmel mit Wolken,
 * Berge im Hintergrund. Rein zur Anschauung – keine echten Geländedaten. Ein- und ausschaltbar.
 */
import * as THREE from "three";

/** kleiner, fester Zufall (gleiche Umgebung bei jedem Öffnen) */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function skyTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 16; c.height = 256;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, "#3d7fd6");
  grad.addColorStop(0.6, "#8fc1f0");
  grad.addColorStop(1, "#dcecf9");
  g.fillStyle = grad;
  g.fillRect(0, 0, 16, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function cloudTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "rgba(255,255,255,0.92)";
  for (const [x, y, r] of [[70, 80, 38], [115, 62, 48], [165, 78, 40], [200, 88, 28], [40, 92, 24]] as const) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface Environment {
  group: THREE.Group;
  background: THREE.Texture;
  dispose(): void;
}

/** Umgebung passend zur Größe des Plans (box in mm, z nach oben). */
export function buildEnvironment(box: THREE.Box3): Environment {
  const group = new THREE.Group();
  group.name = "umgebung";
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => { disposables.push(x); return x; };
  const size = box.getSize(new THREE.Vector3());
  const c = box.getCenter(new THREE.Vector3());
  const R = Math.max(size.x, size.y, 8000) / 2;
  const z0 = box.min.z - 20;
  const rand = rng(7);

  // Wiese (nur von oben sichtbar – von unten schaut man weiter durch)
  const ground = new THREE.Mesh(keep(new THREE.CircleGeometry(R * 14, 64)), keep(new THREE.MeshLambertMaterial({ color: "#7cb956", side: THREE.FrontSide })));
  ground.position.set(c.x, c.y, z0);
  ground.userData.env = "ground";
  group.add(ground);

  // Bäume rund um das Gebäude, nicht im Gebäude
  const trunkGeo = keep(new THREE.CylinderGeometry(1, 1.3, 1, 8));
  const crownGeo = keep(new THREE.ConeGeometry(1, 1, 10));
  const trunkMat = keep(new THREE.MeshLambertMaterial({ color: "#7a5230" }));
  const crownMats = ["#2f7d32", "#3d8f3a", "#2a6e3b"].map((col) => keep(new THREE.MeshLambertMaterial({ color: col })));
  for (let i = 0; i < 18; i++) {
    const a = rand() * Math.PI * 2;
    const d = R * 1.6 + 6000 + rand() * R * 2.5;
    const h = 4500 + rand() * 4000;
    const x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d;
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.scale.set(h * 0.035, h * 0.3, h * 0.035);
    trunk.rotation.x = Math.PI / 2;
    trunk.position.set(x, y, z0 + h * 0.15);
    const crown = new THREE.Mesh(crownGeo, crownMats[i % crownMats.length]);
    crown.scale.set(h * 0.22, h * 0.75, h * 0.22);
    crown.rotation.x = Math.PI / 2;
    crown.position.set(x, y, z0 + h * 0.3 + h * 0.375);
    group.add(trunk, crown);
  }

  // Berge weit hinten
  const mountMat = keep(new THREE.MeshLambertMaterial({ color: "#8aa0b8", flatShading: true }));
  const snowMat = keep(new THREE.MeshLambertMaterial({ color: "#f4f7fb", flatShading: true }));
  const mGeo = keep(new THREE.ConeGeometry(1, 1, 7));
  for (let i = 0; i < 9; i++) {
    const a = Math.PI * 0.15 + (i / 8) * Math.PI * 0.7 + (rand() - 0.5) * 0.15;
    const d = R * 11;
    const h = R * (2.2 + rand() * 2.2);
    const w = h * (1.1 + rand() * 0.5);
    const m = new THREE.Mesh(mGeo, mountMat);
    m.scale.set(w, h, w);
    m.rotation.x = Math.PI / 2;
    m.position.set(c.x + Math.cos(a) * d, c.y + Math.sin(a) * d, z0 + h / 2);
    const snow = new THREE.Mesh(mGeo, snowMat);
    snow.scale.set(w * 0.28, h * 0.28, w * 0.28);
    snow.rotation.x = Math.PI / 2;
    snow.position.set(m.position.x, m.position.y, z0 + h - h * 0.14);
    group.add(m, snow);
  }

  // Wolken
  const cloudMat = keep(new THREE.SpriteMaterial({ map: keep(cloudTexture()), depthWrite: false, transparent: true }));
  for (let i = 0; i < 10; i++) {
    const a = rand() * Math.PI * 2;
    // weit genug weg und hoch genug, dass die Kamera auch im Hochformat (Handy) nicht in einer Wolke steht
    const d = R * (8 + rand() * 5);
    const s = R * (2.2 + rand() * 2);
    const sp = new THREE.Sprite(cloudMat);
    sp.scale.set(s, s / 2, 1);
    sp.position.set(c.x + Math.cos(a) * d, c.y + Math.sin(a) * d, z0 + R * (4 + rand() * 2.5));
    group.add(sp);
  }

  const background = keep(skyTexture());
  return { group, background, dispose: () => { for (const d of disposables) d.dispose(); } };
}
