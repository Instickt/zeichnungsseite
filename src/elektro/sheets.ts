/** Elektro als Seiten im PDF: Stromkreisliste mit den Annahmen und Verteilerplan, je Blatt mit Verteiler */
import type { jsPDF } from "jspdf";
import type { Brand } from "../branding";
import { drawBrandInBox } from "../exporter";
import type { PlanPage, PlanProject } from "../plan/model";
import { formatDate } from "../plan/planSheet";
import { VERLEGEART } from "./calc";
import { kw, type Plan } from "./circuits";
import { ink } from "./draw";
import { planOf } from "./store";

const W = 297, H = 210, X0 = 20, X1 = W - 10;
const n = (v: number, d = 1) => v.toLocaleString("de-DE", { maximumFractionDigits: d });
export const electroPlans = (p: PlanProject): { page: PlanPage; plan: Plan }[] => p.pages.flatMap((page) => { const plan = planOf(page); return plan?.circuits.length ? [{ page, plan }] : []; });

export function electroPages(doc: jsPDF, p: PlanProject, brand: Brand, today: string): void {
  for (const { page, plan } of electroPlans(p)) { listPages(doc, p, page, plan, brand, today); boardPages(doc, p, page, plan, brand, today); }
}
function head(doc: jsPDF, p: PlanProject, title: string, brand: Brand, today: string): void {
  doc.addPage([W, H], "landscape"); drawBrandInBox(doc, { x: W - 55, y: 5, w: 45, h: 10 }, brand);
  doc.setTextColor(0, 0, 0); doc.setDrawColor(0, 0, 0); doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.text(title, X0, 18);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.text(`Projekt: ${p.meta.name || "–"} · Objekt: ${p.meta.object || "–"} · Planstand ${p.meta.revision || "–"} · gedruckt ${formatDate(today)}`, X0, 24);
  doc.setTextColor(140, 74, 0); doc.text("Planungshilfe. Vor der Ausführung prüft und gibt die Elektrofachkraft frei, danach wird gemessen.", X0, 29); doc.setTextColor(0, 0, 0);
}
function listPages(doc: jsPDF, p: PlanProject, page: PlanPage, plan: Plan, brand: Brand, today: string): void {
  const cols = [["Kreis", 13], ["Versorgt", 74], ["Leistung", 21], ["Sicherung", 18], ["Kabel (mm²)", 30], ["Verlegung", 19], ["Weg", 15], ["Spannungsfall", 24], ["Phase", 16], ["Schutz", 20], ["Prüfung", 17]] as const;
  let y = 0; const top = () => { head(doc, p, `Stromkreisliste – ${plan.board.name ?? "Verteiler"}, ${page.name}`, brand, today); y = 37; doc.setFont("helvetica", "bold"); let x = X0; for (const [t, w] of cols) { doc.text(t, x, y); x += w; } doc.setLineWidth(0.3); doc.line(X0, y + 1.5, X1, y + 1.5); doc.setFont("helvetica", "normal"); y += 6; };
  top();
  for (const c of plan.circuits) {
    const cells = [c.id, c.name, c.open ? "offen" : c.watt === null ? (c.role === "steckdose" ? "Steckdosen" : "volle Last") : c.watt < 1000 ? `${n(c.watt, 0)} W` : kw(c.watt), `${c.cable.curve}${c.cable.fuse}`, c.cableName, c.set.verlegeart, `${n(c.route.far)} m`, `${n(c.cable.drop, 2)} %`, c.phase === null ? "L1–L3" : `L${c.phase + 1}`, c.rcd, c.cable.ok ? "passt" : "reicht nicht"];
    const L = cells.map((t, i) => doc.splitTextToSize(t, cols[i][1] - 2) as string[]), h = Math.max(...L.map((l) => l.length)) * 4; if (y + h > H - 14) top();
    let x = X0; L.forEach((l, i) => { if ((i === 2 && c.open) || (i === 10 && !c.cable.ok)) doc.setTextColor(140, 29, 24); doc.text(l, x, y); doc.setTextColor(0, 0, 0); x += cols[i][1]; });
    y += h; doc.setDrawColor(200, 200, 200); doc.setLineWidth(0.15); doc.line(X0, y - 2.4, X1, y - 2.4); doc.setDrawColor(0, 0, 0); y += 1.5;
  }
  const b = plan.site.basis, used = [...new Set(plan.circuits.map((c) => c.set.verlegeart))].sort();
  const notes = [`Zuleitung ${n(b.feederLength)} m, ${n(b.feederSection)} mm² Kupfer, Vorsicherung ${n(b.feederFuse, 0)} A. Schleifenimpedanz am Verteiler ${n(b.zv, 2)} Ohm (Vorgabe, bitte messen).`, `Verlegung: ${used.map((v) => `${v} = ${VERLEGEART[v]}`).join("; ")}.`, `Gerechnet mit ${b.grouped} Kabeln nebeneinander und ${n(b.temp, 0)} °C, wenn beim Stromkreis nichts anderes steht. Erlaubter Spannungsfall 3 % ab Zähler. Gleichzeitigkeit ${n(b.g * 100, 0)} %.`, "Weg = gerechneter Kabelweg über Wände und Kabelkanäle bis zum entferntesten Punkt, mit Höhen."];
  const T = notes.flatMap((t) => doc.splitTextToSize(t, X1 - X0) as string[]); if (y + 8 + T.length * 4 > H - 12) top();
  y += 3; doc.setFont("helvetica", "bold"); doc.text("Annahmen", X0, y); doc.setFont("helvetica", "normal"); doc.text(T, X0, y + 5);
}
function boardPages(doc: jsPDF, p: PlanProject, page: PlanPage, plan: Plan, brand: Brand, today: string): void {
  const teMm = (X1 - X0) / plan.rows[0].reduce((s, m) => s + m.te, 0), RH = Math.max(21, Math.min(30, 143 / plan.rows.length)); let y = H;
  plan.rows.forEach((r, i) => {
    if (y + RH > H - 14) { head(doc, p, `Verteilerplan – ${plan.board.name ?? "Verteiler"}, ${page.name}`, brand, today); y = 37; }
    let x = X0; doc.setLineWidth(0.25);
    for (const m of r) {
      const w = m.te * teMm; if (m.kind === "free") doc.setFillColor(236, 239, 242); else doc.setFillColor(255, 255, 255); doc.setDrawColor(90, 98, 107); doc.rect(x, y, w, RH - 6, "FD");
      if (m.color) { doc.setFillColor(ink(m.color, true)); doc.rect(x, y, w, 2, "F"); }
      const c = x + w / 2, one = w < 14, o = { align: "center" as const, maxWidth: w - 1 }; doc.setFontSize(one ? 7 : 8.5); doc.setFont("helvetica", "bold"); if (m.label) doc.text(m.kind === "ls" ? m.id : m.label, c, y + 8, o); doc.setFont("helvetica", "normal"); if (m.sub) doc.text(m.sub, c, y + 13, o);
      const k = m.circuit && plan.circuits.find((q) => q.id === m.circuit); if (k && !one) { doc.setFontSize(6.5); doc.text((doc.splitTextToSize(k.name, w - 2) as string[]).slice(0, 2), c, y + 18, { align: "center" }); }
      x += w;
    }
    doc.setFontSize(7); doc.setTextColor(90, 98, 107); doc.text(`Reihe ${i + 1}`, X0, y + RH - 2.500); doc.setTextColor(0, 0, 0); y += RH;
  });
  doc.setFontSize(9); if (y > H - 14) { head(doc, p, `Verteilerplan – ${plan.board.name ?? "Verteiler"}, ${page.name}`, brand, today); y = 40; }
  doc.text(`Angeschlossen ${kw(plan.load.installed)}, gleichzeitig ${kw(plan.load.used)}. Belastung ${plan.load.l.map((w, i) => `L${i + 1} ${kw(w)}`).join(", ")}, höchstens ${n(plan.load.amp, 0)} A von ${n(plan.site.basis.feederFuse, 0)} A. Platzreserve ${n(plan.free * 100, 0)} %.`, X0, y + 4);
}
