// Browser-Prüfung Schritt 72: Bereich 5 „Mindmap & Struktur“ – Vorlagen, Tastatur, Ziehen, vier Ansichten,
// Aufgaben, Export, Speichern/Öffnen, Startseite mit fünfter Karte und Reiter in allen Bereichen.
import { launch, reporter, URL } from "./helpers.mjs";
import { mkdirSync, readFileSync } from "node:fs";
const OUT = process.env.SHOTS ?? "test-results/struktur";
mkdirSync(OUT, { recursive: true });
const browser = await launch();
const R = reporter();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const shot = (name) => page.screenshot({ path: `${OUT}/${name}.png` });
const doc = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__sm.doc)));
const texts = (t) => [t.text, ...t.children.flatMap(texts)];
const findT = (t, s) => (t.text === s ? t : t.children.map((c) => findT(c, s)).find(Boolean) ?? null);
const nodePos = (s) => page.evaluate((s) => window.__sm.screenOf(window.__sm.findText(s)), s);

// ---------- Startseite und Reiter ----------
await page.goto(new globalThis.URL("index.html", URL).href);
R.check("Startseite: sieben Bereichskarten, darunter „Mindmap & Struktur“", await page.locator(".pillar").count() === 7 && (await page.textContent("#pillar-struktur h2")).includes("Mindmap"));
const cards = await page.evaluate(() => [...document.querySelectorAll(".pillar")].map((p) => p.getBoundingClientRect().top));
R.check("Karten in zwei Reihen zu je drei, darunter „Besprechung“ über die ganze Breite (1400 px)", cards.slice(0, 3).every((t) => Math.abs(t - cards[0]) < 2) && cards.slice(3, 6).every((t) => Math.abs(t - cards[3]) < 2) && cards[3] > cards[0] + 50 && cards[6] > cards[3] + 50);
await page.locator("#pillar-struktur").scrollIntoViewIfNeeded();
await shot("01-startseite");
for (const f of ["zeichnen.html", "planung.html", "kuehllast.html", "index.html"]) {
  await page.goto(new globalThis.URL(f, URL).href);
  R.check(`Reiter „Mindmap & Struktur“ oben in ${f}`, await page.locator("#area-struktur").count() === 1 && (await page.getAttribute("#area-struktur", "href")) === "./struktur.html");
}

// ---------- erster Start: Vorlagen ----------
await page.goto(new globalThis.URL("struktur.html", URL).href);
await page.evaluate(() => localStorage.removeItem("bkbcadx.struktur.v1"));
await page.reload();
await page.waitForSelector("#sm-new-dialog[open]");
R.check("Erster Start: Auswahl mit vier Vorlagen", await page.locator(".sm-tp").count() === 4);
await page.hover('[data-template="roadmap"]');
await page.waitForTimeout(400);
await shot("02-vorlagen");
await page.click('[data-template="leer"]');
R.check("Leere Mindmap: nur das Hauptthema", (await doc()).root.children.length === 0 && (await doc()).root.text === "Hauptthema");
R.check("Schritt für Schritt zeigt „Hauptthema benennen“", (await page.textContent("#sm-guide .pl-guide-step.now")).includes("Hauptthema benennen"));

// ---------- Tastatur: lostippen, Tab, Enter ----------
await page.click("#sm-host", { position: { x: 30, y: 30 } });
await page.evaluate(() => window.__sm.select(window.__sm.doc.root.id));
await page.keyboard.type("Projekt Klimatisierung");
R.check("Lostippen öffnet das Textfeld am Thema", await page.isVisible("#sm-edit"));
await page.keyboard.press("Enter");
R.check("Enter übernimmt den Text", (await doc()).root.text === "Projekt Klimatisierung");
await page.keyboard.press("Tab");
await page.keyboard.type("Bestand aufnehmen");
await page.keyboard.press("Tab"); // übernimmt und legt Unterthema an
await page.keyboard.type("Grundriss besorgen");
await page.keyboard.press("Enter");
await page.keyboard.press("Enter"); // Nachbar
await page.keyboard.type("Fotos vor Ort");
await page.keyboard.press("Enter");
let d = await doc();
R.check("Tab = Unterthema, Enter = Nachbar", d.root.children[0]?.text === "Bestand aufnehmen" && d.root.children[0].children.map((c) => c.text).join("|") === "Grundriss besorgen|Fotos vor Ort", JSON.stringify(texts(d.root)));

// ---------- Liste einfügen ----------
await page.evaluate(() => window.__sm.select(window.__sm.doc.root.id));
await page.click("#sm-paste");
await page.fill("#sm-paste-text", "Planung\n  - Kühllast abschätzen\n  - Leitungsplan zeichnen\n  - Geräte wählen\nAngebot\n\tStückliste prüfen\n\tAngebot senden\nMontage\nÜbergabe");
await page.click("#sm-paste-ok");
await page.waitForSelector("#sm-paste-dialog:not([open])", { state: "attached" });
await page.waitForTimeout(100);
d = await doc();
R.check("Liste einfügen: Einrückung wird zu Unterthemen, Aufzählungszeichen entfernt", d.root.children.length === 5 && findT(d.root, "Planung").children.length === 3 && findT(d.root, "Angebot").children.length === 2 && !!findT(d.root, "Kühllast abschätzen"), JSON.stringify(texts(d.root)));
R.check("Gliederung links zeigt alle 13 Themen", await page.locator(".sm-ol-row").count() === 13);
await page.evaluate(() => window.__sm.fit(false));
await page.waitForTimeout(700);
// Farben je Ast sind verschieden
const colors = await page.evaluate(() => [...window.__sm.layout.nodes.values()].filter((n) => n.depth === 1).map((n) => n.color));
R.check("Jeder Hauptast hat eine eigene Farbe", new Set(colors).size === 5, colors.join(","));
// Mindmap: Äste links und rechts
const sides = await page.evaluate(() => [...window.__sm.layout.nodes.values()].filter((n) => n.depth === 1).map((n) => Math.sign(n.x)));
R.check("Mindmap verteilt die Äste auf beide Seiten", sides.includes(1) && sides.includes(-1));
await page.evaluate(() => window.__sm.select(window.__sm.findText("Planung")));
await page.waitForTimeout(300);
R.check("Am markierten Thema: kleines Menü mit „+ Unterthema“, „+ Nachbar“, Aufgabe, Löschen", await page.isVisible("#sm-f-child") && await page.isVisible("#sm-f-sib") && await page.isVisible("#sm-f-task") && await page.isVisible("#sm-f-del"));
await shot("03-mindmap");

// ---------- Ziehen: umhängen ----------
await page.evaluate(() => window.__sm.select(null));
const a = await nodePos("Geräte wählen"), b = await nodePos("Angebot");
await page.mouse.move(a.x, a.y); await page.mouse.down();
await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 6 });
await page.mouse.move(b.x, b.y, { steps: 6 });
R.check("Beim Ziehen leuchtet das Ziel grün", await page.locator(".sm-droptarget").count() === 1);
await page.mouse.up();
d = await doc();
R.check("Ziehen hängt das Thema unter das Ziel", findT(d.root, "Angebot").children.some((c) => c.text === "Geräte wählen") && !findT(d.root, "Planung").children.some((c) => c.text === "Geräte wählen"));
await page.keyboard.press("Control+z");
d = await doc();
R.check("Rückgängig hängt es zurück", findT(d.root, "Planung").children.some((c) => c.text === "Geräte wählen"));
// nicht in den eigenen Ast
const p1 = await nodePos("Planung"), p2 = await nodePos("Kühllast abschätzen");
await page.mouse.move(p1.x, p1.y); await page.mouse.down(); await page.mouse.move(p2.x, p2.y, { steps: 10 }); await page.mouse.up();
R.check("Ein Ast lässt sich nicht in sich selbst ziehen", findT((await doc()).root, "Projekt Klimatisierung").children.some((c) => c.text === "Planung"));

// ---------- Eigenschaften: Aufgabe, Termin, Symbol, Verknüpfung ----------
await page.evaluate(() => window.__sm.select(window.__sm.findText("Kühllast abschätzen")));
await page.selectOption("#sm-p-status", "arbeit");
await page.fill("#sm-p-start", "2027-01-11");
await page.fill("#sm-p-end", "2027-01-22");
await page.fill("#sm-p-owner", "Marcel");
await page.locator("#sm-p-owner").blur();
await page.selectOption("#sm-p-link", "area:cool");
d = await doc();
const kl = findT(d.root, "Kühllast abschätzen");
R.check("Aufgabe mit Status, Beginn, Ende, Verantwortlich und Verknüpfung gespeichert", kl.status === "arbeit" && kl.start === "2027-01-11" && kl.end === "2027-01-22" && kl.owner === "Marcel" && kl.link === "area:cool", JSON.stringify(kl));
R.check("Verknüpfung: Knopf „Verknüpfung öffnen“ und Symbol am Thema", await page.isVisible("#sm-p-open") && await page.locator(`.sm-node[data-id="${kl.id}"] [data-link]`).count() === 1);
await page.evaluate(() => window.__sm.select(window.__sm.findText("Grundriss besorgen")));
await page.selectOption("#sm-p-status", "erledigt");
await page.fill("#sm-p-start", "2027-01-04"); await page.fill("#sm-p-end", "2027-01-08");
await page.selectOption("#sm-p-mark", "star");
await page.evaluate(() => window.__sm.select(window.__sm.findText("Angebot senden")));
await page.selectOption("#sm-p-status", "offen");
await page.fill("#sm-p-end", "2027-02-05");
await page.evaluate(() => window.__sm.select(window.__sm.findText("Fotos vor Ort")));
await page.click("#sm-f-task");
R.check("Knopf „Aufgabe“ am Thema macht eine offene Aufgabe", findT((await doc()).root, "Fotos vor Ort").status === "offen");
R.check("Statusleiste zählt die Aufgaben", (await page.textContent("#sm-status")).includes("4 Aufgaben (1 erledigt)"));
R.check("Gliederung zeigt den Fortschritt", (await page.textContent("#sm-outline")).includes("1 von 4 Aufgaben erledigt"));
await page.evaluate(() => window.__sm.select(window.__sm.findText("Kühllast abschätzen")));
await page.waitForTimeout(500);
await shot("04-eigenschaften");

// ---------- Ansichten ----------
await page.click('[data-view="struktur"]');
await page.waitForTimeout(250);
R.check("Wechsel gleitet: Themen sind während des Wechsels unterwegs", await page.evaluate(() => [...document.querySelectorAll(".sm-node")].some((g) => getComputedStyle(g).transform !== "none")));
R.check("Hinweis zur Ansicht erscheint oben", await page.isVisible("#sm-viewchip.show"));
await page.waitForTimeout(800);
const nums = await page.evaluate(() => [...document.querySelectorAll(".sm-node text")].map((t) => t.textContent));
R.check("Strukturplan nummeriert 1, 2.1 …", nums.includes("1") && nums.includes("2.1") && nums.includes("3.2"));
const lvl = await page.evaluate(() => { const ns = [...window.__sm.layout.nodes.values()]; const r = ns.find((n) => n.depth === 0), b = ns.filter((n) => n.depth === 1); return { root: r.y, br: b.map((n) => n.y) }; });
R.check("Strukturplan: Hauptäste nebeneinander unter dem Hauptthema", lvl.br.every((y) => y > lvl.root && Math.abs(y - lvl.br[0]) < 1));
await page.evaluate(() => window.__sm.select(null));
await page.waitForTimeout(600);
await shot("05-strukturplan");

await page.click('[data-view="roadmap"]');
await page.waitForTimeout(1000);
const kinds = await page.evaluate(() => Object.fromEntries([...window.__sm.layout.nodes.values()].map((n) => [n.id, n.kind])));
d = await doc();
R.check("Roadmap: Thema mit Beginn und Ende ist ein Balken", kinds[findT(d.root, "Kühllast abschätzen").id] === "bar");
R.check("Roadmap: nur ein Datum = Meilenstein", kinds[findT(d.root, "Angebot senden").id] === "milestone");
R.check("Roadmap: ohne Termin bleibt „ohne Termin“ (nichts erfunden)", kinds[findT(d.root, "Geräte wählen").id] === "undated" && (await page.textContent("#sm-vp")).includes("ohne Termin"));
R.check("Roadmap: Hauptäste sind Bahnen", kinds[findT(d.root, "Planung").id] === "lane");
R.check("Roadmap: Monatsraster mit Jan 2027", (await page.textContent("#sm-vp")).includes("Jan 2027"));
await shot("06-roadmap");

await page.click('[data-view="fishbone"]');
await page.waitForTimeout(1000);
const fb = await page.evaluate(() => { const ns = [...window.__sm.layout.nodes.values()]; return { head: ns.find((n) => n.depth === 0), cats: ns.filter((n) => n.depth === 1).map((n) => n.y) }; });
R.check("Fischgräte: Wirkung am Kopf rechts, Gräten oben und unten", fb.head.kind === "head" && fb.cats.some((y) => y < 0) && fb.cats.some((y) => y > 0));
await shot("07-fischgraete");

// ---------- Fokus ----------
await page.click('[data-view="mindmap"]');
await page.waitForTimeout(700);
await page.evaluate(() => window.__sm.select(window.__sm.findText("Planung")));
await page.click("#sm-focus");
await page.waitForTimeout(700);
R.check("Ast fokussieren zeigt nur diesen Ast", await page.evaluate(() => window.__sm.layout.nodes.size) === 4);
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
R.check("Esc zeigt wieder alles", await page.evaluate(() => window.__sm.layout.nodes.size) === 13);

// ---------- Einklappen ----------
await page.evaluate(() => window.__sm.select(window.__sm.findText("Angebot")));
await page.keyboard.press(" ");
R.check("Leertaste klappt einen Ast ein (+2 am Thema)", await page.evaluate(() => window.__sm.layout.nodes.size) === 11 && (await page.textContent("#sm-vp")).includes("+2"));
await page.click("#sm-expand");
R.check("„Alle aufklappen“", await page.evaluate(() => window.__sm.layout.nodes.size) === 13);

// ---------- Hilfe: Schritte rücken weiter ----------
const step = await page.textContent("#sm-guide .pl-guide-step.now");
R.check("Schritt für Schritt ist beim Export angekommen", step.includes("Exportieren"));
R.check("Erklärbilder sind animiert", await page.locator("#sm-guide svg.pl-help-anim animate, #sm-guide svg.pl-help-anim animateTransform").count() > 3);

// ---------- Export ----------
await page.click("#sm-export");
await page.waitForSelector("#sm-export-dialog[open]");
await shot("08-export");
const dl = async (kind) => { const [x] = await Promise.all([page.waitForEvent("download"), page.click(`[data-exp="${kind}"]`)]); return x; };
const pdf = await dl("pdf");
await pdf.saveAs(`${OUT}/export-mindmap.pdf`);
R.check("PDF wird gespeichert", (await pdf.suggestedFilename()).endsWith(".pdf") && readFileSync(await pdf.path()).subarray(0, 4).toString() === "%PDF");
const png = await dl("png");
await png.saveAs(`${OUT}/export-mindmap.png`);
R.check("PNG wird gespeichert", readFileSync(await png.path()).subarray(1, 4).toString() === "PNG");
const svgD = await dl("svg");
const svgText = readFileSync(await svgD.path(), "utf8");
R.check("SVG enthält alle Themen", svgText.startsWith("<svg") && svgText.includes("Kühllast abschätzen") && svgText.includes("Übergabe"));
const txt = readFileSync(await (await dl("txt")).path(), "utf8");
R.check("Gliederung als Text mit Nummern und Aufgaben", txt.includes("2.1 Kühllast abschätzen [in Arbeit, bis 22.01.2027, Marcel]"));
const csv = readFileSync(await (await dl("csv")).path(), "utf8");
R.check("Aufgaben als CSV (Semikolon, offen bleibt leer)", csv.includes("Nr.;Aufgabe;Ast;Status;Beginn;Ende;Verantwortlich;Notiz") && csv.includes("2.1;Kühllast abschätzen;Planung;in Arbeit;11.01.2027;22.01.2027;Marcel;") && csv.includes("3.2;Angebot senden;Angebot;offen;;05.02.2027;;"));
await page.keyboard.press("Escape");
R.check("Nach dem Export: alle Schritte erledigt", await page.locator("#sm-guide .pl-guide-step.done").count() === await page.locator("#sm-guide .pl-guide-step").count());

// ---------- Aufgabenliste ----------
await page.click("#sm-tasks");
await page.waitForSelector("#sm-tasks-dialog[open]");
R.check("Aufgabenliste zeigt 4 Aufgaben, fehlende Angaben als „offen“", await page.locator(".sm-task-table tbody tr").count() === 4 && (await page.textContent(".sm-task-table")).includes("offen"));
await shot("09-aufgabenliste");
await page.keyboard.press("Escape");

// ---------- Speichern, Neu laden, Öffnen ----------
const saved = await Promise.all([page.waitForEvent("download"), page.click("#sm-save")]).then(([x]) => x);
const json = readFileSync(await saved.path(), "utf8");
R.check("Speichern legt eine .mindmap.json an", (await saved.suggestedFilename()).endsWith(".mindmap.json") && JSON.parse(json).root.text === "Projekt Klimatisierung");
await page.reload();
await page.waitForTimeout(500);
R.check("Nach Neuladen ist alles noch da (nur auf diesem Gerät)", (await doc()).root.children.length === 5 && !(await page.isVisible("#sm-new-dialog")));
await page.click("#sm-new");
await page.click('[data-template="fishbone"]');
d = await doc();
R.check("Vorlage Fischgräte: 6 M als Gräten, Ansicht Fischgräte", d.view === "fishbone" && d.root.children.map((c) => c.text).join(",") === "Mensch,Maschine,Material,Methode,Messung,Mitwelt");
await page.waitForTimeout(600);
await shot("10-vorlage-fischgraete");
await page.setInputFiles("#sm-file", { name: "projekt.mindmap.json", mimeType: "application/json", buffer: Buffer.from(json) });
await page.waitForTimeout(400);
R.check("Öffnen lädt die gespeicherte Datei", (await doc()).root.text === "Projekt Klimatisierung" && !!findT((await doc()).root, "Kühllast abschätzen")?.owner);
await page.keyboard.press("Control+z");
R.check("Öffnen lässt sich rückgängig machen", (await doc()).root.text === "Problem (Wirkung)");

R.check("Keine Fehler in der Konsole", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
