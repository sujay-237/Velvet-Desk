import React from 'react';
import { Mic, MicOff, Video, VideoOff, Volume2, VolumeX } from 'lucide-react';
import { PanicData } from '../types/protocol';

interface MeetingPanicBarProps {
  panic: PanicData;
  compact?: boolean;
  onToggleMic: () => void;
  onToggleCamera: () => void;
  onToggleDeafen: () => void;
}

/**
 * Pure CSS GPU Hydraulic Shutter Lock (zero Framer Motion JS overhead)
 */
const HydraulicShutterButton: React.FC<{
  activeAlert: boolean;
  compact?: boolean;
  label: string;
  statusText: string;
  onClick: () => void;
  icon: React.ReactNode;
  alertIcon: React.ReactNode;
}> = React.memo(({ activeAlert, compact, label, statusText, onClick, icon, alertIcon }) => {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative overflow-hidden flex items-center gap-2 rounded-xl border transition-all duration-150 active:scale-95 ${
        compact ? 'px-2.5 py-1' : 'flex-1 px-3 py-2'
      }`}
      style={{
        borderColor: activeAlert ? '#B83245' : '#2E7D5B',
        backgroundColor: activeAlert ? 'rgba(184, 50, 69, 0.11)' : 'rgba(78, 155, 136, 0.14)',
      }}
    >
      <span
        aria-hidden
        className="absolute inset-x-0 top-0 h-1/2 pointer-events-none transition-transform duration-200"
        style={{
          backgroundColor: 'rgba(184, 50, 69, 0.15)',
          transform: activeAlert ? 'translateY(0%)' : 'translateY(-105%)',
        }}
      />
      <span
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-1/2 pointer-events-none transition-transform duration-200"
        style={{
          backgroundColor: 'rgba(213, 181, 193, 0.25)',
          transform: activeAlert ? 'translateY(0%)' : 'translateY(105%)',
        }}
      />

      <div
        className={`relative z-10 rounded-lg flex items-center justify-center shrink-0 text-paper ${
          compact ? 'w-6 h-6' : 'w-8 h-8'
        }`}
        style={{ backgroundColor: activeAlert ? '#B83245' : '#2E7D5B' }}
      >
        {activeAlert ? alertIcon : icon}
      </div>

      <div className="relative z-10 text-left min-w-0">
        <div className="text-[10px] font-semibold text-obsidian leading-tight truncate">
          {label}
        </div>
        <div
          className="text-[9px] font-mono font-bold uppercase tracking-wider leading-tight"
          style={{ color: activeAlert ? '#B83245' : '#2E7D5B' }}
        >
          {statusText}
        </div>
      </div>
    </button>
  );
});

export const MeetingPanicBar: React.FC<MeetingPanicBarProps> = React.memo(
  ({ panic, compact = false, onToggleMic, onToggleCamera, onToggleDeafen }) => {
    return (
      <div className={`flex items-center gap-1.5 ${compact ? '' : 'ivory-card rounded-2xl p-2'}`}>
        <HydraulicShutterButton
          activeAlert={panic.micMuted}
          compact={compact}
          label="Mic"
          statusText={panic.micMuted ? 'MUTED' : 'LIVE'}
          onClick={onToggleMic}
          icon={<Mic className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />}
          alertIcon={<MicOff className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />}
        />
        <HydraulicShutterButton
          activeAlert={panic.cameraMuted}
          compact={compact}
          label="Cam"
          statusText={panic.cameraMuted ? 'OFF' : 'ON'}
          onClick={onToggleCamera}
          icon={<Video className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />}
          alertIcon={<VideoOff className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />}
        />
        <HydraulicShutterButton
          activeAlert={panic.deafened}
          compact={compact}
          label="Deafen"
          statusText={panic.deafened ? 'SILENT' : 'AUDIO'}
          onClick={onToggleDeafen}
          icon={<Volume2 className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />}
          alertIcon={<VolumeX className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />}
        />
      </div>
    );
  }
);
