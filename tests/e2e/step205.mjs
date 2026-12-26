// Menüband am Laptop: kein Knopf liegt rechts neben dem Fenster. Export-Fenster am Handy: nichts überlappt oder läuft hinaus.
import { BASE, launch, reporter } from "./helpers.mjs";
const r = reporter();
const browser = await launch();
for (const width of [1366, 1440, 1536, 1920]) {
  for (const file of ["zeichnen.html", "planung.html", "baugruppe.html", "struktur.html", "kuehllast.html"]) {
    const p = await browser.newPage({ viewport: { width, height: 800 } });
    await p.goto(new URL(file, BASE).href); await p.waitForTimeout(700);
    const out = await p.evaluate(() => [...document.querySelectorAll(".bkb-bar button")].filter((b) => b.offsetParent && b.getBoundingClientRect().right > innerWidth + 1).map((b) => b.id || b.textContent.trim()));
    r.check(`${width} px, ${file}: alle Knöpfe im Fenster`, out.length === 0, out.join(", "));
    await p.close();
  }
}
for (const [file, button, dialog] of [["baugruppe.html", "asm-export", "asm-export-dialog"], ["struktur.html", "sm-export", "sm-export-dialog"]]) {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await p.goto(new URL(file, BASE).href); await p.waitForTimeout(900);
  await p.evaluate((id) => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.getElementById(id).click(); }, button);
  const out = await p.evaluate((id) => [...document.querySelectorAll(`#${id} .sm-exp`)].filter((b) => { const w = b.getBoundingClientRect(); return w.right > innerWidth || [...b.children].some((c) => c.getBoundingClientRect().right > w.right + 1); }).map((b) => b.textContent.trim().slice(0, 20)), dialog);
  r.check(`Handy, ${file}: Export-Karten lesbar`, out.length === 0, out.join(", "));
  await p.close();
}
await browser.close(); process.exit(r.finish());
