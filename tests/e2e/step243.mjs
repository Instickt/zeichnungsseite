// Gebäudeplanung: IFC und DXF speichern und wieder öffnen, runde Wand, Hang, Alles prüfen, Fertigungsstraße.
// Aufruf: node tests/e2e/step243.mjs [m] [1|2]   (m = Handy, 1 = nur Pläne öffnen, 2 = nur Bauen und Prüfen; laufen auch nebeneinander)
import { BASE, launch, reporter } from "./helpers.mjs";
const args = process.argv.slice(2), mob = args.includes("m"), part = args.find((a) => /^[12]$/.test(a)), { check, finish } = reporter(), dir = process.env.SHOT_DIR ?? "/tmp";
const b = await launch(["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]);
const c = await b.newContext({ acceptDownloads: true, ...(mob ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1366, height: 768 } }) });
const p = await c.newPage(), errors = []; p.setDefaultTimeout(30000); p.on("pageerror", (e) => errors.push(e.message));
const shot = (n) => p.screenshot({ path: `${dir}/s243${mob ? "m" : ""}-${n}.png` }), wait = (ms) => p.waitForTimeout(ms), press = (i) => p.evaluate((i) => document.getElementById(i).click(), i);
const st = () => p.evaluate(async () => { const h = window.__gb.S.h; return { storeys: h.storeys.length, walls: h.walls.length, openings: h.openings.length, under: h.underlays.length, arcs: h.walls.filter((w) => w.arc).length, slope: h.slope, storeysZ: h.storeys.map((s) => s.name) }; });
const inWin = (id, text) => p.locator(`#${id} button`, { hasText: text }).first().click();
await p.goto(new URL("gebaeude.html", BASE).href); await p.waitForFunction(() => window.__gb?.ready); await p.evaluate(() => window.__gb.ready);
await p.click('[data-start="haus"]'); await p.waitForFunction(() => window.__gb.S.h.walls.length > 4); const was = await st(); let s;
if (part !== "2") {
const save = async (kind) => { await press("gb-ifc"); await wait(300); if (kind === "IFC") await shot("fenster"); const [d] = await Promise.all([p.waitForEvent("download"), inWin("gb-ifc-win", kind)]); const f = `${dir}/s243${mob ? "m" : ""}.${kind.toLowerCase()}`; await d.saveAs(f); return f; };
const ifc = await save("IFC"), dxf = await save("DXF");
await p.setInputFiles("#gb-file", ifc); await p.waitForFunction(() => /Dein Plan ist da/.test(document.querySelector("#gb-import-win")?.textContent ?? "")); await wait(700); await shot("ifc"); s = await st();
check("IFC kommt vollständig zurück", s.storeys === was.storeys && s.walls === was.walls && s.openings === was.openings, JSON.stringify([was, s]));
await inWin("gb-import-win", "Fertig");
await p.setInputFiles("#gb-file", dxf); await p.waitForSelector("#gb-import-win .gb-import-pic"); await wait(400); await shot("dxf-0"); await inWin("gb-import-win", "Wände erkennen");
await p.waitForFunction(() => /Dein Plan ist da/.test(document.querySelector("#gb-import-win")?.textContent ?? "")); await wait(700); await shot("dxf-1"); s = await st();
check("DXF: Wände erkannt, Original liegt darunter", s.storeys === was.storeys && s.walls >= was.walls * 0.8 && s.under > 0, JSON.stringify(s)); await inWin("gb-import-win", "Fertig");
await press("gb-new"); await p.click('[data-start="haus"]'); await wait(700);
}
if (part !== "1") {
// runde Wand
await p.evaluate(() => { const { S } = window.__gb, L = (w) => Math.hypot(w.a.x - w.b.x, w.a.y - w.b.y), used = new Set(S.h.openings.map((o) => o.wall)), w = S.h.walls.filter((w) => !used.has(w.id)).sort((a, b) => L(b) - L(a))[0] ?? S.h.walls[0]; S.select?.([w.id]); if (!S.sel.size) { S.sel = new Set([w.id]); S.tell("auswahl"); } }); await wait(500); await shot("rund-0");
await p.locator("#gb-bubble button", { hasText: "Rund biegen" }).click(); await wait(800); await shot("rund-1"); s = await st(); check("Gerade Wand wird rund", s.arcs > 2, String(s.arcs));
await press("gb-undo"); await wait(300); check("Rückgängig macht sie wieder gerade", (await st()).arcs === 0);
// Hang
await press("gb-land"); await p.waitForSelector("#gb-slope"); 
if (mob) await p.evaluate(() => { const i = document.querySelector("#gb-slope"); i.value = "12"; i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new Event("change", { bubbles: true })); }); else { await p.fill("#gb-slope", "12"); await p.keyboard.press("Enter"); }
await wait(900); await shot("hang"); s = await st(); check("Hang mit 12 % Gefälle", s.slope.pct === 12, JSON.stringify(s.slope));
check("Kleinstes und höchstes Gelände stehen da", /Am Haus liegt das Gelände zwischen/.test((await p.textContent("#gb-land-win")) ?? ""));
await press("gb-check"); await wait(900); await shot("pruefen"); check("Prüfen nennt, dass Fachleute freigeben müssen", /Fach|Architekt|Statiker/.test((await p.evaluate(() => document.body.innerText)) ?? ""));
await press("gb-new"); await p.click('[data-start="fertigung"]'); await wait(900); check("Fertigungsstraße: nichts steht ineinander", (await p.evaluate(() => window.__gb.found.length)) === 0); await press("gb-flow"); await wait(800); await shot("fluss"); check("Taktzeit wird gerechnet", /Takt/.test((await p.evaluate(() => document.body.innerText)) ?? ""));
}
check("Keine Fehler auf der Seite", !errors.length, errors.join(" | ")); await b.close(); finish();
