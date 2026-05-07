import React from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "../components/ui/dialog";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Textarea } from "../components/ui/textarea";
import { Switch } from "../components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../components/ui/select";
import { Slider } from "../components/ui/slider";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../components/ui/tabs";
import { ScrollArea } from "../components/ui/scroll-area";
import { ProviderManager } from "./ProviderManager";
import { setBackendUrl, getBackendUrl } from "../lib/api";

const MODELS = [
  { provider: "openai", id: "gpt-5.2", label: "GPT-5.2 (vision)" },
  { provider: "openai", id: "gpt-5.1", label: "GPT-5.1 (vision)" },
  { provider: "openai", id: "gpt-4o", label: "GPT-4o (vision)" },
  { provider: "openai", id: "gpt-5-mini", label: "GPT-5-mini" },
  { provider: "anthropic", id: "claude-sonnet-4-5-20250929", label: "Claude Sonnet 4.5" },
  { provider: "gemini", id: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
  { provider: "gemini", id: "gemini-3-flash-preview", label: "Gemini 3 Flash" },
];

export function SettingsDialog({ open, onOpenChange, settings, onSave }) {
  const [local, setLocal] = React.useState(settings);
  const [backendUrl, setBackendUrlLocal] = React.useState(getBackendUrl());
  React.useEffect(() => {
    setLocal(settings);
    setBackendUrlLocal(getBackendUrl());
  }, [settings, open]);

  const setField = (k, v) => setLocal((s) => ({ ...s, [k]: v }));

  const currentValue = `${local.provider}:::${local.model}`;

  const save = () => {
    onSave(local);
    if (backendUrl !== getBackendUrl()) setBackendUrl(backendUrl);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="glass-strong border-white/10 text-white max-w-2xl h-[85vh] flex flex-col"
        data-testid="settings-dialog"
      >
        <DialogHeader>
          <DialogTitle className="font-display text-2xl font-light tracking-tight">SETTINGS</DialogTitle>
          <DialogDescription className="text-zinc-400">
            Providers, voice, personality, and connection.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="general" className="flex-1 min-h-0 flex flex-col">
          <TabsList className="bg-white/[0.03] border border-white/10 inline-flex w-fit shrink-0">
            <TabsTrigger value="general" data-testid="settings-tab-general" className="font-mono text-xs tracking-wider data-[state=active]:bg-[#FFD60A] data-[state=active]:text-black">GENERAL</TabsTrigger>
            <TabsTrigger value="providers" data-testid="settings-tab-providers" className="font-mono text-xs tracking-wider data-[state=active]:bg-[#FFD60A] data-[state=active]:text-black">PROVIDERS</TabsTrigger>
            <TabsTrigger value="voice" data-testid="settings-tab-voice" className="font-mono text-xs tracking-wider data-[state=active]:bg-[#FFD60A] data-[state=active]:text-black">VOICE</TabsTrigger>
            <TabsTrigger value="advanced" data-testid="settings-tab-advanced" className="font-mono text-xs tracking-wider data-[state=active]:bg-[#FFD60A] data-[state=active]:text-black">ADVANCED</TabsTrigger>
          </TabsList>

          <ScrollArea className="flex-1 mt-3 pr-3 -mr-3">
            {/* GENERAL */}
            <TabsContent value="general" className="space-y-5 m-0">
              <div className="space-y-2">
                <Label className="label-mono">DEFAULT MODEL</Label>
                <Select
                  value={currentValue}
                  onValueChange={(v) => {
                    const [provider, ...rest] = v.split(":::");
                    setLocal((s) => ({ ...s, provider, model: rest.join(":::") }));
                  }}
                >
                  <SelectTrigger data-testid="settings-model-select" className="bg-white/[0.03] border-white/10 text-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-[#0A0A0A] border-white/10 text-white">
                    {MODELS.map((m) => (
                      <SelectItem key={`${m.provider}:::${m.id}`} value={`${m.provider}:::${m.id}`}>{m.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-zinc-500">Used when no custom provider is selected (Providers tab).</p>
              </div>

              <div className="space-y-2">
                <Label className="label-mono">EMERGENT KEY / OWN OPENAI KEY</Label>
                <div className="flex items-center gap-3">
                  <Switch
                    checked={local.useOwnKey}
                    onCheckedChange={(v) => setField("useOwnKey", v)}
                    data-testid="settings-use-own-key"
                  />
                  <span className="text-sm text-zinc-300">{local.useOwnKey ? "Use my own OpenAI key" : "Use Emergent universal key"}</span>
                </div>
                {local.useOwnKey && (
                  <Input
                    type="password"
                    placeholder="sk-..."
                    value={local.userApiKey}
                    onChange={(e) => setField("userApiKey", e.target.value)}
                    className="bg-white/[0.03] border-white/10 text-white placeholder:text-zinc-600"
                    data-testid="settings-user-api-key"
                  />
                )}
              </div>

              <div className="space-y-2">
                <Label className="label-mono">CUSTOM PERSONALITY PROMPT</Label>
                <Textarea
                  rows={3}
                  placeholder="e.g., act like a snarky physics professor who loves puns"
                  value={local.customPersonalityPrompt || ""}
                  onChange={(e) => setField("customPersonalityPrompt", e.target.value)}
                  className="bg-white/[0.03] border-white/10 text-white placeholder:text-zinc-600 font-body"
                  data-testid="settings-custom-personality"
                />
                <p className="text-xs text-zinc-500">Used only when "CUSTOM" personality mode is selected.</p>
              </div>

              <div className="flex items-center justify-between rounded-md border border-white/10 px-3 py-2">
                <div>
                  <div className="text-sm text-white">Memory (RAG)</div>
                  <div className="text-xs text-zinc-500">Inject relevant memories with each query</div>
                </div>
                <Switch
                  checked={local.memoryEnabled}
                  onCheckedChange={(v) => setField("memoryEnabled", v)}
                  data-testid="settings-memory-enabled"
                />
              </div>

              <div className="flex items-center justify-between rounded-md border border-white/10 px-3 py-2">
                <div>
                  <div className="text-sm text-white">Auto screen capture</div>
                  <div className="text-xs text-zinc-500">Skip the permission dialog and capture instantly</div>
                </div>
                <Switch
                  checked={!!local.autoCaptureScreen}
                  onCheckedChange={(v) => setField("autoCaptureScreen", v)}
                  data-testid="settings-auto-capture"
                />
              </div>
            </TabsContent>

            {/* PROVIDERS */}
            <TabsContent value="providers" className="space-y-6 m-0">
              <div>
                <ProviderManager
                  kind="chat"
                  profiles={local.customProviders || []}
                  selectedId={local.selectedProviderId || null}
                  onChange={(arr) => setField("customProviders", arr)}
                  onSelect={(id) => setField("selectedProviderId", id)}
                />
                <p className="text-[11px] text-zinc-500 mt-2 leading-relaxed">
                  Works with any OpenAI-compatible Chat Completions API: OpenRouter, Groq, Together, Mistral, DeepSeek, xAI, Perplexity, Ollama (localhost:11434), LM Studio, vLLM, etc.
                  Toggle <span className="text-white">★</span> to use that provider for chat. Star nothing to fall back to the default model above.
                </p>
              </div>
              <div className="border-t border-white/10 pt-4">
                <ProviderManager
                  kind="stt"
                  profiles={local.customSTTProviders || []}
                  selectedId={local.selectedSTTProviderId || null}
                  onChange={(arr) => setField("customSTTProviders", arr)}
                  onSelect={(id) => setField("selectedSTTProviderId", id)}
                />
                <p className="text-[11px] text-zinc-500 mt-2 leading-relaxed">
                  OpenAI-compatible STT: Groq Whisper (very fast & free tier), local whisper.cpp server, etc.
                  Defaults to OpenAI Whisper via Emergent key when none selected.
                </p>
              </div>
            </TabsContent>

            {/* VOICE */}
            <TabsContent value="voice" className="space-y-5 m-0">
              <div className="space-y-2">
                <Label className="label-mono">VOICE MODE STYLE</Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setField("voiceModeStyle", "wake-word")}
                    data-testid="settings-voice-style-wake"
                    className={`text-left p-3 rounded-md border ${
                      local.voiceModeStyle !== "always-on"
                        ? "border-[#FFD60A] bg-[#FFD60A]/10"
                        : "border-white/10 hover:border-white/20"
                    }`}
                  >
                    <div className="text-sm text-white font-mono tracking-wider">WAKE WORD</div>
                    <div className="text-xs text-zinc-500 mt-1">Listens for keyword. Quiet otherwise.</div>
                  </button>
                  <button
                    onClick={() => setField("voiceModeStyle", "always-on")}
                    data-testid="settings-voice-style-always"
                    className={`text-left p-3 rounded-md border ${
                      local.voiceModeStyle === "always-on"
                        ? "border-[#FFD60A] bg-[#FFD60A]/10"
                        : "border-white/10 hover:border-white/20"
                    }`}
                  >
                    <div className="text-sm text-white font-mono tracking-wider">ALWAYS ON</div>
                    <div className="text-xs text-zinc-500 mt-1">Pure conversation. Just talk.</div>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-md border border-white/10 px-3 py-2">
                <div>
                  <div className="text-sm text-white">Speak responses</div>
                  <div className="text-xs text-zinc-500">Use browser text-to-speech for voice replies</div>
                </div>
                <Switch
                  checked={local.speakResponses}
                  onCheckedChange={(v) => setField("speakResponses", v)}
                  data-testid="settings-speak-responses"
                />
              </div>

              <div className="flex items-center justify-between rounded-md border border-white/10 px-3 py-2">
                <div>
                  <div className="text-sm text-white">Audio cues</div>
                  <div className="text-xs text-zinc-500">Short beeps when listening starts / stops</div>
                </div>
                <Switch
                  checked={!!local.audioCues}
                  onCheckedChange={(v) => setField("audioCues", v)}
                  data-testid="settings-audio-cues"
                />
              </div>

              <div className="space-y-2 rounded-md border border-white/10 px-3 py-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm text-white">Silence sensitivity</div>
                    <div className="text-xs text-zinc-500">Lower = picks up quieter mics. Higher = ignores background noise.</div>
                  </div>
                  <span className="font-mono text-xs text-[#FFD60A]" data-testid="settings-silence-threshold-value">
                    {(local.silenceThreshold ?? 0.06).toFixed(2)}
                  </span>
                </div>
                <Slider
                  min={0.02}
                  max={0.20}
                  step={0.01}
                  value={[local.silenceThreshold ?? 0.06]}
                  onValueChange={(v) => setField("silenceThreshold", v[0])}
                  data-testid="settings-silence-threshold"
                />
                <div className="flex justify-between text-[10px] font-mono text-zinc-600">
                  <span>QUIET MIC</span><span>LOUD ENV</span>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-md border border-white/10 px-3 py-2">
                <div>
                  <div className="text-sm text-white">Wake word</div>
                  <div className="text-xs text-zinc-500">Used in WAKE WORD mode</div>
                </div>
                <Input
                  value={local.wakeWord}
                  onChange={(e) => setField("wakeWord", e.target.value)}
                  className="w-32 bg-white/[0.03] border-white/10 text-white"
                  data-testid="settings-wake-word"
                />
              </div>
            </TabsContent>

            {/* ADVANCED */}
            <TabsContent value="advanced" className="space-y-5 m-0">
              <div className="space-y-2">
                <Label className="label-mono">BACKEND URL</Label>
                <Input
                  placeholder="https://your-backend.example.com"
                  value={backendUrl}
                  onChange={(e) => setBackendUrlLocal(e.target.value)}
                  className="bg-white/[0.03] border-white/10 text-white font-mono"
                  data-testid="settings-backend-url"
                />
                <p className="text-xs text-zinc-500">
                  Override where this app sends API calls. Useful for the desktop build to point at a self-hosted backend or a cloud one. Leave blank to use the env default.
                </p>
              </div>
            </TabsContent>
          </ScrollArea>
        </Tabs>

        <DialogFooter className="shrink-0 mt-3">
          <Button
            variant="ghost"
            onClick={() => onOpenChange(false)}
            className="text-zinc-400 hover:text-white hover:bg-white/5"
            data-testid="settings-cancel"
          >
            Cancel
          </Button>
          <Button
            onClick={save}
            className="bg-[#FFD60A] text-black hover:bg-[#FFD60A]/90 font-mono tracking-wider text-xs"
            data-testid="settings-save"
          >
            SAVE
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
