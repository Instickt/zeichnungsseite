/**
 * Verbindung zum Server der Lieferanten (server/lieferant/worker.js). VITE_PARTNER_URL="" (leer) = nur die Vorschau im Browser,
 * so läuft auch der Entwicklungsserver.
 * Die Ansicht eines Kunden bleibt auf seinem Gerät gemerkt, damit er auch ohne Netz weiterzeichnen kann.
 */
import type { Supplier } from "./config";
import type { LogEntry } from "./contract";
import type { Eigen } from "../konfig/eigen";
import type { Einzeln, KonfState } from "./konf";
import type { Offer } from "./plans";
import type { Pause } from "./pause";
import type { Wish } from "./wish";

export const API = ((import.meta.env.VITE_PARTNER_URL as string | undefined) ?? (import.meta.env.PROD ? "https://leitungsplan.marcel-baumann1.workers.dev" : "")).replace(/\/$/, "");
/** Auf shop-bkb.de verwalten Betreiber und Lieferanten; ihre Kunden sollen den Shop aber nicht in der Adresse sehen. */
export const linkBase = (host: string): string => (/(^|\.)shop-bkb\.de$/.test(host) ? "https://instickt.github.io/zeichnungsseite/planung.html?k=" : "");
/** Anfang der Kundenlinks; ohne Angabe diese Seite selbst */
const LINK = (import.meta.env.VITE_PARTNER_LINK as string | undefined) ?? linkBase(typeof location === "undefined" ? "" : location.hostname);
export const linkFor = (code: string): string => (LINK ? LINK + code : new URL(`planung.html?k=${code}`, location.href).href);

/** Link der Konfiguratoren, auf Wunsch gleich mit einem bestimmten */
export const konfLink = (code: string, one = ""): string => { const u = new URL(linkFor(""), location.href); return `${u.origin}${u.pathname.replace(/planung\.html$/, "konfigurator.html")}?f=${code}${one ? `&w=${one}` : ""}`; };

const KEEP = 14 * 86_400_000, slot = (code: string) => `bkbcadx.partner.k.${code}`;
interface Kept { at: number; rev: number; supplier: Supplier; /** Vertrag gekündigt: bis dahin ist der Link offen */ bis?: number }
export function kept(code: string): Kept | null {
  try { const k = JSON.parse(localStorage.getItem(slot(code)) ?? "null") as Kept | null; return k?.supplier?.clients?.length && Date.now() - k.at < KEEP ? k : null; } catch { return null; }
}
export const forget = (code: string): void => { try { localStorage.removeItem(slot(code)); } catch { /* egal */ } };
export const keepView = (code: string, supplier: Supplier, rev = 0, bis = 0): void => { try { localStorage.setItem(slot(code), JSON.stringify({ at: Date.now(), rev, supplier, ...(bis ? { bis } : {}) } satisfies Kept)); } catch { /* voll oder gesperrt */ } };
/** Kontakt des Lieferanten, wenn die letzte Antwort „pause“ war */
export let paused: Pause | null = null;
/** „ok“ = Ansicht liegt bereit, „neu“ = sie hat sich geändert, „zu“ = Link gilt nicht, „pause“ = Link stimmt, der Vertrag des Lieferanten ruht, „spaeter“ = zu viele Versuche, „netz“ = nicht erreichbar */
export async function fetchView(code: string): Promise<"ok" | "neu" | "zu" | "pause" | "spaeter" | "netz"> {
  try {
    const r = await fetch(`${API}/k/${code}`, { signal: AbortSignal.timeout(15_000) });
    if (r.status === 404) { forget(code); paused = ((await r.json().catch(() => ({}))) as { pause?: Pause }).pause ?? null; return paused ? "pause" : "zu"; }
    if (r.status === 429) return "spaeter";
    if (!r.ok) return "netz";
    const d = (await r.json()) as { rev: number; supplier: Supplier; bis?: number }, before = kept(code);
    keepView(code, d.supplier, d.rev, d.bis);
    return !before || JSON.stringify(before.supplier) !== JSON.stringify(d.supplier) ? "neu" : "ok";
  } catch { return "netz"; }
}

export interface Account { supplier: Supplier; rev: number; stand: string; until: number; cent: number; from: number; months: { id: string; cent: number; paid: boolean; year?: boolean }[]; wishes: Wish[]; /** Bestellungen und Kündigungen, Neuestes oben */ log: LogEntry[]; /** Vertrag läuft (auch bei gesperrtem Konto kündbar) */ running: boolean; /** was sich bestellen lässt */ offers: Offer[]; /** so viele Kunden sind enthalten, 0 = beliebig viele */ limit: number; /** Zeitraum und Stufe des letzten Vertrags */ last?: Term; /** davor, wenn der Wechsel noch bevorsteht */ prev?: Term; /** Konfiguratoren: Test und Verträge */ konf?: KonfState; /** im Auftrag dieses Lieferanten gebaut */ eigen: Eigen[] }
export interface Term { from: number; end?: number; cent: number; max?: number; year?: boolean }
const KEY = "bkbcadx.partner.konto";
export const accountKey = (): string => { try { return sessionStorage.getItem(KEY) ?? ""; } catch { return ""; } };
export const setAccountKey = (k: string): void => { try { if (k) sessionStorage.setItem(KEY, k); else sessionStorage.removeItem(KEY); } catch { /* egal */ } };
async function call(init: RequestInit = {}, path = "/konto"): Promise<Response> {
  try { return await fetch(`${API}${path}`, { ...init, headers: { Authorization: `Bearer ${accountKey()}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(30_000) }); }
  catch { throw new Error("Der Server ist gerade nicht erreichbar."); }
}
export async function openAccount(): Promise<Account | null> {
  const r = await call(); if (r.status === 401) return null;
  if (!r.ok) throw new Error(r.status === 429 ? "Zu viele Versuche. Bitte in 15 Minuten noch einmal." : "Der Server ist gerade nicht erreichbar.");
  const d = (await r.json()) as { meta: Meta; supplier: Supplier; cent: number; months: Account["months"]; wishes?: Wish[]; offers?: Offer[]; limit?: number; konf?: KonfState; eigen?: Eigen[] };
  return { supplier: d.supplier, rev: d.meta.rev, cent: d.cent, months: d.months, wishes: d.wishes ?? [], offers: d.offers ?? [], limit: d.limit ?? 0, konf: d.konf, eigen: d.eigen ?? [], ...contract(d.meta) };
}
interface Meta { rev: number; stand: string; until: number; contracts?: Term[]; log?: LogEntry[] }
const contract = (m: Meta) => ({ stand: m.stand, until: m.until, from: m.contracts?.at(-1)?.from ?? 0, last: m.contracts?.at(-1), prev: m.contracts?.at(-2), running: !!m.contracts?.length && (!m.contracts.at(-1)!.end || Date.now() < m.contracts.at(-1)!.from), log: m.log ?? [] });
/** Abo bestellen (offer = null: Kündigung zurücknehmen); der Server nimmt nur den Preis an, der hier angezeigt wurde */
export const orderPlan = (a: Account, offer: Offer | null): Promise<void> => change(a, "/konto/abo", offer ? { cent: offer.cent, plan: offer.id } : { cent: a.last?.cent ?? 0 });
export const cancelPlan = (a: Account): Promise<void> => change(a, "/konto/kuendigen", {});
/** Konfiguratoren testen (alle zusammen); bestellen oder kündigen immer einen, zum angezeigten Preis */
export const konfPlan = (a: Account, tu: "test" | "abo" | "kuendigen", was = "", e?: Einzeln): Promise<void> => change(a, "/konto/konf", { tu, ...(was ? { was } : {}), ...(e ? { cent: e.cent, einmal: e.einmal } : {}) });
async function change(a: Account, path: string, body: object): Promise<void> {
  const r = await call({ method: "POST", body: JSON.stringify(body) }, path);
  if (!r.ok) throw new Error(r.status === 409 ? "Dein Vertrag hat sich geändert. Bitte die Seite neu laden." : r.status === 401 ? "Bitte melde dich neu an." : "Das hat nicht geklappt. Bitte versuch es noch einmal.");
  // Grenze, Monate und Preise gleich mit auffrischen; klappt das nicht, gilt trotzdem die Antwort von eben
  const meta = ((await r.json()) as { meta: Meta }).meta, next = await openAccount().catch(() => null);
  if (next) { const { supplier: _s, rev: _r, ...rest } = next; Object.assign(a, rest); } else Object.assign(a, contract(meta));
}
/** Angebot für einen eigenen Konfigurator annehmen, zum angezeigten Preis */
export const acceptOffer = (a: Account, w: Wish): Promise<void> => change(a, "/konto/auftrag", { wish: w.id, cent: w.cent });
/** Wunsch oder Feedback an den Betreiber schicken */
export async function sendWish(a: Account, kind: string, text: string): Promise<void> {
  const r = await call({ method: "POST", body: JSON.stringify({ kind, text }) }, "/konto/wunsch");
  if (!r.ok) throw new Error(r.status === 429 ? "Heute sind schon viele Nachrichten angekommen. Bitte versuch es morgen wieder." : r.status === 401 ? "Bitte melde dich neu an." : "Das hat nicht geklappt. Bitte versuch es noch einmal.");
  a.wishes = ((await r.json()) as { wishes: Wish[] }).wishes;
}
/** Adresse des Shop-Kontos, über das sich der Lieferant anmeldet */
export const SHOP = (import.meta.env.VITE_PARTNER_SHOP as string | undefined) ?? "";
/** Der Shop schickt einen Einmal-Code hinter dem # mit; er verschwindet sofort aus der Adresse */
export async function enterFromShop(): Promise<void> {
  const code = /^#eintritt=([A-Za-z0-9]{32})$/.exec(location.hash)?.[1]; if (!code) return;
  history.replaceState(null, "", location.pathname + location.search); setAccountKey("");
  const r = await call({ method: "POST", body: JSON.stringify({ code }) }, "/eintritt");
  if (!r.ok) throw new Error("Diese Anmeldung ist abgelaufen. Bitte geh noch einmal über den Shop hinein.");
  setAccountKey(((await r.json()) as { session: string }).session);
}
export async function leave(): Promise<void> { try { await call({ method: "POST" }, "/abmelden"); } catch { /* läuft von allein ab */ } setAccountKey(""); }
/** speichert nacheinander; ist woanders neuer gespeichert, wird nichts überschrieben */
export function saver(a: Account): { save(): Promise<void>; idle(): Promise<void> } {
  let line: Promise<void> = Promise.resolve(), waiting: Promise<void> | null = null;
  const push = async () => {
    const r = await call({ method: "PUT", body: JSON.stringify({ rev: a.rev, supplier: a.supplier }) });
    if (r.status === 409 && ((await r.json().catch(() => ({}))) as { error?: string }).error === "grenze") throw new Error("Nicht gespeichert: Dein Abo hat keinen Platz für noch einen Kunden.");
    if (r.status === 409) throw new Error("Nicht gespeichert: Das Konto wurde inzwischen woanders geändert. Bitte die Seite neu laden.");
    if (r.status === 401) throw new Error("Nicht gespeichert: Bitte melde dich neu an.");
    if (!r.ok) throw new Error("Nicht gespeichert. Bitte versuch es noch einmal.");
    a.rev = ((await r.json()) as { meta: { rev: number } }).meta.rev;
  };
  return {
    save() { waiting ??= (line = line.catch(() => undefined).then(() => { waiting = null; return push(); })); return waiting; },
    idle: () => line,
  };
}
