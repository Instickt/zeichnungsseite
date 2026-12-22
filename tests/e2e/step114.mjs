// Browser-Prüfung Schritt 114: neue Körperarten im 3D-CAD – Drehteil, Drehkörper, Bahnkörper, Übergang, Rippe/Steg,
// Formschräge, Spiegeln, Pfadmuster, Körper verrechnen, Bedingungen in Skizzen, Baum mit Abhängigkeiten, Eigenschaften, STEP/STL.
// Mit PART=1,3 laufen nur diese Abschnitte (alle sind unabhängig); mit SHOTS=<Ordner> entstehen nebenbei Bildschirmfotos.
import { launch, openApp, reporter } from "./helpers.mjs";
const SHOTS = process.env.SHOTS;
let nr = 0;
const PARTS = process.env.PART?.split(",").map(Number);
const part = (n) => { nr = n * 100; return !PARTS || PARTS.includes(n); };
const browser = await launch();
const R = reporter();
const { page, errors } = await openApp(browser, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1, acceptDownloads: true });
const PI = Math.PI;
const close = (a, b, tol) => Math.abs(a - b) <= tol;
const idle = () => page.evaluate(() => window.__app.ws3d.idle());
const last = async () => { await idle(); return page.evaluate(() => { const l = window.__app.ws3d.last; return { volume: l.props?.volume, valid: l.props?.valid, bbox: l.props?.bbox, status: l.status, bodies: l.bodies.map((b) => ({ id: b.id, volume: b.volume })) }; }); };
const model = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__app.editor.project.model3d)));
const trial = async () => { await page.waitForTimeout(300); await page.waitForFunction(() => !window.__app.ws3d.trialBusy, null, { timeout: 60000 }); await page.waitForTimeout(60); };
const shot = async (name) => { if (!SHOTS) return; await page.waitForTimeout(450); await page.screenshot({ path: `${SHOTS}/${String(++nr).padStart(4, "0")}-${name}.png` }); };
const at = (u, v) => page.evaluate(([u, v]) => { const w = window.__app.ws3d, r = w.viewHost.querySelector("canvas").getBoundingClientRect(), p = w.skMatrix.transformPoint(new DOMPoint(u, -v)); return [r.left + p.x, r.top + p.y]; }, [u, v]);
const at3 = (p) => page.evaluate((p) => { const w = window.__app.ws3d, r = w.viewHost.querySelector("canvas").getBoundingClientRect(), s = w.viewer.toScreen(p); return [r.left + s.x, r.top + s.y]; }, p);
const drag = async (a, b) => { const p = await at(...a), q = await at(...b); await page.mouse.move(...p); await page.mouse.down(); await page.mouse.move((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, { steps: 3 }); await page.mouse.move(...q, { steps: 3 }); await page.mouse.up(); await idle(); };
const tap = async (u, v) => { const p = await at(u, v); await page.mouse.move(...p); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(60); };
const tap3 = async (p) => { const q = await at3(p); await page.mouse.move(...q); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(150); };
const setModel = async (m) => { await page.evaluate((m) => { const w = window.__app.ws3d; if (w.bodyWin.open) w.bodyWin.close(); w.preview = null; w.selected = null; w.fitNext = true; window.__app.editor.commit("Test", (p) => { p.model3d = m; }); }, m); await idle(); await page.evaluate(() => { window.__app.ws3d.viewer.setView("iso"); }); await page.waitForTimeout(100); };
let sid = 0, L;
const rect = (x, y, w, h, r = "0") => ({ id: `r${sid++}`, kind: "rect", x: String(x), y: String(y), w: String(w), h: String(h), r, d: "" });
const circle = (x, y, d) => ({ id: `k${sid++}`, kind: "circle", x: String(x), y: String(y), w: "", h: "", r: "0", d: String(d) });
const solid = (shapes, height, features = [], extra = {}) => ({ source: { spec: { kind: "solid" }, warnings: [], missing: [], thickness: null, at: "2026-12-22" }, features: [{ id: "b", type: "base", name: "Grundkörper", mode: "sketch", direction: "up", angle: "360", shapes, height }, ...features], parameters: [], material: { name: "", density: null }, ...extra });
/** neue Vorlage aus dem offenen Fenster: Ebene wählen und ins Zeichnen wechseln */
const draw = async (btn, where, dist) => { await page.click(btn); await page.selectOption("#w3-bw-where", where); if (dist !== undefined) await page.fill("#w3-bw-dist", dist); await page.click("#w3-bw-draw"); await idle(); await page.waitForTimeout(150); };
const done = async () => { await page.click("#w3-sk-done"); await idle(); await page.waitForTimeout(250); };
const create = async () => { await trial(); await page.click("#w3-bw-ok"); await idle(); await page.waitForTimeout(100); };
const stateText = () => page.textContent("#w3-bw-state");

await page.click("#area-3d");
await page.waitForSelector("#w3-create"); await idle();
const hole = (id, name, x, y, d) => ({ id, type: "hole", name, face: "top", x: String(x), y: String(y), diameter: String(d), depthType: "through", depth: "", counterbore: null, thread: "" });
const two = () => solid([rect(40, 30, 80, 60)], "30", [{ id: "k2", type: "sketch", name: "Kugelzapfen", face: "top", level: "-15", shapes: [circle(80, 30, 40)], operation: "add", height: "40", through: false, newBody: true }]);
// ---------- 1. Neues Teil als Drehteil ----------
if (part(1)) {
await page.click("#w3-sk-rect"); await drag([20, 0], [40, 60]);
await page.click("#w3-sk-rect"); await drag([40, 0], [70, 12]);
await page.click("#w3-sk-line"); await tap(0, -5); await tap(0, 65); await tap(0, 65); await idle();
await page.click("#w3-sk-aux"); await idle();
R.check("Linie als Hilfslinie: ergibt keinen Körper, bleibt als Achse", (await page.locator(".w3-skaux").count()) === 1);
await shot("drehteil-grundskizze-mit-achse");
await done();
await page.click("#w3-hp-turn"); await idle();
L = await last();
const vTurn = PI * (40 ** 2 - 20 ** 2) * 60 + PI * (70 ** 2 - 40 ** 2) * 12;
R.check("Neues Teil als Drehteil: Hilfslinie wird Achse, Volumen exakt", close(L.volume, vTurn, 1), `${L.volume?.toFixed(1)} / ${vTurn.toFixed(1)}`);
await shot("drehteil-fenster-mit-vorschau");
await page.click("#w3-bw-ok"); await idle();
R.check("Drehteil erstellt", (await model())?.features[0].turn?.at === "line");
await page.fill("#w3-name", "Flansch"); await page.press("#w3-name", "Enter"); await idle();
await page.click("#w3-edit-window"); await page.fill("#w3-bw-angle", "270"); await trial();
R.check("Vorschau beim Eintippen: Modell noch unverändert", (await model()).features[0].angle === "360" && await page.evaluate(() => window.__app.ws3d.viewer.ghostOn));
await shot("drehteil-winkel-270-vorschau");
await page.press("#w3-bw-angle", "Enter"); await idle();
L = await last();
R.check("Drehwinkel 270° mit Enter übernommen", close(L.volume, vTurn * 0.75, 1));
}

// ---------- 2. Drehkörper ausschneiden (Rille) ----------
if (part(2)) {
await setModel(solid([circle(0, 0, 80)], "50"));
await page.click("[data-add3d=revolve]"); await page.waitForTimeout(200);
await shot("drehkoerper-fenster-leer");
await draw("#w3-bw-new-profile", "my");
await page.click("#w3-sk-rect"); await drag([70, 20], [90, 30]);
await shot("drehkoerper-profil-zeichnen");
await done();
await page.selectOption("#w3-bw-axis", "left"); await page.fill("#w3-bw-off", "30"); await page.click("#w3-bw-use-cut");
await trial();
R.check("Drehkörper: Vorschau mit Volumen-Änderung", /−/.test(await stateText()), await stateText());
await shot("drehkoerper-rille-vorschau");
await create();
L = await last();
R.check("Rille rundum: Volumen exakt", close(L.volume, PI * 40 ** 2 * 50 - PI * (40 ** 2 - 30 ** 2) * 10, 1) && L.status.every((s) => s.ok), `${L.volume}`);
R.check("Skizze ist jetzt Vorlage im Baum", (await page.locator(".w3-node.is-template").count()) === 1);
await shot("drehkoerper-fertig");
}

// ---------- 3. Bahnkörper: Griff (Rundstab) und Rohr ----------
if (part(3)) {
await setModel(solid([rect(60, 40, 120, 80, "8")], "15"));
await page.click("[data-add3d=sweep]"); await draw("#w3-bw-new-path", "my");
await page.click("#w3-sk-curve");
for (const p of [[20, 14], [28, 48], [60, 60], [92, 48], [100, 14]]) await tap(...p);
await shot("bahnkoerper-kurve-zeichnen");
await tap(100, 14); await idle(); await done();
await page.fill("#w3-bw-d", "12"); await trial();
await shot("bahnkoerper-griff-vorschau");
await create();
L = await last();
R.check("Bahnkörper (Griff) aufgesetzt, gültig", L.valid && L.volume > 143000 + 1000 && L.status.every((s) => s.ok), String(L.volume));
await page.dblclick(".w3-node >> nth=2"); await page.waitForSelector("#w3-bodywin:not([hidden])");
R.check("Doppelklick im Baum öffnet das Fenster wieder", (await page.inputValue("#w3-bw-d")) === "12");
await page.click("#w3-bw-shape-tube"); await page.fill("#w3-bw-wall", "2"); await trial();
await page.click("#w3-bw-use-body"); await create();
L = await last();
R.check("Rohr als eigener Körper: 2 Körper", L.bodies.length === 2, JSON.stringify(L.bodies.map((b) => Math.round(b.volume))));
await shot("rohr-als-eigener-koerper");
}

// ---------- 4. Übergang eckig auf rund ----------
if (part(4)) {
await setModel(solid([rect(50, 50, 100, 100)], "10"));
await page.click("[data-add3d=loft]");
await draw("#w3-bw-new-profiles", "top", "0"); await page.click("#w3-sk-rect"); await drag([10, 10], [90, 90]); await done();
await page.click("#w3-bw-new-profiles"); await page.selectOption("#w3-bw-where", "top"); await page.fill("#w3-bw-dist", "70");
await shot("uebergang-ebene-waehlen");
await page.click("#w3-bw-draw"); await idle(); await page.waitForTimeout(150);
await page.click("#w3-sk-circle"); await drag([50, 50], [70, 50]); await done(); await trial();
await shot("uebergang-vorschau");
await create();
L = await last();
R.check("Übergang Rechteck 80 × 80 auf Kreis Ø40 über 70 mm", L.valid && L.volume > 100000 + 70 * 1257 && L.volume < 100000 + 70 * 6400 && close(L.bbox[1][2], 80, 0.01), String(L.volume));
await shot("uebergang-fertig");
}

// ---------- 5. Rippe und Steg ----------
if (part(5)) {
await setModel(solid([rect(60, 30, 120, 60)], "10", [{ id: "w", type: "sketch", name: "Wand", face: "top", level: "0", shapes: [rect(5, 30, 10, 60)], operation: "add", height: "60", through: false }]));
await page.click("[data-add3d=rib]"); await draw("#w3-bw-new-line", "my");
await page.click("#w3-sk-line"); await tap(10, 60); await tap(80, 10); await shot("rippe-linie-zeichnen"); await tap(80, 10); await idle(); await done();
await page.fill("#w3-bw-t", "8"); await trial(); await shot("rippe-vorschau"); await create();
L = await last();
R.check("Rippe 70 × 50 / 2 × 8: Volumen exakt", close(L.volume, 72000 + 36000 + 14000, 1), String(L.volume));
await shot("rippe-fertig");
await setModel(solid([rect(60, 40, 120, 80, "10")], "40", [{ id: "sh", type: "shell", name: "Gehäuse", thickness: "4" }]));
await page.click("[data-add3d=rib]"); await page.click("#w3-bw-kind-web"); await draw("#w3-bw-new-line", "top", "-10");
await page.click("#w3-sk-line"); await tap(30, 40); await tap(90, 40); await tap(90, 40); await idle(); await done();
await page.fill("#w3-bw-t", "4"); await page.check("#w3-bw-extend"); await trial(); await shot("steg-im-gehaeuse-vorschau"); await create();
L = await last();
R.check("Steg im Gehäuse bis an die Wände", L.status.every((s) => s.ok), JSON.stringify(L.status.at(-1)));
await shot("steg-im-gehaeuse");
}

// ---------- 6. Formschräge ----------
if (part(6)) {
await setModel(solid([rect(50, 30, 100, 60)], "40"));
await page.click("[data-add3d=draft]"); await page.fill("#w3-bw-angle", "5"); await trial(); await shot("formschraege-vorschau");
await page.click("#w3-bw-faces-picked"); await tap3([50, 0, 20]); await tap3([100, 30, 20]);
R.check("Formschräge: zwei Flächen angetippt", (await page.textContent("#w3-bw-count")).startsWith("2 Flächen"), await page.textContent("#w3-bw-count"));
await shot("formschraege-flaechen-antippen");
await page.click("#w3-bw-pick"); await create();
L = await last();
R.check("Formschräge an 2 Flächen angelegt, Unterseite maßhaltig", L.status.every((s) => s.ok) && L.volume < 240000 && close(L.bbox[1][0], 100, 1e-3), JSON.stringify(L.status.at(-1)));
}

// ---------- 7. Spiegeln ----------
if (part(7)) {
await setModel(solid([rect(80, 40, 160, 80, "6")], "12", [hole("h1", "Bohrung 1", 20, 20, 12), { id: "z", type: "sketch", name: "Zapfen", face: "top", level: "0", shapes: [circle(45, 50, 24)], operation: "add", height: "18", through: false }]));
await page.click("[data-add3d=mirror]"); await page.check("#w3-bw-src-h1"); await page.check("#w3-bw-src-z"); await trial(); await shot("spiegeln-vorschau"); await create();
L = await last();
const vm = (160 * 80 - (4 - PI) * 36) * 12;
R.check("Bohrung und Zapfen gespiegelt: Volumen exakt", close(L.volume, vm - 2 * PI * 36 * 12 + 2 * PI * 144 * 18, 1), String(L.volume));
await shot("spiegeln-fertig");
}

// ---------- 8. Pfadmuster ----------
if (part(8)) {
await setModel(solid([rect(100, 60, 200, 120)], "10", [hole("h1", "Bohrung 1", 20, 20, 8), { id: "p", type: "sketch", name: "Bogen", face: "top", level: "0", profileOnly: true, operation: "add", height: "", through: false, shapes: [{ id: "bg", kind: "poly", x: "", y: "", w: "", h: "", r: "0", d: "", closed: false, curve: true, pts: [["20", "20"], ["60", "80"], ["120", "90"], ["180", "30"]].map(([x, y]) => ({ x, y })) }] }]));
await page.click("[data-add3d=pattern]"); await page.click("#w3-pw-src-h1"); await page.click("#w3-pw-path");
await page.selectOption("#w3-bw-path", "p"); await page.fill("#w3-bw-count", "9"); await trial(); await shot("pfadmuster-vorschau"); await create();
L = await last();
R.check("Pfadmuster: 9 Bohrungen auf dem Bogen", close(L.volume, 240000 - 9 * PI * 16 * 10, 1), String(L.volume));
await shot("pfadmuster-fertig");
}

// ---------- 9. Körper verrechnen ----------
if (part(9)) {
await setModel(two());
R.check("Körperliste im Baum mit 2 Körpern", (await page.locator("[data-body]").count()) === 2);
await page.click("[data-body=k2]"); await page.fill("#w3-rename", "Zylinder"); await page.press("#w3-rename", "Enter"); await idle();
R.check("Körper umbenannt", (await model()).bodies?.k2?.name === "Zylinder");
await page.click("[data-add3d=combine]"); await trial(); await shot("verrechnen-vereinigen");
const half = PI * 400 / 2;
await page.click("#w3-bw-op-subtract"); await trial(); await shot("verrechnen-abziehen"); await create();
L = await last();
R.check("Abziehen: Volumen exakt, 1 Körper übrig", L.bodies.length === 1 && close(L.volume, 144000 - half * 15, 1), String(L.volume));
await page.dblclick(".w3-node >> nth=2"); await page.waitForSelector("#w3-bodywin:not([hidden])"); await page.click("#w3-bw-op-intersect"); await trial(); await shot("verrechnen-schnittmenge"); await create();
L = await last();
R.check("Schnittmenge: Volumen exakt", close(L.volume, half * 15, 1), String(L.volume));
}

// ---------- 10. Bedingungen ----------
if (part(10)) {
await setModel(solid([rect(60, 40, 120, 80)], "10"));
await tap3([60, 40, 10]); await page.click("#w3-fp-sketch"); await idle(); await page.waitForTimeout(200);
await page.click("#w3-sk-poly"); for (const p of [[20, 20], [82, 24], [78, 58], [24, 62]]) await tap(...p); await tap(20, 20); await idle();
await page.click("#w3-sk-circle"); await drag([50, 40], [58, 40]);
await page.click("#w3-sk-cons");
const con = async (pts, type, val) => { for (const p of pts) await tap(...p); await page.click(`#w3-con-${type}`); if (val) { await page.fill("#w3-con-val", val); if (type === "length" && val === "60") await shot("bedingungen-laenge-eintippen"); await page.press("#w3-con-val", "Enter"); } await idle(); };
const mid = async (i) => { const p = (await model()).features.at(-1).shapes[0].pts.map((q) => [Number(q.x.replace(",", ".")), Number(q.y.replace(",", "."))]); const a = p[i], b = p[(i + 1) % 4]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
await shot("bedingungen-vorher-schief");
await con([await mid(0)], "horizontal");
await con([await mid(0), await mid(1)], "perpendicular");
await con([await mid(0), await mid(2)], "parallel");
await con([await mid(1), await mid(3)], "parallel");
await con([await mid(0)], "length", "60");
await con([await mid(1)], "length", "30");
let sk = (await model()).features.at(-1);
let P = sk.shapes[0].pts.map((q) => [Number(q.x.replace(",", ".")), Number(q.y.replace(",", "."))]);
R.check("Schiefes Viereck wird mit Bedingungen zum Rechteck 60 × 30", sk.constraints.length === 6 && close(P[1][0] - P[0][0], 60, 1e-3) && close(P[0][1], P[1][1], 1e-3) && close(P[2][1] - P[1][1], 30, 1e-3) && close(P[2][0], P[1][0], 1e-3), JSON.stringify(P));
await shot("bedingungen-rechteck");
await tap(...await mid(0)); await tap(...await mid(1)); await page.click("#w3-con-equal"); await page.waitForTimeout(100);
R.check("Widerspruch wird erklärt, nichts geändert", (await page.textContent("#w3-con-msg")).includes("passt nicht") && (await model()).features.at(-1).constraints.length === 6, await page.textContent("#w3-con-msg"));
await shot("bedingungen-widerspruch");
await page.click("#w3-con-clear");
await page.click('.w3-con-name:has-text("60")');
await page.fill("#w3-con-edit", "80"); await page.press("#w3-con-edit", "Enter"); await idle();
P = (await model()).features.at(-1).shapes[0].pts.map((q) => [Number(q.x.replace(",", ".")), Number(q.y.replace(",", "."))]);
R.check("Maß 60 → 80 geändert, Form bleibt rechtwinklig", close(P[1][0] - P[0][0], 80, 1e-3) && close(P[2][0], P[1][0], 1e-3), JSON.stringify(P));
await done(); await page.keyboard.press("Escape");
}

// ---------- 11. Baum: umbenennen, unterdrücken, Abhängigkeiten ----------
if (part(11)) {
await setModel(solid([rect(80, 40, 160, 80)], "12", [hole("h1", "Bohrung 1", 20, 20, 12), { id: "m", type: "mirror", name: "Spiegeln 1", scope: "features", sources: ["h1"], plane: "x" }, { id: "pt", type: "pattern", name: "Muster 1", source: "h1", kind: "rect", countX: "1", countY: "2", dx: "", dy: "40", count: "", cx: "", cy: "", angle: "360" }]));
await page.click("[data-more=h1]"); await shot("baum-menue");
await page.click("#w3-tm-rename"); await page.fill("#w3-rename", "Schraubenloch"); await page.press("#w3-rename", "Enter"); await idle();
R.check("Umbenennen im Baum", (await model()).features[1].name === "Schraubenloch");
await page.click("[data-more=h1]"); await page.click("#w3-tm-suppress");
R.check("Rückfrage nennt die 2 betroffenen späteren Schritte", (await page.locator("#w3-affected-list li").allTextContents()).join() === "Spiegeln 1,Muster 1");
await shot("baum-rueckfrage-abhaengige");
await page.click("#w3-affected-only"); await idle();
R.check("Nur diesen unterdrückt: spätere Schritte rot mit Ursache", (await page.locator("[data-cause=h1]").count()) === 2);
await shot("baum-fehler-mit-ursache");
await page.click("[data-more=h1]"); await page.click("#w3-tm-suppress"); await idle();
L = await last();
R.check("Wieder aktiviert: alles wieder in Ordnung", L.status.every((s) => s.ok) && close(L.volume, 160 * 80 * 12 - 3 * PI * 36 * 12, 1), String(L.volume));
await page.click("[data-more=h1]"); await page.click("#w3-tm-suppress"); await page.click("#w3-affected-all"); await idle();
R.check("Alle 3 unterdrückt", (await page.locator(".w3-node.is-off").count()) === 3);
await page.click("[data-more=m]"); await page.click("#w3-tm-suppress"); await idle();
R.check("Aktivieren nimmt die Grundlage mit", !(await model()).features[1].suppressed && !(await model()).features[2].suppressed);
await page.click("[data-more=h1]"); await page.click("#w3-tm-delete"); await page.click("#w3-affected-all"); await idle();
R.check("Löschen mit Abhängigen; Rückgängig holt alles zurück", (await model()).features.length === 1);
await page.evaluate(() => window.__app.editor.undo()); await idle();
R.check("Rückgängig", (await model()).features.length === 4);
}

// ---------- 12. Eigenschaften und STEP mit Körpernamen ----------
if (part(12)) {
await setModel({ ...two(), bodies: { k2: { name: "Zylinder Süd" } } });
await page.click("#btn-3d-body");
R.check("Ohne Werkstoff keine Masse", await page.isVisible("#w3-mass-missing"));
await page.selectOption("#w3-material", { label: "Edelstahl 1.4301 (7,9 g/cm³)" }); await idle();
R.check("Richtwert der Dichte: Masse als geschätzt gekennzeichnet", (await page.locator("#w3-body .w3-src.is-est").count()) === 2 && (await page.locator("#w3-body .w3-src.is-calc").count()) === 4);
await page.click("#w3-cmdhelp-close").catch(() => {});
await page.evaluate(() => document.querySelector("#w3-body").scrollIntoView()); await shot("eigenschaften-geschaetzt");
await page.fill("#w3-density", "7,93"); await page.press("#w3-density", "Enter"); await page.click("#w3-body"); await idle();
R.check("Eigene Dichte: eingegeben, Masse berechnet", (await page.locator("#w3-body .w3-src.is-est").count()) === 0 && (await page.locator("#w3-body .w3-src.is-user").count()) === 2);
R.check("Tabelle je Körper", (await page.locator("#w3-bodytable tr").count()) === 3);
await page.evaluate(() => document.querySelector("#w3-body").scrollIntoView()); await shot("eigenschaften-je-koerper");
const step = await page.evaluate(async () => (await window.__app.ws3d.exportSTEP()));
R.check("STEP: 2 Körper mit Namen, wieder eingelesen gültig", step.text.includes("Zylinder Sued") && step.check.valid && step.check.volumeDiff < 1e-6, JSON.stringify(step.check));
await page.click("[data-eye=k2]"); await idle();
const vis = await last();
R.check("Körper ausgeblendet: Volumen des Teils bleibt", vis.bodies.length === 2 && await page.isVisible(".w3-bodyrow.is-hidden"));
await shot("koerper-ausgeblendet");
}

// ---------- 13. STEP und STL unterscheiden ----------
if (part(13)) {
await setModel(two());
const step = await page.evaluate(async () => (await window.__app.ws3d.exportSTEP()));
await page.setInputFiles("#w3-file-open", { name: "halter.step", mimeType: "application/step", buffer: Buffer.from(step.text) }); await page.waitForTimeout(500); await idle();
await page.click(".w3-node >> nth=0");
R.check("STEP = Volumenmodell", (await page.textContent("#w3-import-kind")).includes("Volumenmodell"));
await page.evaluate(() => document.querySelector("#w3-import-kind").scrollIntoView()); await shot("step-volumenmodell");
const stl = await page.evaluate(async () => { const r = await window.__app.ws3d.exportSTL({ tolerance: 0.1, angular: 0.4, binary: false, scale: 1 }); return typeof r.data === "string" ? r.data : new TextDecoder().decode(r.data); });
await page.setInputFiles("#w3-file-open", { name: "halter.stl", mimeType: "model/stl", buffer: Buffer.from(stl) }); await page.waitForTimeout(500); await idle();
await page.click(".w3-node >> nth=0");
R.check("STL = Netzmodell mit klaren Grenzen", (await page.textContent("#w3-import-kind")).includes("Netzmodell") && (await page.textContent("#w3-meshnote")).includes("Geht nicht"));
await page.evaluate(() => document.querySelector("#w3-import-kind").scrollIntoView()); await shot("stl-netzmodell");
await page.click("#btn-3d-body");
R.check("Werte aus dem Netz sind als geschätzt gekennzeichnet", (await page.locator("#w3-body .w3-src.is-est").count()) >= 3);

R.check("Hinweisbild zu jedem neuen Knopf", await page.evaluate(async () => { const out = []; for (const b of document.querySelectorAll('[aria-label="Körper aus Skizzen"] [data-add3d]')) { window.__app.ws3d.showCommandHelp(b.dataset.add3d); const c = document.querySelector("#w3-cmdhelp"); out.push(c?.dataset.cmd === b.dataset.add3d && !!c.querySelector("svg animate, svg animateTransform")); } return out.length === 7 && out.every(Boolean); }));
R.check("Menüband passt bei 1440 px in eine Zeile", await page.evaluate(() => { const b = document.querySelector(".bkb-bar"); return b.scrollWidth <= b.clientWidth + 1; }));
}

R.check("Keine Fehler in der Konsole", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();
process.exit(R.finish());
