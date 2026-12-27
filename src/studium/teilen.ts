/**
 * Einen Teil der Arbeit per Link teilen. Technik: Live-Raum (src/live), Ende zu Ende verschlüsselt. Der Schlüssel steht nur im Link,
 * auch der Betreiber kann nichts lesen (kein Eintrag für die Aufsicht). Über den Link ändert niemand die Arbeit: Es kommen nur
 * Vorschläge und Hinweise an, und das Gerät der Besitzerin prüft, ob der Link das erlaubt.
 */
import { RoomClient, createRoom, roomAdmin, roomInfo, type Hello, type Rules } from "../live/client";
import { LIVE } from "../live/config";
import { open, seal, type Enc, type RoomLink } from "../live/crypto";
import { fromB64Url, toB64Url } from "../share";
import { neueId, nummeriere, type Arbeit, type Beitrag, type Freigabe, type Recht } from "./modell";
import { imText, verzeichnis, zerlege } from "./zitate";

const REGELN: Rules = { editing: true, chat: "aus", voice: "aus", max: 5, guest: true };
/** Was der Link zeigt. `absatz.roh` = Text mit Belegen in Klammern, so wie er in der Arbeit steht. */
export interface Stand { titel: string; was: string; recht: Recht; bis: number; kapitel: { id: string; titel: string; absaetze: string[] }[]; belege: Record<string, string>; antwort: Record<string, "ja" | "nein" | "offen"> }
type Huelle = { v: 1; offen: Stand } | { v: 1; salz: string; zu: Enc };
type Nachricht = { v: 1; b: Pick<Beitrag, "id" | "art" | "kapitel" | "alt" | "neu" | "name" | "at"> };

export const linkVon = (f: Freigabe, seite = `${/^https?:\/\/(localhost|127\.)/.test(location.origin) ? location.origin + location.pathname : "https://www.shop-bkb.de/cad/studium.html"}`): string => `${seite}#hilfe=${f.room}.${f.key}.${f.token}`;
export function linkAus(hash: string): RoomLink | null { const m = /^#hilfe=([A-Za-z0-9]{10,24})\.([A-Za-z0-9_-]{16,64})\.([A-Za-z0-9_-]{16,64})$/.exec(hash); return m ? { room: m[1], key: m[2], token: m[3] } : null; }

export function standFuer(a: Arbeit, f: Pick<Freigabe, "umfang" | "was" | "recht" | "bis">, room: string): Stand {
  const nr = nummeriere(a.kapitel), nummern = new Map(verzeichnis(a).map((q, i) => [q.kuerzel, i + 1])), belege: Record<string, string> = {}, da = new Map(a.quellen.map((q) => [q.kuerzel, q]));
  const kapitel = a.kapitel.flatMap((k, i) => (f.umfang.includes(k.id) ? [{ id: k.id, titel: `${nr[i]} ${k.titel}`, absaetze: k.text.split("\n").map((z) => z.trim()).filter(Boolean) }] : []));
  for (const k of kapitel) for (const p of k.absaetze) for (const s of zerlege(p)) if (typeof s !== "string") { const q = da.get(s.kuerzel); if (q) belege[s.roh] = imText(s, q, a.info.stil === "fussnote" ? "harvard" : a.info.stil, nummern.get(q.kuerzel) ?? 0); }
  return { titel: a.info.titel || a.info.art, was: f.was, recht: f.recht, bis: f.bis, kapitel, belege, antwort: Object.fromEntries(a.beitraege.filter((b) => b.id.startsWith(`${room.slice(0, 6)}-`)).map((b) => [b.id, b.stand])) };
}
async function ausCode(code: string, salz: Uint8Array): Promise<CryptoKey> {
  const roh = await crypto.subtle.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: salz as BufferSource, iterations: 600_000 }, roh, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function huelle(s: Stand, code: string): Promise<Huelle> {
  if (!code) return { v: 1, offen: s };
  const salz = crypto.getRandomValues(new Uint8Array(16)); return { v: 1, salz: toB64Url(salz), zu: await seal(await ausCode(code, salz), s) };
}
/** null = Code fehlt oder ist falsch */
export async function oeffneHuelle(h: Huelle, code: string): Promise<Stand | null> {
  if ("offen" in h) return h.offen;
  if (!code) return null;
  try { return await open<Stand>(await ausCode(code, fromB64Url(h.salz)), h.zu); } catch { return null; }
}

export async function erstelle(a: Arbeit, o: { umfang: string[]; was: string; recht: Recht; tage: number; code: string; fuer: string }): Promise<Freigabe> {
  const bis = Date.now() + o.tage * 864e5, s = standFuer(a, { ...o, bis }, "");
  const r = await createRoom(LIVE.api, await huelle(s, o.code), REGELN, "", "mindmap", null);
  return { room: r.room, key: r.key, owner: r.owner, token: o.recht === "lesen" ? r.view : r.edit, umfang: o.umfang, was: o.was, recht: o.recht, bis, code: o.code, fuer: o.fuer };
}
/** true = der Link ist wirklich weg */
export async function beende(f: Freigabe): Promise<boolean> {
  const l = { room: f.room, key: f.key, token: f.owner };
  if (await roomAdmin(LIVE.api, l, { action: "close", name: "" })) return true;
  const i = await roomInfo(LIVE.api, l); return i === "gone" || (!!i && "deleted" in i);
}

/** prüft, was über den Link ankam: nur erlaubte Arten, nur freigegebene Kapitel, nur Text */
export function pruefeBeitrag(roh: unknown, f: Freigabe): Beitrag | null {
  const b = (roh as Nachricht | null)?.b;
  if (!b || f.recht === "lesen" || typeof b.id !== "string" || !new RegExp(`^${f.room.slice(0, 6)}-[\\w-]{4,20}$`).test(b.id) || (b.art !== "vorschlag" && b.art !== "hinweis") || (b.art === "vorschlag" && f.recht !== "vorschlagen")) return null;
  if (!f.umfang.includes(b.kapitel) || [b.alt, b.neu, b.name].some((t) => typeof t !== "string") || !b.neu.trim() || b.neu.length > 20000 || b.alt.length > 50000) return null;
  // nach Ablauf gilt der Link nicht mehr
  if (Number.isFinite(b.at) ? b.at > f.bis : Date.now() > f.bis) return null;
  return { id: b.id, art: b.art, kapitel: b.kapitel, alt: b.alt.replace(/\n/g, " "), neu: b.art === "vorschlag" ? b.neu.replace(/\s*\n+\s*/g, " ").trim() : b.neu.trim(), name: b.name.slice(0, 60).trim() || "Ohne Namen", at: Number.isFinite(b.at) ? Math.min(Date.now(), b.at) : Date.now(), stand: "offen" };
}

const nichts = { chat() {}, rtc() {}, prop() {}, muted() {}, denied() {}, peers() {}, rules() {}, ack() {} };
/** Gerät der Besitzerin: hält alle offenen Links aktuell und holt Vorschläge ab */
export class Postfach {
  private offen = new Map<string, { c: RoomClient; da: boolean; letzter: string }>();
  private uhr = 0; private aus = false;
  constructor(private hole: () => Arbeit, private neu: (b: Beitrag[]) => Promise<void>, private weg: (room: string) => void) {}
  /** Liste der Links hat sich geändert */
  async abgleich(): Promise<void> {
    if (this.aus) return;
    const soll = new Map(this.hole().freigaben.map((f) => [f.room, f]));
    for (const [r, v] of this.offen) if (!soll.has(r)) { v.c.stop(); this.offen.delete(r); }
    for (const f of soll.values()) {
      const zu = () => f.bis <= Date.now(), schluss = async () => { if (await beende(f)) { this.offen.get(f.room)?.c.stop(); this.offen.delete(f.room); this.weg(f.room); } };
      // abgelaufen: was rechtzeitig kam, wird beim Verbinden noch abgeholt, erst dann ist der Raum weg
      const da = this.offen.get(f.room); if (da) { if (zu() && da.da) await schluss(); continue; }
      const nimm = async (roh: unknown[]) => { if (this.aus) return; const g = this.hole().freigaben.find((y) => y.room === f.room); if (!g) return; const da = new Set(this.hole().beitraege.map((b) => b.id)), gut = roh.map((r) => pruefeBeitrag(r, g)).filter((b): b is Beitrag => !!b && !da.has(b.id) && !!da.add(b.id)); if (gut.length) await this.neu(gut); };
      const v = { da: false, letzter: "", c: null as unknown as RoomClient };
      v.c = new RoomClient(LIVE.api, { room: f.room, key: f.key, token: f.owner }, { ...nichts,
        // erst auf dem Gerät sichern (nimm), dann den Raum mit dem neuen Stand aufräumen
        hello: (h: Hello) => void nimm(h.ops).then(() => { if (zu()) { void schluss(); return; } v.da = true; v.letzter = ""; this.bald(100); }), op: (d) => void nimm([d]).then(() => this.bald(100)), snapPlease: () => { v.letzter = ""; this.bald(0); },
        status: (s) => { if (s === "offline") v.da = false; }, end: (w) => { this.offen.delete(f.room); if (w === "gone") this.weg(f.room); },
      }, () => "Besitzerin");
      this.offen.set(f.room, v); void v.c.start();
    }
  }
  /** Text oder Entscheidungen geändert: Stand im Link bald erneuern */
  bald(ms = 4000): void { clearTimeout(this.uhr); this.uhr = window.setTimeout(() => void this.schicke(), ms); }
  private async schicke(): Promise<void> {
    const a = this.hole();
    for (const f of a.freigaben) { const v = this.offen.get(f.room); if (!v?.da) continue; const s = standFuer(a, f, f.room), t = JSON.stringify(s); if (t === v.letzter) continue; v.letzter = t; await v.c.snap(await huelle(s, f.code)); void v.c.op(v.c.nextRef(), { v: 1, neu: 1 }); }
  }
  /** Endgültig: Ein anderes Fenster schreibt jetzt, dieses verbindet sich nicht mehr */
  stop(): void { this.aus = true; clearTimeout(this.uhr); for (const v of this.offen.values()) v.c.stop(); this.offen.clear(); }
}

/** Seite der helfenden Person */
export class Besuch {
  private c: RoomClient; private warten = new Map<number, (ok: boolean) => void>(); huelle: Huelle | null = null;
  constructor(readonly link: RoomLink, private bereit: () => void, private ende: (warum: string) => void) { this.c = this.neu(); }
  private neu(): RoomClient {
    const { link, bereit, ende } = this;
    return new RoomClient(LIVE.api, link, { ...nichts, hello: (h) => { this.huelle = h.snap as Huelle; if (this.huelle?.v === 1) bereit(); else ende("link"); }, op: (d) => { if ((d as { neu?: unknown } | null)?.neu === 1) this.frisch(); }, snapPlease() {}, status() {}, end: ende, ack: (r) => { this.warten.get(r)?.(true); }, denied: () => { for (const f of [...this.warten.values()]) f(false); } }, () => "Hilfe");
  }
  private uhr = 0; private aus = false;
  /** Die Arbeit wurde geändert: neuen Stand holen, aber nie, während gerade etwas gesendet wird */
  private frisch(): void { clearTimeout(this.uhr); this.uhr = window.setTimeout(() => { if (this.aus) return; if (this.warten.size) { this.frisch(); return; } this.c.stop(); this.c = this.neu(); void this.c.start(); }, 400); }
  start(): void { void this.c.start(); }
  stop(): void { this.aus = true; clearTimeout(this.uhr); this.c.stop(); }
  /** true = beim Server angekommen */
  async sende(b: { art: Beitrag["art"]; kapitel: string; alt: string; neu: string; name: string }): Promise<string | null> {
    const id = `${this.link.room.slice(0, 6)}-${neueId()}`, ref = this.c.nextRef(), an = new Promise<boolean>((ok) => {
      const uhr = setTimeout(() => fertig(false), 12_000), fertig = (gut: boolean) => { clearTimeout(uhr); if (this.warten.get(ref) === fertig) this.warten.delete(ref); ok(gut); }; this.warten.set(ref, fertig);
    });
    if (!await this.c.op(ref, { v: 1, b: { ...b, id, at: Date.now() } } satisfies Nachricht)) { this.warten.get(ref)?.(false); return null; }
    return (await an) ? id : null;
  }
}
