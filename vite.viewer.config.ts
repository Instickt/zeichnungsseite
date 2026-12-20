// Zweiter Build: Kundenansicht als eine einzige Datei (für „…-3D-Ansicht.html“, öffnet ohne Internet).
import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    emptyOutDir: false,
    copyPublicDir: false,
    lib: { entry: resolve(import.meta.dirname, "src/ansicht/standalone.ts"), formats: ["iife"], name: "BkbAnsicht", fileName: () => "ansicht-standalone.js" },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
        banner: "/*! bkbCAD X – Kundenansicht. Enthält three.js (MIT, © 2010-2025 three.js authors) und polygon-clipping (MIT, © 2018 Mike Fogel). Vollständige Lizenztexte: https://instickt.github.io/zeichnungsseite/THIRD-PARTY-NOTICES.txt */",
      },
    },
  },
});
