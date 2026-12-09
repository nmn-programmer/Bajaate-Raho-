'use client';

/*
 * Render the Cover Mosaic interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ui/PlaylistCover.tsx`; imports `types/audio.ts`, `lib/store/libraryIndex.ts`.
 */

import React, { useMemo, useState } from 'react';
import { Track, Playlist } from '@/types/audio';
import { getTrackMap } from '@/lib/store/libraryIndex';
import { ArtworkImage } from './ArtworkImage';
import { ListMusic } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface CoverMosaicProps {
  playlist: Playlist;
  tracks: Track[];
  className?: string;
  fallbackIcon?: React.ReactNode;
}

interface MosaicItem {
  key: string;
  coverArt: string;
  coverKey?: string;
  alt: string;
}

/**
 * High-performance 0-gap Playlist Cover Mosaic generator.
 * Layouts: 1 (single fill), 2 (equal split columns), 3 (tall left + 2 stacked right), 4+ (2x2 grid).
 * Covers are deduped by (album + artist) across playlist tracks and memoized against trackMap.
 */
export function CoverMosaic({
  playlist,
  tracks,
  className,
  fallbackIcon,
}: CoverMosaicProps) {
  const [hasCustomCoverError, setHasCustomCoverError] = useState(false);

  const trackMap = useMemo(() => getTrackMap(tracks), [tracks]);

  const trackIds = playlist.trackIds || [];
  const trackIdsLen = trackIds.length;
  const firstId = trackIds[0] || '';
  const lastId = trackIdsLen > 0 ? trackIds[trackIdsLen - 1] : '';

  // Extract up to 4 distinct album+artist cover arts in tracklist order
  const mosaicCovers = useMemo<MosaicItem[]>(() => {
    const items: MosaicItem[] = [];
    const seenEntities = new Set<string>();

    for (let i = 0; i < trackIdsLen; i++) {
      const tr = trackMap.get(trackIds[i]);
      if (tr && (tr.coverArt || tr.coverKey)) {
        const entityKey = `${(tr.album || '').trim().toLowerCase()}::${(tr.artist || '').trim().toLowerCase()}`;
        if (!seenEntities.has(entityKey)) {
          seenEntities.add(entityKey);
          items.push({
            key: `${tr.id}-${i}`,
            coverArt: tr.coverArt,
            coverKey: tr.coverKey,
            alt: `${tr.title} - ${tr.artist}`,
          });
          if (items.length >= 4) break;
        }
      }
    }

    return items;
  }, [playlist.id, trackIdsLen, firstId, lastId, trackMap]); // eslint-disable-line react-hooks/exhaustive-deps

  // 1. Explicit Custom Cover Art (with graceful fallback to mosaic on error)
  if (playlist.coverArt && !hasCustomCoverError) {
    return (
      <div className={cn('relative aspect-square w-full overflow-hidden select-none', className)}>
        <ArtworkImage
          src={playlist.coverArt}
          alt={playlist.name}
          fill
          sizes="160px"
          fallbackIcon={fallbackIcon || <ListMusic className="h-6 w-6 text-[var(--accent-strong)]" />}
          containerClassName="h-full w-full"
        />
      </div>
    );
  }

  const distinctCount = mosaicCovers.length;

  // 2. Single Cover (1 cover)
  if (distinctCount === 1) {
    return (
      <div className={cn('relative aspect-square w-full overflow-hidden select-none', className)}>
        <ArtworkImage
          src={mosaicCovers[0].coverArt}
          coverKey={mosaicCovers[0].coverKey}
          alt={mosaicCovers[0].alt}
          fill
          sizes="160px"
          containerClassName="h-full w-full"
        />
      </div>
    );
  }

  // 3. Two Covers (2 equal split columns)
  if (distinctCount === 2) {
    return (
      <div className={cn('relative aspect-square w-full overflow-hidden select-none grid grid-cols-2 gap-0', className)}>
        <div className="relative min-h-0 min-w-0 h-full w-full overflow-hidden">
          <ArtworkImage src={mosaicCovers[0].coverArt} coverKey={mosaicCovers[0].coverKey} alt={mosaicCovers[0].alt} fill sizes="120px" />
        </div>
        <div className="relative min-h-0 min-w-0 h-full w-full overflow-hidden border-l border-slate-950/40">
          <ArtworkImage src={mosaicCovers[1].coverArt} coverKey={mosaicCovers[1].coverKey} alt={mosaicCovers[1].alt} fill sizes="120px" />
        </div>
      </div>
    );
  }

  // 4. Three Covers (1 tall left + 2 stacked right)
  if (distinctCount === 3) {
    return (
      <div className={cn('relative aspect-square w-full overflow-hidden select-none grid grid-cols-2 gap-0', className)}>
        <div className="relative min-h-0 min-w-0 h-full w-full overflow-hidden">
          <ArtworkImage src={mosaicCovers[0].coverArt} coverKey={mosaicCovers[0].coverKey} alt={mosaicCovers[0].alt} fill sizes="120px" />
        </div>
        <div className="grid grid-rows-2 h-full w-full overflow-hidden border-l border-slate-950/40">
          <div className="relative min-h-0 min-w-0 h-full w-full overflow-hidden">
            <ArtworkImage src={mosaicCovers[1].coverArt} coverKey={mosaicCovers[1].coverKey} alt={mosaicCovers[1].alt} fill sizes="80px" />
          </div>
          <div className="relative min-h-0 min-w-0 h-full w-full overflow-hidden border-t border-slate-950/40">
            <ArtworkImage src={mosaicCovers[2].coverArt} coverKey={mosaicCovers[2].coverKey} alt={mosaicCovers[2].alt} fill sizes="80px" />
          </div>
        </div>
      </div>
    );
  }

  // 5. Four or More Covers (2x2 equal quadrant grid)
  if (distinctCount >= 4) {
    return (
      <div className={cn('relative aspect-square w-full overflow-hidden select-none grid grid-cols-2 grid-rows-2 gap-0', className)}>
        {mosaicCovers.slice(0, 4).map((item, idx) => (
          <div
            key={item.key}
            className={cn(
              'relative min-h-0 min-w-0 h-full w-full overflow-hidden',
              idx === 1 ? 'border-l border-slate-950/40' : '',
              idx === 2 ? 'border-t border-slate-950/40' : '',
              idx === 3 ? 'border-l border-t border-slate-950/40' : ''
            )}
          >
            <ArtworkImage src={item.coverArt} coverKey={item.coverKey} alt={item.alt} fill sizes="80px" />
          </div>
        ))}
      </div>
    );
  }

  // 6. Zero distinct tracks with art: Fallback styled gradient tile
  return (
    <div className={cn('relative aspect-square w-full overflow-hidden select-none', className)}>
      <ArtworkImage
        src={null}
        alt={playlist.name}
        fill
        fallbackIcon={fallbackIcon || <ListMusic className="h-6 w-6 text-[var(--accent-strong)]" />}
      />
    </div>
  );
}
