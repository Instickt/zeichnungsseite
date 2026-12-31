/**
 * Hinweis „So geht’s“ zu den Knöpfen oben in der Leitungsplanung (rechts in der Leiste, mit bewegtem Bild).
 * Eigene SVG-Animationen; Zahlen und Namen darin sind Beispiele.
 */
import { CURSOR, anim, move, ripple, svgFrame, txt, type HelpStep } from "../guide";
import { help3d, helpBuilding, helpDetect, helpPlanPhoto, helpFree, helpHeatSketch, helpRoof, helpSketch, helpSmart } from "./buildingHelp";
import { KLIMA_HELP } from "../klima/help";
import { ELEKTRO_HELP } from "../elektro/help";
import { helpAppCustomer, helpCustomer } from "./overviewHelp";
import { helpStand } from "./standHelp";
import { helpCart } from "../shop/help";

const dev = (x: number, y: number, label: string, color = "#1565c0") =>
  `<rect x="${x - 22}" y="${y - 13}" width="44" height="26" rx="3" fill="#fff" stroke="${color}" stroke-width="2"/>${txt(x - 10, y + 4, label, 9, color, 700)}`;

function helpConnect(): string {
  return svgFrame(
    // Knopf oben
    `<rect x="96" y="8" width="68" height="20" rx="4" fill="#2b3139"/>${txt(108, 22, "Verbinden", 10, "#fff", 600)}` +
    `<rect x="96" y="8" width="68" height="20" rx="4" fill="none" stroke="#f57c00" stroke-width="2" opacity="0">${anim("opacity", "0;0;1;1", "0;0.18;0.2;1")}</rect>` +
    dev(46, 92, "AG 1", "#37474f") + dev(214, 60, "WG 1") + dev(214, 118, "WG 2") +
    // Leitung AG → WG 1 (verbunden)
    `<path d="M68 92 H140 V60 H192" fill="none" stroke="#1565c0" stroke-width="3"/>` +
    // Leitung mit offenem Ende
    `<path d="M68 100 H120 V118 H160" fill="none" stroke="#00838f" stroke-width="3"/>` +
    // nach dem Klick: offenes Ende und Gerät ohne Leitung blinken
    `<circle cx="160" cy="118" r="8" fill="none" stroke="#f57c00" stroke-width="2.5" opacity="0">${anim("opacity", "0;0;1;0.2;1;0.2;1", "0;0.22;0.35;0.5;0.65;0.8;1")}</circle>` +
    `<rect x="186" y="99" width="56" height="38" rx="5" fill="none" stroke="#c62828" stroke-width="2.5" opacity="0">${anim("opacity", "0;0;1;0.2;1;0.2;1", "0;0.22;0.35;0.5;0.65;0.8;1")}</rect>` +
    `<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.25;0.3;1")}<rect x="10" y="130" width="160" height="15" rx="3" fill="#fff3e0" stroke="#f57c00"/>${txt(15, 141, "1 Gerät ohne Leitung: WG 2", 9, "#e65100", 600)}</g>` +
    `<g>${move("150 60;128 16;128 16;128 16", "0;0.15;0.5;1")}${CURSOR}</g>` + ripple(130, 18, 0.18),
    "Verbinden: Knopf antippen, offene Enden und Geräte ohne Leitung blinken");
}

/** Eigenes Teil: Würfel wandert vom Knopf in den Plan */
function helpOwnPart(): string {
  const cube = (x: number, y: number, k: number) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M0 -20 18 -10 0 0 -18 -10z" fill="#ffc48a"/><path d="M-18 -10 0 0V22L-18 12z" fill="#f59a45"/><path d="M18 -10 0 0V22L18 12z" fill="#d97a22"/></g>`;
  return svgFrame(
    `<rect x="14" y="14" width="82" height="26" rx="6" fill="#2b3139"/>${txt(26, 31, "3D-CAD", 11, "#fff", 700)}<rect x="14" y="46" width="82" height="26" rx="6" fill="#2b3139"/>${txt(24, 63, "Baugruppe", 11, "#fff", 700)}` +
    `<rect x="122" y="20" width="126" height="112" fill="#fff" stroke="#7a8592" stroke-width="5"/><path d="M122 100h66" stroke="#1565c0" stroke-width="3"/>` +
    `<g>${move("55 100;55 100;205 84;205 84", "0;0.25;0.6;1")}${cube(0, 0, 0.9)}</g><g>${move("120 140;60 58;60 58;205 92;205 92", "0;0.12;0.25;0.6;1")}${CURSOR}</g>` + ripple(60, 58, 0.14) + ripple(206, 90, 0.62), "Eigenes Teil: Herkunft wählen, dann im Plan an die Stelle tippen");
}
/** Gebäude: Haus links, daneben erscheinen die Geschosse als Blätter und eine Leitung */
function helpHouse(): string {
  const leaf = (x: number, y: number, t: string, from: number) => `<g opacity="0">${anim("opacity", "0;0;1;1", `0;${from};${from + 0.08};1`)}<rect x="${x}" y="${y}" width="92" height="48" rx="4" fill="#fff" stroke="#7a8592" stroke-width="3"/><path d="M${x + 38} ${y}v28M${x + 38} ${y + 28}h54" stroke="#7a8592" stroke-width="3"/>${txt(x + 6, y + 16, t, 11, "#37474f", 700)}</g>`;
  return svgFrame(HOME + leaf(156, 18, "OG", 0.3) + leaf(156, 78, "EG", 0.4) + `<path d="M160 112h44V96h40" pathLength="1" fill="none" stroke="#1565c0" stroke-width="4" stroke-dasharray="1" stroke-dashoffset="1">${anim("stroke-dashoffset", "1;1;0;0", "0;0.55;0.8;1")}</path><path d="M48 116h34v-14h46" pathLength="1" fill="none" stroke="#1565c0" stroke-width="4" stroke-dasharray="1" stroke-dashoffset="1">${anim("stroke-dashoffset", "1;1;0;0", "0;0.68;0.9;1")}</path><g>${move("140 140;84 70;84 70;160 112;244 96;244 96", "0;0.15;0.3;0.55;0.8;1")}${CURSOR}</g>` + ripple(84, 70, 0.18), "Haus holen: Geschosse werden Blätter, Leitungen erscheinen im Gebäude");
}

/** Heizungsrohr: Vorlauf zeichnen, der Rücklauf läuft daneben mit */
function helpHeatPipe(): string {
  const draw = (d: string, c: string, from: number) => `<path d="${d}" pathLength="1" fill="none" stroke="${c}" stroke-width="6" stroke-linejoin="round" stroke-dasharray="1" stroke-dashoffset="1">${anim("stroke-dashoffset", "1;1;0;0", `0;${from};${from + 0.3};1`)}</path>`;
  return svgFrame(
    `<rect x="16" y="86" width="44" height="50" rx="8" fill="#fff" stroke="#b7c0c9" stroke-width="2"/><path d="M38 98c6 8 8 11 8 15a8 8 0 0 1-16 0c0-4 2-7 8-15z" fill="#4b94ea"/><rect x="176" y="22" width="68" height="34" rx="4" fill="#f3f1ec" stroke="#9aa4ae" stroke-width="2"/><path d="M190 26v26M202 26v26M214 26v26M226 26v26" stroke="#cbc6bb" stroke-width="3"/>` +
    draw("M60 104H120V46H176", "#de3f34", 0.2) + draw("M60 118H134V60H190V56", "#2f74c8", 0.55) + `<g>${move("150 140;64 104;120 104;120 46;176 46;200 90", "0;0.18;0.3;0.42;0.52;1")}${CURSOR}</g>` + ripple(62, 104, 0.18), "Heizungsrohr: Vorlauf Punkt für Punkt antippen, der Rücklauf läuft daneben mit");
}

/** Heizung: Rohr wächst als Schnecke in den Raum, daneben läuft die Länge mit */
function helpHeating(): string {
  const warm = "M40 140 V24 H150 V122 H58 V42 H132 V104 H76 V60 H114 V86", cool = "M49 140 V131 H159 V15 H31 V140";
  return svgFrame(
    `<rect x="22" y="8" width="146" height="132" fill="#ece7dc" stroke="#7a8592" stroke-width="4"/>` +
    [[cool, "#2f74c8"], [warm, "#de3f34"]].map(([p, c]) => `<path d="${p}" pathLength="1" fill="none" stroke="${c}" stroke-width="4" stroke-linejoin="round" stroke-dasharray="1" stroke-dashoffset="1">${anim("stroke-dashoffset", "1;1;0;0", "0;0.25;0.75;1")}</path>`).join("") +
    `<rect x="182" y="20" width="68" height="28" rx="6" fill="#20395a" stroke="#6fb0ff" stroke-width="2"/>${txt(195, 39, "16 × 2", 13, "#fff", 700)}` +
    `<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.75;0.8;1")}<rect x="182" y="84" width="68" height="28" rx="6" fill="#212934"/>${txt(194, 103, "92 m", 14, "#7ce3a1", 800)}</g>` +
    `<g>${move("150 110;214 36;214 36;150 126", "0;0.18;0.4;1")}${CURSOR}</g>` + ripple(216, 36, 0.2),
    "Heizung: Rohr antippen, die Fußbodenheizung legt sich von selbst in den Raum");
}

/** Bild zu einem Schritt der Heizung: links antippen, rechts erscheint das Ergebnis */
const heatStep = (pic: string, tapX: number, tapY: number, result: string, title: string) => (): string => svgFrame(
  pic + `<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.45;0.55;1")}${result}</g><g>${move(`150 130;${tapX} ${tapY};${tapX} ${tapY};150 130`, "0;0.25;0.45;1")}${CURSOR}</g>` + ripple(tapX + 2, tapY, 0.28), title);
const pill = (x: number, y: number, w: number, t: string, col = "#7ce3a1") => `<rect x="${x}" y="${y}" width="${w}" height="28" rx="6" fill="#212934"/>${txt(x + 10, y + 19, t, 13, col, 800)}`;
const HOME = `<path d="M24 66 82 22l58 44z" fill="#8a4b3c"/><path d="M34 66h96v70H34z" fill="#ece7dc"/><path d="M48 80h24v24H48zM92 80h24v24H92z" fill="#9fcaf2"/>`;
const RAD = (w: number) => `<rect x="24" y="52" width="${w}" height="56" rx="4" fill="#f3f1ec" stroke="#9aa4ae" stroke-width="2"/>` + Array.from({ length: Math.floor(w / 12) - 1 }, (_, i) => `<path d="M${36 + i * 12} 58v44" stroke="#cbc6bb" stroke-width="2"/>`).join("");
const UNIT = `<rect x="22" y="56" width="96" height="66" rx="6" fill="#dfe4e8"/><circle cx="58" cy="89" r="25" fill="#2c343c"/><path d="M92 70h18M92 80h18M92 90h18" stroke="#97a3ae" stroke-width="3"/><circle cx="58" cy="89" r="6" fill="#8fa0af"/>`;
const TANK = `<rect x="34" y="28" width="44" height="106" rx="18" fill="#fff" stroke="#b7c0c9" stroke-width="2"/><path d="M56 62c8 10 10 14 10 19a10 10 0 0 1-20 0c0-5 2-9 10-19z" fill="#4b94ea"/><circle cx="112" cy="108" r="18" fill="#d23b30"/>`;
const HEAT_STEPS: Record<string, HelpStep> = {
  "heat-haus": { id: "heat-haus", title: "Haus und Heizlast", svg: heatStep(HOME, 38, 100, `<path d="M34 66v70" stroke="#e08a4f" stroke-width="7"/>${pill(160, 60, 90, "8,6 kW")}`, "Außenwand antippen, die Heizlast erscheint"),
    text: "Baujahr wählen, Räume eintragen oder aus dem Kamera-Aufmaß holen. In jedem Raum tippst du die Wände an, die nach draußen gehen, und gibst die Fenster an.", why: "Aus der Heizlast folgt alles andere: Heizkörper, Wärmepumpe und Rohre.", important: "Das ist eine Vorplanung. Für Förderung und hydraulischen Abgleich rechnet der Fachbetrieb nach DIN EN 12831." },
  "heat-koerper": { id: "heat-koerper", title: "Heizkörper", svg: heatStep(RAD(70), 60, 80, `${RAD(116)}${pill(160, 66, 90, "reicht")}`, "Zu kleinen Heizkörper antippen, der passende erscheint"),
    text: "Vorhandene Heizkörper eintragen und den Vorlauf antippen. Grün reicht, Orange ist zu klein. „Überall passende wählen“ setzt den kleinsten, der genügt.", why: "Du siehst sofort, welcher Heizkörper die Wärmepumpe ausbremst.", important: "Die Leistung ist ein Mittelwert aus drei Herstellern. Vor dem Bestellen das Datenblatt prüfen." },
  "heat-floor": { id: "heat-floor", title: "Fußbodenheizung", svg: helpHeating,
    text: "Raum wählen, Rohr und Abstand antippen. Die Rohre legen sich von selbst als Schnecke, darunter steht die Länge je Heizkreis.", why: "So weißt du, wie viel Rohr du brauchst und wie viele Heizkreise der Verteiler bekommt.", important: "Der Weg zum Verteiler zählt hin und zurück. Trag ihn ein, sonst fehlt Rohr." },
  "heat-pumpe": { id: "heat-pumpe", title: "Wärmepumpe", svg: heatStep(UNIT, 60, 90, `<path d="M128 74q8 14 0 30M140 66q12 22 0 46" fill="none" stroke="#43b871" stroke-width="4" stroke-linecap="round"/>${pill(160, 40, 90, "ab 9,4 kW")}${pill(160, 96, 90, "32 dB(A)")}`, "Wärmepumpe: Größe und Schall beim Nachbarn erscheinen"),
    text: "Die nötige Leistung steht schon da. Trage zwei Werte aus dem Datenblatt ein, dann siehst du, ab wann der Heizstab hilft. Darunter prüfst du den Schall beim Nachbarn.", why: "Zu große Geräte gehen ständig an und aus, zu kleine brauchen viel Strom.", important: "Beim Schall zählt der Wert für die Nacht." },
  "heat-rohre": { id: "heat-rohre", title: "Rohre", svg: heatStep(`<path d="M20 60h110M20 100h110" stroke="#c9793f" stroke-width="12"/><path d="M20 60h110" stroke="#de3f34" stroke-width="5"/><path d="M20 100h110" stroke="#2f74c8" stroke-width="5"/>`, 80, 62, `${pill(152, 46, 100, "28 × 1,5")}${pill(152, 86, 100, "0,40 m/s", "#9ccaff")}`, "Rohr antippen, der passende Durchmesser erscheint"),
    text: "Kupfer oder Verbundrohr antippen. Für jede Strecke steht dann der Durchmesser da, dazu Wassermenge und Geschwindigkeit.", why: "Zu dünne Rohre rauschen und bremsen, zu dicke kosten unnötig Geld.", important: "Bögen, Ventile und die Pumpe sind nicht eingerechnet." },
  "heat-speicher": { id: "heat-speicher", title: "Speicher und Druck", svg: heatStep(TANK, 56, 84, `${pill(150, 44, 96, "250 l", "#9ccaff")}${pill(150, 92, 96, "12 l", "#ffab88")}`, "Speicher antippen, die Größen erscheinen"),
    text: "Personen und Wassertemperatur angeben. Warmwasserspeicher, Puffer und Ausdehnungsgefäß werden gleich mitgerechnet, samt Vordruck.", why: "So passt alles zusammen, bevor bestellt wird.", important: "Ob dein Gerät einen Puffer braucht oder ein Gefäß schon eingebaut hat, steht in seiner Anleitung." },
  "heat-parts": { id: "heat-parts", title: "Geräteliste", svg: heatStep(`<rect x="22" y="24" width="112" height="32" rx="6" fill="#fff"/><rect x="22" y="64" width="112" height="32" rx="6" fill="#fff"/><rect x="22" y="104" width="112" height="32" rx="6" fill="#fff"/>${txt(32, 45, "Monoblock", 12, "#222", 700)}${txt(32, 85, "Warmwasser", 12, "#222", 700)}${txt(32, 125, "Fußboden", 12, "#222", 700)}`, 100, 42, pill(150, 66, 100, "23 Teile"), "Drei Fragen antippen, die Geräteliste erscheint"),
    text: "Drei Fragen beantworten, dann steht die Liste mit Bildern. Mit Plus und Minus passt du sie an. „In Plan und Stückliste“ übernimmt alles.", why: "Nichts wird vergessen, vom Fundament bis zum Schlammabscheider.", important: "Was dein Gerät schon eingebaut hat, kannst du mit Minus herausnehmen." },
  "heat-blatt": { id: "heat-blatt", title: "Ergebnis", svg: heatStep(`<rect x="30" y="14" width="96" height="124" rx="4" fill="#fff"/><path d="M42 34h50M42 52h72M42 66h72M42 80h72M42 94h72" stroke="#9aa4ae" stroke-width="4"/><rect x="42" y="108" width="72" height="18" rx="5" fill="#2f7be0"/>`, 78, 118, pill(146, 60, 108, "im Plan"), "Ergebnis antippen und in den Plan übernehmen"),
    text: "Alle Räume, Geräte und Rohre auf einem Blatt, mit der Wassermenge zum Einstellen. Drucken oder als PDF sichern, oder in Plan und Stückliste übernehmen.", why: "Das ist die Grundlage für Angebot und Montage.", important: "Die Rohrlängen bleiben offen, bis du sie zeichnest oder misst." },
};

function helpCamera(): string {
  const T = "0;0.12;0.36;0.44;0.7;0.76;0.92;1";
  return svgFrame(
    // Hauswand mit Außengerät, davor das Handy
    `<rect x="6" y="8" width="150" height="112" fill="#e7e0d4" stroke="#b9ae9b"/><rect x="6" y="120" width="248" height="28" fill="#c9d3c0"/>` +
    dev(38, 106, "AG 1", "#37474f") +
    `<path d="M60 104 H120 V40" fill="none" stroke="#1565c0" stroke-width="4" stroke-dasharray="124" stroke-dashoffset="124">${anim("stroke-dashoffset", "124;124;64;64;0;0;0;0", T)}</path>` +
    `<circle cx="120" cy="40" r="7" fill="none" stroke="#c62828" stroke-width="3" opacity="0">${anim("opacity", "0;0;0;0;0;1;1;1", T)}</circle>` +
    // Mittelpunkt der Kamera
    `<g>${move("60 104;60 104;120 104;120 104;120 40;120 40;120 40;120 40", T)}<circle r="9" fill="none" stroke="#f57c00" stroke-width="2.5"/><circle r="2" fill="#f57c00"/></g>` +
    // Handy mit laufendem Maß
    `<rect x="172" y="12" width="74" height="126" rx="10" fill="#1a1f26"/><rect x="178" y="22" width="62" height="104" rx="4" fill="#dfe6ee"/>` +
    `<g>${anim("opacity", "1;1;1;0;0;0;0;0", T)}<rect x="184" y="46" width="50" height="20" rx="9" fill="#ffd166"/>${txt(190, 60, "2,40 m", 11, "#1b1400", 700)}</g>` +
    `<g opacity="0">${anim("opacity", "0;0;0;1;1;0;0;0", T)}<rect x="184" y="46" width="50" height="20" rx="9" fill="#ffd166"/>${txt(190, 60, "4,90 m", 11, "#1b1400", 700)}</g>` +
    `<g opacity="0">${anim("opacity", "0;0;0;0;0;1;1;1", T)}<rect x="181" y="46" width="56" height="20" rx="9" fill="#c62828"/>${txt(184, 60, "Loch 1", 10, "#fff", 700)}</g>` +
    `<rect x="184" y="100" width="50" height="18" rx="6" fill="#2f7be0"/>${txt(195, 113, "Punkt", 10, "#fff", 700)}`,
    "Aufmaß mit der Kamera: Punkt am Außengerät setzen, Kamera an der Wand entlangziehen, Durchbruch setzen");
}

function helpDevices(): string {
  const tiles = [["AG", "#37474f"], ["WG", "#1565c0"], ["KS", "#1565c0"], ["DG", "#1565c0"], ["KG", "#1565c0"], ["KP", "#00838f"]];
  let t = `<rect x="20" y="12" width="220" height="62" rx="6" fill="#fff" stroke="#c9ced6"/>${txt(28, 26, "Geräte", 10, "#333", 700)}`;
  tiles.forEach(([n, c], i) => {
    const x = 28 + i * 35;
    t += `<rect x="${x}" y="32" width="30" height="34" rx="4" fill="#f6f7f9" stroke="${c}" stroke-width="1.5"/>${txt(x + 7, 53, n, 9, c, 700)}`;
  });
  // gewählte Kachel leuchtet, dann steht das Gerät im Plan
  t += `<rect x="63" y="32" width="30" height="34" rx="4" fill="none" stroke="#f57c00" stroke-width="2.5" opacity="0">${anim("opacity", "0;0;1;1;0", "0;0.3;0.32;0.55;0.6")}</rect>`;
  t += `<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.75;0.78;1")}${dev(170, 112, "WG 1")}</g>`;
  t += `<g>${move("200 130;74 50;74 50;170 112;170 112", "0;0.28;0.5;0.72;1")}${CURSOR}</g>` + ripple(76, 52, 0.3) + ripple(172, 114, 0.74);
  return svgFrame(t, "Geräte: Übersicht öffnet sich, Gerät antippen, dann im Plan setzen");
}

/** Größe antippen, dann den Verlauf zeichnen; cable = Kabelkanal statt Leitung */
function helpLine(cable: boolean): string {
  const chips = cable ? ["60×45", "80×60", "110×75"] : ['1/4"+3/8"', '1/4"+1/2"', '3/8"+5/8"'], d = "M46 124H150V92H214", col = cable ? "#8a9098" : "#1565c0", draw = (off: number, c: string, w: number) => `<path d="${d}" transform="translate(${off} ${off})" fill="none" stroke="${c}" stroke-width="${w}" stroke-dasharray="204" stroke-dashoffset="204">${anim("stroke-dashoffset", "204;204;0;0", "0;0.4;0.8;1")}</path>`;
  return svgFrame(`<rect x="20" y="10" width="220" height="48" rx="6" fill="#fff" stroke="#c9ced6"/>${txt(28, 24, cable ? "Kabelkanal" : "Klimaleitung", 10, "#333", 700)}`
    + chips.map((t, i) => `<rect x="${28 + i * 69}" y="31" width="63" height="20" rx="5" fill="#f0f3f6" stroke="#c9ced6"/>${txt(59 + i * 69, 45, t, 9, "#333", 600, 'text-anchor="middle"')}`).join("")
    + `<rect x="28" y="31" width="63" height="20" rx="5" fill="none" stroke="#f57c00" stroke-width="2.5" opacity="0">${anim("opacity", "0;0;1;1", "0;0.22;0.25;1")}</rect>`
    + dev(34, 124, "AG 1", "#37474f") + dev(226, 92, "WG 1") + draw(0, col, cable ? 11 : 3.5) + (cable ? draw(0, "#1565c0", 2.5) : draw(5, "#6a1b9a", 2.5))
    + `<g>${move("210 70;60 42;60 42;46 124;150 124;150 92;214 92;214 92", "0;0.2;0.32;0.4;0.6;0.66;0.8;1")}${CURSOR}</g>` + ripple(60, 42, 0.22), `${cable ? "Kabelkanal" : "Klimaleitung"}: Größe antippen, dann Punkt für Punkt zeichnen`);
}

function helpLive(): string {
  const screen = (x: number, w: number, name: string) => `<rect x="${x}" y="34" width="${w}" height="84" rx="6" fill="#fff" stroke="#6b7480" stroke-width="2"/>${txt(x + w / 2, 132, name, 9, "#4a5562", 600, 'text-anchor="middle"')}`;
  const pipe = "M0 60 H46 V26 H72", at = "0;0.35;1";
  return svgFrame(
    `<rect x="92" y="6" width="76" height="20" rx="4" fill="#24603c" stroke="#43c46a"/>${txt(130, 20, "Gemeinsam", 10, "#fff", 700, 'text-anchor="middle"')}` +
    screen(18, 104, "du am PC") + screen(166, 62, "Kollege am Handy") +
    // Leitung entsteht links und erscheint gleich darauf rechts
    `<path d="${pipe}" transform="translate(32 42)" fill="none" stroke="#1565c0" stroke-width="3.5" stroke-dasharray="140" stroke-dashoffset="140">${anim("stroke-dashoffset", "140;0;0", at)}</path>` +
    `<path d="${pipe}" transform="translate(174 50) scale(0.62)" fill="none" stroke="#1565c0" stroke-width="5" stroke-dasharray="140" stroke-dashoffset="140">${anim("stroke-dashoffset", "140;140;0;0", "0;0.08;0.43;1")}</path>` +
    // Gerät vom Handy erscheint am PC
    `<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.6;0.63;1")}<rect x="190" y="92" width="24" height="14" rx="2" fill="#fff" stroke="#2e9e57" stroke-width="2"/></g>` +
    `<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.7;0.73;1")}<rect x="66" y="92" width="36" height="16" rx="2" fill="#fff" stroke="#2e9e57" stroke-width="2"/></g>` +
    `<g>${move("20 104;66 68;92 68;92 68;20 104", "0;0.2;0.35;0.6;1")}${CURSOR}</g>` + ripple(202, 99, 0.6),
    "Gemeinsam: eine am PC gezeichnete Leitung erscheint sofort am Handy, ein am Handy gesetztes Gerät am PC");
}

function helpDrill(): string {
  const wall = (op: string, name: string, x: number, l: string, r: string) => `<g opacity="0">${anim("opacity", op, "0;0.05;0.45;0.5;0.95;1")}<rect x="30" y="34" width="180" height="78" fill="#eceff1" stroke="#455a64" stroke-width="1.5"/><path d="M22 112 H218" stroke="#263238" stroke-width="3"/>${txt(120, 26, name, 10, "#1565c0", 700, 'text-anchor="middle"')}<circle cx="${x}" cy="58" r="6" fill="#fff" stroke="#c62828" stroke-width="2.5"/><path d="M${x} 64 V126 M30 122 H210 M30 116 V128 M210 116 V128" stroke="#0d47a1" stroke-width="1.2" fill="none"/>${txt((30 + x) / 2, 136, l, 9, "#0d47a1", 700, 'text-anchor="middle"')}${txt((210 + x) / 2, 136, r, 9, "#0d47a1", 700, 'text-anchor="middle"')}</g>`;
  return svgFrame(wall("0;1;1;0;0;0", "Von innen", 72, "links", "rechts") + wall("0;0;0;1;1;0", "Von außen", 168, "links", "rechts"), "Bohrplan: dieselbe Bohrung von innen und von außen, mit Maßen bis zu den Ecken");
}
function helpNet(): string {
  const chip = (x: number, w: number, t: string) => `<rect x="${x}" y="34" width="${w}" height="13" rx="6" fill="#eef1f5" stroke="#c9ced6"/>${txt(x + w / 2, 43.5, t, 7.5, "#333", 600, 'text-anchor="middle"')}`;
  return svgFrame(
    `<rect x="8" y="6" width="74" height="19" rx="4" fill="#2b3139"/>${txt(45, 19, "Leitungsnetz", 9, "#fff", 600, 'text-anchor="middle"')}` +
    // Übersicht links
    `<g opacity="0">${anim("opacity", "0;0;1;1", "0;0.18;0.22;1")}<rect x="6" y="29" width="92" height="112" rx="6" fill="#fff" stroke="#9aa3ad"/>${chip(10, 40, "2 Systeme")}${chip(53, 41, "1 Kreuzung")}` +
    `<rect x="10" y="53" width="84" height="20" rx="4" fill="#fff" stroke="#1565c0"/>${txt(16, 66, "Kälte 1 · 12,4 m", 8.5, "#1565c0", 700)}` +
    `<rect x="10" y="77" width="84" height="20" rx="4" fill="#fff" stroke="#00838f"/>${txt(16, 90, "KON 1 · 6,1 m", 8.5, "#00838f", 700)}</g>` +
    // gewähltes System leuchtet
    `<path d="M128 50 H228 M178 50 V84" fill="none" stroke="#ffb300" stroke-width="13" stroke-linecap="round" opacity="0">${anim("opacity", "0;0;0.6;0.6", "0;0.48;0.53;1")}</path>` +
    `<path d="M150 118 V30" fill="none" stroke="#00838f" stroke-width="3" stroke-dasharray="7 4"/><path d="M140 50 H160" stroke="#fff" stroke-width="10"/>` +
    `<path d="M128 50 H228 M178 50 V84" fill="none" stroke="#1565c0" stroke-width="3.5"/><circle cx="178" cy="50" r="5" fill="#1565c0" stroke="#fff" stroke-width="1.5"/>` +
    dev(122, 50, "AG 1", "#37474f") + dev(232, 50, "WG 1") + dev(178, 94, "WG 2") +
    // Pfeil in Fließrichtung
    `<g>${move("160 50;212 50;212 50", "0;0.6;1")}<path d="M-5 -5 L6 0 L-5 5 Z" fill="#fff" stroke="#1565c0" stroke-width="1.6"/></g>` +
    `<g>${move("100 120;40 18;40 18;60 66;60 66", "0;0.15;0.3;0.46;1")}${CURSOR}</g>` + ripple(44, 18, 0.18) + ripple(60, 66, 0.48),
    "Leitungsnetz: Übersicht öffnen, System antippen, das ganze System leuchtet im Plan");
}

export const CMD_HELP_PLAN: Record<string, HelpStep> = {
  ...KLIMA_HELP,
  ...ELEKTRO_HELP,
  appkunde: { id: "appkunde", title: "Kunde zuordnen", text: "Wähle den Kunden aus deiner Betriebs-App und gib dem Plan einen Namen. Danach siehst du den Plan mit einem kleinen Bild beim Kunden und öffnest ihn von dort auf jedem Gerät. Oben links bringt dich „Zurück zu …“ wieder zum Kunden, der Plan wird dabei gespeichert.", why: "Alles zu einem Kunden liegt an einem Ort: Termine, Angebote, Rechnungen und der Plan.", important: "Dein Kunde sieht den Plan nicht. Änderungen speichern sich von selbst in deinem Konto.", svg: helpAppCustomer },
  kunde: { id: "kunde", title: "Kundenübersicht", text: "Eine Seite für deinen Kunden: Plan, 3D, was schon erledigt ist und was noch offen ist. Du hakst ab, tippst auf „Aktualisieren“, und er sieht es unter demselben Link.", why: "Der Kunde weiß immer, wie weit ihr seid, und muss nicht nachfragen.", important: "Preise, Stückliste, Notizen, Personal und Messwerte sieht er nie.", svg: helpCustomer },
  korb: { id: "korb", title: "Warenkorb", text: "Zeichne die Klimaleitung und tipp auf „Warenkorb“. Zuerst sagst du, wo das Außengerät hinkommt und ob das Kondenswasser von selbst abläuft. Du bekommst passende Konsolen und Pumpen vorgeschlagen, von günstig bis zur besten Lösung. Danach siehst du das KlimaSET oder die einzelnen Leitungen aus dem Shop, mit Länge und Preis. Kabelkanal steht darunter für sich. Wähle ab, was du nicht brauchst, oder nimm eine andere Ausführung. Dann tippst du auf „In den Warenkorb“. Bist du im Shop als Gewerbekunde angemeldet, stehen hier gleich deine eigenen Preise, netto und mit Rabatt.", why: "Die Längen kommen aus deinem Plan, du musst nichts zusammenrechnen oder suchen.", important: "Ohne deinen Tipp kommt nichts in den Warenkorb. Prüfe die Längen vor der Bestellung. Der Shop bekommt nur Artikel und Mengen, nicht deinen Plan.", svg: helpCart },
  bohrplan: {
    id: "bohrplan", title: "Bohrplan",
    text: "„Bohrplan“ antippen: Für jede Stelle, an der eine Leitung durch eine Wand geht, siehst du die Wand von vorne mit den Maßen zum Anreißen. Wechsle zwischen den beiden Wandseiten und speichere alles als PDF.",
    why: "Innen und außen sind links und rechts vertauscht, und die Ecken liegen anders. Hier stimmt jede Seite für sich.",
    important: "Maße kommen nur aus dem Plan, vor dem Bohren nachmessen. Leitungen in der Wand, Statik und Brandschutz prüft das Programm nicht.",
    svg: helpDrill,
  },
  net: {
    id: "net", title: "Leitungsnetz",
    text: "„Leitungsnetz“ antippen: Du siehst alle Systeme mit Länge und Geräten, dazu Abzweige, Kreuzungen, Richtungs- und Höhenwechsel und Durchbrüche. Ein Tipp auf eine Zeile zeigt die Stelle im Plan. Enden von Leitungen rasten beim Zeichnen von selbst an Geräten, Formteilen und Leitungen derselben Art ein.",
    why: "Verbundene Leitungen gehen beim Verschieben mit, und Formteile landen von selbst in der Stückliste.",
    important: "Hohle Pfeile sind berechnete Fließrichtungen, gefüllte hast du eingetragen. Höhen und Maße werden nie geschätzt.",
    svg: helpNet,
  },
  connect: {
    id: "connect", title: "Verbinden",
    text: "„Verbinden“ antippen: Geräte ohne Leitung werden rot umrandet, offene Leitungsenden blinken orange – auf der Ebene, die du gerade siehst. Oben stehen alle Geräte ohne Leitung; ein Name führt direkt zum Gerät.",
    why: "So bleibt kein Gerät ohne Anschluss und keine Leitung endet im Nichts.",
    important: "Außen-, Innen- und alle anderen Geräte brauchen eine Leitung, die Kondensatpumpe nicht. Nochmal antippen oder Esc beendet die Prüfung.",
    svg: helpConnect,
  },
  heatpipe: {
    id: "heatpipe", title: "Heizungsrohr",
    text: "„Heizungsrohr“ antippen, Vorlauf oder Rücklauf und die Größe wählen, dann den Verlauf im Plan Punkt für Punkt antippen. An Wänden rastet die Leitung ein und läuft daran entlang. Soll sie hindurch, tipp auf die andere Seite der Wand: Dann steht „Wanddurchbruch“ daneben. Danach fragt das Menü, ob das zweite Rohr gleich daneben mitläuft.",
    why: "Aus den gezeichneten Rohren kommt die Länge für die Stückliste.",
    important: "Welche Größe passt, zeigt „Heizung planen“ bei „Rohre“. Mit „offen lassen“ bleibt das Maß leer.",
    svg: helpHeatPipe,
  },
  pipe: {
    id: "pipe", title: "Klimaleitung",
    text: "„Klimaleitung“ antippen, Doppelleitung oder Einzelleitung und die Größe wählen, dann den Verlauf im Plan Punkt für Punkt antippen. Danach fragt das Menü, was mitläuft, zum Beispiel Kondensat, Strom oder Kabelkanal. Trifft sie auf eine andere Klimaleitung, wählst du: eigene Leitung bis zum Außengerät oder Abzweig. In einem Haus mit mehreren Geschossen führt der Knopf „↑ Obergeschoss“ neben dem Punkt die Leitung ins nächste Geschoss.",
    why: "Deine Wahl bleibt als Standard gespeichert. Die Größe steht gleich an jeder neuen Leitung. Eine Doppelleitung ist in der Stückliste eine Position, einzelne Rohre stehen getrennt.",
    important: "Welche Größe richtig ist, steht in der Anleitung vom Gerät. Das Programm rechnet sie nicht aus. Mit „offen lassen“ bleibt das Maß leer.",
    svg: () => helpLine(false),
  },
  cable: {
    id: "cable", title: "Kabelkanal",
    text: "„Kabelkanal“ antippen, Größe wählen, dann den Verlauf antippen. Danach kannst du sagen, welche Leitungen darin liegen.",
    why: "Breite und Höhe stehen gleich am Kanal, in 3D und in der Stückliste.",
    important: "Ob alle Leitungen mit Dämmung hineinpassen, bitte beim Hersteller vom Kanal nachsehen. Eigene Größen merkt sich das Programm auf diesem Gerät.",
    svg: () => helpLine(true),
  },
  ownpart: {
    id: "ownpart", title: "Eigenes Teil einsetzen", svg: helpOwnPart,
    text: "„Eigenes Teil“ antippen und wählen, woher es kommt: aus dem 3D-CAD, aus den Baugruppen oder als STEP- oder STL-Datei. Dann im Plan an die richtige Stelle tippen.",
    why: "Selbst gebaute Halter, Rahmen oder ganze Baugruppen stehen in echter Größe im Plan, in der 3D-Ansicht und in der Stückliste.",
    important: "Der Pfeil im Plan zeigt nach vorn. Nach dem Setzen lässt sich das Teil drehen, die Höhe steht rechts beim Gerät.",
  },
  house: {
    id: "house", title: "Aus der Gebäudeplanung", svg: helpHouse,
    text: "Holt dein Haus aus der Gebäudeplanung: Jedes Geschoss wird ein Blatt mit Wänden, Türen, Fenstern und Räumen. Oben über dem Plan wechselst du das Geschoss.",
    why: "Leitungen und Geräte von hier erscheinen in der Gebäudeplanung im Grundriss, in 3D und in der Kollisionsprüfung, und Geräte von dort hier.",
    important: "Wände, Türen und Fenster änderst du in der Gebäudeplanung.",
  },
  devices: {
    id: "devices", title: "Geräte",
    text: "„Geräte“ antippen: Eine Übersicht mit allen Gerätearten erscheint. Gerät antippen, dann im Plan an die richtige Stelle tippen.",
    why: "So findest du jedes Gerät auf einen Blick, ohne in einer Liste zu suchen.",
    important: "Nach dem Setzen fragt das Menü nach Drehung, Größe und Konsole. Beim Außengerät sagst du zuerst, wie viele Innengeräte dran sollen.",
    svg: helpDevices,
  },
  heating: {
    id: "heating", title: "Heizung planen", svg: heatStep(HOME, 82, 60, `${pill(156, 40, 96, "8,6 kW")}${pill(156, 84, 96, "23 Teile", "#9ccaff")}`, "Haus antippen, die Heizung wird Schritt für Schritt geplant"),
    text: "Tippe ins Haus oder auf einen Schritt. Am besten beginnst du mit den Räumen, dann rechnet sich alles Weitere von selbst. Du kannst jederzeit zwischen den Schritten springen.",
    why: "Von der Heizlast bis zur Stückliste an einer Stelle, ohne etwas doppelt einzutippen.",
    important: "Die Vorgaben sind Richtwerte. Den Nachweis nach Norm macht der Fachbetrieb.",
  },
  ...HEAT_STEPS,
  camera: {
    id: "camera", title: "Maß nehmen mit Kamera",
    text: "Am genauesten ist „Wand für Wand“: Länge, Breite und Höhe mit dem Laser messen und eintippen, dann von jeder Wand ein Foto machen und die Raumecken darin zeigen. Fenster, Türen, Geräte und Durchbrüche ziehst du im Foto an ihre Stelle. Ohne Foto geht es auch: Wand antippen und Breite, Höhe und Lage eintippen. Eine oder zwei Wände genügen, wenn die Leitung nur dort entlanggeht. Mit „Nächsten Raum anhängen“ setzt du Raum für Raum das Stockwerk zusammen: Plus an der Wand antippen und die Maße eintippen. „Weiter mit der Kamera“: Tippe an, wo du stehst, und zieh die gelben Punkte im Bild in die echten Ecken, oben oder unten. Danach liegt alles richtig. Schneller, aber ungenauer: die Ecken nacheinander anzielen, einmal umdrehen und die eine Wand nachmessen, die orange leuchtet. Oder zuerst eine Wand mit Maßen zeigen, gut für draußen. Dann die Leitung: am Außengerät oder vor der Wand hinstellen, bis zur Bodenkante der Wand zielen und „Wand“ antippen. Dann das Handy einfach hochziehen, die Länge läuft mit. „Abbiegen“ für Ecken, „Durch die Wand“ für den nächsten Raum, am Ende „Gerät setzen“ und „Fertig“. Bei einem Durchbruch zeigst du die linke und rechte Ecke der Wand, auf der anderen Seite noch einmal. In einem gemeinsamen Raum sehen die anderen alles live mitwachsen, auch in 3D. Im Plan berichtigt „Maße anpassen“ einzelne Längen, „Weiter messen“ führt zurück in die Kamera.",
    why: "Aus dem Aufmaß entstehen Plan, 3D-Ansicht und Stückliste, Angebot und Rechnung rechnen damit weiter.",
    important: "Kameramaße sind ungefähr, wichtige Längen bitte nachmessen und eintippen. Ohne nachgemessene Wand kann der Maßstab ungenau sein. Erkannte Türen und Fenster bitte prüfen, ein Schrank kann genauso aussehen. Das Kamerabild bleibt auf deinem Gerät. Zahlen im Bild sind Beispiele.",
    svg: helpCamera,
  },
  stand: {
    id: "stand", title: "Standort setzen", svg: helpStand,
    text: "Tippe im Grundriss auf die Stelle, an der du vor Ort stehst. Auf dem Handy startest du dort den Kameramodus und zielst einmal auf zwei Ecken. Liegen die gelben Linien neben den Wänden, zieh die Punkte mit dem Finger in die echten Ecken. Danach zeigst du nur noch, wo die Leitung lang soll. Um Ecken geht sie von selbst, „Durch die Wand“ führt in den nächsten Raum oder durch die Decke ins nächste Stockwerk. Mit „Wände“ blendest du die Wände aus dem Plan im Kamerabild ein und aus. Fehlt im Plan ein Fenster oder eine Tür, tippe auf „Fenster oder Tür zeigen“ und ziele auf zwei Ecken schräg gegenüber. Nimm die Mauerkante, nicht den Rahmen: Der liegt weiter hinten, und das Fenster würde zu schmal. Die Maße siehst du gleich und kannst sie mit dem Laser genauer eintippen. Hast du Ebenen angelegt, rastet die Leitung auf deren Höhe ein. Stehen auf einer Ebene Wände, zählt sie als Stockwerk, und der Punkt gehört zu dem, das du gerade ansiehst.",
    why: "Du bereitest den Besuch am PC vor und machst mit dem Handy im selben Raum genau dort weiter. Längen, Ecken und Wanddicken kommen aus dem Plan.",
    important: "Der Plan braucht einen Maßstab und Wände, gezeichnet oder erkannt. Stimmt der Grundriss nicht mit dem Haus überein, stimmt auch das Aufmaß nicht. Wichtige Maße bitte nachmessen.",
  },
  live: {
    id: "live", title: "Gemeinsam",
    text: "„Gemeinsam“ antippen und einen Raum anlegen. Du bekommst zwei Links: einen zum Mitarbeiten und einen nur zum Ansehen. Alle zeichnen gleichzeitig am selben Plan, mit Chat und Sprechen. Jeder sucht sich Blatt und Ebene selbst aus. „Rückgängig“ nimmt nur deine eigenen Schritte zurück.",
    why: "Büro und Baustelle sehen sofort denselben Stand – kein Hin- und Herschicken von Dateien.",
    important: "Plan, Grundrisse und Fotos liegen dafür verschlüsselt auf dem bkbCAD-X-Server (Cloudflare), der Schlüssel steht im Link. Angebote, Rechnungen und deine Firmendaten werden nicht geteilt. Dein eigener Plan bleibt unberührt und ist nach „Verlassen“ wieder da.",
    svg: helpLive,
  },
  building: {
    id: "building", title: "Gebäudeelemente",
    text: "Oben auf der Zeichenfläche Wand, Tür, Fenster oder Decke wählen. Wand: Rechteck, rund oder Kontur aufziehen, danach fragt ein kleines Fenster „Wie hoch soll die Wand sein?“. Tür und Fenster rasten an der Wand ein; die Leertaste dreht die Öffnungsrichtung der Tür.",
    why: "Mit Wänden, Türen und Decken siehst du in der 3D-Ansicht, wo Leitungen durch Wände und Decken gehen – dort sind Bohrungen bzw. Durchbrüche einzuplanen.",
    important: "Tür: Standard 90 × 220 cm, änderbar. Fenstermaße sind freiwillig (sonst gestrichelter Platzhalter). Die Decke bekommt eine eigene, grüne Ebene. Doppelklick auf ein Element: Maße ändern.",
    svg: helpBuilding,
  },
  smart: {
    id: "smart", title: "Smart Assistent",
    text: "Sag zuerst, was du baust: Single-Split, Multisplit oder VRV. Stehen die Geräte im Plan, trägst du ihre Höhen ein, und das Programm schlägt den Weg an der Wand entlang vor. Passt er nicht, zieh grob, wo er laufen soll, oder tipp auf die Wand, durch die es gehen soll. Den gelben Punkt für das senkrechte Stück schiebst du an die richtige Stelle.",
    why: "Du musst nicht jeden Punkt selbst setzen, und die Längen stehen sofort da. Bei VRV setzt der Assistent Abzweiger und Rohrgrößen und prüft die Grenzen.",
    important: "Das Programm kennt nur, was im Plan steht. Prüf vor dem Bohren, ob in der Wand Leitungen oder Stahlträger liegen. Kondensat braucht Gefälle, sonst eine Pumpe.",
    svg: helpSmart,
  },
  roof: {
    id: "roof", title: "Dachschräge",
    text: "Tipp auf die niedrige Wand, von der das Dach ansteigt. Trag die Höhe an der Wand, die Dachneigung und die Raumhöhe oben ein. Mit dem Haken bekommt die Wand gegenüber dieselbe Schräge, dann ist es ein Satteldach. Zeichnest du danach eine Leitung mit zwei Höhen, bietet das Programm „Unter dem Dach entlang“ an.",
    why: "Du siehst sofort, ob die Leitung unter das Dach passt, und die Länge stimmt.",
    important: "Miss Höhe und Neigung vor Ort nach. Sparren, Dämmung und Dachfenster kennt das Programm nicht. Ändern kannst du die Schräge jederzeit, indem du die Wand antippst.",
    svg: helpRoof,
  },
  sketch: {
    id: "sketch", title: "Haus aufzeichnen",
    text: "Zieh die Wände grob mit dem Finger oder der Maus: erst außen herum, dann die Wände dazwischen. Das Programm macht gerade Wände daraus. Danach gibst du die Breite vom Haus und die Wandstärken ein. Zum Schluss ziehst du Türen und Fenster in die Wände.",
    why: "Du kannst sofort planen, auch wenn es keinen Grundriss gibt.",
    important: "Die Breite macht den Maßstab, die Tiefe kommt aus der Skizze. Miss sie nach und ändere sie, wenn sie nicht stimmt. Schräge und runde Wände zeichnest du über „Gebäudeelemente“.",
    svg: helpSketch,
  },
  "heat-sketch": {
    id: "heat-sketch", title: "Heizung zeichnen",
    text: "Mal mit Finger, Stift oder Maus in den Plan. Tipp an eine Wand, dann kommt dort der Verteiler oder ein Heizkörper hin. Zieh grob einen Strich, daraus wird die Hauptleitung mit Vor- und Rücklauf. Mach einen Kringel in einen Raum, dann legt sich die Fußbodenheizung. Kritzel über etwas, um es zu löschen. Du siehst immer erst die Vorschau und tippst auf „Passt“.",
    why: "Du zeichnest schnell mit, und alles hängt gleich richtig zusammen. Neue Heizkörper suchen sich selbst den kürzesten Weg.",
    important: "Der Plan braucht Wände. Die Größe von Rohren und Heizkörpern bleibt offen, bis du sie einträgst. Mit einem Stift zeichnet nur der Stift, der Finger verschiebt den Plan. Zwei Finger vergrößern.",
    svg: helpHeatSketch,
  },
  freihand: {
    id: "freihand", title: "Freihand",
    text: "Zieh die Leitung grob mit dem Finger oder der Maus. Das Programm legt sie gerade an die Wände und nennt Länge und Bögen. Setzt du am Ende wieder an, geht sie weiter. Mit „Hoch oder runter“ trägst du die Höhen ein, schiebst den gelben Punkt an die Stelle und wählst senkrecht oder schräg. Bei schräg drehst du den grünen Pfeil auf den Winkel.",
    why: "So zeichnest du auf der Baustelle schnell mit, ohne jeden Punkt genau zu treffen.",
    important: "Am Handy steht der Plan beim Zeichnen fest. Tipp oben auf das Schloss, um ihn zu verschieben. Drehst du zwei Finger, geht die 3D-Ansicht auf. Den Winkel änderst du später, indem du die Leitung antippst.",
    svg: helpFree,
  },
  planphoto: {
    id: "planphoto", title: "Plan fotografieren",
    text: "Leg den Papierplan flach hin und fotografiere ihn so, dass alle vier Ecken zu sehen sind. Das Programm findet das Blatt und zieht es gerade. Sitzt der Rahmen nicht, zieh die weißen Punkte auf die Ecken. Danach fährst du ein bekanntes Maß nach und lässt die Wände erkennen oder fährst sie selbst nach.",
    why: "Du brauchst keinen Scanner und keine PDF vom Architekten.",
    important: "Nicht im eigenen Schatten fotografieren und nah genug herangehen, dann sind auch dünne Wände scharf. Maße aus einem Foto sind ungefähr, bitte an einem zweiten Maß prüfen. Das Foto bleibt auf deinem Gerät.",
    svg: helpPlanPhoto,
  },
  detect: {
    id: "detect", title: "Aus Grundriss zeichnen",
    text: "Grundriss einfügen (PDF, Bild oder Foto vom Papierplan, möglichst gerade von oben) und den Maßstab festlegen. Dann „Aus Grundriss zeichnen“ antippen: Wände, Türen und Fenster erscheinen gelb und schräg im Raum. Wandhöhe eintippen: Die Wände wachsen mit. Ziehen dreht die Ansicht. Falsches im Plan antippen: Tür → Fenster → weglassen, Wand → weglassen. Fehlt eine Wand, fährst du sie mit „Wand nachfahren“ einfach entlang: Sie rastet auf der Linie ein. Dann „Übernehmen“. Bei großen Plänen (Halle, Bürohaus) kannst du mit „Nur ein Bereich“ einen Rahmen ziehen. Liegen auf der Ebene schon alte Wände, ersetzt sie ein Haken im Fenster.",
    why: "Du musst den Grundriss nicht mehr von Hand nachzeichnen.",
    important: "Betten, Sofas, Schränke, Küchen, Treppen, Regale und Maschinen werden nicht als Wände gezeichnet. Die Erkennung läuft nur auf deinem Gerät. Längen und Breiten sind aus dem Bild gemessen, bitte an einem Maß prüfen. Türhöhe: Standard 220 cm. Fensterhöhe und Brüstung bleiben offen.",
    svg: helpDetect,
  },
  view3d: {
    id: "view3d", title: "3D-Ansicht",
    text: "Ab zwei Ebenen leuchtet „3D-Ansicht“ gold-gelb. Anklicken zeigt den ganzen Plan räumlich: drehen (auch von unten), zoomen, verschieben. Wände und Decken blendest du oben aus und ein. Ebenen und Maße liegen als kleine Laschen am Rand: antippen oder aufschieben.",
    why: "So siehst du auf einen Blick, wie die Leitungen über die Ebenen laufen und wo sie durch Wände oder Decken gehen.",
    important: "Hier kann man nichts verändern – nur ansehen. Wände vor einer Leitung werden fast durchsichtig. Esc oder „Schließen“ führt zurück.",
    svg: help3d,
  },
};
