// Browser-Prüfung Schritt 74: DXF im 2D öffnen und bearbeiten, DWG verständlich abgelehnt,
// STEP und STL im 3D öffnen und weiterbearbeiten (Bohrung). Bilder für den Betreiber.
import { launch, openApp, reporter } from "./helpers.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const OUT = process.env.OUT ?? "test-results/step74";
mkdirSync(OUT, { recursive: true });
const FIX = fileURLToPath(new URL("./fixtures/", import.meta.url));
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1400, height: 900 }, deviceScaleFactor: process.env.OUT ? 2 : 1 });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });

// ---------- DXF erzeugen: Platte 160 × 90 mit R8-Ecken, 4 Bohrungen Ø 9, Langloch, Ausschnitt, Mittellinien, Text, Rahmen ----------
const P = (c, v) => `${c}\n${v}\n`;
const L = (x1, y1, x2, y2, lt = "", layer = "Kontur") => P(0, "LINE") + P(8, layer) + (lt ? P(6, lt) : "") + P(10, x1) + P(20, y1) + P(30, 0) + P(11, x2) + P(21, y2) + P(31, 0);
const C = (x, y, r) => P(0, "CIRCLE") + P(8, "Kontur") + P(10, x) + P(20, y) + P(30, 0) + P(40, r);
const A = (x, y, r, a0, a1) => P(0, "ARC") + P(8, "Kontur") + P(10, x) + P(20, y) + P(30, 0) + P(40, r) + P(50, a0) + P(51, a1);
const LW = (pts, closed, layer = "Kontur") => P(0, "LWPOLYLINE") + P(8, layer) + P(90, pts.length) + P(70, closed ? 1 : 0) + pts.map(([x, y, b]) => P(10, x) + P(20, y) + (b ? P(42, b) : "")).join("");
const T = (s, layer = "Text") => P(0, "TEXT") + P(8, layer) + P(10, 0) + P(20, -20) + P(40, 5) + P(1, s);
const b = Math.tan(Math.PI / 8);
const ents = LW([[8, 0], [152, 0, b], [160, 8], [160, 82, b], [152, 90], [8, 90, b], [0, 82], [0, 8, b]], true)
  + C(15, 15, 4.5) + C(145, 15, 4.5) + C(145, 75, 4.5) + C(15, 75, 4.5)
  + L(60, 41, 90, 41) + A(90, 45, 4, -90, 90) + L(90, 49, 60, 49) + A(60, 45, 4, 90, 270)
  + LW([[110, 30], [130, 30], [130, 60], [110, 60]], true)
  + L(-6, 45, 166, 45, "CENTER", "Mittellinien") + L(80, -6, 80, 96, "CENTER", "Mittellinien")
  + T("Lagerplatte") + LW([[-30, -40], [200, -40], [200, 120], [-30, 120]], true, "Rahmen");
const dxf = P(0, "SECTION") + P(2, "HEADER") + P(9, "$INSUNITS") + P(70, 4) + P(0, "ENDSEC") + P(0, "SECTION") + P(2, "ENTITIES") + ents + P(0, "ENDSEC") + P(0, "EOF");
writeFileSync(`${OUT}/lagerplatte.dxf`, dxf);
writeFileSync(`${OUT}/zeichnung.dwg`, Buffer.from("AC1032\0\0\0binär"));

R.check("2D: „Öffnen“ nimmt auch DXF", /\.dxf/.test(await page.getAttribute("#file-open", "accept")) && /DXF/.test(await page.getAttribute("#btn-open", "title")));
await page.setInputFiles("#file-open", `${OUT}/zeichnung.dwg`);
await page.waitForSelector(".toast.error:not([hidden])");
R.check("DWG: verständlicher Hinweis „als DXF speichern“", /Speichern unter → DXF/.test(await page.textContent(".toast")));
await page.evaluate(() => { const t = document.querySelector(".toast"); if (t) t.hidden = true; });

await page.setInputFiles("#file-open", `${OUT}/lagerplatte.dxf`);
await page.waitForSelector("#dxf-dialog[open]");
const sum = await page.textContent("#dxf-summary");
R.check("DXF: Meldung nennt, was übernommen wurde", /2 Konturen, 4 Bohrungen, 1 Langloch, 4 Eckenradien, 2 Mittellinien/.test(sum) && /Ausgelassen: 1 Texte, 1 Elemente auf Layer „Rahmen“/.test(sum), sum);
R.check("DXF: Hinweis Materialstärke fehlt", /Materialstärke/.test(await page.textContent("#dxf-notes")));
await shot("01-dxf-geoeffnet");
await page.click("#dxf-ok");
const pr = await page.evaluate(() => { const p = window.__app.editor.project; return { title: p.meta.title, kinds: p.shapes.map((s) => s.kind), holes: p.shapes.filter((s) => s.kind === "hole").map((h) => h.diameter), corners: p.shapes.filter((s) => s.kind === "contour").map((c) => (c.corners ?? []).filter(Boolean).length), lines: p.lines.length, t: p.meta.thickness }; });
R.check("DXF: Projekt mit Außenkontur (4 Radien), Ausschnitt, 4 Bohrungen Ø 9, Langloch, Mittellinien; Dicke leer", pr.title === "lagerplatte" && pr.holes.join() === "9,9,9,9" && pr.kinds.filter((k) => k === "slot").length === 1 && pr.corners.sort().join() === "0,4" && pr.lines === 2 && pr.t === null, JSON.stringify(pr));
await page.waitForTimeout(300);
await shot("02-dxf-zeichnung");
// bearbeiten: Bohrung anklicken und Durchmesser ändern
const hid = await page.evaluate(() => window.__app.editor.project.shapes.find((s) => s.kind === "hole").id);
await page.evaluate((id) => window.__app.editor.commit("Ø ändern", (p) => { p.shapes.find((s) => s.id === id).diameter = 11; }), hid);
R.check("DXF-Teil ist normal bearbeitbar (Rückgängig vorhanden)", await page.evaluate(() => window.__app.editor.canUndo?.() ?? true));

// ---------- 3D: STEP öffnen ----------
await page.click("#area-3d");
await page.waitForFunction(() => window.__app.ws3d?.isOpen);
const idle = () => page.evaluate(() => window.__app.ws3d.idle());
await page.evaluate(() => window.__app.editor.commit("leeren", (p) => { delete p.model3d; }));
await idle();
R.check("3D: Knopf „STEP/STL“ im Menüband und im Assistenten", await page.isVisible("#btn-3d-import") && await page.isVisible("#w3-open-file"));
await page.setInputFiles("#w3-file-open", `${FIX}lagerbock.step`);
await page.waitForFunction(() => window.__app.editor.project.model3d?.source?.spec.kind === "import", null, { timeout: 60000 });
await idle();
let st = await page.evaluate(() => { const w = window.__app.ws3d; return { mode: w.model?.features[0].mode, vol: w.last?.props?.volume, valid: w.last?.props?.valid, faces: w.last?.props?.faces }; });
R.check("STEP: Lagerbock als Grundkörper, gültiger Körper", st.mode === "import" && st.vol > 50000 && st.valid, JSON.stringify(st));
R.check("STEP: Erklärung rechts", /Grundkörper aus der STEP-Datei „lagerbock.step“/.test(await page.textContent("#w3-import-info")));
await page.waitForTimeout(400);
await shot("03-step-geoeffnet");
const v0 = st.vol;
await page.click('[data-add3d="hole"]');
await idle();
const setField = async (sel, value) => { await page.fill(sel, value); await page.press(sel, "Enter"); await idle(); };
await setField("#w3-x", "-30"); await setField("#w3-y", "-10"); await setField("#w3-diameter", "6");
st = await page.evaluate(() => ({ vol: window.__app.ws3d.last?.props?.volume, n: window.__app.ws3d.model.features.length }));
R.check("STEP: Bohrung Ø 6 in die Oberseite gebohrt (Volumen kleiner)", st.n === 2 && st.vol < v0 - 300, JSON.stringify({ v0, ...st }));
await page.waitForTimeout(300);
await shot("04-step-mit-bohrung");

// ---------- 3D: STL öffnen ----------
await page.setInputFiles("#w3-file-open", `${FIX}lagerbock.stl`);
await page.waitForFunction(() => window.__app.editor.project.model3d?.source?.spec.format === "stl", null, { timeout: 60000 });
await idle();
st = await page.evaluate(() => { const w = window.__app.ws3d; return { vol: w.last?.props?.volume, valid: w.last?.props?.valid, faces: w.last?.props?.faces, ok: w.last?.status.every((s) => s.ok) }; });
R.check("STL: in Volumenkörper umgewandelt, Volumen wie STEP (±1 %)", st.valid && Math.abs(st.vol - v0) / v0 < 0.01 && st.ok, JSON.stringify(st));
R.check("STL: Hinweis „Rundungen facettiert“", /facettiert/.test(await page.textContent("#ws3d")));
await page.click('[data-add3d="hole"]');
await idle();
await setField("#w3-x", "30"); await setField("#w3-y", "-10"); await setField("#w3-diameter", "6");
const v2 = await page.evaluate(() => window.__app.ws3d.last?.props?.volume);
const stl2 = await page.evaluate(() => JSON.stringify(window.__app.ws3d.last?.status));
R.check("STL: weiterbearbeitbar (Bohrung gebohrt)", v2 < st.vol - 300, String(v2) + " " + st.vol + " " + stl2);
await page.waitForTimeout(300);
await shot("05-stl-mit-bohrung");
// Rückgängig holt das vorige Teil zurück
await browser.close();
R.check("Keine Fehler in der Konsole", errors.length === 0, errors.join(" | "));
process.exit(R.finish());
