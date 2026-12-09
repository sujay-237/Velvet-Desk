import React from 'react';

interface PomodoroRingProps {
  progress: number;
  label: string;
  active: boolean;
  focusAssist: boolean;
  onToggleFocusAssist: () => void;
}

/**
 * Lightweight GPU-composited Focus Ring (removed heavy SVG turbulence filter for 60fps Android WebView).
 */
export const PomodoroRing: React.FC<PomodoroRingProps> = React.memo(
  ({ progress, label, active, focusAssist, onToggleFocusAssist }) => {
    const radius = 36;
    const circumference = 2 * Math.PI * radius;
    const clamped = Math.max(0, Math.min(1, progress));
    const dashOffset = circumference * (1 - clamped);

    return (
      <div className="ivory-card rounded-2xl p-3 flex items-center justify-between gap-3">
        <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
          <svg viewBox="0 0 90 90" className="w-full h-full -rotate-90">
            <circle
              cx="45"
              cy="45"
              r={radius}
              fill="none"
              stroke="rgba(213, 181, 193, 0.45)"
              strokeWidth="6"
            />
            <circle
              cx="45"
              cy="45"
              r={radius}
              fill="none"
              stroke="#4E9B88"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{ transition: 'stroke-dashoffset 0.5s ease-out' }}
            />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-xs font-bold text-obsidian tabular-nums">
              {Math.round(clamped * 100)}%
            </span>
            <span className="text-[9px] uppercase tracking-wider text-driftwood">
              {active ? 'Flow' : 'Ready'}
            </span>
          </div>
        </div>

        <div className="flex-1 min-w-0">
          <div className="text-[10px] uppercase tracking-[0.18em] text-driftwood font-semibold">
            Pomodoro Focus
          </div>
          <div className="font-serif text-base font-semibold text-obsidian truncate">
            {label}
          </div>
          <button
            type="button"
            onClick={onToggleFocusAssist}
            className={`mt-1.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
              focusAssist
                ? 'merlot-silk text-ivory border-merlot'
                : 'bg-champagne text-obsidian border-taupe'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                focusAssist ? 'bg-ivory' : 'bg-driftwood/60'
              }`}
            />
            {focusAssist ? 'Windows DND On' : 'Enable Windows DND'}
          </button>
        </div>
      </div>
    );
  }
);
