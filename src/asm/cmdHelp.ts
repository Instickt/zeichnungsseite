/** „So geht’s“ zu den Knöpfen oben in den Baugruppen: bewegtes Bild und kurze Beschreibung. Zahlen darin sind Beispiele. */
import { CURSOR, DUR, anim, move, ripple, svgFrame, txt, type HelpStep } from "../guide";
import { STEPS_ASM } from "./help";

const BG = "#1f242b", GREY = "#8b97a4", BLUE = "#5b8def", ORANGE = "#f57c00", GREEN = "#7ee2a0", RED = "#ff5b4f", STEEL = "#c9ced4", INK = "#d7dde4";
const cur = (vals: string, kt: string) => `<g>${move(vals, kt)}${CURSOR}</g>`;
const slab = (x: number, y: number, w: number, hh: number, c: string, extra = "") => `<g ${extra}><path d="M${x} ${y} l14 -10 h${w} l-14 10 Z" fill="${c}"/><rect x="${x}" y="${y}" width="${w}" height="${hh}" fill="${c}" opacity=".72"/><path d="M${x + w} ${y} l14 -10 v${hh} l-14 10 Z" fill="${c}" opacity=".5"/></g>`;
const fade = (body: string, vals: string, kt: string) => `<g opacity="0">${anim("opacity", vals, kt)}${body}</g>`;
const later = (body: string, at: number) => fade(body, "0;0;1;1", `0;${at};${(at + 0.05).toFixed(2)};1`);
const turn = (vals: string, kt: string) => `<animateTransform attributeName="transform" type="rotate" values="${vals}" keyTimes="${kt}" dur="${DUR}" repeatCount="indefinite"/>`;
const bolt = (x: number, y: number, c = STEEL) => `<g><rect x="${x - 9}" y="${y}" width="18" height="9" rx="2" fill="${c}"/><rect x="${x - 4}" y="${y + 9}" width="8" height="34" fill="${c}" opacity=".8"/></g>`;
const row = (y: number, t: string, c: string, dx = 0) => `<rect x="${26 + dx}" y="${y}" width="10" height="10" rx="3" fill="${c}"/>${txt(42 + dx, y + 9, t, 10, INK)}`;
const tick = (x: number, y: number, c = GREEN) => `<path d="M${x} ${y} l4 5 l8 -10" fill="none" stroke="${c}" stroke-width="2.4"/>`;
const f = (body: string, label: string) => svgFrame(body, label, BG);
const guide = (id: string) => STEPS_ASM.find((s) => s.id === id)!.svg;

/** zwei Teile: das zweite springt an seinen Platz */
const mate = (a: string, b: string, still: string, mv: string, from: string, label: string) => () => f(`${still}<g>${move(`${from};${from};0 0;0 0`, "0;.5;.68;1")}${mv}</g>
  <g opacity="1">${anim("opacity", "1;1;0;0", "0;.5;.55;1")}${later(`<circle cx="${a.split(" ")[0]}" cy="${a.split(" ")[1]}" r="6" fill="none" stroke="${ORANGE}" stroke-width="3"/>`, 0.16)}${later(`<circle cx="${b.split(" ")[0]}" cy="${b.split(" ")[1]}" r="6" fill="none" stroke="#5aa6ff" stroke-width="3"/>`, 0.38)}</g>
  ${cur(`240 130;${a};${a};${b};${b};240 130`, "0;.14;.22;.36;.5;1")}${later(tick(226, 24), 0.7)}`, label);

const drag = (path: string, label: string, extra = "") => () => f(`${slab(20, 104, 190, 14, GREY)}${extra}<g>${move(path, "0;.2;.75;1")}${slab(50, 64, 70, 22, BLUE)}<g transform="translate(86 74)">${CURSOR}</g></g>`, label);

function sRotate(): string {
  return f(`<g transform="translate(130 78)"><g>${turn("0;0;45;45", "0;.25;.7;1")}<rect x="-46" y="-13" width="92" height="26" rx="4" fill="${BLUE}"/><circle cx="32" cy="0" r="6" fill="${BG}"/></g>
    <circle r="58" fill="none" stroke="#4a9dff" stroke-width="4"/><ellipse rx="58" ry="17" fill="none" stroke="#ff5252" stroke-width="2.5" opacity=".7"/><ellipse rx="17" ry="58" fill="none" stroke="#4cd964" stroke-width="2.5" opacity=".7"/>
    <g>${turn("0;0;45;45", "0;.25;.7;1")}<circle cx="58" r="6" fill="#fff"/><g transform="translate(58 0)">${CURSOR}</g></g></g>
    ${later(`<rect x="192" y="112" width="54" height="22" rx="6" fill="#4a9dff"/>${txt(204, 127, "Z 45°", 11, "#fff", 700)}`, 0.7)}`, "Drehen: am farbigen Ring ziehen, das Teil folgt der Maus");
}
function sGroup(): string {
  return f(`${txt(26, 24, "Baugruppe", 11, "#ffb066", 700)}${row(36, "Grundplatte", GREY)}
    <g>${move("0 0;0 0;16 18;16 18", "0;.5;.62;1")}${row(56, "Winkel", BLUE)}${row(74, "Lasche", ORANGE)}</g>
    ${later(`<path d="M24 58 h7 l2 2 h9 v9 h-18 Z" fill="#ffd166"/>${txt(48, 67, "Unterbaugruppe 1", 10, "#fff", 700)}`, 0.6)}
    ${fade(`<rect x="20" y="53" width="110" height="34" rx="4" fill="none" stroke="#5aa6ff" stroke-width="2"/>`, "0;0;1;1;0;0", "0;.15;.2;.5;.55;1")}
    <g>${move("0 0;0 0;0 -14;0 0;0 0", "0;.68;.8;.92;1")}${slab(160, 78, 50, 14, BLUE)}${slab(172, 58, 26, 20, ORANGE)}</g>${slab(150, 112, 80, 12, GREY)}`, "Teile zu einer Unterbaugruppe zusammenfassen");
}
function sInstance(): string {
  return f(`${slab(26, 70, 56, 30, BLUE)}${later(slab(108, 70, 56, 30, BLUE), 0.3)}${later(slab(184, 70, 46, 30, BLUE), 0.5)}
    ${txt(26, 30, "Stückliste:", 11, "#ffb066", 700)}${["1× Winkel", "2× Winkel", "3× Winkel"].map((t, i) => fade(txt(98, 30, t, 11, "#fff", 700), i === 0 ? "1;1;0;0" : i === 1 ? "0;0;1;1;0;0" : "0;0;1;1", i === 0 ? "0;.3;.31;1" : i === 1 ? "0;.3;.31;.5;.51;1" : "0;.5;.51;1")).join("")}`, "Weitere Instanz: gleiches Teil, die Menge zählt mit");
}
function sReplace(): string {
  const hole = (x: number) => `<ellipse cx="${x}" cy="97" rx="6" ry="2.6" fill="${BG}"/>`;
  return f(`${slab(24, 104, 190, 14, GREY)}<g>${anim("opacity", "1;1;0;0", "0;.45;.55;1")}${slab(50, 84, 90, 14, BLUE)}${hole(70)}</g>
    ${later(`${slab(50, 84, 126, 14, GREEN)}${hole(70)}`, 0.5)}
    <path d="M196 34 h34 l-7 -6 M230 52 h-34 l7 6" fill="none" stroke="#ffb066" stroke-width="3"/>
    ${later(`${tick(24, 32)}${txt(42, 36, "3 von 3 Abhängigkeiten bleiben", 10, GREEN, 700)}`, 0.62)}`, "Teil ersetzen: Lage und passende Abhängigkeiten bleiben");
}
function sIsolate(): string {
  const dim = (b: string) => `<g>${anim("opacity", "1;1;0.08;0.08", "0;.4;.5;1")}${b}</g>`;
  return f(`${dim(slab(30, 104, 180, 14, GREY))}${slab(70, 72, 60, 32, BLUE)}${dim(slab(146, 80, 50, 24, ORANGE))}${cur("230 30;100 92;100 92;150 30;150 30", "0;.16;.25;.4;1")}${ripple(100, 90, 0.18)}`, "Isolieren: nur das gewählte Teil bleibt sichtbar");
}
function sCollide(): string {
  return f(`${slab(30, 92, 180, 16, GREY)}<g>${move("0 -30;0 -30;0 0;0 0", "0;.2;.5;1")}${slab(80, 78, 70, 26, BLUE)}</g>${later(`<rect x="80" y="92" width="70" height="12" fill="${RED}"/>${txt(30, 34, "Überschneidung: 420 mm³", 11, "#ffb3ad", 700)}`, 0.55)}`, "Kollision: Überschneidungen werden rot");
}
function sGap(): string {
  return f(`${slab(30, 52, 60, 56, GREY)}${slab(150, 52, 60, 56, BLUE)}${later(`<path d="M104 78 H150 M110 73 l-6 5 6 5 M144 73 l6 5 -6 5" fill="none" stroke="#ffd166" stroke-width="2.4"/>${txt(108, 68, "1,2 mm", 11, "#ffd166", 700)}`, 0.35)}${later(txt(30, 28, "Unter dem Mindestabstand von 2 mm", 10, "#ffd166", 700), 0.55)}`, "Abstände: engste Stelle zwischen zwei Teilen");
}
function sMotion(): string {
  return f(`<rect x="188" y="34" width="26" height="60" fill="${ORANGE}"/><g transform="translate(110 104)"><g>${turn("-70;-70;38;38", "0;.15;.7;1")}<rect x="-8" y="-72" width="16" height="80" rx="8" fill="${BLUE}"/></g><circle r="5" fill="#fff"/></g>
    <rect x="30" y="124" width="200" height="10" rx="3" fill="#59616b"/><rect x="30" y="124" width="140" height="10" rx="3" fill="#43a047"><animate attributeName="width" values="0;0;140;140" keyTimes="0;.15;.62;1" dur="${DUR}" repeatCount="indefinite"/></rect>${later(`<rect x="170" y="124" width="60" height="10" rx="3" fill="${RED}"/>${txt(26, 26, "Frei bis 32°, dann stößt es an", 10, INK, 700)}`, 0.68)}`, "Freigang: Bewegung prüfen, grün ist frei, rot stößt an");
}
function sExplode(): string {
  return f(`${slab(50, 112, 120, 14, GREY)}<path d="M110 30 V112" stroke="#ff9f1c" stroke-width="1.6" stroke-dasharray="4 3" opacity="0">${anim("opacity", "0;0;1;1", "0;.2;.3;1")}</path>
    <g>${move("0 0;0 0;0 -32;0 -32", "0;.45;.65;1")}${slab(70, 98, 80, 14, BLUE)}</g><g>${move("0 0;0 0;0 -62;0 -62", "0;.15;.4;1")}${bolt(110, 80)}</g>
    ${later(`${[[200, 34, "3"], [200, 74, "2"], [200, 116, "1"]].map(([x, y, t]) => `<circle cx="${x}" cy="${y}" r="10" fill="#fff"/>${txt(Number(x) - 3, Number(y) + 4, String(t), 11, "#111", 700)}<path d="M${Number(x) - 10} ${y} H${Number(x) - 34}" stroke="#fff"/>`).join("")}`, 0.7)}`, "Explosionsansicht: Schritt für Schritt auseinander");
}
function sMount(): string {
  const page = (x: number, at: number, no: string, b: string) => later(`<rect x="${x}" y="24" width="70" height="104" rx="4" fill="#fff"/><circle cx="${x + 12}" cy="36" r="7" fill="${ORANGE}"/>${txt(x + 9, 40, no, 9, "#fff", 700)}${b}<path d="M${x + 8} 108 h54 M${x + 8} 116 h40" stroke="#b8bfc7" stroke-width="3"/>`, at);
  const base = (x: number) => `<rect x="${x + 10}" y="84" width="50" height="8" fill="#9aa7b4"/>`, mid = (x: number, y: number) => `<rect x="${x + 18}" y="${y}" width="34" height="8" fill="${BLUE}"/>`;
  return f(page(12, 0.1, "1", base(12)) + page(95, 0.35, "2", base(95) + mid(95, 60) + `<path d="M130 70 v12" stroke="${ORANGE}" stroke-dasharray="3 2"/>`) + page(178, 0.6, "3", base(178) + mid(178, 76) + `<rect x="206" y="48" width="14" height="6" fill="#666"/><rect x="210" y="54" width="6" height="14" fill="#888"/><path d="M213 70 v6" stroke="${ORANGE}" stroke-dasharray="3 2"/>`), "Montageanleitung als PDF, ein Bild je Schritt");
}
function sLib(): string {
  const o = (y: number, l: string, v: string, at: number) => `${txt(24, y, l, 10, "#9aa3ae")}<rect x="84" y="${y - 12}" width="84" height="17" rx="4" fill="#2a3038" stroke="#4a525c"/>${later(txt(90, y, v, 10, "#fff", 700), at)}`;
  return f(`${o(34, "Norm", "ISO 4762", 0.08)}${o(60, "Größe", "M8", 0.22)}${o(86, "Länge", "30 mm", 0.36)}${o(112, "Ausführung", "8.8 verzinkt", 0.5)}${later(`<g transform="translate(212 40) scale(1.5)">${bolt(0, 0)}</g>`, 0.65)}`, "Normteil: Norm, Größe, Länge und Ausführung wählen");
}
function sBom(): string {
  const c = [["1", "1", "Grundplatte", "2,31 kg"], ["2", "3", "Winkel", "0,42 kg"], ["3", "6", "M8 × 35", "18 g"]];
  return f(`<rect x="16" y="16" width="228" height="86" rx="6" fill="#2a3038"/>${["Pos", "Menge", "Benennung", "Gewicht"].map((t, i) => txt([24, 54, 104, 192][i], 32, t, 9, "#9aa3ae", 700)).join("")}${c.map((r, i) => later(r.map((t, k) => txt([24, 54, 104, 192][k], 52 + i * 20, t, 10, k === 1 ? "#ffb066" : INK, k === 1 ? 700 : 400)).join(""), 0.08 + i * 0.1)).join("")}
    ${["CSV", "Excel", "PDF"].map((t, i) => later(`<rect x="${30 + i * 70}" y="114" width="60" height="22" rx="6" fill="#2d4a6b" stroke="#5aa6ff"/>${txt(44 + i * 70, 129, t, 11, "#fff", 700)}`, 0.5 + i * 0.08)).join("")}`, "Stückliste mit Mengen und Gewichten, als CSV, Excel und PDF");
}
function sFile(out: boolean) {
  return () => f(`<rect x="30" y="38" width="86" height="60" rx="6" fill="#2a3038" stroke="#5a6470" stroke-width="2"/>${slab(48, 74, 40, 12, BLUE)}<path d="M54 98 h38 v10 h-38 Z" fill="#5a6470"/><path d="M176 34 h38 l14 14 v60 h-52 Z" fill="#fff"/>${txt(182, 88, "Baugruppe", 8, "#333", 700)}
    <g>${move(out ? "0 0;0 0;44 0;44 0" : "44 0;44 0;0 0;0 0", "0;.2;.6;1")}<path d="${out ? "M126 70 h16 m-7 -7 l7 7 -7 7" : "M142 70 h-16 m7 -7 l-7 7 7 7"}" fill="none" stroke="${ORANGE}" stroke-width="4"/></g>`, out ? "Baugruppe als Datei speichern" : "Gespeicherte Baugruppe öffnen");
}
const sNew = () => f(`<g>${anim("opacity", "1;1;0;0", "0;.4;.5;1")}${slab(50, 84, 120, 16, GREY)}${slab(76, 60, 60, 24, BLUE)}</g>${later(`<rect x="50" y="46" width="150" height="66" rx="8" fill="none" stroke="#5a6470" stroke-width="2" stroke-dasharray="6 4"/>${txt(86, 83, "leere Baugruppe", 11, INK)}`, 0.5)}`, "Neue, leere Baugruppe");
const sRecall = () => f(`<path d="M50 118 h90 M50 118 v-80" stroke="#5a6470" stroke-width="2"/>${txt(24, 134, "Nullpunkt", 9, "#9aa3ae")}<g>${move("150 -30;150 -30;0 0;0 0", "0;.35;.65;1")}<g transform="translate(50 92)"><g>${turn("28;28;0;0", "0;.35;.65;1")}<rect width="60" height="26" fill="${BLUE}"/></g></g></g>`, "Teil zum Nullpunkt zurückholen");
const sView = () => f(`<g transform="translate(130 76)"><g>${anim("opacity", "1;1;0;0", "0;.45;.5;1")}<path d="M0 -40 l40 20 v40 l-40 20 -40 -20 v-40 Z" fill="${BLUE}" opacity=".6"/><path d="M-40 -20 l40 20 40 -20 M0 0 v40" stroke="#fff" fill="none"/></g>${later(`<rect x="-34" y="-34" width="68" height="68" fill="${BLUE}" opacity=".7" stroke="#fff"/>`, 0.5)}</g>`, "Blickrichtung wechseln");
const sPanel = () => f(`<rect x="20" y="24" width="220" height="100" rx="6" fill="#2a3038" stroke="#5a6470"/><g>${anim("opacity", "1;1;0;0;1", "0;.3;.4;.75;1")}<rect x="24" y="28" width="50" height="92" fill="#3a4350"/><path d="M30 42 h36 M30 54 h30 M30 66 h34" stroke="${INK}" stroke-width="3"/></g>${slab(110, 78, 60, 20, BLUE)}`, "Leisten ein- und ausblenden");

const G = "Beide Elemente müssen an verschiedenen Teilen liegen. Esc bricht ab. Versatz und Ausrichtung lassen sich danach rechts ändern.";
const L: [string, string, () => string, string, string, string][] = [
  ["asm-new", "Neue Baugruppe", sNew, "„Neu“ leert die Ansicht. Danach Teile laden oder das Beispiel ausprobieren.", "So fängst du sauber von vorn an.", "Rückgängig holt die alte Baugruppe zurück."],
  ["asm-open", "Baugruppe öffnen", sFile(false), "Eine gespeicherte Datei (.baugruppe.json) auswählen. Teile, Abhängigkeiten, Unterbaugruppen, Stücklisten-Angaben und Explosionsschritte sind wieder da.", "So arbeitest du auf einem anderen Gerät weiter.", "STEP-Dateien lädst du über „Teile laden“."],
  ["asm-save", "Baugruppe speichern", sFile(true), "Speichert alles in einer Datei auf deinem Gerät (auch Strg+S).", "Die Datei enthält auch die STEP-Teile, du brauchst sie also nicht getrennt aufzuheben.", "Im Browser wird nebenbei gesichert. Die Datei ist deine sichere Kopie."],
  ["asm-share", "Teilen", guide("live"), "Erzeugt einen Link mit dem aktuellen Stand. Wer ihn öffnet, bekommt eine eigene Kopie.", "Praktisch, um am Handy weiterzumachen oder etwas zu zeigen.", "Spätere Änderungen wandern nicht mit. Dafür gibt es „Gemeinsam“."],
  ["asm-live", "Gemeinsam bearbeiten", guide("live"), "Legt einen Raum an. Alle mit dem Link arbeiten gleichzeitig an derselben Baugruppe.", "Alle sehen denselben Stand.", "Was du ausblendest oder isolierst, siehst nur du so."],
  ["asm-load", "Teile laden", guide("load"), "Eine oder mehrere STEP-Dateien auswählen oder in die Ansicht ziehen.", "Das erste Teil wird fixiert, die anderen richtest du daran aus.", "Dieselbe Datei noch einmal geladen ergibt eine weitere Instanz. Die Stückliste zählt sie richtig."],
  ["asm-lib", "Normteil einsetzen", sLib, "Art wählen, dann Größe, Länge und Ausführung (Festigkeit und Oberfläche). „Einsetzen“ legt das Teil neben die Baugruppe.", "Norm und Ausführung stehen danach in der Stückliste.", "Dargestellt wird vereinfacht ohne Gewinde. Wechseln geht später über „Ersetzen“."],
  ["asm-demo", "Beispiel", guide("load"), "Lädt drei Beispielteile: Grundplatte, Winkel und Lasche.", "Damit kannst du alles ausprobieren, ohne eigene Dateien.", "Die Teile kommen zu deiner Baugruppe dazu. Rückgängig entfernt sie wieder."],
  ["anlage", "Fläche auf Fläche", mate("90 98", "100 40", slab(30, 100, 170, 16, GREY), slab(60, 72, 80, 28, BLUE), "20 -44", "Fläche auf Fläche"), "Erst eine ebene Fläche antippen, dann eine Fläche am anderen Teil. Sie liegen danach aufeinander.", "Die häufigste Verbindung: ein Teil sitzt auf dem anderen.", G],
  ["buendig", "Bündig", mate("70 92", "160 56", slab(30, 92, 90, 26, GREY), slab(134, 92, 70, 26, BLUE), "10 -40", "Flächen bündig in einer Ebene"), "Zwei ebene Flächen antippen, die in derselben Ebene liegen sollen.", "Zum Beispiel für zwei Platten, die oben gleich hoch abschließen.", G],
  ["konzentrisch", "Mittellinie auf Mittellinie", mate("110 96", "180 40", `${slab(40, 96, 140, 20, GREY)}<ellipse cx="110" cy="91" rx="8" ry="3.4" fill="${BG}"/><path d="M110 20 V130" stroke="#ff9f1c" stroke-dasharray="8 3 2 3"/>`, bolt(110, 80), "70 -50", "Schraube in Bohrung"), "Die Mittellinien leuchten auf. Erst die eine, dann die andere antippen, zum Beispiel Schaft und Bohrung.", "Das Teil gleitet danach nur noch entlang dieser Linie und dreht um sie.", G],
  ["mittelpunkt", "Mittelpunkt auf Mittelpunkt", mate("110 91", "180 44", `${slab(40, 96, 140, 20, GREY)}<ellipse cx="110" cy="91" rx="8" ry="3.4" fill="${BG}"/>`, bolt(110, 82), "70 -48", "Kreismitte auf Kreismitte"), "Zwei Kreiskanten antippen, zum Beispiel den Rand der Bohrung und den Rand unter dem Schraubenkopf.", "Legt Mitte und Höhe in einem Schritt fest.", "Sitzt das Teil verkehrt herum, hilft rechts „Teil umdrehen“. Esc bricht ab."],
  ["kante", "Kante auf Kante", mate("90 90", "120 46", slab(30, 100, 150, 16, GREY), slab(44, 72, 100, 18, BLUE), "16 -34", "Ganze Kante auf ganze Kante"), "Zwei gerade Kanten antippen. Die Kantenmitten liegen danach übereinander.", "Praktisch für Scharniere, Klappen und Bleche.", G],
  ["winkel", "Winkel", () => f(`${slab(40, 110, 150, 12, GREY)}<g transform="translate(60 100)"><g>${turn("-70;-70;-30;-30", "0;.45;.7;1")}<rect y="-6" width="110" height="12" fill="${BLUE}"/></g></g><path d="M110 100 A50 50 0 0 0 103 75" stroke="#ffd166" stroke-width="2.5" fill="none"/>${later(txt(120, 88, "30°", 13, "#ffd166", 700), 0.6)}`, "Fester Winkel zwischen zwei Flächen"), "Zwei Flächen, Kanten oder Achsen antippen. Danach rechts den gewünschten Winkel eintragen.", "Hält Klappen und Streben in einer festen Stellung.", "Auf Wunsch nur um die X-, Y- oder Z-Achse. Esc bricht ab."],
  ["asm-auto", "Schrauben automatisch", guide("screws"), "Zeigt zuerst im Bild, welche Bohrungen benutzt werden: jede Stelle mit Nummer und durchscheinenden Schrauben. Haken setzen, Länge und Ausführung wählen, dann „einsetzen“.", "Du siehst vorher, ob alles passt: Durchmesser, Länge und Platz für Kopf und Mutter.", "Grün passt, gelb ist knapp, rot passt nicht. Der Grund steht bei jeder Stelle."],
  ["asm-collide", "Kollision prüfen", sCollide, "Prüft alle sichtbaren Teile. Betroffene Teile werden rot, das Ergebnis steht rechts.", "Findet Überschneidungen, bevor gefertigt wird.", "Schrauben im Gewindeloch überschneiden sich absichtlich und werden eigens genannt."],
  ["asm-measure", "Messen", guide("measure"), "Ein oder zwei Elemente antippen: Fläche, Kante, Bohrung oder Kreis.", "Zeigt Durchmesser, Länge, Abstand und Winkel an der genauen Form.", "Esc oder M beendet das Messen."],
  ["move", "Verschieben im Raum", drag("0 0;0 0;70 -26;70 -26", "Teil frei ziehen"), "Teil anfassen und ziehen. Es bewegt sich nur so, wie es die Abhängigkeiten erlauben.", "So prüfst du Schlitten, Klappen und Gelenke.", "Ein Klick ins Leere oder Esc beendet das Verschieben."],
  ["axis", "Verschieben auf Achse", drag("0 0;0 0;80 0;80 0", "Am Pfeil entlang einer Achse ziehen", `<path d="M40 52 H226 m-8 -5 l8 5 -8 5" stroke="#ff5252" stroke-width="3" fill="none"/>${txt(230, 48, "X", 11, "#ff5252", 700)}`), "Teil antippen, dann an einem der Pfeile ziehen: X rot, Y grün, Z blau.", "Das Teil bleibt genau auf dieser Achse und dreht sich nicht mit.", "Ein Klick ins Leere oder Esc beendet das Verschieben."],
  ["rotate", "Drehen", sRotate, "Teil antippen, dann am farbigen Ring ziehen. Das Teil folgt genau der Maus oder dem Finger. Im kleinen Fenster kannst du den Winkel auch eintippen.", "Es dreht immer nur um eine Achse und rastet alle 5° ein. So bleibt es beherrschbar.", "Umschalt-Taste halten schaltet das Einrasten aus. Hängt das Teil an einer Achse, erscheint nur ein gelber Ring."],
  ["asm-recall", "Zurückholen", sRecall, "Teil antippen, dann „Zurückholen“. Es kommt gerade ausgerichtet zum Nullpunkt.", "Hilft, wenn ein Teil weit weggeflogen ist.", "Abhängigkeiten ziehen es danach wieder an ihren Platz."],
  ["asm-bom", "Stückliste", sBom, "Oben zwischen Gesamtliste und Liste nach Unterbaugruppen wechseln. Über den Stift trägst du Teilnummer, Werkstoff oder ein gewogenes Gewicht ein.", "Gleiche Teile werden zusammengezählt.", "Bei jedem Gewicht steht, ob es berechnet, geschätzt oder eingegeben ist. Speichern als CSV, Excel oder PDF."],
  ["asm-export", "Export", guide("out"), "Format wählen: STEP für andere CAD-Programme, PDF als Zeichnung, STL für den 3D-Druck, PNG als Bild.", "So geht die Baugruppe an Fertigung, Einkauf oder Kunden.", "Ausgegeben werden nur sichtbare Teile."],
  ["asm-group", "Unterbaugruppe", sGroup, "Im Baum „Mehrere“ antippen (am PC auch Strg + Klick), Teile wählen, dann „Unterbaugruppe“. Der Name lässt sich gleich eintippen.", "Hält große Baugruppen übersichtlich und gliedert die Stückliste.", "Die Gruppe bewegt sich als Ganzes. Über „⋯“ im Baum lässt sich das umschalten, sperren, ausblenden oder auflösen."],
  ["asm-instance", "Weitere Instanz", sInstance, "Teil antippen, dann „Weitere Instanz“. Das gleiche Teil erscheint daneben.", "Die Stückliste zählt die Menge richtig mit.", "Angaben wie Teilnummer und Werkstoff gelten für alle Instanzen zusammen."],
  ["asm-replace", "Teil ersetzen", sReplace, "Teil antippen, „Ersetzen“ und das neue Teil wählen: aus der Baugruppe, als STEP-Datei oder bei Normteilen eine andere Größe.", "Einbaulage und passende Abhängigkeiten bleiben, du musst nicht neu ausrichten.", "Vor dem Ersetzen siehst du das neue Teil im Bild und welche Abhängigkeiten verloren gehen."],
  ["asm-isolate", "Isolieren", sIsolate, "Teil antippen, dann „Isolieren“. Alle anderen Teile verschwinden, bis du noch einmal klickst.", "So kommst du an verdeckte Flächen und Bohrungen.", "Das ändert nur deine Ansicht und wird nicht gespeichert."],
  ["asm-distances", "Abstände prüfen", sGap, "Mindestabstand eintragen und „Jetzt prüfen“. Zeile antippen zeigt die engste Stelle im Bild.", "Findet Stellen, die sich zwar nicht berühren, aber zu eng sind.", "Schrauben, Muttern und Scheiben an ihrer eigenen Bohrung zählen nicht mit."],
  ["asm-motion", "Freigang prüfen", sMotion, "Bewegliches Teil antippen, Bewegung und Bereich wählen, dann prüfen. Der Balken zeigt grün, wo es frei läuft.", "So siehst du, wie weit eine Klappe oder ein Schlitten wirklich kommt.", "Geprüft wird an einzelnen Stellungen, dazwischen nicht. Danach steht das Teil wieder wie vorher."],
  ["asm-ex-open", "Explosionsansicht", sExplode, "„Schritte vorschlagen“ antippen oder Teile wählen und einen Schritt hinzufügen. Richtung und Strecke siehst du sofort im Bild.", "Zeigt, wie alles zusammengehört, mit Positionsnummern und Verbindungslinien.", "Die Schritte werden mit gespeichert. Der Regler ändert nur die Anzeige, nicht die Lage der Teile."],
  ["asm-mount", "Montageanleitung", sMount, "Macht aus den Explosionsschritten ein PDF: vorne Übersicht und Stückliste, danach ein Bild je Schritt mit Teilen und Werkzeug.", "Eine einfache Anleitung für die Werkstatt, ohne extra Programm.", "Das Anzugsmoment trägst du selbst ein, dafür ist eine Zeile frei."],
  ...(["asm-fit", "asm-v-iso", "asm-v-front", "asm-v-top", "asm-v-right"] as const).map((id, i): (typeof L)[number] => [id, ["Einpassen", "Isometrie", "Von vorne", "Von oben", "Von rechts"][i], sView, i ? "Schaut aus dieser Richtung auf die Baugruppe." : "Zeigt alles auf einmal (auch Taste 0).", "So siehst du Kanten und Lochbilder ohne Verzerrung.", "Frei drehen: Mausrad gedrückt halten, am Handy mit einem Finger."]),
  ...(["asm-browser-toggle", "asm-panel-toggle"] as const).map((id, i): (typeof L)[number] => [id, i ? "Rechte Leiste" : "Baugruppenbaum", sPanel, "Blendet die Leiste aus und wieder ein.", "Mehr Platz für das Bild.", "An deiner Baugruppe ändert sich nichts."]),
];
export const CMD_HELP_ASM: Record<string, HelpStep> = Object.fromEntries(L.map(([id, title, svg, text, why, important]) => [id, { id, title, svg, text, why, important }]));
