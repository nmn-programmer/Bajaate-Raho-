'use client';

import React, { useState, useMemo } from 'react';
import { Track } from '@/types/audio';
import { usePlayerStore } from '@/lib/store/playerStore';
import { SortableList } from '@/components/ui/sortable/SortableList';
import { QueueRow } from './QueueRow';
import {
  ListMusic,
  Shuffle,
  Trash2,
  FolderPlus,
  Radio,
  ChevronDown,
  Music2,
} from 'lucide-react';

export interface QueueListProps {
  compact?: boolean;
  className?: string;
  onClose?: () => void;
}

function formatRemainingDuration(tracks: Track[]): string {
  const totalSeconds = tracks.reduce((acc, t) => acc + (t.duration || 0), 0);
  if (totalSeconds <= 0) return '';
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  if (hrs > 0) {
    return `${hrs} hr ${mins} min`;
  }
  return `${mins} min`;
}

export function QueueList({
  compact = false,
  className = '',
  onClose,
}: QueueListProps): React.JSX.Element {
  const [
    {
      queue,
      currentTrack,
      isPlaying,
      isEndlessRadioEnabled,
    },
    actions,
  ] = usePlayerStore((s) => ({
    queue: s.queue,
    currentTrack: s.currentTrack,
    isPlaying: s.isPlaying,
    isEndlessRadioEnabled: s.isEndlessRadioEnabled,
  }));

  const [isHistoryExpanded, setIsHistoryExpanded] = useState(false);

  // Divide queue into Now Playing, Upcoming (Next Up), and History
  const { currentIndex, nowPlayingTrack, upcomingTracks, historyTracks } = useMemo(() => {
    if (queue.length === 0) {
      return {
        currentIndex: -1,
        nowPlayingTrack: currentTrack || null,
        upcomingTracks: [],
        historyTracks: [],
      };
    }

    const idx = currentTrack ? queue.findIndex((t) => t.id === currentTrack.id) : -1;
    if (idx >= 0) {
      return {
        currentIndex: idx,
        nowPlayingTrack: queue[idx],
        upcomingTracks: queue.slice(idx + 1),
        historyTracks: queue.slice(0, idx).reverse(), // Newest played first
      };
    }

    return {
      currentIndex: -1,
      nowPlayingTrack: currentTrack || null,
      upcomingTracks: queue,
      historyTracks: [],
    };
  }, [queue, currentTrack]);

  const remainingTimeStr = useMemo(() => {
    return formatRemainingDuration(upcomingTracks);
  }, [upcomingTracks]);

  const handleReorderUpcoming = (fromIdx: number, toIdx: number) => {
    if (currentIndex >= 0) {
      const fullFrom = currentIndex + 1 + fromIdx;
      const fullTo = currentIndex + 1 + toIdx;
      actions.moveQueueItem(fullFrom, fullTo);
    } else {
      actions.moveQueueItem(fromIdx, toIdx);
    }
  };

  const handleSaveQueueAsPlaylist = () => {
    actions.saveQueueAsPlaylist();
  };

  if (queue.length === 0 && !currentTrack) {
    return (
      <div className={`flex flex-col items-center justify-center text-center p-6 space-y-4 my-auto h-full ${className}`}>
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-500/10 border border-orange-500/20 text-orange-400">
          <ListMusic className="h-6 w-6" aria-hidden="true" />
        </div>
        <div className="max-w-xs">
          <h3 className="text-sm font-bold text-slate-200">Queue is empty</h3>
          <p className="text-2xs text-slate-400 mt-1 leading-relaxed">
            Play any song from your library or queue tracks to curate your upcoming listening session.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            actions.setActiveTab('library');
            if (onClose) onClose();
          }}
          className="rounded-xl border border-orange-500/40 bg-orange-500/10 hover:bg-orange-500/20 px-4 py-2 text-xs font-bold text-orange-400 active:scale-95 transition-all cursor-pointer"
        >
          Browse Library
        </button>
      </div>
    );
  }

  return (
    <div className={`flex flex-col h-full min-h-0 select-none ${className}`}>
      {/* Header Toolbar: Count, Remaining time, Shuffle, Clear, Save, Endless Radio */}
      <div className="shrink-0 space-y-2.5 pb-3 border-b border-slate-800/80">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ListMusic className="h-4 w-4 text-orange-400 shrink-0" aria-hidden="true" />
            <h2 className="text-xs font-bold text-white tracking-wide">
              Playback Queue
              <span className="ml-1.5 font-mono text-2xs text-orange-400 font-semibold">
                ({queue.length})
              </span>
            </h2>
          </div>

          {remainingTimeStr && (
            <span className="text-2xs font-mono text-slate-400 tabular-nums">
              {remainingTimeStr} left
            </span>
          )}
        </div>

        {/* Action Toolbar */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => actions.shuffleUpcoming()}
            disabled={upcomingTracks.length <= 1}
            aria-label="Shuffle upcoming tracks"
            title="Shuffle upcoming tracks (Fisher-Yates)"
            className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/90 px-2 py-1.5 text-2xs font-semibold text-slate-200 hover:text-white hover:border-slate-700 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Shuffle className="h-3 w-3 text-orange-400 shrink-0" aria-hidden="true" />
            <span>Shuffle</span>
          </button>

          <button
            type="button"
            onClick={() => actions.clearUpcoming()}
            disabled={upcomingTracks.length === 0}
            aria-label="Clear upcoming tracks"
            title="Clear upcoming queue"
            className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/90 px-2 py-1.5 text-2xs font-semibold text-slate-300 hover:text-rose-400 hover:border-rose-900/50 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Trash2 className="h-3 w-3 text-rose-400 shrink-0" aria-hidden="true" />
            <span>Clear</span>
          </button>

          <button
            type="button"
            onClick={handleSaveQueueAsPlaylist}
            disabled={queue.length === 0}
            aria-label="Save queue as playlist"
            title="Save queue as a new playlist"
            className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/90 px-2 py-1.5 text-2xs font-semibold text-slate-200 hover:text-amber-400 hover:border-amber-900/50 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <FolderPlus className="h-3 w-3 text-amber-400 shrink-0" aria-hidden="true" />
            <span>Save</span>
          </button>

          <button
            type="button"
            onClick={() => actions.toggleEndlessRadio()}
            aria-label={`Toggle Endless Radio, currently ${isEndlessRadioEnabled ? 'enabled' : 'disabled'}`}
            aria-pressed={isEndlessRadioEnabled}
            title="Endless Radio automatically recommends similar songs when queue ends"
            className={`flex items-center gap-1 px-2 py-1.5 rounded-lg text-2xs font-bold transition-all cursor-pointer ml-auto ${
              isEndlessRadioEnabled
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-slate-300'
            }`}
          >
            <Radio className={`h-3 w-3 ${isEndlessRadioEnabled ? 'animate-pulse text-amber-400' : ''}`} aria-hidden="true" />
            <span>Radio</span>
          </button>
        </div>
      </div>

      {/* Main Queue Scrollable Container */}
      <div className="flex-1 overflow-y-auto min-h-0 pt-3 space-y-4 scrollbar-spotify">
        {/* Section 1: Now Playing (Pinned, Not Sortable) */}
        {nowPlayingTrack && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-2xs font-extrabold uppercase tracking-wider text-slate-400">
                Now Playing
              </span>
            </div>
            <QueueRow
              track={nowPlayingTrack}
              index={0}
              isCurrent={true}
              isPlaying={isPlaying}
              isSortable={false}
              compact={compact}
              onPlay={actions.playTrack}
            />
          </div>
        )}

        {/* Section 2: Next Up (Sortable with Accessible Drag-and-Drop) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-2xs font-extrabold uppercase tracking-wider text-slate-400">
              Next Up ({upcomingTracks.length})
            </span>
          </div>

          {upcomingTracks.length > 0 ? (
            <SortableList
              items={upcomingTracks}
              getId={(track) => `${track.id}`}
              onReorder={handleReorderUpcoming}
              ariaLabel="Next up queue tracks"
              className="space-y-1.5"
              getItemLabel={(track) => track.title}
              renderItem={(track, ctx) => (
                <QueueRow
                  track={track}
                  index={ctx.index}
                  isCurrent={false}
                  isPlaying={false}
                  isSortable={true}
                  isOverlay={ctx.isOverlay}
                  isDragging={ctx.isDragging}
                  compact={compact}
                  handleProps={ctx.handleProps}
                  onPlay={actions.playTrack}
                  onRemove={actions.removeFromQueue}
                  onPlayNext={actions.playNext}
                />
              )}
            />
          ) : (
            <div className="p-3.5 rounded-xl border border-dashed border-slate-800/80 bg-slate-900/30 text-center">
              <p className="text-2xs text-slate-400">
                {isEndlessRadioEnabled
                  ? 'Endless Radio is active — matching songs will stream automatically when the current track finishes.'
                  : 'No upcoming tracks. Queue will end after the current song.'}
              </p>
            </div>
          )}
        </div>

        {/* Section 3: History (Collapsible Accordion, Newest First, Not Sortable) */}
        {historyTracks.length > 0 && (
          <div className="space-y-1.5 pt-2 border-t border-slate-800/60">
            <button
              type="button"
              onClick={() => setIsHistoryExpanded(!isHistoryExpanded)}
              aria-expanded={isHistoryExpanded}
              aria-label={`Toggle playback history, ${historyTracks.length} tracks`}
              className="flex w-full items-center justify-between px-1 py-1 text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
            >
              <span className="text-2xs font-extrabold uppercase tracking-wider">
                Previously Played ({historyTracks.length})
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-200 ${
                  isHistoryExpanded ? 'rotate-180 text-orange-400' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {isHistoryExpanded && (
              <div className="space-y-1.5 pt-1">
                {historyTracks.map((track, hIdx) => (
                  <QueueRow
                    key={`hist-${track.id}-${hIdx}`}
                    track={track}
                    index={hIdx}
                    isCurrent={false}
                    isPlaying={false}
                    isSortable={false}
                    compact={compact}
                    onPlay={actions.playTrack}
                    onPlayNext={actions.playNext}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
