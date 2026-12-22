// Schritt 145: Klima auf der Baustelle. Montageprotokoll (aus dem Plan vorausgefüllt, Messwerte, Fotos, Unterschrift, PDF) und Schall am Außengerät. PC, Handy und kleines Handy.
import { readFileSync } from "node:fs";
import { BASE, launch, reporter, skipStartChoice } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [];
const browser = await launch(); skipStartChoice(browser);
const only = process.env.ONLY;
for (const [tag, width, height, m] of [["pc", 1440, 860, false], ["handy", 412, 860, true], ["klein", 320, 568, true]].filter(([t]) => !only || t === only)) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: m, isMobile: m, deviceScaleFactor: SHOT ? 2 : 1, acceptDownloads: true }), p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`));
  const shot = async (n) => { if (SHOT) { await p.waitForTimeout(250); await p.screenshot({ path: `${SHOT}/145-${tag}-${n}.png` }); } };
  const press = (s) => p.evaluate((q) => document.querySelector(q).click(), s), proto = () => p.evaluate(() => window.__plan.editor.project.protocols ?? []);
  const fill = async (s, v) => { await p.evaluate(([q, x]) => { const i = document.querySelector(q); i.focus(); i.value = x; i.dispatchEvent(new Event("change", { bubbles: true })); }, [s, v]); };
  const fits = (sel) => p.evaluate((q) => { const d = document.querySelector(q), b = d.getBoundingClientRect(); return b.left >= -1 && b.right <= innerWidth + 1 && b.top >= -1 && b.bottom <= innerHeight + 1 && [...d.querySelectorAll(".kp-body")].every((x) => x.scrollWidth <= x.clientWidth + 1); }, sel);
  const small = (sel) => p.evaluate((q) => [...document.querySelectorAll(`${q} button, ${q} input:not([type=checkbox]):not([type=file]), ${q} select`)].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 43.5).map((b) => b.id || b.textContent), sel);
  await p.goto(new URL(`planung.html${m ? "?mobil" : ""}`, BASE).href); await p.waitForFunction(() => window.__plan?.editor);
  await p.evaluate(() => {
    document.querySelectorAll("dialog[open]").forEach((d) => d.close());
    window.__plan.editor.commit("Test", (q) => {
      const g = q.pages[0]; g.calibration = { a: { x: 0, y: 0 }, b: { x: 1000, y: 0 }, mm: 1000, mmPerPx: 1 };
      const dev = (id, kind, label, x, y, model) => ({ id, type: "device", kind, label, at: { x, y }, rotation: 0, width: null, depth: null, mountHeight: null, mountReference: "", color: "#37474f", model, note: "" });
      const pipe = (id, kind, dimension, from, to, points) => ({ id, type: "pipe", kind, points, label: "", color: "#1565c0", diameter: null, dimension, material: "", insulation: "", flow: "none", heights: { start: null, end: null, vertical: null }, deviceId: from, endDeviceId: to });
      g.elements.push(dev("ag", "aussengeraet", "AG 1", 0, 0, ""), dev("kg", "kanalgeraet", "KG 1", 6000, 0, ""), pipe("s", "kaelte-saug", '3/8"', "ag", "kg", [{ x: 0, y: 0 }, { x: 6000, y: 0 }]), pipe("f", "kaelte-fluessig", '1/4"', "ag", "kg", [{ x: 0, y: 100 }, { x: 6000, y: 100 }]));
    });
  });
  // ---- Protokoll ----
  await press("#kp-open-btn"); await p.waitForSelector("#kp-dlg[open]"); await shot("1-start");
  r.check(`${tag}: Anlage aus dem Plan wird angeboten`, /AG 1/.test(await p.textContent("#kp-dlg")) && /1 Innengerät/.test(await p.textContent("#kp-dlg")), (await p.textContent("#kp-body")).slice(0, 200));
  await p.click("#kp-body .kp-privacy"); r.check(`${tag}: Datenschutz-Hinweis lesbar, Fenster passt`, /Unterschriften/.test(await p.textContent("#kp-privacy")) && await fits("#kp-privacy"), (await p.textContent("#kp-privacy")).slice(0, 90)); await shot("1-datenschutz");
  await p.click("#kp-privacy-close"); await p.waitForSelector("#kp-privacy", { state: "detached" }); r.check(`${tag}: Hinweis zu, Protokoll noch offen`, !(await p.$("#kp-privacy")) && await p.isVisible("#kp-dlg"));
  await p.click('[data-plant="ag"]'); let x = (await proto())[0];
  r.check(`${tag}: Geräte, Länge und Größe übernommen, nichts erfunden`, x.units.length === 2 && x.units[1].place === "KG 1" && x.length === 6 && /3\/8/.test(x.size) && x.charge === null && x.pressure.bar === null && !x.refrigerant, JSON.stringify([x.units, x.length, x.size]));
  r.check(`${tag}: Fenster passt`, await fits("#kp-dlg")); if (m) { const s = await small("#kp-dlg"); r.check(`${tag}: Fingerziele`, !s.length, s.join(", ")); }
  await fill("#kp-cust", "Familie Beispiel"); await fill("#kp-addr", "Musterweg 1, 12345 Musterstadt"); for (const u of x.units) await fill(`#kp-${u.id}-serial`, "123"); await shot("2-anlage");
  const next = () => p.click("#kp-next"), step = (s) => press(`[data-step="${s}"]`);
  await next(); await p.click("#kp-ref-R-32"); await fill("#kp-charge", "0,9"); await fill("#kp-added", "0,1");
  r.check(`${tag}: 1 kg R-32: keine Pflichtkontrolle`, /nicht vorgeschrieben/.test(await p.textContent("#kp-leak")) && !(await p.evaluate(() => document.querySelector("#kp-leak").classList.contains("warn"))), await p.textContent("#kp-leak")); await shot("3-kaelte");
  await p.click("#kp-ref-R-410A"); await fill("#kp-charge", "3"); r.check(`${tag}: 3,1 kg R-410A: Kontrolle alle 12 Monate`, /12/.test(await p.textContent("#kp-leak")) && await p.evaluate(() => document.querySelector("#kp-leak").classList.contains("warn")), await p.textContent("#kp-leak"));
  await fill("#kp-charge", "abc"); r.check(`${tag}: falsche Zahl wird erklärt, alter Wert bleibt`, /Zahl/.test(await p.textContent("#kp-body")) && (await proto())[0].charge === 3);
  await p.click("#kp-ref-R-32"); await fill("#kp-charge", "0,9");
  await step("druck"); r.check(`${tag}: Druckprobe fängt leer an`, (await p.inputValue("#kp-bar")) === "" && await fits("#kp-dlg")); await fill("#kp-bar", "42"); await fill("#kp-min", "60"); await p.evaluate(() => { const i = [...document.querySelectorAll("#kp-body input[inputmode]")].at(-1); i.value = "42"; i.dispatchEvent(new Event("change")); }); await p.click("#kp-tight-ja"); await shot("4-druck");
  await step("vakuum"); await fill("#kp-vac", "0,5"); await fill("#kp-vmin", "30"); await fill("#kp-vend", "0,6"); await p.click("#kp-holds-ja"); await shot("5-vakuum");
  await step("lauf"); await fill("#kp-cool-airIn", "26"); await fill("#kp-cool-airOut", "14"); r.check(`${tag}: Temperaturunterschied ausgerechnet`, /12/.test(await p.textContent("#kp-body .kp-result")), await p.textContent("#kp-body .kp-result")); await shot("6-lauf");
  await step("checks"); const asks = await p.locator("[data-check]").count(); for (let i = 0; i < asks; i++) await p.locator("[data-check]").nth(i).locator(".kp-ja").click(); r.check(`${tag}: Prüfliste passt`, await fits("#kp-dlg") && asks >= 8); await shot("7-checks");
  await step("fotos"); await p.setInputFiles("#kp-photo", "public/news/raum-code.webp"); await p.waitForSelector(".kp-photos img"); r.check(`${tag}: Foto liegt klein im Projekt`, await p.evaluate(() => { const e = window.__plan.editor, a = e.assets[e.project.protocols[0].photos[0].assetId]; return a.startsWith("data:image/jpeg") && a.length < 400000; })); await shot("8-fotos");
  await step("blatt"); r.check(`${tag}: Blatt zeigt, was offen ist, ohne zu sperren`, await p.isEnabled("#kp-pdf")); await fill("#kp-tech", "Max Muster"); await fill("#kp-cert", "SK-1");
  for (const who of ["signTech", "signCustomer"]) {
    await p.click(`#kp-${who}`); await p.click("#kp-sign-ok"); r.check(`${tag}: ohne Unterschrift geht es nicht weiter (${who})`, !!(await p.textContent("#kp-sign-err")));
    await fill("#kp-sign-name", who === "signTech" ? "Max Muster" : "Erika Beispiel"); const b = await p.locator("#kp-sign-pad").boundingBox();
    await p.mouse.move(b.x + 30, b.y + 40); await p.mouse.down(); for (const [dx, dy] of [[60, 70], [90, 30], [130, 80], [180, 40], [220, 60]]) await p.mouse.move(b.x + dx, b.y + Math.min(dy, b.height - 6), { steps: 5 }); await p.mouse.up();
    if (who === "signTech") await shot("9-unterschrift"); await p.click("#kp-sign-ok");
  }
  x = (await proto())[0]; r.check(`${tag}: beide Unterschriften da`, !!x.signTech && !!x.signCustomer); await shot("10-blatt"); r.check(`${tag}: Blatt passt`, await fits("#kp-dlg"));
  await step("druck"); r.check(`${tag}: nach der Unterschrift gesperrt`, await p.isDisabled("#kp-bar")); await step("blatt");
  const [dl] = await Promise.all([p.waitForEvent("download"), p.click("#kp-pdf")]), file = `/tmp/protokoll-${tag}.pdf`; await dl.saveAs(file); r.check(`${tag}: PDF gespeichert`, readFileSync(file).subarray(0, 5).toString() === "%PDF-", dl.suggestedFilename());
  await p.click("#kp-close"); await p.waitForTimeout(1300);
  // ---- Schall ----
  await press("#ks-open-btn"); await p.waitForSelector("#ks-dlg[open]"); r.check(`${tag}: Schall fängt leer an und sagt, was fehlt`, /Es fehlt noch/.test(await p.textContent("#ks-say")) && await fits("#ks-dlg"), await p.textContent("#ks-say"));
  if (m) { const s = await small("#ks-dlg"); r.check(`${tag}: Schall Fingerziele`, !s.length, s.join(", ")); }
  await fill("#ks-lw", "58"); await fill("#ks-dist", "5"); await p.click("#ks-p-wand"); await p.click("#ks-t-leise"); await p.click("#ks-z-WA");
  // 58 + 3 (Wand) − 8 − 20·log10(5) = 39,02 → aufgerundet 40
  r.check(`${tag}: Schall rechnet wie der Leitfaden`, /etwa 40 dB/.test(await p.textContent("#ks-say")), await p.textContent("#ks-say")); await shot("11-schall");
  await fill("#ks-dist", "3"); r.check(`${tag}: zu laut wird klar gesagt`, /zu laut/.test(await p.textContent("#ks-say"))); await p.click("#ks-close"); await p.waitForTimeout(1300);
  await p.reload(); await p.waitForFunction(() => window.__plan?.editor.page.elements.length === 4);
  const back = await p.evaluate(() => { const e = window.__plan.editor; return [e.project.protocols?.[0]?.signCustomer?.name, e.project.protocols?.[0]?.photos.length, e.page.elements.find((q) => q.id === "ag").sound?.distance]; });
  r.check(`${tag}: nach dem Neuladen alles noch da`, back[0] === "Erika Beispiel" && back[1] === 1 && back[2] === 3, JSON.stringify(back));
  await ctx.close();
}
// ---- gemeinsam: PC und Handy füllen dasselbe Protokoll aus (braucht den Raum-Server) ----
if (!only || only === "live") {
  const until = async (fn, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((q) => setTimeout(q, 150)); } return false; };
  const person = async (o, name, url) => { const c = await browser.newContext(o); await c.addInitScript((n) => localStorage.setItem("bkbcadx.live.name", n), name); const p = await c.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", (e) => errors.push(`${name}: ${e.message}`)); await p.goto(url); await p.waitForFunction(() => window.__plan?.editor); return p; };
  const pr = (p) => p.evaluate(() => { const e = window.__plan.editor, q = e.project.protocols?.[0]; return q ? { charge: q.charge, bar: q.pressure.bar, cust: q.customer.name, pic: !!q.photos[0] && !!e.assets[q.photos[0].assetId] } : null; });
  const put = (p, s, v) => p.evaluate(([q, x]) => { const i = document.querySelector(q); i.focus(); i.value = x; i.dispatchEvent(new Event("change", { bubbles: true })); }, [s, v]), hit = (p, s) => p.evaluate((q) => document.querySelector(q).click(), s);
  const A = await person({ viewport: { width: 1280, height: 800 } }, "PC", new URL("planung.html", BASE).href);
  await hit(A, "#kp-open-btn"); await A.click("#kp-blank"); await A.click("#kp-close"); await hit(A, "#pl-live"); await A.click("#live-create"); await A.waitForSelector("#live-link-edit"); const link = await A.inputValue("#live-link-edit"); await hit(A, "#live-dlg button[value=cancel]");
  const B = await person({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true }, "Handy", link.replace(".html#", ".html?mobil#")); await B.click("#live-join-go");
  r.check("gemeinsam: Protokoll kommt am Handy an", await until(async () => !!(await pr(B))));
  await hit(A, "#kp-open-btn"); await A.waitForSelector("#kp-dlg[open]"); await hit(B, "#kp-open-btn"); await B.waitForSelector("#kp-dlg[open]");
  for (const p of [A, B]) if (!(await p.isVisible(".kp-nav"))) { const i = await p.evaluate(() => window.__plan.editor.project.protocols[0].id); await p.evaluate((v) => { const q = document.querySelector("#kp-pick"); q.value = v; q.dispatchEvent(new Event("change")); }, i); }
  r.check("gemeinsam: vorhandenes Protokoll lässt sich am Handy öffnen", await B.isVisible(".kp-nav"));
  await hit(A, '[data-step="kaelte"]'); await hit(B, '[data-step="druck"]');
  await Promise.all([put(A, "#kp-charge", "1,2"), put(B, "#kp-bar", "42")]);
  r.check("gemeinsam: beide tragen gleichzeitig ein, nichts geht verloren", await until(async () => { const a = await pr(A), b = await pr(B); return a.charge === 1.2 && a.bar === 42 && b.charge === 1.2 && b.bar === 42; }), JSON.stringify([await pr(A), await pr(B)]));
  await hit(B, '[data-step="fotos"]'); await B.setInputFiles("#kp-photo", "public/news/schall.webp");
  r.check("gemeinsam: Foto vom Handy ist am PC da", await until(async () => (await pr(A)).pic, 20000));
}
r.check("keine Fehler auf der Seite", !errors.length, errors.join(" | "));
await browser.close(); process.exit(r.finish());
