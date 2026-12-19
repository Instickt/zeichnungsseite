// Browser-Prüfung Schritt 81: Muster Schritt für Schritt im Fenster an der Maus – Vorlage am Teil antippen
// (hervorgehoben), Art wählen, Anzahl/Abstand mit goldener Vorschau, Kopien übernehmen Senkung; Hinweisbild rechts.
import { launch, openApp, reporter } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.env.OUT ?? "/tmp/w3-81";
mkdirSync(OUT, { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 }, deviceScaleFactor: process.env.OUT ? 2 : 1 });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const idle = async () => { await page.evaluate(() => window.__app.ws3d.idle()); await page.waitForTimeout(60); await page.evaluate(() => window.__app.ws3d.idle()); };
const setField = async (sel, value) => { await page.fill(sel, value); await page.press(sel, "Enter"); await idle(); };
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
const vol = () => page.evaluate(() => window.__app.ws3d.last.props.volume);
await page.click("#area-3d");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
await page.waitForSelector("#w3-create");
await idle();
const toSk = (u, v) => page.evaluate(([u, v]) => { const s = document.querySelector("#w3-skg"); const p = new DOMPoint(u, -v).matrixTransform(s.getScreenCTM()); return { x: p.x, y: p.y }; }, [u, v]);
await page.click("#w3-sk-rect");
{ const a = await toSk(0, 0), b = await toSk(120, 80); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up(); await idle(); }
await setField("#w3-bar-height", "20");
const host = await page.evaluate(() => { const r = window.__app.ws3d.viewHost.getBoundingClientRect(); return { x: r.left, y: r.top }; });
const scr = async (p) => { const s = await page.evaluate((p) => window.__app.ws3d.viewer.toScreen(p), p); return { x: host.x + s.x, y: host.y + s.y }; };
const v0 = await vol();
// Bohrung Ø6 mit Kegelsenkung Ø12 bei 20/20
let s = await scr([20, 20, 20]);
await page.mouse.click(s.x, s.y); await idle();
await page.click("#w3-fp-hole"); await idle();
await setField("#w3-diameter", "6");
await page.selectOption("#w3-sink", "cs"); await idle();
await setField("#w3-csd", "12");
await setField("#w3-csa", "90");
const v1 = await vol();
const one = v0 - v1;
R.check("Vorlage: Bohrung mit Kegelsenkung berechnet", one > Math.PI * 9 * 20, String(one));
await page.click("#w3-pl-done"); await idle();

// Muster oben anklicken → Fenster an der Maus, Schritt 1
await page.click("[data-add3d=pattern]"); await idle();
R.check("Fenster an der Maus: „Muster – Schritt 1 von 3“", await page.isVisible("#w3-patwiz") && (await page.textContent("#w3-patwiz")).includes("Schritt 1 von 3"));
const btnBox = await page.locator("[data-add3d=pattern]").boundingBox(), win = await page.locator("#w3-patwiz").boundingBox();
R.check("Fenster steht nahe am Klickpunkt", Math.abs(win.x - btnBox.x) < 120, JSON.stringify([btnBox.x, win.x]));
R.check("Rechts: Hinweisbild „Muster“ mit Animation", (await page.textContent("#w3-guide .pl-guide-step.now")).includes("Muster") && await page.locator("#w3-guide .pl-guide-step.now svg animate").count() > 0);
await shot("01-schritt1");
// Vorlage am Teil antippen: auf die Senkung (Kegel) klicken
const faces = await page.evaluate(() => window.__app.ws3d.last.featureFaces);
const hid = await page.evaluate(() => window.__app.ws3d.model.features.find((f) => f.type === "hole").id);
let picked = false;
for (const a of [135, 90, 180, 45, 225]) {
  const t = (a * Math.PI) / 180, p = [20 + 4.5 * Math.cos(t), 20 + 4.5 * Math.sin(t), 18.5];
  s = await scr(p);
  await page.mouse.click(s.x, s.y); await idle();
  if (await page.evaluate(() => window.__app.ws3d.patWiz?.step === 2)) { picked = true; break; }
}
R.check("Bohrung am Teil angetippt → Schritt 2, Vorlage gewählt", picked && (await page.evaluate(() => window.__app.ws3d.patWiz.source)) === hid, JSON.stringify(faces[hid]));
if (!picked) await page.click(`#w3-pw-src-${hid}`);
R.check("Vorlage am Teil hervorgehoben", await page.evaluate((id) => { const v = window.__app.ws3d.viewer; return !!v.featureMark && v.featureKey === (window.__app.ws3d.last.featureFaces[id] ?? []).join(","); }, hid));
R.check("Schritt 2: rechteckig oder rund", await page.isVisible("#w3-pw-rect") && await page.isVisible("#w3-pw-circ"));
await page.click("#w3-pw-rect"); await idle();
await page.fill("#w3-pw-nx", "3"); await page.fill("#w3-pw-dx", "30"); await page.fill("#w3-pw-ny", "2"); await page.fill("#w3-pw-dy", "25");
await page.waitForTimeout(100);
const copies = Number(await page.getAttribute("#w3-patsvg", "data-copies"));
R.check("Vorschau: 5 goldene Umrisse für die Kopien", copies === 5 && (await page.locator("#w3-patsvg .w3-pat-copy").count()) === 5, String(copies));
R.check("Fenster zeigt „6 Stück insgesamt“", (await page.textContent("#w3-pw-info")).includes("6 Stück"));
R.check("Vorschau ändert das Teil noch nicht", Math.abs((await vol()) - v1) < 1e-6 && !(await page.evaluate(() => window.__app.ws3d.model.features.some((f) => f.type === "pattern"))));
await shot("02-vorschau-gold");
await page.click("#w3-pw-ok"); await idle();
const v2 = await vol();
R.check("Muster erstellt: 6 Bohrungen, jede mit Senkung (Volumen = 6 × Vorlage)", Math.abs((v0 - v2) - 6 * one) < 0.05, `${(v0 - v2).toFixed(3)} vs ${(6 * one).toFixed(3)}`);
R.check("Fenster zu, Muster rechts änderbar", !(await page.isVisible("#w3-patwiz")) && await page.isVisible("#w3-countX"));
await shot("03-muster-fertig");
// Rund über die Bohrung rechts: „Diese Bohrung vervielfachen“ → direkt Schritt 2
await page.evaluate((id) => { const ws = window.__app.ws3d; ws.selected = id; ws.render(); }, hid); await idle();
await page.click("#w3-hole-pattern"); await idle();
R.check("„Diese Bohrung vervielfachen“: Fenster startet bei Schritt 2", (await page.textContent("#w3-patwiz")).includes("Schritt 2 von 3"));
await page.click("#w3-pw-circ");
await page.fill("#w3-pw-n", "4"); await page.fill("#w3-pw-cx", "60"); await page.fill("#w3-pw-cy", "40");
await page.waitForTimeout(100);
R.check("Kreismuster-Vorschau: 3 Kopien", Number(await page.getAttribute("#w3-patsvg", "data-copies")) === 3);
await shot("04-kreis-vorschau");
await page.keyboard.press("Escape");
R.check("Esc bricht ab, nichts angelegt", !(await page.isVisible("#w3-patwiz")) && (await page.evaluate(() => window.__app.ws3d.model.features.filter((f) => f.type === "pattern").length)) === 1);
R.check("Keine Fehler in der Konsole", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
