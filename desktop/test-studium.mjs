// Prüft „Mein Studium“ als eigenes Programm: node test-studium.mjs [Pfad zum installierten Programm] (vorher npm run web).
// Webseite, Shop und Wix sind nachgestellt, die echten Server werden nie angesprochen.
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:https";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron } from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url)), program = process.argv[2], shots = process.env.SHOT_DIR ?? "";
const temp = mkdtempSync(join(tmpdir(), "meinstudium-")), site = join(temp, "seite"), data = join(temp, "daten"), HOME = "https://instickt.github.io/zeichnungsseite/studium.html";
let failed = 0;
const check = (name, ok, detail = "") => { if (!ok) failed++; console.log(`${ok ? "OK  " : "FEHL"} ${name}${detail ? ` – ${detail}` : ""}`); };
const until = async (fn, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((x) => setTimeout(x, 100)); } return false; };

/* ---------- Nachgestellte Server ---------- */
cpSync(join(here, "studium", "web"), site, { recursive: true });
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", join(temp, "k.pem"), "-out", join(temp, "c.pem"), "-days", "2", "-subj", "/CN=probe"], { stdio: "ignore" });
const asked = [], saved = []; let list = JSON.parse(readFileSync(join(site, "programm.json"), "utf8")), online = true, access = "neu";
const token = () => encodeURIComponent(JSON.stringify({ clientId: "probe", tokens: { accessToken: { value: "a", expiresAt: Math.floor(Date.now() / 1000) + 9000 }, refreshToken: { value: "geheim", role: "member" } } }));
const server = createServer({ key: readFileSync(join(temp, "k.pem")), cert: readFileSync(join(temp, "c.pem")) }, async (q, r) => {
  const u = new URL(q.url, "https://x"), host = q.headers.host.split(":")[0]; let text = ""; for await (const c of q) text += c;
  const json = (d, status = 200) => { r.writeHead(status, { "Content-Type": "application/json" }); r.end(JSON.stringify(d)); };
  if (!online) { r.writeHead(503); return r.end(); }
  if (host === "instickt.github.io") {
    const p = decodeURIComponent(u.pathname).replace("/zeichnungsseite/", ""); asked.push(p);
    if (p === "studium/programm.json") return json(list);
    try { return r.end(readFileSync(join(site, p))); } catch { r.writeHead(404); return r.end(); }
  }
  if (host !== "www.shop-bkb.de") { r.writeHead(404); return r.end(); }
  if (u.pathname === "/api/auth/login") { r.writeHead(200, { "Content-Type": "text/html" }); return r.end('<a id="ja" href="/api/auth/callback">Anmelden</a>'); }
  if (u.pathname === "/api/auth/callback") { r.writeHead(302, { Location: "/app", "Set-Cookie": `wixSession=${token()}; Path=/; Secure; SameSite=Lax` }); return r.end(); }
  if (u.pathname === "/api/studium") {
    if (!/wixSession=/.test(q.headers.cookie ?? "")) return json({ stand: "anmelden" });
    const b = JSON.parse(text); if (q.headers.origin !== "https://www.shop-bkb.de") return json({}, 403);
    if (b.art === "stand") return json({ stand: access, ich: "k1", alter: true });
    if (b.art === "sichern") { saved.push(b); return json({ stand: "da", am: `s~2026-12-27T00:00:00.000Z~${saved.length}` }); }
    return json({ stand: "da", am: "" });
  }
  json({});
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const MAP = ["instickt.github.io", "www.shop-bkb.de", "www.wixapis.com"].map((h) => `MAP ${h}:443 127.0.0.1:${server.address().port}`).join(", ");
async function start(real = false) {
  const app = await _electron.launch({ executablePath: program ?? createRequire(import.meta.url)("electron"), args: [...(program ? [] : [join(here, "studium")]), `--user-data-dir=${data}`, `--host-resolver-rules=${MAP}${real ? "" : ", MAP * 127.0.0.1:1"}`, "--ignore-certificate-errors", "--no-proxy-server", ...(process.platform === "linux" ? ["--no-sandbox"] : [])] });
  await app.evaluate(({ shell, dialog }) => { globalThis.outside = []; globalThis.said = []; shell.openExternal = async (u) => { globalThis.outside.push(u); }; dialog.showMessageBox = async (o) => { globalThis.said.push([o.message, o.detail]); return { response: 1 }; }; });
  let page; await until(() => (page = app.windows().find((w) => w.url().startsWith(HOME)))); page.on("pageerror", (e) => errors.push(e.message)); await page.waitForSelector("#m h1");
  return { app, page };
}
const errors = [], card = (page) => page.evaluate(() => document.querySelector("#programm-update")?.shadowRoot.querySelector(".k")?.innerText ?? "");
const menu = ({ app }, id) => app.evaluate(({ Menu }, x) => { globalThis.said = []; Menu.getApplicationMenu().getMenuItemById(x).click(); }, id);
const said = async ({ app }) => { let m; await until(async () => (m = await app.evaluate(() => globalThis.said[0]))); return m ?? ["", ""]; };
const shot = async (page, n) => { if (shots) { await page.waitForTimeout(500); await page.screenshot({ path: join(shots, `studium-${n}.png`) }); } };

/* ---------- Anmelden und freischalten ---------- */
let a = await start();
check("startet mit eigenem Namen und fragt nach dem Kundenkonto", await a.app.evaluate(({ app }) => app.getName()) === "Mein Studium" && /Kundenkonto/.test(await a.page.innerText("#m")));
await shot(a.page, "1-start");
access = "da"; await a.page.click("#an");
let login; await until(() => (login = a.app.windows().find((w) => w.url().includes("/api/auth/login")))); await login.click("#ja");
check("angemeldet und freigeschaltet: es geht los", await until(async () => !(await a.page.evaluate(() => document.body.classList.contains("gast"))) && await a.page.locator("#ks").isVisible()));
await a.page.evaluate(() => { location.hash = "schreiben"; }); await a.page.waitForSelector("#text"); await a.page.fill("#text", "Geschrieben im Programm."); await a.page.waitForTimeout(1500);
check("vor dem Verbinden geht nichts ins Konto", saved.length === 0);
await a.page.locator("#ks").click(); await a.page.locator('#m [data-tu="verbinden"]').click(); await a.page.locator("dialog[open] button", { hasText: /^Verbinden$/ }).click();
check("nach dem Verbinden liegt die Arbeit im Konto", await until(() => saved.length > 0));
check("Zugangsdaten bleiben verborgen", !(await a.page.evaluate(() => document.cookie + JSON.stringify(localStorage))).includes("geheim"));
await a.page.click('footer a[href*="impressum"], a[href*="impressum"]'); check("Links nach draußen öffnen den Browser", await until(async () => /impressum/.test((await a.app.evaluate(() => globalThis.outside)).join())));
await a.page.evaluate(() => { location.hash = "geraete"; }); await a.page.waitForSelector("text=Du benutzt schon die App."); check("„App und Programm“ erkennt das Programm", true); await shot(a.page, "2-geraete");

/* ---------- Updates mit Hinweisen ---------- */
await menu(a, "suchen"); check("gleicher Stand: kein Update", /neuesten Stand/.test((await said(a))[0]));
const NEW = "Neuer Prüfpunkt für deine Gliederung", html = readFileSync(join(site, "studium.html"), "utf8").replace("</title>", " neu</title>"); writeFileSync(join(site, "studium.html"), html);
const { createHash } = await import("node:crypto"), sha = createHash("sha256").update(html).digest("hex");
list = { ...list, version: sha.slice(0, 16), built: Date.now() + 1000, news: [NEW, ...list.news], files: list.files.map((f) => (f.path === "studium.html" ? { ...f, size: Buffer.byteLength(html), sha256: sha } : f)) };
asked.length = 0; await menu(a, "suchen"); check("Update wird gefunden", /bereit/.test((await said(a))[0]));
check("nur Geändertes wird geladen", asked.filter((p) => p !== "studium/programm.json").join() === "studium.html");
check("Hinweis nennt, was neu ist", (await card(a.page)).includes(NEW) && !(await card(a.page)).includes(list.news[1]), JSON.stringify(await card(a.page))); await shot(a.page, "3-update");
await a.app.close(); a = await start();
check("nach dem Neustart gilt das Update", /neu$/.test(await a.page.title()) && readdirSync(join(data, "web")).includes(list.version), await a.page.title());
check("danach steht da, was dazugekommen ist", await until(async () => { const t = await card(a.page); return t.includes("Update installiert") && t.includes(NEW); }), await card(a.page)); await shot(a.page, "4-installiert");
await menu(a, "neu"); check("Menü „Was ist neu?“", (await said(a))[1].includes(NEW));

/* ---------- Ohne Internet ---------- */
await a.app.close(); online = false; a = await start(); await a.page.evaluate(() => { location.hash = "schreiben"; }); await a.page.waitForSelector("#text");
check("ohne Internet: Arbeit ist da und lässt sich weiterschreiben", (await a.page.inputValue("#text")).includes("Geschrieben im Programm."));
await a.app.evaluate(({ app }) => { app.emit("second-instance"); }); await a.page.waitForTimeout(500); check("noch einmal gestartet: kein zweites Fenster", a.app.windows().length === 1);
check("keine Fehler", errors.length === 0, errors.join());
await a.app.close();

/* ---------- Rechtschreibung: Das Wörterbuch kommt beim ersten Start von Google. Nur eine Auskunft, kein Fehler, wenn es nicht erreichbar ist. ---------- */
if (process.env.WOERTERBUCH) {
  a = await start(true); await a.page.evaluate(() => { location.hash = "schreiben"; }); await a.page.waitForSelector("#text");
  await a.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].webContents.on("context-menu", (_e, p) => { globalThis.words = [p.misspelledWord, ...p.dictionarySuggestions]; }); });
  let words = []; await until(async () => { await a.page.fill("#text", ""); await a.page.locator("#text").pressSequentially("Forschungsfrge "); await a.page.waitForTimeout(700); await a.page.locator("#text").click({ button: "right", position: { x: 40, y: 22 } }); await a.page.waitForTimeout(500); words = await a.app.evaluate(() => globalThis.words ?? []); await a.page.keyboard.press("Escape"); return words.length > 1; }, 40000);
  console.log(`INFO Vorschläge für „Forschungsfrge“: ${words.slice(1).join(", ") || "keine"}`); await a.app.close();
}
server.close();
console.log(failed ? `${failed} Fehler` : "Alles in Ordnung"); process.exit(failed ? 1 : 0);
