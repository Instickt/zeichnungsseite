/**
 * „Verbinden“ in der Leitungsplanung: Welche Geräte haben noch keine Leitung, und welche Leitungsenden sind noch
 * offen? Reine Prüfung der Zeichnung – es wird nichts geschätzt oder verändert.
 */
import { DEVICE_KIND, PLACEHOLDER_DEVICE_MM, PLACEHOLDER_FITTING_MM, distToPolyline, fittingPorts } from "./elements";
import { endTaken, levelOfElement, levelsOf, onLevel, type Line } from "./levels";
import type { Point } from "../viewport";
import type { Device, DeviceKind, PlanLevel, PlanPage } from "./model";

/** Geräte, die eine Leitung brauchen: alle außer der Kondensatpumpe. */
export const needsConnection = (k: DeviceKind): boolean => k !== "kondensatpumpe";

export interface OpenEnd { line: Line; atStart: boolean; point: Point; level: PlanLevel }
export interface ConnectReport {
  /** Geräte ohne Leitung (alle Ebenen) */
  devices: { device: Device; level: PlanLevel }[];
  /** offene Leitungsenden (alle Ebenen; je Leitungspaket nur eins) */
  ends: OpenEnd[];
}

const isLine = (e: PlanPage["elements"][number]): e is Line => e.type === "pipe" || e.type === "duct";
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Liegt der Punkt auf dem Gerät (Grundfläche, etwas Spiel)? */
function onDevice(d: Device, p: Point): boolean {
  const s = d.width !== null && d.depth !== null ? { w: d.width, h: d.depth } : PLACEHOLDER_DEVICE_MM[d.kind] ?? PLACEHOLDER_DEVICE_MM.sonstiges;
  const a = (d.rotation * Math.PI) / 180;
  const dx = p.x - d.at.x, dy = p.y - d.at.y;
  const lx = dx * Math.cos(a) + dy * Math.sin(a), ly = -dx * Math.sin(a) + dy * Math.cos(a);
  const pad = 150;
  return Math.abs(lx) <= s.w / 2 + pad && Math.abs(ly) <= s.h / 2 + pad;
}

export function connectReport(page: PlanPage): ConnectReport {
  const lines = page.elements.filter(isLine);
  const devices = page.elements.filter((e): e is Device => e.type === "device");
  const fittings = page.elements.filter((e) => e.type === "fitting");
  const same = (a: { level?: string | null }, b: { level?: string | null }) => levelOfElement(page, a as never).id === levelOfElement(page, b as never).id;
  const out: ConnectReport = { devices: [], ends: [] };
  for (const d of devices) {
    if (!needsConnection(d.kind)) continue;
    const linked = lines.some((l) => (l.deviceId === d.id || l.endDeviceId === d.id)
      || (same(l, d) && (onDevice(d, l.points[0]) || onDevice(d, l.points[l.points.length - 1]))));
    if (!linked) out.devices.push({ device: d, level: levelOfElement(page, d) });
  }
  const tol = PLACEHOLDER_FITTING_MM * 0.3;
  const seen = new Set<string>();
  // Paket: die Leitung in der Mitte zuerst, Kabelkanäle sind Träger und zählen nicht als offenes Ende
  const ordered = lines.filter((l) => !(l.type === "duct" && l.medium === "kabel") && !(l.type === "pipe" && l.kind === "fussboden")).sort((a, b) => Math.abs(a.lane ?? 0) - Math.abs(b.lane ?? 0));
  for (const l of ordered) {
    const lv = levelOfElement(page, l);
    for (const atStart of [true, false]) {
      const p = atStart ? l.points[0] : l.points[l.points.length - 1];
      if (l.points.length < 2 || endTaken(page, l, atStart)) continue;
      if (devices.some((d) => same(d, l) && onDevice(d, p))) continue;
      if (fittings.some((f) => f.type === "fitting" && onLevel(page, f, lv.id) && (dist(f.at, p) <= tol || fittingPorts(f).some((q) => dist(q.point, p) <= tol)))) continue;
      // trifft auf eine andere Leitung (nicht aus dem eigenen Paket)
      if (lines.some((o) => o !== l && (!l.bundle || o.bundle !== l.bundle) && onLevel(page, o, lv.id) && distToPolyline(p, o.points) <= tol)) continue;
      if (l.bundle) { const k = `${l.bundle}|${atStart}`; if (seen.has(k)) continue; seen.add(k); }
      out.ends.push({ line: l, atStart, point: p, level: lv });
    }
  }
  return out;
}

/** Kurze Meldung zum Ergebnis. */
export function connectMessage(r: ConnectReport, page: PlanPage, names = true): string {
  if (!r.devices.length && !r.ends.length) return "Alles verbunden: Jedes Gerät hat eine Leitung, keine Leitung endet offen.";
  const multi = levelsOf(page).length > 1;
  const name = (d: Device) => d.label || DEVICE_KIND[d.kind].label;
  const parts: string[] = [];
  if (r.devices.length) parts.push(`${r.devices.length === 1 ? "1 Gerät" : `${r.devices.length} Geräte`} ohne Leitung${names ? `: ${r.devices.map((x) => name(x.device) + (multi ? ` (${x.level.name})` : "")).join(", ")}` : ":"}`);
  if (r.ends.length) parts.push(`${r.ends.length === 1 ? "1 offenes Leitungsende" : `${r.ends.length} offene Leitungsenden`}`);
  return parts.join(" · ");
}
