// „Zuletzt geöffnet“: Das Programm behält von jedem Projekt den letzten Stand und ein Vorschaubild.
// Ablage: <Benutzerdaten>/projekte (liste.json, <id>.json, <id>.jpg). Gespeicherte Dateien liegen dort, wo man sie
// abgelegt hat, vorgeschlagen wird „Dokumente\bkbCAD X“.
const { BrowserWindow, app, dialog, ipcMain, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const PAGES = ["zeichnen", "planung", "gebaeude", "baugruppe", "struktur", "kuehllast"];
const KINDS = ["2d", "3d", "plan", "house", "asm", "mindmap", "cooling"];
const PROJECT = /\.(bkbcadx|(zeichnung|planung|gebaeude|baugruppe|mindmap|kuehllast)\.json)$/i;
const ID = /^[0-9a-f-]{36}$/;
const MAX_TEXT = 200 * 1024 * 1024;

/** Bereich aus dem Dateinamen, sonst aus dem Inhalt (z. B. umbenannte Dateien) */
function pageOf(file) {
  const m = PROJECT.exec(file)?.[1].toLowerCase();
  if (!m) return null;
  if (m === "bkbcadx" || m.startsWith("zeichnung")) return "zeichnen";
  if (m.startsWith("mindmap")) return "struktur";
  return PAGES.find((p) => m.startsWith(p)) ?? null;
}

function setupProjects({ base, isOwn }) {
  const dir = path.join(app.getPath("userData"), "projekte");
  const listFile = path.join(dir, "liste.json");
  fs.mkdirSync(dir, { recursive: true });
  /** @type {{id:string,page:string,kind:string,name:string,file:string,path:string,at:number}[]} */
  let entries = [];
  try { entries = JSON.parse(fs.readFileSync(listFile, "utf8")).filter((e) => ID.test(e.id) && PAGES.includes(e.page)); } catch { /* noch keine Liste */ }

  const copy = (id) => path.join(dir, `${id}.json`), image = (id) => path.join(dir, `${id}.jpg`);
  const byId = (id) => entries.find((e) => e.id === id);
  const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
  /** erst daneben schreiben, dann tauschen: Ein Absturz lässt nie eine halbe Datei zurück */
  const write = (file, data) => { fs.writeFileSync(`${file}.neu`, data); fs.renameSync(`${file}.neu`, file); };
  const changed = () => {
    write(listFile, JSON.stringify(entries));
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send("projekte:changed");
  };
  const exists = (p) => !!p && fs.existsSync(p);

  /** Fenster → Projekt, an dem dort gearbeitet wird; Fenster → Projekt, das nach dem Laden aufgeht */
  const current = new Map(), pending = new Map();
  let folder = path.join(app.getPath("documents"), "bkbCAD X");

  async function takePicture(contents, id, rect) {
    const n = Object.fromEntries(["x", "y", "width", "height"].map((k) => [k, Math.round(Number(rect?.[k]) * contents.getZoomFactor())]));
    if (!(n.width > 50 && n.height > 50) || contents.isDestroyed()) return;
    const shot = await contents.capturePage(n);
    if (shot.isEmpty()) return;
    write(image(id), shot.resize({ width: 480, quality: "best" }).toJPEG(82));
    changed();
  }

  function keep(contents, d) {
    if (!d || !ID.test(d.id) || !PAGES.includes(d.page) || !KINDS.includes(d.kind) || typeof d.text !== "string" || d.text.length > MAX_TEXT || typeof d.name !== "string") return;
    const old = byId(d.id);
    const file = path.basename(d.name).slice(0, 200);
    const saved = typeof d.path === "string" && PROJECT.test(d.path) ? d.path : old?.path ?? "";
    // dieselbe Datei gibt es in der Liste nur einmal
    if (saved) for (const e of entries.filter((e) => e.id !== d.id && e.path && same(e.path, saved))) forget(e.id);
    write(copy(d.id), d.text);
    entries = [{ id: d.id, page: d.page, kind: d.kind, name: saved ? title(path.basename(saved)) : String(d.title ?? "").slice(0, 200) || "Ohne Namen", file, path: saved, at: Date.now(), first: old ? old.first : Date.now() }, ...entries.filter((e) => e.id !== d.id)];
    current.set(contents.id, d.id);
    changed();
    takePicture(contents, d.id, d.rect).catch(() => { /* dann bleibt das bisherige Bild */ });
  }
  const title = (file) => { const t = file.replace(PROJECT, "").replace(/_/g, " ").trim(); return !t || t === "projekt" ? "Ohne Namen" : t; };
  function forget(id) {
    entries = entries.filter((e) => e.id !== id);
    for (const f of [copy(id), image(id)]) fs.rmSync(f, { force: true });
  }

  function openIn(contents, page, kind, what) {
    pending.set(contents.id, what);
    void contents.loadURL(`${base}${page}.html${kind === "3d" ? "#3d" : ""}`);
  }
  function openEntry(contents, id) {
    const e = byId(id);
    if (!e) return;
    // außerhalb des Programms geänderte Datei (z. B. von einem Kollegen) geht vor
    let text = "";
    try { if (exists(e.path) && fs.statSync(e.path).mtimeMs > e.at + 5000) text = fs.readFileSync(e.path, "utf8"); } catch { /* dann die eigene Kopie */ }
    try { text ||= fs.readFileSync(copy(id), "utf8"); } catch {
      try { text = fs.readFileSync(e.path, "utf8"); } catch { void dialog.showMessageBox({ type: "warning", title: "bkbCAD X", message: `„${e.name}“ wurde nicht gefunden.` }); return; }
    }
    openIn(contents, e.page, e.kind, { id, name: e.path ? path.basename(e.path) : e.file, text });
  }
  function openPath(contents, file) {
    const known = entries.find((e) => e.path && same(e.path, file));
    const page = pageOf(file);
    if (!page) { void dialog.showMessageBox({ type: "info", title: "bkbCAD X", message: "Das ist keine Projektdatei von bkbCAD X.", detail: "Projektdateien enden zum Beispiel auf .bkbcadx, .zeichnung.json oder .planung.json. Zeichnungen im Format DXF, STEP oder STL öffnest du im passenden Bereich." }); return; }
    let text;
    try { text = fs.readFileSync(file, "utf8"); } catch { void dialog.showMessageBox({ type: "warning", title: "bkbCAD X", message: "Die Datei konnte nicht gelesen werden." }); return; }
    const id = known?.id ?? randomUUID();
    const kind = page === "zeichnen" && /"model3d":\s*\{/.test(text) ? "3d" : { zeichnen: "2d", planung: "plan", gebaeude: "house", baugruppe: "asm", struktur: "mindmap", kuehllast: "cooling" }[page];
    write(copy(id), text);
    entries = [{ id, page, kind, name: title(path.basename(file)), file: path.basename(file), path: file, at: Date.now(), first: known ? known.first : Date.now() }, ...entries.filter((e) => e.id !== id)];
    changed();
    openIn(contents, page, kind, { id, name: path.basename(file), text });
  }

  const handle = (name, fn) => ipcMain.handle(`projekte:${name}`, (e, arg) => { if (!isOwn(e.senderFrame?.url ?? "")) throw new Error("nicht erlaubt"); return fn(e.sender, arg); });
  ipcMain.on("projekte:keep", (e, d) => { if (isOwn(e.senderFrame?.url ?? e.sender.getURL())) keep(e.sender, d); });
  ipcMain.on("projekte:picture", (e, d) => { if (isOwn(e.senderFrame?.url ?? "") && byId(d?.id)) takePicture(e.sender, d.id, d.rect).catch(() => { /* bisheriges Bild bleibt */ }); });
  handle("list", () => entries.map((e) => {
    let img = "";
    try { img = `data:image/jpeg;base64,${fs.readFileSync(image(e.id)).toString("base64")}`; } catch { /* noch kein Bild */ }
    return { id: e.id, kind: e.kind, name: e.name, at: e.at, path: exists(e.path) ? e.path : "", image: img };
  }));
  handle("open", (c, id) => openEntry(c, id));
  handle("details", (_c, id) => {
    const e = byId(id);
    if (!e) return null;
    const saved = exists(e.path), file = saved ? e.path : copy(id), drive = path.parse(path.resolve(file)).root;
    let size = 0, savedAt = 0, free = 0;
    try { const s = fs.statSync(file); size = s.size; savedAt = s.mtimeMs; } catch { /* Angaben fehlen dann */ }
    try { const d = fs.statfsSync(drive); free = d.bavail * d.bsize; } catch { /* Netzlaufwerk ohne Auskunft */ }
    return { saved, missing: saved ? "" : e.path, file: path.basename(file), folder: path.dirname(file), drive, free, size, savedAt, first: e.first ?? 0 };
  });
  handle("pending", (c) => { const p = pending.get(c.id) ?? null; pending.delete(c.id); if (p) current.set(c.id, p.id); return p; });
  handle("idFor", (_c, p) => (typeof p === "string" && entries.find((e) => e.path && same(e.path, p))?.id) || "");
  handle("remove", (_c, id) => { if (byId(id)) { forget(id); changed(); } });
  handle("showFile", (_c, id) => { const e = byId(id); if (exists(e?.path)) shell.showItemInFolder(e.path); });
  handle("showFolder", () => { fs.mkdirSync(folder, { recursive: true }); return shell.openPath(folder).then(() => undefined); });
  handle("openFile", async (c) => {
    fs.mkdirSync(folder, { recursive: true });
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(c), { title: "Projekt öffnen", defaultPath: folder, properties: ["openFile"], filters: [{ name: "bkbCAD-X-Projekte", extensions: ["bkbcadx", "json"] }] });
    if (!r.canceled && r.filePaths[0]) openPath(c, r.filePaths[0]);
  });

  /** Speichern-Dialog: gleiche Datei wie beim letzten Mal, sonst der Projektordner */
  function onDownload(item, contents) {
    const name = item.getFilename(), e = byId(current.get(contents?.id));
    const ending = (n) => PROJECT.exec(n)?.[1].toLowerCase();
    try { fs.mkdirSync(folder, { recursive: true }); } catch { /* dann entscheidet Windows */ }
    item.setSaveDialogOptions({ defaultPath: e?.path && ending(e.path) === ending(name) ? e.path : path.join(folder, name) });
    item.once("done", (_x, state) => {
      if (state !== "completed") return;
      const file = item.getSavePath();
      folder = path.dirname(file);
      if (PROJECT.test(file) && contents && !contents.isDestroyed()) contents.send("projekte:saved", file);
    });
  }
  return { onDownload, openPath };
}
module.exports = { setupProjects, pageOf };
