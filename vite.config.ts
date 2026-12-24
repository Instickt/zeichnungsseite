import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  // relative Pfade: funktioniert auch in Unterordnern (z. B. GitHub Pages)
  base: "./",
  build: {
    rollupOptions: {
      input: { home: resolve(__dirname, "index.html"), main: resolve(__dirname, "zeichnen.html"), planung: resolve(__dirname, "planung.html"), kuehllast: resolve(__dirname, "kuehllast.html"), struktur: resolve(__dirname, "struktur.html"), baugruppe: resolve(__dirname, "baugruppe.html"), ansicht: resolve(__dirname, "ansicht.html"), besprechung: resolve(__dirname, "besprechung.html"), lieferant: resolve(__dirname, "lieferant.html"), konfigurator: resolve(__dirname, "konfigurator.html"), angebot: resolve(__dirname, "lieferanten-angebot.html") },
    },
  },
});
