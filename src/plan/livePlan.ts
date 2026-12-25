/**
 * Leitungsplan gemeinsam bearbeiten: verbindet den Plan mit den Live-Räumen (src/live).
 * Eigener Plan, Rückgängig-Schritte und Bilder werden beim Betreten beiseitegelegt und kommen beim Verlassen zurück.
 */
import { setupLive } from "../live/ui";
import type { LiveSession } from "../live/session";
import type { Entry } from "../live/sync";
import type { PlanEditor } from "./editor";
import { NO_IMAGE, buildPlan, changesBetween, elementIdOf, flattenPlan, imageRefs, mergePlans, type Order } from "./liveDoc";
import { LiveImages, collectImages } from "./liveImages";
import { emptyPlanProject, type PlanProject } from "./model";
import { parsePlan, planFilename, serializePlan } from "./storage";

export interface LivePlanEnv {
  editor: PlanEditor;
  button: HTMLElement;
  toast(t: string, error?: boolean): void;
  download(name: string, text: string): void;
  /** eigenen Plan sofort im Browser sichern */
  saveOwn(): void;
  fit(): void;
  /** nur neu zeichnen (z. B. Bild ist angekommen) */
  redraw(): void;
  /** angefangene Linie, offene Menüs usw. beenden */
  stopWork(): void;
  /** darf man jetzt ändern oder nur ansehen? Hat sich gerade geändert */
  locked(): void;
  /** Teilnehmerliste bzw. „Meine Räume“ im Modellbrowser zeigen */
  people(panel: HTMLElement, inRoom: boolean): void;
  /** Einladung angenommen: gleich in 3D zusehen oder normal in den Plan */
  entered(view: "3d" | "plan"): void;
}

export interface LivePlan {
  readonly session: LiveSession | null;
  readonly readOnly: boolean;
  /** Vorschau „In meine übernehmen“ offen */
  readonly previewing: boolean;
  /** gelb markierte Bauteile (Vorschau) */
  readonly marked: Set<string>;
  /** gerade kommt ein Stand von außen an */
  readonly remote: boolean;
  /** im Raum: Änderung weitergeben; true = der eigene Plan darf jetzt nicht überschrieben werden */
  changed(): boolean;
  propose(name: string, text: string): void;
  /** Raum mit dem eigenen Plan anlegen und betreten */
  create(name: string): Promise<void>;
  leave(): void;
  readonly name: string;
  rename(n: string): void;
  /** Links zum Weitergeben (nur Besitzer) mit „Kopieren“ und „WhatsApp“ */
  links(): HTMLElement[];
}

export function setupLivePlan(env: LivePlanEnv): LivePlan {
  const { editor } = env;
  let readOnly = false, ownPreview = false, showing = false;
  let marked = new Set<string>();
  let ord: Order = new Map();
  /** fremde Änderungen der Reihe nach (für Rückgängig) */
  let patches: Map<string, Entry | null>[] = [];
  let own: { project: PlanProject; assets: Record<string, string> } | null = null;
  /** Stand vor einer Vorschau (Datei einbringen) */
  let before: PlanProject | null = null;
  let images: LiveImages | null = null;
  let lastBlocked = 0;

  const sameContent = (a: PlanProject, b: PlanProject) => changesBetween(flattenPlan(a, new Map(ord)), flattenPlan(b, new Map(ord))).size === 0;
  const lock = (ro: boolean) => {
    if (readOnly === ro) return;
    readOnly = ro;
    if (ro) env.stopWork();
    document.body.classList.toggle("live-readonly", ro);
    // Ansehen bleibt möglich (Blatt, Ebene, Ein-/Ausblenden), nur gemeinsame Inhalte sind geschützt
    editor.guard = ro ? (a, b) => {
      if (sameContent(a, b)) return false;
      if (Date.now() - lastBlocked > 1500) { lastBlocked = Date.now(); env.toast(ownPreview || document.body.classList.contains("share-previewing") ? "Erst die Vorschau übernehmen oder abbrechen." : "Du kannst hier gerade nur ansehen.", true); }
      return true;
    } : null;
    env.locked();
  };
  /** Projekt zeigen, ohne es als eigene Änderung weiterzugeben */
  const put = (p: PlanProject, foreign: boolean) => {
    const page = editor.project.activePageId;
    showing = true;
    try { editor.replace(p, foreign); } finally { showing = false; }
    if (editor.project.activePageId !== page) env.fit();
  };
  const goTo = (p: PlanProject, page: string | null) => { if (page && p.pages.some((x) => x.id === page)) p.activePageId = page; };
  const mergePreview = (p: PlanProject): number => {
    const r = mergePlans(before ?? editor.project, p);
    before ??= editor.project;
    marked = r.ids; goTo(r.project, r.firstPage);
    put(r.project, false);
    return r.count;
  };

  /** Name für einen neuen Raum, wenn der Plan noch keinen hat; der eigene Plan bleibt namenlos */
  let newName = "";
  const named = (p: PlanProject): PlanProject => (newName && !p.meta.name.trim() ? { ...p, meta: { ...p.meta, name: newName } } : p);
  const live = setupLive({
    kind: "plan", what: "diesem Leitungsplan", button: env.button, toast: env.toast,
    words: { the: "Der Leitungsplan", own: "dein eigener Leitungsplan", intoOwn: "deinen eigenen Leitungsplan", invite: "zum gemeinsamen Leitungsplan", unit: ["Teil", "Teile"] },
    adapter: {
      flatten: () => flattenPlan(named(before ?? editor.project), ord),
      title: () => named(editor.project).meta.name.trim() || "Leitungsplan",
      titleOf: (e) => String(e.get("meta:name")?.v ?? "").trim() || "Leitungsplan",
      show: (entries, mark) => {
        if (before) { editor.project = before; before = null; }
        const old = flattenPlan(editor.project, new Map(ord));
        const p = buildPlan(entries, editor.project, editor.assets, ord);
        if (!p) return;
        const diff = changesBetween(old, entries);
        marked = new Set([...(mark ?? [])].map(elementIdOf).filter((x): x is string => !!x));
        // Vorschau liegt auf einem anderen Blatt: dorthin wechseln
        if (marked.size && !p.pages.find((x) => x.id === p.activePageId)?.elements.some((e) => marked.has(e.id))) goTo(p, p.pages.find((x) => x.elements.some((e) => marked.has(e.id)))?.id ?? null);
        if (diff.size) patches.push(diff);
        put(p, diff.size > 0);
        images?.check();
      },
    },
    joined: (s) => {
      images?.stop();
      images = new LiveImages(s.saved.link, s.me, {
        refs: () => imageRefs(editor.project), images: () => editor.assets, canEdit: () => s.can("edit") && !s.ended,
        loaded: (id, url) => { editor.assets[id] = url; env.redraw(); }, state: env.toast,
      });
      const im = images;
      s.imageHandler = (id) => im.ready(id);
      const ui = s.onUi; let first = true;
      s.onUi = (what, data) => {
        ui(what, data);
        if (what === "hello") { void im.refresh(); if (first) { first = false; requestAnimationFrame(env.fit); } }
      };
    },
    enter: () => {
      env.stopWork(); env.saveOwn();
      own = { project: editor.project, assets: editor.assets };
      ord = new Map(); patches = []; marked = new Set(); before = null;
      showing = true;
      try { editor.load(structuredClone(own.project), { ...own.assets }); } finally { showing = false; }
      editor.rebase = (p, from) => {
        const o = new Map(ord), e = flattenPlan(p, o);
        for (const patch of patches.slice(from)) for (const [k, v] of patch) if (v) e.set(k, v); else e.delete(k);
        return buildPlan(e, editor.project, editor.assets) ?? p;
      };
    },
    leave: () => {
      env.stopWork();
      images?.stop(); images = null; marked = new Set(); before = null; patches = []; editor.rebase = null;
      const o = own ?? { project: emptyPlanProject(), assets: {} };
      own = null;
      editor.load(o.project, o.assets);
      env.fit();
    },
    lock,
    merge: {
      unit: ["neues oder geändertes Teil", "neue oder geänderte Teile"],
      pack: async (text) => {
        const f = parsePlan(text);
        if (Object.keys(f.assets).length) { env.toast("Bilder aus der Datei werden in den Raum geladen …"); await images?.put(f.assets); Object.assign(editor.assets, f.assets); }
        return JSON.stringify({ ...JSON.parse(serializePlan({ project: f.project, assets: {} })), bilder: [...imageRefs(f.project)] });
      },
      preview: (text) => { const p = readFile(text); if (!p) return null; const n = mergePreview(p); images?.check(); return n; },
      apply: (text) => {
        const p = readFile(text);
        if (!p) return null;
        if (before) { editor.project = before; before = null; }
        const r = mergePlans(editor.project, p);
        editor.commit("Datei einfügen", (pr) => Object.assign(pr, r.project));
        images?.check();
        return r.count;
      },
    },
    views: [
      { id: "3d", label: "Live in 3D zusehen", hint: "Du siehst, wie Raum und Leitungen wachsen." },
      { id: "plan", label: "Normaler Plan (2D)", hint: "Ansehen und, wenn erlaubt, mitarbeiten." },
    ],
    entered: (v) => env.entered(v === "3d" ? "3d" : "plan"),
    peopleChanged: (panel) => env.people(panel, !!live?.session),
    mergeOwn: (entries, title, link) => void takeOver(entries, title, link),
    saveCopy: (entries, link) => void (async () => {
      const p = buildPlan(entries);
      if (!p) return;
      const { images: assets, missing } = await collectImages(link, imageRefs(p), live.session ? editor.assets : {});
      env.download(planFilename(p), serializePlan({ project: p, assets }));
      env.toast(missing ? `Kopie gespeichert, aber ${missing === 1 ? "ein Bild ist" : `${missing} Bilder sind`} nicht mehr verfügbar.` : "Kopie gespeichert – sie liegt in deinem Download-Ordner. Mit „Öffnen“ machst du sie zu deinem eigenen Plan.", missing > 0);
    })(),
  });

  /** Plan-Datei lesen; Bilder dürfen fehlen, wenn sie getrennt im Raum liegen */
  function readFile(text: string): PlanProject | null {
    try {
      const raw = JSON.parse(text) as { assets?: Record<string, string>; bilder?: unknown };
      if (Array.isArray(raw.bilder)) raw.assets = Object.fromEntries(raw.bilder.filter((x): x is string => typeof x === "string").map((id) => [id, editor.assets[id] ?? NO_IMAGE]));
      return parsePlan(JSON.stringify(raw)).project;
    } catch { return null; }
  }

  /** Raum-Stand in den eigenen Plan einarbeiten: gelbe Vorschau, dann Übernehmen oder Abbrechen */
  async function takeOver(entries: Map<string, Entry>, title: string, link: Parameters<typeof collectImages>[0]): Promise<void> {
    const room = buildPlan(entries);
    if (!room || ownPreview) return;
    ownPreview = true;
    const old = editor.project;
    const { images: got, missing } = await collectImages(link, imageRefs(room), editor.assets);
    if (live.session || editor.project !== old) { ownPreview = false; return; }
    const r = mergePlans(old, room);
    if (!r.count) { ownPreview = false; env.toast(`Nichts Neues – alles aus „${title}“ steht schon in deinem Plan.`); return; }
    const newImages = Object.keys(got).filter((id) => !(id in editor.assets));
    Object.assign(editor.assets, got);
    env.stopWork();
    marked = r.ids; goTo(r.project, r.firstPage);
    document.body.classList.add("share-previewing");
    put(r.project, false); env.fit(); lock(true);
    const bar = document.createElement("div");
    bar.className = "share-preview"; bar.id = "live-take-bar"; bar.setAttribute("role", "alert");
    const text = document.createElement("span"), n = document.createElement("b");
    n.textContent = `${r.count} ${r.count === 1 ? "neues oder geändertes Teil" : "neue oder geänderte Teile"} (gelb)`;
    text.append(`Aus dem Raum „${title}“ ${r.count === 1 ? "käme" : "kämen"} `, n, ` in deinen Plan.${missing ? ` ${missing === 1 ? "Ein Bild fehlt" : `${missing} Bilder fehlen`}.` : ""}`);
    const button = (id: string, label: string, take: boolean) => {
      const b = document.createElement("button");
      b.type = "button"; b.id = id; b.textContent = label; if (take) b.className = "primary";
      b.addEventListener("click", () => {
        bar.remove(); lock(false); marked = new Set(); document.body.classList.remove("share-previewing"); ownPreview = false;
        put(old, false);
        if (take) { editor.commit(`Aus Raum „${title}“ übernehmen`, (pr) => Object.assign(pr, r.project)); env.toast(`Übernommen: ${r.count} ${r.count === 1 ? "Teil" : "Teile"} aus „${title}“. Rückgängig geht mit Strg+Z.`); }
        else { for (const id of newImages) delete editor.assets[id]; env.toast("Abgebrochen – dein Plan ist wie vorher."); }
        env.fit();
      });
      return b;
    };
    bar.append(text, button("live-take-ok", "Übernehmen", true), button("live-take-no", "Abbrechen", false));
    document.body.append(bar);
  }

  return {
    get session() { return live.session; },
    get readOnly() { return readOnly; },
    get previewing() { return ownPreview; },
    get remote() { return showing; },
    get marked() { return marked; },
    changed() {
      if (!live.session) return showing || ownPreview;
      if (!showing) { live.session.changed(); images?.check(); }
      return true;
    },
    create: async (name) => { newName = name; try { await live.create(); } finally { newName = ""; } }, leave: () => live.leave(), get name() { return live.name(); }, rename: (n) => live.rename(n),
    links: () => {
      const l = live.session?.saved.links; if (!l) return [];
      const code = live.roomCode(); return [...(code ? [code] : []), live.linkRow("Link zum Mitarbeiten", "Darf zusehen und im Plan mitarbeiten.", l.edit, "together-link-edit"), live.linkRow("Link nur zum Ansehen", "Zum Beispiel für den Kunden.", l.view, "together-link-view")];
    },
    propose: (name, text) => {
      try { parsePlan(text); } catch (e) { env.toast((e as Error).message, true); return; }
      void live.propose(name, text);
    },
  };
}
