/**
 * Bereich „Mindmap & Struktur“: Datenmodell.
 * Eine Datei enthält einen Baum aus Themen. Derselbe Baum wird als Mindmap, Strukturplan,
 * Roadmap oder Fischgräte angezeigt. Termine, Personen und Status gibt nur der Nutzer ein –
 * fehlt etwas, bleibt es leer („offen“). Es wird nichts erfunden.
 */
export type ViewKind = "mindmap" | "struktur" | "roadmap" | "fishbone";
export type Shape = "pill" | "rect" | "ellipse" | "plain";
export type Status = "" | "offen" | "arbeit" | "erledigt";
export type Mark = "" | "star" | "warn" | "question" | "idea" | "money" | "person";

export interface Topic {
  id: string;
  text: string;
  children: Topic[];
  color?: string;
  shape?: Shape;
  mark?: Mark;
  note?: string;
  /** Aufgabe: leer = keine Aufgabe */
  status?: Status;
  /** ISO-Datum JJJJ-MM-TT */
  start?: string;
  end?: string;
  owner?: string;
  /** Person aus dem Team von „Mein Betrieb“, der Name steht zusätzlich in owner */
  who?: string;
  /** Verknüpfung: Bereich der Anwendung oder Webadresse */
  link?: string;
  collapsed?: boolean;
  /** neu aus einem geteilten Link zusammengeführt – grün markiert, bis „Gesehen“ */
  fresh?: boolean;
  /** nur im gemeinsamen Raum: Ast ist für Gäste freigegeben; r, k, v = Gast-Raum, Schlüssel, Code nur zum Ansehen */
  gs?: 1 | GuestDoor;
  /** nur im Gast-Raum, am Hauptthema: hier ist man als Gast (1) */
  gr?: 1;
  /** Beitrag eines Gasts: Kennung seines Geräts, Name; c = Uhr des übernommenen Stands (nur im Hauptraum) */
  gast?: { id: string; n: string; c?: number };
}
/** So sehen alle im gemeinsamen Raum, wer als Gast da ist und was er beiträgt. Ändern lässt sich der Gast-Raum damit nicht. */
export interface GuestDoor { r: string; k: string; v: string }
/** Angaben, die nur im gemeinsamen Raum gelten – nicht in Dateien und eigenen Mindmaps */
export const ROOM_ONLY = ["gs", "gr", "gast"] as const;

export interface StrukturDoc {
  version: 1;
  title: string;
  view: ViewKind;
  root: Topic;
}

export const VIEWS: { id: ViewKind; label: string; hint: string }[] = [
  { id: "mindmap", label: "Mindmap", hint: "Hauptthema in der Mitte, Äste nach außen" },
  { id: "struktur", label: "Strukturplan", hint: "Baum von oben nach unten mit Nummern 1, 1.1, 1.1.1" },
  { id: "roadmap", label: "Roadmap", hint: "Zeitleiste: Hauptäste sind Bahnen, Themen mit Termin werden Balken" },
  { id: "fishbone", label: "Fischgräte", hint: "Ursache-Wirkung: Wirkung am Kopf, Hauptäste sind Gräten" },
];

/** Farben der Hauptäste (der Reihe nach) */
export const BRANCH_COLORS = ["#4aa3ff", "#ffa630", "#5cc46a", "#b065e0", "#26b5a8", "#f2575b", "#e0c341", "#7c8cff"];

export const STATUS_LABEL: Record<Exclude<Status, "">, string> = { offen: "offen", arbeit: "in Arbeit", erledigt: "erledigt" };
export const MARK_LABEL: Record<Exclude<Mark, "">, string> = { star: "Wichtig", warn: "Achtung", question: "Frage", idea: "Idee", money: "Kosten", person: "Person" };

export const AREA_LINKS: { id: string; label: string; href: string }[] = [
  { id: "area:2d", label: "2D-Zeichnung", href: "./zeichnen.html#2d" },
  { id: "area:3d", label: "3D-CAD", href: "./zeichnen.html#3d" },
  { id: "area:asm", label: "Baugruppen", href: "./baugruppe.html" },
  { id: "area:plan", label: "Leitungsplanung", href: "./planung.html" },
  { id: "area:house", label: "Gebäudeplanung", href: "./gebaeude.html" },
  { id: "area:cool", label: "Kühllast", href: "./kuehllast.html" },
];

let seq = 0;
export function newId(): string {
  seq = (seq + 1) % 1e6;
  return `t${Date.now().toString(36)}${seq.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

export function topic(text: string, children: Topic[] = [], extra: Partial<Topic> = {}): Topic {
  return { id: newId(), text, children, ...extra };
}

/* ---------- Vorlagen (nur Überschriften, keine erfundenen Werte) ---------- */
export type TemplateId = "leer" | "struktur" | "roadmap" | "fishbone";
export const TEMPLATES: { id: TemplateId; label: string; text: string; view: ViewKind }[] = [
  { id: "leer", label: "Leere Mindmap", text: "Ein Hauptthema in der Mitte – du legst die Äste an.", view: "mindmap" },
  { id: "struktur", label: "Projektstrukturplan", text: "Vier Phasen als Gerüst, nummeriert wie ein Projektstrukturplan.", view: "struktur" },
  { id: "roadmap", label: "Roadmap", text: "Drei Bahnen für Planung, Umsetzung und Abschluss. Termine trägst du selbst ein.", view: "roadmap" },
  { id: "fishbone", label: "Fischgräte (6 M)", text: "Ursachen suchen: Mensch, Maschine, Material, Methode, Messung, Mitwelt.", view: "fishbone" },
];

export function fromTemplate(id: TemplateId): StrukturDoc {
  switch (id) {
    case "struktur":
      return doc("Projekt", "struktur", ["Vorbereitung", "Planung", "Ausführung", "Abschluss"]);
    case "roadmap":
      return doc("Roadmap", "roadmap", ["Planung", "Umsetzung", "Abschluss"]);
    case "fishbone":
      return doc("Problem (Wirkung)", "fishbone", ["Mensch", "Maschine", "Material", "Methode", "Messung", "Mitwelt"]);
    default:
      return doc("Hauptthema", "mindmap", []);
  }
}
function doc(title: string, view: ViewKind, branches: string[]): StrukturDoc {
  return { version: 1, title, view, root: topic(title, branches.map((b) => topic(b))) };
}
export const emptyDoc = () => fromTemplate("leer");

/* ---------- Baum-Hilfen ---------- */
export function walk(t: Topic, fn: (t: Topic, depth: number, parent: Topic | null) => void, depth = 0, parent: Topic | null = null): void {
  fn(t, depth, parent);
  for (const c of t.children) walk(c, fn, depth + 1, t);
}
export function find(root: Topic, id: string): Topic | null {
  if (root.id === id) return root;
  for (const c of root.children) { const f = find(c, id); if (f) return f; }
  return null;
}
export function parentOf(root: Topic, id: string): Topic | null {
  for (const c of root.children) {
    if (c.id === id) return root;
    const p = parentOf(c, id);
    if (p) return p;
  }
  return null;
}
export function pathTo(root: Topic, id: string): Topic[] {
  if (root.id === id) return [root];
  for (const c of root.children) { const p = pathTo(c, id); if (p.length) return [root, ...p]; }
  return [];
}
export function isInside(root: Topic, ancestorId: string, id: string): boolean {
  const a = find(root, ancestorId);
  return !!a && !!find(a, id);
}
export function count(t: Topic): number { let n = 0; walk(t, () => n++); return n; }

/** Nummer im Strukturplan: Wurzel "", 1, 1.2, 1.2.3 */
export function numbering(root: Topic): Map<string, string> {
  const out = new Map<string, string>([[root.id, ""]]);
  const rec = (t: Topic, pre: string) => t.children.forEach((c, i) => { const n = pre ? `${pre}.${i + 1}` : String(i + 1); out.set(c.id, n); rec(c, n); });
  rec(root, "");
  return out;
}

/** Farbe eines Themas: eigene Farbe, sonst die seines Hauptasts */
export function colorMap(root: Topic): Map<string, string> {
  const out = new Map<string, string>([[root.id, root.color ?? "#f57c00"]]);
  root.children.forEach((b, i) => {
    const base = b.color ?? BRANCH_COLORS[i % BRANCH_COLORS.length];
    walk(b, (t) => out.set(t.id, t === b ? base : t.color ?? base));
  });
  return out;
}

/** Aufgaben-Fortschritt eines Asts: Anteil erledigter Aufgaben darunter (nur echte Aufgaben zählen) */
export function progress(t: Topic): { done: number; total: number } {
  let done = 0, total = 0;
  walk(t, (x) => { if (x.status) { total++; if (x.status === "erledigt") done++; } });
  return { done, total };
}

export function tasks(root: Topic): { t: Topic; path: string[] }[] {
  const out: { t: Topic; path: string[] }[] = [];
  const rec = (t: Topic, path: string[]) => {
    if (t.status) out.push({ t, path });
    for (const c of t.children) rec(c, [...path, t.text]);
  };
  rec(root, []);
  return out;
}

/* ---------- Ändern (wirken direkt auf den Baum) ---------- */
export function addChild(root: Topic, parentId: string, text = "Neues Thema"): Topic | null {
  const p = find(root, parentId);
  if (!p) return null;
  const t = topic(text);
  p.children.push(t);
  p.collapsed = false;
  return t;
}
export function addSibling(root: Topic, id: string, text = "Neues Thema"): Topic | null {
  const p = parentOf(root, id);
  if (!p) return addChild(root, id, text);
  const t = topic(text);
  p.children.splice(p.children.findIndex((c) => c.id === id) + 1, 0, t);
  return t;
}
/** Löscht ein Thema samt Unterthemen. Die Wurzel bleibt. Gibt das Thema zurück, das danach gewählt wird. */
export function remove(root: Topic, id: string): string | null {
  const p = parentOf(root, id);
  if (!p) return null;
  const i = p.children.findIndex((c) => c.id === id);
  p.children.splice(i, 1);
  return (p.children[i] ?? p.children[i - 1] ?? p).id;
}
/** Hängt ein Thema unter ein anderes (als letztes Kind oder an Position index). Nicht in sich selbst. */
export function move(root: Topic, id: string, newParentId: string, index?: number): boolean {
  if (id === root.id || id === newParentId || isInside(root, id, newParentId)) return false;
  const p = parentOf(root, id), np = find(root, newParentId);
  if (!p || !np) return false;
  const i = p.children.findIndex((c) => c.id === id);
  const [t] = p.children.splice(i, 1);
  let at = index ?? np.children.length;
  if (p === np && index !== undefined && i < index) at--;
  np.children.splice(Math.max(0, Math.min(at, np.children.length)), 0, t);
  np.collapsed = false;
  return true;
}
/** Thema eine Stelle nach oben/unten unter seinen Geschwistern */
export function shift(root: Topic, id: string, dir: -1 | 1): boolean {
  const p = parentOf(root, id);
  if (!p) return false;
  const i = p.children.findIndex((c) => c.id === id), j = i + dir;
  if (j < 0 || j >= p.children.length) return false;
  [p.children[i], p.children[j]] = [p.children[j], p.children[i]];
  return true;
}

/* ---------- Text <-> Baum ---------- */
/** Gliederung als eingerückter Text (2 Leerzeichen je Ebene, mit Nummern) */
export function toOutline(root: Topic, numbers = true): string {
  const num = numbering(root);
  const lines: string[] = [];
  walk(root, (t, d) => {
    const n = numbers && num.get(t.id) ? `${num.get(t.id)} ` : "";
    const task = t.status ? ` [${STATUS_LABEL[t.status]}${t.end ? `, bis ${fmtDate(t.end)}` : ""}${t.owner ? `, ${t.owner}` : ""}]` : "";
    lines.push(`${"  ".repeat(d)}${n}${t.text}${task}`);
  });
  return lines.join("\n");
}

/**
 * Eingerückte Liste (Leerzeichen, Tabs, „-“, „*“, „•“ oder Nummern) in Themen umwandeln.
 * Gibt die Themen der obersten Ebene zurück.
 */
export function parseOutline(text: string): Topic[] {
  const rows = text.replace(/\r/g, "").split("\n").map((l) => {
    const m = /^([ \t]*)(.*)$/.exec(l)!;
    const indent = m[1].replace(/\t/g, "  ").length;
    const label = m[2].replace(/^([-*•–]|\d+(\.\d+)*\.?|[a-z]\))\s+/i, "").trim();
    return { indent, label };
  }).filter((r) => r.label);
  const top: Topic[] = [];
  const stack: { indent: number; t: Topic }[] = [];
  for (const r of rows) {
    const t = topic(r.label);
    while (stack.length && stack[stack.length - 1].indent >= r.indent) stack.pop();
    if (stack.length) stack[stack.length - 1].t.children.push(t); else top.push(t);
    stack.push({ indent: r.indent, t });
  }
  return top;
}

export function fmtDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
}
const csvCell = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
/** Aufgabenliste als CSV (Semikolon, wie es Excel in Deutschland erwartet) */
export function tasksCsv(root: Topic): string {
  const num = numbering(root);
  const head = ["Nr.", "Aufgabe", "Ast", "Status", "Beginn", "Ende", "Verantwortlich", "Notiz"];
  const rows = tasks(root).map(({ t, path }) => [num.get(t.id) ?? "", t.text, path.slice(1).join(" › "), t.status ? STATUS_LABEL[t.status] : "", t.start ? fmtDate(t.start) : "", t.end ? fmtDate(t.end) : "", t.owner ?? "", t.note ?? ""]);
  return [head, ...rows].map((r) => r.map(csvCell).join(";")).join("\r\n");
}

/* ---------- Speichern / Laden ---------- */
export const AUTOSAVE_KEY = "bkbcadx.struktur.v1";
export function serialize(d: StrukturDoc): string { return JSON.stringify({ app: "bkbcadx-struktur", ...d }, (k, v) => ((ROOM_ONLY as readonly string[]).includes(k) ? undefined : v), 1); }

const isIso = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
export function cleanTopic(x: unknown, depth = 0): Topic | null {
  if (!x || typeof x !== "object" || depth > 60) return null;
  const o = x as Record<string, unknown>;
  const t: Topic = { id: typeof o.id === "string" && o.id ? o.id : newId(), text: typeof o.text === "string" ? o.text.slice(0, 500) : "", children: [] };
  if (typeof o.color === "string" && /^#[0-9a-f]{6}$/i.test(o.color)) t.color = o.color;
  if (o.shape === "pill" || o.shape === "rect" || o.shape === "ellipse" || o.shape === "plain") t.shape = o.shape;
  if (typeof o.mark === "string" && o.mark in MARK_LABEL) t.mark = o.mark as Mark;
  if (typeof o.note === "string") t.note = o.note.slice(0, 5000);
  if (o.status === "offen" || o.status === "arbeit" || o.status === "erledigt") t.status = o.status;
  if (isIso(o.start)) t.start = o.start;
  if (isIso(o.end)) t.end = o.end;
  if (typeof o.owner === "string") t.owner = o.owner.slice(0, 200);
  if (typeof o.who === "string" && t.owner) t.who = o.who.slice(0, 60);
  if (typeof o.link === "string" && (o.link.startsWith("area:") || /^https?:\/\//.test(o.link))) t.link = o.link;
  if (o.collapsed === true) t.collapsed = true;
  if (o.fresh === true) t.fresh = true;
  if (Array.isArray(o.children)) for (const c of o.children) { const ct = cleanTopic(c, depth + 1); if (ct) t.children.push(ct); }
  return t;
}
export function parse(json: string): StrukturDoc {
  const o = JSON.parse(json) as Record<string, unknown>;
  const root = cleanTopic(o.root);
  if (!root) throw new Error("Keine Mindmap-Datei (Hauptthema fehlt).");
  // doppelte ids (z. B. kopierte Äste) neu vergeben
  const seen = new Set<string>();
  walk(root, (t) => { if (seen.has(t.id)) t.id = newId(); seen.add(t.id); });
  const view = VIEWS.some((v) => v.id === o.view) ? (o.view as ViewKind) : "mindmap";
  return { version: 1, title: typeof o.title === "string" ? o.title : root.text, view, root };
}
export const fileName = (d: StrukturDoc, ext: string) => `${(d.root.text || "mindmap").replace(/[^\wäöüÄÖÜß -]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "mindmap"}.${ext}`;

/* ---------- Zusammenführen (geteilter Link) ---------- */
/** Vergleichsschlüssel eines Asts: Groß-/Kleinschreibung und Leerzeichen egal */
export const topicKey = (s: string) => s.normalize("NFC").toLocaleLowerCase("de").replace(/\s+/g, " ").trim();

export interface MergeResult { doc: StrukturDoc; added: number; merged: number; notes: number }

/**
 * Geteilte Mindmap in die eigene einarbeiten: Äste mit gleichem Pfad (vom Hauptthema aus) werden
 * zusammengelegt, unbekannte Äste unter den tiefsten passenden Ast gehängt (grün markiert).
 * Von der eigenen Mindmap wird nichts gelöscht oder überschrieben; abweichende Angaben kommen
 * als Notiz „aus dem Link: …“ dazu.
 */
export function mergeDocs(mine: StrukturDoc, theirs: StrukturDoc): MergeResult {
  const doc: StrukturDoc = JSON.parse(JSON.stringify(mine));
  const res = { added: 0, merged: 0, notes: 0 };
  const used = new Set<string>();
  walk(doc.root, (t) => used.add(t.id));
  const cloneNew = (t: Topic): Topic => {
    const c: Topic = JSON.parse(JSON.stringify(t));
    walk(c, (x) => { if (used.has(x.id)) x.id = newId(); used.add(x.id); delete x.fresh; for (const k of ROOM_ONLY) delete x[k]; res.added++; });
    c.fresh = true;
    return c;
  };
  const FIELDS = ["note", "status", "start", "end", "owner", "link", "mark", "color", "shape"] as const;
  const LABEL: Record<string, string> = { note: "Notiz", status: "Status", start: "Beginn", end: "Ende", owner: "Wer", link: "Verknüpfung", mark: "Zeichen" };
  const mergeInto = (m: Topic, t: Topic) => {
    res.merged++;
    const diffs: string[] = [];
    if (t.who && !m.who && (!m.owner || m.owner === t.owner)) m.who = t.who;
    for (const f of FIELDS) {
      const a = m[f], b = t[f];
      if (b === undefined || b === "") continue;
      if (a === undefined || a === "") (m as unknown as Record<string, unknown>)[f] = b;
      else if (a !== b && f in LABEL && !(f === "note" && (a as string).includes(b as string))) diffs.push(`${LABEL[f]}: ${b}`);
    }
    if (diffs.length) {
      m.note = `${m.note ? m.note + "\n" : ""}aus dem Link: ${diffs.join(" · ")}`.slice(0, 5000);
      res.notes++;
    }
    for (const tc of t.children) {
      const k = topicKey(tc.text);
      const mc = k ? m.children.find((x) => topicKey(x.text) === k) : undefined;
      if (mc) mergeInto(mc, tc);
      else { m.children.push(cloneNew(tc)); if (m.collapsed) m.collapsed = false; }
    }
  };
  if (topicKey(doc.root.text) === topicKey(theirs.root.text)) mergeInto(doc.root, theirs.root);
  else doc.root.children.push(cloneNew(theirs.root)); // anderes Hauptthema: als eigener Ast dazu
  return { doc, ...res };
}

/** Was jemand in „Mein Betrieb“ oder auf der Tafel abgehakt, verschoben oder neu verteilt hat, in die Mindmap übernehmen. Zurück kommt, bis wohin das erledigt ist. */
export type Ticks = Record<string, { status?: string; start?: string; ende?: string; wer?: string; name?: string; am: string }>;
export function applyTicks(root: Topic, ticks: Ticks | undefined, since: string): { changed: boolean; until: string } {
  let changed = false, until = since;
  for (const [id, x] of Object.entries(ticks ?? {})) {
    if (x.am <= since) continue; if (x.am > until) until = x.am;
    const t = find(root, id); if (!t?.status) continue;
    const set = <K extends "status" | "start" | "end" | "who" | "owner">(k: K, v: Topic[K] | ""): void => { if ((t[k] ?? "") === v) return; if (v) t[k] = v; else delete t[k]; changed = true; };
    if (x.status === "offen" || x.status === "arbeit" || x.status === "erledigt") set("status", x.status);
    if (x.start !== undefined && x.ende !== undefined && [x.start, x.ende].every((d) => d === "" || /^\d{4}-\d{2}-\d{2}$/.test(d))) { set("start", x.start); set("end", x.ende); }
    if (x.wer !== undefined) { set("who", x.wer); set("owner", x.name ?? ""); }
  }
  return { changed, until };
}

/** grüne Markierung „neu aus dem Link“ entfernen */
export function clearFresh(root: Topic): number {
  let n = 0;
  walk(root, (t) => { if (t.fresh) { delete t.fresh; n++; } });
  return n;
}
