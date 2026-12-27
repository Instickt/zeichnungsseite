// Update-Liste für das Windows-Programm (desktop/aktualisieren.cjs): alle Dateien der Webseite mit Prüfsumme.
// `news` sagt dem Programm, was ein Update bringt („Update verfügbar“).
// Testseiten in Ordnern …-test/ kommen nicht ins Programm.
// Das Programm selbst (desktop/programm/) kommt mit in die Webseite, damit auch Menü und Fenster als Update ankommen.
// Läuft als letzter Schritt von `npm run build`.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { HOTFIX, NEWS } from "../src/home/news.ts";

/** Erhöhen, wenn die Seiten etwas vom Kern (desktop/start.cjs, Electron) brauchen, das ältere Setup-Dateien nicht können (dann neue Setup-Datei). */
const NEEDS = 1;

const DIR = process.argv[2] ?? "dist";
if (!process.argv[2]) { rmSync("dist/programm", { recursive: true, force: true }); cpSync("desktop/programm", "dist/programm", { recursive: true }); }

const sha = (b) => createHash("sha256").update(b).digest("hex");
const files = readdirSync(DIR, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && f.name !== "programm.json")
  .map((f) => relative(DIR, join(f.parentPath, f.name)).replaceAll("\\", "/")).filter((path) => !/^[\w-]+-test\//.test(path)).sort()
  .map((path) => { const b = readFileSync(join(DIR, path)); return { path, size: b.length, sha256: sha(b) }; });

// Was das Programm nicht annehmen würde, fällt hier beim Bauen auf und nicht erst, wenn keine Updates mehr ankommen
const problems = files.filter((f) => !/^(?!.*(?:^|\/)\.)[\w.\-/ ]+$/.test(f.path)).map((f) => `${f.path}: Dateiname nur mit Buchstaben ohne Umlaute, Ziffern, Punkt, Binde- und Unterstrich`);
for (const { path } of files) if (/^[^/]+\.html$/.test(path) && !readFileSync(join(DIR, path), "utf8").includes("/[?&]desktop\\b/.test(q)")) problems.push(`${path}: Umschalter für die PC-Ansicht fehlt im <head> (Vorlage: index.html)`);
for (const { path } of files) if (/^[^/]+\.html$/.test(path) && !readFileSync(join(DIR, path), "utf8").includes("bkb-umgezogen")) problems.push(`${path}: Weiterleitung von der alten Adresse fehlt (scripts/umzug.js, braucht <meta charset> im <head>)`);
for (const { path } of files) if (/^programm\/.*\.cjs$/.test(path) && spawnSync(process.execPath, ["--check", join(DIR, path)]).status) problems.push(`${path}: Schreibfehler im Programm, „node --check“ zeigt die Stelle`);
if (files.reduce((n, f) => n + f.size, 0) > 250 * 1024 * 1024) problems.push("Alle Dateien zusammen über 250 MB");
if (problems.length) { console.error(`Passt nicht ins Windows-Programm:\n${problems.join("\n")}`); process.exit(1); }

const version = sha(files.map((f) => `${f.path} ${f.sha256}`).join("\n")).slice(0, 16);
writeFileSync(join(DIR, "programm.json"), JSON.stringify({ format: "bkbcadx-programm", needs: NEEDS, version, built: Date.now(), news: [...NEWS.map((n) => n.title), HOTFIX.title], files }));
console.log(`Update-Liste: ${files.length} Dateien, Stand ${version}.`);
