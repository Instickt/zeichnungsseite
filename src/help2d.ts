/**
 * „Schritt für Schritt“ für die 2D-Zeichnung: bewegte Erklärbilder (eigene SVG-Grafik) und Schritte.
 * Zahlen in den Bildern sind Beispiele – nichts davon wird ins Teil übernommen.
 */
import { CURSOR, anim, move, ripple, svgFrame, txt, type HelpStep } from "./guide";
import type { Project } from "./model";
import { findIssues } from "./measure";

const BG = "#262a30";
const W = "#e3e7ec";
const btn = (x: number, y: number, w: number, label: string, on = false) =>
  `<rect x="${x}" y="${y}" width="${w}" height="18" rx="4" fill="${on ? "#2d4a6b" : "#3a414a"}" stroke="${on ? "#3d6a99" : "#596270"}"/>${txt(x + 6, y + 12.5, label, 9, on ? "#9ccaff" : W, 600)}`;
const grid = () => Array.from({ length: 12 }, (_, i) => `<line x1="${20 + i * 20}" y1="30" x2="${20 + i * 20}" y2="140" stroke="#343a42"/>`).join("")
  + Array.from({ length: 6 }, (_, i) => `<line x1="10" y1="${38 + i * 20}" x2="250" y2="${38 + i * 20}" stroke="#343a42"/>`).join("");
const beispiel = txt(10, 145, "Beispiel", 8, "#8d96a1");

/** 1. Teil wählen: Platte, Welle oder Scheibe. */
export function help2dPart(): string {
  return svgFrame(`
  ${btn(20, 10, 50, "Platte")}${btn(76, 10, 46, "Welle")}${btn(128, 10, 54, "Scheibe")}
  <rect x="20" y="10" width="50" height="18" rx="4" fill="none" stroke="#f57c00" stroke-width="2" opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.28;0.3;0.95;1")}</rect>
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.32;0.4;0.95;1")}
    <polygon points="60,70 150,52 210,82 120,102" fill="#3a414a" stroke="${W}" stroke-width="1.5"/>
    <polygon points="60,70 120,102 120,112 60,80" fill="#2f353d" stroke="${W}" stroke-width="1.2"/>
    <polygon points="120,102 210,82 210,92 120,112" fill="#2b3036" stroke="${W}" stroke-width="1.2"/>
    <ellipse cx="135" cy="77" rx="10" ry="5" fill="#1f2328" stroke="${W}"/>
    ${txt(70, 132, "flaches Teil mit Kontur und Bohrungen", 9, "#aab2bb")}
  </g>
  ${ripple(45, 19, 0.28)}
  <g>${move("230 140;45 19;45 19;230 140", "0;0.25;0.6;1")}${CURSOR}</g>`, "Animation: Teil wählen (Platte, Welle, Scheibe)", BG);
}

/** 2. Außenkontur: Rechteck ziehen oder frei skizzieren und erkennen lassen. */
export function help2dContour(): string {
  return svgFrame(`${grid()}
  ${btn(14, 6, 62, "Rechteck", true)}${btn(82, 6, 48, "Kontur")}${btn(136, 6, 58, "Erkennen")}
  <rect x="50" y="50" width="0" height="0" fill="rgba(90,166,255,0.12)" stroke="#eef1f4" stroke-width="2">
    ${anim("width", "0;0;140;140;0", "0;0.12;0.45;0.95;1")}${anim("height", "0;0;70;70;0", "0;0.12;0.45;0.95;1")}
  </rect>
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.5;0.56;0.95;1")}
    <rect x="96" y="122" width="44" height="14" rx="3" fill="#1f2328" stroke="#ffb066"/>${txt(100, 132, "120 mm", 8.5, "#ffb066", 700)}
    <rect x="196" y="78" width="44" height="14" rx="3" fill="#1f2328" stroke="#ffb066"/>${txt(200, 88, "60 mm", 8.5, "#ffb066", 700)}
  </g>
  <g>${move("230 140;50 50;50 50;190 120;190 120;230 140", "0;0.1;0.12;0.45;0.9;1")}${CURSOR}</g>
  ${beispiel}`, "Animation: Außenkontur als Rechteck aufziehen und Maße eintragen", BG);
}

/** 3. Bohrung: Mittelpunkt antippen und nach außen ziehen. */
export function help2dHoles(): string {
  return svgFrame(`${grid()}
  ${btn(14, 6, 58, "Bohrung", true)}${btn(78, 6, 56, "Langloch")}${btn(140, 6, 34, "Nut")}
  <rect x="40" y="44" width="180" height="86" fill="none" stroke="#eef1f4" stroke-width="2"/>
  <circle cx="90" cy="87" r="0" fill="none" stroke="#eef1f4" stroke-width="2">${anim("r", "0;0;16;16;0", "0;0.15;0.42;0.95;1")}</circle>
  <path d="M84 87h12M90 81v12" stroke="#5aa6ff" stroke-width="1.2" opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.12;0.15;0.95;1")}</path>
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.48;0.54;0.95;1")}
    <rect x="114" y="62" width="40" height="14" rx="3" fill="#1f2328" stroke="#ffb066"/>${txt(118, 72, "Ø 12", 8.5, "#ffb066", 700)}
    <path d="M150 100h44a10 10 0 0 1 0 20h-44a10 10 0 0 1 0-20z" fill="none" stroke="#eef1f4" stroke-width="2"/>
  </g>
  ${ripple(90, 87, 0.15, "#5aa6ff")}
  <g>${move("230 140;90 87;90 87;106 87;106 87;230 140", "0;0.12;0.15;0.42;0.85;1")}${CURSOR}</g>
  ${beispiel}`, "Animation: Bohrung setzen – Mittelpunkt antippen und nach außen ziehen", BG);
}

/** 4. Fehlende Angaben ergänzen: rote Einträge werden grün. */
export function help2dData(): string {
  const row = (y: number, label: string, at: number) => `
    <rect x="16" y="${y}" width="150" height="20" rx="4" fill="#2a2e35" stroke="#3a4048"/>
    <rect x="22" y="${y + 4}" width="34" height="12" rx="3" fill="#b3261e">${anim("fill", `#b3261e;#b3261e;#2e7d32;#2e7d32;#b3261e`, `0;${at};${at + 0.03};0.95;1`)}</rect>
    <text x="25" y="${y + 13}" font-family="system-ui, sans-serif" font-size="7.5" font-weight="700" fill="#fff">FEHLT${anim("opacity", `1;1;0;0;1`, `0;${at};${at + 0.01};0.95;1`)}</text>
    <text x="30" y="${y + 13}" font-family="system-ui, sans-serif" font-size="9" font-weight="700" fill="#fff" opacity="0">✓${anim("opacity", `0;0;1;1;0`, `0;${at};${at + 0.01};0.95;1`)}</text>
    ${txt(62, y + 13.5, label, 9, W)}`;
  return svgFrame(`
  ${txt(16, 18, "Fehlende Angaben", 9, "#aab2bb", 700)}
  ${row(26, "Benennung des Teils", 0.3)}${row(50, "Werkstoff", 0.55)}${row(74, "Dicke der Platte", 0.78)}
  <g transform="translate(178 26)">
    ${txt(0, 8, "Werkstoff", 8.5, "#aab2bb", 600)}
    <rect x="0" y="12" width="70" height="17" rx="3" fill="#1f2328" stroke="#f57c00"/>
    <text x="4" y="24" font-family="system-ui, sans-serif" font-size="9" fill="${W}" opacity="0">S235JR${anim("opacity", "0;0;1;1;0", "0;0.42;0.45;0.95;1")}</text>
  </g>
  ${txt(16, 116, "Antippen springt zum passenden Feld.", 9, "#9ccaff")}
  ${txt(16, 130, "Nichts wird geschätzt – du trägst ein.", 9, "#9ccaff")}
  <g>${move("230 140;100 60;100 60;200 50;200 50;230 140", "0;0.2;0.3;0.38;0.9;1")}${CURSOR}</g>
  ${beispiel}`, "Animation: Fehlende Angaben antippen und eintragen", BG);
}

/** 5. Zeichnung erstellen: Blatt mit Ansichten und Schriftfeld, dann PDF. */
export function help2dSheet(): string {
  return svgFrame(`
  ${btn(150, 8, 100, "Zeichnung erstellen")}
  ${ripple(200, 17, 0.2)}
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.25;0.33;0.95;1")}
    <rect x="20" y="34" width="220" height="108" fill="#fff" stroke="#9aa1aa"/>
    <rect x="40" y="50" width="90" height="46" fill="none" stroke="#111" stroke-width="1.4"/>
    <circle cx="65" cy="73" r="7" fill="none" stroke="#111" stroke-width="1.2"/><circle cx="105" cy="73" r="7" fill="none" stroke="#111" stroke-width="1.2"/>
    <rect x="40" y="104" width="90" height="8" fill="none" stroke="#111" stroke-width="1.4"/>
    <line x1="40" y1="44" x2="130" y2="44" stroke="#111" stroke-width="0.8"/>${txt(76, 42, "120", 7, "#111")}
    <rect x="170" y="116" width="66" height="22" fill="none" stroke="#111"/>${txt(174, 130, "Schriftfeld", 7.5, "#111")}
    <rect x="186" y="44" width="46" height="16" rx="3" fill="#b3261e" opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.6;0.65;0.95;1")}</rect>
    <text x="196" y="56" font-family="system-ui, sans-serif" font-size="9" font-weight="700" fill="#fff" opacity="0">PDF${anim("opacity", "0;0;1;1;0", "0;0.6;0.65;0.95;1")}</text>
  </g>
  <g>${move("230 150;200 17;200 17;209 52;209 52;230 150", "0;0.18;0.5;0.62;0.85;1")}${CURSOR}</g>`, "Animation: Zeichnung erstellen und als PDF speichern", BG);
}

export const STEPS_2D: HelpStep[] = [
  { id: "part", title: "Teil wählen", text: "Oben unter „Teil“: Platte (flaches Teil mit Kontur und Bohrungen), Welle (rund, mit Absätzen) oder Scheibe (flaches Rundteil).", why: "Je nach Teil passen die Werkzeuge und die Ansichten auf der Zeichnung.", important: "Später geht es im 3D-CAD weiter, wenn das Teil mehr als zwei Dimensionen braucht.", svg: help2dPart },
  { id: "contour", title: "Außenform zeichnen", text: "Platte: „Rechteck“ aufziehen oder mit „Kontur“ Punkt für Punkt zeichnen. Du kannst auch frei skizzieren und mit „Erkennen“ eine saubere Form vorschlagen lassen. Welle und Scheibe: die Maße rechts eintragen.", why: "Die Außenform ist die Grundlage für alle Bohrungen und Maße.", important: "Vorschläge aus „Erkennen“ sind geschätzt und erst nach dem Bestätigen echte Maße.", svg: help2dContour },
  { id: "holes", title: "Bohrungen, Langlöcher und Nuten", text: "„Bohrung“ wählen, Mittelpunkt antippen und nach außen ziehen. Danach Durchmesser und Lage rechts genau eintragen. Langloch, Nut, Absatz, Radius und Fase gehen genauso.", why: "Was du hier setzt, erscheint mit Maßen in der Zeichnung und im 3D-Teil.", important: "Bohrungsart (z. B. mit Senkung oder Gewinde) wählst du rechts, bevor oder nachdem du sie setzt.", svg: help2dHoles },
  { id: "data", title: "Fehlende Angaben ergänzen", text: "Rechts unter „Fehlende Angaben“ jeden roten Eintrag antippen – das passende Feld öffnet sich. Benennung, Werkstoff und Dicke unter „Angaben zum Teil“ eintragen.", why: "Eine Zeichnung ohne diese Angaben ist nicht fertigungsreif. Die Liste zeigt genau, was noch fehlt.", important: "Es wird nichts geschätzt oder vorgegeben – nur du trägst Werte ein.", svg: help2dData },
  { id: "sheet", title: "Zeichnung erstellen und als PDF speichern", text: "„Zeichnung erstellen“ öffnet das Blatt mit Ansichten, Maßen und Schriftfeld. Dort Format und Maßstab wählen und als PDF speichern.", why: "So entsteht die technische Zeichnung zum Weitergeben.", important: "Der Status „Entwurf“ bleibt, bis die Zeichnung fachlich geprüft ist.", svg: help2dSheet },
];

/** Aktueller Schritt aus dem Stand des Teils. */
export function step2d(p: Project): string {
  if (p.part === "plate") {
    if (!p.shapes.some((s) => s.kind === "contour" && s.origin !== "suggestion")) return "contour";
    if (!p.shapes.some((s) => s.kind === "hole" || s.kind === "slot" || s.kind === "notch" || s.kind === "step")) return "holes";
  } else if (p.part === "shaft" && !p.shaft.segments.length) return "contour";
  const missing = findIssues(p, (mm) => String(mm)).filter((i) => i.level === "missing").length;
  return missing ? "data" : "sheet";
}
