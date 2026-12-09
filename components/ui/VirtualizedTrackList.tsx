'use client';

/*
 * Render the Virtualized Track List interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ui/index.ts`; imports `types/audio.ts`, `components/ui/track/TrackRow.tsx`.
 */

import React, { useRef, useEffect } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Track } from '@/types/audio';
import { TrackRow } from '@/components/ui/track/TrackRow';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Music } from 'lucide-react';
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
  itemHeight = 56,
  emptyMessage = 'No tracks found',
  rightAction,
  className,
}: VirtualizedTrackListProps) {
  const [{ compactDensity }] = usePlayerStore((s) => ({
    compactDensity: Boolean(s.customization?.compactDensity),
  }));
  const parentRef = useRef<HTMLDivElement>(null);
  const resolvedHeight = compactDensity ? Math.min(itemHeight, 44) : itemHeight;

  const virtualizer = useVirtualizer({
    count: tracks.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => resolvedHeight,
    overscan: 10,
  });

  useEffect(() => {
    virtualizer.measure();
  }, [resolvedHeight, virtualizer]);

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
            >
              <TrackRow
                track={track}
                index={idx}
                isCurrent={isCurrent}
                isPlaying={isCurrent && isPlaying}
                showCoverArt={showCoverArt}
                showIndex={!showCheckbox}
                selection={
                  showCheckbox
                    ? {
                        isSelecting: true,
                        isSelected,
                        onToggle: () => onToggleSelect?.(track.id, idx),
                      }
                    : undefined
                }
                onPlay={(e) => onSelectTrack?.(track, idx, e?.altKey)}
                trailing={rightAction ? rightAction(track, idx) : undefined}
                className="rounded-none hover:bg-slate-900/60"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
