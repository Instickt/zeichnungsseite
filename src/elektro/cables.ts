/** Kabelwege räumlich: je Stromkreis die Strecken vom Verteiler bis zum Bauteil (mm, z über dem Fußboden). Für 3D-Ansicht und Gebäudeplanung. */
import type { ElView } from "./draw";
import { besideWindow } from "./outfit";
import { height, isHome } from "./model";

export interface CableWay { no: number; name: string; color: string; /** Halbmesser zur Anschauung */ r: number; ways: [number, number, number][][] }
export function cableWays(v: ElView): CableWay[] {
  const { site, plan } = v, home = isHome(site); if (!plan) return [];
  return plan.circuits.map((c) => {
    const o = (v.lanes.get(c.no) ?? 0) * (home ? 44 : 100), z = site.routeZ + o * 0.35, ways: [number, number, number][][] = [], b0 = plan.board, first = c.route.branches[0];
    if (first) ways.push([[b0.at.x, b0.at.y, height(b0)], [b0.at.x, b0.at.y, z], [first.pts[0].x + o, first.pts[0].y + o, z]]);
    for (const b of c.route.branches) {
      const d = c.devs.find((x) => x.id === b.dev); if (!d) continue; const q = besideWindow(site, d), end = q ? q.at : b.pts[b.pts.length - 1], side = q ? q.at : d.at;
      ways.push([...b.pts.map((p): [number, number, number] => [p.x + o, p.y + o, z]), [end.x, end.y, z], [side.x, side.y, q ? height(d) : z], [d.at.x, d.at.y, height(d)]]);
    }
    return { no: c.no, name: c.name, color: c.color, r: home ? 20 : 45, ways };
  });
}
