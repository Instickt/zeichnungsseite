/**
 * Besprechung – Verbindung zum eigenen Raum-Server (Cloudflare Worker, Code: server/besprechung/worker.js).
 * Der Server reicht nur Verbindungsdaten weiter, verteilt den Chat und achtet auf die Spielregeln.
 * Ton und Bild laufen direkt zwischen den Geräten.
 */

/** Adresse des Servers. Zum Testen: ?server=http://127.0.0.1:8787 */
export const DEFAULT_API = "https://bkb-besprechung.marcel-baumann1.workers.dev";
export function apiBase(search: string = typeof location !== "undefined" ? location.search : ""): string {
  const m = /[?&]server=([^&]+)/.exec(search);
  if (m) {
    const u = decodeURIComponent(m[1]);
    if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(u)) return u;
  }
  return DEFAULT_API;
}
export const MAX_PERSONEN = 6;

export type Rolle = "leitung" | "admin" | "teil" | "betreiber";
export interface Rechte { sprechen: boolean; chatten: boolean; kamera: boolean; bildschirm: boolean }
export interface Spielregeln { warteraum: boolean; neuStumm: boolean; chat: boolean; kamera: boolean; bildschirm: boolean }
export interface Person { id: string; name: string; role: Rolle; r: Rechte; stumm: boolean; mic: boolean; cam: boolean; screen: boolean; hand: boolean; wartet: boolean; seit: number }
export interface ChatZeile { id: string; from: string; name: string; text: string; at: number }

export const STANDARD_REGELN: Spielregeln = { warteraum: true, neuStumm: true, chat: true, kamera: true, bildschirm: false };
export const ROLLE: Record<Rolle, string> = { leitung: "Leitung", admin: "Admin", teil: "Teilnehmer", betreiber: "Betreiber" };
export const isMod = (r: Rolle): boolean => r === "leitung" || r === "admin" || r === "betreiber";

export const GRUENDE: [string, string][] = [["missbrauch", "Darstellung von Kindesmissbrauch"], ["gewalt", "Gewalt, Drohung oder Hetze"], ["belaestigung", "Belästigung"], ["anderes", "Etwas anderes"]];
export const DAUERN: [string, string][] = [["24h", "24 Stunden"], ["1w", "1 Woche"], ["1m", "1 Monat"], ["immer", "Für immer"]];
export const grundText = (g: string): string => GRUENDE.find(([k]) => k === g)?.[1] ?? g;
export const dauerText = (d: string): string => DAUERN.find(([k]) => k === d)?.[1] ?? d;

/** „noch 3 Tage“ / „noch 5 Std.“ / „für immer“ */
export function restZeit(until: number, now = Date.now()): string {
  if (until === 0) return "für immer";
  const ms = until - now;
  if (ms <= 0) return "abgelaufen";
  const h = ms / 3600000;
  if (h < 1) return `noch ${Math.max(1, Math.round(ms / 60000))} Min.`;
  if (h < 48) return `noch ${Math.round(h)} Std.`;
  return `noch ${Math.round(h / 24)} Tage`;
}

/** Raum-Kennung und Zusätze aus der Adresse hinter „#“ */
export function parseHash(hash: string): { room?: string; leit?: string; betreiber?: string } {
  const out: { room?: string; leit?: string; betreiber?: string } = {};
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  const r = q.get("r");
  if (r && /^[A-Za-z0-9]{10,24}$/.test(r)) out.room = r;
  const l = q.get("l");
  if (l && /^[A-Za-z0-9_-]{16,64}$/.test(l)) out.leit = l;
  const b = q.get("betreiber");
  if (b && /^[A-Za-z0-9]{4,64}$/.test(b)) out.betreiber = b;
  return out;
}
export function roomLink(room: string, loc: { origin: string; pathname: string } = location): string {
  return `${loc.origin}${loc.pathname.replace(/[^/]*$/, "")}besprechung.html#r=${room}`;
}
export function opLink(code: string, loc: { origin: string; pathname: string } = location): string {
  return `${loc.origin}${loc.pathname.replace(/[^/]*$/, "")}besprechung.html#betreiber=${code}`;
}

export function randomCode(n: number): string {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => a[b % a.length]).join("");
}
export async function sha256hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

/* ---------- auf diesem Gerät gemerkt ---------- */
const DEV_KEY = "bkb-besprechung-geraet";
const NAME_KEY = "bkb-besprechung-name";
const MINE_KEY = "bkb-besprechung-meine";
export interface MeineBesprechung { room: string; title: string; leit: string; at: number }
const ls = {
  get(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string): void { try { localStorage.setItem(k, v); } catch { /* privat */ } },
};
export function deviceId(): string {
  let d = ls.get(DEV_KEY);
  if (!d || !/^[A-Za-z0-9_-]{8,64}$/.test(d)) { d = randomCode(20); ls.set(DEV_KEY, d); }
  return d;
}
export const savedName = (): string => ls.get(NAME_KEY) ?? "";
export const saveName = (n: string): void => ls.set(NAME_KEY, n);
export function meine(): MeineBesprechung[] {
  try { const a = JSON.parse(ls.get(MINE_KEY) ?? "[]"); return Array.isArray(a) ? a.filter((x) => x && typeof x.room === "string") : []; } catch { return []; }
}
export function merke(b: MeineBesprechung): void { ls.set(MINE_KEY, JSON.stringify([b, ...meine().filter((x) => x.room !== b.room)].slice(0, 30))); }
export function vergiss(room: string): void { ls.set(MINE_KEY, JSON.stringify(meine().filter((x) => x.room !== room))); }
export const leitFor = (room: string): string | undefined => meine().find((x) => x.room === room)?.leit;

/* ---------- Server ---------- */
export async function createRoom(o: { title: string; max: number; rules: Spielregeln }, fetchFn: typeof fetch = fetch): Promise<{ room: string; leit: string }> {
  const leit = randomCode(24);
  const res = await fetchFn(`${apiBase()}/b`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: o.title, max: o.max, rules: o.rules, leit: await sha256hex(leit) }) });
  if (!res.ok) throw new Error(`Server antwortet nicht (${res.status}).`);
  const j = await res.json() as { id?: string };
  if (!j.id) throw new Error("Server hat keinen Raum angelegt.");
  return { room: j.id, leit };
}
export async function roomInfo(room: string): Promise<{ title: string; count: number; max: number } | null> {
  const res = await fetch(`${apiBase()}/b/${room}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Server antwortet nicht (${res.status}).`);
  return res.json();
}
export async function opCall<T = unknown>(code: string, action: string, body: unknown = {}): Promise<T> {
  const res = await fetch(`${apiBase()}/op/${action}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Betreiber": code }, body: JSON.stringify(body) });
  if (res.status === 401) throw new Error("code");
  if (res.status === 503 && ((await res.clone().json().catch(() => ({}))) as { error?: string }).error === "nocode") throw new Error("nocode");
  if (!res.ok) throw new Error(`Server antwortet nicht (${res.status}).`);
  return res.json() as Promise<T>;
}

/** Wege zwischen den Geräten (STUN + kurzlebiger TURN-Zugang vom Raum-Server); klappt das nicht, nur STUN */
export const STUN_ONLY: RTCIceServer[] = [{ urls: "stun:stun.cloudflare.com:3478" }];
export async function fetchIce(fetchFn: typeof fetch = fetch, ms = 4000): Promise<RTCIceServer[]> {
  const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = setTimeout(() => ctl?.abort(), ms);
  try {
    const res = await fetchFn(`${apiBase()}/ice`, { signal: ctl?.signal });
    if (!res.ok) return STUN_ONLY;
    const j = await res.json() as { iceServers?: RTCIceServer[] };
    return Array.isArray(j.iceServers) && j.iceServers.length ? j.iceServers : STUN_ONLY;
  } catch { return STUN_ONLY; } finally { clearTimeout(timer); }
}

/** WebSocket in den Raum */
export function openSocket(room: string): WebSocket {
  return new WebSocket(`${apiBase().replace(/^http/, "ws")}/b/${room}/ws`);
}
