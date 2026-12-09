import ctypes
from typing import Dict, Optional

from controllers.audio import AudioController


# Virtual key codes for universal camera mute shortcuts (Zoom Alt+V, Teams Ctrl+Shift+O, Meet Ctrl+E)
VK_CONTROL = 0x11
VK_SHIFT = 0x10
VK_MENU = 0x12
KEYEVENTF_KEYUP = 0x0002


def _send_combo(*vks: int) -> None:
    user32 = ctypes.windll.user32
    for vk in vks:
        user32.keybd_event(vk, 0, 0, 0)
    for vk in reversed(vks):
        user32.keybd_event(vk, 0, KEYEVENTF_KEYUP, 0)


class PanicController:
    """Meeting Panic Bar: Global Mic Mute, Camera Toggle, and Instant Deafen."""

    def __init__(self, audio: AudioController) -> None:
        self.audio = audio
        self._camera_muted = False
        self._deafened = False
        self._pre_deafen_mic_muted = False
        self._pre_deafen_master_muted = False

    def get_snapshot(self, audio_snap: Optional[Dict[str, object]] = None) -> Dict[str, bool]:
        if audio_snap is not None:
            mic_muted = bool(audio_snap.get("micMuted", False))
            master_muted = bool(audio_snap.get("masterMuted", False))
        else:
            mic_muted = self.audio.get_mic_muted()
            snap = self.audio.get_snapshot()
            master_muted = bool(snap.get("masterMuted", False))
        if self._deafened and (not mic_muted or not master_muted):
            self._deafened = False
        return {
            "micMuted": mic_muted,
            "cameraMuted": self._camera_muted,
            "deafened": self._deafened,
        }

    def toggle_mic(self, muted: Optional[bool] = None) -> Dict[str, bool]:
        current = self.audio.get_mic_muted()
        target = (not current) if muted is None else bool(muted)
        self.audio.set_mic_mute(target)
        return self.get_snapshot()

    def toggle_camera(
        self, muted: Optional[bool] = None, active_title: str = ""
    ) -> Dict[str, bool]:
        target = (not self._camera_muted) if muted is None else bool(muted)
        self._camera_muted = target

        # Trigger active meeting app's native video-mute shortcut if detected,
        # plus fallback hardware/Teams/Meet hotkeys.
        low = (active_title or "").lower()
        if "zoom" in low:
            _send_combo(VK_MENU, ord("V"))
        elif "teams" in low:
            _send_combo(VK_CONTROL, VK_SHIFT, ord("O"))
        elif "meet" in low:
            _send_combo(VK_CONTROL, ord("E"))
        else:
            # Broadcast common Teams/Meet/Discord video mute combo safely
            _send_combo(VK_CONTROL, VK_SHIFT, ord("O"))

        return self.get_snapshot()

    def toggle_deafen(self, deafened: Optional[bool] = None) -> Dict[str, bool]:
        target = (not self._deafened) if deafened is None else bool(deafened)
        if target:
            snap = self.audio.get_snapshot()
            self._pre_deafen_mic_muted = bool(snap.get("micMuted", False))
            self._pre_deafen_master_muted = bool(snap.get("masterMuted", False))
            self.audio.set_mic_mute(True)
            self.audio.set_master(muted=True)
            self._deafened = True
        else:
            self.audio.set_mic_mute(self._pre_deafen_mic_muted)
            self.audio.set_master(muted=self._pre_deafen_master_muted)
            self._deafened = False

        return self.get_snapshot()
