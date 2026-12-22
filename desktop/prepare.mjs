// Übernimmt die fertig gebaute Webseite (../dist) ins Programm.
// Am PC gilt immer die Desktop-Ansicht, auch bei Laptops mit Touch-Bildschirm oder großem Zoom.
import { cpSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, "web");
rmSync(web, { recursive: true, force: true });
cpSync(join(here, "..", "dist"), web, { recursive: true });

const SWITCH = "/[?&]desktop\\b/.test(q)";
const pages = readdirSync(web).filter((f) => f.endsWith(".html"));
for (const f of pages) {
  const html = readFileSync(join(web, f), "utf8");
  if (!html.includes(SWITCH)) throw new Error(`${f}: Umschalter für die Desktop-Ansicht nicht gefunden`);
  writeFileSync(join(web, f), html.replaceAll(SWITCH, "true"));
}
console.log(`${pages.length} Seiten ins Programm übernommen.`);
