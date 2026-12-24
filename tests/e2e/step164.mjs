// Schritt 164: Leitungsplan läuft flüssig. Beim Verschieben und Zoomen mit zwei Fingern wandert das fertige Bild mit und wird erst danach neu gezeichnet;
// PDF- und 3D-Teil laden nicht mehr beim Öffnen, funktionieren aber sofort danach. PC und Handy (echte Finger-Gesten).
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
import { BASE, reporter, skipStartChoice } from "./helpers.mjs";
const r = reporter(), errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
skipStartChoice(browser);
for (const mobile of [false, true]) {
  const n = mobile ? "Handy" : "PC", ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1366, height: 820 } }), p = await ctx.newPage();
  const loaded = []; p.on("request", (q) => loaded.push(q.url())); p.on("pageerror", (e) => errors.push(`${n}: ${e.message}`));
  await p.goto(new URL("planung.html", BASE).href); await p.waitForFunction(() => window.__plan?.editor);
  const early = loaded.filter((u) => /jspdf|three|view3d/i.test(u)); r.check(`${n}: PDF und 3D laden nicht beim Öffnen`, !early.length, early.join(" "));
  await p.evaluate(() => {
    const { editor, fitAll, setTool } = window.__plan, wall = (id, x, y, a, b) => ({ id, type: "wall", shape: "rect", points: [{ x, y }, { x: x + a, y }, { x: x + a, y: y + b }, { x, y: y + b }], height: 2600, level: "l1" });
    editor.commit("Test", (q) => { const g = q.pages[0]; g.levels = [{ id: "l1", name: "Boden", height: 0, color: "#8d6e63" }, { id: "l2", name: "Decke", height: 2200, color: "#1565c0" }]; g.activeLevel = "l1"; g.elements.push(wall("w1", 0, 0, 6000, 240), wall("w2", 0, 3760, 6000, 240)); });
    setTool("select"); fitAll();
  });
  /** wo die linke untere Ecke der Wand auf dem Bildschirm steht und wo sie laut Ansicht stehen muss */
  const spot = () => p.evaluate(() => { const { canvas, editor } = window.__plan, e = document.querySelector('.layer-content [data-id="w1"]'), b = e.getBoundingClientRect(), s = canvas.svg.getBoundingClientRect(), v = canvas.viewport.toScreen(editor.page.elements[0].points[3]); return { off: Math.hypot(b.left - s.left - v.x, b.top - s.top - v.y), moving: !!document.querySelector(".layer-content").getAttribute("transform"), x: v.x, w: b.width }; });
  const a = await spot();
  const box = await p.evaluate(() => { const b = window.__plan.canvas.svg.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
  if (mobile) {
    const cdp = await ctx.newCDPSession(p), touch = (type, ...P) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: P.map(([x, y], id) => ({ x, y, id })) });
    await touch("touchStart", [box.x - 40, box.y], [box.x + 40, box.y]); for (let i = 1; i <= 6; i++) await touch("touchMove", [box.x - 40 - i, box.y], [box.x + 40 + i * 2, box.y]); await p.waitForTimeout(40);
    const m = await spot(); r.check(`${n}: Zoomen mit zwei Fingern bewegt das fertige Bild an die richtige Stelle`, m.off < 6 && m.w > a.w * 1.05, JSON.stringify(m));
    for (let i = 7; i <= 60; i++) await touch("touchMove", [box.x - 40 - i, box.y], [box.x + 40 + i * 2, box.y]); await touch("touchEnd");
  } else {
    await p.mouse.move(box.x, box.y); await p.mouse.down({ button: "middle" }); await p.mouse.move(box.x + 90, box.y + 30, { steps: 5 }); await p.waitForTimeout(40);
    const m = await spot(); r.check(`${n}: Verschieben bewegt das fertige Bild an die richtige Stelle`, m.off < 6 && m.moving && Math.abs(m.x - a.x - 90) < 2, JSON.stringify(m)); await p.mouse.up({ button: "middle" });
  }
  const z = await spot(); r.check(`${n}: nach dem Loslassen neu gezeichnet und genau an der Stelle`, z.off < 6 && !z.moving, JSON.stringify(z));
  await p.evaluate(() => void window.__plan.view3d.open()); await p.waitForFunction(() => { const i = window.__plan.view3d.info(); return i.open && !i.busy; }, null, { timeout: 30000 });
  r.check(`${n}: 3D-Ansicht öffnet mit beiden Wänden`, (await p.evaluate(() => window.__plan.view3d.info().walls)) === 2); await p.evaluate(() => window.__plan.view3d.close());
  if (!mobile) {
    await p.click("#pl-export-open"); const [d] = await Promise.all([p.waitForEvent("download", { timeout: 30000 }), p.locator("dialog[open] button", { hasText: /PDF/ }).first().click()]);
    r.check(`${n}: PDF wird gespeichert`, readFileSync(await d.path()).subarray(0, 5).toString() === "%PDF-", d.suggestedFilename());
  }
  await ctx.close();
}
r.check("keine Fehler", !errors.length, errors.join(" | ")); await browser.close(); process.exit(r.finish());
