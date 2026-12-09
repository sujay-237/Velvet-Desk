import { useCallback, useEffect, useRef, useState } from 'react';
import { AiConfig, HostState, PairingConfig, ScreenFrameData } from '../types/protocol';

const STORAGE_KEY = 'velvetdesk_pairing_v1';
const AI_STORAGE_KEY = 'velvetdesk_ai_v1';

const DEFAULT_PAIRING: PairingConfig = {
  ip: '192.168.1.100',
  port: 8765,
  pin: '',
  mode: 'wifi',
};

export const DEFAULT_AI_CONFIG: AiConfig = {
  enabled: false,
  groqApiKey: '',
  model: 'openai/gpt-oss-120b',
  voiceWakeup: true,
  readAloud: true,
  wakeWords: 'hey hydro, hi hydro, hydro',
  wakeSensitivity: 'balanced',
};

const INITIAL_STATE: HostState = {
  hostName: 'Windows Host',
  telemetry: {
    cpuPercent: 0,
    cpuTempC: null,
    gpuTempC: null,
    ramUsedGb: 0,
    ramTotalGb: 16,
    ramPercent: 0,
    netUpKbps: 0,
    netDownKbps: 0,
    batteryPercent: 100,
    batteryCharging: false,
    batteryPlugged: true,
    batteryHealth: 'Standby',
    timestamp: 0,
  },
  media: {
    available: false,
    appId: 'YouTube Music',
    title: 'Nothing Playing',
    artist: 'Pair Windows Host to sync YT Music',
    album: '',
    isPlaying: false,
    positionSec: 0,
    durationSec: 0,
    albumArtBase64: null,
    trackKey: '',
  },
  audio: {
    masterVolume: 65,
    masterMuted: false,
    micMuted: false,
    micVolume: 100,
    activeOutputId: '',
    outputs: [],
    sessions: [],
  },
  panic: {
    micMuted: false,
    cameraMuted: false,
    deafened: false,
  },
  context: {
    profileId: 'chrome',
    appName: 'Google Chrome',
    processName: 'chrome.exe',
    windowTitle: 'Waiting for host connection',
    shortcuts: [
      { id: 'youtube', label: 'YouTube', icon: 'youtube', kind: 'browser_url', payload: 'https://youtube.com' },
      { id: 'chess', label: 'Chess.com', icon: 'crown', kind: 'browser_url', payload: 'https://chess.com' },
      { id: 'gemini', label: 'Gemini', icon: 'sparkles', kind: 'browser_url', payload: 'https://gemini.google.com' },
      { id: 'chatgpt', label: 'ChatGPT', icon: 'message-square', kind: 'browser_url', payload: 'https://chatgpt.com' },
      { id: 'kimi', label: 'Kimi.ai', icon: 'compass', kind: 'browser_url', payload: 'https://kimi.ai' },
      { id: 'incognito', label: 'Incognito Window', icon: 'eye-off', kind: 'chrome_incognito', payload: 'ctrl+shift+n' },
    ],
  },
  system: {
    brightness: 72,
    caffeine: false,
    focusAssist: false,
    wifiEnabled: true,
    wifiSsid: '',
    bluetoothEnabled: true,
    processes: [],
  },
  networks: {
    wifiEnabled: true,
    wifiSsid: '',
    wifiList: [],
    bluetoothEnabled: true,
    bluetoothDevices: [],
  },
  launcherApps: [
    { id: 'chrome', label: 'Chrome' },
    { id: 'terminal', label: 'Terminal' },
    { id: 'antigravity', label: 'Antigravity' },
    { id: 'whatsapp', label: 'WhatsApp' },
    { id: 'brave', label: 'Brave' },
    { id: 'gemini', label: 'Gemini' },
    { id: 'kimi', label: 'Kimi' },
  ],
  presets: [
    { id: 'coding', label: 'Coding Mode', description: 'Opens Antigravity, Windows Terminal & YouTube Music' },
    { id: 'study', label: 'Study Mode', description: 'Enables Do Not Disturb & starts 25m Hourglass focus' },
    { id: 'meeting', label: 'Meeting Mode', description: 'Opens Chrome, sets 70% volume & unmutes mic' },
  ],
  monitors: [{ index: 1, label: 'Display 1 (1920×1080)', width: 1920, height: 1080 }],
  windowTargets: [],
  audioProfiles: [],
  clipboard: { text: '', updatedAt: 0, source: 'windows' },
  notifications: [],
  adb: { available: false, connected: false, reversed: false, devices: [] },
};

export function parsePairUri(raw: string): Partial<PairingConfig> | null {
  try {
    const trimmed = raw.trim();
    if (trimmed.startsWith('velvetdesk://')) {
      const url = new URL(trimmed.replace('velvetdesk://', 'https://velvetdesk.local/'));
      const ip = url.searchParams.get('ip') || undefined;
      const port = url.searchParams.get('port') ? Number(url.searchParams.get('port')) : undefined;
      const pin = url.searchParams.get('pin') || undefined;
      if (ip || pin) {
        return { ip, port, pin, mode: 'wifi' };
      }
    }
    const parsed = JSON.parse(trimmed);
    if (parsed && (parsed.ip || parsed.pin)) {
      return {
        ip: parsed.ip,
        port: Number(parsed.port || 8765),
        pin: String(parsed.pin || ''),
        mode: 'wifi',
      };
    }
  } catch {
    return null;
  }
  return null;
}

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'auth_error';

export function useVelvetSocket(
  onToast?: (msg: string, level?: string) => void,
  onMobileCommand?: (command: string, payload: Record<string, unknown>) => void
) {
  const [pairing, setPairing] = useState<PairingConfig>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? { ...DEFAULT_PAIRING, ...JSON.parse(saved) } : DEFAULT_PAIRING;
    } catch {
      return DEFAULT_PAIRING;
    }
  });

  const [aiConfig, setAiConfig] = useState<AiConfig>(() => {
    try {
      const saved = localStorage.getItem(AI_STORAGE_KEY);
      if (saved) {
        const parsed = { ...DEFAULT_AI_CONFIG, ...JSON.parse(saved) };
        if (parsed.model === 'llama-3.3-70b-versatile') {
          parsed.model = 'openai/gpt-oss-120b';
        }
        return parsed;
      }
      return DEFAULT_AI_CONFIG;
    } catch {
      return DEFAULT_AI_CONFIG;
    }
  });

  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const [hostState, setHostState] = useState<HostState>(INITIAL_STATE);
  const [screenFrame, setScreenFrame] = useState<ScreenFrameData | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const retryDelayRef = useRef<number>(3000);
  const pairingRef = useRef(pairing);
  pairingRef.current = pairing;
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;
  const onMobileCmdRef = useRef(onMobileCommand);
  onMobileCmdRef.current = onMobileCommand;

  const updatePairing = useCallback((next: PairingConfig) => {
    retryDelayRef.current = 3000;
    setPairing(next);
    pairingRef.current = next;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  const persistAiLocal = useCallback((next: AiConfig) => {
    setAiConfig(next);
    try {
      localStorage.setItem(AI_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  const connect = useCallback(
    (override?: PairingConfig) => {
      const cfg = override || pairingRef.current;
      if (!cfg.pin) {
        setStatus('disconnected');
        return;
      }

      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }

      if (wsRef.current) {
        try {
          wsRef.current.onclose = null;
          wsRef.current.close();
        } catch {
          // ignore
        }
      }

      const host = cfg.mode === 'usb' ? '127.0.0.1' : cfg.ip.trim();
      if (!host) return;

      const url = `ws://${host}:${cfg.port}/ws?token=${encodeURIComponent(cfg.pin)}`;
      setStatus('connecting');

      try {
        const ws = new WebSocket(url);
        wsRef.current = ws;

        ws.onopen = () => {
          retryDelayRef.current = 3000;
          setStatus('connected');
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === 'hello' && msg.state) {
              if (msg.state.ai) {
                persistAiLocal({ ...DEFAULT_AI_CONFIG, ...msg.state.ai });
              }
              setHostState((prev) => ({
                ...prev,
                hostName: msg.hostName || prev.hostName,
                ...msg.state,
                networks: msg.state.networks || prev.networks,
                monitors: msg.state.monitors || prev.monitors,
              }));
            } else if (msg.type === 'telemetry') {
              setHostState((prev) => ({ ...prev, telemetry: msg.data }));
            } else if (msg.type === 'media') {
              setHostState((prev) => {
                const p = prev.media;
                const n = msg.data;
                if (
                  p.trackKey === n.trackKey &&
                  p.isPlaying === n.isPlaying &&
                  p.positionSec === n.positionSec &&
                  p.durationSec === n.durationSec &&
                  p.available === n.available
                ) {
                  return prev;
                }
                return { ...prev, media: n };
              });
            } else if (msg.type === 'audio') {
              setHostState((prev) =>
                JSON.stringify(prev.audio) === JSON.stringify(msg.data)
                  ? prev
                  : { ...prev, audio: msg.data }
              );
            } else if (msg.type === 'panic') {
              setHostState((prev) =>
                prev.panic.micMuted === msg.data.micMuted &&
                prev.panic.cameraMuted === msg.data.cameraMuted &&
                prev.panic.deafened === msg.data.deafened
                  ? prev
                  : { ...prev, panic: msg.data }
              );
            } else if (msg.type === 'context') {
              setHostState((prev) =>
                prev.context.profileId === msg.data.profileId &&
                prev.context.windowTitle === msg.data.windowTitle
                  ? prev
                  : { ...prev, context: msg.data }
              );
            } else if (msg.type === 'system') {
              setHostState((prev) => {
                const nextSys = {
                  ...msg.data,
                  processes:
                    msg.data.processes && msg.data.processes.length > 0
                      ? msg.data.processes
                      : prev.system.processes,
                };
                return JSON.stringify(prev.system) === JSON.stringify(nextSys)
                  ? prev
                  : { ...prev, system: nextSys };
              });
            } else if (msg.type === 'networks') {
              setHostState((prev) => {
                const d = msg.data;
                if (d.radioOnly) {
                  return {
                    ...prev,
                    networks: {
                      wifiEnabled: d.wifiEnabled,
                      wifiSsid: d.wifiSsid,
                      wifiList: d.wifiEnabled ? prev.networks.wifiList : [],
                      bluetoothEnabled: d.bluetoothEnabled,
                      bluetoothDevices: d.bluetoothEnabled ? prev.networks.bluetoothDevices : [],
                    },
                  };
                }
                return { ...prev, networks: d };
              });
            } else if (msg.type === 'monitors') {
              setHostState((prev) => ({ ...prev, monitors: msg.data }));
            } else if (msg.type === 'window_targets') {
              setHostState((prev) => ({ ...prev, windowTargets: msg.data }));
            } else if (msg.type === 'clipboard') {
              setHostState((prev) => ({ ...prev, clipboard: msg.data }));
            } else if (msg.type === 'notifications') {
              setHostState((prev) => ({ ...prev, notifications: msg.data }));
            } else if (msg.type === 'adb_status') {
              setHostState((prev) => ({ ...prev, adb: msg.data }));
            } else if (msg.type === 'screen_frame') {
              setScreenFrame(msg.data);
            } else if (msg.type === 'ai_config' && msg.data) {
              persistAiLocal({ ...DEFAULT_AI_CONFIG, ...msg.data });
            } else if (msg.type === 'mobile_cmd') {
              onMobileCmdRef.current?.(msg.command, msg.payload || {});
            } else if (msg.type === 'toast') {
              onToastRef.current?.(msg.message, msg.level);
            }
          } catch {
            // ignore
          }
        };

        ws.onclose = (ev) => {
          if (ev.code === 4001) {
            setStatus('auth_error');
            onToastRef.current?.('Invalid Pairing PIN — check Windows Host QR popup', 'error');
            return;
          }
          setStatus('disconnected');
          const delay = retryDelayRef.current;
          retryDelayRef.current = Math.min(20000, Math.round(delay * 1.6));
          reconnectTimerRef.current = window.setTimeout(() => {
            connect();
          }, delay);
        };

        ws.onerror = () => {};
      } catch {
        setStatus('disconnected');
      }
    },
    [persistAiLocal]
  );

  useEffect(() => {
    if (pairing.pin) {
      connect(pairing);
    }
    return () => {
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sendCommand = useCallback((action: string, payload: Record<string, unknown> = {}) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    ws.send(JSON.stringify({ action, payload }));
    return true;
  }, []);

  const updateAiConfig = useCallback(
    (patch: Partial<AiConfig>) => {
      setAiConfig((prev) => {
        const next = { ...prev, ...patch };
        try {
          localStorage.setItem(AI_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        sendCommand('ai.update', next as unknown as Record<string, unknown>);
        return next;
      });
    },
    [sendCommand]
  );

  return {
    pairing,
    updatePairing,
    aiConfig,
    updateAiConfig,
    status,
    hostState,
    screenFrame,
    connect,
    sendCommand,
  };
}
