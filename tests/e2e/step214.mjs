// Browser-Prüfung Schritt 214: Kühllast mit fehlenden Pflichtangaben. „Kühllast berechnen“ führt zur ersten Angabe, die fehlt.
// In der Touch-Ansicht bleibt die Ergebnis-Leiste zu und der Hinweis verdeckt das Feld nicht. Mit allen Angaben kommt das Ergebnis.
import { launch, reporter, BASE } from "./helpers.mjs";
const browser = await launch();
const R = reporter();
for (const [name, opt] of [["Handy", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }], ["Tablet", { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true }], ["PC", { viewport: { width: 1366, height: 800 } }]]) {
  const p = await browser.newPage(opt);
  await p.goto(new globalThis.URL("kuehllast.html", BASE).href);
  await p.waitForSelector("#kl-sec-required");
  const touch = !!opt.hasTouch;
  const set = (id, v) => p.evaluate(([i, w]) => { const e = document.getElementById(i); e.value = w; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); }, [id, v]);
  const calc = async () => { await p.click("#kl-calc"); await p.waitForTimeout(900); };
  const lage = (id) => p.evaluate((i) => {
    const r = document.getElementById(i).getBoundingClientRect(), t = document.getElementById("kl-toast"), b = t.getBoundingClientRect();
    return { da: r.top >= 0 && r.bottom <= innerHeight, frei: t.hidden || b.top >= r.bottom || b.bottom <= r.top || b.left >= r.right || b.right <= r.left, blatt: document.documentElement.classList.contains("m-sheet-shown") };
  }, id);
  await calc();
  let f = await lage("kl-area");
  R.check(`${name}: leer führt zur Raumfläche`, f.da);
  if (touch) R.check(`${name}: Hinweis verdeckt das Feld nicht, Ergebnis-Leiste bleibt zu`, f.frei && !f.blatt);
  await set("kl-area", "25"); await set("kl-height", "2,5"); await p.check("#kl-ext-S");
  await set("kl-win-0-n", "2"); await set("kl-win-0-w", "1,2"); await set("kl-win-0-h", "1,4"); await set("kl-persons", "2");
  await calc();
  f = await lage("kl-shading");
  R.check(`${name}: führt zum Sonnenschutz, wenn nur der fehlt`, f.da);
  if (touch) R.check(`${name}: Sonnenschutz frei und Ergebnis-Leiste zu`, f.frei && !f.blatt);
  await p.check("#kl-shading-nein");
  await calc();
  R.check(`${name}: Ergebnis steht da`, (await p.innerText("#kl-result")).includes("1,52 kW"));
  if (touch) R.check(`${name}: Ergebnis-Leiste geht auf`, (await lage("kl-shading")).blatt);
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/214_${name}.png` });
  await p.close();
}
await browser.close();
process.exit(R.finish());
