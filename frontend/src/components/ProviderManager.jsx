import React from "react";
import { Plus, Trash2, Star, Eye, EyeOff } from "lucide-react";
import { Input } from "./ui/input";
import { Button } from "./ui/button";
import { Label } from "./ui/label";
import { Switch } from "./ui/switch";

// Generic CRUD list for "OpenAI-compatible" provider profiles.
// Used for both LLM chat providers and STT providers.
//
// profile shape (chat):  { id, name, base_url, api_key, model, supports_vision }
// profile shape (stt):   { id, name, base_url, api_key, model }

function uid() {
  return "p_" + Math.random().toString(36).slice(2, 10);
}

const CHAT_PRESETS = [
  { name: "OpenRouter", base_url: "https://openrouter.ai/api/v1", model: "openai/gpt-4o", supports_vision: true },
  { name: "Groq", base_url: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile", supports_vision: false },
  { name: "Together AI", base_url: "https://api.together.xyz/v1", model: "meta-llama/Llama-3.3-70B-Instruct-Turbo", supports_vision: false },
  { name: "Mistral", base_url: "https://api.mistral.ai/v1", model: "mistral-large-latest", supports_vision: false },
  { name: "DeepSeek", base_url: "https://api.deepseek.com/v1", model: "deepseek-chat", supports_vision: false },
  { name: "Anthropic (proxy)", base_url: "https://api.anthropic.com/v1", model: "claude-sonnet-4-5-20250929", supports_vision: true },
  { name: "Google Gemini", base_url: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-2.5-pro", supports_vision: true },
  { name: "xAI Grok", base_url: "https://api.x.ai/v1", model: "grok-2-latest", supports_vision: true },
  { name: "Perplexity", base_url: "https://api.perplexity.ai", model: "sonar-pro", supports_vision: false },
  { name: "Ollama (local)", base_url: "http://localhost:11434/v1", model: "llama3.2", supports_vision: false },
  { name: "LM Studio (local)", base_url: "http://localhost:1234/v1", model: "local-model", supports_vision: false },
];

const STT_PRESETS = [
  { name: "Groq Whisper", base_url: "https://api.groq.com/openai/v1", model: "whisper-large-v3" },
  { name: "OpenAI Whisper", base_url: "https://api.openai.com/v1", model: "whisper-1" },
  { name: "Deepgram (compat)", base_url: "https://api.deepgram.com/v1", model: "nova-2" },
  { name: "Local whisper.cpp", base_url: "http://localhost:8080/v1", model: "whisper-1" },
];

export function ProviderManager({ kind = "chat", profiles = [], selectedId, onChange, onSelect }) {
  const presets = kind === "chat" ? CHAT_PRESETS : STT_PRESETS;
  const [editing, setEditing] = React.useState(null); // profile id being edited
  const [showKeyFor, setShowKeyFor] = React.useState({});

  const update = (id, patch) => {
    onChange(profiles.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };
  const remove = (id) => {
    onChange(profiles.filter((p) => p.id !== id));
    if (selectedId === id) onSelect(null);
  };
  const addBlank = () => {
    const p = kind === "chat"
      ? { id: uid(), name: "Custom", base_url: "", api_key: "", model: "", supports_vision: false }
      : { id: uid(), name: "Custom", base_url: "", api_key: "", model: "whisper-1" };
    onChange([...profiles, p]);
    setEditing(p.id);
  };
  const addFromPreset = (preset) => {
    const p = { id: uid(), api_key: "", ...preset };
    onChange([...profiles, p]);
    setEditing(p.id);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Label className="label-mono">{kind === "chat" ? "CHAT PROVIDERS" : "STT PROVIDERS"}</Label>
        <div className="flex gap-1">
          <select
            onChange={(e) => {
              const preset = presets.find((x) => x.name === e.target.value);
              if (preset) addFromPreset(preset);
              e.target.value = "";
            }}
            defaultValue=""
            className="bg-white/[0.03] border border-white/10 rounded text-xs text-white px-2 py-1 font-mono"
            data-testid={`provider-preset-${kind}`}
          >
            <option value="">+ FROM PRESET</option>
            {presets.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
          </select>
          <Button
            size="sm" variant="ghost" onClick={addBlank}
            className="text-zinc-300 hover:text-white hover:bg-white/5 font-mono text-xs"
            data-testid={`provider-add-${kind}`}
          >
            <Plus size={12} className="mr-1" /> BLANK
          </Button>
        </div>
      </div>

      {profiles.length === 0 && (
        <div className="text-xs text-zinc-500 italic px-1 py-3 text-center border border-dashed border-white/10 rounded">
          No custom providers yet. Add one to use any OpenAI-compatible API.
        </div>
      )}

      <div className="space-y-2">
        {profiles.map((p) => {
          const isOpen = editing === p.id;
          const selected = selectedId === p.id;
          return (
            <div
              key={p.id}
              className={`rounded-md border ${selected ? "border-[#FFD60A]/60 bg-[#FFD60A]/5" : "border-white/10 bg-white/[0.02]"}`}
              data-testid={`provider-row-${p.id}`}
            >
              <div className="flex items-center gap-2 px-3 py-2">
                <button
                  onClick={() => onSelect(selected ? null : p.id)}
                  className={`p-1 rounded ${selected ? "text-[#FFD60A]" : "text-zinc-500 hover:text-[#FFD60A]"}`}
                  title={selected ? "Selected" : "Use this provider"}
                  data-testid={`provider-select-${p.id}`}
                >
                  <Star size={14} fill={selected ? "#FFD60A" : "none"} />
                </button>
                <div className="flex-1 min-w-0">
                  <div className="text-sm text-white truncate">{p.name || "(unnamed)"}</div>
                  <div className="text-[11px] font-mono text-zinc-500 truncate">{p.model || "—"} · {p.base_url || "no URL"}</div>
                </div>
                <button
                  onClick={() => setEditing(isOpen ? null : p.id)}
                  className="text-xs font-mono text-zinc-400 hover:text-white px-2 py-1"
                  data-testid={`provider-edit-${p.id}`}
                >
                  {isOpen ? "DONE" : "EDIT"}
                </button>
                <button
                  onClick={() => remove(p.id)}
                  className="text-zinc-500 hover:text-[#FF3B30] p-1"
                  data-testid={`provider-delete-${p.id}`}
                >
                  <Trash2 size={14} />
                </button>
              </div>
              {isOpen && (
                <div className="px-3 pb-3 space-y-2 border-t border-white/5 pt-3">
                  <Input
                    placeholder="Name (e.g. Groq fast)"
                    value={p.name || ""}
                    onChange={(e) => update(p.id, { name: e.target.value })}
                    className="bg-white/[0.03] border-white/10 text-white text-sm"
                    data-testid={`provider-name-${p.id}`}
                  />
                  <Input
                    placeholder="Base URL (e.g. https://api.groq.com/openai/v1)"
                    value={p.base_url || ""}
                    onChange={(e) => update(p.id, { base_url: e.target.value })}
                    className="bg-white/[0.03] border-white/10 text-white text-sm font-mono"
                    data-testid={`provider-baseurl-${p.id}`}
                  />
                  <div className="relative">
                    <Input
                      type={showKeyFor[p.id] ? "text" : "password"}
                      placeholder="API key"
                      value={p.api_key || ""}
                      onChange={(e) => update(p.id, { api_key: e.target.value })}
                      className="bg-white/[0.03] border-white/10 text-white text-sm pr-9 font-mono"
                      data-testid={`provider-key-${p.id}`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowKeyFor((s) => ({ ...s, [p.id]: !s[p.id] }))}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                    >
                      {showKeyFor[p.id] ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                  <Input
                    placeholder={kind === "chat" ? "Model id (e.g. gpt-4o, llama-3.3-70b)" : "STT model (e.g. whisper-1, whisper-large-v3)"}
                    value={p.model || ""}
                    onChange={(e) => update(p.id, { model: e.target.value })}
                    className="bg-white/[0.03] border-white/10 text-white text-sm font-mono"
                    data-testid={`provider-model-${p.id}`}
                  />
                  {kind === "chat" && (
                    <div className="flex items-center justify-between rounded border border-white/10 px-3 py-2">
                      <div>
                        <div className="text-xs text-white">Supports vision</div>
                        <div className="text-[10px] text-zinc-500 font-mono">Enable for screen-capture / image input</div>
                      </div>
                      <Switch
                        checked={!!p.supports_vision}
                        onCheckedChange={(v) => update(p.id, { supports_vision: v })}
                        data-testid={`provider-vision-${p.id}`}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
