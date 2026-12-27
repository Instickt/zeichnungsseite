// Prüft die Anmeldung mit dem Shop-Konto im Programm: node test-konto.mjs (vorher npm run web).
// Shop und Wix sind nachgestellt, die echten Server werden nie angesprochen.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:https";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron } from "playwright-core";
import { programWindow } from "./test-fenster.mjs";

const here = dirname(fileURLToPath(import.meta.url)), data = mkdtempSync(join(tmpdir(), "bkbcadx-konto-")), shots = process.env.SHOT_DIR ?? "";
const ONLINE = "https://instickt.github.io/zeichnungsseite/", KUNDE = "11111111-2222-4333-8444-555555555555";
let failed = 0;
const check = (name, ok, detail = "") => { if (!ok) failed++; console.log(`${ok ? "OK  " : "FEHL"} ${name}${detail ? ` – ${detail}` : ""}`); };
const until = async (fn, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((x) => setTimeout(x, 100)); } return false; };

/* ---------- Nachgestellter Shop ---------- */
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", join(data, "k.pem"), "-out", join(data, "c.pem"), "-days", "2", "-subj", "/CN=probe"], { stdio: "ignore" });
const papers = new Map(), seen = []; let access = "alt", expires = 3600, renewals = 0;
const session = () => encodeURIComponent(JSON.stringify({ clientId: "probe", tokens: { accessToken: { value: access, expiresAt: Math.floor(Date.now() / 1000) + expires }, refreshToken: { value: "geheim-verlaengern", role: "member" } } }));
const member = (req) => { const c = /wixSession=([^;]+)/.exec(req.headers.cookie ?? ""); try { return JSON.parse(decodeURIComponent(c[1])).tokens; } catch { return null; } };
const server = createServer({ key: readFileSync(join(data, "k.pem")), cert: readFileSync(join(data, "c.pem")) }, async (req, res) => {
  const u = new URL(req.url, "https://x"), host = req.headers.host.split(":")[0]; let text = ""; for await (const c of req) text += c;
  const json = (d, status = 200) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(d)); };
  const page = (t, h = {}) => { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", ...h }); res.end(`<title>${t}</title><h1>${t}</h1>`); };
  seen.push({ host, path: u.pathname, cookie: req.headers.cookie ?? "", origin: req.headers.origin ?? "" });
  if (host === "www.wixapis.com") { if (u.pathname !== "/oauth2/token") return json({}, 404); renewals++; access = "frisch"; expires = 3600; return json({ access_token: access, refresh_token: "geheim-verlaengern", expires_in: 3600 }); }
  if (host !== "www.shop-bkb.de") { res.writeHead(404); return res.end(); }
  if (u.pathname === "/api/auth/login") { res.writeHead(302, { Location: "/_api/oauth2/authorize" }); return res.end(); }
  if (u.pathname === "/_api/oauth2/authorize") { res.writeHead(200, { "Content-Type": "text/html" }); return res.end('<title>Login</title><a id="ja" href="/api/auth/callback">Anmelden</a>'); }
  if (u.pathname === "/api/auth/callback") { res.writeHead(302, { Location: "/app", "Set-Cookie": `wixSession=${session()}; Path=/; Secure; SameSite=Lax` }); return res.end(); }
  if (u.pathname === "/app") return page("Mein Betrieb");
  const who = member(req);
  if (u.pathname === "/api/zugang") return json(who ? { art: "gewerbe", artikel: [] } : { art: null });
  if (u.pathname === "/api/app") {
    if (!who) return json({ stand: "anmelden" }, req.method === "POST" ? 403 : 200);
    if (req.method === "POST" && req.headers.origin !== "https://www.shop-bkb.de") return json({}, 403);
    if (req.method === "POST") { const b = JSON.parse(text), am = {}; for (const x of b.papiere ?? []) if (x.daten === null) papers.delete(x.id); else papers.set(x.id, { ...x, am: am[x.id] = `t${papers.size}` }); return json({ stand: "da", ok: true, am }); }
    const people = [{ id: KUNDE, name: "Familie Sommer", strasse: "Beispielweg 3", plz: "54321", ort: "Beispielort" }];
    return json(u.searchParams.has("planung") ? { stand: "da", konto: "k1", papiere: [...papers.values()], app: [], kunden: people, firma: { name: "Muster Klima" } } : { stand: "da", konto: "k1", kunden: people, plaene: [], darf: null });
  }
  res.writeHead(404); res.end();
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const port = server.address().port, MAP = ["www.shop-bkb.de", "www.wixapis.com"].map((h) => `MAP ${h}:443 127.0.0.1:${port}`).join(", ");
const start = () => _electron.launch({ executablePath: createRequire(import.meta.url)("electron"), args: [here, `--user-data-dir=${data}`, ...(process.platform === "linux" ? ["--no-sandbox"] : []),
  `--host-resolver-rules=${MAP}, MAP * 127.0.0.1:1`, "--ignore-certificate-errors", "--no-proxy-server", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const windowAt = async (part) => { let w; await until(() => (w = app.windows().find((x) => x.url().includes(part)))); return w; };

let app = await start(), page = await programWindow(app);
const errors = []; const watch = (p) => p.on("pageerror", (e) => errors.push(e.message)); watch(page);
await app.evaluate(({ shell }) => { globalThis.outside = []; shell.openExternal = async (u) => { globalThis.outside.push(u); }; });

check("lädt kein Wörterbuch von Google", await app.evaluate(({ session }) => [session.defaultSession, session.fromPartition("persist:shop")].every((x) => !x.isSpellCheckerEnabled() && !x.getSpellCheckerLanguages().length)));

/* ---------- Hinweis und Anmeldung ---------- */
await page.waitForSelector("#home-konto:not([hidden])");
check("Startseite sagt, wo die Daten liegen", /nur auf diesem PC/.test(await page.textContent("#home-konto")));
if (shots) await page.screenshot({ path: join(shots, "konto-1-start.png") });
await page.goto(`${ONLINE}planung.html`); await page.waitForFunction(() => window.__plan?.detect);
const sales = async () => { await page.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.querySelector("#pl-sales-open").click(); }); await page.waitForSelector("#pl-sales[open]"); };
await sales();
check("Angebot/Rechnung bietet die Anmeldung an", /Shop-Konto/.test(await page.textContent("#sl-app")) && (await page.textContent("#sl-app-act")) === "Anmelden");
if (shots) await page.screenshot({ path: join(shots, "konto-2-hinweis.png") });
check("Ohne Anmeldung geht nichts zum Shop", !seen.some((x) => x.path.startsWith("/api/")), JSON.stringify(seen.slice(0, 3)));
await page.evaluate(() => localStorage.setItem("bkbcadx-konto-schluessel", "alt")); // Gerät war früher mit einem Code verbunden
await page.click("#sl-app-act");
const login = await windowAt("/_api/oauth2/authorize"); await login.click("#ja");
check("Anmeldefenster geht von selbst zu", await until(() => !app.windows().includes(login)));
check("Die Seite kennt nur ein Zeichen, nie die Zugangsdaten", (await until(async () => /^[0-9a-f]{24}$/.test(await page.evaluate(() => window.bkbDesktop.account.key())))) && !(await page.evaluate(() => document.cookie + JSON.stringify(localStorage))).includes("geheim"));
check("Der frühere Code zum Verbinden ist nach der Anmeldung weg", await until(() => page.evaluate(() => localStorage.getItem("bkbcadx-konto-schluessel") === null)));

/* ---------- Verbinden, Rechnung, Kunde ---------- */
check("Nach der Anmeldung wird erst gefragt", await until(async () => (await page.textContent("#sl-app-act")) === "Verbinden") && papers.size === 0, await page.textContent("#sl-app"));
await page.click("#sl-app-act"); await until(async () => /gespeichert,/.test(await page.textContent("#sl-app")));
check("Steht da: auf diesem PC und im Konto", /Auf diesem PC und in deinem Konto/.test(await page.textContent("#sl-app")), await page.textContent("#sl-app"));
await page.click("#sl-new-rechnung"); await page.selectOption("#sl-cu-app", KUNDE);
check("Rechnung liegt mit dem Kunden im Konto", await until(() => [...papers.values()].some((x) => x.art === "rechnung" && x.daten.customer.appId === KUNDE)));
if (shots) await page.screenshot({ path: join(shots, "konto-3-verbunden.png") });
check("Knopf „Kunde zuordnen“ ist da", await page.evaluate(() => !document.querySelector("#pl-app-open").hidden));

/* ---------- „Mein Betrieb“ im selben Programm ---------- */
await page.click("#sl-app a"); const business = await windowAt("www.shop-bkb.de/app");
check("„Mein Betrieb“ geht im Programm auf, schon angemeldet", !!business && (await until(() => seen.some((x) => x.path === "/app" && x.cookie.includes("wixSession")))) && (await app.evaluate(() => globalThis.outside.length)) === 0);
await business.evaluate(() => { location.href = "/cad/struktur.html"; });
check("Links von dort zum CAD bleiben im Programm", !!(await windowAt("/zeichnungsseite/struktur.html")) && business.url().endsWith("/app#rechnungen"), business.url());
await app.windows().find((w) => w.url().includes("struktur.html")).close(); await business.close();
check("Zugangsdaten gehen nur an den Shop", !seen.some((x) => x.host !== "www.shop-bkb.de" && x.cookie));

/* ---------- Neustart, Verlängern, Abmelden ---------- */
await app.close(); app = await start(); page = await programWindow(app); watch(page);
check("Nach dem Neustart noch angemeldet", await page.evaluate(() => !!window.bkbDesktop.account.key()));
if (shots) await page.screenshot({ path: join(shots, "konto-4-angemeldet.png") });
await app.evaluate(async ({ session }) => { const c = session.fromPartition("persist:shop").cookies, [x] = await c.get({ name: "wixSession" }), d = JSON.parse(decodeURIComponent(x.value)); d.tokens.accessToken.expiresAt = 1; await c.set({ url: "https://www.shop-bkb.de", name: "wixSession", value: encodeURIComponent(JSON.stringify(d)), path: "/", secure: true, expirationDate: x.expirationDate }); });
const three = await page.evaluate(() => Promise.all([1, 2, 3].map(() => fetch("/api/app?darf").then((r) => r.json()))));
check("Abgelaufene Anmeldung verlängert sich einmal", renewals === 1 && three.every((x) => x.stand === "da") && seen.at(-1).cookie.includes("frisch"), String(renewals));
check("Andere Adressen vom Shop sind gesperrt", (await page.evaluate(() => fetch("/api/master").then((r) => r.status, () => 0))) !== 200 && !seen.some((x) => x.path === "/api/master"));
await page.click("#konto-abmelden"); await page.waitForSelector("#konto-anmelden");
const last = await page.evaluate(() => fetch("/api/app?darf").then((r) => r.json()));
check("Abmelden entfernt das Konto vom PC", last.stand === "anmelden" && await page.evaluate(() => window.bkbDesktop.account.key() === ""));
await page.goto(`${ONLINE}planung.html`); await page.waitForFunction(() => window.__plan?.detect); await sales();
check("Eigene Rechnungen bleiben nach dem Abmelden auf dem PC", (await page.locator("#sl-doc option").count()) === 2 && (await page.textContent("#sl-app-act")) === "Anmelden");
check("keine Fehler auf den Seiten", errors.length === 0, errors.join(" | "));
await app.close(); server.close();
console.log(failed ? `\n${failed} Prüfung(en) mit Fehlern.` : "\nAlle Prüfungen bestanden.");
process.exit(failed ? 1 : 0);
