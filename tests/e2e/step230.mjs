// Browser-Prüfung Schritt 230: Bohrplan – Maße innen und außen, Bohrer bleibt gespeichert, PDF, Handy und PC
import { readFileSync } from "node:fs";
import { launch, reporter, BASE } from "./helpers.mjs";
const b = await launch(), r = reporter(), errors = [];
for (const [tag, w, h, touch] of [["pc", 1366, 768, false], ["pc-schmal", 1280, 720, false], ["handy", 390, 844, true], ["klein", 320, 568, true]]) {
  const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, acceptDownloads: true }), p = await c.newPage(); p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(new URL("planung.html", BASE).href); await p.waitForFunction(() => window.__plan?.editor);
  await p.evaluate(() => {
    const ed = window.__plan.editor;
    ed.commit("Haus", (pr) => { const g = pr.pages[0], R = (x, y, u, v) => [{ x, y }, { x: u, y }, { x: u, y: v }, { x, y: v }], W = (id, ...q) => g.elements.push({ id, type: "wall", shape: "rect", points: R(...q), height: 2500 });
      W("s", 0, 0, 6000, 240); W("n", 0, 4760, 6000, 5000); W("w", 0, 240, 240, 4760); W("o", 5760, 240, 6000, 4760);
      g.elements.push({ id: "p", type: "pipe", points: [{ x: 1100, y: 900 }, { x: 1100, y: -600 }], kind: "kaelte-saug", label: "", color: "#1565c0", diameter: 9.52, dimension: "", material: "", insulation: "", flow: "none", heights: { start: 2150, end: 2150, vertical: null, reference: "" } }); });
  });
  await p.waitForTimeout(300); await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
  if (!touch) r.check(`${tag}: Knopf im Menüband ganz im Bild`, await p.evaluate(() => { const q = document.getElementById("pl-drill-open").getBoundingClientRect(), e = document.getElementById("pl-export-open").getBoundingClientRect(); return q.width > 0 && q.right <= innerWidth && e.right <= innerWidth; }));
  await p.evaluate(() => document.getElementById("pl-drill-open").click()); await p.waitForSelector("#pl-drill[open]");
  const nums = () => p.locator("#pl-drill .pl-drill-nums b").allTextContents();
  const i = await nums(); r.check(`${tag}: innen bis zur Raumecke`, i.join() === "466 cm,86 cm,215 cm,24 cm", i.join());
  await p.click('#pl-drill [data-side="1"]'); const a = await nums(); r.check(`${tag}: außen bis zur Hausecke`, a.join() === "110 cm,490 cm,215 cm,24 cm", a.join());
  r.check(`${tag}: nichts läuft hinaus`, await p.evaluate(() => { const e = document.querySelector(".pl-drill-body"); return e.scrollWidth <= e.clientWidth && document.documentElement.scrollWidth <= innerWidth; }));
  if (touch) r.check(`${tag}: Knöpfe und Feld mindestens 44 px`, await p.evaluate(() => [...document.querySelectorAll("#pl-drill :is(button, input)")].every((e) => e.getBoundingClientRect().height >= 43.5)));
  if (tag === "pc") {
    await p.fill("#pl-drill-bit-1", "65"); await p.press("#pl-drill-bit-1", "Tab");
    // Feld offen, jemand anders ändert den Plan: Getipptes bleibt stehen
    await p.fill("#pl-drill-bit-1", ""); await p.type("#pl-drill-bit-1", "22,5"); await p.evaluate(() => window.__plan.editor.commit("Notiz", (pr) => { pr.meta.note = "neu"; })); await p.waitForTimeout(80);
    r.check("Getipptes bleibt bei fremder Änderung stehen", (await p.inputValue("#pl-drill-bit-1")) === "22,5");
    // gleich auf die andere Wandseite tippen: Der Klick geht nicht verloren
    const seite = await p.locator('#pl-drill [aria-pressed="true"]').getAttribute("data-side"); await p.click(`#pl-drill [data-side="${seite === "0" ? 1 : 0}"]`); await p.waitForTimeout(80);
    r.check("Klick nach dem Eintragen wirkt sofort", (await p.locator('#pl-drill [aria-pressed="true"]').getAttribute("data-side")) !== seite);
    r.check("22,5 bleibt 22,5", (await p.inputValue("#pl-drill-bit-1")) === "22,5");
    await p.fill("#pl-drill-bit-1", "65"); await p.press("#pl-drill-bit-1", "Tab"); await p.waitForTimeout(80);
    r.check("Bohrer steht im Plan", await p.evaluate(() => Object.values(window.__plan.editor.page.drillBits ?? {}).join() === "65"));
    const [d] = await Promise.all([p.waitForEvent("download"), p.click("#pl-drill-pdf")]), f = readFileSync(await d.path());
    r.check("PDF mit Namen", /_Bohrplan\.pdf$/.test(d.suggestedFilename()) && f.subarray(0, 5).toString() === "%PDF-", d.suggestedFilename());
    await p.click("#pl-drill-close"); await p.evaluate(() => window.__plan.editor.undo()); r.check("Rückgängig nimmt den Bohrer zurück", await p.evaluate(() => Object.values(window.__plan.editor.page.drillBits ?? {}).join() === "22.5"));
    r.check("Hinweisbild rechts", /Bohrplan/.test(await p.textContent("#pl-panel")));
  }
  await c.close();
}
r.check("Keine JavaScript-Fehler", !errors.length, errors.join(" | "));
await b.close(); process.exit(r.finish());
