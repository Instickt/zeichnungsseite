// Browser-Prüfung Schritt 64: Skizze auf einer schrägen Fläche (Seite eines Sechsecks) – anlegen und ausschneiden.
import { launch, openApp, reporter } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1440, height: 900 } });
await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForSelector("svg.drawing-svg");
const idle = () => page.evaluate(() => window.__app.ws3d.idle());
const props = async () => { await idle(); return page.evaluate(() => window.__app.ws3d.last?.props ?? null); };
await page.click("#area-3d"); await page.waitForFunction(() => window.__app.ws3d?.isOpen); await page.waitForSelector("#w3-create"); await idle();
const toScreen = (u, v) => page.evaluate(([u, v]) => { const s = document.querySelector("#w3-skg") ?? document.querySelector("#w3-sksvg"); const p = new DOMPoint(u, -v).matrixTransform(s.getScreenCTM()); return { x: p.x, y: p.y }; }, [u, v]);
// Sechseck SW 40 (Seite 23,09), 10 hoch
await page.click("#w3-sk-ngon");
await page.fill("#w3-ngon-sw", "40");
let p = await toScreen(50, 50); await page.mouse.click(p.x, p.y); await idle();
await page.fill("#w3-height", "10"); await page.press("#w3-height", "Enter"); await idle();
if (await page.isVisible("#w3-create")) await page.click("#w3-create"); await idle();
const V0 = (await props()).volume;
R.check("Sechskant SW 40 × 10", Math.abs(V0 - Math.sqrt(3) / 2 * 1600 * 10) < 1, String(V0));
// schräge Seite antippen (Normale x>0, y>0)
const ok = await page.evaluate(() => {
  const ws = window.__app.ws3d, m = ws.last.mesh;
  for (const g of m.faceGroups) { const i = m.triangles[g.start] * 3; if (m.normals[i] > 0.8 && m.normals[i + 1] > 0.4) { ws.onPick(g.faceId, { x: m.vertices[i], y: m.vertices[i + 1], z: m.vertices[i + 2] }, { x: m.normals[i], y: m.normals[i + 1], z: m.normals[i + 2] }); return true; } }
  return false;
});
R.check("Schräge Seite angetippt", ok);
await page.waitForSelector("#w3-sketch-here");
R.check("„Neue Skizze auf dieser Fläche“ ist möglich", !(await page.isDisabled("#w3-sketch-here")));
await page.click("#w3-sketch-here"); await idle();
R.check("Skizze liegt auf der schrägen Fläche", (await page.textContent("#w3-sk-plane")).includes("schräge Fläche"));
// Fläche ist 23,09 breit (u) und 10 hoch (v): Rechteck 10 × 4 mittig ausschneiden, 2 tief
const a = await page.evaluate(() => { const s = document.querySelector("#w3-skg"); return !!s; });
R.check("Zeichenfeld auf dem Teil sichtbar", a);
const sc = (u, v) => page.evaluate(([u, v]) => { const s = document.querySelector("#w3-skg"); const q = new DOMPoint(u, -v).matrixTransform(s.getScreenCTM()); return { x: q.x, y: q.y }; }, [u, v]);
const s1 = await sc(7, 3), s2 = await sc(17, 7);
await page.mouse.move(s1.x, s1.y); await page.mouse.down(); await page.mouse.move(s2.x, s2.y, { steps: 6 }); await page.mouse.up(); await idle();
const sh = await page.evaluate(() => { const m = window.__app.editor.project.model3d; return JSON.parse(JSON.stringify(m.features.at(-1).shapes)); });
R.check("Rechteck 10 × 4 auf der schrägen Fläche gezeichnet", sh.length === 1 && sh[0].w === "10" && sh[0].h === "4", JSON.stringify(sh));
await page.screenshot({ path: "test-results/step64-skizze-schraeg.png" });
await page.selectOption("#w3-operation", "cut"); await idle();
await page.fill("#w3-height", "2"); await page.press("#w3-height", "Enter");
const V1 = (await props()).volume;
await page.click("#w3-sk-done").catch(() => {});
await idle();
R.check("Ausgeschnitten 10 × 4 × 2 = 80 mm³ senkrecht zur schrägen Fläche", Math.abs(V0 - V1 - 80) < 0.01, `ΔV ${(V0 - V1).toFixed(3)}`);
await page.screenshot({ path: "test-results/step64-ausgeschnitten.png" });
R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
