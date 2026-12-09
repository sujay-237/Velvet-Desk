import base64
import ctypes
import io
from datetime import datetime, timezone
from typing import Any, Callable, Dict, Optional

from PIL import Image

try:
    import winrt.windows.media.control as media_control
    from winrt.windows.media.control import (
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as PlaybackStatus,
    )
    from winrt.windows.storage.streams import Buffer, InputStreamOptions
except Exception:
    media_control = None
    PlaybackStatus = None
    Buffer = None
    InputStreamOptions = None


VK_MEDIA_NEXT_TRACK = 0xB0
VK_MEDIA_PREV_TRACK = 0xB1
VK_MEDIA_PLAY_PAUSE = 0xB3
KEYEVENTF_KEYUP = 0x0002


def _send_media_vk(vk: int) -> None:
    user32 = ctypes.windll.user32
    user32.keybd_event(vk, 0, 0, 0)
    user32.keybd_event(vk, 0, KEYEVENTF_KEYUP, 0)


class MediaController:
    """Fast cached Windows SMTC (winrt) controller for YouTube Music and browser media."""

    def __init__(self) -> None:
        self._manager: Any = None
        self._hooked_session_id: str = ""
        self._on_change_cb: Optional[Callable[[], None]] = None
        self._art_cache_key: str = ""
        self._art_cache_b64: Optional[str] = None
        self._last_snapshot: Dict[str, Any] = self._empty_snapshot()

    def set_change_callback(self, cb: Callable[[], None]) -> None:
        self._on_change_cb = cb

    def _notify_change(self, *_: Any) -> None:
        if self._on_change_cb:
            try:
                self._on_change_cb()
            except Exception:
                pass

    @staticmethod
    def _empty_snapshot() -> Dict[str, Any]:
        return {
            "available": False,
            "appId": "",
            "title": "Nothing Playing",
            "artist": "Open YouTube Music on Windows",
            "album": "",
            "isPlaying": False,
            "positionSec": 0.0,
            "durationSec": 0.0,
            "albumArtBase64": None,
            "trackKey": "",
        }

    async def _get_manager(self) -> Any:
        if media_control is None:
            return None
        if self._manager is not None:
            return self._manager
        self._manager = (
            await media_control.GlobalSystemMediaTransportControlsSessionManager.request_async()
        )
        return self._manager

    def _pick_session(self, manager: Any) -> Any:
        sessions = list(manager.get_sessions() or [])
        if not sessions:
            return manager.get_current_session()

        def score(s: Any) -> int:
            app_id = (getattr(s, "source_app_user_model_id", "") or "").lower()
            try:
                info = s.get_playback_info()
                playing = (
                    PlaybackStatus is not None
                    and info is not None
                    and info.playback_status == PlaybackStatus.PLAYING
                )
            except Exception:
                playing = False

            pts = 100 if playing else 0
            if "music.youtube" in app_id or "youtube" in app_id or "ytmusic" in app_id:
                pts += 50
            elif "chrome" in app_id or "brave" in app_id or "msedge" in app_id:
                pts += 30
            return pts

        sessions.sort(key=score, reverse=True)
        return sessions[0]

    def _ensure_session_hooks(self, session: Any) -> None:
        app_id = getattr(session, "source_app_user_model_id", "") or ""
        if app_id == self._hooked_session_id:
            return
        self._hooked_session_id = app_id
        try:
            session.add_media_properties_changed(self._notify_change)
            session.add_playback_info_changed(self._notify_change)
            session.add_timeline_properties_changed(self._notify_change)
        except Exception:
            pass

    @staticmethod
    def _friendly_app_name(app_id: str) -> str:
        low = app_id.lower()
        if "music.youtube" in low or "ytmusic" in low:
            return "YouTube Music"
        if "chrome" in low:
            return "YouTube Music · Chrome"
        if "brave" in low:
            return "YouTube Music · Brave"
        if "msedge" in low:
            return "YouTube Music · Edge"
        if "spotify" in low:
            return "Spotify"
        return app_id.split("!")[0] if app_id else "Media"

    async def _read_thumbnail(self, thumb_ref: Any) -> Optional[str]:
        if thumb_ref is None or Buffer is None:
            return None
        try:
            stream = await thumb_ref.open_read_async()
            size = int(stream.size)
            if size <= 0 or size > 4 * 1024 * 1024:
                return None
            buf = Buffer(size)
            read_buf = await stream.read_async(buf, size, InputStreamOptions.READ_AHEAD)
            raw = bytes(read_buf)
            if not raw:
                return None

            # Downscale album art to compact 192x192 JPEG (~6-12 KB) for instant WS transfer
            try:
                img = Image.open(io.BytesIO(raw)).convert("RGB")
                img.thumbnail((192, 192), Image.Resampling.LANCZOS)
                out = io.BytesIO()
                img.save(out, format="JPEG", quality=80, optimize=True)
                b64 = base64.b64encode(out.getvalue()).decode("ascii")
                return f"data:image/jpeg;base64,{b64}"
            except Exception:
                mime = "image/png" if raw[:4] == b"\x89PNG" else "image/jpeg"
                b64 = base64.b64encode(raw).decode("ascii")
                return f"data:{mime};base64,{b64}"
        except Exception:
            return None

    async def get_snapshot_async(self) -> Dict[str, Any]:
        if media_control is None:
            return self._empty_snapshot()

        try:
            manager = await self._get_manager()
            if manager is None:
                return self._empty_snapshot()

            session = self._pick_session(manager)
            if session is None:
                self._hooked_session_id = ""
                self._last_snapshot = self._empty_snapshot()
                return self._last_snapshot

            props = await session.try_get_media_properties_async()
            playback = session.get_playback_info()
            timeline = session.get_timeline_properties()

            title = (getattr(props, "title", "") or "").strip() if props else ""
            artist = (getattr(props, "artist", "") or "").strip() if props else ""
            album = (getattr(props, "album_title", "") or "").strip() if props else ""
            app_id_raw = getattr(session, "source_app_user_model_id", "") or ""
            app_id = self._friendly_app_name(app_id_raw)

            is_playing = bool(
                PlaybackStatus is not None
                and playback is not None
                and playback.playback_status == PlaybackStatus.PLAYING
            )

            pos_sec = 0.0
            dur_sec = 0.0
            if timeline is not None:
                try:
                    base_pos = max(0.0, timeline.position.total_seconds())
                    dur_sec = max(0.0, timeline.end_time.total_seconds())
                    pos_sec = base_pos
                    if is_playing and getattr(timeline, "last_updated_time", None) is not None:
                        updated = timeline.last_updated_time
                        if updated.tzinfo is None:
                            updated = updated.replace(tzinfo=timezone.utc)
                        elapsed = max(0.0, (datetime.now(timezone.utc) - updated).total_seconds())
                        if elapsed < 14400:
                            pos_sec = base_pos + elapsed
                    if dur_sec > 0:
                        pos_sec = min(dur_sec, pos_sec)
                except Exception:
                    pass

            if not title and not artist:
                self._last_snapshot = self._empty_snapshot()
                return self._last_snapshot

            track_key = f"{title}::{artist}::{album}"
            if track_key != self._art_cache_key:
                self._art_cache_key = track_key
                thumb_ref = getattr(props, "thumbnail", None) if props else None
                self._art_cache_b64 = await self._read_thumbnail(thumb_ref)

            snap = {
                "available": True,
                "appId": app_id,
                "title": title or "Untitled Track",
                "artist": artist or "Unknown Artist",
                "album": album,
                "isPlaying": is_playing,
                "positionSec": round(pos_sec),
                "durationSec": round(dur_sec),
                "albumArtBase64": self._art_cache_b64,
                "trackKey": track_key,
            }
            self._last_snapshot = snap
            return snap
        except Exception:
            self._manager = None
            return self._last_snapshot

    async def execute_command_async(
        self, command: str, position_sec: Optional[float] = None
    ) -> bool:
        if media_control is not None:
            try:
                manager = await self._get_manager()
                session = self._pick_session(manager) if manager else None
                if session is not None:
                    if command == "play_pause":
                        ok = await session.try_toggle_play_pause_async()
                        if ok:
                            return True
                    elif command == "next":
                        ok = await session.try_skip_next_async()
                        if ok:
                            return True
                    elif command == "prev":
                        ok = await session.try_skip_previous_async()
                        if ok:
                            return True
                    elif command == "seek" and position_sec is not None:
                        ticks = int(max(0.0, float(position_sec)) * 10_000_000)
                        ok = await session.try_change_playback_position_async(ticks)
                        if ok:
                            return True
            except Exception:
                self._manager = None

        if command == "play_pause":
            _send_media_vk(VK_MEDIA_PLAY_PAUSE)
            return True
        if command == "next":
            _send_media_vk(VK_MEDIA_NEXT_TRACK)
            return True
        if command == "prev":
            _send_media_vk(VK_MEDIA_PREV_TRACK)
            return True
        return False
