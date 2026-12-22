/**
 * Richtwerte für die Fußbodenheizung. Alles sind Vorgaben, die man ändern kann, keine Auslegung nach Norm:
 * Heizlast, Bodenbelag und Pumpe rechnet der Fachbetrieb. Woher die Werte kommen, steht in SOURCES und in der Oberfläche.
 */
export interface FloorPipe { id: string; outer: number; wall: number; /** größte Kreislänge als Vorgabe in m */ max: number; hint: string }
export const FLOOR_PIPES: FloorPipe[] = [
  // 14 × 2: aus 16 × 2 umgerechnet (gleicher Druckverlust, Länge ~ Innendurchmesser^1,73), kein Herstellerwert
  { id: "14x2", outer: 14, wall: 2, max: 70, hint: "kleine Räume, wenig Aufbau" },
  { id: "16x2", outer: 16, wall: 2, max: 100, hint: "am häufigsten" },
  { id: "17x2", outer: 17, wall: 2, max: 115, hint: "etwas längere Kreise" },
  { id: "20x2", outer: 20, wall: 2, max: 140, hint: "große Flächen" },
];
export const pipeName = (p: FloorPipe): string => `${p.outer} × ${p.wall}`;
export interface Spacing { mm: number; name: string; hint: string }
export const SPACINGS: Spacing[] = [
  { mm: 100, name: "10 cm", hint: "Bad, viel Glas, Altbau" },
  { mm: 150, name: "15 cm", hint: "Wohnräume" },
  { mm: 200, name: "20 cm", hint: "sehr gut gedämmt" },
];
/** Rohr zur Wand (mm) */
export const WALL_GAP = 50;
/** kleinster Biegeradius als Vielfaches des Außendurchmessers */
export const BEND = 5;
/** Zuschlag beim Bestellen */
export const SPARE = 0.05;
/** ab hier braucht der Estrich eine Bewegungsfuge */
export const SCREED = { area: 40, side: 8 };

export interface Source { text: string; name: string; url: string }
export const SOURCES: Source[] = [
  { text: "Rohre mindestens 5 cm von der Wand, je Heizkreis höchstens 250 mbar Druckverlust, im Wohnraum höchstens 30 cm Abstand", name: "Uponor, Planungsgrundlagen", url: "https://brandportal.uponor.com/m/19769cf862d8a19a/original/Uponor-TI-planning-principles-UFHC-GER.pdf" },
  { text: "Kleinster Bogen 5 × Rohrdurchmesser, Fugen im Estrich ab 40 m² oder 8 m Seitenlänge, Rohrbedarf je m²", name: "TECEfloor, Technische Information", url: "https://www.tece.com/sites/default/files/media-documents/main/2026-05/TI_TECEfloor_2024-2_DE_1.pdf" },
  { text: "Heizkreis 16 × 2: 80 bis 100 m, 17 × 2: 100 bis 120 m, 20 × 2: bis 140 m; 5 bis 10 % Zuschlag", name: "mctherm, Ratgeber Heizrohr", url: "https://mctherm.de/en/pages/ratgeber-heizrohr-fussbodenheizung-berechnen" },
  { text: "Bei hoher Heizlast müssen die Kreise kürzer sein (16 × 2 bei 50 W/m² und 20 cm Abstand etwa 80 m)", name: "fussbodenheizungverlegeplan.de", url: "https://fussbodenheizungverlegeplan.de/ratgeber/heizkreis-laenge-planen" },
  { text: "Schnecke: warmes und kühleres Rohr liegen abwechselnd nebeneinander, der Boden wird gleichmäßig warm", name: "SBZ Monteur", url: "https://www.sbz-monteur.de/sites/default/files/sbzm_pdf/file_355197.pdf" },
  { text: "10 cm für Bad und Altbau, 15 cm als Standard, 20 cm für gut gedämmte Häuser", name: "Ingenieurbüro Krause, Rechner nach DIN EN 1264", url: "https://www.das-ingenieurbuero.com/rechner/flaechenheizung/" },
];
