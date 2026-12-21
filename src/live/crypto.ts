/**
 * Verschlüsselung für Live-Räume. Der Schlüssel steht nur im Link hinter „#“ und geht nie an den Server.
 * Der Server bekommt nur { iv, ct } (Datensalat) und die SHA-256-Prüfsummen der Zugangs-Codes.
 */
import { fromB64Url, toB64Url } from "../share";

export interface Enc { iv: string; ct: string }

export const randomCode = (bytes = 16): string => toB64Url(crypto.getRandomValues(new Uint8Array(bytes)));

export async function importKey(code: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", fromB64Url(code) as BufferSource, "AES-GCM", false, ["encrypt", "decrypt"]);
}
export async function seal(key: CryptoKey, value: unknown): Promise<Enc> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, new TextEncoder().encode(JSON.stringify(value))));
  return { iv: toB64Url(iv), ct: toB64Url(ct) };
}
export async function open<T>(key: CryptoKey, e: Enc): Promise<T> {
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64Url(e.iv) as BufferSource }, key, fromB64Url(e.ct) as BufferSource);
  return JSON.parse(new TextDecoder().decode(pt)) as T;
}
export async function sha256hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Raum-Link: …#live=<Raum>.<Schlüssel>.<Zugangs-Code> */
export interface RoomLink { room: string; key: string; token: string }
export function linkFromHash(hash: string): RoomLink | null {
  const m = /[#&]live=([A-Za-z0-9]{10,24})\.([A-Za-z0-9_-]{16,64})\.([A-Za-z0-9_-]{16,64})/.exec(hash);
  return m ? { room: m[1], key: m[2], token: m[3] } : null;
}
export const linkHash = (l: RoomLink): string => `#live=${l.room}.${l.key}.${l.token}`;
