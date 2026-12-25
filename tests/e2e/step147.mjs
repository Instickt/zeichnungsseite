// Schritt 147: Kundenübersicht. Pflegen, Vorschau, fester Link (echter Server lokal), Kundenseite, Aktualisieren, Abschalten. PC, Handy, kleines Handy.
import { readFileSync } from "node:fs";
import { BASE, launch, reporter, skipStartChoice } from "./helpers.mjs";
const r = reporter(), SHOT = process.env.SHOT_DIR, errors = [], only = process.env.ONLY;
process.on("uncaughtException", (e) => { r.check(`Abbruch: ${e.message.split("\n")[0]} ${(/step147.mjs:\d+/.exec(e.stack) ?? [""])[0]}`, false); r.finish(); process.exit(1); });
const browser = await launch(); skipStartChoice(browser);
const bg = "data:image/png;base64," + readFileSync(new URL("./assets/grundriss-eg.png", import.meta.url)).toString("base64"), logo = "data:image/png;base64," + readFileSync(new URL("./assets/test-logo.png", import.meta.url)).toString("base64");
for (const [tag, width, height, m] of [["pc", 1440, 860, false], ["handy", 412, 860, true], ["klein", 320, 568, true]].filter(([t]) => !only || t === only)) {
  const device = async () => { const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: m, isMobile: m, deviceScaleFactor: SHOT ? 2 : 1 }), p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`)); p.on("console", (c) => c.type() === "error" && !/favicon|Failed to load resource|WebGL|GPU/.test(c.text()) && errors.push(`${tag}: ${c.text()}`)); return { ctx, p }; };
  const A = await device(), p = A.p, shot = async (q, n, full) => { if (SHOT) { await q.waitForTimeout(400); await q.screenshot({ path: `${SHOT}/147-${tag}-${n}.png`, fullPage: !!full }); } };
  const check = (n, ok, d) => r.check(`${tag}: ${n}`, ok, d), press = (s) => p.evaluate((q) => document.querySelector(q).click(), s), proj = () => p.evaluate(() => window.__plan.editor.project);
  const wide = (q) => q.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  const small = (q, root) => q.evaluate((s) => [...document.querySelectorAll(`${s} button, ${s} input:not([type=checkbox])`)].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 43.5).map((b) => b.id || b.textContent), root);
  await p.goto(new URL(`planung.html${m ? "?mobil" : ""}`, BASE).href); await p.waitForFunction(() => window.__plan?.editor);
  await p.evaluate(({ bg, logo }) => {
    document.querySelectorAll("dialog[open]").forEach((d) => d.close());
    localStorage.setItem("zeichnungsseite-test", "1");
    const ed = window.__plan.editor; ed.assets["bild-1"] = bg;
    ed.commit("Test", (q) => {
      q.meta.name = "Büro Musterweg 4"; q.meta.note = "GEHEIM-Notiz";
      const g = q.pages[0]; g.name = "Erdgeschoss"; g.calibration = { mmPerPx: 10, method: "distance", note: "" };
      g.background = { assetId: "bild-1", name: "eg.png", source: "image", widthPx: 2000, heightPx: 1250, locked: true, opacity: 0.6, x: 0, y: 0 };
      g.levels = [{ id: "l1", name: "Boden", height: 0, color: "#8d6e63" }, { id: "l2", name: "Decke", height: 2700, color: "#1565c0" }]; g.activeLevel = "l2";
      const dev = (id, kind, label, x, y, level) => ({ id, type: "device", kind, label, at: { x, y }, rotation: 0, width: null, depth: null, mountHeight: null, mountReference: "", color: "#37474f", model: "", note: "GEHEIM-Gerät", level });
      const pipe = (id, points, a, b) => ({ id, type: "pipe", kind: "kaelte-saug", points, label: "", color: "#1565c0", diameter: null, dimension: "", material: "", insulation: "", flow: "none", heights: { start: null, end: null, vertical: null, reference: "" }, deviceId: a, endDeviceId: b, level: "l2", note: "" });
      
      g.elements.push(dev("ag", "aussengeraet", "AG 1", 17500, -11000, "l1"), dev("a", "wandgeraet", "Büro 1", 4200, -1500, "l2"), dev("b", "wandgeraet", "Besprechung", 10400, -1500, "l2"), dev("c", "wandgeraet", "Büro 2", 15600, -1500, "l2"),
        pipe("p1", [{ x: 4200, y: -1500 }, { x: 4200, y: -5700 }, { x: 17500, y: -5700 }, { x: 17500, y: -11000 }], "a", "ag"), pipe("p2", [{ x: 10400, y: -1500 }, { x: 10400, y: -5700 }], "b", null), pipe("p3", [{ x: 15600, y: -1500 }, { x: 15600, y: -5700 }], "c", null),
        { id: "n1", type: "note", tip: { x: 1000, y: -1000 }, at: { x: 1000, y: -1000 }, text: "Hier kommt die Kernbohrung", color: "#e53935", level: "l2" });
      q.bom.manual.push({ id: "b1", text: "GEHEIM-Position", spec: "", qty: 1, unit: "Stk", note: "" });
     
    });
  }, { bg, logo });
  const steps = () => p.evaluate(() => window.__plan.editor.project.assembly.steps);
  // ---- Pflegen ----
  await press("#ko-open-btn"); await p.waitForSelector("#ko-dlg[open]"); await shot(p, "1-start");
  await p.click("#ko-suggest"); let s = await steps();
  check("Schritte kommen aus dem Plan, ohne erfundene Termine", s.length >= 2 && s.every((x) => !x.start && !x.end && !x.done), JSON.stringify(s.map((x) => x.title)));
  await p.fill("#ko-step-new", "Inbetriebnahme"); await p.press("#ko-step-new", "Enter"); check("Eigener Schritt mit Enter", (await steps()).at(-1).title === "Inbetriebnahme" && (await steps()).length === s.length + 1);
  await p.evaluate(() => window.__plan.editor.commit("Termine", (q) => { const a = q.assembly.steps; a[0].start = "2027-01-11"; a[1].start = "2027-01-12"; a[1].end = "2027-01-14"; a[1].staff = "GEHEIM-Personal"; a[1].note = "GEHEIM"; }));
  await p.click("#ko-s0"); check("Abhaken wirkt im Montageplan", (await steps())[0].done === true);
  for (const t of ["Farbe der Kabelkanäle aussuchen", "Stromanschluss am Außengerät bereitstellen"]) { await p.fill("#ko-ask-new", t); await p.click("#ko-ask-add"); await p.waitForFunction((x) => window.__plan.editor.project.customer.asks.some((a) => a.text === x), t); }
  check("Offene Punkte je einmal gespeichert", (await proj()).customer.asks.length === 2); await p.fill("#ko-contact", "Max Muster, 0123 456789"); await p.press("#ko-contact", "Tab");
  const fit = await p.evaluate(() => { const d = document.querySelector("#ko-dlg"), b = d.getBoundingClientRect(), k = d.querySelector(".kp-body"); return b.left >= -1 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1 && k.scrollWidth <= k.clientWidth + 1; }); check("Fenster passt", fit); if (m) { const x = await small(p, "#ko-dlg"); check("Fingerziele im Fenster", !x.length, x.join(", ")); }
  check("Server wird offen genannt, bevor etwas hochgeladen wird", /Cloudflare/.test(await p.textContent("#ko-privacy")) && /verschlüsselt/.test(await p.textContent("#ko-privacy"))); await shot(p, "2-gepflegt");
  // ---- Vorschau ----
  await p.click("#ko-preview"); const fr = p.frameLocator("#ko-view iframe"); await fr.locator("#ov-count").waitFor(); check("Vorschau zeigt die Kundenseite, nichts hochgeladen", (await fr.locator("h1").textContent()) === "Büro Musterweg 4" && !(await proj()).customer.link); await fr.locator(".ov-pic3d img").waitFor(); await shot(p, "3-vorschau");
  await p.click("#ko-view-close"); await p.waitForSelector("#ko-view", { state: "detached" });
  // ---- Link ----
  let sent = ""; p.on("request", (q) => { if (q.method() === "POST" && /\/v(\/|$)/.test(new URL(q.url()).pathname)) sent = q.postData(); });
  await p.click("#ko-create"); await p.waitForSelector("#ko-url"); const url = await p.inputValue("#ko-url"), key = url.split(".").pop(), l = (await proj()).customer.link;
  check("Kurzer fester Link", /ansicht\.html#v=\w{16}\.[\w-]{22}$/.test(url), url); check("Server bekommt nur Verschlüsseltes, weder Schlüssel noch Betriebs-Code", sent.length > 500 && !/Muster|GEHEIM/.test(sent) && !sent.includes(key) && !sent.includes(l.secret), String(sent.length)); await shot(p, "4-online");
  await p.evaluate(() => window.__plan.editor.undo()); check("Rückgängig vergisst den Link nicht", (await proj()).customer?.link?.id === l.id); await p.evaluate(() => window.__plan.editor.redo());
  // ---- Kunde ----
  const K = await device(), k = K.p; let got = ""; k.on("response", async (x) => { if (/\/v\//.test(x.url())) got = x.url(); });
  await k.goto(url); await k.waitForSelector("#ov-count"); await k.waitForSelector(".ov-pic3d img"); await k.waitForFunction(() => { const i = document.querySelector("#ov-plan-img"); return i.complete && i.naturalWidth > 100; });
  const text = await k.textContent("#ov"); check("Kunde sieht Projekt, Fortschritt, nächsten Schritt, Termine, Punkte, Kontakt", ["Büro Musterweg 4", `1 von ${s.length + 1} erledigt`, "Als Nächstes", "12.01.2027 – 14.01.2027", "Farbe der Kabelkanäle", "2 Punkte sind noch zu klären", "Max Muster"].every((x) => text.includes(x)), text.slice(0, 300));
  check("Schlüssel geht nicht an den Server", got && !got.includes(key), got); check("Telefonnummer zum Antippen", (await k.getAttribute("#ov-contact a", "href")) === "tel:0123456789");
  const inner = await p.evaluate(async (u) => { const m = /#v=(\w+)\.(.+)$/.exec(u), j = await (await fetch(`http://localhost:8787/v/${m[1]}`)).json(), b = (t) => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)); const kk = await crypto.subtle.importKey("raw", b(m[2]), "AES-GCM", false, ["decrypt"]); let d = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b(j.page.iv) }, kk, b(j.page.ct)); if (j.page.z) d = await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer(); return new TextDecoder().decode(d); }, url);
  check("Nichts Internes im Link, aber der Hinweis für 3D (Notizen, Personal, Stückliste, Betriebs-Code)", !inner.includes("GEHEIM") && !inner.includes(l.secret) && inner.includes("Büro Musterweg 4") && inner.includes("Hier kommt die Kernbohrung"), (/.{40}GEHEIM.{20}/.exec(inner) ?? [""])[0]); check("Grundriss dabei und klein", inner.includes("data:image/") && inner.length < 750000, String(inner.length));
  const w = await wide(k); check("Kundenseite passt in die Breite", w[0] <= w[1], w.join("/")); if (m) { const x = await small(k, "#ov"); check("Fingerziele beim Kunden", !x.length, x.join(", ")); } await shot(k, "5-kunde"); await shot(k, "5-kunde-ganz", true);
  await k.click("#ov-tab-0"); check("Ebene wechseln", (await k.getAttribute("#ov-tab-0", "aria-pressed")) === "true"); await k.click("#ov-tab-1");
  await k.click("#ov-plan-open"); await k.waitForSelector("#ov-zoom[open]"); const w0 = await k.evaluate(() => document.querySelector("#ov-zoom img").clientWidth); await k.click("#ov-plus"); await k.click("#ov-plus"); check("Plan groß, vergrößern", (await k.evaluate(() => document.querySelector("#ov-zoom img").clientWidth)) > w0 * 2); await shot(k, "6-gross"); await k.click("#ov-zoom-close");
  await k.click("#ov-3d-open"); await k.waitForFunction(() => window.__ansicht?.view3d.info().open && !window.__ansicht.view3d.info().busy); check("3D beim Kunden: nur der Grundriss am Boden, keine durchsichtigen Ebenen", (await k.evaluate(() => window.__ansicht.view3d.info().planes)) === 1); await shot(k, "7-3d"); await k.click("#pl-3d-close"); await k.waitForFunction(() => !window.__ansicht.view3d.info().open);
  await k.waitForTimeout(200); await k.click("#ov-3d-open"); await k.waitForFunction(() => window.__ansicht.view3d.info().open && !window.__ansicht.view3d.info().busy); await k.goBack(); await k.waitForFunction(() => !window.__ansicht.view3d.info().open); check("3D auf und zu, auch mit der Zurück-Taste; Seite bleibt", await k.isVisible("#ov-count"));
  // ---- Aktualisieren ----
  await p.click("#ko-s1"); await p.click("#ko-a0"); const before = l.at; await p.click("#ko-update"); await p.waitForFunction((t) => window.__plan.editor.project.customer.link.at !== t, before);
  check("Gleicher Link nach dem Aktualisieren", (await p.inputValue("#ko-url")) === url); await k.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await k.waitForFunction((n) => document.querySelector("#ov-count").textContent.startsWith(`2 von ${n}`), s.length + 1); check("Offene Kundenseite zeigt den neuen Stand", /Ein Punkt ist noch zu klären/.test(await k.textContent("#ov-asks")) && (await k.getAttribute("#ov-tab-1", "aria-pressed")) === "true"); await shot(k, "8-aktualisiert");
  // ---- anderes Projekt, gleicher Link ----
  await p.evaluate(() => window.__plan.editor.commit("Name", (q) => { q.meta.name = "Praxis Nord"; })); check("Anderer Projektname: Warnung und neuer Link statt Überschreiben", await p.isVisible("#ko-foreign") && await p.isVisible("#ko-create") && !(await p.$("#ko-update"))); await p.evaluate(() => window.__plan.editor.undo());
  // ---- Abschalten ----
  await p.click("#ko-off"); await p.click("#ko-off-yes"); await p.waitForSelector("#ko-create"); check("Abgeschaltet, Link vergessen", !(await proj()).customer.link);
  const N = await device(); await N.p.goto(url); await N.p.waitForSelector(".ansicht-msg"); check("Kunde bekommt eine verständliche Meldung", /nicht mehr verfügbar/.test(await N.p.textContent(".ansicht-msg")));
  // ---- Server weg ----
  await A.ctx.route("**/localhost:8787/v**", (q) => q.abort()); await p.click("#ko-create"); await p.waitForSelector("#ko-err"); check("Ohne Verbindung: klare Meldung, nichts verloren", /Internet/.test(await p.textContent("#ko-err")) && (await proj()).customer.asks.length === 2);
  await Promise.all([A.ctx.close(), K.ctx.close(), N.ctx.close()]);
}
r.check("Keine Fehler in der Konsole", !errors.length, errors.slice(0, 4).join(" | "));
await browser.close(); process.exit(r.finish());
