// Automatische Updates der Seiten: Das Programm vergleicht sich mit der Webseite, lädt geänderte Dateien im Hintergrund,
// prüft jede Prüfsumme und nimmt den neuen Stand beim nächsten Start. Ohne Internet bleibt der letzte Stand.
// Ablage: <Benutzerdaten>/web/<Stand>. Änderungen an der Hülle selbst (Menü, Fenster) brauchen eine neue Setup-Datei.
const { app, net } = require("electron");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

/** Was diese Hülle kann (Gegenstück: NEEDS in scripts/programm-liste.mjs) */
const LEVEL = 1;
const FIRST_CHECK = 8_000, CHECK_EVERY = 4 * 60 * 60 * 1000, MAX_TOTAL = 300 * 1024 * 1024;
const SAFE_PATH = /^(?!.*(?:^|\/)\.)[\w.\-/ ]+$/;

const sha = (b) => createHash("sha256").update(b).digest("hex");

/** Liste prüfen; alles Unerwartete gilt als „kein Update“ */
function readList(raw) {
  const ok = raw && raw.format === "bkbcadx-programm" && /^[0-9a-f]{16}$/.test(raw.version) && Number.isFinite(raw.built) && Number.isInteger(raw.needs) && Array.isArray(raw.files)
    && raw.files.length > 0 && raw.files.length < 5000
    && raw.files.every((f) => typeof f.path === "string" && SAFE_PATH.test(f.path) && !f.path.startsWith("/") && Number.isInteger(f.size) && f.size >= 0 && /^[0-9a-f]{64}$/.test(f.sha256))
    && raw.files.reduce((n, f) => n + f.size, 0) < MAX_TOTAL
    && raw.files.some((f) => f.path === "index.html");
  return ok ? raw : null;
}
/** Vollständiger Stand in einem Ordner? */
function installed(dir) {
  try {
    const list = readList(JSON.parse(fs.readFileSync(path.join(dir, "programm.json"), "utf8")));
    return list && list.needs <= LEVEL && list.files.every((f) => fs.statSync(path.join(dir, f.path)).size === f.size) ? { dir, list } : null;
  } catch { return null; }
}

function setupUpdates({ bundled, base, onState }) {
  const root = path.join(app.getPath("userData"), "web");
  fs.mkdirSync(root, { recursive: true });
  const own = installed(bundled) ?? { dir: bundled, list: null };
  // neuester vollständiger Stand: geladen oder aus der Setup-Datei
  let active = own;
  for (const name of fs.readdirSync(root)) {
    const found = /^[0-9a-f]{16}$/.test(name) ? installed(path.join(root, name)) : null;
    if (found && found.list.built > (active.list?.built ?? 0)) active = found;
  }
  for (const name of fs.readdirSync(root)) if (path.join(root, name) !== active.dir) fs.rmSync(path.join(root, name), { recursive: true, force: true });

  /** "aktuell" | "laedt" | "bereit" (nach Neustart) | "setup" (neue Setup-Datei nötig) | "offline" */
  let state = "aktuell", ready = "", running = null;
  const set = (s) => { state = s; onState(s); };
  const get = async (file, version) => {
    const r = await net.fetch(`${base}${file.split("/").map(encodeURIComponent).join("/")}?stand=${version}`, { cache: "no-store", bypassCustomProtocolHandlers: true });
    if (!r.ok) throw new Error(`${file}: ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  };

  async function load() {
    let list;
    try { list = readList(JSON.parse((await get("programm.json", Date.now())).toString("utf8"))); } catch { set(ready ? "bereit" : "offline"); return; }
    // Änderung auf der Webseite zurückgenommen: der laufende Stand ist wieder der richtige
    if (list && ready && list.version === active.list?.version && list.built > active.list.built) {
      fs.rmSync(path.join(root, ready), { recursive: true, force: true });
      ready = ""; set("aktuell"); return;
    }
    const have = ready || active.list?.version;
    if (!list || list.version === have || list.built <= (active.list?.built ?? 0)) { set(ready ? "bereit" : "aktuell"); return; }
    if (list.needs > LEVEL) { set("setup"); return; }
    set("laedt");
    const dir = path.join(root, list.version), temp = `${dir}.neu`;
    try {
      fs.rmSync(temp, { recursive: true, force: true });
      const known = new Map((active.list?.files ?? []).map((f) => [f.sha256, f.path]));
      for (const f of list.files) {
        let data = known.has(f.sha256) ? await fs.promises.readFile(path.join(active.dir, known.get(f.sha256))) : null;
        if (!data || sha(data) !== f.sha256) data = await get(f.path, list.version);
        // Webseite wird gerade neu veröffentlicht oder die Leitung ist gestört: später noch einmal
        if (sha(data) !== f.sha256) throw new Error(`${f.path}: Prüfsumme`);
        const to = path.join(temp, f.path);
        await fs.promises.mkdir(path.dirname(to), { recursive: true });
        await fs.promises.writeFile(to, data);
      }
      await fs.promises.writeFile(path.join(temp, "programm.json"), JSON.stringify(list));
      fs.rmSync(dir, { recursive: true, force: true });
      fs.renameSync(temp, dir);
      ready = list.version;
      set("bereit");
    } catch (e) {
      console.error("Update:", e.message);
      fs.rmSync(temp, { recursive: true, force: true });
      set(ready ? "bereit" : "offline");
    }
  }
  const check = () => (running ??= load().finally(() => { running = null; }));
  setTimeout(check, FIRST_CHECK);
  setInterval(check, CHECK_EVERY);
  return { dir: active.dir, built: active.list?.built ?? 0, check, get state() { return state; } };
}
module.exports = { setupUpdates, readList };
