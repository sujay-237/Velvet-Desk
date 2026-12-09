import { Capacitor, PluginListenerHandle, registerPlugin } from '@capacitor/core';

export interface HydroVoicePluginInterface {
  isAvailable(): Promise<{
    speechRecognizer: boolean;
    hasPermission: boolean;
    ttsReady: boolean;
  }>;
  requestMicPermission(): Promise<{ granted: boolean }>;
  startListening(): Promise<{ started: boolean; unsupported?: boolean; error?: string }>;
  stopListening(): Promise<void>;
  speak(options: { text: string }): Promise<{ spoken: boolean }>;
  stopSpeaking(): Promise<void>;
  addListener(
    eventName: 'partial' | 'result',
    listenerFunc: (ev: { text: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'error',
    listenerFunc: (ev: { code: number }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'state',
    listenerFunc: (ev: { state: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'ttsStart' | 'ttsDone',
    listenerFunc: () => void
  ): Promise<PluginListenerHandle>;
}

export const HydroVoicePlugin = registerPlugin<HydroVoicePluginInterface>('HydroVoice');

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform();
}
