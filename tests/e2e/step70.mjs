// Browser-Prüfung Schritt 70: Menü „Was läuft mit?“ mit gedrückter Maus verschiebbar (bleibt im Bild) und
// Begleitleitungen nachträglich über alle Ebenen eines Strangs ergänzen.
import { launch, reporter, URL } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.env.SHOTS ?? "test-results/plan";
mkdirSync(OUT, { recursive: true });
const browser = await launch();
const R = reporter();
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
const proj = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__plan.editor.project)));
const pg = async () => { const p = await proj(); return p.pages.find((x) => x.id === p.activePageId); };
const scr = (px, py) => page.evaluate(([x, y]) => {
  const c = window.__plan.canvas, r = document.getElementById("pl-canvas-host").querySelector("svg.drawing-svg").getBoundingClientRect();
  const s = c.viewport.toScreen({ x, y });
  return { x: r.left + s.x, y: r.top + s.y };
}, [px * 10, -py * 10]);
const clickPx = async (px, py) => { const p = await scr(px, py); await page.mouse.click(p.x, p.y); };
await page.uncheck("#pl-snap");
const los = async () => { if (await page.isVisible("#kt-go")) await page.click("#kt-go"); }; // Fenster „Was möchtest du zeichnen?“ schließen, es liegt über dem Plan

// Grundriss und Maßstab wie in Schritt 69
await page.setInputFiles("#pl-file-bg", "tests/e2e/assets/grundriss-eg.png");
await page.waitForFunction(() => window.__plan.editor.page.background !== null);
await page.waitForTimeout(300);
const raw = (px, py) => page.evaluate(([x, y]) => { const c = window.__plan.canvas, r = document.getElementById("pl-canvas-host").querySelector("svg.drawing-svg").getBoundingClientRect(); const s = c.viewport.toScreen({ x, y }); return { x: r.left + s.x, y: r.top + s.y }; }, [px, -py]);
await page.click('[data-ptool="calibrate"]');
{ const a = await raw(100, 1120), b = await raw(1100, 1120); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 5 }); await page.mouse.up(); }
await page.fill("#pl-cal-len", "10");
await page.click("#pl-cal-ok");

// ---------- Kältemittelleitung allein ----------
await page.click('[data-ptool="pipe"]');
await page.selectOption("#tpl-pipe-kind", "kaelte-saug");
await los();
await clickPx(1960, 820); await clickPx(1500, 820); await clickPx(1500, 700);
await page.click("#pl-poly-done");
await page.waitForSelector("#pl-mm:not([hidden])");

// ---------- Menü verschieben ----------
const host = await page.locator("#pl-canvas-host").boundingBox();
const head = await page.locator("#pl-mm .pl-mm-head").boundingBox();
const box0 = await page.locator("#pl-mm").boundingBox();
R.check("Nach jeder Leitung: „Was läuft mit?“ gleich aufgeklappt und auffällig", await page.isVisible("#pl-mm-cond") && (await page.getAttribute("#pl-mm", "class")).includes("pl-mm-comp"));
R.check("Kopf des Menüs zeigt Verschieben-Zeiger", (await page.$eval("#pl-mm .pl-mm-head", (e) => getComputedStyle(e).cursor)) === "move");
await page.mouse.move(head.x + 20, head.y + head.height / 2);
await page.mouse.down();
await page.mouse.move(head.x - 200, head.y + 120, { steps: 8 });
await page.mouse.up();
let b = await page.locator("#pl-mm").boundingBox();
{ const hh = await page.locator("#pl-mm .pl-mm-head").boundingBox(); const mx = head.x - 200, my = Math.min(head.y + 120, host.y + host.height - b.height + hh.height / 2);
  R.check("Menü folgt der gedrückten Maus (Kopf bleibt unter der Maus)", b.x < box0.x - 150 && hh.x <= mx && mx <= hh.x + hh.width, JSON.stringify({ b, box0, hh })); }
// weit nach rechts unten ziehen: bleibt im Zeichenbereich
const h2 = await page.locator("#pl-mm .pl-mm-head").boundingBox();
await page.mouse.move(h2.x + 20, h2.y + h2.height / 2);
await page.mouse.down();
await page.mouse.move(host.x + host.width + 400, host.y + host.height + 400, { steps: 10 });
await page.mouse.up();
await page.waitForTimeout(100);
b = await page.locator("#pl-mm").boundingBox();
R.check("Ganz nach rechts unten gezogen: Menü bleibt vollständig im Bild", b.x >= host.x - 1 && b.y >= host.y - 1 && b.x + b.width <= host.x + host.width + 2 && b.y + b.height <= host.y + host.height + 2, JSON.stringify({ b, host }));
// geöffnet (größer) bleibt es ebenfalls im Bild
await page.mouse.move(5, 500); await page.waitForTimeout(700);
b = await page.locator("#pl-mm").boundingBox();
R.check("In der Ecke: bleibt aufgeklappt, vollständig im Bild, Knöpfe erreichbar", await page.isVisible("#pl-mm-none") && b.y + b.height <= host.y + host.height + 2 && b.x + b.width <= host.x + host.width + 2, JSON.stringify(b));
// wieder herausziehen
const h3 = await page.locator("#pl-mm .pl-mm-head").boundingBox();
await page.mouse.move(h3.x + 20, h3.y + h3.height / 2);
await page.mouse.down();
await page.mouse.move(host.x + 500, host.y + 200, { steps: 8 });
await page.mouse.up();
b = await page.locator("#pl-mm").boundingBox();
{ const hh = await page.locator("#pl-mm .pl-mm-head").boundingBox(); R.check("Aus der Ecke wieder herausgezogen (Kopf liegt unter der Maus)", hh.x <= host.x + 500 && host.x + 500 <= hh.x + hh.width && hh.y - 4 <= host.y + 200 && host.y + 200 <= hh.y + hh.height + 4, JSON.stringify(hh)); }
R.check("Ziehen löst keine Auswahl im Menü aus (noch nichts ergänzt)", (await pg()).elements.filter((e) => e.type !== "device").length === 2);
await shot("begleit-01-menue-verschoben");
await page.click("#pl-mm-none");
R.check("„Nur die Doppelleitung“: Menü zu, nur Saug- und Flüssigkeitsleitung", await page.isHidden("#pl-mm") && (await pg()).elements.length === 2);

// ---------- Zweite Ebene, weiterzeichnen ohne Begleitleitungen ----------
await page.click("#pl-stack-add");
await page.waitForSelector("#pl-level-dlg[open]");
await page.fill("#pl-level-new-height", "2,8");
await page.click("#pl-level-new-ok");
await page.click('[data-ptool="select"]');
await clickPx(1500, 700);
await clickPx(1050, 700); await clickPx(1050, 300);
await page.click("#pl-poly-done");
if (await page.isVisible("#pl-mm-none")) await page.click("#pl-mm-none");
else if (await page.isVisible("#pl-mm")) { await page.click("#pl-mm .pl-mm-title"); await page.waitForTimeout(350); if (await page.isVisible("#pl-mm-none")) await page.click("#pl-mm-none"); }
let p = await pg();
R.check("Strang über zwei Ebenen, je nur die Doppelleitung", p.elements.length === 4 && p.elements.filter((e) => e.kind === "kaelte-saug").length === 2 && p.elements.filter((e) => e.kind === "kaelte-fluessig").length === 2 && p.elements.filter((e) => e.join).length === 2, JSON.stringify(p.elements.map((e) => [e.kind, e.level, !!e.join])));

// ---------- Ebene 1: Leitung auswählen, Begleitleitungen nachträglich ----------
await page.click("#pl-stack-level-0");
const lvl1 = p.levels.find((l) => !l.height).id;
const lv = (e) => e.level ?? lvl1;
const saug1 = p.elements.find((e) => e.kind === "kaelte-saug" && lv(e) === lvl1);
await page.evaluate((id) => window.__plan.editor.select(id), saug1.id);
await page.waitForSelector("#el-companions");
R.check("Rechts bei der ausgewählten Doppelleitung: Knopf „Was läuft mit? Begleitleitungen ändern …“", (await page.textContent("#el-companions")).includes("Was läuft mit? Begleitleitungen ändern"));
await page.click("#el-companions");
await page.waitForSelector("#pl-mm-apply");
R.check("Menü „Was läuft mit?“ öffnet sich gleich aufgeklappt", (await page.textContent("#pl-mm")).includes("Was läuft mit") && await page.isVisible("#pl-mm-cond"));
await shot("begleit-02a-nachtraeglich-oeffnen");
R.check("Doppelleitung: zweites Rohr liegt schon, danach wird nicht gefragt", !(await page.$("#pl-mm-second")));
await page.mouse.move(5, 500); await page.waitForTimeout(700);
R.check("Über den Knopf geöffnet: bleibt offen, auch wenn die Maus woanders ist", await page.isVisible("#pl-mm-cond"));
await page.check("#pl-mm-cond"); await page.check("#pl-mm-duct");
await page.click("#pl-mm-apply");
p = await pg();
const lines = p.elements.filter((e) => e.type === "pipe" || e.type === "duct");
const cond = lines.filter((e) => e.kind === "kondensat"), duct = lines.filter((e) => e.medium === "kabel");
R.check("Kondensat und Kabelkanal auf beiden Ebenen ergänzt", cond.length === 2 && duct.length === 2 && new Set(cond.map(lv)).size === 2 && new Set(duct.map(lv)).size === 2, JSON.stringify(lines.map((e) => [e.kind ?? e.medium, lv(e)])));
const upCond = cond.find((e) => lv(e) !== lvl1), loCond = cond.find((e) => lv(e) === lvl1);
const upDuct = duct.find((e) => lv(e) !== lvl1), loDuct = duct.find((e) => lv(e) === lvl1);
R.check("Obere Begleitleitungen hängen an den unteren (senkrechtes Stück zählt)", upCond.join?.id === loCond.id && upDuct.join?.id === loDuct.id);
R.check("Je Ebene ein gemeinsames Bündel mit eigener Spur", p.levels.every((l) => new Set(lines.filter((e) => lv(e) === l.id).map((e) => e.bundle)).size === 1 && new Set(lines.filter((e) => lv(e) === l.id).map((e) => `${e.type}${e.lane}`)).size === 4));
R.check("Meldung nennt alle Ebenen", (await page.textContent("#toast")).includes("allen Ebenen"));
const bom = await page.evaluate(() => window.__plan.computeBom(window.__plan.editor.project).map((r) => ({ text: r.text, qty: r.qty })));
R.check("Stückliste enthält Kondensatleitung und Kabelkanal", bom.some((r) => /Kondensat/.test(r.text)) && bom.some((r) => /Kabelkanal/.test(r.text)), JSON.stringify(bom.map((r) => r.text)));
await shot("begleit-02-ergaenzt");

// ---------- zweiter Durchgang: Vorhandenes erkannt, nur Neues dazu ----------
await page.evaluate((id) => window.__plan.editor.select(id), saug1.id);
await page.click("#el-companions");
await page.waitForSelector("#pl-mm-apply");
R.check("Beim zweiten Mal: Überschrift „Begleitleitungen ergänzen“", (await page.textContent("#pl-mm")).includes("Begleitleitungen ergänzen"));
R.check("Vorhandene Begleitleitungen sind angehakt und bleiben bedienbar „(vorhanden)“", await page.isChecked("#pl-mm-cond") && await page.isEnabled("#pl-mm-cond") && await page.isEnabled("#pl-mm-duct") && (await page.textContent("#pl-mm")).includes("(vorhanden)"));
await page.check("#pl-mm-elec");
await shot("begleit-03-schon-vorhanden");
await page.click("#pl-mm-apply");
p = await pg();
const l2 = p.elements.filter((e) => e.type === "pipe" || e.type === "duct");
const count = (k) => l2.filter((e) => (e.kind ?? e.medium) === k).length;
R.check("Zweiter Durchgang: Strom dazu, nichts doppelt", count("kaelte-fluessig") === 2 && count("elektro") === 2 && count("kondensat") === 2 && count("kabel") === 2 && count("kaelte-saug") === 2, JSON.stringify(l2.map((e) => e.kind ?? e.medium)));
await page.keyboard.press("Control+z");
R.check("Rückgängig nimmt den zweiten Durchgang in einem Schritt zurück", (await pg()).elements.length === 8);
await page.keyboard.press("Control+y");

// ---------- Begleitleitung (Strom) angetippt: alles bleibt bedienbar ----------
const elec1 = (await pg()).elements.find((e) => e.kind === "elektro" && lv(e) === lvl1);
await page.evaluate((id) => window.__plan.editor.select(id), elec1.id);
await page.waitForSelector("#pl-fe-comp");
R.check("Angetippte Strom-Leitung: orangefarbener Knopf „Was läuft mit?“ direkt am Element", (await page.textContent("#pl-fe-comp")).includes("Was läuft mit") && await page.evaluate(() => getComputedStyle(document.querySelector("#pl-fe-comp")).backgroundColor) === "rgb(245, 124, 0)");
R.check("Rechts ebenfalls der Knopf „Was läuft mit?“ (auch bei Begleitleitungen)", await page.isVisible("#el-companions"));
await shot("paket-01-strom-angetippt");
await page.click("#pl-fe-comp");
await page.waitForSelector("#pl-mm-apply");
const enabled = await page.evaluate(() => [...document.querySelectorAll("#pl-mm input[type=checkbox]")].map((c) => [c.id, c.disabled]));
R.check("Menü gilt fürs ganze Paket: alle Haken bedienbar, keiner ausgegraut", enabled.length >= 4 && enabled.every(([, d]) => !d), JSON.stringify(enabled));
await shot("paket-02-alles-bedienbar");
await page.uncheck("#pl-mm-cond");
await page.click("#pl-mm-apply");
R.check("Haken weg bei Kondensat: auf beiden Ebenen entfernt", (await pg()).elements.filter((e) => e.kind === "kondensat").length === 0 && (await pg()).elements.length === 8);
R.check("Meldung nennt das Entfernen", (await page.textContent("#toast")).includes("entfernt"));
await page.keyboard.press("Control+z");
R.check("Rückgängig holt das Kondensat zurück", (await pg()).elements.filter((e) => e.kind === "kondensat").length === 2);

// ---------- Paket weiterzeichnen: alle Leitungen laufen mit ----------
let q = await pg();
const main1 = q.elements.find((e) => e.id === saug1.id);
const mine = (e) => e.bundle === main1.bundle && lv(e) === lvl1; // die Fortsetzung auf Ebene 2 gehört zum selben Bündel, bleibt aber liegen
const pack = q.elements.filter(mine), upper = (l) => JSON.stringify(l.elements.filter((e) => lv(e) !== lvl1).map((e) => e.points)), upper1 = upper(q);
await page.evaluate((id) => window.__plan.editor.select(id), main1.id);
await page.waitForSelector("#pl-fe-ext");
await page.click("#pl-fe-ext");
await clickPx(1250, 700); // Strang endet bei (1500, 700): nach links weiter
await page.click("#pl-poly-done");
await page.waitForTimeout(200);
q = await pg();
const pack2 = q.elements.filter(mine);
R.check("Erweitern einer Paketleitung verlängert das ganze Paket auf dieser Ebene, die andere bleibt", pack.length === 5 && upper(q) === upper1 && pack2.length === pack.length && pack2.every((e) => e.points.length === main1.points.length + 1 && JSON.stringify(e.points) === JSON.stringify(pack2[0].points)), JSON.stringify(pack2.map((e) => e.points.length)));
await shot("paket-03-weitergezeichnet");
await page.keyboard.press("Control+z");
R.check("Rückgängig nimmt das Paket-Erweitern in einem Schritt zurück", (await pg()).elements.filter(mine).every((e) => e.points.length === main1.points.length));
await page.click("#pl-stack-level-1");
await page.waitForTimeout(200);
await shot("begleit-04-ebene2");

// ---------- jede Leitungsart: Heizung Vorlauf fragt nach dem Rücklauf ----------
await page.click("#pl-stack-level-0");
await page.click('.pl-area[data-area="heizung"]'); // Heizungsleitungen gibt es im Bereich Heizung
await page.click('[data-ptool="pipe"]');
await page.selectOption("#tpl-pipe-kind", "heizung-vl");
await los();
await clickPx(300, 300); await clickPx(800, 300);
await page.click("#pl-poly-done");
await page.waitForSelector("#pl-mm-apply");
R.check("Heizung Vorlauf: Menü fragt gleich nach „Heizung Rücklauf“, Kabelkanal, Kondensat, Strom", (await page.textContent("#pl-mm")).includes("Heizung Rücklauf gleich mitzeichnen") && await page.isVisible("#pl-mm-duct") && await page.isVisible("#pl-mm-elec"));
await shot("begleit-05-heizung");
await page.click("#pl-mm-apply");
p = await pg();
R.check("Heizung: Rücklauf mitgezeichnet", p.elements.filter((e) => e.kind === "heizung-rl").length === 1);
await page.click('[data-ptool="pipe"]');
await page.selectOption("#tpl-pipe-kind", "kondensat");
await los();
await clickPx(300, 200); await clickPx(800, 200);
await page.click("#pl-poly-done");
await page.waitForSelector("#pl-mm-apply");
R.check("Kondensatleitung: Menü ohne zweite Leitung und ohne „Kondensat läuft mit“", await page.locator("#pl-mm-second").count() === 0 && await page.locator("#pl-mm-cond").count() === 0 && await page.isVisible("#pl-mm-elec"));
await page.click("#pl-mm-none");

R.check("Schritt für Schritt: neue Schritte „Begleitleitungen später ergänzen“ und „Stückliste und Angebot“", (await page.textContent("#pl-level-guide")).includes("Begleitleitungen später ergänzen") && (await page.textContent("#pl-level-guide")).includes("Stückliste und Angebot"));
R.check("Keine Fehler in der Konsole", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
