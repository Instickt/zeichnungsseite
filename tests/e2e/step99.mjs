// Browser-Prüfung Schritt 99: „Teilen“ per Link in allen Bereichen. Der Link trägt die Datei selbst hinter „#teilen=“;
// ein anderes Gerät (eigener Browser-Speicher) öffnet ihn nach Rückfrage als Kopie. Zu große Stände → als Datei.
import { launch, reporter, BASE } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.env.SHOTS ?? "test-results/share";
mkdirSync(OUT, { recursive: true });
const FIX = new globalThis.URL("./fixtures3d/", import.meta.url).pathname;
const browser = await launch();
const R = reporter();
process.on("uncaughtException", (e) => { console.log("Error " + e.message.split("\n")[0]); R.finish(); process.exit(1); });
const errors = [];
async function device() {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, acceptDownloads: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()));
  return { ctx, page };
}
const url = (f) => new globalThis.URL(f, BASE).href;

/** Teilen klicken, Link lesen */
async function shareLink(page, btn) {
  await page.click(btn);
  await page.waitForSelector("#share-dlg[open]");
  if (await page.isVisible("#share-too-big")) return null;
  return page.inputValue("#share-link");
}
/** Link auf „anderem Gerät“ öffnen und übernehmen */
async function receive(link, ready, open = true) {
  const d = await device();
  await d.page.goto(link);
  await d.page.waitForSelector(ready);
  await d.page.waitForSelector("#share-in[open]");
  if (open) await d.page.click("#share-in-open");
  return d;
}

// ---------- Mindmap ----------
{
  const a = await device();
  await a.page.goto(url("struktur.html"));
  await a.page.waitForFunction(() => window.__sm?.doc);
  if (await a.page.isVisible("#sm-new-dialog")) await a.page.click('[data-template="leer"]');
  await a.page.evaluate(() => { const d = JSON.parse(JSON.stringify(window.__sm.doc)); d.root.text = "Teiltest Mindmap"; d.root.children = [{ id: "k1", text: "Ast vom PC", children: [] }]; window.__sm.load(JSON.stringify(d)); });
  const link = await shareLink(a.page, "#sm-share");
  R.check("Mindmap: „Teilen“ zeigt Link mit #teilen=", !!link && link.includes("struktur.html#teilen="), link?.slice(0, 80));
  R.check("Mindmap: Fenster erklärt „Kopie vom aktuellen Stand“ und zeigt Hinweisbild", (await a.page.textContent("#share-dlg")).includes("Kopie vom aktuellen Stand") && (await a.page.locator("#share-dlg svg animateTransform").count()) > 0);
  await a.page.screenshot({ path: `${OUT}/teilen-1-link.png` });
  R.check("Mindmap: Mini-Datei ist der Hauptknopf, Link nur aufklappbar", await a.page.isVisible("#share-mini") && (await a.page.getAttribute("#share-mini", "class")).includes("primary") && !(await a.page.isVisible("#share-link")));
  const mdl = a.page.waitForEvent("download");
  await a.page.click("#share-mini");
  const md = await mdl;
  const miniPath = `${OUT}/${md.suggestedFilename()}`;
  (await import("node:fs")).copyFileSync(await md.path(), miniPath);
  const miniTxt = (await import("node:fs")).readFileSync(miniPath, "utf8");
  R.check("Mini-Datei: wenige KB, freundlich („Für dich geteilt“, „Jetzt öffnen“)", miniTxt.length < 20000 && miniTxt.includes("Für dich geteilt") && miniTxt.includes("Jetzt öffnen"), `${md.suggestedFilename()} ${miniTxt.length}`);
  {
    const m = await device();
    await m.page.goto("file://" + (await import("node:path")).resolve(miniPath));
    await m.page.waitForURL(/struktur\.html/, { timeout: 15000 });
    await m.page.waitForSelector("#share-in[open]");
    R.check("Mini-Datei antippen: öffnet die Seite mit der Rückfrage zur Kopie", await m.page.isVisible("#share-in-open"));
    await m.ctx.close();
  }
  // anderes Gerät: erst „Nicht öffnen“
  const b0 = await receive(link, "#sm-share", false);
  R.check("Empfänger: Rückfrage mit Dateiname", (await b0.page.textContent("#share-in-name")).includes(".json"));
  await b0.page.screenshot({ path: `${OUT}/teilen-2-empfangen.png` });
  const before = await b0.page.evaluate(() => window.__sm.doc.root.text);
  await b0.page.click("#share-in-cancel");
  R.check("„Nicht öffnen“: eigene Mindmap bleibt", (await b0.page.evaluate(() => window.__sm.doc.root.text)) === before && before !== "Teiltest Mindmap");
  R.check("Adresse danach ohne #teilen (Neuladen fragt nicht nochmal)", !(await b0.page.evaluate(() => location.hash)).includes("teilen"));
  await b0.ctx.close();
  const b = await receive(link, "#sm-share");
  await b.page.waitForFunction(() => window.__sm.doc.root.text === "Teiltest Mindmap");
  R.check("Mindmap: auf dem anderen Gerät geöffnet, Ast dabei", (await b.page.evaluate(() => window.__sm.doc.root.children.map((c) => c.text))).includes("Ast vom PC"));
  await b.page.reload();
  await b.page.waitForFunction(() => window.__sm?.doc);
  R.check("Mindmap: bleibt nach Neuladen gespeichert", (await b.page.evaluate(() => window.__sm.doc.root.text)) === "Teiltest Mindmap");
  // kaputter Link
  const c = await device();
  await c.page.goto(link.slice(0, link.length - 10));
  await c.page.waitForSelector("#sm-share");
  await c.page.waitForTimeout(500);
  R.check("Abgeschnittener Link: verständliche Meldung, nichts geöffnet", !(await c.page.isVisible("#share-in")) && (await c.page.textContent("body")).includes("unvollständig"));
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
  R.check("Zeichnung: Link erzeugt", !!link && link.includes("zeichnen.html#teilen="), String(link?.length));
  const b = await receive(link, "svg.drawing-svg");
  await b.page.waitForTimeout(500);
  const got = await b.page.evaluate(() => JSON.stringify([window.__app.editor.project.outline, window.__app.editor.project.model3d?.features]));
  let diff = ""; for (let i = 0; i < Math.max(got.length, sent.length); i++) if (got[i] !== sent[i]) { diff = `@${i}: ${sent.slice(i - 60, i + 60)} ≠ ${got.slice(i - 60, i + 60)}`; break; }
  R.check("Zeichnung: Kontur und 3D-Schritte auf dem anderen Gerät identisch", got === sent, diff);
  await Promise.all([a.ctx.close(), b.ctx.close()]);
}

// ---------- Leitungsplanung ----------
{
  const a = await device();
  await a.page.goto(url("planung.html"));
  await a.page.waitForSelector("#pl-panel section");
  await a.page.evaluate(() => window.__plan.editor.commit("Name", (p) => { p.meta.name = "Teiltest Halle"; }));
  const link = await shareLink(a.page, "#pl-share");
  R.check("Leitungsplanung: Link erzeugt", !!link && link.includes("planung.html#teilen="));
  const b = await receive(link, "#pl-panel section");
  await b.page.waitForFunction(() => window.__plan.editor.project.meta.name === "Teiltest Halle");
  R.check("Leitungsplanung: Projekt auf dem anderen Gerät", true);
  // mit Grundriss-Bild zu groß für einen Link → als Datei
  await a.page.click("#share-close");
  await a.page.setInputFiles("#pl-file-bg", "tests/e2e/assets/grundriss-eg.png");
  await a.page.waitForFunction(() => window.__plan.editor.page.background !== null);
  const small = await shareLink(a.page, "#pl-share");
  R.check("Kleiner Grundriss passt noch in den Link", !!small && small.length <= 60000, String(small?.length));
  await a.page.click("#share-close");
  // großes Foto (nicht komprimierbar) → zu groß
  await a.page.evaluate(() => { const bg = window.__plan.editor.page.background; let r = ""; const c = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; for (let i = 0; i < 300000; i++) r += c[(Math.random() * 64) | 0]; window.__plan.editor.assets[bg.assetId] = "data:image/png;base64," + r; });
  const big = await shareLink(a.page, "#pl-share");
  const len = await a.page.evaluate(() => JSON.stringify(window.__plan.editor.assets).length);
  if (big === null) {
    R.check("Zu groß für einen Link: Hinweis und „Als Datei speichern“", (await a.page.textContent("#share-dlg")).includes("zu groß") && await a.page.isVisible("#share-download"));
    await a.page.screenshot({ path: `${OUT}/teilen-3-zu-gross.png` });
    const dl = a.page.waitForEvent("download");
    await a.page.click("#share-download");
    R.check("„Als Datei speichern“ lädt die Projektdatei", (await dl).suggestedFilename().endsWith(".planung.json"));
  } else R.check("Kleines Bild passt noch in den Link", big.length <= 60000, `${big.length} / Bilddaten ${len}`);
  await Promise.all([a.ctx.close(), b.ctx.close()]);
}

// ---------- Baugruppe ----------
{
  const a = await device();
  await a.page.goto(url("baugruppe.html"));
  await a.page.waitForFunction(() => window.__asm?.doc);
  await a.page.evaluate(() => { window.__asm.doc.title = "Teiltest Baugruppe"; });
  const link = await shareLink(a.page, "#asm-share");
  R.check("Baugruppe: Link erzeugt", !!link && link.includes("baugruppe.html#teilen="));
  const b = await receive(link, "#asm-share");
  await b.page.waitForFunction(() => window.__asm.doc.title === "Teiltest Baugruppe");
  R.check("Baugruppe: auf dem anderen Gerät geöffnet", true);
  await Promise.all([a.ctx.close(), b.ctx.close()]);
}

// ---------- Kühllast ----------
{
  const a = await device();
  await a.page.goto(url("kuehllast.html"));
  await a.page.waitForFunction(() => window.__kl?.input);
  await a.page.evaluate(() => { window.__kl.input.area = 42; window.__kl.input.height = 3; });
  const link = await shareLink(a.page, "#kl-share");
  R.check("Kühllast: Link erzeugt", !!link && link.includes("kuehllast.html#teilen="));
  const b = await receive(link, "#kl-share");
  await b.page.waitForFunction(() => window.__kl.input.area === 42);
  R.check("Kühllast: Eingaben auf dem anderen Gerät", (await b.page.evaluate(() => window.__kl.input.height)) === 3);
  await Promise.all([a.ctx.close(), b.ctx.close()]);
}

R.check("Keine Fehler in der Konsole", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
