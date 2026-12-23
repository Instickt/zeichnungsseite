/** Bedarf aus dem Plan → Artikel des Lieferanten. Reine Rechnung ohne Preise; was nicht eindeutig ist, bleibt offen. */
import { sticksFor } from "../shop/match";
import type { Need, Size, What } from "../shop/needs";
import { modelKind, modelUse, type Article } from "./config";

export interface OrderLine {
  need: Need;
  /** Verwendung und Größe: Die Wahl des Artikels gilt für alles Gleiche im Plan */
  key: string;
  options: Article[]; article: Article | null;
  /** Anzahl Verkaufseinheiten; null = offen */
  packs: number | null;
  /** bleibt übrig in m */
  rest: number;
  /** Hinweis zur Länge, z. B. wenn eine Strecke länger ist als die Rolle */
  note: string;
}

const de = (n: number) => String(n).replace(".", ","), size = (s: Size) => (s.inch ? `${s.inch}"` : `${de(s.d!)} mm`);
/** Wozu ein Bedarf passt und in welcher Größe, in derselben Schreibweise wie in der Artikelliste */
export function sizeKey(w: What): { use: string; size: string } | null {
  switch (w.type) {
    case "pair": return { use: "pair", size: `${size(w.liquid)} + ${size(w.suction)}` };
    case "cold": case "drain": return { use: w.type, size: size(w.size) };
    case "power": return { use: "power", size: w.cores };
    case "cableduct": return { use: "cableduct", size: `${de(w.w)} × ${de(w.h)} mm` };
    case "corner": return { use: "corner", size: `${w.angle}°` };
    case "part": return w.line === "kaelte" ? { use: w.part, size: w.part === "bogen" ? `${w.angle}° ${size(w.size)}` : size(w.size) } : w.line === "kondensat" && w.part === "t-stueck" ? { use: "drain-t-stueck", size: size(w.size) } : null;
    case "bracket": return { use: w.mount, size: "" };
    case "device": return { use: modelUse(w.kind), size: "" };
    case "pump": return { use: "pump", size: "" };
    default: return null;
  }
}
const isStick = (a: Article) => /stange/i.test(a.pack);
/** Rollen so aufteilen, dass jede Strecke aus einem Stück kommt; zu lange Strecken werden geteilt */
export function rollsFor(pieces: number[], roll: number): { n: number; joints: number } {
  const free: number[] = []; let joints = 0;
  const parts = pieces.flatMap((p) => { const l: number[] = []; let r = p; while (r > roll + 0.5) { l.push(roll); r -= roll; joints++; } l.push(r); return l; }).sort((a, b) => b - a);
  for (const p of parts) { const i = free.findIndex((f) => f >= p - 0.5); if (i < 0) free.push(roll - p); else free[i] -= p; }
  return { n: free.length, joints };
}
function packsFor(n: Need, a: Article): { packs: number | null; note: string } {
  if (n.qty === null) return { packs: null, note: "" };
  if (n.unit !== "m") return { packs: Math.ceil(n.qty / a.per - 1e-6), note: "" };
  if (!n.pieces.length || n.split) return { packs: Math.ceil(n.qty / a.per - 1e-6), note: "" };
  if (isStick(a)) return { packs: sticksFor(n.pieces, a.per * 1000), note: "" };
  const r = rollsFor(n.pieces, a.per * 1000);
  return { packs: r.n, note: r.joints ? `Eine Strecke ist länger als ${de(a.per)} m und muss verbunden werden.` : "" };
}
/** Bei diesen entscheidet die Bauart, nicht die Größe: nichts von allein wählen, wenn es mehrere gibt */
const PICK = ["pump", "boden", "wand"];

export function orderLines(needs: Need[], articles: Article[], choice: Record<string, string>, amount: Record<string, number>): { lines: OrderLine[]; other: Need[] } {
  const lines: OrderLine[] = [], other: Need[] = [], shown = articles.filter((a) => a.show && a.use);
  for (const need of needs) {
    const k = need.what && sizeKey(need.what), options = k ? shown.filter((a) => a.use === k.use && (!a.size || a.size === k.size || need.what?.type === "device")) : [];
    if (!options.length) { other.push(need); continue; }
    const chosen = need.what?.type === "bracket" || need.what?.type === "device" ? need.what.no : undefined, article = options.find((a) => a.no === (chosen ?? choice[`${k!.use}|${k!.size}`])) ?? (options.length > 1 && (PICK.includes(k!.use) || modelKind(k!.use)) ? null : options[0]);
    const own = amount[need.key] as number | undefined, auto = article ? packsFor(need, article) : { packs: null, note: "" }, packs = own ?? auto.packs;
    lines.push({ need, key: `${k!.use}|${k!.size}`, options, article, packs, rest: article && need.unit === "m" && need.qty !== null && packs !== null ? Math.max(0, packs * article.per - need.qty) : 0, note: own === undefined ? auto.note : "" });
  }
  return { lines, other };
}
/** „1 × Rolle 20 m“ */
export const packText = (l: { article: Article | null; packs: number | null }): string => (l.article && l.packs !== null ? `${l.packs} × ${l.article.pack}` : "offen");

/** Suche: alle Wörter müssen vorkommen, in Nummer, Name oder Gruppe; „3/8“ findet auch 3/8", aber nicht 1 3/8" */
export function search(articles: Article[], text: string, group = ""): Article[] {
  const norm = (s: string) => s.toLowerCase().replace(/[”“″"]/g, "").replace(/ß/g, "ss").replace(/(\d)\s*[x×]\s*(?=\d)/g, "$1x").replace(/(?<![\d/])(\d) (?=\d\/\d)/g, "$1_"), words = norm(text).split(/\s+/).filter(Boolean);
  // reine Zahlen als ganze Zahl suchen, damit „10“ nicht bei „100“ landet
  const hit = (t: string, w: string) => (/^[\d_]+(\/\d+)?$/.test(w) ? new RegExp(`(^|[^\\d/_])${w}(?![\\d/_])`).test(t) : t.includes(w));
  return articles.filter((a) => (!group || a.group === group) && words.every((w) => hit(norm(`${a.no} ${a.name} ${a.group}`), w)));
}
/** Größen, für die es Artikel gibt: Nur die stehen beim Zeichnen zur Wahl */
export function offerOf(articles: Article[]): { pairs: { saug: string; fluessig: string }[]; boxes: { w: number; h: number }[]; cold: string[]; drain: string[] } {
  const has = (u: string) => [...new Set(articles.filter((a) => a.show && a.use === u && a.size).map((a) => a.size))];
  // Zoll vor Millimeter, darin nach Größe
  const val = (s: string) => { const m = /(?:(\d+) )?(\d+)\/(\d+)/.exec(s); return s.includes('"') ? (m ? Number(m[1] ?? 0) + Number(m[2]) / Number(m[3]) : parseFloat(s)) : 1000 + parseFloat(s.replace(",", ".")); };
  const sort = (l: string[]) => l.sort((a, b) => val(a) - val(b));
  return {
    pairs: sort(has("pair")).map((s) => s.split(" + ")).filter((p) => p.length === 2).map(([fluessig, saug]) => ({ fluessig, saug })).sort((a, b) => val(a.fluessig) - val(b.fluessig) || val(a.saug) - val(b.saug)),
    boxes: has("cableduct").map((s) => s.split("×").map((x) => parseFloat(x))).filter((b) => b.length === 2 && b.every((x) => x > 0)).map(([w, h]) => ({ w, h })),
    cold: sort(has("cold")), drain: sort(has("drain")),
  };
}
