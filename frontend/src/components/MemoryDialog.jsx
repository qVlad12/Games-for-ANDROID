import React from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "../components/ui/dialog";
import { Button } from "../components/ui/button";
import { ScrollArea } from "../components/ui/scroll-area";
import { Trash2 } from "lucide-react";
import { listMemories, deleteMemory } from "../lib/api";

export function MemoryDialog({ open, onOpenChange }) {
  const [items, setItems] = React.useState([]);
  const refresh = React.useCallback(async () => {
    const data = await listMemories();
    setItems(data);
  }, []);
  React.useEffect(() => { if (open) refresh(); }, [open, refresh]);

  const onDelete = async (id) => {
    await deleteMemory(id);
    refresh();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-strong border-white/10 text-white max-w-2xl" data-testid="memory-dialog">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl font-light tracking-tight">MEMORY VAULT</DialogTitle>
          <DialogDescription className="text-zinc-400">
            Stored snippets the assistant may recall when relevant.
          </DialogDescription>
        </DialogHeader>
        <ScrollArea className="max-h-[420px] pr-4">
          {items.length === 0 ? (
            <p className="text-sm text-zinc-500 py-8 text-center font-mono">No memories yet.</p>
          ) : (
            <div className="space-y-2" data-testid="memory-list">
              {items.map((m) => (
                <div key={m.id} className="flex items-start gap-3 p-3 rounded-md border border-white/10 bg-white/[0.02]">
                  <div className="flex-1 text-sm text-zinc-200 leading-relaxed">{m.content}</div>
                  <button
                    onClick={() => onDelete(m.id)}
                    className="text-zinc-500 hover:text-[#FF3B30] p-1"
                    data-testid={`memory-delete-${m.id}`}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </ScrollArea>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)} className="bg-[#FFD60A] text-black hover:bg-[#FFD60A]/90 font-mono text-xs tracking-wider" data-testid="memory-close">
            CLOSE
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
