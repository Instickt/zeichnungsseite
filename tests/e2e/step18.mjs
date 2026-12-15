// Browser-Prüfung Schritt 18: Export der Planung (PDF und Bild) mit dem Firmenlogo des Anwenders, ohne Wasserzeichen
import { launch, reporter, setBrand, URL } from "./helpers.mjs";
import { mkdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
mkdirSync("test-results/plan", { recursive: true });
const browser = await launch();
const R = reporter();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
await setBrand(ctx);
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const requests = [];
page.on("request", (r) => requests.push(r.url()));
await page.goto(new globalThis.URL("planung.html", URL).href);
await page.waitForSelector("#pl-panel section");
await page.evaluate(() => indexedDB.deleteDatabase("zeichnungsseite-planung"));
await page.reload();
await page.waitForSelector("#pl-panel section");

// Bestand: Plan mit Maßstab (leeres Blatt in mm), 20 m × 10 m Inhalt
await page.evaluate(() => {
  window.__plan.editor.commit("Testbestand", (p) => {
    p.meta.name = "Halle Süd"; p.meta.object = "Musterweg 2"; p.meta.revision = "C"; p.meta.author = "M. B.";
    const pg = p.pages[0];
    pg.elements.push(
      { id: "r1", type: "pipe", points: [{ x: 0, y: 0 }, { x: 20000, y: 0 }], kind: "kaelte-saug", label: "", color: "#1565c0", diameter: null, dimension: "Cu 12×1", material: "", insulation: "", flow: "forward", heights: { start: null, end: null, vertical: null, reference: "" }, deviceId: null, endDeviceId: null },
      { id: "k1", type: "duct", points: [{ x: 0, y: 5000 }, { x: 15000, y: 5000 }, { x: 15000, y: 10000 }], medium: "zuluft", label: "", color: "#1e88e5", shape: "rect", width: 600, height: 400, diameter: null, basis: "inner", material: "", insulation: "", flow: "forward", heights: { start: null, end: null, vertical: null, reference: "" } },
      { id: "g1", type: "device", at: { x: 20000, y: 0 }, rotation: 0, kind: "aussengeraet", label: "AG 1", model: "", width: 900, depth: 400, mountHeight: null, mountReference: "", color: "#37474f", note: "" },
      { id: "h1", type: "note", tip: { x: 10000, y: 5000 }, at: { x: 12000, y: 8000 }, text: "Durchbruch prüfen", color: "#c62828" },
    );
  });
});
await page.waitForFunction(() => window.__plan);
await page.click("#pl-export-open");
await page.waitForSelector("#pl-export[open] #pl-exp-canvas");
R.check("Exportdialog mit Vorschau", await page.isVisible("#pl-exp-canvas"));
R.check("Exportdialog: Kasten „Dein Logo im Plan“ zeigt das Logo", await page.isVisible("#pl-exp-brand img") && (await page.textContent("#pl-exp-logo")).includes("Logo ändern"));
await page.screenshot({ path: "test-results/plan/export-dialog-logo.png" });
R.check("Eingepasst: Maßstab genannt, als kein Normmaßstab gekennzeichnet", (await page.textContent("#pl-exp-info")).includes("eingepasst"));

// 1:100 auf A4 passt nicht (20 m = 200 mm, A4 quer Planbereich 267 × 140 mm -> 100 m hoch? 10 m = 100 mm passt) -> 1:50 passt nicht
await page.selectOption("#pl-exp-format", "A4");
await page.selectOption("#pl-exp-scale", "50");
await page.waitForFunction(() => document.querySelector("#pl-exp-info").textContent.includes("1:50"));
R.check("1:50 auf A4: Warnung, dass der Inhalt nicht passt", (await page.textContent("#pl-exp-info")).includes("passt im Maßstab 1:50 nicht"));
await page.selectOption("#pl-exp-scale", "100");
await page.waitForFunction(() => document.querySelector("#pl-exp-info").textContent.includes("1:100"));
R.check("1:100 auf A4 quer passt ohne Warnung", !(await page.textContent("#pl-exp-info")).includes("passt"));
await page.check("#pl-exp-bom");

const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#pl-exp-pdf")]);
await dl.saveAs("test-results/plan/plan.pdf");
R.check("PDF-Dateiname", /^Halle_Sued_Hallenplan_1_Stand-C_\d{4}-\d{2}-\d{2}\.pdf$/.test(dl.suggestedFilename()), dl.suggestedFilename());
const info = execFileSync("python3", ["-I", "-c", `
import sys, pypdf
r = pypdf.PdfReader(sys.argv[1])
out = []
for pg in r.pages:
    gs = pg["/Resources"].get("/ExtGState", {})
    import re
    data = pg.get_contents().get_data().decode("latin-1")
    draws = len(re.findall(r"/I\\d+\\s+Do", data))
    out.append("%dx%d:%d:%s" % (round(float(pg.mediabox.width)/72*25.4), round(float(pg.mediabox.height)/72*25.4), draws, ",".join(str(round(float(v.get_object().get("/ca", -1)),2)) for v in gs.values())))
print(len(r.pages), " ".join(out))
print(r.pages[1].extract_text()[:400].replace("\\n"," | "))
`, "test-results/plan/plan.pdf"]).toString().trim().split("\n");
const [count, ...pagesInfo] = info[0].split(" ");
R.check("PDF: A4 quer, Planbild (mit Logo im Bild) auf Seite 1, keine Transparenz/kein Wasserzeichen (pypdf)", pagesInfo[0] === "297x210:1:", info[0]);
R.check("PDF: Stückliste als weitere Seite mit Firmenlogo oben rechts", Number(count) >= 2 && pagesInfo.slice(1).every((s) => /^297x210:1:$/.test(s)), info[0]);
R.check("Stücklistenseite enthält Positionen, keine Preise", info[1].includes("Kältemittel Saugleitung") && info[1].includes("ohne Preise") && !/€/.test(info[1]), info[1]);
execFileSync("pdftoppm", ["-png", "-r", "110", "-f", "1", "-l", "1", "-singlefile", "test-results/plan/plan.pdf", "test-results/plan/plan-seite1"]);
execFileSync("pdftoppm", ["-png", "-r", "60", "-f", "2", "-l", "2", "-singlefile", "test-results/plan/plan.pdf", "test-results/plan/plan-seite2"]);

// PNG
await page.selectOption("#pl-exp-format", "A3");
await page.selectOption("#pl-exp-scale", "fit");
const [dl2] = await Promise.all([page.waitForEvent("download"), page.click("#pl-exp-png")]);
await dl2.saveAs("test-results/plan/plan.png");
const png = readFileSync("test-results/plan/plan.png");
const w = png.readUInt32BE(16), h = png.readUInt32BE(20);
R.check("PNG: A3 quer bei 200 dpi", png.slice(1, 4).toString() === "PNG" && Math.abs(w - 3307) <= 2 && Math.abs(h - 2339) <= 2, `${w}×${h}`);
R.check("Erfolgsmeldung ohne Wasserzeichen-Hinweis", (await page.textContent("#toast")).includes("gespeichert") && !(await page.textContent("#toast")).includes("Wasserzeichen"));
// Logo im Bild: links neben dem Schriftfeld (rotes Zeichen des Test-Logos)
const red = execFileSync("python3", ["-I", "-c", `
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert("RGB"); w, h = im.size
box = im.crop((0, int(h*0.8), int(w*0.5), h)).resize((400, 100))
print(sum(1 for p in box.getdata() if p[0] > 180 and p[1] < 90 and p[2] < 90))
`, "test-results/plan/plan.png"]).toString().trim();
R.check("PNG: Firmenlogo unten links neben dem Schriftfeld", Number(red) > 50, red);

// Datenschutz
const base = new globalThis.URL(URL);
const foreign = requests.filter((u) => !u.startsWith("data:") && !u.startsWith("blob:") && new globalThis.URL(u).host !== base.host);
R.check("Export ohne Anfragen an fremde Server", foreign.length === 0, foreign.join(", "));
await page.screenshot({ path: "test-results/plan/export-dialog.png" });

// Blatt ohne Maßstab (Foto)
await page.click("#pl-exp-close");
await page.click("#pl-add-page");
await page.setInputFiles("#pl-file-bg", "tests/e2e/assets/hallenplan.png");
await page.waitForFunction(() => window.__plan.editor.page.background !== null);
await page.click("#pl-export-open");
await page.waitForSelector("#pl-export[open] #pl-exp-canvas");
R.check("Ohne Maßstab: nur Einpassen, als „ohne Maßstab“ gekennzeichnet", (await page.locator("#pl-exp-scale option").count()) === 1 && (await page.textContent("#pl-exp-info")).includes("ohne Maßstab"));

// Ohne hinterlegtes Logo: Export geht, Datei ohne jedes Kennzeichen
const ctx3 = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
const p3 = await ctx3.newPage();
p3.on("pageerror", (e) => errors.push(e.message));
await p3.goto(new globalThis.URL("planung.html", URL).href);
await p3.waitForSelector("#pl-panel section");
await p3.click("#pl-export-open");
await p3.waitForSelector("#pl-export[open]");
const [dl3] = await Promise.all([p3.waitForEvent("download"), p3.click("#pl-exp-pdf")]);
await dl3.saveAs("test-results/plan/ohne-logo.pdf");
const raw3 = readFileSync("test-results/plan/ohne-logo.pdf", "latin1");
R.check("Ohne Logo: Export möglich, kein Wasserzeichen, keine Transparenz", (raw3.match(/\/I\d+\s+Do/g) ?? []).length === 1 && !/\/ca\s+0\./.test(raw3) && !raw3.includes("Zeichnungsseite"));

R.check("Keine JavaScript-Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(R.finish());
