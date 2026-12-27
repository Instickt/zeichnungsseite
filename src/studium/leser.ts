/** Dateien vom Gerät lesen und fürs Einsortieren vorbereiten (im Browser) */
import { ladeBild } from "./bild";
import { ausRis, erkunde, leereDoku, quelleAusPdf, type Doku } from "./einsortieren";
import { suche } from "./literatur";
import { neueId, woerter } from "./modell";
import { alsText, kapitelAusPdf, liesPdf, titelAus } from "./pdf";
import { lies } from "./word";

const MAX = 80_000_000;
/** Text ohne Überschrift nicht verlieren: ganz ohne Kapitel ist er ein Kapitel, sonst nur, wenn es mehr als ein Titelblatt ist */
function ohneKapitel(d: Doku, text: string): void {
  if (!text.trim() || (d.kapitel.length && woerter(text) < 120)) return;
  d.kapitel = [{ id: neueId(), ebene: 1, titel: d.kapitel.length ? "Vor dem ersten Kapitel" : d.name.replace(/\.\w+$/, "").replace(/_+/g, " "), text, seiten: 0, fertig: false }, ...d.kapitel]; for (const k of d.kommentare) if (d.kapitel.length > 1 && k.kapitel >= 0) k.kapitel++;
}
export async function liesDatei(f: File): Promise<Doku> {
  const d = leereDoku(f.name, f.lastModified), end = /\.(\w+)$/.exec(f.name.toLowerCase())?.[1] ?? "", kaputt = (t: string) => { d.fehler = t; d.sicher = true; return d; };
  if (f.size > MAX) return kaputt("Diese Datei ist zu groß (über 80 MB).");
  try {
    if (end === "docx") {
      const g = await lies(await f.arrayBuffer()); Object.assign(d, { vorn: g.vorn, titel: g.titel, kommentare: g.kommentare, kapitel: g.kapitel });
      d.text = [g.vorn, ...g.kapitel.map((k) => `${k.titel}\n${k.text}`)].join("\n").trim(); d.seiten = [`${d.text}\n${g.zeilen.join("\n")}`];
      ohneKapitel(d, g.vorn);
      for (const b of g.dateien) try { d.bilder.push({ titel: b.titel, ...await ladeBild(b.blob) }); } catch { g.bilder++; }
      const nicht = [g.bilder && `${g.bilder} ${g.bilder === 1 ? "Zeichnung" : "Zeichnungen"}`, g.formeln && `${g.formeln} ${g.formeln === 1 ? "Formel" : "Formeln"}`, g.tabellen && "die Form von Tabellen, ihr Text kommt mit"].filter(Boolean); if (nicht.length) d.hinweise.push(`Nicht dabei: ${nicht.join(", ")}. Behalte deine Word-Datei.`);
      return erkunde(d, "word");
    }
    if (end === "pdf") {
      const p = await liesPdf(await f.arrayBuffer()); d.seiten = alsText(p); d.text = d.seiten.join("\n").trim(); d.titel = p.titel.length > 14 ? p.titel : titelAus(p.seiten[0] ?? []); const g = kapitelAusPdf(p.seiten); d.kapitel = g.kapitel; d.vorn = g.kapitel.length ? g.vorn : d.seiten[0] ?? "";
      ohneKapitel(d, g.text);
      const e = erkunde(d, "pdf"), eigen = e.quellen; if (e.fehler) return e;
      if (e.art === "arbeit" || e.art === "expose") { e.hinweise.push("Aus PDFs kommen Absätze manchmal nicht ganz sauber an, Bilder gar nicht. Hast du die Word-Datei, nimm lieber die."); if (g.fussnoten) e.hinweise.push(`${g.fussnoten} Zeilen aus Fußnoten sind nicht dabei.`); }
      // für den Fall, dass es Fachliteratur ist oder die Person das so einstellt
      let q = quelleAusPdf(e, p.autor); if (e.art === "literatur") { if (q.doi) try { const [n] = await suche(q.doi, { ab: "", typ: "", kurz: false }); if (n) q = { ...n, kurz: n.kurz || q.kurz }; } catch { /* ohne Netz reicht, was in der Datei steht */ } e.quellen = [q]; }
      lit.set(e.id, { alsLiteratur: [q], eigen }); return e;
    }
    if (["txt", "md", "csv", "ris"].includes(end)) {
      const roh = new Uint8Array(await f.arrayBuffer()); let t: string; try { t = new TextDecoder("utf-8", { fatal: true }).decode(roh); } catch { t = new TextDecoder("windows-1252").decode(roh); }
      if (end === "ris" || /^TY {2}- /m.test(t)) { d.quellen = ausRis(t); d.art = "quellenliste"; d.sicher = true; d.text = t; if (!d.quellen.length) { d.art = "nicht"; d.fehler = "In dieser Datei stehen keine Quellen."; } return d; }
      d.text = t.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim(); d.seiten = [d.text]; d.kapitel = [{ id: neueId(), ebene: 1, titel: d.name.replace(/\.\w+$/, "").replace(/_+/g, " "), text: d.text.replace(/^#+\s*/gm, ""), seiten: 0, fertig: false }]; return erkunde(d, "text");
    }
    if (/^image\//.test(f.type) || ["png", "jpg", "jpeg", "gif", "webp"].includes(end)) { d.bilder = [{ titel: d.name.replace(/\.\w+$/, "").replace(/[[\]_]/g, " ").trim() || "Bild", ...await ladeBild(f) }]; d.art = "bild"; d.sicher = true; return d; }
  } catch (x) { return kaputt((x as { name?: string }).name === "PasswordException" ? "Diese PDF ist mit einem Passwort geschützt." : "Diese Datei konnte ich nicht lesen. Vielleicht ist sie beschädigt oder geschützt."); }
  return kaputt({ doc: "Altes Word-Format. Öffne die Datei in Word und speichere sie als .docx.", odt: "Speichere die Datei in LibreOffice als .docx, dann klappt es.", pages: "Speichere die Datei in Pages als Word-Datei, dann klappt es.", xlsx: "Excel kann ich noch nicht lesen. Speichere die Tabelle als PDF oder CSV.", xls: "Excel kann ich noch nicht lesen. Speichere die Tabelle als PDF oder CSV.", pptx: "PowerPoint kann ich noch nicht lesen. Speichere die Folien als PDF.", json: "Eine Sicherung öffnest du unter „Dateien, Sicherung“." }[end] ?? "Diese Art Datei kann ich nicht lesen.");
}
const lit = new Map<string, { alsLiteratur: Doku["quellen"]; eigen: Doku["quellen"] }>();
/** Die Person hat gesagt, was es ist: die passenden Quellen dazu nehmen */
export function stelleUm(d: Doku, art: Doku["art"]): void { d.art = art; d.sicher = true; d.warum = ""; const l = lit.get(d.id); if (l) d.quellen = art === "literatur" ? l.alsLiteratur : l.eigen; }
/** alle Dateien aus dem Hineingezogenen, auch aus Ordnern */
export async function ausOrdnern(dt: DataTransfer): Promise<File[]> {
  const out: File[] = [], geh = async (x: FileSystemEntry | null): Promise<void> => {
    if (!x || out.length > 300) return; if (x.isFile) { out.push(await new Promise<File>((ok, nein) => (x as FileSystemFileEntry).file(ok, nein))); return; }
    const l = (x as FileSystemDirectoryEntry).createReader(); for (;;) { const t = await new Promise<FileSystemEntry[]>((ok, nein) => l.readEntries(ok, nein)); if (!t.length) break; for (const y of t) await geh(y); }
  };
  const e = [...dt.items].map((i) => i.webkitGetAsEntry?.() ?? null), direkt = [...dt.files]; if (!e.some(Boolean)) return direkt; for (const x of e) try { await geh(x); } catch { /* nicht lesbar */ } return out;
}
