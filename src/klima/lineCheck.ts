/**
 * Passt die gezeichnete Leitung zum Gerät? Länge und Höhe kommen aus dem Plan, die Grenzen und die Nachfüllmenge aus dem
 * Datenblatt (trägt der Nutzer ein). Hier steht bewusst kein einziger Gerätewert: Sie sind bei jedem Modell anders.
 */
import { DEVICE_KIND } from "../plan/elements";
import { verticalOf } from "../plan/bom";
import { ownLength, riserOf, strandOf, type Line } from "../plan/levels";
import { deviceOfEnd, endHeight, networkOf } from "../plan/network";
import { indoorsAt, routeOf } from "../plan/trunk";
import type { Device, LinePlan, PlanPage } from "../plan/model";

export const emptyLinePlan = (): LinePlan => ({ maxEach: null, maxTotal: null, maxRise: null, preLength: null, perMeter: null, rise: null, extra: null });

export interface Run { id: string; name: string; /** einfache Länge in m; null = kein Maßstab oder nicht bis zum Außengerät */ length: number | null; /** Höhenunterschied in m aus dem Plan; null = Höhen offen */ rise: number | null }
const isCold = (l: Line): boolean => l.type === "pipe" && l.kind.startsWith("kaelte");
const vertical = (l: Line): number => ownLength(l) + verticalOf(l).mm;

/** Je Innengerät der Weg bis zum Außengerät. Saug- und Flüssigkeitsleitung laufen nebeneinander, es zählt die längere. */
export function runsOf(page: PlanPage, outdoor: Device): Run[] {
  const cold = page.elements.filter((e): e is Line => (e.type === "pipe" || e.type === "duct") && isCold(e)), systems = networkOf(page).systems;
  return indoorsAt(page, outdoor).map((d) => {
    const ways: { mm: number; rise: number | null }[] = [];
    for (const kind of ["kaelte-saug", "kaelte-fluessig"]) {
      const first = cold.filter((l) => l.type === "pipe" && l.kind === kind && [true, false].some((s) => deviceOfEnd(page, l, s)?.id === d.id));
      if (first.length !== 1) continue;
      const strand = strandOf(page, first[0]), route = strand.map((l) => routeOf(page, l)).find((r) => r);
      const sys = systems.find((s) => s.lines.some((l) => l.id === first[0].id));
      // eine Leitung nur zwischen diesen beiden Geräten: alle Stücke zählen, auch geteilte
      const direct = !route && sys && sys.devices.length === 2 && !sys.open.length && sys.devices.some((x) => x.id === outdoor.id);
      const parts = direct ? sys.lines : strand, last = route?.legs.at(-1)?.line;
      if (!direct && (!route || route.device?.id !== outdoor.id)) continue;
      const mm = parts.reduce((s, l) => s + vertical(l) + (riserOf(page, l)?.length ?? 0), 0) + (route?.length ?? 0);
      const at = (dev: Device, lines: Line[]): number | null => { for (const l of lines) for (const s of [true, false]) if (deviceOfEnd(page, l, s)?.id === dev.id) return endHeight(page, l, s); return null; };
      const a = at(d, parts), b = at(outdoor, last ? [last] : parts);
      ways.push({ mm, rise: a === null || b === null ? null : Math.abs(a - b) / 1000 });
    }
    const far = ways.sort((x, y) => y.mm - x.mm)[0];
    return { id: d.id, name: d.label.trim() || DEVICE_KIND[d.kind].label, length: far && page.calibration ? Math.round(far.mm / 100) / 10 : null, rise: far?.rise ?? null };
  });
}

export type Level = "gut" | "zulang" | "offen";
export interface Check {
  /** je Innengerät mit Zuschlag */
  each: (Run & { level: Level })[];
  /** Summe aller Leitungen in m; null = eine Länge ist offen */
  total: number | null; totalLevel: Level;
  rise: number | null; riseLevel: Level; /** Höhe kommt aus dem Plan */ risePlan: boolean;
  /** Kältemittel zum Nachfüllen in g; 0 = nichts; null = Angaben fehlen */
  refill: number | null; /** Meter über der vorgefüllten Länge */ over: number | null;
  /** Höhen im Plan offen: senkrechte Stücke stecken nicht in der Länge */ flat: boolean;
}
const cmp = (v: number | null, max: number | null): Level => (v === null || max === null ? "offen" : v <= max + 1e-9 ? "gut" : "zulang");
const r1 = (n: number): number => Math.round(n * 10) / 10;

export function checkLines(runs: Run[], p: LinePlan): Check {
  const flat = runs.some((r) => r.length !== null && r.rise === null), extra = flat ? p.extra ?? 0 : 0;
  // Zuschlag nur dort, wo der Plan keine Höhe kennt
  const each = runs.map((r) => { const length = r.length === null ? null : r1(r.length + (r.rise === null ? extra : 0)); return { ...r, length, level: cmp(length, p.maxEach) }; });
  const total = !each.length || each.some((r) => r.length === null) ? null : r1(each.reduce((s, r) => s + r.length!, 0));
  const known = runs.length && runs.every((r) => r.rise !== null) ? r1(Math.max(...runs.map((r) => r.rise!))) : null, rise = p.rise ?? known;
  const over = total === null || p.preLength === null ? null : r1(Math.max(0, total - p.preLength));
  return {
    each, total, totalLevel: each.length > 1 ? cmp(total, p.maxTotal) : "gut", rise, riseLevel: cmp(rise, p.maxRise), risePlan: p.rise === null && known !== null,
    refill: over === null ? null : over === 0 ? 0 : p.perMeter === null ? null : Math.round(over * p.perMeter), over, flat,
  };
}
