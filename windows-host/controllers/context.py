import ctypes
import subprocess
import time
import uuid
import webbrowser
from ctypes import wintypes
from typing import Any, Dict, List

import psutil

from controllers.launcher import LauncherController, focus_process_window

try:
    import win32con
    import win32gui
    import win32process
except Exception:
    win32con = None
    win32gui = None
    win32process = None


INPUT_KEYBOARD = 1
KEYEVENTF_EXTENDEDKEY = 0x0001
KEYEVENTF_KEYUP = 0x0002
KEYEVENTF_UNICODE = 0x0004
KEYEVENTF_SCANCODE = 0x0008

EXTENDED_VKS = {0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2D, 0x2E, 0x5B, 0x5C, 0x6F}


class KEYBDINPUT(ctypes.Structure):
    _fields_ = [
        ("wVk", wintypes.WORD),
        ("wScan", wintypes.WORD),
        ("dwFlags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ctypes.c_size_t),
    ]


class _INPUT_UNION(ctypes.Union):
    _fields_ = [("ki", KEYBDINPUT), ("padding", ctypes.c_ubyte * 24)]


class INPUT(ctypes.Structure):
    _fields_ = [("type", wintypes.DWORD), ("union", _INPUT_UNION)]


VK_MAP = {
    "ctrl": 0x11,
    "control": 0x11,
    "shift": 0x10,
    "alt": 0x12,
    "win": 0x5B,
    "enter": 0x0D,
    "return": 0x0D,
    "tab": 0x09,
    "esc": 0x1B,
    "escape": 0x1B,
    "space": 0x20,
    "backspace": 0x08,
    "del": 0x2E,
    "delete": 0x2E,
    "home": 0x24,
    "end": 0x23,
    "pgup": 0x21,
    "pgdn": 0x22,
    "backslash": 0xDC,
    "oem_5": 0xDC,
    "backtick": 0xC0,
    "`": 0xC0,
    "equal": 0xBB,
    "=": 0xBB,
    "plus": 0xBB,
    "+": 0xBB,
    "minus": 0xBD,
    "-": 0xBD,
    "slash": 0xBF,
    "/": 0xBF,
    "comma": 0xBC,
    ",": 0xBC,
    "period": 0xBE,
    ".": 0xBE,
    "f1": 0x70,
    "f2": 0x71,
    "f3": 0x72,
    "f4": 0x73,
    "f5": 0x74,
    "f6": 0x75,
    "f7": 0x76,
    "f8": 0x77,
    "f9": 0x78,
    "f10": 0x79,
    "f11": 0x7A,
    "f12": 0x7B,
    "up": 0x26,
    "down": 0x28,
    "left": 0x25,
    "right": 0x27,
    "playpause": 0xB3,
    "next": 0xB0,
    "prev": 0xB1,
    "volup": 0xAF,
    "voldown": 0xAE,
    "volmute": 0xAD,
}


def _force_foreground_window(hwnd: int) -> bool:
    """Reliably bring a target HWND to foreground even from a background tray host."""
    if not hwnd or win32gui is None or win32con is None:
        return False
    user32 = ctypes.windll.user32
    kernel32 = ctypes.windll.kernel32
    try:
        if win32gui.IsIconic(hwnd):
            win32gui.ShowWindow(hwnd, win32con.SW_RESTORE)

        fg_hwnd = user32.GetForegroundWindow()
        if fg_hwnd == hwnd:
            return True

        cur_tid = kernel32.GetCurrentThreadId()
        fg_tid = user32.GetWindowThreadProcessId(fg_hwnd, None) if fg_hwnd else 0
        target_tid = user32.GetWindowThreadProcessId(hwnd, None)

        attached_fg = False
        attached_target = False
        try:
            if fg_tid and fg_tid != cur_tid:
                attached_fg = bool(user32.AttachThreadInput(cur_tid, fg_tid, True))
            if target_tid and target_tid != cur_tid:
                attached_target = bool(user32.AttachThreadInput(cur_tid, target_tid, True))

            user32.AllowSetForegroundWindow(0xFFFFFFFF)
            user32.BringWindowToTop(hwnd)
            win32gui.SetForegroundWindow(hwnd)
        finally:
            if attached_fg:
                user32.AttachThreadInput(cur_tid, fg_tid, False)
            if attached_target:
                user32.AttachThreadInput(cur_tid, target_tid, False)

        time.sleep(0.04)
        return True
    except Exception:
        try:
            win32gui.SetForegroundWindow(hwnd)
            time.sleep(0.04)
            return True
        except Exception:
            return False


def _is_usable_top_window(hwnd: int) -> bool:
    if win32gui is None or win32con is None:
        return False
    if not win32gui.IsWindowVisible(hwnd):
        return False
    title = win32gui.GetWindowText(hwnd) or ""
    if not title.strip():
        return False
    if "velvetdesk" in title.lower():
        return False
    ex_style = win32gui.GetWindowLong(hwnd, win32con.GWL_EXSTYLE)
    if ex_style & win32con.WS_EX_TOOLWINDOW:
        return False
    return True


def _focus_window_by_title(substr: str) -> bool:
    if win32gui is None:
        return False
    target = substr.lower()
    found: List[int] = []

    def enum_cb(hwnd: int, _: Any) -> None:
        if not _is_usable_top_window(hwnd):
            return
        t = (win32gui.GetWindowText(hwnd) or "").lower()
        if target in t:
            found.append(hwnd)

    try:
        win32gui.EnumWindows(enum_cb, None)
    except Exception:
        return False
    return _force_foreground_window(found[0]) if found else False


def _focus_process_top_window(process_names: List[str]) -> bool:
    if win32gui is None or win32process is None:
        return False
    targets = {p.lower() for p in process_names}
    found: List[int] = []

    def enum_cb(hwnd: int, _: Any) -> None:
        if not _is_usable_top_window(hwnd):
            return
        try:
            _, pid = win32process.GetWindowThreadProcessId(hwnd)
            if pid:
                name = psutil.Process(pid).name().lower()
                if name in targets:
                    found.append(hwnd)
        except Exception:
            pass

    try:
        win32gui.EnumWindows(enum_cb, None)
    except Exception:
        return False
    return _force_foreground_window(found[0]) if found else False


def send_hotkey(combo: str) -> None:
    """Send reliable keyboard shortcuts via Win32 SendInput with scan codes and 20ms hold."""
    parts = [p.strip().lower() for p in combo.split("+") if p.strip()]
    vks: List[int] = []
    for part in parts:
        if part in VK_MAP:
            vks.append(VK_MAP[part])
        elif len(part) == 1:
            if "a" <= part <= "z" or "0" <= part <= "9":
                vks.append(ord(part.upper()))
            else:
                res = ctypes.windll.user32.VkKeyScanW(ord(part))
                if res != -1:
                    vks.append(res & 0xFF)
    if not vks:
        return

    user32 = ctypes.windll.user32
    downs: List[INPUT] = []
    for vk in vks:
        scan = user32.MapVirtualKeyW(vk, 0)
        flags = KEYEVENTF_EXTENDEDKEY if vk in EXTENDED_VKS else 0
        inp = INPUT(type=INPUT_KEYBOARD)
        inp.union.ki = KEYBDINPUT(wVk=vk, wScan=scan, dwFlags=flags, time=0, dwExtraInfo=0)
        downs.append(inp)

    ups: List[INPUT] = []
    for vk in reversed(vks):
        scan = user32.MapVirtualKeyW(vk, 0)
        flags = KEYEVENTF_KEYUP | (KEYEVENTF_EXTENDEDKEY if vk in EXTENDED_VKS else 0)
        inp = INPUT(type=INPUT_KEYBOARD)
        inp.union.ki = KEYBDINPUT(wVk=vk, wScan=scan, dwFlags=flags, time=0, dwExtraInfo=0)
        ups.append(inp)

    arr_down = (INPUT * len(downs))(*downs)
    user32.SendInput(len(downs), arr_down, ctypes.sizeof(INPUT))
    time.sleep(0.022)
    arr_up = (INPUT * len(ups))(*ups)
    user32.SendInput(len(ups), arr_up, ctypes.sizeof(INPUT))


def type_text(text: str) -> None:
    """Type arbitrary Unicode text cleanly into the focused Windows window."""
    if not text:
        return
    user32 = ctypes.windll.user32
    events: List[INPUT] = []
    for ch in text:
        if ch == "\n":
            send_hotkey("enter")
            continue
        code = ord(ch)
        down = INPUT(type=INPUT_KEYBOARD)
        down.union.ki = KEYBDINPUT(wVk=0, wScan=code, dwFlags=KEYEVENTF_UNICODE, time=0, dwExtraInfo=0)
        up = INPUT(type=INPUT_KEYBOARD)
        up.union.ki = KEYBDINPUT(
            wVk=0, wScan=code, dwFlags=KEYEVENTF_UNICODE | KEYEVENTF_KEYUP, time=0, dwExtraInfo=0
        )
        events.extend([down, up])
    if events:
        arr = (INPUT * len(events))(*events)
        user32.SendInput(len(events), arr, ctypes.sizeof(INPUT))


PROFILES: Dict[str, Dict[str, Any]] = {
    "chrome": {
        "profileId": "chrome",
        "appName": "Google Chrome",
        "shortcuts": [
            {"id": "youtube", "label": "YouTube", "icon": "youtube", "kind": "browser_url", "payload": "https://youtube.com"},
            {"id": "chess", "label": "Chess.com", "icon": "crown", "kind": "browser_url", "payload": "https://chess.com"},
            {"id": "gemini", "label": "Gemini", "icon": "sparkles", "kind": "browser_url", "payload": "https://gemini.google.com"},
            {"id": "chatgpt", "label": "ChatGPT", "icon": "message-square", "kind": "browser_url", "payload": "https://chatgpt.com"},
            {"id": "kimi", "label": "Kimi.ai", "icon": "compass", "kind": "browser_url", "payload": "https://kimi.ai"},
            {"id": "incognito", "label": "Incognito Window", "icon": "eye-off", "kind": "chrome_incognito", "payload": "ctrl+shift+n"},
        ],
    },
    "brave": {
        "profileId": "brave",
        "appName": "Brave Browser",
        "shortcuts": [
            {"id": "youtube", "label": "YouTube", "icon": "youtube", "kind": "browser_url", "payload": "https://youtube.com"},
            {"id": "gemini", "label": "Gemini", "icon": "sparkles", "kind": "browser_url", "payload": "https://gemini.google.com"},
            {"id": "chatgpt", "label": "ChatGPT", "icon": "message-square", "kind": "browser_url", "payload": "https://chatgpt.com"},
            {"id": "kimi", "label": "Kimi.ai", "icon": "compass", "kind": "browser_url", "payload": "https://kimi.ai"},
            {"id": "reopen_tab", "label": "Reopen Closed Tab", "icon": "plus", "kind": "browser_hotkey", "payload": "brave|ctrl+shift+t"},
            {"id": "brave_private", "label": "Private Window", "icon": "eye-off", "kind": "brave_private", "payload": "ctrl+shift+n"},
        ],
    },
    "antigravity": {
        "profileId": "antigravity",
        "appName": "Antigravity IDE",
        "shortcuts": [
            {"id": "cmd_palette", "label": "Command Palette", "icon": "terminal", "kind": "app_hotkey", "payload": "antigravity|ctrl+shift+p"},
            {"id": "toggle_term", "label": "Toggle Terminal", "icon": "square-terminal", "kind": "app_hotkey", "payload": "antigravity|ctrl+backtick"},
            {"id": "format_doc", "label": "Format File", "icon": "wand", "kind": "app_hotkey", "payload": "antigravity|shift+alt+f"},
            {"id": "run_task", "label": "Run / Debug", "icon": "play", "kind": "app_hotkey", "payload": "antigravity|f5"},
            {"id": "quick_open", "label": "Quick Open", "icon": "search", "kind": "app_hotkey", "payload": "antigravity|ctrl+p"},
            {"id": "save_all", "label": "Save File", "icon": "save", "kind": "app_hotkey", "payload": "antigravity|ctrl+s"},
        ],
    },
    "terminal": {
        "profileId": "terminal",
        "appName": "Windows Terminal",
        "shortcuts": [
            {"id": "split_pane", "label": "Split Pane", "icon": "columns", "kind": "app_hotkey", "payload": "terminal|alt+shift+d"},
            {"id": "new_tab", "label": "New Tab", "icon": "plus", "kind": "app_hotkey", "payload": "terminal|ctrl+shift+t"},
            {"id": "clear", "label": "Clear Screen", "icon": "eraser", "kind": "app_hotkey", "payload": "terminal|ctrl+l"},
            {"id": "interrupt", "label": "Interrupt (Ctrl+C)", "icon": "octagon-x", "kind": "app_hotkey", "payload": "terminal|ctrl+c"},
            {"id": "close_pane", "label": "Close Pane", "icon": "x", "kind": "app_hotkey", "payload": "terminal|ctrl+shift+w"},
            {"id": "find", "label": "Find in Buffer", "icon": "search", "kind": "app_hotkey", "payload": "terminal|ctrl+shift+f"},
        ],
    },
    "ytmusic": {
        "profileId": "ytmusic",
        "appName": "YouTube Music",
        "shortcuts": [
            {"id": "like", "label": "Like Track", "icon": "thumbs-up", "kind": "ytm_hotkey", "payload": "shift+equal"},
            {"id": "repeat", "label": "Toggle Repeat", "icon": "repeat", "kind": "ytm_hotkey", "payload": "r"},
            {"id": "shuffle", "label": "Shuffle Queue", "icon": "shuffle", "kind": "ytm_hotkey", "payload": "s"},
            {"id": "mute_player", "label": "Mute Player", "icon": "volume-x", "kind": "ytm_hotkey", "payload": "m"},
            {"id": "search_ytm", "label": "Search Music", "icon": "search", "kind": "ytm_hotkey", "payload": "slash"},
            {"id": "mini_player", "label": "Mini Player", "icon": "minimize", "kind": "ytm_hotkey", "payload": "i"},
        ],
    },
    "whatsapp": {
        "profileId": "whatsapp",
        "appName": "WhatsApp",
        "shortcuts": [
            {"id": "wa_search", "label": "Search Chats", "icon": "search", "kind": "app_hotkey", "payload": "whatsapp|ctrl+f"},
            {"id": "wa_new", "label": "New Chat", "icon": "plus", "kind": "app_hotkey", "payload": "whatsapp|ctrl+n"},
            {"id": "wa_archive", "label": "Archive Chat", "icon": "save", "kind": "app_hotkey", "payload": "whatsapp|ctrl+e"},
            {"id": "wa_unread", "label": "Mark Unread", "icon": "message-square", "kind": "app_hotkey", "payload": "whatsapp|ctrl+shift+u"},
            {"id": "wa_mute", "label": "Mute Chat", "icon": "volume-x", "kind": "app_hotkey", "payload": "whatsapp|ctrl+shift+m"},
            {"id": "wa_next", "label": "Next Chat", "icon": "columns", "kind": "app_hotkey", "payload": "whatsapp|ctrl+tab"},
        ],
    },
    "default": {
        "profileId": "default",
        "appName": "Desktop Workspace",
        "shortcuts": [
            {"id": "youtube", "label": "YouTube", "icon": "youtube", "kind": "url", "payload": "https://youtube.com"},
            {"id": "gemini", "label": "Gemini", "icon": "sparkles", "kind": "url", "payload": "https://gemini.google.com"},
            {"id": "kimi", "label": "Kimi.ai", "icon": "compass", "kind": "url", "payload": "https://kimi.ai"},
            {"id": "task_view", "label": "Task View", "icon": "layout-grid", "kind": "hotkey", "payload": "win+tab"},
            {"id": "screenshot", "label": "Snipping Tool", "icon": "scissors", "kind": "hotkey", "payload": "win+shift+s"},
            {"id": "minimize_all", "label": "Show Desktop", "icon": "monitor", "kind": "hotkey", "payload": "win+d"},
        ],
    },
}

PROCESS_MAP: Dict[str, List[str]] = {
    "brave": ["brave.exe"],
    "chrome": ["chrome.exe", "msedge.exe"],
    "antigravity": ["antigravity.exe", "code.exe", "cursor.exe"],
    "terminal": ["windowsterminal.exe", "wt.exe", "powershell.exe", "pwsh.exe", "cmd.exe"],
    "whatsapp": ["whatsapp.exe", "whatsapp.root.exe"],
}


class ContextController:
    """Tracks focused Windows foreground windows and runs context-aware & custom shortcuts."""

    def __init__(self, launcher: LauncherController, config_manager: Any) -> None:
        self.launcher = launcher
        self.cfg = config_manager
        self._last_non_velvet: Dict[str, str] = {"processName": "", "windowTitle": ""}

    def get_active_window_info(self) -> Dict[str, str]:
        if win32gui is None or win32process is None:
            return {"processName": "", "windowTitle": ""}
        try:
            hwnd = win32gui.GetForegroundWindow()
            if not hwnd:
                return self._last_non_velvet
            title = win32gui.GetWindowText(hwnd) or ""
            _, pid = win32process.GetWindowThreadProcessId(hwnd)
            proc_name = ""
            if pid:
                try:
                    proc_name = psutil.Process(pid).name().lower()
                except Exception:
                    pass

            if proc_name == "applicationframehost.exe":
                child_procs: List[str] = []

                def child_cb(chwnd: int, _: Any) -> None:
                    try:
                        _, cpid = win32process.GetWindowThreadProcessId(chwnd)
                        if cpid and cpid != pid:
                            cname = psutil.Process(cpid).name().lower()
                            if cname != "applicationframehost.exe":
                                child_procs.append(cname)
                    except Exception:
                        pass

                try:
                    win32gui.EnumChildWindows(hwnd, child_cb, None)
                    if child_procs:
                        proc_name = child_procs[0]
                except Exception:
                    pass

            if "velvetdesk" in proc_name or "velvetdesk" in title.lower():
                return self._last_non_velvet

            info = {"processName": proc_name, "windowTitle": title}
            self._last_non_velvet = info
            return info
        except Exception:
            return self._last_non_velvet

    def get_snapshot(self) -> Dict[str, Any]:
        info = self.get_active_window_info()
        proc = info["processName"]
        title = info["windowTitle"]
        low_title = title.lower()

        if "youtube music" in low_title or "music.youtube" in low_title:
            prof = PROFILES["ytmusic"]
        elif proc == "brave.exe" or " - brave" in low_title:
            prof = PROFILES["brave"]
        elif proc in ("chrome.exe", "msedge.exe") or " - google chrome" in low_title:
            prof = PROFILES["chrome"]
        elif proc in ("antigravity.exe", "code.exe", "cursor.exe"):
            prof = PROFILES["antigravity"]
        elif proc in ("windowsterminal.exe", "wt.exe", "powershell.exe", "pwsh.exe", "cmd.exe"):
            prof = PROFILES["terminal"]
        elif "whatsapp" in proc or "whatsapp" in low_title:
            prof = PROFILES["whatsapp"]
        else:
            prof = PROFILES["default"]

        pid = prof["profileId"]
        custom_map = self.cfg.data.get("customShortcuts", {})
        extra_profile = [
            {**item, "custom": True, "profileId": pid}
            for item in custom_map.get(pid, [])
        ]
        extra_global = [
            {**item, "custom": True, "profileId": "global"}
            for item in custom_map.get("global", [])
        ]

        return {
            "profileId": pid,
            "appName": prof["appName"],
            "processName": proc or "explorer.exe",
            "windowTitle": title or "Windows Desktop",
            "shortcuts": [*prof["shortcuts"], *extra_profile, *extra_global],
        }

    def save_custom_shortcut(
        self,
        profile_id: str,
        label: str,
        kind: str,
        payload: str,
        icon: str = "sparkles",
    ) -> Dict[str, Any]:
        clean_profile = profile_id if profile_id in PROFILES or profile_id == "global" else "global"
        custom_map = self.cfg.data.setdefault("customShortcuts", {})
        bucket = custom_map.setdefault(clean_profile, [])
        item = {
            "id": f"custom_{uuid.uuid4().hex[:8]}",
            "label": label.strip()[:28] or "Macro",
            "icon": icon or "sparkles",
            "kind": kind,
            "payload": payload.strip(),
        }
        bucket.append(item)
        self.cfg.save()
        return {"ok": True, "message": f"Added '{item['label']}' to {clean_profile}", "item": item}

    def delete_custom_shortcut(self, profile_id: str, shortcut_id: str) -> Dict[str, Any]:
        custom_map = self.cfg.data.setdefault("customShortcuts", {})
        removed = False
        for target_key in [profile_id, "global", *PROFILES.keys()]:
            if target_key in custom_map:
                before = len(custom_map[target_key])
                custom_map[target_key] = [
                    x for x in custom_map[target_key] if x.get("id") != shortcut_id
                ]
                if len(custom_map[target_key]) != before:
                    removed = True
        if removed:
            self.cfg.save()
        return {"ok": removed, "message": "Removed custom shortcut" if removed else "Not found"}

    def _open_in_active_browser(self, url: str) -> str:
        info = self.get_active_window_info()
        proc = info.get("processName", "")
        title_low = info.get("windowTitle", "").lower()

        is_brave = proc == "brave.exe" or " - brave" in title_low
        is_chrome = proc == "chrome.exe" or " - google chrome" in title_low

        if is_brave:
            _focus_process_top_window(["brave.exe"])
            exe = self.launcher._resolve_executable(
                "brave",
                self.cfg.data.get("apps", {}).get("brave", {}).get("path", "brave.exe"),
            )
            if exe:
                subprocess.Popen([exe, url], close_fds=True)
                return "Brave"
        elif is_chrome:
            _focus_process_top_window(["chrome.exe"])
            exe = self.launcher._resolve_executable(
                "chrome",
                self.cfg.data.get("apps", {}).get("chrome", {}).get("path", "chrome.exe"),
            )
            if exe:
                subprocess.Popen([exe, url], close_fds=True)
                return "Chrome"
        webbrowser.open(url, new=2)
        return "Browser"

    def trigger_shortcut(self, kind: str, payload: str) -> Dict[str, Any]:
        try:
            if kind == "url":
                webbrowser.open(payload, new=2)
                return {"ok": True, "message": f"Opened {payload}"}

            if kind == "browser_url":
                browser = self._open_in_active_browser(payload)
                return {"ok": True, "message": f"Opened in {browser}"}

            if kind == "browser_hotkey":
                target, keys = payload.split("|", 1) if "|" in payload else ("brave", payload)
                _focus_process_top_window(PROCESS_MAP.get(target, ["brave.exe", "chrome.exe"]))
                send_hotkey(keys)
                return {"ok": True, "message": f"{target.title()}: {keys.upper()}"}

            if kind == "app_hotkey":
                target, keys = payload.split("|", 1) if "|" in payload else ("", payload)
                procs = PROCESS_MAP.get(target, [])
                if procs:
                    _focus_process_top_window(procs)
                send_hotkey(keys)
                return {"ok": True, "message": f"Sent {keys.upper()}"}

            if kind == "chrome_incognito":
                focused = _focus_process_top_window(["chrome.exe"])
                if focused:
                    send_hotkey("ctrl+shift+n")
                else:
                    chrome_exe = self.launcher._resolve_executable(
                        "chrome",
                        self.cfg.data.get("apps", {}).get("chrome", {}).get("path", "chrome.exe"),
                    )
                    if chrome_exe:
                        subprocess.Popen([chrome_exe, "--incognito"])
                    else:
                        subprocess.Popen(["cmd", "/c", "start", "chrome", "--incognito"])
                return {"ok": True, "message": "Opened Chrome Incognito"}

            if kind == "brave_private":
                focused = _focus_process_top_window(["brave.exe"])
                if focused:
                    send_hotkey("ctrl+shift+n")
                else:
                    brave_exe = self.launcher._resolve_executable(
                        "brave",
                        self.cfg.data.get("apps", {}).get("brave", {}).get("path", "brave.exe"),
                    )
                    if brave_exe:
                        subprocess.Popen([brave_exe, "--incognito"])
                    else:
                        subprocess.Popen(["cmd", "/c", "start", "brave", "--incognito"])
                return {"ok": True, "message": "Opened Brave Private Window"}

            if kind == "ytm_hotkey":
                focused = _focus_window_by_title("YouTube Music")
                if not focused:
                    _focus_process_top_window(["brave.exe", "chrome.exe", "msedge.exe"])
                send_hotkey(payload)
                return {"ok": True, "message": f"YT Music: {payload.upper()}"}

            if kind == "text":
                type_text(payload)
                return {"ok": True, "message": "Typed macro text"}

            if kind == "command":
                subprocess.Popen(
                    payload,
                    shell=True,
                    creationflags=subprocess.CREATE_NO_WINDOW,
                )
                return {"ok": True, "message": f"Ran {payload}"}

            if kind == "hotkey":
                send_hotkey(payload)
                return {"ok": True, "message": f"Sent {payload.upper()}"}
        except Exception as exc:
            return {"ok": False, "message": f"Shortcut failed: {exc}"}
        return {"ok": False, "message": "Unsupported shortcut"}

    def get_presets(self) -> List[Dict[str, str]]:
        presets_cfg = self.cfg.data.get("presets", {})
        return [
            {
                "id": "coding",
                "label": presets_cfg.get("coding", {}).get("label", "Coding Mode"),
                "description": presets_cfg.get("coding", {}).get(
                    "description", "Antigravity + Terminal + YouTube Music"
                ),
            },
            {
                "id": "study",
                "label": presets_cfg.get("study", {}).get("label", "Study Mode"),
                "description": presets_cfg.get("study", {}).get(
                    "description", "Do Not Disturb + Clear Distractions + 25m Focus"
                ),
            },
            {
                "id": "meeting",
                "label": presets_cfg.get("meeting", {}).get("label", "Meeting Mode"),
                "description": presets_cfg.get("meeting", {}).get(
                    "description", "Chrome + 70% Volume + Unmute Mic"
                ),
            },
        ]

    def activate_preset(
        self, preset_id: str, audio: Any, system_ctrl: Any
    ) -> Dict[str, Any]:
        presets_cfg = self.cfg.data.get("presets", {})

        if preset_id == "coding":
            self.launcher.launch("antigravity", force_new=False)
            self.launcher.launch("terminal", force_new=False)
            yt_url = presets_cfg.get("coding", {}).get(
                "ytMusicUrl", "https://music.youtube.com"
            )
            webbrowser.open(yt_url, new=2)
            return {"ok": True, "message": "Coding Mode activated", "focusMinutes": 0}

        if preset_id == "study":
            close_list = {
                p.lower()
                for p in presets_cfg.get("study", {}).get(
                    "closeProcesses", ["discord.exe", "steam.exe"]
                )
            }
            for proc in psutil.process_iter(["name"]):
                try:
                    name = (proc.info.get("name") or "").lower()
                    if name in close_list:
                        proc.terminate()
                except Exception:
                    pass
            system_ctrl.set_focus_assist(True)
            mins = int(presets_cfg.get("study", {}).get("focusMinutes", 25))
            return {
                "ok": True,
                "message": f"Study Mode: DND on & {mins}m Hourglass started",
                "focusMinutes": mins,
            }

        if preset_id == "meeting":
            vol = int(presets_cfg.get("meeting", {}).get("volume", 70))
            self.launcher.launch("chrome", force_new=False)
            audio.set_master(volume=vol, muted=False)
            audio.set_mic_mute(False)
            focus_process_window(["chrome.exe", "ms-teams.exe", "teams.exe", "zoom.exe"])
            return {"ok": True, "message": f"Meeting Mode: {vol}% vol & Mic Live", "focusMinutes": 0}

        return {"ok": False, "message": f"Unknown preset '{preset_id}'", "focusMinutes": 0}
