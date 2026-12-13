// Erzeugt dist/THIRD-PARTY-NOTICES.txt mit den Lizenztexten aller mit ausgelieferten Pakete
// und bricht ab, wenn ein Paket eine nicht freigegebene Lizenz hat.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const ALLOWED = ["MIT", "Apache-2.0", "(MPL-2.0 OR Apache-2.0)", "(MIT AND Zlib)", "MIT OR SEE LICENSE IN FEEL-FREE.md", "BSD-2-Clause", "BSD-3-Clause", "ISC", "0BSD", "Unlicense"]; // Unlicense = gemeinfrei (robust-predicates)
const dirs = execFileSync("npm", ["ls", "--omit=dev", "--all", "--parseable"], { encoding: "utf8" }).trim().split("\n").slice(1);
const seen = new Set();
let out = "Lizenzhinweise für Pakete, die in dieser Anwendung enthalten sind\n=================================================================\n";
const problems = [];
for (const d of dirs) {
  const pkg = JSON.parse(readFileSync(join(d, "package.json"), "utf8"));
  const id = `${pkg.name}@${pkg.version}`;
  if (seen.has(id) || pkg.name.startsWith("@types/")) continue;
  seen.add(id);
  const lic = pkg.license ?? JSON.stringify(pkg.licenses);
  if (!ALLOWED.includes(lic)) problems.push(`${id}: ${lic}`);
  const file = readdirSync(d).find((f) => /^(licen[cs]e|copying)(\.|$)/i.test(f));
  out += `\n\n----- ${id} (${lic}) -----\n${file ? readFileSync(join(d, file), "utf8").trim() : "(keine Lizenzdatei im Paket)"}\n`;
}
if (problems.length) {
  console.error("Nicht freigegebene Lizenzen:\n" + problems.join("\n"));
  process.exit(1);
}
if (existsSync("dist")) writeFileSync("dist/THIRD-PARTY-NOTICES.txt", out);
console.log(`Lizenzprüfung bestanden: ${seen.size} ausgelieferte Pakete, alle mit freigegebener Lizenz.`);
