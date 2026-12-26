/**
 * „Schritt für Schritt“ für Mindmap & Struktur: bewegte Erklärbilder (eigene SVG-Grafik).
 * Die Texte in den Bildern sind Beispiele.
 */
import { CURSOR, anim, move, ripple, svgFrame, txt, type HelpStep } from "../guide";

const BG = "#1f2328";
const pill = (x: number, y: number, w: number, label: string, c: string, fill = "#262b32", tc = "#eef1f4", extra = "") =>
  `<g ${extra}><rect x="${x - w / 2}" y="${y - 10}" width="${w}" height="20" rx="10" fill="${fill}" stroke="${c}" stroke-width="1.8"/>${txt(x, y + 3.5, label, 9, tc, 600, 'text-anchor="middle"')}</g>`;
const rootPill = (x: number, y: number, w: number, label: string) =>
  `<rect x="${x - w / 2}" y="${y - 13}" width="${w}" height="26" rx="13" fill="#f57c00"/>${txt(x, y + 4, label, 10.5, "#fff", 700, 'text-anchor="middle"')}`;
const key = (x: number, y: number, label: string, at: number) =>
  `<g opacity="0">${anim("opacity", "0;0;1;1;0;0", `0;${at - 0.02};${at};${at + 0.12};${at + 0.16};1`)}<rect x="${x}" y="${y}" width="34" height="18" rx="4" fill="#3a414a" stroke="#9aa3ae"/>${txt(x + 17, y + 12.5, label, 9, "#fff", 700, 'text-anchor="middle"')}</g>`;
const appear = (at: number, body: string, end = 0.95) => `<g opacity="0">${anim("opacity", `0;0;1;1;0`, `0;${at};${Math.min(at + 0.05, end - 0.01)};${end};1`)}${body}</g>`;
const curve = (x1: number, y1: number, x2: number, y2: number, c: string, w = 2.5) => `<path d="M${x1} ${y1} C${(x1 + x2) / 2} ${y1} ${(x1 + x2) / 2} ${y2} ${x2} ${y2}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;

function helpName(): string {
  return svgFrame(`
  <rect x="80" y="62" width="100" height="26" rx="13" fill="#f57c00"/>
  ${appear(0.0, txt(130, 79, "Hauptthema", 10.5, "#fff", 700, 'text-anchor="middle"'), 0.3)}
  ${appear(0.34, `<rect x="84" y="65" width="92" height="20" rx="4" fill="#fff"/><rect x="${92}" y="68" width="1.5" height="14" fill="#111">${anim("opacity", "1;0;1", "0;0.5;1", 'dur="0.8s"')}</rect>`, 0.62)}
  ${appear(0.42, txt(130, 79, "Klimaanlage", 10.5, "#111", 700, 'text-anchor="middle"'), 0.62)}
  ${appear(0.64, txt(130, 79, "Klimaanlage", 10.5, "#fff", 700, 'text-anchor="middle"'))}
  ${key(150, 104, "F2", 0.3)}
  ${ripple(130, 75, 0.26)}${ripple(130, 75, 0.3)}
  <g>${move("230 140;130 75;130 75;230 140", "0;0.22;0.5;1")}${CURSOR}</g>
  ${txt(10, 145, "Doppelklick oder F2 – oder einfach lostippen", 8, "#8d96a1")}`, "Animation: Hauptthema anklicken und umbenennen", BG);
}

function helpPerson(): string {
  const who = (y: number, a: string, name: string, c: string, on = "") => `<rect x="150" y="${y}" width="98" height="21" rx="6" fill="#262b32" stroke="#3a4048"/>${on}<circle cx="162" cy="${y + 10.5}" r="7" fill="${c}"/>${txt(162, y + 13.3, a, 7, "#fff", 700, 'text-anchor="middle"')}${txt(175, y + 14, name, 8.5, "#eef1f4", 600)}`;
  const on = (y: number) => appear(0.42, `<rect x="150" y="${y}" width="98" height="21" rx="6" fill="#3a2a17" stroke="#f57c00" stroke-width="1.6"/>`);
  return svgFrame(`
  ${curve(48, 78, 76, 50, "#4aa3ff")}${curve(48, 78, 76, 106, "#ffa630")}${rootPill(36, 78, 46, "Umbau")}${pill(100, 50, 56, "Rohre", "#4aa3ff")}${pill(100, 106, 56, "Gerät", "#ffa630")}
  <rect x="69" y="37" width="62" height="26" rx="13" fill="none" stroke="#5aa6ff" stroke-width="1.8"/>
  ${appear(0.2, `<rect x="142" y="14" width="114" height="104" rx="9" fill="#20242a" stroke="#4a515b"/>${txt(150, 30, "Wer macht das?", 9, "#fff", 700)}${who(38, "JO", "Jonas", "#1b6a3a", on(38))}${who(63, "MI", "Mia", "#8a4fbf")}${txt(150, 100, "Fertig bis", 8, "#a7b0ba", 600)}<rect x="196" y="91" width="52" height="15" rx="4" fill="#1a1d21" stroke="#4a515b"/>${appear(0.6, txt(202, 101.5, "12.01.", 8, "#eef1f4", 600), 0.9)}`)}
  ${appear(0.48, `<circle cx="126" cy="60" r="8" fill="#1b6a3a" stroke="#1f2328" stroke-width="2"/>${txt(126, 62.8, "JO", 7, "#fff", 700, 'text-anchor="middle"')}`)}
  ${ripple(100, 50, 0.14)}${ripple(180, 48, 0.4)}
  <g>${move("60 140;100 52;100 52;180 50;180 50;60 140", "0;0.12;0.22;0.38;0.6;1")}${CURSOR}</g>
  ${txt(10, 145, "Thema markieren, „Person“, Namen antippen", 8, "#8d96a1")}`, "Animation: Thema markieren und einer Person zuweisen, ihr Zeichen erscheint am Thema", BG);
}
function helpTeam(): string {
  const row = (y: number, a: string, c: string) => `<path d="M10 ${y + 32}H250" stroke="#3a4048"/><circle cx="24" cy="${y + 16}" r="9" fill="${c}"/>${txt(24, y + 19, a, 7.5, "#fff", 700, 'text-anchor="middle"')}`;
  const bar = (at: number, x: number, y: number, w: number, label: string, c: string) => appear(at, `<rect x="${x}" y="${y}" width="${w}" height="13" rx="4" fill="${c}" fill-opacity=".35" stroke="${c}"/>${txt(x + 5, y + 9.6, label, 7.5, "#eef1f4", 600)}`);
  return svgFrame(`
  <rect x="10" y="12" width="240" height="114" rx="9" fill="#20242a" stroke="#3a4048"/>${["Mo", "Di", "Mi", "Do", "Fr"].map((t, i) => txt(66 + i * 40, 25, t, 8, "#a7b0ba", 600, 'text-anchor="middle"') + `<path d="M${46 + i * 40} 30V126" stroke="#2c3138"/>`).join("")}
  ${row(30, "MA", "#0b7fab")}${row(62, "JO", "#1b6a3a")}<circle cx="24" cy="110" r="9" fill="#8a4fbf"/>${txt(24, 113, "MI", 7.5, "#fff", 700, 'text-anchor="middle"')}
  ${bar(0.1, 48, 33, 74, "Angebot", "#4aa3ff")}${bar(0.18, 128, 47, 36, "10:00", "#7cb8ff")}${bar(0.26, 88, 65, 116, "Rohre legen", "#ffa630")}${bar(0.34, 48, 79, 36, "08:00", "#7cb8ff")}${bar(0.42, 48, 104, 156, "Material bestellen", "#5cc46a")}
  ${appear(0.62, `<rect x="11" y="95" width="238" height="30" fill="#20242a"/><circle cx="24" cy="110" r="7" fill="#66717d"/>${txt(38, 113, "Mia ausgeblendet", 8, "#8d96a1", 500)}`)}${ripple(24, 110, 0.6)}
  ${txt(10, 145, "Alle auf einen Blick, einzelne ausblenden", 8, "#8d96a1")}`, "Animation: Tafel mit Aufgaben und Terminen vom Team, eine Person wird ausgeblendet", BG);
}

function helpAccount(): string {
  const map = (x: number, y: number) => `${curve(x, y, x + 26, y - 14, "#4aa3ff")}${curve(x, y, x + 26, y + 14, "#ffa630")}${rootPill(x, y, 34, "Umbau")}${pill(x + 40, y - 14, 30, "Bad", "#4aa3ff")}`;
  const cloud = `<path d="M118 62h26a9 9 0 0 0 1.4-17.9A14 14 0 0 0 119 41.6 10.3 10.3 0 0 0 118 62z" fill="#1d4f31" stroke="#43c46a" stroke-width="1.6"/>`;
  const dot = (a: string, b: string, t: string) => `<circle r="4" fill="#8fe0a5" opacity="0">${anim("opacity", "0;0;1;1;0;0", t)}${move(`${a};${a};${a};${b};${b};${b}`, t)}</circle>`;
  return svgFrame(`
  <rect x="10" y="38" width="86" height="66" rx="5" fill="#262b32" stroke="#5b646f"/><path d="M38 112h30" stroke="#5b646f" stroke-width="3"/>${map(36, 72)}${txt(53, 126, "PC im Büro", 8, "#8d96a1", 400, 'text-anchor="middle"')}
  <rect x="178" y="26" width="72" height="90" rx="9" fill="#262b32" stroke="#5b646f"/>${appear(0.62, map(200, 72))}${txt(214, 126, "Handy", 8, "#8d96a1", 400, 'text-anchor="middle"')}
  ${cloud}${txt(131, 78, "Konto", 8, "#8fe0a5", 700, 'text-anchor="middle"')}
  ${appear(0.22, pill(76, 86, 34, "Küche", "#ffa630"))}${appear(0.62, pill(240, 86, 34, "Küche", "#ffa630"))}
  ${dot("84 70", "122 54", "0;0.3;0.34;0.44;0.47;1")}${dot("142 54", "184 70", "0;0.46;0.5;0.6;0.63;1")}
  ${txt(10, 145, "Hier ändern, überall sehen", 8, "#8d96a1")}`, "Animation: Eine Änderung am PC erscheint über das Konto auch am Handy", BG);
}

function helpGuest(): string {
  const tag = (x: number, y: number, w: number, label: string, c: string, bg: string) => `<rect x="${x}" y="${y}" width="${w}" height="10" rx="5" fill="${bg}" stroke="${c}"/>${txt(x + w / 2, y + 7.3, label, 6.5, "#fff", 600, 'text-anchor="middle"')}`;
  return svgFrame(`
  ${txt(62, 14, "Deine Mindmap", 8, "#8d96a1", 400, 'text-anchor="middle"')}${txt(212, 14, "Gast", 8, "#8d96a1", 400, 'text-anchor="middle"')}
  <path d="M136 8V138" stroke="#3a414a" stroke-dasharray="3 3"/>
  ${curve(52, 75, 88, 42, "#4aa3ff")}${curve(52, 75, 88, 100, "#ffa630")}
  ${rootPill(34, 75, 50, "Umbau")}${pill(100, 42, 48, "Kosten", "#4aa3ff")}${pill(100, 100, 48, "Farben", "#ffa630")}
  ${appear(0.2, tag(72, 82, 56, "Für Gast offen", "#5cc46a", "#1f4a2c"))}
  ${appear(0.32, rootPill(176, 75, 52, "Farben"))}
  ${appear(0.52, `${curve(202, 75, 218, 75, "#4aa3ff")}${pill(238, 75, 42, "Blau?", "#4aa3ff")}`)}
  ${appear(0.64, `${curve(100, 110, 100, 122, "#ffa630")}${pill(100, 130, 42, "Blau?", "#ffa630")}${tag(78, 113, 44, "Gast: Anna", "#7cb8ff", "#20304a")}`)}
  ${ripple(100, 100, 0.14)}
  <g>${move("30 140;104 104;104 104;30 140", "0;0.14;0.24;0.4")}${CURSOR}</g>`, "Animation: Ast freigeben, der Gast sieht nur diesen Ast und schreibt einen Punkt dazu", BG);
}

function helpBranches(): string {
  return svgFrame(`
  ${rootPill(70, 75, 90, "Klimaanlage")}
  ${appear(0.15, curve(115, 75, 160, 40, "#4aa3ff") + pill(195, 40, 70, "Planung", "#4aa3ff"))}
  ${appear(0.38, curve(115, 75, 160, 75, "#ffa630") + pill(195, 75, 70, "Montage", "#ffa630"))}
  ${appear(0.6, curve(115, 75, 160, 110, "#5cc46a") + pill(195, 110, 70, "Übergabe", "#5cc46a"))}
  ${key(8, 8, "Tab", 0.12)}${key(46, 8, "Enter", 0.35)}${key(84, 8, "Enter", 0.57)}
  ${txt(130, 145, "Tab = Unterthema · Enter = Nachbar", 8.5, "#8d96a1", 400, 'text-anchor="middle"')}`, "Animation: mit Tab und Enter Äste anlegen", BG);
}

function helpMove(): string {
  return svgFrame(`
  ${rootPill(55, 75, 80, "Projekt")}
  ${curve(95, 75, 125, 40, "#4aa3ff")}${pill(160, 40, 64, "Planung", "#4aa3ff")}
  ${curve(95, 75, 125, 110, "#ffa630")}${pill(160, 110, 64, "Montage", "#ffa630")}
  ${appear(0.0, curve(192, 110, 205, 128, "#ffa630", 1.6), 0.25)}
  <g>${move("0 0;0 0;-15 -78;-15 -78;0 0", "0;0.25;0.55;0.95;1")}
    <g>${txt(207, 131, "Kosten", 9, "#eef1f4", 500)}<path d="M206 134 H238" stroke="#ffa630" stroke-width="2"/></g>
  </g>
  ${appear(0.55, `<rect x="126" y="28" width="68" height="24" rx="12" fill="none" stroke="#5aa6ff" stroke-width="2" stroke-dasharray="4 3"/>`, 0.62)}
  ${appear(0.62, curve(192, 40, 205, 50, "#4aa3ff", 1.6) + `<path d="M192 56 H224" stroke="#4aa3ff" stroke-width="2"/>`)}
  <g>${move("230 145;220 132;220 132;205 54;205 54;230 145", "0;0.2;0.25;0.55;0.9;1")}${CURSOR}</g>
  ${txt(10, 145, "Thema auf ein anderes ziehen", 8, "#8d96a1")}`, "Animation: Thema per Ziehen umhängen", BG);
}

function helpViews(): string {
  // vier Ansichten nacheinander
  const seg = (i: number, body: string) => `<g opacity="0">${anim("opacity", ["0", "0", "1", "1", "0", "0"].join(";"), `0;${i * 0.25};${i * 0.25 + 0.03};${i * 0.25 + 0.22};${i * 0.25 + 0.25};1`)}${body}</g>`;
  const mm = `${rootPill(130, 78, 70, "Thema")}${curve(165, 78, 195, 50, "#4aa3ff")}${curve(165, 78, 195, 106, "#ffa630")}${curve(95, 78, 65, 50, "#5cc46a")}${curve(95, 78, 65, 106, "#b065e0")}
    ${pill(215, 50, 40, "A", "#4aa3ff")}${pill(215, 106, 40, "B", "#ffa630")}${pill(45, 50, 40, "C", "#5cc46a")}${pill(45, 106, 40, "D", "#b065e0")}${txt(130, 24, "Mindmap", 11, "#ffb066", 700, 'text-anchor="middle"')}`;
  const tree = `${rootPill(130, 46, 70, "Projekt")}<path d="M130 59 V72 M55 72 H205 M55 72 V82 M130 72 V82 M205 72 V82" stroke="#8a94a0" stroke-width="1.6" fill="none"/>
    ${["1 Plan", "2 Bau", "3 Ende"].map((s, i) => `<rect x="${25 + i * 75}" y="82" width="60" height="20" rx="5" fill="#2b3a4a" stroke="${["#4aa3ff", "#ffa630", "#5cc46a"][i]}" stroke-width="1.6"/>${txt(55 + i * 75, 95.5, s, 8.5, "#fff", 600, 'text-anchor="middle"')}<rect x="${35 + i * 75}" y="110" width="48" height="14" rx="4" fill="#262b32" stroke="#3a4048"/>`).join("")}
    ${txt(130, 24, "Strukturplan", 11, "#ffb066", 700, 'text-anchor="middle"')}`;
  const road = `${[0, 1, 2].map((i) => `<rect x="14" y="${44 + i * 30}" width="232" height="26" fill="${i % 2 ? "#23282e" : "#20242a"}"/><rect x="14" y="${44 + i * 30}" width="3" height="26" fill="${["#4aa3ff", "#ffa630", "#5cc46a"][i]}"/>`).join("")}
    <rect x="70" y="50" width="0" height="14" rx="5" fill="#4aa3ff">${anim("width", "0;0;70;70;0", "0;0.52;0.62;0.97;1")}</rect>
    <rect x="130" y="80" width="0" height="14" rx="5" fill="#ffa630">${anim("width", "0;0;80;80;0", "0;0.56;0.66;0.97;1")}</rect>
    <path d="M222 101 l7 6 -7 6 -7 -6z" fill="#5cc46a"/><path d="M150 38 V130" stroke="#f57c00" stroke-dasharray="3 3"/>${txt(130, 24, "Roadmap", 11, "#ffb066", 700, 'text-anchor="middle"')}`;
  const fish = `<path d="M30 85 H190" stroke="#c9d1da" stroke-width="4"/><rect x="190" y="68" width="56" height="34" rx="10" fill="#f57c00"/>${txt(218, 89, "Wirkung", 8.5, "#fff", 700, 'text-anchor="middle"')}
    ${[0, 1].map((k) => [-1, 1].map((d) => `<path d="M${165 - k * 70} 85 L${140 - k * 70} ${85 + d * 40}" stroke="${["#4aa3ff", "#ffa630", "#5cc46a", "#b065e0"][k * 2 + (d + 1) / 2]}" stroke-width="2.5"/><rect x="${118 - k * 70}" y="${d < 0 ? 33 : 125}" width="44" height="14" rx="7" fill="#262b32" stroke="${["#4aa3ff", "#ffa630", "#5cc46a", "#b065e0"][k * 2 + (d + 1) / 2]}"/>`).join("")).join("")}
    ${txt(130, 24, "Fischgräte", 11, "#ffb066", 700, 'text-anchor="middle"')}`;
  return svgFrame(seg(0, mm) + seg(1, tree) + seg(2, road) + seg(3, fish) + txt(10, 145, "Dieselben Themen – vier Ansichten", 8, "#8d96a1"), "Animation: Mindmap, Strukturplan, Roadmap und Fischgräte", BG);
}

function helpTasks(): string {
  return svgFrame(`
  <rect x="12" y="14" width="110" height="122" rx="8" fill="#262a30" stroke="#3a4048"/>
  ${txt(20, 30, "Als Aufgabe", 8.5, "#9aa3ae", 600)}
  <rect x="20" y="36" width="94" height="16" rx="4" fill="#1f2328" stroke="#4a515b"/>${appear(0.1, txt(25, 47.5, "in Arbeit", 8.5, "#ffb066", 600))}
  ${txt(20, 66, "Beginn / Ende", 8.5, "#9aa3ae", 600)}
  <rect x="20" y="71" width="44" height="16" rx="4" fill="#1f2328" stroke="#4a515b"/><rect x="70" y="71" width="44" height="16" rx="4" fill="#1f2328" stroke="#4a515b"/>
  ${appear(0.3, txt(24, 82.5, "02.03.", 8, "#eef1f4"))}${appear(0.42, txt(74, 82.5, "20.03.", 8, "#eef1f4"))}
  ${txt(20, 101, "Verantwortlich", 8.5, "#9aa3ae", 600)}<rect x="20" y="106" width="94" height="16" rx="4" fill="#1f2328" stroke="#4a515b"/>${appear(0.5, txt(25, 117.5, "Name", 8, "#eef1f4"))}
  <rect x="134" y="14" width="114" height="122" rx="8" fill="#20242a"/>
  <path d="M150 22 V128 M190 22 V128 M230 22 V128" stroke="#2c3138"/>
  ${appear(0.55, `<rect x="150" y="50" width="70" height="18" rx="6" fill="#ffa630"/><g transform="translate(153 52)"><rect width="14" height="14" rx="4" fill="#f57c00"/><path d="M5 3.6 10.4 7 5 10.4Z" fill="#fff"/></g>${txt(170, 62.5, "Montage", 8.5, "#fff", 700)}`)}
  ${appear(0.7, `<path d="M212 90 l9 9 -9 9 -9 -9z" fill="#5cc46a"/>${txt(160, 120, "Meilenstein", 8.5, "#9aa3ae")}`)}
  ${txt(10, 146, "Termine nur, wenn du sie einträgst – sonst bleibt es offen", 8, "#8d96a1")}`, "Animation: Thema als Aufgabe mit Terminen, erscheint in der Roadmap", BG);
}

function helpExport(): string {
  const file = (x: number, label: string, c: string, at: number) => appear(at, `<g><path d="M${x} 50 h30 l10 10 v40 h-40z" fill="#2f343b" stroke="${c}" stroke-width="1.6"/><rect x="${x + 4}" y="84" width="32" height="12" rx="3" fill="${c}"/>${txt(x + 20, 93, label, 8, "#fff", 700, 'text-anchor="middle"')}</g>`);
  return svgFrame(`
  <rect x="96" y="10" width="68" height="22" rx="6" fill="#b3261e"/>${txt(130, 25, "Export", 10, "#fff", 700, 'text-anchor="middle"')}
  ${ripple(130, 21, 0.18, "#fff")}
  ${file(20, "PDF", "#e5534b", 0.25)}${file(68, "PNG", "#4aa3ff", 0.33)}${file(116, "SVG", "#b065e0", 0.41)}${file(164, "TXT", "#9aa3ae", 0.49)}${file(212, "CSV", "#5cc46a", 0.57)}
  <g>${move("230 140;130 21;130 21;230 140", "0;0.15;0.3;1")}${CURSOR}</g>
  ${txt(130, 125, "Bild, PDF, Gliederung oder Aufgabenliste", 8.5, "#8d96a1", 400, 'text-anchor="middle"')}`, "Animation: Export als PDF, Bild, Gliederung oder Aufgabenliste", BG);
}

function helpLive(): string {
  // links PC, rechts Handy: auf dem Handy entsteht ein Thema – es erscheint gleich auch am PC; dann eine Chat-Nachricht
  const screen = (x: number, y: number, w: number, hh: number) => `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="6" fill="#262b32" stroke="#5a6470" stroke-width="1.5"/>`;
  return svgFrame(`
  ${screen(8, 14, 150, 104)}<rect x="68" y="118" width="30" height="8" fill="#5a6470"/>
  ${screen(186, 10, 66, 118)}
  ${txt(83, 10, "PC (Besitzer)", 7.5, "#8d96a1", 400, 'text-anchor="middle"')}${txt(219, 140, "Handy (Kollege)", 7.5, "#8d96a1", 400, 'text-anchor="middle"')}
  ${rootPill(60, 62, 70, "Kühlraum")}${curve(95, 62, 112, 42, "#4aa3ff", 1.8)}${pill(132, 42, 40, "Plan", "#4aa3ff")}
  ${rootPill(219, 46, 56, "Kühlraum")}${curve(219, 59, 219, 74, "#4aa3ff", 1.6)}${pill(219, 82, 46, "Plan", "#4aa3ff")}
  ${appear(0.18, curve(219, 92, 219, 102, "#ffa630", 1.6) + pill(219, 110, 54, "Montage", "#ffa630"))}
  ${appear(0.38, curve(95, 62, 112, 84, "#ffa630", 1.8) + pill(134, 84, 44, "Montage", "#ffa630") + `<rect x="111" y="73" width="46" height="22" rx="11" fill="none" stroke="#43c46a" stroke-width="1.6"/>`)}
  ${appear(0.6, `<rect x="16" y="92" width="82" height="20" rx="6" fill="#1f4a6e"/>${txt(22, 105, "Kollege: Ich mach das!", 7.5, "#eef1f4")}`)}
  <circle cx="20" cy="24" r="3.5" fill="#43c46a">${anim("opacity", "1;0.3;1", "0;0.5;1", 'dur="1.4s"')}</circle>${txt(28, 27, "Live · 2 von 3", 8, "#8fe0a5", 700)}
  ${ripple(219, 110, 0.14)}`, "Animation: auf dem Handy angelegt – erscheint sofort auch am PC, dazu eine Chat-Nachricht", BG);
}

export const STEPS_SM: HelpStep[] = [
  { id: "name", title: "Hauptthema benennen", text: "Klicke das orange Hauptthema doppelt an (oder drücke F2) und schreibe, worum es geht. Du kannst auch einfach lostippen, wenn ein Thema markiert ist.", why: "Das Hauptthema ist der Kopf von allem – in der Mindmap die Mitte, in der Fischgräte die Wirkung.", important: "Enter übernimmt den Text, Esc bricht ab.", svg: helpName },
  { id: "branches", title: "Äste anlegen", text: "Tab legt ein Unterthema an, Enter ein Nachbarthema. Oder du nutzt die Knöpfe am markierten Thema. Eine ganze Liste aus Word oder E-Mail fügst du mit „Liste einfügen“ (oder Strg+V) ein.", why: "Mit der Tastatur bist du so schnell, wie du denkst.", important: "Jeder Hauptast bekommt automatisch eine eigene Farbe. Die Anordnung macht das Programm.", svg: helpBranches },
  { id: "move", title: "Umhängen und ordnen", text: "Ziehe ein Thema auf ein anderes, dann hängt es dort darunter. Mit Alt+↑/↓ änderst du die Reihenfolge, Leertaste klappt einen Ast ein oder aus.", why: "Gedanken ordnen sich beim Arbeiten – nichts muss gleich am richtigen Platz stehen.", important: "Ein Thema kann nicht in seinen eigenen Ast gezogen werden.", svg: helpMove },
  { id: "view", title: "Ansicht wählen", text: "Oben unter „Darstellung“ schaltest du zwischen Mindmap, Strukturplan, Roadmap und Fischgräte um. Die Themen gleiten an ihren neuen Platz.", why: "Für Ideen passt die Mindmap, für Projekte der Strukturplan, für Termine die Roadmap und für Fehlersuche die Fischgräte.", important: "Es bleibt eine Datei – Änderungen in einer Ansicht gelten in allen.", svg: helpViews },
  { id: "tasks", title: "Aufgaben und Termine", text: "Rechts unter „Als Aufgabe“ gibst du Status, Beginn, Ende und Verantwortliche ein. In der Roadmap wird daraus ein Balken, mit nur einem Datum ein Meilenstein.", why: "So wird aus der Sammlung ein Plan, den alle verstehen.", important: "Was du nicht einträgst, bleibt leer und erscheint als „ohne Termin“. Es wird nichts erfunden.", svg: helpTasks },
  { id: "live", title: "Gemeinsam bearbeiten", text: "„Gemeinsam“ legt einen Raum an. Du bekommst zwei Links: einen zum Mitarbeiten und einen nur zum Ansehen. 2 bis 15 Personen sind gleichzeitig drin (voreingestellt 3) – mit Chat und Sprechen. Du legst als Besitzer die Spielregeln fest.", why: "Alle sehen sofort denselben Stand – kein Hin- und Herschicken von Dateien.", important: "Der Raum liegt verschlüsselt auf dem bkbCAD-X-Server (Cloudflare), der Schlüssel steht im Link. Nur bei Missbrauch greift der Betreiber sichtbar ein. Deine eigene Mindmap bleibt unberührt; nach „Verlassen“ ist sie wieder da.", svg: helpLive },
  { id: "guest", title: "Einen Ast für Gäste freigeben", text: "Ast markieren, „Für Gast freigeben“ drücken und den Gast-Link schicken. Bis zu 3 Gäste sind zusätzlich zu den Personen im Raum dabei.", why: "So holst du dir Rückmeldung zu einem Thema, ohne die ganze Mindmap zu zeigen.", important: "Der Gast sieht den Ast mit allem darunter, auch Notizen. Er legt eigene Punkte an und löscht nur seine eigenen. Sie kommen in deine Mindmap, solange du sie offen hast, sonst beim nächsten Öffnen.", svg: helpGuest },
  { id: "konto", title: "Im Konto speichern", text: "„Im Konto“ legt die Mindmap in dein Konto bei „Mein Betrieb“. Danach wird jede Änderung von selbst gesichert und ist nach wenigen Sekunden am Handy, am PC und in der App.", why: "Du fängst im Büro an und machst auf der Baustelle weiter.", important: "Dein Team sieht eine Mindmap erst, wenn du „Fürs Team“ antippst. Ohne deine Zustimmung bleibt alles auf dem Gerät.", svg: helpAccount },
  { id: "person", title: "Aufgaben verteilen", text: "Thema markieren und „Person“ drücken (oder F4). Tippe an, wer es macht, und trag bei Bedarf den Termin ein. Das Thema wird damit zur Aufgabe und bekommt unten rechts das Zeichen der Person.", why: "So weiß jeder, was er zu tun hat, und nichts bleibt liegen.", important: "Mit „Mein Betrieb“ stehen hier die Leute aus deinem Team. Liegt die Mindmap im Konto, sehen sie ihre Aufgabe gleich in der App.", svg: helpPerson },
  { id: "team", title: "Wer macht was", text: "Die Tafel zeigt Aufgaben aus euren Mindmaps und die Termine vom ganzen Team. Oben wechselst du zwischen „Team“ und „Roadmap“. Ziehe eine Aufgabe mit der Maus auf einen anderen Tag oder zu einer anderen Person. Tippst du sie an, hakst du sie ab oder änderst Person und Termin.", why: "Du siehst auf einen Blick, wer Luft hat, und die Mindmap zieht von selbst mit.", important: "Mit dem Auge blendest du jemanden aus, mit dem Pfeil machst du ihn klein. Das gilt nur für dich. Wo jemand ist, kommt aus dem Kalender, nicht vom Handy.", svg: helpTeam },
  { id: "export", title: "Exportieren", text: "„Export“ speichert die aktuelle Ansicht als PDF, PNG oder SVG, die Gliederung als Text oder die Aufgaben als CSV für Excel.", why: "Zum Ausdrucken, Weiterschicken oder fürs Angebot.", important: "Mit „Speichern“ legst du die Datei auf deinem Gerät ab – sie wird nirgendwohin gesendet.", svg: helpExport },
];
