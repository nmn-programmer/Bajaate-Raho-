'use client';

/*
 * Render the Offline Vault View interface in the workspace screens area.
 * Show this component’s content and handle its user actions.
 * Used by `lib/nav/viewLoaders.ts`; imports `lib/store/playerStore.ts`, `lib/toast.ts`.
 */

import React, { useState, useMemo, useCallback } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { notify } from '@/lib/toast';
import { VirtualizedTrackList, BatchSelectionDock, Button, IconButton, EmptyState, uiTokens, PageShell, PageHeader, Checkbox } from '@/components/ui';
import { animIndex } from '@/lib/motion/stagger';
import {
  Download,
  Trash2,
  Play,
  HardDrive,
  CheckCircle2,
  Smartphone,
  WifiOff,
  FolderPlus,
  ListPlus,
  Check,
} from 'lucide-react';

export function OfflineVaultView() {
  const [{ tracks, cachedOfflineTrackIds, currentTrack, isPlaying, selection }, actions] = usePlayerStore((s) => ({
    tracks: s.tracks,
    cachedOfflineTrackIds: s.cachedOfflineTrackIds,
    currentTrack: s.currentTrack,
    isPlaying: s.isPlaying,
    selection: s.selection,
  }));

  const selectedTrackIds = useMemo(
    () => (selection.scope === 'offline' ? selection.ids : []),
    [selection]
  );

  const cachedTracks = useMemo(
    () => tracks.filter((t) => cachedOfflineTrackIds.includes(t.id)),
    [tracks, cachedOfflineTrackIds]
  );

  const approxCacheMb = ((cachedTracks.length * 8.4) || 0).toFixed(1);
  const cacheQuotaMb = 2048; // Standard 2GB indexedDB quota baseline
  const storageFillRatio = Math.min(1, Math.max(0.04, Number(approxCacheMb) / cacheQuotaMb));

  const handlePlayAllOffline = () => {
    if (cachedTracks.length === 0) {
      notify.info('No offline tracks cached', 'Cache songs to play without network');
      return;
    }
    actions.playTrack(cachedTracks[0], cachedTracks);
    notify.success('Playing offline vault tracks');
  };

  const handleClearAllOffline = async () => {
    if (cachedTracks.length === 0) return;
    for (const track of cachedTracks) {
      await actions.removeTrackOffline(track.id);
    }
    actions.selectionClear();
    notify.info('Cleared offline vault cache');
  };

  const handleToggleSelectAll = useCallback(() => {
    if (selectedTrackIds.length === cachedTracks.length) {
      actions.selectionClear();
    } else {
      actions.selectionSelectAll('offline', cachedTracks.map((t) => t.id));
    }
  }, [selectedTrackIds.length, cachedTracks, actions]);

  const selectedTracks = useMemo(
    () => cachedTracks.filter((t) => selectedTrackIds.includes(t.id)),
    [cachedTracks, selectedTrackIds]
  );

  const isAllSelectedFavorites = useMemo(
    () => selectedTracks.length > 0 && selectedTracks.every((t) => Boolean(t.isFavorite)),
    [selectedTracks]
  );

  const handleBatchPlay = () => {
    if (selectedTracks.length === 0) return;
    actions.playTrack(selectedTracks[0], selectedTracks);
    notify.success(`Playing ${selectedTracks.length} selected track${selectedTracks.length > 1 ? 's' : ''}`);
    actions.selectionClear();
  };

  const handleBatchPlayNext = () => {
    if (selectedTracks.length === 0) return;
    for (let i = selectedTracks.length - 1; i >= 0; i--) {
      actions.playNext(selectedTracks[i]);
    }
    notify.success('Playing Next', `${selectedTracks.length} track${selectedTracks.length > 1 ? 's' : ''} queued next`);
    actions.selectionClear();
  };

  const handleBatchDelete = async () => {
    if (selectedTrackIds.length === 0) return;
    await actions.removeBatchTracksOffline(selectedTrackIds);
    actions.selectionClear();
  };

  const handleBatchEnqueue = () => {
    if (selectedTracks.length === 0) return;
    actions.addToQueue(selectedTracks);
    notify.success(`Enqueued ${selectedTracks.length} offline tracks`);
    actions.selectionClear();
  };

  const handleBatchAddToPlaylist = () => {
    if (selectedTrackIds.length === 0) return;
    actions.openAddToPlaylistModal(selectedTrackIds);
    actions.selectionClear();
  };

  const handleBatchRemoveFromPlaylist = () => {
    if (selectedTrackIds.length === 0) return;
    actions.openRemoveFromPlaylistsModal(selectedTrackIds);
  };

  const handleBatchToggleFavorite = async () => {
    if (selectedTrackIds.length === 0) return;
    await actions.batchToggleFavorites(selectedTrackIds, !isAllSelectedFavorites);
    actions.selectionClear();
  };

  const handleBatchTag = () => {
    if (selectedTrackIds.length === 0) return;
    actions.setSelectedTaggingTracks(selectedTrackIds);
    actions.setActiveTab('tagging');
    actions.selectionClear();
  };

  return (
    <PageShell className={uiTokens.spacing.sectionGap}>
      {/* Header Info */}
      <PageHeader
        variant="hero"
        data-anim="card"
        style={animIndex(0)}
        kicker={
          <>
            <Download className="h-4 w-4 text-emerald-400" />
            <span className="text-emerald-400">Offline Audio Repository</span>
          </>
        }
        title="Offline Audio Vault"
        subtitle="Audio blobs, high-resolution artwork, and synchronized lyrics stored persistently in IndexedDB on your device for zero-network offline playback."
        actions={
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-center">
              <span className="block text-xl font-extrabold text-emerald-400 font-mono tabular-nums">
                {cachedTracks.length} Songs
              </span>
              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                ~{approxCacheMb} MB Stored
              </span>
            </div>

            {cachedTracks.length > 0 && (
              <Button
                variant="primary"
                size="md"
                onClick={handlePlayAllOffline}
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Play Vault</span>
              </Button>
            )}
          </div>
        }
      >
        {/* Storage Meter Bar (T13c.5) */}
        <div className="max-w-md">
          <div className="flex justify-between text-2xs font-mono text-slate-400 mb-1 tabular-nums">
            <span>IndexedDB Storage Capacity</span>
            <span className="text-emerald-400 font-bold">{approxCacheMb} MB / {cacheQuotaMb} MB</span>
          </div>
          <div className="w-full bg-slate-900/90 rounded-full h-2 overflow-hidden border border-slate-800">
            <div
              data-anim="meter"
              className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full origin-left"
              style={{
                '--fill': storageFillRatio,
                transform: `scaleX(${storageFillRatio})`,
              } as React.CSSProperties}
            />
          </div>
        </div>
      </PageHeader>

      {/* PWA Installation & Offline Guide Banner */}
      <div data-anim="card" style={animIndex(1)} className="rounded-2xl border border-orange-500/30 bg-gradient-to-r from-orange-950/30 to-slate-900/60 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400 border border-orange-500/40">
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Install Bajaate Raho! as a Standalone PWA</h3>
            <p className="text-xs text-slate-300 mt-0.5">
              Add to Home Screen on your smartphone or desktop for full-screen audio playback, lock-screen media controls, and offline listening.
            </p>
          </div>
        </div>

        <Button
          variant="accent"
          size="sm"
          onClick={() =>
            notify.info(
              'How to install PWA',
              'On iOS Safari: Tap Share -> Add to Home Screen. On Chrome / Desktop: Tap Menu -> Install app.'
            )
          }
        >
          Install Instructions
        </Button>
      </div>

      {/* Batch Action Dock */}
      <BatchSelectionDock
        selectedCount={selectedTrackIds.length}
        totalCount={cachedTracks.length}
        isAllSelected={cachedTracks.length > 0 && selectedTrackIds.length === cachedTracks.length}
        onToggleSelectAll={handleToggleSelectAll}
        onPlay={handleBatchPlay}
        onPlayNext={handleBatchPlayNext}
        onAddToPlaylist={handleBatchAddToPlaylist}
        onRemoveFromPlaylist={handleBatchRemoveFromPlaylist}
        onToggleFavorite={handleBatchToggleFavorite}
        isAllFavorited={isAllSelectedFavorites}
        onTag={handleBatchTag}
        onEnqueue={handleBatchEnqueue}
        onRemoveOffline={handleBatchDelete}
        offlineCachedCount={selectedTrackIds.length}
        onClearSelection={() => actions.selectionClear()}
      />

      {/* Cached Tracks List */}
      <div className={`${uiTokens.surfaces.panel} space-y-3`}>
        <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase tracking-wider pb-2 border-b border-slate-800/80">
          <div className="flex items-center gap-2">
            <Checkbox
              checked={cachedTracks.length > 0 && selectedTrackIds.length === cachedTracks.length}
              onCheckedChange={() => handleToggleSelectAll()}
              aria-label="Select all offline tracks"
            />
            <span>Cached Offline Tracks ({cachedTracks.length})</span>
          </div>
          {cachedTracks.length > 0 && (
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={handleClearAllOffline}
              leftIcon={<Trash2 className="h-3.5 w-3.5" />}
              className="text-rose-400 hover:text-rose-300"
            >
              <span>Purge Offline Storage</span>
            </Button>
          )}
        </div>

        {cachedTracks.length > 0 ? (
          <VirtualizedTrackList
            tracks={cachedTracks}
            currentTrackId={currentTrack?.id}
            isPlaying={isPlaying}
            maxHeight="65vh"
            itemHeight={56}
            onSelectTrack={(track) => actions.playTrack(track, cachedTracks)}
            rightAction={(track) => (
              <div className="flex items-center gap-2">
                <Checkbox
                  checked={selectedTrackIds.includes(track.id)}
                  onCheckedChange={() => actions.selectionToggle('offline', track.id)}
                  aria-label={`Select ${track.title}`}
                />
                <span className="hidden sm:flex items-center gap-1 text-2xs font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-lg border border-emerald-500/20">
                  <CheckCircle2 className="h-3 w-3" /> VAULT
                </span>
                <IconButton
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Remove ${track.title} from offline cache`}
                  tooltip="Remove from offline cache"
                  onClick={(e) => {
                    e.stopPropagation();
                    actions.removeTrackOffline(track.id);
                    notify.info('Track removed from offline cache');
                  }}
                  className="text-slate-500 hover:text-rose-400"
                  icon={<Trash2 className="h-4 w-4" />}
                />
              </div>
            )}
          />
        ) : (
          <EmptyState
            icon={<WifiOff className="h-6 w-6" />}
            title="No tracks saved in offline vault"
            description="Tap the download button on any song in your library, playlists, or artist profiles to store it in IndexedDB for internet-free playback."
          />
        )}
      </div>
    </PageShell>
  );
}
