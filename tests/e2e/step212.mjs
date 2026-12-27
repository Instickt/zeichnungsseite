/**
 * Mein Studium: alles auf einmal hochladen, schreiben, belegen, Word und PDF, Vorschläge über einen Link, am PC und am Handy.
 * Braucht den Live-Server für den Link (VITE_LIVE_URL), Crossref wird nachgestellt.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { BASE, launch, reporter } from "./helpers.mjs";
const ORDNER = fileURLToPath(new URL("../fixtures/studium/", import.meta.url)), SEITE = new URL("studium.html", BASE).href, BILDER = process.env.SHOTS ?? "";
const { check, finish } = reporter(), browser = await launch();
const TREFFER = { DOI: "10.1007/s41449-020-00001-1", title: ["Vier-Tage-Woche und Zufriedenheit im Handwerk"], author: [{ family: "Krause", given: "Peter" }], issued: { "date-parts": [[2020]] }, "container-title": ["Zeitschrift für Arbeitswissenschaft"], volume: "74", page: "1-9", type: "journal-article" };
async function lauf(mobil) {
  const n = mobil ? "Handy" : "PC", c = await browser.newContext({ acceptDownloads: true, ...(mobil ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1440, height: 900 } }) }), p = await c.newPage(), fehler = [], fremd = [];
  p.on("pageerror", (e) => fehler.push(e.message)); p.on("console", (m) => m.type() === "error" && fehler.push(m.text()));
  p.on("request", (r) => { const h = new URL(r.url()); if (/^http/.test(h.protocol) && h.hostname !== "localhost") fremd.push(h.hostname); });
  await c.route("https://api.crossref.org/**", (r) => r.fulfill({ json: { message: /works\//.test(r.request().url()) ? TREFFER : { items: [TREFFER, { ...TREFFER, DOI: "10.1/neu", title: ["Gleitzeit im Betrieb"] }] } } }));
  const go = async (o) => { await p.evaluate((x) => { location.hash = x; }, o); await p.waitForTimeout(120); }, bild = async (x) => { if (BILDER) await p.screenshot({ path: `${BILDER}/${n}-${x}.png` }); };
  const stand = () => p.evaluate(() => new Promise((ok) => { const r = indexedDB.open("bkb-studium"); r.onsuccess = () => { const q = r.result.transaction("arbeit").objectStore("arbeit").get("jetzt"); q.onsuccess = () => { r.result.close(); ok(q.result); }; }; }));
  await p.goto(SEITE); await p.waitForSelector("h1"); await bild("start");
  await go("hochladen"); await p.setInputFiles("#d-alle", readdirSync(ORDNER).filter((f) => f !== "Thesis.pdf").map((f) => ORDNER + f)); await p.waitForSelector(".fest", { timeout: 40_000 }); await p.waitForTimeout(300); await bild("hochladen");
  const arten = Object.fromEntries(await p.$$eval("#dokus .c", (l) => l.map((x) => [x.querySelector("h2").textContent, x.querySelector("select[data-art]")?.value ?? "fehler"])));
  check(`${n}: Dateien richtig erkannt`, JSON.stringify(arten) === JSON.stringify({ ...arten, "BA_Entwurf_v1.docx": "nicht", "BA_Entwurf_v2.docx": "arbeit", "Ideen.txt": "notizen", "Interview 1 Transkript.docx": "material", "Krause_2020.pdf": "literatur", "Leitfaden.pdf": "leitfaden", "Notenspiegel WS25.pdf": "noten", "Scan Gutachten.pdf": "fehler" }) && Object.keys(arten).length === 8, JSON.stringify(arten));
  check(`${n}: Vorschau zeigt den Text, ohne ihn schon zu speichern`, (await p.textContent("#sei")).includes("Viele kleine Handwerksbetriebe") && !((await stand())?.kapitel ?? []).some((k) => k.text));
  await p.click('[data-tu="einsortieren"]'); await p.waitForTimeout(900); await bild("fertig"); let a = await stand();
  check(`${n}: alles an seinem Platz`, a.info.titel === "Mitarbeiterbindung in kleinen Handwerksbetrieben" && a.info.links === 30 && a.info.schrift === "Arial" && a.module.length === 5 && a.quellen.length === 4 && a.bilder.length === 1 && a.unterlagen.length === 2 && a.aufgaben.length === 1 && a.kapitel[0].text.includes("[Müller 2021, S. 14]") && a.kapitel.at(-1).titel === "Fazit", JSON.stringify([a.module.length, a.quellen.length, a.unterlagen.length, a.aufgaben.length]));
  await p.click('[data-tu="einzurueck"]'); await p.waitForTimeout(700); check(`${n}: rückgängig macht alles leer`, !(await stand()).kapitel.some((k) => k.text));
  await go("hochladen"); await p.setInputFiles("#d-alle", ["Thesis.pdf"].map((f) => ORDNER + f)); await p.waitForSelector(".fest"); await p.click('[data-tu="einsortieren"]'); await p.waitForTimeout(800); a = await stand();
  check(`${n}: Arbeit aus einem PDF mit Kapiteln und Quellen`, a.kapitel.slice(0, 5).map((k) => k.titel).join("|") === "Einleitung|Theoretische Grundlagen|Begriff der Mitarbeiterbindung|Flexible Arbeitszeit|Methodik" && a.quellen.length === 3 && a.info.name === "Lena Beispiel" && a.info.titel === "Mitarbeiterbindung in kleinen Handwerksbetrieben" && a.kapitel[3].text.includes("\n- Gleitzeit\n- Vier-Tage-Woche"), `${a.kapitel.map((k) => k.titel).join("|")} ${a.quellen.length} ${a.info.name} ${a.info.titel} ${JSON.stringify(a.kapitel[3].text)}`);

  await go("faden"); check(`${n}: roter Faden gibt jedem Kapitel etwas vor`, (await p.locator(".fd section").count()) === a.kapitel.length && (await p.locator(".fd section").first().locator(".da").count()) >= 2); await p.locator(".fd input").first().fill("Führt zur Frage."); await p.waitForTimeout(700); check(`${n}: Kernsatz bleibt`, (await stand()).kapitel[0].kern === "Führt zur Frage.");
  await go("literatur"); await p.click('[data-tu="meine"][data-id=""]'); await p.fill("#such", "Gleitzeit"); await p.press("#such", "Enter"); await p.waitForSelector('[data-tu="ablegen"]'); await p.locator('[data-tu="ablegen"]').last().click(); await p.waitForTimeout(700);
  check(`${n}: Quelle gesucht und abgelegt`, (await stand()).quellen.length === 4); await bild("literatur");
  await go("schreiben"); await p.locator("#text").click(); await p.keyboard.press("Control+End"); await p.keyboard.type(" Ein neuer Satz."); await p.click('[data-tu="beleg"]'); await p.fill('.fenster [name="seite"]', "7"); await p.click('.fenster [value="ja"]'); await p.waitForTimeout(1100); await bild("schreiben");
  a = await stand(); check(`${n}: Schreiben und Beleg einfügen`, /Ein neuer Satz\. \[.+, S\. 7\]$/.test(a.kapitel[0].text), a.kapitel[0].text.slice(-60)); check(`${n}: Seiten rechts wachsen mit`, (await p.textContent("#sei")).includes("Ein neuer Satz."));

  await p.locator("#text").click(); await p.keyboard.press("Control+End"); await p.keyboard.press("Enter"); await p.keyboard.insertText("In der heutigen Zeit spielt Bindung eine entscheidende Rolle. Flexible Modelle eröffnen Betrieben ganzheitliche und vielfältige Möglichkeiten. Darüber hinaus stärken sie Motivation, Vertrauen und Zusammenhalt im Team. Unternehmen profitieren von Zufriedenheit, Leistung und Loyalität."); await p.waitForTimeout(1300);
  await go("ki"); check(`${n}: KI-Prüfung markiert den Absatz, auch in der Arbeit`, (await p.locator("#m .st.s-fast").count()) === 1 && (await p.locator("#m mark").count()) >= 3 && (await p.locator("#sei .bl-ki").count()) >= 1); await bild("ki");
  await p.click('#m [data-tu="zeige"]'); await p.waitForTimeout(700); await p.locator('[data-tu="anders"]', { hasText: /^Heute$/ }).click(); await p.waitForTimeout(800); a = await stand(); check(`${n}: Alternative wird eingesetzt`, a.kapitel[0].text.includes("Heute spielt Bindung"), a.kapitel[0].text.slice(-330, -240)); await bild("anders");
  await go("abgeben"); let [d] = await Promise.all([p.waitForEvent("download"), p.click('[data-tu="word"]')]); const wort = await d.path(); if (BILDER) await d.saveAs(`${BILDER}/${n}.docx`); check(`${n}: Word-Datei`, d.suggestedFilename().endsWith(".docx") && readFileSync(wort).subarray(0, 2).toString() === "PK");
  if (!mobil) { await p.emulateMedia({ media: "print" }); const pdf = await p.pdf({ preferCSSPageSize: true }), seiten = (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) ?? []).length, soll = await p.locator("#sei .s").count(); check("PC: PDF hat genau die Seiten von rechts", seiten === soll, `${seiten} / ${soll}`); if (BILDER) (await import("node:fs")).writeFileSync(`${BILDER}/arbeit.pdf`, pdf); await p.emulateMedia({ media: "screen" }); }
  await go("sichern"); [d] = await Promise.all([p.waitForEvent("download"), p.click('[data-tu="sichern"]')]); const sich = JSON.parse(readFileSync(await d.path(), "utf8")); check(`${n}: Sicherung ohne geheime Links`, sich.v === 1 && sich.freigaben.length === 0 && sich.kapitel[0].text.includes("neuer Satz"));

  // Link: vorschlagen, dann übernehmen
  await go("teilen"); await p.selectOption("#l-was", { index: 1 }); await p.fill("#l-fuer", "Mama"); await p.click("#f-link .b"); await p.waitForSelector("a[href*='#hilfe=']", { timeout: 15_000 }); await bild("teilen");
  const link = await p.getAttribute("a[href*='#hilfe=']", "href"), code = await p.textContent(".code"), g = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage(); g.on("pageerror", (e) => fehler.push(`Gast: ${e.message}`));
  await g.goto(link); await g.waitForSelector("#cw"); await g.fill("#cw", "1"); await g.click("#cf .b"); await g.waitForSelector(".fehler"); await g.fill("#cw", code); await g.click("#cf .b"); await g.waitForSelector(".gp");
  check(`${n}: Gast sieht nur das freigegebene Kapitel`, (await g.locator("section").count()) === 1 && !(await g.textContent("body")).includes("Gleitzeit, Teilzeit"));
  await g.fill("#hn", "Mama"); await g.locator(".gp").first().click(); await g.fill("#ht", "Ganz neu formulierter Absatz von Mama."); await g.click("#hv"); await g.waitForSelector(".gut", { timeout: 15_000 });
  await go(`schreiben/${a.kapitel[0].id}`); await p.waitForSelector('[data-tu="vja"]', { timeout: 15_000 }); await bild("vorschlag"); check(`${n}: Vorschlag ändert den Text nicht von allein`, !(await stand()).kapitel[0].text.includes("von Mama"));
  await p.click('[data-tu="vja"]'); await p.waitForTimeout(700); check(`${n}: übernommener Vorschlag steht im Text`, (await stand()).kapitel[0].text.includes("von Mama"));
  await g.waitForFunction(() => document.querySelector(".gp")?.textContent.includes("von Mama") && document.body.textContent.includes("übernommen"), null, { timeout: 15_000 }).then(() => check(`${n}: Gast sieht den neuen Stand ohne Neuladen`, true), () => check(`${n}: Gast sieht den neuen Stand ohne Neuladen`, false));
  await go("teilen"); await p.click('[data-tu="linkweg"]'); await p.waitForTimeout(1500); await g.reload(); await g.waitForSelector("h1"); await g.waitForTimeout(800); check(`${n}: beendeter Link gilt nicht mehr`, (await g.textContent("h1")).includes("gilt nicht mehr"), await g.textContent("h1"));

  let breit = ""; for (const o of ["start", "anfang", "hochladen", "einrichten", "frage", "gliederung", "faden", "literatur", "methode", "schreiben", "bilder", "ueberarbeiten", "abgeben", "kolloquium", "prueferblick", "ki", "aufgaben", "studium", "teilen", "sichern"]) { await go(o); await bild(`x-${o}`); if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) breit += ` ${o}`; }
  check(`${n}: nichts ragt über den Rand`, !breit, breit); if (mobil) { await p.click("#la"); await p.waitForTimeout(400); await bild("papier"); check("Handy: Arbeit lässt sich hereinziehen", (await p.locator("#pa").boundingBox()).x === 0); }
  check(`${n}: nur Crossref wird angesprochen`, new Set(fremd).size === 1 && fremd[0] === "api.crossref.org", [...new Set(fremd)].join()); check(`${n}: keine Fehler`, !fehler.length, fehler.join(" | "));
}
await Promise.all([lauf(false), lauf(true)]); await browser.close(); process.exit(finish());
