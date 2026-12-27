// Fester Kern der Setup-Datei. Er sucht den neuesten vollständigen Stand und startet daraus das Programm (<Stand>/programm/main.cjs).
// Dadurch kommen auch Menü, Fenster und Ladebild als Update; eine neue Setup-Datei braucht nur dieser Kern oder ein neues Electron.
// Startet ein neuer Stand nicht, wird er gesperrt und der vorige genommen. Deshalb hier so wenig wie möglich ändern.
const { app } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

/** Was dieser Kern kann (Gegenstück: NEEDS in scripts/programm-liste.mjs) */
const LEVEL = 1;
const MAX_TOTAL = 300 * 1024 * 1024, MAX_TRIES = 2;
/** Startdatei und Startseite. „Mein Studium“ hat denselben Kern und nennt seine eigenen in studium/package.json. */
const { start: MAIN = "programm/main.cjs", seite: PAGE = "index.html" } = require("./package.json").programm ?? {};
const SAFE_PATH = /^(?!.*(?:^|\/)\.)[\w.\-/ ]+$/, VERSION = /^[0-9a-f]{16}$/;

/** Liste prüfen; alles Unerwartete gilt als „kein Update“ */
function readList(raw) {
  const ok = raw && raw.format === "bkbcadx-programm" && VERSION.test(raw.version) && Number.isFinite(raw.built) && Number.isInteger(raw.needs) && Array.isArray(raw.files)
    && raw.files.length > 0 && raw.files.length < 5000
    && raw.files.every((f) => typeof f.path === "string" && SAFE_PATH.test(f.path) && !f.path.startsWith("/") && Number.isInteger(f.size) && f.size >= 0 && /^[0-9a-f]{64}$/.test(f.sha256))
    && raw.files.reduce((n, f) => n + f.size, 0) < MAX_TOTAL
    && [PAGE, MAIN].every((p) => raw.files.some((f) => f.path === p));
  return ok ? raw : null;
}
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };
/** Vollständiger Stand in einem Ordner? */
function installed(dir) {
  try {
    const list = readList(readJson(path.join(dir, "programm.json")));
    return list && list.needs <= LEVEL && list.files.every((f) => fs.statSync(path.join(dir, f.path)).size === f.size) ? { dir, list } : null;
  } catch { return null; }
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  const bundled = path.join(__dirname, "web"), root = path.join(app.getPath("userData"), "web");
  const tryFile = path.join(root, "versuch.json"), blockFile = path.join(root, "gesperrt.json"), usedFile = path.join(root, "zuletzt.json");
  fs.mkdirSync(root, { recursive: true });
  const blocked = new Set([readJson(blockFile)].flat().filter((v) => typeof v === "string"));
  const block = (version) => { blocked.add(version); fs.writeFileSync(blockFile, JSON.stringify([...blocked].slice(-20))); };

  const own = installed(bundled) ?? { dir: bundled, list: null };
  const found = fs.readdirSync(root).filter((n) => VERSION.test(n) && !blocked.has(n)).map((n) => installed(path.join(root, n)))
    .filter((s) => s && s.list.built > (own.list?.built ?? 0)).sort((a, b) => b.list.built - a.list.built);
  const open = readJson(tryFile);

  for (const stand of [...found, own]) {
    const version = stand.list?.version ?? "";
    if (stand !== own) {
      // Zählt, bis das Programm meldet, dass seine Startseite steht (confirm)
      const tries = open?.version === version ? open.tries : 0;
      if (tries >= MAX_TRIES) { block(version); continue; }
      fs.writeFileSync(tryFile, JSON.stringify({ version, tries: tries + 1 }));
    }
    const before = readJson(usedFile);
    try {
      require(path.join(stand.dir, MAIN))({
        level: LEVEL, bundled, root, web: stand.dir, list: stand.list, readList, blocked,
        /** erster Start mit diesem Stand nach einem Update */
        fresh: !!before && before !== version,
        confirm() {
          fs.rmSync(tryFile, { force: true });
          fs.writeFileSync(usedFile, JSON.stringify(version));
          for (const n of fs.readdirSync(root)) if (VERSION.test(n.slice(0, 16)) && path.join(root, n) !== stand.dir) fs.rmSync(path.join(root, n), { recursive: true, force: true });
        },
      });
      break;
    } catch (e) {
      if (stand === own) throw e;
      console.error("Stand startet nicht:", version, e);
      block(version);
    }
  }
}
