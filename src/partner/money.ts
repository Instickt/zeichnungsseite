/** „49,99“, „1.200“ oder „49.99 €“ in Cent; null = keine brauchbare Angabe */
export function centOf(t: string): number | null {
  const s = t.replace(/[\s€]/g, ""), n = /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s) || /^\d+,\d{1,2}$/.test(s) ? s.replace(/\./g, "").replace(",", ".") : /^\d+(\.\d{1,2})?$/.test(s) ? s : "";
  const c = Math.round(Number(n) * 100); return n && c > 0 && c <= 10_000_000 ? c : null;
}
