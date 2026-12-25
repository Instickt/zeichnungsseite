// Gemeinsames für die Prüfungen der FEM-Analyse: Beispielteile, Antippen am 3D-Teil, Warten auf das Ergebnis
import { chromium } from "playwright-core";
import { BASE } from "./helpers.mjs";
export const start = () => chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
export const GERAET = { PC: { viewport: { width: 1366, height: 820 } }, Handy: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } };
const solid = (shapes, height, features = [], extra = {}) => ({ source: { spec: { kind: "solid" }, warnings: [], missing: [], thickness: null, at: "2026-12-22" }, features: [{ id: "b", type: "base", name: "Grundkörper", mode: "sketch", direction: "up", angle: "360", shapes, height }, ...features], parameters: [], material: { name: "", density: null }, ...extra });
const rect = (id, x, y, w, h) => ({ id, kind: "rect", x: String(x), y: String(y), w: String(w), h: String(h), r: "0", d: "" });
const loch = (id, x, y, d) => ({ id, type: "hole", name: "Bohrung", face: "top", x: String(x), y: String(y), diameter: String(d), depthType: "through", depth: "", counterbore: null, thread: "" });
export const TEILE = {
  balken: solid([rect("r", 50, 10, 100, 20)], "10"),
  lasche: solid([rect("r", 60, 20, 120, 40)], "10", [loch("h1", 95, 20, 16)]),
};
/** Teil laden und den Reiter „FEM-Analyse“ öffnen */
export async function oeffne(p, teil, fem) {
  await p.goto(new URL("zeichnen.html", BASE).href); await p.waitForSelector("svg.drawing-svg");
  await p.evaluate(([m, f]) => window.__app.editor.commit("Test", (q) => { q.model3d = f ? { ...m, fem: f } : m; }), [teil, fem ?? null]);
  await p.evaluate(() => document.getElementById("area-3d").click());
  await p.waitForFunction(() => window.__app.ws3d?.isOpen, null, { timeout: 25000 }); await p.evaluate(() => window.__app.ws3d.idle());
  await p.evaluate(() => document.getElementById("tab-fem").click());
  await p.waitForFunction(() => window.__app.ws3d.fem.zustand.bereit, null, { timeout: 25000 });
}
/** Punkt am Teil antippen (mm) */
export async function tippe(p, q) {
  const s = await p.evaluate((q) => { const v = window.__app.ws3d.viewer, r = v.renderer.domElement.getBoundingClientRect(), t = v.toScreen(q); return { x: r.left + t.x, y: r.top + t.y }; }, q);
  if (await p.evaluate(() => document.documentElement.classList.contains("m"))) await p.touchscreen.tap(s.x, s.y); else await p.mouse.click(s.x, s.y);
  await p.waitForTimeout(150);
}
export const zustand = (p) => p.evaluate(() => window.__app.ws3d.fem.zustand);
export async function fertig(p, ms = 240000) { await p.waitForFunction(() => { const z = window.__app.ws3d.fem.zustand; return !z.rechnet; }, null, { timeout: ms, polling: 300 }); await p.waitForTimeout(300); return zustand(p); }
