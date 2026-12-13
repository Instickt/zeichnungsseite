/**
 * Zuletzt angeklickte oder platzierte Elemente (neuestes zuerst).
 * Die rechte Leiste sortiert damit ihre Listen, damit man das gerade
 * bearbeitete Element nicht suchen muss.
 */
export class RecentList {
  private ids: string[] = [];
  constructor(private max = 200) {}

  /** Element als zuletzt benutzt merken. Gibt true zurück, wenn es vorher nicht vorne stand. */
  touch(id: string | null | undefined): boolean {
    if (!id) return false;
    if (this.ids[0] === id) return false;
    this.ids = [id, ...this.ids.filter((x) => x !== id)].slice(0, this.max);
    return true;
  }

  /** Rang (0 = zuletzt benutzt); nie benutzte Elemente bekommen Infinity. */
  rank(id: string | null | undefined): number {
    if (!id) return Infinity;
    const i = this.ids.indexOf(id);
    return i < 0 ? Infinity : i;
  }

  /** Stabile Sortierung: zuletzt benutzte zuerst, sonst ursprüngliche Reihenfolge. */
  sort<T>(items: T[], idOf: (t: T) => string | null | undefined): T[] {
    return items.map((t, i) => ({ t, i, r: this.rank(idOf(t)) })).sort((a, b) => (a.r === b.r ? a.i - b.i : a.r - b.r)).map((x) => x.t);
  }

  clear(): void {
    this.ids = [];
  }
}
