// Browser-Prüfung Schritt 44: Kontur (freie Linienzüge) in der Skizze – Punkt für Punkt anklicken,
// schließen durch Klick auf den ersten Punkt; offene Konturen ergeben keinen Körper (Abfrage beim Verlassen).
import { launch, openApp, reporter } from "./helpers.mjs";
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1440, height: 900 } });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const idle = () => page.evaluate(() => window.__app.ws3d.idle());
const setField = async (sel, value) => { await page.fill(sel, value); await page.press(sel, "Enter"); await idle(); };
const props = async () => { await idle(); return page.evaluate(() => window.__app.ws3d.last?.props ?? null); };
const status = async () => { await idle(); return page.evaluate(() => window.__app.ws3d.last?.status ?? []); };
const close = (a, b, t) => Math.abs(a - b) <= t;
const preview = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__app.ws3d.preview ?? window.__app.editor.project.model3d)));
// Skizzenpunkt (u, v) -> Bildschirm; sel = SVG-Element (Grundskizze) bzw. Gruppe auf dem Bauteil
const scr = (sel, u, v) => page.evaluate(([sel, u, v]) => { const s = (sel === "#w3-sksvg" && document.querySelector("#w3-skg")) || document.querySelector(sel); const p = new DOMPoint(u, -v).matrixTransform(s.getScreenCTM()); return { x: p.x, y: p.y }; }, [sel, u, v]);
const clickAt = async (sel, u, v) => { const p = await scr(sel, u, v); await page.mouse.click(p.x, p.y); await page.waitForTimeout(60); };

await page.click("#area-3d");
await page.waitForSelector("#w3-create");
await idle();
R.check("Werkzeug „Kontur“ in der Grundskizze vorhanden", await page.isVisible("#w3-sk-poly"));
await page.click("#w3-sk-poly");
R.check("Kontur-Werkzeug aktiv, Hinweis zum Schließen", (await page.getAttribute("#w3-sk-poly", "aria-pressed")) === "true" && (await page.textContent("#w3-sk-help")).includes("Nur geschlossene Konturen"));

// Abfrage: offene Kontur, dann Werkzeug wechseln
for (const [u, v] of [[0, 0], [30, 0], [30, 20]]) await clickAt("#w3-sksvg", u, v);
R.check("Drei Punkte gesetzt: Entwurf sichtbar, „Kontur schließen“ angeboten", await page.isVisible("#w3-skdraft") && await page.isVisible("#w3-poly-close") && (await page.textContent("#w3-sk-help")).includes("3 Punkte"));
await page.click("#w3-sk-rect");
R.check("Werkzeug wechseln mit offener Kontur: Abfrage erscheint", await page.isVisible("#w3-polyask") && (await page.textContent("#w3-polyask")).includes("noch offen"));
await page.click("#w3-ask-keep");
R.check("„Weiterzeichnen“: Entwurf bleibt, Kontur-Werkzeug weiter aktiv", !(await page.isVisible("#w3-polyask")) && await page.isVisible("#w3-skdraft") && (await page.getAttribute("#w3-sk-poly", "aria-pressed")) === "true");
await page.click("#w3-sk-rect");
await page.click("#w3-ask-drop");
R.check("„Verwerfen“: Entwurf weg, nichts übernommen, Rechteck-Werkzeug aktiv", !(await page.isVisible("#w3-skdraft")) && (await preview()).features[0].shapes.length === 0 && (await page.getAttribute("#w3-sk-rect", "aria-pressed")) === "true");

// L-Kontur zeichnen und durch Klick auf den ersten Punkt schließen
await page.click("#w3-sk-poly");
const L = [[0, 0], [100, 0], [100, 30], [40, 30], [40, 80], [0, 80]];
for (const [u, v] of L) await clickAt("#w3-sksvg", u, v);
R.check("6 Punkte gesetzt, Entwurf noch offen", (await page.textContent("#w3-sk-help")).includes("6 Punkte") && (await preview()).features[0].shapes.length === 0);
await clickAt("#w3-sksvg", 0, 0);
await idle();
let sh = (await preview()).features[0].shapes;
R.check("Klick auf den ersten Punkt schließt die Kontur", sh.length === 1 && sh[0].kind === "poly" && sh[0].closed === true && sh[0].pts.length === 6, JSON.stringify(sh[0]?.pts));
R.check("Punkte mit Maßen im Eigenschaftenfeld (P4 = 40 / 30)", (await page.inputValue("#w3-sk0-p3-x")) === "40" && (await page.inputValue("#w3-sk0-p3-y")) === "30" && (await page.textContent("#w3-sk0-state")).includes("Geschlossen"));
await setField("#w3-height", "10");
let P = await props();
R.check("L-Kontur × 10 mm: Volumen exakt", P && close(P.volume, (100 * 30 + 40 * 50) * 10, 1e-6), P && P.volume.toFixed(3));
// Maß ändern: Punkt P3 und P4 x
await setField("#w3-sk0-p2-y", "40");
await setField("#w3-sk0-p3-y", "40");
P = await props();
R.check("Punktmaß geändert (Steg 40 hoch): Volumen exakt", close(P.volume, (100 * 40 + 40 * 40) * 10, 1e-6), P.volume.toFixed(3));
// Kontur öffnen: kein Körper, Meldung
await page.click("#w3-sk0-open");
let st = await status();
R.check("Offene Kontur: kein Körper, Meldung „nicht geschlossen“", st[0].ok === false && st[0].message.includes("nicht geschlossen") && (await page.textContent("#w3-sk0-state")).includes("Offen"), st[0].message);
await page.click("#w3-sk0-close");
st = await status();
R.check("„Kontur schließen“: wieder gültig", st[0].ok === true);
if (await page.isVisible("#w3-create")) await page.click("#w3-create");
await idle();
R.check("3D-Teil aus der Kontur erstellt", (await page.evaluate(() => window.__app.editor.project.model3d?.features[0].shapes[0].kind)) === "poly");
await page.screenshot({ path: "test-results/step44-kontur-grund.png" });

// Kontur auf dem Bauteil: Dreieck in die Oberseite schneiden
await page.click("[data-add3d=sketch]");
await idle();
R.check("Skizze auf dem Bauteil: Kontur-Werkzeug in der Leiste", await page.isVisible("#w3-sklayer #w3-sk-poly"));
await page.selectOption("#w3-operation", "cut");
await idle();
await setField("#w3-height", "5");
// kleine Werkzeugleiste an der Maus
const vb = await page.locator("#w3-view canvas").boundingBox();
await page.mouse.move(vb.x + 300, vb.y + 300);
await page.mouse.move(vb.x + 320, vb.y + 310, { steps: 3 });
await page.waitForSelector("#w3-skmini:not([hidden])");
let mb = await page.locator("#w3-skmini").boundingBox();
R.check("Leiste an der Maus erscheint rechts unterhalb des Zeigers", mb.x > vb.x + 320 - 30 && mb.x < vb.x + 320 + 30 && mb.y > vb.y + 310 && mb.y < vb.y + 310 + 40, JSON.stringify(mb));
await page.mouse.move(vb.x + 400, vb.y + 120);
const mb2 = await page.locator("#w3-skmini").boundingBox();
R.check("Leiste folgt der Maus", Math.abs(mb2.x - (vb.x + 422)) < 4 && Math.abs(mb2.y - (vb.y + 142)) < 4, JSON.stringify(mb2));
await page.mouse.move(mb2.x + 10, mb2.y + 8, { steps: 6 });
const mb3 = await page.locator("#w3-skmini").boundingBox();
R.check("Zeiger nähert sich: Leiste bleibt stehen (anklickbar)", Math.abs(mb3.x - mb2.x) < 1 && Math.abs(mb3.y - mb2.y) < 1);
const topH = (await page.locator(".w3-skbar button").first().boundingBox()).height, miniH = (await page.locator("#w3-skmini button").first().boundingBox()).height;
R.check("Leiste an der Maus kleiner als die obere Leiste", miniH < topH, `${miniH} / ${topH}`);
await page.click("#w3-mini-circle");
R.check("Werkzeug über die Maus-Leiste gewählt (Kreis, oben ebenfalls markiert)", (await page.getAttribute("#w3-sk-circle", "aria-pressed")) === "true" && (await page.getAttribute("#w3-mini-circle", "aria-pressed")) === "true");
await page.click("#w3-mini-poly");
// Ein Element je Werkzeugwahl: nach dem Ziehen ist das Werkzeug aus, das nächste Element braucht eine neue Wahl
await page.click("#w3-mini-rect");
const nShapes = () => page.evaluate(() => window.__app.editor.project.model3d.features.at(-1).shapes.length);
const dragSk = async (a, b) => { const p = await scr("#w3-skg", ...a), q = await scr("#w3-skg", ...b); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(q.x, q.y, { steps: 6 }); await page.mouse.up(); await idle(); };
const n0 = await nShapes();
await dragSk([60, 50], [70, 60]);
R.check("Nach dem Ziehen: Rechteck übernommen, Werkzeug aus", (await nShapes()) === n0 + 1 && (await page.getAttribute("#w3-sk-rect", "aria-pressed")) === "false");
await dragSk([75, 50], [85, 60]);
R.check("Zweites Ziehen ohne neue Wahl: nichts gezeichnet (Elemente bleiben getrennt)", (await nShapes()) === n0 + 1);
await page.click("#w3-sk-rect");
await dragSk([75, 50], [85, 60]);
R.check("Werkzeug neu gewählt: zweites Rechteck gezeichnet", (await nShapes()) === n0 + 2);
for (let k = 0; k < 2; k++) await page.click(".w3-skshape .w3-x >> nth=-1"), await idle();
await page.click("#w3-sk-poly");
R.check("Kontur über die Maus-Leiste gewählt", (await page.getAttribute("#w3-sk-poly", "aria-pressed")) === "true");
await page.locator("#w3-sklayer").screenshot({ path: "test-results/step45-maus-leiste.png" }).catch(() => {});
await page.locator("#w3-view").screenshot({ path: "test-results/step45-maus-leiste.png" });
for (const [u, v] of [[10, 5], [60, 5], [10, 35]]) await clickAt("#w3-skg", u, v);
R.check("Auf dem Bauteil: Entwurf mit 3 Punkten", await page.isVisible("#w3-skdraft"));
// Verlassen mit offener Kontur -> Abfrage, dann schließen
await page.click("#w3-sk-done");
R.check("„Fertig“ mit offener Kontur: Abfrage", await page.isVisible("#w3-polyask"));
await page.click("#w3-ask-close");
await idle();
P = await props();
st = await status();
const V0 = (100 * 40 + 40 * 40) * 10;
R.check("Abfrage „Kontur schließen“: Dreieck 5 mm tief ausgeschnitten (Volumen exakt), Skizze verlassen", st.every((s) => s.ok) && close(P.volume, V0 - 0.5 * 50 * 30 * 5, 1e-3) && !(await page.isVisible("#w3-sksvg")), P.volume.toFixed(3));
await page.click("[data-view3d=iso]");
await page.screenshot({ path: "test-results/step44-kontur-ausschnitt.png" });

// Kontur mit Maßen anlegen: leer -> fehlt, ohne Schließen -> kein Körper
await page.click(".w3-node >> nth=1");
await idle();
await page.click("#w3-sk-add-poly");
await idle();
st = await status();
R.check("Kontur mit Maßen ohne Werte: Hinweis „fehlt“, nichts erfunden", st[1].ok === false && /fehlt/.test(st[1].message), st[1].message);
for (const [j, x, y] of [[0, 70, 10], [1, 90, 10], [2, 80, 30]]) { await setField(`#w3-sk1-p${j}-x`, String(x)); await setField(`#w3-sk1-p${j}-y`, String(y)); }
st = await status();
R.check("Alle Punkte da, aber offen: Meldung „nicht geschlossen“", st[1].ok === false && st[1].message.includes("nicht geschlossen"), st[1].message);
await page.click("#w3-sk1-close");
P = await props();
st = await status();
R.check("Geschlossen: zweites Dreieck ausgeschnitten (Volumen exakt)", st.every((s) => s.ok) && close(P.volume, V0 - 2 * 0.5 * 50 * 30 * 5 + 0.5 * 50 * 30 * 5 - 0.5 * 20 * 20 * 5, 1e-3), P.volume.toFixed(3));

R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
