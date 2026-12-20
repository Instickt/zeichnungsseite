// Browser-Prüfung Schritt 93: Erinnerung „Als Datei speichern“ in allen Bereichen (nach 30 Minuten mit Änderungen),
// „Jetzt als Datei speichern“ lädt die Datei herunter, „In 30 Min. erinnern“ schiebt auf.
import { launch, reporter, URL } from "./helpers.mjs";
const browser = await launch();
const R = reporter();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const later = (min) => page.evaluate((m) => window.__saveReminder.check(Date.now() + m * 60000), min);
const areas = [
  ["2D/3D", "zeichnen.html", async () => { await page.fill("#meta-title", "Erinnerungstest"); await page.press("#meta-title", "Tab"); }],
  ["Leitungsplanung", "planung.html", async () => { await page.selectOption("#pl-unit", "cm"); }],
  ["Kühllast", "kuehllast.html", async () => { const i = page.locator("#kl-form input:visible").first(); await i.fill("12"); await i.press("Tab"); }],
  ["Mindmap", "struktur.html", async () => { await page.$eval("#sm-add-child", (b) => b.click()); await page.waitForTimeout(200); await page.keyboard.type("Thema"); await page.keyboard.press("Enter"); }],
  ["Baugruppen", "baugruppe.html", async () => { await page.evaluate(() => window.__saveReminder.changed()); }],
];
for (const [name, file, change] of areas) {
  await page.goto(new globalThis.URL(file, URL).href);
  await page.waitForLoadState("networkidle");
  await page.waitForFunction(() => !!window.__saveReminder);
  await page.waitForTimeout(2600); // Ladezeit zählt nicht
  R.check(`${name}: ohne Änderung keine Erinnerung`, (await later(31)) === false && !(await page.isVisible("#save-reminder")));
  try { await change(); } catch (e) { R.check(`${name}: Änderung machen`, false, e.message); continue; }
  R.check(`${name}: nach 29 Minuten noch nicht`, (await later(29)) === false);
  const shown = (await later(31)) === true && await page.isVisible("#save-reminder");
  R.check(`${name}: nach 31 Minuten Erinnerung`, shown);
  if (!shown) continue;
  if (name === "2D/3D") await page.screenshot({ path: "test-results/step93-erinnerung.png" });
  await page.click("#save-reminder-later");
  R.check(`${name}: „In 30 Min.“ blendet aus`, !(await page.isVisible("#save-reminder")) && (await later(10)) === false && (await later(31)) === true);
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 15000 }), page.click("#save-reminder-save")]);
  R.check(`${name}: „Jetzt speichern“ lädt Datei (${dl.suggestedFilename()})`, /\.json$/.test(dl.suggestedFilename()));
  R.check(`${name}: danach keine Erinnerung mehr`, !(await page.isVisible("#save-reminder")) && (await later(31)) === false);
}
// Angebote / Rechnungen: eigene Datei und eigene Erinnerung (im offenen Fenster bedienbar)
await page.goto(new globalThis.URL("planung.html", URL).href);
await page.waitForSelector("#pl-panel section");
await page.waitForTimeout(2600);
await page.click("#pl-sales-open");
await page.click("#sl-new-angebot");
const laterS = (m) => page.evaluate((x) => window.__saveReminders.angebote.check(Date.now() + x * 60000), m);
R.check("Angebote: nach 31 Minuten Erinnerung im Fenster", (await laterS(31)) === true && await page.isVisible("#pl-sales #save-reminder-angebote"));
const [dlS] = await Promise.all([page.waitForEvent("download"), page.click("#save-reminder-angebote-save")]);
R.check(`Angebote: Datei gespeichert (${dlS.suggestedFilename()})`, /^angebote-rechnungen-.*\.json$/.test(dlS.suggestedFilename()));
const pS = "test-results/" + dlS.suggestedFilename(); await dlS.saveAs(pS);
R.check("Angebote: danach keine Erinnerung", (await laterS(31)) === false);
await page.evaluate(() => localStorage.removeItem("bkbcadx-sales-docs-v1"));
await page.click("#sl-close"); await page.reload(); await page.waitForSelector("#pl-panel section");
await page.click("#pl-sales-open");
await page.setInputFiles("#sl-file", pS);
await page.waitForTimeout(300);
R.check("Angebote: Datei öffnen stellt das Angebot wieder her", (await page.evaluate(() => JSON.parse(localStorage.getItem("bkbcadx-sales-docs-v1") ?? "[]").length)) === 1);
R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
