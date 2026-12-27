/**
 * Die Arbeit im Shop-Konto (Wunsch des Betreibers, 27.12.2026): auf PC und Handy zeitgleich dieselbe, wie bei „Mein Betrieb“.
 * Man meldet sich mit dem Kundenkonto an und fragt den Zugang als Schüler oder Student an, der Betreiber schaltet frei.
 * Hochgeladen wird erst nach „Verbinden“. Der Shop antwortet unter /api/studium; gibt es die Adresse nicht, läuft die App nur auf dem Gerät.
 */
import { NEWS, signIn } from "../account";
import { memberHere, programAccount, renewMember } from "../shop/cart";
import { bleibtHier, duenn, fuehreZusammen, fuelle, lies, teile } from "./abgleich";
import type { Arbeit } from "./modell";
import { gemerkt, merke } from "./speicher";

/** anmelden: kein Konto; neu: noch nicht angefragt; wartet: angefragt; da: freigeschaltet; weg: hier gibt es das nicht (noch nicht eingerichtet oder ohne Netz) */
export type Zugang = "anmelden" | "neu" | "wartet" | "gesperrt" | "da" | "weg";
/** Was dieses Gerät weiß: `basis` ist der letzte gemeinsame Stand, `davor` der davor (falls das eigene Sichern überholt wurde) */
export interface Merk { wem: string; am: string; basis: string; amDavor: string; davor: string }
interface Eintrag { am: string; kette?: string[]; daten?: string }
export interface Haken { hole(): Arbeit; nimm(a: Arbeit): Promise<void>; frei(): boolean; zeige(z: Zustand): void; /** Die Arbeit wurde auf einem anderen Gerät aus dem Konto gelöscht */ geloescht(): void }
export type Zustand = "aus" | "da" | "laeuft" | "wartet" | "anmelden" | "zugross" | "alt";

export const imShop = (): boolean => /(^|\.)shop-bkb\.de$/.test(location.hostname) || !!programAccount();
export const anmelden = (): Promise<void> => signIn("anmelden", "/cad/studium.html");
class Nein extends Error { constructor(readonly stand: string) { super(stand); } }

async function frage(b: Record<string, unknown>, nochmal = true): Promise<Record<string, unknown>> {
  const r = await fetch("/api/studium", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b), signal: AbortSignal.timeout(b.art === "stand" ? 8000 : 40_000) });
  if (!/json/.test(r.headers.get("content-type") ?? "")) throw new Error("studium fehlt");
  const d = await r.json() as Record<string, unknown>; if (!r.ok) throw r.status === 413 || r.status === 409 ? new Nein(String(d.stand ?? "zugross")) : new Error(`studium ${r.status}`);
  if (d.stand === "anmelden" && nochmal && memberHere() && await renewMember()) return frage(b, false);
  return d;
}
export async function zugang(): Promise<{ stand: Zugang; ich: string; alter: boolean }> {
  if (!imShop()) return { stand: "weg", ich: "", alter: false };
  try { const d = await frage({ art: "stand" }), s = (d.stand === "abgemeldet" ? "anmelden" : String(d.stand)) as Zugang; return { stand: ["anmelden", "neu", "wartet", "gesperrt", "da"].includes(s) ? s : "weg", ich: String(d.ich ?? ""), alter: d.alter === true }; } catch { return { stand: "weg", ich: "", alter: false }; }
}
/** alter: „18“ oder „eltern“ (unter 18, Eltern einverstanden) */
export const zusagen = async (wem: string, alter: string): Promise<void> => { const d = await frage({ art: "zusagen", wem, alter }); if (d.alter !== true) throw new Error("studium"); };
export const anfragen = async (b: { rolle: string; name: string; schule: string; alter: string }): Promise<Zugang> => String((await frage({ art: "anfragen", ...b })).stand) as Zugang;
export const loescheImKonto = async (wem: string): Promise<void> => { const d = await frage({ art: "weg", wem }); if (d.stand !== "da") throw new Nein(String(d.stand)); };

/* ---------- Packen: spart beim Handy viel Übertragung ---------- */
const b64 = (u: Uint8Array): string => { let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
export async function packe(t: string): Promise<string> {
  if (typeof CompressionStream === "undefined") return `r${b64(new TextEncoder().encode(t))}`;
  return `g${b64(new Uint8Array(await new Response(new Blob([t]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer()))}`;
}
export async function entpacke(t: string): Promise<string> {
  const u = Uint8Array.from(atob(t.slice(1)), (c) => c.charCodeAt(0)); if (t[0] === "r") return new TextDecoder().decode(u);
  return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
}
const STUECK = 400_000;

/** So oft wird nachgesehen: beim Arbeiten alle drei Sekunden, liegt das Fenster nur da, seltener */
const NACHSEHEN = 3000, RUHIG = 20_000, RUHIG_NACH = 180_000;
export class Konto {
  private uhr = 0; private lauf: Promise<void> | null = null; private nochmal = false; private aus = false; private zuletzt = 0; private benutzt = Date.now(); private takt = 0; zustand: Zustand = "aus";
  constructor(private x: Haken, private m: Merk) {}
  static async lade(): Promise<Merk | null> { const m = await gemerkt<Merk>("konto").catch(() => null); return m && typeof m.wem === "string" && typeof m.basis === "string" ? m : null; }
  /** Beginnt mit dem Konto und liefert, was dort schon liegt (null = noch nichts). `mitnehmen`: nur holen, auch wenn der Zugang schon beendet ist. */
  static async verbinde(wem: string, a: Arbeit, mitnehmen = false): Promise<{ merk: Merk; a: Arbeit | null }> {
    const e = await frage({ art: "hole", wem, am: "", mitnehmen }) as unknown as Eintrag & { stand: string }; if (e.stand !== "da") throw new Nein(e.stand);
    if (!e.daten) return { merk: { wem, am: "", basis: "", amDavor: "", davor: "" }, a: null };
    const dort = lies(await entpacke(e.daten)); if (!dort) throw new Nein("alt");
    const voll = await hole(dort, teile(a), wem, mitnehmen), s = duenn(dort); return { merk: { wem, am: e.am, basis: s, amDavor: "", davor: "" }, a: voll };
  }
  get wem(): string { return this.m.wem; }
  start(): void {
    void merke("konto", this.m); void this.jetzt();
    const auf = () => { this.benutzt = Date.now(); }; for (const n of ["pointerdown", "keydown", "wheel", "touchstart"]) addEventListener(n, auf, { passive: true, capture: true });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) this.benutzt = Date.now(); void this.jetzt(); }); addEventListener("online", () => void this.jetzt()); addEventListener("storage", (e: StorageEvent) => { if (e.key === NEWS) void this.jetzt(); });
    this.takt = window.setInterval(() => { const n = Date.now(); if (!document.hidden && n - this.zuletzt >= (n - this.benutzt > RUHIG_NACH ? RUHIG : NACHSEHEN)) void this.jetzt(); }, 1000);
  }
  stop(): void { this.aus = true; clearTimeout(this.uhr); clearInterval(this.takt); this.zeige("aus"); }
  /** Hier wurde etwas geändert */
  bald(ms = 900): void { if (this.aus) return; clearTimeout(this.uhr); this.uhr = window.setTimeout(() => void this.jetzt(), ms); }
  jetzt(): Promise<void> {
    if (this.aus) return Promise.resolve(); clearTimeout(this.uhr);
    if (this.lauf) { this.nochmal = true; return this.lauf; }
    return this.lauf = this.einmal().catch((e: unknown) => { this.zeige(e instanceof Nein ? ({ anmelden: "anmelden", abgemeldet: "anmelden", anderer: "anmelden", gesperrt: "aus", wartet: "aus", neu: "aus", alter: "aus", alt: "alt" } as Record<string, Zustand>)[e.stand] ?? "zugross" : "wartet"); }).finally(() => { this.zuletzt = Date.now(); this.lauf = null; if (this.nochmal) { this.nochmal = false; this.bald(50); } });
  }
  private zeige(z: Zustand): void { if (z !== this.zustand) { this.zustand = z; this.x.zeige(z); } }
  private async einmal(): Promise<void> {
    // Angemeldet ist inzwischen jemand anders: nichts mischen. Der Shop prüft es bei jeder Anfrage noch einmal.
    if (!this.x.frei()) return; if (!memberHere()) throw new Nein("anmelden");
    const a = this.x.hole(), hier = duenn(a); if (hier === this.m.basis) await this.sieh(); else { if (this.zustand !== "da") this.zeige("laeuft"); await this.schicke(hier, teile(a)); }
    if (!this.aus) this.zeige("da");
  }
  /** Im Konto gelöscht: nie von selbst wieder hochladen */
  private raus(): void { this.stop(); this.x.geloescht(); }
  private async sieh(): Promise<void> {
    const e = await this.frag({ art: "hole", am: this.m.am }) as unknown as Eintrag & { weg?: boolean }; if (e.weg) this.raus(); else if (e.daten) await this.nimm(e);
  }
  private async frag(b: Record<string, unknown>): Promise<Record<string, unknown>> { const d = await frage({ ...b, wem: this.m.wem }); if (d.stand !== "da") throw new Nein(String(d.stand)); return d; }
  /** Text und Bilder vom selben Augenblick, auch wenn inzwischen weitergeschrieben wird */
  private async schicke(hier: string, da: Map<string, string>): Promise<void> {
    const daten = await packe(hier); if (daten.length > 450_000) throw new Nein("zugross");
    for (let n = 0; n < 3; n++) {
      const d = await this.frag({ art: "sichern", basis: this.m.am, daten, teile: [...da.keys()] });
      if (Array.isArray(d.fehlt)) { for (const k of d.fehlt as string[]) await this.lege(k, da.get(k) ?? ""); continue; }
      if (typeof d.am === "string") { this.m = { ...this.m, am: d.am, basis: hier, amDavor: this.m.am, davor: this.m.basis }; await merke("konto", this.m); try { localStorage.setItem(NEWS, String(Date.now())); } catch { /* dann eben beim nächsten Nachsehen */ } return; }
      if (d.anders) { await this.nimm(d.anders as Eintrag); this.nochmal = true; return; }
      if (d.weg) { this.raus(); return; }
      throw new Error("studium");
    }
    throw new Error("studium");
  }
  private async lege(id: string, inhalt: string): Promise<void> { const p = await packe(inhalt), satz = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(p))), (x) => x.toString(16).padStart(2, "0")).join("").slice(0, 16), von = Math.max(1, Math.ceil(p.length / STUECK)); for (let n = 0; n < von; n++) await this.frag({ art: "teil", id, satz, n, von, daten: p.slice(n * STUECK, (n + 1) * STUECK) }); }
  private async nimm(e: Eintrag): Promise<void> {
    const dort = lies(await entpacke(e.daten!)); if (!dort) throw new Nein("alt");
    const alles = await hole(dort, teile(this.x.hole()), this.m.wem); if (this.aus || !this.x.frei()) { this.nochmal = true; return; }
    // Zwei Geräte haben im selben Augenblick gesichert und das eigene Sichern ist überholt: vom Stand davor aus zusammenführen
    const ueberholt = !!this.m.davor && !!e.kette && !e.kette.includes(this.m.am) && e.kette.includes(this.m.amDavor), basis = (ueberholt ? this.m.davor : this.m.basis) || "{}";
    const jetzt = this.x.hole(), s = duenn(dort), neu = fuehreZusammen(basis, duenn(jetzt), s), da = new Map([...teile(alles), ...teile(jetzt)]), voll = fuelle(neu, da).a;
    this.m = { ...this.m, am: e.am, basis: s, amDavor: "", davor: "" };
    await this.x.nimm({ ...voll, unterlagen: [...voll.unterlagen, ...jetzt.unterlagen.filter((u) => bleibtHier(u) && !voll.unterlagen.some((v) => v.id === u.id))], freigaben: jetzt.freigaben, at: Math.max(jetzt.at, 1), gesichert: jetzt.gesichert, zuletzt: jetzt.zuletzt });
    await merke("konto", this.m);
  }
}
/** Fehlende Bilder und Texte aus dem Konto dazuholen. Klappt eins nicht, gilt der ganze Stand als nicht geholt, sonst würde es überall gelöscht. */
async function hole(a: Arbeit, da: Map<string, string>, wem: string, mitnehmen = false): Promise<Arbeit> {
  for (const k of fuelle(a, da).offen) {
    let t = ""; for (let n = 0, von = 1; n < von; n++) { const d = await frage({ art: "holeteil", wem, id: k, n, mitnehmen }); if (d.stand !== "da") throw new Nein(String(d.stand)); if (d.fehlt) throw new Error("studium Teil fehlt"); t += String(d.daten); von = Number(d.von) || 1; }
    da.set(k, await entpacke(t));
  }
  return fuelle(a, da).a;
}
