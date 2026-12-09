import json
import os
import secrets
import socket
import string
import sys
from pathlib import Path
from typing import Any, Dict


def get_base_dir() -> Path:
    """Return directory where config.json lives (next to .exe when frozen)."""
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parent


def generate_pin(length: int = 6) -> str:
    return "".join(secrets.choice(string.digits) for _ in range(length))


DEFAULT_CONFIG: Dict[str, Any] = {
    "host": "0.0.0.0",
    "port": 8765,
    "pin": "",
    "ai": {
        "enabled": False,
        "groqApiKey": "",
        "model": "openai/gpt-oss-120b",
        "voiceWakeup": True,
        "readAloud": True,
        "wakeWords": "hey hydro, hi hydro, hydro",
        "wakeSensitivity": "balanced",
    },
    "autoAdb": True,
    "customShortcuts": {},
    "audioProfiles": [
        {
            "id": "focus",
            "label": "Focus Audio",
            "description": "35% Master · Soft music · DND On",
            "masterVolume": 35,
            "brightness": 70,
            "focusAssist": True,
            "nightDimmer": False,
        },
        {
            "id": "gaming",
            "label": "Gaming Boost",
            "description": "85% Master · 90% Brightness · Unmute",
            "masterVolume": 85,
            "brightness": 90,
            "focusAssist": True,
            "nightDimmer": False,
        },
        {
            "id": "calls",
            "label": "Crystal Calls",
            "description": "65% Master · Mic Live · Balanced Light",
            "masterVolume": 65,
            "brightness": 75,
            "focusAssist": False,
            "nightDimmer": False,
            "unmuteMic": True,
        },
        {
            "id": "night",
            "label": "Late Night",
            "description": "18% Master · 25% Screen · Warm Dimmer",
            "masterVolume": 18,
            "brightness": 25,
            "focusAssist": True,
            "nightDimmer": True,
        },
    ],
    "apps": {
        "chrome": {
            "label": "Chrome",
            "path": "chrome.exe",
            "args": [],
            "url": "",
            "process_names": ["chrome.exe"],
        },
        "terminal": {
            "label": "Terminal",
            "path": "wt.exe",
            "args": [],
            "url": "",
            "process_names": ["windowsterminal.exe", "wt.exe", "cmd.exe", "powershell.exe"],
        },
        "antigravity": {
            "label": "Antigravity",
            "path": os.path.expandvars(r"%LOCALAPPDATA%\Programs\Antigravity\Antigravity.exe"),
            "args": [],
            "url": "",
            "process_names": ["antigravity.exe"],
        },
        "whatsapp": {
            "label": "WhatsApp",
            "path": "whatsapp:",
            "args": [],
            "url": "whatsapp:",
            "process_names": ["whatsapp.exe", "whatsapp.root.exe"],
        },
        "brave": {
            "label": "Brave",
            "path": "brave.exe",
            "args": [],
            "url": "",
            "process_names": ["brave.exe"],
        },
        "gemini": {
            "label": "Gemini",
            "path": "",
            "args": [],
            "url": "https://gemini.google.com",
            "process_names": [],
        },
        "kimi": {
            "label": "Kimi",
            "path": "",
            "args": [],
            "url": "https://kimi.ai",
            "process_names": [],
        },
    },
    "presets": {
        "coding": {
            "label": "Coding Mode",
            "description": "Opens Antigravity, Windows Terminal & YouTube Music",
            "ytMusicUrl": "https://music.youtube.com",
        },
        "study": {
            "label": "Study Mode",
            "description": "Silences notifications, minimizes distractions & starts 25m focus",
            "focusMinutes": 25,
            "closeProcesses": ["discord.exe", "steam.exe", "epicgameslauncher.exe"],
        },
        "meeting": {
            "label": "Meeting Mode",
            "description": "Opens Chrome, sets audio to 70% & unmutes microphone",
            "volume": 70,
        },
    },
}


class ConfigManager:
    def __init__(self) -> None:
        self.config_path = get_base_dir() / "config.json"
        self.data: Dict[str, Any] = {}
        self.load()

    def load(self) -> Dict[str, Any]:
        if self.config_path.exists():
            try:
                raw = json.loads(self.config_path.read_text(encoding="utf-8"))
            except Exception:
                raw = {}
        else:
            raw = {}

        merged = json.loads(json.dumps(DEFAULT_CONFIG))
        self._deep_merge(merged, raw)

        if not merged.get("pin"):
            merged["pin"] = generate_pin()

        # Migrate deprecated/inaccessible default model string automatically
        if merged.get("ai", {}).get("model") == "llama-3.3-70b-versatile":
            merged["ai"]["model"] = "openai/gpt-oss-120b"

        self.data = merged
        self.save()
        return self.data

    def save(self) -> None:
        try:
            self.config_path.write_text(
                json.dumps(self.data, indent=2), encoding="utf-8"
            )
        except Exception:
            pass

    def regenerate_pin(self) -> str:
        self.data["pin"] = generate_pin()
        self.save()
        return self.data["pin"]

    @property
    def port(self) -> int:
        return int(self.data.get("port", 8765))

    @property
    def host(self) -> str:
        return str(self.data.get("host", "0.0.0.0"))

    @property
    def pin(self) -> str:
        return str(self.data.get("pin", ""))

    @staticmethod
    def _deep_merge(base: Dict[str, Any], override: Dict[str, Any]) -> None:
        for k, v in override.items():
            if isinstance(v, dict) and isinstance(base.get(k), dict):
                ConfigManager._deep_merge(base[k], v)
            else:
                base[k] = v


def get_local_ip() -> str:
    """Best-effort LAN IPv4 address for QR pairing."""
    candidates = []
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.settimeout(0.5)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        if ip and not ip.startswith("127."):
            return ip
    except Exception:
        pass

    try:
        hostname = socket.gethostname()
        for info in socket.getaddrinfo(hostname, None, socket.AF_INET):
            addr = info[4][0]
            if not addr.startswith("127."):
                candidates.append(addr)
    except Exception:
        pass

    return candidates[0] if candidates else "127.0.0.1"
