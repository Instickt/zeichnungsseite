// Browser-Prüfung: Betreiber-Seite (nur Entwicklungsserver) speichert das Wasserzeichen ins Projekt
import { launch, reporter, URL } from "./helpers.mjs";
import { readFileSync, existsSync, writeFileSync, rmSync } from "node:fs";
const browser = await launch();
const R = reporter();
const cfgPath = "public/wasserzeichen/config.json";
const backup = readFileSync(cfgPath);
const logoPath = "public/wasserzeichen/logo.png";
const logoBackup = existsSync(logoPath) ? readFileSync(logoPath) : null;
try {
  const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(new globalThis.URL("betreiber.html", URL).href);
  await page.waitForSelector("#wm-preview svg");
  R.check("Betreiber-Seite lädt aktuelles Wasserzeichen", (await page.textContent("#wm-file-info")).includes("logo.png") || (await page.inputValue("#wm-text")) !== "");
  await page.check('input[name="type"][value="image"]');
  await page.setInputFiles("#wm-file", "tests/e2e/assets/test-logo.png");
  await page.selectOption("#wm-pos", "top-right");
  await page.fill("#wm-opacity", "40");
  await page.dispatchEvent("#wm-opacity", "input");
  await page.waitForSelector('#wm-preview [data-watermark="image"]');
  R.check("Vorschau zeigt hochgeladenes Logo", true);
  await page.screenshot({ path: "test-results/step6-betreiber.png" });
  await page.click("#btn-save");
  await page.waitForFunction(() => document.querySelector("#admin-msg").textContent.includes("Gespeichert"));
  const saved = JSON.parse(readFileSync(cfgPath, "utf8"));
  R.check("config.json wurde ins Projekt geschrieben", saved.type === "image" && saved.position === "top-right" && saved.opacity === 0.4, JSON.stringify(saved));
  R.check("Logo wurde als public/wasserzeichen/logo.png gespeichert", existsSync("public/wasserzeichen/logo.png"));
  // App lädt jetzt das Logo
  const app = await browser.newPage();
  await app.goto(URL);
  await app.waitForFunction(() => window.__app.getWatermark() !== null);
  const t = await app.evaluate(() => window.__app.getWatermark().config.type);
  R.check("Zeichen-App verwendet danach das neue Logo", t === "image");
  // Fremder Rechner: Anfrage nicht von localhost -> abgelehnt (simuliert über Header ist nicht möglich; daher Prüfung des Produktions-Builds)
  R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
} finally {
  // Ursprungszustand wiederherstellen
  writeFileSync(cfgPath, backup);
  if (logoBackup) writeFileSync(logoPath, logoBackup);
  else rmSync(logoPath, { force: true });
}
await browser.close();
process.exit(R.finish());
