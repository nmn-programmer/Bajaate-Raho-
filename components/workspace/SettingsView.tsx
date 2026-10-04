'use client';

import React, { useState, useEffect } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { PageShell, PageHeader, Badge } from '@/components/ui';
import { audioEngine } from '@/lib/audio/audioEngine';
import { useMotionPhysics } from '@/lib/hooks/useMotionPhysics';
import { setVisibleInterval } from '@/lib/utils/visibleInterval';
import { motion } from 'motion/react';
import {
  Palette,
  Activity,
  Zap,
  Volume2,
  KeyRound,
  HardDrive,
  Terminal,
} from 'lucide-react';
import {
  AppearanceSection,
  MotionSection,
  PerformanceSection,
  AudioSection,
  AccountsSection,
  DataStorageSection,
  DiagnosticsLogsSection,
} from '@/components/settings';

export function SettingsView() {
  const [{ audioSettings }] = usePlayerStore((s) => ({
    audioSettings: s.audioSettings,
  }));

  const physics = useMotionPhysics();

  // 7 Clean Categories Architecture with Motion & Physics Engine
  const [activeCategory, setActiveCategory] = useState<
    'appearance' | 'motion' | 'performance' | 'audio' | 'accounts_keys' | 'data_storage' | 'diagnostics_logs'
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

  // Update Audio Diagnostics on interval (only active when performance or audio category is open, visibility aware)
  useEffect(() => {
    if (activeCategory !== 'performance' && activeCategory !== 'audio') return;
    const updateDiag = () => {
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
    };
    updateDiag();
    const dispose = setVisibleInterval(updateDiag, 2500);
    return dispose;
  }, [activeCategory]);

  // Sleep Timer Countdown State (only active when sleep timer is set, visibility aware)
  const [remainingSleepSeconds, setRemainingSleepSeconds] = useState<number | null>(null);

  useEffect(() => {
    if (!audioSettings.sleepTimerDuration || !audioSettings.sleepTimerEndAt) {
      setRemainingSleepSeconds(null);
      return;
    }
    const updateRemaining = () => {
      const remaining = Math.max(0, Math.ceil((audioSettings.sleepTimerEndAt! - Date.now()) / 1000));
      setRemainingSleepSeconds(remaining);
    };
    updateRemaining();
    const dispose = setVisibleInterval(updateRemaining, 1000);
    return dispose;
  }, [audioSettings.sleepTimerDuration, audioSettings.sleepTimerEndAt]);

  const categories = [
    { id: 'appearance', label: 'Appearance & Atmosphere', icon: Palette },
    { id: 'motion', label: 'Motion & Physics', icon: Activity },
    { id: 'performance', label: 'Performance & Battery Saver', icon: Zap },
    { id: 'audio', label: 'Audio & DSP', icon: Volume2 },
    { id: 'accounts_keys', label: 'Accounts & API Keys', icon: KeyRound },
    { id: 'data_storage', label: 'Data & Storage', icon: HardDrive },
    { id: 'diagnostics_logs', label: 'Playback Logs & Diagnostics', icon: Terminal },
  ] as const;

  return (
    <PageShell>
      {/* 7-Category Navigation Tabs Header */}
      <PageHeader
        title="App Settings & Audio Engine Hub"
        badge={<Badge variant="accent">v5.2.0</Badge>}
        subtitle="Granular controls for physics motion curves, visual atmospheres, DSP audio filters, AI keys, diagnostics logs, and offline storage."
        tabs={
          <nav aria-label="Settings Categories" className="flex flex-wrap items-center gap-1.5 bg-slate-950/80 border border-slate-800 rounded-xl p-1 w-fit">
            {categories.map((sec) => {
              const Icon = sec.icon;
              const isActive = activeCategory === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  data-anim="pill"
                  onClick={() => setActiveCategory(sec.id)}
                  aria-pressed={isActive}
                  className={`focus-ring hit-44 relative flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer select-none ${
                    isActive ? 'text-white' : 'text-slate-400 hover:text-white hover:bg-slate-900/60'
                  }`}
                >
                  {isActive && (
                    <motion.div
                      layoutId="settings-active-tab-pill"
                      transition={physics.tabIndicatorTransition}
                      className="absolute inset-0 rounded-lg bg-gradient-to-r from-orange-500 to-rose-500 shadow-md"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    <Icon className="h-3.5 w-3.5" />
                    <span>{sec.label}</span>
                  </span>
                </button>
              );
            })}
          </nav>
        }
      />

      {/* Category Views */}
      {activeCategory === 'appearance' && <AppearanceSection />}
      {activeCategory === 'motion' && <MotionSection />}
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
      {activeCategory === 'diagnostics_logs' && <DiagnosticsLogsSection />}
    </PageShell>
  );
}
export default SettingsView;
