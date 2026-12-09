# VelvetDesk — Phone-to-Laptop Desk Controller & Wireless Second Screen

**VelvetDesk** turns an Android smartphone into an always-on, landscape desk command center, wireless second screen, and voice-activated AI assistant (**Hydro AI**) for your Windows 11/10 laptop.

> **Documentation Suite**
> - **[features.md](./features.md)** — Complete breakdown of every panel, Windows console control, Second Screen mode, and AI capability
> - **[structure.md](./structure.md)** — Annotated repository tree, React component hierarchy, and Windows controller architecture
> - **[implementation.md](./implementation.md)** — Engineering deep-dive with WebSocket protocol schemas, threading model, and sequence flowcharts

---

## System Overview

```mermaid
flowchart LR
    subgraph Android["Android Mobile App (Capacitor + React + TypeScript)"]
        UI["13 Horizontal Desk Panels\n(Landscape + Sticky Immersive)"]
        SEC["Second Screen Canvas\n(Touch, Drag, Pinch-Zoom, Keys)"]
        HV["Hybrid Voice Pipeline\n(Native SpeechRecognizer + Whisper Fallback + TTS)"]
        WS_C["WebSocket Client\n(Wi-Fi LAN or USB 127.0.0.1)"]
    end

    subgraph Bridge["Encrypted Local Transport"]
        WIFI["Local Wi-Fi\nws://<LAN-IP>:8765/ws?token=<PIN>"]
        ADB["USB Tunnel (Auto-ADB)\nadb reverse tcp:8765 tcp:8765"]
    end

    subgraph Windows["Windows Host Service (Python + FastAPI + PyQt6)"]
        SRV["VelvetHostEngine\n(FastAPI + Async WebSocket Loop)"]
        CON["PyQt6 Desktop Console & Tray\n(QR Pair, Ring/Find Phone, AI Config)"]
        CTRL["Windows OS Controllers\n(Media, Audio, Telemetry, Context, Screen, Extras)"]
    end

    UI <--> WS_C
    SEC <--> WS_C
    HV <-->|"Groq Chat + Whisper API (Optional)"| GROQ["Groq Cloud API"]
    WS_C <--> WIFI
    WS_C <--> ADB
    WIFI <--> SRV
    ADB <--> SRV
    SRV <--> CON
    SRV <--> CTRL
```

---

## Quick Start

### 1. Run or Build the Windows Host (`VelvetDesk-Host.exe` / `VelvetDesk-Setup.exe`)

**Prerequisites (for building from source):** Python 3.11+ on Windows 10/11.

```bat
cd windows-host
copy config.example.json config.json
build_exe.bat
build_installer.bat
```

- **`build_exe.bat`** installs dependencies from `windows-host/requirements.txt` and builds `windows-host/dist/VelvetDesk-Host.exe`.
- **`build_installer.bat`** packages the one-click installer `windows-host/dist/VelvetDesk-Setup.exe` (installs to `%LOCALAPPDATA%\Programs\VelvetDesk` with Start Menu/Desktop shortcuts and optional Windows login startup).
- On first launch, `VelvetDesk-Host.exe` creates a unique random 6-digit pairing PIN in `config.json`, displays the frameless splash animation, and docks into the Windows System Tray.

### 2. Build & Install the Android App (`VelvetDesk-Mobile.apk`)

**Prerequisites:** Node.js 18+, JDK 17/21, and Android SDK (`ANDROID_HOME`).

```bat
cd mobile-app
npm install
build_apk.bat
```

- Outputs `mobile-app/android/app/build/outputs/apk/debug/VelvetDesk-Mobile.apk`.
- Install via USB debugging:
  ```bat
  adb install -r mobile-app\android\app\build\outputs\apk\debug\VelvetDesk-Mobile.apk
  ```

### 3. Pair & Connect

```mermaid
sequenceDiagram
    participant Win as Windows Host
    participant Tray as Desktop Console / QR
    participant Phone as VelvetDesk Mobile

    Win->>Win: Generate random 6-digit PIN in config.json
    Win->>Tray: Render QR velvetdesk://pair?ip=...&port=8765&pin=...
    Phone->>Tray: Scan QR (or plug USB for Auto-ADB reverse)
    Phone->>Win: Connect WS ?token=<PIN>
    Win-->>Phone: "hello" full state snapshot (telemetry, media, audio, shortcuts, monitors, AI config)
```

- **Wi-Fi Mode:** Right-click the Windows tray icon -> **Open Desktop Console** -> **Pair & QR** -> Scan QR from the mobile app. (Allow TCP port `8765` in Windows Defender Firewall when prompted.)
- **USB Wired Mode:** Connect your Android phone with USB Debugging enabled. `AutoAdbWatcher` detects the device automatically and runs `adb reverse tcp:8765 tcp:8765`, letting the phone connect over `127.0.0.1:8765`.

---

## Privacy & Security

- **`config.json` is gitignored:** Pairing PINs, custom local paths, and optional Groq API keys stay strictly on your local machine. Use `windows-host/config.example.json` as a clean template.
- **Token-gated WebSocket:** Every WebSocket connection and state query validates the local 6-digit PIN (`close code 4001` on mismatch).
- **Optional AI:** Hydro AI is disabled by default until you supply your own Groq API key in the Windows Desktop Console or mobile settings.
