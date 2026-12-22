// Schritt 119: Einen Ast der Mindmap für Gäste freigeben: Gast sieht nur diesen Ast, legt eigene Punkte an und löscht nur
// eigene; seine Beiträge stehen mit Namen in der Haupt-Mindmap; höchstens 3 Gäste; Freigabe beenden.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), PAGE = new URL("struktur.html", BASE).href, errors = [], SHOT = process.env.SHOT_DIR;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const until = async (fn, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((x) => setTimeout(x, 100)); } return false; };
const PC_OPT = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }, M_OPT = { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
async function person(opts, name, url) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript((n) => { localStorage.setItem("bkbcadx.live.name", n); }, name);
  const page = await ctx.newPage(); page.setDefaultTimeout(6000);
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("dialog", (d) => d.accept());
  await page.goto(url); await page.waitForFunction(() => window.__sm);
  return page;
}
const join = async (opts, name, url) => { const p = await person(opts, name, url); await p.click("#live-join-go"); return p; };
const shot = async (p, n) => { if (SHOT) { await p.waitForTimeout(700); await p.screenshot({ path: `${SHOT}/119-${n}.png` }); } };
const texts = (p) => p.evaluate(() => { const o = []; const w = (t) => { o.push(t.text); t.children.forEach(w); }; w(window.__sm.doc.root); return o; });
const has = (p, t, ms) => until(async () => (await texts(p)).includes(t), ms);
const gone = (p, t, ms) => until(async () => !(await texts(p)).includes(t), ms);
const pick = (p, t) => p.evaluate((x) => window.__sm.select(window.__sm.findText(x)), t);
async function add(p, parent, text) { await pick(p, parent); await p.click("#sm-f-child"); await p.waitForSelector("#sm-edit"); await p.fill("#sm-edit", text); await p.keyboard.press("Enter"); }
const toast = (p) => p.textContent("#toast");
const T = (id, children = []) => ({ id, text: id, children });
const DOC = JSON.stringify({ app: "bkbcadx-struktur", version: 1, title: "Umbau Büro", view: "mindmap", root: T("Umbau Büro", [T("Kosten", [T("Angebot intern")]), T("Farben", [T("Wände"), T("Boden")]), T("Termine")]) });

const PC = await person(PC_OPT, "Marcel", PAGE);
await PC.evaluate((j) => { document.querySelector("#sm-new-dialog")?.close(); window.__sm.load(j); }, DOC);
await pick(PC, "Farben");
r.check("Knopf „Für Gast freigeben“ am markierten Ast", await PC.isVisible("#sm-f-guest"));
await PC.click("#sm-f-guest");
r.check("Dialog erklärt: Mindmap wird als Raum angelegt", await PC.isVisible("#sm-guest-room"));
await PC.click("#sm-guest-go"); await PC.waitForSelector("#sm-guest-link");
const link = await PC.inputValue("#sm-guest-link");
r.check("Gast-Link erzeugt, Haupt-Raum läuft", /#live=/.test(link) && await PC.evaluate(() => !!window.__sm.live) && !link.includes(await PC.evaluate(() => window.__sm.live.saved.link.room)));
await shot(PC, "pc-dialog");
await PC.click("#sm-guest-dialog button[value=cancel]");
r.check("Ast ist als „Für Gast offen“ markiert", await until(async () => await PC.locator(".sm-shared").count() === 1));
const editLink = await PC.evaluate(() => window.__sm.live.saved.links.edit);
r.check("Zugangs-Codes vom Gast-Raum stehen nicht im Haupt-Raum", !(await PC.evaluate(() => JSON.stringify([...window.__sm.live.entries()]))).includes(link.split(".").pop()));

const wsText = []; // was am Gerät des Gasts ankommt, entschlüsselt = sein ganzer Raum-Stand
const G = await join(M_OPT, "Anna", link.replace("struktur.html#", "struktur.html?mobil#"));
r.check("Gast (Handy) sieht den Ast", await has(G, "Wände"));
wsText.push(await G.evaluate(() => JSON.stringify(window.__sm.live.saved) + JSON.stringify([...window.__sm.live.entries()])));
r.check("Gast sieht nur diesen Ast, nichts vom Rest", JSON.stringify((await texts(G)).sort()) === JSON.stringify(["Boden", "Farben", "Wände"]) && !/Kosten|Angebot|Termine|Umbau/.test(wsText[0]));
await add(G, "Wände", "Lieber hellblau");
r.check("Punkt vom Gast steht in der Haupt-Mindmap", await has(PC, "Lieber hellblau"));
r.check("… mit seinem Namen", await until(async () => (await PC.locator(".sm-by-guest").allTextContents()).includes("Gast: Anna")));
await pick(G, "Boden");
r.check("Gast: bei fremdem Punkt kein Löschen-Knopf", await G.isVisible("#sm-f-child") && !(await G.locator("#sm-f-del").count()));
await G.evaluate(() => document.getElementById("sm-delete").click()); await G.keyboard.press("Delete");
await G.waitForTimeout(700);
r.check("Gast kann Fremdes nicht löschen", (await texts(G)).includes("Boden") && (await texts(PC)).includes("Boden") && /eigenen Punkte/.test(await toast(G)));
await G.locator('.sm-node[data-id="Boden"]').dblclick().catch(() => {});
r.check("Gast kann fremden Text nicht ändern", !(await G.locator("#sm-edit").count()));
await shot(G, "handy-gast"); await pick(PC, "Lieber hellblau"); await shot(PC, "pc-haupt");
await add(PC, "Lieber hellblau", "Gute Idee");
r.check("Antwort vom Besitzer kommt beim Gast an", await has(G, "Gute Idee"));
await add(PC, "Kosten", "Neues Geheimnis"); await PC.waitForTimeout(800);
r.check("Neues außerhalb des Asts bleibt dem Gast verborgen", !(await G.evaluate(() => JSON.stringify([...window.__sm.live.entries()]))).includes("Geheimnis"));
await add(G, "Farben", "Doch nicht"); await has(PC, "Doch nicht");
await pick(G, "Doch nicht"); await G.click("#sm-f-del");
r.check("Gast löscht eigenen Punkt → in der Haupt-Mindmap weg", await gone(PC, "Doch nicht") && await gone(G, "Doch nicht"));
await G.evaluate(() => window.__sm.undo());
r.check("Rückgängig beim Gast holt den eigenen Punkt zurück", await has(PC, "Doch nicht"));

// ein Mitarbeiter im Haupt-Raum
const K = await join(PC_OPT, "Kollege", editLink);
r.check("Mitarbeiter sieht Gast-Beiträge, kann aber nicht freigeben", await has(K, "Lieber hellblau") && !(await K.isVisible("#sm-guest")));
await add(K, "Farben", "Decke");
r.check("Änderung vom Mitarbeiter kommt beim Gast an", await has(G, "Decke"));

// Gäste in der Liste „Im Raum“
const guestsIn = (p) => p.evaluate(() => [...document.querySelectorAll("#live-people-panel [data-guest]")].map((x) => x.textContent));
r.check("Besitzer sieht den Gast in „Im Raum“, mit Ast", await until(async () => /Anna.*Gast in „Farben“/.test((await guestsIn(PC)).join())));
r.check("… und in der Anzahl", /^2 von 3 \+ 1 Gast$/.test((await PC.textContent("#live-count")).trim()));
r.check("Mitarbeiter sieht den Gast auch", await until(async () => /Anna/.test((await guestsIn(K)).join())));
const V = await join(M_OPT, "Vera", (await PC.evaluate(() => window.__sm.live.saved.links.view)).replace("struktur.html#", "struktur.html?mobil#"));
r.check("wer nur ansehen darf (Handy), sieht den Gast und seine Beiträge auch", await has(V, "Lieber hellblau") && await until(async () => (await guestsIn(V)).length === 1));
await V.evaluate(() => document.getElementById("live-people-btn").click()); await shot(V, "handy-liste"); await shot(PC, "pc-liste");
await V.close();
r.check("Gast sieht die Mitlesenden nicht als Personen", await until(async () => G.evaluate(() => window.__sm.live.people.length === 1)));

// höchstens 3 Gäste, auch über zwei Äste
const G2 = await join(PC_OPT, "Ben", link), g2ok = await has(G2, "Wände");
await pick(G2, "Lieber hellblau"); r.check("zweiter Gast: Punkte vom ersten sind für ihn fremd", g2ok && !(await G2.locator("#sm-f-del").count()));
await shot(G2, "pc-gast");
await pick(PC, "Termine"); await PC.click("#sm-guest"); await PC.click("#sm-guest-go"); await PC.waitForSelector("#sm-guest-link");
const link2 = await PC.inputValue("#sm-guest-link"); await PC.click("#sm-guest-dialog button[value=cancel]");
const G3 = await join(PC_OPT, "Cem", link2), g3ok = await until(async () => (await texts(G3))[0] === "Termine"); await PC.waitForTimeout(500);
const G4 = await join(PC_OPT, "Dora", link);
r.check("drei Gäste passen, der vierte bekommt „schon genug Gäste“", g3ok && await until(async () => /genug Gäste/.test(await toast(G4))));
r.check("Gäste zählen nicht zu den Plätzen im Haupt-Raum", await PC.evaluate(() => window.__sm.live.peers.length) === 2);

// Besitzer weg: Beitrag wird nachgeholt
const mainUrl = PC.url();
await PC.goto(new URL("index.html", BASE).href); await add(G, "Farben", "Fensterrahmen"); await G.waitForTimeout(500);
r.check("Besitzer weg: Beitrag kommt trotzdem beim Mitarbeiter an", await has(K, "Fensterrahmen", 9000));
r.check("… mit dem Namen vom Gast", await until(async () => (await K.locator(".sm-by-guest").allTextContents()).includes("Gast: Anna")));
r.check("Mitarbeiter sieht die Gäste auch ohne Besitzer", await until(async () => (await guestsIn(K)).length === 3));
await pick(G, "Fensterrahmen"); await G.click("#sm-f-del");
r.check("Besitzer weg: Gast löscht eigenen Punkt → beim Mitarbeiter weg", await gone(K, "Fensterrahmen"));
await K.goto(new URL("index.html", BASE).href); await add(G, "Farben", "Türgriffe"); await G.waitForTimeout(500);
await PC.goto(mainUrl); await PC.waitForFunction(() => window.__sm?.live);
r.check("niemand da: Beitrag kommt beim nächsten Öffnen dazu", await has(PC, "Türgriffe", 9000));
// Freigabe aus der ersten Fassung (ohne Ansehen-Code): wird nachgeholt, der Gast bleibt drin
await PC.goto(new URL("index.html", BASE).href);
await PC.evaluate(() => { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!k.startsWith("bkbcadx.live.guests.")) continue; const s = JSON.parse(localStorage.getItem(k)); for (const x of Object.values(s)) delete x.view; localStorage.setItem(k, JSON.stringify(s)); } });
await PC.goto(mainUrl); await PC.waitForFunction(() => window.__sm?.live);
await K.goto(editLink); await K.waitForFunction(() => window.__sm?.live);
r.check("alte Freigabe: Gäste bleiben drin und erscheinen beim Mitarbeiter", await until(async () => (await guestsIn(K)).length === 3, 12000) && await G.evaluate(() => !!window.__sm.live));

await pick(PC, "Farben"); await until(() => PC.isVisible("#sm-f-guest")); await PC.click("#sm-f-guest");
await until(async () => /Anna/.test(await PC.textContent("#sm-guest-who")));
r.check("Dialog zeigt, wer gerade da ist", /Anna/.test(await PC.textContent("#sm-guest-who")));
await PC.click("#sm-guest-end");
r.check("Freigabe beendet: Gast ist draußen", await until(async () => G.evaluate(() => !window.__sm.live)));
r.check("… Beiträge bleiben, Markierung ist weg", (await texts(PC)).includes("Lieber hellblau") && await until(async () => await PC.locator(".sm-shared").count() === 1));
// Haupt-Raum löschen beendet auch die übrigen Gast-Links
await PC.evaluate(() => window.__sm.live.client.closeRoom());
r.check("Haupt-Raum gelöscht: auch der andere Gast-Link endet", await until(async () => G3.evaluate(() => !window.__sm.live), 9000));
r.check("keine Fehler im Browser", !errors.length, errors.join(" | "));
await browser.close();
process.exit(r.finish());
