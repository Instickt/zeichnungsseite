// Browser-Prüfung Schritt 71: 3D-CAD – schlankes Menüband, „Schritt für Schritt“ mit bewegten Bildern,
// Verrundung/Fase oben erklärt das Antippen der Kante, Bauteil mit Rahmen markieren, einfärben, durchsichtig,
// einzelne Fläche einfärben (nur Darstellung, keine neue Berechnung).
import { launch, openApp, reporter } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.env.SHOTS ?? "test-results";
mkdirSync(OUT, { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
const idle = () => page.evaluate(() => window.__app.ws3d.idle());
const setField = async (sel, value) => { await page.fill(sel, value); await page.press(sel, "Enter"); await idle(); };
const toScreen = (u, v) => page.evaluate(([u, v]) => { const s = document.querySelector("#w3-skg") ?? document.querySelector("#w3-sksvg"); const p = new DOMPoint(u, -v).matrixTransform(s.getScreenCTM()); return { x: p.x, y: p.y }; }, [u, v]);
const drag = async (a, b) => { await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up(); await idle(); };
const look = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__app.editor.project.model3d?.look ?? null)));
const pixel = (x, y) => page.evaluate(([x, y]) => {
  const c = document.querySelector("#w3-view canvas"), r = c.getBoundingClientRect();
  const g = document.createElement("canvas"); g.width = c.width; g.height = c.height;
  const k = g.getContext("2d"); k.drawImage(c, 0, 0);
  const d = k.getImageData(Math.round((x - r.left) * c.width / r.width), Math.round((y - r.top) * c.height / r.height), 1, 1).data;
  return [d[0], d[1], d[2]];
}, [x, y]);

// ---------- 2D: Schritt für Schritt ----------
R.check("2D: „Schritt für Schritt“ mit bewegtem Bild, aktueller Schritt „Außenform zeichnen“",
  await page.isVisible("#guide-2d") && (await page.textContent("#guide-2d .pl-guide-step.now")).includes("Außenform zeichnen") && await page.locator("#guide-2d .pl-guide-step.now svg animate").count() > 0);
R.check("2D: fünf Schritte vom Teil bis zur PDF", await page.locator("#guide-2d .pl-guide-step").count() === 5);
await shot("2d-01-erklaerung");
R.check("2D: rechte Leiste klappt oben als Ganzes ein und wieder aus", await (async () => { await page.click("#rp-toggle"); const zu = await page.evaluate(() => document.body.classList.contains("panel-hidden")); await page.click("#rp-toggle"); return zu && !(await page.evaluate(() => document.body.classList.contains("panel-hidden"))) && await page.isVisible("#guide-2d"); })());

await page.click("#area-3d");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
await page.waitForSelector("#w3-create");
await idle();
const rib = await page.locator(".bkb-ribbon").boundingBox();
R.check("Menüband im 3D schlank (wie Leitungsplanung, unter 100 px)", rib.height < 100, String(rib.height));
R.check("Start: „Schritt für Schritt“ ganz oben (immer aufgeklappt, rechte Leiste klappt als Ganzes), Skizzenfeld direkt im Raster der 3D-Ansicht",
  await page.evaluate(() => { const g = document.querySelector("#w3-guide"), k = document.querySelector("#w3-view #w3-sksvg"); return !!g && !!k && k.getBoundingClientRect().height > 100 && /Grundform skizzieren/.test(g.textContent); }));
R.check("Aufgeklappt: Schritt 1 „Grundform skizzieren“ hervorgehoben mit bewegtem Bild",
  (await page.textContent("#w3-guide .pl-guide-step.now")).includes("Grundform skizzieren") && await page.locator("#w3-guide .pl-guide-step.now svg animate").count() > 0);
await shot("3d-01-start-erklaerung");
await page.click("#w3-sk-rect");
await drag(await toScreen(0, 0), await toScreen(60, 40));
R.check("Nach der Skizze: Schritt 2 „Höhe eintragen …“", (await page.textContent("#w3-guide")).includes("Höhe eintragen"));
await setField("#w3-height", "20");
if (await page.isVisible("#w3-create")) await page.click("#w3-create"); await idle();
R.check("Nach dem Erstellen: Schritt 3 „Fläche antippen“", (await page.textContent("#w3-guide .pl-guide-step.now")).includes("Fläche antippen"));
R.check("Markieren und Farbe oben freigegeben", !(await page.isDisabled("#btn-3d-selall")) && !(await page.isDisabled("#btn-3d-color")));

// ---------- Verrundung oben: Erklärung statt sofort aller Kanten ----------
const nFeat = () => page.evaluate(() => window.__app.editor.project.model3d.features.length);
const f0 = await nFeat();
await page.click('[data-add3d="fillet"]'); await idle();
R.check("„Verrundung“ oben legt nichts an, sondern erklärt rechts: Kante antippen", (await nFeat()) === f0 && (await page.textContent("#w3-guide .pl-guide-step.now")).includes("Kanten verrunden") && (await page.getAttribute("#w3-guide", "class")).includes("pl-guide-focus"));
R.check("Darunter: Knopf für alle Kanten auf einmal", (await page.textContent("#w3-edge-all")).includes("alle Kanten"));
await shot("3d-02-verrundung-erklaerung");
await page.click("#w3-edge-all"); await idle();
R.check("„für alle Kanten“ legt den Schritt Verrundung an", (await nFeat()) === f0 + 1 && await page.evaluate(() => window.__app.editor.project.model3d.features.at(-1).type === "fillet"));
await page.keyboard.press("Control+z"); await idle();
R.check("Rückgängig entfernt ihn wieder", (await nFeat()) === f0);
await page.keyboard.press("Escape"); await idle();

// ---------- Rahmen neben dem Teil aufziehen ----------
const view = await page.locator("#w3-view").boundingBox();
const bb = await page.evaluate(() => { const ws = window.__app.ws3d, v = ws.viewer, m = ws.last.mesh; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < m.vertices.length; i += 3) { const s = v.toScreen([m.vertices[i], m.vertices[i + 1], m.vertices[i + 2]]); x0 = Math.min(x0, s.x); y0 = Math.min(y0, s.y); x1 = Math.max(x1, s.x); y1 = Math.max(y1, s.y); } return { x0, y0, x1, y1 }; });
const cam0 = await page.evaluate(() => window.__app.ws3d.viewer.camera.position.toArray().join());
const a = { x: view.x + bb.x0 - 40, y: view.y + bb.y0 - 30 }, b = { x: view.x + bb.x1 + 30, y: view.y + bb.y1 + 30 };
await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 5 });
R.check("Beim Ziehen neben dem Teil erscheint ein Rahmen (kein Drehen)", await page.isVisible("#w3-boxsel") && (await page.evaluate(() => window.__app.ws3d.viewer.camera.position.toArray().join())) === cam0);
await page.mouse.move(b.x, b.y, { steps: 5 });
await shot("3d-03-rahmen");
await page.mouse.up(); await idle();
R.check("Rahmen über das Teil: ganzes Bauteil markiert, rechts „Ganzes Bauteil markiert“", await page.evaluate(() => window.__app.ws3d.viewer.partSelected) && (await page.textContent("#w3-props")).includes("Ganzes Bauteil markiert"));
const mid = { x: view.x + (bb.x0 + bb.x1) / 2, y: view.y + (bb.y0 + bb.y1) / 2 };
const grey = await pixel(mid.x, mid.y);
await page.click('#w3-props .w3-sw[data-color="#f0883e"]'); await idle();
let L = await look();
R.check("Farbe für das ganze Bauteil gespeichert (orange)", L?.color === "#f0883e", JSON.stringify(L));
const builds0 = await page.evaluate(() => window.__app.ws3d.last.ms);
await page.waitForTimeout(250);
const orange = await pixel(mid.x, mid.y);
R.check("Teil wird orange dargestellt", orange[0] > orange[2] + 40 && orange[0] > grey[0] - 10, JSON.stringify({ grey, orange }));
await page.fill("#w3-part-op", "50"); await page.dispatchEvent("#w3-part-op", "change"); await idle();
L = await look();
R.check("Durchsichtig 50 % gespeichert", L?.opacity === 0.5, JSON.stringify(L));
R.check("Farbe ändern rechnet nichts neu (gleiche Berechnung)", (await page.evaluate(() => window.__app.ws3d.last.ms)) === builds0);
await shot("3d-04-bauteil-orange-durchsichtig");
await page.fill("#w3-part-op", "0"); await page.dispatchEvent("#w3-part-op", "change"); await idle();
// ---------- Markieren-Knopf, Farbe oben ----------
await page.keyboard.press("Escape"); await idle();
R.check("Esc hebt die Markierung auf", !(await page.evaluate(() => window.__app.ws3d.viewer.partSelected)));
await page.click("#btn-3d-selall"); await idle();
R.check("„Markieren“ oben markiert das ganze Bauteil", await page.evaluate(() => window.__app.ws3d.viewer.partSelected));
await page.click("#btn-3d-color");
R.check("„Farbe“ oben öffnet Farbfenster für das ganze Bauteil", await page.isVisible("#w3-colorpop") && (await page.textContent("#w3-colorpop")).includes("ganzen Bauteils"));
await page.click('#w3-colorpop .w3-sw[data-color="#57ab5a"]'); await idle();
R.check("Farbe aus dem Fenster oben übernommen (grün)", (await look())?.color === "#57ab5a");
await shot("3d-05-farbe-oben");
await page.keyboard.press("Escape"); await page.mouse.click(view.x + 20, view.y + view.height - 20); await idle();

// ---------- einzelne Fläche einfärben ----------
await page.evaluate(() => { const ws = window.__app.ws3d, m = ws.last.mesh; for (const g of m.faceGroups) { const i = m.triangles[g.start] * 3; if (m.normals[i + 2] > 0.99) { ws.onPick(g.faceId, { x: 30, y: 20, z: 20 }, { x: 0, y: 0, z: 1 }); return; } } });
await page.waitForSelector("#w3-facepop .w3-sw");
R.check("Fläche angetippt: Farbfelder direkt im Menü an der Maus", await page.locator("#w3-facepop .w3-sw").count() >= 8);
await page.click('#w3-facepop .w3-sw[data-color="#e5534b"]'); await idle();
L = await look();
R.check("Farbe der Oberseite gespeichert (Punkt und Richtung)", L?.faces?.length === 1 && L.faces[0].color === "#e5534b" && L.faces[0].n[2] === 1, JSON.stringify(L));
R.check("Gefärbte Fläche wird angezeigt", await page.evaluate(() => window.__app.ws3d.viewer.lookObjs.length === 1));
// Höhe ändern: Oberseite wandert, Farbe soll bei z = 20 nicht mehr passen → keine falsche Fläche
await page.keyboard.press("Escape"); await idle();
await shot("3d-06-flaeche-rot");
R.check("Keine Fehler in der Konsole", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
