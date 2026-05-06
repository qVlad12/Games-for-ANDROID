# JARVIS — Voice-First AI Desktop Assistant (PRD)

## Original problem statement
Build a voice-first AI assistant focused on schoolwork, productivity, light coding, and casual conversation.
Strictly reactive (no proactive monitoring). Wake-word activation ("Jarvis"), low-latency STT/TTS,
manual screen capture with explicit confirmation, three UI modes (voice-only / floating popup / normal chatbot),
personality modes (Engineer / Chill / Unhinged / Custom), memory system with user approval (RAG),
no automation (no mouse/keyboard/file control), strictly advisory.

## Architecture
- **Backend**: FastAPI + MongoDB (Motor) + emergentintegrations LlmChat (multimodal text+image).
  Routes under `/api`: `/health`, `/sessions`, `/sessions/:id/messages`, `/chat`, `/intent/screen`, `/memories`, `/memories/search`.
- **Frontend**: React 19 + TailwindCSS + Shadcn UI + Framer Motion. Browser Web Speech API (STT/TTS, wake word),
  `getDisplayMedia` for one-shot screen capture. Settings persisted to localStorage (`jarvis_settings`).
- **LLM**: GPT-5.2 default via Emergent Universal Key (toggleable to user-provided OpenAI/Anthropic/Gemini key).

## User personas
- Student needing math/coding/concept help
- Productivity user wanting fast, voice-first Q&A
- Casual user who enjoys an entertaining AI personality

## What's been implemented (2026-02)
- Voice orb with idle / listening / thinking / speaking states (Framer Motion)
- Wake-word continuous mode (Voice Mode) and push-to-talk
- Smart screen-capture intent detection + permission dialog before any capture
- Manual screen capture button in the composer
- Voice/Detail response splitting — short voice summary spoken, code/long content shown only in floating popup
- Personality switcher (Engineer / Chill / Unhinged / Custom) with custom prompt setting
- Memory vault: create/list/delete + naive keyword RAG with user-approval toast
- Sessions sidebar (create, switch, delete) with markdown chat (code highlighting via Prism)
- Settings dialog: model, own/Emergent key, custom personality, memory toggle, TTS toggle, wake word

## Prioritized backlog
- P1: Streaming token responses (visible typing animation) for lower perceived latency
- P1: Embedding-based memory retrieval (currently keyword token match)
- P1: Picovoice Porcupine for true on-device wake word (less false-fires than browser STT)
- P2: Drag/resize the floating popup; multi-monitor screen-region selector
- P2: Export chat / share link
- P2: Voice profile selection (browser TTS voice picker UI)
- P3: Whisper STT + ElevenLabs TTS provider option
- P3: Deployable Electron wrapper for true desktop floating-window UX

## Test status
- `/app/test_reports/iteration_1.json`: 13/13 backend pytest pass, 100% frontend E2E pass.
- Tests at `/app/backend/tests/test_jarvis_backend.py`.
