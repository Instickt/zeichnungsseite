// Browser-Prüfung Schritt 54: Kontur mit Länge und Winkel (2D und 3D-Skizze).
import { launch, openApp, reporter, clickMm } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 } });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const close = (a, b) => Math.abs(a - b) < 1e-6;

// ---------- 2D ----------
await page.click("[data-tool=contour]");
R.check("2D: Felder Länge und Winkel sichtbar", await page.isVisible("#ct-len") && await page.isVisible("#ct-ang"));
await clickMm(page, 0, 0);
for (const [l, a] of [["100", "0"], ["50", "90"], ["60", "180"], ["", ""]]) {
  if (!l) break;
  await page.fill("#ct-len", l); await page.fill("#ct-ang", a); await page.press("#ct-ang", "Enter");
}
await page.mouse.move(700, 400);
const angLabel = await page.evaluate(() => document.querySelector(".angle-label")?.textContent ?? "");
R.check("2D: aktueller Winkel wird beim Zeichnen angezeigt", /∠ [\d,]+°/.test(angLabel), angLabel);
// schräge Kante zurück zum Start: schließt die Kontur automatisch
await page.fill("#ct-len", String(Math.hypot(40, 50).toFixed(6))); await page.fill("#ct-ang", String((180 + Math.atan2(50, 40) * 180 / Math.PI).toFixed(6)));
await page.click("#ct-add");
if (await page.isVisible("#btn-contour-close")) await page.click("#btn-contour-close");
const c = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.editor.project.shapes.find((s) => s.kind === "contour"))));
const P = c?.points ?? [];
R.check("2D: Kontur aus Länge/Winkel: (0,0) (100,0) (100,50) (40,50) (0,0)", P.length === 4 && close(P[1].x - P[0].x, 100) && close(P[1].y - P[0].y, 0) && close(P[2].y - P[1].y, 50) && close(P[3].x - P[2].x, -60) && Math.abs(P[3].x - 40 - P[0].x) < 1e-3, JSON.stringify(P));
R.check("2D: eingetippte Kanten gelten als bestätigt", JSON.stringify(c.edgeStatus) === JSON.stringify(["confirmed", "confirmed", "confirmed", "confirmed"]), JSON.stringify(c.edgeStatus));
await page.screenshot({ path: "test-results/step54-kontur-winkel-2d.png" });

// ---------- 3D ----------
await page.click("#area-3d");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
await page.waitForSelector("#w3-create");
await page.click("#w3-sk-poly");
const toScreen = (u, v) => page.evaluate(([u, v]) => { const s = document.querySelector("#w3-skg") ?? document.querySelector("#w3-sksvg"); const p = new DOMPoint(u, -v).matrixTransform(s.getScreenCTM()); return { x: p.x, y: p.y }; }, [u, v]);
const a = await toScreen(10, 10);
await page.mouse.click(a.x, a.y);
await page.waitForSelector("#w3-poly-len");
R.check("3D: Felder Länge und Winkel in der Skizze", await page.isVisible("#w3-poly-len") && await page.isVisible("#w3-poly-ang"));
let n = 1;
await page.waitForTimeout(400); // verzögerter Neuaufbau nach dem ersten Punkt abwarten
for (const [l, an] of [["80", "0"], ["40", "90"], ["80", "180"]]) {
  await page.fill("#w3-poly-len", l); await page.fill("#w3-poly-ang", an); await page.press("#w3-poly-ang", "Enter");
  n++;
  await page.waitForFunction((n) => window.__app.ws3d.polyDraft?.pts.length === n, n);
}
const b = await toScreen(60, 30);
await page.mouse.move(b.x, b.y);
const an3 = await page.textContent("#w3-skangle");
R.check("3D: aktueller Winkel wird angezeigt", /∠ [\d,]+°/.test(an3 ?? ""), an3);
await page.click("#w3-poly-close");
await page.waitForTimeout(300);
const sh = await page.evaluate(() => { const m = window.__app.ws3d.draft ?? null; return JSON.stringify(window.__app.ws3d.model?.features?.[0]?.shapes ?? m); });
const pts = (JSON.parse(sh) ?? []).find?.((s) => s.kind === "poly")?.pts ?? [];
const num = (s) => Number(String(s).replace(",", "."));
R.check("3D: Kontur 80 × 40 aus Länge/Winkel", pts.length === 4 && num(pts[1].x) - num(pts[0].x) === 80 && num(pts[2].y) - num(pts[1].y) === 40 && num(pts[3].x) === num(pts[0].x), sh.slice(0, 300));
await page.screenshot({ path: "test-results/step54-kontur-winkel-3d.png" });
R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
