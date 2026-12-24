/** 3D-Ansicht der Leitungsplanung erst bei Bedarf laden (three.js ist groß). In Ruhe wird sie im Hintergrund geholt und öffnet dann sofort. */
import { whenIdle } from "../idle";
import type { View3dInfo } from "./view3d";

type Setup = typeof import("./view3d").setupView3d;
type View = ReturnType<Setup>;
const CLOSED: View3dInfo = { planes: 0, open: false, walls: 0, ceilings: 0, markers: [], ghosted: [], wallsShown: true, ceilingsShown: true, hiddenLevels: [], busy: false, envOn: false, labelsOn: false, dimsOn: true, dims: [] };

export function lazyView3d(...args: Parameters<Setup>) {
  const toast = args[2];
  let view: View | null = null, loading: Promise<View> | null = null, pulsed = 0, opening = false, label = "";
  const load = (): Promise<View> => (loading ??= import("./view3d").then((m) => {
    view = m.setupView3d(...args);
    if (label) view.closeText(label);
    if (Date.now() - pulsed < 60_000) view.pulse();
    return view;
  }, (e) => { loading = null; throw e; }));
  whenIdle(() => void import("./view3d").catch(() => { /* lädt dann beim Öffnen */ }), 2000);
  return {
    async open(): Promise<void> {
      if (opening) return;
      opening = true;
      try { const v = await load(); await v.open(); }
      catch { toast("Die 3D-Ansicht konnte nicht geladen werden. Bitte prüfe die Internetverbindung und versuche es noch einmal.", "error"); }
      finally { opening = false; }
    },
    close: () => view?.close(),
    closeText: (t: string) => { label = t; view?.closeText(t); },
    sync: () => view?.sync(),
    syncCamera: () => view?.syncCamera(),
    pulse: () => { pulsed = Date.now(); view?.pulse(); },
    info: (): View3dInfo => view?.info() ?? { ...CLOSED, busy: opening },
    look: (x: number, y: number, z: number) => view?.look(x, y, z),
    get camera() { return view?.camera ?? null; },
  };
}
