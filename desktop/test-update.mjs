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
const list = (needs) => {
  execFileSync(process.execPath, [join(here, "..", "scripts", "programm-liste.mjs"), site]);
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

const start = async () => {
  const app = await _electron.launch({
    executablePath: program ?? createRequire(import.meta.url)("electron"),
    args: [...(program ? [] : [here]), `--user-data-dir=${data}`, `--host-resolver-rules=MAP instickt.github.io:443 127.0.0.1:${server.address().port}, MAP *.workers.dev:443 127.0.0.1:1`, "--ignore-certificate-errors", "--no-proxy-server", ...(process.platform === "linux" ? ["--no-sandbox"] : [])],
  });
  await app.evaluate(({ dialog }) => { globalThis.asked = []; dialog.showMessageBox = async (o) => { globalThis.asked.push(o.message); return { response: 1 }; }; });
  const page = await programWindow(app);
  await page.waitForSelector("#recent:not([hidden])");
  return { app, page, text: () => page.evaluate(() => document.querySelector("#hero-title").textContent), banner: () => page.isVisible("#recent-update") };
};
/** Menü „Nach Updates suchen“, gibt die Meldung zurück */
const search = async ({ app }) => {
  await app.evaluate(({ Menu }) => { globalThis.asked = []; Menu.getApplicationMenu().items.at(-1).submenu.items[0].click(); });
  for (let i = 0; i < 300; i++) { const m = await app.evaluate(() => globalThis.asked[0]); if (m) return m; await new Promise((r) => setTimeout(r, 100)); }
  return "keine Meldung";
};
const change = (text) => { const f = join(site, "index.html"); writeFileSync(f, readFileSync(f, "utf8").replace(/<h1 id="hero-title">.*?<\/h1>/s, `<h1 id="hero-title">${text}</h1>`)); };
const folders = () => readdirSync(join(data, "web"));

let a = await start();
check("Gleicher Stand: kein Update", /neuesten Stand/.test(await search(a)));

change("Neu 1"); list(); broken = "index.html";
check("Beschädigte Datei wird nicht übernommen", /nicht erreichbar/.test(await search(a)) && folders().length === 0, folders().join());
broken = ""; asked = [];
check("Neue Version wird geladen", /neue Version ist geladen/.test(await search(a)));
check("Nur geänderte Dateien werden geladen", asked.filter((p) => p !== "programm.json").join() === "index.html", asked.join());
check("Startseite zeigt den Hinweis mit „Jetzt neu starten“", await a.banner() && await a.page.isVisible("#recent-restart"));
check("Laufendes Programm bleibt unverändert", (await a.text()) === "bkbCAD X");
await a.page.evaluate(() => localStorage.setItem("probe", "da"));
await a.page.waitForTimeout(500);
await a.app.close();

online = false; a = await start();
check("Nach dem Neustart ist die neue Version da, auch ohne Internet", (await a.text()) === "Neu 1");
check("Eigene Daten sind noch da", (await a.page.evaluate(() => localStorage.getItem("probe"))) === "da");
check("Neue Version bleibt in der PC-Ansicht", !(await a.page.evaluate(() => document.documentElement.classList.contains("m"))));
check("Ohne Internet: verständliche Meldung", /nicht erreichbar/.test(await search(a)));

online = true; change("Neu 2"); list();
await search(a); change("Neu 1"); list();
check("Zurückgenommene Änderung: laufender Stand gilt wieder", /neuesten Stand/.test(await search(a)) && !(await a.banner()));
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
