// Browser-Prüfung Schritt 88: „Verbinden“ zeigt Geräte ohne Leitung und offene Enden (blinkend), „Geräte“ öffnet eine Übersicht.

import { launch, reporter, URL } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.env.SHOTS ?? "test-results/plan";
mkdirSync(OUT, { recursive: true });
const browser = await launch();
const R = reporter();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(new globalThis.URL("planung.html", URL).href);
await page.waitForSelector("#pl-panel section");
await page.evaluate(() => indexedDB.deleteDatabase("zeichnungsseite-planung"));
await page.reload();
await page.waitForSelector("#pl-panel section");
const shot = (name) => page.screenshot({ path: `${OUT}/${name}.png` });
const proj = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.project)));
const pg = async () => { const p = await proj(); return p.pages.find((x) => x.id === p.activePageId); };
const scr = (px, py) => page.evaluate(([x, y]) => {
  const c = window.__plan.canvas, r = document.getElementById("pl-canvas-host").querySelector("svg.drawing-svg").getBoundingClientRect();
  const s = c.viewport.toScreen({ x, y });
  return { x: r.left + s.x, y: r.top + s.y };
}, [px * 10, -py * 10]);
const clickPx = async (px, py) => { const p = await scr(px, py); await page.mouse.click(p.x, p.y); };
await page.uncheck("#pl-snap");
const los = async () => { if (await page.isVisible("#kt-go")) await page.click("#kt-go"); }; // Fenster „Was möchtest du zeichnen?“ schließen, es liegt über dem Plan

// Grundriss und Maßstab wie in Schritt 69
await page.setInputFiles("#pl-file-bg", "tests/e2e/assets/grundriss-eg.png");
await page.waitForFunction(() => window.__plan.editor.page.background !== null);
await page.waitForTimeout(300);
const raw = (px, py) => page.evaluate(([x, y]) => { const c = window.__plan.canvas, r = document.getElementById("pl-canvas-host").querySelector("svg.drawing-svg").getBoundingClientRect(); const s = c.viewport.toScreen({ x, y }); return { x: r.left + s.x, y: r.top + s.y }; }, [px, -py]);
await page.click('[data-ptool="calibrate"]');
{ const a = await raw(100, 1120), b = await raw(1100, 1120); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 5 }); await page.mouse.up(); }
await page.fill("#pl-cal-len", "10");
await page.click("#pl-cal-ok");
let p;
const OUTP = process.env.SHOTS ? OUT : null;
// ---------- Geräte-Übersicht ----------
await page.click("#pl-devices");
R.check("„Geräte“ öffnet die Übersicht mit den Gerätearten für Klima", await page.isVisible("#pl-devlist") && !!(await page.$("#pl-dev-aussengeraet")) && !!(await page.$("#pl-dev-wandgeraet")) && !!(await page.$("#pl-dev-kondensatpumpe")) && !(await page.$("#pl-dev-waermepumpe")));
R.check("Rechts: Hinweisbild „So geht’s: Geräte“", await page.isVisible("#pl-cmdhelp[data-cmd=devices]") && (await page.locator("#pl-cmdhelp svg animate, #pl-cmdhelp svg animateTransform").count()) > 0);
if (OUTP) await page.screenshot({ path: `${OUT}/geraete-liste.png` });
await page.click("#pl-dev-aussengeraet");
R.check("Kachel gewählt: Übersicht zu, Gerät-Werkzeug aktiv", !(await page.isVisible("#pl-devlist")) && (await page.getAttribute('[data-ptool="device"]', "aria-pressed")) === "true");
await clickPx(1700, 820);
await page.waitForSelector("#pl-mm:not([hidden])");
await page.keyboard.press("Escape");
await page.click("#pl-devices");
await page.click("#pl-dev-wandgeraet");
await clickPx(700, 300);
await page.waitForTimeout(150);
await page.keyboard.press("Escape");
await page.click("#pl-devices");
await page.click("#pl-dev-kondensatpumpe");
await clickPx(700, 500);
await page.waitForTimeout(150);
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
p = await pg();
R.check("Drei Geräte gesetzt (AG, WG, KP)", p.elements.filter((e) => e.type === "device").map((e) => e.kind).sort().join() === "aussengeraet,kondensatpumpe,wandgeraet", JSON.stringify(p.elements.map((e) => e.kind)));

// ---------- Verbinden ----------
await page.click('[data-ptool="select"]');
await page.click("#pl-connect");
R.check("„Verbinden“: aktiv, Meldung nennt AG und WG, nicht die Kondensatpumpe", (await page.getAttribute("#pl-connect", "aria-pressed")) === "true" && await page.isVisible("#pl-connect-bar") && (await page.textContent("#pl-connect-bar")).includes("2 Geräte ohne Leitung") && !(await page.textContent("#pl-connect-bar")).includes("KP"), await page.textContent("#pl-connect-bar"));
R.check("Beide Geräte rot umrandet (blinkend)", (await page.locator(".pl-connect-dev .pl-connect-pulse").count()) === 2);
R.check("Rechts: Hinweisbild „So geht’s: Verbinden“", await page.isVisible("#pl-cmdhelp[data-cmd=connect]"));
// Leitung vom Außengerät ins Leere: AG verbunden, offenes Ende blinkt
await page.click('[data-ptool="pipe"]');
await page.selectOption("#tpl-pipe-kind", "kaelte-saug");
await los();
await clickPx(1700, 820); await clickPx(1200, 820);
await page.click("#pl-poly-done");
await page.waitForSelector("#pl-mm-apply");
await page.click("#pl-mm-none");
await page.click('[data-ptool="select"]');
R.check("Nach der Leitung: nur noch das Wandgerät ohne Leitung, ein offenes Ende blinkt", (await page.textContent("#pl-connect-bar")).includes("1 Gerät ohne Leitung") && (await page.locator(".pl-connect-end").count()) === 1, await page.textContent("#pl-connect-bar"));
if (OUTP) await page.screenshot({ path: `${OUT}/verbinden.png` });
await page.keyboard.press("Escape");
R.check("Esc beendet die Prüfung", (await page.getAttribute("#pl-connect", "aria-pressed")) === "false" && !(await page.isVisible("#pl-connect-bar")) && (await page.locator(".pl-connect-pulse").count()) === 0);
// Leitung bis zum Wandgerät weiterziehen → alles verbunden
await page.click('[data-ptool="pipe"]');
await los();
await clickPx(1200, 820); await clickPx(700, 300);
if (await page.isVisible("#pl-poly-done")) await page.click("#pl-poly-done"); // am Gerät endet die Leitung von selbst
await page.waitForTimeout(200);
if (await page.isVisible("#pl-mm-none")) await page.click("#pl-mm-none");
await page.click('[data-ptool="select"]');
await page.click("#pl-connect");
await page.waitForTimeout(200);
R.check("Alles verbunden: Meldung, Prüfung schaltet sich ab", (await page.textContent("#toast")).includes("Alles verbunden") && (await page.getAttribute("#pl-connect", "aria-pressed")) === "false", await page.textContent("#toast"));
R.check("Keine Fehler in der Konsole", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
