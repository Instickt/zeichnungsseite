/**
 * Brücke zwischen Gebäudeplanung und Leitungsplan. Beide Seiten legen im Browser ab, was die andere braucht, und lesen den Stand der
 * anderen, sobald sie offen oder wieder vorne sind. Jede Seite ändert nur ihre eigene Arbeit.
 *
 * Wände, Öffnungen, Decken und das Grundriss-Bild gehören dem Gebäude, Leitungen dem Leitungsplan. Geräte gibt es in beiden:
 * Wer eines setzt, verschiebt oder löscht, ändert es auch auf der anderen Seite (mergeDevs).
 */
import type { Point } from "./viewport";

export interface LinkPart { id: string; name: string; w: number; d: number; h: number; tri: string; cols?: [number, string][] }
export interface LinkDev {
  id: string; /** „dev:kassette“, „edev:steckdose“ oder „teil:<Kennung>“ */ kind: string; storey: string;
  x: number; y: number; rot: number; /** Unterkante über dem Fußboden, null = nicht eingetragen */ z: number | null; w: number; d: number; h: number; label: string;
}
export interface LinkLine { id: string; name: string; color: string; round: boolean; w: number; h: number; pts: [number, number, number][]; sort: "rohr" | "kanal" | "kabel"; /** liegt in diesem Kabelkanal */ tray?: string }
/** was die Seite von der anderen zuletzt gesehen hat: Stand, oder null = dort gelöscht und hier nachgezogen */
export type Seen = Record<string, string | null>;
export interface HouseOut {
  id: string; name: string; at: number; /** Prüfsumme vom Baukörper */ rev: string;
  storeys: { id: string; name: string; z: number; /** lichte Höhe */ clear: number; h: number; slab: number; pic?: { url: string; x: number; y: number; k: number; w: number; h: number } }[];
  walls: { id: string; storey: string; pts: Point[]; h: number }[];
  openings: { id: string; wall: string; storey: string; kind: "door" | "window"; at: Point; angle: number; w: number; h: number; sill: number; flip: number }[];
  slabs: { id: string; storey: string; pts: Point[]; t: number }[];
  rooms: { id: string; storey: string; name: string; use: string; at: Point }[];
  devs: LinkDev[]; parts: LinkPart[]; seen: Seen;
}
export interface PlanOut { id: string; at: number; page: string; plan: string; devs: LinkDev[]; parts: LinkPart[]; lines: LinkLine[]; seen: Seen }

/* ---------- Ablage ---------- */
const DB = "bkb-gebaeude", STORE = "kv";
function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return new Promise((res) => {
    const q = indexedDB.open(DB, 1); q.onupgradeneeded = () => q.result.createObjectStore(STORE); q.onerror = () => res(null);
    q.onsuccess = () => { try { const t = q.result.transaction(STORE, mode), r = f(t.objectStore(STORE)); t.oncomplete = () => { q.result.close(); res((r.result as T | undefined) ?? null); }; t.onerror = t.onabort = () => { q.result.close(); res(null); }; } catch { q.result.close(); res(null); } };
  });
}
const read = async <T>(k: string): Promise<T | null> => { const t = await run<unknown>("readonly", (s) => s.get(k)); if (typeof t !== "string") return null; try { return JSON.parse(t) as T; } catch { return null; } };
export const readHouseOut = (id: string): Promise<HouseOut | null> => read(`haus:${id}`);
export const readPlanOut = (id: string): Promise<PlanOut | null> => read(`plan:${id}`);
const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("bkb-gebaeude");
type Side = "haus" | "plan";
export async function put(side: Side, o: HouseOut | PlanOut): Promise<void> { await run("readwrite", (s) => s.put(JSON.stringify(o), `${side}:${o.id}`)); channel?.postMessage({ side, id: o.id }); }
export async function forget(id: string): Promise<void> { await run("readwrite", (s) => s.delete(`haus:${id}`)); await run("readwrite", (s) => s.delete(`plan:${id}`)); channel?.postMessage({ side: "aus", id }); }
/** welches Gebäude der Leitungsplan gerade öffnen soll */
export const askPlan = (id: string): Promise<unknown> => run("readwrite", (s) => s.put(id, "oeffnen"));
export const peekAsk = (): Promise<string | null> => run<string>("readonly", (s) => s.get("oeffnen") as IDBRequest<string>);
export async function takeAsk(): Promise<string | null> { const id = await run<string>("readonly", (s) => s.get("oeffnen") as IDBRequest<string>); if (id) await run("readwrite", (s) => s.delete("oeffnen")); return id; }
/** meldet, wenn die andere Seite etwas Neues hat oder dieses Fenster wieder vorne ist */
export function onNews(from: Side, f: (id: string | null, gone: boolean) => void): void {
  channel?.addEventListener("message", (e: MessageEvent<{ side: string; id: string }>) => { if (e.data?.side === from || e.data?.side === "aus") f(e.data.id, e.data.side === "aus"); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") f(null, false); }); window.addEventListener("pageshow", (e) => { if (e.persisted) f(null, false); });
}

/* ---------- Geräte abgleichen ---------- */
/** Stand eines Geräts, wie er verglichen wird */
export const sig = (d: LinkDev): string => [d.kind, d.storey, Math.round(d.x), Math.round(d.y), Math.round((((d.rot % 360) + 360) % 360) * 10) / 10 % 360, d.z === null ? "" : Math.round(d.z), Math.round(d.w), Math.round(d.d), d.label].join("|");
export interface DevMerge { add: LinkDev[]; change: LinkDev[]; remove: string[]; seen: Seen }
/**
 * Änderungen der anderen Seite herausfinden. `theirSeen` sagt, was sie von mir schon kannte: Steht dort derselbe Stand, hat sie nichts geändert.
 * `iWin`: Kennen sich beide Seiten noch nicht (Datei auf einem anderen Gerät geöffnet), gilt mein Stand.
 */
export function mergeDevs(mine: LinkDev[], theirs: LinkDev[], mySeen: Seen, theirSeen: Seen, iWin: boolean): DevMerge {
  const out: DevMerge = { add: [], change: [], remove: [], seen: { ...mySeen } }, M = new Map(mine.map((d) => [d.id, d])), T = new Set(theirs.map((d) => d.id));
  for (const d of theirs) {
    const v = sig(d), m = M.get(d.id), ms = mySeen[d.id], ts = theirSeen[d.id];
    if (!m) { if (ms === null || ts === null || (ms === undefined && ts === undefined)) { out.add.push(d); out.seen[d.id] = v; } continue; }
    if (v !== sig(m)) {
      if (ms === undefined && ts === undefined) { if (iWin) continue; out.change.push(d); }
      else if (v !== ts && v !== ms) out.change.push(d);
    }
    out.seen[d.id] = v;
  }
  for (const d of mine) if (!T.has(d.id) && mySeen[d.id] !== null && (typeof theirSeen[d.id] === "string" || typeof mySeen[d.id] === "string")) { out.remove.push(d.id); out.seen[d.id] = null; }
  return out;
}
