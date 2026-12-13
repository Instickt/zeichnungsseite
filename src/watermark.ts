/**
 * Wasserzeichen des Betreibers.
 *
 * Die Einstellungen liegen als Datei `public/wasserzeichen/config.json` (plus
 * optional ein Logo-Bild) im Projekt und werden mit der Webseite ausgeliefert.
 * Besucher können sie nicht ändern – geändert wird nur im Projekt (Repository).
 *
 * Ohne gültiges Wasserzeichen ist KEIN Export möglich (es gibt keinen
 * Export-Weg, der das Wasserzeichen umgeht).
 */
import { escapeXml } from "./sheetSvg";

export type WatermarkPosition = "center" | "top-left" | "top-right" | "bottom-left" | "bottom-right";
export const POSITIONS: { id: WatermarkPosition; label: string }[] = [
  { id: "center", label: "Mitte" },
  { id: "top-left", label: "Oben links" },
  { id: "top-right", label: "Oben rechts" },
  { id: "bottom-left", label: "Unten links" },
  { id: "bottom-right", label: "Unten rechts" },
];

export interface WatermarkConfig {
  version: 1;
  type: "image" | "text";
  /** Dateiname des Bildes im Ordner `wasserzeichen/` (PNG oder JPEG) */
  image?: string;
  text?: string;
  position: WatermarkPosition;
  /** Breite auf dem Blatt in mm */
  widthMm: number;
  /** Deckkraft 0,05 … 1 */
  opacity: number;
}

/** Geladenes, export-fertiges Wasserzeichen. */
export interface Watermark {
  config: WatermarkConfig;
  /** nur bei Bild: data:-URL, Format und Seitenverhältnis (Höhe/Breite) */
  imageDataUrl?: string;
  imageFormat?: "PNG" | "JPEG";
  aspect: number;
}

export class WatermarkError extends Error {}

/** Prüft eine Konfiguration und liefert verständliche Fehlermeldungen. */
export function validateConfig(raw: unknown): WatermarkConfig {
  if (!raw || typeof raw !== "object") throw new WatermarkError("Die Wasserzeichen-Konfiguration ist kein gültiges JSON-Objekt.");
  const c = raw as Record<string, unknown>;
  if (c.version !== 1) throw new WatermarkError("Unbekannte Version der Wasserzeichen-Konfiguration (erwartet: 1).");
  if (c.type !== "image" && c.type !== "text") throw new WatermarkError("„type“ muss „image“ oder „text“ sein.");
  if (c.type === "image" && (typeof c.image !== "string" || !/^[\w.-]+\.(png|jpe?g)$/i.test(c.image))) {
    throw new WatermarkError("Für ein Bild-Wasserzeichen muss „image“ ein Dateiname wie „logo.png“ oder „logo.jpg“ sein.");
  }
  if (c.type === "text" && (typeof c.text !== "string" || c.text.trim() === "")) {
    throw new WatermarkError("Für ein Text-Wasserzeichen muss „text“ angegeben sein.");
  }
  if (!POSITIONS.some((p) => p.id === c.position)) throw new WatermarkError("„position“ ist ungültig (erlaubt: center, top-left, top-right, bottom-left, bottom-right).");
  if (typeof c.widthMm !== "number" || !(c.widthMm >= 5 && c.widthMm <= 400)) throw new WatermarkError("„widthMm“ muss eine Zahl zwischen 5 und 400 sein.");
  if (typeof c.opacity !== "number" || !(c.opacity >= 0.05 && c.opacity <= 1)) throw new WatermarkError("„opacity“ muss zwischen 0,05 und 1 liegen.");
  return {
    version: 1,
    type: c.type,
    image: c.type === "image" ? (c.image as string) : undefined,
    text: c.type === "text" ? (c.text as string).trim() : undefined,
    position: c.position as WatermarkPosition,
    widthMm: c.widthMm,
    opacity: c.opacity,
  };
}

export function detectImageFormat(bytes: Uint8Array): "PNG" | "JPEG" | null {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "PNG";
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "JPEG";
  return null;
}

function toDataUrl(bytes: Uint8Array, mime: string): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(bin)}`;
}

async function imageAspect(dataUrl: string): Promise<number> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  if (!img.naturalWidth) throw new WatermarkError("Das Wasserzeichen-Bild hat keine Breite.");
  return img.naturalHeight / img.naturalWidth;
}

/** Text-Seitenverhältnis: Schrifthöhe / Textbreite, gemessen mit Helvetica/Arial. */
export function textAspect(text: string): number {
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return 1 / (text.length * 0.55);
  ctx.font = "100px Helvetica, Arial, sans-serif";
  return 100 / Math.max(ctx.measureText(text).width, 1);
}

/** Baut ein Wasserzeichen aus Konfiguration + (optional) Bilddaten. */
export async function prepareWatermark(config: WatermarkConfig, imageBytes?: Uint8Array): Promise<Watermark> {
  if (config.type === "text") return { config, aspect: textAspect(config.text!) };
  if (!imageBytes || imageBytes.length === 0) throw new WatermarkError(`Das Wasserzeichen-Bild „${config.image}“ fehlt oder ist leer.`);
  const fmt = detectImageFormat(imageBytes);
  if (!fmt) throw new WatermarkError(`„${config.image}“ ist kein PNG- oder JPEG-Bild.`);
  const dataUrl = toDataUrl(imageBytes, fmt === "PNG" ? "image/png" : "image/jpeg");
  return { config, imageDataUrl: dataUrl, imageFormat: fmt, aspect: await imageAspect(dataUrl) };
}

/** Lädt das Wasserzeichen von der eigenen Webseite (gleicher Server, keine Dritten). */
export async function loadWatermark(baseUrl: string): Promise<Watermark> {
  const dir = new URL("wasserzeichen/", baseUrl);
  let res: Response;
  try {
    res = await fetch(new URL("config.json", dir), { cache: "no-cache" });
  } catch {
    throw new WatermarkError("Die Wasserzeichen-Einstellungen konnten nicht geladen werden (keine Verbindung zur Webseite).");
  }
  if (!res.ok) throw new WatermarkError(`Die Wasserzeichen-Einstellungen fehlen auf dem Server (wasserzeichen/config.json, Fehler ${res.status}).`);
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new WatermarkError("wasserzeichen/config.json ist kein gültiges JSON.");
  }
  const config = validateConfig(json);
  if (config.type === "text") return prepareWatermark(config);
  const imgRes = await fetch(new URL(config.image!, dir), { cache: "no-cache" }).catch(() => null);
  if (!imgRes || !imgRes.ok) throw new WatermarkError(`Das Wasserzeichen-Bild „${config.image}“ wurde auf dem Server nicht gefunden.`);
  return prepareWatermark(config, new Uint8Array(await imgRes.arrayBuffer()));
}

/** Abstand zum Blattrand: innerhalb des Zeichnungsrahmens (links 20 mm Heftrand, sonst 10 mm) plus 3 mm. */
export const WATERMARK_MARGIN = { left: 23, right: 13, top: 13, bottom: 13 };

/** Lage des Wasserzeichens auf dem Blatt (mm, Ursprung oben links). */
export function placeWatermark(sheetW: number, sheetH: number, wm: Watermark): { x: number; y: number; w: number; h: number } {
  const m = WATERMARK_MARGIN;
  let w = wm.config.widthMm;
  let h = w * wm.aspect;
  // nie größer als das Blatt abzüglich Rand
  const maxW = sheetW - m.left - m.right, maxH = sheetH - m.top - m.bottom;
  const k = Math.min(1, maxW / w, maxH / h);
  w *= k;
  h *= k;
  const pos = wm.config.position;
  const x = pos === "center" ? (sheetW - w) / 2 : pos.endsWith("left") ? m.left : sheetW - m.right - w;
  const y = pos === "center" ? (sheetH - h) / 2 : pos.startsWith("top") ? m.top : sheetH - m.bottom - h;
  return { x, y, w, h };
}

/** SVG-Fragment für Vorschau und SVG-Export. Trägt eine eindeutige Kennung zur Prüfung. */
export function watermarkSvg(sheetW: number, sheetH: number, wm: Watermark): string {
  const r = placeWatermark(sheetW, sheetH, wm);
  const op = wm.config.opacity;
  if (wm.config.type === "image") {
    return `<g id="betreiber-wasserzeichen" data-watermark="image" opacity="${op}"><image x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" preserveAspectRatio="none" href="${wm.imageDataUrl}" xlink:href="${wm.imageDataUrl}"/></g>`;
  }
  // Grundlinie so, dass die Schrifthöhe ≈ h ist
  return `<g id="betreiber-wasserzeichen" data-watermark="text" opacity="${op}"><text x="${r.x}" y="${r.y + r.h * 0.8}" font-size="${r.h}" font-family="Helvetica, Arial, sans-serif" textLength="${r.w}" lengthAdjust="spacingAndGlyphs" fill="#000">${escapeXml(wm.config.text!)}</text></g>`;
}
