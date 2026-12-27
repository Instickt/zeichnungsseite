// Übernimmt die fertig gebaute Webseite (../dist) ins Programm.
// Ob sie zum Programm passt, prüft schon scripts/programm-liste.mjs beim Bauen.
import { cpSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, "web");
rmSync(web, { recursive: true, force: true });
// Testseiten (…-test/) gehören nicht ins Programm
const dist = join(here, "..", "dist");
cpSync(dist, web, { recursive: true, filter: (f) => !/^[\w-]+-test$/.test(relative(dist, f)) });

// „Mein Studium“ (studium/): derselbe Kern, aber nur die Dateien aus seiner eigenen Liste
const studium = join(here, "studium"), own = join(studium, "web");
rmSync(own, { recursive: true, force: true });
for (const { path } of JSON.parse(readFileSync(join(dist, "studium", "programm.json"), "utf8")).files) cpSync(join(dist, path), join(own, path));
cpSync(join(dist, "studium", "programm.json"), join(own, "programm.json"));
cpSync(join(here, "start.cjs"), join(studium, "start.cjs"));
