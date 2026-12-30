/**
 * Gebäude gemeinsam bearbeiten: verbindet die Gebäudeplanung mit den Live-Räumen (src/live).
 * Das eigene Gebäude und seine Rückgängig-Schritte werden beim Betreten beiseitegelegt und kommen beim Verlassen zurück.
 */
import { LiveImages, collectImages } from "../live/blobs";
import { liveOn } from "../live/config";
import { changesBetween, type Order } from "../live/order";
import type { LiveSession } from "../live/session";
import type { Entry } from "../live/sync";
import { setupLive } from "../live/ui";
import { packText, unpackText } from "../asm/liveDoc";
import { bumpPart } from "./catalog";
import { $, button, closeWin, download, el, toast } from "./dom";
import { blobId, buildHouse, flattenHouse, idOfKey, mergeHouse } from "./liveDoc";
import { emptyHouse, fileName, findElement, imageRefs, serialize, type House } from "./model";
import { KEY, S, idbSet } from "./store";

let live: ReturnType<typeof setupLive> | null = null, blobs: LiveImages | null = null;
export const liveSession = (): LiveSession | null => live?.session ?? null;
let ord: Order = new Map(), patches: Map<string, Entry | null>[] = [], own: { house: House; assets: Record<string, string>; undo: unknown } | null = null, before: House | null = null, showing = false;
/** Formen nach Server-Kennung, dazu alles gepackt zum Hochladen */
let tri: Record<string, string> = {}, packed: Record<string, string> = {}; const packing = new Set<string>();

const parts = (h: House) => h.parts.map((p) => blobId(p.id)), refs = (h: House) => new Set([...parts(h), ...[...imageRefs(h)].map(blobId)]);
/** Bilder und Formen aus dem eigenen Stand bereitlegen, fehlende holen */
function checkFiles(): void {
  const im = blobs; if (!im) return; const h = S.h;
  for (const a of imageRefs(h)) { const url = S.assets[a]; if (url) packed[blobId(a)] ??= url; }
  for (const p of h.parts) { const id = blobId(p.id); if (packed[id] || packing.has(id) || waiting.has(id)) continue; tri[id] = p.tri; packing.add(id); void packText(p.tri).then((z) => { packed[id] = z; }).finally(() => { packing.delete(id); if (blobs === im) im.check(); }); }
  im.check();
}
/** Formen, die noch vom Server kommen: bis dahin steht ein Quader */
const waiting = new Set<string>();
async function arrived(id: string, url: string): Promise<void> {
  packed[id] = url; const im = blobs;
  for (const a of imageRefs(S.h)) if (blobId(a) === id) { S.assets[a] = url; S.loadImages(); return; }
  const t = await unpackText(url, 20_000_000); if (!t || blobs !== im) return; tri[id] = t; waiting.delete(id);
  for (const p of S.h.parts) if (blobId(p.id) === id) { S.h.parts = S.h.parts.map((q) => (q === p ? { ...p, tri: t } : q)); bumpPart(p.id); show(S.h); }
}
function show(h: House): void { showing = true; try { S.adopt(h); } finally { showing = false; } }
export const liveChanged = (): void => { if (showing || !live?.session || before) return; if (!S.readOnly) { live.session.changed(); checkFiles(); } };

/** was gerade gezogen wird, überschreibt niemand von außen */
function keepDragged(next: House): House {
  if (!S.dragging) return next;
  for (const id of S.sel) { const mine = findElement(S.h, id), there = findElement(next, id); if (mine && there) Object.assign(there.el, structuredClone(mine.el)); }
  return next;
}
const lock = (ro: boolean): void => { if (S.readOnly === ro) return; if (ro && S.dragging) S.end(false); S.readOnly = ro; document.body.classList.toggle("live-readonly", ro); S.tell("auswahl"); };
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const read = (t: string): { house: House; assets: Record<string, string> } | null => { try { const f = S.read(t); return f.house.walls.length + f.house.items.length + f.house.zones.length ? f : null; } catch { return null; } };

export function setupHouseLive(o: { fit: () => void; people: (p: HTMLElement | null) => void }): void {
  if (!liveOn()) return; $("gb-live").hidden = false;
  const m0 = S.mark, r0 = S.rebase; S.mark = () => (live?.session ? patches.length : m0());
  S.rebase = (h, from) => { if (!live?.session) return r0(h, from); if (from >= patches.length) return h; const e = flattenHouse(h, new Map(ord)); for (const p of patches.slice(from)) for (const [k, v] of p) if (v) e.set(k, v); else e.delete(k); return buildHouse(e, tri) ?? h; };
  const preview = (theirs: House, assets: Record<string, string>): number => { before ??= S.h; const m = mergeHouse(before, theirs); Object.assign(S.assets, assets); m.doc.meta = { ...before.meta }; show(m.doc); S.loadImages(); S.select([...m.added, ...m.updated].filter((id) => findElement(m.doc, id))); checkFiles(); return m.added.length || m.updated.length; };
  live = setupLive({
    kind: "house", what: "diesem Gebäude", button: $("gb-live"), toast,
    words: { the: "Das Gebäude", own: "dein eigenes Gebäude", intoOwn: "dein eigenes Gebäude", invite: "zum gemeinsamen Gebäude", unit: ["Teil", "Teile"] },
    adapter: {
      flatten: () => flattenHouse(before ?? S.h, ord), title: () => S.h.meta.name.trim() || "Gebäude", titleOf: (e) => String(e.get("title")?.v ?? "").trim() || "Gebäude",
      show: (entries, mark) => {
        const cur = before ?? S.h; before = null; const old = flattenHouse(cur, new Map(ord)), h = buildHouse(entries, tri, ord); if (!h) return;
        for (const p of h.parts) if (!tri[blobId(p.id)]) waiting.add(blobId(p.id));
        const diff = changesBetween(old, entries); if (diff.size) patches.push(diff); show(keepDragged(h)); if (mark) S.select([...mark].map(idOfKey).filter((x): x is string => !!x && !!findElement(h, x))); checkFiles();
      },
    },
    joined: (s) => {
      blobs?.stop(); const im = (blobs = new LiveImages(s.saved.link, s.me, { refs: () => new Set([...refs(S.h)].filter((id) => !packing.has(id))), images: () => packed, canEdit: () => s.can("edit") && !s.ended, loaded: (id, url) => void arrived(id, url), state: toast, word: { a: "Ein Bild oder Bauteil", the: "Bild oder Bauteil", this: "Dieses Bild oder Bauteil", of: "ein Bild oder Bauteil" } }));
      s.imageHandler = (id) => im.ready(id); const ui = s.onUi; let first = true;
      s.onUi = (what, data) => { ui(what, data); if (what === "hello") { checkFiles(); void im.refresh(); if (first) { first = false; requestAnimationFrame(o.fit); } } };
    },
    enter: () => {
      closeWin(); if (S.dragging) S.end(); void idbSet(KEY, S.text()).catch(() => { /* privates Fenster */ }); own = { house: S.h, assets: S.assets, undo: S.takeUndo() }; ord = new Map(); patches = []; before = null; tri = {}; packed = {}; waiting.clear(); for (const p of S.h.parts) tri[blobId(p.id)] = p.tri; S.assets = { ...S.assets }; show(structuredClone(S.h));
    },
    leave: () => { closeWin(); if (S.dragging) S.end(false); blobs?.stop(); blobs = null; patches = []; before = null; tri = {}; packed = {}; waiting.clear(); const q = own ?? { house: emptyHouse(), assets: {}, undo: [[], []] }; own = null; S.sel.clear(); S.room = null; S.assets = q.assets; S.putUndo(q.undo); show(q.house); requestAnimationFrame(o.fit); },
    lock,
    merge: {
      unit: ["neues Teil", "neue Teile"],
      pack: async (t) => {
        const f = read(t); if (!f || !blobs) return t; const files: Record<string, string> = {};
        for (const a of imageRefs(f.house)) if (f.assets[a]) files[blobId(a)] = packed[blobId(a)] ??= f.assets[a]; for (const p of f.house.parts) { const id = blobId(p.id); tri[id] = p.tri; files[id] = packed[id] ??= await packText(p.tri); }
        if (Object.keys(files).length) { toast("Bilder und Bauteile werden in den Raum geladen …"); await blobs.put(files); } const h = { ...f.house, lines: [], parts: f.house.parts.map((p) => ({ ...p, tri: "AAAA" })) }; return serialize({ house: h, assets: {} });
      },
      preview: (t) => { const f = read(t); if (!f) return null; fill(f.house); return preview(f.house, f.assets); },
      apply: (t) => { const f = read(t); if (!f) return null; fill(f.house); const base = before ?? S.h; before = null; const m = mergeHouse(base, f.house); m.doc.meta = { ...base.meta }; show(m.doc); S.select(); live?.session?.changed(); checkFiles(); return m.added.length || m.updated.length; },
    },
    peopleChanged: (p) => o.people(p),
    mergeOwn: (entries, title, link) => void (async () => {
      const mine = S.h, r = await fetchRoom(entries, link); if (!r || live?.session || S.h !== mine) return; const m = mergeHouse(mine, r.house), ids = [...m.added, ...m.updated]; if (!ids.length) { toast(`Nichts Neues – alles aus „${title}“ steht schon in deinem Gebäude.`); return; }
      const old = S.assets; S.assets = { ...S.assets, ...r.assets }; document.body.classList.add("share-previewing"); show(m.doc); S.loadImages(); S.select(ids.filter((i) => findElement(m.doc, i))); o.fit(); lock(true);
      const words = count(ids.length, "neues oder geändertes Teil", "neue oder geänderte Teile"), done = (take: boolean) => { bar.remove(); lock(false); document.body.classList.remove("share-previewing"); S.select(); show(mine); if (take) { S.edit((h) => { Object.assign(h, m.doc); }); toast(`Übernommen: ${words} aus „${title}“. Rückgängig geht mit Strg+Z.`); } else { S.assets = old; toast("Abgebrochen – dein Gebäude ist wie vorher."); } o.fit(); };
      const bar = el("div", { class: "share-preview", id: "live-take-bar", role: "alert" }, el("span", {}, `Aus dem Raum „${title}“ ${ids.length === 1 ? "käme" : "kämen"} `, el("b", { text: `${words} (blau markiert)` }), ` in dein Gebäude.${r.missing ? ` ${count(r.missing, "Bild fehlt", "Bilder fehlen")}.` : ""}`), button("Übernehmen", () => done(true), { id: "live-take-ok", cls: "primary" }), button("Abbrechen", () => done(false), { id: "live-take-no" })); document.body.append(bar);
    })(),
    saveCopy: (entries, link) => void (async () => { const r = await fetchRoom(entries, link); if (!r) return; download(fileName(r.house, "gebaeude.json"), new Blob([serialize(r)], { type: "application/json" })); toast(r.missing ? `Kopie gespeichert, aber ${count(r.missing, "Bild ist", "Bilder sind")} nicht mehr verfügbar.` : "Kopie gespeichert – sie liegt in deinem Download-Ordner. Mit „Öffnen“ machst du sie zu deinem eigenen Gebäude.", !!r.missing); })(),
  });
}
/** Datei mit Teilen in den Raum einbringen (die anderen stimmen ab); false = nicht in einem Raum */
export function proposeHouse(name: string, text: string): boolean { if (!live?.session) return false; if (!read(text)) { toast("In dieser Datei ist kein Gebäude.", true); return true; } void live.propose(name, text); return true; }
function fill(h: House): void { for (const p of h.parts) { const t = tri[blobId(p.id)]; if (t) p.tri = t; else waiting.add(blobId(p.id)); } }
async function fetchRoom(entries: Map<string, Entry>, link: Parameters<typeof collectImages>[0]): Promise<{ house: House; assets: Record<string, string>; missing: number } | null> {
  const h = buildHouse(entries); if (!h) return null; const { images, missing } = await collectImages(link, refs(h), live?.session?.saved.link.room === link.room ? packed : {}), assets: Record<string, string> = {}; let lost = missing;
  for (const a of imageRefs(h)) if (images[blobId(a)]) assets[a] = images[blobId(a)]; for (const p of h.parts) { const z = images[blobId(p.id)], t = z ? await unpackText(z, 20_000_000) : null; if (t) p.tri = t; else if (z) lost++; }
  return { house: h, assets, missing: lost };
}
