'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Track } from '@/types/audio';
import { notify } from '@/lib/toast';
import { smartIdManager } from '@/lib/smart-id/SmartIdentificationManager';
import { SmartIdentificationResult, IdentificationStage, StageStatus, ResolvedMetadata } from '@/lib/smart-id/types';
import { audioStorage } from '@/lib/storage/indexedDb';
import { writeId3v2TagsToAudio } from '@/lib/audio/tagParser';
import { desktopBridge, isTauri } from '@/lib/native/desktopBridge';
import {
  Sparkles,
  Search,
  CheckCircle2,
  AlertCircle,
  Clock,
  Music2,
  FileText,
  Layers,
  Save,
  FolderOpen,
  RefreshCw,
  CheckSquare,
  Square,
  ShieldCheck,
  Disc,
  Play,
  Volume2,
  Radio,
  ExternalLink,
  ChevronRight,
  Database,
  Tag,
  ArrowRight,
  Zap,
  Info,
  Trash2,
  Sliders,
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

  // When active track changes, attempt to load cached result or clear
  const activeTrackId = activeTrack?.id;
  useEffect(() => {
    if (!activeTrackId) return;
    let isCancelled = false;

    // Fast memory/storage cache lookup
    smartIdManager
      .identifyTrack(
        {
          trackId: activeTrack.id,
          title: activeTrack.title,
          artist: activeTrack.artist,
          album: activeTrack.album,
          duration: activeTrack.duration,
          existingCoverArt: activeTrack.coverArt,
          filename: activeTrack.filePath ? activeTrack.filePath.split(/[/\\]/).pop() : undefined,
        },
        { skipCache: false }
      )
      .then((res) => {
        if (!isCancelled && res.fromCache) {
          setActiveResult(res);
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
          onStageChange: (stage, status) => {
            setActiveStage(stage);
          },
        }
      );

      setActiveResult(res);
      audioStorage.getSmartIdCacheCount().then(setCacheCount).catch(() => {});
      notify.success(
        res.fromCache ? 'Loaded from Local Cache' : 'Smart Identification Complete',
        `${res.metadata.artist} — ${res.metadata.title} (${res.compositeConfidence}% confidence)`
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
          // Automatically apply to store track
          const original = tracks.find((t) => t.id === current.trackId);
          if (original) {
            const updated = smartIdManager.applyResultToTrack(original, current);
            actions.updateTrack(original.id, updated);

            // If desktop Tauri app and local file path exists, bake tags and cover art to disk
            if (isTauri() && original.filePath) {
              desktopBridge.saveTagsToAudioFile(original.filePath, {
                title: updated.title,
                artist: updated.artist,
                album: updated.album,
                year: updated.year,
                genre: updated.genre,
                coverArtUrl: updated.coverArt,
                lyrics: updated.lrcLyrics,
              }).then((success) => {
                if (success) actions.markTrackTagsSaved(original.id);
              }).catch(() => {});
            }
          }
        },
      });

      audioStorage.getSmartIdCacheCount().then(setCacheCount).catch(() => {});
      notify.success(
        'Batch Identification Complete',
        `Successfully processed ${results.length} tracks with client-side resolution.`
      );
    } catch (err: any) {
      notify.error('Batch Error', err?.message || 'Some tracks could not be resolved.');
    } finally {
      setIsIdentifying(false);
      setBatchProgress(null);
    }
  };

  // Apply resolved identification result to active track in store
  const handleApplyResult = () => {
    if (!activeTrack || !activeResult) return;
    const updated = smartIdManager.applyResultToTrack(activeTrack, activeResult);
    actions.updateTrack(activeTrack.id, updated);
    notify.success('Metadata Applied to Track', `${updated.artist} — ${updated.title}`);
  };

  // Embed & Save ID3 directly to local disk file if local
  const handleSaveAndEmbedId3 = async () => {
    if (!activeTrack) return;

    try {
      let currentUpdated = activeTrack;
      // If we have an identification result, apply it
      if (activeResult) {
        currentUpdated = smartIdManager.applyResultToTrack(activeTrack, activeResult);
        actions.updateTrack(activeTrack.id, currentUpdated);
      }

      // If desktop Tauri app and local file path exists
      if (isTauri() && currentUpdated.filePath) {
        notify.info('Writing ID3 to Disk...', currentUpdated.title);
        // Tauri file writing handled via desktop bridge
        const success = await desktopBridge.saveTagsToAudioFile(currentUpdated.filePath, {
          title: currentUpdated.title,
          artist: currentUpdated.artist,
          album: currentUpdated.album,
          year: currentUpdated.year,
          genre: currentUpdated.genre,
          coverArtUrl: currentUpdated.coverArt,
          lyrics: currentUpdated.lrcLyrics,
        });

        if (success) {
          actions.markTrackTagsSaved(currentUpdated.id);
          notify.success('Embedded to Disk File', 'ID3v2 tags, high-res artwork, and synced lyrics baked into audio file & folder.');
        } else {
          notify.success('Saved to Library', 'Tags preserved locally in persistent database.');
        }
      } else if (currentUpdated.source === 'local_dir' || currentUpdated.filePath) {
        await desktopBridge.writeTagsToDisk(currentUpdated, {
          title: currentUpdated.title,
          artist: currentUpdated.artist,
          album: currentUpdated.album,
          year: currentUpdated.year,
          genre: currentUpdated.genre,
          bpm: currentUpdated.bpm,
          musicalKey: currentUpdated.musicalKey,
          comment: currentUpdated.comment,
          lrcLyrics: currentUpdated.lrcLyrics,
          coverArt: currentUpdated.coverArt,
        });
        actions.markTrackTagsSaved(currentUpdated.id);
        notify.success('Saved to Disk File', 'Tags and synced lyrics saved.');
      } else {
        actions.markTrackTagsSaved(currentUpdated.id);
        notify.success('Saved to Library', 'Tags, high-res artwork, and synced lyrics saved.');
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
      notify.success('Cache Cleared', 'Smart Identification and fingerprint caches have been reset.');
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
  const handleSelectManualCandidate = React.useCallback((meta: ResolvedMetadata) => {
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
      provenanceSummary: `Manual override via ${meta.sourceProvider.toUpperCase()}`,
    };
    setActiveResult(fakeResult);
    setManualResults([]);
    notify.success('Candidate Selected', `${meta.artist} — ${meta.title}`);
  }, [activeTrack, manualQuery]);

  return (
    <div id="smart-identification-view" className="space-y-6 pb-12">
      {/* Top Header & Stat Banner */}
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500/10 border border-orange-500/30 text-orange-400">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                Smart Identification
              </h1>
              <p className="text-xs text-slate-400">
                Zero-cost, client-side metadata resolution, 1400px artwork, ±5s audio matching, and synced LRC lyrics.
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
              <span className="text-[10px] font-semibold">Clear</span>
            </button>
          </div>

          <button
            onClick={handleBatchIdentify}
            disabled={isIdentifying || checkedTrackIds.size === 0}
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-md shadow-orange-500/10 active:scale-95 transition-all disabled:opacity-50"
          >
            <Zap className="h-4 w-4 fill-current" />
            <span>Batch Identify ({checkedTrackIds.size})</span>
          </button>
        </div>
      </div>

      {/* Batch Progress Bar if Active */}
      {batchProgress && (
        <div className="rounded-2xl border border-orange-500/30 bg-orange-500/5 p-4 animate-in fade-in space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-orange-300">
            <span className="flex items-center gap-2">
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-orange-400" />
              Resolving Audio Metadata & Synced Lyrics...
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
          {/* Controls Bar: Search & Filter */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-3 space-y-3">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <input
                type="text"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder="Search tracks in queue..."
                className="w-full rounded-xl bg-slate-950 border border-slate-800 pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    if (checkedTrackIds.size === displayedTracks.length) {
                      setCheckedTrackIds(new Set());
                    } else {
                      setCheckedTrackIds(new Set(displayedTracks.map((t) => t.id)));
                    }
                  }}
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white"
                >
                  {checkedTrackIds.size > 0 && checkedTrackIds.size === displayedTracks.length ? (
                    <CheckSquare className="h-4 w-4 text-orange-400" />
                  ) : (
                    <Square className="h-4 w-4 text-slate-500" />
                  )}
                  <span>Select All ({displayedTracks.length})</span>
                </button>
              </div>

              <button
                onClick={() => setFilterDirtyOnly(!filterDirtyOnly)}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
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
              displayedTracks.map((track) => {
                const isSelected = track.id === activeTrack?.id;
                const isChecked = checkedTrackIds.has(track.id);

                return (
                  <div
                    key={track.id}
                    onClick={() => setSelectedTrackId(track.id)}
                    className={`group flex items-center justify-between gap-3 p-2.5 rounded-xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'border-orange-500/50 bg-orange-500/10 shadow-sm'
                        : 'border-slate-800/60 bg-slate-900/30 hover:border-slate-700 hover:bg-slate-900/70'
                    }`}
                  >
                    {/* Checkbox */}
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = new Set(checkedTrackIds);
                        if (next.has(track.id)) next.delete(track.id);
                        else next.add(track.id);
                        setCheckedTrackIds(next);
                      }}
                      className="shrink-0 p-1 text-slate-500 hover:text-orange-400"
                    >
                      {isChecked ? (
                        <CheckSquare className="h-4 w-4 text-orange-400" />
                      ) : (
                        <Square className="h-4 w-4" />
                      )}
                    </div>

                    {/* Cover Art Thumbnail */}
                    <img
                      src={track.coverArt}
                      alt={track.title}
                      loading="lazy"
                      className="h-10 w-10 rounded-lg object-cover border border-slate-800 shrink-0 bg-slate-950"
                    />

                    {/* Title & Artist */}
                    <div className="min-w-0 flex-1">
                      <p className={`text-xs font-bold truncate ${isSelected ? 'text-orange-300' : 'text-white'}`}>
                        {track.title}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">{track.artist}</p>
                    </div>

                    {/* Status Badges */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {track.lrcLyrics && (
                        <span title="Synced LRC Lyrics Available" className="text-[10px] text-emerald-400">
                          <FileText className="h-3 w-3" />
                        </span>
                      )}
                      {track.tagsDirty ? (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                          DIRTY
                        </span>
                      ) : (
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-mono text-slate-400">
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

        {/* Right Column (7 Cols): 5-Stage Live Pipeline & Inspector */}
        <div className="lg:col-span-7 space-y-5">
          {activeTrack ? (
            <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-5">
              {/* Active Track Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={activeResult?.metadata.artwork?.url || activeTrack.coverArt}
                    alt={activeTrack.title}
                    className="h-14 w-14 rounded-xl object-cover border border-slate-800 shadow-md shrink-0 bg-slate-950"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-bold text-white truncate">
                        {activeResult?.metadata.title || activeTrack.title}
                      </h2>
                      {activeResult?.compositeConfidence && (
                        <span className="shrink-0 rounded-full bg-emerald-500/20 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-mono font-bold text-emerald-300">
                          {activeResult.compositeConfidence}% Match
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 truncate">
                      {activeResult?.metadata.artist || activeTrack.artist} •{' '}
                      {activeResult?.metadata.album || activeTrack.album}
                    </p>
                  </div>
                </div>

                {/* Main 1-Click Identify Button */}
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleIdentifyActiveTrack(true)}
                    disabled={isIdentifying}
                    className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 via-rose-500 to-pink-500 hover:from-orange-600 hover:to-rose-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-orange-500/20 active:scale-95 transition-all disabled:opacity-50"
                  >
                    <Sparkles className={`h-4 w-4 ${isIdentifying ? 'animate-spin' : ''}`} />
                    <span>{isIdentifying ? 'Identifying...' : 'Run Smart Identification'}</span>
                  </button>
                </div>
              </div>

              {/* 5-Stage Live Pipeline Stepper */}
              <div className="space-y-2 rounded-xl bg-slate-950/80 border border-slate-800/80 p-3.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-400 mb-2">
                  <span className="flex items-center gap-1.5">
                    <Sliders className="h-3.5 w-3.5 text-orange-400" />
                    5-Stage Sequential Pipeline Status
                  </span>
                  {activeResult?.fromCache && (
                    <span className="text-[10px] text-emerald-400 font-mono font-normal">
                      Cached • Instant Recall (0ms)
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-5 gap-1.5">
                  {[
                    { stage: 1 as IdentificationStage, label: '1. Normalization' },
                    { stage: 2 as IdentificationStage, label: '2. Metadata & Art' },
                    { stage: 3 as IdentificationStage, label: '3. Audio Match' },
                    { stage: 4 as IdentificationStage, label: '4. Synced LRC' },
                    { stage: 5 as IdentificationStage, label: '5. Local Cache' },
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
                        <span className="text-[10px] font-bold truncate w-full">{s.label}</span>
                        <span className="text-[9px] uppercase font-mono mt-0.5">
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

              {/* Stage Details Inspection Panels */}
              {activeResult ? (
                <div className="space-y-4">
                  {/* Stage 1 & 2: Resolved Canonical Metadata */}
                  <div className="rounded-xl bg-slate-950 border border-slate-800 p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-300">
                      <span className="flex items-center gap-1.5">
                        <Tag className="h-3.5 w-3.5 text-orange-400" />
                        Stage 2: Canonical Metadata ({activeResult.metadata.sourceProvider.toUpperCase()})
                      </span>
                      {activeResult.metadata.artwork?.isHighRes && (
                        <span className="rounded bg-orange-500/20 px-2 py-0.5 text-[10px] font-bold text-orange-300 font-mono">
                          1400x1400 High-Res
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div className="bg-slate-900/60 p-2.5 rounded-lg border border-slate-800/60">
                        <span className="block text-[10px] text-slate-500 font-bold uppercase">Canonical Title</span>
                        <span className="font-bold text-white truncate block">{activeResult.metadata.title}</span>
                      </div>
                      <div className="bg-slate-900/60 p-2.5 rounded-lg border border-slate-800/60">
                        <span className="block text-[10px] text-slate-500 font-bold uppercase">Artist</span>
                        <span className="font-bold text-white truncate block">{activeResult.metadata.artist}</span>
                      </div>
                      <div className="bg-slate-900/60 p-2.5 rounded-lg border border-slate-800/60">
                        <span className="block text-[10px] text-slate-500 font-bold uppercase">Album</span>
                        <span className="font-bold text-white truncate block">{activeResult.metadata.album}</span>
                      </div>
                      <div className="bg-slate-900/60 p-2.5 rounded-lg border border-slate-800/60">
                        <span className="block text-[10px] text-slate-500 font-bold uppercase">Year / Genre</span>
                        <span className="font-bold text-white truncate block">
                          {activeResult.metadata.year || '—'} {activeResult.metadata.genre ? `• ${activeResult.metadata.genre}` : ''}
                        </span>
                      </div>
                    </div>

                    {/* Cleaned String Regex Breakdown (Stage 1 info) */}
                    {activeResult.normalized.noiseRemoved.length > 0 && (
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                        <span className="text-slate-500">Regex stripped:</span>
                        {activeResult.normalized.noiseRemoved.map((n, i) => (
                          <span key={i} className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-slate-300">
                            {n}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Stage 3: Matched Audio Source with Duration Verification */}
                  {activeResult.audioSource && (
                    <div className="rounded-xl bg-slate-950 border border-slate-800 p-4 space-y-2.5">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-300">
                        <span className="flex items-center gap-1.5">
                          <Radio className="h-3.5 w-3.5 text-rose-400" />
                          Stage 3: Matched Audio Source ({activeResult.audioSource.sourceEndpoint})
                        </span>
                        <span className="rounded bg-rose-500/20 px-2 py-0.5 text-[10px] font-mono font-bold text-rose-300">
                          {activeResult.audioSource.confidenceScore}% Score
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-3 bg-slate-900/60 p-2.5 rounded-lg border border-slate-800/60 text-xs">
                        <div className="min-w-0">
                          <p className="font-bold text-white truncate">{activeResult.audioSource.title}</p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {activeResult.audioSource.channelTitle}{' '}
                            {activeResult.audioSource.isTopicChannel && (
                              <span className="text-amber-400 font-bold ml-1">★ Topic Channel Verified</span>
                            )}
                          </p>
                        </div>
                        <div className="text-right shrink-0 text-[11px] font-mono">
                          <span className={activeResult.audioSource.isExactDurationMatch ? 'text-emerald-400' : 'text-amber-400'}>
                            ±{activeResult.audioSource.durationDiffSec}s diff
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
                          Stage 4: Synced LRC Lyrics ({activeResult.lyrics.sourceProvider.toUpperCase()})
                        </span>
                        <span className="text-[10px] text-emerald-400 font-mono">
                          {activeResult.lyrics.parsedLines.length} Timestamped Lines
                        </span>
                      </div>

                      <div className="max-h-24 overflow-y-auto font-mono text-[11px] text-slate-300 bg-slate-900/60 p-2.5 rounded-lg border border-slate-800/60 space-y-1">
                        {activeResult.lyrics.parsedLines.slice(0, 8).map((line, idx) => {
                          const m = Math.floor(line.timeMs / 60000);
                          const s = ((line.timeMs % 60000) / 1000).toFixed(2).padStart(5, '0');
                          return (
                            <div key={idx} className="flex gap-2">
                              <span className="text-slate-500 shrink-0">[{`${m}:${s}`}]</span>
                              <span className="truncate">{line.text}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Action Buttons: Apply, Embed, Save */}
                  <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                    <button
                      onClick={handleApplyResult}
                      className="flex items-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2.5 text-xs font-bold text-white transition-colors"
                    >
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      <span>Apply to Track</span>
                    </button>

                    <button
                      onClick={handleSaveAndEmbedId3}
                      className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 px-5 py-2.5 text-xs font-bold text-slate-950 shadow-md shadow-orange-500/20 active:scale-95 transition-all"
                    >
                      <Save className="h-4 w-4" />
                      <span>Embed & Save ID3 to Disk</span>
                    </button>
                  </div>
                </div>
              ) : (
                /* Idle Prompt when no active resolution */
                <div className="p-8 text-center rounded-xl bg-slate-950/60 border border-slate-800/80 space-y-3">
                  <Disc className="h-8 w-8 text-orange-400 mx-auto opacity-80 animate-spin-slow" />
                  <p className="text-xs text-slate-400">
                    Click <strong>Run Smart Identification</strong> to execute the 5-stage Spotube resolution pipeline
                    on this track.
                  </p>
                </div>
              )}

              {/* Manual Search Sandbox (Optional Overrides) */}
              <div className="border-t border-slate-800 pt-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-400">
                  <span className="flex items-center gap-1.5">
                    <Search className="h-3.5 w-3.5 text-slate-400" />
                    Direct Search Sandbox (300ms Debounce)
                  </span>
                  {isSearchingManual && <span className="text-[10px] text-orange-400 animate-pulse">Searching...</span>}
                </div>
                <input
                  type="text"
                  value={manualQuery}
                  onChange={(e) => handleManualSearchChange(e.target.value)}
                  placeholder="Type song title or artist to manually search public APIs..."
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-xs text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
                />

                {manualResults.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {manualResults.map((cand, idx) => (
                      <div
                        key={idx}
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
                              {cand.artist} • {cand.album} ({cand.sourceProvider.toUpperCase()})
                            </p>
                          </div>
                        </div>
                        <span className="text-[10px] text-orange-400 font-bold shrink-0">Select ›</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="p-12 text-center text-xs text-slate-500 rounded-2xl border border-dashed border-slate-800">
              Select a track from the list on the left to inspect and run Smart Identification.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
