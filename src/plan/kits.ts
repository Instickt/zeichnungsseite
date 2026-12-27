/**
 * Bausätze (Wunsch des Betreibers, 27.12.2026): mehrere Positionen unter einem Namen, zum Beispiel „Montage Satz 1“. Ein Tipp holt alle
 * Zeilen ins Papier, dort sind sie frei. Der Bausatz selbst bleibt, wie er ist. Sie liegen auf dem Gerät, mit „Mein Betrieb“
 * verbunden sind es dort dieselben. Feste Preise stehen beim Einfügen immer auf dem Stand von heute.
 */
import { findOwn, loadOwn, putOwn, sameItem, saveOwn, UNIT, type OwnList, type OwnSort } from "./ownPrices";

/** `pos`: gehört zu einem festen Preis und geht mit ihm mit. `artikel`, `variante`: Artikel aus dem Shop, `auf` ist der Aufschlag in Prozent, `einzel` dann nur der letzte Stand */
export interface KitLine { text: string; einheit: string; menge: number; einzel: number | null; pos?: string; artikel?: string; variante?: string; auf?: number }
export interface Kit { id: string; name: string; /** Favorit */ stern: boolean; /** steht in jedem neuen Papier gleich mit drin */ immer: boolean; zeilen: KitLine[] }
/** `neu`, `weg`: hier geändert und noch nicht im Konto */
export interface KitList { liste: Kit[]; konto: string; neu: string[]; weg: string[] }

const K = "bkbcadx-bausaetze-v1", MAX = 200, LINES = 80, ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const low = (s: string) => s.trim().toLowerCase(), cent = (n: number) => Math.round(n * 100) / 100;
const text = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const sorted = (l: Kit[]) => [...l].sort((a, b) => Number(b.stern) - Number(a.stern) || a.name.localeCompare(b.name, "de", { numeric: true }));
export const sortOf = (unit: string): OwnSort => (/^(std\.?|stunden?|h)$/i.test(unit.trim()) ? "stunden" : /^(pausch|psch)/i.test(unit.trim()) ? "pauschal" : "artikel");

function readLine(v: unknown): KitLine | null {
  const x = (v ?? {}) as Partial<KitLine>, t = text(x.text, 200); if (!t) return null;
  const menge = typeof x.menge === "number" && x.menge >= 0.001 && x.menge <= 1e6 ? Math.round(x.menge * 1000) / 1000 : 1, einzel = typeof x.einzel === "number" && x.einzel >= 0 && x.einzel <= 1e6 ? cent(x.einzel) : null;
  const shop = ID.test(x.artikel ?? "") && ID.test(x.variante ?? "");
  return { text: t, einheit: text(x.einheit, 12) || UNIT.artikel, menge, einzel, ...(typeof x.pos === "string" && !shop ? { pos: x.pos } : {}), ...(shop ? { artikel: x.artikel!, variante: x.variante!, auf: typeof x.auf === "number" && Number.isFinite(x.auf) ? x.auf : 0 } : {}) };
}
/** Nur brauchbare Bausätze, egal ob vom Gerät oder aus dem Konto */
export function readKits(v: unknown): Kit[] {
  if (!Array.isArray(v)) return [];
  return (v as Partial<Kit>[]).flatMap((x) => {
    const zeilen = Array.isArray(x?.zeilen) ? x.zeilen.slice(0, LINES).map(readLine).filter((z) => z !== null) : [], name = text(x?.name, 80);
    return x && ID.test(x.id ?? "") && name && zeilen.length ? [{ id: x.id!, name, stern: x.stern === true, immer: x.immer === true, zeilen }] : [];
  }).slice(0, MAX);
}
export function loadKits(s: Storage = localStorage): KitList {
  try {
    const d = JSON.parse(s.getItem(K) ?? "null") as Partial<KitList> | null, ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
    if (d) return { liste: sorted(readKits(d.liste)), konto: typeof d.konto === "string" ? d.konto : "", neu: ids(d.neu), weg: ids(d.weg) };
  } catch { /* unlesbar: neu beginnen */ }
  return { liste: [], konto: "", neu: [], weg: [] };
}
export function saveKits(d: KitList, s: Storage = localStorage): string | null {
  try { s.setItem(K, JSON.stringify(d)); return null; } catch { return "Der Bausatz konnte nicht gespeichert werden (Speicher voll?)."; }
}

/** Zeile mit dem festen Preis von heute */
const current = (z: KitLine, own: OwnList): KitLine => {
  const p = z.pos ? own.liste.find((x) => x.id === z.pos) ?? own.liste.find((x) => sameItem(x, z)) : undefined;
  return p ? { ...z, text: p.text, einheit: p.einheit, einzel: p.einzel } : z;
};
export const linesNow = (k: Kit, own: OwnList = loadOwn()): KitLine[] => k.zeilen.map((z) => current(z, own));
export interface Priced { zeilen: KitLine[]; /** Preis vom letzten Stand, der Shop war nicht zu fragen */ alt: number; /** gibt es im Shop nicht mehr */ fort: string[] }
/** Alle Zeilen mit den Preisen von heute. `ask` holt die Shop-Preise und fehlt, wenn kein Konto verbunden ist. */
export async function linesPriced(k: Kit, ask: ((query: string) => Promise<Record<string, unknown>>) | null, own: OwnList = loadOwn()): Promise<Priced> {
  const zeilen = linesNow(k, own), shop = zeilen.filter((z) => z.artikel);
  if (!shop.length) return { zeilen, alt: 0, fort: [] };
  type Prices = Record<string, { name?: string; wahl?: string; ek?: number }>;
  const list = await (async (): Promise<Prices | null> => { try { const d = ask && (await ask(`?preise=${encodeURIComponent(shop.map((z) => `${z.artikel}|${z.variante}|${z.menge}`).join(","))}`)); return d && typeof d.preise === "object" ? d.preise as Prices : null; } catch { return null; /* ohne Verbindung gilt der letzte Stand */ } })();
  if (!list) return { zeilen, alt: shop.length, fort: [] };
  const fort: string[] = [];
  return { alt: 0, fort, zeilen: zeilen.map((z) => {
    if (!z.artikel) return z;
    const p = list[`${z.artikel}|${z.variante}`]; if (typeof p?.ek !== "number") { fort.push(z.text); return { ...z, einzel: null }; }
    return { ...z, text: [p.name, p.wahl].filter(Boolean).join(", ").slice(0, 200) || z.text, einzel: cent(p.ek * (1 + (z.auf ?? 0) / 100)) };
  }) };
}

/** Speichert einen Bausatz. Neue Positionen mit Preis werden dabei zu festen Preisen, ein vorhandener fester Preis bleibt. Fehler als Text für den Nutzer. */
export function putKit(d: KitList, own: OwnList, k: Kit): { kits: KitList; own: OwnList } | string {
  const name = k.name.trim().slice(0, 80);
  if (!name) return "Bitte gib dem Bausatz einen Namen.";
  if (!k.zeilen.length) return "In dem Bausatz steht noch nichts.";
  if (k.zeilen.length > LINES) return `Mehr als ${LINES} Zeilen gehen nicht.`;
  if (d.liste.some((x) => x.id !== k.id && low(x.name) === low(name))) return `Einen Bausatz „${name}“ gibt es schon.`;
  if (!d.liste.some((x) => x.id === k.id) && d.liste.length >= MAX) return `Mehr als ${MAX} Bausätze gehen nicht.`;
  let next = own;
  const zeilen = k.zeilen.map((z) => {
    const { pos: _pos, ...line } = z; if (z.artikel) return line;
    let p = findOwn(next, z.text, z.einheit);
    if (z.einzel !== null && z.einzel > 0 && (!p || p.einzel === null)) { next = putOwn(next, { ...p, text: p?.text ?? z.text, einheit: p?.einheit ?? z.einheit, einzel: z.einzel, sorte: p?.sorte ?? sortOf(z.einheit) }); p = findOwn(next, z.text, z.einheit); }
    return p && (z.einzel === null || p.einzel === z.einzel) ? { ...line, pos: p.id } : line;
  });
  const [kit] = readKits([{ ...k, name, zeilen }]); if (!kit || kit.zeilen.length !== zeilen.length) return "Bitte schreib in jede Zeile, was es ist.";
  return { own: next, kits: { ...d, liste: sorted([...d.liste.filter((x) => x.id !== k.id), kit]), neu: [...new Set([...d.neu, k.id])] } };
}
/** Speichern auf dem Gerät: Bausatz und neue feste Preise zusammen */
export function storeKit(k: Kit, s: Storage = localStorage): string | null {
  const own = loadOwn(s), r = putKit(loadKits(s), own, k); if (typeof r === "string") return r;
  return (r.own === own ? null : saveOwn(r.own, s)) ?? saveKits(r.kits, s);
}
export const dropKit = (d: KitList, id: string): KitList => ({ ...d, liste: d.liste.filter((x) => x.id !== id), neu: d.neu.filter((x) => x !== id), weg: [...new Set([...d.weg, id])] });

/** Name, den es noch nicht gibt: „Montage Satz 1 (2)“ */
function freeName(name: string, taken: Kit[]): string {
  let out = name; for (let n = 2; taken.some((x) => low(x.name) === low(out)); n++) out = `${name.slice(0, 74)} (${n})`;
  return out;
}
type Ask = (query: string, body?: unknown) => Promise<Record<string, unknown>>;
/** Gleicht mit dem Konto ab. `there` ist `bausaetze` aus ?planung; fehlt es, kennt der Shop noch keine oder der Nutzer darf sie nicht sehen. true = hier hat sich etwas geändert */
export async function syncKits(there: unknown, konto: string, ask: Ask, s: Storage = localStorage): Promise<boolean> {
  if (!Array.isArray(there)) return false;
  const saved = loadKits(s), other = !!saved.konto && saved.konto !== konto, first = saved.konto !== konto;
  // Die Bausätze eines anderen Kontos bleiben dort
  const before: KitList = other ? { liste: [], konto: "", neu: [], weg: [] } : saved, sum = (l: Kit[]) => JSON.stringify(sorted(l));
  let list = readKits(there);
  const take = (r: Record<string, unknown>) => { if (!Array.isArray(r.bausaetze)) throw new Error("abgemeldet"); list = readKits(r.bausaetze); };
  for (const id of before.weg) if (list.some((x) => x.id === id)) take(await ask("", { art: "bausatzweg", id }));
  for (const k of before.liste) {
    const old = list.find((x) => x.id === k.id); if (!before.neu.includes(k.id) && !(first && !old)) continue;
    if (old && sum([old]) === sum([k])) continue;
    take(await ask("", { art: "bausatz", ...k, name: freeName(k.name, list.filter((x) => x.id !== k.id)) }));
  }
  const now = loadKits(s), next: KitList = { liste: sorted(list), konto, neu: [], weg: [] };
  if (JSON.stringify(now) !== JSON.stringify(saved)) {
    if (other) return false;
    // Während der Anfrage hier noch etwas geändert: gilt weiter und geht beim nächsten Abgleich ins Konto
    const was = new Map(saved.liste.map((x) => [x.id, x])), stays = new Set(now.liste.map((x) => x.id));
    next.weg = saved.liste.filter((x) => !stays.has(x.id)).map((x) => x.id); next.liste = next.liste.filter((x) => !next.weg.includes(x.id));
    for (const k of now.liste) if (!was.has(k.id) || sum([was.get(k.id)!]) !== sum([k])) { next.liste = sorted([...next.liste.filter((x) => x.id !== k.id), k]); next.neu.push(k.id); }
  }
  const e = saveKits(next, s); if (e) throw new Error(e);
  return sum(next.liste) !== sum(now.liste);
}
