/** Reihenfolge und Unterschiede von Einträgen (gemeinsam für Leitungsplan und Baugruppen). */
import type { Entry } from "./sync";

/** Reihenfolge als Zahlen: Beim Einfügen oder Löschen bekommen die übrigen Teile keine neue Zahl. */
export type Order = Map<string, number>;
export function place(keys: string[], ord: Order): void {
  let last = -Infinity, lastKey = "";
  const after = (k: string) => { const o = ord.get(k); return o !== undefined && (o > last || (o === last && k > lastKey)); };
  keys.forEach((k, i) => {
    if (!after(k)) {
      const next = keys.slice(i + 1).find(after);
      const hi = next === undefined ? null : ord.get(next)!;
      ord.set(k, hi === null ? (last === -Infinity ? 0 : Math.floor(last) + 1) : last === -Infinity ? hi - 1 : (last + hi) / 2);
    }
    last = ord.get(k)!; lastKey = k;
  });
}

export type Fields = Record<string, unknown>;
export const without = (o: object, ...drop: string[]): Fields => Object.fromEntries(Object.entries(o).filter(([k, v]) => !drop.includes(k) && v !== undefined));

/** Unterschied zweier Stände: geänderte und neue Einträge, null = entfernt */
export function changesBetween(a: Map<string, Entry>, b: Map<string, Entry>): Map<string, Entry | null> {
  const out = new Map<string, Entry | null>();
  for (const [k, e] of b) if (JSON.stringify(a.get(k)) !== JSON.stringify(e)) out.set(k, e);
  for (const k of a.keys()) if (!b.has(k)) out.set(k, null);
  return out;
}

/** Platzhalter, solange ein Bild noch nicht geladen ist (1 × 1 Bildpunkt, durchsichtig) */
export const NO_IMAGE = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
