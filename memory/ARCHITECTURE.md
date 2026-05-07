# Architecture — Web + Desktop, Multi-Provider

## High-level
```
┌──────────────────────────────────────────────────────────────────────┐
│ Frontend (React 19, Tailwind, KaTeX, Framer Motion)                  │
│  • src/pages/JarvisHome.jsx ............ main page + voice loop      │
│  • src/components/SettingsDialog ....... 4-tab settings              │
│  • src/components/ProviderManager ...... CRUD for OpenAI-compat APIs │
│  • src/hooks/useVoice .................. recorder + wake word + TTS  │
│  • src/lib/api.js ...................... axios client (overridable   │
│                                          backend URL via localStorage)│
│  • src/lib/screen.js ................... browser or native capture   │
│  • src/lib/desktop.js .................. Tauri runtime adapter       │
│  • src/lib/sound.js .................... web-audio cues              │
│                                                                      │
│ ── runs identically in browser AND inside Tauri WebView ──           │
└──────────────────────────────────────────────────────────────────────┘
                              │
                              │  HTTPS  (REACT_APP_BACKEND_URL or
                              │          jarvis_backend_url localStorage)
                              ▼
┌──────────────────────────────────────────────────────────────────────┐
│ Backend (FastAPI, Python)                                            │
│  • /api/health, /api/sessions/*, /api/memories/*, /api/intent/screen │
│  • /api/chat                                                         │
│      ├── if custom_provider set:                                     │
│      │    └─ openai.AsyncOpenAI(base_url, api_key) → OpenAI-compat   │
│      │       Chat Completions (Groq, OpenRouter, Together, Mistral,  │
│      │       DeepSeek, xAI, Perplexity, Ollama, LM Studio, vLLM, …)  │
│      └── else: emergentintegrations.LlmChat (Emergent Universal Key  │
│           or user-supplied OpenAI key)                               │
│  • /api/transcribe (multipart audio)                                 │
│      ├── if custom_stt set: httpx → {base_url}/audio/transcriptions  │
│      └── else: emergentintegrations.OpenAISpeechToText (whisper-1)   │
└──────────────────────────────────────────────────────────────────────┘
                              │
                              ▼
                      ┌──────────────┐
                      │   MongoDB    │  (sessions, messages, memories)
                      └──────────────┘
```

## Why the dual code path
- **Default (Emergent / OpenAI / Anthropic / Gemini)** keeps using the proven `emergentintegrations` SDK so existing behavior, vision support, and the Universal Key keep working without changes.
- **Any other provider** uses the OpenAI Chat Completions standard via the official `openai` Python SDK with `base_url` set. This is what Groq, OpenRouter, Together, Mistral, DeepSeek, xAI, Perplexity, Ollama, LM Studio, vLLM, and most other providers expose. Vision works the same way (`image_url` content parts) for any provider that supports it.
- The frontend just sends a `custom_provider` object on the `/api/chat` body when one is selected. No code change needed when adding a new provider — just paste base URL, key, model name into the Settings → Providers tab.

## Adding a new provider (UI workflow)
1. Open Settings → **PROVIDERS** tab.
2. Pick from the **+ FROM PRESET** dropdown (OpenRouter, Groq, Together, Mistral, DeepSeek, Anthropic, Gemini, xAI, Perplexity, Ollama, LM Studio) or **+ BLANK** for anything else.
3. Fill in base URL, API key, model id. Toggle "Supports vision" if the model accepts images.
4. Click the ⭐ to make that provider the active one (or unstar to fall back to the default model).
5. STT providers work the same way (Groq Whisper, OpenAI Whisper, local whisper.cpp).

## Desktop architecture (Tauri)
- `frontend/src-tauri/` is a complete Tauri 2.x crate.
- `tauri.conf.json` configures a transparent, frameless, always-on-top 480×720 floating window with system tray and `Ctrl+Space` global hotkey.
- `src-tauri/src/lib.rs` exposes:
  - `toggle_window` — show/hide the HUD
  - `capture_primary_screen` — instant single-monitor PNG (no permission popup)
  - `start_wake_listener` / `stop_wake_listener` — stubs ready for Picovoice Porcupine
- The React layer auto-detects Tauri via `window.__TAURI__`. When detected:
  - `lib/screen.js` calls `invoke("capture_primary_screen")` → no `getDisplayMedia` popup.
  - `lib/desktop.js` exposes `listenEvent("jarvis://wake", ...)` ready for native wake-word events.
- The backend stays cloud-hosted by default. Override `Settings → Advanced → Backend URL` to point the desktop app at any FastAPI deployment (or self-host).

## Build the .exe
On a Windows machine with Rust + MSVC build tools:
```bash
cd frontend
yarn install
yarn tauri:build
# → src-tauri/target/release/bundle/nsis/JARVIS_*_x64-setup.exe
```
Full guide: `frontend/src-tauri/README.md`.

## Code-quality cleanups in this pass
- Backend URL is now overridable at runtime (localStorage `jarvis_backend_url`) so the same React build can ship as both the Emergent web preview and the Windows app.
- `/api/chat` no longer fails when `session_id` is missing — auto-creates a session.
- `/api/transcribe` accepts `ogg`, `oga`, `flac` in addition to webm/mp3/wav/m4a.
- Custom provider errors return clean HTTP 502 with the provider's message rather than a 500 stack trace.
- Stale-closure bug in the voice pipeline (where `submitText` captured an initial null `activeId`) is fixed via `submitTextRef`.
- Math renderer handles malformed LaTeX gracefully (amber pill instead of red error block).
