// Schritt 176: möblierter Grundriss – Möbel werden keine Wände, falscher Maßstab wird gemeldet, alte Wände (26.000 aus einem
// früheren Lauf) lassen sich ersetzen und bremsen den Plan nicht. PC und Handy.
import { chromium } from "playwright-core";
import { BASE, reporter, skipStartChoice } from "./helpers.mjs";
const SHOT = process.env.SHOT_DIR ?? "", r = reporter(), PAGE = new URL("planung.html", BASE).href;
const file = (n) => new URL(`./assets/${n}`, import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
skipStartChoice(browser);
process.on("uncaughtException", (e) => { r.check("Ablauf ohne Abbruch", false, String(e.message).split("\n").slice(0, 3).join(" ") + " " + (String(e.stack).match(/step176.mjs:\d+/)?.[0] ?? "")); process.exit(r.finish()); });
const errors = [];
async function open(opts) {
  const ctx = await browser.newContext(opts), page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.goto(PAGE); await page.waitForFunction(() => window.__plan?.detect);
  return page;
}
const shot = async (p, n) => { if (SHOT) { await p.waitForTimeout(1300); await p.screenshot({ path: `${SHOT}/${n}.png` }); } };
const sum = (p) => p.textContent("#pl-detect-sum");
const walls = (p) => p.evaluate(() => window.__plan.editor.page.elements.filter((e) => e.type === "wall").length);
async function scale(p, len) {
  await p.waitForFunction(() => window.__plan.tool === "calibrate" && window.__plan.editor.page.background);
  await p.waitForTimeout(400);
  // Außenwand 12 m: Bildpunkte 184,6 … 1415,4
  const [A, B] = await p.evaluate(() => { const im = document.querySelector("svg.drawing-svg image").getBoundingClientRect(); return [184.6, 1415.4].map((x) => [im.left + (x / 1600) * im.width, im.top + (184.6 / 1600) * im.width]); });
  await p.mouse.move(...A); await p.mouse.down(); await p.mouse.move((A[0] + B[0]) / 2, A[1]); await p.mouse.move(...B); await p.mouse.up();
  if (await p.evaluate(() => document.documentElement.classList.contains("m"))) {
    const inp = p.locator("input:visible[placeholder*='12,5']").first();
    await inp.evaluate((i, v) => { i.value = v; i.dispatchEvent(new Event("input", { bubbles: true })); }, len);
    await p.locator("button:visible", { hasText: "Maßstab übernehmen" }).first().tap();
    return;
  }
  await p.waitForSelector("#pl-cal-len", { state: "attached" });
  await p.evaluate((v) => { document.getElementById("pl-cal-len").value = v; document.getElementById("pl-cal-ok").click(); }, len);
}

// ---------- PC ----------
const D = await open({ viewport: { width: 1400, height: 860 }, deviceScaleFactor: SHOT ? 2 : 1 });
await D.setInputFiles("#pl-file-bg", file("moebel-doppellinie.png"));
await scale(D, "120");
await D.click("#pl-detect-yes");
await D.waitForSelector("#pl-detect-rescale");
r.check("Komma verrutscht: Hinweis mit Bildgröße, nichts gezeichnet", /1[56]\d(,\d+)? × 12\d(,\d+)? m/.test(await D.textContent("#pl-detect-pop")) && (await walls(D)) === 0, await D.textContent("#pl-detect-pop p"));
await shot(D, "mb-1-massstab");
await D.click("#pl-detect-rescale");
await scale(D, "12");
await D.click("#pl-detect-yes");
await D.waitForSelector("#pl-detect-sum");
r.check("Doppellinien mit Möbeln: 9 Wände, 6 Fenster, mindestens 5 der 6 Türen", /^9 Wände, [56] Türen, 6 Fenster$/.test(await sum(D)), await sum(D));
r.check("Ohne alte Wände kein Haken zum Ersetzen", (await D.locator("#pl-detect-replace").count()) === 0);
await shot(D, "mb-2-vorschau");
await D.click("#pl-detect-cancel");

// 26.000 Wände aus einem früheren Lauf
const ms = await D.evaluate(() => {
  const P = window.__plan, W = [];
  for (let i = 0; i < 26000; i++) { const x = 2000 + (i % 160) * 70, y = -2000 - Math.floor(i / 160) * 50; W.push({ id: "alt" + i, type: "wall", shape: "rect", points: [{ x, y }, { x: x + 60, y }, { x: x + 60, y: y + 20 }, { x, y: y + 20 }], height: 2500 }); }
  P.editor.commit("alt", (p) => p.pages.find((q) => q.id === p.activePageId).elements.push(...W, { id: "t1", type: "opening", kind: "door", wallId: "alt5", at: { x: 2380, y: -2000 }, angle: 0, width: 50, height: 2200, sill: 0, flip: 0 }));
  const t = performance.now();
  for (let i = 0; i < 3; i++) P.canvas.render();
  return (performance.now() - t) / 3;
});
r.check("26.000 Wände: einmal Zeichnen unter 0,4 s", ms < 400, `${Math.round(ms)} ms`);
r.check("… mit wenigen Elementen statt einem je Wand", (await D.evaluate(() => window.__plan.canvas.contentLayer.querySelectorAll("*").length)) < 60);
await D.evaluate(() => void window.__plan.detect.run());
await D.waitForSelector("#pl-detect-sum");
r.check("Alte Wände ersetzen ist vorgeschlagen", (await D.isChecked("#pl-detect-replace")) && /26\.000/.test(await D.textContent(".pl-detect-swap")), await D.textContent(".pl-detect-swap"));
await D.fill("#pl-detect-height", "2,5"); await D.press("#pl-detect-height", "Enter");
r.check("Übernommen: nur noch 9 Wände, alte samt Tür weg", (await walls(D)) === 9 && !(await D.evaluate(() => window.__plan.editor.page.elements.some((e) => e.id === "t1"))), String(await walls(D)));
await shot(D, "mb-3-fertig");
await D.click("#pl-undo");
r.check("Rückgängig holt die alten Wände zurück", (await walls(D)) === 26000);
await D.click("#pl-redo");

// ---------- Handy ----------
const M = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 3 : 1 });
await M.setInputFiles("#pl-file-bg", file("moebel-dunkel.png"));
await scale(M, "12");
await M.tap("#pl-detect-yes");
await M.waitForSelector("#pl-detect-sum");
r.check("Handy, dunkle Möbel: 9 Wände, 6 Türen, 6 Fenster", (await sum(M)) === "9 Wände, 6 Türen, 6 Fenster", await sum(M));
await shot(M, "mb-4-handy");
await M.evaluate(() => { document.getElementById("pl-detect-height").value = "2,5"; }); await M.tap("#pl-detect-ok");
r.check("Handy: übernommen", (await walls(M)) === 9);
await M.evaluate(() => void window.__plan.detect.run());
await M.waitForFunction(() => window.__plan.tool === "select" && document.getElementById("pl-detect-pop").hidden);
r.check("Handy: nochmal erkennen zeichnet nichts doppelt", (await walls(M)) === 9);
r.check("keine Fehler in der Konsole", !errors.length, errors.join(" | "));
await browser.close();
process.exit(r.finish());
