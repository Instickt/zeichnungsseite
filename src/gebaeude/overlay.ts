/** Was zusätzlich im Grundriss liegt, solange das passende Fenster offen ist: Abstandsflächen und der Weg durch die Fertigung */
import type { House, Zone } from "./model";
import { flowPath, line, span } from "./factory";
import type { Point } from "../viewport";
import type { Setback } from "./setback";
export const over: { setbacks: Setback[] | null; allowed: Point[][]; plot: Zone | null; flow: boolean } = { setbacks: null, allowed: [], plot: null, flow: false };
type To = (p: Point) => Point;

export function drawSetbacks(g: CanvasRenderingContext2D, L: Setback[], area: Point[][], to: To, paper: boolean): void {
  const path = (P: Point[]) => { P.forEach((p, i) => { const q = to(p); if (i) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); }); g.closePath(); };
  g.save(); if (area.length) { g.setLineDash([9, 6]); g.lineWidth = 1.4; g.strokeStyle = paper ? "#1d7a45" : "#54c98a"; for (const P of area) { g.beginPath(); path(P); g.stroke(); } g.setLineDash([]); }
  for (const s of L) {
    const c = s.over ? (paper ? "#c62828" : "#ff6b5e") : paper ? "#1769aa" : "#4aa8ff"; g.beginPath(); path(s.poly); g.globalAlpha = paper ? 0.14 : 0.2; g.fillStyle = c; g.fill(); g.globalAlpha = 1; g.lineWidth = 1.5; g.strokeStyle = c; g.stroke();
    const m = to({ x: (s.a.x + s.b.x) / 2 + (s.n.x * s.depth) / 2, y: (s.a.y + s.b.y) / 2 + (s.n.y * s.depth) / 2 }), a = to(s.a), b = to(s.b), len = Math.hypot(a.x - b.x, a.y - b.y); if (len < 44) continue;
    const t = `${(s.depth / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`; g.font = "600 11.5px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; const w = g.measureText(t).width + 10; g.fillStyle = paper ? "#fff" : "#12161af0"; g.fillRect(m.x - w / 2, m.y - 9, w, 18); g.fillStyle = c; g.fillText(t, m.x, m.y + 0.5);
  }
  g.restore();
}

/** Reihenfolge der Plätze: Linie mit Pfeilen und Nummern; der Engpass ist rot */
export function drawFlow(g: CanvasRenderingContext2D, h: House, storey: string, to: To, paper: boolean): void {
  const P = flowPath(h), L = line(h.flow); if (!P.length) return; const c = paper ? "#b45309" : "#ff9d2e"; g.save(); g.lineWidth = 3; g.lineJoin = g.lineCap = "round";
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1].item, b = P[i].item; if (a.storey !== storey && b.storey !== storey) continue; const p = to(a), q = to(b), l = Math.hypot(q.x - p.x, q.y - p.y); if (l < 34) continue; const u = { x: (q.x - p.x) / l, y: (q.y - p.y) / l }, s = { x: p.x + u.x * 14, y: p.y + u.y * 14 }, e = { x: q.x - u.x * 17, y: q.y - u.y * 17 };
    g.strokeStyle = g.fillStyle = c; g.globalAlpha = a.storey === b.storey ? 0.9 : 0.4; g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(e.x - u.x * 7, e.y - u.y * 7); g.stroke(); g.beginPath(); g.moveTo(e.x, e.y); g.lineTo(e.x - u.x * 11 - u.y * 6, e.y - u.y * 11 + u.x * 6); g.lineTo(e.x - u.x * 11 + u.y * 6, e.y - u.y * 11 - u.x * 6); g.closePath(); g.fill();
  }
  g.globalAlpha = 1; g.textAlign = "center"; g.textBaseline = "middle";
  const taken: [number, number][] = []; for (const { item, i } of [...P].sort((a, b) => Number(b.i === L?.neck) - Number(a.i === L?.neck))) { if (item.storey !== storey) continue; const q = to(item), neck = L?.neck === i && P.length > 1; g.beginPath(); g.arc(q.x, q.y, 13, 0, 7); g.fillStyle = neck ? "#e5372b" : c; g.fill(); g.lineWidth = 2; g.strokeStyle = "#fff"; g.stroke(); g.fillStyle = "#fff"; g.font = "700 13px system-ui, sans-serif"; g.fillText(String(i + 1), q.x, q.y + 0.5); if (L) { const t = neck ? `Engpass ${span(L.st[i].eff)}` : span(L.st[i].eff); g.font = "600 11px system-ui, sans-serif"; const w = g.measureText(t).width + 10; if (taken.some(([x, y]) => Math.abs(x - q.x) < w + 4 && Math.abs(y - q.y) < 21)) continue; taken.push([q.x, q.y]); g.fillStyle = paper ? "#fff" : "#12161ae8"; g.fillRect(q.x - w / 2, q.y + 16, w, 17); g.fillStyle = neck ? (paper ? "#c62828" : "#ff8d84") : paper ? "#333" : "#ffd9a8"; g.fillText(t, q.x, q.y + 25); } }
  g.restore();
}
