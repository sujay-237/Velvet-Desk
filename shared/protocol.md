# VelvetDesk WebSocket & HTTP Protocol Specification

**Transport:** `ws://<host_ip>:8765/ws?token=<pin>`
- **Wi-Fi LAN Mode:** `<host_ip>` is the laptop's local IPv4 address encoded in the QR code (`velvetdesk://pair?ip=<ip>&port=8765&pin=<pin>`).
- **USB Wired Mode:** `adb reverse tcp:8765 tcp:8765` forwards `ws://127.0.0.1:8765/ws?token=<pin>` directly over USB.

---

## 1. Server → Client Messages (`type`)

### 1.1 `hello` (sent immediately upon WebSocket auth)
```json
{
  "type": "hello",
  "hostName": "DESKTOP-XXXX",
  "version": "1.0.0",
  "state": {
    "telemetry": { ... },
    "media": { ... },
    "audio": { ... },
    "panic": { ... },
    "context": { ... },
    "system": { ... },
    "launcherApps": [ ... ],
    "presets": [ ... ]
  }
}
```

### 1.2 `telemetry` (1 Hz)
```json
{
  "type": "telemetry",
  "data": {
    "cpuPercent": 24.5,
    "cpuTempC": 58.0,
    "gpuTempC": 51.2,
    "ramUsedGb": 11.4,
    "ramTotalGb": 32.0,
    "ramPercent": 35.6,
    "netUpKbps": 142.8,
    "netDownKbps": 1840.3,
    "batteryPercent": 86,
    "batteryCharging": true,
    "batteryPlugged": true,
    "batteryHealth": "Healthy (94%)",
    "timestamp": 1796390000
  }
}
```

### 1.3 `media` (instant on change + 1 Hz timeline sync when playing)
```json
{
  "type": "media",
  "data": {
    "available": true,
    "appId": "YouTube Music",
    "title": "Midnight Velvet",
    "artist": "Kiasmos",
    "album": "Blurred",
    "isPlaying": true,
    "positionSec": 64.2,
    "durationSec": 238.0,
    "albumArtBase64": "data:image/jpeg;base64,...",
    "trackKey": "Midnight Velvet::Kiasmos"
  }
}
```

### 1.4 `audio` (instant on change / poll diff)
```json
{
  "type": "audio",
  "data": {
    "masterVolume": 65,
    "masterMuted": false,
    "micMuted": false,
    "micVolume": 88,
    "activeOutputId": "{0.0.0.00000000}.{...}",
    "outputs": [
      { "id": "...", "name": "Speakers (Realtek Audio)", "kind": "speakers", "active": true },
      { "id": "...", "name": "Sony WH-1000XM5", "kind": "bluetooth", "active": false }
    ],
    "sessions": [
      { "id": "chrome.exe::1234", "pid": 1234, "name": "YouTube Music", "process": "chrome.exe", "volume": 80, "muted": false },
      { "id": "brave.exe::5678", "pid": 5678, "name": "Brave", "process": "brave.exe", "volume": 60, "muted": false }
    ]
  }
}
```

### 1.5 `panic` (instant on change)
```json
{
  "type": "panic",
  "data": {
    "micMuted": false,
    "cameraMuted": false,
    "deafened": false
  }
}
```

### 1.6 `context` (instant on foreground window change)
```json
{
  "type": "context",
  "data": {
    "profileId": "chrome",
    "appName": "Google Chrome",
    "processName": "chrome.exe",
    "windowTitle": "YouTube - Google Chrome",
    "shortcuts": [
      { "id": "youtube", "label": "YouTube", "icon": "youtube", "kind": "url", "payload": "https://youtube.com" },
      { "id": "chess", "label": "Chess.com", "icon": "crown", "kind": "url", "payload": "https://chess.com" },
      { "id": "gemini", "label": "Gemini", "icon": "sparkles", "kind": "url", "payload": "https://gemini.google.com" },
      { "id": "chatgpt", "label": "ChatGPT", "icon": "message-square", "kind": "url", "payload": "https://chatgpt.com" },
      { "id": "kimi", "label": "Kimi.ai", "icon": "compass", "kind": "url", "payload": "https://kimi.ai" },
      { "id": "incognito", "label": "Incognito Window", "icon": "eye-off", "kind": "hotkey", "payload": "ctrl+shift+n" }
    ]
  }
}
```

### 1.7 `system` (instant on change + periodic refresh)
```json
{
  "type": "system",
  "data": {
    "brightness": 72,
    "caffeine": false,
    "focusAssist": false,
    "wifiEnabled": true,
    "wifiSsid": "Studio-5G",
    "bluetoothEnabled": true,
    "processes": [
      { "pid": 4120, "name": "chrome.exe", "cpuPercent": 12.4, "ramMb": 1420.5 }
    ]
  }
}
```

### 1.8 `networks` (response to `net.scan`)
```json
{
  "type": "networks",
  "data": {
    "wifiEnabled": true,
    "wifiSsid": "Studio-5G",
    "wifiList": [
      { "ssid": "Studio-5G", "signal": 92, "secured": true, "connected": true }
    ],
    "bluetoothEnabled": true,
    "bluetoothDevices": [
      { "id": "...", "name": "WH-1000XM5", "connected": true, "paired": true }
    ]
  }
}
```

### 1.9 `ack` / `toast` / `error`
```json
{
  "type": "toast",
  "level": "info",
  "message": "Focus Assist enabled for 25m block"
}
```

---

## 2. Client → Server Commands (`action`)

All commands carry `{ "action": "<name>", "payload": { ... }, "requestId": "..." }`:

| Category | `action` | `payload` |
|---|---|---|
| Sync | `state.refresh` | `{}` |
| Media | `media.command` | `{ "command": "play_pause" \| "next" \| "prev" \| "seek", "positionSec"?: number }` |
| Audio | `audio.set_master` | `{ "volume"?: number, "muted"?: boolean }` |
| Audio | `audio.set_session` | `{ "sessionId": string, "volume"?: number, "muted"?: boolean }` |
| Audio | `audio.set_output` | `{ "deviceId": string }` |
| Panic | `panic.toggle_mic` | `{ "muted"?: boolean }` |
| Panic | `panic.toggle_camera` | `{ "muted"?: boolean }` |
| Panic | `panic.toggle_deafen` | `{ "deafened"?: boolean }` |
| Launcher | `app.launch` | `{ "appId": "chrome" \| "terminal" \| "antigravity" \| "whatsapp" \| "brave" \| "gemini" \| "kimi" }` |
| Context | `shortcut.trigger` | `{ "shortcutId": string, "kind": string, "payload": string }` |
| Presets | `preset.activate` | `{ "presetId": "coding" \| "study" \| "meeting" }` |
| Focus | `focus.set` | `{ "enabled": boolean, "minutes"?: number }` |
| System | `system.brightness` | `{ "level": number }` |
| System | `system.caffeine` | `{ "enabled": boolean }` |
| System | `system.power` | `{ "mode": "lock" \| "sleep" \| "restart" }` |
| System | `process.kill` | `{ "pid": number }` |
| System | `process.list` | `{}` |
| Network | `net.scan` | `{}` |
| Network | `wifi.toggle` | `{ "enabled": boolean }` |
| Network | `wifi.connect` | `{ "ssid": string }` |
| Network | `bt.toggle` | `{ "enabled": boolean }` |
| Network | `bt.connect` | `{ "deviceId": string, "connect": boolean }` |
| Trackpad | `input.mouse_move` | `{ "dx": number, "dy": number }` |
| Trackpad | `input.mouse_click` | `{ "button": "left" \| "right" \| "middle", "double"?: boolean }` |
| Trackpad | `input.mouse_scroll` | `{ "dx": number, "dy": number }` |
| Trackpad | `input.key` | `{ "key": string }` |
| Trackpad | `input.scrub` | `{ "delta": number }` |
