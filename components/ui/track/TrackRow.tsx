'use client';

/*
 * Render the Track Row interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/artists/ArtistTracksSheet.tsx`, `components/ui/VirtualizedTrackList.tsx`; imports `types/audio.ts`, `components/ui/index.ts`.
 */

import React, { memo } from 'react';
import { Track } from '@/types/audio';
import { ArtworkImage, IconButton } from '@/components/ui';
import { openContextMenuGlobal } from '@/components/ui/UniversalContextMenu';
import { usePlayerStore } from '@/lib/store/playerStore';
import { cn } from '@/lib/utils';
import {
  Play,
  Pause,
  Heart,
  MoreVertical,
  Check,
  DownloadCloud,
  HardDrive,
  Youtube,
  Radio,
} from 'lucide-react';

export interface TrackRowProps {
  track: Track;
  index?: number;
  variant?: 'list' | 'compact' | 'search' | 'queue';
  isCurrent?: boolean;
  isPlaying?: boolean;
  selection?: {
    isSelecting?: boolean;
    isSelected?: boolean;
    onToggle?: () => void;
    press?: Record<string, any>;
  };
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  onPlay?: (e?: React.MouseEvent) => void;
  showAlbum?: boolean;
  showIndex?: boolean;
  showCoverArt?: boolean;
  showBadges?: boolean;
  showFavorite?: boolean;
  showMoreOptions?: boolean;
  density?: 'comfortable' | 'dense';
  dragHandle?: React.ReactNode;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
  onDragEnd?: (e: React.DragEvent) => void;
  className?: string;
  style?: React.CSSProperties;
}

function formatDurationSafe(durationSec?: number | null): string {
  if (typeof durationSec !== 'number' || isNaN(durationSec) || durationSec <= 0 || !isFinite(durationSec)) {
    return '—';
  }
  const mins = Math.floor(durationSec / 60);
  const secs = Math.floor(durationSec % 60)
    .toString()
    .padStart(2, '0');
  return `${mins}:${secs}`;
}

export const TrackRow = memo(function TrackRow({
  track,
  index,
  variant = 'list',
  isCurrent = false,
  isPlaying = false,
  selection,
  leading,
  trailing,
  onPlay,
  showAlbum = true,
  showIndex = true,
  showCoverArt = true,
  showBadges = true,
  showFavorite = true,
  showMoreOptions = true,
  density = 'comfortable',
  dragHandle,
  draggable = false,
  onDragStart,
  onDragEnd,
  className,
  style,
}: TrackRowProps) {
  const [{ compactDensity }, actions] = usePlayerStore((s) => ({
    compactDensity: Boolean(s.customization?.compactDensity),
  }));

  const isTrackPlaying = isCurrent && isPlaying;
  const isSelected = Boolean(selection?.isSelected);
  const isSelectionActive = Boolean(selection?.isSelecting);

  const handleRowClick = (e: React.MouseEvent) => {
    if (selection?.isSelecting) {
      selection.onToggle?.();
      return;
    }
    if (onPlay) {
      onPlay(e);
    } else {
      if (isCurrent) {
        actions.togglePlayPause?.();
      } else {
        actions.playTrack?.(track);
      }
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    openContextMenuGlobal(e, {
      type: 'track',
      track,
    });
  };

  const isCompact = variant === 'compact' || density === 'dense' || compactDensity;
  const coverSize = isCompact ? 36 : 42;

  // Track Badges
  const isLocal = Boolean(track.source === 'local' || track.source === 'local_dir' || track.filePath);
  const isYouTube = Boolean(track.source === 'youtube' || track.youtubeId);

  return (
    <div
      data-context-type="track"
      data-track-id={track.id}
      style={style}
      draggable={draggable && !isSelectionActive}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={handleRowClick}
      onContextMenu={handleContextMenu}
      {...(selection?.press || {})}
      className={cn(
        'group relative flex items-center justify-between w-full rounded-2xl select-none transition-colors cursor-pointer content-visibility-auto',
        isCompact ? 'px-2.5 py-1.5 min-h-[44px]' : 'px-3 sm:px-3.5 py-2.5 min-h-[56px]',
        isSelected
          ? 'bg-[var(--accent-surface)] text-white font-semibold'
          : isCurrent
          ? 'bg-[var(--accent-surface)] text-[var(--accent-strong)] font-semibold'
          : 'hover:bg-slate-800/60 text-slate-200',
        className
      )}
    >
      {/* Left Region: Leading / Drag Handle / Selection Checkbox / Index & Cover & Info */}
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
        {/* Custom Leading slot or Drag Handle */}
        {leading || dragHandle}

        {/* Selection Checkbox */}
        {isSelectionActive && (
          <div
            className="flex items-center justify-center shrink-0 w-6 h-6"
            onClick={(e) => {
              e.stopPropagation();
              selection?.onToggle?.();
            }}
          >
            <div
              className={cn(
                'w-4 h-4 rounded border flex items-center justify-center transition-colors',
                isSelected
                  ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'border-slate-600 bg-slate-800/80 group-hover:border-slate-500'
              )}
            >
              {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
            </div>
          </div>
        )}

        {/* Numeric Index / Play Hover Indicator (when in list mode and not selection active) */}
        {showIndex && typeof index === 'number' && !isSelectionActive && !leading && (
          <div className="relative flex h-6 w-6 items-center justify-center shrink-0 text-slate-500">
            {isTrackPlaying ? (
              <div className="flex items-end gap-0.5 h-3.5 w-3.5 justify-center">
                <span className="w-1 bg-[var(--accent)] h-full animate-pulse" />
                <span className="w-1 bg-[var(--accent)] h-2/3 animate-pulse delay-75" />
                <span className="w-1 bg-[var(--accent)] h-4/5 animate-pulse delay-150" />
              </div>
            ) : isCurrent ? (
              <Play className="h-3.5 w-3.5 fill-current text-[var(--accent-strong)]" />
            ) : (
              <>
                <span className="text-xs font-mono tabular-nums group-hover:hidden">
                  {index + 1}
                </span>
                <Play className="hidden group-hover:block h-3.5 w-3.5 fill-current text-[var(--accent-strong)] ml-0.5" />
              </>
            )}
          </div>
        )}

        {/* Cover Thumbnail */}
        {showCoverArt && (
          <div
            className="relative shrink-0 overflow-hidden rounded-xl bg-slate-950 border border-white/10 shadow-sm"
            style={{ width: `${coverSize}px`, height: `${coverSize}px` }}
          >
            <ArtworkImage
              src={track.coverArt}
              coverKey={track.coverKey}
              alt={track.title}
              width={coverSize}
              height={coverSize}
              className="h-full w-full object-cover"
            />
            {isTrackPlaying && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/55">
                <Pause className="h-4 w-4 text-white keep-white-text fill-white" />
              </div>
            )}
          </div>
        )}

        {/* Track Title, Artist, Badges */}
        <div className="min-w-0 pr-2 sm:pr-4 flex-1">
          <div className="flex items-center gap-2">
            <p
              className={cn(
                'text-xs sm:text-sm font-semibold truncate',
                isCurrent ? 'text-[var(--accent-strong)] font-bold' : 'text-slate-100 group-hover:text-white'
              )}
            >
              {track.title}
            </p>

            {/* Source / Format Badges */}
            {showBadges && (
              <div className="hidden sm:flex items-center gap-1 shrink-0">
                {isLocal && (
                  <span className="inline-flex items-center gap-0.5 rounded-lg bg-sky-500/15 border border-sky-500/30 px-1.5 py-0.2 text-2xs font-bold text-sky-400">
                    <HardDrive className="w-2.5 h-2.5" /> LOCAL
                  </span>
                )}
                {isYouTube && (
                  <span className="inline-flex items-center gap-0.5 rounded-lg bg-rose-500/15 border border-rose-500/30 px-1.5 py-0.2 text-2xs font-bold text-rose-400">
                    <Youtube className="w-2.5 h-2.5" /> YT
                  </span>
                )}
                {track.format && (
                  <span className="rounded bg-slate-800/80 px-1 py-0.2 text-2xs font-mono text-slate-400 uppercase">
                    {track.format}
                  </span>
                )}
              </div>
            )}
          </div>

          <p className="text-[11px] sm:text-xs text-slate-400 truncate mt-0.5">
            {track.artist || 'Unknown Artist'}
            {showAlbum && track.album && (
              <span className="hidden md:inline text-slate-500"> • {track.album}</span>
            )}
          </p>
        </div>
      </div>

      {/* Right Region: Custom Trailing Slot OR Album / Duration / Favorite / More Menu */}
      {trailing ? (
        <div className="shrink-0 flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
          {trailing}
        </div>
      ) : (
        <div className="flex items-center gap-3 sm:gap-5 shrink-0 text-xs text-slate-400">
          {/* Duration */}
          <span className="font-mono tabular-nums text-slate-400 text-2xs sm:text-xs min-w-[34px] text-right">
            {formatDurationSafe(track.duration)}
          </span>

          {/* Favorite Toggle */}
          {showFavorite && (
            <IconButton
              type="button"
              size="sm"
              variant="ghost"
              onClick={(e) => {
                e.stopPropagation();
                actions.toggleFavorite?.(track.id);
              }}
              aria-label={track.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            >
              <Heart
                className={cn('h-4 w-4', track.isFavorite ? 'fill-rose-500 text-rose-500' : '')}
              />
            </IconButton>
          )}

          {/* More Options Context Menu Trigger */}
          {showMoreOptions && (
            <IconButton
              type="button"
              size="sm"
              variant="ghost"
              onClick={(e) => {
                e.stopPropagation();
                openContextMenuGlobal(e, {
                  type: 'track',
                  track,
                });
              }}
              aria-label="Track options"
            >
              <MoreVertical className="h-4 w-4" />
            </IconButton>
          )}
        </div>
      )}
    </div>
  );
}, (prev, next) => {
  // Custom comparator for React.memo performance
  return (
    prev.track.id === next.track.id &&
    prev.track.title === next.track.title &&
    prev.track.artist === next.track.artist &&
    prev.track.album === next.track.album &&
    prev.track.coverArt === next.track.coverArt &&
    prev.track.coverKey === next.track.coverKey &&
    prev.track.tagsDirty === next.track.tagsDirty &&
    prev.track.bpm === next.track.bpm &&
    prev.track.format === next.track.format &&
    prev.track.duration === next.track.duration &&
    prev.track.isFavorite === next.track.isFavorite &&
    prev.track.isOfflineCached === next.track.isOfflineCached &&
    prev.isCurrent === next.isCurrent &&
    prev.isPlaying === next.isPlaying &&
    prev.index === next.index &&
    prev.selection?.isSelected === next.selection?.isSelected &&
    prev.selection?.isSelecting === next.selection?.isSelecting &&
    prev.density === next.density &&
    prev.variant === next.variant &&
    prev.className === next.className
  );
});
