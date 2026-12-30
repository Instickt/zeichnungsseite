/**
 * Wechsel zwischen den Bereichen ohne Warten: Programmteile der anderen Bereiche schon in den Zwischenspeicher des Browsers holen.
 * Sofort beim Zeigen auf einen Bereich bzw. beim Antippen, sonst nacheinander, wenn die Seite fertig ist und nichts anderes läuft.
 * Es wird nur geladen, nichts ausgeführt: keine Zählung, kein Öffnen von Projekten. Im Windows-Programm liegt alles schon auf dem Gerät.
 */
import { whenIdle } from "./idle";

const AREAS = ["zeichnen.html", "planung.html", "gebaeude.html", "baugruppe.html", "struktur.html", "kuehllast.html", "besprechung.html"];
const done = new Map<string, Promise<void>>();
const fileOf = (url: URL) => url.pathname.split("/").pop() ?? "";

/** Skripte und Gestaltung, die eine Seite beim Öffnen lädt */
export function pageFiles(html: string, base: string): string[] {
  const out = new Set<string>();
  for (const m of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+\.(?:js|css))"/g)) out.add(new URL(m[1], base).href);
  return [...out].filter((u) => new URL(u).origin === new URL(base).origin);
}

export function fetchArea(url: URL): Promise<void> {
  const file = fileOf(url), page = new URL(file, url).href;
  if (!AREAS.includes(file) || url.origin !== location.origin || page === location.origin + location.pathname) return Promise.resolve();
  const was = done.get(page);
  if (was) return was;
  const get = (u: string) => fetch(u, { priority: "low" } as RequestInit).then((r) => (r.ok ? r.text() : ""));
  const p = get(page).then(async (html) => { await Promise.all(pageFiles(html, page).map(get)); }).catch(() => { done.delete(page); });
  done.set(page, p);
  return p;
}

/** Datensparmodus oder langsames Netz: nichts auf Vorrat laden */
export function thrifty(): boolean {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !!c?.saveData || (c?.effectiveType ?? "4g") !== "4g";
}

let all: Promise<void> | null = null;
/** Alle anderen Bereiche nacheinander holen */
export const fetchAreas = (): Promise<void> => (all ??= (async () => { for (const a of AREAS) await fetchArea(new URL(a, location.href)); })());

/** nur auf der Startseite und in den Bereichen selbst, nicht in der Kundenansicht oder beim Lieferanten */
const here = typeof location === "undefined" ? "-" : fileOf(new URL(location.href));
if (typeof document !== "undefined" && !("bkbDesktop" in window) && (here === "" || here === "index.html" || AREAS.includes(here))) {
  const near = (e: Event) => { const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>("a[href]"); if (a) void fetchArea(new URL(a.href)); };
  for (const t of ["pointerover", "touchstart", "focusin"]) document.addEventListener(t, near, { passive: true });
  if (!thrifty()) whenIdle(() => void fetchAreas(), 3500);
}
