/**
 * Abgleich für gemeinsames Arbeiten (ohne Server-Logik, gut testbar).
 * Ein Dokument wird in einzelne Einträge zerlegt (z. B. ein Eintrag je Thema der Mindmap).
 * Jeder Eintrag trägt eine Uhr (Lamport) und den Absender. Ändern zwei Personen denselben Eintrag
 * gleichzeitig, gewinnt die spätere Änderung – alle Geräte kommen so auf denselben Stand.
 * Gelöschte Einträge bleiben als „Grabstein“ (e = null) bekannt, damit sie nicht wieder auftauchen.
 */
export type Entry = Record<string, unknown>;
/** [Kennung, Eintrag oder null = gelöscht, Uhr, Absender] */
export type Change = [string, Entry | null, number, string];
export interface SyncState { clock: number; items: Map<string, { e: Entry | null; c: number; by: string }> }

export const emptyState = (): SyncState => ({ clock: 0, items: new Map() });
const same = (a: Entry | null | undefined, b: Entry | null | undefined) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const wins = (c: number, by: string, cur?: { c: number; by: string }) => !cur || c > cur.c || (c === cur.c && by > cur.by);

/** eigene Änderungen gegenüber dem Stand finden und eintragen */
export function diffLocal(s: SyncState, flat: Map<string, Entry>, me: string): Change[] {
  const out: Change[] = [];
  for (const [id, e] of flat) {
    const cur = s.items.get(id);
    if (!cur || !same(cur.e, e)) out.push([id, e, ++s.clock, me]);
  }
  for (const [id, cur] of s.items) if (cur.e && !flat.has(id)) out.push([id, null, ++s.clock, me]);
  for (const ch of out) s.items.set(ch[0], { e: ch[1], c: ch[2], by: ch[3] });
  return out;
}

/** fremde Änderungen übernehmen; gibt zurück, ob sich etwas geändert hat */
export function applyChanges(s: SyncState, changes: Change[]): boolean {
  let changed = false;
  for (const [id, e, c, by] of changes) {
    if (typeof id !== "string" || typeof c !== "number") continue;
    s.clock = Math.max(s.clock, c);
    const cur = s.items.get(id);
    if (!wins(c, by, cur)) continue;
    if (!cur || !same(cur.e, e)) changed = true;
    s.items.set(id, { e: e ?? null, c, by });
  }
  return changed;
}

export function liveEntries(s: SyncState): Map<string, Entry> {
  const m = new Map<string, Entry>();
  for (const [id, v] of s.items) if (v.e) m.set(id, v.e);
  return m;
}

/** Stand zum Speichern/Versenden */
export const packState = (s: SyncState): { clock: number; ch: Change[] } => ({ clock: s.clock, ch: [...s.items].map(([id, v]) => [id, v.e, v.c, v.by]) });
export function unpackState(p: { clock?: number; ch?: Change[] } | null | undefined): SyncState {
  const s = emptyState();
  if (p?.ch) applyChanges(s, p.ch);
  s.clock = Math.max(s.clock, p?.clock ?? 0);
  return s;
}
export const cloneState = (s: SyncState): SyncState => unpackState(packState(s));
