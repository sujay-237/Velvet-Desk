import React, { useEffect, useRef, useState } from 'react';
import {
  AppWindow,
  Expand,
  Keyboard,
  Maximize,
  Minimize,
  Minimize2,
  Monitor,
  MousePointerClick,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { MonitorInfo, ScreenFrameData, WindowCastTarget } from '../types/protocol';

interface SecondScreenPanelProps {
  isActivePanel: boolean;
  monitors: MonitorInfo[];
  windowTargets: WindowCastTarget[];
  frame: ScreenFrameData | null;
  onStart: (opts: {
    monitorIndex: number;
    quality: 'eco' | 'balanced' | 'sharp';
    sourceType: 'monitor' | 'window';
    targetHwnd?: number;
  }) => void;
  onStop: () => void;
  onConfig: (opts: {
    monitorIndex: number;
    quality: 'eco' | 'balanced' | 'sharp';
    sourceType: 'monitor' | 'window';
    targetHwnd?: number;
  }) => void;
  onTouch: (
    normX: number,
    normY: number,
    action: 'tap' | 'double_tap' | 'right_tap' | 'down' | 'move' | 'up',
    monitorIndex: number
  ) => void;
  onScroll: (normX: number, normY: number, dy: number) => void;
  onSendKey: (opts: { text?: string; hotkey?: string }) => void;
  onRefreshWindows: () => void;
  onDisplayMode: (mode: 'extend' | 'clone' | 'pc_only') => void;
}

function clamp(val: number, min: number, max: number) {
  return Math.max(min, Math.min(max, val));
}

export const SecondScreenPanel: React.FC<SecondScreenPanelProps> = React.memo(
  ({
    isActivePanel,
    monitors,
    windowTargets,
    frame,
    onStart,
    onStop,
    onConfig,
    onTouch,
    onScroll,
    onSendKey,
    onRefreshWindows,
    onDisplayMode,
  }) => {
    const [streaming, setStreaming] = useState(false);
    const [sourceType, setSourceType] = useState<'monitor' | 'window'>('monitor');
    const [monitorIndex, setMonitorIndex] = useState<number>(1);
    const [targetHwnd, setTargetHwnd] = useState<number>(0);
    const [quality, setQuality] = useState<'eco' | 'balanced' | 'sharp'>('balanced');
    const [touchMode, setTouchMode] = useState<'tap' | 'double_tap' | 'right_tap' | 'drag'>('tap');
    const [fullscreen, setFullscreen] = useState(false);
    const [fillScreen, setFillScreen] = useState(false);
    const [controlsExpanded, setControlsExpanded] = useState(true);
    const [keyboardOpen, setKeyboardOpen] = useState(false);
    const [typeBuffer, setTypeBuffer] = useState('');

    // Pinch-to-zoom & pan transforms
    const [zoom, setZoom] = useState(1);
    const [pan, setPan] = useState({ x: 0, y: 0 });

    const stageRef = useRef<HTMLDivElement | null>(null);
    const imgRef = useRef<HTMLImageElement | null>(null);
    const draggingMouseRef = useRef(false);
    const lastDragSentRef = useRef(0);
    const pinchRef = useRef<{
      active: boolean;
      startDist: number;
      startZoom: number;
      lastMidX: number;
      lastMidY: number;
    }>({ active: false, startDist: 0, startZoom: 1, lastMidX: 0, lastMidY: 0 });

    // Auto stop stream when user swipes away while not fullscreen
    useEffect(() => {
      if (!isActivePanel && streaming && !fullscreen) {
        setStreaming(false);
        onStop();
      }
    }, [isActivePanel, streaming, fullscreen, onStop]);

    // Refresh open windows whenever Second Screen becomes active
    useEffect(() => {
      if (isActivePanel) {
        onRefreshWindows();
      }
    }, [isActivePanel, onRefreshWindows]);

    // Sync native WebView fullscreen cleanly when entering/exiting fullscreen
    useEffect(() => {
      if (fullscreen) {
        try {
          void document.documentElement.requestFullscreen?.();
        } catch {
          // ignore
        }
      } else if (document.fullscreenElement) {
        try {
          void document.exitFullscreen?.();
        } catch {
          // ignore
        }
      }
    }, [fullscreen]);

    const enterFullStream = (
      nextSource: 'monitor' | 'window' = sourceType,
      nextHwnd: number = targetHwnd,
      nextMon: number = monitorIndex
    ) => {
      setSourceType(nextSource);
      setTargetHwnd(nextHwnd);
      setMonitorIndex(nextMon);
      setStreaming(true);
      setFullscreen(true);
      setControlsExpanded(false);
      onStart({
        sourceType: nextSource,
        monitorIndex: nextMon,
        quality,
        targetHwnd: nextHwnd || undefined,
      });
    };

    const stopStream = () => {
      setStreaming(false);
      setFullscreen(false);
      setKeyboardOpen(false);
      setZoom(1);
      setPan({ x: 0, y: 0 });
      onStop();
    };

    const updateConfig = (
      nextSource: 'monitor' | 'window',
      nextMon: number,
      nextQual: 'eco' | 'balanced' | 'sharp',
      nextHwnd: number
    ) => {
      setSourceType(nextSource);
      setMonitorIndex(nextMon);
      setQuality(nextQual);
      setTargetHwnd(nextHwnd);
      if (streaming) {
        onConfig({
          sourceType: nextSource,
          monitorIndex: nextMon,
          quality: nextQual,
          targetHwnd: nextHwnd || undefined,
        });
      }
    };

    const getNormalizedCoords = (clientX: number, clientY: number) => {
      const img = imgRef.current;
      if (!img) return null;
      const rect = img.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      return {
        normX: clamp((clientX - rect.left) / rect.width, 0, 1),
        normY: clamp((clientY - rect.top) / rect.height, 0, 1),
      };
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLImageElement>) => {
      e.stopPropagation();
      if (!streaming || pinchRef.current.active) return;
      const coords = getNormalizedCoords(e.clientX, e.clientY);
      if (!coords) return;
      if (touchMode === 'drag') {
        draggingMouseRef.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        onTouch(coords.normX, coords.normY, 'down', monitorIndex);
      } else {
        onTouch(coords.normX, coords.normY, touchMode, monitorIndex);
      }
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLImageElement>) => {
      if (!draggingMouseRef.current || pinchRef.current.active) return;
      const now = performance.now();
      if (now - lastDragSentRef.current < 28) return;
      lastDragSentRef.current = now;
      const coords = getNormalizedCoords(e.clientX, e.clientY);
      if (coords) onTouch(coords.normX, coords.normY, 'move', monitorIndex);
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLImageElement>) => {
      if (!draggingMouseRef.current) return;
      draggingMouseRef.current = false;
      const coords = getNormalizedCoords(e.clientX, e.clientY);
      onTouch(coords?.normX ?? 0.5, coords?.normY ?? 0.5, 'up', monitorIndex);
    };

    // Two-finger pinch zoom, pan & wheel scroll
    const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
      if (streaming) e.stopPropagation();
      if (e.touches.length === 2) {
        draggingMouseRef.current = false;
        const [t1, t2] = [e.touches[0], e.touches[1]];
        const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
        pinchRef.current = {
          active: true,
          startDist: dist,
          startZoom: zoom,
          lastMidX: (t1.clientX + t2.clientX) / 2,
          lastMidY: (t1.clientY + t2.clientY) / 2,
        };
      }
    };

    const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
      if (e.touches.length === 2 && pinchRef.current.active) {
        e.preventDefault();
        const [t1, t2] = [e.touches[0], e.touches[1]];
        const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
        const midX = (t1.clientX + t2.clientX) / 2;
        const midY = (t1.clientY + t2.clientY) / 2;
        const dx = midX - pinchRef.current.lastMidX;
        const dy = midY - pinchRef.current.lastMidY;

        if (pinchRef.current.startDist > 10) {
          const nextZoom = clamp(
            pinchRef.current.startZoom * (dist / pinchRef.current.startDist),
            1,
            3.2
          );
          setZoom(nextZoom);
          if (nextZoom > 1.05) {
            setPan((prev) => ({ x: prev.x + dx, y: prev.y + dy }));
          } else {
            setPan({ x: 0, y: 0 });
            if (Math.abs(dy) > 6) {
              const coords = getNormalizedCoords(midX, midY);
              if (coords) onScroll(coords.normX, coords.normY, dy * 3.5);
            }
          }
        }
        pinchRef.current.lastMidX = midX;
        pinchRef.current.lastMidY = midY;
      }
    };

    const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
      if (e.touches.length < 2) {
        pinchRef.current.active = false;
      }
    };

    const submitTypedText = (e: React.FormEvent) => {
      e.preventDefault();
      if (!typeBuffer) return;
      onSendKey({ text: typeBuffer });
      setTypeBuffer('');
    };

    // Full 100% edge-to-edge immersive canvas when fullscreen is active
    if (fullscreen) {
      return (
        <div
          ref={stageRef}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="fixed inset-0 z-50 bg-black flex flex-col justify-center items-center overflow-hidden select-none"
        >
          {streaming && frame?.image ? (
            <img
              ref={imgRef}
              src={frame.image}
              alt="Windows Second Screen"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              draggable={false}
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                transformOrigin: 'center center',
              }}
              className={`w-full h-full ${
                fillScreen ? 'object-cover' : 'object-contain'
              } touch-none cursor-crosshair select-none`}
            />
          ) : (
            <div className="text-center px-6 text-ivory/80 flex flex-col items-center gap-2">
              <Monitor className="w-10 h-10 text-bronze animate-pulse" />
              <div className="font-serif text-base font-semibold">Connecting Second Screen…</div>
            </div>
          )}

          {/* Tiny Collapsible Floating Pill (keeps 98%+ of display clean) */}
          <div className="fixed top-2 right-2 z-50 flex items-center gap-1.5">
            {controlsExpanded && (
              <div className="px-2 py-1 rounded-full bg-paper/95 border border-taupe/60 shadow-lg flex items-center gap-1.5">
                {(['tap', 'double_tap', 'right_tap', 'drag'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setTouchMode(m)}
                    className={`px-2 py-1 rounded-full text-[10px] font-semibold ${
                      touchMode === m ? 'merlot-silk text-paper' : 'bg-champagne text-obsidian'
                    }`}
                  >
                    {m === 'tap' ? 'Click' : m === 'double_tap' ? '2x' : m === 'right_tap' ? 'Right' : 'Drag'}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => setFillScreen((f) => !f)}
                  className="px-2 py-1 rounded-full bg-champagne text-[10px] font-semibold text-obsidian inline-flex items-center gap-1"
                  title="Toggle Fit / 100% Fill"
                >
                  {fillScreen ? <Minimize className="w-3 h-3" /> : <Maximize className="w-3 h-3" />}
                  {fillScreen ? 'Fit' : 'Fill'}
                </button>

                {zoom > 1.05 && (
                  <button
                    type="button"
                    onClick={() => {
                      setZoom(1);
                      setPan({ x: 0, y: 0 });
                    }}
                    className="px-2 py-1 rounded-full bg-champagne text-[10px] font-semibold text-obsidian inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    1x
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setKeyboardOpen((k) => !k)}
                  className={`px-2 py-1 rounded-full text-[10px] font-semibold inline-flex items-center gap-1 ${
                    keyboardOpen ? 'merlot-silk text-paper' : 'bg-champagne text-obsidian'
                  }`}
                >
                  <Keyboard className="w-3 h-3" />
                  Keys
                </button>

                <button
                  type="button"
                  onClick={() => setFullscreen(false)}
                  className="p-1 rounded-full bg-champagne text-obsidian"
                  title="Exit Fullscreen"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={stopStream}
                  className="px-2 py-1 rounded-full bg-crimsonAlert text-paper text-[10px] font-semibold"
                >
                  Stop
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setControlsExpanded((v) => !v)}
              className="w-8 h-8 rounded-full merlot-silk text-paper border border-paper/40 shadow-lg flex items-center justify-center opacity-85 hover:opacity-100"
              title="Toggle Screen Controls"
            >
              {controlsExpanded ? <X className="w-4 h-4" /> : <SlidersHorizontal className="w-4 h-4" />}
            </button>
          </div>

          {/* Floating Virtual Keyboard & Quick Keys Bar */}
          {keyboardOpen && (
            <div className="fixed inset-x-3 bottom-2 z-50 rounded-2xl bg-paper/95 border border-taupe/60 p-2 shadow-xl space-y-1.5">
              <div className="flex flex-wrap gap-1">
                {[
                  { label: 'Esc', key: 'esc' },
                  { label: 'Tab', key: 'tab' },
                  { label: 'Alt+Tab', key: 'alt+tab' },
                  { label: 'Ctrl+C', key: 'ctrl+c' },
                  { label: 'Ctrl+V', key: 'ctrl+v' },
                  { label: 'Win+D', key: 'win+d' },
                  { label: '←', key: 'left' },
                  { label: '↑', key: 'up' },
                  { label: '↓', key: 'down' },
                  { label: '→', key: 'right' },
                  { label: 'Bksp', key: 'backspace' },
                  { label: 'Enter', key: 'enter' },
                ].map((k) => (
                  <button
                    key={k.label}
                    type="button"
                    onClick={() => onSendKey({ hotkey: k.key })}
                    className="px-2.5 py-1 rounded-lg bg-champagne border border-taupe/40 text-[10px] font-mono font-semibold text-obsidian active:scale-95"
                  >
                    {k.label}
                  </button>
                ))}
              </div>

              <form onSubmit={submitTypedText} className="flex gap-1.5">
                <input
                  type="text"
                  value={typeBuffer}
                  onChange={(e) => setTypeBuffer(e.target.value)}
                  placeholder="Type text to Windows..."
                  className="flex-1 px-3 py-1.5 rounded-xl bg-champagne/40 border border-taupe/50 text-xs text-obsidian"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-xl merlot-silk text-paper text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Send className="w-3.5 h-3.5" />
                  Type
                </button>
              </form>
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="h-full editorial-card rounded-3xl p-3 grid grid-cols-12 gap-3 items-stretch">
        {/* Left: Compact Source & Display Picker */}
        <div className="col-span-5 flex flex-col justify-between gap-2 min-h-0">
          <div>
            <div className="flex items-center justify-between">
              <div className="text-[10px] uppercase tracking-[0.2em] text-driftwood font-semibold">
                100% Interactive Display
              </div>
              <button
                type="button"
                onClick={onRefreshWindows}
                className="text-[10px] font-semibold text-merlot inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" />
                Refresh
              </button>
            </div>
            <div className="font-serif text-lg font-semibold text-obsidian">
              Second Screen &amp; Window Cast
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => updateConfig('monitor', monitorIndex, quality, 0)}
                className={`py-1.5 rounded-xl text-[11px] font-semibold border inline-flex items-center justify-center gap-1 ${
                  sourceType === 'monitor'
                    ? 'merlot-silk text-paper border-merlot'
                    : 'bg-paper text-obsidian border-taupe/45'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                Full Display
              </button>
              <button
                type="button"
                onClick={() => {
                  onRefreshWindows();
                  const firstHwnd = targetHwnd || windowTargets[0]?.hwnd || 0;
                  updateConfig('window', monitorIndex, quality, firstHwnd);
                }}
                className={`py-1.5 rounded-xl text-[11px] font-semibold border inline-flex items-center justify-center gap-1 ${
                  sourceType === 'window'
                    ? 'merlot-silk text-paper border-merlot'
                    : 'bg-paper text-obsidian border-taupe/45'
                }`}
              >
                <AppWindow className="w-3.5 h-3.5" />
                Window Cast
              </button>
            </div>

            {sourceType === 'monitor' ? (
              <div className="flex flex-wrap gap-1">
                {monitors.map((m) => (
                  <button
                    key={m.index}
                    type="button"
                    onClick={() => updateConfig('monitor', m.index, quality, 0)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-mono font-semibold border ${
                      monitorIndex === m.index
                        ? 'sakura-tint text-obsidian border-bronze'
                        : 'bg-paper text-obsidian border-taupe/45'
                    }`}
                  >
                    Display {m.index}
                  </button>
                ))}
              </div>
            ) : (
              <div
                onTouchStart={(e) => e.stopPropagation()}
                className="max-h-20 overflow-y-auto space-y-1 pr-0.5"
              >
                {windowTargets.length === 0 ? (
                  <div className="text-[10px] text-driftwood px-1">No open windows found</div>
                ) : (
                  windowTargets.map((w) => (
                    <button
                      key={w.hwnd}
                      type="button"
                      onClick={() => updateConfig('window', monitorIndex, quality, w.hwnd)}
                      className={`w-full text-left px-2 py-1 rounded-lg text-[10px] border truncate ${
                        targetHwnd === w.hwnd
                          ? 'sakura-tint border-bronze text-obsidian font-semibold'
                          : 'bg-paper border-taupe/40 text-driftwood'
                      }`}
                    >
                      {w.title}
                    </button>
                  ))
                )}
              </div>
            )}

            <div className="grid grid-cols-3 gap-1">
              {(['eco', 'balanced', 'sharp'] as const).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => updateConfig(sourceType, monitorIndex, q, targetHwnd)}
                  className={`py-1 rounded-lg text-[10px] font-semibold capitalize border ${
                    quality === q
                      ? 'merlot-silk text-paper border-merlot'
                      : 'bg-paper text-obsidian border-taupe/45'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => onDisplayMode('extend')}
                className="py-1 rounded-lg bg-paper border border-taupe/45 text-[10px] font-semibold text-obsidian"
              >
                Extend
              </button>
              <button
                type="button"
                onClick={() => onDisplayMode('clone')}
                className="py-1 rounded-lg bg-paper border border-taupe/45 text-[10px] font-semibold text-obsidian"
              >
                Mirror
              </button>
              <button
                type="button"
                onClick={() => onDisplayMode('pc_only')}
                className="py-1 rounded-lg bg-paper border border-taupe/45 text-[10px] font-semibold text-obsidian"
              >
                PC Only
              </button>
            </div>
          </div>

          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() =>
                streaming
                  ? stopStream()
                  : enterFullStream(sourceType, targetHwnd, monitorIndex)
              }
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                streaming ? 'bg-crimsonAlert text-paper' : 'merlot-silk text-paper'
              }`}
            >
              {streaming ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {streaming ? 'Stop' : 'Go Full 100%'}
            </button>
            {streaming && (
              <button
                type="button"
                onClick={() => setFullscreen(true)}
                className="px-2.5 py-2 rounded-xl bg-paper border border-taupe/50 text-obsidian"
                title="Expand Fullscreen"
              >
                <Expand className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Right: Quick Preview Canvas */}
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="col-span-7 rounded-2xl bg-obsidian/95 border border-taupe/40 overflow-hidden flex items-center justify-center relative min-h-0"
        >
          {streaming && frame?.image ? (
            <img
              ref={imgRef}
              src={frame.image}
              alt="Windows Second Screen Preview"
              onPointerDown={handlePointerDown}
              draggable={false}
              className="w-full h-full object-contain touch-none cursor-crosshair select-none"
            />
          ) : (
            <div className="text-center px-5 text-ivory/80 flex flex-col items-center gap-2">
              <MousePointerClick className="w-9 h-9 text-bronze" />
              <div className="font-serif text-sm font-semibold">
                {sourceType === 'window'
                  ? 'Cast Any App Window as Your 2nd Screen'
                  : 'Tap "Go Full 100%" for Fullscreen Control'}
              </div>
              <div className="text-[11px] text-ivory/65 max-w-xs">
                Supports touch clicks, drag, 2-finger pinch zoom &amp; scroll, plus a live Windows keyboard.
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }
);
