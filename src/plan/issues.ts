/**
 * Hinweise für die Planung. Sie blockieren nichts, sondern sagen, was für eine
 * verlässliche Planung fehlt. Nichts wird automatisch ergänzt.
 */
import type { PlanPage, PlanProject } from "./model";

export interface PlanIssue {
  level: "missing" | "warning" | "info";
  text: string;
  /** id eines Eingabefelds, das beim Antippen fokussiert wird */
  field?: string;
}

export function planIssues(p: PlanProject, page: PlanPage): PlanIssue[] {
  const out: PlanIssue[] = [];
  if (!p.meta.name.trim()) out.push({ level: "missing", text: "Projektname fehlt", field: "pl-meta-name" });
  if (!p.meta.object.trim()) out.push({ level: "missing", text: "Objekt / Baustelle fehlt", field: "pl-meta-object" });
  if (!p.meta.revision.trim()) out.push({ level: "missing", text: "Planstand fehlt (z. B. „A“), damit spätere Stände unterscheidbar bleiben", field: "pl-meta-revision" });
  if (page.kind === "plan" && !page.background) out.push({ level: "info", text: "Noch kein Hallenplan geladen. Du kannst auch auf dem leeren Blatt in Millimetern zeichnen.", field: "pl-load-bg" });
  if (page.kind === "photo" && !page.background) out.push({ level: "info", text: "Noch kein Foto geladen.", field: "pl-load-bg" });
  if (!page.calibration) out.push({ level: "missing", text: "Maßstab fehlt: Längen und Mengen bleiben offen, bis ein bekanntes Maß angegeben ist.", field: "pl-start-cal" });
  else if (page.calibration.method === "pdf-scale") out.push({ level: "warning", text: "Maßstab nur aus dem Planmaßstab des PDF. Bitte an einem bekannten Maß nachmessen." });
  if (page.kind === "photo" && page.calibration) out.push({ level: "warning", text: "Foto nicht entzerrt: Maße sind nur in der Ebene der Referenzstrecke ungefähr richtig." });
  return out;
}
