'use client';

/*
 * Render the OLEDZen Player interface in the music playback area.
 * Show this component’s content and handle its user actions.
 * Used by `app/page.tsx`; imports `lib/store/playerStore.ts`.
 */

import React from 'react';
import { Play, Pause, Volume2, VolumeX, Maximize2 } from 'lucide-react';
import { usePlayerStore } from '@/lib/store/playerStore';

export function OLEDZenPlayer() {
  const [{ currentTrack, isPlaying, isMuted }, actions] = usePlayerStore((s) => ({
    currentTrack: s.currentTrack,
    isPlaying: s.isPlaying,
    isMuted: s.isMuted,
  }));

  // Keep the OLED overlay's white text white in light mode too.
  return (
    <main
      role="main"
      aria-label="Background Mode minimal OLED player"
      className="fixed inset-0 z-50 flex flex-col justify-between p-6 sm:p-10 select-none text-white font-sans"
      style={{ backgroundColor: '#000000', '--color-white': '#ffffff' } as React.CSSProperties}
    >
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className={`inline-flex h-2.5 w-2.5 shrink-0 rounded-full ${
              isPlaying ? 'bg-emerald-400' : 'bg-white/30'
            }`}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-400 block truncate">
              Background Mode
            </span>
            <p className="text-2xs text-white/40 truncate">
              Workspace UI unmounted • Minimum CPU &amp; RAM
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => actions.toggleBackgroundMode(false)}
          className="focus-ring inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
        >
          <Maximize2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          <span>Exit Background Mode (Z)</span>
        </button>
      </header>

      {/* Center Minimalist Track Card */}
      <section className="my-auto flex flex-col items-center text-center max-w-xl mx-auto px-4 w-full space-y-5">
        {currentTrack ? (
          <>
            <div className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-2xs font-mono uppercase tracking-wider text-white/60">
              <span>{isPlaying ? 'Now Playing' : 'Paused'}</span>
            </div>

            <div className="space-y-2 w-full">
              <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white truncate">
                {currentTrack.title}
              </h1>
              <p className="text-sm sm:text-base font-medium text-white/65 truncate">
                {currentTrack.artist}
                {currentTrack.album ? (
                  <span className="text-white/35"> • {currentTrack.album}</span>
                ) : null}
              </p>
            </div>
          </>
        ) : (
          <div className="space-y-1.5">
            <h1 className="text-xl sm:text-2xl font-bold text-white/80">No Track Selected</h1>
            <p className="text-xs text-white/40">
              Press Z or Exit Background Mode to pick a song from your library.
            </p>
          </div>
        )}

        {/* Lightweight Static Controls */}
        <div className="flex items-center justify-center gap-4 pt-2">
          <button
            type="button"
            onClick={() => actions.togglePlayPause()}
            disabled={!currentTrack}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            className="focus-ring flex h-14 w-14 items-center justify-center rounded-full border border-emerald-400 bg-emerald-500 text-black hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            {isPlaying ? (
              <Pause className="h-6 w-6 fill-black" aria-hidden="true" />
            ) : (
              <Play className="h-6 w-6 fill-black ml-0.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => actions.toggleMute()}
            aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
            title={isMuted ? 'Unmute (M)' : 'Mute (M)'}
            className="focus-ring flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/75 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            {isMuted ? (
              <VolumeX className="h-4.5 w-4.5 text-rose-400" aria-hidden="true" />
            ) : (
              <Volume2 className="h-4.5 w-4.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-white/10 pt-3 flex items-center justify-between text-2xs font-mono text-white/35">
        <span>OLED PURE BLACK</span>
        <span>Press Z or Esc to restore UI</span>
      </footer>
    </main>
  );
}
