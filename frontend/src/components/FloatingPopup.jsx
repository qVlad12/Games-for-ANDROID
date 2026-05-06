import React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X, Save, ScreenShare } from "lucide-react";
import { Markdown } from "./Markdown";

export function FloatingPopup({ open, onClose, response, screenshot, onSaveMemory }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="floating-popup"
          initial={{ opacity: 0, y: 20, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.98 }}
          transition={{ type: "spring", stiffness: 300, damping: 30 }}
          className="fixed bottom-6 right-6 z-50 w-[min(560px,calc(100vw-3rem))] max-h-[80vh] flex flex-col glass-strong rounded-xl overflow-hidden"
          data-testid="floating-popup"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#FFD60A] shadow-[0_0_8px_#FFD60A]" />
              <span className="label-mono">JARVIS // OUTPUT</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={onSaveMemory}
                title="Save to memory"
                className="p-1.5 rounded text-zinc-400 hover:text-[#FFD60A] hover:bg-white/5"
                data-testid="popup-save-memory"
              >
                <Save size={14} />
              </button>
              <button
                onClick={onClose}
                className="p-1.5 rounded text-zinc-400 hover:text-white hover:bg-white/5"
                data-testid="popup-close"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="overflow-auto px-5 py-4">
            {screenshot && (
              <div className="mb-4 flex items-center gap-2 text-xs text-zinc-500 font-mono">
                <ScreenShare size={14} className="text-[#FFD60A]" />
                Screen reference attached
              </div>
            )}
            {screenshot && (
              <img
                src={screenshot}
                alt="screen ref"
                className="mb-4 w-full rounded-md border border-white/10 opacity-90"
                data-testid="popup-screenshot"
              />
            )}
            <Markdown>{response || ""}</Markdown>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
