/** Datenmodell der Baugruppe: Bauteile (unveränderlich, nur Lage und Farbe) und Abhängigkeiten. */
import type { Pose, V3 } from "./vec";
import { stdExec, type StdSpec } from "./normteile";

export interface AsmPart {
  id: string;
  name: string;
  /** Schlüssel der Geometrie: "file:<nr>" (hochgeladene STEP-Datei) oder "std:…" (Normteil) */
  geom: string;
  color: string;
  /** fixiert: bewegt sich nie, alle anderen richten sich danach */
  fixed: boolean;
  pose: Pose;
  hidden?: boolean;
  std?: StdSpec;
  /** Dateiname der STEP-Datei */
  file?: string;
  /** Unterbaugruppe, in der das Teil liegt (fehlt = oberste Ebene) */
  group?: string;
  /** Reihenfolge im Baum (fehlt = Reihenfolge des Einfügens) */
  ord?: number;
  /** gesperrt: Lage bleibt stehen, kein versehentliches Ziehen, Umbenennen, Ersetzen oder Löschen */
  locked?: boolean;
}
/** Unterbaugruppe: fasst Teile (und weitere Unterbaugruppen) zusammen */
export interface AsmGroup {
  id: string;
  name: string;
  parent?: string;
  ord?: number;
  hidden?: boolean;
  locked?: boolean;
  /** starr: bewegt sich als Ganzes */
  rigid?: boolean;
}
/** Angaben zum Bauteil für die Stückliste – gelten für alle Instanzen desselben Bauteils */
export interface ItemInfo {
  /** Teilnummer */
  no?: string;
  /** Benennung */
  name?: string;
  material?: string;
  /** Dichte in g/cm³ */
  density?: number;
  /** eingegebenes Gewicht in kg (hat Vorrang vor der Berechnung) */
  mass?: number;
}
/** Ein Schritt der Explosionsansicht: Teile um dist mm in Richtung dir herausziehen */
export interface ExplodeStep { id: string; name: string; ord?: number; parts: string[]; dir: V3; dist: number }
export type RefKind = "face" | "edge";
export interface Ref { part: string; kind: RefKind; id: number }
export type CType = "anlage" | "buendig" | "konzentrisch" | "mittelpunkt" | "kante" | "kanteflaeche" | "parallel" | "winkel";
export type AngleAxis = "x" | "y" | "z";
export interface Constraint {
  id: string;
  type: CType;
  a: Ref;
  b: Ref;
  /** Versatz in mm: Anlage/Bündig = Abstand der Flächen, Konzentrisch = Abstand entlang der Achse
   *  (fehlt = frei), Mittelpunkt = Versatz entlang der Achse, Kante = Versatz entlang der Kante,
   *  Kante auf Fläche = Abstand zur Fläche */
  value?: number;
  /** nur Winkel: Winkel in Grad */
  angle?: number;
  /** nur Winkel: Drehachse (fehlt = beliebig) */
  axis?: AngleAxis;
  suppressed?: boolean;
  /** gehört zu einer automatisch gesetzten Verschraubung */
  group?: string;
}
export interface AsmDoc {
  version: 1;
  title: string;
  parts: AsmPart[];
  constraints: Constraint[];
  /** STEP-Texte der hochgeladenen Dateien (bleiben auf dem Gerät) */
  files: Record<string, { name: string; text: string }>;
  /** Unterbaugruppen */
  groups: AsmGroup[];
  /** Angaben je Bauteil (Schlüssel = itemKey) */
  items: Record<string, ItemInfo>;
  /** gespeicherte Explosionsschritte */
  steps: ExplodeStep[];
}
export const AUTOSAVE_DB = "bkbcadx-baugruppe";

export const CTYPE: Record<CType, { name: string; short: string; text: string; why: string; dof: number }> = {
  anlage: { name: "Fläche auf Fläche", short: "Anlage", text: "Die beiden Flächen liegen aufeinander und schauen gegeneinander – wie ein Teil, das auf dem Tisch liegt. Optional mit Abstand.", why: "Nimmt 3 Freiheitsgrade: eine Verschiebung und zwei Drehungen.", dof: 3 },
  buendig: { name: "Flächen bündig", short: "Bündig", text: "Beide Flächen liegen in derselben Ebene und schauen in dieselbe Richtung – z. B. zwei Teile oben bündig.", why: "Nimmt 3 Freiheitsgrade.", dof: 3 },
  parallel: { name: "Flächen parallel", short: "Parallel", text: "Die Flächen schauen in dieselbe Richtung, der Abstand bleibt frei.", why: "Nimmt 2 Freiheitsgrade (zwei Drehungen).", dof: 2 },
  konzentrisch: { name: "Mittellinie auf Mittellinie", short: "Mittellinie", text: "Die Mittellinien (Achsen) fallen zusammen, z. B. Schraubenschaft in Bohrung. Das Teil kann sich danach nur noch entlang dieser Linie schieben und um sie drehen – ein Abstand entlang der Achse legt es fest.", why: "Nimmt 4 Freiheitsgrade.", dof: 4 },
  mittelpunkt: { name: "Mittelpunkt auf Mittelpunkt", short: "Mittelpunkt", text: "Die Mittelpunkte zweier Kreiskanten liegen aufeinander und die Achsen fluchten – z. B. Schraubenkopf auf Bohrungsrand.", why: "Nimmt 5 Freiheitsgrade, nur das Drehen um die Achse bleibt.", dof: 5 },
  kante: { name: "Kante auf Kante", short: "Kante", text: "Die ganze Kante liegt auf der anderen Kante: gleiche Gerade, Kantenmitten übereinander.", why: "Nimmt 5 Freiheitsgrade, nur das Drehen um die Kante bleibt.", dof: 5 },
  winkel: { name: "Winkel", short: "Winkel", text: "Die beiden Flächen, Kanten oder Achsen stehen in einem festen Winkel zueinander – auf Wunsch gedreht um die X-, Y- oder Z-Achse.", why: "Nimmt 1 Freiheitsgrad (mit Drehachse 2).", dof: 1 },
  kanteflaeche: { name: "Kante auf Fläche", short: "Kante–Fläche", text: "Die ganze Kante liegt in der Fläche (beide Enden).", why: "Nimmt 2 Freiheitsgrade.", dof: 2 },
};

export const PART_COLORS = ["#9aa7b4", "#5b8def", "#f57c00", "#43a047", "#8e5bd6", "#e0609f", "#d6b14a", "#26a69a"];
export const STD_COLOR = "#c9ced4";

export function emptyDoc(): AsmDoc {
  return { version: 1, title: "Baugruppe", parts: [], constraints: [], files: {}, groups: [], items: {}, steps: [] };
}
let seq = 0;
export const uid = (p: string) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Ein Teil muss immer fixiert sein: fehlt das, wird das erste fixiert. */
export function ensureFixed(doc: AsmDoc): void {
  if (doc.parts.length && !doc.parts.some((p) => p.fixed)) doc.parts[0].fixed = true;
}

/** Was als dasselbe Bauteil zählt: gleiche Geometrie, bei Normteilen auch gleiche Ausführung */
export const itemKey = (p: AsmPart): string => (p.std ? `${p.geom}|${stdExec(p.std)}` : p.geom);
const fileOf = (geom: string) => geom.split("#")[0];
/** Zum Speichern: nur die STEP-Dateien, die noch ein Teil benutzt (gelöschte bleiben nur für „Rückgängig“ im Speicher) */
export function serialize(doc: AsmDoc): string {
  const used = new Set(doc.parts.map((p) => fileOf(p.geom)));
  const keys = new Set(doc.parts.map(itemKey));
  return JSON.stringify({ ...doc, files: Object.fromEntries(Object.entries(doc.files).filter(([k]) => used.has(k))), items: Object.fromEntries(Object.entries(doc.items ?? {}).filter(([k]) => keys.has(k))) });
}
export function parse(text: string): AsmDoc {
  const d = JSON.parse(text);
  if (!d || d.version !== 1 || !Array.isArray(d.parts) || !Array.isArray(d.constraints)) throw new Error("Keine Baugruppen-Datei (.baugruppe.json)");
  const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);
  const v3 = (a: unknown): V3 => (Array.isArray(a) ? [num(a[0]), num(a[1]), num(a[2])] : [0, 0, 0]);
  const doc: AsmDoc = { version: 1, title: String(d.title ?? "Baugruppe").slice(0, 120), files: {}, parts: [], constraints: [], groups: [], items: {}, steps: [] };
  const str = (x: unknown, n = 120) => (typeof x === "string" && x ? x.slice(0, n) : undefined);
  const fin = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : undefined);
  for (const [k, f] of Object.entries(d.files ?? {})) { const x = f as { name?: unknown; text?: unknown }; if (typeof x?.text === "string") doc.files[k] = { name: String(x.name ?? k).slice(0, 200), text: x.text }; }
  for (const p of d.parts) {
    if (typeof p?.id !== "string" || typeof p.geom !== "string") continue;
    const q = Array.isArray(p.pose?.q) ? [num(p.pose.q[0]), num(p.pose.q[1]), num(p.pose.q[2]), num(p.pose.q[3]) || (p.pose.q.every((x: number) => !x) ? 1 : 0)] as [number, number, number, number] : [0, 0, 0, 1] as [number, number, number, number];
    doc.parts.push({ id: p.id, name: String(p.name ?? "Teil").slice(0, 120), geom: p.geom, color: /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : PART_COLORS[0], fixed: !!p.fixed, hidden: !!p.hidden, pose: { p: v3(p.pose?.p), q }, std: p.std, file: typeof p.file === "string" ? p.file : undefined, group: str(p.group), ord: fin(p.ord), locked: p.locked ? true : undefined });
  }
  for (const g of Array.isArray(d.groups) ? d.groups : []) if (typeof g?.id === "string") doc.groups.push({ id: g.id, name: str(g.name) ?? "Unterbaugruppe", parent: str(g.parent), ord: fin(g.ord), hidden: g.hidden ? true : undefined, locked: g.locked ? true : undefined, rigid: g.rigid ? true : undefined });
  repairGroups(doc);
  for (const [k, x] of Object.entries(d.items && typeof d.items === "object" ? d.items as Record<string, ItemInfo> : {})) {
    const it: ItemInfo = { no: str(x?.no), name: str(x?.name), material: str(x?.material), density: pos(x?.density), mass: pos(x?.mass) };
    if (Object.values(it).some((v) => v !== undefined)) doc.items[k] = it;
  }
  const ids = new Set(doc.parts.map((p) => p.id));
  for (const c of d.constraints) {
    if (typeof c?.id !== "string" || !(c.type in CTYPE) || !ids.has(c.a?.part) || !ids.has(c.b?.part)) continue;
    const ref = (r: Ref): Ref => ({ part: r.part, kind: r.kind === "edge" ? "edge" : "face", id: num(r.id) });
    doc.constraints.push({ id: c.id, type: c.type, a: ref(c.a), b: ref(c.b), value: typeof c.value === "number" && Number.isFinite(c.value) ? c.value : undefined, angle: typeof c.angle === "number" && Number.isFinite(c.angle) ? c.angle : undefined, axis: c.axis === "x" || c.axis === "y" || c.axis === "z" ? c.axis : undefined, suppressed: !!c.suppressed, group: typeof c.group === "string" ? c.group : undefined });
  }
  for (const s of Array.isArray(d.steps) ? d.steps : []) {
    const parts = Array.isArray(s?.parts) ? s.parts.filter((x: unknown) => typeof x === "string" && ids.has(x)) : [];
    if (typeof s?.id === "string" && parts.length) doc.steps.push({ id: s.id, name: str(s.name) ?? "Schritt", ord: fin(s.ord), parts, dir: v3(s.dir), dist: num(s.dist) });
  }
  ensureFixed(doc);
  return doc;
}
const pos = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : undefined);

/* ---------- Unterbaugruppen und Reihenfolge ---------- */
/** Verweise auf fehlende Gruppen und Kreise auflösen */
export function repairGroups(doc: AsmDoc): void {
  const by = new Map(doc.groups.map((g) => [g.id, g]));
  for (const g of doc.groups) {
    if (g.parent && !by.has(g.parent)) g.parent = undefined;
    const seen = new Set([g.id]);
    for (let p = g.parent; p; p = by.get(p)?.parent) { if (seen.has(p)) { g.parent = undefined; break; } seen.add(p); }
  }
  for (const p of doc.parts) if (p.group && !by.has(p.group)) p.group = undefined;
}
/** Gruppe und alle übergeordneten, von innen nach außen */
export function groupChain(doc: AsmDoc, id: string | undefined): AsmGroup[] {
  const out: AsmGroup[] = [];
  for (let g = doc.groups.find((x) => x.id === id); g && !out.includes(g); g = doc.groups.find((x) => x.id === g!.parent)) out.push(g);
  return out;
}
export const isHidden = (doc: AsmDoc, p: AsmPart): boolean => !!p.hidden || groupChain(doc, p.group).some((g) => g.hidden);
export const isLocked = (doc: AsmDoc, p: AsmPart): boolean => !!p.locked || groupChain(doc, p.group).some((g) => g.locked);
/** äußerste starre Unterbaugruppe eines Teils – deren Teile bewegen sich zusammen */
export const rigidOf = (doc: AsmDoc, p: AsmPart): string | null => groupChain(doc, p.group).filter((g) => g.rigid).pop()?.id ?? null;
/** alle Teile einer Gruppe, auch aus Untergruppen */
export function partsIn(doc: AsmDoc, group: string): AsmPart[] { return doc.parts.filter((p) => groupChain(doc, p.group).some((g) => g.id === group)); }

export type TreeNode = { kind: "part"; part: AsmPart } | { kind: "group"; group: AsmGroup; children: TreeNode[] };
/** Inhalt einer Ebene in Baum-Reihenfolge */
export function treeOf(doc: AsmDoc, parent?: string, depth = 0): TreeNode[] {
  const list: { n: TreeNode; o: number; i: number }[] = [];
  doc.groups.forEach((g, i) => { if (g.parent === parent && depth < 20) list.push({ n: { kind: "group", group: g, children: treeOf(doc, g.id, depth + 1) }, o: g.ord ?? 1e6 + i, i: -1 }); });
  doc.parts.forEach((p, i) => { if (p.group === parent) list.push({ n: { kind: "part", part: p }, o: p.ord ?? i, i }); });
  return list.sort((a, b) => a.o - b.o || a.i - b.i).map((x) => x.n);
}
export const nodeId = (n: TreeNode): string => (n.kind === "part" ? n.part.id : n.group.id);
/** Teil oder Gruppe in eine Ebene setzen, vor den Eintrag `before` (null = ans Ende). false = nicht möglich (Gruppe in sich selbst) */
export function placeNode(doc: AsmDoc, id: string, parent: string | undefined, before: string | null): boolean {
  const g = doc.groups.find((x) => x.id === id), p = doc.parts.find((x) => x.id === id);
  if (!g && !p) return false;
  if (g && groupChain(doc, parent).some((x) => x.id === id)) return false;
  if (g) g.parent = parent; else p!.group = parent;
  const nodes = treeOf(doc, parent), me = nodes.find((n) => nodeId(n) === id)!;
  const rest = nodes.filter((n) => n !== me);
  const at = before === null ? -1 : rest.findIndex((n) => nodeId(n) === before);
  rest.splice(at < 0 ? rest.length : at, 0, me);
  rest.forEach((n, i) => { if (n.kind === "part") n.part.ord = i; else n.group.ord = i; });
  return true;
}
/** Gruppe auflösen: Inhalt rutscht an ihre Stelle */
export function dissolveGroup(doc: AsmDoc, id: string): void {
  const g = doc.groups.find((x) => x.id === id);
  if (!g) return;
  for (const n of treeOf(doc, id)) placeNode(doc, nodeId(n), g.parent, id);
  doc.groups = doc.groups.filter((x) => x !== g);
}
/** Name ohne angehängte Zählung „ (2)“ */
export const baseName = (n: string): string => n.replace(/ \(\d+\)$/, "");
export const sortedSteps = (doc: AsmDoc): ExplodeStep[] => doc.steps.map((s, i) => ({ s, o: s.ord ?? i, i })).sort((a, b) => a.o - b.o || a.i - b.i).map((x) => x.s);
export function fileName(title: string): string {
  return (title.trim() || "Baugruppe").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 80);
}

/* ---------- Zusammenführen (geteilter Link) ---------- */
export interface AsmMerge {
  doc: AsmDoc;
  /** neu hinzugekommene Teile */
  added: string[];
  /** Teile, die es schon gab (gleiche Baugruppe) – Lage aus dem Link übernommen */
  updated: string[];
  /** gleiche Baugruppe (mindestens ein Teil gleich) → nicht verschieben, Koordinaten passen schon */
  same: boolean;
}

/**
 * Geteilte Baugruppe in die eigene übernehmen. Gleiche Teile (gleiche Kennung, also dieselbe Baugruppe
 * hin und her geschickt) werden nicht doppelt angelegt, nur ihre Lage übernommen. Neue Teile kommen mit
 * ihren Dateien und Abhängigkeiten dazu; doppelte Kennungen und Namen werden umbenannt.
 */
export function mergeAsm(mine: AsmDoc, theirs: AsmDoc): AsmMerge {
  const doc: AsmDoc = JSON.parse(JSON.stringify(mine));
  const mineIds = new Set(doc.parts.map((p) => p.id));
  const same = theirs.parts.some((p) => mineIds.has(p.id));
  // Dateien: gleicher Inhalt → wiederverwenden, sonst eigener Schlüssel
  const fileMap = new Map<string, string>();
  for (const [k, f] of Object.entries(theirs.files)) {
    const hit = Object.entries(doc.files).find(([, g]) => g.text === f.text);
    if (hit) { fileMap.set(k, hit[0]); continue; }
    const nk = k in doc.files ? uid("file:") : k;
    doc.files[nk] = { name: f.name, text: f.text };
    fileMap.set(k, nk);
  }
  const mapGeom = (g: string) => { const [base, rest] = g.split("#"); const nb = fileMap.get(base); return nb ? (rest !== undefined ? `${nb}#${rest}` : nb) : g; };
  const names = new Set(doc.parts.map((p) => p.name));
  const uniq = (n: string) => { if (!names.has(n)) { names.add(n); return n; } let i = 2; while (names.has(`${n} (${i})`)) i++; names.add(`${n} (${i})`); return `${n} (${i})`; };
  const grpIds = new Set(doc.groups.map((g) => g.id)), grpMap = new Map<string, string>();
  for (const g of theirs.groups) grpMap.set(g.id, grpIds.has(g.id) ? (same ? g.id : uid("g")) : g.id);
  for (const g of theirs.groups) {
    const id = grpMap.get(g.id)!;
    if (grpIds.has(id)) continue; // gibt es schon (gleiche Baugruppe)
    doc.groups.push({ ...g, id, parent: g.parent ? grpMap.get(g.parent) : undefined, ord: same ? g.ord : undefined });
  }
  for (const [k, it] of Object.entries(theirs.items)) { const nk = mapGeom(k); if (!doc.items[nk]) doc.items[nk] = { ...it }; }
  const idMap = new Map<string, string>();
  const added: string[] = [], updated: string[] = [];
  for (const p of theirs.parts) {
    const mine = same ? doc.parts.find((m) => m.id === p.id) : undefined;
    if (mine) { mine.pose = JSON.parse(JSON.stringify(p.pose)); idMap.set(p.id, p.id); updated.push(p.id); continue; }
    const id = mineIds.has(p.id) ? uid("p") : p.id;
    idMap.set(p.id, id);
    doc.parts.push({ ...JSON.parse(JSON.stringify(p)), id, name: uniq(p.name), geom: mapGeom(p.geom), group: p.group ? grpMap.get(p.group) : undefined, ord: same || p.group ? p.ord : undefined, fixed: doc.parts.length === 0 ? p.fixed : false });
    added.push(id);
  }
  const conIds = new Set(doc.constraints.map((c) => c.id));
  for (const c of theirs.constraints) {
    const a = idMap.get(c.a.part), b = idMap.get(c.b.part);
    if (!a || !b) continue;
    if (same && conIds.has(c.id)) continue; // gibt es schon
    const nc: Constraint = { ...JSON.parse(JSON.stringify(c)), id: conIds.has(c.id) ? uid("c") : c.id, a: { ...c.a, part: a }, b: { ...c.b, part: b } };
    doc.constraints.push(nc);
    conIds.add(nc.id);
  }
  const stepIds = new Set(doc.steps.map((s) => s.id));
  for (const s of sortedSteps(theirs)) {
    if (same && stepIds.has(s.id)) continue;
    const ps = s.parts.map((x) => idMap.get(x)).filter((x): x is string => !!x);
    if (ps.length) doc.steps.push({ ...s, id: stepIds.has(s.id) ? uid("s") : s.id, ord: 1e3 + doc.steps.length, parts: ps });
  }
  return { doc, added, updated, same };
}
