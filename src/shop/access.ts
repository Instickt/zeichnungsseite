/**
 * Preise des angemeldeten Kunden. Wer im Shop als Gewerbekunde freigeschaltet ist oder eigene Preise hat, sieht sie schon
 * im Plan. Gerechnet wird wie im Shop (eigenpreis.js); den Rabatt selbst zieht der Shop im Warenkorb ab.
 */
import { freshMember, memberKey } from "./cart";
import type { Catalog, Variant } from "./catalog";

export const VAT = 1.19;
interface Step { /** ab dieser Stückzahl */ from: number; /** Rabattanteil */ share?: number; /** fester Preis brutto */ price?: number }
export interface Access {
  kind: "" | "gewerbe" | "dropshipping";
  /** Rabattanteil je Artikel */
  rates: Map<string, number>;
  own: Map<string, Step[]>;
  /** Preise, die nur der Warenkorb kennt */
  inCart: boolean;
}
const isShare = (n: unknown): n is number => typeof n === "number" && n > 0 && n < 1;
/** Antwort des Shops lesen. null = es gelten die normalen Preise. */
export function readAccess(data: unknown): Access | null {
  const d = data as { art?: unknown; artikel?: unknown; eigene?: unknown; einkauf?: unknown; fehler?: unknown } | null;
  if (!d || typeof d !== "object" || d.fehler) throw new Error("Zugang nicht lesbar");
  const a: Access = { kind: d.art === "gewerbe" || d.art === "dropshipping" ? d.art : "", rates: new Map(), own: new Map(), inCart: d.einkauf === true };
  if (a.kind && Array.isArray(d.artikel)) for (const [share, ids] of d.artikel as [unknown, unknown][]) if (isShare(share) && Array.isArray(ids)) for (const id of ids as string[]) a.rates.set(id, Math.max(share, a.rates.get(id) ?? 0));
  if (Array.isArray(d.eigene)) for (const e of d.eigene as { ids?: unknown; ab?: unknown; anteil?: unknown; preis?: unknown }[]) {
    const s: Step = { from: Number(e.ab) || 1, ...(isShare(e.anteil) ? { share: e.anteil } : {}), ...(typeof e.preis === "number" && e.preis > 0 ? { price: e.preis } : {}) };
    if ((s.share || s.price) && Array.isArray(e.ids)) for (const id of e.ids as string[]) a.own.set(id, [...(a.own.get(id) ?? []), s]);
  }
  return a.kind || a.own.size || a.inCart ? a : null;
}
/** Es gilt immer nur der beste Rabatt, und der Abzug wird je Stück auf ganze Cent abgerundet. */
function reduced(list: number, id: string, a: Access, count: number): number {
  const share = Math.max(a.rates.get(id) ?? 0, ...(a.own.get(id) ?? []).filter((s) => s.from <= count).map((s) => (s.price ? Math.max(0, 1 - s.price / list) : s.share!)));
  return share ? Math.round((list - Math.floor(list * share * 100 + 1e-6) / 100) * 100) / 100 : list;
}
/** Artikelliste mit den Preisen dieses Kunden, brutto wie im Warenkorb des Shops */
export function withAccess(c: Catalog, a: Access | null): Catalog {
  if (!a || (!a.rates.size && !a.own.size)) return c;
  return { ...c, articles: c.articles.map((x) => {
    const own = a.own.get(x.id); if (!own && !a.rates.has(x.id)) return x;
    const from = [...new Set((own ?? []).map((s) => s.from).filter((n) => n > 1))].sort((p, q) => p - q);
    return { ...x, variants: x.variants.map((v): Variant => ({ ...v, list: v.price, price: reduced(v.price, x.id, a, 1), ...(from.length ? { steps: from.map((n): [number, number] => [n, reduced(v.price, x.id, a, n)]) } : {}) })) };
  }) };
}

/** Fragt den Shop nach den Preisen des angemeldeten Kontos. Ohne Anmeldung gibt es keine Anfrage. */
export async function loadAccess(tries = 3): Promise<{ access: Access | null; /** für dieses Konto gilt die Antwort */ key: string }> {
  if (!memberKey()) return { access: null, key: "" };
  if (!(await freshMember())) throw new Error("Anmeldung abgelaufen");
  const key = memberKey();
  const r = await fetch("/api/zugang", { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`zugang ${r.status}`);
  const access = readAccess(await r.json());
  // Inzwischen ab- oder umgemeldet: Die Preise gehören zu einem anderen Konto
  if (memberKey() !== key) { if (tries > 1) return loadAccess(tries - 1); throw new Error("Anmeldung wechselt"); }
  return { access, key };
}
