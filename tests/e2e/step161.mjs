// Schritt 161: Warenkorb-Knopf klein, erst mit Artikeln, immer an freier Stelle; 3D ohne durchsichtige Ebenen, Ebenen und Maße als Laschen am Rand.
import { launch, reporter, skipStartChoice } from "./helpers.mjs";
import { drawPlan, shop } from "./step152.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [], browser = await launch(["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]); skipStartChoice(browser);
for (const [tag, width, height, m] of [["pc", 1440, 900, false], ["handy", 412, 860, true], ["klein", 320, 568, true], ["tablet", 820, 1180, true]]) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: m, isMobile: m, deviceScaleFactor: SHOT ? 2 : 1 }); await shop(ctx, { lines: null, id: 0, sent: [], loads: 0, down: false, gone: "" });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`));
  const shot = async (n) => { if (SHOT) await p.screenshot({ path: `${SHOT}/161-${tag}-${n}.png` }); };
  await p.goto(`https://www.shop-bkb.de/cad/planung.html${m ? "?mobil" : ""}`); await p.waitForFunction(() => window.__plan?.editor);
  // Etwas gezeichnet, zu dem es nichts gibt: kein Knopf
  await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); window.__plan.editor.commit("T", (q) => { q.pages[0].calibration = { mmPerPx: 1, method: "blank", note: "" }; q.pages[0].elements.push({ id: "t", type: "pipe", kind: "trinkwasser", points: [{ x: 0, y: 0 }, { x: 2000, y: 0 }], label: "", color: "#2e7d32", diameter: null, dimension: "", material: "", insulation: "", flow: "none", heights: { start: null, end: null, vertical: null, reference: "" }, deviceId: null, endDeviceId: null }); }); });
  await p.waitForTimeout(900); r.check(`${tag}: ohne passende Artikel kein Knopf`, await p.isHidden("#sc-pill"));
  await p.evaluate(() => window.__plan.editor.undo()); await drawPlan(p); await p.evaluate(() => document.querySelector("#pl-fit").click()); await p.waitForFunction(() => /€/.test(document.querySelector("#sc-pill").textContent)); await p.waitForTimeout(700); await shot("1-plan");
  /** Liegt etwas über oder unter dem Knopf? Auch Felder, durch die man hindurchtippt. */
  const clash = () => p.evaluate(() => {
    const e = document.querySelector("#sc-pill"), s = getComputedStyle(e), b = e.getBoundingClientRect(), H = document.querySelector("#pl-canvas-host"), out = []; if (s.visibility === "hidden") return ["unsichtbar"];
    for (const x of [b.left + 3, b.left + b.width / 2, b.right - 3]) for (const y of [b.top + 3, b.top + b.height / 2, b.bottom - 3]) { const t = document.elementFromPoint(x, y); if (!t || !(e.contains(t) || (t.closest("svg.drawing-svg") && (x !== b.left + b.width / 2)))) out.push(`${t?.id || t?.className}`); }
    for (const o of H.querySelectorAll(":scope > *:not(svg.drawing-svg):not(#sc-pill), .hintbar > *")) { const q = o.getBoundingClientRect(), c = getComputedStyle(o); if (q.width > 1 && q.height > 1 && c.display !== "none" && c.visibility !== "hidden" && q.left < b.right && q.right > b.left && q.top < b.bottom && q.bottom > b.top) out.push(o.id || o.className); }
    if (b.left < 0 || b.right > innerWidth || b.top < 0 || b.bottom > innerHeight) out.push("außerhalb"); return out;
  });
  const c0 = await clash(); r.check(`${tag}: Knopf ist frei`, !c0.length, c0.join(", "));
  const size = await p.locator("#sc-pill").boundingBox(); r.check(`${tag}: Knopf ist klein`, size.width < 130 && size.height <= 44, `${Math.round(size.width)} × ${Math.round(size.height)}`);
  // Felder aus anderen Werkzeugen gehen auf: Knopf weicht aus und bleibt antippbar
  await p.evaluate(() => document.querySelector("#pl-net").click()); await p.waitForTimeout(1000); { const c = await clash(); r.check(`${tag}: weicht dem Fenster „Leitungsnetz“ aus`, !c.length, c.join(", ")); } await shot("2-netz"); await p.evaluate(() => document.querySelector("#pl-net").click()); await p.waitForTimeout(500);
  const at = await p.locator("#sc-pill").boundingBox();
  await p.evaluate((b) => { const d = document.createElement("div"); d.id = "stoerer"; d.style.cssText = `position:fixed;z-index:999;left:${b.x - 5}px;top:${b.y - 5}px;width:${b.width + 10}px;height:${b.height + 10}px;background:#a00`; document.body.append(d); }, at);
  await p.waitForTimeout(1000); { const c = await clash(); r.check(`${tag}: weicht auch fremden Fenstern aus`, !c.length, c.join(", ")); }
  await p.click("#sc-pill"); await p.click("#sc-ask-skip"); await p.waitForSelector("#sc-dlg[open] .sc-row"); r.check(`${tag}: Antippen öffnet den Warenkorb`, true); await p.click("#sc-close"); await p.evaluate(() => document.querySelector("#stoerer").remove());
  // ---- 3D ----
  await p.evaluate(() => window.__plan.editor.commit("Ebenen", (q) => { q.pages[0].levels = [["Erdgeschoss", 0, "#f57c00"], ["Obergeschoss", 2800, "#1565c0"], ["Decke OG", 5600, "#2e7d32"]].map(([name, h, color], i) => ({ id: `l${i}`, name, height: h, color, background: null, mmPerPx: null })); }));
  await p.evaluate(() => document.querySelector("#pl-3d-open").click()); await p.waitForFunction(() => window.__plan.view3d.info().open && !window.__plan.view3d.info().busy); await p.waitForTimeout(500);
  r.check(`${tag}: 3D ohne durchsichtige Ebenen`, (await p.evaluate(() => window.__plan.view3d.info().planes)) === 0);
  const inView = (id) => p.evaluate((i) => { const h = document.querySelector("#pl-3d-host").getBoundingClientRect(), b = document.querySelector(`#${i}`).getBoundingClientRect(); return Math.round(Math.min(b.right, h.right) - Math.max(b.left, h.left)); }, id);
  r.check(`${tag}: Ebenen und Maße nur als Lasche am Rand`, (await inView("pl-3d-levels")) <= 47 && (await inView("pl-3d-show")) <= 47 && await p.isHidden("#pl-3d-lv-0") && await p.isHidden("#pl-3d-dims")); await shot("3-3d-zu");
  await p.click("#pl-3d-levels-tab"); await p.waitForTimeout(350); r.check(`${tag}: Antippen schiebt die Ebenen auf`, (await inView("pl-3d-levels")) > 120 && await p.isVisible("#pl-3d-lv-0")); await shot("4-3d-auf");
  await p.uncheck("#pl-3d-lv-1"); r.check(`${tag}: Ebene ausblenden geht`, (await p.evaluate(() => window.__plan.view3d.info().hiddenLevels)).join() === "l1");
  const drag = async (sel, dx) => { const b = await p.locator(sel).boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; if (!m) { await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx, y, { steps: 6 }); await p.mouse.up(); } else { const s = await ctx.newCDPSession(p), t = (type, pts) => s.send("Input.dispatchTouchEvent", { type, touchPoints: pts }); await t("touchStart", [{ x, y }]); for (let i = 1; i <= 6; i++) await t("touchMove", [{ x: x + (dx * i) / 6, y }]); await t("touchEnd", []); } await p.waitForTimeout(400); };
  await drag("#pl-3d-levels-tab", 60); r.check(`${tag}: Wischen schiebt sie wieder zu`, (await inView("pl-3d-levels")) <= 47);
  await drag("#pl-3d-show-tab", 60); r.check(`${tag}: Maße aufwischen`, await p.isVisible("#pl-3d-dims") && (await inView("pl-3d-show")) > 100);
  if (m) { await p.touchscreen.tap(width - 30, height * 0.75); await p.waitForTimeout(350); r.check(`${tag}: Antippen des Bildes räumt auf`, (await inView("pl-3d-show")) <= 47); }
  await ctx.close();
}
r.check("keine Skriptfehler", !errors.length, errors.join(" | ")); await browser.close(); process.exit(r.finish());
