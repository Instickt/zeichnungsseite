// Setup-Datei unter Linux bauen, wo Wine fehlt oder abstürzt: electron-builder kann das Deinstallationsprogramm
// auch selbst aus der Setup-Datei lesen, nutzt das aber nur auf dem Mac. Unter Windows: npm run setup.
const mac = require("app-builder-lib/out/util/macosVersion");
mac.isMacOsCatalina = () => true;
const { build, Platform, Arch } = require("electron-builder");
build({ targets: Platform.WINDOWS.createTarget("nsis", Arch.x64) }).then((f) => console.log(f.join("\n")), (e) => { console.error(e); process.exit(1); });
