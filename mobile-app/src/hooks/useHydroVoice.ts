import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PluginListenerHandle } from '@capacitor/core';
import { HydroVoicePlugin, isNativeAndroid } from '../plugins/hydroVoice';

interface SpeechRecognitionAlternative {
  transcript: string;
}
interface SpeechRecognitionResult {
  isFinal: boolean;
  0: SpeechRecognitionAlternative;
}
interface SpeechRecognitionEvent {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResult>;
}
interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: SpeechRecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export type VoiceState =
  | 'off'
  | 'listening_wake'
  | 'listening_query'
  | 'transcribing'
  | 'speaking'
  | 'unsupported';
export type WakeSensitivity = 'low' | 'balanced' | 'high';

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildWakeRegex(wakeWordsRaw?: string, sensitivity: WakeSensitivity = 'balanced'): RegExp {
  const rawList = (wakeWordsRaw || 'hey hydro, hi hydro, hydro')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const expanded = new Set<string>();
  for (const phrase of rawList) {
    expanded.add(phrase);
    if (phrase.includes('hydro')) {
      expanded.add(phrase.replace('hydro', 'hydra'));
      expanded.add(phrase.replace('hydro', 'high draw'));
      expanded.add(phrase.replace('hydro', 'hai draw'));
      expanded.add(phrase.replace('hydro', 'idro'));
    }
  }

  const patterns: string[] = [];
  expanded.forEach((p) => {
    const clean = escapeRegex(p).replace(/\s+/g, '\\s+');
    if (sensitivity === 'low') {
      if (/^(?:hey|hi|ok|okay)\b/i.test(p)) {
        patterns.push(`\\b${clean}\\b`);
      } else {
        patterns.push(`\\b(?:hey|hi|ok|okay)\\s+${clean}\\b`);
      }
    } else {
      patterns.push(`\\b(?:hey|hi|ok|okay)?\\s*${clean}\\b`);
    }
  });

  if (patterns.length === 0) {
    return /\b(?:hey|hi|ok|okay)?\s*(?:hydro|hydra)\b[,:\s]*/i;
  }
  return new RegExp(`(?:${patterns.join('|')})[,:\\s]*`, 'i');
}

async function transcribeWithGroqWhisper(blob: Blob, apiKey: string): Promise<string> {
  if (!apiKey.trim() || blob.size < 600) return '';
  const form = new FormData();
  const ext = blob.type.includes('mp4') ? 'audio.mp4' : 'audio.webm';
  form.append('file', blob, ext);
  form.append('model', 'whisper-large-v3-turbo');
  form.append('language', 'en');

  const resp = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey.trim()}`,
    },
    body: form,
  });
  if (!resp.ok) return '';
  const data = await resp.json();
  return String(data.text || '').trim();
}

export function useHydroVoice(options: {
  enabled: boolean;
  wakeEnabled: boolean;
  groqApiKey?: string;
  wakeWords?: string;
  wakeSensitivity?: WakeSensitivity;
  isSpeaking: boolean;
  onWakeQuery: (query: string) => void;
  onToast?: (msg: string, level?: string) => void;
}) {
  const {
    enabled,
    wakeEnabled,
    groqApiKey = '',
    wakeWords = 'hey hydro, hi hydro, hydro',
    wakeSensitivity = 'balanced',
    isSpeaking,
    onWakeQuery,
    onToast,
  } = options;

  const [voiceState, setVoiceState] = useState<VoiceState>('off');
  const [lastHeard, setLastHeard] = useState<string>('');

  const wakeRegex = useMemo(
    () => buildWakeRegex(wakeWords, wakeSensitivity),
    [wakeWords, wakeSensitivity]
  );

  const wakeRegexRef = useRef(wakeRegex);
  wakeRegexRef.current = wakeRegex;
  const sensitivityRef = useRef(wakeSensitivity);
  sensitivityRef.current = wakeSensitivity;
  const groqKeyRef = useRef(groqApiKey);
  groqKeyRef.current = groqApiKey;

  const onWakeRef = useRef(onWakeQuery);
  onWakeRef.current = onWakeQuery;
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;
  const isSpeakingRef = useRef(isSpeaking);
  isSpeakingRef.current = isSpeaking;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const wakeEnabledRef = useRef(wakeEnabled);
  wakeEnabledRef.current = wakeEnabled;

  // Refs for Web Speech API fallback (desktop browser)
  const webRecRef = useRef<SpeechRecognitionInstance | null>(null);
  // Refs for Native Android SpeechRecognizer + Whisper recorder
  const nativeActiveRef = useRef(false);
  const nativeRestartTimerRef = useRef<number | null>(null);
  const nativeErrCountRef = useRef(0);
  const useWhisperModeRef = useRef(false);
  const awaitingFollowupRef = useRef(false);
  const followupTimerRef = useRef<number | null>(null);

  // Whisper capture refs
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const vadTimerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const whisperBusyRef = useRef(false);
  const whisperPassiveRef = useRef(false);
  const whisperAbortedRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (followupTimerRef.current) {
      window.clearTimeout(followupTimerRef.current);
      followupTimerRef.current = null;
    }
    if (nativeRestartTimerRef.current) {
      window.clearTimeout(nativeRestartTimerRef.current);
      nativeRestartTimerRef.current = null;
    }
    if (vadTimerRef.current) {
      window.clearInterval(vadTimerRef.current);
      vadTimerRef.current = null;
    }
  }, []);

  const stopWhisperCapture = useCallback(() => {
    if (vadTimerRef.current) {
      window.clearInterval(vadTimerRef.current);
      vadTimerRef.current = null;
    }
    if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') {
      try {
        mediaRecRef.current.stop();
      } catch {
        // ignore
      }
    }
    mediaRecRef.current = null;
    if (audioCtxRef.current) {
      try {
        void audioCtxRef.current.close();
      } catch {
        // ignore
      }
      audioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  const stopAllRecognizers = useCallback(() => {
    nativeActiveRef.current = false;
    clearTimers();
    stopWhisperCapture();
    if (webRecRef.current) {
      try {
        webRecRef.current.onend = null;
        webRecRef.current.abort();
      } catch {
        // ignore
      }
      webRecRef.current = null;
    }
    if (isNativeAndroid()) {
      void HydroVoicePlugin.stopListening().catch(() => {});
    }
  }, [clearTimers, stopWhisperCapture]);

  const handleTranscript = useCallback(
    (rawText: string, singleQuery: boolean) => {
      const clean = rawText.trim();
      if (!clean) return;
      setLastHeard(clean);
      const rx = wakeRegexRef.current;

      if (awaitingFollowupRef.current || singleQuery) {
        const stripped = clean.replace(rx, '').trim();
        if (stripped.length >= 2) {
          awaitingFollowupRef.current = false;
          if (followupTimerRef.current) {
            window.clearTimeout(followupTimerRef.current);
            followupTimerRef.current = null;
          }
          onWakeRef.current(stripped);
          return true;
        }
        return false;
      }

      const match = clean.match(rx);
      if (match && match.index !== undefined) {
        const afterWake = clean.slice(match.index + match[0].length).trim();
        if (afterWake.length >= 2) {
          onWakeRef.current(afterWake);
          return true;
        }
        awaitingFollowupRef.current = true;
        setVoiceState('listening_query');
        onToastRef.current?.('Hydro listening… Speak your command');
        if (followupTimerRef.current) window.clearTimeout(followupTimerRef.current);
        followupTimerRef.current = window.setTimeout(() => {
          awaitingFollowupRef.current = false;
          if (enabledRef.current && wakeEnabledRef.current && !isSpeakingRef.current) {
            setVoiceState('listening_wake');
          } else {
            setVoiceState('off');
          }
        }, 8000);
        return false;
      }
      return false;
    },
    []
  );

  // Record a spoken utterance via getUserMedia + MediaRecorder + RMS silence auto-stop -> Groq Whisper
  const recordWhisperQuery = useCallback(
    async (passiveWakeChunk = false) => {
      if (whisperBusyRef.current) return;
      if (!navigator.mediaDevices?.getUserMedia) {
        if (!passiveWakeChunk) {
          onToastRef.current?.('Microphone API unavailable — check app permissions', 'error');
        }
        setVoiceState('unsupported');
        return;
      }

      whisperBusyRef.current = true;
      whisperPassiveRef.current = passiveWakeChunk;
      whisperAbortedRef.current = false;
      if (!passiveWakeChunk) {
        setVoiceState('listening_query');
        onToastRef.current?.('Listening… Speak now');
      }

      try {
        if (isNativeAndroid()) {
          await HydroVoicePlugin.requestMicPermission().catch(() => {});
        }
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const audioCtx = new AudioCtx();
        audioCtxRef.current = audioCtx;
        const src = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        src.connect(analyser);
        const dataBuf = new Uint8Array(analyser.fftSize);

        const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
        const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
        mediaRecRef.current = rec;
        const chunks: BlobPart[] = [];

        rec.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };

        const finished = new Promise<Blob>((resolve) => {
          rec.onstop = () => resolve(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }));
        });

        rec.start(150);

        const startMs = Date.now();
        let heardSpeech = false;
        let lastSpeechMs = startMs;
        const rmsThreshold =
          sensitivityRef.current === 'high' ? 8 : sensitivityRef.current === 'low' ? 18 : 12;
        const maxDurationMs = passiveWakeChunk ? 4500 : 7500;
        const silenceStopMs = 1350;

        await new Promise<void>((done) => {
          vadTimerRef.current = window.setInterval(() => {
            analyser.getByteTimeDomainData(dataBuf);
            let sum = 0;
            for (let i = 0; i < dataBuf.length; i++) {
              sum += Math.abs(dataBuf[i] - 128);
            }
            const avg = sum / dataBuf.length;
            const now = Date.now();
            if (avg > rmsThreshold) {
              heardSpeech = true;
              lastSpeechMs = now;
            }
            if (
              rec.state === 'inactive' ||
              now - startMs > maxDurationMs ||
              (heardSpeech && now - lastSpeechMs > silenceStopMs)
            ) {
              if (vadTimerRef.current) {
                window.clearInterval(vadTimerRef.current);
                vadTimerRef.current = null;
              }
              if (rec.state !== 'inactive') {
                try {
                  rec.stop();
                } catch {
                  // ignore
                }
              }
              done();
            }
          }, 90);
        });

        const audioBlob = await finished;
        stopWhisperCapture();

        if (whisperAbortedRef.current || (!heardSpeech && passiveWakeChunk)) {
          whisperBusyRef.current = false;
          return;
        }

        setVoiceState('transcribing');
        const transcript = await transcribeWithGroqWhisper(audioBlob, groqKeyRef.current);
        if (transcript) {
          handleTranscript(transcript, !passiveWakeChunk);
        } else if (!passiveWakeChunk) {
          onToastRef.current?.('Did not catch anything — try speaking closer', 'error');
        }
      } catch {
        stopWhisperCapture();
        if (!passiveWakeChunk) {
          onToastRef.current?.('Mic capture failed — allow Microphone permission', 'error');
        }
      } finally {
        whisperBusyRef.current = false;
        if (enabledRef.current && wakeEnabledRef.current && !isSpeakingRef.current) {
          setVoiceState('listening_wake');
        } else {
          setVoiceState('off');
        }
      }
    },
    [handleTranscript, stopWhisperCapture]
  );

  // Start Native Android SpeechRecognizer (primary for APK)
  const startNativeLoop = useCallback(async () => {
    if (!isNativeAndroid()) return false;
    try {
      const avail = await HydroVoicePlugin.isAvailable();
      if (!avail.hasPermission) {
        const perm = await HydroVoicePlugin.requestMicPermission();
        if (!perm.granted) {
          onToastRef.current?.('Microphone permission required for Hydro voice', 'error');
          setVoiceState('off');
          return true;
        }
      }

      if (!avail.speechRecognizer || useWhisperModeRef.current) {
        useWhisperModeRef.current = true;
        return false;
      }

      nativeActiveRef.current = true;
      setVoiceState(awaitingFollowupRef.current ? 'listening_query' : 'listening_wake');
      const res = await HydroVoicePlugin.startListening();
      if (!res.started) {
        if (res.unsupported) {
          useWhisperModeRef.current = true;
          nativeActiveRef.current = false;
          return false;
        }
      }
      return true;
    } catch {
      return false;
    }
  }, []);

  // Register Native Capacitor listeners once
  useEffect(() => {
    if (!isNativeAndroid()) return;
    const handles: PluginListenerHandle[] = [];

    const setup = async () => {
      handles.push(
        await HydroVoicePlugin.addListener('partial', (ev) => {
          if (isSpeakingRef.current || !ev.text) return;
          setLastHeard(ev.text);
        })
      );
      handles.push(
        await HydroVoicePlugin.addListener('result', (ev) => {
          if (isSpeakingRef.current) return;
          nativeErrCountRef.current = 0;
          const text = (ev.text || '').trim();
          const wasFollowup = awaitingFollowupRef.current;
          if (text) {
            handleTranscript(text, wasFollowup);
          }
          if (nativeActiveRef.current && enabledRef.current && wakeEnabledRef.current && !isSpeakingRef.current) {
            nativeRestartTimerRef.current = window.setTimeout(() => {
              if (nativeActiveRef.current && !isSpeakingRef.current) {
                void startNativeLoop();
              }
            }, 380);
          } else if (!wakeEnabledRef.current) {
            awaitingFollowupRef.current = false;
            setVoiceState('off');
          }
        })
      );
      handles.push(
        await HydroVoicePlugin.addListener('error', (ev) => {
          if (isSpeakingRef.current) return;
          // 6 = speech timeout, 7 = no match -> normal in passive wake loop
          if (ev.code === 6 || ev.code === 7) {
            nativeErrCountRef.current = 0;
          } else if (ev.code === 9) {
            nativeActiveRef.current = false;
            setVoiceState('off');
            onToastRef.current?.('Allow Microphone permission for Hey Hydro', 'error');
            return;
          } else {
            nativeErrCountRef.current += 1;
            if (nativeErrCountRef.current >= 2) {
              // Auto switch to Groq Whisper fallback on restricted OEM ROMs
              useWhisperModeRef.current = true;
              nativeActiveRef.current = false;
              setVoiceState(wakeEnabledRef.current ? 'listening_wake' : 'off');
              return;
            }
          }

          if (nativeActiveRef.current && (wakeEnabledRef.current || awaitingFollowupRef.current) && !isSpeakingRef.current) {
            nativeRestartTimerRef.current = window.setTimeout(() => {
              if (nativeActiveRef.current && !isSpeakingRef.current) {
                void startNativeLoop();
              }
            }, 520);
          } else if (!wakeEnabledRef.current) {
            awaitingFollowupRef.current = false;
            setVoiceState('off');
          }
        })
      );
    };

    void setup();
    return () => {
      handles.forEach((h) => void h.remove());
    };
  }, [handleTranscript, startNativeLoop]);

  // Web Speech API fallback (for Desktop Chrome / Edge testing)
  const startWebRecognizer = useCallback(
    (singleQueryMode = false) => {
      const w = window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionInstance;
        webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
      };
      const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition || null;
      if (!Ctor) {
        return false;
      }

      stopAllRecognizers();
      awaitingFollowupRef.current = singleQueryMode;
      setVoiceState(singleQueryMode ? 'listening_query' : 'listening_wake');

      const rec = new Ctor();
      rec.continuous = !singleQueryMode;
      rec.interimResults = true;
      rec.lang = 'en-US';
      webRecRef.current = rec;

      rec.onresult = (ev) => {
        if (isSpeakingRef.current) return;
        let finalStr = '';
        let interimStr = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const r = ev.results[i];
          const text = r[0]?.transcript || '';
          if (r.isFinal) finalStr += text + ' ';
          else interimStr += text + ' ';
        }
        const combined = (finalStr || interimStr).trim();
        if (combined) setLastHeard(combined);
        if (!finalStr.trim()) return;

        handleTranscript(finalStr.trim(), awaitingFollowupRef.current);
        if (singleQueryMode) {
          stopAllRecognizers();
          if (enabledRef.current && wakeEnabledRef.current) {
            window.setTimeout(() => startWebRecognizer(false), 350);
          } else {
            setVoiceState('off');
          }
        }
      };

      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          setVoiceState('off');
          onToastRef.current?.('Microphone permission required for Hydro wakeup', 'error');
        }
      };

      rec.onend = () => {
        if (webRecRef.current !== rec || isSpeakingRef.current) return;
        if (enabledRef.current && wakeEnabledRef.current) {
          window.setTimeout(() => startWebRecognizer(false), 420);
        } else {
          setVoiceState('off');
        }
      };

      try {
        rec.start();
        return true;
      } catch {
        return false;
      }
    },
    [handleTranscript, stopAllRecognizers]
  );

  // Passive Wake-Word Orchestrator
  useEffect(() => {
    if (!enabled || !wakeEnabled) {
      stopAllRecognizers();
      setVoiceState('off');
      return;
    }
    if (isSpeaking) {
      stopAllRecognizers();
      setVoiceState('speaking');
      return;
    }

    let cancelled = false;
    let wakeIntervalId: number | null = null;

    const startWhisperWakeLoop = () => {
      setVoiceState('listening_wake');
      // Only trigger passive Groq Whisper capture when no active manual capture is running
      wakeIntervalId = window.setInterval(() => {
        if (!cancelled && !whisperBusyRef.current && !isSpeakingRef.current && !awaitingFollowupRef.current) {
          void recordWhisperQuery(true);
        }
      }, 2200);
    };

    const boot = async () => {
      if (isNativeAndroid()) {
        const started = await startNativeLoop();
        if (!started && !cancelled) {
          startWhisperWakeLoop();
        }
      } else if (!startWebRecognizer(false) && !cancelled) {
        startWhisperWakeLoop();
      }
    };
    void boot();

    return () => {
      cancelled = true;
      if (wakeIntervalId) window.clearInterval(wakeIntervalId);
      stopAllRecognizers();
    };
  }, [enabled, wakeEnabled, isSpeaking, startNativeLoop, startWebRecognizer, recordWhisperQuery, stopAllRecognizers]);

  // Manual "Tap to Ask Hydro" (Always works: Native SR OR Groq Whisper Voice Recording!)
  const triggerManualListen = useCallback(() => {
    if (!enabledRef.current) {
      onToastRef.current?.('Enable Hydro AI & Groq key first', 'error');
      return;
    }

    // If manual Whisper capture is actively recording, tapping again finishes & transcribes
    if (
      mediaRecRef.current &&
      mediaRecRef.current.state === 'recording' &&
      !whisperPassiveRef.current
    ) {
      try {
        mediaRecRef.current.stop();
      } catch {
        // ignore
      }
      return;
    }

    // Abort any passive Whisper wake chunk cleanly before starting manual listening
    if (whisperBusyRef.current && whisperPassiveRef.current) {
      whisperAbortedRef.current = true;
      stopWhisperCapture();
      whisperBusyRef.current = false;
    }

    stopAllRecognizers();
    awaitingFollowupRef.current = true;
    setVoiceState('listening_query');

    if (isNativeAndroid()) {
      void (async () => {
        if (!useWhisperModeRef.current) {
          const started = await startNativeLoop();
          if (started) {
            onToastRef.current?.('Listening… Speak your question');
            return;
          }
        }
        await recordWhisperQuery(false);
      })();
      return;
    }

    if (startWebRecognizer(true)) {
      onToastRef.current?.('Listening… Speak your question');
    } else {
      void recordWhisperQuery(false);
    }
  }, [stopAllRecognizers, startNativeLoop, recordWhisperQuery, startWebRecognizer]);

  return {
    voiceState,
    lastHeard,
    triggerManualListen,
  };
}
