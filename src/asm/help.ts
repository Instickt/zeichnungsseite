/** „Schritt für Schritt“ für den Baugruppen-Bereich (eigene SVG-Animationen, Zahlen darin sind Beispiele). */
import { CURSOR, anim, move, ripple, svgFrame, txt, type HelpStep } from "../guide";

const BG = "#1f242b";
const plate = (x: number, y: number, w: number, hgt: number, c = "#8b97a4", extra = "") => `<g ${extra}><path d="M${x} ${y} l${w} 0 l18 -12 l-${w} 0 Z" fill="${c}" opacity=".9"/><rect x="${x}" y="${y}" width="${w}" height="${hgt}" fill="${c}" opacity=".7"/><path d="M${x + w} ${y} l18 -12 l0 ${hgt} l-18 12 Z" fill="${c}" opacity=".5"/></g>`;
const cur = (vals: string, kt: string) => `<g>${move(vals, kt)}${CURSOR}</g>`;

function sLoad(): string {
  return svgFrame(`
    <rect x="18" y="22" width="70" height="88" rx="8" fill="#2a3038" stroke="#4a525c" stroke-dasharray="4 3"/>
    ${txt(30, 60, "STEP", 14, "#ffb066", 700)}${txt(28, 78, ".step / .stp", 9, "#9aa3ae")}
    <g opacity="0">${anim("opacity", "0;0;1;1", "0;.35;.45;1")}${plate(120, 70, 90, 16)}${txt(128, 112, "Teil 1 – fixiert", 9, "#d7dde4")}
      <g transform="translate(205 52)"><circle r="9" fill="#f57c00"/><path d="M-3 -4 h6 v3 l2 2 h-10 l2 -2 Z M0 1 v6" stroke="#fff" stroke-width="1.6" fill="none"/></g></g>
    ${cur("40 60;40 60;150 70;150 70", "0;.15;.35;1")}`, "STEP-Dateien laden", BG);
}
function sFixed(): string {
  return svgFrame(`
    ${plate(40, 92, 120, 18)}
    <g transform="translate(150 70)"><circle r="10" fill="#f57c00"/><path d="M-3.5 -5 h7 v3.5 l2.5 2.5 h-12 l2.5 -2.5 Z M0 1 v7" stroke="#fff" stroke-width="1.7" fill="none"/></g>
    <g>${move("0 0;0 0;14 -30;14 -30;0 0", "0;.3;.5;.8;1")}${plate(70, 50, 60, 14, "#5b8def")}</g>
    ${txt(170, 112, "bleibt stehen", 9, "#ffb066", 600)}${txt(150, 40, "alles andere", 9, "#9fc0ff")}${txt(150, 51, "richtet sich danach", 9, "#9fc0ff")}`, "Erstes Teil ist fixiert", BG);
}
function sMate(): string {
  return svgFrame(`
    ${plate(30, 100, 130, 16)}
    <path d="M30 100 l130 0 l18 -12 l-130 0 Z" fill="#f57c00" opacity="0">${anim("opacity", "0;0;.75;.75;.75;0", "0;.18;.22;.7;.9;1")}</path>
    <g>${move("70 -40;70 -40;70 -40;40 3;40 3", "0;.4;.55;.75;1")}
      ${plate(0, 40, 70, 14, "#5b8def")}
      <path d="M0 54 l70 0 l18 -12 l-70 0 Z" fill="#5b8def" opacity="0">${anim("opacity", "0;0;.95;.95;0", "0;.38;.42;.9;1")}<animate attributeName="fill" values="#5b8def;#5b8def;#9fc0ff;#9fc0ff" keyTimes="0;.38;.42;1" dur="7s" repeatCount="indefinite"/></path></g>
    ${ripple(100, 95, 0.2)}${ripple(120, 52, 0.4, "#5aa6ff")}
    ${cur("100 95;100 95;100 95;120 52;120 52;200 20", "0;.15;.2;.38;.5;1")}
    <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;.55;.6;.92;1")}<rect x="160" y="16" width="88" height="22" rx="11" fill="#2d4a6b" stroke="#5aa6ff"/>${txt(170, 31, "Fläche auf Fläche", 9, "#fff", 600)}</g>`, "Abhängigkeit vergeben", BG);
}
function sMove(): string {
  return svgFrame(`
    ${plate(30, 100, 150, 16)}
    <g>${move("0 0;0 0;60 0;60 0;0 0", "0;.2;.55;.75;1")}${plate(50, 76, 50, 24, "#5b8def")}</g>
    <path d="M70 60 h60" stroke="#ffb066" stroke-width="2" marker-end="url(#ah)" stroke-dasharray="4 3"/>
    <defs><marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="#ffb066"/></marker></defs>
    ${cur("80 86;80 86;140 86;140 86;80 86", "0;.2;.55;.75;1")}
    ${txt(150, 40, "gleitet nur dort,", 9, "#d7dde4")}${txt(150, 51, "wo es noch frei ist", 9, "#d7dde4")}`, "Teile bewegen und drehen", BG);
}
function sMeasure(): string {
  const hole = (x: number, y: number, at: number, c: string) => `<ellipse cx="${x}" cy="${y}" rx="8" ry="4" fill="#2a3038" stroke="#15181c"/><ellipse cx="${x}" cy="${y}" rx="8" ry="4" fill="${c}" opacity="0">${anim("opacity", "0;0;.95;.95;0", `0;${at};${at + 0.03};.92;1`)}</ellipse>`;
  return svgFrame(`
    ${plate(30, 92, 180, 18)}
    ${hole(62, 86, 0.2, "#f57c00")}${hole(172, 86, 0.42, "#5aa6ff")}
    ${ripple(62, 86, 0.2)}${ripple(172, 86, 0.42, "#5aa6ff")}
    <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;.5;.55;.92;1")}<path d="M62 86 L172 86" stroke="#ffd54a" stroke-width="2.5"/><circle cx="62" cy="86" r="2.5" fill="#ffd54a"/><circle cx="172" cy="86" r="2.5" fill="#ffd54a"/>
      <rect x="92" y="62" width="50" height="17" rx="5" fill="#ffd54a"/>${txt(99, 74, "120 mm", 10, "#1d1f23", 700)}</g>
    ${cur("120 40;62 86;62 86;172 86;172 86;220 40", "0;.18;.24;.4;.5;1")}
    <g opacity="0">${anim("opacity", "0;0;1;1;0", "0;.55;.6;.92;1")}${txt(30, 30, "Achsabstand 120 mm", 9, "#ffd54a", 600)}${txt(30, 42, "Ø 9 mm · Winkel · Abstand", 9, "#d7dde4")}</g>`, "Messen", BG);
}
function sScrews(): string {
  const screw = (x: number, at: number) => `<g opacity="0">${anim("opacity", `0;0;1;1`, `0;${at};${at + 0.05};1`)}${move(`0 -40;0 -40;0 0;0 0`, `0;${at};${at + 0.12};1`)}<rect x="${x - 9}" y="52" width="18" height="10" rx="2" fill="#c9ced4"/><rect x="${x - 4}" y="62" width="8" height="42" fill="#aeb5bd"/></g>`;
  return svgFrame(`
    ${plate(30, 70, 170, 14)}${plate(30, 88, 170, 14, "#5b8def")}
    ${[70, 160].map((x) => `<rect x="${x - 4}" y="70" width="8" height="32" fill="#14171b"/>`).join("")}
    ${[70, 160].map((x, i) => `<circle cx="${x}" cy="86" r="14" fill="none" stroke="#7ee2a0" stroke-width="2" opacity="0">${anim("opacity", "0;0;1;0;0", `0;${0.08 + i * 0.05};${0.18 + i * 0.05};.35;1`)}</circle>`).join("")}
    ${screw(70, 0.45)}${screw(160, 0.55)}
    ${txt(20, 26, "Bohrungen erkannt → M8 × 35 mit Scheiben und Mutter", 9, "#7ee2a0", 600)}`, "Schrauben automatisch setzen", BG);
}
function sError(): string {
  return svgFrame(`
    ${plate(30, 104, 170, 14)}
    ${[60, 120].map((x) => `<ellipse cx="${x}" cy="98" rx="7" ry="3" fill="#14171b"/>`).join("")}
    ${plate(50, 70, 110, 12, "#5b8def")}
    ${[60, 100].map((x) => `<ellipse cx="${x}" cy="64" rx="7" ry="3" fill="#14171b"/>`).join("")}
    <path d="M100 66 L120 96" stroke="#ff5b4f" stroke-width="2.4" stroke-dasharray="4 3">${anim("opacity", "0;0;1;1", "0;.2;.3;1")}</path>
    <g opacity="0">${anim("opacity", "0;0;1;1", "0;.35;.45;1")}<rect x="14" y="14" width="232" height="34" rx="8" fill="#3a1d1b" stroke="#ff5b4f"/>${txt(22, 29, "Mittellinie geht nicht:", 9, "#ffb3ad", 700)}${txt(22, 41, "Lochabstand 60 mm an Platte, 40 mm an Lasche", 9, "#ffd7d4")}</g>`, "Fehler verstehen", BG);
}
function sOut(): string {
  return svgFrame(`
    <rect x="20" y="20" width="110" height="110" rx="8" fill="#2a3038" stroke="#4a525c"/>
    ${txt(30, 40, "Stückliste", 10, "#ffb066", 700)}
    ${["1  Grundplatte", "1  Winkel", "2  M8 × 35", "4  Scheibe M8", "2  Mutter M8"].map((t, i) => `<g opacity="0">${anim("opacity", "0;0;1;1", `0;${0.1 + i * 0.08};${0.16 + i * 0.08};1`)}${txt(30, 58 + i * 15, t, 9, "#d7dde4")}</g>`).join("")}
    ${["STEP", "PNG", "CSV"].map((t, i) => `<g transform="translate(150 ${30 + i * 34})"><rect width="88" height="26" rx="6" fill="#2d4a6b" stroke="#3d6a99"/>${txt(10, 17, t, 10, "#fff", 700)}</g>`).join("")}`, "Stückliste und Export", BG);
}

function sLive(): string {
  const screen = (x: number, y: number, w: number, hh: number) => `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="6" fill="#1b2821" stroke="#5a6470" stroke-width="1.5"/>`;
  const slide = (x: number, y: number, k: number, at: number) => `<g transform="translate(${x} ${y}) scale(${k})"><rect x="0" y="34" width="96" height="12" rx="2" fill="#5b8def"/><g><animateTransform attributeName="transform" type="translate" values="0 -26;0 -26;0 0;0 0" keyTimes="0;${at};${at + 0.14};1" dur="5s" repeatCount="indefinite"/><path d="M58 34V6h10v18h20v10Z" fill="#f57c00"/></g></g>`;
  return svgFrame(`
  ${screen(8, 18, 150, 100)}<rect x="68" y="118" width="30" height="8" fill="#5a6470"/>${screen(186, 14, 66, 114)}
  ${txt(83, 12, "PC", 8, "#8d96a1")}${txt(200, 142, "Handy", 8, "#8d96a1")}
  <circle cx="20" cy="29" r="3.5" fill="#43c46a"/>${txt(28, 32, "Live", 8, "#8fe0a5", 700)}
  ${slide(34, 60, 1, 0.36)}${slide(192, 64, 0.56, 0.26)}`, "Animation: am Handy abgesetztes Teil erscheint sofort auch am PC", BG);
}

export const STEPS_ASM: HelpStep[] = [
  { id: "load", title: "Teile laden (STEP)", text: "„Teile laden“ antippen oder STEP-Dateien in die Ansicht ziehen. Teile, die du im 3D-CAD gespeichert hast, passen direkt. Enthält eine Datei mehrere Körper, wird jeder ein eigenes Teil.", why: "Eine Baugruppe setzt fertige Teile zusammen – geändert werden sie hier nicht, nur die Farbe.", important: "Die Dateien werden nur in deinem Browser gelesen. Nur wenn du „Gemeinsam“ nutzt, gehen sie verschlüsselt in den Raum. Zum Ausprobieren gibt es „Beispiel“.", svg: sLoad },
  { id: "fixed", title: "Das erste Teil ist fixiert", text: "Das erste Teil bekommt automatisch die Stecknadel: Es bleibt immer an seinem Platz. Alle anderen Teile richten sich danach aus.", why: "Ohne festen Bezug könnte die ganze Baugruppe „wegschwimmen“.", important: "Es ist immer mindestens ein Teil fixiert. Ein anderes Teil kannst du rechts unter „Fixieren“ festmachen.", svg: sFixed },
  { id: "mate", title: "Abhängigkeit vergeben", text: "Erst ein Element am einen Teil antippen (orange), dann eins am anderen Teil (blau). Rechts erscheinen nur die Abhängigkeiten, die zu diesen zwei Elementen passen – ein Klick, und das Teil springt an seinen Platz.", why: "So entstehen nur sinnvolle Abhängigkeiten: Fläche auf Fläche, Bohrung zu Bohrung, ganze Kante auf Kante.", important: "Kanten werden immer ganz gewählt, nicht ein Punkt darauf. Oben im Menü kannst du die Art auch vorher wählen – dann leuchten nur passende Elemente auf.", svg: sMate },
  { id: "error", title: "Fehler verstehen", text: "Widersprechen sich Abhängigkeiten, wird die Abhängigkeit rot, die nicht mehr passt, und die beteiligten orange. Oben steht klar, woran es liegt – z. B. unterschiedliche Lochabstände.", why: "Sinnlose oder doppelte Abhängigkeiten werden so sofort sichtbar.", important: "Die übrigen Abhängigkeiten bleiben erfüllt. Rote Abhängigkeit löschen, unterdrücken oder den Abstand ändern.", svg: sError },
  { id: "move", title: "Teile bewegen und drehen", text: "Ein bewegliches Teil mit der linken Maustaste ziehen. Zum Drehen oben „Drehen“ wählen, das Teil antippen und am farbigen Ring ziehen oder den Winkel eintippen. Das Teil bewegt sich nur so, wie es die Abhängigkeiten erlauben.", why: "So prüfst du, ob Gelenke, Schlitten oder Klappen sich richtig bewegen.", important: "Ansicht drehen: Mausrad gedrückt halten (auch mit Strg). Links im Baum steht bei jedem Teil, wie viele Freiheitsgrade noch offen sind.", svg: sMove },
  { id: "screws", title: "Schrauben automatisch setzen", text: "„Schrauben automatisch“ sucht Bohrungen, die über mehrere Teile genau fluchten, erkennt die Größe (Durchgangsloch oder Kernloch) und schlägt Schraube, Scheiben und Mutter mit passender Länge vor. Vor dem Einsetzen siehst du im Bild jede Stelle mit Nummer und ob die Teile passen.", why: "Spart das Heraussuchen von Normteilen und das Anlegen vieler Abhängigkeiten.", important: "Die Länge wird nach einer offen angezeigten Faustregel bestimmt. Passt eine Bohrung zu keiner Norm-Größe, wird dort nichts gesetzt.", svg: sScrews },
  { id: "measure", title: "Messen", text: "Oben „Messen“ (oder Taste M) drücken, dann Flächen, Kanten, Bohrungen oder Kreise antippen – auch an verschiedenen Teilen. Ein Element zeigt Ø, Länge oder Fläche, zwei Elemente zusätzlich Abstand, Achsabstand und Winkel. Im Bild erscheint eine Maßlinie mit dem Wert.", why: "So prüfst du Abstände und Lochbilder in der fertigen Baugruppe, ohne etwas zu verändern.", important: "Gemessen wird an der genauen Form aus dem CAD-Kern. Esc oder M beendet das Messen. Messen ändert keine Abhängigkeit.", svg: sMeasure },
  { id: "live", title: "Gemeinsam bearbeiten", text: "„Gemeinsam“ legt einen Raum an. Du bekommst zwei Links: einen zum Mitarbeiten und einen nur zum Ansehen. Teile, Lage, Abhängigkeiten und Schrauben erscheinen bei allen sofort – mit Chat und Sprechen.", why: "Alle sehen denselben Stand, ohne Dateien hin- und herzuschicken.", important: "Baugruppe und STEP-Dateien liegen dafür verschlüsselt auf dem bkbCAD-X-Server (Cloudflare), der Schlüssel steht im Link. Was du ausblendest, blendest du nur bei dir aus. Deine eigene Baugruppe bleibt unberührt und ist nach „Verlassen“ wieder da.", svg: sLive },
  { id: "out", title: "Stückliste und Export", text: "„Stückliste“ zählt Teile und Normteile mit Werkstoff und Gewicht (CSV, Excel, PDF). „Export“ speichert die ganze Baugruppe als STEP mit Farben, als Bild oder als Datei zum Weiterarbeiten.", why: "Damit geht die Baugruppe direkt an Einkauf, Fertigung oder Kunden.", important: "Im Register „Montage“ gibt es dazu Abstände, Freigang, Explosionsansicht und die Montageanleitung.", svg: sOut },
];
