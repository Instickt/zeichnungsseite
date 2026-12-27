// Baut die Setup-Datei von „Mein Studium“ nach studium/release/, mit demselben Electron wie bkbCAD X.
// Unter Linux ohne Wine, siehe setup-linux.cjs.
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
if (process.platform === "linux") require("app-builder-lib/out/util/macosVersion").isMacOsCatalina = () => true;
const { build, Platform, Arch } = require("electron-builder");
console.log((await build({
  targets: Platform.WINDOWS.createTarget("nsis", Arch.x64), projectDir: join(dirname(fileURLToPath(import.meta.url)), "studium"),
  config: { electronVersion: require("electron/package.json").version },
})).join("\n"));
