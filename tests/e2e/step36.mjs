// Browser-Prüfung Schritt 36: Skizze auf einer angetippten Fläche – Bolzen aufsetzen, Rechteck ausschneiden,
// Skizze auf dem Bolzen, Teil dreht sich senkrecht vor die Skizzenfläche, Speichern/Öffnen
import { launch, openApp, reporter } from "./helpers.mjs";
import { readFileSync, mkdirSync } from "node:fs";
mkdirSync("test-results/exports", { recursive: true });
const FIX = new URL("./fixtures3d/", import.meta.url).pathname;
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const idle = () => page.evaluate(() => window.__app.ws3d.idle());
const props = async () => { await idle(); return page.evaluate(() => window.__app.ws3d.last?.props ?? null); };
const status = async () => { await idle(); return page.evaluate(() => window.__app.ws3d.last?.status ?? []); };
const close = (a, b, t) => Math.abs(a - b) <= t;
const setField = async (sel, value) => { await page.fill(sel, value); await page.press(sel, "Enter"); await idle(); };
const PI = Math.PI;
const v1 = 200 * 100 * 15 - 4 * PI * 25 * 15 - 4 * (25 - PI * 25 / 4) * 15;

const camDir = () => page.evaluate(() => { const c = window.__app.ws3d.viewer.camera; return c.getWorldDirection(new c.position.constructor()).toArray(); });
await page.setInputFiles("#file-open", FIX + "grundplatte-3d.zeichnung.json");
await page.click("#area-3d");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
await idle();
// Draufsicht, dann Mitte der Platte antippen
await page.click("[data-view3d=top]");
const vb = await page.locator("#w3-view").boundingBox();
await page.mouse.click(vb.x + vb.width / 2, vb.y + vb.height / 2);
await idle();
R.check("Fläche angetippt: „Neue Skizze auf dieser Fläche“ wird angeboten", await page.isEnabled("#w3-sketch-here"));
await page.evaluate(() => window.__app.ws3d.viewer.setView("iso"));
await page.click("#w3-sketch-here");
await idle();
{ const cd = await camDir(); R.check("Neue Skizze auf der Oberseite: Teil dreht sich automatisch, Blick senkrecht von oben", close(cd[2], -1, 1e-3), cd.map((x) => x.toFixed(3)).join(" ")); }
R.check("Skizze auf der Oberseite angelegt (Abstand 0)", (await page.inputValue("#w3-face")) === "top" && (await page.inputValue("#w3-level")) === "0");
R.check("Zeichenfeld liegt direkt auf dem Bauteil (in der 3D-Ansicht), Rechteck-Werkzeug aktiv", await page.isVisible("#w3-view #w3-sksvg") && (await page.getAttribute("#w3-sk-rect", "aria-pressed")) === "true");
R.check("Rechts kein zweites Zeichenfeld mehr, nur Hinweis + Maße", (await page.locator("#w3-props svg:not(.pl-help-anim)").count()) === 0 && await page.isVisible("#w3-sk-onpart"));
// Zeichenfeld deckt genau die Oberseite der Platte (0…200 × 0…100 bei z = 15)
const faceBox = () => page.locator(".w3-skface-part").boundingBox();
const projBox = () => page.evaluate(() => {
  const v = window.__app.ws3d.viewer, r = v.renderer.domElement.getBoundingClientRect();
  const pts = [[0, 0, 15], [200, 0, 15], [200, 100, 15], [0, 100, 15]].map((p) => v.toScreen(p));
  const xs = pts.map((q) => q.x + r.left), ys = pts.map((q) => q.y + r.top);
  return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
});
const same = (a, b) => ["x", "y", "width", "height"].every((k) => Math.abs(a[k] - b[k]) <= 2);
let fb = await faceBox(), pb = await projBox();
R.check("Zeichenfeld deckungsgleich mit der Oberseite des Teils", same(fb, pb), JSON.stringify({ fb, pb }));
R.check("Drehen gesperrt, solange die Skizze offen ist", await page.evaluate(() => window.__app.ws3d.viewer.controls.enableRotate === false));
// Zoomen mit dem Mausrad: Zeichenfeld wächst mit und bleibt auf der Fläche
const vb0 = await page.locator("#w3-view canvas").boundingBox();
await page.mouse.move(vb0.x + vb0.width * 0.5, vb0.y + vb0.height * 0.5);
await page.mouse.wheel(0, -400);
await page.waitForTimeout(200);
const fb2 = await faceBox(), pb2 = await projBox();
R.check("Hineinzoomen: Zeichnung skaliert mit dem Bauteil", fb2.width > fb.width * 1.1 && same(fb2, pb2), `${fb.width.toFixed(0)} → ${fb2.width.toFixed(0)} px`);
await page.mouse.wheel(0, 400);
await page.waitForTimeout(200);
// Ohne Werkzeug: Ziehen mit links dreht nicht und zeichnet nichts; Ansichtsknöpfe drehen nicht
await page.click("#w3-sk-rect");
R.check("Aktives Werkzeug nochmals anklicken: bleibt aktiv", (await page.getAttribute("#w3-sk-rect", "aria-pressed")) === "true");
await page.evaluate(() => { const w = window.__app.ws3d; w.sketchTool = null; w.render(); });
const camBefore = await camDir();
await page.mouse.move(vb0.x + 200, vb0.y + 300); await page.mouse.down(); await page.mouse.move(vb0.x + 400, vb0.y + 380, { steps: 8 }); await page.mouse.up();
await page.click("[data-view3d=iso]");
const camAfter = await camDir();
R.check("Ziehen mit der Maus und Ansicht „Iso“: Teil dreht sich nicht", camBefore.every((x, i) => Math.abs(x - camAfter[i]) < 1e-6), camAfter.map((x) => x.toFixed(3)).join(" "));
let st = await status();
R.check("Leere Skizze: verständlicher Hinweis statt Körper", st.at(-1).ok === false && st.at(-1).message.includes("leer"), st.at(-1).message);
// Kreis aufziehen: Mitte (100|50), Radius 10
await page.click("#w3-sk-circle");
const toScreen = (u, v) => page.evaluate(([u, v]) => { const s = document.querySelector("#w3-skg"); const p = new DOMPoint(u, -v).matrixTransform(s.getScreenCTM()); return { x: p.x, y: p.y }; }, [u, v]);
const a = await toScreen(100, 50), b = await toScreen(110, 50);
await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up();
await idle();
R.check("Kreis gezogen: Mitte und Durchmesser in den Feldern", (await page.inputValue("#w3-sk0-x")) === "100" && (await page.inputValue("#w3-sk0-y")) === "50" && Math.abs(Number((await page.inputValue("#w3-sk0-d")).replace(",", ".")) - 20) <= 2);
await setField("#w3-sk0-d", "20");
await setField("#w3-height", "30");
let P = await props();
st = await status();
R.check("Bolzen Ø20 × 30 aufgesetzt: Volumen exakt, Höhe 45", st.every((s) => s.ok) && close(P.volume, v1 + PI * 100 * 30, 0.02) && close(P.bbox[1][2], 45, 1e-4), `${P.volume.toFixed(3)}`);
fb = await faceBox(); pb = await projBox();
R.check("Nach dem Neuberechnen liegt das Zeichenfeld weiter auf der Fläche", same(fb, pb));
await page.screenshot({ path: "test-results/step36-skizze-auf-bauteil.png" });
await page.click("#w3-sk-done");
R.check("„Fertig“: Skizze verlassen, Drehen wieder frei, Zeichenfeld weg", await page.evaluate(() => window.__app.ws3d.viewer.controls.enableRotate === true) && !(await page.isVisible("#w3-sksvg")));
await page.click("[data-view3d=iso]");
await page.click("[data-display=shaded-edges]");
await page.screenshot({ path: "test-results/step36-bolzen.png" });

// Skizze auf dem Bolzen: Oberseite des Bolzens antippen -> Abstand 30
await page.click("[data-view3d=top]");
await page.evaluate(() => window.__app.ws3d.showBody());
const bolt = await page.evaluate(() => {
  // Bildschirmpunkt der Bolzenmitte (100|50|45) berechnen
  const v = window.__app.ws3d.viewer, c = v.camera;
  const p = new c.position.constructor(100, 50, 45).project(c);
  const r = v.renderer.domElement.getBoundingClientRect();
  return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height };
});
await page.mouse.click(bolt.x, bolt.y);
await idle();
await page.click("#w3-sketch-here");
await idle();
R.check("Skizze auf der Bolzen-Oberseite: Abstand 30 mm erkannt", (await page.inputValue("#w3-level")) === "30", await page.inputValue("#w3-level"));
await page.selectOption("#w3-operation", "cut");
await idle();
await page.click("#w3-sk-add-circle");
await idle();
await setField("#w3-sk0-x", "100");
await setField("#w3-sk0-y", "50");
await setField("#w3-sk0-d", "8");
await setField("#w3-height", "10");
P = await props();
R.check("Bohrung Ø8 × 10 von der Bolzen-Oberseite ausgeschnitten: Volumen exakt", close(P.volume, v1 + PI * 100 * 30 - PI * 16 * 10, 0.02), `${P.volume.toFixed(3)}`);

// Rechteck in die Vorderseite ausschneiden (über das Menüband, Fläche wählen)
await page.evaluate(() => window.__app.ws3d.showBody());
await page.evaluate(() => { window.__app.ws3d.pickedFace = null; });
await page.click("[data-add3d=sketch]");
await idle();
await page.click("[data-view3d=iso]");
await page.selectOption("#w3-face", "front");
await idle();
const cdF = await camDir();
R.check("Skizzenfläche „Vorderseite“ gewählt: Teil dreht sich, Blick senkrecht auf die Vorderseite", close(cdF[1], 1, 1e-3), cdF.map((x) => x.toFixed(3)).join(" "));
await page.selectOption("#w3-operation", "cut");
await idle();
await page.click("#w3-sk-add-rect");
await idle();
for (const [k, val] of [["x", "100"], ["y", "7,5"], ["w", "40"], ["h", "5"]]) await setField(`#w3-sk0-${k}`, val);
await setField("#w3-height", "5");
P = await props();
st = await status();
R.check("Nut 40 × 5 × 5 in der Vorderseite: Volumen exakt", st.every((s) => s.ok) && close(P.volume, v1 + PI * 100 * 30 - PI * 16 * 10 - 1000, 0.05), `${P.volume.toFixed(3)}`);
await page.click("#w3-through");
P = await props();
R.check("„durch den ganzen Körper“: Nut geht durch (Volumen exakt)", close(P.volume, v1 + PI * 100 * 30 - PI * 16 * 10 - 40 * 5 * 100, 0.1), `${P.volume.toFixed(3)}`);
await page.click("[data-view3d=iso]");
await page.screenshot({ path: "test-results/step36-skizzen.png" });

// Speichern und wieder öffnen
await page.click("#btn-3d-export");
const [d] = await Promise.all([page.waitForEvent("download"), page.click("#w3-bkbcadx")]);
await d.saveAs("test-results/exports/skizzen.bkbcadx");
await page.click("#w3-export-close");
const saved = JSON.parse(readFileSync("test-results/exports/skizzen.bkbcadx", "utf8"));
R.check(".bkbcadx enthält die Skizzen mit Elementen", saved.project.model3d.features.filter((f) => f.type === "sketch").length === 3 && saved.project.model3d.features.find((f) => f.type === "sketch").shapes[0].kind === "circle");
const volSaved = P.volume;
await page.click("#area-2d");
await page.setInputFiles("#file-open", FIX + "flansch.zeichnung.json");
await page.setInputFiles("#file-open", "test-results/exports/skizzen.bkbcadx");
await page.click("#area-3d");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
P = await props();
R.check("Wieder geöffnet: gleiches Volumen", close(P.volume, volSaved, 1e-6));

// Mobil: Skizze antippen und zeichnen geht auch per Finger
const mob = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const mErr = [];
mob.on("pageerror", (e) => mErr.push(e.message));
await mob.goto(new globalThis.URL("zeichnen.html", process.env.APP_URL ?? "http://localhost:5173/").href);
await mob.waitForSelector("svg.drawing-svg");
await mob.setInputFiles("#file-open", "test-results/exports/skizzen.bkbcadx");
// Handy: Bereich über das Menü (☰) wechseln
await mob.tap(".m-top .m-icon-btn");
await mob.tap(".m-area:has-text('3D-CAD')");
await mob.waitForFunction(() => window.__app.ws3d?.isOpen);
await mob.evaluate(() => window.__app.ws3d.idle());
await mob.evaluate(() => { const w = window.__app.ws3d; w.selected = w.last && window.__app.editor.project.model3d.features[1].id; w.render(); });
await mob.locator("#w3-sksvg").scrollIntoViewIfNeeded();
const msvg = await mob.locator("#w3-sksvg").boundingBox();
R.check("Mobil: Skizzenfläche sichtbar und breit genug", msvg && msvg.width > 300, JSON.stringify(msvg));
await mob.screenshot({ path: "test-results/step36-mobil.png" });
R.check("Mobil: keine JS-Fehler", mErr.length === 0, mErr.join(" | "));
R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
