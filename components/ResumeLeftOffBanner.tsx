'use client';

import React from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Play, X, RotateCcw, Compass } from 'lucide-react';

export function ResumeLeftOffBanner() {
  const [{ lastLeftOffSession }, actions] = usePlayerStore((s) => ({
    lastLeftOffSession: s.lastLeftOffSession,
  }));

  if (!lastLeftOffSession || lastLeftOffSession.dismissed || lastLeftOffSession.currentTime <= 2) {
    return null;
  }

  const { track, currentTime, activeTab } = lastLeftOffSession;

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const getTabLabel = (tab: string) => {
    switch (tab) {
      case 'library':
        return 'Music Library';
      case 'drives':
        return 'Remote Drives';
      case 'ai_magic':
        return 'AI Audio Lab';
      case 'tagging':
        return 'Batch Tagging';
      case 'playlists':
        return 'Playlists Vault';
      case 'equalizer':
        return '10-Band Equalizer';
      case 'keys':
        return 'API Keys Studio';
      case 'offline':
        return 'Offline Vault';
      case 'settings':
        return 'Settings';
      default:
        return 'Library';
    }
  };

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-500/40 bg-gradient-to-r from-orange-950/60 via-slate-900/90 to-rose-950/60 p-3.5 shadow-xl backdrop-blur-md animate-fadeIn transition-all">
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-tr from-orange-500 to-rose-500 text-white shadow-md shadow-orange-500/20">
          <RotateCcw className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-orange-500/20 border border-orange-500/40 px-2 py-0.5 text-[10px] font-extrabold text-orange-400 uppercase tracking-wider flex items-center gap-1">
              <Compass className="h-3 w-3" />
              Left Off Session
            </span>
            <p className="text-xs font-bold text-white truncate max-w-[180px] sm:max-w-md">
              {track.title} <span className="text-slate-400 font-normal">by {track.artist}</span>
            </p>
          </div>
          <p className="text-[11px] text-slate-300 mt-0.5 truncate">
            Ready to resume at <span className="font-mono font-bold text-orange-400">{formatTime(currentTime)}</span> in <span className="font-semibold text-slate-200">{getTabLabel(activeTab)}</span>
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
        <button
          onClick={() => actions.resumeLastLeftOff()}
          className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 via-rose-500 to-pink-500 hover:from-orange-600 hover:to-pink-600 px-4 py-2 text-xs font-black text-white shadow-lg shadow-orange-500/25 transition-all hover:scale-105 active:scale-95"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          <span>Resume Playing ({formatTime(currentTime)})</span>
        </button>

        <button
          onClick={() => actions.dismissLastLeftOffBanner()}
          className="rounded-xl p-2 text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          title="Dismiss Banner"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
