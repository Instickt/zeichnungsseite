/**
 * „Mein Studium“ (studium.html): begleitet durch Abschlussarbeit und Studium. Testfassung, noch nicht verlinkt.
 * Alles bleibt auf dem Gerät, bis man es mit seinem Konto verbindet (konto.ts). Sonst gehen nach außen nur Suchwörter (Crossref) und, verschlüsselt, was man selbst per Link teilt.
 */
import "@fontsource/pt-sans/400.css";
import "@fontsource/pt-sans/700.css";
import "./studium.css";
import { onSave } from "../fresh";
import { installPopupDrag } from "../dragPopups";
import { adresse, e, el, fuss } from "./dom";
import { fehlende, roterFaden, type Faden } from "./faden";
import { starteHilfe } from "./hilfe";
import { erkenne, kiStelle, type Vorgabe } from "./leitfaden";
import { bewertung, zuerst } from "./bewertung";
import { bleibtHier, hatInhalt, zeiger } from "./abgleich";
import { ladeBild } from "./bild";
import { ARTEN, ablegen, doppelte, gliedert, kapitelNamen, kuenftig, zielVon, zuVon, type Ablage, type Art, type Doku } from "./einsortieren";
import { alternativen, satzBei } from "./formulieren";
import { kiPruefung, type KiFund } from "./ki";
import { Konto, anfragen, anmelden, imShop, loescheImKonto, zugang, zusagen, type Merk, type Zustand } from "./konto";
import { ausOrdnern, liesDatei, stelleUm } from "./leser";
import { ausRis, leereQuelle, suche, type Filter, type Fund } from "./literatur";
import { STILE, absaetze, datumDe, ectsGeschafft, heute, neueId, nummeriere, pruefeDatei, schnitt, tageBis, uebernimm, unterschied, woerter, type Arbeit, type Beitrag, type Kapitel, type Quelle, type Recht } from "./modell";
import { ABGABE, PUNKTE, SCHRITTE, STUFEN, anteile, belegFehler, faden, fragen, naechster, prozentArbeit, prozentStudium, prueferblick, seitenVon, sprache, zeitplan, type Schritt } from "./pruefung";
import { kopf } from "./satz";
import { alsText, liesPdf } from "./pdf";
import { umbruch, type Ergebnis } from "./seiten";
import { fassungen, gemerkt, lade, merke, neueFassung, sichere, type Fassung } from "./speicher";
import { Postfach, beende, erstelle, linkAus, linkVon } from "./teilen";
import { BEREICHE, HILFE, SAETZE, START, TEILE, WEG, WEGE } from "./texte";
import { dateiName, kalender, schreibe } from "./word";
import { belegText, eintrag, kuerzelFuer } from "./zitate";

type Weiteres = "start" | "hochladen" | "anfang" | "faden" | "ki" | "bilder" | "prueferblick" | "aufgaben" | "studium" | "teilen" | "geraete" | "sichern";
type Ort = Schritt | Weiteres;
const mobil = document.documentElement.classList.contains("m");
let a: Arbeit, ort: Ort = "start", dabei = "", erg: Ergebnis | null = null;
const z = {
  such: "", filter: { ab: "", typ: "", kurz: false } as Filter, funde: null as Fund[] | null, laedt: false, fehler: "", meine: true, quelle: "", quellenSuche: "",
  vorgaben: null as { liste: Vorgabe[]; ki: { seite: number; stelle: string } | null } | null, wo: "Noch kein Thema", stufe: 0, frageNr: 0, hilfe: null as boolean | null,
  link: { was: "", recht: "vorschlagen" as Recht, tage: 7, code: true, fuer: "" }, linkLaeuft: false, fertigLink: "", dokus: [] as Doku[], liest: [] as string[], bericht: null as { liste: Ablage["bericht"]; vorher: Arbeit; at: number } | null, fassungen: null as Fassung[] | null, uhr: 0, taeglich: "17:00",
};

/* ---------- Speichern ---------- */
let sp = 0, speicherOk = true;
async function schreibeWeg(): Promise<void> { clearTimeout(sp); sp = 0; try { await sichere(a); speicherOk = true; } catch { if (speicherOk) toast("Der Browser speichert gerade nicht. Sichere deine Arbeit als Datei.", null, true); speicherOk = false; } }
function geaendert(papier = true): void { a.at = Date.now(); clearTimeout(sp); sp = window.setTimeout(() => void schreibeWeg(), 500); if (papier) seitenBald(); post?.bald(); konto?.bald(); }
let konto: Konto | null = null, kontoDa = false;
let post: Postfach | null = null;
async function fassung(grund: string): Promise<void> { try { await neueFassung(a, grund); } catch { /* Platz fehlt: die Arbeit selbst ist gespeichert */ } }

/* ---------- Kleine Helfer ---------- */
let toastUhr = 0;
function toast(t: string, knopf: [string, () => void] | null = null, fehler = false): void {
  const x = el("toast"); x.replaceChildren(document.createTextNode(t)); x.classList.toggle("fehler", fehler);
  if (knopf) { const b = document.createElement("button"); b.type = "button"; b.textContent = knopf[0]; b.onclick = () => { x.hidden = true; knopf[1](); }; x.append(b); }
  x.hidden = false; clearTimeout(toastUhr); toastUhr = window.setTimeout(() => { x.hidden = true; }, knopf || fehler ? 9000 : 4000);
}
function runter(inhalt: BlobPart, name: string, typ: string): void { const l = document.createElement("a"); l.href = URL.createObjectURL(new Blob([inhalt], { type: typ })); l.download = name; document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(l.href), 20_000); }
/** Fenster in der Mitte; null = abgebrochen */
function fenster(titel: string, inhalt: string, ja: string, nachher?: (d: HTMLDialogElement) => void): Promise<FormData | null> {
  return new Promise((ok) => {
    const d = document.createElement("dialog"); d.className = "fenster"; d.setAttribute("aria-label", titel);
    d.innerHTML = `<form method="dialog"><h2>${e(titel)}</h2>${inhalt}<div class="bs"><button class="b" value="ja">${e(ja)}</button><button class="b w" value="nein" formnovalidate>Abbrechen</button></div></form>`;
    d.addEventListener("close", () => { const f = new FormData(d.querySelector("form")!); d.remove(); ok(d.returnValue === "ja" ? f : null); });
    document.body.append(d); nachher?.(d); d.showModal();
  });
}
const frag = async (titel: string, text: string, ja: string): Promise<boolean> => !!(await fenster(titel, `<p>${e(text)}</p>`, ja));
const feld = (pfad: string, name: string, extra = "", hinweis = ""): string => `<label class="fe">${e(name)}<input class="feld" data-f="${pfad}" value="${e(wert(pfad))}" ${extra}>${hinweis ? `<small>${e(hinweis)}</small>` : ""}</label>`;
const bereich = (pfad: string, name: string, platz = ""): string => `<label class="fe">${e(name)}<textarea data-f="${pfad}" lang="de" placeholder="${e(platz)}">${e(wert(pfad))}</textarea></label>`;
const wahl = (pfad: string, name: string, o: [string, string][]): string => `<label class="fe">${e(name)}<select data-f="${pfad}">${o.map(([v, t]) => `<option value="${e(v)}" ${String(wert(pfad)) === v ? "selected" : ""}>${e(t)}</option>`).join("")}</select></label>`;
/** Pfad wie „info.titel“ oder „kapitel:abc.titel“ */
function halter(pfad: string): [Record<string, unknown>, string] {
  let o: unknown = a; const t = pfad.split(".");
  for (const s of t.slice(0, -1)) { const [n, id] = s.split(":"); o = (o as Record<string, unknown>)[n]; if (id) o = (o as { id: string }[]).find((x) => x.id === id) ?? {}; }
  return [o as Record<string, unknown>, t[t.length - 1]];
}
const wert = (pfad: string): string => { const [o, k] = halter(pfad); return String(o[k] ?? "").replace(".", typeof o[k] === "number" ? "," : "."); };
const knopf = (tu: string, text: string, id = "", w = true, extra = ""): string => `<button type="button" class="b ${w ? "w" : ""}" data-tu="${tu}" data-id="${e(id)}" ${extra}>${e(text)}</button>`;
const springe = (ziel: string, text: string, w = true): string => `<button type="button" class="b ${w ? "w" : ""}" data-go="${e(ziel)}">${e(text)}</button>`;
const kapitelWahl = (gewaehlt = ""): string => { const n = nummeriere(a.kapitel); return a.kapitel.map((k, i) => `<option value="${k.id}" ${k.id === gewaehlt ? "selected" : ""}>${e(`${n[i]} ${k.titel}`)}</option>`).join(""); };
const kapName = (id: string): string => { const i = a.kapitel.findIndex((k) => k.id === id); return i < 0 ? "" : `${nummeriere(a.kapitel)[i]} ${a.kapitel[i].titel}`; };
const autorKurz = (q: Fund): string => (q.autoren.length > 2 ? `${q.autoren[0]} und ${q.autoren.length - 1} weitere` : q.autoren.join("; ")) || "Ohne Autor";
const offene = (): Beitrag[] => a.beitraege.filter((b) => b.stand === "offen");
const kursiv = (l: { t: string; k?: boolean }[]): string => l.map((s) => (s.k ? `<i>${e(s.t)}</i>` : e(s.t))).join("");

/* ---------- Ansichten ---------- */
const kopfzeile = (s: Schritt): string => { const h = HILFE[s], auf = z.hilfe ?? anteile(a)[s] === 0; return `<h1>${h.name}</h1><p class="why"><b>Warum dieser Schritt?</b> ${h.warum}</p><details class="c hi" ${auf ? "open" : ""}><summary>So geht dieser Schritt</summary><p>${h.was}</p><ol>${h.wie.map((x) => `<li>${x}</li>`).join("")}</ol><div class="drei"><p><b>Beispiel</b><br>${h.beispiel}</p><p><b>Häufiger Fehler</b><br>${h.fehler}</p><p><b>Fertig, wenn</b><br>${h.fertig}</p></div></details>`; };
const balken = (p: number, name: string): string => `<div class="bar" role="progressbar" aria-label="${e(name)}" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100"><i style="width:${p}%"></i></div>`;
const termineSortiert = () => [...(a.info.abgabe ? [{ id: "", titel: `Abgabe ${a.info.art}`, datum: a.info.abgabe, uhr: "", art: "f" }] : []), ...(a.info.kolloquium ? [{ id: "", titel: "Kolloquium", datum: a.info.kolloquium, uhr: "", art: "f" }] : []), ...a.termine.map((t) => ({ ...t, art: "t" })), ...a.aufgaben.filter((t) => !t.erledigt && t.datum).map((t) => ({ id: t.id, titel: t.text, datum: t.datum, uhr: "", art: "a" }))].filter((t) => t.datum >= heute()).sort((x, y) => (x.datum + x.uhr).localeCompare(y.datum + y.uhr));
const inTagen = (d: string): string => { const n = tageBis(d); return n === 0 ? "heute" : n === 1 ? "morgen" : n < 0 ? `seit ${-n} ${n === -1 ? "Tag" : "Tagen"}` : `in ${n} Tagen`; };

const V: Record<Ort, () => string> = {
  start() {
    const n = naechster(a), x = anteile(a), p = prozentArbeit(a), t = termineSortiert().slice(0, 3), alt = a.at && Date.now() - a.gesichert > 3 * 864e5 && a.kapitel.some((k) => k.text) && a.at > a.gesichert;
    return `<h1>${a.info.name ? `Hallo ${e(a.info.name.split(" ")[0])}` : "Mein Studium"}</h1>
    ${n.ziel !== "anfang" ? "" : `<div class="c jetzt"><h2>Zum ersten Mal hier?</h2><p>In drei Minuten weißt du, wie du startest, welchen Weg du gehst und was welcher Bereich macht.</p>${springe("anfang", "So geht’s", false)}</div>`}
    ${n.ziel === "anfang" ? "" : `<div class="c jetzt"><small>Als Nächstes, etwa ${n.minuten} Minuten</small><h2>${e(n.titel)}</h2><p>${e(n.warum)}</p>${springe(n.ziel, "Los geht’s", false)}</div>`}
    ${a.kapitel.some((k) => k.text) ? "" : `<div class="c"><h2>Schon etwas vorgearbeitet?</h2><p>Lade alles auf einmal hoch: Word, PDF, Notizen, Bilder. Die App erkennt, was es ist, und legt es an die richtige Stelle.</p>${springe("hochladen", "Dateien hochladen")}</div>`}
    ${alt && !merk ? `<div class="c"><h2>Sicherung machen</h2><p>Deine Arbeit liegt nur auf diesem Gerät. Speichere sie ab und zu als Datei, am besten auch auf einem USB-Stick.</p>${knopf("sichern", "Als Datei sichern")}</div>` : ""}
    <div class="zwei"><div class="c"><h2>Meine Arbeit</h2>${balken(p, "Abschlussarbeit")}<p class="k">${p} % geschafft, ${Math.round(a.kapitel.reduce((s, k) => s + seitenVon(k.text), 0))} von ${a.info.seiten} Seiten</p></div>
    <div class="c"><h2>Mein Studium</h2>${a.module.length ? `${balken(prozentStudium(a), "Studium")}<p class="k">${prozentStudium(a)} % geschafft, ${ectsGeschafft(a.module)} von ${a.ectsZiel} Punkten</p>` : `<p class="k">Trag deine Prüfungen und Noten ein.</p>`}${springe("studium", "Prüfungen und Noten")}</div></div>
    ${t.length ? `<div class="c"><h2>Termine</h2>${t.map((y) => `<div class="row"><span>${e(y.titel)}<br><small>${datumDe(y.datum)}${y.uhr ? `, ${y.uhr} Uhr` : ""}</small></span><b>${inTagen(y.datum)}</b></div>`).join("")}</div>` : ""}
    <h2 class="ab">Alle Schritte</h2><p>Du kannst jederzeit in jeden Schritt springen.</p><div class="kn">${SCHRITTE.map((s) => `<button type="button" data-go="${s}"><i class="${x[s] >= 1 ? "f" : x[s] > 0 ? "j" : ""}"></i><b>${HILFE[s].name}</b><small>${HILFE[s].kurz}</small></button>`).join("")}</div>
    <div class="zwei ab"><div class="c"><h2>Gedanken festhalten</h2><p class="k">Fällt dir unterwegs etwas ein? Eintippen oder über das Mikrofon deiner Tastatur einsprechen.</p>${gedankeFeld()}</div>
    <div class="c"><h2>Wie war das noch mal?</h2><p>Der ganze Weg und was welcher Bereich macht, ohne Fachwörter erklärt.</p>${springe("anfang", "So geht’s")}</div></div>`;
  },
  anfang: () => `<h1>So geht’s</h1><p class="why"><b>In einem Satz:</b> Du lädst hoch, was du hast, die App zeigt dir immer den nächsten Schritt, und du schreibst selbst.</p>
    <h2>1. Starten: Wo stehst du gerade?</h2><div class="chips">${Object.keys(START).map((w) => `<button type="button" data-tu="wo" data-id="${w}" aria-pressed="${z.wo === w}">${w}</button>`).join("")}</div><div class="c">${START[z.wo].map((x, i) => `<div class="row"><span><b>${i + 1}. ${x[0]}</b><br><small>etwa ${x[1]} Minuten</small></span><button type="button" class="b ${i ? "w" : ""}" data-go="${x[2]}">Los</button></div>`).join("")}</div>${knopf("startliste", "Als Aufgaben übernehmen")}
    <h2 class="ab">2. Der Weg von Anfang bis Ende</h2><p>Du musst dich nicht streng daran halten. Du kannst jederzeit springen und später zurückkommen.</p><ol class="weg">${WEG.map((w, i) => `<li class="c"><b class="wz" aria-hidden="true">${i + 1}</b><div><h3>${w[0]}</h3><p>${w[1]}</p><p class="k"><b>Das passiert:</b> ${w[2]}</p>${springe(w[3], w[4])}</div></li>`).join("")}</ol>
    <h2 class="ab">3. Was macht welcher Bereich?</h2><div class="c">${BEREICHE.map((b) => `<div class="row"><span><b>${b[1]}</b><br>${b[2]}</span><button type="button" class="li" data-go="${b[0]}" aria-label="${b[1]} öffnen">Öffnen</button></div>`).join("")}</div>
    <div class="zwei"><div class="c"><h2>Deine Seiten</h2><p>${mobil ? "Tipp rechts am Rand auf „Arbeit“, dann schiebt sich deine Arbeit herein." : "Rechts siehst du deine Arbeit so, wie sie gedruckt aussieht. Den Rand dazwischen kannst du mit der Maus breiter oder schmaler ziehen."}</p></div><div class="c"><h2>Wichtig: sichern</h2><p>${konto ? "Gespeichert wird von allein, auf diesem Gerät und in deinem Konto." : "Gespeichert wird von allein, aber nur auf diesem Gerät. Sichere deine Arbeit am Ende jedes Tages als Datei."}</p>${springe("sichern", "Zur Sicherung")}</div></div>
    <h2 class="ab">Was ist eine Bachelorarbeit überhaupt?</h2><p>Du stellst eine Frage und beantwortest sie nachvollziehbar mit Belegen. Fast jede Arbeit besteht aus diesen Teilen:</p><div class="c">${TEILE.map((t) => `<div class="row"><b>${t[0]}</b><span class="br">${t[1]}</span></div>`).join("")}</div>`,
  hochladen: () => `<h1>Alles auf einmal hochladen</h1><p class="why"><b>So geht’s:</b> Wähl alle Dateien aus, die mit deinem Studium zu tun haben. Die App liest sie auf deinem Gerät, sagt dir, was sie erkannt hat, und zeigt ${mobil ? "über „Arbeit“ am Rand" : "rechts"} schon die Vorschau. In die Arbeit kommt es erst, wenn du es bestätigst.</p>
    <div class="c ziel" id="ablage"><div class="bs"><label class="b datei">Dateien auswählen<input type="file" id="d-alle" multiple accept=".docx,.pdf,.txt,.md,.csv,.ris,image/*,.doc,.odt,.xlsx,.pptx"></label>${mobil ? "" : '<label class="b w datei">Ganzen Ordner<input type="file" id="d-ordner" webkitdirectory></label>'}</div><p class="k">${mobil ? "Mehrere Dateien wählst du aus, indem du die erste lange antippst." : "Oder zieh sie einfach hierher."} Geht mit Word (.docx), PDF, Text, Bildern und Quellenlisten (RIS). Bei Fachartikeln wird nur die DOI bei Crossref nachgeschlagen, sonst verlässt beim Einlesen nichts dein Gerät.${konto ? " Danach kommt der gelesene Text in dein Konto, Interviews und anderes Material nicht." : ""} Fremde Bücher und Artikel sind nur für dich. Teile sie nicht weiter.</p></div>
    <div id="dokus" aria-live="polite">${dokus()}</div>
    ${a.unterlagen.length ? `<h2 class="ab">Deine Unterlagen</h2><p class="k">Hier liegt der gelesene Text zum Nachschlagen. Beim Schreiben erscheint er neben dem passenden Kapitel. Die Datei selbst behältst du.</p>${a.unterlagen.map((u) => `<details class="c"><summary>${e(u.name)} <span class="tag">${e(u.art)}</span></summary><label class="fe ab">Gehört zu<select data-f="unterlagen:${u.id}.kapitel"><option value="">Keinem Kapitel</option>${kapitelWahl(u.kapitel)}</select></label>${u.art === "Material" ? `<div class="k ab"><p>Interviews bleiben auf diesem Gerät. Mach sie zuerst anonym: keine Namen, Orte, Firmen oder andere Angaben, an denen man jemanden erkennt. Angaben über Gesundheit, Religion oder Politik gehören nie ins Konto, wenn man die Person erkennen kann. Halte dich an die Einwilligung der Befragten und die Regeln deiner Hochschule.</p></div><label class="x"><input type="checkbox" data-h="anonym" data-id="${u.id}" ${u.anonym ? "checked" : ""}><span>Namen und alles, woran man die Personen erkennt, habe ich entfernt. Die Unterlage darf mit ins Konto.</span></label>` : ""}<div class="roh">${e(u.text)}</div><div class="bs">${knopf("unterlageweg", "Löschen", u.id)}</div></details>`).join("")}` : ""}`,
  einrichten: () => kopfzeile("einrichten") + `<div class="c"><h2>Leitfaden hochladen</h2><p>Lade den Leitfaden deiner Hochschule als PDF hoch. Er wird nur auf deinem Gerät gelesen.</p><label class="b w datei">PDF auswählen<input type="file" id="d-leitfaden" accept="application/pdf,.pdf"></label><div id="vorgaben">${vorgaben()}</div></div>
    <div class="zwei"><div class="c"><h2>Über deine Arbeit</h2>${feld("info.titel", "Titel (geht auch später)")}${wahl("info.art", "Art der Arbeit", ["Bachelorarbeit", "Masterarbeit", "Hausarbeit", "Seminararbeit", "Projektarbeit", "Praktikumsbericht", "Diplomarbeit"].map((x) => [x, x]))}${feld("info.name", "Dein Name", 'autocomplete="name"')}${feld("info.matrikel", "Matrikelnummer")}${feld("info.hochschule", "Hochschule")}${feld("info.studiengang", "Studiengang")}${feld("info.betreuung", "Betreuung / Erstprüfung")}${feld("info.zweit", "Zweitprüfung")}${feld("info.ort", "Ort")}</div>
    <div><div class="c"><h2>Termine</h2>${feld("info.abgabe", "Abgabe", 'type="date"', "Noch offen? Dann lass es leer, die Reihenfolge ergibt sich aus den Schritten.")}${feld("info.kolloquium", "Kolloquium", 'type="date"')}</div>
    <div class="c"><h2>So muss die Arbeit aussehen</h2>${wahl("info.stil", "Zitierweise", Object.entries(STILE))}${feld("info.seiten", "Seiten Text", 'inputmode="numeric" data-zahl="1,500"')}${wahl("info.schrift", "Schrift", [["Times New Roman", "Times New Roman"], ["Arial", "Arial"]])}<div class="vier">${feld("info.punkt", "Punkt", 'inputmode="decimal" data-zahl="8,16"')}${feld("info.zeile", "Zeilenabstand", 'inputmode="decimal" data-zahl="1,2.5"')}${(["links", "rechts", "oben", "unten"] as const).map((r) => feld(`info.${r}`, `Rand ${r} (mm)`, 'inputmode="decimal" data-zahl="5,60"')).join("")}</div></div>
    <div class="c"><h2>KI-Regel deiner Hochschule</h2>${wahl("info.ki", "Ist KI-Hilfe erlaubt?", [["offen", "Weiß ich noch nicht"], ["nein", "Nein"], ["ja", "Ja, mit Angabe in der Arbeit"]])}<p class="k">Diese App nutzt in der Testfassung keine KI. Alle Hinweise kommen aus festen Regeln.</p></div></div></div>`,
  frage: () => kopfzeile("frage") + `<div class="zwei"><div class="c">${feld("frage.thema", "Worum geht es?", 'placeholder="z. B. Mitarbeiterbindung"')}${feld("frage.gruppe", "Bei wem?", 'placeholder="z. B. kleine Handwerksbetriebe"')}${feld("frage.ort", "Wo?", 'placeholder="z. B. Nordrhein-Westfalen"')}${feld("frage.zeit", "Wann?", 'placeholder="z. B. 2020 bis 2026"')}${bereich("frage.frage", "Deine Forschungsfrage", "Welchen Einfluss hat … auf …?")}</div><div><div class="c" id="frage-hilfe">${frageHilfe()}</div></div></div>`,
  gliederung() {
    const n = nummeriere(a.kapitel), s = a.kapitel.reduce((x, k) => x + k.seiten, 0);
    return kopfzeile("gliederung") + `<div class="c gl">${a.kapitel.map((k, i) => `<div class="gz e${k.ebene}"><span class="nr">${n[i]}</span><input class="feld" data-f="kapitel:${k.id}.titel" value="${e(k.titel)}" aria-label="Titel Kapitel ${n[i]}"><input class="feld sz" data-f="kapitel:${k.id}.seiten" data-zahl="0,500" inputmode="numeric" value="${k.seiten}" aria-label="Seiten für ${n[i]}"><small>S.</small><span class="gk">${kl("hoch", k.id, "↑", "Nach oben", !i)}${kl("runter", k.id, "↓", "Nach unten", i === a.kapitel.length - 1)}${kl("aus", k.id, "←", "Eine Ebene höher", k.ebene === 1)}${kl("ein", k.id, "→", "Eine Ebene tiefer", k.ebene === 3 || !i || a.kapitel[i - 1].ebene < k.ebene)}${kl("kapneu", k.id, "+", "Kapitel danach einfügen")}${kl("kapweg", k.id, "×", "Kapitel löschen", a.kapitel.length === 1)}</span></div>`).join("")}</div><p class="k" id="gl-summe">${glSumme(s)}</p><div class="bs">${springe("faden", "Weiter mit dem roten Faden", false)}${springe("schreiben", "Zum Schreiben")}${springe("hochladen", "Kapitel aus einer Datei holen")}</div>`;
  },
  literatur: () => (z.quelle ? quellenSeite() : kopfzeile("literatur") + `<div class="chips"><button type="button" data-tu="meine" data-id="1" aria-pressed="${z.meine}">Meine Quellen (${a.quellen.length})</button><button type="button" data-tu="meine" data-id="" aria-pressed="${!z.meine}">Neue suchen</button></div>${z.meine ? meineQuellen() : sucheSeite()}`),
  methode() {
    const w = a.methode.weg ? WEGE[a.methode.weg] : null;
    return kopfzeile("methode") + `<div class="kn">${Object.entries(WEGE).map(([k, v]) => `<button type="button" data-tu="weg" data-id="${k}" class="${a.methode.weg === k ? "now" : ""}" aria-pressed="${a.methode.weg === k}"><i class="${a.methode.weg === k ? "j" : ""}"></i><b>${v.name}</b><small>${v.kurz}</small></button>`).join("")}</div>${w ? `<div class="c ab">${bereich("methode.warum", "Warum passt genau dieser Weg zu deiner Frage?", "Dieser Weg passt, weil …")}</div><div class="c"><h2>${w.name} Schritt für Schritt</h2>${w.haken.map((x, i) => haken("mhaken", i, a.methode.haken.includes(i), x)).join("")}</div>` : ""}`;
  },
  schreiben() {
    if (!a.kapitel.length) return kopfzeile("schreiben") + springe("gliederung", "Erst Kapitel anlegen", false);
    const k = aktuell(), i = a.kapitel.indexOf(k), n = nummeriere(a.kapitel);
    return kopfzeile("schreiben") + `<label class="fe kw">Kapitel<select id="kwahl">${a.kapitel.map((x, j) => `<option value="${x.id}" ${x.id === k.id ? "selected" : ""}>${"\u2003".repeat(x.ebene - 1)}${e(`${n[j]} ${x.titel}`)}${x.fertig ? " ✓" : x.text.trim() ? " …" : ""}</option>`).join("")}</select></label>
    <div id="beitraege">${beitraege(k)}</div>
    <div class="two"><div><div class="werk">${knopf("beleg", "Beleg einfügen", k.id)}${knopf("bildein", "Bild einfügen", k.id)}${knopf("vorlesen", "Vorlesen", k.id)}</div>
    <textarea id="text" class="gross" lang="de" spellcheck="true" aria-label="Text von ${e(n[i])} ${e(k.titel)}" placeholder="Schreib einfach los. Jede neue Zeile wird ein eigener Absatz. Eine Zeile mit „- “ davor wird ein Aufzählungspunkt.">${e(k.text)}</textarea>
    <div class="row"><small id="zaehler">${zaehler(k)}</small>${haken("fertig", 0, k.fertig, "Kapitel fertig")}</div><div class="bs">${i > 0 ? springe(`schreiben/${a.kapitel[i - 1].id}`, `Zurück: ${n[i - 1]}`) : ""}${i < a.kapitel.length - 1 ? springe(`schreiben/${a.kapitel[i + 1].id}`, `Weiter: ${n[i + 1]} ${a.kapitel[i + 1].titel}`, false) : ""}</div></div>
    <aside><div class="c"><h2>Roter Faden</h2><div id="faden-k">${fadenKarte(k)}</div>${springe("faden", "Ganzen Faden ansehen")}</div><div class="c"><h2>Hinweise zum Text</h2><div id="hinweise">${hinweise(k)}</div></div><div class="c"><h2>Anders formulieren</h2><div id="anders">${anders(k)}</div></div><div class="c"><h2>Deine Gedanken dazu</h2>${gedanken(k.id)}${gedankeFeld(k.id)}</div>${aufgabenListe(k.id)}${a.unterlagen.filter((u) => u.kapitel === k.id).map((u) => `<details class="c"><summary>${e(u.name)}</summary><div class="roh">${e(u.text)}</div></details>`).join("")}<details class="c"><summary>Satzanfänge</summary>${SAETZE.map(([t, l]) => `<p class="k"><b>${t}</b></p>${l.map((s) => `<button type="button" class="satz" data-tu="satz" data-id="${e(s)}">${e(s)}</button>`).join("")}`).join("")}</details></aside></div>`;
  },
  faden() {
    const l = roterFaden(a), f = a.frage.frage.trim(), fehlt = fehlende(a);
    return `<h1>Dein roter Faden</h1><p class="why"><b>Warum?</b> Jedes Kapitel hat genau eine Aufgabe auf dem Weg von deiner Frage zur Antwort. Hier steht, was hineingehört. Haken setzt die App, wenn sie im Text etwas dazu findet.</p>
    <div class="c jetzt"><small>Alles führt zu dieser Frage</small>${f ? `<p class="q">${e(f)}</p>${springe("frage", "Frage ändern")}` : `<p class="q">Du hast noch keine Forschungsfrage.</p><p>Ohne sie gibt es keinen roten Faden. Fang hier an.</p>${springe("frage", "Frage aufschreiben", false)}`}</div>
    ${fehlt.length ? `<div class="c"><p>In deiner Gliederung fehlt für den Bogen noch: <b>${fehlt.join(", ")}</b>. Heißt es bei dir nur anders oder will deine Hochschule es anders, ist das in Ordnung.</p>${springe("gliederung", "Zur Gliederung")}</div>` : ""}
    <div class="fd">${l.map((x) => `<section class="c ${x.unter ? "u" : ""}"><h2>${x.nr} ${e(x.kap.titel)}</h2>${fadenTeil(x)}<label class="fe ab">In einem Satz: Was trägt es zu deiner Frage bei?<input class="feld" data-f="kapitel:${x.kap.id}.kern" value="${e(x.kap.kern ?? "")}" maxlength="500" placeholder="Dieses Kapitel zeigt, dass …"></label>${x.weiter ? `<p class="k"><b>Übergang:</b> ${e(x.weiter)}</p>` : ""}<div class="bs">${springe(`schreiben/${x.kap.id}`, x.kap.text.trim() ? "Weiterschreiben" : "Hier schreiben")}</div></section>`).join("")}</div>
    <p class="k">Liest du nur deine Sätze von oben nach unten, sollte das schon die Kurzfassung deiner Arbeit sein. Den Inhalt schreibst du selbst, die App gibt nur den Weg vor.</p>`;
  },
  bilder: () => `<h1>Bilder</h1><p class="why"><b>So geht’s:</b> Bild hochladen, Titel und Herkunft eintragen, dann im Kapitel einfügen. Nummer, Bildunterschrift und Abbildungsverzeichnis entstehen von allein.</p><label class="b datei">Bild hochladen<input type="file" id="d-bild" accept="image/*"></label>${a.bilder.map((b) => `<div class="c bi"><img src="${b.data}" alt=""><div>${feld(`bilder:${b.id}.titel`, "Was ist zu sehen?")}${feld(`bilder:${b.id}.quelle`, "Woher ist es?", 'placeholder="Eigene Darstellung"', "Eigenes Bild: „Eigene Darstellung“. Sonst Name, Jahr und Seite. Bei fremden Bildern brauchst du oft eine Erlaubnis.")}<div class="bs">${knopf("bildweg", "Löschen", b.id)}</div></div></div>`).join("") || '<p class="k ab">Noch keine Bilder.</p>'}`,
  ueberarbeiten() {
    const n = nummeriere(a.kapitel), mit = a.kapitel.filter((k) => k.text.trim());
    return kopfzeile("ueberarbeiten") + (mit.length ? `<div class="bs">${springe("prueferblick", "Zuerst die Prüfung ansehen", false)}</div><h2 class="ab">Roter Faden in deinem Text</h2><p>Hier steht nur der erste Satz jedes Absatzes. Lies ihn wie eine Geschichte.</p>${mit.map((k) => `<div class="c"><h2>${n[a.kapitel.indexOf(k)]} ${e(k.titel)}</h2><ol class="fa">${faden(k.text).map((s) => `<li>${e(s)}</li>`).join("")}</ol></div>`).join("")}<h2 class="ab">Sprache</h2>${mit.map((k) => { const h = sprache(k.text); return h.length ? `<div class="c"><h2>${n[a.kapitel.indexOf(k)]} ${e(k.titel)}</h2>${sprachListe(k, h, 12)}</div>` : ""; }).join("") || "<p>Keine Auffälligkeiten gefunden.</p>"}<p class="k">Das sind feste Regeln und kein vollständiges Rechtschreibprogramm. Rot unterstrichene Wörter beim Schreiben kommen von deinem Browser.</p>` : `<div class="c"><p>Hier geht es weiter, sobald dein erstes Kapitel Text hat.</p>${springe("schreiben", "Zum Schreiben", false)}</div>`);
  },
  abgeben() {
    const k = kopf(a), bf = belegFehler(a), off = prueferblick(a).filter((p) => p.gruppe === "Quellen und Form" && p.stand !== "gut");
    return kopfzeile("abgeben") + `<div class="zwei"><div><div class="c"><h2>Selbst prüfen</h2>${ABGABE.map((x, i) => haken("ahaken", i, a.abgabeHaken.includes(i), x)).join("")}</div></div><div><div class="c"><h2>Die App hat geprüft</h2>${[["Titel eingetragen", !!a.info.titel, "einrichten"], ["Name und Matrikelnummer", !!(a.info.name && a.info.matrikel), "einrichten"], ["Jeder Beleg hat eine Quelle", !bf.unbekannt.length, bf.unbekannt.length ? `schreiben/${bf.unbekannt[0].kapitel}` : ""], ["Alle Kapitel haben Text", a.kapitel.every((x, i) => x.text.trim() || a.kapitel[i + 1]?.ebene > x.ebene), "schreiben"]].map(([t, ok, ziel]) => `<div class="row"><span>${t}</span>${ok ? '<span class="tag">in Ordnung</span>' : `<button type="button" class="li" data-go="${ziel}">Offen, ansehen</button>`}</div>`).join("")}${off.length ? `<div class="row"><span>Quellen und Form</span><button type="button" class="li" data-go="prueferblick">${off.length} Hinweise ansehen</button></div>` : ""}</div>
    <div class="c"><h2>Fertige Dateien</h2><p>„${e(k.titel)}“ mit Titelblatt, Verzeichnissen und Erklärung. Prüfe den Wortlaut der Erklärung, viele Hochschulen geben ihn vor.</p><div class="bs">${knopf("word", "Word-Datei", "", false)}${knopf("pdf", "PDF / Drucken")}</div><p class="k">Im Word-Verzeichnis einmal mit der rechten Maustaste auf „Felder aktualisieren“ klicken. Dann stimmen die Seitenzahlen genau.</p></div></div></div>`;
  },
  kolloquium() {
    const alle = fragen(a), fr = alle.filter((f) => f.stufe === z.stufe), i = Math.min(z.frageNr, fr.length - 1), f = fr[i], w = a.antworten[f.id] ?? { text: "", punkte: [] };
    return kopfzeile("kolloquium") + `<div class="lv">${STUFEN.map((s, j) => { const l = alle.filter((x) => x.stufe === j), g = l.filter((x) => (a.antworten[x.id]?.punkte.length ?? 0) >= 2).length; return `<button type="button" data-tu="stufe" data-id="${j}" aria-pressed="${j === z.stufe}">${s}<br><small>${g} von ${l.length}</small></button>`; }).join("")}</div>
    <div class="two"><div class="c"><small>Frage ${i + 1} von ${fr.length}, bezieht sich auf: ${e(f.bezug)}</small><p class="q">${e(f.frage)}</p><p class="k">Antworte zuerst laut. Dann schreib ein paar Stichpunkte auf und bewerte dich ehrlich.</p><textarea id="antwort" data-id="${e(f.id)}" lang="de" aria-label="Deine Stichpunkte">${e(w.text)}</textarea>${PUNKTE.map((p, j) => haken("punkt", j, w.punkte.includes(j), p)).join("")}<div class="bs">${knopf("frage", "Nächste Frage", "1", false)}${knopf("frage", "Vorige", "-1")}</div></div>
    <aside><div class="c"><h2>Vortrag üben</h2><p class="uhr" id="uhr">${uhrText()}</p><div class="bs">${knopf("uhr", z.uhr ? "Stoppen" : "Uhr starten", "", !!z.uhr)}</div><p class="k">Wie lang der Vortrag sein darf, steht in deiner Prüfungsordnung. Oft sind es 10 bis 20 Minuten.</p></div><div class="c"><h2>Darauf vorbereitet sein</h2>${prueferblick(a).filter((p) => p.stand === "fehlt" || p.stand === "fast").slice(0, 4).map((p) => `<p>${e(p.frage)}<br><small>${e(p.text)}</small></p>`).join("") || "<p>Gerade keine offene Schwachstelle.</p>"}</div></aside></div>`;
  },
  prueferblick() {
    const b = bewertung(a), N = { gut: "gut", fast: "verbessern", fehlt: "fehlt", spaeter: "später" }, F = { stark: "gut", "ausbaufähig": "fast", schwach: "fehlt", "zu früh": "spaeter" }, gut = b.flatMap((x) => x.punkte.filter((y) => y.stand === "gut")), z1 = zuerst(b), spaet = b.reduce((n, x) => n + x.punkte.length - x.pruefbar, 0);
    return `<h1>Prüfung deiner Arbeit</h1><p class="why"><b>So liest du das:</b> Die App schaut mit den Augen der Prüfenden auf deine Arbeit und bewertet nur, was schon geschrieben ist.</p>
    <div class="c"><h2>Wo du gerade stehst</h2>${b.map((x, i) => `<button type="button" class="ur" data-tu="zubereich" data-id="${i}"><b>${x.name}</b><span class="bar" aria-hidden="true"><i class="s-${F[x.urteil]}" style="width:${x.pruefbar ? Math.max(6, x.prozent) : 0}%"></i></span><span class="st s-${F[x.urteil]}">${x.urteil}</span></button>`).join("")}${spaet ? `<p class="k ab">${spaet} ${spaet === 1 ? "Punkt lässt" : "Punkte lassen"} sich erst prüfen, wenn mehr Text da ist. ${spaet === 1 ? "Er zählt" : "Sie zählen"} noch nicht mit.</p>` : ""}</div>
    <div class="zwei"><div class="c"><h2>Das ist gut</h2>${gut.length ? `<ul class="fp">${gut.map((x) => `<li class="da">${e(x.text || x.frage)}</li>`).join("")}</ul>` : "<p>Noch nichts prüfbar. Das ändert sich mit dem ersten Kapitel.</p>"}</div>
    <div class="c"><h2>Das zuerst verbessern</h2>${z1.length ? `<ol class="vb">${z1.map((x) => `<li><b>${e(x.frage)}</b><br>${e(x.text)}<br><button type="button" class="li" data-go="${e(x.ziel)}">Dahin springen</button></li>`).join("")}</ol>` : "<p>Gerade nichts offen.</p>"}</div></div>
    <h2 class="ab">Alle Punkte im Einzelnen</h2>${b.map((x, i) => `<div class="c" id="bereich-${i}"><h2>${x.name} <span class="st s-${F[x.urteil]}">${x.urteil}</span></h2>${x.punkte.map((y) => `<div class="row"><span>${e(y.frage)}${y.text ? `<br><small>${e(y.text)}</small>` : ""}</span><span class="re"><span class="st s-${y.stand}">${N[y.stand]}</span>${y.stand === "fehlt" || y.stand === "fast" ? `<br><button type="button" class="li" data-go="${e(y.ziel)}">Dahin springen</button>` : ""}</span></div>`).join("")}</div>`).join("")}<p class="k">Geprüft wird nach festen Regeln: ob etwas da ist, belegt ist und zusammenpasst. Ob ein Gedanke fachlich stimmt, können nur Menschen beurteilen. Eine Note sagt die App deshalb nicht voraus.</p>`;
  },
  ki() {
    const { funde, geprueft } = kiPruefung(a), N = { eindeutig: "Rest aus einem Chat", "auffällig": "auffällig", leicht: "leicht auffällig" }, F = { eindeutig: "fehlt", "auffällig": "fast", leicht: "spaeter" };
    return `<h1>KI-Prüfung</h1><p class="why"><b>Wichtig:</b> Die App erkennt Merkmale, die bei KI-Texten häufig sind. Ein Beweis ist das nicht. Auch bekannte Erkennungsprogramme halten <a href="https://www.iu.de/magazin/ki-scanner-an-der-uni-detektoren-versagen/" target="_blank" rel="noopener noreferrer">laut einer Studie etwa 15 von 100 selbst geschriebenen Texten für KI</a>.</p>
    <div class="c"><h2>${!geprueft ? "Noch kein Text zum Prüfen" : !funde.length ? "Nichts Auffälliges gefunden" : `${funde.length} von ${geprueft} Absätzen ${funde.length === 1 ? "fällt" : "fallen"} auf`}</h2><p>${!geprueft ? "Geprüft werden Absätze ab etwa zwei Sätzen." : funde.length ? "Orange markiert sind die Wörter, an denen es liegt. Rechts in deiner Arbeit sind die Absätze ebenfalls markiert." : "Das heißt nur, dass die typischen Merkmale fehlen."}</p></div>
    ${funde.map((f, i) => `<div class="c"><h2>${e(kapName(f.kapitel))} <span class="st s-${F[f.stufe]}">${N[f.stufe]}</span></h2><p class="lesen">${markiert(f)}</p><ul>${f.gruende.map((g) => `<li>${e(g)}</li>`).join("")}</ul><div class="bs">${knopf("zeige", "Im Text zeigen", f.kapitel, false, `data-alt="${e(f.text)}"`)}${knopf("kiaufgabe", "Als Aufgabe merken", String(i))}</div></div>`).join("")}
    <div class="c"><h2>Was tun bei einer markierten Stelle?</h2><p><b>Selbst geschrieben?</b> Dann mach sie konkreter: eine Zahl, ein Beispiel, ein Beleg. Heb frühere Fassungen auf, sie zeigen, wie dein Text entstanden ist. Die App legt sie unter „Dateien, Sicherung“ ab.</p><p><b>Mit KI geschrieben?</b> ${a.info.ki === "ja" ? "Bei dir ist das erlaubt, wenn du es angibst. Trag Werkzeug und Zweck so ein, wie deine Hochschule es verlangt." : a.info.ki === "nein" ? "Deine Hochschule erlaubt das nicht. Lies die Quelle noch einmal, leg den Text weg und schreib den Gedanken selbst neu." : "Schau zuerst nach, ob und wie deine Hochschule das erlaubt."} Nur einzelne Wörter zu tauschen reicht nicht: Der Gedanke muss deiner sein, im Kolloquium musst du ihn erklären.</p>${a.info.ki === "offen" ? springe("einrichten", "KI-Regel eintragen") : ""}</div>`;
  },
  aufgaben() {
    const p = zeitplan(a, heute()), t = termineSortiert().filter((x) => x.art !== "a");
    return `<h1>Aufgaben und Termine</h1><div class="zwei"><div>${aufgabenListe("", true)}<div class="c"><h2>Gedanken</h2>${gedanken("")}${gedankeFeld()}</div></div><div>
    <div class="c"><h2>Termine</h2>${t.map((x) => `<div class="row"><span>${e(x.titel)}<br><small>${datumDe(x.datum)}${x.uhr ? `, ${x.uhr} Uhr` : ""}, ${inTagen(x.datum)}</small></span>${x.id ? kl("terminweg", x.id, "×", "Termin löschen") : ""}</div>`).join("") || '<p class="k">Noch keine Termine.</p>'}<form id="f-termin" class="ab"><label class="fe">Neuer Termin<input class="feld" name="titel" required maxlength="200" placeholder="z. B. Treffen mit der Betreuung"></label><div class="zw"><label class="fe">Tag<input class="feld" type="date" name="datum" required></label><label class="fe">Uhrzeit<input class="feld" type="time" name="uhr"></label></div><button class="b">Eintragen</button></form></div>
    <div class="c"><h2>Dein Zeitplan</h2>${!p ? `<p>Trag das Abgabedatum ein, dann verteilt die App die offenen Schritte bis dahin.</p>${springe("einrichten", "Datum eintragen")}` : p.tage < 1 ? "<p>Der Abgabetag ist da oder vorbei.</p>" : `<p>Noch ${p.tage} Tage, davon ${p.puffer} Tage Puffer am Ende. Der Plan rechnet sich jeden Tag neu.</p>${p.etappen.map((x) => `<div class="row"><span>${HILFE[x.schritt].name}</span><b>bis ${datumDe(x.bis).slice(0, 6)}</b></div>`).join("")}${p.knapp ? '<p class="why ab"><b>Es wird knapp.</b> Kürze zuerst Seiten in der Theorie, nicht in der Diskussion. Sprich früh mit deiner Betreuung. Bei Krankheit geh sofort zum Arzt und frag das Prüfungsamt nach einer Verlängerung, bevor die Frist vorbei ist.</p>' : ""}`}</div>
    <div class="c"><h2>Erinnern lassen</h2><p>Lade deine Termine, Aufgaben und die Abgabe in den Kalender deines Handys. Der erinnert dich dann, auch wenn die App zu ist.</p><label class="fe">Zusätzlich jeden Tag ans Schreiben erinnern<select id="taeglich">${["", "8:00", "12:00", "17:00", "19:00"].map((u) => `<option value="${u ? u.padStart(5, "0") : ""}" ${z.taeglich === (u ? u.padStart(5, "0") : "") ? "selected" : ""}>${u ? `um ${u} Uhr` : "Nein"}</option>`).join("")}</select></label>${knopf("ics", "Kalender-Datei laden", "", false)}</div></div></div>`;
  },
  studium() {
    const s = schnitt(a.module), p = prozentStudium(a);
    return `<h1>Prüfungen und Noten</h1><div class="zwei"><div class="c"><h2>${p} % vom Studium geschafft</h2>${balken(p, "Studium")}<p class="k">${ectsGeschafft(a.module)} von ${a.ectsZiel} Punkten (ECTS)</p>${feld("ectsZiel", "Punkte für den Abschluss", 'inputmode="numeric" data-zahl="1,400" data-neu="1"', "Bachelor meist 180, manchmal 210 oder 240.")}</div><div class="c"><h2>Notenschnitt</h2><p class="uhr">${s === null ? "–" : s.toFixed(1).replace(".", ",")}</p><p class="k">Nach Punkten gewichtet. Manche Hochschulen gewichten anders, dann gilt deine Prüfungsordnung.</p></div></div>
    <div class="c mo"><h2>Module</h2>${a.module.map((m) => `<div class="mz"><input class="feld" data-f="module:${m.id}.name" value="${e(m.name)}" aria-label="Name des Moduls"><label><small>Punkte</small><input class="feld" data-f="module:${m.id}.ects" data-zahl="0,60" data-neu="1" inputmode="decimal" value="${String(m.ects).replace(".", ",")}"></label><label><small>Note</small><input class="feld" data-f="module:${m.id}.note" data-neu="1" inputmode="decimal" maxlength="4" value="${e(m.note)}" placeholder="offen"></label>${haken("bestanden", 0, m.bestanden, "bestanden", m.id)}${haken("zaehlt", 0, m.zaehlt, "zählt in den Schnitt", m.id)}${kl("modulweg", m.id, "×", `${m.name || "Modul"} löschen`)}</div>`).join("") || '<p class="k">Noch nichts eingetragen. Die Module stehen in deinem Prüfungsplan oder Notenspiegel.</p>'}
    <form id="f-modul" class="mz ab"><label class="wn1">Neues Modul<input class="feld" name="name" required maxlength="200" placeholder="z. B. Statistik"></label><label><small>Punkte</small><input class="feld" name="ects" inputmode="decimal" value="5"></label><label><small>Note</small><input class="feld" name="note" inputmode="decimal" maxlength="4" placeholder="offen"></label><button class="b">Dazu</button></form></div>
    <details class="c"><summary>Viele auf einmal einfügen</summary><p class="k">Eine Zeile je Modul: Name; Punkte; Note. Ohne Note zählt es als offen.</p><textarea id="viele" placeholder="Statistik; 5; 2,3&#10;Marketing; 6; 1,7"></textarea>${knopf("viele", "Einfügen")}</details>`;
  },
  teilen() {
    const nr = nummeriere(a.kapitel);
    return `<h1>Einen Teil teilen</h1><p>Die andere Person öffnet nur den Link. Sie braucht kein Konto und sieht nur, was du auswählst.</p><div class="two"><form class="c" id="f-link"><label class="fe">Was darf sie sehen?<select id="l-was"><option value="">Ganze Arbeit</option>${a.kapitel.map((k, i) => `<option value="${k.id}" ${z.link.was === k.id ? "selected" : ""}>Nur ${e(`${nr[i]} ${k.titel}`)}${a.kapitel[i + 1]?.ebene > k.ebene ? " mit Unterkapiteln" : ""}</option>`).join("")}</select></label>
    <fieldset><legend>Was darf sie tun?</legend>${([["lesen", "Nur lesen", "Kann ansehen, sonst nichts."], ["kommentieren", "Hinweise schreiben", "Kann Anmerkungen an Absätze hängen."], ["vorschlagen", "Vorschlagen", "Kann Text vorschlagen. Er erscheint hervorgehoben, und du entscheidest."]] as const).map(([v, t, k]) => `<label class="x"><input type="radio" name="recht" value="${v}" ${z.link.recht === v ? "checked" : ""}><span><b>${t}</b><br><small>${k}</small></span></label>`).join("")}</fieldset>
    <label class="fe">Wie lange gilt der Link?<select id="l-tage">${[[1, "24 Stunden"], [7, "7 Tage"], [30, "30 Tage"]].map(([v, t]) => `<option value="${v}" ${z.link.tage === v ? "selected" : ""}>${t}</option>`).join("")}</select></label><label class="fe">Für wen? (nur für dich)<input class="feld" id="l-fuer" maxlength="60" value="${e(z.link.fuer)}"></label>${haken("lcode", 0, z.link.code, "Zusätzlich mit Code schützen")}<div class="bs"><button class="b" ${z.linkLaeuft ? "disabled" : ""}>${z.linkLaeuft ? "Wird erstellt …" : "Link erstellen"}</button></div><p class="k">Der freigegebene Text liegt verschlüsselt auf unserem Server bei Cloudflare. Der Schlüssel steht nur im Link, auch wir können nichts lesen. Bilder werden nicht mitgeschickt.</p></form>
    <div>${a.freigaben.map((f) => `<div class="c ${z.fertigLink === f.room ? "jetzt" : ""}"><h2>${f.fuer ? e(f.fuer) : "Link"}</h2><p>${e(f.was)}<br><small>${{ lesen: "nur lesen", kommentieren: "Hinweise schreiben", vorschlagen: "vorschlagen" }[f.recht]}, gilt bis ${datumDe(heute(new Date(f.bis)))}, ${new Date(f.bis).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr</small></p>${f.code ? `<p>Code: <b class="code">${e(f.code)}</b><br><small>Schick ihn getrennt vom Link.</small></p>` : ""}<div class="bs">${knopf("linkteilen", typeof navigator.share === "function" ? "Link verschicken" : "Link kopieren", f.room, z.fertigLink !== f.room)}<a class="b w" href="${e(linkVon(f))}" target="_blank" rel="noopener">So sieht es die Person</a>${knopf("linkweg", "Link beenden", f.room)}</div></div>`).join("")}
    ${konto ? '<p class="k">Links verwaltest du auf dem Gerät, auf dem du sie erstellt hast. Vorschläge kommen auf allen Geräten an.</p>' : ""}${offene().length ? `<div class="c jetzt"><h2>${offene().length === 1 ? "Ein neuer Beitrag" : `${offene().length} neue Beiträge`}</h2>${[...new Set(offene().map((b) => b.kapitel))].map((k) => springe(`schreiben/${k}`, `Ansehen: ${kapName(k) || "gelöschtes Kapitel"}`, false)).join(" ")}</div>` : ""}
    <div class="c"><h2>Gut zu wissen</h2><p>Die App hält fest, wer was vorgeschlagen hat. Hinweise sind meist unproblematisch. Fremde Textteile können die Eigenständigkeit gefährden, frag im Zweifel deine Betreuung.</p>${a.beitraege.some((b) => b.stand !== "offen") ? `<details><summary>Bisherige Beiträge</summary>${a.beitraege.filter((b) => b.stand !== "offen").slice(-30).reverse().map((b) => `<div class="row"><span>${e(b.neu.slice(0, 120))}<br><small>${e(b.name)}, ${datumDe(heute(new Date(b.at)))}, ${e(kapName(b.kapitel))}</small></span><span class="tag ${b.stand === "ja" ? "" : "o"}">${b.art === "hinweis" ? "gelesen" : b.stand === "ja" ? "übernommen" : "abgelehnt"}</span></div>`).join("")}</details>` : ""}</div></div></div>`;
  },
  geraete: () => `<h1>App und Programm</h1><p class="why"><b>Wozu?</b> Dann öffnest du „Mein Studium“ mit einem Klick, in einem eigenen Fenster und ohne Browserleiste.</p><div class="zwei"><div class="c jetzt"><h2>${mobil ? "Auf dieses Handy" : "Auf diesen PC"}</h2>${alsApp() ? "<p>Du benutzt schon die App.</p>" : !mobil && /Windows/.test(navigator.userAgent) ? '<p>Das Programm für Windows lädst du in deinem Kundenkonto herunter. Es hält sich selbst aktuell und läuft auch ohne Internet.</p><a class="b" href="https://www.shop-bkb.de/konto">Zum Kundenkonto</a>' : einbauen ? `<p>${mobil ? "Die App landet auf deinem Startbildschirm." : "Das Programm steht danach im Startmenü."} Updates kommen von selbst.</p>${knopf("einbauen", mobil ? "App herunterladen" : "Programm herunterladen", "", false)}` : `<ol class="ab">${ABLEGEN[geraetArt()].map((s) => `<li>${s}</li>`).join("")}</ol>`}</div>
    <div class="c"><h2>${mobil ? "Auf den PC" : "Aufs Handy"}</h2><ol class="ab"><li>Öffne ${mobil ? "am PC" : "am Handy"} diese Adresse: <b>www.shop-bkb.de/cad/studium.html</b></li><li>Melde dich mit demselben Kundenkonto an.</li><li>Tipp auch dort auf „App und Programm“.</li></ol><div class="bs">${knopf("adresse", typeof navigator.share === "function" ? "Adresse schicken" : "Adresse kopieren")}</div></div></div>
    <p class="k">Damit überall dieselbe Arbeit steht, verbinde beide Geräte unter ${springe("sichern", "Dateien, Sicherung")}.</p>`,
  sichern: () => `<h1>Dateien und Sicherung</h1><p class="why"><b>Wo liegt meine Arbeit?</b> ${konto ? "Auf diesem Gerät und in deinem Konto. So hast du auf PC und Handy immer denselben Stand." : "Nur auf diesem Gerät, in diesem Browser. Wer die Browserdaten löscht, löscht sie mit. Sichere sie deshalb regelmäßig als Datei."}</p><div class="zwei"><div>${kontoKarte()}<div class="c"><h2>Sichern</h2><p>Eine Datei mit allem: Text, Quellen, Bilder, Noten und Termine.</p><p class="k">${a.gesichert ? `Zuletzt gesichert am ${datumDe(heute(new Date(a.gesichert)))}.` : "Noch nie gesichert."}</p><div class="bs">${knopf("sichern", "Als Datei sichern", "", false)}<label class="b w datei">Sicherung öffnen<input type="file" id="d-offen" accept=".json,application/json"></label></div>${konto ? "" : '<p class="k">So kommt deine Arbeit auch auf ein anderes Gerät: hier sichern, dort öffnen.</p>'}</div>
    <div class="c"><h2>Word</h2><p>Speichere deine Arbeit als Word-Datei oder PDF, oder hol dir Kapitel aus einer vorhandenen Datei.</p><div class="bs">${springe("hochladen", "Dateien hochladen")}${knopf("word", "Als Word-Datei speichern")}${knopf("pdf", "PDF / Drucken")}</div></div></div>
    <div><div class="c"><h2>Frühere Fassungen</h2><p class="k">Die App legt jeden Tag, bei fertigen Kapiteln und vor größeren Änderungen eine Fassung ab. Die letzten 25 bleiben.</p>${z.fassungen === null ? "<p>Wird geladen …</p>" : z.fassungen.map((f) => `<div class="row"><span>${new Date(f.at).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" })}<br><small>${e(f.grund)}, ${f.a.kapitel.reduce((n, k) => n + woerter(k.text), 0)} Wörter</small></span>${knopf("zurueck", "Zurückholen", String(f.at))}</div>`).join("") || "<p>Noch keine.</p>"}${knopf("fassung", "Jetzt eine Fassung ablegen")}</div>
    <div class="c"><h2>Datenschutz</h2><p>${konto ? "Deine Arbeit liegt in deinem Konto auf unserem Server bei Wix. " : ""}Keine Werbung, keine KI. Beim Suchen nach Literatur gehen deine Suchwörter an Crossref, beim Hochladen von Fachartikeln deren DOI. Beim Teilen liegt der gewählte Text verschlüsselt auf unserem Server.</p>${knopf("allesweg", "Alles auf diesem Gerät löschen")}</div></div></div>`,
};
/* App und Programm: Der Browser legt die Seite als eigenes Programm ab */
type Einbau = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> };
let einbauen: Einbau | null = null;
const alsApp = (): boolean => matchMedia("(display-mode: standalone)").matches || !!(navigator as { standalone?: boolean }).standalone || !!window.bkbDesktop;
addEventListener("beforeinstallprompt", (ev) => { ev.preventDefault(); einbauen = ev as Einbau; if (ort === "geraete" && a) male(); }); addEventListener("appinstalled", () => { einbauen = null; if (ort === "geraete" && a) male(); });
const geraetArt = (): keyof typeof ABLEGEN => /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? "iphone" : mobil ? "android" : /Firefox/.test(navigator.userAgent) ? "firefox" : /Macintosh/.test(navigator.userAgent) && !/Chrome/.test(navigator.userAgent) ? "mac" : "pc";
const ABLEGEN = {
  iphone: ["Öffne diese Seite in Safari.", "Tipp auf das Teilen-Zeichen, ein Viereck mit Pfeil nach oben.", "Wähl „Zum Home-Bildschirm“.", "Öffne die App und melde dich dort einmal neu an. Das iPhone trennt App und Browser."],
  android: ["Öffne diese Seite in Chrome.", "Tipp oben rechts auf die drei Punkte.", "Wähl „App installieren“ oder „Zum Startbildschirm hinzufügen“."],
  pc: ["Klick in Chrome oder Edge oben rechts auf die drei Punkte.", "Edge: „Apps“, dann „Diese Website als App installieren“. Chrome: „Streamen, speichern und teilen“, dann „Seite als App installieren“.", "Danach steht „Mein Studium“ im Startmenü."],
  mac: ["Klick in Safari oben auf „Ablage“.", "Wähl „Zum Dock hinzufügen“."],
  firefox: ["Öffne diese Seite in Edge oder Chrome. Firefox kann das nicht auf jedem PC."],
};
/* Alles hochladen */
const INFO: Record<string, string> = { titel: "Titel", art: "Art der Arbeit", name: "Name", matrikel: "Matrikelnummer", hochschule: "Hochschule", studiengang: "Studiengang", betreuung: "Betreuung", zweit: "Zweitprüfung", abgabe: "Abgabe", kolloquium: "Kolloquium", frage: "Forschungsfrage", thema: "Thema" };
const ohne = (d: Doku, k: string, t: string): string => `<label class="x"><input type="checkbox" data-h="ohne" data-i="0" data-id="${d.id}" data-k="${e(k)}" ${d.ohne.includes(k) ? "" : "checked"}><span>${t}</span></label>`;
function dokuKarte(d: Doku, liste: Kapitel[], namen: [string, string][]): string {
  if (d.fehler) return `<div class="c"><h2 class="dn">${e(d.name)}</h2><p><span class="tag o">geht nicht</span> ${e(d.fehler)}</p><div class="bs">${knopf("dokuweg", "Entfernen", d.id)}</div></div>`;
  const wahl2 = (z: string, extra: string) => `${extra}${namen.map(([id, n]) => `<option value="${id}" ${id === z ? "selected" : ""}>${e(n)}</option>`).join("")}`, x: string[] = [], eigen = d.art === "arbeit" || d.art === "expose";
  if (d.art === "arbeit") {
    if (d.kapitel.length > 2 && a.kapitel.every((k) => !k.text.trim())) x.push(haken("gliederung", 0, d.gliederung, "Gliederung aus dieser Datei übernehmen", d.id));
    if (gliedert(a, z.dokus) !== d) x.push(d.kapitel.map((k) => { const z1 = zielVon(d, k, liste); return `<label class="zo"><span>${d.kapitel.length > 1 ? e(k.titel) : "Dieser Text"}<br><small>${woerter(k.text)} Wörter</small></span><select data-doku="${d.id}" data-kap="${k.id}">${wahl2(z1, `<option value="neu" ${z1 === "neu" ? "selected" : ""}>${k.ebene > 1 ? "Als Unterkapitel" : "Als neues Kapitel"}</option><option value="weg" ${z1 === "weg" ? "selected" : ""}>Weglassen</option>`)}</select></label>`; }).join("")); else x.push(`<p class="k">${d.kapitel.map((k) => e(k.titel)).join(" · ")}</p>`);
    if (d.bilder.length) x.push(`<p>${d.bilder.length === 1 ? "Ein Bild" : `${d.bilder.length} Bilder`} kommen mit in den Text.</p>`.replace("Ein Bild kommen", "Ein Bild kommt"));
  }
  if (eigen || d.art === "notizen") for (const [k, v] of [...(eigen ? Object.entries(d.info).map(([k, v]) => [`info.${k}`, v]) : []), ...Object.entries(d.frage).map(([k, v]) => [`frage.${k}`, v])] as [string, string][]) { const jetzt = wert(k); if (v && jetzt !== v) x.push(jetzt && k !== "info.art" ? `<p class="k">${INFO[k.split(".")[1]] ?? k}: In der Datei steht „${e(datumDe(v))}“. Dein Eintrag „${e(datumDe(jetzt))}“ bleibt.</p>` : ohne(d, k, `${INFO[k.split(".")[1]] ?? k}: <b>${e(datumDe(v))}</b>`)); }
  if (eigen && d.weg && !a.methode.weg) x.push(ohne(d, "weg", `Methode: <b>${WEGE[d.weg].name}</b>`));
  if (d.quellen.length && (eigen || d.art === "quellenliste" || d.art === "literatur")) x.push(d.art === "literatur" ? `<p><b>${e(d.quellen[0].titel)}</b><br>${e(autorKurz(d.quellen[0]))}${d.quellen[0].jahr ? ` (${e(d.quellen[0].jahr)})` : ""}</p><p class="k">Kommt zu deinen Quellen. Prüfe die Angaben dort kurz.</p>` : ohne(d, "quellen", `${d.quellen.length} ${d.quellen.length === 1 ? "Quelle" : "Quellen"} ins Literaturverzeichnis`) + `<details><summary>Ansehen</summary>${d.quellen.map((q) => `<p class="k">${kursiv(eintrag({ ...q, kuerzel: "" }, a.info.stil))}</p>`).join("")}</details>`);
  if (d.art === "quellenliste" && !d.quellen.length) x.push("<p>Darin habe ich keine Quellen erkannt.</p>"); if (d.art === "noten") x.push(d.module.length ? d.module.map((m) => ohne(d, `modul.${m.id}`, `${e(m.name)}, ${String(m.ects).replace(".", ",")} Punkte, ${m.note ? `Note ${e(m.note)}` : "bestanden"}`)).join("") : "<p>Darin habe ich keine Noten erkannt. Trag sie bitte unter „Prüfungen, Noten“ ein.</p>");
  if (d.art === "leitfaden") x.push(d.vorgaben.length ? d.vorgaben.map((v) => ohne(d, v.was, `${e(v.was)}: <b>${e(v.wert)}</b> <small>Seite ${v.seite}: „${e(v.stelle)}“</small>`)).join("") : "<p>Ich habe keine festen Vorgaben erkannt. Der Text wird bei den Unterlagen abgelegt.</p>");
  if (d.kommentare.length) x.push(ohne(d, "kommentare", `Aus ${d.kommentare.length === 1 ? "einem Kommentar" : `${d.kommentare.length} Kommentaren`} Aufgaben machen`));
  if (d.art === "rueckmeldung") x.push("<p>Jeder Punkt wird zu einer Aufgabe.</p>"); if (d.art === "notizen") x.push("<p>Jeder Absatz wird zu einem Gedanken beim passenden Kapitel.</p>");
  if (d.art === "material" || d.art === "expose") x.push(`<label class="fe">Gehört zu<select data-doku="${d.id}" data-kap="">${wahl2(zuVon(d, liste), '<option value="-">Keinem Kapitel</option>')}</select></label><p class="k">Der Text wird bei deinen Unterlagen abgelegt und steht dir beim Schreiben zur Seite. Er kommt nicht in die Arbeit.</p>`);
  if (d.art === "bild") x.push(`<img class="klein" src="${d.bilder[0].data}" alt="">`);
  return `<div class="c ${d.sicher || d.art === "nicht" ? "" : "jetzt"}"><h2 class="dn">${e(d.name)}</h2><label class="fe">Was ist das?${d.sicher ? "" : ' <span class="tag o">Ich bin nicht sicher, bitte prüfen</span>'}<select data-art="${d.id}">${(Object.keys(ARTEN) as Art[]).filter((k) => (d.bilder.length && !d.text ? k === "bild" || k === "nicht" : k !== "bild")).map((k) => `<option value="${k}" ${k === d.art ? "selected" : ""}>${ARTEN[k]}</option>`).join("")}</select></label>${d.warum ? `<p>${e(d.warum)}</p>` : ""}${x.join("")}${d.art === "nicht" ? "" : d.hinweise.map((h) => `<p class="k">${e(h)}</p>`).join("")}</div>`;
}
function dokus(): string {
  const l = z.dokus, dran = l.filter((d) => d.art !== "nicht" && !d.fehler), liste = kuenftig(a, l), un = dran.filter((d) => !d.sicher).length;
  return (z.bericht ? `<div class="c jetzt"><h2>${z.bericht.liste.length ? "Fertig einsortiert" : "Nichts Neues gefunden"}</h2>${z.bericht.liste.map((b) => `<div class="row"><span>${e(b.text)}</span><button type="button" class="li" data-go="${e(b.ziel)}">Ansehen</button></div>`).join("") || "<p>Alles aus diesen Dateien war schon da.</p>"}${z.bericht.at === a.at ? `<div class="bs">${knopf("einzurueck", "Alles rückgängig machen")}</div>` : ""}</div>` : "")
    + (z.liest.length ? `<p role="status">Wird gelesen: ${e(z.liest[0])}${z.liest.length > 1 ? ` und ${z.liest.length - 1} weitere` : ""} …</p>` : "")
    + (l.length && !z.liest.length ? `<h2 class="ab">${l.length === 1 ? "Eine Datei gelesen" : `${l.length} Dateien gelesen`}</h2><p>${un ? `Bei ${un === 1 ? "einer" : un} bin ich nicht sicher. Schau bitte kurz drüber.` : "Stimmt alles? Dann einsortieren."}</p>${[...l].sort((x, y) => Number(!!x.fehler) - Number(!!y.fehler) || Number(x.sicher) - Number(y.sicher)).map((d) => dokuKarte(d, liste, kapitelNamen(liste))).join("")}<div class="bs fest">${dran.length ? knopf("einsortieren", dran.length === 1 ? "Datei einsortieren" : `${dran.length} Dateien einsortieren`, "", false) : ""}${knopf("dokusweg", "Verwerfen")}</div>` : "");
}
async function nimmAlle(l: File[]): Promise<void> {
  const f = l.filter((x) => !/^(\.|~\$)|^(thumbs\.db|desktop\.ini)$/i.test(x.name)).slice(0, 100); if (!f.length || z.liest.length) return;
  z.bericht = null; z.liest = f.map((x) => x.name); const zeig = () => { if (ort === "hochladen") el("dokus").innerHTML = dokus(); }; zeig();
  for (const x of f) { if (!z.dokus.some((d) => d.name === x.name && d.at === x.lastModified)) z.dokus.push(await liesDatei(x)); z.liest.shift(); zeig(); }
  doppelte(z.dokus); const leer = a.kapitel.every((k) => !k.text.trim()), g = z.dokus.filter((d) => d.art === "arbeit" && d.kapitel.length > 2).sort((x, y) => y.kapitel.length - x.kapitel.length)[0]; if (leer && g && !z.dokus.some((d) => d.gliederung)) g.gliederung = true;
  if (l.length > 100) toast("Ich habe die ersten 100 Dateien genommen."); zeig(); papier();
}
const markiert = (f: KiFund): string => { let o = "", i = 0; for (const [v, b] of [...f.marken].sort((x, y) => x[0] - y[0])) { if (v < i) continue; o += `${e(f.text.slice(i, v))}<mark class="m">${e(f.text.slice(v, b))}</mark>`; i = b; } return o + e(f.text.slice(i)); };
/** Vorschläge für den Satz am Cursor, sonst für das ganze Kapitel */
function anders(k: Kapitel): string {
  const t = document.getElementById("text") as HTMLTextAreaElement | null, alle = alternativen(k.text), [v, b] = t ? satzBei(k.text, t.selectionStart) : [0, 0], hier = alle.filter((x) => x.von >= v && x.von < b), l = hier.length ? hier : alle;
  return `<p class="k">${hier.length ? "Für den Satz, in dem du gerade bist:" : l.length ? "In diesem Kapitel:" : "Tippe in einen Satz. Kennt die App eine andere Wendung, erscheint sie hier."}</p>${l.slice(0, 6).map((x) => `<div class="hw"><p>„${e(x.stelle.length > 70 ? `${x.stelle.slice(0, 70)}…` : x.stelle)}“ <small>${e(x.warum)}</small></p><div class="chips klein2">${x.vorschlaege.map((n) => `<button type="button" data-tu="anders" data-id="${k.id}" data-von="${x.von}" data-alt="${e(x.stelle)}" data-neu="${e(n)}">${e(n.trim().length > 44 ? `${n.trim().slice(0, 44)}…` : n.trim())}</button>`).join("")}</div></div>`).join("")}`;
}
const fadenTeil = (x: Faden): string => `<p>${e(x.aufgabe)}</p><ul class="fp">${x.punkte.map((p) => `<li class="${p.da ? "da" : ""}">${e(p.text)}${p.da ? '<span class="nur"> (gefunden)</span>' : ""}</li>`).join("")}</ul>${x.reisst ? '<p><span class="tag o">Hier reißt der Faden</span> Kein Wort aus deiner Forschungsfrage kommt in diesem Kapitel vor.</p>' : ""}`;
const fadenKarte = (k: Kapitel): string => { const x = roterFaden(a).find((y) => y.kap === k)!; return `${fadenTeil(x)}${k.kern ? `<p class="k"><b>Dein Satz dazu:</b> ${e(k.kern)}</p>` : ""}${x.weiter ? `<p class="k"><b>Übergang:</b> ${e(x.weiter)}</p>` : ""}`; };
const kl = (tu: string, id: string, t: string, name: string, aus = false): string => `<button type="button" class="kl" data-tu="${tu}" data-id="${e(id)}" title="${e(name)}" aria-label="${e(name)}" ${aus ? "disabled" : ""}>${t}</button>`;
const haken = (h: string, i: number, an: boolean, t: string, id = ""): string => `<label class="x"><input type="checkbox" data-h="${h}" data-i="${i}" data-id="${e(id)}" ${an ? "checked" : ""}><span>${e(t)}</span></label>`;
const glSumme = (s: number): string => `Zusammen ${s} Seiten. ${s === a.info.seiten ? "Das passt." : s > a.info.seiten ? `Das sind ${s - a.info.seiten} mehr als vorgesehen (${a.info.seiten}).` : `Es bleiben ${a.info.seiten - s} von ${a.info.seiten} übrig.`}`;
const zaehler = (k: Kapitel): string => `${woerter(k.text)} Wörter, etwa ${seitenVon(k.text).toFixed(1).replace(".", ",")}${k.seiten ? ` von ${k.seiten}` : ""} Seiten`;
const aktuell = (): Kapitel => a.kapitel.find((k) => k.id === dabei) ?? a.kapitel.find((k) => k.id === a.zuletzt) ?? a.kapitel.find((k) => !k.fertig) ?? a.kapitel[0];
const gedankeFeld = (k = ""): string => `<form class="f-gedanke"><textarea name="text" lang="de" aria-label="Gedanke" required></textarea><div class="bs">${k ? `<input type="hidden" name="kapitel" value="${k}">` : `<select name="kapitel" aria-label="Kapitel"><option value="">Noch keinem Kapitel</option>${kapitelWahl()}</select>`}<button class="b w">Ablegen</button></div></form>`;
const gedanken = (k: string): string => a.gedanken.filter((g) => !k || g.kapitel === k).map((g) => `<div class="row"><span>${e(g.text)}${k ? "" : `<br><small>${e(kapName(g.kapitel) || "Noch keinem Kapitel zugeordnet")}</small>`}</span>${kl("gedankeweg", g.id, "✓", "Erledigt, entfernen")}</div>`).join("");
function aufgabenListe(k: string, alle = false): string {
  const l = a.aufgaben.filter((t) => alle || t.kapitel === k); if (!alle && !l.some((t) => !t.erledigt)) return "";
  return `<div class="c"><h2>Aufgaben${alle ? "" : " zum Kapitel"}</h2>${l.filter((t) => alle || !t.erledigt).sort((x, y) => Number(x.erledigt) - Number(y.erledigt) || (x.datum || "9").localeCompare(y.datum || "9")).map((t) => `<div class="row ${t.erledigt ? "weg" : ""}">${haken("aufgabe", 0, t.erledigt, t.text, t.id)}<span class="re"><small>${[t.von && `von ${e(t.von)}`, t.datum && `${datumDe(t.datum)} (${inTagen(t.datum)})`].filter(Boolean).join("<br>")}</small>${alle ? kl("aufgabeweg", t.id, "×", "Aufgabe löschen") : ""}</span></div>`).join("") || '<p class="k">Nichts offen.</p>'}${alle ? `<form id="f-aufgabe" class="ab"><label class="fe">Neue Aufgabe<input class="feld" name="text" required maxlength="500"></label><div class="zw"><label class="fe">Bis wann? (kann leer bleiben)<input class="feld" type="date" name="datum"></label><label class="fe">Kapitel<select name="kapitel"><option value="">Keins</option>${kapitelWahl()}</select></label></div><button class="b">Eintragen</button></form>` : ""}</div>`;
}
function beitraege(k: Kapitel): string {
  return offene().filter((b) => b.kapitel === k.id).map((b) => { const passt = b.art === "hinweis" || uebernimm(k.text, b.alt, b.neu) !== null;
    return `<div class="c jetzt"><h2>${b.art === "vorschlag" ? "Vorschlag" : "Hinweis"} von ${e(b.name)}</h2>${b.art === "vorschlag" ? `<p class="lesen">${unterschied(b.alt, b.neu).map((x) => (x.art === "weg" ? `<del>${e(x.t)}</del>` : x.art === "neu" ? `<mark class="m">${e(x.t)}</mark>` : e(x.t))).join("")}</p><p class="k">Durchgestrichen fällt weg, orange kommt dazu.</p>${passt ? "" : "<p><b>Dieser Absatz wurde inzwischen geändert oder steht mehrmals im Kapitel.</b> Übernimm die Idee bitte von Hand.</p>"}` : `<p class="k">Zu: „${e(b.alt.slice(0, 160))}${b.alt.length > 160 ? "…" : ""}“</p><p class="lesen">${e(b.neu)}</p>`}<div class="bs">${b.art === "vorschlag" ? (passt ? knopf("vja", "Übernehmen", b.id, false) : "") + knopf("vnein", passt ? "Ablehnen" : "Erledigt", b.id) : knopf("vaufgabe", "Als Aufgabe merken", b.id, false) + knopf("vja", "Gelesen", b.id)}</div></div>`; }).join("");
}
function hinweise(k: Kapitel): string {
  const unb = belegFehler({ ...a, kapitel: [k] }).unbekannt, sp = sprache(k.text);
  return (unb.map((u) => `<p><span class="tag o">Beleg</span> Zu ${e(u.text)} gibt es keine Quelle.</p>`).join("") + sprachListe(k, sp, 6)) || `<p class="k">${k.text.trim() ? "Gerade nichts." : "Erscheinen, sobald du schreibst."}</p>`;
}
const sprachListe = (k: Kapitel, h: ReturnType<typeof sprache>, max: number): string => h.slice(0, max).map((x) => `<div class="hw"><span class="tag o">${x.art}</span><p>${x.neu ? `<del>${e(x.stelle)}</del> <mark>${e(x.neu)}</mark>` : `„${e(x.stelle.length > 110 ? `${x.stelle.slice(0, 110)}…` : x.stelle)}“`}<br><small>${e(x.tipp)}</small></p><div class="bs">${x.neu ? knopf("ersetze", "Übernehmen", k.id, false, `data-alt="${e(x.stelle)}" data-neu="${e(x.neu)}"`) : ""}${knopf("zeige", "Zeigen", k.id, true, `data-alt="${e(x.stelle)}"`)}</div></div>`).join("") + (h.length > max ? `<p class="k">und ${h.length - max} weitere</p>` : "");
function frageHilfe(): string {
  const f = a.frage, p = prueferblick(a)[0], t = f.thema || "…", g = f.gruppe || "…", o = f.ort ? ` in ${f.ort}` : "";
  return `<h2>Prüfung der Frage</h2><p><span class="tag ${p.stand === "gut" ? "" : "o"}">${p.stand === "gut" ? "gut" : "noch offen"}</span> ${e(p.text || "Eine Frage, ein Thema, gut eingegrenzt.")}</p><h2 class="ab">So könnte sie klingen</h2><p class="k">Nur als Anstoß. Die Frage soll deine sein.</p><ul><li>Welchen Einfluss hat … auf ${e(t)} bei ${e(g)}${e(o)}?</li><li>Welche Gründe nennen ${e(g)}${e(o)} für …?</li><li>Wie unterscheidet sich ${e(t)} zwischen … und …?</li></ul>`;
}
const vorgaben = (): string => (!z.vorgaben ? "" : `${z.vorgaben.liste.length ? `<h2 class="ab">Gefunden</h2>${z.vorgaben.liste.map((v) => `<div class="row"><span>${e(v.was)}<br><small>Seite ${v.seite}: „${e(v.stelle)}“</small></span><b>${e(v.wert)}</b></div>`).join("")}<div class="bs">${knopf("vorgabenja", "Alles stimmt, übernehmen", "", false)}${knopf("vorgabennein", "Verwerfen")}</div>` : `<p class="ab">In dieser Datei habe ich keine Vorgaben erkannt. Trag sie bitte unten selbst ein.</p>`}${z.vorgaben.ki ? `<p class="why ab"><b>Zu KI steht auf Seite ${z.vorgaben.ki.seite}:</b> „${e(z.vorgaben.ki.stelle)}“ Stell die Regel unten bitte selbst ein.</p>` : ""}`);

/* Literatur */
const karte = (q: Fund, i: number, da?: Quelle): string => `<div class="c"><h2>${e(q.titel)}</h2><p class="k">${e(autorKurz(q))}${q.jahr ? ` (${e(q.jahr)})` : ""}${q.zeitschrift ? `, ${e(q.zeitschrift)}` : q.verlag ? `, ${e(q.verlag)}` : ""}</p>${q.kurz ? `<details><summary>Worum geht es?</summary><p>${e(q.kurz)}</p></details>` : '<p class="k">Keine Kurzfassung hinterlegt.</p>'}<div class="bs">${da ? '<span class="tag">liegt bei deinen Quellen</span>' : knopf("ablegen", "Zu meinen Quellen", String(i), false)}${q.doi ? `<a class="b w" href="https://doi.org/${e(encodeURI(q.doi))}" target="_blank" rel="noopener noreferrer">Beim Verlag ansehen</a>` : ""}</div></div>`;
function sucheSeite(): string {
  const f = z.filter, ohne = a.kapitel.filter((k) => k.seiten > 0 && !/method|ergebnis|fazit/i.test(k.titel) && !/\[[^\]]+ \d{4}[a-z]?/.test(k.text)).slice(0, 4), t = a.frage.thema;
  const orte = z.such ? [["Google Scholar", `https://scholar.google.com/scholar?hl=de&q=${encodeURIComponent(z.such)}`], ["BASE (oft frei lesbar)", `https://www.base-search.net/Search/Results?lookfor=${encodeURIComponent(z.such)}`], ["Bibliotheken (KVK)", "https://kvk.bibliothek.kit.edu/"]] : [];
  return `<form id="f-suche"><div class="zw su"><input class="feld" id="such" type="search" required aria-label="Literatur suchen" placeholder="In eigenen Worten, oder eine DOI" value="${e(z.such)}"><button class="b" ${z.laedt ? "disabled" : ""}>${z.laedt ? "Sucht …" : "Suchen"}</button></div></form>
  <div class="chips">${([["", "Alles"], ["artikel", "Fachartikel"], ["buch", "Bücher"]] as const).map(([v, n]) => `<button type="button" data-tu="ftyp" data-id="${v}" aria-pressed="${f.typ === v}">${n}</button>`).join("")}${([5, 10] as const).map((n) => { const j = String(new Date().getFullYear() - n); return `<button type="button" data-tu="fab" data-id="${j}" aria-pressed="${f.ab === j}">letzte ${n} Jahre</button>`; }).join("")}<button type="button" data-tu="fkurz" aria-pressed="${f.kurz}">mit Kurzfassung</button></div>
  ${ohne.length && t ? `<div class="c"><h2>Dazu könnte noch etwas fehlen</h2><p class="k">Diese Kapitel haben noch keine Quelle.</p><div class="bs">${ohne.map((k) => knopf("vorschlagsuche", `${t}${/^(einleitung|theorie|diskussion)$/i.test(k.titel) ? "" : ` ${k.titel}`}`, `${t}${/^(einleitung|theorie|diskussion)$/i.test(k.titel) ? "" : ` ${k.titel}`}`)).filter((x, i, l) => l.indexOf(x) === i).join("")}</div></div>` : ""}
  <div id="treffer" aria-live="polite">${z.fehler ? `<p class="fehler">${e(z.fehler)}</p>` : z.laedt ? "<p>Einen Moment …</p>" : z.funde ? (z.funde.length ? z.funde.map((q, i) => karte(q, i, a.quellen.find((x) => (q.doi && x.doi === q.doi) || (x.titel === q.titel && x.jahr === q.jahr)))).join("") : '<div class="c"><p>Nichts gefunden. Nimm eine Eingrenzung heraus oder versuch andere Wörter, auch englische.</p></div>') : ""}</div>
  ${orte.length && !z.laedt ? `<div class="c"><h2>Woanders weitersuchen</h2><div class="bs">${orte.map(([n, u]) => `<a class="b w" href="${e(u)}" target="_blank" rel="noopener noreferrer">${n}</a>`).join("")}</div></div>` : ""}<p class="k">Gesucht wird bei Crossref, einem freien Verzeichnis der Verlage. Deine Suchwörter gehen direkt an Crossref in den USA. Gib keine Namen von Befragten ein.</p>`;
}
function meineQuellen(): string {
  const w = z.quellenSuche.toLowerCase(), l = [...a.quellen].filter((q) => !w || `${q.kuerzel} ${q.titel} ${q.autoren.join(" ")} ${q.notiz}`.toLowerCase().includes(w)).sort((x, y) => x.kuerzel.localeCompare(y.kuerzel, "de")), un = belegFehler(a).unbenutzt;
  return `<div class="bs">${knopf("meine", "Neue suchen", "", false)}${knopf("vonhand", "Von Hand eintragen")}<label class="b w datei">Aus Citavi oder Zotero (RIS)<input type="file" id="d-ris" accept=".ris,.txt"></label></div>${a.quellen.length > 5 ? `<input class="feld ab" id="qs" type="search" placeholder="In meinen Quellen suchen" aria-label="In meinen Quellen suchen" value="${e(z.quellenSuche)}">` : ""}<div id="ql" class="ab">${l.map((q) => `<button type="button" class="c qz" data-tu="quelle" data-id="${q.id}"><b>${e(q.kuerzel)}</b> ${e(q.titel)}<br><span class="tag ${q.gelesen ? "" : "o"}">${q.gelesen ? "gelesen" : "noch lesen"}</span>${un.includes(q.kuerzel) ? '<span class="tag o">noch nicht zitiert</span>' : '<span class="tag">zitiert</span>'}${q.stellen.length ? `<span class="tag">${q.stellen.length} ${q.stellen.length === 1 ? "Stelle" : "Stellen"}</span>` : ""}</button>`).join("") || '<div class="c"><p>Noch keine Quelle. Such dir die erste, drei reichen für den Anfang.</p></div>'}</div>`;
}
function quellenSeite(): string {
  const q = a.quellen.find((x) => x.id === z.quelle); if (!q) { z.quelle = ""; return V.literatur(); }
  const P = `quellen:${q.id}`, u = adresse(q.doi ? `https://doi.org/${encodeURI(q.doi)}` : q.url);
  return `<div class="bs vor"><button type="button" class="b w" data-tu="quelle" data-id="">Zurück zu den Quellen</button></div><h1>${e(q.titel)}</h1><p class="k">Kürzel im Text: <b>${e(q.kuerzel)}</b></p><div class="two"><div>${q.kurz ? `<div class="c"><h2>Worum geht es?</h2><p>${e(q.kurz)}</p></div>` : ""}
  <div class="c"><h2>Gute Stellen</h2><p class="k">Schreib beim Lesen gleich die Seite dazu. Dann musst du später nicht suchen.</p>${q.stellen.map((s) => `<div class="row"><span>${e(s.text)}<br><small>${s.seite ? `S. ${e(s.seite)}` : "ohne Seite"}</small></span><span class="re">${knopf("stelleein", "In den Text", `${q.id}/${s.id}`)}${kl("stelleweg", `${q.id}/${s.id}`, "×", "Stelle löschen")}</span></div>`).join("")}<form id="f-stelle"><label class="fe">Neue Stelle<textarea name="text" required lang="de"></textarea></label><div class="zw"><label class="fe">Seite<input class="feld" name="seite" maxlength="20" inputmode="text"></label><button class="b">Merken</button></div></form></div><div class="c">${bereich(`${P}.notiz`, "Meine Notizen", "Was ist die wichtigste Aussage? Passt sie zu meiner Frage?")}${haken("gelesen", 0, q.gelesen, "Gelesen", q.id)}</div></div>
  <aside><div class="c"><h2>So steht sie im Verzeichnis</h2><p id="qe">${kursiv(eintrag(q, a.info.stil))}</p><p class="k">Prüfe die Angaben mit dem Original. Verzeichnisse enthalten manchmal Fehler.</p>${u ? `<a class="b w" href="${e(u)}" target="_blank" rel="noopener noreferrer">Quelle öffnen</a>` : ""}</div><details class="c"><summary>Angaben ändern</summary>${wahl(`${P}.typ`, "Art", [["artikel", "Fachartikel"], ["buch", "Buch"], ["beitrag", "Beitrag in einem Buch"], ["web", "Internetseite"]])}<label class="fe">Autoren, je Zeile „Nachname, Vorname“<textarea id="autoren">${e(q.autoren.join("\n"))}</textarea></label>${([["jahr", "Jahr"], ["titel", "Titel"], ["zeitschrift", "Zeitschrift oder Buchtitel"], ["band", "Band / Jahrgang"], ["heft", "Heft"], ["seiten", "Seiten"], ["verlag", "Verlag"], ["ort", "Ort"], ["doi", "DOI"], ["url", "Internetadresse"]] as const).map(([k, n]) => feld(`${P}.${k}`, n)).join("")}${feld(`${P}.abruf`, "Abgerufen am", 'type="date"')}</details><div class="bs">${knopf("quelleweg", "Quelle löschen", q.id)}</div></aside></div>`;
}
function legeAb(f: Fund): Quelle { const q: Quelle = { ...f, id: neueId(), kuerzel: kuerzelFuer(f, a.quellen.map((x) => x.kuerzel)) }; a.quellen.push(q); return q; }

/* ---------- Seiten rechts ---------- */
let su = 0;
const seitenBald = (ms = 500): void => { clearTimeout(su); su = window.setTimeout(papier, ms); };
function papier(): void {
  clearTimeout(su); const vor = ort === "hochladen" && z.dokus.some((d) => d.art !== "nicht" && !d.fehler) && !z.liest.length ? ablegen(a, z.dokus) : null; erg = umbruch(vor?.a ?? a, el("mess"), ort === "ki" ? new Set(kiPruefung(a).funde.map((f) => `${f.kapitel}\n${f.text}`)) : undefined); const p = prozentArbeit(vor?.a ?? a), k = ort === "schreiben" ? aktuell().id : "";
  el("pf").innerHTML = `${balken(p, "Abschlussarbeit")}<small>${vor ? "Vorschau mit deinen Dateien, noch nicht übernommen" : `${p} % geschafft`}</small>`; el("st").textContent = a.module.length ? `${prozentStudium(a)} % vom Studium geschafft` : "";
  el("sei").replaceChildren(...erg.seiten.map((s) => { const b = document.createElement("button"); b.type = "button"; b.className = "s"; const h = [...s.el.querySelectorAll<HTMLElement>("[data-kap]")].map((x) => x.dataset.kap!); if (vor ? s.art === "text" && [s.kap, ...h].some((x) => vor.neu.has(x)) : k && (s.kap === k || h.includes(k))) b.classList.add("neu"); if (!vor) b.dataset.go = s.art === "text" ? `schreiben/${s.kap}` : { titel: "einrichten", inhalt: "gliederung", literatur: "literatur", erklaerung: "abgeben" }[s.art] ?? "start"; b.setAttribute("aria-label", vor ? "Seite der Vorschau" : "Zu dieser Seite springen"); b.append(s.el); return b; }));
}
function rolleZu(): void { const s = el("sei"), n = s.querySelector<HTMLElement>(".s.neu"); if (n) s.scrollTop += n.getBoundingClientRect().top - s.getBoundingClientRect().top - 10; }
const papierAuf = (o: boolean): void => { el("pa").style.setProperty("--x", o ? "0" : "100%"); el("pa").inert = mobil && !o; if (o) { papier(); rolleZu(); } };

/* ---------- Anzeigen und Springen ---------- */
const NAV: [string, [Ort, string][]][] = [["Heute", [["start", "Übersicht"], ["anfang", "So geht’s"], ["hochladen", "Alles hochladen"], ["aufgaben", "Aufgaben, Termine"]]], ["Meine Arbeit", [...SCHRITTE.map((s): [Ort, string] => [s, HILFE[s].name]), ["faden", "Roter Faden"], ["bilder", "Bilder"], ["prueferblick", "Prüfung der Arbeit"], ["ki", "KI-Prüfung"]]], ["Mein Studium", [["studium", "Prüfungen, Noten"]]], ["Ablage und Hilfe", [["teilen", "Teilen"], ["geraete", "App und Programm"], ["sichern", "Dateien, Sicherung"]]]];
function nav(): void {
  const x = anteile(a), n = offene().length;
  el("nav").innerHTML = NAV.map(([t, l]) => `<b>${t}</b>${l.map(([o, name]) => `<button type="button" data-go="${o}" ${o === ort ? 'aria-current="page"' : ""}>${o in x ? `<i class="${x[o as Schritt] >= 1 ? "f" : x[o as Schritt] > 0 ? "j" : ""}"></i>` : ""}${name}${o === "teilen" && n ? ` <span class="tag o">${n}</span>` : ""}</button>`).join("")}`).join("");
  const c = el("nav").querySelector<HTMLElement>("[aria-current]"); if (c && mobil) el("nav").scrollLeft = c.offsetLeft - 60;
}
function male(): void { el("m").innerHTML = V[ort]() + (SCHRITTE.includes(ort as Schritt) && !z.quelle ? weiter(ort as Schritt) : "") + fuss(); nav(); wachse(); }
const weiter = (s: Schritt): string => { const i = SCHRITTE.indexOf(s), n = SCHRITTE[i + 1]; return `<div class="wn">${springe(i ? SCHRITTE[i - 1] : "start", i ? `Zurück: ${HILFE[SCHRITTE[i - 1]].name}` : "Zurück")}${n ? springe(n, `Weiter: ${HILFE[n].name}`, s === "schreiben") : springe("start", "Zur Übersicht")}</div>`; };
/** Textfeld so hoch wie sein Text */
function wachse(): void { const t = document.getElementById("text") as HTMLTextAreaElement | null; if (!t) return; const y = scrollY; t.style.height = "auto"; t.style.height = `${Math.max(340, t.scrollHeight + 4)}px`; scrollTo(0, y); }
function lese(): void {
  const [o, k] = decodeURIComponent(location.hash.slice(1)).split("/"); window.speechSynthesis?.cancel?.();
  const vorher = ort; ort = o in V ? (o as Ort) : "start"; z.quelle = ort === "literatur" && k ? k : ""; if (ort === "schreiben") { dabei = k || dabei; if (a.kapitel.length) { dabei = aktuell().id; if (a.zuletzt !== dabei) { a.zuletzt = dabei; geaendert(false); } } }
  if (ort === "sichern") { z.fassungen = null; void fassungen().then((f) => { z.fassungen = f; if (ort === "sichern") male(); }, () => { z.fassungen = []; }); }
  if (mobil) papierAuf(false); male(); if (ort === "schreiben") { papier(); rolleZu(); } else if (z.dokus.length || ort === "ki" || vorher === "ki") papier(); scrollTo(0, 0);
}
const go = (ziel: string): void => { if (location.hash === `#${ziel}`) lese(); else location.hash = ziel; };

/* ---------- Text einfügen ---------- */
function setzeEin(t: string, eigeneZeile = false): void {
  const x = document.getElementById("text") as HTMLTextAreaElement | null; if (!x) return;
  const p = x.selectionEnd, vor = x.value.slice(0, p), nach = x.value.slice(p);
  const s = eigeneZeile ? `${vor && !vor.endsWith("\n") ? "\n" : ""}${t}${nach.startsWith("\n") ? "" : "\n"}` : `${vor && !/\s$/.test(vor) ? " " : ""}${t}`;
  x.focus(); x.setSelectionRange(p, p); if (!document.execCommand("insertText", false, s)) x.setRangeText(s, p, p, "end"); // execCommand hält Strg+Z am Leben
  x.dispatchEvent(new Event("input", { bubbles: true }));
}
async function belegFenster(): Promise<void> {
  if (!a.quellen.length) { toast("Leg zuerst eine Quelle ab.", ["Quelle suchen", () => { z.meine = false; go("literatur"); }]); return; }
  const f = await fenster("Beleg einfügen", `<label class="fe">Quelle<select name="q">${[...a.quellen].sort((x, y) => x.kuerzel.localeCompare(y.kuerzel, "de")).map((q) => `<option value="${q.id}">${e(q.kuerzel)}: ${e(q.titel.slice(0, 70))}</option>`).join("")}</select></label><label class="fe">Seite<input class="feld" name="seite" maxlength="20" placeholder="z. B. 31 oder 31 f."></label><label class="x"><input type="checkbox" name="vgl"><span>Mit eigenen Worten wiedergegeben (vgl.)</span></label>`, "Einfügen");
  const q = f && a.quellen.find((x) => x.id === f.get("q")); if (q) setzeEin(belegText(q, String(f!.get("seite") ?? ""), !!f!.get("vgl")));
}
async function bildFenster(): Promise<void> {
  if (!a.bilder.length) { go("bilder"); return; }
  const f = await fenster("Bild einfügen", `<label class="fe">Bild<select name="b">${a.bilder.map((b) => `<option>${e(b.titel)}</option>`).join("")}</select></label>`, "Einfügen"); if (f) setzeEin(`[Bild: ${f.get("b")}]`, true);
}
async function liesBild(datei: File): Promise<void> {
  try {
    const { data, w, h } = await ladeBild(datei);
    let titel = datei.name.replace(/\.\w+$/, "").replace(/[[\]_]/g, " ").trim() || "Bild", n = 2; const roh = titel; while (a.bilder.some((b) => b.titel === titel)) titel = `${roh} ${n++}`;
    a.bilder.push({ id: neueId(), titel, quelle: "", data, w, h }); geaendert(); male(); toast("Bild ist da. Trag noch Titel und Herkunft ein.");
  } catch { toast("Dieses Bild konnte ich nicht lesen. Nimm bitte JPG oder PNG.", null, true); }
}
async function ersetzeAlles(neu: Arbeit, grund: string): Promise<void> { if (a.kapitel.some((k) => k.text) || a.quellen.length) await fassung(grund); const f = a.freigaben; a = neu; a.freigaben = f; dabei = ""; geaendert(); void post?.abgleich(); }
function kapUmfang(id: string): Kapitel[] { if (!id) return a.kapitel; const i = a.kapitel.findIndex((k) => k.id === id), o = [a.kapitel[i]]; for (let j = i + 1; j < a.kapitel.length && a.kapitel[j].ebene > a.kapitel[i].ebene; j++) o.push(a.kapitel[j]); return o; }
const zeit = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`, uhrText = (): string => zeit(z.uhr ? Math.floor((Date.now() - z.uhr) / 1000) : 0);
/** Kapitel darf höchstens eine Ebene tiefer liegen als das davor */
function ordne(): void { let v = 0; for (const k of a.kapitel) { k.ebene = Math.min(k.ebene, v + 1) as 1 | 2 | 3; v = k.ebene; } }

/* ---------- Bedienung ---------- */
const TU: Record<string, (id: string, b: HTMLElement) => unknown> = {
  einsortieren: async () => { const v = ablegen(a, z.dokus), vorher = structuredClone(a); await fassung("vor dem Einsortieren von Dateien"); a = v.a; ordne(); z.dokus = []; geaendert(); z.bericht = { liste: v.bericht, vorher, at: a.at }; male(); papier(); if (!mobil) rolleZu(); scrollTo(0, 0); toast("Einsortiert."); },
  einzurueck: () => { const f = a.freigaben; a = z.bericht!.vorher; a.freigaben = f; z.bericht = null; geaendert(); male(); papier(); toast("Zurückgenommen."); }, dokusweg: () => { z.dokus = []; male(); papier(); }, dokuweg: (id) => { z.dokus = z.dokus.filter((d) => d.id !== id); male(); papier(); },
  unterlageweg: async (id) => { const u = a.unterlagen.find((x) => x.id === id)!; if (await frag("Unterlage löschen?", `„${u.name}“ wird aus der App entfernt. Deine Datei bleibt.`, "Löschen")) { a.unterlagen = a.unterlagen.filter((x) => x.id !== id); geaendert(false); male(); } },
  wo: (id) => { z.wo = id; male(); },
  startliste: () => { for (const [t] of START[z.wo]) if (!a.aufgaben.some((x) => x.text === t)) a.aufgaben.push({ id: neueId(), text: t, kapitel: "", datum: "", erledigt: false, von: "" }); geaendert(false); go("aufgaben"); },
  sichern: () => { a.gesichert = Date.now(); void schreibeWeg(); runter(JSON.stringify({ ...a, freigaben: [] }), dateiName(a, "studium.json"), "application/json"); male(); toast("Gesichert. Die Datei liegt bei deinen Downloads."); },
  word: () => { papier(); runter(schreibe(a, erg!.zahl) as BlobPart, dateiName(a, "docx"), "application/vnd.openxmlformats-officedocument.wordprocessingml.document"); toast("Word-Datei liegt bei deinen Downloads."); },
  pdf: () => { if (mobil) papierAuf(true); papier(); const t = document.title; document.title = dateiName(a, "pdf").replace(/\.pdf$/, ""); setTimeout(() => { print(); document.title = t; }, 150); },
  vorgabenja: () => { for (const v of z.vorgaben!.liste) Object.assign(a.info, v.setze); z.vorgaben = null; geaendert(); male(); toast("Vorgaben übernommen."); }, vorgabennein: () => { z.vorgaben = null; male(); },
  hoch: (id) => { const i = a.kapitel.findIndex((k) => k.id === id); a.kapitel.splice(i - 1, 0, ...a.kapitel.splice(i, 1)); ordne(); geaendert(); male(); }, runter: (id) => { const i = a.kapitel.findIndex((k) => k.id === id); a.kapitel.splice(i + 1, 0, ...a.kapitel.splice(i, 1)); ordne(); geaendert(); male(); },
  ein: (id) => { a.kapitel.find((k) => k.id === id)!.ebene++; ordne(); geaendert(); male(); }, aus: (id) => { a.kapitel.find((k) => k.id === id)!.ebene--; ordne(); geaendert(); male(); },
  kapneu: (id) => { const i = a.kapitel.findIndex((k) => k.id === id), n: Kapitel = { id: neueId(), ebene: a.kapitel[i].ebene, titel: "Neues Kapitel", text: "", seiten: 2, fertig: false }; a.kapitel.splice(i + 1, 0, n); geaendert(); male(); const x = document.querySelector<HTMLInputElement>(`[data-f="kapitel:${n.id}.titel"]`)!; x.focus(); x.select(); },
  kapweg: async (id) => { const k = a.kapitel.find((x) => x.id === id)!; if (k.text.trim()) { if (!await frag(`„${k.titel}“ löschen?`, "Der Text bleibt unter „Frühere Fassungen“ erhalten.", "Löschen")) return; await fassung(`vor dem Löschen von „${k.titel}“`); } a.kapitel = a.kapitel.filter((x) => x.id !== id); ordne(); geaendert(); male(); },
  zubereich: (id) => el(`bereich-${id}`).scrollIntoView({ block: "start", behavior: "smooth" }),
  meine: (id) => { z.meine = !!id; male(); }, quelle: (id) => go(id ? `literatur/${id}` : "literatur"),
  ftyp: (id) => { z.filter.typ = id as Filter["typ"]; void sucheJetzt(); }, fab: (id) => { z.filter.ab = z.filter.ab === id ? "" : id; void sucheJetzt(); }, fkurz: () => { z.filter.kurz = !z.filter.kurz; void sucheJetzt(); }, vorschlagsuche: (id) => { z.such = id; void sucheJetzt(); },
  ablegen: (id) => { const q = legeAb(z.funde![Number(id)]); geaendert(false); const y = scrollY; male(); scrollTo(0, y); toast(`Abgelegt als „${q.kuerzel}“.`, ["Ansehen", () => go(`literatur/${q.id}`)]); },
  vonhand: async () => { const f = await fenster("Quelle eintragen", `<label class="fe">Titel<input class="feld" name="titel" required></label><label class="fe">Autoren, je Zeile „Nachname, Vorname“<textarea name="autoren"></textarea></label><label class="fe">Jahr<input class="feld" name="jahr" inputmode="numeric" maxlength="4" pattern="\\d{4}"></label><label class="fe">Art<select name="typ"><option value="buch">Buch</option><option value="artikel">Fachartikel</option><option value="beitrag">Beitrag in einem Buch</option><option value="web">Internetseite</option></select></label>`, "Eintragen"); if (!f || !String(f.get("titel")).trim()) return; const q = legeAb({ ...leereQuelle(), titel: String(f.get("titel")).trim(), autoren: String(f.get("autoren")).split("\n").map((x) => x.trim()).filter(Boolean), jahr: String(f.get("jahr")).trim(), typ: f.get("typ") as Quelle["typ"], ...(f.get("typ") === "web" ? { abruf: heute() } : {}) }); geaendert(false); go(`literatur/${q.id}`); },
  quelleweg: async (id) => { const q = a.quellen.find((x) => x.id === id)!, n = !belegFehler(a).unbenutzt.includes(q.kuerzel); if (!await frag("Quelle löschen?", n ? `„${q.kuerzel}“ wird im Text zitiert. Die Belege bleiben stehen und werden als offen markiert.` : `„${q.kuerzel}“ mit allen Notizen und Stellen wird gelöscht.`, "Löschen")) return; a.quellen = a.quellen.filter((x) => x.id !== id); geaendert(); go("literatur"); },
  stelleweg: (id) => { const [q, s] = id.split("/"), x = a.quellen.find((y) => y.id === q)!; x.stellen = x.stellen.filter((y) => y.id !== s); geaendert(false); male(); },
  stelleein: async (id) => { const [qi, si] = id.split("/"), q = a.quellen.find((y) => y.id === qi)!, s = q.stellen.find((y) => y.id === si)!; const f = await fenster("In den Text übernehmen", `<label class="fe">Kapitel<select name="k">${kapitelWahl(a.zuletzt)}</select></label><p class="k">Kommt als wörtliches Zitat mit Beleg ans Ende des Kapitels. Prüfe, ob es Wort für Wort stimmt.</p>`, "Übernehmen"); const k = f && a.kapitel.find((x) => x.id === f.get("k")); if (!k) return; k.text += `${k.text && !k.text.endsWith("\n") ? "\n" : ""}„${s.text.replace(/\s*\n\s*/g, " ")}“ ${belegText(q, s.seite)}`; k.fertig = false; geaendert(); go(`schreiben/${k.id}`); },
  weg: (id) => { if (a.methode.weg !== id) { a.methode.weg = id as Arbeit["methode"]["weg"]; a.methode.haken = []; } geaendert(false); male(); },
  beleg: () => belegFenster(), bildein: () => bildFenster(), satz: (id) => { setzeEin(id); },
  vorlesen: (id, b) => { const s = window.speechSynthesis; if (!s) { toast("Dein Browser kann nicht vorlesen."); return; } if (s.speaking) { s.cancel(); b.textContent = "Vorlesen"; return; } const l = absaetze(a.kapitel.find((k) => k.id === id)!.text.replace(/\[[^\]\n]*\]/g, "")); l.forEach((t, i) => { const u = new SpeechSynthesisUtterance(t); u.lang = "de-DE"; if (i === l.length - 1) u.onend = () => { b.textContent = "Vorlesen"; }; s.speak(u); }); if (l.length) b.textContent = "Stopp"; },
  ersetze: (id, b) => { const k = a.kapitel.find((x) => x.id === id)!; k.text = k.text.replace(b.dataset.alt!, () => b.dataset.neu!); geaendert(); const y = scrollY; male(); scrollTo(0, y); },
  anders: (id, b) => { const k = a.kapitel.find((x) => x.id === id)!, t = el<HTMLTextAreaElement>("text"), v = Number(b.dataset.von), alt = b.dataset.alt!; if (t.value.slice(v, v + alt.length) !== alt) { el("anders").innerHTML = anders(k); return; } t.focus({ preventScroll: true }); t.setSelectionRange(v, v + alt.length); if (!document.execCommand("insertText", false, b.dataset.neu!)) t.setRangeText(b.dataset.neu!, v, v + alt.length, "end"); t.dispatchEvent(new Event("input", { bubbles: true })); el("anders").innerHTML = anders(k); },
  kiaufgabe: (id) => { const f = kiPruefung(a).funde[Number(id)], text = `In eigenen Worten neu schreiben: „${f.text.slice(0, 90)}…“`; if (!a.aufgaben.some((x) => x.text === text)) a.aufgaben.push({ id: neueId(), text, kapitel: f.kapitel, datum: "", erledigt: false, von: "" }); geaendert(false); toast("Als Aufgabe gemerkt.", ["Ansehen", () => go("aufgaben")]); },
  zeige: async (id, b) => { const alt = b.dataset.alt!; if (ort !== "schreiben" || aktuell().id !== id) { location.hash = `schreiben/${id}`; await new Promise((r) => setTimeout(r, 60)); } const t = el<HTMLTextAreaElement>("text"), i = t.value.indexOf(alt); if (i < 0) return; t.focus(); t.setSelectionRange(i, i + alt.length); const zeile = t.value.slice(0, i).length / Math.max(1, t.value.length); scrollTo(0, t.getBoundingClientRect().top + scrollY + zeile * t.offsetHeight - innerHeight / 3); },
  vja: (id) => { const b = a.beitraege.find((x) => x.id === id)!, k = a.kapitel.find((x) => x.id === b.kapitel)!, vorher = k.text; if (b.art === "vorschlag") { const n = uebernimm(k.text, b.alt, b.neu); if (n === null) { male(); return; } k.text = n; } b.stand = "ja"; geaendert(); papier(); male(); if (b.art === "vorschlag") toast("Übernommen.", ["Rückgängig", () => { k.text = vorher; b.stand = "offen"; geaendert(); male(); }]); },
  vnein: (id) => { const b = a.beitraege.find((x) => x.id === id)!; b.stand = "nein"; geaendert(); male(); toast("Abgelehnt.", ["Rückgängig", () => { b.stand = "offen"; geaendert(); male(); }]); },
  vaufgabe: (id) => { const b = a.beitraege.find((x) => x.id === id)!; b.stand = "ja"; a.aufgaben.push({ id: neueId(), text: b.neu, kapitel: b.kapitel, datum: "", erledigt: false, von: b.name }); geaendert(); male(); },
  gedankeweg: (id) => { a.gedanken = a.gedanken.filter((g) => g.id !== id); geaendert(false); male(); }, aufgabeweg: (id) => { a.aufgaben = a.aufgaben.filter((g) => g.id !== id); geaendert(false); male(); }, terminweg: (id) => { a.termine = a.termine.filter((g) => g.id !== id); geaendert(false); male(); }, modulweg: async (id) => { const m = a.module.find((x) => x.id === id)!; if (await frag("Modul löschen?", `„${m.name}“ wird entfernt.`, "Löschen")) { a.module = a.module.filter((g) => g.id !== id); geaendert(false); male(); papier(); } },
  bildweg: async (id) => { const b = a.bilder.find((x) => x.id === id)!; if (!await frag("Bild löschen?", `„${b.titel}“ wird gelöscht, auch aus dem Text.`, "Löschen")) return; a.bilder = a.bilder.filter((x) => x.id !== id); for (const k of a.kapitel) k.text = k.text.split("\n").filter((y) => y.trim() !== `[Bild: ${b.titel}]`).join("\n"); geaendert(); male(); },
  viele: () => { let n = 0; for (const y of el<HTMLTextAreaElement>("viele").value.split("\n")) { const [name, p, note = ""] = y.split(/[;\t]/).map((s) => s.trim()); if (name) { modul(name, p ?? "", note); n++; } } if (n) { geaendert(false); male(); papier(); toast(n === 1 ? "Ein Modul eingefügt." : `${n} Module eingefügt.`); } },
  ics: () => { runter(kalender(a, new Date(), z.taeglich), "Mein Studium.ics", "text/calendar"); toast("Öffne die Datei auf deinem Handy, dann fragt es nach dem Kalender."); },
  stufe: (id) => { z.stufe = Number(id); z.frageNr = 0; male(); }, frage: (id) => { const n = fragen(a).filter((f) => f.stufe === z.stufe).length; z.frageNr = (Math.min(z.frageNr, n - 1) + Number(id) + n) % n; const y = scrollY; male(); scrollTo(0, y); }, uhr: () => { if (z.uhr) { toast(`Gesprochen: ${uhrText()} Minuten.`); z.uhr = 0; } else z.uhr = Date.now(); male(); },
  linkteilen: async (id) => { const f = a.freigaben.find((x) => x.room === id)!, url = linkVon(f); try { if (typeof navigator.share === "function") await navigator.share({ title: a.info.titel || a.info.art, url }); else { await navigator.clipboard.writeText(url); toast("Link kopiert."); } } catch (x) { if ((x as Error).name !== "AbortError") await fenster("Link kopieren", `<input class="feld" readonly value="${e(url)}">`, "Fertig", (d) => setTimeout(() => d.querySelector("input")!.select(), 50)); } },
  linkweg: async (id, b) => { (b as HTMLButtonElement).disabled = true; const f = a.freigaben.find((x) => x.room === id)!; if (await beende(f)) { a.freigaben = a.freigaben.filter((x) => x.room !== id); await schreibeWeg(); void post?.abgleich(); male(); toast("Der Link gilt nicht mehr."); } else { (b as HTMLButtonElement).disabled = false; toast("Der Link ist noch aktiv, weil der Server nicht antwortet. Versuch es gleich noch einmal.", null, true); } },
  fassung: async () => { await fassung("von Hand"); z.fassungen = await fassungen(); male(); }, zurueck: async (id) => { const f = z.fassungen?.find((x) => String(x.at) === id), n = f && pruefeDatei(f.a); if (n && await frag("Diese Fassung zurückholen?", "Dein jetziger Stand wird vorher als eigene Fassung abgelegt.", "Zurückholen")) { await ersetzeAlles(n, "vor dem Zurückholen"); go("start"); toast("Zurückgeholt."); } },
  einbauen: async () => { const e1 = einbauen; if (!e1) return; einbauen = null; await e1.prompt(); const { outcome } = await e1.userChoice; male(); if (outcome === "accepted") toast("Wird eingerichtet."); },
  adresse: async () => { const url = "https://www.shop-bkb.de/cad/studium.html"; try { if (typeof navigator.share === "function") await navigator.share({ title: "Mein Studium", url }); else { await navigator.clipboard.writeText(url); toast("Adresse kopiert."); } } catch { /* abgebrochen */ } },
  verbinden: () => void verbinde(),
  kontoneu: () => void anmelden(),
  trennen: async () => { if (!await frag("Dieses Gerät trennen?", "Die Arbeit bleibt hier und im Konto liegen. Änderungen von hier kommen aber nicht mehr auf deine anderen Geräte.", "Trennen")) return; await konto?.jetzt(); konto?.stop(); konto = null; merk = null; await merke("konto", null); kontoZeichen(null); male(); toast("Getrennt."); },
  kontoweg: async () => { if (!konto || !await frag("Aus dem Konto löschen?", "Die Arbeit verschwindet aus deinem Konto. Auf deinen Geräten bleibt sie, bis du sie dort löschst. Abgeglichen wird dann nichts mehr.", "Aus dem Konto löschen")) return; const k = konto; k.stop(); try { await loescheImKonto(k.wem); } catch { toast("Das Konto ist gerade nicht erreichbar. Es wurde nichts gelöscht.", null, true); konto = null; await starteKonto(); return; } konto = null; merk = null; await merke("konto", null); kontoZeichen(null); male(); toast("Aus dem Konto gelöscht."); },
  allesweg: async () => { if (!await frag("Wirklich alles löschen?", (konto ? "Im Konto bleibt deine Arbeit liegen. " : "") + "Arbeit, Quellen, Noten und alle Fassungen auf diesem Gerät werden gelöscht, deine Links beendet. Das lässt sich nicht rückgängig machen.", "Alles löschen")) return; for (const f of a.freigaben) if (!await beende(f)) { toast("Ein Link lässt sich gerade nicht beenden. Prüfe deine Verbindung und versuch es noch einmal.", null, true); return; } clearTimeout(sp); post?.stop(); post = null; konto?.stop(); weg = true; indexedDB.deleteDatabase("bkb-studium"); location.hash = ""; location.reload(); },
};
let weg = false;
function modul(name: string, p: string, note: string): void { const n = Number(note.replace(",", ".")), ok = n >= 1 && n <= 5; a.module.push({ id: neueId(), name: name.slice(0, 200), ects: Math.min(60, Math.max(0, Number(p.replace(",", ".")) || 0)), note: ok ? note.slice(0, 5) : "", zaehlt: true, bestanden: ok && n <= 4 }); }
let suchNr = 0;
async function sucheJetzt(): Promise<void> {
  if (!z.such.trim()) { male(); return; }
  const nr = ++suchNr; z.laedt = true; z.fehler = ""; male();
  try { const f = await suche(z.such.trim(), z.filter); if (nr !== suchNr) return; z.funde = f; } catch (x) { if (nr !== suchNr) return; z.funde = null; z.fehler = (x as Error).message === "zu oft" ? "Gerade wurde zu oft gesucht. Warte bitte eine Minute." : "Die Suche antwortet nicht. Prüfe deine Internetverbindung und versuch es noch einmal."; }
  z.laedt = false; if (ort === "literatur" && !z.meine && !z.quelle) male();
}

document.addEventListener("click", (ev) => {
  const b = (ev.target as Element).closest?.<HTMLElement>("button"); if (!b || document.body.classList.contains("gast")) return;
  if (b.dataset.go !== undefined) go(b.dataset.go); else if (b.dataset.tu && TU[b.dataset.tu]) void TU[b.dataset.tu](b.dataset.id ?? "", b);
});
document.addEventListener("selectionchange", () => { const t = document.activeElement; if (t?.id !== "text" || !document.getElementById("anders")) return; clearTimeout(au); au = window.setTimeout(() => { if (document.getElementById("anders")) el("anders").innerHTML = anders(aktuell()); }, 400); });
let hu = 0, au = 0;
document.addEventListener("input", (ev) => {
  const t = ev.target as HTMLInputElement; if (document.body.classList.contains("gast")) return;
  if (t.id === "text") { const k = aktuell(); k.text = t.value; a.zuletzt = k.id; geaendert(); wachse(); el("zaehler").textContent = zaehler(k); clearTimeout(hu); hu = window.setTimeout(() => { if (document.getElementById("hinweise") && aktuell() === k) { el("hinweise").innerHTML = hinweise(k); el("faden-k").innerHTML = fadenKarte(k); el("anders").innerHTML = anders(k); el("beitraege").innerHTML = beitraege(k); } }, 900); return; }
  if (t.id === "such") { z.such = t.value; return; }
  if (t.id === "qs") { z.quellenSuche = t.value; const p = t.selectionStart; male(); const n = el<HTMLInputElement>("qs"); n.focus(); n.setSelectionRange(p, p); return; }
  if (t.id === "antwort") { const id = t.dataset.id!; (a.antworten[id] ??= { text: "", punkte: [] }).text = t.value; geaendert(false); return; }
  if (t.id === "autoren") { const q = a.quellen.find((x) => x.id === z.quelle)!; q.autoren = t.value.split("\n").map((x) => x.trim()).filter(Boolean); geaendert(); el("qe").innerHTML = kursiv(eintrag(q, a.info.stil)); return; }
  if (t.id === "l-fuer") z.link.fuer = t.value;
  const f = t.dataset.f; if (!f || t.dataset.zahl || /^bilder:.*titel$/.test(f)) return;
  const [o, k] = halter(f); o[k] = t.value; geaendert();
  if (f.startsWith("frage.")) el("frage-hilfe").innerHTML = frageHilfe();
  if (f.startsWith("quellen:") && document.getElementById("qe")) el("qe").innerHTML = kursiv(eintrag(o as unknown as Quelle, a.info.stil));
});
document.addEventListener("change", (ev) => {
  const t = ev.target as HTMLInputElement; if (document.body.classList.contains("gast")) return;
  if (t.id === "d-alle" || t.id === "d-ordner") { const l = [...(t.files ?? [])]; t.value = ""; void nimmAlle(l); return; }
  if (t.dataset.art || t.dataset.doku) { const d = z.dokus.find((x) => x.id === (t.dataset.art || t.dataset.doku))!; if (t.dataset.art) { stelleUm(d, t.value as Art); if (d.art !== "arbeit") d.gliederung = false; } else if (t.dataset.kap) d.wahl[t.dataset.kap] = t.value; else d.zu = t.value; el("dokus").innerHTML = dokus(); papier(); return; }
  const d = t.files?.[0]; if (d) { t.value = ""; void datei(t.id, d); return; }
  if (t.id === "kwahl") { go(`schreiben/${t.value}`); return; }
  if (t.id === "l-was") z.link.was = t.value; if (t.id === "l-tage") z.link.tage = Number(t.value); if (t.name === "recht") z.link.recht = t.value as Recht; if (t.id === "taeglich") z.taeglich = t.value;
  const f = t.dataset.f;
  if (f && t.dataset.zahl) { const [min, max] = t.dataset.zahl.split(",").map(Number), n = Number(t.value.replace(",", ".")), [o, k] = halter(f); if (t.value.trim() && Number.isFinite(n)) o[k] = Math.min(max, Math.max(min, /seiten|ectsZiel/.test(k) ? Math.round(n) : n)); t.value = wert(f); geaendert(); if (/^kapitel/.test(f)) el("gl-summe").textContent = glSumme(a.kapitel.reduce((s, x) => s + x.seiten, 0)); }
  else if (f && /^bilder:.*titel$/.test(f)) { const b = halter(f)[0] as unknown as Arbeit["bilder"][number], alt = b.titel, neu = t.value.replace(/[[\]\n]/g, " ").trim(); if (!neu || a.bilder.some((x) => x !== b && x.titel === neu)) { t.value = alt; toast(neu ? "Diesen Titel gibt es schon." : "Das Bild braucht einen Titel."); return; } b.titel = neu; for (const k of a.kapitel) k.text = k.text.split("\n").map((y) => (y.trim() === `[Bild: ${alt}]` ? `[Bild: ${neu}]` : y)).join("\n"); t.value = neu; geaendert(); }
  else if (f && /\.note$/.test(f)) { const m = halter(f)[0] as unknown as Arbeit["module"][number], n = Number(t.value.replace(",", ".")); if (t.value.trim() && !(n >= 1 && n <= 5)) { m.note = ""; toast("Noten gehen von 1,0 bis 5,0."); } else if (t.value.trim()) m.bestanden = n <= 4; geaendert(false); }
  else if (f && /^quellen:.*\.(jahr|typ)$/.test(f)) male();
  if (t.dataset.neu) { male(); papier(); }
  const h = t.dataset.h, i = Number(t.dataset.i), um = (l: number[]) => (t.checked ? [...new Set([...l, i])] : l.filter((x) => x !== i)); if (!h) return;
  if (h === "ohne") { const d = z.dokus.find((x) => x.id === t.dataset.id)!, k = t.dataset.k!; d.ohne = t.checked ? d.ohne.filter((x) => x !== k) : [...d.ohne, k]; papier(); return; }
  if (h === "gliederung") { for (const d of z.dokus) d.gliederung = d.id === t.dataset.id && t.checked; el("dokus").innerHTML = dokus(); papier(); return; }
  if (h === "mhaken") a.methode.haken = um(a.methode.haken); else if (h === "ahaken") a.abgabeHaken = um(a.abgabeHaken); else if (h === "lcode") z.link.code = t.checked;
  else if (h === "fertig") { const k = aktuell(); k.fertig = t.checked; if (t.checked) { void fassung(`${kapName(k.id)} fertig`); toast("Stark. Eine Fassung ist abgelegt."); } nav(); }
  else if (h === "punkt") { const id = el("antwort").dataset.id!, w = (a.antworten[id] ??= { text: "", punkte: [] }); w.punkte = um(w.punkte); }
  else if (h === "aufgabe") { a.aufgaben.find((x) => x.id === t.dataset.id)!.erledigt = t.checked; geaendert(false); male(); return; }
  else if (h === "anonym") { const u = a.unterlagen.find((x) => x.id === t.dataset.id)!; if (t.checked) u.anonym = true; else delete u.anonym; }
  else if (h === "gelesen") a.quellen.find((x) => x.id === t.dataset.id)!.gelesen = t.checked;
  else if (h === "bestanden" || h === "zaehlt") { a.module.find((x) => x.id === t.dataset.id)![h] = t.checked; geaendert(false); male(); papier(); return; }
  geaendert(h === "ahaken" || h === "fertig");
});
document.addEventListener("submit", (ev) => {
  const f = ev.target as HTMLFormElement; if (f.method === "dialog" || document.body.classList.contains("gast")) return; ev.preventDefault();
  const d = new FormData(f), s = (k: string) => String(d.get(k) ?? "").trim();
  if (f.classList.contains("f-gedanke")) { if (!s("text")) return; a.gedanken.unshift({ id: neueId(), text: s("text"), kapitel: s("kapitel") }); geaendert(false); male(); toast("Abgelegt."); }
  else if (f.id === "f-aufgabe") { if (!s("text")) return; a.aufgaben.push({ id: neueId(), text: s("text"), datum: s("datum"), kapitel: s("kapitel"), erledigt: false, von: "" }); geaendert(false); male(); }
  else if (f.id === "f-termin") { a.termine.push({ id: neueId(), titel: s("titel"), datum: s("datum"), uhr: s("uhr") }); geaendert(false); male(); }
  else if (f.id === "f-modul") { modul(s("name"), s("ects"), s("note")); geaendert(false); male(); papier(); }
  else if (f.id === "f-suche") void sucheJetzt();
  else if (f.id === "f-stelle") { const q = a.quellen.find((x) => x.id === z.quelle)!; q.stellen.push({ id: neueId(), text: s("text"), seite: s("seite").replace(/^S\.\s*/, "") }); geaendert(false); male(); }
  else if (f.id === "f-link") void (async () => {
    const l = z.link, k = kapUmfang(l.was); if (!k.some((x) => x.text.trim())) { toast("In diesem Teil steht noch kein Text."); return; }
    z.linkLaeuft = true; male();
    try { const n = await erstelle(a, { umfang: k.map((x) => x.id), was: l.was ? `Nur ${kapName(l.was)}` : "Ganze Arbeit", recht: l.recht, tage: l.tage, code: l.code ? String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000)) : "", fuer: l.fuer.trim() }); a.freigaben.unshift(n); z.fertigLink = n.room; z.link.fuer = ""; await schreibeWeg(); void post?.abgleich(); } catch (x) { toast((x as Error).message === "zu groß" ? "Dieser Teil ist zu groß. Teile einzelne Kapitel." : "Der Server antwortet nicht. Versuch es gleich noch einmal.", null, true); }
    z.linkLaeuft = false; if (ort === "teilen") male();
  })();
});
for (const n of ["dragover", "drop"] as const) document.addEventListener(n, (ev) => {
  if (document.body.classList.contains("gast") || !ev.dataTransfer?.types.includes("Files")) return; ev.preventDefault();
  if (n === "drop") { const dt = ev.dataTransfer; if (ort !== "hochladen") go("hochladen"); void ausOrdnern(dt).then(nimmAlle); }
});
async function datei(art: string, d: File): Promise<void> {
  if (art === "d-bild") await liesBild(d);
  else if (art === "d-ris") { const l = ausRis(await d.text()), neu = l.filter((q) => !a.quellen.some((x) => (q.doi && x.doi === q.doi) || (x.titel === q.titel && x.jahr === q.jahr))); neu.forEach(legeAb); geaendert(false); male(); toast(l.length ? `${neu.length} Quellen übernommen${l.length > neu.length ? `, ${l.length - neu.length} gab es schon` : ""}.` : "In dieser Datei stehen keine Quellen im RIS-Format."); }
  else if (art === "d-leitfaden") { el("vorgaben").innerHTML = "<p>Wird gelesen …</p>"; try { const s = alsText(await liesPdf(await d.arrayBuffer(), 150)); z.vorgaben = { liste: erkenne(s), ki: kiStelle(s) }; } catch { z.vorgaben = null; toast("Diese PDF konnte ich nicht lesen.", null, true); } if (ort === "einrichten") el("vorgaben").innerHTML = vorgaben(); }
  else if (art === "d-offen") { let n: Arbeit | null = null; try { n = pruefeDatei(JSON.parse(await d.text())); } catch { /* keine Datei von hier */ } if (!n) { toast("Das ist keine Sicherung von Mein Studium.", null, true); return; } if ((a.kapitel.some((k) => k.text) || a.quellen.length || a.module.length) && !await frag("Sicherung öffnen?", "Sie ersetzt, was gerade auf diesem Gerät liegt. Dein jetziger Stand bleibt unter „Frühere Fassungen“.", "Öffnen")) return; await ersetzeAlles(n, "vor dem Öffnen einer Sicherung"); go("start"); toast("Geöffnet."); }
}

/* ---------- Seiten rechts: Breite, Größe, am Handy hereinziehen ---------- */
function papierBedienung(): void {
  const pa = el("pa"), zo = el<HTMLInputElement>("zo"), sei = el("sei"), breite = (w: number) => { w = Math.max(230, Math.min(innerWidth - 640, w)); document.body.style.setProperty("--w", `${w}px`); groesse(w - 66); zo.value = String(w - 66); }, groesse = (g: number) => sei.style.setProperty("--z", String(g));
  if (mobil) { zo.max = String(innerWidth - 34); const g = Math.min(165, innerWidth / 2 - 24); zo.value = String(g); groesse(g); pa.inert = true; }
  zo.addEventListener("input", () => { const g = Number(zo.value); if (!mobil && g + 66 > pa.offsetWidth) breite(g + 66); groesse(g); });
  const gr = el("gr"); gr.onpointerdown = (ev) => { gr.setPointerCapture(ev.pointerId); gr.onpointermove = (m) => breite(innerWidth - m.clientX); }; gr.onpointerup = gr.onpointercancel = () => { gr.onpointermove = null; };
  gr.onkeydown = (ev) => { const d = { ArrowLeft: 40, ArrowRight: -40 }[ev.key]; if (d) breite(pa.offsetWidth + d); };
  const la = el("la"); let x0 = 0, zog = false;
  la.onpointerdown = (ev) => { la.setPointerCapture(ev.pointerId); x0 = ev.clientX; zog = false; la.onpointermove = (m) => { if (Math.abs(m.clientX - x0) > 6) { if (!zog) papier(); zog = true; pa.classList.add("zieh"); pa.style.setProperty("--x", `${Math.max(0, m.clientX)}px`); } }; };
  la.onpointerup = la.onpointercancel = (ev) => { la.onpointermove = null; pa.classList.remove("zieh"); if (zog) { papierAuf(x0 - ev.clientX > 70); setTimeout(() => { zog = false; }, 50); } };
  la.onclick = () => { if (!zog) papierAuf(true); }; el("zu").onclick = () => papierAuf(false);
}

/** Hört auf die eigenen Links: Vorschläge herein, neuer Stand hinaus */
function starteTeilen(): void {
  post = new Postfach(() => a, async (b) => { if (weg) return; a.beitraege.push(...b); a.at = Date.now(); await sichere(a); konto?.bald(); toast(b.length === 1 ? `${b[0].art === "vorschlag" ? "Neuer Vorschlag" : "Neuer Hinweis"} von ${b[0].name}.` : `${b.length} neue Beiträge über deinen Link.`, ["Ansehen", () => go(`schreiben/${b[0].kapitel}`)]); nav(); seitenBald(); if (ort === "start" || ort === "teilen") male(); else if (ort === "schreiben") el("beitraege").innerHTML = beitraege(aktuell()); }, (room) => { a.freigaben = a.freigaben.filter((f) => f.room !== room); geaendert(false); if (ort === "teilen") male(); });
  void post.abgleich();
}
async function starte(): Promise<void> {
  try { a = await lade(); } catch { el("m").innerHTML = "<h1>Hier lässt sich nichts speichern</h1><p>Dein Browser erlaubt dieser Seite keinen Speicher, zum Beispiel im privaten Fenster. Öffne sie bitte in einem normalen Fenster.</p>"; return; }
  if (!await einlass()) return;
  papierBedienung(); addEventListener("hashchange", () => { if (linkAus(location.hash)) location.reload(); else lese(); }); lese(); papier();
  onSave(async () => { if (weg) return; if (z.dokus.length || document.querySelector("dialog[open]")) throw new Error("Dateien oder ein Fenster noch offen"); clearTimeout(sp); sp = 0; await sichere(a); });
  addEventListener("pagehide", () => { if (sp && !weg) void schreibeWeg(); }); document.addEventListener("visibilitychange", () => { if (document.hidden && sp && !weg) void schreibeWeg(); });
  setInterval(() => { if (z.uhr && document.getElementById("uhr")) el("uhr").textContent = uhrText(); }, 500);
  void navigator.storage?.persist?.();
  // eine Fassung je Tag, an dem geschrieben wurde
  void fassungen().then((f) => { if (a.at && (!f[0] || (heute(new Date(f[0].at)) !== heute() && a.at > f[0].at))) return fassung("Tagesstand"); }).catch(() => {});
  starteTeilen();
  setInterval(() => void post?.abgleich(), 60_000);
  await starteKonto();
}

/* ---------- Konto: Anmelden, Freischalten, Abgleich zwischen PC und Handy ---------- */
let merk: Merk | null = null;
const ALTER = '<fieldset><legend>Dein Alter</legend><label class="x"><input type="radio" name="alter" value="18" required><span>Ich bin 18 oder älter</span></label><label class="x"><input type="radio" name="alter" value="eltern"><span>Ich bin unter 18, und meine Eltern sind einverstanden</span></label></fieldset><p class="k">Bist du unter 16, soll uns bitte ein Elternteil kurz an Info@Shop-BKB.de schreiben.</p>', REGELN = '<p class="k">Es gelten die <a href="https://www.shop-bkb.de/agb" target="_blank" rel="noopener">AGB</a>. Wie wir mit deinen Daten umgehen, steht im <a href="https://www.shop-bkb.de/datenschutz" target="_blank" rel="noopener">Datenschutz</a>.</p>';
const KS: Record<Zustand, [string, string]> = { aus: ["Abgleich aus", "nein"], da: ["Abgeglichen", ""], laeuft: ["Gleicht ab …", "wart"], wartet: ["Ohne Netz, folgt später", "wart"], anmelden: ["Bitte neu anmelden", "nein"], zugross: ["Zu groß fürs Konto", "nein"], alt: ["Bitte Seite neu laden", "nein"] };
function kontoZeichen(s: Zustand | null): void { const k = el("ks"); k.hidden = !kontoDa && !konto; const [t, c] = s ? KS[s] : ["PC und Handy verbinden", "wart"]; k.textContent = t; k.className = c; if (ort === "sichern" && document.getElementById("kk")) el("kk").outerHTML = kontoKarte(); }
function kontoKarte(): string {
  if (!konto) return kontoDa ? `<div class="c jetzt" id="kk"><h2>PC und Handy verbinden</h2><p>Deine Arbeit liegt dann auch in deinem Konto. Was du am PC schreibst, steht ein paar Sekunden später auf dem Handy, und umgekehrt.</p>${knopf("verbinden", "Verbinden", "", false)}</div>` : '<div id="kk"></div>';
  const s = konto.zustand, T: Record<Zustand, string> = { aus: "Dein Zugang ist gerade nicht freigeschaltet. Deine Arbeit bleibt auf diesem Gerät.", da: "Alles ist gleich. Änderungen kommen nach ein paar Sekunden auf deinen anderen Geräten an.", laeuft: "Deine letzten Änderungen werden gerade übertragen.", wartet: "Das Konto ist gerade nicht erreichbar. Du kannst weiterarbeiten, es wird von selbst nachgeholt.", anmelden: "Dieses Gerät ist nicht mehr mit deinem Konto angemeldet. Deine Arbeit bleibt hier und wird nach dem Anmelden abgeglichen.", zugross: "Deine Arbeit ist zu groß für das Konto. Sichere sie bitte als Datei.", alt: "Auf einem anderen Gerät läuft eine neuere Fassung der App. Lade diese Seite neu." };
  return `<div class="c" id="kk"><h2>PC und Handy</h2><p>${T[s]}</p><p class="k">Auf dem anderen Gerät öffnest du dieselbe Seite und meldest dich mit demselben Konto an.</p><div class="bs">${s === "anmelden" ? knopf("kontoneu", "Neu anmelden", "", false) : ""}${knopf("trennen", "Dieses Gerät trennen")}${knopf("kontoweg", "Aus dem Konto löschen")}</div></div>`;
}
/** Vor dem ersten Mal: Konto, Anfrage, Freischaltung. true = es kann losgehen. Wer hier schon etwas liegen hat, kommt immer daran. */
async function einlass(): Promise<boolean> {
  merk = await Konto.lade(); if (merk || !imShop()) { kontoDa = !!merk; return true; }
  el("m").innerHTML = "<p>Einen Moment …</p>"; const q = await zugang(), da = hatInhalt(a); if (q.stand === "da") { kontoDa = true; return true; } if (q.stand === "weg") return true;
  return new Promise((ok) => {
    document.body.classList.add("gast");
    const male1 = (s: string) => {
      const rest = da ? `<div class="c"><h2>Hier liegt schon eine Arbeit</h2><p>Sie bleibt auf diesem Gerät. Du kannst daran weiterarbeiten und sie später ins Konto übernehmen.</p><button type="button" class="b w" id="weiter">Hier weiterarbeiten</button></div>` : "";
      el("m").innerHTML = (s === "anmelden" ? `<h1>Mein Studium</h1><p class="why">Begleitet dich durch dein Studium und deine Abschlussarbeit, am PC und am Handy.</p><div class="c"><h2>So kommst du hinein</h2><ol><li>Mit deinem Kundenkonto anmelden oder ein neues anlegen, kostenlos.</li><li>Sagen, ob du zur Schule gehst oder studierst.</li><li>Wir schalten dich frei, dann geht es los.</li></ol><button type="button" class="b" id="an">Anmelden oder Konto anlegen</button></div>`
        : s === "neu" ? `<h1>Zugang anfragen</h1><form class="c" id="fz"><fieldset><legend>Ich bin</legend><label class="x"><input type="radio" name="rolle" value="student" required checked><span>Student oder Studentin</span></label><label class="x"><input type="radio" name="rolle" value="schueler"><span>Schüler oder Schülerin</span></label></fieldset><label class="fe">Dein Name<input class="feld" name="name" required maxlength="80" autocomplete="name"></label><label class="fe">Hochschule oder Schule<input class="feld" name="schule" maxlength="120"></label>${ALTER}<p class="k">Gespeichert werden diese Angaben in deinem Kundenkonto. Deine Arbeit kommt erst ins Konto, wenn du PC und Handy verbindest.</p>${REGELN}<p class="fehler" id="ff" role="alert" hidden></p><button class="b">Zugang anfragen</button></form>`
        : s === "wartet" ? `<h1>Deine Anfrage ist da</h1><div class="c"><p>Wir schalten dich frei. Danach öffnest du diese Seite einfach noch einmal.</p><button type="button" class="b" id="nach">Noch einmal nachsehen</button></div>`
        : `<h1>Dein Zugang ist nicht freigeschaltet</h1><div class="c"><p>Deine Arbeit bleibt nach dem Ausschalten noch 30 Tage in deinem Konto. So lange kannst du sie hierher holen oder löschen. Schreib uns, wenn das ein Versehen ist: Info@Shop-BKB.de</p><div class="bs"><button type="button" class="b" id="holen">Arbeit auf dieses Gerät holen</button><button type="button" class="b w" id="kweg">Aus dem Konto löschen</button></div></div>`) + rest + fuss();
      const an = (id: string, f: () => void) => { const b = document.getElementById(id); if (b) b.onclick = f; }; const los = () => { document.body.classList.remove("gast"); ok(true); };
      an("an", () => void anmelden()); an("weiter", los);
      an("holen", () => void Konto.verbinde(q.ich, a, true).then(async ({ a: dort }) => { if (!dort) { toast("In deinem Konto liegt keine Arbeit mehr."); return; } if (hatInhalt(a)) await fassung("vor dem Holen aus dem Konto"); await uebernimmGanz(dort, q.ich); los(); toast("Deine Arbeit liegt jetzt auf diesem Gerät."); }).catch(() => toast("Das hat nicht geklappt. Versuch es gleich noch einmal.", null, true)));
      an("kweg", () => void frag("Aus dem Konto löschen?", "Die Arbeit verschwindet aus deinem Konto. Auf deinen Geräten bleibt sie, bis du sie dort löschst.", "Löschen").then(async (j) => { if (j) { await loescheImKonto(q.ich); toast("Aus dem Konto gelöscht."); } }).catch(() => toast("Das hat nicht geklappt. Es wurde nichts gelöscht.", null, true))); an("nach", () => void zugang().then((x) => { if (x.stand === "da") { kontoDa = true; los(); } else { male1(x.stand === "weg" ? s : x.stand); toast(x.stand === "weg" ? "Das Konto ist gerade nicht erreichbar." : "Noch nicht freigeschaltet."); } }));
      const f = document.getElementById("fz") as HTMLFormElement | null; if (f) f.onsubmit = (ev) => { ev.preventDefault(); const d = new FormData(f), t = (k: string) => String(d.get(k) ?? "").trim(), b = f.querySelector<HTMLButtonElement>("button")!; b.disabled = true; void anfragen({ rolle: t("rolle"), name: t("name"), schule: t("schule"), alter: t("alter") }).then((x) => { if (x === "da") { kontoDa = true; los(); } else male1(x); }, () => { b.disabled = false; el("ff").hidden = false; el("ff").textContent = "Das hat nicht geklappt. Prüfe deine Verbindung und versuch es noch einmal."; }); };
    };
    male1(q.stand);
  });
}
/** Mit diesem Gerät ins Konto. Liegt auf beiden Seiten etwas, entscheidet der Mensch, und das andere bleibt als frühere Fassung. */
async function verbinde(): Promise<void> {
  const q = await zugang(); if (q.stand === "anmelden") { void anmelden(); return; } if (q.stand !== "da") { toast(q.stand === "weg" ? "Das Konto ist gerade nicht erreichbar. Versuch es gleich noch einmal." : "Dein Zugang ist noch nicht freigeschaltet.", null, true); return; }
  const ja = await fenster("PC und Handy verbinden", `<p>Ab jetzt speichern wir deine Arbeit in deinem Kundenkonto, damit du auf allen deinen Geräten weiterschreiben kannst. Dazu gehören Texte, Bilder, Quellen, Noten, Termine und der Text deiner Unterlagen. Sie liegt bei unserem Anbieter Wix, nicht Ende zu Ende verschlüsselt. Wir sehen sie nur an, wenn du uns um Hilfe bittest oder es für den Betrieb der App nötig ist. Du kannst sie jederzeit aus dem Konto löschen.</p><p>Interviews und anderes Material bleiben auf diesem Gerät, Links zum Teilen auch.</p>${q.alter ? "" : ALTER}${REGELN}`, "Verbinden"); if (!ja) return;
  try {
    if (!q.alter) await zusagen(q.ich, String(ja.get("alter")));
    const { merk: m, a: dort } = await Konto.verbinde(q.ich, a);
    if (dort && hatInhalt(dort)) {
      let neu = !hatInhalt(a); if (!neu) { const f = await fenster("Welche Arbeit soll gelten?", `<p>In deinem Konto liegt schon „${e(dort.info.titel || dort.info.art)}“, auf diesem Gerät „${e(a.info.titel || a.info.art)}“. Die andere bleibt unter „Frühere Fassungen“ erhalten, auch mit ihren Interviews. Nimmst du die aus dem Konto, können Links zum Teilen von diesem Gerät enden.</p><label class="x"><input type="radio" name="w" value="konto" checked><span>Die aus dem Konto</span></label><label class="x"><input type="radio" name="w" value="hier"><span>Die von diesem Gerät</span></label>`, "Übernehmen"); if (!f) return; neu = f.get("w") === "konto"; }
      if (neu) { if (hatInhalt(a)) await fassung("vor dem Verbinden mit dem Konto"); await uebernimmGanz(dort, q.ich); } else await neueFassung(dort, "aus dem Konto, vor dem Verbinden");
    }
    merk = m; await merke("konto", m); await merke("konto-zuletzt", q.ich); await starteKonto(); if (ort === "sichern") z.fassungen = await fassungen(); male(); papier(); toast(dort ? "Verbunden. Dieses Gerät hat jetzt denselben Stand wie dein Konto." : "Verbunden. Öffne diese Seite jetzt auch auf deinem anderen Gerät.");
  } catch { toast("Das Verbinden hat nicht geklappt. Hier ist nichts verloren, versuch es gleich noch einmal.", null, true); }
}
/**
 * Die Arbeit aus dem Konto wird die von diesem Gerät. Links und Interviews liegen nur hier: Sie bleiben, wenn es dieselbe Arbeit im selben Konto ist.
 * Sonst enden die Links, damit nie eine fremde Arbeit an alte Empfänger geht, und Interviews stehen in der früheren Fassung.
 */
async function uebernimmGanz(dort: Arbeit, wem: string): Promise<void> {
  const { freigaben, unterlagen, kapitel } = a, selbe = await gemerkt<string>("konto-zuletzt").catch(() => null) === wem && kapitel.some((k) => dort.kapitel.some((d) => d.id === k.id));
  if (!selbe) { post?.stop(); post = null; for (const f of freigaben) if (!await beende(f)) { starteTeilen(); throw new Error("Links"); } }
  a = dort; a.freigaben = selbe ? freigaben : []; if (selbe) a.unterlagen.push(...unterlagen.filter((u) => bleibtHier(u) && !a.unterlagen.some((x) => x.id === u.id))); a.at = Date.now(); dabei = ""; await sichere(a); if (!selbe) starteTeilen();
}
/** Auf einem anderen Gerät aus dem Konto gelöscht: Hier bleibt alles liegen, hochgeladen wird es erst nach neuem Verbinden. */
async function kontoGeloescht(): Promise<void> { konto = null; merk = null; await merke("konto", null); kontoZeichen(null); toast("Deine Arbeit wurde aus dem Konto gelöscht. Auf diesem Gerät bleibt sie, bis du sie hier löschst.", null, true); }
async function starteKonto(): Promise<void> {
  if (weg) return; if (!merk) { kontoZeichen(null); return; }
  kontoDa = true; konto = new Konto({ hole: () => a, nimm: nimmStand, frei: () => !weg && !tippt && !z.dokus.length && !document.querySelector("dialog[open]"), zeige: kontoZeichen, geloescht: () => void kontoGeloescht() }, merk); kontoZeichen("laeuft"); konto.start();
}
let tippt = false, malSpaeter = false;
document.addEventListener("compositionstart", () => { tippt = true; }); document.addEventListener("compositionend", () => { tippt = false; });
/** Was in einem offenen Textfeld jetzt stehen müsste, null = es gehört nicht zur Arbeit oder übernimmt erst beim Verlassen */
function feldWert(f: HTMLTextAreaElement | HTMLInputElement | HTMLSelectElement): string | null {
  if (!/^(textarea|text)$/.test(f.type)) return null;
  if (f.id === "text") return a.kapitel.some((k) => k.id === dabei) ? aktuell().text : null; if (f.id === "antwort") return a.antworten[f.dataset.id!]?.text ?? ""; if (f.id === "autoren") return a.quellen.find((q) => q.id === z.quelle)?.autoren.join("\n") ?? null;
  const p = f.dataset.f; return p && !f.dataset.zahl && !/^bilder:.*titel$|\.note$/.test(p) ? wert(p) : null;
}
/** Neuer Stand von einem anderen Gerät. Wer gerade schreibt, behält Zeiger und Feld. */
async function nimmStand(n: Arbeit): Promise<void> {
  a = n; ordne(); const x = document.activeElement as HTMLElement | null, feldOffen = !!x && el("m").contains(x) && /^(INPUT|TEXTAREA|SELECT)$/.test(x.tagName), t = document.getElementById("text") as HTMLTextAreaElement | null;
  if (z.bericht) z.bericht.at = 0; // „rückgängig“ würde sonst auch das vom anderen Gerät mitnehmen
  if (feldOffen && !/^(checkbox|radio)$/.test((x as HTMLInputElement).type)) {
    const f = x as HTMLTextAreaElement, neu = feldWert(f);
    if (neu !== null && f.value !== neu) { const alt = f.value, s = f.selectionStart, d = f.selectionEnd; f.value = neu; if (s !== null && d !== null) f.setSelectionRange(zeiger(alt, neu, s), zeiger(alt, neu, d)); if (f === t) wachse(); }
    if (t) el("zaehler").textContent = zaehler(aktuell()); nav(); malSpaeter = true;
  }
  else { const y = scrollY; male(); scrollTo(0, y); }
  seitenBald(); post?.bald(); await sichere(a);
}
let druck = false;
for (const n of ["pointerdown", "pointerup", "pointercancel"]) document.addEventListener(n, () => { druck = n === "pointerdown"; }, true);
/** Nachholen, sobald das Feld verlassen ist und niemand mehr auf einen Knopf drückt */
function holeNach(): void { setTimeout(() => { if (druck) { holeNach(); return; } const x = document.activeElement; if (!malSpaeter || weg || (x && el("m").contains(x) && /^(INPUT|TEXTAREA|SELECT)$/.test(x.tagName))) return; malSpaeter = false; const y = scrollY; male(); scrollTo(0, y); }, 200); }
document.addEventListener("focusout", () => { if (malSpaeter) holeNach(); });
/** Nur ein Fenster darf schreiben, sonst überschreiben sich zwei gegenseitig */
function alleinig(): void {
  const halte = (o: LockOptions) => navigator.locks.request("bkb-studium", o, (l) => { if (!l) { sperre(); return undefined; } void starte(); return new Promise<void>(() => {}); }).catch(() => { clearTimeout(sp); sp = 0; weg = true; post?.stop(); konto?.stop(); sperre(); });
  const sperre = () => { document.body.classList.add("gast"); el("m").innerHTML = '<h1>Schon in einem anderen Fenster offen</h1><p>Damit nichts überschrieben wird, geht es nur in einem Fenster auf einmal.</p><button type="button" class="b" id="hier">Hier weitermachen</button>'; el("hier").onclick = async () => { sessionStorage.setItem("bkb-studium-hier", "1"); location.reload(); }; };
  if (!navigator.locks) { void starte(); return; }
  const hier = sessionStorage.getItem("bkb-studium-hier"); sessionStorage.removeItem("bkb-studium-hier"); void halte(hier ? { steal: true } : { ifAvailable: true });
}
installPopupDrag();
const gast = linkAus(location.hash);
if (gast) { addEventListener("hashchange", () => location.reload()); starteHilfe(gast); } else alleinig();
