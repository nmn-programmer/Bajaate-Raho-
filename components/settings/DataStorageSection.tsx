'use client';

/*
 * Render the Data Storage Section interface in the settings area.
 * Show this component’s content and handle its user actions.
 * Used by its parent screen; imports `lib/store/playerStore.ts`, `lib/storage/indexedDb.ts`.
 */

import React, { useState } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { audioStorage } from '@/lib/storage/indexedDb';
import { computeDeterministicDuplicates } from '@/lib/audio/dedup';
import { DuplicateManagerSection } from './DuplicateManagerSection';
import { notify } from '@/lib/toast';
import { Spinner, Field, Input, Button, IconButton, SegmentedControl, Dialog } from '@/components/ui';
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
  Check,
  Archive,
} from 'lucide-react';
import { BackupRestoreSection } from './BackupRestoreSection';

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

  const [subTab, setSubTab] = useState<'storage' | 'backup' | 'dedupe' | 'shortcuts'>('storage');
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
      <SegmentedControl
        aria-label="Data & Storage Subtabs"
        value={subTab}
        onChange={(val) => setSubTab(val as any)}
        options={[
          { value: 'storage', label: 'Storage & Cache', icon: <Database className="h-3.5 w-3.5" /> },
          { value: 'backup', label: 'Backup & Restore (ZIP)', icon: <Archive className="h-3.5 w-3.5" /> },
          { value: 'dedupe', label: `Deduplication (${duplicateGroups.length})`, icon: <Copy className="h-3.5 w-3.5" /> },
          { value: 'shortcuts', label: 'Shortcuts Reference', icon: <HelpCircle className="h-3.5 w-3.5" /> },
        ]}
      />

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
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handlePurgeAudioCache}
              disabled={isPurging}
              isLoading={isPurging}
              leftIcon={<Trash2 className="h-3.5 w-3.5" />}
            >
              <span>Purge Offline Audio Buffers</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handlePurgeFingerprints}
              disabled={isPurging}
              isLoading={isPurging}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              <span>Clear Fingerprint Hash Cache</span>
            </Button>
          </div>

          {/* Quick Backup Callout Card */}
          <div className="rounded-2xl border border-orange-500/30 bg-orange-950/20 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400 border border-orange-500/30">
                <Archive className="h-5 w-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  Backup & Portability Suite
                  <span className="rounded bg-orange-500/20 px-2 py-0.2 text-2xs font-bold text-orange-300 border border-orange-500/40">
                    ZIP ARCHIVE
                  </span>
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  Export all imported songs, playlists (.m3u8), and configurations to your device, or restore a previous snapshot with Smart Union / Clean Overwrite.
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="accent"
              size="sm"
              onClick={() => setSubTab('backup')}
              leftIcon={<Archive className="h-3.5 w-3.5" />}
              className="shrink-0"
            >
              <span>Open Backup & Restore</span>
            </Button>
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
              <Button
                type="button"
                variant="dangerSolid"
                size="md"
                onClick={() => {
                  setResetConfirmationText('');
                  setIsResetModalOpen(true);
                }}
                leftIcon={<RotateCcw className="h-4 w-4" />}
              >
                <span>Erase All Site Data & Reset App</span>
              </Button>
            </div>

            <div className="flex items-center gap-2 text-[11px] text-emerald-400 bg-emerald-950/30 border border-emerald-500/20 rounded-xl px-3 py-2">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span><strong>Safe Operation:</strong> Only website data stored inside this browser is wiped. Your device’s hard drive, downloaded audio files, and system folders are never modified or deleted.</span>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 2: Backup & Restore ZIP Suite */}
      {subTab === 'backup' && (
        <BackupRestoreSection onRefreshStorage={onRefreshStorage} />
      )}

      {/* SUBTAB 3: Smart Deduplication Studio */}
      {subTab === 'dedupe' && (
        <DuplicateManagerSection
          tracks={tracks}
          playlists={playlists}
          onRefreshStorage={onRefreshStorage}
          updateStoreState={actions.updateState}
        />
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
      <Dialog
        isOpen={isResetModalOpen}
        onClose={() => {
          if (!isResetting) setIsResetModalOpen(false);
        }}
        title="Total Site Data Wipe & Reset"
        description="Restore app to brand-new out-of-the-box state"
        size="lg"
      >
        <div className="space-y-4">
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
                  <Spinner size="md" className="text-orange-400" />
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
              <Field label={<span>To confirm this complete wipe, type <strong className="text-rose-400 font-mono">RESET</strong> below:</span>} htmlFor="factory-reset-confirm">
                <Input
                  id="factory-reset-confirm"
                  type="text"
                  value={resetConfirmationText}
                  onChange={(e) => setResetConfirmationText(e.target.value)}
                  placeholder="Type RESET"
                  className="font-mono font-bold uppercase focus:border-rose-500"
                />
              </Field>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setIsResetModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="dangerSolid"
                  size="sm"
                  disabled={resetConfirmationText.trim().toUpperCase() !== 'RESET'}
                  onClick={handleExecuteFactoryReset}
                  leftIcon={<Trash2 className="h-4 w-4" />}
                >
                  <span>Confirm Factory Reset</span>
                </Button>
              </div>
            </div>
          )}
        </div>
      </Dialog>
    </div>
  );
}
