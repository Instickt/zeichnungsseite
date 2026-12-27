/**
 * Verbindung zur Betriebs-App des Shops (Wunsch des Betreibers, 25.12.2026): Angebote, Rechnungen, Firmendaten und EÜR
 * liegen dann im Konto des Betriebs und erscheinen auf jedem Gerät und in der App.
 *
 * - Unter www.shop-bkb.de/cad gilt die Anmeldung vom Shop, im Windows-Programm meldet man sich mit demselben Konto an.
 *   Überall sonst bleibt alles wie bisher auf dem Gerät.
 * - Es wird nichts hochgeladen, bevor jemand „Verbinden“ angetippt hat.
 * - Je Papier wird gemerkt, welcher Stand zuletzt auf beiden Seiten gleich war. Geändert wird nur, was seitdem anders ist.
 *   Fehlt hier etwas, ohne dass es gelöscht wurde (z. B. Browserdaten weg), kommt es aus dem Konto zurück.
 */
import { loadCompany, loadDocs, saveCompany, saveDocs, type Company, type SalesDoc } from "./sales";
import { loadEuer, saveEuer, type EuerEntry } from "./euer";
import { syncKits } from "./kits";
import { syncOwn } from "./ownPrices";
import { partner } from "../partner/config";
import { mayPaper, readRights, setRights } from "./appRights";
import { memberHere, programAccount, renewMember } from "../shop/cart";

type Kind = "firma" | "euer" | "angebot" | "rechnung" | "eintrag";
interface Item { id: string; art: Kind; daten: unknown }
interface Remote extends Item { am: string }
export interface AppCustomer { id: string; name: string; strasse: string; plz: string; ort: string }
interface Answer { stand?: string; konto: string; papiere: Remote[]; app: EuerEntry[]; kunden: AppCustomer[]; firma: Partial<Company> | null; darf?: unknown; positionen?: unknown; positionenAm?: unknown; positionenGepflegt?: unknown; belege?: unknown; bausaetze?: unknown }
/** Angebot oder Rechnung, in der App geschrieben: hier nur zum Ansehen */
export interface AppPaper { id: string; art: string; nr: string; name: string; titel: string; tag: string; summe: number; stand: string; /** Weg in die App */ ziel: string }
export const readPapers = (v: unknown): AppPaper[] => (Array.isArray(v) ? (v as Partial<AppPaper>[]).filter((x) => typeof x?.id === "string" && typeof x.summe === "number" && /^\/app#[\w/-]*$/.test(x.ziel ?? "")).map((x) => ({ id: x.id!, art: String(x.art ?? ""), nr: String(x.nr ?? ""), name: String(x.name ?? ""), titel: String(x.titel ?? ""), tag: String(x.tag ?? ""), summe: x.summe!, stand: String(x.stand ?? ""), ziel: x.ziel! })) : []);
/** Zuletzt gleicher Stand je Papier: Zeit im Konto und Prüfsumme hier */
interface Memory { konto: string; stand: Record<string, { am: string; sum: string }>; weg: string[] }

const K = "bkbcadx-betriebsapp-v1", COMPANY_ID = "firma-1", EUER_ID = "euer-1", BATCH = 40, MAX = 440_000;

/** Prüfsumme, unabhängig von der Reihenfolge der Felder */
export function checksum(v: unknown): string {
  const sorted = (x: unknown): unknown => Array.isArray(x) ? x.map(sorted) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).filter(([, y]) => y !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, y]) => [k, sorted(y)])) : x;
  const s = JSON.stringify(sorted(v));
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}${s.length.toString(36)}`;
}

/** Alles, was auf diesem Gerät liegt */
export function collect(s: Storage): Item[] {
  const c = loadCompany(s), e = loadEuer(2000, s);
  // ein sehr großes Logo bleibt auf dem Gerät, der Rest der Firmendaten geht trotzdem mit
  const firm = c.logo.length > MAX - 20_000 ? { ...c, logo: "", logoFormat: "" } : c;
  return [
    ...(c.name.trim() || c.owner.trim() ? [{ id: COMPANY_ID, art: "firma" as const, daten: firm }] : []),
    ...(e.activity.trim() ? [{ id: EUER_ID, art: "euer" as const, daten: { activity: e.activity } }] : []),
    ...loadDocs(s).map((d) => ({ id: d.id, art: d.type, daten: d })),
    ...e.entries.map((x) => ({ id: x.id, art: "eintrag" as const, daten: x })),
  ];
}

export interface Plan { take: Remote[]; drop: string[]; push: { id: string; art?: Kind; daten: unknown }[]; same: Remote[] }
/** Vergleicht Gerät und Konto. Reine Logik, damit sie sich prüfen lässt. */
export function compare(local: Item[], remote: Remote[], mem: Memory): Plan {
  const here = new Map(local.map((x) => [x.id, x])), there = new Map(remote.map((x) => [x.id, x])), gone = new Set(mem.weg), out: Plan = { take: [], drop: [], push: [], same: [] };
  for (const r of remote) {
    const l = here.get(r.id), m = mem.stand[r.id];
    if (!l) { if (gone.has(r.id)) out.push.push({ id: r.id, daten: null }); else out.take.push(r); continue; }
    const now = checksum(l.daten);
    if (now === checksum(r.daten)) out.same.push(r);
    else if (m && now !== m.sum) out.push.push(l); // hier geändert, die letzte Änderung am Gerät gilt
    else out.take.push(r); // im Konto geändert, oder zum ersten Mal verbunden: das Konto gilt
  }
  for (const l of local) {
    if (there.has(l.id)) continue;
    const m = mem.stand[l.id];
    if (m && checksum(l.daten) === m.sum) out.drop.push(l.id); else out.push.push(l);
  }
  return out;
}

/** Übernimmt Papiere aus dem Konto auf das Gerät. */
export function apply(take: Remote[], drop: string[], s: Storage): void {
  if (!take.length && !drop.length) return;
  const off = new Set(drop), put = <T extends { id: string }>(list: T[], got: T[]) => {
    const by = new Map(got.map((x) => [x.id, x])), kept = list.filter((x) => !off.has(x.id)).map((x) => { const n = by.get(x.id); by.delete(x.id); return n ?? x; });
    return [...kept, ...by.values()];
  };
  const fail = (e: string | null) => { if (e) throw new Error(e); };
  const docs = take.filter((x) => x.art === "angebot" || x.art === "rechnung").map((x) => x.daten as SalesDoc);
  fail(saveDocs(put(loadDocs(s), docs).sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number)), s));
  const e = loadEuer(new Date().getFullYear(), s), about = take.find((x) => x.art === "euer")?.daten as { activity?: string } | undefined;
  fail(saveEuer({ ...e, activity: about?.activity ?? e.activity, entries: put(e.entries, take.filter((x) => x.art === "eintrag").map((x) => x.daten as EuerEntry)) }, s));
  const firm = take.find((x) => x.art === "firma")?.daten as Company | undefined;
  if (firm) { const old = loadCompany(s); fail(saveCompany({ ...old, ...firm, ...(!firm.logo && old.logo ? { logo: old.logo, logoFormat: old.logoFormat, logoAspect: old.logoAspect } : {}) }, s)); }
}

export type AppState = "keine" | "bereit" | "laeuft" | "gespeichert" | "wartet" | "abgemeldet" | "fehler";
export interface AppSync {
  state(): AppState;
  /** Zeit der letzten Sicherung oder der Grund für „fehler“ */
  note(): string;
  connected(): boolean;
  customers(): AppCustomer[];
  /** bezahlte Rechnungen aus der App, nur zum Lesen */
  appEntries(): EuerEntry[];
  /** Angebote und Rechnungen aus der App, nur zum Ansehen */
  papers(): AppPaper[];
  /** beim Öffnen eines Fensters: vergleichen und beide Seiten angleichen */
  sync(): Promise<void>;
  connect(): Promise<void>;
  disconnect(): void;
  /** abgemeldet: Auf dem Gerät bleibt alles, wie es ist */
  left(): void;
  /** nach jeder Änderung auf dem Gerät */
  changed(): void;
  /** etwas wurde hier bewusst gelöscht */
  forget(id: string): void;
  /** `loaded`: auf dem Gerät liegen neue Daten aus dem Konto */
  onChange(f: (loaded: boolean) => void): void;
}

export class Refused extends Error {}
const place = (): boolean => (/(^|\.)shop-bkb\.de$/.test(location.hostname) || !!programAccount()) && !partner();
/** Gibt es die Betriebs-App hier überhaupt? Nur im Shop und im Windows-Programm, nur angemeldet, nie für Kunden eines Lieferanten. */
export const appHere = (): boolean => place() && memberHere();
/** Hier könnte man sich anmelden, ist es aber nicht */
export const maySignIn = (): boolean => place() && !memberHere();
/** Aufruf der Betriebs-App. Text für den Nutzer kommt als `Refused`. */
export async function askApp(query: string, body?: unknown): Promise<Record<string, unknown>> {
  const go = async () => {
    const r = await fetch(`/api/app${query}`, { signal: AbortSignal.timeout(60_000), ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
    const d = await r.json().catch(() => ({})) as Record<string, unknown>;
    if (r.status === 409) throw new Refused(String(d.text ?? ""));
    if (!r.ok && r.status !== 403) throw new Error(`app ${r.status}`);
    return r.ok ? d : { stand: "anmelden" };
  };
  const d = await go();
  // Die Anmeldung läuft nach einigen Stunden ab und lässt sich still verlängern
  return d.stand === "anmelden" && (await renewMember()) ? go() : d;
}

export function createAppSync(s: Storage = localStorage, on: () => boolean = appHere, delay = 1500): AppSync {
  let state: AppState = "keine", note = "", people: AppCustomer[] = [], paid: EuerEntry[] = [], papers: AppPaper[] = [], konto = "", job: Promise<void> | null = null, again = false, timer = 0;
  const listeners: ((loaded: boolean) => void)[] = [];
  const read = (): Memory | null => { try { const m = JSON.parse(s.getItem(K) ?? "null") as Memory | null; return m && typeof m.konto === "string" && m.stand && Array.isArray(m.weg) ? m : null; } catch { return null; } };
  const write = (m: Memory) => { try { s.setItem(K, JSON.stringify(m)); } catch { /* Speicher voll: beim nächsten Mal wird noch einmal verglichen */ } };
  const set = (x: AppState, n = "", loaded = false) => { state = x; note = n; for (const f of listeners) f(loaded); };
  const push = async (list: Plan["push"], m: Memory) => {
    for (let i = 0, n = 0; i < list.length; i += n) {
      n = 0; let size = 0;
      while (i + n < list.length && n < BATCH && (n === 0 || size < MAX)) { size += JSON.stringify(list[i + n]).length; n++; }
      const part = list.slice(i, i + n), got = await askApp("", { art: "planung", konto: m.konto, papiere: part }), am = got.am as Record<string, string> | undefined;
      if (!am) throw new Error("abgemeldet");
      const now = read(); if (!now || now.konto !== m.konto) return; // inzwischen getrennt
      for (const x of part) { if (x.daten === null) { delete now.stand[x.id]; now.weg = now.weg.filter((y) => y !== x.id); } else now.stand[x.id] = { am: am[x.id], sum: checksum(x.daten) }; }
      write(now);
    }
  };
  const run = async (start: boolean): Promise<void> => {
    try {
      const d = await askApp("?planung") as unknown as Answer;
      if (d.stand !== "da") { people = []; paid = []; papers = []; set(read() && d.stand === "anmelden" ? "abgemeldet" : "keine", d.stand === "anmelden" ? "" : "gesperrt"); return; }
      konto = d.konto; people = d.kunden; paid = d.app; papers = readPapers(d.belege);
      let m = read();
      if (start) m = m?.konto === konto ? m : { konto, stand: {}, weg: [] };
      if (!m || m.konto !== konto) { set("bereit", m ? "anderes" : ""); return; }
      write(m); set("laeuft");
      const team = readRights(d.darf), local = collect(s), p = compare(local.filter((x) => mayPaper(team, x.art)), d.papiere, m);
      setRights(d.darf);
      if (team) {
        // Die Firmendaten ändert nur der Hauptnutzer. Was der Mitarbeiter nicht mehr darf, verschwindet wieder von seinem Gerät.
        const firm = d.papiere.find((x) => x.id === COMPANY_ID);
        if (firm && p.push.some((x) => x.id === COMPANY_ID)) p.take.push(firm);
        p.push = p.push.filter((x) => x.id !== COMPANY_ID);
        p.drop.push(...local.filter((x) => x.id !== COMPANY_ID && !mayPaper(team, x.art) && m.stand[x.id]).map((x) => x.id));
      }
      apply(p.take, p.drop, s);
      const here = new Map(collect(s).map((x) => [x.id, x]));
      for (const x of [...p.take, ...p.same]) { const l = here.get(x.id); if (l) m.stand[x.id] = { am: x.am, sum: checksum(l.daten) }; }
      for (const id of p.drop) delete m.stand[id];
      const known = new Set(d.papiere.map((x) => x.id)); m.weg = m.weg.filter((id) => known.has(id));
      write(m);
      // Firmendaten einmalig aus der App vorbelegen, wenn hier und im Konto noch keine stehen
      let first = false;
      if (d.firma && !here.has(COMPANY_ID)) { saveCompany({ ...loadCompany(s), ...d.firma }, s); first = true; }
      const prices = await syncOwn(d, konto, askApp, s), kits = await syncKits(d.bausaetze, konto, askApp, s), loaded = !!p.take.length || !!p.drop.length || first || prices || kits;
      if (loaded) set("laeuft", "", true);
      const list = first && !team ? [...p.push, ...collect(s).filter((x) => x.id === COMPANY_ID)] : p.push;
      await push(list, m);
      set("gespeichert", new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }));
    } catch (e) {
      if (read() || start) set("fehler", e instanceof Refused ? e.message : ""); else set(e instanceof Refused ? "fehler" : "keine", e instanceof Refused ? e.message : "");
    }
  };
  /** Immer nur ein Abgleich gleichzeitig */
  const queue = (start = false): Promise<void> => {
    if (!on()) return Promise.resolve();
    if (job) { again = true; return start ? job.then(() => queue(true)) : job; }
    job = run(start).finally(() => { job = null; if (again) { again = false; api.changed(); } });
    return job;
  };
  const api: AppSync = {
    state: () => state, note: () => note, customers: () => people, appEntries: () => (read() ? paid : []), papers: () => (read() ? papers : []),
    connected: () => !!read() && read()!.konto === konto && state !== "keine" && state !== "abgemeldet",
    sync: () => queue(), connect: () => queue(true),
    disconnect() { clearTimeout(timer); s.removeItem(K); paid = []; set("bereit"); },
    left() { clearTimeout(timer); people = []; paid = []; papers = []; konto = ""; set("keine"); },
    changed() {
      if (!on() || !read()) return;
      clearTimeout(timer);
      if (state === "gespeichert") set("wartet");
      timer = window.setTimeout(() => void queue(), delay);
    },
    forget(id) { const m = read(); if (m && m.stand[id] && !m.weg.includes(id)) { m.weg.push(id); write(m); } },
    onChange(f) { listeners.push(f); },
  };
  return api;
}

let shared: AppSync | null = null;
/** Eine Verbindung für „Angebot / Rechnung“ und EÜR */
export const appSync = (): AppSync => {
  if (shared) return shared;
  const sync = shared = createAppSync();
  // Im Windows-Programm an-, um- oder abgemeldet
  programAccount()?.onChange(() => { if (appHere()) void sync.sync(); else sync.left(); });
  // Wer am Handy etwas einträgt und zum Plan zurückkommt, sieht es sofort
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && document.querySelector("#pl-sales[open], #pl-euer[open]")) void shared!.sync(); });
  return shared;
};
