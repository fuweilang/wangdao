const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desk", {
  login: (payload) => ipcRenderer.invoke("login", payload),
  enterprises: () => ipcRenderer.invoke("enterprises"),
  capture: (payload) => ipcRenderer.invoke("capture", payload),
  continue: () => ipcRenderer.send("continue"),
  onStatus: (handler) => ipcRenderer.on("status", (_event, payload) => handler(payload)),
});
