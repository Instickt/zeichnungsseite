// Schritt 192: Aufgabe an eine Person geben und die Tafel „Wer macht was“ (Konto nachgestellt, nur ausgedachte Daten)
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";

const r = reporter();
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const errors = [];
const heute = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Berlin" }), plus = n => { const d = new Date(heute + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const A = (id, text, ast, status, s, e, wer, name) => ({ id, text, ast, status, start: s === "" ? "" : plus(s), ende: e === "" ? "" : plus(e), wer, name });
const T = (id, art, arbeit, t, b, zeit, ende, wer, kunde, ort) => ({ id, art, arbeit, tag: plus(t), bis: plus(b), zeit, ende, wer, fertig: false, kunde, ort });
const M = "a".repeat(8) + "-1111-4111-8111-111111111111";
const daten = { stand: "da", ich: "m1", firma: "Muster Klima", heute, team: [{ id: "m1", name: "Alex Beispiel", farbe: "#00607F" }, { id: "m2", name: "Jonas Weber", farbe: "#A9512A" }, { id: "m3", name: "Mia Sommer", farbe: "#1B6A3A" }],
 termine: [T("t1","klima","Besichtigung",2,2,"11:00","12:00",["m1"],"Petra Vogel","Musterstadt"),T("t2","klima","Montage",0,0,"22:00","23:30",["m2"],"Café Morgenrot","Beispielort"),T("t3","klima","Montage",4,5,"08:00","16:00",["m2"],"Hausverwaltung Nord","Musterstadt"),T("t4","frei","",8,10,"","",["m3"],"","")],
 mappen: [{ id: M, name: "Umbau Café", am: heute + "T08:00:00.000Z", offen: true, aeste: [["Planung","#4aa3ff"],["Material","#ffa630"],["Montage","#5cc46a"],["Übergabe","#b065e0"]].map(([text, farbe]) => ({ text, farbe })), aufgaben: [A("a1","Leitungsplan zeichnen",0,"arbeit",0,2,"m1","Alex Beispiel"),A("a2","Kanäle bestellen",1,"offen",1,3,"m3","Mia Sommer"),A("a3","Leitungen verlegen",2,"offen",6,8,"m2","Jonas Weber"),A("a4","Außengerät setzen",2,"offen",10,10,"m2","Jonas Weber"),A("a5","Einweisung",3,"offen",11,11,"","")] }] };
const run = async (n, mobile) => {
  const ctx = await browser.newContext({ ...(mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1366, height: 800 } }), locale: "de-DE", timezoneId: "Europe/Berlin" });
  const haken = [], zug = [];
  await ctx.addInitScript(() => localStorage.setItem("bkbcadx-konto-schluessel", "A".repeat(40)));
  await ctx.route("https://www.shop-bkb.de/**", (q) => {
    if (!q.request().url().endsWith("/api/app-mappe")) return q.abort();
    const b = q.request().postDataJSON(); if (b.art === "haken") { haken.push([b.id, b.aufgabe, b.status]); zug.push(b); }
    return q.fulfill({ json: b.art === "tafel" ? daten : b.art === "liste" ? { stand: "da", ich: "x", firma: "", liste: [] } : { stand: "da", ok: true }, headers: { "Access-Control-Allow-Origin": "*" } });
  });
  const p = await ctx.newPage(); p.on("pageerror", (e) => errors.push(`${n}: ${e.message}`));
  await p.goto(new URL("struktur.html", BASE).href); await p.waitForSelector("#sm-team:not([hidden])", { state: "attached" });
  await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
  await p.evaluate(() => { const s = window.__sm; const t = s.doc.root.children[0]; if (t) s.select(t.id); else document.querySelector("#sm-add-child").click(); }); await p.waitForTimeout(300); await p.keyboard.press("Enter"); await p.waitForTimeout(200);
  await p.evaluate(() => { window.__sm.select(window.__sm.doc.root.children[0].id); document.querySelector("#sm-person").click(); });
  await p.locator('.sm-person-list [data-who="m2"]').click();
  r.check(`${n}: Person gewählt, Thema ist jetzt eine Aufgabe`, await p.evaluate(() => { const t = window.__sm.doc.root.children[0]; return t.who === "m2" && t.owner === "Jonas Weber" && t.status === "offen"; }));
  r.check(`${n}: Kürzel am Thema`, (await p.locator(".sm-owner").count()) === 1);
  const ok = await p.locator("#sm-person-ok").boundingBox(), size = p.viewportSize();
  r.check(`${n}: „Fertig“ ist zu sehen und groß genug`, ok && ok.y + ok.height <= size.height && ok.height >= 44);
  await p.click("#sm-person-ok"); await p.evaluate(() => document.querySelector("#sm-team").click());
  const board = p.locator("#team-dialog"); await board.locator(".tt-tafel").waitFor();
  r.check(`${n}: Tafel zeigt Ort und Abwesenheit ohne Grund`, /Café Morgenrot, Beispielort/.test(await board.textContent()) && /[Nn]icht da/.test(await board.textContent()));
  await board.locator('.tt-leute [data-id="m3"]').click();
  r.check(`${n}: ausgeblendet`, !/Kanäle bestellen/.test(await board.textContent()));
  await board.locator('[data-tt=aufgabe]', { hasText: "Leitungen verlegen" }).first().click(); await p.locator(".tt-fenster .tt-stand [data-s=erledigt]").click(); await p.waitForTimeout(300);
  r.check(`${n}: Haken geht ins Konto`, JSON.stringify(haken) === JSON.stringify([[M, "a3", "erledigt"]]));
  // verschieben: am PC ziehen, am Handy über das Fenster
  const letzte = () => { const { art: _, id, schluessel, ...x } = zug.at(-1); return JSON.stringify(x); }, ding = (t) => board.locator('[data-tt=aufgabe]', { hasText: t }).first();
  if (!mobile) {
    let oben = false; const zieh = async (t, wohin) => { const b = await ding(t).boundingBox(); await p.mouse.move(b.x + wohin.ab(b), b.y + b.height / 2); await p.mouse.down(); await p.mouse.move(b.x + wohin.ab(b) + 12, b.y + b.height / 2, { steps: 3 }); await wohin.zu(b); oben = await p.evaluate(() => !!document.querySelector(".tt-geist:popover-open")); await p.mouse.up(); await p.waitForTimeout(250); }, spalte = (await board.locator('.tt-reihe[data-wer="m1"] .tt-spur').boundingBox()).width / 14;
    await zieh("Leitungsplan zeichnen", { ab: () => 12, zu: (b) => p.mouse.move(b.x + 12 + 3 * spalte, b.y + b.height / 2, { steps: 5 }) });
    r.check(`${n}: drei Tage später`, letzte() === JSON.stringify({ aufgabe: "a1", start: plus(3), ende: plus(5) }), letzte());
    r.check(`${n}: Schild an der Maus liegt über dem Fenster`, oben);
    const ziel = await board.locator('.tt-reihe[data-wer="m2"] .tt-spur').boundingBox();
    await zieh("Leitungsplan zeichnen", { ab: () => 12, zu: (b) => p.mouse.move(b.x + 12, ziel.y + ziel.height - 8, { steps: 6 }) });
    r.check(`${n}: zu einer anderen Person`, letzte() === JSON.stringify({ aufgabe: "a1", wer: "m2" }) && (await board.locator('.tt-reihe[data-wer="m2"]').textContent()).includes("Leitungsplan zeichnen"), letzte());
    await board.locator(".tt-zurueck button").click(); r.check(`${n}: rückgängig`, letzte() === JSON.stringify({ aufgabe: "a1", wer: "m1" }), letzte());
    await zieh("Leitungsplan zeichnen", { ab: (b) => b.width - 4, zu: (b) => p.mouse.move(b.x + b.width - 4 + spalte, b.y + b.height / 2, { steps: 4 }) });
    r.check(`${n}: am Rand länger`, letzte() === JSON.stringify({ aufgabe: "a1", start: plus(3), ende: plus(6) }), letzte());
    const vorher = zug.length, b = await ding("Leitungsplan zeichnen").boundingBox(); await p.mouse.move(b.x + 12, b.y + 9); await p.mouse.down(); await p.mouse.move(b.x + 200, b.y + 9, { steps: 4 }); await p.keyboard.press("Escape"); await p.mouse.up(); await p.waitForTimeout(150);
    r.check(`${n}: Esc bricht ab, Tafel bleibt offen`, zug.length === vorher && (await board.isVisible()) && !(await p.locator(".tt-geist, .tt-fenster").count()));
  }
  await ding("Außengerät setzen").click(); const f = p.locator(".tt-fenster"); r.check(`${n}: Speichern erst nach einer Änderung`, await f.locator("[data-f=sichern]").isDisabled());
  await f.locator('[data-f=wer][data-id="m1"]').click(); await f.locator('[data-f=um][data-n="7"]').click();
  const box = await f.boundingBox(), sch = p.viewportSize(); r.check(`${n}: Fenster passt ins Bild`, box.x >= 0 && box.y >= 0 && box.x + box.width <= sch.width && box.y + box.height <= sch.height);
  await f.locator("[data-f=sichern]").click(); await p.waitForTimeout(250); r.check(`${n}: Person und Woche über das Fenster`, letzte() === JSON.stringify({ aufgabe: "a4", wer: "m1", start: plus(17), ende: plus(17) }), letzte());
  await p.goto(new URL("index.html", BASE).href); await p.locator("#home-team .tt-tafel").waitFor();
  r.check(`${n}: Startseite, bleibt ausgeblendet`, !/Kanäle bestellen/.test(await p.locator("#home-team").textContent()));
  await p.locator('#home-team [data-tt=sicht][data-w=roadmap]').click();
  r.check(`${n}: Roadmap mit Terminen, nichts steht über`, /Termine aus dem Kalender/.test(await p.locator("#home-team").textContent()) && /Umbau Café/.test(await p.locator("#home-team").textContent()) && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await ctx.close();
};
await Promise.all([run("PC", false), run("Handy", true)]);
r.check("Keine Skriptfehler", !errors.length, errors.join(" | "));
await browser.close();
process.exit(r.finish());
