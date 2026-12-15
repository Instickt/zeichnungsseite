// Browser-Prüfung Schritt 1: lädt die App in Chrome (ohne Bildschirm) und prüft Ansicht/Zoom/Touch.
import { chromium } from "playwright-core";
const URL = new globalThis.URL("zeichnen.html", process.env.APP_URL ?? "http://localhost:5173/").href;
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const results = [];
const check = (name, ok, detail = "") => results.push(`${ok ? "OK  " : "FEHL"} ${name}${detail ? " – " + detail : ""}`);

const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(URL);
await page.waitForSelector("svg.drawing-svg");
check("Seite lädt ohne Anmeldung", !(await page.locator("input[type=password]").count()));
const scale = () => page.evaluate(() => window.__app.canvas.viewport.scale);
const center = () => page.evaluate(() => window.__app.canvas.viewport.center);

const s0 = await scale();
await page.click("#btn-zoom-in");
check("Zoom-Knopf vergrößert", (await scale()) > s0);
await page.mouse.move(600, 400);
const s1 = await scale();
await page.mouse.wheel(0, -300);
await page.waitForTimeout(100);
check("Mausrad zoomt", (await scale()) > s1);

const c0 = await center();
// Ansicht verschieben mit der mittleren Maustaste (linke Taste zieht seit Schritt 34 einen Auswahlrahmen)
await page.mouse.move(600, 400); await page.mouse.down({ button: "middle" }); await page.mouse.move(700, 450, { steps: 5 }); await page.mouse.up({ button: "middle" });
const c1 = await center();
check("Ziehen (mittlere Maustaste) verschiebt die Ansicht", Math.abs(c1.x - c0.x) > 1 && Math.abs(c1.y - c0.y) > 1);
await page.keyboard.down("Shift");
await page.mouse.move(600, 400); await page.mouse.down(); await page.mouse.move(650, 420, { steps: 5 }); await page.mouse.up();
await page.keyboard.up("Shift");
const c2 = await center();
check("Umschalt + Ziehen verschiebt die Ansicht", Math.abs(c2.x - c1.x) > 1);

// Zwei-Finger-Geste per synthetischen Pointer-Events (pointerType touch)
const s2 = await scale();
await page.evaluate(() => {
  const svg = document.querySelector("svg.drawing-svg");
  const r = svg.getBoundingClientRect();
  const ev = (type, id, x, y) => svg.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: "touch", clientX: r.left + x, clientY: r.top + y, button: 0, bubbles: true }));
  svg.setPointerCapture = () => {};
  ev("pointerdown", 11, 500, 400); ev("pointerdown", 12, 600, 400);
  ev("pointermove", 11, 450, 400); ev("pointermove", 12, 650, 400);
  ev("pointerup", 11, 450, 400); ev("pointerup", 12, 650, 400);
});
check("Zwei-Finger-Spreizen zoomt", (await scale()) > s2 * 1.5, `Faktor ${((await scale()) / s2).toFixed(2)}`);

await page.selectOption("#sel-unit", "in");
await page.mouse.move(300, 300);
const st = await page.textContent("#status-cursor");
check("Statuszeile zeigt gewählte Einheit", st.includes(" in"), st);
await page.click("#btn-fit");
await page.screenshot({ path: "test-results/step1-desktop.png" });

const m = await browser.newPage({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
await m.goto(URL);
await m.waitForSelector("svg.drawing-svg");
const overflow = await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
check("Mobil: kein seitliches Überlaufen", !overflow);
await m.screenshot({ path: "test-results/step1-mobile.png" });

check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
console.log(results.join("\n"));
await browser.close();
process.exit(results.some((r) => r.startsWith("FEHL")) ? 1 : 0);
