// Browser-Prüfung Schritt 20: Foto drehen, ausrichten, entzerren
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
await page.waitForFunction(() => window.__plan?.editor);
await page.setInputFiles("#pl-file-bg", "tests/e2e/assets/wand-schraeg.png");
await page.waitForFunction(() => window.__plan.editor.page.background !== null);
await page.check("#pl-bg-photo");
await page.waitForFunction(() => window.__plan.editor.page.kind === "photo");
await page.uncheck("#pl-snap");
const pg = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.page)));
// Bildpunkt (u,v) → Bildschirm
const scrImg = (u, v) => page.evaluate(([u, v]) => {
  const { canvas, editor } = window.__plan;
  const bg = editor.page.background, k = editor.page.calibration?.mmPerPx ?? 1;
  const r = canvas.svg.getBoundingClientRect();
  const s = canvas.viewport.toScreen({ x: (bg.x ?? 0) + u * k, y: (bg.y ?? 0) - v * k });
  return { x: r.left + s.x, y: r.top + s.y };
}, [u, v]);
const tapImg = async (u, v) => { const p = await scrImg(u, v); await page.mouse.click(p.x, p.y); };
const dragImg = async (a, b) => { const p = await scrImg(...a), q = await scrImg(...b); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(q.x, q.y, { steps: 6 }); await page.mouse.up(); };

R.check("Foto-Blatt zeigt aufgeklappt „Bild drehen, ausrichten und entzerren“", (await page.textContent("#pl-panel")).includes("Bild drehen, ausrichten und entzerren") && (await page.evaluate(() => document.getElementById("pl-photo-tools").open)));

// Messstrecke entlang der Oberkante (wird bei der Entzerrung mitgeführt)
await page.click('[data-ptool="measure"]');
await page.uncheck("#pl-angle");
await dragImg([200, 150], [1000, 250]);

// 4 Ecken
await page.click("#pl-photo-rect4");
for (const [u, v] of [[1000, 600], [200, 150], [1000, 250], [200, 700]]) await tapImg(u, v); // Reihenfolge egal
await page.waitForSelector("#pl-rect-w");
await page.fill("#pl-rect-w", "2,4 m");
await page.fill("#pl-rect-h", "1,2 m");
await page.click("#pl-rect-ok");
await page.waitForFunction(() => window.__plan.editor.page.calibration?.method === "rectified", null, { timeout: 20000 });
let p = await pg();
const m = p.elements.find((e) => e.type === "measure");
const len = Math.hypot(m.b.x - m.a.x, m.b.y - m.a.y);
R.check("Entzerrt: Oberkante misst jetzt 2,4 m (±1 %)", Math.abs(len - 2400) / 2400 < 0.01, `${len.toFixed(1)} mm`);
R.check("Messstrecke liegt nach dem Entzerren waagrecht", Math.abs(m.a.y - m.b.y) < 0.01 * len, JSON.stringify(m));
R.check("Original bleibt erhalten", !!p.background.originalAssetId && p.background.originalWidthPx === 1200 && p.background.photoSteps.length === 1 && p.background.photoSteps[0].includes("2,4 × 1,2 m"));
R.check("Hinweis: Maßstab gilt nur in der Ebene der Fläche", (await page.textContent("#pl-panel")).includes("nur in dieser Ebene"));
await page.screenshot({ path: "test-results/plan/foto-entzerrt.png" });

// Rückgängig / Wiederholen
await page.click("#pl-undo");
p = await pg();
R.check("Rückgängig: wieder das Original ohne Maßstab", !p.background.originalAssetId && p.calibration === null);
await page.click("#pl-redo");
p = await pg();
R.check("Wiederholen: wieder entzerrt", p.calibration?.method === "rectified");

// Drehen 90°
const w0 = p.background.widthPx, h0 = p.background.heightPx;
await page.click("#pl-photo-rot-r");
await page.waitForFunction((n) => window.__plan.editor.page.background.photoSteps.length === n, 2, { timeout: 20000 });
p = await pg();
const m2 = p.elements.find((e) => e.type === "measure");
R.check("Drehen um 90°: Bildgröße getauscht, Maßstab bleibt, Länge bleibt", p.background.widthPx === h0 && p.background.heightPx === w0 && p.calibration.method === "rectified" && Math.abs(Math.hypot(m2.b.x - m2.a.x, m2.b.y - m2.a.y) - len) < 0.5);

// Original wiederherstellen
await page.click("#pl-photo-reset");
p = await pg();
R.check("Original wiederhergestellt, Maßstab muss neu festgelegt werden", !p.background.originalAssetId && p.background.widthPx === 1200 && p.calibration === null && p.background.photoSteps.length === 0);
const m3 = p.elements.find((e) => e.type === "measure");
R.check("Messstrecke wieder an der ursprünglichen Stelle im Foto", Math.abs(m3.a.x - 200) < 1 && Math.abs(m3.a.y + 150) < 1 && Math.abs(m3.b.x - 1000) < 1, JSON.stringify(m3));

// An Kante ausrichten
await page.click("#pl-photo-straighten");
await dragImg([200, 150], [1000, 250]); // Oberkante schräg (ca. 7,1°)
await page.waitForFunction(() => window.__plan.editor.page.background.photoSteps?.length === 1, null, { timeout: 20000 });
p = await pg();
const m4 = p.elements.find((e) => e.type === "measure");
R.check("Ausrichten: markierte Kante liegt danach waagrecht", Math.abs(m4.a.y - m4.b.y) < 1 && p.background.photoSteps[0].includes("gedreht"), JSON.stringify(m4));
await page.click("#pl-photo-reset");

// Kleine Neigung: darf weder am Raster noch an 15° einrasten, sonst passiert nichts
await page.click("#pl-photo-straighten");
await dragImg([200, 150], [1000, 170]); // ca. 1,4°
await page.waitForFunction(() => window.__plan.editor.page.background.photoSteps?.length === 1, null, { timeout: 20000 }).catch(() => {});
p = await pg();
R.check("Ausrichten: auch eine kleine Neigung (1,4°) wird gedreht", p.background.photoSteps.length === 1 && /1,[345]/.test(p.background.photoSteps[0]), JSON.stringify(p.background.photoSteps));
await page.click("#pl-photo-reset");

// Über 2 Kantenpaare entzerren, ohne Maße (nur ungefähr)
await page.click("#pl-photo-edges");
await dragImg([150, 145], [1050, 245]); // oben (verlängert)
await dragImg([150, 706], [1050, 606]); // unten
await dragImg([200, 100], [200, 750]); // links
await dragImg([1000, 200], [1000, 650]); // rechts
await page.waitForSelector("#pl-rect-w");
await page.check("#pl-rect-approx");
await page.click("#pl-rect-ok");
await page.waitForFunction(() => window.__plan.editor.page.background.photoSteps?.length === 1, null, { timeout: 20000 });
p = await pg();
R.check("Kantenpaare ohne Maße: entzerrt, aber ohne Maßstab und mit Warnung", p.background.plane === null && p.calibration === null && (await page.textContent("#pl-panel")).includes("nur ungefähr entzerrt"));

// Weitere Fläche aus demselben Foto
const n0 = (await page.evaluate(() => window.__plan.editor.project.pages.length));
await page.click("#pl-photo-more");
p = await pg();
R.check("Weitere Fläche: neues Fotoblatt mit demselben Original", (await page.evaluate(() => window.__plan.editor.project.pages.length)) === n0 + 1 && p.background.widthPx === 1200 && !p.background.originalAssetId);

const base = new globalThis.URL(URL);
const foreign = requests.filter((u) => !u.startsWith("data:") && !u.startsWith("blob:") && new globalThis.URL(u).host !== base.host);
R.check("Keine Anfragen an fremde Server", foreign.length === 0, foreign.join(", "));
R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
