/**
 * Hilfstypen zum Platzieren eines Kennzeichens (Logo oder Text) auf einem Blatt.
 * Früher für das Betreiber-Wasserzeichen; heute nur noch für das eigene Firmenlogo
 * des Anwenders (siehe branding.ts). Es gibt kein Wasserzeichen des Betreibers mehr.
 */
export type WatermarkPosition = "center" | "top-left" | "top-right" | "bottom-left" | "bottom-right";

export interface WatermarkConfig {
  version: 1;
  type: "image" | "text";
  image?: string;
  text?: string;
  position: WatermarkPosition;
  /** Breite auf dem Blatt in mm */
  widthMm: number;
  /** Deckkraft 0,05 … 1 */
  opacity: number;
}

/** Export-fertiges Kennzeichen. */
export interface Watermark {
  config: WatermarkConfig;
  imageDataUrl?: string;
  imageFormat?: "PNG" | "JPEG";
  aspect: number;
}

/** Verständliche Fehlermeldung beim Export. */
export class WatermarkError extends Error {}
