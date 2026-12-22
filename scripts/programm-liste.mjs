// Update-Liste für das Windows-Programm (desktop/aktualisieren.cjs): alle Dateien der Webseite mit Prüfsumme.
// Läuft als letzter Schritt von `npm run build`.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

/** Erhöhen, wenn die Seiten etwas vom Programm brauchen, das ältere Fassungen nicht können (dann neue Setup-Datei). */
const NEEDS = 1;

const DIR = process.argv[2] ?? "dist";

const sha = (b) => createHash("sha256").update(b).digest("hex");
const files = readdirSync(DIR, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && f.name !== "programm.json")
  .map((f) => relative(DIR, join(f.parentPath, f.name)).replaceAll("\\", "/")).sort()
  .map((path) => { const b = readFileSync(join(DIR, path)); return { path, size: b.length, sha256: sha(b) }; });
const version = sha(files.map((f) => `${f.path} ${f.sha256}`).join("\n")).slice(0, 16);
writeFileSync(join(DIR, "programm.json"), JSON.stringify({ format: "bkbcadx-programm", needs: NEEDS, version, built: Date.now(), files }));
console.log(`Update-Liste: ${files.length} Dateien, Stand ${version}.`);
