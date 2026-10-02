'use client';

import React, { useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { usePlayerStore } from '@/lib/store/playerStore';
import { SyncedLyricsPanel } from '@/components/lyrics/SyncedLyricsPanel';
import { openContextMenuGlobal } from '@/components/ui/UniversalContextMenu';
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

  const handleQueueDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!isDragOverQueue) setIsDragOverQueue(true);
  };

  const handleQueueDragLeave = () => {
    setIsDragOverQueue(false);
  };

  const handleQueueDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOverQueue(false);
    try {
      const trackId = e.dataTransfer.getData('text/plain');
      let droppedTrack: Track | undefined;
      const jsonStr = e.dataTransfer.getData('application/json');
      if (jsonStr) {
        try {
          droppedTrack = JSON.parse(jsonStr);
        } catch {
          // ignore
        }
      }
      if (!droppedTrack && trackId) {
        droppedTrack = tracks.find((t) => t.id === trackId);
      }
      if (droppedTrack) {
        actions.addToQueue([droppedTrack]);
        notify.success('Track Enqueued', `Added "${droppedTrack.title}" to playback queue`);
      }
    } catch (err) {
      console.error('Queue drop error:', err);
    }
  };

  const queueParentRef = useRef<HTMLDivElement>(null);
  const queueVirtualizer = useVirtualizer({
    count: queue.length,
    getScrollElement: () => queueParentRef.current,
    estimateSize: () => 54,
    overscan: 4,
  });

  const renderNowPlayingView = () => {
    if (!track) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center text-center p-6 space-y-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-500/10 border border-orange-500/20 text-orange-400">
            <Music2 className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-bold text-white">No track currently loaded</p>
            <p className="text-[11px] text-slate-400 mt-1 max-w-[200px] leading-relaxed">
              Select any song from your library or start a playlist to view album art, lyrics, and metadata.
            </p>
          </div>
          <button
            type="button"
            onClick={() => actions.setActiveTab('library')}
            className="rounded-xl bg-orange-500 hover:bg-orange-600 px-3.5 py-1.5 text-xs font-bold text-slate-950 shadow-md active:scale-95 transition-all cursor-pointer"
          >
            Open Library
          </button>
        </div>
      );
    }

    return (
      <div className="space-y-4">
        {/* Top Track Artwork & Meta */}
        <div className="relative group overflow-hidden rounded-2xl border border-slate-800/80 shadow-2xl bg-slate-900">
          <img
            src={track.coverArt}
            alt={track.title}
            width={320}
            height={320}
            loading="eager"
            decoding="async"
            className="w-full aspect-square object-cover transition-transform duration-500 group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/30 to-transparent pointer-events-none" />

          {/* Quick Overlay Action Badges */}
          <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 z-10">
            <button
              onClick={() => actions.toggleFavorite(track.id)}
              className={`rounded-full p-2 transition-all shadow-md active:scale-95 ${
                track.isFavorite
                  ? 'bg-rose-500 text-white shadow-rose-500/40'
                  : 'bg-slate-900/90 text-slate-300 hover:text-white hover:bg-slate-850'
              }`}
              title={track.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            >
              <Heart className={`h-4 w-4 ${track.isFavorite ? 'fill-current' : ''}`} />
            </button>
            <button
              onClick={() =>
                cachedOfflineTrackIds.includes(track.id)
                  ? actions.removeTrackOffline(track.id)
                  : actions.cacheTrackOffline(track.id)
              }
              title={
                cachedOfflineTrackIds.includes(track.id)
                  ? 'Downloaded for offline play'
                  : 'Cache track in IndexedDB offline vault'
              }
              className={`rounded-full p-2 transition-all shadow-md active:scale-95 ${
                cachedOfflineTrackIds.includes(track.id)
                  ? 'bg-emerald-500 text-slate-950 shadow-emerald-500/30 font-bold'
                  : 'bg-slate-900/90 text-slate-300 hover:text-white hover:bg-slate-850'
              }`}
            >
              {cachedOfflineTrackIds.includes(track.id) ? (
                <CheckCircle className="h-4 w-4" />
              ) : (
                <Download className="h-4 w-4" />
              )}
            </button>
          </div>

          <div className="absolute bottom-3 left-3 right-3 z-10">
            <div className="flex items-center gap-2 mb-1">
              <span className="rounded bg-orange-500/20 border border-orange-500/30 px-1.5 py-0.5 text-2xs font-bold text-orange-400 uppercase">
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
              <Zap className="h-3 w-3 text-orange-400" />
              Energy
            </div>
            <p className="text-sm font-black text-white">{track.energy ? `${Math.round(track.energy * 100)}%` : '85%'}</p>
          </div>

          <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-2">
            <div className="flex items-center justify-center gap-1 text-2xs font-semibold text-slate-400 mb-0.5">
              <Activity className="h-3 w-3 text-rose-400" />
              BPM
            </div>
            <p className="text-sm font-black text-white">{track.bpm || 128}</p>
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
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        try {
          const raw = e.dataTransfer.getData('application/json');
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && Array.isArray(parsed.trackIds)) {
              const tracksToAdd = tracks.filter((t) => parsed.trackIds.includes(t.id));
              tracksToAdd.forEach((t) => actions.addToQueue(t));
              notify.success(`Added ${tracksToAdd.length} tracks to queue`);
            }
          }
        } catch {
          // ignore
        }
      }}
      className="flex-1 flex flex-col min-h-0 space-y-3"
    >
      <div className="flex items-center justify-between pb-1 border-b border-slate-800/60">
        <div className="flex items-center gap-1.5 text-xs font-bold text-white">
          <ListMusic className="h-4 w-4 text-orange-400" />
          <span>Queue ({queue.length})</span>
        </div>

        <button
          onClick={() => actions.toggleEndlessRadio()}
          className={`flex items-center gap-1 px-2 py-1 rounded-full text-2xs font-extrabold transition-all ${
            isEndlessRadioEnabled
              ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
              : 'bg-slate-800 text-slate-400 border border-slate-700'
          }`}
          title="Endless Radio automatically queues acoustically matching tracks when queue ends"
        >
          <Radio className={`h-3 w-3 ${isEndlessRadioEnabled ? 'animate-pulse text-amber-400' : ''}`} />
          <span>{isEndlessRadioEnabled ? 'Radio ON' : 'Radio OFF'}</span>
        </button>
      </div>

      <div
        ref={queueParentRef}
        onDragOver={handleQueueDragOver}
        onDragLeave={handleQueueDragLeave}
        onDrop={handleQueueDrop}
        className={`flex-1 overflow-y-auto pr-1 scrollbar-spotify relative transition-colors ${
          isDragOverQueue
            ? 'bg-orange-500/10 border-2 border-dashed border-orange-500/50 rounded-2xl'
            : ''
        }`}
      >
        {queue.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center p-6 space-y-3 my-auto py-12">
            <ListMusic className="h-8 w-8 text-slate-600" />
            <div>
              <p className="text-xs font-bold text-slate-300">Queue is currently empty</p>
              <p className="text-[11px] text-slate-500 mt-1 max-w-[200px]">
                Play any track or right-click to enqueue songs for your listening session.
              </p>
            </div>
            <button
              type="button"
              onClick={() => actions.setActiveTab('library')}
              className="rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3.5 py-1.5 text-xs font-bold text-orange-400 active:scale-95 transition-all cursor-pointer"
            >
              Browse Library
            </button>
          </div>
        ) : (
          <div
            style={{
              height: `${queueVirtualizer.getTotalSize()}px`,
              width: '100%',
              position: 'relative',
            }}
          >
            {queueVirtualizer.getVirtualItems().map((virtualRow) => {
              const qTrack = queue[virtualRow.index];
              const idx = virtualRow.index;
              const isPlayingThis = track?.id === qTrack.id;
              return (
                <div
                  key={`${qTrack.id}-${idx}`}
                  data-index={virtualRow.index}
                  ref={queueVirtualizer.measureElement}
                  data-context-type="track"
                  data-track-id={qTrack.id}
                  onContextMenu={(e) => openContextMenuGlobal(e, { type: 'track', track: qTrack })}
                  onClick={() => actions.playTrack(qTrack)}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                  className={`flex items-center gap-2.5 rounded-xl p-2 cursor-pointer transition-all ${
                    isPlayingThis
                      ? 'bg-orange-500/20 border border-orange-500/40 shadow-sm'
                      : 'bg-slate-900/40 hover:bg-slate-850 border border-transparent'
                  }`}
                >
                  <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-slate-900">
                    <img
                      src={qTrack.coverArt}
                      alt={qTrack.title}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                    {isPlayingThis && (
                      <div className="absolute inset-0 bg-slate-950/60 flex items-center justify-center text-orange-400">
                        <Volume2 className="h-4 w-4 animate-pulse" />
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <p className={`text-xs font-bold truncate ${isPlayingThis ? 'text-orange-400' : 'text-slate-200'}`}>
                      {qTrack.title}
                    </p>
                    <p className="text-2xs text-slate-400 truncate">{qTrack.artist}</p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0" role="group" aria-label="Track actions" onClick={(e) => e.stopPropagation()}>
                    {!isPlayingThis && (
                      <button
                        onClick={() => actions.playNext(qTrack)}
                        className="hover:text-amber-300 p-1 rounded hover:bg-slate-800 text-slate-500 transition-colors cursor-pointer"
                        title="Play Next"
                      >
                        <CornerDownRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <span className="text-2xs font-mono text-slate-400">
                      {Math.floor(qTrack.duration / 60)}:{(qTrack.duration % 60).toString().padStart(2, '0')}
                    </span>
                    {!isPlayingThis && (
                      <button
                        onClick={() => actions.removeFromQueue(qTrack.id)}
                        className="hover:text-rose-400 p-1 rounded hover:bg-slate-800 text-slate-500 transition-colors cursor-pointer"
                        title="Remove from queue"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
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
        className={`shrink-0 border-l hidden lg:flex flex-col transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] h-full overflow-hidden select-none z-20 ${
          isOpen
            ? 'w-80 xl:w-92 p-4 border-slate-800/80 bg-slate-950 opacity-100 brightness-100'
            : 'group/rail w-10 hover:w-12 p-0 border-slate-800/80 bg-slate-950/85 hover:bg-slate-900/95 opacity-80 brightness-90 hover:opacity-100 hover:brightness-100 hover:border-orange-500/60 cursor-pointer shadow-lg hover:shadow-orange-500/10'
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
            <div className="w-0.5 h-12 rounded-full bg-slate-700/60 group-hover/rail:bg-orange-500/70 transition-colors" />

            {/* Outward-pointing expansion arrow with smooth transition */}
            <div className="flex flex-col items-center gap-2.5">
              <div
                id="btn-expand-right-rail-trigger"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-800/90 group-hover/rail:bg-orange-500 group-hover/rail:text-slate-950 text-slate-300 shadow-md transition-all duration-300 group-hover/rail:scale-110"
              >
                <ChevronLeft className="h-4 w-4 transition-transform duration-300 group-hover/rail:-translate-x-0.5" />
              </div>
              <span className="[writing-mode:vertical-rl] rotate-180 text-2xs font-bold uppercase tracking-widest text-slate-400 group-hover/rail:text-orange-400 opacity-70 group-hover/rail:opacity-100 transition-all duration-300 select-none">
                Panel
              </span>
            </div>

            <div className="w-0.5 h-12 rounded-full bg-slate-700/60 group-hover/rail:bg-orange-500/70 transition-colors" />
          </div>
        ) : (
          <div className="flex flex-col h-full overflow-hidden space-y-3">
            {/* Header: Segmented Tab Bar & Close Action */}
            <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-800/70 shrink-0">
              <div className="flex items-center gap-1 bg-slate-900/90 p-1 rounded-xl border border-slate-800">
                <button
                  id="tab-right-now-playing"
                  onClick={() => actions.setRightPanelTab('now_playing')}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                    currentTab === 'now_playing'
                      ? 'bg-orange-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Music2 className="h-3.5 w-3.5" />
                  <span>Track</span>
                </button>
                <button
                  id="tab-right-queue"
                  onClick={() => actions.setRightPanelTab('queue')}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                    currentTab === 'queue'
                      ? 'bg-orange-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <ListMusic className="h-3.5 w-3.5" />
                  <span>Queue</span>
                </button>
                <button
                  id="tab-right-lyrics"
                  onClick={() => actions.setRightPanelTab('lyrics')}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                    currentTab === 'lyrics'
                      ? 'bg-orange-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Mic2 className="h-3.5 w-3.5" />
                  <span>Lyrics</span>
                </button>
              </div>

              <button
                id="btn-close-right-panel"
                onClick={() => actions.toggleRightPanel(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                title="Collapse Side Panel"
              >
                <PanelRightClose className="h-4 w-4" />
              </button>
            </div>

            {/* Scrollable Viewport Content */}
            <div className="flex-1 overflow-y-auto overflow-x-hidden scrollbar-spotify pr-0.5">
              {currentTab === 'now_playing' && renderNowPlayingView()}
              {currentTab === 'queue' && renderQueueView()}
              {currentTab === 'lyrics' && renderLyricsView()}
            </div>
          </div>
        )}
      </aside>

      {/* Mobile / Tablet Bottom Drawer / Sheet Overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex justify-end lg:hidden animate-fadeIn"
          onClick={() => actions.toggleRightPanel(false)}
        >
          <div
            className="w-full max-w-sm h-full bg-slate-950 border-l border-slate-800 p-4 flex flex-col justify-between overflow-hidden shadow-2xl animate-slideLeft"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Mobile Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800">
                <button
                  onClick={() => actions.setRightPanelTab('now_playing')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                    currentTab === 'now_playing' ? 'bg-orange-500 text-slate-950' : 'text-slate-400'
                  }`}
                >
                  Track
                </button>
                <button
                  onClick={() => actions.setRightPanelTab('queue')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                    currentTab === 'queue' ? 'bg-orange-500 text-slate-950' : 'text-slate-400'
                  }`}
                >
                  Queue
                </button>
                <button
                  onClick={() => actions.setRightPanelTab('lyrics')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                    currentTab === 'lyrics' ? 'bg-orange-500 text-slate-950' : 'text-slate-400'
                  }`}
                >
                  Lyrics
                </button>
              </div>
              <button
                onClick={() => actions.toggleRightPanel(false)}
                className="p-1.5 rounded-full bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Mobile Body Content */}
            <div className="flex-1 overflow-y-auto scrollbar-spotify pt-3">
              {currentTab === 'now_playing' && renderNowPlayingView()}
              {currentTab === 'queue' && renderQueueView()}
              {currentTab === 'lyrics' && renderLyricsView()}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
