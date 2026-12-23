/** Artikel in das Lieferanten-Konto einlesen: Lieferantendatei (.json, mit Logo und Farbe) oder einfache Liste (.csv). */
import { modelKind, modelUse, USES, type Article, type Supplier } from "./config";

const s = (v: unknown, n = 200): string => (typeof v === "string" ? v.trim().slice(0, n) : typeof v === "number" ? String(v) : "");
const image = (v: unknown): string => (typeof v === "string" && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : "");
const MAX = 5000;
function article(v: Record<string, unknown>): Article | null {
  const no = s(v.no, 60), name = s(v.name); if (!no || !name) return null;
  const use = USES.some((u) => u.id === v.use) ? (v.use as string) : "", per = Number(v.per), pic = s(v.pic, 20);
  return { no, name, group: s(v.group, 60) || "Weitere Artikel", use, size: s(v.size, 40), pack: s(v.pack, 40) || "Stück", per: per > 0 && per < 100000 ? per : 1, show: v.show !== false, ...(pic ? { pic } : {}) };
}
/** gleiche Nummer nur einmal */
const unique = (l: (Article | null)[]): Article[] => [...new Map(l.filter((a): a is Article => !!a).map((a) => [a.no, a])).values()].slice(0, MAX);

/** Vorschlag aus Bezeichnung: Leitungen und ihre Größe. Unsicheres bleibt nur in der Artikelsuche. */
export function guess(name: string): { use: string; size: string } {
  const t = name.replace(/[”“″]/g, '"'), none = { use: "", size: "" }, inch = [...t.matchAll(/(?<![\d/])(?:(\d) )?(\d\/[248])(?![\d/])|(?<![\d/])(\d)"/g)].map((m) => `${m[1] ? `${m[1]} ` : ""}${m[2] ?? m[3]}"`);
  const mm = /(?:^|[^\d/.,])(\d{1,3}(?:[.,]\d)?)\s*(?:mm|[x×]\s*\d)/.exec(t)?.[1], one = inch[0] ?? (mm ? `${mm.replace(".", ",")} mm` : "");
  if (/K ?65|reduzier/i.test(t)) return none;
  if (!/\bfür\b|halter|konsole|abdeckung|haube|fernbedien|filter|\bset\b|sockel|ersatz|adapter|\+/i.test(t)) {
    const kind = /außengerät|außeneinheit/i.test(t) ? "aussengeraet" : /wandgerät/i.test(t) ? "wandgeraet" : /deckenkassette|kassettengerät/i.test(t) ? "kassette" : /truhengerät/i.test(t) ? "truhengeraet" : /kanalgerät/i.test(t) ? "kanalgeraet" : /verteilerbox/i.test(t) ? "verteiler" : null;
    if (kind) return { use: modelUse(kind), size: "" }; // Breite und Tiefe trägt der Lieferant ein
  }
  if (/pumpe/i.test(t) && /kondensat/i.test(t)) return { use: "pump", size: "" };
  if (/wandkonsole/i.test(t)) return { use: "wand", size: "" };
  if (/bodenkonsole|dämpfungssockel/i.test(t)) return { use: "boden", size: "" };
  if (/kondensat/i.test(t) && /schlauch|leitung|rohr/i.test(t) && one) return { use: /t-?stück/i.test(t) ? "drain-t-stueck" : "drain", size: one };
  const w = /(45|90)\s*°/.exec(t)?.[1];
  if (/bogen/i.test(t)) return w && one ? { use: "bogen", size: `${w}° ${one}` } : none;
  if (/muffe/i.test(t)) return one ? { use: "verbinder", size: one } : none;
  if (/t ?-? ?stück/i.test(t)) return one ? { use: "t-stueck", size: one } : none;
  const duo = /(?<!\d)(\d{1,2})\s*\/\s*(\d{2})\s*(?:mm|[x×])/.exec(t);
  if (/duo|doppel|klimaleitung|kältemittelleitung/i.test(t)) {
    if (inch.length === 2) return { use: "pair", size: inch.join(" + ") };
    if (duo) return { use: "pair", size: `${duo[1]} mm + ${duo[2]} mm` };
  }
  if (/kupferrohr|kältemittelleitung/i.test(t) && !/fitting|schelle|isolierband/i.test(t) && one) return { use: "cold", size: one };
  return none;
}
export function splitCsv(text: string): string[][] {
  const first = text.slice(0, text.search(/[\r\n]|$/)), sep = [";", "\t", ","].map((c) => [c, first.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0], rows: string[][] = [[]];
  let cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"' && text[i + 1] === '"') { cell += c; i++; } else if (c === '"') quoted = false; else cell += c; }
    else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { rows.at(-1)!.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; rows.at(-1)!.push(cell); cell = ""; rows.push([]); }
    else cell += c;
  }
  rows.at(-1)!.push(cell);
  return rows.filter((r) => r.some((x) => x.trim()));
}
export function readCsv(text: string): Article[] {
  const [head, ...rows] = splitCsv(text.replace(/^\uFEFF/, "")), at = (re: RegExp) => (head ?? []).findIndex((c) => re.test(c.trim()));
  const no = at(/^(artikel-?\s?(nr|nummer)|art\.?-?\s?nr|nummer|sku)/i), name = at(/bezeichnung|^name|artikelname|titel/i), group = at(/gruppe|kategorie/i), use = at(/geh[öo]rt|verwendung/i), size = at(/^gr[öo](ß|ss)e/i), pack = at(/^einheit|verpackung|^ve$/i), per = at(/^inhalt|^menge/i), wide = at(/^breite/i), deep = at(/^tiefe/i);
  if (no < 0 || name < 0) throw new Error("In der ersten Zeile müssen „Artikelnummer“ und „Bezeichnung“ stehen.");
  // einzelne Sockel: Ein Gerät steht auf zweien
  return unique(rows.map((r) => {
    const g = use < 0 || size < 0 ? guess(r[name] ?? "") : { use: (r[use] ?? "").trim(), size: (r[size] ?? "").trim() }, u = USES.find((x) => x.id === g.use || x.name === g.use)?.id ?? "";
    const mm = (i: number) => /^\s*(\d{2,4})(?:[.,]\d+)?\s*(?:mm)?\s*$/i.exec(i < 0 ? "" : r[i] ?? "")?.[1], w = mm(wide), d = mm(deep); if (!g.size && w && d && modelKind(u)) g.size = `${w} × ${d} mm`;
    const p = pack < 0 ? "" : (r[pack] ?? "").trim(), n = /(\d+(?:[.,]\d+)?)\s*m\b/.exec(`${p} ${r[name] ?? ""}`), amount = per < 0 ? (USES.find((x) => x.id === u)?.unit === "m" && n ? Number(n[1].replace(",", ".")) : /sockel/i.test(r[name] ?? "") && !/paar|set/i.test(`${p} ${r[name]}`) ? 0.5 : 1) : Number((r[per] ?? "").replace(",", "."));
    return article({ no: r[no], name: r[name], group: group < 0 ? "" : r[group], use: u, size: g.size, pack: p || (amount > 1 && u ? `${/stange/i.test(r[name] ?? "") ? "Stange" : "Rolle"} ${String(amount).replace(".", ",")} m` : ""), per: amount });
  }));
}
/** liest die Datei in das Konto ein und gibt zurück, was übernommen wurde; Kunden und Rechte bleiben */
export async function importFile(file: File, to: Supplier): Promise<string> {
  if (file.size > 4_000_000) throw new Error("Die Datei ist zu groß.");
  const bytes = await file.arrayBuffer(); let text = new TextDecoder("utf-8").decode(bytes);
  if (text.includes("\uFFFD")) text = new TextDecoder("windows-1252").decode(bytes); // so speichert Excel
  if (/^\s*\{/.test(text.replace(/^\uFEFF/, ""))) {
    let o: Record<string, unknown>; try { o = JSON.parse(text.replace(/^\uFEFF/, "")) as Record<string, unknown>; } catch { throw new Error("Die Datei ist beschädigt."); }
    if (o.format !== "lieferant-1" || !Array.isArray(o.articles)) throw new Error("Das ist keine Lieferantendatei.");
    const list = unique((o.articles as unknown[]).slice(0, MAX).map((a) => (a && typeof a === "object" ? article(a as Record<string, unknown>) : null))); if (!list.length) throw new Error("In der Datei stehen keine Artikel.");
    const pics = Object.fromEntries(Object.entries((o.pics ?? {}) as Record<string, unknown>).map(([k, v]) => [k, image(v)]).filter(([, v]) => v));
    Object.assign(to, { name: s(o.name, 80) || to.name, short: s(o.short, 20) || to.short, color: /^#[0-9a-f]{6}$/i.test(s(o.color)) ? s(o.color) : to.color, logo: image(o.logo), email: s(o.email, 120), phone: s(o.phone, 40), imprint: "", privacy: "", source: s(o.source, 200), articles: list, pics });
    return `${to.short}: Logo, Farbe und ${list.length} Artikel übernommen`;
  }
  const list = readCsv(text); if (!list.length) throw new Error("In der Liste stehen keine Artikel.");
  to.articles = list; to.pics = {}; to.source = file.name;
  return `${list.length} Artikel übernommen`;
}
