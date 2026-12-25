/**
 * 3D-Ansicht auf der Seite des Kunden in der Betriebs-App (Wunsch des Betreibers, 25.12.2026): #app=<Schlüssel der Kundenseite>.<Plan>.
 * Der Schlüssel steht hinter dem #, er geht nur an die eigene Seite.
 */
import { unpack } from "../plan/pack";

export function appPlanFromHash(hash: string): { token: string; plan: string } | null {
  const m = /^#app=([0-9a-f]{32})\.([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.exec(hash);
  return m ? { token: m[1], plan: m[2] } : null;
}
interface Part { fassung: string; name: string; firma: string; telefon: string; anzahl: number; daten: string }

/** Lädt alle Teile. stand: Fassung, die schon gezeigt wird, dann null. Fehler „weg“: nicht (mehr) freigegeben. */
export async function appPlan(l: { token: string; plan: string }, stand = "", f: typeof fetch = fetch): Promise<{ stand: string; text: string } | null> {
  const get = async (i: number): Promise<Part> => {
    const r = await f(`/api/app-kunde?k=${l.token}&plan=${l.plan}&teil=${i}`, { cache: "no-store" });
    if (r.status === 404) throw new Error("weg");
    if (!r.ok) throw new Error(`Server antwortet mit ${r.status}`);
    return await r.json() as Part;
  };
  const first = await get(0);
  if (first.fassung === stand) return null;
  const rest = await Promise.all(Array.from({ length: first.anzahl - 1 }, (_, i) => get(i + 1)));
  if (rest.some((p) => p.fassung !== first.fassung)) throw new Error("Fassung");
  const d = JSON.parse(await unpack([first, ...rest].map((p) => p.daten))) as Record<string, unknown>;
  // Name und Firma, wie der Kunde sie in der App sieht
  d.project = first.name; d.company = first.firma || d.company;
  if (!d.contact) d.contact = first.telefon;
  return { stand: first.fassung, text: JSON.stringify(d) };
}
