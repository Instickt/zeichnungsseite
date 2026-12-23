// Übernimmt die fertig gebaute Webseite (../dist) ins Programm.
// Ob sie zum Programm passt, prüft schon scripts/programm-liste.mjs beim Bauen.
import { cpSync, rmSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, "web");
rmSync(web, { recursive: true, force: true });
// Testseiten (…-test/) gehören nicht ins Programm
const dist = join(here, "..", "dist");
cpSync(dist, web, { recursive: true, filter: (f) => !/^[\w-]+-test$/.test(relative(dist, f)) });
