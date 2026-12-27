// Prüft „Zuletzt geöffnet“ mit allen Projektarten: node test-liste.mjs [Pfad zum installierten Programm]
// SHOT_DIR: Bilder ablegen; unter Windows zusätzlich vom ganzen Bildschirm (Startsymbol, Fenster).
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron } from "playwright-core";
import { programWindow } from "./test-fenster.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const program = process.argv[2], shots = process.env.SHOT_DIR ?? "";
const ONLINE = "https://instickt.github.io/zeichnungsseite/";
let failed = 0;
const check = (name, ok, detail = "") => { if (!ok) failed++; console.log(`${ok ? "OK  " : "FEHL"} ${name}${detail ? ` – ${detail}` : ""}`); };
const until = async (fn, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn().catch(() => false)) return true; await new Promise((x) => setTimeout(x, 100)); } return false; };
const shot = async (p, name) => { if (shots) await p.screenshot({ path: join(shots, `${name}.png`) }); };
const screen = (name) => {
  if (!shots || process.platform !== "win32") return;
  const file = join(shots, `${name}.png`).replaceAll("'", "''");
  execFileSync("powershell", ["-NoProfile", "-Command", `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object System.Drawing.Bitmap $b.Width,$b.Height; [System.Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$b.Size); $i.Save('${file}')`]);
};
process.on("uncaughtException", async (e) => {
  console.log(`FEHL Abbruch auf ${page?.url()}: ${e.message}`);
  console.log(await Promise.race([page.evaluate(() => `${document.readyState}, ${document.querySelectorAll("*").length} Elemente, Fehler: ${document.querySelector("#app-error")?.textContent ?? "keine"}`).catch((x) => x.message), new Promise((r) => setTimeout(() => r("Seite antwortet nicht"), 5000))]));
  screen("abbruch");
  process.exit(1);
});
const data = mkdtempSync(join(tmpdir(), "bkbliste-"));
const start = () => _electron.launch({
  executablePath: program ?? createRequire(import.meta.url)("electron"),
  args: [...(program ? [] : [here]), `--user-data-dir=${data}`, "--no-proxy-server", "--host-resolver-rules=MAP *.workers.dev:443 127.0.0.1:1, MAP instickt.github.io:443 127.0.0.1:1", ...(process.platform === "linux" ? ["--no-sandbox"] : []), "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
screen("1-desktop");
let app = await start(), page = await programWindow(app);
const errors = [];
page.setDefaultTimeout(30_000);
page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
await page.waitForSelector("#recent:not([hidden])");
await page.waitForTimeout(800);
check("Erster Start: Hinweis statt Liste", await page.isVisible(".recent-empty"));
screen("2-erster-start"); await shot(page, "erster-start");

/** Bereich laden; braucht er auf dem Prüfrechner auffällig lange, steht die Zeit im Protokoll */
const go = async (f) => {
  const t = Date.now();
  await page.goto(`${ONLINE}${f}.html`); const loaded = Date.now() - t;
  await page.evaluate(() => new Promise((r) => setTimeout(r, 0))); const answers = Date.now() - t;
  console.log(`     ${f}: geladen nach ${loaded} ms, bedienbar nach ${answers} ms`);
  await page.waitForTimeout(1500);
};
const settle = async () => { await page.mouse.move(400, 500); await page.keyboard.press("Shift"); await page.waitForTimeout(2600); };

await go("kuehllast");
await page.evaluate(() => { for (let d = document.querySelector("#kl-roomName")?.closest("details"); d; d = d.parentElement?.closest("details")) d.open = true; });
await page.fill("#kl-roomName", "Büro 2.14", { timeout: 4000 });
await settle();
await go("struktur");
await page.locator("#sm-new-dialog button[data-template]").nth(1).click();
await settle();
await go("planung");
await page.evaluate(() => {
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  const pipe = (id, kind, color, points) => ({ id, type: "pipe", points, kind, label: "", color, diameter: null, dimension: "", material: "", insulation: "", flow: "none", heights: { start: null, end: null, vertical: null, reference: "" } });
  const device = (id, kind, label, x, y) => ({ id, type: "device", at: { x, y }, rotation: 0, kind, label, model: "", width: null, depth: null, mountHeight: null, mountReference: "", color: "#4a90d9", note: "" });
  window.__plan.editor.commit("Beispiel", (q) => { q.meta.name = "Klima Büro Erdgeschoss"; q.pages[0].elements.push(
    pipe("a", "kaelte-saug", "#1565c0", [{ x: 1000, y: 1000 }, { x: 7000, y: 1000 }, { x: 7000, y: 4000 }]), pipe("b", "kaelte-fluessig", "#c62828", [{ x: 1000, y: 1300 }, { x: 6700, y: 1300 }, { x: 6700, y: 4000 }]),
    device("c", "aussengeraet", "Außengerät", 600, 1150), device("d", "wandgeraet", "Wandgerät", 6850, 4400)); });
  window.__plan.fitAll();
});
await settle();
await go("baugruppe");
await page.click("#asm-demo");
await page.waitForTimeout(3500); await settle();
await go("zeichnen");
await page.setInputFiles("#file-open", join(here, "..", "tests", "e2e", "fixtures3d", "welle.zeichnung.json"));
await settle();
const rect = (id, x, y, w, h) => ({ id, kind: "rect", x: `${x}`, y: `${y}`, w: `${w}`, h: `${h}`, r: "0", d: "" });
const circle = (id, x, y, d) => ({ id, kind: "circle", x: `${x}`, y: `${y}`, w: "", h: "", r: "0", d: `${d}` });
const hole = (i, x, y, d) => ({ id: `h${i}`, type: "hole", name: `Bohrung ${i}`, face: "top", x: `${x}`, y: `${y}`, diameter: `${d}`, depthType: "through", depth: "", counterbore: null, thread: "" });
const parts = {
  "Halteplatte Außengerät": [rect("s", 75, 50, 150, 100), "15", [hole(1, 20, 20, 12), hole(2, 130, 20, 12), hole(3, 20, 80, 12), hole(4, 130, 80, 12), hole(5, 75, 50, 40)]],
  "Flansch DN 50": [circle("s", 80, 80, 160), "20", [hole(1, 80, 80, 60), hole(2, 25, 80, 18), hole(3, 135, 80, 18), hole(4, 80, 25, 18), hole(5, 80, 135, 18)]],
};
for (const [title, [shape, height, holes]] of Object.entries(parts)) {
  await go("zeichnen");
  await page.click("#btn-new"); await page.waitForTimeout(200); if (await page.isVisible("#btn-new-yes")) await page.click("#btn-new-yes"); await page.waitForTimeout(700);
  await page.evaluate(([title, shape, height, holes]) => window.__app.editor.commit("Beispiel", (p) => { p.meta.title = title; p.model3d = { source: { spec: { kind: "solid" }, warnings: [], missing: [], thickness: null, at: "2026-12-22" }, features: [{ id: "b", type: "base", name: "Grundkörper", mode: "sketch", direction: "up", angle: "360", shapes: [shape], height }, ...holes], parameters: [], material: { name: "", density: null } }; }), [title, shape, height, holes]);
  await page.click("#area-3d"); await page.waitForTimeout(1500); await page.evaluate(() => window.__app.ws3d.idle());
  await page.click("[data-view3d=iso]"); await page.waitForTimeout(3500);
  await settle();
}

// neu starten: So sieht das Programm am nächsten Tag aus
await app.close();
app = await start(); page = await programWindow(app);
page.setDefaultTimeout(30_000);
page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
await page.waitForSelector(".recent-card"); await page.waitForTimeout(1200);
const list = await page.$$eval(".recent-card", (cs) => cs.map((c) => ({ kind: c.querySelector(".recent-kind").textContent, name: c.querySelector("b").textContent, image: !!c.querySelector("img") })));
console.log(list.map((c) => `     ${c.kind}: ${c.name}`).join("\n"));
check("Nach dem Neustart: sieben Projekte aus allen Bereichen mit Bild", list.length === 7 && list.every((c) => c.image) && new Set(list.map((c) => c.kind)).size === 6);
screen("3-start-mit-projekten"); await shot(page, "start-mit-projekten");
check("Alle sieben sind zu sehen", await page.locator(".recent-card:visible").count() === 7);
screen("4-alle-projekte"); await shot(page, "alle-projekte");
check("Ohne Auswahl ist „Öffnen“ ausgegraut", await page.isDisabled("#recent-start"));
await page.locator(".recent-card", { hasText: "Halteplatte" }).locator(".recent-open").click(); await page.waitForSelector("#recent-info dl");
const angaben = await page.innerText("#recent-info");
check("Anklicken wählt aus und zeigt Laufwerk, Ordner und Bearbeitung", page.url().endsWith("index.html") && await page.isEnabled("#recent-start") && await page.locator(".recent-card.chosen").count() === 1 && ["Halteplatte Außengerät", "Zuletzt bearbeitet", "Laufwerk", "Ordner"].every((t) => angaben.includes(t)), angaben.replace(/\s+/g, " "));
check("Kasten „Letztes Update“ auf der Startseite", /Letztes Update/.test(await page.innerText("#home-update")));
await shot(page, "auswahl");
await page.click("#recent-start"); await page.waitForURL(/zeichnen\.html/);
check("Knopf „Öffnen“ öffnet das ausgewählte Projekt", true);
await page.goto(`${ONLINE}index.html`); await page.waitForSelector(".recent-card");
await page.fill(".recent-search", "klima büro");
check("Namen mit Umlauten, wie im Projekt", list.some((c) => c.name === "Halteplatte Außengerät") && list.some((c) => c.name === "Büro 2.14"));
check("Suche", await page.locator(".recent-card:visible").count() === 1);

const content = {
  "Kühllast": () => window.__kl?.input.roomName === "Büro 2.14",
  "Mindmap": () => window.__sm?.doc.root.children.length > 0,
  "Leitungsplanung": () => window.__plan?.editor.page.elements.length === 4,
  "Baugruppe": () => window.__asm?.doc.parts.length > 0,
  "2D-Zeichnung": () => window.__app?.editor.project.part === "shaft",
  "3D-CAD": () => !!window.__app?.ws3d?.last?.props,
};
// Reihenfolge so, dass jeder Bereich vorher etwas anderes offen hatte oder leer war
// Der Prüfrechner hat keine Grafikkarte: Nach der Baugruppe rechnet er bis zu 33 Sekunden an der 3D-Ansicht nach, erst dann antwortet die Startseite
page.setDefaultTimeout(120_000);
for (const kind of ["2D-Zeichnung", "3D-CAD", "Leitungsplanung", "Baugruppe", "Mindmap", "Kühllast"]) {
  const t = Date.now();
  await page.goto(`${ONLINE}index.html`); await page.waitForSelector(".recent-card");
  await page.locator(".recent-card", { hasText: kind }).last().locator(".recent-open").dblclick();
  if (Date.now() - t > 5000) console.log(`     Startseite vor ${kind}: bedienbar nach ${Date.now() - t} ms`);
  await page.waitForTimeout(700);
  check(`${kind} öffnet aus der Liste`, await until(() => page.evaluate(content[kind])));
  await page.waitForTimeout(900);
  if (kind === "3D-CAD") { screen("5-projekt-geoeffnet"); await shot(page, "projekt-geoeffnet"); }
}
await page.goto(`${ONLINE}index.html`); await page.waitForSelector(".recent-card");
check("weiterhin sieben Einträge", await page.locator(".recent-card").count() === 7, String(await page.locator(".recent-card").count()));
await app.close();
check("keine Fehler auf den Seiten", errors.length === 0, errors.join(" | "));
console.log(failed ? `\n${failed} Prüfung(en) mit Fehlern.` : "\nAlle Prüfungen bestanden.");
process.exit(failed ? 1 : 0);
