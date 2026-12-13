/**
 * Lokaler Assistent: prüft die Eingaben auf Lücken und Widersprüche und schlägt den nächsten Schritt vor.
 * Er läuft vollständig im Browser, sendet nichts weg, erfindet keine Werte und erklärt den Plan nie
 * für geprüft. Formulierungen sind Fragen/Hinweise, keine Fachaussagen.
 */
import { DEVICE_KIND, PIPE_KIND, polylineLength } from "./elements";
import { assemblyIssues } from "./assembly";
import { computeBom } from "./bom";
import type { Device, PlanElement, PlanPage, PlanProject } from "./model";

export type FindingLevel = "fehlt" | "prüfen" | "tipp";
export interface Finding {
  level: FindingLevel;
  text: string;
  pageId: string | null;
  elementId?: string;
  /** Eingabefeld, das beim „Zeigen“ fokussiert wird */
  field?: string;
  /** Dialog, der beim „Zeigen“ geöffnet wird */
  open?: "bom" | "assembly";
}

const elName = (e: PlanElement, page: PlanPage): string => {
  if (e.type === "device") return e.label || DEVICE_KIND[e.kind].label;
  if (e.type === "pipe") {
    const n = page.elements.filter((x) => x.type === "pipe" && x.kind === e.kind).indexOf(e) + 1;
    return `${PIPE_KIND[e.kind].label} ${n}`;
  }
  if (e.type === "duct") {
    const cable = e.medium === "kabel";
    return `${cable ? "Kabelkanal" : "Luftkanal"} ${page.elements.filter((x) => x.type === "duct" && (x.medium === "kabel") === cable).indexOf(e) + 1}`;
  }
  if (e.type === "fitting") return "Formteil";
  if (e.type === "note") return "Hinweis";
  return "Messstrecke";
};

export function assistantFindings(p: PlanProject): Finding[] {
  const out: Finding[] = [];
  const m = p.meta;
  if (!m.name.trim()) out.push({ level: "fehlt", text: "Projektname fehlt.", pageId: null, field: "pl-meta-name" });
  if (!m.object.trim()) out.push({ level: "fehlt", text: "Objekt / Baustelle fehlt.", pageId: null, field: "pl-meta-object" });
  if (!m.revision.trim()) out.push({ level: "fehlt", text: "Planstand fehlt.", pageId: null, field: "pl-meta-revision" });

  for (const page of p.pages) {
    const pid = page.id;
    const where = (t: string) => (p.pages.length > 1 ? `${page.name}: ${t}` : t);
    const relevant = page.elements.some((e) => e.type === "pipe" || e.type === "duct");
    if (!page.calibration && (relevant || page.background)) out.push({ level: "fehlt", text: where("Kein Maßstab – Längen und Mengen bleiben offen."), pageId: pid, field: "pl-start-cal" });
    if (page.calibration?.method === "pdf-scale") out.push({ level: "prüfen", text: where("Maßstab nur aus dem PDF-Planmaßstab. Stimmt er an einem bekannten Maß?"), pageId: pid });
    if (page.kind === "photo" && page.calibration && page.background?.plane === undefined) out.push({ level: "prüfen", text: where("Foto mit Maßstab, aber nicht entzerrt – Maße nur ungefähr."), pageId: pid });

    const devices = page.elements.filter((e): e is Device => e.type === "device");
    // doppelte Gerätebezeichnungen
    const seen = new Map<string, number>();
    for (const d of devices) if (d.label) seen.set(d.label, (seen.get(d.label) ?? 0) + 1);
    for (const [l, n] of seen) if (n > 1) out.push({ level: "prüfen", text: where(`Bezeichnung „${l}“ kommt ${n}-mal vor.`), pageId: pid, elementId: devices.find((d) => d.label === l)!.id });

    for (const e of page.elements) {
      const name = elName(e, page);
      const f = (level: FindingLevel, text: string, field?: string) => out.push({ level, text: where(`${name}: ${text}`), pageId: pid, elementId: e.id, field });
      if (e.type === "pipe") {
        if (e.diameter === null && !e.dimension.trim()) f("fehlt", "Durchmesser/Dimension offen.", "el-diameter");
        if (e.heights.start === null && e.heights.end === null) f("tipp", "keine Höhen eingetragen.", "el-h-start");
        if (page.calibration && polylineLength(e.points) < 50) f("prüfen", "sehr kurz (unter 5 cm) – versehentlich gezeichnet?");
        if (e.kind === "kondensat") {
          const { start, end } = e.heights;
          if (start !== null && end !== null && end > start) f("prüfen", "laut eingetragenen Höhen steigt die Leitung zum Ende hin an. Gefälle bzw. Kondensatpumpe prüfen.", "el-h-end");
          else if (start !== null && end !== null && end === start && (e.heights.vertical ?? 0) === 0) f("prüfen", "Anfang und Ende gleich hoch eingetragen. Ist Gefälle vorgesehen?", "el-h-end");
          else if (start === null || end === null) f("tipp", "für die Gefälleprüfung Höhe am Anfang und am Ende eintragen.", start === null ? "el-h-start" : "el-h-end");
        }
        if (e.kind.startsWith("kaelte") && !e.deviceId && !e.endDeviceId) f("tipp", "mit keinem Gerät verbunden. Beginnt oder endet sie an einem Gerät, dort ansetzen.");
      } else if (e.type === "duct") {
        if (e.shape === "round" ? e.diameter === null : e.width === null || e.height === null) f("fehlt", "Kanalmaß offen.", e.shape === "round" ? "el-diameter" : "el-width");
        if (e.flow === "none") f("tipp", "Strömungsrichtung nicht angegeben.", "el-flow");
        if (e.heights.start === null && e.heights.end === null) f("tipp", "keine Höhen eingetragen.", "el-h-start");
      } else if (e.type === "fitting") {
        if (!e.dimension.trim()) f("fehlt", "Maße des Formteils offen.", "el-dimension");
      } else if (e.type === "device") {
        if (!e.model.trim()) f("tipp", "Hersteller/Typ offen.", "el-model");
        if (e.mountHeight === null) f("tipp", "Montagehöhe offen.", "el-dev-mount");
        if (DEVICE_KIND[e.kind].condensate && !page.elements.some((x) => x.type === "pipe" && x.kind === "kondensat" && (x.deviceId === e.id || x.endDeviceId === e.id))) f("prüfen", "keine Kondensatleitung angeschlossen.");
        if ((e.kind === "wandgeraet" || e.kind === "kassette") && !page.elements.some((x) => x.type === "pipe" && x.kind.startsWith("kaelte") && (x.deviceId === e.id || x.endDeviceId === e.id))) f("tipp", "keine Kältemittelleitung angeschlossen (falls es ein Split-Gerät ist).");
      } else if (e.type === "note") {
        if (!e.text.trim()) f("fehlt", "Hinweis ohne Text.", "el-note-text");
      }
    }
    // gesperrt/ausgeblendet mit Inhalt
    const hidden = Object.entries(page.layers).filter(([, st]) => !st.visible).length;
    if (hidden) out.push({ level: "tipp", text: where(`${hidden} Ebene${hidden > 1 ? "n sind" : " ist"} ausgeblendet und erscheint nicht im Export.`), pageId: pid });
  }
  const openBom = computeBom(p).filter((r) => !r.excluded && r.status === "offen").length;
  if (openBom) out.push({ level: "fehlt", text: `Stückliste: ${openBom} Position${openBom > 1 ? "en" : ""} offen.`, pageId: null, open: "bom" });
  const asm = assemblyIssues(p.assembly.steps);
  if (asm.length) out.push({ level: "tipp", text: `Montageplanung: ${asm.length} offene Angabe${asm.length > 1 ? "n" : ""}.`, pageId: null, open: "assembly" });
  return out;
}

/** Vorschlag für den nächsten sinnvollen Schritt (eine Zeile). */
export function nextStep(p: PlanProject): string {
  const hasContent = p.pages.some((pg) => pg.elements.some((e) => e.type !== "measure"));
  const page = p.pages.find((x) => x.id === p.activePageId) ?? p.pages[0];
  if (page.kind === "plan" && !page.background && !hasContent) return "Hallenplan laden (PDF oder Bild) oder direkt auf dem leeren Blatt in Millimetern zeichnen.";
  if (page.background && !page.calibration) return "Maßstab festlegen: eine bekannte Strecke im Plan nachziehen und ihre Länge eintragen.";
  if (!hasContent) return "Geräte setzen (G) und Leitungen zeichnen (R für Rohrleitung, K für Luftkanal).";
  const f = assistantFindings(p);
  const first = f.find((x) => x.level === "fehlt") ?? f.find((x) => x.level === "prüfen");
  if (first) return `Als Nächstes: ${first.text}`;
  if (!p.revisions.length) return "Alles Nötige ist eingetragen. Zum Weitergeben: Export als PDF, danach den Planstand abschließen.";
  return "Keine offenen Punkte gefunden. Export als PDF oder Planstand abschließen.";
}

export const ASSISTANT_DISCLAIMER = "Der Assistent arbeitet nur auf diesem Gerät und schaut nach Lücken und Widersprüchen in deinen Eingaben. Er ergänzt keine Werte, ersetzt keine Fachplanung und erklärt den Plan nicht für geprüft oder verbindlich.";
