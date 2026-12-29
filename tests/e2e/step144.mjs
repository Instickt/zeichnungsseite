// Schritt 144: Klima ist nur Klima. Kanal, Formteil und Lüftungsgerät sind weg, „Klimaleitung“ und „Kabelkanal“ öffnen eine Auswahl mit Größen, weitere Klimageräte mit Bild. PC und Handy.
import { chromium } from "playwright-core";
import { BASE, reporter, skipStartChoice } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
skipStartChoice(browser);
for (const [tag, width, height, m] of [["pc", 1440, 860, false], ["handy", 412, 860, true], ["klein", 320, 568, true]]) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: m, isMobile: m, deviceScaleFactor: SHOT ? 2 : 1 }), p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`)); p.on("response", (x) => { if (x.status() === 404) errors.push(`${tag}: 404 ${x.url()}`); });
  let n = 0; const shot = async (name) => { if (SHOT) { await p.waitForTimeout(400); await p.screenshot({ path: `${SHOT}/144-${tag}-${++n}-${name}.png` }); } };
  await p.goto(new URL(`planung.html${m ? "?mobil" : ""}`, BASE).href); await p.waitForFunction(() => window.__plan?.editor); await p.waitForTimeout(400);
  await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); window.__plan.editor.commit("Maßstab", (q) => { const g = q.pages[0]; g.calibration ??= { a: { x: 0, y: 0 }, b: { x: 1000, y: 0 }, mm: 1000 }; }); });
  const tool = (t) => p.evaluate((q) => document.querySelector(`.bkb-bar [data-ptool="${q}"], [data-ptool="${q}"]`).click(), t), els = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.page.elements)));
  const seen = (t) => p.evaluate((q) => { const b = document.querySelector(`.bkb-bar [data-ptool="${q}"]`); return !b.classList.contains("pl-not-here"); }, t);
  r.check(`${tag}: Kanal und Formteil sind weg, Kabelkanal bleibt`, !(await seen("duct")) && !(await seen("fitting")) && (await seen("cable")));
  r.check(`${tag}: „Rohr“ heißt „Klimaleitung“`, /Klimaleitung/.test(await p.textContent('.bkb-bar [data-ptool="pipe"]')));
  const inside = (sel) => p.evaluate((q) => { const b = document.querySelector(q).getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight; }, sel);
  const host = await p.locator("#pl-canvas-host").boundingBox(), y0 = host.y + host.height * 0.45, tapAt = (x, y) => (m ? p.touchscreen.tap(x, y) : p.mouse.click(x, y));
  const line = async (y) => { await tapAt(host.x + 60, y); await p.waitForTimeout(350); await tapAt(host.x + host.width - 90, y); await p.waitForTimeout(350); await p.evaluate(() => { const t = window.__plan.tools[window.__plan.tool]; t.finish(); }); await p.waitForTimeout(150); };
  await tool("pipe"); r.check(`${tag}: Auswahl für die Leitung ganz im Bild, nichts vorgewählt`, (await p.isVisible("#kt-box")) && (await inside("#kt-box")) && (await p.textContent("#kt-box .kt-chip.on")) === "offen lassen"); await shot("leitung");
  if (m) r.check(`${tag}: Fingerziele`, await p.evaluate(() => [...document.querySelectorAll("#kt-box button")].every((b) => b.getBoundingClientRect().height >= 44)));
  await p.click('#kt-box [data-size=\'1/4" + 3/8"\']'); await p.click("#kt-go"); r.check(`${tag}: „Punkt für Punkt“ gibt den Plan frei, Werkzeug bleibt an`, !(await p.isVisible("#kt-box")) && (await p.evaluate(() => window.__plan.tool)) === "pipe");
  await line(y0); await shot("menue"); await p.evaluate(() => document.querySelector("#pl-mm-apply")?.click()); await p.waitForTimeout(200);
  let e = await els(), kinds = Object.fromEntries(e.filter((x) => x.type === "pipe").map((x) => [x.kind, [x.dimension, x.diameter]]));
  r.check(`${tag}: Saug- und Flüssigkeitsleitung haben ihre Größe`, JSON.stringify(kinds) === JSON.stringify({ "kaelte-saug": ['3/8"', 9.52], "kaelte-fluessig": ['1/4"', 6.35] }), JSON.stringify(kinds));
  // Doppelleitung (Standard) = eine Position in der Stückliste; Einzelleitung = jedes Rohr für sich, bleibt nach dem Neuladen
  const bom = () => p.evaluate(() => window.__plan.computeBom(window.__plan.editor.project).filter((x) => /Kältemittel/.test(x.text)).map((x) => `${x.text}|${x.spec}|${Math.round(x.qty * 100)}`)), len = e.find((x) => x.kind === "kaelte-saug").points;
  let b = await bom(); r.check(`${tag}: Doppelleitung ist eine Position mit einfacher Länge`, b.length === 1 && b[0] === `Doppelleitung Kältemittel (Flüssigkeits- und Saugleitung)|1/4" + 3/8"|${Math.round(Math.hypot(len[1].x - len[0].x, len[1].y - len[0].y) / 10)}`, JSON.stringify(b));
  r.check(`${tag}: Beschriftung im Plan`, /Doppelleitung 1\/4" \+ 3\/8"/.test(await p.evaluate(() => window.__plan.canvas.svg.textContent)));
  await p.evaluate(() => document.querySelector("#pl-undo").click()); r.check(`${tag}: Rückgängig nimmt beide Rohre in einem Schritt weg`, !(await els()).length); await p.evaluate(() => document.querySelector("#pl-redo").click());
  await p.evaluate(() => { const E = window.__plan.editor; E.select(E.page.elements.find((x) => x.kind === "kaelte-saug").id); }); await p.waitForTimeout(100); await p.evaluate(() => (document.querySelector("#pl-fe-del") ?? document.querySelector("#pl-delete")).click()); r.check(`${tag}: Löschen nimmt beide Rohre der Doppelleitung`, !(await els()).length); await p.evaluate(() => document.querySelector("#pl-undo").click()); r.check(`${tag}: und bringt beide zurück`, (await els()).length === 2);
  await tool("pipe"); await p.click('[data-way="einzel"]'); r.check(`${tag}: Einzelleitung fragt nach dem Rohr, alles im Bild`, (await p.locator("[data-pipe]").count()) === 2 && await inside("#kt-box")); await p.click('[data-pipe="kaelte-fluessig"]'); await p.click('#kt-box [data-size=\'3/8"\']'); await shot("einzel"); await p.click("#kt-go");
  await line(y0 + 60); r.check(`${tag}: zweites Rohr ist nicht vorgewählt`, !(await p.isChecked("#pl-mm-second"))); await p.evaluate(() => document.querySelector("#pl-mm-none").click());
  b = await bom(); r.check(`${tag}: einzelnes Rohr steht getrennt in der Stückliste`, b.length === 2 && b.some((x) => x.startsWith('Kältemittel Flüssigkeitsleitung|3/8"|')), JSON.stringify(b));
  await p.evaluate(() => { const E = window.__plan.editor; E.select(E.page.elements.find((x) => x.kind === "kaelte-saug").id); }); await p.waitForTimeout(150);
  await p.evaluate(() => document.querySelector('[data-twin="einzel"]').click()); r.check(`${tag}: nachträglich auf Einzelleitungen umgestellt`, (await bom()).length === 3, JSON.stringify(await bom())); await p.evaluate(() => document.querySelector("#pl-undo").click());
  await p.waitForTimeout(1200); await p.reload(); await p.waitForFunction(() => window.__plan?.editor.page.elements.length > 2); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
  r.check(`${tag}: Doppelleitung bleibt nach dem Neuladen eine`, (await bom()).length === 2, JSON.stringify(await bom()));
  await tool("pipe"); r.check(`${tag}: Einzelleitung ist als Standard gespeichert`, (await p.getAttribute('[data-way="einzel"]', "aria-pressed")) === "true"); await p.click('[data-way="doppel"]');
  // eigene Kombination merken, neu laden, wieder entfernen
  await tool("pipe"); await p.click("#kt-own"); await shot("form"); await p.selectOption("#kt-fl", '3/8"'); await p.selectOption("#kt-sg", '3/4"'); await p.click("#kt-add"); r.check(`${tag}: eigene Größe steht dabei und ist gewählt`, (await p.textContent("#kt-box .kt-own .on")) === '3/8" + 3/4"'); await shot("eigene");
  await p.click('[data-line="kondensat"]'); await p.click('#kt-box [data-size="20 mm"]'); await p.click('[data-line="andere"]'); r.check(`${tag}: Andere Leitungen, keine doppelt`, (await p.locator("#kt-kind option").count()) === 3 && !/Heizung/.test(await p.locator("#kt-kind").textContent())); await p.click("#kt-close"); r.check(`${tag}: lässt sich schließen`, !(await p.isVisible("#kt-box")));
  await tool("cable"); r.check(`${tag}: Kabelkanal-Größen mit Bild`, (await p.locator("#kt-box .kt-tile svg").count()) === 3 && await inside("#kt-box")); await shot("kabelkanal"); await p.click("#kt-own"); await p.evaluate(() => { document.querySelector("#kt-w").value = "100"; document.querySelector("#kt-h").value = "50"; }); await p.click("#kt-add"); await p.click("#kt-go"); await line(y0 + 60);
  e = await els(); const k = e.find((x) => x.type === "duct"); r.check(`${tag}: Kabelkanal bekommt die eigene Größe`, k?.medium === "kabel" && k.width === 100 && k.height === 50, JSON.stringify([k?.width, k?.height]));
  await p.evaluate(() => { document.querySelector("#pl-mm-none, #pl-mm-close")?.click(); document.querySelector("#pl-undo").click(); }); r.check(`${tag}: Rückgängig nimmt ihn weg`, !(await els()).some((x) => x.type === "duct"));
  await tool("device"); await p.evaluate(() => { if (document.querySelector("#pl-devlist").hidden) document.querySelector("#pl-devices").click(); }); await p.waitForTimeout(500);
  const dev = await p.evaluate(() => ({ n: document.querySelectorAll(".pl-devtile").length, air: !!document.querySelector("#pl-dev-lueftungsgeraet"), pics: [...document.querySelectorAll(".pl-devtile img")].filter((i) => i.complete && i.naturalWidth).length }));
  r.check(`${tag}: zwölf Klimageräte mit Bild, kein Lüftungsgerät`, dev.n === 12 && !dev.air && dev.pics >= (m ? 6 : 11), JSON.stringify(dev)); await shot("geraete");
  await p.click("#pl-dev-kanalgeraet"); await tapAt(host.x + host.width * 0.25, y0 + 40); await p.waitForTimeout(300); r.check(`${tag}: Kanalgerät gesetzt`, (await els()).some((x) => x.type === "device" && x.kind === "kanalgeraet" && x.label === "KG 1")); await shot("gesetzt");
  // schon gezeichneter Luftkanal bleibt da und wird nicht blass
  await p.evaluate(() => window.__plan.editor.commit("alt", (q) => q.pages[0].elements.push({ id: "alt", type: "duct", points: [{ x: 0, y: 0 }, { x: 1000, y: 0 }], medium: "zuluft", label: "", color: "#1e88e5", shape: "rect", width: null, height: null, diameter: null, basis: "inner", material: "", insulation: "", flow: "none", heights: { start: null, end: null, reference: "" } })));
  r.check(`${tag}: alter Luftkanal bleibt sichtbar`, await p.evaluate(() => { const d = document.querySelector('[data-id="alt"]'); return !!d && !d.closest(".pl-other"); }));
  await p.waitForTimeout(1200); await p.reload(); await p.waitForFunction(() => window.__plan?.editor.page.elements.length > 2); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close())); await tool("pipe"); r.check(`${tag}: eigene Größe nach Neuladen noch da, lässt sich entfernen`, (await p.locator("#kt-box .kt-own").count()) === 1); await p.click("#kt-box .kt-drop"); r.check(`${tag}: entfernt`, (await p.locator("#kt-box .kt-own").count()) === 0 && (await p.textContent("#kt-box .kt-chip.on")) === "offen lassen");
  if (!m) { await p.keyboard.press("Escape"); await p.keyboard.press("k"); r.check("pc: Taste K öffnet den Kabelkanal", (await p.evaluate(() => window.__plan.tool)) === "cable" && await p.isVisible("#kt-box")); }
  await ctx.close();
}
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
