import "../dragPopups";
import "../style.css";
import "../bkb.css";
import "../plan/plan.css";
import "./ansicht.css";
import { codeFromHash, decodeShare } from "../share";
import { startViewer, viewerMessage } from "./start";
import { loadShort, shortFromHash, shortLinksOn } from "../shortLink";
import "../mobile/shell";

void (async () => {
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