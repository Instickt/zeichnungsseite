// Übung im Bereich Besprechung. Läuft gegen den Besprechungs-Server auf dem eigenen Rechner, nie gegen den echten.
const SERVER = process.env.UEBUNG_BESPRECHUNG ?? "http://127.0.0.1:8789";
export const runde = {
  id: "besprechung", bereich: "Besprechung", stufe: 1, seite: `besprechung.html?server=${encodeURIComponent(SERVER)}`, server: "besprechung",
  titel: "Kurze Runde mit dem Kollegen",
  ziel: "Du startest eine Besprechung, schickst den Link und arbeitest im Plan weiter, während ihr sprecht. Üben kannst du das auch allein mit PC und Handy.",
  daten: [["Du brauchst", "ein zweites Gerät oder eine zweite Person"], ["Konto", "keins"], ["Personen", "bis zu 6"]],
  schritte: [
    { t: "Gib der Besprechung einen Namen, zum Beispiel **Montage Büro**, und trag darunter deinen Namen ein. Die Spielregeln kannst du so lassen. Dann [Besprechung starten].",
      tu: async (k) => { const p = k.page; await p.fill("#mt-title", "Montage Büro"); await p.fill("#mt-name", "Alex"); const b = await k.bild({ marken: ["#mt-title", "#mt-name", "#mt-create"] }); await p.click("#mt-create"); await p.waitForSelector("#mt-join"); return b; } },
    { t: "Tipp auf [Kopieren] oder [WhatsApp] und schick den Link an dein zweites Gerät. Stell Mikrofon und Kamera ein, dann [Besprechung beitreten].",
      tu: async (k) => { const p = k.page; k.link = p.url().replace(/&l=[^&]*/, ""); await p.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (w.nextNode()) if (/localhost/.test(w.currentNode.data)) w.currentNode.data = w.currentNode.data.replace(/localhost:\d+\/?/, "shop-bkb.de/cad/"); }); const b = await k.bild({ marken: ["#mt-copy-link", "#mt-join"], ausschnitt: [220, 60, 1000, 540], form: 1000 / 540 }); await p.click("#mt-join"); await p.waitForSelector("#mt-bar"); return b; } },
    { t: "Öffne den Link auf dem zweiten Gerät und tritt bei. Der Gast wartet erst vor der Tür. Du siehst das unter [Teilnehmer] und tippst auf [Einlassen].",
      tu: async (k) => { const p = k.page; const q = await k.gast(k.link); await q.fill("#mt-lobby-name", "Kim"); await q.click("#mt-join"); await q.waitForSelector("#mt-wait"); await p.click("#mt-tab-leute"); const ja = p.locator("#mt-leute .wait .mt-green"); await ja.waitFor(); const b = await k.bild({ marken: ["#mt-tab-leute", ja], um: ["#mt-side"] }); await k.merke(); await ja.click(); await q.waitForSelector("#mt-bar"); k.zweiter = q; return b; } },
    { t: "Schreib unter [Chat] eine Nachricht. Unten in der Leiste schaltest du Mikrofon und Kamera, zeigst deinen [Bildschirm] oder kannst dich [Melden].",
      tu: async (k) => { const p = k.page; await p.click("#mt-tab-chat"); await k.zweiter.evaluate(() => 0); await p.fill("#mt-chat-in", "Ich zeig dir gleich den Plan."); await p.click("#mt-chat-send"); await k.warte(900); k.pruefe("zwei Personen im Raum", /2/.test(await p.textContent("#mt-count")), await p.textContent("#mt-count")); k.zielbild = await k.bild({ ausschnitt: [0, 0, 1440, 860], form: 1440 / 860 }); return k.bild({ marken: ["#mt-chat-in", "#mt-bar"], ausschnitt: [350, 200, 1090, 660] }); } },
    { t: "Tipp oben auf einen anderen Bereich, zum Beispiel [Leitungsplanung]. Er öffnet sich in einem neuen Tab, die Besprechung läuft weiter. Die grüne Plakette [Besprechung läuft] bringt dich zurück.",
      tu: async (k) => { const p = k.page; const [t] = await Promise.all([k.ctx.waitForEvent("page"), p.locator("a[href*='planung.html']").filter({ visible: true }).first().click()]); await t.waitForLoadState(); const pl = t.getByText("Besprechung läuft").first(); await pl.waitFor(); await t.waitForTimeout(900); return k.bildVon(t, { marken: [pl], ausschnitt: [0, 400, 736, 460] }); } },
    { t: "Tipp dort oben auf [Home]. Links auf der Startseite siehst du, wer dabei ist, und schaltest [Mikro] und [Kamera], ohne zurückzuwechseln.",
      tu: async (k) => { const t = k.ctx.pages().at(-1); await t.click("#area-home"); await t.waitForSelector("#hm-mic"); k.pruefe("zwei Personen links auf der Startseite", (await t.locator(".hm-people li").count()) === 2); await t.waitForTimeout(500); return k.bildVon(t, { marken: ["#hm-mic", "#hm-cam"], ausschnitt: [0, 0, 736, 460] }); } },
  ],
  neu: ["Besprechung und Roadmap auf der Startseite"],
  geschafft: ["Ihr seid zu zweit im Raum und du siehst die Nachricht auf beiden Geräten.", "Die Besprechung läuft weiter, während du in der Leitungsplanung bist."],
  weiter: "Im CAD und in der Leitungsplanung gibt es den grünen Knopf „Gemeinsam“. Damit zeichnet ihr gleichzeitig am selben Teil oder Plan.",
};
export default [runde];
