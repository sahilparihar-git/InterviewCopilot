// Preload — exposes a tiny, safe API to the renderer.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("copilot", {
  onStealthChange: (cb) => {
    const listener = (_e, value) => {
      try {
        cb(Boolean(value));
      } catch {
        /* noop */
      }
    };
    ipcRenderer.on("stealth-changed", listener);
    return () => ipcRenderer.removeListener("stealth-changed", listener);
  },
  toggleStealth: () => ipcRenderer.invoke("toggle-stealth"),
  toggleHide: () => ipcRenderer.invoke("toggle-hide"),
  toggleClickThrough: () => ipcRenderer.invoke("toggle-click-through"),
  minimize: () => {
    ipcRenderer.send("window-minimize");
    ipcRenderer.invoke("minimize");
  },
  maximize: () => {
    ipcRenderer.send("window-maximize");
    ipcRenderer.invoke("maximize");
  },
  close: () => {
    ipcRenderer.send("window-close");
    ipcRenderer.invoke("close");
  },
  moveWindow: (deltaX, deltaY) => ipcRenderer.send("move-window", { deltaX, deltaY }),
  isPublic: () => ipcRenderer.sendSync("is-public"),
  getDebug: () => ipcRenderer.sendSync("get-debug"),
  onClickThroughChange: (cb) => {
    const listener = (_e, value) => {
      try {
        cb(Boolean(value));
      } catch {
        /* noop */
      }
    };
    ipcRenderer.on("click-through-changed", listener);
    return () => ipcRenderer.removeListener("click-through-changed", listener);
  },
});
