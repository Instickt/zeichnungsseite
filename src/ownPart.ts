/**
 * Eigene Teile aus dem 3D-CAD, aus der Baugruppe oder aus einer STEP- bzw. STL-Datei als fertiges Netz.
 * Gemeinsam für Gebäudeplanung und Leitungsplan. Alles wird auf dem Gerät gerechnet.
 * Ursprung vom Netz: Mitte der Unterkante, Vorderseite zeigt nach −y, Maße in mm.
 */
import { AsmClient } from "./asm/client";
import type { PartGeom } from "./asm/topo";
import { AUTOSAVE_DB, parse as parseAsm, type AsmDoc } from "./asm/model";
import { CadClient } from "./cad/client";
import { baseOf, thicknessOf } from "./cad/base";
import { loadAutosave } from "./storage";
import { readSTL } from "./cad/mesh";
import { packTriangles, type OwnMesh } from "./ownPartMesh";
export type { OwnMesh };

export const MAX_TRI = 150_000, DEFAULT_COLOR = "#a9b0b6";
export class OwnPartError extends Error {}


interface Piece { v: ArrayLike<number>; t: ArrayLike<number>; color?: string; pose?: { p: readonly number[]; q: readonly number[] } }
/** Teile zusammensetzen und auf die Mitte der Unterkante legen */
export function joinPieces(name: string, L: Piece[]): OwnMesh {
  const n = L.reduce((s, p) => s + p.t.length / 3, 0); if (!n) throw new OwnPartError("Das Teil ist leer.");
  if (n > MAX_TRI) throw new OwnPartError(`Das Teil ist zu fein aufgelöst (${Math.round(n / 1000)} Tausend Dreiecke, möglich sind ${MAX_TRI / 1000} Tausend). Blende kleine Teile wie Schrauben aus oder vereinfache es.`);
  const out = new Float32Array(n * 9), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], cols: [number, string][] = []; let o = 0;
  for (const p of L) { const c = p.color ?? DEFAULT_COLOR; if (cols[cols.length - 1]?.[1] !== c) cols.push([o / 9, c]); const q = p.pose?.q ?? [0, 0, 0, 1], m = p.pose?.p ?? [0, 0, 0], [x, y, z, w] = q as number[]; for (let i = 0; i < p.t.length; i++) { const k = p.t[i] * 3, a = p.v[k], b = p.v[k + 1], e = p.v[k + 2], tx = 2 * (y * e - z * b), ty = 2 * (z * a - x * e), tz = 2 * (x * b - y * a), P = [a + w * tx + y * tz - z * ty + m[0], b + w * ty + z * tx - x * tz + m[1], e + w * tz + x * ty - y * tx + m[2]]; for (let j = 0; j < 3; j++) { out[o++] = P[j]; if (P[j] < min[j]) min[j] = P[j]; if (P[j] > max[j]) max[j] = P[j]; } } }
  const s = max.map((v, i) => v - min[i]); if (!s.every((v) => Number.isFinite(v))) throw new OwnPartError("Das Teil enthält ungültige Maße."); if (Math.max(...s) > 100_000) throw new OwnPartError("Das Teil ist größer als 100 m. Stimmt die Einheit? Erwartet werden Millimeter.");
  for (let i = 0; i < out.length; i += 3) { out[i] -= (min[0] + max[0]) / 2; out[i + 1] -= (min[1] + max[1]) / 2; out[i + 2] -= min[2]; }
  const r = (v: number) => Math.max(0.1, Math.round(v * 100) / 100); return { name: name.slice(0, 80) || "Eigenes Bauteil", w: r(s[0]), d: r(s[1]), h: r(s[2]), tri: packTriangles(out), ...(cols.length > 1 || cols[0][1] !== DEFAULT_COLOR ? { cols } : {}) };
}

let asm: AsmClient | null = null, cad: CadClient | null = null;
const base = (f: string) => f.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
export const ACCEPT_PART = ".step,.stp,.stl,.json";
export async function fromFile(f: File): Promise<OwnMesh> {
  const ext = f.name.toLowerCase().split(".").pop() ?? ""; if (f.size > 40 * 1024 * 1024) throw new OwnPartError("Die Datei ist größer als 40 MB. Bitte gröber oder in Teilen exportieren.");
  if (ext === "stl") { const m = readSTL(new Uint8Array(await f.arrayBuffer())); return joinPieces(base(f.name), [{ v: m.vertices, t: m.triangles }]); }
  if (ext === "step" || ext === "stp") return stepMesh(base(f.name), await f.text());
  if (ext === "json") { let d: AsmDoc; try { d = parseAsm(await f.text()); } catch { throw new OwnPartError("Diese Datei enthält keine Baugruppe. Geeignet sind STEP, STL und Baugruppen aus bkbCAD X."); } return asmMesh(d); }
  throw new OwnPartError("Geeignet sind STEP, STL und Baugruppen aus bkbCAD X.");
}
async function stepMesh(name: string, text: string): Promise<OwnMesh> { asm ??= new AsmClient(); const r = await asm.request<{ geoms: PartGeom[] }>({ type: "import", key: `file:own${Date.now()}`, text }); return joinPieces(name, r.geoms.map((g) => ({ v: g.mesh.vertices, t: g.mesh.triangles }))); }

/* ---------- Baugruppe, die gerade offen ist ---------- */
async function readAsm(): Promise<AsmDoc | null> {
  const db = await new Promise<IDBDatabase | null>((res) => { const r = indexedDB.open(AUTOSAVE_DB, 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => res(r.result); r.onerror = () => res(null); }); if (!db) return null;
  const t = await new Promise<string | null>((res) => { const r = db.transaction("kv").objectStore("kv").get("current"); r.onsuccess = () => res((r.result as string | undefined) ?? null); r.onerror = () => res(null); }); db.close(); if (!t) return null; try { const d = parseAsm(t); return d.parts.length ? d : null; } catch { return null; }
}
export async function asmInfo(): Promise<{ name: string; parts: number } | null> { const d = await readAsm(); return d ? { name: d.title || "Baugruppe", parts: d.parts.filter((p) => !p.hidden).length } : null; }
export async function fromAssembly(): Promise<OwnMesh> { const d = await readAsm(); if (!d) throw new OwnPartError("Im Bereich „Baugruppen“ ist noch nichts offen."); return asmMesh(d); }
async function asmMesh(d: AsmDoc): Promise<OwnMesh> {
  asm ??= new AsmClient(); const geo = new Map<string, PartGeom>(), L: Piece[] = [], hiddenGroup = new Set(d.groups.filter((g) => (g as { hidden?: boolean }).hidden).map((g) => g.id)), run = Date.now().toString(36);
  for (const p of d.parts) {
    if (p.hidden || hiddenGroup.has((p as { group?: string }).group ?? "")) continue;
    if (!geo.has(p.geom)) { if (p.std) geo.set(p.geom, (await asm.request<{ geom: PartGeom }>({ type: "std", key: p.geom, spec: p.std })).geom); else { const k = p.geom.split("#")[0], f = d.files[k]; if (!f?.text) throw new OwnPartError(`Zu „${p.name}“ fehlt die STEP-Datei.`); const r = await asm.request<{ keys: string[]; geoms: PartGeom[] }>({ type: "import", key: `${k}~${run}`, text: f.text }); r.keys.forEach((x, i) => geo.set(x.replace(`~${run}`, ""), r.geoms[i])); } }
    const g = geo.get(p.geom); if (g) L.push({ v: g.mesh.vertices, t: g.mesh.triangles, color: p.color, pose: p.pose });
  }
  if (!L.length) throw new OwnPartError("In der Baugruppe ist kein Teil sichtbar."); L.sort((a, b) => ((a.color ?? "") < (b.color ?? "") ? -1 : 1)); return joinPieces(d.title || "Baugruppe", L);
}

/* ---------- Teil, das gerade im 3D-CAD offen ist ---------- */
export function cadInfo(): { name: string; steps: number } | null { const a = loadAutosave(); const m = a?.project.model3d; return m && m.features.length ? { name: a.project.meta.title || "Teil aus dem 3D-CAD", steps: m.features.length } : null; }
export async function fromCad(): Promise<OwnMesh> {
  const p = loadAutosave()?.project, m = p?.model3d; if (!p || !m) throw new OwnPartError("Im 3D-CAD ist noch kein Teil offen."); cad ??= new CadClient(); const b = baseOf(p), th = thicknessOf(p);
  const r = await cad.request<{ mesh: { vertices: ArrayLike<number>; triangles: ArrayLike<number> } }>({ type: "build", model: JSON.parse(JSON.stringify(m)), spec: b.spec, builtin: th ? { dicke: th } : {}, warnings: b.warnings, missing: b.missing, quality: { tolerance: 0.15, angular: 0.35 } }); if (!r.mesh?.triangles?.length) throw new OwnPartError("Das Teil im 3D-CAD lässt sich gerade nicht berechnen. Bitte dort zuerst fertigstellen."); return joinPieces(p.meta.title || "Teil aus dem 3D-CAD", [{ v: r.mesh.vertices, t: r.mesh.triangles }]);
}
