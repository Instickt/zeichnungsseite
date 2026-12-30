// Update-Liste für das Windows-Programm (desktop/aktualisieren.cjs): alle Dateien der Webseite mit Prüfsumme.
// `news` sagt dem Programm, was ein Update bringt („Update verfügbar“).
// Testseiten in Ordnern …-test/ und der Raumplan zum Zeigen (vermessungsraum/) kommen nicht ins Programm.
// Das Programm selbst (desktop/programm/) kommt mit in die Webseite, damit auch Menü und Fenster als Update ankommen.
// Läuft als letzter Schritt von `npm run build`.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, posix, relative } from "node:path";
import { HOTFIX, NEWS } from "../src/home/news.ts";
import { NEUES } from "../src/studium/neues.ts";

/** Erhöhen, wenn die Seiten etwas vom Kern (desktop/start.cjs, Electron) brauchen, das ältere Setup-Dateien nicht können (dann neue Setup-Datei). */
const NEEDS = 1;

const DIR = process.argv[2] ?? "dist";
if (!process.argv[2]) { rmSync("dist/programm", { recursive: true, force: true }); cpSync("desktop/programm", "dist/programm", { recursive: true }); }

const sha = (b) => createHash("sha256").update(b).digest("hex");
const files = readdirSync(DIR, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && f.name !== "programm.json")
  .map((f) => relative(DIR, join(f.parentPath, f.name)).replaceAll("\\", "/")).filter((path) => !/^([\w-]+-test|vermessungsraum)\//.test(path)).sort()
  .map((path) => { const b = readFileSync(join(DIR, path)); return { path, size: b.length, sha256: sha(b) }; });

// Was das Programm nicht annehmen würde, fällt hier beim Bauen auf und nicht erst, wenn keine Updates mehr ankommen
const problems = files.filter((f) => !/^(?!.*(?:^|\/)\.)[\w.\-/ ]+$/.test(f.path)).map((f) => `${f.path}: Dateiname nur mit Buchstaben ohne Umlaute, Ziffern, Punkt, Binde- und Unterstrich`);
for (const { path } of files) if (/^[^/]+\.html$/.test(path) && !readFileSync(join(DIR, path), "utf8").includes("/[?&]desktop\\b/.test(q)")) problems.push(`${path}: Umschalter für die PC-Ansicht fehlt im <head> (Vorlage: index.html)`);
for (const { path } of files) if (/^[^/]+\.html$/.test(path) && !readFileSync(join(DIR, path), "utf8").includes("bkb-umgezogen")) problems.push(`${path}: Weiterleitung von der alten Adresse fehlt (scripts/umzug.js, braucht <meta charset> im <head>)`);
for (const { path } of files) if (/^programm\/.*\.cjs$/.test(path) && spawnSync(process.execPath, ["--check", join(DIR, path)]).status) problems.push(`${path}: Schreibfehler im Programm, „node --check“ zeigt die Stelle`);
if (files.reduce((n, f) => n + f.size, 0) > 250 * 1024 * 1024) problems.push("Alle Dateien zusammen über 250 MB");
if (problems.length) { console.error(`Passt nicht ins Windows-Programm:\n${problems.join("\n")}`); process.exit(1); }

const write = (file, news, own) => {
  const version = sha(own.map((f) => `${f.path} ${f.sha256}`).join("\n")).slice(0, 16);
  writeFileSync(join(DIR, file), JSON.stringify({ format: "bkbcadx-programm", needs: NEEDS, version, built: Date.now(), news, files: own }));
  console.log(`Update-Liste ${file}: ${own.length} Dateien, Stand ${version}.`);
};
write("programm.json", [...NEWS.map((n) => n.title), HOTFIX.title], files);

// „Mein Studium“ ist ein eigenes Programm (desktop/studium/): nur seine Seite und alles, was sie lädt
if (existsSync(join(DIR, "studium.html"))) {
  const byPath = new Map(files.map((f) => [f.path, f])), need = new Set(["studium.html", ...["studium", "aktualisieren", "konto", "preload", "rechtschreibung"].map((n) => `programm/${n}.cjs`), ...files.filter((f) => f.path.startsWith("studium/")).map((f) => f.path)]);
  for (const path of need) {
    if (!byPath.has(path)) { console.error(`Mein Studium: ${path} fehlt.`); process.exit(1); }
    if (!/\.(html|js|mjs|css)$/.test(path)) continue;
    for (const [m] of readFileSync(join(DIR, path), "utf8").matchAll(/[\w./-]+\.(?:js|mjs|css|woff2?|ttf|otf|wasm|png|svg|webp|json|txt)\b/g))
      for (const to of [posix.join(posix.dirname(path), m), posix.normalize(m)]) if (byPath.has(to)) need.add(to);
  }
  write("studium/programm.json", NEUES, files.filter((f) => need.has(f.path)));
}
