import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Mic, MicOff, Settings, MessageSquare, Plus, Trash2, ScreenShare, Brain, Send, Power, Keyboard, Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { ScrollArea } from "../components/ui/scroll-area";
import { VoiceOrb } from "../components/VoiceOrb";
import { PersonalitySwitcher } from "../components/PersonalitySwitcher";
import { SettingsDialog } from "../components/SettingsDialog";
import { MemoryDialog } from "../components/MemoryDialog";
import { FloatingPopup } from "../components/FloatingPopup";
import { ScreenConfirmDialog, MemoryApprovalToast } from "../components/Dialogs";
import { Markdown } from "../components/Markdown";
import { useVoiceRecorder, useTTS, useWakeWord } from "../hooks/useVoice";
import { captureScreenshot } from "../lib/screen";
import { cue } from "../lib/sound";
import {
  createSession, listSessions, deleteSession, getMessages,
  sendChat, detectScreenIntent, createMemory, searchMemories, transcribeAudio,
} from "../lib/api";

const DEFAULT_SETTINGS = {
  provider: "openai",
  model: "gpt-5.2",
  useOwnKey: false,
  userApiKey: "",
  customPersonalityPrompt: "",
  memoryEnabled: true,
  speakResponses: true,
  wakeWord: "jarvis",
  autoCaptureScreen: false,
  voiceModeStyle: "wake-word",
  audioCues: true,
  silenceThreshold: 0.06,
  customProviders: [],          // OpenAI-compatible chat providers
  selectedProviderId: null,     // id of provider in customProviders to use
  customSTTProviders: [],       // OpenAI-compatible STT providers
  selectedSTTProviderId: null,
};

function loadSettings() {
  try {
    const raw = localStorage.getItem("jarvis_settings");
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {}
  return DEFAULT_SETTINGS;
}

export default function JarvisHome() {
  const [settings, setSettings] = React.useState(loadSettings);
  const [personality, setPersonality] = React.useState("engineer");
  const [sessions, setSessions] = React.useState([]);
  const [activeId, setActiveId] = React.useState(null);
  const [messages, setMessages] = React.useState([]);
  const [composer, setComposer] = React.useState("");
  const [thinking, setThinking] = React.useState(false);
  const [transcribing, setTranscribing] = React.useState(false);
  const [popupOpen, setPopupOpen] = React.useState(false);
  const [popupResponse, setPopupResponse] = React.useState("");
  const [popupShot, setPopupShot] = React.useState(null);
  const [voiceMode, setVoiceMode] = React.useState(false);
  const [showSettings, setShowSettings] = React.useState(false);
  const [showMemories, setShowMemories] = React.useState(false);
  const [confirmScreen, setConfirmScreen] = React.useState(null);
  const [memoryToast, setMemoryToast] = React.useState(null);
  const [pendingShot, setPendingShot] = React.useState(null);
  const [inIframe, setInIframe] = React.useState(false);
  const scrollRef = React.useRef(null);
  const tts = useTTS();

  const submitTextRef = React.useRef(() => {});
  const handleRecordingStop = async ({ blob, duration }) => {
    if (!blob || duration < 400) {
      toast("No audio captured — try again");
      return;
    }
    // eslint-disable-next-line no-console
    console.log("[transcribe] uploading blob", { size: blob.size, type: blob.type, duration });
    setTranscribing(true);
    if (settings.audioCues) cue("send");
    let text = "";
    try {
      const sttProfile = (settings.customSTTProviders || []).find((p) => p.id === settings.selectedSTTProviderId);
      const customSTT = sttProfile && sttProfile.base_url && sttProfile.api_key
        ? { base_url: sttProfile.base_url, api_key: sttProfile.api_key, model: sttProfile.model || "whisper-1" }
        : null;
      text = await transcribeAudio(blob, "en", customSTT);
      // eslint-disable-next-line no-console
      console.log("[transcribe] result:", JSON.stringify(text));
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error("[transcribe] failed", e, e?.response?.data);
      const detail = e?.response?.data?.detail || e.message || "Transcription failed";
      toast.error("Transcription failed: " + detail);
      setTranscribing(false);
      return;
    }
    setTranscribing(false);
    if (!text || !text.trim()) {
      toast("I didn't catch that — try speaking a bit louder.");
      return;
    }
    // eslint-disable-next-line no-console
    console.log("[transcribe] submitting:", text);
    await submitTextRef.current(text);
  };

  const recorder = useVoiceRecorder({
    onStop: handleRecordingStop,
    silenceMs: 1800,
    minMs: 700,
    maxMs: 5 * 60 * 1000,
    silenceThreshold: settings.silenceThreshold,
  });

  // Wake word — only used when voiceModeStyle === "wake-word".
  // SpeechRecognition runs locally in the browser; no API hit.
  useWakeWord({
    wakeWord: settings.wakeWord,
    enabled:
      voiceMode &&
      settings.voiceModeStyle !== "always-on" &&
      !recorder.recording &&
      !transcribing &&
      !thinking &&
      !tts.speaking,
    onWake: () => {
      try { tts.cancel(); } catch {}
      if (settings.audioCues) cue("ready");
      setTimeout(() => { recorder.start(); }, 250);
    },
  });

  // Always-on mode: as soon as we're idle (not recording / transcribing / thinking / speaking)
  // immediately re-arm the recorder. Loops indefinitely until user exits voice mode.
  React.useEffect(() => {
    if (!voiceMode) return;
    if (settings.voiceModeStyle !== "always-on") return;
    if (recorder.recording || transcribing || thinking || tts.speaking) return;
    const id = setTimeout(() => {
      if (settings.audioCues) cue("ready");
      recorder.start();
    }, 350);
    return () => clearTimeout(id);
  }, [voiceMode, settings.voiceModeStyle, settings.audioCues, recorder.recording, transcribing, thinking, tts.speaking]); // eslint-disable-line

  // Persist settings
  React.useEffect(() => { localStorage.setItem("jarvis_settings", JSON.stringify(settings)); }, [settings]);

  // Iframe detection
  React.useEffect(() => {
    try {
      if (window.self !== window.top) setInIframe(true);
    } catch { setInIframe(true); }
  }, []);

  // Initial load
  React.useEffect(() => {
    (async () => {
      try {
        let data = await listSessions();
        if (data.length === 0) {
          const s = await createSession(personality, "First conversation");
          data = [s];
        }
        setSessions(data);
        setActiveId(data[0].id);
      } catch {
        toast.error("Backend not reachable");
      }
    })();
    // eslint-disable-next-line
  }, []);

  React.useEffect(() => {
    if (!activeId) return;
    (async () => {
      try {
        const m = await getMessages(activeId);
        setMessages(m);
      } catch {}
    })();
  }, [activeId]);

  React.useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, thinking, transcribing]);

  const orbState = thinking || transcribing
    ? "thinking"
    : tts.speaking
      ? "speaking"
      : recorder.recording
        ? "listening"
        : "idle";

  const newSession = async () => {
    const s = await createSession(personality, "New conversation");
    setSessions((prev) => [s, ...prev]);
    setActiveId(s.id);
    setMessages([]);
  };

  const removeSession = async (id) => {
    await deleteSession(id);
    setSessions((prev) => prev.filter((s) => s.id !== id));
    if (activeId === id) {
      const remaining = sessions.filter((s) => s.id !== id);
      if (remaining.length) setActiveId(remaining[0].id);
      else newSession();
    }
  };

  const speakIfEnabled = (text) => {
    if (settings.speakResponses && text) tts.speak(text);
  };

  const submitText = async (rawText, opts = {}) => {
    const text = (rawText || "").trim();
    if (!text) return;
    if (!activeId) {
      // eslint-disable-next-line no-console
      console.warn("[submitText] no activeId — creating a new session first");
      try {
        const s = await createSession(personality, text.slice(0, 48));
        setSessions((prev) => [s, ...prev]);
        setActiveId(s.id);
        // Pass through: use the new session id directly
        await actuallySend(text, opts.imageBase64 || null, opts.screenshotPreview || null, s.id);
      } catch (e) {
        toast.error("Couldn't start a conversation");
      }
      return;
    }
    setComposer("");

    let imageBase64 = opts.imageBase64 || null;
    let screenshotPreview = opts.screenshotPreview || null;

    if (!imageBase64) {
      try {
        const needs = await detectScreenIntent(text);
        if (needs) {
          if (settings.autoCaptureScreen) {
            // Skip confirmation — capture immediately and continue
            try {
              const shot = await captureScreenshot();
              imageBase64 = shot.base64;
              screenshotPreview = shot.dataUrl;
            } catch (err) {
              toast.error("Screen capture failed; answering without screen");
            }
          } else {
            setConfirmScreen({ text });
            setPendingShot({ text });
            return;
          }
        }
      } catch {}
    }

    await actuallySend(text, imageBase64, screenshotPreview);
  };

  // Keep ref pointing to latest submitText so the voice pipeline always calls the current version
  React.useEffect(() => { submitTextRef.current = submitText; });

  const actuallySend = async (text, imageBase64, screenshotPreview, sessionIdOverride) => {
    const sid = sessionIdOverride || activeId;
    if (!sid) {
      toast.error("No active session");
      return;
    }
    setThinking(true);

    const tempUser = {
      id: "tmp-" + Date.now(),
      role: "user",
      text,
      has_image: !!imageBase64,
      timestamp: new Date().toISOString(),
    };
    setMessages((m) => [...m, tempUser]);

    try {
      let memories = null;
      if (settings.memoryEnabled) {
        try {
          const ms = await searchMemories(text);
          memories = ms.map((x) => x.content);
        } catch {}
      }

      const data = await sendChat({
        session_id: sid,
        text,
        image_base64: imageBase64,
        personality,
        custom_personality_prompt: settings.customPersonalityPrompt,
        model: settings.model,
        provider: settings.provider,
        user_api_key: settings.useOwnKey ? settings.userApiKey : null,
        memories,
        custom_provider: (() => {
          const cp = (settings.customProviders || []).find((p) => p.id === settings.selectedProviderId);
          if (!cp || !cp.base_url || !cp.api_key || !cp.model) return null;
          return {
            base_url: cp.base_url,
            api_key: cp.api_key,
            model: cp.model,
            supports_vision: !!cp.supports_vision,
          };
        })(),
      });

      const assistantMsg = {
        id: "tmp-a-" + Date.now(),
        role: "assistant",
        text: data.text,
        has_image: false,
        timestamp: new Date().toISOString(),
      };
      setMessages((m) => [...m, assistantMsg]);

      const voicePart = data.voice || data.text;
      speakIfEnabled(voicePart);

      if (data.has_code_or_long || imageBase64) {
        setPopupResponse(data.detail || data.text);
        setPopupShot(screenshotPreview || null);
        setPopupOpen(true);
      }

      if (looksLikeMemoryWorthy(text)) {
        const candidate = extractMemoryCandidate(text);
        if (candidate) setMemoryToast({ content: candidate });
      }
    } catch (e) {
      const detail = e?.response?.data?.detail || e.message || "Request failed";
      toast.error(detail);
    } finally {
      setThinking(false);
    }
  };

  const onConfirmScreen = async () => {
    const ctx = pendingShot;
    setConfirmScreen(null);
    if (!ctx) return;
    try {
      const { dataUrl, base64 } = await captureScreenshot();
      setPendingShot(null);
      await actuallySend(ctx.text, base64, dataUrl);
    } catch {
      toast.error("Screen capture cancelled or failed");
      setPendingShot(null);
      await actuallySend(ctx.text, null, null);
    }
  };

  const onCancelScreen = async () => {
    const ctx = pendingShot;
    setConfirmScreen(null);
    setPendingShot(null);
    if (ctx) await actuallySend(ctx.text, null, null);
  };

  const manualAttachScreen = async () => {
    try {
      const { dataUrl, base64 } = await captureScreenshot();
      const text = composer.trim() || "Look at this screen and explain what you see.";
      setComposer("");
      await actuallySend(text, base64, dataUrl);
    } catch {
      toast.error("Screen capture cancelled");
    }
  };

  // Push-to-talk: orb / mic click
  const orbPushToTalk = async () => {
    if (tts.speaking) { tts.cancel(); return; }
    if (transcribing || thinking) return;
    if (recorder.recording) {
      recorder.stop();
      return;
    }
    const ok = await recorder.start();
    if (!ok && recorder.error) {
      const err = recorder.error;
      const map = {
        "not-allowed": "Microphone permission denied. Click the lock icon → Microphone → Allow, then reload.",
        "NotAllowedError": "Microphone permission denied. Click the lock icon → Microphone → Allow, then reload.",
        "not-supported": "Your browser doesn't support audio recording. Use Chrome or Edge.",
        "NotFoundError": "No microphone detected. Check your audio device.",
      };
      toast.error(map[err.code] || err.message || "Could not start microphone");
    }
  };

  const toggleVoiceMode = () => {
    if (!recorder.supported) {
      toast.error("Audio recording not supported in this browser. Use Chrome or Edge.");
      return;
    }
    if (voiceMode) {
      setVoiceMode(false);
      if (recorder.recording) recorder.cancel();
      return;
    }
    setVoiceMode(true);
    if (settings.voiceModeStyle === "always-on") {
      toast(`Voice mode ON — speak anytime`, { duration: 2500 });
    } else {
      toast(`Voice mode ON — say "${settings.wakeWord}"`, { duration: 2500 });
    }
  };

  const saveCandidateMemory = async () => {
    if (!memoryToast) return;
    try { await createMemory(memoryToast.content); toast.success("Saved to memory"); }
    catch { toast.error("Failed to save memory"); }
    finally { setMemoryToast(null); }
  };

  const savePopupResponseMemory = async () => {
    const content = (popupResponse || "").slice(0, 500);
    if (!content) return;
    try { await createMemory(content, ["from-response"]); toast.success("Saved response to memory"); }
    catch { toast.error("Failed to save"); }
  };

  const openInNewTab = () => window.open(window.location.href, "_blank", "noopener");

  const vuPct = Math.round(recorder.level * 100);

  // ============ UI ============
  return (
    <div className="App min-h-screen text-white relative" data-testid="jarvis-home">
      {inIframe && (
        <div
          className="fixed top-0 inset-x-0 z-[70] bg-[#FFD60A] text-black px-4 py-2 flex items-center justify-center gap-3 text-xs font-mono tracking-wider"
          data-testid="iframe-warning-banner"
        >
          <span>VOICE FEATURES ARE BLOCKED IN PREVIEW-IN-EDITOR. OPEN IN A NEW TAB FOR MIC ACCESS.</span>
          <button onClick={openInNewTab} className="underline font-bold hover:no-underline" data-testid="open-in-new-tab">
            OPEN IN NEW TAB →
          </button>
        </div>
      )}

      {/* Voice-only mode overlay */}
      <AnimatePresence>
        {voiceMode && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-black/95 backdrop-blur-md"
            data-testid="voice-mode-overlay"
          >
            <div className="absolute top-6 left-6 label-mono">JARVIS // VOICE MODE</div>
            <div className="absolute top-6 right-6">
              <Button
                variant="ghost" onClick={toggleVoiceMode}
                className="text-zinc-300 hover:text-white hover:bg-white/5 font-mono text-xs tracking-wider"
                data-testid="exit-voice-mode"
              >
                <Power size={14} className="mr-1" /> EXIT VOICE MODE
              </Button>
            </div>
            <VoiceOrb state={orbState} size={280} onClick={orbPushToTalk} dataTestId="voice-mode-orb" />
            <div className="mt-10 text-center max-w-md w-full px-6">
              <div className="label-mono mb-2">
                {recorder.recording
                  ? "RECORDING — SPEAK NOW"
                  : transcribing
                    ? "TRANSCRIBING…"
                    : thinking
                      ? "THINKING…"
                      : tts.speaking
                        ? "SPEAKING…"
                        : settings.voiceModeStyle === "always-on"
                          ? "LISTENING — SPEAK ANYTIME"
                          : `SAY "${(settings.wakeWord || "jarvis").toUpperCase()}" OR TAP THE ORB`}
              </div>
              {recorder.recording && <VuMeter level={recorder.level} />}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header */}
      <header className={`border-b border-white/[0.06] sticky ${inIframe ? "top-9" : "top-0"} z-30 bg-black/40 backdrop-blur-xl`}>
        <div className="px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-3" data-testid="brand">
              <div className="w-2.5 h-2.5 rounded-full bg-[#FFD60A] shadow-[0_0_10px_#FFD60A]" />
              <span className="font-display text-2xl font-light tracking-[0.2em]">JARVIS</span>
              <span className="label-mono ml-3 hidden md:inline">VOICE-FIRST ASSISTANT</span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <PersonalitySwitcher value={personality} onChange={setPersonality} />
            <Button
              variant="ghost" size="sm" onClick={() => setShowMemories(true)}
              className="text-zinc-300 hover:text-white hover:bg-white/5 font-mono text-xs tracking-wider"
              data-testid="open-memory-vault"
            >
              <Brain size={14} className="mr-1" /> MEMORY
            </Button>
            <Button
              variant="ghost" size="sm" onClick={() => setShowSettings(true)}
              className="text-zinc-300 hover:text-white hover:bg-white/5 font-mono text-xs tracking-wider"
              data-testid="open-settings"
            >
              <Settings size={14} className="mr-1" /> SETTINGS
            </Button>
          </div>
        </div>
      </header>

      {/* Main grid */}
      <div className="flex h-[calc(100vh-65px)]">
        <aside className="w-64 border-r border-white/[0.06] hidden md:flex flex-col">
          <div className="p-3">
            <Button
              onClick={newSession}
              className="w-full bg-[#FFD60A] text-black hover:bg-[#FFD60A]/90 font-mono tracking-wider text-xs"
              data-testid="new-session-btn"
            >
              <Plus size={14} className="mr-1" /> NEW
            </Button>
          </div>
          <ScrollArea className="flex-1 px-2 pb-3">
            <div className="space-y-1" data-testid="session-list">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className={`group flex items-center gap-2 px-2 py-2 rounded-md cursor-pointer text-sm border ${
                    activeId === s.id
                      ? "bg-white/[0.06] border-[#FFD60A]/30 text-white"
                      : "border-transparent text-zinc-400 hover:text-white hover:bg-white/[0.03]"
                  }`}
                  onClick={() => setActiveId(s.id)}
                  data-testid={`session-${s.id}`}
                >
                  <MessageSquare size={14} className="opacity-60 shrink-0" />
                  <span className="truncate flex-1">{s.title || "Conversation"}</span>
                  <button
                    onClick={(e) => { e.stopPropagation(); removeSession(s.id); }}
                    className="opacity-0 group-hover:opacity-100 text-zinc-500 hover:text-[#FF3B30]"
                    data-testid={`delete-session-${s.id}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </ScrollArea>
        </aside>

        <main className="flex-1 flex flex-col">
          {messages.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center px-6">
              <VoiceOrb state={orbState} onClick={orbPushToTalk} dataTestId="hero-orb" />
              <div className="mt-10 text-center">
                <div className="label-mono mb-3">{personality.toUpperCase()} MODE</div>
                <h1 className="font-display text-4xl sm:text-5xl font-light tracking-tighter mb-3">
                  How can I help?
                </h1>
                <p className="text-zinc-400 text-sm max-w-md mx-auto">
                  Click the orb or the mic to talk — recording stops automatically after a moment of silence.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex-1 overflow-hidden">
              <div ref={scrollRef} className="h-full overflow-y-auto px-4 md:px-10 py-8">
                <div className="max-w-3xl mx-auto space-y-6" data-testid="chat-messages">
                  {messages.map((m) => (<ChatBubble key={m.id} m={m} />))}
                  {(thinking || transcribing) && (
                    <div className="flex items-center gap-2 text-zinc-500 font-mono text-xs">
                      <Loader2 size={14} className="animate-spin text-[#FFD60A]" />
                      {transcribing ? "transcribing…" : "processing…"}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Composer */}
          <div className="border-t border-white/[0.06] p-3 md:p-4">
            <div className="max-w-3xl mx-auto">
              {recorder.recording && (
                <div className="mb-2 px-2">
                  <div className="flex items-center gap-3">
                    <span className="live-dot" />
                    <span className="label-mono text-[#FFD60A]">RECORDING — auto-stops on silence</span>
                    <span className="ml-auto text-xs font-mono text-zinc-400" data-testid="vu-pct">{vuPct}%</span>
                  </div>
                  <VuMeter level={recorder.level} />
                </div>
              )}
              {transcribing && (
                <div className="mb-2 px-2 flex items-center gap-2">
                  <Loader2 size={12} className="animate-spin text-[#FFD60A]" />
                  <span className="label-mono text-[#FFD60A]">TRANSCRIBING via WHISPER</span>
                </div>
              )}
              <div className="flex items-end gap-2 glass rounded-xl p-2">
                <button
                  onClick={orbPushToTalk}
                  title={recorder.recording ? "Stop & send" : "Talk (push-to-talk)"}
                  disabled={transcribing || thinking}
                  className={`p-3 rounded-lg ${recorder.recording ? "bg-[#FFD60A]/20 text-[#FFD60A]" : "text-zinc-300 hover:text-white hover:bg-white/5"} disabled:opacity-50`}
                  data-testid="composer-mic-btn"
                >
                  {recorder.recording ? <MicOff size={18} /> : <Mic size={18} />}
                </button>
                <button
                  onClick={toggleVoiceMode}
                  title="Hands-free wake-word mode"
                  className={`p-3 rounded-lg ${voiceMode ? "bg-[#FFD60A]/20 text-[#FFD60A]" : "text-zinc-300 hover:text-white hover:bg-white/5"}`}
                  data-testid="composer-wake-btn"
                >
                  <Power size={18} />
                </button>
                <button
                  onClick={manualAttachScreen}
                  title="Capture screen"
                  className="p-3 rounded-lg text-zinc-300 hover:text-white hover:bg-white/5"
                  data-testid="composer-screen-btn"
                >
                  <ScreenShare size={18} />
                </button>
                <Input
                  value={composer}
                  onChange={(e) => setComposer(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      submitText(composer);
                    }
                  }}
                  placeholder={recorder.recording ? "Recording…" : transcribing ? "Transcribing…" : "Ask anything, or press the mic"}
                  className="flex-1 bg-transparent border-0 focus-visible:ring-0 text-white placeholder:text-zinc-500 text-base"
                  data-testid="composer-input"
                />
                <Button
                  onClick={() => submitText(composer)}
                  disabled={!composer.trim() || thinking}
                  className="bg-[#FFD60A] text-black hover:bg-[#FFD60A]/90 font-mono tracking-wider text-xs disabled:opacity-50"
                  data-testid="composer-send-btn"
                >
                  <Send size={14} className="mr-1" /> SEND
                </Button>
              </div>
              <div className="text-[10px] font-mono text-zinc-600 mt-2 px-2 tracking-[0.15em] flex items-center gap-3 flex-wrap">
                <span><Keyboard size={10} className="inline mr-1" />ENTER to send</span>
                <span>•</span>
                <span>{(() => {
                  const cp = (settings.customProviders || []).find((p) => p.id === settings.selectedProviderId);
                  if (cp) return `LLM: ${cp.name.toUpperCase()} / ${cp.model}`;
                  return `LLM: ${settings.useOwnKey ? "OWN KEY" : "EMERGENT"} / ${settings.model.toUpperCase()}`;
                })()}</span>
                <span>•</span>
                <span>{(() => {
                  const sp = (settings.customSTTProviders || []).find((p) => p.id === settings.selectedSTTProviderId);
                  if (sp) return `STT: ${sp.name.toUpperCase()}`;
                  return "STT: WHISPER";
                })()}</span>
              </div>
            </div>
          </div>
        </main>
      </div>

      <SettingsDialog open={showSettings} onOpenChange={setShowSettings} settings={settings} onSave={setSettings} />
      <MemoryDialog open={showMemories} onOpenChange={setShowMemories} />
      <FloatingPopup
        open={popupOpen} onClose={() => setPopupOpen(false)}
        response={popupResponse} screenshot={popupShot} onSaveMemory={savePopupResponseMemory}
      />
      <ScreenConfirmDialog
        open={!!confirmScreen} queryText={confirmScreen?.text}
        onConfirm={onConfirmScreen} onCancel={onCancelScreen}
      />
      <MemoryApprovalToast
        open={!!memoryToast} suggestion={memoryToast?.content}
        onSave={saveCandidateMemory} onDiscard={() => setMemoryToast(null)}
      />
    </div>
  );
}

function VuMeter({ level }) {
  const bars = 32;
  const active = Math.round((level || 0) * bars);
  return (
    <div className="flex items-center gap-[2px] h-6 mt-1" data-testid="vu-meter" aria-label="audio level">
      {Array.from({ length: bars }).map((_, i) => {
        const on = i < active;
        const h = 30 + (i / bars) * 70;
        return (
          <div
            key={i}
            className="w-[3px] rounded-sm transition-[height,background] duration-75"
            style={{
              height: on ? `${h}%` : "10%",
              background: on ? (i > bars * 0.75 ? "#FF3B30" : "#FFD60A") : "rgba(255,255,255,0.08)",
              boxShadow: on ? `0 0 6px ${i > bars * 0.75 ? "#FF3B30" : "#FFD60A"}` : "none",
            }}
          />
        );
      })}
    </div>
  );
}

function ChatBubble({ m }) {
  const isUser = m.role === "user";
  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`} data-testid={`chat-bubble-${m.role}`}>
      <div className={`max-w-[85%] px-4 py-3 rounded-xl ${isUser ? "bg-white/[0.05] border border-white/10 text-white" : "text-zinc-100"}`}>
        {!isUser && <div className="label-mono mb-2 text-[#FFD60A]">JARVIS</div>}
        {m.has_image && isUser && (
          <div className="text-xs text-[#FFD60A] mb-2 font-mono flex items-center gap-1">
            <ScreenShare size={12} /> screen attached
          </div>
        )}
        {isUser ? (
          <div className="whitespace-pre-wrap text-base">{m.text}</div>
        ) : (
          <Markdown>{m.text}</Markdown>
        )}
      </div>
    </div>
  );
}

function looksLikeMemoryWorthy(text) {
  const t = text.toLowerCase();
  return /\b(remember|note|keep in mind|i (am|like|prefer|study|live|use)|my name is|my favorite|my goal)\b/.test(t);
}
function extractMemoryCandidate(text) {
  const m = text.match(/\b(?:remember|note|keep in mind)[:,]?\s*(.+)/i);
  if (m && m[1]) return m[1].trim();
  return text.length < 200 ? text : null;
}
