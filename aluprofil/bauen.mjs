/** Testseite bauen: ein kleines Paket statt vieler großer Dateien, damit sie auf dem Handy schnell lädt. */
import { rolldown } from "rolldown";
import { copyFile, readFile, readdir, rm, writeFile } from "node:fs/promises";

const from = new URL("./", import.meta.url), to = new URL(process.argv[2] ? `file://${process.argv[2]}/` : "../public/aluprofil-test/", from);
for (const f of await readdir(to)) if (/\.js$/.test(f)) await rm(new URL(f, to));
const b = await rolldown({ input: new URL("app.js", from).pathname, resolve: { modules: [new URL("../node_modules", from).pathname] } });
await b.write({ dir: to.pathname, format: "esm", minify: true, entryFileNames: "app-[hash].js", chunkFileNames: "teil-[hash].js" });
const app = (await readdir(to)).find((f) => /^app-.*\.js$/.test(f)), css = (await readFile(new URL("style.css", from), "utf8"));
await writeFile(new URL("style.css", to), css);
let html = await readFile(new URL("index.html", from), "utf8");
html = html.replace(/<meta name="claude:search"[^>]*>/, '<meta name="robots" content="noindex">').replace(/<link[^>]*fonts\.googleapis[^>]*>\n/, "").replace(/<script type="importmap">.*?<\/script>\n/, "").replace(/src="(\.\/)?app\.js"/, `src="${app}"`).replace('href="style.css"', `href="style.css?${app.slice(4, 12)}"`);
await writeFile(new URL("index.html", to), html);
