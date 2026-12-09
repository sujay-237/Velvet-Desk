# VelvetDesk — Features Guide

VelvetDesk spans **13 horizontal landscape panels** on Android plus a **3-tab Windows Desktop Console** for bidirectional control.

```mermaid
mindmap
  root((VelvetDesk))
    Desk Command Panels
      Ambient Desk Clock
      Quick App Launcher & Presets
      YT Music Media Deck
      Context-Aware & Custom Macros
    System & Focus
      Live Telemetry
      Hourglass & Focus Assist
      Per-App Mixer & Output Switcher
      Display Brightness & Wi-Fi/BT
      Power, Caffeine & Task Manager
      AMOLED Night Dimmer
    Display & Input
      Trackpad, Scrubber & Numpad
      Second Screen & Window Cast
    Sync & Intelligence
      Two-Way Clipboard Sync
      Windows Notification Mirror
      Auto-ADB USB Tunnel
      Hydro AI (Groq + Voice Wakeup)
    Windows Desktop Console
      Find/Ring/Vibrate Phone
      Push Links & Clipboard
      Remote Panel Switcher
      AI Key & Wake Settings
```

---

## 1. Mobile Desk Panels (13 Horizontal Views)

| # | Panel | Highlights |
|---|---|---|
| **1** | **Clock** | Editorial serif time/date, live connection badge, active Windows app pill, and subtle OLED pixel shift. |
| **2** | **Launcher** | One-tap launch/focus for Chrome, Terminal, Antigravity, WhatsApp, Brave, Gemini, and Kimi, plus **Coding**, **Study**, and **Meeting** workspace routines. |
| **3** | **YT Music** | Live Windows SMTC metadata & album art, play/pause, previous/next, and interactive timeline scrubbing. |
| **4** | **Shortcuts** | Automatically swaps tiles based on the active Windows window (Chrome, Brave, YouTube Music, Antigravity IDE, Terminal, WhatsApp, Desktop) **+ Custom Macro Deck Builder** to create your own hotkeys, URLs, typed snippets, or shell commands per app or globally. |
| **5** | **Telemetry** | 1 Hz updates for CPU %, CPU/GPU temperatures, RAM usage (GB & %), Upload/Download KB/s, and Battery % / charging state. |
| **6** | **Hourglass** | Real-time HTML5 Canvas hourglass with sand physics, presets (`5m`, `15m`, `25m`, `45m`), flip-to-restart, and automatic Windows Focus Assist (Do Not Disturb) linking. |
| **7** | **Mixer** | Master volume & per-app audio faders (`pycaw`) with `-` / `+` buttons, mute toggles, and one-tap Windows audio output switching (Speakers, Headphones, Bluetooth). |
| **8** | **Display & Net** | Hardware brightness slider (`-` / `+` & `25/40/60/80/100%` presets) + live Wi-Fi & Bluetooth radio toggles, active network scans, and device pairing/connection. |
| **9** | **Power & Tasks** | **Caffeine Keep-Awake**, hold-to-confirm Lock / Sleep / Restart, and live top CPU/RAM Process Manager with terminate action. |
| **10** | **Trackpad** | Multi-mode input: relative touchpad (tap, 2-finger scroll, right-click), rotary media scrubber, and macro numpad. |
| **11** | **2nd Screen** | 100% immersive fullscreen wireless monitor streaming **or Window Cast** (cast any single app window as an extended workspace), touch clicks, drag, 2-finger pinch zoom & scroll, plus floating Windows keyboard. |
| **12** | **Sync & Alerts** | Two-way Windows <-> Phone clipboard sync, Windows Toast Notification mirroring (`Focus App` / `Dismiss`), Audio & Display snapshots (`Focus`, `Gaming`, `Calls`, `Night`), AMOLED Night Dimmer, and USB Auto-ADB status. |
| **13** | **Hydro AI** | Optional Groq assistant with `"Hey Hydro"` / `"Hi Hydro"` voice wakeup, custom wake phrases & sensitivity (`Low` / `Balanced` / `High`), TTS read-aloud, and full tool-calling control over all laptop features. |

### Always-Accessible Top Bar
- **Panel Jumper:** Jump directly to any of the 13 panels from a single overlay grid.
- **Meeting Panic Bar:** Instant **Mic Mute**, **Camera Toggle**, and **System Deafen** (`#2E6F40` Live / `#B8293D` Muted).
- **Quick Controls:** **Hydro Voice Mic**, **AMOLED Night Dimmer**, **Keep Screen Awake**, and **Pair / QR Modal**.

---

## 2. Windows Desktop Console & System Tray

Right-click the Windows tray icon or choose **Open Desktop Console** for full laptop-to-phone control:
- **Mobile Remote Tab:** Live phone battery %, charging indicator, active panel readout, **Ring / Find Phone** (plays chime + vibrates), **Vibrate**, **Toggle Dock Awake**, push text/links/clipboard to phone, and a 10-button remote panel switcher.
- **Pair & QR Tab:** Live QR code, LAN WebSocket URI, PIN copy/regeneration, manual **Run ADB Reverse**, and **Auto-ADB USB Reverse** toggle.
- **Hydro AI & Host Tab:** Enable/disable Hydro AI, add/hide/remove Groq API key, select Groq model, customize wake phrases & sensitivity, and toggle Caffeine / Focus Assist / `config.json`.
