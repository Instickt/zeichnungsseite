/**
 * Montageplanung: Arbeitsschritte mit Zeitraum, Personal und Notizen.
 * Vorschläge aus der Planung enthalten nur Titel und Bauteile – Termine, Personal und Dauer
 * bleiben offen, bis der Nutzer sie einträgt.
 */
import { DEVICE_KIND, PIPE_KIND, MEDIUM } from "./elements";
import { newId, type AssemblyStep, type PlanProject } from "./model";

export function makeStep(title = "", scope = ""): AssemblyStep {
  return { id: newId("s"), title, scope, start: "", end: "", crew: null, staff: "", note: "", done: false };
}

/** Schritte aus den gezeichneten Bauteilen (nur, was es im Plan wirklich gibt). */
export function suggestSteps(p: PlanProject): AssemblyStep[] {
  const devices: string[] = [], pipeKinds = new Set<string>(), media = new Set<string>();
  let fittings = 0, cables = 0;
  for (const pg of p.pages) for (const e of pg.elements) {
    if (e.type === "device") devices.push(e.label || DEVICE_KIND[e.kind].label);
    else if (e.type === "pipe") pipeKinds.add(e.kind);
    else if (e.type === "duct" && e.medium === "kabel") cables++;
    else if (e.type === "duct") media.add(e.medium);
    else if (e.type === "fitting") fittings++;
  }
  const out: AssemblyStep[] = [];
  if (devices.length) out.push(makeStep("Geräte setzen und befestigen", devices.join(", ")));
  if (media.size) out.push(makeStep("Luftkanäle montieren", [...media].map((m) => MEDIUM[m as keyof typeof MEDIUM].label).join(", ") + (fittings ? ` inkl. ${fittings} Formteil${fittings > 1 ? "e" : ""}` : "")));
  if (cables) out.push(makeStep("Kabelkanäle montieren", `${cables} Kabelkanal-Zug${cables > 1 ? "e" : ""}`));
  const refr = [...pipeKinds].filter((k) => k.startsWith("kaelte"));
  if (refr.length) out.push(makeStep("Kältemittelleitungen verlegen", refr.map((k) => PIPE_KIND[k as keyof typeof PIPE_KIND].label).join(", ")));
  if (pipeKinds.has("kondensat")) out.push(makeStep("Kondensatleitungen verlegen", PIPE_KIND.kondensat.label));
  const other = [...pipeKinds].filter((k) => !k.startsWith("kaelte") && k !== "kondensat");
  if (other.length) out.push(makeStep("Weitere Rohrleitungen verlegen", other.map((k) => PIPE_KIND[k as keyof typeof PIPE_KIND].label).join(", ")));
  return out;
}

export interface AssemblyIssue { stepId: string; text: string }
/** Offene Angaben (blockieren nichts). */
export function assemblyIssues(steps: AssemblyStep[]): AssemblyIssue[] {
  const out: AssemblyIssue[] = [];
  for (const s of steps) {
    const name = s.title || "Schritt ohne Titel";
    if (!s.title.trim()) out.push({ stepId: s.id, text: "Titel fehlt" });
    if (!s.start) out.push({ stepId: s.id, text: `${name}: Termin offen` });
    if (s.crew === null && !s.staff.trim()) out.push({ stepId: s.id, text: `${name}: Personal offen` });
    if (s.start && s.end && s.end < s.start) out.push({ stepId: s.id, text: `${name}: Ende liegt vor dem Beginn` });
  }
  return out;
}

export const fmtDate = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : "";
};
export function period(s: Pick<AssemblyStep, "start" | "end">): string {
  if (!s.start && !s.end) return "offen";
  if (s.start && (!s.end || s.end === s.start)) return fmtDate(s.start);
  return `${fmtDate(s.start) || "offen"} – ${fmtDate(s.end) || "offen"}`;
}
export function crewText(s: AssemblyStep): string {
  const parts = [s.crew !== null ? `${s.crew} Pers.` : "", s.staff].filter(Boolean);
  return parts.join(", ") || "offen";
}

export function assemblyCsv(p: PlanProject): string {
  const q = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const lines = [
    ["Montageplan", p.meta.name, p.meta.object, `Planstand ${p.meta.revision}`].map(q).join(";"),
    q("Planungshilfe, nicht geprüft und nicht verbindlich."),
    "",
    ["Nr.", "Arbeitsschritt", "Bauteile / Bereich", "Beginn", "Ende", "Monteure", "Personal", "Notiz", "erledigt"].map(q).join(";"),
    ...p.assembly.steps.map((s, i) => [String(i + 1), s.title, s.scope, fmtDate(s.start), fmtDate(s.end), s.crew === null ? "offen" : String(s.crew), s.staff, s.note, s.done ? "ja" : "nein"].map(q).join(";")),
  ];
  if (p.assembly.notes.trim()) lines.push("", q("Hinweise zur Montage"), q(p.assembly.notes));
  return "﻿" + lines.join("\r\n") + "\r\n";
}
