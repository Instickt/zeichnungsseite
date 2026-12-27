/**
 * Artikel aus dem Shop www.shop-bkb.de. Die Liste wird immer frisch von dort geladen und nie im Programm hinterlegt:
 * Artikel, Größen und Preise kommen nur aus dem Shop.
 */
export const SHOP = "https://www.shop-bkb.de";
/** Läuft das Programm unter der Adresse des Shops? Nur dort gibt es denselben Warenkorb. */
export const atShop = (): boolean => location.origin === SHOP;

export interface Variant { id: string; sku: string; /** brutto in €, für angemeldete Betriebe mit ihrem Rabatt */ price: number; /** Shop-Preis brutto, wenn `price` davon abweichen kann */ list?: number; /** günstigere Preise ab einer Stückzahl */ steps?: [number, number][]; ok: boolean; idx: number[]; /** Kleinteile: Stück je Packung */ pack: number }
export interface Article { id: string; name: string; slug: string; image: string; groups: string[]; options: [string, string[]][]; variants: Variant[]; /** Zuschlag für Überlänge */ long: boolean }
export interface Catalog { date: string; articles: Article[]; /** Kennung der Shop-Seite für den Warenkorb */ client: string }

/** Preis für diese Stückzahl, brutto */
export const costOf = (v: Variant, count: number): number => count * Math.min(v.price, ...(v.steps ?? []).filter(([from]) => from <= count).map(([, price]) => price));
// Dieselbe Regel wie im Shop (packung.js): Kleinteile gibt es nur in Packungen und erst ab einem Mindestwert
export const MIN_ORDER = 40;
const SMALL = /^o:(fittinge\/|anschluss\/(Conic Joint|Adapter und Nippel|Bördelmuttern|Dichtringe|Ventile)|befestigung\/(Rohrschellen|Schrauben|Matten|Federdämpfer)|kanal\/(Kanal |MiniDuct)|elektro\/Installationsmaterial|rinnen\/|seil\/|gewinde\/|pe\/|ppr\/|kuehlraum\/Zubehör|pvc\/(?!Rohr)|kondensat\/(Abflussrohr|Schlauchverbinder|Siphons))/;
const PACKED = /\d+\s*(stück|stk|er[- ]?(pack|set))|\bset\b|\bbox\b|sortiment|\brohr\b.*\bmeter\b/i, MANY = /\b(?!1\s*st)\d+\s*(stück|stk)/i;
function packOf(groups: string[], name: string, choice: string, price: number): number {
  if (!price || PACKED.test(name) || MANY.test(choice) || !groups.some((g) => SMALL.test(g))) return 1;
  return price < 4 ? 10 : price < 10 ? 5 : 1;
}

type Row = [string, string, string, [string, number, number][], string[], string, number, number, number, [string, string[]][], unknown, [string, string, number, number, number[]][]];
/** Eine beschädigte Zeile fällt weg, der Rest bleibt nutzbar */
export function readCatalog(data: unknown, client = ""): Catalog {
  const d = data as { stand?: unknown; P?: unknown; lang?: unknown };
  if (!d || !Array.isArray(d.P)) throw new Error("Artikelliste nicht lesbar");
  const long = new Set(Array.isArray(d.lang) ? d.lang : []), articles: Article[] = [];
  for (const row of d.P as Row[]) {
    try {
      const [id, name, slug, images, groups, , , , on, options, , vars] = row;
      if (typeof id !== "string" || typeof name !== "string" || typeof slug !== "string" || !on) continue;
      const variants = vars.filter((v) => v[2] > 0).map(([vid, sku, price, ok, idx]) => ({ id: vid, sku: String(sku ?? "").trim(), price, ok: !!ok, idx, pack: packOf(groups, name, options.map((o, i) => o[1][idx[i]] ?? "").join(" "), price) }));
      if (variants.length) articles.push({ id, name: name.replace(/\s+/g, " ").trim(), slug, image: images?.[0]?.[0] ?? "", groups, options, variants, long: long.has(id) });
    } catch { /* nächste Zeile */ }
  }
  return { date: typeof d.stand === "string" ? d.stand : "", articles, client };
}

let loading: Promise<Catalog> | null = null, ready: Catalog | null = null;
/** schon geladene Liste, sonst null */
export const catalog = (): Catalog | null => ready;
export function loadCatalog(): Promise<Catalog> {
  return (loading ??= (async () => {
    const get = async (url: string) => { const r = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`${url} ${r.status}`); return r; };
    // Die Startseite nennt den Ordner der aktuellen Fassung
    const html = await (await get(`${SHOP}/`)).text(), base = /data-basis="(\/[\w./-]*)"/.exec(html)?.[1], client = /data-wix="([\w-]+)"/.exec(html)?.[1];
    if (!base || !client) throw new Error("Shop-Seite nicht erkannt");
    return (ready = readCatalog(await (await get(`${SHOP}${base}daten.json`)).json(), client));
  })().catch((e) => { loading = null; throw e; }));
}

export const articleUrl = (a: Article): string => `${SHOP}/product-page/${encodeURIComponent(a.slug)}`;
export const searchUrl = (q: string): string => `${SHOP}/suche?q=${encodeURIComponent(q)}`;
export const imageUrl = (a: Article, px: number): string => (a.image ? `https://static.wixstatic.com/media/${encodeURIComponent(a.image)}/v1/fit/w_${px},h_${px},q_85/bild.webp` : "");
