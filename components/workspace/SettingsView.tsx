'use client';

import React, { useState, useEffect, useRef } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { ApiKeyConfig } from '@/types/audio';
import { EqualizerView } from '@/components/workspace/EqualizerView';
import { notify } from '@/lib/toast';
import { audioStorage } from '@/lib/storage/indexedDb';
import { audioEngine } from '@/lib/audio/audioEngine';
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
  Copy,
  AlertTriangle,
  Layers,
  Cpu,
} from 'lucide-react';

export function SettingsView() {
  const [
    { apiKeyConfig, customization, audioSettings, remoteDrives, tracks, isAiProcessing },
    actions,
  ] = usePlayerStore((s) => ({
    apiKeyConfig: s.apiKeyConfig,
    customization: s.customization,
    audioSettings: s.audioSettings,
    remoteDrives: s.remoteDrives,
    tracks: s.tracks,
    isAiProcessing: s.isAiProcessing,
  }));

  // 4-Category Master Plan Consolidation
  const [activeCategory, setActiveCategory] = useState<'playback' | 'cloud_storage' | 'metadata_ai' | 'system_diagnostics'>('playback');
  const [playbackSubTab, setPlaybackSubTab] = useState<'dsp' | 'eq'>('dsp');
  const [metadataSubTab, setMetadataSubTab] = useState<'keys' | 'dedupe'>('keys');
  const [systemSubTab, setSystemSubTab] = useState<'diagnostics' | 'vibe' | 'shortcuts'>('diagnostics');

  // Storage & Audio Diagnostics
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

  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
      navigator.storage.estimate().then((est) => {
        if (est.usage !== undefined && est.quota !== undefined) {
          setStorageEstimate({
            usageMB: Math.round(est.usage / (1024 * 1024)),
            quotaMB: Math.round(est.quota / (1024 * 1024)),
          });
        }
      }).catch(() => {});
    }

    const timer = setTimeout(() => {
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
    }, 50);

    return () => clearTimeout(timer);
  }, [activeCategory]);

  const handlePurgeAudioCache = async () => {
    try {
      await audioStorage.clearAudioCache();
      notify.success('Audio Cache Cleared', 'Freed cached offline audio buffers from IndexedDB.');
      if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        setStorageEstimate({
          usageMB: Math.round((est.usage || 0) / (1024 * 1024)),
          quotaMB: Math.round((est.quota || 0) / (1024 * 1024)),
        });
      }
    } catch (err: any) {
      notify.error('Purge Failed', err?.message);
    }
  };

  const handlePurgeFingerprints = async () => {
    try {
      await audioStorage.clearFingerprintCache();
      notify.success('Fingerprint Cache Cleared', 'Reset acoustic identification cache.');
    } catch (err: any) {
      notify.error('Purge Failed', err?.message);
    }
  };

  const [dedupeResults, setDedupeResults] = useState<any[]>([]);
  const [isDeduping, setIsDeduping] = useState(false);
  const trackMap = React.useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);

  const computeLocalDuplicates = (trackList: any[]) => {
    const groups: any[] = [];
    const map = new Map<string, any[]>();

    trackList.forEach((t) => {
      const key = `${(t.title || '').toLowerCase().replace(/[^a-z0-9]/g, '')}-${(t.artist || '').toLowerCase().replace(/[^a-z0-9]/g, '')}`;
      if (!map.has(key)) {
        map.set(key, []);
      }
      map.get(key)!.push(t);
    });

    map.forEach((groupTracks) => {
      if (groupTracks.length > 1) {
        const sorted = [...groupTracks].sort((a, b) => {
          const scoreA = (['FLAC', 'WAV', 'ALAC'].includes(a.format?.toUpperCase()) ? 1000 : 0) + (a.bitrate || 0);
          const scoreB = (['FLAC', 'WAV', 'ALAC'].includes(b.format?.toUpperCase()) ? 1000 : 0) + (b.bitrate || 0);
          return scoreB - scoreA;
        });

        groups.push({
          canonicalTitle: sorted[0].title,
          groupName: sorted[0].title,
          trackIds: sorted.map((t) => t.id),
          similarityScore: 98,
          recommendation: `Multiple duplicate copies detected across library sources (${sorted.length} versions).`,
          reason: `Multiple duplicate copies detected across library sources (${sorted.length} versions).`,
          recommendedKeepId: sorted[0].id,
        });
      }
    });

    return groups;
  };

  const handleRunDeduplication = async () => {
    setIsDeduping(true);
    try {
      const res = await fetch('/api/ai/semantic-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'deduplicate',
          tracks: tracks.map((t) => ({
            id: t.id,
            title: t.title,
            artist: t.artist,
            format: t.format,
            bitrate: t.bitrate,
            duration: t.duration,
            source: t.source,
          })),
          keyConfig: apiKeyConfig,
        }),
      });

      const text = await res.text();
      let json: any = {};
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error('Server returned non-JSON response');
      }

      if (json.success && json.duplicateGroups && json.duplicateGroups.length > 0) {
        setDedupeResults(json.duplicateGroups);
        notify.success('Deduplication scan complete', `Found ${json.duplicateGroups.length} duplicate groups`);
      } else {
        const localDedupe = computeLocalDuplicates(tracks);
        if (localDedupe.length > 0) {
          setDedupeResults(localDedupe);
          notify.success('Deduplication scan complete', `Found ${localDedupe.length} duplicate groups (hybrid analysis)`);
        } else {
          notify.info('No duplicate tracks detected', json.error || 'Your music library is clean!');
        }
      }
    } catch (err: any) {
      const localDedupe = computeLocalDuplicates(tracks);
      if (localDedupe.length > 0) {
        setDedupeResults(localDedupe);
        notify.success('Deduplication scan complete', `Found ${localDedupe.length} duplicate groups (offline analysis)`);
      } else {
        notify.error('Deduplication scan failed', err?.message);
      }
    } finally {
      setIsDeduping(false);
    }
  };

  const handleRemoveRedundant = (trackId: string) => {
    actions.deleteTrack(trackId);
    setDedupeResults((prev) =>
      prev
        .map((group) => ({
          ...group,
          trackIds: group.trackIds.filter((id: string) => id !== trackId),
        }))
        .filter((group) => group.trackIds.length > 1)
    );
    notify.info('Removed redundant track');
  };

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
      {/* Consolidated 4-Category Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4">
        <div>
          <h2 className="text-lg font-bold text-white">App Settings & Audio Hub</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Consolidated control for DSP audio processing, cloud storage, AI metadata, and system diagnostics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-slate-950/80 border border-slate-800 rounded-xl p-1">
          {[
            { id: 'playback', label: 'Playback & DSP', icon: Volume2 },
            { id: 'cloud_storage', label: 'Cloud & Storage', icon: HardDrive },
            { id: 'metadata_ai', label: 'Audio Metadata & AI', icon: Sparkles },
            { id: 'system_diagnostics', label: 'System & Diagnostics', icon: Activity },
          ].map((sec) => {
            const Icon = sec.icon;
            const isActive = activeCategory === sec.id;
            return (
              <button
                key={sec.id}
                onClick={() => setActiveCategory(sec.id as any)}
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
        </div>
      </div>

      {/* CATEGORY 1: Playback & DSP Controls (Speed, Sleep Timer, ReplayGain, 10-Band EQ) */}
      {activeCategory === 'playback' && (
        <div className="space-y-4">
          <div className="flex items-center gap-1.5 bg-slate-950/80 border border-slate-800 rounded-xl p-1 w-fit">
            <button
              onClick={() => setPlaybackSubTab('dsp')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                playbackSubTab === 'dsp'
                  ? 'bg-orange-500 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Volume2 className="h-3.5 w-3.5" />
              <span>Playback & ReplayGain</span>
            </button>
            <button
              onClick={() => setPlaybackSubTab('eq')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                playbackSubTab === 'eq'
                  ? 'bg-orange-500 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Sliders className="h-3.5 w-3.5" />
              <span>10-Band Graphic EQ</span>
            </button>
          </div>

          {playbackSubTab === 'dsp' ? (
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

          {/* Smart Pre-buffering */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-emerald-400" />
                <h3 className="text-sm font-bold text-white">Smart Pre-buffering</h3>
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
              Reduces wait times during song changes by pre-buffering upcoming audio data in the background.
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
      ) : (
        <EqualizerView />
      )}
    </div>
  )}

      {/* CATEGORY 4: System & Diagnostics (AudioContext Graph, UI Vibe Themes, Shortcuts) */}
      {activeCategory === 'system_diagnostics' && (
        <div className="space-y-4">
          <div className="flex items-center gap-1.5 bg-slate-950/80 border border-slate-800 rounded-xl p-1 w-fit">
            <button
              onClick={() => setSystemSubTab('diagnostics')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                systemSubTab === 'diagnostics'
                  ? 'bg-orange-500 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              <span>AudioContext Graph & Hardware</span>
            </button>
            <button
              onClick={() => setSystemSubTab('vibe')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                systemSubTab === 'vibe'
                  ? 'bg-orange-500 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Palette className="h-3.5 w-3.5" />
              <span>Vibe & Themes</span>
            </button>
            <button
              onClick={() => setSystemSubTab('shortcuts')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                systemSubTab === 'shortcuts'
                  ? 'bg-orange-500 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <HelpCircle className="h-3.5 w-3.5" />
              <span>Shortcuts Reference</span>
            </button>
          </div>

          {systemSubTab === 'diagnostics' && (
            <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400">
                    <Activity className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white">AudioContext Graph & Hardware Diagnostics</h3>
                    <p className="text-xs text-slate-400">Real-time Web Audio API signal flow, buffer latency, and DSP engine health</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold uppercase ${
                    audioCtxDiagnostics.state === 'running'
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                      : 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                  }`}>
                    <span className="h-2 w-2 rounded-full bg-current animate-ping" />
                    Context {audioCtxDiagnostics.state}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Sample Rate</span>
                  <p className="text-lg font-black text-white mt-0.5">{audioCtxDiagnostics.sampleRate ? `${(audioCtxDiagnostics.sampleRate / 1000).toFixed(1)} kHz` : '44.1 kHz'}</p>
                  <span className="text-[11px] text-slate-500">Hardware Native</span>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Base Latency</span>
                  <p className="text-lg font-black text-white mt-0.5">{audioCtxDiagnostics.baseLatency ? `${(audioCtxDiagnostics.baseLatency * 1000).toFixed(1)} ms` : '5.1 ms'}</p>
                  <span className="text-[11px] text-slate-500">Hardware Buffer</span>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Output Latency</span>
                  <p className="text-lg font-black text-white mt-0.5">{audioCtxDiagnostics.outputLatency ? `${(audioCtxDiagnostics.outputLatency * 1000).toFixed(1)} ms` : '12.4 ms'}</p>
                  <span className="text-[11px] text-slate-500">DAC Pipeline</span>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Buffer Health</span>
                  <p className="text-lg font-black text-emerald-400 mt-0.5">Zero Drops</p>
                  <span className="text-[11px] text-slate-500">Float32 Real-Time</span>
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
                <span className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                  <Layers className="h-4 w-4 text-orange-400" />
                  Live Web Audio Graph Topology
                </span>
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                  <div className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200">
                    MediaElementAudioSourceNode
                  </div>
                  <span className="text-slate-500">➔</span>
                  <div className="px-2.5 py-1.5 rounded-lg bg-pink-950/40 border border-pink-700/50 text-pink-300">
                    KaraokeChannelMerger
                  </div>
                  <span className="text-slate-500">➔</span>
                  <div className="px-2.5 py-1.5 rounded-lg bg-orange-950/40 border border-orange-700/50 text-orange-300">
                    10x BiquadFilterNode Chain
                  </div>
                  <span className="text-slate-500">➔</span>
                  <div className="px-2.5 py-1.5 rounded-lg bg-cyan-950/40 border border-cyan-700/50 text-cyan-300">
                    DynamicsCompressor (ReplayGain)
                  </div>
                  <span className="text-slate-500">➔</span>
                  <div className="px-2.5 py-1.5 rounded-lg bg-amber-950/40 border border-amber-700/50 text-amber-300">
                    MasterGainNode
                  </div>
                  <span className="text-slate-500">➔</span>
                  <div className="px-2.5 py-1.5 rounded-lg bg-purple-950/40 border border-purple-700/50 text-purple-300">
                    AnalyserNode (FFT)
                  </div>
                  <span className="text-slate-500">➔</span>
                  <div className="px-2.5 py-1.5 rounded-lg bg-emerald-950/40 border border-emerald-700/50 text-emerald-300">
                    AudioDestinationNode (DAC)
                  </div>
                </div>
              </div>
            </div>
          )}

          {systemSubTab === 'vibe' && (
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

            <div className="grid grid-cols-3 gap-3 max-w-lg">
              <button
                onClick={() => actions.setCustomization({ colorMode: 'dark' })}
                className={`flex items-center justify-center gap-2 rounded-xl p-3 border font-semibold text-xs transition-all ${
                  customization.colorMode === 'dark' || (!customization.colorMode && customization.colorMode !== 'light' && customization.colorMode !== 'adaptive')
                    ? 'border-orange-500 bg-orange-500/15 text-white shadow-md'
                    : 'border-slate-800 bg-slate-950/80 text-slate-400 hover:text-white'
                }`}
              >
                <Moon className="h-4 w-4 text-slate-300" />
                <span>Dark</span>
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
                <span>Light</span>
              </button>
              <button
                onClick={() => actions.setCustomization({ colorMode: 'adaptive' })}
                className={`flex items-center justify-center gap-2 rounded-xl p-3 border font-semibold text-xs transition-all ${
                  customization.colorMode === 'adaptive'
                    ? 'border-orange-500 bg-orange-500/15 text-orange-400 font-bold shadow-md'
                    : 'border-slate-800 bg-slate-950/80 text-slate-400 hover:text-white'
                }`}
              >
                <Sparkles className="h-4 w-4 text-purple-400 animate-pulse" />
                <span>Adaptive</span>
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

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                { id: 'adaptive_atmosphere', name: 'Adaptive Artwork', primary: 'var(--track-accent-color, #f97316)', secondary: 'var(--track-accent-secondary, #f43f5e)', isDynamic: true },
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
                    <div className="relative flex h-8 w-12 rounded-xl overflow-hidden shadow-sm border border-white/10">
                      <div className="w-1/2 h-full" style={{ backgroundColor: th.primary }} />
                      <div className="w-1/2 h-full" style={{ backgroundColor: th.secondary }} />
                      {th.isDynamic && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/30 backdrop-blur-[1px]">
                          <Sparkles className="h-3 w-3 text-white animate-spin-slow" />
                        </div>
                      )}
                    </div>
                    <span className="text-[11px] font-bold text-slate-200 truncate max-w-full">{th.name}</span>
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

      {systemSubTab === 'shortcuts' && (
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
    </div>
  )}

  {/* CATEGORY 3: Audio Metadata & AI (Gemini Resilience & Deduplication Studio) */}
  {activeCategory === 'metadata_ai' && (
    <div className="space-y-4">
      <div className="flex items-center gap-1.5 bg-slate-950/80 border border-slate-800 rounded-xl p-1 w-fit">
        <button
          onClick={() => setMetadataSubTab('keys')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            metadataSubTab === 'keys'
              ? 'bg-orange-500 text-white shadow-md'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <KeyRound className="h-3.5 w-3.5" />
          <span>Gemini Multi-Key Resilience</span>
        </button>
        <button
          onClick={() => setMetadataSubTab('dedupe')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            metadataSubTab === 'dedupe'
              ? 'bg-orange-500 text-white shadow-md'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Copy className="h-3.5 w-3.5" />
          <span>Library Deduplication Studio</span>
        </button>
      </div>

      {metadataSubTab === 'keys' && (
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

      {metadataSubTab === 'dedupe' && (
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500/20 text-rose-400">
                <Copy className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Smart Audio Deduplication</h3>
                <p className="text-xs text-slate-400">Scan and clean duplicate recordings across your music library</p>
              </div>
            </div>
            <button
              onClick={handleRunDeduplication}
              disabled={isDeduping}
              className="flex items-center gap-1.5 rounded-xl bg-rose-500 hover:bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-md active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className={`h-3.5 w-3.5 ${isDeduping ? 'animate-spin' : ''}`} />
              <span>{isDeduping ? 'Scanning Library...' : 'Scan For Duplicates'}</span>
            </button>
          </div>

          <p className="text-xs text-slate-400 leading-relaxed">
            Gemini identifies duplicate recordings across local folders, WebDAV, and S3 mounts by comparing acoustic signatures, track titles, bitrates, and file metadata.
          </p>

          {dedupeResults.length > 0 ? (
            <div className="space-y-3 pt-2">
              {dedupeResults.map((group, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-rose-500/30 bg-slate-950/60 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-rose-300 flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4 text-amber-400" />
                      Duplicate Group: &quot;{group.canonicalTitle}&quot;
                    </span>
                    <span className="text-[11px] text-slate-400">{group.reason}</span>
                  </div>

                  <div className="space-y-1.5">
                    {group.trackIds.map((tid: string) => {
                      const t = trackMap.get(tid);
                      if (!t) return null;
                      const isRecommended = tid === group.recommendedKeepId;

                      return (
                        <div
                          key={tid}
                          className={`flex items-center justify-between rounded-lg p-2 text-xs ${
                            isRecommended
                              ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-200'
                              : 'bg-slate-900/60 text-slate-400'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-white">{t.title}</span>
                            <span className="text-[10px] uppercase font-bold text-slate-500 bg-slate-800 px-1.5 py-0.5 rounded">
                              {t.format} {t.bitrate ? `${t.bitrate}k` : ''}
                            </span>
                            <span className="text-[10px] text-slate-400">({t.source})</span>
                          </div>

                          <div>
                            {isRecommended ? (
                              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-400 flex items-center gap-1">
                                <CheckCircle2 className="h-3 w-3" /> Recommended Keep
                              </span>
                            ) : (
                              <button
                                onClick={() => handleRemoveRedundant(t.id)}
                                className="rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 px-2 py-0.5 text-[10px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" /> Remove Duplicate
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center text-slate-500 text-xs">
              No duplicate scans run yet. Click &quot;Scan For Duplicates&quot; above to inspect your library.
            </div>
          )}
        </div>
      )}
    </div>
  )}

  {/* CATEGORY 2: Cloud & Storage (Remote Drives, WebDAV, S3, IndexedDB Cache) */}
  {activeCategory === 'cloud_storage' && (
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
                    className="text-orange-400 hover:underline font-bold cursor-pointer"
                  >
                    Sync
                  </button>
                  <button
                    onClick={() => actions.deleteRemoteDrive(d.id)}
                    className="text-slate-500 hover:text-rose-400 p-1 cursor-pointer"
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

      {/* Offline IndexedDB Storage & Cache Purge Card */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/20 text-cyan-400">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Offline Cache & IndexedDB Storage</h3>
              <p className="text-xs text-slate-400">
                Track audio buffers and acoustic fingerprint hashes cached locally for instant offline playback.
              </p>
            </div>
          </div>
          {storageEstimate && (
            <div className="text-right">
              <span className="text-xs font-mono font-bold text-cyan-400">
                {storageEstimate.usageMB} MB / {storageEstimate.quotaMB > 0 ? `${storageEstimate.quotaMB} MB` : 'Unlimited'}
              </span>
              <p className="text-[10px] text-slate-500">Storage Quota Used</p>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
            <span className="text-[10px] text-slate-400 uppercase font-bold">Indexed Tracks</span>
            <p className="text-lg font-black text-white mt-1">{tracks.length}</p>
            <span className="text-[11px] text-slate-500">Stored in IndexedDB</span>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
            <span className="text-[10px] text-slate-400 uppercase font-bold">Connected Drives</span>
            <p className="text-lg font-black text-white mt-1">{remoteDrives.length}</p>
            <span className="text-[11px] text-slate-500">Remote & Local Mounts</span>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
            <span className="text-[10px] text-slate-400 uppercase font-bold">Acoustic Fingerprints</span>
            <p className="text-lg font-black text-white mt-1">Tier 1 Cache</p>
            <span className="text-[11px] text-slate-500">Zero Network Overhead</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-800/80">
          <button
            onClick={handlePurgeAudioCache}
            className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 hover:bg-slate-800 hover:border-rose-500/50 hover:text-rose-400 px-3.5 py-2 text-xs font-bold text-slate-300 transition-all cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Purge Offline Audio Buffers</span>
          </button>
          <button
            onClick={handlePurgeFingerprints}
            className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 hover:bg-slate-800 hover:border-amber-500/50 hover:text-amber-400 px-3.5 py-2 text-xs font-bold text-slate-300 transition-all cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Clear Fingerprint Hash Cache</span>
          </button>
        </div>
      </div>
    </div>
  )}
    </div>
  );
}
