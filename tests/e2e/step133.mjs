// Schritt 133: Auswahl beim Start (Handy), Kamera-Knopf vorn, Kamera-Aufmaß teilen und gemeinsam bearbeiten. Build mit VITE_AUFMASS_SIM=1.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const M = { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, PC = { viewport: { width: 1280, height: 800 } };
const D = "#pl-start-choice[open]", at = (u) => new URL(u, BASE).href;
async function open(opts, url = "planung.html") {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript(() => { (localStorage.setItem("aufmass.sim", "1"), (localStorage.getItem("bkbcadx.aufmass.art") || localStorage.setItem("bkbcadx.aufmass.art", "hoehe")), localStorage.setItem("bkbcadx.aufmass.tilt", "0")); localStorage.setItem("bkbcadx.live.name", "Test"); });
  const p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(at(url)); await p.waitForFunction(() => window.__plan?.live !== undefined && window.__plan.live !== null); await p.waitForTimeout(300); return p;
}
const shot = (p, n) => (SHOT ? p.screenshot({ path: `${SHOT}/133-${n}.png` }) : null);
/** eine kleine Leitung am nachgestellten Haus messen */
async function measure(p) {
  await p.click("#au-go"); await p.waitForFunction(() => window.__aufmass.phase === "draw");
  const look = (a, b) => p.evaluate(async ([a, b]) => { const v = ([x, y, z]) => ({ x, y, z }); window.__sim.look(v(a), v(b)); for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); }, [a, b]);
  const G = [1360, -2600, 1500]; await look(G, [1360, 0, 0]); await p.click("#au-main"); await look(G, [1360, 0, 450]); await p.click("#au-jump"); await p.click('[data-jump="rechts"]');
  await look(G, [3360, 0, 450]); await p.click("#au-jump"); await p.click('[data-jump="hoch"]'); await look(G, [3360, 0, 2000]);
  await p.click("#au-device"); await p.click('[data-device="wandgeraet"]'); await p.click(".au-sheet >> text=Fertig"); await p.click("#au-along-ok"); await p.click("#au-end-plan"); await p.waitForFunction(() => !document.querySelector("#aufmass"));
}
/** alles, was am Plan zählt */
const plan = (p) => p.evaluate(() => { const e = window.__plan.editor, g = e.project.pages.find((x) => x.name.startsWith("Aufmaß")); return g ? JSON.stringify({ camera: g.camera, levels: g.levels.map((l) => l.height), el: g.elements.map((x) => [x.type, x.label ?? "", x.slope ?? false, x.heights ?? null, x.points ?? null, x.mountHeight ?? null]).sort(), len: window.__plan.computeBom(e.project).filter((b) => b.unit === "m").map((b) => b.qty) }) : null; });

const p = await open(M);
r.check("Handy, leeres Projekt: Auswahl erscheint", await p.isVisible(D)); await shot(p, "auswahl");
r.check("vier Wege, alle mindestens 44 px hoch", await p.evaluate(() => { const b = [...document.querySelectorAll(".pl-start-card")].map((x) => x.getBoundingClientRect()); return b.length === 4 && b.every((x) => x.height >= 44 && x.left >= 0 && x.right <= innerWidth); }));
r.check("Reihenfolge: Grundriss, Foto, Kamera, frei", (await p.evaluate(() => [...document.querySelectorAll(".pl-start-card")].map((x) => x.id.slice(9)).join())) === "plan,photo,camera,blank");
await p.click("#pl-start-blank"); r.check("Ohne Grundriss: Rohr-Werkzeug bereit", !(await p.isVisible(D)) && (await p.evaluate(() => window.__plan.tool)) === "pipe");
await shot(p, "knopf");
const btn = await p.locator("#pl-camera").boundingBox(), blue = await p.evaluate(() => getComputedStyle(document.querySelector("#pl-camera")).backgroundImage);
r.check("Kamera-Knopf ohne Wischen zu sehen und blau", btn.x >= 0 && btn.x + btn.width <= 412 && blue.includes("63, 143, 240"), JSON.stringify(btn));
await p.reload(); await p.waitForSelector(D); const fc = p.waitForEvent("filechooser"); await p.click("#pl-start-plan"); r.check("Grundriss hochladen öffnet die Dateiauswahl", !!(await fc));
await p.reload(); await p.waitForSelector(D); await p.click("#pl-start-camera"); await p.click('[data-trade="klima"]'); await p.waitForSelector("#au-go:not([disabled])"); r.check("Maß nehmen öffnet die Kamera-Ansicht", true);
await p.click(".au-start .au-x"); await p.waitForSelector(D); r.check("Kamera abgebrochen: Auswahl kommt wieder", true);
await p.click("#pl-start-camera"); await p.click('[data-trade="klima"]'); await p.waitForSelector("#au-go:not([disabled])"); await measure(p); await p.waitForTimeout(300);
r.check("nach dem Aufmaß keine Auswahl mehr", !(await p.isVisible(D)));
const own = await plan(p); r.check("Aufmaß liegt im Plan", !!own && JSON.parse(own).camera === true, own?.slice(0, 160));
// Grundriss dazu: eigenes Blatt, Aufmaß bleibt unverändert
const PNG = Buffer.from(await p.evaluate(() => { const c = document.createElement("canvas"); c.width = 300; c.height = 200; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 300, 200); g.strokeRect(20, 20, 260, 160); return c.toDataURL("image/png").split(",")[1]; }), "base64");
await p.setInputFiles("#pl-file-bg", { name: "grundriss.png", mimeType: "image/png", buffer: PNG }); await p.waitForFunction(() => window.__plan.editor.page.background);
r.check("Grundriss kommt auf ein eigenes Blatt", (await p.evaluate(() => window.__plan.editor.page.name)) === "Grundriss" && (await plan(p)) === own);
await p.evaluate(() => window.__plan.editor.undo());
// Datei speichern und auf einem anderen Gerät öffnen
await p.waitForTimeout(300); const dl = p.waitForEvent("download"); await p.evaluate(() => document.querySelector("#pl-save").click()); const file = await (await dl).path();
const q = await open(PC); r.check("PC: keine Auswahl, kein Kamera-Knopf", !(await q.isVisible(D)) && !(await q.isVisible("#pl-camera")));
await q.setInputFiles("#pl-file-open", { name: "a.planung.json", mimeType: "application/json", buffer: (await import("node:fs")).readFileSync(file) }); await q.waitForFunction(() => window.__plan.editor.project.pages.some((g) => g.name.startsWith("Aufmaß")));
r.check("Datei auf dem PC geöffnet: alles gleich", (await plan(q)) === own);
// Gemeinsam: Aufmaß mitnehmen
await p.evaluate(() => document.querySelector("#pl-live").click()); await p.click("#live-create"); await p.waitForSelector("#live-link-edit"); const link = await p.inputValue("#live-link-edit");
await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
const g = await open(M, link.replace(/^.*planung\.html/, "planung.html")); r.check("Beitreten über den Link: keine Auswahl davor", !(await g.isVisible(D)));
await g.click("#live-join-go"); await g.waitForFunction(() => window.__plan.editor.project.pages.some((x) => x.name.startsWith("Aufmaß")));
await g.waitForTimeout(500); r.check("Gemeinsam: der andere sieht dasselbe Aufmaß", (await plan(g)) === own, (await plan(g))?.slice(0, 200)); await shot(g, "gemeinsam");
// im Raum noch einmal messen: kommt als zweites Blatt bei allen an
await g.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.querySelector("#pl-camera").click(); }); await g.click('[data-trade="klima"]'); await g.waitForSelector("#au-go:not([disabled])"); await measure(g);
r.check("Gemeinsam: im Raum gemessenes Aufmaß kommt an", await p.waitForFunction(() => window.__plan.editor.project.pages.filter((x) => x.name.startsWith("Aufmaß") && x.elements.length > 3).length === 2).then(() => true, () => false));
r.check("Gemeinsam: Stückliste zählt beide", await p.waitForFunction((n) => Math.abs(window.__plan.computeBom(window.__plan.editor.project).find((b) => b.unit === "m").qty - 2 * n) < 0.05, JSON.parse(own).len[0]).then(() => true, () => false));
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
