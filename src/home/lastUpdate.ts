/**
 * „Letztes Update“ auf der Startseite, nur im Windows-Programm: wann das letzte Update kam, was neu ist und was besser wurde.
 * Der Inhalt kommt von selbst aus „Was ist neu?“ und dem Hotfix-Kasten (news.ts); gezeigt wird, was seit dem vorigen Stand dazukam.
 */
import { h } from "../besprechung/ui";
import { icon } from "../icons";
import { HOTFIX, NEWS, type HotfixItem, type NewsItem } from "./news";
import { when } from "./recentFiles";

const KEY = "bkb-programm-letztes-update", FIRST = 2, SHORT = 3;

export interface UpdateState {
  version: string;
  /** Update eingerichtet (ms) */
  at: number;
  /** alle Einträge, die dieser Stand kannte */
  known: string[];
  /** Einträge, die mit dem letzten Update kamen (bzw. mit dem letzten, das welche hatte) */
  shown: string[];
  /** Update ohne eigenen Eintrag */
  quiet: boolean;
}
export const hotfixKey = (f: HotfixItem): string => `${f.title}\n${f.points.join("\n")}`;

/** Neuer Stand? Dann merken, was dazukam. `keys`: Einträge dieses Stands, neueste zuerst; `first`: was beim allerersten Start gezeigt wird */
export function nextState(old: UpdateState | null, version: string, keys: string[], first: string[], now: number): UpdateState {
  if (!old) return { version, at: now, known: keys, shown: first, quiet: false };
  if (old.version === version) return old;
  const fresh = keys.filter((k) => !old.known.includes(k));
  return { version, at: now, known: keys, shown: fresh.length ? fresh : old.shown, quiet: !fresh.length };
}

/** Erster Satz; Abkürzungen wie „z. B.“ beenden ihn nicht */
export const firstSentence = (text: string): string => text.split(/(?<=\p{L}{3}[.!])\s+(?=[\p{Lu}„])/u)[0];

function read(): UpdateState | null {
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? "") as UpdateState; return typeof s.version === "string" && Array.isArray(s.known) && Array.isArray(s.shown) ? s : null; } catch { return null; }
}

function paint(host: HTMLElement, s: UpdateState): void {
  const news = NEWS.filter((n) => s.shown.includes(n.title)), better = s.shown.includes(hotfixKey(HOTFIX));
  const item = (n: NewsItem) => h("li", {}, h("a", { href: n.href, text: n.title }), h("p", { text: firstSentence(n.text) }));
  const list = h("ul", { class: "lu-list" }, ...news.slice(0, SHORT).map(item));
  const more = h("button", { type: "button", class: "linklike lu-more", text: `Alle ${news.length} anzeigen` });
  more.addEventListener("click", () => { list.append(...news.slice(SHORT).map(item)); more.remove(); });
  host.replaceChildren(
    h("div", {}, h("h2", { id: "lu-h" }, icon("recall", 20), "Letztes Update"), h("p", { class: "hm-sub", text: when(s.at) })),
    ...(s.quiet ? [h("p", { class: "lu-quiet", text: "Kleine Verbesserungen und Fehlerbehebungen. Davor kam dazu:" })] : []),
    ...(news.length ? [h("h3", { text: "Neu" }), list, ...(news.length > SHORT ? [more] : [])] : []),
    ...(better ? [h("h3", { text: "Verbessert" }), h("details", {}, h("summary", { text: HOTFIX.title }), h("ul", { class: "lu-points" }, ...HOTFIX.points.map((t) => h("li", { text: t }))))] : []),
  );
  host.hidden = false;
}

export function mountLastUpdate(host: HTMLElement): void {
  if (!window.bkbDesktop) return;
  // links unter der Besprechung; in schmalen Fenstern im Inhalt unter „Zuletzt geöffnet“
  const wide = matchMedia("(min-width: 1360px)");
  const place = () => { if (wide.matches) document.getElementById("home-left")?.append(host); else document.getElementById("recent")?.after(host); };
  wide.addEventListener("change", place);
  place();
  // liegt im Programm neben den Seiten: der Stand, der gerade läuft
  void fetch("./programm.json").then((r) => r.json()).then((list: { version: string }) => {
    const s = nextState(read(), list.version, [...NEWS.map((n) => n.title), hotfixKey(HOTFIX)], [...NEWS.slice(0, FIRST).map((n) => n.title), hotfixKey(HOTFIX)], Date.now());
    localStorage.setItem(KEY, JSON.stringify(s));
    paint(host, s);
  }).catch(() => { /* ohne Angabe zum Stand kein Kasten */ });
}
