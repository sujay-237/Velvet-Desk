import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { PomodoroRing } from './PomodoroRing';

interface SandGrain {
  x: number;
  y: number;
  vy: number;
  vx: number;
  size: number;
  alpha: number;
}

interface HourglassTimerProps {
  externalStartMinutes?: number | null;
  onConsumeExternalStart?: () => void;
  focusAssist: boolean;
  onSetFocusAssist: (enabled: boolean) => void;
  onTimerComplete?: () => void;
}

const PRESETS = [5, 15, 25, 45];

/**
 * Hourglass Timer with on-demand Canvas Sand Physics (only runs rAF while timer is running!).
 */
export const HourglassTimer: React.FC<HourglassTimerProps> = ({
  externalStartMinutes,
  onConsumeExternalStart,
  focusAssist,
  onSetFocusAssist,
  onTimerComplete,
}) => {
  const [durationMin, setDurationMin] = useState<number>(25);
  const [remainingSec, setRemainingSec] = useState<number>(25 * 60);
  const [running, setRunning] = useState<boolean>(false);
  const [flipped, setFlipped] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const grainsRef = useRef<SandGrain[]>([]);

  const totalSec = durationMin * 60;
  const progress = totalSec > 0 ? 1 - remainingSec / totalSec : 0;
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const runningRef = useRef(running);
  runningRef.current = running;

  useEffect(() => {
    if (externalStartMinutes && externalStartMinutes > 0) {
      setDurationMin(externalStartMinutes);
      setRemainingSec(externalStartMinutes * 60);
      setRunning(true);
      setFlipped((f) => !f);
      onConsumeExternalStart?.();
    }
  }, [externalStartMinutes, onConsumeExternalStart]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          setRunning(false);
          onSetFocusAssist(false);
          onTimerComplete?.();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, onSetFocusAssist, onTimerComplete]);

  const drawFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = 180;
    const cssH = 232;
    if (canvas.width !== cssW * dpr || canvas.height !== cssH * dpr) {
      canvas.width = cssW * dpr;
      canvas.height = cssH * dpr;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssW, cssH);

    const cx = cssW / 2;
    const topY = 24;
    const neckY = 116;
    const botY = 208;
    const bulbHalfW = 54;
    const neckHalfW = 4;

    const prog = Math.max(0, Math.min(1, progressRef.current));
    const upperRemain = 1 - prog;
    const lowerFill = prog;

    const bulbHalfWidthAt = (y: number): number => {
      if (y <= neckY) {
        const u = Math.max(0, Math.min(1, (y - topY) / (neckY - topY)));
        return bulbHalfW * (1 - Math.pow(u, 1.45)) + neckHalfW;
      }
      const d = Math.max(0, Math.min(1, (y - neckY) / (botY - neckY)));
      return neckHalfW + bulbHalfW * Math.pow(d, 0.72);
    };

    const buildGlassPath = () => {
      ctx.beginPath();
      ctx.moveTo(cx - bulbHalfW, topY);
      ctx.bezierCurveTo(cx - bulbHalfW, topY + 50, cx - neckHalfW - 5, neckY - 14, cx - neckHalfW, neckY);
      ctx.bezierCurveTo(cx - neckHalfW - 5, neckY + 14, cx - bulbHalfW, botY - 50, cx - bulbHalfW, botY);
      ctx.lineTo(cx + bulbHalfW, botY);
      ctx.bezierCurveTo(cx + bulbHalfW, botY - 50, cx + neckHalfW + 5, neckY + 14, cx + neckHalfW, neckY);
      ctx.bezierCurveTo(cx + neckHalfW + 5, neckY - 14, cx + bulbHalfW, topY + 50, cx + bulbHalfW, topY);
      ctx.closePath();
    };

    ctx.save();
    buildGlassPath();
    ctx.fillStyle = 'rgba(252, 251, 248, 0.85)';
    ctx.fill();
    ctx.clip();

    if (upperRemain > 0.005) {
      const sandHeight = (neckY - topY - 8) * Math.pow(upperRemain, 0.65);
      const surfaceY = neckY - sandHeight;
      const hw = bulbHalfWidthAt(surfaceY) + 4;
      const grad = ctx.createLinearGradient(cx, surfaceY, cx, neckY);
      grad.addColorStop(0, '#D5B5C1');
      grad.addColorStop(0.45, '#4E9B88');
      grad.addColorStop(1, '#254F5B');
      ctx.beginPath();
      ctx.moveTo(cx - hw, surfaceY);
      ctx.quadraticCurveTo(cx, surfaceY + (runningRef.current ? 8 : 3), cx + hw, surfaceY);
      ctx.lineTo(cx + bulbHalfW, neckY);
      ctx.lineTo(cx - bulbHalfW, neckY);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
    }

    const moundPeakY = botY - (botY - neckY - 18) * Math.pow(lowerFill, 0.68);
    if (lowerFill > 0.004) {
      const grad = ctx.createLinearGradient(cx, moundPeakY, cx, botY);
      grad.addColorStop(0, '#4E9B88');
      grad.addColorStop(0.6, '#254F5B');
      grad.addColorStop(1, '#2D3B34');
      const spread = 14 + bulbHalfW * Math.pow(lowerFill, 0.45);
      ctx.beginPath();
      ctx.moveTo(cx - spread, botY);
      ctx.quadraticCurveTo(cx - spread * 0.35, moundPeakY + 8, cx, moundPeakY);
      ctx.quadraticCurveTo(cx + spread * 0.35, moundPeakY + 8, cx + spread, botY);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
    }

    if (runningRef.current && upperRemain > 0.005) {
      for (let i = 0; i < 2; i++) {
        grainsRef.current.push({
          x: cx + (Math.random() - 0.5) * 3,
          y: neckY + Math.random() * 2,
          vy: 2.1 + Math.random() * 1.2,
          vx: (Math.random() - 0.5) * 0.2,
          size: 1.1 + Math.random() * 1,
          alpha: 0.85,
        });
      }
      ctx.beginPath();
      ctx.moveTo(cx, neckY - 2);
      ctx.lineTo(cx, Math.max(neckY + 4, moundPeakY + 2));
      ctx.strokeStyle = 'rgba(78, 155, 136, 0.78)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    const nextGrains: SandGrain[] = [];
    for (const g of grainsRef.current) {
      g.vy += 0.18;
      g.x += g.vx;
      g.y += g.vy;
      if (g.y < moundPeakY + 3 && g.y < botY - 2) {
        ctx.fillStyle = `rgba(78, 155, 136, ${g.alpha})`;
        ctx.beginPath();
        ctx.arc(g.x, g.y, g.size, 0, Math.PI * 2);
        ctx.fill();
        nextGrains.push(g);
      }
    }
    grainsRef.current = nextGrains.slice(-90);
    ctx.restore();

    buildGlassPath();
    ctx.strokeStyle = '#8E9294';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Evergreen Charcoal pillars & Deep Petrol caps
    ctx.strokeStyle = '#2D3B34';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx - bulbHalfW - 12, topY);
    ctx.lineTo(cx - bulbHalfW - 12, botY);
    ctx.moveTo(cx + bulbHalfW + 12, topY);
    ctx.lineTo(cx + bulbHalfW + 12, botY);
    ctx.stroke();

    ctx.fillStyle = '#254F5B';
    ctx.beginPath();
    ctx.roundRect(cx - bulbHalfW - 18, topY - 10, (bulbHalfW + 18) * 2, 10, 4);
    ctx.roundRect(cx - bulbHalfW - 18, botY, (bulbHalfW + 18) * 2, 10, 4);
    ctx.fill();

    ctx.restore();
  }, []);

  // Draw static frame whenever paused or progress updates; animate rAF ONLY while running
  useEffect(() => {
    drawFrame();
    if (!running) return;
    let rafId = 0;
    const loop = () => {
      drawFrame();
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [running, progress, durationMin, drawFrame]);

  const selectPreset = (mins: number) => {
    setRunning(false);
    setDurationMin(mins);
    setRemainingSec(mins * 60);
    grainsRef.current = [];
  };

  const toggleRun = () => {
    const next = !running;
    if (remainingSec === 0) {
      setRemainingSec(durationMin * 60);
      setFlipped((f) => !f);
    }
    setRunning(next);
    onSetFocusAssist(next);
  };

  const flipAndRestart = () => {
    setFlipped((f) => !f);
    grainsRef.current = [];
    setRemainingSec(durationMin * 60);
    setRunning(true);
    onSetFocusAssist(true);
  };

  const mm = String(Math.floor(remainingSec / 60)).padStart(2, '0');
  const ss = String(remainingSec % 60).padStart(2, '0');

  return (
    <div className="h-full grid grid-cols-12 gap-3 items-stretch">
      <div className="col-span-5 editorial-card rounded-3xl p-3 flex flex-col items-center justify-center">
        <button
          type="button"
          onClick={flipAndRestart}
          title="Tap hourglass to flip & restart"
          style={{
            transform: flipped ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 0.55s cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className="focus:outline-none cursor-pointer"
        >
          <canvas ref={canvasRef} className="w-[180px] h-[232px]" />
        </button>
        <span className="text-[10px] uppercase tracking-[0.2em] text-driftwood mt-1">
          Tap Glass to Flip
        </span>
      </div>

      <div className="col-span-7 flex flex-col justify-between gap-2.5 min-h-0">
        <div className="editorial-card rounded-3xl p-4 flex flex-col justify-between flex-1">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[10px] uppercase tracking-[0.2em] text-driftwood font-semibold">
                Hourglass Timer
              </div>
              <div className="font-mono text-4xl font-bold text-obsidian tabular-nums leading-tight">
                {mm}:{ss}
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-1.5">
              {PRESETS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => selectPreset(mins)}
                  className={`px-3 py-1 rounded-full text-xs font-mono font-semibold border transition-colors ${
                    durationMin === mins
                      ? 'merlot-silk text-ivory border-merlot'
                      : 'bg-paper text-obsidian border-taupe'
                  }`}
                >
                  {mins}m
                </button>
              ))}
            </div>
          </div>

          <div className="my-2">
            <div className="flex justify-between text-[11px] text-driftwood mb-1">
              <span>Custom Duration</span>
              <span className="font-mono tabular-nums">{durationMin} min</span>
            </div>
            <input
              type="range"
              min={1}
              max={90}
              value={durationMin}
              onTouchStart={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              onChange={(e) => selectPreset(Number(e.target.value))}
              className="w-full accent-bronze cursor-pointer touch-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleRun}
              className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl merlot-silk text-ivory font-semibold text-xs shadow-card active:scale-95 transition-transform"
            >
              {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              {running ? 'Pause Focus' : 'Start Focus'}
            </button>
            <button
              type="button"
              onClick={flipAndRestart}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3.5 rounded-xl bg-paper text-obsidian border border-taupe font-medium text-xs active:scale-95 transition-transform"
            >
              <RotateCcw className="w-4 h-4 text-bronze" />
              Flip
            </button>
          </div>
        </div>

        <PomodoroRing
          progress={progress}
          label={running ? `${durationMin}m Deep Focus` : `${durationMin}m Focus Block`}
          active={running}
          focusAssist={focusAssist}
          onToggleFocusAssist={() => onSetFocusAssist(!focusAssist)}
        />
      </div>
    </div>
  );
};
