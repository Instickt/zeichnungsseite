// Schritt 120: Baugruppe gemeinsam bearbeiten (Live-Raum) – PC, Handy und Zuschauer mit echtem Raum-Server.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";
const r = reporter(), PAGE = new URL("baugruppe.html", BASE).href, errors = [], SHOT = process.env.SHOT_DIR;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
process.on("uncaughtException", (e) => { r.check("Ablauf ohne Abbruch", false, String(e.message).split("\n").slice(0, 3).join(" ") + " " + (String(e.stack).match(/step120.mjs:\d+/)?.[0] ?? "")); process.exit(r.finish()); });
const DESK = { viewport: { width: 1280, height: 800 }, acceptDownloads: true }, PHONE = { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true };
const until = async (fn, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((x) => setTimeout(x, 100)); } return false; };
async function person(opts, name, url) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript((n) => { localStorage.setItem("bkbcadx.live.name", n); }, name);
  const page = await ctx.newPage(); page.setDefaultTimeout(9000);
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("dialog", (d) => d.accept());
  await page.goto(url); await page.waitForFunction(() => window.__asm?.live);
  return page;
}
const join = async (opts, name, url) => { const p = await person(opts, name, url); await p.click("#live-join-go"); return p; };
const shot = async (p, n) => { if (SHOT) { await p.waitForTimeout(900); await p.screenshot({ path: `${SHOT}/120-${n}.png` }); } };
const st = (p) => p.evaluate(() => ({ names: window.__asm.doc.parts.map((x) => x.name), shown: window.__asm.viewer.parts.size, cons: window.__asm.doc.constraints.length, x: Object.fromEntries(window.__asm.doc.parts.map((x) => [x.name, x.pose.p.map((n) => Math.round(n * 100) / 100)])) }));
const poses = async (p) => JSON.stringify((await st(p)).x);
const same = (a, b) => until(async () => await poses(a) === await poses(b));
const id = (p, n) => p.evaluate((n) => window.__asm.doc.parts.find((x) => x.name === n).id, n);
const move = async (p, n, v) => p.evaluate(([i, v]) => window.__asm.setPose(i, { p: v, q: [0, 0, 0, 1] }), [await id(p, n), v]);

const A = await person(DESK, "Marcel", PAGE);
await A.evaluate(() => window.__asm.loadDemo()); await until(async () => (await st(A)).shown === 3);
const N = (await st(A)).names;
r.check("PC: Knopf „Gemeinsam“ sichtbar", await A.isVisible("#asm-live"));
await A.click("#asm-live");
r.check("Fenster nennt die Baugruppe, nicht Mindmap oder Leitungsplan", /Baugruppe/.test(await A.textContent("#live-dlg")) && !/Mindmap|Leitungsplan/.test(await A.textContent("#live-dlg")));
await A.click("#live-create"); await A.waitForSelector("#live-link-edit");
const edit = await A.inputValue("#live-link-edit"), view = await A.inputValue("#live-link-view");
r.check("Links führen auf die Baugruppe", /baugruppe\.html#live=/.test(edit));
await A.click("#live-dlg button[value=cancel]");
r.check("im Raum: Teilnehmer links, Ansicht grün", await A.isVisible("#asm-tree #live-people-panel") && await A.evaluate(() => document.body.classList.contains("live-on")));

const B = await join(PHONE, "Kollege", edit.replace(".html#", ".html?mobil#"));
r.check("Handy: alle Teile kommen an, STEP-Dateien werden übertragen und gezeigt", await until(async () => { const s = await st(B); return s.names.length === 3 && s.shown === 3; }, 20000));
r.check("Lage ist auf beiden gleich", await same(A, B));
await shot(A, "pc"); await shot(B, "handy");
await move(B, N[1], [150, 20, 5]);
r.check("am Handy verschoben → am PC an derselben Stelle", await until(async () => (await st(A)).x[N[1]][0] === 150) && await same(A, B));
await B.evaluate((i) => window.__asm.recall(i), await id(B, N[1])); // echter Schritt mit Rückgängig
await until(async () => (await st(A)).x[N[1]][0] !== 150);
await move(A, N[2], [10, 90, 0]);
r.check("am PC verschoben → am Handy", await until(async () => (await st(B)).x[N[2]][1] === 90));
await B.evaluate(() => window.__asm.undo());
r.check("Rückgängig am Handy nimmt nur die eigene Änderung zurück", await until(async () => { const s = await st(A); return s.x[N[1]][0] === 150 && s.x[N[2]][1] === 90; }) && await same(A, B));

// Abhängigkeit: das Lösen passiert nur bei dem, der ändert, alle haben danach dieselbe Lage
await A.evaluate(([a, b]) => { const s = window.__asm; s.pick(s.find(a, "face", "t.kind==='plane'&&t.n[2]>0.9")); s.pick(s.find(b, "face", "t.kind==='plane'&&t.n[2]<-0.9")); }, [N[0], N[1]]).catch(() => {});
await A.evaluate(() => window.__asm.addConstraint("anlage"));
r.check("Abhängigkeit am PC → auch am Handy, gleiche Lage", await until(async () => (await st(B)).cons === 1) && await same(A, B));
await B.waitForTimeout(700); const seq = await poses(A); await B.waitForTimeout(700);
r.check("danach Ruhe (kein Hin und Her)", seq === await poses(A) && seq === await poses(B));
// Normteil und neue STEP-Datei
await B.evaluate(() => window.__asm.insertStd({ kind: "ISO4762", size: "M6", length: 20 }));
r.check("Normteil vom Handy erscheint am PC", await until(async () => (await st(A)).shown === 4));
const step = await A.evaluate(() => Object.values(window.__asm.doc.files)[0].text);
await A.setInputFiles("#asm-step", { name: "halter.step", mimeType: "application/step", buffer: Buffer.from(step) });
r.check("neue STEP-Datei am PC → Handy zeigt das Teil", await until(async () => { const s = await st(B); return s.names.includes("halter") && s.shown === 5; }, 20000));
// ausblenden ist persönlich
await A.evaluate(() => document.querySelector("#asm-tree [aria-label=Ausblenden]").click()); await A.waitForTimeout(500);
r.check("Ausblenden gilt nur auf dem eigenen Gerät", await A.evaluate(() => window.__asm.doc.parts.some((p) => p.hidden)) && await B.evaluate(() => !window.__asm.doc.parts.some((p) => p.hidden)));
await A.evaluate(() => document.querySelector("#asm-tree [aria-label=Einblenden]").click());

// Zuschauer
const V = await join(DESK, "Kunde", view); await until(async () => (await st(V)).shown === 5, 20000);
const was = await poses(A); await move(V, N[2], [999, 0, 0]); await V.waitForTimeout(600);
r.check("„Nur ansehen“: Änderung wird zurückgenommen und kommt nirgends an", await poses(V) === was && await poses(A) === was && /nur ansehen/.test(await V.textContent("#toast")));
await V.evaluate(() => document.querySelector("#live-leave").click());

// Neuladen im Raum, dann verlassen
await B.reload(); await B.waitForFunction(() => window.__asm?.live?.session?.online);
r.check("nach dem Neuladen wieder im Raum mit allen Teilen", await until(async () => (await st(B)).shown === 5, 20000));
await A.click("#live-leave");
r.check("Verlassen: eigene Baugruppe ist wie vorher (3 Teile)", await until(async () => { const s = await st(A); return s.names.length === 3 && s.shown === 3 && s.cons === 0; }));
r.check("Räume-Liste nennt „Baugruppe“", await until(() => A.isVisible("#live-side-toggle")) && (await A.click("#live-side-toggle"), /Baugruppe ·/.test(await A.textContent("#asm-tree .live-room"))));
await A.click("#asm-tree [data-room-take]"); await A.waitForSelector("#live-take-bar");
r.check("„In meine übernehmen“: gelbe Vorschau", /gelb/.test(await A.textContent("#live-take-bar")) && (await st(A)).names.length === 5); await shot(A, "vorschau");
await A.click("#live-take-no"); const back = (await st(A)).names.length;
await A.click("#asm-tree [data-room-take]"); await A.click("#live-take-ok");
r.check("Abbrechen lässt alles, Übernehmen holt die neuen Teile", back === 3 && (await st(A)).names.length === 5);
await A.evaluate(() => window.__asm.undo());
r.check("… und Rückgängig nimmt es zurück", (await st(A)).names.length === 3);
await A.waitForTimeout(600); await A.reload(); await A.waitForFunction(() => window.__asm?.doc.parts.length);
r.check("eigene Baugruppe ist gespeichert geblieben", (await st(A)).names.length === 3);
r.check("keine Skriptfehler", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
