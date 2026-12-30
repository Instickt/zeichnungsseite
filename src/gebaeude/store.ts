/** Zustand der Gebäudeplanung: Gebäude, Auswahl, Rückgängig und Autospeicher. Alles andere hört auf `on`. */
import { level, type Room } from "./geo";
import { emptyHouse, findElement, hasWork, parse, readHouse, removeElements, serialize, type House, type Item, type Part } from "./model";
import type { PlanOpts } from "./plan2d";
import type { ShowMode } from "./view3d";

export type ViewKind = "2d" | "both" | "3d";
export const DB = "bkb-gebaeude", KEY = "current";
export function idb(): Promise<IDBDatabase> { return new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
export async function idbSet(k: string, v: string | null): Promise<void> { const db = await idb(); await new Promise<void>((res, rej) => { const t = db.transaction("kv", "readwrite"); if (v === null) t.objectStore("kv").delete(k); else t.objectStore("kv").put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); db.close(); }
export async function idbGet(k: string): Promise<string | null> { const db = await idb(); const v = await new Promise<string | null>((res) => { const r = db.transaction("kv").objectStore("kv").get(k); r.onsuccess = () => res((r.result as string | undefined) ?? null); r.onerror = () => res(null); }); db.close(); return v; }

export type Why = "haus" | "auswahl" | "ansicht" | "ziehen";
interface Step { t: string; m: number }
class Store {
  h: House = emptyHouse(); assets: Record<string, string> = {}; readonly images = new Map<string, HTMLImageElement>();
  active = this.h.ground; sel = new Set<string>(); /** angeklickter Raum */ room: string | null = null; /** angeklickte Wandseite in 3D */ face: { wall: string; side: 1 | -1 } | null = null;
  view: ViewKind = "both"; mode: ShowMode = "offen"; month = 6; hour = 14; readOnly = false;
  opts: PlanOpts = { floor: true, dims: true, items: true, lines: true, below: false, grid: true, roof: false, stamps: true };
  private undos: Step[] = []; private redos: Step[] = []; private last = { key: "", at: 0 }; private parts = new Map<string, Part>(); private subs: ((w: Why) => void)[] = []; private pend: Step | null = null;
  /** im gemeinsamen Raum: bis wohin fremde Änderungen schon eingearbeitet sind, und wie man sie in einen alten Stand nachträgt */ mark: () => number = () => 0; rebase: (h: House, from: number) => House = (h) => h;
  on(f: (w: Why) => void): void { this.subs.push(f); }
  tell(w: Why): void { for (const f of this.subs) f(w); }
  /** Stand für Rückgängig; Leitungen kommen aus dem Leitungsplan und gehören nicht dazu */
  private snap(): Step { for (const p of this.h.parts) this.parts.set(p.id, p); return { t: JSON.stringify({ ...this.h, lines: [], parts: this.h.parts.map((p) => p.id) }), m: this.mark() }; }
  private restore(q: Step): void { const o = JSON.parse(q.t) as House & { parts: unknown }, { lines, link } = this.h; this.h = { ...o, lines, link, parts: (o.parts as unknown as string[]).flatMap((i) => this.parts.get(i) ?? []) }; if (q.m !== this.mark()) { this.h = this.rebase(this.h, q.m); this.h.lines = lines; } this.tidy(); }
  /** Änderung mit Rückgängig-Schritt; gleiche `key` kurz hintereinander zählen als ein Schritt */
  edit(f: (h: House) => void, key = ""): boolean {
    if (this.readOnly) { this.locked(); return false; } const now = Date.now(); if (!key || key !== this.last.key || now - this.last.at > 1500) { this.undos.push(this.snap()); if (this.undos.length > 150) this.undos.shift(); } this.last = { key, at: now }; this.redos.length = 0; f(this.h); this.tidy(); this.tell("haus"); return true;
  }
  locked: () => void = () => {};
  /** Ziehen: Anfang merken, zwischendurch frei ändern, am Ende ein Schritt */
  begin(): boolean { if (this.readOnly) { this.locked(); return false; } this.pend = this.snap(); return true; }
  drag(f: (h: House) => void): void { f(this.h); this.tell("ziehen"); }
  end(ok = true): void { const p = this.pend; this.pend = null; if (p === null) return; if (!ok) { this.restore(p); this.tell("haus"); return; } if (p.t === this.snap().t) { this.tell("ansicht"); return; } this.undos.push(p); this.redos.length = 0; this.last.key = ""; this.tidy(); this.tell("haus"); }
  get dragging(): boolean { return this.pend !== null; }
  undo(): void { const t = this.undos.pop(); if (!t || this.readOnly) return; this.redos.push(this.snap()); this.restore(t); this.last.key = ""; this.tell("haus"); }
  redo(): void { const t = this.redos.pop(); if (!t || this.readOnly) return; this.undos.push(this.snap()); this.restore(t); this.last.key = ""; this.tell("haus"); }
  /** noch ganz leer und unberührt? Dann gibt es nichts zu sichern */
  get blank(): boolean { return !this.canUndo && !this.canRedo && !this.h.meta.name && !hasWork(this.h); }
  get canUndo(): boolean { return this.undos.length > 0; } get canRedo(): boolean { return this.redos.length > 0; }
  /** Rückgängig-Schritte beiseitelegen (gemeinsamer Raum) und zurückholen */
  takeUndo(): unknown { const u = [this.undos, this.redos]; this.undos = []; this.redos = []; this.last.key = ""; return u; }
  putUndo(u: unknown): void { [this.undos, this.redos] = u as [Step[], Step[]]; this.last.key = ""; }
  forget(): void { this.undos.length = this.redos.length = 0; this.last.key = ""; }
  private tidy(): void { if (!this.h.storeys.some((s) => s.id === this.active)) this.active = this.h.ground; for (const id of this.sel) if (!findElement(this.h, id) && !this.h.lines.some((l) => l.id === id)) this.sel.delete(id); if (this.room && !this.roomNow()) this.room = null; }
  /** `keep`: Rückgängig holt das alte Gebäude zurück, deshalb bleiben auch seine Bilder (gespeichert werden nur benutzte) */
  load(h: House, assets: Record<string, string> = {}, keep = false): void { if (keep) { this.undos.push(this.snap()); this.redos.length = 0; } else this.forget(); this.h = h; this.assets = keep ? { ...this.assets, ...assets } : { ...assets }; this.active = h.ground; this.sel.clear(); this.room = null; this.loadImages(); this.tell("haus"); }
  /** Stand aus dem gemeinsamen Raum */
  adopt(h: House): void { this.h = h; this.last.key = ""; this.tidy(); this.loadImages(); this.tell("haus"); }
  loadImages(): void { for (const [k, v] of Object.entries(this.assets)) if (!this.images.has(k) || this.images.get(k)!.src !== v) { const i = new Image(); i.onload = () => this.tell("ansicht"); i.src = v; this.images.set(k, i); } }
  text(): string { return serialize({ house: this.h, assets: this.assets }); }
  read(t: string): { house: House; assets: Record<string, string> } { return parse(t); }
  check(): House { return readHouse(JSON.parse(JSON.stringify(this.h))); }

  select(ids: Iterable<string> = [], room: string | null = null): void { this.sel = new Set(ids); if (this.sel.size === 1) { const [id] = this.sel, a = this.h.walls.find((w) => w.id === id)?.arc; if (a) for (const w of this.h.walls) if (w.arc === a) this.sel.add(w.id); } this.room = room; this.face = null; this.tell("auswahl"); }
  roomNow(): Room | null { return this.room ? (level(this.h, this.active).rooms.find((r) => r.key === this.room) ?? null) : null; }
  storey(id: string): void { if (this.active === id) return; this.active = id; this.sel.clear(); this.room = null; this.tell("auswahl"); }
  one<T>(list: T[]): T | null { return this.sel.size === 1 ? (list.find((x) => this.sel.has((x as { id: string }).id)) ?? null) : null; }
  items(): Item[] { return this.h.items.filter((i) => this.sel.has(i.id)); }
  remove(): number { const n = this.sel.size; if (!n) return 0; const ids = new Set(this.sel); this.edit((h) => removeElements(h, ids)); return n; }
}
export const S = new Store();
/** Angaben zu einem Raum ändern; legt sie an, wenn es noch keine gibt */
export function setRoom(h: House, storey: string, r: Room, f: Partial<import("./model").RoomInfo>): void {
  let i = h.rooms.find((x) => x.id === r.key); if (!i) { i = { id: `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, storey, at: { x: Math.round(r.center.x), y: Math.round(r.center.y) } }; h.rooms.push(i); if (S.room === r.key) S.room = i.id; } Object.assign(i, f); for (const k of Object.keys(f) as (keyof typeof i)[]) if (i[k] === undefined) delete i[k];
}
