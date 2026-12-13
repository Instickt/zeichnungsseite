// Führt alle Browser-Prüfungen nacheinander aus. Voraussetzung: `npm run dev` läuft (Port 5173)
// oder APP_URL zeigt auf eine laufende Version (z. B. `npm run preview` -> http://localhost:4173/).
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
const files = readdirSync("tests/e2e").filter((f) => /^step\d+b?\.mjs$/.test(f)).sort();
let failed = 0;
for (const f of files) {
  if (f === "step6b.mjs" && process.env.APP_URL) continue; // Betreiber-Seite gibt es nur im Entwicklungsserver
  console.log(`\n== ${f} ==`);
  try {
    console.log(execFileSync("node", [`tests/e2e/${f}`], { encoding: "utf8" }).trim());
  } catch (e) {
    failed++;
    console.log((e.stdout ?? "").trim(), (e.stderr ?? "").trim());
  }
}
console.log(failed ? `\n${failed} Prüfdatei(en) mit Fehlern.` : "\nAlle Browser-Prüfungen bestanden.");
process.exit(failed ? 1 : 0);
