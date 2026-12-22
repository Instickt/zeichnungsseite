/**
 * Hinweis „So geht’s“ zu den Knöpfen oben in der Leitungsplanung (rechts in der Leiste, mit bewegtem Bild).
 * Eigene SVG-Animationen; Zahlen und Namen darin sind Beispiele.
 */
import { CURSOR, anim, move, ripple, svgFrame, txt, type HelpStep } from "../guide";
import { help3d, helpBuilding, helpDetect } from "./buildingHelp";
import { KLIMA_HELP } from "../klima/help";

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
  pipe: {
    id: "pipe", title: "Klimaleitung",
    text: "„Klimaleitung“ antippen, Doppelleitung oder Einzelleitung und die Größe wählen, dann den Verlauf im Plan Punkt für Punkt antippen. Danach fragt das Menü, was mitläuft, zum Beispiel Kondensat, Strom oder Kabelkanal.",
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
  devices: {
    id: "devices", title: "Geräte",
    text: "„Geräte“ antippen: Eine Übersicht mit allen Gerätearten erscheint. Gerät antippen, dann im Plan an die richtige Stelle tippen.",
    why: "So findest du jedes Gerät auf einen Blick, ohne in einer Liste zu suchen.",
    important: "Nach dem Setzen fragt das Menü an der Maus nach Drehung, Größe und Konsole.",
    svg: helpDevices,
  },
  camera: {
    id: "camera", title: "Maß nehmen mit Kamera",
    text: "Am Außengerät oder vor der Wand hinstellen, bis zur Bodenkante der Wand zielen und „Wand“ antippen. Dann das Handy einfach hochziehen, die Länge läuft mit. „Abbiegen“ für Ecken, „Durch die Wand“ für den nächsten Raum, am Ende „Gerät setzen“ und „Fertig“. Mit „Raum aufnehmen“ zielst du freiwillig auf die Ecken unten und eine oben, dann steht der ganze Raum. In einem gemeinsamen Raum sehen die anderen alles live mitwachsen, auch in 3D. Im Plan berichtigt „Maße anpassen“ einzelne Längen, „Weiter messen“ führt zurück in die Kamera.",
    why: "Aus dem Aufmaß entstehen Plan, 3D-Ansicht und Stückliste, Angebot und Rechnung rechnen damit weiter.",
    important: "Kameramaße sind ungefähr, wichtige Längen bitte nachmessen und eintippen. Vor dem ersten Messen gleichst du das Handy einmal am Zollstock ab. Die Wände in der 3D-Ansicht sind nur Anschauung, ihre Länge und Höhe sind nicht gemessen. Das Kamerabild bleibt auf deinem Gerät. Zahlen im Bild sind Beispiele.",
    svg: helpCamera,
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
  detect: {
    id: "detect", title: "Aus Grundriss zeichnen",
    text: "Grundriss einfügen (PDF oder Bild) und den Maßstab festlegen. Dann „Aus Grundriss zeichnen“ antippen: Wände, Türen und Fenster erscheinen gelb und schräg im Raum. Wandhöhe eintippen: Die Wände wachsen mit. Ziehen dreht die Ansicht. Falsches im Plan antippen: Tür → Fenster → weglassen, Wand → weglassen. Dann „Übernehmen“.",
    why: "Du musst den Grundriss nicht mehr von Hand nachzeichnen.",
    important: "Die Erkennung läuft nur auf deinem Gerät. Längen und Breiten sind aus dem Bild gemessen, bitte an einem Maß prüfen. Türhöhe: Standard 220 cm. Fensterhöhe und Brüstung bleiben offen.",
    svg: helpDetect,
  },
  view3d: {
    id: "view3d", title: "3D-Ansicht",
    text: "Ab zwei Ebenen leuchtet „3D-Ansicht“ gold-gelb. Anklicken zeigt den ganzen Plan räumlich: drehen (auch von unten), zoomen, verschieben. Ebenen, Wände und Decken lassen sich aus- und einblenden.",
    why: "So siehst du auf einen Blick, wie die Leitungen über die Ebenen laufen und wo sie durch Wände oder Decken gehen.",
    important: "Hier kann man nichts verändern – nur ansehen. Wände vor einer Leitung werden fast durchsichtig. Esc oder „Schließen“ führt zurück.",
    svg: help3d,
  },
};
