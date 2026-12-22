/** Teile gezielt drehen oder schieben: genau um einen Winkel bzw. eine Strecke, Abhängigkeiten bleiben erfüllt. */
import type { Constraint } from "./model";
import { moveAbout, solve, unitsOf, type Ctx } from "./solver";
import { norm, qaxis, scale, QI, type Pose, type V3 } from "./vec";

export type Motion = { kind: "turn"; p: V3; d: V3 } | { kind: "push"; d: V3 };

/**
 * Lage aller Teile, wenn die Einheit von `part` ab der Ausgangslage `base` um `amount` (rad bzw. mm) bewegt wird.
 * null: Die Abhängigkeiten lassen das nicht zu. `near` = Ausgangslage für mitbewegte Teile (letzte gültige Lage).
 */
export function moved(ctx: Ctx, cons: Constraint[], part: string, base: Map<string, Pose>, m: Motion, amount: number, near?: Map<string, Pose>): Map<string, Pose> | null {
  const unit = unitsOf(ctx).find((u) => u.some((p) => p.id === part));
  if (!unit || unit.some((p) => p.fixed)) return null;
  const out = new Map(near ?? base), q = m.kind === "turn" ? qaxis(m.d, amount) : QI;
  for (const p of unit) out.set(p.id, m.kind === "turn" ? moveAbout(base.get(p.id)!, m.p, q) : moveAbout(base.get(p.id)!, [0, 0, 0], QI, scale(norm(m.d), amount)));
  if (!cons.length) return out;
  const want = out.get(part)!;
  const r = solve(ctx, cons, { start: out, maxIter: 40 });
  if (!r.ok) return null;
  // Löser musste das Teil selbst wieder zurückholen → Bewegung ist nicht möglich
  const got = r.poses.get(part)!, dq = Math.abs(got.q.reduce((s, x, i) => s + x * want.q[i], 0));
  if (2 * Math.acos(Math.min(1, dq)) > 0.01 || (m.kind === "push" && Math.hypot(...got.p.map((x, i) => x - want.p[i])) > 0.05)) return null;
  return r.poses;
}
