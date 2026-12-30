/**
 * Schutz vor doppelten Mengen im Shop-Warenkorb. Der Shop nimmt keine Vorgangsnummer an (Wix Cart V2, geprüft am 29.12.2026).
 * Deshalb gilt hier:
 * - Vor jeder Änderung wird aufgeschrieben, was im Korb lag und was hineinsoll. Der Zettel verschwindet erst, wenn der Shop bestätigt hat.
 * - Fehlt die Bestätigung, wird nichts von selbst wiederholt. Der Kunde sieht, was im Korb liegt, und nennt die richtige Menge.
 *   Dieselbe Menge allein beweist nichts, sie kann auch aus einem anderen Fenster stammen.
 * - Immer nur ein Fenster ändert den Korb, und es liest vorher neu, was die anderen getan haben.
 * - Der Plan merkt sich, mit welcher Füllung er zuletzt den Korb geändert hat. Kam danach eine andere dazu, kann er älter sein (zweites
 *   Fenster, alte Datei). Dann ändert er nichts von selbst, sondern der Kunde entscheidet.
 * Nicht abgedeckt: ein zweites Gerät oder die Shopseite im selben Augenblick.
 */
import { Unsure, changes, refused, type Cart, type CartApi, type Wanted } from "./cart";

/** Was ein Plan in welchen Korb gelegt hat */
export interface Share { cart: string; items: Wanted; /** Kennung dieser Füllung */ stand?: string }
/** Zettel zu einer Änderung, die der Shop noch nicht bestätigt hat */
export interface Open { plan: string; /** leer = es gab noch keinen Korb */ cart: string; before: Wanted; target: Wanted; want: Wanted; /** so viele im Korb gehören nicht zum Plan */ others: Wanted; names: Record<string, string>; stand?: string }
/** Der Korb wurde aus diesem Plan gefüllt, ohne dass der Stand hier davon weiß */
export interface Older { stand: string; /** aus dem Plan im Korb */ items: Wanted; /** was der Stand hier braucht */ want: Wanted }
/** `at` = Füllung, die der Plan kennt; `next` = Kennung für diese; `over` = vom Kunden bestätigt: diese Füllung ersetzen */
export interface Stand { at?: string; next?: string; over?: string }
export interface Doubt { open: Open; /** liegt jetzt im Korb */ have: Wanted }
export type Outcome =
  | { kind: "ok"; cart: Cart | null; failed: string[]; /** mehr im Korb als erwartet */ extra: string[] }
  | { kind: "doubt"; doubt: Doubt }
  | { kind: "older"; older: Older };

export const SHARE_KEY = "bkbcadx.shop.anteil", OPEN_KEY = "bkbcadx.shop.offen";
const MAX = 30, LOCK = "bkb-shop-korb";
/** Voller oder gesperrter Speicher: gilt dann bis zum Schließen */
const kept = new Map<string, string | null>();
function load<T>(key: string): T | null { try { return JSON.parse((kept.has(key) ? kept.get(key)! : localStorage.getItem(key)) ?? "null") as T | null; } catch { return null; } }
function save(key: string, v: unknown): void {
  const t = v === null ? null : JSON.stringify(v);
  try { if (t === null) localStorage.removeItem(key); else localStorage.setItem(key, t); kept.delete(key); } catch { kept.set(key, t); }
}
const shares = () => load<Record<string, Share>>(SHARE_KEY) ?? {};
/** `old` = Angabe aus der Zeit vor dieser Datei */
export const shareOf = (plan: string, old: Share | null = null): Share | null => { const s = shares(); return plan in s ? s[plan] : old; };
function keepShare(plan: string, cart: Cart | null, items: Wanted, stand?: string): void {
  const s = shares(); delete s[plan]; s[plan] = { cart: cart?.id ?? "", items, ...(stand ? { stand } : {}) };
  for (const k of Object.keys(s).slice(0, -MAX)) delete s[k];
  save(SHARE_KEY, s);
}
export const openNote = (): Open | null => load<Open>(OPEN_KEY);
/** Hat diese Füllung den Korb geändert (oder vielleicht geändert)? Dann gehört ihre Kennung in den Plan. */
export const filledBy = (plan: string, stand: string): boolean => openNote()?.stand === stand || shareOf(plan)?.stand === stand;

/** Fenster desselben Browsers nacheinander; ein geschlossenes Fenster gibt von selbst frei */
const alone = <T>(fn: () => Promise<T>): Promise<T> => (globalThis.navigator?.locks ? navigator.locks.request(LOCK, fn) as Promise<T> : fn());
const amount = (c: Cart | null, key: string): number => c?.lines.find((l) => l.key === key)?.quantity ?? 0;
const pickHave = (c: Cart | null, keys: string[]): Wanted => Object.fromEntries(keys.map((k) => [k, amount(c, k)]));

/** Offener Zettel mit dem heutigen Stand. Ist der Korb von damals nicht mehr da (bestellt, neuer Besuch), hat er sich erledigt. */
async function look(api: CartApi): Promise<{ cart: Cart | null; doubt: Doubt | null }> {
  const cart = await api.get(), open = openNote();
  if (!open) return { cart, doubt: null };
  if (open.cart && cart?.id !== open.cart) { save(OPEN_KEY, null); return { cart, doubt: null }; }
  return { cart, doubt: { open, have: pickHave(cart, Object.keys(open.target)) } };
}
/** Beim Öffnen: Ist noch etwas ungeklärt? Ohne Zettel wird der Shop nicht gefragt. */
export const unsettled = (api: CartApi): Promise<Doubt | null> => alone(async () => (openNote() ? (await look(api)).doubt : null));

/** Alles auf einmal; lehnt der Shop das ab, einzeln, damit der Rest trotzdem ankommt. Gibt die abgelehnten zurück. */
async function each<T>(list: T[], send: (l: T[]) => Promise<Cart>, got: (c: Cart) => void): Promise<T[]> {
  if (!list.length) return [];
  try { got(await send(list)); return []; } catch (e) { if (!refused(e)) throw e; }
  if (list.length === 1) return list;
  const no: T[] = [];
  for (const one of list) try { got(await send([one])); } catch (e) { if (!refused(e)) throw e; no.push(one); }
  return no;
}
async function apply(api: CartApi, start: Cart | null, todo: ReturnType<typeof changes>): Promise<{ cart: Cart | null; no: Set<string> }> {
  let cart = start; const got = (c: Cart) => { cart = c; }, no = new Set<string>(), keyOf = (id: string) => start?.lines.find((l) => l.id === id)?.key ?? "";
  for (const id of await each(todo.drop, api.drop, got)) no.add(keyOf(id));
  for (const x of await each(todo.set, api.set, got)) no.add(keyOf(x.id));
  for (const x of await each(todo.add, api.add, got)) no.add(x[0]);
  return { cart, no };
}
/** Nach einem Abbruch nur nachsehen. Geht auch das nicht, bleibt der Zettel liegen und die Frage kommt später. */
async function stuck(api: CartApi, e: unknown): Promise<Outcome> {
  if (!(e instanceof Unsure)) throw e;
  const { doubt, cart } = await look(api);
  return doubt ? { kind: "doubt", doubt } : { kind: "ok", cart, failed: [], extra: [] };
}

/** Anteil des Plans: höchstens der Bedarf und nie Stücke, die der Kunde selbst hineingelegt hat */
const own = (want: number, have: number, others: number) => Math.max(0, Math.min(want, have - others));

/** Den Bedarf des Plans in den Korb legen. `mine` alt siehe shareOf. */
export const putPlan = (api: CartApi, plan: string, want: Wanted, names: Record<string, string>, old: Share | null = null, by: Stand = {}): Promise<Outcome> => alone(async () => {
  const seen = await look(api); if (seen.doubt) return { kind: "doubt", doubt: seen.doubt };
  const cart = seen.cart, last = shareOf(plan, old), mine = cart && last?.cart === cart.id ? last.items : {}, todo = changes(cart?.lines ?? [], mine, want);
  const target: Wanted = {}, line = (id: string) => cart!.lines.find((l) => l.id === id)!.key;
  for (const [k, n] of todo.add) target[k] = n;
  for (const x of todo.set) target[line(x.id)] = x.quantity;
  for (const id of todo.drop) target[line(id)] = 0;
  const touched = Object.keys(target);
  if (touched.length && cart && last?.cart === cart.id && last.stand && last.stand !== by.at && last.stand !== by.over) return { kind: "older", older: { stand: last.stand, items: last.items, want } };
  const stand = touched.length ? by.next : last?.stand;
  if (touched.length) save(OPEN_KEY, { plan, cart: cart?.id ?? "", before: pickHave(cart, touched), target, want, others: Object.fromEntries(touched.map((k) => [k, target[k] - (want[k] ?? 0)])), names: Object.fromEntries(touched.map((k) => [k, names[k] ?? ""])), ...(stand ? { stand } : {}) } satisfies Open);
  let done: Awaited<ReturnType<typeof apply>>;
  try { done = await apply(api, cart, todo); } catch (e) { return stuck(api, e); }
  // Der Shop kann eine Menge stillschweigend kürzen, deshalb zählt nur, was wirklich im Korb liegt
  const now: Wanted = {}, failed: string[] = [], extra: string[] = [];
  for (const key of new Set([...Object.keys(want), ...touched])) {
    const have = amount(done.cart, key), aim = target[key] ?? have;
    const n = done.no.has(key) ? Math.min(mine[key] ?? 0, have) : own(want[key] ?? 0, have, aim - (want[key] ?? 0));
    if (n) now[key] = n;
    if (done.no.has(key) || have < aim) failed.push(key); else if (have > aim) extra.push(key);
  }
  keepShare(plan, done.cart, now, stand); save(OPEN_KEY, null);
  return { kind: "ok", cart: done.cart, failed, extra };
});

/**
 * Der Kunde hat gesagt, wie viele Stück es insgesamt sein sollen. `seen` ist, was ihm dabei gezeigt wurde:
 * Hat sich der Korb inzwischen geändert, wird neu gefragt, statt etwas zu überschreiben.
 */
export const settle = (api: CartApi, seen: Doubt, total: Wanted): Promise<Outcome> => alone(async () => {
  const { cart, doubt } = await look(api);
  if (!doubt) return { kind: "ok", cart, failed: [], extra: [] }; // in einem anderen Fenster geklärt
  const { open, have } = doubt, keys = Object.keys(open.target);
  if (JSON.stringify(open) !== JSON.stringify(seen.open) || keys.some((k) => have[k] !== seen.have[k])) return { kind: "doubt", doubt };
  const todo: ReturnType<typeof changes> = { add: [], set: [], drop: [] };
  for (const k of keys) { const n = total[k] ?? have[k], l = cart?.lines.find((x) => x.key === k); if (n === have[k]) continue; if (!l) todo.add.push([k, n]); else if (n > 0) todo.set.push({ id: l.id, quantity: n }); else todo.drop.push(l.id); }
  if (todo.add.length + todo.set.length + todo.drop.length) save(OPEN_KEY, { ...open, cart: cart?.id ?? "", before: have, target: Object.fromEntries(keys.map((k) => [k, total[k] ?? have[k]])) } satisfies Open);
  let done: Awaited<ReturnType<typeof apply>>;
  try { done = await apply(api, cart, todo); } catch (e) { return stuck(api, e); }
  const now: Wanted = {}, failed: string[] = [], extra: string[] = [];
  for (const k of new Set([...keys, ...Object.keys(open.want)])) {
    const q = amount(done.cart, k), n = own(open.want[k] ?? 0, q, open.others[k] ?? 0); if (n) now[k] = n;
    if (!keys.includes(k)) continue;
    const aim = total[k] ?? have[k]; if (q < aim) failed.push(k); else if (q > aim) extra.push(k);
  }
  keepShare(open.plan, done.cart, now, open.stand); save(OPEN_KEY, null);
  return { kind: "ok", cart: done.cart, failed, extra };
});
