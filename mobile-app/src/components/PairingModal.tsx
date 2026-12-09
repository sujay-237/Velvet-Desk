import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { QrCode, Usb, Wifi, X } from 'lucide-react';
import { PairingConfig } from '../types/protocol';
import { parsePairUri } from '../hooks/useVelvetSocket';

interface PairingModalProps {
  open: boolean;
  pairing: PairingConfig;
  onClose: () => void;
  onSaveAndConnect: (cfg: PairingConfig) => void;
}

export const PairingModal: React.FC<PairingModalProps> = ({
  open,
  pairing,
  onClose,
  onSaveAndConnect,
}) => {
  const [ip, setIp] = useState(pairing.ip);
  const [port, setPort] = useState(String(pairing.port));
  const [pin, setPin] = useState(pairing.pin);
  const [mode, setMode] = useState<'wifi' | 'usb'>(pairing.mode);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const scannerRef = useRef<Html5Qrcode | null>(null);

  useEffect(() => {
    if (open) {
      setIp(pairing.ip);
      setPort(String(pairing.port));
      setPin(pairing.pin);
      setMode(pairing.mode);
    }
  }, [open, pairing]);

  const stopScanner = async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {
        // ignore
      }
      scannerRef.current = null;
    }
    setScanning(false);
  };

  useEffect(() => {
    if (!open) {
      void stopScanner();
    }
    return () => {
      void stopScanner();
    };
  }, [open]);

  const startScanner = async () => {
    setScanError('');
    setScanning(true);
    window.setTimeout(async () => {
      try {
        const qr = new Html5Qrcode('velvet-qr-reader');
        scannerRef.current = qr;
        await qr.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText) => {
            const parsed = parsePairUri(decodedText);
            if (parsed) {
              const next: PairingConfig = {
                ip: parsed.ip || ip,
                port: parsed.port || 8765,
                pin: parsed.pin || pin,
                mode: 'wifi',
              };
              setIp(next.ip);
              setPort(String(next.port));
              setPin(next.pin);
              setMode('wifi');
              void stopScanner();
              onSaveAndConnect(next);
              onClose();
            }
          },
          () => {}
        );
      } catch (err) {
        setScanError(
          err instanceof Error ? err.message : 'Camera permission unavailable. Enter IP & PIN manually.'
        );
        setScanning(false);
      }
    }, 80);
  };

  if (!open) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveAndConnect({
      ip: ip.trim() || '127.0.0.1',
      port: Number(port) || 8765,
      pin: pin.trim(),
      mode,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-obsidian/45 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md ivory-card rounded-3xl p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11px] uppercase tracking-[0.2em] text-driftwood font-semibold">
              Host Connection
            </div>
            <h2 className="font-serif text-xl font-semibold text-obsidian">
              Pair Windows Host
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-champagne flex items-center justify-center text-obsidian"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switch: Wi-Fi QR vs USB ADB Reverse */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setMode('wifi')}
            className={`p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 ${
              mode === 'wifi'
                ? 'bg-merlot text-ivory border-merlot'
                : 'bg-champagne/60 text-obsidian border-taupe'
            }`}
          >
            <Wifi className="w-4 h-4" />
            Wi-Fi LAN
          </button>
          <button
            type="button"
            onClick={() => setMode('usb')}
            className={`p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 ${
              mode === 'usb'
                ? 'bg-merlot text-ivory border-merlot'
                : 'bg-champagne/60 text-obsidian border-taupe'
            }`}
          >
            <Usb className="w-4 h-4" />
            USB Wired (ADB)
          </button>
        </div>

        {mode === 'usb' && (
          <div className="p-3 rounded-xl bg-champagne/70 border border-taupe text-[11px] text-obsidian space-y-1">
            <div className="font-semibold">USB Wired Tunnel (127.0.0.1)</div>
            <div className="font-mono text-[10px] text-driftwood">
              adb reverse tcp:{port || 8765} tcp:{port || 8765}
            </div>
            <div>Click "Run ADB Reverse" in the Windows Host QR popup, then enter PIN below.</div>
          </div>
        )}

        {/* QR Scanner */}
        <div className="space-y-2">
          {!scanning ? (
            <button
              type="button"
              onClick={startScanner}
              className="w-full py-2.5 rounded-xl bg-champagne border border-taupe text-xs font-semibold text-obsidian flex items-center justify-center gap-2"
            >
              <QrCode className="w-4 h-4 text-merlot" />
              Scan QR Code from Windows Tray
            </button>
          ) : (
            <div className="space-y-2">
              <div id="velvet-qr-reader" className="rounded-xl overflow-hidden border border-taupe" />
              <button
                type="button"
                onClick={() => void stopScanner()}
                className="w-full py-2 rounded-xl bg-champagne text-xs font-semibold text-obsidian"
              >
                Stop Camera
              </button>
            </div>
          )}
          {scanError && <div className="text-xs text-crimsonAlert">{scanError}</div>}
        </div>

        <form onSubmit={submit} className="space-y-3">
          {mode === 'wifi' && (
            <div className="grid grid-cols-3 gap-2">
              <label className="col-span-2 block">
                <span className="text-[11px] font-semibold text-driftwood">Laptop IP</span>
                <input
                  type="text"
                  value={ip}
                  onChange={(e) => setIp(e.target.value)}
                  placeholder="192.168.1.42"
                  className="mt-1 w-full px-3 py-2 rounded-xl bg-champagne/40 border border-taupe text-sm font-mono text-obsidian"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-semibold text-driftwood">Port</span>
                <input
                  type="number"
                  value={port}
                  onChange={(e) => setPort(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-xl bg-champagne/40 border border-taupe text-sm font-mono text-obsidian"
                />
              </label>
            </div>
          )}

          <label className="block">
            <span className="text-[11px] font-semibold text-driftwood">6-Digit Pairing PIN</span>
            <input
              type="text"
              inputMode="numeric"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="123456"
              className="mt-1 w-full px-3 py-2 rounded-xl bg-champagne/40 border border-taupe text-base font-mono font-bold tracking-[0.25em] text-merlot"
            />
          </label>

          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-merlot text-ivory font-semibold text-sm shadow-card active:scale-[0.99] transition-transform"
          >
            Connect to VelvetDesk Host
          </button>
        </form>
      </div>
    </div>
  );
};
