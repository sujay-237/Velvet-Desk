export interface TelemetryData {
  cpuPercent: number;
  cpuTempC: number | null;
  gpuTempC: number | null;
  ramUsedGb: number;
  ramTotalGb: number;
  ramPercent: number;
  netUpKbps: number;
  netDownKbps: number;
  batteryPercent: number;
  batteryCharging: boolean;
  batteryPlugged: boolean;
  batteryHealth: string;
  timestamp: number;
}

export interface MediaData {
  available: boolean;
  appId: string;
  title: string;
  artist: string;
  album: string;
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  albumArtBase64: string | null;
  trackKey: string;
}

export interface AudioOutputDevice {
  id: string;
  name: string;
  kind: 'speakers' | 'headphones' | 'bluetooth' | 'display' | string;
  active: boolean;
}

export interface AudioSession {
  id: string;
  pid: number;
  name: string;
  process: string;
  volume: number;
  muted: boolean;
}

export interface AudioData {
  masterVolume: number;
  masterMuted: boolean;
  micMuted: boolean;
  micVolume: number;
  activeOutputId: string;
  outputs: AudioOutputDevice[];
  sessions: AudioSession[];
}

export interface PanicData {
  micMuted: boolean;
  cameraMuted: boolean;
  deafened: boolean;
}

export interface ShortcutItem {
  id: string;
  label: string;
  icon: string;
  kind: string;
  payload: string;
  custom?: boolean;
  profileId?: string;
}

export interface ContextData {
  profileId: string;
  appName: string;
  processName: string;
  windowTitle: string;
  shortcuts: ShortcutItem[];
}

export interface ProcessItem {
  pid: number;
  name: string;
  cpuPercent: number;
  ramMb: number;
}

export interface SystemData {
  brightness: number;
  caffeine: boolean;
  focusAssist: boolean;
  wifiEnabled: boolean;
  wifiSsid: string;
  bluetoothEnabled: boolean;
  processes: ProcessItem[];
}

export interface WifiNetwork {
  ssid: string;
  signal: number;
  secured: boolean;
  connected: boolean;
}

export interface BluetoothDevice {
  id: string;
  name: string;
  connected: boolean;
  paired: boolean;
}

export interface NetworksData {
  wifiEnabled: boolean;
  wifiSsid: string;
  wifiList: WifiNetwork[];
  bluetoothEnabled: boolean;
  bluetoothDevices: BluetoothDevice[];
}

export interface LauncherApp {
  id: string;
  label: string;
}

export interface WorkspacePreset {
  id: 'coding' | 'study' | 'meeting' | string;
  label: string;
  description: string;
}

export interface MonitorInfo {
  index: number;
  label: string;
  width: number;
  height: number;
}

export interface WindowCastTarget {
  hwnd: number;
  title: string;
  processName: string;
}

export interface ScreenFrameData {
  ok: boolean;
  monitorIndex: number;
  width: number;
  height: number;
  image: string;
  sourceType?: 'monitor' | 'window';
  windowTitle?: string;
}

export interface AiConfig {
  enabled: boolean;
  groqApiKey: string;
  model: string;
  voiceWakeup: boolean;
  readAloud: boolean;
  wakeWords?: string;
  wakeSensitivity?: 'low' | 'balanced' | 'high';
}

export interface AudioProfile {
  id: string;
  label: string;
  description: string;
  masterVolume: number;
  brightness: number;
  focusAssist: boolean;
  nightDimmer: boolean;
  unmuteMic?: boolean;
}

export interface ClipboardData {
  text: string;
  updatedAt: number;
  source: 'windows' | 'mobile' | string;
}

export interface NotificationItem {
  id: string;
  app: string;
  title: string;
  body: string;
  timestamp: number;
}

export interface AdbStatus {
  available: boolean;
  connected: boolean;
  reversed: boolean;
  devices: string[];
}

export interface HostState {
  hostName: string;
  telemetry: TelemetryData;
  media: MediaData;
  audio: AudioData;
  panic: PanicData;
  context: ContextData;
  system: SystemData;
  networks: NetworksData;
  launcherApps: LauncherApp[];
  presets: WorkspacePreset[];
  monitors: MonitorInfo[];
  windowTargets: WindowCastTarget[];
  audioProfiles: AudioProfile[];
  clipboard: ClipboardData;
  notifications: NotificationItem[];
  adb: AdbStatus;
}

export interface PairingConfig {
  ip: string;
  port: number;
  pin: string;
  mode: 'wifi' | 'usb';
}
