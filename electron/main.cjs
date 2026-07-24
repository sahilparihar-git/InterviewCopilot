// Interview Copilot — Electron main process
// Uses utilityProcess to run the Nitro server as a real Node.js child process.
const {
  app,
  BrowserWindow,
  session,
  globalShortcut,
  screen,
  ipcMain,
  utilityProcess,
} = require("electron");
const path = require("path");
const fs = require("fs");

const isPublic =
  process.execPath.includes("Public") || app.getName().includes("Public");
let win = null;
let serverProc = null;

// ---- Start server via utilityProcess ----
function startServer() {
  return new Promise((resolve) => {
    const runnerPath = path.join(__dirname, "server-runner.mjs");

    if (!fs.existsSync(runnerPath)) {
      console.warn("[copilot] server-runner.mjs not found — using Vercel fallback");
      resolve("https://interview-whisperer-six.vercel.app/?build=" + (isPublic ? "public" : "private"));
      return;
    }

    let resolved = false;
    const done = (url) => {
      if (!resolved) {
        resolved = true;
        resolve(url);
      }
    };

    try {
      serverProc = utilityProcess.fork(runnerPath, [], {
        stdio: "pipe",
        env: { ...process.env },
      });

      serverProc.stdout.on("data", (d) => process.stdout.write("[server] " + d));
      serverProc.stderr.on("data", (d) => process.stderr.write("[server] " + d));

      serverProc.on("message", (msg) => {
        if (msg && msg.type === "ready") {
          console.log("[copilot] Server ready on port", msg.port);
          done(`http://127.0.0.1:3719?build=${isPublic ? "public" : "private"}`);
        }
      });

      serverProc.on("exit", (code) => {
        console.error("[copilot] Server process exited with code:", code);
        done("https://interview-whisperer-six.vercel.app/?build=" + (isPublic ? "public" : "private"));
      });
    } catch (e) {
      console.error("[copilot] utilityProcess.fork failed:", e);
      done("https://interview-whisperer-six.vercel.app/?build=" + (isPublic ? "public" : "private"));
    }

    // 8-second timeout fallback
    setTimeout(() => {
      console.warn("[copilot] Server startup timed out — loading anyway");
      done(`http://127.0.0.1:3719?build=${isPublic ? "public" : "private"}`);
    }, 8000);
  });
}

async function createWindow() {
  const { workArea } = screen.getPrimaryDisplay();
  const width = 500;
  const height = 580;
  // Center horizontally, sit near top (but below any system bar)
  const x = Math.round(workArea.x + (workArea.width - width) / 2);
  const y = workArea.y + 60;

  win = new BrowserWindow({
    width,
    height,
    x,
    y,
    frame: false,
    icon: fs.existsSync(path.join(__dirname, "..", "icon-private.ico"))
      ? path.join(__dirname, "..", "icon-private.ico")
      : path.join(__dirname, "..", "icon.ico"),
    transparent: true,
    backgroundColor: "#00000000",
    hasShadow: true,
    resizable: true,
    minWidth: 380,
    minHeight: 300,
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

  // Stealth mode ON by default
  win.setContentProtection(true);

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

  session.defaultSession.clearCache();

  // Start server, then load
  const targetUrl = await startServer();
  console.log("[copilot] Loading URL:", targetUrl);
  win.loadURL(targetUrl);

  // win.webContents.openDevTools({ mode: "detach" });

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

  // Toggle screen-share stealth with Ctrl/Cmd+Alt+S (starts TRUE)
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

  // ---- IPC handlers ----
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
      appName: app.getName(),
    };
  });

  const handleMin = () => { if (win) win.minimize(); };
  const handleMax = () => {
    if (!win) return;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  };
  const handleClose = () => { if (win) win.close(); };

  ipcMain.handle("minimize", handleMin);
  ipcMain.on("window-minimize", handleMin);
  ipcMain.handle("maximize", handleMax);
  ipcMain.on("window-maximize", handleMax);
  ipcMain.handle("close", handleClose);
  ipcMain.on("window-close", handleClose);

  ipcMain.on("move-window", (_event, { deltaX, deltaY }) => {
    if (!win) return;
    const [x, y] = win.getPosition();
    win.setPosition(x + deltaX, y + deltaY);
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("will-quit", () => {
  if (serverProc) {
    try { serverProc.kill(); } catch {}
  }
  globalShortcut.unregisterAll();
});
