import React, { useEffect, useRef, useState } from 'react';
import {
  Bluetooth,
  Headphones,
  Minus,
  Monitor,
  Plus,
  Speaker,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AudioData, AudioOutputDevice, AudioSession } from '../types/protocol';

interface AudioMixerPanelProps {
  audio: AudioData;
  onSetMaster: (volume?: number, muted?: boolean) => void;
  onSetSession: (sessionId: string, volume?: number, muted?: boolean) => void;
  onSetOutput: (deviceId: string) => void;
}

function outputIcon(kind: string) {
  if (kind === 'bluetooth') return <Bluetooth className="w-3.5 h-3.5" />;
  if (kind === 'headphones') return <Headphones className="w-3.5 h-3.5" />;
  if (kind === 'display') return <Monitor className="w-3.5 h-3.5" />;
  return <Speaker className="w-3.5 h-3.5" />;
}

/**
 * Per-App Mixer Channel: Clear percentage readout, + / - step buttons,
 * GPU-smooth vertical fader, and mute toggle with instant optimistic updates.
 */
const AppMixerChannel: React.FC<{
  session: AudioSession;
  onChange: (volume: number) => void;
  onToggleMute: () => void;
}> = React.memo(({ session, onChange, onToggleMute }) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [localVol, setLocalVol] = useState(session.volume);
  const lastEditRef = useRef<number>(0);

  useEffect(() => {
    if (!dragging && Date.now() - lastEditRef.current > 600) {
      setLocalVol(session.volume);
    }
  }, [session.volume, dragging]);

  const commitVolume = (next: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(next)));
    lastEditRef.current = Date.now();
    setLocalVol(clamped);
    onChange(clamped);
  };

  const updateFromPointer = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const rawPct = ((rect.bottom - clientY) / rect.height) * 100;
    commitVolume(rawPct);
  };

  return (
    <div className="ivory-card rounded-2xl p-2 flex flex-col items-center w-[92px] shrink-0 justify-between">
      {/* Percentage Readout + + button */}
      <div className="w-full flex items-center justify-between gap-1">
        <button
          type="button"
          onClick={() => commitVolume(localVol - 5)}
          className="w-6 h-6 rounded-lg bg-champagne border border-taupe/45 flex items-center justify-center text-obsidian active:scale-90 transition-transform"
          aria-label={`Decrease ${session.name} volume`}
        >
          <Minus className="w-3 h-3" />
        </button>

        <span
          className={`text-xs font-mono font-bold tabular-nums transition-transform ${
            dragging ? 'scale-110 text-bronze' : 'text-merlot'
          }`}
        >
          {localVol}%
        </span>

        <button
          type="button"
          onClick={() => commitVolume(localVol + 5)}
          className="w-6 h-6 rounded-lg bg-champagne border border-taupe/45 flex items-center justify-center text-obsidian active:scale-90 transition-transform"
          aria-label={`Increase ${session.name} volume`}
        >
          <Plus className="w-3 h-3" />
        </button>
      </div>

      {/* Vertical Fader Track */}
      <div
        ref={trackRef}
        onTouchStart={(e) => e.stopPropagation()}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(true);
          updateFromPointer(e.clientY);
        }}
        onPointerMove={(e) => {
          if (dragging) updateFromPointer(e.clientY);
        }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        className="relative my-1.5 w-7 h-20 rounded-full bg-champagne border border-taupe/50 overflow-hidden touch-none cursor-ns-resize"
      >
        <div
          style={{
            height: `${session.muted ? 0 : localVol}%`,
            transition: dragging ? 'none' : 'height 0.16s ease-out',
          }}
          className="absolute inset-x-0 bottom-0 merlot-silk rounded-b-full"
        />
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-3 h-0.5 rounded-full bg-paper/90" />
        </div>
      </div>

      {/* Mute + App Label */}
      <div className="w-full flex items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleMute}
          className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 transition-transform active:scale-90 ${
            session.muted
              ? 'bg-crimsonAlert text-paper border-crimsonAlert'
              : 'bg-champagne text-obsidian border-taupe/50'
          }`}
          aria-label={`Mute ${session.name}`}
        >
          {session.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
        </button>
        <span className="text-[10px] font-semibold text-obsidian truncate flex-1">
          {session.name}
        </span>
      </div>
    </div>
  );
});

export const AudioMixerPanel: React.FC<AudioMixerPanelProps> = React.memo(
  ({ audio, onSetMaster, onSetSession, onSetOutput }) => {
    const [localMaster, setLocalMaster] = useState(audio.masterVolume);
    const masterEditRef = useRef(0);

    useEffect(() => {
      if (Date.now() - masterEditRef.current > 600) {
        setLocalMaster(audio.masterVolume);
      }
    }, [audio.masterVolume]);

    const commitMaster = (val: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(val)));
      masterEditRef.current = Date.now();
      setLocalMaster(clamped);
      onSetMaster(clamped);
    };

    return (
      <div className="h-full flex flex-col gap-2.5">
        {/* Output Switcher + Master Volume */}
        <div className="editorial-card rounded-2xl p-3">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[11px] uppercase tracking-[0.18em] text-driftwood font-semibold">
              Playback Output
            </span>
            <div className="flex items-center gap-1.5 text-xs font-mono text-obsidian tabular-nums">
              <button
                type="button"
                onClick={() => onSetMaster(undefined, !audio.masterMuted)}
                className="text-merlot active:scale-90 transition-transform"
              >
                {audio.masterMuted ? (
                  <VolumeX className="w-4 h-4 text-crimsonAlert" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => commitMaster(localMaster - 5)}
                className="w-6 h-6 rounded-lg bg-paper border border-taupe/50 flex items-center justify-center active:scale-90 transition-transform"
              >
                <Minus className="w-3 h-3" />
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={localMaster}
                onTouchStart={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                onChange={(e) => commitMaster(Number(e.target.value))}
                className="w-24 sm:w-32 accent-bronze cursor-pointer touch-none"
              />
              <button
                type="button"
                onClick={() => commitMaster(localMaster + 5)}
                className="w-6 h-6 rounded-lg bg-paper border border-taupe/50 flex items-center justify-center active:scale-90 transition-transform"
              >
                <Plus className="w-3 h-3" />
              </button>
              <span className="w-9 text-right font-bold text-merlot">{localMaster}%</span>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {audio.outputs.length === 0 ? (
              <div className="text-xs text-driftwood italic">
                Connect Windows Host to view playback endpoints
              </div>
            ) : (
              audio.outputs.map((dev: AudioOutputDevice) => (
                <button
                  key={dev.id}
                  type="button"
                  onClick={() => onSetOutput(dev.id)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-all duration-200 active:scale-95 ${
                    dev.active
                      ? 'merlot-silk text-paper border-merlot -translate-y-0.5'
                      : 'bg-paper text-obsidian border-taupe/50'
                  }`}
                >
                  {outputIcon(dev.kind)}
                  <span className="max-w-[155px] truncate">{dev.name}</span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Per-App Volume Mixer */}
        <div className="editorial-card rounded-2xl p-3 flex-1 min-h-0 flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] uppercase tracking-[0.18em] text-driftwood font-semibold">
              Per-App Mixer
            </span>
            <span className="text-[11px] font-mono text-bronze font-semibold tabular-nums">
              {audio.sessions.length} active
            </span>
          </div>

          {audio.sessions.length === 0 ? (
            <div className="ivory-card rounded-xl p-4 text-xs text-driftwood text-center my-auto">
              No active Windows audio sessions detected yet. Play audio in Chrome, YT Music, or WhatsApp.
            </div>
          ) : (
            <div
              onTouchStart={(e) => e.stopPropagation()}
              className="flex gap-2.5 overflow-x-auto pb-1 items-stretch flex-1"
            >
              {audio.sessions.map((s) => (
                <AppMixerChannel
                  key={s.id}
                  session={s}
                  onChange={(v) => onSetSession(s.id, v, undefined)}
                  onToggleMute={() => onSetSession(s.id, undefined, !s.muted)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }
);
