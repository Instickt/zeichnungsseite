// Schritt 244: „Gemeinsam“ im Leitungsplan, bevor der eigene Plan geladen ist. Der Raum darf nie auf den noch leeren Plan treffen.
// Das Laden aus dem Browser-Speicher wird dafür angehalten, der Knopf früh gedrückt.
import { BASE, launch, reporter } from "./helpers.mjs";

const r = reporter(), browser = await launch();
for (const [name, opts] of [["PC", { viewport: { width: 1400, height: 860 } }], ["Handy", { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true }]]) {
  const page = await browser.newPage(opts), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    let go; const wait = new Promise((x) => (go = x)); window.__go = go;
    IDBFactory.prototype.open = function (...a) {
      const q = open.apply(this, a); let own = null;
      Object.defineProperty(q, "onsuccess", { get: () => own, set: (f) => { own = f; q.addEventListener("success", (e) => void wait.then(() => f.call(q, e))); } });
      return q;
    };
  });
  await page.goto(new URL("planung.html", BASE).href);
  await page.waitForFunction(() => window.__plan);
  await page.evaluate(() => document.getElementById("pl-live").click());
  await page.waitForTimeout(1500);
  r.check(`${name}: vor dem eigenen Plan startet kein Raum`, await page.evaluate(() => !window.__plan.live && !!document.getElementById("pl-wait")));
  await page.evaluate(() => window.__go());
  r.check(`${name}: danach kommt gemeinsames Arbeiten von selbst`, await page.waitForFunction(() => window.__plan.live, null, { timeout: 8000 }).then(() => true, () => false));
  r.check(`${name}: keine Fehler`, !errors.length, errors.join(" | "));
  await page.close();
}
await browser.close();
process.exit(r.finish());
