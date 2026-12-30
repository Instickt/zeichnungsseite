/**
 * Übungsheft neu erstellen:  npm run uebungen
 * Spielt alle Übungen im echten Programm durch, macht dabei die Bilder und schreibt public/uebungen/bkbcadx-uebungsheft.pdf
 * mit Titelbild (titel.webp) und src/home/uebungen.json (Stand für die Karte auf der Startseite). Passt eine Übung nicht mehr zum Programm, bricht der
 * Lauf ab und nennt Übung und Schritt; die bisherige PDF bleibt dann unverändert.
 *   npm run uebungen -- --nur klima,decke   nur prüfen, keine PDF
 *   npm run uebungen -- --gestaltung        PDF aus den Bildern vom letzten Lauf (nur Aussehen geändert)
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "vite";
import { heft } from "./heft.mjs";
import { spiele } from "./spielen.mjs";
import { startBrowser } from "./werkzeug.mjs";
import zeichnung from "./aufgaben/zeichnung.mjs";
import cad from "./aufgaben/cad.mjs";
import baugruppe from "./aufgaben/baugruppe.mjs";
import planung from "./aufgaben/planung.mjs";
import gebaeude from "./aufgaben/gebaeude.mjs";
import kuehllast from "./aufgaben/kuehllast.mjs";
import mindmap from "./aufgaben/mindmap.mjs";
import besprechung from "./aufgaben/besprechung.mjs";
import { OHNE_UEBUNG } from "./neuheiten.mjs";

const ALLE = [...zeichnung, ...cad, ...baugruppe, ...planung, ...gebaeude, ...kuehllast, ...mindmap, ...besprechung];
const PDF = "public/uebungen/bkbcadx-uebungsheft.pdf", INFO = "src/home/uebungen.json", ZWISCHEN = join(tmpdir(), "bkb-uebungen-stand.json");
const arg = process.argv.slice(2), nur = arg.includes("--nur") ? arg[arg.indexOf("--nur") + 1].split(",") : null;

/** Besprechungs-Server auf dem eigenen Rechner, damit keine echten Räume entstehen */
async function besprechungsServer() {
  const url = process.env.UEBUNG_BESPRECHUNG ?? "http://127.0.0.1:8789";
  const da = () => fetch(url).then(() => true, () => false);
  if (await da()) return () => {};
  const ordner = mkdtempSync(join(tmpdir(), "bkb-besprechung-"));
  cpSync("server/besprechung", ordner, { recursive: true });
  writeFileSync(join(ordner, ".dev.vars"), 'BETREIBER_CODE="nur-zum-testen"\n');
  const p = spawn("npx", ["--yes", "wrangler", "dev", "--port", new URL(url).port], { cwd: ordner, stdio: "ignore", detached: true });
  for (let i = 0; i < 90 && !(await da()); i++) await new Promise((r) => setTimeout(r, 1000));
  if (!(await da())) throw new Error("Besprechungs-Server startet nicht (npx wrangler dev)");
  return () => { try { process.kill(-p.pid); } catch { /* schon beendet */ } rmSync(ordner, { recursive: true, force: true }); };
}

/** Bilder auf Druckgröße verkleinern */
async function klein(page, b, breite) {
  const src = Buffer.isBuffer(b.jpg) ? b.jpg.toString("base64") : b.jpg;
  const jpg = await page.evaluate(async ([src, breite]) => {
    const im = new Image(); im.src = `data:image/jpeg;base64,${src}`; await im.decode();
    const c = document.createElement("canvas"); c.width = Math.min(breite, im.width); c.height = Math.round((im.height * c.width) / im.width);
    const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.68).split(",")[1];
  }, [src, breite]);
  return { ...b, jpg };
}

async function durchspielen(browser, base, liste) {
  const fertig = new Map(), fehler = [], haus = (u) => /gebaeude/.test(u.seite ?? ""); let offen = [];
  const arbeiter = async () => {
    while (offen.length) {
      const i = offen.findIndex((u) => !u.braucht || fertig.has(u.braucht) || !liste.some((x) => x.id === u.braucht));
      if (i < 0) { if (fehler.length) return; await new Promise((r) => setTimeout(r, 300)); continue; }
      const [u] = offen.splice(i, 1), t = Date.now();
      try { fertig.set(u.id, await spiele(browser, base, u)); console.log(`✓ ${u.titel} (${Math.round((Date.now() - t) / 1000)} s)`); }
      catch (e) { fehler.push(e.message.split("\n")[0]); if (e.seite) writeFileSync(join(tmpdir(), `bkb-uebung-${u.id}.png`), e.seite); console.log(`✗ ${e.message.split("\n")[0]}`); }
    }
  };
  // Die Gebäudeplanung braucht den Rechner für sich allein (3D und Foto), sonst warten die anderen zu lange auf ihr Bild
  offen = liste.filter((u) => !haus(u)); await Promise.all([arbeiter(), arbeiter(), arbeiter()]);
  offen = liste.filter(haus); await arbeiter();
  if (fehler.length) throw new Error(`${fehler.length} Übung(en) passen nicht mehr zum Programm. Bild vom Fehler: ${tmpdir()}/bkb-uebung-….png`);
  return liste.map((u) => fertig.get(u.id));
}

/** Seite, auf der jede Übung anfängt */
async function seitenzahlen(pdf, uebungen) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await getDocument({ data: new Uint8Array(pdf) }).promise, seiten = {};
  const glatt = (t) => t.replace(/\s+/g, "");
  for (let i = 3; i <= doc.numPages; i++) {
    const t = glatt((await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str).join(""));
    for (const u of uebungen) if (!seiten[u.id] && t.includes(glatt(u.titel)) && t.includes(glatt(`${u.bereich} öffnen`))) seiten[u.id] = i;
  }
  return { seiten, anzahl: doc.numPages };
}

const vite = await createServer({ server: { port: 0, host: "127.0.0.1", hmr: false, watch: null }, logLevel: "error" });
await vite.listen();
const base = vite.resolvedUrls.local[0];
const browser = await startBrowser();
let stopp = () => {};
try {
  let uebungen;
  if (arg.includes("--gestaltung")) uebungen = JSON.parse(readFileSync(ZWISCHEN, "utf8")).map((u) => ({ ...ALLE.find((a) => a.id === u.id), schritte: u.schritte, zielbild: u.zielbild }));
  else {
    const liste = ALLE.filter((u) => !nur || nur.includes(u.id));
    if (liste.some((u) => u.server)) stopp = await besprechungsServer();
    uebungen = await durchspielen(browser, base, liste);
    const leer = await browser.newPage();
    for (const u of uebungen) { for (const s of u.schritte) if (s.bild) s.bild = await klein(leer, s.bild, s.breit ? 1300 : 860); if (u.zielbild) u.zielbild = await klein(leer, u.zielbild, 1000); }
    await leer.close();
    if (!nur) writeFileSync(ZWISCHEN, JSON.stringify(uebungen));
  }
  if (!nur) {
    const { NEWS } = await vite.ssrLoadModule("/src/home/news.ts");
    const stand = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());
    const page = await browser.newPage();
    const drucken = async (seiten) => { await page.setContent(heft({ uebungen, neuheiten: NEWS.filter((n) => !/Übungsheft/.test(n.title)).slice(0, 6), stand, seiten }), { waitUntil: "load" }); await page.evaluate(() => document.fonts.ready); return page.pdf({ preferCSSPageSize: true, printBackground: true, outline: true, tagged: true }); };
    const { seiten } = await seitenzahlen(await drucken({}), uebungen);
    const pdf = await drucken(seiten), { anzahl } = await seitenzahlen(pdf, uebungen);
    const fehlt = uebungen.filter((u) => !seiten[u.id]); if (fehlt.length) throw new Error(`Keine Seite gefunden: ${fehlt.map((u) => u.id)}`);
    mkdirSync("public/uebungen", { recursive: true });
    // Titelseite klein, für die Karte auf der Startseite
    await page.setViewportSize({ width: 794, height: 1123 });
    const png = (await page.locator(".titel").screenshot()).toString("base64");
    const webp = await page.evaluate(async (src) => { const im = new Image(); im.src = `data:image/png;base64,${src}`; await im.decode(); const c = document.createElement("canvas"); c.width = 360; c.height = Math.round((im.height * 360) / im.width); const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(im, 0, 0, c.width, c.height); return c.toDataURL("image/webp", 0.85).split(",")[1]; }, png);
    writeFileSync("public/uebungen/titel.webp", Buffer.from(webp, "base64"));
    writeFileSync(PDF, pdf);
    writeFileSync(INFO, JSON.stringify({ stand, aufgaben: uebungen.length, seiten: anzahl, mb: Math.round(pdf.length / 1e5) / 10 }) + "\n");
    console.log(`${PDF}: ${uebungen.length} Aufgaben, ${anzahl} Seiten, ${(pdf.length / 1e6).toFixed(1)} MB`);
    const gedeckt = new Set([...ALLE.flatMap((u) => u.neu ?? []), ...OHNE_UEBUNG]);
    const offen = NEWS.filter((n) => n.date >= "2026-12-23" && !gedeckt.has(n.title));
    if (offen.length) console.log(`\nNeu im Programm, aber noch in keiner Übung (Übung ergänzen oder in neuheiten.mjs eintragen):\n${offen.map((n) => `  · ${n.date} ${n.area}: ${n.title}`).join("\n")}`);
  }
} catch (e) { console.error(`\n${e.message}`); process.exitCode = 1; }
finally { await browser.close(); await vite.close(); stopp(); }
// Die Schulungsunterlagen der Lieferanten zeigen dieselben Knöpfe und werden deshalb gleich mit erneuert
if (!nur && !arg.includes("--gestaltung") && !process.exitCode) process.exitCode = spawnSync(process.execPath, ["scripts/schulung/bauen.mjs"], { stdio: "inherit" }).status ?? 1;
