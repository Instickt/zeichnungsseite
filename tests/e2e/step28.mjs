// Browser-Prüfung Schritt 28: Kühllast-Werkzeug
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { launch, reporter, URL } from "./helpers.mjs";
const browser = await launch();
const R = reporter();
const errors = [];
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("dialog", (d) => d.accept());
await page.goto(new globalThis.URL("kuehllast.html", URL).href);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("#kl-sec-required");
mkdirSync("test-results/kuehllast", { recursive: true });

R.check("Button „Kühllast berechnen“ vorhanden", (await page.textContent("#kl-calc")) === "Kühllast berechnen");
R.check("Pflicht- und optionale Angaben gekennzeichnet", (await page.locator(".kl-badge.kl-pflicht").count()) >= 1 && (await page.locator(".kl-badge.kl-optional").count()) >= 5);
R.check("Optionale Gruppen anfangs zugeklappt", (await page.locator("details.kl-group[open]").count()) === 0);
await page.click("#kl-calc");
R.check("Ohne Pflichtangaben kein Ergebnis", (await page.evaluate(() => window.__kl.result)) === null);

await page.fill("#kl-area", "25");
await page.fill("#kl-height", "2,7");
await page.check("#kl-ext-S");
await page.fill("#kl-win-0-n", "2");
await page.fill("#kl-win-0-w", "1,2");
await page.fill("#kl-win-0-h", "1,4");
await page.check("#kl-shading-nein");
await page.fill("#kl-persons", "2");
await page.click("#kl-calc");
const r1 = await page.evaluate(() => window.__kl.result);
R.check("Berechnung nur mit Pflichtangaben möglich", r1?.ok === true && r1.total > 0, r1 ? `${Math.round(r1.total)} W` : "");
R.check("Volumen aus Fläche × Höhe", Math.abs(r1.volume - 67.5) < 1e-9);
R.check("Ergebnis als erste Orientierung", (await page.textContent("#kl-quality")).includes("Erste Orientierung"));
R.check("Kühllast und erforderliche Kühlleistung getrennt in kW", (await page.textContent("#kl-total")).includes("kW") && (await page.textContent("#kl-required")).includes("kW"));
R.check("Hinweis Gerätenennleistung sichtbar", (await page.textContent(".kl-device")).includes("Nennleistung"));
R.check("Annahmen und fehlende Angaben angezeigt", (await page.locator("#kl-assumptions li").count()) >= 5 && (await page.locator("#kl-missing li").count()) >= 4);
R.check("Keine Normkonformität behauptet", (await page.textContent("#kl-result")).includes("nicht nach VDI 2078 geprüft"));
await page.screenshot({ path: "test-results/kuehllast/pflicht.png" });

// Fehlende Angabe ergänzen
await page.locator("#kl-missing li", { hasText: "Geräte" }).locator("button").click();
R.check("„ergänzen“ öffnet die passende Gruppe", await page.evaluate(() => document.getElementById("kl-g-internal").open));
await page.fill("#kl-devicesW", "300");
R.check("Änderung markiert Ergebnis als veraltet", await page.isVisible("#kl-stale"));
await page.click("#kl-calc");
const r2 = await page.evaluate(() => window.__kl.result);
R.check("Geräte erhöhen die Kühllast um 300 W", Math.abs(r2.total - r1.total - 300) < 1e-6);
await page.check("#kl-shading-ja");
await page.click("#kl-g-window summary");
await page.selectOption("#kl-shading-type", "aussen-lamellen");
await page.click("#kl-calc");
const r3 = await page.evaluate(() => window.__kl.result);
R.check("Sonnenschutz senkt die Kühllast", r3.total < r2.total);

// PDF und Bericht
const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#kl-pdf")]);
await dl.saveAs("test-results/kuehllast/bericht.pdf");
const txt = execFileSync("pdftotext", ["test-results/kuehllast/bericht.pdf", "-"]).toString();
R.check("PDF enthält Ergebnis, Annahmen, Quellen", txt.includes("Kühllast des Raums") && txt.includes("Verwendete Annahmen") && txt.includes("VDI 2078"));
R.check("PDF ohne Logo: kein Bild, kein Wasserzeichen, kein Programmname", !readFileSync("test-results/kuehllast/bericht.pdf", "latin1").includes("/Subtype /Image") && !txt.includes("Zeichnungsseite") && !txt.includes("bkbCAD"));
const [dl2] = await Promise.all([page.waitForEvent("download"), page.click("#kl-html")]);
await dl2.saveAs("test-results/kuehllast/bericht.html");
const html = readFileSync("test-results/kuehllast/bericht.html", "utf8");
R.check("HTML-Bericht mit Eingaben, ohne Wasserzeichen", !html.includes("wasserzeichen") && !html.includes("firmenlogo") && html.includes("Raumfläche") && html.includes("300 W"));

// Eigenes Logo: Kasten im Formular, Bericht mit Logo oben rechts
R.check("Formular: Kasten „Dein Logo im Bericht“ mit Knopf zum Hochladen", await page.isVisible("#kl-brand") && (await page.textContent("#kl-brand-btn")).includes("Logo hochladen"));
await page.click("#kl-brand-btn");
await page.waitForSelector("#brand-dlg[open]");
await page.setInputFiles("#brand-logo", "tests/e2e/assets/test-logo.png");
await page.waitForSelector("#brand-prev img");
await page.fill("#brand-name", "Muster Kälte GmbH"); await page.press("#brand-name", "Tab");
await page.click("#brand-close");
await page.waitForSelector("#kl-brand img");
R.check("Formular zeigt das hochgeladene Logo", (await page.textContent("#kl-brand-btn")).includes("Logo ändern"));
await page.screenshot({ path: "test-results/kuehllast/logo-formular.png" });
const [dl4] = await Promise.all([page.waitForEvent("download"), page.click("#kl-pdf")]);
await dl4.saveAs("test-results/kuehllast/bericht-logo.pdf");
const txt4 = execFileSync("pdftotext", ["test-results/kuehllast/bericht-logo.pdf", "-"]).toString();
const raw4 = readFileSync("test-results/kuehllast/bericht-logo.pdf", "latin1");
R.check("PDF mit Logo: Bild eingebettet, Firmenname im Text", raw4.includes("/Subtype /Image") && txt4.includes("Muster Kälte GmbH"), txt4.slice(0, 200));
execFileSync("pdftoppm", ["-png", "-r", "80", "-f", "1", "-l", "1", "-singlefile", "test-results/kuehllast/bericht-logo.pdf", "test-results/kuehllast/bericht-logo"]);
const blue = execFileSync("python3", ["-I", "-c", `
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert("RGB"); w, h = im.size
box = im.crop((int(w*0.6), 0, w, int(h*0.12)))
print(sum(1 for p in box.getdata() if p[2] > 130 and p[0] < 80 and p[1] < 130))
`, "test-results/kuehllast/bericht-logo.png"]).toString().trim();
R.check("PDF mit Logo: Logo oben rechts auf Seite 1", Number(blue) > 100, blue);
const [dl5] = await Promise.all([page.waitForEvent("download"), page.click("#kl-html")]);
await dl5.saveAs("test-results/kuehllast/bericht-logo.html");
const html5 = readFileSync("test-results/kuehllast/bericht-logo.html", "utf8");
R.check("HTML-Bericht mit Logo oben rechts", html5.includes('id="firmenlogo"') && html5.includes("data:image/png;base64,"));
R.check("Webseite bleibt unverändert (oben „bkbCAD X“)", (await page.textContent(".bkb-titlebar .brand-name")).trim() === "bkbCAD X");
await page.evaluate(() => localStorage.removeItem("bkbcadx-company-v1"));

// Speichern und wieder öffnen
const [dl3] = await Promise.all([page.waitForEvent("download"), page.click("#kl-save")]);
await dl3.saveAs("test-results/kuehllast/raum.kuehllast.json");
const saved = JSON.parse(readFileSync("test-results/kuehllast/raum.kuehllast.json", "utf8"));
R.check("Datei enthält Eingaben und Ergebnis", saved.input.area === 25 && saved.result?.total > 0);
await page.click("#kl-new");
R.check("Neu leert die Eingaben", (await page.inputValue("#kl-area")) === "" && (await page.evaluate(() => window.__kl.result)) === null);
await page.setInputFiles("#kl-file", "test-results/kuehllast/raum.kuehllast.json");
await page.waitForFunction(() => window.__kl.result?.ok);
R.check("Öffnen stellt Eingaben und Ergebnis wieder her", (await page.inputValue("#kl-area")) === "25" && Math.abs((await page.evaluate(() => window.__kl.result.total)) - r3.total) < 1e-6);
await page.reload();
await page.waitForSelector("#kl-sec-required");
R.check("Autospeicher im Browser", (await page.inputValue("#kl-area")) === "25");

// Verknüpfungen
const p2 = await browser.newPage({ viewport: { width: 1400, height: 900 } });
await p2.goto(new globalThis.URL("planung.html", URL).href);
R.check("Kühllast ist eigener Hauptbereich in der Kopfleiste", (await p2.textContent("#area-cooling")).includes("Kühllast") && (await p2.locator(".toolbar #pl-cooling").count()) === 0);
await p2.click("#area-cooling");
await p2.waitForSelector("#kl-calc");
R.check("Link öffnet das Kühllast-Werkzeug", p2.url().includes("kuehllast.html"));

// Mobil
const m = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
await m.goto(new globalThis.URL("kuehllast.html", URL).href);
await m.waitForSelector("#kl-sec-required");
R.check("Mobil: kein waagerechtes Scrollen", await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
await m.screenshot({ path: "test-results/kuehllast/mobil.png", fullPage: false });

R.check("Keine Fehler in der Konsole", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
