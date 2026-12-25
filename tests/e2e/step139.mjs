// Schritt 139: Einzeln oder gemeinsam messen. Handy legt beim Bereich den Raum an und gibt den Link weiter; Büro (PC) sieht live in 3D zu und zeichnet danach mit; Kunde (Handy) nur ansehen. Build mit VITE_AUFMASS_SIM=1, Raum-Server auf 8787.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const M = { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 2 : 1 }, PC = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: SHOT ? 1.5 : 1 };
async function open(opts, url, name) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript((n) => { localStorage.setItem("aufmass.sim", "1"), (localStorage.getItem("bkbcadx.aufmass.weg") || localStorage.setItem("bkbcadx.aufmass.weg", "hoehe")); localStorage.setItem("bkbcadx.aufmass.tilt", "0"); if (n) localStorage.setItem("bkbcadx.live.name", n); }, name);
  const p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  await p.goto(new URL(url, BASE).href); await p.waitForFunction(() => window.__plan?.live); await p.waitForTimeout(300); return p;
}
let n = 0; const shot = async (p, name) => { if (SHOT) { await p.waitForTimeout(700); await p.screenshot({ path: `${SHOT}/139-${String(++n).padStart(2, "0")}-${name}.png` }); } };
const until = (p, f, a) => p.waitForFunction(f, a).then(() => true, () => false);
const to = (l) => { const u = new URL(l); return `planung.html${u.search}${u.hash}`; };
// Handy: Umschalter, erst einzeln
const h = await open(M, "planung.html?mobil", "");
await h.click("#pl-start-camera"); await h.waitForSelector(".au-whos");
r.check("Einzeln ist voreingestellt", (await h.getAttribute('[data-who="einzeln"]', "aria-pressed")) === "true" && !(await h.locator(".au-shared").count())); await shot(h, "einzeln");
await h.click('[data-trade="klima"]'); r.check("Einzeln: kein Raum, gleich weiter", (await h.isVisible("#au-go")) && !(await h.evaluate(() => !!window.__plan.live.session))); await h.click("#au-area");
// gemeinsam
const c0 = await h.evaluate(() => getComputedStyle(document.querySelector(".au-root")).backgroundColor);
await h.click('[data-who="gemeinsam"]'); await h.waitForTimeout(400); const c1 = await h.evaluate(() => getComputedStyle(document.querySelector(".au-root")).backgroundColor);
r.check("Gemeinsam färbt die Oberfläche grünlich", c0 !== c1 && (([a, b, c]) => b > a && b > c)(c1.match(/\d+/g).map(Number)), `${c0} → ${c1}`);
r.check("vorher steht da, wo der Raum liegt", /verschlüsselt/.test(await h.textContent("#au-share-note")) && /Betreiber/.test(await h.textContent("#au-share-note")));
r.check("ohne Antippen des Bereichs entsteht kein Raum", !(await h.evaluate(() => !!window.__plan.live.session)));
await h.fill("#au-name", "Marcel"); await shot(h, "gemeinsam");
await h.click('[data-trade="klima"]'); await h.waitForSelector("#au-people");
const links = await h.evaluate(() => ["together-link-edit", "together-link-view"].map((i) => document.getElementById(i).value));
r.check("Raum ist offen, zwei Links", links.every((l) => /#/.test(l)) && links[0] !== links[1]); r.check("Raum heißt Klima", await until(h, () => /^Klima /.test(window.__plan.editor.project.meta.name)));
r.check("alles passt in die Breite", await h.evaluate(() => [...document.querySelectorAll(".au-start *")].every((e) => e.getBoundingClientRect().right <= innerWidth + 1))); await shot(h, "link");
// Büro nimmt an: 3D, bevor gemessen wird
const pc = await open(PC, to(links[0]), "Büro"); await pc.waitForSelector("#live-join[open]"); r.check("Einladung: 3D oder normaler Plan", (await pc.locator(".live-view").count()) === 2); await shot(pc, "einladung-pc");
await pc.click('[data-view="3d"]'); r.check("noch nichts gemessen: Hinweis, 3D kommt von selbst", await until(pc, () => /sobald gemessen/.test(document.querySelector("#pl-watch")?.textContent ?? "") && !document.querySelector("#pl-watch").hidden)); await shot(pc, "wartet");
r.check("Handy sieht, dass jemand da ist", await until(h, () => /2 von/.test(document.querySelector("#au-people").textContent))); await shot(h, "jemand-da");
const h2 = await open(M, to(links[1]), "Kunde"); await h2.waitForSelector("#live-join[open]"); await shot(h2, "einladung-handy"); await h2.click('[data-view="3d"]');
// Raum aufnehmen
await h.click("#au-room-go"); r.check("Messen zeigt „Gemeinsam“", await h.isVisible("#au-together")); // Handyhöhe wirklich mit dem Finger: Das Drehrad muss vor der Kamera-Seite liegen
await h.tap("#au-eye"); await h.waitForSelector(".m-picker-wrap.is-open"); await h.waitForTimeout(400); await shot(h, "handyhoehe"); r.check("Handyhöhe: Drehrad liegt vorn", await h.evaluate(() => { const b = document.querySelector(".m-pk-ok").getBoundingClientRect(); return !!document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest(".m-pk-ok"); }));
await h.tap(".m-pk-kb"); await h.fill("#au-eye", "140"); await h.evaluate(() => document.activeElement.blur()); await h.waitForTimeout(500); await h.tap("#au-eye"); await h.waitForSelector(".m-picker-wrap.is-open"); await h.waitForTimeout(400); await h.locator(".m-pk-step", { hasText: "+10" }).tap(); await h.waitForTimeout(900); await h.tap(".m-pk-ok"); r.check("Handyhöhe: getippt und gedreht übernommen", /^150/.test(await h.inputValue("#au-eye")), await h.inputValue("#au-eye")); await h.waitForSelector(".m-picker-wrap", { state: "detached" }); await shot(h, "weiter"); await h.click('[data-way="grob"]'); await h.click("#au-go"); await h.waitForFunction(() => window.__aufmass.phase === "room");
const E = [1900, 1900, 1500], look = (at, from = E) => h.evaluate(async ([a, b]) => { const v = ([x, y, z]) => ({ x, y, z }); window.__sim.look(v(a), v(b)); for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); }, [from, at]);
await look([30, 3750, 0]); await h.click("#au-main"); await look([3950, 3790, 0]); await h.waitForTimeout(300); await h.click("#au-main");
const is3d = () => { const v = window.__plan.view3d.info(); return v.open && !v.busy && v.walls >= 1; };
r.check("Büro: 3D öffnet sich von selbst", await until(pc, is3d)); r.check("Kunde: 3D öffnet sich von selbst", await until(h2, is3d)); await shot(h, "messen"); await shot(pc, "pc-3d");
await look([3980, 340, 0]); await h.click("#au-main"); r.check("wächst weiter mit", await until(pc, () => window.__plan.view3d.info().walls >= 2)); await shot(h2, "kunde-3d");
// Büro geht in den normalen Plan und arbeitet mit, während weiter gemessen wird
await pc.click("#pl-3d-close"); r.check("Büro ist im normalen Plan", !(await pc.evaluate(() => window.__plan.view3d.info().open)) && (await pc.isVisible('[data-ptool="pipe"]')));
await pc.evaluate(() => window.__plan.editor.commit("Hinweis", (p) => p.pages.find((g) => g.id === p.activePageId).elements.push({ id: "n-buero", type: "note", tip: { x: 1000, y: 1000 }, at: { x: 1600, y: 1600 }, text: "Hier Steckdose", color: "#ff0000" })));
await pc.evaluate(() => { const e = window.__plan.editor, g = e.page; e.commit("Ebene", (p) => { const q = p.pages.find((x) => x.id === g.id); q.levels = [...(q.levels ?? []), { id: "lv-buero", name: "Büro-Ebene", height: 2750, color: "#8844aa" }]; }); });
const has = () => { const g = window.__plan.editor.project.pages.find((x) => x.survey); return !!g && g.elements.some((e) => e.id === "n-buero") && (g.levels ?? []).some((l) => l.id === "lv-buero"); };
r.check("Hinweis und Ebene vom Büro kommen beim Handy an, mitten im Messen", await until(h, has));
await h.click("#au-peek"); await h.click("#au-peek-plan"); await h.waitForTimeout(500); await h.click("#pl-survey-more"); await h.waitForTimeout(300);
r.check("Zwischenblick im Raum: danach weiter, Büro-Sachen noch da, kein zweites Blatt", (await h.evaluate(() => window.__aufmass.phase)) === "room" && (await h.evaluate(has)) && (await pc.evaluate(() => window.__plan.editor.project.pages.filter((g) => g.survey).length)) === 1);
await look([20, 340, 0]); await h.click("#au-main"); await h.click("#au-room-close"); await look([30, 3790, 2500]); await h.waitForTimeout(400); await h.click("#au-main"); await h.click("#au-room-close"); await h.click("#au-true-skip"); await h.waitForSelector("#au-room-done");
await h.click("#au-room-done"); await h.waitForTimeout(600); r.check("Weitermessen löscht nichts vom Büro", (await h.evaluate(has)) && (await pc.evaluate(has)));
await h.evaluate(() => [...document.querySelectorAll(".au-sheet button")].find((b) => /Plan ansehen/.test(b.textContent))?.click()); await h.waitForTimeout(900);
const flat = (p) => p.evaluate(() => JSON.stringify(window.__plan.editor.project.pages.find((x) => x.survey)?.elements.map((e) => e.id).sort()));
r.check("am Ende überall derselbe Stand", (await flat(h)) === (await flat(pc)) && (await flat(h)) === (await flat(h2)) && (await h.evaluate(has)), `${(await flat(h))?.length} ${(await flat(pc))?.length} ${(await flat(h2))?.length}`); await shot(pc, "pc-plan");
r.check("Kunde darf nur ansehen", await h2.evaluate(() => window.__plan.live.readOnly));
// im Raum noch einmal messen, dann einzeln
await h.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.querySelector("#pl-camera").click(); }); await h.waitForSelector(".au-whos");
r.check("im Raum ist Gemeinsam schon gewählt", (await h.getAttribute('[data-who="gemeinsam"]', "aria-pressed")) === "true"); await h.click('[data-who="einzeln"]'); await h.click('[data-trade="klima"]');
r.check("Einzeln verlässt den Raum, eigener Plan ist unverändert", (await until(h, () => !window.__plan.live.session)) && (await h.evaluate(() => window.__plan.editor.project.pages.every((g) => !g.elements.length) && !window.__plan.editor.project.meta.name)));
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
