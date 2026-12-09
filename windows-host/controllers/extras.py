import ctypes
import os
import shutil
import subprocess
import time
from ctypes import wintypes
from typing import Any, Dict, List

from controllers.context import _focus_window_by_title

try:
    from winrt.windows.ui.notifications.management import (
        UserNotificationListener,
        UserNotificationListenerAccessStatus,
    )
    from winrt.windows.ui.notifications import NotificationKinds
except Exception:
    UserNotificationListener = None
    UserNotificationListenerAccessStatus = None
    NotificationKinds = None

CF_UNICODETEXT = 13
GMEM_MOVEABLE = 0x0002


def _read_win_clipboard() -> str:
    user32 = ctypes.windll.user32
    kernel32 = ctypes.windll.kernel32
    if not user32.IsClipboardFormatAvailable(CF_UNICODETEXT):
        return ""
    if not user32.OpenClipboard(0):
        return ""
    try:
        handle = user32.GetClipboardData(CF_UNICODETEXT)
        if not handle:
            return ""
        kernel32.GlobalLock.restype = ctypes.c_void_p
        ptr = kernel32.GlobalLock(ctypes.c_void_p(handle))
        if not ptr:
            return ""
        try:
            text = ctypes.wstring_at(ptr)
            return text[:4000] if text else ""
        finally:
            kernel32.GlobalUnlock(ctypes.c_void_p(handle))
    except Exception:
        return ""
    finally:
        try:
            user32.CloseClipboard()
        except Exception:
            pass


def _write_win_clipboard(text: str) -> bool:
    user32 = ctypes.windll.user32
    kernel32 = ctypes.windll.kernel32
    if not user32.OpenClipboard(0):
        return False
    try:
        user32.EmptyClipboard()
        data = (text + "\0").encode("utf-16-le")
        kernel32.GlobalAlloc.restype = ctypes.c_void_p
        kernel32.GlobalLock.restype = ctypes.c_void_p
        h_mem = kernel32.GlobalAlloc(GMEM_MOVEABLE, len(data))
        if not h_mem:
            return False
        ptr = kernel32.GlobalLock(ctypes.c_void_p(h_mem))
        if not ptr:
            return False
        ctypes.memmove(ptr, data, len(data))
        kernel32.GlobalUnlock(ctypes.c_void_p(h_mem))
        user32.SetClipboardData(CF_UNICODETEXT, ctypes.c_void_p(h_mem))
        return True
    except Exception:
        return False
    finally:
        try:
            user32.CloseClipboard()
        except Exception:
            pass


class ClipboardSyncController:
    """Two-way thread-safe Windows clipboard synchronization."""

    def __init__(self) -> None:
        self._last_text = ""
        self._updated_at = 0
        self._source = "windows"

    def poll_snapshot(self) -> Dict[str, Any]:
        txt = _read_win_clipboard()
        if txt != self._last_text:
            self._last_text = txt
            self._updated_at = int(time.time())
            self._source = "windows"
        return self.get_snapshot()

    def set_from_mobile(self, text: str) -> Dict[str, Any]:
        clean = str(text or "")[:4000]
        if clean:
            _write_win_clipboard(clean)
            self._last_text = clean
            self._updated_at = int(time.time())
            self._source = "mobile"
        return self.get_snapshot()

    def get_snapshot(self) -> Dict[str, Any]:
        return {
            "text": self._last_text,
            "updatedAt": self._updated_at,
            "source": self._source,
        }


class NotificationMirrorController:
    """Reads recent Windows notifications via WinRT UserNotificationListener (when permitted)."""

    def __init__(self) -> None:
        self._dismissed_ids: set[str] = set()
        self._listener = None
        self._access_requested = False

    async def get_notifications_async(self, limit: int = 8) -> List[Dict[str, Any]]:
        if UserNotificationListener is None or NotificationKinds is None:
            return []
        try:
            if self._listener is None:
                self._listener = UserNotificationListener.current
            if not self._access_requested:
                self._access_requested = True
                status = await self._listener.request_access_async()
                if status != UserNotificationListenerAccessStatus.ALLOWED:
                    return []
            if self._listener.get_access_status() != UserNotificationListenerAccessStatus.ALLOWED:
                return []

            raw_list = await self._listener.get_notifications_async(NotificationKinds.TOAST)
            items: List[Dict[str, Any]] = []
            for notif in raw_list:
                nid = str(getattr(notif, "id", ""))
                if nid in self._dismissed_ids:
                    continue
                app_name = "Windows"
                try:
                    app_name = notif.app_info.display_info.display_name or app_name
                except Exception:
                    pass
                title = ""
                body = ""
                try:
                    binding = notif.notification.visual.get_binding("ToastGeneric")
                    if binding:
                        texts = [t.text for t in binding.get_text_elements() if t.text]
                        if texts:
                            title = texts[0]
                        if len(texts) > 1:
                            body = " · ".join(texts[1:])
                except Exception:
                    pass
                if title or body:
                    items.append(
                        {
                            "id": nid,
                            "app": app_name,
                            "title": title[:80],
                            "body": body[:160],
                            "timestamp": int(time.time()),
                        }
                    )
            return list(reversed(items[-limit:]))
        except Exception:
            return []

    def dismiss(self, notif_id: str) -> None:
        self._dismissed_ids.add(str(notif_id))
        if self._listener is not None:
            try:
                self._listener.remove_notification(int(notif_id))
            except Exception:
                pass

    def focus_app(self, app_name: str) -> bool:
        return _focus_window_by_title(app_name) if app_name else False


class AutoAdbWatcher:
    """Detects connected USB Android devices and auto-runs `adb reverse tcp:PORT tcp:PORT`."""

    def __init__(self, port: int = 8765) -> None:
        self.port = port
        self._reversed_serials: set[str] = set()
        self._last_devices: List[str] = []
        self._last_reversed = False

    @staticmethod
    def find_adb() -> str | None:
        adb = shutil.which("adb")
        if adb:
            return adb
        cand = os.path.expandvars(r"%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe")
        if os.path.exists(cand):
            return cand
        return None

    def poll_and_reverse(self, auto_enabled: bool = True) -> Dict[str, Any]:
        adb = self.find_adb()
        if not adb:
            return {
                "available": False,
                "connected": False,
                "reversed": False,
                "devices": [],
            }
        try:
            res = subprocess.run(
                [adb, "devices"],
                capture_output=True,
                text=True,
                timeout=2.5,
                creationflags=subprocess.CREATE_NO_WINDOW,
            )
            serials: List[str] = []
            for line in res.stdout.splitlines()[1:]:
                parts = line.strip().split()
                if len(parts) >= 2 and parts[1] == "device":
                    serials.append(parts[0])

            # Remove disconnected serials so replugging re-runs reverse automatically
            self._reversed_serials &= set(serials)
            self._last_devices = serials

            if auto_enabled:
                for ser in serials:
                    if ser not in self._reversed_serials:
                        rev = subprocess.run(
                            [adb, "-s", ser, "reverse", f"tcp:{self.port}", f"tcp:{self.port}"],
                            capture_output=True,
                            text=True,
                            timeout=2.5,
                            creationflags=subprocess.CREATE_NO_WINDOW,
                        )
                        if rev.returncode == 0:
                            self._reversed_serials.add(ser)

            self._last_reversed = bool(serials) and all(
                s in self._reversed_serials for s in serials
            )
            return {
                "available": True,
                "connected": len(serials) > 0,
                "reversed": self._last_reversed,
                "devices": serials,
            }
        except Exception:
            return {
                "available": True,
                "connected": False,
                "reversed": False,
                "devices": [],
            }

    def run_reverse_now(self) -> Dict[str, Any]:
        self._reversed_serials.clear()
        status = self.poll_and_reverse(auto_enabled=True)
        if not status["available"]:
            return {"ok": False, "message": "adb.exe not found in PATH or Android SDK", "status": status}
        if not status["connected"]:
            return {"ok": False, "message": "No USB Android device detected", "status": status}
        if status["reversed"]:
            return {
                "ok": True,
                "message": f"USB tunnel active (tcp:{self.port} -> tcp:{self.port})",
                "status": status,
            }
        return {"ok": False, "message": "adb reverse failed — verify USB debugging", "status": status}


def apply_audio_profile(profile_id: str, cfg: Any, audio: Any, system_ctrl: Any) -> Dict[str, Any]:
    profiles = cfg.data.get("audioProfiles", [])
    match = next((p for p in profiles if p.get("id") == profile_id), None)
    if not match:
        return {"ok": False, "message": f"Profile '{profile_id}' not found"}
    audio.set_master(volume=int(match.get("masterVolume", 60)), muted=False)
    if match.get("unmuteMic"):
        audio.set_mic_mute(False)
    system_ctrl.set_brightness(int(match.get("brightness", 70)))
    system_ctrl.set_focus_assist(bool(match.get("focusAssist", False)))
    return {
        "ok": True,
        "message": f"Applied {match.get('label', profile_id)}",
        "nightDimmer": bool(match.get("nightDimmer", False)),
    }
