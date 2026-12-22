/**
 * Gängige Handelsgrößen zum schnellen Auswählen. Nur Auswahlhilfe: Ob eine Größe passt, rechnet das Programm nicht aus,
 * und jede andere Größe lässt sich von Hand eintragen.
 */
import { sizesFor as klimaSizes } from "../klima/presets";
import type { PipeKind } from "./model";

export interface PipeSize { text: string; diameter: number }
const cu = (d: number, s: number): PipeSize => ({ text: `Cu ${String(d).replace(".", ",")}×${String(s).replace(".", ",")}`, diameter: d });
const WATER = [cu(15, 1), cu(18, 1), cu(22, 1), cu(28, 1.5), cu(35, 1.5), cu(42, 1.5), cu(54, 2), ...[[16, 2], [20, 2], [26, 3], [32, 3]].map(([d, s]) => ({ text: `Verbundrohr ${d}×${s}`, diameter: d }))];
const DRAIN = [32, 40, 50, 75, 90, 110, 125, 160].map((d) => ({ text: `DN ${d}`, diameter: d }));

/** Kurzform für den Plan: 3/8" (Cu 9,52×0,8) wird zu 3/8" */
export const shortSize = (t: string): string => t.replace(/(\d") \(Cu [^)]*\)/g, "$1");

export function sizesFor(k: PipeKind): PipeSize[] {
  // dieselben Größen wie beim Zeichnen, damit eine Größe überall gleich heißt
  if (k.startsWith("kaelte") || k === "kondensat") return klimaSizes(k).map((s) => ({ text: s.text, diameter: s.d! }));
  if (k === "abwasser") return DRAIN;
  if (k === "elektro") return [];
  return WATER;
}
export function materialsFor(k: PipeKind | "luft" | "kabel"): string[] {
  if (k === "luft") return ["Stahl verzinkt", "Edelstahl", "Aluflex", "Kunststoff"];
  if (k === "kabel") return ["PVC", "Stahlblech verzinkt", "Aluminium"];
  if (k.startsWith("kaelte")) return ["Kupfer", "Kupfer vorisoliert"];
  if (k === "kondensat") return ["PVC", "PP (HT-Rohr)", "PE-Schlauch"];
  if (k === "abwasser") return ["PP (HT-Rohr)", "PVC (KG-Rohr)", "Guss"];
  if (k === "elektro") return ["NYM-J 3×1,5", "NYM-J 5×1,5", "NYM-J 3×2,5", "NYM-J 5×2,5", "Steuerleitung geschirmt"];
  return ["Kupfer", "Edelstahl", "C-Stahl", "Mehrschichtverbundrohr", "Stahl"];
}
/** gängige Durchmesser runder Luftleitungen in mm */
export const ROUND_DUCTS = [100, 125, 160, 200, 250, 315, 400, 500];
