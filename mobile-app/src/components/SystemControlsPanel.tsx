import React, { useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';

interface SystemControlsPanelProps {
  brightness: number;
  onSetBrightness: (level: number) => void;
}

const BRIGHTNESS_PRESETS = [25, 40, 60, 80, 100];

/**
 * Display Brightness Control:
 * Animated SVG Sunburst Aperture + Slider + -/+ step buttons + 25/40/60/80/100% presets.
 */
export const SystemControlsPanel: React.FC<SystemControlsPanelProps> = React.memo(
  ({ brightness, onSetBrightness }) => {
    const [localLevel, setLocalLevel] = useState(brightness);
    const lastEditRef = useRef(0);

    useEffect(() => {
      if (Date.now() - lastEditRef.current > 600) {
        setLocalLevel(brightness);
      }
    }, [brightness]);

    const commit = (val: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(val)));
      lastEditRef.current = Date.now();
      setLocalLevel(clamped);
      onSetBrightness(clamped);
    };

    const norm = Math.max(0, Math.min(1, localLevel / 100));
    const rayScale = 0.65 + norm * 0.55;
    const irisRadius = 5 + norm * 6;
    const rays = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];

    return (
      <div
        style={{
          background: `linear-gradient(150deg, rgba(255,255,255,0.95) 0%, rgba(213,181,193,${
            0.14 + norm * 0.24
          }) 100%)`,
        }}
        className="rounded-3xl p-4 border border-taupe/45 shadow-card flex flex-col justify-between gap-3"
      >
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11px] uppercase tracking-[0.2em] text-driftwood font-semibold">
              Display Luminance
            </div>
            <div className="font-serif text-lg font-semibold text-obsidian">
              Laptop Brightness
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <svg viewBox="0 0 48 48" className="w-10 h-10 overflow-visible">
              <g
                style={{
                  transform: `scale(${rayScale}) rotate(${norm * 45}deg)`,
                  transformOrigin: '24px 24px',
                  transition: 'transform 0.18s cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                {rays.map((deg) => (
                  <line
                    key={deg}
                    x1="24"
                    y1="4"
                    x2="24"
                    y2="10"
                    stroke="#4E9B88"
                    strokeWidth="2"
                    strokeLinecap="round"
                    transform={`rotate(${deg} 24 24)`}
                  />
                ))}
              </g>
              <circle
                cx="24"
                cy="24"
                r={irisRadius}
                fill="#254F5B"
                style={{ transition: 'r 0.18s ease-out' }}
              />
            </svg>
            <span className="font-mono text-xl font-bold text-merlot tabular-nums w-12 text-right">
              {localLevel}%
            </span>
          </div>
        </div>

        {/* Slider flanked by - and + buttons */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => commit(localLevel - 5)}
            className="w-8 h-8 rounded-xl bg-paper border border-taupe/50 flex items-center justify-center text-obsidian active:scale-90 transition-transform shrink-0"
            aria-label="Decrease brightness"
          >
            <Minus className="w-4 h-4" />
          </button>

          <input
            type="range"
            min={0}
            max={100}
            value={localLevel}
            onTouchStart={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => commit(Number(e.target.value))}
            className="flex-1 accent-bronze cursor-pointer touch-none"
          />

          <button
            type="button"
            onClick={() => commit(localLevel + 5)}
            className="w-8 h-8 rounded-xl bg-paper border border-taupe/50 flex items-center justify-center text-obsidian active:scale-90 transition-transform shrink-0"
            aria-label="Increase brightness"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {/* Quick Preset Pills: 25%, 40%, 60%, 80%, 100% */}
        <div className="grid grid-cols-5 gap-1.5">
          {BRIGHTNESS_PRESETS.map((pct) => {
            const active = localLevel === pct;
            return (
              <button
                key={pct}
                type="button"
                onClick={() => commit(pct)}
                className={`py-1.5 rounded-xl font-mono text-xs font-semibold border transition-all active:scale-95 ${
                  active
                    ? 'merlot-silk text-paper border-merlot'
                    : 'bg-paper/90 text-obsidian border-taupe/45'
                }`}
              >
                {pct}%
              </button>
            );
          })}
        </div>
      </div>
    );
  }
);
