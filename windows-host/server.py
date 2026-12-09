import asyncio
import json
import socket
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Callable, Dict, Optional, Set

from fastapi import FastAPI, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from config import ConfigManager, get_local_ip
from controllers.audio import AudioController
from controllers.context import ContextController
from controllers.extras import (
    AutoAdbWatcher,
    ClipboardSyncController,
    NotificationMirrorController,
    apply_audio_profile,
)
from controllers.launcher import LauncherController
from controllers.media import MediaController
from controllers.panic import PanicController
from controllers.screen import ScreenStreamController
from controllers.system_ctrl import SystemController
from controllers.telemetry import TelemetryController


class VelvetHostEngine:
    """Central FastAPI + WebSocket engine coordinating all Windows controllers."""

    def __init__(
        self,
        cfg: ConfigManager,
        on_clients_changed: Optional[Callable[[int], None]] = None,
        on_mobile_status: Optional[Callable[[Dict[str, Any]], None]] = None,
    ) -> None:
        self.cfg = cfg
        self.on_clients_changed = on_clients_changed
        self.on_mobile_status = on_mobile_status

        self.telemetry = TelemetryController()
        self.media = MediaController()
        self.audio = AudioController()
        self.panic = PanicController(self.audio)
        self.launcher = LauncherController(self.cfg)
        self.context = ContextController(self.launcher, self.cfg)
        self.system = SystemController()
        self.screen = ScreenStreamController()
        self.clipboard = ClipboardSyncController()
        self.notifications = NotificationMirrorController()
        self.adb = AutoAdbWatcher(port=self.cfg.port)

        self.clients: Set[WebSocket] = set()
        self.mobile_status: Dict[str, Any] = {
            "batteryPercent": None,
            "batteryCharging": False,
            "activePanel": "clock",
            "keepAwake": True,
        }
        self._loop: Optional[asyncio.AbstractEventLoop] = None
        self._com_executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="VelvetCOM")
        self._last_media_sig: str = ""
        self._last_audio_sig: str = ""
        self._last_panic_sig: str = ""
        self._last_context_sig: str = ""
        self._last_sys_sig: str = ""
        self._last_clip_sig: str = ""
        self._last_notif_sig: str = ""
        self._last_adb_sig: str = ""
        self._tick_count: int = 0

        self.app = self._build_app()

    def _build_app(self) -> FastAPI:
        app = FastAPI(title="VelvetDesk Host", version="1.0.0")
        app.add_middleware(
            CORSMiddleware,
            allow_origins=["*"],
            allow_methods=["*"],
            allow_headers=["*"],
        )

        @app.on_event("startup")
        async def _on_startup() -> None:
            try:
                import winrt.runtime as wr
                wr.init_apartment(wr.MTA)
            except Exception:
                pass
            self._loop = asyncio.get_running_loop()
            asyncio.create_task(self._broadcast_loop())
            asyncio.create_task(self._screen_stream_loop())
            asyncio.create_task(self._extras_loop())

        @app.get("/health")
        async def health() -> Dict[str, Any]:
            return {
                "ok": True,
                "hostName": socket.gethostname(),
                "port": self.cfg.port,
                "clients": len(self.clients),
            }

        @app.get("/api/info")
        async def api_info() -> Dict[str, Any]:
            return {
                "hostName": socket.gethostname(),
                "ip": get_local_ip(),
                "port": self.cfg.port,
                "version": "1.0.0",
            }

        @app.websocket("/ws")
        async def websocket_endpoint(
            websocket: WebSocket, token: str = Query(default="")
        ) -> None:
            if token != self.cfg.pin:
                await websocket.close(code=4001, reason="Invalid pairing PIN")
                return

            await websocket.accept()

            try:
                hello = await self._build_full_state()
                await websocket.send_text(
                    json.dumps(
                        {
                            "type": "hello",
                            "hostName": socket.gethostname(),
                            "version": "1.0.0",
                            "state": hello,
                        }
                    )
                )
                self.clients.add(websocket)
                self._notify_clients()

                while True:
                    raw = await websocket.receive_text()
                    try:
                        msg = json.loads(raw)
                    except Exception:
                        continue
                    await self._handle_command(websocket, msg)
            except WebSocketDisconnect:
                pass
            except Exception:
                pass
            finally:
                self.clients.discard(websocket)
                if not self.clients:
                    self.screen.active = False
                self._notify_clients()

        return app

    def _notify_clients(self) -> None:
        if self.on_clients_changed:
            try:
                self.on_clients_changed(len(self.clients))
            except Exception:
                pass

    async def _run_com(self, fn: Callable[..., Any], *args: Any) -> Any:
        loop = asyncio.get_running_loop()
        return await loop.run_in_executor(self._com_executor, fn, *args)

    async def _build_full_state(self) -> Dict[str, Any]:
        tel = await self._run_com(self.telemetry.get_snapshot)
        med = await self.media.get_snapshot_async()
        aud = await self._run_com(self.audio.get_snapshot)
        pan = await self._run_com(self.panic.get_snapshot, aud)
        ctx = await asyncio.to_thread(self.context.get_snapshot)
        sys_snap = await asyncio.to_thread(self.system.get_system_snapshot, True)
        radios = await self.system.get_radio_states_async()
        sys_snap["wifiEnabled"] = radios["wifiEnabled"]
        sys_snap["bluetoothEnabled"] = radios["bluetoothEnabled"]
        quick_wifi = (
            await asyncio.to_thread(self.system.scan_wifi, False)
            if radios["wifiEnabled"]
            else []
        )
        return {
            "telemetry": tel,
            "media": med,
            "audio": aud,
            "panic": pan,
            "context": ctx,
            "system": sys_snap,
            "networks": {
                "wifiEnabled": radios["wifiEnabled"],
                "wifiSsid": sys_snap.get("wifiSsid", "") if radios["wifiEnabled"] else "",
                "wifiList": quick_wifi,
                "bluetoothEnabled": radios["bluetoothEnabled"],
                "bluetoothDevices": [],
            },
            "launcherApps": self.launcher.get_launcher_apps(),
            "presets": self.context.get_presets(),
            "monitors": self.screen.get_monitors(),
            "windowTargets": self.screen.get_window_targets(),
            "audioProfiles": self.cfg.data.get("audioProfiles", []),
            "clipboard": self.clipboard.poll_snapshot(),
            "notifications": [],
            "adb": self.adb.poll_and_reverse(bool(self.cfg.data.get("autoAdb", True))),
            "ai": self.cfg.data.get("ai", {}),
        }

    async def _broadcast(self, payload: Dict[str, Any]) -> None:
        if not self.clients:
            return
        text = json.dumps(payload)
        dead = []
        for ws in list(self.clients):
            try:
                await ws.send_text(text)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.clients.discard(ws)
        if dead:
            self._notify_clients()

    async def _send_toast(
        self, ws: WebSocket, message: str, level: str = "info"
    ) -> None:
        try:
            await ws.send_text(
                json.dumps({"type": "toast", "level": level, "message": message})
            )
        except Exception:
            pass

    def send_mobile_command_from_thread(self, command: str, payload: Optional[Dict[str, Any]] = None) -> None:
        """Thread-safe bridge allowing Windows Desktop Console to control connected phones."""
        if self._loop is None:
            return
        msg = {"type": "mobile_cmd", "command": command, "payload": payload or {}}
        asyncio.run_coroutine_threadsafe(self._broadcast(msg), self._loop)

    def broadcast_ai_config_from_thread(self) -> None:
        if self._loop is None:
            return
        msg = {"type": "ai_config", "data": self.cfg.data.get("ai", {})}
        asyncio.run_coroutine_threadsafe(self._broadcast(msg), self._loop)

    async def _screen_stream_loop(self) -> None:
        """Streams Second Screen JPEG frames at ~10-14 FPS ONLY while mobile viewer is active."""
        while True:
            try:
                if self.clients and self.screen.active:
                    frame = await asyncio.to_thread(self.screen.capture_frame_b64)
                    if frame.get("ok"):
                        await self._broadcast({"type": "screen_frame", "data": frame})
                    delay = 0.08 if self.screen.quality == "eco" else (0.095 if self.screen.quality == "balanced" else 0.13)
                    await asyncio.sleep(delay)
                else:
                    await asyncio.sleep(0.25)
            except asyncio.CancelledError:
                break
            except Exception:
                await asyncio.sleep(0.3)

    async def _extras_loop(self) -> None:
        """Background sync for Auto-ADB USB Reverse, Clipboard Sync, and Windows Notifications."""
        tick = 0
        while True:
            try:
                # Auto-ADB runs even before any WS client is connected so USB plugging auto-links!
                if tick % 3 == 0:
                    adb_stat = await asyncio.to_thread(
                        self.adb.poll_and_reverse, bool(self.cfg.data.get("autoAdb", True))
                    )
                    adb_sig = json.dumps(adb_stat, sort_keys=True)
                    if adb_sig != self._last_adb_sig:
                        self._last_adb_sig = adb_sig
                        if self.clients:
                            await self._broadcast({"type": "adb_status", "data": adb_stat})

                if self.clients:
                    clip = await asyncio.to_thread(self.clipboard.poll_snapshot)
                    clip_sig = f"{clip.get('text', '')}::{clip.get('source', '')}"
                    if clip_sig != self._last_clip_sig:
                        self._last_clip_sig = clip_sig
                        await self._broadcast({"type": "clipboard", "data": clip})

                    if tick % 2 == 0:
                        notifs = await self.notifications.get_notifications_async()
                        notif_sig = json.dumps(notifs, sort_keys=True)
                        if notif_sig != self._last_notif_sig:
                            self._last_notif_sig = notif_sig
                            await self._broadcast({"type": "notifications", "data": notifs})

                tick += 1
                await asyncio.sleep(1.2)
            except asyncio.CancelledError:
                break
            except Exception:
                await asyncio.sleep(1.5)

    async def _push_media_if_changed(self, force: bool = False) -> None:
        med = await self.media.get_snapshot_async()
        med_sig = json.dumps(
            {k: v for k, v in med.items() if k != "albumArtBase64"},
            sort_keys=True,
        )
        if force or med_sig != self._last_media_sig:
            self._last_media_sig = med_sig
            await self._broadcast({"type": "media", "data": med})

    async def _broadcast_loop(self) -> None:
        """1Hz telemetry + fast 200ms media & context polling on single stable threads."""
        while True:
            try:
                if self.clients:
                    await self._push_media_if_changed()

                    ctx = await asyncio.to_thread(self.context.get_snapshot)
                    ctx_sig = f"{ctx['profileId']}::{ctx['processName']}::{ctx['windowTitle']}"
                    if ctx_sig != self._last_context_sig:
                        self._last_context_sig = ctx_sig
                        await self._broadcast({"type": "context", "data": ctx})

                    # Every 1 second (5 ticks * 200ms): telemetry, audio, panic, system
                    if self._tick_count % 5 == 0:
                        tel = await self._run_com(self.telemetry.get_snapshot)
                        await self._broadcast({"type": "telemetry", "data": tel})

                        aud = await self._run_com(self.audio.get_snapshot)
                        aud_sig = json.dumps(aud, sort_keys=True)
                        if aud_sig != self._last_audio_sig:
                            self._last_audio_sig = aud_sig
                            await self._broadcast({"type": "audio", "data": aud})

                        pan = await self._run_com(self.panic.get_snapshot, aud)
                        pan_sig = json.dumps(pan, sort_keys=True)
                        if pan_sig != self._last_panic_sig:
                            self._last_panic_sig = pan_sig
                            await self._broadcast({"type": "panic", "data": pan})

                        include_procs = self._tick_count % 15 == 0
                        sys_snap = await asyncio.to_thread(
                            self.system.get_system_snapshot, include_procs
                        )
                        sys_snap["bluetoothEnabled"] = (
                            await self.system.get_bluetooth_state_async()
                        )
                        sys_sig = json.dumps(sys_snap, sort_keys=True)
                        if include_procs or sys_sig != self._last_sys_sig:
                            self._last_sys_sig = sys_sig
                            await self._broadcast({"type": "system", "data": sys_snap})

                    self._tick_count += 1
                await asyncio.sleep(0.2)
            except asyncio.CancelledError:
                break
            except Exception:
                await asyncio.sleep(0.5)

    async def _handle_command(self, ws: WebSocket, msg: Dict[str, Any]) -> None:
        action = msg.get("action", "")
        payload = msg.get("payload") or {}

        if action == "state.refresh":
            state = await self._build_full_state()
            await ws.send_text(
                json.dumps(
                    {
                        "type": "hello",
                        "hostName": socket.gethostname(),
                        "version": "1.0.0",
                        "state": state,
                    }
                )
            )
            return

        if action == "media.command":
            cmd = str(payload.get("command", ""))
            pos = payload.get("positionSec")
            await self.media.execute_command_async(cmd, pos)
            await asyncio.sleep(0.05)
            await self._push_media_if_changed(force=True)
            await asyncio.sleep(0.18)
            await self._push_media_if_changed()
            return

        if action == "audio.set_master":
            await self._run_com(
                self.audio.set_master, payload.get("volume"), payload.get("muted")
            )
            aud = await self._run_com(self.audio.get_snapshot)
            await self._broadcast({"type": "audio", "data": aud})
            return

        if action == "audio.set_session":
            await self._run_com(
                self.audio.set_session,
                str(payload.get("sessionId", "")),
                payload.get("volume"),
                payload.get("muted"),
            )
            aud = await self._run_com(self.audio.get_snapshot)
            await self._broadcast({"type": "audio", "data": aud})
            return

        if action == "audio.set_output":
            ok = await self._run_com(
                self.audio.set_default_output, str(payload.get("deviceId", ""))
            )
            aud = await self._run_com(self.audio.get_snapshot)
            await self._broadcast({"type": "audio", "data": aud})
            if ok:
                await self._send_toast(ws, "Switched audio output device")
            return

        if action == "panic.toggle_mic":
            pan = await self._run_com(self.panic.toggle_mic, payload.get("muted"))
            await self._broadcast({"type": "panic", "data": pan})
            aud = await self._run_com(self.audio.get_snapshot)
            await self._broadcast({"type": "audio", "data": aud})
            return

        if action == "panic.toggle_camera":
            ctx = await asyncio.to_thread(self.context.get_active_window_info)
            pan = await self._run_com(
                self.panic.toggle_camera,
                payload.get("muted"),
                ctx.get("windowTitle", ""),
            )
            await self._broadcast({"type": "panic", "data": pan})
            return

        if action == "panic.toggle_deafen":
            pan = await self._run_com(
                self.panic.toggle_deafen, payload.get("deafened")
            )
            await self._broadcast({"type": "panic", "data": pan})
            aud = await self._run_com(self.audio.get_snapshot)
            await self._broadcast({"type": "audio", "data": aud})
            return

        if action == "app.launch":
            res = await asyncio.to_thread(
                self.launcher.launch, str(payload.get("appId", ""))
            )
            await self._send_toast(
                ws, res.get("message", "Launched"), "info" if res.get("ok") else "error"
            )
            return

        if action == "shortcut.trigger":
            res = await asyncio.to_thread(
                self.context.trigger_shortcut,
                str(payload.get("kind", "")),
                str(payload.get("payload", "")),
            )
            await self._send_toast(
                ws, res.get("message", "Triggered"), "info" if res.get("ok") else "error"
            )
            return

        if action == "shortcut.save_custom":
            res = await asyncio.to_thread(
                self.context.save_custom_shortcut,
                str(payload.get("profileId", "global")),
                str(payload.get("label", "Macro")),
                str(payload.get("kind", "hotkey")),
                str(payload.get("payload", "")),
                str(payload.get("icon", "sparkles")),
            )
            ctx = await asyncio.to_thread(self.context.get_snapshot)
            await self._broadcast({"type": "context", "data": ctx})
            await self._send_toast(ws, res.get("message", "Saved custom macro"))
            return

        if action == "shortcut.delete_custom":
            res = await asyncio.to_thread(
                self.context.delete_custom_shortcut,
                str(payload.get("profileId", "global")),
                str(payload.get("shortcutId", "")),
            )
            ctx = await asyncio.to_thread(self.context.get_snapshot)
            await self._broadcast({"type": "context", "data": ctx})
            await self._send_toast(ws, res.get("message", "Removed custom macro"))
            return

        if action == "preset.activate":
            res = await self._run_com(
                self.context.activate_preset,
                str(payload.get("presetId", "")),
                self.audio,
                self.system,
            )
            await self._send_toast(ws, res.get("message", "Preset activated"))
            sys_snap = await asyncio.to_thread(self.system.get_system_snapshot, True)
            await self._broadcast({"type": "system", "data": sys_snap})
            aud = await self._run_com(self.audio.get_snapshot)
            await self._broadcast({"type": "audio", "data": aud})
            pan = await self._run_com(self.panic.get_snapshot, aud)
            await self._broadcast({"type": "panic", "data": pan})
            return

        if action == "focus.set":
            enabled = bool(payload.get("enabled", False))
            await asyncio.to_thread(self.system.set_focus_assist, enabled)
            sys_snap = await asyncio.to_thread(self.system.get_system_snapshot, False)
            await self._broadcast({"type": "system", "data": sys_snap})
            await self._send_toast(
                ws,
                "Windows Focus Assist enabled" if enabled else "Focus Assist turned off",
            )
            return

        if action == "system.brightness":
            await asyncio.to_thread(
                self.system.set_brightness, int(payload.get("level", 70))
            )
            sys_snap = await asyncio.to_thread(self.system.get_system_snapshot, False)
            await self._broadcast({"type": "system", "data": sys_snap})
            return

        if action == "system.caffeine":
            enabled = await asyncio.to_thread(
                self.system.set_caffeine, bool(payload.get("enabled", False))
            )
            sys_snap = await asyncio.to_thread(self.system.get_system_snapshot, False)
            await self._broadcast({"type": "system", "data": sys_snap})
            await self._send_toast(
                ws, "Caffeine Keep-Awake active" if enabled else "Caffeine turned off"
            )
            return

        if action == "system.power":
            res = await asyncio.to_thread(
                self.system.power_action, str(payload.get("mode", ""))
            )
            await self._send_toast(ws, res.get("message", "Power action sent"))
            return

        if action == "process.list":
            sys_snap = await asyncio.to_thread(self.system.get_system_snapshot, True)
            await self._broadcast({"type": "system", "data": sys_snap})
            return

        if action == "process.kill":
            res = await asyncio.to_thread(
                self.system.kill_process, int(payload.get("pid", 0))
            )
            await self._send_toast(
                ws, res.get("message", "Killed"), "info" if res.get("ok") else "error"
            )
            sys_snap = await asyncio.to_thread(self.system.get_system_snapshot, True)
            await self._broadcast({"type": "system", "data": sys_snap})
            return

        if action == "net.scan":
            nets = await self.system.scan_networks_async()
            await ws.send_text(json.dumps({"type": "networks", "data": nets}))
            return

        if action == "wifi.toggle":
            enabled = bool(payload.get("enabled", True))
            await self.system.toggle_wifi_async(enabled)
            radios = await self.system.get_radio_states_async()
            wifi_status = self.system.get_wifi_status()
            await self._broadcast(
                {
                    "type": "networks",
                    "data": {
                        "wifiEnabled": radios["wifiEnabled"],
                        "wifiSsid": wifi_status["wifiSsid"] if radios["wifiEnabled"] else "",
                        "wifiList": [],
                        "bluetoothEnabled": radios["bluetoothEnabled"],
                        "bluetoothDevices": [],
                        "radioOnly": True,
                    },
                }
            )
            if enabled:
                async def _delayed_wifi_scan() -> None:
                    await asyncio.sleep(1.5)
                    nets = await self.system.scan_networks_async()
                    await self._broadcast({"type": "networks", "data": nets})

                asyncio.create_task(_delayed_wifi_scan())
            return

        if action == "wifi.connect":
            res = await asyncio.to_thread(
                self.system.connect_wifi, str(payload.get("ssid", ""))
            )
            await self._send_toast(
                ws, res.get("message", ""), "info" if res.get("ok") else "error"
            )
            await asyncio.sleep(0.8)
            nets = await self.system.scan_networks_async()
            await self._broadcast({"type": "networks", "data": nets})
            return

        if action == "bt.toggle":
            enabled = bool(payload.get("enabled", True))
            await self.system.toggle_bluetooth_async(enabled)
            radios = await self.system.get_radio_states_async()
            wifi_status = self.system.get_wifi_status()
            await self._broadcast(
                {
                    "type": "networks",
                    "data": {
                        "wifiEnabled": radios["wifiEnabled"],
                        "wifiSsid": wifi_status["wifiSsid"] if radios["wifiEnabled"] else "",
                        "wifiList": [],
                        "bluetoothEnabled": radios["bluetoothEnabled"],
                        "bluetoothDevices": [],
                        "radioOnly": True,
                    },
                }
            )
            if enabled:
                async def _delayed_bt_scan() -> None:
                    await asyncio.sleep(0.9)
                    nets = await self.system.scan_networks_async()
                    await self._broadcast({"type": "networks", "data": nets})

                asyncio.create_task(_delayed_bt_scan())
            return

        if action == "bt.connect":
            res = await self.system.toggle_bt_device_async(
                str(payload.get("deviceId", "")),
                bool(payload.get("connect", True)),
            )
            await self._send_toast(ws, res.get("message", ""))
            await asyncio.sleep(0.6)
            nets = await self.system.scan_networks_async()
            await self._broadcast({"type": "networks", "data": nets})
            return

        if action == "input.mouse_move":
            self.system.mouse_move(
                float(payload.get("dx", 0)), float(payload.get("dy", 0))
            )
            return

        if action == "input.mouse_click":
            self.system.mouse_click(
                str(payload.get("button", "left")), bool(payload.get("double", False))
            )
            return

        if action == "input.mouse_scroll":
            self.system.mouse_scroll(
                float(payload.get("dx", 0)), float(payload.get("dy", 0))
            )
            return

        if action == "input.key":
            self.system.send_numpad_key(str(payload.get("key", "")))
            return

        if action == "input.scrub":
            # Rotary scrubber seeks media when active or sends fine horizontal/arrow scrub
            delta = float(payload.get("delta", 0))
            med = await self.media.get_snapshot_async()
            if med.get("available") and med.get("durationSec", 0) > 0:
                new_pos = max(
                    0.0,
                    min(
                        float(med["durationSec"]),
                        float(med.get("positionSec", 0.0)) + delta,
                    ),
                )
                await self.media.execute_command_async("seek", new_pos)
            else:
                self.system.send_numpad_key("right" if delta > 0 else "left")
            return

        if action == "screen.start":
            self.screen.active = True
            self.screen.source_type = str(payload.get("sourceType", "monitor"))
            if payload.get("monitorIndex"):
                self.screen.monitor_index = int(payload["monitorIndex"])
            if payload.get("targetHwnd"):
                self.screen.target_hwnd = int(payload["targetHwnd"])
            if payload.get("quality"):
                self.screen.quality = str(payload["quality"])
            mons = await asyncio.to_thread(self.screen.get_monitors)
            wins = await asyncio.to_thread(self.screen.get_window_targets)
            await ws.send_text(json.dumps({"type": "monitors", "data": mons}))
            await ws.send_text(json.dumps({"type": "window_targets", "data": wins}))
            return

        if action == "screen.stop":
            self.screen.active = False
            return

        if action == "screen.config":
            if payload.get("sourceType"):
                self.screen.source_type = str(payload["sourceType"])
            if payload.get("monitorIndex"):
                self.screen.monitor_index = int(payload["monitorIndex"])
            if payload.get("targetHwnd") is not None:
                self.screen.target_hwnd = int(payload["targetHwnd"] or 0)
            if payload.get("quality"):
                self.screen.quality = str(payload["quality"])
            return

        if action == "screen.windows":
            wins = await asyncio.to_thread(self.screen.get_window_targets)
            mons = await asyncio.to_thread(self.screen.get_monitors)
            await ws.send_text(json.dumps({"type": "window_targets", "data": wins}))
            await ws.send_text(json.dumps({"type": "monitors", "data": mons}))
            return

        if action == "screen.touch":
            await asyncio.to_thread(
                self.screen.touch_at,
                float(payload.get("normX", 0.5)),
                float(payload.get("normY", 0.5)),
                str(payload.get("action", "tap")),
                payload.get("monitorIndex"),
            )
            return

        if action == "screen.scroll":
            await asyncio.to_thread(
                self.screen.scroll_at,
                float(payload.get("normX", 0.5)),
                float(payload.get("normY", 0.5)),
                float(payload.get("dy", 0)),
                payload.get("monitorIndex"),
            )
            return

        if action == "screen.key":
            await asyncio.to_thread(
                self.screen.send_keyboard,
                str(payload.get("text", "")),
                str(payload.get("hotkey", "")),
            )
            return

        if action == "screen.display_mode":
            res = await asyncio.to_thread(
                self.screen.set_display_mode, str(payload.get("mode", "extend"))
            )
            if res.get("monitors"):
                await ws.send_text(json.dumps({"type": "monitors", "data": res["monitors"]}))
            await self._send_toast(ws, res.get("message", "Display updated"))
            return

        if action == "clipboard.set":
            clip = await asyncio.to_thread(
                self.clipboard.set_from_mobile, str(payload.get("text", ""))
            )
            self._last_clip_sig = f"{clip.get('text', '')}::{clip.get('source', '')}"
            await self._broadcast({"type": "clipboard", "data": clip})
            await self._send_toast(ws, "Synced to Windows clipboard")
            return

        if action == "notifications.dismiss":
            await asyncio.to_thread(self.notifications.dismiss, str(payload.get("id", "")))
            notifs = await self.notifications.get_notifications_async()
            await self._broadcast({"type": "notifications", "data": notifs})
            return

        if action == "notifications.focus":
            await asyncio.to_thread(self.notifications.focus_app, str(payload.get("app", "")))
            return

        if action == "profile.apply":
            res = await self._run_com(
                apply_audio_profile,
                str(payload.get("profileId", "focus")),
                self.cfg,
                self.audio,
                self.system,
            )
            aud = await self._run_com(self.audio.get_snapshot)
            pan = await self._run_com(self.panic.get_snapshot, aud)
            sys_snap = await asyncio.to_thread(self.system.get_system_snapshot, False)
            await self._broadcast({"type": "audio", "data": aud})
            await self._broadcast({"type": "panic", "data": pan})
            await self._broadcast({"type": "system", "data": sys_snap})
            await self._send_toast(ws, res.get("message", "Profile applied"))
            return

        if action == "adb.reverse":
            res = await asyncio.to_thread(self.adb.run_reverse_now)
            await self._broadcast({"type": "adb_status", "data": res["status"]})
            await self._send_toast(ws, res.get("message", ""), "info" if res.get("ok") else "error")
            return

        if action == "ai.update":
            ai_cfg = self.cfg.data.setdefault("ai", {})
            if "enabled" in payload:
                ai_cfg["enabled"] = bool(payload["enabled"])
            if "groqApiKey" in payload:
                ai_cfg["groqApiKey"] = str(payload["groqApiKey"]).strip()
            if "model" in payload:
                ai_cfg["model"] = str(payload["model"]).strip() or "openai/gpt-oss-120b"
            if "voiceWakeup" in payload:
                ai_cfg["voiceWakeup"] = bool(payload["voiceWakeup"])
            if "readAloud" in payload:
                ai_cfg["readAloud"] = bool(payload["readAloud"])
            if "wakeWords" in payload:
                ai_cfg["wakeWords"] = str(payload["wakeWords"]).strip()
            if "wakeSensitivity" in payload:
                ai_cfg["wakeSensitivity"] = str(payload["wakeSensitivity"]).strip()
            self.cfg.save()
            await self._broadcast({"type": "ai_config", "data": ai_cfg})
            return

        if action == "mobile.status":
            self.mobile_status = {
                "batteryPercent": payload.get("batteryPercent"),
                "batteryCharging": bool(payload.get("batteryCharging", False)),
                "activePanel": str(payload.get("activePanel", "clock")),
                "keepAwake": bool(payload.get("keepAwake", True)),
            }
            if self.on_mobile_status:
                try:
                    self.on_mobile_status(self.mobile_status)
                except Exception:
                    pass
            return
