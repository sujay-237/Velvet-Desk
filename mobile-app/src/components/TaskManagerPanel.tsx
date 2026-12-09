import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { RefreshCw, Skull } from 'lucide-react';
import { ProcessItem } from '../types/protocol';

interface TaskManagerPanelProps {
  processes: ProcessItem[];
  onRefresh: () => void;
  onKill: (pid: number) => void;
}

/**
 * Animation #17: Paper Shred / Horizontal Slice
 * Terminating a process slices the row into fading horizontal strips while collapsing height.
 */
export const TaskManagerPanel: React.FC<TaskManagerPanelProps> = ({
  processes,
  onRefresh,
  onKill,
}) => {
  const [confirmPid, setConfirmPid] = useState<number | null>(null);
  const [shreddingPids, setShreddingPids] = useState<Set<number>>(new Set());

  const handleKill = (pid: number) => {
    if (confirmPid !== pid) {
      setConfirmPid(pid);
      return;
    }
    setConfirmPid(null);
    setShreddingPids((prev) => new Set(prev).add(pid));
    window.setTimeout(() => {
      onKill(pid);
    }, 460);
  };

  return (
    <div className="editorial-card rounded-3xl p-3.5 h-full flex flex-col gap-2 min-h-0">
      <div className="flex items-center justify-between shrink-0">
        <div>
          <div className="text-[11px] uppercase tracking-[0.2em] text-driftwood font-semibold">
            Live Processes
          </div>
          <div className="font-serif text-base font-semibold text-obsidian">Task Manager</div>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-ivory border border-taupe text-xs font-semibold text-obsidian active:scale-95 transition-transform"
        >
          <RefreshCw className="w-3.5 h-3.5 text-merlot" />
          Refresh
        </button>
      </div>

      <div
        onTouchStart={(e) => e.stopPropagation()}
        className="space-y-1.5 flex-1 min-h-0 overflow-y-auto pr-1"
      >
        <AnimatePresence initial={false}>
          {processes.length === 0 ? (
            <div className="ivory-card rounded-xl p-4 text-xs text-driftwood text-center">
              Tap Refresh to load top CPU / RAM Windows processes
            </div>
          ) : (
            processes.map((proc) => {
              const isShredding = shreddingPids.has(proc.pid);
              return (
                <motion.div
                  key={proc.pid}
                  layout
                  initial={{ opacity: 0, y: 6 }}
                  animate={{
                    opacity: isShredding ? 0 : 1,
                    height: isShredding ? 0 : 'auto',
                    marginBottom: isShredding ? 0 : 6,
                  }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  className="relative overflow-hidden ivory-card rounded-xl px-3 py-2 flex items-center justify-between gap-2"
                >
                  {/* 4 Horizontal Shredder Strips overlay when killed */}
                  {isShredding && (
                    <div className="absolute inset-0 z-20 flex flex-col pointer-events-none">
                      {[0, 1, 2, 3].map((strip) => (
                        <motion.div
                          key={strip}
                          initial={{ x: 0, opacity: 1 }}
                          animate={{
                            x: strip % 2 === 0 ? 90 : -90,
                            opacity: 0,
                          }}
                          transition={{ duration: 0.38, delay: strip * 0.04, ease: 'easeIn' }}
                          className="flex-1 bg-champagne border-b border-merlot/40"
                        />
                      ))}
                    </div>
                  )}

                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-obsidian truncate">
                      {proc.name}
                    </div>
                    <div className="text-[10px] font-mono text-driftwood tabular-nums">
                      PID {proc.pid} · {proc.cpuPercent.toFixed(1)}% CPU · {proc.ramMb.toFixed(0)} MB
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleKill(proc.pid)}
                    onBlur={() => setConfirmPid((c) => (c === proc.pid ? null : c))}
                    className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 transition-colors ${
                      confirmPid === proc.pid
                        ? 'bg-crimsonAlert text-ivory border-crimsonAlert'
                        : 'bg-champagne/80 text-obsidian border-taupe hover:bg-merlot hover:text-ivory'
                    }`}
                  >
                    <Skull className="w-3 h-3" />
                    {confirmPid === proc.pid ? 'Confirm' : 'Kill'}
                  </button>
                </motion.div>
              );
            })
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
