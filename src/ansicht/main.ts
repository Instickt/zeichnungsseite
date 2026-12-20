import "../style.css";
import "../bkb.css";
import "../plan/plan.css";
import "./ansicht.css";
import { codeFromHash, decodeShare } from "../share";
import { startViewer, viewerMessage } from "./start";
import "../mobile/shell";

void (async () => {
  const code = codeFromHash(location.hash);
  if (!code) { viewerMessage("3D-Ansicht", "Diese Seite zeigt eine geteilte 3D-Ansicht eines Leitungsplans. Im Link fehlt der Plan – bitte den vollständigen Link verwenden."); return; }
  const f = await decodeShare(code);
  if (!f) { viewerMessage("Link unvollständig", "Der Link ist unvollständig oder beschädigt (vielleicht beim Kopieren abgeschnitten). Bitte nochmal schicken lassen."); return; }
  await startViewer(f.text);
})();
