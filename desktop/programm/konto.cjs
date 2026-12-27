// Anmeldung mit dem Shop-Konto (Wunsch des Betreibers, 27.12.2026): Leitungsplan und „Mein Betrieb“ zeigen dann dieselben Angebote,
// Rechnungen, Kunden und Pläne, dazu die eigenen Preise.
//
// Anmeldung, „Mein Betrieb“ und alle Anfragen an den Shop laufen in einem eigenen Speicher („persist:shop“). Die Seiten vom CAD fragen
// nur unter /api/… im Programm. Die Zugangsdaten bekommen sie nie zu sehen, und an die alte Adresse gehen sie auch nicht.
const { BrowserWindow, app, dialog, ipcMain, net, session, shell } = require("electron");
const { createHash } = require("node:crypto");
const path = require("node:path");

const SHOP = "https://www.shop-bkb.de", COOKIE = "wixSession", STAYS = 400 * 86400;
/** Nur diese Anfragen gehen mit der Anmeldung an den Shop */
const ASK = new Set(["/api/app", "/api/app-mappe", "/api/studium", "/api/zugang"]);
const parse = (u) => { try { return new URL(u); } catch { return null; } };
const inShop = (u) => parse(u)?.origin === SHOP;
const isApp = (u) => inShop(u) && /^\/app\/?$/.test(parse(u).pathname);
const isSignIn = (u) => inShop(u) && /^\/(api\/auth|_api\/oauth2|__auth)\//.test(parse(u).pathname);
const GOOGLE = (u) => /^accounts\.google\.[a-z.]+$/.test(parse(u)?.hostname ?? "");
const plain = { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, partition: "persist:shop" };

/** `toOwn`: Adresse im Programm für Links nach /cad; `openOwn`: neues Fenster damit; `isOwn`: Seite vom Programm */
function setupAccount({ isOwn, toOwn, openOwn, openOutside }) {
  const ses = session.fromPartition("persist:shop");
  let known = null, renewing = null, signing = null, business = null;

  /* ---------- Anmeldung ---------- */
  async function read() {
    const [c] = await ses.cookies.get({ url: SHOP, name: COOKIE });
    try { const d = JSON.parse(decodeURIComponent(c.value)); return d?.tokens?.refreshToken?.role === "member" ? d : null; } catch { return null; }
  }
  /** Ein Zeichen für die Seiten, wer angemeldet ist. Daraus lässt sich die Anmeldung nicht zurückrechnen. */
  const mark = (d) => (d ? createHash("sha256").update(d.tokens.refreshToken.value).digest("hex").slice(0, 24) : "");
  async function look() {
    const now = mark(await read());
    if (now === known) return now;
    const first = known === null; known = now;
    if (!first) for (const w of BrowserWindow.getAllWindows()) if (isOwn(w.webContents.getURL())) w.webContents.send("konto:neu", now);
    return now;
  }
  /** Mit Ablaufdatum bleibt man angemeldet, bis man sich abmeldet */
  const keep = (d) => ses.cookies.set({ url: SHOP, name: COOKIE, value: encodeURIComponent(JSON.stringify(d)), path: "/", secure: true, sameSite: "lax", expirationDate: Math.floor(Date.now() / 1000) + STAYS });
  /** Verlängert eine abgelaufene Anmeldung. false: Es geht nur mit einer neuen Anmeldung. */
  async function fresh(force = false) {
    const d = await read(); if (!d) return false;
    if (!force && (d.tokens.accessToken?.expiresAt ?? 0) * 1000 > Date.now() + 60_000) return true;
    return (renewing ??= (async () => {
      try {
        const r = await net.fetch("https://www.wixapis.com/oauth2/token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: d.tokens.refreshToken.value, grantType: "refresh_token" }), bypassCustomProtocolHandlers: true, signal: AbortSignal.timeout(20_000) });
        if (!r.ok) return false;
        const t = await r.json();
        // Inzwischen ab- oder umgemeldet: die neue Anmeldung nicht überschreiben
        if (mark(await read()) !== mark(d)) return !!(await read());
        await keep({ ...d, tokens: { ...d.tokens, accessToken: { value: t.access_token, expiresAt: Math.floor(Date.now() / 1000) + t.expires_in - 60 }, refreshToken: { value: t.refresh_token || d.tokens.refreshToken.value, role: "member" } } });
        await ses.cookies.flushStore(); await look(); return true;
      } catch { return false; }
    })().finally(() => { renewing = null; }));
  }

  /* ---------- Anfragen der Seiten an den Shop ---------- */
  /** Antwort vom Shop, sonst null, wenn die Anfrage nicht dorthin gehört */
  function answer(request, url) {
    if (!ASK.has(url.pathname) || !["GET", "POST"].includes(request.method)) return null;
    return (async () => {
      await fresh();
      const body = request.method === "POST" ? await request.text() : undefined;
      const r = await ses.fetch(`${SHOP}${url.pathname}${url.search}`, { method: request.method, credentials: "include", redirect: "error", cache: "no-store", headers: { Origin: SHOP, ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, body });
      return new Response(await r.arrayBuffer(), { status: r.status, headers: { "Content-Type": r.headers.get("content-type") ?? "application/json", "Cache-Control": "no-store" } });
    })();
  }

  /* ---------- Fenster ---------- */
  const googleNote = (win) => void dialog.showMessageBox(win, { type: "info", title: "Anmelden", message: "Google lässt die Anmeldung nur im Browser zu.", detail: "Wähle hier „Mit E-Mail-Adresse anmelden“ und nimm dieselbe Adresse wie bei Google. Hast du noch kein Passwort, bekommst du es dort über „Passwort vergessen“." });
  /** Anmeldefenster. Fertig, sobald es bei „Mein Betrieb“ ankommt; true = angemeldet */
  function signIn(parent) {
    if (signing) { signing.win.focus(); return signing.done; }
    const win = new BrowserWindow({ width: 560, height: 780, title: "Anmelden", parent, autoHideMenuBar: true, webPreferences: plain });
    win.on("page-title-updated", (e) => e.preventDefault());
    const arrive = (e, u) => { if (!isApp(u)) return; e?.preventDefault?.(); setImmediate(() => { if (!win.isDestroyed()) win.close(); }); };
    win.webContents.on("will-redirect", (e) => arrive(e, e.url)); win.webContents.on("will-navigate", (e) => arrive(e, e.url)); win.webContents.on("did-navigate", (_e, u) => arrive(null, u));
    const done = new Promise((ok) => win.once("closed", async () => {
      signing = null;
      const d = await read(); if (d) { await keep(d); await ses.cookies.flushStore(); }
      ok(!!(await look()));
    }));
    signing = { win, done };
    void (async () => {
      // Wurde das Konto auf allen Geräten abgemeldet, gilt dieses Gerät erst danach wieder als neu angemeldet
      await ses.fetch(`${SHOP}/api/app`, { method: "POST", credentials: "include", headers: { Origin: SHOP, "Content-Type": "application/json" }, body: '{"art":"anmelden"}' }).catch(() => {});
      if (!win.isDestroyed()) await win.loadURL(`${SHOP}/api/auth/login?returnToUrl=%2Fapp&prompt=login`).catch(() => {});
    })();
    win.webContents.on("did-fail-load", (_e, code, _t, _u, main) => { if (main && code !== -3 && !win.isDestroyed()) { void dialog.showMessageBox({ type: "info", title: "Anmelden", message: "Der Shop ist gerade nicht erreichbar.", detail: "Zum Anmelden brauchst du Internet. Deine Arbeit im Programm läuft ohne weiter." }); win.close(); } });
    return done;
  }
  /** Abmelden: Auf diesem PC bleibt vom Konto nichts zurück. Eigene Papiere und Pläne im CAD bleiben. */
  async function signOut() {
    business?.destroy(); signing?.win.destroy();
    await ses.clearStorageData(); await look();
  }
  function openBusiness(hash = "") {
    const to = `${SHOP}/app${/^#[\w/=-]{1,120}$/.test(hash) ? hash : ""}`;
    if (business && !business.isDestroyed()) { if (business.isMinimized()) business.restore(); business.focus(); if (hash) void business.loadURL(to).catch(() => {}); return; }
    business = new BrowserWindow({ width: 1280, height: 860, minWidth: 900, minHeight: 600, title: "Mein Betrieb", backgroundColor: "#eaf4f9", autoHideMenuBar: true, webPreferences: plain });
    business.on("closed", () => { business = null; });
    void business.loadURL(to).catch(() => {});
  }
  /** Regeln für alle Fenster im Speicher vom Shop. false: gehört nicht dazu */
  function guard(contents) {
    if (contents.session !== ses) return false;
    const win = () => BrowserWindow.fromWebContents(contents), isSigning = () => !!signing && win() === signing.win;
    contents.setWindowOpenHandler(({ url }) => {
      if (GOOGLE(url)) { googleNote(win()); return { action: "deny" }; }
      if (toOwn(url) !== url) { openOwn(toOwn(url)); return { action: "deny" }; }
      if (inShop(url) || url.startsWith(`blob:${SHOP}/`) || (isSigning() && parse(url)?.protocol === "https:")) return { action: "allow", overrideBrowserWindowOptions: { width: 1100, height: 820, autoHideMenuBar: true, webPreferences: { ...plain, plugins: true } } };
      openOutside(url); return { action: "deny" };
    });
    contents.on("will-navigate", (e) => {
      if (GOOGLE(e.url)) { e.preventDefault(); googleNote(win()); return; }
      if (isSigning()) return;
      if (toOwn(e.url) !== e.url) { e.preventDefault(); openOwn(toOwn(e.url)); return; }
      if (isSignIn(e.url) && !/\/logout$/.test(parse(e.url).pathname)) { e.preventDefault(); void signIn(win()).then((ok) => { if (ok) business?.webContents.reload(); }); return; }
      if (!inShop(e.url)) { e.preventDefault(); openOutside(e.url); }
    });
    // In „Mein Betrieb“ ab- oder umgemeldet
    contents.on("did-finish-load", () => { if (!isSigning()) void look(); });
    return true;
  }
  ses.setPermissionRequestHandler((_wc, permission, done, details) => done(["clipboard-sanitized-write", "fullscreen", "media"].includes(permission) && inShop(details.requestingUrl)));
  ses.setPermissionCheckHandler((_wc, permission, origin) => ["clipboard-sanitized-write", "fullscreen", "media"].includes(permission) && inShop(origin));

  /* ---------- Verbindung zu den Seiten ---------- */
  const own = (fn) => (e) => { if (!isOwn(e.senderFrame?.url ?? "")) throw new Error("nicht erlaubt"); return fn(BrowserWindow.fromWebContents(e.sender) ?? undefined); };
  // Die Seiten brauchen den Stand sofort beim Aufbau, deshalb hier ohne Warten
  ipcMain.on("konto:stand", (e) => { e.returnValue = isOwn(e.senderFrame?.url ?? "") ? known ?? "" : ""; });
  ipcMain.handle("konto:anmelden", own(signIn));
  ipcMain.handle("konto:abmelden", own(signOut));
  ipcMain.handle("konto:frisch", own(() => fresh()));
  return { ready: look(), answer, guard, openBusiness, isBusiness: (u) => isApp(u), signIn };
}
module.exports = { setupAccount };
