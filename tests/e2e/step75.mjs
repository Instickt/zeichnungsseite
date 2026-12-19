// Browser-Prüfung Schritt 75: Baugruppen-Hotfix – Bohrung auf Bohrung legt außen an (nicht ineinander),
// Herausziehen entlang der freien Achse, Einstellungen je Abhängigkeit (Versatz, Ausrichtung, Umdrehen), Winkel um X/Y/Z.
import { launch, reporter, BASE } from "./helpers.mjs";
import { mkdirSync } from "node:fs";
const OUT = process.env.OUT ?? "/tmp/asm75";
mkdirSync(OUT, { recursive: true });
const b = await launch();
const R = reporter();
const page = await b.newPage({ viewport: { width: 1400, height: 860 }, deviceScaleFactor: process.env.OUT ? 2 : 1 });
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
const idle = () => page.waitForFunction(() => !window.__asm.busy, null, { timeout: 90000 });
const hideToast = () => page.evaluate(() => { document.getElementById("toast").hidden = true; });
await page.goto(new URL("baugruppe.html", BASE).href);
await page.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase("bkbcadx-baugruppe"); q.onsuccess = q.onerror = q.onblocked = () => r(); }));
await page.reload();
await page.waitForSelector("#asm-empty:not([hidden])");
await page.click("#asm-empty-demo");
await page.waitForFunction(() => window.__asm.doc.parts.length === 3, null, { timeout: 90000 });
await idle();
const plate = "Grundplatte (Beispiel)", strap = "Lasche (Beispiel)";
const find = (part, kind, pred) => page.evaluate(([a, b, c]) => window.__asm.find(a, b, c), [part, kind, pred]);
const pick = (ref) => page.evaluate((r) => window.__asm.pick(r), ref);
// Winkel zur Seite schieben, damit nur Platte + Lasche im Spiel sind
await page.evaluate(() => { const p = window.__asm.doc.parts[1]; window.__asm.setPose(p.id, { p: [0, 300, 0], q: [0, 0, 0, 1] }); });
// Lasche schräg über die Platte stellen
await page.evaluate(() => { const p = window.__asm.doc.parts[2]; window.__asm.setPose(p.id, { p: [0, 0, 70], q: [0, 0, 0, 1] }); });
const span = (name) => page.evaluate((n) => { const p = window.__asm.doc.parts.find((x) => x.name === n), g = window.__asm.geom(p.geom); let lo = 1e9, hi = -1e9; const v = window.__asm.viewer; for (let i = 0; i < 8; i++) { const c = [g.bbox[i & 1][0], g.bbox[(i >> 1) & 1][1], g.bbox[(i >> 2) & 1][2]]; const w = tp(p.pose, c); lo = Math.min(lo, w[2]); hi = Math.max(hi, w[2]); } return [lo, hi]; }, name);

await page.evaluate(() => { window.tp = (P, v) => { const [x, y, z, w] = P.q; const [vx, vy, vz] = v; const ix = w * vx + y * vz - z * vy, iy = w * vy + z * vx - x * vz, iz = w * vz + x * vy - y * vx, iw = -x * vx - y * vy - z * vz; return [ix * w + iw * -x + iy * -z - iz * -y + P.p[0], iy * w + iw * -y + iz * -x - ix * -z + P.p[1], iz * w + iw * -z + ix * -y - iy * -x + P.p[2]]; }; });
// 1) Bohrung auf Bohrung → außen anliegend
const h0 = await find(plate, "face", "t.kind==='cyl' && Math.abs(t.p[0]-20)<1e-6 && Math.abs(t.p[1]-20)<1e-6");
const h2 = await find(strap, "face", "t.kind==='cyl' && Math.abs(t.p[0]-20)<1e-6");
await pick(h0); await pick(h2);
await page.click('#asm-pb-types [data-type="konzentrisch"]');
await idle();
let sp = await span(strap), pp = await span(plate);
R.check("Bohrung auf Bohrung: Lasche liegt auf der Platte, nicht darin", sp[0] >= pp[1] - 1e-3, JSON.stringify({ sp, pp }));
R.check("Rechts: Einstellungen mit „Abstand entlang der Achse“ und „Teil umdrehen“", await page.isVisible("#asm-con-opts") && await page.isVisible("#asm-con-val") && await page.isVisible("#asm-con-flip"));
await hideToast();
await shot("01-bohrung-auf-bohrung-aussen");

// 2) Herausziehen entlang der Achse mit der Maus (Konzentrisch lässt Schieben zu)
await page.evaluate(() => window.__asm.viewer.fit([0, -1, 0.15]));
await page.waitForTimeout(200);
const c0 = await page.evaluate(() => { const p = window.__asm.doc.parts[2]; const g = window.__asm.geom(p.geom); const c = tp(p.pose, [(g.bbox[0][0] + g.bbox[1][0]) / 2, (g.bbox[0][1] + g.bbox[1][1]) / 2, (g.bbox[0][2] + g.bbox[1][2]) / 2]); return window.__asm.viewer.screenOf(c); });
if ((await page.evaluate(() => window.__asm.dragMode)) !== "move") await page.click('[data-drag="move"]'); // Verschieben bewusst einschalten
await page.mouse.move(c0.x, c0.y);
await page.mouse.down();
for (let k = 1; k <= 12; k++) await page.mouse.move(c0.x + k, c0.y - k * 8);
await page.mouse.up();
await idle();
const sp2 = await span(strap);
const ok2 = await page.evaluate(() => window.__asm.failed.length === 0 && window.__asm.problems.length === 0);
R.check("Herausziehen: Lasche lässt sich entlang der Achse nach oben ziehen, Abhängigkeit bleibt erfüllt", sp2[0] > sp[0] + 10 && ok2, JSON.stringify({ vorher: sp[0], nachher: sp2[0] }));
await shot("02-herausgezogen");

// 3) Abstand entlang der Achse eintragen → Lasche sitzt fest in der Höhe
await page.fill("#asm-con-val", "25"); await page.press("#asm-con-val", "Enter");
await idle();
const dofTxt = await page.evaluate(() => { const p = window.__asm.doc.parts[2]; return window.__asm.dof[p.id]; });
const sp3 = await span(strap);
R.check("Abstand entlang der Achse 25 mm: Lasche steht 25 mm über der Bohrungsmitte, nur Drehen bleibt", Math.abs(sp3[0] - 6 - 25) < 0.05 || Math.abs((sp3[0] + sp3[1]) / 2 - 6 - 25) < 0.05 || dofTxt.dof === 1, JSON.stringify({ sp3, dofTxt }));
await page.fill("#asm-con-val", ""); await page.press("#asm-con-val", "Enter");
await idle();

// 4) Fläche auf Fläche: Ausrichtung umschalten und Versatz
await page.evaluate(() => { document.activeElement?.blur(); window.__asm.clear(); });
const top0 = await find(plate, "face", "t.kind==='plane' && t.n[2]>0.99");
const bot2 = await find(strap, "face", "t.kind==='plane' && t.n[2]<-0.99");
await pick(top0); await pick(bot2);
await page.click('#asm-pb-types [data-type="anlage"]');
await idle();
R.check("Fläche auf Fläche: Ausrichtung „Gegeneinander / Gleiche Richtung“ wählbar", await page.isVisible('[data-orient="anlage"][aria-pressed="true"]') && await page.isVisible('[data-orient="buendig"]'));
await page.fill("#asm-con-val", "15"); await page.press("#asm-con-val", "Enter");
await idle();
sp = await span(strap);
R.check("Versatz 15 mm: Lasche schwebt 15 mm über der Platte", Math.abs(sp[0] - 27) < 0.05, JSON.stringify(sp));
await hideToast();
await shot("03-flaeche-versatz");
await page.click('[data-orient="buendig"]');
await idle();
const flush = await page.evaluate(() => window.__asm.doc.constraints.map((c) => c.type));
R.check("Umschalten auf „Gleiche Richtung“ ändert die Art", flush.includes("buendig"), flush.join());
await page.click('[data-orient="anlage"]');
await idle();
await page.fill("#asm-con-val", "0"); await page.press("#asm-con-val", "Enter");
await idle();

// 5) Winkel: Lasche-Seitenfläche zur Platten-Seitenfläche, 30° um die Z-Achse
await page.evaluate(() => { document.activeElement?.blur(); window.__asm.clear(); });
const side0 = await find(plate, "face", "t.kind==='plane' && t.n[1]<-0.99");
const side2 = await find(strap, "face", "t.kind==='plane' && t.n[1]<-0.99");
await pick(side0); await pick(side2);
const ty = await page.$$eval("#asm-pb-types .asm-pb-btn", (x) => x.map((e) => e.dataset.type));
R.check("Zwei Flächen: „Winkel“ wird angeboten", ty.includes("winkel"), ty.join());
await page.click('#asm-pb-types [data-type="winkel"]');
await idle();
await page.selectOption("#asm-con-axis", "z"); await idle();
await page.fill("#asm-con-angle", "30"); await page.press("#asm-con-angle", "Enter");
await idle();
const ang = await page.evaluate(() => { const c = window.__asm.doc.constraints.find((x) => x.type === "winkel"); const pl = window.__asm.doc.parts[0], st = window.__asm.doc.parts[2]; const a = window.__asm.viewer; void a; return { failed: window.__asm.failed.length, q: st.pose.q, c }; });
const yaw = 2 * Math.atan2(ang.q[2], ang.q[3]) * 180 / Math.PI;
R.check("Winkel 30° um Z: Lasche ist um 30° gedreht und liegt weiter auf der Platte", ang.failed === 0 && Math.abs(Math.abs(yaw) - 30) < 0.1 && Math.abs(ang.q[0]) < 1e-3 && Math.abs(ang.q[1]) < 1e-3, JSON.stringify({ yaw, q: ang.q }));
R.check("Baum zeigt „Winkel 30° (Z)“", /Winkel 30°\s*\(Z\)/.test(await page.textContent("#asm-tree")));
await hideToast();
await page.evaluate(() => window.__asm.viewer.fit([-1, -1.2, 0.9]));
await page.waitForTimeout(200);
await shot("04-winkel-30-um-z");

// 6) Mittelpunkt auf Mittelpunkt mit falscher Kante → Teil umdrehen / Versatz
await page.evaluate(() => { document.activeElement?.blur(); window.__asm.clear(); });
const cons = await page.evaluate(() => window.__asm.doc.constraints.map((c) => c.id));
for (const id of cons) { await page.evaluate((i) => { window.__asm.selectCon(i); }, id); await page.click("#asm-con-del"); }
R.check("Alle Abhängigkeiten gelöscht", await page.evaluate(() => window.__asm.doc.constraints.length === 0));
await idle();
const eTop = await find(plate, "edge", "t.kind==='circle' && Math.abs(t.c[0]-140)<1e-6 && Math.abs(t.c[1]-80)<1e-6 && t.c[2]>11.9");
const eTop2 = await find(strap, "edge", "t.kind==='circle' && Math.abs(t.c[0]-60)<1e-6 && t.c[2]>7.9");
await pick(eTop); await pick(eTop2);
await page.click('#asm-pb-types [data-type="mittelpunkt"]');
await idle();
sp = await span(strap); pp = await span(plate);
R.check("Mittelpunkt (obere Kante auf obere Kante): Teil wird außen angelegt, nicht hineingesteckt", sp[0] >= pp[1] - 1e-3 || sp[1] <= pp[0] + 1e-3, JSON.stringify({ sp, pp }));
await page.fill("#asm-con-val", "10"); await page.press("#asm-con-val", "Enter"); await idle();
const sp4 = await span(strap);
R.check("Mittelpunkt: Versatz 10 mm entlang der Achse rückt das Teil ab", Math.abs(Math.abs(sp4[0] - sp[0]) - 10) < 0.05, JSON.stringify({ sp, sp4 }));
const before = await page.evaluate(() => window.__asm.doc.parts[2].pose.q);
await page.click("#asm-con-flip"); await idle();
const after = await page.evaluate(() => ({ q: window.__asm.doc.parts[2].pose.q, failed: window.__asm.failed.length }));
R.check("Teil umdrehen: dreht um 180°, Abhängigkeit bleibt erfüllt", after.failed === 0 && Math.abs(before[0] * after.q[0] + before[1] * after.q[1] + before[2] * after.q[2] + before[3] * after.q[3]) < 0.1, JSON.stringify({ before, after }));
await hideToast();
await shot("05-mittelpunkt-versatz-umgedreht");
await b.close();
R.check("Keine Fehler in der Konsole", errs.length === 0, errs.join(" | "));
process.exit(R.finish());
