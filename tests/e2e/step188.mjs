// Schritt 188: Leitung rastet an der Wand ein, ein Durchbruch entsteht nur beim Queren; Hinweise mit Pfeil stehen in der
// 3D-Ansicht, in der Planung und beim Kunden – am PC und am Handy (Finger).
import { mkdirSync } from "node:fs";
import { BASE, launch, reporter, singlePipes, skipStartChoice } from "./helpers.mjs";
const OUT = process.env.SHOTS ?? "test-results/wand";
mkdirSync(OUT, { recursive: true });
const browser = await launch(["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"]);
skipStartChoice(browser); singlePipes(browser);
const R = reporter(), errors = [];
process.on("uncaughtException", (e) => { console.log("FEHL Abbruch: " + e.message.split("\n").slice(0, 3).join(" ") + (e.stack?.match(/step188\.mjs:\d+/)?.[0] ?? "")); R.finish(); process.exit(1); });
let shared = "";
for (const mobile of [false, true]) {
  const T = mobile ? "Handy" : "PC", dev = mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 860 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 };
  const ctx = await browser.newContext(dev), page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${T}: ${e.message}`));
  await page.goto(new URL(`planung.html${mobile ? "?mobil" : ""}`, BASE).href);
  await page.waitForFunction(() => !!window.__plan);
  await page.evaluate(() => {
    const { editor, fitAll } = window.__plan, r = (id, x0, y0, x1, y1) => ({ id, type: "wall", shape: "rect", points: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], height: 2500 });
    editor.commit("Raum", (p) => { p.unit = "m"; p.pages[0].elements.push(r("u", -240, -240, 5240, 0), r("o", -240, 4000, 5240, 4240), r("l", -240, 0, 0, 4000), r("r", 5000, 0, 5240, 4000)); });
    fitAll();
  });
  const scr = (x, y) => page.evaluate(([x, y]) => { const r = window.__plan.canvas.svg.getBoundingClientRect(), s = window.__plan.canvas.viewport.toScreen({ x, y }); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
  const tap = async (x, y) => { const p = await scr(x, y); if (mobile) await page.touchscreen.tap(p.x, p.y); else { await page.mouse.move(p.x, p.y); await page.mouse.click(p.x, p.y); } await page.waitForTimeout(60); };
  const press = (s) => page.$eval(s, (b) => b.click()), shot = (n) => page.screenshot({ path: `${OUT}/${mobile ? "handy" : "pc"}-${n}.png` });
  const start = async () => { await press('[data-ptool="pipe"]'); await press("#kt-go"); await page.evaluate(() => document.querySelector(".pl-mm-close, #pl-mm-close")?.click()); };
  const set = async () => { if (await page.isVisible("#pl-float-set")) await page.click("#pl-float-set"); else await page.keyboard.press("Enter"); await page.waitForTimeout(150); await page.evaluate(() => document.querySelector("#pl-mm-close")?.click()); };
  const state = () => page.evaluate(async () => { const B = await import("/src/plan/building.ts"), g = window.__plan.editor.page; return { pass: B.passThroughs(g).filter((p) => p.kind === "wand").length, pipes: g.elements.filter((e) => e.type === "pipe").map((e) => e.points.map((q) => [Math.round(q.x), Math.round(q.y)])) }; });

  // rundherum an drei Wänden, dabei jedes Mal in oder an die Wand getippt
  await start(); await tap(600, 60); await tap(4960, -110);
  if (!mobile) { const p = await scr(5100, 2000); await page.mouse.move(p.x, p.y); }
  R.check(`${T}: am Fangpunkt steht „An der Wand“`, /An der Wand/.test(await page.evaluate(() => document.querySelector(".pl-snap text")?.textContent ?? "")));
  await shot("1-entlang");
  await tap(5100, 3950); await tap(2500, 4120); await set();
  let s = await state(); const L = s.pipes[0] ?? [];
  R.check(`${T}: Leitung liegt vor den Wänden, genau in den Ecken`, L.length === 4 && L.every(([x, y]) => x > 0 && x < 5000 && y > 0 && y < 4000) && L[0][1] === L[1][1] && L[1][0] === L[2][0] && L[2][1] === L[3][1], JSON.stringify(L));
  R.check(`${T}: kein Durchbruch`, s.pass === 0, JSON.stringify(s));
  // bewusst hindurch
  await start(); await tap(2500, 2000); await tap(...(mobile ? [2500, -900] : [-900, 2000])); // jeweils dort, wo neben dem Raum Platz ist
  R.check(`${T}: beim Queren steht „Wanddurchbruch“`, (await page.evaluate(() => document.querySelector(".pl-snap text")?.textContent)) === "Wanddurchbruch"); await shot("2-hindurch"); await set();
  s = await state(); R.check(`${T}: genau ein Durchbruch`, s.pass === 1 && s.pipes.length === 2, JSON.stringify(s));
  if (!mobile) {
    // ganze Leitung in die Wand geschoben: rückt davor
    await page.evaluate(async () => { const E = await import("/src/plan/elements.ts"); window.__plan.editor.commit("L", (p) => { const l = E.makePipe([{ x: 600, y: 3000 }, { x: 2000, y: 3000 }], "heizung-vl"); l.id = "schieb"; p.pages[0].elements.push(l); }); });
    await press('[data-ptool="select"]'); await page.keyboard.press("Escape");
    const a = await scr(1300, 3000), b = await scr(1300, 3960); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x, (a.y + b.y) / 2, { steps: 5 }); await page.mouse.move(b.x, b.y, { steps: 5 }); await page.mouse.up();
    const y = await page.evaluate(() => window.__plan.editor.findElement("schieb").points.map((q) => Math.round(q.y)));
    R.check(`${T}: verschobene Leitung liegt gerade vor der Wand`, y[0] === y[1] && y[0] < 4000 && y[0] > 3900, JSON.stringify(y)); await page.keyboard.press("Control+z"); await page.keyboard.press("Control+z");
  }

  // Hinweise in 3D
  await page.evaluate(async (m) => {
    const E = await import("/src/plan/elements.ts"), L = await import("/src/plan/levels.ts");
    window.__plan.editor.commit("Hinweise", (p) => { const g = p.pages[0]; L.addLevel(g, 2400); for (const [x, y, t, c] of [[...(m ? [2500, -120] : [-120, 2000]), "Kernbohrung hier,\nbitte Kabel prüfen", "#c62828"], [4950, 2600, "Leitung läuft auf Putz", "#1565c0"]]) { const n = E.makeNote({ x, y }, { x: x + 500, y: y + 500 }); n.text = t; n.color = c; g.elements.push(n); } });
  }, mobile);
  await press("#pl-3d-open"); await page.waitForFunction(() => window.__plan.view3d.info().open && !window.__plan.view3d.info().busy); await page.waitForTimeout(400);
  const info = () => page.evaluate(() => window.__plan.view3d.info());
  let v = await info(); R.check(`${T}: 3D zeigt beide Hinweise und einen Durchgang`, v.notes.length === 2 && v.notes.every((n) => n.visible) && v.markers.length === 1, JSON.stringify([v.notes, v.markers]));
  const inside = await page.evaluate(() => { const h = document.querySelector("#pl-3d-host").getBoundingClientRect(); return [...document.querySelectorAll(".pl-3d-note")].every((n) => { const b = n.getBoundingClientRect(); return b.left >= h.left && b.right <= h.right + 1 && b.top >= h.top; }); });
  R.check(`${T}: Hinweise liegen ganz im Bild`, inside); await shot("3-hinweise-3d");
  await page.click("#pl-3d-show-tab"); await page.click("#pl-3d-notes"); v = await info(); R.check(`${T}: Hinweise lassen sich ausblenden`, v.notes.every((n) => !n.visible)); await page.click("#pl-3d-notes"); await page.click("#pl-3d-show-tab");

  // Kunde: Link wie aus „Für Kunden teilen“
  shared ||= await page.evaluate(async () => { const C = await import("/src/plan/customerShare.ts"), S = await import("/src/share.ts"), e = window.__plan.editor; return S.encodeShare("a.json", JSON.stringify({ kind: C.VIEW_KIND, plan: C.customerPlan(e.project, e.page, e.assets, false, "Musterhaus", true), project: "Musterhaus", company: "", contact: "", logo: "" })); });
  const k = await ctx.newPage(); k.on("pageerror", (e) => errors.push(`Kunde ${T}: ${e.message}`)); await k.goto(new URL(`ansicht.html${mobile ? "?mobil" : ""}#teilen=${shared}`, BASE).href);
  await k.waitForFunction(() => window.__ansicht?.view3d.info().open && !window.__ansicht.view3d.info().busy); await k.waitForTimeout(400);
  const c = await k.evaluate(() => window.__ansicht.view3d.info()); R.check(`Kunde ${T}: sieht die Hinweise in 3D`, c.notes.length === 2 && c.notes.every((n) => n.visible), JSON.stringify(c.notes));
  await k.screenshot({ path: `${OUT}/${mobile ? "handy" : "pc"}-4-kunde.png` });
  await ctx.close();
}
R.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close();
process.exit(R.finish());
