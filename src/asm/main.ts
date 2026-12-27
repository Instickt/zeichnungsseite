import "../pruefen";
import "../dragPopups";
import "../ribbonFit";
/**
 * Bereich „Baugruppen“ – Einstieg.
 * STEP-Teile laden (nur lokal), mit Abhängigkeiten ausrichten, bewegen, Normteile einsetzen,
 * Schrauben automatisch setzen, Kollisionen prüfen, Stückliste und Export.
 * Baum, Drehen, Abstände, Ersetzen, Explosion und Stückliste stehen in eigenen Dateien (…Ui.ts) und greifen über `app` zu.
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
import { AUTOSAVE_DB, CTYPE, mergeAsm, PART_COLORS, STD_COLOR, emptyDoc, ensureFixed, fileName, groupChain, isLocked, parse, rigidOf, serialize, sortedSteps, uid, type AsmDoc, type AsmPart, type Constraint, type CType, type Ref } from "./model";
import { allowedTypes, angleBetween, freedoms, innerCon, movingPartFor, refLabel, snapPose, solve, solveWithDiagnosis, topoLabel, topoOf, unitsOf, worldGeo, type Ctx, type Freedom, type Problem } from "./solver";
import { placements, stdFaces, worldHoles } from "./holes";
import { DATA, FINISHES, GRADES, KIND_INFO, classifyHole, classifyHoleAll, isStainless, lengthsOf, matchGrade, nutHeight, sizesOf, stdExec, stdKey, stdName, stdNorm, washerHeight, type Size, type StdKind, type StdSpec } from "./normteile";
import type { PartGeom } from "./topo";
import { measure } from "./measure";
import { writeSTL } from "../cad/mesh";
import { QI, add as vadd, cross, fmt, len, qconj, qmul, rot, sub, tdir, tp, type Pose, type Q, type V3 } from "./vec";
import { Pop, type App } from "./app";
import { setupTree } from "./treeUi";
import { setupRotate } from "./rotateUi";
import { setupClear } from "./clearUi";
import { setupReplace } from "./replaceUi";
import { setupAuto, type AutoChoice } from "./autoUi";
import { setupBom } from "./bomUi";
import { setupExplode } from "./explodeUi";
import { stepOffsets, stepPaths } from "./explode";
import { assemblyPdf, mountPdf } from "./pdf";
import { bomCsv, centroid, kg, massOf, totalMass } from "./bom";
import { CMD_HELP_ASM } from "./cmdHelp";
import { areaClips } from "../videos/videos";
import { setupSaveReminder } from "../saveReminder";
import { liveOn } from "../live/config";
import { setupLiveAsm, type LiveAsm } from "./live";
import "../mobile/shell";
import { countVisit } from "../live/visits";
import { onSave } from "../fresh";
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
let dof = new Map<string, Freedom>();
let collisions: { a: string; b: string; volume: number; expected: boolean }[] | null = null;
/** im Baum mehrfach gewählte Teile */
const marked = new Set<string>();
/** isolierte Teile (nur Ansicht, wird nicht gespeichert) */
let isolated: Set<string> | null = null;
/** Anzeige der Prüf-Fenster: Maßlinie und eingefärbte Teile */
let probe: { a: V3; b: V3; text: string } | null = null;
let probeTint: Map<string, string> | null = null;
let autoMarks: Mark[] = [];
const undoStack: string[] = [], redoStack: string[] = [];
let live: LiveAsm | null = null;
const session = { dragged: false, exported: false };
let guideOpen = true;

const host = $("asm-host");
const viewer = new AsmViewer(host);
mouseHint(host, "asm-mousehint");
/** Sicht des Lösers: gesperrte Teile stehen fest, starre Unterbaugruppen sind ein Körper */
function ctx(): Ctx {
  const parts = doc.parts.map((p) => (!p.fixed && isLocked(doc, p) ? { ...p, fixed: true } : p));
  const body = doc.groups.some((g) => g.rigid) ? new Map(doc.parts.map((p) => [p.id, rigidOf(doc, p)])) : null;
  return { parts, geom: (k) => geoms.get(k), body: body ? (id) => body.get(id) ?? null : undefined };
}
/** wirksame Abhängigkeiten: nicht aus, nicht gescheitert, nicht innerhalb einer starren Unterbaugruppe */
const activeCons = (): Constraint[] => { const c = ctx(); return doc.constraints.filter((x) => !x.suppressed && !failed.has(x.id) && !innerCon(c, x)); };
const visible = (p: AsmPart): boolean => !p.hidden && !groupChain(doc, p.group).some((g) => g.hidden) && (!isolated || isolated.has(p.id));
/** Teile, die sich mit diesem zusammen bewegen (einzeln oder ganze starre Unterbaugruppe) */
const unitOf = (id: string): AsmPart[] => unitsOf(ctx()).find((u) => u.some((p) => p.id === id)) ?? [];
const unitFixed = (id: string): boolean => unitOf(id).some((p) => p.fixed);
/** Teil auf eine neue Lage setzen; eine starre Unterbaugruppe geht mit */
function moveTo(id: string, to: Pose): void {
  const from = partById(id)!.pose, dq = qmul(to.q, qconj(from.q));
  for (const u of unitOf(id)) { const p = partById(u.id)!; p.pose = u.id === id ? to : { q: qmul(dq, p.pose.q), p: vadd(rot(dq, sub(p.pose.p, from.p)), to.p) }; }
}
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

/** gleiche STEP-Datei noch einmal: dieselbe Geometrie benutzen, damit die Stückliste richtig zählt (Datum im Kopf zählt nicht) */
const stepBody = (t: string) => t.slice(Math.max(0, t.indexOf("ENDSEC")));
async function stepKeys(name: string, text: string): Promise<string[]> {
  const body = stepBody(text), hit = Object.keys(doc.files).find((k) => stepBody(doc.files[k].text) === body), known = hit ? [...geoms.keys()].filter((k) => k.split("#")[0] === hit) : [];
  if (known.length) return known;
  const key = hit ?? uid("file:");
  doc.files[key] ??= { name, text };
  let keys: string[];
  try { keys = await importFile(key); } catch (e) { if (!hit) delete doc.files[key]; throw e; }
  // im gemeinsamen Raum kann inzwischen ein neuer Stand gekommen sein
  doc.files[key] ??= { name, text };
  return keys;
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
      const before = snap();
      let keys: string[];
      try { keys = await stepKeys(f.name, text); } catch (e) { toast(`„${f.name}“ konnte nicht gelesen werden: ${(e as Error).message}`, true); continue; }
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
      const keys = await stepKeys(`${p.name}.step`, p.text);
      addPartFromGeom(keys[0], p.name, `${p.name}.step`);
    }
    pushUndo(before);
    afterChange();
    viewer.fit();
    toast("Beispiel geladen: Grundplatte (fixiert), Winkel und Lasche.");
  });
}

/* ---------- Rückgängig ---------- */
const snap = () => JSON.stringify({ title: doc.title, parts: doc.parts, constraints: doc.constraints, groups: doc.groups, items: doc.items, steps: doc.steps, r: live?.mark ?? 0 });
function pushUndo(before: string): void { undoStack.push(before); if (undoStack.length > 80) undoStack.shift(); redoStack.length = 0; }
function restore(s: string): void {
  const raw = JSON.parse(s), o = live?.session ? live.rebase({ ...doc, title: raw.title, parts: raw.parts, constraints: raw.constraints, groups: raw.groups, items: raw.items, steps: raw.steps }, raw.r ?? 0) : raw;
  doc.title = o.title; doc.parts = o.parts; doc.constraints = o.constraints; doc.groups = o.groups; doc.items = o.items; doc.steps = o.steps;
  picks = []; selCon = null; if (selPart && !partById(selPart)) selPart = null;
  afterChange(false);
}
/** laufende Vorschau (Drehen, Freigang) beenden, damit sie nicht mit gespeichert wird */
function endPreview(): void { rotate.cancel(); if (clear.motionOpen) Pop.closeAny(); }
function undo(): void { endPreview(); const s = undoStack.pop(); if (!s) { toast("Nichts zum Rückgängigmachen."); return; } redoStack.push(snap()); restore(s); }
function redo(): void { endPreview(); const s = redoStack.pop(); if (!s) return; undoStack.push(snap()); restore(s); }
function change(fn: () => void): void { endPreview(); const before = snap(); fn(); pushUndo(before); afterChange(); }

/* ---------- Lösen ---------- */
function resolveAll(move = true): void {
  // im gemeinsamen Raum: Teile, deren Datei noch unterwegs ist, bleiben beim Lösen außen vor
  const cons = live?.session ? doc.constraints.filter((x) => [x.a, x.b].every((r) => { const p = partById(r.part); return !!p && geoms.has(p.geom); })) : doc.constraints;
  problems = []; failed = new Set();
  if (!cons.length) { dof = freedoms(ctx(), []); return; }
  const run = (c: Ctx, list: Constraint[]) => {
    if (!list.length) return;
    const r = solveWithDiagnosis(c, list);
    if (move) for (const [id, pose] of r.result.poses) { const p = partById(id); if (p && !p.fixed && !isLocked(doc, p)) p.pose = pose; }
    problems.push(...r.problems); for (const id of r.failed) failed.add(id);
  };
  // erst innerhalb jeder starren Unterbaugruppe, dann die Unterbaugruppen als Ganzes
  const c = ctx(), inner = cons.filter((x) => innerCon(c, x));
  for (const g of new Set(inner.map((x) => c.body!(x.a.part)!))) {
    const parts = c.parts.filter((p) => c.body!(p.id) === g);
    run({ parts: parts.some((p) => p.fixed) ? parts : parts.map((p, i) => (i ? p : { ...p, fixed: true })), geom: c.geom }, inner.filter((x) => c.body!(x.a.part) === g));
  }
  const outer = cons.filter((x) => !inner.includes(x));
  run(ctx(), outer);
  dof = freedoms(ctx(), outer.filter((x) => !failed.has(x.id)));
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
  for (const id of marked) if (!partById(id)) marked.delete(id);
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
    viewer.setLook(p.id, p.color, !visible(p));
  }
  viewer.axial.clear();
  for (const p of doc.parts) if (p.std) viewer.axial.set(p.id, (KIND_INFO[p.std.kind].type === "washer" ? 25 : 55) + 6 * DATA[p.std.size].d);
  ex.apply();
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
  viewer.setMeasure(measureOn && mPicks.length === 2 ? measure(ctx(), mPicks).line : probe);
  viewer.partTint.clear();
  if (selPart && !picks.length) viewer.partTint.set(selPart, "#5aa6ff");
  for (const id of marked) viewer.partTint.set(id, "#5aa6ff");
  for (const c of collisions ?? []) if (!c.expected) { viewer.partTint.set(c.a, "#ff5b4f"); viewer.partTint.set(c.b, "#ff5b4f"); }
  // gelb: neu oder geändert in der Vorschau
  for (const id of live?.marked ?? []) if (!viewer.partTint.has(id)) viewer.partTint.set(id, "#ffd166");
  for (const [id, c] of probeTint ?? []) viewer.partTint.set(id, c);
  viewer.setMarks([...m, ...autoMarks]);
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
    if (mv && !activeCons().some((o) => unitOf(mv).some((u) => o.a.part === u.id || o.b.part === u.id))) {
      const p = snapPose(ctx(), c, mv);
      if (p) moveTo(mv, p);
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
/** Teile entfernen; ihre STEP-Dateien bleiben für „Rückgängig“ im Speicher und fallen erst beim Speichern weg */
function removeParts(ids: string[]): void {
  const list = ids.map(partById).filter((p): p is AsmPart => !!p), locked = list.filter((p) => isLocked(doc, p)), out = list.filter((p) => !locked.includes(p));
  if (!out.length) { if (locked.length) toast(`„${locked[0].name}“ ist gesperrt. Zum Entfernen erst entsperren.`, true); return; }
  const gone = new Set(out.map((p) => p.id)), hadFixed = out.some((p) => p.fixed);
  change(() => {
    const full = new Set(doc.groups.filter((g) => doc.parts.some((p) => groupChain(doc, p.group).includes(g))).map((g) => g.id));
    doc.parts = doc.parts.filter((x) => !gone.has(x.id));
    doc.constraints = doc.constraints.filter((c) => !gone.has(c.a.part) && !gone.has(c.b.part));
    // Unterbaugruppen, die dadurch leer geworden sind
    doc.groups = doc.groups.filter((g) => !full.has(g.id) || doc.parts.some((p) => groupChain(doc, p.group).includes(g)));
    ex.prune();
    if (selPart && gone.has(selPart)) selPart = null;
    for (const id of gone) marked.delete(id);
    picks = picks.filter((r) => !gone.has(r.part));
  });
  toast(`${out.length === 1 ? `„${out[0].name}“` : `${out.length} Teile`} entfernt${locked.length ? `, ${locked.length} gesperrte bleiben` : ""}${hadFixed && doc.parts.length ? ` – jetzt ist „${doc.parts.find((x) => x.fixed)?.name}“ fixiert` : ""}.`);
}
const deletePart = (id: string): void => removeParts([id]);
function setFixed(id: string, on: boolean): void {
  const p = partById(id);
  if (!p) return;
  if (!on && doc.parts.filter((x) => x.fixed).length <= 1) { toast("Mindestens ein Teil muss fixiert bleiben – fixiere zuerst ein anderes Teil.", true); render(); return; }
  change(() => { p.fixed = on; });
}

/* ---------- Fenster und Baum (eigene Dateien) ---------- */
const app: App = {
  get doc() { return doc; }, host, viewer, client, geoms, ctx, cons: activeCons, dof: (id) => dof.get(id), part: partById, change,
  begin: () => { const before = snap(); return () => { pushUndo(before); session.dragged = true; afterChange(); }; },
  visible, fixed: (p) => p.fixed || isLocked(doc, p),
  get selected() { return selPart; }, marked, select: (id) => selectPart(id), render: () => { updateMarks(); render(); },
  setPoses: (m) => { for (const [id, pose] of m) { const p = partById(id); if (p) { p.pose = pose; viewer.setPose(id, pose); } } updateMarks(); },
  setProbe: (line, tint) => { probe = line; probeTint = tint ?? null; updateMarks(); },
  uncover: (ids) => {
    const pad = viewer.pad(), W = host.clientWidth, H = host.clientHeight;
    const list = (ids ?? doc.parts.filter(visible).map((p) => p.id)).map((id) => viewer.centerOf(id)).filter((c): c is V3 => !!c);
    const r = host.getBoundingClientRect(), covered = (c: V3) => { const s = viewer.screenOf(c), x = s.x - r.left, y = s.y - r.top; const m = ids && W > 200 ? 80 : 20; return x < pad.left + m || x > W - pad.right - m || y < m || y > H - pad.bottom - m; };
    if (list.some(covered)) viewer.fit();
  },
  ensureGeom, stdGeom, toast, busy, download,
};
/** Rand, den ein offenes Fenster gerade verdeckt: links (PC), rechts (Schrauben) oder unten (Handy) */
viewer.pad = () => {
  const el = Pop.any?.el ?? (auto.isOpen ? $("asm-auto-dialog") : document.querySelector<HTMLElement>("html.m #asm-tree.m-sheet-open")), h0 = host.getBoundingClientRect(), r = el?.getBoundingClientRect(), out = { left: 0, right: 0, bottom: 0 };
  if (!r?.width) return out;
  if (r.width > h0.width * 0.6) out.bottom = Math.max(0, h0.bottom - r.top);
  else if (r.left - h0.left < h0.right - r.right) out.left = Math.max(0, r.right - h0.left);
  else out.right = Math.max(0, h0.right - r.left);
  return out;
};
/* Fenster wächst (Schrauben-Liste) oder der Baum geht am Handy auf: Verdecktes wieder ins freie Bild holen */
Pop.closed = () => viewer.request();
const reveal = () => { if (doc.parts.length) app.uncover(); };
new ResizeObserver(reveal).observe($("asm-auto-dialog"));
if (document.documentElement.classList.contains("m")) new MutationObserver(() => { if ($("asm-tree").classList.contains("m-sheet-open")) setTimeout(reveal, 320); else viewer.request(); }).observe($("asm-tree"), { attributes: true, attributeFilter: ["class"] });
function isolate(ids: string[] | null): void { isolated = ids ? new Set(ids) : null; syncViewer(); render(); if (ids) viewer.fit(undefined, new Set(ids)); }
const bom = setupBom(app, () => { session.exported = true; render(); toast("Gespeichert."); });
const rotate = setupRotate(app, () => viewer.dragMode === "rotate", () => setDrag("none"));
const clear = setupClear(app);
const replace = setupReplace(app, async (f) => {
  const text = await f.text();
  if (!/ISO-10303-21/.test(text.slice(0, 2000))) { toast(`„${f.name}“ ist keine STEP-Datei.`, true); return null; }
  try {
    const keys = await busy("STEP wird gelesen …", () => stepKeys(f.name, text));
    if (keys.length > 1) toast(`„${f.name}“ enthält ${keys.length} Körper – benutzt wird der erste.`);
    return { key: keys[0], name: f.name.replace(/\.(step|stp)$/i, ""), file: f.name };
  } catch (e) { toast(`„${f.name}“ konnte nicht gelesen werden: ${(e as Error).message}`, true); return null; }
});
const auto = setupAuto(app, insertScrews, (m) => { autoMarks = m; updateMarks(); });
const ex = setupExplode(app, () => bom.posOf(), $("asm-explode") as HTMLInputElement, () => exportMount());
const tree = setupTree(app, {
  dofText, dofLong, remove: removeParts, recall: (id) => recallPart(id), setFixed, replace: (id) => replace.open(id), info: (id) => bom.openInfo(id),
  focus: (ids) => viewer.fit(undefined, new Set(ids)), uniqueName, isolated: () => isolated, isolate,
});

/* ---------- Klicks in der Ansicht ---------- */
viewer.onClick = (ref, part, ev) => {
  collisionsSeen();
  const hit = ref?.part ?? part;
  if (auto.isOpen || clear.motionOpen) return; // Bild dient hier nur zum Ansehen
  if (tree.multi || ex.isOpen || (hit && (ev.ctrlKey || ev.metaKey))) { if (hit) tree.toggleMark([hit]); else if (ex.isOpen) { marked.clear(); render(); } updateMarks(); return; }
  if (marked.size) marked.clear();
  if (Pop.any) { if (hit) selectPart(hit); else if (viewer.dragMode !== "none") { selectPart(null); setDrag("none"); } return; } // Fenster offen: ganze Teile wählen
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
viewer.canDrag = (id) => { const p = partById(id); return !!p && !unitFixed(id) && !ex.on && !auto.isOpen && !clear.motionOpen && !live?.readOnly; };
let dragBefore = "";
let dragInfo: { part: string; grab: V3; base: Map<string, Pose> } | null = null;
viewer.onDragStart = (id, grab) => { dragBefore = snap(); dragInfo = { part: id, grab, base: new Map(unitOf(id).map((u) => [u.id, u.pose])) }; };
const put = (m: Map<string, Pose>) => { for (const [pid, pose] of m) { const p = partById(pid); if (p && !p.fixed && !isLocked(doc, p)) { p.pose = pose; viewer.setPose(pid, pose); } } };
viewer.onDrag = (id, target) => {
  if (!dragInfo) return;
  const cons = activeCons();
  if (viewer.dragMode === "axis") {
    // auf Achse: reine Verschiebung (keine Drehung), Abhängigkeiten danach erfüllen
    const d = sub(target, tp(dragInfo.base.get(id)!, dragInfo.grab)), ids = new Set(dragInfo.base.keys());
    put(new Map([...dragInfo.base].map(([k, b]) => [k, { q: b.q, p: vadd(b.p, d) }])));
    if (cons.some((c) => ids.has(c.a.part) || ids.has(c.b.part))) put(solve(ctx(), cons, { maxIter: 25 }).poses);
    updateMarks();
    return;
  }
  const r1 = solve(ctx(), cons, { extra: { part: id, grab: dragInfo.grab, target, w: 0.02 }, maxIter: 25 });
  put((cons.length ? solve(ctx(), cons, { start: r1.poses, maxIter: 25 }) : r1).poses);
  updateMarks();
};
viewer.onDragEnd = () => { pushUndo(dragBefore); dragInfo = null; session.dragged = true; afterChange(); };
/* ---------- Seitenleisten ---------- */
function render(): void { renderTree(); renderPanel(); renderBanner(); renderPickbar(); renderStatus(); updatePivot(); syncRecall(); syncButtons(); rotate.sync(); bom.refresh(); }
function selectPart(id: string | null): void { selPart = id; selCon = null; picks = []; updateMarks(); render(); }
/** Menüband „Zurückholen“: nur mit ausgewähltem Teil */
const recallBtn = document.getElementById("asm-recall") as HTMLButtonElement | null;
recallBtn?.addEventListener("click", () => { if (selPart) recallPart(selPart); });
function syncRecall(): void {
  if (!recallBtn) return;
  const on = !!(selPart && partById(selPart));
  recallBtn.disabled = !on;
  recallBtn.title = on ? "Zurückholen: das ausgewählte Teil zum Nullpunkt holen und gerade ausrichten" : "Zurückholen: erst ein Teil antippen, dann holt dieser Knopf es zum Nullpunkt";
}
/** Knöpfe im Register „Montage“, die ein gewähltes Teil brauchen */
function syncButtons(): void {
  const one = !!(selPart && partById(selPart)), some = one || marked.size > 0;
  for (const [id, on] of [["asm-replace", one], ["asm-instance", one], ["asm-motion", one], ["asm-group", some], ["asm-isolate", some || !!isolated]] as const) ($(id) as HTMLButtonElement).disabled = !on;
  $("asm-isolate").setAttribute("aria-pressed", String(!!isolated));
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
  if (isLocked(doc, p)) return { text: "fest", cls: "fixed" };
  const unit = unitOf(p.id);
  if (unit.some((u) => u.fixed)) return { text: "fest", cls: "fixed" };
  const cons = activeCons();
  if (!cons.some((c) => unit.some((u) => u.id === c.a.part || u.id === c.b.part))) return { text: "frei", cls: "free" };
  const d = dof.get(p.id);
  if (!d) return { text: "", cls: "" };
  if (d.dof === 0) return { text: "bestimmt", cls: "ok" };
  if (p.std && d.dof === 1 && d.turn === 1) return { text: "bestimmt*", cls: "ok" };
  return { text: `${d.dof} frei`, cls: "part" };
}
function dofLong(p: AsmPart): string {
  if (p.fixed) return "Fixiert: bleibt immer an seinem Platz. Alle anderen Teile richten sich danach.";
  const t = dofText(p);
  if (t.cls === "fixed") return isLocked(doc, p) ? "Gesperrt: bleibt stehen und ist vor Änderungen geschützt, bis du es entsperrst." : "Hängt starr an einem festen Teil derselben Unterbaugruppe.";
  if (t.cls === "free") return "Noch ohne Abhängigkeit: lässt sich frei verschieben und drehen (6 Freiheitsgrade).";
  const d = dof.get(p.id);
  // Baum kann schon gezeichnet werden, während die Baugruppe noch lädt (z. B. wenn sich ein Raum meldet)
  if (!d) return "Wird noch berechnet.";
  if (d.dof === 0) return "Voll bestimmt: Die Abhängigkeiten legen die Lage eindeutig fest.";
  if (p.std && d.dof === 1 && d.turn === 1) return "Bestimmt bis auf das Drehen um die eigene Achse – bei Schrauben, Scheiben und Muttern normal.";
  const parts: string[] = [];
  if (d.move) parts.push(`${d.move}× verschieben`);
  if (d.turn) parts.push(`${d.turn}× drehen`);
  return `Noch ${d.dof} Freiheitsgrad${d.dof === 1 ? "" : "e"} offen (${parts.join(", ")}). Ziehen zeigt, wie es sich bewegen kann.`;
}

function renderTree(): void {
  const t = $("asm-tree");
  if (tree.editing) return;
  const scroll = t.scrollTop;
  t.replaceChildren();
  // im Raum: Teilnehmer oben (am Handy über das Personen-Symbol), sonst „Meine Räume“
  if (live?.people.childElementCount && !(live.session && document.documentElement.classList.contains("m"))) t.append(live.people);
  tree.render(t);
  const sec = (title: string, n: number, id: string) => { const s = h("section", { class: "asm-tree-sec", id }); s.append(h("h3", { text: `${title} (${n})` })); t.append(s); return s; };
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
  if (step === "screws") { const a = h("button", { type: "button", class: "primary", id: "asm-g-auto", text: "Schrauben automatisch setzen" }); a.addEventListener("click", () => auto.open()); extra.push(a); }
  const el = guidePanel({ id: "asm-guide", steps: liveOn() ? STEPS_ASM : STEPS_ASM.filter((x) => x.id !== "live"), current: step, open: guideOpen, extra, before: areaClips("baugruppe"), onToggle: () => { guideOpen = !guideOpen; renderPanel(); } });
  guideCache = { key, el };
  return el;
}

/* ---------- „So geht's“ zu den Knöpfen oben ---------- */
let cmdHelp: string | null = null;
function cmdHelpSection(): HTMLElement | null {
  const ch = cmdHelp ? CMD_HELP_ASM[cmdHelp] : null;
  if (!ch) return null;
  const x = h("button", { type: "button", class: "w3-cmdhelp-x", id: "asm-cmdhelp-close", text: "×", title: "Hinweis ausblenden", "aria-label": "Hinweis ausblenden" });
  x.addEventListener("click", () => { cmdHelp = null; renderPanel(); });
  const fig = h("div", { class: "pl-help-figure" });
  fig.innerHTML = ch.svg();
  return h("section", { class: "panel-section w3-cmdhelp", id: "asm-cmdhelp", "data-cmd": ch.id },
    h("div", { class: "w3-cmdhelp-head" }, h("h2", { text: `So geht’s: ${ch.title}` }), x), fig,
    h("p", { class: "pl-guide-text", text: ch.text }),
    h("p", { class: "pl-guide-why" }, h("strong", { text: "Warum? " }), ch.why),
    h("p", { class: "pl-guide-imp" }, h("strong", { text: "Wichtig: " }), ch.important));
}
for (const b of document.querySelectorAll<HTMLButtonElement>(".bkb-bar button.rb")) b.addEventListener("click", () => {
  const id = b.dataset.mate ?? b.dataset.drag ?? b.id;
  if (!CMD_HELP_ASM[id]) return;
  cmdHelp = id; renderPanel(); $("asm-panel").scrollTop = 0;
}, true);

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
  const ch = cmdHelpSection();
  if (ch) panel.append(ch);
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
    moveTo(p.id, { p: [piv[0] + v.x, piv[1] + v.y, piv[2] + v.z], q: qmul([q.x, q.y, q.z, q.w], p.pose.q) });
  });
  toast(`„${p.name}“ umgedreht.`);
}
function partSection(p: AsmPart): HTMLElement {
  const s = h("section", { class: "panel-section", id: "asm-part-props" }, h("h2", { text: p.std ? "Normteil" : "Teil" }));
  const name = h("input", { type: "text", id: "asm-part-name", value: p.name, maxlength: "120" }) as HTMLInputElement;
  name.disabled = isLocked(doc, p);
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
  if (p.std) { add("Norm", stdNorm(p.std)); add("Benennung", KIND_INFO[p.std.kind].name); if (stdExec(p.std)) add("Ausführung", stdExec(p.std)); add("Darstellung", "vereinfacht, ohne Gewinde"); }
  else if (p.file) add("Datei", p.file);
  if (g) {
    add("Abmessungen", `${fmt(g.bbox[1][0] - g.bbox[0][0])} × ${fmt(g.bbox[1][1] - g.bbox[0][1])} × ${fmt(g.bbox[1][2] - g.bbox[0][2])} mm`);
    const m = massOf(doc, p, (k) => geoms.get(k)), c = tp(p.pose, centroid(g)), n = doc.parts.filter((x) => x.geom === p.geom).length;
    add("Volumen", `${fmt(g.volume / 1000, 2)} cm³ (berechnet)`);
    add("Werkstoff", m.material || "nicht angegeben");
    add("Masse", m.mass === null ? "– (Dichte fehlt)" : `${kg(m.mass)} (${m.src})`);
    add("Schwerpunkt", `X ${fmt(c[0], 1)} · Y ${fmt(c[1], 1)} · Z ${fmt(c[2], 1)} mm (berechnet)`);
    if (n > 1) add("Instanzen", `${n}× in der Baugruppe`);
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
  const info2 = h("button", { type: "button", id: "asm-part-info", text: "Stücklisten-Angaben …" });
  info2.addEventListener("click", () => bom.openInfo(p.id));
  const del = h("button", { type: "button", class: "danger", id: "asm-part-del", text: "Aus Baugruppe entfernen" });
  del.addEventListener("click", () => deletePart(p.id));
  const rc = h("button", { type: "button", id: "asm-part-recall", class: "primary", text: "Zurückholen (zum Nullpunkt)" });
  rc.addEventListener("click", () => recallPart(p.id));
  s.append(h("div", { class: "asm-btns" }, rc), h("p", { class: "help", text: "Weit weggeflogen? „Zurückholen“ setzt das Teil an den Nullpunkt und richtet es gerade aus. Auch links in der Teileliste über das Fadenkreuz-Symbol." }));
  s.append(h("div", { class: "asm-btns" }, info2, hide, del));
  s.append(h("p", { class: "help", text: "Form und Maße des Teils lassen sich hier nicht ändern – dafür das Teil im 3D-CAD bearbeiten und neu laden." }));
  return s;
}
function overviewSection(): HTMLElement {
  const s = h("section", { class: "panel-section", id: "asm-overview" }, h("h2", { text: "Baugruppe" }));
  const title = h("input", { type: "text", id: "asm-title", value: doc.title, maxlength: "120" }) as HTMLInputElement;
  title.addEventListener("change", () => { const v = title.value.trim(); if (v) change(() => { doc.title = v; }); });
  s.append(h("label", { class: "field" }, h("span", { text: "Name der Baugruppe" }), title));
  const open = doc.parts.filter((p) => dofText(p).cls === "part" || dofText(p).cls === "free").length;
  const mass = totalMass(doc, (k) => geoms.get(k));
  s.append(h("dl", { class: "asm-info" },
    h("dt", { text: "Teile" }), h("dd", { text: String(doc.parts.filter((p) => !p.std).length) }),
    h("dt", { text: "Normteile" }), h("dd", { text: String(doc.parts.filter((p) => p.std).length) }),
    h("dt", { text: "Abhängigkeiten" }), h("dd", { text: String(doc.constraints.length) }),
    h("dt", { text: "noch beweglich" }), h("dd", { text: open ? `${open} Teil${open === 1 ? "" : "e"}` : "keins" }),
    ...(mass.mass ? [h("dt", { text: "Masse" }), h("dd", { id: "asm-mass", text: `${kg(mass.mass)} (${mass.src}${mass.missing ? `, ${mass.missing} ohne Gewicht` : ""})` })] : []),
    ...(mass.center ? [h("dt", { text: "Schwerpunkt" }), h("dd", { text: `X ${fmt(mass.center[0], 1)} · Y ${fmt(mass.center[1], 1)} · Z ${fmt(mass.center[2], 1)} mm` })] : [])));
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
    const b = h("button", { type: "button", class: "asm-lib-kind", "data-kind": k }, icon(KIND_INFO[k].screw ? "screw" : "disc", 20), h("span", {}, h("b", { text: KIND_INFO[k].short }), h("small", { text: KIND_INFO[k].norm })));
    b.addEventListener("click", () => { libKind = k; openLibRefresh(); });
    kinds.append(b);
  }
  for (const id of ["asm-lib-size", "asm-lib-len", "asm-lib-grade", "asm-lib-finish"]) $(id).onchange = openLibRefresh;
  openLibRefresh();
  ($("asm-lib-dialog") as HTMLDialogElement).showModal();
}
/** Auswahl neu füllen und den bisherigen Wert behalten, wenn es ihn dort noch gibt */
function refill(id: string, list: string[], fallback: string): string {
  const s = $(id) as HTMLSelectElement, old = s.value;
  s.replaceChildren(...list.map((x) => new Option(x, x)));
  s.value = list.includes(old) ? old : list.includes(fallback) ? fallback : list[0];
  return s.value;
}
function libSpec(): StdSpec {
  const v = (id: string) => ($(id) as HTMLSelectElement).value, screw = KIND_INFO[libKind].screw, grade = v("asm-lib-grade");
  return { kind: libKind, size: v("asm-lib-size") as Size, length: screw ? Number(v("asm-lib-len")) : undefined, grade, finish: isStainless(grade) ? undefined : v("asm-lib-finish") };
}
function openLibRefresh(): void {
  for (const b of document.querySelectorAll<HTMLElement>(".asm-lib-kind")) { b.classList.toggle("on", b.dataset.kind === libKind); b.setAttribute("aria-pressed", String(b.dataset.kind === libKind)); }
  const info = KIND_INFO[libKind], s = refill("asm-lib-size", sizesOf(libKind), "M8") as Size, D = DATA[s];
  $("asm-lib-len-wrap").hidden = !info.screw;
  if (info.screw) refill("asm-lib-len", lengthsOf(libKind, s).map(String), "30");
  const grade = refill("asm-lib-grade", GRADES[info.type], matchGrade("8.8", info.type));
  refill("asm-lib-finish", FINISHES, "verzinkt");
  $("asm-lib-finish-wrap").hidden = isStainless(grade);
  const th = `Gewinde ${s} × ${fmt(D.pitch, 2)}`, hex = `Sechskant SW ${fmt(D.s4017)}, Kopfhöhe ${fmt(D.k4017)} mm, ${th}`;
  const dims: Record<StdKind, string> = {
    ISO4762: `Kopf Ø ${fmt(D.dk)} × ${fmt(D.k)} mm, Innensechskant SW ${fmt(D.sw)}, ${th}`,
    ISO4017: hex, ISO4014: hex,
    ISO7380: D.btn ? `Kopf Ø ${fmt(D.btn[0])} × ${fmt(D.btn[1])} mm, Innensechskant SW ${fmt(D.btn[2])}, ${th}` : "",
    ISO10642: `Senkkopf 90°, theoretisch Ø ${fmt(D.csk[0])} × ${fmt(D.csk[1])} mm, Innensechskant SW ${fmt(D.csk[2])}, ${th}`,
    ISO4032: `Schlüsselweite ${fmt(D.sNut)}, Höhe ${fmt(nutHeight(libKind, s))} mm`,
    ISO4035: `Schlüsselweite ${fmt(D.sNut)}, Höhe ${fmt(nutHeight(libKind, s))} mm`,
    DIN985: `Schlüsselweite ${fmt(D.lock[0])}, Höhe ${fmt(nutHeight(libKind, s))} mm`,
    ISO7089: `innen Ø ${fmt(D.d1)}, außen Ø ${fmt(D.d2)}, Dicke ${fmt(washerHeight(libKind, s))} mm`,
    ISO7093: `innen Ø ${fmt(D.d1)}, außen Ø ${fmt(D.big[0])}, Dicke ${fmt(washerHeight(libKind, s))} mm`,
  };
  $("asm-lib-dims").textContent = `${info.name}: ${dims[libKind]}. ${info.text} Passendes Durchgangsloch (ISO 273): fein Ø ${fmt(D.hole[0])} · mittel Ø ${fmt(D.hole[1])} · grob Ø ${fmt(D.hole[2])}.`;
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
async function insertScrews({ joints: sel, kind, washers, opts }: AutoChoice): Promise<void> {
  await busy("Schrauben werden eingesetzt …", async () => {
    const before = snap();
    let n = { screw: 0, washer: 0, nut: 0 };
    for (const j of sel) {
      const pl = placements(j, kind, washers, opts);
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
  const vis = doc.parts.filter(visible);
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
  const isScrew = (p?: AsmPart) => !!p?.std && KIND_INFO[p.std.kind].screw;
  const [scr, other] = isScrew(pa) ? [pa, pb] : isScrew(pb) ? [pb, pa] : [null, null];
  if (!scr || !other || other.std) return false;
  const axis = tdir(scr.pose, [0, 0, 1]);
  return worldHoles(ctx()).some((h0) => h0.part === other.id && classifyHoleAll(2 * h0.r).some((c) => c.type === "core") && len(cross(axis, h0.d)) < 1e-3 && len(cross(sub(h0.p, scr.pose.p), axis)) < 0.1);
}

/* ---------- Stückliste und Export ---------- */
function download(name: string, data: Blob): void {
  const a = h("a", { download: name, href: URL.createObjectURL(data) });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
/** Explosion mit allen gespeicherten Schritten (für die Montageanleitung) */
function explosion(t: number): { off: Map<string, V3>; paths: V3[][] } {
  const st = sortedSteps(doc), paths: V3[][] = [];
  for (const [id, l] of stepPaths(st, t)) { const c = viewer.homeCenter(id), p = partById(id); if (c && p && visible(p)) paths.push(l.map((x) => vadd(c, x))); }
  return { off: stepOffsets(st, t), paths };
}
async function exportMount(): Promise<void> {
  const vis = doc.parts.filter(visible);
  if (!vis.length) { toast("Keine sichtbaren Teile.", true); return; }
  if (!doc.steps.length) { toast("Die Anleitung entsteht aus den Explosionsschritten. Lege sie zuerst an oder lass sie vorschlagen."); ex.open(); return; }
  ex.halt();
  await busy("Montageanleitung wird erstellt …", async () => {
    try { download(`${fileName(doc.title)}-montageanleitung.pdf`, await mountPdf(doc, viewer, vis, bom.total(), bom.posOf(), bom.sum(), explosion)); }
    finally { syncViewer(); }
  });
  session.exported = true; render(); toast("Montageanleitung gespeichert.");
}
async function exportAs(kind: string): Promise<void> {
  const base = fileName(doc.title);
  if (kind === "json") { download(`${base}.baugruppe.json`, new Blob([serialize(doc)], { type: "application/json" })); reminder.saved(); }
  else if (kind === "csv") download(`${base}-stueckliste.csv`, new Blob([bomCsv(bom.total())], { type: "text/csv" }));
  else if (kind === "xlsx") { bom.tree = false; await bom.save("xlsx"); }
  else if (kind === "mount") { await exportMount(); return; }
  else if (kind === "png") { const url = await viewer.toPngLabeled(); const b = await (await fetch(url)).blob(); download(`${base}.png`, b); }
  else if (kind === "stl") {
    const m = viewer.worldTriangles();
    if (!m.triangles.length) { toast("Keine sichtbaren Teile.", true); return; }
    const data = writeSTL(m, { binary: true, scale: 1, name: doc.title || "Baugruppe" });
    download(`${base}.stl`, new Blob([data as BlobPart], { type: "model/stl" }));
  }
  else if (kind === "pdf") {
    const vis = doc.parts.filter(visible);
    if (!vis.length) { toast("Keine sichtbaren Teile.", true); return; }
    await busy("PDF wird erstellt …", async () => download(`${base}.pdf`, await assemblyPdf(doc, viewer, vis, bom.total(), bom.posOf(), bom.sum())));
  }
  else if (kind === "step") {
    const vis = doc.parts.filter(visible);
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
onSave(async () => { if (!ownLoaded || document.body.matches(".live-on, .share-previewing")) return; clearTimeout(saveTimer); await idbPut(serialize(doc)); });
/** Auswahl, Fenster und Ansicht zurücksetzen, wenn eine andere Baugruppe gezeigt wird */
function resetView(): void { Pop.closeAny(); auto.close(); picks = []; selPart = null; selCon = null; collisions = null; isolated = null; marked.clear(); ex.set(0); }
async function loadDoc(d: AsmDoc, label = "Baugruppe wird geladen …"): Promise<void> {
  await busy(label, async () => {
    // bisherige Dateien bleiben für „Rückgängig“ im Speicher
    const mine = doc = { ...d, files: { ...doc.files, ...d.files } }; resetView();
    for (const id of [...viewer.parts.keys()]) viewer.removePart(id);
    for (const p of mine.parts) {
      try { await ensureGeom(p); } catch (e) { if (doc === mine) toast(`„${p.name}“ konnte nicht geladen werden: ${(e as Error).message}`, true); }
      // inzwischen einem Raum beigetreten: dessen Baugruppe nicht anfassen, die eigene ist dort schon beiseitegelegt
      if (doc !== mine) return;
    }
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
  doc = { ...emptyDoc(), files: doc.files }; pushUndo(before);
  resetHelp(); resetView();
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
    for (const p of added) viewer.setLook(p.id, previewing ? "#ffd166" : "#43a047", !visible(p));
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
  void insertStd(libSpec());
});
$("asm-auto").addEventListener("click", () => auto.open());
$("asm-distances").addEventListener("click", () => clear.openDistances());
$("asm-motion").addEventListener("click", () => { if (viewer.dragMode !== "none") setDrag("none"); clear.openMotion(); });
$("asm-replace").addEventListener("click", () => { if (selPart) replace.open(selPart); });
$("asm-instance").addEventListener("click", () => { const p = selPart && partById(selPart); if (p) tree.instance(p); });
$("asm-group").addEventListener("click", () => tree.makeGroup(marked.size ? [...marked] : selPart ? [selPart] : []));
$("asm-isolate").addEventListener("click", () => isolate(isolated ? null : marked.size ? [...marked] : selPart ? [selPart] : null));
$("asm-ex-open").addEventListener("click", () => ex.open());
$("asm-mount").addEventListener("click", () => void exportMount());
$("asm-collide").addEventListener("click", () => void checkCollisions());
$("asm-measure").addEventListener("click", (e) => { (e.currentTarget as HTMLElement).blur(); setMeasureMode(!measureOn); });
$("asm-bom").addEventListener("click", () => bom.open());
$("asm-export").addEventListener("click", () => ($("asm-export-dialog") as HTMLDialogElement).showModal());
for (const b of document.querySelectorAll<HTMLButtonElement>("#asm-export-dialog [data-exp]")) b.addEventListener("click", () => { ($("asm-export-dialog") as HTMLDialogElement).close(); void exportAs(b.dataset.exp!); });
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-mate]")) b.addEventListener("click", () => setPending(pendingType === b.dataset.mate ? null : (b.dataset.mate as CType)));
/** Verschieben/Drehen ist nur aktiv, solange es bewusst eingeschaltet ist (erneuter Klick, Esc oder Klick ins Leere beendet) */
function setDrag(mode: "none" | "move" | "axis" | "rotate"): void {
  if (mode !== "rotate") rotate.cancel();
  viewer.dragMode = mode;
  for (const x of document.querySelectorAll<HTMLButtonElement>("[data-drag]")) x.setAttribute("aria-pressed", String(x.dataset.drag === mode));
  updateGizmo(); rotate.sync();
  if (mode === "axis" && !selPart) toast("Auf Achse: Teil antippen – dann an einem Pfeil ziehen (X rot, Y grün, Z blau).");
}
function updateGizmo(): void {
  const p = selPart ? partById(selPart) : null;
  viewer.showGizmo(viewer.dragMode === "axis" && p && !unitFixed(p.id) && visible(p) && !ex.on ? p.id : null);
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
  if (isLocked(doc, p)) { toast(`„${p.name}“ ist gesperrt. Zum Zurückholen erst entsperren.`, true); return; }
  endPreview();
  const before = snap();
  moveTo(id, { p: [0, 0, 0], q: [0, 0, 0, 1] });
  viewer.setPose(id, p.pose);
  const b = viewer.partBox(id);
  if (b && !b.isEmpty()) moveTo(id, { p: [-Math.round(b.min.x * 1000) / 1000, -Math.round(b.min.y * 1000) / 1000, -Math.round(b.min.z * 1000) / 1000], q: [0, 0, 0, 1] });
  pushUndo(before);
  afterChange();
  viewer.fit();
  toast(`„${p.name}“ zum Nullpunkt geholt und gerade ausgerichtet.${doc.constraints.some((c) => !c.suppressed && (c.a.part === id || c.b.part === id)) ? " Abhängigkeiten ziehen es ggf. wieder an ihren Platz." : ""}`);
}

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
  if (e.key === "Escape" && auto.isOpen) { auto.close(); return; }
  if (e.key === "Escape" && Pop.closeAny()) return;
  if (e.key === "Escape" && tree.endMulti()) { updateMarks(); render(); return; }
  if (e.key === "F2" && selPart) { e.preventDefault(); tree.rename(selPart); return; }
  if (e.key === "Escape" && measureOn) { setMeasureMode(false); return; }
  if (e.key.toLowerCase() === "m" && !e.ctrlKey && !e.metaKey && !e.altKey) { setMeasureMode(!measureOn); return; }
  if (e.key === "Escape" && viewer.dragMode !== "none") { setDrag("none"); return; }
  if (e.key === "Escape") { picks = []; selCon = null; selPart = null; if (pendingType) setPending(null); updateMarks(); render(); return; }
  if (e.key === "Delete") { if (auto.isOpen) return; if (marked.size) removeParts([...marked]); else if (selCon) deleteConstraint(selCon); else if (selPart) deletePart(selPart); return; }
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
  stopWork: () => { dragInfo = null; rotate.cancel(); Pop.closeAny(); auto.close(); isolated = null; marked.clear(); if (viewer.dragMode !== "none") setDrag("none"); if (pendingType) setPending(null); picks = []; mPicks = []; updateMarks(); },
  dragged: () => dragInfo?.part ?? (rotate.busy ? selPart : null),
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
  geom: (k: string) => geoms.get(k), viewer, loadDemo, addConstraint, insertStd, openAuto: () => auto.open(), checkCollisions, exportAs, bomRows: () => bom.total(), bomCsv: () => bomCsv(bom.total()),
  app, tree, clearance: clear, ex, auto, bom, get isolated() { return isolated; }, get rotating() { return rotate.busy; },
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

countVisit("baugruppe");
