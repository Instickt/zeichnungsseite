// Schritt 134: Baugruppe – einem Raum beitreten, während die eigene gespeicherte Baugruppe noch lädt (langsames Handy).
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
import { assemble, idle } from "./asmHelpers.mjs";
const r = reporter(), PAGE = new URL("baugruppe.html", BASE).href, errors = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const until = async (fn, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((x) => setTimeout(x, 100)); } return false; };
async function person(opts, name) {
  const ctx = await browser.newContext(opts); await ctx.addInitScript((n) => { if (location.protocol !== "about:") localStorage.setItem("bkbcadx.live.name", n); }, name);
  const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on("pageerror", (e) => errors.push(`${name}: ${e.message}`)); p.on("dialog", (d) => d.accept());
  await p.goto(PAGE); await p.waitForFunction(() => window.__asm?.live); await p.evaluate(() => window.__asm.loadDemo()); await p.waitForFunction(() => window.__asm.viewer.parts.size === 3, null, { timeout: 60000 }); return p;
}
const names = (p) => p.evaluate(() => window.__asm.doc.parts.map((x) => x.name));
const [A, B] = await Promise.all([person({ viewport: { width: 1280, height: 800 } }, "PC"), person({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true }, "Handy")]);
await Promise.all([A.evaluate(() => window.__asm.insertStd({ kind: "ISO4762", size: "M6", length: 20 })), assemble(B).then(() => B.waitForTimeout(700))]);
await A.click("#asm-live"); await A.click("#live-create"); await A.waitForSelector("#live-link-edit"); const link = await A.inputValue("#live-link-edit"); await A.click("#live-dlg button[value=cancel]");

// Handy: CAD-Kern lädt langsam, die eigene Baugruppe mit Abhängigkeiten ist schon da, aber noch ohne Körper
await B.context().route(/\.wasm/, async (x) => { await new Promise((f) => setTimeout(f, 3500)); await x.continue().catch(() => {}); });
await B.goto("about:blank"); await B.goto(link.replace(".html#", ".html?mobil#")); await B.waitForFunction(() => window.__asm?.doc.parts.length === 3 && window.__asm.busy);
r.check("eigene Baugruppe lädt noch", (await B.evaluate(() => window.__asm.viewer.parts.size)) === 0);
await B.click("#live-join-go"); await B.waitForFunction(() => window.__asm.live?.session);
r.check("Beitreten während des Ladens: keine Fehlermeldung", !errors.length, errors.join(" | "));
r.check("alle vier Teile aus dem Raum werden gezeigt", await until(() => B.evaluate(() => window.__asm.doc.parts.length === 4 && window.__asm.viewer.parts.size === 4)), JSON.stringify(await names(B)));
await B.waitForTimeout(1500);
r.check("im Raum fehlt danach kein Teil", (await names(A)).length === 4 && (await names(B)).length === 4, JSON.stringify(await names(A)));
// Raum verlassen: die eigene Baugruppe kommt vollständig zurück, dann auch nach dem Neuladen
await B.evaluate(() => document.querySelector("#live-leave").click());
r.check("nach dem Verlassen: eigene Baugruppe vollständig gezeigt", await until(() => B.evaluate(() => !window.__asm.live.session && window.__asm.doc.parts.length === 3 && window.__asm.viewer.parts.size === 3 && window.__asm.doc.constraints.length === 6)), JSON.stringify(await names(B)));
await B.goto("about:blank"); await B.goto(`${PAGE}?mobil`); await B.waitForFunction(() => window.__asm?.doc.parts.length === 3 && window.__asm.viewer.parts.size === 3, null, { timeout: 30000 }).catch(() => {}); await idle(B);
r.check("eigene Baugruppe mit Abhängigkeiten bleibt erhalten", await B.evaluate(() => window.__asm.doc.parts.length === 3 && window.__asm.doc.constraints.length === 6), JSON.stringify(await names(B)));
r.check("keine Skriptfehler", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
