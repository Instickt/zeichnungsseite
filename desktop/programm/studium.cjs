// „Mein Studium“ als eigenes Windows-Programm (Wunsch des Betreibers, 27.12.2026). Eigene Setup-Datei (../studium/package.json), derselbe
// feste Kern (../start.cjs) und dieselben Bausteine wie bkbCAD X: Updates (aktualisieren.cjs), Shop-Konto (konto.cjs), Anzeige (preload.cjs).
// Die Seite liegt im Programm und läuft ohne Internet. Welche Dateien dazugehören, steht in studium/programm.json (scripts/programm-liste.mjs).
const { app, BrowserWindow, Menu, dialog, ipcMain, net, protocol, session, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { setupUpdates } = require("./aktualisieren.cjs");
const { setupAccount } = require("./konto.cjs");
const { spelling } = require("./rechtschreibung.cjs");

const NAME = "Mein Studium", ORIGIN = "https://instickt.github.io", BASE = "/zeichnungsseite/", PAGE = `${BASE}studium.html`, START = ORIGIN + PAGE, SHOP = "https://www.shop-bkb.de";
/** Am PC gilt immer die Desktop-Ansicht (wie in main.cjs) */
const VIEW_SWITCH = "/[?&]desktop\\b/.test(q)";
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json",
  ".txt": "text/plain; charset=utf-8", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf",
};
let web = "", account = null, updates = null, later = false, main = null;

const parse = (u) => { try { return new URL(u); } catch { return null; } };
const isOwn = (u) => { const x = parse(u); return x?.origin === ORIGIN && x.pathname === PAGE; };
const isOwnOrigin = (u) => parse(u)?.origin === ORIGIN;
/** Geteilte Links zeigen auf den Shop: im Programm dieselbe Seite */
function toOwn(u) {
  const x = parse(u);
  return x && ["www.shop-bkb.de", "shop-bkb.de"].includes(x.hostname) && x.protocol === "https:" && x.pathname === "/cad/studium.html" && !x.searchParams.has("browser") ? `${START}${x.search}${x.hash}` : u;
}
function openOutside(u) {
  const x = parse(u); if (!["https:", "http:", "mailto:", "tel:"].includes(x?.protocol)) return;
  // Andere Seiten von bkbCAD X liegen nicht in diesem Programm
  void shell.openExternal(x.origin === ORIGIN && x.pathname.startsWith(BASE) ? `${SHOP}/cad/${x.pathname.slice(BASE.length)}${x.search}${x.hash}` : u).catch(() => {});
}

async function serve(request) {
  const url = new URL(request.url), here = url.origin === ORIGIN && url.pathname.startsWith(BASE);
  if (!here) {
    const own = url.origin === ORIGIN && isOwnOrigin(request.initiatorOrigin ?? request.headers.get("Origin") ?? request.referrer) && account?.answer(request, url);
    if (own) return own;
    const headers = new Headers(request.headers);
    if (isOwnOrigin(request.initiatorOrigin ?? "") && !headers.has("Origin")) headers.set("Origin", ORIGIN);
    return net.fetch(request, { headers, bypassCustomProtocolHandlers: true });
  }
  let rel; try { rel = decodeURIComponent(url.pathname.slice(BASE.length)); } catch { return new Response("", { status: 400 }); }
  const file = path.resolve(web, rel);
  if (!file.startsWith(web + path.sep)) return new Response("", { status: 403 });
  try {
    let body = await fs.promises.readFile(file);
    if (file.endsWith(".html")) body = body.toString("utf8").replaceAll(VIEW_SWITCH, "true");
    return new Response(body, { headers: { "Content-Type": TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream", "Cache-Control": "no-cache" } });
  } catch { return new Response("Nicht gefunden", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } }); }
}

const options = () => ({
  width: 1360, height: 880, minWidth: 1024, minHeight: 640, title: NAME, backgroundColor: "#fbfaf6",
  webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true, preload: path.join(__dirname, "preload.cjs"), additionalArguments: ["--mein-studium"] },
});
/** Immer nur ein Fenster mit der eigenen Arbeit: Zwei würden denselben Stand sichern. Ein geteilter Link bekommt ein eigenes. */
function open(url = START) {
  const shared = url !== START;
  if (!shared && main) { if (main.isMinimized()) main.restore(); main.focus(); return main; }
  const win = new BrowserWindow({ ...options(), show: false });
  if (!shared) { main = win; win.on("closed", () => { main = null; }); }
  win.once("ready-to-show", () => { if (!shared) win.maximize(); win.show(); });
  void win.loadURL(url).catch(() => {});
  return win;
}

/* ---------- Rechtschreibprüfung: aus, bis man sie einschaltet ---------- */
const spellFile = () => path.join(app.getPath("userData"), "rechtschreibung.json");
/** true, false oder null = noch nicht gefragt */
function spellChoice() { try { const { an } = JSON.parse(fs.readFileSync(spellFile(), "utf8")); return typeof an === "boolean" ? an : null; } catch { return null; } }
function setSpelling(on) {
  fs.writeFileSync(spellFile(), JSON.stringify({ an: on }));
  spelling(session.defaultSession, on);
  const item = Menu.getApplicationMenu()?.getMenuItemById("pruefung"); if (item) item.checked = on;
}
async function askSpelling(win) {
  const o = { type: "question", title: NAME, message: "Rechtschreibprüfung einschalten?", detail: "Dafür lädt das Programm einmal Wörterbücher von Google. Google sieht dabei deine IP-Adresse, aber nicht deine Texte. Geprüft wird auf deinem PC.\n\nÄndern kannst du das jederzeit im Menü „Bearbeiten“.", buttons: ["Einschalten", "Ohne Prüfung schreiben"], defaultId: 1, cancelId: 1, noLink: true };
  const { response } = await (win && !win.isDestroyed() ? dialog.showMessageBox(win, o) : dialog.showMessageBox(o));
  setSpelling(response === 0);
}

/** Rechtsklick: Vorschläge der Rechtschreibprüfung, Ausschneiden, Kopieren, Einfügen */
function contextMenu(contents) {
  contents.on("context-menu", (_e, p) => {
    const list = p.dictionarySuggestions.slice(0, 5).map((word) => ({ label: word, click: () => contents.replaceMisspelling(word) }));
    if (p.misspelledWord) list.push(...(list.length ? [] : [{ label: "Kein Vorschlag", enabled: false }]), { label: "Ins Wörterbuch aufnehmen", click: () => contents.session.addWordToSpellCheckerDictionary(p.misspelledWord) }, { type: "separator" });
    if (p.isEditable) list.push({ role: "cut", label: "Ausschneiden", enabled: p.editFlags.canCut });
    if (p.isEditable || p.selectionText) list.push({ role: "copy", label: "Kopieren", enabled: p.editFlags.canCopy });
    if (p.isEditable) list.push({ role: "paste", label: "Einfügen", enabled: p.editFlags.canPaste }, { role: "selectAll", label: "Alles markieren" });
    if (list.length) Menu.buildFromTemplate(list).popup({ window: BrowserWindow.fromWebContents(contents) ?? undefined });
  });
}

app.on("web-contents-created", (_e, contents) => {
  if (account?.guard(contents)) return;
  contextMenu(contents);
  contents.setWindowOpenHandler(({ url }) => {
    if (isOwn(toOwn(url))) { open(toOwn(url)); return { action: "deny" }; }
    if (url === "" || url === "about:blank" || url.startsWith(`blob:${ORIGIN}/`)) return { action: "allow", overrideBrowserWindowOptions: { ...options(), webPreferences: { ...options().webPreferences, plugins: true } } };
    openOutside(url); return { action: "deny" };
  });
  contents.on("will-navigate", (e) => {
    if (isOwn(e.url) || e.url.startsWith(`blob:${ORIGIN}/`)) return;
    e.preventDefault();
    if (isOwn(toOwn(e.url))) void contents.loadURL(toOwn(e.url)).catch(() => {}); else openOutside(e.url);
  });
  contents.on("will-prevent-unload", (e) => {
    const win = BrowserWindow.fromWebContents(contents), o = { type: "question", buttons: ["Verlassen", "Bleiben"], defaultId: 1, cancelId: 1, title: NAME, message: "Wirklich verlassen?", detail: "Etwas ist noch nicht gespeichert." };
    if ((win ? dialog.showMessageBoxSync(win, o) : dialog.showMessageBoxSync(o)) === 0) e.preventDefault();
  });
});

/* ---------- Updates ---------- */
const info = () => ({ state: updates.state, percent: updates.percent, news: updates.news, later });
const tellAll = () => { for (const w of BrowserWindow.getAllWindows()) w.webContents.send("programm:update", info()); };
const restart = () => { app.relaunch(); app.quit(); };
const SAYS = {
  aktuell: ["Mein Studium ist auf dem neuesten Stand.", ""], laedt: ["Ein Update wird gerade geladen.", "Du kannst weiterschreiben."],
  bereit: ["Ein Update ist bereit.", "Das Programm startet dafür kurz neu. Deine Arbeit bleibt erhalten."], setup: ["Es gibt eine neue Fassung des Programms.", "Dafür brauchst du einmal eine neue Setup-Datei."],
  offline: ["Für Updates brauchst du Internet.", "Das Programm läuft mit dem letzten Stand weiter und schaut später noch einmal nach."],
};
async function search() {
  await updates.check();
  const [message, detail] = SAYS[updates.state], ready = updates.state === "bereit";
  const r = await dialog.showMessageBox({ type: "info", title: NAME, message, detail, buttons: ready ? ["Jetzt installieren", "Später"] : ["OK"], cancelId: ready ? 1 : 0 });
  if (ready && r.response === 0) restart();
}

function buildMenu(news) {
  const say = (message, detail) => void dialog.showMessageBox({ type: "info", title: NAME, message, detail });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: "Programm", submenu: [{ label: "Mit Kundenkonto anmelden", click: (_i, win) => { void account.signIn(win); } }, { type: "separator" }, { role: "quit", label: "Beenden" }] },
    { label: "Bearbeiten", submenu: [{ role: "undo", label: "Rückgängig" }, { role: "redo", label: "Wiederholen" }, { type: "separator" }, { role: "cut", label: "Ausschneiden" }, { role: "copy", label: "Kopieren" }, { role: "paste", label: "Einfügen" }, { type: "separator" },
      { id: "pruefung", type: "checkbox", label: "Rechtschreibprüfung", checked: spellChoice() === true, click: (item, win) => { if (item.checked) { item.checked = false; void askSpelling(win); } else setSpelling(false); } }] },
    { label: "Ansicht", submenu: [{ role: "zoomIn", label: "Größer" }, { role: "zoomOut", label: "Kleiner" }, { role: "resetZoom", label: "Normale Größe" }, { role: "togglefullscreen", label: "Vollbild" }] },
    { label: "Hilfe", submenu: [
      { id: "suchen", label: "Nach Updates suchen", click: () => { void search(); } },
      { id: "neu", label: "Was ist neu?", click: () => say("Zuletzt dazugekommen", news.slice(0, 6).map((t) => `• ${t}`).join("\n")) },
      { label: "Über Mein Studium", click: () => say(`Mein Studium ${app.getVersion()}`, `${updates.built ? `Stand: ${new Date(updates.built).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" })}\n\n` : ""}Deine Arbeit liegt auf diesem PC. In dein Kundenkonto kommt sie erst, wenn du auf „Verbinden“ klickst. Internet braucht das Programm für den Abgleich, die Literatursuche, geteilte Links, Updates und die Wörterbücher der Rechtschreibprüfung, wenn du sie einschaltest.`) },
    ] },
  ]));
}

/* ---------- Start ---------- */
module.exports = (core) => {
  web = core.web;
  app.setAppUserModelId("de.shop-bkb.meinstudium");
  app.on("second-instance", () => open());
  app.on("window-all-closed", () => app.quit());
  void app.whenReady().then(async () => {
    // Als Erstes, noch vor jedem Fenster
    spelling(session.defaultSession, spellChoice() === true); spelling(session.fromPartition("persist:shop"), false);
    const ses = session.defaultSession, all = Array.isArray(core.list?.news) ? core.list.news.filter((t) => typeof t === "string") : [];
    // Nach einem Update steht in der Anzeige, was dazugekommen ist
    const seenFile = path.join(core.root, "neues.json"); let seen = null; try { seen = JSON.parse(fs.readFileSync(seenFile, "utf8")); } catch { /* erster Start */ }
    const added = Array.isArray(seen) ? all.filter((t) => !seen.includes(t)) : [];
    updates = setupUpdates({ core, base: `${ORIGIN}${BASE}`, listFile: "studium/programm.json", onState: () => { later = false; tellAll(); } });
    account = setupAccount({ isOwn, toOwn, openOwn: open, openOutside });
    await account.ready;
    protocol.handle("https", serve);

    const own = (fn) => (e) => { if (!isOwn(e.senderFrame?.url ?? "")) throw new Error("nicht erlaubt"); return fn(); };
    let fresh = core.fresh, good = false;
    ipcMain.handle("programm:update", own(() => {
      if (!good) { good = true; core.confirm(); try { fs.writeFileSync(seenFile, JSON.stringify(all)); } catch { /* dann beim nächsten Mal */ } if (spellChoice() === null) setTimeout(() => void askSpelling(main), 1500); }
      const first = fresh; fresh = false;
      return first && updates.state === "aktuell" ? { state: "installiert", percent: 0, later: false, news: added } : info();
    }));
    ipcMain.handle("programm:later", own(() => { later = true; tellAll(); }));
    ipcMain.handle("programm:restart", own(restart));
    const allowed = new Set(["clipboard-sanitized-write", "fullscreen", "persistent-storage"]);
    ses.setPermissionRequestHandler((_wc, permission, done, details) => done(allowed.has(permission) && isOwnOrigin(details.requestingUrl)));
    ses.setPermissionCheckHandler((_wc, permission, origin) => allowed.has(permission) && isOwnOrigin(origin));
    ses.on("will-download", (_e, item) => item.setSaveDialogOptions({ defaultPath: path.join(app.getPath("documents"), item.getFilename()) }));

    buildMenu(all);
    open();
  });
};
