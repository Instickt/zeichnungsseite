// Verbindung zu Wix mit Besucherrechten. Die Client-ID ist öffentlich und kein Geheimnis:
// sie erlaubt nur, was jeder Besucher des Shops ohnehin darf (Artikel lesen, eigener Warenkorb).
const API = 'https://www.wixapis.com', CLIENT = '7c46d07a-ad12-48b6-b502-f9a3d625ddcc', STORES = '215238eb-22a5-4c36-9e7b-e7c08025e04e', KEY = 'bkb-shop-besucher';
let tok = null, holt = null;
try { tok = JSON.parse(localStorage.getItem(KEY)); } catch { /* ohne Speicher gilt der Korb nur bis zum Neuladen */ }

async function hole(body, mitglied = false) {
  const r = await fetch(API + '/oauth2/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw Object.assign(new Error('token ' + r.status), { status: r.status });
  const d = await r.json();
  tok = { a: d.access_token, r: d.refresh_token, bis: Date.now() + (d.expires_in - 120) * 1000, m: mitglied };
  try { localStorage.setItem(KEY, JSON.stringify(tok)); } catch { /* siehe oben */ }
}
const neu = () => hole({ clientId: CLIENT, grantType: 'anonymous' });
// Nur wenn Wix die Verlängerung ablehnt, beginnt ein neuer Besuch. Bei Netzfehlern bleibt der Korb erhalten.
const erneuern = () => holt ??= (tok?.r ? hole({ refresh_token: tok.r, grantType: 'refresh_token' }, tok.m).catch(e => { if (e.status >= 400 && e.status < 500 && e.status !== 429) return neu(); throw e; }) : neu()).finally(() => { holt = null; });

async function ruf(method, pfad, body, nochmal = true) {
  if (!tok || Date.now() > tok.bis) await erneuern();
  const r = await fetch(API + pfad, { method, headers: { 'Content-Type': 'application/json', Authorization: tok.a }, body: body && JSON.stringify(body) });
  if (r.status === 401 && nochmal) { tok.bis = 0; return ruf(method, pfad, body, false); }
  if (!r.ok) throw Object.assign(new Error(pfad + ' ' + r.status), { status: r.status, text: await r.text().catch(() => '') });
  return r.json();
}

/** Aktuelle Ab-Preise und Verfügbarkeit für höchstens 100 Artikel. */
export async function preise(ids) {
  const d = await ruf('POST', '/stores/v3/products/query', { fields: ['CURRENCY'], query: { filter: { id: { $in: ids.slice(0, 100) } }, cursorPaging: { limit: 100 } } });
  return d.products.map(p => ({ id: p.id, min: +p.actualPriceRange.minValue.amount, max: +p.actualPriceRange.maxValue.amount, da: p.inventory.availabilityStatus !== 'OUT_OF_STOCK' }));
}
export async function artikel(id) {
  const [p, v] = await Promise.all([
    ruf('POST', '/stores/v3/products/query', { fields: ['PLAIN_DESCRIPTION', 'CURRENCY'], query: { filter: { id: { $in: [id] } }, cursorPaging: { limit: 1 } } }),
    ruf('POST', '/stores/v3/products/query-variants', { fields: ['CURRENCY'], query: { filter: { 'productData.productId': id }, cursorPaging: { limit: 1000 } } }),
  ]);
  return { text: p.products[0]?.plainDescription || '', weg: !p.products.length, v: new Map(v.variants.filter(x => x.visible).map(x => [x.variantId || x.id, { preis: +x.price.actualPrice.amount, da: x.inventoryStatus.inStock }])) };
}
const k = d => d.cart || null;
export const korb = async () => k(await ruf('GET', '/ecom/v2/carts/current'));
export const hinein = async (catalogItemId, variantId, quantity) => k(await ruf('POST', '/ecom/v2/carts/current/add-line-items', { catalogItems: [{ catalogReference: { catalogItemId, appId: STORES, options: { variantId } }, quantity }] }));
export const menge = async (lineItemId, newQuantity) => k(await ruf('POST', '/ecom/v2/carts/current/update-line-items', { lineItems: [{ lineItemId, quantity: { newQuantity } }] }));
export const heraus = async ids => k(await ruf('POST', '/ecom/v2/carts/current/remove-line-items', { lineItemIds: ids }));
/** Adresse der Wix-Kasse. Erst dort gibt der Kunde Adresse und Zahlung ein. */
export const kasse = async (checkoutId, zurueck) => (await ruf('POST', '/_api/redirects-api/v1/redirect-session', { ecomCheckout: { checkoutId }, callbacks: { postFlowUrl: zurueck } })).redirectSession.fullUrl;

/* Kundenkonto: Anmelden, Registrieren und Passwort laufen auf der Anmeldeseite von Wix. Diese Seite sieht nie ein Passwort. */
const ANM = 'bkb-shop-anmeldung', b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const zufall = () => b64(crypto.getRandomValues(new Uint8Array(32)));
export const angemeldet = () => !!tok?.m;
export async function anmeldeseite(redirectUri, posten) {
  const codeVerifier = zufall(), state = zufall(), codeChallenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier)));
  const d = await ruf('POST', '/_api/redirects-api/v1/redirect-session', { auth: { authRequest: { redirectUri, clientId: CLIENT, codeChallenge, codeChallengeMethod: 'S256', responseMode: 'fragment', responseType: 'code', scope: 'offline_access', state } }, preferences: { additionalQueryParameters: { lang: 'de' } } });
  sessionStorage.setItem(ANM, JSON.stringify({ codeVerifier, state, redirectUri, posten }));
  return d.redirectSession.fullUrl;
}
/** Rückkehr von der Anmeldeseite. Gibt die Warenkorbposten zurück, die vor dem Anmelden drin lagen. */
export async function rueckkehr(fragment) {
  const f = new URLSearchParams(fragment), a = JSON.parse(sessionStorage.getItem(ANM) || 'null'); sessionStorage.removeItem(ANM);
  if (!a || !f.get('code') || f.get('state') !== a.state) throw new Error('Anmeldung nicht gültig');
  await hole({ clientId: CLIENT, grantType: 'authorization_code', redirectUri: a.redirectUri, code: f.get('code'), codeVerifier: a.codeVerifier }, true);
  return a.posten || [];
}
export async function abmeldeseite(postFlowUrl) {
  const d = await ruf('POST', '/_api/redirects-api/v1/redirect-session', { logout: { clientId: CLIENT }, callbacks: { postFlowUrl } });
  tok = null; try { localStorage.removeItem(KEY); } catch { /* nichts gespeichert */ }
  return d.redirectSession.fullUrl;
}
/** Leitungsplaner für Lieferanten. Solange keine Adresse eingetragen ist, zeigt der Shop davon nichts. */
const LIEFERANT = { api: '', seite: '' };
export const lieferantAn = () => !!LIEFERANT.api;
/** Öffnet das Lieferanten-Konto des angemeldeten Kunden. Gibt „kein Konto“ zurück, wenn es noch keins gibt. */
export async function lieferant(weg = 'anmelden', angaben = {}) {
  if (!tok || Date.now() > tok.bis) await erneuern();
  const r = await fetch(LIEFERANT.api + '/shop/' + weg, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...angaben, token: tok.a }) });
  const d = await r.json().catch(() => ({})); if (!r.ok) return d.error || 'Fehler';
  location.href = LIEFERANT.seite + '#eintritt=' + d.code; return '';
}
export async function konto() {
  const [m, o] = await Promise.all([ruf('GET', '/members/v1/members/my?fieldsets=FULL'), ruf('POST', '/ecom/v1/orders/search', { search: { cursorPaging: { limit: 20 }, sort: [{ fieldName: 'createdDate', order: 'DESC' }] } })]);
  return { name: m.member?.contact?.firstName || m.member?.profile?.nickname || '', mail: m.member?.loginEmail || '', orders: o.orders || [] };
}
