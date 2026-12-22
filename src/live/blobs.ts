/**
 * Große Dateien im gemeinsamen Raum: Grundrisse und Fotos (Leitungsplan), STEP-Dateien (Baugruppen). Sie sind zu groß für den laufenden Abgleich und werden
 * deshalb getrennt übertragen: auf dem Gerät verschlüsselt, in Teilen auf den Raum-Server gelegt und
 * bei den anderen wieder zusammengesetzt. Eine Kopie bleibt im Browser (für die Raumliste, auch ohne Verbindung).
 */
import { LIVE } from "./config";
import { NO_IMAGE } from "./order";
import { importKey, openBytes, sealBytes, type Enc, type RoomLink } from "./crypto";

const PART = 600_000;
const TYPES = /^(image\/(png|jpeg|webp|gif|bmp|svg\+xml|x-icon|avif)|application\/gzip)$/;
const ID = /^[A-Za-z0-9_-]{1,60}$/;

/** Bild (data:-URL) → Bytes: Bildart, Zeilenende, Daten */
export function packImage(dataUrl: string): Uint8Array | null {
  const m = /^data:([^;,]+)((?:;[^,]*)?),/.exec(dataUrl);
  if (!m) return null;
  const body = dataUrl.slice(m[0].length);
  const bin = /;base64/.test(m[2]) ? atob(body) : unescape(encodeURIComponent(decodeURIComponent(body)));
  const head = new TextEncoder().encode(`${m[1]}\n`), out = new Uint8Array(head.length + bin.length);
  out.set(head);
  for (let i = 0; i < bin.length; i++) out[head.length + i] = bin.charCodeAt(i);
  return out;
}
export function unpackImage(b: Uint8Array): string | null {
  const nl = b.indexOf(10);
  if (nl < 0 || nl > 60) return null;
  const type = new TextDecoder().decode(b.subarray(0, nl));
  if (!TYPES.test(type)) return null;
  let s = "";
  for (let i = nl + 1; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(s)}`;
}

/* ---------- Kopie im Browser (IndexedDB) ---------- */
const STORE = "bilder";
function db<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  return new Promise((resolve) => {
    const req = indexedDB.open("bkbcadx-live-bilder", 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onerror = () => resolve(undefined);
    req.onsuccess = () => {
      const tx = req.result.transaction(STORE, mode), r = run(tx.objectStore(STORE));
      tx.oncomplete = () => { req.result.close(); resolve(r.result); };
      tx.onerror = tx.onabort = () => { req.result.close(); resolve(undefined); };
    };
  });
}
const cached = async (room: string, id: string): Promise<string | undefined> => (await db("readonly", (s) => s.get(`${room}:${id}`))) as string | undefined;
const cache = (room: string, id: string, url: string) => db("readwrite", (s) => s.put(url, `${room}:${id}`));
/** Raum vergessen: auch die Bilder von diesem Gerät entfernen */
window.addEventListener("live-room-forgotten", (e) => { const room = (e as CustomEvent<string>).detail; void db("readwrite", (s) => s.delete(IDBKeyRange.bound(`${room}:`, `${room}:\uffff`))); });

class ImageError extends Error { constructor(readonly status: number) { super(`Bild ${status}`); } }
const address = (l: RoomLink, rest: string, pid: string) => `${LIVE.api}/r/${l.room}/a${rest}?t=${encodeURIComponent(l.token)}&p=${encodeURIComponent(pid)}`;

async function download(l: RoomLink, key: CryptoKey, id: string, pid: string): Promise<string | null> {
  const parts: Uint8Array[] = [];
  for (let n = 0, of = 1; n < of; n++) {
    const r = await fetch(address(l, `/${id}/${n}`, pid), { cache: "no-store" });
    if (!r.ok) throw new ImageError(r.status);
    const j = await r.json() as { of: number; m: Enc };
    of = Math.min(60, j.of);
    parts.push(await openBytes(key, j.m));
  }
  const all = new Uint8Array(parts.reduce((a, b) => a + b.length, 0));
  let at = 0; for (const p of parts) { all.set(p, at); at += p.length; }
  return unpackImage(all);
}

/** Bilder für Herunterladen/Übernehmen einsammeln (Browser-Kopie, sonst Server) */
export async function collectImages(l: RoomLink, ids: Iterable<string>, have: Record<string, string>): Promise<{ images: Record<string, string>; missing: number }> {
  const images: Record<string, string> = {}; let missing = 0, key: CryptoKey | null = null;
  for (const id of ids) {
    let url = have[id] && have[id] !== NO_IMAGE ? have[id] : await cached(l.room, id);
    if (!url && ID.test(id)) try { key ??= await importKey(l.key); url = (await download(l, key, id, "")) ?? undefined; } catch { /* Raum weg oder keine Verbindung */ }
    if (url) images[id] = url; else missing++;
  }
  return { images, missing };
}

export class LiveImages {
  private key: Promise<CryptoKey>;
  private onServer = new Set<string>();
  private busy = new Set<string>();
  /** noch nicht auf dem Server: später wieder nachsehen */
  private waiting = new Set<string>();
  private tries = new Map<string, number>();
  private queue: Promise<void> = Promise.resolve();
  private listed = false;
  private stopped = false;
  private refused = new Set<string>();
  constructor(private link: RoomLink, private pid: string, private env: {
    refs(): Set<string>; images(): Record<string, string>; canEdit(): boolean;
    loaded(id: string, url: string): void; state(text: string, error?: boolean): void;
    /** wie die Sache in Meldungen heißt */
    word?: { a: string; the: string; this: string; of: string };
  }) { this.key = importKey(link.key); }
  private get word() { return this.env.word ?? { a: "Ein Bild", the: "Bild", this: "Dieses Bild", of: "ein Bild" }; }
  stop(): void { this.stopped = true; }
  /** nach dem Verbinden: was liegt schon auf dem Server? */
  async refresh(): Promise<void> {
    try {
      const r = await fetch(address(this.link, "", this.pid), { cache: "no-store" });
      if (!r.ok) return;
      this.onServer = new Set((await r.json() as { images: string[] }).images);
      this.listed = true; this.tries.clear(); this.waiting.clear();
      this.check();
    } catch { /* ohne Verbindung: beim nächsten Verbinden */ }
  }
  ready(id: string): void { this.onServer.add(id); this.waiting.delete(id); this.check(); }
  /** benutzte Bilder: fehlende laden, eigene neue hochladen */
  check(): void {
    if (this.stopped) return;
    const have = this.env.images();
    for (const id of this.env.refs()) {
      if (!ID.test(id) || this.busy.has(id)) continue;
      if (!have[id]) { if (!this.waiting.has(id)) void this.fetch(id); }
      else if (this.listed && !this.onServer.has(id) && !this.refused.has(id) && this.env.canEdit()) void this.upload(id, have[id]);
    }
  }
  /** wartet, bis diese Bilder auf dem Server liegen (vor einer Abstimmung) */
  async put(images: Record<string, string>): Promise<void> {
    for (const [id, url] of Object.entries(images)) {
      if (!ID.test(id)) throw new Error(`Diese Datei enthält ${this.word.of}, das nicht übertragen werden kann.`);
      if (!this.onServer.has(id)) await this.upload(id, url);
      if (!this.onServer.has(id)) throw new Error(`${this.word.a} aus der Datei konnte nicht in den Raum geladen werden.`);
    }
  }
  private async fetch(id: string): Promise<void> {
    this.busy.add(id);
    let url: string | null | undefined = null;
    try {
      url = await cached(this.link.room, id);
      if (!url) { url = await download(this.link, await this.key, id, this.pid); if (url) void cache(this.link.room, id, url); }
    } catch { /* noch nicht fertig hochgeladen */ }
    this.busy.delete(id);
    if (this.stopped) return;
    if (url) { this.env.loaded(id, url); return; }
    // der Server meldet sich, sobald es da ist; zur Sicherheit in wachsenden Abständen nachsehen
    const n = this.tries.get(id) ?? 0; this.tries.set(id, n + 1);
    this.waiting.add(id);
    if (n < 6) setTimeout(() => { this.waiting.delete(id); this.check(); }, 2000 * 2 ** n);
  }
  private upload(id: string, url: string): Promise<void> {
    this.busy.add(id);
    const run = async () => {
      try {
        void cache(this.link.room, id, url);
        const bytes = packImage(url);
        if (!bytes) { this.refused.add(id); return; }
        const key = await this.key, of = Math.ceil(bytes.length / PART);
        if (of > 60) throw new ImageError(413);
        for (let n = 0; n < of && !this.stopped; n++) {
          if (of > 1) this.env.state(`${this.word.the} wird in den Raum geladen … ${Math.round((n / of) * 100)} %`);
          const body = JSON.stringify(await sealBytes(key, bytes.subarray(n * PART, (n + 1) * PART)));
          const r = await fetch(`${address(this.link, `/${id}/${n}`, this.pid)}&of=${of}`, { method: "POST", headers: { "Content-Type": "application/json" }, body });
          if (!r.ok) throw new ImageError(r.status);
          if ((await r.json() as { done?: boolean }).done) { this.onServer.add(id); if (of > 1) this.env.state(`${this.word.the} ist im Raum – die anderen sehen es jetzt.`); }
        }
      } catch (e) {
        const status = e instanceof ImageError ? e.status : 0;
        if (status === 413) { this.refused.add(id); this.env.state(`${this.word.this} ist zu groß für den Raum oder der Raum ist voll. Die anderen sehen es nicht.`, true); }
        else if (status === 403) this.refused.add(id);
        else if (!this.stopped) setTimeout(() => this.check(), 5000);
      } finally { this.busy.delete(id); }
    };
    return (this.queue = this.queue.then(run));
  }
}
