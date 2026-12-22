/**
 * Live-Sitzung: verbindet Raum (Server) und Dokument (Adapter) und merkt sich alles auf diesem Gerät,
 * damit man auch ohne Verbindung weiterarbeiten kann. Was ohne Verbindung geändert wurde, wird beim
 * Wiederverbinden erst gelb als Vorschau gezeigt („Übernehmen“ / „Verwerfen“).
 */
import { RoomClient, allowed, DEFAULT_RULES, type Ban, type ChatLine, type Deleted, type Peer, type Role, type RoomState, type Rules } from "./client";
import { linkHash, randomCode, type RoomLink } from "./crypto";
import type { RoomKind } from "./config";
import { applyChanges, cloneState, diffLocal, emptyState, liveEntries, packState, unpackState, type Change, type Entry, type SyncState } from "./sync";

export interface Adapter {
  flatten(): Map<string, Entry>;
  /** Stand zeigen; `mark` = Einträge, die gelb als Vorschau erscheinen */
  show(entries: Map<string, Entry>, mark?: Set<string>): void;
  title(): string;
  /** Titel aus dem Raum-Stand (ohne Angabe: Text des Hauptthemas) */
  titleOf?(entries: Map<string, Entry>): string;
}
export interface Saved {
  /** Bereich; fehlt = Mindmap (erste Räume) */
  kind?: RoomKind;
  v: 1; link: RoomLink; me: string; title: string; at: number; role?: Role;
  state: ReturnType<typeof packState>; offline: Change[]; unacked: Change[];
  owner?: string; links?: { edit: string; view: string };
  /** wann sich der Raum auf dem Server löscht (zuletzt bekannt); gone = schon gelöscht */
  expires?: number; gone?: boolean; deleted?: Deleted;
}
export interface RoomInfo { kind: RoomKind; room: string; title: string; role?: Role; hash: string; at: number; owner: boolean; expires: number; gone: boolean; deleted?: Deleted }
/** so lange bleibt ein Raum ohne Besuch (wie auf dem Server) */
export const KEEP_DAYS = 30;

const KEY = (room: string) => `bkbcadx.live.v1.${room}`;
/** Geräte-Kennung bleibt nach dem Rauswurf erhalten, sonst käme die gesperrte Person einfach wieder herein */
const PID = (room: string) => `bkbcadx.live.pid.${room}`;
const LIST = "bkbcadx.live.rooms";
/** so lange ohne Verbindung Geändertes geht still in den Raum; danach erst die gelbe Vorschau */
const SHORT_GAP = 60_000;
export function savedRooms(): RoomInfo[] {
  const out: RoomInfo[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)!;
    if (!k.startsWith("bkbcadx.live.v1.")) continue;
    try { const s = JSON.parse(localStorage.getItem(k)!) as Saved; out.push({ kind: s.kind ?? "mindmap", room: s.link.room, title: s.title, role: s.role, hash: linkHash(s.link), at: s.at, owner: !!s.owner, expires: s.expires ?? s.at + KEEP_DAYS * 864e5, gone: !!s.gone, deleted: s.deleted }); } catch { /* defekt */ }
  }
  return out.sort((a, b) => b.at - a.at);
}
function keptPid(room: string): string | null { try { return localStorage.getItem(PID(room)); } catch { return null; } }
export function loadSaved(room: string): Saved | null {
  try { const s = localStorage.getItem(KEY(room)); return s ? JSON.parse(s) as Saved : null; } catch { return null; }
}
/** Restzeit/gelöscht im gespeicherten Raum vermerken */
export function noteRoom(room: string, info: RoomState): void {
  const s = loadSaved(room); if (!s) return;
  if (info === "gone") s.gone = true;
  else if ("deleted" in info) { s.gone = true; s.deleted = info.deleted; }
  else { s.expires = info.expires; s.gone = false; }
  try { localStorage.setItem(KEY(room), JSON.stringify(s)); } catch { /* voll */ }
  if (s.gone) window.dispatchEvent(new CustomEvent("live-room-gone", { detail: room }));
}
export function forgetRoom(room: string): void { localStorage.removeItem(KEY(room)); window.dispatchEvent(new CustomEvent("live-room-forgotten", { detail: room })); }
/** Stand des Raums, wie er zuletzt auf diesem Gerät war (für „Als eigene Kopie speichern“) */
export const savedEntries = (s: Saved) => liveEntries(unpackState(s.state));
void LIST;

export class LiveSession {
  role: Role = "view";
  rules: Rules = { ...DEFAULT_RULES };
  peers: Peer[] = [];
  /** Sperrliste (nur Betreiber und Besitzer bekommen sie) */
  bans: Ban[] = [];
  you = "";
  chat: ChatLine[] = [];
  online = false;
  ended: string | null = null;
  /** gelbe Vorschau der Änderungen ohne Verbindung */
  preview: { candidate: SyncState; ids: Set<string>; changed: number; removed: number } | null = null;
  client: RoomClient;
  private state: SyncState;
  private offline: Change[];
  /** seit wann ohne Verbindung geändert wird (0 = aus einer früheren Sitzung → immer Vorschau) */
  offlineAt = 0;
  private unacked = new Map<number, Change[]>();
  private carry: Change[];
  private timer = 0;
  private saveTimer = 0;
  saved: Saved;
  /** Oberfläche aktualisieren (Leiste, Chat …) */
  onUi: (what: string, data?: unknown) => void = () => {};
  rtcHandler: (from: string, data: unknown) => void = () => {};
  imageHandler: (id: string) => void = () => {};
  propHandler: (from: string, data: unknown) => void = () => {};
  /** der Raum-Stand ist einmal gezeigt – vorher steht noch die eigene Datei da, die gehört nicht in den Raum */
  private ready = false;
  /** der Raum-Stand hat sich geändert (für freigegebene Äste) */
  onState: () => void = () => {};
  /** Abstimmungs-Vorschau offen: nichts ändern */
  voting = false;

  /** Betreiber-Aufsicht: sichtbar als „Betreiber“, kein Speichern als „mein Raum“ */
  readonly operator: boolean;
  constructor(api: string, link: RoomLink, private adapter: Adapter, readonly name: () => string, extra: Partial<Saved> = {}, operator = false) {
    this.operator = operator;
    const old = operator ? null : loadSaved(link.room);
    this.saved = { v: 1, link, me: old?.me ?? (operator ? null : keptPid(link.room)) ?? randomCode(6), title: old?.title ?? adapter.title(), at: Date.now(), role: old?.role, state: old?.state ?? packState(emptyState()), offline: old?.offline ?? [], unacked: old?.unacked ?? [], owner: old?.owner, links: old?.links, ...extra };
    if (link.token !== old?.link.token && old) this.saved.link = link;
    this.state = unpackState(this.saved.state);
    this.offline = this.saved.offline;
    this.carry = this.saved.unacked;
    if (operator) this.role = "op";
    else if (this.saved.role) this.role = this.saved.role;
    this.client = new RoomClient(api, link, {
      hello: (h) => this.onHello(h),
      op: (d) => this.onOp(d as { ch: Change[] }),
      ack: (ref) => { this.unacked.delete(ref); this.persist(); },
      peers: (p) => { this.peers = p; this.onUi("peers"); },
      rules: (r) => { this.rules = r; this.onUi("rules"); },
      chat: (c) => { this.chat.push(c); this.onUi("chat", c); },
      rtc: (f, d) => this.rtcHandler(f, d),
      image: (id) => this.imageHandler(id),
      prop: (f, d) => this.propHandler(f, d),
      snapPlease: () => void this.client.snap(packState(this.state)),
      denied: (w) => this.onUi("denied", w),
      status: (s) => { this.online = s === "online"; this.onUi("status"); },
      bans: (b) => { this.bans = b; this.onUi("bans"); },
      kicked: () => this.onUi("kicked"),
      end: (why) => {
        this.ended = why; this.online = false;
        if (why === "kicked" && !operator) try { localStorage.setItem(PID(link.room), this.saved.me); } catch { /* voll */ }
        if (why === "gone") noteRoom(this.saved.link.room, this.client.deleted ? { deleted: this.client.deleted } : "gone");
        this.onUi("end", why);
      },
      muted: () => this.onUi("muted"),
    }, name, this.saved.me, operator);
  }
  /** meine eigenen Einzelrechte (vom Besitzer gesetzt) */
  get myPerm() { return this.peers.find((p) => p.id === this.you)?.perm ?? null; }
  can(what: "edit" | "chat" | "voice"): boolean { return allowed(this.role, what, this.rules, this.myPerm); }
  start(): Promise<void> {
    // sofort den zuletzt bekannten Stand zeigen (auch ohne Verbindung)
    const e = liveEntries(this.state);
    if (e.size) { this.adapter.show(e); this.ready = true; }
    return this.client.start();
  }
  get canEdit(): boolean { return this.ready && !this.ended && !this.preview && !this.voting && this.can("edit"); }
  get me(): string { return this.saved.me; }

  /** vom Dokument: es wurde etwas geändert (gesammelt, höchstens alle 0,2 s verschickt) */
  changed(): void {
    if (!this.canEdit) return;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.flush(), 200);
  }
  flush(): void {
    clearTimeout(this.timer);
    if (!this.canEdit) return;
    const ch = diffLocal(this.state, this.adapter.flatten(), this.me);
    if (!ch.length) return;
    if (this.client.online) void this.sendOp(ch);
    else this.keepOffline(ch);
    this.persist();
    this.onState();
  }
  /** Änderungen von außen (Beiträge der Gäste) in den Raum geben; false = geht gerade nicht, später noch einmal */
  inject(items: Map<string, Entry | null>): boolean {
    this.flush();
    if (!this.canEdit || !this.client.online) return false;
    const ch: Change[] = [];
    for (const [id, e] of items) {
      if (JSON.stringify(this.state.items.get(id)?.e ?? null) === JSON.stringify(e)) continue;
      ch.push([id, e, this.state.clock + 1 + ch.length, this.me]);
    }
    if (!ch.length) return true;
    applyChanges(this.state, ch);
    void this.sendOp(ch);
    this.adapter.show(liveEntries(this.state));
    this.persist(); this.onUi("remote");
    this.changed();
    return true;
  }
  private keepOffline(ch: Change[]): void {
    if (!this.offline.length) this.offlineAt = Date.now();
    this.offline.push(...ch);
  }
  private async sendOp(ch: Change[]): Promise<void> {
    // viel auf einmal (z. B. eine eingefügte Datei): in mehreren Nachrichten schicken
    let part: Change[] = [], size = 0;
    for (const c of ch) {
      const n = JSON.stringify(c).length;
      if (part.length && size + n > 250_000) { await this.sendPart(part); part = []; size = 0; }
      part.push(c); size += n;
    }
    if (part.length) await this.sendPart(part);
  }
  private async sendPart(ch: Change[]): Promise<void> {
    // schon vor dem Verschicken vormerken: kommt genau jetzt ein neuer Gesamtstand, geht die Änderung nicht verloren
    const ref = this.client.nextRef();
    this.unacked.set(ref, ch);
    if (await this.client.op(ref, { ch })) return;
    // inzwischen mit einem Gesamtstand schon nachgereicht? dann ist nichts mehr zu tun
    if (this.unacked.delete(ref)) this.keepOffline(ch);
    this.persist();
  }

  private onHello(h: { expires?: number; you: string; role: Role; rules: Rules; snap: unknown; ops: unknown[]; chat: ChatLine[]; peers: Peer[] }): void {
    this.flush();
    this.you = h.you; this.role = this.operator ? "op" : h.role; this.rules = h.rules; this.peers = h.peers; this.chat = h.chat;
    this.saved.role = h.role;
    if (h.expires) { this.saved.expires = h.expires; this.saved.gone = false; }
    const server = unpackState(h.snap as ReturnType<typeof packState>);
    for (const o of h.ops) if (o) applyChanges(server, (o as { ch: Change[] }).ch ?? []);
    // unterwegs verlorene, schon verschickte Änderungen still nachreichen
    const resend = [...this.carry, ...[...this.unacked.values()].flat()];
    this.unacked.clear(); this.carry = [];
    if (resend.length && this.can("edit")) { applyChanges(server, resend); void this.sendOp(resend); }
    // ohne Verbindung Geändertes: nach kurzem Aussetzer still in den Raum, sonst als gelbe Vorschau zeigen.
    // Hat inzwischen jemand dasselbe geändert, wird immer gefragt.
    const latest = new Map<string, Entry | null>(), clocks = new Map<string, number>();
    for (const [id, e, c] of this.offline) { latest.set(id, e); clocks.set(id, c); }
    const quick = this.operator || this.offlineAt > 0 && Date.now() - this.offlineAt < SHORT_GAP
      && [...clocks].every(([id, c]) => { const x = server.items.get(id); return !x || x.by === this.me || x.c < c; });
    this.offline = []; this.offlineAt = 0;
    const cand = cloneState(server);
    const ids = new Set<string>(); let changed = 0, removed = 0;
    const restamped: Change[] = [];
    for (const [id, e] of latest) {
      const cur = cand.items.get(id);
      if (JSON.stringify(cur?.e ?? null) === JSON.stringify(e)) continue;
      if (e === null && !cur?.e) continue;
      restamped.push([id, e, ++cand.clock, this.me]);
      if (e) { ids.add(id); changed++; } else removed++;
    }
    applyChanges(cand, restamped);
    this.state = server;
    if (restamped.length && quick && this.can("edit")) {
      this.state = cand; this.preview = null;
      void this.sendOp(restamped);
      this.adapter.show(liveEntries(cand));
    } else if (restamped.length && this.can("edit")) {
      this.preview = { candidate: cand, ids, changed, removed };
      this.adapter.show(liveEntries(cand), ids);
    } else {
      this.preview = null;
      this.adapter.show(liveEntries(server));
    }
    this.ready = true;
    if (h.ops.length > 150 && this.can("edit")) void this.client.snap(packState(this.state));
    this.persist();
    this.onUi("hello"); this.onState();
  }
  /** Vorschau übernehmen (true) oder verwerfen (false) */
  settlePreview(take: boolean): void {
    const p = this.preview; if (!p) return;
    this.preview = null;
    if (take) {
      const ch: Change[] = [];
      for (const [id, v] of p.candidate.items) { const cur = this.state.items.get(id); if (!cur || cur.c !== v.c || cur.by !== v.by) ch.push([id, v.e, v.c, v.by]); }
      this.state = p.candidate;
      if (ch.length) void this.sendOp(ch);
    }
    this.adapter.show(liveEntries(this.state));
    this.persist();
    this.onUi("preview"); this.onState();
  }
  private onOp(d: { ch: Change[] }): void {
    this.flush();
    if (this.preview) { applyChanges(this.preview.candidate, d.ch ?? []); applyChanges(this.state, d.ch ?? []); this.adapter.show(liveEntries(this.preview.candidate), this.preview.ids); this.persist(); return; }
    if (applyChanges(this.state, d.ch ?? [])) { this.adapter.show(liveEntries(this.state)); this.persist(); this.onUi("remote"); this.onState(); }
  }

  persist(): void {
    if (this.left || this.operator) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.persistNow(), 150);
  }
  /** Titel des Raums = Text des Hauptthemas im Raum-Stand (nicht der gerade gezeigten Datei) */
  private roomTitle(): string {
    if (this.adapter.titleOf) return this.adapter.titleOf(liveEntries(this.state)) || this.saved.title;
    for (const v of this.state.items.values()) if (v.e && v.e.p === null) { const t = (v.e.f as { text?: unknown } | undefined)?.text; if (typeof t === "string" && t) return t; }
    return this.saved.title;
  }
  persistNow(): void {
    clearTimeout(this.saveTimer);
    if (this.left || this.operator) return;
    if (this.ended === "gone" || this.ended === "relink" || this.ended === "kicked" || this.ended === "link") return;
    this.saved.state = packState(this.state);
    this.saved.offline = this.offline;
    this.saved.unacked = [...this.unacked.values()].flat();
    this.saved.title = this.roomTitle();
    this.saved.at = Date.now();
    try { localStorage.setItem(KEY(this.saved.link.room), JSON.stringify(this.saved)); } catch { /* voll/privat */ }
  }
  entries(): Map<string, Entry> { return liveEntries(this.state); }
  /** im Raum gelöscht (Grabstein)? */
  isDeleted(id: string): boolean { const v = this.state.items.get(id); return !!v && !v.e; }
  /** Personen im Raum; im Gast-Raum ohne die Verbindungen zur Haupt-Mindmap */
  get people(): Peer[] { return this.rules.guest ? this.peers.filter((p) => p.role !== "owner" && p.role !== "view") : this.peers; }
  /** steht der Raum-Stand schon da (und nicht noch die eigene Datei)? */
  get loaded(): boolean { return this.ready; }
  private left = false;
  leave(): void { this.flush(); this.persistNow(); this.left = true; clearTimeout(this.timer); this.client.stop(); }
}
