// Interview Copilot — Electron main process (LOCAL build)
// Loads the bundled dist/ instead of the deployed URL. Use after `npm run build`.
const { app, BrowserWindow, session, globalShortcut, screen, ipcMain } = require("electron");
const path = require("path");
const url = require("url");

let win = null;

function createWindow() {
  const { workArea } = screen.getPrimaryDisplay();
  const width = 720;
  const height = 520;

  win = new BrowserWindow({
    width,
    height,
    x: workArea.x + workArea.width - width - 24,
    y: workArea.y + 24,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    hasShadow: false,
    resizable: true,
    alwaysOnTop: true,
    skipTaskbar: false,
    title: "Interview Copilot",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      preload: path.join(__dirname, "preload.cjs"),
    },
  });

  win.setAlwaysOnTop(true, "screen-saver");
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  // Stealth mode starts ON to hide from screen sharing by default.
  win.setContentProtection(true);

  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    if (permission === "media" || permission === "audioCapture" || permission === "microphone") {
      return callback(true);
    }
    callback(false);
  });

  const indexPath = path.join(__dirname, "..", "dist", "index.html");
  win.loadURL(url.format({ pathname: indexPath, protocol: "file:", slashes: true }));

  win.on("closed", () => {
    win = null;
  });
}

app.whenReady().then(() => {
  createWindow();

  let clickThrough = false;
  globalShortcut.register("CommandOrControl+Alt+I", () => {
    if (!win) return;
    clickThrough = !clickThrough;
    win.setIgnoreMouseEvents(clickThrough, { forward: true });
  });

  globalShortcut.register("CommandOrControl+Alt+H", () => {
    if (!win) return;
    if (win.isVisible()) win.hide();
    else win.show();
  });

  let stealth = true;
  const stealthOk = globalShortcut.register("CommandOrControl+Alt+S", () => {
    if (!win) return;
    stealth = !stealth;
    win.setContentProtection(stealth);
    win.webContents.send("stealth-changed", stealth);
  });
  if (!stealthOk) {
    console.warn("[copilot] Could not register Ctrl+Alt+S — another app owns it.");
  }

  // ---- IPC handlers for UI buttons ----
  ipcMain.handle("toggle-stealth", () => {
    if (!win) return;
    stealth = !stealth;
    win.setContentProtection(stealth);
    win.webContents.send("stealth-changed", stealth);
    return stealth;
  });

  ipcMain.handle("toggle-hide", () => {
    if (!win) return;
    if (win.isVisible()) win.hide();
    else win.show();
  });

  ipcMain.handle("toggle-click-through", () => {
    if (!win) return;
    clickThrough = !clickThrough;
    win.setIgnoreMouseEvents(clickThrough, { forward: true });
    win.webContents.send("click-through-changed", clickThrough);
    return clickThrough;
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
});
