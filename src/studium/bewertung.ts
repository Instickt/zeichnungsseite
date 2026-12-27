/** Prüfung der Arbeit: Wie steht sie je Bereich da, was ist gut, was zuerst verbessern? Feste Regeln, keine Note. */
import { fehlende, roterFaden } from "./faden";
import { kiPruefung } from "./ki";
import { woerter, type Arbeit } from "./modell";
import { prueferblick, seitenVon, sprache, type Punkt, type Stand } from "./pruefung";

export type Urteil = "stark" | "ausbaufähig" | "schwach" | "zu früh";
export interface Bereich { name: string; urteil: Urteil; /** erfüllt in Prozent der pruefbaren Punkte */ prozent: number; pruefbar: number; punkte: Punkt[] }
/** Was es heißt, wenn der Punkt erfüllt ist */
const LOB: Record<string, string> = {
  "Ist die Frage klar und eng genug?": "Deine Frage ist klar und gut eingegrenzt.", "Steht die Frage in der Einleitung?": "Die Forschungsfrage steht in der Einleitung.", "Beantwortet das Fazit die Frage?": "Das Fazit greift deine Frage auf.",
  "Taucht die Theorie in der Diskussion wieder auf?": "Theorie und Diskussion hängen zusammen.", "Werden eigene Ergebnisse mit anderen Studien verglichen?": "Du vergleichst deine Ergebnisse mit anderen Studien.", "Sind die Grenzen der Arbeit offen genannt?": "Du nennst die Grenzen deiner Arbeit.",
  "Ist begründet, warum dieser Weg gewählt wurde?": "Dein Weg ist begründet.", "Könnte es jemand genauso wiederholen?": "Auswahl, Vorgehen und Auswertung sind beschrieben.", "Sind Aussagen aus der Theorie belegt?": "Die längeren Absätze der Theorie haben Belege.",
  "Stimmen Belege und Verzeichnis überein?": "Zu jedem Beleg gibt es eine Quelle.", "Reichen die Quellen, und sind sie aktuell?": "Genug Quellen, und die meisten sind aktuell.", "Haben alle Bilder Titel, Herkunft und einen Platz?": "Alle Bilder haben Titel, Herkunft und einen Platz.",
};
export function bewertung(a: Arbeit): Bereich[] {
  const p = prueferblick(a).map((x) => (x.stand === "gut" ? { ...x, text: LOB[x.frage] ?? x.text } : x)), add = (gruppe: string, frage: string, stand: Stand, text: string, ziel: string) => p.push({ gruppe, frage, stand, text, ziel });
  const text = a.kapitel.map((k) => k.text).join("\n"), w = woerter(text), auf = (id?: string) => (id ? `schreiben/${id}` : "gliederung");
  // Roter Faden: was die Vorgabe je Hauptkapitel verlangt
  const f = roterFaden(a).filter((x) => !x.unter), mit = f.filter((x) => { const i = a.kapitel.indexOf(x.kap); let t = x.kap.text; for (let j = i + 1; j < a.kapitel.length && a.kapitel[j].ebene > 1; j++) t += ` ${a.kapitel[j].text}`; return woerter(t) >= 80; }), offen = mit.flatMap((x) => x.punkte.filter((y) => !y.da).map((y) => ({ x, t: y.text }))), alle = mit.reduce((n, x) => n + x.punkte.length, 0);
  add("Frage und roter Faden", "Steht in jedem Kapitel, was hineingehört?", !alle ? "spaeter" : !offen.length ? "gut" : offen.length <= alle * 0.4 ? "fast" : "fehlt", !alle ? "Prüfbar, sobald ein Kapitel Text hat." : !offen.length ? "Jedes geschriebene Kapitel erfüllt seine Aufgabe." : `In „${offen[0].x.kap.titel}“ fehlt noch: ${offen[0].t}${offen.length > 1 ? ` Insgesamt ${offen.length} offene Punkte.` : ""}`, "faden");
  const riss = roterFaden(a).find((x) => x.reisst); if (riss) add("Frage und roter Faden", "Geht es überall um die Frage?", "fehlt", `In „${riss.kap.titel}“ kommt kein Wort aus deiner Forschungsfrage vor.`, auf(riss.kap.id));
  // Aufbau
  const G = "Aufbau und Umfang", weg = fehlende(a), allein = a.kapitel.find((k, i) => k.ebene > 1 && a.kapitel[i - 1]?.ebene < k.ebene && !a.kapitel.slice(i + 1).some((x, j, r) => x.ebene === k.ebene && !r.slice(0, j).some((y) => y.ebene < k.ebene)));
  add(G, "Sind alle Teile da?", !weg.length ? "gut" : weg.length > 1 ? "fehlt" : "fast", weg.length ? `In der Gliederung fehlt: ${weg.join(", ")}.` : "Die Gliederung hat alle üblichen Teile.", "gliederung");
  add(G, "Stimmt die Gliederung?", allein ? "fast" : "gut", allein ? `„${allein.titel}“ steht als einziges Unterkapitel da. Ein 2.1 braucht auch ein 2.2.` : "Kein Unterkapitel steht allein.", "gliederung");
  const fertig = a.kapitel.filter((k) => k.seiten > 0 && (k.fertig || seitenVon(k.text) >= k.seiten * 0.5)), schief = fertig.find((k) => seitenVon(k.text) > k.seiten * 1.4 && seitenVon(k.text) - k.seiten >= 1) ?? fertig.find((k) => k.fertig && k.seiten >= 2 && seitenVon(k.text) < k.seiten * 0.6);
  add(G, "Sind die Kapitel ausgewogen?", !fertig.length ? "spaeter" : schief ? "fast" : "gut", !fertig.length ? "Prüfbar, sobald ein Kapitel etwa halb fertig ist." : schief ? `„${schief.titel}“ hat etwa ${Math.max(1, Math.round(seitenVon(schief.text)))} statt ${schief.seiten} Seiten.` : "Die geschriebenen Kapitel passen zu deinem Plan.", schief ? auf(schief.id) : "gliederung");
  const s = w / 300; add(G, "Passt der Umfang?", s < a.info.seiten * 0.7 ? "spaeter" : s > a.info.seiten * 1.1 ? "fehlt" : s < a.info.seiten * 0.9 ? "fast" : "gut", s < a.info.seiten * 0.7 ? `Bisher etwa ${Math.round(s)} von ${a.info.seiten} Seiten.` : s > a.info.seiten * 1.1 ? `Etwa ${Math.round(s)} Seiten, vorgesehen sind ${a.info.seiten}. Kürze zuerst in der Theorie.` : s < a.info.seiten * 0.9 ? `Etwa ${Math.round(s)} von ${a.info.seiten} Seiten.` : "Der Umfang passt zur Vorgabe.", "gliederung");
  // Sprache
  const S = "Sprache", h = a.kapitel.flatMap((k) => sprache(k.text).map((x) => ({ ...x, k: k.id }))), je = (art: RegExp) => h.filter((x) => art.test(x.art)), stufe = (n: number): Stand => (w < 150 ? "spaeter" : !n ? "gut" : (n / w) * 1000 <= 4 ? "fast" : "fehlt"), spaet = "Prüfbar, sobald etwa eine halbe Seite steht.";
  for (const [frage, art, gut, schlecht] of [["Sind die Sätze gut lesbar?", /Langer Satz/, "Keine überlangen Sätze.", "sehr lange Sätze"], ["Klingt es sachlich?", /Wortwahl/, "Keine umgangssprachlichen Wörter gefunden.", "umgangssprachliche Wörter"], ["Fallen Schreibfehler auf?", /Rechtschreibung|Doppelt/, "Keine der typischen Fehler gefunden. Lass trotzdem jemanden Korrektur lesen.", "auffällige Stellen"]] as [string, RegExp, string, string][]) { const l = je(art), st = stufe(l.length); add(S, frage, st, st === "spaeter" ? spaet : l.length ? `${l.length} ${l.length === 1 ? schlecht.replace("sehr lange Sätze", "sehr langer Satz").replace("umgangssprachliche Wörter", "umgangssprachliches Wort").replace("auffällige Stellen", "auffällige Stelle") : schlecht}, zum Beispiel „${l[0].stelle.slice(0, 70)}${l[0].stelle.length > 70 ? "…" : ""}“` : gut, l.length ? `schreiben/${l[0].k}` : "ueberarbeiten"); }
  const ki = kiPruefung(a), ernst = ki.funde.filter((x) => x.stufe !== "leicht"); add(S, "Klingt es nach dir und nicht nach KI?", !ki.geprueft ? "spaeter" : ernst.some((x) => x.stufe === "eindeutig") ? "fehlt" : ernst.length ? "fast" : "gut", !ki.geprueft ? spaet : ernst.length ? `${ernst.length} ${ernst.length === 1 ? "Absatz fällt" : "Absätze fallen"} auf. Das ist ein Hinweis, kein Beweis.` : "Keine typischen Merkmale von KI-Texten gefunden.", "ki");
  return ["Frage und roter Faden", G, "Inhalt und eigene Leistung", "Methode", "Quellen und Form", S].map((name) => {
    const punkte = p.filter((x) => x.gruppe === name), da = punkte.filter((x) => x.stand !== "spaeter"), prozent = da.length ? Math.round((da.reduce((n, x) => n + (x.stand === "gut" ? 1 : x.stand === "fast" ? 0.5 : 0), 0) / da.length) * 100) : 0;
    return { name, punkte, pruefbar: da.length, prozent, urteil: !da.length ? "zu früh" : prozent >= 80 ? "stark" : prozent >= 50 ? "ausbaufähig" : "schwach" };
  });
}
/** Reihenfolge: erst was fehlt, dann was fast gut ist, Inhalt vor Form */
export const zuerst = (b: Bereich[], n = 5): Punkt[] => b.flatMap((x) => x.punkte).filter((x) => x.stand === "fehlt" || x.stand === "fast").sort((x, y) => Number(y.stand === "fehlt") - Number(x.stand === "fehlt")).slice(0, n);
