'use client';

import React, { useState, useEffect, useRef } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { ApiKeyConfig } from '@/types/audio';
import { EqualizerView } from '@/components/workspace/EqualizerView';
import { notify } from '@/lib/toast';
import {
  KeyRound,
  ShieldCheck,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  Download,
  Upload,
  CheckCircle2,
  AlertCircle,
  Clock,
  Zap,
  Activity,
  Sliders,
  Volume2,
  HardDrive,
  FolderOpen,
  FileCode,
  Sparkles,
  HelpCircle,
  Database,
  Moon,
  Sun,
  Gauge,
  Music2,
  ExternalLink,
  ChevronRight,
  Radio,
  Palette,
  Smartphone,
  Eye,
  SlidersHorizontal,
  Star,
} from 'lucide-react';

export function SettingsView() {
  const [
    { apiKeyConfig, customization, audioSettings, remoteDrives, isAiProcessing },
    actions,
  ] = usePlayerStore((s) => ({
    apiKeyConfig: s.apiKeyConfig,
    customization: s.customization,
    audioSettings: s.audioSettings,
    remoteDrives: s.remoteDrives,
    isAiProcessing: s.isAiProcessing,
  }));
  const [activeSection, setActiveSection] = useState<'general' | 'customization' | 'audio' | 'keys' | 'drives' | 'shortcuts' | 'roadmap'>('general');

  // API Key Manager State
  const [primaryKeyInput, setPrimaryKeyInput] = useState(apiKeyConfig.primaryKey || '');
  const [newFallbackLabel, setNewFallbackLabel] = useState('');
  const [newFallbackKey, setNewFallbackKey] = useState('');
  const [testingKeyId, setTestingKeyId] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sleep Timer Countdown State
  const [remainingSleepSeconds, setRemainingSleepSeconds] = useState<number | null>(() => {
    const endAt = audioSettings.sleepTimerEndAt;
    return endAt ? Math.max(0, Math.round((endAt - Date.now()) / 1000)) : null;
  });

  useEffect(() => {
    const endAt = audioSettings.sleepTimerEndAt;
    if (!endAt) {
      return;
    }

    const interval = setInterval(() => {
      const remaining = Math.max(0, Math.round((endAt - Date.now()) / 1000));
      setRemainingSleepSeconds(remaining);
      if (remaining <= 0) {
        clearInterval(interval);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [audioSettings.sleepTimerEndAt]);

  const handleSavePrimaryKey = async () => {
    const nextConfig: ApiKeyConfig = {
      ...apiKeyConfig,
      primaryKey: primaryKeyInput.trim(),
      primaryKeyStatus: 'untested',
    };
    await actions.setApiKeyConfig(nextConfig);
    notify.success('Primary API Key saved');
  };

  const handleTestKey = async (keyStr: string, keyId?: string) => {
    setTestingKeyId(keyId || 'primary');
    try {
      const res = await actions.testKey(keyStr, keyId);
      if (keyId === undefined) {
        await actions.setApiKeyConfig({
          ...apiKeyConfig,
          primaryKeyStatus: res.success ? 'working' : 'invalid',
        });
      }
      if (res.success) {
        notify.success('Gemini Key verified successfully');
      } else {
        notify.error('Key test failed', res.error);
      }
    } finally {
      setTestingKeyId(null);
    }
  };

  const handleAddFallback = async () => {
    if (!newFallbackKey.trim()) return;
    await actions.addFallbackKey(newFallbackLabel || 'Fallback Key', newFallbackKey);
    setNewFallbackLabel('');
    setNewFallbackKey('');
    notify.success('Added fallback key');
  };

  const handleMoveKey = async (idx: number, direction: 'up' | 'down') => {
    const list = [...apiKeyConfig.fallbackKeys];
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= list.length) return;

    const temp = list[idx];
    list[idx] = list[targetIdx];
    list[targetIdx] = temp;

    await actions.reorderFallbackKeys(list);
  };

  // JSON Export to downloadable file
  const handleExportToFile = () => {
    const exportObj: ApiKeyConfig = {
      primaryKey: apiKeyConfig.primaryKey,
      fallbackKeys: apiKeyConfig.fallbackKeys.map((k) => ({
        id: k.id,
        label: k.label,
        key: k.key,
      })),
      exportedAt: new Date().toISOString(),
    };
    const jsonStr = JSON.stringify(exportObj, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bajaate-raho-keys-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify.success('API keys exported to JSON file');
  };

  // JSON File Reader for Drag & Drop or File Dialog
  const handleReadFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const text = e.target?.result as string;
        const parsed = JSON.parse(text);
        if (!parsed.primaryKey && !Array.isArray(parsed.fallbackKeys)) {
          throw new Error('Invalid JSON structure: Must contain primaryKey or fallbackKeys array');
        }

        const importedConfig: ApiKeyConfig = {
          primaryKey: parsed.primaryKey || '',
          primaryKeyStatus: 'untested',
          fallbackKeys: (parsed.fallbackKeys || []).map((k: any) => ({
            id: k.id || `fb-key-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            label: k.label || 'Imported Key',
            key: k.key,
            status: 'untested',
          })),
          exportedAt: parsed.exportedAt || new Date().toISOString(),
        };

        await actions.setApiKeyConfig(importedConfig);
        setPrimaryKeyInput(importedConfig.primaryKey || '');
        notify.success('API keys imported from JSON');
      } catch (err: any) {
        notify.error('Failed to import JSON file', err.message);
      }
    };
    reader.readAsText(file);
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleReadFile(e.target.files[0]);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleReadFile(e.dataTransfer.files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
  };

  const formatSeconds = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const getStatusBadge = (status?: string) => {
    switch (status) {
      case 'working':
        return (
          <span className="flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
            <CheckCircle2 className="h-3 w-3" /> WORKING
          </span>
        );
      case 'rate_limited':
        return (
          <span className="flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-400">
            <AlertCircle className="h-3 w-3" /> 429 RATE LIMITED
          </span>
        );
      case 'invalid':
        return (
          <span className="flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-400">
            <AlertCircle className="h-3 w-3" /> INVALID
          </span>
        );
      default:
        return (
          <span className="flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-400">
            UNTESTED
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Settings Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-white">App Settings & Audio Hub</h2>
            <span className="rounded-full bg-orange-500/20 border border-orange-500/40 px-2.5 py-0.5 text-[11px] font-mono font-bold text-orange-400">
              v1.0.0
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Configure sleep timer, playback speed, 10-band equalizer, connected drives, and AI resilience keys.
          </p>
        </div>

        {/* Section Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-950/80 border border-slate-800 rounded-xl p-1">
          {[
            { id: 'general', label: 'Playback & DSP', icon: Volume2 },
            { id: 'customization', label: 'Vibe & Themes', icon: Palette },
            { id: 'audio', label: '10-Band EQ', icon: Sliders },
            { id: 'keys', label: 'Gemini Keys', icon: KeyRound },
            { id: 'drives', label: 'Music Folders', icon: HardDrive },
            { id: 'shortcuts', label: 'Shortcuts', icon: HelpCircle },
            { id: 'roadmap', label: 'Dev Roadmap', icon: Sparkles },
          ].map((sec) => {
            const Icon = sec.icon;
            const isActive = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                onClick={() => setActiveSection(sec.id as any)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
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
        </div>
      </div>

      {/* SECTION 1: Playback & DSP Controls (Speed, Sleep Timer, ReplayGain) */}
      {activeSection === 'general' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Sleep Timer & Auto-Stop Card */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400">
                  <Moon className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Sleep Timer / Auto-Stop</h3>
                  <p className="text-xs text-slate-400">Fades audio out smoothly when time expires</p>
                </div>
              </div>

              {remainingSleepSeconds !== null && (
                <span className="rounded-full bg-orange-500/20 border border-orange-500/40 px-2.5 py-1 text-xs font-mono font-bold text-orange-400 animate-pulse">
                  {formatSeconds(remainingSleepSeconds)} left
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {[
                { label: 'Off', secs: null },
                { label: '15m', secs: 15 * 60 },
                { label: '30m', secs: 30 * 60 },
                { label: '45m', secs: 45 * 60 },
                { label: '1 Hour', secs: 60 * 60 },
                { label: 'End of Track', secs: -1 },
              ].map((opt) => {
                const isSelected =
                  opt.secs === null
                    ? audioSettings.sleepTimerDuration === null
                    : audioSettings.sleepTimerDuration === opt.secs;

                return (
                  <button
                    key={opt.label}
                    onClick={() => actions.setSleepTimer(opt.secs)}
                    className={`rounded-xl py-2 text-xs font-bold transition-all ${
                      isSelected
                        ? 'bg-orange-500 text-slate-950 shadow-md shadow-orange-500/20 font-black'
                        : 'bg-slate-950/80 border border-slate-800 text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Playback Speed Control Card */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-pink-500/20 text-pink-400">
                  <Gauge className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Playback Speed</h3>
                  <p className="text-xs text-slate-400">Preserves natural vocal pitch without chipmunk effect</p>
                </div>
              </div>
              <span className="text-xs font-mono font-bold text-pink-400">
                {audioSettings.playbackSpeed || 1.0}x
              </span>
            </div>

            <div className="grid grid-cols-5 gap-2">
              {[0.75, 1.0, 1.25, 1.5, 2.0].map((speed) => {
                const isSelected = (audioSettings.playbackSpeed || 1.0) === speed;
                return (
                  <button
                    key={speed}
                    onClick={() => actions.setPlaybackSpeed(speed)}
                    className={`rounded-xl py-2 text-xs font-bold transition-all ${
                      isSelected
                        ? 'bg-gradient-to-r from-orange-500 to-rose-500 text-white shadow-md'
                        : 'bg-slate-950/80 border border-slate-800 text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {speed}x
                  </button>
                );
              })}
            </div>
          </div>

          {/* ReplayGain Normalization */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Volume2 className="h-4 w-4 text-orange-400" />
                <h3 className="text-sm font-bold text-white">ReplayGain Volume Normalization</h3>
              </div>
              <input
                type="checkbox"
                checked={audioSettings.volumeNormalization}
                onChange={(e) => actions.toggleVolumeNormalization(e.target.checked)}
                className="cursor-pointer accent-orange-500 h-4 w-4"
              />
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Maintains steady listening volume at broadcast standard ({audioSettings.targetLUFS || -14.0} LUFS) across high-res lossless and standard files.
            </p>
            {audioSettings.volumeNormalization && (
              <div className="pt-2 border-t border-slate-800/60 space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Target Loudness:</span>
                  <span className="font-mono font-bold text-orange-400">{audioSettings.targetLUFS || -14.0} LUFS</span>
                </div>
                <input
                  type="range"
                  min={-24}
                  max={-8}
                  step={0.5}
                  value={audioSettings.targetLUFS || -14.0}
                  onChange={(e) =>
                    actions.setAudioSettings({ targetLUFS: parseFloat(e.target.value) })
                  }
                  className="w-full cursor-pointer accent-orange-500"
                />
                <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                  <span>-24 LUFS (Dynamic)</span>
                  <span>-14 LUFS (Default)</span>
                  <span>-8 LUFS (Loud)</span>
                </div>
              </div>
            )}
          </div>

          {/* Gapless Playback & Pre-Buffering */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-emerald-400" />
                <h3 className="text-sm font-bold text-white">Gapless Playback & Pre-Buffer</h3>
              </div>
              <input
                type="checkbox"
                checked={audioSettings.gaplessPlayback}
                onChange={(e) =>
                  actions.setAudioSettings({ gaplessPlayback: e.target.checked })
                }
                className="cursor-pointer accent-emerald-500 h-4 w-4"
              />
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Pre-buffers next audio stream ahead of time so songs transition without silence or network hiccups.
            </p>
            {audioSettings.gaplessPlayback && (
              <div className="pt-2 border-t border-slate-800/60 space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Lookahead Buffer:</span>
                  <span className="font-mono font-bold text-emerald-400">
                    {audioSettings.preBufferSeconds || 5}s
                  </span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={15}
                  step={1}
                  value={audioSettings.preBufferSeconds || 5}
                  onChange={(e) =>
                    actions.setAudioSettings({ preBufferSeconds: parseInt(e.target.value, 10) })
                  }
                  className="w-full cursor-pointer accent-emerald-500"
                />
              </div>
            )}
          </div>

          {/* Karaoke Vocal Canceller */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3 md:col-span-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-pink-400" />
                <h3 className="text-sm font-bold text-white">Karaoke Vocal Suppressor</h3>
              </div>
              <input
                type="checkbox"
                checked={audioSettings.karaokeVocalSuppressor}
                onChange={(e) => actions.toggleKaraoke(e.target.checked)}
                className="cursor-pointer accent-pink-500 h-4 w-4"
              />
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Real-time center-channel stereo phase inversion to cancel lead vocals for sing-along practice.
            </p>
          </div>
        </div>
      )}

      {/* SECTION: Customization & UI Vibe Studio */}
      {activeSection === 'customization' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Light / Dark Mode Card (Issue 7) */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3 md:col-span-2">
            <div className="flex items-center gap-2">
              <Sun className="h-5 w-5 text-amber-400" />
              <div>
                <h3 className="text-sm font-bold text-white">Display Color Mode</h3>
                <p className="text-xs text-slate-400">Toggle between Dark and Light color palettes</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 max-w-sm">
              <button
                onClick={() => actions.setCustomization({ colorMode: 'dark' })}
                className={`flex items-center justify-center gap-2 rounded-xl p-3 border font-semibold text-xs transition-all ${
                  customization.colorMode !== 'light'
                    ? 'border-orange-500 bg-orange-500/15 text-white shadow-md'
                    : 'border-slate-800 bg-slate-950/80 text-slate-400 hover:text-white'
                }`}
              >
                <Moon className="h-4 w-4 text-slate-300" />
                <span>Dark Mode</span>
              </button>
              <button
                onClick={() => actions.setCustomization({ colorMode: 'light' })}
                className={`flex items-center justify-center gap-2 rounded-xl p-3 border font-semibold text-xs transition-all ${
                  customization.colorMode === 'light'
                    ? 'border-orange-500 bg-orange-500/15 text-orange-400 font-bold shadow-md'
                    : 'border-slate-800 bg-slate-950/80 text-slate-400 hover:text-white'
                }`}
              >
                <Sun className="h-4 w-4 text-amber-400" />
                <span>Light Mode</span>
              </button>
            </div>
          </div>

          {/* Accent Color Theme Presets */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4 md:col-span-2">
            <div className="flex items-center gap-2">
              <Palette className="h-5 w-5 text-orange-400" />
              <div>
                <h3 className="text-sm font-bold text-white">Application Accent Theme & Atmosphere</h3>
                <p className="text-xs text-slate-400">Choose dynamic visual color themes and glows</p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {[
                { id: 'orange_flame', name: 'Bajaate Flame', primary: '#f97316', secondary: '#ef4444' },
                { id: 'cyberpunk', name: 'Neon Cyberpunk', primary: '#06b6d4', secondary: '#ec4899' },
                { id: 'oled_black', name: 'Deep OLED Black', primary: '#f43f5e', secondary: '#881337' },
                { id: 'sunset_gold', name: 'Sunset Glow', primary: '#eab308', secondary: '#f97316' },
                { id: 'emerald_night', name: 'Emerald Night', primary: '#10b981', secondary: '#06b6d4' },
              ].map((th) => {
                const isSelected = (customization.theme || 'orange_flame') === th.id;
                return (
                  <button
                    key={th.id}
                    onClick={() => actions.setCustomization({ theme: th.id as any })}
                    className={`flex flex-col items-center gap-2 rounded-2xl p-3 border transition-all ${
                      isSelected
                        ? 'border-orange-500 bg-orange-500/10 shadow-lg shadow-orange-500/20 ring-1 ring-orange-500'
                        : 'border-slate-800 bg-slate-950/80 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex h-8 w-12 rounded-xl overflow-hidden shadow-inner">
                      <div className="w-1/2 h-full" style={{ backgroundColor: th.primary }} />
                      <div className="w-1/2 h-full" style={{ backgroundColor: th.secondary }} />
                    </div>
                    <span className="text-xs font-bold text-slate-200">{th.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Audio Crossfade Duration */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-orange-400" />
                <h3 className="text-sm font-bold text-white">Audio Crossfade</h3>
              </div>
              <span className="text-xs font-mono font-bold text-orange-400">
                {customization.crossfadeDuration || 1.5}s
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Smooth DJ transition overlap time when switching between consecutive tracks.
            </p>
            <input
              type="range"
              min={0}
              max={10}
              step={0.5}
              value={customization.crossfadeDuration || 1.5}
              onChange={(e) => actions.setCustomization({ crossfadeDuration: parseFloat(e.target.value) })}
              className="w-full cursor-pointer accent-orange-500"
            />
          </div>

          {/* Screen Wake Lock API */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Eye className="h-4 w-4 text-emerald-400" />
                <h3 className="text-sm font-bold text-white">Keep Screen Awake</h3>
              </div>
              <input
                type="checkbox"
                checked={customization.keepScreenAwake}
                onChange={(e) => {
                  const val = e.target.checked;
                  actions.setCustomization({ keepScreenAwake: val });
                  if (val && 'wakeLock' in navigator) {
                    (navigator as any).wakeLock.request('screen').catch(console.warn);
                  }
                }}
                className="cursor-pointer accent-emerald-500 h-4 w-4"
              />
            </div>
            <p className="text-xs text-slate-400">
              Prevents smartphone display from dimming or turning off during visualizer playback.
            </p>
          </div>

          {/* Tactile Haptic Feedback */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-pink-400" />
                <h3 className="text-sm font-bold text-white">Tactile Haptic Vibrations</h3>
              </div>
              <input
                type="checkbox"
                checked={customization.hapticFeedback}
                onChange={(e) => actions.setCustomization({ hapticFeedback: e.target.checked })}
                className="cursor-pointer accent-pink-500 h-4 w-4"
              />
            </div>
            <p className="text-xs text-slate-400">
              Triggers subtle smartphone vibration pulses when tapping play, pause, or seeking.
            </p>
          </div>

          {/* Auto Lyrics Fetching */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-amber-400" />
                <h3 className="text-sm font-bold text-white">Auto-Fetch Lyrics</h3>
              </div>
              <input
                type="checkbox"
                checked={customization.autoFetchLyrics}
                onChange={(e) => actions.setCustomization({ autoFetchLyrics: e.target.checked })}
                className="cursor-pointer accent-amber-500 h-4 w-4"
              />
            </div>
            <p className="text-xs text-slate-400">
              Automatically requests synchronized LRC lyrics from AI engine when starting a track.
            </p>
          </div>
        </div>
      )}

      {/* SECTION 2: 10-Band Graphic Equalizer */}
      {activeSection === 'audio' && (
        <EqualizerView />
      )}

      {/* SECTION 3: Gemini API Key Resilience & Failover Hub */}
      {activeSection === 'keys' && (
        <div className="space-y-6">
          {/* File Upload / Dropzone for Keys */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileInputChange}
            className="hidden"
          />

          <div
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer rounded-2xl border-2 border-dashed p-6 text-center transition-all ${
              isDraggingFile
                ? 'border-orange-500 bg-orange-500/10'
                : 'border-slate-800 bg-slate-950/40 hover:border-slate-700 hover:bg-slate-900/60'
            }`}
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-500/20 text-orange-400 mb-3">
              <Upload className="h-6 w-6" />
            </div>
            <h4 className="text-sm font-bold text-white">
              {isDraggingFile ? 'Drop your keys JSON file here!' : 'Import API Keys from Device'}
            </h4>
            <p className="text-xs text-slate-400 mt-1">
              Click to select a JSON file from your file manager or drag & drop directly from your desktop/phone.
            </p>
          </div>

          {/* Primary Key Card */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-orange-400" />
                <h3 className="text-sm font-bold text-white">Primary Gemini API Key (Priority 1)</h3>
              </div>
              {getStatusBadge(apiKeyConfig.primaryKeyStatus)}
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-2">
              <input
                type="password"
                placeholder="AIzaSy... (Leave blank to use pre-configured internal server engine)"
                value={primaryKeyInput}
                onChange={(e) => setPrimaryKeyInput(e.target.value)}
                className="flex-1 w-full rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-xs text-white placeholder-slate-600 focus:border-orange-500 focus:outline-none"
              />

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  onClick={handleSavePrimaryKey}
                  className="flex-1 sm:flex-none rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2.5 text-xs font-bold text-slate-200 transition-colors"
                >
                  Save Key
                </button>
                <button
                  onClick={() => handleTestKey(primaryKeyInput)}
                  disabled={testingKeyId === 'primary' || !primaryKeyInput}
                  className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 px-4 py-2.5 text-xs font-bold text-slate-950 transition-colors disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${testingKeyId === 'primary' ? 'animate-spin' : ''}`} />
                  <span>Test Ping</span>
                </button>
                {apiKeyConfig.primaryKey && (
                  <button
                    onClick={async () => {
                      await actions.clearPrimaryKey();
                      setPrimaryKeyInput('');
                    }}
                    title="Delete Primary API Key"
                    className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 px-3.5 py-2.5 text-xs font-bold text-rose-300 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                    <span>Delete Key</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Fallback Keys Ordered Cascade List */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white">Ordered Fallback Keys Cascade</h3>
                <p className="text-xs text-slate-400">
                  Switched automatically on HTTP 429 (Rate Limit) or quota exhaustion.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {(apiKeyConfig.fallbackKeys.length > 0 || apiKeyConfig.primaryKey) && (
                  <button
                    onClick={() => {
                      if (window.confirm('Are you sure you want to delete all stored API keys?')) {
                        actions.clearAllApiKeys();
                        setPrimaryKeyInput('');
                      }
                    }}
                    className="flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 px-2.5 py-1 text-[11px] font-bold text-rose-400 transition-colors"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Clear All Keys</span>
                  </button>
                )}
                <button
                  onClick={handleExportToFile}
                  className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950 hover:bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-300"
                >
                  <Download className="h-3.5 w-3.5 text-orange-400" />
                  <span>Export Keys File</span>
                </button>
              </div>
            </div>

            {/* List */}
            <div className="space-y-2">
              {apiKeyConfig.fallbackKeys.map((fb, idx) => {
                const isTesting = testingKeyId === fb.id;
                return (
                  <div
                    key={fb.id}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-3 hover:border-slate-700 transition-all"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-800 text-[11px] font-bold text-slate-300">
                        {idx + 2}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-xs font-bold text-white">{fb.label}</p>
                          {getStatusBadge(fb.status)}
                        </div>
                        <p className="truncate font-mono text-[11px] text-slate-500">
                          {fb.key ? `${fb.key.slice(0, 8)}...${fb.key.slice(-4)}` : 'No key entered'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={async () => {
                          await actions.setAsDefaultApiKey(fb.id);
                          setPrimaryKeyInput(fb.key);
                        }}
                        title="Set as Primary Default Key"
                        className="flex items-center gap-1 rounded-lg border border-orange-500/30 bg-orange-500/10 hover:bg-orange-500/20 px-2.5 py-1 text-[11px] font-bold text-orange-400 transition-colors"
                      >
                        <Star className="h-3 w-3 fill-orange-400 text-orange-400" />
                        <span className="hidden sm:inline">Set Default</span>
                      </button>

                      <button
                        onClick={() => handleTestKey(fb.key, fb.id)}
                        disabled={isTesting || !fb.key}
                        className="rounded-lg p-1.5 text-slate-400 hover:text-orange-400 disabled:opacity-40"
                        title="Test connectivity"
                      >
                        <RefreshCw className={`h-4 w-4 ${isTesting ? 'animate-spin' : ''}`} />
                      </button>
                      <button
                        onClick={() => handleMoveKey(idx, 'up')}
                        disabled={idx === 0}
                        className="rounded-lg p-1.5 text-slate-400 hover:text-white disabled:opacity-30"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleMoveKey(idx, 'down')}
                        disabled={idx === apiKeyConfig.fallbackKeys.length - 1}
                        className="rounded-lg p-1.5 text-slate-400 hover:text-white disabled:opacity-30"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => actions.removeFallbackKey(fb.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Add Fallback Key Form */}
            <div className="flex flex-col sm:flex-row items-center gap-2 pt-2 border-t border-slate-800">
              <input
                type="text"
                placeholder="Key Label (e.g. Backup Key 2)"
                value={newFallbackLabel}
                onChange={(e) => setNewFallbackLabel(e.target.value)}
                className="w-full sm:w-1/3 rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-xs text-white focus:border-orange-500 focus:outline-none"
              />
              <input
                type="password"
                placeholder="AIzaSy... API Key string"
                value={newFallbackKey}
                onChange={(e) => setNewFallbackKey(e.target.value)}
                className="flex-1 w-full rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-xs text-white focus:border-orange-500 focus:outline-none"
              />
              <button
                onClick={handleAddFallback}
                disabled={!newFallbackKey.trim()}
                className="w-full sm:w-auto flex items-center justify-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 px-4 py-2.5 text-xs font-bold text-slate-950 transition-all disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
                <span>Add Fallback</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 4: Connected Drives & Music Locations */}
      {activeSection === 'drives' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white">Registered Music Folders & Drives</h3>
                <p className="text-xs text-slate-400">
                  Locations on your device or remote servers where your audio tracks are stored.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {remoteDrives.map((d) => (
                <div
                  key={d.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <HardDrive className="h-4 w-4 text-orange-400" />
                      <h4 className="text-xs font-bold text-white">{d.name}</h4>
                    </div>
                    <span className="text-[10px] uppercase font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                      {d.type}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-slate-400 truncate">{d.basePath || d.endpoint}</p>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-800">
                    <span>{d.trackCount} Tracks Indexed</span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => actions.syncRemoteDrive(d.id)}
                        disabled={isAiProcessing}
                        className="text-orange-400 hover:underline font-bold"
                      >
                        Sync
                      </button>
                      <button
                        onClick={() => actions.deleteRemoteDrive(d.id)}
                        className="text-slate-500 hover:text-rose-400 p-1"
                        title="Delete drive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 5: Keyboard Shortcuts Guide */}
      {activeSection === 'shortcuts' && (
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-6">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <HelpCircle className="h-5 w-5 text-orange-400" />
                <span>Keyboard Shortcuts Reference</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">Master Bajaate Raho with rapid desktop and keyboard keybindings</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                category: 'Playback',
                items: [
                  { keys: ['Space'], desc: 'Play / Pause audio playback' },
                  { keys: ['Cmd / Ctrl', '→'], desc: 'Skip to next track' },
                  { keys: ['Cmd / Ctrl', '←'], desc: 'Skip to previous track' },
                  { keys: ['M'], desc: 'Toggle mute audio' },
                  { keys: ['F'], desc: 'Expand player / Full-screen canvas' },
                  { keys: ['N'], desc: 'Minimize player' },
                  { keys: ['L'], desc: 'Toggle synchronized lyrics sheet' },
                ],
              },
              {
                category: 'Navigation',
                items: [
                  { keys: ['Cmd / Ctrl', 'K'], desc: 'Focus quick search bar' },
                  { keys: ['1 - 9'], desc: 'Jump directly between workspace tabs' },
                  { keys: ['?'], desc: 'Open keyboard shortcuts cheat-sheet modal' },
                  { keys: ['Esc'], desc: 'Close active modal / minimize player' },
                ],
              },
              {
                category: 'AI & Organization',
                items: [
                  { keys: ['Cmd / Ctrl', 'I'], desc: 'AI Track Fingerprint & Lyrics enrichment' },
                  { keys: ['Cmd / Ctrl', 'D'], desc: 'Download active song to local storage' },
                ],
              },
            ].map((group) => (
              <div key={group.category} className="space-y-3">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-orange-400">
                  {group.category}
                </h4>
                <div className="rounded-2xl border border-slate-800 bg-slate-950/70 divide-y divide-slate-800/50 overflow-hidden">
                  {group.items.map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between p-3 text-xs">
                      <span className="text-slate-300 font-medium">{item.desc}</span>
                      <div className="flex items-center gap-1 shrink-0 ml-2">
                        {item.keys.map((k, ki) => (
                          <kbd
                            key={ki}
                            className="rounded bg-slate-800 border border-slate-700 px-2 py-1 font-mono text-[10px] font-bold text-orange-200"
                          >
                            {k}
                          </kbd>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 6: Comprehensive Development Roadmap */}
      {activeSection === 'roadmap' && (
        <div className="rounded-2xl border border-orange-500/30 bg-slate-900/40 p-5 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-orange-400" />
                <h3 className="text-base font-extrabold text-white">Bajaate Raho! Architecture & Refinement Roadmap</h3>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Strategic development plan for local imports, settings optimization, audio resilience, and mobile UX.
              </p>
            </div>
            <span className="text-xs font-bold text-orange-400 bg-orange-500/10 border border-orange-500/30 px-3 py-1 rounded-full">
              Phase 1-4 Complete
            </span>
          </div>

          <div className="space-y-4 text-xs">
            {/* Step 1 */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-orange-400 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Step 1: Local Audio Import UI & 200+ Songs Batch Processing
                </h4>
                <span className="text-[10px] uppercase font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded">
                  Implemented
                </span>
              </div>
              <ul className="list-disc list-inside space-y-1 text-slate-300 pl-1">
                <li>Batch folder selection input (<code className="text-orange-300">webkitdirectory</code>) supporting 200+ songs simultaneously.</li>
                <li>Concurrent batching engine (12 files/batch) with live progress bar and status notifications.</li>
                <li>Drag & Drop full-screen overlay for dropping complete music directories into IndexedDB.</li>
              </ul>
            </div>

            {/* Step 2 */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-orange-400 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Step 2: Timestamp Seeker & Synthetic Audio Engine Resilience
                </h4>
                <span className="text-[10px] uppercase font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded">
                  Implemented
                </span>
              </div>
              <ul className="list-disc list-inside space-y-1 text-slate-300 pl-1">
                <li>Web Audio Synthetic Synthesizer fallback preventing playback failures when external URLs stall or hit CORS errors.</li>
                <li>Smooth pointer scrubbing on mobile and desktop with touch-safe event listeners.</li>
                <li>CORS-safe range headers and IndexedDB blob audio fallback.</li>
              </ul>
            </div>

            {/* Step 3 */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-orange-400 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Step 3: Remote Drive Guidance & Sidebar Refinement
                </h4>
                <span className="text-[10px] uppercase font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded">
                  Implemented
                </span>
              </div>
              <ul className="list-disc list-inside space-y-1 text-slate-300 pl-1">
                <li>Interactive WebDAV, S3, Local SSD, and SFTP setup instructions card for new users.</li>
                <li>Removed synced karaoke lyrics from the right column to present a clean Up-Next Queue & Audio Stream Inspector.</li>
              </ul>
            </div>

            {/* Step 4 */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-orange-400 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Step 4: Settings Page & Gemini Key Failover Pool Optimization
                </h4>
                <span className="text-[10px] uppercase font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded">
                  Implemented
                </span>
              </div>
              <ul className="list-disc list-inside space-y-1 text-slate-300 pl-1">
                <li>JSON Backup Import/Export with file drag-and-drop and raw text parsing.</li>
                <li>Primary and fallback API key health testing with automatic failover rotation on 429 quota limits.</li>
                <li>LUFS volume normalization, sleep timer countdown, and 10-band Web Audio Equalizer presets.</li>
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
