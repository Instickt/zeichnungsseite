/**
 * Was zu einer Heizung mit Luft-Wasser-Wärmepumpe gehört: neutrale Liste ohne Marken und Preise.
 * „immer“ und „je nach Haus“ ist ein Vorschlag aus den Antworten; Größe und Auswahl legt der Fachbetrieb fest.
 */
import type { DeviceKind } from "../plan/model";
import type { SmallKind } from "./devices3d";

export interface Setup { /** Wasserleitung (Monoblock) oder Kältemittelleitung (Split) ins Haus */ split: boolean; water: boolean; floor: boolean; radiators: boolean }
export const SETUP0: Setup = { split: false, water: true, floor: true, radiators: false };
export type Need = "ja" | "je" | "nein";
export type Group = "Draußen" | "Technikraum" | "Sicherheit und sauberes Wasser" | "Warmwasser" | "Wärme im Raum" | "Regelung und Strom";
export interface Part {
  id: string;
  group: Group;
  name: string;
  /** wofür, in einem Satz */
  text: string;
  need(s: Setup): Need;
  /** wann man es braucht, falls „je nach Haus“ */
  when?: string;
  unit?: "m";
  /** steht als Gerät im Plan */
  device?: DeviceKind;
  /** eigenes Bild */
  look?: DeviceKind | SmallKind;
}
const ja = (): Need => "ja", je = (): Need => "je";
const dev = (id: DeviceKind, group: Group, name: string, text: string, need: Part["need"], when?: string): Part => ({ id, group, name, text, need, when, device: id, look: id });
export const PARTS: Part[] = [
  dev("waermepumpe", "Draußen", "Wärmepumpe (Außeneinheit)", "Holt Wärme aus der Außenluft. Mit dem Kältemittel Propan (R290) am Boden mindestens 1 m Abstand zu Fenstern, Türen und Lichtschächten.", ja),
  { id: "fundament", group: "Draußen", name: "Fundament oder Bodenkonsole", text: "Fest, eben und waagerecht, damit nichts wackelt oder brummt.", need: ja },
  { id: "kondensat", group: "Draußen", name: "Kondensatablauf", text: "Im Winter taut das Gerät ab. Das Wasser braucht ein frostfreies Rohr, mindestens 50 mm.", need: ja },
  { id: "begleitheizung", group: "Draußen", name: "Heizband für den Kondensatablauf", text: "Hält den Ablauf bei Frost offen.", need: je, when: "wenn der Ablauf frei liegt" },
  { id: "erdleitung", group: "Draußen", name: "Gedämmte Leitung ins Haus", text: "Vor- und Rücklauf zwischen Wärmepumpe und Technikraum.", need: (s) => (s.split ? "nein" : "ja"), unit: "m" },
  { id: "kaeltemittel", group: "Draußen", name: "Kältemittelleitung", text: "Saug- und Flüssigkeitsleitung zwischen Außen- und Inneneinheit. Nur mit Kälteschein.", need: (s) => (s.split ? "ja" : "nein"), unit: "m" },
  { id: "frostschutz", group: "Draußen", name: "Frostschutzventil", text: "Lässt das Wasser ab, wenn bei Stromausfall Frost droht.", need: (s) => (s.split ? "nein" : "je"), when: "wenn Heizungswasser nach draußen geht" },
  dev("wp-innen", "Technikraum", "Inneneinheit", "Pumpe, Regelung und oft auch der Heizstab in einem Gehäuse.", (s) => (s.split ? "ja" : "je"), "manche Geräte haben alles draußen"),
  dev("pufferspeicher", "Technikraum", "Pufferspeicher", "Speichert Heizwasser, damit die Wärmepumpe nicht ständig an- und ausgeht.", je, "nicht jede Anlage braucht einen"),
  { id: "pumpengruppe", group: "Technikraum", name: "Pumpengruppe", text: "Umwälzpumpe mit Thermometern und Absperrung, auf Wunsch mit Mischer.", need: (s) => (s.floor && s.radiators ? "ja" : "je"), when: "bei mehreren Heizkreisen oder mit Pufferspeicher", look: "pumpengruppe" },
  { id: "umschaltventil", group: "Technikraum", name: "Umschaltventil", text: "Schaltet zwischen Heizung und Warmwasser um.", need: (s) => (s.water ? "ja" : "nein"), look: "umschaltventil" },
  { id: "heizstab", group: "Technikraum", name: "Heizstab", text: "Hilft an sehr kalten Tagen. In vielen Geräten schon eingebaut.", need: je, when: "wenn nicht schon eingebaut" },
  { id: "sicherheitsgruppe", group: "Sicherheit und sauberes Wasser", name: "Sicherheitsgruppe", text: "Sicherheitsventil, Manometer und Entlüfter für den Heizkreis.", need: ja, look: "sicherheitsgruppe" },
  dev("ausdehnungsgefaess", "Sicherheit und sauberes Wasser", "Ausdehnungsgefäß", "Fängt auf, dass sich warmes Wasser ausdehnt. In manchen Geräten schon eingebaut.", ja),
  { id: "kappenventil", group: "Sicherheit und sauberes Wasser", name: "Kappenventil", text: "Damit lässt sich das Ausdehnungsgefäß prüfen und tauschen.", need: ja },
  { id: "schlammabscheider", group: "Sicherheit und sauberes Wasser", name: "Schlammabscheider mit Magnet", text: "Fängt Rost und Schmutz ab, bevor sie in die Wärmepumpe kommen.", need: ja, look: "schlammabscheider" },
  { id: "luftabscheider", group: "Sicherheit und sauberes Wasser", name: "Luftabscheider", text: "Holt Luft aus dem Heizwasser.", need: je, when: "bei größeren Anlagen" },
  { id: "fuellarmatur", group: "Sicherheit und sauberes Wasser", name: "Füllstation mit Systemtrenner", text: "Zum Füllen der Heizung, ohne dass Heizwasser ins Trinkwasser kommt.", need: ja },
  { id: "absperrung", group: "Sicherheit und sauberes Wasser", name: "Absperr- und Entleerungshähne", text: "Damit man einzelne Geräte tauschen kann, ohne alles abzulassen.", need: ja },
  { id: "daemmung", group: "Sicherheit und sauberes Wasser", name: "Rohrdämmung", text: "Für alle warmen Leitungen.", need: ja, unit: "m" },
  dev("warmwasserspeicher", "Warmwasser", "Warmwasserspeicher", "Trinkwasser für Bad und Küche, mit großem Wärmetauscher für die Wärmepumpe.", (s) => (s.water ? "ja" : "nein")),
  { id: "sicherheit-tw", group: "Warmwasser", name: "Sicherheitsgruppe für Trinkwasser", text: "Sicherheitsventil und Rückflussverhinderer am Kaltwasser.", need: (s) => (s.water ? "ja" : "nein") },
  { id: "verbruehschutz", group: "Warmwasser", name: "Verbrühschutz (Mischer)", text: "Mischt zu heißes Wasser herunter.", need: (s) => (s.water ? "je" : "nein"), when: "wenn der Speicher sehr heiß werden kann" },
  { id: "zirkulation", group: "Warmwasser", name: "Zirkulationspumpe", text: "Warmes Wasser kommt sofort, kostet aber Strom und Wärme.", need: (s) => (s.water ? "je" : "nein"), when: "bei langen Wegen zum Bad" },
  dev("heizkreisverteiler", "Wärme im Raum", "Heizkreisverteiler", "Verteilt das Wasser auf die Heizkreise der Fußbodenheizung und stellt die Menge ein.", (s) => (s.floor ? "ja" : "nein")),
  { id: "verteilerschrank", group: "Wärme im Raum", name: "Verteilerschrank", text: "Für den Verteiler, in oder auf der Wand.", need: (s) => (s.floor ? "ja" : "nein") },
  { id: "fbh-daemmung", group: "Wärme im Raum", name: "Dämmplatten und Randstreifen", text: "Kommen unter die Rohre und an den Rand des Estrichs.", need: (s) => (s.floor ? "ja" : "nein") },
  { id: "stellantrieb", group: "Wärme im Raum", name: "Stellantriebe", text: "Öffnen und schließen jeden Heizkreis, je Kreis einer.", need: (s) => (s.floor ? "je" : "nein"), when: "bei Regelung je Raum" },
  { id: "waechter", group: "Wärme im Raum", name: "Temperaturwächter", text: "Schaltet ab, wenn das Wasser für den Estrich zu heiß wird.", need: (s) => (s.floor ? "ja" : "nein") },
  dev("heizkoerper", "Wärme im Raum", "Heizkörper", "Möglichst groß, damit niedrige Wassertemperaturen reichen.", (s) => (s.radiators ? "ja" : "nein")),
  { id: "aussenfuehler", group: "Regelung und Strom", name: "Außenfühler", text: "Misst die Außentemperatur, danach richtet sich die Heizung.", need: ja },
  { id: "raumthermostat", group: "Regelung und Strom", name: "Raumthermostat", text: "Stellt die Temperatur je Raum ein.", need: (s) => (s.floor ? "ja" : "je"), when: "bei Regelung je Raum", look: "raumthermostat" },
  { id: "strom", group: "Regelung und Strom", name: "Eigener Stromanschluss", text: "Eigene Absicherung im Zählerschrank. Nur durch den Elektriker.", need: ja },
  { id: "stromzaehler", group: "Regelung und Strom", name: "Eigener Stromzähler", text: "Zeigt den Verbrauch und ist für einen Wärmepumpentarif nötig.", need: je, when: "für einen günstigeren Stromtarif" },
  { id: "waermezaehler", group: "Regelung und Strom", name: "Wärmemengenzähler", text: "Zeigt, wie viel Wärme aus dem Strom wird.", need: je, when: "wenn nicht schon eingebaut" },
];
export const GROUPS: Group[] = ["Draußen", "Technikraum", "Sicherheit und sauberes Wasser", "Warmwasser", "Wärme im Raum", "Regelung und Strom"];
export const PART_SOURCES = [
  { text: "Bauteile einer Anlage mit Heizkreis und Warmwasser", name: "Viessmann, Anlagenschema", url: "https://community.viessmann.de/viessmann/attachments/viessmann/customers-heatpump-hybrid/79972/1/4804763_2303_03.pdf" },
  { text: "Fundament, Kondensatablauf ab 50 mm, Leitungen ins Haus", name: "Dimplex, Projektierungshandbuch", url: "https://www.dimplex.eu/sites/g/files/emiian586/files/2024-12/Projektierungshandbuch_20241217_DE_final_1.pdf" },
  { text: "Schutzbereich bei Propan", name: "HaustechnikDialog", url: "https://www.haustechnikdialog.de/SHKwissen/3449/Aufstellung-einer-Propan-Waermepumpe" },
  { text: "Pufferspeicher nicht immer nötig, Strom- und Wärmezähler", name: "Verbraucherzentrale", url: "https://www.verbraucherzentrale.de/node/113953" },
];
