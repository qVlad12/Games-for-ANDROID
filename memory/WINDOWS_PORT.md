# Porting JARVIS to Windows Desktop (Tauri)

The web app you have **ports as-is**. The plan below replaces only what the browser can't do well: the local wake word, system-tray residency, and a real always-on-top floating window.

## Recommended stack
- **Tauri 2.x** (Rust + WebView2 on Windows). 5-10 MB installer vs Electron's 100+ MB. Ships natively with the OS WebView, no Chromium download.
- **@picovoice/porcupine-node** for the wake word — runs entirely on-device, ~50 ms latency, 5 MB model. Free for up to 3 active users; ~$0.05/MAU after.
- Keep the React frontend untouched — Tauri loads it as the WebView's content.
- Keep the FastAPI backend running in the cloud OR ship it locally inside the Tauri app's resource folder via PyInstaller / launch a sidecar.

## Architecture

```
┌───────────────────────────────────────────────────────────────┐
│                       Tauri Window (Rust)                     │
│  ┌────────────────────────┐    ┌────────────────────────────┐ │
│  │      WebView2          │    │      Rust runtime          │ │
│  │  (your React app —     │◄──►│  • Tray icon + menu        │ │
│  │   JarvisHome, etc.)    │    │  • Global hotkey           │ │
│  │                        │    │  • Porcupine wake word     │ │
│  │  Whisper / Chat / TTS  │    │  • Screen capture (mss)    │ │
│  │  via existing /api/*   │    │  • IPC ↔ React via invoke  │ │
│  └────────────────────────┘    └────────────────────────────┘ │
└───────────────────────────────────────────────────────────────┘
              │                                  │
              └──────── HTTPS ──────────────────►┌─────────────┐
                                                 │  FastAPI    │
                                                 │  + Mongo    │
                                                 └─────────────┘
```

## Step-by-step (~one weekend of work)

### 1. Scaffold Tauri inside the existing repo
```bash
cd /app/frontend
yarn add -D @tauri-apps/cli
yarn tauri init
# answer:
#   App name: jarvis
#   Window title: JARVIS
#   Web assets dir: build
#   Dev server URL: http://localhost:3000
#   Frontend dev cmd: yarn start
#   Frontend build cmd: yarn build
```
This creates `frontend/src-tauri/` (Rust crate) and `tauri.conf.json`.

### 2. Make it a "floating HUD"
In `tauri.conf.json` → `app.windows[0]`:
```json
{
  "decorations": false,
  "transparent": true,
  "alwaysOnTop": true,
  "skipTaskbar": true,
  "width": 480,
  "height": 720,
  "resizable": true,
  "shadow": false
}
```
And in `src-tauri/Cargo.toml`:
```toml
[dependencies]
tauri = { version = "2", features = ["tray-icon", "macos-private-api"] }
tauri-plugin-global-shortcut = "2"
tauri-plugin-positioner = "2"
```

### 3. Add a system-tray icon + global hotkey (e.g. Ctrl+Space)
```rust
// src-tauri/src/lib.rs
use tauri::tray::{TrayIconBuilder, MouseButton, MouseButtonState};
use tauri::Manager;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

#[tauri::command]
fn toggle_window(window: tauri::Window) {
    if window.is_visible().unwrap_or(false) {
        window.hide().ok();
    } else {
        window.show().ok();
        window.set_focus().ok();
    }
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_global_shortcut::Builder::new()
            .with_handler(|app, shortcut, event| {
                if event.state == ShortcutState::Pressed {
                    if let Some(w) = app.get_webview_window("main") {
                        toggle_window(w.as_ref().window());
                    }
                }
            })
            .build())
        .setup(|app| {
            // Tray
            let _tray = TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("JARVIS")
                .on_tray_icon_event(|tray, e| {
                    if let tauri::tray::TrayIconEvent::Click {
                        button: MouseButton::Left, button_state: MouseButtonState::Up, ..
                    } = e {
                        if let Some(w) = tray.app_handle().get_webview_window("main") {
                            toggle_window(w.as_ref().window());
                        }
                    }
                })
                .build(app)?;

            // Global hotkey: Ctrl+Space
            app.global_shortcut().register("CommandOrControl+Space")?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![toggle_window])
        .run(tauri::generate_context!())
        .expect("tauri error");
}
```

### 4. Local wake word with Porcupine (replaces browser SpeechRecognition)
```bash
cd src-tauri
cargo add pv_porcupine pv_recorder
```
```rust
// src-tauri/src/wake.rs — runs in a background thread, emits "wake" event to JS
use std::thread;
use tauri::{AppHandle, Emitter};
use pv_porcupine::PorcupineBuilder;
use pv_recorder::PvRecorderBuilder;

pub fn start_wake_listener(app: AppHandle, access_key: String, keyword_paths: Vec<String>) {
    thread::spawn(move || {
        let porcupine = PorcupineBuilder::new_with_keyword_paths(&access_key, &keyword_paths)
            .init().expect("porcupine init");
        let recorder = PvRecorderBuilder::new(porcupine.frame_length() as i32)
            .device_index(-1).init().expect("recorder init");
        recorder.start().expect("recorder start");
        loop {
            let frame = recorder.read().expect("read");
            if let Ok(idx) = porcupine.process(&frame) {
                if idx >= 0 {
                    app.emit("jarvis://wake", idx).ok();
                }
            }
        }
    });
}
```
On the React side, listen with `@tauri-apps/api/event`:
```js
import { listen } from "@tauri-apps/api/event";
useEffect(() => {
  const un = listen("jarvis://wake", () => recorder.start());
  return () => { un.then(f => f()); };
}, []);
```
Get a free **AccessKey** at https://console.picovoice.ai and download a `.ppn` keyword file (or train your own — they support any word/phrase).

### 5. Real screen capture (no permission popup, true single-monitor)
Use the `screenshots` crate:
```toml
screenshots = "0.8"
```
```rust
#[tauri::command]
fn capture_primary_screen() -> Result<String, String> {
    use screenshots::Screen;
    use base64::{Engine, engine::general_purpose::STANDARD};
    let s = Screen::all().map_err(|e| e.to_string())?
        .into_iter().next().ok_or("no screen")?;
    let img = s.capture().map_err(|e| e.to_string())?;
    let png = img.to_png(None).map_err(|e| e.to_string())?;
    Ok(STANDARD.encode(png))
}
```
React side: `import { invoke } from "@tauri-apps/api/core"; const b64 = await invoke("capture_primary_screen");`

Replace `lib/screen.js`'s `getDisplayMedia` with this call when running under Tauri (detect via `window.__TAURI__`).

### 6. Build the installer
```bash
yarn tauri build
# outputs target/release/bundle/{msi,nsis}/jarvis_*.{msi,exe}
```
Sign the .exe with `signtool` if you want SmartScreen to be quiet.

## What changes in the React code (minimal)
1. A small adapter `lib/desktop.js` that detects `window.__TAURI__` and prefers native APIs (Porcupine, screen capture, global hotkey) when present, otherwise falls back to the browser path you already have.
2. The same `useVoiceRecorder` + Whisper backend works as-is — MediaRecorder is supported in WebView2.
3. The same FastAPI backend works — point at `https://your-api.com` from the packaged app.

## Optional polish
- **Wake word "Sebastian"**: train a custom Porcupine model in their console (~$ free for personal). Drop the `.ppn` into `src-tauri/wake_words/`.
- **Auto-start on Windows boot**: `tauri-plugin-autostart`.
- **Update channel**: `tauri-plugin-updater` with a hosted JSON manifest.
- **Tray-only mode**: hide window on close, only show when hotkey/tray clicked.
- **Local-only mode**: bundle FastAPI as a sidecar via `tauri.conf.json`'s `bundle.externalBin`. Whisper stays cloud unless you swap to `whisper.cpp` for true offline.

That's the whole port. The web app you're using right now is ~95% of the desktop app already — Tauri just gives it tray icon, global hotkey, real wake word, and an installable .exe.
