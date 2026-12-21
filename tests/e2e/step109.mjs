// Schritt 109: Leitungsplan gemeinsam bearbeiten (Live-Raum) – mit echtem Raum-Server.
// Vorher: cd server/live && npx wrangler dev --port 8787   und App mit VITE_LIVE_URL=http://localhost:8787 bauen.
// Prüft: Raum mit Grundriss, Handy + PC gleichzeitig, Grundriss kommt an, nur ansehen, eigenes Rückgängig,
// Eingabe wird nicht unterbrochen, ohne Verbindung → gelbe Vorschau, Datei einbringen mit Abstimmung,
// Chat, Verlassen (eigener Plan unberührt), Räume-Liste bereichsübergreifend, „In meine übernehmen“, Herunterladen.
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { BASE, reporter } from "./helpers.mjs";

const SHOT = process.env.SHOT_DIR ?? "";
const PAGE = new URL("planung.html", BASE).href;
const r = reporter();
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const DESK = { viewport: { width: 1400, height: 860 }, acceptDownloads: true };
const PHONE = { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true };
const errors = [];
process.on("uncaughtException", (e) => { r.check("Ablauf ohne Abbruch", false, String(e.message).split("\n").slice(0, 3).join(" ") + " " + (String(e.stack).match(/step109.mjs:\d+/)?.[0] ?? "")); process.exit(r.finish()); });
async function person(opts, name, url) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript((n) => { if (!localStorage.getItem("bkbcadx.live.name")) localStorage.setItem("bkbcadx.live.name", n); }, name);
  const page = await ctx.newPage(); page.setDefaultTimeout(9000);
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("dialog", (d) => d.accept());
  await page.goto(url);
  await page.waitForFunction(() => window.__plan?.live);
  return { ctx, page };
}
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((x) => setTimeout(x, 100)); } return false; };
const shot = async (p, name) => { if (SHOT) await p.screenshot({ path: `${SHOT}/${name}.png` }); };
const labels = (p) => p.evaluate(() => window.__plan.editor.project.pages.flatMap((g) => g.elements).map((e) => e.label ?? e.type).sort().join(","));
const has = (p, l) => until(async () => (await labels(p)).split(",").includes(l));
/** Bauteil wie im Programm als ein Schritt anlegen */
const addPipe = (p, label, y) => p.evaluate(([label, y]) => { const e = window.__plan.editor; e.commit("Rohr", (pr) => { const pg = pr.pages.find((x) => x.id === pr.activePageId); pg.elements.push({ ...structuredClone(window.__tpl ?? pg.elements.find((x) => x.type === "pipe")), id: `t-${label}`, label, points: [{ x: 1000, y }, { x: 6000, y }] }); }); }, [label, y]);
const bgOk = (p) => p.evaluate(() => { const e = window.__plan.editor, b = e.page.background; return !!b && (e.assets[b.assetId]?.length ?? 0) > 1000; });

// großes, verrauschtes Beispielbild → mehrere Teile beim Übertragen
const example = (label, withBg) => ({ format: "zeichnungsseite-planung", version: 1, assets: withBg ? { "bild-a": withBg } : {}, project: { format: "zeichnungsseite-planung", version: 1, meta: { name: label, object: "", date: "2026-12-21", revision: "A", author: "", note: "" }, unit: "m", activePageId: `p-${label}`, revisions: [], bom: { manual: [], overrides: {} }, assembly: { steps: [], notes: "" },
  pages: [{ id: `p-${label}`, kind: "plan", name: `Blatt ${label}`, calibration: { mmPerPx: 10, method: "known-length", note: "Test" }, background: withBg ? { assetId: "bild-a", name: "halle.png", source: "image", widthPx: 1000, heightPx: 700, locked: true, opacity: 1, x: 0, y: 7000 } : null,
    elements: [{ id: `${label}-1`, type: "pipe", points: [{ x: 1000, y: 1000 }, { x: 6000, y: 1000 }], kind: "kaelte-saug", label: `${label}-Rohr`, color: "#1565c0", flow: "none" }, { id: `${label}-2`, type: "device", at: { x: 7000, y: 1000 }, rotation: 0, kind: "wandgeraet", label: `${label}-Gerät` }] }] } });
const open = (p, json, name = "test.planung.json") => p.setInputFiles("#pl-file-open", { name, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(json)) });

// ---------- Raum anlegen ----------
const A = await person(DESK, "Marcel", PAGE);
const image = await A.page.evaluate(() => { const c = document.createElement("canvas"); c.width = 1000; c.height = 700; const x = c.getContext("2d"), d = x.createImageData(1000, 700); for (let i = 0; i < d.data.length; i += 4) { const v = 225 + Math.random() * 30; d.data[i] = v; d.data[i + 1] = v; d.data[i + 2] = v + Math.random() * 5; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); x.strokeStyle = "#333"; x.lineWidth = 8; x.strokeRect(40, 40, 920, 620); x.strokeRect(40, 40, 400, 300); return c.toDataURL("image/png"); });
await open(A.page, example("Halle", image)); await has(A.page, "Halle-Rohr");
r.check("PC: Knopf „Gemeinsam“ sichtbar", await A.page.isVisible("#pl-live"));
await A.page.click("#pl-live");
r.check("Fenster nennt den Leitungsplan, nirgends „Mindmap“", /Leitungsplan/.test(await A.page.textContent("#live-dlg")) && !/Mindmap/.test(await A.page.textContent("#live-dlg")));
await A.page.click("#live-create"); await A.page.waitForSelector("#live-link-edit");
const editLink = await A.page.inputValue("#live-link-edit"), viewLink = await A.page.inputValue("#live-link-view");
r.check("Links führen auf den Leitungsplan", /planung\.html#live=/.test(editLink) && /planung\.html#live=/.test(viewLink));
await A.page.click("#live-dlg button[value=cancel]");
r.check("Hilfe rechts zeigt „Gemeinsam“ mit bewegtem Bild", (await A.page.getAttribute("#pl-cmdhelp", "data-cmd")) === "live" && await A.page.isVisible("#pl-cmdhelp svg"));

// ---------- Handy und Zuschauer ----------
const B = await person(PHONE, "Kollege", editLink.replace(".html#", ".html?mobil#"));
await B.page.waitForSelector("#live-join[open]"); await shot(B.page, "plan-handy-einladung"); await B.page.tap("#live-join-go");
r.check("Handy sieht den Plan", await has(B.page, "Halle-Rohr"));
r.check("Handy bekommt den Grundriss", await until(() => bgOk(B.page), 20000));
r.check("Grundriss ist unverändert angekommen", await B.page.evaluate((i) => window.__plan.editor.assets["bild-a"] === i, image));
r.check("Grundriss wird am Handy gezeichnet", await until(() => B.page.evaluate(() => (document.querySelector(".layer-background image")?.getAttribute("href") ?? "").length > 1000)));
const C = await person(DESK, "Kunde", viewLink);
await C.page.click("#live-join-go"); await has(C.page, "Halle-Rohr");
r.check("Zuschauer bekommt den Grundriss", await until(() => bgOk(C.page), 20000));
r.check("3 von 3 im Raum", await until(async () => (await A.page.textContent("#live-count")) === "3 von 3"));

// ---------- gleichzeitig ----------
await Promise.all([addPipe(A.page, "von-A", 2000), addPipe(B.page, "von-B", 3000)]);
r.check("Beide Änderungen landen bei allen", (await Promise.all([A, B, C].flatMap((x) => [has(x.page, "von-A"), has(x.page, "von-B")]))).every(Boolean));
r.check("alle haben denselben Stand", new Set(await Promise.all([A, B, C].map((x) => labels(x.page)))).size === 1);
await shot(A.page, "plan-raum-pc"); await shot(B.page, "plan-raum-handy");
await A.page.click("#pl-undo");
r.check("Rückgängig nimmt nur den eigenen Schritt zurück", await until(async () => { const l = await labels(B.page); return !l.includes("von-A") && l.includes("von-B"); }) && (await labels(A.page)).includes("von-B"));
await A.page.click("#pl-redo"); r.check("Wiederholen bringt ihn zurück", await has(B.page, "von-A"));

// echtes Zeichnen/Verschieben mit der Maus
const pos = (p, x, y) => p.evaluate(([x, y]) => { const c = window.__plan.canvas, b = c.svg.getBoundingClientRect(), q = c.viewport.toScreen({ x, y }); return { x: b.left + q.x, y: b.top + q.y }; }, [x, y]);
const y0 = (p) => p.evaluate(() => window.__plan.editor.page.elements.find((e) => e.label === "Halle-Gerät").at.y);
const drag = async (p) => { const a = await pos(p, 7000, 1000), b = await pos(p, 7000, 4000); await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(b.x, b.y, { steps: 6 }); await p.mouse.up(); };
await drag(C.page); await C.page.waitForTimeout(500);
r.check("Zuschauer kann nichts verschieben", (await y0(C.page)) === 1000 && (await y0(A.page)) === 1000);
await C.page.keyboard.press("r");
r.check("Zuschauer bekommt kein Zeichenwerkzeug", (await C.page.evaluate(() => window.__plan.tool)) === "select");
await addPipe(C.page, "verboten", 100); await C.page.waitForTimeout(400);
r.check("Zuschauer: Änderung wird verworfen und nicht verschickt", !(await labels(C.page)).includes("verboten") && !(await labels(A.page)).includes("verboten"));
await drag(A.page);
r.check("PC verschiebt das Gerät mit der Maus, Handy sieht es", (await y0(A.page)) > 2500 && await until(async () => (await y0(B.page)) === (await y0(A.page))));

// Eingabe nicht unterbrechen
await A.page.evaluate(() => window.__plan.editor.select(null));
await A.page.fill("#pl-page-name", "Halle Nord"); await A.page.focus("#pl-page-name");
await addPipe(B.page, "stoert", 3500); await has(A.page, "stoert");
r.check("angefangene Eingabe bleibt stehen, wenn andere etwas ändern", (await A.page.inputValue("#pl-page-name")) === "Halle Nord");
await A.page.press("#pl-page-name", "Enter"); await A.page.evaluate(() => document.activeElement.blur());
r.check("und wird danach übernommen", await until(() => B.page.evaluate(() => window.__plan.editor.page.name === "Halle Nord")));

// Rechte einzeln ändern (Besitzer)
await A.page.click("#pl-people [data-person]:has-text(\"Kollege\")"); await A.page.click(".live-pctl [data-perm=edit]");
r.check("Besitzer sperrt Bearbeiten für eine Person", await until(() => B.page.evaluate(() => window.__plan.live.readOnly)));
await A.page.click(".live-pctl [data-perm=edit]");
r.check("und erlaubt es wieder", await until(() => B.page.evaluate(() => !window.__plan.live.readOnly)));

// Chat
await A.page.click("#live-chat-btn"); await A.page.fill("#live-chat-in", "Passt der Abstand?"); await A.page.click("#live-chat-send");
r.check("Chat kommt am Handy an", await until(async () => /Passt der Abstand/.test(await B.page.textContent("#live-chat-list"))));
await A.page.click(".live-chat-x");

// ---------- ohne Verbindung ----------
const cut = (x, on) => x.page.evaluate((on) => { const c = window.__plan.live.session.client; if (on) { window.__c = c.connect; c.connect = () => {}; c.ws.close(); } else { c.connect = window.__c; c.connect(); } }, on);
// länger als eine Minute weg: erst dann wird gefragt (kurze Aussetzer: Schritt 112)
const longAgo = (x) => x.page.evaluate(() => { window.__plan.live.session.offlineAt -= 120000; });
await cut(B, true); await until(() => B.page.evaluate(() => !window.__plan.live.session.online));
await addPipe(B.page, "offline", 4500); await B.page.waitForTimeout(400); await longAgo(B); await cut(B, false);
r.check("nach Funkloch: gelbe Vorschau mit Anzahl", await until(() => B.page.isVisible("#live-preview")) && /1 Teil \(gelb\)/.test(await B.page.textContent("#live-preview-text")));
r.check("nur das neue Teil ist gelb", (await B.page.$$eval("[data-fresh]", (l) => l.map((x) => x.dataset.fresh).join())) === "t-offline");
await shot(B.page, "plan-handy-vorschau");
r.check("die anderen sehen es noch nicht", !(await labels(A.page)).includes("offline"));
await B.page.tap("#live-preview-ok");
r.check("Übernehmen: jetzt sehen es alle", await has(A.page, "offline") && (await B.page.$$("[data-fresh]")).length === 0);
await cut(B, true); await until(() => B.page.evaluate(() => !window.__plan.live.session.online)); await addPipe(B.page, "weg", 4800); await B.page.waitForTimeout(400); await longAgo(B); await cut(B, false);
await until(() => B.page.isVisible("#live-preview")); await B.page.tap("#live-preview-drop");
r.check("Verwerfen: Stand des Raums bleibt", await until(async () => !(await labels(B.page)).includes("weg")) && !(await labels(A.page)).includes("weg"));

// ---------- Datei einbringen ----------
await A.page.waitForTimeout(300);
const small = await A.page.evaluate(() => { const c = document.createElement("canvas"); c.width = 300; c.height = 200; const x = c.getContext("2d"); for (let i = 0; i < 900; i++) { x.fillStyle = `hsl(${Math.random() * 360} 50% 80%)`; x.fillRect(Math.random() * 300, Math.random() * 200, 9, 9); } return c.toDataURL("image/png"); });
const file = example("Datei", small); file.assets = { "bild-b": small }; file.project.pages[0].background.assetId = "bild-b";
await open(A.page, file, "Anbau.planung.json");
r.check("Handy wird gefragt", await until(() => B.page.isVisible("#live-vote-look")));
await B.page.tap("#live-vote-look");
r.check("Vorschau: neues Blatt mit gelben Teilen", await until(async () => (await B.page.$$("[data-fresh]")).length === 2) && await until(() => bgOk(B.page)));
await shot(B.page, "plan-handy-abstimmung");
await B.page.tap("#live-vote-yes");
r.check("Zustimmung: Datei ist bei allen drin", (await Promise.all([A, B, C].map((x) => has(x.page, "Datei-Rohr")))).every(Boolean));
r.check("Grundriss der Datei auch", await until(() => C.page.evaluate(() => (window.__plan.editor.assets["bild-b"]?.length ?? 0) > 1000)));
await open(A.page, example("Nein"), "Nein.planung.json"); await until(() => B.page.isVisible("#live-vote-cancel")); await B.page.tap("#live-vote-cancel");
r.check("Ablehnung: nichts eingefügt", await until(async () => /Abgelehnt/.test(await A.page.textContent("#toast"))) && !(await labels(A.page)).includes("Nein-Rohr"));

// ---------- Neu laden, verlassen ----------
await B.page.reload(); await B.page.waitForFunction(() => window.__plan?.live?.session?.online);
r.check("Neu laden: wieder im Raum, Grundriss da", await has(B.page, "Datei-Rohr") && await until(() => bgOk(B.page)));
await A.page.click("#live-leave");
r.check("Verlassen: eigener Plan unverändert zurück", (await labels(A.page)) === "Halle-Gerät,Halle-Rohr" && await bgOk(A.page));
await A.page.waitForTimeout(700); await A.page.reload(); await A.page.waitForFunction(() => window.__plan?.live);
r.check("auch nach Neuladen", (await labels(A.page)) === "Halle-Gerät,Halle-Rohr");

// ---------- In meine übernehmen ----------
await A.page.click("#live-rooms-btn"); await A.page.click("#live-rooms-dlg [data-room-take]");
r.check("In meine übernehmen: gelbe Vorschau", await until(() => A.page.isVisible("#live-take-bar")) && (await A.page.$$("[data-fresh]")).length >= 1);
await shot(A.page, "plan-uebernehmen");
await A.page.click("#live-take-no"); r.check("Abbrechen: wie vorher", (await labels(A.page)) === "Halle-Gerät,Halle-Rohr" && (await A.page.$$("[data-fresh]")).length === 0);
await A.page.click("#live-rooms-btn"); await A.page.click("#live-rooms-dlg [data-room-take]"); await A.page.waitForSelector("#live-take-ok"); await A.page.click("#live-take-ok");
r.check("Übernehmen: alles im eigenen Plan, mit Grundriss der Datei", /Datei-Rohr.*offline.*von-A.*von-B/.test(await labels(A.page)) && await A.page.evaluate(() => (window.__plan.editor.assets["bild-b"]?.length ?? 0) > 1000));
await A.page.click("#pl-undo"); r.check("Rückgängig: wieder wie vorher", (await labels(A.page)) === "Halle-Gerät,Halle-Rohr");

// ---------- Herunterladen ----------
await A.page.click("#live-rooms-btn");
const [dl] = await Promise.all([A.page.waitForEvent("download"), A.page.click("#live-rooms-dlg [data-room-copy]")]);
const saved = JSON.parse(readFileSync(await dl.path(), "utf8"));
r.check("Herunterladen enthält Teile und Bilder", saved.project.pages.length === 2 && Object.keys(saved.assets).sort().join() === "bild-a,bild-b" && saved.assets["bild-a"].length === image.length);
await A.page.keyboard.press("Escape");

// ---------- Räume-Liste in der Mindmap ----------
await A.page.goto(new URL("struktur.html", BASE).href); await A.page.waitForFunction(() => window.__sm);
await A.page.evaluate(() => document.querySelector("#sm-new-dialog")?.close());
await A.page.click("#live-rooms-btn");
r.check("Mindmap: Raum steht als „Leitungsplan“ in der Liste", /Leitungsplan ·/.test(await A.page.textContent("#live-rooms-dlg")) && !(await A.page.$("#live-rooms-dlg [data-room-take]")));
await A.page.click("#live-rooms-dlg [data-room-go]"); await A.page.waitForFunction(() => window.__plan?.live?.session?.online);
r.check("„Betreten“ öffnet den Leitungsplan im Raum", await has(A.page, "von-B"));

// ---------- Raum löschen ----------
await A.page.click("#live-room-btn"); await A.page.click("#live-close-room");
r.check("Raum gelöscht: alle sind draußen", await until(() => B.page.evaluate(() => !window.__plan.live.session)));
r.check("keine Fehler", errors.length === 0, errors.join(" | "));
await browser.close();
process.exit(r.finish());
