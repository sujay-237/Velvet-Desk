import React, { useCallback, useEffect, useRef, useState } from 'react';
import { KeepAwake } from '@capacitor-community/keep-awake';
import {
  Activity,
  Bell,
  Bot,
  ChevronDown,
  Clock3,
  Copy,
  Disc3,
  ExternalLink,
  Grid2x2,
  Hourglass,
  Mic,
  Monitor,
  Moon,
  MousePointer2,
  Power,
  QrCode,
  Sliders,
  Sparkles,
  Sun,
  Usb,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { AmbientClock } from './components/AmbientClock';
import { AudioMixerPanel } from './components/AudioMixerPanel';
import { DynamicShortcuts } from './components/DynamicShortcuts';
import { HourglassTimer } from './components/HourglassTimer';
import { HydroAiPanel } from './components/HydroAiPanel';
import { MediaPlayerCard } from './components/MediaPlayerCard';
import { MeetingPanicBar } from './components/MeetingPanicBar';
import { NetworkPanel } from './components/NetworkPanel';
import { PairingModal } from './components/PairingModal';
import { PowerControlsCard, RemoteInputPanel } from './components/PowerAndTrackpad';
import { QuickLauncher } from './components/QuickLauncher';
import { SecondScreenPanel } from './components/SecondScreenPanel';
import { SyncAndAlertsPanel } from './components/SyncAndAlertsPanel';
import { SystemControlsPanel } from './components/SystemControlsPanel';
import { TaskManagerPanel } from './components/TaskManagerPanel';
import { TelemetryPanel } from './components/TelemetryPanel';
import { WorkspacePresets } from './components/WorkspacePresets';
import { useHydroVoice } from './hooks/useHydroVoice';
import { useVelvetSocket } from './hooks/useVelvetSocket';
import { ShortcutItem } from './types/protocol';

const PANELS = [
  { id: 'clock', label: 'Clock', icon: <Clock3 className="w-3.5 h-3.5" /> },
  { id: 'launcher', label: 'Launcher', icon: <Grid2x2 className="w-3.5 h-3.5" /> },
  { id: 'music', label: 'YT Music', icon: <Disc3 className="w-3.5 h-3.5" /> },
  { id: 'shortcuts', label: 'Shortcuts', icon: <Sparkles className="w-3.5 h-3.5" /> },
  { id: 'telemetry', label: 'Telemetry', icon: <Activity className="w-3.5 h-3.5" /> },
  { id: 'hourglass', label: 'Hourglass', icon: <Hourglass className="w-3.5 h-3.5" /> },
  { id: 'audio', label: 'Mixer', icon: <Sliders className="w-3.5 h-3.5" /> },
  { id: 'wireless', label: 'Display & Net', icon: <Wifi className="w-3.5 h-3.5" /> },
  { id: 'power', label: 'Power & Tasks', icon: <Power className="w-3.5 h-3.5" /> },
  { id: 'trackpad', label: 'Trackpad', icon: <MousePointer2 className="w-3.5 h-3.5" /> },
  { id: 'screen', label: '2nd Screen', icon: <Monitor className="w-3.5 h-3.5" /> },
  { id: 'sync', label: 'Sync & Alerts', icon: <Bell className="w-3.5 h-3.5" /> },
  { id: 'ai', label: 'Hydro AI', icon: <Bot className="w-3.5 h-3.5" /> },
] as const;

function playRingChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [587.33, 739.99, 880.0, 1174.66];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + i * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.14 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.14);
      osc.stop(ctx.currentTime + i * 0.14 + 0.48);
    });
  } catch {
    // ignore audio context failures
  }
}

export function App() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [jumperOpen, setJumperOpen] = useState(false);
  const [pairOpen, setPairOpen] = useState(false);
  const [keepScreenOn, setKeepScreenOn] = useState(true);
  const [studyFocusMin, setStudyFocusMin] = useState<number | null>(null);
  const [toast, setToast] = useState<{ text: string; level: string } | null>(null);
  const [ringAlertOpen, setRingAlertOpen] = useState(false);
  const [pushedText, setPushedText] = useState<string | null>(null);
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);
  const [pendingAiQuery, setPendingAiQuery] = useState<{ id: number; text: string } | null>(null);
  const [nightDimmer, setNightDimmer] = useState(false);

  const deckRef = useRef<HTMLDivElement | null>(null);
  const scrollRafRef = useRef<number>(0);

  const showToast = useCallback((text: string, level = 'info') => {
    setToast({ text, level });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(id);
  }, [toast]);

  const jumpToPanel = useCallback((idx: number) => {
    const el = deckRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(PANELS.length - 1, idx));
    el.scrollTo({ left: clamped * el.clientWidth, behavior: 'smooth' });
    setActiveIndex(clamped);
    setJumperOpen(false);
  }, []);

  const jumpByPanelId = useCallback(
    (panelId: string) => {
      const idx = PANELS.findIndex((p) => p.id === panelId);
      if (idx >= 0) jumpToPanel(idx);
    },
    [jumpToPanel]
  );

  // Handle commands pushed from Windows Desktop Console -> Phone
  const handleMobileCommand = useCallback(
    (command: string, payload: Record<string, unknown>) => {
      if (command === 'ring') {
        playRingChime();
        try {
          navigator.vibrate?.([300, 150, 300, 150, 400]);
        } catch {
          // ignore
        }
        setRingAlertOpen(true);
      } else if (command === 'vibrate') {
        try {
          navigator.vibrate?.([220, 100, 220]);
        } catch {
          // ignore
        }
        showToast('Ping from Windows Host');
      } else if (command === 'toggle_awake') {
        setKeepScreenOn((v) => !v);
      } else if (command === 'switch_panel') {
        const pid = String(payload.panelId || 'clock');
        jumpByPanelId(pid);
      } else if (command === 'push_text') {
        const txt = String(payload.text || '');
        if (txt) {
          setPushedText(txt);
          try {
            void navigator.clipboard?.writeText(txt);
          } catch {
            // ignore
          }
        }
      }
    },
    [jumpByPanelId, showToast]
  );

  const {
    pairing,
    updatePairing,
    aiConfig,
    updateAiConfig,
    status,
    hostState,
    screenFrame,
    connect,
    sendCommand,
  } = useVelvetSocket(showToast, handleMobileCommand);

  // Voice wakeup ("Hey Hydro" / "Hi Hydro") -> switches straight to Hydro AI panel & asks Groq
  const handleWakeQuery = useCallback(
    (query: string) => {
      jumpByPanelId('ai');
      setPendingAiQuery({ id: Date.now(), text: query });
    },
    [jumpByPanelId]
  );

  const { voiceState, lastHeard, triggerManualListen } = useHydroVoice({
    enabled: aiConfig.enabled && Boolean(aiConfig.groqApiKey),
    wakeEnabled: aiConfig.voiceWakeup,
    groqApiKey: aiConfig.groqApiKey,
    wakeWords: aiConfig.wakeWords,
    wakeSensitivity: aiConfig.wakeSensitivity,
    isSpeaking: isAiSpeaking,
    onWakeQuery: handleWakeQuery,
    onToast: showToast,
  });

  useEffect(() => {
    let wakeSentinel: WakeLockSentinel | null = null;
    const syncWake = async () => {
      try {
        if (keepScreenOn) {
          await KeepAwake.keepAwake();
        } else {
          await KeepAwake.allowSleep();
        }
      } catch {
        try {
          if (keepScreenOn && 'wakeLock' in navigator) {
            wakeSentinel = await navigator.wakeLock.request('screen');
          }
        } catch {
          // ignore
        }
      }
    };
    void syncWake();
    return () => {
      if (wakeSentinel) {
        void wakeSentinel.release();
      }
    };
  }, [keepScreenOn]);

  // Periodically report Phone battery + current panel back to Windows Console
  useEffect(() => {
    if (status !== 'connected') return;
    const reportStatus = async () => {
      let batPct: number | null = null;
      let charging = false;
      try {
        const nav = navigator as Navigator & {
          getBattery?: () => Promise<{ level: number; charging: boolean }>;
        };
        if (nav.getBattery) {
          const b = await nav.getBattery();
          batPct = Math.round(b.level * 100);
          charging = b.charging;
        }
      } catch {
        // ignore
      }
      sendCommand('mobile.status', {
        batteryPercent: batPct,
        batteryCharging: charging,
        activePanel: PANELS[activeIndex]?.id || 'clock',
        keepAwake: keepScreenOn,
      });
    };
    void reportStatus();
    const id = window.setInterval(() => void reportStatus(), 15000);
    return () => window.clearInterval(id);
  }, [status, activeIndex, keepScreenOn, sendCommand]);

  const handleDeckScroll = useCallback(() => {
    if (scrollRafRef.current) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = 0;
      const el = deckRef.current;
      if (!el || el.clientWidth === 0) return;
      const idx = Math.round(el.scrollLeft / el.clientWidth);
      setActiveIndex((prev) => (prev !== idx ? idx : prev));
    });
  }, []);

  // Stable memoized handlers
  const handleToggleMic = useCallback(() => sendCommand('panic.toggle_mic'), [sendCommand]);
  const handleToggleCamera = useCallback(() => sendCommand('panic.toggle_camera'), [sendCommand]);
  const handleToggleDeafen = useCallback(() => sendCommand('panic.toggle_deafen'), [sendCommand]);
  const handleLaunch = useCallback((appId: string) => sendCommand('app.launch', { appId }), [sendCommand]);
  const handleActivatePreset = useCallback(
    (presetId: string) => {
      sendCommand('preset.activate', { presetId });
      if (presetId === 'study') {
        setStudyFocusMin(25);
        jumpToPanel(5);
      }
    },
    [sendCommand, jumpToPanel]
  );
  const handleMediaCommand = useCallback(
    (command: 'play_pause' | 'next' | 'prev' | 'seek', positionSec?: number) =>
      sendCommand('media.command', { command, positionSec }),
    [sendCommand]
  );
  const handleShortcutTrigger = useCallback(
    (sc: ShortcutItem) =>
      sendCommand('shortcut.trigger', {
        shortcutId: sc.id,
        kind: sc.kind,
        payload: sc.payload,
      }),
    [sendCommand]
  );
  const handleSaveCustomShortcut = useCallback(
    (data: { profileId: string; label: string; kind: string; payload: string }) =>
      sendCommand('shortcut.save_custom', data),
    [sendCommand]
  );
  const handleDeleteCustomShortcut = useCallback(
    (profileId: string, shortcutId: string) =>
      sendCommand('shortcut.delete_custom', { profileId, shortcutId }),
    [sendCommand]
  );
  const handleConsumeExternalStart = useCallback(() => setStudyFocusMin(null), []);
  const handleSetFocusAssist = useCallback(
    (enabled: boolean) => sendCommand('focus.set', { enabled }),
    [sendCommand]
  );
  const handleTimerComplete = useCallback(
    () => showToast('Focus block complete — great session!'),
    [showToast]
  );
  const handleSetMaster = useCallback(
    (volume?: number, muted?: boolean) => sendCommand('audio.set_master', { volume, muted }),
    [sendCommand]
  );
  const handleSetSession = useCallback(
    (sessionId: string, volume?: number, muted?: boolean) =>
      sendCommand('audio.set_session', { sessionId, volume, muted }),
    [sendCommand]
  );
  const handleSetOutput = useCallback(
    (deviceId: string) => sendCommand('audio.set_output', { deviceId }),
    [sendCommand]
  );
  const handleSetBrightness = useCallback(
    (level: number) => sendCommand('system.brightness', { level }),
    [sendCommand]
  );
  const handleNetScan = useCallback(() => sendCommand('net.scan'), [sendCommand]);
  const handleToggleWifi = useCallback(
    (enabled: boolean) => sendCommand('wifi.toggle', { enabled }),
    [sendCommand]
  );
  const handleConnectWifi = useCallback(
    (ssid: string) => sendCommand('wifi.connect', { ssid }),
    [sendCommand]
  );
  const handleToggleBt = useCallback(
    (enabled: boolean) => sendCommand('bt.toggle', { enabled }),
    [sendCommand]
  );
  const handleConnectBt = useCallback(
    (deviceId: string, connectFlag: boolean) =>
      sendCommand('bt.connect', { deviceId, connect: connectFlag }),
    [sendCommand]
  );
  const handleToggleCaffeine = useCallback(
    (enabled: boolean) => sendCommand('system.caffeine', { enabled }),
    [sendCommand]
  );
  const handlePower = useCallback(
    (mode: 'lock' | 'sleep' | 'restart') => sendCommand('system.power', { mode }),
    [sendCommand]
  );
  const handleProcessRefresh = useCallback(() => sendCommand('process.list'), [sendCommand]);
  const handleProcessKill = useCallback(
    (pid: number) => sendCommand('process.kill', { pid }),
    [sendCommand]
  );
  const handleMouseMove = useCallback(
    (dx: number, dy: number) => sendCommand('input.mouse_move', { dx, dy }),
    [sendCommand]
  );
  const handleMouseClick = useCallback(
    (button: 'left' | 'right' | 'middle', dbl?: boolean) =>
      sendCommand('input.mouse_click', { button, double: dbl }),
    [sendCommand]
  );
  const handleMouseScroll = useCallback(
    (dx: number, dy: number) => sendCommand('input.mouse_scroll', { dx, dy }),
    [sendCommand]
  );
  const handleKey = useCallback((key: string) => sendCommand('input.key', { key }), [sendCommand]);
  const handleScrub = useCallback(
    (delta: number) => sendCommand('input.scrub', { delta }),
    [sendCommand]
  );

  // Second Screen callbacks
  const handleScreenStart = useCallback(
    (opts: {
      monitorIndex: number;
      quality: 'eco' | 'balanced' | 'sharp';
      sourceType: 'monitor' | 'window';
      targetHwnd?: number;
    }) => sendCommand('screen.start', opts as unknown as Record<string, unknown>),
    [sendCommand]
  );
  const handleScreenStop = useCallback(() => sendCommand('screen.stop'), [sendCommand]);
  const handleScreenConfig = useCallback(
    (opts: {
      monitorIndex: number;
      quality: 'eco' | 'balanced' | 'sharp';
      sourceType: 'monitor' | 'window';
      targetHwnd?: number;
    }) => sendCommand('screen.config', opts as unknown as Record<string, unknown>),
    [sendCommand]
  );
  const handleScreenTouch = useCallback(
    (
      normX: number,
      normY: number,
      action: 'tap' | 'double_tap' | 'right_tap' | 'down' | 'move' | 'up',
      monitorIndex: number
    ) => sendCommand('screen.touch', { normX, normY, action, monitorIndex }),
    [sendCommand]
  );
  const handleScreenScroll = useCallback(
    (normX: number, normY: number, dy: number) =>
      sendCommand('screen.scroll', { normX, normY, dy }),
    [sendCommand]
  );
  const handleScreenKey = useCallback(
    (opts: { text?: string; hotkey?: string }) =>
      sendCommand('screen.key', opts as Record<string, unknown>),
    [sendCommand]
  );
  const handleRefreshWindows = useCallback(() => sendCommand('screen.windows'), [sendCommand]);
  const handleDisplayMode = useCallback(
    (mode: 'extend' | 'clone' | 'pc_only') => sendCommand('screen.display_mode', { mode }),
    [sendCommand]
  );

  // Clipboard, Notifications, Profiles & Auto-ADB callbacks
  const handleSendClipboard = useCallback(
    (text: string) => sendCommand('clipboard.set', { text }),
    [sendCommand]
  );
  const handleDismissNotification = useCallback(
    (id: string) => sendCommand('notifications.dismiss', { id }),
    [sendCommand]
  );
  const handleFocusNotification = useCallback(
    (app: string) => sendCommand('notifications.focus', { app }),
    [sendCommand]
  );
  const handleApplyProfile = useCallback(
    (profileId: string, useDimmer: boolean) => {
      sendCommand('profile.apply', { profileId });
      setNightDimmer(useDimmer);
    },
    [sendCommand]
  );
  const handleRunAdbReverse = useCallback(() => sendCommand('adb.reverse'), [sendCommand]);
  const handleConsumePendingAi = useCallback(() => setPendingAiQuery(null), []);

  const isConnected = status === 'connected';
  const currentPanel = PANELS[activeIndex] || PANELS[0];

  return (
    <div className="h-screen w-screen overflow-hidden text-obsidian flex flex-col select-none">
      {/* Compact Single-Line Top Bar */}
      <header className="shrink-0 px-3 py-1.5 flex items-center justify-between gap-2 border-b border-taupe/35 bg-paper/85">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-full merlot-silk text-paper flex items-center justify-center font-serif text-sm font-bold shrink-0">
            V
          </div>
          <div className="min-w-0 leading-tight hidden sm:block">
            <div className="font-serif text-sm font-semibold text-obsidian leading-none">
              VelvetDesk
            </div>
            <div className="mt-0.5 flex items-center gap-1 text-[10px] text-driftwood truncate">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isConnected
                    ? 'bg-emeraldSafe'
                    : status === 'connecting'
                    ? 'bg-bronze animate-pulse'
                    : 'bg-crimsonAlert'
                }`}
              />
              <span className="truncate max-w-[85px]">
                {isConnected ? hostState.hostName : status === 'connecting' ? 'Linking…' : 'Offline'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setJumperOpen((v) => !v)}
            className="ml-1 px-2.5 py-1 rounded-full sakura-tint border border-sakura/75 text-[11px] font-semibold text-obsidian inline-flex items-center gap-1.5 active:scale-95 transition-transform"
          >
            <span className="text-merlot">{currentPanel.icon}</span>
            <span className="font-mono text-[10px] text-merlot font-bold">
              {activeIndex + 1}/{PANELS.length}
            </span>
            <span>{currentPanel.label}</span>
            <ChevronDown className="w-3 h-3 text-driftwood" />
          </button>
        </div>

        <MeetingPanicBar
          compact
          panic={hostState.panic}
          onToggleMic={handleToggleMic}
          onToggleCamera={handleToggleCamera}
          onToggleDeafen={handleToggleDeafen}
        />

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Quick Hydro AI Wakeup / Mic Shortcut */}
          {aiConfig.enabled && (
            <button
              type="button"
              onClick={() => {
                jumpByPanelId('ai');
                triggerManualListen();
              }}
              title="Ask Hydro AI"
              className={`px-2 py-1 rounded-full border text-[10px] font-semibold inline-flex items-center gap-1 ${
                voiceState === 'listening_query' || voiceState === 'transcribing' || voiceState === 'speaking'
                  ? 'merlot-silk text-paper border-merlot animate-pulse'
                  : 'sakura-tint border-sakura text-merlot'
              }`}
            >
              <Mic className="w-3 h-3" />
              <span className="hidden md:inline">Hydro</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setNightDimmer((d) => !d)}
            title="Battery-Safe AMOLED Dimmer"
            className={`px-2 py-1 rounded-full border text-[10px] font-semibold inline-flex items-center gap-1 ${
              nightDimmer
                ? 'bg-obsidian border-taupe text-paper'
                : 'bg-paper border-taupe/50 text-driftwood'
            }`}
          >
            <Moon className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={() => setKeepScreenOn((v) => !v)}
            title="Keep Screen On"
            className={`px-2 py-1 rounded-full border text-[10px] font-semibold inline-flex items-center gap-1 ${
              keepScreenOn
                ? 'bg-champagne border-taupe/50 text-obsidian'
                : 'bg-paper border-taupe/50 text-driftwood'
            }`}
          >
            {keepScreenOn ? (
              <Sun className="w-3 h-3 text-bronze" />
            ) : (
              <Clock3 className="w-3 h-3" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setPairOpen(true)}
            className="px-2.5 py-1 rounded-full merlot-silk text-paper text-[10px] font-semibold inline-flex items-center gap-1 active:scale-95 transition-transform"
          >
            {pairing.mode === 'usb' ? (
              <Usb className="w-3 h-3" />
            ) : isConnected ? (
              <Wifi className="w-3 h-3" />
            ) : (
              <WifiOff className="w-3 h-3" />
            )}
            <QrCode className="w-3 h-3" />
            <span>{isConnected ? 'Paired' : 'Pair'}</span>
          </button>
        </div>
      </header>

      {/* Native Horizontal Scroll-Snap Panels */}
      <div
        ref={deckRef}
        onScroll={handleDeckScroll}
        className="snap-deck flex-1 min-h-0 w-full"
      >
        <section className="snap-panel p-3">
          <AmbientClock
            hostName={hostState.hostName}
            isConnected={isConnected}
            activeAppName={hostState.context.appName}
          />
        </section>

        <section className="snap-panel p-3 flex flex-col gap-3">
          <QuickLauncher apps={hostState.launcherApps} onLaunch={handleLaunch} />
          <WorkspacePresets presets={hostState.presets} onActivate={handleActivatePreset} />
        </section>

        <section className="snap-panel p-3">
          <MediaPlayerCard media={hostState.media} onCommand={handleMediaCommand} />
        </section>

        <section className="snap-panel p-3">
          <DynamicShortcuts
            context={hostState.context}
            onTrigger={handleShortcutTrigger}
            onSaveCustom={handleSaveCustomShortcut}
            onDeleteCustom={handleDeleteCustomShortcut}
          />
        </section>

        <section className="snap-panel p-3">
          <TelemetryPanel telemetry={hostState.telemetry} />
        </section>

        <section className="snap-panel p-3">
          <HourglassTimer
            externalStartMinutes={studyFocusMin}
            onConsumeExternalStart={handleConsumeExternalStart}
            focusAssist={hostState.system.focusAssist}
            onSetFocusAssist={handleSetFocusAssist}
            onTimerComplete={handleTimerComplete}
          />
        </section>

        <section className="snap-panel p-3">
          <AudioMixerPanel
            audio={hostState.audio}
            onSetMaster={handleSetMaster}
            onSetSession={handleSetSession}
            onSetOutput={handleSetOutput}
          />
        </section>

        <section className="snap-panel p-3 grid grid-cols-12 gap-3 items-stretch">
          <div className="col-span-5 flex flex-col justify-center">
            <SystemControlsPanel
              brightness={hostState.system.brightness}
              onSetBrightness={handleSetBrightness}
            />
          </div>
          <div className="col-span-7 min-h-0 flex flex-col">
            <NetworkPanel
              networks={hostState.networks}
              onScan={handleNetScan}
              onToggleWifi={handleToggleWifi}
              onConnectWifi={handleConnectWifi}
              onToggleBluetooth={handleToggleBt}
              onConnectBluetooth={handleConnectBt}
            />
          </div>
        </section>

        <section className="snap-panel p-3 grid grid-cols-12 gap-3 items-stretch">
          <div className="col-span-5">
            <PowerControlsCard
              caffeine={hostState.system.caffeine}
              onToggleCaffeine={handleToggleCaffeine}
              onPower={handlePower}
            />
          </div>
          <div className="col-span-7 min-h-0">
            <TaskManagerPanel
              processes={hostState.system.processes}
              onRefresh={handleProcessRefresh}
              onKill={handleProcessKill}
            />
          </div>
        </section>

        <section className="snap-panel p-3">
          <RemoteInputPanel
            onMouseMove={handleMouseMove}
            onMouseClick={handleMouseClick}
            onMouseScroll={handleMouseScroll}
            onKey={handleKey}
            onScrub={handleScrub}
          />
        </section>

        <section className="snap-panel p-3">
          <SecondScreenPanel
            isActivePanel={activeIndex === 10}
            monitors={hostState.monitors}
            windowTargets={hostState.windowTargets}
            frame={screenFrame}
            onStart={handleScreenStart}
            onStop={handleScreenStop}
            onConfig={handleScreenConfig}
            onTouch={handleScreenTouch}
            onScroll={handleScreenScroll}
            onSendKey={handleScreenKey}
            onRefreshWindows={handleRefreshWindows}
            onDisplayMode={handleDisplayMode}
          />
        </section>

        <section className="snap-panel p-3">
          <SyncAndAlertsPanel
            clipboard={hostState.clipboard}
            notifications={hostState.notifications}
            audioProfiles={hostState.audioProfiles}
            adb={hostState.adb}
            nightDimmer={nightDimmer}
            onSendClipboard={handleSendClipboard}
            onDismissNotification={handleDismissNotification}
            onFocusNotification={handleFocusNotification}
            onApplyProfile={handleApplyProfile}
            onToggleNightDimmer={setNightDimmer}
            onRunAdbReverse={handleRunAdbReverse}
          />
        </section>

        <section className="snap-panel p-3">
          <HydroAiPanel
            aiConfig={aiConfig}
            hostState={hostState}
            voiceState={voiceState}
            lastHeard={lastHeard}
            pendingQuery={pendingAiQuery}
            onConsumePendingQuery={handleConsumePendingAi}
            onUpdateAiConfig={updateAiConfig}
            onTriggerVoice={triggerManualListen}
            onSendCommand={sendCommand}
            onJumpPanel={jumpByPanelId}
            onSpeakingChange={setIsAiSpeaking}
            onToggleNightDimmer={setNightDimmer}
          />
        </section>
      </div>

      {/* Quick Panel Jumper Overlay */}
      {jumperOpen && (
        <div
          onClick={() => setJumperOpen(false)}
          className="fixed inset-0 z-40 bg-obsidian/30 flex items-start justify-center pt-12 px-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="ivory-card rounded-3xl p-4 w-full max-w-3xl shadow-editorial"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs uppercase tracking-[0.2em] text-driftwood font-semibold">
                Jump to Panel
              </span>
              <button
                type="button"
                onClick={() => setJumperOpen(false)}
                className="w-7 h-7 rounded-full bg-champagne flex items-center justify-center text-obsidian"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-6 gap-2">
              {PANELS.map((p, idx) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => jumpToPanel(idx)}
                  className={`p-2.5 rounded-2xl border text-left flex flex-col gap-1 transition-colors ${
                    idx === activeIndex
                      ? 'merlot-silk text-paper border-merlot'
                      : 'bg-champagne/60 text-obsidian border-taupe/45'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    {p.icon}
                    <span className="text-[10px] font-mono opacity-75">{idx + 1}</span>
                  </div>
                  <span className="text-xs font-semibold truncate">{p.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Windows -> Mobile Ring Alert Overlay */}
      {ringAlertOpen && (
        <div className="fixed inset-0 z-50 bg-obsidian/65 flex items-center justify-center p-4">
          <div className="ivory-card rounded-3xl p-6 max-w-sm w-full text-center space-y-3 border-2 border-bronze">
            <div className="font-serif text-2xl font-bold text-merlot">Find My Phone</div>
            <p className="text-xs text-driftwood">
              Triggered from your VelvetDesk Windows Host.
            </p>
            <button
              type="button"
              onClick={() => setRingAlertOpen(false)}
              className="w-full py-2.5 rounded-xl merlot-silk text-paper font-semibold text-sm"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Windows -> Mobile Pushed Text / Link Banner */}
      {pushedText && (
        <div className="fixed top-12 left-1/2 -translate-x-1/2 z-50 ivory-card rounded-2xl px-4 py-2.5 shadow-editorial border border-bronze flex items-center gap-3 max-w-lg">
          <span className="text-xs font-medium text-obsidian truncate max-w-[260px]">
            {pushedText}
          </span>
          {/^https?:\/\//i.test(pushedText) && (
            <a
              href={pushedText}
              target="_blank"
              rel="noreferrer"
              className="px-2.5 py-1 rounded-lg merlot-silk text-paper text-[11px] font-semibold inline-flex items-center gap-1"
            >
              <ExternalLink className="w-3 h-3" /> Open
            </a>
          )}
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(pushedText);
              showToast('Copied to phone clipboard');
            }}
            className="px-2 py-1 rounded-lg bg-champagne text-obsidian text-[11px] font-semibold inline-flex items-center gap-1"
          >
            <Copy className="w-3 h-3" /> Copy
          </button>
          <button
            type="button"
            onClick={() => setPushedText(null)}
            className="p-1 text-driftwood"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {toast && (
        <div
          className={`fixed bottom-3 left-1/2 -translate-x-1/2 z-50 px-4 py-1.5 rounded-full text-xs font-semibold shadow-editorial border ${
            toast.level === 'error'
              ? 'bg-crimsonAlert text-paper border-crimsonAlert'
              : 'bg-obsidian text-paper border-taupe/40'
          }`}
        >
          {toast.text}
        </div>
      )}

      <PairingModal
        open={pairOpen}
        pairing={pairing}
        onClose={() => setPairOpen(false)}
        onSaveAndConnect={(cfg) => {
          updatePairing(cfg);
          connect(cfg);
        }}
      />

      {/* AMOLED Battery-Safe Desk Dimmer Overlay (non-blocking) */}
      {nightDimmer && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-30 bg-black/55 pointer-events-none transition-opacity duration-300"
        />
      )}
    </div>
  );
}

export default App;
