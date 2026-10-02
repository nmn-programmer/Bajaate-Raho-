'use client';

import React, { useState } from 'react';
import { Track, Playlist } from '@/types/audio';
import { ListMusic } from 'lucide-react';
import { ArtworkImage } from './ArtworkImage';

interface PlaylistCoverProps {
  playlist: Playlist;
  tracks: Track[];
  className?: string;
}

export function PlaylistCover({ playlist, tracks, className = "h-full w-full object-cover" }: PlaylistCoverProps) {
  const [hasExplicitError, setHasExplicitError] = useState(false);

  // If playlist has explicit custom coverArt
  if (playlist.coverArt && !hasExplicitError) {
    return (
      <ArtworkImage
        src={playlist.coverArt}
        alt={playlist.name}
        className={className}
        fallbackIcon={<ListMusic className="h-6 w-6 text-orange-400" />}
      />
    );
  }

  // Gather unique track cover arts belonging to this playlist
  const trackMap = new Map(tracks.map((t) => [t.id, t]));
  const covers: string[] = [];
  if (playlist.trackIds) {
    for (const id of playlist.trackIds) {
      const tr = trackMap.get(id);
      if (tr && tr.coverArt && !covers.includes(tr.coverArt)) {
        covers.push(tr.coverArt);
        if (covers.length >= 4) break;
      }
    }
  }

  // 4-quadrant thumbnail grid view (Songs thumbnail grid)
  if (covers.length >= 4) {
    return (
      <div className={`grid grid-cols-2 grid-rows-2 h-full w-full overflow-hidden ${className}`}>
        {covers.slice(0, 4).map((img, i) => (
          <ArtworkImage key={`${img}-${i}`} src={img} alt="Track thumb" className="h-full w-full object-cover" />
        ))}
      </div>
    );
  }

  if (covers.length === 1) {
    return (
      <ArtworkImage src={covers[0]} alt={playlist.name} className={className} />
    );
  }

  if (covers.length === 2 || covers.length === 3) {
    return (
      <div className={`grid grid-cols-2 h-full w-full overflow-hidden ${className}`}>
        <ArtworkImage src={covers[0]} alt="" className="h-full w-full object-cover" />
        <div className="grid grid-rows-2 h-full w-full overflow-hidden">
          <ArtworkImage src={covers[1]} alt="" className="h-full w-full object-cover" />
          {covers[2] ? (
            <ArtworkImage src={covers[2]} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="bg-slate-800 flex items-center justify-center text-orange-400">
              <ListMusic className="h-4 w-4" />
            </div>
          )}
        </div>
      </div>
    );
  }

  // Fallback: gradient tile with icon
  return (
    <ArtworkImage
      src={null}
      alt={playlist.name}
      className={className}
      fallbackIcon={<ListMusic className="h-6 w-6 text-orange-400/90" />}
    />
  );
}
