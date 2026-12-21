// Schritt 112: Live-Raum bei schlechter Verbindung (Handy-Netz, Bildschirm aus). Löschen am Handy muss am PC ankommen,
// auch wenn die Verbindung unbemerkt tot ist, kurz weg war oder am PC gerade getippt wird – und umgekehrt.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), PAGE = new URL("struktur.html", BASE).href, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const until = async (fn, ms = 5000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((x) => setTimeout(x, 100)); } return false; };
/** net.dead: Verbindung sieht offen aus, es kommt aber nichts mehr durch; net.cut(): Verbindung bricht ab; net.block: kein neues Verbinden */
async function person(opts, name, url) {
  const ctx = await browser.newContext(opts), net = { dead: null, block: false, cut: () => {} };
  await ctx.addInitScript((n) => { localStorage.setItem("bkbcadx.live.name", n); }, name);
  let nr = 0;
  await ctx.routeWebSocket(/\/ws\?/, (ws) => {
    const me = ++nr;
    if (net.block) { ws.close(); return; }
    const srv = ws.connectToServer();
    net.nr = me; net.cut = () => { srv.close(); ws.close(); };
    ws.onMessage((m) => { if (net.dead !== me) srv.send(m); });
    srv.onMessage((m) => { if (net.dead !== me) ws.send(m); });
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("dialog", (d) => d.accept());
  await page.goto(url); await page.waitForFunction(() => window.__sm);
  return { page, net };
}
const texts = (p) => p.page.evaluate(() => { const o = []; const w = (t) => { o.push(t.text); t.children.forEach(w); }; w(window.__sm.doc.root); return o; });
const online = (p) => p.page.evaluate(() => window.__sm.live?.online);
const T = (id, children = []) => ({ id, text: id, children });
const DOC = JSON.stringify({ app: "bkbcadx-struktur", version: 1, title: "Test", view: "mindmap", root: T("Test", [T("Ast-A", [T("A1"), T("A2")]), T("Ast-B", [T("B1")]), T("Ast-C"), T("Ast-D"), T("Ast-E"), T("Ast-F")]) });

const PC = await person({ viewport: { width: 1280, height: 800 } }, "Marcel", PAGE);
await PC.page.evaluate((j) => { document.querySelector("#sm-new-dialog")?.close(); window.__sm.load(j); }, DOC);
await PC.page.click("#sm-live"); await PC.page.click("#live-create"); await PC.page.waitForSelector("#live-link-edit");
const link = await PC.page.inputValue("#live-link-edit");
await PC.page.click("#live-dlg button[value=cancel]");
const H = await person({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true }, "Handy", link.replace("struktur.html#", "struktur.html?mobil#"));
await H.page.click("#live-join-go");
await until(async () => (await texts(H)).includes("Ast-F"));
/** Ast antippen und mit dem Knopf löschen */
async function del(p, name) {
  if (p === H) await p.page.locator(`.sm-node[data-id="${name}"]`).tap(); else await p.page.locator(`.sm-node[data-id="${name}"]`).click();
  await p.page.evaluate(() => document.getElementById("sm-delete").click());
}
const gone = (p, name, ms) => until(async () => !(await texts(p)).includes(name), ms);

await del(H, "Ast-A");
r.check("gute Verbindung: am Handy gelöscht → am PC weg (mit Unterästen)", await gone(PC, "Ast-A") && !(await texts(PC)).includes("A1"));

H.net.dead = H.net.nr;
await del(H, "Ast-B");
r.check("Handy-Verbindung unbemerkt tot: Löschen kommt trotzdem am PC an", await gone(PC, "Ast-B", 20000));
r.check("… und am Handy taucht der Ast nicht wieder auf", !(await texts(H)).includes("Ast-B"));

PC.net.dead = PC.net.nr;
await del(H, "Ast-C");
r.check("PC-Verbindung unbemerkt tot: Löschen kommt an", await gone(PC, "Ast-C", 25000));

H.net.block = true; H.net.cut();
await until(async () => !(await online(H)));
await del(H, "Ast-D");
await H.page.waitForTimeout(500);
H.net.block = false;
r.check("kurz ohne Verbindung (Netz weg, wieder da): Löschen kommt ohne Nachfrage an", await gone(PC, "Ast-D", 20000) && !(await H.page.isVisible("#live-preview")));

// am PC steht der Schreibzeiger im Textfeld rechts, während am Handy gelöscht wird
await PC.page.locator('.sm-node[data-id="Ast-F"]').click();
await PC.page.click("#sm-p-text");
await del(H, "Ast-E");
r.check("PC tippt gerade: Löschen vom Handy kommt an", await gone(PC, "Ast-E"));
await PC.page.keyboard.press("End"); await PC.page.keyboard.type(" neu");
r.check("PC tippt danach weiter: Text kommt am Handy an", await until(async () => (await texts(H)).includes("Ast-F neu")));
await until(async () => JSON.stringify(await texts(PC)) === JSON.stringify(await texts(H)));
r.check("beide Geräte zeigen am Ende dasselbe", JSON.stringify(await texts(PC)) === JSON.stringify(await texts(H)), `${(await texts(PC)).join()} | ${(await texts(H)).join()}`);
// Neuer Punkt am Handy: Text kommt schon beim Tippen am PC an, ohne Enter
await H.page.locator('.sm-node[data-id="Test"]').tap();
await H.page.locator("#sm-f-child").tap();
await H.page.locator("#sm-edit").pressSequentially("Pumpe prüfen", { delay: 40 });
r.check("Handy tippt neuen Punkt: schon ohne Enter am PC", await until(async () => (await texts(PC)).includes("Pumpe prüfen")) && await H.page.isVisible("#sm-edit"));
// am PC kommt gleichzeitig ein Punkt dazu – beide bleiben
await PC.page.evaluate(() => window.__sm.addChildTo(window.__sm.findText("Test"))); await PC.page.fill("#sm-edit", "Ventil"); await PC.page.keyboard.press("Enter");
await H.page.locator("#sm-edit").pressSequentially(" heute");
r.check("gleichzeitig am PC und am Handy: beide Punkte bei beiden", await until(async () => { const a = await texts(PC), b = await texts(H); return ["Ventil", "Pumpe prüfen heute"].every((x) => a.includes(x) && b.includes(x)); }));
// genau beim Neuverbinden getippt
H.net.cut(); await H.page.locator("#sm-edit").pressSequentially(" oder morgen früh", { delay: 90 });
r.check("Verbindung bricht beim Tippen ab: Text kommt vollständig an", await until(async () => (await texts(PC)).includes("Pumpe prüfen heute oder morgen früh"), 15000) && (await texts(H)).includes("Pumpe prüfen heute oder morgen früh"));
r.check("keine Skriptfehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(r.finish());
