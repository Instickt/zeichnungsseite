// Browser-Prüfung Schritt 100: Teilen mit Zusammenführen (Mindmap: gleiche Pfade; Baugruppe: Block daneben,
// gleiche Teile erkannt) und Leitungsplanung: 3D-Ansicht für Kunden (Abfrage Firma/Projekt/Logo, nur ansehen,
// „erstellt mit bkbCAD X“, Umgebung ein/aus, Maße am Wanddurchbruch, Datei ohne Internet).
import { launch, reporter, BASE } from "./helpers.mjs";
import { mkdirSync, readFileSync } from "node:fs";
const OUT = process.env.SHOTS ?? "test-results/share";
mkdirSync(OUT, { recursive: true });
const browser = await launch();
const R = reporter();
process.on("uncaughtException", (e) => { console.log("Error " + e.message.split("\n")[0]); R.finish(); process.exit(1); });
const errors = [];
async function device(perm = false) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, acceptDownloads: true });
  if (perm) await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/favicon|Failed to load resource|WebGL|GPU stall/.test(m.text()) && errors.push(m.text()));
  return { ctx, page };
}
const url = (f) => new globalThis.URL(f, BASE).href;
async function shareLink(page, btn) {
  await page.click(btn);
  await page.waitForSelector("#share-dlg[open]");
  if (await page.isVisible("#share-too-big")) return null;
  const l = await page.inputValue("#share-link");
  await page.click("#share-close");
  return l;
}

// ---------- Mindmap ----------
{
  const mk = (root, kids) => ({ id: "r" + Math.random(), text: root, children: kids.map(([t, k = []]) => ({ id: Math.random().toString(36).slice(2), text: t, children: k.map((x) => ({ id: Math.random().toString(36).slice(2), text: x, children: [] })) })) });
  const a = await device();
  await a.page.goto(url("struktur.html"));
  await a.page.waitForFunction(() => window.__sm?.doc);
  if (await a.page.isVisible("#sm-new-dialog")) await a.page.click('[data-template="leer"]');
  await a.page.evaluate((d) => window.__sm.load(JSON.stringify({ version: 1, title: "x", view: "mindmap", root: d })), mk("projekt  halle 3", [["Kälte", ["rohre", "Verflüssiger"]], ["Kunde", ["Angebot"]]]));
  const link = await shareLink(a.page, "#sm-share");
  const b = await device();
  await b.page.goto(url("struktur.html"));
  await b.page.waitForFunction(() => window.__sm?.doc);
  if (await b.page.isVisible("#sm-new-dialog")) await b.page.click('[data-template="leer"]');
  await b.page.evaluate((d) => window.__sm.load(JSON.stringify({ version: 1, title: "x", view: "mindmap", root: d })), mk("Projekt Halle 3", [["Kälte", ["Verdampfer", "Rohre"]], ["Elektrik"], ["Termine"]]));
  await b.page.goto("about:blank"); await b.page.goto(link);
  await b.page.waitForSelector("#share-in[open]");
  R.check("Mindmap: bei vorhandener Mindmap „Zusammenführen (empfohlen)“ angeboten", (await b.page.textContent("#share-in-merge")).includes("Zusammenführen") && (await b.page.textContent("#share-in-open")) === "Ersetzen");
  await b.page.screenshot({ path: `${OUT}/zusammen-1-mindmap-frage.png` });
  await b.page.click("#share-in-merge");
  await b.page.waitForFunction(() => window.__sm.doc.root.children.length === 4);
  const tree = await b.page.evaluate(() => { const out = []; const w = (t, d) => { out.push("-".repeat(d) + t.text + (t.fresh ? "*" : "")); t.children.forEach((c) => w(c, d + 1)); }; w(window.__sm.doc.root, 0); return out; });
  R.check("Mindmap: gleiche Pfade zusammengelegt, Neues an passender Stelle", JSON.stringify(tree) === JSON.stringify(["Projekt Halle 3", "-Kälte", "--Verdampfer", "--Rohre", "--Verflüssiger*", "-Elektrik", "-Termine", "-Kunde*", "--Angebot"]), JSON.stringify(tree));
  R.check("Mindmap: neue Äste grün umrandet", (await b.page.locator(".sm-node.sm-fresh").count()) === 2);
  await b.page.screenshot({ path: `${OUT}/zusammen-2-mindmap-ergebnis.png` });
  R.check("Knopf „… gesehen“ sichtbar", await b.page.isVisible("#sm-fresh-seen"));
  await b.page.click("#sm-fresh-seen");
  R.check("„Gesehen“: Markierung weg", (await b.page.locator(".sm-node.sm-fresh").count()) === 0 && !(await b.page.isVisible("#sm-fresh-seen")));
  await b.page.keyboard.press("Control+z");
  await b.page.keyboard.press("Control+z");
  R.check("Strg+Z nimmt das Zusammenführen zurück", (await b.page.evaluate(() => window.__sm.doc.root.children.length)) === 3);
  await Promise.all([a.ctx.close(), b.ctx.close()]);
}

// ---------- Baugruppe ----------
async function addStd(page, kind, size) {
  const n = await page.evaluate(() => window.__asm.doc.parts.length);
  await page.click("#asm-lib");
  await page.click(`.asm-lib-kind[data-kind="${kind}"]`);
  if (size) await page.selectOption("#asm-lib-size", size);
  await page.click("#asm-lib-ok");
  await page.waitForFunction((n) => window.__asm.doc.parts.length === n + 1 && !window.__asm.busy, n, { timeout: 60000 });
}
{
  const a = await device();
  await a.page.goto(url("baugruppe.html"));
  await a.page.waitForFunction(() => window.__asm?.doc);
  await addStd(a.page, "ISO4032", "M6");
  await addStd(a.page, "ISO4032", "M8");
  const link = await shareLink(a.page, "#asm-share");
  R.check("Baugruppe: Link erzeugt", !!link);
  const b = await device();
  await b.page.goto(url("baugruppe.html"));
  await b.page.waitForFunction(() => window.__asm?.doc);
  await addStd(b.page, "ISO7089");
  const oldBox = await b.page.evaluate(() => { const bx = window.__asm.viewer.bounds(); return { maxX: bx.max.x, minZ: bx.min.z }; });
  await b.page.waitForTimeout(800); // Autospeicher
  await b.page.goto("about:blank"); await b.page.goto(link);
  await b.page.waitForFunction(() => window.__asm?.doc);
  await b.page.waitForSelector("#share-in[open]");
  R.check("Baugruppe: „Zu meiner Baugruppe hinzufügen (empfohlen)“ angeboten", (await b.page.textContent("#share-in-merge")).includes("hinzufügen"));
  await b.page.click("#share-in-merge");
  await b.page.waitForFunction(() => window.__asm.doc.parts.length === 3 && !window.__asm.busy, null, { timeout: 60000 });
  await b.page.waitForTimeout(300);
  const boxes = await b.page.evaluate(() => window.__asm.doc.parts.map((p) => { const bx = window.__asm.viewer.partBox(p.id); return { name: p.name, minX: bx.min.x, maxX: bx.max.x, minZ: bx.min.z }; }));
  const newer = boxes.slice(1);
  R.check("Baugruppe: neue Teile als Block rechts daneben, ohne Überschneidung, gleiche Bodenhöhe", newer.every((x) => x.minX > oldBox.maxX && Math.abs(Math.min(...newer.map((y) => y.minZ)) - oldBox.minZ) < 1), JSON.stringify({ oldBox, boxes }));
  await b.page.screenshot({ path: `${OUT}/zusammen-3-baugruppe.png` });
  // zurückschicken: dieselbe Baugruppe → nichts doppelt
  const back = await shareLink(b.page, "#asm-share");
  await a.page.waitForTimeout(800);
  await a.page.goto("about:blank"); await a.page.goto(back);
  await a.page.waitForFunction(() => window.__asm?.doc);
  await a.page.waitForSelector("#share-in[open]");
  await a.page.click("#share-in-merge");
  await a.page.waitForFunction(() => window.__asm.doc.parts.length >= 3 && !window.__asm.busy, null, { timeout: 60000 });
  await a.page.waitForTimeout(300);
  R.check("Baugruppe zurück an den Absender: gleiche Teile nicht doppelt (2 eigene + 1 neue)", (await a.page.evaluate(() => window.__asm.doc.parts.length)) === 3);
  await Promise.all([a.ctx.close(), b.ctx.close()]);
}

// ---------- Leitungsplanung: 3D-Ansicht für Kunden ----------
{
  const a = await device(true);
  await a.page.goto(url("planung.html"));
  await a.page.waitForSelector("#pl-panel section");
  await a.page.setInputFiles("#pl-file-open", "tests/e2e/assets/kundenansicht.planung.json");
  await a.page.waitForFunction(() => window.__plan.editor.project.meta.name === "Halle 3");
  await a.page.click("#pl-3d-open", { force: true });
  await a.page.waitForFunction(() => window.__plan.view3d.info().open && !window.__plan.view3d.info().busy);
  const info = await a.page.evaluate(() => window.__plan.view3d.info());
  const wd = info.markers.find((m) => m.kind === "wand");
  R.check("3D: Wanddurchgang mit Höhe ab Boden und Abstand von der Kante", !!wd && /2,4\d m ab Boden/.test(wd.text) && wd.text.includes("2,00 m ab Kante"), JSON.stringify(info.markers));
  R.check("3D: Maßlinien-Beschriftung ↕ 2,4x m und ↔ 2,00 m", info.dims.some((d) => d.kind === "hoehe" && /2,4\d/.test(d.text)) && info.dims.some((d) => d.kind === "kante" && d.text.includes("2,00")), JSON.stringify(info.dims));
  R.check("3D: Umgebung zuerst aus, Knopf da", info.envOn === false && await a.page.isVisible("#pl-3d-env"));
  await a.page.click("#pl-3d-env");
  R.check("3D: Umgebung eingeblendet", (await a.page.evaluate(() => window.__plan.view3d.info().envOn)) === true && (await a.page.textContent("#pl-3d-env")) === "Umgebung ausblenden");
  await a.page.screenshot({ path: `${OUT}/kunde-1-umgebung-masse.png` });
  await a.page.click("#pl-3d-share");
  await a.page.waitForSelector("#cs-dlg[open]");
  R.check("Kunden teilen: erst Abfrage, Projektname vorausgefüllt", (await a.page.inputValue("#cs-project")) === "Halle 3" && await a.page.isVisible("#cs-company") && await a.page.isVisible("#cs-logo-pick"));
  await a.page.fill("#cs-company", "Muster Kälte GmbH");
  await a.page.fill("#cs-contact", "Herr Beispiel, 0123 456");
  await a.page.setInputFiles("#cs-logo-file", "tests/e2e/assets/hallenplan.png");
  await a.page.waitForFunction(() => document.querySelector("#cs-logo-on")?.checked);
  await a.page.screenshot({ path: `${OUT}/kunde-2-abfrage.png` });
  await a.page.click("#cs-go");
  await a.page.waitForSelector("#share-link", { state: "attached" });
  const link = await a.page.inputValue("#share-link");
  // ---- kurzer Link: Speicherdienst nachgestellt (der echte ist von hier nicht erreichbar) ----
  const blobs = new Map();
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "content-type,accept", "Access-Control-Expose-Headers": "Location, X-jsonblob" };
  const mockStore = async (ctx) => ctx.route("https://jsonblob.com/api/jsonBlob**", async (r) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    if (req.method() === "POST") { const id = "1234567890" + blobs.size; blobs.set(id, req.postData()); return r.fulfill({ status: 201, headers: { ...cors, "Content-Type": "application/json", Location: `https://jsonblob.com/api/jsonBlob/${id}`, "X-jsonblob": id }, body: req.postData() }); }
    const id = req.url().split("/").pop();
    return blobs.has(id) ? r.fulfill({ status: 200, headers: { ...cors, "Content-Type": "application/json" }, body: blobs.get(id) }) : r.fulfill({ status: 404, headers: cors, body: "" });
  });
  if (!(await a.page.isVisible("#cs-short"))) {
    console.log("SKIP Kurzer Link: abgeschaltet, bis ein eigener Speicher eingerichtet ist");
    R.check("Ohne Kurzlink: Mini-Datei ist der Hauptknopf", (await a.page.getAttribute("#cs-mini", "class")).includes("primary"));
  } else {
  await a.ctx.route("https://jsonblob.com/api/jsonBlob**", (r) => r.abort());
  await a.page.click("#cs-short");
  await a.page.waitForSelector("#cs-short-err");
  R.check("Kurzer Link geht nicht: Grund steht sichtbar im Fenster, Knopf „Nochmal versuchen“", await a.page.isVisible("#cs-short-err") && (await a.page.textContent("#cs-short")) === "Nochmal versuchen", await a.page.textContent("#cs-short-err"));
  await a.ctx.unroute("https://jsonblob.com/api/jsonBlob**");
  await mockStore(a.ctx);
  R.check("Kurzer Link: Hauptknopf mit offener Erklärung (verschlüsselt, Dienst genannt)", await a.page.isVisible("#cs-short") && (await a.page.textContent("#cs-short-note")).includes("verschlüsselt") && (await a.page.textContent("#cs-short-note")).includes("jsonblob.com"));
  await a.page.click("#cs-short");
  await a.page.waitForSelector("#cs-short-link");
  const shortLink = await a.page.inputValue("#cs-short-link");
  const stored = [...blobs.values()][0] ?? "";
  R.check("Kurzer Link: unter 120 Zeichen", shortLink.length < 120 && shortLink.includes("ansicht.html#k="), `${shortLink.length}: ${shortLink}`);
  R.check("Kurzer Link: Dienst bekommt nur verschlüsselte Daten (kein Projektname, kein Schlüssel)", stored.length > 50 && !stored.includes("Halle") && !stored.includes(shortLink.split(".").pop()), stored.slice(0, 80));
  {
    const k = await device();
    await mockStore(k.ctx);
    await k.page.goto(shortLink);
    await k.page.waitForFunction(() => window.__ansicht?.view3d.info().open && !window.__ansicht.view3d.info().busy, null, { timeout: 30000 });
    R.check("Kurzer Link öffnet beim Kunden die 3D-Ansicht", (await k.page.evaluate(() => window.__ansicht.view3d.info().walls)) === 4 && (await k.page.textContent("#pl-3d-sub")).includes("Halle 3"));
    await k.page.goto("about:blank");
    await k.page.goto(shortLink.replace(/#k=\w+/, "#k=9999999999"));
    await k.page.waitForSelector(".ansicht-msg");
    R.check("Gelöschter Kurzlink: verständliche Meldung", (await k.page.textContent(".ansicht-msg")).includes("nicht mehr vorhanden"));
    await k.ctx.close();
  }
  }
  R.check("Kunden-Link zeigt auf ansicht.html", link.includes("ansicht.html#teilen="), link.slice(0, 90));
  // Mini-Datei statt langem Link
  const mdl = a.page.waitForEvent("download");
  await a.page.click("#cs-mini");
  const md = await mdl;
  const miniPath = `${OUT}/mini-${md.suggestedFilename()}`;
  (await import("node:fs")).copyFileSync(await md.path(), miniPath);
  const miniTxt = readFileSync(miniPath, "utf8");
  R.check("Mini-Datei: klein (unter 20 KB), enthält den Link", miniTxt.length < 20000 && miniTxt.includes(link.replace(/&/g, "&amp;")), String(miniTxt.length));
  const mo = await device();
  // wie in WhatsApp: Sprünge auf eine andere Seite sind nicht möglich – nur Nachladen von Skripten
  await mo.ctx.route("**/*", (r) => (r.request().resourceType() === "document" && !r.request().url().startsWith("file:") ? r.abort() : r.continue()));
  await mo.page.goto("file://" + (await import("node:path")).resolve(miniPath));
  await mo.page.screenshot({ path: `${OUT}/kunde-6-mini-datei.png` });
  R.check("Mini-Datei: zeigt Projekt und Knopf", (await mo.page.textContent("h1")) === "Halle 3" && await mo.page.isVisible("#go"));
  await mo.page.waitForFunction(() => window.__ansicht?.view3d.info().open && !window.__ansicht.view3d.info().busy, null, { timeout: 30000 });
  R.check("Mini-Datei: 3D-Ansicht startet direkt in der Datei (ohne Seitenwechsel)", (await mo.page.evaluate(() => window.__ansicht.view3d.info().walls)) === 4 && mo.page.url().startsWith("file:") && !(await mo.page.isVisible("#mini")));
  await mo.ctx.close();
  if (await a.page.isVisible("#share-close")) await a.page.click("#share-close");
  // Kunde
  const c = await device();
  await c.page.goto(link);
  await c.page.waitForFunction(() => window.__ansicht?.view3d.info().open && !window.__ansicht.view3d.info().busy, null, { timeout: 30000 });
  const ci = await c.page.evaluate(() => window.__ansicht.view3d.info());
  R.check("Kunde: 3D-Ansicht offen mit Wänden und Wanddurchgang samt Maßen", ci.walls === 4 && ci.markers.some((m) => /2,4\d m ab Boden/.test(m.text)));
  R.check("Kunde: links Schalter „Beschriftung“ (aus) und „Bemaßung“ (an)", await c.page.isVisible("#pl-3d-show") && !(await c.page.isChecked("#pl-3d-labels")) && await c.page.isChecked("#pl-3d-dims") && ci.labelsOn === false && ci.dimsOn === true);
  R.check("Kunde: oranges Schild aus, Maße sichtbar", ci.markers.every((m) => !m.visible) && ci.dims.some((d) => d.visible), JSON.stringify([ci.markers, ci.dims]));
  await c.page.screenshot({ path: `${OUT}/kunde-5-schalter.png` });
  await c.page.click("#pl-3d-labels");
  await c.page.click("#pl-3d-dims");
  const ci2 = await c.page.evaluate(() => window.__ansicht.view3d.info());
  R.check("Kunde: Beschriftung einschaltbar, Bemaßung ausschaltbar", ci2.markers.some((m) => m.visible) && ci2.dims.every((d) => !d.visible), JSON.stringify([ci2.markers, ci2.dims]));
  await c.page.click("#pl-3d-labels");
  await c.page.click("#pl-3d-dims");
  R.check("Kunde: Umgebung beim Öffnen an, abschaltbar", ci.envOn === true && await c.page.isVisible("#pl-3d-env"));
  R.check("Kunde: kein Schließen, kein Teilen, kein Menüband (nur ansehen)", !(await c.page.isVisible("#pl-3d-close")) && !(await c.page.isVisible("#pl-3d-share")) && (await c.page.locator(".bkb-bar").count()) === 0);
  await c.page.keyboard.press("Escape");
  R.check("Kunde: Esc schließt die Ansicht nicht", await c.page.evaluate(() => window.__ansicht.view3d.info().open));
  R.check("Kunde: Logo kommt verkleinert an und wird gezeigt", await c.page.evaluate(() => { const i = document.querySelector("#ansicht-company img"); return !!i && i.complete && i.naturalWidth > 0 && i.naturalWidth <= 160; }));
  R.check("Kunde: Plan im Link verkleinert (kurze Kennungen)", await c.page.evaluate(() => window.__ansicht.page.elements.every((e) => e.id.length <= 3)));
  R.check("Kunden teilen: Link bleibt kurz", link.length < 12000, String(link.length));
  R.check("Kunde: Projekt und Firma oben", (await c.page.textContent("#pl-3d-sub")).includes("Halle 3") && (await c.page.textContent("#ansicht-company")).includes("Muster Kälte GmbH"));
  R.check("Kunde: unten links dezent „erstellt mit bkbCAD X“", (await c.page.textContent("#ansicht-made")).includes("erstellt mit") && (await c.page.textContent("#ansicht-made")).includes("bkbCAD X"));
  R.check("Kunde: Notiz nicht mitgeschickt", !(await c.page.evaluate(() => JSON.stringify(window.__ansicht.page))).includes("Geheime Notiz"));
  await c.page.screenshot({ path: `${OUT}/kunde-3-ansicht.png` });
  await c.page.click("#pl-3d-env");
  R.check("Kunde: Umgebung ausgeschaltet", (await c.page.evaluate(() => window.__ansicht.view3d.info().envOn)) === false);
  // Datei (mit Grundriss) – die Offline-Datei gibt es nur im gebauten Stand (npm run build), nicht im Entwicklungsserver
  const built = await a.page.request.get(new globalThis.URL("ansicht-standalone.js", BASE).href).then((r) => r.ok() && /javascript/.test(r.headers()["content-type"] ?? "")).catch(() => false);
  if (!built) { console.log("SKIP Datei mit Grundriss (offline): nur im gebauten Stand prüfbar – mit APP_URL auf den Build starten"); await Promise.all([a.ctx.close(), c.ctx.close()]); }
  else {
  await a.page.click("#pl-3d-close").catch(() => {});
  await a.page.setInputFiles("#pl-file-bg", "tests/e2e/assets/grundriss-eg.png");
  await a.page.waitForFunction(() => window.__plan.editor.page.background !== null);
  await a.page.click("#pl-3d-open", { force: true });
  await a.page.waitForFunction(() => window.__plan.view3d.info().open && !window.__plan.view3d.info().busy);
  await a.page.click("#pl-3d-share");
  await a.page.waitForSelector("#cs-dlg[open]");
  R.check("Mit Grundriss: Häkchen möglich", !(await a.page.isDisabled("#cs-bg")));
  await a.page.check("#cs-bg");
  await a.page.click("#cs-go");
  await a.page.waitForSelector("#cs-download");
  const dl = a.page.waitForEvent("download");
  await a.page.click("#cs-download");
  const d = await dl;
  const path = await d.path();
  R.check("Datei „…-3D-Ansicht.html“", d.suggestedFilename().endsWith("-3D-Ansicht.html"), d.suggestedFilename());
  const html = readFileSync(path, "utf8");
  const htmlPath = `${OUT}/${d.suggestedFilename()}`;
  (await import("node:fs")).copyFileSync(path, htmlPath);
  R.check("Datei enthält alles (kein Nachladen von außen)", !/<script[^>]+src=/.test(html) && !/<link[^>]+href=/.test(html), String(html.length));
  // ohne Internet öffnen
  const o = await device();
  await o.ctx.route("**/*", (r) => (r.request().url().startsWith("file:") || r.request().url().startsWith("data:") || r.request().url().startsWith("blob:") ? r.continue() : r.abort()));
  await o.page.goto("file://" + (await import("node:path")).resolve(htmlPath));
  await o.page.waitForFunction(() => window.__ansicht?.view3d.info().open && !window.__ansicht.view3d.info().busy, null, { timeout: 30000 });
  R.check("Datei öffnet ohne Internet die 3D-Ansicht", (await o.page.evaluate(() => window.__ansicht.view3d.info().walls)) === 4);
  await o.page.screenshot({ path: `${OUT}/kunde-4-datei.png` });
  await Promise.all([a.ctx.close(), c.ctx.close(), o.ctx.close()]);
  }
}
R.check("Keine Fehler in der Konsole", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
