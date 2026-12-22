/**
 * Verbindung zu einem Live-Raum (WebSocket). Alles, was Inhalt ist, wird vorher verschlüsselt.
 */
import { MAX_SEALED, importKey, open, randomCode, seal, sha256hex, type Enc, type RoomLink } from "./crypto";
import type { RoomKind } from "./config";

export type Role = "owner" | "edit" | "view" | "op";
export type Choice = "alle" | "bearbeiter" | "aus";
export interface Rules { editing: boolean; chat: Choice; voice: Choice; max: number; /** Gast-Raum: `max` zählt nur die Gäste */ guest?: boolean }
export const DEFAULT_RULES: Rules = { editing: true, chat: "alle", voice: "alle", max: 3 };
export interface Perm { edit?: boolean; chat?: boolean; voice?: boolean }
export interface Peer { id: string; role: Role; name: string; perm: Perm | null; muted: boolean }
/** gesperrt: id = Kennung zum Entsperren, by = von wem */
export interface Ban { id: string; by: "op" | "owner"; name: string; role: Role | null; at: number }
export interface ChatLine { from: string; at: number; name: string; text: string }

export function allowed(role: Role, what: "edit" | "chat" | "voice", r: Rules, perm?: Perm | null): boolean {
  if (role === "owner" || role === "op") return true;
  if (perm && typeof perm[what] === "boolean") return perm[what]!;
  if (what === "edit") return role === "edit" && r.editing;
  const v = r[what];
  return v === "alle" || (v === "bearbeiter" && role === "edit");
}

export interface Hello { expires?: number; you: string; role: Role; rules: Rules; snap: unknown; ops: unknown[]; chat: ChatLine[]; peers: Peer[] }
export interface RoomEvents {
  hello(h: Hello): void;
  op(data: unknown, from: string): void;
  ack(ref: number): void;
  peers(p: Peer[]): void;
  rules(r: Rules): void;
  chat(c: ChatLine): void;
  rtc(from: string, data: unknown): void;
  prop(from: string, data: unknown): void;
  snapPlease(): void;
  /** Sperrliste (nur Betreiber und Besitzer) */
  bans?(b: Ban[]): void;
  /** Betreiber: die Person ist draußen und gesperrt */
  kicked?(): void;
  /** der Besitzer hat mich stumm geschaltet */
  muted(): void;
  denied(what: string): void;
  /** ein Bild (Grundriss, Foto) liegt jetzt vollständig auf dem Server */
  image?(id: string): void;
  /** Verbindung: verbunden, getrennt (versucht es weiter), oder Schluss mit Grund */
  status(s: "online" | "offline"): void;
  end(why: "full" | "gone" | "kicked" | "relink" | "link"): void;
}

const wsUrl = (api: string, l: RoomLink, pid: string, op: boolean, cid: string) => `${api.replace(/^http/, "ws")}/r/${l.room}/ws?t=${encodeURIComponent(l.token)}&${op ? "op=1" : `p=${encodeURIComponent(pid)}`}&c=${cid}`;

export class RoomClient {
  key!: CryptoKey;
  ws: WebSocket | null = null;
  online = false;
  /** bei „voll“: so viele Plätze hat der Raum */
  fullMax = 0;
  /** „voll“ in einem Gast-Raum */
  fullGuest = false;
  /** bei „gelöscht“: wann und von wem */
  deleted: Deleted | null = null;
  private stopped = false;
  private retry = 0;
  private ref = 0;
  /** Nachrichten strikt der Reihe nach verarbeiten (Entschlüsseln ist asynchron) */
  private chain: Promise<void> = Promise.resolve();
  /** diese geöffnete Seite – beim Neuverbinden ersetzt der Server damit die alte, hängende Verbindung */
  private readonly cid = randomCode(8);
  /** wann zuletzt irgendetwas vom Server kam */
  private lastSeen = 0;
  /** Server beantwortet Lebenszeichen */
  private hb = false;
  private beat: ReturnType<typeof setInterval> | undefined;
  private probeTimer: ReturnType<typeof setTimeout> | undefined;
  private waitTimer: ReturnType<typeof setTimeout> | undefined;
  /** laufende Nummer der letzten Änderung, die hier angekommen ist */
  private seq = 0;
  private readonly onWake = () => { if (typeof document === "undefined" || document.visibilityState !== "hidden") this.wake(); };
  /** true = Betreiber-Aufsicht (sichtbar im Raum) */
  operator = false;
  constructor(readonly api: string, readonly link: RoomLink, private ev: RoomEvents, private myName: () => string, private pid = "", operator = false) { this.operator = operator; }

  async start(): Promise<void> {
    this.key = await importKey(this.link.key);
    if (typeof window !== "undefined") {
      for (const e of ["online", "pageshow", "focus"]) window.addEventListener(e, this.onWake);
      document.addEventListener("visibilitychange", this.onWake);
    }
    this.beat = setInterval(() => this.probe(), 10_000);
    this.connect();
  }
  /** Seite wieder im Blick oder Netz wieder da: nicht warten, sofort prüfen bzw. verbinden */
  private wake(): void {
    if (this.stopped) return;
    if (!this.ws) { this.retry = 0; this.connect(); } else this.probe(3000);
  }
  /**
   * Lebt die Verbindung noch? Handy-Netze kappen sie oft unbemerkt: sie sieht offen aus, es kommt aber nichts
   * mehr durch. Kommt auf das Lebenszeichen nichts zurück, wird neu verbunden und Fehlendes nachgeschickt.
   */
  private probe(ms = 6000): void {
    const ws = this.ws;
    if (!this.hb || !this.online || !ws || ws.readyState !== WebSocket.OPEN || this.probeTimer) return;
    const at = Date.now();
    ws.send("ping");
    this.probeTimer = setTimeout(() => { this.probeTimer = undefined; if (this.ws === ws && this.lastSeen < at) this.reconnect(ws); }, ms);
  }
  private reconnect(ws: WebSocket): void {
    if (this.ws !== ws || this.stopped) return;
    this.lost();
    try { ws.close(); } catch { /* egal */ }
    this.retry = 0; this.connect();
  }
  private lost(): void {
    const was = this.online;
    this.online = false; this.ws = null; this.hb = false;
    clearTimeout(this.probeTimer); this.probeTimer = undefined;
    if (was || this.retry === 0) this.ev.status("offline");
  }
  private connect(): void {
    if (this.stopped || this.ws) return;
    clearTimeout(this.waitTimer);
    const ws = new WebSocket(wsUrl(this.api, this.link, this.pid, this.operator, this.cid));
    this.ws = ws;
    ws.onmessage = (e) => {
      if (this.ws !== ws) return;
      this.lastSeen = Date.now();
      const d = String(e.data);
      if (d === "pong") return;
      this.chain = this.chain.then(() => { if (this.ws === ws) return this.onMessage(d); }).catch(() => {});
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      if (this.stopped) { this.online = false; this.ws = null; return; }
      this.lost();
      this.waitTimer = setTimeout(() => this.connect(), Math.min(15000, 800 * 2 ** this.retry++));
    };
    // hängt schon beim Verbinden: abbrechen (onclose versucht es dann erneut)
    setTimeout(() => { if (this.ws === ws && ws.readyState === WebSocket.CONNECTING) try { ws.close(); } catch { /* egal */ } }, 10_000);
  }
  private async onMessage(raw: string): Promise<void> {
    let m: Record<string, unknown>;
    try { m = JSON.parse(raw); } catch { return; }
    switch (m.t) {
      case "hello": {
        this.online = true; this.retry = 0; this.hb = !!m.hb; this.seq = Number(m.seq) || 0;
        const h = m as unknown as Hello & { chat: { m: Enc; from: string; at: number }[]; peers: (Peer & { name: Enc | null })[] };
        const chat: ChatLine[] = [];
        for (const c of h.chat ?? []) { const d = await this.dec<{ n: string; x: string }>(c.m as unknown as Enc); if (d) chat.push({ from: c.from, at: c.at, name: d.n, text: d.x }); }
        const peers = await this.decPeers(h.peers);
        if (!this.operator) void this.send({ t: "name", m: await seal(this.key, { n: this.myName() }) });
        this.ev.status("online");
        this.ev.bans?.(await this.decBans(m.bans));
        this.ev.hello({ expires: Number((m as { expires?: number }).expires) || undefined, you: h.you, role: h.role, rules: h.rules, snap: h.snap ? await this.dec(h.snap as Enc) : null, ops: await Promise.all((h.ops as Enc[] ?? []).map((o) => this.dec(o))), chat, peers });
        return;
      }
      case "op": { const d = await this.dec(m.m as Enc); if (d) this.ev.op(d, String(m.from)); if (m.seq) this.seq = Number(m.seq); return; }
      case "ack": this.ev.ack(Number(m.ref)); if (m.seq) this.seq = Number(m.seq); return;
      case "bans": this.ev.bans?.(await this.decBans(m.bans)); return;
      case "kickOk": this.ev.kicked?.(); return;
      case "peers": this.ev.peers(await this.decPeers(m.peers as (Peer & { name: Enc | null })[])); return;
      case "rules": this.ev.rules(m.rules as Rules); return;
      case "chat": { const d = await this.dec<{ n: string; x: string }>(m.m as Enc); if (d) this.ev.chat({ from: String(m.from), at: Number(m.at), name: d.n, text: d.x }); return; }
      case "prop": { const d = await this.dec(m.m as Enc); if (d) this.ev.prop(String(m.from), d); return; }
      case "rtc": {
        const d = await this.dec(m.m as Enc); if (d) this.ev.rtc(String(m.from), d); return;
      }
      case "snapPlease": this.ev.snapPlease(); return;
      case "image": this.ev.image?.(String(m.id)); return;
      case "muted": this.ev.muted(); return;
      case "denied": if (m.what === "link") { this.stop(); this.ev.end("link"); } else this.ev.denied(String(m.what)); return;
      case "full": case "gone": case "kicked":
        if (m.t === "full") { this.fullMax = Number(m.max) || 0; this.fullGuest = !!m.guest; }
        if (m.t === "gone" && m.deleted) this.deleted = await decDeleted(this.key, m.deleted as RawDeleted);
        this.stop(); this.ev.end(m.t === "kicked" && m.why === "relink" ? "relink" : m.t as "full" | "gone" | "kicked"); return;
    }
  }
  private async decPeers(list: (Peer & { name: Enc | null })[]): Promise<Peer[]> {
    return Promise.all((list ?? []).map(async (p) => ({ id: p.id, role: p.role, name: (p.name ? (await this.dec<{ n: string }>(p.name))?.n : "") || "Gast", perm: p.perm ?? null, muted: !!p.muted })));
  }
  private async decBans(list: unknown): Promise<Ban[]> {
    return Promise.all(((list ?? []) as (Omit<Ban, "name"> & { name: Enc | null })[]).map(async (b) => ({ ...b, name: (b.name ? (await this.dec<{ n: string }>(b.name))?.n : "") || "Unbekannt" })));
  }
  private async dec<T = unknown>(e: Enc | null | undefined): Promise<T | null> {
    if (!e) return null;
    try { return await open<T>(this.key, e); } catch { return null; }
  }
  private send(m: unknown): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(m)); return true;
  }
  nextRef(): number { return ++this.ref; }
  /** false = keine Verbindung, nichts verschickt */
  async op(ref: number, data: unknown): Promise<boolean> { const m = await seal(this.key, data);
    if (!this.send({ t: "op", ref, m })) return false;
    // kommt die Änderung an? langsame Netze brauchen für Großes länger
    this.probe(6000 + m.ct.length / 20);
    return true;
  }
  async snap(data: unknown): Promise<void> { const seq = this.seq; this.send({ t: "snap", seq, m: await seal(this.key, data) }); }
  async chat(text: string): Promise<void> { this.send({ t: "chat", m: await seal(this.key, { n: this.operator ? "Betreiber" : this.myName(), x: text }) }); }
  async rename(): Promise<void> { this.send({ t: "name", m: await seal(this.key, { n: this.myName() }) }); }
  /** false = zu groß oder keine Verbindung */
  async prop(data: unknown): Promise<boolean> { const m = await seal(this.key, data); return m.ct.length <= MAX_SEALED && this.send({ t: "prop", m }); }
  async rtc(to: string, data: unknown): Promise<void> { this.send({ t: "rtc", to, m: await seal(this.key, data) }); }
  rules(r: Rules): void { this.send({ t: "rules", rules: r }); }
  kick(id: string): void { this.send({ t: "kick", who: id }); }
  unban(id: string): void { this.send({ t: "unban", who: id }); }
  setPerm(id: string, perm: Perm | null): void { this.send({ t: "perm", who: id, perm }); }
  mute(id: string): void { this.send({ t: "mute", who: id }); }
  unmuted(): void { this.send({ t: "unmuted" }); }
  async closeRoom(): Promise<void> { this.send({ t: "close", by: await seal(this.key, { n: this.myName() }) }); }
  relink(edit: string, view: string): void { this.send({ t: "relink", edit, view }); }
  stop(): void {
    this.stopped = true;
    clearInterval(this.beat); clearTimeout(this.probeTimer); clearTimeout(this.waitTimer);
    if (typeof window !== "undefined") {
      for (const e of ["online", "pageshow", "focus"]) window.removeEventListener(e, this.onWake);
      document.removeEventListener("visibilitychange", this.onWake);
    }
    const ws = this.ws; this.ws = null; this.online = false; try { ws?.close(); } catch { /* egal */ }
  }
}

/** neuen Raum anlegen → Zugangs-Codes (der Besitzer-Code bleibt nur auf diesem Gerät) */
export async function createRoom(api: string, snapshot: unknown, rules: Rules, title: string, kind: RoomKind, opPub: string | null, fetchFn: typeof fetch = fetch): Promise<{ room: string; key: string; owner: string; edit: string; view: string }> {
  const keyCode = randomCode(16), owner = randomCode(18), edit = randomCode(18), view = randomCode(18);
  const key = await importKey(keyCode);
  const body: Record<string, unknown> = { owner: await sha256hex(owner), edit: await sha256hex(edit), view: await sha256hex(view), rules, snap: await seal(key, snapshot) };
  if ((body.snap as Enc).ct.length > MAX_SEALED) throw new Error("zu groß");
  // Betreiber-Aufsicht: Raumschlüssel + Titel für den Betreiber mit ablegen (nur wenn eingerichtet)
  if (opPub) { try { const { sealForOperator } = await import("./operator"); body.op = await sealForOperator(opPub, { key: keyCode, title: title.slice(0, 80), ...(kind === "mindmap" ? {} : { a: kind }) }); } catch { /* ohne Aufsicht weiter */ } }
  const res = await fetchFn(`${api}/r`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (res.status === 413) throw new Error("zu groß");
  if (!res.ok) throw new Error(`Server antwortet nicht (${res.status})`);
  const j = await res.json() as { id?: string };
  if (!j.id) throw new Error("keine Raum-Kennung");
  return { room: j.id, key: keyCode, owner, edit, view };
}
/** gelöscht: wann, von wem (Name entschlüsselt), warum */
export interface Deleted { at: number; by: string; why: "besitzer" | "abgelaufen" }
type RawDeleted = { at: number; by: Enc | null; why?: string };
async function decDeleted(key: CryptoKey, d: RawDeleted): Promise<Deleted> {
  let by = "";
  if (d.by) { try { by = (await open<{ n: string }>(key, d.by)).n; } catch { /* falscher Schlüssel */ } }
  return { at: Number(d.at) || Date.now(), by, why: d.why === "abgelaufen" ? "abgelaufen" : "besitzer" };
}
export type RoomState = { expires: number; rules?: Rules } | { deleted: Deleted } | "gone";
/** Wann löscht sich der Raum? (für die Raumliste, ohne den Raum zu betreten) */
export async function roomInfo(api: string, l: RoomLink, fetchFn: typeof fetch = fetch): Promise<RoomState | null> {
  try {
    const r = await fetchFn(`${api}/r/${l.room}/info?t=${encodeURIComponent(l.token)}`, { cache: "no-store" });
    if (r.status === 404) return "gone";
    if (r.status === 410) { const j = await r.json() as { deleted: RawDeleted }; return { deleted: await decDeleted(await importKey(l.key), j.deleted) }; }
    if (!r.ok) return null;
    const j = await r.json() as { expires?: number; rules?: Rules };
    return typeof j.expires === "number" ? { expires: j.expires, rules: j.rules } : null;
  } catch { return null; }
}
/** Besitzer: Spielregeln ändern oder Raum löschen, ohne hineinzugehen */
export async function roomAdmin(api: string, l: RoomLink, body: { action: "rules"; rules: Rules } | { action: "close"; name: string }, fetchFn: typeof fetch = fetch): Promise<boolean> {
  const payload = body.action === "close" ? { action: "close", by: await seal(await importKey(l.key), { n: body.name }) } : body;
  try { const r = await fetchFn(`${api}/r/${l.room}/admin?t=${encodeURIComponent(l.token)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }); return r.ok; } catch { return false; }
}
export async function newLinkCodes(): Promise<{ edit: string; view: string; editHash: string; viewHash: string }> {
  const edit = randomCode(18), view = randomCode(18);
  return { edit, view, editHash: await sha256hex(edit), viewHash: await sha256hex(view) };
}
