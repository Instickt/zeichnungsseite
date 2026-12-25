/**
 * Bewegte Erklärbilder für das 3D-CAD (eigene SVG-Grafik, laufen in Schleife).
 * Zahlen in den Bildern sind Beispiele und als solche gekennzeichnet – nichts davon wird ins Teil übernommen.
 */
import { CURSOR, anim, move, ripple, svgFrame, txt, type HelpStep } from "../guide";
import { CMD_HELP_FEM } from "./fem/hilfe";

const BG = "#2b3036";
const W = "#e3e7ec";
/* Quader in Schrägansicht: Oberseite A-B-C-D, Höhe 40 */
const TOP = "80,62 140,42 200,62 140,82";
const LEFT = "80,62 140,82 140,122 80,102";
const RIGHT = "140,82 200,62 200,102 140,122";
const box = (fill = "#b8c2cc", extra = "") => `<g ${extra}>
  <polygon points="${LEFT}" fill="${fill}" stroke="#111418" stroke-width="1.3" stroke-linejoin="round" style="filter:brightness(0.82)"/>
  <polygon points="${RIGHT}" fill="${fill}" stroke="#111418" stroke-width="1.3" stroke-linejoin="round" style="filter:brightness(0.66)"/>
  <polygon points="${TOP}" fill="${fill}" stroke="#111418" stroke-width="1.3" stroke-linejoin="round"/>
</g>`;
const beispiel = txt(10, 144, "Beispiel", 8, "#8d96a1");
const button = (x: number, y: number, w: number, label: string, fill = "#3a414a", color = W) =>
  `<rect x="${x}" y="${y}" width="${w}" height="18" rx="4" fill="${fill}" stroke="#596270"/>${txt(x + 7, y + 12.5, label, 9, color, 600)}`;

/** 1. Grundform als Skizze: Rechteck aufziehen, Maße erscheinen. */
export function help3dSketch(): string {
  const grid = Array.from({ length: 12 }, (_, i) => `<line x1="${20 + i * 20}" y1="12" x2="${20 + i * 20}" y2="138" stroke="#363c44"/>`).join("")
    + Array.from({ length: 7 }, (_, i) => `<line x1="12" y1="${18 + i * 20}" x2="248" y2="${18 + i * 20}" stroke="#363c44"/>`).join("");
  return svgFrame(`${grid}
  <rect x="60" y="38" width="0" height="0" fill="rgba(61,139,253,0.18)" stroke="#5aa6ff" stroke-width="2">
    ${anim("width", "0;0;120;120;0", "0;0.15;0.5;0.95;1")}${anim("height", "0;0;70;70;0", "0;0.15;0.5;0.95;1")}
  </rect>
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.52;0.58;0.95;1")}
    <line x1="60" y1="122" x2="180" y2="122" stroke="#ffb066" stroke-width="1.2"/>${txt(112, 134, "80 mm", 9, "#ffb066", 700)}
    <line x1="194" y1="38" x2="194" y2="108" stroke="#ffb066" stroke-width="1.2"/>${txt(198, 77, "50 mm", 9, "#ffb066", 700)}
  </g>
  ${button(160, 6, 92, "▭ Rechteck ziehen", "#2d4a6b", "#9ccaff")}
  <g>${move("230 140;60 38;60 38;180 108;180 108;230 140", "0;0.12;0.15;0.5;0.9;1")}${CURSOR}</g>
  ${beispiel}`, "Animation: Rechteck als Grundskizze aufziehen", BG);
}

/** 2. Höhe eintragen, „3D-Teil erstellen“: aus der Fläche wird ein Körper. */
export function help3dExtrude(): string {
  return svgFrame(`
  <polygon points="80,102 140,82 200,102 140,122" fill="rgba(61,139,253,0.25)" stroke="#5aa6ff" stroke-width="1.5"/>
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.45;0.55;0.95;1")}
    <g>${move("0 40;0 40;0 0;0 0", "0;0.45;0.6;1")}${box()}</g>
  </g>
  <g transform="translate(14 14)">
    ${txt(0, 8, "Höhe (mm)", 8.5, "#aab2bb", 600)}
    <rect x="0" y="13" width="62" height="17" rx="3" fill="#1f2328" stroke="#596270">${anim("stroke", "#596270;#596270;#f57c00;#f57c00;#596270", "0;0.12;0.15;0.4;1")}</rect>
    <text x="5" y="25.5" font-family="system-ui, sans-serif" font-size="9.5" fill="${W}" opacity="0">20${anim("opacity", "0;0;1;1;0", "0;0.22;0.25;0.95;1")}</text>
  </g>
  <g>${anim("opacity", "1;1;0.55;1;1", "0;0.38;0.42;0.46;1")}${button(160, 120, 92, "3D-Teil erstellen", "#b3261e", "#fff")}</g>
  ${ripple(205, 129, 0.4)}
  <g>${move("230 150;40 36;40 36;205 129;205 129;230 150", "0;0.12;0.25;0.38;0.6;1")}${CURSOR}</g>
  ${txt(10, 10, "Beispiel", 8, "#8d96a1")}`, "Animation: Höhe eintragen und 3D-Teil erstellen", BG);
}

/** 3. Fläche antippen: Menü an der Maus (Skizze erstellen, Bohrung). */
export function help3dPlace(): string {
  // Draufsicht auf die Fläche: antippen → Bohrung erscheint mit Maßen zu den Kanten, dann ziehen
  return svgFrame(`
  <rect x="40" y="24" width="200" height="104" fill="#7f8b98" stroke="#ff9f1c" stroke-width="2"/>
  ${txt(44, 18, "Blick senkrecht auf die Fläche", 8.5, "#aab2bb", 700)}
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.2;0.23;0.95;1")}
    <g>${move("0 0;0 0;0 0;50 -20;50 -20;0 0", "0;0.2;0.5;0.72;0.95;1")}
      <circle cx="100" cy="90" r="10" fill="rgba(245,124,0,.45)" stroke="#ffb066" stroke-width="2"/>
      <path d="M94 90h12M100 84v12" stroke="#ffd166" stroke-width="1.2"/>
    </g>
    <path d="M40 90H90" stroke="#ffd166" stroke-width="1.2">${anim("d", "M40 90H90;M40 90H90;M40 90H90;M40 70H140;M40 70H140;M40 90H90", "0;0.2;0.5;0.72;0.95;1")}</path>
    <g>${move("0 0;0 0;0 0;50 -20;50 -20;0 0", "0;0.2;0.5;0.72;0.95;1")}
      <rect x="54" y="80" width="22" height="13" rx="3" fill="#1b1e23" stroke="#ffd166"/>
      <text x="65" y="90" font-size="9" fill="#ffd166" text-anchor="middle" font-weight="700">${anim("opacity", "1;1;1;0;0;1", "0;0.5;0.55;0.6;0.95;1")}30</text>
      <text x="65" y="90" font-size="9" fill="#ffd166" text-anchor="middle" font-weight="700" opacity="0">${anim("opacity", "0;0;0;1;1;0", "0;0.5;0.6;0.65;0.95;1")}80</text>
    </g>
  </g>
  ${ripple(100, 90, 0.2, "#5aa6ff")}
  <g>${move("230 150;100 90;100 90;150 70;150 70;230 150", "0;0.18;0.5;0.72;0.9;1")}${CURSOR}</g>
  ${beispiel}`, "Animation: Fläche antippen, Bohrung erscheint mit Maßen zu den Kanten und lässt sich verschieben", BG);
}

/** Muster: Vorlage antippen (wird hervorgehoben), Art wählen, Anzahl/Abstand – goldene Umrisse zeigen die Kopien. */
export function help3dPattern(): string {
  const gold = (cx: number, cy: number, t0: number) => `<circle cx="${cx}" cy="${cy}" r="9" fill="rgba(255,209,102,0.2)" stroke="#ffd166" stroke-width="1.8" stroke-dasharray="4 2" opacity="0">${anim("opacity", "0;0;1;1;0", `0;${t0};${t0 + 0.04};0.95;1`)}</circle>`;
  return svgFrame(`
  <rect x="20" y="30" width="150" height="100" fill="#7f8b98" stroke="#5d6772" stroke-width="1.5"/>
  <circle cx="50" cy="60" r="9" fill="#2b3036" stroke="#111418" stroke-width="1.2"/>
  <circle cx="50" cy="60" r="11" fill="none" stroke="#ff9f1c" stroke-width="3" opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.18;0.2;0.95;1")}</circle>
  ${gold(90, 60, 0.6)}${gold(130, 60, 0.66)}${gold(50, 100, 0.72)}${gold(90, 100, 0.78)}${gold(130, 100, 0.84)}
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.24;0.27;0.95;1")}
    <rect x="178" y="14" width="76" height="118" rx="6" fill="#1f2329" stroke="#ff9f1c" stroke-width="1.5"/>
    <rect x="178" y="14" width="76" height="14" rx="6" fill="#ff9f1c"/>
    ${txt(183, 24, "Muster 2/3", 8, "#1b1e23", 700)}
    <g>${anim("opacity", "1;1;0.5;1", "0;0.4;0.43;1")}${button(183, 34, 66, "▦ Rechteckig", "#3a414a")}</g>
    ${button(183, 56, 66, "◌ Rund", "#3a414a")}
    <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.5;0.53;0.95;1")}
      ${txt(183, 88, "Anzahl x  3", 8, "#e3e7ec", 600)}${txt(183, 100, "Abstand x 40", 8, "#e3e7ec", 600)}
      ${txt(183, 112, "Anzahl y  2", 8, "#e3e7ec", 600)}${txt(183, 124, "Abstand y 40", 8, "#e3e7ec", 600)}
    </g>
  </g>
  ${ripple(50, 60, 0.18)}${ripple(215, 43, 0.4)}
  <g>${move("240 150;50 60;50 60;215 43;215 43;215 100;240 150", "0;0.15;0.25;0.38;0.48;0.6;1")}${CURSOR}</g>
  ${beispiel}`, "Animation: Bohrung antippen, Rechteckmuster wählen, Anzahl und Abstand eintragen – goldene Kreise zeigen die Kopien", BG);
}

export function help3dFace(): string {
  return svgFrame(`${box()}
  <polygon points="${TOP}" fill="#3d8bfd" opacity="0">${anim("opacity", "0;0;0.55;0.55;0", "0;0.25;0.28;0.95;1")}</polygon>
  <ellipse cx="140" cy="62" rx="0" ry="0" fill="#1f2328" stroke="#111418">${anim("rx", "0;0;14;14;0", "0;0.62;0.72;0.95;1")}${anim("ry", "0;0;7;7;0", "0;0.62;0.72;0.95;1")}</ellipse>
  <g opacity="0">${anim("opacity", "0;0;1;1;0;0", "0;0.3;0.33;0.6;0.63;1")}
    <rect x="160" y="16" width="92" height="62" rx="6" fill="#2a2e35" stroke="#5aa6ff"/>
    ${txt(168, 29, "Fläche", 8.5, "#aab2bb", 700)}
    ${button(166, 34, 80, "Skizze erstellen", "#b3261e", "#fff")}
    <g>${anim("opacity", "1;1;0.5;1", "0;0.55;0.58;1")}${button(166, 55, 80, "Bohrung")}</g>
  </g>
  ${ripple(140, 60, 0.26, "#5aa6ff")}${ripple(205, 64, 0.56)}
  <g>${move("230 150;140 60;140 60;205 64;205 64;230 150", "0;0.22;0.4;0.55;0.75;1")}${CURSOR}</g>
  ${beispiel}`, "Animation: Fläche antippen, dann Skizze oder Bohrung wählen", BG);
}

/** 4. Kante antippen, Radius eingeben: Kante wird verrundet. */
export function help3dEdge(): string {
  return svgFrame(`
  <g>${anim("opacity", "1;1;0;0;1", "0;0.6;0.66;0.95;1")}${box()}</g>
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.6;0.66;0.95;1")}
    <polygon points="80,62 140,42 200,62 147,80 133,80" fill="#b8c2cc" stroke="#111418" stroke-width="1.3"/>
    <path d="M80 62 L133 80 Q140 84 140 92 L140 122 L80 102 Z" fill="#b8c2cc" stroke="#111418" stroke-width="1.3" style="filter:brightness(0.82)"/>
    <path d="M200 62 L147 80 Q140 84 140 92 L140 122 L200 102 Z" fill="#b8c2cc" stroke="#111418" stroke-width="1.3" style="filter:brightness(0.66)"/>
    <path d="M133 80 Q140 84 147 80" fill="none" stroke="#ffb066" stroke-width="2"/>
  </g>
  <line x1="140" y1="82" x2="140" y2="122" stroke="#ffd166" stroke-width="4" opacity="0">${anim("opacity", "0;0;1;0;0", "0;0.15;0.2;0.24;1")}</line>
  <line x1="140" y1="82" x2="140" y2="122" stroke="#ff9f1c" stroke-width="5" opacity="0">${anim("opacity", "0;0;1;1;0;0", "0;0.24;0.26;0.6;0.62;1")}</line>
  <g opacity="0">${anim("opacity", "0;0;1;1;0;0", "0;0.28;0.31;0.6;0.62;1")}
    <rect x="152" y="94" width="98" height="40" rx="6" fill="#2a2e35" stroke="#ff9f1c"/>
    ${txt(159, 107, "Radius │ Fase", 8.5, "#aab2bb", 700)}
    <rect x="159" y="112" width="40" height="16" rx="3" fill="#1f2328" stroke="#596270"/>
    <text x="164" y="124" font-family="system-ui, sans-serif" font-size="9.5" fill="${W}" opacity="0">5${anim("opacity", "0;0;1;1;0", "0;0.4;0.43;0.6;1")}</text>
    ${txt(204, 124, "mm ↵", 9, "#aab2bb")}
  </g>
  ${ripple(140, 104, 0.24, "#ffd166")}
  <g>${move("230 150;141 104;141 104;178 120;178 120;230 150", "0;0.2;0.3;0.38;0.6;1")}${CURSOR}</g>
  ${txt(16, 20, "Kante antippen → Wert → Enter", 9, "#ffb066", 700)}
  ${beispiel}`, "Animation: Kante antippen und verrunden", BG);
}

/** 5. Ganzes Bauteil markieren (Rahmen neben dem Teil beginnen) und einfärben. */
export function help3dLook(): string {
  const sw = ["#e5534b", "#f0883e", "#e3b341", "#57ab5a", "#539bf5"].map((c, i) => `<rect x="${170 + i * 15}" y="10" width="12" height="12" rx="3" fill="${c}" stroke="#111418"/>`).join("");
  return svgFrame(`
  <g>${box("#b8c2cc")}</g>
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.6;0.64;0.95;1")}${box("#f0883e")}</g>
  <g opacity="0">${anim("opacity", "0;0;0.5;0.5;0;0", "0;0.38;0.4;0.58;0.6;1")}
    <polygon points="${TOP}" fill="#3d8bfd"/><polygon points="${LEFT}" fill="#3d8bfd"/><polygon points="${RIGHT}" fill="#3d8bfd"/>
  </g>
  <rect x="40" y="28" width="0" height="0" fill="rgba(61,139,253,0.12)" stroke="#5aa6ff" stroke-dasharray="4 3" stroke-width="1.5">
    ${anim("width", "0;0;180;180;0;0", "0;0.1;0.35;0.38;0.4;1")}${anim("height", "0;0;105;105;0;0", "0;0.1;0.35;0.38;0.4;1")}
  </rect>
  ${sw}
  ${ripple(206, 16, 0.58)}
  <g>${move("40 28;40 28;220 133;220 133;206 16;206 16;230 150", "0;0.1;0.35;0.45;0.56;0.75;1")}${CURSOR}</g>
  ${txt(14, 20, "Neben dem Teil ziehen = Rahmen", 9, "#9ccaff", 700)}
  ${txt(150, 145, "nur Darstellung", 8, "#8d96a1")}`, "Animation: Rahmen aufziehen, Bauteil markieren und einfärben", BG);
}

/** 6. Zeichnung aus dem 3D-Teil und Export. */
export function help3dDrawing(): string {
  return svgFrame(`
  <g transform="translate(-20 -4) scale(0.7)">${box()}</g>
  ${button(150, 14, 64, "Zeichnung")}
  ${button(150, 38, 64, "STEP / STL", "#b3261e", "#fff")}
  ${ripple(182, 23, 0.25)}
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.3;0.38;0.95;1")}
    <rect x="34" y="62" width="200" height="80" fill="#fff" stroke="#9aa1aa"/>
    <rect x="50" y="76" width="56" height="28" fill="none" stroke="#111" stroke-width="1.3"/>
    <rect x="50" y="110" width="56" height="16" fill="none" stroke="#111" stroke-width="1.3"/>
    <rect x="114" y="76" width="22" height="28" fill="none" stroke="#111" stroke-width="1.3"/>
    <rect x="176" y="120" width="54" height="18" fill="none" stroke="#111"/>
    ${txt(180, 132, "Schriftfeld", 7.5, "#111")}
  </g>
  <g>${move("230 150;182 23;182 23;230 150", "0;0.22;0.45;1")}${CURSOR}</g>`, "Animation: Zeichnung aus dem 3D-Teil erstellen", BG);
}

export const STEPS_3D: HelpStep[] = [
  { id: "sketch", title: "Grundform skizzieren", text: "Gezeichnet wird direkt im Raster der 3D-Ansicht: oben links z. B. „Rechteck“ wählen und von Ecke zu Ecke ziehen. Kreis, Vieleck, Kontur und Text gehen genauso. Die gezeichnete oder angetippte Form zeigt ihre Maße oben in der orangen Maß-Leiste (Breite, Höhe bzw. Ø und Abstand zum Nullpunkt) – mit den gezogenen Werten vorbelegt, einfach überschreiben und Enter.", why: "Aus dieser Fläche entsteht der Grundkörper. Alles Weitere (Bohrungen, Taschen, Radien) baut darauf auf.", important: "Die Maße kannst du danach jederzeit genau eintragen. Es wird nichts geschätzt oder vorgegeben.", svg: help3dSketch },
  { id: "height", title: "Höhe eintragen und 3D-Teil erstellen", text: "Höhe oben in der Leiste (oder rechts) eintippen und Enter drücken – damit ist das 3D-Teil erstellt. Der Knopf „3D-Teil erstellen“ geht weiterhin.", why: "Die Skizze wird um die Höhe zum Körper hochgezogen. Die Vorschau zeigt sofort, wie er aussieht.", important: "Fehlt noch etwas (z. B. die Grundform), erstellt Enter nichts – rechts steht dann rot, was noch fehlt.", svg: help3dExtrude },
  { id: "face", title: "Fläche antippen: Skizze oder Bohrung", text: "Eine Fläche am Teil antippen. An der Maus erscheint ein kleines Menü: „Skizze erstellen“ (aufsetzen oder ausschneiden), „Bohrung“ oder bei runden Flächen „Gewinde“. In der Skizze auf der Fläche zeigt jedes Element (Rechteck, Kreis, Kontur, Text) seine Maße oben in der orangen Maß-Leiste: Größe und Abstand zu einer Kante des Teils, die du daneben auswählst.", why: "So arbeitest du direkt am Teil, ohne Ebenen oder Koordinaten zu suchen.", important: "Ansicht drehen: Mausrad gedrückt halten und ziehen (auch mit Strg), links auf dem Teil ziehen oder am Laptop: Doppelklick ins Leere, beim zweiten Mal gedrückt halten und ziehen. Rechte Maustaste verschiebt, Mausrad drehen zoomt. Esc hebt die Auswahl auf.", svg: help3dFace },
  { id: "place", title: "Bohrung oder Tasche auf der Fläche setzen", text: "Fläche antippen und „Bohrung“ oder „Tasche“ wählen: Die Ansicht dreht sich senkrecht auf die Fläche, die Bohrung sitzt an der angetippten Stelle. Woanders auf die Fläche tippen oder den Kreis ziehen verschiebt sie. Oben in der orangen Maß-Leiste stehen Ø (bzw. Breite und Höhe) und die Abstände zur nächsten Kante – vorbelegt, überschreiben und Enter. Den Bezug (Nullpunkt, linke/rechte, untere/obere Kante) wählst du daneben.", why: "So setzt du Bohrungen wie in einer Skizze oder im 2D – direkt an der richtigen Stelle, mit Maß zur Kante.", important: "Rechts: Durchmesser, Durchgang oder Sackloch (Tiefe, Spitzenwinkel), Senkung (zylindrisch, Kegel mit Winkel, Fase), Gewinde mit Kernloch nach ISO und Gewindetiefe. „Diese Bohrung vervielfachen“ öffnet den Muster-Assistenten an der Maus.", svg: help3dPlace },
  { id: "pattern", title: "Muster: Bohrung, Nut oder Absatz vervielfachen", text: "Oben „Muster“ antippen: An der Maus öffnet sich ein Fenster und führt in drei Schritten. 1. Vorlage am Teil antippen (oder im Fenster wählen) – sie wird hervorgehoben. 2. Rechteckig oder rund wählen. 3. Anzahl und Abstand (bzw. Kreismitte) eintragen: goldene Umrisse zeigen sofort, wo die Kopien hinkommen. „Muster erstellen“ (oder Enter) legt es an.", why: "So siehst du vor dem Anlegen, ob das Muster passt – ohne zu rechnen oder zu raten.", important: "Jede Kopie übernimmt alles von der Vorlage: Gewinde, Senkung, Fase, Tiefe. Danach stehen die Werte rechts und lassen sich dort ändern. Klappt auch mit Taschen, Nuten, Absätzen und Einstichen.", svg: help3dPattern },
  { id: "edges", title: "Kanten verrunden oder anfasen", text: "Eine Kante antippen (Strg/Umschalt + Klick für mehrere). Direkt an der Kante „Radius“ oder „Fase“ wählen, Wert eintragen, Enter.", why: "Radius und Fase gehören genau an die Kante, die du meinst – so gibt es keine Verwechslung.", important: "Die Knöpfe „Verrundung“ und „Fase“ oben zeigen diese Erklärung. Für alle Kanten auf einmal gibt es darunter einen eigenen Knopf.", svg: help3dEdge },
  { id: "look", title: "Markieren und einfärben", text: "Neben dem Teil mit der linken Maustaste drücken und über das Teil ziehen: Das ganze Bauteil ist markiert. Oder oben „Markieren“. Dann oben „Farbe“ wählen oder durchsichtig machen. Eine einzelne Fläche färbst du, indem du sie antippst und im Menü an der Maus eine Farbe wählst.", why: "Farben helfen beim Zeigen und Erklären, z. B. Funktionsflächen hervorheben.", important: "Farbe ist nur Darstellung: Maße, Zeichnung und STEP/STL ändern sich dadurch nicht.", svg: help3dLook },
  { id: "drawing", title: "Zeichnung und Export", text: "„Zeichnung“ erstellt die technische Zeichnung mit den Ansichten aus dem 3D-Teil. „STEP / STL“ speichert das Teil für andere CAD-Programme oder den 3D-Druck.", why: "Zeichnung und 3D-Teil bleiben verbunden: Änderst du das Teil, ändert sich die Zeichnung mit.", important: ".bkbcadx speichert alles (2D, 3D, Verlauf) zum späteren Weiterarbeiten.", svg: help3dDrawing },
];

/* ---------- Hinweisbild zu jedem Befehl oben im Menüband (Regel des Betreibers: immer mit Animation) ---------- */

/** Einstich an der Welle: Ring wird eingestochen. */
export function help3dGroove(): string {
  return svgFrame(`
  <rect x="30" y="55" width="200" height="40" rx="4" fill="#b8c2cc" stroke="#111418" stroke-width="1.3"/>
  <ellipse cx="30" cy="75" rx="6" ry="20" fill="#9aa5b0" stroke="#111418" stroke-width="1.3"/>
  <rect x="120" y="55" width="16" height="40" fill="#2b3036" opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.45;0.55;0.95;1")}</rect>
  <rect x="120" y="61" width="16" height="28" fill="#b8c2cc" stroke="#111418" stroke-width="1" opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.45;0.55;0.95;1")}</rect>
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.55;0.6;0.95;1")}
    <path d="M30 112H120" stroke="#ffd166" stroke-width="1.2"/>${txt(62, 124, "Lage 45", 8.5, "#ffd166", 700)}
    <path d="M120 40H136" stroke="#ffd166" stroke-width="1.2"/>${txt(116, 36, "B 8", 8.5, "#ffd166", 700)}
  </g>
  ${ripple(128, 70, 0.3)}
  <g>${move("235 140;128 70;128 70;235 140", "0;0.28;0.5;1")}${CURSOR}</g>
  ${beispiel}`, "Animation: Einstich an der Welle mit Lage, Breite und Tiefe", BG);
}

/** Ebene: parallel zur angetippten Fläche mit Abstand. */
export function help3dPlane(): string {
  return svgFrame(`${box()}
  <polygon points="${TOP}" fill="rgba(90,166,255,0.25)" stroke="#5aa6ff" stroke-width="1.5" stroke-dasharray="4 3">${anim("points", `${TOP};${TOP};70,42 140,18 210,42 140,66;70,42 140,18 210,42 140,66;${TOP}`, "0;0.35;0.6;0.95;1")}</polygon>
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.6;0.65;0.95;1")}<path d="M214 42V62" stroke="#ffd166" stroke-width="1.2"/>${txt(218, 55, "+20", 9, "#ffd166", 700)}</g>
  ${ripple(140, 62, 0.25, "#5aa6ff")}
  <g>${move("235 140;140 62;140 62;235 140", "0;0.22;0.4;1")}${CURSOR}</g>
  ${beispiel}`, "Animation: Fläche antippen, Ebene mit Abstand dazu anlegen", BG);
}

/** Aushöhlen: Körper wird zum Gehäuse mit Wandstärke. */
export function help3dShell(): string {
  return svgFrame(`${box()}
  <polygon points="92,62 140,46 188,62 140,78" fill="#2b3036" stroke="#111418" opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.4;0.5;0.95;1")}</polygon>
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.55;0.6;0.95;1")}<path d="M80 62H92" stroke="#ffd166" stroke-width="1.5"/>${txt(40, 58, "Wand 2", 9, "#ffd166", 700)}</g>
  ${txt(178, 20, "Oben offen", 8.5, "#aab2bb", 700)}
  ${beispiel}`, "Animation: Körper aushöhlen, Wandstärke bleibt stehen", BG);
}

/** Gewinde: runde Fläche antippen, Gewinde erscheint. */
export function help3dThread(): string {
  const turns = Array.from({ length: 8 }, (_, i) => `<path d="M${90 + i * 12} 50 l6 50" stroke="#111418" stroke-width="1.2"/>`).join("");
  return svgFrame(`
  <rect x="40" y="58" width="50" height="34" fill="#b8c2cc" stroke="#111418" stroke-width="1.3"/>
  <rect x="90" y="50" width="100" height="50" fill="#c9d1da" stroke="#111418" stroke-width="1.3"/>
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.5;0.58;0.95;1")}${turns}${txt(150, 118, "M20", 10, "#ffd166", 700)}</g>
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.28;0.3;0.5;0.52")}
    <rect x="160" y="16" width="80" height="26" rx="5" fill="#2a2e35" stroke="#5aa6ff"/>${button(166, 20, 68, "Gewinde", "#f57c00", "#fff")}
  </g>
  ${ripple(140, 75, 0.25, "#5aa6ff")}${ripple(200, 29, 0.45)}
  <g>${move("235 140;140 75;140 75;200 29;200 29;235 140", "0;0.2;0.3;0.42;0.6;1")}${CURSOR}</g>
  ${beispiel}`, "Animation: runde Fläche antippen, Gewinde wählen", BG);
}

/** Messen: zwei Flächen antippen, Abstand erscheint. */
export function help3dMeasure(): string {
  return svgFrame(`${box()}
  <polygon points="${LEFT}" fill="#5aa6ff" opacity="0">${anim("opacity", "0;0;0.5;0.5;0", "0;0.2;0.23;0.95;1")}</polygon>
  <polygon points="${RIGHT}" fill="#5aa6ff" opacity="0">${anim("opacity", "0;0;0.5;0.5;0", "0;0.45;0.48;0.95;1")}</polygon>
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.55;0.6;0.95;1")}
    <path d="M110 92L170 92" stroke="#ffd166" stroke-width="1.5"/>
    <rect x="114" y="122" width="62" height="16" rx="3" fill="#1b1e23" stroke="#ffd166"/>${txt(120, 133, "Abstand 60", 8.5, "#ffd166", 700)}
  </g>
  ${ripple(110, 92, 0.2, "#5aa6ff")}${ripple(170, 92, 0.45, "#5aa6ff")}
  <g>${move("235 140;110 92;110 92;170 92;170 92;235 140", "0;0.18;0.3;0.43;0.6;1")}${CURSOR}</g>
  ${beispiel}`, "Animation: zwei Flächen antippen, Abstand erscheint", BG);
}

const show = (from: number, inner: string) => `<g opacity="0">${anim("opacity", "0;0;1;1;0", `0;${from};${from + 0.06};0.95;1`)}${inner}</g>`;
const SKETCH = 'fill="rgba(61,139,253,0.28)" stroke="#5aa6ff" stroke-width="1.8"';
const PATH = 'fill="none" stroke="#5aa6ff" stroke-width="2.2"';
const AXIS = 'stroke="#ff9f1c" stroke-width="1.6" stroke-dasharray="9 3 2 3"';
const GOLD = 'fill="#ffd166" stroke="#7a5a10" stroke-width="1.2" stroke-linejoin="round"';

/** Drehkörper: halbes Profil neben der Achse wird rundum gedreht. */
export function help3dRevolve(): string {
  return svgFrame(`
  <path d="M130 14V136" ${AXIS}/>${txt(136, 22, "Drehachse", 8.5, "#ff9f1c", 700)}
  <path d="M130 40H160V62H200V104H130Z" ${SKETCH}/>
  ${show(0.38, `<path d="M60 62C60 54 200 54 200 62V104C200 114 60 114 60 104Z" ${GOLD}/><path d="M100 40C100 35 160 35 160 40V62C160 68 100 68 100 62Z" ${GOLD}/><ellipse cx="130" cy="40" rx="30" ry="5" ${GOLD}/><path d="M130 14V34" ${AXIS}/>`)}
  <g fill="none" stroke="#ffd166" stroke-width="2"><path d="M96 126c18 9 50 9 68 0" stroke-dasharray="90" stroke-dashoffset="90">${anim("stroke-dashoffset", "90;90;0;0;90", "0;0.2;0.45;0.95;1")}</path></g>
  ${txt(172, 132, "360°", 9.5, "#ffd166", 700)}
  ${beispiel}`, "Animation: halbes Profil um die Achse drehen", BG);
}
/** Bahnkörper: Kreis fährt an einer Kurve entlang. */
export function help3dSweep(): string {
  const p = "M34 112C70 112 74 40 116 40S160 104 214 60";
  return svgFrame(`
  <path d="${p}" ${PATH}/>
  <path d="${p}" fill="none" stroke="#7a5a10" stroke-width="24" stroke-linecap="butt" stroke-dasharray="300" stroke-dashoffset="300">${anim("stroke-dashoffset", "300;300;0;0;300", "0;0.25;0.65;0.95;1")}</path>
  <path d="${p}" fill="none" stroke="#ffd166" stroke-width="21" stroke-linecap="butt" stroke-dasharray="300" stroke-dashoffset="300">${anim("stroke-dashoffset", "300;300;0;0;300", "0;0.25;0.65;0.95;1")}</path>
  <ellipse cx="34" cy="112" rx="5" ry="12" ${SKETCH}/>
  ${txt(12, 92, "Querschnitt", 8.5, "#9ccaff", 700)}${txt(150, 34, "Bahn", 8.5, "#9ccaff", 700)}
  ${beispiel}`, "Animation: Querschnitt läuft an der Bahn entlang", BG);
}
/** Übergang: Rechteck unten, Kreis oben, dazwischen entsteht der Körper. */
export function help3dLoft(): string {
  return svgFrame(`
  <polygon points="70,112 130,92 200,112 140,134" ${SKETCH}/>${txt(206, 116, "Profil 1", 8.5, "#9ccaff", 700)}
  <ellipse cx="135" cy="36" rx="26" ry="9" ${SKETCH}/>${txt(168, 38, "Profil 2", 8.5, "#9ccaff", 700)}
  <path d="M34 112V36" stroke="#8d96a1" stroke-width="1" stroke-dasharray="3 3"/>${txt(12, 78, "Abstand", 8, "#8d96a1", 600)}
  ${show(0.45, `<path d="M70 112C92 90 106 62 109 36C109 24 161 24 161 36C164 62 178 90 200 112L140 134Z" ${GOLD}/><path d="M140 134C138 100 136 70 135 45" fill="none" stroke="#7a5a10"/><ellipse cx="135" cy="36" rx="26" ry="9" ${GOLD}/>`)}
  ${beispiel}`, "Animation: zwei Profile werden verbunden", BG);
}
/** Rippe: Linie in der Ecke, Material füllt bis zum Teil. */
export function help3dRib(): string {
  return svgFrame(`
  <path d="M50 20H76V104H214V128H50Z" fill="#b8c2cc" stroke="#111418" stroke-width="1.3"/>
  ${show(0.42, `<path d="M76 46L156 104H76Z" ${GOLD}/><path d="M156 104l10-5L86 41l-10 5" fill="#e0b04a" stroke="#7a5a10"/>`)}
  <path d="M76 46L156 104" ${PATH} stroke-dasharray="100" stroke-dashoffset="100">${anim("stroke-dashoffset", "100;0;0;0;100", "0;0.25;0.5;0.95;1")}</path>
  ${ripple(76, 46, 0.03)}${ripple(156, 104, 0.25)}
  ${txt(126, 66, "Linie", 9, "#9ccaff", 700)}${show(0.5, txt(150, 86, "Dicke 6", 9, "#ffd166", 700))}
  <g>${move("76 46;156 104;156 104;200 60;76 46", "0;0.25;0.35;0.6;1")}${CURSOR}</g>
  ${beispiel}`, "Animation: Rippe aus einer Linie in der Ecke", BG);
}
/** Formschräge: Seitenwände neigen sich. */
export function help3dDraft(): string {
  return svgFrame(`
  <rect x="80" y="30" width="100" height="84" fill="none" stroke="#8d96a1" stroke-dasharray="4 3"/>
  <polygon points="80,30 180,30 180,114 80,114" ${GOLD}>${anim("points", "80,30 180,30 180,114 80,114;80,30 180,30 180,114 80,114;94,30 166,30 180,114 80,114;94,30 166,30 180,114 80,114;80,30 180,30 180,114 80,114", "0;0.25;0.5;0.95;1")}</polygon>
  <path d="M70 114H190" stroke="#5aa6ff" stroke-width="2.5"/>${txt(186, 128, "bleibt maßhaltig", 8, "#9ccaff", 700)}
  ${show(0.5, txt(184, 60, "Winkel 3°", 9, "#ffd166", 700))}
  <g opacity="0">${anim("opacity", "0;0;1;0;0", "0;0.6;0.65;0.95;1")}<path d="M130 24V8M124 13l6-6 6 6" fill="none" stroke="#9be39b" stroke-width="2"/>${txt(142, 16, "löst sich aus der Form", 8, "#9be39b", 700)}</g>
  ${beispiel}`, "Animation: Seitenflächen neigen sich zur Formschräge", BG);
}
/** Spiegeln: Bohrung und Absatz erscheinen auf der anderen Seite. */
export function help3dMirror(): string {
  return svgFrame(`
  <rect x="30" y="34" width="200" height="84" fill="#7f8b98" stroke="#111418" stroke-width="1.3"/>
  <path d="M130 14V136" ${AXIS}/>${txt(136, 24, "Spiegelebene", 8.5, "#ff9f1c", 700)}
  <circle cx="64" cy="60" r="11" fill="#2b3036" stroke="#5aa6ff" stroke-width="2"/><rect x="50" y="86" width="44" height="18" rx="3" fill="#c9d1da" stroke="#5aa6ff" stroke-width="2"/>
  ${show(0.42, '<circle cx="196" cy="60" r="11" fill="#2b3036" stroke="#ffd166" stroke-width="2.4"/><rect x="166" y="86" width="44" height="18" rx="3" fill="#ffd166" stroke="#7a5a10"/>')}
  <path d="M84 60H176" stroke="#ffd166" stroke-width="1.4" stroke-dasharray="4 3" opacity="0">${anim("opacity", "0;0;1;0;0", "0;0.3;0.36;0.55;1")}</path>
  ${ripple(64, 60, 0.12)}
  ${beispiel}`, "Animation: Schritte an der Ebene spiegeln", BG);
}
/** Körper verrechnen: vereinigen, abziehen, Schnittmenge nacheinander. */
export function help3dCombine(): string {
  const at = (a: number, b: number, inner: string, first = false) => `<g opacity="${first ? 1 : 0}">${anim("opacity", first ? "1;1;0;0" : a > 0.6 ? "0;0;1;1" : "0;0;1;1;0;0", first ? `0;${b - 0.02};${b};1` : a > 0.6 ? `0;${a};${a + 0.02};1` : `0;${a};${a + 0.02};${b - 0.02};${b};1`)}${inner}</g>`;
  const A = "M62 40H150V104H62Z";
  return svgFrame(`
  ${at(0, 0.25, `<path d="${A}" fill="#b8c2cc" stroke="#111418"/><circle cx="162" cy="82" r="34" fill="#8fb3d9" stroke="#111418" opacity="0.85"/>${txt(66, 34, "Körper 1", 8.5, "#c9d1da", 700)}${txt(176, 42, "Körper 2", 8.5, "#9ccaff", 700)}`, true)}
  ${at(0.25, 0.5, `<g ${GOLD}><path d="${A}"/><circle cx="162" cy="82" r="34"/></g><path d="M70 48H142V96H70Z" fill="#ffd166"/><circle cx="162" cy="82" r="32" fill="#ffd166"/>${txt(96, 134, "Vereinigen", 11, "#ffd166", 700)}`)}
  ${at(0.5, 0.75, `<path d="${A}" ${GOLD}/><circle cx="162" cy="82" r="34" fill="${BG}" stroke="#8d96a1" stroke-dasharray="4 3"/>${txt(100, 134, "Abziehen", 11, "#ffd166", 700)}`)}
  ${at(0.75, 1, `<path d="${A}" fill="none" stroke="#8d96a1" stroke-dasharray="4 3"/><circle cx="162" cy="82" r="34" fill="none" stroke="#8d96a1" stroke-dasharray="4 3"/><path d="M150 50.2A34 34 0 0 0 136.3 104H150Z" ${GOLD}/>${txt(88, 134, "Schnittmenge", 11, "#ffd166", 700)}`)}
  ${beispiel}`, "Animation: Körper vereinigen, abziehen, Schnittmenge", BG);
}

const cmd = (id: string, title: string, text: string, why: string, important: string, svg: () => string): HelpStep => ({ id, title, text, why, important, svg });
/** Erklärung zu jedem Knopf oben im 3D-Menüband (erscheint rechts, sobald er angeklickt wird). */
export const CMD_HELP_3D: Record<string, HelpStep> = {
  new: cmd("new", "Neues Teil", "Grundform direkt im Raster zeichnen (Rechteck, Kreis, Kontur …), oben die Höhe eintippen und Enter – fertig ist das Teil.", "Alles Weitere baut auf dieser Grundform auf.", "Maße stehen oben in der orangen Maß-Leiste und lassen sich überschreiben.", help3dSketch),
  import: cmd("import", "STEP / STL öffnen", "Eine STEP- oder STL-Datei wählen: Sie wird der Grundkörper. Danach gehen Skizze, Bohrung, Fase … wie gewohnt.", "So arbeitest du an Teilen aus anderen Programmen weiter.", "Die Datei bleibt auf deinem Gerät, es wird nichts hochgeladen.", help3dDrawing),
  body: cmd("body", "Körper", "Grundkörper wählen und seine Werte rechts ändern.", "Der Grundkörper ist der erste Schritt im Konstruktionsbaum.", "Änderungen wirken auf alle folgenden Schritte.", help3dExtrude),
  measure: cmd("measure", "Messen", "Zwei Flächen, Kanten oder Punkte nacheinander antippen: Abstand, Winkel oder Durchmesser erscheinen am Teil und rechts.", "So prüfst du Maße direkt am 3D-Teil.", "Esc oder erneut „Messen“ beendet das Messen.", help3dMeasure),
  sketch: cmd("sketch", "Skizze auf einer Fläche", "Fläche antippen, dann „Skizze“: Die Ansicht dreht sich auf die Fläche. Rechteck, Kreis oder Kontur ziehen; oben in der Maß-Leiste Größe und Abstand zur Kante eintragen. Danach aufsetzen (Absatz) oder ausschneiden (Nut).", "So entstehen Absätze, Aufsätze und Nuten direkt am Teil.", "Den Bezug für die Abstände (Nullpunkt oder eine Kante) wählst du in der Maß-Leiste.", help3dFace),
  hole: cmd("hole", "Bohrung", "Fläche antippen, dann „Bohrung“: Sie sitzt an der angetippten Stelle. Ziehen oder oben in der Maß-Leiste Ø und Abstand zur Kante eintragen.", "So setzt du Bohrungen wie im 2D – mit Maß zur Kante.", "Rechts: Sackloch, Senkung, Fase, Gewinde mit Kernloch.", help3dPlace),
  pocket: cmd("pocket", "Tasche", "Fläche antippen, dann „Tasche“: Rechteckige Vertiefung an der angetippten Stelle. Breite, Höhe und Abstand zur Kante oben in der Maß-Leiste.", "Für Ausfräsungen und Aussparungen.", "Die Tiefe trägst du rechts ein.", help3dPlace),
  pattern: cmd("pattern", "Muster", "Fenster an der Maus: 1. Vorlage am Teil antippen, 2. rechteckig, rund oder entlang einer Linie, 3. Anzahl und Abstand – goldene Umrisse zeigen die Kopien vorher.", "So vervielfachst du Bohrungen, Taschen, Nuten und Absätze ohne Rechnen – auch entlang einer Linie oder Kurve.", "Jede Kopie übernimmt Gewinde, Senkung, Fase und Tiefe der Vorlage.", help3dPattern),
  fillet: cmd("fillet", "Verrundung", "Eine Kante antippen (Strg/Umschalt + Klick für mehrere), an der Kante „Radius“ wählen, Wert eintragen, Enter.", "Der Radius gehört genau an die Kante, die du meinst.", "Für alle Kanten auf einmal gibt es darunter einen eigenen Knopf.", help3dEdge),
  chamfer: cmd("chamfer", "Fase", "Eine Kante antippen, an der Kante „Fase“ wählen, Breite eintragen, Enter.", "Die Fase gehört genau an die Kante, die du meinst.", "Fase 45°: eine Breite reicht.", help3dEdge),
  groove: cmd("groove", "Einstich (Welle)", "Lage ab der linken Stirnseite, Breite und Tiefe rechts eintragen: Der Einstich läuft rundum.", "Für Sicherungsringe und Freistiche an Wellen.", "Nur bei Wellen. Mit „Muster“ lässt er sich als Reihe vervielfachen.", help3dGroove),
  plane: cmd("plane", "Ebene", "Fläche antippen, dann „Ebene“: Abstand eintragen (+ nach außen, − ins Teil). Danach „Skizze auf dieser Ebene“.", "Für Aufsätze mit Abstand oder Hohlräume im Teil.", "Die Ebene ist nur sichtbar, solange sie gewählt ist.", help3dPlane),
  thread: cmd("thread", "Gewinde", "Runde Fläche (Bolzen oder Bohrung) antippen, dann „Gewinde“: Größe nach ISO wählen, Länge eintragen.", "Echte Gewinde für Zeichnung und 3D-Druck.", "Der Vorschlag richtet sich nach dem Durchmesser – du entscheidest.", help3dThread),
  shell: cmd("shell", "Aushöhlen", "Wandstärke rechts eintragen: Der Körper wird zum Gehäuse, oben offen.", "Für Gehäuse und Schalen aus einem Vollkörper.", "Zu große Wandstärke meldet einen Fehler statt etwas zu raten.", help3dShell),
  revolve: cmd("revolve", "Drehkörper", "Im Fenster das Profil wählen oder neu zeichnen: das halbe Profil neben der Achse. Eine Hilfslinie wird von selbst zur Drehachse. Winkel eintragen, golden siehst du das Ergebnis, dann „Erstellen“.", "Für Wellen, Scheiben, Flansche, Rillen und alles, was rund läuft.", "Das Profil darf die Achse berühren, aber nicht auf beiden Seiten liegen.", help3dRevolve),
  sweep: cmd("sweep", "Bahnkörper", "Bahn zeichnen (Linie oder Kurve), dann den Querschnitt wählen: rund, Rohr, Rechteck oder eigenes Profil. Maße eintragen und „Erstellen“.", "Für Rohre, Griffe, Kabelkanäle und Nuten, die einer Linie folgen.", "Enge Bögen brauchen einen kleineren Querschnitt, sonst schneidet sich der Körper selbst.", help3dSweep),
  loft: cmd("loft", "Übergang", "Mindestens zwei Profile auf verschiedenen Ebenen zeichnen, z. B. unten ein Rechteck und 60 mm darüber einen Kreis. Reihenfolge im Fenster prüfen und „Erstellen“.", "Für Trichter, Hauben und Übergänge von eckig auf rund.", "Jedes Profil ist eine einzelne geschlossene Form.", help3dLoft),
  rib: cmd("rib", "Rippe / Steg", "Rippe: von der Seite eine schräge Linie in die Ecke zeichnen, Dicke eintragen. Steg: Linie von oben zeichnen, das Material geht nach unten bis zum Teil.", "Versteift ein Teil mit wenig Material.", "Die Linie muss auf ganzer Länge vor dem Teil liegen.", help3dRib),
  draft: cmd("draft", "Formschräge", "Winkel eintragen und wählen, ob Unter- oder Oberseite ihr Maß behält. Alle Seiten auf einmal oder einzelne Flächen antippen.", "Damit sich Guss- und Spritzteile aus der Form lösen lassen.", "Formschräge vor den Verrundungen anlegen, sonst meldet der CAD-Kern oft einen Fehler.", help3dDraft),
  mirror: cmd("mirror", "Spiegeln", "Schritte ankreuzen oder „Ganzer Körper“ wählen, dann die Spiegelebene: Mitte des Teils, eine angetippte Fläche oder eine Hilfsebene.", "Ändert sich die Vorlage, ändert sich das Spiegelbild mit.", "Radien und Fasen hängen an Kanten – dafür den ganzen Körper spiegeln.", help3dMirror),
  combine: cmd("combine", "Körper verrechnen", "Zwei Körper wählen: vereinigen, den einen vom anderen abziehen oder nur den gemeinsamen Teil behalten.", "So entstehen Formen, die eine einzelne Skizze nicht hergibt.", "Es braucht mindestens zwei Körper – sie entstehen mit „Eigener Körper“.", help3dCombine),
  selall: cmd("selall", "Markieren", "Das ganze Teil markieren – oder neben dem Teil drücken und über das Teil ziehen.", "Zum Einfärben oder Durchsichtig-Machen.", "Esc hebt die Markierung auf.", help3dLook),
  color: cmd("color", "Farbe", "Teil markieren, dann Farbe wählen oder durchsichtig machen. Einzelne Fläche: antippen und im Menü an der Maus färben.", "Farben helfen beim Zeigen und Erklären.", "Nur Darstellung – Maße und Export ändern sich nicht.", help3dLook),
  sheet: cmd("sheet", "Zeichnung", "Erstellt die technische Zeichnung mit den Ansichten aus dem 3D-Teil.", "Zeichnung und Teil bleiben verbunden.", "Änderst du das Teil, ändert sich die Zeichnung mit.", help3dDrawing),
  export: cmd("export", "STEP / STL speichern", "Speichert das Teil als STEP (für CAD) oder STL (für 3D-Druck).", "So geht das Teil an andere Programme oder die Fertigung.", "Die Datei entsteht auf deinem Gerät.", help3dDrawing),
  ...CMD_HELP_FEM,
};
