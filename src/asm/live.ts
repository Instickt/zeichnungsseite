/**
 * Baugruppe gemeinsam bearbeiten: verbindet die Baugruppe mit den Live-Räumen (src/live).
 * Eigene Baugruppe und Rückgängig-Schritte werden beim Betreten beiseitegelegt und kommen beim Verlassen zurück.
 */
import { setupLive } from "../live/ui";
import type { LiveSession } from "../live/session";
import type { Entry } from "../live/sync";
import type { RoomLink } from "../live/crypto";
import { LiveImages, collectImages } from "../live/blobs";
import { changesBetween, type Order } from "../live/order";
import { blobId, buildAsm, fileKeyOf, flattenAsm, packText, partIdOf, unpackText, usedFiles } from "./liveDoc";
import { emptyDoc, fileName, mergeAsm, parse, serialize, type AsmDoc, type AsmPart } from "./model";

export interface LiveAsmEnv {
  doc(): AsmDoc;
  /** Baugruppe zeigen, ohne zu lösen und ohne sie als eigene Änderung weiterzugeben */
  show(d: AsmDoc): void;
  button: HTMLElement;
  toast(t: string, error?: boolean): void;
  download(name: string, text: string): void;
  /** Geometrie eines Teils laden (nur wenn seine Datei schon da ist) */
  ensureGeom(p: AsmPart): Promise<void>;
  hasGeom(key: string): boolean;
  /** neue Teile neben die Baugruppe `base` setzen (ihre Lage in `d` ändern) */
  beside(base: AsmDoc, d: AsmDoc, added: string[]): void;
  /** eigene Baugruppe sofort im Browser sichern */
  saveOwn(): void;
  fit(): void;
  /** Ziehen, Auswahl, offene Fenster beenden */
  stopWork(): void;
  /** gerade gezogenes Teil: seine Lage nicht von außen überschreiben */
  dragged(): string | null;
  /** Rückgängig-Schritte herausnehmen bzw. zurücklegen */
  takeUndo(): unknown;
  putUndo(u: unknown): void;
  /** Teilnehmerliste bzw. „Meine Räume“ im Baum zeigen */
  people(panel: HTMLElement): void;
  /** Vorschau übernehmen: neuer Stand als ein Rückgängig-Schritt */
  take(old: AsmDoc, next: AsmDoc): void;
}
export interface LiveAsm {
  readonly session: LiveSession | null;
  readonly readOnly: boolean;
  /** gelb markierte Teile (Vorschau) */
  readonly marked: Set<string>;
  readonly people: HTMLElement;
  /** Stand der fremden Änderungen – gehört in jeden Rückgängig-Schritt */
  readonly mark: number;
  /** Änderung melden. "eigen" = wie immer speichern, "raum" = im Raum weitergegeben, "zurück" = war nicht erlaubt und ist zurückgenommen */
  changed(): "eigen" | "raum" | "zurück";
  /** Rückgängig: was andere seitdem geändert haben, bleibt */
  rebase(d: AsmDoc, from: number): AsmDoc;
  propose(name: string, text: string): void;
  /** beim Start geladene eigene Baugruppe, falls man schon im Raum ist → true */
  keepOwn(d: AsmDoc): boolean;
}

export function setupLiveAsm(env: LiveAsmEnv): LiveAsm {
  let readOnly = false, preview = false;
  let marked = new Set<string>();
  let ord: Order = new Map();
  let patches: Map<string, Entry | null>[] = [];
  let own: { doc: AsmDoc; undo: unknown } | null = null;
  /** zuletzt gezeigter Stand (bei „nur ansehen“ wird darauf zurückgesetzt) */
  let base = new Map<string, Entry>();
  let before: AsmDoc | null = null;
  let blobs: LiveImages | null = null;
  /** gepackte Dateien nach Server-Kennung, ausgepackte nach Datei-Kennung */
  let packed: Record<string, string> = {};
  let text: Record<string, string> = {};
  const packing = new Set<string>();
  let lastBlocked = 0;

  const flat = (d: AsmDoc, o: Order = new Map(ord)) => flattenAsm(d, o);
  const hiddenOf = (d: AsmDoc) => new Set([...d.parts, ...d.groups].filter((x) => x.hidden).map((x) => x.id));
  const store = (d: AsmDoc) => { for (const [k, f] of Object.entries(d.files)) if (f.text) text[k] = f.text; };
  const put = (d: AsmDoc) => { env.show(d); loadGeoms(); };
  const lock = (ro: boolean) => {
    if (readOnly === ro) return;
    readOnly = ro;
    if (ro) { env.stopWork(); base = flat(env.doc()); }
    document.body.classList.toggle("live-readonly", ro);
  };
  /** fehlende Geometrie nachladen, sobald ihre Datei da ist */
  let loading = false;
  function loadGeoms(): void {
    if (loading) return;
    const d = env.doc();
    const next = d.parts.find((p) => !env.hasGeom(p.geom) && !bad.has(p.geom) && (p.std || d.files[fileKeyOf(p.geom) ?? ""]?.text));
    if (!next) return;
    loading = true;
    void env.ensureGeom(next).catch(() => { bad.add(next.geom); env.toast(`„${next.name}“ konnte nicht gezeigt werden.`, true); }).then(() => {
      if (!env.hasGeom(next.geom)) bad.add(next.geom);
      loading = false;
      const first = !shown && env.doc().parts.every((p) => env.hasGeom(p.geom) || bad.has(p.geom));
      env.show(env.doc());
      if (first) { shown = true; env.fit(); }
      loadGeoms();
    });
  }
  const bad = new Set<string>();
  let shown = false;
  const refs = (d: AsmDoc) => new Set([...usedFiles(d)].map(blobId));
  /** benutzte Dateien packen (zum Hochladen) und fehlende holen */
  function checkFiles(): void {
    if (!blobs) return;
    const d = env.doc();
    for (const k of usedFiles(d)) {
      const id = blobId(k), t = d.files[k]?.text;
      if (!t || packed[id] || packing.has(id)) continue;
      text[k] = t; packing.add(id);
      const im = blobs;
      void packText(t).then((z) => { packed[id] = z; }).finally(() => { packing.delete(id); if (blobs === im) im.check(); });
    }
    blobs.check();
  }
  async function arrived(id: string, url: string): Promise<void> {
    packed[id] = url;
    const t = await unpackText(url), d = env.doc(), im = blobs;
    if (!t || !im) return;
    for (const k of usedFiles(d)) if (blobId(k) === id) { text[k] = t; if (d.files[k]) d.files[k].text = t; }
    loadGeoms();
  }

  const mergePreview = (theirs: AsmDoc): number => {
    before ??= env.doc();
    const m = mergeAsm(before, theirs);
    marked = new Set([...m.added, ...m.updated]);
    store(m.doc); put({ ...m.doc, title: before.title });
    checkFiles();
    return m.added.length || m.updated.length;
  };
  const read = (json: string): AsmDoc | null => { try { const d = parse(json); for (const [k, f] of Object.entries(d.files)) if (!f.text) f.text = text[k] ?? ""; return d.parts.length ? d : null; } catch { return null; } };

  const live = setupLive({
    kind: "asm", what: "dieser Baugruppe", button: env.button, toast: env.toast,
    words: { the: "Die Baugruppe", own: "deine eigene Baugruppe", intoOwn: "deine eigene Baugruppe", invite: "zur gemeinsamen Baugruppe", unit: ["Teil", "Teile"] },
    adapter: {
      flatten: () => flattenAsm(before ?? env.doc(), ord),
      title: () => env.doc().title.trim() || "Baugruppe",
      titleOf: (e) => String(e.get("title")?.v ?? "").trim() || "Baugruppe",
      show: (entries, mark) => {
        const cur = before ?? env.doc(); before = null;
        const old = flat(cur), d = buildAsm(entries, text, hiddenOf(cur), ord);
        if (!d) return;
        const diff = changesBetween(old, entries);
        marked = new Set([...(mark ?? [])].map(partIdOf).filter((x): x is string => !!x));
        if (diff.size) patches.push(diff);
        const drag = env.dragged(), mine = drag ? cur.parts.find((p) => p.id === drag) : null, there = mine && d.parts.find((p) => p.id === drag);
        if (mine && there) there.pose = mine.pose;
        base = new Map(entries);
        put(d); checkFiles();
      },
    },
    joined: (s) => {
      blobs?.stop();
      const im = blobs = new LiveImages(s.saved.link, s.me, {
        refs: () => new Set([...refs(env.doc())].filter((id) => !packing.has(id))), images: () => packed, canEdit: () => s.can("edit") && !s.ended,
        loaded: (id, url) => void arrived(id, url), state: env.toast,
        word: { a: "Eine STEP-Datei", the: "STEP-Datei", this: "Diese STEP-Datei", of: "ein Teil" },
      });
      s.imageHandler = (id) => im.ready(id);
      const ui = s.onUi; let first = true;
      s.onUi = (what, data) => { ui(what, data); if (what === "hello") { checkFiles(); void im.refresh(); if (first) { first = false; requestAnimationFrame(env.fit); } } };
    },
    enter: () => {
      env.stopWork(); env.saveOwn();
      own = { doc: env.doc(), undo: env.takeUndo() };
      ord = new Map(); patches = []; marked = new Set(); before = null; packed = {}; text = {}; bad.clear(); shown = false;
      store(own.doc);
      env.show(structuredClone(own.doc));
    },
    leave: () => {
      env.stopWork();
      blobs?.stop(); blobs = null; marked = new Set(); before = null; patches = []; packed = {}; text = {}; bad.clear(); shown = false;
      const o = own ?? { doc: emptyDoc(), undo: null };
      own = null;
      env.putUndo(o.undo);
      put(o.doc); env.fit();
    },
    lock,
    merge: {
      unit: ["neues Teil", "neue Teile"],
      pack: async (json) => {
        const d = read(json); if (!d || !blobs) return json;
        for (const p of d.parts) { try { await env.ensureGeom(p.std ? p : withFile(d, p)); } catch { throw new Error(`„${p.name}“ aus der Datei kann nicht gelesen werden.`); } }
        // Platz gleich festlegen, damit alle dieselbe Vorschau sehen
        const m = mergeAsm(env.doc(), d);
        if (!m.same) env.beside(env.doc(), d, d.parts.map((p) => p.id));
        const files: Record<string, string> = {};
        for (const k of usedFiles(d)) { text[k] = d.files[k].text; files[blobId(k)] = packed[blobId(k)] ??= await packText(d.files[k].text); }
        if (Object.keys(files).length) { env.toast("STEP-Dateien werden in den Raum geladen …"); await blobs.put(files); }
        return serialize({ ...d, files: Object.fromEntries([...usedFiles(d)].map((k) => [k, { name: d.files[k].name, text: "" }])) });
      },
      preview: (json) => { const d = read(json); return d ? mergePreview(d) : null; },
      apply: (json) => {
        const d = read(json); if (!d) return null;
        if (before) { put(before); before = null; }
        const m = mergeAsm(env.doc(), d), cur = env.doc().title;
        marked = new Set(); store(m.doc);
        put({ ...m.doc, title: cur }); live.session?.changed(); checkFiles();
        return m.added.length || m.updated.length;
      },
    },
    peopleChanged: (panel) => env.people(panel),
    mergeOwn: (entries, title, link) => void takeOver(entries, title, link),
    saveCopy: (entries, link) => void (async () => {
      const r = await fetchRoom(entries, link); if (!r) return;
      env.download(`${fileName(r.doc.title)}.baugruppe.json`, serialize(r.doc));
      env.toast(r.missing ? `Kopie gespeichert, aber ${r.missing === 1 ? "eine STEP-Datei ist" : `${r.missing} STEP-Dateien sind`} nicht mehr verfügbar.` : "Kopie gespeichert – sie liegt in deinem Download-Ordner. Mit „Öffnen“ machst du sie zu deiner eigenen Baugruppe.", !!r.missing);
    })(),
  });
  /** Datei eines fremden Teils kurz mitbenutzen, um seine Geometrie zu laden */
  function withFile(d: AsmDoc, p: AsmPart): AsmPart { const k = fileKeyOf(p.geom); if (k && d.files[k] && !env.doc().files[k]) env.doc().files[k] = d.files[k]; return p; }
  /** Raum-Stand samt Dateien (Browser-Kopie, sonst Server); Teile ohne Datei fallen weg */
  async function fetchRoom(entries: Map<string, Entry>, link: RoomLink): Promise<{ doc: AsmDoc; missing: number } | null> {
    const d = buildAsm(entries); if (!d) return null;
    const { images, missing } = await collectImages(link, refs(d), live.session?.saved.link.room === link.room ? packed : {});
    let lost = missing;
    for (const k of usedFiles(d)) { const z = images[blobId(k)], t = z ? await unpackText(z) : null; if (t) d.files[k].text = t; else { if (z) lost++; delete d.files[k]; } }
    d.parts = d.parts.filter((p) => { const k = fileKeyOf(p.geom); return !k || !!d.files[k]; });
    return { doc: parse(serialize(d)), missing: lost };
  }

  /** Raum-Stand in die eigene Baugruppe einarbeiten: gelbe Vorschau, dann Übernehmen oder Abbrechen */
  async function takeOver(entries: Map<string, Entry>, title: string, link: RoomLink): Promise<void> {
    if (preview) return;
    preview = true;
    const old = env.doc(), r = await fetchRoom(entries, link);
    if (!r || live.session || env.doc() !== old) { preview = false; return; }
    for (const p of r.doc.parts) { try { await env.ensureGeom(withFile(r.doc, p)); } catch { /* wird gleich gemeldet */ } }
    const m0 = mergeAsm(old, r.doc);
    if (!m0.same && old.parts.length) env.beside(old, r.doc, r.doc.parts.map((p) => p.id));
    const m = mergeAsm(old, r.doc), next = { ...m.doc, title: old.parts.length ? old.title : r.doc.title };
    const n = [...flat(next, new Map())].filter(([k, e]) => /^[px]:/.test(k) && JSON.stringify(flat(old, new Map()).get(k)) !== JSON.stringify(e)).map(([k]) => k.slice(2));
    const ids = new Set(n);
    if (!ids.size) { preview = false; env.toast(`Nichts Neues – alles aus „${title}“ steht schon in deiner Baugruppe.`); return; }
    env.stopWork(); marked = ids; document.body.classList.add("share-previewing");
    env.show(next); env.fit(); lock(true);
    const bar = document.createElement("div");
    bar.className = "share-preview"; bar.id = "live-take-bar"; bar.setAttribute("role", "alert");
    const words = `${ids.size} ${ids.size === 1 ? "neues oder geändertes Teil" : "neue oder geänderte Teile"} (gelb)`;
    const span = document.createElement("span"), b = document.createElement("b"); b.textContent = words;
    span.append(`Aus dem Raum „${title}“ ${ids.size === 1 ? "käme" : "kämen"} `, b, ` in deine Baugruppe.${r.missing ? ` ${r.missing === 1 ? "Eine Datei fehlt" : `${r.missing} Dateien fehlen`}.` : ""}`);
    const button = (id: string, label: string, take: boolean) => {
      const x = document.createElement("button"); x.type = "button"; x.id = id; x.textContent = label; if (take) x.className = "primary";
      x.addEventListener("click", () => {
        bar.remove(); lock(false); marked = new Set(); preview = false; document.body.classList.remove("share-previewing");
        if (take) { env.take(old, next); env.toast(`Übernommen: ${words.replace(" (gelb)", "")} aus „${title}“. Rückgängig geht mit Strg+Z.`); }
        else { env.show(old); env.toast("Abgebrochen – deine Baugruppe ist wie vorher."); }
        env.fit();
      });
      return x;
    };
    bar.append(span, button("live-take-ok", "Übernehmen", true), button("live-take-no", "Abbrechen", false));
    document.body.append(bar);
  }

  return {
    get session() { return live.session; }, get readOnly() { return readOnly; }, get marked() { return marked; }, people: live.people,
    get mark() { return patches.length; },
    changed() {
      if (readOnly) {
        if (!changesBetween(base, flat(env.doc())).size) return live.session ? "raum" : "eigen";
        const d = buildAsm(base, { ...text, ...Object.fromEntries(Object.entries(env.doc().files).map(([k, f]) => [k, f.text])) }, hiddenOf(env.doc()));
        if (d) env.show(d);
        if (Date.now() - lastBlocked > 1500) { lastBlocked = Date.now(); env.toast(document.body.classList.contains("share-previewing") ? "Erst die Vorschau übernehmen oder abbrechen." : "Du kannst hier gerade nur ansehen.", true); }
        return "zurück";
      }
      if (!live.session) return "eigen";
      live.session.changed(); checkFiles();
      return "raum";
    },
    rebase(d, from) {
      if (!live.session || from >= patches.length) return d;
      const o = new Map(ord), e = flat(d, o);
      for (const patch of patches.slice(from)) for (const [k, v] of patch) if (v) e.set(k, v); else e.delete(k);
      return buildAsm(e, text, hiddenOf(d)) ?? d;
    },
    propose: (name, json) => { const d = read(json); if (!d) { env.toast("In dieser Datei ist keine Baugruppe.", true); return; } void live.propose(name, json); },
    keepOwn: (d) => { if (!own) return false; own.doc = d; return true; },
  };
}
