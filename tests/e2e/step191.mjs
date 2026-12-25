// Schritt 191: Mehrere Innengeräte an einem Außengerät. Frage nach der Anzahl, eigene Leitung je Innengerät auf der gemeinsamen Strecke, Größe vom Kabelkanal, Stückliste. PC, Tablet, Handy und kleines Handy.
import { BASE, launch, reporter, skipStartChoice } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [], browser = await launch(); skipStartChoice(browser);
const run = async ([tag, width, height, m]) => {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: m, isMobile: m, deviceScaleFactor: SHOT ? 2 : 1 }), p = await ctx.newPage(); p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`));
  await p.goto(new globalThis.URL(`planung.html${m ? "?mobil" : ""}`, BASE).href); await p.waitForFunction(() => !!window.__plan);
  const shot = async (n) => { if (SHOT) { await p.waitForTimeout(250); await p.screenshot({ path: `${SHOT}/191-${tag}-${n}.png` }); } };
  const press = (s) => p.$eval(s, (b) => b.click()), text = (s) => p.textContent(s).then((t) => t.replace(/\u00a0/g, " ")), els = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.page.elements)));
  const scr = (x, y) => p.evaluate(([x, y]) => { const b = window.__plan.canvas.svg.getBoundingClientRect(), s = window.__plan.canvas.viewport.toScreen({ x, y }); return { x: b.left + s.x, y: b.top + s.y }; }, [x, y]);
  const tap = async (x, y) => { const s = await scr(x, y); if (m) await p.touchscreen.tap(s.x, s.y); else { await p.mouse.move(s.x, s.y); await p.mouse.click(s.x, s.y); } await p.waitForTimeout(80); };
  const set = async () => { if (await p.isVisible("#pl-float-set")) await p.click("#pl-float-set"); else await p.keyboard.press("Enter"); await p.waitForTimeout(120); };
  const draw = async (...pts) => { await press('[data-ptool="pipe"]'); await press("#kt-go"); for (const q of pts) await tap(...q); await set(); };
  // Fenster passt ins Bild, Knöpfe sind für Finger groß genug
  const fits = (n) => p.evaluate((touch) => { const b = document.querySelector("#pl-mm"), q = b.getBoundingClientRect(), y = [...b.querySelectorAll(".pl-mm-body button")].filter((x) => x.offsetParent); return [...(q.left < -1 || q.right > innerWidth + 1 || q.bottom > innerHeight + 1 || q.top < 0 || b.scrollWidth > b.clientWidth + 1 ? [`ragt hinaus ${Math.round(q.left)} ${Math.round(q.right)} ${Math.round(q.bottom)}`] : []), ...(touch ? y.filter((x) => x.getBoundingClientRect().height < 43.5 || x.getBoundingClientRect().width < 43.5).map((x) => x.id) : [])]; }, m).then((l) => r.check(`${tag}: ${n} passt`, !l.length, l.join(", ")));

  await p.evaluate(async () => {
    const E = await import("/src/plan/elements.ts"), { editor, fitAll } = window.__plan;
    editor.commit("Test", (q) => { q.unit = "m"; const g = q.pages.find((x) => x.id === q.activePageId); for (const [x, y, n] of [[8000, 0, "WG 1"], [3500, 2600, "WG 2"], [6000, 2600, "WG 3"]]) g.elements.push({ ...E.makeDevice({ x, y }, "wandgeraet", n), width: 800, depth: 220 }); g.elements.push({ ...E.makeDevice({ x: 0, y: 0 }, "wandgeraet", "x"), id: "rand" }); });
    fitAll(); editor.commit("Test", (q) => { const g = q.pages.find((x) => x.id === q.activePageId); g.elements = g.elements.filter((e) => e.id !== "rand"); });
  });
  // Legende und Meldungen liegen auf dem kleinen Handy über den Leitungen, die hier angetippt werden
  if (tag === "klein") await p.addStyleTag({ content: ".pl-legend, #pl-legend, .toast, #toast, #toasts { display: none !important; }" });
  // Außengerät setzen: zuerst die Anzahl
  await press("#pl-devices"); await p.click("#pl-dev-aussengeraet"); await tap(0, 0); await p.waitForSelector("#pl-mm-units-3");
  r.check(`${tag}: erste Frage nach dem Setzen: wie viele Innengeräte`, /^Wie viele Innengeräte schließt du an AG 1 an\?/.test(await text("#pl-mm .pl-mm-body"))); await fits("Frage nach der Anzahl");
  const wide = () => p.evaluate(() => document.querySelector(".pl-device[data-id] circle") && Number([...document.querySelectorAll(".pl-device")].find((g) => g.querySelector("circle")).querySelector("rect:not(.pl-sel-halo-fill)").getAttribute("width")));
  await p.click("#pl-mm-units-1"); const w1 = await wide(); await p.click("#pl-mm-units-3"); const w3 = await wide(); await shot("1-anzahl");
  r.check(`${tag}: Außengerät wird im Plan größer`, w3 > w1 * 1.08, `${w1} → ${w3}`);
  r.check(`${tag}: Anzahl gespeichert und am Gerät zu lesen`, (await els()).some((e) => e.units === 3) && (await p.locator("text.pl-label", { hasText: "3 Innengeräte" }).count()) === 1);
  await p.click("#pl-mm-done");

  // erste Leitung im Kabelkanal, ohne die neue Frage
  await draw([0, 0], [8000, 0]); r.check(`${tag}: erste Leitung fragt wie gewohnt`, await p.isVisible("#pl-mm-duct")); await p.check("#pl-mm-duct", { force: true }); await p.check("#pl-mm-elec", { force: true }); await p.click("#pl-mm-apply");
  // zweite trifft darauf
  await draw([3500, 2600], [3500, 0]); await p.waitForSelector("#pl-mm-own"); await fits("Frage beim Zusammenlaufen"); await shot("2-frage");
  r.check(`${tag}: Frage nennt das Außengerät`, /Eigene Leitung bis AG 1/.test(await text("#pl-mm")) && /Abzweig/.test(await text("#pl-mm")));
  await p.click("#pl-mm-own"); r.check(`${tag}: danach „Was läuft mit?“`, await p.isVisible("#pl-mm-elec")); await p.check("#pl-mm-elec", { force: true }); await p.click("#pl-mm-apply");
  await p.waitForSelector("#pl-mm-fit"); await fits("Frage zum Kanal"); r.check(`${tag}: Kanal: zwei Klimaleitungen, größerer Vorschlag`, /2 Klimaleitungen/.test(await text("#pl-mm")) && /80 × 60/.test(await text("#pl-mm-fit")), await text("#pl-mm")); await shot("3-kanal"); await p.click("#pl-mm-fit");
  await draw([6000, 2600], [6000, 0]); await p.waitForSelector("#pl-mm-own"); await p.click("#pl-mm-own"); await p.check("#pl-mm-elec", { force: true }); await p.click("#pl-mm-apply");
  await p.waitForSelector("#pl-mm-fit"); r.check(`${tag}: dritte Leitung: Kanal wächst noch einmal`, /3 Klimaleitungen/.test(await text("#pl-mm")) && /110 × 75/.test(await text("#pl-mm-fit")), await text("#pl-mm")); await p.click("#pl-mm-fit");
  r.check(`${tag}: passt, kein Fenster mehr`, !(await p.isVisible("#pl-mm")) && (await els()).some((e) => e.type === "duct" && e.width === 110));
  const bom = () => p.evaluate(async () => { const B = await import("/src/plan/bom.ts"); return B.computeBom(window.__plan.editor.project).map((x) => ({ text: x.text, spec: x.spec, qty: x.qty, pieces: x.line?.pieces?.map((v) => Math.round(v / 100) / 10) })); });
  const near = (a, b) => a && a.length === b.length && [...a].sort((x, y) => x - y).every((v, i) => Math.abs(v - b[i]) < 0.15);
  let b = await bom(), t = b.find((x) => /^Doppelleitung/.test(x.text));
  r.check(`${tag}: Stückliste: drei ganze Längen, kein Abzweig`, near(t.pieces, [6.1, 8, 8.6]) && !b.some((x) => /T-Stück|Abzweig/.test(x.text) && /Kälte/.test(x.text)), JSON.stringify(b));
  r.check(`${tag}: Kabel zählt auch dreimal, Kanal einmal`, near(b.find((x) => /Elektro|Strom/.test(x.text) && x.pieces)?.pieces, [6.1, 8, 8.6]) && near(b.find((x) => x.text === "Kabelkanal")?.pieces, [8]), JSON.stringify(b));
  r.check(`${tag}: im Plan liegen die Leitungen nebeneinander`, (await p.locator("polyline.pl-rider").count()) === 2 && (await p.locator("text.pl-label", { hasText: "3 Klimaleitungen" }).count()) === 1);
  await p.keyboard.press("Escape"); await tap(1500, -2500); await shot("4-plan");

  // vierte als Abzweig, dann doch eigene Leitung; das Außengerät wächst mit
  await p.evaluate(async () => { const E = await import("/src/plan/elements.ts"); window.__plan.editor.commit("Test", (q) => { q.pages.find((x) => x.id === q.activePageId).elements.push({ ...E.makeDevice({ x: 1800, y: 2600 }, "wandgeraet", "WG 4"), width: 800, depth: 220 }); }); });
  await draw([1800, 2600], [1800, 0]); await p.click("#pl-mm-tee-way"); await p.click("#pl-mm-none"); b = await bom(); r.check(`${tag}: Abzweig bleibt möglich`, b.some((x) => /T-Stück|Abzweig/.test(x.text) && /Kälte|Kält/.test(x.text)), JSON.stringify(b.map((x) => x.text)));
  r.check(`${tag}: Außengerät zählt mit: 4 Innengeräte`, (await els()).some((e) => e.units === 4));
  await p.keyboard.press("Control+z"); await p.waitForTimeout(80); r.check(`${tag}: Rückgängig nimmt Leitung und Anzahl zusammen zurück`, (await els()).some((e) => e.units === 3)); await p.keyboard.press("Control+y");
  // gespeichert und wieder geladen
  const same = await p.evaluate(async () => { const S = await import("/src/plan/storage.ts"), T = await import("/src/plan/trunk.ts"), g = S.parsePlan(S.serializePlan({ project: window.__plan.editor.project, assets: {} })).project.pages[0]; return T.ridersOf(g).filter((x) => T.leads(x.line)).length; });
  r.check(`${tag}: nach dem Speichern noch da`, same === 2, String(same));
  await ctx.close();
};
const sizes = [["pc", 1440, 900, false], ["tablet", 820, 1180, true], ["handy", 412, 860, true], ["klein", 320, 568, true]].filter(([t]) => !process.env.ONLY || t === process.env.ONLY);
for (let i = 0; i < sizes.length; i += 2) await Promise.all(sizes.slice(i, i + 2).map((s) => run(s).catch(async (e) => r.check(`${s[0]}: Ablauf`, false, e.message.split("\n").slice(0, 4).join(" ") + (e.stack.match(/step191\.mjs:\d+/)?.[0] ?? "")))));
r.check("keine Fehler", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
