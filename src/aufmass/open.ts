/** Einstieg: wird erst beim Antippen von „Maß nehmen mit Kamera“ geladen. */
import { openAufmass, type AufmassHost } from "./app";
export { insertSurvey, legMarks, openOn, updateSurvey } from "./toPlan";
export { openPlanEdit } from "./planEdit";
export { emptySurvey } from "./survey";

export async function start(host: AufmassHost): Promise<void> {
  // Nur im Prüf-Build: gebautes Haus statt echter Kamera (fehlt in der veröffentlichten Seite)
  if (import.meta.env.VITE_AUFMASS_SIM) {
    const { SimTracker } = await import("./sim");
    const sim = localStorage.getItem("aufmass.sim") === "1" ? new SimTracker() : undefined;
    // „handy“: die echte Kamera-Steuerung mit nachgestelltem Video und Sensor
    if (localStorage.getItem("aufmass.sim") === "handy") Object.assign(window, { __phone: new SimTracker().phone() });
    Object.assign(window, { __sim: sim, __aufmass: openAufmass(host, sim) });
    return;
  }
  openAufmass(host);
}
