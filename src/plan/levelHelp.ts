/**
 * Bewegte Erklärbilder für die Ebenen (SVG mit eingebauter Animation, laufen in Schleife).
 * Reine Grafik ohne Maße aus dem Plan; Zahlen darin sind als Beispiel gekennzeichnet.
 */
const DUR = "7s";
const anim = (attr: string, values: string, keyTimes: string, extra = "") =>
  `<animate attributeName="${attr}" values="${values}" keyTimes="${keyTimes}" dur="${DUR}" repeatCount="indefinite" ${extra}/>`;
const move = (values: string, keyTimes: string) =>
  `<animateTransform attributeName="transform" type="translate" values="${values}" keyTimes="${keyTimes}" dur="${DUR}" repeatCount="indefinite"/>`;
const CURSOR = `<path d="M0 0 L0 16 L4.5 12 L7.5 19 L10 18 L7 11 L13 11 Z" fill="#fff" stroke="#111" stroke-width="1.3" stroke-linejoin="round"/>`;
const plane = (y: number, color: string, op = 0.35) => `<polygon points="40,${y} 170,${y} 150,${y + 22} 20,${y + 22}" fill="${color}" fill-opacity="${op}" stroke="${color}" stroke-width="2"/>`;
const svg = (body: string, label: string) => `<svg viewBox="0 0 260 150" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg" class="pl-help-anim"><rect width="260" height="150" rx="10" fill="#f6f7f9"/>${body}</svg>`;
const txt = (x: number, y: number, t: string, size = 10, fill = "#333", weight = 400, extra = "") => `<text x="${x}" y="${y}" font-family="system-ui, sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}" ${extra}>${t}</text>`;

/** 1. „+ Ebene hinzufügen“ antippen, Höhe eingeben, neue Ebene erscheint im Stapel. */
export function helpAddLevel(): string {
  return svg(`
  ${plane(108, "#8d6e63", 0.45)}${txt(178, 123, "Ebene 1 · ±0,00 m", 9.5, "#5d4037", 600)}
  <g>${move("0 0;0 0;0 -40;0 -40", "0;0.5;0.62;1")}
    <polygon points="40,66 170,66 150,88 20,88" fill="none" stroke="#9aa1aa" stroke-width="1.6" stroke-dasharray="5 4"/>
    ${txt(58, 81, "+ Ebene hinzufügen", 10, "#6b7280", 600)}
  </g>
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.5;0.6;0.95;1")}${move("0 -24;0 -24;0 0;0 0", "0;0.5;0.62;1")}
    ${plane(66, "#1e88e5", 0.45)}${txt(178, 81, "Ebene 2 · +2,50 m", 9.5, "#1565c0", 600)}
  </g>
  <g opacity="0">${anim("opacity", "0;0;1;1;0;0", "0;0.24;0.27;0.48;0.5;1")}
    <rect x="150" y="18" width="100" height="40" rx="6" fill="#fff" stroke="#f57c00" stroke-width="2"/>
    ${txt(158, 32, "Höhe der Ebene?", 9, "#333", 600)}
    <rect x="158" y="38" width="60" height="14" rx="3" fill="#fff" stroke="#9aa1aa"/>
    <text x="162" y="49" font-family="system-ui, sans-serif" font-size="9.5" fill="#111">2,50 m${anim("opacity", "0;0;1;1", "0;0.3;0.34;1")}</text>
  </g>
  <circle cx="70" cy="77" r="4" fill="none" stroke="#f57c00" stroke-width="2" opacity="0">${anim("opacity", "0;0;1;0;0", "0;0.2;0.22;0.3;1")}${anim("r", "4;4;16;16", "0;0.2;0.3;1")}</circle>
  <g>${move("215 140;70 77;70 77;70 77;215 140", "0;0.2;0.5;0.9;1")}${CURSOR}</g>
  ${txt(10, 16, "Beispiel", 8, "#9aa1aa")}`, "Animation: Ebene hinzufügen");
}

/** 2. Auf der neuen Ebene: Ende der Leitung aus Ebene 1 antippen und weiterzeichnen. */
export function helpContinue(): string {
  return svg(`
  <rect x="14" y="14" width="150" height="122" rx="4" fill="#fff" stroke="#d0d4da"/>
  <rect x="14" y="14" width="150" height="122" rx="4" fill="#1e88e5" opacity="0">${anim("opacity", "0;0;0.12;0.12;0", "0;0.28;0.32;0.95;1")}</rect>
  <polyline points="30,120 30,70 90,70" fill="none" stroke="#1565c0" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${anim("stroke-opacity", "1;1;0.18;0.18;1", "0;0.28;0.32;0.95;1")}</polyline>
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.32;0.36;0.95;1")}
    <circle cx="90" cy="70" r="7" fill="#1565c0" stroke="#fff" stroke-width="2"/>
    <circle cx="90" cy="70" r="12" fill="none" stroke="#1565c0" stroke-width="2.5">${anim("r", "9;16;9", "0;0.5;1")}</circle>
    <line x1="128" y1="38" x2="100" y2="62" stroke="#e65100" stroke-width="2.5"/><polygon points="96,66 99,55 106,61" fill="#e65100"/>
    ${txt(104, 32, "Leitung aus Ebene 1", 9, "#e65100", 700)}
  </g>
  <polyline points="90,70 140,70 140,30" fill="none" stroke="#1565c0" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="100" stroke-dashoffset="100">${anim("stroke-dashoffset", "100;100;0;0;100", "0;0.55;0.8;0.95;1")}</polyline>
  <g>${move("230 140;90 70;90 70;140 70;140 30;230 140", "0;0.4;0.55;0.68;0.8;1")}${CURSOR}</g>
  <g transform="translate(176 26)">
    ${txt(0, 0, "Ebenen-Stapel", 8.5, "#6b7280", 600)}
    <polygon points="12,62 62,62 52,74 2,74" fill="#8d6e63" fill-opacity="0.5" stroke="#8d6e63">${anim("stroke-width", "3;3;1;1;3", "0;0.28;0.32;0.95;1")}</polygon>
    <polygon points="12,24 62,24 52,36 2,36" fill="#1e88e5" fill-opacity="0.5" stroke="#1e88e5">${anim("stroke-width", "1;1;3;3;1", "0;0.28;0.32;0.95;1")}</polygon>
    <line x1="32" y1="68" x2="32" y2="30" stroke="#1565c0" stroke-width="2.5" stroke-dasharray="40" stroke-dashoffset="40">${anim("stroke-dashoffset", "40;40;0;0;40", "0;0.55;0.62;0.95;1")}</line>
    ${txt(0, 96, "↕ zählt zur Länge", 8.5, "#1565c0", 600)}
  </g>`, "Animation: Leitung auf der nächsten Ebene weiterzeichnen");
}

/** 3. Kleines Menü an der Maus: darüberfahren, Haken setzen, Begleitleitung entsteht. */
export function helpMouseMenu(): string {
  return svg(`
  <rect x="14" y="14" width="232" height="122" rx="4" fill="#fff" stroke="#d0d4da"/>
  <polyline points="30,110 30,60 120,60" fill="none" stroke="#1565c0" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
  <polyline points="38,110 38,68 120,68" fill="none" stroke="#6a1b9a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.72;0.76;0.95;1")}</polyline>
  <polyline points="46,110 46,76 120,76" fill="none" stroke="#00838f" stroke-width="3" stroke-dasharray="7 4" opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.72;0.76;0.95;1")}</polyline>
  <g>
    <rect x="128" y="64" width="78" height="20" rx="10" fill="#fff" stroke="#f57c00" stroke-width="2">${anim("height", "20;20;66;66;20;20", "0;0.3;0.36;0.76;0.8;1")}${anim("width", "78;78;110;110;78;78", "0;0.3;0.36;0.76;0.8;1")}</rect>
    ${txt(136, 78, "≡ Was läuft mit?", 9, "#e65100", 700)}
    <g opacity="0">${anim("opacity", "0;0;1;1;0;0", "0;0.34;0.38;0.76;0.8;1")}
      <rect x="136" y="88" width="8" height="8" fill="#fff" stroke="#555"/>${txt(148, 96, "Flüssigkeitsleitung", 8)}
      <path d="M137 92 l2 3 l4 -6" stroke="#1565c0" stroke-width="1.8" fill="none" opacity="0">${anim("opacity", "0;0;1;1", "0;0.5;0.52;1")}</path>
      <rect x="136" y="102" width="8" height="8" fill="#fff" stroke="#555"/>${txt(148, 110, "Kondensatleitung", 8)}
      <path d="M137 106 l2 3 l4 -6" stroke="#1565c0" stroke-width="1.8" fill="none" opacity="0">${anim("opacity", "0;0;1;1", "0;0.6;0.62;1")}</path>
      <rect x="136" y="116" width="8" height="8" fill="#fff" stroke="#555"/>${txt(148, 124, "Kabelkanal", 8)}
    </g>
  </g>
  <g>${move("230 140;150 74;140 92;140 106;150 74;230 140", "0;0.3;0.5;0.6;0.7;1")}${CURSOR}</g>`, "Animation: Menü an der Maus");
}

/** 4. Export: erste Seite 3D-Gesamtansicht, dann je Ebene eine Seite. */
export function helpExport(): string {
  const sheet = (x: number, title: string, inner: string) => `<g transform="translate(${x} 30)"><rect width="62" height="88" rx="3" fill="#fff" stroke="#9aa1aa"/>${inner}${txt(4, 82, title, 7.5, "#333", 600)}</g>`;
  return svg(`
  ${txt(14, 20, "PDF-Seiten", 9, "#6b7280", 600)}
  <g>${move("90 0;90 0;0 0;0 0;90 0", "0;0.1;0.3;0.9;1")}
    ${sheet(14, "3D-Ansicht", `<polygon points="14,52 46,52 38,62 6,62" fill="#8d6e63" fill-opacity="0.15" stroke="#8d6e63" stroke-width="0.8"/><polygon points="14,30 46,30 38,40 6,40" fill="#1e88e5" fill-opacity="0.08" stroke="#1e88e5" stroke-width="0.8"/><polyline points="12,58 24,58 24,36 40,36" fill="none" stroke="#1565c0" stroke-width="2.5"/>`)}
  </g>
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.3;0.4;0.9;1")}
    ${sheet(98, "Ebene 1", `<rect x="6" y="8" width="50" height="60" fill="#efe7e2"/><polyline points="12,62 12,30 40,30" fill="none" stroke="#1565c0" stroke-width="2.5"/>`)}
  </g>
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.45;0.55;0.9;1")}
    ${sheet(182, "Ebene 2", `<rect x="6" y="8" width="50" height="60" fill="#e3f0fc"/><polyline points="40,30 52,30 52,12" fill="none" stroke="#1565c0" stroke-width="2.5"/><circle cx="40" cy="30" r="3" fill="#fff" stroke="#1565c0"/>`)}
  </g>`, "Animation: Export mit 3D-Ansicht und je Ebene einer Seite");
}

/** 0. Grundriss laden und an einem bekannten Maß skalieren. */
export function helpScale(): string {
  return svg(`
  <rect x="14" y="14" width="232" height="122" rx="4" fill="#fff" stroke="#d0d4da"/>
  <rect x="30" y="30" width="150" height="90" fill="none" stroke="#333" stroke-width="3"/>
  <line x1="105" y1="30" x2="105" y2="120" stroke="#333" stroke-width="2"/>
  <line x1="30" y1="128" x2="180" y2="128" stroke="#c62828" stroke-width="2"/>
  <line x1="30" y1="124" x2="30" y2="132" stroke="#c62828" stroke-width="2"/><line x1="180" y1="124" x2="180" y2="132" stroke="#c62828" stroke-width="2"/>
  <line x1="30" y1="128" x2="180" y2="128" stroke="#f57c00" stroke-width="4" stroke-dasharray="150" stroke-dashoffset="150">${anim("stroke-dashoffset", "150;150;0;0;150", "0;0.2;0.45;0.95;1")}</line>
  <circle cx="30" cy="128" r="5" fill="#f57c00" opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.18;0.2;0.95;1")}</circle>
  <circle cx="180" cy="128" r="5" fill="#f57c00" opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.44;0.46;0.95;1")}</circle>
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.5;0.55;0.95;1")}
    <rect x="188" y="88" width="54" height="34" rx="5" fill="#fff" stroke="#f57c00" stroke-width="2"/>
    ${txt(193, 100, "Strecke?", 8.5, "#333", 600)}
    <text x="193" y="115" font-family="system-ui, sans-serif" font-size="10" font-weight="700" fill="#111">10 m${anim("opacity", "0;0;1;1", "0;0.6;0.65;1")}</text>
  </g>
  <g>${move("230 30;30 128;30 128;180 128;180 128;230 30", "0;0.18;0.22;0.44;0.9;1")}${CURSOR}</g>
  ${txt(18, 24, "Beispiel", 8, "#9aa1aa")}`, "Animation: Maßstab an einer bekannten Strecke festlegen");
}

/** Formteil mit Abgängen: T-Stück setzen, an einem Abgang weiterzeichnen. */
export function helpPorts(): string {
  return svg(`
  <rect x="14" y="14" width="232" height="122" rx="4" fill="#fff" stroke="#d0d4da"/>
  <line x1="30" y1="80" x2="120" y2="80" stroke="#1e88e5" stroke-width="12" stroke-opacity="0.35"/>
  <line x1="30" y1="80" x2="120" y2="80" stroke="#1e88e5" stroke-width="1.5"/>
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.15;0.2;0.95;1")}
    <path d="M110 80 H120 M120 66 V94" stroke="#1e88e5" stroke-width="3" fill="none"/>
    ${txt(96, 60, "T-Stück", 9, "#1565c0", 700)}
  </g>
  <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.25;0.3;0.95;1")}
    <g><circle cx="120" cy="58" r="6" fill="#fff" stroke="#1e88e5" stroke-width="2">${anim("r", "6;8;6", "0;0.5;1")}</circle><path d="M117 58 H123 M120 55 V61" stroke="#1e88e5" stroke-width="1.6"/></g>
    <g><circle cx="120" cy="102" r="6" fill="#fff" stroke="#1e88e5" stroke-width="2">${anim("r", "6;8;6", "0;0.5;1")}</circle><path d="M117 102 H123 M120 99 V105" stroke="#1e88e5" stroke-width="1.6"/></g>
  </g>
  <polyline points="120,102 120,124 210,124" fill="none" stroke="#1e88e5" stroke-width="10" stroke-opacity="0.35" stroke-dasharray="112" stroke-dashoffset="112">${anim("stroke-dashoffset", "112;112;0;0;112", "0;0.5;0.7;0.95;1")}</polyline>
  <polyline points="120,58 120,30 210,30" fill="none" stroke="#1e88e5" stroke-width="10" stroke-opacity="0.35" stroke-dasharray="118" stroke-dashoffset="118">${anim("stroke-dashoffset", "118;118;0;0;118", "0;0.75;0.9;0.95;1")}</polyline>
  <g>${move("230 140;120 102;120 102;210 124;120 58;120 58;210 30;230 140", "0;0.4;0.5;0.7;0.73;0.75;0.9;1")}${CURSOR}</g>`, "Animation: T-Stück setzen und an den Abgängen weiterzeichnen");
}

/** Ebene umbenennen: Standardname „Ebene 2“, rechts frei umbenennen. */
export function helpRename(): string {
  return svg(`
  ${plane(98, "#8d6e63", 0.45)}${txt(176, 113, "Ebene 1", 9.5, "#5d4037", 600)}
  ${plane(58, "#1e88e5", 0.45)}
  <text x="176" y="73" font-family="system-ui, sans-serif" font-size="9.5" font-weight="600" fill="#1565c0">Ebene 2${anim("opacity", "1;1;0;0;1", "0;0.55;0.56;0.97;1")}</text>
  <text x="176" y="73" font-family="system-ui, sans-serif" font-size="9.5" font-weight="600" fill="#1565c0" opacity="0">Unter Decke${anim("opacity", "0;0;1;1;0", "0;0.55;0.56;0.97;1")}</text>
  <g transform="translate(14 14)">
    ${txt(0, 8, "Name der Ebene", 8.5, "#6b7280", 600)}
    <rect x="0" y="13" width="96" height="18" rx="3" fill="#fff" stroke="#9aa1aa">${anim("stroke", "#9aa1aa;#9aa1aa;#f57c00;#f57c00;#9aa1aa", "0;0.2;0.22;0.6;1")}</rect>
    <text x="5" y="26" font-family="system-ui, sans-serif" font-size="9.5" fill="#111">Ebene 2${anim("opacity", "1;1;0;0;1", "0;0.25;0.26;0.97;1")}</text>
    <text x="5" y="26" font-family="system-ui, sans-serif" font-size="9.5" fill="#111" opacity="0">Unter Decke${anim("opacity", "0;0;1;1;0", "0;0.45;0.46;0.97;1")}</text>
  </g>
  <g>${move("230 140;60 36;60 36;230 140", "0;0.2;0.6;1")}${CURSOR}</g>
  ${txt(10, 144, "Beispielname", 8, "#9aa1aa")}`, "Animation: Ebene umbenennen");
}

/** Begleitleitungen später ergänzen: Leitung antippen, rechts „Begleitleitungen ergänzen …“, auf allen Ebenen. */
export function helpLater(): string {
  return svg(`
  <rect x="14" y="14" width="150" height="122" rx="4" fill="#fff" stroke="#d0d4da"/>
  <polyline points="30,120 30,74 140,74" fill="none" stroke="#1565c0" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
  <polyline points="30,74 30,74" fill="none" stroke="#5aa6ff" stroke-width="9" stroke-linecap="round" opacity="0">${anim("opacity", "0;0;0.35;0.35;0", "0;0.12;0.15;0.95;1")}</polyline>
  <polyline points="30,120 30,74 140,74" fill="none" stroke="#5aa6ff" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" opacity="0">${anim("opacity", "0;0;0.3;0.3;0", "0;0.12;0.15;0.95;1")}</polyline>
  <polyline points="38,120 38,82 140,82" fill="none" stroke="#00838f" stroke-width="3" stroke-dasharray="7 4" opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.62;0.66;0.95;1")}</polyline>
  <polyline points="22,120 22,66 140,66" fill="none" stroke="#9aa1aa" stroke-width="7" opacity="0">${anim("opacity", "0;0;0.55;0.55;0", "0;0.62;0.66;0.95;1")}</polyline>
  <g transform="translate(172 18)">
    <rect width="78" height="116" rx="5" fill="#2b3036"/>
    ${txt(6, 14, "ROHRLEITUNG", 7, "#aab2bb", 700)}
    <rect x="5" y="22" width="68" height="22" rx="4" fill="#3a414a" stroke="#596270">${anim("stroke", "#596270;#596270;#f57c00;#f57c00;#596270", "0;0.38;0.4;0.6;1")}</rect>
    ${txt(9, 31, "Begleitleitungen", 7.5, "#e3e7ec", 600)}${txt(9, 40, "ergänzen …", 7.5, "#e3e7ec", 600)}
    ${txt(6, 62, "auf allen Ebenen", 7.5, "#ffb066", 700)}
    ${txt(6, 74, "des Strangs", 7.5, "#ffb066", 700)}
  </g>
  <g transform="translate(176 92)" opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.62;0.66;0.95;1")}
    <polygon points="8,26 58,26 50,34 0,34" fill="#8d6e63" fill-opacity="0.5" stroke="#8d6e63"/>
    <polygon points="8,4 58,4 50,12 0,12" fill="#1e88e5" fill-opacity="0.5" stroke="#1e88e5"/>
  </g>
  <g>${move("230 140;90 74;90 74;210 51;210 51;230 140", "0;0.1;0.2;0.38;0.6;1")}${CURSOR}</g>`, "Animation: Begleitleitungen später ergänzen");
}

/** Stückliste und Angebot: Längen, Formteile und Material stehen automatisch drin. */
export function helpBom(): string {
  const row = (y: number, a: string, b: string, at: number) => `<g opacity="0">${anim("opacity", `0;0;1;1;0`, `0;${at};${at + 0.04};0.95;1`)}<line x1="20" y1="${y + 4}" x2="240" y2="${y + 4}" stroke="#e5e7eb"/>${txt(24, y, a, 8.5, "#333")}${txt(196, y, b, 8.5, "#333", 600)}</g>`;
  return svg(`
  <rect x="14" y="14" width="232" height="122" rx="4" fill="#fff" stroke="#d0d4da"/>
  ${txt(24, 30, "Stückliste", 10, "#111", 700)}
  ${row(48, "Kältemittel Saugleitung", "17,1 m", 0.12)}
  ${row(64, "Kondensatleitung", "17,1 m", 0.2)}
  ${row(80, "Kabelkanal", "17,1 m", 0.28)}
  ${row(96, "Bogen 90°", "4 Stk", 0.36)}
  ${row(112, "Wandkonsole", "1 Stk", 0.44)}
  <rect x="160" y="18" width="80" height="18" rx="4" fill="#f57c00" opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.6;0.65;0.95;1")}</rect>
  <text x="168" y="31" font-family="system-ui, sans-serif" font-size="9" font-weight="700" fill="#fff" opacity="0">Angebot ›${anim("opacity", "0;0;1;1;0", "0;0.6;0.65;0.95;1")}</text>
  ${txt(24, 132, "Beispielwerte", 8, "#9aa1aa")}
  <g>${move("230 140;200 27;200 27;230 140", "0;0.6;0.8;1")}${CURSOR}</g>`, "Animation: Stückliste und Angebot");
}

export interface HelpStep { id: string; title: string; text: string; why: string; important: string; svg: () => string }

export const LEVEL_STEPS: HelpStep[] = [
  { id: "plan", title: "Grundriss laden und Maßstab festlegen", text: "„Grundriss / Hallenplan einfügen“, dann zwei Punkte einer bekannten Strecke antippen und ihre Länge eingeben. Dabei entsteht automatisch Ebene 1 auf Bodenhöhe.", why: "Ohne Maßstab gibt es keine Längen – und damit keine Stückliste.", important: "Eine möglichst lange Strecke nehmen, z. B. eine ganze Wand oder die Maßkette. Je länger, desto genauer.", svg: helpScale },
  { id: "draw", title: "Leitungen und Geräte zeichnen", text: "Gerät setzen, Leitung Punkt für Punkt antippen, mit „Setzen“ abschließen. Nach jeder Leitung fragt das Menü an der Maus, was mitläuft.", why: "Begleitleitungen (zweite Leitung, Kondensat, Strom, Kabelkanal) entstehen so mit einem Klick und stehen gleich in der Stückliste.", important: "Das Menü lässt sich an der Kopfzeile mit gedrückter Maus verschieben und geht mit × weg.", svg: helpMouseMenu },
  { id: "fittings", title: "Formteile und Abgänge", text: "Beim Luftkanal über das Menü an der Maus fahren und z. B. Bogen, Abzweig, Kreuzstück, T-Stück oder Hosenstück wählen. An jedem Abgang erscheint ein Punkt mit +.", why: "Vom + aus zeichnest du den nächsten Strang direkt weiter, ohne Anschlusspunkte suchen zu müssen.", important: "T-Stück und Hosenstück beenden den Kanal an dieser Stelle. Maße der Abgänge trägst du danach ein.", svg: helpPorts },
  { id: "add", title: "Ebene hinzufügen", text: "„+ Ebene hinzufügen“ antippen (rechts oder im Ebenen-Stapel neben der Zeichnung) und die Einbauhöhe eingeben, z. B. unter der Decke.", why: "Leitungen in einer anderen Höhe bekommen ihre eigene Ebene. So bleibt jede Ebene übersichtlich, und die Höhenwechsel werden mitgezählt.", important: "Eine Ebene ist eine Einbauhöhe, kein Stockwerk. Die Höhe gibst du selbst ein – es wird nichts geschätzt.", svg: helpAddLevel },
  { id: "rename", title: "Ebene benennen (freiwillig)", text: "Neue Ebenen heißen einfach Ebene 2, Ebene 3 … Rechts unter „Name der Ebene“ kannst du jede Ebene jederzeit umbenennen, z. B. „Unter Decke“.", why: "Ein sprechender Name hilft beim Springen zwischen den Ebenen und steht so auch im Stapel und auf den PDF-Seiten.", important: "Der Name ist frei wählbar und ändert nichts an der Höhe.", svg: helpRename },
  { id: "continue", title: "Leitung auf der neuen Ebene weiterzeichnen", text: "Das Ende der Leitung aus der anderen Ebene leuchtet. Einmal antippen und einfach weiterzeichnen.", why: "Das senkrechte Stück zwischen den Ebenen entsteht automatisch und zählt zur Länge. Luftkanäle bekommen dabei zwei Bögen 90°.", important: "Es geht nach oben und nach unten. Begleitleitungen laufen automatisch mit.", svg: helpContinue },
  { id: "later", title: "Begleitleitungen später ergänzen", text: "Leitung antippen und rechts „Begleitleitungen ergänzen …“ wählen. Haken setzen, „Übernehmen“ – fertig.", why: "Kabelkanal, Kondensat, Strom oder die zweite Leitung kommen so nachträglich auf allen Ebenen des Strangs dazu, mit den senkrechten Stücken.", important: "Was schon da ist, steht als „(schon vorhanden)“ im Menü und wird nicht doppelt angelegt.", svg: helpLater },
  { id: "bom", title: "Stückliste und Angebot", text: "„Stückliste“ zeigt alle Längen, Formteile, Bögen und Konsolen. Von dort geht es mit „Angebot / Rechnung“ weiter.", why: "Alles, was du zeichnest, wird automatisch gezählt – auch senkrechte Stücke zwischen den Ebenen.", important: "Preise trägst du selbst ein. Wanddurchbrüche und Kernbohrungen stehen nicht in der Stückliste.", svg: helpBom },
  { id: "export", title: "Exportieren", text: "„Export“ antippen und PDF speichern.", why: "Ab zwei Ebenen zeigt die erste Seite eine 3D-Gesamtansicht, danach folgt je Ebene eine Seite mit allen Maßen und Hinweisen.", important: "Mit nur einer Ebene bleibt es bei der gewohnten Draufsicht.", svg: helpExport },
];
