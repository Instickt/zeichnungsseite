// Browser-Prüfung Schritt 5: Zeichnungsblatt, Status, Aktualisierung nach Änderungen, Prüfvermerk
import { launch, openApp, reporter } from "./helpers.mjs";
import { buildPlate } from "./fixtures.mjs";
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 } });

await page.click("#btn-sheet");
let svgText = await page.textContent("#sheet-preview");
R.check("Leeres Projekt: Blatt zeigt „ANGABEN FEHLEN“", svgText.includes("ANGABEN FEHLEN"));
await page.click("#btn-sheet-close");

await buildPlate(page);
await page.click("#btn-sheet");
svgText = await page.textContent("#sheet-preview");
R.check("Blatt zeigt bestätigte Maße 120 / 50,8 / Ø8,5", svgText.includes("120") && svgText.includes("50,8") && svgText.includes("Ø8,5"));
R.check("Schriftfeld enthält Benennung, Werkstoff, Dicke", svgText.includes("Halteplatte") && svgText.includes("S235JR") && svgText.includes("5 mm"));
R.check("Status „Entwurf“ mit Prüfhinweis", svgText.includes("ENTWURF - vor Fertigung fachlich prüfen lassen"));
R.check("Allgemeintoleranz nicht erfunden", svgText.includes("nicht angegeben"));
R.check("Maßstab automatisch 1:1", svgText.includes("1:1"));
await page.screenshot({ path: "test-results/step5-sheet.png" });

// Änderung im Dialog: Maßstab 1:2 -> Blatt aktualisiert sich
await page.selectOption("#sel-scale", "0.5");
svgText = await page.textContent("#sheet-preview");
R.check("Maßstabswechsel aktualisiert das Schriftfeld", svgText.includes("1:2"));
await page.selectOption("#sel-scale", "auto");

// Prüfvermerk
await page.click('button:has-text("Prüfvermerk eintragen")');
R.check("Prüfvermerk ohne Namen wird abgelehnt", (await page.textContent("#sheet-review")).includes("Bitte den Namen"));
await page.fill("#review-by", "Erika Muster");
await page.check("#review-confirm");
await page.click('button:has-text("Prüfvermerk eintragen")');
svgText = await page.textContent("#sheet-preview");
R.check("Nach Prüfvermerk: Status „Fachlich geprüft“ mit Name", svgText.includes("Fachlich geprüft (Erika Muster"));
await page.click("#btn-sheet-close");

// Bestätigte Änderung im Editor -> Zeichnung aktualisiert, Prüfung verfällt
await page.evaluate(() => { const e = window.__app.editor; e.select(e.project.shapes[0].id); });
await page.fill("#edge-0", "130"); await page.press("#edge-0", "Enter");
await page.click("#btn-sheet");
svgText = await page.textContent("#sheet-preview");
R.check("Geänderte Länge 130 erscheint im Blatt", svgText.includes("130"));
R.check("Änderung hebt Prüfvermerk auf (obere Kante wieder geschätzt -> Angaben fehlen)", !svgText.includes("Fachlich geprüft (") && svgText.includes("ANGABEN FEHLEN"));
await page.click("#btn-sheet-close");
await page.click('.edge-item:has(#edge-2) button:has-text("übernehmen")');
await page.click("#btn-sheet");
svgText = await page.textContent("#sheet-preview");
R.check("Wieder vollständig: Status „nach Prüfung geändert“", svgText.includes("NACH PRÜFUNG GEÄNDERT"));
// Gegenüberliegende Kante wurde mitverschoben und ist wieder „geschätzt“ -> Status prüfen
await page.click("#btn-sheet-close");

const m = await openApp(browser, { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
await m.page.click("#btn-sheet");
await m.page.screenshot({ path: "test-results/step5-mobile.png" });
const closeVisible = await m.page.isVisible("#btn-sheet-close");
R.check("Mobil: Vorschau öffnet sich und ist schließbar", closeVisible);
R.check("Keine JavaScript-Fehler", errors.length + m.errors.length === 0, [...errors, ...m.errors].join(" | "));
await browser.close();
process.exit(R.finish());
