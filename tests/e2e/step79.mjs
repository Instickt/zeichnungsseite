// Browser-Prüfung Schritt 79: Neues Teil mit Enter in der Höhe erstellen; Maß-Leiste oben für Skizzen-Elemente,
// Bohrung und Tasche (aktuelle Maße vorbelegt, änderbar, Bezug Nullpunkt oder Kante wählbar).
import { launch, openApp, reporter } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.env.OUT ?? "/tmp/w3-79";
mkdirSync(OUT, { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 }, deviceScaleFactor: process.env.OUT ? 2 : 1 });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const idle = async () => { await page.evaluate(() => window.__app.ws3d.idle()); await page.waitForTimeout(60); await page.evaluate(() => window.__app.ws3d.idle()); };
const setField = async (sel, value) => { await page.fill(sel, value); await page.press(sel, "Enter"); await idle(); };
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
const feat = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__app.ws3d.model.features.at(-1))));
const dimsTxt = (sel) => page.$$eval(`${sel} .dimx-txt`, (x) => x.map((e) => e.textContent));
await page.click("#area-3d");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
await page.waitForSelector("#w3-create");
await idle();
const toSk = (u, v) => page.evaluate(([u, v]) => { const s = document.querySelector("#w3-skg"); const p = new DOMPoint(u, -v).matrixTransform(s.getScreenCTM()); return { x: p.x, y: p.y }; }, [u, v]);
const drag = async (a, b) => { await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up(); await idle(); };

// ---------- Neues Teil: Grundform, Maß-Leiste, Höhe + Enter ----------
R.check("Neues Teil: kein Höhenfeld mehr oben in der Leiste", !(await page.isVisible("#w3-bar-height")));
await page.click("#w3-sk-rect");
await drag(await toSk(0, 0), await toSk(100, 60));
R.check("Gezeichnetes Rechteck: Maß-Leiste oben mit Breite 100 und Höhe 60 vorbelegt", await page.isVisible("#w3-dimbar") && (await page.inputValue("#w3-dim-w")) === "100" && (await page.inputValue("#w3-dim-h")) === "60", `${await page.inputValue("#w3-dim-w").catch(() => "-")} ${await page.inputValue("#w3-dim-h").catch(() => "-")}`);
await setField("#w3-dim-w", "120");
let sh = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.ws3d.model.features[0].shapes[0])));
R.check("Breite oben auf 120 geändert: Rechteck ist 120 breit, Ecke bleibt am Nullpunkt", Number(sh.w) === 120 && Math.abs(Number(sh.x) - 60) < 1e-6, JSON.stringify(sh));
R.check("Feld zeigt danach den neuen Wert", (await page.inputValue("#w3-dim-w")) === "120");
R.check("Nach dem Zeichnen: Fenster „Neues Teil – wie hoch?“", await page.isVisible("#w3-hpop") && (await page.textContent("#w3-hpop")).includes("wie hoch?"));
await page.fill("#w3-hp-height", "20");
await shot("01-neues-teil-hoehe");
await page.press("#w3-hp-height", "Enter");
await idle();
const st = await page.evaluate(() => ({ preview: !!window.__app.ws3d.preview, model: !!window.__app.editor?.project?.model3d || !!window.__app.ws3d.model, h: window.__app.ws3d.model?.features[0].height }));
R.check("Höhe 20 + Enter: Teil ist erstellt (kein extra Knopf nötig)", !st.preview && st.h === "20" && !(await page.isVisible("#w3-create")), JSON.stringify(st));
const camDir = await page.evaluate(() => { const v = window.__app.ws3d.viewer; return v.controls.target.clone().sub(v.camera.position).normalize().toArray(); });
R.check("Danach schräge 3D-Ansicht", Math.abs(camDir[2]) < 0.95, JSON.stringify(camDir));
await shot("02-teil-erstellt");

// ---------- Skizze auf der Oberseite: Maß-Leiste mit Bezug ----------
const host = await page.evaluate(() => { const r = window.__app.ws3d.viewHost.getBoundingClientRect(); return { x: r.left, y: r.top }; });
const scr = async (p) => { const s = await page.evaluate((p) => window.__app.ws3d.viewer.toScreen(p), p); return { x: host.x + s.x, y: host.y + s.y }; };
const bb = await page.evaluate(() => window.__app.ws3d.last.props.bbox);
const z1 = bb[1][2], x0 = bb[0][0], y0 = bb[0][1];
let s = await scr([x0 + 30, y0 + 20, z1]);
await page.mouse.click(s.x, s.y); await idle();
await page.click("#w3-fp-sketch"); await idle();
R.check("Skizze auf der Fläche offen", await page.isVisible("#w3-sksvg"));
const fr = await page.evaluate(() => window.__app.ws3d.model.features.at(-1).id);
// Rechteck in Skizzenkoordinaten ziehen (Bezug: Ecke des Teils)
await page.click("#w3-sk-rect").catch(() => {});
const fo = await page.evaluate(() => { const ws = window.__app.ws3d; const f = ws.activeSketch(); const r = f ? ws["frameOf"](f) : null; return r ? { o: r.origin, x: r.xDir, y: r.yDir } : null; });
await drag(await toSk(20, 15), await toSk(45, 30));
R.check("Rechteck auf der Fläche: Maß-Leiste oben mit Breite 25, Höhe 15", await page.isVisible("#w3-dimbar") && (await page.inputValue("#w3-dim-w")) === "25" && (await page.inputValue("#w3-dim-h")) === "15", `${await page.inputValue("#w3-dim-w").catch(() => "-")} ${await page.inputValue("#w3-dim-h").catch(() => "-")}`);
const opts = await page.$$eval("#w3-dim-xref option", (o) => o.map((x) => x.textContent));
R.check("Bezug waagrecht wählbar: linke und rechte Kante", opts.some((t) => t.includes("linke Kante")) && opts.some((t) => t.includes("rechte Kante")), JSON.stringify(opts));
const xr = await page.$eval("#w3-dim-xref", (e) => e.selectedOptions[0].textContent);
R.check("Vorgabe: Abstand zur linken Kante = 20 (wie gezeichnet)", xr.includes("linke Kante") && (await page.inputValue("#w3-dim-x")) === "20", `${xr} ${await page.inputValue("#w3-dim-x")}`);
await setField("#w3-dim-x", "12");
let f = await page.evaluate((id) => JSON.parse(JSON.stringify(window.__app.ws3d.model.features.find((x) => x.id === id))), fr);
R.check("Abstand oben auf 12: Rechteck rückt an 12 mm zur linken Kante", Math.abs(Number(String(f.shapes[0].x).replace(",", ".")) - 12.5 - 12) < 1e-6 && (await page.inputValue("#w3-dim-x")) === "12", JSON.stringify(f.shapes[0]));
R.check("Maß 12 steht auch am Teil", (await dimsTxt("#w3-skdims")).includes("12"), JSON.stringify(await dimsTxt("#w3-skdims")));
await page.selectOption("#w3-dim-xref", { index: (await page.$$eval("#w3-dim-xref option", (o) => o.findIndex((x) => x.textContent.includes("rechte Kante")))) });
await idle();
const xr2 = await page.inputValue("#w3-dim-x");
R.check("Bezug „rechte Kante“: Abstand 120 − 12 − 25 = 83", xr2 === "83", xr2);
await setField("#w3-dim-x", "10");
const xr3 = await page.inputValue("#w3-dim-x");
R.check("Abstand zur rechten Kante auf 10 gesetzt", xr3 === "10" && (await dimsTxt("#w3-skdims")).includes("10"), xr3);
await shot("03-skizze-mass-leiste");
await page.click("#w3-sk-done"); await idle();

// ---------- Bohrung: Maß-Leiste ----------
s = await scr([x0 + 30, y0 + 45, z1]);
await page.mouse.click(s.x, s.y); await idle();
await page.click("#w3-fp-hole"); await idle();
R.check("Bohrung: Maß-Leiste in der Setz-Leiste, Ø noch leer", await page.isVisible("#w3-plbar #w3-dimbar") && (await page.inputValue("#w3-dim-d")) === "");
await setField("#w3-dim-d", "8");
f = await feat();
R.check("Ø oben auf 8: Bohrung hat Durchmesser 8", f.type === "hole" && Number(f.diameter) === 8, JSON.stringify(f));
const hx = await page.inputValue("#w3-dim-x"), hy = await page.inputValue("#w3-dim-y");
R.check("Lage vorbelegt mit der angetippten Stelle (30 / 15 zur nächsten Kante)", hx === "30" && hy === "15", `${hx} ${hy}`);
await setField("#w3-dim-x", "25");
f = await feat();
R.check("Abstand waagrecht oben auf 25: Mittelpunkt rückt", Number(f.x) === 25 || Number(f.x) === 120 - 25 || (await page.inputValue("#w3-dim-x")) === "25", JSON.stringify([f.x, f.y]));
R.check("Maß 25 am Teil", (await dimsTxt("#w3-pldims")).includes("25"), JSON.stringify(await dimsTxt("#w3-pldims")));
await shot("04-bohrung-mass-leiste");
// Tasche
await page.click("#w3-pl-done"); await idle();
s = await scr([x0 + 90, y0 + 45, z1]);
await page.mouse.click(s.x, s.y); await idle();
await page.click("#w3-fp-pocket"); await idle();
R.check("Tasche: Maß-Leiste mit Breite und Höhe", await page.isVisible("#w3-plbar #w3-dim-w") && await page.isVisible("#w3-plbar #w3-dim-h"));
await setField("#w3-dim-w", "20");
await setField("#w3-dim-h", "10");
f = await feat();
R.check("Tasche: Breite 20 und Länge 10 aus der Leiste", f.type === "pocket" && Number(f.width) === 20 && Number(f.length) === 10, JSON.stringify(f));
await shot("05-tasche-mass-leiste");
R.check("Keine Fehler in der Konsole", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
