/**
 * Literatur suchen über Crossref (https://www.crossref.org, frei nutzbar, ohne Anmeldung) und Listen aus Citavi, Zotero
 * oder dem Bibliothekskatalog einlesen (RIS). An Crossref gehen nur die Suchwörter. Vorschläge bestehen aus Thema und Kapitelname.
 */
import { neueId, type Quelle } from "./modell";

export type Fund = Omit<Quelle, "kuerzel">;
const API = "https://api.crossref.org/works";
const FELDER = "DOI,title,subtitle,author,editor,issued,container-title,volume,issue,page,publisher,publisher-location,type,abstract";
export const leereQuelle = (): Fund => ({ id: neueId(), typ: "buch", autoren: [], jahr: "", titel: "", zeitschrift: "", band: "", heft: "", seiten: "", verlag: "", ort: "", doi: "", url: "", abruf: "", kurz: "", notiz: "", gelesen: false, stellen: [] });

const eins = (v: unknown): string => String(Array.isArray(v) ? v[0] ?? "" : v ?? "");
/** Auszeichnungen und Zeichen wie &amp; aus den gelieferten Texten nehmen (nur als Text, nie als Seite) */
export const sauber = (s: string): string => s.replace(/<\/?(?:jats:)?title[^>]*>/g, " ").replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#0?39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
export function ausCrossref(x: Record<string, unknown>): Fund | null {
  const titel = sauber(eins(x.title)), unter = sauber(eins(x.subtitle)), typ = String(x.type ?? "");
  if (!titel) return null;
  const leute = (Array.isArray(x.author) && x.author.length ? x.author : Array.isArray(x.editor) ? x.editor : []) as { family?: string; given?: string; name?: string }[];
  const jahr = (x.issued as { "date-parts"?: unknown[][] } | undefined)?.["date-parts"]?.[0]?.[0];
  return {
    ...leereQuelle(), typ: typ === "journal-article" ? "artikel" : /chapter|proceedings-article|book-section|entry/.test(typ) ? "beitrag" : "buch",
    autoren: leute.map((p) => sauber(p.family ? `${p.family}${p.given ? `, ${p.given}` : ""}` : p.name ?? "")).filter(Boolean),
    jahr: jahr ? String(jahr) : "", titel: unter && !titel.includes(unter) ? `${titel}: ${unter}` : titel,
    zeitschrift: sauber(eins(x["container-title"])), band: eins(x.volume), heft: eins(x.issue), seiten: eins(x.page).replace(/-+/g, "–"),
    verlag: sauber(eins(x.publisher)), ort: sauber(eins(x["publisher-location"])), doi: eins(x.DOI), kurz: sauber(eins(x.abstract)).replace(/^(Abstract|Zusammenfassung)[:.]?\s*/i, ""),
  };
}
export interface Filter { ab: string; typ: "" | "artikel" | "buch"; kurz: boolean }
const TYP = { artikel: ["journal-article"], buch: ["book", "monograph", "edited-book"] };
export function suchAdresse(worte: string, f: Filter): string {
  const p = new URLSearchParams({ "query.bibliographic": worte.slice(0, 300), rows: "20", select: FELDER }), fi: string[] = [];
  if (/^\d{4}$/.test(f.ab)) fi.push(`from-pub-date:${f.ab}`);
  if (f.typ) fi.push(...TYP[f.typ].map((t) => `type:${t}`));
  if (f.kurz) fi.push("has-abstract:true");
  if (fi.length) p.set("filter", fi.join(","));
  return `${API}?${p}`;
}
export const doiAus = (s: string): string => /\b(10\.\d{4,9}\/[^\s"<>]+)/.exec(s)?.[1].replace(/[.,;)]+$/, "") ?? "";
export async function suche(worte: string, f: Filter, holen: typeof fetch = fetch): Promise<Fund[]> {
  const doi = doiAus(worte), res = await holen(doi ? `${API}/${encodeURIComponent(doi)}` : suchAdresse(worte, f), { referrerPolicy: "no-referrer", credentials: "omit" });
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(res.status === 429 ? "zu oft" : `http ${res.status}`);
  const m = (await res.json() as { message?: { items?: Record<string, unknown>[] } & Record<string, unknown> }).message;
  return (doi ? [m ?? {}] : m?.items ?? []).map(ausCrossref).filter((x): x is Fund => !!x);
}

/** RIS-Datei (Export aus Citavi, Zotero, EndNote, Bibliothekskatalog) */
export function ausRis(datei: string): Fund[] {
  const out: Fund[] = [];
  let q: Fund | null = null, von = "";
  for (const z of datei.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const m = /^([A-Z][A-Z0-9])  - ?(.*)$/.exec(z); if (!m) continue;
    const [, tag, w0] = m, w = w0.trim();
    if (tag === "TY") { q = leereQuelle(); von = ""; q.typ = /^(JOUR|JFULL|MGZN|NEWS|EJOUR)$/.test(w) ? "artikel" : /^(CHAP|CONF|CPAPER|ECHAP)$/.test(w) ? "beitrag" : /^(ELEC|WEB|BLOG)$/.test(w) ? "web" : "buch"; continue; }
    if (!q) continue;
    if (tag === "ER") { if (von && !/[-–]/.test(q.seiten)) q.seiten = q.seiten ? `${von}–${q.seiten}` : von; if (q.titel) out.push(q); q = null; continue; }
    if (tag === "AU" || tag === "A1") q.autoren.push(w);
    else if (tag === "TI" || tag === "T1") q.titel = w;
    else if (tag === "T2" || tag === "JO" || tag === "JF" || tag === "BT") q.zeitschrift ||= w;
    else if (tag === "PY" || tag === "Y1") q.jahr = /\d{4}/.exec(w)?.[0] ?? "";
    else if (tag === "VL") q.band = w; else if (tag === "IS") q.heft = w;
    else if (tag === "SP") von = w.replace(/-+/, "–"); else if (tag === "EP") q.seiten = w;
    else if (tag === "PB") q.verlag = w; else if (tag === "CY") q.ort = w; else if (tag === "DO") q.doi = doiAus(w) || w; else if (tag === "UR") q.url ||= w; else if (tag === "AB" || tag === "N2") q.kurz = w;
  }
  return out;
}
