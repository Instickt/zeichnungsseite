// Schritt 102: Gemeinsam bearbeiten (Live-Raum) in der Mindmap – mit echtem Raum-Server.
// Vorher: cd server/live && npx wrangler dev --port 8787   und App mit VITE_LIVE_URL=http://localhost:8787 bauen.
// Prüft: Raum anlegen, Links (Bearbeiten/Ansehen), 3 Personen, 4. = voll, Live-Abgleich, nur ansehen,
// Spielregeln, Chat, ohne Verbindung geändert → gelbe Vorschau, Verlassen/Wiederkommen, Raum löschen.
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";

const SHOT = process.env.SHOT_DIR ?? "";
const PAGE = new URL("struktur.html", BASE).href;
const r = reporter();
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const DESK = { viewport: { width: 1280, height: 800 } };
const PHONE = { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 };
const errors = [];
async function person(opts, name, url) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript((n) => { if (!localStorage.getItem("bkbcadx.live.name")) localStorage.setItem("bkbcadx.live.name", n); localStorage.setItem("bkbcadx.live.voiceOk", "1"); }, name);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("dialog", (d) => d.accept());
  if (url) await page.goto(url);
  return { ctx, page };
}
const texts = (p) => p.evaluate(() => { const out = []; const w = (t) => { out.push(t.text); t.children.forEach(w); }; w(window.__sm.doc.root); return out; });
const until = async (fn, ms = 5000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((x) => setTimeout(x, 100)); } return false; };
const shot = async (p, name) => { if (SHOT) await p.screenshot({ path: `${SHOT}/${name}` }); };

// Beispiel-Mindmap des Besitzers (nur Überschriften, keine Werte)
const EXAMPLE = JSON.stringify({ app: "bkbcadx-struktur", version: 1, title: "Umbau Kühlraum", view: "mindmap", root: { id: "r", text: "Umbau Kühlraum", children: [
  { id: "p", text: "Planung", children: [{ id: "p1", text: "Aufmaß", children: [] }, { id: "p2", text: "Angebot", children: [] }] },
  { id: "m", text: "Montage", children: [{ id: "m1", text: "Rohrleitungen", children: [] }, { id: "m2", text: "Elektrik", children: [] }] },
  { id: "u", text: "Übergabe", children: [] }] } });

// ---------- Besitzer legt den Raum an ----------
const A = await person(DESK, "Marcel", PAGE);
await A.page.waitForFunction(() => window.__sm);
await A.page.evaluate(() => document.querySelector("#sm-new-dialog")?.close());
await A.page.evaluate((j) => window.__sm.load(j), EXAMPLE);
r.check("Knopf „Gemeinsam“ sichtbar", await A.page.isVisible("#sm-live"));
await A.page.click("#sm-live");
r.check("Fenster erklärt Verschlüsselung und 30 Tage", /verschlüsselt.*30 Tage/s.test(await A.page.textContent("#live-privacy")));
await shot(A.page, "live-1-raum-anlegen.png");
await A.page.click("#live-create");
await A.page.waitForSelector("#live-link-edit");
const editLink = await A.page.inputValue("#live-link-edit"), viewLink = await A.page.inputValue("#live-link-view");
r.check("zwei Links: Bearbeiten und Ansehen", /#live=/.test(editLink) && /#live=/.test(viewLink) && editLink !== viewLink);
await until(() => A.page.evaluate(() => window.__sm.live?.online));
await shot(A.page, "live-2-links.png");
await A.page.click("#live-dlg button[value=cancel]");
r.check("Leiste: Live · 1 von 3", (await A.page.textContent("#live-count")) === "1 von 3");

// ---------- Kollege (Handy) mit Bearbeiten-Link ----------
const B = await person(PHONE, "Kollege", editLink.replace("struktur.html#", "struktur.html?mobil#"));
await B.page.waitForSelector("#live-join[open]");
r.check("Handy: Einladung mit Hinweis „eigene Arbeit bleibt“", /bleibt unverändert/.test(await B.page.textContent("#live-join")));
await shot(B.page, "live-3-handy-einladung.png");
await B.page.click("#live-join-go");
r.check("Handy sieht die Mindmap des Raums", await until(async () => (await texts(B.page)).includes("Rohrleitungen")));
r.check("Besitzer sieht 2 von 3", await until(async () => (await A.page.textContent("#live-count")) === "2 von 3"));

// ---------- Kunde mit Ansehen-Link ----------
const C = await person(DESK, "Kunde", viewLink);
await C.page.waitForSelector("#live-join[open]");
await C.page.click("#live-join-go");
await until(() => C.page.evaluate(() => window.__sm.live?.online));
r.check("Kunde: „Nur ansehen“", (await C.page.textContent("#live-role")) === "Nur ansehen");
r.check("Kunde: Unterthema-Knopf gesperrt", await C.page.isDisabled("#sm-add-child"));
await C.page.evaluate(() => window.__sm.select(window.__sm.findText("Planung")));
await C.page.keyboard.press("Tab");
r.check("Kunde: Tab legt nichts an", !(await texts(C.page)).includes("Neues Thema") && (await texts(C.page)).length === 8);

// ---------- 4. Person: voll ----------
const D = await person(DESK, "Vierter", editLink);
await D.page.waitForSelector("#live-join[open]");
await D.page.click("#live-join-go");
r.check("4. Person: „Raum ist voll (3 von 3)“", await until(async () => /voll \(3 von 3\)/.test((await D.page.textContent("#toast")) ?? "")));
await shot(D.page, "live-4-raum-voll.png");
await D.ctx.close();

// ---------- Live-Abgleich ----------
await B.page.evaluate(() => { window.__sm.addChildTo(window.__sm.findText("Montage")); });
await B.page.waitForSelector("#sm-edit");
await B.page.fill("#sm-edit", "Kältemittel prüfen");
await B.page.keyboard.press("Enter");
r.check("Änderung vom Handy erscheint beim Besitzer", await until(async () => (await texts(A.page)).includes("Kältemittel prüfen")));
r.check("… und beim Kunden", await until(async () => (await texts(C.page)).includes("Kältemittel prüfen")));
await A.page.evaluate(() => { const id = window.__sm.findText("Angebot"); window.__sm.select(id); });
await A.page.keyboard.press("F2");
await A.page.fill("#sm-edit", "Angebot schreiben");
await A.page.keyboard.press("Enter");
r.check("Umbenennen beim Besitzer erscheint auf dem Handy", await until(async () => (await texts(B.page)).includes("Angebot schreiben")));
await A.page.evaluate(() => window.__sm.fit());
await shot(A.page, "live-5-pc-besitzer.png");
await B.page.evaluate(() => window.__sm.fit());
await shot(B.page, "live-6-handy-kollege.png");

// ---------- Chat ----------
await B.page.click("#live-m-people"); await B.page.click("#live-chat-btn");
await B.page.fill("#live-chat-in", "Hallo, ich übernehme die Elektrik.");
await B.page.click("#live-chat-send");
r.check("Besitzer: rote Zahl am Chat", await until(async () => (await A.page.textContent("#live-badge")) === "1"));
await A.page.click("#live-chat-btn");
r.check("Besitzer liest die Nachricht mit Namen", await until(async () => /Kollege.*Elektrik/s.test(await A.page.textContent("#live-chat-list"))));
await A.page.fill("#live-chat-in", "Prima, danke!");
await A.page.click("#live-chat-send");
r.check("Antwort kommt auf dem Handy an", await until(async () => /Prima, danke!/.test(await B.page.textContent("#live-chat-list"))));
await shot(A.page, "live-7-chat-pc.png");
await shot(B.page, "live-8-chat-handy.png");
await B.page.click(".live-chat-x");

// ---------- Spielregeln ----------
await C.page.click("#live-chat-btn");
r.check("Kunde darf grundsätzlich chatten", !(await C.page.isDisabled("#live-chat-in")));
await A.page.click("#live-room-btn");
await A.page.selectOption("#live-r-chat", "bearbeiter");
r.check("Regel „Chat nur Bearbeiter“: Kunde kann nur mitlesen", await until(() => C.page.isDisabled("#live-chat-in")));
await A.page.uncheck("#live-r-edit");
r.check("Regel „nur ansehen für alle“: Handy gesperrt", await until(async () => /Gesperrt/.test(await B.page.textContent("#live-role"))));
await A.page.evaluate(() => document.querySelector("#live-dlg").scrollTop = 0);
await shot(A.page, "live-9-spielregeln.png");
await A.page.check("#live-r-edit");
r.check("wieder freigegeben", await until(async () => (await B.page.textContent("#live-role")) === "Bearbeiten"));
await A.page.click("#live-dlg button[value=cancel]");
await C.page.click(".live-chat-x");

// ---------- grün, Teilnehmer links / am Handy oben ----------
r.check("Knopf „Gemeinsam“ grün hinterlegt", await A.page.evaluate(() => getComputedStyle(document.querySelector("#sm-live")).backgroundImage.includes("36, 96, 60")));
r.check("Fläche im Raum leicht grünlich", await A.page.evaluate(() => getComputedStyle(document.querySelector("#sm-host")).backgroundImage.includes("29, 43, 36")));
r.check("PC: Teilnehmer links (3 Personen)", (await A.page.locator("#sm-outline #live-people-panel .live-prow").count()) === 3);
r.check("Handy: keine große Leiste, nur der kleine Knopf oben", !(await B.page.isVisible("#live-bar")) && (await B.page.evaluate(() => { const b = document.querySelector("#live-m-people").getBoundingClientRect(); return b.top >= 0 && b.bottom < 60 && b.height >= 40 && b.width < 110; })));
r.check("Handy: kleiner Knopf oben mit Zahl 3", await B.page.isVisible("#live-m-people") && (await B.page.textContent("#live-m-people .live-m-n")) === "3");
await B.page.click("#live-m-people");
r.check("Handy: Menü mit Teilnehmer, Chat, Sprechen, Raum, Verlassen", (await Promise.all(["#live-people-btn", "#live-chat-btn", "#live-voice-btn", "#live-room-btn", "#live-leave"].map((q) => B.page.isVisible(q)))).every(Boolean));
await shot(B.page, "live-13-handy-menue.png");
await B.page.mouse.click(60, 700); r.check("Handy: daneben tippen schließt das Menü", !(await B.page.isVisible("#live-bar")));
await B.page.click("#live-m-people"); await B.page.click("#live-people-btn");
r.check("Handy: Liste der Teilnehmer", (await B.page.locator("#live-people-dlg .live-prow").count()) === 3);
await shot(B.page, "live-14-handy-teilnehmer.png");
await B.page.click("#live-people-dlg button[value=cancel]");

// ---------- Rechte pro Person ----------
const kundeId = await C.page.evaluate(() => window.__sm.live.you), kollegeId = await B.page.evaluate(() => window.__sm.live.you);
await A.page.click(`#live-people-panel [data-person="${kundeId}"]`);
await A.page.check(`#live-pctl-${kundeId} [data-perm=edit]`);
r.check("Besitzer gibt dem Kunden Bearbeiten-Recht", await until(async () => (await C.page.textContent("#live-role")) === "Bearbeiten" && !(await C.page.isDisabled("#sm-add-child"))));
await A.page.click(`#live-people-panel [data-person="${kundeId}"]`);
await A.page.click(`#live-people-panel [data-person="${kollegeId}"]`);
await A.page.uncheck(`#live-pctl-${kollegeId} [data-perm=chat]`);
await B.page.click("#live-m-people"); await B.page.click("#live-chat-btn");
r.check("Kollege darf nicht mehr schreiben", await until(() => B.page.isDisabled("#live-chat-in")));
await shot(A.page, "live-15-rechte-pro-person.png");
await A.page.check(`#live-pctl-${kollegeId} [data-perm=chat]`);
r.check("… und wieder schreiben", await until(async () => !(await B.page.isDisabled("#live-chat-in"))));
await B.page.click(".live-chat-x");
await A.page.click(`#live-people-panel [data-person="${kollegeId}"]`);

// ---------- Datei einbringen: Abstimmung ----------
const FILE = (t) => ({ name: "Ergaenzung.mindmap.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ app: "bkbcadx-struktur", version: 1, title: "Umbau Kühlraum", view: "mindmap", root: { id: "x", text: "Umbau Kühlraum", children: [{ id: "x1", text: t, children: [] }] } })) });
await A.page.setInputFiles("#sm-file", FILE("Inbetriebnahme"));
r.check("Vorschlagender wartet auf Zustimmung (2 nötig)", await until(async () => /nötig: 2 von 2/.test((await A.page.textContent("#live-vote")) ?? "")));
r.check("Kollege: „… möchte … einfügen“ mit Vorschau/Abbrechen", await until(async () => /Marcel.*möchte/.test((await B.page.textContent("#live-vote")) ?? "") && await B.page.isVisible("#live-vote-look")));
r.check("noch nichts eingefügt", !(await texts(A.page)).includes("Inbetriebnahme"));
await shot(B.page, "live-16-handy-abstimmung.png");
await B.page.click("#live-vote-look");
r.check("Vorschau beim Kollegen: neues Thema gelb", await until(() => B.page.evaluate(() => { const n = document.querySelector(".sm-fresh-ring"); return !!n && getComputedStyle(n).stroke.includes("255, 209, 102"); })));
await B.page.evaluate(() => window.__sm.fit());
await shot(B.page, "live-17-handy-abstimmung-vorschau.png");
await B.page.click("#live-vote-yes");
r.check("nach 1 Stimme: noch nicht eingefügt", await until(async () => /1 dafür/.test(await A.page.textContent("#live-vote"))) && !(await texts(A.page)).includes("Inbetriebnahme"));
await C.page.click("#live-vote-look");
await C.page.click("#live-vote-no");
r.check("2. sagt nein: abgelehnt, nichts eingefügt", await until(async () => /nicht eingefügt/.test((await C.page.textContent("#toast")) ?? "")) && !(await texts(B.page)).includes("Inbetriebnahme"));
await A.page.setInputFiles("#sm-file", FILE("Inbetriebnahme"));
await until(() => B.page.isVisible("#live-vote-look"));
await B.page.click("#live-vote-look"); await B.page.click("#live-vote-yes");
await C.page.click("#live-vote-look"); await C.page.click("#live-vote-yes");
r.check("beide dafür: bei allen eingefügt", await until(async () => (await texts(A.page)).includes("Inbetriebnahme") && (await texts(B.page)).includes("Inbetriebnahme") && (await texts(C.page)).includes("Inbetriebnahme")));
await A.page.click(`#live-people-panel [data-person="${kundeId}"]`);
await A.page.click(`#live-pctl-${kundeId} [data-perm-reset]`);
r.check("Kunde wieder „Nur ansehen“", await until(async () => (await C.page.textContent("#live-role")) === "Nur ansehen"));
await A.page.click(`#live-people-panel [data-person="${kundeId}"]`);

// ---------- ohne Verbindung weitergearbeitet → gelbe Vorschau ----------
await B.page.evaluate(() => window.__sm.live.client.stop());
await B.page.evaluate(() => { window.__sm.addChildTo(window.__sm.findText("Übergabe")); });
await B.page.waitForSelector("#sm-edit");
await B.page.fill("#sm-edit", "Einweisung Kunde");
await B.page.keyboard.press("Enter");
await B.page.waitForTimeout(600);
r.check("ohne Verbindung: andere sehen es noch nicht", !(await texts(A.page)).includes("Einweisung Kunde"));
await B.page.reload();
await B.page.waitForSelector("#live-preview:not([hidden])", { timeout: 8000 }).catch(() => {});
r.check("beim Wiederkommen: gelbe Vorschau", await B.page.isVisible("#live-preview") && /1 Thema \(gelb\)/.test(await B.page.textContent("#live-preview")));
r.check("Vorschau-Thema hat gelben Ring", await B.page.evaluate(() => { const n = document.querySelector(".sm-fresh-ring"); return !!n && getComputedStyle(n).stroke.includes("255, 209, 102"); }));
r.check("noch nicht bei den anderen", !(await texts(A.page)).includes("Einweisung Kunde"));
await B.page.evaluate(() => window.__sm.fit());
await shot(B.page, "live-10-handy-vorschau-gelb.png");
await B.page.click("#live-preview-ok");
r.check("„Übernehmen“: jetzt bei allen", await until(async () => (await texts(A.page)).includes("Einweisung Kunde") && (await texts(C.page)).includes("Einweisung Kunde")));
r.check("gelb weg nach Übernehmen", await B.page.evaluate(() => !document.querySelector(".sm-fresh-ring")));

// ---------- Verlassen: eigene Mindmap wieder da; Raum bleibt ----------
await C.page.click("#live-leave");
r.check("Kunde verlassen: 2 von 3", await until(async () => (await A.page.textContent("#live-count")) === "2 von 3"));
await A.page.click("#live-leave");
const own = await texts(A.page);
r.check("Besitzer verlassen: eigene Mindmap wieder da (ohne Raum-Änderungen)", own.includes("Angebot") && !own.includes("Kältemittel prüfen"));
await B.page.evaluate(() => { window.__sm.addChildTo(window.__sm.findText("Planung")); });
await B.page.waitForSelector("#sm-edit");
await B.page.fill("#sm-edit", "Termin abstimmen");
await B.page.keyboard.press("Enter");
await B.page.waitForTimeout(500);
await B.page.click("#live-m-people"); await B.page.click("#live-leave");
await A.page.click("#sm-live");
r.check("„Deine Räume auf diesem Gerät“", /Umbau Kühlraum/.test(await A.page.textContent("#live-rooms")));
await shot(A.page, "live-11-deine-raeume.png");
await A.page.click("#live-rooms button.primary");
r.check("Wieder betreten: neuester Stand inkl. Änderung, die in der Abwesenheit kam", await until(async () => (await texts(A.page)).includes("Termin abstimmen")));

// ---------- Rauswerfen (kommt mit dem Gerät nicht wieder herein) ----------
const K = await person(DESK, "Stoerer", editLink);
await K.page.waitForSelector("#live-join[open]"); await K.page.click("#live-join-go");
await until(() => K.page.evaluate(() => window.__sm.live?.online));
const kId = await K.page.evaluate(() => window.__sm.live.you);
await A.page.click(`#live-people-panel [data-person="${kId}"]`);
await A.page.click(`#live-pctl-${kId} [data-kick]`);
r.check("Rausgeworfen: Person ist draußen", await until(() => K.page.isHidden("#live-bar")));
for (const nr of [1, 2, 3]) {
  await K.page.goto(editLink); await K.page.reload(); await K.page.waitForSelector("#live-join[open]"); await K.page.click("#live-join-go");
  r.check(`… und kommt mit dem Gerät nicht wieder herein (Versuch ${nr})`, await until(async () => /aus diesem Raum genommen/.test((await K.page.textContent("#toast")) ?? "")) && !(await K.page.evaluate(() => window.__sm.live?.online)));
}

r.check("Besitzer sieht die Sperrliste", /Stoerer/.test(await A.page.textContent("#live-bans")));
await A.page.click("#live-bans [data-unban]");
r.check("Besitzer entsperrt: Eintrag weg", await until(async () => (await A.page.$$("#live-bans")).length === 0));
await K.page.goto(editLink); await K.page.reload(); await K.page.waitForSelector("#live-join[open]"); await K.page.click("#live-join-go");
r.check("… und die Person kommt wieder herein", await until(() => K.page.evaluate(() => !!window.__sm.live?.online)));
await K.page.click("#live-leave").catch(() => {}); await K.ctx.close();

// ---------- Raum löschen ----------
const B2 = await person(DESK, "Kollege", editLink);
await B2.page.waitForSelector("#live-join[open]"); await B2.page.click("#live-join-go");
await until(() => B2.page.evaluate(() => window.__sm.live?.online));
await A.page.click("#live-room-btn");
await A.page.click("#live-close-room");
r.check("Raum gelöscht: Leiste weg beim Besitzer", await until(() => A.page.isHidden("#live-bar")));
r.check("anderer wird informiert", await until(() => B2.page.isHidden("#live-bar")));
const E = await person(DESK, "Später", editLink);
await E.page.waitForSelector("#live-join[open]"); await E.page.click("#live-join-go");
r.check("gelöschter Raum: „von Marcel gelöscht“", await until(async () => /von Marcel gelöscht/.test((await E.page.textContent("#toast")) ?? "")));

r.check("keine Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(r.finish());
