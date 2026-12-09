import React, { useEffect, useRef, useState } from 'react';
import { Coffee, CornerDownLeft, Delete, Lock, Moon, RotateCw } from 'lucide-react';

interface PowerAndTrackpadProps {
  caffeine: boolean;
  onToggleCaffeine: (enabled: boolean) => void;
  onPower: (mode: 'lock' | 'sleep' | 'restart') => void;
  onMouseMove: (dx: number, dy: number) => void;
  onMouseClick: (button: 'left' | 'right' | 'middle', dbl?: boolean) => void;
  onMouseScroll: (dx: number, dy: number) => void;
  onKey: (key: string) => void;
  onScrub: (delta: number) => void;
}

/**
 * Animation #18a: Radial Hold-to-Confirm Charge Ring for Lock / Sleep / Restart
 */
const HoldPowerButton: React.FC<{
  label: string;
  icon: React.ReactNode;
  danger?: boolean;
  onConfirm: () => void;
}> = ({ label, icon, danger, onConfirm }) => {
  const [holding, setHolding] = useState(false);
  const [charge, setCharge] = useState(0);
  const timerRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);
  const firedRef = useRef<boolean>(false);

  const radius = 18;
  const circ = 2 * Math.PI * radius;

  const cancelHold = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setHolding(false);
    setCharge(0);
  };

  const startHold = () => {
    firedRef.current = false;
    setHolding(true);
    startRef.current = performance.now();
    timerRef.current = window.setInterval(() => {
      const elapsed = performance.now() - startRef.current;
      const pct = Math.min(1, elapsed / 750);
      setCharge(pct);
      if (pct >= 1 && !firedRef.current) {
        firedRef.current = true;
        cancelHold();
        onConfirm();
      }
    }, 16);
  };

  useEffect(() => () => cancelHold(), []);

  return (
    <button
      type="button"
      onPointerDown={startHold}
      onPointerUp={cancelHold}
      onPointerLeave={cancelHold}
      onPointerCancel={cancelHold}
      className="ivory-card rounded-2xl p-3 flex items-center gap-2.5 select-none touch-none active:scale-[0.98] transition-transform"
    >
      <div className="relative w-11 h-11 flex items-center justify-center shrink-0">
        <svg viewBox="0 0 44 44" className="w-11 h-11 -rotate-90">
          <circle cx="22" cy="22" r={radius} fill="none" stroke="#E5D6CA" strokeWidth="3" />
          <circle
            cx="22"
            cy="22"
            r={radius}
            fill="none"
            stroke={danger ? '#B83245' : '#4E9B88'}
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={circ * (1 - charge)}
          />
        </svg>
        <span className={`absolute ${danger ? 'text-crimsonAlert' : 'text-merlot'}`}>{icon}</span>
      </div>
      <div className="text-left">
        <div className="text-xs font-semibold text-obsidian">{label}</div>
        <div className="text-[10px] text-driftwood">{holding ? 'Keep holding…' : 'Hold to confirm'}</div>
      </div>
    </button>
  );
};

interface InkPoint {
  x: number;
  y: number;
  t: number;
}

/**
 * Animation #18c: Calligraphic Merlot Ink-Trail Touchpad Canvas
 */
const InkTrackpad: React.FC<{
  onMouseMove: (dx: number, dy: number) => void;
  onMouseClick: (button: 'left' | 'right' | 'middle', dbl?: boolean) => void;
  onMouseScroll: (dx: number, dy: number) => void;
}> = ({ onMouseMove, onMouseClick, onMouseScroll }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointsRef = useRef<InkPoint[]>([]);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const movedDistRef = useRef<number>(0);
  const rafRef = useRef<number>(0);

  const scheduleDraw = () => {
    if (rafRef.current) return;
    const step = () => {
      const canvas = canvasRef.current;
      if (!canvas) {
        rafRef.current = 0;
        return;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        rafRef.current = 0;
        return;
      }
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (
        canvas.width !== Math.round(rect.width * dpr) ||
        canvas.height !== Math.round(rect.height * dpr)
      ) {
        canvas.width = Math.max(1, Math.round(rect.width * dpr));
        canvas.height = Math.max(1, Math.round(rect.height * dpr));
      }
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, rect.width, rect.height);

      const now = performance.now();
      pointsRef.current = pointsRef.current.filter((p) => now - p.t < 480);
      const pts = pointsRef.current;
      for (let i = 1; i < pts.length; i++) {
        const p0 = pts[i - 1];
        const p1 = pts[i];
        const age = (now - p1.t) / 480;
        const alpha = Math.max(0, 1 - age) * 0.72;
        const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        if (dist > 70) continue;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.strokeStyle = `rgba(78, 155, 136, ${alpha})`;
        ctx.lineWidth = Math.max(1.2, 5 * (1 - age));
        ctx.lineCap = 'round';
        ctx.stroke();
      }
      ctx.restore();

      if (pointsRef.current.length > 0 || pointersRef.current.size > 0) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = 0;
      }
    };
    rafRef.current = requestAnimationFrame(step);
  };

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <div className="h-full flex flex-col gap-2">
      <div
        onTouchStart={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        className="relative flex-1 min-h-[150px] rounded-2xl bg-paper border border-taupe overflow-hidden touch-none"
      >
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
          <span className="font-serif text-sm text-driftwood/70">Calligraphic Touchpad</span>
          <span className="text-[10px] text-driftwood/55 mt-0.5">
            1-finger move & tap · 2-finger scroll
          </span>
        </div>

        <canvas
          ref={canvasRef}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            const rect = e.currentTarget.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            pointersRef.current.set(e.pointerId, { x, y });
            movedDistRef.current = 0;
            pointsRef.current.push({ x, y, t: performance.now() });
            scheduleDraw();
          }}
          onPointerMove={(e) => {
            const prev = pointersRef.current.get(e.pointerId);
            if (!prev) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            const dx = x - prev.x;
            const dy = y - prev.y;
            pointersRef.current.set(e.pointerId, { x, y });
            movedDistRef.current += Math.hypot(dx, dy);
            pointsRef.current.push({ x, y, t: performance.now() });
            scheduleDraw();

            if (pointersRef.current.size >= 2) {
              onMouseScroll(dx * 0.04, -dy * 0.06);
            } else {
              onMouseMove(dx * 1.9, dy * 1.9);
            }
          }}
          onPointerUp={(e) => {
            const wasTap = movedDistRef.current < 6 && pointersRef.current.size === 1;
            pointersRef.current.delete(e.pointerId);
            if (wasTap) {
              onMouseClick('left');
            }
          }}
          onPointerCancel={(e) => {
            pointersRef.current.delete(e.pointerId);
          }}
          className="w-full h-full block cursor-crosshair"
        />
      </div>

      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => onMouseClick('left')}
          className="py-2.5 rounded-xl bg-ivory border border-taupe text-xs font-semibold text-obsidian active:bg-champagne"
        >
          Left Click
        </button>
        <button
          type="button"
          onClick={() => onMouseClick('left', true)}
          className="py-2.5 rounded-xl bg-ivory border border-taupe text-xs font-semibold text-obsidian active:bg-champagne"
        >
          Double Tap
        </button>
        <button
          type="button"
          onClick={() => onMouseClick('right')}
          className="py-2.5 rounded-xl bg-ivory border border-taupe text-xs font-semibold text-obsidian active:bg-champagne"
        >
          Right Click
        </button>
      </div>
    </div>
  );
};

/**
 * Rotary Media Scrubber Jog-Wheel
 */
const MediaScrubberWheel: React.FC<{ onScrub: (delta: number) => void }> = ({ onScrub }) => {
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const lastAngleRef = useRef<number | null>(null);
  const [angle, setAngle] = useState(0);

  const getAngle = (clientX: number, clientY: number) => {
    const el = wheelRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    return (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI;
  };

  return (
    <div className="flex flex-col items-center justify-center flex-1">
      <div
        ref={wheelRef}
        onTouchStart={(e) => e.stopPropagation()}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          lastAngleRef.current = getAngle(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (lastAngleRef.current === null) return;
          const cur = getAngle(e.clientX, e.clientY);
          let diff = cur - lastAngleRef.current;
          if (diff > 180) diff -= 360;
          if (diff < -180) diff += 360;
          lastAngleRef.current = cur;
          setAngle((a) => a + diff);
          if (Math.abs(diff) > 2) {
            onScrub(diff * 0.25);
          }
        }}
        onPointerUp={() => {
          lastAngleRef.current = null;
        }}
        onPointerCancel={() => {
          lastAngleRef.current = null;
        }}
        className="relative w-48 h-48 rounded-full bg-ivory border-2 border-taupe shadow-editorial flex items-center justify-center touch-none cursor-grab active:cursor-grabbing"
      >
        <div
          style={{ transform: `rotate(${angle}deg)` }}
          className="w-40 h-40 rounded-full border border-dashed border-bronze/60 flex items-start justify-center p-3"
        >
          <div className="w-4 h-4 rounded-full bg-merlot shadow-sm" />
        </div>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="font-serif text-base font-semibold text-obsidian">Jog Wheel</span>
          <span className="text-[10px] font-mono text-driftwood uppercase tracking-wider">
            Rotate to Scrub
          </span>
        </div>
      </div>
    </div>
  );
};

export const PowerControlsCard: React.FC<{
  caffeine: boolean;
  onToggleCaffeine: (enabled: boolean) => void;
  onPower: (mode: 'lock' | 'sleep' | 'restart') => void;
}> = React.memo(({ caffeine, onToggleCaffeine, onPower }) => (
  <div className="h-full editorial-card rounded-3xl p-4 flex flex-col justify-between">
    <div className="flex items-center justify-between gap-2">
      <div>
        <div className="text-[10px] uppercase tracking-[0.2em] text-driftwood font-semibold">
          Power & Awake
        </div>
        <div className="font-serif text-lg font-semibold text-obsidian">
          System Controls
        </div>
      </div>

      <button
        type="button"
        onClick={() => onToggleCaffeine(!caffeine)}
        className={`relative px-3.5 py-2 rounded-xl border flex items-center gap-2 transition-colors ${
          caffeine
            ? 'merlot-silk text-paper border-merlot'
            : 'bg-paper text-obsidian border-taupe/50'
        }`}
      >
        <div className="relative">
          {caffeine && (
            <div className="pointer-events-none absolute -top-3 left-0 right-0 flex justify-center gap-0.5">
              <span className="animate-steam-1 w-0.5 h-2 rounded-full bg-paper" />
              <span className="animate-steam-2 w-0.5 h-2 rounded-full bg-paper" />
              <span className="animate-steam-3 w-0.5 h-2 rounded-full bg-paper" />
            </div>
          )}
          <Coffee className="w-4 h-4" />
        </div>
        <span className="text-xs font-semibold">
          {caffeine ? 'Caffeine On' : 'Caffeine'}
        </span>
      </button>
    </div>

    <div className="grid grid-cols-1 gap-2.5 my-auto">
      <HoldPowerButton
        label="Lock PC"
        icon={<Lock className="w-4 h-4" />}
        onConfirm={() => onPower('lock')}
      />
      <HoldPowerButton
        label="Sleep PC"
        icon={<Moon className="w-4 h-4" />}
        onConfirm={() => onPower('sleep')}
      />
      <HoldPowerButton
        label="Restart PC"
        icon={<RotateCw className="w-4 h-4" />}
        danger
        onConfirm={() => onPower('restart')}
      />
    </div>
  </div>
));

export const RemoteInputPanel: React.FC<{
  onMouseMove: (dx: number, dy: number) => void;
  onMouseClick: (button: 'left' | 'right' | 'middle', dbl?: boolean) => void;
  onMouseScroll: (dx: number, dy: number) => void;
  onKey: (key: string) => void;
  onScrub: (delta: number) => void;
}> = React.memo(({ onMouseMove, onMouseClick, onMouseScroll, onKey, onScrub }) => {
  const [padMode, setPadMode] = useState<'touchpad' | 'scrubber' | 'numpad'>('touchpad');

  const numpadKeys = [
    ['7', '8', '9', '/'],
    ['4', '5', '6', '*'],
    ['1', '2', '3', '-'],
    ['0', '.', '+', 'enter'],
  ];

  return (
    <div className="h-full editorial-card rounded-3xl p-4 grid grid-cols-12 gap-3 items-stretch">
      <div className="col-span-3 flex flex-col justify-between">
        <div>
          <div className="text-[10px] uppercase tracking-[0.2em] text-driftwood font-semibold">
            Remote Input
          </div>
          <div className="font-serif text-lg font-semibold text-obsidian mt-0.5">
            Trackpad
          </div>
          <p className="text-[11px] text-driftwood mt-1">
            Draw to move cursor, tap to click, two fingers to scroll.
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          {(
            [
              { id: 'touchpad', label: 'Touchpad' },
              { id: 'scrubber', label: 'Jog Scrubber' },
              { id: 'numpad', label: 'Macro Numpad' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPadMode(tab.id)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold text-left border transition-colors ${
                padMode === tab.id
                  ? 'merlot-silk text-ivory border-merlot'
                  : 'bg-paper text-obsidian border-taupe'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="col-span-9 flex flex-col min-h-0">
        {padMode === 'touchpad' && (
          <InkTrackpad
            onMouseMove={onMouseMove}
            onMouseClick={onMouseClick}
            onMouseScroll={onMouseScroll}
          />
        )}

        {padMode === 'scrubber' && <MediaScrubberWheel onScrub={onScrub} />}

        {padMode === 'numpad' && (
          <div className="h-full flex flex-col justify-between gap-2">
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onKey('tab')}
                className="py-2 rounded-xl bg-paper border border-taupe text-xs font-mono font-semibold text-obsidian active:bg-champagne"
              >
                TAB
              </button>
              <button
                type="button"
                onClick={() => onKey('esc')}
                className="py-2 rounded-xl bg-paper border border-taupe text-xs font-mono font-semibold text-obsidian active:bg-champagne"
              >
                ESC
              </button>
              <button
                type="button"
                onClick={() => onKey('backspace')}
                className="py-2 rounded-xl bg-paper border border-taupe text-xs font-semibold text-bronze flex items-center justify-center gap-1 active:bg-champagne"
              >
                <Delete className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2 flex-1">
              {numpadKeys.flat().map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => onKey(k)}
                  className={`rounded-xl font-mono text-base font-bold border active:scale-95 transition-transform flex items-center justify-center ${
                    k === 'enter'
                      ? 'merlot-silk text-ivory border-merlot'
                      : 'bg-paper text-obsidian border-taupe'
                  }`}
                >
                  {k === 'enter' ? <CornerDownLeft className="w-4 h-4" /> : k}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
});

export const PowerAndTrackpad: React.FC<PowerAndTrackpadProps> = (props) => (
  <div className="h-full grid grid-cols-12 gap-3 items-stretch">
    <div className="col-span-5">
      <PowerControlsCard
        caffeine={props.caffeine}
        onToggleCaffeine={props.onToggleCaffeine}
        onPower={props.onPower}
      />
    </div>
    <div className="col-span-7">
      <RemoteInputPanel
        onMouseMove={props.onMouseMove}
        onMouseClick={props.onMouseClick}
        onMouseScroll={props.onMouseScroll}
        onKey={props.onKey}
        onScrub={props.onScrub}
      />
    </div>
  </div>
);
