/**
 * Befehl aus einem anderen Bereich starten: Die Suche merkt sich den Befehl, öffnet den Bereich über seinen Reiter,
 * und die neue Seite führt ihn nach dem Aufbau aus. Alles bleibt auf diesem Gerät.
 */
import { openFold } from "./ribbonFit";
const KEY = "bkb-befehl";
const FRISCH_MS = 20000;
interface Jump { path: string; sel: string; label: string; at: number }

/** Beschriftung und Hinweis eines Menüband-Knopfs */
export function describe(b: HTMLButtonElement): { label: string; hint: string } {
  const c = b.cloneNode(true) as HTMLElement;
  for (const br of c.querySelectorAll("br")) br.replaceWith("\n");
  // Zeilenumbruch: „Gebäude-⏎elemente“ → „Gebäudeelemente“, sonst Leerzeichen
  const label = (c.textContent ?? "").replace(/-\n(?=[a-zäöü])/g, "").replace(/\s+/g, " ").trim() || b.getAttribute("aria-label") || "";
  const group = b.closest(".bkb-group")?.querySelector(".bkb-label")?.textContent ?? "";
  return { label, hint: [group, b.title].filter(Boolean).join(" · ") };
}

/** Feste Adresse eines Knopfs: Kennung oder sein data-Merkmal (z. B. data-tool="rect") */
export function buttonSelector(b: HTMLElement): string | null {
  if (b.id) return `#${b.id}`;
  const a = [...b.attributes].find((x) => x.name.startsWith("data-") && !x.name.startsWith("data-icon"));
  return a ? `[${a.name}="${a.value}"]` : null;
}

export function jumpTo(link: HTMLAnchorElement, sel: string, label: string): void {
  try { localStorage.setItem(KEY, JSON.stringify({ path: new URL(link.href).pathname, sel, label, at: Date.now() } satisfies Jump)); } catch { /* dann öffnet sich nur der Bereich */ }
  link.click(); // über den Reiter: eine laufende Besprechung bleibt so in ihrem Tab offen
}

/** Knopf im Menüband auslösen, vorher sein Register zeigen */
export function pressButton(b: HTMLButtonElement): void {
  const panel = b.closest<HTMLElement>("[data-ribbon-panel]");
  if (panel?.hidden) document.querySelector<HTMLButtonElement>(`[data-ribbon="${panel.dataset.ribbonPanel}"]`)?.click();
  b.click();
}

/** nicht verfügbar, z. B. Platten-Werkzeuge bei einer Welle */
export const unavailable = (b: HTMLButtonElement): boolean =>
  b.disabled || b.hidden === true || (!!b.closest(".plate-only") && document.body.classList.contains("part-shaft"));

function take(): Jump | null {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) ?? "null") as Jump | null;
    if (!j || j.path !== location.pathname) return null;
    localStorage.removeItem(KEY);
    return Date.now() - j.at < FRISCH_MS ? j : null;
  } catch { return null; }
}

/** Nach dem Laden: gemerkten Befehl ausführen. `ready` = gespeicherter Stand ist geladen. */
export async function runPendingJump(ready: () => Promise<unknown>): Promise<void> {
  const j = take();
  if (!j) return;
  if (document.readyState !== "complete") await new Promise((r) => window.addEventListener("load", r, { once: true }));
  await new Promise((r) => setTimeout(r, 60));
  await ready();
  // Startfenster (z. B. Vorlage der Mindmap) zuerst beantworten lassen
  while (document.querySelector("dialog[open]")) await new Promise((r) => document.addEventListener("close", r, { once: true, capture: true }));
  const b = document.querySelector<HTMLButtonElement>(`.bkb-bar ${j.sel}`);
  if (!b) return;
  if (unavailable(b)) { point(null, notPossible(j.label)); return; }
  // Dateiauswahl erlaubt der Browser nur nach einem echten Klick auf dieser Seite: dann auf den Knopf zeigen
  let blocked = false;
  const guard = (e: Event) => {
    if ((e.target as HTMLInputElement).type === "file" && !navigator.userActivation?.isActive) { e.preventDefault(); blocked = true; }
  };
  document.addEventListener("click", guard, true);
  try { pressButton(b); } finally { document.removeEventListener("click", guard, true); }
  point(b, blocked ? `Hier auf „${j.label}“ tippen, um die Datei auszuwählen.` : "");
}

export const notPossible = (label: string): string => `„${label}“ ist hier gerade nicht möglich.`;

/** Knopf kurz hervorheben, bei Bedarf mit kleinem Hinweis daneben */
export function point(b: HTMLElement | null, text: string): void {
  const fold = b?.closest<HTMLElement>(".bkb-group.rb-fold"); if (fold) openFold(fold);
  b?.scrollIntoView({ block: "nearest", inline: "center" });
  b?.classList.add("cmd-found");
  const tip = document.createElement("div");
  if (text) {
    tip.className = "cmd-tip";
    tip.setAttribute("role", "status");
    tip.textContent = text;
    document.body.append(tip);
    const r = b?.getBoundingClientRect();
    const w = tip.offsetWidth;
    tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, (r ? r.left + r.width / 2 : innerWidth / 2) - w / 2))}px`;
    tip.style.top = `${!r ? 130 : r.top > innerHeight / 2 ? r.top - tip.offsetHeight - 10 : r.bottom + 10}px`;
  }
  const end = () => { b?.classList.remove("cmd-found"); tip.remove(); };
  setTimeout(end, text ? 8000 : 2600);
  if (text) setTimeout(() => document.addEventListener("pointerdown", end, { once: true, capture: true }), 0);
}

/** wartet hier gerade ein Befehl aus einem anderen Bereich? */
export function jumpPending(): boolean {
  try { const j = JSON.parse(localStorage.getItem(KEY) ?? "null") as Jump | null; return !!j && j.path === location.pathname && Date.now() - j.at < FRISCH_MS; } catch { return false; }
}
