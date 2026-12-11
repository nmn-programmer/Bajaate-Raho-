'use client';

/*
 * Render the Settings View interface in the workspace screens area.
 * Show this component’s content and handle its user actions.
 * Used by `lib/nav/viewLoaders.ts`; imports `lib/store/playerStore.ts`, `components/ui/index.ts`.
 */

import React, { useState, useEffect } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { PageShell, PageHeader } from '@/components/ui';
import { audioEngine } from '@/lib/audio/audioEngine';
import { setVisibleInterval } from '@/lib/utils/visibleInterval';
import { motion } from 'motion/react';
import {
  PlayCircle,
  Volume2,
  Palette,
  HardDrive,
  Settings as SettingsIcon,
} from 'lucide-react';
import {
  PlaybackTab,
  AudioEngineTab,
  AppearanceTab,
  LocalDataTab,
  SystemTab,
} from '@/components/settings';

type SettingsTab = 'playback' | 'audio_engine' | 'appearance' | 'local_data' | 'system';

export function SettingsView() {
  const [{ audioSettings, settingsNavigationTarget }, actions] = usePlayerStore((s) => ({
    audioSettings: s.audioSettings,
    settingsNavigationTarget: s.settingsNavigationTarget,
  }));

  const [activeTab, setActiveTab] = useState<SettingsTab>('playback');

  useEffect(() => {
    if (!settingsNavigationTarget) return;
    const rafId = requestAnimationFrame(() => {
      setActiveTab(settingsNavigationTarget.tab);
    });
    const targetId = settingsNavigationTarget.settingId;
    if (!targetId) {
      actions.clearSettingsNavigationTarget();
      return () => cancelAnimationFrame(rafId);
    }

    const scrollTimer = setTimeout(() => {
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.add('ring-2', 'ring-orange-500', 'transition-shadow');
        setTimeout(() => {
          el.classList.remove('ring-2', 'ring-orange-500');
        }, 2000);
      }
      actions.clearSettingsNavigationTarget();
    }, 80);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(scrollTimer);
    };
  }, [settingsNavigationTarget, actions]);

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

  // Update Audio Diagnostics on interval when relevant
  useEffect(() => {
    if (activeTab !== 'audio_engine' && activeTab !== 'system') return;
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
  }, [activeTab]);

  // Sleep Timer Countdown State
  const [remainingSleepSeconds, setRemainingSleepSeconds] = useState<number | null>(null);
  const hasSleepTimer = Boolean(audioSettings.sleepTimerDuration && audioSettings.sleepTimerEndAt);

  useEffect(() => {
    if (!audioSettings.sleepTimerDuration || !audioSettings.sleepTimerEndAt) {
      return;
    }
    const updateRemaining = () => {
      const remaining = Math.max(0, Math.ceil((audioSettings.sleepTimerEndAt! - Date.now()) / 1000));
      setRemainingSleepSeconds(remaining);
    };
    const rafId = requestAnimationFrame(updateRemaining);
    const dispose = setVisibleInterval(updateRemaining, 1000);
    return () => {
      cancelAnimationFrame(rafId);
      dispose();
    };
  }, [audioSettings.sleepTimerDuration, audioSettings.sleepTimerEndAt]);

  const displayedSleepSeconds = hasSleepTimer ? remainingSleepSeconds : null;

  const tabs = [
    { id: 'playback', label: 'Playback', icon: PlayCircle },
    { id: 'audio_engine', label: 'Audio Engine', icon: Volume2 },
    { id: 'appearance', label: 'Appearance', icon: Palette },
    { id: 'local_data', label: 'Local Data', icon: HardDrive },
    { id: 'system', label: 'System', icon: SettingsIcon },
  ] as const;

  return (
    <PageShell>
      {/* 5 Clean Production Categories Navigation */}
      <PageHeader
        title="Settings"
        subtitle="Manage playback behavior, audio processing, interface appearance, and local storage."
        tabs={
          <nav aria-label="Settings Categories" className="flex items-center gap-1 bg-slate-950/80 border border-slate-800 rounded-xl p-1 overflow-x-auto max-w-full">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  aria-pressed={isActive}
                  className={`focus-ring hit-44 relative flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-all cursor-pointer select-none whitespace-nowrap shrink-0 ${
                    isActive ? 'text-white' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
                  }`}
                >
                  {isActive && (
                    <motion.div
                      layoutId="settings-active-nav-pill"
                      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                      className="absolute inset-0 rounded-lg bg-orange-500 shadow-md shadow-orange-500/20"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    <Icon className="h-4 w-4" />
                    <span>{tab.label}</span>
                  </span>
                </button>
              );
            })}
          </nav>
        }
      />

      {/* 5 Tab Panes */}
      <div className="pt-2">
        {activeTab === 'playback' && (
          <PlaybackTab remainingSleepSeconds={displayedSleepSeconds} />
        )}
        {activeTab === 'audio_engine' && (
          <AudioEngineTab audioCtxDiagnostics={audioCtxDiagnostics} />
        )}
        {activeTab === 'appearance' && (
          <AppearanceTab />
        )}
        {activeTab === 'local_data' && (
          <LocalDataTab
            storageEstimate={storageEstimate}
            onRefreshStorage={refreshStorageEstimate}
          />
        )}
        {activeTab === 'system' && (
          <SystemTab audioCtxDiagnostics={audioCtxDiagnostics} />
        )}
      </div>
    </PageShell>
  );
}

export default SettingsView;
