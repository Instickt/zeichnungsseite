/** Bestätigung für Bestellung und Kündigung als PDF, entsteht im Browser des Lieferanten */
import { jsPDF } from "../pdf";
import type { Supplier } from "./config";
import { titleOf, meaning, moment, type LogEntry } from "./contract";

export function confirmPdf(e: LogEntry, s: Supplier): File {
  const d = new jsPDF({ unit: "mm", format: "a4" }), b = s.bill; let y = 30;
  const T = (t: string, size = 11, bold = false, gap = 6) => { d.setFont("helvetica", bold ? "bold" : "normal"); d.setFontSize(size); for (const l of d.splitTextToSize(t.replace(/\u00a0/g, " "), 170) as string[]) { d.text(l, 20, y); y += gap; } };
  T("Shop-BKB", 13, true); T("www.shop-bkb.de · Info@Shop-BKB.de · 0162 6049428", 10); y += 10;
  T(b?.firma || s.name, 11, true); if (b) for (const l of [b.strasse, b.ort, b.ust && `USt-IdNr. ${b.ust}`]) if (l) T(l); y += 12;
  T(`Bestätigung: ${titleOf(e)}`, 18, true, 9); y += 3;
  T(`Nummer: ${e.nr}`); T(`Eingegangen am: ${moment(e.at)}`); T(`Vertrag: ${e.kind === "auftrag" ? `Eigener Konfigurator für ${s.name}` : `${e.was ? `Konfigurator „${e.was}“` : e.konf ? "Konfiguratoren" : "Leitungsplaner"} für Kunden von ${s.name}`}`); y += 6;
  for (const l of meaning(e)) { T(l); y += 2; }
  return new File([d.output("blob")], `Bestaetigung-${e.kind === "gekuendigt" ? "Kuendigung" : e.kind === "auftrag" ? "Auftrag" : "Abo"}${e.konf ? "-Konfiguratoren" : ""}-${e.nr}.pdf`, { type: "application/pdf" });
}
