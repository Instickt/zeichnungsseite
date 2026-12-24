/**
 * PDF-Bibliothek erst bei Bedarf laden: Sie ist mit Abstand der größte Brocken und wurde früher bei jedem Öffnen mitgeladen.
 * Vor dem ersten `new jsPDF()` muss `await loadPdf()` stehen. Sobald die Seite in Ruhe ist, wird sie im Hintergrund geholt,
 * damit der Export danach sofort und auch ohne Internet geht.
 */
import { whenIdle } from "./idle";

type Lib = typeof import("jspdf");
export type jsPDF = import("jspdf").jsPDF;
export let jsPDF: Lib["jsPDF"];
export let GState: Lib["GState"];

let loading: Promise<void> | null = null;
export function loadPdf(): Promise<void> {
  loading ??= import("jspdf").then((m) => { jsPDF = m.jsPDF; GState = m.GState; }, () => {
    loading = null;
    throw new Error("Der PDF-Teil konnte nicht geladen werden. Bitte prüfe die Internetverbindung und versuche es noch einmal.");
  });
  return loading;
}
whenIdle(() => void loadPdf().catch(() => { /* lädt dann beim Export */ }), 3000);
