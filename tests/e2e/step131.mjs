// Schritt 131: Aufmaß mit der Kamera am nachgestellten Haus (Build mit VITE_AUFMASS_SIM=1): Außengerät, Wandsprung, zwei Durchbrüche, zwei Räume, Plan, 3D, Stückliste.
import { chromium } from "playwright-core";
import { BASE, reporter, skipStartChoice } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--use-fake-device-for-media-stream"] });
skipStartChoice(browser);
const ctx = await browser.newContext({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 2 : 1 });
await ctx.addInitScript(() => localStorage.setItem("aufmass.sim", "1"));
const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", (e) => errors.push(e.message));
await p.goto(new URL("planung.html?mobil", BASE).href);
await p.waitForSelector("#pl-camera", { state: "attached" }); await p.waitForTimeout(500);
let n = 0; const shot = async (name) => { if (SHOT) { await p.waitForTimeout(200); await p.screenshot({ path: `${SHOT}/131-${String(++n).padStart(2, "0")}-${name}.png` }); } };
/** Kamera hinstellen und ausrichten, danach zwei Bilder abwarten */
const look = (from, at) => p.evaluate(async ([a, b]) => { const v = ([x, y, z]) => ({ x, y, z }); window.__sim.look(v(a), v(b)); for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); }, [from, at]);
const survey = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__aufmass.survey)));
const phase = () => p.evaluate(() => window.__aufmass.phase);
const text = (s) => p.textContent(s);
const near = (a, b, tol = 3) => Math.abs(a - b) <= tol;
const last = async () => { const s = await survey(), x = s.runs.at(-1); return x.legs.at(-1)?.to ?? x.start; };
const at = (q, x, y, z, tol = 4) => near(q.x, x, tol) && near(q.y, y, tol) && near(q.z, z, tol);
await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
await p.evaluate(() => document.querySelector("#pl-camera").scrollIntoView({ inline: "center" })); await shot("knopf");
await p.click("#pl-camera"); await p.waitForSelector("#au-go:not([disabled])");
await shot("start");
await p.click("#au-go"); await p.waitForFunction(() => window.__aufmass.phase === "start");
await look([2500, -2100, 1450], [2300, -900, 0]);
await look([2500, -2100, 1450], [1360, -260, 450]); await shot("aussengeraet");
r.check("Mittelpunkt trägt den Namen", (await text("#au-cross-tag")) === "Punkt Außengerät");
await p.click("#au-main");
let s = await survey();
r.check("Außengerät gesetzt, Höhe über dem Boden stimmt", s.devices[0]?.kind === "aussengeraet" && near(s.runs[0].start.z, 450), JSON.stringify(s.runs[0]?.start));
// bis zur Hauswand
await look([2500, -2100, 1450], [1360, 0, 450]);
r.check("laufendes Maß 0,26 m", (await text("#au-live")) === "0,26 m", await text("#au-live"));
await p.click("#au-main");
await p.waitForSelector("#au-along-ok"); await shot("was-laeuft-mit"); await p.click("#au-along-ok");
r.check("Gesamtlänge oben", /0,26 m/.test(await text("#au-total")));
// Wandsprung nach rechts auf die Hauswand
await p.click("#au-jump"); await shot("wandsprung"); await p.click('[data-jump="rechts"]');
await look([2500, -2100, 1450], [2600, 0, 462]); await shot("ziehen");
r.check("Strecke rastet waagrecht ein", (await text("#au-live")) === "1,24 m", await text("#au-live"));
await p.click("#au-jump"); await p.click('[data-jump="hoch"]');
r.check("Wandsprung setzt den Punkt gleich mit", at(await last(), 2600, 0, 450), JSON.stringify(await last()));
await look([2500, -2300, 1450], [2640, 0, 2150]); await shot("hoch");
r.check("Hoch: nur senkrecht", near((await p.evaluate(() => Number(document.querySelector("#au-live").textContent.replace(",", ".").replace(" m", "")) * 1000)), 1700, 15), await text("#au-live"));
// Rückgängig nimmt genau einen Schritt zurück
const legs = (await survey()).runs[0].legs.length; await p.click("#au-main"); await p.click("#au-undo");
r.check("Rückgängig nimmt den Punkt zurück", (await survey()).runs[0].legs.length === legs);
await p.click("#au-hole"); await shot("durchbruch");
s = await survey(); r.check("Durchbruch 1 am Ende der Leitung", s.holes[0]?.n === 1 && near(s.holes[0].p.x, 2600) && near(s.holes[0].p.y, 0) && near(s.holes[0].p.z, 2150, 15), JSON.stringify(s.holes[0]));
// Raum 1, Leitung kommt innen aus der Wand; innen etwas daneben gezielt (Kamera ungenau)
const z1 = s.holes[0].p.z;
await p.click("#au-next-room"); await look([2400, 2500, 1500], [2200, 1500, 0]); await look([2400, 2500, 1500], [2620, 300, z1 + 10]); await shot("raum1-verbinden");
await p.click("#au-main"); await p.waitForSelector("#au-connect"); await shot("raum1-wanddicke");
r.check("Wanddicke gemessen vorgeschlagen", (await p.inputValue("#au-thick")) === "30", await p.inputValue("#au-thick"));
await p.click("#au-connect");
r.check("innen geht es genau hinter dem Durchbruch weiter", at(await last(), 2600, 300, z1), JSON.stringify(await last()));
r.check("Raum steht oben", (await text(".au-place")) === "Raum 1");
// die Kamera-Welt ist um (−20, 0, −10) nachgerückt: Zielpunkte im Haus entsprechend
const L1 = [2400, 2400, 1500], w = (x, y, z) => [x + 20, y, z + 10];
await look(L1, w(1500, 300, z1)); await shot("raum1-leitung"); await p.click("#au-device"); await shot("geraet");
await p.click('[data-device="wandgeraet"]');
s = await survey(); r.check("Wandgerät am Leitungsende", s.devices[1]?.kind === "wandgeraet" && at(s.devices[1].p, 1500, 300, z1), JSON.stringify(s.devices[1]?.p));
await shot("fortfuehren"); await p.click("#au-continue");
r.check("Leitung fortführen beginnt am Gerät", (await phase()) === "draw" && at(await last(), 1500, 300, z1));
// Raumecke mit falsch geschätztem Winkel (60° statt 90°): die Leitung legt sich an die gesehene Wand
await look([2600, 2300, 1500], w(4000, 300, z1)); await p.click("#au-jump"); await p.click('[data-angle="60"]'); await p.click('[data-jump="links"]');
await look([2600, 2300, 1500], w(4000, 1800, z1)); await p.waitForFunction(() => /Wand erkannt/.test(document.querySelector("#au-cross-tag").textContent)).catch(() => {}); await look([2600, 2300, 1500], w(4000, 1800, z1)); await shot("wand-erkannt");
r.check("neue Wand wird erkannt", (await text("#au-cross-tag")) === "Wand erkannt" && near(parseFloat((await text("#au-live")).replace(",", ".")) * 1000, 1500, 15), `${await text("#au-cross-tag")} ${await text("#au-live")}`);
await p.click("#au-main"); r.check("Leitung liegt trotz falschem Winkel genau an der Wand", at(await last(), 4000, 1800, z1, 6), JSON.stringify(await last()));
await p.click("#au-undo"); await p.click("#au-undo");
r.check("Rückgängig nimmt den Sprung ganz zurück", at(await last(), 1500, 300, z1), JSON.stringify(await last()));
// zurück: vom Außengerät eine zweite Leitung? Hier: weiter um die Raumecke und durch die Innenwand
await look([1800, 2300, 1500], w(0, 300, z1)); await p.click("#au-jump");
const corner = await p.locator(".au-pad-b small").allTextContents(); r.check("Innenecke erkannt", corner.includes("Innenecke") && corner.includes("Außenecke"), corner.join("|"));
await p.click("#au-to-ceil").catch(() => {}); await p.click("#au-undo");
await p.click("#au-more"); await shot("weiter-ab"); await p.click('[data-spot^="Außengerät"], [data-spot^="AG"]').catch((e) => errors.push(e.message));
// zweite Leitung ab Außengerät: an der Hauswand nach rechts in Raum 2
await look([4000, -3600, 1450], w(1360, 0, 450)); await p.click("#au-jump"); await p.click('[data-jump="rechts"]');
await look([4300, -3300, 1450], w(6400, 0, 450)); await p.click("#au-jump"); await p.click('[data-jump="hoch"]');
await look([5600, -3300, 1450], w(6400, 0, 2200)); await shot("zweite-leitung"); await p.click("#au-hole");
await p.fill("#au-room", "Büro"); await p.click("#au-next-room");
await look([5900, 2300, 1500], [5900, 1500, 0]); await look([5900, 2300, 1500], w(6400, 300, 2200)); await p.click("#au-main"); await p.fill("#au-thick", "31"); await p.click("#au-connect");
s = await survey(); r.check("eingetippte Wanddicke zählt", s.holes[1]?.thickness === 310 && s.rooms.some((x) => x.name === "Büro"), JSON.stringify(s.holes[1]));
await p.click("#au-jump"); await p.click('[data-jump="rechts"]');
await look([5900, 2300, 1500], w(5400, 310, 2200)); await shot("buero"); await p.click("#au-device"); await p.click('[data-device="wandgeraet"]');
// Maß eintippen: berichtigt und rückt den Rest mit
await p.click("#au-continue"); await p.click("#au-undo"); await p.click("#au-more").catch(() => {});
await p.evaluate(() => document.querySelector("#au-measure").click()); await p.waitForSelector(".au-list input"); await shot("mass-eintippen");
const before = await survey(), id = `#au-l-${before.runs[0].id}-1`;
await p.evaluate(([q]) => { const i = document.querySelector(q); i.value = "1,30"; i.dispatchEvent(new Event("change", { bubbles: true })); }, [id]);
s = await survey(); r.check("eingetipptes Maß: Durchbruch 1 rückt mit", near(s.holes[0].p.x - before.holes[0].p.x, 60, 2), `${before.holes[0].p.x} → ${s.holes[0].p.x}`);
await p.click("#au-len-close"); await p.click("#au-done"); await shot("fertig");
const sum = await text("#au-sum-len"); r.check("Zusammenfassung mit Länge", /m$/.test(sum), sum);
await p.click("#au-end-plan"); await p.waitForFunction(() => !document.querySelector("#aufmass")); await p.waitForTimeout(500); await shot("plan-2d");
const plan = await p.evaluate(() => { const e = window.__plan.editor, g = e.page; return { name: g.name, levels: g.levels?.length, pipes: g.elements.filter((x) => x.type === "pipe").map((x) => x.medium ?? x.kind), dev: g.elements.filter((x) => x.type === "device").map((x) => x.label), man: e.project.bom.manual.map((m) => `${m.qty} ${m.text}`), bom: window.__plan.computeBom(e.project).slice(0, 30) }; });
r.check("Plan hat drei Geräte, Ebenen und Durchbrüche", plan.name === "Aufmaß 1" && plan.dev.length === 3 && plan.levels >= 2 && plan.man.includes("2 Wanddurchbruch"), JSON.stringify(plan).slice(0, 700));
console.log(JSON.stringify(plan.bom).slice(0, 1500));
await p.evaluate(() => document.querySelector("#pl-3d-open").click()); await p.waitForTimeout(2500); await shot("plan-3d");
await p.keyboard.press("Escape"); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
await p.evaluate(() => document.querySelector("#pl-bom-open").click()); await p.waitForTimeout(500); await shot("stueckliste");
await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
await p.evaluate(() => document.querySelector("#pl-sales-open").click()); await p.waitForTimeout(700); await shot("angebot");
await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
r.check("Stückliste zählt den gemessenen Weg", near(plan.bom.find((b) => b.key.includes("saug")).qty * 1000, Number(sum.replace(",", ".").replace(" m", "")) * 1000, 30) && near(Number(sum.replace(",", ".").replace(" m", "")), 13.02, 0.03), sum);
await p.evaluate(() => window.__plan.editor.undo()); r.check("Rückgängig nimmt das ganze Aufmaß heraus", await p.evaluate(() => window.__plan.editor.page.name !== "Aufmaß 1"));
// Einfaches Messen (kein AR, z. B. iPhone): Neigung und Drehung des Handys, fester Standort
await ctx.grantPermissions(["camera", "accelerometer", "gyroscope", "magnetometer"]); const q = await ctx.newPage(); q.setDefaultTimeout(8000); q.on("pageerror", (e) => errors.push(e.message));
await q.addInitScript(() => localStorage.removeItem("aufmass.sim"));
await q.goto(new URL("planung.html?mobil", BASE).href); await q.waitForTimeout(500);
await q.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.querySelector("#pl-camera").click(); });
await q.waitForSelector("#au-go:not([disabled])"); await q.click("#au-go");
r.check("ohne AR: Höhe des Handys wird verlangt", (await q.isVisible("#au-eye")) && /Bitte eintragen/.test(await q.textContent("#au-mode")));
await q.keyboard.press("Escape").catch(() => {}); await q.evaluate(() => { document.querySelector(".m-pk-cancel")?.click(); document.querySelector("#au-eye").value = "150"; });
if (SHOT) { await q.waitForTimeout(400); await q.screenshot({ path: `${SHOT}/131-30-einfach-start.png` }); }
await q.click("#au-go"); await q.waitForFunction(() => window.__aufmass.phase === "start");
const tilt = (alpha, beta) => q.evaluate(async ([alpha, beta]) => { window.dispatchEvent(new DeviceOrientationEvent("deviceorientation", { alpha, beta, gamma: 0 })); for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame); }, [alpha, beta]);
await tilt(0, 45); await q.click("#au-main"); await tilt(90, 45);
r.check("ohne AR: 1,5 m vor und 1,5 m neben mir = 2,12 m", (await q.textContent("#au-live")) === "≈ 2,12 m", await q.textContent("#au-live"));
if (SHOT) await q.screenshot({ path: `${SHOT}/131-31-einfach.png` });
await q.click("#au-main"); await q.click("#au-along-ok");
r.check("ohne AR: Markierungen sichtbar, solange der Standort gleich bleibt", (await q.locator(".au-tag").count()) > 0);
await tilt(100, 50); await q.click("#au-hole"); await q.click("#au-next-room"); await tilt(20, 45);
r.check("ohne AR: im nächsten Raum keine Markierung an falscher Stelle", (await q.evaluate(() => window.__aufmass.phase)) === "find" && (await q.locator(".au-tag").count()) === 0);
await q.click("#au-close"); await q.click(".au-sheet .primary");
await q.evaluate(() => document.querySelector("#pl-camera").click()); await q.waitForSelector("#au-resume");
r.check("angefangenes Aufmaß lässt sich fortsetzen", await q.isVisible("#au-resume"));
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close();
process.exit(r.finish());
