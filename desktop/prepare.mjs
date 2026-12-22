// Übernimmt die fertig gebaute Webseite (../dist) ins Programm.
// Die Desktop-Ansicht erzwingt main.cjs beim Ausliefern; hier wird nur geprüft, dass die Stelle dafür noch da ist.
import { cpSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, "web");
rmSync(web, { recursive: true, force: true });
cpSync(join(here, "..", "dist"), web, { recursive: true });

const SWITCH = "/[?&]desktop\\b/.test(q)";
const pages = readdirSync(web).filter((f) => f.endsWith(".html"));
for (const f of pages) {
  if (!readFileSync(join(web, f), "utf8").includes(SWITCH)) throw new Error(`${f}: Umschalter für die Desktop-Ansicht nicht gefunden`);
}
console.log(`${pages.length} Seiten ins Programm übernommen.`);
