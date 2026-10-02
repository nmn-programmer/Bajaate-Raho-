'use client';

import React, { useState } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { audioStorage } from '@/lib/storage/indexedDb';
import { computeDeterministicDuplicates } from '@/lib/audio/dedup';
import { notify } from '@/lib/toast';
import {
  HardDrive,
  Database,
  Trash2,
  RefreshCw,
  Copy,
  HelpCircle,
  Sparkles,
  Music2,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  ShieldCheck,
  ShieldAlert,
  Flame,
  X,
  ListMusic,
  KeyRound,
  Palette,
  Loader2,
  Check,
} from 'lucide-react';

interface DataStorageSectionProps {
  storageEstimate: { usageMB: number; quotaMB: number } | null;
  onRefreshStorage: () => void;
}

export function DataStorageSection({ storageEstimate, onRefreshStorage }: DataStorageSectionProps) {
  const [
    { tracks, remoteDrives, playlists, apiKeyConfig },
    actions,
  ] = usePlayerStore((s) => ({
    tracks: s.tracks,
    remoteDrives: s.remoteDrives,
    playlists: s.playlists,
    apiKeyConfig: s.apiKeyConfig,
  }));

  const [subTab, setSubTab] = useState<'storage' | 'dedupe' | 'shortcuts'>('storage');
  const [isPurging, setIsPurging] = useState(false);

  // Factory Reset Dialog state
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [resetConfirmationText, setResetConfirmationText] = useState('');
  const [isResetting, setIsResetting] = useState(false);
  const [resetStepMessage, setResetStepMessage] = useState('');
  const [resetProgressPercent, setResetProgressPercent] = useState(0);

  // Deduplication state
  const duplicateGroups = React.useMemo(() => {
    return computeDeterministicDuplicates(tracks);
  }, [tracks]);

  const handlePurgeAudioCache = async () => {
    setIsPurging(true);
    try {
      await audioStorage.clearAudioCache();
      onRefreshStorage();
      notify.success('Cache Cleared', 'Offline track audio buffers have been purged.');
    } catch (err: any) {
      notify.error('Purge Failed', err.message || 'Could not clear audio cache.');
    } finally {
      setIsPurging(false);
    }
  };

  const handlePurgeFingerprints = async () => {
    setIsPurging(true);
    try {
      await audioStorage.clearFingerprintCache();
      onRefreshStorage();
      notify.success('Fingerprints Cleared', 'Acoustic fingerprint hash cache has been reset.');
    } catch (err: any) {
      notify.error('Reset Failed', err.message || 'Could not clear fingerprints.');
    } finally {
      setIsPurging(false);
    }
  };

  const handleExecuteFactoryReset = async () => {
    if (resetConfirmationText.trim().toUpperCase() !== 'RESET') {
      notify.error('Confirmation Required', 'Please type RESET to confirm factory data wipe.');
      return;
    }

    setIsResetting(true);
    setResetProgressPercent(5);
    setResetStepMessage('Initiating total factory data reset...');

    try {
      await actions.factoryResetAllSiteData((step, percent) => {
        setResetStepMessage(step);
        setResetProgressPercent(percent);
      });

      onRefreshStorage();

      // Short delay for visual completion
      setTimeout(() => {
        setIsResetting(false);
        setIsResetModalOpen(false);
        setResetConfirmationText('');
      }, 1000);
    } catch (err: any) {
      setIsResetting(false);
      notify.error('Reset Incomplete', err?.message || 'Failed to complete reset.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Subtab Toggle */}
      <div className="flex items-center gap-1.5 bg-slate-950/80 border border-slate-800 rounded-xl p-1 w-fit">
        <button
          type="button"
          onClick={() => setSubTab('storage')}
          aria-pressed={subTab === 'storage'}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            subTab === 'storage'
              ? 'bg-orange-500 text-white shadow-md'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Database className="h-3.5 w-3.5" />
          <span>Storage & Offline Vault</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('dedupe')}
          aria-pressed={subTab === 'dedupe'}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            subTab === 'dedupe'
              ? 'bg-orange-500 text-white shadow-md'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Copy className="h-3.5 w-3.5" />
          <span>Library Deduplication ({duplicateGroups.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('shortcuts')}
          aria-pressed={subTab === 'shortcuts'}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            subTab === 'shortcuts'
              ? 'bg-orange-500 text-white shadow-md'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <HelpCircle className="h-3.5 w-3.5" />
          <span>Shortcuts Reference</span>
        </button>
      </div>

      {/* SUBTAB 1: Storage & Offline Cache */}
      {subTab === 'storage' && (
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
                <p className="text-2xs text-slate-500">Storage Quota Used</p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
              <span className="text-2xs text-slate-400 uppercase font-bold">Indexed Tracks</span>
              <p className="text-lg font-black text-white mt-1">{tracks.length}</p>
              <span className="text-[11px] text-slate-500">Stored in IndexedDB</span>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
              <span className="text-2xs text-slate-400 uppercase font-bold">Connected Drives</span>
              <p className="text-lg font-black text-white mt-1">{remoteDrives.length}</p>
              <span className="text-[11px] text-slate-500">Remote & Local Mounts</span>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
              <span className="text-2xs text-slate-400 uppercase font-bold">Acoustic Fingerprints</span>
              <p className="text-lg font-black text-white mt-1">Tier 1 Cache</p>
              <span className="text-[11px] text-slate-500">Zero Network Overhead</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-800/80">
            <button
              type="button"
              onClick={handlePurgeAudioCache}
              disabled={isPurging}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 hover:bg-slate-800 hover:border-rose-500/50 hover:text-rose-400 px-3.5 py-2 text-xs font-bold text-slate-300 transition-all cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Purge Offline Audio Buffers</span>
            </button>
            <button
              type="button"
              onClick={handlePurgeFingerprints}
              disabled={isPurging}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 hover:bg-slate-800 hover:border-amber-500/50 hover:text-amber-400 px-3.5 py-2 text-xs font-bold text-slate-300 transition-all cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Clear Fingerprint Hash Cache</span>
            </button>
          </div>

          {/* DANGER ZONE: Total Factory Data Wipe & Site Reset */}
          <div className="mt-4 rounded-2xl border border-rose-500/30 bg-rose-950/20 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/20 text-rose-400 border border-rose-500/30">
                  <Flame className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-white">Danger Zone: Factory Reset & Site Data Wipe</h3>
                    <span className="rounded bg-rose-500/20 px-2 py-0.5 text-2xs font-bold text-rose-300 border border-rose-500/40">
                      CLEAN INSTALL
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Completely erase all saved browser data (IndexedDB, offline audio, custom playlists, API keys, equalizer settings, themes) to restore the site to a fresh, brand-new installation state.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setResetConfirmationText('');
                  setIsResetModalOpen(true);
                }}
                className="shrink-0 flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold px-4 py-2.5 text-xs shadow-lg shadow-rose-950/60 transition-all active:scale-95 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Erase All Site Data & Reset App</span>
              </button>
            </div>

            <div className="flex items-center gap-2 text-[11px] text-emerald-400 bg-emerald-950/30 border border-emerald-500/20 rounded-xl px-3 py-2">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span><strong>Safe Operation:</strong> Only website data stored inside this browser is wiped. Your device’s hard drive, downloaded audio files, and system folders are never modified or deleted.</span>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 2: Smart Deduplication Studio */}
      {subTab === 'dedupe' && (
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400">
                <Copy className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Smart Audio Deduplication Studio</h3>
                <p className="text-xs text-slate-400">
                  Scan and resolve redundant files by exact audio content hash and metadata fingerprints.
                </p>
              </div>
            </div>
            <span className="rounded-full bg-orange-500/20 px-3 py-1 text-xs font-mono font-bold text-orange-400">
              {duplicateGroups.length} Duplicate Groups
            </span>
          </div>

          {duplicateGroups.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-6 text-center space-y-2">
              <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-400" />
              <h4 className="text-sm font-bold text-white">Your Library is Clean!</h4>
              <p className="text-xs text-slate-400">
                No duplicate tracks detected based on deterministic audio hashes and duration metadata.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {duplicateGroups.map((group, gIdx) => {
                const groupTracks = group.trackIds
                  .map((id) => tracks.find((t) => t.id === id))
                  .filter((t): t is NonNullable<typeof t> => Boolean(t));

                return (
                  <div key={gIdx} className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                      <span className="text-xs font-bold text-orange-400">Group #{gIdx + 1}: {group.groupName || group.canonicalTitle}</span>
                      <span className="text-[11px] text-slate-400">{groupTracks.length} matching files</span>
                    </div>

                    <div className="space-y-2">
                      {groupTracks.map((t) => {
                        const isRecommended = t.id === group.recommendedKeepId;
                        return (
                          <div
                            key={t.id}
                            className={`flex items-center justify-between p-2.5 rounded-lg border text-xs transition-all ${
                              isRecommended
                                ? 'border-emerald-500/40 bg-emerald-950/20 text-white'
                                : 'border-slate-800 bg-slate-900/60 text-slate-300'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Music2 className="h-4 w-4 shrink-0 text-slate-400" />
                              <div className="min-w-0">
                                <p className="font-bold truncate">{t.title}</p>
                                <p className="text-2xs text-slate-400 truncate">{t.artist} • {t.album || 'Unknown Album'}</p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0 ml-2">
                              {isRecommended && (
                                <span className="rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 text-2xs font-bold">
                                  Recommended Keep
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  actions.deleteTrack(t.id);
                                  notify.success('Track Removed', `Removed ${t.title} from library.`);
                                }}
                                className="text-slate-400 hover:text-rose-400 p-1 cursor-pointer"
                                title="Delete this file"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 3: Keyboard Shortcuts Reference */}
      {subTab === 'shortcuts' && (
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
                  { keys: ['?'], desc: 'Open keyboard shortcuts cheat-sheet' },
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
                  {group.items.map((item) => (
                    <div key={`${group.category}-${item.desc}`} className="flex items-center justify-between p-3 text-xs">
                      <span className="text-slate-300 font-medium">{item.desc}</span>
                      <div className="flex items-center gap-1 shrink-0 ml-2">
                        {item.keys.map((k) => (
                          <kbd
                            key={`${item.desc}-${k}`}
                            className="rounded bg-slate-800 border border-slate-700 px-2 py-1 font-mono text-2xs font-bold text-orange-200"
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

      {/* FACTORY RESET CONFIRMATION & PROGRESS MODAL */}
      {isResetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <div className="relative w-full max-w-lg rounded-3xl border border-rose-500/40 bg-slate-950 p-6 sm:p-7 shadow-2xl space-y-5 text-white">
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-400 border border-rose-500/30 shrink-0">
                  <ShieldAlert className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-white">Total Site Data Wipe & Reset</h3>
                  <p className="text-xs text-rose-300/90 font-medium">Restore app to brand-new out-of-the-box state</p>
                </div>
              </div>
              {!isResetting && (
                <button
                  type="button"
                  onClick={() => setIsResetModalOpen(false)}
                  className="rounded-xl p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                >
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>

            {/* Safety Reassurance Notice */}
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-3.5 flex items-start gap-2.5 text-xs text-emerald-300">
              <ShieldCheck className="h-5 w-5 shrink-0 mt-0.5 text-emerald-400" />
              <div>
                <span className="font-bold text-emerald-200">Zero Device Files Touched:</span>
                <p className="text-[11px] text-emerald-400/90 mt-0.5 leading-relaxed">
                  This operation strictly purges web browser data (IndexedDB, offline buffers, and browser storage). No music or files on your computer/phone filesystem will ever be modified or removed.
                </p>
              </div>
            </div>

            {/* What will be wiped list */}
            <div className="space-y-2">
              <span className="text-[11px] uppercase tracking-wider font-bold text-slate-400">What will be permanently cleared from browser:</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div className="flex items-center gap-2 rounded-xl bg-slate-900/80 border border-slate-800 p-2.5 text-slate-300">
                  <Database className="h-4 w-4 text-rose-400 shrink-0" />
                  <span>IndexedDB & Offline Vault</span>
                </div>
                <div className="flex items-center gap-2 rounded-xl bg-slate-900/80 border border-slate-800 p-2.5 text-slate-300">
                  <ListMusic className="h-4 w-4 text-rose-400 shrink-0" />
                  <span>Custom Playlists & Favorites</span>
                </div>
                <div className="flex items-center gap-2 rounded-xl bg-slate-900/80 border border-slate-800 p-2.5 text-slate-300">
                  <KeyRound className="h-4 w-4 text-rose-400 shrink-0" />
                  <span>Saved API Keys & Remote Mounts</span>
                </div>
                <div className="flex items-center gap-2 rounded-xl bg-slate-900/80 border border-slate-800 p-2.5 text-slate-300">
                  <Palette className="h-4 w-4 text-rose-400 shrink-0" />
                  <span>Custom EQ, Themes & Settings</span>
                </div>
              </div>
            </div>

            {/* Reset progress state or confirmation input */}
            {isResetting ? (
              <div className="rounded-2xl border border-orange-500/40 bg-orange-950/20 p-4 space-y-3">
                <div className="flex items-center justify-between text-xs font-bold text-orange-300">
                  <span className="flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin text-orange-400" />
                    <span>{resetStepMessage}</span>
                  </span>
                  <span className="tabular-nums font-mono">{resetProgressPercent}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-orange-500 to-rose-500 transition-all duration-300 rounded-full"
                    style={{ width: `${resetProgressPercent}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-3 pt-1 border-t border-slate-800/80">
                <label className="block text-xs font-medium text-slate-300">
                  To confirm this complete wipe, type <strong className="text-rose-400 font-mono">RESET</strong> below:
                </label>
                <input
                  type="text"
                  value={resetConfirmationText}
                  onChange={(e) => setResetConfirmationText(e.target.value)}
                  placeholder="Type RESET"
                  className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2.5 text-sm font-mono font-bold text-white placeholder-slate-600 focus:border-rose-500 focus:outline-none uppercase"
                />

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsResetModalOpen(false)}
                    className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={resetConfirmationText.trim().toUpperCase() !== 'RESET'}
                    onClick={handleExecuteFactoryReset}
                    className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all ${
                      resetConfirmationText.trim().toUpperCase() === 'RESET'
                        ? 'bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-950/60 cursor-pointer active:scale-95'
                        : 'bg-slate-800 text-slate-500 border border-slate-800 cursor-not-allowed'
                    }`}
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>Confirm Factory Reset</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
