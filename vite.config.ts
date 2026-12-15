import { defineConfig, type Plugin } from "vite";
import { mkdirSync, writeFileSync, readdirSync, unlinkSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Betreiber-Speicherfunktion – NUR im lokalen Entwicklungsserver (`npm run dev`).
 * Im veröffentlichten Build gibt es diese Schnittstelle nicht; Besucher können
 * das Wasserzeichen daher nicht verändern.
 */
function betreiberPlugin(): Plugin {
  const dir = resolve(__dirname, "public/wasserzeichen");
  return {
    name: "betreiber-wasserzeichen-speichern",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__betreiber/speichern", (req, res) => {
        const remote = req.socket.remoteAddress ?? "";
        const local = remote === "127.0.0.1" || remote === "::1" || remote === "::ffff:127.0.0.1";
        const send = (code: number, msg: string) => {
          res.statusCode = code;
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(JSON.stringify({ message: msg }));
        };
        if (req.method !== "POST") return send(405, "Nur POST erlaubt.");
        if (!local) return send(403, "Speichern ist nur direkt auf dem Rechner des Betreibers erlaubt.");
        let body = "";
        let tooBig = false;
        req.on("data", (c: Buffer) => {
          body += c;
          if (body.length > 4_000_000) tooBig = true;
        });
        req.on("end", () => {
          if (tooBig) return send(413, "Die Datei ist zu groß (maximal ca. 2,5 MB).");
          try {
            const { config, imageBase64 } = JSON.parse(body);
            if (!config || config.version !== 1) return send(400, "Ungültige Konfiguration.");
            mkdirSync(dir, { recursive: true });
            if (config.type === "image") {
              if (!/^logo\.(png|jpg)$/.test(config.image)) return send(400, "Ungültiger Bildname.");
              const bytes = Buffer.from(String(imageBase64 ?? ""), "base64");
              const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
              const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8;
              if (!(isPng || isJpg)) return send(400, "Das Bild ist kein PNG oder JPEG.");
              // alte Logos entfernen, dann neues schreiben
              for (const f of readdirSync(dir)) if (/^logo\.(png|jpg)$/.test(f)) unlinkSync(resolve(dir, f));
              writeFileSync(resolve(dir, config.image), bytes);
            }
            writeFileSync(resolve(dir, "config.json"), JSON.stringify(config, null, 2) + "\n");
            send(200, "Gespeichert in public/wasserzeichen/. Jetzt veröffentlichen (siehe README), damit es online gilt.");
          } catch {
            send(400, "Die Anfrage konnte nicht gelesen werden.");
          }
        });
      });
    },
  };
}

export default defineConfig({
  // relative Pfade: funktioniert auch in Unterordnern (z. B. GitHub Pages)
  base: "./",
  plugins: [betreiberPlugin()],
  build: {
    rollupOptions: {
      // Nur die Zeichenanwendung wird veröffentlicht – die Betreiber-Seite nicht.
      input: { home: resolve(__dirname, "index.html"), main: resolve(__dirname, "zeichnen.html"), planung: resolve(__dirname, "planung.html"), kuehllast: resolve(__dirname, "kuehllast.html") },
    },
  },
});
