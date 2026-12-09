import React, { useEffect, useState } from 'react';
import { BatteryCharging, BatteryFull, Cpu, HardDrive, Thermometer, Wifi } from 'lucide-react';
import { TelemetryData } from '../types/protocol';

function buildSmoothBezierPath(values: number[], width: number, height: number): string {
  if (values.length < 2) return `M 0 ${height} L ${width} ${height}`;
  const maxVal = Math.max(20, ...values);
  const pts = values.map((v, i) => ({
    x: (i / (values.length - 1)) * width,
    y: height - 4 - (v / maxVal) * (height - 10),
  }));
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx.toFixed(1)} ${p0.y.toFixed(1)}, ${cx.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

function formatSpeed(kbps: number): { num: string; unit: string } {
  if (kbps >= 1024) {
    return { num: (kbps / 1024).toFixed(1), unit: 'MB/s' };
  }
  return { num: kbps.toFixed(0), unit: 'KB/s' };
}

export const TelemetryPanel: React.FC<{ telemetry: TelemetryData }> = React.memo(
  ({ telemetry }) => {
    const [downHist, setDownHist] = useState<number[]>(Array(16).fill(0));
    const [upHist, setUpHist] = useState<number[]>(Array(16).fill(0));

    useEffect(() => {
      setDownHist((prev) => [...prev.slice(1), telemetry.netDownKbps]);
      setUpHist((prev) => [...prev.slice(1), telemetry.netUpKbps]);
    }, [telemetry.timestamp, telemetry.netDownKbps, telemetry.netUpKbps]);

    const downFmt = formatSpeed(telemetry.netDownKbps);
    const upFmt = formatSpeed(telemetry.netUpKbps);
    const downPath = buildSmoothBezierPath(downHist, 300, 54);
    const upPath = buildSmoothBezierPath(upHist, 300, 54);

    return (
      <div className="h-full flex flex-col justify-between gap-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="editorial-card rounded-2xl p-4">
            <div className="flex items-center justify-between text-driftwood text-[11px] font-semibold uppercase tracking-wider">
              <span>CPU Load</span>
              <Cpu className="w-4 h-4 text-merlot" />
            </div>
            <div className="mt-2 font-mono text-3xl font-bold text-obsidian tabular-nums">
              {telemetry.cpuPercent.toFixed(0)}
              <span className="text-sm font-medium text-driftwood ml-0.5">%</span>
            </div>
            <div className="mt-1 flex items-center gap-1 text-[11px] text-driftwood font-mono tabular-nums">
              <Thermometer className="w-3.5 h-3.5 text-bronze" />
              <span>
                {telemetry.cpuTempC !== null ? `${telemetry.cpuTempC.toFixed(0)}°C` : '—°C'}
                {telemetry.gpuTempC !== null ? ` · GPU ${telemetry.gpuTempC.toFixed(0)}°C` : ''}
              </span>
            </div>
          </div>

          <div className="editorial-card rounded-2xl p-4">
            <div className="flex items-center justify-between text-driftwood text-[11px] font-semibold uppercase tracking-wider">
              <span>Memory</span>
              <HardDrive className="w-4 h-4 text-merlot" />
            </div>
            <div className="mt-2 font-mono text-3xl font-bold text-obsidian tabular-nums">
              {telemetry.ramPercent.toFixed(0)}
              <span className="text-sm font-medium text-driftwood ml-0.5">%</span>
            </div>
            <div className="mt-1 text-[11px] text-driftwood font-mono tabular-nums">
              {telemetry.ramUsedGb.toFixed(1)} / {telemetry.ramTotalGb.toFixed(0)} GB
            </div>
          </div>

          <div className="editorial-card rounded-2xl p-4">
            <div className="flex items-center justify-between text-driftwood text-[11px] font-semibold uppercase tracking-wider">
              <span>Battery</span>
              {telemetry.batteryCharging ? (
                <BatteryCharging className="w-4 h-4 text-emeraldSafe" />
              ) : (
                <BatteryFull className="w-4 h-4 text-merlot" />
              )}
            </div>
            <div className="mt-2 font-mono text-3xl font-bold text-obsidian tabular-nums">
              {telemetry.batteryPercent}
              <span className="text-sm font-medium text-driftwood ml-0.5">%</span>
            </div>
            <div className="mt-1 text-[11px] text-driftwood truncate">
              {telemetry.batteryCharging ? 'Charging' : telemetry.batteryPlugged ? 'AC Power' : 'Battery'} · {telemetry.batteryHealth}
            </div>
          </div>

          <div className="editorial-card rounded-2xl p-4">
            <div className="flex items-center justify-between text-driftwood text-[11px] font-semibold uppercase tracking-wider">
              <span>Network</span>
              <Wifi className="w-4 h-4 text-bronze" />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-obsidian tabular-nums">
              ↓ {downFmt.num}
              <span className="text-xs font-medium text-driftwood ml-1">{downFmt.unit}</span>
            </div>
            <div className="mt-1 text-xs font-mono text-driftwood tabular-nums">
              ↑ {upFmt.num} {upFmt.unit}
            </div>
          </div>
        </div>

        <div className="ivory-card rounded-2xl p-4 flex-1 flex flex-col justify-between min-h-0">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] uppercase tracking-[0.2em] text-driftwood font-semibold">
              Live Throughput Spline
            </span>
            <div className="flex items-center gap-4 text-xs font-mono text-driftwood tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-merlot" /> ↓ {downFmt.num} {downFmt.unit}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-bronze" /> ↑ {upFmt.num} {upFmt.unit}
              </span>
            </div>
          </div>

          <svg viewBox="0 0 300 54" className="w-full flex-1 min-h-[48px] overflow-visible">
            <defs>
              <linearGradient id="jade-spline-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#4E9B88" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#4E9B88" stopOpacity="0.0" />
              </linearGradient>
            </defs>
            <path
              d={`${downPath} L 300 54 L 0 54 Z`}
              fill="url(#jade-spline-fill)"
            />
            <path
              d={upPath}
              fill="none"
              stroke="#D5B5C1"
              strokeWidth="2"
              strokeDasharray="4 3"
            />
            <path
              d={downPath}
              fill="none"
              stroke="#254F5B"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>
    );
  }
);
