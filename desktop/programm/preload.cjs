// Schmale Verbindung zwischen den Seiten und dem Programm (Gegenstück: src/desktop.ts)
const { contextBridge, ipcRenderer, webUtils } = require("electron");
if (location.origin === "https://instickt.github.io" && location.pathname.startsWith("/zeichnungsseite/")) {
  /** Wer ist mit dem Shop-Konto angemeldet? Nur ein Zeichen dafür, nie die Zugangsdaten (konto.cjs) */
  let key = ipcRenderer.sendSync("konto:stand");
  const changed = new Set();
  /** Früher verband ein Code dieses Gerät mit dem Konto. Mit der Anmeldung braucht es ihn nicht mehr, und nach dem Abmelden darf er nicht weitergelten. */
  const dropCode = () => {
    const K = "bkbcadx-konto-schluessel", code = key && localStorage.getItem(K);
    if (!code) return;
    localStorage.removeItem(K);
    void fetch("https://www.shop-bkb.de/api/app-mappe", { method: "POST", credentials: "omit", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ art: "trennen", schluessel: code }) }).catch(() => { /* in „Mein Betrieb“ lässt es sich auch von Hand trennen */ });
  };
  dropCode();
  ipcRenderer.on("konto:neu", (_e, now) => { key = now; dropCode(); for (const fn of changed) fn(); });
  const call = (name) => (arg) => ipcRenderer.invoke(`projekte:${name}`, arg);
  contextBridge.exposeInMainWorld("bkbDesktop", {
    list: call("list"), open: call("open"), details: call("details"), openFile: call("openFile"), showFile: call("showFile"), showFolder: call("showFolder"),
    remove: call("remove"), pending: call("pending"), idFor: call("idFor"),
    keep: (data) => ipcRenderer.send("projekte:keep", data),
    picture: (data) => ipcRenderer.send("projekte:picture", data),
    pathOf: (file) => webUtils.getPathForFile(file),
    onSaved: (fn) => { ipcRenderer.on("projekte:saved", (_e, path) => fn(path)); },
    onChanged: (fn) => { ipcRenderer.on("projekte:changed", () => fn()); },
    account: {
      key: () => key,
      signIn: () => ipcRenderer.invoke("konto:anmelden"),
      signOut: () => ipcRenderer.invoke("konto:abmelden"),
      fresh: () => ipcRenderer.invoke("konto:frisch"),
      onChange: (fn) => { changed.add(fn); },
    },
  });

  /* ---------- Update-Anzeige: in jedem Bereich gleich, deshalb hier und nicht in den Seiten ---------- */
  const TEXT = {
    laedt: ["Update wird geladen", "Du kannst weiterarbeiten."],
    bereit: ["Update verfügbar", "Bitte bald installieren: Updates beheben auch Fehler, ohne sie kann es zu Einschränkungen im Programm kommen. Das Programm startet dafür kurz neu, deine Projekte bleiben erhalten."],
    setup: ["Neue Fassung des Programms", "Dafür brauchst du einmal eine neue Setup-Datei."],
    startet: ["Update wird installiert", "Das Programm startet gleich neu."],
    installiert: ["Update installiert", "Was neu ist, steht auf der Startseite unter „Letztes Update“."],
  };
  // Dieselbe Anzeige in „Mein Studium“ (studium.cjs), nur mit passenden Worten und Farben
  const STUDIUM = process.argv.includes("--mein-studium");
  if (STUDIUM) {
    TEXT.laedt[1] = "Du kannst weiterschreiben.";
    TEXT.bereit[1] = "Das Programm startet dafür kurz neu. Deine Arbeit bleibt erhalten.";
    TEXT.installiert[1] = "";
  }
  const CSS = `:host { all: initial; position: fixed; width: 0; height: 0; right: 0; bottom: 0; z-index: 2147483000; }
    .k { position: fixed; right: 20px; bottom: 20px; box-sizing: border-box; width: 340px; padding: 16px 18px; border-radius: 14px; background: #1f252c; color: #fff;
      border: 1px solid #4a90d9; box-shadow: 0 14px 40px rgba(0, 0, 0, .45); font: 14px/1.45 "Inter", "Segoe UI", system-ui, sans-serif; animation: k .3s ease-out; }
    @keyframes k { from { opacity: 0; transform: translateY(12px); } }
    b { display: block; font-size: 15px; } p { margin: 3px 0 0; color: #c3c9d1; }
    .linie { height: 4px; margin-top: 12px; border-radius: 2px; background: #333d48; overflow: hidden; } .linie i { display: block; height: 100%; background: #4a90d9; transition: width .2s; }
    ul { margin: 10px 0 0; padding: 0 0 0 18px; color: #fff; } li { margin: 3px 0; }
    .do { display: flex; gap: 8px; margin-top: 14px; }
    button { font: inherit; font-weight: 700; min-height: 38px; padding: 0 16px; border-radius: 9px; border: 1px solid #4b5560; background: transparent; color: #fff; cursor: pointer; }
    button.ja { background: #2f6fb0; border-color: #2f6fb0; } button:hover { filter: brightness(1.15); } button:focus-visible { outline: 2px solid #8cc4ff; outline-offset: 2px; }
    .k.wichtig { background: #ffb020; color: #1c1300; border-color: #ffd27a; box-shadow: 0 14px 40px rgba(0, 0, 0, .45), 0 0 0 4px rgba(255, 176, 32, .25); }
    .wichtig p { color: #3a2900; } .wichtig ul { color: #1c1300; font-weight: 600; } .wichtig button { border-color: #6b4c00; color: #1c1300; } .wichtig button.ja { background: #1c1300; border-color: #1c1300; color: #fff; }
    .wichtig button:focus-visible { outline-color: #1c1300; }
    .k.klein { width: auto; padding: 0; border-radius: 99px; } .klein button { min-height: 34px; padding: 0 14px; border: 0; border-radius: 99px; }
    ${STUDIUM ? ".k { background: #1f4d40; border-color: #cfe5da; } p { color: #dcebe4; } .linie i { background: #e08a2b; } button.ja { background: #e08a2b; border-color: #e08a2b; }" : ""}
    @media print { .k { display: none; } }`;
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  let host = null, box = null;
  const show = ({ state, percent, later, news = [] }) => {
    const text = TEXT[state];
    if (!text || (later && state !== "bereit")) { host?.remove(); host = null; return; }
    if (!host) {
      host = el("div", { id: "programm-update" });
      const root = host.attachShadow({ mode: "open" });
      box = el("div", { className: "k" });
      box.setAttribute("role", "status");
      root.append(el("style", { textContent: CSS }), box);
      document.documentElement.append(host);
    }
    box.className = `k${state === "bereit" ? " wichtig" : ""}${later ? " klein" : ""}`;
    // Nach „Später“ bleibt ein kleiner Knopf als Erinnerung
    if (later) { box.replaceChildren(el("button", { type: "button", id: "wieder", textContent: "Update verfügbar", onclick: () => show({ state, percent, news }) })); return; }
    const parts = [el("b", { textContent: text[0] }), el("p", { textContent: text[1] })];
    if (state === "laedt") { const i = el("i"); i.style.width = `${percent}%`; parts.push(el("div", { className: "linie" }, i)); }
    const TOP = 3;
    if ((state === "bereit" || state === "installiert") && news.length) parts.splice(1, 0, el("ul", {}, ...news.slice(0, TOP).map((t) => el("li", { textContent: t })), ...(news.length > TOP ? [el("li", { textContent: `und ${news.length - TOP} weitere` })] : [])));
    if (state === "bereit") parts.push(el("div", { className: "do" },
      el("button", { type: "button", className: "ja", id: "jetzt", textContent: "Jetzt installieren", onclick: () => { show({ state: "startet" }); setTimeout(() => void ipcRenderer.invoke("programm:restart"), 600); } }),
      el("button", { type: "button", id: "spaeter", textContent: "Später", onclick: () => void ipcRenderer.invoke("programm:later") })));
    if (state === "setup") parts.push(el("div", { className: "do" }, el("button", { type: "button", id: "spaeter", textContent: "OK", onclick: () => void ipcRenderer.invoke("programm:later") })));
    box.replaceChildren(...parts);
    if (state === "installiert") setTimeout(() => { if (box?.firstChild?.textContent === TEXT.installiert[0]) show({}); }, 11_000); // ein Teil davon liegt noch unter dem Ladebild
  };
  ipcRenderer.on("programm:update", (_e, info) => show(info));
  addEventListener("DOMContentLoaded", () => { void ipcRenderer.invoke("programm:update").then(show); });
}
