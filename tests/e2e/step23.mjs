// Browser-Prüfung Schritt 23: Bildgröße in m/mm, Bild per Ziehen/Einfügen, Foto in der Leitungsplanung, Gestaltung
import { launch, reporter, URL } from "./helpers.mjs";
import { mkdirSync, readFileSync } from "node:fs";
mkdirSync("test-results/plan", { recursive: true });
const browser = await launch();
const R = reporter();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(new globalThis.URL("planung.html", URL).href);
await page.waitForSelector("#pl-panel section");
await page.evaluate(() => indexedDB.deleteDatabase("zeichnungsseite-planung"));
await page.reload();
await page.waitForFunction(() => window.__plan?.editor);
const pg = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.page)));

R.check("Bereiche: Home, 2D-Zeichnung, 3D-CAD, Baugruppen, Leitungsplanung, Mindmap & Struktur, Besprechung, Kühllast (kein Foto-Bereich)", (await page.locator(".areas .area").count()) >= 8 && (await page.locator("#area-photo").count()) === 0);
R.check("Knopf „Plan / Bild einfügen“ in der Werkzeugleiste", await page.isVisible("#pl-insert-bg"));
const tbH = await page.evaluate(() => document.querySelector(".toolbar").getBoundingClientRect().height);
R.check("Werkzeugleiste bei 1400 px höchstens 2 Zeilen", tbH < 110, `${Math.round(tbH)} px`);

// Bild per Ziehen und Ablegen
const png = readFileSync("tests/e2e/assets/hallenplan.png").toString("base64");
await page.evaluate(async (b64) => {
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const dt = new DataTransfer();
  dt.items.add(new File([bin], "halle.png", { type: "image/png" }));
  const host = document.getElementById("pl-canvas-host");
  host.dispatchEvent(new DragEvent("dragover", { dataTransfer: dt, bubbles: true, cancelable: true }));
  host.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
}, png);
await page.waitForFunction(() => window.__plan.editor.page.background !== null, null, { timeout: 8000 });
let p = await pg();
R.check("Bild per Ziehen und Ablegen eingefügt", p.background?.name === "halle.png", p.background?.name);
const W = p.background.widthPx, H = p.background.heightPx;

R.check("Ohne Größe: Hinweis „noch nicht festgelegt“", (await page.textContent("#pl-bg-size-now")).includes("noch nicht festgelegt"));
// Breite 40 m → Höhe folgt aus dem Seitenverhältnis
await page.fill("#pl-bg-real-w", "40");
const hAuto = await page.inputValue("#pl-bg-real-h");
const hExp = (40 * H / W);
R.check("Höhe wird aus dem Seitenverhältnis berechnet", Math.abs(parseFloat(hAuto.replace(",", ".")) - hExp) < 0.001, `${hAuto} (erwartet ${hExp})`);
await page.click("#pl-bg-size-ok");
p = await pg();
R.check("Maßstab aus Bildbreite 40 m", p.calibration && Math.abs(p.calibration.mmPerPx * W - 40000) < 1e-6 && p.calibration.method === "image-size", JSON.stringify(p.calibration));
R.check("Anzeige der echten Bildgröße", (await page.textContent("#pl-bg-size-now")).includes("40 ×"), await page.textContent("#pl-bg-size-now"));
R.check("Hinweis: Bildgröße an einem Maß nachprüfen", (await page.textContent("#pl-panel")).includes("Maßstab aus der angegebenen Bildgröße"));

// Rohr zeichnen, dann Größe in mm über die Höhe ändern: Rohr wächst mit
await page.uncheck("#pl-snap");
await page.evaluate(() => window.__plan.setTool("pipe"));
const scr = (x, y) => page.evaluate(([x, y]) => { const { canvas } = window.__plan; const r = canvas.svg.getBoundingClientRect(); const s = canvas.viewport.toScreen({ x, y }); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
const bx = p.background.x ?? 0, by = p.background.y ?? 0;
for (const [x, y] of [[bx + 5000, by - 5000], [bx + 15000, by - 5000]]) { const s = await scr(x, y); await page.mouse.click(s.x, s.y); }
await page.click("#pl-poly-done");
p = await pg();
const pipe0 = p.elements.find((e) => e.type === "pipe");
const len0 = Math.hypot(pipe0.points[1].x - pipe0.points[0].x, pipe0.points[1].y - pipe0.points[0].y);
await page.evaluate(() => window.__plan.setTool("select"));
await page.evaluate(() => window.__plan.editor.select(null));
await page.selectOption("#pl-bg-size-unit", "mm");
const wInMm = await page.inputValue("#pl-bg-real-w");
R.check("Einheit mm rechnet die Eingabe um", wInMm === "40000", wInMm);
const newH = Math.round(hExp * 1000 * 2);
await page.fill("#pl-bg-real-h", String(newH));
R.check("Breite folgt aus der Höhe", Math.abs(parseFloat((await page.inputValue("#pl-bg-real-w")).replace(",", ".")) - 80000) < 0.2, await page.inputValue("#pl-bg-real-w"));
await page.press("#pl-bg-real-h", "Enter");
p = await pg();
const pipe1 = p.elements.find((e) => e.type === "pipe");
const len1 = Math.hypot(pipe1.points[1].x - pipe1.points[0].x, pipe1.points[1].y - pipe1.points[0].y);
R.check("Bild doppelt so groß: Einzeichnungen wachsen mit", Math.abs(len1 / len0 - 2) < 0.01, `${len0} → ${len1}`);
R.check("Anzeige in mm", (await page.textContent("#pl-bg-size-now")).includes(" mm"), await page.textContent("#pl-bg-size-now"));
await page.fill("#pl-bg-real-w", "abc");
await page.click("#pl-bg-size-ok");
R.check("Falsche Eingabe: Fehlermeldung, nichts geändert", (await page.textContent("#pl-panel")).includes("Bitte eine Zahl") && Math.abs((await pg()).calibration.mmPerPx - p.calibration.mmPerPx) < 1e-12);
await page.evaluate(() => window.__plan.fitAll());
await page.screenshot({ path: "test-results/plan/gestaltung-planung.png" });
await page.locator("#pl-panel section").nth(1).screenshot({ path: "test-results/plan/bildgroesse.png" });

// Foto-Werkzeuge stehen bei jedem Bild bereit (zugeklappt)
R.check("Foto-Werkzeuge auch bei einem Plan-Blatt vorhanden", (await page.locator("#pl-photo-tools").count()) === 1);

// Einfügen aus der Zwischenablage auf neuem Blatt
await page.click("#pl-add-page");
await page.evaluate(async (b64) => {
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const dt = new DataTransfer();
  dt.items.add(new File([bin], "image.png", { type: "image/png" }));
  window.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
}, png);
await page.waitForFunction(() => window.__plan.editor.page.background !== null, null, { timeout: 8000 });
R.check("Bild per Strg+V eingefügt", (await pg()).background.name === "image.png");
R.check("Alle Blätter in einer Liste", (await page.locator(".pl-page").count()) === 2);

// Alter Link #foto: öffnet vorhandenes Foto-Blatt, sonst normal
await page.check("#pl-bg-photo");
await page.waitForTimeout(500);
await page.click(".pl-page >> nth=0");
await page.goto(new globalThis.URL("planung.html#foto", URL).href);
await page.waitForFunction(() => window.__plan?.editor?.page?.kind === "photo", null, { timeout: 5000 }).catch(() => {});
R.check("Alter Link #foto öffnet das Foto-Blatt", (await page.evaluate(() => window.__plan.editor.page.kind === "photo" && !location.hash)));
R.check("Foto-Blatt markiert", (await page.locator(".pl-page-tag").count()) === 1);

// Mobil
const m = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
await m.goto(new globalThis.URL("planung.html", URL).href);
await m.waitForFunction(() => window.__plan?.editor);
await m.screenshot({ path: "test-results/plan/gestaltung-mobil.png" });
const small = await m.evaluate(() => [...document.querySelectorAll(".toolbar button, .areas .area")].filter((b) => b.getBoundingClientRect().height > 0 && b.getBoundingClientRect().height < 44).length);
R.check("Mobil: alle Knöpfe mindestens 44 px hoch", small === 0, `${small} zu klein`);

// Zeichnungsbereich mit gleicher Gestaltung
const d = await browser.newPage({ viewport: { width: 1400, height: 900 } });
d.on("pageerror", (e) => errors.push(e.message));
await d.goto(URL);
await d.waitForSelector("svg.drawing-svg");
await d.screenshot({ path: "test-results/plan/gestaltung-zeichnung.png" });
R.check("Zeichnung: Bereiche ohne Fotoplanung", !(await d.textContent(".areas")).includes("Fotoplanung"));

R.check("Keine Fehler in der Konsole", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
