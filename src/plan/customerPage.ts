/**
 * Kundenübersicht: was der Kunde auf seiner Seite sieht (Plan, 3D, Stand der Arbeiten, offene Punkte),
 * und der feste Link dazu. Der Inhalt wird auf diesem Gerät verschlüsselt, der Schlüssel steht nur im Link.
 * Aktualisieren kann nur, wer den Betriebs-Code (`secret`) hat; er steht in der Projektdatei, wird aber weder
 * in Räume noch in geteilte Pläne übernommen.
 */
import { LIVE } from "../live/config";
import { importKey, open, randomCode, seal, sha256hex, type Enc } from "../live/crypto";
import { newId, type PlanProject } from "./model";
import { signed } from "../klima/protocol";

export interface CustomerAsk { id: string; text: string; done: boolean }
export interface CustomerShow { background: boolean; steps: boolean; dates: boolean; protocols: boolean; /** Hinweise mit Pfeil in der 3D-Ansicht */ notes: boolean }
export interface CustomerLink { id: string; key: string; secret: string; /** letzte Aktualisierung (ISO) */ at: string; /** Projektname beim Erstellen */ name: string }
export interface CustomerPage { asks: CustomerAsk[]; show: CustomerShow; contact: string; link: CustomerLink | null }

export const emptyCustomer = (): CustomerPage => ({ asks: [], show: { background: true, steps: true, dates: true, protocols: true, notes: true }, contact: "", link: null });
export const customerOf = (p: PlanProject): CustomerPage => p.customer ?? emptyCustomer();
export const makeAsk = (text: string): CustomerAsk => ({ id: newId("aq"), text, done: false });

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const ID = /^[A-Za-z0-9]{10,24}$/, CODE = /^[A-Za-z0-9_-]{16,64}$/;

/** undefined, wenn nichts eingetragen ist: dann steht auch nichts in der Datei */
export function parseCustomer(v: unknown): CustomerPage | undefined {
  if (!isObj(v)) return undefined;
  const base = emptyCustomer(), s = isObj(v.show) ? v.show : {}, l = isObj(v.link) ? v.link : {};
  const asks = Array.isArray(v.asks) ? v.asks.slice(0, 200).filter(isObj).map((a, i) => ({ id: str(a.id, 80) || `aq-${i}`, text: str(a.text, 500), done: a.done === true })) : [];
  const show = Object.fromEntries(Object.keys(base.show).map((k) => [k, s[k] !== false])) as unknown as CustomerShow;
  const link = ID.test(str(l.id, 80)) && CODE.test(str(l.key, 80)) && CODE.test(str(l.secret, 80)) ? { id: str(l.id, 80), key: str(l.key, 80), secret: str(l.secret, 80), at: str(l.at, 40), name: str(l.name, 200) } : null;
  // Seite schon online, bevor es die Auswahl gab: Hinweise erst zeigen, wenn man es selbst anhakt
  if (link && s.notes === undefined) show.notes = false;
  const out: CustomerPage = { asks, show, contact: str(v.contact, 200), link };
  return JSON.stringify(out) === JSON.stringify(base) ? undefined : out;
}

/** Projekt zum Weitergeben: ohne den Link des eigenen Kunden und ohne die Zuordnung in der Betriebs-App */
export function withoutLink(p: PlanProject): PlanProject {
  const { appPlan, cartFill, ...rest } = p, q: PlanProject = appPlan || cartFill ? rest : p;
  return q.customer?.link ? { ...q, customer: { ...q.customer, link: null } } : q;
}

/** Was auf der Kundenseite steht. Nie dabei: Personal, Notizen, Bauteile der Schritte, Messwerte der Protokolle. */
export interface Overview {
  steps: { title: string; start: string; end: string; done: boolean }[];
  asks: { text: string; done: boolean }[];
  protocols: { title: string; date: string; tech: boolean; customer: boolean }[];
}
export function buildOverview(p: PlanProject): Overview {
  const c = customerOf(p);
  return {
    steps: c.show.steps ? p.assembly.steps.filter((s) => s.title.trim()).map((s) => ({ title: s.title, start: c.show.dates ? s.start : "", end: c.show.dates ? s.end : "", done: s.done })) : [],
    asks: c.asks.filter((a) => a.text.trim()).map((a) => ({ text: a.text, done: a.done })),
    protocols: c.show.protocols ? (p.protocols ?? []).map((x) => ({ title: x.title, date: signed(x) ? (x.signCustomer ?? x.signTech)!.date : "", tech: !!x.signTech, customer: !!x.signCustomer })) : [],
  };
}
/** Übersicht aus einem Link prüfen (alles ist Text von außen) */
export function parseOverview(v: unknown): Overview | null {
  if (!isObj(v)) return null;
  const list = (x: unknown) => (Array.isArray(x) ? x.slice(0, 500).filter(isObj) : []);
  const date = (x: unknown) => (typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : "");
  return {
    steps: list(v.steps).map((s) => ({ title: str(s.title, 200), start: date(s.start), end: date(s.end), done: s.done === true })),
    asks: list(v.asks).map((a) => ({ text: str(a.text, 500), done: a.done === true })),
    protocols: list(v.protocols).map((a) => ({ title: str(a.title, 200), date: date(a.date), tech: a.tech === true, customer: a.customer === true })),
  };
}

/* ---------- fester Link ---------- */
export const pageHash = (l: { id: string; key: string }): string => `#v=${l.id}.${l.key}`;
export function pageFromHash(hash: string): { id: string; key: string } | null {
  const m = /^#v=([A-Za-z0-9]{10,24})\.([A-Za-z0-9_-]{16,64})$/.exec(hash);
  return m ? { id: m[1], key: m[2] } : null;
}
export class PageError extends Error { constructor(readonly status: number) { super(status === 410 ? "off" : status === 404 ? "gone" : status === 413 ? "zu groß" : `Server antwortet mit ${status}`); } }
async function call(path: string, body?: unknown, f: typeof fetch = fetch): Promise<Record<string, unknown>> {
  const r = await f(`${LIVE.api}/v${path}`, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new PageError(r.status);
  return await r.json() as Record<string, unknown>;
}
export async function createPage(payload: unknown, name: string, f?: typeof fetch): Promise<CustomerLink> {
  const key = randomCode(), secret = randomCode(24);
  const r = await call("", { secret: await sha256hex(secret), page: await seal(await importKey(key), payload) }, f);
  return { id: String(r.id), key, secret, at: new Date(Number(r.at)).toISOString(), name };
}
export async function updatePage(l: CustomerLink, payload: unknown, f?: typeof fetch): Promise<CustomerLink> {
  const r = await call(`/${l.id}`, { secret: l.secret, page: await seal(await importKey(l.key), payload) }, f);
  return { ...l, at: new Date(Number(r.at)).toISOString() };
}
export async function closePage(l: CustomerLink, f?: typeof fetch): Promise<void> { await call(`/${l.id}/off`, { secret: l.secret }, f); }
/** Inhalt holen; `known` = Stand, der schon gezeigt wird (dann null, wenn sich nichts geändert hat) */
export async function loadPage(l: { id: string; key: string }, known = 0, f?: typeof fetch): Promise<{ at: number; payload: unknown } | null> {
  const r = await call(`/${l.id}${known ? `?at=${known}` : ""}`, undefined, f);
  return r.same ? null : { at: Number(r.at), payload: await open(await importKey(l.key), r.page as Enc) };
}
