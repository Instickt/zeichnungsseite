/** Speichern und Laden der Kühllast-Abschätzung – nur lokal (Datei bzw. Browser-Speicher). */
import type { CoolingResult } from "./calc";
import { emptyInput, type CoolingInput } from "./model";

export const AUTOSAVE_KEY = "zeichnungsseite:kuehllast";

export interface CoolingFile {
  format: "zeichnungsseite-kuehllast";
  version: 1;
  savedAt: string;
  input: CoolingInput;
  /** Ergebnis zum Zeitpunkt des Speicherns (nur zur Dokumentation) */
  result: CoolingResult | null;
}

export function serializeCooling(input: CoolingInput, result: CoolingResult | null, now = new Date()): string {
  const file: CoolingFile = { format: "zeichnungsseite-kuehllast", version: 1, savedAt: now.toISOString(), input, result };
  return JSON.stringify(file, null, 2);
}

const NUM_KEYS: (keyof CoolingInput)[] = [
  "area", "height", "persons", "volume", "latitude", "gValue", "uWindow", "devicesW", "lightingW", "otherW",
  "outdoorAir", "airChange", "tInside", "rhInside", "tOutside", "safetyPercent",
];
const STR_KEYS: (keyof CoolingInput)[] = ["roomName", "usage", "location", "presence", "ventilationNote", "usageTimes", "notes", "glazing", "shadingType", "shading"];

/** Liest eine gespeicherte Datei; unbekannte oder fehlerhafte Felder werden leer gelassen. */
export function parseCooling(text: string): { input: CoolingInput; hadResult: boolean } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("Die Datei ist kein gültiges JSON.");
  }
  const f = raw as Partial<CoolingFile>;
  if (!f || f.format !== "zeichnungsseite-kuehllast" || !f.input) throw new Error("Das ist keine Kühllast-Datei (.kuehllast.json).");
  const src = f.input as unknown as Record<string, unknown>;
  const out = emptyInput() as unknown as Record<string, unknown>;
  for (const k of NUM_KEYS) out[k] = typeof src[k] === "number" && Number.isFinite(src[k]) ? src[k] : null;
  for (const k of STR_KEYS) if (typeof src[k] === "string") out[k] = src[k];
  out.exterior = Array.isArray(src.exterior) ? src.exterior.filter((x) => typeof x === "string") : [];
  out.roofExterior = src.roofExterior === true;
  out.noWindows = src.noWindows === true;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  out.windows = Array.isArray(src.windows)
    ? src.windows.map((w: Record<string, unknown>, i: number) => ({ id: String(w.id ?? `f${i}`), orientation: String(w.orientation ?? "S"), count: num(w.count), width: num(w.width), height: num(w.height) }))
    : [];
  out.components = Array.isArray(src.components)
    ? src.components.map((c: Record<string, unknown>, i: number) => ({
        id: String(c.id ?? `b${i}`), kind: String(c.kind ?? "aussenwand"), orientation: typeof c.orientation === "string" ? c.orientation : "",
        area: num(c.area), u: num(c.u), adjacentTemp: num(c.adjacentTemp), adjacentState: typeof c.adjacentState === "string" ? c.adjacentState : "",
      }))
    : [];
  return { input: out as unknown as CoolingInput, hadResult: !!f.result };
}

export function coolingFilename(input: CoolingInput, ext: string, today: string): string {
  const base = (input.roomName || "kuehllast").replace(/ß/g, "ss").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^\w-]+/g, "_").replace(/^_+|_+$/g, "") || "kuehllast";
  return `${base}_${today}.${ext}`;
}
