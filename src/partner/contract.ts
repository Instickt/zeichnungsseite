/** Bestätigung für Bestellung und Kündigung: gleiche Angaben im Fenster, im Verlauf und als PDF */
import { costs, forClients } from "./plans";
import { euro } from "./prices";

/** Eintrag im Verlauf, so wie ihn der Server festhält */
export interface LogEntry { nr: string; at: number; kind: "bestellt" | "zurueck" | "gekuendigt" | "wechsel" | "auftrag"; by: "lieferant" | "betreiber"; cent: number; max?: number; year?: boolean; from?: number; until?: number; test?: boolean; seen?: boolean; /** betrifft das Paket Konfiguratoren */ konf?: boolean; /** worum es beim Auftrag geht */ text?: string }
/** Rechnungsanschrift; sieht nur der Lieferant selbst und der Betreiber */
export interface Bill { firma: string; strasse: string; ort: string; ust: string; mail: string }
export const billOk = (b?: Bill): boolean => !!b && !!b.firma && !!b.strasse && !!b.ort;

export const TITLE: Record<LogEntry["kind"], string> = { bestellt: "Abo bestellt", zurueck: "Kündigung zurückgenommen", gekuendigt: "Abo gekündigt", wechsel: "Abo geändert", auftrag: "Eigener Konfigurator beauftragt" };
export const day = (t: number | string): string => new Date(t).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
export const moment = (t: number): string => `${day(t)}, ${new Date(t).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr`;
export const titleOf = (e: LogEntry): string => (e.konf && e.kind !== "auftrag" ? { bestellt: "Konfiguratoren bestellt", zurueck: "Konfiguratoren: Kündigung zurückgenommen", gekuendigt: "Konfiguratoren gekündigt", wechsel: "Konfiguratoren geändert" }[e.kind] : TITLE[e.kind]);
/** Was der Vorgang bedeutet, in ganzen Sätzen */
export function meaning(e: LogEntry): string[] {
  if (e.kind === "auftrag") return [`Wir bauen den Konfigurator nach deiner Beschreibung: ${e.text ?? ""}`, `Das kostet einmalig ${euro(e.cent)} netto, zuzüglich Umsatzsteuer.`, "Er erscheint nur in deinem Konto und über deinen Link, bei keinem anderen Lieferanten."];
  if (e.konf) return e.kind === "gekuendigt" ? [e.test ? `Dein kostenloser Test läuft bis zum ${day(e.until!)} weiter. Es wird nichts berechnet.` : `Es kommt kein neuer Monat mehr dazu. Der Link läuft noch bis zum ${day(e.until!)}.`, "Deine Artikel und Einstellungen bleiben gespeichert."]
    : [e.kind === "zurueck" ? "Das Paket läuft ohne Unterbrechung weiter." : `Der erste bezahlte Monat beginnt am ${day(e.from ?? e.at)}.`, `Das Paket kostet ${costs(e)}, zuzüglich Umsatzsteuer. Kunden und Artikel sind nicht begrenzt.`, "Du kannst jederzeit kündigen. Der Link läuft danach noch 30 Tage."];
  if (e.kind === "gekuendigt") return [
    e.test ? `Dein kostenloser Test läuft bis zum ${day(e.until!)} weiter. Es wird nichts berechnet.` : (e.until ?? 0) > e.at ? `Es kommt kein neuer Monat mehr dazu. Die Links deiner Kunden laufen noch bis zum ${day(e.until!)}.` : "Es kommt kein neuer Monat mehr dazu.",
    "Artikel, Kunden und Links bleiben gespeichert. Bestellst du wieder, geht es damit weiter.",
  ];
  const cost = `Enthalten sind ${forClients(e.max)}. Das kostet ${costs(e)}, zuzüglich Umsatzsteuer.`, start = day(e.from ?? e.at);
  if (e.year) return [`Das bezahlte Jahr beginnt am ${start}.`, cost, "Es endet nach einem Jahr von allein, du musst nicht kündigen. Vorher kannst du es hier verlängern."];
  if (e.kind === "wechsel") return [`Der neue Preis gilt ab dem ${start}.`, cost, "Du kannst jederzeit kündigen. Die Links laufen danach noch 30 Tage."];
  return [e.kind === "zurueck" ? "Dein Abo läuft ohne Unterbrechung weiter." : `Der erste bezahlte Monat beginnt am ${day(e.from ?? e.at)}.`, cost, "Du kannst jederzeit kündigen. Die Links laufen danach noch 30 Tage."];
}
