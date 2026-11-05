'use client';

import React, { useState } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { audioStorage } from '@/lib/storage/indexedDb';
import { coverLruManager } from '@/lib/audio/covers';
import { notify } from '@/lib/toast';
import { Button, IconButton, Dialog } from '@/components/ui';
import { DuplicateManagerSection } from './DuplicateManagerSection';
import { BackupRestoreSection } from './BackupRestoreSection';
import {
  HardDrive,
  Trash2,
  RefreshCw,
  Copy,
  Sparkles,
  Download,
  Upload,
  Database,
  CheckCircle2,
} from 'lucide-react';

interface LocalDataTabProps {
  storageEstimate: { usageMB: number; quotaMB: number } | null;
  onRefreshStorage: () => void;
}

export function LocalDataTab({ storageEstimate, onRefreshStorage }: LocalDataTabProps) {
  const [
    { tracks, playlists },
    actions,
  ] = usePlayerStore((s) => ({
    tracks: s.tracks,
    playlists: s.playlists,
  }));

  const [isPurgingAudio, setIsPurgingAudio] = useState(false);
  const [isPurgingCovers, setIsPurgingCovers] = useState(false);
  const [isReindexing, setIsReindexing] = useState(false);
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);

  const usageMB = storageEstimate?.usageMB ?? 0;
  const quotaMB = storageEstimate?.quotaMB ?? 1024;
  const usedPercent = Math.min(100, Math.max(1, Math.round((usageMB / Math.max(1, quotaMB)) * 100)));

  const handleClearAudioCache = async () => {
    setIsPurgingAudio(true);
    try {
      await audioStorage.clearAudioCache();
      onRefreshStorage();
      notify.success('Audio Cache Cleared', 'Offline cached audio streams have been purged.');
    } catch (err: any) {
      notify.error('Clear Failed', err.message || 'Could not clear audio cache');
    } finally {
      setIsPurgingAudio(false);
    }
  };

  const handleClearCoverCache = async () => {
    setIsPurgingCovers(true);
    try {
      const result = await audioStorage.clearCovers();
      coverLruManager.revokeKeys(result.coverKeys);
      onRefreshStorage();
      notify.success('Unused Thumbnails Cleared', `Removed ${result.removed} cached images. Artwork used by your library was preserved.`);
    } catch (err: any) {
      notify.error('Clear Failed', err.message || 'Could not clear cover cache');
    } finally {
      setIsPurgingCovers(false);
    }
  };

  const handleReindexLibrary = async () => {
    setIsReindexing(true);
    try {
      await actions.reloadAppStateFromStorage();
      notify.success('Library Re-indexed', `${tracks.length} tracks and ${playlists.length} playlists synced.`);
    } catch (err: any) {
      notify.error('Re-index Failed', err.message || 'Could not re-index library');
    } finally {
      setIsReindexing(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* 1. Storage Usage Meter */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400">
              <HardDrive className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Browser Storage & Cache Quota</h3>
              <p className="text-xs text-slate-400">IndexedDB local vault allocation on this device</p>
            </div>
          </div>

          <Button
            variant="ghost"
            size="xs"
            onClick={onRefreshStorage}
            leftIcon={<RefreshCw className="h-3.5 w-3.5 text-slate-400" />}
            className="text-xs"
          >
            Refresh Meter
          </Button>
        </div>

        {/* Meter Bar */}
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300 font-semibold">
              <span className="text-white font-bold">{usageMB} MB</span> used of {quotaMB > 1024 ? `${(quotaMB / 1024).toFixed(1)} GB` : `${quotaMB} MB`} quota
            </span>
            <span className="text-orange-400 font-mono font-bold">{usedPercent}%</span>
          </div>

          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-950 border border-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-orange-500 to-amber-400 transition-all duration-300"
              style={{ width: `${usedPercent}%` }}
            />
          </div>
        </div>

        {/* Statistics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
          <div className="rounded-xl bg-slate-950/70 p-3 border border-slate-800/80">
            <span className="text-2xs uppercase tracking-wider text-slate-500 font-bold block">Library Songs</span>
            <span className="text-base font-bold text-white font-mono">{tracks.length}</span>
          </div>
          <div className="rounded-xl bg-slate-950/70 p-3 border border-slate-800/80">
            <span className="text-2xs uppercase tracking-wider text-slate-500 font-bold block">Playlists</span>
            <span className="text-base font-bold text-white font-mono">{playlists.length}</span>
          </div>
          <div className="rounded-xl bg-slate-950/70 p-3 border border-slate-800/80 col-span-2 sm:col-span-1">
            <span className="text-2xs uppercase tracking-wider text-slate-500 font-bold block">Storage Health</span>
            <span className="text-xs font-bold text-emerald-400 flex items-center gap-1 mt-0.5">
              <CheckCircle2 className="h-3.5 w-3.5" /> High Performance
            </span>
          </div>
        </div>
      </div>

      {/* 2. Cache Maintenance & Cleanup */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
            <Database className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Cache & Catalog Maintenance</h3>
            <p className="text-xs text-slate-400">Free up disk space without removing songs from your library</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="rounded-xl bg-slate-950/70 p-4 border border-slate-800/80 flex flex-col justify-between space-y-3">
            <div>
              <h4 className="text-xs font-bold text-white">Clear Cached Audio Streams</h4>
              <p className="text-2xs text-slate-400 mt-1 leading-relaxed">
                Purges temporarily cached audio files from browser memory to reclaim local storage space.
              </p>
            </div>
            <Button
              variant="soft"
              size="sm"
              loading={isPurgingAudio}
              onClick={handleClearAudioCache}
              leftIcon={<Trash2 className="h-3.5 w-3.5 text-rose-400" />}
              className="w-full justify-center"
            >
              Clear Audio Cache
            </Button>
          </div>

          <div className="rounded-xl bg-slate-950/70 p-4 border border-slate-800/80 flex flex-col justify-between space-y-3">
            <div>
              <h4 className="text-xs font-bold text-white">Clear Unused Album Art Thumbnails</h4>
              <p className="text-2xs text-slate-400 mt-1 leading-relaxed">
                Removes unused cached thumbnails while preserving artwork referenced by your library.
              </p>
            </div>
            <Button
              variant="soft"
              size="sm"
              loading={isPurgingCovers}
              onClick={handleClearCoverCache}
              leftIcon={<RefreshCw className="h-3.5 w-3.5 text-amber-400" />}
              className="w-full justify-center"
            >
              Clear Unused Thumbnails
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-800/60">
          <div>
            <span className="text-xs font-semibold text-slate-200 block">Re-index Catalog & Metadata</span>
            <span className="text-2xs text-slate-400">Resynchronizes internal search indexes, artists, and genre maps</span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            loading={isReindexing}
            onClick={handleReindexLibrary}
            leftIcon={<RefreshCw className="h-3.5 w-3.5 text-cyan-400" />}
          >
            Re-index Library
          </Button>
        </div>
      </div>

      {/* 3. Library Backup & Restore */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <BackupRestoreSection />
      </div>

      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-white">Duplicate Manager</h3>
          <p className="text-xs text-slate-400">Review library matches or scan a desktop music folder for identical files.</p>
        </div>
        <Button variant="soft" size="sm" onClick={() => setShowDuplicateModal(true)} leftIcon={<Copy className="h-4 w-4" />}>
          Find duplicates
        </Button>
      </div>

      {/* Duplicate Manager Modal */}
      {showDuplicateModal && (
        <Dialog
          isOpen={showDuplicateModal}
          onClose={() => setShowDuplicateModal(false)}
          title="Library Duplicate Manager"
          description="Identify and clean up duplicate songs across your library"
          size="lg"
        >
          <div className="space-y-4 pt-2">
            <DuplicateManagerSection
              tracks={tracks}
              playlists={playlists}
              onRefreshStorage={onRefreshStorage}
              updateStoreState={actions.updateState}
            />
          </div>
        </Dialog>
      )}
    </div>
  );
}
