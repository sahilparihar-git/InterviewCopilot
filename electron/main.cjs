// Interview Copilot — Electron main process
// Transparent, frameless, always-on-top window that floats over any app.
const { app, BrowserWindow, session, globalShortcut, screen, ipcMain } = require("electron");
const path = require("path");

// The deployed web app URL. Override with INTERVIEW_COPILOT_URL env var if needed.
const isPublic = process.execPath.includes("Public") || app.getName().includes("Public");
const APP_URL =
  (process.env.INTERVIEW_COPILOT_URL ||
  "https://interview-whisperer-six.vercel.app/") + (isPublic ? "?build=public" : "?build=private");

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
    titleBarStyle: "hidden",
    titleBarOverlay: {
      color: "#1a1a1a",
      symbolColor: "#888888",
      height: 42
    },
    icon: path.join(__dirname, "..", "icon.ico"),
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


  // Grant mic permission automatically (this is a personal tool)
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    if (
      permission === "media" ||
      permission === "audioCapture" ||
      permission === "microphone"
    ) {
      return callback(true);
    }
    callback(false);
  });

  // Force Electron to always fetch the latest live code from Vercel instead of using old cached UI
  session.defaultSession.clearCache();

  win.loadURL(APP_URL);

  win.on("closed", () => {
    win = null;
  });
}

app.whenReady().then(() => {
  createWindow();

  // Toggle click-through with Ctrl/Cmd+Alt+I
  let clickThrough = false;
  globalShortcut.register("CommandOrControl+Alt+I", () => {
    if (!win) return;
    clickThrough = !clickThrough;
    win.setIgnoreMouseEvents(clickThrough, { forward: true });
  });

  // Toggle show/hide with Ctrl/Cmd+Alt+H
  globalShortcut.register("CommandOrControl+Alt+H", () => {
    if (!win) return;
    if (win.isVisible()) win.hide();
    else win.show();
  });

  // Toggle screen-share stealth with Ctrl/Cmd+Alt+S (Starts TRUE now)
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

  ipcMain.on("is-public", (event) => {
    event.returnValue = isPublic;
  });

  ipcMain.on("get-debug", (event) => {
    event.returnValue = {
      isPublic,
      execPath: process.execPath,
      appName: app.getName()
    };
  });

  ipcMain.handle("minimize", () => {
    if (win) win.minimize();
  });

  ipcMain.handle("maximize", () => {
    if (!win) return;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  });

  ipcMain.handle("close", () => {
    if (win) win.close();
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
