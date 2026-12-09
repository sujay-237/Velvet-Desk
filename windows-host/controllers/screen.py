import base64
import ctypes
import io
import subprocess
import time
from ctypes import wintypes
from typing import Any, Dict, List

import psutil
from PIL import Image, ImageGrab

from controllers.context import _force_foreground_window, send_hotkey, type_text

try:
    import mss
except Exception:
    mss = None

try:
    import win32con
    import win32gui
    import win32process
    import win32ui
except Exception:
    win32con = None
    win32gui = None
    win32process = None
    win32ui = None


MOUSEEVENTF_LEFTDOWN = 0x0002
MOUSEEVENTF_LEFTUP = 0x0004
MOUSEEVENTF_RIGHTDOWN = 0x0008
MOUSEEVENTF_RIGHTUP = 0x0010
MOUSEEVENTF_WHEEL = 0x0800
PW_RENDERFULLCONTENT = 0x00000002


class ScreenStreamController:
    """
    Streams a Windows display OR an individual app window (Window Cast / Virtual Extend)
    and translates normalized touch/drag/scroll/keyboard events accurately.
    """

    def __init__(self) -> None:
        self.active = False
        self.source_type = "monitor"  # 'monitor' | 'window'
        self.monitor_index = 1
        self.target_hwnd = 0
        self.quality = "balanced"  # eco | balanced | sharp

    def get_monitors(self) -> List[Dict[str, Any]]:
        if mss is None:
            return [{"index": 1, "label": "Primary Display", "width": 1920, "height": 1080}]
        try:
            with mss.mss() as sct:
                mons = []
                for idx, m in enumerate(sct.monitors[1:], start=1):
                    mons.append(
                        {
                            "index": idx,
                            "label": f"Display {idx} ({m['width']}×{m['height']})",
                            "width": int(m["width"]),
                            "height": int(m["height"]),
                            "left": int(m["left"]),
                            "top": int(m["top"]),
                        }
                    )
                return mons or [{"index": 1, "label": "Primary Display", "width": 1920, "height": 1080}]
        except Exception:
            return [{"index": 1, "label": "Primary Display", "width": 1920, "height": 1080}]

    def get_window_targets(self, limit: int = 16) -> List[Dict[str, Any]]:
        if win32gui is None or win32con is None or win32process is None:
            return []
        targets: List[Dict[str, Any]] = []

        def enum_cb(hwnd: int, _: Any) -> None:
            if not win32gui.IsWindowVisible(hwnd) or win32gui.IsIconic(hwnd):
                return
            title = (win32gui.GetWindowText(hwnd) or "").strip()
            if not title or "velvetdesk" in title.lower():
                return
            ex_style = win32gui.GetWindowLong(hwnd, win32con.GWL_EXSTYLE)
            if ex_style & win32con.WS_EX_TOOLWINDOW:
                return
            try:
                l, t, r, b = win32gui.GetWindowRect(hwnd)
                if (r - l) < 160 or (b - t) < 120:
                    return
                _, pid = win32process.GetWindowThreadProcessId(hwnd)
                proc = psutil.Process(pid).name() if pid else "app.exe"
                if proc.lower() in ("textinputhost.exe", "shellexperiencehost.exe"):
                    return
                targets.append(
                    {
                        "hwnd": int(hwnd),
                        "title": title[:60],
                        "processName": proc,
                    }
                )
            except Exception:
                pass

        try:
            win32gui.EnumWindows(enum_cb, None)
        except Exception:
            return []
        return targets[:limit]

    def _encode_image(self, img: Image.Image, max_w: int, jpeg_q: int) -> Dict[str, Any]:
        if img.width > max_w:
            ratio = max_w / float(img.width)
            new_h = max(1, int(img.height * ratio))
            img = img.resize((max_w, new_h), Image.Resampling.BILINEAR)
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=jpeg_q, optimize=False)
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")
        return {
            "ok": True,
            "sourceType": self.source_type,
            "monitorIndex": self.monitor_index,
            "width": img.width,
            "height": img.height,
            "image": f"data:image/jpeg;base64,{b64}",
        }

    def _capture_window_image(self, hwnd: int) -> tuple[Image.Image | None, str]:
        if win32gui is None or win32ui is None or not hwnd or not win32gui.IsWindow(hwnd):
            return None, ""
        title = win32gui.GetWindowText(hwnd) or "Window"
        try:
            if win32gui.IsIconic(hwnd) and win32con is not None:
                win32gui.ShowWindow(hwnd, win32con.SW_RESTORE)
            l, t, r, b = win32gui.GetWindowRect(hwnd)
            w = max(1, r - l)
            h = max(1, b - t)

            hwnd_dc = win32gui.GetWindowDC(hwnd)
            mfc_dc = win32ui.CreateDCFromHandle(hwnd_dc)
            save_dc = mfc_dc.CreateCompatibleDC()
            save_bmp = win32ui.CreateBitmap()
            save_bmp.CreateCompatibleBitmap(mfc_dc, w, h)
            save_dc.SelectObject(save_bmp)

            ok = ctypes.windll.user32.PrintWindow(hwnd, save_dc.GetSafeHdc(), PW_RENDERFULLCONTENT)
            if not ok:
                ok = ctypes.windll.user32.PrintWindow(hwnd, save_dc.GetSafeHdc(), 0)

            bmp_info = save_bmp.GetInfo()
            bmp_bits = save_bmp.GetBitmapBits(True)

            win32gui.DeleteObject(save_bmp.GetHandle())
            save_dc.DeleteDC()
            mfc_dc.DeleteDC()
            win32gui.ReleaseDC(hwnd, hwnd_dc)

            if ok:
                img = Image.frombuffer(
                    "RGB",
                    (bmp_info["bmWidth"], bmp_info["bmHeight"]),
                    bmp_bits,
                    "raw",
                    "BGRX",
                    0,
                    1,
                )
                return img, title
        except Exception:
            pass

        # Fallback to cropping screen region of target HWND
        if mss is not None:
            try:
                l, t, r, b = win32gui.GetWindowRect(hwnd)
                with mss.mss() as sct:
                    shot = sct.grab({"left": l, "top": t, "width": max(1, r - l), "height": max(1, b - t)})
                    return Image.frombytes("RGB", shot.size, shot.bgra, "raw", "BGRX"), title
            except Exception:
                pass
        return None, title

    def capture_frame_b64(self) -> Dict[str, Any]:
        presets = {
            "eco": (720, 54),
            "balanced": (1080, 66),
            "sharp": (1440, 78),
        }
        max_w, jpeg_q = presets.get(self.quality, (1080, 66))

        if self.source_type == "window" and self.target_hwnd:
            img, wtitle = self._capture_window_image(self.target_hwnd)
            if img is not None:
                res = self._encode_image(img, max_w, jpeg_q)
                res["windowTitle"] = wtitle
                return res
            # Window closed -> gracefully fall back to primary monitor
            self.source_type = "monitor"
            self.target_hwnd = 0

        if mss is not None:
            try:
                with mss.mss() as sct:
                    monitors = sct.monitors
                    idx = self.monitor_index
                    if idx < 1 or idx >= len(monitors):
                        idx = 1
                        self.monitor_index = 1
                    mon = monitors[idx]
                    shot = sct.grab(mon)
                    img = Image.frombytes("RGB", shot.size, shot.bgra, "raw", "BGRX")
                    return self._encode_image(img, max_w, jpeg_q)
            except Exception:
                pass

        # Last-resort ImageGrab fallback
        try:
            img = ImageGrab.grab(all_screens=True)
            return self._encode_image(img, max_w, jpeg_q)
        except Exception:
            return {"ok": False, "image": "", "monitorIndex": self.monitor_index}

    def _resolve_target_rect(self, monitor_index: int | None = None) -> tuple[int, int, int, int] | None:
        if self.source_type == "window" and self.target_hwnd and win32gui is not None:
            try:
                if win32gui.IsWindow(self.target_hwnd):
                    l, t, r, b = win32gui.GetWindowRect(self.target_hwnd)
                    return int(l), int(t), max(1, int(r - l)), max(1, int(b - t))
            except Exception:
                pass

        if mss is not None:
            try:
                with mss.mss() as sct:
                    monitors = sct.monitors
                    idx = monitor_index or self.monitor_index
                    if idx < 1 or idx >= len(monitors):
                        idx = 1
                    mon = monitors[idx]
                    return int(mon["left"]), int(mon["top"]), int(mon["width"]), int(mon["height"])
            except Exception:
                pass
        return None

    def touch_at(
        self,
        norm_x: float,
        norm_y: float,
        action: str = "tap",
        monitor_index: int | None = None,
    ) -> None:
        rect = self._resolve_target_rect(monitor_index)
        if not rect:
            return
        left, top, width, height = rect
        try:
            nx = max(0.0, min(1.0, float(norm_x)))
            ny = max(0.0, min(1.0, float(norm_y)))
            abs_x = int(left + nx * width)
            abs_y = int(top + ny * height)

            if self.source_type == "window" and self.target_hwnd and action in ("tap", "double_tap", "right_tap", "down"):
                _force_foreground_window(self.target_hwnd)

            user32 = ctypes.windll.user32
            user32.SetCursorPos(abs_x, abs_y)
            if action == "tap":
                user32.mouse_event(MOUSEEVENTF_LEFTDOWN, 0, 0, 0, 0)
                user32.mouse_event(MOUSEEVENTF_LEFTUP, 0, 0, 0, 0)
            elif action == "right_tap":
                user32.mouse_event(MOUSEEVENTF_RIGHTDOWN, 0, 0, 0, 0)
                user32.mouse_event(MOUSEEVENTF_RIGHTUP, 0, 0, 0, 0)
            elif action == "double_tap":
                for _ in range(2):
                    user32.mouse_event(MOUSEEVENTF_LEFTDOWN, 0, 0, 0, 0)
                    user32.mouse_event(MOUSEEVENTF_LEFTUP, 0, 0, 0, 0)
            elif action == "down":
                user32.mouse_event(MOUSEEVENTF_LEFTDOWN, 0, 0, 0, 0)
            elif action == "move":
                pass
            elif action == "up":
                user32.mouse_event(MOUSEEVENTF_LEFTUP, 0, 0, 0, 0)
        except Exception:
            pass

    def scroll_at(self, norm_x: float, norm_y: float, dy: float, monitor_index: int | None = None) -> None:
        rect = self._resolve_target_rect(monitor_index)
        if not rect:
            return
        left, top, width, height = rect
        try:
            nx = max(0.0, min(1.0, float(norm_x)))
            ny = max(0.0, min(1.0, float(norm_y)))
            abs_x = int(left + nx * width)
            abs_y = int(top + ny * height)
            user32 = ctypes.windll.user32
            user32.SetCursorPos(abs_x, abs_y)
            delta = int(dy)
            if delta != 0:
                user32.mouse_event(MOUSEEVENTF_WHEEL, 0, 0, wintypes.DWORD(delta & 0xFFFFFFFF), 0)
        except Exception:
            pass

    def send_keyboard(self, text: str = "", hotkey: str = "") -> None:
        if self.source_type == "window" and self.target_hwnd:
            _force_foreground_window(self.target_hwnd)
        if hotkey:
            send_hotkey(hotkey)
        elif text:
            type_text(text)

    def set_display_mode(self, mode: str) -> Dict[str, Any]:
        flag = {"extend": "/extend", "clone": "/clone", "pc_only": "/internal"}.get(mode)
        if not flag:
            return {"ok": False, "message": "Unsupported display mode"}
        try:
            subprocess.run(
                ["DisplaySwitch.exe", flag],
                timeout=3.0,
                creationflags=subprocess.CREATE_NO_WINDOW,
            )
            time.sleep(0.5)
            mons = self.get_monitors()
            if mode == "extend" and len(mons) < 2:
                return {
                    "ok": True,
                    "monitors": mons,
                    "singleMonitor": True,
                    "message": "Only 1 physical monitor in Windows — use 'Window Cast' on 2nd Screen for an independent app space!",
                }
            if mode == "extend" and len(mons) >= 2:
                self.monitor_index = 2
                self.source_type = "monitor"
            return {
                "ok": True,
                "monitors": mons,
                "singleMonitor": len(mons) < 2,
                "message": f"Switched Windows display mode ({mode})",
            }
        except Exception as exc:
            return {"ok": False, "message": f"DisplaySwitch failed: {exc}"}
