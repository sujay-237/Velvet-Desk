import React, { useEffect, useRef, useState } from 'react';
import { Bluetooth, CheckCircle2, Lock, RefreshCw, Wifi } from 'lucide-react';
import { NetworksData } from '../types/protocol';

interface NetworkPanelProps {
  networks: NetworksData;
  onScan: () => void;
  onToggleWifi: (enabled: boolean) => void;
  onConnectWifi: (ssid: string) => void;
  onToggleBluetooth: (enabled: boolean) => void;
  onConnectBluetooth: (deviceId: string, connect: boolean) => void;
}

/**
 * Clear separated Wi-Fi & Bluetooth tabs with explicit ON/OFF switches,
 * instant optimistic radio toggles, and live nearby device scanning.
 */
export const NetworkPanel: React.FC<NetworkPanelProps> = React.memo(
  ({
    networks,
    onScan,
    onToggleWifi,
    onConnectWifi,
    onToggleBluetooth,
    onConnectBluetooth,
  }) => {
    const [pulseId, setPulseId] = useState(0);
    const [scanning, setScanning] = useState(false);
    const [section, setSection] = useState<'wifi' | 'bt'>('wifi');

    const [localWifiOn, setLocalWifiOn] = useState(networks.wifiEnabled);
    const [localBtOn, setLocalBtOn] = useState(networks.bluetoothEnabled);
    const wifiEditRef = useRef(0);
    const btEditRef = useRef(0);

    useEffect(() => {
      if (Date.now() - wifiEditRef.current > 1000) {
        setLocalWifiOn(networks.wifiEnabled);
      }
    }, [networks.wifiEnabled]);

    useEffect(() => {
      if (Date.now() - btEditRef.current > 1000) {
        setLocalBtOn(networks.bluetoothEnabled);
      }
    }, [networks.bluetoothEnabled]);

    const handleScan = () => {
      setPulseId((p) => p + 1);
      setScanning(true);
      onScan();
      window.setTimeout(() => setScanning(false), 2200);
    };

    const handleWifiSwitch = (e: React.MouseEvent) => {
      e.stopPropagation();
      const next = !localWifiOn;
      wifiEditRef.current = Date.now();
      setLocalWifiOn(next);
      setSection('wifi');
      onToggleWifi(next);
    };

    const handleBtSwitch = (e: React.MouseEvent) => {
      e.stopPropagation();
      const next = !localBtOn;
      btEditRef.current = Date.now();
      setLocalBtOn(next);
      setSection('bt');
      onToggleBluetooth(next);
    };

    return (
      <div className="editorial-card rounded-3xl p-3 flex flex-col gap-2.5 flex-1 min-h-0 overflow-hidden">
        <div className="relative flex items-center justify-between gap-2">
          {pulseId > 0 && (
            <div className="pointer-events-none absolute right-5 top-1/2 -translate-y-1/2">
              <span
                key={`${pulseId}-1`}
                className="animate-ripple-ring absolute -left-5 -top-5 w-10 h-10 rounded-full border border-bronze"
              />
              <span
                key={`${pulseId}-2`}
                style={{ animationDelay: '160ms' }}
                className="animate-ripple-ring absolute -left-5 -top-5 w-10 h-10 rounded-full border border-sakura"
              />
            </div>
          )}

          <div>
            <div className="text-[11px] uppercase tracking-[0.2em] text-driftwood font-semibold">
              Radios & Nearby Scan
            </div>
            <div className="font-serif text-base font-semibold text-obsidian">
              Wi-Fi & Bluetooth
            </div>
          </div>

          <button
            type="button"
            onClick={handleScan}
            className="relative z-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-paper border border-taupe/50 text-xs font-semibold text-obsidian active:scale-95 transition-transform"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-bronze ${scanning ? 'animate-spin' : ''}`} />
            {scanning ? 'Scanning…' : 'Scan Nearby'}
          </button>
        </div>

        {/* Unified Tab Cards with Explicit Separate ON/OFF Switches */}
        <div className="grid grid-cols-2 gap-2">
          <div
            role="button"
            tabIndex={0}
            onClick={() => setSection('wifi')}
            onKeyDown={(e) => e.key === 'Enter' && setSection('wifi')}
            className={`p-2.5 rounded-2xl border cursor-pointer transition-all flex items-center justify-between gap-2 ${
              section === 'wifi'
                ? 'bg-paper border-merlot shadow-card'
                : 'bg-champagne/65 border-taupe/45 opacity-80'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Wifi className={`w-4 h-4 shrink-0 ${localWifiOn ? 'text-merlot' : 'text-driftwood'}`} />
                <span className="text-xs font-semibold text-obsidian">
                  Wi-Fi ({networks.wifiList.length})
                </span>
              </div>
              <div className="mt-0.5 text-[10px] text-driftwood truncate">
                {localWifiOn ? networks.wifiSsid || 'Ready' : 'Radio Off'}
              </div>
            </div>

            <button
              type="button"
              onClick={handleWifiSwitch}
              className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold uppercase border transition-all active:scale-90 shrink-0 ${
                localWifiOn
                  ? 'merlot-silk text-paper border-merlot'
                  : 'bg-paper text-driftwood border-taupe/60'
              }`}
            >
              {localWifiOn ? 'ON' : 'OFF'}
            </button>
          </div>

          <div
            role="button"
            tabIndex={0}
            onClick={() => setSection('bt')}
            onKeyDown={(e) => e.key === 'Enter' && setSection('bt')}
            className={`p-2.5 rounded-2xl border cursor-pointer transition-all flex items-center justify-between gap-2 ${
              section === 'bt'
                ? 'bg-paper border-merlot shadow-card'
                : 'bg-champagne/65 border-taupe/45 opacity-80'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Bluetooth
                  className={`w-4 h-4 shrink-0 ${localBtOn ? 'text-merlot' : 'text-driftwood'}`}
                />
                <span className="text-xs font-semibold text-obsidian">
                  Bluetooth ({networks.bluetoothDevices.length})
                </span>
              </div>
              <div className="mt-0.5 text-[10px] text-driftwood truncate">
                {localBtOn ? 'Active' : 'Radio Off'}
              </div>
            </div>

            <button
              type="button"
              onClick={handleBtSwitch}
              className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold uppercase border transition-all active:scale-90 shrink-0 ${
                localBtOn
                  ? 'merlot-silk text-paper border-merlot'
                  : 'bg-paper text-driftwood border-taupe/60'
              }`}
            >
              {localBtOn ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        {/* Live Nearby Devices List */}
        <div
          onTouchStart={(e) => e.stopPropagation()}
          className="space-y-1 flex-1 min-h-0 overflow-y-auto pr-1"
        >
          {section === 'wifi' ? (
            !localWifiOn ? (
              <div className="ivory-card rounded-xl p-3 text-xs text-driftwood text-center">
                Wi-Fi radio is turned off
              </div>
            ) : networks.wifiList.length === 0 ? (
              <div className="ivory-card rounded-xl p-3 text-xs text-driftwood text-center">
                {scanning ? 'Scanning nearby Wi-Fi networks…' : 'Tap Scan Nearby to refresh live Wi-Fi networks'}
              </div>
            ) : (
              networks.wifiList.map((net, i) => (
                <button
                  key={net.ssid}
                  type="button"
                  onClick={() => onConnectWifi(net.ssid)}
                  style={{ animationDelay: `${i * 35}ms` }}
                  className="animate-accordion-unfurl w-full ivory-card rounded-xl px-3 py-2 flex items-center justify-between text-left active:scale-[0.98] transition-transform"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Wifi className="w-3.5 h-3.5 text-merlot shrink-0" />
                    <span className="text-xs font-semibold text-obsidian truncate">{net.ssid}</span>
                    {net.secured && <Lock className="w-3 h-3 text-driftwood shrink-0" />}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] font-mono text-driftwood tabular-nums">
                      {net.signal}%
                    </span>
                    {net.connected && <CheckCircle2 className="w-3.5 h-3.5 text-emeraldSafe" />}
                  </div>
                </button>
              ))
            )
          ) : !localBtOn ? (
            <div className="ivory-card rounded-xl p-3 text-xs text-driftwood text-center">
              Bluetooth radio is turned off
            </div>
          ) : networks.bluetoothDevices.length === 0 ? (
            <div className="ivory-card rounded-xl p-3 text-xs text-driftwood text-center">
              {scanning
                ? 'Discovering nearby Bluetooth devices…'
                : 'Tap Scan Nearby to find active nearby Bluetooth devices'}
            </div>
          ) : (
            networks.bluetoothDevices.map((dev, i) => (
              <button
                key={dev.id}
                type="button"
                onClick={() => onConnectBluetooth(dev.id, !dev.connected)}
                style={{ animationDelay: `${i * 35}ms` }}
                className="animate-accordion-unfurl w-full ivory-card rounded-xl px-3 py-2 flex items-center justify-between text-left active:scale-[0.98] transition-transform"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Bluetooth className="w-3.5 h-3.5 text-merlot shrink-0" />
                  <span className="text-xs font-semibold text-obsidian truncate">{dev.name}</span>
                </div>
                <span
                  className={`text-[10px] font-mono font-semibold uppercase ${
                    dev.connected
                      ? 'text-emeraldSafe'
                      : dev.paired
                      ? 'text-merlot'
                      : 'text-bronze'
                  }`}
                >
                  {dev.connected ? 'Connected' : dev.paired ? 'Nearby · Paired' : 'Nearby'}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    );
  }
);
