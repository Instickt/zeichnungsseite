// Prüf-Zugang: planung.html?pruefen öffnet Elektro und Heizung, alles andere ist nur anzusehen. Ohne Link bleibt alles wie immer.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const url = (u) => new URL(u, BASE).href;
await Promise.all([["PC", { viewport: { width: 1440, height: 860 } }], ["Handy", { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true }]].map(async ([tag, opts]) => {
  const ctx = await browser.newContext({ ...opts, deviceScaleFactor: SHOT ? 2 : 1, reducedMotion: "reduce" }), p = await ctx.newPage(), touch = !!opts.hasTouch; p.setDefaultTimeout(12000);
  p.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`));
  const shot = async (n) => { if (SHOT) { await p.waitForTimeout(500); await p.screenshot({ path: `${SHOT}/pruefen-${tag}-${n}.png` }); } };
  const press = (s) => (touch ? p.tap(s) : p.click(s)), tapAt = (x, y) => (touch ? p.touchscreen.tap(x, y) : p.mouse.click(x, y));
  const ready = async () => { await p.waitForFunction(() => window.__plan?.view3d); await p.waitForSelector("#pruefen-bar"); await p.waitForTimeout(500); };
  const isLocked = () => p.evaluate(() => document.documentElement.classList.contains("pruefen-zu")), state = () => p.evaluate(() => JSON.stringify(window.__plan.editor.project));
  const toArea = async (id) => { if (touch) { await p.tap("#pl-area-chip"); await p.tap(`.pl-area-dlg [data-area="${id}"]`); } else await p.click(`#pl-areas [data-area="${id}"]`); await p.waitForTimeout(500); };
  // normaler Besucher
  await p.goto(url("planung.html")); await p.waitForFunction(() => window.__plan?.view3d);
  r.check(`${tag}: ohne Link bleibt Elektro gesperrt`, (await p.evaluate(() => document.querySelector('#pl-areas [data-area="elektro"]').disabled)) && !(await p.$("#pruefen-bar")));
  await p.goto(url("planung.html?pruefen")); await ready();
  r.check(`${tag}: Begrüßung erklärt die Prüfung`, await p.isVisible("#pruefen-dlg")); await shot("1-start");
  await press("#pruefen-haus"); await p.waitForFunction(() => window.__plan.editor.page.elements.some((e) => e.type === "edev")); await p.waitForTimeout(1200);
  r.check(`${tag}: Elektro offen, Beispielhaus geladen`, !(await isLocked()) && !(await p.isVisible("#pruefen-dlg"))); await shot("2-elektro");
  await p.evaluate(() => document.getElementById("pl-el-check").scrollIntoView({ inline: "center" })); await press("#pl-el-check"); await p.waitForSelector(".el-checks"); r.check(`${tag}: Elektro-Befehl geht`, true); await shot("2b-pruefen");
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  await toArea("heizung"); r.check(`${tag}: Heizung offen`, !(await isLocked()));
  await p.evaluate(() => document.getElementById("pl-heating").scrollIntoView({ inline: "center" })); await press("#pl-heating"); await p.waitForTimeout(700); r.check(`${tag}: Heizung planen öffnet sich`, await p.isVisible("#hz-go-haus")); await shot("3-heizung");
  await p.reload(); await ready(); r.check(`${tag}: nach Neuladen noch Heizung, keine zweite Begrüßung`, (await p.evaluate(() => document.body.dataset.area)) === "heizung" && !(await p.isVisible("#pruefen-dlg")));
  for (const id of ["klima", "lueftung"]) {
    await toArea(id); r.check(`${tag}: ${id} lässt sich öffnen und ist gesperrt`, await isLocked());
    const before = await state(); await tapAt(...(touch ? [200, 350] : [600, 450])); await p.keyboard.press("Delete"); await p.keyboard.press("w");
    const b = await p.evaluate(() => { const q = [...document.querySelectorAll(".bkb-bar button")].filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect()).filter((c) => c.left > 0 && c.right < innerWidth); return q.slice(0, 6).map((c) => [c.left + c.width / 2, c.top + c.height / 2]); });
    for (const q of b) await tapAt(...q);
    r.check(`${tag}: ${id}, Befehle tun nichts`, b.length > 0 && before === (await state()) && !(await p.$("dialog[open]")) && !(await p.$("#aufmass")), String(b.length)); await shot(`4-${id}`);
  }
  for (const [page, id] of [["zeichnen", "area-2d"], ["zeichnen", "area-3d"], ["baugruppe", "area-asm"], ["struktur", "area-struktur"], ["kuehllast", "area-cooling"], ["besprechung", "area-meet"]]) {
    if (touch) { await p.tap(".m-top [aria-label^='Menü']"); const t = await p.evaluate((i) => document.getElementById(i).textContent.replace(/[❄]/g, "").trim(), id); await p.waitForTimeout(350); await p.locator(".m-area", { hasText: t }).tap(); } else await p.click(`#${id}`);
    await p.waitForURL((u) => u.pathname.includes(page)); await p.waitForSelector("#pruefen-bar"); await p.waitForTimeout(900);
    r.check(`${tag}: ${id} offen zum Ansehen, gesperrt`, await isLocked());
    const n = await p.evaluate(() => [...document.querySelectorAll(".bkb-bar button")].filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect()).filter((c) => c.left > 0 && c.right < innerWidth).slice(0, 5).map((c) => [c.left + c.width / 2, c.top + c.height / 2]));
    const sig = () => p.evaluate(() => [document.querySelectorAll("dialog[open]").length, document.querySelectorAll(".bkb-bar button.active, .bkb-bar [aria-pressed='true']").length, location.href].join()); const s0 = await sig(); for (const q of n) await tapAt(...q); r.check(`${tag}: ${id}, Befehle tun nichts`, s0 === (await sig()), `${s0} ${await sig()}`); await shot(`5-${id}`);
  }
  await press('#pruefen-bar [data-go="elektro"]'); await p.waitForURL(/planung/); await ready();
  r.check(`${tag}: Knopf führt zurück zu Elektro, Plan ist noch da`, (await p.evaluate(() => document.body.dataset.area)) === "elektro" && (await p.evaluate(() => window.__plan.editor.page.elements.length)) > 20);
  await press("#pruefen-info"); r.check(`${tag}: Prüfpunkte wieder aufrufbar`, await p.isVisible("#pruefen-dlg"));
  await p.goto(url("planung.html?pruefen=aus")); await p.waitForFunction(() => window.__plan?.view3d); r.check(`${tag}: Beenden stellt alles zurück`, !(await p.$("#pruefen-bar")) && (await p.evaluate(() => document.querySelector('#pl-areas [data-area="elektro"]').disabled)));
}));
r.check("keine Fehler", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
