// API client for /api/chat, /api/transcribe, sessions, memories.
// Backend URL is read from REACT_APP_BACKEND_URL by default but can be overridden
// at runtime via localStorage `jarvis_backend_url` (useful for the Windows desktop app).
import axios from "axios";

const ENV_URL = process.env.REACT_APP_BACKEND_URL || "";

function readBackendUrl() {
  try {
    const v = localStorage.getItem("jarvis_backend_url");
    if (v && v.trim()) return v.trim().replace(/\/$/, "");
  } catch {}
  return ENV_URL.replace(/\/$/, "");
}

export function setBackendUrl(url) {
  try {
    if (!url) localStorage.removeItem("jarvis_backend_url");
    else localStorage.setItem("jarvis_backend_url", url.trim().replace(/\/$/, ""));
    api.defaults.baseURL = `${readBackendUrl()}/api`;
  } catch {}
}

export function getBackendUrl() {
  return readBackendUrl();
}

export const API = `${readBackendUrl()}/api`;
export const api = axios.create({ baseURL: API });

export async function createSession(personality = "engineer", title = "New conversation") {
  const { data } = await api.post("/sessions", { personality, title });
  return data;
}
export async function listSessions() { const { data } = await api.get("/sessions"); return data; }
export async function deleteSession(id) { await api.delete(`/sessions/${id}`); }
export async function getMessages(id) { const { data } = await api.get(`/sessions/${id}/messages`); return data; }
export async function sendChat(payload) { const { data } = await api.post("/chat", payload); return data; }
export async function detectScreenIntent(text) {
  const { data } = await api.post("/intent/screen", { text });
  return data.needs_screen;
}
export async function listMemories() { const { data } = await api.get("/memories"); return data; }
export async function createMemory(content, tags = []) {
  const { data } = await api.post("/memories", { content, tags });
  return data;
}
export async function deleteMemory(id) { await api.delete(`/memories/${id}`); }
export async function searchMemories(text) {
  const { data } = await api.post("/memories/search", { text });
  return data;
}

export async function transcribeAudio(blob, language = "en", customSTT = null) {
  const form = new FormData();
  const t = (blob.type || "").toLowerCase();
  let ext = "webm";
  if (t.includes("webm")) ext = "webm";
  else if (t.includes("ogg") || t.includes("opus")) ext = "ogg";
  else if (t.includes("mp4") || t.includes("m4a") || t.includes("aac")) ext = "mp4";
  else if (t.includes("wav")) ext = "wav";
  else if (t.includes("mpeg") || t.includes("mp3")) ext = "mp3";
  form.append("audio", blob, `recording.${ext}`);
  form.append("language", language);
  if (customSTT) form.append("custom_stt", JSON.stringify(customSTT));
  const { data } = await api.post("/transcribe", form, { timeout: 60000 });
  return data.text || "";
}
