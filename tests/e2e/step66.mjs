// Browser-Prüfung Schritt 66: Hilfsebenen – parallel zur Fläche ins Teil (Hohlraum) und durch die Achse (mit Winkel).
import { launch, openApp, reporter } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 } });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const idle = () => page.evaluate(() => window.__app.ws3d.idle());
const setField = async (sel, value) => { await page.fill(sel, value); await page.press(sel, "Enter"); await idle(); };
const props = async () => { await idle(); return page.evaluate(() => window.__app.ws3d.last?.props ?? null); };
const lastStatus = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__app.ws3d.last.status.at(-1))));
const toScreen = (u, v) => page.evaluate(([u, v]) => { const s = document.querySelector("#w3-skg") ?? document.querySelector("#w3-sksvg"); const p = new DOMPoint(u, -v).matrixTransform(s.getScreenCTM()); return { x: p.x, y: p.y }; }, [u, v]);
const sc = (u, v) => page.evaluate(([u, v]) => { const s = document.querySelector("#w3-skg"); const q = new DOMPoint(u, -v).matrixTransform(s.getScreenCTM()); return { x: q.x, y: q.y }; }, [u, v]);
const drag = async (a, b) => { await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up(); await idle(); };
const pickFace = (test) => page.evaluate((test) => {
  const ws = window.__app.ws3d, m = ws.last.mesh, f = new Function("n", `return ${test}`);
  for (const g of m.faceGroups) { const i = m.triangles[g.start] * 3; const n = [m.normals[i], m.normals[i + 1], m.normals[i + 2]]; if (f(n)) { ws.onPick(g.faceId, { x: m.vertices[i], y: m.vertices[i + 1], z: m.vertices[i + 2] }, { x: n[0], y: n[1], z: n[2] }); return g.faceId; } }
  return null;
}, test);

await page.click("#area-3d");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
await page.waitForSelector("#w3-create");
await idle();
// --- Teil 1: Quader 60 × 40 × 20, Ebene 5 mm unter der Oberseite, Hohlraum 20 × 10 × 6 darunter ---
await page.click("#w3-sk-rect");
await drag(await toScreen(0, 0), await toScreen(60, 40));
await setField("#w3-height", "20");
if (await page.isVisible("#w3-create")) await page.click("#w3-create"); await idle();
const V0 = (await props()).volume;
R.check("Quader 60 × 40 × 20", Math.abs(V0 - 48000) < 0.5, String(V0));
R.check("Oberseite angetippt", (await pickFace("n[2] > 0.99")) !== null);
await page.waitForSelector("#w3-fp-plane");
await page.click("#w3-fp-plane"); await idle();
R.check("Ebene angelegt, Abstand wird abgefragt", await page.isVisible("#w3-offset") && (await page.textContent("#w3-pl-help")).includes("ins Teil"));
await setField("#w3-offset", "-5");
const pl = await page.evaluate(() => { const ws = window.__app.ws3d, f = ws.model.features.at(-1); return { st: ws.last.status.at(-1).ok, fr: ws.last.planes?.[f.id] }; });
R.check("Ebene liegt 5 mm unter der Oberseite (z = 15)", pl.st && Math.abs(pl.fr.origin[2] - 15) < 1e-6 && pl.fr.normal[2] > 0.999, JSON.stringify(pl.fr));
R.check("Volumen unverändert (Hilfsebene ändert nichts)", Math.abs((await props()).volume - V0) < 1e-6);
R.check("Ebene wird gezeigt, Teil ist dort aufgeschnitten", await page.evaluate(() => { const v = window.__app.ws3d.viewer; return !!v.scene.getObjectByName("aux-plane") && v.clipOn === true; }));
await page.screenshot({ path: "test-results/step66-ebene-innen.png" });
await page.click("#w3-plane-sketch"); await idle();
R.check("Skizze liegt auf der Ebene", (await page.textContent("#w3-sk-plane")).includes("Ebene"));
R.check("Vorgabe: Ausschneiden nach innen", (await page.inputValue("#w3-operation")) === "cut" && (await page.inputValue("#w3-side")) === "in");
await page.waitForSelector("#w3-skg");
await drag(await sc(20, 15), await sc(40, 25));
const sh = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.ws3d.model.features.at(-1).shapes)));
R.check("Rechteck 20 × 10 auf der Ebene gezeichnet", sh.length === 1 && sh[0].w === "20" && sh[0].h === "10", JSON.stringify(sh));
await setField("#w3-height", "6");
await page.screenshot({ path: "test-results/step66-skizze-ebene.png" });
await page.click("#w3-sk-done").catch(() => {}); await idle();
const p1 = await props();
R.check("Hohlraum 20 × 10 × 6 = 1200 mm³ im Inneren", Math.abs(V0 - p1.volume - 1200) < 0.01, `ΔV ${(V0 - p1.volume).toFixed(3)} · ${(await lastStatus()).message}`);
R.check("Außenmaße unverändert (Hohlraum ist innen)", Math.abs(p1.bbox[1][2] - 20) < 1e-6 && Math.abs(p1.bbox[0][2]) < 1e-6);
R.check("Nach „Fertig“ ist die Ebene ausgeblendet", await page.evaluate(() => !window.__app.ws3d.viewer.scene.getObjectByName("aux-plane")));
// Ebene ändern: Hohlraum wandert mit
await page.evaluate(() => { const ws = window.__app.ws3d; ws.selected = ws.model.features.find((f) => f.type === "plane").id; ws.render(); });
await setField("#w3-offset", "-10");
R.check("Ebene auf −10: Hohlraum wandert mit, Volumen bleibt", Math.abs(V0 - (await props()).volume - 1200) < 0.01);
await page.screenshot({ path: "test-results/step66-schnitt.png" });

// --- Teil 2: Zylinder Ø20 × 30, Ebene durch die Achse, Schlitz 4 breit, durchgehend beidseitig ---
await page.click("#btn-3d-new").catch(() => {});
await idle();
await page.waitForSelector("#w3-sk-circle");
await page.click("#w3-sk-circle");
await drag(await toScreen(50, 50), await toScreen(60, 50));
await setField("#w3-sk0-d", "20");
await setField("#w3-height", "30");
if (await page.isVisible("#w3-create")) await page.click("#w3-create"); await idle();
const W0 = (await props()).volume;
R.check("Zylinder Ø20 × 30", Math.abs(W0 - Math.PI * 100 * 30) < 0.5, String(W0));
R.check("Mantel angetippt", (await pickFace("Math.abs(n[2]) < 0.5")) !== null);
await page.waitForSelector("#w3-fp-axisplane");
await page.click("#w3-fp-axisplane"); await idle();
const ax0 = await page.evaluate(() => { const ws = window.__app.ws3d, f = ws.model.features.at(-1); return ws.last.planes?.[f.id]; });
R.check("Ebene durch die Achse, 0° = Blick von vorn", !!ax0 && Math.abs(ax0.normal[1] + 1) < 1e-6 && Math.abs(ax0.origin[0] - 50) < 1e-6 && Math.abs(ax0.origin[1] - 50) < 1e-6, JSON.stringify(ax0));
await setField("#w3-angle", "90");
const ax90 = await page.evaluate(() => { const ws = window.__app.ws3d, f = ws.model.features.at(-1); return ws.last.planes?.[f.id]; });
R.check("Winkel 90°: Ebene um die Achse gedreht", Math.abs(Math.abs(ax90.normal[0]) - 1) < 1e-6, JSON.stringify(ax90.normal));
await setField("#w3-angle", "0");
await page.click("#w3-plane-sketch"); await idle();
await page.waitForSelector("#w3-skg");
await drag(await sc(-2, 10), await sc(2, 20));
await page.selectOption("#w3-side", "both"); await idle();
await page.click("#w3-through"); await idle();
await page.click("#w3-sk-done").catch(() => {}); await idle();
const W1 = (await props()).volume;
// Schlitz: Breite 4 (quer zur Achse in der Ebene), Höhe 10, durch den ganzen Zylinder senkrecht zur Ebene
const strip = (() => { let a = 0; const N = 20000; for (let i = 0; i < N; i++) { const x = -2 + (4 * (i + 0.5)) / N; a += 2 * Math.sqrt(100 - x * x) * (4 / N); } return a; })();
R.check("Schlitz 4 × 10 quer durch den Zylinder", Math.abs(W0 - W1 - strip * 10) < 0.5, `ΔV ${(W0 - W1).toFixed(2)} erwartet ${(strip * 10).toFixed(2)} · ${(await lastStatus()).message}`);
await page.evaluate(() => window.__app.ws3d.setView?.("iso"));
await page.screenshot({ path: "test-results/step66-achse-schlitz.png" });
R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
