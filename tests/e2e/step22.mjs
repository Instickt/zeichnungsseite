// Browser-Prüfung Schritt 22: lokaler Assistent
import { launch, reporter, URL } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
mkdirSync("test-results/plan", { recursive: true });
const browser = await launch();
const R = reporter();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const requests = [];
page.on("request", (r) => requests.push(r.url()));
await page.goto(new globalThis.URL("planung.html", URL).href);
await page.waitForSelector("#pl-panel section");
await page.evaluate(() => indexedDB.deleteDatabase("zeichnungsseite-planung"));
await page.reload();
await page.waitForSelector("#pl-panel section");
await page.click("#pl-assist-open");
await page.waitForSelector("#pl-assist[open]");
R.check("Leeres Projekt: nächster Schritt = Plan laden", (await page.textContent("#pl-assist-next")).includes("Hallenplan laden"));
R.check("Hinweis: lokal, ergänzt nichts, nicht geprüft", (await page.textContent("#pl-assist")).includes("nur auf diesem Gerät") && (await page.textContent("#pl-assist")).includes("nicht für geprüft"));
await page.click("#pl-assist-close");

await page.evaluate(() => window.__plan.editor.commit("Bestand", (p) => {
  p.meta.name = "Halle Ost"; p.meta.object = "Weg 1";
  p.pages[0].elements.push(
    { id: "g1", type: "device", at: { x: 2000, y: 1000 }, rotation: 0, kind: "wandgeraet", label: "WG 1", model: "", width: null, depth: null, mountHeight: null, mountReference: "", color: "#1565c0", note: "" },
    { id: "k1", type: "pipe", points: [{ x: 2000, y: 1000 }, { x: 6000, y: 1000 }], kind: "kondensat", label: "", color: "#00838f", diameter: 20, dimension: "", material: "", insulation: "", flow: "none", heights: { start: 2400, end: 2500, vertical: null, reference: "" }, deviceId: "g1", endDeviceId: null },
  );
}));
await page.click("#pl-assist-open");
await page.waitForSelector("#pl-assist[open]");
const t = await page.textContent("#pl-assist");
R.check("Steigende Kondensatleitung wird als „prüfen“ gemeldet", t.includes("steigt"));
R.check("Fehlende Kältemittelleitung am Wandgerät als Tipp", t.includes("keine Kältemittelleitung"));
// Zeigen: springt zur Leitung und fokussiert das Höhenfeld
await page.evaluate(() => [...document.querySelectorAll("#pl-assist li")].find((li) => li.textContent.includes("steigt")).querySelector("button").click());
await page.waitForTimeout(200);
R.check("„Zeigen“ wählt die Leitung aus und öffnet das passende Feld", (await page.evaluate(() => window.__plan.editor.selection)) === "k1" && (await page.evaluate(() => document.activeElement?.id)) === "el-h-end");
await page.screenshot({ path: "test-results/plan/assistent-zeigen.png" });
// Höhe korrigieren -> Meldung verschwindet
await page.fill("#el-h-end", "2,3"); await page.press("#el-h-end", "Enter");
await page.click("#pl-assist-open");
await page.waitForSelector("#pl-assist[open]");
R.check("Nach Korrektur verschwindet die Meldung", !(await page.textContent("#pl-assist")).includes("steigt"));
await page.screenshot({ path: "test-results/plan/assistent.png" });
const base = new globalThis.URL(URL);
const foreign = requests.filter((u) => !u.startsWith("data:") && !u.startsWith("blob:") && new globalThis.URL(u).host !== base.host);
R.check("Assistent ohne Anfragen an fremde Server", foreign.length === 0, foreign.join(", "));
R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
