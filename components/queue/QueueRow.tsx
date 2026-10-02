'use client';

import React from 'react';
import { Track } from '@/types/audio';
import { ArtworkImage } from '@/components/ui/ArtworkImage';
import { openContextMenuGlobal } from '@/components/ui/UniversalContextMenu';
import { GripVertical, MoreVertical, CornerDownRight, X } from 'lucide-react';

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
    openContextMenuGlobal(e, { type: 'track', track });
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
      className={`group relative flex items-center justify-between gap-2.5 rounded-2xl border transition-all duration-150 select-none cursor-pointer ${
        compact ? 'p-2' : 'p-2.5 sm:p-3'
      } ${
        isOverlay
          ? 'bg-slate-900 border-orange-500/80 shadow-2xl ring-2 ring-orange-500/30'
          : isCurrent
          ? 'bg-orange-500/15 border-orange-500/50 text-white shadow-sm'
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
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:text-orange-400 focus-visible:text-orange-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 cursor-grab active:cursor-grabbing touch-none select-none transition-colors -ml-1"
          >
            <GripVertical className="h-4 w-4 pointer-events-none" aria-hidden="true" />
          </button>
        )}

        {/* 40px Cover Art with Now-Playing Equalizer Overlay */}
        <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-slate-900 border border-slate-800/80">
          <ArtworkImage
            src={track.coverArt}
            alt={track.title}
            width={40}
            height={40}
            className="h-full w-full object-cover"
          />

          {isCurrent && (
            <div
              className="absolute inset-0 bg-slate-950/70 flex items-center justify-center gap-0.5"
              aria-label={isPlaying ? 'Now playing' : 'Paused'}
            >
              <span
                className={`w-1 rounded-full bg-orange-400 transition-all ${
                  isPlaying ? 'animate-[bounce_0.8s_infinite] h-3.5' : 'h-1.5 opacity-60'
                }`}
              />
              <span
                className={`w-1 rounded-full bg-orange-500 transition-all ${
                  isPlaying ? 'animate-[bounce_0.8s_infinite_0.2s] h-4' : 'h-3 opacity-60'
                }`}
              />
              <span
                className={`w-1 rounded-full bg-rose-500 transition-all ${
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
              isCurrent ? 'text-orange-400' : 'text-slate-100'
            }`}
          >
            {track.title}
          </p>
          <p className="text-2xs text-slate-400 truncate line-clamp-1 mt-0.5">
            {track.artist || 'Unknown Artist'}
          </p>
        </div>
      </div>

      {/* Right side: Duration + Action Buttons (Accessible by touch and keyboard, no group-hover hidden gating) */}
      <div
        className="flex items-center gap-1 shrink-0 ml-1"
        onClick={(e) => e.stopPropagation()}
        role="group"
        aria-label="Track queue options"
      >
        <span className="text-2xs font-mono text-slate-400 tabular-nums min-w-[2.2rem] text-right mr-0.5">
          {formatDuration(track.duration)}
        </span>

        {/* Play Next quick button (only when not current) */}
        {!isCurrent && onPlayNext && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPlayNext(track);
            }}
            aria-label={`Play ${track.title} next`}
            title="Play next"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:text-amber-400 hover:bg-slate-800/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 transition-colors"
          >
            <CornerDownRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}

        {/* Remove from queue button (only when not current) */}
        {!isCurrent && onRemove && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRemove(track.id);
            }}
            aria-label={`Remove ${track.title} from queue`}
            title="Remove from queue"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 transition-colors"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}

        {/* Overflow Menu (⋯) button */}
        <button
          type="button"
          onClick={handleContextMenu}
          aria-label={`More options for ${track.title}`}
          title="More options"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 transition-colors"
        >
          <MoreVertical className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
