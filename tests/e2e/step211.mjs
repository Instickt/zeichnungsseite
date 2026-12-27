// Schritt 211: Bausätze und Favoriten in „Angebot / Rechnung“, PC und Handy (auf dem Gerät, ohne Konto).
import { launch, reporter, BASE } from "./helpers.mjs";
const SHOT = process.env.SHOT_DIR ?? "", r = reporter(), browser = await launch(), errors = [];
process.on("uncaughtException", (e) => { r.check("Ablauf ohne Abbruch", false, String(e.message).split("\n").slice(0, 3).join(" ")); process.exit(r.finish()); });
await Promise.all([["pc", { viewport: { width: 1400, height: 860 } }], ["handy", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]].map(async ([n, opts]) => {
  const p = await (await browser.newContext({ ...opts, deviceScaleFactor: 2, locale: "de-DE" })).newPage(); p.setDefaultTimeout(15000); p.on("pageerror", (e) => errors.push(e.message));
  const shot = async (name) => { if (SHOT) await p.screenshot({ path: `${SHOT}/satz-${n}-${name}.png` }); };
  const start = async () => { await p.goto(`${BASE}planung.html`); await p.waitForFunction(() => window.__plan?.detect); await p.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); document.getElementById("pl-sales-open").click(); }); await p.waitForSelector("#sl-new-angebot"); };
  const offer = async () => { await p.click("#sl-new-angebot"); await p.click("#sl-tab-positionen"); }, titles = () => p.$$eval('[id^="sl-pos-title-"]', (l) => l.map((e) => e.value));
  await start(); await offer(); await p.click("#ks-new"); await p.fill("#ks-name", "Montage Satz 1");
  const row = (i) => p.locator(".ks-row").nth(i), fill = async (i, text, qty, unit, price) => { await row(i).locator(".ks-text").fill(text); await row(i).locator(".ks-qty").fill(qty); await row(i).locator(".ks-unit").fill(unit); await row(i).locator(".ks-price").fill(price); };
  await fill(0, "Montage Geselle", "4", "Std.", "58"); await p.click("#ks-add"); await fill(1, "Inbetriebnahme", "1", "pauschal", "150"); await p.click("#ks-add"); await fill(2, "Wandkonsole", "1", "Stück", "");
  r.check(`${n}: nichts ragt aus dem Bild`, await p.evaluate(() => [...document.querySelectorAll("#ks-dialog *")].every((e) => !e.getClientRects().length || e.getBoundingClientRect().right <= innerWidth + 1)));
  if (n === "handy") r.check("handy: Ziele mindestens 44 px", await p.evaluate(() => [...document.querySelectorAll('#ks-dialog button, #ks-dialog input:not([type="checkbox"]), .ks-tick')].filter((e) => e.getClientRects().length).every((e) => e.getBoundingClientRect().height >= 43.5)));
  await shot("1-anlegen"); await p.click("#ks-save"); r.check(`${n}: Bausatz steht zum Antippen da`, (await p.locator(".ks-chip", { hasText: "Montage Satz 1" }).textContent()).includes("3 Positionen"));
  await p.locator(".ks-chip", { hasText: "Montage Satz 1" }).click(); await p.waitForSelector("#ks-note");
  r.check(`${n}: ein Tipp holt alle Zeilen ins Angebot`, (await titles()).join() === "Montage Geselle,Inbetriebnahme,Wandkonsole" && (await p.inputValue("#sl-pos-qty-0")) === "4" && /fehlt noch der Preis/.test(await p.textContent("#ks-note"))); await shot("2-drin");
  await p.click("#ks-undo"); r.check(`${n}: lässt sich wieder herausnehmen`, (await titles()).length === 0);
  await p.locator(".ks-chip", { hasText: "Montage Satz 1" }).click(); await p.waitForSelector("#ks-note"); await p.fill("#sl-pos-price-0", "61"); await p.press("#sl-pos-price-0", "Tab"); await p.fill("#sl-pos tbody tr:nth-child(2) textarea", "mit Protokoll"); await p.press("#sl-pos tbody tr:nth-child(2) textarea", "Tab");
  // im Angebot geändert: der Bausatz bleibt. Dann als Favorit und immer dabei
  await p.click("#ks-all"); await p.locator(".ks-open").click(); r.check(`${n}: Ändern im Angebot lässt den Bausatz, wie er ist`, (await row(0).locator(".ks-price").inputValue()) === "58,00");
  await p.check("#ks-star"); await p.check("#ks-always"); await p.click("#ks-save"); await p.click("#ks-close"); r.check(`${n}: Favorit steht oben`, (await p.textContent("#ks-favorites")).includes("Montage Satz 1")); await shot("3-favorit");
  // aus einem fertigen Angebot
  await p.click("#sl-save-kit"); r.check(`${n}: aus dem Angebot kommen die Zeilen mit`, (await p.locator(".ks-row").count()) === 3 && (await row(0).locator(".ks-price").inputValue()) === "61,00" && (await row(1).locator(".ks-text").inputValue()) === "Inbetriebnahme, mit Protokoll"); await p.fill("#ks-name", "Montage Satz 1"); await p.click("#ks-save");
  r.check(`${n}: doppelter Name fällt auf`, /gibt es schon/.test(await p.textContent("#ks-dialog .op-error"))); await p.fill("#ks-name", "Montage Satz 2"); await p.click("#ks-save");
  await start(); await offer(); await p.waitForSelector("#ks-note"); r.check(`${n}: „immer dabei“ steht im neuen Angebot, mit festem Preis`, (await titles()).length === 3 && (await p.inputValue("#sl-pos-price-0")).startsWith("58") && /Immer dabei/.test(await p.textContent("#ks-note")));
  await p.click("#ks-all"); await p.locator(".ks-open", { hasText: "Satz 2" }).click(); await p.click("#ks-delete"); await p.click("#ks-delete"); r.check(`${n}: Löschen fragt einmal nach`, (await p.locator(".ks-open").count()) === 1); await p.click("#ks-close");
  await p.click("#op-open"); await p.locator('.op-row[data-sort="stunden"] .ks-star').first().click(); await p.click("#op-save"); r.check(`${n}: auch ein Stundensatz kann Favorit sein`, (await p.locator("#ks-favorites .op-chip").count()) === 2);
}));
r.check("keine Fehler im Programm", errors.length === 0, errors.join(" | "));
await browser.close(); process.exit(r.finish());
