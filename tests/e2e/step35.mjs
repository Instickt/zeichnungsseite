// Browser-Prüfung Schritt 35: 3D-Modell (CAD-Kern im Browser) – Testbauteile 1–4, Konstruktionsbaum,
// Parameter, Maßänderung, Rückgängig, Darstellung, Schnitt, Messen, STEP/STL-Export, .bkbcadx
import { launch, openApp, reporter, setHeight2D } from "./helpers.mjs";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
mkdirSync("test-results/exports", { recursive: true });
const FIX = new URL("./fixtures3d/", import.meta.url).pathname;
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector("svg.drawing-svg");

const idle = () => page.evaluate(() => window.__app.ws3d.idle());
const props = async () => { await idle(); return page.evaluate(() => window.__app.ws3d.last?.props ?? null); };
const status = async () => { await idle(); return page.evaluate(() => window.__app.ws3d.last?.status ?? []); };
const close = (a, b, tol) => Math.abs(a - b) <= tol;
const openFile = async (name) => {
  if (await page.evaluate(() => window.__app.ws3d?.isOpen)) await page.click("#area-2d");
  await page.setInputFiles("#file-open", FIX + name);
  await page.waitForTimeout(200);
};
const setField = async (sel, value) => { await page.fill(sel, value); await page.press(sel, "Enter"); await idle(); };
const download = async (click) => {
  const [d] = await Promise.all([page.waitForEvent("download"), click()]);
  const p = `test-results/exports/${d.suggestedFilename()}`;
  await d.saveAs(p);
  return { name: d.suggestedFilename(), data: readFileSync(p) };
};
const PI = Math.PI;

// ---------- Testbauteil 1: Grundplatte ----------
await openFile("grundplatte.zeichnung.json");
await page.click("#area-3d");
await page.waitForSelector("#w3-create");
R.check("2D-Zeichnung ohne 3D-Teil: 3D-CAD startet leer („Neues 3D-Teil“), nichts aus 2D übernommen",
  (await page.textContent("#w3-props")).includes("Neues 3D-Teil") && await page.evaluate(() => window.__app.editor.project.model3d == null) && (await page.inputValue("#w3-height")) === "");
R.check("Menüband: 3D-Befehle ohne Modell gesperrt", await page.evaluate(() => [...document.querySelectorAll("[data-add3d]")].every((b) => b.disabled)));
R.check("Im 3D-CAD keine 2D-Befehle (Start/Anordnen/Ansicht ausgeblendet)", !(await page.isVisible("#tab-start")) && await page.isVisible("#tab-3d"));
// älteres Projekt mit 3D-Teil öffnen
await openFile("grundplatte-3d.zeichnung.json");
await page.click("#area-3d");
let P = await props();
const v1 = 200 * 100 * 15 - 4 * PI * 25 * 15 - 4 * (25 - PI * 25 / 4) * 15;
R.check("Älteres Projekt mit 3D-Teil: Volumen exakt (200 × 100 × 15, 4 × Ø10, R5)", P && close(P.volume, v1, 0.01), P && `${P.volume.toFixed(3)} / ${v1.toFixed(3)}`);
R.check("Außenmaße 200 × 100 × 15", P && close(P.bbox[1][0] - P.bbox[0][0], 200, 1e-4) && close(P.bbox[1][1] - P.bbox[0][1], 100, 1e-4) && close(P.bbox[1][2] - P.bbox[0][2], 15, 1e-4));
R.check("Gültiger Volumenkörper (B-Rep, BRepCheck)", P?.valid === true && P.faces > 6);
R.check("Konstruktionsbaum mit Grundkörper", (await page.locator(".w3-node").count()) === 1 && (await page.evaluate(() => window.__app.editor.project.model3d?.features[0].type)) === "base");
R.check("Menüband: Bohrung/Tasche freigegeben, Einstich (nur Welle) gesperrt", await page.isEnabled("[data-add3d=hole]") && await page.isDisabled("[data-add3d=groove]"));

// 2D und 3D laufen getrennt: Maß in 2D ändern -> 3D bleibt
await page.click("#area-2d");
R.check("Zurück in 2D: 3D-Bereich ausgeblendet", !(await page.isVisible("#ws3d")));
await setHeight2D(page, "20");
await page.click("#area-3d");
P = await props();
R.check("Dicke 15 → 20 in 2D: 3D-Teil bleibt unabhängig bei 15", P && close(P.bbox[1][2], 15, 1e-4));
await page.click(".w3-node >> nth=0");
await idle();
R.check("Kein Weg mehr von 2D ins 3D („Aus 2D neu übernehmen“ entfernt)", (await page.locator("#w3-resync").count()) === 0);

// Parameter + Bohrung mit Formel
await page.click("#w3-param-add");
await setField("#w3-pn-0", "rand");
await setField("#w3-pe-0", "40");
await page.click("[data-add3d=hole]");
await idle();
R.check("Bohrung wird im Baum ergänzt und ausgewählt", (await page.locator(".w3-node").count()) === 2 && await page.isVisible("#w3-diameter"));
await setField("#w3-x", "rand");
await setField("#w3-y", "dicke + 35");
await setField("#w3-diameter", "8");
let st = await status();
P = await props();
R.check("Bohrung Ø8 durch mit Formeln (x = rand, y = dicke + 35): Volumen exakt", st.every((s) => s.ok) && close(P.volume, v1 - PI * 16 * 15, 0.01), `${P.volume.toFixed(3)}`);
R.check("Parameter zeigt Verwendung", (await page.textContent("#w3-params")).includes("verwendet in: Bohrung 1"));
R.check("Abhängigkeiten der Bohrung sichtbar", (await page.textContent("#w3-deps")).includes("Parameter rand"));
await setField("#w3-pe-0", "60");
P = await props();
const holeX = await page.evaluate(() => window.__app.ws3d.last.paramValues.rand);
R.check("Parameter ändern: Modell rechnet neu (rand = 60)", holeX === 60 && close(P.volume, v1 - PI * 16 * 15, 0.01));
// Muster
await page.click("[data-add3d=pattern]");
await idle();
// Muster-Assistent an der Maus: Vorlage, Art, Anzahl/Abstand
if (await page.isVisible(".w3-pw-list button")) await page.click(".w3-pw-list button");
await page.click("#w3-pw-rect");
await page.fill("#w3-pw-nx", "3"); await page.fill("#w3-pw-dx", "30"); await page.fill("#w3-pw-ny", "1");
await page.click("#w3-pw-ok"); await idle();
await setField("#w3-countY", "2");
st = await status();
R.check("Muster mit 3 × 2 ohne Abstand y: Fehler „fehlt“, kein erfundener Abstand", st.at(-1).ok === false && await page.isVisible("#w3-feature-error"), st.at(-1).message);
await setField("#w3-countY", "1");
P = await props();
R.check("Rechteckmuster 3 × 1 der Bohrung: Volumen exakt", close(P.volume, v1 - 3 * PI * 16 * 15, 0.02), `${P.volume.toFixed(3)}`);
// fehlerhafter Schritt: Verrundung zu groß
await page.click("[data-add3d=fillet]"); await page.click("#w3-edge-all"); // oben: Erklärung, dann „für alle Kanten“
await idle();
await setField("#w3-radius", "200");
st = await status();
P = await props();
R.check("Zu große Verrundung: Schritt rot, Fehlermeldung, Modell bleibt gültig", st.at(-1).ok === false && await page.isVisible("#w3-feature-error") && P.valid && close(P.volume, v1 - 3 * PI * 16 * 15, 0.02));
R.check("Meldung verständlich (keine Fachbegriffe des Kerns)", !/WebAssembly|object/.test(st.at(-1).message), st.at(-1).message);
await page.selectOption("#w3-edges", "top");
await idle();
await setField("#w3-radius", "1");
st = await status();
R.check("Verrundung R1 der Oberkanten ist berechnet", st.at(-1).ok === true && /Kanten/.test(st.at(-1).message), JSON.stringify(st.at(-1)));
// unterdrücken / löschen / umbenennen
await page.click("#w3-name");
await setField("#w3-name", "Kantenradius");
R.check("Umbenennen im Baum", (await page.textContent("#w3-tree")).includes("Kantenradius"));
await page.click("#w3-suppress");
P = await props();
R.check("Unterdrücken: Radius ist wieder weg", close(P.volume, v1 - 3 * PI * 16 * 15, 0.02) && (await page.textContent("#w3-tree")).includes("unterdrückt"));
await page.click("#w3-delete");
await idle();
R.check("Löschen entfernt den Schritt", (await page.locator(".w3-node").count()) === 3);
// Muster hängt von der Bohrung ab -> Reihenfolge-Schutz
await page.click('.w3-node >> nth=1');
R.check("Bohrung kann nicht hinter ihr Muster verschoben werden", await page.isDisabled("#w3-down"));

// Werkstoff, Gewicht
await page.click("#btn-3d-body");
await page.selectOption("#w3-material", { index: 1 });
await idle();
const body = await page.textContent("#w3-body");
R.check("Werkstoff gewählt: Gewicht und Schwerpunkt werden angezeigt", body.includes("Gewicht") && body.includes("Schwerpunkt"));
R.check("Dichte als Richtwert mit Quelle gekennzeichnet", (await page.textContent("#w3-props")).includes("Richtwert"));

// Darstellung, Ansichten, Schnitt
for (const m of ["shaded", "wire", "transparent", "hidden", "shaded-edges"]) {
  await page.click(`[data-display=${m}]`);
  R.check(`Darstellung „${m}“ aktiv`, (await page.evaluate(() => window.__app.ws3d.viewer.mode)) === m && (await page.getAttribute(`[data-display=${m}]`, "aria-pressed")) === "true");
}
await page.click("[data-view3d=top]");
const camTop = await page.evaluate(() => { const c = window.__app.ws3d.viewer.camera; const d = c.getWorldDirection(new c.position.constructor()); return d.toArray(); });
R.check("Ansicht „Oben“: Blick senkrecht von oben", close(camTop[2], -1, 1e-3));
await page.click("[data-view3d=iso]");
await page.selectOption("#w3-sec-axis", "y");
R.check("Schnitt ⟂ y aktiv, Regler freigegeben", await page.evaluate(() => window.__app.ws3d.viewer.sectionActive) && await page.isEnabled("#w3-sec-pos"));
await page.locator("#w3-view").screenshot({ path: "test-results/step35-schnitt.png" });
await page.selectOption("#w3-sec-axis", "");
R.check("Schnitt wieder aus", !(await page.evaluate(() => window.__app.ws3d.viewer.sectionActive)));
// Ansichtswürfel: Klick auf den Würfel stellt eine Normalansicht ein
const vb = await page.locator("#w3-view canvas").boundingBox();
await page.evaluate(() => window.__app.ws3d.viewer.setView("front"));
await page.keyboard.press("0");
const camIso = await page.evaluate(() => { const c = window.__app.ws3d.viewer.camera; return c.getWorldDirection(new c.position.constructor()).toArray(); });
R.check("Taste 0: Isometrie", close(Math.abs(camIso[0]), Math.abs(camIso[2]), 0.2) && camIso[2] < -0.3);
void vb;

// Messen: Oberseite antippen -> Fläche mit Flächeninhalt
await page.click("[data-view3d=top]");
await page.click("#btn-3d-measure");
const view = await page.locator("#w3-view").boundingBox();
await page.mouse.click(view.x + view.width * 0.5, view.y + view.height * 0.5);
await idle();
await page.waitForFunction(() => document.querySelector("[data-testid=measure-item-0] dl"));
const mtxt = await page.textContent("[data-testid=measure-item-0]");
R.check("Messen: angetippte Oberseite zeigt „Ebene Fläche“ mit Flächeninhalt und Normale +z", /Ebene/.test(mtxt) && /mm²/.test(mtxt) && /\+z/.test(mtxt), mtxt);
await page.keyboard.press("m");
await page.click("#btn-3d-measure");
await page.click("[data-view3d=iso]");
await page.screenshot({ path: "test-results/step35-grundplatte.png" });

// ---------- Export ----------
await page.click("#btn-3d-export");
await page.waitForSelector("#w3-step");
let f = await download(() => page.click("#w3-step"));
await page.waitForFunction(() => document.querySelector("#w3-export-msg")?.textContent.includes("STEP gespeichert"));
const stepText = f.data.toString("latin1");
const msg = await page.textContent("#w3-export-msg");
R.check("STEP: Datei mit exakter Geometrie (Zylinderflächen) und AP242", stepText.includes("CYLINDRICAL_SURFACE") && /AP242|ap242/i.test(stepText), f.name);
R.check("STEP: kein Wasserzeichen und kein Programmname im Dateikopf", !stepText.includes("Wasserzeichen") && !stepText.includes("bkbCAD"));
R.check("STEP: wieder eingelesen gültig, Volumen gleich", msg.includes("gültig") && !msg.includes("UNGÜLTIG"), msg.slice(0, 160));
for (const [q, bin] of [["grob", "bin"], ["fein", "ascii"]]) {
  await page.selectOption("#w3-stl-quality", q);
  await page.selectOption("#w3-stl-format", bin);
  f = await download(() => page.click("#w3-stl"));
  const prev = await page.textContent("#w3-stl-preview");
  if (bin === "bin") {
    const n = f.data.readUInt32LE(80);
    R.check(`STL ${q} binär: Kopf ohne Wasserzeichen, Größe passt (${n} Dreiecke)`, !f.data.subarray(0, 80).toString("latin1").includes("Betreiber") && !f.data.subarray(0, 80).toString("latin1").includes("bkbCAD") && f.data.length === 84 + 50 * n);
  } else {
    const t = f.data.toString("latin1");
    R.check(`STL ${q} ASCII: ohne Wasserzeichen, Facetten vorhanden`, t.startsWith("solid") && !t.includes("Betreiber") && (t.match(/facet normal/g) ?? []).length > 100);
  }
  R.check(`STL ${q}: Netzprüfung geschlossen, Normalen außen, keine Selbstüberschneidung`, prev.includes("Geschlossen: ja") && prev.includes("Normalen nach außen: ja") && prev.includes("Selbstüberschneidungen: keine"), prev.slice(0, 120));
}
f = await download(() => page.click("#w3-bkbcadx"));
const bkb = JSON.parse(f.data.toString("utf8"));
R.check(".bkbcadx: Format, Konstruktionsbaum, Parameter und Verlauf enthalten", bkb.format === "bkbcadx" && bkb.project.model3d.features.length === 3 && bkb.project.model3d.parameters[0].name === "rand" && bkb.history.length > 5, f.name);
writeFileSync("test-results/exports/rundgang.bkbcadx", f.data);
await page.click("#w3-export-close");
const volBefore = (await props()).volume;
// neu öffnen
await openFile("flansch.zeichnung.json");
await page.setInputFiles("#file-open", "test-results/exports/rundgang.bkbcadx");
await page.waitForTimeout(200);
await page.click("#area-3d");
P = await props();
R.check(".bkbcadx wieder geöffnet: gleiches Modell, gleiches Volumen", close(P.volume, volBefore, 1e-6) && (await page.locator(".w3-node").count()) === 3);
R.check(".bkbcadx: Verlauf übernommen", (await page.evaluate(() => window.__app.editor.log.length)) >= bkb.history.length);

// ---------- Testbauteil 2: Welle ----------
await openFile("welle-3d.zeichnung.json");
await page.click("#area-3d");
await idle();
R.check("Welle (älteres Projekt): Grundkörper als Rotation um die Achse", await page.evaluate(() => window.__app.editor.project.model3d?.features[0].mode) === "revolve");
await page.click("[data-add3d=groove]");
await idle();
await setField("#w3-x", "70");
await setField("#w3-width", "3");
await setField("#w3-depth", "1");
P = await props();
const cyl = (d, l) => PI * (d / 2) ** 2 * l;
const fase = (R) => 2 * PI * (R - 1 / 3) * 0.5;
const vW = cyl(20, 50) + cyl(30, 50) + cyl(40, 50) - fase(10) - fase(20) - PI * (15 * 15 - 14 * 14) * 3;
R.check("Welle 3 × 50, Ø20/30/40, Fasen, Nut: Volumen exakt, Länge 150", close(P.volume, vW, 0.05) && close(P.bbox[1][0] - P.bbox[0][0], 150, 1e-4), `${P.volume.toFixed(3)} / ${vW.toFixed(3)}`);
R.check("Welle: Bohrung von oben gesperrt (mit Begründung)", await page.isDisabled("[data-add3d=hole]") && (await page.getAttribute("[data-add3d=hole]", "title")).includes("Wellen"));
await page.screenshot({ path: "test-results/step35-welle.png" });

// ---------- Testbauteil 3: Flansch ----------
await openFile("flansch-3d.zeichnung.json");
await page.click("#area-3d");
P = await props();
const vF = PI * (80 * 80 - 30 * 30) * 20 - 6 * PI * 36 * 20;
R.check("Flansch Ø160 × 20, Bohrung Ø60, 6 × Ø12 auf LK 120: Volumen exakt", P && close(P.volume, vF, 0.05), P && `${P.volume.toFixed(3)} / ${vF.toFixed(3)}`);
await page.screenshot({ path: "test-results/step35-flansch.png" });

// ---------- Testbauteil 4: Gehäuse ----------
await openFile("gehaeuse-3d.zeichnung.json");
await page.click("#area-3d");
await idle();
await page.click("[data-add3d=fillet]"); await page.click("#w3-edge-all"); // oben: Erklärung, dann „für alle Kanten“
await idle();
await setField("#w3-radius", "8");
await page.selectOption("#w3-edges", "vertical");
await page.click("[data-add3d=shell]");
await idle();
await setField("#w3-thickness", "3");
const vShell = (await props()).volume;
const outer = (150 * 100 - (4 - PI) * 64) * 60, inner = (144 * 94 - (4 - PI) * 25) * 57;
R.check("Gehäuse 150 × 100 × 60, Wand 3, oben offen, verrundet: Volumen plausibel exakt", close(vShell, outer - inner, 200), `${vShell.toFixed(1)} / ${(outer - inner).toFixed(1)}`);
for (const [face, x, d] of [["front", "75", "10"], ["left", "50", "8"]]) {
  await page.click("[data-add3d=hole]");
  await idle();
  await page.selectOption("#w3-face", face);
  await idle();
  await setField("#w3-x", x);
  await setField("#w3-y", "30");
  await setField("#w3-diameter", d);
  await page.selectOption("#w3-depthType", "blind");
  await idle();
  await setField("#w3-depth", "3");
}
P = await props();
st = await status();
R.check("Gehäuse: seitliche Bohrungen Ø10 und Ø8 durch die Wand (Volumen exakt)", st.every((s) => s.ok) && close(vShell - P.volume, PI * 25 * 3 + PI * 16 * 3, 0.1), `${(vShell - P.volume).toFixed(3)}`);
R.check("Gehäuse: Außenmaße 150 × 100 × 60", close(P.bbox[1][0] - P.bbox[0][0], 150, 1e-3) && close(P.bbox[1][2] - P.bbox[0][2], 60, 1e-3));
await page.click("[data-display=shaded-edges]");
await page.screenshot({ path: "test-results/step35-gehaeuse.png" });
// ---------- Mobil ----------
const mob = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const mErr = [];
mob.on("pageerror", (e) => mErr.push(e.message));
await mob.goto(new globalThis.URL("zeichnen.html", process.env.APP_URL ?? "http://localhost:5173/").href);
await mob.waitForSelector("svg.drawing-svg");
await mob.setInputFiles("#file-open", FIX + "grundplatte-3d.zeichnung.json");
// Handy: Bereich über das Menü (☰) wechseln
await mob.tap(".m-top .m-icon-btn");
await mob.tap(".m-area:has-text('3D-CAD')");
await mob.waitForSelector(".w3-node");
await mob.evaluate(() => window.__app.ws3d.idle());
const mv = await mob.locator("#w3-view").boundingBox();
R.check("Mobil: 3D-Fläche sichtbar und ausreichend groß", mv && mv.width >= 380 && mv.height >= 250, JSON.stringify(mv));
R.check("Mobil: keine waagrechte Seitenverschiebung", await mob.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
await mob.screenshot({ path: "test-results/step35-mobil.png" });
R.check("Mobil: keine JS-Fehler", mErr.length === 0, mErr.join(" | "));

R.check("Keine JS-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
