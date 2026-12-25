/** Wände, Türen, Geräte und Leitungen eines Blatts für das Messen ab einem Standort. `yaw` = Drehung des Aufmaßes im Plan (Grad). */
import { openingGeo, openingSize, outlineOf } from "../plan/building";
import { DEVICE_KIND } from "../plan/elements";
import { activeLevel, groundLevel, levelOfElement, levelsOf } from "../plan/levels";
import type { PlanPage, Wall } from "../plan/model";
import { lineRuns } from "../plan/runs3d";
import { turn } from "./geo";
import type { P2, Site, Storey } from "./walk";

/** Wände, deren Lage stimmt: gezeichnet, aus dem Grundriss erkannt oder als Raum aufgenommen. Reine Anschauung zählt nicht. */
export const firmWalls = (page: PlanPage): Wall[] => page.elements.filter((e): e is Wall => e.type === "wall" && (!e.auto || !!e.auto.room));

/** Stockwerke: Ebenen, auf denen Wände stehen. Ebenen nur für Leitungen (z. B. unter der Decke) sind keine. */
export function storeysOf(page: PlanPage): Storey[] {
  const out: Storey[] = [];
  for (const { w, l } of firmWalls(page).map((w) => ({ w, l: levelOfElement(page, w) })).sort((a, b) => a.l.height - b.l.height)) {
    const last = out.at(-1), top = w.height ? l.height + w.height : null;
    // ein Podest oder eine Brüstung ist kein eigenes Stockwerk
    if (last && l.height - last.floor < 1800) { if (top !== null && (last.top === null || top > last.top)) last.top = top; } else out.push({ floor: l.height, name: l.name, top });
  }
  return out;
}
/** Stockwerk, das man gerade im Plan ansieht */
export const storeyNow = (page: PlanPage): Storey | null => { const z = activeLevel(page).height, S = storeysOf(page); return S.filter((x) => x.floor <= z + 1).at(-1) ?? S[0] ?? null; };
/** Stockwerk, auf dem der Standort sitzt; ohne Standort das gezeigte */
export const standStorey = (page: PlanPage): Storey | null => { const z = page.stand?.z; return z === undefined ? storeyNow(page) : storeysOf(page).find((x) => Math.abs(x.floor - z) < 5) ?? storeyNow(page); };

export const intoSite = (p: P2, yaw: number): P2 => { const q = turn({ ...p, z: 0 }, -yaw); return { x: q.x, y: q.y }; };
export const intoPage = (p: P2, yaw: number): P2 => { const q = turn({ ...p, z: 0 }, yaw); return { x: Math.round(q.x), y: Math.round(q.y) }; };

export function siteOf(page: PlanPage, yaw = 0): Site {
  const T = (p: P2) => intoSite(p, yaw), D = (p: P2) => intoSite(p, yaw), walls = firmWalls(page), byId = new Map(walls.map((w) => [w.id, w]));
  const measured = new Set(page.survey?.runs.map((r) => r.id) ?? []), own = new Set(page.survey?.devices.map((d) => d.id) ?? []);
  const s: Site = { storeys: storeysOf(page), levels: levelsOf(page).map((l) => ({ z: l.height, name: l.name, color: l.color })), walls: [], gaps: [], floor: groundLevel(page).height, marks: [], lines: [] };
  for (const w of walls) { const z0 = levelOfElement(page, w).height; s.walls.push({ outline: outlineOf(w).map(T), z0, z1: w.height ? z0 + w.height : null, ...(w.auto ? { rough: true } : {}) }); }
  for (const o of page.elements) {
    if (o.type !== "opening") continue;
    const w = byId.get(o.wallId), g = w && openingGeo(o, w); if (!w || !g) continue;
    const z = levelOfElement(page, w).height, k = openingSize(o), hw = g.width / 2, back = { x: g.at.x + g.n.x * g.depth, y: g.at.y + g.n.y * g.depth }, out = { x: -g.n.x, y: -g.n.y };
    const side = (c: P2, n: P2) => [-hw, hw].map((q) => ({ p: T({ x: c.x + g.u.x * q, y: c.y + g.u.y * q }), n: D(n) }));
    s.gaps.push({ rect: g.rect.map(T), z0: z + k.sill, z1: z + k.sill + k.height, door: o.kind === "door", mid: T({ x: (g.at.x + back.x) / 2, y: (g.at.y + back.y) / 2 }), jambs: [...side(g.at, out), ...side(back, g.n)] });
  }
  for (const e of page.elements) if (e.type === "device" && !own.has(e.id)) s.marks.push({ id: e.id, label: e.label || DEVICE_KIND[e.kind].label, p: T(e.at), z: e.mountHeight === null ? null : levelOfElement(page, e).height + e.mountHeight, level: levelOfElement(page, e).height });
  for (const r of lineRuns(page)) {
    // selbst Gemessenes zeichnet das Aufmaß; Begleitleitungen liegen auf derselben Bahn
    const l = r.line; if (r.shared || [...measured].some((id) => l.id.startsWith(`${id}-`)) || (l.bundle && page.elements.some((e) => "bundle" in e && e.bundle === l.bundle && [...measured].some((id) => e.id.startsWith(`${id}-`))))) continue;
    for (const pts of [r.riser, r.points]) if (pts && pts.length > 1) s.lines.push({ color: l.color, pts: pts.map((p) => ({ ...T(p), z: p.z })) });
  }
  return s;
}
