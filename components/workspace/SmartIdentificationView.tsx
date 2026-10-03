'use client';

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
import { desktopBridge, isTauri } from '@/lib/native/desktopBridge';
import { SmartIdArtworkPicker } from './SmartIdArtworkPicker';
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

            if (isTauri() && original.filePath) {
              desktopBridge
                .saveTagsToAudioFile(original.filePath, {
                  title: updated.title,
                  artist: updated.artist,
                  album: updated.album,
                  year: updated.year,
                  genre: updated.genre,
                  coverArtUrl: updated.coverArt,
                  lyrics: updated.lrcLyrics,
                })
                .then((success) => {
                  if (success) actions.markTrackTagsSaved(original.id);
                })
                .catch(() => {});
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
      tagsDirty: true,
    };
  };

  // Apply resolved identification result to active track in store
  const handleApplyResult = () => {
    const updated = getCustomizedTrack();
    if (!updated || !activeTrack) return;
    actions.updateTrack(activeTrack.id, updated);
    notify.success('Metadata Applied to Track', `${updated.artist} — ${updated.title}`);
  };

  // Embed & Save ID3 directly to local disk file if local
  const handleSaveAndEmbedId3 = async () => {
    if (!activeTrack) return;

    try {
      const updated = getCustomizedTrack() || activeTrack;
      actions.updateTrack(activeTrack.id, updated);

      if (isTauri() && updated.filePath) {
        notify.info('Writing Tags to Disk...', updated.title);
        const success = await desktopBridge.saveTagsToAudioFile(updated.filePath, {
          title: updated.title,
          artist: updated.artist,
          album: updated.album,
          year: updated.year,
          genre: updated.genre,
          coverArtUrl: updated.coverArt,
          lyrics: updated.lrcLyrics,
        });

        if (success) {
          actions.markTrackTagsSaved(updated.id);
          notify.success('Embedded to Disk File', 'ID3v2/FLAC tags, studio artwork, and synced lyrics written directly.');
        } else {
          notify.success('Saved to Library', 'Tags preserved locally in persistent database.');
        }
      } else if (updated.source === 'local_dir' || updated.filePath) {
        await desktopBridge.writeTagsToDisk(updated, {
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
        });
        actions.markTrackTagsSaved(updated.id);
        notify.success('Saved to Disk File', 'Tags and synced lyrics saved.');
      } else {
        actions.markTrackTagsSaved(updated.id);
        notify.success('Saved to Library', 'Tags, artwork, and synced lyrics saved.');
      }
    } catch (err: any) {
      notify.error('Save Failed', err?.message || 'Could not write ID3 tags.');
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

  // Apply a manual search selection to the active track
  const handleSelectManualCandidate = useCallback((meta: ResolvedMetadata) => {
    if (!activeTrack) return;
    const now = Date.now();
    const fakeResult: SmartIdentificationResult = {
      cacheKey: 'manual-override',
      trackId: activeTrack.id,
      status: 'success',
      currentStage: 5,
      stageStatuses: { 1: 'completed', 2: 'completed', 3: 'skipped', 4: 'skipped', 5: 'completed' },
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
      audioSource: null,
      lyrics: null,
      compositeConfidence: meta.sourceConfidence,
      timestamp: now,
      fromCache: false,
      executionDurationMs: 120,
      provenanceSummary: `Manual search via ${meta.sourceProvider.toUpperCase()}`,
    };
    setActiveResult(fakeResult);
    setChosenArtwork(meta.artwork);
    setManualResults([]);
    notify.success('Candidate Selected', `${meta.artist} — ${meta.title}`);
  }, [activeTrack, manualQuery]);

  const formatSec = (sec?: number) => {
    if (!sec || sec <= 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <div id="smart-identification-view" className="relative space-y-6 pb-12">
      {/* T13c.2 — Tagging Scan Sweep Accent Line */}
      <div className="tagging-scan-sweep pointer-events-none absolute left-0 top-0 w-full h-[2px] z-50 bg-gradient-to-r from-transparent via-orange-400 to-transparent" aria-hidden="true" />

      {/* Top Header & Stat Banner */}
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500/10 border border-orange-500/30 text-orange-400">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                Smart Identification Studio
              </h1>
              <p className="text-xs text-slate-400">
                YouTube Music Innertube · Spotify Web Catalog · Apple Music 1400px Masters · LRCLIB Synced LRC
              </p>
            </div>
          </div>
        </div>

        {/* Global Stats and Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 bg-slate-900/90 border border-slate-800/90 rounded-xl px-3 py-1.5 text-xs text-slate-300 shadow-sm">
            <Database className="h-3.5 w-3.5 text-orange-400" />
            <span>Cache:</span>
            <span className="font-mono font-bold text-white">{cacheCount}</span>
            <button
              id="btn-clear-smartid-cache"
              type="button"
              onClick={handleClearCache}
              title="Clear Local Cache"
              className="flex items-center gap-1 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 rounded-md px-1.5 py-0.5 ml-1 transition-colors cursor-pointer active:scale-95"
            >
              <Trash2 className="h-3 w-3" />
              <span className="text-2xs font-semibold">Clear</span>
            </button>
          </div>

          <button
            onClick={handleBatchIdentify}
            disabled={isIdentifying || checkedTrackIds.size === 0}
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-md shadow-orange-500/10 active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
          >
            <Zap className="h-4 w-4 fill-current" />
            <span>Batch Identify ({checkedTrackIds.size})</span>
          </button>
        </div>
      </div>

      {/* Batch Progress Bar if Active */}
      {batchProgress && (
        <div className="rounded-2xl border border-orange-500/30 bg-orange-500/5 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-orange-300">
            <span className="flex items-center gap-2">
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-orange-400" />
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
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <input
                type="text"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder="Filter library tracks..."
                className="w-full rounded-xl bg-slate-950 border border-slate-800 pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
              <button
                onClick={() => {
                  if (checkedTrackIds.size === displayedTracks.length) {
                    setCheckedTrackIds(new Set());
                  } else {
                    setCheckedTrackIds(new Set(displayedTracks.map((t) => t.id)));
                  }
                }}
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
              >
                {checkedTrackIds.size > 0 && checkedTrackIds.size === displayedTracks.length ? (
                  <CheckSquare className="h-4 w-4 text-orange-400" />
                ) : (
                  <Square className="h-4 w-4 text-slate-500" />
                )}
                <span>Select All ({displayedTracks.length})</span>
              </button>

              <button
                onClick={() => setFilterDirtyOnly(!filterDirtyOnly)}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                  filterDirtyOnly
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span>Needs Tagging Only</span>
              </button>
            </div>
          </div>

          {/* Track List Items */}
          <div className="space-y-1.5 max-h-[640px] overflow-y-auto scrollbar-spotify pr-1">
            {displayedTracks.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 rounded-2xl border border-dashed border-slate-800">
                No tracks found matching filter.
              </div>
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
                        <span data-anim="badge" className="rounded bg-amber-500/20 px-1.5 py-0.5 text-2xs font-bold text-amber-300">
                          DIRTY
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

                <button
                  onClick={() => handleIdentifyActiveTrack(true)}
                  disabled={isIdentifying}
                  className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 via-rose-500 to-pink-500 hover:from-orange-600 hover:to-rose-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-orange-500/20 active:scale-95 transition-all disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <Sparkles className={`h-4 w-4 ${isIdentifying ? 'animate-spin' : ''}`} />
                  <span>{isIdentifying ? 'Identifying...' : 'Identify Track'}</span>
                </button>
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
                        <input
                          type="checkbox"
                          checked={selectedFields.title}
                          onChange={(e) => setSelectedFields({ ...selectedFields, title: e.target.checked })}
                          className="h-4 w-4 rounded border-slate-700 bg-slate-950 text-orange-500 focus:ring-0 cursor-pointer"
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
                        <input
                          type="checkbox"
                          checked={selectedFields.artist}
                          onChange={(e) => setSelectedFields({ ...selectedFields, artist: e.target.checked })}
                          className="h-4 w-4 rounded border-slate-700 bg-slate-950 text-orange-500 focus:ring-0 cursor-pointer"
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
                        <input
                          type="checkbox"
                          checked={selectedFields.album}
                          onChange={(e) => setSelectedFields({ ...selectedFields, album: e.target.checked })}
                          className="h-4 w-4 rounded border-slate-700 bg-slate-950 text-orange-500 focus:ring-0 cursor-pointer"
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
                        <input
                          type="checkbox"
                          checked={selectedFields.year}
                          onChange={(e) => setSelectedFields({ ...selectedFields, year: e.target.checked })}
                          className="h-4 w-4 rounded border-slate-700 bg-slate-950 text-orange-500 focus:ring-0 cursor-pointer"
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

                  {/* Action Buttons: Apply & Embed */}
                  <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                    <button
                      onClick={handleApplyResult}
                      className="flex items-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2.5 text-xs font-bold text-white transition-colors cursor-pointer"
                    >
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      <span>Apply to Library</span>
                    </button>

                    <button
                      onClick={handleSaveAndEmbedId3}
                      className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 px-5 py-2.5 text-xs font-bold text-slate-950 shadow-md shadow-orange-500/20 active:scale-95 transition-all cursor-pointer"
                    >
                      <Save className="h-4 w-4" />
                      <span>Embed & Save to Disk</span>
                    </button>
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
                <input
                  type="text"
                  value={manualQuery}
                  onChange={(e) => handleManualSearchChange(e.target.value)}
                  placeholder="Type song title or artist to manually query..."
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-xs text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
                />

                {manualResults.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {manualResults.map((cand) => (
                      <div
                        key={`${cand.sourceProvider}-${cand.spotifyId || cand.ytmVideoId || cand.itunesId || cand.title}`}
                        onClick={() => handleSelectManualCandidate(cand)}
                        className="flex items-center justify-between p-2 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {cand.artwork && (
                            <img
                              src={cand.artwork.url}
                              alt={cand.title}
                              className="h-8 w-8 rounded object-cover border border-slate-800"
                            />
                          )}
                          <div className="min-w-0 text-xs">
                            <p className="font-bold text-white truncate">{cand.title}</p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {cand.artist} · {cand.album} ({cand.sourceProvider.toUpperCase()})
                            </p>
                          </div>
                        </div>
                        <span className="text-2xs text-orange-400 font-bold shrink-0">Select ›</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="p-12 text-center text-xs text-slate-500 rounded-2xl border border-dashed border-slate-800">
              Select a track from the library to inspect and run Smart Identification.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
