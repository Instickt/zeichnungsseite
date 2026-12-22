// Schritt 110: Aus Grundriss zeichnen – Wände, Türen und Fenster erkennen, gelbe Vorschau, nur Wandhöhe eingeben.
// Prüft PC und Handy: hochladen → Maßstab → Angebot → Vorschau → antippen ändert → Höhe → übernehmen, Rückgängig,
// verwerfen, obere Ebene, schon Gezeichnetes, schiefer Plan, nichts geht an einen Server.
import { chromium } from "playwright-core";
import { BASE, reporter, skipStartChoice } from "./helpers.mjs";
const SHOT = process.env.SHOT_DIR ?? "", r = reporter(), PAGE = new URL("planung.html", BASE).href;
const file = (n) => new URL(`./assets/${n}`, import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
skipStartChoice(browser);
process.on("uncaughtException", (e) => { r.check("Ablauf ohne Abbruch", false, String(e.message).split("\n").slice(0, 3).join(" ") + " " + (String(e.stack).match(/step110.mjs:\d+/)?.[0] ?? "")); process.exit(r.finish()); });
const errors = [], sent = [];
async function open(opts, url) {
  const ctx = await browser.newContext(opts), page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  page.on("request", (q) => { if (q.method() !== "GET" || !q.url().startsWith(BASE.replace(/\/$/, "")) && !/^(data|blob):/.test(q.url())) sent.push(q.method() + " " + q.url().slice(0, 80)); });
  await page.goto(url); await page.waitForFunction(() => window.__plan?.detect);
  return page;
}
const shot = async (p, n) => { if (SHOT) { await p.waitForTimeout(400); await p.screenshot({ path: `${SHOT}/${n}.png` }); } };
const els = (p) => p.evaluate(() => window.__plan.editor.page.elements);
const n = async (p) => { const E = await els(p); return [E.filter((e) => e.type === "wall").length, E.filter((e) => e.kind === "door").length, E.filter((e) => e.kind === "window").length]; };
const sum = (p) => p.textContent("#pl-detect-sum");
/** Maßstab wie von Hand: Strecke (Bildpunkte) nachziehen, Länge eintragen */
async function scale(p, a, b, len) {
  await p.waitForFunction(() => window.__plan.tool === "calibrate" && window.__plan.editor.page.background);
  await p.waitForTimeout(300);
  const at = (q) => p.evaluate(([x, y]) => { const c = window.__plan.canvas, k = c.svg.getBoundingClientRect(), s = c.viewport.toScreen({ x, y: -y }); return [k.left + s.x, k.top + s.y]; }, q);
  const A = await at(a), B = await at(b);
  await p.mouse.move(...A); await p.mouse.down(); await p.mouse.move((A[0] + B[0]) / 2, (A[1] + B[1]) / 2); await p.mouse.move(...B); await p.mouse.up();
  if (await p.evaluate(() => document.documentElement.classList.contains("m"))) {
    // Handy: kleines Fenster über dem Dock
    const inp = p.locator("input:visible[placeholder*='12,5']").first();
    await inp.evaluate((i, v) => { i.value = v; i.dispatchEvent(new Event("input", { bubbles: true })); }, len);
    await p.locator("button:visible", { hasText: "Maßstab übernehmen" }).first().tap();
    return;
  }
  await p.waitForSelector("#pl-cal-len", { state: "attached" });
  await p.evaluate((v) => { const i = document.getElementById("pl-cal-len"); i.value = v; document.getElementById("pl-cal-ok").click(); }, len);
}
/** Bildschirmpunkt eines Elements der Vorschau (Wand: Stelle mit dem größten Abstand zu Öffnungen und anderen Wänden) */
const spot = (p, kind, i = 0) => p.evaluate(([kind, i]) => {
  const d = window.__plan.detect.preview, c = window.__plan.canvas, k = c.svg.getBoundingClientRect();
  const e = kind === "wall" ? d.walls[i] : d.openings.filter((o) => o.kind === kind)[i];
  const mid = (w, t) => { const [a, b, x, y] = w.points; return { x: ((a.x + y.x) * (1 - t) + (b.x + x.x) * t) / 2, y: ((a.y + y.y) * (1 - t) + (b.y + x.y) * t) / 2 }; };
  let q = e.at;
  if (kind === "wall") {
    const others = [...d.openings.map((o) => o.at), ...d.walls.filter((w) => w !== e).flatMap((w) => Array.from({ length: 41 }, (_, j) => mid(w, j / 40)))];
    let best = -1;
    for (let j = 1; j < 40; j++) { const m = mid(e, j / 40), v = Math.min(...others.map((o) => Math.hypot(o.x - m.x, o.y - m.y))); if (v > best) { best = v; q = m; } }
  }
  const s = c.viewport.toScreen(q);
  return { x: k.left + s.x, y: k.top + s.y, id: e.id };
}, [kind, i]);

// ---------- PC ----------
const D = await open({ viewport: { width: 1400, height: 860 } }, PAGE);
await D.setInputFiles("#pl-file-bg", file("wohnhaus.png"));
await scale(D, [160, 158], [1360, 158], "12");
await D.waitForSelector("#pl-detect-yes");
r.check("Nach dem Maßstab: Angebot, noch nichts erkannt", (await D.textContent("#pl-detect-pop")).includes("Wände, Türen und Fenster") && !(await els(D)).length);
await shot(D, "gr-1-angebot");
await D.click("#pl-detect-yes");
await D.waitForSelector("#pl-detect-sum");
r.check("7 Wände, 6 Türen, 7 Fenster erkannt", (await sum(D)) === "7 Wände, 6 Türen, 7 Fenster", await sum(D));
r.check("Vorschau ist gelb, im Plan steht noch nichts", (await D.locator(".pl-detect-wall").count()) === 7 && (await els(D)).length === 0);
r.check("Hilfe rechts mit bewegtem Bild", (await D.getAttribute("#pl-cmdhelp", "data-cmd")) === "detect" && await D.isVisible("#pl-cmdhelp svg"));
r.check("Gefragt wird nur nach der Wandhöhe", (await D.locator("#pl-detect-pop input").count()) === 1 && /Wie hoch/.test(await D.textContent("#pl-detect-pop")));
const view = (p) => p.evaluate(() => window.__plan.detect.view?.info() ?? null);
const settled = (p) => p.waitForFunction(() => { const i = window.__plan.detect.view?.info(); return i && !i.tilting && Math.abs(i.shown - i.target) < 1; });
await settled(D);
r.check("Vorschau kippt von selbst schräg, ohne Höhe nur flacher Sockel", (await view(D)).polar > 0.7 && !(await view(D)).known && (await view(D)).shown < 300);
await shot(D, "gr-2a-schraeg-ohne-hoehe");
await D.click("#pl-detect-height"); await D.keyboard.type("1,2"); await settled(D);
r.check("Beim Tippen wachsen die Wände: 1,20 m", Math.round((await view(D)).shown) === 1200, String((await view(D)).shown));
await D.fill("#pl-detect-height", "2,75"); await settled(D);
r.check("… und auf 2,75 m, gezeichnet ist noch nichts", Math.round((await view(D)).shown) === 2750 && !(await els(D)).length);
await shot(D, "gr-2-vorschau");
const front = await D.evaluate(() => { const d = window.__plan.detect; const os = d.preview.openings.filter((x) => x.kind === "door"); const o = os.reduce((a, b) => (b.at.y < a.at.y ? b : a)); return d.view.screenOf(o.at.x, o.at.y - 365, 1000); });
await D.mouse.click(front.x, front.y);
r.check("Haustür in der Schräge antippen → Fenster", (await sum(D)) === "7 Wände, 5 Türen, 8 Fenster", await sum(D));
await D.mouse.click(front.x, front.y); await D.mouse.click(front.x, front.y);
r.check("weiter antippen → weglassen → wieder Tür", (await sum(D)) === "7 Wände, 6 Türen, 7 Fenster", await sum(D));
const p0 = (await view(D)).polar; await D.mouse.move(900, 420); await D.mouse.down(); await D.mouse.move(900, 360, { steps: 6 }); await D.mouse.up();
r.check("Ziehen dreht die Ansicht, ändert nichts", Math.abs((await view(D)).polar - p0) > 0.05 && (await sum(D)) === "7 Wände, 6 Türen, 7 Fenster");
await D.click("#pl-detect-view"); r.check("„Von oben ansehen“ zeigt den flachen Plan", !(await view(D)) && (await D.textContent("#pl-detect-view")) === "Schräg ansehen");
await D.fill("#pl-detect-height", "");
await D.click("#pl-detect-ok");
r.check("Ohne Höhe: klare Meldung, nichts gezeichnet", /Höhe/.test(await D.textContent("#pl-detect-err")) && !(await els(D)).length);
const door = await spot(D, "door");
await D.mouse.click(door.x, door.y); r.check("Tür antippen → Fenster", (await sum(D)) === "7 Wände, 5 Türen, 8 Fenster", await sum(D));
await D.mouse.click(door.x, door.y); r.check("nochmal → weggelassen", (await sum(D)) === "7 Wände, 5 Türen, 7 Fenster", await sum(D));
await D.mouse.click(door.x, door.y); r.check("nochmal → wieder Tür", (await sum(D)) === "7 Wände, 6 Türen, 7 Fenster", await sum(D));
const box = await D.locator("#pl-detect-pop h4").boundingBox();
await D.mouse.move(box.x + 60, box.y + 8); await D.mouse.down(); await D.mouse.move(box.x + 160, box.y - 60, { steps: 5 }); await D.mouse.up();
const box2 = await D.locator("#pl-detect-pop h4").boundingBox();
r.check("Fenster lässt sich verschieben", box2.x - box.x > 60 && box.y - box2.y > 30);
await D.fill("#pl-detect-height", "2,75"); await D.press("#pl-detect-height", "Enter");
r.check("Übernommen: 7 Wände, 6 Türen, 7 Fenster", (await n(D)).join() === "7,6,7", (await n(D)).join());
let E = await els(D);
r.check("Alle Wände 2,75 m hoch", E.filter((e) => e.type === "wall").every((w) => w.height === 2750));
const long = E.filter((e) => e.type === "wall").map((w) => Math.max(...w.points.map((q) => q.x)) - Math.min(...w.points.map((q) => q.x)));
r.check("Außenwand ist 12 m lang", Math.abs(Math.max(...long) - 12000) < 60, String(Math.max(...long)));
const dw = E.filter((e) => e.kind === "door").map((o) => o.width).sort((a, b) => a - b);
r.check("Türbreiten aus dem Plan (76/88,5/101 cm ± 3 cm)", [760, 885, 885, 885, 885, 1010].every((v, i) => Math.abs(v - dw[i]) <= 30), dw.join());
r.check("Fensterhöhe wird nicht erfunden", E.filter((e) => e.kind === "window").every((o) => o.height === null && o.sill === null));
r.check("danach „Auswahl“, Fenster und schräge Ansicht weg", !(await D.locator("#pl-detect-3d").count()) && (await D.evaluate(() => window.__plan.tool)) === "select" && !(await D.isVisible("#pl-detect-pop")));
await shot(D, "gr-3-gezeichnet");
await D.click("#pl-undo"); r.check("Rückgängig nimmt alles in einem Schritt zurück", (await els(D)).length === 0);
await D.click("#pl-redo"); r.check("Wiederholen bringt alles zurück", (await n(D)).join() === "7,6,7");
await D.click("#pl-building"); await D.waitForSelector("#pl-bld-auto"); await shot(D, "gr-4-knopf"); await D.click("#pl-bld-auto");
await D.waitForFunction(() => window.__plan.tool === "select");
r.check("Nochmal erkennen: nichts doppelt", (await n(D)).join() === "7,6,7" && !(await D.isVisible("#pl-detect-pop")));

// ---------- obere Ebene mit eigenem, schiefem Grundriss ----------
await D.evaluate(() => window.__plan.editor.commit("Ebene", (p) => { const g = p.pages.find((x) => x.id === p.activePageId); g.levels ??= [{ id: "e1", name: "Ebene 1", height: 0 }]; g.levels.push({ id: "e2", name: "OG", height: 3000 }); g.activeLevel = "e2"; }));
await D.setInputFiles("#pl-file-level-bg", file("wohnhaus-schief.png"));
await D.waitForFunction(() => window.__plan.tool === "calibrate");
await D.evaluate(() => window.__plan.editor.commit("Maßstab", (p) => { p.pages.find((x) => x.id === p.activePageId).levels.find((l) => l.id === "e2").mmPerPx = 10; }));
await D.waitForSelector("#pl-detect-yes"); await D.click("#pl-detect-yes"); await D.waitForSelector("#pl-detect-sum");
r.check("Schiefer Plan mit Doppellinien: 7 Wände, 6 Türen, 7 Fenster", (await sum(D)) === "7 Wände, 6 Türen, 7 Fenster", await sum(D));
await D.keyboard.press("Escape");
r.check("Esc verwirft, nichts dazugekommen", (await n(D)).join() === "7,6,7" && !(await D.isVisible("#pl-detect-pop")));
await D.click("#pl-building"); await D.click("#pl-bld-auto"); await D.waitForSelector("#pl-detect-sum");
r.check("letzte Höhe steht schon da", (await D.inputValue("#pl-detect-height")) === "2,75");
await D.click("#pl-detect-ok");
E = await els(D);
r.check("Alles liegt auf der Ebene, auf der der Grundriss ist", E.length === 40 && E.slice(20).every((e) => e.level === "e2") && E.slice(0, 20).every((e) => e.level !== "e2"), String(E.length));
await D.click("#pl-3d-open"); await D.waitForTimeout(2500); await shot(D, "gr-5-3d");
r.check("3D-Ansicht zeigt das Haus", await D.isVisible("dialog.pl-3d canvas"));
await D.keyboard.press("Escape");

// ---------- Handy ----------
const M = await open({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true }, PAGE + "?mobil");
await M.evaluate(() => window.__plan.setTool("building"));
r.check("Handy: Knopf in der Leiste, groß genug", (await M.locator("#pl-bld-auto").boundingBox()).height >= 44, String((await M.locator("#pl-bld-auto").boundingBox()).height));
const [chooser] = await Promise.all([M.waitForEvent("filechooser"), M.tap("#pl-bld-auto")]);
await chooser.setFiles(file("wohnhaus.png"));
await scale(M, [160, 158], [1360, 158], "12");
await M.waitForSelector("#pl-detect-yes"); await shot(M, "gr-h1-angebot"); await M.tap("#pl-detect-yes"); await M.waitForSelector("#pl-detect-sum");
r.check("Handy: gleiche Erkennung", (await sum(M)) === "7 Wände, 6 Türen, 7 Fenster", await sum(M));
r.check("Handy: Fenster liegt ganz im Bild", await M.evaluate(() => { const b = document.getElementById("pl-detect-pop").getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight && b.top > 0; }));
await settled(M);
await M.evaluate(() => { const i = document.getElementById("pl-detect-height"); i.value = "2,8"; i.dispatchEvent(new Event("input", { bubbles: true })); }); await settled(M);
r.check("Handy: schräge Vorschau, Wände 2,80 m", Math.round((await view(M)).shown) === 2800 && (await view(M)).polar > 0.7);
r.check("Handy: Haus passt über das Fenster", await M.evaluate(() => { const d = window.__plan.detect, b = document.getElementById("pl-detect-pop").getBoundingClientRect(); return d.preview.walls.flatMap((w) => w.points).every((q) => [0, 2800].every((z) => { const s = d.view.screenOf(q.x, q.y, z); return s.x > 0 && s.x < innerWidth && s.y < b.top && s.y > 50; })); }));
await shot(M, "gr-h2-vorschau");
await M.tap("#pl-detect-view");
const cover = await M.evaluate(() => { const d = window.__plan.detect.preview, c = window.__plan.canvas, k = c.svg.getBoundingClientRect(), b = document.getElementById("pl-detect-pop").getBoundingClientRect(); return d.walls.flatMap((w) => w.points).filter((q) => k.top + c.viewport.toScreen(q).y > b.top).length; });
r.check("Handy: Vorschau wird nicht vom Fenster verdeckt", cover === 0, `${cover} Ecken verdeckt`);
const mw = await spot(M, "wall", 0); await M.touchscreen.tap(mw.x, mw.y);
r.check("Handy: Wand antippen → weggelassen (mit ihren Öffnungen)", /^6 Wände/.test(await sum(M)), await sum(M));
await M.touchscreen.tap(mw.x, mw.y); r.check("Handy: nochmal → wieder da", (await sum(M)) === "7 Wände, 6 Türen, 7 Fenster", await sum(M));
await M.evaluate(() => { document.getElementById("pl-detect-height").value = "2,8"; }); await M.tap("#pl-detect-ok");
r.check("Handy: übernommen", (await n(M)).join() === "7,6,7");
await shot(M, "gr-h3-gezeichnet");

r.check("Nichts wurde verschickt", sent.length === 0, sent.slice(0, 2).join(" | "));
r.check("keine Fehler in der Konsole", errors.length === 0, errors.slice(0, 2).join(" | "));
await browser.close();
process.exit(r.finish());
