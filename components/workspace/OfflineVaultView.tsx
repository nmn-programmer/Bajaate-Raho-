'use client';

import React, { useMemo } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { notify } from '@/lib/toast';
import {
  Download,
  Trash2,
  Play,
  HardDrive,
  CheckCircle2,
  Smartphone,
  WifiOff,
} from 'lucide-react';

export function OfflineVaultView() {
  const [{ tracks, cachedOfflineTrackIds }, actions] = usePlayerStore((s) => ({
    tracks: s.tracks,
    cachedOfflineTrackIds: s.cachedOfflineTrackIds,
  }));

  const cachedTracks = useMemo(
    () => tracks.filter((t) => cachedOfflineTrackIds.includes(t.id)),
    [tracks, cachedOfflineTrackIds]
  );

  const approxCacheMb = ((cachedTracks.length * 8.4) || 0).toFixed(1);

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
    notify.info('Cleared offline vault cache');
  };

  return (
    <div className="space-y-6">
      {/* Header Info */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4">
        <div>
          <div className="flex items-center gap-2">
            <Download className="h-5 w-5 text-orange-400" />
            <h2 className="text-base font-bold text-white">IndexedDB PWA Offline Storage Vault</h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Audio blobs, artwork, and synchronized .LRC lyrics stored persistently on your device for zero-network playback.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-1.5 text-xs font-bold text-emerald-400">
            {cachedTracks.length} Offline Tracks (~{approxCacheMb} MB)
          </div>
          {cachedTracks.length > 0 && (
            <button
              onClick={handlePlayAllOffline}
              className="flex items-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 px-3 py-1.5 text-xs font-bold text-slate-950 shadow-md transition-all active:scale-95"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Play All</span>
            </button>
          )}
        </div>
      </div>

      {/* PWA Installation & Offline Guide Banner */}
      <div className="rounded-2xl border border-orange-500/30 bg-gradient-to-r from-orange-950/30 to-slate-900/60 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400 border border-orange-500/40">
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Install Bajaate Raho! as a Standalone PWA</h3>
            <p className="text-xs text-slate-300 mt-0.5">
              Add to Home Screen on your smartphone for full-screen audio playback, lock-screen media controls, and offline listening.
            </p>
          </div>
        </div>

        <button
          onClick={() =>
            notify.info(
              'How to install PWA',
              'On iOS Safari: Tap Share -> Add to Home Screen. On Chrome: Tap Menu -> Install app.'
            )
          }
          className="rounded-xl bg-gradient-to-r from-orange-500 to-rose-500 hover:from-orange-600 hover:to-rose-600 px-4 py-2 text-xs font-bold text-white shadow-md active:scale-95 transition-all whitespace-nowrap"
        >
          Install Instructions
        </button>
      </div>

      {/* Cached Tracks List */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 space-y-3">
        <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase tracking-wider">
          <span>Cached Offline Tracks ({cachedTracks.length})</span>
          {cachedTracks.length > 0 && (
            <button
              onClick={handleClearAllOffline}
              className="text-[11px] text-rose-400 hover:underline flex items-center gap-1"
            >
              <Trash2 className="h-3 w-3" />
              <span>Clear Cache</span>
            </button>
          )}
        </div>

        {cachedTracks.length > 0 ? (
          <div className="space-y-2">
            {cachedTracks.map((track) => (
              <div
                key={track.id}
                onClick={() => actions.playTrack(track, cachedTracks)}
                className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 p-3 hover:border-slate-700 hover:bg-slate-900 transition-all group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={track.coverArt}
                    alt={track.title}
                    loading="lazy"
                    decoding="async"
                    className="h-10 w-10 rounded-lg object-cover shadow"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xs sm:text-sm font-bold text-white group-hover:text-orange-400">
                      {track.title}
                    </p>
                    <p className="truncate text-[11px] text-slate-400">{track.artist}</p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                    <CheckCircle2 className="h-3 w-3" /> VAULT SAVED
                  </span>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      actions.removeTrackOffline(track.id);
                      notify.info('Track removed from offline cache');
                    }}
                    title="Remove from offline cache"
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-800 hover:text-rose-400 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center">
            <WifiOff className="mx-auto h-8 w-8 text-slate-600 mb-2" />
            <p className="text-sm font-bold text-slate-300">No tracks saved offline</p>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              Tap the download button on any song in your library or player to store it in IndexedDB for internet-free playback.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
