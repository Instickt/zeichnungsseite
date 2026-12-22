// Browser-Prüfung Schritt 142: Leitungsnetz im Leitungsplan. Leitungen rasten beim Zeichnen an Geräten und Leitungen
// ein, Abzweige und Formteile entstehen von selbst, verbundene Leitungen gehen beim Verschieben mit, Steigleitung,
// Kreuzung, Durchbruch und Fenster an der Leitung – am PC und am Handy (Finger).
import { BASE, launch, reporter, singlePipes, skipStartChoice } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.env.SHOTS ?? "test-results/leitungsnetz";
mkdirSync(OUT, { recursive: true });
const browser = await launch();
skipStartChoice(browser);
singlePipes(browser);
const R = reporter();
process.on("uncaughtException", (e) => { console.log("FEHL Abbruch: " + e.message.split("\n").slice(0, 3).join(" ") + (e.stack?.match(/step142\.mjs:\d+/)?.[0] ?? "")); R.finish(); process.exit(1); });
const errors = [];

for (const mobile of [false, true]) {
  const T = mobile ? "Handy" : "PC";
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1500, height: 900 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${T}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && !/favicon|Failed to load resource|WebGL|GPU stall/.test(m.text()) && errors.push(`${T}: ${m.text()}`));
  await page.goto(new globalThis.URL(`planung.html${mobile ? "?mobil" : ""}`, BASE).href);
  await page.waitForFunction(() => !!window.__plan);
  // Außengerät, zwei Innengeräte und eine Wand; gezeichnet wird danach von Hand
  await page.evaluate(async () => {
    const E = await import("/src/plan/elements.ts");
    const { editor, fitAll } = window.__plan;
    editor.commit("Test", (p) => {
      p.unit = "m";
      const pg = p.pages.find((x) => x.id === p.activePageId);
      for (const [x, y, k, n] of [[0, 0, "aussengeraet", "AG 1"], [6000, 0, "wandgeraet", "WG 1"], [3000, 3000, "wandgeraet", "WG 2"]]) pg.elements.push(E.makeDevice({ x, y }, k, n));
      pg.elements.push({ id: "wand", type: "wall", shape: "rect", points: [{ x: 1400, y: -1500 }, { x: 1600, y: -1500 }, { x: 1600, y: 4000 }, { x: 1400, y: 4000 }], height: 2500 });
    });
    fitAll();
  });
  const scr = (x, y) => page.evaluate(([x, y]) => { const r = window.__plan.canvas.svg.getBoundingClientRect(), s = window.__plan.canvas.viewport.toScreen({ x, y }); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
  const press = (s) => page.$eval(s, (b) => b.click()); // Befehle, die am Handy im Dock liegen
  const tap = async (x, y, dx = 0, dy = 0) => { const p = await scr(x, y); if (mobile) await page.touchscreen.tap(p.x + dx, p.y + dy); else { await page.mouse.move(p.x + dx, p.y + dy); await page.mouse.click(p.x + dx, p.y + dy); } await page.waitForTimeout(60); };
  const net = () => page.evaluate(async () => { const N = await import("/src/plan/network.ts"); const pg = window.__plan.editor.page, n = N.networkOf(pg); return { lines: pg.elements.filter((e) => e.type === "pipe").map((e) => ({ id: e.id, points: e.points, dev: [e.deviceId, e.endDeviceId], h: e.heights, dim: e.dimension, mat: e.material, sys: e.system, level: e.level ?? null, flow: n.flows.get(e.id) ?? null })), systems: n.systems.map((s) => ({ name: s.name, lines: s.lines.length, open: s.open.length })), parts: n.parts.map((p) => p.kind), cross: n.crossings.map((x) => ({ upper: x.upper, source: x.source })), changes: n.changes.map((c) => c.kind) }; });
  const set = async () => { if (await page.isVisible("#pl-float-set")) await page.click("#pl-float-set"); else await page.keyboard.press("Enter"); await page.waitForTimeout(80); };

  // ---------- Zeichnen mit Fangen ----------
  await press('[data-ptool="pipe"]'); await press("#kt-go");
  await page.evaluate(() => document.querySelector(".pl-mm-close, #pl-mm-close")?.click());
  await tap(0, 0, 5, 4); await tap(6000, 0, -5, 4); await set();
  let n = await net();
  R.check(`${T}: Leitung rastet an beiden Geräten ein`, n.lines.length === 1 && n.lines[0].dev.every(Boolean), JSON.stringify(n.lines));
  await press('[data-ptool="pipe"]'); await press("#kt-go");
  await tap(3000, 0, 2, 5); await tap(3000, 3000, 4, 3); await set();
  n = await net();
  R.check(`${T}: Zweite Leitung beginnt genau auf der ersten: Abzweig erkannt`, n.systems.length === 1 && n.systems[0].open === 0 && n.parts.includes("t-stueck") && Math.abs(n.lines[1]?.points[0].y) < 0.01, JSON.stringify(n));
  R.check(`${T}: Fließrichtung wird berechnet`, n.lines.every((l) => l.flow?.auto), JSON.stringify(n.lines.map((l) => l.flow)));
  await page.screenshot({ path: `${OUT}/${mobile ? "handy" : "pc"}-1-abzweig.png` });

  // ---------- Verbundenes geht mit ----------
  if (!mobile) {
    await press('[data-ptool="select"]');
    const a = await scr(6000, 0), b = await scr(6000, 900);
    await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 }); await page.mouse.move(b.x, b.y, { steps: 4 }); await page.mouse.up();
    n = await net();
    R.check(`${T}: Gerät verschoben, Leitung und Abzweig gehen mit`, n.systems.length === 1 && n.systems[0].open === 0 && n.lines[0].points.at(-1).y > 500 && n.lines[1].points[0].y > 200, JSON.stringify(n.lines.map((l) => l.points)));
    await page.keyboard.press("Control+z");
    n = await net();
    R.check(`${T}: Rückgängig stellt alles zusammen zurück`, Math.abs(n.lines[0].points.at(-1).y) < 0.01 && Math.abs(n.lines[1].points[0].y) < 0.01);
  }

  // ---------- Fenster an der Leitung ----------
  await press('[data-ptool="select"]');
  await tap(4500, 0);
  await page.click("#pl-fe-props");
  R.check(`${T}: Fenster an der Leitung mit Anschlüssen A und B`, /AG 1/.test(await page.textContent("#pl-net-pop")) && /WG 1/.test(await page.textContent("#pl-net-pop")));
  const box = await page.locator("#pl-net-pop").boundingBox(), vp = page.viewportSize();
  R.check(`${T}: Fenster liegt ganz im Bild`, box.x >= 0 && box.y >= 0 && box.x + box.width <= vp.width && box.y + box.height <= vp.height, JSON.stringify(box));
  if (mobile) {
    const small = await page.$$eval("#pl-net-pop button, #pl-net-pop input:not([type=checkbox]), #pl-net-pop select, #pl-net-pop .toggle", (els) => els.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.5).map((e) => e.id || e.textContent));
    R.check(`${T}: Ziele für Finger mindestens 44 px`, small.length === 0, small.join(", "));
  }
  await page.screenshot({ path: `${OUT}/${mobile ? "handy" : "pc"}-2-fenster.png` });
  await page.evaluate(() => { const s = document.querySelector("#pl-lp-dim"); s.value = [...s.options].find((o) => o.value.startsWith('3/8"')).value; s.dispatchEvent(new Event("change", { bubbles: true })); const m = document.querySelector("#pl-lp-mat"); m.value = "Kupfer"; m.dispatchEvent(new Event("change", { bubbles: true })); document.querySelector("#pl-lp-system").value = "Kälte Büro"; document.querySelector("#pl-lp-all").checked = true; });
  await page.click("#pl-lp-ok");
  n = await net();
  R.check(`${T}: Maß, Material und Name gelten für das ganze System`, n.systems[0].name === "Kälte Büro" && n.lines.every((l) => l.dim.startsWith('3/8"') && l.mat === "Kupfer"), JSON.stringify(n));

  // ---------- Übersicht, Kreuzung, Durchbruch ----------
  await page.evaluate(async () => {
    const E = await import("/src/plan/elements.ts");
    window.__plan.editor.commit("Kreuzende Leitung", (p) => { const l = E.makePipe([{ x: 4500, y: -900 }, { x: 4500, y: 1500 }], "kondensat"); l.id = "kreuz"; p.pages.find((x) => x.id === p.activePageId).elements.push(l); });
  });
  await press("#pl-net");
  R.check(`${T}: Übersicht zeigt beide Systeme`, (await page.locator(".pl-net-list .pl-net-row").count()) === 2);
  if (!mobile) R.check(`${T}: rechts läuft das Hinweisbild „Leitungsnetz“`, await page.locator("#pl-panel svg[aria-label^='Leitungsnetz'], #pl-panel [aria-label^='Leitungsnetz']").count() > 0);
  await page.click("#pl-net-tab-kreuzungen");
  await page.click(".pl-net-list .pl-net-row");
  await page.click("#pl-cross-b");
  n = await net();
  R.check(`${T}: Kreuzung von Hand festgelegt`, n.cross.length === 1 && n.cross[0].source === "hand" && !!n.cross[0].upper, JSON.stringify(n.cross));
  await page.click("#pl-net-tab-durch");
  await page.click(".pl-net-list .pl-net-row");
  await page.fill("#pl-pass-gap", "20");
  await page.click("#pl-pass-ok");
  R.check(`${T}: Durchbruch mit Größe aus Leitung und Zuschlag`, (await page.textContent("#pl-net-pop")).includes("Ø 49,5 mm"), await page.textContent("#pl-net-pop"));
  await page.screenshot({ path: `${OUT}/${mobile ? "handy" : "pc"}-3-durchbruch.png` });
  await page.click("#pl-net-pop-x");

  // ---------- Steigleitung ----------
  await page.click("#pl-net-tab-offen");
  await page.click(".pl-net-list .pl-net-row");
  await page.locator("#pl-lp-up-a, #pl-lp-up-e").first().click();
  await page.fill("#pl-riser-h", "2,8");
  R.check(`${T}: Steigleitung nennt Höhe und Bögen`, /2,80? m senkrecht, 2 Bögen/.test(await page.textContent("#pl-riser-info")), await page.textContent("#pl-riser-info"));
  await page.screenshot({ path: `${OUT}/${mobile ? "handy" : "pc"}-4-steigleitung.png` });
  await page.click("#pl-riser-ok");
  await tap(5400, -900); await set();
  n = await net();
  R.check(`${T}: Steigleitung verbindet beide Einbauhöhen zu einem System`, n.changes.includes("steigleitung") && n.systems.length === 2 && n.lines.some((l) => l.level), JSON.stringify(n));
  await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
  await press("#pl-bom-open");
  await page.waitForTimeout(200);
  const bom = await page.evaluate(() => window.__plan.computeBom(window.__plan.editor.project).map((r) => `${r.qty} ${r.text} ${r.spec}`));
  R.check(`${T}: Formteile stehen in der Stückliste`, bom.some((t) => /^1 T-Stück/.test(t)) && bom.some((t) => /^2 .*Bogen/.test(t)), bom.join(" | "));
  await page.screenshot({ path: `${OUT}/${mobile ? "handy" : "pc"}-5-stueckliste.png` });
  await ctx.close();
}
R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
