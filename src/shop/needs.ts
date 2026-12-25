/** Was der Plan braucht: aus der Stückliste, in einer Form, die sich mit Artikeln vergleichen lässt. Nichts wird ergänzt. */
import { computeBom, type BomRow } from "../plan/bom";
import type { DeviceKind, Pipe, PlanProject } from "../plan/model";
import { DEVICE_KIND } from "../plan/elements";
import { INCH } from "../klima/presets";

/** Rohrgröße: Zoll ('3/8') oder Außendurchmesser in mm, Wandstärke nur wenn angegeben */
export interface Size { inch?: string; d?: number; s?: number }
export type What =
  | { type: "pair"; suction: Size; liquid: Size }
  | { type: "cold"; size: Size }
  | { type: "drain"; size: Size }
  | { type: "power"; cores: string }
  | { type: "water"; size: Size; material: Material; drink: boolean }
  | { type: "floor"; size: Size }
  | { type: "cableduct"; w: number; h: number }
  | { type: "corner"; line: string; angle: number }
  | { type: "part"; part: "bogen" | "t-stueck" | "verbinder"; line: string; angle: number; size: Size; material: Material }
  | { type: "pump" } | { type: "bracket"; mount: "wand" | "boden"; /** schon gewählter Artikel des Lieferanten */ no?: string }
  /** Modell des Lieferanten; der Shop führt keine Geräte */
  | { type: "device"; kind: DeviceKind; no: string };
export type Material = "kupfer" | "verbund" | "edelstahl" | null;
export interface Need {
  key: string;
  text: string;
  spec: string;
  unit: "m" | "Stk";
  /** null = offen */
  qty: number | null;
  /** Einzellängen in mm, wie gezeichnet */
  pieces: number[];
  /** Darf eine Strecke aus mehreren Stücken bestehen (Wasserrohr mit Verbinder, nur Gesamtlänge bekannt)? */
  split: boolean;
  what: What | null;
  /** warum sich noch kein Artikel zuordnen lässt */
  open: string;
  /** Kabel oder Kondensatleitung, als Leitung gezeichnet (nicht aus dem Elektroplan) */
  along?: boolean;
  kind?: string;
  /** nicht gezeichnet, sondern zur Klimaleitung ergänzt */
  added?: boolean;
  /** kommt aus den Fragen vor dem Warenkorb (ask.ts) */
  asked?: boolean;
  /** Zeilen der Stückliste, die hier zusammengefasst sind */
  from?: string[];
}

const num = (s: string) => Number(s.replace(",", "."));
export function readSize(text: string, diameter: number | null = null): Size | null {
  const t = text.replace(/[”“″]/g, '"').trim(), i = /(\d+ )?(\d\/\d)\s*"/.exec(t);
  if (i) return { inch: ((i[1] ?? "") + i[2]).trim() };
  const m = /(\d+(?:[.,]\d+)?)\s*[×x*]\s*(\d+(?:[.,]\d+)?)/.exec(t);
  if (m) return { d: num(m[1]), s: num(m[2]) };
  if (/^DN\b/i.test(t)) return null; // Nennweite ist kein Außendurchmesser
  const n = /(\d+(?:[.,]\d+)?)/.exec(t), d = n ? num(n[1]) : diameter;
  if (!d) return null;
  const known = Object.entries(INCH).find(([, v]) => Math.abs(v - d) < 0.05);
  return known ? { inch: known[0].replace('"', "") } : { d };
}
export function materialOf(e: { material: string; dimension: string }): Material {
  const t = `${e.dimension} ${e.material}`;
  return /verbund|mehrschicht|pe-?x|pe-?rt/i.test(t) ? "verbund" : /edelstahl/i.test(t) ? "edelstahl" : /\bcu\b|kupfer/i.test(t) ? "kupfer" : null;
}
const cores = (e: Pipe): string => { const m = /(\d+)\s*[×xGg]\s*(\d+(?:[.,]\d+)?)/.exec(`${e.dimension} ${e.material}`); return m ? `${m[1]}x${m[2].replace(",", ".")}` : ""; };
const BENT = /^(part|fit|bend)\|bogen\|(rohr-)?(kaelte|elektro)/;
const NO_SIZE = "Größe im Plan noch offen", NO_LEN = "Länge noch offen, der Maßstab fehlt";

function lineWhat(r: BomRow): What | null {
  const { of: e, twin } = r.line!;
  if (e.type === "duct") return e.medium === "kabel" ? { type: "cableduct", w: e.width ?? 0, h: e.height ?? 0 } : null; // 0 = Größe offen, man wählt den Kanal dann selbst
  if (e.kind === "elektro") { const c = cores(e); return c ? { type: "power", cores: c } : null; }
  const size = readSize(e.dimension, e.diameter);
  if (!size) return null;
  if (twin) { const liquid = readSize(twin.dimension, twin.diameter); return liquid && { type: "pair", suction: size, liquid }; }
  if (e.kind.startsWith("kaelte")) return { type: "cold", size };
  if (e.kind === "kondensat") return { type: "drain", size };
  if (e.kind === "fussboden") return { type: "floor", size };
  if (e.kind === "trinkwasser" || /^(heizung|kaltwasser)/.test(e.kind)) return { type: "water", size, material: materialOf(e), drink: e.kind === "trinkwasser" };
  return null;
}
/** Leitungen und Kanäle, für die der Shop Artikel führt; bei allen anderen ist die offene Größe nicht der Grund */
const sold = (r: BomRow): boolean => { const e = r.line!.of; return e.type === "duct" ? e.medium === "kabel" : e.kind !== "abwasser" && e.kind !== "sonstige"; };

function partWhat(r: BomRow, lines: BomRow[]): What | null {
  const [head, kind, sub, spec = ""] = r.key.split("|");
  if (head === "mount") return { type: "bracket", mount: kind === "boden" ? "boden" : "wand", ...(sub ? { no: r.key.split("|").slice(2).join("|") } : {}) };
  if (head === "dev") return kind === "kondensatpumpe" ? { type: "pump" } : null;
  if (head === "bend") return kind === "kabel" ? { type: "corner", line: "kabel", angle: parseInt(sub) } : null;
  if (head !== "part" && head !== "fit") return null;
  const pipe = sub.replace(/^rohr-/, ""), line = pipe.startsWith("kaelte") ? "kaelte" : pipe === "kondensat" ? pipe : "wasser", dim = spec.replace(/^\d+°,?\s*/, ""), angle = kind === "bogen" ? parseInt(spec) || 90 : 0;
  // nur gleiche Größe an allen Anschlüssen; Reduzierungen sucht man besser selbst aus
  if ((kind !== "bogen" && kind !== "t-stueck" && kind !== "verbinder") || /\/ |auf|offen/.test(dim.replace(/\d\/\d/g, ""))) return null;
  const size = readSize(dim); if (!size) return null;
  const mine = lines.map((l) => l.line!.of).filter((e): e is Pipe => e.type === "pipe" && e.kind === pipe && dim.startsWith(e.dimension || "–"));
  return { type: "part", part: kind, line, angle, size, material: materialOf(mine.find((e) => materialOf(e)) ?? { dimension: dim, material: "" }) };
}

export interface Needs { items: Need[]; /** eingetragene Geräte, die der Shop nicht führt */ devices: number }
export function needsOf(p: PlanProject): Needs {
  const rows = computeBom(p).filter((r) => !r.excluded && r.qty !== 0), lines = rows.filter((r) => r.line), all: Need[] = [];
  let devices = 0;
  for (const r of rows) {
    // Elektroplan: Kabel gibt es im Shop, Schalter, Dosen und Sicherungen nicht
    if (r.key.startsWith("el|")) {
      const m = /^el\|Kabel\|NYM-J (\d)×([\d,]+)$/.exec(r.key); if (!m || r.qty === null) { if (/^el\|(Kabel|Daten)/.test(r.key)) all.push({ key: r.key, text: r.text, spec: r.spec, unit: "m", qty: r.qty, pieces: [], split: true, what: null, open: r.qty === null ? NO_LEN : "" }); continue; }
      all.push({ key: r.key, text: r.text, spec: r.spec, unit: "m", qty: r.qty, pieces: [r.qty * 1000], split: true, what: { type: "power", cores: `${m[1]}x${m[2].replace(",", ".")}` }, open: "" }); continue;
    }
    if (r.item) { all.push({ key: r.key, text: DEVICE_KIND[r.item.kind].label, spec: "im Plan gewählt", unit: "Stk", qty: r.qty, pieces: [], split: false, what: { type: "device", ...r.item }, open: "" }); continue; }
    if (r.key.startsWith("dev|") && !r.key.startsWith("dev|kondensatpumpe")) { devices += r.qty ?? 0; continue; }
    if (r.unit !== "m" && r.unit !== "Stk") continue; // Pauschalen
    // Klimaleitung, Kabel und Kondensatschlauch biegt man um die Ecke, dafür gibt es keine Winkel
    if (BENT.test(r.key)) continue;
    const base = { key: r.key, text: r.text, spec: r.spec, unit: r.unit === "m" ? "m" as const : "Stk" as const, qty: r.qty, pieces: [] as number[], split: false };
    if (r.line) {
      const what = lineWhat(r), drawn = r.status !== "geändert" && r.qty !== null && r.line.pieces.length > 0;
      const of = r.line.of; if (of.type === "pipe" && (of.kind === "elektro" || of.kind === "kondensat")) Object.assign(base, { along: true, kind: of.kind });
      all.push({ ...base, pieces: drawn ? r.line.pieces : r.qty === null ? [] : [r.qty * 1000], split: !drawn || what?.type === "water" || what?.type === "floor", what, open: r.qty === null ? NO_LEN : what || !sold(r) ? "" : NO_SIZE });
    } else if (r.manualId?.startsWith("fbh-")) {
      const size = readSize(r.spec);
      all.push({ ...base, pieces: r.qty === null ? [] : [r.qty * 1000], split: true, what: size && { type: "floor", size }, open: r.qty === null ? "Länge noch offen" : "" });
    } else {
      const what = r.manualId ? null : partWhat(r, lines);
      if (!what && /^part\|bogen\|kondensat/.test(r.key)) continue; // Schlauch ohne Größe
      if (what?.type === "bracket" || what?.type === "pump") base.spec = what.type === "bracket" && what.no ? "am Gerät gewählt" : "Bauart wählst du selbst";
      if (what?.type === "pump") base.text = "Kondensatpumpe"; // Namen der Geräte bleiben draußen
      all.push({ ...base, what, open: "" });
    }
  }
  // Gleicher Bedarf kommt aus denselben Rollen und Packungen: Vor- und Rücklauf, Heizkreise und Weg zum Verteiler, Bögen mehrerer Leitungen
  const items: Need[] = [];
  for (const n of all) {
    const first = n.what && !n.open ? items.find((x) => !x.open && x.what && !!x.along === !!n.along && JSON.stringify(x.what) === JSON.stringify(n.what)) : undefined;
    if (!first) { n.from = [n.key]; items.push(n.what && !n.open ? { ...n, key: `${n.along && n.kind === "elektro" ? "leitung|" : ""}${JSON.stringify(n.what)}` } : n); continue; }
    first.from!.push(n.key);
    first.qty = first.qty! + n.qty!; first.pieces = [...first.pieces, ...n.pieces]; first.split ||= n.split;
    if (first.what!.type === "floor") first.text = "Fußbodenheizung, Rohr"; else if (!first.text.includes(n.text)) first.text += ` und ${n.text}`;
  }
  return { items, devices };
}
