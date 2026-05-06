import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Mic, MicOff, Settings, MessageSquare, Plus, Trash2, ScreenShare, Brain, Send, X, Power, Keyboard,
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
import { useSpeech } from "../hooks/useSpeech";
import { captureScreenshot } from "../lib/screen";
import {
  createSession, listSessions, deleteSession, getMessages,
  sendChat, detectScreenIntent, createMemory, searchMemories,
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
  const [popupOpen, setPopupOpen] = React.useState(false);
  const [popupResponse, setPopupResponse] = React.useState("");
  const [popupShot, setPopupShot] = React.useState(null);
  const [voiceMode, setVoiceMode] = React.useState(false); // hides UI when active
  const [wakeArmed, setWakeArmed] = React.useState(false);
  const [showSettings, setShowSettings] = React.useState(false);
  const [showMemories, setShowMemories] = React.useState(false);
  const [confirmScreen, setConfirmScreen] = React.useState(null); // { text }
  const [memoryToast, setMemoryToast] = React.useState(null); // { content }
  const [pendingShot, setPendingShot] = React.useState(null);
  const onSpeechError = React.useCallback((code, message) => {
    const map = {
      "not-allowed": "Microphone permission denied. Click the lock icon in the URL bar → Microphone → Allow, then reload.",
      "service-not-allowed": "Browser blocked speech recognition. Try Chrome or Edge over HTTPS.",
      "audio-capture": "No microphone detected. Check your audio input device.",
      "not-supported": "Speech recognition isn't supported here. Use Chrome or Edge.",
      "no-speech": "I didn't hear anything. Try again.",
      "network": "Network error reaching the speech service. Check your connection.",
      "aborted": null, // silent
    };
    const msg = map[code];
    if (msg === null) return;
    toast.error(msg || `Speech error: ${code}${message ? " — " + message : ""}`);
  }, []);
  const speech = useSpeech({ onError: onSpeechError });
  const scrollRef = React.useRef(null);

  // Persist settings
  React.useEffect(() => {
    localStorage.setItem("jarvis_settings", JSON.stringify(settings));
  }, [settings]);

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
      } catch (e) {
        toast.error("Backend not reachable");
      }
    })();
    // eslint-disable-next-line
  }, []);

  // Load messages for active session
  React.useEffect(() => {
    if (!activeId) return;
    (async () => {
      try {
        const m = await getMessages(activeId);
        setMessages(m);
      } catch {}
    })();
  }, [activeId]);

  // Auto scroll
  React.useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, thinking]);

  // Detect iframe context (preview-in-editor may block microphone)
  const [inIframe, setInIframe] = React.useState(false);
  React.useEffect(() => {
    try {
      if (window.self !== window.top) {
        setInIframe(true);
        // eslint-disable-next-line no-console
        console.warn("[Jarvis] Running inside an iframe — microphone may be blocked. Open the preview in a new tab for voice features.");
      }
    } catch {
      setInIframe(true);
    }
  }, []);

  const openInNewTab = () => {
    window.open(window.location.href, "_blank", "noopener");
  };

  const orbState = thinking ? "thinking" : speech.speaking ? "speaking" : speech.listening ? "listening" : "idle";

  const newSession = async () => {
    const s = await createSession(personality, "New conversation");
    setSessions((prev) => [s, ...prev]);
    setActiveId(s.id);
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
    if (settings.speakResponses && text) speech.speak(text);
  };

  // Core: send a message
  const submitText = async (rawText, opts = {}) => {
    const text = (rawText || "").trim();
    if (!text || !activeId) return;
    setComposer("");

    // 1. Decide if screen needed (unless user already attached one)
    let imageBase64 = opts.imageBase64 || null;
    let screenshotPreview = opts.screenshotPreview || null;

    if (!imageBase64) {
      try {
        const needs = await detectScreenIntent(text);
        if (needs) {
          // ask permission via dialog
          setConfirmScreen({ text });
          // Stash composer text in pending state — wait for user choice via callback
          setPendingShot({ text });
          return;
        }
      } catch {}
    }

    await actuallySend(text, imageBase64, screenshotPreview);
  };

  const actuallySend = async (text, imageBase64, screenshotPreview) => {
    setThinking(true);

    // optimistic add
    const tempUser = {
      id: "tmp-" + Date.now(),
      role: "user",
      text,
      has_image: !!imageBase64,
      timestamp: new Date().toISOString(),
    };
    setMessages((m) => [...m, tempUser]);

    try {
      // Memory retrieval
      let memories = null;
      if (settings.memoryEnabled) {
        try {
          const ms = await searchMemories(text);
          memories = ms.map((x) => x.content);
        } catch {}
      }

      const data = await sendChat({
        session_id: activeId,
        text,
        image_base64: imageBase64,
        personality,
        custom_personality_prompt: settings.customPersonalityPrompt,
        model: settings.model,
        provider: settings.provider,
        user_api_key: settings.useOwnKey ? settings.userApiKey : null,
        memories,
      });

      const assistantMsg = {
        id: "tmp-a-" + Date.now(),
        role: "assistant",
        text: data.text,
        has_image: false,
        timestamp: new Date().toISOString(),
      };
      setMessages((m) => [...m, assistantMsg]);

      // Speak
      const voicePart = data.voice || data.text;
      speakIfEnabled(voicePart);

      // Popup if complex
      if (data.has_code_or_long || imageBase64) {
        setPopupResponse(data.detail || data.text);
        setPopupShot(screenshotPreview || null);
        setPopupOpen(true);
      }

      // Memory hint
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
    } catch (e) {
      toast.error("Screen capture cancelled or failed");
      setPendingShot(null);
      // proceed without image
      await actuallySend(ctx.text, null, null);
    }
  };

  const onCancelScreen = async () => {
    const ctx = pendingShot;
    setConfirmScreen(null);
    setPendingShot(null);
    if (ctx) await actuallySend(ctx.text, null, null);
  };

  // Manual screen attach button
  const manualAttachScreen = async () => {
    try {
      const { dataUrl, base64 } = await captureScreenshot();
      const text = composer.trim() || "Look at this screen and explain what you see.";
      setComposer("");
      await actuallySend(text, base64, dataUrl);
    } catch (e) {
      toast.error("Screen capture cancelled");
    }
  };

  // Voice: wake word logic
  const handleVoiceFinal = React.useCallback(async (finalText) => {
    if (!finalText) return;
    const lower = finalText.toLowerCase();
    const wake = (settings.wakeWord || "jarvis").toLowerCase();
    if (wakeArmed) {
      // armed: send the captured query and disarm
      setWakeArmed(false);
      // Stop continuous listening to capture cleanly
      speech.stop();
      submitText(finalText);
    } else {
      // listen for wake word
      if (lower.includes(wake)) {
        // Anything after wake word counts as the query
        const idx = lower.indexOf(wake);
        const tail = finalText.slice(idx + wake.length).trim().replace(/^[,.\s!?]+/, "");
        if (tail.length >= 2) {
          // user said wake word + question in same breath
          speech.stop();
          submitText(tail);
        } else {
          // arm: prompt user
          setWakeArmed(true);
          speech.speak("Yes?");
          toast("Listening…", { duration: 1500 });
        }
      }
    }
  }, [settings.wakeWord, wakeArmed, speech]); // eslint-disable-line

  // Toggle voice mode (continuous wake-word listening)
  const toggleVoiceMode = async () => {
    if (!speech.supported) {
      toast.error("Speech recognition not supported in this browser. Try Chrome or Edge.");
      return;
    }
    if (voiceMode) {
      speech.stop();
      setVoiceMode(false);
      setWakeArmed(false);
      return;
    }
    const ok = await speech.startContinuous(handleVoiceFinal);
    if (ok) {
      setVoiceMode(true);
      toast(`Listening for "${settings.wakeWord}"`, { duration: 2000 });
    }
  };

  // Push-to-talk: orb click to talk once
  const orbPushToTalk = async () => {
    if (speech.speaking) {
      speech.cancelSpeak();
      return;
    }
    if (speech.listening) {
      speech.stop();
      return;
    }
    if (!speech.supported) {
      toast.error("Speech recognition not supported. Use Chrome or Edge.");
      return;
    }
    const ok = await speech.start((finalText) => {
      speech.stop();
      submitText(finalText);
    });
    if (ok) {
      toast("Listening… speak now", { duration: 1500 });
    }
  };

  // Save memory candidate
  const saveCandidateMemory = async () => {
    if (!memoryToast) return;
    try {
      await createMemory(memoryToast.content);
      toast.success("Saved to memory");
    } catch {
      toast.error("Failed to save memory");
    } finally {
      setMemoryToast(null);
    }
  };

  // Save the popup response itself as memory
  const savePopupResponseMemory = async () => {
    const content = (popupResponse || "").slice(0, 500);
    if (!content) return;
    try {
      await createMemory(content, ["from-response"]);
      toast.success("Saved response to memory");
    } catch {
      toast.error("Failed to save");
    }
  };

  // ============ UI ============
  return (
    <div className="App min-h-screen text-white relative" data-testid="jarvis-home">
      {/* Iframe warning banner */}
      {inIframe && (
        <div
          className="fixed top-0 inset-x-0 z-[70] bg-[#FFD60A] text-black px-4 py-2 flex items-center justify-center gap-3 text-xs font-mono tracking-wider"
          data-testid="iframe-warning-banner"
        >
          <span>VOICE FEATURES ARE BLOCKED IN PREVIEW-IN-EDITOR. OPEN IN A NEW TAB FOR MIC ACCESS.</span>
          <button
            onClick={openInNewTab}
            className="underline font-bold hover:no-underline"
            data-testid="open-in-new-tab"
          >
            OPEN IN NEW TAB →
          </button>
        </div>
      )}

      {/* Voice-only mode: hides chat UI */}
      <AnimatePresence>
        {voiceMode && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-black/95 backdrop-blur-md"
            data-testid="voice-mode-overlay"
          >
            <div className="absolute top-6 left-6 label-mono">JARVIS // VOICE MODE</div>
            <div className="absolute top-6 right-6 flex gap-2">
              <Button
                variant="ghost"
                onClick={toggleVoiceMode}
                className="text-zinc-300 hover:text-white hover:bg-white/5 font-mono text-xs tracking-wider"
                data-testid="exit-voice-mode"
              >
                <Power size={14} className="mr-1" /> EXIT VOICE MODE
              </Button>
            </div>
            <VoiceOrb state={orbState} size={280} onClick={orbPushToTalk} dataTestId="voice-mode-orb" />
            <div className="mt-10 text-center max-w-md">
              <div className="label-mono mb-2">
                {wakeArmed ? "ARMED — SPEAK NOW" : `SAY "${(settings.wakeWord || "jarvis").toUpperCase()}"`}
              </div>
              <div className="text-zinc-400 text-sm min-h-[3em]">
                {speech.interim ? <span className="text-white">{speech.interim}</span> : null}
                {!speech.interim && speech.listening && <span><span className="live-dot mr-2" />listening…</span>}
              </div>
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
              variant="ghost"
              size="sm"
              onClick={() => setShowMemories(true)}
              className="text-zinc-300 hover:text-white hover:bg-white/5 font-mono text-xs tracking-wider"
              data-testid="open-memory-vault"
            >
              <Brain size={14} className="mr-1" /> MEMORY
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowSettings(true)}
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
        {/* Sidebar */}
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

        {/* Chat area */}
        <main className="flex-1 flex flex-col">
          {/* Big orb hero shown when conversation empty */}
          {messages.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center px-6">
              <VoiceOrb state={orbState} onClick={orbPushToTalk} dataTestId="hero-orb" />
              <div className="mt-10 text-center">
                <div className="label-mono mb-3">{personality.toUpperCase()} MODE</div>
                <h1 className="font-display text-4xl sm:text-5xl font-light tracking-tighter mb-3">
                  How can I help?
                </h1>
                <p className="text-zinc-400 text-sm max-w-md mx-auto">
                  Click the orb to talk, type below, or press the voice icon for hands-free wake word.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex-1 overflow-hidden">
              <div ref={scrollRef} className="h-full overflow-y-auto px-4 md:px-10 py-8">
                <div className="max-w-3xl mx-auto space-y-6" data-testid="chat-messages">
                  {messages.map((m) => (
                    <ChatBubble key={m.id} m={m} />
                  ))}
                  {thinking && (
                    <div className="flex items-center gap-2 text-zinc-500 font-mono text-xs">
                      <span className="live-dot" /> processing…
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Composer */}
          <div className="border-t border-white/[0.06] p-3 md:p-4">
            <div className="max-w-3xl mx-auto">
              <div className="flex items-end gap-2 glass rounded-xl p-2">
                <button
                  onClick={orbPushToTalk}
                  title={speech.listening ? "Stop" : "Talk"}
                  className={`p-3 rounded-lg ${speech.listening ? "bg-[#FFD60A]/20 text-[#FFD60A]" : "text-zinc-300 hover:text-white hover:bg-white/5"}`}
                  data-testid="composer-mic-btn"
                >
                  {speech.listening ? <MicOff size={18} /> : <Mic size={18} />}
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
                <div className="flex-1 flex items-center gap-2">
                  {speech.listening && (
                    <span className="live-dot" data-testid="listening-indicator" />
                  )}
                  <Input
                    value={speech.listening ? (speech.interim || speech.transcript || "") : composer}
                    onChange={(e) => setComposer(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        submitText(composer);
                      }
                    }}
                    placeholder={speech.listening ? (speech.interim ? "" : "Listening… speak now") : "Ask anything, or press the mic"}
                    className="flex-1 bg-transparent border-0 focus-visible:ring-0 text-white placeholder:text-zinc-500 text-base"
                    data-testid="composer-input"
                  />
                </div>
                <Button
                  onClick={() => submitText(composer)}
                  disabled={!composer.trim() || thinking}
                  className="bg-[#FFD60A] text-black hover:bg-[#FFD60A]/90 font-mono tracking-wider text-xs disabled:opacity-50"
                  data-testid="composer-send-btn"
                >
                  <Send size={14} className="mr-1" /> SEND
                </Button>
              </div>
              <div className="text-[10px] font-mono text-zinc-600 mt-2 px-2 tracking-[0.15em] flex items-center gap-3">
                <span><Keyboard size={10} className="inline mr-1" />ENTER to send</span>
                <span>•</span>
                <span>{settings.useOwnKey ? "USING OWN KEY" : "USING EMERGENT KEY"}</span>
                <span>•</span>
                <span>MODEL: {settings.model.toUpperCase()}</span>
              </div>
            </div>
          </div>
        </main>
      </div>

      {/* Dialogs / overlays */}
      <SettingsDialog open={showSettings} onOpenChange={setShowSettings} settings={settings} onSave={setSettings} />
      <MemoryDialog open={showMemories} onOpenChange={setShowMemories} />
      <FloatingPopup
        open={popupOpen}
        onClose={() => setPopupOpen(false)}
        response={popupResponse}
        screenshot={popupShot}
        onSaveMemory={savePopupResponseMemory}
      />
      <ScreenConfirmDialog
        open={!!confirmScreen}
        queryText={confirmScreen?.text}
        onConfirm={onConfirmScreen}
        onCancel={onCancelScreen}
      />
      <MemoryApprovalToast
        open={!!memoryToast}
        suggestion={memoryToast?.content}
        onSave={saveCandidateMemory}
        onDiscard={() => setMemoryToast(null)}
      />
    </div>
  );
}

function ChatBubble({ m }) {
  const isUser = m.role === "user";
  return (
    <div
      className={`flex ${isUser ? "justify-end" : "justify-start"}`}
      data-testid={`chat-bubble-${m.role}`}
    >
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
