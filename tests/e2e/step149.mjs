// Schritt 149: Bereich Heizung. Raum aufnehmen, Fußbodenheizung verlegen, Geräte wählen; Handy und PC. Build mit VITE_AUFMASS_SIM=1.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const M = { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 2 : 1 }, PC = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: SHOT ? 2 : 1 };
async function open(opts, tag, url) {
  const ctx = await browser.newContext({ ...opts, reducedMotion: "reduce" });
  await ctx.addInitScript(() => { localStorage.setItem("bkbcadx.plan.bereich", "heizung"); localStorage.setItem("aufmass.sim", "1"), (localStorage.getItem("bkbcadx.aufmass.weg") || localStorage.setItem("bkbcadx.aufmass.weg", "hoehe")); localStorage.setItem("bkbcadx.aufmass.tilt", "0"); });
  const p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`));
  await p.goto(new URL(url, BASE).href); await p.waitForFunction(() => window.__plan?.view3d); await p.waitForTimeout(400); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close())); return p;
}
const shot = async (p, name) => { if (SHOT) { await p.waitForTimeout(500); await p.screenshot({ path: `${SHOT}/fbh-${name}.png` }); } };
const heating = async (p, go) => { await p.evaluate(() => document.querySelector("#pl-heating").click()); await p.waitForSelector("#heizung[open]"); if (go) await p.click(go); };
const metres = async (p) => Number((await p.textContent("#hz-total")).replace(/\D/g, ""));
const fbh = (p) => p.evaluate(() => window.__plan.editor.page.elements.filter((e) => e.type === "pipe" && e.kind === "fussboden").map((e) => ({ id: e.id, len: e.points.reduce((s, q, i, A) => s + (i ? Math.hypot(q.x - A[i - 1].x, q.y - A[i - 1].y) : 0), 0) })));
const bom = (p) => p.evaluate(() => window.__plan.computeBom(window.__plan.editor.project).map((x) => ({ text: x.text, qty: x.qty, spec: x.spec })));
const wide = (p) => p.evaluate(() => { const b = document.querySelector("#heizung"), all = [b, ...b.querySelectorAll(".hz-body, .hz-side, .hz-map")]; return all.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className); });
const small = (p) => p.evaluate(() => [...document.querySelectorAll("#heizung button, #heizung input, #heizung summary")].filter((e) => e.checkVisibility()).map((e) => ({ t: e.id || e.textContent, h: e.getBoundingClientRect().height })).filter((x) => x.h < 43.5));

const plain = await open(PC, "ohne", "planung.html");
await plain.evaluate(() => document.querySelector('[data-area="klima"]').click()); await plain.waitForTimeout(300); r.check("im Bereich Klima ist nichts von der Heizung zu sehen", !(await plain.isVisible("#pl-heating"))); await plain.click("#pl-devices");
r.check("Klima: Geräteliste ohne Wärmepumpe", !(await plain.$("#pl-dev-waermepumpe")) && !!(await plain.$("#pl-dev-wandgeraet")));

/* Handy: Raum aufnehmen, dann Fußbodenheizung */
const h = await open(M, "Handy", "planung.html"); await heating(h); await shot(h, "handy-1-start"); await h.click("#hz-go-floor");
r.check("ohne Raum: Maße eintippen oder aufnehmen", (await h.isVisible("#hz-w")) && (await h.isVisible("#hz-cam")));
await h.click("#hz-cam"); await h.click('[data-trade="heizung"]'); await h.click('[data-way="grob"]'); await h.click("#au-go"); await h.waitForFunction(() => window.__aufmass.phase === "room");
const look = (at) => h.evaluate(async ([a, b]) => { const v = ([x, y, z]) => ({ x, y, z }); window.__sim.look(v(a), v(b)); for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); }, [[1900, 1900, 1500], at]);
for (const [i, q] of [[30, 3750, 0], [3950, 3790, 0], [3970, 330, 0], [40, 310, 0]].entries()) { await look(q); if (i === 2) await shot(h, "handy-2-ecken"); await h.click("#au-main"); }
await h.click("#au-room-close"); await look([3960, 3790, 2500]); await h.click("#au-main"); await h.click("#au-room-close"); await h.click("#au-true-skip"); await h.waitForSelector("#au-room-done"); await h.click(".au-sheet >> text=Fertig");
await h.waitForTimeout(300); for (const s of ["#au-along-ok", "#au-end-plan"]) if (await h.isVisible(s)) await h.click(s);
await h.waitForFunction(() => !document.querySelector("#aufmass")); await heating(h, "#hz-go-floor");
r.check("aufgenommener Raum ist gleich gewählt", (await h.locator(".hz-chip.on").textContent()) === "Raum 1" && !(await h.$("#hz-w")));
const a = await metres(h); r.check("13,5 m² mit 15 cm: rund 90 m, ein Heizkreis", a > 80 && a < 96 && (await h.locator(".hz-circ li").count()) === 1, String(a)); await shot(h, "handy-3-verlegung");
r.check("Handy: nichts ragt seitlich hinaus", !(await wide(h)).length, JSON.stringify(await wide(h))); r.check("Handy: Ziele mindestens 44 px", !(await small(h)).length, JSON.stringify(await small(h)));
await h.click('[data-pipe="14x2"]'); r.check("dünneres Rohr: mehr Heizkreise", (await h.locator(".hz-circ li").count()) === 2); await shot(h, "handy-4-rohr");
await h.click('[data-gap="100"]'); const b = await metres(h); r.check("engerer Abstand: mehr Rohr", b > a * 1.35, `${a} → ${b}`);
await h.click('[data-pipe="16x2"]'); await h.click('[data-gap="100"]'); await h.locator("#hz-feed").scrollIntoViewIfNeeded(); await shot(h, "handy-5-verteiler");
const before = await h.getAttribute(".hz-in", "transform"), w = await h.locator('[data-wall="1"]').boundingBox(); await h.touchscreen.tap(w.x + w.width / 2, w.y + w.height * 0.7);
r.check("Tippen auf eine Wand verlegt den Eingang", (await h.getAttribute(".hz-in", "transform")) !== before);
const c = await metres(h); await h.locator("#hz-plan-go").scrollIntoViewIfNeeded(); await h.click("#hz-plan-go"); await h.waitForTimeout(300);
const f = await fbh(h); r.check("im Plan liegt genau diese Länge", Math.abs(f.reduce((s, e) => s + e.len, 0) / 1000 - c) < 1.2, `${c}`); await shot(h, "handy-6-plan");
const B = await bom(h), row = B.filter((x) => x.text === "Fußbodenheizung, Rohr"); r.check("Stückliste: eine Position mit der ganzen Länge, Weg zum Verteiler offen", row.length === 1 && Math.abs(row[0].qty - c) < 1.2 && B.some((x) => /bis zum Verteiler/.test(x.text) && x.qty === null), JSON.stringify(row));
await heating(h, "#hz-go-floor"); await h.click('[data-gap="150"]'); await h.locator("#hz-3d-go").scrollIntoViewIfNeeded(); await h.click("#hz-3d-go"); await h.waitForFunction(() => window.__plan.view3d.info().open && !window.__plan.view3d.info().busy);
r.check("neu verlegen ersetzt die alten Rohre", (await fbh(h)).length === 2 && (await bom(h)).filter((x) => /bis zum Verteiler/.test(x.text)).length === 1); await shot(h, "handy-7-3d");
await h.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); window.__plan.editor.undo(); }); r.check("ein Rückgängig bringt die vorige Verlegung zurück", (await fbh(h)).length === 4, String((await fbh(h)).length));
await heating(h, "#hz-go-parts"); await h.waitForSelector('#heizung[data-pics="ok"]', { timeout: 40_000 }); await shot(h, "handy-8-geraete"); r.check("Geräte am Handy: nichts ragt hinaus, Ziele groß genug", !(await wide(h)).length && !(await small(h)).length, JSON.stringify([await wide(h), await small(h)]));

/* PC: großer Raum mit eingetippten Maßen, danach Geräte */
const p = await open(PC, "PC", "planung.html"); await heating(p, "#hz-go-floor"); await p.fill("#hz-w", "8"); await p.fill("#hz-d", "5"); await p.fill("#hz-feed", "3");
r.check("8 × 5 m: drei Heizkreise, keiner zu lang", (await p.locator(".hz-circ li").count()) === 3 && !(await p.$(".hz-over"))); await p.evaluate(() => { document.activeElement.blur(); document.querySelector(".hz-side").scrollTop = 0; }); await p.mouse.move(5, 5); await shot(p, "pc-1-verlegung");
const t = await metres(p); await p.fill("#hz-feed", "5"); r.check("Weg zum Verteiler zählt je Kreis hin und zurück", (await metres(p)) - t === 12, `${t}`); await p.fill("#hz-feed", "3");
await p.fill("#hz-max", "60"); r.check("kleinere Höchstlänge: mehr Kreise", (await p.locator(".hz-circ li").count()) > 3 && !(await p.$(".hz-over"))); await p.fill("#hz-max", "100");
await p.click("#hz-plan-go"); await p.waitForTimeout(300); r.check("eigenes Blatt mit vier Wänden und sechs Rohrhälften", (await fbh(p)).length === 6 && (await p.evaluate(() => window.__plan.editor.page.elements.filter((e) => e.type === "wall").length)) === 4);
r.check("Weg zum Verteiler in der Stückliste", (await bom(p)).some((x) => /bis zum Verteiler/.test(x.text) && x.qty === 18)); await shot(p, "pc-2-plan");
await p.click("#pl-3d-open"); await p.waitForFunction(() => window.__plan.view3d.info().open && !window.__plan.view3d.info().busy); await shot(p, "pc-3-3d"); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
await heating(p, "#hz-go-parts"); await p.waitForSelector('#heizung[data-pics="ok"]', { timeout: 40_000 }); await shot(p, "pc-4-geraete");
r.check("jedes Gerät hat ein Bild", await p.evaluate(() => [...document.querySelectorAll(".hz-pic")].every((e) => e.querySelector("img")) && document.querySelectorAll(".hz-pic").length > 7));
await p.click("#hz-split"); r.check("Split: Kältemittelleitung statt Heizungswasser", !!(await p.$('[data-part="kaeltemittel"].on')) && !(await p.$('[data-part="erdleitung"]'))); await p.click("#hz-mono");
await p.click("#hz-no-ww"); r.check("ohne Warmwasser kein Speicher", !(await p.$('[data-part="warmwasserspeicher"]'))); await p.click("#hz-ww"); await p.click('[data-part="pufferspeicher"] .hz-step button:last-child'); await p.click('[data-part="wp-innen"] .hz-step button:last-child');
await p.locator('[data-part="umschaltventil"]').scrollIntoViewIfNeeded(); await shot(p, "pc-5-geraete"); await p.click("#hz-parts-go"); await p.waitForTimeout(300);
const kinds = await p.evaluate(() => window.__plan.editor.page.elements.filter((e) => e.type === "device").map((e) => e.kind)); r.check("Geräte stehen auf dem Blatt „Heizung“", ["waermepumpe", "wp-innen", "pufferspeicher", "warmwasserspeicher", "heizkreisverteiler", "ausdehnungsgefaess"].every((k) => kinds.includes(k)), kinds.join());
r.check("Kleinteile stehen in der Stückliste", (await bom(p)).some((x) => /Schlammabscheider/.test(x.text) && x.qty === 1) && (await bom(p)).some((x) => x.text === "Rohrdämmung" && x.qty === null)); await shot(p, "pc-6-plan");
await heating(p, "#hz-go-parts"); await p.click("#hz-parts-go"); r.check("nochmal übernehmen verdoppelt nichts", (await p.evaluate(() => window.__plan.editor.page.elements.filter((e) => e.type === "device").length)) === kinds.length);
const saved = await p.evaluate(() => JSON.stringify(window.__plan.editor.project)); r.check("Projekt bleibt speicherbar", saved.includes("fussboden") && saved.includes("waermepumpe"));
await p.click("#pl-3d-open"); r.check("Geräte in 3D auch ohne zweite Ebene", await p.waitForFunction(() => window.__plan.view3d.info().open && !window.__plan.view3d.info().busy).then(() => true, () => false)); await shot(p, "pc-7-3d");
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
