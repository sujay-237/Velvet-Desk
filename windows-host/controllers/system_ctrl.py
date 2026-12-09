import asyncio
import ctypes
import json
import re
import subprocess
import time
import winreg
from ctypes import wintypes
from typing import Any, Dict, List

import psutil

try:
    import screen_brightness_control as sbc
except Exception:
    sbc = None

try:
    from winrt.windows.devices.radios import Radio, RadioKind, RadioState
    from winrt.windows.devices.enumeration import DeviceInformation, DeviceInformationKind
    from winrt.windows.foundation import IPropertyValue
except Exception:
    Radio = None
    RadioKind = None
    RadioState = None
    DeviceInformation = None
    DeviceInformationKind = None
    IPropertyValue = None


ES_CONTINUOUS = 0x80000000
ES_SYSTEM_REQUIRED = 0x00000001
ES_DISPLAY_REQUIRED = 0x00000002

MOUSEEVENTF_MOVE = 0x0001
MOUSEEVENTF_LEFTDOWN = 0x0002
MOUSEEVENTF_LEFTUP = 0x0004
MOUSEEVENTF_RIGHTDOWN = 0x0008
MOUSEEVENTF_RIGHTUP = 0x0010
MOUSEEVENTF_MIDDLEDOWN = 0x0020
MOUSEEVENTF_MIDDLEUP = 0x0040
MOUSEEVENTF_WHEEL = 0x0800
MOUSEEVENTF_HWHEEL = 0x01000
KEYEVENTF_KEYUP = 0x0002

NUMPAD_VKS = {
    "0": 0x60,
    "1": 0x61,
    "2": 0x62,
    "3": 0x63,
    "4": 0x64,
    "5": 0x65,
    "6": 0x66,
    "7": 0x67,
    "8": 0x68,
    "9": 0x69,
    ".": 0x6E,
    "+": 0x6B,
    "-": 0x6D,
    "*": 0x6A,
    "/": 0x6F,
    "enter": 0x0D,
    "backspace": 0x08,
    "tab": 0x09,
    "esc": 0x1B,
    "space": 0x20,
}


class SystemController:
    """Handles Wi-Fi, Bluetooth, Brightness, Task Manager, Power, Caffeine, Focus Assist, and Trackpad."""

    def __init__(self) -> None:
        self._caffeine = False
        self._focus_assist = False
        self._cached_brightness = self._read_brightness()

    def _read_brightness(self) -> int:
        if sbc is None:
            return 75
        try:
            vals = sbc.get_brightness()
            if isinstance(vals, list) and vals:
                return int(vals[0])
            if isinstance(vals, (int, float)):
                return int(vals)
        except Exception:
            pass
        return 75

    def set_brightness(self, level: int) -> int:
        clamped = max(0, min(100, int(level)))
        self._cached_brightness = clamped
        if sbc is not None:
            try:
                sbc.set_brightness(clamped)
            except Exception:
                pass
        return self._cached_brightness

    def set_caffeine(self, enabled: bool) -> bool:
        self._caffeine = bool(enabled)
        try:
            flags = (
                ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED
                if self._caffeine
                else ES_CONTINUOUS
            )
            ctypes.windll.kernel32.SetThreadExecutionState(flags)
        except Exception:
            pass
        return self._caffeine

    def set_focus_assist(self, enabled: bool) -> bool:
        """Toggle Windows 11 Do Not Disturb / Quiet Hours via Notifications registry & Toast."""
        self._focus_assist = bool(enabled)
        try:
            key_path = r"Software\Microsoft\Windows\CurrentVersion\Notifications\Settings"
            with winreg.CreateKey(winreg.HKEY_CURRENT_USER, key_path) as key:
                winreg.SetValueEx(
                    key,
                    "NOC_GLOBAL_SETTING_TOASTS_ENABLED",
                    0,
                    winreg.REG_DWORD,
                    0 if self._focus_assist else 1,
                )
        except Exception:
            pass
        return self._focus_assist

    def get_top_processes(self, limit: int = 18) -> List[Dict[str, Any]]:
        procs: List[Dict[str, Any]] = []
        cpu_count = psutil.cpu_count(logical=True) or 1
        for p in psutil.process_iter(["pid", "name", "memory_info", "cpu_percent"]):
            try:
                info = p.info
                pid = int(info["pid"])
                if pid == 0:
                    continue
                name = info.get("name") or f"PID {pid}"
                mem = info.get("memory_info")
                ram_mb = round((mem.rss / (1024 * 1024)), 1) if mem else 0.0
                cpu = round(min(100.0, (info.get("cpu_percent") or 0.0) / cpu_count), 1)
                procs.append(
                    {
                        "pid": pid,
                        "name": name,
                        "cpuPercent": cpu,
                        "ramMb": ram_mb,
                    }
                )
            except Exception:
                continue

        procs.sort(key=lambda x: (x["cpuPercent"], x["ramMb"]), reverse=True)
        return procs[:limit]

    def kill_process(self, pid: int) -> Dict[str, Any]:
        try:
            p = psutil.Process(int(pid))
            name = p.name()
            p.terminate()
            try:
                p.wait(timeout=1.5)
            except psutil.TimeoutExpired:
                p.kill()
            return {"ok": True, "message": f"Terminated {name} ({pid})"}
        except Exception as exc:
            return {"ok": False, "message": f"Could not kill PID {pid}: {exc}"}

    def power_action(self, mode: str) -> Dict[str, Any]:
        try:
            if mode == "lock":
                ctypes.windll.user32.LockWorkStation()
                return {"ok": True, "message": "Workstation locked"}
            if mode == "sleep":
                subprocess.Popen(
                    ["rundll32.exe", "powrprof.dll,SetSuspendState", "0,1,0"],
                    creationflags=subprocess.CREATE_NO_WINDOW,
                )
                return {"ok": True, "message": "Entering Sleep"}
            if mode == "restart":
                subprocess.Popen(
                    ["shutdown", "/r", "/t", "3"],
                    creationflags=subprocess.CREATE_NO_WINDOW,
                )
                return {"ok": True, "message": "Restarting in 3s"}
        except Exception as exc:
            return {"ok": False, "message": f"Power command failed: {exc}"}
        return {"ok": False, "message": "Unknown power mode"}

    # --- Wi-Fi & Bluetooth ---
    def _run_hidden(self, cmd: List[str], timeout: float = 5.0) -> str:
        try:
            res = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=timeout,
                creationflags=subprocess.CREATE_NO_WINDOW,
            )
            return res.stdout or ""
        except Exception:
            return ""

    def _trigger_wlan_scan(self) -> None:
        """Trigger a fresh hardware Wi-Fi RF scan via wlanapi.dll so results are live, not cached."""
        try:
            wlanapi = ctypes.WinDLL("wlanapi")

            class GUID(ctypes.Structure):
                _fields_ = [
                    ("Data1", wintypes.DWORD),
                    ("Data2", wintypes.WORD),
                    ("Data3", wintypes.WORD),
                    ("Data4", ctypes.c_ubyte * 8),
                ]

            class WLAN_INTERFACE_INFO(ctypes.Structure):
                _fields_ = [
                    ("InterfaceGuid", GUID),
                    ("strInterfaceDescription", ctypes.c_wchar * 256),
                    ("isState", ctypes.c_int),
                ]

            class WLAN_INTERFACE_INFO_LIST(ctypes.Structure):
                _fields_ = [
                    ("dwNumberOfItems", wintypes.DWORD),
                    ("dwIndex", wintypes.DWORD),
                    ("InterfaceInfo", WLAN_INTERFACE_INFO * 1),
                ]

            neg_ver = wintypes.DWORD()
            handle = wintypes.HANDLE()
            if wlanapi.WlanOpenHandle(2, None, ctypes.byref(neg_ver), ctypes.byref(handle)) != 0:
                return
            try:
                plist = ctypes.POINTER(WLAN_INTERFACE_INFO_LIST)()
                if wlanapi.WlanEnumInterfaces(handle, None, ctypes.byref(plist)) == 0:
                    try:
                        count = plist.contents.dwNumberOfItems
                        for i in range(count):
                            guid = plist.contents.InterfaceInfo[i].InterfaceGuid
                            wlanapi.WlanScan(handle, ctypes.byref(guid), None, None, None)
                    finally:
                        wlanapi.WlanFreeMemory(plist)
            finally:
                wlanapi.WlanCloseHandle(handle, None)
        except Exception:
            pass

    def get_wifi_status(self) -> Dict[str, Any]:
        out = self._run_hidden(["netsh", "wlan", "show", "interfaces"])
        connected = "state                  : connected" in out.lower() or ": connected" in out.lower()
        ssid = ""
        m = re.search(r"^\s*SSID\s*:\s*(.+)$", out, re.MULTILINE)
        if m:
            ssid = m.group(1).strip()
        enabled = (
            "software off" not in out.lower()
            and "hardware off" not in out.lower()
            and "there is no wireless interface" not in out.lower()
        )
        return {"wifiEnabled": enabled, "wifiSsid": ssid if connected else ""}

    def scan_wifi(self, active_rf_scan: bool = True) -> List[Dict[str, Any]]:
        status = self.get_wifi_status()
        if not status["wifiEnabled"]:
            return []
        if active_rf_scan:
            self._trigger_wlan_scan()
            time.sleep(0.55)
        active_ssid = status["wifiSsid"]
        out = self._run_hidden(["netsh", "wlan", "show", "networks", "mode=bssid"])
        networks: Dict[str, Dict[str, Any]] = {}
        current_ssid = ""
        current_auth = ""
        for raw_line in out.splitlines():
            line = raw_line.strip()
            m_ssid = re.match(r"^SSID\s+\d+\s*:\s*(.*)$", line)
            if m_ssid:
                current_ssid = m_ssid.group(1).strip()
                current_auth = ""
                if current_ssid and current_ssid not in networks:
                    networks[current_ssid] = {
                        "ssid": current_ssid,
                        "signal": 0,
                        "secured": True,
                        "connected": current_ssid == active_ssid,
                    }
                continue
            if not current_ssid:
                continue
            if line.startswith("Authentication"):
                current_auth = line.split(":", 1)[1].strip()
                networks[current_ssid]["secured"] = "open" not in current_auth.lower()
            elif line.startswith("Signal"):
                m_sig = re.search(r"(\d+)%", line)
                if m_sig:
                    sig = int(m_sig.group(1))
                    if sig > networks[current_ssid]["signal"]:
                        networks[current_ssid]["signal"] = sig
        result = [n for n in networks.values() if n["signal"] > 0 or n["connected"]]
        result.sort(key=lambda n: (n["connected"], n["signal"]), reverse=True)
        return result[:12]

    async def get_radio_states_async(self) -> Dict[str, bool]:
        wifi_on = self.get_wifi_status()["wifiEnabled"]
        bt_on = True
        if Radio is not None and RadioKind is not None and RadioState is not None:
            try:
                radios = await Radio.get_radios_async()
                for r in radios:
                    if r.kind == RadioKind.WI_FI:
                        wifi_on = r.state == RadioState.ON
                    elif r.kind == RadioKind.BLUETOOTH:
                        bt_on = r.state == RadioState.ON
            except Exception:
                pass
        return {"wifiEnabled": wifi_on, "bluetoothEnabled": bt_on}

    async def toggle_wifi_async(self, enabled: bool) -> bool:
        if Radio is not None and RadioKind is not None and RadioState is not None:
            try:
                radios = await Radio.get_radios_async()
                for r in radios:
                    if r.kind == RadioKind.WI_FI:
                        await r.set_state_async(
                            RadioState.ON if enabled else RadioState.OFF
                        )
                        return enabled
            except Exception:
                pass
        action = "enable" if enabled else "disable"
        self._run_hidden(["netsh", "interface", "set", "interface", "Wi-Fi", action])
        return enabled

    def connect_wifi(self, ssid: str) -> Dict[str, Any]:
        if not ssid:
            return {"ok": False, "message": "Missing SSID"}
        out = self._run_hidden(["netsh", "wlan", "connect", f"name={ssid}"])
        ok = "successfully" in out.lower() or "completed" in out.lower()
        return {
            "ok": ok,
            "message": f"Connecting to {ssid}" if ok else (out.strip() or f"Profile '{ssid}' not saved"),
        }

    async def get_bluetooth_state_async(self) -> bool:
        states = await self.get_radio_states_async()
        return states["bluetoothEnabled"]

    async def toggle_bluetooth_async(self, enabled: bool) -> bool:
        if Radio is not None and RadioKind is not None and RadioState is not None:
            try:
                radios = await Radio.get_radios_async()
                for r in radios:
                    if r.kind == RadioKind.BLUETOOTH:
                        await r.set_state_async(
                            RadioState.ON if enabled else RadioState.OFF
                        )
                        return enabled
            except Exception:
                pass
        return enabled

    async def scan_bluetooth_live_async(self, duration_sec: float = 2.0) -> List[Dict[str, Any]]:
        """Discover currently present / connected Bluetooth & BLE devices (not stale registry entries)."""
        if DeviceInformation is None or DeviceInformationKind is None or IPropertyValue is None:
            return []

        aqs = (
            '(System.Devices.Aep.ProtocolId:="{e0cbf06c-cd8b-4647-bb8a-263b43f0f974}" '
            'OR System.Devices.Aep.ProtocolId:="{bb7bb05e-5972-42b5-94fc-76eaa7084d49}")'
        )
        props = ["System.Devices.Aep.IsConnected", "System.Devices.Aep.IsPresent"]

        found: Dict[str, Any] = {}
        watcher = DeviceInformation.create_watcher(
            aqs, props, DeviceInformationKind.ASSOCIATION_ENDPOINT
        )

        def on_added(_: Any, dev: Any) -> None:
            if dev and getattr(dev, "name", ""):
                found[dev.id] = dev

        def on_updated(_: Any, upd: Any) -> None:
            if upd and upd.id in found:
                try:
                    found[upd.id].update(upd)
                except Exception:
                    pass

        try:
            watcher.add_added(on_added)
            watcher.add_updated(on_updated)
            watcher.start()
            await asyncio.sleep(duration_sec)
            watcher.stop()
        except Exception:
            try:
                watcher.stop()
            except Exception:
                pass

        by_name: Dict[str, Dict[str, Any]] = {}
        for dev in found.values():
            name = (getattr(dev, "name", "") or "").strip()
            if not name:
                continue
            p = dict(dev.properties)
            conn_obj = p.get("System.Devices.Aep.IsConnected")
            pres_obj = p.get("System.Devices.Aep.IsPresent")
            is_conn = bool(conn_obj.as_(IPropertyValue).get_boolean()) if conn_obj else False
            is_pres = bool(pres_obj.as_(IPropertyValue).get_boolean()) if pres_obj else False
            is_paired = bool(getattr(dev.pairing, "is_paired", False))

            # Filter out offline saved devices — only show live nearby or connected devices
            if not is_conn and not is_pres:
                continue

            prev = by_name.get(name)
            if prev is None or (is_conn and not prev["connected"]) or (is_paired and not prev["paired"]):
                by_name[name] = {
                    "id": dev.id,
                    "name": name,
                    "connected": is_conn,
                    "paired": is_paired,
                }

        devices = list(by_name.values())
        devices.sort(key=lambda d: (d["connected"], d["paired"], d["name"].lower()), reverse=True)
        return devices[:14]

    async def toggle_bt_device_async(self, device_id: str, connect: bool) -> Dict[str, Any]:
        if DeviceInformation is not None and device_id:
            try:
                dev = await DeviceInformation.create_from_id_async(device_id)
                if dev and not dev.pairing.is_paired and connect:
                    res = await dev.pairing.pair_async()
                    return {
                        "ok": True,
                        "message": f"Pair status for {dev.name}: {res.status.name}",
                    }
            except Exception:
                pass
        # Open Windows Bluetooth quick settings for audio profile connect/disconnect
        try:
            subprocess.Popen(["cmd", "/c", "start", "ms-settings:bluetooth"], creationflags=subprocess.CREATE_NO_WINDOW)
            return {
                "ok": True,
                "message": "Opened Windows Bluetooth settings",
            }
        except Exception as exc:
            return {"ok": False, "message": f"Bluetooth action failed: {exc}"}

    async def scan_networks_async(self) -> Dict[str, Any]:
        wifi_status = self.get_wifi_status()
        radios = await self.get_radio_states_async()
        wifi_enabled = radios["wifiEnabled"]
        bt_enabled = radios["bluetoothEnabled"]

        wifi_task = asyncio.to_thread(self.scan_wifi, True) if wifi_enabled else asyncio.sleep(0, result=[])
        bt_task = self.scan_bluetooth_live_async(2.0) if bt_enabled else asyncio.sleep(0, result=[])
        wifi_list, bt_devices = await asyncio.gather(wifi_task, bt_task)

        return {
            "wifiEnabled": wifi_enabled,
            "wifiSsid": wifi_status["wifiSsid"] if wifi_enabled else "",
            "wifiList": wifi_list,
            "bluetoothEnabled": bt_enabled,
            "bluetoothDevices": bt_devices,
        }

    def get_system_snapshot(self, include_processes: bool = False) -> Dict[str, Any]:
        wifi_status = self.get_wifi_status()
        snap = {
            "brightness": self._cached_brightness,
            "caffeine": self._caffeine,
            "focusAssist": self._focus_assist,
            "wifiEnabled": wifi_status["wifiEnabled"],
            "wifiSsid": wifi_status["wifiSsid"],
            "bluetoothEnabled": True,
            "processes": self.get_top_processes() if include_processes else [],
        }
        return snap

    # --- Trackpad / Mouse / Numpad ---
    def mouse_move(self, dx: float, dy: float) -> None:
        ctypes.windll.user32.mouse_event(MOUSEEVENTF_MOVE, int(round(dx)), int(round(dy)), 0, 0)

    def mouse_click(self, button: str = "left", double: bool = False) -> None:
        user32 = ctypes.windll.user32
        if button == "right":
            down, up = MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP
        elif button == "middle":
            down, up = MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP
        else:
            down, up = MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP

        repeats = 2 if double else 1
        for _ in range(repeats):
            user32.mouse_event(down, 0, 0, 0, 0)
            user32.mouse_event(up, 0, 0, 0, 0)

    def mouse_scroll(self, dx: float = 0, dy: float = 0) -> None:
        user32 = ctypes.windll.user32
        if dy:
            user32.mouse_event(MOUSEEVENTF_WHEEL, 0, 0, int(round(dy * 120)), 0)
        if dx:
            user32.mouse_event(MOUSEEVENTF_HWHEEL, 0, 0, int(round(dx * 120)), 0)

    def send_numpad_key(self, key: str) -> None:
        k = (key or "").lower()
        vk = NUMPAD_VKS.get(k)
        if vk is None and len(k) == 1:
            vk = ord(k.upper())
        if vk is None:
            return
        user32 = ctypes.windll.user32
        user32.keybd_event(vk, 0, 0, 0)
        user32.keybd_event(vk, 0, KEYEVENTF_KEYUP, 0)
