import os
import shutil
import subprocess
import webbrowser
from pathlib import Path
from typing import Any, Dict, List, Optional

import psutil

try:
    import win32con
    import win32gui
    import win32process
except Exception:
    win32con = None
    win32gui = None
    win32process = None


COMMON_FALLBACKS: Dict[str, List[str]] = {
    "chrome": [
        r"%ProgramFiles%\Google\Chrome\Application\chrome.exe",
        r"%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe",
        r"%LocalAppData%\Google\Chrome\Application\chrome.exe",
    ],
    "brave": [
        r"%ProgramFiles%\BraveSoftware\Brave-Browser\Application\brave.exe",
        r"%ProgramFiles(x86)%\BraveSoftware\Brave-Browser\Application\brave.exe",
        r"%LocalAppData%\BraveSoftware\Brave-Browser\Application\brave.exe",
    ],
    "antigravity": [
        r"%LocalAppData%\Programs\Antigravity\Antigravity.exe",
        r"%ProgramFiles%\Antigravity\Antigravity.exe",
    ],
    "terminal": [
        r"%LocalAppData%\Microsoft\WindowsApps\wt.exe",
    ],
}


def focus_process_window(process_names: List[str]) -> bool:
    """Bring an already-running matching window to the foreground."""
    if not process_names or win32gui is None or win32process is None:
        return False

    targets = {p.lower() for p in process_names}
    matched_hwnds: List[int] = []

    def enum_cb(hwnd: int, _: Any) -> None:
        if not win32gui.IsWindowVisible(hwnd):
            return
        title = win32gui.GetWindowText(hwnd)
        if not title:
            return
        try:
            _, pid = win32process.GetWindowThreadProcessId(hwnd)
            proc = psutil.Process(pid)
            if proc.name().lower() in targets:
                matched_hwnds.append(hwnd)
        except Exception:
            pass

    try:
        win32gui.EnumWindows(enum_cb, None)
    except Exception:
        return False

    if not matched_hwnds:
        return False

    hwnd = matched_hwnds[0]
    try:
        if win32gui.IsIconic(hwnd):
            win32gui.ShowWindow(hwnd, win32con.SW_RESTORE)
        win32gui.SetForegroundWindow(hwnd)
        return True
    except Exception:
        try:
            win32gui.ShowWindow(hwnd, win32con.SW_SHOW)
            return True
        except Exception:
            return False


class LauncherController:
    """Launches or focuses Quick App Launcher targets defined in config.json."""

    def __init__(self, config_manager: Any) -> None:
        self.cfg = config_manager

    def get_launcher_apps(self) -> List[Dict[str, str]]:
        apps_cfg = self.cfg.data.get("apps", {})
        ordered_ids = [
            "chrome",
            "terminal",
            "antigravity",
            "whatsapp",
            "brave",
            "gemini",
            "kimi",
        ]
        result = []
        for app_id in ordered_ids:
            entry = apps_cfg.get(app_id, {})
            result.append(
                {
                    "id": app_id,
                    "label": entry.get("label", app_id.title()),
                }
            )
        return result

    def _resolve_executable(self, app_id: str, configured_path: str) -> Optional[str]:
        candidates = []
        if configured_path:
            candidates.append(os.path.expandvars(configured_path))
        candidates.extend(
            os.path.expandvars(p) for p in COMMON_FALLBACKS.get(app_id, [])
        )

        for cand in candidates:
            if not cand:
                continue
            if Path(cand).exists():
                return cand
            found = shutil.which(cand)
            if found:
                return found
        return None

    def launch(self, app_id: str, force_new: bool = False) -> Dict[str, Any]:
        apps_cfg = self.cfg.data.get("apps", {})
        entry = apps_cfg.get(app_id)
        if not entry:
            return {"ok": False, "message": f"Unknown app '{app_id}'"}

        label = entry.get("label", app_id.title())
        proc_names = entry.get("process_names", [])
        url = (entry.get("url") or "").strip()
        raw_path = (entry.get("path") or "").strip()
        args = list(entry.get("args", []))

        # Try focusing existing window first for desktop apps
        if not force_new and proc_names and not url.startswith("http"):
            if focus_process_window(proc_names):
                return {"ok": True, "message": f"Focused {label}"}

        # Protocol URI (e.g., whatsapp:) or Web URL (Gemini, Kimi)
        if url and (url.startswith("http://") or url.startswith("https://") or url.endswith(":")):
            try:
                if url.startswith("http"):
                    webbrowser.open(url, new=2)
                else:
                    os.startfile(url)  # type: ignore[attr-defined]
                return {"ok": True, "message": f"Opened {label}"}
            except Exception as exc:
                return {"ok": False, "message": f"Failed to open {label}: {exc}"}

        # Executable launch
        resolved = self._resolve_executable(app_id, raw_path)
        if resolved:
            try:
                subprocess.Popen(
                    [resolved, *args],
                    creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP,
                    close_fds=True,
                )
                return {"ok": True, "message": f"Launched {label}"}
            except Exception as exc:
                return {"ok": False, "message": f"Launch error for {label}: {exc}"}

        # Fallback: shell start (handles registered App Paths like chrome.exe / wt.exe)
        if raw_path:
            try:
                os.startfile(os.path.expandvars(raw_path))  # type: ignore[attr-defined]
                return {"ok": True, "message": f"Launched {label}"}
            except Exception as exc:
                return {"ok": False, "message": f"Could not find {label}: {exc}"}

        return {"ok": False, "message": f"No path configured for {label}"}
