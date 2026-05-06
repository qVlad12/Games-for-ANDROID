import React from "react";
import { motion } from "framer-motion";

const MODES = [
  { id: "engineer", label: "ENGINEER" },
  { id: "chill", label: "CHILL" },
  { id: "unhinged", label: "UNHINGED" },
  { id: "custom", label: "CUSTOM" },
];

export function PersonalitySwitcher({ value, onChange }) {
  return (
    <div
      className="inline-flex p-1 rounded-md bg-white/[0.03] border border-white/10 relative"
      data-testid="personality-switcher"
    >
      {MODES.map((m) => {
        const active = value === m.id;
        return (
          <button
            key={m.id}
            onClick={() => onChange(m.id)}
            data-testid={`personality-switcher-${m.id}`}
            className="relative px-3 py-1.5 text-[10px] font-mono tracking-[0.2em]"
          >
            {active && (
              <motion.span
                layoutId="personality-pill"
                className={`absolute inset-0 rounded-sm ${
                  m.id === "unhinged"
                    ? "bg-[#FF3B30]/20 ring-1 ring-[#FF3B30]/60 shadow-[0_0_12px_rgba(255,59,48,0.4)]"
                    : "bg-[#FFD60A]/15 ring-1 ring-[#FFD60A]/50"
                }`}
                transition={{ type: "spring", stiffness: 400, damping: 30 }}
              />
            )}
            <span
              className={`relative z-10 ${
                active
                  ? m.id === "unhinged"
                    ? "text-[#FF3B30]"
                    : "text-[#FFD60A]"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              {m.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
