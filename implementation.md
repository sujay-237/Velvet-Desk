# VelvetDesk — Implementation Architecture

This document explains how VelvetDesk achieves low-latency bidirectional control, reliable Windows foreground automation, real-time second-screen streaming, and cross-device Android voice recognition.

---

## 1. Windows Host Threading & Async Architecture

Because Windows COM/Audio interfaces (`pycaw` / `comtypes`) and PyQt6 GUI windows have strict thread-affinity requirements, `VelvetHostEngine` isolates workloads cleanly:

```mermaid
flowchart TD
    QT["Main Thread: PyQt6 Application\n(Splash, Tray Menu, Desktop Console)"]
    UVI["Background Thread: uvicorn ASGI Server\n(FastAPI + AsyncIO Event Loop)"]
    COM["Dedicated Single-Thread Pool: VelvetCOM\n(comtypes / pycaw / WMI / Panic)"]
    BG1["_broadcast_loop (200ms / 1s ticks)\nMedia + Context @ 5Hz, Telemetry/Audio/System @ 1Hz"]
    BG2["_screen_stream_loop (~8-12 FPS)\nmss Monitor or PrintWindow Cast"]
    BG3["_extras_loop (1.2s ticks)\nAuto-ADB, Clipboard, WinRT Notifications"]

    QT <-->|"QtBridge PyQt Signals"| UVI
    UVI --> BG1
    UVI --> BG2
    UVI --> BG3
    BG1 -->|"loop.run_in_executor"| COM
    UVI -->|"send_mobile_command_from_thread"| QT
```

---

## 2. WebSocket Connection & State Sync Flow

```mermaid
sequenceDiagram
    participant Phone as VelvetDesk Mobile
    participant WS as FastAPI /ws Endpoint
    participant Engine as VelvetHostEngine

    Phone->>WS: Connect ws://<ip>:8765/ws?token=<pin>
    alt Invalid PIN
        WS-->>Phone: Close (code 4001)
    else Valid PIN
        WS->>Engine: _build_full_state()
        Engine-->>Phone: "hello" (telemetry, media, audio, context, system, networks, monitors, windowTargets, audioProfiles, clipboard, adb, ai)
        loop Broadcast Loops
            Engine-->>Phone: Diff updates ("media", "context", "telemetry", "audio", "clipboard", "notifications", "adb_status")
            Engine-->>Phone: "screen_frame" (JPEG base64 while Second Screen active)
        end
        Phone->>WS: { action, payload }
        WS->>Engine: _handle_command() -> toast / broadcast
        Phone->>WS: { action: "mobile.status", batteryPercent, activePanel, keepAwake }
        Engine->>QT: Update Desktop Console live status
    end
```

---

## 3. Context-Aware Window Detection & Input Dispatch

Windows security prevents background tray processes from stealing foreground focus via naive `SetForegroundWindow()` calls, and UWP apps wrap child processes inside `ApplicationFrameHost.exe`. VelvetDesk solves both:

```mermaid
flowchart TD
    POLL["Poll GetForegroundWindow() every 200ms"] --> VELVET{"Is window\nVelvetDesk itself?"}
    VELVET -- Yes --> KEEP["Keep _last_non_velvet profile"]
    VELVET -- No --> UWP{"Is process\nApplicationFrameHost.exe?"}
    UWP -- Yes --> ENUM["EnumChildWindows -> extract inner PID/process\n(e.g. WhatsApp)"]
    UWP -- No --> MATCH["Match against profiles:\nytmusic > brave > chrome > antigravity > terminal > whatsapp > default"]
    ENUM --> MATCH
    MATCH --> MERGE["Merge built-in shortcuts + config.customShortcuts[profile & global]"]

    TRIGGER["User taps shortcut tile"] --> FOCUS["_force_foreground_window()\nAttachThreadInput + AllowSetForegroundWindow + BringWindowToTop"]
    FOCUS --> SEND["Win32 SendInput with MapVirtualKeyW scan codes\nkeyDown -> 22ms hold -> keyUp (reverse)"]
```

---

## 4. Second Screen & Window Cast Pipeline

To give users a **100% usable second screen** even on laptops with a single physical display (where `DisplaySwitch.exe /extend` is ignored by Windows), `ScreenStreamController` supports two capture modes:

```mermaid
flowchart LR
    START["Mobile sends screen.start"] --> MODE{"sourceType?"}
    MODE -- monitor --> MSS["mss.mss().grab(monitor[idx])\n(ImageGrab fallback)"]
    MODE -- window --> PW["Win32 PrintWindow(hwnd, PW_RENDERFULLCONTENT)\n(mss GetWindowRect fallback)"]
    MSS --> ENC["PIL Resize (eco 720p / balanced 1080p / sharp 1440p)\nJPEG encode -> base64 frame"]
    PW --> ENC
    ENC --> PHONE["Mobile Edge-to-Edge Immersive Stage\n(object-contain Fit OR object-cover Fill)"]

    PHONE -->|"1-finger tap / 2x / right / drag"| TOUCH["screen.touch -> SetCursorPos + mouse_event"]
    PHONE -->|"2-finger pinch / pan"| LOCAL_ZOOM["CSS scale(1..3.2x) + translate(pan)"]
    PHONE -->|"2-finger vertical scroll"| SCROLL["screen.scroll -> MOUSEEVENTF_WHEEL"]
    PHONE -->|"Keyboard bar / quick keys"| KEYS["screen.key -> SendInput Unicode / Hotkey"]
```

---

## 5. Hydro AI Voice Wakeup & Tool Execution

Android `WebView` omits `window.SpeechRecognition`, and some Android 11+ devices/ROMs restrict Google `RecognitionService`. VelvetDesk implements a self-healing dual-engine pipeline:

```mermaid
flowchart TD
    LISTEN["Voice Wakeup Enabled"] --> ENV{"Native Android\n(Capacitor)?"}
    ENV -- Yes --> CHECK["HydroVoicePlugin.isAvailable()\n+ RECORD_AUDIO permission"]
    ENV -- No --> WEB["Browser SpeechRecognition API"]

    CHECK -->|"SpeechRecognizer Ready"| NATIVE["Android SpeechRecognizer Loop\n(partial + result -> WAKE_REGEX match)"]
    CHECK -->|"Unavailable or >=2 Client Errors"| WHISPER["MediaRecorder + AudioContext RMS VAD\n-> Groq whisper-large-v3-turbo STT"]
    WEB -- Unsupported --> WHISPER

    NATIVE -->|"Wake phrase + query"| GROQ["HydroAiPanel -> Groq Chat Completions\n(Auto 404/400 fallback across /openai/v1/models)"]
    WHISPER -->|"Wake phrase + query"| GROQ

    GROQ -->|"tool_calls?"| TOOLS["Execute WS commands on Windows\n(Media, Audio, Shortcuts, Brightness, Power, Clipboard, Profiles)"]
    TOOLS --> REPLY["Synthesize Final Answer"]
    GROQ -->|"Direct text"| REPLY
    REPLY --> TTS["HydroVoicePlugin.speak() (Android TTS)\nwith Web speechSynthesis fallback"]
```

---

## 6. Auto-ADB USB Reverse Listener

`AutoAdbWatcher` (`controllers/extras.py`) runs in `_extras_loop`:
1. Discovers `adb.exe` on `PATH` or `%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe`.
2. Polls `adb devices` every ~3.6 seconds (with `CREATE_NO_WINDOW`).
3. When a newly attached `device` serial appears and `autoAdb` is enabled, automatically executes `adb -s <serial> reverse tcp:8765 tcp:8765`.
4. Broadcasts `adb_status` (`available`, `connected`, `reversed`, `devices`) to both the phone UI and Windows Desktop Console.
