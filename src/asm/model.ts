/** Datenmodell der Baugruppe: Bauteile (unveränderlich, nur Lage und Farbe) und Abhängigkeiten. */
import type { Pose, V3 } from "./vec";
import type { StdSpec } from "./normteile";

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
}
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
  return { version: 1, title: "Baugruppe", parts: [], constraints: [], files: {} };
}
let seq = 0;
export const uid = (p: string) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Ein Teil muss immer fixiert sein: fehlt das, wird das erste fixiert. */
export function ensureFixed(doc: AsmDoc): void {
  if (doc.parts.length && !doc.parts.some((p) => p.fixed)) doc.parts[0].fixed = true;
}

export function serialize(doc: AsmDoc): string { return JSON.stringify(doc); }
export function parse(text: string): AsmDoc {
  const d = JSON.parse(text);
  if (!d || d.version !== 1 || !Array.isArray(d.parts) || !Array.isArray(d.constraints)) throw new Error("Keine Baugruppen-Datei (.baugruppe.json)");
  const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);
  const v3 = (a: unknown): V3 => (Array.isArray(a) ? [num(a[0]), num(a[1]), num(a[2])] : [0, 0, 0]);
  const doc: AsmDoc = { version: 1, title: String(d.title ?? "Baugruppe").slice(0, 120), files: {}, parts: [], constraints: [] };
  for (const [k, f] of Object.entries(d.files ?? {})) { const x = f as { name?: unknown; text?: unknown }; if (typeof x?.text === "string") doc.files[k] = { name: String(x.name ?? k).slice(0, 200), text: x.text }; }
  for (const p of d.parts) {
    if (typeof p?.id !== "string" || typeof p.geom !== "string") continue;
    const q = Array.isArray(p.pose?.q) ? [num(p.pose.q[0]), num(p.pose.q[1]), num(p.pose.q[2]), num(p.pose.q[3]) || (p.pose.q.every((x: number) => !x) ? 1 : 0)] as [number, number, number, number] : [0, 0, 0, 1] as [number, number, number, number];
    doc.parts.push({ id: p.id, name: String(p.name ?? "Teil").slice(0, 120), geom: p.geom, color: /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : PART_COLORS[0], fixed: !!p.fixed, hidden: !!p.hidden, pose: { p: v3(p.pose?.p), q }, std: p.std, file: typeof p.file === "string" ? p.file : undefined });
  }
  const ids = new Set(doc.parts.map((p) => p.id));
  for (const c of d.constraints) {
    if (typeof c?.id !== "string" || !(c.type in CTYPE) || !ids.has(c.a?.part) || !ids.has(c.b?.part)) continue;
    const ref = (r: Ref): Ref => ({ part: r.part, kind: r.kind === "edge" ? "edge" : "face", id: num(r.id) });
    doc.constraints.push({ id: c.id, type: c.type, a: ref(c.a), b: ref(c.b), value: typeof c.value === "number" && Number.isFinite(c.value) ? c.value : undefined, angle: typeof c.angle === "number" && Number.isFinite(c.angle) ? c.angle : undefined, axis: c.axis === "x" || c.axis === "y" || c.axis === "z" ? c.axis : undefined, suppressed: !!c.suppressed, group: typeof c.group === "string" ? c.group : undefined });
  }
  ensureFixed(doc);
  return doc;
}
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
  const idMap = new Map<string, string>();
  const added: string[] = [], updated: string[] = [];
  for (const p of theirs.parts) {
    const mine = same ? doc.parts.find((m) => m.id === p.id) : undefined;
    if (mine) { mine.pose = JSON.parse(JSON.stringify(p.pose)); idMap.set(p.id, p.id); updated.push(p.id); continue; }
    const id = mineIds.has(p.id) ? uid("p") : p.id;
    idMap.set(p.id, id);
    doc.parts.push({ ...JSON.parse(JSON.stringify(p)), id, name: uniq(p.name), geom: mapGeom(p.geom), fixed: doc.parts.length === 0 ? p.fixed : false });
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
  return { doc, added, updated, same };
}
