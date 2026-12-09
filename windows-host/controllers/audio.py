from typing import Any, Dict, List, Optional

try:
    import comtypes
    from pycaw.constants import AudioDeviceState, EDataFlow, ERole
    from pycaw.pycaw import AudioUtilities, IAudioEndpointVolume, ISimpleAudioVolume
except Exception:
    comtypes = None
    AudioUtilities = None
    IAudioEndpointVolume = None
    ISimpleAudioVolume = None
    AudioDeviceState = None
    EDataFlow = None
    ERole = None


def _friendly_session_name(proc_name: str) -> str:
    low = proc_name.lower()
    mapping = {
        "chrome.exe": "Google Chrome",
        "brave.exe": "Brave",
        "msedge.exe": "Microsoft Edge",
        "firefox.exe": "Firefox",
        "whatsapp.exe": "WhatsApp",
        "whatsapp.root.exe": "WhatsApp",
        "discord.exe": "Discord",
        "spotify.exe": "Spotify",
        "antigravity.exe": "Antigravity",
        "code.exe": "VS Code",
        "vlc.exe": "VLC Player",
        "steam.exe": "Steam",
    }
    if low in mapping:
        return mapping[low]
    return proc_name.replace(".exe", "").replace(".EXE", "").title()


def _classify_output_kind(name: str) -> str:
    low = name.lower()
    if any(k in low for k in ("bluetooth", "buds", "wh-", "airpods", "wireless", "hands-free")):
        return "bluetooth"
    if any(k in low for k in ("headphone", "headset", "earphone", "usb audio", "dac")):
        return "headphones"
    if any(k in low for k in ("hdmi", "display", "monitor", "tv")):
        return "display"
    return "speakers"


class AudioController:
    """Manages Windows master volume, microphone, per-app sessions, and playback endpoints."""

    _com_initialized_threads: set[int] = set()

    @classmethod
    def _ensure_com(cls) -> None:
        if comtypes is None:
            return
        import threading
        tid = threading.get_ident()
        if tid in cls._com_initialized_threads:
            return
        try:
            comtypes.CoInitialize()
        except Exception:
            pass
        cls._com_initialized_threads.add(tid)

    def _get_mic_endpoint(self):
        mic = AudioUtilities.GetMicrophone()
        interface = mic.Activate(IAudioEndpointVolume._iid_, comtypes.CLSCTX_ALL, None)
        return interface.QueryInterface(IAudioEndpointVolume)

    def get_snapshot(self) -> Dict[str, Any]:
        if AudioUtilities is None:
            return {
                "masterVolume": 50,
                "masterMuted": False,
                "micMuted": False,
                "micVolume": 100,
                "activeOutputId": "",
                "outputs": [],
                "sessions": [],
            }

        self._ensure_com()
        master_vol = 50
        master_muted = False
        active_output_id = ""
        try:
            speakers = AudioUtilities.GetSpeakers()
            active_output_id = getattr(speakers, "id", "") or ""
            ep = speakers.EndpointVolume
            master_vol = int(round(ep.GetMasterVolumeLevelScalar() * 100))
            master_muted = bool(ep.GetMute())
        except Exception:
            pass

        mic_muted = False
        mic_vol = 100
        try:
            mic_ep = self._get_mic_endpoint()
            mic_muted = bool(mic_ep.GetMute())
            mic_vol = int(round(mic_ep.GetMasterVolumeLevelScalar() * 100))
        except Exception:
            pass

        outputs: List[Dict[str, Any]] = []
        try:
            for dev in AudioUtilities.GetAllDevices():
                try:
                    flow = AudioUtilities.GetEndpointDataFlow(dev.id)
                    if flow != "eRender":
                        continue
                    if dev.state != AudioDeviceState.Active:
                        continue
                    outputs.append(
                        {
                            "id": dev.id,
                            "name": dev.FriendlyName or "Audio Output",
                            "kind": _classify_output_kind(dev.FriendlyName or ""),
                            "active": dev.id == active_output_id,
                        }
                    )
                except Exception:
                    continue
        except Exception:
            pass

        sessions: List[Dict[str, Any]] = []
        seen_ids = set()
        try:
            for s in AudioUtilities.GetAllSessions():
                if not s.Process:
                    continue
                try:
                    proc_name = s.Process.name()
                    pid = s.ProcessId
                    sid = f"{proc_name}::{pid}"
                    if sid in seen_ids:
                        continue
                    seen_ids.add(sid)
                    vol_iface = s._ctl.QueryInterface(ISimpleAudioVolume)
                    vol = int(round(vol_iface.GetMasterVolume() * 100))
                    muted = bool(vol_iface.GetMute())
                    sessions.append(
                        {
                            "id": sid,
                            "pid": pid,
                            "name": _friendly_session_name(proc_name),
                            "process": proc_name,
                            "volume": vol,
                            "muted": muted,
                        }
                    )
                except Exception:
                    continue
        except Exception:
            pass

        return {
            "masterVolume": master_vol,
            "masterMuted": master_muted,
            "micMuted": mic_muted,
            "micVolume": mic_vol,
            "activeOutputId": active_output_id,
            "outputs": outputs,
            "sessions": sessions,
        }

    def set_master(
        self, volume: Optional[int] = None, muted: Optional[bool] = None
    ) -> None:
        if AudioUtilities is None:
            return
        self._ensure_com()
        try:
            ep = AudioUtilities.GetSpeakers().EndpointVolume
            if volume is not None:
                scalar = max(0.0, min(1.0, float(volume) / 100.0))
                ep.SetMasterVolumeLevelScalar(scalar, None)
            if muted is not None:
                ep.SetMute(int(bool(muted)), None)
        except Exception:
            pass

    def set_mic_mute(self, muted: bool) -> bool:
        if AudioUtilities is None:
            return muted
        self._ensure_com()
        try:
            mic_ep = self._get_mic_endpoint()
            mic_ep.SetMute(int(bool(muted)), None)
            return bool(mic_ep.GetMute())
        except Exception:
            return muted

    def get_mic_muted(self) -> bool:
        if AudioUtilities is None:
            return False
        self._ensure_com()
        try:
            return bool(self._get_mic_endpoint().GetMute())
        except Exception:
            return False

    def set_session(
        self,
        session_id: str,
        volume: Optional[int] = None,
        muted: Optional[bool] = None,
    ) -> None:
        if AudioUtilities is None:
            return
        self._ensure_com()
        try:
            for s in AudioUtilities.GetAllSessions():
                if not s.Process:
                    continue
                sid = f"{s.Process.name()}::{s.ProcessId}"
                if sid == session_id:
                    vol_iface = s._ctl.QueryInterface(ISimpleAudioVolume)
                    if volume is not None:
                        scalar = max(0.0, min(1.0, float(volume) / 100.0))
                        vol_iface.SetMasterVolume(scalar, None)
                    if muted is not None:
                        vol_iface.SetMute(int(bool(muted)), None)
        except Exception:
            pass

    def set_default_output(self, device_id: str) -> bool:
        if AudioUtilities is None or not device_id:
            return False
        self._ensure_com()
        try:
            AudioUtilities.SetDefaultDevice(
                device_id,
                roles=[ERole.eConsole, ERole.eMultimedia, ERole.eCommunications],
            )
            return True
        except Exception:
            return False
