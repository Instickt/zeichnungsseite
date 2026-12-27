/** Word-Dateien (.docx) schreiben und einlesen, ohne fremde Bibliothek und ohne Server. */
import { datumDe, heute, neueId, type Arbeit, type Kapitel } from "./modell";
import { ERKLAERUNG, kopf, quelleBild, satz, type Lauf } from "./satz";
import type { Stueck } from "./zitate";

/* ---------- Zip ---------- */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = (b: Uint8Array): number => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function packe(dateien: [string, string | Uint8Array][]): Uint8Array {
  const enc = new TextEncoder(), teile: Uint8Array[] = [], mitte: Uint8Array[] = [];
  let pos = 0;
  for (const [name, inhalt] of dateien) {
    const nb = enc.encode(name), d = typeof inhalt === "string" ? enc.encode(inhalt) : inhalt, c = crc(d);
    const kopfTeil = (zentral: boolean) => { const v = new DataView(new ArrayBuffer(zentral ? 46 : 30)); let o = 0; const u16 = (x: number) => { v.setUint16(o, x, true); o += 2; }, u32 = (x: number) => { v.setUint32(o, x, true); o += 4; };
      u32(zentral ? 0x02014b50 : 0x04034b50); if (zentral) u16(20); u16(20); u16(0x800); u16(0); u16(0); u16(0x21); u32(c); u32(d.length); u32(d.length); u16(nb.length); u16(0); if (zentral) { u16(0); u16(0); u16(0); u32(0); u32(pos); } return new Uint8Array(v.buffer); };
    mitte.push(kopfTeil(true), nb); teile.push(kopfTeil(false), nb, d); pos += 30 + nb.length + d.length;
  }
  const groesse = mitte.reduce((n, x) => n + x.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, dateien.length, true); e.setUint16(10, dateien.length, true); e.setUint32(12, groesse, true); e.setUint32(16, pos, true);
  const alles = [...teile, ...mitte, new Uint8Array(e.buffer)], out = new Uint8Array(pos + groesse + 22); let o = 0; for (const x of alles) { out.set(x, o); o += x.length; } return out;
}
const MAX = 60_000_000;
export async function entpackeRoh(buf: Uint8Array, will: (name: string) => boolean): Promise<Map<string, Uint8Array>> {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), out = new Map<string, Uint8Array>(), dec = new TextDecoder();
  let e = buf.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("keine Word-Datei");
  let o = v.getUint32(e + 16, true);
  for (let n = v.getUint16(e + 10, true); n > 0 && v.getUint32(o, true) === 0x02014b50; n--) {
    const art = v.getUint16(o + 10, true), lang = v.getUint32(o + 20, true), nl = v.getUint16(o + 28, true), name = dec.decode(buf.subarray(o + 46, o + 46 + nl)), p = v.getUint32(o + 42, true);
    if (will(name)) {
      const ab = p + 30 + v.getUint16(p + 26, true) + v.getUint16(p + 28, true), roh = buf.subarray(ab, ab + lang);
      if (art === 0) out.set(name, roh);
      else if (art === 8) {
        // stückweise lesen und bei übergroßen Dateien abbrechen
        const r = new Blob([roh as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(); const t: Uint8Array[] = []; let g = 0;
        for (;;) { const { done, value } = await r.read(); if (done) break; g += value.length; if (g > MAX) { await r.cancel(); throw new Error("zu groß"); } t.push(value); }
        const ganz = new Uint8Array(g); let o2 = 0; for (const x of t) { ganz.set(x, o2); o2 += x.length; } out.set(name, ganz);
      }
    }
    o += 46 + nl + v.getUint16(o + 30, true) + v.getUint16(o + 32, true);
  }
  return out;
}
export async function entpacke(buf: Uint8Array, namen: string[]): Promise<Map<string, string>> { const dec = new TextDecoder(); return new Map([...await entpackeRoh(buf, (n) => namen.includes(n))].map(([n, b]) => [n, dec.decode(b)])); }

/* ---------- Schreiben ---------- */
// Steuerzeichen sind in Word-Dateien nicht erlaubt
const x = (s: string): string => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const tw = (mm: number): number => Math.round((mm / 25.4) * 1440), emu = (mm: number): number => Math.round(mm * 36000);
const r = (t: string, p = ""): string => `<w:r>${p ? `<w:rPr>${p}</w:rPr>` : ""}<w:t xml:space="preserve">${x(t)}</w:t></w:r>`;
const p = (inhalt: string, stil = "", extra = ""): string => `<w:p>${stil || extra ? `<w:pPr>${stil ? `<w:pStyle w:val="${stil}"/>` : ""}${extra}</w:pPr>` : ""}${inhalt}</w:p>`;
const NS = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"`;
const XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`;

export function schreibe(a: Arbeit, zahl = new Map<string, string>()): Uint8Array {
  const { text, literatur, bilder } = satz(a), i = a.info, k = kopf(a), fn: string[] = [], medien: [string, Uint8Array][] = [], rels: string[] = [];
  const stuecke = (l: Stueck[]) => l.map((s) => r(s.t, s.k ? "<w:i/>" : "")).join("");
  const laeufe = (l: Lauf[]) => l.map((s) => { if (!s.fuss) return r(s.t, s.fehlt ? `<w:highlight w:val="yellow"/>` : s.k ? "<w:i/>" : ""); fn.push(stuecke(s.fuss)); return `<w:r><w:rPr><w:rStyle w:val="Funotenzeichen"/></w:rPr><w:footnoteReference w:id="${fn.length}"/></w:r>`; }).join("");
  let marke = 0; const breite = 210 - i.links - i.rechts;
  const bild = (b: (typeof a.bilder)[number]) => {
    const nr = medien.length + 1, jpg = b.data.startsWith("data:image/jpeg"), hoch = Math.min(130, (breite * b.h) / b.w), br = (hoch * b.w) / b.h, name = `bild${nr}.${jpg ? "jpeg" : "png"}`;
    medien.push([`word/media/${name}`, Uint8Array.from(atob(b.data.split(",")[1]), (c) => c.charCodeAt(0))]); rels.push(`<Relationship Id="rIdB${nr}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${name}"/>`);
    return `<w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${emu(br)}" cy="${emu(hoch)}"/><wp:docPr id="${nr}" name="Bild ${nr}" descr="${x(b.titel)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${nr}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdB${nr}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${emu(br)}" cy="${emu(hoch)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  };
  const feld = (befehl: string, inhalt: string) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${befehl} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${inhalt}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
  const titelZeile = (t: string, m: string) => { marke++; return `<w:bookmarkStart w:id="${marke}" w:name="${m}"/>${r(t)}<w:bookmarkEnd w:id="${marke}"/>`; };
  const abschnitt = (fuss: string, zahlen: string, ende = false) => { const s = `<w:sectPr>${fuss}<w:type w:val="nextPage"/><w:pgSz w:w="${tw(210)}" w:h="${tw(297)}"/><w:pgMar w:top="${tw(i.oben)}" w:right="${tw(i.rechts)}" w:bottom="${tw(i.unten)}" w:left="${tw(i.links)}" w:header="708" w:footer="708" w:gutter="0"/>${zahlen}</w:sectPr>`; return ende ? s : `<w:p><w:pPr>${s}</w:pPr></w:p>`; };
  const zentriert = `<w:jc w:val="center"/>`, FUSS = `<w:footerReference w:type="default" r:id="rIdF"/>`, LEER = `<w:footerReference w:type="default" r:id="rIdL"/>`;

  const o: string[] = [];
  o.push(p(r(k.hochschule || " "), "Titelblatt"), p(r(k.studiengang || " "), "Titelblatt"), p("", "Titelblatt"), p("", "Titelblatt"), p(r(k.art), "Titelblatt"), p(r(k.titel), "Titel"), p("", "Titelblatt"));
  for (const [w, t] of k.zeilen) o.push(p(`${r(`${w}:`)}<w:r><w:tab/></w:r>${r(t)}`, "", `<w:tabs><w:tab w:val="left" w:pos="${tw(50)}"/></w:tabs><w:jc w:val="left"/>`));
  o.push(abschnitt(LEER, ""));
  // Verzeichnis als echtes Word-Feld: Rechtsklick, „Felder aktualisieren“
  const zeilen = [...text.flatMap((b) => (b.art === "h" ? [{ t: `${b.nr} ${b.text}`, m: `_K${b.kap.replace(/\W/g, "_")}`, e: b.ebene, s: zahl.get(b.kap) ?? "" }] : [])), ...(literatur.length ? [{ t: "Literaturverzeichnis", m: "_Literatur", e: 1, s: zahl.get("literatur") ?? "" }] : []), { t: "Eigenständigkeitserklärung", m: "_Erklaerung", e: 1, s: zahl.get("erklaerung") ?? "" }];
  const tab = `<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="${tw(breite)}"/></w:tabs>`;
  o.push(p(r("Inhaltsverzeichnis"), "Verzeichnistitel"));
  zeilen.forEach((z, n) => o.push(p(`${n ? "" : `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-3" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>`}<w:hyperlink w:anchor="${z.m}">${r(z.t)}<w:r><w:tab/></w:r>${feld(`PAGEREF ${z.m} \\h`, r(z.s || "1"))}</w:hyperlink>${n === zeilen.length - 1 ? `<w:r><w:fldChar w:fldCharType="end"/></w:r>` : ""}`, `Verzeichnis${z.e}`, tab)));
  if (bilder.length) { o.push(p(r("Abbildungsverzeichnis"), "Verzeichnistitel", "<w:pageBreakBefore/>")); for (const b of bilder) o.push(p(`${r(`Abbildung ${b.nr}: ${b.titel}`)}<w:r><w:tab/></w:r>${feld(`PAGEREF _Bild${b.nr} \\h`, r("1"))}`, "Verzeichnis1", tab)); }
  o.push(abschnitt(FUSS, `<w:pgNumType w:fmt="upperRoman" w:start="2"/>`));
  for (const b of text) {
    if (b.art === "h") o.push(p(titelZeile(`${b.nr} ${b.text}`, `_K${b.kap.replace(/\W/g, "_")}`), `berschrift${b.ebene}`));
    else if (b.art === "bild") o.push(p(bild(b.bild), "", `<w:keepNext/>${zentriert}`), p(titelZeile(`Abbildung ${b.nr}: ${b.bild.titel}`, `_Bild${b.nr}`) + r(quelleBild(b.bild)), "Beschriftung"));
    else if (b.art === "p") o.push(p(`${b.punkt ? `${r("•")}<w:r><w:tab/></w:r>` : ""}${laeufe(b.laeufe)}`, "", b.punkt ? `<w:tabs><w:tab w:val="left" w:pos="${tw(6)}"/></w:tabs><w:ind w:left="${tw(6)}" w:hanging="${tw(6)}"/>` : ""));
  }
  if (literatur.length) { o.push(p(titelZeile("Literaturverzeichnis", "_Literatur"), "berschrift1", "<w:pageBreakBefore/>")); for (const b of literatur) if (b.art === "lit") o.push(p(`${b.nr ? r(`[${b.nr}] `) : ""}${laeufe(b.laeufe)}`, "Literatur")); }
  o.push(p(titelZeile("Eigenständigkeitserklärung", "_Erklaerung"), "berschrift1", "<w:pageBreakBefore/>"), p(r(ERKLAERUNG)), p(""), p(""), p(r("Ort, Datum, Unterschrift"), "", `<w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="auto"/></w:pBdr>`));
  o.push(abschnitt(FUSS, `<w:pgNumType w:fmt="decimal" w:start="1"/>`, true));

  const schrift = `<w:rFonts w:ascii="${i.schrift}" w:hAnsi="${i.schrift}" w:cs="${i.schrift}" w:eastAsia="${i.schrift}"/>`, sz = (n: number) => `<w:sz w:val="${Math.round(n * 2)}"/><w:szCs w:val="${Math.round(n * 2)}"/>`, zeile = Math.round(i.zeile * 240);
  const st = (id: string, name: string, pp: string, rp = "", basis = "Standard") => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="${basis}"/><w:next w:val="Standard"/><w:qFormat/><w:pPr>${pp}</w:pPr><w:rPr>${rp}</w:rPr></w:style>`;
  const styles = `${XML}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr>${schrift}${sz(i.punkt)}<w:lang w:val="de-DE"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Standard"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="120" w:line="${zeile}" w:lineRule="auto"/><w:jc w:val="both"/></w:pPr></w:style>`
    + [1, 2, 3].map((e) => st(`berschrift${e}`, `heading ${e}`, `<w:keepNext/><w:keepLines/><w:spacing w:before="${e === 1 ? 360 : 240}" w:after="120"/><w:jc w:val="left"/><w:outlineLvl w:val="${e - 1}"/>`, `<w:b/>${sz(i.punkt + [4, 2, 0][e - 1])}`)).join("")
    + [1, 2, 3].map((e) => st(`Verzeichnis${e}`, `toc ${e}`, `<w:spacing w:after="60" w:line="276" w:lineRule="auto"/><w:ind w:left="${tw(7 * (e - 1))}"/><w:jc w:val="left"/>`)).join("")
    + st("Verzeichnistitel", "Verzeichnistitel", `<w:spacing w:after="240"/><w:jc w:val="left"/>`, `<w:b/>${sz(i.punkt + 4)}`) + st("Titelblatt", "Titelblatt", zentriert) + st("Titel", "Title", `<w:spacing w:before="480" w:after="480"/>${zentriert}`, `<w:b/>${sz(i.punkt + 8)}`)
    + st("Beschriftung", "caption", `<w:spacing w:after="240" w:line="240" w:lineRule="auto"/>${zentriert}`, sz(i.punkt - 2)) + st("Literatur", "Literatur", `<w:spacing w:after="120" w:line="276" w:lineRule="auto"/><w:ind w:left="${tw(10)}" w:hanging="${tw(10)}"/><w:jc w:val="left"/>`) + st("Funotentext", "footnote text", `<w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="left"/>`, sz(10))
    + `<w:style w:type="character" w:styleId="Funotenzeichen"><w:name w:val="footnote reference"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style></w:styles>`;
  const rel = (id: string, art: string, ziel: string) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${art}" Target="${ziel}"/>`;
  const teil = (n: string, t: string) => `<Override PartName="/word/${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${t}+xml"/>`;
  const RELS = `xmlns="http://schemas.openxmlformats.org/package/2006/relationships"`;
  return packe([
    ["[Content_Types].xml", `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>${teil("document", "document.main")}${teil("styles", "styles")}${teil("footnotes", "footnotes")}${teil("footer1", "footer")}${teil("footer2", "footer")}</Types>`],
    ["_rels/.rels", `${XML}<Relationships ${RELS}>${rel("rId1", "officeDocument", "word/document.xml")}</Relationships>`],
    ["word/document.xml", `${XML}<w:document ${NS}><w:body>${o.join("")}</w:body></w:document>`],
    ["word/_rels/document.xml.rels", `${XML}<Relationships ${RELS}>${rel("rIdS", "styles", "styles.xml")}${rel("rIdN", "footnotes", "footnotes.xml")}${rel("rIdF", "footer", "footer1.xml")}${rel("rIdL", "footer", "footer2.xml")}${rels.join("")}</Relationships>`],
    ["word/styles.xml", styles],
    ["word/footnotes.xml", `${XML}<w:footnotes ${NS}><w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>${fn.map((t, n) => `<w:footnote w:id="${n + 1}">${p(`<w:r><w:rPr><w:rStyle w:val="Funotenzeichen"/></w:rPr><w:footnoteRef/></w:r>${r(" ")}${t}`, "Funotentext")}</w:footnote>`).join("")}</w:footnotes>`],
    ["word/footer1.xml", `${XML}<w:ftr ${NS}>${p(feld("PAGE", r("1")), "", zentriert)}</w:ftr>`], ["word/footer2.xml", `${XML}<w:ftr ${NS}><w:p/></w:ftr>`], ...medien,
  ]);
}

/* ---------- Lesen ---------- */
export interface Kommentar { von: string; text: string; stelle: string; kapitel: number }
/** Kapitel weglassen, ohne dass Kommentare danach am falschen Kapitel hängen */
export function behalte(kapitel: Kapitel[], kommentare: Kommentar[], ja: (k: Kapitel) => boolean): { kapitel: Kapitel[]; kommentare: Kommentar[] } { const l = kapitel.filter(ja); return { kapitel: l, kommentare: kommentare.map((k) => ({ ...k, kapitel: kapitel[k.kapitel] ? l.indexOf(kapitel[k.kapitel]) : -1 })) }; }
export interface Gelesen { kapitel: Kapitel[]; kommentare: Kommentar[]; /** Text vor dem ersten Kapitel, meist das Titelblatt */ vorn: string; titel: string; /** Tabellenzeilen, Zellen mit zwei Leerzeichen getrennt */ zeilen: string[]; dateien: { titel: string; blob: Blob }[]; /** was nicht mitkam */ bilder: number; tabellen: number; formeln: number }
/** übliche Überschriften, auch wenn sie nicht als Überschrift formatiert sind */
export const BEKANNT = /^(?:einleitung|einführung|theoretische grundlagen|theorie|grundlagen|stand der forschung|methode|methodik|methodisches vorgehen|ergebnisse|diskussion|fazit|fazit und ausblick|schluss|zusammenfassung|abstract|literatur|literaturverzeichnis|quellenverzeichnis|quellen|anhang|abbildungsverzeichnis|tabellenverzeichnis|inhaltsverzeichnis|abkürzungsverzeichnis|(?:eigenständigkeits|selbstständigkeits|eidesstattliche |ehrenwörtliche )erklärung)$/i;
const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
export async function lies(buf: ArrayBuffer): Promise<Gelesen> {
  const roh = await entpackeRoh(new Uint8Array(buf), (n) => /^word\/(?:(?:document|styles|comments|footnotes)\.xml|_rels\/document\.xml\.rels|media\/[^/]+\.(?:png|jpe?g|gif))$/i.test(n)), dec = new TextDecoder(), d = new Map([...roh].filter(([n]) => /\.(xml|rels)$/.test(n)).map(([n, b]) => [n, dec.decode(b)])), xml = (n: string) => { const t = d.get(n); return t ? new DOMParser().parseFromString(t, "application/xml") : null; };
  const doc = xml("word/document.xml"); if (!doc || doc.querySelector("parsererror")) throw new Error("keine Word-Datei");
  const alle = (e: Document | Element, n: string) => [...e.getElementsByTagNameNS(W, n)], att = (e: Element | null | undefined, n: string) => e?.getAttributeNS(W, n) ?? "";
  const ebene = new Map<string, number>(), weg = new Set<string>(), titelStil = new Set<string>(), punkte = new Set<string>();
  for (const s of alle(xml("word/styles.xml") ?? doc, "style")) {
    const id = att(s, "styleId"), name = att(alle(s, "name")[0], "val"), ol = alle(s, "outlineLvl")[0], m = /^(?:heading|überschrift) (\d)$/i.exec(name);
    if (/^(title|titel)$/i.test(name)) titelStil.add(id); if (/^(list (bullet|number)|aufzählungszeichen|listennummer)/i.test(name)) punkte.add(id);
    if (/^(toc|verzeichnis|table of figures|abbildungsverzeichnis)/i.test(name)) weg.add(id); else if (m || ol) ebene.set(id, m ? Number(m[1]) : Number(att(ol, "val")) + 1);
  }
  const reinText = (e: Element): string => alle(e, "p").map((q) => alle(q, "t").map((t) => t.textContent).join("")).join(" ").trim();
  const fuss = new Map(alle(xml("word/footnotes.xml") ?? new Document(), "footnote").map((f) => [att(f, "id"), reinText(f)]));
  const kom = new Map(alle(xml("word/comments.xml") ?? new Document(), "comment").map((c) => [att(c, "id"), { von: att(c, "author"), text: reinText(c) }]));
  const kapitel: Kapitel[] = [], kommentare: Kommentar[] = [], offen = new Map<string, string>(); let bilder = 0, formeln = 0, titelZeile = "";
  const vorn: string[] = [], dateien: Gelesen["dateien"] = [], ziel = new Map([...(xml("word/_rels/document.xml.rels")?.getElementsByTagName("Relationship") ?? [])].map((q) => [q.getAttribute("Id") ?? "", `word/${(q.getAttribute("Target") ?? "").replace(/^\/?word\//, "")}`]));
  /** Bild mitnehmen; true = hat geklappt */
  const nimmBild = (e: Element): boolean => { let gut = false; for (const b of [...e.getElementsByTagName("*")].filter((q) => q.localName === "blip")) { const n = ziel.get(b.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "embed") ?? "") ?? "", dat = roh.get(n); if (!dat) continue; dateien.push({ titel: `Bild ${dateien.length + 1}`, blob: new Blob([dat as BlobPart], { type: /png$/i.test(n) ? "image/png" : /gif$/i.test(n) ? "image/gif" : "image/jpeg" }) }); hier.push(dateien.length - 1); gut = true; } return gut; };
  let hier: number[] = [], wartet: number[] = [];
  const absaetze = alle(doc, "p"), hatStil = absaetze.some((q) => { const n = ebene.get(att(alle(q, "pStyle")[0], "val")); return !!n && n <= 3; });
  for (const q of absaetze) {
    const id = att(alle(q, "pStyle")[0], "val"); if (weg.has(id)) continue;
    let t = ""; hier = [];
    const geh = (e: Element) => {
      for (const c of [...e.children]) {
        const n = c.localName; let neu = "";
        if (n === "t") neu = c.textContent ?? ""; else if (n === "tab") neu = "\t"; else if (n === "br" || n === "cr") neu = " "; else if (n === "noBreakHyphen") neu = "-";
        else if (n === "footnoteReference") { const f = fuss.get(att(c, "id")); neu = f ? ` (Fußnote: ${f})` : ""; }
        else if (n === "commentRangeStart") { offen.set(att(c, "id"), ""); continue; }
        else if (n === "commentRangeEnd") { const i = att(c, "id"), k = kom.get(i); if (k) kommentare.push({ ...k, stelle: (offen.get(i) ?? "").trim(), kapitel: kapitel.length - 1 }); kom.delete(i); offen.delete(i); continue; }
        else if (n === "drawing" || n === "pict" || n === "object") { if (!nimmBild(c)) bilder++; continue; } else if (n === "oMath") { formeln++; continue; }
        // Gelöschtes aus „Änderungen nachverfolgen“, Feldbefehle, Textfelder und innere Absätze nicht mitnehmen
        else if (["del", "moveFrom", "instrText", "delText", "pPr", "rPr", "p", "AlternateContent"].includes(n)) { if (n === "AlternateContent" && !nimmBild(c)) bilder++; continue; } else { geh(c); continue; }
        t += neu; for (const [i, s] of offen) offen.set(i, s + neu);
      }
    };
    geh(q); t = t.replace(/\t/g, " ").replace(/ {2,}/g, " ").trim();
    if (hier.length) { const k = kapitel.at(-1); for (const i of hier) { if (k) k.text += `${k.text ? "\n" : ""}\u0001${i}\u0001`; } wartet = hier; }
    if (!t) continue;
    // Bildunterschrift gehört zum Bild davor
    const bu = wartet.length === 1 && /^(?:Abbildung|Abb\.|Bild)\s*\d+\s*[:.–-]?\s*(.{2,200})$/i.exec(t); if (bu) { dateien[wartet[0]].titel = bu[1].replace(/[[\]\n]/g, " ").trim(); wartet = []; continue; } if (!hier.length) wartet = [];
    if (titelStil.has(id)) titelZeile ||= t;
    let e = ebene.get(id) ?? (alle(q, "outlineLvl")[0] ? Number(att(alle(q, "outlineLvl")[0], "val")) + 1 : 0);
    if (!hatStil) { const m = /^(\d{1,2}(?:\.\d{1,2}){0,2})\.?\s+\p{Lu}/u.exec(t); if (m && t.length < 110 && !/[.…]\s*\d+$|[.;:]$/.test(t)) e = m[1].split(".").length; else if (BEKANNT.test(t)) e = 1; }
    if (e >= 1 && e <= 3) kapitel.push({ id: neueId(), ebene: e as 1 | 2 | 3, titel: t.replace(/^\d+(\.\d+)*\.?\s+/, ""), text: "", seiten: 0, fertig: false });
    else if (kapitel.length) kapitel[kapitel.length - 1].text += `${kapitel[kapitel.length - 1].text ? "\n" : ""}${alle(q, "numPr").length || punkte.has(id) ? "- " : ""}${t}`; else vorn.push(t);
  }
  for (const k of kom.values()) kommentare.push({ ...k, stelle: "", kapitel: -1 });
  // zwei gleiche Bildtitel wären im Text nicht zu unterscheiden
  const da = new Set<string>(); for (const b of dateien) { const t = b.titel; let n = 2; while (da.has(b.titel)) b.titel = `${t} ${n++}`; da.add(b.titel); }
  for (const k of kapitel) k.text = k.text.replace(/\u0001(\d+)\u0001/g, (_, i: string) => `[Bild: ${dateien[Number(i)].titel}]`);
  const zeilen = alle(doc, "tr").map((q) => alle(q, "tc").map((c) => alle(c, "t").map((t) => t.textContent).join("").trim()).filter(Boolean).join("  "));
  return { ...behalte(kapitel, kommentare, (k) => !(/^(inhalts|abbildungs|tabellen)verzeichnis$/i.test(k.titel) && !k.text.trim())), vorn: vorn.join("\n"), titel: titelZeile, zeilen, dateien, bilder, tabellen: alle(doc, "tbl").length, formeln };
}

/* ---------- Kalender ---------- */
const ics = (s: string): string => s.replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\r?\n/g, "\\n");
/** Zeilen über 75 Byte umbrechen (Vorgabe des Formats) */
const falte = (z: string): string => { const e = new TextEncoder(); let o = "", n = 0; for (const c of z) { const l = e.encode(c).length; if (n + l > 73) { o += "\r\n "; n = 1; } o += c; n += l; } return o; };
/** `taeglich` = Uhrzeit HH:MM für die tägliche Erinnerung, bis zur Abgabe oder 60 Tage */
export function kalender(a: Arbeit, jetzt = new Date(), taeglich = ""): string {
  const tag = (d: string) => d.replace(/-/g, ""), folge = (d: string) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); }, st = jetzt.toISOString().replace(/[-:]|\.\d+/g, "");
  const ev = (id: string, titel: string, datum: string, uhr: string, alarm: string[]) => (/^\d{4}-\d\d-\d\d$/.test(datum) ? ["BEGIN:VEVENT", `UID:${id}@mein-studium`, `DTSTAMP:${st}`, ...(uhr ? [`DTSTART:${tag(datum)}T${uhr.replace(":", "")}00`, "DURATION:PT1H"] : [`DTSTART;VALUE=DATE:${tag(datum)}`, `DTEND;VALUE=DATE:${tag(folge(datum))}`]), `SUMMARY:${ics(titel)}`, ...alarm.flatMap((t) => ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${ics(titel)}`, `TRIGGER:${t}`, "END:VALARM"]), "END:VEVENT"] : []);
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Mein Studium//DE", "CALSCALE:GREGORIAN",
    ...ev("abgabe", `Abgabe ${a.info.art}`, a.info.abgabe, "", ["-P14D", "-P7D", "-P2D"]), ...ev("kolloquium", "Kolloquium", a.info.kolloquium, "", ["-P7D", "-P1D"]),
    ...a.termine.flatMap((t) => ev(t.id, t.titel, t.datum, t.uhr, t.uhr ? ["-P1D", "-PT1H"] : ["-PT15H"])), ...a.aufgaben.filter((t) => !t.erledigt).flatMap((t) => ev(t.id, t.text, t.datum, "", ["PT9H"])),
    ...(taeglich ? ["BEGIN:VEVENT", "UID:schreiben@mein-studium", `DTSTAMP:${st}`, `DTSTART:${tag(heute(jetzt))}T${taeglich.replace(":", "")}00`, "DURATION:PT20M", `RRULE:FREQ=DAILY;${a.info.abgabe ? `UNTIL=${tag(a.info.abgabe)}T235959` : "COUNT=60"}`, "SUMMARY:20 Minuten für die Arbeit", "DESCRIPTION:Ein Absatz reicht.", "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:20 Minuten für die Arbeit", "TRIGGER:PT0M", "END:VALARM", "END:VEVENT"] : []),
    "END:VCALENDAR", ""].map(falte).join("\r\n");
}
export const dateiName = (a: Arbeit, endung: string): string => `${(a.info.titel || a.info.art || "Arbeit").replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, 60) || "Arbeit"} ${datumDe(heute())}.${endung}`;
