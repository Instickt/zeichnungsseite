/**
 * Eigene Artikel und Stundensätze (Wunsch des Betreibers, 27.12.2026): feste Preise, die der Betrieb einmal anlegt und in jedes
 * Angebot und jede Rechnung holt. Sie liegen auf dem Gerät. Ist „Mein Betrieb“ verbunden, ist es dort dieselbe Liste.
 * Ein anderer Preis in einem einzelnen Papier ändert den festen Preis nie von selbst.
 */
import type { PosKind } from "./sales";

export type OwnSort = "stunden" | "pauschal" | "artikel";
export interface OwnItem { id: string; text: string; einheit: string; /** netto; null = angelegt, noch kein Preis */ einzel: number | null; sorte: OwnSort; /** Favorit */ stern?: true }
/** `gepflegt`: Die Liste wurde einmal selbst gespeichert, dann schlagen wir nichts mehr vor. `neu`, `weg`: hier geändert und noch nicht im Konto */
export interface OwnList { liste: OwnItem[]; gepflegt: boolean; konto: string; neu: string[]; weg: string[] }

const K = "bkbcadx-eigene-preise-v1", MAX = 300;
export const UNIT: Record<OwnSort, string> = { stunden: "Std.", pauschal: "pauschal", artikel: "Stück" };
const SUGGEST: [string, OwnSort][] = [["Montage Meister", "stunden"], ["Montage Geselle", "stunden"], ["Montage Helfer", "stunden"], ["Anfahrt", "pauschal"], ["Inbetriebnahme", "pauschal"], ["Montagematerial", "pauschal"], ["Kernbohrung", "artikel"], ["Altgerät entsorgen", "artikel"]];

const low = (s: string) => s.trim().toLowerCase();
export const sameItem = (a: { text: string; einheit: string }, b: { text: string; einheit: string }): boolean => low(a.text) === low(b.text) && low(a.einheit) === low(b.einheit);
const newId = () => crypto.randomUUID();

/** Nur brauchbare Einträge, egal ob vom Gerät oder aus dem Konto */
export function readItems(v: unknown): OwnItem[] {
  if (!Array.isArray(v)) return [];
  return (v as Partial<OwnItem & { plan: boolean }>[]).filter((x) => x && !x.plan && typeof x.id === "string" && typeof x.text === "string" && !!x.text.trim()).slice(0, MAX).map((x) => {
    const unit = typeof x.einheit === "string" ? x.einheit : "", sorte: OwnSort = x.sorte === "stunden" || x.sorte === "pauschal" || x.sorte === "artikel" ? x.sorte : /^(std\.?|stunden?|h)$/i.test(unit.trim()) ? "stunden" : /^pausch/i.test(unit.trim()) ? "pauschal" : "artikel";
    return { id: x.id!, text: x.text!.trim().slice(0, 200), einheit: unit.trim().slice(0, 12) || UNIT[sorte], einzel: typeof x.einzel === "number" && Number.isFinite(x.einzel) && x.einzel >= 0 ? x.einzel : null, sorte, ...(x.stern ? { stern: true as const } : {}) };
  });
}
export function loadOwn(s: Storage = localStorage): OwnList {
  try {
    const d = JSON.parse(s.getItem(K) ?? "null") as Partial<OwnList> | null, ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
    if (d) return { liste: readItems(d.liste), gepflegt: d.gepflegt === true, konto: typeof d.konto === "string" ? d.konto : "", neu: ids(d.neu), weg: ids(d.weg) };
  } catch { /* unlesbar: neu beginnen */ }
  return { liste: [], gepflegt: false, konto: "", neu: [], weg: [] };
}
export function saveOwn(d: OwnList, s: Storage = localStorage): string | null {
  try { s.setItem(K, JSON.stringify(d)); return null; } catch { return "Der Preis konnte nicht gespeichert werden (Speicher voll?)."; }
}

/** Vorschläge ohne Preis, solange der Betrieb seine Liste noch nicht selbst gepflegt hat */
export const suggestions = (d: OwnList): OwnItem[] => (d.gepflegt ? [] : SUGGEST.filter(([t]) => !d.liste.some((x) => low(x.text) === low(t))).map(([text, sorte]) => ({ id: "", text, sorte, einheit: UNIT[sorte], einzel: null })));
/** „Stk“ und „Stück“ sind dasselbe, „pauschal“ und „je Stunde“ nicht */
const unitOf = (u: string) => { const t = low(u).replace(/\.$/, ""); return /^(|stk|st|stck|stück)$/.test(t) ? "stück" : /^(std|h|stunden?)$/.test(t) ? "std" : /^(psch|pausch.*)$/.test(t) ? "pauschal" : t; };
/** Fester Preis zu einer Position mit diesem Namen und dieser Einheit */
export const findOwn = (d: OwnList, text: string, unit: string): OwnItem | undefined => (text.trim() ? d.liste.find((x) => sameItem(x, { text, einheit: unit })) ?? d.liste.find((x) => low(x.text) === low(text) && unitOf(x.einheit) === unitOf(unit)) : undefined);

/** Ein einzelner fester Preis, neu oder geändert */
export function putOwn(d: OwnList, x: Omit<OwnItem, "id"> & { id?: string }): OwnList {
  const [clean] = readItems([{ ...x, id: x.id || "neu" }]); if (!clean) return d;
  const old = d.liste.find((y) => x.id && y.id === x.id) ?? d.liste.find((y) => sameItem(y, clean)), item = { ...clean, ...(old?.stern ? { stern: true as const } : {}), id: old?.id ?? newId() };
  return { ...d, liste: old ? d.liste.map((y) => (y === old ? item : y)) : [...d.liste, item], neu: [...new Set([...d.neu, item.id])] };
}
/** Die ganze Liste, wie sie im Fenster steht. Fehler als Text für den Nutzer. */
export function replaceOwn(d: OwnList, rows: (Omit<OwnItem, "id"> & { id?: string })[]): OwnList | string {
  const list = readItems(rows.map((x) => ({ ...x, id: x.id || newId() })));
  if (list.length !== rows.length) return rows.length > MAX ? `Mehr als ${MAX} Einträge gehen nicht.` : "Bitte trag überall einen Namen ein.";
  const twice = list.find((x, i) => list.findIndex((y) => sameItem(x, y)) !== i); if (twice) return `„${twice.text}“ steht zweimal da.`;
  const was = new Map(d.liste.map((x) => [x.id, x])), now = new Set(list.map((x) => x.id));
  return { ...d, liste: list, gepflegt: true, neu: [...new Set([...d.neu.filter((id) => now.has(id)), ...list.filter((x) => JSON.stringify(was.get(x.id)) !== JSON.stringify(x)).map((x) => x.id)])], weg: [...new Set([...d.weg, ...d.liste.filter((x) => !now.has(x.id)).map((x) => x.id)])] };
}

/** Bringt die Liste vom Gerät und die aus dem Konto zusammen: Was hier geändert wurde, gilt; alles andere kommt aus dem Konto. */
export function mergeOwn(d: OwnList, there: OwnItem[], konto: string): OwnItem[] {
  const first = d.konto !== konto, changed = new Set(d.neu), gone = new Set(first ? [] : d.weg), out = there.filter((x) => !gone.has(x.id));
  for (const x of d.liste) {
    const i = out.findIndex((y) => y.id === x.id), j = i >= 0 ? i : out.findIndex((y) => sameItem(y, x));
    if (j < 0) { if (first || changed.has(x.id)) out.push(x); } // sonst wurde es im Konto gelöscht
    else if (!first && changed.has(x.id)) out[j] = { ...x, id: out[j].id };
    else if (first && out[j].einzel === null && x.einzel !== null) out[j] = { ...out[j], einzel: x.einzel }; // zum ersten Mal verbunden: das Konto gilt, leere Preise füllt das Gerät
  }
  return out.slice(0, MAX);
}
type Ask = (query: string, body?: unknown) => Promise<Record<string, unknown>>;
/** Gleicht mit dem Konto ab. `answer` ist die Antwort auf ?planung; ohne `positionen` darf der Nutzer die Preise nicht sehen. true = hier hat sich etwas geändert */
export async function syncOwn(answer: { positionen?: unknown; positionenAm?: unknown; positionenGepflegt?: unknown }, konto: string, ask: Ask, s: Storage = localStorage): Promise<boolean> {
  if (!Array.isArray(answer.positionen)) return false;
  const saved = loadOwn(s);
  // Auf dem Gerät liegt die Liste eines anderen Kontos: Die bleibt dort, hier gilt nur das neue Konto
  const before: OwnList = saved.konto && saved.konto !== konto ? { liste: [], gepflegt: false, konto: "", neu: [], weg: [] } : saved, sum = (l: OwnItem[]) => JSON.stringify(l.map((x) => [x.id, x.text, x.einheit, x.einzel, x.sorte, !!x.stern]));
  let there = readItems(answer.positionen), at = String(answer.positionenAm ?? ""), kept = answer.positionenGepflegt === true;
  for (let tries = 0; ; tries++) {
    const want = mergeOwn(before, there, konto);
    if (sum(want) === sum(there)) break;
    if (tries > 2) throw new Error("preise");
    const first = before.konto !== konto, whole = kept || before.gepflegt || (!first && before.weg.length > 0);
    if (whole) {
      const r = await ask("", { art: "positionen", liste: want.map((x) => ({ ...x, stern: !!x.stern })), basis: at });
      if (Array.isArray(r.anders)) { there = readItems(r.anders); at = String(r.am ?? ""); continue; } // inzwischen auf einem anderen Gerät geändert
      if (!Array.isArray(r.positionen)) throw new Error("abgemeldet");
      there = readItems(r.positionen); kept = true; break;
    }
    // Liste noch nie selbst gepflegt: einzeln speichern, damit die Vorschläge auch in der App bleiben
    const old = new Map(there.map((x) => [x.id, x]));
    for (const x of want) {
      const o = old.get(x.id); if (o && sum([o]) === sum([x])) continue;
      const r = await ask("", { art: "satz", ...(o ? { id: x.id } : {}), text: x.text, einheit: x.einheit, einzel: x.einzel, sorte: x.sorte, stern: !!x.stern });
      if (!Array.isArray(r.positionen)) throw new Error("abgemeldet");
      there = readItems(r.positionen);
    }
    break;
  }
  const now = loadOwn(s), changed = JSON.stringify(now) !== JSON.stringify(saved);
  if (changed && saved.konto !== before.konto) return false; // Liste vom vorigen Konto: nichts davon übernehmen
  const next = { liste: there, gepflegt: kept || before.gepflegt, konto, neu: [], weg: [] };
  const e = saveOwn(changed ? replay(next, saved, now) : next, s); if (e) throw new Error(e);
  return sum(there) !== sum(saved.liste);
}
/** Während der Anfrage hier noch etwas geändert: auf den neuen gemeinsamen Stand übertragen, damit es beim nächsten Abgleich gilt */
function replay(d: OwnList, saved: OwnList, now: OwnList): OwnList {
  // Beim ersten Speichern vergibt das Konto eigene Kennungen, dann hilft nur der Name
  const there = (x: OwnItem) => d.liste.find((y) => y.id === x.id) ?? d.liste.find((y) => sameItem(y, x));
  const was = new Map(saved.liste.map((x) => [x.id, x])), stays = new Set(now.liste.map((x) => x.id)), gone = saved.liste.filter((x) => !stays.has(x.id)).map((x) => there(x)?.id).filter((id) => id !== undefined);
  const out: OwnList = { ...d, gepflegt: d.gepflegt || now.gepflegt, liste: d.liste.filter((x) => !gone.includes(x.id)), weg: gone };
  for (const x of now.liste) {
    const old = was.get(x.id); if (old && JSON.stringify(old) === JSON.stringify(x)) continue;
    const id = there(old ?? x)?.id ?? x.id, i = out.liste.findIndex((y) => y.id === id), item = { ...x, id };
    if (i < 0) out.liste.push(item); else out.liste[i] = item;
    out.neu.push(id);
  }
  return out;
}

/** Lohn oder Material? Wichtig für „Arbeitskosten getrennt ausweisen“, lässt sich je Position ändern. */
export const kindOf = (x: Pick<OwnItem, "sorte" | "text">): PosKind => (/material/i.test(x.text) ? "material" : x.sorte !== "artikel" || /bohrung|montage|einbau|anschluss|wartung/i.test(x.text) ? "arbeit" : /entsorg/i.test(x.text) ? "sonstiges" : "material");
