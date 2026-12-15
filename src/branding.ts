/**
 * Eigenes Firmenlogo des Anwenders („White-Label“).
 *
 * Der Anwender lädt einmal sein Logo hoch und trägt seinen Firmennamen ein. Beides
 * erscheint dann auf allem, was er erzeugt (Zeichnung, Plan, Kühllast-Bericht,
 * Angebot/Rechnung) und auf Wunsch oben in der Leiste statt des Programmnamens.
 *
 * Gespeichert wird nur im Browser auf diesem Gerät (localStorage) – im selben
 * Eintrag wie die Firmendaten von „Angebot / Rechnung“, damit alles zusammenpasst.
 * Nichts wird hochgeladen.
 */
export const K_COMPANY = "bkbcadx-company-v1";
const K_PREFS = "bkbcadx-branding-v1";

export interface Brand {
  name: string;
  /** data:-URL (PNG/JPEG) oder leer */
  logo: string;
  logoFormat: "PNG" | "JPEG" | "";
  /** Höhe / Breite */
  logoAspect: number;
  /** Firmenname/Logo oben in der Leiste statt „bkbCAD X“ */
  showInBar: boolean;
}

export function loadBrand(s: Storage = localStorage): Brand {
  const b: Brand = { name: "", logo: "", logoFormat: "", logoAspect: 0.4, showInBar: false };
  try {
    const c = JSON.parse(s.getItem(K_COMPANY) ?? "null");
    if (c && typeof c === "object") {
      if (typeof c.name === "string") b.name = c.name.trim();
      if (typeof c.logo === "string" && /^data:image\/(png|jpeg);base64,/.test(c.logo) && (c.logoFormat === "PNG" || c.logoFormat === "JPEG")) {
        b.logo = c.logo; b.logoFormat = c.logoFormat;
        if (typeof c.logoAspect === "number" && c.logoAspect > 0) b.logoAspect = c.logoAspect;
      }
    }
    const p = JSON.parse(s.getItem(K_PREFS) ?? "null");
    if (p && typeof p === "object" && typeof p.showInBar === "boolean") b.showInBar = p.showInBar;
  } catch { /* leer lassen */ }
  return b;
}

/** Speichert Name, Logo und Leisten-Einstellung; übrige Firmendaten bleiben erhalten. */
export function saveBrand(b: Brand, s: Storage = localStorage): string | null {
  try {
    let c: Record<string, unknown> = {};
    try { const raw = JSON.parse(s.getItem(K_COMPANY) ?? "null"); if (raw && typeof raw === "object") c = raw; } catch { /* neu anlegen */ }
    c.name = b.name.trim();
    c.logo = b.logo; c.logoFormat = b.logoFormat; c.logoAspect = b.logoAspect;
    s.setItem(K_COMPANY, JSON.stringify(c));
    s.setItem(K_PREFS, JSON.stringify({ showInBar: b.showInBar }));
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

/** Kopfleiste: Firmenname/Logo statt „bkbCAD X“, wenn gewünscht. */
export function applyBrandBar(root: ParentNode = document, b: Brand = loadBrand()): void {
  const brand = root.querySelector<HTMLElement>(".bkb-titlebar .brand");
  if (!brand) return;
  const nameEl = brand.querySelector<HTMLElement>(".brand-name") ?? brand.querySelector<HTMLElement>("span:last-child");
  if (!brand.dataset.defaultName) brand.dataset.defaultName = nameEl?.textContent ?? "bkbCAD X";
  brand.querySelector(".brand-logo")?.remove();
  const on = b.showInBar && hasBrand(b);
  brand.classList.toggle("is-custom", on);
  if (nameEl) nameEl.textContent = on && b.name ? b.name : on ? "" : brand.dataset.defaultName;
  if (on && b.logo) {
    const img = document.createElement("img");
    img.className = "brand-logo"; img.src = b.logo; img.alt = b.name ? "" : "Firmenlogo";
    brand.prepend(img);
  }
  // Seitentitel ebenfalls neutral halten
  if (on && b.name) document.title = document.title.replace(/bkbCAD X/g, b.name);
  // Startseite: großer Name und Logo
  document.querySelectorAll<HTMLElement>(".hero .brand-name").forEach((el) => { if (!el.dataset.defaultName) el.dataset.defaultName = el.textContent ?? ""; el.textContent = on && b.name ? b.name : el.dataset.defaultName; });
  const heroLogo = document.querySelector<HTMLElement>(".hero-logo");
  if (heroLogo) {
    heroLogo.querySelector(".hero-custom-logo")?.remove();
    heroLogo.classList.toggle("is-custom", on && !!b.logo);
    if (on && b.logo) { const im = document.createElement("img"); im.className = "hero-custom-logo"; im.src = b.logo; im.alt = ""; heroLogo.append(im); }
  }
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
