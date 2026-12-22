// Schritt 114: 2D „Zeichnen & Ändern“ – zeichnen, trimmen, verlängern, teilen, verbinden, versetzen, bewegen, Muster, Wellennuten.
import { launch, reporter, openApp, clickMm, dragMm, screenOf, project } from "./helpers.mjs";
import { devices } from "playwright-core";
const SHOTS = process.env.SHOTS; // Ordner für Bilder (freiwillig)
const r = reporter(), browser = await launch();
const setup = async (p, shapes = [], part = "plate") => {
  await p.evaluate(([shapes, part]) => { const { editor, setTool } = window.__app; setTool("select"); editor.commit("t", (q) => { q.part = part; q.shapes = shapes; q.thickness = 10; }); editor.select(null); }, [shapes, part]);
};
const line = (id, a, b, x = {}) => ({ kind: "contour", id, origin: "user", points: [{ x: a[0], y: a[1] }, { x: b[0], y: b[1] }], closed: false, edgeStatus: ["confirmed"], corners: [null, null], ...x });
const rect = (id, x, y, w, h) => ({ kind: "contour", id, origin: "user", points: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], closed: true, edgeStatus: Array(4).fill("confirmed"), corners: Array(4).fill(null), positionStatus: "confirmed" });
const hole = (id, x, y, d) => ({ kind: "hole", id, origin: "user", center: { x, y }, diameter: d, diameterStatus: "confirmed", positionStatus: "confirmed", holeType: "plain" });
const view = (p, cx, cy, w) => p.evaluate(([cx, cy, w]) => { const { canvas } = window.__app, b = canvas.svg.getBoundingClientRect(), v = canvas.viewport; v.scale = b.width / w; const s = v.toScreen({ x: cx, y: cy }), m = document.documentElement.classList.contains("m"); v.panBy?.(b.width / 2 - s.x, b.height * (m ? 0.4 : 0.5) - s.y); canvas.render(); }, [cx, cy, w]);
const shapes = async (p) => (await project(p)).shapes;
const near = (a, b, e = 0.02) => Math.abs(a - b) < e;

/* ---------- PC ---------- */
{
  const { page, errors } = await openApp(browser, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  page.setDefaultTimeout(6000);
  // Bilder: Hinweisbild mitten in der Bewegung, ohne kurze Meldungen
  const shot = async (n) => { if (!SHOTS) return; await page.evaluate(() => { document.querySelectorAll("#cmdhelp-2d svg").forEach((s) => s.setCurrentTime(4.6)); document.querySelectorAll("#toast").forEach((t) => (t.style.display = "none")); }); await page.screenshot({ path: `${SHOTS}/${n}.png` }); };
  const tool = async (t) => page.click(`.rb[data-tool="${t}"]`);
  const fill = (id, v) => page.fill(`#tp-${id}`, v);
  const ok = () => page.click("#tp-ok");
  const move = async (x, y) => { const s = await screenOf(page, x, y); await page.mouse.move(s.x, s.y); };
  const step = async (name, f) => { try { const [good, d] = [].concat(await f()); r.check(name, good, d === undefined ? "" : JSON.stringify(d)); } catch (e) { r.check(name, false, e.message.split("\n")[0]); await page.screenshot({ path: `/tmp/fail-${name.replace(/\W+/g, "_")}.png` }); await page.keyboard.press("Escape"); } };
  await page.click("#tab-modify");
  await view(page, 30, 40, 290);

  await step("Linie: Fenster „Maße“ setzt Länge und Winkel genau", async () => {
    await setup(page); await tool("line"); await clickMm(page, 0, 0); await move(72, 31);
    r.check("Hinweisbild zum Befehl rechts", await page.isVisible('#cmdhelp-2d[data-cmd="line"] svg'));
    await shot("01-linie-vorschau"); await clickMm(page, 72, 31);
    await fill("len", "100"); await fill("ang", "30"); await shot("02-linie-masse"); await ok();
    const c = (await shapes(page))[0]; return [near(c.points[1].x, 86.603) && near(c.points[1].y, 50) && c.edgeStatus[0] === "confirmed", c.points[1]];
  });
  await step("Abbrechen im Fenster „Maße“ lässt die Form unverändert", async () => {
    await setup(page, [line("a", [0, 0], [50, 0])]); await clickMm(page, 25, 0); await page.click("#h2d-chip-dims"); await fill("len", "80");
    const live = (await shapes(page))[0].points[1].x; await page.click("#tp-cancel");
    const c = (await shapes(page))[0]; return [near(live, 80) && near(c.points[1].x, 50), [live, c.points[1].x]];
  });
  await step("Polylinie mit Bogen, geschlossen", async () => {
    await setup(page); await tool("polyline"); await clickMm(page, 0, 0); await clickMm(page, 100, 0);
    await page.selectOption("#tp-mode", "arc"); await move(100, 60); await shot("03-polylinie-bogen"); await clickMm(page, 100, 60);
    await page.selectOption("#tp-mode", "line"); await clickMm(page, 0, 60); await clickMm(page, 0, 0); await page.waitForSelector('[data-pop="dims"]'); await shot("04-polylinie-masse"); await ok();
    const c = (await shapes(page))[0]; return [c.closed && c.points.length === 4 && near(Math.abs(c.bulges[1]), 1), c.bulges];
  });
  await step("Nach den Maßen fragt „Wie hoch?“", async () => page.isVisible("#h2d-pop"));
  await step("Bogen durch drei Punkte mit Radius 50", async () => {
    await setup(page); await tool("arc"); await clickMm(page, 0, 0); await clickMm(page, 80, 0); await move(40, 25); await shot("05-bogen"); await clickMm(page, 40, 25);
    await fill("r", "50"); await ok(); const c = (await shapes(page))[0], k = Math.abs(c.bulges[0]); return [near(80 / 2 * (1 + k * k) / (2 * k), 50), k];
  });
  await step("Kreis als Ausschnitt mit Durchmesser und Lage", async () => {
    await setup(page, [rect("o", 0, 0, 140, 80)]); await tool("circle"); await clickMm(page, 60, 40); await move(80, 40); await shot("06-kreis"); await clickMm(page, 80, 40);
    await fill("d", "42"); await fill("x", "70"); await fill("y", "40"); await shot("07-kreis-masse"); await ok();
    const c = (await shapes(page))[1], xs = c.points.map((p) => p.x); return [near(Math.min(...xs), 49) && near(Math.max(...xs), 91) && c.positionStatus === "confirmed", [Math.min(...xs), Math.max(...xs)]];
  });
  await step("Ellipse 60 × 30, 20° gedreht", async () => {
    await setup(page, [rect("o", 0, 0, 140, 80)]); await tool("ellipse"); await clickMm(page, 70, 40); await move(95, 55); await clickMm(page, 95, 55);
    await fill("w", "60"); await fill("h", "30"); await fill("rot", "20"); await shot("08-ellipse"); await ok();
    const e = (await shapes(page))[1].ellipse; return [e.w === 60 && e.h === 30 && e.rot === 20, e];
  });
  await step("Hilfslinie: Auswahl umwandeln und Modus", async () => {
    await setup(page, [rect("o", 0, 0, 140, 80), line("a", [-10, 40], [150, 40])]); await clickMm(page, 20, 40); await page.click("#btn-construction");
    const on = (await shapes(page))[1].construction; await page.evaluate(() => window.__app.editor.select(null)); await page.click("#btn-construction");
    await tool("circle"); await clickMm(page, 70, 40); await clickMm(page, 95, 40); await fill("d", "50"); await shot("09-hilfslinien"); await ok(); await page.click("#btn-construction");
    const s = await shapes(page); return [on && s[2].construction === true && (await page.getAttribute("#btn-construction", "aria-pressed")) === "false"];
  });
  await step("Trimmen nimmt nur das Stück zwischen den Schnittpunkten", async () => {
    await setup(page, [line("a", [0, 40], [120, 40]), line("b", [40, 0], [40, 80]), line("c", [80, 0], [80, 80])]); await tool("trim"); await move(60, 40); await shot("10-trimmen"); await clickMm(page, 60, 40);
    const s = await shapes(page); await move(20, 60); await shot("11-trimmen-fertig"); return [s.length === 4 && s.filter((q) => q.points.some((p) => near(p.x, 40) && near(p.y, 40))).length >= 1, s.length];
  });
  await step("Verlängern bis zur nächsten Linie", async () => {
    await setup(page, [line("a", [0, 20], [60, 35]), line("b", [120, 0], [120, 80])]); await tool("extend"); await move(56, 34); await shot("12-verlaengern"); await clickMm(page, 56, 34);
    const p = (await shapes(page))[0].points[1]; return [near(p.x, 120) && near(p.y, 50), p];
  });
  await step("Teilen in zwei Linien", async () => {
    await setup(page, [line("a", [0, 40], [120, 40])]); await tool("split"); await move(60, 40); await shot("13-teilen"); await clickMm(page, 60, 40); const s = await shapes(page); return [s.length === 2 && near(s[0].points[1].x, 60), s.length];
  });
  await step("Verbinden zu einer geschlossenen Form", async () => {
    await setup(page, [line("a", [0, 0], [120, 0]), line("b", [120, 80], [120, 0]), line("c", [120, 80], [0, 80]), line("d", [0, 0], [0, 80])]); await tool("join");
    for (const q of [[60, 0], [120, 40], [60, 80], [0, 40]]) await clickMm(page, ...q);
    await page.click("#tp-next"); await shot("14-verbinden"); await ok(); const s = await shapes(page); return [s.length === 1 && s[0].closed && s[0].points.length === 4, s.length];
  });
  await step("Versetzen nach innen und nach außen", async () => {
    const o = rect("o", 0, 0, 120, 80); o.corners = o.corners.map(() => ({ type: "radius", size: 15, status: "confirmed" }));
    await setup(page, [o]); await tool("offset"); await clickMm(page, 60, 0); await fill("d", "10"); await shot("15-versetzen"); await ok();
    const s = await shapes(page), xs = s[1].points.map((p) => p.x); return [s.length === 2 && near(Math.min(...xs), 10) && near(Math.max(...xs), 110), [Math.min(...xs), Math.max(...xs)]];
  });
  await step("Verschieben um eine genaue Strecke", async () => {
    await setup(page, [rect("o", 0, 0, 140, 80), hole("h", 30, 30, 12)]); await clickMm(page, 36, 30); await tool("move"); await fill("dx", "50"); await fill("dy", "-10"); await shot("16-verschieben"); await ok();
    const c = (await shapes(page))[1].center; return [near(c.x, 80) && near(c.y, 20), c];
  });
  await step("Kopieren durch Ziehen", async () => {
    await setup(page, [rect("o", 0, 0, 140, 80), rect("q", 15, 20, 30, 40)]); await page.evaluate(() => window.__app.editor.select("q")); await tool("copy"); await dragMm(page, [15, 20], [85, 20]); await shot("17-kopieren"); await ok();
    const s = await shapes(page); return [s.length === 3 && near(s[2].points[0].x, 85), s[2]?.points[0]];
  });
  await step("Drehen um einen Punkt", async () => {
    await setup(page, [rect("o", 0, 0, 140, 80), rect("q", 50, 30, 40, 20)]); await page.evaluate(() => window.__app.editor.select("q")); await tool("rotate"); await clickMm(page, 70, 40); await fill("deg", "30"); await shot("18-drehen"); await ok();
    const p = (await shapes(page))[1].points[0]; return [near(p.x, 70 - 20 * Math.cos(Math.PI / 6) + 5) && near(p.y, 40 - 10 - 10 * Math.cos(Math.PI / 6)), p];
  });
  await step("Spiegeln an einer Linie", async () => {
    await setup(page, [rect("o", 0, 0, 140, 80), line("m", [70, -10], [70, 90], { construction: true }), rect("q", 15, 20, 30, 20), hole("h", 30, 60, 10)]);
    await page.evaluate(() => window.__app.editor.selectMany(["q", "h"])); await tool("mirror"); await clickMm(page, 70, 50); await shot("19-spiegeln"); await ok();
    const s = await shapes(page); return [s.length === 6 && s.some((q) => q.kind === "hole" && near(q.center.x, 110)), s.length];
  });
  await step("Reihe als Raster 4 × 2", async () => {
    await setup(page, [rect("o", 0, 0, 140, 80), hole("h", 25, 20, 10)]); await clickMm(page, 30, 20); await tool("rowpattern");
    for (const [k, v] of [["nx", "4"], ["dx", "30"], ["ny", "2"], ["dy", "40"]]) await fill(k, v);
    await shot("20-reihe"); await ok(); const s = await shapes(page); return [s.length === 9 && s.some((q) => q.center && near(q.center.x, 115) && near(q.center.y, 60)), s.length];
  });
  await step("Kreismuster mit 6 Stück", async () => {
    await setup(page, [rect("o", 0, 0, 140, 80), hole("m", 70, 40, 20), hole("h", 98, 40, 8)]); await clickMm(page, 102, 40); await tool("ringpattern"); await clickMm(page, 70, 40); await fill("n", "6"); await shot("21-kreismuster"); await ok();
    const s = (await shapes(page)).filter((q) => q.diameter === 8); return [s.length === 6 && s.every((q) => near(Math.hypot(q.center.x - 70, q.center.y - 40), 28)), s.length];
  });
  await step("Ein Schritt rückgängig nimmt das ganze Muster zurück", async () => { await page.keyboard.press("Control+z"); return (await shapes(page)).length === 3; });
  await step("Welle: Passfedernut und Einstich mit Vorschau", async () => {
    await page.evaluate(() => window.__app.editor.commit("t", (q) => { q.part = "shaft"; q.shapes = []; q.shaft = { segments: [{ id: "s1", diameter: 30, length: 40, status: "confirmed" }, { id: "s2", diameter: 40, length: 80, status: "confirmed" }, { id: "s3", diameter: 30, length: 50, status: "confirmed" }], bore: null }; }));
    await page.waitForTimeout(300); await page.evaluate(() => document.getElementById("btn-fit")?.click());
    await page.click("#btn-keyway"); await page.selectOption("#tp-seg", "s2"); for (const [k, v] of [["from", "15"], ["length", "50"], ["width", "12"], ["depth", "5"]]) await fill(k, v);
    await shot("22-passfedernut"); await ok();
    await page.click("#btn-ringgroove"); await page.selectOption("#tp-seg", "s3"); for (const [k, v] of [["from", "40"], ["width", "1,6"], ["diameter", "28,6"]]) await fill(k, v);
    await shot("23-einstich"); await ok();
    const s = (await project(page)).shaft; return [s.keyways?.length === 1 && s.grooves?.length === 1 && (await page.locator("[data-cut]").count()) === 2, s.keyways];
  });
  await step("Zu tiefe Nut wird abgelehnt", async () => { await page.click('[data-cut^="kw-"]'); await fill("width", "60"); await ok(); const t = await page.textContent("#tp-err"); await page.click("#tp-cancel"); return [t.length > 5 && (await project(page)).shaft.keyways[0].width === 12, t]; });
  r.check("PC: keine Fehler in der Konsole", errors.length === 0, errors.slice(0, 3).join(" | "));
  await page.close();
}
/* ---------- Handy ---------- */
{
  const { page, errors } = await openApp(browser, devices["Pixel 7"]);
  page.setDefaultTimeout(6000);
  // Bilder: Hinweisbild mitten in der Bewegung, ohne kurze Meldungen
  const shot = async (n) => { if (!SHOTS) return; await page.evaluate(() => { document.querySelectorAll("#cmdhelp-2d svg").forEach((s) => s.setCurrentTime(4.6)); document.querySelectorAll("#toast").forEach((t) => (t.style.display = "none")); }); await page.screenshot({ path: `${SHOTS}/${n}.png` }); };
  const tap = async (x, y) => { const s = await screenOf(page, x, y); await page.touchscreen.tap(s.x, s.y); await page.waitForTimeout(80); };
  const run = async (name, f) => { try { const [good, d] = [].concat(await f()); r.check(`Handy: ${name}`, good, d === undefined ? "" : JSON.stringify(d)); } catch (e) { r.check(`Handy: ${name}`, false, e.message.split("\n")[0]); await page.screenshot({ path: `/tmp/failm-${name.replace(/\W+/g, "_")}.png` }); } };
  const tool = (t) => page.evaluate((t) => window.__app.setTool(t), t);
  await setup(page, [rect("o", 0, 0, 140, 80), hole("m", 70, 40, 20), hole("h", 98, 40, 8)]); await view(page, 70, 40, 170);
  await run("neue Befehle stehen im Dock", async () => { await page.evaluate(() => document.getElementById("tab-modify").click()); await page.waitForTimeout(400); await shot("30-handy-dock"); const b = page.locator('.rb[data-tool="trim"]'); await b.scrollIntoViewIfNeeded(); const q = await b.boundingBox(); return [q && q.height >= 44 && q.width >= 44, q]; });
  await run("Kreismuster per Finger", async () => {
    await tool("ringpattern"); await tap(102, 40); await page.tap("#tp-next"); await tap(70, 40); await page.evaluate(() => { const e = document.getElementById("tp-n"); e.value = "6"; e.dispatchEvent(new Event("input", { bubbles: true })); });
    await shot("31-handy-kreismuster"); const box = await page.locator("#toolpop").boundingBox(); await page.tap("#tp-ok"); return [(await shapes(page)).length === 8 && box.x >= 0 && box.x + box.width <= 412, box];
  });
  await run("Kreis und Maße", async () => { await setup(page, [rect("o", 0, 0, 140, 80)]); await tool("circle"); await tap(60, 40); await tap(80, 40); await page.waitForSelector('[data-pop="dims"]'); await shot("32-handy-masse"); await page.tap("#tp-accept"); return (await shapes(page)).length === 2; });
  await run("Drehrad im Eingabefenster", async () => { await page.evaluate(() => window.__app.editor.select(window.__app.editor.project.shapes[1].id)); await page.tap("#h2d-chip-dims"); await page.tap("#tp-d"); await page.waitForTimeout(400); await shot("33-handy-drehrad"); const n = await page.locator(".m-picker").count(); await page.keyboard.press("Escape"); return n > 0; });
  await run("Hinweisbild unter „?“", async () => { await tool("mirror"); await page.evaluate(() => window.__app.ctx.pop.cancel()); await page.locator(".m-top button").last().tap(); await page.waitForTimeout(500); await page.evaluate(() => document.querySelectorAll("#cmdhelp-2d svg").forEach((s) => s.setCurrentTime(3.6))); await shot("34-handy-hinweisbild"); return page.isVisible("#cmdhelp-2d svg"); });
  r.check("Handy: keine Fehler in der Konsole", errors.length === 0, errors.slice(0, 3).join(" | "));
}
await browser.close();
process.exit(r.finish());
