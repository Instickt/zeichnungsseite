/**
 * Pläne und Fotos laden – vollständig im Browser, ohne Upload.
 * Bilder (PNG, JPEG, WebP, GIF, BMP, SVG) werden unverändert übernommen,
 * PDF-Seiten werden lokal mit pdf.js in ein Bild umgewandelt.
 */
export interface LoadedImage {
  dataUrl: string;
  widthPx: number;
  heightPx: number;
  source: "image" | "pdf";
  pdfPage?: number;
  pdfPageCount?: number;
  /** PDF-Punkte (1/72 Zoll) je Bildpunkt */
  pdfPtPerPx?: number;
}

export const ACCEPT_PLAN = ".pdf,.png,.jpg,.jpeg,.webp,.gif,.bmp,.svg,application/pdf,image/*";

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Die Datei konnte nicht gelesen werden."));
    r.readAsDataURL(file);
  });
}

export function imageSize(dataUrl: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth || 1000, h: img.naturalHeight || 1000 });
    img.onerror = () => reject(new Error("Das Bild konnte nicht angezeigt werden. Ist es beschädigt oder ein nicht unterstütztes Format?"));
    img.src = dataUrl;
  });
}

const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);

/** Lädt eine Bild- oder PDF-Datei. Bei PDF wird `page` (ab 1) gerendert. */
export async function loadPlanFile(file: File, page = 1): Promise<LoadedImage> {
  if (isPdf(file)) return renderPdf(file, page);
  if (!file.type.startsWith("image/") && !/\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(file.name)) {
    throw new Error("Dieses Dateiformat wird nicht unterstützt. Möglich sind PDF und Bilder (PNG, JPG, WebP, GIF, BMP, SVG). DWG/DXF bitte vorher als PDF speichern.");
  }
  const dataUrl = await readAsDataUrl(file);
  const { w, h } = await imageSize(dataUrl);
  return { dataUrl, widthPx: w, heightPx: h, source: "image" };
}

/** Längste Bildseite beim Umwandeln von PDF-Seiten (Schärfe vs. Dateigröße). */
const PDF_MAX_PX = 4000;

async function renderPdf(file: File, pageNo: number): Promise<LoadedImage> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data });
  const doc = await task.promise;
  const n = Math.min(Math.max(1, pageNo), doc.numPages);
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 }); // 1 Einheit = 1 PDF-Punkt
  const scale = PDF_MAX_PX / Math.max(base.width, base.height);
  const vp = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(vp.width);
  canvas.height = Math.round(vp.height);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
  const dataUrl = canvas.toDataURL("image/png");
  const count = doc.numPages;
  await task.destroy();
  return { dataUrl, widthPx: canvas.width, heightPx: canvas.height, source: "pdf", pdfPage: n, pdfPageCount: count, pdfPtPerPx: base.width / canvas.width };
}
