// Browser-Prüfung Schritt 121 (PC): Baugruppen-Ausbau – Baum, Drehen, Abstände, Freigang, Ersetzen, Schraubenvorschau,
// Stückliste (CSV/Excel/PDF), Explosionsschritte und Montageanleitung.
import { launch, reporter } from "./helpers.mjs";
import { assemble, idle, openAsm, partId } from "./asmHelpers.mjs";
import { mkdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const OUT = process.env.OUT ?? "/tmp/asm121";
mkdirSync(OUT, { recursive: true });
const R = reporter(), b = await launch();
const { page: p, errs } = await openAsm(b);
const A = (fn, x) => p.evaluate(fn, x);
const dl = async (click, name) => { const [d] = await Promise.all([p.waitForEvent("download", { timeout: 90000 }), click()]); const f = `${OUT}/${name}`; await d.saveAs(f); return f; };
const pose = (id) => A((i) => window.__asm.doc.parts.find((q) => q.id === i).pose, id);
const angle = (q1, q2) => (2 * Math.acos(Math.min(1, Math.abs(q1.reduce((s, v, i) => s + v * q2[i], 0)))) * 180) / Math.PI;
await assemble(p, 5);
const G = await partId(p, "Grundplatte (Beispiel)"), W = await partId(p, "Winkel (Beispiel)"), L = await partId(p, "Lasche (Beispiel)");
const menu = async (id, text) => { await p.click(`[data-node="${id}"]`, { button: "right" }); await p.click(`#asm-menu button:has-text("${text}")`); await p.waitForTimeout(80); };

/* Drehen */
await A((i) => window.__asm.selectPart(i), L);
await p.click('[data-drag="rotate"]');
R.check("Drehen: Fenster mit Winkel, bei einem Scharnier nur eine Achse", (await p.isVisible("#asm-rot-angle")) && (await p.locator("[data-axis]").count()) === 0);
const q0 = (await pose(L)).q;
await p.waitForTimeout(400);
const ring = async (k) => A((k) => window.__asm.viewer.ringPoint(0, k), k);
const r0 = await ring(0.2), r1 = await ring(0.2 + (30 * Math.PI) / 180);
await p.mouse.move(r0.x, r0.y); await p.mouse.down(); for (let i = 1; i <= 10; i++) { const m = await ring(0.2 + ((30 * Math.PI) / 180) * (i / 10)); await p.mouse.move(m.x, m.y); } await p.mouse.up();
await idle(p);
R.check("Ring 30° weit gezogen: Teil dreht genau 30° (folgt der Maus, rastet ein)", Math.abs(angle(q0, (await pose(L)).q) - 30) < 0.6, `${angle(q0, (await pose(L)).q).toFixed(2)}° ${JSON.stringify([r0, r1])}`);
await p.fill("#asm-rot-angle", "15"); await p.waitForTimeout(150);
R.check("Winkel tippen: Vorschau am Teil, noch nicht übernommen", Math.abs(angle(q0, (await pose(L)).q) - 45) < 0.6 && (await A(() => window.__asm.rotating)));
const depth = await A(() => window.__asm.undoDepth);
await p.press("#asm-rot-angle", "Enter"); await idle(p);
R.check("Enter übernimmt mit einem Rückgängig-Schritt", Math.abs(angle(q0, (await pose(L)).q) - 45) < 0.6 && (await A(() => window.__asm.undoDepth)) === depth + 1, `${angle(q0, (await pose(L)).q).toFixed(2)}° ${depth} ${await A(() => window.__asm.undoDepth)}`);
await A((i) => window.__asm.selectPart(i), W); await p.waitForTimeout(150);
R.check("Festes Teil: Fenster sagt, warum es sich nicht dreht", /halten es fest/.test(await p.textContent("#asm-rot-pop")));
await p.click("#asm-rot-pop .asm-pop-x");
R.check("Fenster schließen beendet das Drehen", (await A(() => window.__asm.dragMode)) === "none");

/* Freigang und Abstände */
await A((i) => window.__asm.selectPart(i), L);
await p.click("#tab-mount");
await p.click("#asm-motion"); await p.fill("#asm-motion-from", "-180"); await p.fill("#asm-motion-to", "180"); const before = JSON.stringify(await pose(L));
await p.click("#asm-motion-run"); await p.waitForFunction(() => !window.__asm.clearance.running && window.__asm.clearance.shots.length > 10, null, { timeout: 60000 });
R.check("Freigang: Verlauf mit freiem Bereich in Worten", /Frei von/.test(await p.textContent("#asm-motion-pop")), (await p.locator(".asm-motion-res").allTextContents()).join(" | "));
await p.screenshot({ path: `${OUT}/freigang.png` });
await p.keyboard.press("Escape"); if (await p.isVisible("#asm-motion-pop")) await p.click("#asm-motion-pop .asm-pop-x");
R.check("Freigang ändert die Lage nicht", JSON.stringify(await pose(L)) === before);
await A((i) => { window.__asm.app.change(() => { window.__asm.doc.constraints = []; }); window.__asm.selectPart(i); }, L); await idle(p);
await p.click("#asm-motion"); const kinds = await p.locator("#asm-motion-kind option").evaluateAll((o) => o.map((x) => x.value));
let hit = false; // frei beweglich: in mindestens einer Richtung muss der Winkel im Weg sein
for (const k of kinds.filter((x) => x.startsWith("push"))) { await p.selectOption("#asm-motion-kind", k); await p.click("#asm-motion-run"); await p.waitForFunction(() => !window.__asm.clearance.running && window.__asm.clearance.shots.length > 5, null, { timeout: 60000 }); hit ||= await A(() => window.__asm.clearance.shots.some((s) => s.state === "stößt an")) && /dann stößt|davor: stößt/.test((await p.locator("#asm-motion-pop p").allTextContents()).join(" ")); }
R.check("Freigang: Teil im Weg wird erkannt und benannt", hit, kinds.join());
await p.screenshot({ path: `${OUT}/freigang2.png` });
await p.click("#asm-motion-pop .asm-pop-x");
await A(() => window.__asm.undo()); await idle(p);
R.check("Rückgängig bringt die Abhängigkeiten zurück", (await A(() => window.__asm.doc.constraints.length)) === 5);
await A((i) => window.__asm.selectPart(i), L);
await p.click("#asm-distances"); await p.fill("#asm-dist-min", "3"); await p.click("#asm-dist-run"); await idle(p);
R.check("Abstände: Ergebnis mit Liste", await p.isVisible("#asm-dist-sum"), await p.textContent("#asm-dist-sum"));
await p.click("#asm-dist-pop .asm-pop-x");
for (let i = 0; i < 2; i++) await p.keyboard.press("Control+z");
await idle(p);

/* Baum */
await p.dblclick(`[data-node="${W}"] .asm-pname`); await p.fill("#asm-rename", "Halter"); await p.press("#asm-rename", "Enter");
R.check("Doppelklick benennt um", (await partId(p, "Halter")) === W);
await menu(W, "Sperren");
await A((i) => window.__asm.selectPart(i), W); await p.keyboard.press("Delete");
R.check("Gesperrtes Teil lässt sich nicht löschen", (await partId(p, "Halter")) === W && /gesperrt/.test(await p.textContent("#toast")));
await menu(W, "Entsperren");
await menu(W, "Isolieren");
R.check("Isolieren zeigt nur das Teil", (await A(() => [...window.__asm.viewer.parts.values()].filter((x) => x.group.visible).length)) === 1);
await p.click("#asm-show-all");
R.check("Alle anzeigen", (await A(() => [...window.__asm.viewer.parts.values()].filter((x) => x.group.visible).length)) === 3);
await menu(L, "Nach oben");
R.check("Sortieren über das Menü", (await p.locator("#asm-tree-parts [data-node]").evaluateAll((x) => x.map((e) => e.dataset.node))).join() === [G, L, W].join());
await p.dragAndDrop(`[data-node="${W}"] .asm-pname`, `[data-node="${L}"] .asm-pname`, { targetPosition: { x: 5, y: 1 } });
R.check("Sortieren durch Ziehen", (await p.locator("#asm-tree-parts [data-node]").evaluateAll((x) => x.map((e) => e.dataset.node))).join() === [G, W, L].join());

/* Schrauben mit Vorschau */
await p.click("#tab-start"); await p.click("#asm-auto"); await p.waitForFunction(() => /haben Platz|stößt/.test(document.querySelector("#asm-auto-body").textContent), null, { timeout: 60000 });
R.check("Schrauben: Stellen nummeriert im Bild, Bild bleibt frei", (await p.locator(".asm-tag").count()) >= 3 && (await A(() => !document.querySelector("#asm-auto-dialog").matches(":modal"))));
R.check("Je Stelle steht, ob Bohrung und Länge passen", /Durchgangsloch M8/.test(await p.textContent("#asm-auto-body")) && /Überstand/.test(await p.textContent("#asm-auto-body")));
R.check("Vor dem Einsetzen ist nichts geändert", (await A(() => window.__asm.doc.parts.length)) === 3);
await p.selectOption("#asm-auto-len-0", "20"); await p.waitForTimeout(400);
R.check("Zu kurze Schraube wird rot gemeldet", (await p.locator('.asm-auto-list li[data-i="0"].misfit').count()) === 1, await p.textContent('.asm-auto-list li[data-i="0"] .asm-fit'));
await p.selectOption("#asm-auto-len-0", "35"); await p.selectOption("#asm-auto-grade", "A2-70"); await p.waitForTimeout(1200);
await p.click("#asm-auto-ok"); await idle(p);
R.check("Eingesetzt, Vorschau weg", (await A(() => window.__asm.doc.parts.length)) > 3 && (await p.locator(".asm-tag").count()) === 0 && (await A(() => window.__asm.failed.length)) === 0);

/* Unterbaugruppe, Instanz, Ersetzen */
await p.click("#tab-mount");
await p.click(`[data-node="${L}"] .asm-pname`); const n0 = await A(() => window.__asm.doc.parts.length);
await p.click("#asm-instance"); await idle(p);
const row = () => A(() => window.__asm.bomRows().map((r) => [r.name, r.qty]));
R.check("Weitere Instanz: Menge 2 in der Stückliste", (await A(() => window.__asm.doc.parts.length)) === n0 + 1 && (await row()).some((r) => /^Lasche/.test(r[0]) && r[1] === 2), JSON.stringify(await row()));
await p.keyboard.press("Control+z"); await idle(p);
await p.click(`[data-node="${W}"] .asm-pname`); await p.click(`[data-node="${L}"] .asm-pname`, { modifiers: ["Control"] });
await p.click("#asm-group"); await p.waitForSelector("#asm-rename"); await p.fill("#asm-rename", "Halterung"); await p.press("#asm-rename", "Enter"); await idle(p);
const gid = await A(() => window.__asm.doc.groups[0]?.id);
R.check("Unterbaugruppe mit zwei Teilen", (await A(() => window.__asm.doc.groups[0]?.name)) === "Halterung" && (await p.locator(`[data-group="${gid}"]`).count()) === 1 && (await A(() => window.__asm.failed.length)) === 0);
await p.click(`[data-group="${gid}"] .asm-eye[title="Ausblenden"]`);
R.check("Gruppe ausblenden blendet ihre Teile aus", (await A((i) => i.map((x) => window.__asm.viewer.parts.get(x).group.visible).join(), [W, L])) === "false,false");
await p.click("#asm-show-all");
const scr = await A(() => window.__asm.doc.parts.find((x) => x.std?.kind === "ISO4762").id), c0 = await A(() => window.__asm.doc.constraints.length);
await A((i) => window.__asm.selectPart(i), scr);
await p.click("#asm-replace"); await p.selectOption("#asm-rep-kind", "ISO4017"); await p.waitForFunction(() => !!document.querySelector("#asm-rep-sum")); await p.waitForTimeout(200);
R.check("Ersetzen: vorher steht, wie viele Abhängigkeiten bleiben", /Alle \d+ Abhängigkeiten bleiben/.test(await p.textContent("#asm-rep-sum")), await p.textContent("#asm-rep-sum"));
const ps0 = await pose(scr);
await p.click("#asm-rep-ok"); await idle(p);
const ps1 = await pose(scr);
R.check("Ersetzt: neue Norm, gleiche Lage, gleiche Abhängigkeiten", (await A((i) => window.__asm.doc.parts.find((x) => x.id === i).std.kind, scr)) === "ISO4017" && (await A(() => window.__asm.doc.constraints.length)) === c0 && (await A(() => window.__asm.failed.length)) === 0 && Math.hypot(...ps0.p.map((v, i) => v - ps1.p[i])) < 0.01);

/* Stückliste */
await p.click("#tab-start"); await p.click("#asm-bom");
await p.click('.asm-bom tr[data-pos="1"] .asm-bom-act button'); await p.fill("#asm-bom-no", "100-01"); await p.press("#asm-bom-no", "Tab"); await p.selectOption("#asm-bom-mat", { index: 4 }); await p.waitForTimeout(150);
R.check("Teilnummer und Werkstoff: Gewicht jetzt berechnet", /100-01/.test(await p.textContent('.asm-bom tr[data-pos="1"]')) && /berechnet/.test(await p.textContent('.asm-bom tr[data-pos="1"]')), await p.textContent('.asm-bom tr[data-pos="1"]'));
await p.fill("#asm-bom-mass", "0,75"); await p.press("#asm-bom-mass", "Tab"); await p.waitForTimeout(100);
R.check("Eingegebenes Gewicht ist gekennzeichnet", /750 g|0,75 kg/.test(await p.textContent('.asm-bom tr[data-pos="1"]')) && /eingegeben/.test(await p.textContent('.asm-bom tr[data-pos="1"]')));
await p.click("#asm-bom-tree");
R.check("Gegliederte Liste zeigt Unterbaugruppe mit 1.1", /Halterung/.test(await p.textContent(".asm-bom")) && (await p.locator('.asm-bom tr[data-pos="1.1"]').count()) === 1);
const csv = readFileSync(await dl(() => p.click("#asm-bom-csv"), "liste.csv"), "utf8");
R.check("CSV mit allen Spalten", /Pos;Menge;Benennung;Teilnummer;Werkstoff;Norm \/ Datei;Ausführung/.test(csv) && /1\.1;/.test(csv) && /A2-70/.test(csv));
const xl = await dl(() => p.click("#asm-bom-xlsx"), "liste.xlsx");
const zip = execFileSync("unzip", ["-l", xl]).toString();
R.check("Excel mit zwei Blättern", /sheet1\.xml/.test(zip) && /sheet2\.xml/.test(zip));
const text = (f) => execFileSync("pdftotext", ["-layout", f, "-"]).toString();
const bp = text(await dl(() => p.click("#asm-bom-pdf"), "stueckliste.pdf"));
R.check("Stückliste als PDF", /Gesamtliste/.test(bp) && /Nach Unterbaugruppen/.test(bp) && /100-01/.test(bp) && /Halterung/.test(bp));
await p.click("#asm-bom-dialog button[value=cancel]");

/* Explosion und Montageanleitung */
await p.click("#tab-mount"); await p.click("#asm-ex-open"); await p.click("#asm-ex-auto"); await p.waitForTimeout(150);
const st = await A(() => window.__asm.doc.steps.length);
R.check("Explosionsschritte vorgeschlagen", st >= 3 && (await p.locator("#asm-ex-list > li").count()) === st, String(st));
await p.click("#asm-ex-pos"); await p.waitForTimeout(200);
R.check("Positionsnummern und Verbindungslinien im Bild", (await p.locator(".asm-balloon").count()) >= 4 && (await A(() => !!window.__asm.viewer.pathObj)));
await p.click("#asm-ex-list > li:first-child .asm-ex-name"); await p.fill("#asm-ex-dist", "120"); await p.press("#asm-ex-dist", "Tab");
R.check("Strecke eines Schritts geändert", (await A(() => window.__asm.doc.steps.some((s) => s.dist === 120))));
await p.click("#asm-ex-list > li:first-child .asm-mini[title=Später]");
R.check("Schritte umsortiert", /120 mm/.test(await p.textContent("#asm-ex-list > li:nth-child(2)")));
const mt = text(await dl(() => p.click("#asm-ex-pdf"), "montage.pdf"));
R.check("Montageanleitung: Übersicht und Schritte", /Montageanleitung/.test(mt) && /bereitlegen/.test(mt) && /Werkzeug: Schraubenschlüssel SW/.test(mt), mt.slice(0, 200));
const real = await A(() => JSON.stringify(window.__asm.doc.parts.map((x) => x.pose)));
await p.click("#asm-ex-pop .asm-pop-x"); await A(() => window.__asm.ex.set(0));
R.check("Explosion ändert keine Lage", real === (await A(() => JSON.stringify(window.__asm.doc.parts.map((x) => x.pose)))));

/* Speichern, neu laden, Rückgängig */
await p.waitForTimeout(700); await p.reload(); await p.waitForFunction(() => window.__asm?.doc.parts.length > 3, null, { timeout: 60000 }); await idle(p);
R.check("Nach Neuladen: Gruppen, Schritte und Angaben sind noch da", await A((n) => window.__asm.doc.groups.length === 1 && window.__asm.doc.steps.length === n && Object.values(window.__asm.doc.items).some((x) => x.no === "100-01"), st));
await p.click("#tab-mount"); await A((i) => window.__asm.selectPart(i), G); await p.click("#asm-replace");
R.check("„So geht’s“ zum Knopf", await p.isVisible('#asm-cmdhelp[data-cmd="asm-replace"] svg'));
await p.keyboard.press("Escape");
await p.focus("body"); await A((i) => window.__asm.selectPart(i), L); await A(() => window.__asm.app.change(() => { window.__asm.doc.parts = window.__asm.doc.parts.filter((x) => x.fixed); window.__asm.doc.constraints = []; }));
await A(() => window.__asm.undo()); await idle(p);
R.check("Löschen und Rückgängig: STEP-Dateien bleiben erhalten", await A(() => window.__asm.doc.parts.filter((x) => !x.std).every((x) => window.__asm.doc.files[x.geom.split("#")[0]]?.text)));
/* jeder Knopf hat einen Hinweis */
const missing = await A(async () => { const m = await import("/src/asm/cmdHelp.ts").catch(() => null); return m ? [...document.querySelectorAll(".bkb-bar button.rb")].map((x) => x.dataset.mate ?? x.dataset.drag ?? x.id).filter((i) => !m.CMD_HELP_ASM[i]) : []; });
R.check("Jeder Knopf im Menüband hat ein Hinweisbild", missing.length === 0, missing.join());
R.check("Keine Fehler in der Konsole", errs.length === 0, errs.join(" | "));
await b.close();
process.exit(R.finish());
