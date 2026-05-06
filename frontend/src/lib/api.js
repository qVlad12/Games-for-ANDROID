import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;

export const api = axios.create({ baseURL: API });

export async function createSession(personality = "engineer", title = "New conversation") {
  const { data } = await api.post("/sessions", { personality, title });
  return data;
}
export async function listSessions() {
  const { data } = await api.get("/sessions");
  return data;
}
export async function deleteSession(id) {
  await api.delete(`/sessions/${id}`);
}
export async function getMessages(id) {
  const { data } = await api.get(`/sessions/${id}/messages`);
  return data;
}
export async function sendChat(payload) {
  const { data } = await api.post("/chat", payload);
  return data;
}
export async function detectScreenIntent(text) {
  const { data } = await api.post("/intent/screen", { text });
  return data.needs_screen;
}
export async function listMemories() {
  const { data } = await api.get("/memories");
  return data;
}
export async function createMemory(content, tags = []) {
  const { data } = await api.post("/memories", { content, tags });
  return data;
}
export async function deleteMemory(id) {
  await api.delete(`/memories/${id}`);
}
export async function searchMemories(text) {
  const { data } = await api.post("/memories/search", { text });
  return data;
}
