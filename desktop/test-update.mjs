// Prüft die automatischen Updates mit einer nachgestellten Webseite: node test-update.mjs [Pfad zum installierten Programm]
import { execFileSync } from "node:child_process";
import { appendFileSync, cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:https";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron } from "playwright-core";
import { programWindow } from "./test-fenster.mjs";

const here = dirname(fileURLToPath(import.meta.url)), program = process.argv[2];
let failed = 0;
const check = (name, ok, detail = "") => { if (!ok) failed++; console.log(`${ok ? "OK  " : "FEHL"} ${name}${detail ? ` – ${detail}` : ""}`); };
const temp = mkdtempSync(join(tmpdir(), "bkbupdate-")), site = join(temp, "seite"), data = join(temp, "daten");
const list = (needs, news) => {
  execFileSync(process.execPath, [join(here, "..", "scripts", "programm-liste.mjs"), site]);
  if (news) { const f = join(site, "programm.json"), l = JSON.parse(readFileSync(f, "utf8")); writeFileSync(f, JSON.stringify({ ...l, news: [...news, ...l.news] })); }
  if (needs) { const f = join(site, "programm.json"); writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, "utf8")), needs })); }
};
cpSync(join(here, "web"), site, { recursive: true });

// Zertifikat nur für diesen Lauf
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=instickt.github.io", "-keyout", join(temp, "k.pem"), "-out", join(temp, "c.pem")], { stdio: "ignore" });
let online = true, broken = "", asked = [];
const server = createServer({ key: readFileSync(join(temp, "k.pem")), cert: readFileSync(join(temp, "c.pem")) }, (q, r) => {
  const p = decodeURIComponent(new URL(q.url, "https://x").pathname).replace("/zeichnungsseite/", "");
  asked.push(p);
  if (!online) { r.writeHead(503).end(); return; }
  try { const b = readFileSync(join(site, p)); r.end(p === broken ? Buffer.concat([b, Buffer.from("x")]) : b); } catch { r.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));

const launch = () => _electron.launch({
  executablePath: program ?? createRequire(import.meta.url)("electron"),
  args: [...(program ? [] : [here]), `--user-data-dir=${data}`, `--host-resolver-rules=MAP instickt.github.io:443 127.0.0.1:${server.address().port}, MAP *.workers.dev:443 127.0.0.1:1`, "--ignore-certificate-errors", "--no-proxy-server", ...(process.platform === "linux" ? ["--no-sandbox"] : [])],
});
const start = async () => {
  const app = await launch();
  await app.evaluate(({ dialog }) => { globalThis.asked = []; dialog.showMessageBox = async (o) => { globalThis.asked.push(o.message); return { response: 1 }; }; });
  const page = await programWindow(app);
  await page.waitForSelector("#recent:not([hidden])");
  return { app, page, text: () => page.evaluate(() => document.querySelector("#hero-title").textContent), card: () => page.evaluate(() => document.querySelector("#programm-update")?.shadowRoot.querySelector("b")?.textContent ?? "") };
};
/** Menü „Nach Updates suchen“, gibt die Meldung zurück */
const search = async ({ app }) => {
  await app.evaluate(({ Menu }) => { globalThis.asked = []; Menu.getApplicationMenu().items.at(-1).submenu.items[0].click(); });
  for (let i = 0; i < 300; i++) { const m = await app.evaluate(() => globalThis.asked[0]); if (m) return m; await new Promise((r) => setTimeout(r, 100)); }
  return "keine Meldung";
};
const change = (text) => { const f = join(site, "index.html"); writeFileSync(f, readFileSync(f, "utf8").replace(/<h1 id="hero-title">.*?<\/h1>/s, `<h1 id="hero-title">${text}</h1>`)); };
const folders = () => readdirSync(join(data, "web")).filter((n) => !n.endsWith(".json") && !n.endsWith(".neu"));

let a = await start();
check("Gleicher Stand: kein Update", /neuesten Stand/.test(await search(a)));

// 8 Sekunden nach dem Start sucht das Programm von selbst. Erst danach weiter, sonst läuft diese Suche mitten in die nächsten Prüfungen
for (let i = 0; i < 120 && asked.filter((p) => p === "programm.json").length < 2; i++) await new Promise((r) => setTimeout(r, 100));
await search(a);
change("Neu 1"); list(); broken = "index.html";
check("Beschädigte Datei wird nicht übernommen", /nicht erreichbar/.test(await search(a)) && folders().length === 0, folders().join());
// Abgebrochenes Laden: Was schon da ist, wird nicht noch einmal geholt, und es geht nach einer Minute von selbst weiter
const extra = join(site, "assets", "a-probe.txt"); writeFileSync(extra, "Probe"); list(); asked = [];
await search(a);
const before = asked.join(); broken = ""; asked = [];
for (let i = 0; i < 750 && !asked.includes("index.html"); i++) await new Promise((r) => setTimeout(r, 100));
check("Gestörtes Laden geht von selbst weiter, nur mit dem Rest", before.includes("a-probe.txt") && asked.join() === "programm.json,index.html", `${before} | ${asked.join()}`);
await search(a); rmSync(extra);
broken = ""; asked = []; list(0, ["Neue Rohre im Plan"]);
check("Neue Version wird geladen", /Update ist bereit/.test(await search(a)));
check("Nur geänderte Dateien werden geladen", asked.filter((p) => p !== "programm.json").join() === "index.html", asked.join());
check("Anzeige „Update verfügbar“ mit „Jetzt installieren“", (await a.card()) === "Update verfügbar" && await a.page.isVisible("#jetzt"));
const newsShown = await a.page.locator("#programm-update li").allTextContents();
if (process.env.SHOT_DIR) { await a.page.waitForTimeout(600); await a.page.screenshot({ path: join(process.env.SHOT_DIR, "update-start.png") }); }
await a.page.goto("https://instickt.github.io/zeichnungsseite/zeichnen.html"); await a.page.waitForSelector("#jetzt");
check("Anzeige steht auch in den anderen Bereichen", (await a.card()) === "Update verfügbar");
await a.page.click("#spaeter"); await a.page.waitForSelector("#wieder");
await a.page.goto("https://instickt.github.io/zeichnungsseite/index.html"); await a.page.waitForTimeout(500);
check("Nach „Später“ bleibt auch nach einem Seitenwechsel nur der kleine Knopf", await a.page.isVisible("#wieder") && !(await a.page.isVisible("#jetzt")));
if (process.env.SHOT_DIR) await a.page.screenshot({ path: join(process.env.SHOT_DIR, "update-spaeter.png") });
await a.page.click("#wieder");
check("Der kleine Knopf zeigt das Update wieder", await a.page.isVisible("#jetzt"));
check("Anzeige sagt, was das Update bringt", newsShown.join() === "Neue Rohre im Plan", newsShown.join());
check("Laufendes Programm bleibt unverändert", (await a.text()) === "bkbCAD X");
await a.page.evaluate(() => localStorage.setItem("probe", "da"));
await a.page.waitForTimeout(500);
await a.app.close();

online = false; a = await start();
check("Nach dem Update: „Update installiert“", (await a.card()) === "Update installiert", await a.card());
check("Nach dem Neustart ist die neue Version da, auch ohne Internet", (await a.text()) === "Neu 1");
check("Eigene Daten sind noch da", (await a.page.evaluate(() => localStorage.getItem("probe"))) === "da");
check("Neue Version bleibt in der PC-Ansicht", !(await a.page.evaluate(() => document.documentElement.classList.contains("m"))));
check("Ohne Internet: verständliche Meldung", /nicht erreichbar/.test(await search(a)));

online = true; change("Neu 2"); list();
await search(a); change("Neu 1"); list();
check("Zurückgenommene Änderung: laufender Stand gilt wieder", /neuesten Stand/.test(await search(a)) && (await a.card()) === "");

// Auch das Programm selbst kommt als Update
const shell = join(site, "programm", "main.cjs"), original = readFileSync(shell, "utf8"), appName = () => a.app.evaluate(({ Menu }) => Menu.getApplicationMenu().items[0].label);
writeFileSync(shell, original.replace('label: "Programm"', 'label: "Programm neu"')); list();
await search(a); await a.page.waitForSelector("#jetzt");
await a.app.evaluate(({ app }) => { globalThis.again = 0; app.relaunch = () => { globalThis.again++; }; app.quit = () => { globalThis.again += 10; }; });
await a.page.click("#jetzt");
check("Klick zeigt „Update wird installiert“", (await a.card()) === "Update wird installiert");
await a.page.waitForTimeout(1500);
check("„Jetzt installieren“ startet das Programm neu", (await a.app.evaluate(() => globalThis.again)) === 11);
await a.app.evaluate(({ app }) => app.exit()).catch(() => {});
a = await start();
check("Menü und Fenster kommen ohne Setup-Datei neu", (await appName()) === "Programm neu", await appName());

writeFileSync(shell, "throw new Error('kaputt');"); list();
await search(a); await a.app.close(); a = await start();
check("Fehlerhaftes Programm: der vorige Stand startet", (await appName()) === "Programm neu", await appName());
check("Der fehlerhafte Stand wird nicht noch einmal geladen", /neuesten Stand/.test(await search(a)));
writeFileSync(shell, "module.exports = () => {};"); list(); // startet, zeigt aber nie ein Fenster
await search(a); await a.app.close();
for (let i = 0; i < 2; i++) { const x = await launch(); await new Promise((r) => setTimeout(r, 1500)); await x.evaluate(({ app }) => app.exit()).catch(() => {}); await new Promise((r) => setTimeout(r, 500)); }
a = await start();
check("Programm ohne Fenster: nach zwei Versuchen startet der vorige Stand", (await appName()) === "Programm neu", await appName());
writeFileSync(shell, original);

change("Neu 3"); list(99);
check("Zu neue Webseite: Hinweis auf neue Setup-Datei", /neue Fassung des Programms/.test(await search(a)) && folders().length === 1);
await a.app.close();

appendFileSync(join(data, "web", folders()[0], "index.html"), "x");
online = false; a = await start();
check("Beschädigter Ordner: Programm startet mit der Fassung aus der Setup-Datei", (await a.text()) === "bkbCAD X");
await a.app.close();
server.close();
try { rmSync(temp, { recursive: true, force: true }); } catch { /* Windows gibt Dateien manchmal erst später frei */ }
console.log(failed ? `\n${failed} Prüfung(en) mit Fehlern.` : "\nAlle Prüfungen bestanden.");
process.exit(failed ? 1 : 0);
