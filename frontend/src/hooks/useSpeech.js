// Speech recognition + synthesis hook
import { useEffect, useRef, useState, useCallback } from "react";

export function useSpeech() {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [interim, setInterim] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const recognitionRef = useRef(null);
  const onFinalRef = useRef(null);
  const restartRequestedRef = useRef(false);

  useEffect(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SR) setSupported(true);
  }, []);

  const ensureRecognizer = useCallback(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    if (recognitionRef.current) return recognitionRef.current;
    const r = new SR();
    r.continuous = true;
    r.interimResults = true;
    r.lang = "en-US";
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
        onFinalRef.current && onFinalRef.current(finalText.trim());
      }
    };
    r.onend = () => {
      setListening(false);
      if (restartRequestedRef.current) {
        try { r.start(); setListening(true); } catch {}
      }
    };
    r.onerror = (ev) => {
      // Auto-restart on no-speech timeouts when in continuous mode
      if (restartRequestedRef.current && ev.error !== "not-allowed" && ev.error !== "audio-capture") {
        try { r.start(); } catch {}
      }
    };
    recognitionRef.current = r;
    return r;
  }, []);

  const start = useCallback((onFinal) => {
    const r = ensureRecognizer();
    if (!r) return false;
    onFinalRef.current = onFinal || null;
    setTranscript("");
    setInterim("");
    restartRequestedRef.current = false;
    try { r.start(); setListening(true); return true; } catch { return false; }
  }, [ensureRecognizer]);

  const startContinuous = useCallback((onFinal) => {
    const r = ensureRecognizer();
    if (!r) return false;
    onFinalRef.current = onFinal || null;
    restartRequestedRef.current = true;
    try { r.start(); setListening(true); return true; } catch { return false; }
  }, [ensureRecognizer]);

  const stop = useCallback(() => {
    restartRequestedRef.current = false;
    const r = recognitionRef.current;
    if (r) try { r.stop(); } catch {}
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
    // Try to pick a clean english voice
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

  return { supported, listening, transcript, interim, speaking, start, startContinuous, stop, speak, cancelSpeak, setTranscript };
}
