/**
 * Hinweis „So geht’s“ zu den Knöpfen oben in der Leitungsplanung (rechts in der Leiste, mit bewegtem Bild).
 * Eigene SVG-Animationen; Zahlen und Namen darin sind Beispiele.
 */
import { CURSOR, anim, move, ripple, svgFrame, txt, type HelpStep } from "../guide";
import { help3d, helpBuilding } from "./buildingHelp";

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

function helpDevices(): string {
  const tiles = [["AG", "#37474f"], ["WG", "#1565c0"], ["KS", "#1565c0"], ["TG", "#1565c0"], ["LG", "#2e7d32"], ["KP", "#00838f"]];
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

export const CMD_HELP_PLAN: Record<string, HelpStep> = {
  connect: {
    id: "connect", title: "Verbinden",
    text: "„Verbinden“ antippen: Geräte ohne Leitung werden rot umrandet, offene Leitungsenden blinken orange – auf der Ebene, die du gerade siehst. Oben stehen alle Geräte ohne Leitung; ein Name führt direkt zum Gerät.",
    why: "So bleibt kein Gerät ohne Anschluss und keine Leitung endet im Nichts.",
    important: "Außen-, Innen- und alle anderen Geräte brauchen eine Leitung, die Kondensatpumpe nicht. Nochmal antippen oder Esc beendet die Prüfung.",
    svg: helpConnect,
  },
  devices: {
    id: "devices", title: "Geräte",
    text: "„Geräte“ antippen: Eine Übersicht mit allen Gerätearten erscheint. Gerät antippen, dann im Plan an die richtige Stelle tippen.",
    why: "So findest du jedes Gerät auf einen Blick, ohne in einer Liste zu suchen.",
    important: "Nach dem Setzen fragt das Menü an der Maus nach Drehung, Größe und Konsole.",
    svg: helpDevices,
  },
  building: {
    id: "building", title: "Gebäudeelemente",
    text: "Oben auf der Zeichenfläche Wand, Tür, Fenster oder Decke wählen. Wand: Rechteck, rund oder Kontur aufziehen, danach fragt ein kleines Fenster „Wie hoch soll die Wand sein?“. Tür und Fenster rasten an der Wand ein; die Leertaste dreht die Öffnungsrichtung der Tür.",
    why: "Mit Wänden, Türen und Decken siehst du in der 3D-Ansicht, wo Leitungen durch Wände und Decken gehen – dort sind Bohrungen bzw. Durchbrüche einzuplanen.",
    important: "Tür: Standard 90 × 220 cm, änderbar. Fenstermaße sind freiwillig (sonst gestrichelter Platzhalter). Die Decke bekommt eine eigene, grüne Ebene. Doppelklick auf ein Element: Maße ändern.",
    svg: helpBuilding,
  },
  view3d: {
    id: "view3d", title: "3D-Ansicht",
    text: "Ab zwei Ebenen leuchtet „3D-Ansicht“ gold-gelb. Anklicken zeigt den ganzen Plan räumlich: drehen (auch von unten), zoomen, verschieben. Ebenen, Wände und Decken lassen sich aus- und einblenden.",
    why: "So siehst du auf einen Blick, wie die Leitungen über die Ebenen laufen und wo sie durch Wände oder Decken gehen.",
    important: "Hier kann man nichts verändern – nur ansehen. Wände vor einer Leitung werden fast durchsichtig. Esc oder „Schließen“ führt zurück.",
    svg: help3d,
  },
};
