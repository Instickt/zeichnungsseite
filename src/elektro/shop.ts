/** Passende Artikel aus dem Shop zum Elektroplan. Nur Hinweise auf Suchseiten: Artikel, Größen und Preise stehen im Shop. */
import { searchUrl } from "../shop/catalog";
import type { Plan } from "./circuits";
import { isHome } from "./model";

export interface Tip { icon: string; title: string; text: string; url: string }
/** Der Warenkorb-Knopf fehlt oder ist aus, zum Beispiel für Kunden eines Lieferanten: dann gibt es auch keine Hinweise */
export const shopOn = (): boolean => { const b = document.getElementById("sc-open-btn"); return !!b && !b.hidden && !b.closest("[hidden]") && getComputedStyle(b).display !== "none"; };
export function tipsOf(p: Plan): Tip[] {
  const out: Tip[] = [], has = (re: RegExp) => p.site.devs.some((d) => re.test(d.kind)), m = p.circuits.filter((c) => c.cableName.startsWith("NYM")).reduce((s, c) => s + c.route.total, 0);
  if (has(/^(klima|waermepumpe)$/)) out.push({ icon: "el-machine", title: "Reparaturschalter", text: "Am Außengerät abschalten, ohne zum Verteiler zu laufen.", url: searchUrl("Reparaturschalter") });
  else out.push({ icon: "el-machine", title: "Klimagerät gleich mitplanen", text: isHome(p.site) ? "Kabel und Durchbruch lassen sich jetzt am leichtesten vorsehen." : "Büro, Serverraum oder Halle: der Stromkreis ist hier schnell ergänzt.", url: searchUrl("Klimagerät") });
  if (m) out.push({ icon: "cable", title: "Installationskabel NYM-J", text: `Im Plan liegen ${Math.ceil(m).toLocaleString("de-DE")} m.`, url: searchUrl("NYM-J") });
  if (p.site.trays.length) out.push({ icon: "cable", title: "Kabelrinnen und Ausleger", text: "Mit Bögen, Abzweigen und Deckeln.", url: searchUrl("Kabelrinne") });
  out.push({ icon: "el-circuit", title: "Klemmen und Abzweigdosen", text: "Verbindungsklemmen mit Hebel, Dosen, Aderendhülsen.", url: searchUrl(p.site.trays.length ? "Abzweigdose" : "Verbindungsklemme") });
  return out;
}
