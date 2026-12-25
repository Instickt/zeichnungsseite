// Schritt 199: Grundriss auf Handy und Tablet hochladen, hoch und quer. Der Plan muss beim Festlegen vom Maßstab frei bleiben.
import { chromium } from "playwright-core";
import { BASE, reporter, skipStartChoice } from "./helpers.mjs";
const SHOT = process.env.SHOT_DIR ?? "", r = reporter(), file = new URL("./assets/wohnhaus.png", import.meta.url).pathname, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
skipStartChoice(browser);
for (const [name, width, height] of [["Handy hoch", 412, 860], ["kleines Handy", 360, 640], ["Handy quer", 860, 412], ["kleines Handy quer", 640, 360], ["Tablet hoch", 768, 1024], ["Tablet quer", 1024, 768], ["PC", 1280, 800]]) {
  const touch = name !== "PC", ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch }), p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  const shot = async (n) => { if (SHOT) { await p.waitForTimeout(400); await p.screenshot({ path: `${SHOT}/199-${name.replace(/ /g, "-")}-${n}.png` }); } };
  try {
    await p.goto(new URL("planung.html", BASE).href); await p.waitForFunction(() => window.__plan?.detect); await p.setInputFiles("#pl-file-bg", file);
    await p.waitForFunction(() => window.__plan.tool === "calibrate" && window.__plan.editor.page.background); await p.waitForTimeout(500); await shot("1");
    const view = await p.evaluate(() => { const q = (s) => document.querySelector(s).getBoundingClientRect(), a = q("svg.drawing-svg"), b = q("#pl-sg-start"); return { plan: [a.width, a.height].map(Math.round), knopf: b.height >= (document.documentElement.classList.contains("m") ? 44 : 20) && document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)?.id === "pl-sg-start" }; });
    r.check(`${name}: Plan ist zu sehen, Knopf ohne Wischen erreichbar`, view.plan[0] > width * 0.35 && view.plan[1] > height * 0.4 && view.knopf, JSON.stringify(view));
    if (touch) await p.tap("#pl-sg-start"); else await p.click("#pl-sg-start");
    // alle vier Ecken vom Grundriss müssen für den Finger frei sein
    const free = await p.evaluate(() => { const im = document.querySelector("svg.drawing-svg image").getBoundingClientRect(); return [[0.12, 0.12], [0.88, 0.12], [0.12, 0.88], [0.88, 0.88]].map(([x, y]) => !!document.elementFromPoint(im.left + x * im.width, im.top + y * im.height)?.closest("svg.drawing-svg")); });
    r.check(`${name}: alle vier Hausecken liegen frei`, free.every(Boolean), free.join(" ")); await shot("2");
    const [A, B] = await p.evaluate(() => { const im = document.querySelector("svg.drawing-svg image").getBoundingClientRect(); return [[0.12, 0.88], [0.88, 0.88]].map(([x, y]) => [im.left + x * im.width, im.top + y * im.height]); });
    if (touch) { const c = await ctx.newCDPSession(p), t = (type, q) => c.send("Input.dispatchTouchEvent", { type, touchPoints: q ? [{ x: q[0], y: q[1] }] : [] }); await t("touchStart", A); for (let i = 1; i <= 8; i++) { await t("touchMove", [A[0] + ((B[0] - A[0]) * i) / 8, A[1] + ((B[1] - A[1]) * i) / 8]); await p.waitForTimeout(25); } await p.waitForTimeout(150); /* ohne Halt gilt es als Schwung, und der Browser verschluckt das nächste Antippen */ await t("touchEnd"); }
    else { await p.mouse.move(...A); await p.mouse.down(); await p.mouse.move((A[0] + B[0]) / 2, A[1]); await p.mouse.move(...B); await p.mouse.up(); }
    if (touch) { const i = p.locator(".pl-cal-pop input").first(); await i.waitFor(); await shot("3"); await i.evaluate((e) => { e.value = "11,4"; e.dispatchEvent(new Event("input", { bubbles: true })); }); await p.locator("button:visible", { hasText: "Maßstab übernehmen" }).first().tap(); } else { await p.fill("#pl-cal-len", "11,4"); await p.click("#pl-cal-ok"); }
    await p.waitForSelector("#pl-detect-yes"); const mm = await p.evaluate(() => window.__plan.editor.page.calibration.mmPerPx);
    r.check(`${name}: Maßstab mit dem Finger an der unteren Wand festgelegt`, Math.abs(mm - 10) < 0.6, String(mm));
    r.check(`${name}: Karte ist danach weg`, !(await p.isVisible("#pl-scale-guide"))); await shot("4");
  } catch (e) { r.check(`${name}: Ablauf ohne Abbruch`, false, String(e.message).split("\n")[0]); await shot("fehler"); }
  await ctx.close();
}
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
