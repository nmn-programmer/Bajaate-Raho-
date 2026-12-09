'use client';

/*
 * Render the Queue List interface in the the playback queue area.
 * Show this component’s content and handle its user actions.
 * Used by `components/queue/index.ts`; imports `types/audio.ts`, `lib/store/playerStore.ts`.
 */

import React, { useState, useMemo, useRef, useEffect } from 'react';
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
  MoreHorizontal,
  GripVertical,
  Check,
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
      compactDensity,
    },
    actions,
  ] = usePlayerStore((s) => ({
    queue: s.queue,
    currentTrack: s.currentTrack,
    isPlaying: s.isPlaying,
    isEndlessRadioEnabled: s.isEndlessRadioEnabled,
    compactDensity: Boolean(s.customization?.compactDensity),
  }));

  const isCompact = compact || compactDensity;

  const [isHistoryExpanded, setIsHistoryExpanded] = useState(false);
  const [isReorderMode, setIsReorderMode] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showMoreMenu) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setShowMoreMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowMoreMenu(false);
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showMoreMenu]);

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
            <ListMusic className="h-4 w-4 text-[var(--accent-strong)] shrink-0" aria-hidden="true" />
            <h2 className="text-xs font-bold text-white tracking-wide">
              Playback Queue
              <span className="ml-1.5 font-mono text-2xs text-[var(--accent-strong)] font-semibold">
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

        {/* Action Toolbar: Shuffle, Radio & ··· More */}
        <div className="flex items-center gap-1.5 relative">
          <Button
            type="button"
            size="xs"
            variant="secondary"
            onClick={() => actions.shuffleUpcoming()}
            disabled={upcomingTracks.length <= 1}
            aria-label="Shuffle upcoming tracks"
            title="Shuffle upcoming tracks (Fisher-Yates)"
            leftIcon={<Shuffle className="h-3 w-3 text-[var(--accent-strong)] shrink-0" aria-hidden="true" />}
          >
            Shuffle
          </Button>

          <Button
            type="button"
            size="xs"
            variant={isEndlessRadioEnabled ? 'soft' : 'secondary'}
            onClick={() => actions.toggleEndlessRadio()}
            aria-label={`Toggle Endless Radio, currently ${isEndlessRadioEnabled ? 'enabled' : 'disabled'}`}
            aria-pressed={isEndlessRadioEnabled}
            title="Endless Radio automatically recommends similar songs when queue ends"
            leftIcon={<Radio className={`h-3 w-3 ${isEndlessRadioEnabled ? 'animate-pulse text-[var(--accent-strong)]' : ''}`} aria-hidden="true" />}
          >
            Radio
          </Button>

          {isReorderMode && (
            <Button
              type="button"
              size="xs"
              variant="soft"
              onClick={() => setIsReorderMode(false)}
              leftIcon={<Check className="h-3 w-3" aria-hidden="true" />}
            >
              Done
            </Button>
          )}

          <div ref={moreMenuRef} className="relative ml-auto">
            <Button
              type="button"
              size="xs"
              variant={showMoreMenu ? 'soft' : 'secondary'}
              onClick={() => setShowMoreMenu((prev) => !prev)}
              aria-label="More queue options"
              aria-expanded={showMoreMenu}
              aria-haspopup="menu"
              title="More queue options"
              leftIcon={<MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              More
            </Button>

            {showMoreMenu && (
              <div
                role="menu"
                className="absolute right-0 top-8 z-40 w-48 rounded-2xl border border-slate-700/80 bg-slate-900/98 p-1.5 text-xs text-slate-200 shadow-2xl space-y-0.5"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsReorderMode((prev) => !prev);
                    setShowMoreMenu(false);
                  }}
                  disabled={upcomingTracks.length <= 1}
                  className="focus-ring flex w-full items-center justify-between rounded-xl px-2.5 py-2 hover:bg-slate-800 disabled:opacity-40 transition-colors text-left cursor-pointer"
                >
                  <span className="flex items-center gap-2 font-medium">
                    <GripVertical className="h-3.5 w-3.5 text-[var(--accent-strong)]" />
                    <span>Reorder Tracks</span>
                  </span>
                  {isReorderMode && <Check className="h-3.5 w-3.5 text-[var(--accent-strong)]" />}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    handleSaveQueueAsPlaylist();
                    setShowMoreMenu(false);
                  }}
                  disabled={queue.length === 0}
                  className="focus-ring flex w-full items-center gap-2 rounded-xl px-2.5 py-2 hover:bg-slate-800 disabled:opacity-40 transition-colors text-left font-medium cursor-pointer"
                >
                  <FolderPlus className="h-3.5 w-3.5 text-amber-400" />
                  <span>Save as Playlist</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    actions.clearUpcoming();
                    setShowMoreMenu(false);
                  }}
                  disabled={upcomingTracks.length === 0}
                  className="focus-ring flex w-full items-center gap-2 rounded-xl px-2.5 py-2 hover:bg-rose-500/15 text-rose-400 disabled:opacity-40 transition-colors text-left font-medium cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear Upcoming</span>
                </button>
              </div>
            )}
          </div>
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
              compact={isCompact}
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
                  isSortable={isReorderMode}
                  isOverlay={ctx.isOverlay}
                  isDragging={ctx.isDragging}
                  compact={isCompact}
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
                  isHistoryExpanded ? 'rotate-180 text-[var(--accent-strong)]' : ''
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
                    compact={isCompact}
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
