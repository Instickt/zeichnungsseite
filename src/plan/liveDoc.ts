/**
 * Leitungsplan ⇄ Einträge für den Live-Abgleich.
 * Je Bauteil, Blatt, Ebene, Stücklisten-Position, Montageschritt und Planstand ein Eintrag
 * { p: gehört zu, o: Reihenfolge, f: Angaben }. Projektdaten stehen einzeln, damit zwei Personen
 * gleichzeitig verschiedene Felder ändern können.
 *
 * Persönlich bleiben: welches Blatt und welche Ebene man gerade ansieht und welche Gruppen ein-/ausgeblendet
 * oder gesperrt sind. Bilder (Grundrisse, Fotos) stehen hier nur mit ihrer Kennung, siehe liveImages.ts.
 */
import type { Entry } from "../live/sync";
import { PLAN_FORMAT, PLAN_VERSION, type PlanProject } from "./model";
import { parsePlan, type PlanFile } from "./storage";

/** Platzhalter, solange ein Bild noch nicht geladen ist (1 × 1 Bildpunkt, durchsichtig) */
export const NO_IMAGE = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const META = ["name", "object", "date", "revision", "author", "note"] as const;

/** alle Bild-Kennungen, die ein Projekt benutzt (auch in früheren Planständen) */
export function imageRefs(p: PlanProject): Set<string> {
  const out = new Set<string>();
  for (const pg of [...p.pages, ...p.revisions.flatMap((r) => r.pages)]) for (const b of [pg.background, ...(pg.levels ?? []).map((l) => l.background)]) {
    if (!b) continue;
    out.add(b.assetId);
    if (b.originalAssetId) out.add(b.originalAssetId);
  }
  return out;
}

/** Projekt in die einheitliche Form bringen (wie nach Speichern und Öffnen) – gleicher Inhalt ergibt immer gleiche Einträge */
function canonical(project: PlanProject, images: Record<string, string> = {}): PlanFile {
  const assets: Record<string, string> = {};
  for (const id of imageRefs(project)) assets[id] = images[id] ?? NO_IMAGE;
  return parsePlan(JSON.stringify({ format: PLAN_FORMAT, version: PLAN_VERSION, project, assets }));
}

/** Reihenfolge als Zahlen: Beim Einfügen oder Löschen bekommen die übrigen Teile keine neue Zahl. */
export type Order = Map<string, number>;
function place(keys: string[], ord: Order): void {
  let last = -Infinity, lastKey = "";
  const after = (k: string) => { const o = ord.get(k); return o !== undefined && (o > last || (o === last && k > lastKey)); };
  keys.forEach((k, i) => {
    if (!after(k)) {
      const next = keys.slice(i + 1).find(after);
      const hi = next === undefined ? null : ord.get(next)!;
      ord.set(k, hi === null ? (last === -Infinity ? 0 : Math.floor(last) + 1) : last === -Infinity ? hi - 1 : (last + hi) / 2);
    }
    last = ord.get(k)!; lastKey = k;
  });
}

type Fields = Record<string, unknown>;
const without = (o: object, ...drop: string[]): Fields => Object.fromEntries(Object.entries(o).filter(([k, v]) => !drop.includes(k) && v !== undefined));

export function flattenPlan(project: PlanProject, ord: Order): Map<string, Entry> {
  const p = canonical(project).project;
  const out = new Map<string, Entry>();
  const list = <T>(items: T[], key: (x: T) => string, parent: string, fields: (x: T) => unknown) => {
    const seen = new Set<string>(), uniq = items.filter((x) => { const k = key(x); return !seen.has(k) && !!seen.add(k); });
    place(uniq.map(key), ord);
    for (const x of uniq) out.set(key(x), { p: parent, o: ord.get(key(x))!, f: fields(x) });
  };
  for (const k of META) out.set(`meta:${k}`, { v: p.meta[k] });
  out.set("unit", { v: p.unit });
  list(p.pages, (pg) => `p:${pg.id}`, "", (pg) => without(pg, "id", "elements", "levels", "activeLevel", "layers", "backgroundVisible"));
  for (const pg of p.pages) {
    list(pg.levels ?? [], (l) => `l:${pg.id}:${l.id}`, pg.id, (l) => without(l));
    list(pg.elements, (e) => `e:${pg.id}:${e.id}`, pg.id, (e) => without(e));
  }
  list(p.bom.manual, (m) => `bm:${m.id}`, "", (m) => without(m));
  for (const [k, o] of Object.entries(p.bom.overrides)) out.set(`bo:${k}`, { f: without(o) });
  list(p.assembly.steps, (s) => `as:${s.id}`, "", (s) => without(s));
  out.set("an", { v: p.assembly.notes });
  list(p.revisions, (r) => `r:${r.id}`, "", (r) => without(r));
  return out;
}

/**
 * Einträge → Projekt. `own` liefert die persönlichen Einstellungen (Blatt, Ebene, Ausgeblendetes),
 * `images` die schon geladenen Bilder. null = das ist kein Leitungsplan.
 */
export function buildPlan(entries: Map<string, Entry>, own?: PlanProject | null, images: Record<string, string> = {}, ord?: Order): PlanProject | null {
  const lists = new Map<string, { k: string; o: number; f: Fields }[]>();
  const of = (kind: string, parent = "") => (lists.get(`${kind}|${parent}`) ?? []).sort((a, b) => a.o - b.o || (a.k < b.k ? -1 : 1)).map((x) => x.f);
  for (const [k, e] of entries) {
    const kind = k.slice(0, k.indexOf(":"));
    if (!["p", "l", "e", "bm", "as", "r"].includes(kind) || typeof e.f !== "object" || !e.f) continue;
    const o = typeof e.o === "number" ? e.o : 0;
    ord?.set(k, o);
    const key = `${kind}|${typeof e.p === "string" ? e.p : ""}`;
    (lists.get(key) ?? lists.set(key, []).get(key)!).push({ k, o, f: { ...(e.f as Fields), ...(kind === "p" ? { id: k.slice(2) } : {}) } });
  }
  const pages = of("p");
  if (!pages.length) return null;
  const v = (k: string) => entries.get(k)?.v;
  const raw = {
    format: PLAN_FORMAT, version: PLAN_VERSION,
    meta: Object.fromEntries(META.map((k) => [k, v(`meta:${k}`)])), unit: v("unit"),
    pages: pages.map((pg) => {
      const mine = own?.pages.find((x) => x.id === pg.id), levels = of("l", pg.id as string);
      return { ...pg, elements: of("e", pg.id as string), ...(levels.length ? { levels, activeLevel: mine?.activeLevel } : {}), layers: mine?.layers, backgroundVisible: mine?.backgroundVisible };
    }),
    activePageId: own?.activePageId,
    bom: { manual: of("bm"), overrides: Object.fromEntries([...entries].filter(([k]) => k.startsWith("bo:")).map(([k, e]) => [k.slice(3), e.f])) },
    assembly: { steps: of("as"), notes: v("an") },
    revisions: of("r"),
  } as unknown as PlanProject;
  for (const pg of raw.revisions) if (!Array.isArray(pg.pages)) return null;
  try { return canonical(raw, images).project; } catch { return null; }
}

export const elementIdOf = (key: string): string | null => (key.startsWith("e:") ? key.split(":").slice(2).join(":") : null);

/** Unterschied zweier Stände: geänderte und neue Einträge, null = entfernt */
export function changesBetween(a: Map<string, Entry>, b: Map<string, Entry>): Map<string, Entry | null> {
  const out = new Map<string, Entry | null>();
  for (const [k, e] of b) if (JSON.stringify(a.get(k)) !== JSON.stringify(e)) out.set(k, e);
  for (const k of a.keys()) if (!b.has(k)) out.set(k, null);
  return out;
}

const isBlank = (p: PlanProject): boolean => p.pages.every((g) => !g.elements.length && !g.background && !(g.levels ?? []).some((l) => l.background)) && !p.revisions.length && !p.bom.manual.length && !p.assembly.steps.length;

/**
 * Plan in einen anderen einarbeiten: Neues kommt dazu, Geändertes (gleiches Bauteil) wird auf den neuen
 * Stand gebracht, Eigenes bleibt. Es wird nichts gelöscht. Projektdaten nur, wo noch nichts steht.
 */
export function mergePlans(into: PlanProject, from: PlanProject): { project: PlanProject; ids: Set<string>; count: number; firstPage: string | null } {
  const ord: Order = new Map();
  const base = isBlank(into) ? new Map<string, Entry>() : flattenPlan(into, ord);
  const fromOrd: Order = new Map();
  const add = flattenPlan(from, fromOrd);
  const ids = new Set<string>(); let count = 0, sheets = 0, firstPage: string | null = null;
  const top = Math.max(0, ...ord.values()) + 1;
  // leere Blätter nicht mitbringen
  const usedPages = new Set(from.pages.filter((g) => g.elements.length || g.background || (g.levels ?? []).some((l) => l.background)).map((g) => g.id));
  const kept = new Set([...base.keys()].filter((k) => k.startsWith("p:")).map((k) => k.slice(2)));
  for (const [k, e] of add) {
    const cur = base.get(k);
    if (k.startsWith("meta:") || k === "unit" || k === "an") { if (!cur || (k !== "unit" && !cur.v)) { if (!cur || e.v) base.set(k, e); } continue; }
    const page = k.startsWith("p:") ? k.slice(2) : k.startsWith("l:") || k.startsWith("e:") ? String(e.p) : null;
    if (page && base.size && kept.size && !usedPages.has(page) && !kept.has(page)) continue;
    if (cur && JSON.stringify(cur.f) === JSON.stringify(e.f)) continue;
    base.set(k, { ...e, ...("o" in e ? { o: cur && typeof cur.o === "number" ? cur.o : (e.o as number) + top } : {}) });
    // Blätter und Ebenen nur zählen, wenn sich sonst nichts geändert hat
    if (page && !k.startsWith("e:")) sheets++; else count++;
    const id = elementIdOf(k);
    if (id) ids.add(id);
    if (page && !firstPage) firstPage = page;
  }
  const project = buildPlan(base, into) ?? into;
  return { project, ids, count: count || sheets, firstPage };
}

