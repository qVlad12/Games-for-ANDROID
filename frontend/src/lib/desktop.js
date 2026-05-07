// Detect Tauri (desktop) runtime and provide adapters for native APIs.
// We use webpackIgnore so webpack doesn't try to resolve the optional
// @tauri-apps/api modules at build time — they're only present at runtime
// when the React bundle is loaded inside a Tauri WebView.

export const isTauri = () =>
  typeof window !== "undefined" && Boolean(window.__TAURI__ || window.__TAURI_INTERNALS__);

let _invoke = null;
async function getInvoke() {
  if (_invoke) return _invoke;
  if (!isTauri()) return null;
  try {
    const mod = await import(/* webpackIgnore: true */ "@tauri-apps/api/core");
    _invoke = mod.invoke;
    return _invoke;
  } catch {
    return null;
  }
}

let _listen = null;
export async function listenEvent(name, handler) {
  if (!_listen) {
    if (!isTauri()) return () => {};
    try {
      const mod = await import(/* webpackIgnore: true */ "@tauri-apps/api/event");
      _listen = mod.listen;
    } catch {
      return () => {};
    }
  }
  return _listen(name, (e) => handler(e.payload));
}

export async function nativeCaptureScreen() {
  const invoke = await getInvoke();
  if (!invoke) throw new Error("Tauri runtime not available");
  const b64 = await invoke("capture_primary_screen");
  return { base64: b64, dataUrl: `data:image/png;base64,${b64}` };
}

export async function toggleWindow() {
  const invoke = await getInvoke();
  if (!invoke) return;
  return invoke("toggle_window").catch(() => {});
}

export async function startNativeWakeWord({ keyword, accessKey }) {
  const invoke = await getInvoke();
  if (!invoke) return;
  return invoke("start_wake_listener", { keyword, accessKey }).catch(() => {});
}
export async function stopNativeWakeWord() {
  const invoke = await getInvoke();
  if (!invoke) return;
  return invoke("stop_wake_listener").catch(() => {});
}
