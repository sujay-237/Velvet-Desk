# VelvetDesk — Project Structure

```text
Velvet Desk/
├── README.md                              # Setup, pairing & architecture overview
├── features.md                            # User-facing feature catalog
├── structure.md                           # Codebase structure & module relationships
├── implementation.md                      # Technical internals, protocol & flowcharts
├── .gitignore                             # Excludes config.json, keys, binaries & build caches
│
├── shared/
│   └── protocol.md                        # WebSocket JSON contract reference
│
├── windows-host/                          # Windows background service, tray & installer
│   ├── main.py                            # App entry point, QtBridge & uvicorn lifecycle
│   ├── server.py                          # VelvetHostEngine (FastAPI + WS + polling loops)
│   ├── config.py                          # ConfigManager, schema defaults & LAN IP helper
│   ├── config.example.json                # Sanitized configuration template (no secrets)
│   ├── desktop_console.py                 # PyQt6 3-tab Desktop Control Console
│   ├── splash_window.py                   # 2.0s frameless launch splash animation
│   ├── qr_popup.py                        # Lightweight QR pairing dialog
│   ├── tray.py                            # pystray tray menu & icon generator
│   ├── installer.py                       # PyQt6 Windows installer & uninstaller generator
│   ├── make_icon.py                       # Generates multi-size VelvetDesk .ico crest
│   ├── requirements.txt                   # Python package dependencies
│   ├── build_exe.bat                      # Builds dist/VelvetDesk-Host.exe via PyInstaller
│   ├── build_installer.bat                # Builds dist/VelvetDesk-Setup.exe via PyInstaller
│   └── controllers/
│       ├── __init__.py
│       ├── audio.py                       # Master volume, per-app sessions & endpoint switching (pycaw)
│       ├── context.py                     # Foreground window tracking, UWP unwrap, SendInput & custom macros
│       ├── extras.py                      # ClipboardSync, UserNotificationListener, AutoAdbWatcher, profiles
│       ├── launcher.py                    # App executable resolution & window focus management
│       ├── media.py                       # Windows SMTC media control & album art (WinRT)
│       ├── panic.py                       # Global mic mute, camera hotkey & instant deafen
│       ├── screen.py                      # Monitor capture (mss), Window Cast (PrintWindow) & touch/key input
│       ├── system_ctrl.py                 # Wi-Fi/BT radios (WinRT/netsh), brightness, processes & power
│       └── telemetry.py                   # CPU, temps (WMI), RAM, disk/net throughput & battery
│
└── mobile-app/                            # React + Tailwind + Capacitor Android project
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts
    ├── tailwind.config.js
    ├── capacitor.config.ts
    ├── build_apk.bat                      # Vite build -> Capacitor sync -> Gradle debug APK
    ├── android/
    │   ├── build.gradle
    │   ├── variables.gradle               # minSdk 23, targetSdk 35, compileSdk 36
    │   └── app/
    │       ├── build.gradle
    │       └── src/main/
    │           ├── AndroidManifest.xml    # Mic, Camera, Vibrate & RecognitionService/TTS <queries>
    │           └── java/com/velvetdesk/mobile/
    │               ├── MainActivity.java      # Immersive sticky mode, WebView perms & plugin registration
    │               └── HydroVoicePlugin.java  # Native Android SpeechRecognizer & TextToSpeech bridge
    └── src/
        ├── main.tsx
        ├── index.css
        ├── App.tsx                        # Main deck container, top bar, Night Dimmer & WS handlers
        ├── types/
        │   └── protocol.ts                # Shared TypeScript interfaces matching WS payloads
        ├── plugins/
        │   └── hydroVoice.ts              # Capacitor TypeScript wrapper for HydroVoicePlugin
        ├── hooks/
        │   ├── useVelvetSocket.ts         # Auto-reconnecting WS state store & AI config persistence
        │   └── useHydroVoice.ts           # Native SpeechRecognizer + Whisper VAD fallback orchestrator
        └── components/
            ├── AmbientClock.tsx
            ├── AudioMixerPanel.tsx
            ├── DynamicShortcuts.tsx       # Context profiles + Custom Macro Deck Builder
            ├── HourglassTimer.tsx
            ├── HydroAiPanel.tsx           # Groq chat UI, tool execution & voice/model settings
            ├── MediaPlayerCard.tsx
            ├── MeetingPanicBar.tsx
            ├── MobileSplash.tsx
            ├── NetworkPanel.tsx
            ├── PairingModal.tsx           # QR scanner + LAN/USB manual setup
            ├── PomodoroRing.tsx
            ├── PowerAndTrackpad.tsx
            ├── QuickLauncher.tsx
            ├── SecondScreenPanel.tsx      # 100% fullscreen monitor/Window Cast + touch/pinch/keys
            ├── SyncAndAlertsPanel.tsx     # Clipboard sync, Windows alerts, presets & Auto-ADB
            ├── SystemControlsPanel.tsx
            ├── TaskManagerPanel.tsx
            ├── TelemetryPanel.tsx
            └── WorkspacePresets.tsx
```

---

## Module Dependency Architecture

```mermaid
flowchart TB
    subgraph Mobile["mobile-app/src"]
        APP["App.tsx"] --> HOOK_WS["useVelvetSocket.ts"]
        APP --> HOOK_VOICE["useHydroVoice.ts"]
        HOOK_VOICE --> PLUGIN_TS["plugins/hydroVoice.ts"]
        APP --> PANELS["13 Panel Components\n(Clock, Shortcuts, Screen, Sync, HydroAI, ...)"]
        PLUGIN_TS <-->|"Capacitor Bridge"| JAVA_VOICE["HydroVoicePlugin.java\n& MainActivity.java"]
    end

    subgraph Host["windows-host"]
        MAIN["main.py\n(PyQt6 Event Loop)"] --> TRAY["tray.py & desktop_console.py"]
        MAIN --> ENGINE["server.py\n(VelvetHostEngine / FastAPI)"]
        ENGINE --> C_CTX["controllers/context.py"]
        ENGINE --> C_SCR["controllers/screen.py"]
        ENGINE --> C_EXT["controllers/extras.py"]
        ENGINE --> C_AUD["controllers/audio.py & panic.py"]
        ENGINE --> C_SYS["controllers/system_ctrl.py & telemetry.py & media.py"]
        C_SCR --> C_CTX
        C_EXT --> C_CTX
    end

    HOOK_WS <-->|"WebSocket JSON (port 8765)"| ENGINE
```
