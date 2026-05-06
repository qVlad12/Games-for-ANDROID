import React from "react";

export function VoiceOrb({ state = "idle", size = 240, onClick, dataTestId = "voice-orb-btn" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={dataTestId}
      data-state={state}
      className="orb focus:outline-none focus:ring-2 focus:ring-[#FFD60A]/40 rounded-full"
      style={{ width: size, height: size }}
      aria-label={`Voice orb (${state})`}
    >
      <span className="orb-glow" />
      <span className="orb-ring" />
      <span className="orb-core" />
    </button>
  );
}
