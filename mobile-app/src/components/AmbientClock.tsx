import React, { useEffect, useState } from 'react';

interface AmbientClockProps {
  hostName: string;
  isConnected: boolean;
  activeAppName: string;
}

/**
 * Botanical Blossom Desk Clock (Panel 1)
 * Lightweight 1s clock with subtle 5-petal blossom watermark and 60s OLED shift.
 */
export const AmbientClock: React.FC<AmbientClockProps> = React.memo(
  ({ hostName, isConnected, activeAppName }) => {
    const [now, setNow] = useState(() => new Date());
    const [shift, setShift] = useState({ x: 0, y: 0 });

    useEffect(() => {
      const secTimer = window.setInterval(() => setNow(new Date()), 1000);
      const shiftTimer = window.setInterval(() => {
        const offsets = [-3, -2, 0, 2, 3];
        setShift({
          x: offsets[Math.floor(Math.random() * offsets.length)],
          y: offsets[Math.floor(Math.random() * offsets.length)],
        });
      }, 60000);
      return () => {
        window.clearInterval(secTimer);
        window.clearInterval(shiftTimer);
      };
    }, []);

    const hours = String(now.getHours()).padStart(2, '0');
    const mins = String(now.getMinutes()).padStart(2, '0');
    const secs = String(now.getSeconds()).padStart(2, '0');
    const dateLabel = now.toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    });

    return (
      <div
        style={{ transform: `translate3d(${shift.x}px, ${shift.y}px, 0)` }}
        className="relative overflow-hidden h-full editorial-card rounded-3xl px-8 py-6 flex flex-col items-center justify-center text-center transition-transform duration-1000"
      >
        {/* Subtle static blossom petal ambient corners with slow GPU drift */}
        <div
          aria-hidden
          className="animate-petal-drift pointer-events-none absolute -top-14 -right-14 w-56 h-56 rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(213,181,193,0.42) 0%, rgba(213,181,193,0) 70%)',
          }}
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-16 -left-12 w-52 h-52 rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(78,155,136,0.22) 0%, rgba(78,155,136,0) 70%)',
          }}
        />

        <div className="relative z-10 inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-paper/90 border border-sakura/70 text-[11px] uppercase tracking-[0.22em] text-driftwood font-semibold">
          <span
            className={`w-2 h-2 rounded-full ${
              isConnected ? 'bg-bronze shadow-[0_0_8px_#4E9B88]' : 'bg-sakura'
            }`}
          />
          <span>{dateLabel}</span>
        </div>

        <div className="relative z-10 mt-4 flex items-baseline justify-center gap-2">
          <span className="font-serif text-7xl sm:text-8xl font-semibold text-obsidian tracking-tight tabular-nums leading-none">
            {hours}
          </span>
          <span className="font-serif text-6xl sm:text-7xl font-semibold text-bronze leading-none">
            :
          </span>
          <span className="font-serif text-7xl sm:text-8xl font-semibold text-obsidian tracking-tight tabular-nums leading-none">
            {mins}
          </span>
          <span className="font-mono text-2xl sm:text-3xl font-medium text-merlot tabular-nums ml-2">
            {secs}
          </span>
        </div>

        <div className="relative z-10 mt-5 flex flex-wrap items-center justify-center gap-2.5 text-xs text-driftwood">
          <span className="px-3 py-1 rounded-full bg-paper/85 border border-taupe/40">
            Host: <strong className="text-obsidian font-semibold">{hostName}</strong>
          </span>
          <span className="px-3 py-1 rounded-full sakura-tint border border-sakura/60 text-obsidian">
            Focus: <strong className="text-merlot font-semibold">{activeAppName}</strong>
          </span>
          <span className="text-[11px] text-driftwood/80">← Swipe horizontally →</span>
        </div>
      </div>
    );
  }
);
