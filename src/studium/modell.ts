/**
 * „Mein Studium“: Daten einer Abschlussarbeit und des Studiums. Alles liegt nur auf dem Gerät (speicher.ts).
 * Belege stehen lesbar im Text: [Muster 2022, S. 31]. „Muster 2022“ ist das Kürzel der Quelle.
 * Bilder stehen als eigene Zeile im Text: [Bild: Titel].
 */
export type Stil = "apa" | "harvard" | "fussnote" | "ieee";
export const STILE: Record<Stil, string> = { apa: "APA (Muster, 2022, S. 31)", harvard: "Harvard (Muster 2022, S. 31)", fussnote: "Fußnoten", ieee: "Nummern [1]" };

export interface Info {
  titel: string; art: string; name: string; matrikel: string; hochschule: string; studiengang: string;
  betreuung: string; zweit: string; ort: string;
  /** JJJJ-MM-TT, leer = noch offen */
  abgabe: string; kolloquium: string;
  seiten: number; stil: Stil;
  links: number; rechts: number; oben: number; unten: number;
  punkt: number; zeile: number; schrift: "Times New Roman" | "Arial";
  ki: "offen" | "nein" | "ja";
}
export interface Frage { thema: string; gruppe: string; ort: string; zeit: string; frage: string }
export interface Kapitel { id: string; ebene: 1 | 2 | 3; titel: string; text: string; seiten: number; fertig: boolean; /** ein Satz: was dieses Kapitel zur Forschungsfrage beiträgt */ kern?: string }
export interface Stelle { id: string; seite: string; text: string }
export interface Quelle {
  id: string; kuerzel: string; typ: "artikel" | "buch" | "beitrag" | "web";
  /** „Nachname, Vorname“; Einrichtungen ohne Komma */
  autoren: string[];
  jahr: string; titel: string; zeitschrift: string; band: string; heft: string; seiten: string;
  verlag: string; ort: string; doi: string; url: string; abruf: string;
  kurz: string; notiz: string; gelesen: boolean; stellen: Stelle[];
}
export interface Bild { id: string; titel: string; quelle: string; data: string; w: number; h: number }
export interface Gedanke { id: string; text: string; kapitel: string }
export interface Aufgabe { id: string; text: string; kapitel: string; datum: string; erledigt: boolean; von: string }
/** Datei, die zur Arbeit gehört, aber nicht hineinkommt (Gesprächsprotokoll, Leitfaden, Exposé): nur der gelesene Text */
export interface Unterlage { id: string; name: string; art: string; text: string; kapitel: string; at: number; /** Material: bestätigt, dass man niemanden darin erkennt. Vorher bleibt es auf dem Gerät. */ anonym?: boolean }
export interface Termin { id: string; titel: string; datum: string; uhr: string }
export interface Modul { id: string; name: string; ects: number; note: string; zaehlt: boolean; bestanden: boolean }
export type Recht = "lesen" | "kommentieren" | "vorschlagen";
/** Vorschlag oder Hinweis, der über einen Link ankam. `alt` = der Absatz, wie ihn die andere Person gesehen hat. */
export interface Beitrag { id: string; art: "vorschlag" | "hinweis"; kapitel: string; alt: string; neu: string; name: string; at: number; stand: "offen" | "ja" | "nein" }
export interface Freigabe { room: string; key: string; owner: string; token: string; umfang: string[]; was: string; recht: Recht; bis: number; code: string; fuer: string }
export interface Arbeit {
  v: 1; info: Info; frage: Frage; methode: { weg: "" | "umfrage" | "interview" | "literatur"; warum: string; haken: number[] };
  kapitel: Kapitel[]; quellen: Quelle[]; bilder: Bild[]; gedanken: Gedanke[]; aufgaben: Aufgabe[]; unterlagen: Unterlage[]; termine: Termin[];
  module: Modul[]; ectsZiel: number; abgabeHaken: number[]; antworten: Record<string, { text: string; punkte: number[] }>;
  beitraege: Beitrag[]; freigaben: Freigabe[];
  /** zuletzt bearbeitet / zuletzt als Datei gesichert (ms) */
  at: number; gesichert: number; zuletzt: string;
}

export const neueId = (): string => Math.random().toString(36).slice(2, 10);
export const heute = (d = new Date()): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const datumDe = (iso: string): string => (/^\d{4}-\d\d-\d\d$/.test(iso) ? iso.split("-").reverse().join(".") : iso);
export const tageBis = (iso: string, von = heute()): number => Math.round((Date.parse(`${iso}T12:00:00Z`) - Date.parse(`${von}T12:00:00Z`)) / 864e5);

const kap = (titel: string, seiten: number, ebene: 1 | 2 | 3 = 1): Kapitel => ({ id: neueId(), ebene, titel, text: "", seiten, fertig: false });
export function neueArbeit(): Arbeit {
  return {
    v: 1,
    info: { titel: "", art: "Bachelorarbeit", name: "", matrikel: "", hochschule: "", studiengang: "", betreuung: "", zweit: "", ort: "", abgabe: "", kolloquium: "", seiten: 40, stil: "apa", links: 30, rechts: 25, oben: 25, unten: 25, punkt: 12, zeile: 1.5, schrift: "Times New Roman", ki: "offen" },
    frage: { thema: "", gruppe: "", ort: "", zeit: "", frage: "" }, methode: { weg: "", warum: "", haken: [] },
    kapitel: [kap("Einleitung", 4), kap("Theorie", 12), kap("Methode", 7), kap("Ergebnisse", 9), kap("Diskussion", 6), kap("Fazit", 2)],
    quellen: [], bilder: [], gedanken: [], aufgaben: [], unterlagen: [], termine: [], module: [], ectsZiel: 180, abgabeHaken: [], antworten: {}, beitraege: [], freigaben: [],
    at: 0, gesichert: 0, zuletzt: "",
  };
}

const text = (v: unknown, max = 5000): string => (typeof v === "string" ? v.slice(0, max) : "");
const zahl = (v: unknown, d: number, min: number, max: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d);
const liste = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
const eins = <T extends string>(v: unknown, a: readonly T[], d: T): T => (a.includes(v as T) ? (v as T) : d);
const nummern = (v: unknown): number[] => (Array.isArray(v) ? v.filter((x) => Number.isInteger(x)) : []);
const wahr = (v: unknown): boolean => v === true;
const kennung = (v: unknown): string => (typeof v === "string" && /^[\w-]{1,40}$/.test(v) ? v : neueId());
/** Bild nur als eingebettetes Rasterbild, nie eine fremde Adresse */
const bildData = (v: unknown): string => (typeof v === "string" && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : "");

/** Gespeichertes oder geöffnetes prüfen und auf den heutigen Aufbau bringen; null = keine Datei von hier */
export function pruefeDatei(roh: unknown): Arbeit | null {
  if (!roh || typeof roh !== "object" || (roh as { v?: unknown }).v !== 1 || !Array.isArray((roh as { kapitel?: unknown }).kapitel) || !(roh as { info?: unknown }).info) return null;
  const r = roh as Record<string, unknown>, leer = neueArbeit(), i = r.info as Record<string, unknown>, f = (r.frage ?? {}) as Record<string, unknown>, m = (r.methode ?? {}) as Record<string, unknown>;
  const info = { ...leer.info };
  for (const k of ["titel", "art", "name", "matrikel", "hochschule", "studiengang", "betreuung", "zweit", "ort", "abgabe", "kolloquium"] as const) info[k] = text(i[k], 400) || (k === "art" ? info.art : "");
  for (const k of ["abgabe", "kolloquium"] as const) if (!/^\d{4}-\d\d-\d\d$/.test(info[k])) info[k] = "";
  info.seiten = zahl(i.seiten, 40, 1, 500); info.stil = eins(i.stil, ["apa", "harvard", "fussnote", "ieee"], "apa");
  for (const k of ["links", "rechts", "oben", "unten"] as const) info[k] = zahl(i[k], info[k], 5, 60);
  info.punkt = zahl(i.punkt, 12, 8, 16); info.zeile = zahl(i.zeile, 1.5, 1, 2.5); info.schrift = eins(i.schrift, ["Times New Roman", "Arial"], "Times New Roman"); info.ki = eins(i.ki, ["offen", "nein", "ja"], "offen");
  const ant: Arbeit["antworten"] = {};
  for (const [k, v] of Object.entries((r.antworten ?? {}) as Record<string, { text?: unknown; punkte?: unknown }>)) if (/^[\w-]{1,40}$/.test(k) && v) ant[k] = { text: text(v.text, 20000), punkte: nummern(v.punkte) };
  return {
    v: 1, info,
    frage: { thema: text(f.thema), gruppe: text(f.gruppe), ort: text(f.ort), zeit: text(f.zeit), frage: text(f.frage) },
    methode: { weg: eins(m.weg, ["", "umfrage", "interview", "literatur"], ""), warum: text(m.warum), haken: nummern(m.haken) },
    kapitel: liste(r.kapitel).map((k) => ({ id: kennung(k.id), ebene: zahl(k.ebene, 1, 1, 3) as 1 | 2 | 3, titel: text(k.titel, 300), text: text(k.text, 2_000_000), seiten: zahl(k.seiten, 0, 0, 500), fertig: wahr(k.fertig), ...(text(k.kern, 1000) ? { kern: text(k.kern, 1000) } : {}) })),
    quellen: liste(r.quellen).map((q) => ({
      id: kennung(q.id), kuerzel: text(q.kuerzel, 120), typ: eins(q.typ, ["artikel", "buch", "beitrag", "web"], "buch"), autoren: Array.isArray(q.autoren) ? q.autoren.map((a) => text(a, 200)).filter(Boolean) : [],
      jahr: text(q.jahr, 10), titel: text(q.titel, 1000), zeitschrift: text(q.zeitschrift, 500), band: text(q.band, 40), heft: text(q.heft, 40), seiten: text(q.seiten, 40), verlag: text(q.verlag, 300), ort: text(q.ort, 200),
      doi: text(q.doi, 300), url: text(q.url, 1000), abruf: text(q.abruf, 10), kurz: text(q.kurz, 20000), notiz: text(q.notiz, 50000), gelesen: wahr(q.gelesen),
      stellen: liste(q.stellen).map((s) => ({ id: kennung(s.id), seite: text(s.seite, 40), text: text(s.text, 20000) })),
    })),
    bilder: liste(r.bilder).map((b) => ({ id: kennung(b.id), titel: text(b.titel, 300), quelle: text(b.quelle, 500), data: bildData(b.data), w: zahl(b.w, 100, 1, 20000), h: zahl(b.h, 100, 1, 20000) })).filter((b) => b.data),
    gedanken: liste(r.gedanken).map((g) => ({ id: kennung(g.id), text: text(g.text), kapitel: text(g.kapitel, 40) })),
    aufgaben: liste(r.aufgaben).map((a) => ({ id: kennung(a.id), text: text(a.text), kapitel: text(a.kapitel, 40), datum: text(a.datum, 10), erledigt: wahr(a.erledigt), von: text(a.von, 100) })),
    unterlagen: liste(r.unterlagen).map((u) => ({ id: kennung(u.id), name: text(u.name, 300), art: text(u.art, 60), text: text(u.text, 2_000_000), kapitel: text(u.kapitel, 40), at: zahl(u.at, 0, 0, 9e15), ...(u.anonym === true && { anonym: true }) })),
    termine: liste(r.termine).map((t) => ({ id: kennung(t.id), titel: text(t.titel, 300), datum: text(t.datum, 10), uhr: text(t.uhr, 5) })),
    module: liste(r.module).map((x) => ({ id: kennung(x.id), name: text(x.name, 200), ects: zahl(x.ects, 0, 0, 60), note: text(x.note, 5), zaehlt: x.zaehlt !== false, bestanden: wahr(x.bestanden) })),
    ectsZiel: zahl(r.ectsZiel, 180, 1, 400), abgabeHaken: nummern(r.abgabeHaken), antworten: ant,
    beitraege: liste(r.beitraege).map((b) => ({ id: kennung(b.id), art: eins(b.art, ["vorschlag", "hinweis"], "hinweis"), kapitel: text(b.kapitel, 40), alt: text(b.alt, 50000), neu: text(b.neu, 50000), name: text(b.name, 80), at: zahl(b.at, 0, 0, 9e15), stand: eins(b.stand, ["offen", "ja", "nein"], "offen") })),
    freigaben: liste(r.freigaben).filter((x) => typeof x.room === "string" && typeof x.owner === "string").map((x) => ({ room: text(x.room, 40), key: text(x.key, 80), owner: text(x.owner, 80), token: text(x.token, 80), umfang: Array.isArray(x.umfang) ? x.umfang.map((u) => text(u, 40)) : [], was: text(x.was, 300), recht: eins(x.recht, ["lesen", "kommentieren", "vorschlagen"], "lesen"), bis: zahl(x.bis, 0, 0, 9e15), code: text(x.code, 12), fuer: text(x.fuer, 80) })),
    at: zahl(r.at, 0, 0, 9e15), gesichert: zahl(r.gesichert, 0, 0, 9e15), zuletzt: text(r.zuletzt, 40),
  };
}

/** Kapitelnummern: 1, 1.1, 2 … */
export function nummeriere(kapitel: Kapitel[]): string[] {
  const n = [0, 0, 0];
  return kapitel.map((k) => { n[k.ebene - 1]++; for (let i = k.ebene; i < 3; i++) n[i] = 0; return n.slice(0, k.ebene).map((x) => x || 1).join("."); });
}
export const absaetze = (t: string): string[] => t.split(/\n+/).map((x) => x.trim()).filter(Boolean);
export const woerter = (t: string): number => (t.replace(/\[[^\]\n]*\]/g, " ").match(/[\p{L}\p{N}][\p{L}\p{N}’'-]*/gu) ?? []).length;

/**
 * Vorschlag übernehmen: genau den Absatz ersetzen, den die andere Person gesehen hat.
 * null = der Absatz wurde inzwischen geändert oder steht mehrmals im Kapitel, dann entscheidet der Mensch von Hand.
 */
export function uebernimm(kapitelText: string, alt: string, neu: string): string | null {
  const zeilen = kapitelText.split("\n"), i = zeilen.findIndex((z) => z.trim() === alt.trim());
  if (i < 0 || !alt.trim() || zeilen.some((z, j) => j > i && z.trim() === alt.trim())) return null;
  zeilen[i] = neu.trim();
  return zeilen.join("\n");
}
export interface Teil { t: string; art: "" | "weg" | "neu" }
/** Unterschied Wort für Wort (für die farbige Anzeige) */
export function unterschied(alt: string, neu: string): Teil[] {
  const a = alt.split(/(\s+)/), b = neu.split(/(\s+)/);
  if (a.length * b.length > 4_000_000) return [{ t: alt, art: "weg" }, { t: " ", art: "" }, { t: neu, art: "neu" }];
  const L = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: Teil[] = [], add = (t: string, art: Teil["art"]) => { const l = out.at(-1); if (l && l.art === art) l.t += t; else if (t) out.push({ t, art }); };
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { add(a[i], ""); i++; j++; }
    else if (i < a.length && (j >= b.length || L[i + 1][j] >= L[i][j + 1])) add(a[i++], "weg");
    else add(b[j++], "neu");
  }
  // kaum etwas gleich: alt und neu im Ganzen, sonst liest man nur Schnipsel
  const w = (x: string) => x.split(/\s+/).filter(Boolean).length, gleich = out.reduce((n, x) => n + (x.art ? 0 : w(x.t)), 0);
  return gleich < Math.max(w(alt), w(neu)) * 0.35 ? [{ t: alt, art: "weg" }, { t: " ", art: "" }, { t: neu, art: "neu" }] : out;
}

/** Notenschnitt nach ECTS, nur gezählte und benotete Module; null = noch keine Note */
export function schnitt(module: Modul[]): number | null {
  let s = 0, e = 0;
  for (const m of module) { const n = Number(m.note.replace(",", ".")); if (m.zaehlt && m.note.trim() && n >= 1 && n <= 5 && m.ects > 0) { s += n * m.ects; e += m.ects; } }
  // Durchschnittsnoten werden nach der ersten Stelle abgeschnitten, nicht gerundet
  return e ? Math.floor((s / e) * 10 + 1e-9) / 10 : null;
}
export const ectsGeschafft = (module: Modul[]): number => module.reduce((n, m) => n + (m.bestanden ? m.ects : 0), 0);
