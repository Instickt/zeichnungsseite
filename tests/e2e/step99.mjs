// Browser-Prüfung Schritt 99: „Teilen“ in allen Bereichen nur noch per kurzem Link (verschlüsselt auf dem eigenen
// Server – hier nachgestellt). Der Empfänger sieht erst eine Vorschau; erst „Übernehmen“ setzt sie, „Verwerfen“
// stellt den alten Stand wieder her.
import { launch, reporter, BASE } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.env.SHOTS ?? "test-results/share";
mkdirSync(OUT, { recursive: true });
const FIX = new globalThis.URL("./fixtures3d/", import.meta.url).pathname;
const browser = await launch();
const R = reporter();
process.on("uncaughtException", (e) => { console.log("Error " + e.message.split("\n")[0]); R.finish(); process.exit(1); });
const errors = [];
// nachgestellter Kurzlink-Server (der echte ist von hier nicht erreichbar)
const store = new Map();
const API = "https://bkb-kurzlink.marcel-baumann1.workers.dev/s**";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "content-type,accept" };
async function device(mobile = false) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1400, height: 900 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
  await ctx.route(API, async (r) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    if (req.method() === "POST") {
      const body = req.postData() ?? "";
      if (body.length > 300000) return r.fulfill({ status: 413, headers: cors, body: "zu groß" });
      const id = "Id" + String(store.size).padStart(6, "0"); store.set(id, body);
      return r.fulfill({ status: 201, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    }
    const id = req.url().split("/").pop();
    return store.has(id) ? r.fulfill({ status: 200, headers: { ...cors, "Content-Type": "application/json" }, body: store.get(id) }) : r.fulfill({ status: 404, headers: cors, body: "" });
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/favicon|Failed to load resource|WebGL|GPU stall/.test(m.text()) && errors.push(m.text()));
  return { ctx, page };
}
const url = (f) => new globalThis.URL(f, BASE).href;

/** Teilen klicken, kurzen Link erstellen, Link lesen */
async function shareLink(page, btn) {
  await page.click(btn);
  await page.waitForSelector("#share-dlg[open]");
  await page.click("#share-short");
  await page.waitForSelector("#share-link, #share-short-err");
  if (await page.isVisible("#share-short-err")) return null;
  const l = await page.inputValue("#share-link");
  return l;
}
/** Link auf „anderem Gerät“ öffnen: Vorschau, dann übernehmen */
async function receive(link, ready, take = true) {
  const d = await device();
  await d.page.goto(link);
  await d.page.waitForSelector(ready);
  await d.page.waitForSelector("#share-in[open]");
  if (take) { await d.page.click("#share-in-open"); await d.page.waitForSelector("#share-preview"); await d.page.click("#share-preview-ok"); }
  return d;
}

// ---------- Mindmap: ausführlich ----------
{
  const a = await device();
  await a.page.goto(url("struktur.html"));
  await a.page.waitForFunction(() => window.__sm?.doc);
  if (await a.page.isVisible("#sm-new-dialog")) await a.page.click('[data-template="leer"]');
  await a.page.evaluate(() => { const d = JSON.parse(JSON.stringify(window.__sm.doc)); d.root.text = "Teiltest Mindmap"; d.root.children = [{ id: "k1", text: "Ast vom PC", children: [] }]; window.__sm.load(JSON.stringify(d)); });
  await a.page.click("#sm-share");
  await a.page.waitForSelector("#share-dlg[open]");
  R.check("Teilen-Fenster: nur „Kurzen Link erstellen“ – keine Mini-Datei, kein langer Link", await a.page.isVisible("#share-short") && (await a.page.locator("#share-mini, .share-linkbox, #share-download, #share-file").count()) === 0 && !(await a.page.isVisible("#share-link")));
  R.check("Teilen-Fenster: erklärt Vorschau, Kopie und Verschlüsselung", (await a.page.textContent("#share-dlg")).includes("Vorschau") && (await a.page.textContent("#share-dlg")).includes("verschlüsselt") && (await a.page.locator("#share-dlg svg animateTransform").count()) > 0);
  await a.page.click("#share-close");
  const link = await shareLink(a.page, "#sm-share");
  await a.page.screenshot({ path: `${OUT}/teilen-1-kurzlink.png` });
  R.check("Mindmap: kurzer Link (unter 120 Zeichen) auf struktur.html#k=", !!link && link.length < 120 && link.includes("struktur.html#k="), link ?? "");
  R.check("Server bekommt nur verschlüsselte Daten", [...store.values()].every((v) => !v.includes("Teiltest") && !v.includes(link.split(".").pop())));
  // anderes Gerät mit eigener Mindmap: erst Vorschau
  const b = await device();
  await b.page.goto(url("struktur.html"));
  await b.page.waitForFunction(() => window.__sm?.doc);
  if (await b.page.isVisible("#sm-new-dialog")) await b.page.click('[data-template="leer"]');
  await b.page.evaluate(() => { const d = JSON.parse(JSON.stringify(window.__sm.doc)); d.root.text = "Meine eigene"; d.root.children = [{ id: "m1", text: "Mein Ast", children: [] }]; window.__sm.load(JSON.stringify(d)); });
  await b.page.waitForTimeout(600);
  await b.page.goto("about:blank"); await b.page.goto(link);
  await b.page.waitForSelector("#share-in[open]");
  R.check("Empfänger: Rückfrage mit Dateiname, Hinweis auf Vorschau", (await b.page.textContent("#share-in-name")).includes(".json") && (await b.page.textContent("#share-in")).includes("Vorschau"));
  await b.page.screenshot({ path: `${OUT}/teilen-2-rueckfrage.png` });
  R.check("Adresse danach ohne #k (Neuladen fragt nicht nochmal)", !(await b.page.evaluate(() => location.hash)).includes("k="));
  await b.page.click("#share-in-open");
  await b.page.waitForSelector("#share-preview");
  await b.page.waitForFunction(() => window.__sm.doc.root.text === "Teiltest Mindmap");
  R.check("Vorschau: geteilter Stand sichtbar, Leiste „Übernehmen / Verwerfen“", await b.page.isVisible("#share-preview-ok") && await b.page.isVisible("#share-preview-drop"));
  R.check("Vorschau gelblich: Arbeitsfläche gelb eingefärbt", await b.page.evaluate(() => { const t = document.getElementById("share-preview-tint"); const r = t?.getBoundingClientRect(); return !!t && r.width > 300 && r.height > 300 && getComputedStyle(t).backgroundColor.includes("255, 209, 102"); }));
  await b.page.screenshot({ path: `${OUT}/teilen-3-vorschau.png` });
  await b.page.click("#share-preview-drop");
  await b.page.waitForFunction(() => window.__sm.doc.root.text === "Meine eigene");
  R.check("„Abbrechen“: eigene Mindmap wieder da, Leiste und Gelb weg", (await b.page.evaluate(() => window.__sm.doc.root.children.map((c) => c.text).join())) === "Mein Ast" && !(await b.page.isVisible("#share-preview")) && !(await b.page.$("#share-preview-tint")));
  // nochmal: übernehmen
  await b.page.goto("about:blank"); await b.page.goto(link);
  await b.page.waitForSelector("#share-in[open]");
  await b.page.click("#share-in-open");
  await b.page.waitForSelector("#share-preview");
  await b.page.click("#share-preview-ok");
  await b.page.waitForFunction(() => window.__sm.doc.root.text === "Teiltest Mindmap");
  await b.page.waitForTimeout(600);
  await b.page.reload();
  await b.page.waitForFunction(() => window.__sm?.doc);
  R.check("„Übernehmen“: bleibt nach Neuladen", (await b.page.evaluate(() => window.__sm.doc.root.text)) === "Teiltest Mindmap");
  // gelöschter Link
  const c = await device();
  await c.page.goto(link.replace(/#k=\w+/, "#k=ZZZZZZZZZZ"));
  await c.page.waitForSelector("#sm-share");
  await c.page.waitForTimeout(800);
  R.check("Gelöschter Link: verständliche Meldung, nichts geöffnet", !(await c.page.isVisible("#share-in")) && (await c.page.textContent("body")).includes("nicht mehr vorhanden"));
  await Promise.all([a.ctx.close(), b.ctx.close(), c.ctx.close()]);
}

// ---------- 2D-Zeichnung / 3D ----------
{
  const a = await device();
  await a.page.goto(url("zeichnen.html"));
  await a.page.waitForSelector("svg.drawing-svg");
  await a.page.setInputFiles("#file-open", FIX + "gehaeuse-3d.zeichnung.json");
  await a.page.waitForTimeout(500);
  const sent = await a.page.evaluate(() => JSON.stringify([window.__app.editor.project.outline, window.__app.editor.project.model3d?.features]));
  const link = await shareLink(a.page, "#btn-share");
  R.check("Zeichnung: kurzer Link auf zeichnen.html#k=", !!link && link.includes("zeichnen.html#k=") && link.length < 120, String(link));
  const b = await receive(link, "svg.drawing-svg");
  await b.page.waitForTimeout(500);
  const got = await b.page.evaluate(() => JSON.stringify([window.__app.editor.project.outline, window.__app.editor.project.model3d?.features]));
  R.check("Zeichnung: Kontur und 3D-Schritte auf dem anderen Gerät identisch", got === sent);
  await Promise.all([a.ctx.close(), b.ctx.close()]);
}

// ---------- Leitungsplanung ----------
{
  const a = await device();
  await a.page.goto(url("planung.html"));
  await a.page.waitForSelector("#pl-panel section");
  await a.page.evaluate(() => window.__plan.editor.commit("Name", (p) => { p.meta.name = "Teiltest Halle"; }));
  const link = await shareLink(a.page, "#pl-share");
  R.check("Leitungsplanung: kurzer Link", !!link && link.includes("planung.html#k="));
  const b = await receive(link, "#pl-panel section");
  await b.page.waitForFunction(() => window.__plan.editor.project.meta.name === "Teiltest Halle");
  R.check("Leitungsplanung: Projekt nach Übernehmen auf dem anderen Gerät", true);
  await a.page.click("#share-close");
  // mit Grundriss-Bild: geht auch per kurzem Link
  await a.page.setInputFiles("#pl-file-bg", "tests/e2e/assets/grundriss-eg.png");
  await a.page.waitForFunction(() => window.__plan.editor.page.background !== null);
  const withBg = await shareLink(a.page, "#pl-share");
  R.check("Mit Grundriss-Bild: auch kurzer Link", !!withBg && withBg.length < 120, String(withBg));
  await a.page.click("#share-close");
  // riesiges Foto → Server lehnt ab → klare Meldung im Fenster
  await a.page.evaluate(() => { const bg = window.__plan.editor.page.background; let r = ""; const c = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; for (let i = 0; i < 400000; i++) r += c[(Math.random() * 64) | 0]; window.__plan.editor.assets[bg.assetId] = "data:image/png;base64," + r; });
  const big = await shareLink(a.page, "#pl-share");
  R.check("Zu groß: Meldung im Fenster", big === null && (await a.page.textContent("#share-short-err")).includes("zu groß"), await a.page.textContent("#share-dlg"));
  await Promise.all([a.ctx.close(), b.ctx.close()]);
}

// ---------- Baugruppe ----------
{
  const a = await device();
  await a.page.goto(url("baugruppe.html"));
  await a.page.waitForFunction(() => window.__asm?.doc);
  await a.page.evaluate(() => { window.__asm.doc.title = "Teiltest Baugruppe"; });
  const link = await shareLink(a.page, "#asm-share");
  R.check("Baugruppe: kurzer Link", !!link && link.includes("baugruppe.html#k="));
  const b = await receive(link, "#asm-share");
  await b.page.waitForFunction(() => window.__asm.doc.title === "Teiltest Baugruppe");
  R.check("Baugruppe: nach Übernehmen auf dem anderen Gerät", true);
  await Promise.all([a.ctx.close(), b.ctx.close()]);
}

// ---------- Kühllast (+ Handy) ----------
{
  const a = await device();
  await a.page.goto(url("kuehllast.html"));
  await a.page.waitForFunction(() => window.__kl?.input);
  await a.page.evaluate(() => { window.__kl.input.area = 42; window.__kl.input.height = 3; });
  const link = await shareLink(a.page, "#kl-share");
  R.check("Kühllast: kurzer Link", !!link && link.includes("kuehllast.html#k="));
  const b = await receive(link, "#kl-share");
  await b.page.waitForFunction(() => window.__kl.input.area === 42);
  R.check("Kühllast: Eingaben auf dem anderen Gerät", (await b.page.evaluate(() => window.__kl.input.height)) === 3);
  // Handy: Rückfrage und Vorschau-Leiste bedienbar
  const m = await device(true);
  await m.page.goto(link);
  await m.page.waitForSelector("#share-in[open]");
  await m.page.tap("#share-in-open");
  await m.page.waitForSelector("#share-preview");
  await m.page.waitForFunction(() => window.__kl.input.area === 42);
  const box = await m.page.evaluate(() => { const r = document.getElementById("share-preview-ok").getBoundingClientRect(); return { top: r.top, h: r.height, w: innerWidth, right: r.right }; });
  R.check("Handy: Vorschau-Leiste oben sichtbar, Knöpfe groß genug", box.top > 40 && box.h >= 44 && box.right <= box.w, JSON.stringify(box));
  await m.page.screenshot({ path: `${OUT}/teilen-4-vorschau-handy.png` });
  await m.page.tap("#share-preview-ok");
  R.check("Handy: Übernehmen schließt die Leiste", !(await m.page.isVisible("#share-preview")));
  await Promise.all([a.ctx.close(), b.ctx.close(), m.ctx.close()]);
}

R.check("Keine Fehler in der Konsole", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
