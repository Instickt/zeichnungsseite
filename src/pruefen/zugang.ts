/**
 * Prüf-Zugang (Wunsch des Betreibers, 23.12.2026): `planung.html?pruefen` öffnet Elektro und Heizung für einen Fachmann.
 * Alle anderen Bereiche lassen sich öffnen und ansehen, ihre Funktionen sind dort gesperrt. Gilt nur in diesem Tab,
 * `?pruefen=aus` beendet ihn. Ohne diesen Link ändert sich für Besucher nichts. Kein Eintrag in „Was ist neu?“.
 */
const KEY = "bkb-pruefen", AREA = "bkb-pruefen-bereich";
/** Bereiche der Leitungsplanung, in denen beim Prüfen alles geht */
export const REVIEW_OPEN: readonly string[] = ["elektro", "heizung"];

/** Was sagt die Adresse? null = nichts */
export function fromAddress(search: string): { on: boolean; area?: string } | null {
  const v = new URLSearchParams(search).get("pruefen");
  if (v === null) return null;
  return v === "aus" ? { on: false } : { on: true, ...(REVIEW_OPEN.includes(v) ? { area: v } : {}) };
}
/** Sind die Funktionen auf dieser Seite gesperrt? Die Startseite führt nur zu den Bereichen und bleibt frei. */
export const lockedAt = (page: string, area?: string): boolean => page !== "" && page !== "index" && !(page === "planung" && REVIEW_OPEN.includes(area ?? ""));
export const pageName = (path: string): string => path.split("/").pop()!.replace(/\.html$/, "");

let on = false;
if (typeof location !== "undefined" && typeof sessionStorage !== "undefined") {
  try {
    const a = fromAddress(location.search);
    if (a?.on) { sessionStorage.setItem(KEY, "1"); if (a.area) sessionStorage.setItem(AREA, a.area); }
    else if (a) { sessionStorage.removeItem(KEY); sessionStorage.removeItem(AREA); }
    // Kundenlinks der Lieferanten (`src/partner`) bleiben unter sich: dort gilt der Prüf-Zugang nie
    on = sessionStorage.getItem(KEY) === "1" && !new URLSearchParams(location.search).has("k") && !sessionStorage.getItem("bkbcadx.partner.code");
  } catch { on = fromAddress(location.search)?.on ?? false; }
}
export const reviewing = (): boolean => on;
/** Der Bereich wird beim Prüfen getrennt gemerkt, damit der eigene Stand des Besuchers bleibt, wie er war. */
export const reviewArea = (): string => { try { return sessionStorage.getItem(AREA) ?? "elektro"; } catch { return "elektro"; } };
export const keepReviewArea = (id: string): void => { try { sessionStorage.setItem(AREA, id); } catch { /* gilt dann nur bis zum Neuladen */ } };
