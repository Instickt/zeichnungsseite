/**
 * Schulungsunterlagen eines Lieferanten als PDF. Texte und Bilder kommen aus public/schulung/ (npm run schulung), Logo, Farbe und
 * Kontakt aus seinem Konto. Alles entsteht erst beim Herunterladen, deshalb ist die PDF immer auf dem neuesten Stand.
 */
import { jsPDF, loadPdf } from "../pdf";
import { logoOf, modelKind, type FeatureId, type Supplier } from "./config";
import { isLight, logosOf, onDark } from "./logo";
import type { TradeId } from "../aufmass/trades";

interface Pic { jpg: string; maske?: string; schrift?: string; b: number; h: number; logos?: { x: number; y: number; b: number; h: number; mitte: boolean }[]; namen?: { x: number; y: number; b: number; h: number; x0: number; b0: number; t: string; g: number; fett: boolean; farbe: string; hell: string; mitte: boolean; zeile: number }[] }
interface Lesson { id: string; wenn: { geraete?: boolean; feature?: FeatureId }; titel: string; ziel: string; schritte: { t: string; breit?: boolean; bild?: Pic }[]; zielbild?: Pic; geschafft: string[]; weiter: string; hinweis?: string }
interface Book { stand: string; titel: string; sub: string; lektionen: Lesson[] }

const rgb = (c: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number];
/** Farbe des Lieferanten so weit abdunkeln, dass sie auf weißem Papier als Schrift gut lesbar ist */
export function onPaper(c: string): [number, number, number] { let v = rgb(c); while (onDark(...v) > 4.2) v = v.map((x) => Math.floor(x * 0.94)) as [number, number, number]; return v; }
/** Lektionen, die zu den Funktionen und Artikeln des Lieferanten passen */
export const fits = (l: Pick<Lesson, "wenn">, s: Supplier): boolean => {
  const own = s.articles.some((a) => a.show && a.use !== "pump" && !!modelKind(a.use));
  return (l.wenn.geraete === undefined || l.wenn.geraete === own) && (!l.wenn.feature || s.rights.features.includes(l.wenn.feature));
};
const load = async (src: string) => { const i = new Image(); i.src = src; await i.decode(); return i; };
async function get(path: string): Promise<Response> { const r = await fetch(`./schulung/${path}`).catch(() => null); if (!r?.ok) throw new Error("Die Unterlagen sind gerade nicht erreichbar. Bitte versuch es noch einmal."); return r; }

/** Bild in der Farbe des Lieferanten, mit seinem Logo und Namen an den Stellen, an denen sie im Programm stehen */
async function paint(p: Pic, s: Supplier, short: string, logo: HTMLImageElement): Promise<string> {
  const base = await load(`data:image/jpeg;base64,${p.jpg}`), c = document.createElement("canvas"), g = c.getContext("2d")!; c.width = base.naturalWidth; c.height = base.naturalHeight; g.drawImage(base, 0, 0);
  const light = isLight(s.color); if (light && p.schrift) { g.globalCompositeOperation = "difference"; g.drawImage(await load(`data:image/jpeg;base64,${p.schrift}`), 0, 0); g.globalCompositeOperation = "source-over"; }
  if (p.maske) {
    const m = document.createElement("canvas"), q = m.getContext("2d")!; m.width = c.width; m.height = c.height; q.drawImage(await load(`data:image/jpeg;base64,${p.maske}`), 0, 0);
    q.globalCompositeOperation = "multiply"; q.fillStyle = s.color; q.fillRect(0, 0, m.width, m.height); g.globalCompositeOperation = "lighter"; g.drawImage(m, 0, 0); g.globalCompositeOperation = "source-over";
  }
  const k = c.width / p.b; g.scale(k, k); g.imageSmoothingQuality = "high";
  for (const l of p.logos ?? []) { const f = Math.min(l.b / logo.naturalWidth, l.h / logo.naturalHeight), w = logo.naturalWidth * f, h = logo.naturalHeight * f; g.drawImage(logo, l.mitte ? l.x + (l.b - w) / 2 : l.x, l.y + (l.h - h) / 2, w, h); }
  g.textBaseline = "middle";
  for (const n of p.namen ?? []) {
    const text = n.t.replaceAll("{kurz}", short), font = (v: number) => `${n.fett ? 700 : 400} ${v}px Inter, "Segoe UI", Arial, sans-serif`, wide = n.mitte ? n.b0 - 12 : Math.max(n.b, n.x0 + n.b0 - n.x), rows = Math.max(1, Math.round(n.h / n.zeile)); let size = n.g; g.fillStyle = light ? n.hell : n.farbe; g.textAlign = n.mitte ? "center" : "left";
    const lines = () => { g.font = font(size); const out = [""]; for (const w of text.split(/\s+/)) { const t = out.at(-1) ? `${out.at(-1)} ${w}` : w; if (out.at(-1) && g.measureText(t).width > wide) out.push(w); else out[out.length - 1] = t; } return out; };
    let l = lines(); while (size > 7 && (l.length > rows || l.some((t) => g.measureText(t).width > wide))) { size -= 0.5; l = lines(); }
    l.forEach((t, i) => g.fillText(t, n.mitte ? n.x0 + n.b0 / 2 : n.x, n.y + n.h / 2 + (i - (l.length - 1) / 2) * n.zeile));
  }
  return c.toDataURL("image/jpeg", 0.8);
}

let fonts: Promise<string[]> | null = null;
const b64 = async (r: Response) => { const u = new Uint8Array(await r.arrayBuffer()); let t = ""; for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(t); };

export async function trainingPdf(s: Supplier, area: TradeId): Promise<File> {
  const [book, faces, marks] = await Promise.all([get(`${area}.json`).then((r) => r.json() as Promise<Book>), (fonts ??= Promise.all([400, 700].map(async (g) => b64(await get(`schrift-${g}.ttf`)))).catch((e: Error) => { fonts = null; throw e; })), logosOf(logoOf(s))]);
  const short = s.short || s.name, logo = await load(marks.dark), lessons = book.lektionen.filter((l) => fits(l, s)), say = (t: string) => t.replaceAll("{kurz}", short), ink = onPaper(s.color), light = isLight(s.color);
  await loadPdf();
  const d = new jsPDF({ unit: "mm", format: "a4", compress: true }); faces.forEach((f, i) => { d.addFileToVFS(`s${i}.ttf`, f); d.addFont(`s${i}.ttf`, "Schulung", i ? "bold" : "normal"); });
  const L = 16, W = 178, GAP = 9, COL = (W - GAP) / 2, END = 278; let y = 0;
  const font = (size: number, bold = false, color: [number, number, number] = [32, 38, 45]) => { d.setFont("Schulung", bold ? "bold" : "normal"); d.setFontSize(size); d.setTextColor(...color); };
  /** Fließtext; [Knopf] bekommt ein Feld, **Wert** die Farbe des Lieferanten. Gibt die Höhe zurück, zeichnet nur mit draw. */
  const flow = (text: string, x: number, top: number, width: number, size: number, draw = true, color: [number, number, number] = [32, 38, 45]): number => {
    const step = size * 0.3528 * 1.42; let cx = x, cy = top + size * 0.3528 * 0.98;
    for (const part of say(text).split(/(\[[^\]]+\]|\*\*.+?\*\*)/).filter(Boolean)) {
      const key = part.startsWith("["), val = part.startsWith("**"), bare = key ? part.slice(1, -1) : val ? part.slice(2, -2) : part; font(size, key || val, val ? ink : color); const pad = key ? 1 : 0;
      const put = (t: string) => { const w = d.getTextWidth(t); if (draw) { if (key) { d.setFillColor(236, 239, 243); d.roundedRect(cx, cy - size * 0.31, w + 2 * pad, size * 0.41, 0.9, 0.9, "F"); } d.text(t, cx + pad, cy); } cx += w + 2 * pad; };
      const whole = d.getTextWidth(bare) + 2 * pad;
      if ((key || val) && whole <= width) { if (cx + whole > x + width) { cx = x; cy += step; } put(bare); continue; }
      let line = ""; for (const w of bare.split(/(?<=\s)/)) { if (cx + d.getTextWidth((line + w).trimEnd()) + 2 * pad > x + width && (line || cx > x)) { if (line) put(line.trimEnd()); cx = x; cy += step; line = w.trimStart(); } else line += w; } if (line) put(cx === x ? line.trimStart() : line);
    }
    return cy - top + size * 0.3528 * 0.42;
  };
  const page = () => { d.addPage(); y = 18; }, picture = async (p: Pic) => paint(p, s, short, logo);
  const frame = (img: string, x: number, top: number, w: number, h: number) => { d.addImage(img, "JPEG", x, top, w, h); d.setDrawColor(205, 211, 218); d.setLineWidth(0.2); d.rect(x, top, w, h); };
  const contact = [s.phone && `Telefon ${s.phone}`, s.email].filter(Boolean) as string[];

  // ---- Titelseite ----
  d.setFillColor(29, 33, 37); d.rect(0, 0, 210, 150, "F"); d.setFillColor(...rgb(s.color)); d.rect(0, 0, 210, 3.5, "F");
  { const f = Math.min(92 / logo.naturalWidth, 27 / logo.naturalHeight); d.addImage(marks.dark, "PNG", L, 20, logo.naturalWidth * f, logo.naturalHeight * f); }
  font(33, true, [255, 255, 255]); const head = d.splitTextToSize(book.titel, W) as string[]; d.text(head, L, 73, { lineHeightFactor: 1.08 }); const below = 73 + (head.length - 1) * 12.6;
  font(13.5, false, [207, 213, 220]); d.text(d.splitTextToSize(say(book.sub), W - 20) as string[], L, below + 10, { lineHeightFactor: 1.35 });
  const front = lessons.find((l) => l.zielbild)?.zielbild; if (front) { const h = Math.min(140, (W * front.h) / front.b), w = (h * front.b) / front.h; frame(await picture(front), L, below + 24, w, h); }
  font(11, true); d.text(s.name, L, 268); font(10.5); d.text(contact.join("  ·  "), L, 274); font(9, false, [110, 118, 128]); d.text(`Stand ${book.stand.split("-").reverse().join(".")}`, L + W, 274, { align: "right" });

  // ---- Lektionen ----
  for (const [i, l] of lessons.entries()) {
    const high = (k: number, w: number) => { const q = l.schritte[k]; return Math.max(7, flow(q.t, 0, 0, w - 9, 10.5, false)) + (q.bild ? 2.5 + (w * q.bild.h) / q.bild.b : 0); };
    // passt die nächste Lektion mit ihrer ersten Reihe noch auf die Seite, geht es dort weiter
    const first = Math.max(high(0, COL), l.schritte[1] ? high(1, COL) : 0); if (i && y + 12 + 27 + flow(l.ziel, 0, 0, W - 20, 11.5, false) + 6 + first < END) y += 12; else page();
    d.setFillColor(...rgb(s.color)); d.rect(L, y - 2, 14, 1.6, "F"); if (lessons.length > 1) { font(10.5, true, ink); d.text(`Teil ${i + 1} von ${lessons.length}`, L, y + 5.5); } else y -= 5; font(22, true); const t = d.splitTextToSize(l.titel, W) as string[]; d.text(t, L, y + 15, { lineHeightFactor: 1.12 }); y += 18 + (t.length - 1) * 8.7;
    y += flow(l.ziel, L, y, W - 20, 11.5, true, [80, 89, 99]) + 6;
    const step = async (k: number, x: number, w: number, base: number, tall: number) => { const q = l.schritte[k]; d.setFillColor(...rgb(s.color)); d.circle(x + 3.4, base + 3.2, 3.4, "F"); font(10.5, true, light ? [20, 24, 28] : [255, 255, 255]); d.text(String(k + 1), x + 3.4, base + 4.5, { align: "center" }); flow(q.t, x + 9, base, w - 9, 10.5); if (q.bild) { const h = (w * q.bild.h) / q.bild.b; frame(await picture(q.bild), x, base + tall - h, w, h); } };
    for (let k = 0; k < l.schritte.length; ) {
      const two = !l.schritte[k].breit && k + 1 < l.schritte.length && !l.schritte[k + 1].breit, w = l.schritte[k].breit ? 140 : COL, tall = Math.max(high(k, w), two ? high(k + 1, w) : 0); if (y + tall > END) page();
      await step(k, L, w, y, tall); if (two) await step(k + 1, L + COL + GAP, w, y, tall); y += tall + 8; k += two ? 2 : 1;
    }
    const ok = l.geschafft.map((g) => flow(g, 0, 0, COL - 15, 10, false)), left = 13 + ok.reduce((a, b) => a + b + 1.5, 0), right = 13 + flow(l.weiter, 0, 0, COL - 10, 10, false), h = Math.max(left, right) + 3; if (y + h > END) page();
    for (const [x, title] of [[L, "Geschafft, wenn …"], [L + COL + GAP, "Gut zu wissen"]] as const) { d.setFillColor(243, 245, 247); d.roundedRect(x, y, COL, h, 2, 2, "F"); font(11.5, true); d.text(title, x + 5, y + 8); }
    let gy = y + 11.5; l.geschafft.forEach((g, n) => { d.setDrawColor(...ink); d.setLineWidth(0.4); d.rect(L + 5, gy + 0.6, 3, 3); flow(g, L + 10, gy, COL - 15, 10); gy += ok[n] + 1.5; }); flow(l.weiter, L + COL + GAP + 5, y + 11.5, COL - 10, 10); y += h + 6;
    if (l.hinweis) { const n = flow(l.hinweis, 0, 0, W, 9, false); if (y + n > END) page(); flow(l.hinweis, L, y, W, 9, true, [93, 102, 112]); y += n + 6; }
  }
  if (y + 24 > END) page();
  d.setFillColor(29, 33, 37); d.roundedRect(L, y, W, 21, 2, 2, "F"); font(12, true, [255, 255, 255]); d.text("Du kommst nicht weiter?", L + 6, y + 8.5); font(10.5, false, [215, 220, 226]); d.text(`${s.name} hilft dir gern.${contact.length ? ` ${contact.join("  ·  ")}` : ""}`, L + 6, y + 15);
  for (let n = 2, all = d.getNumberOfPages(); n <= all; n++) { d.setPage(n); font(8.5, false, [110, 118, 128]); d.text([short, ...contact].join("  ·  "), L, 289); font(9, true, [60, 68, 78]); d.text(String(n), L + W, 289, { align: "right" }); }
  d.setProperties({ title: book.titel, author: s.name, creator: s.name });
  return new File([d.output("arraybuffer")], `${book.titel.replace(/\s+/g, "-")}.pdf`, { type: "application/pdf" });
}
