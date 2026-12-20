// Browser-Prüfung Schritt 90: Mindmap-Themen mit Termin → Roadmap auf der Startseite; mit einem Bereich verknüpfte
// Themen stehen klein unter „Befehl suchen“ und lassen sich abhaken (dann verschwinden sie, auch in der Mindmap).
import { launch, reporter, BASE } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.env.OUT ?? "/tmp/mm90";
mkdirSync(OUT, { recursive: true });
const b = await launch();
const R = reporter();
const page = await b.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: process.env.OUT ? 2 : 1 });
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const t = (id, text, extra = {}, children = []) => ({ id, text, children, ...extra });
const doc = { app: "bkbcadx-struktur", version: 1, title: "Projekt Beispiel", view: "mindmap", root: t("r", "Projekt Beispiel", {}, [
  t("b1", "Konstruktion", {}, [
    t("a1", "Halteplatte zeichnen", { link: "area:2d", start: "2026-12-14", end: "2026-12-23", status: "arbeit" }),
    t("a2", "Werkstoff mit Kunde klären", { link: "area:2d", status: "offen" }),
    t("a3", "Gehäuse als 3D-Teil", { link: "area:3d", start: "2027-01-07", end: "2027-01-22" }),
  ]),
  t("b2", "Montage", {}, [
    t("a4", "Leitungsweg Büro 1", { link: "area:plan", start: "2027-01-11", end: "2027-02-05" }),
    t("a5", "Kernbohrungen anfragen", { link: "area:plan", status: "offen" }),
    t("a6", "Abnahme vor Ort", { start: "2027-02-22", end: "2027-02-26" }),
  ]),
]) };
// Startseite ohne Mindmap: keine Roadmap
await page.goto(new URL("index.html", BASE).href);
await page.evaluate(() => localStorage.clear());
await page.reload();
R.check("Ohne Mindmap: keine Roadmap auf der Startseite", !(await page.isVisible("#home-roadmap")));
await page.evaluate((d) => localStorage.setItem("bkbcadx.struktur.v1", JSON.stringify(d)), doc);
await page.reload();
await page.waitForSelector("#home-roadmap:not([hidden])");
R.check("Startseite: Roadmap mit allen 4 Themen mit Termin", (await page.locator(".home-road-bar").count()) === 4 && (await page.textContent("#home-roadmap")).includes("Abnahme vor Ort"));
if (process.env.OUT) { await page.locator("#home-roadmap").scrollIntoViewIfNeeded(); await page.locator("#home-roadmap").screenshot({ path: `${OUT}/roadmap.png` }); }
await page.goto(new URL("zeichnen.html#2d", BASE).href);
await page.waitForSelector("#area-todos-chip");
R.check("2D: unter „Befehl suchen“ 2 Punkte aus der Mindmap", (await page.textContent("#area-todos-chip")).includes("2 Punkte"));
await page.click("#area-todos-chip");
R.check("Liste: Halteplatte mit Zeitraum, Werkstoff als Aufgabe", (await page.textContent("#area-todos")).includes("14.12.2026 – 23.12.2026") && (await page.textContent("#area-todos")).includes("Aufgabe"));
if (process.env.OUT) await page.screenshot({ path: `${OUT}/liste-2d.png`, clip: { x: 700, y: 0, width: 700, height: 300 } });
await page.click("#area-todo-a2");
R.check("Abgehakt: Punkt verschwindet, 1 bleibt", (await page.textContent("#area-todos-chip")).includes("1 Punkt") && (await page.locator(".area-todo").count()) === 1);
R.check("In der Mindmap „erledigt“", await page.evaluate(() => JSON.parse(localStorage.getItem("bkbcadx.struktur.v1")).root.children[0].children[1].status === "erledigt"));
await page.click("#area-3d");
await page.waitForFunction(() => document.body.classList.contains("mode-3d"));
await page.waitForTimeout(200);
R.check("3D: eigener Punkt (Gehäuse)", (await page.textContent("#area-todos-chip")).includes("1 Punkt"));
await page.goto(new URL("planung.html", BASE).href);
await page.waitForSelector("#area-todos-chip");
R.check("Leitungsplanung: 2 Punkte", (await page.textContent("#area-todos-chip")).includes("2 Punkte"));
await page.goto(new URL("baugruppe.html", BASE).href);
await page.waitForTimeout(500);
R.check("Baugruppen ohne verknüpfte Themen: nichts angezeigt", (await page.locator("#area-todos-chip").count()) === 0);
R.check("Keine Fehler in der Konsole", errs.length === 0, errs.join(" | "));
await b.close();
process.exit(R.finish());
