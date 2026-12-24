/** Verkaufspreise des Lieferanten: immer netto, in Cent je Verkaufseinheit. Was keinen Preis hat, heißt „Preis auf Anfrage“ und fehlt sichtbar in der Summe. */
import { partner, type Article } from "./config";

export const ASK = "Preis auf Anfrage", VAT = 19;
export const euro = (cent: number): string => (cent / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
/** „1.234,50 €“, „2,345“ oder „12.50 EUR“ mal factor in Cent; null = keine brauchbare Angabe */
export function priceCent(text: string, factor = 1): number | null {
  let s = text.replace(/\s|€|EUR/gi, "");
  if (s.includes(",") && s.includes(".")) s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  else s = s.replace(",", ".");
  const c = /^\d+(\.\d+)?$/.test(s) ? Math.round(Number(s) * factor * 100 + 1e-6) : 0;
  return c > 0 && c <= 10_000_000 ? c : null;
}
/** Sieht dieser Kunde Preise? */
export const pricesOn = (): boolean => !!partner()?.rights.features.includes("preise");
/** Preis für die Kundenansicht; leer, wenn der Lieferant keine Preise zeigt */
export const priceTag = (a: Article): string => (!pricesOn() ? "" : a.cent ? `${euro(a.cent)} netto` : ASK);

export interface Total { net: number; vat: number; gross: number; /** Artikel ohne Preis */ ask: number; /** Artikel oder Menge noch nicht gewählt */ open: number }
export function totalOf(items: { article: Article | null; packs: number | null }[]): Total {
  let net = 0, ask = 0, open = 0;
  for (const { article, packs } of items) { if (packs === 0) continue; if (!article || packs === null) open++; else if (article.cent) net += article.cent * packs; else ask++; }
  const vat = Math.round((net * VAT) / 100); return { net, vat, gross: net + vat, ask, open };
}
/** Was in der Summe fehlt, z. B. „ohne 2 Artikel auf Anfrage“; leer = vollständig */
export const missing = (t: Total): string => { const l = [...(t.ask ? [`${t.ask} Artikel auf Anfrage`] : []), ...(t.open ? [`${t.open} offene ${t.open === 1 ? "Position" : "Positionen"}`] : [])]; return l.length ? `ohne ${l.join(" und ")}` : ""; };
export const sumLabel = (t: Total): string => (t.ask || t.open ? "Zwischensumme netto" : "Summe netto");
