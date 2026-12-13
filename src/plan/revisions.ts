/** Planstände: aktuellen Stand abschließen (einfrieren), Unterschiede zählen, Bezeichnung hochzählen. */
import type { PlanPage, PlanProject, PlanRevision } from "./model";
import { newId } from "./model";

/** Vorschlag für den nächsten Stand: A → B, Z → AA, „Index 2“ → „Index 3“; sonst leer (selbst eintragen). */
export function nextRevisionName(cur: string): string {
  const t = cur.trim();
  if (!t) return "A";
  if (/^[A-Z]+$/.test(t)) {
    const chars = t.split("");
    let i = chars.length - 1;
    while (i >= 0) {
      if (chars[i] !== "Z") { chars[i] = String.fromCharCode(chars[i].charCodeAt(0) + 1); return chars.join(""); }
      chars[i] = "A";
      i--;
    }
    return "A" + chars.join("");
  }
  if (/^[a-z]+$/.test(t)) return nextRevisionName(t.toUpperCase()).toLowerCase();
  const m = /^(.*?)(\d+)$/.exec(t);
  if (m) return `${m[1]}${String(Number(m[2]) + 1).padStart(m[2].length, "0")}`;
  return "";
}

/** Kopie des aktuellen Stands als abgeschlossener Planstand. */
export function freezeRevision(p: PlanProject, note: string, savedAt: string): PlanRevision {
  const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
  return { id: newId("v"), revision: p.meta.revision, date: p.meta.date, note, savedAt, meta: clone(p.meta), unit: p.unit, pages: clone(p.pages), bom: clone(p.bom) };
}

export interface RevisionDiff { added: number; removed: number; changed: number; pagesAdded: number; pagesRemoved: number }

/** Unterschiede zwischen zwei Ständen (Elemente über ihre Kennung zugeordnet). */
export function diffPages(oldPages: PlanPage[], newPages: PlanPage[]): RevisionDiff {
  const d: RevisionDiff = { added: 0, removed: 0, changed: 0, pagesAdded: 0, pagesRemoved: 0 };
  const oldEls = new Map<string, string>(), newEls = new Map<string, string>();
  for (const pg of oldPages) for (const e of pg.elements) oldEls.set(e.id, JSON.stringify(e));
  for (const pg of newPages) for (const e of pg.elements) newEls.set(e.id, JSON.stringify(e));
  for (const [id, j] of newEls) {
    const o = oldEls.get(id);
    if (o === undefined) d.added++;
    else if (o !== j) d.changed++;
  }
  for (const id of oldEls.keys()) if (!newEls.has(id)) d.removed++;
  const oldIds = new Set(oldPages.map((p) => p.id)), newIds = new Set(newPages.map((p) => p.id));
  for (const id of newIds) if (!oldIds.has(id)) d.pagesAdded++;
  for (const id of oldIds) if (!newIds.has(id)) d.pagesRemoved++;
  return d;
}

export function diffText(d: RevisionDiff): string {
  const parts = [`${d.added} neu`, `${d.changed} geändert`, `${d.removed} entfernt`];
  if (d.pagesAdded) parts.push(`${d.pagesAdded} Blatt neu`);
  if (d.pagesRemoved) parts.push(`${d.pagesRemoved} Blatt entfernt`);
  return parts.join(", ");
}

/** Projekt so, wie es beim Abschließen des Stands war (für „als Datei speichern“). */
export function projectAtRevision(p: PlanProject, revId: string): PlanProject | null {
  const i = p.revisions.findIndex((r) => r.id === revId);
  if (i < 0) return null;
  const r = p.revisions[i];
  return { ...JSON.parse(JSON.stringify({ meta: r.meta, unit: r.unit, pages: r.pages, bom: r.bom })), format: p.format, version: p.version, activePageId: r.pages[0].id, revisions: JSON.parse(JSON.stringify(p.revisions.slice(0, i))), assembly: JSON.parse(JSON.stringify(p.assembly)) };
}
