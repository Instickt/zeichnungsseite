/** Elektro-Angaben beim Öffnen und im gemeinsamen Raum prüfen; der fertige Plan je Blatt wird nur bei Änderungen neu gerechnet. */
import type { PlanPage } from "../plan/model";
import type { Point } from "../viewport";
import { RATINGS, SECTIONS, VERLEGEART, type Curve, type Phases, type Verlegeart } from "./calc";
import { assign, build, type Plan } from "./circuits";
import { BASIS, KIND, ROOM_TYPE, newElectro, type Basis, type CircuitSet, type Electro, type ElDevice, type Kind, type LinkSet, type RoomType, type Site, type StoredRoom } from "./model";
import { LINKED, linkId, siteOf } from "./site";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number): number | undefined => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : undefined);
const str = (v: unknown, max = 100): string | undefined => (typeof v === "string" && v.trim() ? v.slice(0, max) : undefined);
const point = (v: unknown): Point | null => (isObj(v) && num(v.x, -1e8, 1e8) !== undefined && num(v.y, -1e8, 1e8) !== undefined ? { x: v.x as number, y: v.y as number } : null);
/** fehlende Angaben gar nicht erst anlegen: gleicher Inhalt ergibt gleiche Einträge */
const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
const art = (v: unknown): Verlegeart | undefined => (typeof v === "string" && Object.hasOwn(VERLEGEART, v) ? (v as Verlegeart) : undefined);
const curve = (v: unknown): Curve | undefined => (v === "B" || v === "C" ? v : undefined);
const phases = (v: unknown): Phases | undefined => (v === 1 || v === 3 ? v : undefined);
const oneOf = (v: unknown, l: readonly number[]): number | undefined => (l.includes(v as number) ? (v as number) : undefined);
const circuitNo = (v: unknown): number | undefined => { const n = num(v, 1, 999); return n === undefined ? undefined : Math.round(n); };

export function parseElDevice(e: Obj): ElDevice | null {
  const at = point(e.at); if (typeof e.id !== "string" || !at || typeof e.kind !== "string" || !Object.hasOwn(KIND, e.kind)) return null;
  return clean<ElDevice>({ id: e.id, type: "edev", kind: e.kind as Kind, at, dir: num(e.dir, -360, 720), name: str(e.name), watt: num(e.watt, 1, 1e6), phases: phases(e.phases), cos: num(e.cos, 0.1, 1), z: num(e.z, 0, 50_000), curve: curve(e.curve), circuit: circuitNo(e.circuit) });
}

export function parseElectro(v: unknown): Electro | null {
  if (!isObj(v)) return null;
  const b = isObj(v.basis) ? v.basis : {}, d = BASIS[b.use === "betrieb" ? "betrieb" : "wohnung"];
  const basis: Basis = {
    use: d.use, verlegeart: art(b.verlegeart) ?? d.verlegeart, grouped: Math.round(num(b.grouped, 1, 40) ?? d.grouped), temp: num(b.temp, 0, 60) ?? d.temp, zv: num(b.zv, 0.01, 3) ?? d.zv,
    feederLength: num(b.feederLength, 0, 1000) ?? d.feederLength, feederSection: num(b.feederSection, 1.5, 500) ?? d.feederSection, feederFuse: num(b.feederFuse, 10, 1000) ?? d.feederFuse, g: num(b.g, 0.05, 1) ?? d.g, ceiling: num(b.ceiling, 1500, 50_000) ?? null,
  };
  const hours = num(b.hours, 1, 8760), price = num(b.price, 0.001, 5); if (hours) basis.hours = hours; if (price) basis.price = price;
  const rooms: StoredRoom[] = (Array.isArray(v.rooms) ? v.rooms : []).slice(0, 500).flatMap((r): StoredRoom[] => {
    const at = isObj(r) ? point(r.at) : null; if (!isObj(r) || !at || typeof r.id !== "string") return [];
    const pts = Array.isArray(r.pts) ? r.pts.slice(0, 200).map(point).filter((p): p is Point => !!p) : [];
    return [clean<StoredRoom>({ id: r.id.slice(0, 80), name: str(r.name) ?? "Raum", type: typeof r.type === "string" && Object.hasOwn(ROOM_TYPE, r.type) ? (r.type as RoomType) : "sonstiges", at, pts: pts.length > 2 ? pts : undefined })];
  });
  const map = <T extends object>(o: unknown, ok: (k: string) => boolean, f: (x: Obj) => T): Record<string, T> => Object.fromEntries(Object.entries(isObj(o) ? o : {}).slice(0, 1000).filter(([k, x]) => ok(k) && isObj(x)).map(([k, x]) => [k, clean(f(x as Obj))] as const).filter(([, x]) => Object.keys(x).length));
  return {
    basis, rooms,
    circuits: map<CircuitSet>(v.circuits, (k) => /^\d{1,3}$/.test(k), (x) => ({ name: str(x.name), verlegeart: art(x.verlegeart), grouped: circuitNo(x.grouped), temp: num(x.temp, 0, 60), curve: curve(x.curve), fuse: oneOf(x.fuse, RATINGS), section: oneOf(x.section, SECTIONS), cable: x.cable === "NYY-J" ? "NYY-J" : undefined })),
    links: map<LinkSet>(v.links, (k) => k.length < 100 && k !== "__proto__", (x) => ({ watt: num(x.watt, 1, 1e6), phases: phases(x.phases), circuit: circuitNo(x.circuit), off: x.off === true ? true : undefined })),
  };
}

/** gemeinsamer Raum: je Angabe, Raum, Stromkreis und Gerät ein Eintrag, damit mehrere gleichzeitig planen können */
export function flatElectro(e: Electro): [string, unknown][] {
  return [...Object.entries(e.basis).map(([k, v]) => [`b.${k}`, v] as [string, unknown]), ...e.rooms.map((r) => [`r.${r.id}`, r] as [string, unknown]), ...Object.entries(e.circuits).map(([k, v]) => [`c.${k}`, v] as [string, unknown]), ...Object.entries(e.links).map(([k, v]) => [`l.${k}`, v] as [string, unknown])];
}
export function joinElectro(list: [string, unknown][]): unknown {
  if (!list.length) return undefined;
  const e = { basis: {} as Obj, rooms: [] as unknown[], circuits: {} as Obj, links: {} as Obj };
  for (const [k, v] of [...list].sort((a, b) => (a[0] < b[0] ? -1 : 1))) { const id = k.slice(2); if (k[0] === "b") e.basis[id] = v; else if (k[0] === "r") e.rooms.push(v); else if (k[0] === "c") e.circuits[id] = v; else if (k[0] === "l") e.links[id] = v; }
  return e;
}

/** Baustelle und gerechneter Plan eines Blatts; `plan` ist null ohne Elektro-Bauteile oder ohne Verteiler */
export interface ElData { site: Site; plan: Plan | null }
const cache = new Map<string, { key: string; data: ElData }>();
const keyOf = (page: PlanPage): string => JSON.stringify([page.electro, page.name, page.survey?.rooms, page.elements.filter((e) => e.type === "edev" || e.type === "wall" || e.type === "opening" || (e.type === "duct" && e.medium === "kabel") || (e.type === "device" && LINKED[e.kind]))]);
export const hasElectro = (page: PlanPage): boolean => page.elements.some((e) => e.type === "edev");
/** null ohne Maßstab */
export function dataOf(page: PlanPage): ElData | null {
  if (!page.calibration) return null;
  const c = cache.get(page.id), key = keyOf(page); if (c?.key === key) return c.data;
  const site = siteOf(page), data = { site, plan: hasElectro(page) ? build(site) : null }; if (cache.size > 30) cache.clear();
  cache.set(page.id, { key, data }); return data;
}
export const planOf = (page: PlanPage): Plan | null => (hasElectro(page) ? dataOf(page)?.plan ?? null : null);

/** Stromkreis-Nummern fest eintragen, damit sie bei späteren Änderungen gleich bleiben */
export function settle(page: PlanPage): void {
  const el = (page.electro ??= newElectro()), nos = assign(siteOf(page));
  for (const e of page.elements) {
    if (e.type === "edev") { const n = nos.get(e.id); if (n && !e.circuit) e.circuit = n; }
    else if (e.type === "device" && LINKED[e.kind]) { const n = nos.get(linkId(e)); if (n && el.links[e.id]?.circuit !== n) el.links[e.id] = { ...el.links[e.id], circuit: n }; }
  }
}
