// Tiny Web Audio cue helper. No assets, no permissions.
// Usage: cue("ready") or cue("send")
let _ctx = null;
function ctx() {
  if (!_ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    _ctx = new AC();
  }
  // Resume if suspended (autoplay policy)
  if (_ctx.state === "suspended") { try { _ctx.resume(); } catch {} }
  return _ctx;
}

function tone({ freq = 880, duration = 0.12, type = "sine", gain = 0.08, attack = 0.005, release = 0.05 } = {}) {
  const c = ctx();
  if (!c) return;
  const t0 = c.currentTime;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + attack);
  g.gain.linearRampToValueAtTime(0, t0 + duration);
  osc.connect(g);
  g.connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + duration + release);
}

export function cue(name = "ready") {
  switch (name) {
    case "ready":  // wake word fired / starting to listen
      tone({ freq: 880, duration: 0.09, type: "sine", gain: 0.06 });
      setTimeout(() => tone({ freq: 1320, duration: 0.09, type: "sine", gain: 0.06 }), 90);
      break;
    case "send":   // recording stopped, transcribing
      tone({ freq: 660, duration: 0.07, type: "sine", gain: 0.05 });
      break;
    case "error":
      tone({ freq: 220, duration: 0.18, type: "square", gain: 0.05 });
      break;
    default:
      tone({});
  }
}
