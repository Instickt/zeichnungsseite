/**
 * Werkstoffwerte für die FEM-Analyse. Alles Richtwerte bei Raumtemperatur (Normangabe bzw. übliche Herstellerangaben);
 * maßgeblich ist immer das Zeugnis bzw. Datenblatt des eigenen Materials. Jeder Wert lässt sich unter „Eigener Werkstoff“ ändern.
 * fw = Wechselfestigkeit : Zugfestigkeit nach FKM-Richtlinie (0 = dafür kein allgemeiner Wert).
 */
import type { FemWerkstoff } from "./typen";

const w = (gruppe: string, name: string, E: number, nu: number, rho: number, alpha: number, k: number, cp: number, re: number, rm: number, fw: number, quelle: string, sproede = false): FemWerkstoff & { gruppe: string } =>
  ({ gruppe, name, E, nu, rho, alpha, k, cp, re, rm, fw, quelle, ...(sproede ? { sproede: true } : {}) });

const H = "übliche Herstellerangaben";
export const FEM_WERKSTOFFE: (FemWerkstoff & { gruppe: string })[] = [
  w("Stahl", "Baustahl S235JR", 210000, 0.3, 7.85, 12, 54, 460, 235, 360, 0.45, "EN 10025-2, bis 16 mm Dicke"),
  w("Stahl", "Baustahl S355J2", 210000, 0.3, 7.85, 12, 50, 460, 355, 470, 0.45, "EN 10025-2, bis 16 mm Dicke"),
  w("Stahl", "C45 normalgeglüht", 210000, 0.3, 7.85, 11.5, 46, 470, 305, 580, 0.45, "EN 10083-2, 16 bis 100 mm"),
  w("Stahl", "C45 vergütet", 210000, 0.3, 7.85, 11.5, 46, 470, 430, 650, 0.45, "EN 10083-2, 16 bis 40 mm"),
  w("Stahl", "42CrMo4 vergütet", 210000, 0.3, 7.85, 11.5, 43, 470, 650, 900, 0.45, "EN 10083-3, 40 bis 100 mm"),
  w("Edelstahl", "Edelstahl 1.4301", 200000, 0.3, 7.9, 16, 15, 500, 190, 500, 0.4, "EN 10088-3, Stabstahl geglüht"),
  w("Edelstahl", "Edelstahl 1.4404", 200000, 0.3, 8, 16, 15, 500, 200, 500, 0.4, "EN 10088-3, Stabstahl geglüht"),
  w("Aluminium", "Aluminium EN AW-6060 T66", 70000, 0.33, 2.7, 23.4, 200, 900, 150, 195, 0.3, "EN 755-2, über 3 mm Wand"),
  w("Aluminium", "Aluminium EN AW-6082 T6", 70000, 0.33, 2.7, 23.4, 170, 900, 260, 310, 0.3, "EN 755-2, über 5 mm Wand"),
  w("Aluminium", "Aluminium EN AW-7075 T6", 71000, 0.33, 2.8, 23.4, 130, 860, 460, 530, 0.3, "EN 485-2 bzw. EN 755-2, Richtwert"),
  w("Guss", "Grauguss EN-GJL-250", 110000, 0.26, 7.2, 11.7, 48, 460, 0, 250, 0.34, "EN 1561, Probestab 30 mm", true),
  w("Guss", "Sphäroguss EN-GJS-400-15", 169000, 0.275, 7.1, 12.5, 36, 515, 250, 400, 0.34, "EN 1563, bis 30 mm Wand"),
  w("Buntmetall, Titan", "Messing CuZn39Pb3", 97000, 0.35, 8.47, 21, 123, 377, 250, 430, 0, "EN 12164 (R430), Kupferinstitut"),
  w("Buntmetall, Titan", "Kupfer Cu-ETP halbhart", 127000, 0.34, 8.93, 17, 390, 386, 200, 250, 0, "EN 13601 (R250), Kupferinstitut"),
  w("Buntmetall, Titan", "Titan Ti-6Al-4V", 114000, 0.34, 4.43, 8.6, 6.7, 550, 828, 895, 0, "Grade 5 geglüht, " + H),
  w("Kunststoff", "PA 6 (luftfeucht)", 1500, 0.4, 1.14, 90, 0.25, 1700, 45, 45, 0, H),
  w("Kunststoff", "POM-C", 2800, 0.37, 1.41, 110, 0.31, 1500, 65, 65, 0, H),
  w("Kunststoff", "PE-HD", 1000, 0.42, 0.95, 180, 0.4, 1900, 25, 25, 0, H),
  w("3D-Druck", "PLA gedruckt", 2600, 0.36, 1.24, 70, 0.13, 1800, 0, 35, 0, "grober Richtwert, quer zu den Schichten deutlich weniger", true),
  w("3D-Druck", "PETG gedruckt", 1900, 0.38, 1.27, 60, 0.2, 1200, 35, 40, 0, "grober Richtwert, quer zu den Schichten deutlich weniger"),
];
export const WERKSTOFF_LEER: FemWerkstoff = { name: "Eigener Werkstoff", E: 0, nu: 0.3, rho: 0, alpha: 0, k: 0, cp: 0, re: 0, rm: 0, fw: 0, quelle: "eigene Angabe" };
export const findeWerkstoff = (name: string, eigen?: FemWerkstoff): FemWerkstoff | null => (name === "eigen" ? eigen ?? null : FEM_WERKSTOFFE.find((x) => x.name === name) ?? null);
/** passender Vorschlag zum Werkstoff, der beim Teil schon gewählt ist (Körper → Werkstoff) */
export function vorschlag(name: string): string {
  const n = name.toLowerCase();
  const p: [RegExp, string][] = [[/s235|unlegiert|^stahl/, "Baustahl S235JR"], [/1\.4301/, "Edelstahl 1.4301"], [/1\.4404/, "Edelstahl 1.4404"], [/6060|6082|alumin/, "Aluminium EN AW-6060 T66"], [/messing|cuzn/, "Messing CuZn39Pb3"], [/kupfer/, "Kupfer Cu-ETP halbhart"], [/pa 6/, "PA 6 (luftfeucht)"], [/pom/, "POM-C"], [/pe-hd/, "PE-HD"]];
  return n ? p.find(([r]) => r.test(n))?.[1] ?? "" : "";
}
/** spezifische Grenze für die statische Sicherheit: Streckgrenze, bei spröden Werkstoffen Zugfestigkeit */
export const grenze = (x: FemWerkstoff): { wert: number; name: string } => (x.sproede || !x.re ? { wert: x.rm, name: "Zugfestigkeit" } : { wert: x.re, name: "Streckgrenze" });
