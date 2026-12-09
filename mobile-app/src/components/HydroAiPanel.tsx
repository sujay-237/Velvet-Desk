import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  KeyRound,
  Mic,
  MicOff,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AiConfig, HostState } from '../types/protocol';
import { VoiceState } from '../hooks/useHydroVoice';
import { HydroVoicePlugin, isNativeAndroid } from '../plugins/hydroVoice';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  actions?: string[];
}

const PREFERRED_MODELS = [
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'qwen/qwen3.8-27b',
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
];

async function discoverGroqModels(apiKey: string): Promise<string[]> {
  try {
    const resp = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!resp.ok) return [];
    const data = await resp.json();
    const allIds: string[] = (data.data || []).map((m: { id: string }) => String(m.id));
    // Exclude audio-only STT/TTS & prompt-guard safety classifiers
    const chatIds = allIds.filter(
      (id) =>
        !id.includes('whisper') &&
        !id.includes('orpheus') &&
        !id.includes('prompt-guard') &&
        !id.includes('safeguard')
    );
    return chatIds.sort((a, b) => {
      const ia = PREFERRED_MODELS.indexOf(a);
      const ib = PREFERRED_MODELS.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
  } catch {
    return [];
  }
}

interface HydroAiPanelProps {
  aiConfig: AiConfig;
  hostState: HostState;
  voiceState: VoiceState;
  lastHeard: string;
  pendingQuery: { id: number; text: string } | null;
  onConsumePendingQuery: () => void;
  onUpdateAiConfig: (patch: Partial<AiConfig>) => void;
  onTriggerVoice: () => void;
  onSendCommand: (action: string, payload?: Record<string, unknown>) => boolean;
  onJumpPanel: (panelId: string) => void;
  onSpeakingChange: (speaking: boolean) => void;
  onToggleNightDimmer?: (enabled: boolean) => void;
}

const GROQ_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'media_control',
      description: 'Control YouTube Music / Windows media playback.',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', enum: ['play_pause', 'next', 'prev', 'seek'] },
          positionSec: { type: 'number' },
        },
        required: ['command'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_volume',
      description: 'Set Windows master volume or a specific app volume (Chrome, Brave, WhatsApp, etc.), or mute/unmute.',
      parameters: {
        type: 'object',
        properties: {
          target: { type: 'string', enum: ['master', 'app'] },
          appName: { type: 'string' },
          volume: { type: 'number' },
          muted: { type: 'boolean' },
        },
        required: ['target'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'switch_audio_output',
      description: 'Switch Windows playback audio device (speakers, headphones, bluetooth earbuds).',
      parameters: {
        type: 'object',
        properties: { deviceName: { type: 'string' } },
        required: ['deviceName'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'meeting_panic',
      description: 'Toggle or set microphone mute, camera off/on, or instant deafen.',
      parameters: {
        type: 'object',
        properties: {
          control: { type: 'string', enum: ['mic', 'camera', 'deafen'] },
          muted: { type: 'boolean' },
        },
        required: ['control'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'launch_app',
      description: 'Open or focus an app on Windows.',
      parameters: {
        type: 'object',
        properties: {
          appId: {
            type: 'string',
            enum: ['chrome', 'terminal', 'antigravity', 'whatsapp', 'brave', 'gemini', 'kimi'],
          },
        },
        required: ['appId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'activate_preset',
      description: 'Activate a VelvetDesk workspace preset.',
      parameters: {
        type: 'object',
        properties: {
          presetId: { type: 'string', enum: ['coding', 'study', 'meeting'] },
        },
        required: ['presetId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_brightness',
      description: 'Set laptop screen brightness from 0 to 100.',
      parameters: {
        type: 'object',
        properties: { level: { type: 'number' } },
        required: ['level'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'toggle_wifi',
      description: 'Turn laptop Wi-Fi ON or OFF.',
      parameters: {
        type: 'object',
        properties: { enabled: { type: 'boolean' } },
        required: ['enabled'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'toggle_bluetooth',
      description: 'Turn laptop Bluetooth ON or OFF.',
      parameters: {
        type: 'object',
        properties: { enabled: { type: 'boolean' } },
        required: ['enabled'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_caffeine',
      description: 'Keep Windows laptop awake (Caffeine mode ON or OFF).',
      parameters: {
        type: 'object',
        properties: { enabled: { type: 'boolean' } },
        required: ['enabled'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_focus_assist',
      description: 'Enable or disable Windows Do Not Disturb / Focus Assist.',
      parameters: {
        type: 'object',
        properties: { enabled: { type: 'boolean' } },
        required: ['enabled'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'start_hourglass',
      description: 'Start the VelvetDesk Hourglass focus timer for a number of minutes.',
      parameters: {
        type: 'object',
        properties: { minutes: { type: 'number' } },
        required: ['minutes'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'power_action',
      description: 'Lock or sleep the Windows laptop.',
      parameters: {
        type: 'object',
        properties: { mode: { type: 'string', enum: ['lock', 'sleep'] } },
        required: ['mode'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'kill_process',
      description: 'Terminate a running Windows process by name or PID.',
      parameters: {
        type: 'object',
        properties: { target: { type: 'string' } },
        required: ['target'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'trigger_shortcut',
      description: 'Open a website URL or trigger a context shortcut (YouTube, Chess.com, Gemini, ChatGPT, Kimi, Incognito).',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string' } },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'open_panel',
      description: 'Switch the VelvetDesk mobile screen to a specific panel.',
      parameters: {
        type: 'object',
        properties: {
          panelId: {
            type: 'string',
            enum: [
              'clock',
              'launcher',
              'music',
              'shortcuts',
              'telemetry',
              'hourglass',
              'audio',
              'wireless',
              'power',
              'trackpad',
              'screen',
              'sync',
              'ai',
            ],
          },
        },
        required: ['panelId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'send_clipboard',
      description: 'Copy or push text to the Windows laptop clipboard.',
      parameters: {
        type: 'object',
        properties: { text: { type: 'string' } },
        required: ['text'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'apply_audio_profile',
      description: 'Apply a sound & brightness profile (focus, gaming, calls, night).',
      parameters: {
        type: 'object',
        properties: {
          profileId: { type: 'string', enum: ['focus', 'gaming', 'calls', 'night'] },
        },
        required: ['profileId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_night_dimmer',
      description: 'Enable or disable the AMOLED battery-safe Night Dimmer overlay on the phone dock.',
      parameters: {
        type: 'object',
        properties: { enabled: { type: 'boolean' } },
        required: ['enabled'],
      },
    },
  },
];

export const HydroAiPanel: React.FC<HydroAiPanelProps> = React.memo(
  ({
    aiConfig,
    hostState,
    voiceState,
    lastHeard,
    pendingQuery,
    onConsumePendingQuery,
    onUpdateAiConfig,
    onTriggerVoice,
    onSendCommand,
    onJumpPanel,
    onSpeakingChange,
    onToggleNightDimmer,
  }) => {
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [keyDraft, setKeyDraft] = useState(aiConfig.groqApiKey);
    const [modelDraft, setModelDraft] = useState(aiConfig.model || 'openai/gpt-oss-120b');
    const [wakeWordsDraft, setWakeWordsDraft] = useState(
      aiConfig.wakeWords || 'hey hydro, hi hydro, hydro'
    );
    const [availableModels, setAvailableModels] = useState<string[]>([
      'openai/gpt-oss-120b',
      'openai/gpt-oss-20b',
      'qwen/qwen3.8-27b',
    ]);
    const [turns, setTurns] = useState<ChatTurn[]>([
      {
        id: 'welcome',
        role: 'assistant',
        text: 'Hi, I am Hydro. Say "Hey Hydro" or ask me to control your laptop or answer anything.',
      },
    ]);

    const hostStateRef = useRef(hostState);
    hostStateRef.current = hostState;
    const chatBottomRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
      setKeyDraft(aiConfig.groqApiKey);
      setModelDraft(aiConfig.model || 'openai/gpt-oss-120b');
      setWakeWordsDraft(aiConfig.wakeWords || 'hey hydro, hi hydro, hydro');
    }, [aiConfig.groqApiKey, aiConfig.model, aiConfig.wakeWords]);

    useEffect(() => {
      chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [turns, loading]);

    const stopSpeech = useCallback(() => {
      if (isNativeAndroid()) {
        void HydroVoicePlugin.stopSpeaking().catch(() => {});
      }
      try {
        window.speechSynthesis?.cancel();
      } catch {
        // ignore
      }
      onSpeakingChange(false);
    }, [onSpeakingChange]);

    useEffect(() => {
      if (!isNativeAndroid()) return;
      let h1: { remove: () => Promise<void> } | null = null;
      let h2: { remove: () => Promise<void> } | null = null;
      void HydroVoicePlugin.addListener('ttsStart', () => onSpeakingChange(true)).then((h) => {
        h1 = h;
      });
      void HydroVoicePlugin.addListener('ttsDone', () => onSpeakingChange(false)).then((h) => {
        h2 = h;
      });
      return () => {
        void h1?.remove();
        void h2?.remove();
      };
    }, [onSpeakingChange]);

    const speakText = useCallback(
      (text: string) => {
        if (!aiConfig.readAloud || !text.trim()) return;
        if (isNativeAndroid()) {
          void HydroVoicePlugin.speak({ text }).then((res) => {
            if (!res.spoken && typeof window !== 'undefined' && window.speechSynthesis) {
              try {
                window.speechSynthesis.cancel();
                const utter = new SpeechSynthesisUtterance(text);
                utter.rate = 1.03;
                utter.onstart = () => onSpeakingChange(true);
                utter.onend = () => onSpeakingChange(false);
                utter.onerror = () => onSpeakingChange(false);
                window.speechSynthesis.speak(utter);
              } catch {
                onSpeakingChange(false);
              }
            }
          });
          return;
        }

        if (typeof window === 'undefined' || !window.speechSynthesis) {
          return;
        }
        try {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(text);
          utter.rate = 1.03;
          utter.pitch = 1.0;
          utter.onstart = () => onSpeakingChange(true);
          utter.onend = () => onSpeakingChange(false);
          utter.onerror = () => onSpeakingChange(false);
          window.speechSynthesis.speak(utter);
        } catch {
          onSpeakingChange(false);
        }
      },
      [aiConfig.readAloud, onSpeakingChange]
    );

    const executeToolCall = useCallback(
      (name: string, args: Record<string, unknown>): { summary: string; badge: string } => {
        const hs = hostStateRef.current;
        switch (name) {
          case 'media_control': {
            const cmd = String(args.command || 'play_pause');
            onSendCommand('media.command', { command: cmd, positionSec: args.positionSec });
            return { summary: `Executed media ${cmd}`, badge: `Media: ${cmd}` };
          }
          case 'set_volume': {
            if (args.target === 'app' && args.appName) {
              const q = String(args.appName).toLowerCase();
              const match = hs.audio.sessions.find(
                (s) => s.name.toLowerCase().includes(q) || s.process.toLowerCase().includes(q)
              );
              if (match) {
                onSendCommand('audio.set_session', {
                  sessionId: match.id,
                  volume: args.volume,
                  muted: args.muted,
                });
                return {
                  summary: `Updated ${match.name} audio`,
                  badge: `${match.name}: ${args.volume ?? (args.muted ? 'Muted' : 'Updated')}`,
                };
              }
            }
            onSendCommand('audio.set_master', { volume: args.volume, muted: args.muted });
            return {
              summary: `Set master volume`,
              badge: `Volume: ${args.volume !== undefined ? `${args.volume}%` : args.muted ? 'Muted' : 'Unmuted'}`,
            };
          }
          case 'switch_audio_output': {
            const q = String(args.deviceName || '').toLowerCase();
            const dev = hs.audio.outputs.find((d) => d.name.toLowerCase().includes(q));
            if (dev) {
              onSendCommand('audio.set_output', { deviceId: dev.id });
              return { summary: `Switched audio to ${dev.name}`, badge: `Output: ${dev.name}` };
            }
            return { summary: `No output matching ${args.deviceName} found`, badge: 'Output not found' };
          }
          case 'meeting_panic': {
            const ctrl = String(args.control || 'mic');
            if (ctrl === 'mic') onSendCommand('panic.toggle_mic', { muted: args.muted });
            else if (ctrl === 'camera') onSendCommand('panic.toggle_camera', { muted: args.muted });
            else onSendCommand('panic.toggle_deafen', { deafened: args.muted });
            return { summary: `Updated ${ctrl}`, badge: `Panic: ${ctrl}` };
          }
          case 'launch_app': {
            const appId = String(args.appId || 'chrome');
            onSendCommand('app.launch', { appId });
            return { summary: `Launched ${appId}`, badge: `Launch: ${appId}` };
          }
          case 'activate_preset': {
            const presetId = String(args.presetId || 'coding');
            onSendCommand('preset.activate', { presetId });
            return { summary: `Activated ${presetId} mode`, badge: `Preset: ${presetId}` };
          }
          case 'set_brightness': {
            const level = Math.max(0, Math.min(100, Number(args.level ?? 70)));
            onSendCommand('system.brightness', { level });
            return { summary: `Set brightness to ${level}%`, badge: `Brightness: ${level}%` };
          }
          case 'toggle_wifi': {
            const enabled = Boolean(args.enabled);
            onSendCommand('wifi.toggle', { enabled });
            return { summary: `Wi-Fi ${enabled ? 'ON' : 'OFF'}`, badge: `Wi-Fi ${enabled ? 'ON' : 'OFF'}` };
          }
          case 'toggle_bluetooth': {
            const enabled = Boolean(args.enabled);
            onSendCommand('bt.toggle', { enabled });
            return { summary: `Bluetooth ${enabled ? 'ON' : 'OFF'}`, badge: `BT ${enabled ? 'ON' : 'OFF'}` };
          }
          case 'set_caffeine': {
            const enabled = Boolean(args.enabled);
            onSendCommand('system.caffeine', { enabled });
            return { summary: `Caffeine ${enabled ? 'ON' : 'OFF'}`, badge: `Caffeine ${enabled ? 'ON' : 'OFF'}` };
          }
          case 'set_focus_assist': {
            const enabled = Boolean(args.enabled);
            onSendCommand('focus.set', { enabled });
            return { summary: `Focus Assist ${enabled ? 'ON' : 'OFF'}`, badge: `DND ${enabled ? 'ON' : 'OFF'}` };
          }
          case 'start_hourglass': {
            const mins = Math.max(1, Math.min(90, Number(args.minutes ?? 25)));
            onSendCommand('focus.set', { enabled: true, minutes: mins });
            return { summary: `Started ${mins}m Hourglass focus`, badge: `Hourglass ${mins}m` };
          }
          case 'power_action': {
            const mode = String(args.mode || 'lock');
            onSendCommand('system.power', { mode });
            return { summary: `Sent power command: ${mode}`, badge: `Power: ${mode}` };
          }
          case 'kill_process': {
            const q = String(args.target || '').toLowerCase();
            const pidNum = Number(q);
            const found = !Number.isNaN(pidNum)
              ? hs.system.processes.find((p) => p.pid === pidNum)
              : hs.system.processes.find((p) => p.name.toLowerCase().includes(q));
            if (found) {
              onSendCommand('process.kill', { pid: found.pid });
              return { summary: `Killed ${found.name} (${found.pid})`, badge: `Killed ${found.name}` };
            }
            return { summary: `Process ${args.target} not found`, badge: 'Not found' };
          }
          case 'trigger_shortcut': {
            const q = String(args.query || '').toLowerCase();
            if (q.includes('incognito') || q.includes('private')) {
              onSendCommand('shortcut.trigger', { kind: 'chrome_incognito', payload: 'ctrl+shift+n' });
              return { summary: 'Opened private window', badge: 'Incognito' };
            }
            const urlMap: Record<string, string> = {
              youtube: 'https://youtube.com',
              chess: 'https://chess.com',
              gemini: 'https://gemini.google.com',
              chatgpt: 'https://chatgpt.com',
              kimi: 'https://kimi.ai',
            };
            for (const [k, u] of Object.entries(urlMap)) {
              if (q.includes(k)) {
                onSendCommand('shortcut.trigger', { kind: 'browser_url', payload: u });
                return { summary: `Opened ${k}`, badge: k };
              }
            }
            const match = hs.context.shortcuts.find((s) => s.label.toLowerCase().includes(q));
            if (match) {
              onSendCommand('shortcut.trigger', { kind: match.kind, payload: match.payload });
              return { summary: `Triggered ${match.label}`, badge: match.label };
            }
            return { summary: `No shortcut matched ${q}`, badge: 'Shortcut' };
          }
          case 'open_panel': {
            const pid = String(args.panelId || 'clock');
            onJumpPanel(pid);
            return { summary: `Switched phone to ${pid}`, badge: `Panel: ${pid}` };
          }
          case 'send_clipboard': {
            const txt = String(args.text || '');
            if (txt) onSendCommand('clipboard.set', { text: txt });
            return { summary: 'Copied text to Windows clipboard', badge: 'Clipboard Sync' };
          }
          case 'apply_audio_profile': {
            const profileId = String(args.profileId || 'focus');
            onSendCommand('profile.apply', { profileId });
            if (profileId === 'night') onToggleNightDimmer?.(true);
            else onToggleNightDimmer?.(false);
            return { summary: `Applied ${profileId} profile`, badge: `Profile: ${profileId}` };
          }
          case 'set_night_dimmer': {
            const enabled = Boolean(args.enabled);
            onToggleNightDimmer?.(enabled);
            return { summary: `Night Dimmer ${enabled ? 'ON' : 'OFF'}`, badge: `Dimmer: ${enabled ? 'ON' : 'OFF'}` };
          }
          default:
            return { summary: 'Done', badge: name };
        }
      },
      [onSendCommand, onJumpPanel, onToggleNightDimmer]
    );

    const requestGroqChat = useCallback(
      async (
        apiKey: string,
        preferredModel: string,
        bodyPayload: Record<string, unknown>
      ): Promise<{ ok: boolean; data?: Record<string, unknown>; usedModel: string; err?: string }> => {
        const callOnce = async (m: string) =>
          fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({ ...bodyPayload, model: m }),
          });

        let modelToUse =
          !preferredModel || preferredModel === 'llama-3.3-70b-versatile'
            ? 'openai/gpt-oss-120b'
            : preferredModel;
        let resp = await callOnce(modelToUse);

        if (resp.status === 404 || resp.status === 400) {
          const discovered = await discoverGroqModels(apiKey);
          const fallbacks = [...new Set([...discovered, ...PREFERRED_MODELS])].filter(
            (m) => m !== modelToUse
          );
          for (const candidate of fallbacks) {
            const retry = await callOnce(candidate);
            if (retry.ok) {
              resp = retry;
              modelToUse = candidate;
              if (discovered.length > 0) setAvailableModels(discovered);
              onUpdateAiConfig({ model: candidate });
              break;
            }
          }
        }

        if (!resp.ok) {
          const errBody = await resp.text();
          return { ok: false, usedModel: modelToUse, err: `Groq HTTP ${resp.status}: ${errBody.slice(0, 140)}` };
        }
        return { ok: true, usedModel: modelToUse, data: await resp.json() };
      },
      [onUpdateAiConfig]
    );

    const askHydro = useCallback(
      async (queryText: string) => {
        const q = queryText.trim();
        if (!q || loading) return;

        if (!aiConfig.enabled || !aiConfig.groqApiKey.trim()) {
          const msg = 'Hydro AI is disabled or missing a Groq API key. Open Settings to enable it.';
          setTurns((prev) => [...prev, { id: `${Date.now()}a`, role: 'assistant', text: msg }]);
          return;
        }

        setTurns((prev) => [...prev, { id: `${Date.now()}u`, role: 'user', text: q }]);
        setLoading(true);

        const hs = hostStateRef.current;
        const liveContext = {
          hostName: hs.hostName,
          cpuPercent: hs.telemetry.cpuPercent,
          cpuTempC: hs.telemetry.cpuTempC,
          ramUsedGb: hs.telemetry.ramUsedGb,
          ramTotalGb: hs.telemetry.ramTotalGb,
          batteryPercent: hs.telemetry.batteryPercent,
          batteryCharging: hs.telemetry.batteryCharging,
          brightness: hs.system.brightness,
          wifiEnabled: hs.networks.wifiEnabled,
          wifiSsid: hs.networks.wifiSsid,
          bluetoothEnabled: hs.networks.bluetoothEnabled,
          activeApp: hs.context.appName,
          activeTitle: hs.context.windowTitle,
          playingMedia: hs.media.available ? `${hs.media.title} by ${hs.media.artist}` : 'Nothing playing',
          masterVolume: hs.audio.masterVolume,
          micMuted: hs.panic.micMuted,
          audioOutputs: hs.audio.outputs.map((o) => o.name),
          audioApps: hs.audio.sessions.map((s) => `${s.name} (${s.volume}%)`),
        };

        const sysPrompt =
          'You are Hydro, the concise, helpful voice assistant built into VelvetDesk. ' +
          'You can answer general questions AND control every feature of the user Windows laptop using tools. ' +
          'Keep spoken replies concise (1-3 crisp sentences, plain natural text without markdown asterisks). ' +
          `Current live laptop state: ${JSON.stringify(liveContext)}`;

        try {
          const apiKey = aiConfig.groqApiKey.trim();
          const messages: Array<Record<string, unknown>> = [
            { role: 'system', content: sysPrompt },
            { role: 'user', content: q },
          ];

          const firstRes = await requestGroqChat(apiKey, aiConfig.model, {
            messages,
            tools: GROQ_TOOLS,
            tool_choice: 'auto',
            temperature: 0.4,
            max_tokens: 340,
          });

          if (!firstRes.ok || !firstRes.data) {
            throw new Error(firstRes.err || 'Groq request failed');
          }

          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const choice = (firstRes.data as any).choices?.[0]?.message;
          const toolCalls = choice?.tool_calls || [];
          const badges: string[] = [];

          if (toolCalls.length > 0) {
            messages.push(choice);
            for (const tc of toolCalls) {
              let parsedArgs: Record<string, unknown> = {};
              try {
                parsedArgs = JSON.parse(tc.function?.arguments || '{}');
              } catch {
                parsedArgs = {};
              }
              const res = executeToolCall(tc.function?.name || '', parsedArgs);
              badges.push(res.badge);
              messages.push({
                role: 'tool',
                tool_call_id: tc.id,
                content: res.summary,
              });
            }

            const followRes = await requestGroqChat(apiKey, firstRes.usedModel, {
              messages,
              temperature: 0.4,
              max_tokens: 240,
            });
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const followData = followRes.data as any;
            const replyText =
              followData?.choices?.[0]?.message?.content?.trim() ||
              `Done: ${badges.join(', ')}.`;
            setTurns((prev) => [
              ...prev,
              { id: `${Date.now()}a`, role: 'assistant', text: replyText, actions: badges },
            ]);
            speakText(replyText);
          } else {
            const replyText = choice?.content?.trim() || 'Done.';
            setTurns((prev) => [
              ...prev,
              { id: `${Date.now()}a`, role: 'assistant', text: replyText },
            ]);
            speakText(replyText);
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Groq request failed';
          setTurns((prev) => [
            ...prev,
            { id: `${Date.now()}e`, role: 'assistant', text: `Error: ${msg}` },
          ]);
        } finally {
          setLoading(false);
        }
      },
      [aiConfig, loading, executeToolCall, speakText, requestGroqChat]
    );

    // Handle "Hey Hydro <query>" triggered from any panel
    useEffect(() => {
      if (pendingQuery && pendingQuery.text) {
        const q = pendingQuery.text;
        onConsumePendingQuery();
        void askHydro(q);
      }
    }, [pendingQuery, onConsumePendingQuery, askHydro]);

    const handleSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      if (!input.trim()) return;
      const q = input.trim();
      setInput('');
      void askHydro(q);
    };

    return (
      <div className="h-full editorial-card rounded-3xl p-3 grid grid-cols-12 gap-3 items-stretch">
        {/* Left Sidebar: Hydro Status, Voice Controls & Settings Toggle */}
        <div className="col-span-4 flex flex-col justify-between gap-2 min-h-0">
          <div className="ivory-card rounded-2xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full merlot-silk text-paper flex items-center justify-center">
                  <Bot className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-serif text-base font-semibold text-obsidian leading-none">
                    Hydro AI
                  </div>
                  <div className="text-[10px] text-driftwood mt-0.5">
                    {aiConfig.enabled ? 'Groq Assistant Ready' : 'AI Disabled'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSettingsOpen((v) => !v)}
                className="p-1.5 rounded-lg bg-champagne border border-taupe/45 text-obsidian"
                title="AI & Groq API Settings"
              >
                <Settings2 className="w-4 h-4" />
              </button>
            </div>

            <div className="text-[10px] px-2.5 py-1.5 rounded-xl sakura-tint border border-sakura/60 text-obsidian">
              Wakeup:{' '}
              <strong className="text-merlot">
                {!aiConfig.enabled
                  ? 'Off'
                  : voiceState === 'listening_query'
                  ? 'Listening… Speak now'
                  : voiceState === 'transcribing'
                  ? 'Transcribing voice…'
                  : voiceState === 'listening_wake'
                  ? 'Say "Hey Hydro"'
                  : voiceState === 'speaking'
                  ? 'Speaking…'
                  : voiceState === 'unsupported'
                  ? 'Tap Mic / Type'
                  : 'Paused'}
              </strong>
            </div>
            {lastHeard && (
              <div className="text-[10px] text-driftwood truncate">Heard: “{lastHeard}”</div>
            )}
          </div>

          <div className="space-y-1.5">
            <button
              type="button"
              onClick={onTriggerVoice}
              disabled={!aiConfig.enabled || !aiConfig.groqApiKey}
              className={`w-full py-2.5 px-3 rounded-xl text-paper text-xs font-semibold flex items-center justify-center gap-2 active:scale-95 transition-transform disabled:opacity-45 ${
                voiceState === 'listening_query'
                  ? 'bg-crimsonAlert animate-pulse'
                  : 'merlot-silk'
              }`}
            >
              <Mic className="w-4 h-4" />
              {voiceState === 'listening_query'
                ? 'Listening… (Tap to Finish)'
                : voiceState === 'transcribing'
                ? 'Transcribing…'
                : 'Tap to Ask Hydro'}
            </button>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onUpdateAiConfig({ voiceWakeup: !aiConfig.voiceWakeup })}
                className={`py-1.5 px-2 rounded-xl border text-[10px] font-semibold flex items-center justify-center gap-1 ${
                  aiConfig.voiceWakeup && aiConfig.enabled
                    ? 'bg-paper border-bronze text-obsidian'
                    : 'bg-champagne border-taupe/45 text-driftwood'
                }`}
              >
                {aiConfig.voiceWakeup ? <Mic className="w-3 h-3 text-bronze" /> : <MicOff className="w-3 h-3" />}
                Wakeup
              </button>

              <button
                type="button"
                onClick={stopSpeech}
                className="py-1.5 px-2 rounded-xl bg-paper border border-taupe/45 text-[10px] font-semibold text-obsidian flex items-center justify-center gap-1"
              >
                {aiConfig.readAloud ? <Volume2 className="w-3 h-3 text-merlot" /> : <VolumeX className="w-3 h-3" />}
                Stop Voice
              </button>
            </div>
          </div>
        </div>

        {/* Right Area: Chat Feed OR Optional Groq Key Settings */}
        <div className="col-span-8 flex flex-col gap-2 min-h-0">
          {settingsOpen ? (
            <div className="ivory-card rounded-2xl p-3.5 flex-1 flex flex-col justify-between gap-2 overflow-y-auto">
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase tracking-wider font-bold text-merlot flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5" />
                  Hydro AI & Groq Key (Optional)
                </span>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="text-xs font-semibold text-merlot"
                >
                  Done
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onUpdateAiConfig({ enabled: !aiConfig.enabled })}
                  className={`px-3 py-1 rounded-full text-xs font-semibold border ${
                    aiConfig.enabled ? 'merlot-silk text-paper border-merlot' : 'bg-champagne text-obsidian border-taupe/50'
                  }`}
                >
                  AI Feature: {aiConfig.enabled ? 'Enabled' : 'Disabled'}
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateAiConfig({ readAloud: !aiConfig.readAloud })}
                  className={`px-3 py-1 rounded-full text-xs font-semibold border ${
                    aiConfig.readAloud ? 'merlot-silk text-paper border-merlot' : 'bg-champagne text-obsidian border-taupe/50'
                  }`}
                >
                  Read Aloud: {aiConfig.readAloud ? 'On' : 'Off'}
                </button>
              </div>

              <label className="block">
                <span className="text-[11px] font-semibold text-driftwood">Groq API Key</span>
                <input
                  type="password"
                  value={keyDraft}
                  onChange={(e) => setKeyDraft(e.target.value)}
                  placeholder="gsk_..."
                  className="mt-1 w-full px-3 py-1.5 rounded-xl bg-champagne/40 border border-taupe/50 text-xs font-mono text-obsidian"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-driftwood">Groq Model</span>
                    <button
                      type="button"
                      onClick={async () => {
                        const list = await discoverGroqModels(keyDraft.trim() || aiConfig.groqApiKey);
                        if (list.length > 0) {
                          setAvailableModels(list);
                          setModelDraft(list[0]);
                        }
                      }}
                      className="text-[10px] font-semibold text-merlot underline"
                    >
                      Refresh
                    </button>
                  </div>
                  <select
                    value={modelDraft}
                    onChange={(e) => setModelDraft(e.target.value)}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-xl bg-champagne/40 border border-taupe/50 text-xs font-mono text-obsidian"
                  >
                    {[...new Set([modelDraft, ...availableModels])].map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>

                <div>
                  <span className="text-[11px] font-semibold text-driftwood">Wake Sensitivity</span>
                  <div className="mt-1 grid grid-cols-3 gap-1">
                    {(['low', 'balanced', 'high'] as const).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => onUpdateAiConfig({ wakeSensitivity: lvl })}
                        className={`py-1.5 rounded-xl text-[10px] font-semibold capitalize border ${
                          (aiConfig.wakeSensitivity || 'balanced') === lvl
                            ? 'merlot-silk text-paper border-merlot'
                            : 'bg-paper text-obsidian border-taupe/50'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <label className="block">
                <span className="text-[11px] font-semibold text-driftwood">
                  Custom Wake Phrases (comma-separated)
                </span>
                <input
                  type="text"
                  value={wakeWordsDraft}
                  onChange={(e) => setWakeWordsDraft(e.target.value)}
                  placeholder="hey hydro, hi hydro, hydro"
                  className="mt-1 w-full px-3 py-1.5 rounded-xl bg-champagne/40 border border-taupe/50 text-xs text-obsidian"
                />
              </label>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onUpdateAiConfig({
                      groqApiKey: keyDraft.trim(),
                      model: modelDraft,
                      wakeWords: wakeWordsDraft.trim() || 'hey hydro, hi hydro, hydro',
                      enabled: Boolean(keyDraft.trim()),
                    });
                    setSettingsOpen(false);
                  }}
                  className="flex-1 py-2 rounded-xl merlot-silk text-paper text-xs font-semibold"
                >
                  Save AI Settings
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setKeyDraft('');
                    onUpdateAiConfig({ groqApiKey: '', enabled: false });
                  }}
                  className="px-3 py-2 rounded-xl bg-crimsonAlert text-paper text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove Key
                </button>
              </div>
            </div>
          ) : (
            <>
              <div
                onTouchStart={(e) => e.stopPropagation()}
                className="ivory-card rounded-2xl p-3 flex-1 min-h-0 overflow-y-auto space-y-2"
              >
                {turns.map((t) => (
                  <div
                    key={t.id}
                    className={`flex flex-col ${t.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[88%] px-3 py-2 rounded-2xl text-xs leading-relaxed ${
                        t.role === 'user'
                          ? 'merlot-silk text-paper'
                          : 'bg-champagne/75 text-obsidian border border-taupe/40'
                      }`}
                    >
                      {t.text}
                    </div>
                    {t.actions && t.actions.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {t.actions.map((a, idx) => (
                          <span
                            key={idx}
                            className="px-2 py-0.5 rounded-full sakura-tint border border-sakura/60 text-[10px] font-semibold text-merlot inline-flex items-center gap-1"
                          >
                            <Sparkles className="w-2.5 h-2.5" />
                            {a}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                {loading && (
                  <div className="text-xs text-merlot font-semibold animate-pulse">
                    Hydro is thinking…
                  </div>
                )}
                <div ref={chatBottomRef} />
              </div>

              <form onSubmit={handleSubmit} className="flex gap-2 shrink-0">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder='Ask Hydro or say "Hey Hydro, set brightness to 60%"'
                  className="flex-1 px-3 py-2 rounded-xl bg-paper border border-taupe/50 text-xs text-obsidian"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  className="px-3.5 py-2 rounded-xl merlot-silk text-paper text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-45"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    );
  }
);
