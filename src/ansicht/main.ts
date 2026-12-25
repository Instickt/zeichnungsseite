import "../dragPopups";
import "../style.css";
import "../bkb.css";
import "../plan/plan.css";
import "./ansicht.css";
import { codeFromHash, decodeShare } from "../share";
import { PageError, loadPage, pageFromHash } from "../plan/customerPage";
import { appPlan, appPlanFromHash } from "./appPlan";
import { startViewer, viewerMessage } from "./start";
import { loadShort, shortFromHash, shortLinksOn } from "../shortLink";
import "../mobile/shell";

/** Feste Kundenseite: laden und, solange sie offen ist, auf neuen Stand bringen */
async function livePage(l: { id: string; key: string }): Promise<void> {
  let at = 0;
  const load = async () => {
    const r = await loadPage(l, at);
    if (r) { at = r.at; await startViewer(JSON.stringify(r.payload)); }
  };
  try { await load(); }
  catch (e) {
    const s = e instanceof PageError ? e.status : 0;
    if (s === 410 || s === 404) viewerMessage("Seite nicht mehr verfügbar", "Diese Übersicht wurde abgeschaltet oder ist abgelaufen. Bitte beim Absender nach einem neuen Link fragen.");
    else viewerMessage("Seite kann nicht geladen werden", "Bitte die Internetverbindung prüfen und die Seite neu laden.");
    return;
  }
  // Nur nachsehen, solange jemand hinschaut; ein Fehler dabei stört nicht, der alte Stand bleibt stehen
  const again = () => { if (document.visibilityState === "visible" && !document.querySelector("dialog[open]")) void load().catch(() => { /* beim nächsten Mal */ }); };
  setInterval(again, 120_000);
  document.addEventListener("visibilitychange", again);
}
/** Plan, den ein Betrieb seinem Kunden in der Betriebs-App freigegeben hat; bleibt wie die feste Kundenseite aktuell */
async function appPage(l: { token: string; plan: string }): Promise<void> {
  const back = document.createElement("a"); back.className = "ansicht-back"; back.href = `/app/k/${l.token}`; back.textContent = "Zurück";
  let stand = "", busy = false;
  const load = async () => { const r = await appPlan(l, stand); if (r) { stand = r.stand; await startViewer(r.text); document.body.prepend(back); } };
  try { await load(); }
  catch (e) {
    if ((e as Error).message === "weg") viewerMessage("Plan nicht mehr da", "Dein Betrieb zeigt diesen Plan gerade nicht. Frag dort bitte nach.");
    else viewerMessage("Der Plan lädt gerade nicht", "Bitte prüf die Internetverbindung und lade die Seite in einer Minute neu.");
    document.body.prepend(back); return;
  }
  const again = () => { if (document.visibilityState === "visible" && !busy && !document.querySelector("dialog[open]")) { busy = true; void load().catch(() => { /* beim nächsten Mal */ }).finally(() => { busy = false; }); } };
  setInterval(again, 120_000); document.addEventListener("visibilitychange", again);
}
/** Vorschau im Programm: der Inhalt kommt vom umgebenden Fenster derselben Seite */
function previewPage(): void {
  addEventListener("message", (e) => { if (e.source === parent && e.origin === location.origin && typeof e.data?.bkbVorschau === "string") void startViewer(e.data.bkbVorschau); });
  parent.postMessage("bkb-vorschau", location.origin);
}

void (async () => {
  const fixed = pageFromHash(location.hash);
  if (fixed) return livePage(fixed);
  const app = appPlanFromHash(location.hash);
  if (app) return appPage(app);
  if (location.hash === "#vorschau" && parent !== window) return previewPage();
  let code = codeFromHash(location.hash);
  const short = shortFromHash(location.hash);
  if (!code && short && !shortLinksOn()) { viewerMessage("Ansicht nicht verfügbar", "Kurze Links sind gerade abgeschaltet. Bitte beim Absender einen neuen Link oder die Datei anfordern."); return; }
  if (!code && short) {
    try { code = await loadShort(short); }
    catch (e) {
      const gone = (e as Error).message === "gone";
      viewerMessage(gone ? "Ansicht nicht mehr da" : "Ansicht kann nicht geladen werden", gone ? "Diese 3D-Ansicht ist beim Speicherdienst nicht mehr vorhanden. Bitte beim Absender einen neuen Link anfordern." : "Der Plan konnte nicht geladen oder entschlüsselt werden. Bitte Internetverbindung prüfen oder beim Absender einen neuen Link anfordern.");
      return;
    }
  }
  if (!code) { viewerMessage("3D-Ansicht", "Diese Seite zeigt eine geteilte 3D-Ansicht eines Leitungsplans. Im Link fehlt der Plan – bitte den vollständigen Link verwenden."); return; }
  const f = await decodeShare(code);
  if (!f) { viewerMessage("Link unvollständig", "Der Link ist unvollständig oder beschädigt (vielleicht beim Kopieren abgeschnitten). Bitte nochmal schicken lassen."); return; }
  await startViewer(f.text);
})();