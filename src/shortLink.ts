/**
 * Kurzer Link für die Kundenansicht: Der Stand (wie im langen Link) wird auf diesem Gerät mit AES-GCM
 * verschlüsselt und nur verschlüsselt bei einem Speicherdienst abgelegt. Der Schlüssel steht allein im
 * Teil hinter „#“ – der wird nie an einen Server geschickt. Der Dienst sieht also nur Datensalat.
 * Link: …/ansicht.html#k=<Kennung>.<Schlüssel>
 */
import { fromB64Url, toB64Url } from "./share";

/**
 * Speicher für Kurzlinks; im Teilen-Fenster offen genannt. Leer = Kurzlinks aus (Knopf wird nicht gezeigt).
 * jsonblob.com ließ den Zugriff aus dem Browser nicht zu (20.12.2026) – vorgesehen ist ein eigener kleiner Server.
 */
export const STORE: { name: string; api: string } = { name: "", api: "" };
export const shortLinksOn = (): boolean => !!STORE.api;

const cryptoKey = (raw: Uint8Array, use: KeyUsage[]) => crypto.subtle.importKey("raw", raw as BufferSource, "AES-GCM", false, use);

/** verschlüsseln und ablegen → Kurzcode „Kennung.Schlüssel“ */
export async function storeShort(code: string, fetchFn: typeof fetch = fetch): Promise<string> {
  const keyRaw = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, await cryptoKey(keyRaw, ["encrypt"]), new TextEncoder().encode(code)));
  const res = await fetchFn(STORE.api, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ v: 1, iv: toB64Url(iv), ct: toB64Url(ct) }) });
  if (!res.ok) throw new Error(`Speicherdienst antwortet nicht (${res.status}).`);
  let id = "";
  try { const j = await res.clone().json() as { id?: unknown }; if (typeof j?.id === "string") id = j.id; } catch { /* kein JSON */ }
  if (!id) id = (res.headers.get("x-jsonblob") || res.headers.get("location") || "").split("/").pop() ?? "";
  if (!/^[A-Za-z0-9_-]{4,80}$/.test(id)) throw new Error("Speicherdienst hat keine Kennung zurückgegeben.");
  return `${id}.${toB64Url(keyRaw)}`;
}

/** „#k=…“ aus der Adresse */
export function shortFromHash(hash: string): { id: string; key: string } | null {
  const m = /[#&]k=([A-Za-z0-9_-]{4,80})\.([A-Za-z0-9_-]{16,64})/.exec(hash);
  return m ? { id: m[1], key: m[2] } : null;
}

/** abholen und entschlüsseln → Code wie im langen Link */
export async function loadShort(s: { id: string; key: string }, fetchFn: typeof fetch = fetch): Promise<string> {
  const res = await fetchFn(`${STORE.api}/${encodeURIComponent(s.id)}`, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(res.status === 404 ? "gone" : `http ${res.status}`);
  const j = await res.json() as { v?: number; iv?: string; ct?: string };
  if (!j || typeof j.iv !== "string" || typeof j.ct !== "string") throw new Error("format");
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64Url(j.iv) as BufferSource }, await cryptoKey(fromB64Url(s.key), ["decrypt"]), fromB64Url(j.ct) as BufferSource);
  return new TextDecoder().decode(pt);
}
