/** Einstieg: wird erst beim Antippen von „Maß nehmen mit Kamera“ geladen. */
import { openAufmass, type AufmassHost } from "./app";
export { insertSurvey } from "./toPlan";

export async function start(host: AufmassHost): Promise<void> {
  // Nur im Prüf-Build: gebautes Haus statt echter Kamera (fehlt in der veröffentlichten Seite)
  if (import.meta.env.VITE_AUFMASS_SIM) {
    const { SimTracker } = await import("./sim");
    const sim = localStorage.getItem("aufmass.sim") ? new SimTracker() : undefined;
    Object.assign(window, { __sim: sim, __aufmass: openAufmass(host, sim) });
    return;
  }
  openAufmass(host);
}
