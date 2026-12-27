import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export default defineConfig({
  // relative Pfade: funktioniert auch in Unterordnern (z. B. GitHub Pages)
  base: "./",
  // Alte Adresse: weiter in den Shop, noch bevor die Seite etwas lädt
  plugins: [{
    name: "umzug", apply: "build",
    // erst nach der Zeichensatz-Angabe, die muss ganz am Anfang der Datei stehen
    transformIndexHtml: (html) => html.replace(/<meta charset=[^>]*>/i, (m) => `${m}\n    <script>\n${readFileSync(resolve(__dirname, "scripts/umzug.js"), "utf8")}    </script>`),
  }],
  build: {
    rollupOptions: {
      input: { home: resolve(__dirname, "index.html"), main: resolve(__dirname, "zeichnen.html"), planung: resolve(__dirname, "planung.html"), kuehllast: resolve(__dirname, "kuehllast.html"), struktur: resolve(__dirname, "struktur.html"), baugruppe: resolve(__dirname, "baugruppe.html"), ansicht: resolve(__dirname, "ansicht.html"), besprechung: resolve(__dirname, "besprechung.html"), lieferant: resolve(__dirname, "lieferant.html"), konfigurator: resolve(__dirname, "konfigurator.html"), angebot: resolve(__dirname, "lieferanten-angebot.html") },
    },
  },
});
