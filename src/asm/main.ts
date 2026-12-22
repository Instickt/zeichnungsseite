import "../dragPopups";
/**
 * Bereich „Baugruppen“ – Einstieg.
 * STEP-Teile laden (nur lokal), mit Abhängigkeiten ausrichten, bewegen, Normteile einsetzen,
 * Schrauben automatisch setzen, Kollisionen prüfen, Stückliste und Export.
 * Bauteile werden nie verändert – nur Lage und Farbe.
 */
import { setupPanelToggle } from "../layout";
import { setupShare } from "../share";
import "../style.css";
import "../bkb.css";
import "../struktur/struktur.css";
import "./asm.css";
import * as THREE from "three";
import { applyIcons, icon } from "../icons";
import { setupCommandSearch, setupRibbon } from "../ribbon";
import { guidePanel, resetHelp } from "../guide";
import { mouseHint } from "../cad/mouseNav";
import { AsmViewer, type Mark } from "./viewer";
import { AsmClient } from "./client";
import { STEPS_ASM } from "./help";
import { AUTOSAVE_DB, CTYPE, mergeAsm, PART_COLORS, STD_COLOR, emptyDoc, ensureFixed, fileName, parse, serialize, uid, type AsmDoc, type AsmPart, type Constraint, type CType, type Ref } from "./model";
import { allowedTypes, angleBetween, freedoms, movingPartFor, refLabel, snapPose, solve, solveWithDiagnosis, topoLabel, topoOf, worldGeo, type Ctx, type Problem } from "./solver";
import { findJoints, placements, stdFaces, worldHoles, type Joint } from "./holes";
import { DATA, KIND_INFO, LENGTHS, SIZES, classifyHole, stdKey, stdName, stdNorm, type Size, type StdKind, type StdSpec } from "./normteile";
import type { PartGeom } from "./topo";
import { measure } from "./measure";
import { writeSTL } from "../cad/mesh";
import { QI, cross, fmt, len, sub, tdir, type Pose, type Q, type V3 } from "./vec";
import { setupSaveReminder } from "../saveReminder";
import { liveOn } from "../live/config";
import { setupLiveAsm, type LiveAsm } from "./live";
import "../mobile/shell";
const reminder = setupSaveReminder(() => void exportAs("json"), "„Öffnen“");

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
type Attrs = Record<string, string>;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === "text") el.textContent = v; else el.setAttribute(k, v); }
  el.append(...children);
  return el;
}

/* ---------- Zustand ---------- */
let doc: AsmDoc = emptyDoc();
const geoms = new Map<string, PartGeom>();
const client = new AsmClient();
let picks: Ref[] = [];
let pendingType: CType | null = null;
/** Messen: an/aus und die (höchstens zwei) angetippten Elemente */
let measureOn = false;
let mPicks: Ref[] = [];
let selPart: string | null = null;
let selCon: string | null = null;
let hoverCon: string | null = null;
let problems: Problem[] = [];
let failed = new Set<string>();
let dof = new Map<string, { dof: number; move: number; turn: number }>();
let collisions: { a: string; b: string; volume: number; expected: boolean }[] | null = null;
let explode = 0;
const undoStack: string[] = [], redoStack: string[] = [];
let live: LiveAsm | null = null;
const session = { dragged: false, exported: false };
let guideOpen = true;

const host = $("asm-host");
const viewer = new AsmViewer(host);
mouseHint(host, "asm-mousehint");
const ctx = (): Ctx => ({ parts: doc.parts, geom: (k) => geoms.get(k) });
const partById = (id: string) => doc.parts.find((p) => p.id === id);
const sameRef = (a: Ref, b: Ref) => a.part === b.part && a.kind === b.kind && a.id === b.id;

/* ---------- Meldungen ---------- */
let toastTimer = 0;
function toast(msg: string, error = false): void {
  const t = $("toast");
  t.textContent = msg; t.classList.toggle("error", error); t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (t.hidden = true), error ? 7000 : 3600);
}
let busyCount = 0;
async function busy<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const b = $("asm-busy");
  busyCount++; b.textContent = label; b.hidden = false;
  try { return await fn(); } finally { if (--busyCount === 0) b.hidden = true; }
}

/* ---------- Geometrie laden ---------- */
async function importFile(key: string): Promise<string[]> {
  const f = doc.files[key];
  if (!f) throw new Error("Datei fehlt in der Baugruppe");
  const r = await client.request<{ keys: string[]; geoms: PartGeom[] }>({ type: "import", key, text: f.text });
  r.keys.forEach((k, i) => geoms.set(k, r.geoms[i]));
  return r.keys;
}
async function ensureGeom(part: AsmPart): Promise<void> {
  if (geoms.has(part.geom)) return;
  if (part.std) {
    const r = await client.request<{ geom: PartGeom }>({ type: "std", key: part.geom, spec: part.std });
    geoms.set(part.geom, r.geom);
    return;
  }
  await importFile(part.geom.split("#")[0]);
}
async function stdGeom(spec: StdSpec): Promise<{ key: string; geom: PartGeom }> {
  const key = stdKey(spec);
  if (!geoms.has(key)) { const r = await client.request<{ geom: PartGeom }>({ type: "std", key, spec }); geoms.set(key, r.geom); }
  return { key, geom: geoms.get(key)! };
}

/** freier Platz rechts neben der Baugruppe */
function freeSpot(g: PartGeom): V3 {
  const box = viewer.bounds();
  if (box.isEmpty() || !doc.parts.length) return [0, 0, 0];
  return [box.max.x + 40 - g.bbox[0][0], box.min.y - g.bbox[0][1], box.min.z - g.bbox[0][2]];
}

async function loadStepFiles(files: File[]): Promise<void> {
  const ok = files.filter((f) => /\.(step|stp)$/i.test(f.name));
  if (!ok.length) { toast("Bitte STEP-Dateien (.step oder .stp) wählen.", true); return; }
  await busy("STEP wird gelesen …", async () => {
    let added = 0;
    for (const f of ok) {
      const text = await f.text();
      if (!/ISO-10303-21/.test(text.slice(0, 2000))) { toast(`„${f.name}“ ist keine STEP-Datei.`, true); continue; }
      const key = uid("file:");
      const before = snap();
      doc.files[key] = { name: f.name, text };
      let keys: string[];
      try { keys = await importFile(key); } catch (e) { delete doc.files[key]; toast(`„${f.name}“ konnte nicht gelesen werden: ${(e as Error).message}`, true); continue; }
      // im gemeinsamen Raum kann inzwischen ein neuer Stand gekommen sein
      doc.files[key] ??= { name: f.name, text };
      const base = f.name.replace(/\.(step|stp)$/i, "");
      for (const [i, k] of keys.entries()) addPartFromGeom(k, keys.length > 1 ? `${base} – Körper ${i + 1}` : base, f.name);
      pushUndo(before);
      added += keys.length;
    }
    if (added) { afterChange(); viewer.fit(); toast(added === 1 ? "Teil geladen." : `${added} Teile geladen.`); }
  });
}
function addPartFromGeom(key: string, name: string, file?: string, std?: StdSpec): AsmPart {
  const g = geoms.get(key)!;
  const first = doc.parts.length === 0;
  const p = freeSpot(g);
  const used = doc.parts.filter((x) => !x.std).length;
  const part: AsmPart = { id: uid("p"), name: uniqueName(name), geom: key, color: std ? STD_COLOR : PART_COLORS[used % PART_COLORS.length], fixed: first, pose: { p, q: [...QI] as Q }, file, std };
  doc.parts.push(part);
  viewer.setPart(part.id, g, part.color, part.pose);
  return part;
}
function uniqueName(n: string): string {
  if (!doc.parts.some((p) => p.name === n)) return n;
  for (let i = 2; ; i++) if (!doc.parts.some((p) => p.name === `${n} (${i})`)) return `${n} (${i})`;
}

async function loadDemo(): Promise<void> {
  await busy("Beispielteile werden erzeugt …", async () => {
    const r = await client.request<{ parts: { name: string; text: string }[] }>({ type: "demo" });
    const before = snap();
    for (const p of r.parts) {
      const key = uid("file:");
      doc.files[key] = { name: `${p.name}.step`, text: p.text };
      const keys = await importFile(key);
      doc.files[key] ??= { name: `${p.name}.step`, text: p.text };
      addPartFromGeom(keys[0], p.name, `${p.name}.step`);
    }
    pushUndo(before);
    afterChange();
    viewer.fit();
    toast("Beispiel geladen: Grundplatte (fixiert), Winkel und Lasche.");
  });
}

/* ---------- Rückgängig ---------- */
const snap = () => JSON.stringify({ title: doc.title, parts: doc.parts, constraints: doc.constraints, r: live?.mark ?? 0 });
function pushUndo(before: string): void { undoStack.push(before); if (undoStack.length > 80) undoStack.shift(); redoStack.length = 0; }
function restore(s: string): void {
  const raw = JSON.parse(s), o = live?.session ? live.rebase({ ...doc, title: raw.title, parts: raw.parts, constraints: raw.constraints }, raw.r ?? 0) : raw;
  doc.title = o.title; doc.parts = o.parts; doc.constraints = o.constraints;
  picks = []; selCon = null; if (selPart && !partById(selPart)) selPart = null;
  afterChange(false);
}
function undo(): void { const s = undoStack.pop(); if (!s) { toast("Nichts zum Rückgängigmachen."); return; } redoStack.push(snap()); restore(s); }
function redo(): void { const s = redoStack.pop(); if (!s) return; undoStack.push(snap()); restore(s); }
function change(fn: () => void): void { const before = snap(); fn(); pushUndo(before); afterChange(); }

/* ---------- Lösen ---------- */
function resolveAll(move = true): void {
  const c = ctx();
  // im gemeinsamen Raum: Teile, deren Datei noch unterwegs ist, bleiben beim Lösen außen vor
  const cons = live?.session ? doc.constraints.filter((x) => [x.a, x.b].every((r) => { const p = partById(r.part); return !!p && geoms.has(p.geom); })) : doc.constraints;
  if (!cons.length) { problems = []; failed = new Set(); dof = freedoms(c, []); return; }
  const r = solveWithDiagnosis(c, cons);
  if (move) for (const [id, pose] of r.result.poses) { const p = partById(id); if (p && !p.fixed) p.pose = pose; }
  problems = r.problems; failed = r.failed;
  dof = freedoms(ctx(), cons.filter((x) => !failed.has(x.id)));
}
function afterChange(solveIt = true): void {
  ensureFixed(doc);
  if (solveIt || true) resolveAll();
  // im Raum weitergeben; darf man gerade nur ansehen, ist die Änderung damit schon zurückgenommen
  const how = live?.changed() ?? "eigen";
  if (how === "zurück") return;
  syncViewer();
  render();
  if (how === "eigen") scheduleSave();
}
/** Stand von außen (gemeinsamer Raum, Vorschau) zeigen: genau so, ohne neu zu lösen und ohne ihn zu speichern */
function showDoc(d: AsmDoc): void {
  doc = d; collisions = null;
  const known = (r: Ref) => !!partById(r.part);
  picks = picks.filter(known); mPicks = mPicks.filter(known);
  if (selPart && !partById(selPart)) selPart = null;
  if (selCon && !doc.constraints.some((c) => c.id === selCon)) selCon = null;
  resolveAll(false);
  syncViewer(); render();
}
function syncViewer(): void {
  for (const id of [...viewer.parts.keys()]) if (!partById(id)) viewer.removePart(id);
  for (const p of doc.parts) {
    const g = geoms.get(p.geom);
    if (!g) continue;
    const pv = viewer.parts.get(p.id);
    if (!pv || pv.geom !== g) viewer.setPart(p.id, g, p.color, p.pose);
    viewer.setPose(p.id, p.pose);
    viewer.setLook(p.id, p.color, !!p.hidden);
  }
  viewer.axial.clear();
  for (const p of doc.parts) if (p.std) viewer.axial.set(p.id, (p.std.kind === "ISO7089" ? 25 : 55) + 6 * DATA[p.std.size].d);
  if (explode) viewer.setExplode(explode);
  updateMarks();
  $("asm-empty").hidden = doc.parts.length > 0;
}
function updateMarks(): void {
  updateGizmo();
  const m: Mark[] = [];
  const culprits = problems.filter((p) => p.role === "culprit").map((p) => doc.constraints.find((c) => c.id === p.id)).filter((c): c is Constraint => !!c);
  for (const c of culprits) m.push({ ref: c.a, color: "#ff5b4f" }, { ref: c.b, color: "#ff5b4f" });
  const show = hoverCon ?? selCon;
  const sc = show ? doc.constraints.find((c) => c.id === show) : null;
  if (sc && !failed.has(sc.id)) m.push({ ref: sc.a, color: "#7ee2a0" }, { ref: sc.b, color: "#7ee2a0" });
  if (picks[0]) m.push({ ref: picks[0], color: "#f57c00" });
  if (picks[1]) m.push({ ref: picks[1], color: "#5aa6ff" });
  if (measureOn) {
    if (mPicks[0]) m.push({ ref: mPicks[0], color: "#f57c00" });
    if (mPicks[1]) m.push({ ref: mPicks[1], color: "#5aa6ff" });
  }
  viewer.setMeasure(measureOn && mPicks.length === 2 ? measure(ctx(), mPicks).line : null);
  viewer.partTint.clear();
  if (selPart && !picks.length) viewer.partTint.set(selPart, "#5aa6ff");
  for (const c of collisions ?? []) if (!c.expected) { viewer.partTint.set(c.a, "#ff5b4f"); viewer.partTint.set(c.b, "#ff5b4f"); }
  // gelb: neu oder geändert in der Vorschau
  for (const id of live?.marked ?? []) if (!viewer.partTint.has(id)) viewer.partTint.set(id, "#ffd166");
  viewer.setMarks(m);
}

/* ---------- Abhängigkeiten ---------- */
const TYPE_ICON: Record<CType, string> = { anlage: "mate-face", buendig: "mate-flush", parallel: "mate-parallel", konzentrisch: "mate-concentric", mittelpunkt: "mate-center", kante: "mate-edge", kanteflaeche: "mate-edge", winkel: "mate-angle" };
function suits(type: CType, ref: Ref): boolean {
  const t = topoOf(ctx(), ref);
  if (!t) return false;
  const k = `${ref.kind}:${t.kind}`;
  switch (type) {
    case "anlage": case "buendig": case "parallel": return k === "face:plane";
    case "konzentrisch": return k === "face:cyl" || k === "edge:circle";
    case "mittelpunkt": return k === "edge:circle";
    case "kante": return k === "edge:line";
    case "kanteflaeche": return k === "edge:line" || k === "face:plane";
    case "winkel": return k === "face:plane" || k === "edge:line" || k === "face:cyl" || k === "edge:circle";
  }
}
function setMeasureMode(on: boolean): void {
  measureOn = on; mPicks = [];
  if (on) { if (pendingType) setPending(null); picks = []; selCon = null; selPart = null; toast("Messen: Fläche, Kante, Bohrung oder Kreis antippen – zwei Elemente zeigen Abstand und Winkel. Esc oder M beendet."); }
  $("asm-measure").setAttribute("aria-pressed", String(on));
  updateMarks(); render();
}
function measureSection(): HTMLElement {
  const s = h("section", { class: "panel-section", id: "asm-measure-props" }, h("h2", {}, icon("measure", 16), document.createTextNode(" Messen")));
  s.append(h("p", { class: "help", text: "Ebene Fläche, Bohrung, Zylinder, Kreis- oder gerade Kante antippen. Ein Element zeigt seine Werte, zwei Elemente zusätzlich Abstand und Winkel – auch über verschiedene Teile. Ein drittes Element beginnt eine neue Messung." }));
  if (!mPicks.length) { s.append(h("p", { class: "help", id: "asm-measure-empty", text: "Noch nichts gewählt." })); return s; }
  const r = measure(ctx(), mPicks);
  r.items.forEach((it, i) => {
    const part = partById(mPicks[i].part);
    s.append(h("div", { class: "asm-measure-item", "data-testid": `asm-measure-item-${i}` },
      h("h3", {}, h("span", { class: "asm-mdot", style: `background:${i ? "#5aa6ff" : "#f57c00"}` }), document.createTextNode(` ${i + 1}. ${it.title}${part ? " – " + part.name : ""}`)),
      h("dl", {}, ...it.lines.flatMap(([k, v]) => [h("dt", { text: k }), h("dd", { text: v })]))));
  });
  if (r.pair.length) s.append(h("div", { class: "asm-measure-pair", id: "asm-measure-pair" }, h("h3", { text: "Zwischen 1 und 2" }), h("dl", {}, ...r.pair.flatMap(([k, v]) => [h("dt", { text: k }), h("dd", { text: v })]))));
  const c = h("button", { type: "button", id: "asm-measure-clear", text: "Neu messen" }); c.addEventListener("click", () => { mPicks = []; updateMarks(); render(); });
  s.append(h("div", { class: "asm-btns" }, c));
  return s;
}
function setPending(t: CType | null): void {
  if (t && measureOn) setMeasureMode(false);
  pendingType = t;
  viewer.filter = t ? (ref) => suits(t, ref) : null;
  viewer.showAxes(t === "konzentrisch");
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-mate]")) b.setAttribute("aria-pressed", String(b.dataset.mate === t));
  if (t) toast(`${CTYPE[t].name}: zwei passende Elemente an verschiedenen Teilen antippen.`);
  render();
}
function addConstraint(type: CType, value?: number): Constraint | null {
  if (picks.length !== 2) return null;
  const [a, b] = picks;
  const al = allowedTypes(ctx(), a, b);
  if (!al.types.includes(type)) { toast(al.reason ?? `„${CTYPE[type].name}“ passt nicht zu diesen Elementen.`, true); return null; }
  if (doc.constraints.some((c) => c.type === type && ((sameRef(c.a, a) && sameRef(c.b, b)) || (sameRef(c.a, b) && sameRef(c.b, a))))) { toast("Diese Abhängigkeit gibt es schon – doppelt bringt nichts.", true); return null; }
  const c: Constraint = { id: uid("c"), type, a, b, value: value || undefined };
  if (type === "winkel") { const w = angleBetween(worldGeo(ctx(), a), worldGeo(ctx(), b)); c.angle = w === null ? 0 : Math.round(w * 10) / 10; }
  change(() => {
    const mv = movingPartFor(ctx(), c);
    if (mv && !doc.constraints.some((o) => !o.suppressed && !failed.has(o.id) && (o.a.part === mv || o.b.part === mv))) {
      const p = snapPose(ctx(), c, mv);
      if (p) partById(mv)!.pose = p;
    }
    doc.constraints.push(c);
    picks = []; selCon = c.id; selPart = null;
  });
  // Modus nach dem Setzen beenden: Knopf oben wieder normal, für die nächste Abhängigkeit neu wählen
  if (pendingType) setPending(null);
  if (failed.has(c.id)) toast("Diese Abhängigkeit widerspricht den anderen – Grund steht oben.", true);
  else toast(type === "winkel" ? `Winkel angelegt mit dem jetzigen Winkel ${fmt(c.angle ?? 0, 1)}° – rechts den gewünschten Winkel eintragen.` : `${CTYPE[type].name} angelegt – rechts lassen sich Versatz und Ausrichtung einstellen.`);
  return c;
}
function deleteConstraint(id: string): void {
  change(() => { doc.constraints = doc.constraints.filter((c) => c.id !== id); if (selCon === id) selCon = null; });
}
function deletePart(id: string): void {
  const p = partById(id);
  if (!p) return;
  change(() => {
    doc.parts = doc.parts.filter((x) => x.id !== id);
    doc.constraints = doc.constraints.filter((c) => c.a.part !== id && c.b.part !== id);
    const fileKey = p.geom.split("#")[0];
    if (fileKey.startsWith("file:") && !doc.parts.some((x) => x.geom.split("#")[0] === fileKey)) delete doc.files[fileKey];
    if (selPart === id) selPart = null;
    picks = picks.filter((r) => r.part !== id);
  });
  toast(`„${p.name}“ entfernt${p.fixed && doc.parts.length ? ` – jetzt ist „${doc.parts.find((x) => x.fixed)?.name}“ fixiert` : ""}.`);
}
function setFixed(id: string, on: boolean): void {
  const p = partById(id);
  if (!p) return;
  if (!on && doc.parts.filter((x) => x.fixed).length <= 1) { toast("Mindestens ein Teil muss fixiert bleiben – fixiere zuerst ein anderes Teil.", true); render(); return; }
  change(() => { p.fixed = on; });
}

/* ---------- Klicks in der Ansicht ---------- */
viewer.onClick = (ref, part, ev) => {
  collisionsSeen();
  if (measureOn) {
    if (ref) {
      const i = mPicks.findIndex((r) => sameRef(r, ref));
      if (i >= 0) mPicks.splice(i, 1);
      else { if (mPicks.length >= 2) mPicks = []; mPicks.push(ref); }
    }
    updateMarks(); render();
    return;
  }
  if (ref) {
    if (picks.length === 1 && sameRef(picks[0], ref)) picks = [];
    else if (picks.length === 1 && picks[0].part === ref.part && !ev.shiftKey) picks = [ref]; // gleiches Teil: neu beginnen
    else { if (picks.length >= 2) picks = []; picks.push(ref); }
    selPart = ref.part; selCon = null;
    if (picks.length === 2 && pendingType) {
      const al = allowedTypes(ctx(), picks[0], picks[1]);
      if (al.types.includes(pendingType)) { addConstraint(pendingType); return; }
    }
  } else if (part) { picks = []; selPart = part; selCon = null; }
  else { picks = []; selPart = null; selCon = null; if (viewer.dragMode !== "none") setDrag("none"); }
  updateMarks(); render();
};
viewer.canDrag = (id) => { const p = partById(id); return !!p && !p.fixed && explode === 0 && !live?.readOnly; };
let dragBefore = "";
let dragInfo: { part: string; grab: V3; q0: Q; p0: V3 } | null = null;
viewer.onDragStart = (id, grab) => { dragBefore = snap(); const p = partById(id)!; dragInfo = { part: id, grab, q0: p.pose.q, p0: [...p.pose.p] as V3 }; };
viewer.onDrag = (id, target, dq) => {
  if (!dragInfo) return;
  const cons = doc.constraints.filter((c) => !c.suppressed && !failed.has(c.id));
  if (viewer.dragMode === "axis") {
    // auf Achse: reine Verschiebung (keine Drehung), Abhängigkeiten danach erfüllen
    const q = new THREE.Quaternion(...dragInfo.q0);
    const gw = new THREE.Vector3(...dragInfo.grab).applyQuaternion(q).add(new THREE.Vector3(...dragInfo.p0));
    const pose: Pose = { p: [dragInfo.p0[0] + target[0] - gw.x, dragInfo.p0[1] + target[1] - gw.y, dragInfo.p0[2] + target[2] - gw.z], q: dragInfo.q0 };
    const p = partById(id)!;
    p.pose = pose;
    if (cons.some((c) => c.a.part === id || c.b.part === id)) {
      const r = solve(ctx(), cons, { maxIter: 25 });
      for (const [pid, ps] of r.poses) { const pp = partById(pid); if (pp && !pp.fixed) { pp.pose = ps; viewer.setPose(pid, ps); } }
    } else viewer.setPose(id, pose);
    updateMarks();
    return;
  }
  const extra = dq ? { part: id, q: qmulT(dq, dragInfo.q0), w: 0.02 } : { part: id, grab: dragInfo.grab, target, w: 0.02 };
  const r1 = solve(ctx(), cons, { extra, maxIter: 25 });
  const r2 = cons.length ? solve(ctx(), cons, { start: r1.poses, maxIter: 25 }) : r1;
  for (const [pid, pose] of r2.poses) { const p = partById(pid); if (p && !p.fixed) { p.pose = pose; viewer.setPose(pid, pose); } }
  updateMarks();
};
viewer.onDragEnd = () => { pushUndo(dragBefore); dragInfo = null; session.dragged = true; afterChange(); };
function qmulT(a: THREE.Quaternion, b: Q): Q {
  const q = new THREE.Quaternion(b[0], b[1], b[2], b[3]).premultiply(a);
  return [q.x, q.y, q.z, q.w];
}

/* ---------- Seitenleisten ---------- */
function render(): void { renderTree(); renderPanel(); renderBanner(); renderPickbar(); renderStatus(); updatePivot(); syncRecall(); }
/** Menüband „Zurückholen“: nur mit ausgewähltem Teil */
const recallBtn = document.getElementById("asm-recall") as HTMLButtonElement | null;
recallBtn?.addEventListener("click", () => { if (selPart) recallPart(selPart); });
function syncRecall(): void {
  if (!recallBtn) return;
  const on = !!(selPart && partById(selPart));
  recallBtn.disabled = !on;
  recallBtn.title = on ? "Zurückholen: das ausgewählte Teil zum Nullpunkt holen und gerade ausrichten" : "Zurückholen: erst ein Teil antippen, dann holt dieser Knopf es zum Nullpunkt";
}
/** Drehpunkt: gewähltes Bauteil, sonst Mitte der Baugruppe (beim Verschieben/Drehen eines Teils nicht nachführen) */
function updatePivot(): void {
  if (viewer.dragMode !== "none") return;
  const c = selPart ? viewer.centerOf(selPart) : null;
  if (selPart && c) { viewer.pivot.set(`p${selPart}`, new THREE.Vector3(...c)); return; }
  const b = viewer.bounds();
  viewer.pivot.set("gruppe", b.isEmpty() ? null : b.getCenter(new THREE.Vector3()));
}

function dofText(p: AsmPart): { text: string; cls: string } {
  if (p.fixed) return { text: "fixiert", cls: "fixed" };
  const hasC = doc.constraints.some((c) => !c.suppressed && !failed.has(c.id) && (c.a.part === p.id || c.b.part === p.id));
  if (!hasC) return { text: "frei", cls: "free" };
  const d = dof.get(p.id);
  if (!d) return { text: "", cls: "" };
  if (d.dof === 0) return { text: "bestimmt", cls: "ok" };
  if (p.std && d.dof === 1 && d.turn === 1) return { text: "bestimmt*", cls: "ok" };
  return { text: `${d.dof} frei`, cls: "part" };
}
function dofLong(p: AsmPart): string {
  if (p.fixed) return "Fixiert: bleibt immer an seinem Platz. Alle anderen Teile richten sich danach.";
  const t = dofText(p);
  if (t.cls === "free") return "Noch ohne Abhängigkeit: lässt sich frei verschieben und drehen (6 Freiheitsgrade).";
  const d = dof.get(p.id)!;
  if (d.dof === 0) return "Voll bestimmt: Die Abhängigkeiten legen die Lage eindeutig fest.";
  if (p.std && d.dof === 1 && d.turn === 1) return "Bestimmt bis auf das Drehen um die eigene Achse – bei Schrauben, Scheiben und Muttern normal.";
  const parts: string[] = [];
  if (d.move) parts.push(`${d.move}× verschieben`);
  if (d.turn) parts.push(`${d.turn}× drehen`);
  return `Noch ${d.dof} Freiheitsgrad${d.dof === 1 ? "" : "e"} offen (${parts.join(", ")}). Ziehen zeigt, wie es sich bewegen kann.`;
}

function renderTree(): void {
  const t = $("asm-tree");
  const scroll = t.scrollTop;
  t.replaceChildren();
  // im Raum: Teilnehmer oben (am Handy über das Personen-Symbol), sonst „Meine Räume“
  if (live?.people.childElementCount && !(live.session && document.documentElement.classList.contains("m"))) t.append(live.people);
  const head = h("div", { class: "asm-tree-head" }, h("span", { "data-icon": "assembly", "data-icon-size": "16" }), h("strong", { text: doc.title }));
  t.append(head);
  const sec = (title: string, n: number, id: string) => { const s = h("section", { class: "asm-tree-sec", id }); s.append(h("h3", { text: `${title} (${n})` })); t.append(s); return s; };
  const own = doc.parts.filter((p) => !p.std), std = doc.parts.filter((p) => p.std);
  const partRow = (p: AsmPart) => {
    const dt = dofText(p);
    const li = h("li", { class: `asm-part${selPart === p.id ? " sel" : ""}${p.hidden ? " hid" : ""}`, "data-part": p.id, title: dofLong(p) });
    const sw = h("span", { class: "asm-swatch" }); sw.style.background = p.color;
    const eye = h("button", { type: "button", class: "asm-eye", title: p.hidden ? "Einblenden" : "Ausblenden", "aria-label": p.hidden ? "Einblenden" : "Ausblenden" });
    eye.append(icon("eye", 14));
    eye.addEventListener("click", (e) => { e.stopPropagation(); change(() => { p.hidden = !p.hidden; }); });
    const badge = h("span", { class: `asm-dof ${dt.cls}`, text: dt.text });
    if (p.fixed) badge.prepend(icon("pin", 12));
    const rc = h("button", { type: "button", class: "asm-eye asm-recall-row", title: "Zurückholen: zum Nullpunkt holen und gerade ausrichten", "aria-label": `${p.name} zurückholen` });
    rc.append(icon("recall", 14));
    rc.addEventListener("click", (e) => { e.stopPropagation(); recallPart(p.id); });
    li.append(sw, h("span", { class: "asm-pname", text: p.name }), badge, rc, eye);
    li.addEventListener("click", () => { selPart = p.id; selCon = null; picks = []; updateMarks(); render(); });
    return li;
  };
  const s1 = sec("Teile", own.length, "asm-tree-parts");
  const ul1 = h("ul"); own.forEach((p) => ul1.append(partRow(p))); s1.append(ul1);
  if (!own.length) s1.append(h("p", { class: "help", text: "Noch keine Teile. „Teile laden“ oder „Beispiel“." }));
  if (std.length) { const s2 = sec("Normteile", std.length, "asm-tree-std"); const ul2 = h("ul"); std.forEach((p) => ul2.append(partRow(p))); s2.append(ul2); }
  const s3 = sec("Abhängigkeiten", doc.constraints.length, "asm-tree-cons");
  const ul3 = h("ul");
  for (const c of doc.constraints) {
    const pr = problems.find((p) => p.id === c.id);
    const cls = c.suppressed ? "supp" : failed.has(c.id) ? "bad" : pr?.role === "involved" ? "inv" : "ok";
    const li = h("li", { class: `asm-con ${cls}${selCon === c.id ? " sel" : ""}`, "data-con": c.id, title: `${refLabel(ctx(), c.a)} ↔ ${refLabel(ctx(), c.b)}` });
    li.append(icon(TYPE_ICON[c.type], 15), h("span", { class: "asm-cname" }, h("b", { text: CTYPE[c.type].short + (c.type === "winkel" ? ` ${fmt(c.angle ?? 0, 1)}°${c.axis ? ` (${c.axis.toUpperCase()})` : ""}` : c.value ? ` ${fmt(c.value, 2)} mm` : "") }), h("small", { text: `${partById(c.a.part)?.name ?? "?"} ↔ ${partById(c.b.part)?.name ?? "?"}` })), h("span", { class: "asm-cstate", text: cls === "bad" ? "Fehler" : cls === "inv" ? "beteiligt" : cls === "supp" ? "aus" : "✓" }));
    li.addEventListener("click", () => { selCon = c.id; selPart = null; picks = []; updateMarks(); render(); });
    li.addEventListener("mouseenter", () => { hoverCon = c.id; updateMarks(); });
    li.addEventListener("mouseleave", () => { hoverCon = null; updateMarks(); });
    ul3.append(li);
  }
  s3.append(ul3);
  if (!doc.constraints.length && doc.parts.length > 1) s3.append(h("p", { class: "help", text: "Zwei Elemente an verschiedenen Teilen antippen – dann erscheinen rechts die passenden Abhängigkeiten." }));
  applyIcons(t);
  t.scrollTop = scroll;
}

function guideStep(): string {
  if (!doc.parts.length) return "load";
  if (measureOn) return "measure";
  if (doc.parts.length === 1) return "fixed";
  if (!doc.constraints.length) return "mate";
  if (problems.some((p) => p.role === "culprit")) return "error";
  if (!session.dragged) return "move";
  if (!doc.parts.some((p) => p.std)) return "screws";
  if (!session.exported) return "out";
  return "";
}
let guideCache: { key: string; el: HTMLElement } | null = null;
function guide(): HTMLElement {
  const step = guideStep();
  const key = `${step}|${guideOpen}`;
  if (guideCache?.key === key) return guideCache.el;
  const extra: Node[] = [];
  if (step === "load") {
    const a = h("button", { type: "button", class: "primary", id: "asm-g-load", text: "Teile laden (STEP)" }); a.addEventListener("click", () => $("asm-step").click());
    const b = h("button", { type: "button", id: "asm-g-demo", text: "Beispiel ausprobieren" }); b.addEventListener("click", () => void loadDemo());
    extra.push(a, b);
  }
  if (step === "screws") { const a = h("button", { type: "button", class: "primary", id: "asm-g-auto", text: "Schrauben automatisch setzen" }); a.addEventListener("click", () => openAuto()); extra.push(a); }
  const el = guidePanel({ id: "asm-guide", steps: liveOn() ? STEPS_ASM : STEPS_ASM.filter((x) => x.id !== "live"), current: step, open: guideOpen, extra, onToggle: () => { guideOpen = !guideOpen; renderPanel(); } });
  guideCache = { key, el };
  return el;
}

let lastProblemKey = "";
let lastConShown = "";
function renderPanel(): void {
  const panel = $("asm-panel");
  const active = document.activeElement as HTMLElement | null;
  if (active && panel.contains(active) && active.matches("input[type=text], input[type=number]")) { refreshPanelSoft(); return; }
  const pKey = problems.filter((p) => p.role === "culprit").map((p) => p.id).join();
  const scroll = pKey && pKey !== lastProblemKey ? 0 : panel.scrollTop;
  lastProblemKey = pKey;
  panel.replaceChildren();
  // Fehler zuerst und deutlich (noch vor der Erklärung)
  const culprits = problems.filter((p) => p.role === "culprit");
  if (culprits.length) {
    const s = h("section", { class: "panel-section asm-err", id: "asm-err" }, h("h2", {}, icon("warn", 16), document.createTextNode(culprits.length === 1 ? " Abhängigkeit geht nicht" : ` ${culprits.length} Abhängigkeiten gehen nicht`)));
    for (const p of culprits) {
      const c = doc.constraints.find((x) => x.id === p.id);
      if (!c) continue;
      const del = h("button", { type: "button", class: "danger", text: "Löschen" }); del.addEventListener("click", () => deleteConstraint(c.id));
      const sup = h("button", { type: "button", text: "Unterdrücken" }); sup.addEventListener("click", () => change(() => { c.suppressed = true; }));
      const show = h("button", { type: "button", text: "Zeigen" }); show.addEventListener("click", () => { selCon = c.id; selPart = null; picks = []; updateMarks(); render(); });
      s.append(h("div", { class: "asm-err-item", "data-con": c.id }, h("p", { class: "asm-err-msg", text: p.message }), ...(p.detail ? [h("p", { class: "asm-err-detail", text: p.detail })] : []), h("div", { class: "asm-btns" }, del, sup, show)));
    }
    s.append(h("p", { class: "help", text: "Rot markiert: die Elemente der Abhängigkeit, die nicht passt. Orange im Baum: die beteiligten Abhängigkeiten. Alle anderen bleiben erfüllt." }));
    panel.append(s);
  }
  panel.append(guide());
  if (measureOn) panel.append(measureSection());
  else if (picks.length) panel.append(pickSection());
  else if (selCon) { const c = doc.constraints.find((x) => x.id === selCon); if (c) panel.append(conSection(c)); }
  else if (selPart) { const p = partById(selPart); if (p) panel.append(partSection(p)); }
  else panel.append(overviewSection());
  if (collisions) panel.append(collisionSection());
  applyIcons(panel);
  panel.scrollTop = scroll;
  // neu gewählte Abhängigkeit: ihre Einstellungen nach oben holen (ohne Fehler davor zu verdecken)
  const conKey = selCon && !culprits.length ? selCon : "";
  if (conKey && conKey !== lastConShown) { const sec = document.getElementById("asm-con-props"); if (sec) panel.scrollTop += sec.getBoundingClientRect().top - panel.getBoundingClientRect().top - 6; }
  lastConShown = conKey;
  // Messen: Ergebnis nach oben holen, sobald sich die Auswahl ändert
  const mKey = measureOn ? "m" + mPicks.map((r) => `${r.part}:${r.kind}:${r.id}`).join() : "";
  if (mKey && mKey !== lastMeasureShown) { const sec = document.getElementById("asm-measure-props"); if (sec) panel.scrollTop += sec.getBoundingClientRect().top - panel.getBoundingClientRect().top - 6; }
  lastMeasureShown = mKey;
}
let lastMeasureShown = "";
/** Während in einem Eingabefeld getippt wird, nur die Anzeige-Texte erneuern. */
function refreshPanelSoft(): void { /* Felder bleiben stehen, Baum und Ansicht sind aktuell */ }

function pickSection(): HTMLElement {
  const s = h("section", { class: "panel-section asm-pick", id: "asm-pick" }, h("h2", { text: "Abhängigkeit vergeben" }));
  const row = (i: number) => {
    const r = picks[i];
    const cls = i === 0 ? "one" : "two";
    return h("div", { class: `asm-pickrow ${cls}` }, h("span", { class: "asm-pickdot", text: String(i + 1) }), h("span", { text: r ? refLabel(ctx(), r) : (i === 1 ? "Jetzt ein Element am anderen Teil antippen" : "") }));
  };
  s.append(row(0), row(1));
  if (picks.length === 2) {
    const al = allowedTypes(ctx(), picks[0], picks[1]);
    if (!al.types.length) {
      s.append(h("div", { class: "asm-nogo", id: "asm-nogo" }, icon("warn", 16), h("span", { text: al.reason ?? "" })));
    } else {
      const val = h("input", { type: "number", id: "asm-pick-val", step: "0.1", value: "0", inputmode: "decimal" }) as HTMLInputElement;
      const cards = h("div", { class: "asm-types", id: "asm-types" });
      for (const t of al.types) {
        const b = h("button", { type: "button", class: "asm-type", "data-type": t });
        b.append(icon(TYPE_ICON[t], 22), h("span", { class: "asm-type-txt" }, h("b", { text: CTYPE[t].name }), h("small", { text: CTYPE[t].text })));
        b.addEventListener("click", () => addConstraint(t, Number(val.value.replace(",", ".")) || 0));
        cards.append(b);
      }
      s.append(h("p", { class: "help", text: "Passend zu diesen zwei Elementen – ein Klick legt die Abhängigkeit an:" }), cards);
      if (al.types.some((t) => t === "anlage" || t === "buendig")) s.append(h("label", { class: "asm-val" }, document.createTextNode("Abstand (nur Fläche auf Fläche / Bündig) "), val, document.createTextNode(" mm")));
    }
  } else s.append(h("p", { class: "help", text: pendingType ? `Gewählt: ${CTYPE[pendingType].name}. Es leuchten nur passende Elemente auf.` : "Kanten werden immer ganz gewählt. Esc bricht ab." }));
  const clr = h("button", { type: "button", id: "asm-pick-clear", text: "Auswahl aufheben (Esc)" });
  clr.addEventListener("click", () => { picks = []; updateMarks(); render(); });
  s.append(clr);
  return s;
}
function conSection(c: Constraint): HTMLElement {
  const s = h("section", { class: "panel-section", id: "asm-con-props" }, h("h2", {}, icon(TYPE_ICON[c.type], 18), document.createTextNode(" " + CTYPE[c.type].name)));
  const st = c.suppressed ? "unterdrückt (wirkt nicht)" : failed.has(c.id) ? "kann nicht erfüllt werden" : "erfüllt";
  s.append(h("p", { class: `asm-cstatus ${c.suppressed ? "supp" : failed.has(c.id) ? "bad" : "ok"}`, text: `Zustand: ${st}` }),
    h("p", { class: "help", text: CTYPE[c.type].text }),
    h("p", { class: "help", text: CTYPE[c.type].why }),
    h("ul", { class: "asm-refs" }, h("li", { text: refLabel(ctx(), c.a) }), h("li", { text: refLabel(ctx(), c.b) })));
  s.append(conOptions(c));
  const sup = h("button", { type: "button", id: "asm-con-supp", text: c.suppressed ? "Wieder einschalten" : "Unterdrücken" });
  sup.addEventListener("click", () => change(() => { c.suppressed = !c.suppressed; }));
  const del = h("button", { type: "button", class: "danger", id: "asm-con-del", text: "Löschen (Entf)" });
  del.addEventListener("click", () => deleteConstraint(c.id));
  s.append(h("div", { class: "asm-btns" }, sup, del));
  return s;
}
/** Einstellungen je Abhängigkeit: Versatz, Ausrichtung, Winkel, Teil umdrehen */
function conOptions(c: Constraint): HTMLElement {
  const box = h("div", { class: "asm-opts", id: "asm-con-opts" }, h("h3", { text: "Einstellungen" }));
  const num = (id: string, label: string, val: number | undefined, unit: string, help: string, set: (v: number | undefined) => void, allowEmpty = false) => {
    const inp = h("input", { type: "number", id, step: unit === "°" ? "1" : "0.1", value: val === undefined ? "" : String(val), placeholder: allowEmpty ? "frei" : "0", inputmode: "decimal" }) as HTMLInputElement;
    inp.addEventListener("change", () => {
      const raw = inp.value.trim().replace(",", ".");
      if (!raw && allowEmpty) { change(() => set(undefined)); return; }
      const v = Number(raw || "0");
      if (Number.isFinite(v)) change(() => set(v));
    });
    box.append(h("label", { class: "asm-val" }, h("span", { text: label }), inp, h("span", { text: unit })), h("p", { class: "help asm-opt-help", text: help }));
  };
  const flipBtn = (text: string, help: string) => {
    const b = h("button", { type: "button", id: "asm-con-flip", text });
    b.addEventListener("click", () => flipPart(c));
    box.append(h("div", { class: "asm-btns" }, b), h("p", { class: "help asm-opt-help", text: help }));
  };
  switch (c.type) {
    case "anlage": case "buendig": {
      const seg = h("div", { class: "asm-seg", role: "group", "aria-label": "Ausrichtung" });
      for (const [t, lbl] of [["anlage", "Gegeneinander (stirnseitig)"], ["buendig", "Gleiche Richtung (bündig)"]] as const) {
        const b = h("button", { type: "button", "data-orient": t, "aria-pressed": String(c.type === t), text: lbl });
        b.addEventListener("click", () => { if (c.type !== t) change(() => { c.type = t; }); });
        seg.append(b);
      }
      box.append(h("span", { class: "asm-opt-label", text: "Ausrichtung der Flächen" }), seg);
      num("asm-con-val", "Versatz (Abstand)", c.value ?? 0, "mm", "0 = Flächen liegen aufeinander. Mit Abstand stehen sie parallel versetzt – negativ = in die andere Richtung.", (v) => { c.value = v || undefined; });
      break;
    }
    case "parallel":
      box.append(h("p", { class: "help", text: "Der Abstand bleibt frei. Für einen festen Abstand: „Fläche auf Fläche“ oder „Bündig“ mit Versatz. Für einen Winkel: „Winkel“." }));
      break;
    case "konzentrisch":
      num("asm-con-val", "Abstand entlang der Achse", c.value, "mm", "Leer = frei: das Teil lässt sich noch entlang der Achse schieben und um sie drehen. Mit Wert sitzt es fest in dieser Höhe.", (v) => { c.value = v; }, true);
      flipBtn("Teil umdrehen", "Dreht das bewegliche Teil um 180°, z. B. wenn es falsch herum auf der Achse sitzt.");
      break;
    case "mittelpunkt":
      num("asm-con-val", "Versatz entlang der Achse", c.value ?? 0, "mm", "0 = Kreismitten aufeinander. Mit Versatz rückt das Teil entlang der Achse ab (negativ = andere Richtung) – z. B. um es aus dem anderen Teil herauszuholen.", (v) => { c.value = v || undefined; });
      flipBtn("Teil umdrehen", "Dreht das bewegliche Teil um 180° – wenn es ins andere Teil hineinragt statt außen anzuliegen.");
      break;
    case "kante":
      num("asm-con-val", "Versatz entlang der Kante", c.value ?? 0, "mm", "0 = Kantenmitten übereinander. Mit Versatz rutscht die Kante entlang der anderen Kante.", (v) => { c.value = v || undefined; });
      flipBtn("Teil umdrehen", "Dreht das bewegliche Teil um 180° um eine Achse quer zur Kante – wenn es auf der falschen Seite liegt.");
      break;
    case "kanteflaeche":
      num("asm-con-val", "Abstand zur Fläche", c.value ?? 0, "mm", "0 = Kante liegt in der Fläche. Mit Abstand liegt sie parallel davor (negativ = dahinter).", (v) => { c.value = v || undefined; });
      break;
    case "winkel": {
      num("asm-con-angle", "Winkel", c.angle ?? 0, "°", "Flächen: Winkel zwischen den Flächen (0° = gleiche Richtung, 180° = gegeneinander). Kanten und Achsen: 0° bis 90°.", (v) => { c.angle = Math.max(0, Math.min(180, v ?? 0)); });
      const sel = h("select", { id: "asm-con-axis" }) as HTMLSelectElement;
      for (const [v, l] of [["", "beliebig"], ["x", "um die X-Achse"], ["y", "um die Y-Achse"], ["z", "um die Z-Achse"]]) sel.append(new Option(l, v));
      sel.value = c.axis ?? "";
      sel.addEventListener("change", () => change(() => { c.axis = (sel.value || undefined) as Constraint["axis"]; }));
      box.append(h("label", { class: "asm-val" }, h("span", { text: "Drehachse" }), sel), h("p", { class: "help asm-opt-help", text: "Achsen der Baugruppe – im Bild am Nullpunkt: rot = X, grün = Y, blau = Z. Mit Achse dreht das Teil nur um diese Richtung." }));
      break;
    }
  }
  return box;
}
/** Bewegliches Teil einer Abhängigkeit um 180° umdrehen (quer zur Achse/Kante), dann neu lösen */
function flipPart(c: Constraint): void {
  const mv = movingPartFor(ctx(), c);
  const p = mv ? partById(mv) : null;
  if (!p) { toast("Beide Teile sind fixiert – nichts zum Umdrehen.", true); return; }
  const ref = c.a.part === p.id ? c.a : c.b;
  const g = worldGeo(ctx(), ref);
  const d: V3 | null = g.t === "axis" || g.t === "line" ? g.d : g.t === "plane" ? g.n : null;
  const piv: V3 | null = g.t === "axis" ? g.p : g.t === "line" ? g.m : g.t === "plane" ? g.p : null;
  if (!d || !piv) return;
  let k = cross(d, [0, 0, 1]); if (len(k) < 1e-6) k = cross(d, [1, 0, 0]);
  const kn = k.map((x) => x / len(k)) as V3;
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...kn), Math.PI);
  change(() => {
    const rel = sub(p.pose.p, piv);
    const v = new THREE.Vector3(...rel).applyQuaternion(q);
    p.pose = { p: [piv[0] + v.x, piv[1] + v.y, piv[2] + v.z], q: qmulT(q, p.pose.q) };
  });
  toast(`„${p.name}“ umgedreht.`);
}
function partSection(p: AsmPart): HTMLElement {
  const s = h("section", { class: "panel-section", id: "asm-part-props" }, h("h2", { text: p.std ? "Normteil" : "Teil" }));
  const name = h("input", { type: "text", id: "asm-part-name", value: p.name, maxlength: "120" }) as HTMLInputElement;
  name.addEventListener("change", () => { const v = name.value.trim(); if (v) change(() => { p.name = v; }); });
  s.append(h("label", { class: "field" }, h("span", { text: "Name" }), name));
  const colors = h("div", { class: "asm-colors", id: "asm-colors" });
  for (const c of [...PART_COLORS, STD_COLOR, "#e8e8e8", "#3b3f45"]) {
    const b = h("button", { type: "button", class: `asm-color${p.color === c ? " on" : ""}`, title: c, "aria-label": `Farbe ${c}`, "data-color": c }); b.style.background = c;
    b.addEventListener("click", () => change(() => { p.color = c; }));
    colors.append(b);
  }
  const pick = h("input", { type: "color", id: "asm-color-pick", value: p.color, title: "Eigene Farbe" }) as HTMLInputElement;
  pick.addEventListener("change", () => change(() => { p.color = pick.value; }));
  colors.append(pick);
  s.append(h("p", { class: "asm-sub", text: "Farbe (das Einzige, was sich am Teil ändern lässt)" }), colors);
  const fix = h("input", { type: "checkbox", id: "asm-part-fixed" }) as HTMLInputElement; fix.checked = p.fixed;
  fix.addEventListener("change", () => setFixed(p.id, fix.checked));
  s.append(h("label", { class: "toggle asm-fixrow" }, fix, icon("pin", 14), document.createTextNode(" Fixiert (bewegt sich nie)")));
  s.append(h("p", { class: `asm-dofinfo ${dofText(p).cls}`, id: "asm-dofinfo", text: dofLong(p) }));
  const g = geoms.get(p.geom);
  const info = h("dl", { class: "asm-info" });
  const add = (k: string, v: string) => info.append(h("dt", { text: k }), h("dd", { text: v }));
  if (p.std) { add("Norm", stdNorm(p.std)); add("Benennung", KIND_INFO[p.std.kind].name); add("Darstellung", "vereinfacht, ohne Gewinde"); }
  else if (p.file) add("Datei", p.file);
  if (g) {
    add("Abmessungen", `${fmt(g.bbox[1][0] - g.bbox[0][0])} × ${fmt(g.bbox[1][1] - g.bbox[0][1])} × ${fmt(g.bbox[1][2] - g.bbox[0][2])} mm`);
    add("Volumen", `${fmt(g.volume / 1000, 2)} cm³`);
    const holes = g.faces.filter((f) => f.kind === "cyl" && f.internal);
    if (holes.length && !p.std) {
      const byD = new Map<string, number>();
      for (const f of holes) { const c = classifyHole(2 * f.r!); const k = `Ø ${fmt(2 * f.r!, 2)}${c ? (c.type === "clearance" ? ` (${c.size} Durchgang, ${c.fit})` : ` (Kernloch ${c.size})`) : ""}`; byD.set(k, (byD.get(k) ?? 0) + 1); }
      add("Bohrungen", [...byD].map(([k, n]) => `${n}× ${k}`).join(", "));
    }
  }
  s.append(info);
  const hide = h("button", { type: "button", id: "asm-part-hide", text: p.hidden ? "Einblenden" : "Ausblenden" });
  hide.addEventListener("click", () => change(() => { p.hidden = !p.hidden; }));
  const del = h("button", { type: "button", class: "danger", id: "asm-part-del", text: "Aus Baugruppe entfernen" });
  del.addEventListener("click", () => deletePart(p.id));
  const rc = h("button", { type: "button", id: "asm-part-recall", class: "primary", text: "Zurückholen (zum Nullpunkt)" });
  rc.addEventListener("click", () => recallPart(p.id));
  s.append(h("div", { class: "asm-btns" }, rc), h("p", { class: "help", text: "Weit weggeflogen? „Zurückholen“ setzt das Teil an den Nullpunkt und richtet es gerade aus. Auch links in der Teileliste über das Fadenkreuz-Symbol." }));
  s.append(h("div", { class: "asm-btns" }, hide, del));
  s.append(h("p", { class: "help", text: "Form und Maße des Teils lassen sich hier nicht ändern – dafür das Teil im 3D-CAD bearbeiten und neu laden." }));
  return s;
}
function overviewSection(): HTMLElement {
  const s = h("section", { class: "panel-section", id: "asm-overview" }, h("h2", { text: "Baugruppe" }));
  const title = h("input", { type: "text", id: "asm-title", value: doc.title, maxlength: "120" }) as HTMLInputElement;
  title.addEventListener("change", () => { const v = title.value.trim(); if (v) change(() => { doc.title = v; }); });
  s.append(h("label", { class: "field" }, h("span", { text: "Name der Baugruppe" }), title));
  const open = doc.parts.filter((p) => dofText(p).cls === "part" || dofText(p).cls === "free").length;
  s.append(h("dl", { class: "asm-info" },
    h("dt", { text: "Teile" }), h("dd", { text: String(doc.parts.filter((p) => !p.std).length) }),
    h("dt", { text: "Normteile" }), h("dd", { text: String(doc.parts.filter((p) => p.std).length) }),
    h("dt", { text: "Abhängigkeiten" }), h("dd", { text: String(doc.constraints.length) }),
    h("dt", { text: "noch beweglich" }), h("dd", { text: open ? `${open} Teil${open === 1 ? "" : "e"}` : "keins" })));
  s.append(h("p", { class: "help", text: "Ein Teil antippen zeigt Farbe, Fixierung und Freiheitsgrade. Zwei Elemente an verschiedenen Teilen antippen vergibt eine Abhängigkeit." }));
  return s;
}
function collisionSection(): HTMLElement {
  const s = h("section", { class: "panel-section asm-coll", id: "asm-coll" }, h("h2", { text: "Kollisionsprüfung" }));
  const list = collisions ?? [];
  const bad = list.filter((c) => !c.expected);
  if (!list.length) s.append(h("p", { class: "asm-ok", text: "Keine Überschneidungen gefunden." }));
  for (const c of list) s.append(h("p", { class: c.expected ? "help" : "asm-err-msg", text: `${partById(c.a)?.name} ↔ ${partById(c.b)?.name}: ${fmt(c.volume, 1)} mm³${c.expected ? " – Gewinde im Gewindeloch (vereinfacht dargestellt, erwartet)" : " überschneiden sich"}` }));
  if (bad.length) s.append(h("p", { class: "help", text: "Rot umrandet: die betroffenen Teile. Prüfe Abstände oder Abhängigkeiten." }));
  const close = h("button", { type: "button", id: "asm-coll-close", text: "Ergebnis ausblenden" });
  close.addEventListener("click", () => { collisions = null; updateMarks(); render(); });
  s.append(close);
  return s;
}
function collisionsSeen(): void { /* Ergebnis bleibt sichtbar, bis es geschlossen oder neu geprüft wird */ }

function renderBanner(): void {
  const b = $("asm-banner");
  const c = problems.find((p) => p.role === "culprit");
  if (!c) { b.hidden = true; b.replaceChildren(); return; }
  b.hidden = false;
  b.replaceChildren(icon("warn", 18), h("span", { text: c.message }), h("small", { text: "Details rechts" }));
}
function renderPickbar(): void {
  const b = $("asm-pickbar");
  if (!picks.length && !pendingType) { b.hidden = true; return; }
  b.hidden = false;
  b.replaceChildren(
    ...(pendingType ? [h("span", { class: "asm-pb-type" }, icon(TYPE_ICON[pendingType], 14), document.createTextNode(" " + CTYPE[pendingType].name))] : []),
    h("span", { class: "asm-pb one", text: picks[0] ? `1 ${refLabel(ctx(), picks[0])}` : "1 erstes Element antippen" }),
    h("span", { class: "asm-pb two", text: picks[1] ? `2 ${refLabel(ctx(), picks[1])}` : picks[0] ? "2 Element am anderen Teil antippen" : "2 …" }),
    h("kbd", { text: "Esc" }));
  // bei zwei Elementen: passende Abhängigkeiten direkt hier in der Ansicht anbieten
  if (picks.length === 2) {
    const al = allowedTypes(ctx(), picks[0], picks[1]);
    const row = h("div", { class: "asm-pb-types", id: "asm-pb-types" });
    if (!al.types.length) row.append(h("span", { class: "asm-pb-nogo" }, icon("warn", 14), document.createTextNode(" " + (al.reason ?? ""))));
    for (const t of al.types) {
      const btn = h("button", { type: "button", class: "asm-pb-btn", "data-type": t, title: CTYPE[t].text }, icon(TYPE_ICON[t], 16), document.createTextNode(" " + CTYPE[t].name));
      btn.addEventListener("click", () => { const v = document.getElementById("asm-pick-val") as HTMLInputElement | null; addConstraint(t, v ? Number(v.value.replace(",", ".")) || 0 : 0); });
      row.append(btn);
    }
    b.append(row);
  }
  applyIcons(b);
}
function renderStatus(): void {
  const open = doc.parts.filter((p) => ["part", "free"].includes(dofText(p).cls)).length;
  $("asm-status").textContent = doc.parts.length ? `${doc.parts.length} Teile · ${doc.constraints.length} Abhängigkeiten${failed.size ? ` · ${failed.size} mit Fehler` : ""} · ${open ? `${open} noch beweglich` : "alles bestimmt"}` : "";
  $("doc-title").textContent = doc.title;
  document.title = `bkbCAD X – ${doc.title}`;
}

/* ---------- Normteil-Bibliothek ---------- */
let libKind: StdKind = "ISO4762";
function openLib(): void {
  const kinds = $("asm-lib-kinds"); kinds.replaceChildren();
  for (const k of Object.keys(KIND_INFO) as StdKind[]) {
    const b = h("button", { type: "button", class: `asm-lib-kind${k === libKind ? " on" : ""}`, "data-kind": k }, icon(KIND_INFO[k].screw ? "screw" : "disc", 20), h("span", {}, h("b", { text: KIND_INFO[k].short }), h("small", { text: `ISO ${k.slice(3)}` })));
    b.addEventListener("click", () => { libKind = k; openLibRefresh(); });
    kinds.append(b);
  }
  const size = $("asm-lib-size") as HTMLSelectElement;
  size.replaceChildren(...SIZES.map((s) => h("option", { value: s, text: s })));
  size.value = "M8";
  const L = $("asm-lib-len") as HTMLSelectElement;
  L.replaceChildren(...LENGTHS.map((l) => h("option", { value: String(l), text: String(l) })));
  L.value = "30";
  size.onchange = openLibRefresh; L.onchange = openLibRefresh;
  openLibRefresh();
  ($("asm-lib-dialog") as HTMLDialogElement).showModal();
}
function openLibRefresh(): void {
  for (const b of document.querySelectorAll<HTMLElement>(".asm-lib-kind")) b.classList.toggle("on", b.dataset.kind === libKind);
  const s = ($("asm-lib-size") as HTMLSelectElement).value as Size, D = DATA[s];
  $("asm-lib-len-wrap").hidden = !KIND_INFO[libKind].screw;
  const dims: Record<StdKind, string> = {
    ISO4762: `Kopf Ø ${fmt(D.dk)} × ${fmt(D.k)} mm, Innensechskant SW ${fmt(D.sw)}, Gewinde ${s} × ${fmt(D.pitch, 2)}`,
    ISO4017: `Sechskant SW ${fmt(D.s4017)}, Kopfhöhe ${fmt(D.k4017)} mm, Gewinde ${s} × ${fmt(D.pitch, 2)}`,
    ISO4032: `Schlüsselweite ${fmt(D.sNut)}, Höhe ${fmt(D.m)} mm`,
    ISO7089: `innen Ø ${fmt(D.d1)}, außen Ø ${fmt(D.d2)}, Dicke ${fmt(D.h)} mm`,
  };
  $("asm-lib-dims").textContent = `${KIND_INFO[libKind].name}: ${dims[libKind]}. ${KIND_INFO[libKind].text} Passendes Durchgangsloch (ISO 273): fein Ø ${fmt(D.hole[0])} · mittel Ø ${fmt(D.hole[1])} · grob Ø ${fmt(D.hole[2])}.`;
}
async function insertStd(spec: StdSpec): Promise<void> {
  await busy("Normteil wird erzeugt …", async () => {
    const { key } = await stdGeom(spec);
    const before = snap();
    const p = addPartFromGeom(key, stdName(spec), undefined, spec);
    pushUndo(before);
    selPart = p.id; picks = []; selCon = null;
    afterChange();
    toast(`${stdName(spec)} eingesetzt – jetzt z. B. Schaft und Bohrung antippen (Mittellinie).`);
  });
}

/* ---------- Schrauben automatisch ---------- */
let autoJoints: Joint[] = [];
function openAuto(): void {
  if (doc.parts.filter((p) => !p.std).length < 2) { toast("Dafür braucht es mindestens zwei Teile mit Bohrungen.", true); return; }
  refreshAuto();
  ($("asm-auto-dialog") as HTMLDialogElement).showModal();
}
function refreshAuto(): void {
  const kind = ($("asm-auto-kind") as HTMLSelectElement).value as StdKind, washers = ($("asm-auto-washers") as HTMLInputElement).checked;
  autoJoints = findJoints(ctx(), kind, washers);
  const body = $("asm-auto-body"); body.replaceChildren();
  if (!autoJoints.length) {
    const holes = worldHoles(ctx()).length;
    body.append(h("p", { class: "asm-nogo", text: holes ? `Es gibt ${holes} Bohrungen, aber keine fluchtet mit einer Bohrung in einem anderen Teil. Richte die Teile zuerst mit Abhängigkeiten aus (z. B. Mittellinie).` : "In den Teilen wurden keine Bohrungen gefunden." }));
    ($("asm-auto-ok") as HTMLButtonElement).disabled = true;
    return;
  }
  const ul = h("ul", { class: "asm-auto-list" });
  autoJoints.forEach((j, i) => {
    const cb = h("input", { type: "checkbox", "data-joint": String(i) }) as HTMLInputElement;
    cb.checked = !j.problem && !j.already; cb.disabled = !!j.problem;
    const names = [...new Set(j.layers.map((l) => partById(l.part)?.name ?? "?"))].join(" + ");
    const what = j.size && j.length ? `${KIND_INFO[kind].short} ${j.size} × ${j.length}${washers ? `, ${j.tapped ? 1 : 2} Scheibe${j.tapped ? "" : "n"}` : ""}${j.tapped ? ", ins Gewinde" : ", Mutter"}` : "nicht automatisch";
    const li = h("li", { class: j.problem ? "bad" : j.already ? "done" : "" },
      h("label", {}, cb, h("b", { text: `Stelle ${i + 1}: ${what}` })),
      h("small", { text: `durch ${names}${j.size ? ` · Klemmlänge ${fmt(j.grip, 2)} mm` : ""}` }),
      ...(j.rule ? [h("small", { class: "asm-rule", text: `Länge: ${j.rule}` })] : []),
      ...(j.problem ? [h("small", { class: "asm-why", text: j.problem })] : []),
      ...(j.already ? [h("small", { class: "asm-why", text: "Hier sitzt schon eine Schraube." })] : []));
    ul.append(li);
  });
  body.append(ul, h("p", { class: "help", text: "Faustregeln: Mutter – mindestens 2 Gewindegänge Überstand. Gewindeloch – Einschraubtiefe mindestens 1 × d (Stahl). Gewählt wird die nächste übliche Handelslänge. Bitte für deinen Werkstoff prüfen." }));
  ($("asm-auto-ok") as HTMLButtonElement).disabled = false;
}
async function insertScrews(sel: Joint[], kind: StdKind, washers: boolean): Promise<void> {
  if (!sel.length) return;
  await busy("Schrauben werden eingesetzt …", async () => {
    const before = snap();
    let n = { screw: 0, washer: 0, nut: 0 };
    for (const j of sel) {
      const pl = placements(j, kind, washers);
      const group = uid("g");
      const made: Record<string, AsmPart> = {};
      for (const p of pl) {
        const { key } = await stdGeom(p.spec);
        const part: AsmPart = { id: uid("p"), name: uniqueName(stdName(p.spec)), geom: key, color: STD_COLOR, fixed: false, pose: p.pose, std: p.spec };
        doc.parts.push(part);
        made[p.role] = part;
        if (p.role === "screw") n.screw++; else if (p.role === "nut") n.nut++; else n.washer++;
      }
      const F = (part: AsmPart) => stdFaces(geoms.get(part.geom)!);
      const face = (part: AsmPart, id: number | null): Ref | null => (id === null ? null : { part: part.id, kind: "face", id });
      const add = (type: CType, a: Ref | null | undefined, b: Ref | null) => { if (a && b) doc.constraints.push({ id: uid("c"), type, a, b, group }); };
      const wh = made.washerHead, sc = made.screw, wn = made.washerNut, nu = made.nut;
      if (wh) { add("konzentrisch", j.headHole, face(wh, F(wh).bore)); add("anlage", j.headFace, face(wh, F(wh).bottom)); }
      if (sc) { add("konzentrisch", j.headHole, face(sc, F(sc).shaft)); add("anlage", wh ? face(wh, F(wh).top) : j.headFace, face(sc, F(sc).bottom)); }
      if (wn) { add("konzentrisch", j.nutHole, face(wn, F(wn).bore)); add("anlage", j.nutFace, face(wn, F(wn).bottom)); }
      if (nu) { add("konzentrisch", j.nutHole, face(nu, F(nu).bore)); add("anlage", wn ? face(wn, F(wn).top) : j.nutFace, face(nu, F(nu).bottom)); }
    }
    pushUndo(before);
    afterChange();
    toast(`${sel.length} Verschraubung${sel.length === 1 ? "" : "en"} eingesetzt: ${n.screw} Schraube${n.screw === 1 ? "" : "n"}${n.washer ? `, ${n.washer} Scheiben` : ""}${n.nut ? `, ${n.nut} Mutter${n.nut === 1 ? "" : "n"}` : ""}.`);
  });
}

/* ---------- Kollision ---------- */
async function checkCollisions(): Promise<void> {
  const vis = doc.parts.filter((p) => !p.hidden);
  if (vis.length < 2) { toast("Dafür braucht es mindestens zwei sichtbare Teile.", true); return; }
  await busy("Kollisionen werden geprüft …", async () => {
    for (const p of vis) await ensureGeom(p);
    const r = await client.request<{ hits: { a: string; b: string; volume: number }[] }>({ type: "collide", items: vis.map((p) => ({ id: p.id, key: p.geom, pose: p.pose })) });
    collisions = r.hits.map((x) => ({ ...x, expected: threadExpected(x.a, x.b) }));
    updateMarks(); render();
    const bad = collisions.filter((c) => !c.expected).length;
    toast(bad ? `${bad} Überschneidung${bad === 1 ? "" : "en"} gefunden – siehe rechts.` : "Keine Überschneidungen.", bad > 0);
  });
}
/** Schraube im Kernloch: Überschneidung erwartet (Gewinde vereinfacht) */
function threadExpected(a: string, b: string): boolean {
  const pa = partById(a), pb = partById(b);
  const [scr, other] = pa?.std && (pa.std.kind === "ISO4762" || pa.std.kind === "ISO4017") ? [pa, pb] : pb?.std && (pb.std.kind === "ISO4762" || pb.std.kind === "ISO4017") ? [pb, pa] : [null, null];
  if (!scr || !other || other.std) return false;
  const axis = tdir(scr.pose, [0, 0, 1]);
  return worldHoles(ctx()).some((h0) => h0.part === other.id && classifyHole(2 * h0.r)?.type === "core" && len(cross(axis, h0.d)) < 1e-3 && len(cross(sub(h0.p, scr.pose.p), axis)) < 0.1);
}

/* ---------- Stückliste und Export ---------- */
function bomRows(): { pos: number; qty: number; name: string; norm: string; color: string }[] {
  const map = new Map<string, { qty: number; name: string; norm: string; color: string }>();
  for (const p of doc.parts) {
    const key = p.std ? stdKey(p.std) : `${p.file ?? ""}|${p.geom}|${p.name}`;
    const e = map.get(key);
    if (e) e.qty++;
    else map.set(key, { qty: 1, name: p.std ? KIND_INFO[p.std.kind].name : p.name, norm: p.std ? stdNorm(p.std) : (p.file ?? ""), color: p.color });
  }
  return [...map.values()].sort((a, b) => Number(a.norm.startsWith("ISO")) - Number(b.norm.startsWith("ISO"))).map((r, i) => ({ pos: i + 1, ...r }));
}
function bomCsv(): string {
  const q = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return "﻿" + ["Pos;Menge;Benennung;Norm / Datei;Farbe", ...bomRows().map((r) => [r.pos, r.qty, q(r.name), q(r.norm), r.color].join(";"))].join("\r\n");
}
function openBom(): void {
  const rows = bomRows();
  const t = h("table", { class: "asm-bom" }, h("thead", {}, h("tr", {}, ...["Pos", "Menge", "Benennung", "Norm / Datei", ""].map((x) => h("th", { text: x })))));
  const tb = h("tbody");
  for (const r of rows) { const sw = h("span", { class: "asm-swatch" }); sw.style.background = r.color; tb.append(h("tr", {}, h("td", { text: String(r.pos) }), h("td", { text: String(r.qty) }), h("td", { text: r.name }), h("td", { text: r.norm }), h("td", {}, sw))); }
  t.append(tb);
  $("asm-bom-body").replaceChildren(rows.length ? t : h("p", { class: "help", text: "Noch keine Teile." }));
  ($("asm-bom-dialog") as HTMLDialogElement).showModal();
}
function download(name: string, data: Blob): void {
  const a = h("a", { download: name, href: URL.createObjectURL(data) });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
/** Baugruppen-Zeichnung als PDF (A3 quer): vier Ansichten, Positionsnummern, Stückliste, Schriftfeld.
 *  Ansichten sind Bilder in Parallelprojektion, ohne Maße und nicht maßstäblich. */
async function assemblyPdf(): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a3" });
  const W = 420, H = 297, m = 10;
  const rows = bomRows();
  const keyOf = (p: AsmPart) => (p.std ? stdKey(p.std) : `${p.file ?? ""}|${p.geom}|${p.name}`);
  const posOf = new Map<string, number>();
  for (const p of doc.parts) { const r = rows.find((x) => x.name === (p.std ? KIND_INFO[p.std.kind].name : p.name) && x.norm === (p.std ? stdNorm(p.std) : (p.file ?? ""))); if (r && !posOf.has(keyOf(p))) posOf.set(keyOf(p), r.pos); }
  pdf.setDrawColor(40); pdf.setLineWidth(0.5); pdf.rect(m, m, W - 2 * m, H - 2 * m);
  // Ansichten 2 × 2 links
  const vx = m + 4, vy = m + 4, vw = 272, vh = H - 2 * m - 8, cw = vw / 2, ch = vh / 2;
  const views: { label: string; dir: V3; up: V3; balloons: boolean }[] = [
    { label: "Isometrie", dir: [-1, -1.2, 0.9], up: [0, 0, 1], balloons: true },
    { label: "Vorderansicht", dir: [0, -1, 0], up: [0, 0, 1], balloons: false },
    { label: "Draufsicht", dir: [0, 0, 1], up: [0, 1, 0], balloons: false },
    { label: "Rechtsansicht", dir: [1, 0, 0], up: [0, 0, 1], balloons: false },
  ];
  const px = 4; // Bildpunkte je mm
  views.forEach((v, i) => {
    const x = vx + (i % 2) * cw, y = vy + Math.floor(i / 2) * ch;
    const iw = cw - 6, ih = ch - 12;
    const snap = viewer.snapshot(v.dir, v.up, Math.round(iw * px), Math.round(ih * px));
    pdf.addImage(snap.url, "PNG", x + 3, y + 8, iw, ih);
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(10); pdf.setTextColor(30); pdf.text(v.label, x + 3, y + 5);
    pdf.setDrawColor(200); pdf.setLineWidth(0.2); pdf.rect(x + 1, y + 1, cw - 2, ch - 2);
    if (!v.balloons) return;
    // Positionsnummern: links und rechts in Spalten, nach Höhe sortiert, ohne Überlappung
    const done = new Set<number>();
    const ccx = x + 3 + iw / 2;
    const marks: { pos: number; tx: number; ty: number }[] = [];
    for (const p of doc.parts) {
      if (p.hidden) continue;
      const pos = posOf.get(keyOf(p)); if (!pos || done.has(pos)) continue;
      const c = viewer.centerOf(p.id); if (!c) continue;
      done.add(pos);
      const s = snap.project(c);
      marks.push({ pos, tx: x + 3 + s.x / px, ty: y + 8 + s.y / px });
    }
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(8);
    for (const left of [true, false]) {
      const col = marks.filter((k) => (k.tx < ccx) === left).sort((p1, p2) => p1.ty - p2.ty);
      const top = y + 14, bottom = y + ch - 6, gap = 8.5;
      const ys = col.map((k) => Math.min(bottom, Math.max(top, k.ty)));
      for (let k = 1; k < ys.length; k++) ys[k] = Math.max(ys[k], ys[k - 1] + gap);
      const over = ys.length ? ys[ys.length - 1] - bottom : 0;
      if (over > 0) for (let k = ys.length - 1; k >= 0; k--) ys[k] = Math.min(ys[k] - over, k < ys.length - 1 ? ys[k + 1] - gap : Infinity);
      const bx = left ? x + 7 : x + cw - 7;
      col.forEach((k, j) => {
        const by = ys[j];
        pdf.setDrawColor(30); pdf.setLineWidth(0.25); pdf.line(bx + (left ? 3.4 : -3.4), by, k.tx, k.ty); pdf.setFillColor(30, 30, 30); pdf.circle(k.tx, k.ty, 0.6, "F");
        pdf.setFillColor(255, 255, 255); pdf.circle(bx, by, 3.4, "FD");
        pdf.text(String(k.pos), bx, by + 1.1, { align: "center" });
      });
    }
  });
  // Stückliste rechts
  const tx = vx + vw + 4, tw = W - m - 4 - tx; let ty = m + 4;
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(11); pdf.setTextColor(30); pdf.text("Stückliste", tx, ty + 4); ty += 8;
  const cols = [10, 12, 58, tw - 80];
  const head = ["Pos", "Menge", "Benennung", "Norm / Datei"];
  const rowH = 6;
  const drawRow = (cells: string[], bold: boolean) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal"); pdf.setFontSize(7.5);
    let cx = tx; cells.forEach((t, k) => { pdf.setDrawColor(150); pdf.setLineWidth(0.2); pdf.rect(cx, ty, cols[k], rowH); const fit = pdf.splitTextToSize(t, cols[k] - 2)[0] ?? ""; pdf.text(fit, cx + 1, ty + 4); cx += cols[k]; });
    ty += rowH;
  };
  drawRow(head, true);
  const maxRows = Math.floor((H - m - 48 - ty) / rowH);
  rows.slice(0, maxRows).forEach((r) => drawRow([String(r.pos), String(r.qty), r.name, r.norm], false));
  if (rows.length > maxRows) { pdf.setFont("helvetica", "italic"); pdf.setFontSize(7); pdf.text(`… ${rows.length - maxRows} weitere Positionen – vollständig in der CSV-Stückliste`, tx, ty + 4); }
  // Schriftfeld
  const sy = H - m - 40, sw = tw;
  pdf.setDrawColor(40); pdf.setLineWidth(0.4); pdf.rect(tx, sy, sw, 36);
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(12); pdf.text(doc.title || "Baugruppe", tx + 3, sy + 8);
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(8);
  const nParts = doc.parts.filter((p) => !p.hidden).length;
  pdf.text(`Baugruppe · ${nParts} Teile · ${rows.length} Positionen`, tx + 3, sy + 14);
  pdf.text(`Stand ${new Date().toLocaleDateString("de-DE")}`, tx + 3, sy + 19);
  pdf.text("Ansichten ohne Maße, nicht maßstäblich", tx + 3, sy + 24);
  pdf.setTextColor(110); pdf.text("Erstellt mit bkbCAD X", tx + 3, sy + 32);
  return pdf.output("blob");
}
async function exportAs(kind: string): Promise<void> {
  const base = fileName(doc.title);
  if (kind === "json") { download(`${base}.baugruppe.json`, new Blob([serialize(doc)], { type: "application/json" })); reminder.saved(); }
  else if (kind === "csv") download(`${base}-stueckliste.csv`, new Blob([bomCsv()], { type: "text/csv" }));
  else if (kind === "png") { const url = viewer.toPng(); const b = await (await fetch(url)).blob(); download(`${base}.png`, b); }
  else if (kind === "stl") {
    const m = viewer.worldTriangles();
    if (!m.triangles.length) { toast("Keine sichtbaren Teile.", true); return; }
    const data = writeSTL(m, { binary: true, scale: 1, name: doc.title || "Baugruppe" });
    download(`${base}.stl`, new Blob([data as BlobPart], { type: "model/stl" }));
  }
  else if (kind === "pdf") {
    if (!doc.parts.some((p) => !p.hidden)) { toast("Keine sichtbaren Teile.", true); return; }
    await busy("PDF wird erstellt …", async () => download(`${base}.pdf`, await assemblyPdf()));
  }
  else if (kind === "step") {
    const vis = doc.parts.filter((p) => !p.hidden);
    if (!vis.length) { toast("Keine sichtbaren Teile.", true); return; }
    await busy("STEP wird geschrieben …", async () => {
      for (const p of vis) await ensureGeom(p);
      const r = await client.request<{ text: string }>({ type: "step", items: vis.map((p) => ({ key: p.geom, pose: p.pose, name: p.name, color: p.color })) });
      download(`${base}.step`, new Blob([r.text], { type: "application/step" }));
    });
  }
  session.exported = true;
  render();
  toast("Gespeichert.");
}

/* ---------- Datei, Autospeicher ---------- */
function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => { const r = indexedDB.open(AUTOSAVE_DB, 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
async function idbPut(v: string): Promise<void> { const db = await idb(); await new Promise<void>((res, rej) => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").put(v, "current"); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); db.close(); }
async function idbGet(): Promise<string | null> { const db = await idb(); const v = await new Promise<string | null>((res) => { const r = db.transaction("kv").objectStore("kv").get("current"); r.onsuccess = () => res((r.result as string) ?? null); r.onerror = () => res(null); }); db.close(); return v; }
let saveTimer = 0;
/** die gespeicherte eigene Baugruppe ist gelesen – vorher nichts überschreiben */
let ownLoaded = false;
function scheduleSave(): void { reminder.changed(); clearTimeout(saveTimer); saveTimer = window.setTimeout(() => { idbPut(serialize(doc)).catch(() => {}); }, 400); }
async function loadDoc(d: AsmDoc, label = "Baugruppe wird geladen …"): Promise<void> {
  await busy(label, async () => {
    doc = d; picks = []; selPart = null; selCon = null; collisions = null;
    for (const id of [...viewer.parts.keys()]) viewer.removePart(id);
    for (const p of doc.parts) { try { await ensureGeom(p); } catch (e) { toast(`„${p.name}“ konnte nicht geladen werden: ${(e as Error).message}`, true); } }
    doc.parts = doc.parts.filter((p) => geoms.has(p.geom));
    afterChange();
    viewer.fit();
  });
}

/* ---------- Bedienelemente ---------- */
setupRibbon();
setupCommandSearch($("cmd-search") as HTMLInputElement, $("cmd-results"), () => restored);
applyIcons(document);
$("asm-undo").addEventListener("click", undo);
$("asm-redo").addEventListener("click", redo);
$("asm-new").addEventListener("click", () => {
  if (live?.session) { toast("Im gemeinsamen Raum geht „Neu“ nicht. Erst den Raum verlassen.", true); return; }
  if (doc.parts.length && !confirmInline()) return;
  const before = snap();
  doc = { ...emptyDoc(), files: {} }; pushUndo(before);
  resetHelp();
  picks = []; selPart = null; selCon = null; collisions = null;
  afterChange();
  toast("Neue Baugruppe. (Rückgängig holt die alte zurück.)");
});
function confirmInline(): boolean { return true; }
$("asm-open").addEventListener("click", () => $("asm-file").click());
$("asm-file").addEventListener("change", async () => {
  const f = ($("asm-file") as HTMLInputElement).files?.[0];
  ($("asm-file") as HTMLInputElement).value = "";
  if (!f) return;
  // im Raum: nicht ersetzen, sondern zum Einfügen vorschlagen – die anderen stimmen ab
  if (live?.session) { live.propose(f.name, await f.text()); return; }
  try { await loadDoc(parse(await f.text())); toast(`„${f.name}“ geöffnet.`); } catch (e) { toast((e as Error).message, true); }
});
$("asm-save").addEventListener("click", () => void exportAs("json"));
let markRestored: () => void = () => {};
const restored = new Promise<void>((res) => (markRestored = res));
setupShare({
  what: "die Baugruppe", ready: restored, button: $("asm-share"), fileInput: $("asm-file") as HTMLInputElement,
  getFile: () => ({ name: `${fileName(doc.title)}.baugruppe.json`, text: serialize(doc) }),
  save: () => void exportAs("json"), toast,
  merge: {
    has: () => doc.parts.length > 0,
    label: "Zu meiner Baugruppe hinzufügen",
    note: "Hinzufügen: Die geschickten Teile kommen als Block neben deine Baugruppe – mit ihren Abhängigkeiten, ohne Überschneidung. Ist es dieselbe Baugruppe, werden gleiche Teile erkannt und nicht doppelt angelegt.",
    run: (text) => (live?.session ? live.propose("Geteilte Baugruppe", text) : mergeShared(parse(text))),
  },
});
/** Teile als Block rechts neben `old` setzen */
function shiftBeside(old: THREE.Box3, nb: THREE.Box3, parts: AsmPart[]): void {
  const size = Math.max(...old.getSize(new THREE.Vector3()).toArray(), ...nb.getSize(new THREE.Vector3()).toArray());
  const gap = Math.max(40, size * 0.15);
  const off: V3 = [old.max.x + gap - nb.min.x, old.min.y - nb.min.y, old.min.z - nb.min.z];
  for (const p of parts) p.pose = { ...p.pose, p: [p.pose.p[0] + off[0], p.pose.p[1] + off[1], p.pose.p[2] + off[2]] };
}
/** Geteilte Baugruppe hinzufügen: neue Teile als Block neben die eigene Baugruppe (gleiche Bodenhöhe, Abstand, keine Überschneidung). */
async function mergeShared(theirs: AsmDoc): Promise<void> {
  await busy("Baugruppe wird hinzugefügt …", async () => {
    const before = snap();
    const old = viewer.bounds().clone();
    const m = mergeAsm(doc, theirs);
    const fresh = new Set(m.added);
    for (const p of m.doc.parts.filter((x) => fresh.has(x.id))) {
      try { doc.files = m.doc.files; await ensureGeom(p); } catch (e) { toast(`„${p.name}“ konnte nicht geladen werden: ${(e as Error).message}`, true); }
    }
    m.doc.parts = m.doc.parts.filter((p) => !fresh.has(p.id) || geoms.has(p.geom));
    const added = m.doc.parts.filter((p) => fresh.has(p.id));
    doc = { ...m.doc, title: doc.title };
    doc.constraints = doc.constraints.filter((c) => partById(c.a.part) && partById(c.b.part));
    syncViewer();
    if (!m.same && added.length && !old.isEmpty()) {
      // Block der neuen Teile rechts daneben: gleiche Bodenhöhe, Abstand, vorne bündig
      const nb = new THREE.Box3();
      for (const p of added) { const b = viewer.partBox(p.id); if (b) nb.union(b); }
      shiftBeside(old, nb, added);
    }
    pushUndo(before);
    afterChange();
    viewer.fit();
    // neue Teile: in der Vorschau gelb, bis übernommen oder verworfen – sonst kurz grün
    const previewing = document.body.classList.contains("share-previewing");
    for (const p of added) viewer.setLook(p.id, previewing ? "#ffd166" : "#43a047", !!p.hidden);
    if (previewing) window.addEventListener("share-preview-end", () => syncViewer(), { once: true });
    else setTimeout(() => syncViewer(), 2500);
    toast(m.same
      ? `Zusammengeführt: ${m.updated.length} Teile aktualisiert${added.length ? `, ${added.length} neu (${previewing ? "gelb" : "grün"})` : ""}. Rückgängig mit Strg+Z.`
      : `${added.length} ${added.length === 1 ? "Teil" : "Teile"} als Block neben deine Baugruppe gesetzt (${previewing ? "gelb" : "grün"}). Zum Verschieben anklicken und ziehen. Rückgängig mit Strg+Z.`);
  });
}
$("asm-load").addEventListener("click", () => { ($("asm-load") as HTMLButtonElement).blur(); $("asm-step").click(); });
$("asm-empty-load").addEventListener("click", () => $("asm-step").click());
$("asm-empty-demo").addEventListener("click", () => void loadDemo());
$("asm-demo").addEventListener("click", () => void loadDemo());
$("asm-step").addEventListener("change", () => { const fs = [...(($("asm-step") as HTMLInputElement).files ?? [])]; ($("asm-step") as HTMLInputElement).value = ""; void loadStepFiles(fs); });
$("asm-lib").addEventListener("click", openLib);
$("asm-lib-dialog").addEventListener("close", () => {
  if (($("asm-lib-dialog") as HTMLDialogElement).returnValue !== "ok") return;
  const size = ($("asm-lib-size") as HTMLSelectElement).value as Size;
  void insertStd({ kind: libKind, size, length: KIND_INFO[libKind].screw ? Number(($("asm-lib-len") as HTMLSelectElement).value) : undefined });
});
$("asm-auto").addEventListener("click", openAuto);
$("asm-auto-kind").addEventListener("change", refreshAuto);
$("asm-auto-washers").addEventListener("change", refreshAuto);
$("asm-auto-dialog").addEventListener("close", () => {
  if (($("asm-auto-dialog") as HTMLDialogElement).returnValue !== "ok") return;
  const sel = [...document.querySelectorAll<HTMLInputElement>("#asm-auto-body input[data-joint]")].filter((c) => c.checked).map((c) => autoJoints[Number(c.dataset.joint)]);
  void insertScrews(sel, ($("asm-auto-kind") as HTMLSelectElement).value as StdKind, ($("asm-auto-washers") as HTMLInputElement).checked);
});
$("asm-collide").addEventListener("click", () => void checkCollisions());
$("asm-measure").addEventListener("click", (e) => { (e.currentTarget as HTMLElement).blur(); setMeasureMode(!measureOn); });
$("asm-bom").addEventListener("click", openBom);
$("asm-bom-csv").addEventListener("click", () => void exportAs("csv"));
$("asm-export").addEventListener("click", () => ($("asm-export-dialog") as HTMLDialogElement).showModal());
for (const b of document.querySelectorAll<HTMLButtonElement>("#asm-export-dialog [data-exp]")) b.addEventListener("click", () => { ($("asm-export-dialog") as HTMLDialogElement).close(); void exportAs(b.dataset.exp!); });
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-mate]")) b.addEventListener("click", () => setPending(pendingType === b.dataset.mate ? null : (b.dataset.mate as CType)));
/** Verschieben/Drehen ist nur aktiv, solange es bewusst eingeschaltet ist (erneuter Klick, Esc oder Klick ins Leere beendet) */
function setDrag(mode: "none" | "move" | "axis" | "rotate"): void {
  viewer.dragMode = mode;
  for (const x of document.querySelectorAll<HTMLButtonElement>("[data-drag]")) x.setAttribute("aria-pressed", String(x.dataset.drag === mode));
  updateGizmo();
  if (mode === "axis" && !selPart) toast("Auf Achse: Teil antippen – dann an einem Pfeil ziehen (X rot, Y grün, Z blau).");
}
function updateGizmo(): void {
  const p = selPart ? partById(selPart) : null;
  viewer.showGizmo(viewer.dragMode === "axis" && p && !p.fixed && !p.hidden ? p.id : null);
}
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-drag]")) b.addEventListener("click", () => {
  b.blur();
  const m = b.dataset.drag as "move" | "axis" | "rotate";
  setDrag(viewer.dragMode === m ? "none" : m);
});
/** Teil zum Nullpunkt zurückholen und gerade ausrichten (ecke des umgebenden Quaders auf 0/0/0) */
function recallPart(id: string): void {
  const p = partById(id);
  if (!p) return;
  const before = snap();
  p.pose = { p: [0, 0, 0], q: [0, 0, 0, 1] };
  viewer.setPose(id, p.pose);
  const b = viewer.partBox(id);
  if (b && !b.isEmpty()) { p.pose = { p: [-Math.round(b.min.x * 1000) / 1000, -Math.round(b.min.y * 1000) / 1000, -Math.round(b.min.z * 1000) / 1000], q: [0, 0, 0, 1] }; viewer.setPose(id, p.pose); }
  pushUndo(before);
  afterChange();
  viewer.fit();
  toast(`„${p.name}“ zum Nullpunkt geholt und gerade ausgerichtet.${doc.constraints.some((c) => !c.suppressed && (c.a.part === id || c.b.part === id)) ? " Abhängigkeiten ziehen es ggf. wieder an ihren Platz." : ""}`);
}

$("asm-explode").addEventListener("input", () => { explode = Number(($("asm-explode") as HTMLInputElement).value) / 100; viewer.setExplode(explode); });
$("asm-fit").addEventListener("click", () => viewer.fit());
$("asm-v-iso").addEventListener("click", () => viewer.fit([-1, -1.2, 0.9]));
$("asm-v-front").addEventListener("click", () => viewer.fit([0, -1, 0]));
$("asm-v-top").addEventListener("click", () => viewer.fit([0, 0, 1]));
$("asm-v-right").addEventListener("click", () => viewer.fit([1, 0, 0]));
$("asm-browser-toggle").addEventListener("click", () => { const on = document.body.classList.toggle("browser-hidden"); $("asm-browser-toggle").setAttribute("aria-pressed", String(!on)); });
setupPanelToggle($("asm-panel-toggle") as HTMLButtonElement);

// STEP-Dateien in die Ansicht ziehen
host.addEventListener("dragover", (e) => { if (e.dataTransfer?.types.includes("Files")) { e.preventDefault(); $("asm-drop").hidden = false; } });
host.addEventListener("dragleave", (e) => { if (e.target === host || e.target === $("asm-drop")) $("asm-drop").hidden = true; });
host.addEventListener("drop", (e) => { e.preventDefault(); $("asm-drop").hidden = true; const fs = [...(e.dataTransfer?.files ?? [])]; if (fs.length) void loadStepFiles(fs); });

window.addEventListener("keydown", (e) => {
  const t = e.target as HTMLElement;
  if (t.closest("input, textarea, select, dialog")) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); void exportAs("json"); return; }
  if (e.key === "Escape" && measureOn) { setMeasureMode(false); return; }
  if (e.key.toLowerCase() === "m" && !e.ctrlKey && !e.metaKey && !e.altKey) { setMeasureMode(!measureOn); return; }
  if (e.key === "Escape" && viewer.dragMode !== "none") { setDrag("none"); return; }
  if (e.key === "Escape") { picks = []; selCon = null; selPart = null; if (pendingType) setPending(null); updateMarks(); render(); return; }
  if (e.key === "Delete") { if (selCon) deleteConstraint(selCon); else if (selPart) deletePart(selPart); return; }
  if (e.key === "0") viewer.fit();
});

/* ---------- Gemeinsam bearbeiten (Live-Raum) ---------- */
const liveBtn = $("asm-live");
liveBtn.hidden = !liveOn();
if (liveOn()) live = setupLiveAsm({
  doc: () => doc, show: showDoc, button: liveBtn, toast,
  download: (name, text) => download(name, new Blob([text], { type: "application/json" })),
  ensureGeom, hasGeom: (k) => geoms.has(k),
  beside: (base, d, added) => {
    const box = (list: AsmPart[]) => { const b = new THREE.Box3(); for (const p of list) { const g = geoms.get(p.geom); if (g) b.union(new THREE.Box3(new THREE.Vector3(...g.bbox[0]), new THREE.Vector3(...g.bbox[1])).applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p.pose.p), new THREE.Quaternion(...p.pose.q), new THREE.Vector3(1, 1, 1)))); } return b; };
    const old = box(base.parts), fresh = d.parts.filter((p) => added.includes(p.id));
    if (!old.isEmpty() && fresh.length) shiftBeside(old, box(fresh), fresh);
  },
  saveOwn: () => { clearTimeout(saveTimer); if (ownLoaded) idbPut(serialize(doc)).catch(() => {}); },
  fit: () => viewer.fit(),
  stopWork: () => { dragInfo = null; if (viewer.dragMode !== "none") setDrag("none"); if (pendingType) setPending(null); picks = []; mPicks = []; updateMarks(); },
  dragged: () => dragInfo?.part ?? null,
  takeUndo: () => { const u = [[...undoStack], [...redoStack]]; undoStack.length = 0; redoStack.length = 0; return u; },
  putUndo: (u) => { undoStack.length = 0; redoStack.length = 0; if (u) { const [a, b] = u as [string[], string[]]; undoStack.push(...a); redoStack.push(...b); } },
  people: () => {
    const on = document.body.classList.contains("live-on");
    viewer.setBackground(!on ? 0x1d2126 : document.body.classList.contains("live-operator") ? 0x2a1d1e : 0x1b2821);
    renderTree();
  },
  take: (old, next) => { doc = old; const before = snap(); doc = next; pushUndo(before); afterChange(); },
});

/* ---------- Start ---------- */
render();
idbGet().then(async (s) => {
  if (!s) { viewer.fit(); return; }
  try { const d = parse(s); if (live?.keepOwn(d)) return; if (d.parts.length) await loadDoc(d, "Letzte Baugruppe wird geladen …"); else viewer.fit(); } catch { viewer.fit(); }
}).catch(() => viewer.fit()).finally(() => { ownLoaded = true; markRestored(); });

/* ---------- Test-Zugang (nur Lesen und Bedienen wie per Maus) ---------- */
(window as unknown as { __asm: unknown }).__asm = {
  get doc() { return doc; }, get live() { return live; }, undo, redo, get picks() { return picks; }, get problems() { return problems; }, get failed() { return [...failed]; }, get dof() { return Object.fromEntries(dof); },
  get collisions() { return collisions; }, get dragMode() { return viewer.dragMode; }, gizmoTip: (i: 0 | 1 | 2) => viewer.gizmoTip(i), recall: (id: string) => recallPart(id), get measureOn() { return measureOn; }, get mPicks() { return mPicks; }, measure: (refs: Ref[]) => measure(ctx(), refs), get undoDepth() { return undoStack.length; }, get busy() { return busyCount > 0 || client.busy || viewer.pivot.animating; },
  geom: (k: string) => geoms.get(k), viewer, loadDemo, addConstraint, insertStd, openAuto, checkCollisions, exportAs, bomRows, bomCsv,
  pick: (ref: Ref) => viewer.onClick(ref, ref.part, new PointerEvent("pointerup")),
  clear: () => { picks = []; selPart = null; selCon = null; updateMarks(); render(); },
  selectPart: (id: string) => { selPart = id; picks = []; selCon = null; updateMarks(); render(); },
  selectCon: (id: string) => { selCon = id; selPart = null; picks = []; updateMarks(); render(); },
  /** Fläche oder Kante eines Teils nach Eigenschaften finden (für Tests) */
  find: (partName: string, kind: "face" | "edge", pred: string): Ref | null => {
    const p = doc.parts.find((x) => x.name === partName); const g = p && geoms.get(p.geom);
    if (!p || !g) return null;
    const fn = new Function("t", "return " + pred) as (t: unknown) => boolean;
    const list = kind === "face" ? g.faces : g.edges;
    const t = (list as { id: number }[]).find((x) => fn(x));
    return t ? { part: p.id, kind, id: t.id } : null;
  },
  world: (ref: Ref) => worldGeo(ctx(), ref), label: (ref: Ref) => refLabel(ctx(), ref), topoLabel,
  setPose: (id: string, pose: Pose) => { const p = partById(id); if (p) { p.pose = pose; afterChange(); } },
};
void ([] as unknown as Ref[]);