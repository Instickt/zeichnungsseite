/**
 * Stückliste der Baugruppe: Teile mit derselben Geometrie (Instanzen) werden zusammengezählt, Normteile nach Norm,
 * Größe und Ausführung. Als Gesamtliste oder gegliedert nach Unterbaugruppen. Gewichte tragen immer ihre Herkunft:
 * berechnet (Volumen × Dichte), eingegeben oder geschätzt (Werkstoff fehlt bzw. Normteil vereinfacht dargestellt).
 */
import { baseName, itemKey, treeOf, type AsmDoc, type AsmPart, type TreeNode } from "./model";
import { KIND_INFO, stdExec, stdMaterial, stdNorm } from "./normteile";
import type { PartGeom } from "./topo";
import { add, scale, tp, type V3 } from "./vec";
import type { Cell, Sheet } from "./xlsx";

export type MassSource = "berechnet" | "eingegeben" | "geschätzt" | "";
export interface BomRow {
  pos: number;
  /** Position in der gegliederten Liste, z. B. 2.1 */
  tag: string;
  level: number;
  key: string;
  /** Unterbaugruppe statt Bauteil */
  group?: string;
  qty: number;
  no: string;
  name: string;
  material: string;
  /** Norm und Größe bzw. Dateiname */
  norm: string;
  exec: string;
  /** Gewicht je Stück in kg */
  mass: number | null;
  massSrc: MassSource;
  color: string;
  std: boolean;
  parts: string[];
}
type Geom = (k: string) => PartGeom | undefined;

/** Werkstoffdichte, die ohne Angabe angenommen wird (Baustahl) */
export const ASSUMED = 7.85;
export function massOf(doc: AsmDoc, p: AsmPart, geom: Geom): { mass: number | null; src: MassSource; material: string } {
  const it = doc.items[itemKey(p)], g = geom(p.geom);
  const mat = p.std && !it?.material ? stdMaterial(p.std) : it?.material ? { name: it.material, density: it.density } : null;
  if (it?.mass) return { mass: it.mass, src: "eingegeben", material: mat?.name ?? "" };
  if (!g) return { mass: null, src: "", material: mat?.name ?? "" };
  const kg = (d: number) => (Math.abs(g.volume) * d) / 1e6;
  if (mat && mat.density) return { mass: kg(mat.density), src: p.std ? "geschätzt" : "berechnet", material: mat.name };
  if (mat) return { mass: null, src: "", material: mat.name }; // Werkstoff ohne Dichte: kein Gewicht erfinden
  return { mass: kg(ASSUMED), src: "geschätzt", material: "" };
}
/** gleiche Stücklisten-Position? */
export const bomKey = itemKey;
export const partTitle = (doc: AsmDoc, p: AsmPart): string => doc.items[itemKey(p)]?.name ?? (p.std ? KIND_INFO[p.std.kind].name : baseName(p.name));

function rowOf(doc: AsmDoc, p: AsmPart, geom: Geom): BomRow {
  const m = massOf(doc, p, geom);
  return { pos: 0, tag: "", level: 0, key: bomKey(p), qty: 1, no: doc.items[itemKey(p)]?.no ?? "", name: partTitle(doc, p), material: m.material, norm: p.std ? stdNorm(p.std) : (p.file ?? ""), exec: p.std ? stdExec(p.std) : "", mass: m.mass, massSrc: m.src, color: p.color, std: !!p.std, parts: [p.id] };
}
/** eigene Teile zuerst, dann Normteile – sonst in Baum-Reihenfolge */
function collect(doc: AsmDoc, parts: AsmPart[], geom: Geom): BomRow[] {
  const map = new Map<string, BomRow>();
  for (const p of parts) { const k = bomKey(p), e = map.get(k); if (e) { e.qty++; e.parts.push(p.id); } else map.set(k, rowOf(doc, p, geom)); }
  return [...map.values()].sort((a, b) => Number(a.std) - Number(b.std));
}
const flat = (nodes: TreeNode[]): AsmPart[] => nodes.flatMap((n) => (n.kind === "part" ? [n.part] : flat(n.children)));

/** Gesamtliste: jedes Bauteil einmal mit der Menge aus der ganzen Baugruppe */
export function bomTotal(doc: AsmDoc, geom: Geom): BomRow[] {
  return collect(doc, flat(treeOf(doc)), geom).map((r, i) => ({ ...r, pos: i + 1, tag: String(i + 1) }));
}
/** Nach Unterbaugruppen gegliedert; gleiche Unterbaugruppen (gleicher Name und Inhalt) zählen als Menge */
export function bomTree(doc: AsmDoc, geom: Geom): BomRow[] {
  const sig = (nodes: TreeNode[]): string => nodes.map((n) => (n.kind === "part" ? bomKey(n.part) : `{${baseName(n.group.name)}:${sig(n.children)}}`)).sort().join("|");
  const out: BomRow[] = [];
  let pos = 0;
  const level = (nodes: TreeNode[], tag: string, depth: number) => {
    let n = 0;
    const groups = new Map<string, { row: BomRow; children: TreeNode[] }>();
    for (const g of nodes) {
      if (g.kind !== "group") continue;
      const k = `${baseName(g.group.name)}:${sig(g.children)}`, ids = flat(g.children).map((p) => p.id), e = groups.get(k);
      if (e) { e.row.qty++; e.row.parts.push(...ids); continue; }
      const kids = flat(g.children).map((p) => massOf(doc, p, geom)), srcs = new Set(kids.map((x) => x.src));
      const mass = kids.length && kids.every((x) => x.mass !== null) ? kids.reduce((s, x) => s + x.mass!, 0) : null;
      groups.set(k, { children: g.children, row: { pos: 0, tag: "", level: depth, key: k, group: g.group.id, qty: 1, no: "", name: baseName(g.group.name), material: "", norm: "Unterbaugruppe", exec: "", mass, massSrc: mass === null ? "" : srcs.has("geschätzt") ? "geschätzt" : srcs.has("eingegeben") ? "eingegeben" : "berechnet", color: "", std: false, parts: ids } });
    }
    const push = (r: BomRow) => { const t = tag + ++n; out.push({ ...r, pos: ++pos, tag: t, level: depth }); return t; };
    for (const g of groups.values()) level(g.children, `${push(g.row)}.`, depth + 1);
    for (const r of collect(doc, nodes.filter((x) => x.kind === "part").map((x) => (x as { part: AsmPart }).part), geom)) push(r);
  };
  level(treeOf(doc), "", 0);
  return out;
}

export interface MassSum { mass: number; missing: number; src: MassSource; center: V3 | null }
/** Gesamtgewicht und Schwerpunkt (Schwerpunkt der Teile aus dem Anzeige-Netz) */
export function totalMass(doc: AsmDoc, geom: Geom): MassSum {
  let mass = 0, missing = 0, est = false, typed = false, c: V3 = [0, 0, 0];
  for (const p of doc.parts) {
    const m = massOf(doc, p, geom), g = geom(p.geom);
    if (m.mass === null || !g) { missing++; continue; }
    est ||= m.src === "geschätzt"; typed ||= m.src === "eingegeben";
    mass += m.mass; c = add(c, scale(tp(p.pose, centroid(g)), m.mass));
  }
  return { mass, missing, src: est ? "geschätzt" : typed ? "eingegeben" : "berechnet", center: mass > 0 && !missing ? scale(c, 1 / mass) : null };
}
const cents = new WeakMap<PartGeom, V3>();
/** Schwerpunkt eines Teils in Bauteil-Koordinaten (gleichmäßige Dichte) */
export function centroid(g: PartGeom): V3 {
  const hit = cents.get(g);
  if (hit) return hit;
  const P = g.mesh.vertices, T = g.mesh.triangles, c: V3 = [0, 0, 0];
  let v = 0;
  for (let i = 0; i < T.length; i += 3) {
    const [a, b, d] = [T[i] * 3, T[i + 1] * 3, T[i + 2] * 3];
    const w = P[a] * (P[b + 1] * P[d + 2] - P[b + 2] * P[d + 1]) + P[a + 1] * (P[b + 2] * P[d] - P[b] * P[d + 2]) + P[a + 2] * (P[b] * P[d + 1] - P[b + 1] * P[d]);
    v += w;
    for (let k = 0; k < 3; k++) c[k] += (w * (P[a + k] + P[b + k] + P[d + k])) / 4;
  }
  const out: V3 = Math.abs(v) > 1e-9 ? scale(c, 1 / v) : scale(add(g.bbox[0], g.bbox[1]), 0.5);
  cents.set(g, out);
  return out;
}

export const kg = (m: number | null): string => (m === null ? "–" : m < 0.1 ? `${(m * 1000).toLocaleString("de-DE", { maximumFractionDigits: m < 0.01 ? 2 : 1 })} g` : `${m.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 3 })} kg`);
export const BOM_HEAD = ["Pos", "Menge", "Benennung", "Teilnummer", "Werkstoff", "Norm / Datei", "Ausführung", "Gewicht je Stück (kg)", "Gewicht gesamt (kg)", "Gewicht: Herkunft"];
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
export const bomCells = (r: BomRow): Cell[] => [r.tag, r.qty, r.name, r.no, r.material, r.norm, r.exec, r.mass === null ? null : r4(r.mass), r.mass === null ? null : r4(r.mass * r.qty), r.massSrc];
export function bomCsv(rows: BomRow[]): string {
  // Zellen, die Excel als Formel lesen würde, mit Hochkomma entschärfen
  const q = (v: Cell) => { if (v === null) return ""; if (typeof v === "number") return String(v).replace(".", ","); const s = /^[=+\-@\t]/.test(v) ? `'${v}` : v; return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return "\ufeff" + [BOM_HEAD.join(";"), ...rows.map((r) => bomCells(r).map(q).join(";"))].join("\r\n");
}
export function bomSheet(name: string, rows: BomRow[], sum: MassSum): Sheet {
  const cells = rows.map((r) => { const c = bomCells(r); if (/^\d+$/.test(r.tag)) c[0] = Number(r.tag); return c; });
  return { name, head: BOM_HEAD, rows: cells, widths: [8, 8, 36, 16, 24, 26, 18, 20, 20, 18], foot: ["", null, "Gesamtgewicht", "", "", "", "", null, r4(sum.mass), sum.missing ? `${sum.missing} Teile ohne Gewicht` : sum.src] };
}
