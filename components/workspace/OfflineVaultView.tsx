'use client';

import React from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import {
  Download,
  Trash2,
  Play,
  HardDrive,
  CheckCircle2,
  Smartphone,
  WifiOff,
  Sparkles,
} from 'lucide-react';

export function OfflineVaultView() {
  const [state, actions] = usePlayerStore();

  const cachedTracks = state.tracks.filter((t) =>
    state.cachedOfflineTrackIds.includes(t.id)
  );

  const approxCacheMb = ((cachedTracks.length * 8.4) || 0).toFixed(1);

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
          onClick={() => alert('To install on Mobile: tap Share (iOS Safari) or Chrome Menu -> Add to Home screen.')}
          className="rounded-xl bg-gradient-to-r from-orange-500 to-rose-500 hover:from-orange-600 hover:to-rose-600 px-4 py-2 text-xs font-bold text-white shadow-md active:scale-95 transition-all whitespace-nowrap"
        >
          Install PWA
        </button>
      </div>

      {/* Cached Tracks List */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 space-y-3">
        <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase tracking-wider">
          <span>Cached Offline Tracks ({cachedTracks.length})</span>
          <span>Actions</span>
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
                      actions.toggleTrackOffline(track);
                    }}
                    title="Remove from Offline Vault"
                    className="p-1.5 text-slate-500 hover:text-rose-400 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center text-slate-500 text-xs">
            <WifiOff className="h-8 w-8 mx-auto mb-2 opacity-40 text-orange-400" />
            <p>No tracks downloaded to offline vault yet.</p>
            <p className="mt-1 text-slate-600">
              Click the download icon on any track in your library to make it available without an internet connection.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
