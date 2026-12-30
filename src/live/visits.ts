/**
 * Besuche zählen, ohne jemanden wiederzuerkennen: keine Cookies, nichts wird auf dem Gerät gespeichert, keine Namen,
 * keine Inhalte. Jedes geöffnete Fenster bekommt eine Zufallsnummer, die nur im Arbeitsspeicher liegt, und meldet
 * sich ab und zu beim eigenen Live-Server, solange es sichtbar ist. Ein Besuch zählt, wenn jemand von außen kommt.
 * Wer im Browser „Nicht verfolgen“ eingestellt hat, wird nicht gezählt, der Betreiber selbst auch nicht. Im Windows-Programm
 * wird nie gezählt, weil man dort nicht widersprechen kann.
 */
import { LIVE } from "./config";
import { initCountInfo } from "./countInfo";
import { loadCreds } from "./operator";

export type VisitArea = "start" | "zeichnen" | "baugruppe" | "mindmap" | "leitungsplan" | "kuehllast" | "besprechung" | "gebaeude";

/** kommt der Besuch von außen (nicht von einer anderen Seite des Programms)? */
export function fromOutside(referrer: string, here: string): boolean {
  if (!referrer) return true;
  try { const r = new URL(referrer), l = new URL(here), dir = (p: string) => p.slice(0, p.lastIndexOf("/") + 1); return r.origin !== l.origin || !r.pathname.startsWith(dir(l.pathname)); } catch { return true; }
}
/** soll dieses Fenster gezählt werden? */
export function mayCount(o: { api: string; host: string; dnt: boolean; robot: boolean; operator: boolean; desktop?: boolean }): boolean {
  const local = /^(localhost|127\.|\[::1\])/.test(o.host);
  return !!o.api && !o.dnt && !o.robot && !o.operator && !o.desktop && (!local || /\/\/(localhost|127\.)/.test(o.api));
}

export function countVisit(area: VisitArea): void {
  initCountInfo();
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  let operator = false; try { operator = !!loadCreds(); } catch { /* kein Speicher */ }
  if (!mayCount({ api: LIVE.api, host: location.host, dnt: nav.doNotTrack === "1" || nav.globalPrivacyControl === true, robot: nav.webdriver, operator, desktop: !!window.bkbDesktop })) return;
  const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");
  const reload = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "reload";
  const visit = !reload && fromOutside(document.referrer, location.href);
  let first = true, timer = 0, stopped = false;
  // als einfacher Text: so fragt der Browser nicht jedes Mal vorher beim Server an
  const send = async (): Promise<void> => {
    clearTimeout(timer);
    if (stopped || document.visibilityState !== "visible") return;
    let s = 300;
    try {
      const r = await fetch(`${LIVE.api}/hit`, { method: "POST", body: JSON.stringify({ id, a: area, ...(first ? { first: true, n: visit } : {}) }), referrerPolicy: "no-referrer", credentials: "omit" });
      if (r.ok) { first = false; s = (await r.json() as { s: number }).s; }
    } catch { /* offline: später noch einmal */ }
    if (!s) { stopped = true; return; }
    timer = window.setTimeout(() => void send(), s * 1000);
  };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void send(); else clearTimeout(timer); });
  window.addEventListener("pagehide", () => { if (!first && !stopped) navigator.sendBeacon?.(`${LIVE.api}/hit`, JSON.stringify({ id, a: area, off: true })); });
  window.addEventListener("pageshow", (e) => { if (e.persisted) void send(); });
  void send();
}
