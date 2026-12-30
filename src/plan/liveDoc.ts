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
import { NO_IMAGE, place, without, type Fields, type Order } from "../live/order";
import { PLAN_FORMAT, PLAN_VERSION, type PlanProject } from "./model";
import { parsePlan, type PlanFile } from "./storage";
import { flatElectro, joinElectro } from "../elektro/store";
import { protocolImages } from "../klima/protocol";

export { NO_IMAGE, changesBetween, type Order } from "../live/order";
import { changesBetween as changes } from "../live/order";

const META = ["name", "object", "date", "revision", "author", "note"] as const;

/** alle Bild-Kennungen, die ein Projekt benutzt (auch in früheren Planständen) */
export function imageRefs(p: PlanProject): Set<string> {
  const out = new Set<string>();
  for (const pg of [...p.pages, ...p.revisions.flatMap((r) => r.pages)]) for (const b of [pg.background, ...(pg.levels ?? []).map((l) => l.background)]) {
    if (!b) continue;
    out.add(b.assetId);
    if (b.originalAssetId) out.add(b.originalAssetId);
  }
  for (const pr of p.protocols ?? []) for (const id of protocolImages(pr)) out.add(id);
  return out;
}

/** Projekt in die einheitliche Form bringen (wie nach Speichern und Öffnen) – gleicher Inhalt ergibt immer gleiche Einträge */
function canonical(project: PlanProject, images: Record<string, string> = {}): PlanFile {
  const assets: Record<string, string> = {};
  for (const id of imageRefs(project)) assets[id] = images[id] ?? NO_IMAGE;
  return parsePlan(JSON.stringify({ format: PLAN_FORMAT, version: PLAN_VERSION, project, assets }));
}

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
  list(p.pages, (pg) => `p:${pg.id}`, "", (pg) => without(pg, "id", "elements", "levels", "activeLevel", "layers", "backgroundVisible", "electro", "drillBits"));
  for (const pg of p.pages) {
    list(pg.levels ?? [], (l) => `l:${pg.id}:${l.id}`, pg.id, (l) => without(l));
    if (pg.electro) for (const [k, v] of flatElectro(pg.electro)) out.set(`el:${pg.id}:${k}`, { p: pg.id, v });
    // Bohrer: je Loch ein Eintrag, damit zwei Personen gleichzeitig verschiedene Löcher eintragen können
    for (const [k, v] of Object.entries(pg.drillBits ?? {})) out.set(`db:${pg.id}:${k}`, { p: pg.id, v });
    list(pg.elements, (e) => `e:${pg.id}:${e.id}`, pg.id, (e) => without(e));
  }
  list(p.bom.manual, (m) => `bm:${m.id}`, "", (m) => without(m));
  for (const [k, o] of Object.entries(p.bom.overrides)) out.set(`bo:${k}`, { f: without(o) });
  list(p.assembly.steps, (s) => `as:${s.id}`, "", (s) => without(s));
  out.set("an", { v: p.assembly.notes });
  // Heizung: je Angabe und je Raum ein Eintrag, damit mehrere gleichzeitig planen können
  if (p.heating) {
    for (const [k, v] of Object.entries(p.heating)) if (k === "rooms") continue; else if (k === "pump" || k === "renewed") for (const [q, w] of Object.entries(v as object)) out.set(`hv:${k}.${q}`, { v: w }); else out.set(`hv:${k}`, { v });
    list(p.heating.rooms, (r) => `hr:${r.id}`, "", (r) => without(r));
  }
  list(p.revisions, (r) => `r:${r.id}`, "", (r) => without(r));
  // Kundenübersicht: nur die offenen Punkte. Link, Kontakt und Auswahl bleiben beim Ersteller.
  list(p.customer?.asks ?? [], (a) => `aq:${a.id}`, "", (a) => without(a));
  // Protokolle: je Angabe ein Eintrag, damit zwei Personen gleichzeitig verschiedene Schritte ausfüllen können
  list(p.protocols ?? [], (x) => `kp:${x.id}`, "", () => ({}));
  for (const x of p.protocols ?? []) for (const [k, v] of Object.entries(x)) if (k !== "id") out.set(`kv:${x.id}:${k}`, { p: x.id, v });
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
    if (!["p", "l", "e", "bm", "as", "r", "kp", "aq", "hr"].includes(kind) || typeof e.f !== "object" || !e.f) continue;
    const o = typeof e.o === "number" ? e.o : 0;
    ord?.set(k, o);
    const key = `${kind}|${typeof e.p === "string" ? e.p : ""}`;
    (lists.get(key) ?? lists.set(key, []).get(key)!).push({ k, o, f: { ...(e.f as Fields), ...(kind === "p" ? { id: k.slice(2) } : kind === "kp" ? { id: k.slice(3) } : {}) } });
  }
  const pages = of("p");
  if (!pages.length) return null;
  const v = (k: string) => entries.get(k)?.v;
  let heating: Record<string, unknown> | null = null;
  for (const [k, e] of entries) if (k.startsWith("hv:")) { const [a, b] = k.slice(3).split("."), h: Record<string, unknown> = (heating ??= { rooms: of("hr") }); if (b) h[a] = { ...(h[a] as object), [b]: e.v }; else h[a] = e.v; }
  const raw = {
    format: PLAN_FORMAT, version: PLAN_VERSION,
    meta: Object.fromEntries(META.map((k) => [k, v(`meta:${k}`)])), unit: v("unit"),
    pages: pages.map((pg) => {
      const mine = own?.pages.find((x) => x.id === pg.id), levels = of("l", pg.id as string), pre = `el:${pg.id}:`, electro = joinElectro([...entries].filter(([k]) => k.startsWith(pre)).map(([k, e]) => [k.slice(pre.length), e.v]));
      const holes = `db:${pg.id}:`, bits = [...entries].filter(([k]) => k.startsWith(holes)).map(([k, e]) => [k.slice(holes.length), e.v]);
      return { ...pg, ...(electro ? { electro } : {}), ...(bits.length ? { drillBits: Object.fromEntries(bits) } : {}), elements: of("e", pg.id as string), ...(levels.length ? { levels, activeLevel: mine?.activeLevel } : {}), layers: mine?.layers, backgroundVisible: mine?.backgroundVisible };
    }),
    activePageId: own?.activePageId,
    bom: { manual: of("bm"), overrides: Object.fromEntries([...entries].filter(([k]) => k.startsWith("bo:")).map(([k, e]) => [k.slice(3), e.f])) },
    assembly: { steps: of("as"), notes: v("an") },
    revisions: of("r"), ...(heating ? { heating } : {}),
    customer: { ...own?.customer, asks: of("aq") },
    protocols: of("kp").map((x) => ({ ...x, ...Object.fromEntries([...entries].filter(([k]) => k.startsWith(`kv:${x.id}:`)).map(([k, e]) => [k.slice(`kv:${x.id}:`.length), e.v])) })),
  } as unknown as PlanProject;
  for (const pg of raw.revisions) if (!Array.isArray(pg.pages)) return null;
  try { return canonical(raw, images).project; } catch { return null; }
}

export const elementIdOf = (key: string): string | null => (key.startsWith("e:") ? key.split(":").slice(2).join(":") : null);

const isBlank = (p: PlanProject): boolean => p.pages.every((g) => !g.elements.length && !g.background && !(g.levels ?? []).some((l) => l.background)) && !p.revisions.length && !p.bom.manual.length && !p.assembly.steps.length && !p.protocols?.length && !p.customer?.asks.length && !p.heating;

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
    if (k.startsWith("meta:") || k === "unit" || k === "an" || k.startsWith("hv:")) { if (!cur || (k !== "unit" && !cur.v)) { if (!cur || e.v) base.set(k, e); } continue; }
    const page = k.startsWith("p:") ? k.slice(2) : k.startsWith("l:") || k.startsWith("e:") || k.startsWith("el:") || k.startsWith("db:") ? String(e.p) : null;
    if (page && base.size && kept.size && !usedPages.has(page) && !kept.has(page)) continue;
    if (cur && JSON.stringify([cur.f, cur.v]) === JSON.stringify([e.f, e.v])) continue;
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

/** Gleicher Inhalt? Welches Blatt offen ist und was ausgeblendet ist, zählt nicht. */
export const samePlan = (a: PlanProject, b: PlanProject, order: Order = new Map()): boolean => changes(flattenPlan(a, new Map(order)), flattenPlan(b, new Map(order))).size === 0;
