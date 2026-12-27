// Browser-Prüfung Schritt 207: Kühllast in der Touch-Ansicht. Der Hinweis „Noch nötig …“ steht in einer Zeile ohne
// angeschnittene zweite Zeile, und der Knopf „Kühllast berechnen“ zeigt seinen ganzen Text.
import { launch, reporter, BASE } from "./helpers.mjs";
const browser = await launch();
const R = reporter();
for (const [name, viewport] of [["Handy", { width: 390, height: 844 }], ["Tablet", { width: 820, height: 1180 }]]) {
  const p = await browser.newPage({ viewport, hasTouch: true, isMobile: true });
  await p.goto(new globalThis.URL("kuehllast.html", BASE).href);
  await p.waitForSelector("#kl-sec-required");
  await p.evaluate(() => document.fonts.ready);
  const f = await p.evaluate(() => {
    const st = document.getElementById("kl-status"), btn = document.getElementById("kl-calc"), r = document.createRange();
    r.selectNodeContents(btn);
    const text = r.getBoundingClientRect(), box = btn.getBoundingClientRect(), s = st.getBoundingClientRect();
    return { hinweis: st.textContent.startsWith("Noch nötig"), zeile: st.scrollHeight <= st.clientHeight + 1, breit: s.left >= 0 && s.right <= innerWidth, knopf: text.left >= box.left + 4 && text.right <= box.right - 4 && box.right <= innerWidth };
  });
  R.check(`${name}: Hinweis nennt fehlende Angaben`, f.hinweis);
  R.check(`${name}: keine angeschnittene Zeile im Hinweis`, f.zeile);
  R.check(`${name}: Hinweis passt in die Breite`, f.breit);
  R.check(`${name}: Knopf „Kühllast berechnen“ zeigt den ganzen Text`, f.knopf);
  await p.close();
}
await browser.close();
process.exit(R.finish());
