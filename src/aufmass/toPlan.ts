/**
 * Aufmaß → Leitungsplan: ein neues Blatt mit Ebenen (je gemessener Höhe), Leitungen, Geräten und Durchbrüchen.
 * Alles sind normale Bauteile des Leitungsplans – 2D, 3D, Stückliste, Angebot und Rechnung arbeiten damit wie gewohnt.
 */
import { makeDevice, makeNote, makePipe, nextDeviceLabel } from "../plan/elements";
import { GROUND_ID, LEVEL_COLORS, formatHeight } from "../plan/levels";
import { makePage, newId, type Pipe, type PlanLevel, type PlanPage, type PlanProject } from "../plan/model";
import { addCompanions, pairOf } from "../plan/mouseMenu";
import { dist, turn, yawOf, sub, type V3 } from "./geo";
import { facing, heightIn, points, room, type Survey } from "./survey";

/** gleiche Höhe (mm) */
const SAME = 5;
const meters = (mm: number) => (mm / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Drehung, mit der die längste waagrechte Strecke gerade im Plan liegt */
function straighten(s: Survey): number {
  let best = 0, yaw = 0;
  for (const r of s.runs) { const P = points(r); for (let i = 1; i < P.length; i++) { const d = sub(P[i], P[i - 1]), l = Math.hypot(d.x, d.y); if (l > best) { best = l; yaw = yawOf(d); } } }
  return -yaw;
}

export function planPage(s: Survey, name: string): { page: PlanPage; roots: string[] } {
  const page = makePage("plan", name), yaw = straighten(s);
  page.camera = true;
  const P = (p: V3): V3 => { const q = turn(p, yaw); return { x: Math.round(q.x * 10) / 10, y: Math.round(q.y * 10) / 10, z: Math.round(q.z) }; };
  const levels: PlanLevel[] = [{ id: GROUND_ID, name: "Boden", height: 0, color: LEVEL_COLORS[0], background: null, mmPerPx: null }];
  const levelAt = (z: number): PlanLevel => {
    const have = levels.reduce((a, b) => (Math.abs(b.height - z) < Math.abs(a.height - z) ? b : a));
    if (Math.abs(have.height - z) <= SAME) return have;
    const l: PlanLevel = { id: newId("ebene"), name: `Höhe ${formatHeight(z)}`, height: z, color: LEVEL_COLORS[levels.length % LEVEL_COLORS.length], background: null, mmPerPx: null };
    levels.push(l);
    return l;
  };
  const devId = new Map<string, string>();
  for (const d of s.devices) {
    const p = P(d.p), e = makeDevice({ x: p.x, y: p.y }, d.kind, d.label);
    e.level = levelAt(p.z).id;
    e.rotation = d.surf.kind === "wand" ? Math.round(facing({ ...d.surf, n: turn(d.surf.n, yaw) })) : 0;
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
    let prev: Pipe | null = (r.from && last.get(r.from)) || null, cur: Pipe | null = null, z = levelAt(pts[0].z), first = true;
    const push = (q: Pipe) => {
      if (prev) q.join = { id: prev.id, atStart: false }; else roots.push(q.id);
      if (first && r.device) q.deviceId = devId.get(r.device) ?? null;
      if (first && !r.device && prev?.endDeviceId) q.deviceId = prev.endDeviceId;
      first = false; prev = q; page.elements.push(q);
    };
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], h = Math.hypot(b.x - a.x, b.y - a.y), dz = Math.abs(b.z - a.z);
      if (h < 1 && dz < 1) continue;
      if (dz <= SAME) {
        // waagrecht: an das vorige waagrechte Stück anhängen
        if (cur) cur.points.push({ x: b.x, y: b.y });
        else { cur = makePipe([{ x: a.x, y: a.y }, { x: b.x, y: b.y }], "kaelte-saug"); cur.level = z.id; push(cur); }
        continue;
      }
      cur = null;
      const to = levelAt(b.z), next = pts[i + 1];
      // senkrecht zwischen zwei waagrechten Stücken: das übernimmt der Ebenenwechsel; sonst ein eigenes Stück im Raum
      if (!(h <= SAME && prev && !prev.slope && next && Math.abs(next.z - b.z) <= SAME && Math.hypot(next.x - b.x, next.y - b.y) >= 1)) {
        const q = makePipe([{ x: a.x, y: a.y }, { x: b.x, y: b.y }], "kaelte-saug");
        q.level = z.id; q.slope = true; q.heights.start = z.height; q.heights.end = to.height;
        push(q);
      }
      z = to;
    }
    if (prev) {
      last.set(r.id, prev);
      if (r.end?.kind === "device" && prev.id !== (r.from && last.get(r.from)?.id)) prev.endDeviceId = devId.get(r.end.id) ?? null;
    }
  }
  for (const x of s.holes) {
    const p = P(x.p), n = turn(x.surf.n, yaw), e = makeNote({ x: p.x, y: p.y }, { x: p.x + n.x * 700 + 400, y: p.y + n.y * 700 + 300 });
    const where = x.surf.kind === "wand" ? "Wand" : "Decke";
    e.level = levelAt(p.z).id;
    e.text = `Durchbruch ${x.n} · ${room(s, x.room).name}${x.toRoom ? ` → ${room(s, x.toRoom).name}` : ""}\n${where} ${x.thickness === null ? "Dicke offen" : `${meters(x.thickness)} m`} · Höhe ${formatHeight(p.z)}`;
    page.elements.push(e);
  }
  page.levels = levels.sort((a, b) => a.height - b.height);
  // Zuerst die Ebene zeigen, auf der die meiste Leitung liegt (der Boden ist meist leer)
  const onIt = (l: PlanLevel) => page.elements.reduce((n, e) => n + (e.type === "pipe" && e.level === l.id ? e.points.reduce((m, q, i, A) => m + (i ? Math.hypot(q.x - A[i - 1].x, q.y - A[i - 1].y) : 0), 1) : 0), 0);
  page.activeLevel = page.levels.reduce((a, b) => (onIt(b) > onIt(a) ? b : a)).id;
  return { page, roots };
}

/** Blatt in das Projekt legen (ein leeres Blatt wird ersetzt) und Begleitleitungen ergänzen */
export function insertSurvey(p: PlanProject, s: Survey): PlanPage {
  const n = p.pages.filter((x) => x.name.startsWith("Aufmaß")).length + 1;
  const { page, roots } = planPage(s, `Aufmaß ${n}`);
  // Gerätenamen dürfen im Projekt nur einmal vorkommen
  for (const e of page.elements) if (e.type === "device") { const all = p.pages.flatMap((x) => x.elements); if (all.some((x) => x.type === "device" && x.label === e.label)) e.label = nextDeviceLabel([...all, ...page.elements.filter((x) => x !== e)], e.kind); }
  const i = p.pages.findIndex((x) => x.id === p.activePageId), old = p.pages[i];
  if (old && !old.elements.length && !old.background && old.kind === "plan" && !(old.levels && old.levels.length > 1)) p.pages[i] = page; else p.pages.push(page);
  p.activePageId = page.id;
  const a = s.along;
  if (a && (a.second || a.duct || a.cond || a.elec)) for (const id of roots) addCompanions(p, id, pairOf("kaelte-saug"), a);
  for (const kind of ["Wanddurchbruch", "Deckendurchbruch"]) {
    const l = s.holes.filter((x) => (x.surf.kind === "wand") === (kind === "Wanddurchbruch"));
    if (l.length) p.bom.manual.push({ id: newId("b"), text: kind, spec: "Durchmesser offen", qty: l.length, unit: "Stk", note: `${page.name}: ${l.map((x) => `Nr. ${x.n}${x.thickness === null ? "" : ` (${meters(x.thickness)} m)`}`).join(", ")}` });
  }
  return page;
}
export const surveyLength = (s: Survey): number => s.runs.reduce((n, r) => n + points(r).reduce((m, q, i, P) => m + (i ? dist(P[i - 1], q) : 0), 0), 0);
