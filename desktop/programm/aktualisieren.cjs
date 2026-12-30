// Automatische Updates: Das Programm vergleicht sich mit der Webseite, lädt geänderte Dateien im Hintergrund und prüft jede
// Prüfsumme. Danach zeigt es „Jetzt installieren“ (preload.cjs); ohne Klick gilt der neue Stand beim nächsten Start.
// Ablage: <Benutzerdaten>/web/<Stand>, darin die Seiten und unter programm/ das Programm selbst. Auswahl beim Start: start.cjs.
const { net } = require("electron");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const FIRST_CHECK = 8_000, CHECK_EVERY = 60 * 60 * 1000;
/** Wurde das Laden gestört, geht es bald weiter statt erst in einer Stunde. Schon geladene Dateien bleiben dafür liegen. */
const RETRY = [30_000, 60_000, 5 * 60_000, 10 * 60_000];
const sha = (b) => createHash("sha256").update(b).digest("hex");

/** `core` kommt aus start.cjs: laufender Stand, Prüfung der Liste und gesperrte Stände. `listFile`: Update-Liste auf der Webseite */
function setupUpdates({ core, base, onState, listFile = "programm.json" }) {
  const { root, readList, level, blocked } = core, active = { dir: core.web, list: core.list };

  /** "aktuell" | "laedt" | "bereit" (nach Neustart) | "setup" (neue Setup-Datei nötig) | "offline" */
  let state = "aktuell", ready = "", running = null, percent = 0, failed = 0, again = null;
  const set = (s, p = 0) => { if (s === state && p === percent) return; state = s; percent = p; onState(s, p); };
  /** Was der neue Stand gegenüber dem laufenden bringt (Überschriften aus „Was ist neu?“ und dem Hotfix-Kasten) */
  let news = [];
  const titles = (list) => (Array.isArray(list?.news) ? list.news.filter((t) => typeof t === "string" && t.length < 200) : []);
  const get = async (file, version) => {
    const r = await net.fetch(`${base}${file.split("/").map(encodeURIComponent).join("/")}?stand=${version}`, { cache: "no-store", bypassCustomProtocolHandlers: true });
    if (!r.ok) throw new Error(`${file}: ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  };

  const disturbed = () => {
    set(ready ? "bereit" : "offline");
    clearTimeout(again);
    if (failed < RETRY.length) again = setTimeout(check, RETRY[failed++]);
  };

  async function load() {
    let list;
    try { list = readList(JSON.parse((await get(listFile, Date.now())).toString("utf8"))); } catch { disturbed(); return; }
    // Änderung auf der Webseite zurückgenommen: der laufende Stand ist wieder der richtige
    if (list && ready && list.version === active.list?.version && list.built > active.list.built) {
      fs.rmSync(path.join(root, ready), { recursive: true, force: true });
      ready = ""; set("aktuell"); return;
    }
    const have = ready || active.list?.version;
    if (!list || list.version === have || blocked.has(list.version) || list.built <= (active.list?.built ?? 0)) { set(ready ? "bereit" : "aktuell"); return; }
    if (list.needs > level) { set("setup"); return; }
    set("laedt");
    const dir = path.join(root, list.version), temp = `${dir}.neu`;
    try {
      // Reste anderer Stände weg, der angefangene Stand geht weiter
      for (const n of fs.readdirSync(root)) if (n.endsWith(".neu") && path.join(root, n) !== temp) fs.rmSync(path.join(root, n), { recursive: true, force: true });
      const known = new Map((active.list?.files ?? []).map((f) => [f.sha256, f.path]));
      const total = list.files.reduce((n, f) => n + f.size, 0) || 1;
      let done = 0;
      for (const f of list.files) {
        const to = path.join(temp, f.path), kept = await fs.promises.readFile(to).catch(() => null);
        if (kept && sha(kept) === f.sha256) { done += f.size; set("laedt", Math.floor((done / total) * 100)); continue; }
        let data = known.has(f.sha256) ? await fs.promises.readFile(path.join(active.dir, known.get(f.sha256))) : null;
        if (!data || sha(data) !== f.sha256) data = await get(f.path, list.version);
        // Webseite wird gerade neu veröffentlicht oder die Leitung ist gestört: später noch einmal
        if (sha(data) !== f.sha256) throw new Error(`${f.path}: Prüfsumme`);
        await fs.promises.mkdir(path.dirname(to), { recursive: true });
        await fs.promises.writeFile(to, data);
        done += f.size;
        set("laedt", Math.floor((done / total) * 100));
      }
      await fs.promises.writeFile(path.join(temp, "programm.json"), JSON.stringify(list));
      fs.rmSync(dir, { recursive: true, force: true });
      fs.renameSync(temp, dir);
      ready = list.version; failed = 0;
      const had = titles(active.list);
      news = had.length ? titles(list).filter((t) => !had.includes(t)) : [];
      set("bereit");
    } catch (e) {
      console.error("Update:", e.message);
      disturbed();
    }
  }
  const check = () => (running ??= load().finally(() => { running = null; }));
  setTimeout(check, FIRST_CHECK);
  setInterval(() => { failed = 0; void check(); }, CHECK_EVERY);
  return { built: active.list?.built ?? 0, check, get state() { return state; }, get percent() { return percent; }, get news() { return news; } };
}
module.exports = { setupUpdates };
