'use client';

/*
 * Render the Queue Row interface in the the playback queue area.
 * Show this component’s content and handle its user actions.
 * Used by `components/queue/QueueList.tsx`, `components/queue/index.ts`; imports `types/audio.ts`, `components/ui/index.ts`.
 */

import React from 'react';
import { Track } from '@/types/audio';
import { ArtworkImage, IconButton } from '@/components/ui';
import { openContextMenuGlobal } from '@/components/ui/UniversalContextMenu';
import { GripVertical, MoreVertical, Trash2 } from 'lucide-react';

export interface QueueRowProps {
  track: Track;
  index: number;
  isCurrent?: boolean;
  isPlaying?: boolean;
  isSortable?: boolean;
  isOverlay?: boolean;
  isDragging?: boolean;
  compact?: boolean;
  handleProps?: React.HTMLAttributes<HTMLElement>;
  onPlay?: (track: Track) => void;
  onRemove?: (trackId: string) => void;
  onPlayNext?: (track: Track) => void;
}

function formatDuration(seconds: number | undefined | null): string {
  if (!seconds || seconds <= 0 || isNaN(seconds)) return '—';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function QueueRow({
  track,
  index,
  isCurrent = false,
  isPlaying = false,
  isSortable = true,
  isOverlay = false,
  isDragging = false,
  compact = false,
  handleProps = {},
  onPlay,
  onRemove,
  onPlayNext,
}: QueueRowProps): React.JSX.Element {
  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    openContextMenuGlobal(e, {
      type: 'track',
      track,
      onRemoveFromQueue: !isCurrent && onRemove ? () => onRemove(track.id) : undefined,
    });
  };

  const handleRowClick = () => {
    if (onPlay && !isDragging) {
      onPlay(track);
    }
  };

  return (
    <div
      data-context-type="track"
      data-track-id={track.id}
      data-index={index}
      onContextMenu={handleContextMenu}
      onClick={handleRowClick}
      role="listitem"
      aria-label={`${track.title} by ${track.artist}${isCurrent ? ' (Currently playing)' : ''}`}
      className={`group relative flex items-center justify-between gap-2.5 rounded-2xl border transition-[background-color,border-color,box-shadow] duration-150 select-none cursor-pointer ${
        compact ? 'px-2 py-1.5 min-h-[44px]' : 'p-2.5 sm:p-3 min-h-[56px]'
      } ${
        isOverlay
          ? 'bg-slate-900 border-[var(--accent)] shadow-2xl ring-2 ring-[var(--accent-border)]'
          : isCurrent
          ? 'bg-[var(--accent-surface)] border-[var(--accent-border)] text-white shadow-sm'
          : 'bg-slate-950/60 hover:bg-slate-900/80 border-slate-800/80 hover:border-slate-700/80 text-slate-200'
      }`}
    >
      {/* Left side: Grip Handle (if sortable) + Artwork + Info */}
      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
        {isSortable && (
          <button
            type="button"
            {...handleProps}
            onClick={(e) => e.stopPropagation()}
            aria-label={`Reorder ${track.title}`}
            title="Drag or use Space/Arrows to reorder"
            className="focus-ring hit-44 -ml-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 active:opacity-100 hover:text-[var(--accent-strong)] focus-visible:text-[var(--accent-strong)] cursor-grab active:cursor-grabbing touch-none select-none motion-reduce:transition-none"
          >
            <GripVertical className="h-4 w-4 pointer-events-none" aria-hidden="true" />
          </button>
        )}

        {/* Cover Art with Now-Playing Equalizer Overlay */}
        <div
          className={`relative shrink-0 overflow-hidden rounded-xl bg-slate-900 border border-slate-800/80 ${
            compact ? 'h-9 w-9' : 'h-10 w-10'
          }`}
        >
          <ArtworkImage
            src={track.coverArt}
            coverKey={track.coverKey}
            alt={track.title}
            width={compact ? 36 : 40}
            height={compact ? 36 : 40}
            className="h-full w-full object-cover"
          />

          {isCurrent && (
            <div
              className="absolute inset-0 bg-slate-950/70 flex items-center justify-center gap-0.5"
              aria-label={isPlaying ? 'Now playing' : 'Paused'}
            >
              <span
                className={`w-1 rounded-full bg-[var(--accent-strong)] transition-[height,opacity] ${
                  isPlaying ? 'animate-[bounce_0.8s_infinite] h-3.5' : 'h-1.5 opacity-60'
                }`}
              />
              <span
                className={`w-1 rounded-full bg-[var(--accent)] transition-[height,opacity] ${
                  isPlaying ? 'animate-[bounce_0.8s_infinite_0.2s] h-4' : 'h-3 opacity-60'
                }`}
              />
              <span
                className={`w-1 rounded-full bg-[var(--accent-secondary)] transition-[height,opacity] ${
                  isPlaying ? 'animate-[bounce_0.8s_infinite_0.4s] h-2.5' : 'h-1.5 opacity-60'
                }`}
              />
            </div>
          )}
        </div>

        {/* Title and Artist */}
        <div className="min-w-0 flex-1 text-left">
          <p
            className={`text-xs font-bold truncate line-clamp-1 ${
              isCurrent ? 'text-[var(--accent-strong)]' : 'text-slate-100'
            }`}
          >
            {track.title}
          </p>
          <p className="text-2xs text-slate-400 truncate line-clamp-1 mt-0.5">
            {track.artist || 'Unknown Artist'}
          </p>
        </div>
      </div>

      {/* Right side: Duration + Single Overflow Menu Button */}
      <div
        className="flex items-center gap-1 shrink-0 ml-1"
        onClick={(e) => e.stopPropagation()}
        role="group"
        aria-label="Track queue options"
      >
        <span className="text-2xs font-mono text-slate-400 tabular-nums min-w-[2.2rem] text-right">
          {formatDuration(track.duration)}
        </span>

        {!isCurrent && onRemove && (
          <IconButton
            type="button"
            size="sm"
            variant="ghost"
            onClick={(e) => {
              e.stopPropagation();
              onRemove(track.id);
            }}
            aria-label={`Remove ${track.title} from queue`}
            tooltip="Remove from queue"
            icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
            className="opacity-0 pointer-events-none transition-opacity duration-150 group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto motion-reduce:transition-none"
          />
        )}

        <IconButton
          type="button"
          size="sm"
          variant="ghost"
          onClick={handleContextMenu}
          aria-label={`More options for ${track.title}`}
          tooltip="More options"
          icon={<MoreVertical className="h-4 w-4" aria-hidden="true" />}
        />
      </div>
    </div>
  );
}
