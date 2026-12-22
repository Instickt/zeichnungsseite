/**
 * „Für Gast freigeben“: hält je freigegebenem Ast die Verbindung zum Gast-Raum und gleicht ihn mit dem
 * gemeinsamen Raum ab (Regeln dafür in guest.ts).
 *  - Gerät des Besitzers: gleicht in beide Richtungen ab. Seine Zugangs-Codes bleiben auf diesem Gerät.
 *  - alle anderen im Raum: sehen nur zu (Code zum Ansehen steht am Ast). So sieht jeder, welche Gäste da sind,
 *    und ihre Beiträge kommen auch an, wenn der Besitzer gerade nicht da ist.
 */
import { RoomClient, createRoom, roomAdmin, roomInfo, type Peer, type Rules } from "../live/client";
import { LIVE } from "../live/config";
import { randomCode, sha256hex, type RoomLink } from "../live/crypto";
import { operatorPubKey } from "../live/operator";
import { loadSaved, type LiveSession } from "../live/session";
import { applyChanges, diffLocal, emptyState, packState, unpackState, type Change, type Entry, type SyncState } from "../live/sync";
import { BRIDGE, MAX_GUESTS, acceptGuest, branchForGuests, carrier, doorOf, pushToGuests, type Gone } from "./guest";
import type { GuestDoor } from "./model";

export interface Share { room: string; key: string; owner: string; edit: string; /** fehlt bei Freigaben aus der ersten Fassung */ view?: string; title: string }
type Shares = Record<string, Share>;
const PRE = "bkbcadx.live.guests.";
const RULES: Rules = { editing: true, chat: "aus", voice: "aus", max: MAX_GUESTS, guest: true };
/** gelöschter Ast: so lange bleibt die Freigabe noch, falls er mit Rückgängig zurückkommt */
const GRACE = 20_000;

function load(room: string): Shares { try { return JSON.parse(localStorage.getItem(PRE + room) ?? "{}") as Shares; } catch { return {}; } }
function store(room: string, s: Shares): void {
  try { if (Object.keys(s).length) localStorage.setItem(PRE + room, JSON.stringify(s)); else localStorage.removeItem(PRE + room); } catch { /* voll */ }
}
/** Namen der stillen Verbindungen im Gast-Raum (stehen dort nicht in der Liste) */
export const MAIN_NAME = "Haupt-Mindmap", WATCH_NAME = "Zuschauer";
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
  constructor(readonly topic: string, readonly link: RoomLink, private hub: GuestShares) {
    this.client = new RoomClient(LIVE.api, link, {
      hello: (h) => {
        this.g = unpackState(h.snap as ReturnType<typeof packState>);
        for (const o of h.ops) if (o) applyChanges(this.g, (o as { ch: Change[] }).ch ?? []);
        this.rules = h.rules; this.peers = h.peers; this.ready = true;
        if (hub.own && h.ops.length > 150) void this.client.snap(packState(this.g));
        hub.peersChanged(); hub.schedule();
      },
      op: (d) => { applyChanges(this.g, (d as { ch: Change[] }).ch ?? []); hub.schedule(); },
      ack: () => {},
      peers: (p) => { this.peers = p; hub.peersChanged(); },
      rules: (r) => { this.rules = r; },
      chat: () => {}, rtc: () => {}, prop: () => {}, muted: () => {}, denied: () => {}, status: () => {},
      snapPlease: () => { if (hub.own) void this.client.snap(packState(this.g)); },
      end: (why) => { this.ready = false; this.peers = []; if (!hub.own) hub.shut(this.topic); else if (why === "gone") hub.lost(this.topic); },
    }, () => (hub.own || hub.session.can("edit") ? MAIN_NAME : WATCH_NAME), hub.own ? "haupt" : hub.session.me);
  }
  start(): void { void this.client.start(); }
  stop(): void { this.client.stop(); }
  get guests(): Peer[] { return this.peers.filter((p) => p.role === "edit"); }
  /** neuer Code nur zum Ansehen; der Gast-Link bleibt gültig */
  async viewCode(edit: string): Promise<string | null> {
    if (!this.ready || !this.client.online) return null;
    const view = randomCode(18), a = await sha256hex(edit), b = await sha256hex(view);
    if (!this.client.online) return null;
    this.client.relink(a, b); return view;
  }
  limit(max: number): void { if (this.ready && this.rules.max !== max) { this.rules = { ...this.rules, max }; this.client.rules(this.rules); } }
  sync(s: LiveSession): void {
    // gehört der Gast-Raum wirklich zu diesem Ast (und nicht zu einer Kopie davon)?
    if (!this.ready || !this.g.items.get(this.topic)?.e) return;
    let main = s.entries();
    const take = acceptGuest(main, (id) => s.isDeleted(id), this.topic, this.g, this.gone);
    if (take.size) { if (!s.inject(take)) return; main = s.entries(); }
    if (!this.hub.own) return;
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
  /** Gerät des Besitzers */
  readonly own: boolean;
  /** beendete Gast-Räume: nicht noch einmal versuchen */
  private closed = new Set<string>();
  private renewing = new Set<string>();
  constructor(readonly session: LiveSession, private toast: (m: string, error?: boolean) => void) {
    this.own = !session.operator && !!session.saved.owner;
    session.onState = () => this.schedule();
    if (!this.own) { this.schedule(); return; }
    this.shares = load(this.room);
    // Raum in zwei Fenstern offen: nur eines gleicht ab
    const go = () => { if (this.stopped) return; for (const id of Object.keys(this.shares)) this.connect(id); this.schedule(); };
    if (navigator.locks) void navigator.locks.request(PRE + this.room, () => { go(); return this.stopped ? undefined : new Promise<void>((r) => (this.release = r)); }); else go();
  }
  private get room(): string { return this.session.saved.link.room; }
  get list(): [string, Share][] { return Object.entries(this.shares); }
  get(id: string): Share | undefined { return this.shares[id]; }
  guests(id: string): Peer[] { return this.bridges.get(id)?.guests ?? []; }
  /** alle Gäste, die gerade da sind, mit ihrem Ast */
  get all(): (Peer & { topic: string })[] { return [...this.bridges.values()].flatMap((b) => b.guests.map((p) => ({ ...p, topic: b.topic }))); }
  get total(): number { let n = 0; for (const b of this.bridges.values()) n += b.guests.length; return n; }

  private connect(id: string, link = ownerLink(this.shares[id])): void { if (this.bridges.has(id)) return; const b = new Bridge(id, link, this); this.bridges.set(id, b); b.start(); }
  peersChanged(): void {
    // zusammen höchstens MAX_GUESTS, egal in welchem Ast
    if (!this.own) { this.onUi(); return; }
    const free = Math.max(0, MAX_GUESTS - this.total);
    for (const b of this.bridges.values()) b.limit(b.guests.length + free);
    this.onUi();
  }
  schedule(): void { if (!this.timer && !this.stopped) this.timer = window.setTimeout(() => { this.timer = 0; this.run(); }, 40); }
  private run(): void {
    const s = this.session;
    if (this.stopped || !s.loaded || !s.online) return;
    if (!this.own) { this.watch(); return; }
    if (!s.canEdit) return;
    s.flush();
    const main = s.entries();
    // Markierung „für Gast freigegeben“ passend halten
    const flags = new Map<string, Entry | null>();
    for (const [id, e] of main) {
      const f = (e.f ?? {}) as Record<string, unknown>;
      const share = this.shares[id], gs: 1 | GuestDoor = share?.view ? { r: share.room, k: share.key, v: share.view } : 1;
      if (share && !share.view) void this.renew(id);
      if (share) { if (JSON.stringify(f.gs) !== JSON.stringify(gs)) flags.set(id, { ...e, f: { ...f, gs } }); }
      else if (f.gs) { const { gs: _gs, ...rest } = f; flags.set(id, { ...e, f: rest }); }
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
  /** Freigabe aus der ersten Fassung: den Code zum Ansehen nachholen */
  private async renew(id: string): Promise<void> {
    const s = this.shares[id], b = this.bridges.get(id);
    if (!s || !b || this.renewing.has(id)) return;
    this.renewing.add(id);
    const view = await b.viewCode(s.edit);
    this.renewing.delete(id);
    if (view && this.shares[id] === s) { s.view = view; store(this.room, this.shares); this.schedule(); }
  }
  /** Nicht der Besitzer: Gast-Räume mitlesen; ist er nicht da, trägt einer von uns die Beiträge ein */
  private watch(): void {
    const s = this.session, main = s.entries(), doors = new Map<string, GuestDoor>();
    for (const [id, e] of main) { const d = doorOf(e); if (d && !this.closed.has(id + d.r + d.v)) doors.set(id, d); }
    let less = false;
    for (const [id, b] of this.bridges) { const d = doors.get(id); if (!d || d.r !== b.link.room || d.v !== b.link.token) { b.stop(); this.bridges.delete(id); less = true; } }
    for (const [id, d] of doors) this.connect(id, { room: d.r, key: d.k, token: d.v });
    if (less) this.onUi();
    if (!s.canEdit || carrier(s.peers, s.rules) !== s.you) return;
    s.flush();
    for (const b of this.bridges.values()) b.sync(s);
  }
  /** mitgelesener Gast-Raum ist beendet */
  shut(id: string): void {
    const b = this.bridges.get(id); if (!b) return;
    this.closed.add(id + b.link.room + b.link.token);
    b.stop(); this.bridges.delete(id); this.onUi();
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
    this.shares[id] = { room: r.room, key: r.key, owner: r.owner, edit: r.edit, view: r.view, title };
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
