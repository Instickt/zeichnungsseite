/**
 * Einen Ast der gemeinsamen Mindmap für Gäste freigeben.
 *
 * Der Gast bekommt einen eigenen, getrennt verschlüsselten Raum, in dem nur dieser Ast liegt. Vom Rest der
 * Mindmap erreicht sein Gerät nie etwas. Das Gerät des Besitzers gleicht die beiden Räume ab:
 *  - Haupt-Mindmap → Gast-Raum: der Ast, wie er gerade ist.
 *  - Gast-Raum → Haupt-Mindmap: nur eigene Punkte des Gasts (neu, geändert, gelöscht). Änderungen an fremden
 *    Punkten werden nicht übernommen und im Gast-Raum zurückgesetzt.
 */
import type { Entry, SyncState } from "../live/sync";
import { allowed, type Peer, type Rules } from "../live/client";
import { cleanTopic, type GuestDoor, type StrukturDoc, type Topic, type ViewKind } from "./model";
import { buildDoc, flattenDoc } from "./liveDoc";

/** so viele Gäste dürfen zusätzlich zu den Personen im Raum gleichzeitig da sein */
export const MAX_GUESTS = 3;
/** Absender des Abgleichs. Kleinstes Zeichen: bei gleicher Uhr gewinnt, was der Gast gerade tippt. */
export const BRIDGE = "!";
/** so viele Punkte nimmt ein Ast von Gästen höchstens an */
const MAX_ITEMS = 500;

type Fields = Record<string, unknown> & { gast?: Topic["gast"] };
const fields = (e: Entry | null | undefined): Fields => (e?.f ?? {}) as Fields;
const gastOf = (e: Entry | null | undefined) => fields(e).gast;
const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);

/** Vergleich ohne Rücksicht auf die Reihenfolge der Angaben */
function canon(x: unknown): string {
  if (x && typeof x === "object" && !Array.isArray(x)) return `{${Object.keys(x).sort().map((k) => `${k}:${canon((x as Entry)[k])}`).join(",")}}`;
  return JSON.stringify(x) ?? "";
}
const childMap = (m: Map<string, Entry>) => {
  const kids = new Map<string, string[]>();
  for (const [id, e] of m) if (typeof e.p === "string") (kids.get(e.p) ?? kids.set(e.p, []).get(e.p)!).push(id);
  for (const l of kids.values()) l.sort((a, b) => num(m.get(a)!.o) - num(m.get(b)!.o) || (a < b ? -1 : 1));
  return kids;
};
/** Ast mit allem darunter */
function subtree(m: Map<string, Entry>, id: string): Set<string> {
  const out = new Set<string>(), kids = childMap(m);
  const go = (x: string) => { if (out.has(x) || !m.has(x)) return; out.add(x); for (const c of kids.get(x) ?? []) go(c); };
  go(id);
  return out;
}

/** So sieht der freigegebene Ast im Gast-Raum aus */
export function branchForGuests(main: Map<string, Entry>, branch: string): Map<string, Entry> {
  const out = new Map<string, Entry>();
  for (const id of subtree(main, branch)) {
    const e = main.get(id)!, { gs: _gs, gr: _gr, gast, ...f } = fields(e);
    if (id === branch) out.set(id, { p: null, o: 0, f: { ...f, gr: 1 } });
    else out.set(id, { p: e.p, o: e.o, f: { ...f, ...(gast ? { gast: { id: gast.id, n: gast.n } } : {}) } });
  }
  return out;
}

/** Zugang zum Gast-Raum, wie er am freigegebenen Ast steht (null = keiner oder unbrauchbar) */
export function doorOf(e: Entry | null | undefined): GuestDoor | null {
  const g = fields(e).gs as Partial<GuestDoor> | undefined, ok = (x: unknown): x is string => typeof x === "string" && /^[\w-]{4,80}$/.test(x);
  return g && typeof g === "object" && ok(g.r) && ok(g.k) && ok(g.v) ? { r: g.r, k: g.k, v: g.v } : null;
}
/**
 * Wer trägt die Beiträge der Gäste in die Haupt-Mindmap ein? Immer genau einer: der Besitzer, solange er da ist,
 * sonst der Erste, der bearbeiten darf.
 */
export function carrier(peers: Peer[], rules: Rules): string | null {
  const first = (l: Peer[]) => l.map((p) => p.id).sort()[0] ?? null;
  return first(peers.filter((p) => p.role === "owner")) ?? first(peers.filter((p) => allowed(p.role, "edit", rules, p.perm)));
}

/** eine schon übernommene Löschung durch den Gast (damit er sie rückgängig machen kann) */
export type Gone = Map<string, { by: string; c: number }>;

/** Beiträge der Gäste, die in die Haupt-Mindmap gehören (null = löschen) */
export function acceptGuest(main: Map<string, Entry>, dead: (id: string) => boolean, branch: string, guest: SyncState, gone: Gone): Map<string, Entry | null> {
  const out = new Map<string, Entry | null>();
  if (!main.has(branch)) return out;
  const inside = subtree(main, branch);
  const guestLive = new Map<string, Entry>();
  for (const [id, v] of guest.items) if (v.e) guestLive.set(id, v.e);
  let room = MAX_ITEMS - [...inside].filter((id) => gastOf(main.get(id))).length;
  const take = new Map<string, { e: Entry; by: string; c: number }>();
  for (const [id, v] of guest.items) {
    if (v.by === BRIDGE || id === branch || !v.e) continue;
    const cur = main.get(id), own = gastOf(cur);
    if (cur) { if (inside.has(id) && own?.id === v.by && v.c > num(own.c)) take.set(id, { e: v.e, by: v.by, c: v.c }); continue; }
    if (id.length > 40) continue;
    // in der Haupt-Mindmap gelöscht: bleibt gelöscht, außer der Gast macht seine eigene Löschung rückgängig
    if (dead(id)) { const g = gone.get(id); if (!g || g.by !== v.by || v.c <= g.c) continue; }
    if (room-- > 0) take.set(id, { e: v.e, by: v.by, c: v.c });
  }
  // Elternthema: im Ast und nicht im eigenen Unterast, sonst direkt an den freigegebenen Ast
  const parent = new Map<string, string>();
  const up = (id: string) => parent.get(id) ?? (take.has(id) ? null : (main.get(id)?.p as string | null) ?? null);
  for (const [id, t] of take) parent.set(id, typeof t.e.p === "string" && (inside.has(t.e.p) || take.has(t.e.p)) ? t.e.p : branch);
  for (const id of take.keys()) {
    const seen = new Set<string>(); let x: string | null = id;
    while (x && x !== branch && !seen.has(x)) { seen.add(x); x = up(x); }
    if (x !== branch) parent.set(id, branch);
  }
  const gk = childMap(guestLive);
  for (const [id, t] of take) {
    const cur = main.get(id), p = parent.get(id)!;
    let o = num(cur?.o);
    if (!cur || cur.p !== p || num(t.e.o) !== o) {
      // Platz: hinter dem Nachbarn, der im Gast-Raum davor steht
      const sib = gk.get(typeof t.e.p === "string" ? t.e.p : "") ?? [], i = sib.indexOf(id);
      let prev = -1, step = 1;
      for (let k = i - 1; k >= 0; k--, step++) { const m = main.get(sib[k]); if (m && m.p === p && !take.has(sib[k])) { prev = num(m.o); break; } }
      o = prev + (step / (step + 1));
    }
    const clean = cleanTopic({ ...fields(t.e), id, children: [], collapsed: false, fresh: false })!;
    const { id: _i, children: _c, ...f } = clean;
    const name = gastOf(t.e)?.n;
    const gs = fields(cur).gs;
    const e: Entry = { p, o, f: { ...f, ...(gs ? { gs } : {}), gast: { id: t.by, n: typeof name === "string" && name.trim() ? name.trim().slice(0, 24) : "Gast", c: t.c } } };
    out.set(id, e);
    gone.delete(id);
  }
  // Löschen: nur eigene Punkte, unter denen nichts Fremdes hängt
  const kids = childMap(main);
  const wants = (id: string): boolean => { const v = guest.items.get(id), own = gastOf(main.get(id)); return !!v && !v.e && v.by !== BRIDGE && own?.id === v.by && v.c > num(own.c); };
  const free = (id: string): boolean => (wants(id) || !!(take.has(id) && parent.get(id) !== main.get(id)?.p)) && (kids.get(id) ?? []).every(free);
  for (const id of inside) if (wants(id) && free(id)) { out.set(id, null); const v = guest.items.get(id)!; gone.set(id, { by: v.by, c: v.c }); }
  return out;
}

/** Was im Gast-Raum geändert werden muss, damit dort genau der Ast steht */
export function pushToGuests(want: Map<string, Entry>, guest: SyncState): Map<string, Entry | null> {
  const out = new Map<string, Entry | null>();
  if (!want.size) return out;
  const have = new Map<string, Entry>();
  for (const [id, v] of guest.items) if (v.e) have.set(id, v.e);
  const rest = (e: Entry) => canon({ p: e.p, f: e.f });
  for (const [id, e] of want) { const h = have.get(id); if (!h || rest(h) !== rest(e)) out.set(id, e); }
  for (const id of have.keys()) if (!want.has(id)) out.set(id, null);
  // Reihenfolge nur schicken, wo sie wirklich anders ist (sonst käme sie dem Tippenden in die Quere)
  const next = new Map(have);
  for (const [id, e] of out) if (e) next.set(id, e); else next.delete(id);
  const a = childMap(want), b = childMap(next);
  for (const [p, l] of a) if (l.join() !== (b.get(p) ?? []).join()) for (const id of l) if (have.get(id)?.o !== want.get(id)!.o) out.set(id, want.get(id)!);
  return out;
}

/* ---------- beim Gast selbst ---------- */
/** neue Punkte bekommen den Namen des Gasts */
export function tagNew(root: Topic, before: Map<string, Entry>, me: string, name: string): void {
  const go = (t: Topic) => { if (!before.has(t.id)) t.gast = { id: me, n: name }; t.children.forEach(go); };
  go(root);
}
/** darf der Gast das? true = nur eigene Punkte neu, geändert oder gelöscht (Reihenfolge der anderen zählt nicht) */
export function guestMay(before: Map<string, Entry>, after: Map<string, Entry>, me: string): boolean {
  const mine = (e: Entry | undefined) => gastOf(e)?.id === me;
  for (const [id, e] of before) {
    const n = after.get(id);
    if (!n) { if (!mine(e)) return false; continue; }
    if (canon({ p: e.p, f: e.f }) !== canon({ p: n.p, f: n.f }) && !(mine(e) && mine(n))) return false;
  }
  for (const [id, e] of after) if (!before.has(id) && !mine(e)) return false;
  return true;
}
/** Rückgängig beim Gast: nur eigene Punkte gehen zurück, was andere inzwischen gemacht haben, bleibt */
export function guestRestore(cur: StrukturDoc, old: StrukturDoc, me: string, view: ViewKind): StrukturDoc {
  const now = flattenDoc(cur), was = flattenDoc(old), out = new Map(now);
  const mine = (e: Entry | undefined) => gastOf(e)?.id === me;
  const kids = childMap(now);
  const allMine = (id: string): boolean => mine(now.get(id)) && (kids.get(id) ?? []).every(allMine);
  for (const [id, e] of was) if (mine(e) && (typeof e.p !== "string" || now.has(e.p) || mine(was.get(e.p)))) out.set(id, e);
  for (const id of now.keys()) if (!was.has(id) && allMine(id)) out.delete(id);
  const open = new Map<string, boolean>();
  const go = (t: Topic) => { if (t.collapsed) open.set(t.id, true); t.children.forEach(go); };
  go(cur.root);
  return buildDoc(out, view, (id) => (open.has(id) ? { collapsed: true } : undefined)) ?? cur;
}
