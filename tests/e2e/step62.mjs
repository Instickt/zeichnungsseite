// Browser-Prüfung Schritt 62: Gewinde auf Zylinderflächen – Bohrung (innen) und Welle (außen), echte Schraubenlinie.
import { launch, openApp, reporter } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
const FIX = new URL("./fixtures3d/", import.meta.url).pathname;
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1440, height: 900 } });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const idle = () => page.evaluate(() => window.__app.ws3d.idle());
const props = async () => { await idle(); return page.evaluate(() => window.__app.ws3d.last?.props ?? null); };
const status = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__app.ws3d.last?.status ?? [])));
/** Zylinderfläche mit Radius r suchen und „antippen“ (Punkt und Normale aus dem Netz). */
const pickCylinder = (r) => page.evaluate(async (r) => {
  const ws = window.__app.ws3d, m = ws.last.mesh;
  for (const g of m.faceGroups) {
    const res = await ws.client.request({ type: "measure", entities: [{ kind: "face", id: g.faceId }] });
    const it = res.items[0];
    if (it?.radius && it.full && Math.abs(it.radius - r) < 1e-6) {
      const i = m.triangles[g.start] * 3;
      ws.onPick(g.faceId, { x: m.vertices[i], y: m.vertices[i + 1], z: m.vertices[i + 2] }, { x: m.normals[i], y: m.normals[i + 1], z: m.normals[i + 2] });
      return true;
    }
  }
  return false;
}, r);
const log = (m) => console.log(new Date().toISOString().slice(11, 19), m);
const timed = async (fn) => { const t = Date.now(); await fn(); await idle(); return Date.now() - t; };

// ---------- Innengewinde in Bohrung Ø10 ----------
await page.setInputFiles("#file-open", FIX + "grundplatte-3d.zeichnung.json");
await page.click("#area-3d");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
const V0 = (await props()).volume;
R.check("Bohrung Ø10 gefunden und angetippt", await pickCylinder(5));
await page.waitForSelector("#w3-thread-here");
R.check("Runde Fläche erkannt: Bohrung Ø10, Knopf „Gewinde“", (await page.textContent("#w3-cyl-info")).includes("Bohrung Ø10"));
await page.click("#w3-thread-here");
await idle();
R.check("Ø10 passt zu keinem Kernloch: kein Vorschlag, Größe wählen", (await page.textContent("#w3-thread-face")).includes("Kein Regelgewinde passt") && (await page.inputValue("#w3-size")) === "");
let st = await status();
R.check("Ohne Größe: klare Meldung", st.at(-1).message.includes("Gewindegröße wählen"), st.at(-1).message);
let ms = await timed(() => page.selectOption("#w3-size", "M12"));
st = await status();
let V1 = (await props()).volume;
R.check("M12 in Bohrung Ø10: berechnet, Volumen nimmt ab", st.at(-1).ok && V1 < V0 && V0 - V1 < 400, `${st.at(-1).message} · ΔV ${(V0 - V1).toFixed(1)} · ${ms} ms`);
console.log(`   Rechenzeit Innengewinde M12 × 15: ${ms} ms`);
await page.screenshot({ path: "test-results/step62-innengewinde.png" });
R.check("Baum zeigt „Gewinde 1 (M12)“", (await page.textContent("#model-tree, .w3-tree, body")).includes("Gewinde 1 (M12)"));

// ---------- Außengewinde auf Welle Ø20 ----------
await page.setInputFiles("#file-open", FIX + "welle-3d.zeichnung.json");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
await idle();
const W0 = (await props()).volume;
R.check("Wellenabsatz Ø20 angetippt", await pickCylinder(10));
await page.waitForSelector("#w3-thread-here");
await page.click("#w3-thread-here");
ms = await timed(async () => {});
R.check("Ø20 außen: Vorschlag M20 vorausgewählt", (await page.inputValue("#w3-size")) === "M20" && (await page.textContent("#w3-thread-face")).includes("Vorschlag nach Durchmesser: M20"));
st = await status();
const W1 = (await props()).volume;
R.check("M20 auf ganzer Fläche berechnet, Volumen nimmt ab", st.at(-1).ok && W1 < W0, `${st.at(-1).message} · ΔV ${(W0 - W1).toFixed(1)}`);
await page.selectOption("#w3-lengthMode", "start");
await page.fill("#w3-length", "20"); await page.press("#w3-length", "Enter");
ms = await timed(async () => {});
st = await status();
const W2 = (await props()).volume;
// Sollwert nach Pappus: Rille zwischen Kern d3 und d, je mm Länge 2π ∫ r · Breite(r) dr / P
const P = 2.5, H = Math.sqrt(3) / 2 * P, rMaj = 10, rIn = rMaj - 17 / 24 * H;
let perMm = 0; for (let k = 0; k < 2000; k++) { const rr = rIn + (k + 0.5) * (rMaj - rIn) / 2000; perMm += 2 * Math.PI * rr * 2 * (7 * P / 16 - (rMaj - rr) * Math.tan(Math.PI / 6)) * (rMaj - rIn) / 2000; }
perMm /= P;
R.check("Abgetragenes Volumen M20 × 20 stimmt mit dem ISO-Grundprofil überein (±1 %)", Math.abs((W0 - W2) - 20 * perMm) < 0.01 * 20 * perMm, `${(W0 - W2).toFixed(1)} vs ${(20 * perMm).toFixed(1)} mm³`);
R.check("Länge 20 ab Anfang: weniger abgetragen als ganze Fläche", st.at(-1).ok && W2 < W0 && W2 > W1 && st.at(-1).message.includes("× 20"), `${st.at(-1).message}`);
await page.fill("#w3-length", "80"); await page.press("#w3-length", "Enter");
await idle();
st = await status();
R.check("Länge länger als die Fläche: Meldung", !st.at(-1).ok && st.at(-1).message.includes("länger als die Fläche"), st.at(-1).message);
await page.fill("#w3-length", "20"); await page.press("#w3-length", "Enter");
await idle();
const vt = await page.evaluate(() => window.__app.ws3d.last?.ms ?? null);
console.log(`   Rechenzeit Modell mit Außengewinde M20 × 20: ${vt} ms`);
await page.screenshot({ path: "test-results/step62-aussengewinde.png" });
R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
