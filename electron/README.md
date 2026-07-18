# Interview Copilot — Desktop App

Transparent, always-on-top floating window that runs over any other app
(Zoom, browser interview tool, etc.). Listens to the interviewer's voice
through your microphone and streams an AI answer instantly.

---

## Quick Start (run it on your computer)

You need [Node.js](https://nodejs.org) installed (v18+).

```bash
# 1. Install dependencies (only the first time)
npm install

# 2. Launch the Electron overlay (loads the live deployed app)
npm run electron:dev
```

The transparent overlay appears in the top-right corner of your screen.
Drag it by the header. It floats above every other window.

---

## Build a Standalone Installer

To get a real `.exe` / `.app` / Linux binary you can double-click:

```bash
# 1. Build the web bundle
npm run build

# 2. Package Electron for your current OS
npm run electron:package
```

Output lands in `electron-release/InterviewCopilot-<platform>-<arch>/`.
Run the executable inside that folder:

- **Windows**: `InterviewCopilot.exe`
- **macOS**: `InterviewCopilot.app`
- **Linux**: `./InterviewCopilot`

If you want the packaged app to work **without internet** (loads from
local `dist/` instead of the deployed URL), edit `package.json` and
change `"main": "electron/main.cjs"` to `"main": "electron/main.local.cjs"`
before running `npm run electron:package`.

---

## Use It On Your Phone

The web app is fully responsive — you don't need Electron on mobile.

1. On your phone browser (Chrome / Safari), open:
   **https://project--c47184c3-2800-4675-9af2-745abffa544b-dev.lovable.app**
2. Tap the browser menu → **Add to Home Screen** for an app-like icon.
3. Tap **Unmute** to start listening.

### Best setup during a real interview

- **Laptop interview, phone as copilot** — keep the phone next to your
  laptop, screen-share only your laptop. The interviewer never sees the
  phone. The phone listens through its own mic and shows answers.
- **Phone interview, laptop as copilot** — run the Electron app on your
  laptop with stealth mode (`Ctrl+Shift+S`) so screen recording can't
  capture it. Answer the call on your phone.
- **Same device** — only safe inside Electron with stealth mode ON
  (Windows / macOS). Browsers can't hide from screen sharing.

---

## Shortcuts

- `Ctrl/Cmd + Shift + S` — toggle **stealth mode** (hide from screen sharing & recording)
- `Ctrl/Cmd + Shift + I` — toggle click-through (overlay stops blocking clicks underneath)
- `Ctrl/Cmd + Shift + H` — show / hide the overlay

## Stealth Mode (Windows / macOS)

Press `Ctrl + Shift + S` to make the overlay invisible to:
- Zoom, Google Meet, MS Teams, Webex, Discord screen share
- OBS, Windows Game Bar, most recording software

You still see the window normally on your own monitor. The header badge
shows **STEALTH** (on) or **VISIBLE** (off).

Stealth does **not** defeat: phone camera pointed at your screen,
HDMI capture cards, or kernel-level proctoring (Respondus, ProctorU,
Proview). On Linux/X11 the toggle is a no-op.

---

## Usage

1. Make sure your laptop **speakers are on** (no headphones) so the mic
   can hear the interviewer.
2. Click **Unmute** to start listening.
3. After each question, the AI answer streams onto the overlay.
4. Click **Mute** to stop listening.
