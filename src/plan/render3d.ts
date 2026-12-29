/**
 * 3D-Gesamtansicht der Ebenen für den Export (erste PDF-Seite ab zwei Ebenen).
 * Grundriss deutlich, Ebenen nur ganz blass angedeutet, Leitungen maßstäblich in ihrer Form:
 * Rohre rund, Luft- und Kabelkanäle rechteckig bzw. rund. Fehlen Maße, wird die gleiche
 * Platzhaltergröße wie in der Draufsicht gezeigt (nur Darstellung, kein Maß).
 * Wände und Decken (Gebäudeelemente) erscheinen halbdurchsichtig, damit die Leitungen sichtbar bleiben.
 * Alles wird auf diesem Gerät gerechnet.
 */
import * as THREE from "three";
import { formatHeight } from "./levels";
import type { PlanPage } from "./model";
import { buildPlanScene } from "./scene3d";

export interface Render3dResult { url: string; width: number; height: number }

export async function renderLevels3d(page: PlanPage, assets: Record<string, string>, width = 2400, height = 1500, labels = true): Promise<Render3dResult> {
  const S = await buildPlanScene(page, assets, { forExport: true, levelPlanes: labels });
  const { scene, box, levels } = S;
  const planRect = S.planRect;
  const pw = planRect.maxX - planRect.minX, ph = planRect.maxY - planRect.minY;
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
  renderer.localClippingEnabled = true;
  renderer.setSize(width, height, false);
  renderer.render(scene, cam);
  // Beschriftung der Ebenen (Name und Höhe) an der linken vorderen Ecke
  const out = document.createElement("canvas");
  out.width = width; out.height = height;
  const ctx = out.getContext("2d")!;
  ctx.drawImage(canvas, 0, 0);
  ctx.font = `600 ${Math.round(height / 42)}px Helvetica, Arial, sans-serif`;
  ctx.textBaseline = "middle";
  for (const l of labels ? levels : []) {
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
  S.dispose();
  return { url, width, height };
}
