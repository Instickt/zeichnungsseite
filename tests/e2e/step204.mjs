// Schritt 204: Leitungscheck. Länge aus dem Plan, Grenzen aus dem Datenblatt (eingetragen), Nachfüllmenge. PC, Handy, kleines Handy.
import { BASE, launch, reporter, skipStartChoice } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await launch(); skipStartChoice(browser);
for (const [tag, width, height, m] of [["pc", 1366, 768, false], ["handy", 390, 844, true], ["klein", 320, 568, true]]) {
  const p = await (await browser.newContext({ viewport: { width, height }, hasTouch: m, isMobile: m, deviceScaleFactor: SHOT ? 2 : 1 })).newPage(); p.setDefaultTimeout(8000); p.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`));
  const shot = async (n) => { if (SHOT) { await p.evaluate(() => { document.activeElement?.blur(); document.querySelectorAll(".kp-body").forEach((x) => (x.scrollTop = 0)); }); await p.waitForTimeout(300); await p.screenshot({ path: `${SHOT}/leitungscheck-${tag}-${n}.png` }); } };
  const press = (s) => p.evaluate((q) => document.querySelector(q).click(), s), say = () => p.textContent("#kl-say");
  const fill = (s, v) => p.evaluate(([q, x]) => { const i = document.querySelector(q); i.focus(); i.value = x; i.dispatchEvent(new Event("change", { bubbles: true })); i.blur(); }, [s, v]);
  await p.goto(new URL(`planung.html${m ? "?mobil" : ""}`, BASE).href); await p.waitForFunction(() => window.__plan?.editor);
  await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
  await press("#kl-open-btn"); await p.waitForSelector("#kl-dlg[open]"); r.check(`${tag}: ohne Außengerät ein klarer Hinweis`, /noch kein Außengerät/.test(await say())); await press("#kl-close");
  await p.evaluate(() => window.__plan.editor.commit("Test", (q) => {
    const g = q.pages[0]; g.calibration = { a: { x: 0, y: 0 }, b: { x: 1000, y: 0 }, mm: 1000, mmPerPx: 1 };
    const dev = (id, kind, label, x, y) => ({ id, type: "device", kind, label, at: { x, y }, rotation: 0, width: null, depth: null, mountHeight: null, mountReference: "", color: "#37474f", model: "", note: "" });
    const pipe = (id, points, from, to, along) => ({ id, type: "pipe", kind: "kaelte-saug", points, label: "", color: "#1565c0", diameter: 9.52, dimension: '3/8"', material: "", insulation: "", flow: "none", heights: { start: null, end: null, vertical: null, reference: "" }, deviceId: from, endDeviceId: to, ...(along ? { along } : {}) });
    g.elements.push(dev("ag", "aussengeraet", "AG 1", 0, 0), dev("w1", "wandgeraet", "Büro", 9000, 2500), dev("w2", "wandgeraet", "Empfang", 4000, 3000),
      pipe("a", [{ x: 0, y: 0 }, { x: 9000, y: 0 }, { x: 9000, y: 2500 }], "ag", "w1"), pipe("b", [{ x: 4000, y: 3000 }, { x: 4000, y: 0 }], "w2", null, { id: "a", atStart: false, toStart: true }));
  }));
  await press("#kl-open-btn"); await p.waitForSelector("#kl-dlg[open]");
  r.check(`${tag}: Längen aus dem Plan, Datenblatt noch offen`, /11,5 m/.test(await p.textContent(".kl-rows")) && /7 m/.test(await p.textContent(".kl-rows")) && /Es fehlt noch/.test(await say()), await p.textContent(".kl-rows"));
  for (const [id, v] of [["each", "20"], ["total", "30"], ["maxrise", "10"], ["pre", "15"], ["gram", "20"], ["rise", "2,5"], ["extra", "2"]]) await fill(`#kl-${id}`, v);
  r.check(`${tag}: passt, Nachfüllmenge stimmt`, /passen zum Datenblatt. Für 7,5 m füllst du 150 g/.test(await say()), await say()); await shot("passt");
  await fill("#kl-each", "12"); r.check(`${tag}: zu lang wird benannt`, /Büro ist 1,5 m zu weit weg/.test(await say()), await say()); await shot("zu-lang");
  const fit = await p.evaluate(() => { const d = document.querySelector("#kl-dlg"), b = d.getBoundingClientRect(), k = d.querySelector(".kp-body"); return { ok: b.left >= -1 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1 && k.scrollWidth <= k.clientWidth + 1, small: [...d.querySelectorAll("button, input, select")].filter((x) => x.offsetParent && x.getBoundingClientRect().height < 43.5).map((x) => x.id) }; });
  r.check(`${tag}: Fenster passt${m ? ", Fingerziele" : ""}`, fit.ok && (!m || !fit.small.length), JSON.stringify(fit));
  await press("#kl-close"); await p.evaluate(() => window.__plan.editor.undo()); r.check(`${tag}: Rückgängig nimmt die letzte Eingabe zurück`, await p.evaluate(() => window.__plan.editor.project.pages[0].elements.find((e) => e.id === "ag").lines.maxEach === 20));
  if (tag === "pc") { const w = await p.evaluate(() => [...document.querySelectorAll(".bkb-bar button")].filter((b) => b.offsetParent && b.getBoundingClientRect().right > innerWidth + 1).length); r.check("Menüband passt noch", w === 0, String(w)); await shot("menueband"); }
}
r.check("keine Fehler", !errors.length, errors.join(" | ")); await browser.close(); process.exit(r.finish());
