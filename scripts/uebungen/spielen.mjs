// Spielt eine Übung im echten Programm durch und liefert die Bilder dazu.
import { oeffnen } from "./werkzeug.mjs";

/** [Knopf]-Namen aus dem Text: müssen beim Durchspielen wirklich auf dem Bildschirm stehen */
export const namen = (t) => [...t.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);
const glatt = (t) => t.replace(/[\u00ad\s]+/g, "").toLowerCase();

export async function spiele(browser, base, u) {
  const k = await oeffnen(browser, base, u.seite, { vorher: u.vorher });
  await u.start?.(k);
  const zuSehen = (page = k.page) => page.evaluate(() => {
    const teile = [];
    for (const e of document.querySelectorAll("body *")) {
      if (!e.checkVisibility?.()) continue;
      teile.push(e.title, e.getAttribute("aria-label"), e.placeholder, e.tagName === "SELECT" ? [...e.options].map((o) => o.text).join("\n") : "");
    }
    return document.body.innerText + "\n" + teile.filter(Boolean).join("\n");
  });
  const schritte = [], original = k.bild;
  const kk = Object.assign(Object.create(k), { bild: async (o) => { await kk.merke(); return original(o); }, bildVon: async (tab, o) => { await kk.merke(tab); return k.bildVon(tab, o); } });
  try {
    for (const [i, s] of u.schritte.entries()) {
      const wo = `Übung „${u.titel}“, Schritt ${i + 1}`;
      k.nr = i + 1;
      let text = await zuSehen(), bild;
      kk.merke = async (tab) => { text += "\n" + (await zuSehen(tab)); };
      try { if (s.tu) bild = await s.tu(kk); } catch (e) { e.message = `${wo}: ${e.message}`; e.seite = await k.page.screenshot().catch(() => null); throw e; }
      text = glatt(text + "\n" + (await zuSehen()));
      for (const n of namen(s.t)) if (!text.includes(glatt(n.replace("{kurz}", "Musterklima")))) throw new Error(`${wo}: „${n}“ steht nirgends im Programm. Heißt der Knopf jetzt anders?`);
      schritte.push({ t: s.t, tipp: s.tipp, bild, breit: s.breit });
    }
    if (k.fehler.length) throw new Error(`Übung „${u.titel}“: Fehler im Programm: ${k.fehler.join(" | ")}`);
    return { ...u, schritte, zielbild: kk.zielbild };
  } finally { await k.ctx.close(); }
}
