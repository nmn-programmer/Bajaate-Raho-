'use client';

import React, { useState, useMemo } from 'react';
import { Track } from '@/types/audio';
import { usePlayerStore } from '@/lib/store/playerStore';
import { SortableList } from '@/components/ui/sortable/SortableList';
import { EmptyState, Button } from '@/components/ui';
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
      <div className={`flex flex-col items-center justify-center p-4 my-auto h-full ${className}`}>
        <EmptyState
          compact
          icon={<ListMusic className="h-6 w-6" />}
          title="Queue is empty"
          description="Play any song from your library or queue tracks to curate your upcoming listening session."
          action={
            <Button
              variant="soft"
              size="sm"
              onClick={() => {
                actions.setActiveTab('library');
                if (onClose) onClose();
              }}
            >
              Browse Library
            </Button>
          }
        />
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
          <Button
            type="button"
            size="xs"
            variant="secondary"
            onClick={() => actions.shuffleUpcoming()}
            disabled={upcomingTracks.length <= 1}
            aria-label="Shuffle upcoming tracks"
            title="Shuffle upcoming tracks (Fisher-Yates)"
            leftIcon={<Shuffle className="h-3 w-3 text-orange-400 shrink-0" aria-hidden="true" />}
          >
            Shuffle
          </Button>

          <Button
            type="button"
            size="xs"
            variant="secondary"
            onClick={() => actions.clearUpcoming()}
            disabled={upcomingTracks.length === 0}
            aria-label="Clear upcoming tracks"
            title="Clear upcoming queue"
            leftIcon={<Trash2 className="h-3 w-3 text-rose-400 shrink-0" aria-hidden="true" />}
          >
            Clear
          </Button>

          <Button
            type="button"
            size="xs"
            variant="secondary"
            onClick={handleSaveQueueAsPlaylist}
            disabled={queue.length === 0}
            aria-label="Save queue as playlist"
            title="Save queue as a new playlist"
            leftIcon={<FolderPlus className="h-3 w-3 text-amber-400 shrink-0" aria-hidden="true" />}
          >
            Save
          </Button>

          <Button
            type="button"
            size="xs"
            variant={isEndlessRadioEnabled ? 'soft' : 'secondary'}
            onClick={() => actions.toggleEndlessRadio()}
            aria-label={`Toggle Endless Radio, currently ${isEndlessRadioEnabled ? 'enabled' : 'disabled'}`}
            aria-pressed={isEndlessRadioEnabled}
            title="Endless Radio automatically recommends similar songs when queue ends"
            leftIcon={<Radio className={`h-3 w-3 ${isEndlessRadioEnabled ? 'animate-pulse text-amber-400' : ''}`} aria-hidden="true" />}
            className="ml-auto"
          >
            Radio
          </Button>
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
            <EmptyState
              compact
              title={isEndlessRadioEnabled ? 'Endless Radio Active' : 'No upcoming tracks'}
              description={
                isEndlessRadioEnabled
                  ? 'Matching songs will stream automatically when the current track finishes.'
                  : 'Queue will end after the current song.'
              }
              className="py-4 px-3 rounded-xl"
            />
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
              className="focus-ring hit-44 flex w-full items-center justify-between px-1 py-1 rounded-lg text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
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
