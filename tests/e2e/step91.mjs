// Browser-Prüfung Schritt 91: angebaute Kontur mit eigener Dicke (Platte 5 mm, Anbau 8 mm) –
// Eingabefeld, Beschriftung auf der Zeichenfläche, Stufen in Vorder-/Draufsicht und Dickenmaße 5 und 8.
import { launch, openApp, reporter, dragMm, clickMm } from "./helpers.mjs";
import { buildPlate } from "./fixtures.mjs";
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 } });
await buildPlate(page);
await page.click('[data-tool="rect"]');
await dragMm(page, [120, 0], [160, 30]);
// angebautes Teil: Fenster „Angebautes Teil – wie hoch?“ kommt von selbst
await page.waitForSelector("#h2d-pop");
R.check("Fenster „Angebautes Teil – wie hoch?“ beim Anbauen", (await page.textContent("#h2d-pop")).includes("Angebautes Teil – wie hoch?"));
R.check("Platzhalter zeigt Plattenhöhe", (await page.getAttribute("#h2d-height", "placeholder")).includes("5"));
R.check("Keine Felder für die Höhe mehr rechts in der Leiste", !(await page.isVisible("#meta-thickness")) && !(await page.isVisible("#contour-thickness")));
await page.fill("#h2d-height", "8"); await page.press("#h2d-height", "Enter");
const th = await page.evaluate(() => window.__app.editor.project.shapes.filter((s) => s.kind === "contour").map((s) => s.thickness ?? null));
R.check("Dicke 8 am Anbau gespeichert, Platte ohne eigene Dicke", JSON.stringify(th) === "[null,8]", JSON.stringify(th));
R.check("Zeichenfläche zeigt „Höhe 8“", (await page.locator("text.contour-thick").allTextContents()).some((t) => t.includes("Höhe 8")));
await page.screenshot({ path: "test-results/step91-zeichnen.png" });
// Rückgängig nimmt die Dicke wieder weg
await page.click('[data-tool="select"]'); await page.keyboard.press("Escape");
await page.keyboard.press("Control+z");
const th2 = await page.evaluate(() => window.__app.editor.project.shapes.filter((s) => s.kind === "contour").map((s) => s.thickness ?? null));
R.check("Strg+Z nimmt die Dicke zurück", JSON.stringify(th2) === "[null,null]", JSON.stringify(th2));
await page.keyboard.press("Control+y");
const th3 = await page.evaluate(() => window.__app.editor.project.shapes.filter((s) => s.kind === "contour").map((s) => s.thickness ?? null));
R.check("Strg+Y stellt sie wieder her", JSON.stringify(th3) === "[null,8]", JSON.stringify(th3));
// Außenkontur gewählt: Feld ebenfalls da (leer = wie Platte)
await clickMm(page, 60, 0.2);
R.check("Außenkontur gewählt: Schild „Höhe dieses Teils: wie Platte“", await page.isVisible("#h2d-chip-part") && (await page.textContent("#h2d-chip-part")).includes("wie Platte"));
await page.click("#h2d-chip-part");
R.check("Auch bei der Platte selbst einstellbar (leer)", await page.isVisible("#h2d-height") && (await page.inputValue("#h2d-height")) === "");
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
await page.click("#btn-sheet");
const txt = await page.textContent("#sheet-preview");
const dims = await page.evaluate(() => [...document.querySelectorAll("#sheet-preview svg text")].map((t) => t.textContent.trim()));
R.check("Zeichnung: Dickenmaße 5 und 8", dims.includes("5") && dims.includes("8"), dims.join(","));
R.check("Zeichnung: keine Warnung „eigener Körper“", !txt.includes("eigener Körper"));
R.check("Schriftfeld: Dicke „5 / 8 mm“", dims.includes("5 / 8 mm"));
await page.screenshot({ path: "test-results/step91-zeichnung.png" });
R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
