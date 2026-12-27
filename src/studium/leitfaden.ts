/** Vorgaben aus dem Leitfaden der Hochschule erkennen (PDF, nur auf dem Gerät). Übernommen wird erst nach dem Bestätigen. */
import type { Info } from "./modell";

export interface Vorgabe { was: string; wert: string; seite: number; stelle: string; setze: Partial<Info> }
const z = (s: string): number => Number(s.replace(",", "."));
export function erkenne(seiten: string[]): Vorgabe[] {
  const out: Vorgabe[] = [], hat = new Set<string>();
  const suche = (was: string, r: RegExp, f: (m: RegExpExecArray) => { wert: string; setze: Partial<Info> } | null) => {
    for (let i = 0; i < seiten.length && !hat.has(was); i++) {
      const t = seiten[i].replace(/\s+/g, " "), m = r.exec(t), w = m && f(m);
      if (m && w) { hat.add(was); out.push({ was, seite: i + 1, stelle: t.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30).trim(), ...w }); }
    }
  };
  suche("Umfang", /(?:(?:umfang|umfasst|umfassen|länge)[^.]{0,80}?|bachelorarbeit[^.]{0,60}?)(\d{2,3})\s*(?:(?:bis|[-–])\s*(\d{2,3})\s*)?(?:text)?seiten/i, (m) => { const n = Number(m[2] ?? m[1]); return n >= 10 && n <= 300 ? { wert: m[2] ? `${m[1]} bis ${m[2]} Seiten` : `${m[1]} Seiten`, setze: { seiten: n } } : null; });
  for (const [k, w] of [["links", "links?|linker"], ["rechts", "rechts|rechter"], ["oben", "oben|oberer"], ["unten", "unten|unterer"]] as const)
    suche(`Rand ${k}`, new RegExp(`(?<!\\p{L})(?:${w})(?:\\s*(?:rand|seitenrand))?\\s*(?:und\\s+\\p{L}+\\s*)?[:=]?\\s*(?:mindestens |ca\\. |je )?(\\d(?:[.,]\\d{1,2})?)\\s*cm`, "iu"), (m) => { const c = z(m[1]); return c >= 0.5 && c <= 6 ? { wert: `${m[1].replace(".", ",")} cm`, setze: { [k]: c * 10 } } : null; });
  suche("Schriftgröße", /(?:schriftgr(?:öße|ad)[^.\d]{0,40}|(?:times new roman|arial|calibri)[^.\d]{0,25})(\d{2})\s*(?:pt|punkt|p\b)?/i, (m) => { const n = Number(m[1]); return n >= 10 && n <= 14 ? { wert: `${n} Punkt`, setze: { punkt: n } } : null; });
  suche("Schriftart", /times new roman|arial/i, (m) => { const s = /arial/i.test(m[0]) ? "Arial" as const : "Times New Roman" as const; return { wert: s, setze: { schrift: s } }; });
  suche("Zeilenabstand", /(?:zeilenabstand[^.\d]{0,30}(\d[.,]\d{1,2}|\d)|(\d[.,]\d{1,2})[- ]?(?:facher |zeiliger? |zeilig|-fach)[^.]{0,20}(?:zeilenabstand|abstand)?)/i, (m) => { const n = z(m[1] ?? m[2]); return n >= 1 && n <= 2.5 ? { wert: String(n).replace(".", ","), setze: { zeile: n } } : null; });
  suche("Zitierweise", /\bAPA\b|harvard|fußnoten|fussnoten|\bIEEE\b/i, (m) => { const s = /apa/i.test(m[0]) ? "apa" as const : /harv/i.test(m[0]) ? "harvard" as const : /ieee/i.test(m[0]) ? "ieee" as const : "fussnote" as const; return { wert: { apa: "APA", harvard: "Harvard", ieee: "Nummern (IEEE)", fussnote: "Fußnoten" }[s], setze: { stil: s } }; });
  return out;
}
/** Hinweis auf KI im Leitfaden: nur zeigen, nie selbst entscheiden */
export function kiStelle(seiten: string[]): { seite: number; stelle: string } | null {
  for (let i = 0; i < seiten.length; i++) { const t = seiten[i].replace(/\s+/g, " "), m = /künstliche[nr]? intelligenz|chatgpt|KI-(?:gestützt|tool|werkzeug|system|generiert)|generative/i.exec(t); if (m) return { seite: i + 1, stelle: t.slice(Math.max(0, m.index - 80), m.index + 220).trim() }; }
  return null;
}
