/**
 * Mindmap ⇄ Einträge für den Live-Abgleich.
 * Je Thema ein Eintrag { p: Elternthema, o: Reihenfolge, f: Angaben }. Eingeklappt/„neu“ bleiben
 * persönlich (jeder klappt für sich). Die Ansicht (Mindmap, Strukturplan …) wählt jeder selbst.
 */
import type { Entry } from "../live/sync";
import type { StrukturDoc, Topic, ViewKind } from "./model";

const PERSONAL = new Set(["children", "collapsed", "fresh", "id"]);

export function flattenDoc(d: StrukturDoc): Map<string, Entry> {
  const out = new Map<string, Entry>();
  const rec = (t: Topic, p: string | null, o: number) => {
    const f: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(t)) if (!PERSONAL.has(k) && v !== undefined && v !== "") f[k] = v;
    out.set(t.id, { p, o, f });
    t.children.forEach((c, i) => rec(c, t.id, i));
  };
  rec(d.root, null, 0);
  return out;
}

/**
 * Einträge → Mindmap. Ein Thema, dessen Elternthema gelöscht wurde (gleichzeitig gelöscht und
 * erweitert) oder das im Kreis hängt (gleichzeitig umgehängt), kommt unter das Hauptthema – es geht nichts verloren.
 * `keep` liefert persönliche Angaben (eingeklappt) aus dem bisherigen Stand.
 */
export function buildDoc(entries: Map<string, Entry>, view: ViewKind, keep?: (id: string) => Partial<Topic> | undefined): StrukturDoc | null {
  const roots = [...entries].filter(([, e]) => e.p === null).map(([id]) => id).sort();
  if (!roots.length) return null;
  const rootId = roots[0];
  const nodes = new Map<string, Topic>();
  for (const [id, e] of entries) {
    const f = (e.f ?? {}) as Partial<Topic>;
    nodes.set(id, { ...f, ...(keep?.(id) ?? {}), id, text: typeof f.text === "string" ? f.text : "", children: [] });
  }
  const order = (id: string) => { const o = entries.get(id)!.o; return typeof o === "number" ? o : 0; };
  const kids = new Map<string, string[]>();
  for (const [id, e] of entries) {
    if (id === rootId) continue;
    const p = typeof e.p === "string" && nodes.has(e.p) && e.p !== id ? e.p : rootId;
    (kids.get(p) ?? kids.set(p, []).get(p)!).push(id);
  }
  const seen = new Set<string>();
  const attach = (id: string) => {
    seen.add(id);
    const list = (kids.get(id) ?? []).sort((a, b) => order(a) - order(b) || (a < b ? -1 : 1));
    for (const c of list) if (!seen.has(c)) { nodes.get(id)!.children.push(nodes.get(c)!); attach(c); }
  };
  attach(rootId);
  // im Kreis hängende Themen
  for (const id of [...nodes.keys()].sort()) if (!seen.has(id)) { nodes.get(rootId)!.children.push(nodes.get(id)!); attach(id); }
  const root = nodes.get(rootId)!;
  return { version: 1, title: root.text, view, root };
}
