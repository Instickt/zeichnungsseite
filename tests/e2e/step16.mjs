// Browser-Prüfung Schritt 16: Hinweise mit Pfeil, Ebenen
import { launch, reporter, URL, singlePipes } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
mkdirSync("test-results/plan", { recursive: true });
const browser = await launch();
singlePipes(browser);
const R = reporter();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(new globalThis.URL("planung.html", URL).href);
await page.waitForSelector("#pl-panel section");
await page.evaluate(() => indexedDB.deleteDatabase("zeichnungsseite-planung"));
await page.reload();
await page.waitForSelector("#pl-panel section");
const proj = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.project)));
const pg = async () => { const p = await proj(); return p.pages.find((x) => x.id === p.activePageId); };
const els = async () => (await pg()).elements;
const host = await page.locator("#pl-canvas-host").boundingBox();
const at = (fx, fy) => ({ x: host.x + host.width * fx, y: host.y + host.height * fy });
const click = async (fx, fy) => { const p = at(fx, fy); await page.mouse.click(p.x, p.y); };
const drag = async (f, t) => { const a = at(...f), b = at(...t); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up(); };
await page.uncheck("#pl-snap");
const canvasText = () => page.textContent("#pl-canvas-host");

// Grundbestand: Rohrleitung und Gerät
await page.click('[data-ptool="pipe"]'); await page.click("#kt-close");
await click(0.1, 0.7); await click(0.5, 0.7); await page.click("#pl-poly-done");
await page.click('[data-ptool="device"]');
await page.selectOption("#tpl-device-kind", "aussengeraet");
await click(0.7, 0.7);

// Hinweis mit Pfeil
await page.click('[data-ptool="note"]');
await drag([0.3, 0.7], [0.45, 0.35]);
let e = await els();
let note = e.find((x) => x.type === "note");
R.check("Hinweis gesetzt (Pfeilspitze und Textposition)", !!note && note.tip.y < note.at.y, JSON.stringify(note));
R.check("Textfeld hat den Fokus", await page.evaluate(() => document.activeElement?.id === "el-note-text"));
R.check("Hinweis ohne Text wird gemeldet", (await page.textContent("#pl-panel")).includes("1 Hinweis ohne Text"));
await page.fill("#el-note-text", "Durchbruch prüfen\nBestand klären");
await page.locator("#el-note-text").blur();
e = await els(); note = e.find((x) => x.type === "note");
R.check("Text mehrzeilig gespeichert und angezeigt", note.text === "Durchbruch prüfen\nBestand klären" && (await canvasText()).includes("Durchbruch prüfen") && (await canvasText()).includes("Bestand klären"));
await page.fill("#el-color", "#2e7d32").catch(() => {});
await page.evaluate(() => { const i = document.getElementById("el-color"); i.value = "#2e7d32"; i.dispatchEvent(new Event("change")); });
e = await els(); note = e.find((x) => x.type === "note");
R.check("Farbe änderbar", note.color === "#2e7d32");
// nur antippen
await page.click('[data-ptool="note"]'); // nach dem Anlegen steht das Werkzeug wieder auf „Auswählen“
await click(0.8, 0.3);
e = await els();
R.check("Antippen setzt Hinweis mit Text daneben", e.filter((x) => x.type === "note").length === 2);
await page.click("#pl-undo");

// Auswählen über den Text, Pfeilspitze ziehen
await page.click('[data-ptool="select"]');
await page.keyboard.press("Escape");
const tb = await page.locator(".pl-note text").first().boundingBox();
await page.mouse.click(tb.x + tb.width / 2, tb.y + tb.height / 2);
R.check("Hinweis über den Text auswählbar", (await page.evaluate(() => window.__plan.editor.selection)) === note.id);
await drag([0.3, 0.7], [0.3, 0.6]);
e = await els();
const n2 = e.find((x) => x.type === "note");
R.check("Pfeilspitze einzeln verschiebbar", Math.abs(n2.tip.y - note.tip.y) > 1 && n2.at.x === note.at.x && n2.at.y === note.at.y, JSON.stringify([note.tip, n2.tip]));

// Ebenen
R.check("Ebenen-Liste vorhanden", (await page.textContent("#pl-panel")).includes("Ebenen") && await page.isVisible("#pl-layer-vis-rohre"));
await page.uncheck("#pl-layer-vis-rohre");
let p = await pg();
R.check("Rohrleitungen ausgeblendet: nicht gezeichnet, nicht in Legende", p.layers.rohre.visible === false && (await page.locator(".pl-pipe").count()) === 0 && !(await page.textContent("#pl-legend")).includes("Kältemittel"));
await page.keyboard.press("Escape");
await click(0.3, 0.7 + 0.0);
R.check("Ausgeblendete Leitung nicht auswählbar", (await page.evaluate(() => window.__plan.editor.findElement(window.__plan.editor.selection)?.type)) !== "pipe");
await page.click("#pl-undo");
R.check("Rückgängig blendet wieder ein", (await page.locator(".pl-pipe").count()) === 1);

await page.check("#pl-layer-lock-geraete");
await page.keyboard.press("Escape");
await click(0.7, 0.7);
R.check("Gesperrtes Gerät nicht auswählbar, bleibt sichtbar", (await page.evaluate(() => window.__plan.editor.selection)) === null && (await page.locator(".pl-device").count()) === 1);
await page.click('[data-ptool="device"]');
await click(0.85, 0.5);
p = await pg();
R.check("Neues Gerät entsperrt die Ebene mit Hinweis", p.layers.geraete.locked === false && p.elements.filter((x) => x.type === "device").length === 2 && (await page.textContent("#toast")).includes("Geräte"));

// Hintergrund ausblenden (mit Plan)
await page.setInputFiles("#pl-file-bg", "tests/e2e/assets/hallenplan.png");
await page.waitForFunction(() => window.__plan.editor.page.background !== null);
await page.uncheck("#pl-layer-vis-bg");
R.check("Hallenplan ausblendbar", await page.evaluate(() => document.querySelector(".layer-background image")?.style.display === "none"));
await page.check("#pl-layer-vis-bg");

await page.screenshot({ path: "test-results/plan/hinweise-ebenen.png" });

// Neuladen: Ebenen und Hinweise bleiben
await page.uncheck("#pl-layer-vis-messen");
await page.waitForTimeout(800);
await page.reload();
await page.waitForFunction(() => window.__plan.editor.page.elements.some((x) => x.type === "note"));
p = await pg();
R.check("Nach Neuladen: Hinweis und Ebenen-Zustand erhalten", p.layers.messen.visible === false && p.elements.find((x) => x.type === "note").text.includes("Bestand"));

R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
