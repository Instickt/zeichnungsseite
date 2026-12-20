/**
 * Plan für den Kunden-Link verkleinern: lange interne Kennungen werden kurz,
 * Kommazahlen gerundet (0,1 – bei kleinen Werten 0,001) und leere Angaben weggelassen.
 * Die Kundenansicht liest das Ergebnis mit dem normalen Plan-Leser.
 */
const KEEP_EXACT = new Set(["mmPerPx", "scale", "version"]);
const KEEP_EMPTY = new Set(["background"]);

function round(v: number): number {
  if (Number.isInteger(v)) return v;
  const f = Math.abs(v) < 10 ? 1000 : 10;
  return Math.round(v * f) / f;
}

export function compactPlan(plan: unknown): unknown {
  // 1) Kennungen sammeln (alle "id"-Felder) und kurz durchnummerieren
  const ids = new Map<string, string>();
  const collect = (o: unknown): void => {
    if (Array.isArray(o)) { o.forEach(collect); return; }
    if (!o || typeof o !== "object") return;
    for (const [k, v] of Object.entries(o)) {
      if (k === "id" && typeof v === "string" && v.length > 3 && !ids.has(v)) ids.set(v, (ids.size + 1).toString(36));
      else collect(v);
    }
  };
  collect(plan);
  // 2) umschreiben
  const walk = (o: unknown, key: string): unknown => {
    if (typeof o === "number") return KEEP_EXACT.has(key) ? o : round(o);
    if (typeof o === "string") return ids.get(o) ?? o;
    if (Array.isArray(o)) return o.map((x) => walk(x, key));
    if (!o || typeof o !== "object") return o;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(o)) {
      if ((v === "" || v === null) && !KEEP_EMPTY.has(k)) continue;
      out[k] = walk(v, k);
    }
    return out;
  };
  return walk(plan, "");
}
