# Interview Copilot — Full Setup Guide

Everything you need to run this app: online, locally, on your phone, as a desktop Electron overlay, and notes on turning it into a Chrome extension.

---

## 1. Run it on the online link (easiest — nothing to install)

Just open your Lovable URL in **Chrome**:

- Preview: `https://id-preview--c47184c3-2800-4675-9af2-745abffa544b.lovable.app`
- (Or the published URL once you click **Publish** in Lovable.)

The `/api/answer` route runs on Lovable Cloud. `LOVABLE_API_KEY` is already provisioned there. No signup, no config. This is what you should use during a real interview from your phone.

---

## 2. Run it locally from GitHub

### Prerequisites
- [Node.js 18+](https://nodejs.org)
- git
- A code editor (VS Code recommended)
- Chrome browser (best speech recognition)

### Steps

```bash
# 1. Clone your GitHub repo
git clone <your-github-repo-url>
cd <repo-folder>

# 2. Install dependencies
npm install

# 3. Create a .env file at the repo root
```

Create a file named `.env` in the project root with:

```
GROQ_API_KEY=<paste your key here>
```

**Where to get the key:** Go to [Groq Console](https://console.groq.com/keys) and generate a new API key. It's free and extremely fast! Paste it into your local `.env`.

```bash
# 4. Start the dev server
npm run dev
```

Open **http://localhost:8080** in Chrome. Mic + AI both work.

> ⚠️ **Never commit `.env` to GitHub.** It's already in `.gitignore` — keep it that way.

---

## 3. Run it on your phone

### Option A — Easiest (recommended for interviews)
1. On your phone (Chrome Android preferred; iOS Safari has no `SpeechRecognition`), open the Lovable published or preview URL.
2. Tap browser menu → **Add to Home Screen** for an app-style icon.
3. Tap **Start**, allow mic permission, done.

### Option B — Local dev server on phone
Both devices must be on the same Wi-Fi.

```bash
npm run dev
```
Find your laptop's LAN IP:
- Windows: `ipconfig` → look for IPv4 (e.g. `192.168.1.42`)
- macOS/Linux: `ifconfig` or `ip addr`

On your phone open: `http://192.168.1.42:8080`

⚠️ Chrome blocks microphone on non-HTTPS non-localhost origins. For phone LAN dev with mic, tunnel it with HTTPS:

```bash
# In a second terminal
npx ngrok http 8080
```
Open the `https://...ngrok.app` URL it prints on your phone — mic now works.

---

## 4. Run the Electron desktop overlay

Transparent, always-on-top, frameless window that floats over any app (Zoom, Meet, Teams, Internshala).

```bash
# First time only
npm install

# Dev mode — loads the live deployed URL (needs internet)
npm run electron:dev
```

### Build a standalone executable

```bash
npm run build              # bundle the web app
npm run electron:package   # package Electron for your OS
```

Output: `electron-release/InterviewCopilot-<platform>-<arch>/`
- **Windows:** `InterviewCopilot.exe`
- **macOS:** `InterviewCopilot.app`
- **Linux:** `./InterviewCopilot`

Double-click it — no terminal needed after that.

### Offline mode
Edit `package.json` and change `"main": "electron/main.cjs"` to `"main": "electron/main.local.cjs"`, then re-run `npm run electron:package`. The packaged app now loads from the local `dist/` folder — no internet required.

### Shortcuts (inside Electron only)
- `Ctrl/Cmd + Shift + S` — **Stealth mode** (hide from Zoom/Meet/Teams/OBS screen share)
- `Ctrl/Cmd + Shift + H` — Show / hide overlay
- `Ctrl/Cmd + Shift + I` — Click-through (mouse passes through the overlay)

---

## 5. Best interview setups

| Interview on | Copilot on | Notes |
|---|---|---|
| Laptop (browser/Zoom) | **Phone** | Safest. Phone never appears on screen share. Just keep it beside the laptop. |
| Laptop | Same laptop (Electron) | Turn stealth ON with `Ctrl+Shift+S` before sharing screen. |
| Phone | Laptop (Electron) | Answer call on phone, read bullets from laptop. |

**Mic tip:** keep laptop speakers ON at ≥70% volume (no headphones) so the mic can hear the interviewer clearly.

---

## 6. Chrome extension — should you convert it?

**Short answer: no, not for interviews. Keep using Electron.** Here's why:

### ✅ What would work as an extension
- Reuse the same React UI inside a Chrome **side panel** or popup.
- Call the same `/api/answer` endpoint hosted on Lovable Cloud (no backend rewrite).
- Mic access via `"permissions": ["microphone"]` in `manifest.json`.

### ❌ Deal-breakers for your use case
1. **No always-on-top over other apps.** A Chrome extension only exists inside the Chrome window. If the interview runs in Zoom desktop, Teams, or full-screen browser, the extension is hidden behind it. Only a native app (Electron) can float over everything.
2. **No stealth from screen sharing.** `setContentProtection` is an OS-level API Electron uses to make its window invisible to Zoom/Meet/OBS capture. Chrome extensions cannot do this — when you share your Chrome window, the sidebar shares with it.
3. **Useless outside browser interviews.** Fine for Internshala's web interview, useless for anything that isn't a Chrome tab.

### Verdict
- **Interviews → Electron app** (what you already have). ✅
- **Extension** → only worth building if you specifically want a "read this webpage and answer" tool that lives inside Chrome tabs. If you ever want that, just ask and I'll scaffold a Manifest V3 extension with a side panel that reuses this exact UI.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `Missing GROQ_API_KEY` when running locally | Check `.env` exists at project root, key name is exact, restart `npm run dev`. |
| Mic permission denied | Chrome → site settings → allow microphone → refresh. |
| No answer streams back | Open DevTools → Network → check `/api/answer` response. 429 = rate limit, 502 = AI gateway error, 500 = missing key. |
| Speech recognition stops after a few seconds | That's Chrome's default. The app auto-restarts it; if not, click Stop then Start again. |
| Electron window shows nothing | Run `npm run build` first if using `electron:local`. For `electron:dev`, check internet. |
| iOS Safari — no mic button working | iOS has no `SpeechRecognition` API. Use Chrome on Android, or a laptop. |
