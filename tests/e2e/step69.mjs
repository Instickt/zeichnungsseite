// Browser-Prüfung Schritt 69: Ebenen (Einbauhöhen) in der Leitungsplanung – Ebenen-Stapel, Weiterzeichnen
// über Ebenen, Menü an der Maus (Begleitleitungen, Formteile, Konsole), eigener Grundriss je Ebene,
// Stückliste mit senkrechten Stücken, Export mit 3D-Seite und je Ebene einer Seite.
import { launch, reporter, URL } from "./helpers.mjs";
import { mkdirSync, readFileSync } from "node:fs";
const OUT = process.env.SHOTS ?? "test-results/plan";
mkdirSync(OUT, { recursive: true });
const browser = await launch();
const R = reporter();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true, deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(new globalThis.URL("planung.html", URL).href);
await page.waitForSelector("#pl-panel section");
await page.evaluate(() => indexedDB.deleteDatabase("zeichnungsseite-planung"));
await page.reload();
await page.waitForSelector("#pl-panel section");
const shot = (name) => page.screenshot({ path: `${OUT}/${name}.png` });
const proj = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.project)));
const pg = async () => { const p = await proj(); return p.pages.find((x) => x.id === p.activePageId); };
/** Bildpunkt des Grundrisses (10 mm je Bildpunkt nach dem Maßstab) → Bildschirm */
const scr = (px, py) => page.evaluate(([x, y]) => {
  const c = window.__plan.canvas, r = document.getElementById("pl-canvas-host").querySelector("svg.drawing-svg").getBoundingClientRect();
  const s = c.viewport.toScreen({ x, y });
  return { x: r.left + s.x, y: r.top + s.y };
}, [px * 10, -py * 10]);
const clickPx = async (px, py) => { const p = await scr(px, py); await page.mouse.click(p.x, p.y); };
const movePx = async (px, py) => { const p = await scr(px, py); await page.mouse.move(p.x, p.y); };
const lenOf = (rows, text) => rows.find((r) => r.text === text)?.qty;
await page.uncheck("#pl-snap");

// ---------- Grundriss laden, Maßstab ----------
await page.setInputFiles("#pl-file-bg", "tests/e2e/assets/grundriss-eg.png");
await page.waitForFunction(() => window.__plan.editor.page.background !== null);
await page.waitForTimeout(300);
R.check("Ohne Maßstab: „Ebene hinzufügen“ fordert erst den Maßstab", await (async () => { await page.click("#pl-level-add"); return (await page.textContent("#toast")).includes("Maßstab"); })());
// Maßstab über die rote 10-m-Maßkette (Bildpunkte 100…1100). Vor dem Maßstab: Welt = Bildpunkte
const raw = (px, py) => page.evaluate(([x, y]) => { const c = window.__plan.canvas, r = document.getElementById("pl-canvas-host").querySelector("svg.drawing-svg").getBoundingClientRect(); const s = c.viewport.toScreen({ x, y }); return { x: r.left + s.x, y: r.top + s.y }; }, [px, -py]);
await page.click('[data-ptool="calibrate"]');
{ const a = await raw(100, 1120), b = await raw(1100, 1120); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 5 }); await page.mouse.up(); }
await page.fill("#pl-cal-len", "10");
await page.click("#pl-cal-ok");
let p0 = await pg();
R.check("Maßstab 10 mm je Bildpunkt", Math.abs(p0.calibration.mmPerPx - 10) < 0.15, JSON.stringify(p0.calibration));
R.check("Ebenen-Stapel neben der Zeichnung: Ebene 1 (±0,00 m) und „+ Ebene hinzufügen“", await page.isVisible("#pl-stack") && (await page.textContent("#pl-stack")).includes("Ebene 1") && (await page.textContent("#pl-stack")).includes("Ebene hinzufügen"));
R.check("Rechts: Abschnitt „Ebenen (Einbauhöhen)“ und Schritt-für-Schritt-Erklärung mit bewegtem Bild", await page.isVisible("#pl-levels") && (await page.textContent("#pl-level-guide")).includes("Schritt für Schritt") && await page.locator("#pl-level-guide .pl-help-figure svg animate").count() > 0);

// ---------- Ebene 1: Außengerät mit Wandkonsole ----------
await page.click('[data-ptool="device"]');
await page.selectOption("#tpl-device-kind", "aussengeraet");
await clickPx(1960, 820);
await page.waitForSelector("#pl-mm:not([hidden])");
R.check("Nach dem Setzen: Menü an der Maus fragt nach der Konsole", (await page.textContent("#pl-mm")).includes("Konsole"));
await page.hover("#pl-mm .pl-mm-head"); await page.waitForTimeout(400);
R.check("Menü ist erst klein und wird beim Darüberfahren groß", await page.isVisible("#pl-mm-wall"));
await shot("ebenen-01-konsole");
await page.click("#pl-mm-wall");
let p = await pg();
R.check("Wandkonsole am Gerät eingetragen", p.elements.find((e) => e.type === "device").mount === "wand");

// ---------- Kältemittelleitung am Gerät, Begleitleitungen ----------
await page.click('[data-ptool="pipe"]');
await page.selectOption("#tpl-pipe-kind", "kaelte-saug");
await clickPx(1960, 820); await clickPx(1500, 820); await clickPx(1500, 700);
await page.click("#pl-poly-done");
await page.waitForSelector("#pl-mm:not([hidden])");
await page.hover("#pl-mm .pl-mm-head"); await page.waitForTimeout(400);
R.check("Menü „Was läuft mit?“: zweites Rohr der Doppelleitung liegt schon, Hinweis auf Wanddurchbrüche", !(await page.$("#pl-mm-second")) && (await pg()).elements.some((e) => e.type === "pipe" && e.kind === "kaelte-fluessig") && (await page.textContent("#pl-mm")).includes("Wanddurchbrüche und Kernbohrungen"));
await page.check("#pl-mm-duct"); await page.check("#pl-mm-cond"); await page.check("#pl-mm-elec");
await shot("ebenen-02-was-laeuft-mit");
await page.click("#pl-mm-apply");
p = await pg();
const kinds = p.elements.filter((e) => e.type === "pipe" || e.type === "duct").map((e) => e.type === "pipe" ? e.kind : e.medium).sort();
R.check("Begleitleitungen auf derselben Bahn: Saug, Flüssigkeit, Kondensat, Strom, Kabelkanal", JSON.stringify(kinds) === JSON.stringify(["elektro", "kabel", "kaelte-fluessig", "kaelte-saug", "kondensat"]), JSON.stringify(kinds));
R.check("Alle im selben Bündel mit eigener Spur", new Set(p.elements.filter((e) => e.bundle).map((e) => e.bundle)).size === 1 && new Set(p.elements.filter((e) => e.bundle).map((e) => `${e.type}${e.lane}`)).size === 5);
const L1 = 4.6 + 1.2; // m (Bildpunkte 1960→1500 und 820→700)

// ---------- Ebene hinzufügen ----------
await page.click("#pl-stack-add");
await page.waitForSelector("#pl-level-dlg[open]");
R.check("Dialog „Ebene hinzufügen“ mit bewegtem Erklärbild", await page.locator("#pl-level-dlg svg animate").count() > 0);
await page.click("#pl-level-new-ok");
R.check("Ohne Höhe: klare Meldung, nichts angelegt", (await page.textContent("#pl-level-new-err")).includes("Höhe"));
await page.fill("#pl-level-new-height", "2,8");
await page.fill("#pl-level-new-name", "Unter Decke");
await shot("ebenen-03-ebene-hinzufuegen");
await page.click("#pl-level-new-ok");
p = await pg();
R.check("Ebene „Unter Decke“ auf 2,80 m angelegt und aktiv", p.levels.length === 2 && p.levels.some((l) => l.name === "Unter Decke" && l.height === 2800) && p.activeLevel === p.levels.find((l) => l.height === 2800).id);
R.check("Stapel zeigt beide Ebenen, neue Ebene hervorgehoben", (await page.getAttribute("#pl-stack-level-1", "aria-pressed")) === "true" && (await page.textContent("#pl-stack")).includes("+2,80 m"));
R.check("Bauteile von Ebene 1 sind hier nicht auswählbar (nur blass)", await page.locator(".pl-level-ghost .pl-pipe").count() === 4 && await page.locator("#pl-canvas-host .pl-pipe:not(.pl-level-ghost .pl-pipe)").count() === 0);
R.check("Freies Leitungsende aus Ebene 1 leuchtet mit Pfeil", await page.locator(".pl-loose-end").count() >= 1 && (await page.textContent("#pl-canvas-host")).includes("Leitung aus Ebene 1"));
await shot("ebenen-04-neue-ebene");

// ---------- Weiterzeichnen auf Ebene 2 ----------
await page.click('[data-ptool="select"]');
await clickPx(1500, 700);
R.check("Antippen des leuchtenden Endes startet das Weiterzeichnen", (await page.evaluate(() => window.__plan.tool)) === "pipe");
await clickPx(1050, 700); await clickPx(1050, 300); await movePx(500, 300);
await shot("ebenen-05-weiterzeichnen");
await clickPx(500, 300);
await page.click("#pl-poly-done");
p = await pg();
const lvl2 = p.levels.find((l) => l.height === 2800).id;
const onL2 = p.elements.filter((e) => e.level === lvl2);
R.check("Fortsetzung auf Ebene 2 mit allen Begleitleitungen (5 Leitungen, je mit Anschluss nach unten)", onL2.length === 5 && onL2.every((e) => e.join));
R.check("Fortsetzung übernimmt Typ und Bündel", onL2.filter((e) => e.type === "pipe").map((e) => e.kind).sort().join() === "elektro,kaelte-fluessig,kaelte-saug,kondensat");
const saug2 = onL2.find((e) => e.kind === "kaelte-saug");
await page.evaluate((id) => window.__plan.editor.select(id), saug2.id);
R.check("Eigenschaften: senkrechtes Stück 2,8 m, ganzer Strang über alle Ebenen", (await page.textContent("#el-riser")).includes("2,8 m") && (await page.textContent("#el-strand")).includes("m"), await page.textContent("#el-riser"));
const L2 = 4.5 + 4.0 + 5.5;

// ---------- Luftkanal mit Formteil-Menü ----------
await page.evaluate(() => window.__plan.setTool("duct"));
await clickPx(1650, 950);
await clickPx(1650, 450);
await movePx(1300, 470);
await page.waitForSelector("#pl-mm:not([hidden])");
R.check("Beim Kanalzeichnen fährt das Formteil-Menü an der Maus mit", (await page.textContent("#pl-mm")).includes("Formteil"));
{
  { const a = await scr(1300, 470), b = await scr(1100, 300); await page.mouse.move(b.x, b.y, { steps: 8 }); await page.waitForTimeout(100); await page.mouse.move(a.x, a.y, { steps: 8 }); }
  const bb = await page.locator("#pl-mm").boundingBox();
  await shot("ebenen-05b-menue-zugeklappt");
  R.check("Formteil-Menü ist zugeklappt klein und unaufdringlich", bb.width < 140 && bb.height < 34, JSON.stringify(bb));
}
await page.hover("#pl-mm .pl-mm-head"); await page.waitForTimeout(400);
await shot("ebenen-06-formteil-menue");
await page.click("#pl-mm-right");
await page.selectOption("#pl-mm-angle", "60");
await page.click("#pl-mm-bend-x");
await page.fill("#pl-mm-angle-own", "37,5");
await page.click("#pl-mm-bend-x");
await page.click("#pl-mm-close");
await movePx(1320, 480);
await page.waitForTimeout(100);
R.check("Menü an der Maus lässt sich mit × ausblenden und bleibt beim Weiterzeichnen weg", await page.isHidden("#pl-mm"));
await clickPx(1300, 450);
await page.click("#pl-poly-done");
p = await pg();
const fits = p.elements.filter((e) => e.type === "fitting");
R.check("Formteile beim Zeichnen eingefügt: Abzweig rechts, Bogen 60°, eigener Winkel 37,5°", fits.length === 3 && fits.some((f) => f.kind === "abzweig" && f.side === "rechts") && fits.some((f) => f.angle === "60°") && fits.some((f) => f.angle === "37,5°"), JSON.stringify(fits.map((f) => [f.kind, f.angle, f.side])));
R.check("Kanal und Formteile liegen auf Ebene 2", p.elements.filter((e) => e.type === "duct" && e.medium !== "kabel").every((e) => e.level === lvl2) && fits.every((f) => f.level === lvl2));
if (!(await page.isVisible("#el-width"))) { await shot("dbg"); console.log(R.finish()); console.log(JSON.stringify((await pg()).elements.filter(e=>e.type==="duct"||e.type==="fitting").map(e=>[e.type,e.medium,e.points?.length]))); }
await page.fill("#el-width", "400"); await page.press("#el-width", "Enter");
await page.fill("#el-height", "250"); await page.press("#el-height", "Enter");

// ---------- T-Stück: Kanal endet, zwei Abgänge zum Weiterzeichnen ----------
await page.evaluate(() => window.__plan.setTool("duct"));
await clickPx(300, 200);
await clickPx(700, 200);
await movePx(760, 260);
await page.waitForTimeout(100);
R.check("Nach × kommt das Menü bei der nächsten Leitung wieder", await page.isVisible("#pl-mm"));
await page.hover("#pl-mm .pl-mm-head"); await page.waitForTimeout(400);
await page.click("#pl-mm-tee");
await page.waitForTimeout(100);
p = await pg();
const tee = p.elements.find((e) => e.type === "fitting" && e.kind === "t-stueck");
const teeDuct = p.elements.find((e) => e.type === "duct" && e.points.length === 2 && Math.abs(e.points[0].x - 3000) < 1);
R.check("T-Stück eingefügt, Kanal endet dort", !!tee && !!teeDuct && Math.abs(teeDuct.points[1].x - 7000) < 1 && tee.level === lvl2, JSON.stringify(teeDuct?.points));
const teePorts = () => page.locator(`.pl-port[data-port^="${tee.id}|"]`).count();
const clickPort = async (i) => { const b = await page.locator(`.pl-port[data-port="${tee.id}|${i}"]`).boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); };
R.check("T-Stück zeigt zwei Abgänge (+)", (await teePorts()) === 2);
await movePx(700, 260);
await shot("ebenen-07a-t-stueck-abgaenge");
await clickPort(0);
R.check("Abgang antippen → Kanal beginnt am Abgang", await page.evaluate(() => window.__plan.tools.duct.pts.length === 1 && Math.abs(window.__plan.tools.duct.pts[0].y + 1850) < 1 && Math.abs(window.__plan.tools.duct.pts[0].x - 7000) < 1), JSON.stringify(await page.evaluate(() => window.__plan.tools.duct.pts)));
await clickPx(700, 120); await clickPx(950, 120);
await page.click("#pl-poly-done");
await page.click('[data-ptool="select"]');
R.check("Danach ist nur noch ein Abgang frei", (await teePorts()) === 1);
await clickPort(1);
R.check("Auch mit dem Auswahlwerkzeug: Abgang antippen startet den Kanal", (await page.evaluate(() => window.__plan.tool)) === "duct");
await clickPx(700, 320); await clickPx(950, 320);
await page.click("#pl-poly-done");
await page.click('[data-ptool="select"]');
R.check("Beide Abgänge belegt", (await teePorts()) === 0);
const portsBefore = await page.locator(".pl-port").count();
await page.evaluate(() => window.__plan.setTool("duct"));
await clickPx(300, 700);
await clickPx(700, 700);
await movePx(760, 760);
await page.hover("#pl-mm .pl-mm-head"); await page.waitForTimeout(400);
await page.click("#pl-mm-cross");
await clickPx(1000, 700);
await page.click("#pl-poly-done");
R.check("Kreuzstück: Kanal läuft durch, zwei seitliche Abgänge", (await page.locator(".pl-port").count()) === portsBefore + 2);
await page.click('[data-ptool="select"]');

// ---------- Luftkanal mit Richtungswechsel: Bogen entsteht automatisch ----------
{
  const before = await page.locator(".pl-auto-bend").count();
  await page.evaluate(() => window.__plan.setTool("duct"));
  await clickPx(1300, 1050); await clickPx(1000, 1050); await clickPx(1000, 850);
  await page.click("#pl-poly-done");
  await page.click('[data-ptool="select"]');
  R.check("Luftkanal: an der Ecke entsteht automatisch ein Bogen", (await page.locator(".pl-auto-bend").count()) === before + 1 && (await page.textContent("#pl-canvas-host")).includes("Bogen 90°"));
  const zoomTo = async (px, py, f) => { await page.evaluate(([x, y, f]) => { const v = window.__plan.canvas.viewport; v.center = { x, y }; v.scale *= f; window.__plan.editor.select(null); window.__plan.editor.notify(); }, [px * 10, -py * 10, f]); await page.mouse.move(5, 500); await page.waitForTimeout(200); };
  await zoomTo(1050, 1000, 3);
  await shot("ebenen-07c-auto-bogen");
  await page.evaluate(() => window.__plan.fitAll());
  await zoomTo(1300, 560, 3);
  await shot("ebenen-07d-buendel-schmal");
  await page.evaluate(() => window.__plan.fitAll());
}

// ---------- Erklärung rechts ----------
R.check("Rechts: Schritt-für-Schritt-Erklärung mit bewegten Bildern, Warum und Wichtig", await page.isVisible("#pl-level-guide") && (await page.locator("#pl-level-guide .pl-help-figure svg animate, #pl-level-guide .pl-help-figure svg animateTransform").count()) > 0 && (await page.textContent("#pl-level-guide")).includes("Warum?") && (await page.textContent("#pl-level-guide")).includes("Wichtig:"));
await page.$eval("#pl-level-guide", (el) => el.scrollIntoView({ block: "start" }));
await page.waitForTimeout(1500);
await shot("ebenen-07b-erklaerung-rechts");

// ---------- dritte Ebene mit eigenem Grundriss ----------
await page.click("#pl-level-add");
await page.fill("#pl-level-new-height", "4,2");
await page.fill("#pl-level-new-name", "Obergeschoss");
await page.click("#pl-level-new-ok");
await page.click("#pl-level-bg-load");
await page.setInputFiles("#pl-file-level-bg", "tests/e2e/assets/grundriss-og.png");
await page.waitForFunction(() => { const pg = window.__plan.editor.page; return pg.levels?.some((l) => l.background); });
await page.waitForTimeout(300);
R.check("Eigener Grundriss für Ebene 3 geladen, Maßstab wird verlangt", (await page.evaluate(() => window.__plan.tool)) === "calibrate" && (await page.textContent("#pl-panel")).includes("Grundriss von Obergeschoss"));
{
  // eigener Grundriss: vor seinem Maßstab gilt der Maßstab des Blatts (10 mm/px) – Strecke wieder über die 10-m-Kette
  const a = await scr(100, 1120), b = await scr(1100, 1120);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 5 }); await page.mouse.up();
}
await page.fill("#pl-cal-len", "10");
await page.click("#pl-cal-ok");
p = await pg();
const l3 = p.levels.find((l) => l.height === 4200);
R.check("Maßstab des eigenen Grundrisses festgelegt, Blatt-Maßstab unverändert", Math.abs(l3.mmPerPx - 10) < 0.15 && Math.abs(p.calibration.mmPerPx - 10) < 0.15, `${l3.mmPerPx}`);
R.check("Auf Ebene 3 ist der eigene Grundriss zu sehen", (await page.getAttribute("#pl-canvas-host image", "href")).length > 100 && (await page.evaluate(() => { const pg = window.__plan.editor.page; return pg.levels.find((l) => l.height === 4200).background.assetId; })) !== p.background.assetId);
// Kanal von Ebene 2 nach oben fortsetzen
await page.click('[data-ptool="select"]');
await clickPx(1650, 950);
R.check("Kanalende aus Ebene 2 antippen → Kanal-Werkzeug", (await page.evaluate(() => window.__plan.tool)) === "duct");
await clickPx(1650, 1000); await clickPx(1200, 1000);
await page.click("#pl-poly-done");
await page.click('[data-ptool="select"]');
await shot("ebenen-07-eigener-grundriss");
p = await pg();
const duct3 = p.elements.find((e) => e.type === "duct" && e.level === l3.id);
R.check("Kanal auf Ebene 3 setzt den Kanal fort und übernimmt 400 × 250", duct3 && duct3.join && duct3.width === 400 && duct3.height === 250);

// ---------- Stapel: in Ebene 1 springen ----------
await page.click("#pl-stack-level-0");
p = await pg();
R.check("Klick im Stapel springt in Ebene 1", p.activeLevel === p.levels.find((l) => l.height === 0).id);
R.check("Auf Ebene 1: Hinweis „weiter auf Unter Decke“ am Ende der Leitung", (await page.textContent("#pl-canvas-host")).includes("weiter auf Unter Decke"));
await shot("ebenen-08-ebene-1");

// ---------- Stückliste ----------
const rows = await page.evaluate(() => window.__plan.computeBom(window.__plan.editor.project));
if (rows) {
  const saug = lenOf(rows, "Doppelleitung Kältemittel (Flüssigkeits- und Saugleitung)");
  R.check(`Saugleitung: Ebene 1 + 2,80 m senkrecht + Ebene 2 = ${(L1 + 2.8 + L2).toFixed(2)} m`, Math.abs(saug - (L1 + 2.8 + L2)) < 0.15, String(saug));
  R.check("Kondensat, Strom und Kabelkanal gleich lang", ["Kondensatleitung", "Strom- und Kommunikationsleitung", "Kabelkanal"].every((t) => Math.abs(lenOf(rows, t) - saug) < 0.01));
  const bends = rows.filter((r) => r.text.startsWith("Bogen (aus Richtungswechsel), Zuluft")).reduce((s, r) => s + r.qty, 0);
  R.check("Ebenenwechsel des Luftkanals: 2 Bögen 90° (plus Richtungswechsel)", bends >= 2 && rows.some((r) => r.source.includes("Ebenenwechsel")), String(bends));
  R.check("Wandkonsole in der Stückliste", rows.some((r) => r.text === "Wandkonsole" && r.qty === 1));
}
await page.click("#pl-bom-open");
await page.click("#bom-add-flat");
R.check("Stückliste: Montagematerial als Pauschale ergänzt", (await proj()).bom.manual.some((m) => m.text === "Montagematerial" && m.unit === "pauschal" && m.qty === 1));
await shot("ebenen-09-stueckliste");
await page.click("#pl-bom-close");

// ---------- Angebot: Positionen aus der Stückliste (inkl. Konsole) und Pauschale ----------
await page.click("#pl-sales-open");
await page.click("#sl-new-angebot");
await page.click("#sl-tab-positionen");
await page.click("#sl-from-bom");
await page.click("#sl-add-flat");
{
  const vals = await page.$$eval("#sl-pos input, #sl-pos textarea", (els) => els.map((x) => x.value).join(" | "));
  R.check("Angebot: Wandkonsole, senkrechte Stücke und Bögen aus der Stückliste übernommen", vals.includes("Wandkonsole") && vals.includes("Kältemittel Saugleitung") && vals.includes("Bogen"), vals.slice(0, 300));
  R.check("Angebot: Position „Montagematerial“ als Pauschale ergänzt", vals.includes("Montagematerial") && vals.includes("pauschal"));
}
await page.keyboard.press("Escape");

// ---------- Export ----------
await page.click("#pl-export-open");
await page.waitForSelector("#pl-exp-canvas", { timeout: 30000 });
R.check("Export: Hinweis auf mehrere Seiten (3D + 3 Ebenen)", (await page.textContent("#pl-exp-info")).includes("PDF mit 4 Seiten"), await page.textContent("#pl-exp-info"));
await page.waitForTimeout(500);
await shot("ebenen-10-export-3d");
await page.selectOption("#pl-exp-page", "2");
await page.waitForFunction(() => document.querySelector("#pl-exp-info")?.textContent.includes("1:"), null, { timeout: 30000 });
await page.waitForTimeout(500);
await shot("ebenen-11-export-ebene2");
const dl = page.waitForEvent("download", { timeout: 60000 });
await page.click("#pl-exp-pdf");
const pdfPath = await (await dl).path();
if (process.env.SHOTS) { const { copyFileSync } = await import("node:fs"); copyFileSync(pdfPath, `${OUT}/ebenen-export.pdf`); }
const pdf = readFileSync(pdfPath).toString("latin1");
const pages = (pdf.match(/\/Type \/Page\b/g) ?? []).length;
R.check("PDF: 4 Seiten (3D-Gesamtansicht + Ebene 1, 2, 3)", pages === 4, String(pages));
await page.click("#pl-exp-close");

// ---------- Neuladen ----------
await page.waitForTimeout(500);
await page.reload();
await page.waitForSelector("#pl-stack");
p = await pg();
R.check("Nach Neuladen: 3 Ebenen, Fortsetzungen und Bündel erhalten", p.levels.length === 3 && p.elements.filter((e) => e.join).length === 6 && p.levels.some((l) => l.background));

// ---------- Ebene löschen und Rückgängig ----------
await page.click("#pl-level-2");
page.once("dialog", (d) => d.accept());
await page.click("#pl-level-del");
p = await pg();
R.check("Ebene 3 gelöscht samt ihrem Kanal; Fortsetzung darauf gelöst", p.levels.length === 2 && !p.elements.some((e) => e.type === "duct" && e.width === 400 && e.join));
await page.click("#pl-undo");
p = await pg();
R.check("Rückgängig bringt Ebene 3 mit Kanal zurück", p.levels.length === 3 && p.elements.some((e) => e.type === "duct" && e.width === 400 && e.join));
R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
