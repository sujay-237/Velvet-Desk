import React, { useEffect, useRef, useState } from 'react';
import { Disc3, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { MediaData } from '../types/protocol';

interface MediaPlayerCardProps {
  media: MediaData;
  onCommand: (command: 'play_pause' | 'next' | 'prev' | 'seek', positionSec?: number) => void;
}

function fmtSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

/**
 * Dedicated YouTube Music Deck (Panel 3)
 * Instant optimistic Play/Pause & Seek + local 1s timeline ticker + GPU sleeve slide & equalizer bars.
 */
export const MediaPlayerCard: React.FC<MediaPlayerCardProps> = React.memo(
  ({ media, onCommand }) => {
    const [optimisticPlaying, setOptimisticPlaying] = useState(media.isPlaying);
    const [localPos, setLocalPos] = useState(media.positionSec);
    const lastActionRef = useRef(0);

    useEffect(() => {
      if (Date.now() - lastActionRef.current > 450) {
        setOptimisticPlaying(media.isPlaying);
      }
      setLocalPos(media.positionSec);
    }, [media.isPlaying, media.positionSec, media.trackKey]);

    // Smooth local 1s timeline advance while playing
    useEffect(() => {
      if (!optimisticPlaying || !media.available || media.durationSec <= 0) return;
      const id = window.setInterval(() => {
        setLocalPos((p) => Math.min(media.durationSec, p + 1));
      }, 1000);
      return () => window.clearInterval(id);
    }, [optimisticPlaying, media.available, media.durationSec]);

    const handlePlayPause = () => {
      lastActionRef.current = Date.now();
      setOptimisticPlaying((p) => !p);
      onCommand('play_pause');
    };

    const handleSeek = (val: number) => {
      lastActionRef.current = Date.now();
      setLocalPos(val);
      onCommand('seek', val);
    };

    const duration = Math.max(1, media.durationSec || 0);

    return (
      <div className="h-full editorial-card rounded-3xl p-5 flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-[11px] uppercase tracking-[0.22em] text-driftwood font-semibold">
              {media.appId || 'YouTube Music'}
            </span>
            {optimisticPlaying && (
              <div className="flex items-end gap-0.5 h-3">
                <span className="w-0.5 h-full bg-bronze rounded-full animate-eq-1" />
                <span className="w-0.5 h-full bg-merlot rounded-full animate-eq-2" />
                <span className="w-0.5 h-full bg-bronze rounded-full animate-eq-3" />
              </div>
            )}
          </div>

          <span
            className={`px-3 py-0.5 rounded-full text-[10px] font-mono font-semibold border transition-colors ${
              optimisticPlaying
                ? 'merlot-silk text-paper border-merlot'
                : 'bg-paper text-driftwood border-taupe/50'
            }`}
          >
            {optimisticPlaying ? 'PLAYING' : 'PAUSED'}
          </span>
        </div>

        <div className="flex items-center gap-6 my-auto">
          {/* Album Sleeve + GPU-spinning Vinyl Disc */}
          <div className="relative w-36 h-28 shrink-0">
            <div
              style={{
                transform: optimisticPlaying ? 'translate3d(32px, 0, 0)' : 'translate3d(10px, 0, 0)',
                transition: 'transform 0.38s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
              className="absolute top-1 left-2 w-24 h-24 rounded-full bg-obsidian border-2 border-driftwood/60 flex items-center justify-center shadow-md"
            >
              <div
                style={{
                  animation: 'spin 5s linear infinite',
                  animationPlayState: optimisticPlaying ? 'running' : 'paused',
                }}
                className="w-10 h-10 rounded-full bronze-accent border border-sakura/80 flex items-center justify-center"
              >
                <div className="w-2.5 h-2.5 rounded-full bg-paper" />
              </div>
            </div>

            <div
              key={media.trackKey || 'empty-sleeve'}
              className="animate-sleeve-slide relative z-10 w-28 h-28 rounded-2xl border border-taupe/50 bg-paper overflow-hidden shadow-editorial flex items-center justify-center"
            >
              {media.albumArtBase64 ? (
                <img
                  src={media.albumArtBase64}
                  alt={media.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Disc3 className="w-10 h-10 text-merlot/75" />
              )}
            </div>
          </div>

          {/* Track Metadata & Large Controls */}
          <div className="flex-1 min-w-0">
            <div className="font-serif text-2xl sm:text-3xl font-semibold text-obsidian truncate">
              {media.title}
            </div>
            <div className="text-sm text-driftwood truncate mt-0.5">{media.artist}</div>
            {media.album && (
              <div className="text-xs text-driftwood/75 truncate mt-0.5">{media.album}</div>
            )}

            <div className="mt-4 flex items-center gap-3">
              <button
                type="button"
                onClick={() => onCommand('prev')}
                className="w-11 h-11 rounded-full bg-paper border border-taupe/50 flex items-center justify-center text-obsidian active:scale-90 transition-transform"
                aria-label="Previous track"
              >
                <SkipBack className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={handlePlayPause}
                className="w-14 h-14 rounded-full merlot-silk text-paper flex items-center justify-center shadow-editorial active:scale-90 transition-transform"
                aria-label="Play or pause"
              >
                {optimisticPlaying ? (
                  <Pause className="w-6 h-6" />
                ) : (
                  <Play className="w-6 h-6 ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onCommand('next')}
                className="w-11 h-11 rounded-full bg-paper border border-taupe/50 flex items-center justify-center text-obsidian active:scale-90 transition-transform"
                aria-label="Next track"
              >
                <SkipForward className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Interactive Seek Scrubber */}
        <div>
          <input
            type="range"
            min={0}
            max={duration}
            step={1}
            value={Math.min(duration, localPos)}
            onTouchStart={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => handleSeek(Number(e.target.value))}
            disabled={!media.available || media.durationSec <= 0}
            className="w-full accent-bronze cursor-pointer touch-none"
          />
          <div className="flex justify-between text-xs font-mono text-driftwood tabular-nums">
            <span>{fmtSec(localPos)}</span>
            <span>{fmtSec(media.durationSec)}</span>
          </div>
        </div>
      </div>
    );
  }
);
