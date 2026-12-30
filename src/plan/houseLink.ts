/**
 * Verknüpfung mit der Gebäudeplanung, Seite des Leitungsplans. Wird nur geladen, wenn ein Blatt zu einem Gebäude gehört oder eins kommen soll.
 * Je Geschoss gibt es ein Blatt mit Wänden, Öffnungen, Decke und dem Grundriss als Bild. Diese Teile gehören der Gebäudeplanung und
 * tragen Kennungen mit „gb:“. Geräte gibt es auf beiden Seiten, Leitungen kommen von hier.
 */
import { askPlan, mergeDevs, onNews, put, readHouseOut, readPlanOut, type HouseOut, type LinkDev, type LinkLine, type LinkPart, type PlanOut, type Seen } from "../houseBridge";
import { KIND, newElectro, type ElDevice, type Kind, type RoomType } from "../elektro/model";
import type { Point } from "../viewport";
import type { PlanEditor } from "./editor";
import { DEVICE_KIND, MEDIUM, PIPE_KIND, nextDeviceLabel, placeholderDevice } from "./elements";
import { LEVEL_COLORS, levelById } from "./levels";
import { defaultLayers, emptyPlanProject, type Background, type Device, type FloorEnd, type DeviceKind, type DevicePart, type PlanElement, type PlanLevel, type PlanPage, type PlanProject } from "./model";
import { TRADES } from "../aufmass/trades";
import { openPart, packPart } from "./ownPart";
import { lineRuns } from "./runs3d";

const PRE = "gb:", FLOOR = "gb-boden", UNDER = "gb-unter-decke", TOP = "gb-decke";
export interface HouseEnv { editor: PlanEditor; toast(t: string, kind?: "error" | "info"): void; paused(): boolean; fit(): void; save(): Promise<void>; download(): void; host: HTMLElement; go(page: string): void }
/** erst wenn der Bereich Elektro freigegeben ist */
const ELECTRIC = TRADES.some((t) => t.id === "elektro" && t.ready);
interface Packed { part: DevicePart; url: string }
const el = <K extends keyof HTMLElementTagNameMap>(t: K, a: Record<string, string> = {}, ...k: (Node | string)[]): HTMLElementTagNameMap[K] => { const e = document.createElement(t); for (const [n, v] of Object.entries(a)) if (n === "text") e.textContent = v; else e.setAttribute(n, v); e.append(...k); return e; };

/* ---------- Gebäude → Blätter ---------- */
const ROOM: Record<string, RoomType> = { wohnen: "wohnen", essen: "wohnen", kueche: "kueche", schlafen: "schlafen", kind: "schlafen", bad: "bad", wc: "wc", flur: "flur", buero: "arbeiten", technik: "hausarbeit", abstell: "hausarbeit", garage: "hobby", keller: "hobby", halle: "halle" };
const assetId = (h: HouseOut, sid: string): string => `gebaeude-${h.id}-${sid}-${h.rev}`;
export const pageId = (h: string, sid: string): string => `gb-${h}-${sid}`;
/** Blatt eines Geschosses auf den Stand vom Gebäude bringen; alles Eigene bleibt */
export function dressPage(pg: PlanPage, h: HouseOut, s: HouseOut["storeys"][number]): void {
  const fresh = !pg.house, slabs = h.slabs.filter((c) => c.storey === s.id), under = Math.max(300, Math.round((s.clear - 250) / 10) * 10);
  pg.name = `${s.name} · ${h.name || "Gebäude"}`.slice(0, 120);
  if (pg.house?.rev !== h.rev) {
    const old = new Map((pg.levels ?? []).map((l) => [l.id, l])), lv = (id: string, name: string, height: number, color: string, more: Partial<PlanLevel> = {}): PlanLevel => ({ background: null, mmPerPx: null, ...old.get(id), id, name, height, color: old.get(id)?.color ?? color, ...more });
    const mine = [FLOOR, UNDER, TOP]; pg.levels = [lv(FLOOR, "Boden", 0, LEVEL_COLORS[0]), lv(UNDER, "Unter der Decke", under, LEVEL_COLORS[1]), ...(slabs.length ? [lv(TOP, "Decke", s.clear, LEVEL_COLORS[2], { ceiling: true, ceilingThickness: s.slab || null })] : []), ...(pg.levels ?? []).filter((l) => !mine.includes(l.id))].sort((a, b) => a.height - b.height);
    if (!pg.activeLevel || !pg.levels.some((l) => l.id === pg.activeLevel)) pg.activeLevel = FLOOR;
    const walls = h.walls.filter((w) => w.storey === s.id), own = pg.elements.filter((e) => !e.id.startsWith(PRE)), stay = new Set([...walls.map((w) => PRE + w.id), ...own.map((e) => e.id)]);
    pg.elements = [
      ...walls.map((w): PlanElement => ({ id: PRE + w.id, type: "wall", shape: "rect", points: w.pts, height: w.h, level: FLOOR })),
      ...h.openings.filter((o) => o.storey === s.id).map((o): PlanElement => ({ id: PRE + o.id, type: "opening", kind: o.kind, wallId: PRE + o.wall, at: o.at, angle: o.angle, width: o.w, height: o.h, sill: o.kind === "window" ? o.sill : null, flip: o.flip, level: FLOOR })),
      ...slabs.map((c): PlanElement => ({ id: PRE + c.id, type: "ceiling", shape: "contour", points: c.pts, thickness: c.t, level: TOP })),
      ...own.filter((e) => e.type !== "opening" || stay.has(e.wallId)),
    ];
    if (s.pic) {
      const id = assetId(h, s.id), p = s.pic, bg = (b?: Background | null): Background => ({ assetId: id, name: s.name, source: "image", widthPx: p.w, heightPx: p.h, locked: true, opacity: b?.opacity ?? 0.75, x: p.x, y: p.y });
      pg.background = bg(pg.background); pg.calibration = { mmPerPx: p.k, method: "known-length", note: "aus der Gebäudeplanung" };
    } else pg.calibration ??= { mmPerPx: 1, method: "blank", note: "aus der Gebäudeplanung" };
    const rooms = h.rooms.filter((r) => r.storey === s.id).map((r) => ({ id: PRE + r.id, name: r.name || "Raum", type: ROOM[r.use] ?? "sonstiges" as RoomType, at: r.at }));
    if (rooms.length || pg.electro) { const e = (pg.electro ??= newElectro()); e.rooms = [...rooms, ...e.rooms.filter((r) => !r.id.startsWith(PRE))]; }
  }
  // Wände ändert man in der Gebäudeplanung: gesperrt verrutscht hier nichts
  if (fresh) pg.layers = { ...defaultLayers(), gebaeude: { visible: true, locked: true } };
  pg.house = { id: h.id, name: h.name, storey: s.id, z: s.z, rev: h.rev, at: pg.house?.at ?? 0 };
}
export function dressProject(p: PlanProject, h: HouseOut): void {
  let at = p.pages.findIndex((g) => g.house?.id === h.id); if (at < 0) at = p.pages.length;
  const have = new Map(p.pages.filter((g) => g.house?.id === h.id).map((g) => [g.house!.storey, g])), first = h.storeys.map((s): PlanPage => { const pg = have.get(s.id) ?? { id: pageId(h.id, s.id), kind: "plan", name: s.name, background: null, calibration: null, elements: [], layers: defaultLayers(), backgroundVisible: true }; dressPage(pg, h, s); return pg; });
  // Geschoss im Gebäude gelöscht: Blatt nur behalten, wenn hier etwas Eigenes darauf liegt
  const gone = p.pages.filter((g) => g.house?.id === h.id && !h.storeys.some((s) => s.id === g.house!.storey)), keep = gone.filter((g) => g.elements.some((e) => !e.id.startsWith(PRE))); for (const g of keep) delete g.house;
  const rest = p.pages.filter((g) => !first.includes(g) && !gone.includes(g)); at = Math.min(at, rest.length); p.pages = [...rest.slice(0, at), ...first, ...rest.slice(at), ...keep];
  if (!p.pages.some((g) => g.id === p.activePageId)) p.activePageId = first[0]?.id ?? p.pages[0].id;
}

/* ---------- Geräte ---------- */
const turn = (r: number): number => ((r % 360) + 360) % 360, rad = Math.PI / 180;
/** Elektro-Bauteile stehen im Plan auf der Wand, im Gebäude mit der Mitte vom Gehäuse */
const push = (p: Point, dir: number, k: number): Point => ({ x: p.x + Math.cos(dir * rad) * k, y: p.y + Math.sin(dir * rad) * k });
export function devsOf(pages: PlanPage[], known: Map<string, LinkDev>): LinkDev[] {
  const out: LinkDev[] = [];
  for (const g of pages) for (const e of g.elements) {
    const o = known.get(e.id), storey = g.house!.storey;
    if (e.type === "device") {
      if (e.kind === "sonstiges" && !e.part) continue; const ph = placeholderDevice(e), kind = e.part ? `teil:${e.part.id}` : `dev:${e.kind}`, same = o?.kind === kind ? o : undefined;
      out.push({ id: e.id, kind, storey, x: Math.round(e.at.x), y: Math.round(e.at.y), rot: turn(e.rotation), z: e.mountHeight ?? same?.z ?? null, w: Math.round(e.width ?? same?.w ?? ph.w), d: Math.round(e.depth ?? same?.d ?? ph.h), h: e.part?.h ?? same?.h ?? 0, label: e.label });
    } else if (e.type === "edev" && ELECTRIC) {
      const same = o?.kind === `edev:${e.kind}` ? o : undefined, d = same?.d ?? 0, at = e.dir === undefined ? e.at : push(e.at, e.dir, d / 2);
      out.push({ id: e.id, kind: `edev:${e.kind}`, storey, x: Math.round(at.x), y: Math.round(at.y), rot: e.dir === undefined ? same?.rot ?? 0 : turn(e.dir + 90), z: e.z ?? same?.z ?? null, w: same?.w ?? 0, d, h: same?.h ?? 0, label: e.name ?? "" });
    }
  }
  return out;
}
/** Bauteil auf den Stand vom Gebäude bringen */
function setDev(e: Device | ElDevice, d: LinkDev): void {
  const [sort, k] = d.kind.split(":", 2);
  if (e.type === "device" && sort === "dev" && !e.part && e.kind !== k && Object.hasOwn(DEVICE_KIND, k)) { if (e.color === DEVICE_KIND[e.kind].color) e.color = DEVICE_KIND[k as DeviceKind].color; e.kind = k as DeviceKind; }
  if (e.type === "edev" && sort === "edev" && e.kind !== k && Object.hasOwn(KIND, k)) e.kind = k as Kind;
  if (e.type === "device") {
    e.at = { x: d.x, y: d.y }; e.rotation = d.rot; e.label = d.label; if (d.z !== null) { e.mountHeight = d.z; e.mountReference ||= "UK Gerät"; }
    const ph = placeholderDevice(e); if (d.w && (e.width !== null || Math.abs(d.w - ph.w) > 1 || Math.abs(d.d - ph.h) > 1)) { e.width = d.w; e.depth = d.d; }
  } else {
    const ceil = e.dir === undefined; if (!ceil) e.dir = turn(d.rot - 90); e.at = ceil ? { x: d.x, y: d.y } : push({ x: d.x, y: d.y }, e.dir!, -d.d / 2);
    if (d.label) e.name = d.label; else delete e.name; if (d.z !== null && (e.z !== undefined || Math.abs(d.z - KIND[e.kind].z) > 20) && !ceil) e.z = d.z;
  }
}
/** hängt es unter der Decke? Dann gehört es auf diese Ebene, damit die Leitungen dort anschließen */
const levelFor = (pg: PlanPage, d: LinkDev): string => (d.z !== null && d.z > (levelById(pg, UNDER).height || 2200) * 0.65 ? UNDER : FLOOR);
const CEIL = (k: Kind): boolean => KIND[k].role === "melder" || (KIND[k].role === "licht" && !/wand/.test(k));
export function applyDevs(p: PlanProject, id: string, add: LinkDev[], change: LinkDev[], remove: string[], packed: Map<string, Packed>): void {
  const pages = new Map(p.pages.filter((g) => g.house?.id === id).map((g) => [g.house!.storey, g])), gone = new Set(remove);
  for (const g of pages.values()) if (gone.size) g.elements = g.elements.filter((e) => !gone.has(e.id));
  const find = (k: string) => { for (const g of pages.values()) { const e = g.elements.find((x) => x.id === k); if (e?.type === "device" || e?.type === "edev") return { g, e }; } return null; };
  for (const d of change) { const f = find(d.id), to = pages.get(d.storey); if (!f || !to) continue; if (to !== f.g) { f.g.elements = f.g.elements.filter((x) => x !== f.e); to.elements.push(f.e); } setDev(f.e, d); }
  for (const d of add) {
    const g = pages.get(d.storey), k = d.kind.slice(d.kind.indexOf(":") + 1); if (!g || find(d.id)) continue;
    if (d.kind.startsWith("edev:")) { if (!Object.hasOwn(KIND, k)) continue; const e: ElDevice = { id: d.id, type: "edev", kind: k as Kind, at: { x: d.x, y: d.y }, level: FLOOR, ...(CEIL(k as Kind) ? {} : { dir: 0 }) }; setDev(e, d); g.elements.push(e); continue; }
    const part = d.kind.startsWith("teil:") ? packed.get(k)?.part : undefined; if (d.kind.startsWith("teil:") ? !part : !Object.hasOwn(DEVICE_KIND, k)) continue; const kind = part ? "sonstiges" : (k as DeviceKind);
    const e: Device = { id: d.id, type: "device", at: { x: d.x, y: d.y }, rotation: d.rot, kind, label: "", model: "", width: null, depth: null, mountHeight: null, mountReference: "", color: DEVICE_KIND[kind].color, note: "", level: levelFor(g, d), ...(part ? { part, width: d.w, depth: d.d } : {}) };
    setDev(e, d); if (!d.label) e.label = part ? part.name : nextDeviceLabel(g.elements, kind); g.elements.push(e);
  }
}

/* ---------- Leitungen → Gebäude ---------- */
async function linesOf(pages: PlanPage[]): Promise<LinkLine[]> {
  const out: LinkLine[] = [], r = (v: number) => Math.round(v * 10) / 10;
  const runs = new Map(pages.map((g) => [g.id, lineRuns(g)]));
  /** Lage des Gegenstücks im anderen Geschoss: dort trifft das senkrechte Stück auf */
  const other = (f: FloorEnd | undefined): [number, number, number][] => { const g = f && pages.find((x) => x.id === f.page), u = g && runs.get(g.id)!.find((x) => x.line.id === f.id && !x.shared && !x.floor), p = u && (f!.atStart ? u.points[0] : u.points[u.points.length - 1]); return p ? [[r(p.x), r(p.y), r(p.z + g!.house!.z)]] : []; };
  for (const g of pages) {
    const z = g.house!.z, seen = new Map<string, number>(), id = (k: string) => { const n = (seen.get(k) ?? 0) + 1; seen.set(k, n); return n > 1 ? `${k}.${n}` : k; };
    for (const u of runs.get(g.id)!) {
      const e = u.line, pts = [...(u.riser ? [u.riser[0]] : []), ...u.points].map((p): [number, number, number] => [r(p.x), r(p.y), r(p.z + z)]);
      if (u.floor) { // das senkrechte Stück gehört zur Leitung davor, dann stimmt auch die Ecke
        const main = out[out.length - 1]; for (const p of other(e.floors?.end)) { pts[1][2] = p[2]; pts.push(p); } main.pts.push(...pts.slice(1)); continue;
      }
      if (u.riser && !u.shared && e.floors?.start) for (const p of other(e.floors.start)) { pts[0][2] = p[2]; pts.unshift(p); }
      out.push({ id: id(e.id), name: e.label || e.system || (e.type === "pipe" ? PIPE_KIND[e.kind].label : MEDIUM[e.medium].label), color: e.color, round: u.shape.round, w: u.shape.w, h: u.shape.h, pts, sort: e.type === "pipe" ? "rohr" : e.medium === "kabel" ? "kabel" : "kanal", ...(u.inside ? { tray: u.inside.id } : {}) });
    }
    if (!ELECTRIC || !g.elements.some((e) => e.type === "edev")) continue;
    const [{ elView }, { cableWays }] = await Promise.all([import("../elektro/draw"), import("../elektro/cables")]), v = elView(g); if (!v) continue;
    for (const c of cableWays(v)) for (const w of c.ways) out.push({ id: id(`${g.id}-F${c.no}`), name: `F${c.no} ${c.name}`, color: c.color, round: true, w: 14, h: 14, pts: w.map((p): [number, number, number] => [r(p[0]), r(p[1]), r(p[2] + z)]), sort: "kabel" });
  }
  return out;
}

/* ---------- Ablauf ---------- */
export interface HouseLink { /** vor dem Sichern: Zeitpunkt vom Abgleich eintragen */ stamp(): void; /** nach dem Sichern: Stand für die Gebäudeplanung ablegen */ push(): void; bar(): void; ask(): Promise<void> }
export function setupHouseLink(env: HouseEnv): HouseLink {
  const E = env.editor, mine = (id: string) => E.project.pages.filter((g) => g.house?.id === id), ids = () => [...new Set(E.project.pages.flatMap((g) => (g.house ? [g.house.id] : [])))];
  const state = new Map<string, { seen: Seen; house: HouseOut | null; at: number; packed: Map<string, Packed>; text: string }>(), st = (id: string) => state.get(id) ?? state.set(id, { seen: {}, house: null, at: 0, packed: new Map(), text: "" }).get(id)!; let chain: Promise<unknown> = Promise.resolve(); const queue = (f: () => Promise<unknown>) => (chain = chain.then(f).catch((e) => console.error(e)));
  const later = new Map<string, number>();
  /** anderer Plan geladen: alles Gemerkte galt für den alten */
  let loads = E.loads; const reset = () => { if (loads !== E.loads) { loads = E.loads; state.clear(); } };

  async function pull(id: string, create = false): Promise<boolean> {
    if (env.paused()) return false; reset();
    if (E.moving) { clearTimeout(later.get(id)); later.set(id, window.setTimeout(() => void queue(() => pull(id)), 700)); return false; }
    const h = await readHouseOut(id); if (!h || env.paused()) return false; const pages = mine(id); if (!pages.length && !create) return false;
    const first = !state.has(id), s = st(id), last = first ? await readPlanOut(id) : null, stamp = Math.max(0, ...pages.map((g) => g.house!.at)), fresh = !pages.length || (first && (!last || stamp !== last.at));
    if (!fresh && s.house?.at === h.at) return false; if (last && !fresh) s.seen = last.seen; if (fresh) s.seen = {};
    for (const q of h.parts) if (!s.packed.has(q.id)) { const k = await packPart({ name: q.name, w: q.w, d: q.d, h: q.h, tri: q.tri, ...(q.cols ? { cols: q.cols } : {}) }, q.id); s.packed.set(q.id, k); }
    // ab hier ohne Pause: Der Plan darf sich zwischen Vergleich und Übernahme nicht ändern
    if (E.moving) { later.set(id, window.setTimeout(() => void queue(() => pull(id)), 700)); return false; }
    const known = new Map(h.devs.map((d) => [d.id, d])), m = mergeDevs(devsOf(mine(id), known), h.devs, s.seen, fresh ? {} : h.seen, false), n = m.add.length + m.change.length + m.remove.length, body = mine(id).some((g) => g.house!.rev !== h.rev) || mine(id).length !== h.storeys.length || mine(id).some((g) => { const x = h.storeys.find((y) => y.id === g.house!.storey); return x?.z !== g.house!.z || h.name !== g.house!.name; });
    s.house = h; const news = JSON.stringify(m.seen) !== JSON.stringify(s.seen); s.seen = m.seen;
    if (body) for (const x of h.storeys) if (x.pic) E.assets[assetId(h, x.id)] = x.pic.url; for (const { part, url } of s.packed.values()) E.assets[part.asset] = url;
    // für alte Stände (Rückgängig) ohne die schweren Bilder merken
    const light: HouseOut = { ...h, parts: [], devs: [], storeys: h.storeys.map((x) => (x.pic ? { ...x, pic: { ...x.pic, url: "" } } : x)) }, packed = new Map(s.packed);
    if (body || n) { E.fromOutside((p) => { if (create || p.pages.some((g) => g.house?.id === id)) dressProject(p, light); applyDevs(p, id, structuredClone(m.add), m.change, m.remove, packed); }); bar(); }
    else if (news || fresh) await env.save();
    return body || n > 0;
  }
  async function push(id: string): Promise<void> {
    if (env.paused()) return; reset(); if (!state.has(id)) await pull(id); const pages = mine(id), s = st(id); if (!pages.length) return; const h = s.house ?? (s.house = await readHouseOut(id)); if (!h) return;
    const known = new Map(h.devs.map((d) => [d.id, d])), devs = devsOf(pages, known), parts: LinkPart[] = [];
    for (const e of pages.flatMap((g) => g.elements)) if (e.type === "device" && e.part && !parts.some((q) => q.id === e.part!.id)) { const q = await openPart(e.part.asset, E.assets[e.part.asset]); if (q) parts.push({ id: e.part.id, name: q.name, w: q.w, d: q.d, h: q.h, tri: q.tri, ...(q.cols ? { cols: q.cols } : {}) }); }
    const lines = await linesOf(pages), at = Math.max(...pages.map((g) => g.house!.at)), o: PlanOut = { id, at, page: pages[0].id, plan: E.project.meta.name, devs, parts, lines, seen: s.seen }, text = JSON.stringify({ ...o, at: 0 });
    s.at = at; s.text = text; await put("plan", o);
  }
  /* Leiste über dem Plan: Geschoss wechseln und zurück zum Gebäude */
  const strip = el("div", { id: "pl-house-bar", class: "pl-house-bar", role: "group", "aria-label": "Geschosse vom Gebäude", hidden: "" }); env.host.append(strip); let shown = "";
  function bar(): void {
    if (loads !== E.loads && !env.paused()) { reset(); for (const k of ids()) void queue(() => pull(k)); }
    const id = E.page.house?.id, key = JSON.stringify([E.project.activePageId, id && mine(id).map((g) => [g.id, g.house!.z, g.name]), env.paused()]); if (key === shown) return; shown = key; strip.hidden = !id; if (!id) return;
    const back = el("a", { href: "./gebaeude.html", class: "pl-house-back", title: "Gebäude in der Gebäudeplanung ansehen und ändern" }, "Gebäude"); back.addEventListener("click", (ev) => { ev.preventDefault(); void env.save().then(() => push(id)).then(() => { location.href = "./gebaeude.html"; }); });
    strip.replaceChildren(back, ...[...mine(id)].sort((a, b) => a.house!.z - b.house!.z).map((g) => { const on = g.id === E.project.activePageId, b = el("button", { type: "button", "aria-pressed": String(on), text: g.name.split(" · ")[0] }); b.addEventListener("click", () => env.go(g.id)); return b; }));
  }
  const empty = () => E.project.pages.every((g) => !g.elements.length && !g.background && !g.house);
  /** Gebäude in diesen Plan holen */
  async function take(id: string): Promise<void> {
    const had = mine(id).length > 0; if (!had && !empty()) { const a = await choose(E.project.meta.name); if (!a) return; if (a === "new") { env.download(); E.load(emptyPlanProject(), {}); } }
    const blank = !had && empty(); await queue(() => pull(id, true)); if (!mine(id).length) { env.toast("Das Gebäude ließ sich nicht laden. Öffne es noch einmal in der Gebäudeplanung.", "error"); return; }
    if (blank) { E.project.pages = E.project.pages.filter((g) => g.house); if (!E.project.meta.name) E.project.meta.name = st(id).house?.name ?? ""; }
    const h = st(id).house!, g0 = mine(id).find((g) => g.house!.storey === (h.storeys.find((s) => s.z === 0)?.id ?? h.storeys[0].id)); if (!mine(id).some((g) => g.id === E.project.activePageId)) E.project.activePageId = g0!.id;
    E.notify(); env.fit(); bar(); await env.save(); env.toast(had ? "Gebäude ist auf dem neuesten Stand." : "Dein Gebäude ist da. Zeichne Leitungen und setze Geräte, in der Gebäudeplanung erscheinen sie von selbst.");
  }
  onNews("haus", (id, gone) => { for (const k of id ? [id] : ids()) if (mine(k).length) { if (gone) { E.fromOutside((p) => { for (const g of p.pages) if (g.house?.id === k) delete g.house; }); state.delete(k); shown = ""; bar(); env.toast("Die Verknüpfung mit dem Gebäude wurde gelöst. Der Plan bleibt, wie er ist."); } else void queue(() => pull(k)); } });
  E.onChange(bar); bar(); for (const id of ids()) void queue(() => pull(id));
  return {
    stamp: () => { if (env.paused()) return; const t = Date.now(); for (const g of E.project.pages) if (g.house) g.house.at = t; },
    push: () => { for (const id of ids()) void queue(() => push(id)); }, bar,
    ask: async () => { const { takeAsk } = await import("../houseBridge"), id = await takeAsk(); if (!id) return; if (env.paused()) { await askPlan(id); return; } await take(id); },
  };
}
/** Es ist schon ein anderer Plan offen: dazunehmen oder neu anfangen */
function choose(name: string): Promise<"add" | "new" | null> {
  return new Promise((res) => {
    const d = el("dialog", { id: "pl-house-ask", "aria-labelledby": "pl-house-ask-h" }), b = (t: string, v: string, c = "") => { const x = el("button", { type: "button", text: t, ...(c ? { class: c } : {}) }); x.addEventListener("click", () => d.close(v)); return x; };
    d.append(el("h2", { id: "pl-house-ask-h", text: "Gebäude in den Leitungsplan holen" }), el("p", { text: `Hier ist schon ${name ? `„${name}“` : "ein Plan"} offen.` }), el("div", { class: "dialog-actions" }, b("Eigener Plan (alten als Datei sichern)", "new", "primary"), b("Zu diesem Plan dazunehmen", "add"), b("Abbrechen", "")));
    d.addEventListener("close", () => { d.remove(); res((d.returnValue || null) as "add" | "new" | null); }); document.body.append(d); d.showModal();
  });
}
