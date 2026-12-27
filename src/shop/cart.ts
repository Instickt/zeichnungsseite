/**
 * Warenkorb des Shops. Nur unter www.shop-bkb.de/cad: Dort gehört der Besuch (Cookie „wixSession“) zum selben Shop,
 * der Korb ist also derselbe wie auf den Artikelseiten. Preise, Rabatt und Versand rechnet immer der Shop.
 * Übertragen werden nur Artikel und Mengen, nie etwas aus dem Plan.
 */
import type {} from "../desktop";
const API = "https://www.wixapis.com", STORES = "215238eb-22a5-4c36-9e7b-e7c08025e04e", COOKIE = "wixSession";
interface Session { access: string; refresh: string; until: number; role: string }
export interface CartLine { id: string; key: string; quantity: number }
export interface Cart { id: string; lines: CartLine[]; /** Summe brutto in € */ total: number }
/** Artikel und Ausführung, wie „produkt|variante“ */
export type Wanted = Record<string, number>;

/** In der Betriebs-App gewählt: angemeldet bleiben, bis man sich abmeldet (web/wix.js im Shop) */
const stays = (role: string): string => { try { return role === "member" && localStorage.getItem("bkb-app-bleiben") === "1" ? "; max-age=34560000" : ""; } catch { return ""; } };
let client = "", session: Session | null = null;
function readCookie(): Session | null {
  try {
    const c = document.cookie.split("; ").find((x) => x.startsWith(`${COOKIE}=`)), d = c ? JSON.parse(decodeURIComponent(c.slice(COOKIE.length + 1))) : null, t = d?.tokens;
    return d?.clientId === client && t?.accessToken?.value ? { access: t.accessToken.value, refresh: t.refreshToken?.value ?? "", until: t.accessToken.expiresAt * 1000 - 60000, role: t.refreshToken?.role ?? "visitor" } : null;
  } catch { return null; }
}
async function token(body: Record<string, string>, role: string): Promise<void> {
  const r = await fetch(`${API}/oauth2/token`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw Object.assign(new Error(`token ${r.status}`), { status: r.status });
  const d = await r.json() as { access_token: string; refresh_token: string; expires_in: number };
  session = { access: d.access_token, refresh: d.refresh_token, until: Date.now() + (d.expires_in - 120) * 1000, role };
  document.cookie = `${COOKIE}=${encodeURIComponent(JSON.stringify({ clientId: client, tokens: { accessToken: { value: session.access, expiresAt: Math.floor(session.until / 1000) + 60 }, refreshToken: { value: session.refresh, role } } }))}; path=/; secure${stays(role)}`;
}
const visitor = () => token({ clientId: client, grantType: "anonymous" }, "visitor");
async function renew(): Promise<void> {
  if (!session?.refresh) return visitor();
  // Nur wenn der Shop den Besuch ablehnt, beginnt ein neuer. Bei Netzfehlern bleibt der Korb erhalten.
  try { await token({ refresh_token: session.refresh, grantType: "refresh_token" }, session.role); }
  catch (e) { const s = (e as { status?: number }).status ?? 0; if (s >= 400 && s < 500 && s !== 429) return visitor(); throw e; }
}
async function call(method: string, path: string, body?: unknown, again = true): Promise<unknown> {
  // Der Shop kann in einem anderen Fenster offen sein: immer den aktuellen Besuch nehmen
  session = readCookie() ?? session;
  if (!session || Date.now() > session.until) await renew();
  const r = await fetch(API + path, { method, headers: { "Content-Type": "application/json", Authorization: session!.access }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  if (r.status === 401 && again) { await renew(); return call(method, path, body, false); }
  if (!r.ok) throw Object.assign(new Error(`${path} ${r.status}`), { status: r.status });
  return r.json();
}
interface RawCart { cart?: { id: string; subtotal?: { amount?: string }; lineItems?: { id: string; quantityInfo?: { confirmedQuantity?: number }; source?: { catalogReference?: { catalogItemId?: string; options?: { variantId?: string } } } }[] } }
const read = (d: unknown): Cart | null => {
  const c = (d as RawCart).cart; if (!c) return null;
  return { id: c.id, total: Number(c.subtotal?.amount ?? 0), lines: (c.lineItems ?? []).map((l) => ({ id: l.id, key: `${l.source?.catalogReference?.catalogItemId ?? ""}|${l.source?.catalogReference?.options?.variantId ?? ""}`, quantity: l.quantityInfo?.confirmedQuantity ?? 0 })) };
};
/** Im Windows-Programm meldet man sich in einem eigenen Fenster an, die Zugangsdaten bleiben im Programm (desktop/programm/konto.cjs). */
export const programAccount = () => (globalThis as { bkbDesktop?: Window["bkbDesktop"] }).bkbDesktop?.account;
/** Ist jemand mit einem Kundenkonto angemeldet? Steht im Cookie des Shops, ohne Anfrage. */
export function memberHere(): boolean {
  const own = programAccount(); if (own) return !!own.key();
  try { const c = document.cookie.split("; ").find((x) => x.startsWith(`${COOKIE}=`)); return !!c && JSON.parse(decodeURIComponent(c.slice(COOKIE.length + 1)))?.tokens?.refreshToken?.role === "member"; } catch { return false; }
}
interface Tokens { accessToken?: { expiresAt?: number }; refreshToken?: { value?: string; role?: string } }
const memberTokens = (): Tokens | null => {
  try { const c = document.cookie.split("; ").find((x) => x.startsWith(`${COOKIE}=`)), t = c ? JSON.parse(decodeURIComponent(c.slice(COOKIE.length + 1)))?.tokens as Tokens | undefined : undefined; return t?.refreshToken?.role === "member" ? t : null; } catch { return null; }
};
/** Welches Konto ist angemeldet? Ändert sich mit jeder neuen Anmeldung, leer = niemand. */
export const memberKey = (): string => programAccount()?.key() ?? memberTokens()?.refreshToken?.value ?? "";
/** Sorgt dafür, dass die Anmeldung noch gilt. false = sie ließ sich nicht verlängern. */
export const freshMember = async (): Promise<boolean> => { const own = programAccount(); if (own) return own.fresh(); const t = memberTokens(); return !!t && (Date.now() < (t.accessToken?.expiresAt ?? 0) * 1000 - 60000 || renewMember()); };
/** Verlängert eine abgelaufene Anmeldung. Klappt das nicht, bleibt alles, wie es ist. */
export async function renewMember(): Promise<boolean> {
  const own = programAccount(); if (own) return own.fresh();
  try {
    const c = document.cookie.split("; ").find((x) => x.startsWith(`${COOKIE}=`)), d = c ? JSON.parse(decodeURIComponent(c.slice(COOKIE.length + 1))) : null, t = d?.tokens?.refreshToken;
    if (t?.role !== "member" || typeof d.clientId !== "string") return false;
    client ||= d.clientId; await token({ refresh_token: t.value, grantType: "refresh_token" }, "member"); return true;
  } catch { return false; }
}
const PATH = "/ecom/v2/carts/current";
async function current(): Promise<Cart | null> {
  try { return read(await call("GET", PATH)); } catch (e) { if ((e as { status?: number }).status === 404) return null; throw e; }
}

/**
 * Was muss sich im Korb ändern? `mine` ist, was dieser Plan beim letzten Mal hineingelegt hat. Alles andere im Korb
 * gehört dem Kunden und bleibt unangetastet; hat er selbst etwas verringert, wird nur der Rest ersetzt.
 */
export function changes(lines: CartLine[], mine: Wanted, want: Wanted): { add: [string, number][]; set: { id: string; quantity: number }[]; drop: string[] } {
  const out = { add: [] as [string, number][], set: [] as { id: string; quantity: number }[], drop: [] as string[] };
  for (const key of new Set([...Object.keys(mine), ...Object.keys(want)])) {
    const line = lines.find((l) => l.key === key), have = line?.quantity ?? 0, target = have - Math.min(mine[key] ?? 0, have) + (want[key] ?? 0);
    if (target === have) continue;
    if (!line) out.add.push([key, target]); else if (target > 0) out.set.push({ id: line.id, quantity: target }); else out.drop.push(line.id);
  }
  return out;
}

export interface Put { cart: Cart | null; /** liegt jetzt aus diesem Plan im Korb */ mine: Wanted; /** Artikel, die der Shop nicht angenommen hat */ failed: string[] }
export async function putInCart(shopClient: string, last: { cart: string; items: Wanted } | null, want: Wanted): Promise<Put> {
  client = shopClient;
  let cart = await current();
  const mine = cart && last?.cart === cart.id ? last.items : {}, todo = changes(cart?.lines ?? [], mine, want), failed: string[] = [];
  const add = async (l: [string, number][]) => read(await call("POST", `${PATH}/add-line-items`, { catalogItems: l.map(([key, quantity]) => { const [catalogItemId, variantId] = key.split("|"); return { catalogReference: { catalogItemId, appId: STORES, options: { variantId } }, quantity }; }) }));
  if (todo.drop.length) cart = read(await call("POST", `${PATH}/remove-line-items`, { lineItemIds: todo.drop })) ?? cart;
  if (todo.set.length) cart = read(await call("POST", `${PATH}/update-line-items`, { lineItems: todo.set.map((l) => ({ lineItemId: l.id, quantity: { newQuantity: l.quantity } })) })) ?? cart;
  if (todo.add.length) {
    try { cart = await add(todo.add) ?? cart; }
    catch {
      // Einer davon geht nicht: einzeln hineinlegen, damit der Rest trotzdem ankommt
      for (const one of todo.add) try { cart = await add([one]) ?? cart; } catch { failed.push(one[0]); }
    }
  }
  // Der Shop kann eine Menge stillschweigend kürzen oder weglassen, deshalb zählt nur, was wirklich im Korb liegt
  const now: Wanted = {};
  for (const [key, n] of Object.entries(want)) { const have = cart?.lines.find((l) => l.key === key)?.quantity ?? 0; if (have) now[key] = Math.min(n, have); if (have < n && !failed.includes(key)) failed.push(key); }
  return { cart, mine: now, failed };
}
