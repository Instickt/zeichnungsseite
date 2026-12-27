/**
 * Mein Studium im Kundenkonto: Zugang anfragen, freischalten, PC und Handy verbinden, zeitgleich schreiben, ohne Netz, Konto gewechselt, trennen.
 * Der Shop ist nachgestellt. Mit STUDIUM_API=<gebauter Server-Weg> und STUDIUM_WIX=<nachgestelltes Wix> läuft derselbe Test gegen den echten Weg aus dem Shop-Paket.
 */
import { fileURLToPath } from "node:url";
import { BASE, launch, reporter } from "./helpers.mjs";
const SHOP = "https://www.shop-bkb.de", SEITE = `${SHOP}/cad/studium.html`, SHOTS = process.env.SHOTS ?? "", { check, finish } = reporter(), browser = await launch(), fehler = [];
const MIA = "11111111-1111-4111-8111-111111111111", BEA = "22222222-2222-4222-8222-222222222222", MASTER = "3d249ef6-abc3-427e-9f7d-c8bf97d80b84";
process.on("uncaughtException", (e) => { check("Ablauf ohne Abbruch", false, String(e.stack).split("\n").slice(0, 6).join(" ")); process.exit(finish()); });
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

const konten = new Map(), leer = () => ({ stand: "neu", alter: false, nr: 0, am: "", kette: [], daten: "", teile: new Map() });
function nachgestellt(wer, b) {
  if (b.art === "schalten") { const k = konten.get(b.id) ?? leer(); k.stand = b.rolle ? "da" : "gesperrt"; konten.set(b.id, k); return {}; }
  if (!wer) return { stand: "anmelden" }; const k = konten.get(wer) ?? leer(); konten.set(wer, k);
  if (b.art === "anfragen" && k.stand === "neu") { k.stand = "wartet"; k.alter = !!b.alter; } if (b.art === "zusagen") k.alter = !!b.alter; if (["stand", "anfragen", "zusagen"].includes(b.art)) return { stand: k.stand, alter: k.alter, ich: wer };
  if (b.wem !== wer) return { stand: "anderer" }; if (b.art === "weg") { konten.set(wer, { ...leer(), stand: k.stand, alter: k.alter, nr: k.nr + 1 }); return { stand: "da" }; } if (k.stand !== "da" && !(k.stand === "gesperrt" && b.mitnehmen)) return { stand: k.stand };
  const stand = "da", fremd = (x) => x && x.split("~")[0] !== `n${k.nr}` || x && !k.am, voll = () => ({ am: k.am, kette: k.kette, daten: k.daten });
  if (b.art === "hole") return fremd(b.am) ? { stand, weg: true } : { stand, ...(b.am === k.am || !k.am ? { am: k.am } : voll()) };
  if (b.art === "teil") { const l = k.teile.get(b.id) ?? []; l[b.n] = b.daten; k.teile.set(b.id, l); return { stand, ok: true }; }
  if (b.art === "holeteil") { const l = k.teile.get(b.id); return l ? { stand, daten: l[b.n], von: l.length } : { stand, fehlt: true }; }
  if (fremd(b.basis)) return { stand, weg: true }; if (k.am && k.am !== b.basis) return { stand, anders: voll() };
  const fehlt = b.teile.filter((t) => !k.teile.has(t)); if (fehlt.length) return { stand, fehlt }; k.am = `n${k.nr}~${k.kette.length + 1}`; k.kette.push(k.am); k.daten = b.daten; return { stand, am: k.am };
}
const echt = process.env.STUDIUM_API ? { ...(await import(process.env.STUDIUM_API)), ...(await import(process.env.STUDIUM_WIX)) } : null;
let reihe = Promise.resolve();
const antwort = (wer, b) => { if (!echt) return Promise.resolve({ status: 200, json: nachgestellt(wer, b) }); const r = reihe.then(async () => { echt.W.wer = wer; const x = await echt.POST({ request: new Request(`${SHOP}/api/studium`, { method: "POST", headers: { origin: SHOP, host: "www.shop-bkb.de" }, body: JSON.stringify(b) }), url: new URL(`${SHOP}/api/studium`) }); return { status: x.status, json: await x.json() }; }); reihe = r.catch(() => {}); return r; };
const keks = (wer) => ({ name: "wixSession", url: SHOP, value: encodeURIComponent(JSON.stringify({ clientId: "x", tokens: { refreshToken: { value: wer, role: "member" } } })) });

async function geraet(n, mobil, wer) {
  const c = await browser.newContext({ ...(mobil ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } }), deviceScaleFactor: 2, locale: "de-DE", timezoneId: "Europe/Berlin" }), g = { c, n, wer, netz: true, anfragen: 0 };
  if (wer) await c.addCookies([keks(wer)]);
  await c.route(`${SHOP}/**`, async (x) => {
    const u = new URL(x.request().url()); if (u.pathname === "/api/studium") { g.anfragen++; if (!g.netz) return x.abort(); if (g.aus) return x.fulfill({ status: 404, contentType: "text/html", body: "nein" }); const r = await antwort(g.wer, x.request().postDataJSON()); return x.fulfill(r); }
    if (!/^\/(cad|src|@|node_modules)/.test(u.pathname)) return x.fulfill({ status: 200, contentType: "text/html", body: "<title>Anmeldung</title>" });
    return x.fulfill({ response: await x.fetch({ url: new URL(u.pathname.replace(/^\/cad/, "") + u.search, BASE).href }) });
  });
  const p = g.p = await c.newPage(); p.setDefaultTimeout(15_000); p.on("pageerror", (e) => fehler.push(`${n}: ${e.message}`));
  g.auf = async (o = "") => { await p.goto(SEITE + (o ? `#${o}` : "")); await p.waitForSelector("#m h1"); }; g.go = async (o) => { await p.evaluate((x) => { location.hash = x; }, o); await p.waitForTimeout(150); };
  g.bild = async (x) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/konto-${n}-${x}.png` }); }; g.tu = (t) => p.locator(`#m [data-tu="${t}"]`).first().click(); g.ja = () => p.click('.fenster [value="ja"]');
  g.an = () => p.waitForFunction(() => { const k = document.querySelector("#ks"); return !k.hidden && k.textContent === "Abgeglichen"; });
  g.text = () => p.inputValue("#text"); g.wird = (t) => p.waitForFunction((x) => document.querySelector("#text")?.value.includes(x), t);
  return g;
}

const anon = await geraet("PC", false, ""); await anon.auf(); await anon.bild("1-anmelden"); check("ohne Konto: anmelden oder anlegen", (await anon.p.textContent("#m")).includes("Anmelden oder Konto anlegen"));
await anon.p.click("#an"); await anon.p.waitForURL(/\/api\/auth\/login/); check("Anmelden führt zurück in die App", new URL(anon.p.url()).searchParams.get("returnToUrl") === "/cad/studium.html"); await anon.c.close();
const alt = await geraet("Alt", false, ""); alt.aus = true; await alt.auf(); check("Shop kennt es noch nicht: App läuft wie bisher", await alt.p.isVisible("#nav") && await alt.p.isHidden("#ks")); await alt.c.close();

const pc = await geraet("PC", false, MIA), hd = await geraet("Handy", true, MIA);
await pc.auf(); await pc.bild("2-anfragen"); check("Zugang anfragen", (await pc.p.textContent("h1")) === "Zugang anfragen"); await pc.p.fill('[name="name"]', "Mia Muster"); await pc.p.click("#fz button"); check("ohne Angabe zum Alter geht es nicht weiter", await pc.p.isVisible("#fz")); await pc.p.check('[name="alter"][value="eltern"]'); await pc.p.click("#fz button"); await pc.p.waitForSelector("#nach"); await pc.bild("3-wartet");
await hd.auf(); await hd.bild("3-wartet"); check("auf dem Handy wartet sie auch", (await hd.p.textContent("h1")).includes("Anfrage"));
await antwort(MASTER, { art: "schalten", id: MIA, rolle: "student" }); for (const g of [pc, hd]) { await g.p.click("#nach"); await g.p.waitForSelector("#nav a, #nav button"); }
await pc.go("schreiben"); await pc.p.fill("#text", "Der erste Absatz.\n\nDer zweite Absatz."); await pc.p.waitForTimeout(1500); const vorher = pc.anfragen; await pc.p.waitForTimeout(1500); check("vor dem Verbinden geht nichts hoch", pc.anfragen === vorher && !(echt ? echt.W.daten.get("BkbStudiumDaten")?.size : konten.get(MIA).am));
await pc.go("hochladen"); await pc.p.setInputFiles("#d-alle", [fileURLToPath(new URL("../fixtures/studium/Interview 1 Transkript.docx", import.meta.url))]); await pc.p.waitForSelector(".fest"); await pc.tu("einsortieren"); await pc.p.waitForTimeout(500);
await pc.go("bilder"); await pc.p.setInputFiles('input[type="file"][accept*="image"]', { name: "Bild.png", mimeType: "image/png", buffer: PIXEL }); await pc.p.waitForTimeout(700);
await pc.go("sichern"); await pc.bild("4-verbinden"); await pc.tu("verbinden"); await pc.p.waitForSelector(".fenster"); await pc.bild("5-fragen"); await pc.ja(); await pc.an(); await pc.p.waitForTimeout(1200); await pc.an(); await pc.bild("6-verbunden");
await hd.go("sichern"); await hd.tu("verbinden"); await hd.ja(); await hd.an(); await hd.bild("6-verbunden"); await hd.go("schreiben"); check("Handy hat Text vom PC", (await hd.text()).startsWith("Der erste Absatz."));
await hd.go("bilder"); check("Handy hat das Bild vom PC", await hd.p.locator('#m img[src^="data:image"], #m img[src^="blob:"]').first().evaluate((i) => i.complete && i.naturalWidth > 0).catch(() => false)); await hd.go("hochladen"); check("Interview bleibt auf dem PC", !(await hd.p.textContent("#m")).includes("Interview 1")); await pc.go("hochladen"); check("am PC liegt es noch", (await pc.p.textContent("#m")).includes("Interview 1"));
await pc.p.locator("#m details summary", { hasText: "Interview 1" }).click(); await pc.bild("9-interview"); await pc.p.check('[data-h="anonym"]'); await hd.p.waitForFunction(() => document.querySelector("#m").textContent.includes("Interview 1")); check("als anonym bestätigt: kommt auf das Handy", true); await hd.go("schreiben"); await pc.go("schreiben");

const setz = (g, vor, neu) => g.p.evaluate(([v, n]) => { const t = document.querySelector("#text"); t.focus(); const i = t.value.indexOf(v) + v.length; t.setSelectionRange(i, i); document.execCommand("insertText", false, n); }, [vor, neu]);
let t0 = Date.now(); await setz(pc, "zweite Absatz.", " Vom PC."); await hd.wird("Vom PC."); const s1 = (Date.now() - t0) / 1000; t0 = Date.now(); await setz(hd, "erste Absatz.", " Vom Handy."); await pc.wird("Vom Handy."); const s2 = (Date.now() - t0) / 1000;
check("Änderungen kommen in Sekunden an, in beide Richtungen", s1 < 8 && s2 < 8, `${s1.toFixed(1)} s, ${s2.toFixed(1)} s`);
check("PC behält beim Schreiben Feld und Zeiger", await pc.p.evaluate(() => { const t = document.querySelector("#text"); return document.activeElement === t && t.value.slice(0, t.selectionStart).endsWith("Vom PC."); }));
await Promise.all([setz(pc, "Vom PC.", " Gleichzeitig A."), setz(hd, "Vom Handy.", " Gleichzeitig B.")]); await Promise.all([pc.wird("Gleichzeitig B."), hd.wird("Gleichzeitig A.")]); await pc.p.waitForTimeout(5000); check("gleichzeitig geschrieben: nichts verloren, beide gleich", (await pc.text()) === (await hd.text()) && (await pc.text()).split("Gleichzeitig").length === 3, await pc.text()); await pc.bild("7-schreiben"); await hd.bild("7-schreiben");

for (const g of [pc, hd]) { await g.go("kolloquium"); await g.p.locator('#m [data-tu="frage"], #m button', { hasText: "?" }).first().click().catch(() => {}); }
if (await pc.p.locator("#antwort").count() && await hd.p.locator("#antwort").count()) { await pc.p.fill("#antwort", "Antwort vom PC."); await hd.p.waitForFunction(() => document.querySelector("#antwort")?.value.includes("vom PC")); await hd.p.locator("#antwort").focus(); await pc.p.locator("#antwort").focus(); await pc.p.keyboard.press("End"); await pc.p.keyboard.type(" Mehr."); await hd.p.waitForFunction(() => document.querySelector("#antwort").value.includes("Mehr.")); await hd.p.keyboard.press("End"); await hd.p.keyboard.type(" Handy."); await pc.p.waitForFunction(() => document.querySelector("#antwort").value.includes("Handy.")); check("offene Antwort im Kolloquium: beide Ergänzungen bleiben", (await pc.p.inputValue("#antwort")) === "Antwort vom PC. Mehr. Handy.", await pc.p.inputValue("#antwort")); } else check("Kolloquium hat ein Antwortfeld", false);
for (const g of [pc, hd]) await g.go("schreiben");
hd.netz = false; await setz(hd, "Der erste", " (im Zug)"); await hd.p.waitForFunction(() => document.querySelector("#ks").textContent.includes("Ohne Netz")); await setz(pc, "Der zweite", " (am Tisch)"); await pc.p.waitForTimeout(2500); hd.netz = true; await hd.wird("(am Tisch)"); await pc.wird("(im Zug)"); check("ohne Netz weitergeschrieben, danach zusammengeführt", true);
await pc.auf("schreiben"); check("nach dem Neuladen sofort da und verbunden", (await pc.text()).includes("(im Zug)")); await pc.an();
hd.wer = BEA; await hd.p.waitForFunction(() => document.querySelector("#ks").textContent.includes("neu anmelden")); await setz(hd, "(am Tisch)", " GEHEIM"); await hd.p.waitForTimeout(5000); check("anderes Konto angemeldet: nichts wird gemischt", !(await pc.text()).includes("GEHEIM")); hd.wer = MIA; await pc.wird("GEHEIM");
await antwort(MASTER, { art: "schalten", id: MIA, rolle: "" }); await pc.p.waitForFunction(() => document.querySelector("#ks").textContent === "Abgleich aus"); await setz(pc, "GEHEIM", " weiter"); check("ausgeschaltet: man kann trotzdem weiterschreiben", (await pc.text()).includes("GEHEIM weiter")); await antwort(MASTER, { art: "schalten", id: MIA, rolle: "student" }); await hd.wird("GEHEIM weiter");
await hd.go("sichern"); await hd.tu("trennen"); await hd.ja(); await hd.p.waitForSelector('[data-tu="verbinden"]'); await hd.go("schreiben"); await setz(hd, "weiter", " NUR HIER"); await hd.p.waitForTimeout(4500); check("getrennt: bleibt auf dem Handy", !(await pc.text()).includes("NUR HIER") && (await hd.text()).includes("NUR HIER"));
await hd.go("sichern"); await hd.tu("verbinden"); await hd.ja(); await hd.p.waitForSelector('.fenster [name="w"]'); await hd.bild("8-welche"); await hd.ja(); await hd.an(); await hd.go("schreiben"); check("erneut verbunden: die Arbeit aus dem Konto gilt", !(await hd.text()).includes("NUR HIER")); await hd.go("sichern"); check("die andere liegt unter „Frühere Fassungen“", (await hd.p.textContent("#m")).includes("vor dem Verbinden"));
await pc.go("sichern"); await pc.tu("kontoweg"); await pc.ja(); await pc.p.waitForSelector('[data-tu="verbinden"]'); await pc.go("schreiben"); check("aus dem Konto gelöscht: Arbeit bleibt auf dem Gerät", (await pc.text()).includes("GEHEIM weiter"));
await hd.p.waitForSelector('[data-tu="verbinden"]'); check("anderes Gerät lädt die gelöschte Arbeit nicht wieder hoch", (await hd.p.textContent("body")).includes("aus dem Konto gelöscht") && !(echt ? [...echt.W.daten.get("BkbStudiumDaten").values()].length : konten.get(MIA).am));
await hd.tu("verbinden"); await hd.ja(); await hd.an(); await hd.p.waitForTimeout(1500); await antwort(MASTER, { art: "schalten", id: MIA, rolle: "" }); const neu = await geraet("Neu", false, MIA); await neu.auf(); await neu.bild("a-gesperrt"); await neu.p.click("#holen"); await neu.p.waitForSelector("#nav a, #nav button"); await neu.go("schreiben"); check("nach dem Ausschalten: Arbeit lässt sich noch holen", (await neu.text()).includes("GEHEIM weiter"));
if (echt) echt.W.daten.clear(); else konten.clear(); await antwort(MASTER, { art: "schalten", id: BEA, rolle: "schueler" }); const bea = await geraet("Bea", true, BEA); await bea.auf(); await bea.go("sichern"); await bea.tu("verbinden"); await bea.p.waitForSelector('.fenster [name="alter"]'); await bea.bild("b-alter"); await bea.ja(); check("direkt freigeschaltet: vor dem Verbinden kommt die Frage nach dem Alter", await bea.p.isVisible(".fenster")); await bea.p.check('.fenster [value="18"]'); await bea.ja(); await bea.an(); check("danach verbunden", true);
for (const g of [pc, hd]) { await g.go("geraete"); check(`${g.n}: App und Programm mit Anleitung`, (await g.p.locator("#m ol li").count()) >= 4); await g.bild("c-geraete"); }
await pc.p.evaluate(() => { const e = new Event("beforeinstallprompt"); e.prompt = async () => { window.gefragt = true; }; e.userChoice = Promise.resolve({ outcome: "accepted" }); dispatchEvent(e); }); await pc.tu("einbauen"); check("Knopf lädt das Programm", await pc.p.evaluate(() => window.gefragt === true)); { const m = await (await fetch(new URL("studium/app.json", BASE))).json(); check("App-Angaben stimmen", new URL(m.start_url, `${SHOP}/cad/studium/app.json`).href === SEITE && m.icons.length === 3); }
await pc.p.evaluate(() => Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/150.0", configurable: true })); await pc.go("teilen"); await pc.go("geraete"); check("unter Windows führt der Weg zum Programm im Kundenkonto", await pc.p.locator('#m a[href="https://www.shop-bkb.de/konto"]').count() === 1); await pc.bild("d-windows");
for (const g of [pc, hd]) check(`${g.n}: nichts ragt über den Rand`, await g.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
check("keine Fehler", !fehler.length, fehler.join(" | ")); await browser.close(); process.exit(finish());
