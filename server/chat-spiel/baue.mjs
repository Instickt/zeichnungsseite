// Setzt Seite und Vorschaubild in den Server ein: node baue.mjs
import { readFileSync as r, writeFileSync as w } from "node:fs";
w("worker.js", r("kern.js", "utf8") + `\nconst BILD = "${r("bild.png").toString("base64")}";\nconst APP = "${r("app.apk").toString("base64")}";\nconst SEITE = ${JSON.stringify(r("seite.html", "utf8"))};\n`);
