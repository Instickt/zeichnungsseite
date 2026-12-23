// Browser-Prüfung Schritt 97: Leitungsplanung – Gebäudeelemente (Wand mit „Wie hoch?“, Tür 90 × 220 cm drehbar,
// Fenster, Decke mit eigener grüner Ebene) und Knopf „3D-Ansicht“ (grau bei einer Ebene, gold ab zwei, nur ansehen,
// Wände vor Leitungen durchsichtig, Hinweise Wand- und Deckendurchgang).
import { launch, reporter, skipStartChoice, URL } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.env.SHOTS ?? "test-results/plan";
mkdirSync(OUT, { recursive: true });
const browser = await launch();
skipStartChoice(browser);
const R = reporter();
process.on("uncaughtException", (e) => { console.log("Error " + e.message.split("\n")[0]); R.finish(); process.exit(1); });
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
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
const pg = () => page.evaluate(() => { const p = window.__plan.editor.project; return JSON.parse(JSON.stringify(p.pages.find((x) => x.id === p.activePageId))); });
await page.uncheck("#pl-snap");

// Grundriss und Maßstab (10 m = 1000 Bildpunkte → 10 mm je Bildpunkt)
await page.setInputFiles("#pl-file-bg", "tests/e2e/assets/grundriss-eg.png");
await page.waitForFunction(() => window.__plan.editor.page.background !== null);
await page.waitForTimeout(300);
const raw = (px, py) => page.evaluate(([x, y]) => { const c = window.__plan.canvas, r = c.svg.getBoundingClientRect(); const s = c.viewport.toScreen({ x, y }); return { x: r.left + s.x, y: r.top + s.y }; }, [px, -py]);
await page.waitForFunction(() => window.__plan.tool === "calibrate"); // nach dem Laden schon aktiv
await page.waitForTimeout(600); // Hilfe-Leiste links schiebt den Plan erst zur Seite
{ const a = await raw(100, 1120), b = await raw(1100, 1120); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 5 }); await page.mouse.up(); }
page.setDefaultTimeout(8000);
await page.waitForSelector("#pl-cal-len", { state: "attached" });
await page.evaluate(() => { document.getElementById("pl-cal-len").value = "10"; document.getElementById("pl-cal-ok").click(); });
const scr = (px, py) => page.evaluate(([x, y]) => { const c = window.__plan.canvas, r = c.svg.getBoundingClientRect(); const s = c.viewport.toScreen({ x, y }); return { x: r.left + s.x, y: r.top + s.y }; }, [px * 10, -py * 10]);
const clickPx = async (px, py) => { const p = await scr(px, py); await page.mouse.click(p.x, p.y); };
const dragPx = async (a, b) => { const p = await scr(...a), q = await scr(...b); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(q.x, q.y, { steps: 6 }); await page.mouse.up(); };

// ---------- Knopf „3D-Ansicht“ mit nur einer Ebene ----------
{
  const b = await page.locator("#pl-3d-open").boundingBox();
  const zeichnen = await page.locator('[data-ptool="note"]').boundingBox();
  R.check("3D-Ansicht sitzt etwa in der Mitte des Menübands", b && b.x > 500 && b.x < 900, JSON.stringify(b));
  const geb = await page.locator("#pl-building").boundingBox();
  R.check("Gebäudeelemente sitzt bei Rohr, Kanal, Hinweis (Gruppe „Zeichnen“)", geb && geb.x > zeichnen.x && geb.x - zeichnen.x < 120 && Math.abs(geb.y - zeichnen.y) < 5, JSON.stringify({ geb, zeichnen }));
  const exp = await page.locator("#pl-export-open").boundingBox();
  R.check("Menüband: auch „Export“ passt noch ganz hinein", exp && exp.x + exp.width <= 1400, JSON.stringify(exp));
}
R.check("Eine Ebene: 3D-Ansicht grau (nicht anklickbar)", (await page.getAttribute("#pl-3d-open", "aria-disabled")) === "true" && !(await page.getAttribute("#pl-3d-open", "class")).includes("pl-3d-ready"));
await page.click("#pl-3d-open", { force: true });
R.check("Eine Ebene: Klick erklärt „ab zwei Ebenen“, nichts öffnet sich", (await page.textContent("#toast")).includes("zwei Ebenen") && !(await page.isVisible("#pl-3d")));

// ---------- Wände ----------
await page.click("#pl-building");
R.check("Gebäudeelemente: Leiste oben mit Wand/Tür/Fenster/Decke und Form", await page.isVisible("#pl-bld-bar") && await page.isVisible("#pl-bld-wall") && await page.isVisible("#pl-bld-rect") && await page.isVisible("#pl-bld-contour"));
R.check("Gebäudeelemente: Hinweisbild rechts", (await page.getAttribute("#pl-cmdhelp", "data-cmd")) === "building" && (await page.locator("#pl-cmdhelp svg animate, #pl-cmdhelp svg animateTransform").count()) > 0);
await dragPx([92, 92], [1908, 116]);
R.check("Rechteck aufgezogen: Fenster „Wie hoch soll die Wand sein?“ direkt an der Stelle", await page.isVisible("#pl-bld-pop") && (await page.textContent("#pl-bld-pop")).includes("Wie hoch soll die Wand sein?"));
R.check("Höhenfeld hat den Fokus", await page.evaluate(() => document.activeElement?.id === "pl-bld-height"));
await page.keyboard.press("Enter");
R.check("Ohne Höhe: klare Meldung, keine Wand", (await page.textContent("#pl-bld-err")).includes("Höhe") && (await pg()).elements.filter((e) => e.type === "wall").length === 0);
await page.fill("#pl-bld-height", "2,8");
await shot("gebaeude-01-wand-hoehe");
await page.keyboard.press("Enter");
let walls = (await pg()).elements.filter((e) => e.type === "wall");
R.check("Wand angelegt: Rechteck mit 4 Ecken, Höhe 2,80 m", walls.length === 1 && walls[0].shape === "rect" && walls[0].points.length === 4 && walls[0].height === 2800, JSON.stringify(walls[0]));
R.check("Nach dem Platzieren: zurück zu „Auswahl“, Gebäudeelemente nicht mehr hervorgehoben, Leiste weg, neue Wand ausgewählt",
  (await page.evaluate(() => window.__plan.tool)) === "select" && (await page.getAttribute("#pl-building", "aria-pressed")) !== "true" && !(await page.isVisible("#pl-bld-bar")) && (await page.evaluate(() => window.__plan.editor.selection)) === walls[0].id);
// Wand gleich anklicken und im Raum verschieben
{
  const a = await scr(1000, 104), b = await scr(1000, 144);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 5 }); await page.mouse.up();
  const w = (await pg()).elements.find((e) => e.id === walls[0].id);
  R.check("Wand anklicken und verschieben (ohne Gebäudeelemente-Modus)", Math.abs((w.points[0].y - walls[0].points[0].y) + 400) < 20, JSON.stringify(w.points[0]));
  await page.keyboard.press("Control+z");
  const w2 = (await pg()).elements.find((e) => e.id === walls[0].id);
  R.check("Rückgängig: Wand wieder an alter Stelle", Math.abs(w2.points[0].y - walls[0].points[0].y) < 1);
}
// zweite Wand mit zwei Klicks
await page.click("#pl-building");
R.check("Gebäudeelemente erneut: wieder hervorgehoben, Wand gewählt", (await page.getAttribute("#pl-building", "aria-pressed")) === "true" && (await page.getAttribute("#pl-bld-wall", "aria-pressed")) === "true");
await clickPx(92, 92);
await clickPx(116, 1008);
R.check("Zwei Klicks: Fenster „Wie hoch?“, letzte Höhe schon eingetragen", await page.isVisible("#pl-bld-pop") && (await page.inputValue("#pl-bld-height")) === "2,80");
await page.keyboard.press("Enter");
for (const [a, b] of [[[92, 1008], [1908, 984]], [[1908, 92], [1884, 1008]], [[1095, 620], [1107, 1000]]]) {
  await page.click("#pl-building");
  await dragPx(a, b);
  await page.keyboard.press("Enter");
}
walls = (await pg()).elements.filter((e) => e.type === "wall");
R.check("Fünf Wände gezeichnet", walls.length === 5, String(walls.length));
// Esc während des Aufziehens verwirft
await page.click("#pl-building");
await clickPx(300, 300);
await page.keyboard.press("Escape");
R.check("Esc verwirft die angefangene Wand, Werkzeug bleibt", (await pg()).elements.filter((e) => e.type === "wall").length === 5 && (await page.evaluate(() => window.__plan.tool)) === "building");
// Kontur
await page.click("#pl-bld-contour");
for (const [x, y] of [[300, 300], [400, 300], [400, 340]]) await clickPx(x, y);
R.check("Kontur: ab drei Punkten „Fertig“", await page.isVisible("#pl-bld-done"));
await page.keyboard.press("Enter");
R.check("Kontur: Enter fragt nach der Höhe", await page.isVisible("#pl-bld-pop"));
await page.click("#pl-bld-cancel");
R.check("Abbrechen: keine Wand angelegt", (await pg()).elements.filter((e) => e.type === "wall").length === 5);
await page.click("#pl-bld-rect");

// ---------- Tür ----------
await page.click("#pl-bld-door");
R.check("Tür: Standard 90 × 220 cm eingetragen", (await page.inputValue("#pl-bld-w")) === "90" && (await page.inputValue("#pl-bld-h")) === "220");
{ const p = await scr(700, 1000); await page.mouse.move(p.x, p.y); await page.mouse.move(p.x + 2, p.y + 1); }
R.check("Tür: Vorschau rastet an der Wand ein", (await page.locator("#pl-canvas-host .pl-bld-preview .pl-door").count()) === 1);
await page.keyboard.press(" ");
await clickPx(700, 1000);
let ops = (await pg()).elements.filter((e) => e.type === "opening");
const bottomWall = walls.find((w) => Math.abs(w.points[0].y + 9840) < 1 || Math.abs(w.points[2].y + 9840) < 1);
R.check("Tür gesetzt: in der unteren Wand, 900 × 2200 mm, Leertaste hat gedreht", ops.length === 1 && ops[0].kind === "door" && ops[0].width === 900 && ops[0].height === 2200 && ops[0].flip === 1 && ops[0].wallId === bottomWall?.id, JSON.stringify(ops[0]));
R.check("Tür liegt genau auf der Wandkante", ops[0] && (Math.abs(ops[0].at.y + 9840) < 1 || Math.abs(ops[0].at.y + 10080) < 1), JSON.stringify(ops[0]?.at));
R.check("Tür gesetzt: zurück zu „Auswahl“", (await page.evaluate(() => window.__plan.tool)) === "select");
await page.click("#pl-building");
await page.click("#pl-bld-door");
await clickPx(700, 500);
R.check("Klick neben jede Wand: Hinweis, keine Tür", (await page.textContent("#toast")).includes("Wand") && (await pg()).elements.filter((e) => e.type === "opening").length === 1);
// ---------- Fenster ----------
await page.click("#pl-bld-window");
R.check("Fenster: Maße freiwillig (leer)", (await page.inputValue("#pl-bld-w")) === "" && (await page.inputValue("#pl-bld-sill")) === "");
await clickPx(350, 100);
ops = (await pg()).elements.filter((e) => e.type === "opening");
R.check("Fenster gesetzt (Maße offen)", ops.length === 2 && ops[1].kind === "window" && ops[1].width === null, JSON.stringify(ops[1]));
await shot("gebaeude-02-tuer-fenster");

// ---------- Bearbeiten per Doppelklick ----------
await page.keyboard.press("Escape");
R.check("Fenster gesetzt: zurück zu „Auswahl“, Leiste weg", (await page.evaluate(() => window.__plan.tool)) === "select" && !(await page.isVisible("#pl-bld-bar")));
{ const p = await scr(700, 996); await page.mouse.click(p.x, p.y); }
await page.waitForSelector("#pl-bld-pop:not([hidden])");
R.check("Antippen der Tür: „Tür ändern“ mit Breite 90", (await page.textContent("#pl-bld-pop")).includes("Tür ändern") && (await page.inputValue("#pl-bld-pop-w")) === "90");
await page.click("#pl-bld-pop-flip");
await page.fill("#pl-bld-pop-w", "100");
await page.keyboard.press("Enter");
ops = (await pg()).elements.filter((e) => e.type === "opening");
R.check("Tür geändert: 100 cm breit, Öffnung nochmal gedreht", ops[0].width === 1000 && ops[0].flip === 2, JSON.stringify(ops[0]));
{ const p = await scr(1101, 800); await page.mouse.click(p.x, p.y); }
await page.waitForSelector("#pl-bld-pop:not([hidden])");
R.check("Antippen der Wand: „Wand ändern“ mit Höhe 2,80 und Wandstärke 12 cm", (await page.textContent("#pl-bld-pop")).includes("Wand ändern") && (await page.inputValue("#pl-bld-height")) === "2,80" && (await page.inputValue("#pl-bld-thick")) === "12", await page.inputValue("#pl-bld-thick"));
await page.keyboard.press("Escape");
R.check("Esc schließt das Fenster ohne Änderung", !(await page.isVisible("#pl-bld-pop")));
// Wand verschieben nimmt Tür mit
{
  const before = (await pg()).elements.find((e) => e.type === "opening" && e.kind === "door").at;
  const a = await scr(1500, 996), b = await scr(1500, 976);
  await page.mouse.click(a.x, a.y);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 4 }); await page.mouse.up();
  const after = (await pg()).elements.find((e) => e.type === "opening" && e.kind === "door").at;
  R.check("Wand verschieben: Tür wandert mit", Math.abs((after.y - before.y) - 200) < 15 && Math.abs(after.x - before.x) < 15, JSON.stringify({ before, after }));
  await page.keyboard.press("Control+z");
}

// ---------- Im Modus Gebäudeelemente: vorhandene Elemente anklicken, ändern, verschieben ----------
{
  await page.click("#pl-building");
  await page.click("#pl-bld-wall");
  const w0 = (await pg()).elements.find((e) => e.type === "wall" && Math.abs(e.points[0].x - 10950) < 300);
  const midWall = () => pg().then((P) => P.elements.find((e) => e.id === w0.id));
  { const p = await scr(1101, 800); await page.mouse.click(p.x, p.y); }
  await page.waitForSelector("#pl-bld-pop:not([hidden])");
  R.check("Modus Gebäudeelemente: Wand antippen öffnet „Wand ändern“, keine neue Wand, Modus beendet",
    (await page.textContent("#pl-bld-pop")).includes("Wand ändern") && (await pg()).elements.filter((e) => e.type === "wall").length === 5 && (await page.evaluate(() => window.__plan.tool)) === "select");
  await page.fill("#pl-bld-thick", "20");
  await page.fill("#pl-bld-height", "2,5");
  await page.keyboard.press("Enter");
  const w1 = await midWall();
  const th = (P) => Math.min(Math.hypot(P[1].x - P[0].x, P[1].y - P[0].y), Math.hypot(P[2].x - P[1].x, P[2].y - P[1].y));
  const cx = (P) => P.reduce((s, q) => s + q.x, 0) / 4;
  R.check("Wandstärke 20 cm und Höhe 2,50 m eingegeben, Mitte bleibt", Math.abs(th(w1.points) - 200) < 1 && w1.height === 2500 && Math.abs(cx(w1.points) - cx(w0.points)) < 1, JSON.stringify(w1));
  // Ecke ziehen: bleibt rechteckig
  { const P = w1.points; const i = 1; const a = await page.evaluate(([x, y]) => { const c = window.__plan.canvas, r = c.svg.getBoundingClientRect(); const s = c.viewport.toScreen({ x, y }); return { x: r.left + s.x, y: r.top + s.y }; }, [P[i].x, P[i].y]);
    await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 15, a.y + 3, { steps: 4 }); await page.mouse.up(); }
  const w2 = await midWall();
  const P2 = w2.points;
  const dot = (P2[1].x - P2[0].x) * (P2[2].x - P2[1].x) + (P2[1].y - P2[0].y) * (P2[2].y - P2[1].y);
  R.check("Eckpunkt ziehen: Wand wird breiter und bleibt rechteckig", th(P2) > 250 && Math.abs(dot) < 1e-3 * th(P2) * 1e4, JSON.stringify(P2));
  await page.keyboard.press("Escape");
  // im Modus ziehen = verschieben
  await page.click("#pl-building");
  const before = await midWall();
  { const a = await scr(1101, 700), b = await scr(1141, 700); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 5 }); await page.mouse.up(); }
  const after = await midWall();
  R.check("Modus Gebäudeelemente: Wand ziehen verschiebt sie, keine neue Wand", Math.abs(cx(after.points) - cx(before.points) - 400) < 20 && (await pg()).elements.filter((e) => e.type === "wall").length === 5, `${cx(before.points)} → ${cx(after.points)}`);
  // Tür-Modus: vorhandene Tür antippen = Eigenschaften, keine zweite Tür
  await page.click("#pl-building");
  await page.click("#pl-bld-door");
  { const p = await scr(700, 996); await page.mouse.click(p.x, p.y); }
  await page.waitForSelector("#pl-bld-pop:not([hidden])");
  R.check("Modus Tür: vorhandene Tür antippen öffnet „Tür ändern“, keine zweite Tür", (await page.textContent("#pl-bld-pop")).includes("Tür ändern") && (await pg()).elements.filter((e) => e.type === "opening").length === 2);
  await page.keyboard.press("Escape");
  // Fenster antippen: Breite, Höhe, Brüstung
  { const p = await scr(350, 92); await page.mouse.click(p.x, p.y); }
  await page.waitForSelector("#pl-bld-pop:not([hidden])");
  R.check("Fenster antippen: Breite, Höhe und Brüstung", (await page.textContent("#pl-bld-pop")).includes("Fenster ändern") && await page.isVisible("#pl-bld-pop-sill"));
  await page.keyboard.press("Escape");
  for (let k = 0; k < 3; k++) await page.keyboard.press("Control+z");
}

// ---------- Decke: eigene Ebene ----------
await page.click("#pl-building");
await page.click("#pl-bld-ceiling");
R.check("Decke: Fenster „Decke braucht eine eigene Ebene“ mit Animation", await page.isVisible("#pl-ceil-dlg") && (await page.locator("#pl-ceil-anim svg animateTransform").count()) > 0 && (await page.textContent("#pl-ceil-dlg")).includes("oben drauf"));
await page.click("#pl-ceil-ok");
R.check("Ohne Höhe: Meldung", (await page.textContent("#pl-ceil-err")).includes("Höhe"));
await page.fill("#pl-ceil-height", "3");
await page.fill("#pl-ceil-thick", "20");
await page.click("#pl-ceil-ok");
let P = await pg();
const ceilLv = P.levels?.find((l) => l.ceiling);
R.check("Decken-Ebene angelegt: grün, 3,00 m, aktiv", ceilLv && ceilLv.color === "#43a047" && ceilLv.height === 3000 && P.activeLevel === ceilLv.id && ceilLv.ceilingThickness === 200, JSON.stringify(P.levels));
R.check("Ab zwei Ebenen: 3D-Ansicht leuchtet gold", (await page.getAttribute("#pl-3d-open", "class")).includes("pl-3d-ready") && (await page.getAttribute("#pl-3d-open", "aria-disabled")) === "false");
await dragPx([92, 92], [1908, 1008]);
R.check("Decke aufgezogen: Dicke 20 cm schon eingetragen", await page.isVisible("#pl-bld-pop") && (await page.inputValue("#pl-bld-thick")) === "20");
await page.keyboard.press("Enter");
P = await pg();
const ceil = P.elements.find((e) => e.type === "ceiling");
R.check("Decke angelegt auf der Decken-Ebene, 200 mm dick", ceil && ceil.level === ceilLv.id && ceil.thickness === 200, JSON.stringify(ceil));
await shot("gebaeude-03-decke");
await page.keyboard.press("Escape");

// Leitung auf Ebene 1 durch die Innenwand, Fortsetzung über die Decke
await page.evaluate(([lv0, lv1]) => {
  const ed = window.__plan.editor;
  const mk = (id, pts, level, join) => ({ id, type: "pipe", points: pts.map(([x, y]) => ({ x: x * 10, y: -y * 10 })), kind: "kaelte-saug", label: "", color: "#1565c0", diameter: null, dimension: "", material: "", insulation: "", flow: "none", heights: { start: null, end: null, vertical: null, reference: "" }, level, ...(join ? { join } : {}) });
  ed.commit("Testleitung", (p) => {
    const pg = p.pages.find((x) => x.id === p.activePageId);
    pg.elements.push(mk("t-unten", [[1500, 800], [700, 800]], lv0));
    pg.elements.push(mk("t-oben", [[700, 800], [700, 300]], lv1, { id: "t-unten", atStart: false }));
  });
}, [P.levels[0].id, ceilLv.id]);

// ---------- 3D-Ansicht ----------
await page.click("#pl-3d-open");
await page.waitForFunction(() => window.__plan.view3d.info().open && !window.__plan.view3d.info().busy);
await page.waitForTimeout(400);
let info = await page.evaluate(() => window.__plan.view3d.info());
R.check("3D-Ansicht offen: 5 Wände, 1 Decke", info.walls === 5 && info.ceilings === 1, JSON.stringify(info));
R.check("Hinweis „Wanddurchgang“ an der Innenwand", info.markers.filter((m) => m.kind === "wand").length === 1 && info.markers.some((m) => m.text.startsWith("Wanddurchgang")), JSON.stringify(info.markers));
R.check("Hinweis „Deckendurchgang“ (Decke gezeichnet)", info.markers.filter((m) => m.kind === "decke").length === 1, JSON.stringify(info.markers));
R.check("Wand vor der Leitung und Decke darüber sind durchsichtig", info.ghosted.includes(ceil.id) && info.ghosted.some((id) => id !== ceil.id), JSON.stringify(info.ghosted));
R.check("Nur ansehen: Hinweis sichtbar", (await page.textContent("#pl-3d .pl-3d-ro")).includes("Nur ansehen"));
const pixels = await page.evaluate(() => { const c = document.getElementById("pl-3d-canvas"); const d = c.toDataURL("image/png"); return d.length; });
R.check("3D-Bild gezeichnet (nicht leer)", pixels > 20000, String(pixels));
await shot("gebaeude-04-3d");
await page.click("#pl-3d-walls");
info = await page.evaluate(() => window.__plan.view3d.info());
R.check("Wände ausblenden: Wände weg, Hinweise Wanddurchgang ausgeblendet", !info.wallsShown && info.markers.filter((m) => m.kind === "wand").every((m) => !m.visible) && (await page.textContent("#pl-3d-walls")) === "Wände einblenden");
await page.click("#pl-3d-walls");
await page.click("#pl-3d-bottom");
const camZ = await page.evaluate(() => window.__plan.view3d.camera.position.z);
R.check("Von unten: Kamera unter dem Plan", camZ < 0, String(camZ));
await shot("gebaeude-05-3d-von-unten");
await page.click("#pl-3d-levels-tab");
await page.uncheck("#pl-3d-lv-1");
info = await page.evaluate(() => window.__plan.view3d.info());
R.check("Ebene ausblenden: Decken-Ebene aus", info.hiddenLevels.includes(ceilLv.id), JSON.stringify(info.hiddenLevels));
// Drehen mit der Maus
{
  const before = await page.evaluate(() => window.__plan.view3d.camera.position.toArray());
  const c = await page.locator("#pl-3d-canvas").boundingBox();
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2); await page.mouse.down(); await page.mouse.move(c.x + c.width / 2 + 150, c.y + c.height / 2 + 40, { steps: 6 }); await page.mouse.up();
  const after = await page.evaluate(() => window.__plan.view3d.camera.position.toArray());
  R.check("Linke Maustaste ziehen dreht die Ansicht", Math.hypot(after[0] - before[0], after[1] - before[1], after[2] - before[2]) > 100);
}
const nBefore = (await pg()).elements.length;
await page.keyboard.press("Escape");
R.check("Esc schließt die 3D-Ansicht, am Plan hat sich nichts geändert", !(await page.isVisible("#pl-3d")) && (await pg()).elements.length === nBefore);

// ---------- Speichern und Laden ----------
await page.waitForTimeout(600);
await page.reload();
await page.waitForSelector("#pl-panel section");
await page.waitForTimeout(500);
P = await pg();
R.check("Nach Neuladen: Wände, Tür, Fenster, Decke und Decken-Ebene wieder da", P.elements.filter((e) => e.type === "wall").length === 5 && P.elements.filter((e) => e.type === "opening").length === 2 && P.elements.some((e) => e.type === "ceiling") && P.levels.some((l) => l.ceiling && l.color === "#43a047"), JSON.stringify(P.elements.map((e) => e.type)));
// Wand löschen nimmt ihre Tür mit
await page.evaluate(([lv]) => window.__plan.editor.project.pages[0].activeLevel = lv, [P.levels[0].id]);
await page.evaluate(() => window.__plan.editor.notify());
{ const doorWall = P.elements.find((e) => e.type === "opening" && e.kind === "door").wallId; await page.evaluate((id) => window.__plan.editor.select(id), doorWall); }
await page.keyboard.press("Delete");
P = await pg();
R.check("Wand löschen: ihre Tür verschwindet mit", P.elements.filter((e) => e.type === "opening").length === 1 && P.elements.filter((e) => e.type === "wall").length === 4);

R.check("Keine Fehler in der Konsole", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
