// Speech recognition + synthesis hook (robust)
import { useEffect, useRef, useState, useCallback } from "react";

export function useSpeech({ onError, onFinal: defaultOnFinal } = {}) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [interim, setInterim] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const [permission, setPermission] = useState("unknown"); // 'granted' | 'denied' | 'unknown'

  const recognitionRef = useRef(null);
  const onFinalRef = useRef(defaultOnFinal || null);
  const onErrorRef = useRef(onError || null);
  const continuousRef = useRef(false);
  const startedAtRef = useRef(0);
  const stopRequestedRef = useRef(false);

  // Keep refs updated
  useEffect(() => { onErrorRef.current = onError || null; }, [onError]);

  useEffect(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SR) setSupported(true);
    // probe permission state if API available
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: "microphone" }).then((status) => {
        setPermission(status.state);
        status.onchange = () => setPermission(status.state);
      }).catch(() => {});
    }
  }, []);

  const requestPermission = useCallback(async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const err = new Error("Microphone API not available in this browser");
      err.code = "no-media-api";
      throw err;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Immediately stop the stream — Speech Recognition manages its own
      stream.getTracks().forEach((t) => t.stop());
      setPermission("granted");
      return true;
    } catch (e) {
      setPermission("denied");
      const err = new Error(e?.message || "Microphone permission denied");
      err.code = "not-allowed";
      throw err;
    }
  }, []);

  const buildRecognizer = useCallback(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    const r = new SR();
    r.continuous = true;
    r.interimResults = true;
    r.lang = "en-US";

    r.onstart = () => {
      startedAtRef.current = Date.now();
      setListening(true);
      // eslint-disable-next-line no-console
      console.log("[useSpeech] recognition started");
    };

    r.onresult = (e) => {
      let finalText = "";
      let interimText = "";
      for (let i = e.resultIndex; i < e.results.length; ++i) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText += t;
        else interimText += t;
      }
      if (interimText) setInterim(interimText);
      if (finalText) {
        setTranscript((prev) => (prev + " " + finalText).trim());
        setInterim("");
        if (onFinalRef.current) onFinalRef.current(finalText.trim());
      }
    };

    r.onend = () => {
      const wasListening = !stopRequestedRef.current;
      // eslint-disable-next-line no-console
      console.log("[useSpeech] recognition ended; continuous=", continuousRef.current, "stopReq=", stopRequestedRef.current);
      // Auto-restart if continuous mode and not user-stopped
      if (continuousRef.current && wasListening) {
        // Slight delay to avoid immediate "already-started" errors in some browsers
        setTimeout(() => {
          if (!continuousRef.current || stopRequestedRef.current) return;
          try { r.start(); } catch (err) {
            // eslint-disable-next-line no-console
            console.warn("[useSpeech] restart failed", err);
            setListening(false);
          }
        }, 250);
      } else {
        setListening(false);
      }
    };

    r.onerror = (ev) => {
      // eslint-disable-next-line no-console
      console.warn("[useSpeech] recognition error:", ev.error, ev.message);
      // Surface to caller
      if (onErrorRef.current) onErrorRef.current(ev.error || "unknown", ev.message || "");
      // Hard errors: stop continuous loop
      if (ev.error === "not-allowed" || ev.error === "audio-capture" || ev.error === "service-not-allowed") {
        continuousRef.current = false;
        stopRequestedRef.current = true;
        setListening(false);
        setPermission("denied");
      } else if (ev.error === "no-speech") {
        // benign: onend will handle restart in continuous mode
      } else {
        // generic; let onend decide
      }
    };

    return r;
  }, []);

  const _safeStart = useCallback((continuous, onFinal) => {
    // Tear down any existing instance
    const old = recognitionRef.current;
    if (old) {
      try { old.onresult = null; old.onend = null; old.onerror = null; old.onstart = null; } catch {}
      try { old.stop(); } catch {}
      try { old.abort(); } catch {}
    }
    const r = buildRecognizer();
    if (!r) return false;
    recognitionRef.current = r;
    onFinalRef.current = onFinal || null;
    continuousRef.current = !!continuous;
    stopRequestedRef.current = false;
    setTranscript("");
    setInterim("");
    try {
      r.start();
      return true;
    } catch (e) {
      // eslint-disable-next-line no-console
      console.warn("[useSpeech] start() threw:", e);
      if (onErrorRef.current) onErrorRef.current("start-failed", e?.message || "");
      return false;
    }
  }, [buildRecognizer]);

  const start = useCallback(async (onFinal) => {
    if (!supported) {
      if (onErrorRef.current) onErrorRef.current("not-supported", "Speech Recognition not supported in this browser. Use Chrome or Edge.");
      return false;
    }
    try {
      await requestPermission();
    } catch (e) {
      if (onErrorRef.current) onErrorRef.current(e.code || "not-allowed", e.message);
      return false;
    }
    return _safeStart(false, onFinal);
  }, [supported, requestPermission, _safeStart]);

  const startContinuous = useCallback(async (onFinal) => {
    if (!supported) {
      if (onErrorRef.current) onErrorRef.current("not-supported", "Speech Recognition not supported in this browser.");
      return false;
    }
    try {
      await requestPermission();
    } catch (e) {
      if (onErrorRef.current) onErrorRef.current(e.code || "not-allowed", e.message);
      return false;
    }
    return _safeStart(true, onFinal);
  }, [supported, requestPermission, _safeStart]);

  const stop = useCallback(() => {
    stopRequestedRef.current = true;
    continuousRef.current = false;
    const r = recognitionRef.current;
    if (r) {
      try { r.stop(); } catch {}
      try { r.abort(); } catch {}
    }
    setListening(false);
  }, []);

  const speak = useCallback((text, opts = {}) => {
    if (!text || !text.trim()) return;
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = opts.rate ?? 1.05;
    u.pitch = opts.pitch ?? 1.0;
    u.volume = opts.volume ?? 1.0;
    const voices = window.speechSynthesis.getVoices();
    const preferred = voices.find(v =>
      /Google.*English|Microsoft.*English|Samantha|Daniel|Karen|Alex/i.test(v.name)
    ) || voices.find(v => v.lang && v.lang.startsWith("en"));
    if (preferred) u.voice = preferred;
    u.onstart = () => setSpeaking(true);
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(u);
  }, []);

  const cancelSpeak = useCallback(() => {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setSpeaking(false);
  }, []);

  return {
    supported, listening, transcript, interim, speaking, permission,
    start, startContinuous, stop, speak, cancelSpeak, requestPermission,
    setTranscript,
  };
}
