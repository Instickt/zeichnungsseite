// Schritt 228: Warenkorb als kleines Symbol am Rand. Er füllt sich mit dem Plan und leuchtet nur kurz auf, wenn eine Leitung fertig ist. PC und Handy.
import { launch, reporter, skipStartChoice } from "./helpers.mjs";
import { shop } from "./step152.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [], browser = await launch(); skipStartChoice(browser);
await Promise.all([["pc", 1440, 900, false], ["handy", 412, 860, true]].map(async ([tag, width, height, m]) => {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: m, isMobile: m, deviceScaleFactor: SHOT ? 2 : 1 }); await shop(ctx, { lines: null, id: 0, sent: [], loads: 0, down: false, gone: "" });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`));
  await p.goto(`https://www.shop-bkb.de/cad/planung.html${m ? "?mobil" : ""}`); await p.waitForFunction(() => window.__plan?.editor);
  await p.evaluate(() => {
    document.querySelectorAll("dialog[open]").forEach((d) => d.close());
    window.__plan.editor.commit("Maßstab", (q) => { q.pages[0].calibration = { mmPerPx: 1, method: "blank", note: "" }; });
    window.flashes = 0; document.querySelector("#sc-pill").addEventListener("animationstart", (e) => { if (e.animationName === "sc-flash") window.flashes++; });
  });
  const flashes = () => p.evaluate(() => window.flashes), level = () => p.evaluate(() => Number(/scaleY\(([\d.]+)\)/.exec(document.querySelector("#sc-pill .sc-fill").style.transform)?.[1] ?? 0));
  const shot = async (n) => { if (SHOT) await p.screenshot({ path: `${SHOT}/228-${tag}-${n}.png` }); };
  const edge = async () => { const [b, h] = await Promise.all(["#sc-pill", "#pl-canvas-host"].map((s) => p.locator(s).boundingBox())); return { side: Math.round(Math.min(b.x - h.x, h.x + h.width - b.x - b.width)), w: Math.round(b.width), h: Math.round(b.height) }; };
  const line = (id, kind, dimension, pts) => p.evaluate(([id, kind, dimension, pts]) => window.__plan.editor.commit("Leitung", (q) => q.pages[0].elements.push({ id, type: "pipe", kind, points: pts.map(([x, y]) => ({ x, y })), label: "", color: "#00838f", diameter: null, dimension, material: "", insulation: "", flow: "none", heights: { start: null, end: null, vertical: null, reference: "" }, deviceId: null, endDeviceId: null })), [id, kind, dimension, pts]);
  const settle = () => p.waitForTimeout(750);

  // Erste Leitung von Hand: Beim Zeichnen bleibt es ruhig, erst „fertig“ lässt ihn aufleuchten
  await line("k", "kondensat", "16 mm", [[0, 0], [3000, 0]]); await p.evaluate(() => document.querySelector("#pl-fit").click());
  await p.waitForFunction(() => /€/.test(document.querySelector("#sc-pill").textContent)); await p.waitForFunction(() => window.flashes === 1); await settle();
  r.check(`${tag}: erste Leitung fertig, leuchtet einmal`, (await flashes()) === 1); const first = await level(); r.check(`${tag}: ein wenig gefüllt`, first > 0.1 && first < 0.5, String(first)); await shot("1-wenig");
  await p.waitForFunction(() => !document.querySelector("#sc-pill").classList.contains("sc-flash")); r.check(`${tag}: danach wieder ruhig`, true);
  const a = await edge(); r.check(`${tag}: klein und ganz am Rand`, a.side <= 8 && a.w === (m ? 44 : 34) && a.h === a.w, JSON.stringify(a));
  const see = await p.locator("#sc-pill > span").boundingBox(); r.check(`${tag}: kein Preis mehr im Bild, im Hinweis steht er`, see.width <= 1 && /€/.test(await p.getAttribute("#sc-pill", "title")) && /€/.test(await p.getAttribute("#sc-pill", "aria-label")));

  await p.evaluate(() => document.querySelector('[data-ptool="pipe"]').click()); await p.evaluate(() => document.querySelector(`#kt-box [data-size='1/4" + 3/8"']`).click()); await p.evaluate(() => document.querySelector("#kt-go").click()); await p.waitForTimeout(400);
  const c = await p.locator("#pl-canvas-host").boundingBox(), tap = async (x, y) => { const q = [c.x + c.width * x, c.y + c.height * y]; await (m ? p.touchscreen.tap(...q) : p.mouse.click(...q)); await p.waitForTimeout(350); };
  await tap(0.25, 0.62); await tap(0.5, 0.62); await tap(0.5, 0.35); await settle();
  r.check(`${tag}: beim Zeichnen leuchtet nichts`, (await flashes()) === 1); const b = await edge(); r.check(`${tag}: bleibt beim Zeichnen am Rand`, b.side <= 8, JSON.stringify(b)); await shot("2-zeichnen");
  await p.click("#pl-float-set"); await p.waitForFunction(() => window.flashes === 2); await shot("3-fertig"); await settle();
  r.check(`${tag}: Leitung fertig, leuchtet einmal`, (await flashes()) === 2); const second = await level(); r.check(`${tag}: weiter gefüllt`, second > first, `${first} → ${second}`);

  // Verschieben, Rückgängig und andere Änderungen: nichts leuchtet
  await p.evaluate(() => window.__plan.editor.commit("schieben", (q) => { for (const o of q.pages[0].elements[0].points) o.y += 400; })); await settle();
  await p.evaluate(() => window.__plan.editor.undo()); await settle(); r.check(`${tag}: Verschieben und Rückgängig bleiben ruhig`, (await flashes()) === 2);
  // Neu geladen: der Plan ist wieder da, aber es ist nichts fertig geworden
  await p.waitForTimeout(900); await p.reload(); await p.waitForFunction(() => window.__plan?.editor); await p.waitForFunction(() => /€/.test(document.querySelector("#sc-pill").textContent)); await settle();
  r.check(`${tag}: beim Öffnen leuchtet nichts`, !(await p.evaluate(() => document.querySelector("#sc-pill").classList.contains("sc-flash"))) && Math.abs((await level()) - second) < 0.01);
  await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close())); await p.click("#sc-pill"); await p.waitForSelector("#sc-dlg[open]"); r.check(`${tag}: Antippen öffnet den Warenkorb`, true);
  await ctx.close();
}));
r.check("keine Skriptfehler", !errors.length, errors.join(" | ")); await browser.close(); process.exit(r.finish());
