import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
export const BASE = process.env.APP_URL ?? "http://localhost:5173/";
export const URL = new globalThis.URL("zeichnen.html", BASE).href;
export async function launch(extra = []) {
  return chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", ...extra] });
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
/** Test-Firmenlogo (200×80 px, rotes Zeichen mit grauen Balken) als data:-URL. */
export const TEST_LOGO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAMgAAABQCAIAAADTD63nAAAB3ElEQVR4nO3cS27CQBBF0RCxD8YskRWwRMasxBkQWckkH1yvTdnnjIJEopZ8VU3kNodpmt6g2vvaC2CbhEWEsIg4fn1xO5/XWkfa+XZbewn7YmIRISwihEWEsIgQFhHCIkJYRAiLCGERISwihEWEsIgQFhHH39+yD6fTae0lbMH9fn/8YGIRMXRi/XAoasNHwfZpRFh/OWQ3v0dh25AN64lzm49fkVd3qbAWHgWWV3eRD+9VB8wdVO+rPqzaGrTVVHFYiQ601VFlWLkCtNVOWVjpa6+tXmrCGnPVtdWIWzpEFIQ1cpAYWl2YWEQsDWv8CDG0WjCxiHDQ79N8Qo0SiybWWruS3fD12QqJEBYRwiJCWEQIiwhhESEsIoRFxKKw1nqKxtM7r88tnU+Xy2XtJazjer0m/qytkIilYY3fleyDLZhYRBSENXKEGFddmFhE1IQ1ZpAYV42UTaz0VVdVL5VbYe7aq6qd4s9YiQJU1VH9h/faDlTVVOS/wqoaVNVX6l7ho4mnH6eRVHeHaZrmF6HL+a+8XmENLDfidMPciu9534+hx2bUsx9u6RAhLCKERYSwiBAWEcIiQlhECIsIYREhLCKERYSwiBAWEcIiQlhEfDtBClVMLCKERcQH3iJsTrEYghgAAAAASUVORK5CYII=";
/** Firmenlogo und -namen wie über „Dein Logo“ im Browser hinterlegen (vor dem Laden der Seite aufrufen). */
export async function setBrand(ctxOrPage, { name = "Muster Kälte GmbH", logo = true } = {}) {
  await ctxOrPage.addInitScript(([name, logo]) => {
    if (sessionStorage.getItem("__brandSet")) return;
    sessionStorage.setItem("__brandSet", "1");
    localStorage.setItem("bkbcadx-company-v1", JSON.stringify({ name, logo: logo || "", logoFormat: logo ? "PNG" : "", logoAspect: 0.4 }));
  }, [name, logo ? TEST_LOGO : ""]);
}

/** 2D: Höhe des Teils im Fenster „Wie hoch?“ eintragen (öffnet es über das Schild oben links, falls nötig). */
export async function setHeight2D(page, v) {
  if (!(await page.isVisible("#h2d-pop"))) await page.click("#h2d-chip");
  await page.fill("#h2d-height", v);
  await page.press("#h2d-height", "Enter");
}

/** Leitungsplanung am Handy: die Auswahl beim Start (step133) überspringen, wenn es im Test um etwas anderes geht */
export function skipStartChoice(browser) {
  const hook = (c) => c.addInitScript(() => { const show = HTMLDialogElement.prototype.showModal; HTMLDialogElement.prototype.showModal = function () { if (this.id !== "pl-start-choice") show.call(this); }; });
  for (const k of ["newContext", "newPage"]) { const make = browser[k].bind(browser); browser[k] = async (...a) => { const c = await make(...a); await hook(c); return c; }; }
}
/** Klimaleitung als Einzelleitung vorgeben: für Prüfungen, die genau ein Rohr je Zug erwarten */
export function singlePipes(browser) {
  const hook = (c) => c.addInitScript(() => { if (!localStorage.getItem("bkbcadx.klima.groessen")) localStorage.setItem("bkbcadx.klima.groessen", '{"twin":false}'); });
  for (const k of ["newContext", "newPage"]) { const make = browser[k].bind(browser); browser[k] = async (...a) => { const c = await make(...a); await hook(c); return c; }; }
}

/** Kamera mit einfarbigem Bild: Für Abläufe, die nur den Lagesensor prüfen. Das Testbild von Chrome bewegt sich und passt nie zur gemeldeten Drehung */
export function plainCamera() {
  const w = 640, h = 480, file = join(tmpdir(), `kamera-einfarbig-${process.pid}.y4m`), frame = Buffer.concat([Buffer.from("FRAME\n"), Buffer.alloc((w * h * 3) / 2, 128)]);
  writeFileSync(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${w} H${h} F30:1 Ip A1:1 C420jpeg\n`), frame, frame]));
  return `--use-file-for-fake-video-capture=${file}`;
}
