/**
 * Zwei Geräte haben dieselbe Mindmap gleichzeitig geändert. Ausgehend vom gemeinsamen Stand kommen beide Änderungen zusammen:
 * - Jede Angabe zählt einzeln. Haben beide dieselbe geändert, gilt die von hier.
 * - Gelöscht wird nur, was das andere Gerät nicht gerade bearbeitet hat.
 */
import type { StrukturDoc, Topic } from "./model";

interface Place { topic: Topic; parent: string; index: number }
const FIELDS_SKIP = new Set(["id", "children"]);
function places(root: Topic): Map<string, Place> {
  const all = new Map<string, Place>();
  const go = (t: Topic, parent: string, index: number): void => { if (all.has(t.id)) return; all.set(t.id, { topic: t, parent, index }); t.children.forEach((c, i) => go(c, t.id, i)); };
  go(root, "", 0); return all;
}
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
function fields(base: Topic | undefined, mine: Topic, theirs: Topic): Topic {
  const out: Record<string, unknown> = { id: mine.id }, b = (base ?? {}) as Record<string, unknown>, m = mine as unknown as Record<string, unknown>, t = theirs as unknown as Record<string, unknown>;
  for (const k of new Set([...Object.keys(t), ...Object.keys(m)])) { if (FIELDS_SKIP.has(k)) continue; const v = same(m[k], b[k]) ? t[k] : m[k]; if (v !== undefined) out[k] = v; }
  return { ...out, children: [] } as unknown as Topic;
}
/** Hat jemand dieses Thema seit dem gemeinsamen Stand bearbeitet, verschoben oder darunter etwas angelegt? */
function touched(id: string, base: Map<string, Place>, now: Map<string, Place>): boolean {
  const b = base.get(id), n = now.get(id); if (!b || !n) return !!n;
  const bare = (t: Topic) => ({ ...t, children: 0, collapsed: 0 });
  return !same(bare(b.topic), bare(n.topic)) || b.parent !== n.parent || n.topic.children.some((c) => touched(c.id, base, now));
}

export function mergeEdits(base: StrukturDoc, mine: StrukturDoc, theirs: StrukturDoc): StrukturDoc {
  const B = places(base.root), M = places(mine.root), T = places(theirs.root), root = mine.root.id;
  if (theirs.root.id !== root) return JSON.parse(JSON.stringify(mine)) as StrukturDoc;
  const keep = new Map<string, { topic: Topic; parent: string }>();
  for (const id of new Set([...T.keys(), ...M.keys()])) {
    const b = B.get(id), m = M.get(id), t = T.get(id);
    if (m && t) keep.set(id, { topic: fields(b?.topic, m.topic, t.topic), parent: m.parent === (b?.parent ?? t.parent) ? t.parent : m.parent });
    else { const only = (m ?? t)!; if (!b || touched(id, B, m ? M : T)) keep.set(id, { topic: { ...only.topic, children: [] }, parent: only.parent }); }
  }
  // Wo hängt es? Fehlt der Platz oder hängt etwas im Kreis, kommt es ans Hauptthema.
  const reaches = (id: string): boolean => { const seen = new Set<string>(); for (let p = id; p !== root; p = keep.get(p)!.parent) { if (seen.has(p) || !keep.has(p)) return false; seen.add(p); } return true; };
  for (const [id, k] of keep) if (id !== root && !reaches(id)) k.parent = keep.has(k.parent) && reaches(k.parent) ? k.parent : root;
  // Reihenfolge: die vom anderen Gerät. Hat man sie hier geändert, die von hier. Neues steht hinter seinem Vorgänger.
  const kids = new Map<string, string[]>();
  for (const [id, k] of keep) if (id !== root) kids.set(k.parent, [...(kids.get(k.parent) ?? []), id]);
  for (const [parent, ids] of kids) {
    const here = new Set(ids), order = (p: Map<string, Place>) => (p.get(parent)?.topic.children ?? []).map((c) => c.id).filter((id) => here.has(id)), m = order(M), t = order(T), b = order(B);
    const changedHere = !same(b.filter((id) => m.includes(id)), m.filter((id) => b.includes(id))), [first, second] = changedHere ? [m, t] : [t, m], out = [...first];
    second.forEach((id, i) => { if (out.includes(id)) return; const before = second.slice(0, i).reverse().find((x) => out.includes(x)); out.splice(before ? out.indexOf(before) + 1 : 0, 0, id); });
    for (const id of ids) if (!out.includes(id)) out.push(id);
    keep.get(parent)!.topic.children = out.map((id) => keep.get(id)!.topic);
  }
  return { version: 1, title: mine.title === base.title ? theirs.title : mine.title, view: mine.view, root: keep.get(root)!.topic };
}
