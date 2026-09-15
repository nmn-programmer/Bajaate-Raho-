'use client';

import React from 'react';
import { Track, Playlist } from '@/types/audio';
import { ListMusic } from 'lucide-react';

interface PlaylistCoverProps {
  playlist: Playlist;
  tracks: Track[];
  className?: string;
}

export function PlaylistCover({ playlist, tracks, className = "h-full w-full object-cover" }: PlaylistCoverProps) {
  // If playlist has explicit custom coverArt that is not an unsplash fallback
  if (playlist.coverArt && !playlist.coverArt.includes('unsplash')) {
    return (
      <img
        src={playlist.coverArt}
        alt={playlist.name}
        className={className}
        referrerPolicy="no-referrer"
      />
    );
  }

  // Gather unique track cover arts belonging to this playlist
  const trackMap = new Map(tracks.map((t) => [t.id, t]));
  const covers: string[] = [];
  if (playlist.trackIds) {
    for (const id of playlist.trackIds) {
      const tr = trackMap.get(id);
      if (tr && tr.coverArt && !covers.includes(tr.coverArt) && !tr.coverArt.includes('unsplash')) {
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
          <img key={i} src={img} alt="Track thumb" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
        ))}
      </div>
    );
  }

  if (covers.length === 1) {
    return (
      <img src={covers[0]} alt={playlist.name} className={className} referrerPolicy="no-referrer" />
    );
  }

  if (covers.length === 2 || covers.length === 3) {
    return (
      <div className={`grid grid-cols-2 h-full w-full overflow-hidden ${className}`}>
        <img src={covers[0]} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
        <div className="grid grid-rows-2 h-full w-full overflow-hidden">
          <img src={covers[1]} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
          {covers[2] ? (
            <img src={covers[2]} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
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
    <div className={`flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900 text-orange-400/80 ${className}`}>
      <ListMusic className="h-6 w-6" />
    </div>
  );
}
