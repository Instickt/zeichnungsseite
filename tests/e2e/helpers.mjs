import { chromium } from "playwright-core";
export const BASE = process.env.APP_URL ?? "http://localhost:5173/";
export const URL = new globalThis.URL("zeichnen.html", BASE).href;
export async function launch() {
  return chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
}
export function reporter() {
  const results = [];
  return {
    check(name, ok, detail = "") { results.push(`${ok ? "OK  " : "FEHL"} ${name}${detail ? " – " + detail : ""}`); },
    finish() { console.log(results.join("\n")); return results.some((r) => r.startsWith("FEHL")) ? 1 : 0; },
  };
}
export async function openApp(browser, opts = { viewport: { width: 1200, height: 800 } }) {
  const page = await browser.newPage(opts);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(URL);
  await page.waitForSelector("svg.drawing-svg");
  return { page, errors };
}
/** Bildschirmposition (Seitenkoordinaten) eines Punktes in mm. */
export async function screenOf(page, x, y) {
  return page.evaluate(([x, y]) => {
    const { canvas } = window.__app;
    const r = canvas.svg.getBoundingClientRect();
    const s = canvas.viewport.toScreen({ x, y });
    return { x: r.left + s.x, y: r.top + s.y };
  }, [x, y]);
}
export async function clickMm(page, x, y) {
  const s = await screenOf(page, x, y);
  await page.mouse.click(s.x, s.y);
}
export async function dragMm(page, from, to) {
  const a = await screenOf(page, ...from);
  const b = await screenOf(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
}
export const project = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__app.editor.project)));
