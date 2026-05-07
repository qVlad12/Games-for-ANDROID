// Voice recorder hook: MediaRecorder + AudioContext VU meter + optional silence auto-stop.
// Returns: start(), stop() (returns Blob), level (0..1), recording, error, supported, requestPermission()
import { useCallback, useEffect, useRef, useState } from "react";

export function useVoiceRecorder({ onStop, silenceMs = 1500, minMs = 600, maxMs = 30000, silenceThreshold = 0.06 } = {}) {
  const [supported, setSupported] = useState(false);
  const [recording, setRecording] = useState(false);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState(null);
  const [permission, setPermission] = useState("unknown");
  const thresholdRef = useRef(silenceThreshold);
  useEffect(() => { thresholdRef.current = silenceThreshold; }, [silenceThreshold]);

  const streamRef = useRef(null);
  const mediaRecRef = useRef(null);
  const chunksRef = useRef([]);
  const audioCtxRef = useRef(null);
  const analyserRef = useRef(null);
  const sourceRef = useRef(null);
  const rafRef = useRef(null);
  const startedAtRef = useRef(0);
  const lastVoiceAtRef = useRef(0);
  const stoppedRef = useRef(false);
  const timerMaxRef = useRef(null);
  const onStopRef = useRef(onStop || null);
  useEffect(() => { onStopRef.current = onStop || null; }, [onStop]);

  useEffect(() => {
    const ok =
      typeof window !== "undefined" &&
      !!navigator.mediaDevices &&
      !!navigator.mediaDevices.getUserMedia &&
      typeof window.MediaRecorder !== "undefined";
    setSupported(ok);
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: "microphone" })
        .then((s) => { setPermission(s.state); s.onchange = () => setPermission(s.state); })
        .catch(() => {});
    }
  }, []);

  const cleanup = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (timerMaxRef.current) clearTimeout(timerMaxRef.current);
    timerMaxRef.current = null;
    try { sourceRef.current && sourceRef.current.disconnect(); } catch {}
    try { analyserRef.current && analyserRef.current.disconnect(); } catch {}
    try { audioCtxRef.current && audioCtxRef.current.close(); } catch {}
    sourceRef.current = null;
    analyserRef.current = null;
    audioCtxRef.current = null;
    const s = streamRef.current;
    if (s) { try { s.getTracks().forEach((t) => t.stop()); } catch {} }
    streamRef.current = null;
    setLevel(0);
  }, []);

  const requestPermission = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw Object.assign(new Error("Microphone API not available"), { code: "no-media-api" });
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      s.getTracks().forEach((t) => t.stop());
      setPermission("granted");
      return true;
    } catch (e) {
      setPermission("denied");
      throw Object.assign(new Error(e?.message || "Microphone permission denied"), { code: "not-allowed" });
    }
  }, []);

  const pickMime = () => {
    const candidates = [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/mp4",
      "audio/ogg;codecs=opus",
      "",
    ];
    for (const c of candidates) {
      if (!c) return "";
      if (window.MediaRecorder && window.MediaRecorder.isTypeSupported && window.MediaRecorder.isTypeSupported(c)) {
        return c;
      }
    }
    return "";
  };

  const tick = useCallback(() => {
    const a = analyserRef.current;
    if (!a) return;
    const buf = new Uint8Array(a.fftSize);
    a.getByteTimeDomainData(buf);
    // Compute RMS (0..1)
    let sum = 0;
    for (let i = 0; i < buf.length; i++) {
      const v = (buf[i] - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / buf.length);
    // Normalize & smooth
    const smoothed = Math.min(1, rms * 3.2);
    setLevel(smoothed);

    const now = Date.now();
    if (smoothed > thresholdRef.current) lastVoiceAtRef.current = now;

    // Silence auto-stop
    if (silenceMs && !stoppedRef.current) {
      const elapsed = now - startedAtRef.current;
      const silenceFor = now - lastVoiceAtRef.current;
      if (elapsed >= minMs && silenceFor >= silenceMs) {
        // eslint-disable-next-line no-console
        console.log("[recorder] auto-stop: silence", { elapsed, silenceFor });
        stop();
        return;
      }
    }

    rafRef.current = requestAnimationFrame(tick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [silenceMs, minMs]);

  const start = useCallback(async () => {
    setError(null);
    if (!supported) {
      const err = { code: "not-supported", message: "MediaRecorder not supported in this browser" };
      setError(err); return false;
    }
    try {
      await requestPermission();
    } catch (e) {
      setError({ code: e.code || "not-allowed", message: e.message }); return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = stream;

      // VU meter
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      src.connect(analyser);
      audioCtxRef.current = ctx;
      sourceRef.current = src;
      analyserRef.current = analyser;

      // MediaRecorder
      const mime = pickMime();
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunksRef.current.push(e.data); };
      rec.onerror = (e) => {
        // eslint-disable-next-line no-console
        console.warn("[recorder] error", e);
        setError({ code: "recorder-error", message: String(e.error || e.message || e) });
      };
      rec.onstop = () => {
        setRecording(false);
        const type = rec.mimeType || mime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type });
        const duration = Date.now() - startedAtRef.current;
        cleanup();
        if (onStopRef.current) onStopRef.current({ blob, duration, type });
      };

      mediaRecRef.current = rec;
      stoppedRef.current = false;
      startedAtRef.current = Date.now();
      lastVoiceAtRef.current = Date.now();
      rec.start(100);
      setRecording(true);

      // Max duration guard
      timerMaxRef.current = setTimeout(() => {
        if (!stoppedRef.current) stop();
      }, maxMs);

      // Start VU tick
      rafRef.current = requestAnimationFrame(tick);
      // eslint-disable-next-line no-console
      console.log("[recorder] started, mime=", mime);
      return true;
    } catch (e) {
      // eslint-disable-next-line no-console
      console.warn("[recorder] start failed", e);
      setError({ code: e.name || "start-failed", message: e.message || String(e) });
      cleanup();
      return false;
    }
  }, [supported, requestPermission, cleanup, tick, maxMs]);

  const stop = useCallback(() => {
    stoppedRef.current = true;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (timerMaxRef.current) clearTimeout(timerMaxRef.current);
    timerMaxRef.current = null;
    const r = mediaRecRef.current;
    if (r && r.state !== "inactive") {
      try { r.stop(); } catch {}
    } else {
      cleanup();
      setRecording(false);
    }
  }, [cleanup]);

  const cancel = useCallback(() => {
    stoppedRef.current = true;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (timerMaxRef.current) clearTimeout(timerMaxRef.current);
    timerMaxRef.current = null;
    const r = mediaRecRef.current;
    if (r && r.state !== "inactive") {
      try { r.ondataavailable = null; r.onstop = null; r.stop(); } catch {}
    }
    chunksRef.current = [];
    cleanup();
    setRecording(false);
  }, [cleanup]);

  useEffect(() => () => cancel(), [cancel]);

  return { supported, recording, level, error, permission, start, stop, cancel, requestPermission };
}

// Browser TTS (for speaking responses). Kept separate from STT.
export function useTTS() {
  const [speaking, setSpeaking] = useState(false);
  const speak = useCallback((text, opts = {}) => {
    if (!text || !text.trim()) return;
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = opts.rate ?? 1.05;
    u.pitch = opts.pitch ?? 1.0;
    u.volume = opts.volume ?? 1.0;
    const voices = window.speechSynthesis.getVoices();
    const preferred = voices.find((v) =>
      /Google.*English|Microsoft.*English|Samantha|Daniel|Karen|Alex/i.test(v.name)
    ) || voices.find((v) => v.lang && v.lang.startsWith("en"));
    if (preferred) u.voice = preferred;
    u.onstart = () => setSpeaking(true);
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(u);
  }, []);
  const cancel = useCallback(() => {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setSpeaking(false);
  }, []);
  return { speaking, speak, cancel };
}

// Browser SpeechRecognition — used ONLY for wake word detection (keyword match)
// Not used for query transcription (Whisper handles that).
export function useWakeWord({ wakeWord = "jarvis", onWake, enabled = false }) {
  const [active, setActive] = useState(false);
  const recRef = useRef(null);
  const enabledRef = useRef(enabled);
  const wakeRef = useRef(wakeWord);
  const onWakeRef = useRef(onWake);
  useEffect(() => { enabledRef.current = enabled; }, [enabled]);
  useEffect(() => { wakeRef.current = (wakeWord || "jarvis").toLowerCase(); }, [wakeWord]);
  useEffect(() => { onWakeRef.current = onWake; }, [onWake]);

  useEffect(() => {
    if (!enabled) { try { recRef.current?.stop(); } catch {} ; setActive(false); return; }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    const r = new SR();
    r.continuous = true;
    r.interimResults = true;
    r.lang = "en-US";
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript.toLowerCase();
        if (t.includes(wakeRef.current)) {
          if (onWakeRef.current) onWakeRef.current(t);
          break;
        }
      }
    };
    r.onend = () => { if (enabledRef.current) { try { r.start(); } catch {} } else setActive(false); };
    r.onerror = () => {};
    recRef.current = r;
    try { r.start(); setActive(true); } catch {}
    return () => { try { r.stop(); } catch {} ; setActive(false); };
  }, [enabled]);

  return { active };
}
