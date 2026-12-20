// Browser-Prüfung Schritt 63: Rundes 3D-Teil (Kreis extrudiert, Mantel aus zwei halben Flächen) – Gewinde möglich.
import { launch, openApp, reporter } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1440, height: 900 } });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const idle = () => page.evaluate(() => window.__app.ws3d.idle());
const setField = async (sel, value) => { await page.fill(sel, value); await page.press(sel, "Enter"); await idle(); };
const props = async () => { await idle(); return page.evaluate(() => window.__app.ws3d.last?.props ?? null); };
await page.click("#area-3d");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
await page.waitForSelector("#w3-create");
await idle();
const toScreen = (u, v) => page.evaluate(([u, v]) => { const s = document.querySelector("#w3-skg") ?? document.querySelector("#w3-sksvg"); const p = new DOMPoint(u, -v).matrixTransform(s.getScreenCTM()); return { x: p.x, y: p.y }; }, [u, v]);
await page.click("#w3-sk-circle");
const a = await toScreen(50, 50), b = await toScreen(60, 50);
await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up();
await idle();
await setField("#w3-sk0-d", "20");
await setField("#w3-height", "30");
if (await page.isVisible("#w3-create")) await page.click("#w3-create");
await idle();
const V0 = (await props()).volume;
R.check("Zylinder Ø20 × 30", Math.abs(V0 - Math.PI * 100 * 30) < 0.5, String(V0));
const info = await page.evaluate(async () => {
  const ws = window.__app.ws3d, m = ws.last.mesh, out = [];
  for (const g of m.faceGroups) {
    const it = (await ws.client.request({ type: "measure", entities: [{ kind: "face", id: g.faceId }] })).items[0];
    if (it?.radius) out.push({ id: g.faceId, full: it.full, start: g.start });
  }
  return out;
});
R.check("Mantel ist eine durchgehende runde Fläche", info.length === 1 && info.every((x) => x.full), JSON.stringify(info));
await page.evaluate((f) => { const ws = window.__app.ws3d, m = ws.last.mesh; const i = m.triangles[f.start] * 3; ws.onPick(f.id, { x: m.vertices[i], y: m.vertices[i + 1], z: m.vertices[i + 2] }, { x: m.normals[i], y: m.normals[i + 1], z: m.normals[i + 2] }); }, info[0]);
await page.waitForSelector("#w3-thread-here");
await page.click("#w3-thread-here");
await idle();
const st = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.ws3d.last.status.at(-1))));
const V1 = (await props()).volume;
R.check("Gewinde M20 vorgeschlagen und als Bild über die ganze Fläche", (await page.inputValue("#w3-size")) === "M20" && st.ok && Math.abs(V0 - V1) < 1e-6 && (await page.evaluate(() => window.__app.ws3d.viewer.model.children.filter((o) => o.userData.thread).length)) === 1, `${st.message} · ΔV ${(V0 - V1).toFixed(1)}`);
await page.screenshot({ path: "test-results/step63-rund-gewinde.png" });
const thr = () => page.evaluate(() => window.__app.ws3d.viewer.model.children.filter((o) => o.userData.thread).map((o) => Math.round(o.geometry.parameters.height * 1000) / 1000));
R.check("Gewindebild so lang wie der Zylinder (30)", JSON.stringify(await thr()) === "[30]", JSON.stringify(await thr()));
// danach Radius an die Kanten: das Gewindebild endet an der Unterkante des Radius
await page.click("[data-add3d=fillet]"); await page.click("#w3-edge-all");
await idle();
await setField("#w3-radius", "3");
await page.selectOption("#w3-edges", "all");
await idle();
const st2 = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.ws3d.last.status.at(-1))));
R.check("Radius 3 oben und unten nach dem Gewinde: Gewindebild wird 24 lang", st2.ok && JSON.stringify(await thr()) === "[24]", `${st2.message} ${JSON.stringify(await thr())}`);
await page.screenshot({ path: "test-results/step63-gewinde-radius.png" });
R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
