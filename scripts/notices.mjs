// Erzeugt dist/THIRD-PARTY-NOTICES.txt mit den Lizenztexten aller mit ausgelieferten Pakete
// und bricht ab, wenn ein Paket eine nicht freigegebene Lizenz hat.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const ALLOWED = ["MIT", "Apache-2.0", "(MPL-2.0 OR Apache-2.0)", "(MIT AND Zlib)", "MIT OR SEE LICENSE IN FEEL-FREE.md", "BSD-2-Clause", "BSD-3-Clause", "ISC", "0BSD", "Unlicense", "OFL-1.1"]; // OFL-1.1 = Schriftart PT Sans (Text im 3D) // Unlicense = gemeinfrei (robust-predicates)
// LGPL nur für genau diese Pakete freigegeben (Entscheidung des Betreibers, 14.12.2026): der CAD-Kern
// wird unverändert und als eigene, austauschbare Datei (WebAssembly) ausgeliefert.
const ALLOWED_PACKAGES = { "replicad-opencascadejs": "LGPL-2.1-only" };
const LGPL_NOTE = `
Hinweis zur LGPL (CAD-Kern im 3D-Bereich)
-----------------------------------------
Der 3D-Bereich nutzt den CAD-Kern Open CASCADE Technology (OCCT) über das Paket
„replicad-opencascadejs“. Dieses Paket steht unter der GNU Lesser General Public
License, Version 2.1 (Lizenztext unten). Es wird unverändert als eigene Datei
(assets/replicad_single-*.wasm) ausgeliefert und kann gegen eine andere,
kompatible Fassung ausgetauscht werden.
Quellcode:
  replicad-opencascadejs: https://github.com/sgenoud/replicad (packages/replicad-opencascadejs)
  Open CASCADE Technology: https://github.com/Open-Cascade-SAS/OCCT
Der übrige Code dieser Anwendung ist davon nicht betroffen.
`;
// Netgen steckt nicht als npm-Paket, sondern als fertige netz.wasm im Projekt (fem/bauen.sh). LGPL freigegeben vom Betreiber am 25.12.2026.
const NETGEN_NOTE = `
Hinweis zur LGPL (Netz in der FEM-Analyse)
------------------------------------------
Die FEM-Analyse im 3D-Bereich nutzt Netgen, um das Teil in Tetraeder zu zerlegen.
Netgen steht unter der GNU Lesser General Public License, Version 2.1 (Lizenztext
unten). Es wird unverändert als eigene Datei (assets/netz-*.wasm) ausgeliefert und
kann gegen eine andere, kompatible Fassung ausgetauscht werden.
Quellcode Netgen: https://github.com/NGSolve/netgen
  (Stand ${readFileSync("fem/bauen.sh", "utf8").match(/NETGEN_STAND=(\w+)/)[1]})
Anbindung und Bauanleitung (ebenfalls LGPL 2.1): quellen/netgen/
Der übrige Code dieser Anwendung ist davon nicht betroffen.
`;
const dirs = execFileSync("npm", ["ls", "--omit=dev", "--all", "--parseable"], { encoding: "utf8", shell: process.platform === "win32" }).trim().split(/\r?\n/).slice(1);
const seen = new Set();
let out = "Lizenzhinweise für Pakete, die in dieser Anwendung enthalten sind\n=================================================================\n";
const problems = [];
for (const d of dirs) {
  const pkg = JSON.parse(readFileSync(join(d, "package.json"), "utf8"));
  const id = `${pkg.name}@${pkg.version}`;
  if (seen.has(id) || pkg.name.startsWith("@types/")) continue;
  seen.add(id);
  const lic = pkg.license ?? JSON.stringify(pkg.licenses);
  if (!ALLOWED.includes(lic) && ALLOWED_PACKAGES[pkg.name] !== lic) problems.push(`${id}: ${lic}`);
  const file = readdirSync(d).find((f) => /^(licen[cs]e|copying)(\.|$)/i.test(f));
  out += `\n\n----- ${id} (${lic}) -----\n${file ? readFileSync(join(d, file), "utf8").trim() : "(keine Lizenzdatei im Paket)"}\n`;
}
if (problems.length) {
  console.error("Nicht freigegebene Lizenzen:\n" + problems.join("\n"));
  process.exit(1);
}
if (seen.has([...seen].find((x) => x.startsWith("replicad-opencascadejs@")))) out = out.replace("\n", "\n" + LGPL_NOTE + "\n");
out = out.replace("\n", "\n" + NETGEN_NOTE + "\n");
for (const f of readdirSync("fem/lizenzen").sort()) out += `\n\n----- ${f.replace(/\.txt$/, "")} -----\n${readFileSync(join("fem/lizenzen", f), "utf8").trim()}\n`;
if (existsSync("dist")) {
  writeFileSync("dist/THIRD-PARTY-NOTICES.txt", out);
  mkdirSync("dist/quellen/netgen/kern", { recursive: true });
  for (const f of ["kern/netz.cpp", "bauen.sh"]) copyFileSync(join("fem", f), join("dist/quellen/netgen", f));
}
console.log(`Lizenzprüfung bestanden: ${seen.size} ausgelieferte Pakete, alle mit freigegebener Lizenz.`);
