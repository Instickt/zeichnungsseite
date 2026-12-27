/** PDF auf dem Gerät lesen: Zeilen mit Schriftgröße und Lage, daraus Kapitel und Absätze. */
import { BEKANNT } from "./word";
import { neueId, type Kapitel } from "./modell";

export interface Zeile { t: string; g: number; x: number; y: number; r: number }
export interface Pdf { seiten: Zeile[][]; titel: string; autor: string }
export async function liesPdf(datei: ArrayBuffer, max = 400): Promise<Pdf> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(datei) }).promise, seiten: Zeile[][] = [];
  const m = (await doc.getMetadata().catch(() => null))?.info as { Title?: string; Author?: string } | undefined;
  for (let i = 1; i <= Math.min(doc.numPages, max); i++) {
    const s = await doc.getPage(i), z: Zeile[] = []; let l: Zeile | null = null;
    for (const it of (await s.getTextContent()).items) {
      if (!("str" in it) || !it.str) continue;
      const [, , c, d, x, y] = it.transform as number[], g = Math.hypot(c, d), leer = !it.str.trim();
      if (l && Math.abs(l.y - y) < Math.max(2, g * 0.45) && x >= l.r - g) { const luecke = x - l.r; l.t += (luecke > g * 1.2 ? "  " : luecke > g * 0.12 && !/\s$/.test(l.t) ? " " : "") + it.str; l.r = x + it.width; if (!leer) l.g = Math.max(l.g, g); }
      else if (!leer) { l = { t: it.str, g, x, y, r: x + it.width }; z.push(l); }
    }
    for (const q of z) q.t = q.t.replace(/\s+$/, ""); seiten.push(z); s.cleanup();
  }
  await doc.loadingTask.destroy(); return { seiten, titel: (m?.Title ?? "").trim(), autor: (m?.Author ?? "").trim() };
}
export const alsText = (p: Pdf): string[] => p.seiten.map((s) => s.map((z) => z.t).join("\n"));

/** Titel auf der ersten Seite: die größte Schrift, auch über mehrere Zeilen */
export function titelAus(erste: Zeile[]): string { const g = Math.max(0, ...erste.map((z) => z.g)), i = erste.findIndex((z) => z.g > g - 0.4), o: string[] = []; if (g < 13) return ""; for (let j = i; j < erste.length && erste[j].g > g - 0.4 && o.length < 5; j++) o.push(erste[j].t.trim()); return o.join(" ").replace(/(\p{L})- (?=\p{Ll})/gu, "$1").replace(/\s+/g, " "); }

/** Zählt die Nummer richtig weiter? So wird „3 Personen wurden befragt“ nicht zum Kapitel. */
function folgt(vor: number[], n: number[]): boolean {
  if (!vor.length) return n.length === 1 && n[0] === 1;
  if (n.length === vor.length + 1) return n[n.length - 1] === 1 && vor.every((x, i) => x === n[i]);
  return n.length <= vor.length && n[n.length - 1] === vor[n.length - 1] + 1 && n.slice(0, -1).every((x, i) => x === vor[i]);
}
export function kapitelAusPdf(seiten: Zeile[][]): { /** Zeilen vor dem ersten Kapitel */ vorn: string; /** dasselbe in Absätzen */ text: string; kapitel: Kapitel[]; fussnoten: number } {
  const menge = new Map<number, number>(), rand = new Map<string, number>(), norm = (t: string) => t.replace(/\d+/g, "#").replace(/\s+/g, " ").trim();
  for (const s of seiten) { for (const z of s) { const g = Math.round(z.g * 2) / 2; menge.set(g, (menge.get(g) ?? 0) + z.t.length); } for (const t of new Set([s[0], s[1], s.at(-1), s.at(-2)].filter((z) => !!z).map((z) => norm(z!.t)))) rand.set(t, (rand.get(t) ?? 0) + 1); }
  const normal = [...menge].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 12, oft = Math.max(3, seiten.length * 0.3);
  const kapitel: Kapitel[] = [], vorn: string[] = [], roh: string[] = []; let nr: number[] = [], haupt = 0, fussnoten = 0, offen = "", letzte: Zeile | null = null;
  const raus = () => { const t = offen.replace(/ {2,}/g, " ").trim(); offen = ""; if (!t) return; const k = kapitel.at(-1); if (k) k.text += `${k.text ? "\n" : ""}${t.replace(/^[•·▪–\uf000-\uf0ff]\s*/, "- ")}`; else vorn.push(t); };
  const neu = (titel: string, ebene: number) => { raus(); kapitel.push({ id: neueId(), ebene: Math.min(3, ebene) as 1 | 2 | 3, titel, text: "", seiten: 0, fertig: false }); letzte = null; };
  for (const s of seiten) {
    const inhalt = s.filter((z) => /(?:\.\s?){4,}\s*\w{1,4}$/.test(z.t) || /^\d+(\.\d+)*\.?\s+\D.*\s{2,}\d{1,3}$/.test(z.t)).length; if (inhalt >= 4 || (inhalt && s.some((z) => /^inhalt(sverzeichnis)?$/i.test(z.t.trim())))) continue;
    const abstaende = s.slice(1).map((z, i) => s[i].y - z.y).filter((d) => d > 2).sort((a, b) => a - b), zeile = abstaende[abstaende.length >> 1] ?? normal * 1.5, links = Math.min(...s.map((z) => z.x)), rechts = Math.max(...s.map((z) => z.r));
    for (const [i, z] of s.entries()) {
      const t = z.t.trim(); if ((i < 2 || i >= s.length - 2) && (/^[-–]?\s*(?:Seite\s*)?(\d{1,3}|[IVXLC]{1,6})\s*[-–]?$/i.test(t) || (rand.get(norm(t)) ?? 0) >= oft)) continue;
      const m = /^(\d{1,2}(?:\.\d{1,2}){0,3})\.?\s+(\p{Lu}.*)$/u.exec(t), n = m?.[1].split(".").map(Number), gross = z.g > normal * 1.08;
      if (m && n && t.length < 120 && !/[.;,:]$/.test(t) && folgt(nr, n)) { neu(m[2].replace(/\s+/g, " "), n.length); nr = n; continue; }
      if (t.length < 60 && BEKANNT.test(t) && (gross || z.r < links + (rechts - links) * 0.7)) { neu(t, 1); if (gross) haupt = z.g; continue; }
      // ohne Nummern: größere Schrift ist eine Überschrift, gleich groß wie „Einleitung“ = Hauptkapitel
      if (!nr.length && haupt && gross && t.length < 120 && /^\p{Lu}/u.test(t) && !/[.;,:]$/.test(t)) { neu(t.replace(/\s+/g, " "), z.g > haupt - 0.4 ? 1 : 2); continue; }
      if (!kapitel.length) roh.push(t);
      if (z.g < normal * 0.88) { if (t.length > 8) fussnoten++; continue; }
      const p: Zeile | null = letzte, absatz = p && (p.y - z.y > zeile * 1.35 || /^[•·▪\uf000-\uf0ff]/.test(t) || (/[.!?:“"»)\]]$/.test(p.t.trim()) && (p.r < rechts - (rechts - links) * 0.12 || z.x > links + z.g * 0.8)));
      if (absatz) raus();
      offen = /\p{L}[-\u00ad]$/u.test(offen) && /^\p{Ll}/u.test(t) && !/^(und|oder)\b/.test(t) ? offen.slice(0, -1) + t : `${offen} ${t}`; letzte = z;
    }
  }
  raus();
  return { vorn: roh.join("\n"), text: vorn.join("\n"), kapitel, fussnoten };
}
