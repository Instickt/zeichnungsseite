// Browser-Prüfung Schritt 31: bkbCAD X – Titelleiste, Menüband, Befehlssuche, Modellbrowser, Achsenkreuz
import { dragMm, launch, openApp, reporter, URL } from "./helpers.mjs";
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1440, height: 900 } });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");

R.check("Bereich heißt „bkbCAD X“", (await page.textContent("#area-drawing")).trim() === "bkbCAD X");
R.check("Seitentitel nennt bkbCAD X", (await page.title()).startsWith("bkbCAD X"));
const html = await page.content();
R.check("Keine Namen/Marken anderer CAD-Anbieter auf der Seite", !/autodesk|autocad|solidworks|dassault|siemens|\bNX\b/i.test(html));
R.check("Eigene Symbole in allen Menüband-Knöpfen", await page.evaluate(() => [...document.querySelectorAll(".bkb-bar button.rb")].every((b) => b.querySelector("svg.icon path, svg.icon rect, svg.icon circle"))));
R.check("Dunkle Zeichenfläche", await page.evaluate(() => getComputedStyle(document.querySelector(".canvas-host")).backgroundColor) === "rgb(26, 29, 33)");
R.check("Achsenkreuz sichtbar", await page.isVisible(".bkb-triad"));
R.check("Modellbrowser sichtbar", await page.isVisible("#model-browser"));

// Register „Ansicht“
R.check("Ansicht-Gruppen anfangs verborgen", !(await page.isVisible('[data-forward="btn-fit"]')));
await page.click("#tab-view");
R.check("Register „Ansicht“ zeigt Zoom und Hilfen", await page.isVisible('[data-forward="btn-fit"]') && !(await page.isVisible('[data-tool="hole"]')));
R.check("Raster-Knopf zeigt Zustand", (await page.getAttribute('[data-toggle-for="chk-grid"]', "aria-pressed")) === "true");
await page.click('[data-toggle-for="chk-grid"]');
R.check("Raster-Knopf schaltet Raster aus", !(await page.isChecked("#chk-grid")) && (await page.getAttribute('[data-toggle-for="chk-grid"]', "aria-pressed")) === "false" && (await page.textContent("#status-aids")).includes("Raster aus"));
await page.click('[data-toggle-for="chk-grid"]');
const z0 = await page.evaluate(() => window.__app.canvas.viewport.scale);
await page.click('[data-forward="btn-zoom-in"]');
R.check("Vergrößern im Menüband wirkt", (await page.evaluate(() => window.__app.canvas.viewport.scale)) > z0);
await page.click("#btn-browser");
R.check("Modellbrowser lässt sich ausblenden", !(await page.isVisible("#model-browser")));
await page.click("#btn-browser");
R.check("… und wieder einblenden", await page.isVisible("#model-browser"));
await page.click("#tab-start");

// Befehlssuche
await page.evaluate(() => { const c = window.__app.canvas; c.viewport.scale = 4; c.viewport.center = { x: 50, y: 30 }; c.render(); });
await page.keyboard.press("Control+q");
R.check("Strg+Q setzt den Fokus in die Befehlssuche", await page.evaluate(() => document.activeElement?.id === "cmd-search"));
await page.keyboard.type("rechteck");
R.check("Suche findet „Rechteck“", (await page.textContent("#cmd-results")).includes("Rechteck"));
await page.keyboard.press("Enter");
R.check("Enter startet das Werkzeug", (await page.getAttribute('[data-tool="rect"]', "aria-pressed")) === "true");
await dragMm(page, [0, 0], [80, 50]);
await page.keyboard.press("Control+q");
await page.keyboard.type("xyzgibtsnicht");
R.check("Unbekannter Befehl: verständlicher Hinweis", (await page.textContent("#cmd-results")).includes("Kein Befehl gefunden"));
await page.keyboard.press("Escape");
await page.keyboard.press("Control+q");
await page.keyboard.type("bohr");
await page.keyboard.press("Enter");
await dragMm(page, [20, 25], [25, 25]);

// Modellbrowser
const tree = await page.textContent("#model-browser");
R.check("Modellbrowser listet Außenkontur und Bohrung", tree.includes("Außenkontur") && tree.includes("Bohrung 1"));
R.check("Geschätzter Durchmesser mit „≈“ gekennzeichnet", /Ø ≈ \d/.test(tree));
R.check("Fehlende Angaben als roter Punkt", (await page.locator(".mb-item .mb-dot.missing").count()) >= 1);
await page.click("#tab-view");
await page.click("#tab-start");
const outer = await page.evaluate(() => window.__app.editor.project.shapes.find((s) => s.kind === "contour").id);
await page.click(`.mb-item[data-id="${outer}"]`);
R.check("Klick im Modellbrowser wählt das Element aus", (await page.evaluate(() => window.__app.editor.selection)) === outer);
R.check("Auswahl im Modellbrowser markiert", (await page.getAttribute(`.mb-item[data-id="${outer}"]`, "aria-selected")) === "true");
await page.fill("#mb-search", "bohr");
R.check("Filter zeigt nur passende Elemente", (await page.locator(".mb-item").count()) === 1);
await page.fill("#mb-search", "");
await page.click('.mb-folder[data-folder="hole"]');
R.check("Ordner lässt sich zuklappen", (await page.getAttribute('.mb-folder[data-folder="hole"]', "aria-expanded")) === "false" && !(await page.textContent("#model-browser")).includes("Bohrung 1"));

// Eigenschaften mit Sprungregistern
R.check("Eigenschaften-Kopf mit Registern", (await page.textContent(".bkb-props-tabs")).replace(/\s/g, "") === "AuswahlPrüfungTeil");
await page.click(".bkb-props-tabs button:nth-child(3)");
await page.waitForTimeout(600);
R.check("„Teil“ springt zu den Angaben zum Teil", await page.evaluate(() => document.querySelector("#panel").scrollTop > 0));
await page.fill("#meta-title", "Halteplatte");
await page.press("#meta-title", "Tab");
await page.waitForTimeout(100);
R.check("Dokumenttitel folgt der Benennung", (await page.textContent("#doc-title")).includes("Halteplatte"));
R.check("Statusleiste zeigt „Bereit“, Raster, Fang, Einheit", (await page.textContent(".statusbar")).includes("Bereit") && (await page.textContent("#status-aids")).includes("Einheit mm"));

// Rückgängig in der Titelleiste
const n = await page.evaluate(() => window.__app.editor.project.shapes.length);
await page.click("#btn-undo");
await page.click("#btn-undo");
R.check("Rückgängig in der Titelleiste wirkt", (await page.evaluate(() => window.__app.editor.project.shapes.length)) < n);
R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));

// Handy: Ziele groß genug, nichts verdeckt
const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const merr = [];
mobile.on("pageerror", (e) => merr.push(e.message));
await mobile.goto(URL);
await mobile.waitForSelector("svg.drawing-svg");
const small = await mobile.evaluate(() => [...document.querySelectorAll(".bkb-bar button.rb, .bkb-qa button, .bkb-tab")]
  .filter((b) => b.offsetParent).filter((b) => b.getBoundingClientRect().height < 44).map((b) => b.textContent.trim() || b.id));
R.check("Handy: alle Menüband-Knöpfe mindestens 44 px hoch", small.length === 0, small.join(", "));
R.check("Handy: Modellbrowser ausgeblendet, Zeichenfläche frei", !(await mobile.isVisible("#model-browser")) && (await mobile.evaluate(() => document.querySelector(".canvas-host").getBoundingClientRect().height)) > 200);
R.check("Handy: keine JavaScript-Fehler", merr.length === 0, merr.join(" | "));

// Andere Bereiche bleiben unverändert hell
const plan = await browser.newPage();
await plan.goto(new globalThis.URL("planung.html", URL).href);
R.check("Leitungsplanung nicht vom neuen Design betroffen", await plan.evaluate(() => !document.body.classList.contains("bkb") && getComputedStyle(document.body).backgroundColor !== "rgb(29, 32, 37)"));
R.check("Leitungsplanung verlinkt „bkbCAD X“", (await plan.textContent("#area-drawing")).trim() === "bkbCAD X");

await browser.close();
process.exit(R.finish());
