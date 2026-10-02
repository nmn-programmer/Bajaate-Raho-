'use client';

import React, { useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Track } from '@/types/audio';
import { ArtworkImage } from './ArtworkImage';
import { CheckSquare, Square, Music } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface VirtualizedTrackListProps {
  tracks: Track[];
  currentTrackId?: string;
  isPlaying?: boolean;
  selectedTrackIds?: string[];
  onSelectTrack?: (track: Track, index: number, isAlt?: boolean) => void;
  onToggleSelect?: (trackId: string, index: number, isAlt?: boolean) => void;
  showCheckbox?: boolean;
  showCoverArt?: boolean;
  maxHeight?: string;
  itemHeight?: number;
  emptyMessage?: string;
  rightAction?: (track: Track, index: number) => React.ReactNode;
  className?: string;
}

export function VirtualizedTrackList({
  tracks,
  currentTrackId,
  isPlaying = false,
  selectedTrackIds = [],
  onSelectTrack,
  onToggleSelect,
  showCheckbox = false,
  showCoverArt = true,
  maxHeight = '500px',
  itemHeight = 52,
  emptyMessage = 'No tracks found',
  rightAction,
  className,
}: VirtualizedTrackListProps) {
  const parentRef = useRef<HTMLDivElement>(null);

  const virtualizer = useVirtualizer({
    count: tracks.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => itemHeight,
    overscan: 10,
  });

  if (tracks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-8 text-center text-slate-500 space-y-2">
        <Music className="h-8 w-8 opacity-40" />
        <p className="text-xs font-semibold">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div
      ref={parentRef}
      style={{ maxHeight }}
      className={cn('overflow-y-auto divide-y divide-slate-800/40 relative overscroll-contain pb-6', className)}
    >
      <div
        style={{
          height: `${virtualizer.getTotalSize()}px`,
          width: '100%',
          position: 'relative',
        }}
      >
        {virtualizer.getVirtualItems().map((virtualRow) => {
          const track = tracks[virtualRow.index];
          const idx = virtualRow.index;
          const isCurrent = currentTrackId === track.id;
          const isSelected = selectedTrackIds.includes(track.id);

          return (
            <div
              key={track.id}
              data-index={virtualRow.index}
              ref={virtualizer.measureElement}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                transform: `translate3d(0, ${virtualRow.start}px, 0)`,
                willChange: 'transform',
                contain: 'layout style paint',
              }}
              onClick={(e) => {
                if (onSelectTrack) {
                  onSelectTrack(track, idx, e.altKey);
                }
              }}
              className={cn(
                'flex items-center justify-between px-3 py-2 cursor-pointer transition-colors select-none content-visibility-auto min-h-[44px] touch-pan-y',
                isSelected
                  ? 'bg-orange-500/20 text-white font-semibold'
                  : isCurrent
                  ? 'bg-orange-500/10 text-white font-semibold'
                  : 'hover:bg-slate-900/60 text-slate-300'
              )}
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                {showCheckbox && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (onToggleSelect) {
                        onToggleSelect(track.id, idx, e.altKey);
                      }
                    }}
                    className="p-1 text-slate-400 hover:text-orange-400 transition-colors"
                  >
                    {isSelected ? (
                      <CheckSquare className="h-4 w-4 text-orange-400" />
                    ) : (
                      <Square className="h-4 w-4 text-slate-600" />
                    )}
                  </button>
                )}

                {showCoverArt && (
                  <ArtworkImage
                    src={track.coverArt}
                    alt={track.title}
                    width={36}
                    height={36}
                    className="rounded-lg object-cover"
                  />
                )}

                <div className="min-w-0 flex-1">
                  <p className={cn('truncate text-xs font-bold', isCurrent ? 'text-orange-400' : 'text-white')}>
                    {track.title}
                  </p>
                  <p className="truncate text-[11px] text-slate-400">{track.artist}</p>
                </div>
              </div>

              {rightAction && (
                <div className="shrink-0 ml-2" role="group" aria-label="Action controls" onClick={(e) => e.stopPropagation()}>
                  {rightAction(track, idx)}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
