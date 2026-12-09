import React, { useState } from 'react';
import {
  Chrome,
  Compass,
  Globe,
  MessageCircle,
  Shield,
  Sparkles,
  Terminal,
  Wand2,
} from 'lucide-react';
import { LauncherApp } from '../types/protocol';

interface QuickLauncherProps {
  apps: LauncherApp[];
  onLaunch: (appId: string) => void;
}

function appIcon(appId: string) {
  switch (appId) {
    case 'chrome':
      return <Chrome className="w-5 h-5" />;
    case 'terminal':
      return <Terminal className="w-5 h-5" />;
    case 'antigravity':
      return <Wand2 className="w-5 h-5" />;
    case 'whatsapp':
      return <MessageCircle className="w-5 h-5" />;
    case 'brave':
      return <Shield className="w-5 h-5" />;
    case 'gemini':
      return <Sparkles className="w-5 h-5" />;
    case 'kimi':
      return <Compass className="w-5 h-5" />;
    default:
      return <Globe className="w-5 h-5" />;
  }
}

/**
 * Pure CSS GPU Magnetic Lift & Ink Halo ripple (0ms Framer Motion JS overhead)
 */
const LauncherTile: React.FC<{
  app: LauncherApp;
  onLaunch: (id: string) => void;
}> = React.memo(({ app, onLaunch }) => {
  const [pulseKey, setPulseKey] = useState(0);

  const handleTap = () => {
    setPulseKey((k) => k + 1);
    onLaunch(app.id);
  };

  return (
    <button
      type="button"
      onClick={handleTap}
      className="relative ivory-card rounded-2xl p-3 flex flex-col items-center justify-center gap-2 overflow-hidden transition-transform duration-150 active:-translate-y-1 active:scale-95"
    >
      {pulseKey > 0 && (
        <span
          key={pulseKey}
          className="animate-ripple-ring pointer-events-none absolute w-10 h-10 rounded-full border border-bronze"
        />
      )}

      <div className="w-11 h-11 rounded-2xl sakura-tint border border-sakura/65 flex items-center justify-center text-merlot">
        {appIcon(app.id)}
      </div>
      <span className="text-xs font-semibold text-obsidian tracking-tight truncate w-full text-center">
        {app.label}
      </span>
    </button>
  );
});

export const QuickLauncher: React.FC<QuickLauncherProps> = React.memo(({ apps, onLaunch }) => {
  return (
    <div className="editorial-card rounded-3xl p-4 flex-1 flex flex-col justify-center">
      <div className="flex items-center justify-between mb-3">
        <span className="text-[11px] uppercase tracking-[0.2em] text-driftwood font-semibold">
          Quick App Launcher
        </span>
        <span className="text-[10px] font-mono text-bronze font-semibold">7 PINNED APPS</span>
      </div>
      <div className="grid grid-cols-7 gap-2.5">
        {apps.map((app) => (
          <LauncherTile key={app.id} app={app} onLaunch={onLaunch} />
        ))}
      </div>
    </div>
  );
});
