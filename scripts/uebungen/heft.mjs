// Gestaltung vom Übungsheft: macht aus den durchgespielten Übungen eine HTML-Seite im A4-Format.
import { readFileSync } from "node:fs";

export const ADRESSE = "https://www.shop-bkb.de/cad/";
const FARBE = { "2D-Zeichnung": "#2f7fd0", "3D-CAD": "#6a58e0", Baugruppen: "#a98516", Leitungsplanung: "#138a66", "Gebäudeplanung": "#3a7f8f", "Kühllast": "#c4701a", "Mindmap & Struktur": "#c93f85", Besprechung: "#1f9a4c" };
const STUFE = { 1: "Zum Einstieg", 2: "Baut darauf auf", 3: "Für Fortgeschrittene" };
const VIDEOS = [["zoll", "Zoll oder Millimeter?"], ["laenge", "Wie lang muss die Leitung sein?"], ["handy", "Klimaleitung mit dem Handy planen"], ["warenkorb", "Der Plan füllt den Warenkorb"]];

const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
/** [Knopf] und **Wert** aus den Übungstexten */
const text = (t) => esc(t).replace(/Ø /g, "Ø\u00a0").replace(/(\d) (mm|m|kW|cm³|m²|°C|W)\b/g, "$1\u00a0$2").replace(/\[([^\]]+)\]/g, '<b class="k">$1</b>').replace(/\*\*(.+?)\*\*/g, '<b class="w">$1</b>');
const bild = (b, cls = "") => `<img class="${cls}" src="data:image/jpeg;base64,${b.jpg}" alt="">`;
const datum = (iso) => iso.split("-").reverse().join(".");
const schrift = (g) => `url(data:font/woff2;base64,${readFileSync(`node_modules/@fontsource/pt-sans/files/pt-sans-latin-${g}-normal.woff2`).toString("base64")})`;

const CSS = `
@font-face { font-family: Heft; font-weight: 400; src: ${schrift(400)}; }
@font-face { font-family: Heft; font-weight: 700; src: ${schrift(700)}; }
@page { size: A4; margin: 12mm 15mm 14mm; @bottom-left { content: "bkbCAD X · Übungsheft"; font: 8.5pt Heft; color: #7a828c; } @bottom-right { content: counter(page); font: 700 9pt Heft; color: #3c444e; } }
@page titel { margin: 0; @bottom-left { content: none; } @bottom-right { content: none; } }
* { box-sizing: border-box; } html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font: 10.5pt/1.45 Heft, sans-serif; color: #20262d; } a { color: inherit; text-decoration: none; } h1, h2, h3, p { margin: 0; }
b.k { background: #eef1f5; border: 0.6pt solid #c9d0d9; border-radius: 1.2mm; padding: 0 1.2mm; font-weight: 700; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
b.w { color: #b04a00; }
.titel { page: titel; height: 297mm; background: #171b20; color: #fff; padding: 24mm 18mm 16mm; display: flex; flex-direction: column; overflow: hidden; }
.titel .marke { font-size: 13pt; font-weight: 700; color: #9fc5ee; } .titel h1 { font-size: 50pt; line-height: 1; margin: 5mm 0 6mm; letter-spacing: -0.02em; }
.titel .sub { font-size: 15pt; line-height: 1.45; color: #cfd5dc; max-width: 145mm; }
.titel .bilder { flex: 1; display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1.25fr 1fr; gap: 5mm; margin: 12mm 0 10mm; min-height: 0; }
.titel .bilder div { border-radius: 4mm; overflow: hidden; border: 0.6pt solid #39414b; background: #20262d; min-height: 0; } .titel .bilder div:first-child { grid-column: 1 / 3; } .titel .bilder img { width: 100%; height: 100%; object-fit: cover; display: block; }
.titel .fuss { display: flex; justify-content: space-between; color: #aeb6c0; font-size: 10.5pt; }
.seite { break-before: page; } .seite > h2, .kopf h2 { font-size: 23pt; line-height: 1.12; letter-spacing: -0.01em; } .lead { font-size: 12pt; color: #48515b; margin: 2.5mm 0 6mm; }
.inhalt { display: grid; gap: 0; margin-bottom: 4mm; border-top: 0.6pt solid #d5dae0; } .inhalt a { display: grid; grid-template-columns: 7mm 1fr 42mm 33mm 8mm; gap: 3mm; align-items: center; padding: 0.35mm 0; border-bottom: 0.6pt solid #d5dae0; }
.inhalt i, .kopf i { font-style: normal; font-weight: 700; color: #fff; background: var(--c); border-radius: 50%; width: 8mm; height: 8mm; display: grid; place-items: center; font-size: 11pt; } .inhalt i { width: 6mm; height: 6mm; font-size: 9pt; } .inhalt b { font-size: 10.5pt; } .inhalt .b { color: var(--c); font-weight: 700; } .inhalt .s { color: #5d6670; font-size: 9.5pt; } .inhalt .p { text-align: right; font-weight: 700; }
.zwei { display: grid; grid-template-columns: 1fr 1fr; gap: 5mm; } .feld { background: #f4f6f8; border-radius: 3mm; padding: 4mm 5mm; } .feld h3 { font-size: 12.5pt; margin-bottom: 1.5mm; } .feld ul, .feld ol { margin: 0; padding-left: 5mm; } .feld li { margin: 1mm 0; } .feld a { text-decoration: underline; text-underline-offset: 2pt; }
.probe { display: inline-grid; place-items: center; height: 5.6mm; min-width: 5.6mm; border-radius: 3mm; background: #ff8a1f; color: #1a1206; font-weight: 700; padding: 0 1.4mm; }
.kopf { display: grid; grid-template-columns: 1fr 70mm; gap: 7mm; align-items: start; margin-bottom: 6mm; } .kopf .zeile { display: flex; align-items: center; gap: 3mm; margin-bottom: 3mm; color: var(--c); font-weight: 700; font-size: 11pt; } .kopf .zeile span { color: #5d6670; font-weight: 400; }
.kopf .lead { margin-bottom: 4mm; font-size: 11.5pt; } .kopf .ziel { width: 100%; border-radius: 3mm; display: block; max-height: 62mm; object-fit: cover; } .kopf small { display: block; text-align: center; color: #5d6670; font-size: 9pt; margin-top: 1mm; }
.daten { display: grid; grid-template-columns: auto 1fr; gap: 0.8mm 4mm; margin-bottom: 4mm; } .daten dt { color: #5d6670; } .daten dd { margin: 0; font-weight: 700; }
.los { display: inline-block; background: var(--c); color: #fff; font-weight: 700; border-radius: 2mm; padding: 1.8mm 4mm; }
.schritte { display: grid; grid-template-columns: 1fr 1fr; gap: 6mm 7mm; } .schritt { break-inside: avoid; display: flex; flex-direction: column; } .lang .schritte { gap: 4mm 18mm; } .lang .ende { margin-top: 4mm; } .lang .ende .feld { padding: 3mm 4mm; } .schritt.breit { grid-column: 1 / 3; } .schritt p { display: grid; grid-template-columns: 7mm 1fr; gap: 2.5mm; margin-bottom: 2.2mm; } .schritt p > i { font-style: normal; font-weight: 700; background: #ff8a1f; color: #1a1206; border-radius: 50%; width: 7mm; height: 7mm; display: grid; place-items: center; } .schritt img { width: 100%; border-radius: 2mm; display: block; margin-top: auto; }
.ende { break-inside: avoid; margin-top: 7mm; display: grid; grid-template-columns: 1fr 1fr; gap: 5mm; } .ende .ok { background: #eaf6ee; } .ende .ok li { list-style: none; margin-left: -5mm; display: grid; grid-template-columns: 5mm 1fr; gap: 2mm; } .ende .ok li::before { content: ""; width: 4mm; height: 4mm; border: 1pt solid #2f8f55; border-radius: 1mm; background: #fff; margin-top: 0.6mm; } .hinweis { grid-column: 1 / 3; color: #5d6670; font-size: 9.5pt; }
.neu { display: grid; grid-template-columns: 1fr 1fr; gap: 5mm 7mm; } .neu a { break-inside: avoid; } .neu img { width: 100%; height: 31mm; object-fit: cover; object-position: top; border-radius: 2mm; display: block; margin-bottom: 2mm; } .neu small { color: var(--c); font-weight: 700; } .neu small span { color: #5d6670; font-weight: 400; } .neu h3 { font-size: 12pt; line-height: 1.25; margin: 0.5mm 0 1mm; } .neu p { font-size: 9.5pt; }
`;

/** seiten: { übungs-id: Seitenzahl } aus dem ersten Durchlauf */
export function heft({ uebungen, neuheiten, stand, seiten = {} }) {
  const c = (b) => FARBE[b] ?? "#4a90d9";
  const titelbilder = ["decke", "baugruppe", "halter"].map((id) => uebungen.find((u) => u.id === id)).filter((u) => u?.zielbild);
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>bkbCAD X: Übungsheft</title><style>${CSS}</style></head><body>
<section class="titel"><div class="marke">bkbCAD X</div><h1>Übungsheft</h1><p class="sub">${uebungen.length} Aufgaben zum Mitmachen, von der ersten Linie bis zur fertigen Leitung in 3D. Schritt für Schritt, mit Bild.</p>
<div class="bilder">${titelbilder.map((u) => `<div>${bild(u.zielbild)}</div>`).join("")}</div><div class="fuss"><span>Kostenlos, ohne Konto: shop-bkb.de/cad</span><span>Stand ${datum(stand)}</span></div></section>
<section class="seite"><h2>Such dir etwas aus</h2><p class="lead">Jede Aufgabe steht für sich. Nur „Zwei Platten verschrauben“ braucht die Lochplatte aus der Aufgabe davor.</p>
<div class="inhalt">${uebungen.map((u, i) => `<a href="#${u.id}" style="--c:${c(u.bereich)}"><i>${i + 1}</i><b>${esc(u.titel)}</b><span class="b">${esc(u.bereich)}</span><span class="s">${STUFE[u.stufe]}</span><span class="p">${seiten[u.id] ?? ""}</span></a>`).join("")}</div>
<div class="zwei"><div class="feld"><h3>So liest du die Aufgaben</h3><ul><li><b class="k">Speichern</b> ist ein Knopf im Programm. Er heißt dort genauso.</li><li><b class="w">180</b> tippst du ein.</li><li><span class="probe">3</span> im Bild zeigt, wo du bei Schritt 3 hintippst. Bei mehreren Stellen gilt die Reihenfolge a, b, c.</li></ul></div>
<div class="feld"><h3>Am PC oder am Handy</h3><p>Die Bilder sind am PC gemacht. Am Handy findest du dieselben Knöpfe unten in der Leiste. Wisch sie zur Seite. Zahlen stellst du dort am Drehrad ein.</p></div>
<div class="feld"><h3>Etwas ging daneben?</h3><p>Tipp auf den Pfeil für Rückgängig, am PC geht auch Strg + Z. Kaputt machen kannst du nichts.</p></div>
<div class="feld"><h3>Lieber erst zuschauen?</h3><p>Kurze Videos zur Klimaleitung:</p><ul>${VIDEOS.map(([id, t]) => `<li><a href="${ADRESSE}index.html#video=${id}">${t}</a></li>`).join("")}</ul></div></div></section>
${uebungen.map((u, i) => `<section class="seite${u.schritte.length > 9 ? " lang" : ""}" id="${u.id}" style="--c:${c(u.bereich)}"><div class="kopf"><div><div class="zeile"><i>${i + 1}</i>${esc(u.bereich)}<span>${STUFE[u.stufe]}</span></div><h2>${esc(u.titel)}</h2><p class="lead">${text(u.ziel)}</p>
<dl class="daten">${u.daten.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join("")}</dl><a class="los" href="${ADRESSE}${u.seite.split("?")[0]}">${esc(u.bereich)} öffnen</a></div>${u.zielbild ? `<div>${bild(u.zielbild, "ziel")}<small>So sieht es am Ende aus</small></div>` : ""}</div>
<div class="schritte">${u.schritte.map((s, n) => `<div class="schritt${s.breit ? " breit" : ""}"><p><i>${n + 1}</i><span>${text(s.t)}</span></p>${s.bild ? bild(s.bild) : ""}</div>`).join("")}</div>
<div class="ende"><div class="feld ok"><h3>Geschafft, wenn …</h3><ul>${u.geschafft.map((g) => `<li><span>${text(g)}</span></li>`).join("")}</ul></div><div class="feld"><h3>Zum Weiterprobieren</h3><p>${text(u.weiter)}</p></div>${u.hinweis ? `<p class="hinweis">${text(u.hinweis)}</p>` : ""}</div></section>`).join("\n")}
<section class="seite" id="neu"><h2>Zuletzt dazugekommen</h2><p class="lead">Das ist neu im Programm. Tipp auf ein Bild und probier es gleich aus.</p><div class="neu">${neuheiten.map((n) => `<a href="${ADRESSE}${n.href.replace(/^\.\//, "")}" style="--c:${c(n.area)}"><img src="data:image/webp;base64,${readFileSync(`public/${n.image.replace(/^\.\//, "")}`).toString("base64")}" alt=""><small>${esc(n.area)} <span>${datum(n.date)}</span></small><h3>${esc(n.title)}</h3><p>${esc(n.text)}</p></a>`).join("")}</div></section>
</body></html>`;
}
