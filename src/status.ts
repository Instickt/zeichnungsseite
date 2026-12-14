/**
 * Zeichnungsstatus. Die App setzt „fachlich geprüft“ nie selbst – nur der
 * Nutzer kann eine Prüfung eintragen, und sie verfällt bei jeder inhaltlichen Änderung.
 */
import { findIssues } from "./measure";
import type { Project } from "./model";

export type DrawingStatus = "missing" | "draft" | "changed-after-review" | "reviewed";

export const STATUS_LABEL: Record<DrawingStatus, string> = {
  missing: "Angaben fehlen",
  draft: "Entwurf",
  "changed-after-review": "Entwurf - nach Prüfung geändert",
  reviewed: "Fachlich geprüft",
};

/** Einfacher, stabiler Fingerabdruck (FNV-1a) über alle zeichnungsrelevanten Inhalte. */
export function fingerprint(p: Project): string {
  const relevant = JSON.stringify(p.part === "shaft"
    ? { part: p.part, meta: { ...p.meta, thickness: null }, shaft: p.shaft, sheet: p.sheet }
    : p.part === "disc"
      ? { part: p.part, meta: p.meta, disc: p.disc, sheet: p.sheet }
      : { meta: p.meta, shapes: p.shapes.filter((s) => s.origin === "user"), sheet: p.sheet, ...(p.lines?.length ? { lines: p.lines } : {}) },
    // Fixierung und Gruppen ändern den Inhalt der Zeichnung nicht
    (k, v) => (k === "locked" || k === "group" ? undefined : v));
  let h = 0x811c9dc5;
  for (let i = 0; i < relevant.length; i++) {
    h ^= relevant.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

export function drawingStatus(p: Project): DrawingStatus {
  const issues = findIssues(p, (mm) => `${mm}`);
  const incomplete = issues.some((i) => i.level === "missing" || i.level === "limit");
  if (incomplete) return "missing";
  if (!p.review) return "draft";
  return p.review.fingerprint === fingerprint(p) ? "reviewed" : "changed-after-review";
}
