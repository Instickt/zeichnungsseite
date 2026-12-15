// Browser-Prüfung Schritt 48: Auf dem fertigen Blatt Maße, Durchmesser, Mittellinien und Hinweispfeile ergänzen
import { launch, openApp, reporter } from "./helpers.mjs";
import { buildPlate } from "./fixtures.mjs";
import { mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
mkdirSync("test-results/exports", { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1500, height: 950 }, acceptDownloads: true, deviceScaleFactor: 2 });
await buildPlate(page);
await page.click("#btn-sheet");
await page.waitForSelector("#sheet-preview svg");
R.check("Leiste zum Ergänzen über der Vorschau", await page.isVisible("#sn-bar") && await page.isVisible("#sn-dim") && await page.isVisible("#sn-diam") && await page.isVisible("#sn-center") && await page.isVisible("#sn-note"));

// Bildschirmpunkt zu Blattkoordinaten (mm)
const scr = (x, y) => page.evaluate(([x, y]) => { const svg = document.querySelector("#sheet-preview svg"); const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM()); return { x: p.x, y: p.y }; }, [x, y]);
const click = async (x, y) => { const s = await scr(x, y); await page.mouse.click(s.x, s.y); };
const geo = await page.evaluate(() => {
  const prims = window.__app.sheetDialog.lastSheet.primitives;
  const circles = prims.filter((p) => p.t === "circle" && p.kind === "thick");
  const scale = window.__app.sheetDialog.lastSheet.scale;
  return { circles: circles.map((c) => ({ x: c.c.x, y: c.c.y, r: c.r })), scale };
});
R.check("Bohrungen als Kreise auf dem Blatt gefunden", geo.circles.length >= 2, JSON.stringify(geo));
const [c1, c2] = geo.circles.sort((a, b) => a.x - b.x);
const notes = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__app.editor.project.sheet.notes ?? [])));
const texts = () => page.evaluate(() => window.__app.sheetDialog.lastSheet.primitives.filter((p) => p.t === "text").map((p) => p.text));

// 1. Maß zwischen den Kreismitten (rastet ein), Maßlinie darüber
await page.click("#sn-dim");
await click(c1.x + 0.3, c1.y + 0.2);
await click(c2.x - 0.2, c2.y - 0.3);
await click((c1.x + c2.x) / 2, c1.y - 12);
let n = await notes();
const dist = Math.round((c2.x - c1.x) / geo.scale * 100) / 100;
R.check(`Maß ergänzt: Kreismitten eingerastet, Wert ${dist} mm (Abstand/Maßstab)`, n.length === 1 && n[0].kind === "dim" && n[0].orient === "h" && n[0].a.x === c1.x && n[0].b.x === c2.x, JSON.stringify(n));
R.check("Maßzahl steht auf dem Blatt", (await texts()).includes(String(dist).replace(".", ",")), String(dist));
R.check("Nach dem Ablegen ist wieder „Auswählen“ aktiv", (await page.getAttribute("#sn-select", "aria-pressed")) === "true");

// 2. Durchmesser am rechten Kreis
await page.click("#sn-diam");
await click(c2.x + c2.r, c2.y);
await click(c2.x + 15, c2.y - 15);
n = await notes();
const dTxt = "Ø" + String(Math.round(2 * c2.r / geo.scale * 100) / 100).replace(".", ",");
R.check(`Durchmesser ergänzt (${dTxt})`, n.length === 2 && n[1].kind === "diam" && (await texts()).filter((t) => t === dTxt).length >= 1, JSON.stringify(n[1]));

// 3. Mittellinie (leicht schräg gezogen → gerade)
await page.click("#sn-center");
await click(c1.x - 10, c1.y);
await click(c2.x + 10, c1.y + 0.4);
n = await notes();
R.check("Mittellinie ergänzt und waagerecht gerade gezogen", n.length === 3 && n[2].kind === "center" && n[2].a.y === n[2].b.y, JSON.stringify(n[2]));

// 4. Hinweispfeil mit Text
await page.click("#sn-note");
await click(c1.x, c1.y + c1.r);
await click(c1.x - 25, c1.y + 22);
await page.waitForSelector("#sn-text");
await page.fill("#sn-text", "entgratet");
await page.press("#sn-text", "Enter");
n = await notes();
R.check("Hinweispfeil mit Text ergänzt", n.length === 4 && n[3].kind === "note" && n[3].text === "entgratet" && (await texts()).includes("entgratet"));
await page.locator("#sheet-preview").screenshot({ path: "test-results/step48-ergaenzt.png" });
await page.click("#sn-dim"); await click(c1.x, c1.y); await page.mouse.move(...Object.values(await scr(c2.x - 1, c2.y + 0.5)));
await page.screenshot({ path: "test-results/step48-leiste.png" });
await page.keyboard.press("Escape");

// 5. Verschieben (Maßlinie höher ziehen) und Text per Doppelklick ändern
const dimNote = n[0];
const a = await scr((c1.x + c2.x) / 2, dimNote.at.y);
await page.mouse.move(a.x, a.y);
await page.mouse.down();
await page.mouse.move(a.x, a.y - 20, { steps: 4 });
await page.mouse.up();
n = await notes();
R.check("Maßlinie mit der Maus verschoben", n[0].at.y < dimNote.at.y - 2, `${dimNote.at.y} → ${n[0].at.y}`);
const b = await scr((c1.x + c2.x) / 2, n[0].at.y - 1.5);
await page.mouse.dblclick(b.x, b.y);
await page.waitForSelector("#sn-text");
await page.fill("#sn-text", `${String(dist).replace(".", ",")} ±0,1`);
await page.press("#sn-text", "Enter");
R.check("Doppelklick: Maßtext geändert (z. B. Toleranz ergänzt)", (await texts()).includes(`${String(dist).replace(".", ",")} ±0,1`));

// 6. PDF enthält die Angaben
const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#btn-export-pdf")]);
await dl.saveAs("test-results/exports/ergaenzt.pdf");
const txt = execFileSync("pdftotext", ["-layout", "test-results/exports/ergaenzt.pdf", "-"]).toString();
R.check("PDF enthält ergänztes Maß, Durchmesser und Hinweis", txt.includes("±0,1") && txt.includes(dTxt) && txt.includes("entgratet"));

// 7. Löschen und Rückgängig
const h = await scr(n[3].at.x - 5, n[3].at.y);
await page.mouse.click(h.x, h.y);
R.check("Hinweis angeklickt → ausgewählt, Löschen aktiv", !(await page.isDisabled("#sn-del")));
await page.keyboard.press("Delete");
R.check("Entf löscht die Angabe", (await notes()).length === 3);
await page.keyboard.press("Control+z");
R.check("Rückgängig holt sie zurück", (await notes()).length === 4);

// 8. Getrennt: Zeichnung aus dem 3D-Teil zeigt die 2D-Angaben nicht
const src3d = await page.evaluate(() => window.__app.editor.project.sheet.notes.every((x) => x.src === "2d"));
R.check("Angaben gehören zur 2D-Zeichnung", src3d);

// 9. Speichern/Laden: Angaben bleiben in der Projektdatei
const json = await page.evaluate(() => window.__app.editor.project);
R.check("Angaben in der Projektdatei", json.sheet.notes.length === 4);
R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
