/**
 * Artikel aus dem Shop www.shop-bkb.de. Die Liste wird immer frisch von dort geladen und nie im Programm hinterlegt:
 * Artikel, Größen und Preise kommen nur aus dem Shop.
 */
export const SHOP = "https://www.shop-bkb.de";
/** Läuft das Programm unter der Adresse des Shops? Nur dort gibt es denselben Warenkorb. */
export const atShop = (): boolean => location.origin === SHOP;

export interface Variant { id: string; sku: string; /** brutto in €, für angemeldete Betriebe mit ihrem Rabatt */ price: number; /** Shop-Preis brutto, wenn `price` davon abweichen kann */ list?: number; /** günstigere Preise ab einer Stückzahl */ steps?: [number, number][]; ok: boolean; idx: number[]; /** Kleinteile: Stück je Packung */ pack: number }
export interface Article { id: string; name: string; slug: string; image: string; groups: string[]; options: [string, string[]][]; variants: Variant[]; /** Zuschlag für Überlänge */ long: boolean }
export interface Catalog { date: string; articles: Article[]; /** Kennung der Shop-Seite für den Warenkorb */ client: string; /** fehlt, wenn der Shop keinen Projektrabatt nennt */ project?: Project }
/** Projektrabatt: Stufen [ab Warenwert brutto, Prozent], aufsteigend, und Artikel ohne Rabatt (erste 8 Zeichen der Kennung) */
export interface Project { steps: [number, number][]; without: Set<string> }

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
/** Ein KlimaSET erkennt man am Namen: Der Shop hat das weiße Set nach dem Umbenennen unter „Doppelleitung“ einsortiert. */
const SETS = "o:leitungen/Sets";
const withSets = (name: string, groups: string[]): string[] =>
  !groups.includes(SETS) && groups.some((g) => g.startsWith("o:leitungen/")) && /Kondensatleitung/i.test(name) && /NYM|kabel/i.test(name) ? [...groups.filter((g) => !g.startsWith("o:leitungen/")), SETS] : groups;
function readProject(v: unknown): Project | undefined {
  const o = v as { stufen?: unknown; ohne?: unknown } | null | undefined;
  if (!o || !Array.isArray(o.stufen) || !Array.isArray(o.ohne)) return undefined;
  const steps = (o.stufen as unknown[]).filter((s): s is [number, number] => Array.isArray(s) && s[0] > 0 && s[1] > 0 && s[1] < 100).sort((a, b) => a[0] - b[0]);
  return steps.length ? { steps, without: new Set(o.ohne.map(String)) } : undefined;
}
/**
 * Projektrabatt wie im Warenkorb des Shops (am 29.12.2026 dort nachgemessen): Für die Stufe zählt der ganze Warenwert,
 * auch Artikel ohne Rabatt. Abgezogen wird je Stück, auf ganze Cent abgerundet.
 */
export function projectDiscount(p: Project | undefined, lines: { id: string; price: number; count: number }[]): { percent: number; amount: number; /** gilt nicht für alle Artikel */ partly: boolean } | null {
  if (!p) return null;
  const total = lines.reduce((n, l) => n + l.price * l.count, 0), percent = p.steps.filter(([from]) => total >= from - 0.005).at(-1)?.[1], on = lines.filter((l) => !p.without.has(l.id.slice(0, 8)));
  if (!percent) return null;
  const amount = on.reduce((n, l) => n + l.count * Math.floor(l.price * percent + 1e-6), 0) / 100;
  return amount ? { percent, amount, partly: on.length < lines.length } : null;
}
/** Eine beschädigte Zeile fällt weg, der Rest bleibt nutzbar */
export function readCatalog(data: unknown, client = ""): Catalog {
  const d = data as { stand?: unknown; P?: unknown; lang?: unknown; projekt?: unknown };
  if (!d || !Array.isArray(d.P)) throw new Error("Artikelliste nicht lesbar");
  const long = new Set(Array.isArray(d.lang) ? d.lang : []), articles: Article[] = [];
  for (const row of d.P as Row[]) {
    try {
      const [id, name, slug, images, groups, , , , on, options, , vars] = row;
      if (typeof id !== "string" || typeof name !== "string" || typeof slug !== "string" || !on) continue;
      const variants = vars.filter((v) => v[2] > 0).map(([vid, sku, price, ok, idx]) => ({ id: vid, sku: String(sku ?? "").trim(), price, ok: !!ok, idx, pack: packOf(groups, name, options.map((o, i) => o[1][idx[i]] ?? "").join(" "), price) }));
      if (variants.length) articles.push({ id, name: name.replace(/\s+/g, " ").trim(), slug, image: images?.[0]?.[0] ?? "", groups: withSets(name, groups), options, variants, long: long.has(id) });
    } catch { /* nächste Zeile */ }
  }
  return { date: typeof d.stand === "string" ? d.stand : "", articles, client, project: readProject(d.projekt) };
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
