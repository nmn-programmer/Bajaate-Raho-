'use client';

import React, { useState, useEffect } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { audioEngine } from '@/lib/audio/audioEngine';
import {
  Palette,
  Zap,
  Volume2,
  KeyRound,
  HardDrive,
} from 'lucide-react';
import {
  AppearanceSection,
  PerformanceSection,
  AudioSection,
  AccountsSection,
  DataStorageSection,
} from '@/components/settings';

export function SettingsView() {
  const [{ audioSettings }] = usePlayerStore((s) => ({
    audioSettings: s.audioSettings,
  }));

  // 5 Clean Categories Architecture
  const [activeCategory, setActiveCategory] = useState<
    'appearance' | 'performance' | 'audio' | 'accounts_keys' | 'data_storage'
  >('appearance');

  // Storage and Audio Diagnostics
  const [storageEstimate, setStorageEstimate] = useState<{ usageMB: number; quotaMB: number } | null>(null);
  const [audioCtxDiagnostics, setAudioCtxDiagnostics] = useState<{
    state: string;
    sampleRate: number;
    baseLatency?: number;
    outputLatency?: number;
  }>(() => {
    try {
      const diag = audioEngine.getAudioDiagnostics();
      if (diag) {
        return {
          state: diag.state,
          sampleRate: diag.sampleRate,
          baseLatency: diag.baseLatency,
          outputLatency: diag.outputLatency,
        };
      }
    } catch {}
    return {
      state: 'running',
      sampleRate: 44100,
      baseLatency: 0.0051,
      outputLatency: 0.0124,
    };
  });

  const refreshStorageEstimate = () => {
    if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
      navigator.storage.estimate().then((est) => {
        if (est.usage !== undefined) {
          setStorageEstimate({
            usageMB: Math.round((est.usage || 0) / (1024 * 1024)),
            quotaMB: Math.round((est.quota || 0) / (1024 * 1024)),
          });
        }
      }).catch(() => {});
    }
  };

  useEffect(() => {
    refreshStorageEstimate();
  }, []);

  // Update Audio Diagnostics on interval
  useEffect(() => {
    const timer = setInterval(() => {
      try {
        const diag = audioEngine.getAudioDiagnostics();
        if (diag) {
          setAudioCtxDiagnostics({
            state: diag.state,
            sampleRate: diag.sampleRate,
            baseLatency: diag.baseLatency,
            outputLatency: diag.outputLatency,
          });
        }
      } catch {}
    }, 2500);
    return () => clearInterval(timer);
  }, []);

  // Sleep Timer Countdown State
  const [remainingSleepSeconds, setRemainingSleepSeconds] = useState<number | null>(() => {
    if (!audioSettings.sleepTimerDuration || !audioSettings.sleepTimerEndAt) return null;
    return Math.max(0, Math.ceil((audioSettings.sleepTimerEndAt - Date.now()) / 1000));
  });

  useEffect(() => {
    if (!audioSettings.sleepTimerDuration || !audioSettings.sleepTimerEndAt) {
      return;
    }
    const interval = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((audioSettings.sleepTimerEndAt! - Date.now()) / 1000));
      setRemainingSleepSeconds(remaining);
    }, 1000);
    return () => clearInterval(interval);
  }, [audioSettings.sleepTimerDuration, audioSettings.sleepTimerEndAt]);

  const categories = [
    { id: 'appearance', label: 'Appearance & Atmosphere', icon: Palette },
    { id: 'performance', label: 'Performance & Battery Saver', icon: Zap },
    { id: 'audio', label: 'Audio & DSP', icon: Volume2 },
    { id: 'accounts_keys', label: 'Accounts & API Keys', icon: KeyRound },
    { id: 'data_storage', label: 'Data & Storage', icon: HardDrive },
  ] as const;

  return (
    <div className="space-y-6">
      {/* 5-Category Navigation Tabs Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4">
        <div>
          <h2 className="text-lg font-bold text-white">App Settings & Audio Engine Hub</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Granular controls for visual atmospheres, battery saving, DSP audio filters, AI keys, and offline storage.
          </p>
        </div>

        <nav aria-label="Settings Categories" className="flex flex-wrap items-center gap-1.5 bg-slate-950/80 border border-slate-800 rounded-xl p-1">
          {categories.map((sec) => {
            const Icon = sec.icon;
            const isActive = activeCategory === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveCategory(sec.id)}
                aria-pressed={isActive}
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  isActive
                    ? 'bg-gradient-to-r from-orange-500 to-rose-500 text-white shadow-md'
                    : 'text-slate-400 hover:text-white hover:bg-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{sec.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Category Views */}
      {activeCategory === 'appearance' && <AppearanceSection />}
      {activeCategory === 'performance' && (
        <PerformanceSection audioDiagnostics={audioCtxDiagnostics} />
      )}
      {activeCategory === 'audio' && (
        <AudioSection remainingSleepSeconds={remainingSleepSeconds} />
      )}
      {activeCategory === 'accounts_keys' && <AccountsSection />}
      {activeCategory === 'data_storage' && (
        <DataStorageSection
          storageEstimate={storageEstimate}
          onRefreshStorage={refreshStorageEstimate}
        />
      )}
    </div>
  );
}
export default SettingsView;
