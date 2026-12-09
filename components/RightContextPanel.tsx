'use client';

/*
 * Render the Right Context Panel interface in the RightContextPanel.tsx area.
 * Show this component’s content and handle its user actions.
 * Used by `app/page.tsx`; imports `lib/store/playerStore.ts`, `components/lyrics/SyncedLyricsPanel.tsx`.
 */

import React, { useRef, useState } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { SyncedLyricsPanel } from '@/components/lyrics/SyncedLyricsPanel';
import { QueueList } from '@/components/queue';
import { Button, IconButton, SegmentedControl, ArtworkImage } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { openContextMenuGlobal } from '@/components/ui/UniversalContextMenu';
import { getTrackEnergyPercent } from '@/lib/audio/energy';
import { notify } from '@/lib/toast';
import type { Track } from '@/types/audio';
import {
  Heart,
  Download,
  CheckCircle,
  Zap,
  Activity,
  Key,
  HardDrive,
  ListMusic,
  Volume2,
  CornerDownRight,
  X,
  Radio,
  Music2,
  Mic2,
  PanelRightClose,
  ChevronLeft,
  Sparkles,
  Layers,
} from 'lucide-react';

export function RightContextPanel() {
  const [
    {
      currentTrack,
      cachedOfflineTrackIds,
      queue,
      isPlaying,
      isRightPanelOpen,
      rightPanelTab,
      isEndlessRadioEnabled,
      tracks,
    },
    actions,
  ] = usePlayerStore((s) => ({
    currentTrack: s.currentTrack,
    cachedOfflineTrackIds: s.cachedOfflineTrackIds,
    queue: s.queue,
    isPlaying: s.isPlaying,
    isRightPanelOpen: s.isRightPanelOpen,
    rightPanelTab: s.rightPanelTab,
    isEndlessRadioEnabled: s.isEndlessRadioEnabled,
    tracks: s.tracks,
  }));

  const track = currentTrack;
  const isOpen = isRightPanelOpen;
  const currentTab = rightPanelTab || 'now_playing';

  const [isDragOverQueue, setIsDragOverQueue] = useState(false);

  const renderNowPlayingView = () => {
    if (!track) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center text-center p-6 space-y-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-surface)] border border-[var(--accent-border)] text-[var(--accent-strong)]">
            <Music2 className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-bold text-white">No track currently loaded</p>
            <p className="text-[11px] text-slate-400 mt-1 max-w-[200px] leading-relaxed">
              Select any song from your library or start a playlist to view album art, lyrics, and metadata.
            </p>
          </div>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => actions.setActiveTab('library')}
          >
            Open Library
          </Button>
        </div>
      );
    }

    const energyPercent = getTrackEnergyPercent(track);

    return (
      <div className="space-y-4">
        {/* Top Track Artwork & Meta */}
        <div className="relative group overflow-hidden rounded-2xl border border-slate-800/80 shadow-2xl bg-slate-900">
          <div className="relative w-full aspect-square overflow-hidden">
            <ArtworkImage
              src={track.coverArt}
              coverKey={track.coverKey}
              alt={track.title}
              fill
              priority
              sizes="360px"
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
          </div>
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/30 to-transparent pointer-events-none" />

          {/* Quick Overlay Action Badges */}
          <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 z-10">
            <IconButton
              type="button"
              size="sm"
              variant={track.isFavorite ? 'danger' : 'secondary'}
              onClick={() => actions.toggleFavorite(track.id)}
              aria-label={track.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
              tooltip={track.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
              className="rounded-full"
              icon={<Heart className={`h-4 w-4 ${track.isFavorite ? 'fill-current' : ''}`} />}
            />
          </div>

          <div className="absolute bottom-3 left-3 right-3 z-10">
            <div className="flex items-center gap-2 mb-1">
              <span className="rounded bg-[var(--accent-surface)] border border-[var(--accent-border)] px-1.5 py-0.5 text-2xs font-bold text-[var(--accent-strong)] uppercase">
                {track.format} {track.bitrate ? `${track.bitrate}k` : 'Hi-Res'}
              </span>
              <span className="text-2xs text-slate-300 flex items-center gap-1">
                <HardDrive className="h-3 w-3 text-slate-400" />
                {track.source.toUpperCase()}
              </span>
            </div>
            <h2 className="text-base font-black text-white truncate drop-shadow-md">{track.title}</h2>
            <p className="text-xs text-slate-300 truncate">{track.artist}</p>
          </div>
        </div>

        {/* AI Audio Intelligence Gauges */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-2">
            <div className="flex items-center justify-center gap-1 text-2xs font-semibold text-slate-400 mb-0.5">
              <Zap className="h-3 w-3 text-[var(--accent-strong)]" />
              Energy
            </div>
            <p className="text-sm font-black text-white tabular-nums">{energyPercent !== null ? `${energyPercent}%` : '85%'}</p>
          </div>

          <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-2">
            <div className="flex items-center justify-center gap-1 text-2xs font-semibold text-slate-400 mb-0.5">
              <Activity className="h-3 w-3 text-rose-400" />
              BPM
            </div>
            <p className="text-sm font-black text-white tabular-nums">{track.bpm || 128}</p>
          </div>

          <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-2">
            <div className="flex items-center justify-center gap-1 text-2xs font-semibold text-slate-400 mb-0.5">
              <Key className="h-3 w-3 text-pink-400" />
              Key
            </div>
            <p className="text-xs font-black text-white truncate">{track.musicalKey || 'G Min'}</p>
          </div>
        </div>

        {/* Mood Tags */}
        {track.mood && track.mood.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-2xs font-bold uppercase tracking-wider text-slate-400">Vibe Attributes</p>
            <div className="flex flex-wrap gap-1.5">
              {track.mood.map((m) => (
                <span
                  key={m}
                  className="rounded-full bg-slate-800/80 border border-slate-700/50 px-2 py-0.5 text-2xs font-semibold text-slate-300"
                >
                  #{m}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderQueueView = () => (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        if (!isDragOverQueue) setIsDragOverQueue(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragOverQueue(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragOverQueue(false);
        try {
          const raw = e.dataTransfer.getData('application/json');
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && Array.isArray(parsed.trackIds)) {
              const tracksToAdd = tracks.filter((t) => parsed.trackIds.includes(t.id));
              if (tracksToAdd.length > 0) {
                actions.addToQueue(tracksToAdd);
                notify.success(`Added ${tracksToAdd.length} tracks to queue`);
                return;
              }
            }
          }
          const trackId = e.dataTransfer.getData('text/plain');
          if (trackId) {
            const droppedTrack = tracks.find((t) => t.id === trackId);
            if (droppedTrack) {
              actions.addToQueue([droppedTrack]);
              notify.success('Track Enqueued', `Added "${droppedTrack.title}" to playback queue`);
            }
          }
        } catch (err) {
          console.error('Queue drop error:', err);
        }
      }}
      className={`flex-1 flex flex-col min-h-0 relative transition-colors ${
        isDragOverQueue
          ? 'bg-[var(--accent-surface)] border-2 border-dashed border-[var(--accent)]/60 rounded-2xl p-1'
          : ''
      }`}
    >
      <QueueList compact />
    </div>
  );

  const renderLyricsView = () => (
    <div className="flex-1 flex flex-col min-h-0">
      <SyncedLyricsPanel compact />
    </div>
  );

  return (
    <>
      {/* Desktop Spotify-Grade Context Panel */}
      <aside
        id="right-context-panel"
        aria-label="Track Context, Queue & Lyrics"
        className={`shrink-0 border-l hidden lg:flex flex-col transition-[width,padding,background-color,border-color,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] h-full overflow-hidden select-none z-20 ${
          isOpen
            ? 'w-[352px] xl:w-[400px] p-4 border-slate-800/80 bg-slate-950 opacity-100 brightness-100'
            : 'group/rail w-10 hover:w-12 p-0 border-slate-800/80 bg-slate-950/85 hover:bg-slate-900/95 opacity-80 brightness-90 hover:opacity-100 hover:brightness-100 hover:border-[var(--accent-border)] cursor-pointer shadow-lg'
        }`}
        onClick={!isOpen ? () => actions.toggleRightPanel(true) : undefined}
        title={!isOpen ? 'Expand Side Panel (Track Info, Queue & Lyrics)' : undefined}
      >
        {!isOpen ? (
          /* Collapsed Ambient Interactive Rail (Idle: 40px, Hover: 48px with Outward Arrow) */
          <div
            id="collapsed-right-panel-rail"
            className="flex flex-col items-center justify-between h-full py-6 w-full relative"
          >
            <div className="w-0.5 h-12 rounded-full bg-slate-700/60 group-hover/rail:bg-[var(--accent)] transition-colors" />

            {/* Outward-pointing expansion arrow with smooth transition */}
            <div className="flex flex-col items-center gap-2.5">
              <div
                id="btn-expand-right-rail-trigger"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-800/90 group-hover/rail:bg-[var(--accent)] group-hover/rail:text-[var(--accent-contrast)] text-slate-300 shadow-md transition-[transform,background-color,color] duration-300 group-hover/rail:scale-110"
              >
                <ChevronLeft className="h-4 w-4 transition-transform duration-300 group-hover/rail:-translate-x-0.5" />
              </div>
              <span className="[writing-mode:vertical-rl] rotate-180 text-2xs font-bold uppercase tracking-widest text-slate-400 group-hover/rail:text-[var(--accent-strong)] opacity-70 group-hover/rail:opacity-100 transition-[opacity,color] duration-300 select-none">
                Panel
              </span>
            </div>

            <div className="w-0.5 h-12 rounded-full bg-slate-700/60 group-hover/rail:bg-[var(--accent)] transition-colors" />
          </div>
        ) : (
          <div className="flex flex-col h-full overflow-hidden space-y-3">
            {/* Header: Segmented Tab Bar & Close Action */}
            <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-800/70 shrink-0">
              <SegmentedControl
                size="sm"
                aria-label="Context Panel View"
                value={currentTab}
                onChange={(val) => actions.setRightPanelTab(val)}
                options={[
                  { value: 'now_playing', label: 'Track', icon: <Music2 className="h-3.5 w-3.5" /> },
                  { value: 'queue', label: 'Queue', icon: <ListMusic className="h-3.5 w-3.5" /> },
                  { value: 'lyrics', label: 'Lyrics', icon: <Mic2 className="h-3.5 w-3.5" /> },
                ]}
              />

              <IconButton
                id="btn-close-right-panel"
                size="sm"
                variant="ghost"
                onClick={() => actions.toggleRightPanel(false)}
                aria-label="Collapse Side Panel"
                tooltip="Collapse Side Panel"
                icon={<PanelRightClose className="h-4 w-4" />}
              />
            </div>

            {/* Single Scroll Viewport Content */}
            <div
              className={
                currentTab === 'now_playing'
                  ? 'flex-1 overflow-y-auto overflow-x-hidden scrollbar-spotify pr-0.5'
                  : 'flex-1 min-h-0 flex flex-col overflow-hidden'
              }
            >
              {currentTab === 'now_playing' && renderNowPlayingView()}
              {currentTab === 'queue' && renderQueueView()}
              {currentTab === 'lyrics' && renderLyricsView()}
            </div>
          </div>
        )}
      </aside>

      {/* Mobile / Tablet Bottom Drawer / Sheet Overlay */}
      <Sheet
        side="right"
        isOpen={isOpen}
        onClose={() => actions.toggleRightPanel(false)}
        size="sm"
        showCloseButton={false}
        showHandle={false}
        overlayClassName="lg:hidden"
      >
        <div className="flex flex-col h-full min-h-0">
          {/* Mobile Header */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-800 shrink-0">
            <SegmentedControl
              size="sm"
              aria-label="Mobile Context Panel View"
              value={currentTab}
              onChange={(val) => actions.setRightPanelTab(val)}
              options={[
                { value: 'now_playing', label: 'Track' },
                { value: 'queue', label: 'Queue' },
                { value: 'lyrics', label: 'Lyrics' },
              ]}
            />
            <IconButton
              size="sm"
              variant="secondary"
              onClick={() => actions.toggleRightPanel(false)}
              aria-label="Close Side Panel"
              icon={<X className="h-4 w-4" />}
            />
          </div>

          {/* Mobile Body Content (Single Scroll Container) */}
          <div
            className={
              currentTab === 'now_playing'
                ? 'flex-1 overflow-y-auto scrollbar-spotify pt-3'
                : 'flex-1 min-h-0 flex flex-col overflow-hidden pt-3'
            }
          >
            {currentTab === 'now_playing' && renderNowPlayingView()}
            {currentTab === 'queue' && renderQueueView()}
            {currentTab === 'lyrics' && renderLyricsView()}
          </div>
        </div>
      </Sheet>
    </>
  );
}
