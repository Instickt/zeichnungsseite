/**
 * Aufmaß → Leitungsplan: ein neues Blatt mit Ebenen (je gemessener Höhe), Leitungen, Geräten und Durchbrüchen.
 * Alles sind normale Bauteile des Leitungsplans – 2D, 3D, Stückliste, Angebot und Rechnung arbeiten damit wie gewohnt.
 */
import { autoWalls } from "./walls";
import { PLACEHOLDER_DEVICE_MM, makeDevice, makeNote, makePipe, nextDeviceLabel } from "../plan/elements";
import { reattachOpening } from "../plan/building";
import { GROUND_ID, LEVEL_COLORS, formatHeight, levelsOf } from "../plan/levels";
import { makePage, type Pipe, type PlanElement, type PlanLevel, type PlanPage, type PlanProject, type Opening, type Wall } from "../plan/model";
import { addCompanions, companionKind, markTwins, pairOf } from "../plan/mouseMenu";
import { add, dist, turn, yawOf, sub, type V3 } from "./geo";
import { areaOf, edgesOf } from "./shape";
import { facing, heightIn, legList, points, room, shapes, type Survey } from "./survey";

/** gleiche Höhe (mm) */
const SAME = 5;
const meters = (mm: number) => (mm / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Drehung, mit der die längste waagrechte Strecke gerade im Plan liegt */
function straighten(s: Survey): number {
  let best = 0, yaw = 0;
  for (const r of s.runs) { const P = points(r); for (let i = 1; i < P.length; i++) { const d = sub(P[i], P[i - 1]), l = Math.hypot(d.x, d.y); if (l > best) { best = l; yaw = yawOf(d); } } }
  // ohne waagrechte Leitung liegt die erste Raumwand gerade, höchstens 45° gedreht
  if (!best && shapes(s)[0]) { const [a, b] = shapes(s)[0].pts; yaw = yawOf(sub(b, a)); yaw -= Math.round(yaw / 90) * 90; }
  return -yaw;
}

/** Kennungen hängen an den Teilen des Aufmaßes: Beim erneuten Einfügen findet jedes Teil sein altes wieder */
export function planPage(s: Survey, name: string, base?: PlanLevel[]): { page: PlanPage; roots: string[] } {
  const page = makePage("plan", name), yaw = s.yaw ??= s.on ? 0 : straighten(s);
  if (!s.on) { page.camera = true; s.walls = true; } page.survey = structuredClone(s);
  const P = (p: V3): V3 => { const q = turn(p, yaw); return { x: Math.round(q.x * 10) / 10, y: Math.round(q.y * 10) / 10, z: Math.round(q.z) }; };
  const levels: PlanLevel[] = base?.length ? structuredClone(base) : [{ id: GROUND_ID, name: "Boden", height: 0, color: LEVEL_COLORS[0], background: null, mmPerPx: null }];
  const levelAt = (z: number, key: string): PlanLevel => {
    const have = levels.reduce((a, b) => (Math.abs(b.height - z) < Math.abs(a.height - z) ? b : a));
    if (Math.abs(have.height - z) <= SAME) return have;
    const l: PlanLevel = { id: `ebene-${key}`, name: `Höhe ${formatHeight(z)}`, height: z, color: LEVEL_COLORS[levels.length % LEVEL_COLORS.length], background: null, mmPerPx: null };
    levels.push(l);
    return l;
  };
  const devId = new Map<string, string>();
  for (const d of s.devices) {
    // an der Wand sitzt das Gerät mit dem Rücken auf der Wandfläche; auf dem Boden schaut es von der Wand weg, an der die Leitung hochgeht
    const wall = d.surf.kind === "wand" ? d.surf : s.runs.filter((r) => r.device === d.id).flatMap((r) => r.legs).find((l) => l.surf.kind === "wand")?.surf;
    const n = wall && turn(wall.n, yaw), back = d.surf.kind === "wand" ? PLACEHOLDER_DEVICE_MM[d.kind].h / 2 : 0, p = P(d.p), e = makeDevice({ x: p.x + (n?.x ?? 0) * back, y: p.y + (n?.y ?? 0) * back }, d.kind, d.label);
    e.id = d.id; e.level = levelAt(p.z, d.id).id;
    e.rotation = wall && n ? Math.round(facing({ ...wall, n })) : 0;
    const h = heightIn(s, d.room, d.p);
    if (h !== null) { e.mountHeight = Math.max(0, Math.round(h)); e.mountReference = "Anschluss, mit der Kamera gemessen"; }
    e.note = room(s, d.room).name;
    devId.set(d.id, e.id); page.elements.push(e);
  }
  /** letztes Stück je Zug, dort schließt die Fortsetzung an */
  const last = new Map<string, Pipe>();
  const roots: string[] = [];
  for (const r of s.runs) {
    const pts = points(r).map(P);
    let prev: Pipe | null = (r.from && last.get(r.from)) || null, cur: Pipe | null = null, z = levelAt(pts[0].z, r.id), first = true;
    const push = (q: Pipe, i: number) => {
      q.id = `${r.id}-${i}`;
      if (prev) q.join = { id: prev.id, atStart: false }; else roots.push(q.id);
      if (first && r.device) q.deviceId = devId.get(r.device) ?? null;
      if (first && !r.device && (r.at || prev?.endDeviceId)) q.deviceId = r.at ?? prev!.endDeviceId;
      first = false; prev = q; page.elements.push(q);
    };
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], h = Math.hypot(b.x - a.x, b.y - a.y), dz = Math.abs(b.z - a.z);
      if (h < 1 && dz < 1) continue;
      if (dz <= SAME) {
        // waagrecht: an das vorige waagrechte Stück anhängen
        if (cur) cur.points.push({ x: b.x, y: b.y });
        else { cur = makePipe([{ x: a.x, y: a.y }, { x: b.x, y: b.y }], "kaelte-saug"); cur.level = z.id; push(cur, i); }
        continue;
      }
      cur = null;
      const to = levelAt(b.z, `${r.id}-${i}`), next = pts[i + 1];
      // senkrecht zwischen zwei waagrechten Stücken: das übernimmt der Ebenenwechsel; sonst ein eigenes Stück im Raum
      if (!(h <= SAME && prev && !prev.slope && next && Math.abs(next.z - b.z) <= SAME && Math.hypot(next.x - b.x, next.y - b.y) >= 1)) {
        const q = makePipe([{ x: a.x, y: a.y }, { x: b.x, y: b.y }], "kaelte-saug");
        q.level = z.id; q.slope = true; q.heights.start = z.height; q.heights.end = to.height;
        push(q, i);
      }
      z = to;
    }
    if (prev) {
      last.set(r.id, prev);
      if (r.end?.kind === "device" && prev.id !== (r.from && last.get(r.from)?.id)) prev.endDeviceId = devId.get(r.end.id) ?? null;
      if (r.end?.kind === "plan") prev.endDeviceId = r.end.id;
    }
  }
  for (const x of s.holes) {
    const p = P(x.p), n = turn(x.surf.n, yaw), e = makeNote({ x: p.x, y: p.y }, { x: p.x + n.x * 700 + 400, y: p.y + n.y * 700 + 300 });
    const where = x.surf.kind === "wand" ? "Wand" : "Decke";
    e.id = x.id; e.level = levelAt(p.z, x.id).id;
    e.text = `Durchbruch ${x.n} · ${room(s, x.room).name}${x.toRoom ? ` → ${room(s, x.toRoom).name}` : ""}\n${where} ${x.thickness === null ? "Dicke offen" : `${meters(x.thickness)} m`} · Höhe ${formatHeight(p.z)}`;
    page.elements.push(e);
  }
  if (!s.on) for (const w of autoWalls(s)) {
    // Kleine Unterschiede im gemessenen Fußboden ergeben keine eigene Ebene
    const near = levels.reduce((a, b) => (Math.abs(b.height - w.base) < Math.abs(a.height - w.base) ? b : a)), lv = Math.abs(near.height - w.base) <= 300 ? near : levelAt(Math.round(w.base), w.id);
    const Q = (q: { x: number; y: number }) => { const p = P({ ...q, z: 0 }); return { x: p.x, y: p.y }; };
    page.elements.push({ id: w.id, type: "wall", shape: "rect", points: w.points.map(Q), height: Math.round(w.top - lv.height), auto: { holes: w.holes.map((h) => ({ ...P(h) })), ...(w.room ? { room: { x: turn(w.room.out, yaw).x, y: turn(w.room.out, yaw).y, len: Math.round(w.room.len), ...(w.room.typed ? { typed: true } : {}) } } : {}) }, level: lv.id });
    const wall = page.elements.at(-1) as Wall;
    for (const g of w.of ?? []) for (const [n, o] of (shapes(s).find((x) => x.id === g.shape)?.openings ?? []).entries()) {
      if (o.wall !== g.i) continue;
      const at = Q(add(g.a, g.u, (o.x0 + o.x1) / 2)), door = o.kind === "door", r10 = (v: number) => Math.round(v / 10) * 10;
      const e: Opening = { id: `oeffnung-${g.shape}-${g.i}-${n}`, type: "opening", kind: o.kind, wallId: wall.id, at, angle: yawOf(turn(g.u, yaw)), width: r10(o.x1 - o.x0), height: r10(o.z1 - o.z0), sill: door ? null : r10(o.z0), flip: 0, level: lv.id };
      reattachOpening(e, wall); page.elements.push(e);
    }
  }
  for (const x of shapes(s)) {
    const flo = levels.reduce((a, b) => (Math.abs(b.height - x.pts[0].z) < Math.abs(a.height - x.pts[0].z) ? b : a)).id, E = edgesOf(x);
    // Maße innen an den Wänden, dazu ein Schild mit Fläche und Höhe
    E.forEach((e, i) => { const a = P(add(e.a, e.out, -160)), b = P(add(e.b, e.out, -160)); page.elements.push({ id: `mass-${x.id}-${i}`, type: "measure", a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, level: flo }); });
    if (x.open) continue;
    const c = P({ x: x.pts.reduce((n, p) => n + p.x, 0) / x.pts.length, y: x.pts.reduce((n, p) => n + p.y, 0) / x.pts.length, z: 0 }), e = makeNote({ x: c.x - 600, y: c.y }, { x: c.x - 599, y: c.y });
    e.id = `raum-${x.id}`; e.level = flo; e.color = "#2f8fe0";
    e.text = `${room(s, x.room).name}\n${x.typed ? "" : "≈ "}${(areaOf(x) / 1e6).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} m² · Höhe ${x.height === null ? "offen" : `${meters(x.height)} m`}`;
    page.elements.push(e);
  }
  page.levels = levels.sort((a, b) => a.height - b.height);
  // Zuerst die Ebene zeigen, auf der die meiste Leitung liegt (der Boden ist meist leer)
  const onIt = (l: PlanLevel) => page.elements.reduce((n, e) => n + (e.type === "pipe" && e.level === l.id ? e.points.reduce((m, q, i, A) => m + (i ? Math.hypot(q.x - A[i - 1].x, q.y - A[i - 1].y) : 0), 1) : 0), 0);
  page.activeLevel = page.levels.reduce((a, b) => (onIt(b) > onIt(a) ? b : a)).id;
  return { page, roots };
}

/** Blatt in das Projekt legen (ein leeres Blatt wird ersetzt) und Begleitleitungen ergänzen; twin = Saug- und Flüssigkeitsleitung als Doppelleitung */
export function insertSurvey(p: PlanProject, s: Survey, twin = false): PlanPage {
  const n = p.pages.filter((x) => x.name.startsWith("Aufmaß")).length + 1;
  const { page, roots } = planPage(s, `Aufmaß ${n}`);
  // Gerätenamen dürfen im Projekt nur einmal vorkommen
  for (const e of page.elements) if (e.type === "device") { const all = p.pages.flatMap((x) => x.elements); if (all.some((x) => x.type === "device" && x.label === e.label)) e.label = nextDeviceLabel([...all, ...page.elements.filter((x) => x !== e)], e.kind); }
  const i = p.pages.findIndex((x) => x.id === p.activePageId), old = p.pages[i];
  if (old && !old.elements.length && !old.background && old.kind === "plan" && !(old.levels && old.levels.length > 1)) p.pages[i] = page; else p.pages.push(page);
  p.activePageId = page.id; page.survey!.sheet = s.sheet = page.id;
  const a = s.along;
  if (a && (a.second || a.duct || a.cond || a.elec)) for (const id of roots) { addCompanions(p, id, pairOf("kaelte-saug"), a); if (a.second && twin) markTwins(p, id, true); }
  countHoles(p, page, s);
  return page;
}
export const surveyLength = (s: Survey): number => s.runs.reduce((n, r) => n + points(r).reduce((m, q, i, P) => m + (i ? dist(P[i - 1], q) : 0), 0), 0);

/** Durchbrüche in der Stückliste */
function countHoles(p: PlanProject, page: PlanPage, s: Survey): void {
  for (const kind of ["Wanddurchbruch", "Deckendurchbruch"]) {
    const l = s.holes.filter((x) => (x.surf.kind === "wand") === (kind === "Wanddurchbruch")), id = `${kind}-${page.id}`, have = p.bom.manual.find((m) => m.id === id);
    const note = `${page.name}: ${l.map((x) => `Nr. ${x.n}${x.thickness === null ? "" : ` (${meters(x.thickness)} m)`}`).join(", ")}`;
    if (have) { have.qty = l.length; have.note = note; } else if (l.length) p.bom.manual.push({ id, text: kind, spec: "Durchmesser offen", qty: l.length, unit: "Stk", note });
  }
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Neu gerechnetes Teil: Was sich im Aufmaß geändert hat, gilt; alles andere bleibt, wie es im Plan steht */
function blend<T extends object>(mine: T, before: T | undefined, now: T): T {
  const m = mine as Record<string, unknown>, b = (before ?? {}) as Record<string, unknown>, n = now as Record<string, unknown>, out = { ...m };
  for (const k of new Set([...Object.keys(n), ...Object.keys(b)])) if (!same(b[k], n[k])) { if (k in n) out[k] = n[k]; else delete out[k]; }
  return out as T;
}
/** Eigenschaften, die man einer Begleitleitung im Plan geben kann */
const KEEP = ["label", "color", "diameter", "dimension", "material", "insulation", "flow", "width", "height", "basis", "shape"];
/**
 * Geändertes oder weitergeführtes Aufmaß in sein Blatt zurückschreiben. Eigene Ergänzungen im Plan und eingetragene
 * Angaben (Material, Durchmesser, Beschriftung …) bleiben; gelöschte Teile kommen nicht wieder.
 * false = Das Blatt gehört nicht mehr zu diesem Aufmaß.
 */
export function updateSurvey(p: PlanProject, pageId: string, s: Survey, twin = false): boolean {
  const page = p.pages.find((x) => x.id === pageId), was = page?.survey; if (!page || !was) return false;
  // auf einem gezeichneten Grundriss gelten dessen Ebenen; nur die zum Aufmaß angelegten entstehen jedes Mal neu
  const base = s.on ? levelsOf(page).filter((l) => ![...was.runs, ...was.holes, ...was.devices].some((x) => l.id.startsWith(`ebene-${x.id}`))) : undefined;
  const before = planPage(structuredClone(was), page.name, base).page, { page: now, roots } = planPage(s, page.name, base);
  const old = new Map(page.elements.map((e) => [e.id, e])), gen0 = new Map(before.elements.map((e) => [e.id, e])), lines = page.elements.filter((e): e is Extract<PlanElement, { type: "pipe" | "duct" }> => e.type === "pipe" || e.type === "duct");
  // Begleitleitungen werden neu daneben gelegt; ihre Angaben merken
  const mains = lines.filter((e): e is Pipe => e.type === "pipe" && gen0.has(e.id)), other = pairOf("kaelte-saug"), comp = new Map<string, PlanElement>(), gone = new Set<string>();
  const pick: Partial<Record<"second" | "duct" | "cond" | "elec", boolean>> = {};
  for (const m of mains) if (m.bundle) for (const x of lines) if (x.bundle === m.bundle && x !== m) {
    const k = companionKind(x, m, other); if (!k || k === "refr") continue;
    comp.set(`${m.id} ${k}`, x); gone.add(x.id); pick[k] = true;
  }
  // schon gezeichnete Rohre behalten ihre Verlegeart, sonst gilt der Standard
  const double = pick.second ? lines.some((x) => x.type === "pipe" && x.twin) : twin;
  const a = s.along; if (a && !same(a, was.along)) for (const k of ["second", "duct", "cond", "elec"] as const) pick[k] = a[k];
  const fresh: PlanElement[] = [];
  for (const e of now.elements) {
    const o = old.get(e.id); if (!o) { if (!gen0.has(e.id) || (e.type === "wall" && !was.walls)) fresh.push(e); continue; }
    const q = blend(o, gen0.get(e.id), e); if (q.type === "pipe") { delete q.bundle; delete q.lane; } fresh.push(q);
  }
  // Gerätenamen dürfen im Projekt nur einmal vorkommen
  const others = p.pages.flatMap((x) => (x === page ? x.elements.filter((e) => !gen0.has(e.id)) : x.elements));
  for (const e of fresh) if (e.type === "device" && !old.has(e.id) && [...others, ...fresh].some((x) => x !== e && x.type === "device" && x.label === e.label)) e.label = nextDeviceLabel([...others, ...fresh.filter((x) => x !== e)], e.kind);
  const own = page.elements.filter((e) => !gen0.has(e.id) && !gone.has(e.id)), ids = new Set([...fresh, ...own].map((e) => e.id));
  page.elements = [...fresh, ...own];
  // Ebenen: eigene behalten, verschwundene durch die nächstgelegene ersetzen
  const lv0 = new Map((before.levels ?? []).map((l) => [l.id, l])), oldLv = page.levels ?? [], levels = (now.levels ?? []).map((l) => { const o = oldLv.find((x) => x.id === l.id); return o ? blend(o, lv0.get(l.id), l) : l; });
  for (const l of oldLv) if (!levels.some((x) => x.id === l.id) && (!lv0.has(l.id) || l.background)) levels.push(l);
  for (const e of page.elements) if ("level" in e && e.level && !levels.some((l) => l.id === e.level)) { const z = oldLv.find((l) => l.id === e.level)?.height ?? 0; e.level = levels.reduce((x, y) => (Math.abs(y.height - z) < Math.abs(x.height - z) ? y : x)).id; }
  page.levels = levels.sort((x, y) => x.height - y.height);
  if ((s.on && s.runs.length) || !page.levels.some((l) => l.id === page.activeLevel)) page.activeLevel = now.activeLevel;
  for (const e of page.elements) if ((e.type === "pipe" || e.type === "duct") && e.join && !ids.has(e.join.id) && !gone.has(e.join.id)) e.join = null;
  page.survey = now.survey;
  p.activePageId = page.id;
  if (Object.values(pick).some(Boolean)) for (const id of roots) if (ids.has(id)) { addCompanions(p, id, other, pick); if (pick.second) markTwins(p, id, double); }
  // neue Begleitleitungen bekommen Kennung und Angaben der alten zurück
  const rename = new Map<string, string>(), all = page.elements.filter((e): e is Extract<PlanElement, { type: "pipe" | "duct" }> => e.type === "pipe" || e.type === "duct");
  for (const m of all) if (m.type === "pipe" && m.bundle && fresh.some((e) => e.id === m.id)) for (const x of all) if (x.bundle === m.bundle && x !== m) {
    const k = companionKind(x, m, other), o = k && comp.get(`${m.id} ${k}`); if (!o) continue;
    for (const f of KEEP) if (f in o) (x as unknown as Record<string, unknown>)[f] = (o as unknown as Record<string, unknown>)[f];
    rename.set(x.id, o.id);
  }
  for (const e of all) { const t = rename.get(e.id); if (t) e.id = t; if (e.join) e.join = { ...e.join, id: rename.get(e.join.id) ?? e.join.id }; }
  const end = new Set(page.elements.map((e) => e.id)); for (const e of all) if (e.join && !end.has(e.join.id)) e.join = null;
  countHoles(p, page, s);
  return true;
}
/** Aufmaß auf einem Blatt mit gezeichneten Wänden anfangen; danach gilt `updateSurvey` */
export function openOn(p: PlanProject, pageId: string, s: Survey): boolean {
  const page = p.pages.find((x) => x.id === pageId); if (!page) return false;
  page.survey ??= { ...structuredClone(s), runs: [], holes: [], devices: [], sheet: pageId };
  return true;
}
/** Wo die Nummern der Strecken im Plan stehen (mm) */
export function legMarks(s: Survey): { n: number; x: number; y: number; up: boolean }[] {
  const L = legList(s), yaw = s.yaw ?? 0;
  return L.filter((l) => !l.through).map((l) => { const q = turn(l.mid, yaw); return { n: l.n, x: q.x, y: q.y, up: / (hoch|runter)$/.test(l.name) }; });
}
