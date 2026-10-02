'use client';

import React, { useState, useMemo, useDeferredValue, useEffect, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Track, Playlist } from '@/types/audio';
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
import { notify } from '@/lib/toast';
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
  Loader2,
  EyeOff,
} from 'lucide-react';

interface DuplicateManagerSectionProps {
  tracks: Track[];
  playlists: Playlist[];
  onRefreshStorage?: () => void;
  updateStoreState: (updater: any) => void;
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
  tracks,
  playlists,
  onRefreshStorage,
  updateStoreState,
}: DuplicateManagerSectionProps) {
  const deferredTracks = useDeferredValue(tracks);

  // User keeper overrides: clusterId -> trackId
  const [keepOverrides, setKeepOverrides] = useState<Record<string, string>>({});
  // Ignored cluster IDs for this session / persisted
  const [ignoredClusterIds, setIgnoredClusterIds] = useState<Set<string>>(new Set());

  // Filter & Sort
  const [filterType, setFilterType] = useState<'all' | 'same_duration' | 'different_format'>('all');
  const [sortBy, setSortBy] = useState<'space' | 'copies' | 'name'>('space');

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

  // Check undo availability
  useEffect(() => {
    const interval = setInterval(() => {
      setCanUndo(hasActiveUndo());
    }, 1000);
    return () => clearInterval(interval);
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
  }, [rawClusters, ignoredClusterIds, filterType, sortBy, keepOverrides, tracks, playlists, trackMap]);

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

  // Virtualizer setup
  const parentRef = useRef<HTMLDivElement>(null);
  const rowVirtualizer = useVirtualizer({
    count: visibleClusters.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 220,
    overscan: 4,
  });

  return (
    <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 sm:p-6 space-y-6">
      {/* Header Info & Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-orange-500/20 text-orange-400 border border-orange-500/30 shrink-0">
            <Copy className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-black text-white">Smart Audio Deduplication Studio</h3>
              <span className="rounded-full bg-orange-500/20 px-2.5 py-0.5 text-xs font-mono font-bold text-orange-400 border border-orange-500/30">
                {visibleClusters.length} Groups
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Identify redundant files with acoustic scoring, lossless preference, and safe playlist preservation.
            </p>
          </div>
        </div>

        {/* Global Action & Undo */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {canUndo && (
            <button
              type="button"
              onClick={handleUndo}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs font-bold transition-all active:scale-95 cursor-pointer animate-pulse"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Undo Last Cleanup</span>
            </button>
          )}

          <button
            type="button"
            disabled={visibleClusters.length === 0 || globalPlan.removeIds.length === 0}
            onClick={() => setConfirmModalPlan(globalPlan)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-rose-500 hover:from-orange-600 hover:to-rose-600 disabled:opacity-40 disabled:pointer-events-none text-white text-xs font-bold shadow-lg shadow-orange-500/20 transition-all active:scale-95 cursor-pointer"
          >
            <Sparkles className="h-4 w-4 text-orange-200" />
            <span>Keep Recommended in All Groups</span>
          </button>
        </div>
      </div>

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

      {/* Filter & Sort Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1 mr-1">
            <Filter className="h-3.5 w-3.5" /> Filter:
          </span>
          <button
            type="button"
            onClick={() => setFilterType('all')}
            className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              filterType === 'all'
                ? 'bg-orange-500 text-white'
                : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            All ({rawClusters.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterType('same_duration')}
            className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              filterType === 'same_duration'
                ? 'bg-orange-500 text-white'
                : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            Same Duration
          </button>
          <button
            type="button"
            onClick={() => setFilterType('different_format')}
            className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              filterType === 'different_format'
                ? 'bg-orange-500 text-white'
                : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            Different Bitrate/Format
          </button>

          {ignoredClusterIds.size > 0 && (
            <button
              type="button"
              onClick={handleResetIgnored}
              className="text-xs text-orange-400 hover:text-orange-300 underline ml-2 cursor-pointer"
            >
              Restore {ignoredClusterIds.size} skipped
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
            <ArrowUpDown className="h-3.5 w-3.5" /> Sort:
          </span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="bg-slate-800 text-slate-200 border border-slate-700 rounded-lg px-2.5 py-1 text-xs font-semibold focus:outline-none focus:border-orange-500"
          >
            <option value="space">Most Reclaimable Space</option>
            <option value="copies">Most Duplicate Copies</option>
            <option value="name">Title & Artist (A–Z)</option>
          </select>
        </div>
      </div>

      {/* Main List Area */}
      {visibleClusters.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-8 text-center space-y-3">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
          <h4 className="text-base font-bold text-white">Your Library is Clean!</h4>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            No redundant audio files detected. All tracks in your library have unique acoustic metadata and duration fingerprints.
          </p>
        </div>
      ) : (
        <div
          ref={parentRef}
          className="max-h-[620px] overflow-y-auto pr-1 space-y-4 rounded-xl"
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
                          <span className="text-xs font-bold text-orange-400">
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
                        <button
                          type="button"
                          onClick={() => handleIgnoreCluster(cluster)}
                          className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200 bg-slate-900 hover:bg-slate-800 border border-slate-800 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                          title="Skip this group for this session"
                        >
                          <EyeOff className="h-3 w-3" />
                          <span>Skip</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmModalPlan(groupPlan)}
                          className="flex items-center gap-1 text-[11px] font-bold text-rose-300 hover:text-white bg-rose-950/30 hover:bg-rose-600 border border-rose-500/30 hover:border-rose-600 px-3 py-1 rounded-lg transition-all active:scale-95 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Remove Others</span>
                        </button>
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

      {/* CONFIRMATION MODAL */}
      {confirmModalPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <div className="relative w-full max-w-xl rounded-3xl border border-rose-500/30 bg-slate-950 p-6 sm:p-7 shadow-2xl space-y-5 text-white">
            {/* Modal Header */}
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-400 border border-rose-500/30 shrink-0">
                <Trash2 className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-lg font-black text-white">Confirm Duplicate Track Cleanup</h3>
                <p className="text-xs text-rose-200/90 font-medium">
                  Safely clean {confirmModalPlan.removeIds.length} redundant track copies across {confirmModalPlan.groupPlans.length} groups
                </p>
              </div>
            </div>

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
                className="w-full flex items-center justify-between p-3 text-xs font-bold text-slate-300 hover:text-white transition-colors cursor-pointer"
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
              <button
                type="button"
                disabled={isExecuting}
                onClick={() => setConfirmModalPlan(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isExecuting}
                onClick={handleConfirmExecute}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-lg shadow-rose-950/80 transition-all active:scale-95 cursor-pointer"
              >
                {isExecuting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Removing...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="h-4 w-4" />
                    <span>Remove {confirmModalPlan.removeIds.length} Copies</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
