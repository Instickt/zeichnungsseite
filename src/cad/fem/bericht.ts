/** Bericht zur FEM-Analyse als PDF (A4): Bild mit Farbskala, Angaben, Ergebnis, Hinweise. */
import { jsPDF, loadPdf } from "../../pdf";

export interface BerichtDaten { titel: string; /** JPEG im Verhältnis 7 : 5 */ bild: string; legende: { name: string; einheit: string; farben: string[]; werte: string[] } | null; angaben: [string, string][]; ergebnis: [string, string][]; hinweise: string[]; veraltet: boolean }
/** Zeichen, die die eingebaute Schrift nicht kennt */
const t = (s: string): string => s.replace(/−/g, "-").replace(/⁻⁶/g, "^-6").replace(/ε/g, "Emissionsgrad").replace(/≤/g, "<=").replace(/≥/g, ">=");

export async function femBericht(d: BerichtDaten): Promise<Blob> {
  await loadPdf();
  const p = new jsPDF({ unit: "mm", format: "a4", compress: true }), R = 18, B = 210 - 2 * R; let y = 20;
  const platz = (h: number): void => { if (y + h > 280) { p.addPage(); y = 20; } };
  p.setFont("helvetica", "bold"); p.setFontSize(17); p.text("Bericht zur FEM-Analyse", R, y); y += 7;
  p.setFont("helvetica", "normal"); p.setFontSize(10); p.setTextColor(90); p.text(t(`${d.titel} · ${new Date().toLocaleDateString("de-DE")}`), R, y); p.setTextColor(0); y += 6;
  if (d.veraltet) { p.setTextColor(180, 30, 30); p.text("Achtung: Teil oder Angaben wurden nach dieser Rechnung geändert.", R, y); p.setTextColor(0); y += 6; }
  const w = d.legende ? B - 34 : B, h = (w * 5) / 7;
  p.addImage(d.bild, "JPEG", R, y, w, h); p.setDrawColor(210); p.rect(R, y, w, h);
  if (d.legende) {
    const l = d.legende, n = l.farben.length, x = R + w + 4, s = Math.min(6.5, (h - 12) / n); p.setFontSize(8); p.setFont("helvetica", "bold"); p.text(p.splitTextToSize(t(l.name), 34), x, y + 3); p.setFont("helvetica", "normal"); p.text(t(l.einheit), x, y + 9);
    l.farben.forEach((q, i) => { const v = parseInt(q.slice(1), 16); p.setFillColor(v >> 16, (v >> 8) & 255, v & 255); p.rect(x, y + 12 + (n - 1 - i) * s, 5, s, "F"); });
    l.werte.forEach((q, i) => p.text(t(q), x + 7, y + 13 + (n - i) * s)); 
  }
  y += h + 9;
  const tabelle = (titel: string, z: [string, string][]): void => {
    platz(14); p.setFont("helvetica", "bold"); p.setFontSize(12); p.text(titel, R, y); y += 6; p.setFontSize(9.5);
    for (const [a, b] of z) { const v = p.splitTextToSize(t(b), B - 58) as string[], n = p.splitTextToSize(t(a), 54) as string[], hh = Math.max(v.length, n.length) * 4.4 + 1.6; platz(hh); p.setFont("helvetica", "normal"); p.setTextColor(90); p.text(n, R, y); p.setTextColor(0); p.text(v, R + 58, y); y += hh; p.setDrawColor(225); p.line(R, y - 3.8, R + B, y - 3.8); y += 0.8; }
    y += 4;
  };
  tabelle("Ergebnis", d.ergebnis); tabelle("Angaben", d.angaben);
  const abs = (titel: string, z: string[]): void => { if (!z.length) return; platz(8 + (p.splitTextToSize(t(z[0]), B) as string[]).length * 4.4); p.setFont("helvetica", "bold"); p.setFontSize(12); p.text(titel, R, y); y += 6; p.setFont("helvetica", "normal"); p.setFontSize(9.5); for (const q of z) { const v = p.splitTextToSize(t(q), B) as string[]; platz(v.length * 4.4 + 2); p.text(v, R, y); y += v.length * 4.4 + 2; } y += 3; };
  abs("Hinweise", [...d.hinweise, "Das Ergebnis gilt nur für die hier genannten Lager, Lasten und Werkstoffwerte. Die Werkstoffwerte sind Richtwerte, maßgeblich ist das Zeugnis des Materials. Für sicherheitsrelevante Teile braucht es zusätzlich den Nachweis durch eine Fachperson."]);
  const n = p.getNumberOfPages(); for (let i = 1; i <= n; i++) { p.setPage(i); p.setFontSize(8); p.setTextColor(120); p.text(`Seite ${i} von ${n}`, 210 - R, 290, { align: "right" }); }
  return p.output("blob");
}
