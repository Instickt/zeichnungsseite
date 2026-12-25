/** Inhalt der Kundenseite zusammenstellen: bereinigte Pläne, kleine Bilder, Stand der Arbeiten. */
import { loadBrand } from "../branding";
import { compactPlan } from "./compactPlan";
import { buildOverview, customerOf } from "./customerPage";
import { VIEW_KIND, customerPlan, smallLogo, type ViewPayload } from "./customerShare";
import type { PlanPage, PlanProject } from "./model";

/** alle Bilder zusammen, in Zeichen: passt verschlüsselt noch auf den Server (server/live/worker.js: MAX_MSG) */
const IMAGE_BUDGET = 700_000;

/** Pläne mit Inhalt; Baustellenfotos bleiben im Projekt */
export function customerPages(p: PlanProject): PlanPage[] {
  return p.pages.filter((g) => g.kind !== "photo" && (g.elements.some((e) => e.type !== "note" && e.type !== "measure") || g.background || (g.levels ?? []).some((l) => l.background)));
}
export const pageImages = (pages: PlanPage[]): string[] => [...new Set(pages.flatMap((g) => [g.background, ...(g.levels ?? []).map((l) => l.background)]).flatMap((b) => (b ? [b.assetId] : [])))];

/** Grundriss verkleinern, bis er in das Budget passt; null, wenn das Bild nicht lesbar ist */
async function shrink(url: string, budget: number): Promise<string | null> {
  const img = new Image();
  img.src = url;
  try { await img.decode(); } catch { return null; }
  const W = img.naturalWidth || 1600, H = img.naturalHeight || 1200;
  for (const [px, q] of [[2000, 0.8], [1700, 0.72], [1400, 0.65], [1100, 0.6], [800, 0.55], [500, 0.5]]) {
    const k = Math.min(1, px / Math.max(W, H)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(W * k)); c.height = Math.max(1, Math.round(H * k));
    const x = c.getContext("2d")!;
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    const webp = c.toDataURL("image/webp", q), out = webp.startsWith("data:image/webp") ? webp : c.toDataURL("image/jpeg", q);
    if (out.length <= budget) return out;
  }
  return null;
}

export async function customerPayload(p: PlanProject, assets: Record<string, string>, now = new Date()): Promise<ViewPayload> {
  const c = customerOf(p), brand = loadBrand(), pages = customerPages(p);
  const ids = c.show.background ? pageImages(pages).filter((id) => assets[id]) : [];
  const small: Record<string, string> = {};
  for (const id of ids) { const s = await shrink(assets[id], IMAGE_BUDGET / ids.length); if (s) small[id] = s; }
  return {
    kind: VIEW_KIND, project: p.meta.name.trim() || "Leitungsplan", company: brand.name, contact: c.contact,
    plan: pages.length ? compactPlan(JSON.parse(customerPlan(p, pages, small, true, p.meta.name, c.show.notes))) as object : {},
    logo: brand.logo ? await smallLogo(brand.logo).catch(() => "") : "",
    overview: buildOverview(p), made: now.toISOString(),
  };
}
