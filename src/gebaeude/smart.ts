/** Smart-Menü: versteht kurze Sätze wie „Zimmer 4 x 5“, „Bad einrichten“ oder „Satteldach 38°“ und macht Vorschläge für den nächsten Schritt */
import { searchCatalog, type Def } from "./catalog";
import { allMaterials, parseMat, type Use } from "./materials";
import { ROOF, ROOM_USE, type RoofKind, type RoomUse } from "./model";
import { OPENINGS, type OpeningDef } from "./openings";

export type Cmd =
  | { do: "raum"; w: number; d: number; use?: RoomUse }
  | { do: "haus"; w: number; d: number; storeys: number; cellar: boolean; roof?: RoofKind }
  | { do: "oeffnung"; def: OpeningDef; w?: number; h?: number }
  | { do: "dach"; kind: RoofKind; pitch?: number }
  | { do: "einrichten"; use?: RoomUse; all?: boolean }
  | { do: "nutzung"; use: RoomUse }
  | { do: "gegenstand"; def: Def }
  | { do: "farbe"; mat: string; where: Use }
  | { do: "knopf"; id: string; label: string }
  | { do: "geschoss"; what: "neu" | "keller" | "hoch" | "runter" }
  | { do: "norden"; deg: number };
export interface Suggestion { title: string; text: string; icon: string; cmd: Cmd; score: number }

export const norm = (s: string): string => s.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").trim();
/** „4“ oder „4,2“ = Meter, „420“ = cm, „4200“ = mm; Einheit geht vor */
export function toMm(t: string, unit = ""): number { const v = parseFloat(t.replace(",", ".")); if (unit === "mm") return v; if (unit === "cm") return v * 10; if (unit === "m") return v * 1000; return v < 50 ? v * 1000 : v < 1000 ? v * 10 : v; }
const N = "(\\d+(?:[.,]\\d+)?)\\s*(mm|cm|m)?", PAIR = new RegExp(`${N}\\s*(?:x|×|\\*|mal|auf)\\s*${N}`);
const USE_WORDS: [RegExp, RoomUse][] = [[/wohn/, "wohnen"], [/kuech|koch/, "kueche"], [/ess/, "essen"], [/schlaf/, "schlafen"], [/kind/, "kind"], [/gaeste-?wc|\bwc\b|toilett/, "wc"], [/\bbad|dusch/, "bad"], [/flur|diele|gang/, "flur"], [/buero|arbeits/, "buero"], [/technik|heizungs|hauswirt/, "technik"], [/abstell|vorrat|speise/, "abstell"], [/garage/, "garage"], [/keller/, "keller"], [/terrass|balkon/, "terrasse"], [/halle|werkstatt/, "halle"]];
/** Nutzung aus dem Namen eines Raums; `q` vorher mit `norm` umformen */
export const useOf = (q: string): RoomUse | undefined => USE_WORDS.find(([r]) => r.test(q))?.[1];
export interface Button { id: string; label: string; hint: string; icon: string }

export function understand(text: string, buttons: Button[] = []): Suggestion[] {
  const q = norm(text), out: Suggestion[] = [], add = (score: number, icon: string, title: string, t: string, cmd: Cmd) => out.push({ score, icon, title, text: t, cmd }); if (!q) return [];
  const pair = PAIR.exec(q), a = pair ? toMm(pair[1], pair[2] ?? pair[4]) : 0, b = pair ? toMm(pair[3], pair[4] ?? pair[2]) : 0, m = (v: number) => (v / 1000).toLocaleString("de-DE", { maximumFractionDigits: 2 }), use = useOf(q), deg = /(\d+(?:[.,]\d+)?)\s*(?:°|grad)/.exec(q), roof = (Object.keys(ROOF) as RoofKind[]).find((k) => q.includes(norm(ROOF[k].name).replace("dach", "")));
  if (pair && /haus|bungalow|gebaeude/.test(q)) { const n = /(\d+)\s*(?:etagen|geschoss|stock|og)/.exec(q); add(100, "gb-house", `Haus ${m(a)} × ${m(b)} m bauen`, "Außenwände, Geschosse und Dach in einem Schritt", { do: "haus", w: a, d: b, storeys: /bungalow/.test(q) ? 1 : n ? Math.min(6, +n[1]) : 2, cellar: /keller/.test(q), roof }); }
  else if (pair && /fenster|tuer|tor/.test(q)) { const def = OPENINGS.find((o) => (/fenster/.test(q) ? o.kind === "fenster" : /tor/.test(q) ? o.kind === "tor" : o.kind === "tuer"))!; add(98, def.kind === "fenster" ? "gb-window" : "gb-door", `${def.kind === "fenster" ? "Fenster" : def.kind === "tor" ? "Tor" : "Tür"} ${Math.round(a / 10)} × ${Math.round(b / 10)} cm setzen`, "Danach auf die Wand klicken", { do: "oeffnung", def, w: a, h: b }); }
  else if (pair) add(95, "gb-room", `${use ? ROOM_USE[use] : "Raum"} ${m(a)} × ${m(b)} m setzen`, "Innenmaß, danach an die gewünschte Stelle klicken", { do: "raum", w: a, d: b, use });
  if (/einricht|moeblier/.test(q)) add(97, "gb-bed", use ? `${ROOM_USE[use]} einrichten` : /alles|haus|alle/.test(q) ? "Alle Räume einrichten" : "Raum einrichten", "Stellt passende Möbel sinnvoll auf", { do: "einrichten", use, all: !use && /alles|haus|alle/.test(q) });
  if (roof || /\bdach\b/.test(q)) add(roof ? 90 : 60, "gb-roof", `${ROOF[roof ?? "sattel"].name}${deg ? ` mit ${deg[1]}°` : ""} aufsetzen`, "Passt sich an die Außenwände an", { do: "dach", kind: roof ?? "sattel", ...(deg ? { pitch: parseFloat(deg[1].replace(",", ".")) } : {}) });
  if (/etage|geschoss|stockwerk/.test(q) && /neu|dazu|weiter|noch|obergeschoss|dach/.test(q)) add(88, "layers", "Neues Geschoss darüber", "Übernimmt die Außenwände von darunter", { do: "geschoss", what: "neu" });
  if (/keller/.test(q) && !pair) add(84, "layers", "Keller darunter bauen", "Übernimmt die Außenwände vom Erdgeschoss", { do: "geschoss", what: "keller" });
  if (/nord/.test(q)) add(80, "gb-compass", deg ? `Norden auf ${deg[1]}° drehen` : "Norden einstellen", "Wichtig für Sonne und Kühllast", deg ? { do: "norden", deg: parseFloat(deg[1].replace(",", ".")) } : { do: "knopf", id: "gb-site", label: "Lage und Norden" });
  if (use && !pair && q.split(/\s+/).length <= 2) add(50, "tag", `Markierten Raum als „${ROOM_USE[use]}“ festlegen`, "Bestimmt Vorschläge und Kühllast", { do: "nutzung", use });
  const words = q.split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !/^(ein|eine|einen|neue?s?|setzen|bitte|mit|und|der|die|das|im|in|hinzufuegen|einfuegen|rein|machen|streichen|farbe)$/.test(w));
  for (const o of OPENINGS) { const n = norm(o.name); if (words.length && words.every((w) => n.includes(w.replace(/er$|en$/, "")))) add(70 - n.length / 20, o.kind === "fenster" ? "gb-window" : "gb-door", `${o.name} setzen`, `${o.w / 10} × ${o.h / 10} cm, danach auf die Wand klicken`, { do: "oeffnung", def: o }); }
  if (words.length) searchCatalog(words.join(" ")).slice(0, 8).forEach((d, i) => add(66 - i, "gb-sofa", d.name, `Einsetzen, ${d.w / 10} × ${d.d / 10} cm`, { do: "gegenstand", def: d }));
  const outside = /fassade|aussen/.test(q), where: Use = outside ? "aussen" : /boden|parkett|diele|teppich/.test(q) ? "boden" : /dach|ziegel/.test(q) ? "dach" : "innen", W = words.filter((w) => !/^(fassade|aussen|innen|wand|waende|boden|streichen)$/.test(w));
  if (W.length && (outside || /wand|waende|boden|streich|fliese|tapete|parkett|teppich|farbe|ziegel|putz/.test(q))) { let n = 0; for (const x of allMaterials(where)) { const p = norm(parseMat(x.id).name); if (W.every((w) => p.includes(w.replace(/e[rnms]?$/, "")))) { add(64 - n, "palette", `${parseMat(x.id).name}`, { boden: "Als Boden", innen: "Als Wandfarbe innen", aussen: "Als Fassade", dach: "Als Dachdeckung", garten: "Für draußen", teppich: "Als Teppich" }[where], { do: "farbe", mat: x.id, where }); if (++n > 5) break; } } }
  for (const b of buttons) { const l = norm(b.label), t = norm(b.hint); if (l.startsWith(q)) add(75, b.icon, b.label, b.hint, { do: "knopf", id: b.id, label: b.label }); else if (l.includes(q)) add(62, b.icon, b.label, b.hint, { do: "knopf", id: b.id, label: b.label }); else if (q.length > 3 && t.includes(q)) add(30, b.icon, b.label, b.hint, { do: "knopf", id: b.id, label: b.label }); }
  const seen = new Set<string>(); return out.sort((x, y) => y.score - x.score).filter((x) => { const k = x.title; return !seen.has(k) && !!seen.add(k); }).slice(0, 12);
}
