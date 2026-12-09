import React, { useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  ClipboardCopy,
  ClipboardPaste,
  ExternalLink,
  Moon,
  Send,
  Sparkles,
  Sun,
  Trash2,
  Usb,
} from 'lucide-react';
import { AdbStatus, AudioProfile, ClipboardData, NotificationItem } from '../types/protocol';

interface SyncAndAlertsPanelProps {
  clipboard: ClipboardData;
  notifications: NotificationItem[];
  audioProfiles: AudioProfile[];
  adb: AdbStatus;
  nightDimmer: boolean;
  onSendClipboard: (text: string) => void;
  onDismissNotification: (id: string) => void;
  onFocusNotification: (app: string) => void;
  onApplyProfile: (profileId: string, nightDimmer: boolean) => void;
  onToggleNightDimmer: (enabled: boolean) => void;
  onRunAdbReverse: () => void;
}

export const SyncAndAlertsPanel: React.FC<SyncAndAlertsPanelProps> = React.memo(
  ({
    clipboard,
    notifications,
    audioProfiles,
    adb,
    nightDimmer,
    onSendClipboard,
    onDismissNotification,
    onFocusNotification,
    onApplyProfile,
    onToggleNightDimmer,
    onRunAdbReverse,
  }) => {
    const [noteInput, setNoteInput] = useState('');
    const [copied, setCopied] = useState(false);

    const handleCopyFromWin = async () => {
      if (!clipboard.text) return;
      try {
        await navigator.clipboard?.writeText(clipboard.text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      } catch {
        // ignore
      }
    };

    const handlePasteFromPhone = async () => {
      try {
        const txt = await navigator.clipboard?.readText();
        if (txt) {
          onSendClipboard(txt);
          setNoteInput('');
          return;
        }
      } catch {
        // ignore
      }
      if (noteInput.trim()) {
        onSendClipboard(noteInput.trim());
        setNoteInput('');
      }
    };

    const handleSendText = (e: React.FormEvent) => {
      e.preventDefault();
      if (!noteInput.trim()) return;
      onSendClipboard(noteInput.trim());
      setNoteInput('');
    };

    return (
      <div className="h-full editorial-card rounded-3xl p-3 grid grid-cols-12 gap-3 items-stretch">
        {/* Left: Clipboard Sync & Quick Profiles */}
        <div className="col-span-6 flex flex-col justify-between gap-2 min-h-0">
          <div className="ivory-card rounded-2xl p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <div className="text-[10px] uppercase tracking-[0.18em] text-driftwood font-semibold">
                Two-Way Clipboard Sync
              </div>
              <span className="text-[10px] font-mono text-merlot font-semibold">
                {clipboard.source === 'mobile' ? 'From Phone' : 'From Windows'}
              </span>
            </div>

            <div className="rounded-xl bg-champagne/50 border border-taupe/45 px-2.5 py-2 text-xs text-obsidian min-h-[42px] max-h-[58px] overflow-y-auto break-words">
              {clipboard.text || (
                <span className="text-driftwood italic">
                  Windows clipboard is empty — copy anything on laptop or type below.
                </span>
              )}
            </div>

            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={handleCopyFromWin}
                disabled={!clipboard.text}
                className="flex-1 py-1.5 px-2 rounded-xl bg-paper border border-taupe/50 text-[11px] font-semibold text-obsidian inline-flex items-center justify-center gap-1 disabled:opacity-45"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emeraldSafe" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                {copied ? 'Copied!' : 'Copy to Phone'}
              </button>
              <button
                type="button"
                onClick={handlePasteFromPhone}
                className="flex-1 py-1.5 px-2 rounded-xl sakura-tint border border-sakura/70 text-[11px] font-semibold text-merlot inline-flex items-center justify-center gap-1"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                Push Phone Clipboard
              </button>
            </div>

            <form onSubmit={handleSendText} className="flex gap-1.5">
              <input
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Send link or snippet to Windows clipboard..."
                className="flex-1 px-2.5 py-1.5 rounded-xl bg-paper border border-taupe/50 text-xs text-obsidian"
              />
              <button
                type="submit"
                disabled={!noteInput.trim()}
                className="px-3 py-1.5 rounded-xl merlot-silk text-paper text-xs font-semibold disabled:opacity-45"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>

          {/* Audio & Display Snapshots + AMOLED Night Dimmer */}
          <div className="ivory-card rounded-2xl p-2.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-[0.18em] text-driftwood font-semibold">
                Audio &amp; Display Presets
              </span>
              <button
                type="button"
                onClick={() => onToggleNightDimmer(!nightDimmer)}
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border inline-flex items-center gap-1 ${
                  nightDimmer
                    ? 'merlot-silk text-paper border-merlot'
                    : 'bg-paper text-obsidian border-taupe/50'
                }`}
              >
                {nightDimmer ? <Moon className="w-3 h-3" /> : <Sun className="w-3 h-3" />}
                {nightDimmer ? 'Dimmer On' : 'Night Dimmer'}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {audioProfiles.map((prof) => (
                <button
                  key={prof.id}
                  type="button"
                  onClick={() => onApplyProfile(prof.id, prof.nightDimmer)}
                  className="px-2.5 py-1.5 rounded-xl bg-paper border border-taupe/45 text-left hover:border-bronze active:scale-95 transition-transform"
                >
                  <div className="text-xs font-semibold text-obsidian flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-merlot" />
                    {prof.label}
                  </div>
                  <div className="text-[10px] text-driftwood truncate">{prof.description}</div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Windows Notifications Mirror & Auto-ADB Status */}
        <div className="col-span-6 flex flex-col justify-between gap-2 min-h-0">
          <div className="ivory-card rounded-2xl p-3 flex-1 flex flex-col gap-2 min-h-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Bell className="w-4 h-4 text-merlot" />
                <span className="font-serif text-base font-semibold text-obsidian">
                  Windows Alerts
                </span>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-champagne text-driftwood">
                {notifications.length} active
              </span>
            </div>

            <div
              onTouchStart={(e) => e.stopPropagation()}
              className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-0.5"
            >
              {notifications.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center text-driftwood gap-1 py-4">
                  <BellOff className="w-6 h-6 opacity-60" />
                  <div className="text-xs font-semibold">All caught up</div>
                  <div className="text-[10px] max-w-[210px]">
                    New Windows toast notifications (WhatsApp, Teams, builds) appear here when Windows Notification Access is allowed.
                  </div>
                </div>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-xl bg-paper border border-taupe/45 p-2 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase text-merlot">{n.app}</div>
                      <div className="text-xs font-semibold text-obsidian truncate">{n.title}</div>
                      {n.body && <div className="text-[11px] text-driftwood line-clamp-2">{n.body}</div>}
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onFocusNotification(n.app)}
                        className="p-1.5 rounded-lg bg-champagne text-obsidian"
                        title="Focus App"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDismissNotification(n.id)}
                        className="p-1.5 rounded-lg bg-crimsonAlert/10 text-crimsonAlert"
                        title="Dismiss"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="ivory-card rounded-2xl px-3 py-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Usb
                className={`w-4 h-4 shrink-0 ${
                  adb.reversed ? 'text-emeraldSafe' : adb.connected ? 'text-bronze' : 'text-driftwood'
                }`}
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-obsidian truncate">
                  {adb.reversed
                    ? 'USB Tunnel Active (Auto-ADB)'
                    : adb.connected
                    ? 'USB Phone Detected'
                    : 'Auto-ADB USB Listener Ready'}
                </div>
                <div className="text-[10px] text-driftwood truncate">
                  {adb.devices.length > 0 ? adb.devices.join(', ') : 'Plug USB cable for instant zero-Wi-Fi fallback'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onRunAdbReverse}
              className="px-2.5 py-1 rounded-xl merlot-silk text-paper text-[10px] font-semibold shrink-0"
            >
              Link USB
            </button>
          </div>
        </div>
      </div>
    );
  }
);
