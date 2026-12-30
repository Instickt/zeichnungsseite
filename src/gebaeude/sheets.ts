/** Blätter für die Bauvorlagen: Schnitt, Lageplan und Prüfbericht */
import type { jsPDF } from "../pdf";
import type { Point } from "../viewport";
import { pointInPolygon, polygonArea } from "../plan/polygon";
import { de, mt, type Check } from "./checks";
import { level } from "./geo";
import { parseMat, shade } from "./materials";
import { ZONE, type House } from "./model";
import { drawSetbacks } from "./overlay";
import { goodCut, section, type SecDir, type Section, type UZ } from "./section";
import { crossing, plotOf, setbacks } from "./setback";

export interface Box { x: number; y: number; w: number; h: number }
const INK: Record<string, [number, number, number]> = { wand: [58, 64, 72], decke: [84, 92, 102], dach: [128, 74, 58] };
const poly = (doc: jsPDF, P: [number, number][], style: string) => { doc.lines(P.slice(1).map((p, i) => [p[0] - P[i][0], p[1] - P[i][1]]), P[0][0], P[0][1], [1, 1], style, true); };
/** Höhe mit Vorzeichen, wie auf Bauplänen: ±0,00, +2,75 */
export const lvl = (mm: number): string => `${Math.round(mm / 10) === 0 ? "±" : mm > 0 ? "+" : "-"}${mt(Math.abs(mm))}`;

export const cuts = (h: House): Section[] => (["s", "o"] as SecDir[]).map((d) => section(h, d, goodCut(h, d))).filter((s) => s.solid.length);
/** Platz, den ein Schnitt samt Höhenangaben braucht */
export const secSize = (s: Section) => ({ w: s.u1 - s.u0 + 7000, h: s.z1 - s.z0 + 2600 });

export function drawSection(doc: jsPDF, s: Section, a: Box, sc: number, back: (w: number, h: number, u: number, z: number) => string | null): void {
  const uc = (s.u0 + s.u1) / 2, zc = (s.z0 + s.z1) / 2 + 100, X = (u: number) => a.x + a.w / 2 + (u - uc) / sc, Y = (z: number) => a.y + a.h / 2 - (z - zc) / sc, to = (p: UZ): [number, number] => [X(p.u), Y(p.z)];
  const img = back(a.w, a.h, uc, zc); if (img) doc.addImage(img, "JPEG", a.x, a.y, a.w, a.h);
  // Erdreich: außen bis zum Gelände, unter dem Haus bis zur Bodenplatte
  const slabs = s.solid.filter((q) => q.kind === "decke"), under = (u: number) => Math.min(Infinity, ...slabs.filter((q) => u >= q.pts[0].u && u <= q.pts[1].u).map((q) => q.pts[0].z)), g = s.ground, gz = (u: number) => { let i = 1; while (i < g.length - 1 && g[i].u < u) i++; const p = g[i - 1], q = g[i]; return p.z + ((q.z - p.z) * (u - p.u)) / (q.u - p.u || 1); };
  const us = [...g.map((p) => p.u), ...slabs.flatMap((q) => [q.pts[0].u - 0.5, q.pts[0].u + 0.5, q.pts[1].u - 0.5, q.pts[1].u + 0.5])].sort((p, q) => p - q), bottom = Math.max(a.y + a.h * 0.2, Math.min(a.y + a.h, Y(s.z0) + 9)); const top = us.map((u): [number, number] => [X(u), Math.min(bottom, Y(Math.min(gz(u), under(u))))]);
  doc.setFillColor(222, 213, 200); poly(doc, [...top, [X(us[us.length - 1]), bottom], [X(us[0]), bottom]], "F"); doc.setDrawColor(96, 78, 56); doc.setLineWidth(0.5); for (let i = 1; i < top.length; i++) if (under((us[i - 1] + us[i]) / 2) === Infinity) doc.line(...top[i - 1], ...top[i]);
  doc.setDrawColor(20); doc.setLineWidth(0.3); for (const q of s.solid) { doc.setFillColor(...INK[q.kind]); poly(doc, q.pts.map(to), "FD"); }
  for (const o of s.open) { const x0 = X(o.u0), x1 = X(o.u1), y0 = Y(o.z0), y1 = Y(o.z1); if (y0 - y1 < 0.3) continue; doc.setFillColor(255, 255, 255); doc.setLineWidth(0.2); doc.rect(x0, y1, x1 - x0, y0 - y1, "FD"); if (o.window) { const m = (x0 + x1) / 2; doc.setDrawColor(40, 110, 160); doc.line(m - 0.25, y0, m - 0.25, y1); doc.line(m + 0.25, y0, m + 0.25, y1); doc.setDrawColor(20); } }
  // Räume
  doc.setFont("helvetica", "normal"); for (const r of s.rooms) { doc.setFontSize(7.5); const t = [r.name, `lichte Höhe ${mt(r.clear)} m`], w = Math.max(...t.map((q) => doc.getTextWidth(q))) + 3; doc.setFillColor(255, 255, 255); doc.roundedRect(X(r.u) - w / 2, Y(r.z) - 4, w, 8, 1, 1, "F"); doc.setTextColor(20); doc.text(t[0], X(r.u), Y(r.z) - 0.8, { align: "center" }); doc.setTextColor(100); doc.setFontSize(6.5); doc.text(t[1], X(r.u), Y(r.z) + 2.6, { align: "center" }); }
  // Höhen rechts, Geschosshöhen links
  const xr = X(s.u1) + 9, xl = X(s.u0) - 9; doc.setLineWidth(0.18); const marks = [...s.levels.map((l) => ({ z: l.z, t: `${lvl(l.z)}  ${l.name}` })), { z: s.top, t: `${lvl(s.top)}  Oberkante im Schnitt` }].sort((p, q) => p.z - q.z); let last = Infinity;
  for (const m of marks) { const y = Y(m.z); doc.setDrawColor(90); doc.setFillColor(20, 20, 20); doc.line(X(s.u1) + 2, y, xr + 6, y); doc.triangle(xr, y, xr - 1.4, y - 2.2, xr + 1.4, y - 2.2, "F"); if (last - y < 3.4) continue; last = y; doc.setFontSize(7.5); doc.setFillColor(255, 255, 255); doc.rect(xr + 6, y - 2.2, doc.getTextWidth(m.t) + 2, 4.2, "F"); doc.setTextColor(20); doc.text(m.t, xr + 7, y + 0.9); }
  doc.setDrawColor(60); const ticks = [...s.levels.map((l) => l.z), s.levels.length ? s.levels[s.levels.length - 1].z + s.levels[s.levels.length - 1].h : 0].filter((z) => z <= s.top + 1), chain = (x: number, T: number[]) => { if (T.length < 2) return; doc.line(x, Y(T[0]), x, Y(T[T.length - 1])); T.forEach((z, i) => { doc.line(x - 1, Y(z) + 1, x + 1, Y(z) - 1); if (!i) return; const y = (Y(z) + Y(T[i - 1])) / 2; if (Y(T[i - 1]) - Y(z) < 7) return; doc.setFontSize(7); doc.setFillColor(255, 255, 255); doc.rect(x - 3.6, y - 3.6, 2.9, 7.2, "F"); doc.setTextColor(20); doc.text(mt(z - T[i - 1]), x - 1, y, { align: "center", angle: 90, baseline: "bottom" } as never); }); };
  chain(xl, ticks); if (s.levels.length) chain(xl - 7, [s.levels[0].z, s.top]);
}

/** Lageplan auf eine Leinwand: Grundstück mit Längen, Gebäude, Abstandsflächen, Wege */
export function siteBox(h: House): { x0: number; x1: number; y0: number; y1: number } | null {
  const P = [...h.zones.filter((z) => z.storey === h.ground).flatMap((z) => z.pts), ...level(h, h.ground).outline.flat(), ...setbacks(h).flatMap((s) => s.poly)]; if (!P.length) return null; return { x0: Math.min(...P.map((p) => p.x)), x1: Math.max(...P.map((p) => p.x)), y0: Math.min(...P.map((p) => p.y)), y1: Math.max(...P.map((p) => p.y)) };
}
export function drawSite(g: CanvasRenderingContext2D, h: House, to: (p: Point) => Point): void {
  const path = (P: Point[]) => { g.beginPath(); P.forEach((p, i) => { const q = to(p); if (i) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); }); }, z = plotOf(h), O = level(h, h.ground).outline;
  for (const q of [...h.zones].sort((p, r) => (p.type === "grundstueck" ? -1 : 0) - (r.type === "grundstueck" ? -1 : 0))) { if (q.storey !== h.ground) continue; path(q.pts); if (ZONE[q.type].line) { g.strokeStyle = "#8a8f94"; g.lineWidth = 1.2; g.stroke(); continue; } g.closePath(); g.fillStyle = q.type === "grundstueck" ? "#f4f8ee" : shade(parseMat(q.mat).color, 0.6); g.fill(); if (q.type !== "grundstueck") { g.strokeStyle = "#b9bdb3"; g.lineWidth = 0.7; g.stroke(); } }
  const S = setbacks(h); if (z) crossing(S, z); drawSetbacks(g, S, [], to, true);
  for (const o of O) { path(o); g.closePath(); g.fillStyle = "#d3d7dc"; g.fill(); g.save(); g.clip(); const Q = o.map(to), x0 = Math.min(...Q.map((p) => p.x)), x1 = Math.max(...Q.map((p) => p.x)), y0 = Math.min(...Q.map((p) => p.y)), y1 = Math.max(...Q.map((p) => p.y)); g.strokeStyle = "#8d949c"; g.lineWidth = 0.7; g.beginPath(); for (let d = x0 - (y1 - y0); d < x1; d += 7) { g.moveTo(d, y1); g.lineTo(d + y1 - y0, y0); } g.stroke(); g.restore(); path(o); g.closePath(); g.strokeStyle = "#111"; g.lineWidth = 2.4; g.stroke(); }
  for (const r of h.roofs) { const c = Math.cos(((r.rot ?? 0) * Math.PI) / 180), s = Math.sin(((r.rot ?? 0) * Math.PI) / 180), P = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, k]) => { const x = (i * r.w) / 2, y = (k * r.d) / 2; return { x: r.x + x * c - y * s, y: r.y + x * s + y * c }; }); path(P); g.closePath(); g.setLineDash([6, 4]); g.strokeStyle = "#555"; g.lineWidth = 1; g.stroke(); g.setLineDash([]); }
  const label = (t: string, x: number, y: number, a: number, c = "#111") => { g.save(); g.translate(x, y); if (a > Math.PI / 2 + 1e-6 || a < -Math.PI / 2 - 1e-6) a += Math.PI; g.rotate(a); g.font = "600 12px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; const w = g.measureText(t).width + 8; g.fillStyle = "#ffffffe0"; g.fillRect(-w / 2, -8, w, 16); g.fillStyle = c; g.fillText(t, 0, 0); g.restore(); };
  if (z) { path(z.pts); g.closePath(); g.strokeStyle = "#b3261e"; g.lineWidth = 2.4; g.setLineDash([16, 5, 3, 5]); g.stroke(); g.setLineDash([]); z.pts.forEach((p, i) => { const n = z.pts[(i + 1) % z.pts.length], q = to(p), r = to(n), L = Math.hypot(r.x - q.x, r.y - q.y), m = { x: (p.x + n.x) / 2, y: (p.y + n.y) / 2 }, wl = Math.hypot(n.x - p.x, n.y - p.y) || 1, inside = pointInPolygon({ x: m.x + ((n.y - p.y) / wl) * 50, y: m.y - ((n.x - p.x) / wl) * 50 }, z.pts), m0 = to(m), m1 = to({ x: m.x + ((n.y - p.y) / wl) * 50, y: m.y - ((n.x - p.x) / wl) * 50 }), sg = ((m1.x - m0.x) * (r.y - q.y) - (m1.y - m0.y) * (r.x - q.x) > 0) === inside ? -1 : 1, k = (sg * 15) / (L || 1), nx = (r.y - q.y) * k, ny = -(r.x - q.x) * k, a = Math.atan2(r.y - q.y, r.x - q.x); label(`${mt(Math.hypot(n.x - p.x, n.y - p.y))} m`, (q.x + r.x) / 2 + nx, (q.y + r.y) / 2 + ny, a, "#b3261e"); if (z.roads?.includes(i)) label("Öffentliche Straße", (q.x + r.x) / 2 + nx * 2.6, (q.y + r.y) / 2 + ny * 2.6, a, "#444"); }); }
}
/** kleinster Abstand vom Gebäude zu jeder Grundstücksseite */
export function gaps(h: House): { side: number; mm: number }[] {
  const z = plotOf(h); if (!z) return []; const P = level(h, h.ground).outline.flat(); if (!P.length) return []; return z.pts.map((a, i) => { const b = z.pts[(i + 1) % z.pts.length], L = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { side: i + 1, mm: Math.min(...P.map((p) => { const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (L * L))); return Math.hypot(p.x - a.x - (b.x - a.x) * t, p.y - a.y - (b.y - a.y) * t); })) }; });
}

export interface Part { name: string; note: string; checks: Check[]; facts?: string[] }
/** Prüfbericht: je Thema Ergebnis, Erklärung und Vorschrift, unten der Hinweis, wer es verbindlich prüft */
export function drawReport(doc: jsPDF, parts: Part[], sheet: (name: string) => Box): void {
  let a = sheet("Prüfbericht"), y = a.y + 4; const need = (n: number) => { if (y + n > a.y + a.h) { a = sheet("Prüfbericht"); y = a.y + 4; } }, C = { warn: [198, 40, 40], info: [23, 105, 170], ok: [29, 122, 69] } as const, W = { warn: "ansehen", info: "Hinweis", ok: "in Ordnung" };
  const all = parts.flatMap((p) => p.checks), n = (l: Check["level"]) => all.filter((c) => c.level === l).length; const lead = doc.setFontSize(8.5).splitTextToSize("Dieser Bericht hilft beim Planen und beim Gespräch mit Bauamt und Fachleuten. Er ersetzt keinen Nachweis und keine Genehmigung. Verbindlich sind die Prüfungen der jeweils berechtigten Fachperson.", a.w - 6) as string[];
  doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(20); doc.text(`${n("ok")} in Ordnung, ${n("info")} Hinweise, ${n("warn")} zum Ansehen`, a.x + 3, y + 2); y += 8; doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(90); doc.text(lead, a.x + 3, y); y += lead.length * 4 + 4;
  for (const p of parts) {
    need(26); doc.setFillColor(238, 240, 242); doc.rect(a.x, y, a.w, 7.5, "F"); doc.setFont("helvetica", "bold"); doc.setFontSize(10.5); doc.setTextColor(20); doc.text(p.name, a.x + 3, y + 5.2); y += 12;
    if (p.facts?.length) { doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(40); const F = doc.splitTextToSize(p.facts.join("  ·  "), a.w - 6) as string[]; doc.text(F, a.x + 3, y); y += F.length * 4 + 2; }
    for (const c of p.checks) { doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); const T = doc.splitTextToSize(c.text, a.w - 74) as string[], L = c.law ? (doc.splitTextToSize(c.law, 40) as string[]) : [], hh = Math.max(5 + T.length * 3.9, L.length * 3.9 + 1) + 2.5; need(hh); doc.setFillColor(...(C[c.level] as [number, number, number])); doc.circle(a.x + 5, y - 1, 1.3, "F"); doc.setTextColor(...(C[c.level] as [number, number, number])); doc.setFontSize(7.5); doc.text(W[c.level], a.x + 8.5, y); doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(20); doc.text(doc.splitTextToSize(c.title, a.w - 74)[0] as string, a.x + 27, y); doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(70); doc.text(T, a.x + 27, y + 4.2); doc.setFontSize(7.5); doc.setTextColor(110); if (L.length) doc.text(L, a.x + a.w - 42, y); y += hh; }
    doc.setFont("helvetica", "italic"); doc.setFontSize(8); const N = doc.splitTextToSize(p.note, a.w - 6) as string[]; need(N.length * 3.8 + 5); doc.setTextColor(110); doc.text(N, a.x + 3, y); y += N.length * 3.8 + 5; doc.setFont("helvetica", "normal");
  }
}
export const siteFacts = (h: House): string[] => { const z = plotOf(h), foot = level(h, h.ground).outline.reduce((s, o) => s + Math.abs(polygonArea(o)), 0) / 1e6; return [...(z ? [`Grundstück ${de(Math.abs(polygonArea(z.pts)) / 1e6)} m²`] : []), `überbaut ${de(foot)} m²`, ...gaps(h).map((q) => `Abstand Seite ${q.side}: ${mt(q.mm)} m`)]; };
