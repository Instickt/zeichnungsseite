/**
 * 3D-Ansicht der Leitungsplanung (nur ansehen, nichts verändern).
 * Ab zwei Ebenen verfügbar: Grundriss, alle Ebenen, Leitungen, Geräte sowie Wände, Türen, Fenster und Decken.
 * Drehen (auch von unten), zoomen, verschieben; Ebenen, Wände und Decken ein- und ausblenden.
 * Liegt eine Wand oder Decke zwischen Betrachter und Leitung, wird sie fast durchsichtig.
 * Wo eine Leitung durch eine Wand oder Decke geht, steht ein Hinweis. Hinweise mit Pfeil aus dem Plan stehen auch hier.
 * Alles wird auf diesem Gerät gerechnet, nichts wird gesendet.
 */
import { paced } from "../pace";
import { icon } from "../icons";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { cadMouse } from "../cad/mouseNav";
import { formatHeight, levelOfElement } from "./levels";
import type { Note, PlanPage } from "./model";
import { WALL_BACK, buildPlanScene, type PlanScene } from "./scene3d";
import { passThroughs, type PassThrough } from "./building";
import { nearestOn } from "./network";
import { lineRuns } from "./runs3d";
import { buildEnvironment, type Environment } from "./env3d";

export interface View3dOptions {
  /** eigene Seite für Kunden: kein „Schließen“, Esc schließt nicht, Titel mit Projekt */
  viewer?: { title: string; sub: string; /** Knopf zurück zur Kundenübersicht; dann schließt auch Esc */ back?: string };
  /** Knopf „Für Kunden teilen“ */
  onShare?: () => void;
  /** Zurück in die Kamera: Beschriftung oder null, wenn es hier nichts zum Weitermessen gibt */
  camera?: { label(): string | null; go(): void };
  /** Umgebung beim Öffnen an */
  envOn?: boolean;
}
/** Länge des Stabs, an dem ein Hinweis hängt (mm) */
const NOTE_POLE = 700;
/** Höhe der Stelle, auf die ein Hinweis zeigt: die Leitung oder der Durchbruch darunter, sonst seine Ebene */
function noteHeight(n: Note, floor: number, runs: ReturnType<typeof lineRuns>, page: PlanPage): number {
  let best = floor, bd = 250;
  for (const r of runs) {
    if (levelOfElement(page, r.line).id !== levelOfElement(page, n).id || r.points.length < 2) continue;
    const q = nearestOn(n.tip, r.points), a = r.points[q.seg], b = r.points[q.seg + 1];
    if (q.dist < bd) { bd = q.dist; best = a.z + (b.z - a.z) * q.t; }
  }
  return best;
}
/** Meter mit zwei Nachkommastellen, deutsch */
const fmtM = (mm: number) => `${(mm / 1000).toFixed(2).replace(".", ",")} m`;

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (k === "text") el.textContent = v; else el.setAttribute(k, v);
  el.append(...children);
  return el;
};

/** Feld am Bildrand: zu sehen ist nur die Lasche, antippen oder wischen schiebt es auf und zu */
function sideTab(id: string, side: "left" | "right", sign: string, name: string, title: string, panel: HTMLElement): { el: HTMLElement; set: (on: boolean) => void } {
  const tab = h("button", { type: "button", class: "pl-3d-tab", id: `${id}-tab`, title, "aria-label": title, "aria-controls": `${id}-panel` }, icon(sign, 20), h("span", { text: name }));
  panel.id = `${id}-panel`;
  const el = h("div", { class: `pl-3d-side pl-3d-${side}`, id }, tab, panel);
  const set = (on: boolean) => { el.classList.toggle("open", on); tab.setAttribute("aria-expanded", String(on)); };
  let from: number | null = null, swiped = false;
  tab.addEventListener("pointerdown", (e) => { from = e.clientX; swiped = false; tab.setPointerCapture(e.pointerId); });
  tab.addEventListener("pointermove", (e) => { if (from === null || Math.abs(e.clientX - from) < 14) return; swiped = true; set(e.clientX < from === (side === "right")); from = null; });
  tab.addEventListener("pointerup", () => { from = null; });
  tab.addEventListener("click", () => { if (swiped) swiped = false; else set(!el.classList.contains("open")); });
  set(false);
  return { el, set };
}

const OPAQUE_WALL = 1, GHOST_WALL = 0.13, /** Wände aus dem Kamera-Aufmaß tragen die Leitung und bleiben deutlicher stehen */ GHOST_AUTO = 0.42, GHOST_ROOM = 0.2, CEILING_OPACITY = 0.3, GHOST_CEILING = 0.07;

export interface View3dInfo {
  /** Flächen der Ebenen und des Grundrisses in der Szene */
  planes: number;
  open: boolean;
  walls: number;
  ceilings: number;
  markers: { kind: string; text: string; visible: boolean }[];
  /** Wände/Decken, die gerade durchsichtig sind (stehen vor einer Leitung) */
  ghosted: string[];
  envOn?: boolean;
  dims?: { kind: string; text: string; visible: boolean }[];
  /** Hinweise mit Pfeil aus dem Plan */
  notes?: { text: string; visible: boolean }[];
  notesOn?: boolean;
  labelsOn?: boolean;
  dimsOn?: boolean;
  wallsShown: boolean;
  ceilingsShown: boolean;
  hiddenLevels: string[];
  busy: boolean;
}

export function setupView3d(getPage: () => PlanPage, getAssets: () => Record<string, string>, toast: (t: string, k?: "info" | "error") => void, opts: View3dOptions = {}) {
  const dlg = h("dialog", { id: "pl-3d", class: `pl-3d${opts.viewer ? " pl-3d-viewer" : ""}`, "aria-label": "3D-Ansicht" });
  const fit = h("button", { type: "button", id: "pl-3d-fit", text: "Einpassen" });
  const top = h("button", { type: "button", id: "pl-3d-top", text: "Von oben" });
  const bottom = h("button", { type: "button", id: "pl-3d-bottom", text: "Von unten" });
  const wallsBtn = h("button", { type: "button", id: "pl-3d-walls", "aria-pressed": "false", text: "Wände ausblenden" });
  const ceilBtn = h("button", { type: "button", id: "pl-3d-ceilings", "aria-pressed": "false", text: "Decke ausblenden" });
  const envBtn = h("button", { type: "button", id: "pl-3d-env", "aria-pressed": "false", text: "Umgebung einblenden", title: "Wiese, Bäume, Himmel und Berge – nur zur Anschauung" });
  const close = h("button", { type: "button", id: "pl-3d-close", text: "Schließen" });
  const shareBtn = h("button", { type: "button", id: "pl-3d-share", class: "primary", text: "Für Kunden teilen", title: "Nur-Ansehen-Link bzw. -Datei für Kunden: drehen, zoomen, nichts ändern" });
  const title = opts.viewer ? h("span", { class: "pl-3d-title" }, h("strong", { text: "3D-Ansicht" }), h("span", { id: "pl-3d-sub", text: ` ${opts.viewer.title}${opts.viewer.sub ? " · " + opts.viewer.sub : ""}` })) : h("strong", { text: "3D-Ansicht" });
  const bar = h("div", { class: "pl-3d-bar" }, title, fit, top, bottom, wallsBtn, ceilBtn, envBtn,
    h("span", { class: "pl-3d-ro", title: "In der 3D-Ansicht kann man nichts verändern", text: "Nur ansehen" }), ...(opts.onShare ? [shareBtn] : []), ...(opts.viewer ? [] : [close]));
  if (opts.viewer?.back) { close.textContent = opts.viewer.back; close.classList.add("primary"); bar.prepend(close); }
  if (opts.onShare) shareBtn.addEventListener("click", () => opts.onShare!());
  const liveTag = h("span", { class: "pl-3d-live", id: "pl-3d-live" }, h("span", { class: "pl-watch-dot" }), "wächst live mit");
  liveTag.hidden = true;
  title.after(liveTag);
  const host = h("div", { class: "pl-3d-host", id: "pl-3d-host" });
  const marks = h("div", { class: "pl-3d-marks", id: "pl-3d-marks" });
  const levelBox = h("div", { class: "pl-3d-panel" });
  const levelSide = sideTab("pl-3d-levels", "right", "layers", "Ebenen", "Ebenen ein- und ausblenden", levelBox);
  const hint = h("div", { class: "pl-3d-hint", id: "pl-3d-hint" });
  hint.innerHTML = "<b>Drehen:</b> linke Maustaste oder Mausrad gedrückt ziehen (auch von unten; am Handy ein Finger) · <b>Zoomen:</b> Mausrad (zwei Finger) · <b>Verschieben:</b> rechte Maustaste" + (opts.viewer ? "" : " · <b>Esc</b> schließt");
  if (document.documentElement.classList.contains("m")) hint.innerHTML = "<b>Ein Finger:</b> drehen · <b>Zwei Finger:</b> zoomen und verschieben";
  const legend = h("div", { class: "pl-3d-legend", id: "pl-3d-legend" });
  const labelsCb = h("input", { type: "checkbox", id: "pl-3d-labels" }) as HTMLInputElement;
  const dimsCb = h("input", { type: "checkbox", id: "pl-3d-dims" }) as HTMLInputElement;
  dimsCb.checked = true;
  const notesCb = h("input", { type: "checkbox", id: "pl-3d-notes" }) as HTMLInputElement;
  const notesRow = h("label", { title: "Hinweise mit Pfeil aus dem Plan" }, notesCb, h("span", { text: "Hinweise" }));
  const showSide = sideTab("pl-3d-show", "left", "measure", "Maße", "Hinweise, Beschriftung und Bemaßung ein- und ausblenden", h("div", { class: "pl-3d-panel" }, h("strong", { text: "Anzeigen" }), notesRow,
    h("label", { title: "Orange Schilder „Wanddurchgang“ / „Deckendurchgang“" }, labelsCb, h("span", { text: "Beschriftung" })),
    h("label", { title: "Maße an den Wanddurchgängen: Höhe ab Boden und Abstand zur Kante" }, dimsCb, h("span", { text: "Bemaßung" }))));
  host.append(marks, levelSide.el, hint, legend, showSide.el);
  // Am Handy ist der Platz knapp: Wer das Bild anfasst, bekommt es wieder ganz
  host.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch" && e.target instanceof HTMLCanvasElement) { levelSide.set(false); showSide.set(false); } });
  const camBtn = h("button", { type: "button", id: "pl-3d-camera", class: "pl-back-camera" }); camBtn.hidden = true;
  camBtn.addEventListener("click", () => { dlg.close(); opts.camera!.go(); });
  /** Der Weg zurück kann sich ändern, während 3D offen ist (Kamera geht nach einer Weile aus) */
  const syncCamera = () => { const t = opts.camera?.label() ?? null; camBtn.hidden = !t; camBtn.replaceChildren(icon("camera", 22), t ?? ""); };
  dlg.append(bar, host, camBtn);
  document.body.append(dlg);

  let renderer: THREE.WebGLRenderer | null = null;
  let camera: THREE.PerspectiveCamera | null = null;
  let controls: OrbitControls | null = null;
  let S: PlanScene | null = null;
  let notes: { el: HTMLElement; levelId: string; at: THREE.Vector3; pole: THREE.Object3D }[] = [];
  let notesOn = true;
  let markers: { m: PassThrough; el: HTMLElement; levelId: string | null; at?: THREE.Vector3 }[] = [];
  let env: Environment | null = null;
  let envOn = !!opts.envOn;
  let dims: THREE.Group | null = null;
  const hiddenLevels = new Set<string>();
  let wallsShown = true, ceilingsShown = true;
  let labelsOn = false, dimsOn = true;
  let ghosted = new Set<string>();
  let busy = false;
  let occTimer = 0;
  const raycaster = new THREE.Raycaster();

  function render(): void {
    if (!renderer || !camera || !S) return;
    renderer.render(S.scene, camera);
    placeMarkers();
  }

  function placeMarkers(): void {
    if (!camera) return;
    const r = host.getBoundingClientRect();
    for (const mk of markers) {
      const v = (mk.at ? mk.at.clone() : new THREE.Vector3(mk.m.x, mk.m.y, mk.m.z)).project(camera);
      const hiddenByToggle = (mk.at ? !dimsOn : !labelsOn) || (mk.m.kind === "wand" && !wallsShown) || (mk.m.kind === "decke" && !ceilingsShown) || (mk.levelId !== null && hiddenLevels.has(mk.levelId));
      const off = v.z > 1 || v.z < -1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05 || hiddenByToggle;
      mk.el.hidden = off;
      if (off) continue;
      mk.el.style.left = `${((v.x + 1) / 2) * r.width}px`;
      mk.el.style.top = `${((1 - v.y) / 2) * r.height}px`;
    }
    for (const n of notes) {
      const v = n.at.clone().project(camera), off = !notesOn || hiddenLevels.has(n.levelId) || v.z > 1 || v.z < -1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05;
      n.el.hidden = off;
      if (off) continue;
      // am Rand bleibt der Text ganz im Bild
      const hw = n.el.offsetWidth / 2 + 6, x = ((v.x + 1) / 2) * r.width;
      n.el.style.left = `${r.width > 2 * hw ? Math.max(hw, Math.min(r.width - hw, x)) : r.width / 2}px`;
      n.el.style.top = `${Math.max(n.el.offsetHeight + 6, ((1 - v.y) / 2) * r.height)}px`;
    }
  }

  /** Wände und Decken, die zwischen Betrachter und einer Leitung liegen, fast durchsichtig machen. */
  function updateOcclusion(): void {
    if (!camera || !S) return;
    const targets: THREE.Object3D[] = [];
    for (const g of [...S.walls, ...S.ceilings]) if (g.visible) for (const c of g.children) if (c instanceof THREE.Mesh && !c.userData.glass) targets.push(c);
    const next = new Set<string>();
    if (targets.length) {
      const samples = S.samples.filter((s) => !hiddenLevels.has(s.levelId));
      const stride = Math.max(1, Math.ceil(samples.length / 700));
      const cam = camera.position;
      for (let i = 0; i < samples.length; i += stride) {
        const p = samples[i].p;
        const dir = p.clone().sub(cam);
        const dist = dir.length();
        if (dist < 1) continue;
        raycaster.set(cam, dir.normalize());
        raycaster.near = 0;
        raycaster.far = dist - 40;
        for (const hit of raycaster.intersectObjects(targets, false)) if (!hit.object.parent?.userData.auto || dist - hit.distance > WALL_BACK + 40) next.add(hit.object.userData.wallId ?? hit.object.userData.ceilingId);
      }
    }
    // Aufgenommener Raum: Wände auf der Seite des Betrachters durchsichtig, so sieht man immer hinein
    for (const g of S.walls) { const r = g.userData.room as { x: number; y: number; at: THREE.Vector3 } | undefined; if (r && (camera.position.x - r.at.x) * r.x + (camera.position.y - r.at.y) * r.y > 0) next.add(g.userData.wallId); }
    ghosted = next;
    for (const g of S.walls) setOpacity(g, ghosted.has(g.userData.wallId) ? (g.userData.room ? GHOST_ROOM : g.userData.auto ? GHOST_AUTO : GHOST_WALL) : OPAQUE_WALL, !ghosted.has(g.userData.wallId));
    for (const g of S.ceilings) setOpacity(g, ghosted.has(g.userData.ceilingId) ? GHOST_CEILING : CEILING_OPACITY, false);
  }
  function setOpacity(g: THREE.Group, o: number, depthWrite: boolean): void {
    for (const c of g.children) {
      if (!(c instanceof THREE.Mesh) || c.userData.glass) continue;
      const m = c.material as THREE.MeshStandardMaterial;
      const see = (m.userData.see as number | undefined) ?? 1; // Elektro: Kabel in der Wand sollen zu sehen sein
      m.opacity = Math.min(o, see);
      m.depthWrite = depthWrite && see === 1;
      m.needsUpdate = true;
    }
  }
  function scheduleOcclusion(): void {
    if (occTimer) return;
    occTimer = window.setTimeout(() => { occTimer = 0; updateOcclusion(); render(); }, 90);
  }

  /** Blick so, dass alles im Bild ist; `smooth` = sanft dorthin gleiten */
  function view(dir: THREE.Vector3, smooth = false): void {
    if (!camera || !controls || !S) return;
    const box = S.box.clone();
    const visibleBox = new THREE.Box3();
    // nur der Plan zählt fürs Einpassen – nicht die Umgebung
    S.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && isShown(o) && !inEnv(o)) visibleBox.expandByObject(o); });
    const b = visibleBox.isEmpty() ? box : visibleBox;
    const center = b.getCenter(new THREE.Vector3());
    const radius = Math.max(b.getSize(new THREE.Vector3()).length() / 2, 500);
    const fov = (camera.fov * Math.PI) / 180;
    const aspect = camera.aspect || 1;
    const dist = radius / Math.sin(Math.min(fov, fov * aspect) / 2) * 1.02;
    camera.near = Math.max(dist / 1000, 1);
    camera.far = dist * 20;
    camera.updateProjectionMatrix();
    const to = center.clone().add(dir.clone().normalize().multiplyScalar(dist));
    cancelAnimationFrame(glide);
    if (!smooth || still()) { place3d(center, to); return; }
    const c0 = controls.target.clone(), p0 = camera.position.clone(), t0 = performance.now();
    const go = (now: number) => { const k = Math.min(1, (now - t0) / 600), e = 1 - (1 - k) ** 3; place3d(c0.clone().lerp(center, e), p0.clone().lerp(to, e), k < 1); if (k < 1 && dlg.open) glide = requestAnimationFrame(go); };
    glide = requestAnimationFrame(go);
  }
  let glide = 0;
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  function place3d(center: THREE.Vector3, pos: THREE.Vector3, moving = false): void {
    if (!camera || !controls) return;
    controls.target.copy(center);
    camera.position.copy(pos);
    camera.lookAt(center);
    self = true; controls.update(); self = false;
    if (!moving) updateOcclusion();
    render();
  }
  /** true, während das Programm selbst die Kamera bewegt */
  let self = false;
  /** der Betrachter hat noch nicht selbst gedreht: Ansicht darf beim Mitwachsen neu einpassen */
  let follow = true;
  const inEnv = (o: THREE.Object3D): boolean => { for (let x: THREE.Object3D | null = o; x; x = x.parent) if (x === env?.group) return true; return false; };
  const isShown = (o: THREE.Object3D): boolean => { for (let x: THREE.Object3D | null = o; x; x = x.parent) if (!x.visible) return false; return true; };
  const DIR_FRONT = new THREE.Vector3(0.75, -1.1, 1.05);

  function applyVisibility(): void {
    if (!S) return;
    if (env) { env.group.visible = envOn; S.scene.background = envOn ? env.background : new THREE.Color("#ffffff"); }
    envBtn.textContent = envOn ? "Umgebung ausblenden" : "Umgebung einblenden";
    envBtn.setAttribute("aria-pressed", String(envOn));
    if (dims) dims.visible = wallsShown && dimsOn;
    for (const n of notes) n.pole.visible = notesOn && !hiddenLevels.has(n.levelId);
    notesCb.checked = notesOn;
    labelsCb.checked = labelsOn;
    dimsCb.checked = dimsOn;
    for (const [lid, objs] of S.byLevel) for (const o of objs) o.visible = !hiddenLevels.has(lid);
    for (const g of S.walls) g.visible = wallsShown && !hiddenLevels.has(g.userData.levelId);
    for (const g of S.ceilings) g.visible = ceilingsShown && !hiddenLevels.has(g.userData.levelId);
    wallsBtn.textContent = wallsShown ? "Wände ausblenden" : "Wände einblenden";
    wallsBtn.setAttribute("aria-pressed", String(!wallsShown));
    ceilBtn.textContent = ceilingsShown ? "Decke ausblenden" : "Decke einblenden";
    ceilBtn.setAttribute("aria-pressed", String(!ceilingsShown));
    updateOcclusion();
    render();
  }

  function levelList(page: PlanPage): void {
    levelBox.replaceChildren(h("strong", { text: "Ebenen" }));
    levelSide.el.hidden = !S || S.levels.length < 2;
    if (!S) return;
    S.levels.slice().reverse().forEach((l) => {
      const i = S!.levels.indexOf(l);
      const cb = h("input", { type: "checkbox", id: `pl-3d-lv-${i}` }) as HTMLInputElement;
      cb.checked = !hiddenLevels.has(l.id);
      cb.addEventListener("change", () => { if (cb.checked) hiddenLevels.delete(l.id); else hiddenLevels.add(l.id); applyVisibility(); });
      const sw = h("span", { class: "pl-3d-swatch" });
      sw.style.background = l.color;
      levelBox.append(h("label", { for: `pl-3d-lv-${i}` }, cb, sw, `${l.name} (${formatHeight(l.height)})`));
    });
    void page;
  }

  /** Inhalt, von dem die 3D-Ansicht abhängt */
  const signature = (p: PlanPage) => JSON.stringify([p.id, p.elements, p.levels, p.layers, p.background, p.backgroundVisible]);
  let shown = "", syncTimer = 0, liveTimer = 0;
  async function build(page: PlanPage): Promise<void> {
    const next = await buildPlanScene(page, getAssets(), { levelPlanes: false });
    S?.dispose();
    S = next;
    shown = signature(page);
    markers = [];
    marks.replaceChildren();
    for (const m of passThroughs(page)) {
      const el = h("div", { class: `pl-3d-mark pl-3d-mark-${m.kind}`, "data-kind": m.kind, text: m.kind === "wand" ? "Wanddurchgang" : "Deckendurchgang" });
      el.title = m.kind === "wand" ? "Hier geht die Leitung durch die Wand: Bohrung bzw. Wanddurchführung einplanen." : "Hier geht die Leitung durch die Decke: Deckendurchbruch einplanen.";
      marks.append(el);
      const owner = page.elements.find((x) => x.id === m.elementId);
      markers.push({ m, el, levelId: owner ? levelOfElement(page, owner).id : null });
    }
    // Bemaßung am Wanddurchbruch: Höhe ab Boden (senkrecht) und Abstand von der Wandecke (waagrecht)
    dims = new THREE.Group();
    dims.name = "bemassung";
    const dimMat = new THREE.LineBasicMaterial({ color: "#d9480f", depthTest: false, transparent: true });
    const tickMat = dimMat;
    const line = (a: THREE.Vector3, b: THREE.Vector3) => { const g = new THREE.BufferGeometry().setFromPoints([a, b]); const l = new THREE.Line(g, dimMat); l.renderOrder = 10; dims!.add(l); };
    for (const mk of [...markers]) {
      const m = mk.m;
      if (m.kind !== "wand" || m.floorZ === undefined) continue;
      const p = new THREE.Vector3(m.x, m.y, m.z), f = new THREE.Vector3(m.x, m.y, m.floorZ);
      const hMm = m.z - m.floorZ;
      mk.el.append(h("span", { class: "pl-3d-mark-dims", text: ` · ${fmtM(hMm)} ab Boden${m.edgeDist !== undefined ? ` · ${fmtM(m.edgeDist)} ab Kante` : ""}` }));
      mk.el.dataset.height = String(Math.round(hMm));
      if (m.edgeDist !== undefined) mk.el.dataset.edge = String(Math.round(m.edgeDist));
      if (hMm > 1) {
        line(f, p);
        const lab = h("div", { class: "pl-3d-dim", "data-dim": "hoehe", text: `↕ ${fmtM(hMm)}` });
        marks.append(lab);
        markers.push({ m, el: lab, levelId: mk.levelId, at: f.clone().lerp(p, 0.5) });
      }
      if (m.corner && m.edgeDist !== undefined && m.edgeDist > 1) {
        const c = new THREE.Vector3(m.corner.x, m.corner.y, m.z);
        line(c, p);
        line(new THREE.Vector3(c.x, c.y, m.z - 120), new THREE.Vector3(c.x, c.y, m.z + 120));
        const lab = h("div", { class: "pl-3d-dim", "data-dim": "kante", text: `↔ ${fmtM(m.edgeDist)}` });
        marks.append(lab);
        markers.push({ m, el: lab, levelId: mk.levelId, at: c.clone().lerp(p, 0.5) });
      }
      void tickMat;
    }
    for (const w of page.elements) if (w.type === "wall" && w.auto?.room && w.height) {
      const P = w.points, z = levelOfElement(page, w).height + w.height, lab = h("div", { class: "pl-3d-dim", "data-dim": "wand", text: `${w.auto.room.typed ? "" : "≈ "}${fmtM(w.auto.room.len)}` }), x = P.reduce((n, q) => n + q.x, 0) / P.length, y = P.reduce((n, q) => n + q.y, 0) / P.length;
      marks.append(lab);
      markers.push({ m: { kind: "wand", x, y, z, lineId: "", elementId: w.id }, el: lab, levelId: levelOfElement(page, w).id, at: new THREE.Vector3(x, y, z + 60) });
    }
    S.scene.add(dims);
    // Hinweise mit Pfeil: Stab von der gezeigten Stelle nach oben, daran der Text
    notes = [];
    const list = page.layers.hinweise?.visible === false ? [] : page.elements.filter((e): e is Note => e.type === "note" && !!e.text.trim());
    const runs = list.length ? lineRuns(page) : [];
    for (const n of list) {
      const lv = levelOfElement(page, n), foot = new THREE.Vector3(n.tip.x, n.tip.y, noteHeight(n, lv.height, runs, page)), at = foot.clone().add(new THREE.Vector3(0, 0, NOTE_POLE));
      const pole = new THREE.Group(), lm = new THREE.LineBasicMaterial({ color: n.color, depthTest: false, transparent: true }), dm = new THREE.MeshBasicMaterial({ color: n.color, depthTest: false, transparent: true });
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([foot, at]), lm), dot = new THREE.Mesh(new THREE.SphereGeometry(45, 16, 12), dm);
      dot.position.copy(foot); l.renderOrder = dot.renderOrder = 11; pole.add(l, dot); S.scene.add(pole);
      const el = h("div", { class: "pl-3d-note", text: n.text.trim() });
      el.style.setProperty("--c", n.color);
      marks.append(el);
      notes.push({ el, levelId: lv.id, at, pole });
    }
    notesRow.hidden = !notes.length;
    // Umgebung
    env?.dispose();
    env = buildEnvironment(S.box);
    env.group.visible = envOn;
    S.scene.add(env.group);
    const nW = S.walls.length, nC = S.ceilings.length;
    wallsBtn.disabled = !nW;
    wallsBtn.title = nW ? "Alle Wände aus- bzw. einblenden" : "Noch keine Wände gezeichnet (Gebäudeelemente → Wand)";
    ceilBtn.disabled = !nC;
    ceilBtn.title = nC ? "Alle Decken aus- bzw. einblenden" : "Noch keine Decke gezeichnet (Gebäudeelemente → Decke)";
    const pts = markers.filter((x) => !x.at);
    const count = (kind: string, one: string, many: string) => { const n = pts.filter((x) => x.m.kind === kind).length; return `${n} ${n === 1 ? one : many}`; };
    legend.textContent = pts.length ? `${count("wand", "Wanddurchgang", "Wanddurchgänge")} · ${count("decke", "Deckendurchgang", "Deckendurchgänge")}` : "";
    legend.hidden = !pts.length;
    levelList(page);
  }
  /** Plan hat sich geändert (z. B. jemand misst gerade): offene Ansicht nachziehen, Blickrichtung behalten */
  function sync(): void {
    if (!dlg.open || busy || opts.viewer) return;
    clearTimeout(syncTimer);
    syncTimer = window.setTimeout(() => void refresh(), 120);
  }
  async function refresh(): Promise<void> {
    if (!dlg.open || !camera || !controls || !S) return;
    if (busy) { sync(); return; }
    const page = getPage();
    if (signature(page) === shown) return;
    const old = new Set(S.walls.map((g) => String(g.userData.wallId)));
    busy = true;
    try { await build(page); } catch { return; } finally { busy = false; }
    if (!dlg.open) return;
    applyVisibility();
    if (follow) view(camera.position.clone().sub(controls.target), true);
    rise(S.walls.filter((g) => !old.has(String(g.userData.wallId))));
    if (signature(getPage()) !== shown) sync();
  }
  /** neue Wände wachsen aus dem Boden */
  function rise(list: THREE.Group[]): void {
    if (!list.length || still()) return;
    const t0 = performance.now(), base = list.map((g) => new THREE.Box3().setFromObject(g).min.z);
    const go = (now: number) => {
      const k = Math.min(1, (now - t0) / 700), e = Math.max(0.01, 1 - (1 - k) ** 3);
      list.forEach((g, i) => { g.scale.z = e; g.position.z = base[i] * (1 - e); });
      render();
      if (k < 1 && dlg.open) requestAnimationFrame(go);
    };
    go(t0);
  }
  /** gerade kommt etwas Gemessenes an */
  function pulse(): void { liveTag.hidden = false; clearTimeout(liveTimer); liveTimer = window.setTimeout(() => (liveTag.hidden = true), 60_000); }

  async function open(): Promise<void> {
    const page = getPage();
    busy = true;
    levelSide.set(false); showSide.set(false);
    syncCamera(); dlg.showModal();
    hiddenLevels.clear();
    envOn = !!opts.envOn;
    wallsShown = true;
    ceilingsShown = true;
    try {
      if (!renderer) {
        renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
        renderer.localClippingEnabled = true; // Wände enden an der Dachschräge
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.domElement.id = "pl-3d-canvas";
        host.prepend(renderer.domElement);
        camera = new THREE.PerspectiveCamera(35, 1, 1, 1e7);
        camera.up.set(0, 0, 1);
        controls = new OrbitControls(camera, renderer.domElement);
        controls.enableDamping = false;
        controls.minPolarAngle = 0;
        controls.maxPolarAngle = Math.PI; // auch von unten
        controls.screenSpacePanning = true;
        cadMouse(renderer.domElement, controls);
        const moved = paced(renderer, render); controls.addEventListener("change", () => { if (self) return; moved(); scheduleOcclusion(); });
        controls.addEventListener("start", () => { follow = false; cancelAnimationFrame(glide); });
        new ResizeObserver(() => resize()).observe(host);
      }
      await build(page);
      follow = true;
      resize();
      applyVisibility();
      view(DIR_FRONT);
    } catch (e) {
      dlg.close();
      toast(`Die 3D-Ansicht konnte nicht geöffnet werden: ${(e as Error).message}`, "error");
    } finally {
      busy = false;
    }
  }
  function resize(): void {
    if (!renderer || !camera) return;
    const r = host.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    renderer.setSize(r.width, r.height, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    camera.aspect = r.width / r.height;
    camera.updateProjectionMatrix();
    render();
  }

  fit.addEventListener("click", () => { follow = true; view(DIR_FRONT); });
  top.addEventListener("click", () => view(new THREE.Vector3(0, -0.001, 1)));
  bottom.addEventListener("click", () => view(new THREE.Vector3(0.0, -0.35, -1)));
  wallsBtn.addEventListener("click", () => { wallsShown = !wallsShown; applyVisibility(); });
  ceilBtn.addEventListener("click", () => { ceilingsShown = !ceilingsShown; applyVisibility(); });
  envBtn.addEventListener("click", () => { envOn = !envOn; applyVisibility(); });
  notesCb.addEventListener("change", () => { notesOn = notesCb.checked; applyVisibility(); });
  labelsCb.addEventListener("change", () => { labelsOn = labelsCb.checked; applyVisibility(); });
  dimsCb.addEventListener("change", () => { dimsOn = dimsCb.checked; applyVisibility(); });
  if (opts.viewer && !opts.viewer.back) dlg.addEventListener("cancel", (e) => e.preventDefault()); // Kundenansicht: Esc schließt nicht
  close.addEventListener("click", () => dlg.close());
  dlg.addEventListener("close", () => { env?.dispose(); env = null; S?.dispose(); S = null; });

  const info = (): View3dInfo => ({
    planes: S ? [...S.byLevel.values()].flat().filter((o) => o.userData.plane).length : 0,
    open: dlg.open, walls: S?.walls.length ?? 0, ceilings: S?.ceilings.length ?? 0,
    markers: markers.filter((x) => !x.at).map((x) => ({ kind: x.m.kind, text: x.el.textContent ?? "", visible: !x.el.hidden })),
    ghosted: [...ghosted], wallsShown, ceilingsShown, hiddenLevels: [...hiddenLevels], busy, envOn, labelsOn, dimsOn, notesOn,
    notes: notes.map((n) => ({ text: n.el.textContent ?? "", visible: !n.el.hidden })),
    dims: [...marks.querySelectorAll<HTMLElement>(".pl-3d-dim")].map((x) => ({ kind: x.dataset.dim ?? "", text: x.textContent ?? "", visible: !x.hidden })),
  });
  /** Für Tests: Kamera in eine Richtung stellen */
  const look = (x: number, y: number, z: number) => view(new THREE.Vector3(x, y, z));
  return { open, close: () => dlg.close(), closeText: (t: string) => { close.textContent = t; }, sync, syncCamera, pulse, info, look, get camera() { return camera; } };
}
