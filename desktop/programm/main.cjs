// bkbCAD X als Windows-Programm. Gestartet von ../start.cjs, wird mit der Webseite aktualisiert.
//
// Die Seiten liegen im Programm (eine Ebene höher) und werden unter der Online-Adresse ausgeliefert. Dadurch
//  - zeigen Einladungslinks von selbst auf die Webseite und gehen auf Handy und im Browser auf,
//  - nehmen die Server für gemeinsame Räume, Besprechung und Kurzlinks das Programm wie die Webseite an,
//  - funktioniert alles außer dem gemeinsamen Arbeiten auch ohne Internet.
const { app, BrowserWindow, Menu, clipboard, desktopCapturer, dialog, ipcMain, net, protocol, session, shell } = require("electron");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { setupUpdates } = require("./aktualisieren.cjs");
const { setupProjects } = require("./projekte.cjs");
const { setupAccount } = require("./konto.cjs");
const { spelling } = require("./rechtschreibung.cjs");

const ORIGIN = "https://instickt.github.io";
const BASE = "/zeichnungsseite/";
const START = `${ORIGIN}${BASE}index.html`;
/** Ordner mit den Seiten: aus der Setup-Datei oder ein neuerer, von der Webseite geladener Stand */
let WEB = "";
/** Am PC gilt immer die Desktop-Ansicht, auch bei Laptops mit Touch-Bildschirm oder großem Zoom. */
const VIEW_SWITCH = "/[?&]desktop\\b/.test(q)";
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".txt": "text/plain; charset=utf-8", ".wasm": "application/wasm",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon",
  ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".otf": "font/otf", ".pdf": "application/pdf",
};

const parse = (u) => { try { return new URL(u); } catch { return null; } };
/** Gehört die Adresse zu bkbCAD X? */
const isOwn = (u) => { const x = parse(u); return !!x && x.origin === ORIGIN && x.pathname.startsWith(BASE); };
/** Links von www.shop-bkb.de/cad zeigen auf dieselben Seiten: auf die Adresse im Programm umschreiben */
function toOwn(u) {
  const x = parse(u);
  if (!x || x.protocol !== "https:" || wantsBrowser(u) || !["www.shop-bkb.de", "shop-bkb.de"].includes(x.hostname)) return u;
  const page = /^\/cad\/([\w-]+\.html)?$/.exec(x.pathname);
  return page ? `${ORIGIN}${BASE}${page[1] ?? "index.html"}${x.search}${x.hash}` : u;
}
const isOwnOrigin = (u) => parse(u)?.origin === ORIGIN;
let account = null;
/** „Mein Betrieb“, auch wenn eine Seite vom Programm nur „/app“ verlinkt: Ziel in der App, sonst null */
function businessLink(u) {
  const x = parse(u);
  return x && [ORIGIN, "https://www.shop-bkb.de"].includes(x.origin) && /^\/app\/?$/.test(x.pathname) ? x.hash : null;
}
/** „?browser“: Seite soll wirklich im Browser aufgehen, zum Beispiel für den Warenkorb */
const wantsBrowser = (u) => parse(u)?.searchParams.has("browser") ?? false;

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
    let body = await readFile(file);
    if (file.endsWith(".html")) body = body.toString("utf8").replaceAll(VIEW_SWITCH, "true");
    return new Response(body, { headers: { "Content-Type": TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream", "Cache-Control": "no-cache" } });
  } catch { return new Response("Nicht gefunden", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } }); }
}

/** Alles andere (Server für Räume, Besprechung, Kurzlinks) geht normal ins Internet */
function passOn(request) {
  const url = new URL(request.url), own = url.origin === ORIGIN && isOwnOrigin(request.initiatorOrigin ?? request.headers.get("Origin") ?? request.referrer) && account?.answer(request, url);
  if (own) return own;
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

/** Aus „Mein Betrieb“ geöffnet: Ist der Bereich schon offen, geht es dort weiter, sonst würden zwei Fenster denselben Stand sichern */
function showPage(url) {
  const page = (u) => parse(u)?.pathname, win = BrowserWindow.getAllWindows().find((w) => isOwn(w.webContents.getURL()) && page(w.webContents.getURL()) === page(url));
  if (!win) return createWindow(url);
  if (win.isMinimized()) win.restore();
  win.focus(); void win.loadURL(url).catch(() => {});
  return win;
}

/* ---------- Ladebild beim Programmstart ---------- */

/** So lange läuft die Logo-Animation mindestens, auch wenn das Programm früher bereit ist (Wunsch des Betreibers, 25.12.2026: nie kürzen); spätestens nach LONGEST kommt das Programm in jedem Fall */
const SHORTEST = 4900, LONGEST = 15000;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Erstes Fenster: Ladebild zeigen, das Programm unsichtbar im Hintergrund laden und dann übergeben */
async function openWithSplash(fresh) {
  const splash = new BrowserWindow({
    width: 760, height: 460, useContentSize: true, center: true, frame: false, resizable: false, maximizable: false, fullscreenable: false,
    show: false, title: "bkbCAD X", backgroundColor: "#14181d", webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  const closed = new Promise((done) => splash.once("closed", done));
  const visible = new Promise((done) => splash.once("ready-to-show", () => { splash.show(); done(); }));
  void splash.loadFile(path.join(__dirname, "ladebild.html"), fresh ? { search: "neu" } : {});

  const win = new BrowserWindow({ ...windowOptions(), show: false });
  const loaded = new Promise((done) => win.webContents.once("did-stop-loading", done));
  void win.loadURL(START).catch(() => {});

  await Promise.race([Promise.all([loaded, visible.then(() => sleep(SHORTEST))]), closed, sleep(LONGEST)]);
  if (!splash.isDestroyed()) await Promise.race([splash.webContents.executeJavaScript("fertig()").catch(() => {}), closed, sleep(600)]);
  if (!win.isDestroyed()) { win.maximize(); win.show(); win.focus(); }
  // Das Programm liegt jetzt darunter: Ladebild weich ausblenden (unter Linux ohne Wirkung)
  if (!splash.isDestroyed()) splash.moveTop();
  for (let i = 9; i >= 0 && !splash.isDestroyed(); i--) { splash.setOpacity(i / 10); await sleep(22); }
  if (!splash.isDestroyed()) splash.destroy();
}

app.on("web-contents-created", (_e, contents) => {
  if (account?.guard(contents)) return;
  contents.setWindowOpenHandler(({ url }) => {
    if (businessLink(url) !== null) { account.openBusiness(businessLink(url)); return { action: "deny" }; }
    if (toOwn(url) !== url) { createWindow(toOwn(url)); return { action: "deny" }; }
    // "about:blank": so sucht die Seite das Fenster einer laufenden Besprechung; "blob:" sind eigene PDFs und Bilder
    if (isOwn(url) || url === "" || url === "about:blank" || url.startsWith(`blob:${ORIGIN}/`)) return { action: "allow", overrideBrowserWindowOptions: windowOptions() };
    openOutside(url);
    return { action: "deny" };
  });
  contents.on("will-navigate", (e) => {
    if (isOwn(e.url) || e.url.startsWith(`blob:${ORIGIN}/`)) return;
    e.preventDefault();
    if (businessLink(e.url) !== null) { account.openBusiness(businessLink(e.url)); return; }
    if (toOwn(e.url) !== e.url) void contents.loadURL(toOwn(e.url));
    else openOutside(e.url);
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

/* ---------- Updates ---------- */

let updates = null;
/** „Später“ angeklickt: Anzeige bleibt weg, bis es wieder etwas Neues gibt */
let later = false;
const updateInfo = () => ({ state: updates.state, percent: updates.percent, news: updates.news, later });
const tellAll = () => { for (const w of BrowserWindow.getAllWindows()) w.webContents.send("programm:update", updateInfo()); };
const UPDATE_TEXT = {
  aktuell: ["bkbCAD X ist auf dem neuesten Stand.", ""],
  laedt: ["Ein Update wird gerade geladen.", "Du kannst weiterarbeiten."],
  bereit: ["Ein Update ist bereit.", "Das Programm startet dafür kurz neu. Deine Projekte bleiben erhalten."],
  setup: ["Es gibt eine neue Fassung des Programms.", "Dafür brauchst du einmal eine neue Setup-Datei."],
  offline: ["Die Webseite ist gerade nicht erreichbar.", "Das Programm läuft mit dem letzten Stand weiter und schaut später noch einmal nach."],
};
function restart() { app.relaunch(); app.quit(); }
async function searchUpdate() {
  await updates.check();
  const [message, detail] = UPDATE_TEXT[updates.state], ready = updates.state === "bereit";
  const r = await dialog.showMessageBox({ type: "info", title: "bkbCAD X", message, detail, buttons: ready ? ["Jetzt installieren", "Später"] : ["OK"], cancelId: ready ? 1 : 0 });
  if (ready && r.response === 0) restart();
}

/* ---------- Menü ---------- */

/** Einladungslink (z. B. aus WhatsApp) im Programm statt im Browser öffnen */
async function openCopiedLink() {
  const link = toOwn((await clipboard.readText()).match(/https:\/\/\S+/)?.[0] ?? "");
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
    { label: "Konto", submenu: [
      { label: "Mein Betrieb öffnen", click: () => account.openBusiness() },
      { label: "Mit Shop-Konto anmelden", click: (_i, win) => { void account.signIn(win); } },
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
      { label: "Nach Updates suchen", click: () => { void searchUpdate(); } },
      { label: "Webseite im Browser öffnen", click: () => openOutside(`${ORIGIN}${BASE}`) },
      { label: "Über bkbCAD X", click: () => { void dialog.showMessageBox({ type: "info", title: "Über bkbCAD X", message: `bkbCAD X ${app.getVersion()}`, detail: `${updates?.built ? `Stand der Seiten: ${new Date(updates.built).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" })}\n\n` : ""}Deine Zeichnungen bleiben auf diesem Gerät, solange du sie nicht teilst oder im Konto speicherst. Internet braucht das Programm für Updates, gemeinsames Arbeiten, Besprechungen, geteilte Links und den Warenkorb.` }); } },
    ] },
  ]));
}

/* ---------- Start ---------- */

module.exports = (core) => {
  WEB = core.web;
  app.setAppUserModelId("de.shop-bkb.bkbcadx");
  app.on("second-instance", () => createWindow());
  app.on("window-all-closed", () => app.quit());

  void app.whenReady().then(async () => {
    const ses = session.defaultSession;
    spelling(ses, false); spelling(session.fromPartition("persist:shop"), false);
    updates = setupUpdates({
      core, base: `${ORIGIN}${BASE}`,
      onState: () => { later = false; tellAll(); },
    });
    account = setupAccount({ isOwn, toOwn, openOwn: showPage, openOutside });
    await account.ready;
    protocol.handle("https", serve);
    const own = (fn) => (e) => { if (!isOwn(e.senderFrame?.url ?? "")) throw new Error("nicht erlaubt"); return fn(); };
    // Fragt eine Seite nach dem Stand, laufen Programm und Seite: Der Stand gilt als gut
    let fresh = core.fresh, good = false;
    ipcMain.handle("programm:update", own(() => {
      if (!good) { good = true; core.confirm(); }
      const first = fresh; fresh = false;
      return first && updates.state === "aktuell" ? { state: "installiert", percent: 0, later: false } : updateInfo();
    }));
    ipcMain.handle("programm:later", own(() => { later = true; tellAll(); }));
    ipcMain.handle("programm:restart", own(restart));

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
    void openWithSplash(core.fresh);
  });
};
