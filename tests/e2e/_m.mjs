import { launch, URL } from "./helpers.mjs";
const b = await launch();
for (const w of [1280, 1400, 1600]) for (const path of ["", "planung.html"]) {
  const p = await b.newPage({ viewport: { width: w, height: 900 } });
  await p.goto(new globalThis.URL(path, URL).href);
  await p.waitForTimeout(700);
  const r = await p.evaluate(() => { const t = document.querySelector(".toolbar"); const c = document.querySelector(".canvas-host"); return { tb: t.getBoundingClientRect().height, sw: t.scrollWidth, cw: t.clientWidth, canvasH: Math.round(c.getBoundingClientRect().height), canvasTop: Math.round(c.getBoundingClientRect().top) }; });
  console.log(w, path || "index", JSON.stringify(r));
  if (w === 1400) await p.screenshot({ path: `/tmp/kompakt-${path ? "plan" : "zeich"}.png` });
  await p.close();
}
await b.close();
