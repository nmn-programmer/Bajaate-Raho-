'use client';

/*
 * Render the Duplicate Manager Section interface in the settings area.
 * Show this component’s content and handle its user actions.
 * Used by `components/modals/DuplicateManagerModal.tsx`, `components/settings/DataStorageSection.tsx`; imports `types/audio.ts`, `lib/audio/dedup.ts`.
 */

import React, { useState, useMemo, useDeferredValue, useEffect, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Track, Playlist, LocalFolderConfig } from '@/types/audio';
import { DuplicateCluster, computeDeterministicDuplicates } from '@/lib/audio/dedup';
import {
  planCleanup,
  executeCleanup,
  undoCleanup,
  hasActiveUndo,
  getClusterId,
  CleanupPlan,
} from '@/lib/audio/dedupActions';
import { audioStorage } from '@/lib/storage/indexedDb';
import { setVisibleInterval } from '@/lib/utils/visibleInterval';
import { notify } from '@/lib/toast';
import { deviceSyncEngine, ArchivedDuplicateFile } from '@/lib/audio/deviceSyncEngine';
import { desktopBridge, isTauri } from '@/lib/native/desktopBridge';
import { globalState } from '@/lib/store/core';
import { reconcileDuplicateArchive, type NativeDuplicateArchiveResult } from '@/lib/audio/reconcileDuplicateArchive';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Button, Select, Dialog, SearchInput } from '@/components/ui';
import {
  Copy,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Sparkles,
  Check,
  ChevronDown,
  ChevronUp,
  Music2,
  HardDrive,
  Heart,
  ListMusic,
  ShieldCheck,
  Filter,
  ArrowUpDown,
  Info,
  EyeOff,
  FolderDown,
  ExternalLink,
  Undo2,
  Search,
} from 'lucide-react';

interface DuplicateManagerSectionProps {
  tracks?: Track[];
  playlists?: Playlist[];
  onRefreshStorage?: () => void;
  updateStoreState?: (updater: any) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
}

function formatDuration(sec?: number): string {
  if (!sec || isNaN(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function DuplicateManagerSection({
  tracks: propTracks,
  playlists: propPlaylists,
  onRefreshStorage,
  updateStoreState: propUpdateStoreState,
}: DuplicateManagerSectionProps = {}) {
  const [storeState, storeActions] = usePlayerStore((s) => ({
    tracks: s.tracks,
    playlists: s.playlists,
    localFolders: s.localFolders,
    isPlaying: s.isPlaying,
  }));
  const tracks = propTracks ?? storeState.tracks;
  const playlists = propPlaylists ?? storeState.playlists;
  const updateStoreState = propUpdateStoreState ?? storeActions.updateState;
  const deferredTracks = useDeferredValue(tracks);
  const localFolders = storeState.localFolders;
  const [selectedFolderId, setSelectedFolderId] = useState('');
  const [isScanningFiles, setIsScanningFiles] = useState(false);
  const [scanMessages, setScanMessages] = useState<string[]>([]);
  const activeLocalFolder: LocalFolderConfig | null =
    localFolders?.find((folder) => folder.id === selectedFolderId) || localFolders?.[0] || null;

  // View switch: 'clusters' (in-library duplicates) or 'device_archive' (files in /duplicates folder)
  const [mainView, setMainView] = useState<'clusters' | 'device_archive'>('clusters');
  const [archivedDuplicates, setArchivedDuplicates] = useState<ArchivedDuplicateFile[]>([]);
  const [isLoadingArchive, setIsLoadingArchive] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);

  // User keeper overrides: clusterId -> trackId
  const [keepOverrides, setKeepOverrides] = useState<Record<string, string>>({});
  // Ignored cluster IDs for this session / persisted
  const [ignoredClusterIds, setIgnoredClusterIds] = useState<Set<string>>(new Set());

  // Filter & Sort
  const [filterType, setFilterType] = useState<'all' | 'same_duration' | 'different_format'>('all');
  const [sortBy, setSortBy] = useState<'space' | 'copies' | 'name'>('space');
  const [clusterSearchQuery, setClusterSearchQuery] = useState('');

  // Confirmation modal state
  const [confirmModalPlan, setConfirmModalPlan] = useState<CleanupPlan | null>(null);
  const [isDetailsExpanded, setIsDetailsExpanded] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);

  // Undo button pulse state
  const [canUndo, setCanUndo] = useState(false);

  // Load ignored clusters from IndexedDB
  useEffect(() => {
    let isMounted = true;
    audioStorage.getAppConfig<string[]>('dedup_ignored_groups').then((saved) => {
      if (isMounted && Array.isArray(saved)) {
        setIgnoredClusterIds(new Set(saved));
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  // Check undo availability (visibility aware)
  useEffect(() => {
    const dispose = setVisibleInterval(() => {
      setCanUndo(hasActiveUndo());
    }, 1000);
    return dispose;
  }, []);

  // Compute duplicate clusters
  const rawClusters = useMemo(() => {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    const computed = computeDeterministicDuplicates(deferredTracks);
    const t1 = typeof performance !== 'undefined' ? performance.now() : 0;
    if (t1 - t0 > 30) {
      console.log(`[Dedup] Computed ${computed.length} duplicate groups in ${(t1 - t0).toFixed(1)} ms across ${deferredTracks.length} tracks.`);
    }
    return computed;
  }, [deferredTracks]);

  // Fast Maps for lookups
  const trackMap = useMemo(() => {
    const m = new Map<string, Track>();
    for (const t of tracks) {
      if (t && t.id) m.set(t.id, t);
    }
    return m;
  }, [tracks]);

  const playlistCountMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const pl of playlists) {
      for (const id of pl.trackIds) {
        m.set(id, (m.get(id) || 0) + 1);
      }
    }
    return m;
  }, [playlists]);

  // Filtered & Sorted clusters
  const visibleClusters = useMemo(() => {
    let list = rawClusters.filter((c) => !ignoredClusterIds.has(getClusterId(c)));

    const query = clusterSearchQuery.trim().toLocaleLowerCase();
    if (query) {
      list = list.filter((cluster) => {
        const names = cluster.trackIds
          .map((id) => trackMap.get(id))
          .filter(Boolean)
          .flatMap((track) => [track!.title, track!.artist, track!.album, track!.filePath || '']);
        return [cluster.groupName, cluster.canonicalTitle, ...names]
          .some((value) => value?.toLocaleLowerCase().includes(query));
      });
    }

    if (filterType === 'same_duration') {
      list = list.filter((c) => {
        const clusterTracks = c.trackIds.map((id) => trackMap.get(id)).filter(Boolean) as Track[];
        if (clusterTracks.length < 2) return false;
        const firstDur = clusterTracks[0].duration;
        return clusterTracks.every((t) => Math.abs((t.duration || 0) - (firstDur || 0)) <= 2);
      });
    } else if (filterType === 'different_format') {
      list = list.filter((c) => {
        const clusterTracks = c.trackIds.map((id) => trackMap.get(id)).filter(Boolean) as Track[];
        const formats = new Set(clusterTracks.map((t) => (t.format || '').toLowerCase()));
        return formats.size > 1;
      });
    }

    // Sort
    return [...list].sort((a, b) => {
      if (sortBy === 'copies') {
        return b.trackIds.length - a.trackIds.length;
      }
      if (sortBy === 'name') {
        return (a.groupName || a.canonicalTitle).localeCompare(b.groupName || b.canonicalTitle);
      }
      // Default: sort by reclaimable bytes
      const planA = planCleanup([a], keepOverrides, tracks, playlists);
      const planB = planCleanup([b], keepOverrides, tracks, playlists);
      return planB.reclaimBytes - planA.reclaimBytes;
    });
  }, [rawClusters, ignoredClusterIds, filterType, sortBy, keepOverrides, tracks, playlists, trackMap, clusterSearchQuery]);

  // Global Plan for all visible clusters
  const globalPlan = useMemo(() => {
    return planCleanup(visibleClusters, keepOverrides, tracks, playlists);
  }, [visibleClusters, keepOverrides, tracks, playlists]);

  // Ignore cluster handler
  const handleIgnoreCluster = async (cluster: DuplicateCluster) => {
    const cid = getClusterId(cluster);
    const nextSet = new Set(ignoredClusterIds);
    nextSet.add(cid);
    setIgnoredClusterIds(nextSet);
    await audioStorage.setAppConfig('dedup_ignored_groups', Array.from(nextSet));
    notify.info('Group Skipped', `Skipped "${cluster.groupName || cluster.canonicalTitle}" for this session.`);
  };

  const handleResetIgnored = async () => {
    setIgnoredClusterIds(new Set());
    await audioStorage.setAppConfig('dedup_ignored_groups', []);
    notify.success('Filters Reset', 'Restored all previously skipped duplicate groups.');
  };

  // Execute Cleanup
  const handleConfirmExecute = async () => {
    if (!confirmModalPlan || confirmModalPlan.removeIds.length === 0) return;
    setIsExecuting(true);
    try {
      const result = await executeCleanup(confirmModalPlan, tracks, playlists, updateStoreState);
      if (result.success) {
        onRefreshStorage?.();
        setCanUndo(true);
        notify.success(
          'Duplicates Cleaned',
          `Removed ${result.removedCount} duplicate audio copies. You can undo this within 12s.`
        );
      }
    } catch (err: any) {
      notify.error('Cleanup Failed', err?.message || 'Could not delete duplicate tracks.');
    } finally {
      setIsExecuting(false);
      setConfirmModalPlan(null);
    }
  };

  const handleUndo = async () => {
    const restored = await undoCleanup(updateStoreState);
    if (restored) {
      setCanUndo(false);
      onRefreshStorage?.();
    }
  };

  const handleScanIdenticalFiles = async () => {
    if (!activeLocalFolder || isScanningFiles || globalState.isPlaying) return;
    setIsScanningFiles(true);
    setScanMessages([]);
    try {
      const { invoke, convertFileSrc } = await import('@tauri-apps/api/core');
      const result = await invoke<NativeDuplicateArchiveResult>('archive_identical_duplicates', { folderPath: activeLocalFolder.path });
      const reconciled = reconcileDuplicateArchive(globalState, result, {
        rootFolderPath: result.rootPath || activeLocalFolder.path,
        toPlayableUrl: convertFileSrc,
        caseInsensitivePaths: /^[A-Za-z]:[\\/]/.test(result.rootPath || activeLocalFolder.path),
      });
      updateStoreState((state: any) => ({ ...state, ...reconciled.statePatch }));
      try {
        await audioStorage.saveTracks(reconciled.tracksToSave);
        if (reconciled.queueStateToSave) await audioStorage.saveQueueState(reconciled.queueStateToSave);
      } catch (error) {
        setScanMessages([`Files were moved, but library paths could not be saved: ${String(error)}. Rescan the folder before restarting.`]);
        notify.error('Library update failed', 'Some files were moved; see details and rescan the folder.');
        return;
      }
      const details = (result.errors || []).map((item: any) => `${item.filePath || 'File'}: ${item.message || String(item)}`);
      details.push(...reconciled.rejectedMappings.map((item) => `${item.originalPath}: ${item.reason}`));
      if (reconciled.manifestPath) details.unshift(`Archive record: ${reconciled.manifestPath}`);
      setScanMessages(details);
      notify.success('Identical-file scan finished', `${result.archived.length} files moved; ${details.length - (reconciled.manifestPath ? 1 : 0)} issues. Library entries remain linked to the kept files.`);
      onRefreshStorage?.();
    } catch (error) {
      notify.error('Identical-file scan failed', String(error));
    } finally {
      setIsScanningFiles(false);
    }
  };

  const loadDeviceArchives = React.useCallback(async () => {
    if (!activeLocalFolder) return;
    setIsLoadingArchive(true);
    try {
      const folderToArchive = Array.isArray(activeLocalFolder) ? activeLocalFolder[0] : activeLocalFolder;
      const files = await deviceSyncEngine.listArchivedDuplicates(folderToArchive);
      setArchivedDuplicates(files);
    } catch (e) {
      console.warn('Could not list device archives:', e);
    } finally {
      setIsLoadingArchive(false);
    }
  }, [activeLocalFolder]);

  useEffect(() => {
    if (activeLocalFolder) {
      loadDeviceArchives();
    }
  }, [activeLocalFolder, loadDeviceArchives]);

  const handleRestoreDuplicate = async (file: ArchivedDuplicateFile) => {
    if (!activeLocalFolder) return;
    setIsRestoring(true);
    try {
      const folderToRestore = Array.isArray(activeLocalFolder) ? activeLocalFolder[0] : activeLocalFolder;
      const success = await deviceSyncEngine.restoreArchivedDuplicate(file, folderToRestore);
      if (success) {
        notify.success('Restored to Root Library', `${file.name} moved back into root folder.`);
        await loadDeviceArchives();
        desktopBridge.rescanFolder(folderToRestore).then(({ tracks: newTracks }) => {
          updateStoreState((s: any) => ({
            ...s,
            tracks: [...s.tracks.filter((t: any) => t.localFolderId !== folderToRestore.id), ...newTracks],
          }));
        });
      } else {
        notify.error('Restore Failed', 'Could not restore file from duplicates folder.');
      }
    } catch (e: any) {
      notify.error('Restore Error', e?.message || 'Failed to restore file.');
    } finally {
      setIsRestoring(false);
    }
  };

  // Virtualizer setup
  const parentRef = useRef<HTMLDivElement>(null);
  const rowVirtualizer = useVirtualizer({
    count: visibleClusters.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 220,
    overscan: 4,
  });

  return (
    <div className="min-w-0 space-y-4 overflow-x-hidden rounded-2xl border border-slate-800/80 bg-slate-900/40 p-3 sm:space-y-5 sm:p-5">
      {/* Header Info & Actions */}
      <div className="flex min-w-0 flex-col gap-3 border-b border-slate-800/80 pb-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-orange-500/20 text-orange-400 border border-orange-500/30 shrink-0">
            <Copy className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-black text-white">Smart Audio Deduplication Studio</h3>
              <span className="rounded-full bg-orange-500/20 px-2.5 py-0.5 text-xs font-mono font-bold text-orange-400 border border-orange-500/30">
                {visibleClusters.length} Groups
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Review possible duplicates grouped by title and artist, or scan the selected folder for byte-identical files.
            </p>
          </div>
        </div>

        {/* Global Action & Undo */}
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          {canUndo && (
            <Button
              type="button"
              size="sm"
              variant="soft"
              onClick={handleUndo}
              leftIcon={<RotateCcw className="h-4 w-4" />}
              className="animate-pulse"
            >
              <span>Undo Last Cleanup</span>
            </Button>
          )}

          <Button
            type="button"
            variant="accent"
            size="md"
            disabled={visibleClusters.length === 0 || globalPlan.removeIds.length === 0}
            onClick={() => setConfirmModalPlan(globalPlan)}
            leftIcon={<Sparkles className="h-4 w-4" />}
            className="w-full justify-center whitespace-normal sm:w-auto"
          >
            <span>Keep Recommended in Visible Groups</span>
          </Button>
        </div>
      </div>

      {isTauri() && (
        <div className="min-w-0 rounded-xl border border-slate-700 bg-slate-950/70 p-3 sm:p-4 space-y-3">
          <div>
            <h4 className="text-sm font-bold text-white">Scan identical files on disk</h4>
            <p className="text-xs text-slate-400">Only byte-identical files are moved to this folder’s duplicates archive. One copy is kept. Music files are not scanned until you start.</p>
          </div>
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <select aria-label="Music folder to scan" value={activeLocalFolder?.id || ''} onChange={(event) => setSelectedFolderId(event.target.value)} className="min-h-11 min-w-0 w-full truncate rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white sm:max-w-full">
              {!localFolders?.length && <option value="">No imported folder</option>}
              {localFolders?.map((folder) => <option key={folder.id} value={folder.id}>{folder.path || folder.name}</option>)}
            </select>
            <Button type="button" variant="accent" size="sm" className="w-full justify-center sm:w-auto" onClick={handleScanIdenticalFiles} disabled={!activeLocalFolder || isScanningFiles || storeState.isPlaying} isLoading={isScanningFiles}>
              Scan &amp; move identical files
            </Button>
          </div>
          {storeState.isPlaying && <p className="text-xs text-amber-300">Pause playback before scanning so files are not moved while in use.</p>}
          {scanMessages.length > 0 && <details className="text-xs text-slate-300"><summary>Scan details ({scanMessages.length})</summary><ul className="mt-2 max-h-40 overflow-auto space-y-1 break-all">{scanMessages.map((message, index) => <li key={`${index}:${message}`}>{message}</li>)}</ul></details>}
        </div>
      )}

      {/* View Switcher: Acoustic Clusters vs Device /duplicates Archive */}
      <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-1.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid min-w-0 grid-cols-1 gap-1.5 sm:flex sm:flex-wrap sm:items-center">
          <button
            type="button"
            onClick={() => setMainView('clusters')}
            className={`min-h-10 px-3 py-2 text-left text-xs font-semibold rounded-lg transition-all sm:text-center ${
              mainView === 'clusters'
                ? 'bg-orange-500 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            Possible Duplicate Groups ({visibleClusters.length})
          </button>
          <button
            type="button"
            onClick={() => setMainView('device_archive')}
            className={`min-h-10 px-3 py-2 text-left text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 sm:text-center ${
              mainView === 'device_archive'
                ? 'bg-orange-500 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            <FolderDown className="h-3.5 w-3.5" />
            Device /duplicates Archive ({archivedDuplicates.length})
          </button>
        </div>

        {mainView === 'device_archive' && (
          <Button
            type="button"
            size="xs"
            variant="ghost"
            onClick={loadDeviceArchives}
            leftIcon={<RotateCcw className="h-3 w-3" />}
            isLoading={isLoadingArchive}
          >
            <span>Refresh Folder</span>
          </Button>
        )}
      </div>

      {mainView === 'device_archive' ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2 text-xs">
            <div className="flex items-center gap-2 text-orange-400 font-bold">
              <FolderDown className="h-4 w-4" />
              <span>Safe Duplicates Archive Folder</span>
            </div>
            <p className="text-slate-300">
              Whenever songs are identified or rewritten, original files are never deleted—they are safely moved to your music directory&apos;s <code className="text-orange-300 font-mono">duplicates/</code> subfolder. You can restore any original file back into the root library folder with one click.
            </p>
            {activeLocalFolder && (
              <p className="break-all text-2xs text-slate-500 font-mono">
                Location: {activeLocalFolder.path || activeLocalFolder.name}/duplicates
              </p>
            )}
          </div>

          {archivedDuplicates.length === 0 ? (
            <div className="p-8 text-center rounded-xl bg-slate-950/40 border border-slate-800/60 space-y-2">
              <ShieldCheck className="h-8 w-8 text-emerald-400 mx-auto opacity-80" />
              <p className="text-xs font-bold text-white">No Archived Duplicates</p>
              <p className="text-2xs text-slate-400 max-w-sm mx-auto">
                Your <code className="text-orange-300">duplicates/</code> subfolder is clean. When you rewrite songs after identification, previous versions will be safely preserved here.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {archivedDuplicates.map((dup) => (
                <div
                  key={dup.archivePath || dup.name}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl border border-slate-800 bg-slate-950/70 hover:bg-slate-900/60 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">{dup.name}</p>
                    <div className="flex items-center gap-2 text-2xs text-slate-400 mt-0.5">
                      <span className="uppercase font-mono text-orange-400 font-semibold">{dup.format}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">{formatBytes(dup.size)}</span>
                      {dup.lastModifiedMs > 0 && (
                        <>
                          <span>·</span>
                          <span>Archived {new Date(dup.lastModifiedMs).toLocaleDateString()}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      size="xs"
                      variant="primary"
                      onClick={() => handleRestoreDuplicate(dup)}
                      disabled={isRestoring}
                      isLoading={isRestoring}
                      leftIcon={<Undo2 className="h-3 w-3" />}
                      title="Move file from duplicates/ back into root library folder"
                    >
                      <span>Restore to Root</span>
                    </Button>

                    {dup.archivePath && (
                      <Button
                        type="button"
                        size="xs"
                        variant="secondary"
                        onClick={() => desktopBridge.revealInFileManager({ id: '', title: dup.name, artist: '', album: '', duration: 0, url: '', filePath: dup.archivePath } as any)}
                        leftIcon={<ExternalLink className="h-3 w-3" />}
                        title="Reveal in file manager"
                      >
                        <span>Reveal</span>
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Summary Metrics Bar */}
      {visibleClusters.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-950/70 p-3.5 rounded-2xl border border-slate-800/80 text-xs">
          <div className="space-y-0.5">
            <span className="text-[11px] text-slate-400">Total Groups</span>
            <p className="font-bold text-white text-sm">{visibleClusters.length} clusters</p>
          </div>
          <div className="space-y-0.5">
            <span className="text-[11px] text-slate-400">Redundant Copies</span>
            <p className="font-bold text-orange-400 text-sm">{globalPlan.removeIds.length} extra files</p>
          </div>
          <div className="space-y-0.5">
            <span className="text-[11px] text-slate-400">Reclaimable Storage</span>
            <p className="font-bold text-emerald-400 text-sm">~{formatBytes(globalPlan.reclaimBytes)}</p>
          </div>
          <div className="space-y-0.5">
            <span className="text-[11px] text-slate-400">Playlists Protected</span>
            <p className="font-bold text-sky-400 text-sm">{globalPlan.playlistsAffected} updated</p>
          </div>
        </div>
      )}

          {mainView === 'clusters' && (
            <div className="min-w-0">
              <SearchInput
                value={clusterSearchQuery}
                onChange={(event) => setClusterSearchQuery(event.target.value)}
                onClear={() => setClusterSearchQuery('')}
                placeholder="Search duplicate songs or artists..."
                aria-label="Search duplicate groups by song, artist, album, or file path"
              />
            </div>
          )}

      {/* Filter & Sort Controls */}
        <div className="flex min-w-0 flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col items-start gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1 mr-1">
            <Filter className="h-3.5 w-3.5" /> Filter:
          </span>
          <Select
            size="sm"
            aria-label="Filter duplicate clusters"
            value={filterType}
            onChange={(event) => setFilterType(event.target.value as typeof filterType)}
            className="w-full sm:w-auto"
            options={[
              { value: 'all', label: `All (${rawClusters.length})` },
              { value: 'same_duration', label: 'Same Duration' },
              { value: 'different_format', label: 'Different format' },
            ]}
          />

          {ignoredClusterIds.size > 0 && (
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={handleResetIgnored}
              className="text-orange-400 hover:text-orange-300 underline"
            >
              Restore {ignoredClusterIds.size} skipped
            </Button>
          )}
        </div>

        <div className="flex min-w-0 items-center gap-2">
          <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
            <ArrowUpDown className="h-3.5 w-3.5" /> Sort:
          </span>
          <Select
            size="sm"
            aria-label="Sort duplicate clusters"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="min-w-0 flex-1 sm:flex-none"
            options={[
              { value: 'space', label: 'Most Reclaimable Space' },
              { value: 'copies', label: 'Most Duplicate Copies' },
              { value: 'name', label: 'Title & Artist (A–Z)' },
            ]}
          />
        </div>
      </div>

      {/* Main List Area */}
      {visibleClusters.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-8 text-center space-y-3">
          {clusterSearchQuery.trim() || filterType !== 'all' || ignoredClusterIds.size > 0 ? (
            <>
              <Search className="mx-auto h-10 w-10 text-slate-500" />
              <h4 className="text-base font-bold text-white">No duplicate groups match these filters</h4>
              <p className="text-xs text-slate-400 max-w-md mx-auto">Try a different search or reset the filters to see the remaining groups.</p>
              <Button type="button" size="sm" variant="soft" onClick={() => {
                setClusterSearchQuery('');
                setFilterType('all');
                if (ignoredClusterIds.size > 0) void handleResetIgnored();
              }}>Reset filters</Button>
            </>
          ) : (
            <>
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
              <h4 className="text-base font-bold text-white">Your Library is Clean!</h4>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                No redundant audio files detected. All tracks in your library have unique acoustic metadata and duration fingerprints.
              </p>
            </>
          )}
        </div>
      ) : (
        <div
          ref={parentRef}
          className="max-h-[min(56dvh,620px)] overflow-y-auto overscroll-contain pr-1 space-y-4 rounded-xl sm:max-h-[620px]"
        >
          <div
            style={{
              height: `${rowVirtualizer.getTotalSize()}px`,
              width: '100%',
              position: 'relative',
            }}
          >
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const cluster = visibleClusters[virtualRow.index];
              if (!cluster) return null;
              const clusterId = getClusterId(cluster);

              const currentKeeperId =
                keepOverrides[clusterId] || cluster.recommendedKeepId || cluster.trackIds[0];

              const clusterTracks = cluster.trackIds
                .map((id) => trackMap.get(id))
                .filter(Boolean) as Track[];

              // Calculate group single plan
              const groupPlan = planCleanup([cluster], keepOverrides, tracks, playlists);

              return (
                <div
                  key={clusterId}
                  data-index={virtualRow.index}
                  ref={rowVirtualizer.measureElement}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                  className="pb-4"
                >
                  <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-4 space-y-3 shadow-md">
                    {/* Cluster Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="break-words text-xs font-bold text-orange-400">
                            Group #{virtualRow.index + 1}: {cluster.groupName || cluster.canonicalTitle}
                          </span>
                          <span className="text-2xs bg-slate-800 text-slate-300 px-2 py-0.5 rounded-full font-mono font-semibold">
                            {clusterTracks.length} copies
                          </span>
                          <span className="text-2xs bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full font-mono font-semibold">
                            reclaim ~{formatBytes(groupPlan.reclaimBytes)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1 flex items-center gap-1.5">
                          <Info className="h-3.5 w-3.5 text-orange-400 shrink-0" />
                          <span>{cluster.reason || cluster.recommendation}</span>
                        </p>
                      </div>

                      {/* Group Action Buttons */}
                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                        <Button
                          type="button"
                          size="xs"
                          variant="secondary"
                          onClick={() => handleIgnoreCluster(cluster)}
                          title="Skip this group for this session"
                          leftIcon={<EyeOff className="h-3 w-3" />}
                        >
                          <span>Skip</span>
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant="danger"
                          onClick={() => setConfirmModalPlan(groupPlan)}
                          leftIcon={<Trash2 className="h-3 w-3" />}
                        >
                          <span>Remove Others</span>
                        </Button>
                      </div>
                    </div>

                    {/* Track options list */}
                    <div className="space-y-2">
                      {clusterTracks.map((t) => {
                        const isChosenKeeper = t.id === currentKeeperId;
                        const isOriginalRecommended = t.id === cluster.recommendedKeepId;
                        const plCount = playlistCountMap.get(t.id) || 0;

                        return (
                          <div
                            key={t.id}
                            onClick={() => {
                              setKeepOverrides((prev) => ({ ...prev, [clusterId]: t.id }));
                            }}
                            className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl border text-xs transition-all cursor-pointer ${
                              isChosenKeeper
                                ? 'border-emerald-500/50 bg-emerald-950/20 shadow-sm'
                                : 'border-slate-800/80 bg-slate-900/40 hover:bg-slate-900/70 opacity-80'
                            }`}
                          >
                            {/* Left: Radio & Metadata */}
                            <div className="flex items-center gap-3 min-w-0">
                              <input
                                type="radio"
                                name={`keeper-${clusterId}`}
                                checked={isChosenKeeper}
                                onChange={() => {
                                  setKeepOverrides((prev) => ({ ...prev, [clusterId]: t.id }));
                                }}
                                className="h-4 w-4 text-emerald-500 focus:ring-emerald-500 border-slate-700 bg-slate-900 cursor-pointer shrink-0"
                              />

                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-white truncate">{t.title}</span>
                                  {isChosenKeeper && (
                                    <span className="shrink-0 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 text-2xs font-bold flex items-center gap-1">
                                      <Check className="h-2.5 w-2.5" />
                                      <span>Keeper</span>
                                    </span>
                                  )}
                                  {isOriginalRecommended && !isChosenKeeper && (
                                    <span className="shrink-0 rounded bg-orange-500/20 text-orange-300 border border-orange-500/30 px-2 py-0.5 text-2xs font-semibold">
                                      Acoustic Best
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-400 truncate mt-0.5">
                                  {t.artist} {t.album ? `• ${t.album}` : ''}
                                </p>
                              </div>
                            </div>

                            {/* Right: Technical Badges */}
                            <div className="flex items-center gap-2 flex-wrap shrink-0">
                              {/* Format & Bitrate */}
                              <span className="rounded bg-slate-800 border border-slate-700 px-2 py-0.5 text-2xs font-mono font-bold text-slate-200 uppercase">
                                {t.format || 'AUDIO'} {t.bitrate ? `${Math.round(t.bitrate > 1000 ? t.bitrate / 1000 : t.bitrate)}k` : ''}
                              </span>

                              {/* Size */}
                              {t.fileSize ? (
                                <span className="rounded bg-slate-800/80 border border-slate-700/80 px-2 py-0.5 text-2xs font-mono text-slate-300">
                                  {formatBytes(t.fileSize)}
                                </span>
                              ) : null}

                              {/* Duration */}
                              <span className="rounded bg-slate-800/80 border border-slate-700/80 px-2 py-0.5 text-2xs font-mono text-slate-400">
                                {formatDuration(t.duration)}
                              </span>

                              {/* Source */}
                              <span className="rounded bg-slate-800/60 text-slate-400 px-2 py-0.5 text-2xs capitalize">
                                {t.source === 'local_dir' || t.filePath ? 'Disk File' : t.source || 'Stream'}
                              </span>

                              {/* In Playlists */}
                              {plCount > 0 && (
                                <span className="flex items-center gap-1 rounded bg-sky-500/10 text-sky-300 border border-sky-500/20 px-2 py-0.5 text-2xs font-medium">
                                  <ListMusic className="h-3 w-3" />
                                  <span>{plCount} pl</span>
                                </span>
                              )}

                              {/* Favorite / Play count */}
                              {t.isFavorite && (
                                <Heart className="h-3.5 w-3.5 text-rose-400 fill-rose-400" />
                              )}
                              {(t.playCount || 0) > 0 && (
                                <span className="text-2xs text-slate-400 font-mono">
                                  ▶ {t.playCount}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
        </>
      )}

      {/* CONFIRMATION MODAL */}
      <Dialog
        isOpen={Boolean(confirmModalPlan)}
        onClose={() => {
          if (!isExecuting) setConfirmModalPlan(null);
        }}
        title="Confirm Duplicate Track Cleanup"
        description={
          confirmModalPlan
            ? `Safely clean ${confirmModalPlan.removeIds.length} redundant track copies across ${confirmModalPlan.groupPlans.length} groups`
            : undefined
        }
        size="lg"
      >
        {confirmModalPlan && (
          <div className="space-y-4">
            {/* Metrics Breakdown */}
            <div className="grid grid-cols-3 gap-3 bg-slate-900/80 p-3.5 rounded-2xl border border-slate-800 text-xs">
              <div>
                <span className="text-[11px] text-slate-400">Copies to Remove</span>
                <p className="font-bold text-rose-400 text-sm mt-0.5">{confirmModalPlan.removeIds.length} tracks</p>
              </div>
              <div>
                <span className="text-[11px] text-slate-400">Reclaim Storage</span>
                <p className="font-bold text-emerald-400 text-sm mt-0.5">~{formatBytes(confirmModalPlan.reclaimBytes)}</p>
              </div>
              <div>
                <span className="text-[11px] text-slate-400">Playlists Merged</span>
                <p className="font-bold text-sky-400 text-sm mt-0.5">{confirmModalPlan.playlistsAffected} updated</p>
              </div>
            </div>

            {/* Safe disk guarantee banner */}
            <div className="flex items-center gap-2.5 text-[11px] text-emerald-300 bg-emerald-950/40 border border-emerald-500/30 rounded-xl px-3.5 py-2.5">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>
                <strong>Disk Safe:</strong> Removing a duplicate deletes it from your Bajaate Raho library index. <strong>Files on your physical disk are never touched.</strong>
              </span>
            </div>

            {/* Offline warning if applicable */}
            {confirmModalPlan.hasOfflineCopiesRemoved && (
              <div className="flex items-center gap-2.5 text-[11px] text-amber-300 bg-amber-950/40 border border-amber-500/30 rounded-xl px-3.5 py-2.5">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                <span>
                  Note: Offline cached audio copies of removed duplicates will be cleaned up and cannot be restored if undone.
                </span>
              </div>
            )}

            {/* Collapsible List of items to be removed */}
            <div className="border border-slate-800 rounded-2xl overflow-hidden bg-slate-900/50">
              <button
                type="button"
                onClick={() => setIsDetailsExpanded(!isDetailsExpanded)}
                className="focus-ring hit-44 w-full flex items-center justify-between p-3 text-xs font-bold text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                <span>Preview tracks to be removed ({confirmModalPlan.removeIds.length})</span>
                {isDetailsExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>

              {isDetailsExpanded && (
                <div className="max-h-48 overflow-y-auto divide-y divide-slate-800/60 p-3 pt-0 text-xs">
                  {confirmModalPlan.groupPlans.map((gp) => (
                    <div key={gp.clusterId} className="py-2 space-y-1">
                      <p className="text-[11px] font-bold text-orange-400 truncate">
                        {gp.clusterName} (Keeping: {gp.keeperTrack?.title || 'Selected'} - {gp.keeperTrack?.format?.toUpperCase() || ''})
                      </p>
                      <ul className="space-y-1 pl-2">
                        {gp.removedTracks.map((rt) => (
                          <li key={rt.id} className="text-2xs text-rose-300 flex items-center gap-2">
                            <span>✕</span>
                            <span className="truncate">{rt.title} ({rt.format?.toUpperCase() || 'AUDIO'} • {formatBytes(rt.fileSize || 0)})</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                variant="secondary"
                size="md"
                disabled={isExecuting}
                onClick={() => setConfirmModalPlan(null)}
              >
                Cancel
              </Button>
              <Button
                variant="dangerSolid"
                size="md"
                isLoading={isExecuting}
                leftIcon={<Trash2 className="h-4 w-4" />}
                onClick={handleConfirmExecute}
              >
                {isExecuting ? 'Removing...' : `Remove ${confirmModalPlan.removeIds.length} Copies`}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
