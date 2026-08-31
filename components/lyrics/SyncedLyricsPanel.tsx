'use client';

import React, { useEffect, useRef } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Sparkles, Mic2, Music, RefreshCw, Volume2 } from 'lucide-react';

interface SyncedLyricsPanelProps {
  compact?: boolean;
}

export function SyncedLyricsPanel({ compact = false }: SyncedLyricsPanelProps) {
  const [{ currentTrack, activeLyricIndex, isAiProcessing }, actions] = usePlayerStore((s) => ({
    currentTrack: s.currentTrack,
    activeLyricIndex: s.activeLyricIndex,
    isAiProcessing: s.isAiProcessing,
  }));
  const activeLineRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const lyrics = currentTrack?.parsedLyrics || [];

  // Auto-scroll lyrics smoothly to keep active line centered
  useEffect(() => {
    if (activeLineRef.current && containerRef.current) {
      activeLineRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [activeLyricIndex]);

  const handleLineClick = (timeMs: number) => {
    actions.seekTo(timeMs / 1000);
  };

  const handleFetchLyrics = () => {
    if (currentTrack) {
      actions.fetchSyncedLyricsWithAI(currentTrack.id).catch(console.warn);
    }
  };

  if (!currentTrack) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center text-slate-500">
        <Music className="h-10 w-10 mb-2 opacity-40" />
        <p className="text-sm font-medium">Select a track to view synchronized lyrics</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Panel Header */}
      <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3 bg-slate-950/40">
        <div className="flex items-center gap-2">
          <Mic2 className="h-4 w-4 text-orange-400" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
            Synced Karaoke Lyrics
          </h3>
        </div>

        <button
          onClick={handleFetchLyrics}
          disabled={isAiProcessing}
          title="Regenerate or Fetch Synchronized Lyrics with AI"
          className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-orange-400 hover:bg-slate-800 transition-all disabled:opacity-50"
        >
          <Sparkles className={`h-3 w-3 ${isAiProcessing ? 'animate-spin' : ''}`} />
          <span>AI Sync</span>
        </button>
      </div>

      {/* Lyrics Scrollable Area */}
      <div
        ref={containerRef}
        className="flex-1 overflow-y-auto px-4 py-6 space-y-4 scroll-smooth"
      >
        {lyrics.length > 0 ? (
          lyrics.map((line, idx) => {
            const isActive = idx === activeLyricIndex;
            const isPast = idx < activeLyricIndex;

            return (
              <div
                key={`${line.timeMs}-${idx}`}
                ref={isActive ? activeLineRef : null}
                onClick={() => handleLineClick(line.timeMs)}
                className={`cursor-pointer transition-all duration-300 rounded-xl px-3 py-2 text-left ${
                  isActive
                    ? 'bg-gradient-to-r from-orange-500/20 via-rose-500/15 to-pink-500/10 border-l-4 border-orange-400 scale-[1.02] shadow-lg shadow-orange-500/10'
                    : isPast
                    ? 'text-slate-500 hover:text-slate-300 opacity-70'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p
                    className={`font-semibold tracking-wide transition-all ${
                      isActive
                        ? 'text-base sm:text-lg font-black text-transparent bg-clip-text bg-gradient-to-r from-orange-300 via-rose-300 to-pink-300 leading-snug'
                        : 'text-xs sm:text-sm font-medium leading-relaxed'
                    }`}
                  >
                    {line.text}
                  </p>
                  <span className="text-[10px] font-mono text-slate-600 shrink-0">
                    {Math.floor(line.timeMs / 60000)}:
                    {Math.floor((line.timeMs % 60000) / 1000)
                      .toString()
                      .padStart(2, '0')}
                  </span>
                </div>
              </div>
            );
          })
        ) : (
          <div className="flex flex-col items-center justify-center h-48 text-center space-y-3">
            <p className="text-xs text-slate-400">No synchronized lyrics loaded for this track.</p>
            <button
              onClick={handleFetchLyrics}
              disabled={isAiProcessing}
              className="flex items-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 px-3.5 py-1.5 text-xs font-bold text-slate-950 shadow-lg shadow-orange-500/20"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Generate .LRC Lyrics with AI
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
