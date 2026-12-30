/**
 * Verzeichnis aller Befehle aus allen Bereichen für „Befehl suchen“.
 * Gelesen wird direkt aus den Menübändern der Seiten – ein neuer Knopf dort steht damit von selbst in der Suche.
 * Wird erst nach dem Start der Seite nachgeladen (siehe ribbon.ts).
 */
import zeichnen from "../zeichnen.html?raw";
import baugruppe from "../baugruppe.html?raw";
import planung from "../planung.html?raw";
import gebaeude from "../gebaeude.html?raw";
import struktur from "../struktur.html?raw";
import kuehllast from "../kuehllast.html?raw";
import { liveOn } from "./live/config";
import { buttonSelector, describe } from "./commandJump";

export interface AreaCommand { area: string; label: string; hint: string; icon: string; sel: string }

/** Seite → Bereich (Kennung des Reiters oben); in zeichnen.html gehört das Register „3D-CAD“ zum eigenen Bereich */
const PAGES: [string, string][] = [["area-2d", zeichnen], ["area-asm", baugruppe], ["area-plan", planung], ["area-house", gebaeude], ["area-struktur", struktur], ["area-cooling", kuehllast]];

let cache: AreaCommand[] | null = null;
export function allCommands(): AreaCommand[] {
  if (cache) return cache;
  const out: AreaCommand[] = [];
  for (const [area, html] of PAGES) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    for (const b of doc.querySelectorAll<HTMLButtonElement>(".bkb-bar button.rb")) {
      const sel = buttonSelector(b);
      if (!sel || (b.classList.contains("live-green") && !liveOn())) continue; // „Gemeinsam“ nur, wenn es Räume gibt
      const is3d = ["model3d", "fem"].includes(b.closest<HTMLElement>("[data-ribbon-panel]")?.dataset.ribbonPanel ?? "");
      out.push({ area: is3d ? "area-3d" : area, ...describe(b), icon: b.dataset.icon ?? "", sel });
    }
  }
  return (cache = out);
}
