// Leitungsplan mit Gebäude: Leitung vom Erdgeschoss ins Geschoss darüber ziehen, Leitungen liegen im Kabelkanal (Plan und Gebäude).
// Aufruf: node tests/e2e/step242.mjs [m]   (m = Handy)
import { BASE, launch, reporter } from "./helpers.mjs";
const mob = process.argv[2] === "m", { check, finish } = reporter(), dir = process.env.SHOT_DIR ?? "/tmp";
const b = await launch(["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]);
const c = await b.newContext(mob ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1366, height: 768 } });
const p = await c.newPage(), errors = []; p.setDefaultTimeout(60000); p.on("pageerror", (e) => errors.push(e.message));
const shot = (n) => p.screenshot({ path: `${dir}/s242${mob ? "m" : ""}-${n}.png` });
await p.goto(new URL("gebaeude.html", BASE).href); await p.waitForFunction(() => window.__gb?.ready); await p.evaluate(() => window.__gb.ready);
await p.click('[data-start="haus"]'); await p.waitForFunction(() => window.__gb.S.h.walls.length > 4);
await p.evaluate(() => window.__gb.S.setMode?.("plan")).catch(() => {});
await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => /leitungsplan/i.test(x.textContent + (x.title || "")) && x.id.startsWith("gb-"))?.click());
await Promise.all([p.waitForURL(/planung\.html/), p.click("#gb-link-win button.primary")]);
await p.waitForFunction(() => window.__plan?.editor.page.house); await p.waitForTimeout(1500);
const st = () => p.evaluate(() => { const E = window.__plan.editor; return { page: E.page.name, pages: E.project.pages.map((g) => ({ id: g.id, name: g.name, z: g.house?.z, lines: g.elements.filter((e) => e.type === "pipe" || e.type === "duct").map((e) => ({ id: e.id, t: e.type, k: e.kind ?? e.medium, n: e.points.length, bundle: e.bundle, floors: e.floors, P: e.points })) })) }; });
const at = (x, y) => p.evaluate(([x, y]) => { const { canvas } = window.__plan, r = canvas.svg.getBoundingClientRect(), s = canvas.viewport.toScreen({ x, y }); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
const tap = async (x, y) => { const s = await at(x, y); if (mob) await p.touchscreen.tap(s.x, s.y); else { await p.mouse.move(s.x - 3, s.y); await p.mouse.move(s.x, s.y); await p.mouse.click(s.x, s.y); } await p.waitForTimeout(250); };
const box = await p.evaluate(() => { const P = window.__gb ? [] : window.__plan.editor.page.elements.filter((e) => e.type === "wall").flatMap((e) => [e.a, e.b]).filter(Boolean); return P.length ? { x0: Math.min(...P.map((q) => q.x)), x1: Math.max(...P.map((q) => q.x)), y0: Math.min(...P.map((q) => q.y)), y1: Math.max(...P.map((q) => q.y)) } : null; });
const B = box ?? { x0: 0, x1: 10000, y0: 0, y1: 8000 }, X = (f) => Math.round((B.x0 + (B.x1 - B.x0) * f) / 100) * 100, Y = (f) => Math.round((B.y0 + (B.y1 - B.y0) * f) / 100) * 100;
await shot("0"); const names = (await st()).pages.map((g) => g.name);
await p.evaluate(() => window.__plan.setTool("pipe")); await tap(X(0.3), Y(0.4)); await tap(X(0.6), Y(0.4)); await shot("1");
const up = p.locator('#pl-float-floor [data-floor="up"]'); check("Knopf ins Geschoss darüber erscheint", await up.isVisible(), (await up.textContent().catch(() => "")) ?? "");
if (mob) check("Knopf ist groß genug für den Finger", (await up.boundingBox())?.height >= 43.5, String((await up.boundingBox())?.height));
if (mob) await up.tap(); else await up.click(); await p.waitForTimeout(700); await shot("2");
check("Das Blatt wechselt ins Geschoss darüber", (await st()).page === names[1], `${names.join(" / ")} -> ${(await st()).page}`);
await tap(X(0.6), Y(0.7)); await shot("3"); await p.keyboard.press("Enter"); await p.waitForTimeout(700); await shot("4");
let s = await st(); const a = s.pages[0].lines[0], d = s.pages[1].lines[0];
check("Unten und oben liegt je ein Stück (Doppelleitung)", s.pages[0].lines.length === 2 && s.pages[1].lines.length === 2, JSON.stringify(s.pages.map((g) => g.lines.length)));
check("Beide Stücke sind verbunden", !!a?.floors?.end && a.floors.end.id === d?.id && a.floors.end.dz > 2000, JSON.stringify([a?.floors, d?.floors]));
// „Läuft im Kabelkanal“: der Kanal geht durch beide Geschosse, die Leitungen liegen darin
await p.getByText("Läuft im Kabelkanal", { exact: true }).first().click(); await p.getByText("Übernehmen", { exact: true }).first().click(); await p.waitForTimeout(800); await shot("5"); s = await st();
const ducts = s.pages.map((g) => g.lines.find((l) => l.t === "duct")); check("Kabelkanal in beiden Geschossen, miteinander verbunden", ducts[0]?.floors?.end?.id === ducts[1]?.id && !!ducts[1], JSON.stringify(ducts.map((x) => x?.floors)));
await p.evaluate(() => window.__plan.editor.undo()); await p.evaluate(() => window.__plan.editor.undo()); s = await st(); check("Rückgängig nimmt Kanal und oberes Stück samt Verbindung zurück", s.pages[1].lines.length === 0 && !s.pages[0].lines[0]?.floors, JSON.stringify(s.pages.map((g) => g.lines.length)));
await p.evaluate(() => window.__plan.editor.redo()); await p.evaluate(() => window.__plan.editor.redo()); s = await st(); check("Wiederholen bringt alles zurück", s.pages.every((g) => g.lines.length === 3) && !!s.pages[0].lines[0]?.floors, JSON.stringify(s.pages.map((g) => g.lines.length)));
// Gebäude: Leitungen im Kanal
await p.waitForTimeout(1500); await p.goto(new URL("gebaeude.html", BASE).href); await p.waitForFunction(() => window.__gb?.ready); await p.evaluate(() => window.__gb.ready); await p.waitForFunction(() => window.__gb.S.h.lines.length >= 6);
const L = await p.evaluate(() => window.__gb.S.h.lines), tray = L.filter((l) => l.sort === "kabel"), out = [];
for (const l of L.filter((x) => x.sort === "rohr")) for (const q of l.pts) { let m = 1e9; for (const t of tray) for (let i = 1; i < t.pts.length; i++) { const A = t.pts[i - 1], D = t.pts[i].map((v, n) => v - A[n]), LL = D.reduce((x, v) => x + v * v, 0), f = LL ? Math.max(0, Math.min(1, q.reduce((x, v, n) => x + (v - A[n]) * D[n], 0) / LL)) : 0; m = Math.min(m, Math.hypot(...q.map((v, n) => v - A[n] - D[n] * f))); } if (m + l.w / 2 > Math.hypot(tray[0].w, tray[0].h) / 2) out.push(Math.round(m)); }
check("Im Gebäude liegen alle Leitungen im Kabelkanal", tray.length >= 2 && L.some((l) => l.tray) && !out.length, `${tray.length} Kanalstücke ${tray[0]?.w}x${tray[0]?.h}, draußen: ${out}`);
const cl = await p.evaluate(() => [...(window.__gb.found ?? [])].filter((x) => x.id.startsWith("ll:")).length ?? 0); check("Kein falscher Zusammenstoß zwischen Leitung und Kanal", !cl, String(cl));
console.log(JSON.stringify(errors.slice(0, 5))); check("keine Fehler auf der Seite", !errors.length);
export { p, b, c, st, at, tap, shot, check, finish, X, Y, mob, errors };
if (process.argv[1].endsWith("step242.mjs")) { await b.close(); process.exit(finish()); }
