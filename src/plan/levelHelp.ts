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

export interface HelpStep { id: string; title: string; text: string; svg: () => string }

export const LEVEL_STEPS: HelpStep[] = [
  { id: "plan", title: "Grundriss laden und Maßstab festlegen", text: "Wie gewohnt: Grundriss einfügen und an einem bekannten Maß skalieren. Dabei entsteht automatisch Ebene 1 auf Bodenhöhe.", svg: () => "" },
  { id: "draw", title: "Auf Ebene 1 zeichnen", text: "Leitungen, Kanäle und Geräte zeichnen wie bisher. Wer nur eine Ebene braucht, ist hier schon fertig.", svg: helpMouseMenu },
  { id: "add", title: "Ebene hinzufügen", text: "„+ Ebene hinzufügen“ antippen (rechts oder oben im Ebenen-Stapel) und die Einbauhöhe eingeben, z. B. die Höhe unter der Decke. Die neue Ebene liegt leicht farbig über dem Plan.", svg: helpAddLevel },
  { id: "continue", title: "Leitung auf der neuen Ebene weiterzeichnen", text: "Das Ende der Leitung aus der anderen Ebene leuchtet. Antippen und weiterzeichnen: Das senkrechte Stück entsteht automatisch und zählt zur Länge. Luftkanäle bekommen dabei zwei Bögen 90°.", svg: helpContinue },
  { id: "export", title: "Exportieren", text: "Ab zwei Ebenen ist die erste PDF-Seite eine 3D-Gesamtansicht, danach folgt je Ebene eine Seite mit allen Maßen und Hinweisen.", svg: helpExport },
];
