/**
 * Mindmaps und Besprechungen im Konto von „Mein Betrieb“ (Wunsch des Betreibers, 25.12.2026): dieselben hier, in der
 * Betriebs-App und auf der Kontoseite vom Shop.
 *
 * - Es wird nichts hochgeladen, bevor jemand auf diesem Gerät zugestimmt hat. Danach geht alles von selbst.
 * - Unter www.shop-bkb.de/cad gilt die Anmeldung vom Shop. Im Windows-Programm und unter der alten Adresse verbindet ein
 *   Code aus „Mein Betrieb“ das Gerät; dafür bekommt es einen eigenen Schlüssel, den man in der App wieder trennen kann.
 */
import { partner } from "./partner/config";
import { memberHere, programAccount, renewMember } from "./shop/cart";

export interface AccountItem { id: string; art: Area; name: string; am: string; team: boolean; mein: boolean; room?: string; leit?: string }
/** Zugestimmt wird je Bereich: Wer seine Mindmap ins Konto legt, hat nicht zu seinen Besprechungen ja gesagt. */
export type Area = "mindmap" | "besprechung";
/** `stand`: je Eintrag der Stand, der zuletzt auf beiden Seiten gleich war (Zeit im Konto, Prüfsumme hier); `haken`: bis wohin abgehakte Aufgaben übernommen sind */
export interface AccountMemory { an: Record<Area, boolean>; wem: string; aktiv: string; stand: Record<string, { am: string; sum: string; zusatz?: string; haken?: string; v?: number }>; raeume: string[] }
export class Refused extends Error {}
/** Hier gibt es kein Konto (mehr): abgemeldet, getrennt oder die App ist nicht freigeschaltet */
export class NoAccount extends Error { constructor(readonly state = "") { super(state); } }

const K = "bkbcadx-konto-v1", KEY = "bkbcadx-konto-schluessel", SHOP = "https://www.shop-bkb.de";
/** Hier gilt die Anmeldung vom Shop: unter seiner Adresse oder im Windows-Programm, sobald man dort angemeldet ist */
const inShop = () => /(^|\.)shop-bkb\.de$/.test(location.hostname) || !!programAccount()?.key();
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
/** Letzter gemeinsamer Stand der offenen Mindmap, zum Zusammenführen. Darin steht die ganze Mindmap, deshalb geht er mit dem Abschalten und beim Wechsel des Kontos weg. */
export const BASE = "bkbcadx-konto-basis";
const dropBase = (): void => { try { localStorage.removeItem(BASE); } catch { /* egal */ } };
export function memory(): AccountMemory {
  try { const m = JSON.parse(get(K) ?? "null") as AccountMemory | null; if (m && typeof m.wem === "string" && typeof m.an === "object" && m.stand && Array.isArray(m.raeume)) return m; } catch { /* defekt: neu beginnen */ }
  return { an: { mindmap: false, besprechung: false }, wem: "", aktiv: "", stand: {}, raeume: [] };
}
export function remember(change: (m: AccountMemory) => void): AccountMemory {
  const m = memory(); change(m);
  const old = Object.keys(m.stand); for (const id of old.slice(0, Math.max(0, old.length - 300))) if (id !== m.aktiv) delete m.stand[id];
  try { localStorage.setItem(K, JSON.stringify(m)); } catch { /* privates Fenster: bleibt auf dem Gerät */ }
  return m;
}

/** Braucht dieses Gerät einen Code zum Verbinden? */
export const needsCode = (): boolean => !inShop() && !get(KEY) && !programAccount();
/** Im Windows-Programm zuerst mit dem Shop-Konto anmelden. false: abgebrochen */
export const signInProgram = async (): Promise<boolean> => { const p = programAccount(); return reachable() || !p || p.signIn(); };
/** Kann es hier ein Konto geben? Der Knopf erscheint sonst gar nicht. */
export const accountPossible = (): boolean => !partner() && (inShop() ? memberHere() : !!window.bkbDesktop || !!get(KEY));
/** Kommt dieses Gerät gerade an ein Konto heran? */
export const reachable = (): boolean => !partner() && (inShop() ? memberHere() : !!get(KEY));

async function ask(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const go = async () => {
    const key = inShop() ? null : get(KEY);
    const r = await fetch(`${inShop() ? "" : SHOP}/api/app-mappe`, { method: "POST", credentials: inShop() ? "same-origin" : "omit", headers: { "Content-Type": "application/json" }, body: JSON.stringify(key ? { ...body, schluessel: key } : body), signal: AbortSignal.timeout(30_000) });
    const d = await r.json().catch(() => ({})) as Record<string, unknown>;
    if (r.status === 409) throw new Refused(String(d.text ?? ""));
    if (!r.ok) throw new Error(`konto ${r.status}`);
    return d;
  };
  const d = await go();
  return d.stand === "anmelden" && inShop() && (await renewMember()) ? go() : d;
}
export async function account(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!reachable()) throw new NoAccount();
  // Meldet sich im selben Browser jemand anders an, darf sich nichts mischen: Der Shop sichert nur, wenn das Konto noch dasselbe ist.
  const d = await ask(body.art === "sichern" ? { ...body, wem: memory().wem } : body);
  if (d.stand === "getrennt") { try { localStorage.removeItem(KEY); } catch { /* egal */ } }
  if (d.stand !== "da") throw new NoAccount(String(d.stand ?? ""));
  return d;
}
/** Anmelden im Shop und danach hierher zurück. `state` ist die Antwort vom Shop, warum es gerade nicht geht. */
export async function signIn(state: string, target: string): Promise<void> {
  const own = programAccount(); if (own) { if (await own.signIn()) location.reload(); return; }
  // Anderswo abgemeldet, gesperrt oder noch nicht eingerichtet: Das klärt „Mein Betrieb“ selbst.
  if (state && state !== "anmelden") { location.href = "/app"; return; }
  await fetch("/api/app", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"art":"anmelden"}' }).catch(() => { /* dann fragt der Shop später noch einmal */ });
  // Lehnt Wix die alte Anmeldung ab, merkt sich der Shop das (web/wix.js) und lässt neu anmelden, statt sie weiterzuverwenden.
  location.href = `/api/auth/login?returnToUrl=${encodeURIComponent(target)}${get("bkb-neu-anmelden") === "1" ? "&prompt=login" : ""}`;
}
export const signInHere = (): boolean => inShop();
/** Anderen offenen Fenstern in diesem Browser sagen, dass sich im Konto etwas geändert hat (auch die App hört darauf). */
export const NEWS = "bkb-konto-neu";
export const tellOthers = (): void => { try { localStorage.setItem(NEWS, String(Date.now())); } catch { /* dann kommt es beim nächsten Nachsehen */ } };
/** Verbindet dieses Gerät mit dem Code aus „Mein Betrieb“. */
export async function pair(code: string): Promise<void> {
  const d = await ask({ art: "verbinden", code, geraet: window.bkbDesktop ? "bkbCAD X auf dem PC" : "bkbCAD X im Browser" });
  if (typeof d.schluessel !== "string") throw new Error("konto");
  localStorage.setItem(KEY, d.schluessel);
}
export interface AccountList { ich: string; firma: string; liste: AccountItem[] }
export const list = async (): Promise<AccountList> => await account({ art: "liste" }) as unknown as AccountList;
/** Zustimmung auf diesem Gerät für einen Bereich. Gehört das Gemerkte zu einem anderen Konto, beginnt es neu. */
export const agree = (who: string, area: Area) => remember((m) => { if (m.wem !== who) { dropBase(); m.aktiv = ""; m.stand = {}; m.raeume = []; m.an = { mindmap: false, besprechung: false }; } m.an[area] = true; m.wem = who; });
export const agreed = (area: Area): boolean => memory().an[area];
/** Jemand anders ist angemeldet: nichts mischen, beide Bereiche fragen neu. */
export const otherAccount = () => { dropBase(); return remember((m) => { m.an = { mindmap: false, besprechung: false }; }); };
/** Schaltet einen Bereich ab. Der Schlüssel vom Windows-Programm geht erst weg, wenn keiner mehr läuft. */
export async function stop(area: Area): Promise<void> {
  if (area === "mindmap") dropBase();
  const m = remember((n) => { n.an[area] = false; if (area === "mindmap") { n.aktiv = ""; n.stand = {}; } else n.raeume = []; });
  if (!m.an.mindmap && !m.an.besprechung && !inShop() && get(KEY)) { try { await account({ art: "trennen" }); } catch { /* der Schlüssel wird hier trotzdem vergessen */ } localStorage.removeItem(KEY); }
}
export const syncing = (area: Area): boolean => reachable() && agreed(area);
/** Text für den Nutzer, nie eine technische Meldung */
export const reason = (e: unknown): string => e instanceof Refused && e.message ? e.message : e instanceof NoAccount ? "Dieses Gerät ist nicht mehr mit deinem Konto verbunden. Bitte melde dich neu an." : "Das Konto ist gerade nicht erreichbar. Hier geht nichts verloren, es wird später gesichert.";

/** Für eine Besprechung ist die Kennung immer gleich, egal welches Gerät sie einträgt. */
export async function idForRoom(room: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`besprechung:${room}`))), x = Array.from(d.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
export const when = (iso: string): string => new Date(iso).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
