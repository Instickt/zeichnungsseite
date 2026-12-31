/**
 * Kurzer Draht zur Betriebs-App: Gibt es sie hier, und wie fragt man sie? Der Abgleich von Papieren und EÜR steht in `appSync.ts`
 * und lädt erst mit den Fenstern, die ihn brauchen. Der Leitungsplan ist dadurch am Handy früher bereit.
 */
import { partner } from "../partner/config";
import { memberHere, programAccount, renewMember } from "../shop/cart";

/** Prüfsumme, unabhängig von der Reihenfolge der Felder */
export function checksum(v: unknown): string {
  const sorted = (x: unknown): unknown => Array.isArray(x) ? x.map(sorted) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).filter(([, y]) => y !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, y]) => [k, sorted(y)])) : x;
  const s = JSON.stringify(sorted(v));
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}${s.length.toString(36)}`;
}

export class Refused extends Error {}
const place = (): boolean => (/(^|\.)shop-bkb\.de$/.test(location.hostname) || !!programAccount()) && !partner();
/** Gibt es die Betriebs-App hier überhaupt? Nur im Shop und im Windows-Programm, nur angemeldet, nie für Kunden eines Lieferanten. */
export const appHere = (): boolean => place() && memberHere();
/** Hier könnte man sich anmelden, ist es aber nicht */
export const maySignIn = (): boolean => place() && !memberHere();
/** Aufruf der Betriebs-App. Text für den Nutzer kommt als `Refused`. */
export async function askApp(query: string, body?: unknown): Promise<Record<string, unknown>> {
  const go = async () => {
    const r = await fetch(`/api/app${query}`, { signal: AbortSignal.timeout(60_000), ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
    const d = await r.json().catch(() => ({})) as Record<string, unknown>;
    if (r.status === 409) throw new Refused(String(d.text ?? ""));
    if (!r.ok && r.status !== 403) throw new Error(`app ${r.status}`);
    return r.ok ? d : { stand: "anmelden" };
  };
  const d = await go();
  // Die Anmeldung läuft nach einigen Stunden ab und lässt sich still verlängern
  return d.stand === "anmelden" && (await renewMember()) ? go() : d;
}
