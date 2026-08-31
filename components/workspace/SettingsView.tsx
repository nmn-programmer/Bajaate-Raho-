'use client';

import React, { useState, useEffect, useRef } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { ApiKeyConfig } from '@/types/audio';
import { EqualizerView } from '@/components/workspace/EqualizerView';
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
  Gauge,
  Music2,
  ExternalLink,
  ChevronRight,
  Radio,
  Palette,
  Smartphone,
  Eye,
  SlidersHorizontal,
} from 'lucide-react';

export function SettingsView() {
  const [state, actions] = usePlayerStore();
  const [activeSection, setActiveSection] = useState<'general' | 'customization' | 'audio' | 'keys' | 'drives' | 'shortcuts' | 'roadmap'>('general');

  // API Key Manager State
  const [primaryKeyInput, setPrimaryKeyInput] = useState(state.apiKeyConfig.primaryKey || '');
  const [newFallbackLabel, setNewFallbackLabel] = useState('');
  const [newFallbackKey, setNewFallbackKey] = useState('');
  const [testingKeyId, setTestingKeyId] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sleep Timer Countdown State
  const [remainingSleepSeconds, setRemainingSleepSeconds] = useState<number | null>(() => {
    const endAt = state.audioSettings.sleepTimerEndAt;
    return endAt ? Math.max(0, Math.round((endAt - Date.now()) / 1000)) : null;
  });

  useEffect(() => {
    const endAt = state.audioSettings.sleepTimerEndAt;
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
  }, [state.audioSettings.sleepTimerEndAt]);

  const handleSavePrimaryKey = async () => {
    const nextConfig: ApiKeyConfig = {
      ...state.apiKeyConfig,
      primaryKey: primaryKeyInput.trim(),
      primaryKeyStatus: 'untested',
    };
    await actions.setApiKeyConfig(nextConfig);
  };

  const handleTestKey = async (keyStr: string, keyId?: string) => {
    setTestingKeyId(keyId || 'primary');
    try {
      const res = await actions.testKey(keyStr, keyId);
      if (keyId === undefined) {
        await actions.setApiKeyConfig({
          ...state.apiKeyConfig,
          primaryKeyStatus: res.success ? 'working' : 'invalid',
        });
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
  };

  const handleMoveKey = async (idx: number, direction: 'up' | 'down') => {
    const list = [...state.apiKeyConfig.fallbackKeys];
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
      primaryKey: state.apiKeyConfig.primaryKey,
      fallbackKeys: state.apiKeyConfig.fallbackKeys.map((k) => ({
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
      } catch (err: any) {
        alert(`Failed to import JSON file: ${err.message}`);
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
          <h2 className="text-lg font-bold text-white">App Settings & Audio Hub</h2>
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
                    ? state.audioSettings.sleepTimerDuration === null
                    : state.audioSettings.sleepTimerDuration === opt.secs;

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
                {state.audioSettings.playbackSpeed || 1.0}x
              </span>
            </div>

            <div className="grid grid-cols-5 gap-2">
              {[0.75, 1.0, 1.25, 1.5, 2.0].map((speed) => {
                const isSelected = (state.audioSettings.playbackSpeed || 1.0) === speed;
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
                checked={state.audioSettings.volumeNormalization}
                onChange={(e) => actions.toggleVolumeNormalization(e.target.checked)}
                className="cursor-pointer accent-orange-500 h-4 w-4"
              />
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Maintains steady listening volume at broadcast standard -14.0 LUFS across high-res lossless and standard files.
            </p>
          </div>

          {/* Karaoke Vocal Canceller */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-pink-400" />
                <h3 className="text-sm font-bold text-white">Karaoke Vocal Suppressor</h3>
              </div>
              <input
                type="checkbox"
                checked={state.audioSettings.karaokeVocalSuppressor}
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
                const isSelected = (state.customization.theme || 'orange_flame') === th.id;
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
                {state.customization.crossfadeDuration || 1.5}s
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
              value={state.customization.crossfadeDuration || 1.5}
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
                checked={state.customization.keepScreenAwake}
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
                checked={state.customization.hapticFeedback}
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
                checked={state.customization.autoFetchLyrics}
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
              {getStatusBadge(state.apiKeyConfig.primaryKeyStatus)}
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
              <button
                onClick={handleExportToFile}
                className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950 hover:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300"
              >
                <Download className="h-3.5 w-3.5 text-orange-400" />
                <span>Export Keys File</span>
              </button>
            </div>

            {/* List */}
            <div className="space-y-2">
              {state.apiKeyConfig.fallbackKeys.map((fb, idx) => {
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
                        disabled={idx === state.apiKeyConfig.fallbackKeys.length - 1}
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
              {state.remoteDrives.map((d) => (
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
                        disabled={state.isAiProcessing}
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
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
          <h3 className="text-sm font-bold text-white">Keyboard Shortcuts</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="flex items-center justify-between rounded-xl bg-slate-950 p-3 border border-slate-800">
              <span className="text-slate-300">Play / Pause</span>
              <kbd className="rounded bg-slate-800 px-2 py-1 font-mono text-[11px] text-orange-400 font-bold">
                Space
              </kbd>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-950 p-3 border border-slate-800">
              <span className="text-slate-300">Next Track</span>
              <kbd className="rounded bg-slate-800 px-2 py-1 font-mono text-[11px] text-orange-400 font-bold">
                Cmd / Ctrl + →
              </kbd>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-950 p-3 border border-slate-800">
              <span className="text-slate-300">Previous Track</span>
              <kbd className="rounded bg-slate-800 px-2 py-1 font-mono text-[11px] text-orange-400 font-bold">
                Cmd / Ctrl + ←
              </kbd>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-950 p-3 border border-slate-800">
              <span className="text-slate-300">AI Song Fingerprint</span>
              <kbd className="rounded bg-slate-800 px-2 py-1 font-mono text-[11px] text-orange-400 font-bold">
                Cmd / Ctrl + I
              </kbd>
            </div>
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
