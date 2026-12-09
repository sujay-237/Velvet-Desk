import time
from typing import Any, Dict, Optional

import psutil

try:
    import pythoncom
    import wmi
except Exception:
    pythoncom = None
    wmi = None


class TelemetryController:
    """Collects CPU, temperature, RAM, network throughput, and battery telemetry."""

    def __init__(self) -> None:
        self._last_net = psutil.net_io_counters()
        self._last_time = time.monotonic()
        self._last_wmi_check = 0.0
        self._cached_cpu_temp: Optional[float] = None
        self._cached_gpu_temp: Optional[float] = None
        self._cached_battery_health: str = "Good"
        self._wmi_com_threads: set[int] = set()
        self._wmi_root_cache: Dict[str, Any] = {}
        # Prime cpu_percent
        psutil.cpu_percent(interval=None)

    def _get_wmi(self, namespace: str) -> Any:
        if wmi is None:
            return None
        if namespace in self._wmi_root_cache:
            return self._wmi_root_cache[namespace]
        conn = wmi.WMI(namespace=namespace)
        self._wmi_root_cache[namespace] = conn
        return conn

    def _poll_wmi_sensors(self) -> None:
        now = time.monotonic()
        if now - self._last_wmi_check < 4.0:
            return
        self._last_wmi_check = now
        if wmi is None or pythoncom is None:
            return

        import threading
        tid = threading.get_ident()
        if tid not in self._wmi_com_threads:
            try:
                pythoncom.CoInitialize()
            except Exception:
                pass
            self._wmi_com_threads.add(tid)

        try:
            for ns in (r"root\LibreHardwareMonitor", r"root\OpenHardwareMonitor"):
                try:
                    hw = self._get_wmi(ns)
                    if hw is None:
                        continue
                    sensors = hw.Sensor()
                    for sensor in sensors:
                        if getattr(sensor, "SensorType", "") == "Temperature":
                            name = (getattr(sensor, "Name", "") or "").lower()
                            val = getattr(sensor, "Value", None)
                            if val is None:
                                continue
                            if "cpu" in name or "package" in name or "core" in name:
                                self._cached_cpu_temp = round(float(val), 1)
                            elif "gpu" in name:
                                self._cached_gpu_temp = round(float(val), 1)
                    if self._cached_cpu_temp is not None:
                        break
                except Exception:
                    self._wmi_root_cache.pop(ns, None)
                    continue

            if self._cached_cpu_temp is None:
                try:
                    w = self._get_wmi(r"root\wmi")
                    zones = w.MSAcpi_ThermalZoneTemperature() if w else []
                    if zones:
                        temps = []
                        for z in zones:
                            k10 = getattr(z, "CurrentTemperature", None)
                            if k10:
                                c = (float(k10) / 10.0) - 273.15
                                if 10.0 < c < 120.0:
                                    temps.append(c)
                        if temps:
                            self._cached_cpu_temp = round(max(temps), 1)
                except Exception:
                    self._wmi_root_cache.pop(r"root\wmi", None)

            try:
                w = self._get_wmi(r"root\wmi")
                static_list = w.BatteryStaticData() if w else []
                full_list = w.BatteryFullChargedCapacity() if w else []
                if static_list and full_list:
                    designed = getattr(static_list[0], "DesignedCapacity", 0) or 0
                    full = getattr(full_list[0], "FullChargedCapacity", 0) or 0
                    if designed > 0 and full > 0:
                        pct = min(100, round((full / designed) * 100))
                        label = "Healthy" if pct >= 80 else ("Fair" if pct >= 60 else "Degraded")
                        self._cached_battery_health = f"{label} ({pct}%)"
            except Exception:
                pass
        except Exception:
            pass

    def get_snapshot(self) -> Dict[str, Any]:
        self._poll_wmi_sensors()

        now = time.monotonic()
        elapsed = max(0.2, now - self._last_time)
        net = psutil.net_io_counters()
        up_kbps = ((net.bytes_sent - self._last_net.bytes_sent) / 1024.0) / elapsed
        down_kbps = ((net.bytes_recv - self._last_net.bytes_recv) / 1024.0) / elapsed
        self._last_net = net
        self._last_time = now

        mem = psutil.virtual_memory()
        ram_used_gb = round((mem.total - mem.available) / (1024 ** 3), 1)
        ram_total_gb = round(mem.total / (1024 ** 3), 1)

        bat = psutil.sensors_battery()
        if bat is not None:
            bat_pct = int(round(bat.percent))
            bat_plugged = bool(bat.power_plugged)
            bat_charging = bool(bat.power_plugged and bat_pct < 100)
            bat_health = self._cached_battery_health
        else:
            bat_pct = 100
            bat_plugged = True
            bat_charging = False
            bat_health = "AC Power"

        return {
            "cpuPercent": round(psutil.cpu_percent(interval=None), 1),
            "cpuTempC": self._cached_cpu_temp,
            "gpuTempC": self._cached_gpu_temp,
            "ramUsedGb": ram_used_gb,
            "ramTotalGb": ram_total_gb,
            "ramPercent": round(mem.percent, 1),
            "netUpKbps": round(max(0.0, up_kbps), 1),
            "netDownKbps": round(max(0.0, down_kbps), 1),
            "batteryPercent": bat_pct,
            "batteryCharging": bat_charging,
            "batteryPlugged": bat_plugged,
            "batteryHealth": bat_health,
            "timestamp": int(time.time()),
        }
