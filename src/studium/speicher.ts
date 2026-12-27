/** Ablage nur auf diesem Gerät (IndexedDB), mit älteren Fassungen zum Zurückholen. */
import { neueArbeit, pruefeDatei, type Arbeit } from "./modell";

const oeffne = (): Promise<IDBDatabase> => new Promise((ok, no) => { const r = indexedDB.open("bkb-studium", 1); r.onupgradeneeded = () => { r.result.createObjectStore("arbeit"); r.result.createObjectStore("fassung"); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
let db: Promise<IDBDatabase> | null = null;
async function tu<T>(laden: "arbeit" | "fassung", art: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await (db ??= oeffne().catch((e) => { db = null; throw e; }));
  return new Promise((ok, no) => { const t = d.transaction(laden, art), r = f(t.objectStore(laden)); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error ?? r.error); });
}
export async function lade(): Promise<Arbeit> { const r = await tu("arbeit", "readonly", (s) => s.get("jetzt")); return pruefeDatei(r) ?? neueArbeit(); }
export const sichere = (a: Arbeit): Promise<unknown> => tu("arbeit", "readwrite", (s) => s.put(structuredClone(a), "jetzt"));
export interface Fassung { at: number; grund: string; a: Arbeit }
const BEHALTEN = 25;
export async function fassungen(): Promise<Fassung[]> { return ((await tu("fassung", "readonly", (s) => s.getAll())) as Fassung[]).sort((x, y) => y.at - x.at); }
export async function neueFassung(a: Arbeit, grund: string): Promise<void> {
  // Links gehören nicht in alte Fassungen: beim Zurückholen bleiben die heutigen
  const at = Date.now(); await tu("fassung", "readwrite", (s) => s.put({ at, grund, a: { ...structuredClone(a), freigaben: [] } }, at));
  const alle = (await tu("fassung", "readonly", (s) => s.getAllKeys())) as number[]; for (const k of alle.sort((x, y) => y - x).slice(BEHALTEN)) await tu("fassung", "readwrite", (s) => s.delete(k));
}
/** Kleine Merkzettel neben der Arbeit, zum Beispiel der letzte gemeinsame Stand mit dem Konto */
export const gemerkt = async <T>(k: string): Promise<T | null> => ((await tu("arbeit", "readonly", (s) => s.get(k))) as T | undefined) ?? null;
export const merke = (k: string, v: unknown): Promise<unknown> => (v === null ? tu("arbeit", "readwrite", (s) => s.delete(k)) : tu("arbeit", "readwrite", (s) => s.put(v, k)));
