import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const src = readFileSync("/home/user/zeichnung/src/plan/scaleGuide.ts", "utf8");
const svg = src.slice(src.indexOf("<svg"), src.indexOf("</svg>") + 6);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 520, height: 340 }, deviceScaleFactor: 1 });
await p.setContent(`<body style="margin:0">${svg.replace("<svg ", '<svg width="520" height="340" ')}</body>`);
await p.evaluate(() => document.querySelector("svg").pauseAnimations());
for (let i = 0; i < 60; i++) {
  await p.evaluate((t) => document.querySelector("svg").setCurrentTime(t), i * 0.1);
  await p.screenshot({ path: `/tmp/gif/f${String(i).padStart(3, "0")}.png` });
}
await b.close();
