// Browser-Prüfung Schritt 76: Hotfix – Abhängigkeits-Modus endet nach dem Setzen (Knopf wieder normal),
// neue Abhängigkeit „Mittellinie“ (Mittellinien eingeblendet und direkt antippbar),
// 3D-CAD: Doppelklick ins Leere und gedrückt halten dreht die Ansicht (Laptop/Touchpad).
import { launch, reporter, BASE } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.env.OUT ?? "/tmp/asm76";
const FIX = new URL("./fixtures/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const b = await launch();
const R = reporter();
const page = await b.newPage({ viewport: { width: 1400, height: 860 }, deviceScaleFactor: process.env.OUT ? 2 : 1 });
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
const shot = (p, n) => p.screenshot({ path: `${OUT}/${n}.png` });
const idle = () => page.waitForFunction(() => !window.__asm.busy, null, { timeout: 90000 });
await page.goto(new URL("baugruppe.html", BASE).href);
await page.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase("bkbcadx-baugruppe"); q.onsuccess = q.onerror = q.onblocked = () => r(); }));
await page.reload();
await page.waitForSelector("#asm-empty:not([hidden])");
await page.click("#asm-empty-demo");
await page.waitForFunction(() => window.__asm.doc.parts.length === 3, null, { timeout: 90000 });
await idle();
await page.evaluate(() => {
  const [, w, s] = window.__asm.doc.parts;
  window.__asm.setPose(w.id, { p: [0, 300, 0], q: [0, 0, 0, 1] });
  window.__asm.setPose(s.id, { p: [140, 40, 60], q: [0, 0, 0, 1] });
});
await idle();
await page.evaluate(() => window.__asm.viewer.fit([-0.6, -1, 0.7]));
await page.waitForTimeout(300);

const btn = '[data-mate="konzentrisch"]';
R.check("Leiste: Knopf heißt „Mittellinie“", (await page.textContent(btn)).trim() === "Mittellinie");
R.check("Vorher: Knopf nicht hervorgehoben, keine Mittellinien", await page.getAttribute(btn, "aria-pressed") === "false" && !(await page.evaluate(() => window.__asm.viewer.axesOn)));
await page.click(btn);
R.check("Knopf drücken: hervorgehoben, Mittellinien eingeblendet",
  await page.getAttribute(btn, "aria-pressed") === "true" && await page.evaluate(() => window.__asm.viewer.axesOn && [...window.__asm.viewer.parts.values()].some((p) => p.axisLines)));
await page.evaluate(() => { document.getElementById("toast").hidden = true; });
await shot(page, "01-mittellinien-eingeblendet");

// Bildschirmpunkt auf der Mittellinie einer Bohrung (Teil, Fläche bei x/y)
const axisPoint = (name, x, y) => page.evaluate(([n, x, y]) => {
  const A = window.__asm, p = A.doc.parts.find((q) => q.name === n), pv = A.viewer.parts.get(p.id);
  const g = A.geom(p.geom);
  const f = g.faces.find((t) => t.kind === "cyl" && Math.abs(t.p[0] - x) < 1e-6 && Math.abs(t.p[1] - y) < 1e-6);
  const s = pv.axes.find((a) => a.faces.includes(f.id));
  const m = pv.group.matrixWorld.elements;
  const T = (v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]];
  const a = T(s.a), b2 = T(s.b);
  const pt = A.viewer.screenOf([a[0] + 0.85 * (b2[0] - a[0]), a[1] + 0.85 * (b2[1] - a[1]), a[2] + 0.85 * (b2[2] - a[2])]);
  return { ...pt, face: f.id, part: p.id };
}, [name, x, y]);
const ap = await axisPoint("Grundplatte (Beispiel)", 20, 20);
await page.mouse.click(ap.x, ap.y);
await idle(); // gewähltes Teil rückt als Drehpunkt in die Mitte – danach weitermessen
const pk = await page.evaluate(() => window.__asm.picks);
R.check("Mittellinie der Bohrung antippen wählt die Bohrung", pk.length === 1 && pk[0].part === ap.part && pk[0].kind === "face" && pk[0].id === ap.face, JSON.stringify({ pk, ap }));
const bp = await axisPoint("Lasche (Beispiel)", 20, 20);
await page.mouse.click(bp.x, bp.y);
await idle();
const st = await page.evaluate(() => ({ cons: window.__asm.doc.constraints.map((c) => c.type), failed: window.__asm.failed.length, axes: window.__asm.viewer.axesOn }));
R.check("Zweite Mittellinie antippen: Abhängigkeit „Mittellinie“ gesetzt", st.cons.join() === "konzentrisch" && st.failed === 0, JSON.stringify(st));
R.check("Danach: Modus aus, kein Knopf hervorgehoben, Mittellinien ausgeblendet",
  !st.axes && (await page.$$eval("[data-mate]", (x) => x.filter((e) => e.getAttribute("aria-pressed") === "true").length)) === 0);
const axisOk = await page.evaluate(() => {
  const A = window.__asm, c = A.doc.constraints[0], ga = A.world(c.a), gb = A.world(c.b);
  const w = [gb.p[0] - ga.p[0], gb.p[1] - ga.p[1], gb.p[2] - ga.p[2]], k = w[0] * ga.d[0] + w[1] * ga.d[1] + w[2] * ga.d[2];
  return { off: Math.hypot(w[0] - k * ga.d[0], w[1] - k * ga.d[1], w[2] - k * ga.d[2]), par: Math.abs(Math.abs(ga.d[0] * gb.d[0] + ga.d[1] * gb.d[1] + ga.d[2] * gb.d[2]) - 1) };
});
R.check("Mittellinien liegen aufeinander", axisOk.off < 1e-3 && axisOk.par < 1e-6, JSON.stringify(axisOk));
R.check("Rechts: Erklärung „nur noch entlang dieser Linie schieben“", /nur noch entlang dieser Linie schieben/.test(await page.textContent("#asm-panel")));
await page.evaluate(() => { document.getElementById("toast").hidden = true; });
await shot(page, "02-mittellinie-gesetzt");
// Nächste Abhängigkeit: Knopf muss wieder aktiv gewählt werden
await page.click('[data-mate="anlage"]');
R.check("Nächste Abhängigkeit: Knopf erneut drücken hebt ihn wieder hervor", await page.getAttribute('[data-mate="anlage"]', "aria-pressed") === "true");
await page.keyboard.press("Escape");

// 3D-CAD: Doppelklick ins Leere + gedrückt halten dreht
const p2 = await b.newPage({ viewport: { width: 1400, height: 860 }, deviceScaleFactor: process.env.OUT ? 2 : 1 });
p2.on("pageerror", (e) => errs.push(e.message));
await p2.goto(new URL("zeichnen.html#3d", BASE).href);
await p2.waitForFunction(() => window.__app?.ws3d?.isOpen, null, { timeout: 60000 });
await p2.setInputFiles("#w3-file-open", `${FIX}lagerbock.step`);
await p2.waitForFunction(() => window.__app.editor.project.model3d?.source?.spec.kind === "import", null, { timeout: 60000 });
await p2.waitForFunction(() => !!window.__app.ws3d.viewer.meshObj, null, { timeout: 60000 });
await p2.waitForTimeout(800);
R.check("3D-CAD: Hinweis nennt Doppelklick zum Drehen", /Doppelklick ins Leere/.test(await p2.textContent("#w3-mousehint")));
const vbox = await p2.locator("#w3-view canvas").first().boundingBox();
const cam = () => p2.evaluate(() => { const v = window.__app.ws3d.viewer; return { p: v.camera.position.toArray(), t: v.controls.target.toArray() }; });
const ex = vbox.x + 60, ey = vbox.y + vbox.height - 120; // leere Ecke unten links
// einfacher Zug im Leeren: Rahmen, Ansicht bleibt
let c0 = await cam();
await p2.mouse.move(ex, ey); await p2.mouse.down();
await p2.mouse.move(ex + 30, ey - 20, { steps: 4 });
const boxShown = await p2.isVisible("#w3-boxsel");
await p2.mouse.up();
let c1 = await cam();
R.check("Einfach ziehen im Leeren: weiterhin Rahmen, Ansicht dreht nicht", boxShown && Math.hypot(...c1.p.map((x, i) => x - c0.p[i])) < 1e-6);
await p2.waitForTimeout(500);
// Doppelklick und beim zweiten Mal gedrückt halten
c0 = await cam();
await p2.mouse.move(ex, ey);
await p2.mouse.down(); await p2.mouse.up();
await p2.waitForTimeout(120);
await p2.mouse.down();
await p2.mouse.move(ex + 140, ey - 30, { steps: 10 });
const box2 = await p2.isVisible("#w3-boxsel");
await p2.mouse.up();
c1 = await cam();
const moved = Math.hypot(...c1.p.map((x, i) => x - c0.p[i])), tMoved = Math.hypot(...c1.t.map((x, i) => x - c0.t[i]));
R.check("Doppelklick ins Leere + gedrückt ziehen: Ansicht dreht, kein Rahmen", moved > 1 && tMoved < 1e-6 && !box2, JSON.stringify({ moved, tMoved, box2 }));
await shot(p2, "03-3d-doppelklick-drehen");
await b.close();
R.check("Keine Fehler in der Konsole", errs.length === 0, errs.join(" | "));
process.exit(R.finish());
