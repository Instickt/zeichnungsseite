/**
 * Eigenes Firmenlogo des Anwenders („White-Label“).
 *
 * Der Anwender lädt einmal sein Logo hoch und trägt seinen Firmennamen ein. Beides
 * erscheint NUR in dem, was er erzeugt (Zeichnung, Plan, Kühllast-Bericht,
 * Angebot/Rechnung) – nie auf der Webseite selbst; Programmname und -logo bleiben unverändert.
 *
 * Gespeichert wird nur im Browser auf diesem Gerät (localStorage) – im selben
 * Eintrag wie die Firmendaten von „Angebot / Rechnung“, damit alles zusammenpasst.
 * Nichts wird hochgeladen.
 */
export const K_COMPANY = "bkbcadx-company-v1";

export interface Brand {
  name: string;
  /** data:-URL (PNG/JPEG) oder leer */
  logo: string;
  logoFormat: "PNG" | "JPEG" | "";
  /** Höhe / Breite */
  logoAspect: number;
}

export function loadBrand(s: Storage = localStorage): Brand {
  const b: Brand = { name: "", logo: "", logoFormat: "", logoAspect: 0.4 };
  try {
    const c = JSON.parse(s.getItem(K_COMPANY) ?? "null");
    if (c && typeof c === "object") {
      if (typeof c.name === "string") b.name = c.name.trim();
      if (typeof c.logo === "string" && /^data:image\/(png|jpeg);base64,/.test(c.logo) && (c.logoFormat === "PNG" || c.logoFormat === "JPEG")) {
        b.logo = c.logo; b.logoFormat = c.logoFormat;
        if (typeof c.logoAspect === "number" && c.logoAspect > 0) b.logoAspect = c.logoAspect;
      }
    }
  } catch { /* leer lassen */ }
  return b;
}

/** Speichert Name und Logo; übrige Firmendaten bleiben erhalten. */
export function saveBrand(b: Brand, s: Storage = localStorage): string | null {
  try {
    let c: Record<string, unknown> = {};
    try { const raw = JSON.parse(s.getItem(K_COMPANY) ?? "null"); if (raw && typeof raw === "object") c = raw; } catch { /* neu anlegen */ }
    c.name = b.name.trim();
    c.logo = b.logo; c.logoFormat = b.logoFormat; c.logoAspect = b.logoAspect;
    s.setItem(K_COMPANY, JSON.stringify(c));
    return null;
  } catch {
    return "Konnte nicht gespeichert werden (Speicher des Browsers voll? Bitte ein kleineres Logo wählen).";
  }
}

export function hasBrand(b: Brand): boolean { return !!b.logo || !!b.name; }

/** Rechteck (mm) so in eine Box einpassen, dass das Seitenverhältnis bleibt; rechtsbündig, senkrecht mittig. */
export function fitRight(box: { x: number; y: number; w: number; h: number }, aspect: number): { x: number; y: number; w: number; h: number } {
  let w = box.w, h = w * aspect;
  if (h > box.h) { h = box.h; w = h / aspect; }
  return { x: box.x + box.w - w, y: box.y + (box.h - h) / 2, w, h };
}

/** Logo-Datei lesen, auf höchstens 800 px Breite verkleinern, als PNG/JPEG-data:-URL. */
export async function prepareLogo(file: File): Promise<{ dataUrl: string; format: "PNG" | "JPEG"; aspect: number }> {
  if (file.size > 8 * 1024 * 1024) throw new Error("Das Logo ist zu groß (höchstens 8 MB).");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("Das Bild konnte nicht gelesen werden (PNG, JPG oder SVG verwenden).")); img.src = url; });
    const w0 = img.naturalWidth || 400, h0 = img.naturalHeight || 160;
    const k = Math.min(1, 800 / w0);
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(w0 * k)); cv.height = Math.max(1, Math.round(h0 * k));
    cv.getContext("2d")!.drawImage(img, 0, 0, cv.width, cv.height);
    const png = file.type !== "image/jpeg";
    return { dataUrl: cv.toDataURL(png ? "image/png" : "image/jpeg", 0.9), format: png ? "PNG" : "JPEG", aspect: cv.height / cv.width };
  } finally { URL.revokeObjectURL(url); }
}
