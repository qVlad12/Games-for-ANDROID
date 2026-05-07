# JARVIS Desktop (Tauri)

This folder contains the Tauri 2.x scaffolding to package the React app as a Windows `.exe`.

## Prerequisites (one-time, on the Windows machine you'll build from)
1. Install **Rust**: https://www.rust-lang.org/tools/install (rustup)
2. Install **Microsoft C++ Build Tools** (or full Visual Studio with the "Desktop development with C++" workload)
3. Install **Node.js 20+** and **Yarn**

## First-time setup
```bash
cd frontend
yarn install
# add tauri CLI as dev dependency:
yarn add -D @tauri-apps/cli @tauri-apps/api
```

## Add icons
Drop the following into `src-tauri/icons/`:
- `32x32.png`, `128x128.png`, `128x128@2x.png`
- `icon.ico` (Windows installer)
- `icon.icns` (macOS — optional)
- `icon.png` (used for tray on Linux/Win)

You can generate all of these from a single `icon.png` with:
```bash
yarn tauri icon path/to/icon.png
```

## Run in dev (desktop window with hot-reload)
```bash
yarn tauri dev
```
This starts the React dev server on :3000 and opens the Tauri WebView window.

## Build a Windows installer
```bash
yarn tauri build
```
Output:
- `src-tauri/target/release/jarvis.exe`
- `src-tauri/target/release/bundle/nsis/JARVIS_*_x64-setup.exe`
- `src-tauri/target/release/bundle/msi/JARVIS_*_x64_en-US.msi`

## Architecture notes
- The React app detects desktop runtime via `window.__TAURI__` (`src/lib/desktop.js`). When in Tauri it can use `invoke('capture_primary_screen')` for true single-monitor capture without a permission popup.
- The wake-word listener stub (`start_wake_listener`) is a no-op — the in-WebView browser `SpeechRecognition` continues to work. To go fully native, add `pv_porcupine` + `pv_recorder` crates and emit `jarvis://wake` from a background thread.
- The Settings → Advanced tab exposes a **Backend URL** override so the desktop build can point at any FastAPI deployment.

## Backend choice
The Python FastAPI + MongoDB backend stays running in the cloud (or on a server you control). The desktop app simply talks to it over HTTPS. If you want a single-binary install, look at:
- Bundling the backend as a sidecar via `tauri.conf.json` → `bundle.externalBin` (PyInstaller bundles the FastAPI server).
- Replacing MongoDB with SQLite for local-only mode.

## Window styling
The default window is 480×720, transparent, frameless, always-on-top — a HUD floating panel. Hide/show via `Ctrl+Space` (global hotkey) or click the system tray icon.
