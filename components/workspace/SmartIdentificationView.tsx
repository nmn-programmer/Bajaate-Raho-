'use client';

/*
 * Render the Smart Identification View interface in the workspace screens area.
 * Show this component’s content and handle its user actions.
 * Used by `components/workspace/TaggingQueueView.tsx`; imports `lib/store/playerStore.ts`, `types/audio.ts`.
 */

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Track } from '@/types/audio';
import { notify } from '@/lib/toast';
import { smartIdManager } from '@/lib/smart-id/SmartIdentificationManager';
import {
  SmartIdentificationResult,
  IdentificationStage,
  StageStatus,
  ResolvedMetadata,
  SmartArtwork,
} from '@/lib/smart-id/types';
import { audioStorage } from '@/lib/storage/indexedDb';
import { desktopBridge, isTauri, supportsFileSystemAccess } from '@/lib/native/desktopBridge';
import { deviceSyncEngine, BatchRewriteProgress } from '@/lib/audio/deviceSyncEngine';
import { SmartIdArtworkPicker } from './SmartIdArtworkPicker';
import { PageShell, PageHeader, EmptyState, Spinner, Checkbox, Button, Input } from '@/components/ui';
import { animIndex } from '@/lib/motion/stagger';
import {
  Sparkles,
  Search,
  CheckCircle2,
  Music2,
  FileText,
  Save,
  RefreshCw,
  CheckSquare,
  Square,
  Disc,
  Play,
  Database,
  Tag,
  Zap,
  Trash2,
  Sliders,
  Check,
  ChevronDown,
  ArrowRight,
  Radio,
  Clock,
  Layers,
  Archive,
  Download,
  FolderDown,
} from 'lucide-react';

export function SmartIdentificationView() {
  const [tracks] = usePlayerStore((s) => s.tracks);
  const [currentTrack] = usePlayerStore((s) => s.currentTrack);
  const [, actions] = usePlayerStore();

  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [filterDirtyOnly, setFilterDirtyOnly] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');

  // Batch Multi-Select State
  const [checkedTrackIds, setCheckedTrackIds] = useState<Set<string>>(new Set());

  // Identification State
  const [activeResult, setActiveResult] = useState<SmartIdentificationResult | null>(null);
  const [isIdentifying, setIsIdentifying] = useState(false);
  const [activeStage, setActiveStage] = useState<IdentificationStage>(1);
  const [batchProgress, setBatchProgress] = useState<{ completed: number; total: number } | null>(null);
  const [cacheCount, setCacheCount] = useState<number>(0);

  // Device Rewriting State
  const [isRewriting, setIsRewriting] = useState(false);
  const [rewriteStep, setRewriteStep] = useState<string | null>(null);
  const [rewriteMessage, setRewriteMessage] = useState<string>('');
  const [batchRewriteProgress, setBatchRewriteProgress] = useState<BatchRewriteProgress | null>(null);

  // Field selection state for selective apply
  const [selectedFields, setSelectedFields] = useState<{
    title: boolean;
    artist: boolean;
    album: boolean;
    year: boolean;
    genre: boolean;
    artwork: boolean;
    lyrics: boolean;
  }>({
    title: true,
    artist: true,
    album: true,
    year: true,
    genre: true,
    artwork: true,
    lyrics: true,
  });

  // Selected Cover Art in carousel
  const [chosenArtwork, setChosenArtwork] = useState<SmartArtwork | null>(null);

  // Manual Sandbox Search
  const [manualQuery, setManualQuery] = useState('');
  const [manualResults, setManualResults] = useState<ResolvedMetadata[]>([]);
  const [isSearchingManual, setIsSearchingManual] = useState(false);

  // Load cache counter on mount
  useEffect(() => {
    audioStorage.getSmartIdCacheCount().then(setCacheCount).catch(() => {});
  }, []);

  const effectiveTrackId = selectedTrackId || currentTrack?.id || tracks[0]?.id || '';
  const activeTrack = useMemo(
    () => tracks.find((t) => t.id === effectiveTrackId) || currentTrack || tracks[0],
    [tracks, effectiveTrackId, currentTrack]
  );

  const displayedTracks = useMemo(() => {
    let list = tracks;
    if (filterDirtyOnly) {
      list = list.filter((t) => t.tagsDirty);
    }
    const q = searchFilter.toLowerCase().trim();
    if (q) {
      list = list.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          (t.album && t.album.toLowerCase().includes(q))
      );
    }
    return list;
  }, [tracks, filterDirtyOnly, searchFilter]);

  // When active track changes, load cached result or clear
  const activeTrackId = activeTrack?.id;
  useEffect(() => {
    if (!activeTrackId || !activeTrack) return;
    let isCancelled = false;

    smartIdManager
      .getCachedResult({
        trackId: activeTrack.id,
        title: activeTrack.title,
        artist: activeTrack.artist,
        album: activeTrack.album,
        duration: activeTrack.duration,
        existingCoverArt: activeTrack.coverArt,
        filename: activeTrack.filePath ? activeTrack.filePath.split(/[/\\]/).pop() : undefined,
      })
      .then((res) => {
        if (!isCancelled && res) {
          setActiveResult(res);
          setChosenArtwork(res.metadata.artwork);
        } else if (!isCancelled) {
          setActiveResult(null);
          setChosenArtwork(null);
        }
      })
      .catch(() => {});

    return () => {
      isCancelled = true;
    };
  }, [activeTrackId, activeTrack]);

  // Run Smart Identification on the active track
  const handleIdentifyActiveTrack = async (skipCache: boolean = false) => {
    if (!activeTrack) return;

    setIsIdentifying(true);
    setActiveStage(1);

    try {
      const filename = activeTrack.filePath ? activeTrack.filePath.split(/[/\\]/).pop() : undefined;
      const res = await smartIdManager.identifyTrack(
        {
          trackId: activeTrack.id,
          title: activeTrack.title,
          artist: activeTrack.artist,
          album: activeTrack.album,
          duration: activeTrack.duration,
          existingCoverArt: activeTrack.coverArt,
          filename,
        },
        {
          skipCache,
          onStageChange: (stage) => {
            setActiveStage(stage);
          },
        }
      );

      setActiveResult(res);
      setChosenArtwork(res.metadata.artwork);
      audioStorage.getSmartIdCacheCount().then(setCacheCount).catch(() => {});
      notify.success(
        res.fromCache ? 'Loaded from Local Cache' : 'Smart Identification Complete',
        `${res.metadata.artist} — ${res.metadata.title} (${res.compositeConfidence}% match)`
      );
    } catch (err: any) {
      console.error('Identification failed:', err);
      notify.error('Identification Error', err?.message || 'Check network connection.');
    } finally {
      setIsIdentifying(false);
    }
  };

  // Run Batch Identification for all checked tracks
  const handleBatchIdentify = async () => {
    if (checkedTrackIds.size === 0) {
      notify.info('Select Tracks', 'Please select at least one track to batch identify.');
      return;
    }

    const selectedTracksList = tracks.filter((t) => checkedTrackIds.has(t.id));
    setBatchProgress({ completed: 0, total: selectedTracksList.length });
    setIsIdentifying(true);

    try {
      const inputs = selectedTracksList.map((t) => ({
        trackId: t.id,
        title: t.title,
        artist: t.artist,
        album: t.album,
        duration: t.duration,
        existingCoverArt: t.coverArt,
        filename: t.filePath ? t.filePath.split(/[/\\]/).pop() : undefined,
      }));

      const results = await smartIdManager.identifyBatch(inputs, {
        concurrency: 3,
        onProgress: (completed, total, current) => {
          setBatchProgress({ completed, total });
          const original = tracks.find((t) => t.id === current.trackId);
          if (original) {
            const updated = smartIdManager.applyResultToTrack(original, current);
            actions.updateTrack(original.id, updated);

            if ((isTauri() && original.filePath) || original.localFileHandleId) {
              desktopBridge
                .writeTagsToDisk(
                  original,
                  {
                    title: updated.title,
                    artist: updated.artist,
                    albumArtist: updated.albumArtist,
                    album: updated.album,
                    year: updated.year,
                    genre: updated.genre,
                    bpm: updated.bpm,
                    musicalKey: updated.musicalKey,
                    comment: updated.comment,
                    trackNumber: updated.trackNumber,
                    coverArt: updated.coverArt,
                    lrcLyrics: updated.lrcLyrics,
                  },
                  { backupBeforeWrite: true }
                )
                .then((res) => {
                  if (res.success) actions.markTrackTagsSaved(original.id);
                })
                .catch(() => {});
            } else {
              actions.markTrackTagsSaved(original.id);
            }
          }
        },
      });

      audioStorage.getSmartIdCacheCount().then(setCacheCount).catch(() => {});
      notify.success(
        'Batch Identification Complete',
        `Successfully processed ${results.length} tracks with YouTube Music + Spotify + Apple Music resolution.`
      );
    } catch (err: any) {
      notify.error('Batch Error', err?.message || 'Some tracks could not be resolved.');
    } finally {
      setIsIdentifying(false);
      setBatchProgress(null);
    }
  };

  // Build the updated track object taking into account user's field selection and chosen artwork
  const getCustomizedTrack = (): Track | null => {
    if (!activeTrack || !activeResult) return null;
    const base = smartIdManager.applyResultToTrack(activeTrack, activeResult);
    const meta = activeResult.metadata;

    return {
      ...activeTrack,
      title: selectedFields.title ? meta.title : activeTrack.title,
      artist: selectedFields.artist ? meta.artist : activeTrack.artist,
      album: selectedFields.album ? meta.album : activeTrack.album,
      year: selectedFields.year ? meta.year || activeTrack.year : activeTrack.year,
      genre: selectedFields.genre ? meta.genre || activeTrack.genre : activeTrack.genre,
      coverArt: selectedFields.artwork
        ? chosenArtwork?.url || meta.artwork?.url || activeTrack.coverArt
        : activeTrack.coverArt,
      lrcLyrics: selectedFields.lyrics ? activeResult.lyrics?.syncedLyrics || activeTrack.lrcLyrics : activeTrack.lrcLyrics,
      parsedLyrics: selectedFields.lyrics ? activeResult.lyrics?.parsedLines || activeTrack.parsedLyrics : activeTrack.parsedLyrics,
      aiIdentified: true,
      tagsDirty: Boolean(activeTrack.source === 'local_dir' || activeTrack.filePath),
    };
  };

  // Apply resolved identification result to active track in store (and auto-write to disk in Tauri)
  const handleApplyResult = async () => {
    const updated = getCustomizedTrack();
    if (!updated || !activeTrack) return;
    actions.updateTrack(activeTrack.id, updated);

    const isLocalFile = Boolean((isTauri() && activeTrack.filePath) || activeTrack.localFileHandleId);
    if (isLocalFile) {
      try {
        const diskRes = await desktopBridge.writeTagsToDisk(
          activeTrack,
          {
            title: updated.title,
            artist: updated.artist,
            albumArtist: updated.albumArtist,
            album: updated.album,
            year: updated.year,
            genre: updated.genre,
            bpm: updated.bpm,
            musicalKey: updated.musicalKey,
            comment: updated.comment,
            trackNumber: updated.trackNumber,
            coverArt: updated.coverArt,
            lrcLyrics: updated.lrcLyrics,
          },
          { backupBeforeWrite: true }
        );
        if (diskRes.success) {
          actions.markTrackTagsSaved(activeTrack.id);
          notify.success('Metadata Saved to File', `${updated.artist} — ${updated.title}`);
          return;
        }
        notify.info('Metadata Applied (File Unsaved)', diskRes.error || 'Could not write tags directly to the audio file.');
        return;
      } catch (err: any) {
        notify.info('Metadata Applied (File Unsaved)', err?.message || 'Could not write tags directly to the audio file.');
        return;
      }
    }

    actions.markTrackTagsSaved(activeTrack.id);
    notify.success('Metadata Applied to Track', `${updated.artist} — ${updated.title}`);
  };

  // Rewrite updated track to user's device, moving original to duplicates/ and saving companion .lrc & cover
  const handleSaveAndEmbedId3 = async () => {
    if (!activeTrack || isRewriting) return;
    setIsRewriting(true);
    setRewriteStep('archiving');
    setRewriteMessage('Archiving original copy into duplicates/...');

    try {
      const updated = getCustomizedTrack() || activeTrack;
      // Pre-update store state
      actions.updateTrack(activeTrack.id, { ...updated, tagsDirty: true });

      const result = await deviceSyncEngine.rewriteAndArchiveTrack({
        track: activeTrack,
        updatedMetadata: {
          title: updated.title,
          artist: updated.artist,
          album: updated.album,
          year: updated.year,
          genre: updated.genre,
          bpm: updated.bpm,
          musicalKey: updated.musicalKey,
          comment: updated.comment,
          lrcLyrics: updated.lrcLyrics,
          coverArt: updated.coverArt,
        },
        lyrics: updated.lrcLyrics,
        artworkUrl: updated.coverArt,
        createSidecarLrc: true,
        createSidecarCover: true,
        onStepProgress: (step, details) => {
          setRewriteStep(step);
          setRewriteMessage(details);
        },
      });

      if (!result.success) throw new Error(result.error || 'The file could not be saved.');
      actions.updateTrack(activeTrack.id, result.updatedTrack);
      if (result.exportType !== 'zip_download') actions.markTrackTagsSaved(activeTrack.id);

      if (result.exportType === 'zip_download') {
        notify.success(
          'Export download started',
          'A ZIP contains the updated MP3 and original backup. The original file on your device was not replaced.'
        );
      } else {
        notify.success(
          'Rewritten to Device',
          `Original backed up in duplicates/. Updated audio and requested companion files saved.`
        );
      }
    } catch (err: any) {
      console.error('Device rewrite error:', err);
      notify.error('Rewrite Failed', err?.message || 'Could not rewrite song to device.');
    } finally {
      setIsRewriting(false);
      setRewriteStep(null);
      setRewriteMessage('');
    }
  };

  // Batch rewrite all checked tracks to user's device, moving originals to duplicates/
  const handleBatchRewriteToDevice = async () => {
    if (checkedTrackIds.size === 0) {
      notify.info('Select Tracks', 'Please select at least one track to rewrite to device.');
      return;
    }

    const selectedTracksList = tracks.filter((t) => checkedTrackIds.has(t.id));
    setIsRewriting(true);
    setBatchRewriteProgress({
      completed: 0,
      total: selectedTracksList.length,
      currentTrackTitle: selectedTracksList[0]?.title || '',
      currentStep: 'archiving',
    });

    try {
      const items = selectedTracksList.map((t) => ({
        track: t,
        updatedMetadata: {
          title: t.title,
          artist: t.artist,
          album: t.album,
          year: t.year,
          genre: t.genre,
          bpm: t.bpm,
          musicalKey: t.musicalKey,
          comment: t.comment,
          lrcLyrics: t.lrcLyrics,
          coverArt: t.coverArt,
        },
        lyrics: t.lrcLyrics,
        artworkUrl: t.coverArt,
      }));

      const res = await deviceSyncEngine.rewriteBatch(items, {
        onProgress: (p) => {
          setBatchRewriteProgress(p);
        },
      });

      for (const item of res.succeeded) {
        actions.updateTrack(item.updatedTrack.id, item.updatedTrack);
        if (item.exportType !== 'zip_download') actions.markTrackTagsSaved(item.updatedTrack.id);
      }

      const exported = res.succeeded.filter((item) => item.exportType === 'zip_download').length;
      const saved = res.succeeded.length - exported;
      if (res.failed.length) {
        notify.error('Some files could not be saved', `${saved} saved, ${exported} export downloads started, ${res.failed.length} failed. Failed files remain unsaved.`);
      } else {
        notify.success('Batch save complete', `${saved} files saved; ${exported} export downloads started. Exported originals were not replaced.`);
      }
    } catch (err: any) {
      notify.error('Batch Rewrite Error', err?.message || 'Failed during batch rewrite.');
    } finally {
      setIsRewriting(false);
      setBatchRewriteProgress(null);
    }
  };

  // Clear local cache (IndexedDB + Fingerprints + Memory)
  const handleClearCache = async () => {
    try {
      await smartIdManager.clearCache();
      await audioStorage.clearFingerprintCache();
      setCacheCount(0);
      setActiveResult(null);
      notify.success('Cache Cleared', 'Smart Identification cache reset.');
    } catch (err: any) {
      notify.error('Cache Clear Error', err?.message || 'Could not reset local cache.');
    }
  };

  // Debounced Manual Search
  const handleManualSearchChange = (val: string) => {
    setManualQuery(val);
    if (!val.trim()) {
      setManualResults([]);
      return;
    }
    setIsSearchingManual(true);
    smartIdManager.debouncedSearch(val, (results) => {
      setManualResults(results);
      setIsSearchingManual(false);
    });
  };

  // Switch active identification outcome to an alternate candidate from the suggestions strip
  const handleSelectCandidate = async (cand: ResolvedMetadata) => {
    if (!activeTrack || !activeResult) return;
    try {
      setIsIdentifying(true);
      const updated = await smartIdManager.selectCandidate(activeResult, cand);
      setActiveResult(updated);
      setChosenArtwork(updated.metadata.artwork);
      notify.success('Candidate Applied', `${cand.artist} — ${cand.title}`);
    } catch (err: any) {
      notify.error('Failed to Switch Candidate', err?.message || 'Error updating selection');
    } finally {
      setIsIdentifying(false);
    }
  };

  // Apply a manual search selection to the active track
  const handleSelectManualCandidate = useCallback(async (meta: ResolvedMetadata) => {
    if (!activeTrack) return;
    try {
      setIsIdentifying(true);
      if (activeResult) {
        const updated = await smartIdManager.selectCandidate(activeResult, meta);
        setActiveResult(updated);
        setChosenArtwork(updated.metadata.artwork);
      } else {
        const dummyResult: SmartIdentificationResult = {
          cacheKey: `manual-${activeTrack.id}`,
          trackId: activeTrack.id,
          status: 'success',
          currentStage: 5,
          stageStatuses: { 1: 'completed', 2: 'completed', 3: 'completed', 4: 'completed', 5: 'completed' },
          stageErrors: {},
          normalized: {
            rawInput: manualQuery,
            cleanedTitle: meta.title,
            cleanedArtist: meta.artist,
            cleanedAlbum: meta.album,
            hasId3Tags: true,
            detectedDelimiters: [],
            noiseRemoved: [],
          },
          metadata: meta,
          candidates: [meta, ...(manualResults || [])],
          audioSource: meta.ytmVideoId ? {
            videoId: meta.ytmVideoId,
            title: meta.title,
            channelTitle: meta.artist,
            durationSec: meta.duration || activeTrack.duration || 0,
            durationDiffSec: meta.durationDiffSec || 0,
            isExactDurationMatch: Boolean(meta.isExactMatch),
            titleSimilarity: 0.95,
            isTopicChannel: true,
            confidenceScore: meta.sourceConfidence,
            streamUrl: `/api/youtube/stream?v=${meta.ytmVideoId}`,
            sourceEndpoint: 'ytm',
            thumbnailUrl: meta.artwork?.url || `https://i.ytimg.com/vi/${meta.ytmVideoId}/hqdefault.jpg`,
          } : null,
          lyrics: null,
          compositeConfidence: meta.sourceConfidence,
          timestamp: Date.now(),
          fromCache: false,
          executionDurationMs: 80,
          provenanceSummary: `Selected via ${meta.sourceProvider.toUpperCase()}`,
        };
        setActiveResult(dummyResult);
        setChosenArtwork(meta.artwork);
      }
      setManualResults([]);
      notify.success('Candidate Applied', `${meta.artist} — ${meta.title}`);
    } catch (err: any) {
      notify.error('Selection Error', err?.message || 'Could not select candidate');
    } finally {
      setIsIdentifying(false);
    }
  }, [activeTrack, activeResult, manualQuery, manualResults]);

  const formatSec = (sec?: number) => {
    if (!sec || sec <= 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <PageShell id="smart-identification-view" className="pb-12">
      {/* T13c.2 — Tagging Scan Sweep Accent Line */}
      <div className="tagging-scan-sweep pointer-events-none absolute left-0 top-0 w-full h-[2px] z-50 bg-gradient-to-r from-transparent via-orange-400 to-transparent" aria-hidden="true" />

      {/* Top Header & Stat Banner */}
      <PageHeader
        icon={<Sparkles className="h-5 w-5" />}
        title="Smart Identification Studio"
        subtitle="YouTube Music Innertube · Spotify Web Catalog · Apple Music 1400px Masters · LRCLIB Synced LRC"
        actions={
          <>
            <div className="flex items-center gap-2 bg-slate-900/90 border border-slate-800/90 rounded-xl px-3 py-1.5 text-xs text-slate-300 shadow-sm">
              <Database className="h-3.5 w-3.5 text-orange-400" />
              <span>Cache:</span>
              <span className="font-mono font-bold text-white tabular-nums">{cacheCount}</span>
              <Button
                id="btn-clear-smartid-cache"
                type="button"
                size="xs"
                variant="ghost"
                onClick={handleClearCache}
                title="Clear Local Cache"
                leftIcon={<Trash2 className="h-3 w-3" />}
                className="text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 h-6 px-1.5"
              >
                <span className="text-2xs font-semibold">Clear</span>
              </Button>
            </div>

            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={handleBatchRewriteToDevice}
              disabled={isRewriting || checkedTrackIds.size === 0}
              isLoading={isRewriting && Boolean(batchRewriteProgress)}
              leftIcon={<FolderDown className="h-4 w-4 text-emerald-400" />}
              title="Rewrite updated tracks to root music folder and archive original copies to duplicates/"
            >
              <span>Batch Rewrite ({checkedTrackIds.size})</span>
            </Button>

            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={handleBatchIdentify}
              disabled={isIdentifying || checkedTrackIds.size === 0}
              isLoading={isIdentifying}
              leftIcon={<Zap className="h-4 w-4 fill-current" />}
            >
              <span>Batch Identify ({checkedTrackIds.size})</span>
            </Button>
          </>
        }
      />

      {/* Batch Rewrite Progress Bar if Active */}
      {batchRewriteProgress && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-300">
            <span className="flex items-center gap-2">
              <Spinner size="xs" className="text-emerald-400" />
              <span>
                Rewriting: <strong>{batchRewriteProgress.currentTrackTitle}</strong> ({batchRewriteProgress.currentStep.replace('_', ' ')})
              </span>
            </span>
            <span className="font-mono tabular-nums">
              {batchRewriteProgress.completed} of {batchRewriteProgress.total} completed
            </span>
          </div>
          <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-300 rounded-full"
              style={{ width: `${(batchRewriteProgress.completed / Math.max(1, batchRewriteProgress.total)) * 100}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-2xs text-slate-400">
            <span>Preserving original copies in duplicates/ · Embedding tags & companion .lrc</span>
            <span>{isTauri() ? 'Native Disk Core' : supportsFileSystemAccess() ? 'File System Access' : 'Package Export'}</span>
          </div>
        </div>
      )}

      {/* Batch Progress Bar if Active */}
      {batchProgress && (
        <div className="rounded-2xl border border-orange-500/30 bg-orange-500/5 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-orange-300">
            <span className="flex items-center gap-2">
              <Spinner size="xs" className="text-orange-400" />
              Resolving via YouTube Music, Spotify & Apple Music...
            </span>
            <span>
              {batchProgress.completed} of {batchProgress.total} completed
            </span>
          </div>
          <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-orange-500 transition-all duration-300 rounded-full"
              style={{ width: `${(batchProgress.completed / Math.max(1, batchProgress.total)) * 100}%` }}
            />
          </div>
        </div>
      )}

      {/* Main 2-Column Responsive Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (5 Cols): Track Queue & Search Filter */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-3 space-y-3">
            <Input
              type="text"
              size="sm"
              leftIcon={<Search className="h-4 w-4" />}
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Filter library tracks..."
              aria-label="Filter library tracks"
            />

            <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
              <Button
                type="button"
                size="xs"
                variant="ghost"
                onClick={() => {
                  if (checkedTrackIds.size === displayedTracks.length) {
                    setCheckedTrackIds(new Set());
                  } else {
                    setCheckedTrackIds(new Set(displayedTracks.map((t) => t.id)));
                  }
                }}
                leftIcon={
                  checkedTrackIds.size > 0 && checkedTrackIds.size === displayedTracks.length ? (
                    <CheckSquare className="h-4 w-4 text-orange-400" />
                  ) : (
                    <Square className="h-4 w-4 text-slate-500" />
                  )
                }
              >
                <span>Select All ({displayedTracks.length})</span>
              </Button>

              <Button
                type="button"
                size="xs"
                variant={filterDirtyOnly ? 'soft' : 'ghost'}
                onClick={() => setFilterDirtyOnly(!filterDirtyOnly)}
              >
                <span>Needs Tagging Only</span>
              </Button>
            </div>
          </div>

          {/* Track List Items */}
          <div className="space-y-1.5 max-h-[640px] overflow-y-auto scrollbar-spotify pr-1">
            {displayedTracks.length === 0 ? (
              <EmptyState
                compact
                icon={<Search className="h-5 w-5" />}
                title="No tracks found matching filter"
              />
            ) : (
              displayedTracks.map((track, trackIdx) => {
                const isSelected = track.id === activeTrack?.id;
                const isChecked = checkedTrackIds.has(track.id);

                return (
                  <div
                    key={track.id}
                    data-anim="row"
                    style={animIndex(trackIdx)}
                    onClick={() => setSelectedTrackId(track.id)}
                    className={`group flex items-center gap-3 p-2.5 rounded-xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-orange-500/10 border-orange-500/50 shadow-sm'
                        : 'bg-slate-900/40 border-slate-800/80 hover:bg-slate-800/60 hover:border-slate-700'
                    }`}
                  >
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = new Set(checkedTrackIds);
                        if (next.has(track.id)) next.delete(track.id);
                        else next.add(track.id);
                        setCheckedTrackIds(next);
                      }}
                      className="shrink-0 p-1 text-slate-500 hover:text-orange-400 cursor-pointer"
                    >
                      {isChecked ? (
                        <CheckSquare className="h-4 w-4 text-orange-400" />
                      ) : (
                        <Square className="h-4 w-4" />
                      )}
                    </div>

                    <img
                      src={track.coverArt}
                      alt={track.title}
                      loading="lazy"
                      className="h-10 w-10 rounded-lg object-cover border border-slate-800 shrink-0 bg-slate-950"
                    />

                    <div className="min-w-0 flex-1">
                      <p className={`text-xs font-bold truncate ${isSelected ? 'text-orange-300' : 'text-white'}`}>
                        {track.title}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">{track.artist}</p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {track.lrcLyrics && (
                        <span title="Synced LRC Lyrics Available" className="text-2xs text-emerald-400">
                          <FileText className="h-3 w-3" />
                        </span>
                      )}
                      {track.tagsDirty ? (
                        <span
                          data-anim="badge"
                          title="Tag edits not yet written to the audio file"
                          className="rounded bg-amber-500/20 px-1.5 py-0.5 text-2xs font-bold text-amber-300"
                        >
                          UNSAVED
                        </span>
                      ) : (
                        <span data-anim="badge" className="rounded bg-slate-800 px-1.5 py-0.5 text-2xs font-mono text-slate-400">
                          SYNCED
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column (7 Cols): Master Studio Inspector & Diff Matrix */}
        <div className="lg:col-span-7 space-y-5">
          {activeTrack ? (
            <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-5">
              {/* Active Track Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <img
                    src={chosenArtwork?.url || activeResult?.metadata.artwork?.url || activeTrack.coverArt}
                    alt={activeTrack.title}
                    className="h-14 w-14 rounded-xl object-cover border border-slate-800 shadow-md shrink-0 bg-slate-950"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-bold text-white truncate">
                        {activeResult?.metadata.title || activeTrack.title}
                      </h2>
                      {activeResult?.compositeConfidence && (
                        <span className="shrink-0 rounded-full bg-emerald-500/20 border border-emerald-500/30 px-2 py-0.5 text-2xs font-mono font-bold text-emerald-300">
                          {activeResult.compositeConfidence}% Match
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 truncate">
                      {activeResult?.metadata.artist || activeTrack.artist} ·{' '}
                      {activeResult?.metadata.album || activeTrack.album}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    onClick={handleSaveAndEmbedId3}
                    disabled={isRewriting || isIdentifying}
                    isLoading={isRewriting && !batchRewriteProgress}
                    leftIcon={<Save className="h-4 w-4" />}
                    title="Save pending metadata to your audio file, with a backup. Browser uploads download an updated MP3 package."
                  >
                    Save to file
                  </Button>
                <Button
                  type="button"
                  variant="accent"
                  size="md"
                  onClick={() => handleIdentifyActiveTrack(true)}
                  disabled={isIdentifying}
                  isLoading={isIdentifying}
                  leftIcon={<Sparkles className="h-4 w-4" />}
                >
                  <span>{isIdentifying ? 'Identifying...' : 'Identify Track'}</span>
                </Button>
                </div>
              </div>

              {/* Sequential Pipeline Stepper */}
              <div className="space-y-2 rounded-xl bg-slate-950/80 border border-slate-800/80 p-3.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-400 mb-1">
                  <span className="flex items-center gap-1.5">
                    <Sliders className="h-3.5 w-3.5 text-orange-400" />
                    Multi-Provider Pipeline
                  </span>
                  {activeResult?.fromCache && (
                    <span className="text-2xs text-emerald-400 font-mono font-normal">
                      Cached • Instant Recall
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-5 gap-1.5">
                  {[
                    { stage: 1 as IdentificationStage, label: '1. Normalization' },
                    { stage: 2 as IdentificationStage, label: '2. YTM / Spotify / Apple' },
                    { stage: 3 as IdentificationStage, label: '3. Audio Verification' },
                    { stage: 4 as IdentificationStage, label: '4. Synced LRC' },
                    { stage: 5 as IdentificationStage, label: '5. Disk / Cache' },
                  ].map((s) => {
                    const status: StageStatus =
                      activeResult?.stageStatuses[s.stage] ||
                      (isIdentifying && activeStage === s.stage
                        ? 'running'
                        : isIdentifying && activeStage > s.stage
                        ? 'completed'
                        : 'pending');

                    return (
                      <div
                        key={s.stage}
                        className={`flex flex-col items-center justify-center p-2 rounded-lg border text-center transition-all ${
                          status === 'completed'
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                            : status === 'running'
                            ? 'bg-orange-500/10 border-orange-500/40 text-orange-300 animate-pulse'
                            : status === 'skipped'
                            ? 'bg-slate-900 border-slate-800 text-slate-500'
                            : 'bg-slate-900/40 border-slate-800/60 text-slate-500'
                        }`}
                      >
                        <span className="text-2xs font-bold truncate w-full">{s.label}</span>
                        <span className="text-2xs uppercase font-mono mt-0.5">
                          {status === 'completed'
                            ? '✓ Done'
                            : status === 'running'
                            ? 'Active'
                            : status === 'skipped'
                            ? 'Skipped'
                            : 'Wait'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Resolved Results & Comparison Matrix */}
              {activeResult ? (
                <div className="space-y-4">
                  {/* Phase 3: Multi-Candidate Suggestions Row (YouTube Music, Spotify, Apple) */}
                  {activeResult.candidates && activeResult.candidates.length > 0 && (
                    <div className="rounded-xl bg-slate-950 border border-slate-800 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Radio className="h-4 w-4 text-orange-400" />
                          <span className="text-xs font-bold text-white">
                            Alternative Candidates ({activeResult.candidates.length} Discovered on YouTube & Streaming)
                          </span>
                          <span className="rounded bg-orange-500/15 border border-orange-500/30 px-1.5 py-0.2 text-2xs font-mono font-bold text-orange-400">
                            DEBOUNCED YOUTUBE
                          </span>
                        </div>
                        <span className="text-2xs text-slate-400">
                          Click any candidate to switch metadata & audio source
                        </span>
                      </div>

                      {/* Horizontal Scrollable Candidates Strip */}
                      <div className="flex items-stretch gap-3 overflow-x-auto pb-2 scrollbar-spotify pt-1">
                        {activeResult.candidates.map((cand, idx) => {
                          const isSelected =
                            (cand.ytmVideoId && cand.ytmVideoId === activeResult.metadata.ytmVideoId) ||
                            (cand.spotifyId && cand.spotifyId === activeResult.metadata.spotifyId) ||
                            (cand.title === activeResult.metadata.title && cand.artist === activeResult.metadata.artist);

                          const providerBadge =
                            cand.sourceProvider === 'ytm'
                              ? { label: 'YouTube Music', bg: 'bg-rose-500/20 text-rose-300 border-rose-500/30' }
                              : cand.sourceProvider === 'spotify'
                              ? { label: 'Spotify', bg: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' }
                              : cand.sourceProvider === 'itunes'
                              ? { label: 'Apple Music', bg: 'bg-pink-500/20 text-pink-300 border-pink-500/30' }
                              : { label: 'YouTube', bg: 'bg-orange-500/20 text-orange-300 border-orange-500/30' };

                          return (
                            <div
                              key={`cand-${cand.sourceProvider}-${cand.ytmVideoId || cand.spotifyId || cand.title}-${idx}`}
                              onClick={() => !isSelected && handleSelectCandidate(cand)}
                              className={`flex flex-col justify-between w-64 shrink-0 p-3 rounded-xl border transition-[background-color,border-color,box-shadow] cursor-pointer select-none ${
                                isSelected
                                  ? 'border-[var(--accent)] bg-[var(--accent-surface)] shadow-lg ring-1 ring-[var(--accent-border)]'
                                  : 'border-slate-800 bg-slate-900/60 hover:bg-slate-800/80 hover:border-slate-700'
                              }`}
                            >
                              <div className="flex items-start gap-2.5">
                                {cand.artwork?.url ? (
                                  <img
                                    src={cand.artwork.url}
                                    alt={cand.title}
                                    loading="lazy"
                                    decoding="async"
                                    className="h-12 w-12 rounded-lg object-cover border border-slate-700/60 shrink-0"
                                  />
                                ) : (
                                  <div className="h-12 w-12 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0 text-slate-500">
                                    <Music2 className="h-5 w-5" />
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 mb-1">
                                    <span className={`text-[11px] font-bold px-1.5 py-0.2 rounded border ${providerBadge.bg}`}>
                                      {providerBadge.label}
                                    </span>
                                    {isSelected && (
                                      <span className="text-[11px] font-bold text-[var(--accent-strong)] bg-[var(--accent-surface)] px-1 rounded">
                                        ACTIVE
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs font-bold text-white truncate" title={cand.title}>
                                    {cand.title}
                                  </p>
                                  <p className="text-[11px] text-slate-400 truncate" title={cand.artist}>
                                    {cand.artist}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center justify-between pt-2.5 mt-2.5 border-t border-slate-800/80 text-2xs">
                                <span className="text-slate-400 font-mono">
                                  {cand.duration ? formatSec(cand.duration) : '--:--'}
                                  {typeof cand.durationDiffSec === 'number' && (
                                    <span className={cand.durationDiffSec <= 2 ? 'text-emerald-400 ml-1' : 'text-amber-400 ml-1'}>
                                      ({cand.durationDiffSec === 0 ? '±0s' : `±${cand.durationDiffSec}s`})
                                    </span>
                                  )}
                                </span>

                                <span className="font-mono font-bold text-emerald-400">
                                  {cand.sourceConfidence}% match
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Multi-Source Cover Art Carousel */}
                  {activeResult.metadata.alternativeArtworks && activeResult.metadata.alternativeArtworks.length > 0 && (
                    <div className="rounded-xl bg-slate-950 border border-slate-800 p-4">
                      <SmartIdArtworkPicker
                        artworks={activeResult.metadata.alternativeArtworks}
                        selectedUrl={chosenArtwork?.url || activeResult.metadata.artwork?.url || null}
                        onSelect={(art) => setChosenArtwork(art)}
                      />
                    </div>
                  )}

                  {/* Before vs After Comparison Matrix with Selective Checkboxes */}
                  <div className="rounded-xl bg-slate-950 border border-slate-800 p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-300 border-b border-slate-800 pb-2">
                      <span className="flex items-center gap-1.5">
                        <Tag className="h-3.5 w-3.5 text-orange-400" />
                        Before vs. After Metadata Comparison
                      </span>
                      <span className="text-[11px] text-slate-500 font-normal">
                        Toggle checkboxes to selectively overwrite tags
                      </span>
                    </div>

                    <div className="space-y-2 text-xs">
                      {/* Title Diff */}
                      <div className="flex items-center gap-3 p-2 rounded-lg bg-slate-900/60 border border-slate-800/60">
                        <Checkbox
                          checked={selectedFields.title}
                          onCheckedChange={(checked) => setSelectedFields({ ...selectedFields, title: checked })}
                          aria-label="Overwrite title tag"
                        />
                        <div className="w-16 shrink-0 text-slate-500 font-semibold uppercase text-2xs">Title</div>
                        <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="truncate text-slate-400 line-through decoration-rose-500/60">
                            {activeTrack.title}
                          </div>
                          <div className="truncate font-bold text-emerald-400">
                            {activeResult.metadata.title}
                          </div>
                        </div>
                      </div>

                      {/* Artist Diff */}
                      <div className="flex items-center gap-3 p-2 rounded-lg bg-slate-900/60 border border-slate-800/60">
                        <Checkbox
                          checked={selectedFields.artist}
                          onCheckedChange={(checked) => setSelectedFields({ ...selectedFields, artist: checked })}
                          aria-label="Overwrite artist tag"
                        />
                        <div className="w-16 shrink-0 text-slate-500 font-semibold uppercase text-2xs">Artist</div>
                        <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="truncate text-slate-400 line-through decoration-rose-500/60">
                            {activeTrack.artist}
                          </div>
                          <div className="truncate font-bold text-emerald-400">
                            {activeResult.metadata.artist}
                          </div>
                        </div>
                      </div>

                      {/* Album Diff */}
                      <div className="flex items-center gap-3 p-2 rounded-lg bg-slate-900/60 border border-slate-800/60">
                        <Checkbox
                          checked={selectedFields.album}
                          onCheckedChange={(checked) => setSelectedFields({ ...selectedFields, album: checked })}
                          aria-label="Overwrite album tag"
                        />
                        <div className="w-16 shrink-0 text-slate-500 font-semibold uppercase text-2xs">Album</div>
                        <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="truncate text-slate-400 line-through decoration-rose-500/60">
                            {activeTrack.album || '—'}
                          </div>
                          <div className="truncate font-bold text-emerald-400">
                            {activeResult.metadata.album}
                          </div>
                        </div>
                      </div>

                      {/* Year & Genre Diff */}
                      <div className="flex items-center gap-3 p-2 rounded-lg bg-slate-900/60 border border-slate-800/60">
                        <Checkbox
                          checked={selectedFields.year}
                          onCheckedChange={(checked) => setSelectedFields({ ...selectedFields, year: checked })}
                          aria-label="Overwrite year and genre tags"
                        />
                        <div className="w-16 shrink-0 text-slate-500 font-semibold uppercase text-2xs">Year / Genre</div>
                        <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="truncate text-slate-400">
                            {activeTrack.year || '—'} {activeTrack.genre ? `· ${activeTrack.genre}` : ''}
                          </div>
                          <div className="truncate font-bold text-emerald-400">
                            {activeResult.metadata.year || activeTrack.year || '—'}{' '}
                            {activeResult.metadata.genre ? `· ${activeResult.metadata.genre}` : ''}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Stage 3: Matched Audio Source Verification */}
                  {activeResult.audioSource && (
                    <div className="rounded-xl bg-slate-950 border border-slate-800 p-4 space-y-2.5">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-300">
                        <span className="flex items-center gap-1.5">
                          <Radio className="h-3.5 w-3.5 text-rose-400" />
                          Audio Stream Verification (YouTube Music)
                        </span>
                        <span className="text-[11px] font-mono text-emerald-400 font-semibold">
                          {activeResult.audioSource.isExactDurationMatch ? '✓ Exact Duration Match' : 'Tolerance Matched'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-3 bg-slate-900/60 p-2.5 rounded-lg border border-slate-800/60 text-xs">
                        <div className="min-w-0">
                          <p className="font-bold text-white truncate">{activeResult.audioSource.title}</p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {activeResult.audioSource.channelTitle} · Verified Video ID: {activeResult.audioSource.videoId}
                          </p>
                        </div>
                        <div className="text-right shrink-0 text-[11px] font-mono">
                          <span className={activeResult.audioSource.isExactDurationMatch ? 'text-emerald-400' : 'text-amber-400'}>
                            {formatSec(activeTrack.duration)} vs {formatSec(activeResult.audioSource.durationSec)} (±{activeResult.audioSource.durationDiffSec}s delta)
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Stage 4: Synced Lyrics Engine (LRCLIB) */}
                  {activeResult.lyrics && (
                    <div className="rounded-xl bg-slate-950 border border-slate-800 p-4 space-y-2.5">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-300">
                        <span className="flex items-center gap-1.5">
                          <FileText className="h-3.5 w-3.5 text-emerald-400" />
                          Synced Lyrics (LRCLIB)
                        </span>
                        <span className="text-2xs text-emerald-400 font-mono">
                          {activeResult.lyrics.parsedLines.length} Timestamped Lines
                        </span>
                      </div>

                      <div className="max-h-24 overflow-y-auto font-mono text-[11px] text-slate-300 bg-slate-900/60 p-2.5 rounded-lg border border-slate-800/60 space-y-1 scrollbar-spotify">
                        {activeResult.lyrics.parsedLines.slice(0, 10).map((line) => {
                          const m = Math.floor(line.timeMs / 60000);
                          const s = ((line.timeMs % 60000) / 1000).toFixed(2).padStart(5, '0');
                          return (
                            <div key={`${line.timeMs}-${line.text}`} className="flex gap-2">
                              <span className="text-slate-500 shrink-0">[{`${m}:${s}`}]</span>
                              <span className="truncate">{line.text}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Action Buttons: Apply & Rewrite to Device */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                    <div className="text-2xs text-slate-400">
                      {isRewriting && rewriteMessage ? (
                        <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
                          <Spinner size="xs" />
                          {rewriteMessage}
                        </span>
                      ) : (
                        <span>Original song safely archived to <code className="text-orange-300 font-mono">duplicates/</code> folder upon write.</span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <Button
                        type="button"
                        variant="secondary"
                        size="md"
                        onClick={handleApplyResult}
                        disabled={isRewriting}
                        leftIcon={<CheckCircle2 className="h-4 w-4 text-emerald-400" />}
                      >
                        <span>Apply to Library</span>
                      </Button>

                      <Button
                        type="button"
                        variant="primary"
                        size="md"
                        onClick={handleSaveAndEmbedId3}
                        disabled={isRewriting}
                        isLoading={isRewriting && !batchRewriteProgress}
                        leftIcon={<Save className="h-4 w-4" />}
                        title="Save updated audio and companion files while preserving a backup of the original"
                      >
                        <span>Save to file</span>
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-8 text-center rounded-xl bg-slate-950/60 border border-slate-800/80 space-y-3">
                  <Disc className="h-8 w-8 text-orange-400 mx-auto opacity-80" />
                  <p className="text-xs text-slate-400 max-w-sm mx-auto">
                    Click <strong>Identify Track</strong> to execute the YouTube Music + Spotify + Apple Music resolution pipeline.
                  </p>
                </div>
              )}

              {/* Direct Search Sandbox */}
              <div className="border-t border-slate-800 pt-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-400">
                  <span className="flex items-center gap-1.5">
                    <Search className="h-3.5 w-3.5 text-slate-400" />
                    Direct Search Sandbox (YouTube Music, Spotify, Apple)
                  </span>
                  {isSearchingManual && <span className="text-2xs text-orange-400 animate-pulse">Searching...</span>}
                </div>
                <Input
                  type="text"
                  value={manualQuery}
                  onChange={(e) => handleManualSearchChange(e.target.value)}
                  placeholder="Type song title or artist to manually query..."
                  aria-label="Direct Search Sandbox"
                />

                {manualResults.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-2xs text-slate-400">
                      <span>Found {manualResults.length} matches from YouTube Music & Streaming Providers</span>
                      <span>Click to apply candidate to active track</span>
                    </div>

                    <div className="flex items-stretch gap-2.5 overflow-x-auto pb-2 scrollbar-spotify pt-1">
                      {manualResults.map((cand, idx) => {
                        const providerBadge =
                          cand.sourceProvider === 'ytm'
                            ? { label: 'YouTube Music', bg: 'bg-rose-500/20 text-rose-300 border-rose-500/30' }
                            : cand.sourceProvider === 'spotify'
                            ? { label: 'Spotify', bg: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' }
                            : cand.sourceProvider === 'itunes'
                            ? { label: 'Apple Music', bg: 'bg-pink-500/20 text-pink-300 border-pink-500/30' }
                            : { label: 'YouTube', bg: 'bg-orange-500/20 text-orange-300 border-orange-500/30' };

                        return (
                          <div
                            key={`manual-cand-${cand.sourceProvider}-${cand.spotifyId || cand.ytmVideoId || cand.itunesId || cand.title}-${idx}`}
                            onClick={() => handleSelectManualCandidate(cand)}
                            className="flex flex-col justify-between w-60 shrink-0 p-3 rounded-xl bg-slate-950 hover:bg-slate-900 border border-slate-800 hover:border-orange-500/60 cursor-pointer transition-all select-none group"
                          >
                            <div className="flex items-start gap-2.5">
                              {cand.artwork ? (
                                <img
                                  src={cand.artwork.url}
                                  alt={cand.title}
                                  className="h-11 w-11 rounded-lg object-cover border border-slate-800 shrink-0"
                                />
                              ) : (
                                <div className="h-11 w-11 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0 text-slate-500">
                                  <Music2 className="h-4 w-4" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <span className={`text-[11px] font-bold px-1.5 py-0.2 rounded border inline-block mb-1 ${providerBadge.bg}`}>
                                  {providerBadge.label}
                                </span>
                                <p className="text-xs font-bold text-white truncate group-hover:text-orange-300 transition-colors">
                                  {cand.title}
                                </p>
                                <p className="text-[11px] text-slate-400 truncate">
                                  {cand.artist}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center justify-between pt-2 mt-2 border-t border-slate-800/80 text-2xs">
                              <span className="text-slate-400 font-mono">
                                {cand.duration ? formatSec(cand.duration) : '--:--'}
                              </span>
                              <span className="text-orange-400 font-bold group-hover:translate-x-0.5 transition-transform flex items-center gap-0.5">
                                Select <ArrowRight className="h-3 w-3" />
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <EmptyState
              icon={<Sparkles className="h-6 w-6" />}
              title="No track selected"
              description="Select a track from the library to inspect and run Smart Identification."
            />
          )}
        </div>
      </div>
    </PageShell>
  );
}
