/** Anders formulieren: passende Ersatzwörter für umständliche oder oft wiederholte Wendungen. Nur Ersatz, der den Satzbau nicht ändert. */
export interface Alternative { stelle: string; von: number; vorschlaege: string[]; warum: string }
const LISTE: [RegExp, string[], string][] = [
  [/aufgrund der tatsache, dass/gi, ["weil", "da"], "Kürzer."], [/in der heutigen zeit|heutzutage/gi, ["heute", "derzeit"], "Genauer wäre ein Jahr oder ein Zeitraum."], [/zum (?:jetzigen|heutigen|gegenwärtigen) zeitpunkt/gi, ["jetzt", "derzeit"], "Kürzer."],
  [/eine (?:große|hohe) (?:anzahl|zahl) (?:von|an)/gi, ["viele", "zahlreiche"], "Noch besser: die genaue Zahl."], [/im rahmen (?:dieser|der vorliegenden) arbeit/gi, ["in dieser Arbeit", "hier"], "Kürzer."],
  [/spielt eine (?:wichtige|große|bedeutende|wesentliche) rolle/gi, ["ist wichtig", "ist bedeutsam"], "Sag am besten auch, warum."], [/spielt eine (?:zentrale|entscheidende|maßgebliche) rolle/gi, ["ist entscheidend", "ist zentral"], "Sag am besten auch, warum."], [/von (?:entscheidender|zentraler) bedeutung/gi, ["entscheidend", "besonders wichtig"], "Kürzer."],
  [/(?:zusammenfassend|abschließend) lässt sich (?:sagen|festhalten|feststellen), dass/gi, ["insgesamt zeigt sich, dass", "es zeigt sich, dass"], "Kürzer."], [/es ist (?:wichtig|entscheidend) zu (?:beachten|betonen|erwähnen), dass/gi, ["zu beachten ist, dass", "wichtig ist, dass"], "Kürzer."],
  [/nicht nur ((?:[\p{L}-]+ ?){1,5}), sondern auch (?=(?:[\p{L}-]+ ?){1,5})/giu, ["sowohl $1 als auch ", "$1 und "], "Klingt sonst schnell nach Werbung."],
  [/(?<!\p{L})darüber hinaus(?!\p{L})/giu, ["außerdem", "zudem", "zusätzlich"], "Zur Abwechslung."], [/(?<!\p{L})des weiteren(?!\p{L})/giu, ["außerdem", "zudem"], "Zur Abwechslung."], [/(?<!\p{L})zudem(?!\p{L})/giu, ["außerdem", "zusätzlich"], "Zur Abwechslung."], [/(?<!\p{L})außerdem(?!\p{L})/giu, ["zudem", "zusätzlich"], "Zur Abwechslung."],
  [/(?<!\p{L})jedoch(?!\p{L})/giu, ["aber", "allerdings"], "Zur Abwechslung."], [/(?<!\p{L})aus diesem grund(?!\p{L})/giu, ["deshalb", "daher"], "Kürzer."], [/(?<!\p{L})daher(?!\p{L})/giu, ["deshalb", "darum"], "Zur Abwechslung."], [/(?<!\p{L})in diesem zusammenhang(?!\p{L})/giu, ["dabei", "hier"], "Kürzer."],
  [/(?<!\p{L})beispielsweise(?!\p{L})/giu, ["zum Beispiel", "etwa"], "Zur Abwechslung."], [/(?<!\p{L})zum beispiel(?!\p{L})/giu, ["beispielsweise", "etwa"], "Zur Abwechslung."], [/(?<!\p{L})insbesondere(?!\p{L})/giu, ["vor allem", "besonders"], "Zur Abwechslung."], [/(?<!\p{L})vor allem(?!\p{L})/giu, ["besonders", "insbesondere"], "Zur Abwechslung."],
  [/(?<!\p{L})verfügt über(?!\p{L})/giu, ["hat", "besitzt"], "Einfacher."], [/(?<!\p{L})kontinuierlich(?!\p{L})/giu, ["laufend", "ständig"], "Einfacher."], [/(?<!\p{L})letztendlich(?!\p{L})/giu, ["letztlich", "schließlich"], "Einfacher."], [/(?<!\p{L})verdeutlicht(?!\p{L})/giu, ["zeigt", "belegt"], "„belegt“ nur, wenn es wirklich nachgewiesen ist."],
];
/** Alle Wendungen im Text; Belege in eckigen Klammern und wörtliche Zitate bleiben unangetastet */
export function alternativen(text: string): Alternative[] {
  const rein = text.replace(/\[[^\]\n]*\]|„[^“\n]*“/g, (x) => "#".repeat(x.length)), out: Alternative[] = [];
  for (const [r, v, warum] of LISTE) for (const m of rein.matchAll(r)) {
    if (out.some((x) => m.index < x.von + x.stelle.length && m.index + m[0].length > x.von)) continue;
    const gross = /^\p{Lu}/u.test(m[0]);
    out.push({ stelle: m[0], von: m.index, warum, vorschlaege: v.map((x) => { const s = x.replace("$1", m[1]?.trim() ?? ""); return gross ? s[0].toUpperCase() + s.slice(1) : s; }) });
  }
  return out.sort((x, y) => x.von - y.von);
}
/** der Satz, in dem der Cursor steht */
export function satzBei(text: string, pos: number): [number, number] {
  const vor = Math.max(text.lastIndexOf("\n", pos - 1), ...[". ", "! ", "? "].map((z) => text.lastIndexOf(z, pos - 1) + 1)), n = /[.!?](?=\s|$)|\n/.exec(text.slice(pos)); return [Math.max(0, vor), n ? pos + n.index + 1 : text.length];
}
