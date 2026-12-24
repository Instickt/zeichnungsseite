/**
 * Schrift für Text in der 3D-Skizze: PT Sans (SIL Open Font License 1.1), mit der Anwendung ausgeliefert –
 * kein Nachladen aus dem Internet. Dieselbe Datei wird in der Ansicht (Umriss als SVG-Pfad) und im CAD-Kern
 * (Körper) verwendet, damit Vorschau und Teil übereinstimmen.
 * Schrifthöhe = Höhe der Großbuchstaben (Versalhöhe, wie ISO 3098 „h“).
 */
import type { Font } from "opentype.js";
import fontUrl from "@fontsource/pt-sans/files/pt-sans-latin-400-normal.woff?url";

export const TEXT_FONT_URL: string = fontUrl;
export const TEXT_FONT_NAME = "PT Sans";

let font: Font | null = null;
let loading: Promise<Font> | null = null;

export function textFont(): Font | null { return font; }
export function setTextFont(f: Font): void { font = f; }
export function loadTextFont(): Promise<Font> {
  loading ??= Promise.all([import("opentype.js"), fetch(TEXT_FONT_URL).then((r) => {
    if (!r.ok) throw new Error("Schriftdatei konnte nicht geladen werden");
    return r.arrayBuffer();
  })]).then(([{ parse }, b]) => (font = parse(b)));
  loading.catch(() => { loading = null; });
  return loading;
}

/** Verhältnis Versalhöhe / Schriftgröße (em). */
export function capRatio(f: Font): number {
  const cap = (f.tables.os2 as { sCapHeight?: number } | undefined)?.sCapHeight;
  return (cap && cap > 0 ? cap : 0.7 * f.unitsPerEm) / f.unitsPerEm;
}
/** Schriftgröße (em in mm) für eine Versalhöhe in mm. */
export function fontSizeFor(f: Font, capH: number): number { return capH / capRatio(f); }

/** Zeichen, die es in der Schrift nicht gibt (Leerzeichen zählen nicht). */
export function missingChars(f: Font, text: string): string[] {
  const out: string[] = [];
  for (const ch of text) if (ch.trim() && f.charToGlyphIndex(ch) === 0 && !out.includes(ch)) out.push(ch);
  return out;
}

/** Breite des Textes in mm bei Versalhöhe capH. */
export function textWidth(f: Font, text: string, capH: number): number {
  return f.getAdvanceWidth(text, fontSizeFor(f, capH));
}

/** Umriss als SVG-Pfad in Skizzen-Zeichenkoordinaten (u, −v); (x, y) = Anfang der Grundlinie. */
export function textPathData(f: Font, text: string, x: number, y: number, capH: number): string {
  return f.getPath(text, x, -y, fontSizeFor(f, capH)).toPathData(3);
}
