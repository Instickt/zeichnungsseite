// Prüft das Programm selbst: node test.mjs [Pfad zum installierten Programm]
// Ohne Pfad läuft die Fassung aus diesem Ordner. Vorher: npm run web.
// Mit LOKALE_SERVER=1 auch das gemeinsame Arbeiten (Räume 8787, Besprechung 8788, Kurzlinks 8789, jeweils
// `npx wrangler dev --local-protocol https`). Die echten Server werden beim Prüfen nie angesprochen.
import { copyFileSync, mkdtempSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron, chromium } from "playwright-core";
import { programWindow } from "./test-fenster.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const program = process.argv[2];
const servers = process.env.LOKALE_SERVER === "1";
const shots = process.env.SHOT_DIR ?? "";
const ONLINE = "https://instickt.github.io/zeichnungsseite/";
const MAP = ["live", "besprechung", "kurzlink"].map((n, i) => `MAP bkb-${n}.marcel-baumann1.workers.dev:443 127.0.0.1:${servers ? 8787 + i : 1}`).join(", ");
const flags = [`--host-resolver-rules=${MAP}, MAP instickt.github.io:443 127.0.0.1:1`, "--ignore-certificate-errors", "--no-proxy-server", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
  ...(process.env.CI || process.platform === "linux" ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : [])]; // Prüfrechner ohne Grafikkarte

let failed = 0;
const check = (name, ok, detail = "") => { if (!ok) failed++; console.log(`${ok ? "OK  " : "FEHL"} ${name}${detail ? ` – ${detail}` : ""}`); };
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((x) => setTimeout(x, 100)); } return false; };
const shot = async (p, name) => { if (shots) await p.screenshot({ path: join(shots, name) }); };

const data = mkdtempSync(join(tmpdir(), "bkbcadx-"));
const start = () => _electron.launch({
  executablePath: program ?? createRequire(import.meta.url)("electron"),
  args: [...(program ? [] : [here]), `--user-data-dir=${data}`, ...(process.platform === "linux" ? ["--no-sandbox"] : []), ...flags],
});
let app = await start();
const errors = [];
const watch = (p) => p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message}`));
let page = await programWindow(app);
watch(page);
// Nach draußen geöffnete Adressen nur merken, Dateien ohne Rückfrage in den Testordner legen
const hook = () => app.evaluate(({ shell, session, dialog }, dir) => {
  globalThis.outside = []; globalThis.saved = []; globalThis.asked = [];
  shell.openExternal = async (u) => { globalThis.outside.push(u); };
  dialog.showMessageBoxSync = (...a) => { globalThis.asked.push(a.at(-1).message); return 0; };
  dialog.showMessageBox = async (...a) => { globalThis.asked.push(a.at(-1).message); return { response: 0 }; };
  session.defaultSession.on("will-download", (_e, item) => {
    const path = `${dir}/${item.getFilename()}`; item.setSavePath(path);
    item.once("done", (_x, state) => globalThis.saved.push({ path, state }));
  });
}, data);
await hook();

/* ---------- Alle Bereiche ---------- */
await page.waitForLoadState();
check("Startseite läuft unter der Online-Adresse", page.url() === `${ONLINE}index.html`, page.url());
await shot(page, "programm-startseite.png");
for (const f of ["zeichnen", "planung", "gebaeude", "baugruppe", "struktur", "studium", "kuehllast", "besprechung", "ansicht", "lieferanten-angebot", "lieferant", "konfigurator"]) {
  await page.goto(`${ONLINE}${f}.html`);
  await page.waitForTimeout(500);
  const s = await page.evaluate(() => ({ touch: document.documentElement.classList.contains("m"), title: document.title, error: document.querySelector("#app-error")?.textContent ?? "" }));
  check(`${f}: öffnet in der PC-Ansicht ohne Fehler`, !!s.title && !s.touch && !s.error, s.error);
}

/* ---------- 3D-Kern (WebAssembly), Speichern, Wiederkommen ---------- */
await page.goto(`${ONLINE}baugruppe.html`);
check("3D-Grafik läuft", await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")));
await page.goto(`${ONLINE}zeichnen.html`);
await page.waitForFunction(() => window.__app);
const idle = () => page.evaluate(() => window.__app.ws3d.idle());
await page.click("#area-3d");
await page.waitForSelector("#w3-create");
await idle();
await page.click("#w3-sk-add-rect");
await idle();
for (const [sel, v] of [["#w3-sk0-x", "75"], ["#w3-sk0-y", "50"], ["#w3-sk0-w", "150"], ["#w3-sk0-h", "100"], ["#w3-height", "60"]]) { await page.fill(sel, v); await page.press(sel, "Enter"); await idle(); }
if (await page.isVisible("#w3-create")) await page.click("#w3-create");
await idle();
const volume = await page.evaluate(() => window.__app.ws3d.last?.props?.volume ?? 0);
check("3D-Teil 150 × 100 × 60 wird berechnet", Math.abs(volume - 900000) < 1, String(volume));
await shot(page, "programm-3d.png");
await page.evaluate(() => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["Inhalt"])); a.download = "Probe.bkbcadx"; document.body.append(a); a.click(); a.remove(); });
await until(() => app.evaluate(() => globalThis.saved.length > 0));
const probe = await app.evaluate(() => globalThis.saved[0]);
check("Datei speichern", probe?.state === "completed" && readFileSync(probe.path, "utf8") === "Inhalt", probe?.path);
check("Kopieren in die Zwischenablage", await page.evaluate(() => navigator.clipboard.writeText("Probe").then(() => true, () => false)));

/* ---------- Zuletzt geöffnet ---------- */
const home = async () => { await page.goto(`${ONLINE}index.html`); await page.waitForSelector("#recent:not([hidden])"); };
const cards = () => page.$$eval(".recent-card", (cs) => cs.map((c) => ({ kind: c.querySelector(".recent-kind").textContent, name: c.querySelector("b").textContent, note: c.querySelector("small").textContent, image: !!c.querySelector("img") })));
const has = (list, kind, name) => list.some((c) => c.kind === kind && c.name.includes(name));
await page.click("#btn-3d-save"); // als .bkbcadx speichern
await until(() => app.evaluate(() => globalThis.saved.some((s) => /\.bkbcadx$/.test(s.path) && !/Probe/.test(s.path))));
await page.waitForTimeout(800);
const mindmap = async (name) => { // neue Mindmap, nie als Datei gespeichert
  await page.goto(`${ONLINE}struktur.html`);
  const before = await page.evaluate(() => window.bkbDesktop.list().then((l) => l.length));
  await page.waitForFunction(() => window.__sm); await page.waitForTimeout(900);
  if (!(await page.isVisible("#sm-new-dialog"))) await page.click("#sm-new");
  await page.waitForTimeout(500);
  await page.locator("#sm-new-dialog button:not(#sm-new-cancel)").first().click();
  await page.waitForTimeout(600);
  await page.evaluate(() => window.__sm.select(window.__sm.doc.root.id));
  await page.click("#sm-add-child"); await page.keyboard.type(name); await page.keyboard.press("Enter");
  // Das Vorschaubild entsteht kurz nach der letzten Eingabe; Prüfrechner ohne Grafikkarte brauchen dafür länger
  const t = Date.now(), pictured = await until(() => page.evaluate((n) => window.bkbDesktop.list().then((l) => l.length > n && !!l[0].image), before));
  console.log(`     ${name}: ${pictured ? `Vorschaubild nach ${Date.now() - t} ms` : "kein Vorschaubild"}`);
};
await mindmap("Erste Idee");
await mindmap("Zweite Idee");
await home();
await until(async () => (await cards()).length >= 3 && (await cards()).every((c) => c.image), 5000);
let list = await cards();
check("3D-Teil steht mit Bild und als Datei in der Liste", list.some((c) => c.kind === "3D-CAD" && c.image && /als Datei/.test(c.note)), JSON.stringify(list));
check("Jedes Projekt hat ein Vorschaubild, leere Bereiche fehlen", list.length === 3 && list.every((c) => c.image));
check("Beide Mindmaps bleiben erhalten, auch ohne Speichern", list.filter((c) => c.kind === "Mindmap").length === 2);
await shot(page, "zuletzt.png");
await page.locator(".recent-card", { hasText: "3D-CAD" }).locator(".recent-open").dblclick();
await page.waitForFunction(() => window.__app?.editor.project.model3d);
await page.waitForTimeout(1500);
check("3D-Teil öffnet aus der Liste im 3D-CAD", await page.evaluate(() => document.body.classList.contains("mode-3d") || !document.querySelector("#ws3d").hidden));
await home();
await page.locator(".recent-card", { hasText: "Mindmap" }).nth(1).locator(".recent-open").dblclick();
await page.waitForFunction(() => window.__sm);
check("Ältere Mindmap öffnet mit ihrem Inhalt", await until(() => page.evaluate(() => JSON.stringify(window.__sm.doc.root).includes("Erste Idee"))));
await page.waitForTimeout(800);
await home();
check("Öffnen legt keine doppelten Einträge an", (await cards()).length === list.length, `${(await cards()).length} statt ${list.length}`);
// eine Datei von der Festplatte über „Öffnen“ im Bereich
const file = (await app.evaluate(() => globalThis.saved)).find((s) => /\.bkbcadx$/.test(s.path) && !/Probe/.test(s.path)).path;
copyFileSync(file, join(data, "Halter_links.bkbcadx"));
await page.goto(`${ONLINE}zeichnen.html`); await page.waitForTimeout(1200);
await page.click("#btn-new"); await page.waitForTimeout(200); await page.click("#btn-new-yes"); await page.waitForTimeout(700);
await page.setInputFiles("#file-open", join(data, "Halter_links.bkbcadx"));
await page.waitForTimeout(1500);
await home();
check("Geöffnete Datei steht mit ihrem Namen in der Liste", has(await cards(), "3D-CAD", "Halter links"), JSON.stringify(await cards()));
const before = (await cards()).length;
await page.locator(".recent-card").last().locator(".recent-acts button").last().click();
await page.click(".recent-dlg .recent-yes");
check("Eintrag entfernen", await until(async () => (await cards()).length === before - 1));

/* ---------- Links nach draußen ---------- */
await page.evaluate(() => { window.open("https://wa.me/?text=Hallo", "_blank", "noopener"); window.open("file:///etc/passwd"); });
await page.evaluate(() => { location.href = "whatsapp://send?text=Hallo"; });
await until(() => app.evaluate(() => globalThis.outside.length >= 2), 3000);
const outside = await app.evaluate(() => globalThis.outside);
check("WhatsApp öffnet außerhalb, Dateipfade nie", outside.length === 2 && outside.every((u) => /wa\.me|^whatsapp:/.test(u)), outside.join(" "));
check("Programm bleibt dabei auf seiner Seite", page.url().startsWith(ONLINE));

// Link von www.shop-bkb.de/cad: gleiche Seite, bleibt im Programm
const shop = app.waitForEvent("window");
await app.evaluate(({ clipboard, Menu }) => { clipboard.writeText("Komm dazu: https://www.shop-bkb.de/cad/kuehllast.html#probe"); Menu.getApplicationMenu().items[0].submenu.items[2].click(); });
const shopWindow = await shop; await shopWindow.waitForLoadState();
check("Link von shop-bkb.de/cad öffnet im Programm", shopWindow.url() === `${ONLINE}kuehllast.html#probe`, shopWindow.url());
await shopWindow.close();

/* ---------- Gemeinsam arbeiten: Programm mit einem Handy im Browser ---------- */
if (servers) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--no-sandbox", "--disable-features=LocalNetworkAccessChecks", ...flags] });
  const phone = await browser.newContext({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, ignoreHTTPSErrors: true, permissions: ["camera", "microphone"] });
  await phone.addInitScript(() => localStorage.setItem("bkbcadx.live.name", "Handy"));
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".wasm": "application/wasm" };
  await phone.route(`${ONLINE}**`, (route) => {
    const f = new URL(route.request().url()).pathname.split("/zeichnungsseite/")[1] || "index.html";
    return route.fulfill({ body: readFileSync(join(here, "..", "dist", f)), contentType: types[extname(f)] ?? "application/octet-stream" });
  });

  await page.goto(`${ONLINE}struktur.html`);
  await page.waitForFunction(() => window.__sm);
  await page.evaluate(() => { localStorage.setItem("bkbcadx.live.name", "PC"); document.querySelector("#sm-new-dialog")?.close(); });
  await page.click("#sm-live");
  await page.click("#live-create");
  await page.waitForSelector("#live-link-edit");
  const link = await page.inputValue("#live-link-edit");
  check("Einladungslink zeigt auf die Webseite", link.startsWith(`${ONLINE}struktur.html#live=`), link.split("#")[0]);
  await page.click("#live-dlg button[value=cancel]");
  const guest = await phone.newPage();
  await guest.goto(link);
  await guest.click("#live-join-go");
  check("Handy kommt über den Link in den Raum", await until(async () => /^2 von/.test(await page.textContent("#live-count"))));
  await page.evaluate(() => { const sm = window.__sm; sm.select(sm.doc.root.id); });
  await page.click("#sm-add-child");
  await page.keyboard.type("Vom Programm"); await page.keyboard.press("Enter");
  const shows = (p, t) => p.evaluate((t) => JSON.stringify(window.__sm.doc.root).includes(t), t);
  check("Änderung im Programm erscheint auf dem Handy", await until(() => shows(guest, "Vom Programm")));
  await shot(page, "programm-gemeinsam.png"); await shot(guest, "handy-gemeinsam.png");

  // Menü „Kopierten Link öffnen“
  const opened = app.waitForEvent("window");
  await app.evaluate(({ clipboard, Menu }, l) => { clipboard.writeText(`Komm dazu: ${l}`); Menu.getApplicationMenu().items[0].submenu.items[2].click(); }, link);
  const second = await opened; watch(second);
  await second.waitForLoadState();
  check("Kopierter Einladungslink öffnet im Programm", second.url().startsWith(`${ONLINE}struktur.html`), second.url().split("#")[0]);
  await second.close();

  // Kurzlink: hin und zurück über den Server (Anfrage mit Vorabprüfung des Browsers)
  const short = await page.evaluate(async () => {
    const api = "https://bkb-kurzlink.marcel-baumann1.workers.dev/s";
    const res = await fetch(api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ v: 1, iv: "abc", ct: "def" }) });
    const { id } = await res.json();
    return (await (await fetch(`${api}/${id}`)).json()).ct;
  }).catch((e) => String(e));
  check("Kurzlink speichern und laden", short === "def", short);

  // Besprechung mit Kamera
  await page.goto(`${ONLINE}besprechung.html`);
  await page.fill("#mt-title", "Probe"); await page.fill("#mt-name", "PC");
  await page.click("#mt-create"); await page.click("#mt-join");
  check("Besprechung startet im Programm", await page.waitForSelector(".mt-tile", { timeout: 10000 }).then(() => true, () => false));

  // Von der Startseite starten und steuern: eigenes Fenster, die Startseite bleibt offen
  await page.goto(`${ONLINE}index.html`);
  await page.fill("#hm-name", "PC");
  const room = app.waitForEvent("window");
  await page.click("#hm-start");
  const meeting = await room; watch(meeting);
  check("Startseite: Besprechung öffnet in eigenem Fenster", await meeting.waitForSelector("#mt-bar", { timeout: 10000 }).then(() => true, () => false));
  check("Startseite steuert das Mikrofon", await page.click('#hm-mic[aria-pressed="true"]', { timeout: 8000 }).then(() => until(() => meeting.evaluate(() => window.__meet().mic.enabled === false)), () => false));
  await shot(page, "programm-startseite-besprechung.png");
  const count = app.windows().length;
  await page.click("#hm-back"); await page.waitForTimeout(500);
  check("„Zur Besprechung“ öffnet kein weiteres Fenster", app.windows().length === count && !(await page.isVisible(".hm-note")));
  check("„Zur Besprechung“ holt das Fenster nach vorn", await app.evaluate(({ BrowserWindow }) => BrowserWindow.getFocusedWindow()?.webContents.getURL() ?? "").then((u) => process.platform !== "win32" || u.includes("besprechung.html")));
  await page.click("#hm-leave");
  check("Verlassen schließt das Fenster", await until(async () => meeting.isClosed()) && await page.isVisible("#hm-start"));
  await browser.close();
}

/* ---------- Beenden und neu starten: Daten sind noch da ---------- */
await page.goto(`${ONLINE}index.html`);
await page.evaluate(() => localStorage.setItem("probe-neustart", "da"));
await page.waitForTimeout(500);
await app.close();
app = await start(); page = await programWindow(app); watch(page);
await page.waitForLoadState();
check("Daten sind nach dem Neustart noch da", (await page.evaluate(() => localStorage.getItem("probe-neustart"))) === "da");
await app.close();
check("keine Fehler auf den Seiten", errors.length === 0, errors.join(" | "));
console.log(failed ? `\n${failed} Prüfung(en) mit Fehlern.` : "\nAlle Prüfungen bestanden.");
process.exit(failed ? 1 : 0);
