'use client';

/*
 * Render the Audio Output Modal interface in the dialogs area.
 * Show this component’s content and handle its user actions.
 * Used by `app/page.tsx`; imports `components/ui/index.ts`, `lib/store/playerStore.ts`.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Headphones, RefreshCw, Speaker, Check, Volume2 } from 'lucide-react';
import { Dialog, Button, Switch } from '@/components/ui';
import { usePlayerStore } from '@/lib/store/playerStore';
import { nativeAudioBridge } from '@/lib/native/nativeAudioBridge';
import { audioEngine } from '@/lib/audio/audioEngine';
import { isTauri } from '@/lib/native/desktopBridge';
import { notify } from '@/lib/toast';

interface OutputOption {
  id: string;
  name: string;
  isDefault: boolean;
  isActive: boolean;
  sampleRate?: number | null;
}

export function AudioOutputModal() {
  const [
    {
      isOutputDeviceModalOpen,
      audioSettings,
      activePlaybackEngine,
    },
    actions,
  ] = usePlayerStore((s) => ({
    isOutputDeviceModalOpen: s.isOutputDeviceModalOpen,
    audioSettings: s.audioSettings,
    activePlaybackEngine: s.activePlaybackEngine,
  }));

  const [devices, setDevices] = useState<OutputOption[]>([]);
  const [activeDeviceName, setActiveDeviceName] = useState<string | null>(null);
  const [sampleRate, setSampleRate] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSwitchingId, setIsSwitchingId] = useState<string | null>(null);

  const selectedId = audioSettings.audioOutputDeviceId || 'system-default';
  const pauseOnDisconnect = audioSettings.pauseOnOutputDisconnect !== false;

  const refreshDevices = useCallback(async () => {
    setIsLoading(true);
    try {
      const desktop = isTauri();
      if (desktop) {
        const [nativeDevices, status] = await Promise.all([
          nativeAudioBridge.listOutputDevices(),
          nativeAudioBridge.getStatus(),
        ]);
        if (status) {
          setActiveDeviceName(status.activeDeviceName || null);
          setSampleRate(status.sampleRate || null);
        }
        if (nativeDevices.length > 0) {
          setDevices(nativeDevices);
          return;
        }
      }

      const webDevices = await audioEngine.enumerateOutputDevices();
      const webDiag = audioEngine.getAudioDiagnostics();
      setSampleRate(webDiag.sampleRate || null);
      const activeWeb = webDevices.find((d) => d.isActive) || webDevices[0];
      setActiveDeviceName(activeWeb?.name || 'System Default');
      setDevices(
        webDevices.map((d) => ({
          id: d.id,
          name: d.name,
          isDefault: d.isDefault,
          isActive: d.isActive,
          sampleRate: webDiag.sampleRate || null,
        }))
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOutputDeviceModalOpen) return;
    const rafId = requestAnimationFrame(() => {
      void refreshDevices();
    });
    return () => cancelAnimationFrame(rafId);
  }, [isOutputDeviceModalOpen, refreshDevices]);

  const handleSelectDevice = async (deviceId: string, label: string) => {
    setIsSwitchingId(deviceId);
    try {
      await actions.setAudioOutputDevice(deviceId);
      await refreshDevices();
      notify.success('Audio Output Updated', `Routing audio through ${label}`);
    } catch (err: any) {
      notify.error('Could Not Switch Output', err?.message || 'Output device unavailable');
    } finally {
      setIsSwitchingId(null);
    }
  };

  const engineLabel =
    activePlaybackEngine === 'native-rust'
      ? 'Native Rust Engine'
      : activePlaybackEngine === 'youtube-iframe'
      ? 'YouTube Audio Engine'
      : 'WebKit HTML5 Engine';

  return (
    <Dialog
      isOpen={isOutputDeviceModalOpen}
      onClose={() => actions.closeOutputDeviceModal()}
      title="Audio Output & Device Routing"
      description="Switch speakers or Bluetooth headphones mid-song without restarting playback."
      size="md"
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void refreshDevices()}
            leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />}
          >
            Refresh Devices
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => actions.closeOutputDeviceModal()}
          >
            Done
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Live Engine & Active Stream Status */}
        <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 border border-orange-500/30 text-orange-400">
              <Headphones className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">
                {activeDeviceName || 'OS System Default'}
              </p>
              <p className="text-[11px] text-slate-400 truncate">
                {engineLabel}
              </p>
            </div>
          </div>
          {sampleRate ? (
            <span className="shrink-0 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-[11px] font-mono font-semibold text-slate-300 tabular-nums">
              {sampleRate.toLocaleString()} Hz
            </span>
          ) : null}
        </div>

        {/* Device Selection List */}
        <div className="space-y-2" role="radiogroup" aria-label="Audio output devices">
          <button
            type="button"
            role="radio"
            aria-checked={selectedId === 'system-default'}
            disabled={isSwitchingId !== null}
            onClick={() => void handleSelectDevice('system-default', 'System Default')}
            className={`w-full flex items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition-colors cursor-pointer ${
              selectedId === 'system-default'
                ? 'border-orange-500/60 bg-orange-500/10 text-white'
                : 'border-slate-800 bg-slate-950/40 text-slate-300 hover:border-slate-700 hover:bg-slate-800/40'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <Speaker className={`h-4 w-4 shrink-0 ${selectedId === 'system-default' ? 'text-orange-400' : 'text-slate-400'}`} />
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">System Default (Recommended)</p>
                <p className="text-[11px] text-slate-400 truncate">
                  Automatically follows Bluetooth headphones & OS default switches mid-song
                </p>
              </div>
            </div>
            {selectedId === 'system-default' && (
              <Check className="h-4 w-4 shrink-0 text-orange-400" aria-hidden="true" />
            )}
          </button>

          {devices.map((dev) => {
            const isSelected = selectedId === dev.id;
            return (
              <button
                key={dev.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={isSwitchingId !== null}
                onClick={() => void handleSelectDevice(dev.id, dev.name)}
                className={`w-full flex items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-orange-500/60 bg-orange-500/10 text-white'
                    : 'border-slate-800 bg-slate-950/40 text-slate-300 hover:border-slate-700 hover:bg-slate-800/40'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Volume2 className={`h-4 w-4 shrink-0 ${isSelected ? 'text-orange-400' : 'text-slate-400'}`} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-semibold truncate">{dev.name}</span>
                      {dev.isDefault && (
                        <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-medium text-slate-300">
                          OS Default
                        </span>
                      )}
                    </div>
                    {dev.sampleRate ? (
                      <p className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                        {dev.sampleRate.toLocaleString()} Hz output
                      </p>
                    ) : null}
                  </div>
                </div>
                {isSelected && (
                  <Check className="h-4 w-4 shrink-0 text-orange-400" aria-hidden="true" />
                )}
              </button>
            );
          })}

          {devices.length === 0 && !isLoading && (
            <p className="text-[11px] text-slate-400 px-1 pt-1">
              No additional output devices reported by the OS. System Default routing remains active.
            </p>
          )}
        </div>

        {/* Inline Disconnect Safeguard Switch */}
        <div className="rounded-2xl border border-slate-800 bg-slate-950/50 p-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white">Pause when output disconnects</p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Prevent accidental speaker playback when Bluetooth headphones disconnect
            </p>
          </div>
          <Switch
            checked={pauseOnDisconnect}
            onCheckedChange={(checked) =>
              actions.setAudioSettings({ pauseOnOutputDisconnect: checked })
            }
            aria-label="Pause when output disconnects"
          />
        </div>
      </div>
    </Dialog>
  );
}
