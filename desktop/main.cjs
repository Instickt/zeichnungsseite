// bkbCAD X als Windows-Programm.
//
// Die Seiten liegen im Programm (./web) und werden unter der Online-Adresse ausgeliefert. Dadurch
//  - zeigen Einladungslinks von selbst auf die Webseite und gehen auf Handy und im Browser auf,
//  - nehmen die Server für gemeinsame Räume, Besprechung und Kurzlinks das Programm wie die Webseite an,
//  - funktioniert alles außer dem gemeinsamen Arbeiten auch ohne Internet.
const { app, BrowserWindow, Menu, clipboard, desktopCapturer, dialog, net, protocol, session, shell } = require("electron");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { setupProjects } = require("./projekte.cjs");

const ORIGIN = "https://instickt.github.io";
const BASE = "/zeichnungsseite/";
const START = `${ORIGIN}${BASE}index.html`;
const WEB = path.join(__dirname, "web");
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".txt": "text/plain; charset=utf-8", ".wasm": "application/wasm",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon",
  ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".otf": "font/otf", ".pdf": "application/pdf",
};

const parse = (u) => { try { return new URL(u); } catch { return null; } };
/** Gehört die Adresse zu bkbCAD X? */
const isOwn = (u) => { const x = parse(u); return !!x && x.origin === ORIGIN && x.pathname.startsWith(BASE); };
const isOwnOrigin = (u) => parse(u)?.origin === ORIGIN;

/** Nur Web, Mail, Telefon und WhatsApp nach draußen geben, nie Dateien oder fremde Programme */
function openOutside(u) {
  if (["https:", "http:", "mailto:", "tel:", "whatsapp:"].includes(parse(u)?.protocol)) void shell.openExternal(u).catch(() => {});
}

async function serve(request) {
  const url = new URL(request.url);
  if (!isOwn(request.url)) return passOn(request);
  let rel;
  try { rel = decodeURIComponent(url.pathname.slice(BASE.length)) || "index.html"; } catch { return new Response("", { status: 400 }); }
  const file = path.resolve(WEB, rel);
  if (!file.startsWith(WEB + path.sep)) return new Response("", { status: 403 });
  try {
    return new Response(await readFile(file), { headers: { "Content-Type": TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream", "Cache-Control": "no-cache" } });
  } catch { return new Response("Nicht gefunden", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } }); }
}

/** Alles andere (Server für Räume, Besprechung, Kurzlinks) geht normal ins Internet */
function passOn(request) {
  const headers = new Headers(request.headers);
  if (isOwnOrigin(request.initiatorOrigin ?? "") && !headers.has("Origin")) headers.set("Origin", ORIGIN);
  return net.fetch(request, { headers, bypassCustomProtocolHandlers: true });
}

const windowOptions = () => ({
  width: 1440, height: 900, minWidth: 1024, minHeight: 640,
  title: "bkbCAD X", backgroundColor: "#17211c",
  webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, plugins: true, spellcheck: false, preload: path.join(__dirname, "preload.cjs") },
});

function createWindow(url = START) {
  const win = new BrowserWindow(windowOptions());
  void win.loadURL(url);
  return win;
}

app.on("web-contents-created", (_e, contents) => {
  contents.setWindowOpenHandler(({ url }) => {
    // "about:blank": so sucht die Seite das Fenster einer laufenden Besprechung; "blob:" sind eigene PDFs und Bilder
    if (isOwn(url) || url === "" || url === "about:blank" || url.startsWith(`blob:${ORIGIN}/`)) return { action: "allow", overrideBrowserWindowOptions: windowOptions() };
    openOutside(url);
    return { action: "deny" };
  });
  contents.on("will-navigate", (e) => {
    if (isOwn(e.url) || e.url.startsWith(`blob:${ORIGIN}/`)) return;
    e.preventDefault();
    openOutside(e.url);
  });
  // „Wirklich verlassen?“ zeigt der Browser selbst, ein Programm muss es selbst fragen
  contents.on("will-prevent-unload", (e) => {
    const win = BrowserWindow.fromWebContents(contents);
    const options = { type: "question", buttons: ["Verlassen", "Bleiben"], defaultId: 1, cancelId: 1, title: "bkbCAD X", message: "Diese Seite wirklich verlassen?", detail: "Nicht gespeicherte Änderungen oder eine laufende Besprechung gehen dabei verloren." };
    if ((win ? dialog.showMessageBoxSync(win, options) : dialog.showMessageBoxSync(options)) === 0) e.preventDefault();
  });
});

/* ---------- Bildschirm teilen: Auswahl von Bildschirm oder Fenster ---------- */

async function chooseScreen(parent) {
  const sources = await desktopCapturer.getSources({ types: ["screen", "window"], thumbnailSize: { width: 320, height: 200 } });
  const list = sources.map((s) => ({ id: s.id, name: s.name, image: s.thumbnail.toDataURL() }));
  return new Promise((done) => {
    const win = new BrowserWindow({
      width: 820, height: 600, parent, modal: true, title: "Bildschirm teilen", autoHideMenuBar: true, minimizable: false, maximizable: false,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, "auswahl-preload.cjs") },
    });
    win.removeMenu();
    let chosen = null;
    win.webContents.ipc.handle("quellen", () => list);
    win.webContents.ipc.on("gewaehlt", (_e, id) => { chosen = sources.find((s) => s.id === id) ?? null; win.close(); });
    win.on("closed", () => done(chosen));
    void win.loadFile(path.join(__dirname, "auswahl.html"));
  });
}

/* ---------- Menü ---------- */

/** Einladungslink (z. B. aus WhatsApp) im Programm statt im Browser öffnen */
async function openCopiedLink() {
  const link = (await clipboard.readText()).match(/https:\/\/\S+/)?.[0] ?? "";
  if (isOwn(link)) { createWindow(link); return; }
  void dialog.showMessageBox({ type: "info", title: "bkbCAD X", message: "In der Zwischenablage ist kein bkbCAD-X-Link.", detail: "Kopiere zuerst den Einladungslink, zum Beispiel aus WhatsApp oder einer Mail, und wähle dann noch einmal „Kopierten Link öffnen“." });
}

function buildMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: "Programm", submenu: [
      { label: "Startseite", click: (_i, win) => { if (win) void win.loadURL(START); else createWindow(); } },
      { label: "Neues Fenster", click: () => createWindow() },
      { label: "Kopierten Link öffnen", accelerator: "Ctrl+Shift+L", click: () => { void openCopiedLink(); } },
      { type: "separator" },
      { role: "quit", label: "Beenden" },
    ] },
    { label: "Ansicht", submenu: [
      { label: "Zurück", accelerator: "Alt+Left", click: (_i, win) => win?.webContents.navigationHistory.goBack() },
      { role: "reload", label: "Neu laden", accelerator: "F5" },
      { type: "separator" },
      { role: "zoomIn", label: "Größer" },
      { role: "zoomOut", label: "Kleiner" },
      { role: "resetZoom", label: "Normale Größe" },
      { role: "togglefullscreen", label: "Vollbild" },
    ] },
    { label: "Hilfe", submenu: [
      { label: "Webseite im Browser öffnen", click: () => openOutside(`${ORIGIN}${BASE}`) },
      { label: "Über bkbCAD X", click: () => { void dialog.showMessageBox({ type: "info", title: "Über bkbCAD X", message: `bkbCAD X ${app.getVersion()} (Testversion)`, detail: "Zeichnungen bleiben auf diesem Gerät. Nur für das gemeinsame Arbeiten, Besprechungen und Kurzlinks wird Internet gebraucht." }); } },
    ] },
  ]));
}

/* ---------- Start ---------- */

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.setAppUserModelId("de.shop-bkb.bkbcadx");
  app.on("second-instance", () => createWindow());
  app.on("window-all-closed", () => app.quit());

  void app.whenReady().then(() => {
    const ses = session.defaultSession;
    protocol.handle("https", serve);

    const ALLOWED = new Set(["media", "clipboard-sanitized-write", "clipboard-read", "fullscreen", "display-capture", "pointerLock"]);
    ses.setPermissionRequestHandler((_wc, permission, done, details) => done(ALLOWED.has(permission) && isOwnOrigin(details.requestingUrl)));
    ses.setPermissionCheckHandler((_wc, permission, origin) => ALLOWED.has(permission) && isOwnOrigin(origin));
    ses.setDisplayMediaRequestHandler((request, done) => {
      const parent = BrowserWindow.getFocusedWindow() ?? undefined;
      if (!isOwnOrigin(request.securityOrigin)) { done({}); return; }
      chooseScreen(parent).then((s) => done(s ? { video: s } : {}), () => done({}));
    });

    const projects = setupProjects({ base: `${ORIGIN}${BASE}`, isOwn });
    ses.on("will-download", (_e, item, contents) => projects.onDownload(item, contents));

    buildMenu();
    createWindow().maximize();
  });
}
