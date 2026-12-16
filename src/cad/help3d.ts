/**
 * Bewegte Erklärbilder für das 3D-CAD (eigene SVG-Grafik, laufen in Schleife).
 * Zahlen in den Bildern sind Beispiele und als solche gekennzeichnet – nichts davon wird ins Teil übernommen.
 */
import { CURSOR, anim, move, ripple, svgFrame, txt, type HelpStep } from "../guide";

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
  { id: "place", title: "Bohrung oder Tasche auf der Fläche setzen", text: "Fläche antippen und „Bohrung“ oder „Tasche“ wählen: Die Ansicht dreht sich senkrecht auf die Fläche, die Bohrung sitzt an der angetippten Stelle. Woanders auf die Fläche tippen oder den Kreis ziehen verschiebt sie. Oben in der orangen Maß-Leiste stehen Ø (bzw. Breite und Höhe) und die Abstände zur nächsten Kante – vorbelegt, überschreiben und Enter. Den Bezug (Nullpunkt, linke/rechte, untere/obere Kante) wählst du daneben.", why: "So setzt du Bohrungen wie in einer Skizze oder im 2D – direkt an der richtigen Stelle, mit Maß zur Kante.", important: "Rechts: Durchmesser, Durchgang oder Sackloch (Tiefe, Spitzenwinkel), Senkung (zylindrisch, Kegel mit Winkel, Fase), Gewinde mit Kernloch nach ISO und Gewindetiefe. „Diese Bohrung vervielfachen“ legt ein Muster an.", svg: help3dPlace },
  { id: "edges", title: "Kanten verrunden oder anfasen", text: "Eine Kante antippen (Strg/Umschalt + Klick für mehrere). Direkt an der Kante „Radius“ oder „Fase“ wählen, Wert eintragen, Enter.", why: "Radius und Fase gehören genau an die Kante, die du meinst – so gibt es keine Verwechslung.", important: "Die Knöpfe „Verrundung“ und „Fase“ oben zeigen diese Erklärung. Für alle Kanten auf einmal gibt es darunter einen eigenen Knopf.", svg: help3dEdge },
  { id: "look", title: "Markieren und einfärben", text: "Neben dem Teil mit der linken Maustaste drücken und über das Teil ziehen: Das ganze Bauteil ist markiert. Oder oben „Markieren“. Dann oben „Farbe“ wählen oder durchsichtig machen. Eine einzelne Fläche färbst du, indem du sie antippst und im Menü an der Maus eine Farbe wählst.", why: "Farben helfen beim Zeigen und Erklären, z. B. Funktionsflächen hervorheben.", important: "Farbe ist nur Darstellung: Maße, Zeichnung und STEP/STL ändern sich dadurch nicht.", svg: help3dLook },
  { id: "drawing", title: "Zeichnung und Export", text: "„Zeichnung“ erstellt die technische Zeichnung mit den Ansichten aus dem 3D-Teil. „STEP / STL“ speichert das Teil für andere CAD-Programme oder den 3D-Druck.", why: "Zeichnung und 3D-Teil bleiben verbunden: Änderst du das Teil, ändert sich die Zeichnung mit.", important: ".bkbcadx speichert alles (2D, 3D, Verlauf) zum späteren Weiterarbeiten.", svg: help3dDrawing },
];
