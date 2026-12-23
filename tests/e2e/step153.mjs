// Schritt 153: Bereich Elektro. Raum aufziehen, ausstatten, Verteiler setzen, prüfen, Stromkreise, Wand; Handy und PC.
// Der Bereich ist noch gesperrt: ohne Angabe wird nur die Sperre geprüft. Ganzer Ablauf: Build mit VITE_ALLE_BEREICHE=1 und OFFEN=1.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const M = { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 2 : 1 }, PC = { viewport: { width: 1440, height: 860 }, deviceScaleFactor: SHOT ? 2 : 1 };
async function open(opts, tag) {
  const ctx = await browser.newContext({ ...opts, reducedMotion: "reduce" });
  await ctx.addInitScript(() => localStorage.setItem("bkbcadx.plan.bereich", "elektro"));
  const p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`));
  await p.goto(new URL("planung.html", BASE).href); await p.waitForFunction(() => window.__plan?.view3d); await p.waitForTimeout(400);
  await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close())); return p;
}
const shot = async (p, name) => { if (SHOT) { await p.waitForTimeout(500); await p.screenshot({ path: `${SHOT}/elektro-${name}.png` }); } };
const run = async (p, cmd) => { await p.evaluate((c) => document.getElementById(`pl-el-${c}`).click(), cmd); await p.waitForTimeout(450); };
const devs = (p) => p.evaluate(() => window.__plan.editor.page.elements.filter((e) => e.type === "edev").map((e) => ({ id: e.id, kind: e.kind, at: e.at, circuit: e.circuit, z: e.z })));
const at = (p, w) => p.evaluate(([x, y]) => { const b = document.getElementById("pl-canvas-host").getBoundingClientRect(), s = window.__plan.canvas.viewport.toScreen({ x, y }); return [s.x + b.left, s.y + b.top]; }, w);
const small = (p) => p.evaluate(() => [...document.querySelectorAll("#el-pop button:not(.el-x), #el-pop select, #el-pop input, #el-sheet button")].filter((e) => e.checkVisibility()).map((e) => ({ t: e.textContent.slice(0, 20), h: Math.round(e.getBoundingClientRect().height) })).filter((x) => x.h < 44));
const out = (p) => p.evaluate(() => { const e = document.querySelector("#el-pop, #el-sheet"); if (!e) return "kein Fenster"; const b = e.getBoundingClientRect(); return b.left < -1 || b.right > innerWidth + 1 || b.top < -1 || b.bottom > innerHeight + 1 || document.documentElement.scrollWidth > innerWidth + 1 ? `${b.left} ${b.top} ${b.right} ${b.bottom}` : ""; });

if (!process.env.OFFEN) {
  for (const [o, t] of [[PC, "PC"], [M, "Handy"]]) { const p = await open(o, t); r.check(`${t}: Elektro ist gesperrt, kein Befehl sichtbar`, !(await p.isVisible("#pl-el-outfit")) && !(await p.isVisible("#pl-el-steckdose"))); }
} else for (const [opts, tag] of [[PC, "PC"], [M, "Handy"]]) {
  const p = await open(opts, tag), touch = !!opts.hasTouch, tap = async (q) => { if (touch) await p.touchscreen.tap(...q); else { await p.mouse.move(...q); await p.mouse.down(); await p.mouse.up(); } await p.waitForTimeout(450); };
  const fits = async (what) => { const o = await out(p); r.check(`${tag}: ${what} passt auf den Bildschirm`, !o, o); if (touch) { const s = await small(p); r.check(`${tag}: ${what}, Ziele mindestens 44 px`, !s.length, JSON.stringify(s)); } };
  await run(p, "room"); r.check(`${tag}: zuerst Wohnung oder Betrieb`, await p.isVisible('[data-use="wohnung"]')); await fits("Startwahl"); await p.click('[data-use="wohnung"]'); await p.waitForTimeout(350);
  const b = await p.locator("#pl-canvas-host").boundingBox(), A = [b.x + b.width * 0.25, b.y + b.height * 0.3], B = [b.x + b.width * 0.6, b.y + b.height * 0.6];
  if (touch) { const s = await p.context().newCDPSession(p), t = (type, q) => s.send("Input.dispatchTouchEvent", { type, touchPoints: q ? [{ x: q[0], y: q[1] }] : [] }); await t("touchStart", A); for (let i = 1; i <= 6; i++) await t("touchMove", A.map((v, k) => v + ((B[k] - v) * i) / 6)); await t("touchEnd"); }
  else { await p.mouse.move(...A); await p.mouse.down(); await p.mouse.move(...B, { steps: 5 }); await p.mouse.up(); }
  await p.waitForTimeout(400); r.check(`${tag}: Raum aufgezogen, Ausstatten geht auf`, (await p.evaluate(() => window.__plan.editor.page.electro.rooms.length)) === 1 && (await p.isVisible('[data-l="2"]'))); await fits("Raum ausstatten");
  r.check(`${tag}: Vorschau steht im Plan`, (await p.locator(".el-ghost").count()) > 0); await p.waitForTimeout(350); await p.click('[data-l="3"]'); await shot(p, `${tag}-1-raum`); await p.click('[data-do="ok"]'); await p.waitForTimeout(350);
  const n = (await devs(p)).length; r.check(`${tag}: Bauteile gesetzt, Verteiler wird verlangt`, n > 1 && (await p.locator("#el-pop").getAttribute("data-title")) === "Erst der Verteiler", String(n));
  await run(p, "verteiler"); const R = await p.evaluate(() => { const P = window.__plan.editor.page.electro.rooms[0].pts, x = P.map((q) => q.x), y = P.map((q) => q.y); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; });
  await tap(await at(p, [R[0] + 150, (R[1] + R[3]) / 2])); let D = await devs(p);
  r.check(`${tag}: Verteiler sitzt, jeder Verbraucher hat einen Stromkreis`, D.some((d) => d.kind === "verteiler") && D.filter((d) => /^(steckdose|leuchte|wandleuchte)/.test(d.kind)).every((d) => d.circuit > 0));
  await run(p, "geraet"); await p.click('[data-t="0"]'); await fits("Gerät setzen"); await tap(await at(p, [(R[0] + R[2]) / 2, R[3] - 150])); r.check(`${tag}: Herd gesetzt`, (await devs(p)).some((d) => d.kind === "herd")); await p.click('[data-do="ok"]'); await p.waitForTimeout(300);
  D = await devs(p); const herd = D.find((d) => d.kind === "herd"); await tap(await at(p, [herd.at.x, herd.at.y])); r.check(`${tag}: Antippen zeigt Kabel und Sicherung, sonst nichts`, (await p.locator("#el-pop .el-result").textContent()).includes("NYM-J 5×") && !(await p.$(".m-picker-wrap.is-open"))); await fits("Bauteil"); await shot(p, `${tag}-2-herd`);
  await p.click('#el-pop [data-do="ok"]'); await run(p, "calc"); await fits("Kabel berechnen"); await run(p, "check"); r.check(`${tag}: Prüfung meldet Ergebnisse`, (await p.locator(".el-checks li, .el-checks button").count()) > 2); await fits("Plan prüfen");
  await run(p, "light"); await fits("Licht berechnen"); await run(p, "basis"); await fits("Zuleitung"); r.check(`${tag}: Zuleitung mit Potentialausgleich gerechnet`, /Potentialausgleich 10 mm²/.test(await p.textContent("#el-pop")));
  await run(p, "wall"); r.check(`${tag}: Wand von vorn`, (await p.locator(".el-wallsvg .wd").count()) > 0); await fits("Wand"); await p.click("#el-back");
  await run(p, "board"); const rows = await p.locator(".bd-list tr[data-no]").count(); r.check(`${tag}: Verteiler zeigt alle Stromkreise`, rows === new Set((await devs(p)).map((d) => d.circuit).filter(Boolean)).size, String(rows)); await fits("Verteiler"); r.check(`${tag}: Hinweise auf den Shop im Verteiler`, (await p.locator(".el-shop a[target=_blank]").count()) > 1); await shot(p, `${tag}-3-verteiler`); await p.click("#el-back");
  const bom = await p.evaluate(() => window.__plan.computeBom(window.__plan.editor.project).map((x) => x.text + (x.spec ?? ""))); r.check(`${tag}: Stückliste mit Dosen und Kabel`, bom.some((t) => /NYM-J/.test(t)) && bom.some((t) => /teckdose/.test(t)));
  const total = (await devs(p)).length; await p.evaluate(() => window.__plan.editor.undo()); r.check(`${tag}: Rückgängig nimmt das letzte Bauteil weg`, (await devs(p)).length === total - 1);
  if (!touch) { const s = (await devs(p)).find((d) => d.kind.startsWith("steckdose")), a = await at(p, [s.at.x, s.at.y]); await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(a[0] - 40, a[1] + 2, { steps: 4 }); await p.mouse.move(a[0] - 90, a[1] + 4, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(300); const t = (await devs(p)).find((d) => d.id === s.id); r.check("PC: Ziehen verschiebt, die Dose bleibt an der Wand", (t.at.x !== s.at.x || t.at.y !== s.at.y) && Math.min(Math.abs(t.at.x - R[0]), Math.abs(t.at.x - R[2]), Math.abs(t.at.y - R[1]), Math.abs(t.at.y - R[3])) < 80, JSON.stringify([s.at, t.at])); }
}
r.check("keine Seitenfehler", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
