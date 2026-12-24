/**
 * Schulungsunterlagen neu erstellen:  npm run schulung   (läuft auch am Ende von „npm run uebungen“)
 * Spielt die Schritte in der Kundenansicht durch und schreibt public/schulung/<bereich>.json. Die PDF entsteht daraus erst beim
 * Herunterladen im Browser (src/partner/schulung.ts), mit Logo, Farbe und Kontakt des Lieferanten. Darum liegt jedes Bild in
 * Teilen vor: das Bild ohne Farbe, eine Maske für die Farbe des Lieferanten und eine für Schrift, die auf hellen Farben dunkel wird. Dazu Stellen für Logo und Namen.
 *   npm run schulung -- --nur suche     nur prüfen, nichts schreiben
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "vite";
import { spiele } from "../uebungen/spielen.mjs";
import { startBrowser } from "../uebungen/werkzeug.mjs";
import { BEREICHE } from "./aufgaben.mjs";

const arg = process.argv.slice(2), nur = arg.includes("--nur") ? arg[arg.indexOf("--nur") + 1].split(",") : null;
const LEER = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAMAAAABCAYAAAAb4BS0AAAAC0lEQVR42mNgQAcAABIAAeRVjecAAAAASUVORK5CYII=";

/** Kundenansicht mit dem Beispiel-Lieferanten öffnen, leerer Plan, Logo durchsichtig */
const start = ({ bereich, geraete, preise = false }) => async (k) => {
  await k.page.evaluate(async ([bereich, geraete, preise, leer]) => {
    const { example } = await import("/src/partner/beispiel.ts"), { keepView } = await import("/src/partner/remote.ts"), s = example();
    s.logo = leer; s.rights = { areas: bereich === "heizung" ? ["klima", "heizung"] : ["klima"], features: ["kamera", "d3", "stueckliste", "protokoll", ...(preise ? ["preise"] : [])] };
    if (!geraete) s.articles = s.articles.filter((a) => !a.use.startsWith("g-"));
    sessionStorage.clear(); keepView("beispiel", s);
  }, [bereich, geraete, preise, LEER]);
  await k.page.goto(new URL("planung.html?k=beispiel", k.page.url()).href); await k.page.waitForSelector("#px-list", { state: "attached" });
};
/** aus den zwei Aufnahmen (Farbe schwarz und weiß) Bild und Farbmaske machen */
async function teile(page, b, breite) {
  return { ...b, ...(await page.evaluate(async ([a, b, d, breite]) => {
    const px = async (s) => { const i = new Image(); i.src = `data:image/png;base64,${s}`; await i.decode(); const c = document.createElement("canvas"); c.width = Math.min(breite, i.width); c.height = Math.round((i.height * c.width) / i.width); const g = c.getContext("2d", { willReadFrequently: true }); g.imageSmoothingQuality = "high"; g.drawImage(i, 0, 0, c.width, c.height); return { c, g, d: g.getImageData(0, 0, c.width, c.height) }; };
    const A = await px(a), B = await px(b), D = await px(d), m = B.d.data, q = D.d.data; let n = 0, z = 0;
    for (let i = 0; i < m.length; i += 4) { const v = Math.max(0, m[i] - A.d.data[i], m[i + 1] - A.d.data[i + 1], m[i + 2] - A.d.data[i + 2]); m[i] = m[i + 1] = m[i + 2] = v < 4 ? 0 : v; m[i + 3] = 255; if (v > 40) n++; const u = Math.max(0, A.d.data[i] - q[i], A.d.data[i + 1] - q[i + 1], A.d.data[i + 2] - q[i + 2]); q[i] = q[i + 1] = q[i + 2] = u < 6 ? 0 : u; q[i + 3] = 255; if (u > 60) z++; }
    B.g.putImageData(B.d, 0, 0); D.g.putImageData(D.d, 0, 0); const raus = (c, q) => c.toDataURL("image/jpeg", q).split(",")[1];
    return { jpg: raus(A.c, 0.74), ...(n > 30 ? { maske: raus(B.c, 0.7) } : {}), ...(z > 10 ? { schrift: raus(D.c, 0.7) } : {}) };
  }, [b.jpg.toString("base64"), b.weiss.toString("base64"), b.dunkel.toString("base64"), breite])), weiss: undefined, dunkel: undefined };
}

const vite = await createServer({ server: { port: 0, host: "127.0.0.1" }, logLevel: "error" }); await vite.listen();
const base = vite.resolvedUrls.local[0], browser = await startBrowser();
try {
  const alle = BEREICHE.flatMap((b) => b.lektionen).filter((u) => !nur || nur.includes(u.id)), offen = [...alle], fertig = new Map(), fehler = [];
  const arbeiter = async () => { for (let u; (u = offen.shift()); ) { const t = Date.now(); try { fertig.set(u.id, await spiele(browser, base, { ...u, seite: "lieferanten-angebot.html", start: start(u) })); console.log(`✓ ${u.id} (${Math.round((Date.now() - t) / 1000)} s)`); } catch (e) { fehler.push(u.id); if (e.seite) writeFileSync(join(tmpdir(), `bkb-schulung-${u.id}.png`), e.seite); console.log(`✗ ${e.message.split("\n")[0]}`); } } };
  await Promise.all([arbeiter(), arbeiter(), arbeiter()]);
  if (fehler.length) throw new Error(`Passt nicht mehr zum Programm: ${fehler.join(", ")}. Bild: ${tmpdir()}/bkb-schulung-….png`);
  if (!nur) {
    const page = await browser.newPage(), stand = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date()); mkdirSync("public/schulung", { recursive: true });
    for (const b of BEREICHE) {
      const lektionen = [];
      for (const { id } of b.lektionen) { const u = fertig.get(id), schritte = []; for (const s of u.schritte) schritte.push({ t: s.t, ...(s.breit ? { breit: true } : {}), ...(s.bild ? { bild: await teile(page, s.bild, s.breit ? 1400 : 900) } : {}) }); lektionen.push({ id, wenn: u.wenn, titel: u.titel, ziel: u.ziel, schritte, ...(u.zielbild ? { zielbild: await teile(page, u.zielbild, 1100) } : {}), geschafft: u.geschafft, weiter: u.weiter, ...(u.hinweis ? { hinweis: u.hinweis } : {}) }); }
      const text = JSON.stringify({ stand, titel: b.titel, sub: b.sub, lektionen }) + "\n"; writeFileSync(`public/schulung/${b.id}.json`, text); console.log(`public/schulung/${b.id}.json: ${lektionen.length} Lektionen, ${(text.length / 1e6).toFixed(1)} MB`);
    }
  }
} catch (e) { console.error(`\n${e.message}`); process.exitCode = 1; }
finally { await browser.close(); await vite.close(); }
