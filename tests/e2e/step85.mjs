// Browser-Prüfung Schritt 85: Baugruppen – Verschieben ist aus, bis man es einschaltet; „Im Raum“, „Auf Achse“
// (Pfeile X/Y/Z), Drehen; erneuter Klick, Esc oder Klick ins Leere schaltet aus; Zurückholen zum Nullpunkt.
import { launch, reporter, BASE } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.env.OUT ?? "/tmp/asm85";
mkdirSync(OUT, { recursive: true });
const b = await launch();
const R = reporter();
const page = await b.newPage({ viewport: { width: 1400, height: 860 }, deviceScaleFactor: process.env.OUT ? 2 : 1 });
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
const idle = () => page.waitForFunction(() => !window.__asm.busy, null, { timeout: 90000 });
await page.goto(new URL("baugruppe.html", BASE).href);
await page.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase("bkbcadx-baugruppe"); q.onsuccess = q.onerror = q.onblocked = () => r(); }));
await page.reload();
await page.waitForSelector("#asm-empty:not([hidden])");
await page.click("#asm-empty-demo");
await page.waitForFunction(() => window.__asm.doc.parts.length === 3, null, { timeout: 90000 });
await idle();
const free = await page.evaluate(() => window.__asm.doc.parts.find((p) => !p.fixed).id);
await page.evaluate((id) => window.__asm.setPose(id, { p: [0, 250, 0], q: [0, 0, 0, 1] }), free);
await idle();
await page.evaluate(() => window.__asm.viewer.fit([-0.6, -1, 0.7]));
await page.waitForTimeout(200);
const pose = () => page.evaluate((id) => window.__asm.doc.parts.find((p) => p.id === id).pose, free);
const center = () => page.evaluate((id) => { const b = window.__asm.viewer.partBox(id); const c = b.getCenter(b.min.clone()); return window.__asm.viewer.screenOf([c.x, c.y, c.z]); }, free);
const drag = async (s, dx, dy) => { await page.mouse.move(s.x, s.y); await page.mouse.down(); for (let k = 1; k <= 8; k++) await page.mouse.move(s.x + (dx * k) / 8, s.y + (dy * k) / 8); await page.mouse.up(); await idle(); };
R.check("Beim Start: kein Verschieben-Knopf gedrückt", (await page.evaluate(() => window.__asm.dragMode)) === "none" && (await page.locator('[data-drag][aria-pressed="true"]').count()) === 0);
let p0 = await pose();
await drag(await center(), 80, 30);
let p1 = await pose();
R.check("Ohne Einschalten: Ziehen auf dem Teil verschiebt es nicht", JSON.stringify(p0.p) === JSON.stringify(p1.p), JSON.stringify([p0.p, p1.p]));
await page.click('[data-drag="move"]');
R.check("„Im Raum“ angeklickt: aktiv", (await page.getAttribute('[data-drag="move"]', "aria-pressed")) === "true");
await drag(await center(), 80, 30);
p1 = await pose();
R.check("Im Raum: Teil lässt sich frei ziehen", Math.hypot(p1.p[0] - p0.p[0], p1.p[1] - p0.p[1], p1.p[2] - p0.p[2]) > 5);
await page.click('[data-drag="move"]');
R.check("Erneuter Klick schaltet aus", (await page.evaluate(() => window.__asm.dragMode)) === "none");
await page.click('[data-drag="move"]');
await page.keyboard.press("Escape");
R.check("Esc schaltet aus", (await page.evaluate(() => window.__asm.dragMode)) === "none");
// Auf Achse: Teil antippen, Pfeil X ziehen
await page.click('[data-drag="axis"]');
let c = await center();
await page.mouse.click(c.x, c.y); await idle();
const tip = await page.evaluate(() => window.__asm.gizmoTip(0));
R.check("Auf Achse: Pfeile am angetippten Teil", !!tip && await page.evaluate(() => !!window.__asm.viewer.scene.getObjectByName("asm-gizmo")));
await page.screenshot({ path: `${OUT}/01-achse-pfeile.png` });
p0 = await pose();
const tip2 = await page.evaluate(() => window.__asm.gizmoTip(2));
await drag(tip2, 0, -60);
p1 = await pose();
R.check("Am Z-Pfeil gezogen: nur Z ändert sich", Math.abs(p1.p[2] - p0.p[2]) > 2 && Math.abs(p1.p[0] - p0.p[0]) < 0.01 && Math.abs(p1.p[1] - p0.p[1]) < 0.01, JSON.stringify([p0.p, p1.p]));
// Klick ins Leere beendet
{ const r = await page.evaluate(() => { const c = document.querySelector("canvas").getBoundingClientRect(); return { x: c.right - 40, y: c.bottom - 40 }; }); await page.mouse.click(r.x, r.y); }
await idle();
R.check("Klick ins Leere: Verschieben aus, Pfeile weg", (await page.evaluate(() => window.__asm.dragMode)) === "none" && !(await page.evaluate(() => !!window.__asm.viewer.scene.getObjectByName("asm-gizmo"))));
// Zurückholen über die Teileliste
await page.click(`[data-part="${free}"] .asm-recall-row`); await idle();
p1 = await pose();
const box = await page.evaluate((id) => { const b = window.__asm.viewer.partBox(id); return [b.min.x, b.min.y, b.min.z]; }, free);
R.check("Zurückholen: gerade ausgerichtet, Ecke am Nullpunkt (bzw. von Abhängigkeiten gehalten)", JSON.stringify(p1.q) === "[0,0,0,1]" && box.every((v) => Math.abs(v) < 0.01) || (await page.textContent("#toast")).includes("Abhängigkeiten"), JSON.stringify({ q: p1.q, box }));
// Zurückholen über das Menüband (am Handy unten in der Leiste)
await page.evaluate((id) => window.__asm.setPose(id, { p: [0, 250, 0], q: [0, 0, 0, 1] }), free);
await idle();
await page.click(`[data-part="${free}"]`); await idle();
R.check("Menüband: „Zurückholen“ aktiv, wenn ein Teil gewählt ist", !(await page.isDisabled("#asm-recall")));
await page.click("#asm-recall"); await idle();
{
  const p2 = await pose();
  const bx = await page.evaluate((id) => { const b = window.__asm.viewer.partBox(id); return [b.min.x, b.min.y, b.min.z]; }, free);
  R.check("Menüband-Knopf holt das gewählte Teil zum Nullpunkt", JSON.stringify(p2.q) === "[0,0,0,1]" && bx.every((v) => Math.abs(v) < 0.01) || (await page.textContent("#toast")).includes("Abhängigkeiten"), JSON.stringify({ p: p2.p, bx }));
}
// Handy: Knopf steht unten in der Leiste
{
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const m = await ctx.newPage();
  await m.goto(new URL("baugruppe.html", BASE).href);
  await m.waitForSelector("#asm-empty-demo", { state: "attached" });
  await m.evaluate(() => document.getElementById("asm-empty-demo").click());
  await m.waitForFunction(() => window.__asm?.doc.parts.length === 3, null, { timeout: 90000 });
  await m.waitForFunction(() => !window.__asm.busy, null, { timeout: 90000 });
  R.check("Handy: „Zurückholen“ in der unteren Leiste", await m.evaluate(() => { const x = document.getElementById("asm-recall"); return !!x && !!x.closest(".bkb-bar") && document.documentElement.classList.contains("m"); }));
  const id2 = await m.evaluate(() => window.__asm.doc.parts.find((p) => !p.fixed).id);
  await m.evaluate((id) => window.__asm.setPose(id, { p: [0, 250, 0], q: [0, 0, 0, 1] }), id2);
  await m.waitForFunction(() => !window.__asm.busy);
  await m.evaluate((id) => { const li = document.querySelector(`[data-part="${id}"]`); li.click(); }, id2);
  await m.waitForFunction(() => !window.__asm.busy);
  await m.evaluate(() => { const x = document.getElementById("asm-recall"); x.closest(".bkb-bar").scrollLeft = x.closest(".bkb-group").offsetLeft - 10; });
  await m.waitForTimeout(400);
  R.check("Handy: Knopf aktiv nach Antippen eines Teils", await m.evaluate(() => !document.getElementById("asm-recall").disabled));
  await m.screenshot({ path: `${OUT}/handy-zurueckholen.png` });
  await m.tap("#asm-recall");
  await m.waitForFunction(() => !window.__asm.busy);
  const q = await m.evaluate((id) => window.__asm.doc.parts.find((p) => p.id === id).pose.p, id2);
  R.check("Handy: Antippen holt das Teil zurück", Math.abs(q[1] - 250) > 1, JSON.stringify(q));
  await ctx.close();
}
R.check("Keine Fehler in der Konsole", errs.length === 0, errs.join(" | "));
await b.close();
process.exit(R.finish());
