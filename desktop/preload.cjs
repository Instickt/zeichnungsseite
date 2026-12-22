// Schmale Verbindung zwischen den Seiten und dem Programm (Gegenstück: src/desktop.ts)
const { contextBridge, ipcRenderer, webUtils } = require("electron");
if (location.origin === "https://instickt.github.io" && location.pathname.startsWith("/zeichnungsseite/")) {
  const call = (name) => (arg) => ipcRenderer.invoke(`projekte:${name}`, arg);
  contextBridge.exposeInMainWorld("bkbDesktop", {
    list: call("list"), open: call("open"), openFile: call("openFile"), showFile: call("showFile"), showFolder: call("showFolder"),
    remove: call("remove"), pending: call("pending"), idFor: call("idFor"),
    updateState: () => ipcRenderer.invoke("programm:updateState"), restart: () => ipcRenderer.invoke("programm:restart"),
    onUpdate: (fn) => { ipcRenderer.on("programm:update", (_e, state) => fn(state)); },
    keep: (data) => ipcRenderer.send("projekte:keep", data),
    picture: (data) => ipcRenderer.send("projekte:picture", data),
    pathOf: (file) => webUtils.getPathForFile(file),
    onSaved: (fn) => { ipcRenderer.on("projekte:saved", (_e, path) => fn(path)); },
    onChanged: (fn) => { ipcRenderer.on("projekte:changed", () => fn()); },
  });
}
