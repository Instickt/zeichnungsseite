/**
 * Bewegte Hinweisbilder (eigene SVG-Animationen) zu Gebäudeelementen und 3D-Ansicht der Leitungsplanung.
 * Reine Grafik; Zahlen darin sind Beispiele.
 */
import { CURSOR, anim, move, ripple, svgFrame, txt } from "../guide";

const HATCH = `<defs><pattern id="hb-h" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#9aa1ad"/><line x1="0" y1="0" x2="0" y2="6" stroke="#646c79" stroke-width="2"/></pattern></defs>`;

/** Wand aufziehen, „Wie hoch?“ eintragen, dann Tür setzen und drehen. */
export function helpBuilding(): string {
  return svgFrame(HATCH +
    `<rect x="14" y="14" width="232" height="122" rx="4" fill="#fff" stroke="#d0d4da"/>` +
    // fertige Wand oben
    `<rect x="30" y="30" width="200" height="10" fill="url(#hb-h)" stroke="#3d4450"/>` +
    // neue Wand wird aufgezogen (gold), danach schraffiert
    `<rect x="30" y="30" width="10" height="0" fill="rgba(242,169,28,.35)" stroke="#f2a91c" stroke-width="2" stroke-dasharray="4 3">${anim("height", "0;0;90;90;90", "0;0.08;0.3;0.9;1")}</rect>` +
    `<rect x="30" y="30" width="10" height="90" fill="url(#hb-h)" stroke="#3d4450" opacity="0">${anim("opacity", "0;0;1;1", "0;0.48;0.5;1")}</rect>` +
    // Fenster „Wie hoch?“
    `<g opacity="0">${anim("opacity", "0;0;1;1;0;0", "0;0.3;0.32;0.46;0.48;1")}<rect x="60" y="62" width="118" height="44" rx="6" fill="#232833" stroke="#f2a91c" stroke-width="2"/>${txt(68, 77, "Wie hoch soll die Wand sein?", 8, "#ffcf4a", 700)}<rect x="68" y="84" width="60" height="14" rx="3" fill="#12151b" stroke="#f2a91c"/>${txt(72, 95, "2,80 m", 9, "#fff")}</g>` +
    // Tür wird gesetzt und gedreht
    `<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.6;0.62;1")}<rect x="120" y="29" width="30" height="12" fill="#fff" stroke="#555"/>` +
    `<g><path d="M120 41 L120 71 A30 30 0 0 0 150 41" fill="rgba(242,169,28,.15)" stroke="#f2a91c" stroke-width="2" stroke-dasharray="4 3"/>${anim("opacity", "1;1;1;0;0", "0;0.6;0.8;0.81;1")}</g>` +
    `<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.81;0.82;1")}<path d="M150 41 L150 71 A30 30 0 0 1 120 41" fill="rgba(242,169,28,.15)" stroke="#f2a91c" stroke-width="2" stroke-dasharray="4 3"/></g></g>` +
    `<g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.75;0.77;0.95;1")}<rect x="160" y="96" width="78" height="16" rx="3" fill="#2f3541"/>${txt(165, 107, "Leertaste: drehen", 8.5, "#fff", 600)}</g>` +
    `<g>${move("220 140;40 30;35 120;35 120;100 84;100 84;135 55;135 55", "0;0.08;0.3;0.32;0.4;0.5;0.6;1")}${CURSOR}</g>` +
    ripple(36, 31, 0.08) + ripple(100, 85, 0.42) + ripple(135, 55, 0.6),
    "Gebäudeelemente: Wand aufziehen, Höhe eingeben, Tür setzen und drehen");
}

/** Grundriss → gelbe Vorschau → Wandhöhe eintragen → gezeichnet. */
export function helpDetect(): string {
  const walls = (fill: string, stroke: string) => `<g fill="${fill}" stroke="${stroke}"><rect x="22" y="22" width="150" height="9"/><rect x="22" y="119" width="150" height="9"/><rect x="22" y="22" width="9" height="106"/><rect x="163" y="22" width="9" height="106"/><rect x="92" y="31" width="6" height="88"/></g>`;
  const open = `<rect x="46" y="21" width="30" height="11" fill="#e3f1ff" stroke="#1e6fd0"/><path d="M46 26.5H76" stroke="#1e6fd0"/><rect x="91" y="78" width="8" height="24" fill="#fff" stroke="#555"/><path d="M99 102H123A24 24 0 0 0 99 78" fill="none" stroke="#555"/>`;
  return svgFrame(HATCH +
    `<rect x="12" y="12" width="170" height="126" rx="4" fill="#fff" stroke="#d0d4da"/>` + walls("#3a3f47", "#3a3f47") + open +
    // Suchstreifen läuft über den Plan
    `<rect x="12" y="12" width="10" height="126" fill="#f2a91c" opacity="0.35">${anim("x", "12;12;172;172", "0;0.12;0.32;1")}${anim("opacity", "0;0.35;0.35;0;0", "0;0.12;0.31;0.33;1")}</rect>` +
    `<g opacity="0">${anim("opacity", "0;0;1;1;0;0", "0;0.33;0.36;0.76;0.78;1")}${walls("#ffd23f", "#e08a00")}${open}</g>` +
    `<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.77;0.79;1")}${walls("url(#hb-h)", "#3d4450")}${open}</g>` +
    `<g opacity="0">${anim("opacity", "0;0;1;1;0;0", "0;0.42;0.45;0.76;0.78;1")}<rect x="136" y="56" width="118" height="58" rx="6" fill="#232833" stroke="#f2a91c" stroke-width="2"/>${txt(143, 70, "Wie hoch sind die Wände?", 8, "#ffcf4a", 700)}<rect x="143" y="76" width="52" height="13" rx="3" fill="#12151b" stroke="#f2a91c"/>${txt(147, 86, "2,80 m", 8.5, "#fff")}<rect x="143" y="94" width="62" height="14" rx="3" fill="#f2a91c"/>${txt(149, 104, "Übernehmen", 8.5, "#1b1400", 700)}</g>` +
    `<g>${move("225 135;225 135;170 83;170 83;172 102;172 102;225 135", "0;0.45;0.55;0.62;0.7;0.78;1")}${CURSOR}</g>` + ripple(172, 101, 0.73),
    "Aus Grundriss zeichnen: Plan wird gelesen, Wände, Türen und Fenster erscheinen gelb, Höhe eingeben, übernehmen");
}

/** Papierplan abfotografieren: schiefes Blatt wird gefunden und gerade, dann eine Wand nachfahren. */
export function helpPlanPhoto(): string {
  const plan = `<g fill="#3a3f47"><rect x="0" y="0" width="120" height="7"/><rect x="0" y="73" width="120" height="7"/><rect x="0" y="0" width="7" height="80"/><rect x="113" y="0" width="7" height="80"/><rect x="66" y="7" width="5" height="66"/></g>`;
  const dot = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="6" fill="#fff" stroke="#43a047" stroke-width="2.5"/>`;
  return svgFrame(`<rect x="8" y="8" width="244" height="134" rx="8" fill="#8a6f58"/>` +
    `<g>${anim("opacity", "1;1;0;0;1", "0;0.38;0.44;0.97;1")}<g transform="matrix(0.95 0.2 -0.28 0.9 88 24)"><rect x="-12" y="-12" width="144" height="104" fill="#f3efe6"/>${plan}</g>` +
    `<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.14;0.2;1")}<path d="M80 11L217 40L188 133L51 104Z" fill="none" stroke="#43a047" stroke-width="3"/>${dot(80, 11)}${dot(217, 40)}${dot(188, 133)}${dot(51, 104)}</g></g>` +
    `<g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.4;0.46;0.97;1")}<g transform="translate(70 35)"><rect x="-14" y="-14" width="148" height="108" fill="#fff"/>${plan}<rect x="66" y="7" width="5" height="66" fill="#ffd23f" stroke="#e08a00" opacity="0">${anim("opacity", "0;0;1;1", "0;0.82;0.84;1")}</rect></g>` +
    `<path d="M136 44L140 70L137 104" fill="none" stroke="#3f8ff0" stroke-width="7" stroke-opacity="0.6" stroke-linecap="round" pathLength="100" stroke-dasharray="100 100" stroke-dashoffset="100">${anim("stroke-dashoffset", "100;100;0;0", "0;0.58;0.8;1")}${anim("opacity", "1;1;0;0", "0;0.82;0.86;1")}</path></g>` +
    `<g>${move("230 130;230 130;136 44;140 70;137 104;230 130", "0;0.5;0.58;0.69;0.8;1")}${CURSOR}</g>`,
    "Plan fotografieren: Das Blatt wird gefunden und gerade, danach fährt man eine Wand nach");
}

/** Smart Assistent: grob ziehen, die Leitung legt sich an die Wand. */
export function helpSmart(): string {
  const wall = `<path d="M50 14H246V136H50Z M58 22V128H238V22Z" fill="#8d95a1" fill-rule="evenodd"/>`;
  const show = (at: number, body: string) => `<g opacity="0">${anim("opacity", "0;0;1;1", `0;${at};${at + 0.03};1`)}${body}</g>`;
  return svgFrame(wall + `<rect x="14" y="84" width="22" height="30" rx="3" fill="#fff" stroke="#43a047" stroke-width="2"/><rect x="186" y="23" width="40" height="11" rx="2" fill="#fff" stroke="#43a047" stroke-width="2"/>` +
    `<path d="M206 40C196 96 130 70 100 60S60 96 36 98" fill="none" stroke="#3f8ff0" stroke-width="5" stroke-opacity="0.5" stroke-linecap="round" pathLength="100" stroke-dasharray="100 100" stroke-dashoffset="100">${anim("stroke-dashoffset", "100;100;0;0", "0;0.12;0.42;1")}${anim("opacity", "1;1;0;0", "0;0.44;0.5;1")}</path>` +
    show(0.46, `<path d="M206 34V40H66V98H36" fill="none" stroke="#e0a800" stroke-width="5" stroke-linejoin="round"/>`) + show(0.6, `<circle cx="54" cy="98" r="6" fill="#fff" stroke="#c62828" stroke-width="2.5"/>${txt(66, 122, "Durchbruch", 9, "#c62828", 700)}`) +
    show(0.76, `<rect x="112" y="66" width="104" height="34" rx="6" fill="#232833" stroke="#f2a91c" stroke-width="2"/>${txt(121, 80, "12,40 m · 3 Bögen", 9, "#fff")}${txt(121, 93, "Passt", 9, "#ffcf4a", 700)}`) +
    `<g>${move("230 130;206 40;150 74;100 60;40 98;160 96;160 96", "0;0.12;0.22;0.32;0.42;0.8;1")}${CURSOR}</g>` + ripple(160, 94, 0.86),
    "Smart Assistent: grob ziehen, die Leitung legt sich an die Wand, Durchbruch und Länge erscheinen");
}

/** Haus aufzeichnen: grober Umriss, dann gerade Wände mit Maß, dann eine Tür in die Wand. */
export function helpSketch(): string {
  const show = (at: number, to: number, body: string) => `<g opacity="0">${anim("opacity", "0;0;1;1;0;0", `0;${Math.max(0.001, at)};${at + 0.03};${to};${to + 0.005};1`)}${body}</g>`;
  const draw = (d: string, from: number, to: number) => `<path d="${d}" fill="none" stroke="#3f8ff0" stroke-width="5" stroke-opacity="0.6" stroke-linecap="round" stroke-linejoin="round" pathLength="100" stroke-dasharray="100 100" stroke-dashoffset="100">${anim("stroke-dashoffset", "100;100;0;0", `0;${from};${to};1`)}</path>`;
  return svgFrame(show(0, 0.46, draw("M52 40Q110 34 160 40T226 38Q222 80 228 124Q150 130 110 124T50 126Q56 84 52 42", 0.04, 0.3) + draw("M142 42Q138 84 143 122", 0.33, 0.42)) +
    show(0.48, 0.99, `<path d="M48 36H232V130H48ZM57 45V121H137V45ZM142 45V121H223V45Z" fill="#8d95a1" fill-rule="evenodd"/>`) +
    show(0.52, 0.72, `<path d="M48 22V32M48 27H232M232 22V32" stroke="#4a5260" stroke-width="1.5" fill="none"/>${txt(122, 19, "9,00 m", 11, "#4a5260", 700)}`) +
    show(0.86, 0.99, `<path d="M137 72H142V96H137Z" fill="#fff"/><path d="M137 96H113A24 24 0 0 1 137 72" fill="none" stroke="#e0a800" stroke-width="2.5"/>`) +
    `<g opacity="0">${anim("opacity", "0;0;1;1;0;0", "0;0.72;0.74;0.88;0.9;1")}<g>${move("200 150;200 150;140 86;140 86", "0;0.74;0.85;1")}${CURSOR}</g></g>`, "Haus aufzeichnen: grob außen herum ziehen, Breite eingeben, dann eine Tür in die Wand ziehen");
}

/** Heizung zeichnen: Strich, Tippen, Kringel, jeweils mit dem, was daraus wird. */
export function helpHeatSketch(): string {
  const show = (at: number, body: string) => `<g opacity="0">${anim("opacity", "0;0;1;1", `0;${at};${at + 0.03};1`)}${body}</g>`, during = (from: number, to: number, body: string) => `<g opacity="0">${anim("opacity", "0;0;1;1;0;0", `0;${from};${from + 0.01};${to};${to + 0.02};1`)}${body}</g>`;
  const draw = (d: string, from: number, to: number) => during(from, to + 0.03, `<path d="${d}" fill="none" stroke="#3f8ff0" stroke-width="5" stroke-opacity="0.6" stroke-linecap="round" stroke-linejoin="round" pathLength="100" stroke-dasharray="100 100" stroke-dashoffset="100">${anim("stroke-dashoffset", "100;100;0;0", `0;${from};${to};1`)}</path>`);
  const pair = (d: string) => `<path d="${d}" fill="none" stroke="#c62828" stroke-width="3"/><path d="${d}" transform="translate(4 4)" fill="none" stroke="#2f74c8" stroke-width="3"/>`;
  const loops = [0, 1, 2].map((i) => `<path d="M${163 + i * 8} ${60 + i * 8}H${231 - i * 8}V${119 - i * 8}H${163 + i * 8}V${68 + i * 8}" fill="none" stroke="${i % 2 ? "#2f74c8" : "#c62828"}" stroke-width="2"/>`).join("");
  return svgFrame(`<path d="M24 16H246V132H24Z M32 24V124H146V24Z M152 24V124H238V24Z" fill="#8d95a1" fill-rule="evenodd"/><rect x="34" y="26" width="26" height="8" rx="2" fill="#fff" stroke="#43a047" stroke-width="2"/>` +
    draw("M48 34Q38 60 46 84T44 112Q80 122 136 108", 0.04, 0.2) + show(0.25, pair("M44 34V114H138")) +
    during(0.34, 0.42, `<circle cx="92" cy="122" r="9" fill="none" stroke="#f57c00" stroke-width="3"/>`) + show(0.42, `<path d="M92 114V122" stroke="#c62828" stroke-width="3"/><rect x="72" y="117" width="40" height="7" rx="1.500" fill="#fff" stroke="#e0a800" stroke-width="2"/>`) +
    draw("M210 58C180 46 164 74 172 96S214 114 222 88 212 56 196 54", 0.54, 0.7) + show(0.75, loops) +
    `<g>${move("48 34;48 34;46 84;136 108;92 122;92 122;210 58;172 96;222 88;196 54;200 146", "0;0.04;0.12;0.2;0.33;0.44;0.53;0.6;0.66;0.7;0.85")}${CURSOR}</g>`,
    "Heizung zeichnen: Strich wird zur Hauptleitung, Tippen setzt einen Heizkörper, Kringel legt die Fußbodenheizung");
}

/** Freihand: grober Strich, sauberer Weg, dann schräg hoch mit drehbarem Pfeil. */
export function helpFree(): string {
  const show = (at: number, to: number, body: string) => `<g opacity="0">${anim("opacity", "0;0;1;1;0;0", `0;${at};${at + 0.03};${to};${Math.min(1, to + 0.01)};1`)}${body}</g>`;
  const plan = `<path d="M30 22H250V34H42V136H30Z" fill="#8d95a1"/><rect x="196" y="35" width="40" height="11" rx="2" fill="#fff" stroke="#43a047" stroke-width="2"/>`;
  return svgFrame(show(0, 0.5, plan + `<path d="M210 46C180 70 150 44 110 58S66 74 60 122" fill="none" stroke="#3f8ff0" stroke-width="5" stroke-opacity="0.55" stroke-linecap="round" pathLength="100" stroke-dasharray="100 100" stroke-dashoffset="100">${anim("stroke-dashoffset", "100;100;0;0", "0;0.05;0.26;1")}</path>`) +
    show(0.29, 0.5, `<path d="M212 41H49V124" fill="none" stroke="#e0a800" stroke-width="5" stroke-linejoin="round"/>${txt(96, 84, "6,20 m · 1 Bogen", 10, "#4a5260", 700)}`) +
    show(0.52, 0.98, `<path d="M20 116H92" stroke="#e0a800" stroke-width="6" stroke-linecap="round"/><path d="M92 116H240" stroke="#9aa1aa" stroke-dasharray="5 5"/><g transform="translate(92 116)"><g>${`<animateTransform attributeName="transform" type="rotate" values="-70;-70;-45;-45" keyTimes="0;0.6;0.8;1" dur="7s" repeatCount="indefinite"/>`}<path d="M8 0H78" stroke="#43a047" stroke-width="6" stroke-linecap="round"/><circle cx="92" cy="0" r="12" fill="#fff" stroke="#43a047" stroke-width="3"/><path d="M87 -5L97 0L87 5Z" fill="#43a047"/></g></g><circle cx="92" cy="116" r="7" fill="#fff" stroke="#e0a800" stroke-width="3"/>`) +
    show(0.82, 0.98, txt(136, 106, "45°", 13, "#2e7d32", 700)), "Freihand: grob ziehen, die Leitung legt sich an die Wand; danach den grünen Pfeil auf den Winkel drehen");
}

/** Decke: liegt oben drauf, eigene (grüne) Ebene. */
export function helpCeilingLevel(): string {
  const plane = (y: number, color: string, op: number) => `<polygon points="50,${y} 180,${y} 160,${y + 24} 30,${y + 24}" fill="${color}" fill-opacity="${op}" stroke="${color}" stroke-width="2"/>`;
  return svgFrame(
    plane(102, "#8d6e63", 0.45) + txt(186, 118, "Ebene 1 mit Wänden", 9, "#5d4037", 600) +
    // Wände angedeutet
    `<path d="M40 102 V70 M170 102 V70 M155 126 V94 M45 126 V94" stroke="#7b8494" stroke-width="3" opacity="0.7"/>` +
    `<g>${move("0 -40;0 -40;0 0;0 0", "0;0.25;0.5;1")}${plane(46, "#43a047", 0.5)}${txt(186, 62, "Decke", 10, "#2e7d32", 700)}</g>` +
    `<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.55;0.6;1")}${txt(186, 76, "liegt oben drauf", 8.5, "#2e7d32")}${txt(186, 88, "= eigene Ebene", 8.5, "#2e7d32")}</g>` +
    `<path d="M105 70 V100" stroke="#9aa1aa" stroke-dasharray="3 3"/>` + txt(10, 16, "Beispiel", 8, "#9aa1aa"),
    "Die Decke liegt oben drauf und bekommt eine eigene, grüne Ebene");
}

/** 3D-Ansicht: Knopf leuchtet ab zwei Ebenen, dann drehen und zoomen. */
export function help3d(): string {
  return svgFrame(
    `<rect x="84" y="8" width="92" height="22" rx="4" fill="#2b3139"/>` +
    `<rect x="84" y="8" width="92" height="22" rx="4" fill="#f2a91c" opacity="0">${anim("opacity", "0;0;1;1", "0;0.15;0.2;1")}</rect>` +
    txt(102, 23, "3D-Ansicht", 10, "#fff", 700) +
    `<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.35;0.4;1")}` +
    `<g>${anim("opacity", "1;1;1", "0;0.5;1")}<animateTransform attributeName="transform" type="rotate" values="0 130 95;0 130 95;-12 130 95;8 130 95;0 130 95" keyTimes="0;0.45;0.65;0.85;1" dur="7s" repeatCount="indefinite"/>` +
    `<polygon points="60,110 180,110 200,92 80,92" fill="#8d6e63" fill-opacity="0.35" stroke="#8d6e63"/>` +
    `<polygon points="60,80 180,80 200,62 80,62" fill="#1e88e5" fill-opacity="0.25" stroke="#1e88e5"/>` +
    `<path d="M70 108 V86 M190 108 V86" stroke="#9aa1ad" stroke-width="5" opacity="0.35"/>` +
    `<path d="M95 102 H150 V74 H175" stroke="#1565c0" stroke-width="4" fill="none"/>` +
    `<rect x="120" y="94" width="40" height="13" rx="3" fill="#d9480f"/>${txt(123, 104, "Wand", 8, "#fff", 700)}</g></g>` +
    `<g>${move("220 140;130 19;130 19;160 100;110 100;160 100", "0;0.15;0.35;0.55;0.75;1")}${CURSOR}</g>` + ripple(132, 21, 0.18),
    "3D-Ansicht: ab vier Wänden oder zwei Ebenen anklicken, dann drehen und zoomen");
}

/** Dachschräge: Wand antippen, Maße eintragen, dann läuft die Leitung unter dem Dach entlang. */
export function helpRoof(): string {
  const show = (at: number, to: number, body: string) => `<g opacity="0">${anim("opacity", "0;0;1;1;0;0", `0;${at};${at + 0.03};${to};${to + 0.005};1`)}${body}</g>`;
  return svgFrame(show(0.005, 0.36, `<path d="M40 24H220V126H40ZM49 33V117H211V33Z" fill="#8d95a1" fill-rule="evenodd"/>` + show(0.16, 0.36, `<rect x="40" y="117" width="180" height="9" fill="#ffd23f"/><rect x="40" y="74" width="180" height="43" fill="#d9724a" fill-opacity="0.2"/><path d="M40 74H220" stroke="#d9724a" stroke-width="2" stroke-dasharray="7 5"/>${txt(96, 100, "Dachschräge", 11, "#b5532d", 700)}`)) +
    show(0.38, 0.99, `<path d="M30 130H250" stroke="#8d95a1" stroke-width="5"/><path d="M57 128V84" stroke="#8d95a1" stroke-width="10"/><path d="M40 92L150 24H250" fill="none" stroke="#d9724a" stroke-width="8" stroke-linejoin="round"/>` +
      show(0.44, 0.99, `${txt(68, 122, "1,00 m", 11, "#4a5260", 700)}${txt(104, 72, "35°", 11, "#4a5260", 700)}`) +
      `<path d="M66 124V92L160 34H240" fill="none" stroke="#1e88e5" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" pathLength="100" stroke-dasharray="100 100" stroke-dashoffset="100">${anim("stroke-dashoffset", "100;100;0;0", "0;0.56;0.8;1")}</path>` + show(0.82, 0.99, `<rect x="150" y="84" width="92" height="22" rx="6" fill="#232833"/>${txt(160, 99, "passt darunter", 10, "#8fe39a", 700)}`)) +
    `<g opacity="0">${anim("opacity", "1;1;0;0", "0;0.24;0.27;1")}<g>${move("210 60;210 60;130 122;130 122", "0;0.04;0.13;1")}${CURSOR}</g></g>` + ripple(130, 121, 0.14), "Dachschräge: niedrige Wand antippen, Höhe und Neigung eintragen, dann folgt die Leitung dem Dach");
}
