const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("auswahl", {
  quellen: () => ipcRenderer.invoke("quellen"),
  waehlen: (id) => ipcRenderer.send("gewaehlt", id),
});
