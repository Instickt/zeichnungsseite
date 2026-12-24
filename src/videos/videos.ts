/**
 * Kurze Erklärvideos: Liste, Vorschaubilder und das Fenster zum Abspielen.
 * Neues Video: Datei (720 × 1280, mit Text im Bild) und Vorschaubild in diesen Ordner legen und unten eintragen.
 * Startseite und Leitungsplanung zeigen es dann von selbst an der passenden Stelle.
 */
import bauteil from "./bauteil.mp4?url";
import bauteilBild from "./bauteil.webp?url";
import kuehllast from "./kuehllast.mp4?url";
import kuehllastBild from "./kuehllast.webp?url";
import mindmap from "./mindmap.mp4?url";
import mindmapBild from "./mindmap.webp?url";
import schrauben from "./schrauben.mp4?url";
import schraubenBild from "./schrauben.webp?url";
import handy from "./handy.mp4?url";
import handyBild from "./handy.webp?url";
import laenge from "./laenge.mp4?url";
import laengeBild from "./laenge.webp?url";
import warenkorb from "./warenkorb.mp4?url";
import warenkorbBild from "./warenkorb.webp?url";
import zoll from "./zoll.mp4?url";
import zollBild from "./zoll.webp?url";
import { partner } from "../partner/config";
import "./videos.css";

export interface Clip {
  id: string;
  title: string;
  seconds: number;
  src: string;
  poster: string;
  /** Befehle der Leitungsplanung (CMD_HELP_PLAN), bei deren Hilfe das Video steht */
  commands: string[];
  /** Bereich, in dessen Hilfe das Video steht (Leitungsplanung: siehe `commands` und `start`) */
  area: "plan" | "3d" | "baugruppe" | "kuehllast" | "struktur";
  /** ohne gewählten Befehl in der Hilfe der Leitungsplanung zeigen */
  start?: boolean;
  href: string;
  linkText: string;
}

const PLAN = { area: "plan" as const, href: "./planung.html", linkText: "Selbst ausprobieren" };
export const CLIPS: Clip[] = [
  { id: "handy", title: "Klimaleitung mit dem Handy planen", seconds: 12, src: handy, poster: handyBild, commands: ["camera"], start: true, ...PLAN },
  { id: "warenkorb", title: "Der Plan füllt den Warenkorb", seconds: 12, src: warenkorb, poster: warenkorbBild, commands: ["korb"], start: true, ...PLAN },
  { id: "laenge", title: "Wie lang muss die Leitung sein?", seconds: 16, src: laenge, poster: laengeBild, commands: ["pipe"], ...PLAN },
  { id: "zoll", title: "Zoll oder Millimeter?", seconds: 18, src: zoll, poster: zollBild, commands: ["pipe"], ...PLAN },
  { id: "bauteil", title: "Ein Bauteil in 3D bauen", seconds: 18, src: bauteil, poster: bauteilBild, commands: [], area: "3d", href: "./zeichnen.html#3d", linkText: "Selbst ausprobieren" },
  { id: "schrauben", title: "Schrauben setzen sich von selbst", seconds: 18, src: schrauben, poster: schraubenBild, commands: [], area: "baugruppe", href: "./baugruppe.html", linkText: "Selbst ausprobieren" },
  { id: "kuehllast", title: "Kühllast schnell abschätzen", seconds: 21, src: kuehllast, poster: kuehllastBild, commands: [], area: "kuehllast", href: "./kuehllast.html", linkText: "Selbst ausprobieren" },
  { id: "mindmap", title: "Von der Mindmap zum Zeitplan", seconds: 16, src: mindmap, poster: mindmapBild, commands: [], area: "struktur", href: "./struktur.html", linkText: "Selbst ausprobieren" },
];

/** Videos zur Hilfe der Leitungsplanung: passend zum Befehl, ohne Befehl die zum Einstieg */
export const clipsFor = (command: string | null): Clip[] => CLIPS.filter((c) => (command ? c.commands.includes(command) : c.start));

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

/** Knopf mit Vorschaubild, Titel und Dauer; öffnet das Video */
export function clipButton(c: Clip): HTMLButtonElement {
  const b = el("button", "clip"), pic = el("span", "clip-pic"), img = el("img"), words = el("span", "clip-words");
  b.type = "button"; b.dataset.clip = c.id;
  b.setAttribute("aria-label", `Video ansehen: ${c.title}, ${c.seconds} Sekunden`);
  img.src = c.poster; img.alt = ""; img.width = 360; img.height = 640; img.loading = "lazy";
  pic.append(img, el("i", "clip-play")); words.append(el("b", "", c.title), el("small", "", `${c.seconds} Sekunden`));
  b.append(pic, words);
  b.addEventListener("click", () => openClip(c));
  return b;
}

/** Zeilen mit den Videos eines Bereichs für dessen Hilfe; leer im Lieferanten-Zugang, denn die Videos werben für den Shop */
export function areaClips(area: Clip["area"]): HTMLElement[] {
  const clips = partner() ? [] : CLIPS.filter((c) => c.area === area);
  if (!clips.length) return [];
  const list = el("div", "clip-list clip-help");
  list.append(...clips.map(clipButton));
  return [list];
}

/**
 * Video im Fenster abspielen. Es wird erst jetzt und am Stück geladen: Der Server von shop-bkb.de liefert keine
 * Teilstücke („Range“), und ohne die spielt Safari am iPhone ein Video nur aus dem Speicher ab.
 */
export function openClip(c: Clip): void {
  const d = el("dialog", "clip-win"), head = el("div", "clip-head"), title = el("h2", "", c.title), x = el("button", "clip-x", "×"), v = el("video"), wait = el("p", "clip-wait", "Video lädt …"), go = el("a", "clip-go", c.linkText);
  const stop = new AbortController();
  let url = "";
  title.id = "clip-title"; d.setAttribute("aria-labelledby", title.id);
  x.type = "button"; x.setAttribute("aria-label", "Video schließen"); x.addEventListener("click", () => d.close());
  v.controls = true; v.playsInline = true; v.poster = c.poster; v.width = 720; v.height = 1280;
  go.href = c.href;
  // Auf der Seite selbst reicht es, das Fenster zu schließen
  if (new URL(c.href, location.href).pathname === location.pathname) go.addEventListener("click", (e) => { e.preventDefault(); d.close(); });
  head.append(title, x); d.append(head, v, wait, go);
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  d.addEventListener("close", () => { stop.abort(); v.pause(); v.removeAttribute("src"); if (url) URL.revokeObjectURL(url); d.remove(); });
  v.addEventListener("error", () => { if (d.open) { wait.hidden = false; wait.textContent = "Das Video lässt sich gerade nicht laden. Bitte versuch es später noch einmal."; } });
  document.body.append(d); d.showModal();
  void (async () => {
    try {
      const r = await fetch(c.src, { signal: stop.signal });
      if (!r.ok) throw new Error(String(r.status));
      const data = await r.arrayBuffer();
      if (stop.signal.aborted) return;
      url = URL.createObjectURL(new Blob([data], { type: "video/mp4" }));
      v.src = url;
    } catch {
      if (stop.signal.aborted) return;
      v.src = c.src;
    }
    wait.hidden = true;
    // Verbietet der Browser den Start von selbst, bleibt das Vorschaubild mit den Bedienknöpfen stehen
    v.play().catch(() => undefined);
  })();
}

/** Adresse …#video=zoll öffnet das Video direkt (für Verweise, z. B. aus dem Übungsheft) */
export function openFromHash(): void {
  const open = () => { const c = CLIPS.find((x) => location.hash === `#video=${x.id}`); if (c && !document.querySelector(".clip-win")) openClip(c); };
  addEventListener("hashchange", open); open();
}
