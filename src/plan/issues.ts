/**
 * Hinweise für die Planung. Sie blockieren nichts, sondern sagen, was für eine
 * verlässliche Planung fehlt. Nichts wird automatisch ergänzt.
 */
import type { PlanPage, PlanProject } from "./model";
import { DEVICE_KIND } from "./elements";
import { networkOf } from "./network";

export interface PlanIssue {
  level: "missing" | "warning" | "info";
  text: string;
  /** id eines Eingabefelds, das beim Antippen fokussiert wird */
  field?: string;
  /** Element, um das es geht (zum Sortieren und Auswählen) */
  target?: string;
}

export function planIssues(p: PlanProject, page: PlanPage): PlanIssue[] {
  const out: PlanIssue[] = [];
  if (!p.meta.name.trim()) out.push({ level: "missing", text: "Projektname fehlt", field: "pl-meta-name" });
  if (!p.meta.object.trim()) out.push({ level: "missing", text: "Objekt / Baustelle fehlt", field: "pl-meta-object" });
  if (!p.meta.revision.trim()) out.push({ level: "missing", text: "Planstand fehlt (z. B. „A“), damit spätere Stände unterscheidbar bleiben", field: "pl-meta-revision" });
  if (!page.background) out.push({ level: "info", text: "Noch kein Hallenplan oder Foto eingefügt. Du kannst auch auf dem leeren Blatt in Millimetern zeichnen.", field: "pl-load-bg" });
  if (!page.calibration) out.push({ level: "missing", text: "Maßstab fehlt: Längen und Mengen bleiben offen, bis ein bekanntes Maß angegeben ist.", field: "pl-start-cal" });
  else if (page.calibration.method === "pdf-scale") out.push({ level: "warning", text: "Maßstab nur aus dem Planmaßstab des PDF. Bitte an einem bekannten Maß nachmessen." });
  else if (page.calibration.method === "image-size") out.push({ level: "info", text: "Maßstab aus der angegebenen Bildgröße. Hat das Bild einen Rand, stimmt er nicht genau – bitte an einem bekannten Maß nachprüfen." });
  const bg = page.background;
  if (page.kind === "photo" && bg) {
    if (bg.plane === null) out.push({ level: "warning", text: "Perspektive nur ungefähr entzerrt (Maße der Referenzfläche unbekannt). Längen sind nicht verlässlich." });
    if (page.calibration?.method === "rectified" && bg.plane) out.push({ level: "warning", text: "Maßstab aus der entzerrten Fläche: gilt nur in dieser Ebene. Was davor oder dahinter liegt, wird falsch gemessen." });
    else if (page.calibration && bg.plane === undefined) out.push({ level: "warning", text: "Foto nicht entzerrt: Maße sind nur in der Ebene der Referenzstrecke ungefähr richtig." });
  }
  // offene Angaben an Leitungen: nur zählen und benennen, nichts ergänzen
  let noDim = 0, noHeight = 0, noFittingDim = 0;
  for (const e of page.elements) {
    if (e.type === "pipe" && e.diameter === null && !e.dimension.trim()) noDim++;
    if (e.type === "duct" && (e.shape === "round" ? e.diameter === null : e.width === null || e.height === null)) noDim++;
    if ((e.type === "pipe" || e.type === "duct") && e.heights.start === null && e.heights.end === null) noHeight++;
    if (e.type === "fitting" && !e.dimension.trim()) noFittingDim++;
  }
  for (const d of page.elements) {
    if (d.type !== "device" || !DEVICE_KIND[d.kind].condensate) continue;
    const has = page.elements.some((x) => x.type === "pipe" && x.kind === "kondensat" && (x.deviceId === d.id || x.endDeviceId === d.id));
    if (!has) out.push({ level: "info", text: `${d.label || DEVICE_KIND[d.kind].label}: noch keine Kondensatleitung angeschlossen (falls nötig: Gerät auswählen, „Kondensatleitung anschließen“).`, target: d.id });
  }
  const net = networkOf(page);
  for (const s of net.systems) if (s.conflict) out.push({ level: "warning", text: `System ${s.name}: Die eingetragenen Fließrichtungen passen nicht zusammen.`, target: s.lines[0].id });
  for (const x of net.crossings) if (x.gap !== null && x.gap < 0) out.push({ level: "warning", text: `Zwei Leitungen stoßen nach den eingetragenen Höhen zusammen (${net.systemOf.get(x.a.id)?.name} und ${net.systemOf.get(x.b.id)?.name}).`, target: x.a.id });
  for (const c of net.changes) if (c.kind === "sprung") out.push({ level: "warning", text: `An einer Verbindung im System ${net.systemOf.get(c.line.id)?.name} passen die Höhen nicht zusammen.`, target: c.line.id });
  const emptyNotes = page.elements.filter((e) => e.type === "note" && !e.text.trim()).length;
  if (emptyNotes) out.push({ level: "info", text: `${emptyNotes} Hinweis${emptyNotes > 1 ? "e" : ""} ohne Text` });
  if (noDim) out.push({ level: "missing", text: `${noDim} Leitung${noDim > 1 ? "en" : ""} ohne Maß (Durchmesser bzw. Kanalmaß offen)` });
  if (noHeight) out.push({ level: "info", text: `${noHeight} Leitung${noHeight > 1 ? "en" : ""} ohne Höhenangabe. Höhen werden nie geschätzt, bitte bei Bedarf eintragen.` });
  if (noFittingDim) out.push({ level: "info", text: `${noFittingDim} Formteil${noFittingDim > 1 ? "e" : ""} ohne Maßangabe` });
  return out;
}
