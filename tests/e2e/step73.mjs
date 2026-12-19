// Bereich Baugruppen: laden, Abhängigkeiten per Klick, Fehler mit Begründung, Schrauben automatisch,
// Normteile, Kollision, Explosion, Stückliste, Export, Mausbedienung im 3D-CAD.
import { launch, reporter, BASE } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.env.OUT ?? "/tmp/asm73";
mkdirSync(OUT, { recursive: true });
const R = reporter();
const b = await launch();
const page = await b.newPage({ viewport: { width: 1400, height: 860 }, deviceScaleFactor: Number(process.env.DSF ?? 1), acceptDownloads: true });
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
page.on("console", (m) => m.type() === "error" && errs.push(m.text()));
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
const idle = () => page.waitForFunction(() => !window.__asm.busy, null, { timeout: 90000 });
await page.goto(new URL("baugruppe.html", BASE).href);
await page.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase("bkbcadx-baugruppe"); q.onsuccess = q.onerror = q.onblocked = () => r(); }));
await page.reload();
await page.waitForSelector("#asm-empty:not([hidden])");
R.check("Leerer Zustand mit Laden und Beispiel", await page.isVisible("#asm-empty-load") && await page.isVisible("#asm-empty-demo"));
R.check("Navigation: Baugruppen aktiv", (await page.getAttribute("#area-asm", "aria-current")) === "page");
R.check("Maus-Hinweis sichtbar", /Mausrad gedrückt/.test(await page.textContent("#asm-mousehint")));
R.check("Schritt für Schritt ganz oben rechts", await page.evaluate(() => document.querySelector("#asm-panel").firstElementChild?.id === "asm-guide"));
await shot("01-leer");

await page.click("#asm-empty-demo");
await page.waitForFunction(() => window.__asm.doc.parts.length === 3, null, { timeout: 90000 });
await idle();
await page.waitForTimeout(300);
const parts = await page.evaluate(() => window.__asm.doc.parts.map((p) => ({ name: p.name, fixed: p.fixed })));
R.check("Beispiel: 3 Teile, das erste fixiert", parts.length === 3 && parts[0].fixed && !parts[1].fixed && !parts[2].fixed, JSON.stringify(parts));
R.check("Baum zeigt fixiert/frei", /fixiert/.test(await page.textContent("#asm-tree-parts")) && /frei/.test(await page.textContent("#asm-tree-parts")));
await shot("02-beispiel");

// echte Mausklicks: Oberseite der Platte, dann Kante der Platte (ganze Kante)
const scr = (p) => page.evaluate((p) => window.__asm.viewer.screenOf(p), p);
const plate = "Grundplatte (Beispiel)", bracket = "Winkel (Beispiel)", strap = "Lasche (Beispiel)";
let s = await scr([80, 50, 12]);
await page.mouse.move(s.x, s.y); await page.waitForTimeout(80);
await page.mouse.click(s.x, s.y);
let picks = await page.evaluate(() => window.__asm.picks.map((r) => window.__asm.label(r)));
R.check("Klick auf Fläche wählt die ebene Fläche", picks.length === 1 && /Grundplatte.*ebene Fläche/.test(picks[0]), picks.join());
await page.keyboard.press("Escape");
s = await scr([80, 0, 12]);
await page.mouse.click(s.x, s.y);
picks = await page.evaluate(() => window.__asm.picks.map((r) => window.__asm.label(r)));
R.check("Klick nahe einer Kante wählt die ganze Kante (160 mm)", picks.length === 1 && /gerade Kante 160 mm/.test(picks[0]), picks.join());
await page.keyboard.press("Escape");

const find = (part, kind, pred) => page.evaluate(([a, b, c]) => window.__asm.find(a, b, c), [part, kind, pred]);
const pick = (ref) => page.evaluate((r) => window.__asm.pick(r), ref);
const plateTop = await find(plate, "face", "t.kind==='plane' && t.n[2]>0.99");
const brBottom = await find(bracket, "face", "t.kind==='plane' && t.n[2]<-0.99");
// Unsinn: Fläche + Bohrung
const brHole20 = await find(bracket, "face", "t.kind==='cyl' && Math.abs(t.axis[2])>0.99 && Math.abs(t.p[1]-20)<1e-6");
await pick(plateTop); await pick(brHole20);
R.check("Unsinnige Kombination: klare Begründung, keine Abhängigkeit", /keine sinnvolle Abhängigkeit/.test(await page.textContent("#asm-nogo")) && (await page.$$(".asm-type")).length === 0);
await page.keyboard.press("Escape");
await pick(plateTop); await pick(brBottom);
const types = await page.$$eval(".asm-type", (x) => x.map((e) => e.dataset.type));
R.check("Zwei Flächen: nur passende Arten angeboten", JSON.stringify(types) === JSON.stringify(["anlage", "buendig", "parallel", "winkel"]), types.join());
const pbTypes = await page.$$eval("#asm-pb-types .asm-pb-btn", (x) => x.map((e) => e.dataset.type));
R.check("Passende Arten auch direkt in der Ansicht", pbTypes.join() === "anlage,buendig,parallel,winkel", pbTypes.join());
await page.mouse.move(5, 500);
await page.waitForTimeout(500);
await page.evaluate(() => { document.getElementById("toast").hidden = true; });
await shot("03-zwei-flaechen-gewaehlt");
await page.click('#asm-pb-types [data-type="anlage"]');
await page.waitForTimeout(200);
let z = await page.evaluate(() => { const p = window.__asm.doc.parts[1]; return p.pose.p[2]; });
R.check("Fläche auf Fläche: Winkel liegt auf der Platte (z = 12)", Math.abs(z - 12) < 1e-3, String(z));
R.check("Freiheitsgrade nach Anlage: 3", (await page.evaluate(() => Object.values(window.__asm.dof)[1].dof)) === 3);
const pH = (x, y) => find(plate, "face", `t.kind==='cyl' && Math.abs(t.p[0]-${x})<1e-6 && Math.abs(t.p[1]-${y})<1e-6`);
const bH = (y) => find(bracket, "face", `t.kind==='cyl' && Math.abs(t.axis[2])>0.99 && Math.abs(t.p[1]-${y})<1e-6`);
await pick(await pH(20, 20)); await pick(await bH(20));
R.check("Bohrung + Bohrung: Konzentrisch angeboten", (await page.$$eval(".asm-type", (x) => x.map((e) => e.dataset.type))).join() === "konzentrisch,winkel");
await page.click('.asm-type[data-type="konzentrisch"]');
// Art vorher im Menüband wählen: dann wird sofort angelegt
await page.click('[data-mate="konzentrisch"]');
await pick(await pH(20, 80)); await pick(await bH(80));
await page.click('[data-mate="konzentrisch"]');
let st = await page.evaluate(() => ({ n: window.__asm.doc.constraints.length, failed: window.__asm.failed.length, dof: window.__asm.dof }));
R.check("Winkel voll bestimmt (3 Abhängigkeiten, 0 Freiheitsgrade)", st.n === 3 && st.failed === 0 && Object.values(st.dof)[1].dof === 0, JSON.stringify(st));
R.check("Baum zeigt „bestimmt“", /bestimmt/.test(await page.textContent("#asm-tree-parts")));
await page.evaluate(() => { window.__asm.clear(); window.__asm.viewer.fit([-1, -1.2, 0.9]); });
await page.waitForTimeout(150);
await shot("04-winkel-ausgerichtet");

// Lasche absichtlich falsch: auf die Platte und zwei Plattenbohrungen (Abstand 60) mit Laschenbohrungen (Abstand 40)
const stBottom = await find(strap, "face", "t.kind==='plane' && t.n[2]<-0.99");
const sH = (x) => find(strap, "face", `t.kind==='cyl' && Math.abs(t.p[0]-${x})<1e-6`);
const add = async (a, b2, type) => { await pick(a); await pick(b2); await page.click(`.asm-type[data-type="${type}"]`); await page.waitForTimeout(100); };
await add(plateTop, stBottom, "anlage");
await add(await pH(140, 20), await sH(20), "konzentrisch");
await add(await pH(140, 80), await sH(60), "konzentrisch");
const bannerTxt = await page.textContent("#asm-banner");
R.check("Fehler: klare Meldung mit Lochabständen", /unterschiedliche Abstände: an „Grundplatte \(Beispiel\)“ 60 mm, an „Lasche \(Beispiel\)“ 40 mm/.test(bannerTxt), bannerTxt);
R.check("Fehler: rote Abhängigkeit im Baum, beteiligte orange", (await page.$$(".asm-con.bad")).length === 1 && (await page.$$(".asm-con.inv")).length >= 1);
R.check("Fehler: Erklärung rechts mit Löschen/Unterdrücken", await page.isVisible("#asm-err") && /Lochabständ/.test(await page.textContent("#asm-err")) && await page.isVisible("#asm-err button.danger"));
const ok2 = await page.evaluate(() => { const c = window.__asm.doc.constraints; return c.filter((x) => !window.__asm.failed.includes(x.id)).length; });
R.check("Übrige Abhängigkeiten bleiben erfüllt", ok2 === 5);
await page.evaluate(() => window.__asm.viewer.fit([-1, -1.2, 0.9]));
await page.waitForTimeout(150);
await shot("05-fehler-lochabstand");
R.check("Fehler steht rechts ganz oben", await page.evaluate(() => document.querySelector("#asm-panel").firstElementChild?.id === "asm-err" && document.querySelector("#asm-panel").scrollTop === 0));
for (let i = 0; i < 3; i++) await page.keyboard.press("Control+z");
await page.waitForTimeout(150);
R.check("Rückgängig entfernt die falschen Abhängigkeiten", (await page.evaluate(() => window.__asm.doc.constraints.length)) === 3 && !(await page.isVisible("#asm-banner")));

// Lasche richtig an den Winkel (senkrechte Fläche außen, x = 0)
const upright = await find(bracket, "face", "t.kind==='plane' && t.n[0]<-0.99");
const bHx = (y) => find(bracket, "face", `t.kind==='cyl' && Math.abs(t.axis[0])>0.99 && Math.abs(t.p[1]-${y})<1e-6`);
await add(upright, stBottom, "anlage");
await add(await bHx(30), await sH(20), "konzentrisch");
await add(await bHx(70), await sH(60), "konzentrisch");
st = await page.evaluate(() => ({ failed: window.__asm.failed.length, dof: Object.values(window.__asm.dof).map((d) => d.dof) }));
R.check("Lasche am Winkel: alles erfüllt und bestimmt", st.failed === 0 && st.dof.every((d) => d === 0), JSON.stringify(st));

// Ziehen eines freien Teils: Normteil einsetzen und ziehen
await page.click("#asm-lib");
await page.click('.asm-lib-kind[data-kind="ISO4032"]');
await page.selectOption("#asm-lib-size", "M6");
R.check("Bibliothek zeigt Normmaße (Mutter M6: SW 10, Höhe 5,2)", /Schlüsselweite 10, Höhe 5,2 mm/.test(await page.textContent("#asm-lib-dims")));
await shot("08-normteil-bibliothek");
await page.click("#asm-lib-ok");
await page.waitForFunction(() => window.__asm.doc.parts.length === 4, null, { timeout: 60000 });
await idle();
const nutId = await page.evaluate(() => window.__asm.doc.parts[3].id);
const p0 = await page.evaluate(() => window.__asm.doc.parts[3].pose.p);
s = await scr([p0[0] + 4, p0[1], p0[2] + 5.2]);
if ((await page.evaluate(() => window.__asm.dragMode)) !== "move") await page.click('[data-drag="move"]'); // Verschieben bewusst einschalten
await page.mouse.move(s.x, s.y); await page.mouse.down(); await page.mouse.move(s.x + 30, s.y + 10, { steps: 5 }); await page.mouse.move(s.x + 60, s.y + 20, { steps: 5 }); await page.mouse.up();
const p1 = await page.evaluate(() => window.__asm.doc.parts[3].pose.p);
R.check("Freies Teil lässt sich ziehen", Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]) > 5, JSON.stringify([p0, p1]));
// fixiertes Teil lässt sich nicht ziehen
const pp = await page.evaluate(() => window.__asm.doc.parts[0].pose.p);
s = await scr([130, 50, 12]);
if ((await page.evaluate(() => window.__asm.dragMode)) !== "move") await page.click('[data-drag="move"]'); // Verschieben bewusst einschalten
await page.mouse.move(s.x, s.y); await page.mouse.down(); await page.mouse.move(s.x + 40, s.y, { steps: 4 }); await page.mouse.up();
R.check("Fixiertes Teil bleibt stehen", JSON.stringify(pp) === JSON.stringify(await page.evaluate(() => window.__asm.doc.parts[0].pose.p)));
await page.evaluate((id) => window.__asm.selectPart(id), nutId);
await page.click("#asm-part-del");
// bestimmtes Teil (Lasche) lässt sich nicht wegziehen
const ls0 = await page.evaluate(() => window.__asm.doc.parts[2].pose.p);
s = await scr([-4, 50, 60]);
if ((await page.evaluate(() => window.__asm.dragMode)) !== "move") await page.click('[data-drag="move"]'); // Verschieben bewusst einschalten
await page.mouse.move(s.x, s.y); await page.mouse.down(); await page.mouse.move(s.x + 50, s.y + 30, { steps: 5 }); await page.mouse.up();
await idle();
const ls1 = await page.evaluate(() => window.__asm.doc.parts[2].pose.p);
R.check("Voll bestimmtes Teil bleibt beim Ziehen an seinem Platz", Math.hypot(ls1[0] - ls0[0], ls1[1] - ls0[1], ls1[2] - ls0[2]) < 0.01, JSON.stringify([ls0, ls1]));

// Farbe ändern
await page.evaluate(() => window.__asm.selectPart(window.__asm.doc.parts[1].id));
await page.click('.asm-color[data-color="#43a047"]');
R.check("Farbe des Teils geändert", (await page.evaluate(() => window.__asm.doc.parts[1].color)) === "#43a047");
R.check("Teil-Eigenschaften zeigen Bohrungen mit Größe", /2× Ø 9 \(M8 Durchgang, mittel\)/.test(await page.textContent("#asm-part-props")));
// Fixierung des einzigen fixierten Teils lösen: geht nicht
await page.evaluate(() => window.__asm.selectPart(window.__asm.doc.parts[0].id));
await page.click("#asm-part-fixed");
R.check("Letztes fixiertes Teil bleibt fixiert (Hinweis)", (await page.evaluate(() => window.__asm.doc.parts[0].fixed)) && /fixiert bleiben/.test(await page.textContent("#toast")));
await page.keyboard.press("Escape");

// Schrauben automatisch
await page.click("#asm-auto");
await page.waitForSelector("#asm-auto-dialog[open]");
const items = await page.$$eval(".asm-auto-list li", (x) => x.map((e) => e.textContent));
R.check("Automatisch: 4 Stellen gefunden (2× M8 × 35 mit Mutter, 2× M6 × 30)", items.length === 4 && items.filter((t) => /M8 × 35.*Mutter/.test(t)).length === 2 && items.filter((t) => /M6 × 30.*Mutter/.test(t)).length === 2, items.join(" | "));
R.check("Längenregel offen angezeigt", items.every((t) => /Klemmlänge .* \+ 2 Scheibe\(n\) à .* \+ Mutter .* \+ 2 Gewindegänge/.test(t)));
await shot("06-schrauben-automatisch");
await page.click("#asm-auto-ok");
await page.waitForFunction(() => window.__asm.doc.parts.length === 3 + 16, null, { timeout: 90000 });
await idle(); await page.waitForTimeout(300);
st = await page.evaluate(() => ({ failed: window.__asm.failed.length, cons: window.__asm.doc.constraints.length, std: window.__asm.doc.parts.filter((p) => p.std).map((p) => window.__asm.dof[p.id].dof) }));
R.check("16 Normteile mit Abhängigkeiten, kein Fehler, nur Drehen um die Achse frei", st.failed === 0 && st.cons === 6 + 32 && st.std.every((d) => d === 1), JSON.stringify(st));
const scrPose = await page.evaluate(() => { const p = window.__asm.doc.parts.find((x) => x.std?.kind === "ISO4762" && x.std.size === "M8"); return p.pose.p; });
R.check("M8-Schraube sitzt auf der Scheibe (Kopfauflage z = 22 + 1,6)", Math.abs(scrPose[2] - 23.6) < 1e-3, JSON.stringify(scrPose));
await page.evaluate(() => window.__asm.clear());
await page.evaluate(() => document.getElementById("asm-v-iso").click());
await page.waitForTimeout(200);
await page.evaluate(() => { document.getElementById("toast").hidden = true; });
await shot("07-verschraubt");
await page.click("#asm-auto");
const again = await page.$$eval(".asm-auto-list li.done", (x) => x.length);
R.check("Zweiter Lauf erkennt: schon verschraubt", again === 4);
await page.click("#asm-auto-dialog button[value=cancel]");

// Kollision
await page.click("#asm-collide");
await page.waitForFunction(() => window.__asm.collisions !== null, null, { timeout: 120000 });
const coll = await page.evaluate(() => window.__asm.collisions);
R.check("Kollisionsprüfung: keine Überschneidung", coll.length === 0, JSON.stringify(coll));
// absichtlich überschneiden: Lasche unterdrückt verschoben? -> Normteil in die Platte setzen
await page.click("#asm-lib");
await page.click('.asm-lib-kind[data-kind="ISO7089"]');
await page.click("#asm-lib-ok");
await page.waitForFunction(() => window.__asm.doc.parts.length === 20, null, { timeout: 60000 });
await idle();
await page.evaluate(() => { const p = window.__asm.doc.parts[19]; window.__asm.setPose(p.id, { p: [80, 50, 11], q: [0, 0, 0, 1] }); });
await page.click("#asm-collide");
await page.waitForFunction(() => window.__asm.collisions?.length > 0, null, { timeout: 120000 });
R.check("Kollision gefunden und rot angezeigt", /überschneiden sich/.test(await page.textContent("#asm-coll")));
await shot("09-kollision");
await page.evaluate(() => window.__asm.selectPart(window.__asm.doc.parts[19].id));
await page.click("#asm-part-del");
await page.click("#asm-coll-close");

// Explosion
await page.fill("#asm-explode", "70");
await page.dispatchEvent("#asm-explode", "input");
await page.waitForTimeout(200);
await page.evaluate(() => { document.getElementById("toast").hidden = true; });
await shot("10-explosion");
await page.fill("#asm-explode", "0");
await page.dispatchEvent("#asm-explode", "input");

// Stückliste
await page.click("#asm-bom");
const bom = await page.evaluate(() => window.__asm.bomRows());
R.check("Stückliste zählt Normteile", bom.some((r) => r.norm === "ISO 4762 – M8 × 35" && r.qty === 2) && bom.some((r) => r.norm === "ISO 7089 – M8" && r.qty === 4) && bom.some((r) => r.norm === "ISO 4032 – M6" && r.qty === 2), JSON.stringify(bom));
await shot("11-stueckliste");
await page.click("#asm-bom-dialog button[value=cancel]");

// Export
const dl = async (kind) => { const [d] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), page.evaluate((k) => window.__asm.exportAs(k), kind)]); return d; };
const stepD = await dl("step");
const stepTxt = await (await import("node:fs")).readFileSync(await stepD.path(), "utf8");
R.check("STEP-Export: Datei mit allen Körpern und Namen", /ISO-10303-21/.test(stepTxt) && /Grundplatte/.test(stepTxt) && (stepTxt.match(/MANIFOLD_SOLID_BREP/g) ?? []).length === 19, String((stepTxt.match(/MANIFOLD_SOLID_BREP/g) ?? []).length));
const jsonD = await dl("json");
const jsonTxt = (await import("node:fs")).readFileSync(await jsonD.path(), "utf8");
R.check("Baugruppen-Datei enthält die STEP-Teile", JSON.parse(jsonTxt).parts.length === 19 && Object.keys(JSON.parse(jsonTxt).files).length === 3);
const csvD = await dl("csv");
R.check("Stückliste als CSV", /Pos;Menge;Benennung/.test((await import("node:fs")).readFileSync(await csvD.path(), "utf8")));

const pdfD = await dl("pdf");
const fs = await import("node:fs"), { execFileSync } = await import("node:child_process");
const pdfPath = await pdfD.path(), pdfBuf = fs.readFileSync(pdfPath);
R.check("PDF-Export: A3-Zeichnung", pdfBuf.subarray(0, 5).toString() === "%PDF-" && pdfBuf.length > 50000, String(pdfBuf.length));
const pdfTxt = execFileSync("pdftotext", [pdfPath, "-"]).toString();
const missing = ["Isometrie", "Vorderansicht", "Draufsicht", "Rechtsansicht", "Stückliste", "ISO 4762 – M8 × 35", "nicht maßstäblich"].filter((t) => !pdfTxt.includes(t));
R.check("PDF enthält Ansichten, Stückliste und Schriftfeld", missing.length === 0, missing.join(", ") + " :: " + JSON.stringify(pdfTxt.match(/ISO 4762[^\n]*/g)));
execFileSync("pdftoppm", ["-png", "-r", "60", "-singlefile", pdfPath, `${OUT}/16-pdf-zeichnung`]);
const stlD = await dl("stl");
const stlBuf = fs.readFileSync(await stlD.path());
const nTri = stlBuf.readUInt32LE(80);
R.check("STL-Export: binär, alle Teile als Netz", nTri > 1000 && stlBuf.length === 84 + nTri * 50, String(nTri));

// Neu laden: Autospeicher stellt alles wieder her
await page.waitForTimeout(700);
await page.reload();
await page.waitForFunction(() => window.__asm?.doc.parts.length === 19, null, { timeout: 120000 });
await idle();
st = await page.evaluate(() => ({ failed: window.__asm.failed.length, cons: window.__asm.doc.constraints.length }));
R.check("Nach Neuladen alles wieder da", st.failed === 0 && st.cons === 38, JSON.stringify(st));

// 3D-CAD: Mausrad gedrückt (auch mit Strg) dreht die Ansicht
const p2 = await b.newPage({ viewport: { width: 1400, height: 860 } });
p2.on("pageerror", (e) => errs.push(e.message));
await p2.goto(new URL("zeichnen.html#3d", BASE).href);
await p2.waitForSelector("#w3-mousehint", { timeout: 60000 });
R.check("3D-CAD: Maus-Hinweis sichtbar", /Mausrad gedrückt halten/.test(await p2.textContent("#w3-mousehint")));
// Mausrad gedrückt + Strg dreht die Ansicht (Kamera bewegt sich, kein Verschieben)
await p2.waitForTimeout(1500);
// Neues Teil beginnt mit der Grundskizze im Raster (dort ist Drehen gesperrt): erst „Fertig“
if (await p2.isVisible("#w3-sk-done")) { await p2.click("#w3-sk-done"); await p2.waitForTimeout(800); }
const vbox = await p2.locator("#w3-view canvas").first().boundingBox();
const cam = () => p2.evaluate(() => { const v = window.__app.ws3d.viewer; return { p: v.camera.position.toArray(), t: v.controls.target.toArray() }; });
const before = await cam();
await p2.mouse.move(vbox.x + vbox.width / 2, vbox.y + vbox.height / 2);
await p2.keyboard.down("Control");
await p2.mouse.down({ button: "middle" });
await p2.mouse.move(vbox.x + vbox.width / 2 + 120, vbox.y + vbox.height / 2 + 40, { steps: 8 });
await p2.mouse.up({ button: "middle" });
await p2.keyboard.up("Control");
await p2.waitForTimeout(200);
const after = await cam();
const moved = Math.hypot(...after.p.map((x, i) => x - before.p[i])), tMoved = Math.hypot(...after.t.map((x, i) => x - before.t[i]));
R.check("3D-CAD: Strg + Mausrad gedrückt dreht (Blickpunkt bleibt, Kamera wandert)", moved > 1 && tMoved < 1e-6, JSON.stringify({ moved, tMoved }));
await p2.screenshot({ path: `${OUT}/12-3d-maushinweis.png` });
await b.close();
R.check("Keine Fehler in der Konsole", errs.length === 0, errs.join(" | "));
process.exit(R.finish());
