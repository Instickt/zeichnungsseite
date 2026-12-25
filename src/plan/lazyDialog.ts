/**
 * Großes Fenster (Angebot, Stückliste, Export …) erst laden, wenn es gebraucht wird. In Ruhe wird es im Hintergrund geholt und öffnet dann sofort.
 * `load` lädt das Modul und richtet das Fenster ein.
 */
import { whenIdle } from "../idle";

type Toast = (t: string, k?: "info" | "error") => void;

export function lazyDialog(load: () => Promise<{ open: () => void }>, toast: Toast): { open: () => void; /** geladenes Fenster, für Aufrufe mit Angaben */ get: () => Promise<{ open: () => void } | null> } {
  let dialog: { open: () => void } | null = null, loading: Promise<void> | null = null, wanted = false;
  const get = () => (loading ??= load().then((d) => { dialog = d; if (wanted) { wanted = false; d.open(); } }, () => {
    loading = null;
    if (wanted) toast("Das Fenster konnte nicht geladen werden. Bitte prüfe die Internetverbindung und versuche es noch einmal.", "error");
    wanted = false;
  }));
  whenIdle(() => void get(), 1000);
  return { get: async () => { await get(); return dialog; }, open: () => { if (dialog) { dialog.open(); return; } wanted = true; void get(); } };
}
