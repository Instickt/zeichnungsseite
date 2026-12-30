/**
 * Verbindung zum Windows-Programm (Ordner desktop/). Im Browser gibt es `window.bkbDesktop` nicht, dann passiert hier nichts.
 *
 * Das Programm merkt sich jedes Projekt, an dem gearbeitet wurde, mit Vorschaubild und einer eigenen Kopie – auch wenn
 * es nie als Datei gespeichert wurde. Die Startseite zeigt sie unter „Zuletzt geöffnet“.
 */
import type { ShareEnv } from "./share";

export type RecentKind = "2d" | "3d" | "plan" | "house" | "asm" | "mindmap" | "cooling";
export interface RecentEntry {
  id: string; kind: RecentKind; name: string;
  /** zuletzt bearbeitet (ms) */
  at: number;
  /** gespeicherte Datei, leer = nur automatisch gesichert */
  path: string;
  /** Vorschaubild als data:-Adresse */
  image: string;
}
/** Angaben zu einem Projekt aus der Liste */
export interface RecentDetails {
  /** gespeicherte Datei, sonst die automatische Sicherung im Programm */
  saved: boolean;
  /** früher gespeicherte Datei, die dort nicht mehr liegt */
  missing: string;
  file: string; folder: string;
  /** z. B. „C:\“ */
  drive: string;
  /** freier Platz auf dem Laufwerk (Byte), 0 = unbekannt */
  free: number;
  size: number;
  /** Datei zuletzt gespeichert (ms) */
  savedAt: number;
  /** zum ersten Mal im Programm (ms), 0 = unbekannt */
  first: number;
}
export interface KeepData { id: string; page: string; kind: RecentKind; name: string; title: string; text: string; path?: string; rect?: { x: number; y: number; width: number; height: number } }
export interface DesktopBridge {
  list(): Promise<RecentEntry[]>;
  open(id: string): Promise<void>;
  details(id: string): Promise<RecentDetails | null>;
  openFile(): Promise<void>;
  showFile(id: string): Promise<void>;
  showFolder(): Promise<void>;
  remove(id: string): Promise<void>;
  /** Projekt, das diese Seite nach dem Laden öffnen soll */
  pending(): Promise<{ id: string; name: string; text: string } | null>;
  keep(data: KeepData): void;
  /** nur das Vorschaubild erneuern (z. B. nach dem Drehen der Ansicht) */
  picture(data: { id: string; rect: NonNullable<KeepData["rect"]> }): void;
  pathOf(file: File): string;
  idFor(path: string): Promise<string>;
  onSaved(fn: (path: string) => void): void;
  onChanged(fn: () => void): void;
  /** Anmeldung mit dem Shop-Konto (desktop/programm/konto.cjs) */
  account?: ProgramAccount;
}
export interface ProgramAccount {
  /** ändert sich mit jeder Anmeldung, leer = nicht angemeldet */
  key(): string;
  /** öffnet das Anmeldefenster; true = angemeldet */
  signIn(): Promise<boolean>;
  signOut(): Promise<void>;
  /** verlängert die Anmeldung, wenn nötig */
  fresh(): Promise<boolean>;
  onChange(fn: () => void): void;
}
declare global { interface Window { bkbDesktop?: DesktopBridge } }

const PROJECT_FILE = /\.(bkbcadx|json)$/i;
const PAGES: Record<string, RecentKind> = { zeichnen: "2d", planung: "plan", gebaeude: "house", baugruppe: "asm", struktur: "mindmap", kuehllast: "cooling" };
const NEW_BUTTONS = "#btn-new, #btn-3d-new, #pl-new, #gb-new, #sm-new, #asm-new, #kl-new";
/** so lange nach der letzten Bedienung sichern (mit Vorschaubild) */
const QUIET = 1200;

/** Zeitstempel zählen nicht als Änderung */
export const comparable = (text: string): string => text.replace(/"savedAt":\s*"[^"]*"/g, "");

/** Leere Projekte kommen nicht in die Liste. */
export function hasContent(page: string, text: string): boolean {
  try {
    const d = JSON.parse(text);
    const some = (v: unknown) => Array.isArray(v) && v.length > 0;
    if (page === "zeichnen") { const p = d.project ?? d; return some(p.shapes) || some(p.sketch) || !!p.model3d || (!!p.part && p.part !== "plate"); }
    if (page === "planung") return ((d.project ?? d).pages ?? []).some((p: { elements?: unknown; background?: unknown }) => some(p.elements) || !!p.background);
    if (page === "gebaeude") return some(d.walls) || some(d.items) || some(d.zones);
    if (page === "baugruppe") return some(d.parts);
    if (page === "struktur") return some(d.root?.children);
    return true;
  } catch { return false; }
}

/** Name, wie er im Projekt steht (mit Umlauten), leer = keiner vergeben */
export function titleOf(page: string, text: string): string {
  try {
    const d = JSON.parse(text), p = d.project ?? d;
    const t = page === "struktur" ? d.root?.text : page === "baugruppe" ? d.title : page === "kuehllast" ? d.input?.roomName : page === "planung" || page === "gebaeude" ? p.meta?.name : p.meta?.title;
    return typeof t === "string" ? t.trim() : "";
  } catch { return ""; }
}

export const kindOf = (page: string, text: string): RecentKind => (page === "zeichnen" && /"model3d":\s*\{/.test(text) ? "3d" : PAGES[page]);

/** größte sichtbare Zeichenfläche: davon macht das Programm das Vorschaubild */
function workArea(): KeepData["rect"] {
  if (document.querySelector("dialog[open]")) return undefined;
  let best: DOMRect | null = null;
  for (const e of document.querySelectorAll("main svg, main canvas, #ws3d canvas")) {
    const r = e.getBoundingClientRect();
    if (r.width > 200 && r.height > 150 && (!best || r.width * r.height > best.width * best.height)) best = r;
  }
  if (!best) best = document.querySelector("main")?.getBoundingClientRect() ?? null;
  if (!best) return undefined;
  const x = Math.max(0, best.left), y = Math.max(0, best.top);
  return { x, y, width: Math.min(innerWidth, best.right) - x, height: Math.min(innerHeight, best.bottom) - y };
}

/** In jedem Bereich mit „Öffnen“ und „Speichern“ (Aufruf in setupShare) */
export function keepInProgram(env: ShareEnv): void {
  const bridge = window.bkbDesktop;
  const page = location.pathname.split("/").pop()?.replace(/\.html$/, "") ?? "";
  if (!bridge || !PAGES[page]) return;
  const KEY = `bkb-programm-${page}`;
  let id = localStorage.getItem(KEY) ?? "";
  let kept = "", ready = false, touched = false, slow = 0, opening = false;
  /** „Neu“ oder „Öffnen“ angeklickt: Sobald sich der Inhalt ändert, beginnt ein anderes Projekt */
  let next: { id: string; path: string; from: string; until: number } | null = null;
  const use = (to: string) => { id = to; localStorage.setItem(KEY, to); };

  function look(path = "", force = false, picture = false): void {
    // Gemeinsame Räume stehen in ihrer eigenen Liste, Vorschauen sind noch nicht übernommen
    if (!ready || document.body.classList.contains("live-on") || document.body.classList.contains("share-previewing")) return;
    let f: { name: string; text: string };
    const t0 = performance.now();
    try { f = env.getFile(); } catch { return; }
    slow = performance.now() - t0; // große Projekte (Pläne mit Fotos) seltener sichern
    const now = comparable(f.text);
    if (next) {
      if (now !== next.from) { use(next.id); path ||= next.path; force = true; next = null; }
      else if (Date.now() > next.until) next = null;
    }
    if (now === kept && !force) {
      const rect = picture && id && hasContent(page, f.text) ? workArea() : undefined;
      if (rect) bridge!.picture({ id, rect });
      return;
    }
    if (!hasContent(page, f.text)) return;
    // Kühllast hat immer Vorgaben: erst zählen, wenn jemand etwas eingegeben hat
    if (page === "kuehllast" && !touched && !force) return;
    if (!id) use(crypto.randomUUID());
    kept = now;
    bridge!.keep({ id, page, kind: kindOf(page, f.text), name: f.name, title: titleOf(page, f.text), text: f.text, ...(path ? { path } : {}), rect: workArea() });
  }
  function expect(to: string, path = ""): void {
    look();
    next = { id: to, path, from: comparable(env.getFile().text), until: Date.now() + 60_000 };
  }

  document.addEventListener("click", (e) => { if ((e.target as Element | null)?.closest?.(NEW_BUTTONS)) expect(crypto.randomUUID()); }, true);
  document.addEventListener("change", (e) => {
    const f = e.target === env.fileInput ? env.fileInput.files?.[0] : undefined;
    if (!f || opening) return;
    const path = PROJECT_FILE.test(f.name) ? bridge.pathOf(f) : "";
    expect(crypto.randomUUID(), path);
    const mine = next;
    if (path) void bridge.idFor(path).then((known) => { if (known && next === mine && mine) mine.id = known; });
  }, true);
  let timer = 0;
  for (const t of ["pointerup", "keyup", "drop", "wheel"]) window.addEventListener(t, () => {
    if (t !== "wheel") touched = true;
    clearTimeout(timer);
    timer = window.setTimeout(() => look("", false, true), QUIET + slow * 20);
  }, { capture: true, passive: true });
  setInterval(() => { if (next) look(); }, 400);
  window.addEventListener("pagehide", () => look());
  document.addEventListener("visibilitychange", () => { if (document.hidden) look(); });
  bridge.onSaved((path) => look(path, true));

  void (async () => {
    await new Promise<void>((res) => (document.readyState === "complete" ? res() : window.addEventListener("load", () => res(), { once: true })));
    await env.ready?.catch(() => {});
    await new Promise((res) => setTimeout(res, 300));
    ready = true;
    const p = await bridge.pending();
    if (!p) { if (id) kept = comparable(env.getFile().text); else look(); return; }
    look();
    // Startfenster („Womit möchtest du starten?“) stehen dem geöffneten Projekt nicht im Weg
    for (const d of document.querySelectorAll<HTMLDialogElement>("dialog[open]")) d.close();
    next = { id: p.id, path: "", from: comparable(env.getFile().text), until: Date.now() + 60_000 };
    if (comparable(p.text) === next.from) use(p.id);
    const dt = new DataTransfer();
    dt.items.add(new File([p.text], p.name, { type: "application/json" }));
    opening = true;
    env.fileInput.files = dt.files;
    env.fileInput.dispatchEvent(new Event("change", { bubbles: true }));
    opening = false;
  })();
}
