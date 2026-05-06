import React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Button } from "../components/ui/button";

export function ScreenConfirmDialog({ open, onConfirm, onCancel, queryText }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm"
          data-testid="screen-confirm-overlay"
        >
          <motion.div
            initial={{ y: 20, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 10, opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            className="glass-strong rounded-xl p-6 max-w-md w-[min(440px,calc(100vw-2rem))]"
          >
            <div className="label-mono mb-3">JARVIS // PERMISSION</div>
            <h3 className="font-display text-xl font-light tracking-tight mb-2">Capture your screen?</h3>
            <p className="text-sm text-zinc-400 leading-relaxed mb-5">
              Your request {queryText ? <span className="text-zinc-200">"{queryText.slice(0, 80)}{queryText.length > 80 ? "…" : ""}"</span> : ""} seems to need on-screen context.
              I'll grab a single still frame and never watch continuously.
            </p>
            <div className="flex justify-end gap-2">
              <Button
                variant="ghost"
                onClick={onCancel}
                className="text-zinc-400 hover:text-white hover:bg-white/5 font-mono text-xs tracking-wider"
                data-testid="screen-confirm-cancel"
              >
                NO, ANSWER WITHOUT
              </Button>
              <Button
                onClick={onConfirm}
                className="bg-[#FFD60A] text-black hover:bg-[#FFD60A]/90 font-mono tracking-wider text-xs"
                data-testid="screen-confirm-yes"
              >
                YES, CAPTURE
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function MemoryApprovalToast({ open, suggestion, onSave, onDiscard }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20 }}
          className="fixed bottom-6 left-6 z-[55] glass-strong rounded-xl p-4 max-w-sm"
          data-testid="memory-approval-toast"
        >
          <div className="label-mono mb-2">MEMORY // SAVE?</div>
          <p className="text-sm text-zinc-200 mb-3 leading-relaxed">{suggestion}</p>
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={onDiscard}
              className="text-zinc-400 hover:text-white hover:bg-white/5 font-mono text-xs"
              data-testid="memory-discard-btn"
            >
              DISCARD
            </Button>
            <Button
              onClick={onSave}
              className="bg-[#FFD60A] text-black hover:bg-[#FFD60A]/90 font-mono text-xs tracking-wider"
              data-testid="memory-save-btn"
            >
              SAVE
            </Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
