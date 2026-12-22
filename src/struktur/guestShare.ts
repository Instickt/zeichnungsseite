/**
 * „Für Gast freigeben“ auf dem Gerät des Besitzers: hält je freigegebenem Ast die Verbindung zum Gast-Raum
 * und gleicht ihn mit dem gemeinsamen Raum ab (Regeln dafür in guest.ts). Die Zugangs-Codes der Gast-Räume
 * bleiben auf diesem Gerät und stehen nicht im gemeinsamen Raum.
 */
import { RoomClient, createRoom, roomAdmin, roomInfo, type Peer, type Rules } from "../live/client";
import { LIVE } from "../live/config";
import type { RoomLink } from "../live/crypto";
import { operatorPubKey } from "../live/operator";
import { loadSaved, type LiveSession } from "../live/session";
import { applyChanges, diffLocal, emptyState, packState, unpackState, type Change, type Entry, type SyncState } from "../live/sync";
import { BRIDGE, MAX_GUESTS, acceptGuest, branchForGuests, pushToGuests, type Gone } from "./guest";

export interface Share { room: string; key: string; owner: string; edit: string; title: string }
type Shares = Record<string, Share>;
const PRE = "bkbcadx.live.guests.";
const RULES: Rules = { editing: true, chat: "aus", voice: "aus", max: MAX_GUESTS, guest: true };
/** gelöschter Ast: so lange bleibt die Freigabe noch, falls er mit Rückgängig zurückkommt */
const GRACE = 20_000;

function load(room: string): Shares { try { return JSON.parse(localStorage.getItem(PRE + room) ?? "{}") as Shares; } catch { return {}; } }
function store(room: string, s: Shares): void {
  try { if (Object.keys(s).length) localStorage.setItem(PRE + room, JSON.stringify(s)); else localStorage.removeItem(PRE + room); } catch { /* voll */ }
}
const ownerLink = (s: Share): RoomLink => ({ room: s.room, key: s.key, token: s.owner });
/** Gast-Raum auf dem Server löschen; true = er ist weg */
async function closeRoom(s: Share, by: string): Promise<boolean> {
  if (await roomAdmin(LIVE.api, ownerLink(s), { action: "close", name: by })) return true;
  const i = await roomInfo(LIVE.api, ownerLink(s));
  return i === "gone" || !!i && "deleted" in i;
}
/** Hauptraum gelöscht oder von diesem Gerät entfernt: seine Gast-Links enden mit */
export async function sweepShares(by: string): Promise<void> {
  if (!LIVE.api) return;
  const rooms: string[] = [];
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (k.startsWith(PRE)) rooms.push(k.slice(PRE.length)); }
  for (const room of rooms) {
    const main = loadSaved(room);
    if (main && !main.gone) continue;
    const all = load(room);
    for (const [id, s] of Object.entries(all)) if (await closeRoom(s, by)) { delete all[id]; store(room, all); }
  }
}

class Bridge {
  private client: RoomClient;
  private g: SyncState = emptyState();
  private gone: Gone = new Map();
  private ready = false;
  peers: Peer[] = [];
  rules: Rules = RULES;
  constructor(readonly topic: string, share: Share, hub: GuestShares) {
    this.client = new RoomClient(LIVE.api, ownerLink(share), {
      hello: (h) => {
        this.g = unpackState(h.snap as ReturnType<typeof packState>);
        for (const o of h.ops) if (o) applyChanges(this.g, (o as { ch: Change[] }).ch ?? []);
        this.rules = h.rules; this.peers = h.peers; this.ready = true;
        if (h.ops.length > 150) void this.client.snap(packState(this.g));
        hub.peersChanged(); hub.schedule();
      },
      op: (d) => { applyChanges(this.g, (d as { ch: Change[] }).ch ?? []); hub.schedule(); },
      ack: () => {},
      peers: (p) => { this.peers = p; hub.peersChanged(); },
      rules: (r) => { this.rules = r; },
      chat: () => {}, rtc: () => {}, prop: () => {}, muted: () => {}, denied: () => {}, status: () => {},
      snapPlease: () => void this.client.snap(packState(this.g)),
      end: (why) => { this.ready = false; if (why === "gone") hub.lost(this.topic); },
    }, () => "Haupt-Mindmap", "haupt");
  }
  start(): void { void this.client.start(); }
  stop(): void { this.client.stop(); }
  get guests(): Peer[] { return this.peers.filter((p) => p.role !== "owner" && p.role !== "op"); }
  limit(max: number): void { if (this.ready && this.rules.max !== max) { this.rules = { ...this.rules, max }; this.client.rules(this.rules); } }
  sync(s: LiveSession): void {
    if (!this.ready) return;
    let main = s.entries();
    const take = acceptGuest(main, (id) => s.isDeleted(id), this.topic, this.g, this.gone);
    if (take.size) { if (!s.inject(take)) return; main = s.entries(); }
    const ch: Change[] = [];
    for (const [id, e] of pushToGuests(branchForGuests(main, this.topic), this.g)) ch.push([id, e, this.g.clock + 1 + ch.length, BRIDGE]);
    if (!ch.length || !this.client.online) return;
    applyChanges(this.g, ch);
    let part: Change[] = [], size = 0;
    const send = () => { if (part.length) void this.client.op(this.client.nextRef(), { ch: part }); part = []; size = 0; };
    for (const c of ch) { const n = JSON.stringify(c).length; if (size + n > 250_000) send(); part.push(c); size += n; }
    send();
  }
}

export class GuestShares {
  private shares: Shares = {};
  private bridges = new Map<string, Bridge>();
  private missing = new Map<string, number>();
  private timer = 0;
  private stopped = false;
  private release: () => void = () => {};
  /** Anzeige aktualisieren (Dialog, Markierung) */
  onUi: () => void = () => {};
  constructor(readonly session: LiveSession, private toast: (m: string, error?: boolean) => void) {
    this.shares = load(this.room);
    session.onState = () => this.schedule();
    // Raum in zwei Fenstern offen: nur eines gleicht ab
    const go = () => { if (this.stopped) return; for (const id of Object.keys(this.shares)) this.connect(id); this.schedule(); };
    if (navigator.locks) void navigator.locks.request(PRE + this.room, () => { go(); return this.stopped ? undefined : new Promise<void>((r) => (this.release = r)); }); else go();
  }
  private get room(): string { return this.session.saved.link.room; }
  get list(): [string, Share][] { return Object.entries(this.shares); }
  get(id: string): Share | undefined { return this.shares[id]; }
  guests(id: string): Peer[] { return this.bridges.get(id)?.guests ?? []; }
  get total(): number { let n = 0; for (const b of this.bridges.values()) n += b.guests.length; return n; }

  private connect(id: string): void { if (this.bridges.has(id)) return; const b = new Bridge(id, this.shares[id], this); this.bridges.set(id, b); b.start(); }
  peersChanged(): void {
    // zusammen höchstens MAX_GUESTS, egal in welchem Ast
    const free = Math.max(0, MAX_GUESTS - this.total);
    for (const b of this.bridges.values()) b.limit(b.guests.length + free);
    this.onUi();
  }
  schedule(): void { if (!this.timer && !this.stopped) this.timer = window.setTimeout(() => { this.timer = 0; this.run(); }, 40); }
  private run(): void {
    const s = this.session;
    if (this.stopped || !s.loaded || !s.online || !s.canEdit) return;
    s.flush();
    const main = s.entries();
    // Markierung „für Gast freigegeben“ passend halten
    const flags = new Map<string, Entry | null>();
    for (const [id, e] of main) {
      const f = (e.f ?? {}) as Record<string, unknown>;
      if (this.shares[id] && !f.gs) flags.set(id, { ...e, f: { ...f, gs: 1 } });
      else if (!this.shares[id] && f.gs) { const { gs: _gs, ...rest } = f; flags.set(id, { ...e, f: rest }); }
    }
    if (flags.size) s.inject(flags);
    for (const [id, b] of this.bridges) {
      if (main.has(id)) { this.missing.delete(id); b.sync(s); continue; }
      const since = this.missing.get(id) ?? Date.now();
      this.missing.set(id, since);
      if (Date.now() - since >= GRACE) void this.end(id).then((ok) => { if (ok) this.toast("Der freigegebene Ast ist gelöscht. Sein Gast-Link gilt nicht mehr."); });
      else window.setTimeout(() => this.schedule(), GRACE + 100);
    }
  }
  /** Ast freigeben → Gast-Raum anlegen */
  async share(id: string): Promise<Share> {
    const have = this.shares[id]; if (have) return have;
    this.session.flush();
    const flat = branchForGuests(this.session.entries(), id);
    const root = flat.get(id); if (!root) throw new Error("dieser Ast ist nicht mehr da");
    const st = emptyState(); diffLocal(st, flat, BRIDGE);
    const title = String((root.f as { text?: string }).text ?? "Ast");
    const r = await createRoom(LIVE.api, packState(st), RULES, `Gast: ${title}`, "mindmap", await operatorPubKey(LIVE.api));
    this.shares[id] = { room: r.room, key: r.key, owner: r.owner, edit: r.edit, title };
    store(this.room, this.shares);
    if (!this.stopped) { this.connect(id); this.schedule(); }
    return this.shares[id];
  }
  /** Freigabe beenden: Gast-Raum löschen, die Beiträge bleiben in der Mindmap */
  async end(id: string): Promise<boolean> {
    const s = this.shares[id]; if (!s) return true;
    if (!await closeRoom(s, this.session.name())) return false;
    this.lost(id, true); return true;
  }
  /** den Gast-Raum gibt es nicht mehr */
  lost(id: string, quiet = false): void {
    const s = this.shares[id]; if (!s) return;
    this.bridges.get(id)?.stop(); this.bridges.delete(id); this.missing.delete(id);
    delete this.shares[id]; store(this.room, this.shares);
    if (!quiet) this.toast(`Die Gast-Freigabe von „${s.title}“ ist beendet.`);
    this.schedule(); this.peersChanged();
  }
  stop(): void {
    this.stopped = true; clearTimeout(this.timer); this.session.onState = () => {};
    for (const b of this.bridges.values()) b.stop();
    this.bridges.clear(); this.release();
  }
}
