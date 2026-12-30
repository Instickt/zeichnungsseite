/**
 * Betreiber-Aufsicht. Nur für dich als Betreiber des Servers.
 *
 * Mit dem Code (Grundeinstellung 240712) in „Befehl suchen“ öffnest du dein Betreiber-Fenster.
 * Beim ersten Mal entsteht ein Betreiber-Link (gut aufbewahren!) und zwei Werte, die du einmal bei
 * Cloudflare hinterlegst. Danach siehst du alle Räume und kannst sichtbar als „Betreiber“ beitreten,
 * um bei Missbrauch einzugreifen (Teilnehmer entfernen, Raum beenden). Kein heimliches Mithören –
 * die Teilnehmer sehen, dass der Betreiber im Raum ist.
 *
 * Technik: Der Raumschlüssel jedes Raums liegt zusätzlich mit deinem öffentlichen Betreiber-Schlüssel
 * verschlüsselt im Verzeichnis. Nur dein privater Schlüssel (im Betreiber-Link) kann ihn lesen – der
 * Server selbst (Cloudflare) kann es nicht.
 */
import { fromB64Url, toB64Url } from "../share";
import type { RoomKind } from "./config";
import { importKey, open, seal, type Enc } from "./crypto";

/** Der Code öffnet nur das Fenster – die eigentliche Sicherheit ist der Betreiber-Link bzw. der Code auf dem Server. */
export const OPERATOR_CODE = "240712";
const CREDS_KEY = "bkbcadx.live.operator";

export interface OperatorCreds { token: string; priv: string; pub: string }

const rsa = { name: "RSA-OAEP", hash: "SHA-256" } as const;

export async function makeCreds(): Promise<OperatorCreds> {
  const kp = await crypto.subtle.generateKey({ ...rsa, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ["encrypt", "decrypt"]);
  const token = toB64Url(crypto.getRandomValues(new Uint8Array(18)));
  const pub = toB64Url(new Uint8Array(await crypto.subtle.exportKey("spki", kp.publicKey)));
  const priv = toB64Url(new Uint8Array(await crypto.subtle.exportKey("pkcs8", kp.privateKey)));
  return { token, pub, priv };
}
export async function tokenHash(token: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}
export function saveCreds(c: OperatorCreds): void { try { localStorage.setItem(CREDS_KEY, JSON.stringify(c)); } catch { /* voll */ } }
export function loadCreds(): OperatorCreds | null {
  try { const s = localStorage.getItem(CREDS_KEY); return s ? JSON.parse(s) as OperatorCreds : null; } catch { return null; }
}
export function clearCreds(): void { localStorage.removeItem(CREDS_KEY); }

/** Betreiber-Link: …#owner=<Code>.<privater Schlüssel> */
export function ownerLink(c: OperatorCreds): string {
  return `${location.origin}${location.pathname}#owner=${c.token}.${c.priv}`;
}
export function parseOwnerHash(hash: string): { token: string; priv: string } | null {
  const m = /[#&]owner=([A-Za-z0-9_-]{16,40})\.([A-Za-z0-9_-]{600,3000})/.exec(hash);
  return m ? { token: m[1], priv: m[2] } : null;
}

async function importPriv(priv: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("pkcs8", fromB64Url(priv) as BufferSource, rsa, false, ["decrypt"]);
}
async function importPub(pub: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("spki", fromB64Url(pub) as BufferSource, rsa, false, ["encrypt"]);
}
/** vom Raum-Ersteller: Raumschlüssel + Titel für den Betreiber verschlüsseln */
export async function sealForOperator(pub: string, data: { key: string; title: string; a?: string }): Promise<string> {
  // RSA-OAEP fasst höchstens 190 Bytes: langen Titel kürzen, damit der Raum immer im Verzeichnis steht
  const d = { ...data }, bytes = () => new TextEncoder().encode(JSON.stringify(d));
  while (d.title && bytes().length > 190) d.title = [...d.title].slice(0, -1).join("");
  const ct = new Uint8Array(await crypto.subtle.encrypt(rsa, await importPub(pub), bytes() as BufferSource));
  return toB64Url(ct);
}
async function openForOperator(key: CryptoKey, blob: string): Promise<{ key: string; title: string; a?: string } | null> {
  try { const pt = await crypto.subtle.decrypt(rsa, key, fromB64Url(blob) as BufferSource); return JSON.parse(new TextDecoder().decode(pt)) as { key: string; title: string; a?: string }; }
  catch { return null; }
}

export interface OpRoom { id: string; title: string; key: string; created: number; kind: RoomKind; /** Personen gerade im Raum (ohne Betreiber), null = unbekannt */ people: number | null }

/** öffentlichen Betreiber-Schlüssel vom Server holen (leer = keine Aufsicht eingerichtet) */
export async function operatorPubKey(api: string, fetchFn: typeof fetch = fetch): Promise<string | null> {
  try { const r = await fetchFn(`${api}/op/pubkey`); if (!r.ok) return null; const j = await r.json() as { pub?: string | null }; return j.pub || null; } catch { return null; }
}

/** alle Räume auflisten und entschlüsseln (nur mit gültigem Betreiber-Code) */
export async function listAllRooms(api: string, token: string, priv: string, fetchFn: typeof fetch = fetch): Promise<OpRoom[]> {
  const r = await fetchFn(`${api}/op/rooms?t=${encodeURIComponent(token)}`, { cache: "no-store" });
  if (!r.ok) throw new Error(r.status === 403 ? "Dieser Betreiber-Link gilt nicht (mehr)." : `Server antwortet nicht (${r.status}).`);
  const j = await r.json() as { rooms: { id: string; op: string; created: number; people?: number | null }[] };
  const key = await importPriv(priv);
  const out: OpRoom[] = [];
  for (const e of j.rooms ?? []) {
    const d = await openForOperator(key, e.op);
    if (d) out.push({ id: e.id, title: d.title, key: d.key, created: e.created, kind: d.a === "plan" || d.a === "asm" || d.a === "house" ? d.a : "mindmap", people: e.people ?? null });
  }
  return out;
}

/** eine Sperre in einem gemeinsamen Raum; `who` zum Entsperren, `by` = von wem gesperrt */
export interface OpBan { room: string; title: string; kind: RoomKind; who: string; name: string; by: "op" | "owner"; at: number }
/** alle Sperren aller Räume (Namen werden hier mit den Raumschlüsseln aus `rooms` entschlüsselt) */
export async function listAllBans(api: string, token: string, rooms: OpRoom[], fetchFn: typeof fetch = fetch): Promise<OpBan[]> {
  const r = await fetchFn(`${api}/op/bans?t=${encodeURIComponent(token)}`, { cache: "no-store" });
  if (!r.ok) throw new Error(r.status === 403 ? "Dieser Betreiber-Link gilt nicht (mehr)." : `Server antwortet nicht (${r.status}).`);
  const j = await r.json() as { bans: { room: string; who: string; by: "op" | "owner"; name: Enc | null; at: number }[] };
  const out: OpBan[] = [];
  for (const b of j.bans ?? []) {
    const room = rooms.find((x) => x.id === b.room);
    if (!room) continue;
    let name = "";
    if (b.name) try { name = (await open<{ n: string }>(await importKey(room.key), b.name)).n; } catch { /* nicht lesbar */ }
    out.push({ room: b.room, title: room.title, kind: room.kind, who: b.who, name: name || "Unbekannt", by: b.by, at: b.at });
  }
  return out;
}
async function opPost(api: string, path: string, body: unknown, fetchFn: typeof fetch): Promise<boolean> {
  try { return (await fetchFn(`${api}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).ok; } catch { return false; }
}
/** Sperre aufheben, ohne den Raum zu betreten */
export const opUnban = (api: string, token: string, b: { room: string; who: string }, fetchFn: typeof fetch = fetch): Promise<boolean> => opPost(api, "/op/unban", { t: token, room: b.room, who: b.who }, fetchFn);
/** Raum für alle beenden und löschen, ohne ihn zu betreten */
export async function opClose(api: string, token: string, room: { id: string; key: string }, fetchFn: typeof fetch = fetch): Promise<boolean> {
  return opPost(api, "/op/close", { t: token, room: room.id, by: await seal(await importKey(room.key), { n: "Betreiber" }) }, fetchFn);
}

/** Besuche: wie viele gerade da sind und die Zahlen der letzten Tage (neuester Tag zuerst) */
export interface VisitDay { day: string; visits: number; pages: number; max: number; areas: Record<string, number>; full?: boolean }
export interface Visits { live: number; areas: Record<string, number>; today: string; days: VisitDay[] }
export async function loadVisits(api: string, token: string, fetchFn: typeof fetch = fetch): Promise<Visits> {
  const r = await fetchFn(`${api}/op/stats?t=${encodeURIComponent(token)}`, { cache: "no-store" });
  if (!r.ok) throw new Error(r.status === 403 ? "Dieser Betreiber-Link gilt nicht (mehr)." : `Server antwortet nicht (${r.status}).`);
  return await r.json() as Visits;
}
