// Schritt 173: Reiter „FEM-Analyse“ – Werkstoff, Lager, Last am Teil antippen, rechnen, Ergebnis gegen die Lehrbuch-Formel, Schnitt, Bericht; PC und Handy.
// NUR=pc | studien | handy: nur ein Teil (laufen unabhängig voneinander)
import { reporter } from "./helpers.mjs";
import { GERAET, TEILE, fertig, oeffne, start, tippe, zustand } from "./fem-hilfen.mjs";
const r = reporter(), errors = [], NUR = process.env.NUR ?? "", b = await start();
const seite = async (g) => { const p = await (await b.newContext({ ...GERAET[g], acceptDownloads: true })).newPage(); p.on("pageerror", (e) => errors.push(`${g}: ${e.message}`)); return p; };
const nah = (a, soll, tol) => Math.abs(a / soll - 1) <= tol, min = { from: "min", off: 0 }, max = { from: "max", off: 0 }, mid = { frac: 0.5 };
const ort = (at, n) => ({ art: "flaeche", ref: { at, n } }), links = ort([min, mid, mid], [-1, 0, 0]), rechts = ort([max, mid, mid], [1, 0, 0]);
const basis = (studie, x) => ({ studie, werkstoff: "Baustahl S235JR", lager: [{ id: "l1", art: "fest", orte: [links] }], lasten: [], netz: { stufe: "normal", auto: true }, opt: {}, ...x });
const druecke = (p, sel) => p.evaluate((s) => document.querySelector(s).click(), sel);

if (!NUR || NUR === "pc") {
  const p = await seite("PC"); await oeffne(p, TEILE.balken);
  r.check("PC: Reiter offen, Baum nennt die drei fehlenden Angaben", (await zustand(p)).fehlt.length === 3 && (await p.locator(".fem-fehltz").count()) === 3);
  await p.click("#btn-fem-werkstoff"); r.check("PC: Hinweisbild rechts zum Knopf", (await p.getAttribute("#w3-cmdhelp", "data-cmd")) === "fem-werkstoff" && (await p.locator("#w3-cmdhelp svg animate, #w3-cmdhelp svg animateTransform").count()) > 0);
  await p.selectOption("#fem-mat", "Baustahl S235JR"); await p.click("#fem-win-ok");
  await tippe(p, [100, 10, 5]); r.check("PC: Fläche antippen fragt, was hier passiert", (await p.locator("[data-fem-wahl]").count()) >= 4);
  await p.click('[data-fem-wahl="fem-kraft"]'); const pfeile = () => p.evaluate(() => { let n = 0; window.__app.ws3d.viewer.scene.getObjectByName("fem-zeichen").traverse((o) => { if (o.geometry?.type === "ConeGeometry") n++; }); return n; });
  r.check("PC: ohne Wert sagt das Fenster, was fehlt", /Wert fehlt/.test(await p.textContent("#fem-win .w3-pw-info"))); 
  await p.fill("#fem-wert", "100"); await p.selectOption("#fem-richtung", "-z"); r.check("PC: Pfeile stehen schon beim Eintippen am Teil", (await pfeile()) >= 2 && /10,2 kg/.test(await p.textContent("#fem-win")), String(await pfeile()));
  await p.press("#fem-wert", "Enter"); r.check("PC: Enter übernimmt", await p.evaluate(() => document.getElementById("fem-win").hidden && window.__app.editor.project.model3d.fem.lasten.length === 1));
  await p.evaluate(() => window.__app.ws3d.viewer.setView("left")); await p.click('[data-fem-lager="fest"]'); await tippe(p, [0, 10, 5]); await p.click("#fem-win-ok"); await p.evaluate(() => window.__app.ws3d.viewer.setView("iso"));
  r.check("PC: nichts fehlt mehr", !(await zustand(p)).fehlt.length, (await zustand(p)).fehlt.join(" "));
  await p.click("#btn-fem-rechnen"); let z = await fertig(p, 60000);
  // Kragarm 100 × 20 × 10, 100 N am Ende: u = F·L³/(3·E·I) + Schub ≈ 0,0953 + 0,0008 mm; die Balkenformel lässt die Querdehnung an der
  // Einspannung zu, die starre Einspannung nicht – das Teil ist dadurch gut 1 % steifer
  r.check("PC: Durchbiegung wie im Lehrbuch (2 %)", !!z.ergebnis && nah(z.ergebnis.umax, 0.0953 + 0.0008, 0.02), JSON.stringify(z.ergebnis));
  r.check("PC: Kernaussage oben in der Karte", /Hält rechnerisch: Sicherheit \d/.test(await p.textContent(".fem-k-kopf strong")), await p.textContent(".fem-k-kopf strong"));
  r.check("PC: Kraft im Lager ist gleich der Last", /Einspannung0 N0 N100 N100 N/.test(await p.textContent("#fem-karte")), await p.locator("#fem-karte table").last().textContent());
  const p1 = await p.evaluate(() => { const v = window.__app.ws3d.viewer, q = v.renderer.domElement.getBoundingClientRect(), t = v.toScreen([50, 10, 10]); return [q.left + t.x, q.top + t.y]; }); await p.mouse.click(...p1); await p.waitForTimeout(150);
  // Biegespannung in der Mitte: M/W = 100·50/333,3 = 15 MPa
  const wert = Number(((await p.locator(".fem-schild.sonde span").first().textContent()) ?? "").replace(" MPa", "").replace(",", ".")); r.check("PC: Antippen zeigt den Wert (Mitte: rund 15 MPa)", Math.abs(wert - 15) < 1.2, String(wert));
  await p.click("#btn-fem-schnitt"); r.check("PC: Schnitt zeigt Farben auch innen", await p.evaluate(() => window.__app.ws3d.fem.bild.deckel?.geometry.attributes.position.count > 100)); await p.click("#btn-fem-schnitt");
  await p.click("#btn-fem-bewegen"); const lage = () => p.evaluate(() => window.__app.ws3d.fem.bild.phase); const a = await lage(); await p.waitForTimeout(400); r.check("PC: Verformung bewegt sich", (await lage()) !== a); await p.click("#btn-fem-bewegen");
  await p.selectOption("#fem-feld", "sicher"); r.check("PC: Sicherheit mit eigener Farbskala", /Sicherheit/.test(await p.textContent("#fem-legende")) && /über 10/.test(await p.textContent("#fem-legende")));
  const [d] = await Promise.all([p.waitForEvent("download", { timeout: 30000 }), p.click("#btn-fem-bericht")]); r.check("PC: Bericht als PDF", /fem-bericht\.pdf$/.test(d.suggestedFilename())); if (process.env.PDF) await d.saveAs(process.env.PDF);
  await p.evaluate(() => window.__app.editor.commit("dicker", (q) => { q.model3d.features[0].height = "12"; })); await p.waitForFunction(() => window.__app.ws3d.fem.zustand.bereit, null, { timeout: 20000 });
  r.check("PC: Teil geändert – Ergebnis gilt als veraltet, Lager und Last sitzen noch", /Nicht mehr aktuell/.test(await p.textContent(".fem-k-kopf")) && !(await zustand(p)).fehlt.length);
  await p.click("#fem-zurueck"); await p.click('.fem-row [aria-label="Feste Einspannung löschen"]'); await p.click("#fem-los"); r.check("PC: ohne Lager wird nicht gerechnet, es steht da, was fehlt", !(await zustand(p)).rechnet && (await zustand(p)).fehlt.length === 1);
  await p.evaluate(() => window.__app.editor.undo()); r.check("PC: Rückgängig bringt das Lager zurück", !(await zustand(p)).fehlt.length);
  await p.click("#tab-3d"); await p.waitForTimeout(200); r.check("PC: zurück im 3D-CAD ist alles wie vorher", await p.evaluate(() => !document.body.classList.contains("mode-fem") && document.getElementById("fem-karte").hidden && window.__app.ws3d.viewer.edgePick && document.getElementById("w3-tree").getClientRects().length > 0));
}
if (!NUR || NUR === "studien") {
  const p = await seite("PC"), kraft = (wert, richtung) => [{ id: "k", art: "kraft", orte: [rechts], wert, richtung }], rechne = async (t, f) => { await oeffne(p, t, f); await druecke(p, "#btn-fem-rechnen"); return fertig(p, 60000); };
  let z = await rechne(TEILE.balken, basis("knicken", { lasten: kraft("1000", "normal"), netz: { stufe: "schnell", auto: true } })); // Euler: π²·E·I/(4·L²) = 86,36 kN
  r.check("Studien: Knicklast wie nach Euler (1 %)", nah(z.ergebnis?.formen[0], 86.36, 0.01), String(z.ergebnis?.formen[0]));
  z = await rechne(TEILE.balken, basis("schwingung", { netz: { stufe: "schnell", auto: true } })); // Balken: 0,5596·√(E·I/(ρ·A·L⁴)) = 835,6 Hz
  r.check("Studien: erste Eigenfrequenz wie im Lehrbuch (1 %)", nah(z.ergebnis?.formen[0], 835.6, 0.01), String(z.ergebnis?.formen[0]));
  z = await rechne(TEILE.balken, basis("waerme", { lager: [], lasten: [{ id: "a", art: "tfest", orte: [links], wert: "20" }, { id: "w", art: "leistung", orte: [rechts], wert: "10" }] })); // ΔT = P·L/(k·A) = 92,6 K
  r.check("Studien: Temperatur wie nach Fourier (1 %)", nah(z.ergebnis?.Tmax - 20, 92.59, 0.01), String(z.ergebnis?.Tmax));
  z = await rechne(TEILE.balken, basis("festigkeit", { lager: [{ id: "l1", art: "gleit", orte: [links] }], lasten: kraft("100", "x") }));
  r.check("Studien: zu wenig Lager – das Teil zeigt, wohin es noch kann", z.fehler === "Das Teil ist noch nicht festgehalten" && /rutschen|drehen/.test(await p.textContent(".fem-frei")), z.fehler);
}
if (!NUR || NUR === "handy") {
  const p = await seite("Handy"); await oeffne(p, TEILE.balken, basis("festigkeit", { lager: [], netz: { stufe: "schnell", auto: true } }));
  await tippe(p, [50, 10, 10]); r.check("Handy: Fläche antippen öffnet das Fenster unten", await p.evaluate(() => { const q = document.getElementById("fem-win").getBoundingClientRect(); return q.width > 300 && q.left >= 0 && q.right <= innerWidth && q.bottom <= innerHeight; }));
  await p.evaluate(() => document.querySelector('[data-fem-wahl="fem-druck"]').click()); r.check("Handy: Felder und Knöpfe mindestens 44 px", await p.evaluate(() => [...document.querySelectorAll("#fem-win button:not(.fem-ort), #fem-win select, #fem-win input:not([type=checkbox])")].every((e) => e.getBoundingClientRect().height >= 43.5)));
  await p.evaluate(() => { const i = document.getElementById("fem-wert"); i.value = "0,1"; i.dispatchEvent(new Event("input", { bubbles: true })); document.getElementById("fem-win-ok").click(); });
  await p.evaluate((o) => window.__app.ws3d.fem.change("Lager", (s) => s.lager.push({ id: "l", art: "fest", orte: [o] })), links);
  await druecke(p, "#btn-fem-rechnen"); const z = await fertig(p, 60000); r.check("Handy: rechnet und zeigt das Ergebnis", !!z.ergebnis && (await p.locator("#fem-karte:not([hidden])").count()) === 1, JSON.stringify(z));
  r.check("Handy: Teil steht über der Karte, nichts ragt hinaus", await p.evaluate(() => { const v = window.__app.ws3d.viewer, k = document.getElementById("fem-karte").getBoundingClientRect(), q = v.renderer.domElement.getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && [[0, 0, 0], [100, 20, 10]].every((c) => { const s = v.toScreen(c); return s.x > 0 && s.x < q.width && q.top + s.y < k.top; }); }));
  r.check("Handy: Knöpfe in der Karte mindestens 44 px", await p.evaluate(() => [...document.querySelectorAll("#fem-karte button, #fem-karte select")].filter((e) => e.getClientRects().length).every((e) => e.getBoundingClientRect().height >= 43.5)));
  if (process.env.BILD) await p.screenshot({ path: process.env.BILD });
}
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await b.close(); process.exit(r.finish());
