'use client';

/*
 * Render the Smart Id Artwork Picker interface in the workspace screens area.
 * Show this component’s content and handle its user actions.
 * Used by `components/workspace/SmartIdentificationView.tsx`; imports `lib/smart-id/types.ts`.
 */

import React from 'react';
import { SmartArtwork } from '@/lib/smart-id/types';
import { Check, Sparkles, Image as ImageIcon } from 'lucide-react';

interface SmartIdArtworkPickerProps {
  artworks: SmartArtwork[];
  selectedUrl: string | null;
  onSelect: (art: SmartArtwork) => void;
}

export function SmartIdArtworkPicker({
  artworks,
  selectedUrl,
  onSelect,
}: SmartIdArtworkPickerProps) {
  if (!artworks || artworks.length === 0) return null;

  const getSourceLabel = (src: string) => {
    switch (src) {
      case 'itunes':
        return 'Apple Music (1400px Master)';
      case 'spotify':
        return 'Spotify (640px)';
      case 'ytm':
        return 'YouTube Music (1080px)';
      case 'coverartarchive':
      case 'musicbrainz':
        return 'Cover Art Archive';
      default:
        return 'Public CDN';
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span className="font-semibold text-slate-300 flex items-center gap-1.5">
          <ImageIcon className="h-3.5 w-3.5 text-orange-400" />
          Select Discovered Cover Art
        </span>
        <span className="text-[11px] text-slate-500">
          {artworks.length} {artworks.length === 1 ? 'source' : 'sources available'}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {artworks.map((art, idx) => {
          const isSelected = selectedUrl === art.url;
          return (
            <button
              key={`${art.url}-${idx}`}
              type="button"
              onClick={() => onSelect(art)}
              className={`focus-ring hit-44 group relative flex flex-col items-center p-2 rounded-xl border text-left transition-all cursor-pointer ${
                isSelected
                  ? 'bg-orange-500/10 border-orange-500/80 ring-1 ring-orange-500/50 shadow-md shadow-orange-500/10'
                  : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 hover:bg-slate-900/60'
              }`}
            >
              <div className="relative aspect-square w-full rounded-lg overflow-hidden bg-slate-900 mb-2">
                <img
                  src={art.url}
                  alt={getSourceLabel(art.source)}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                {isSelected && (
                  <div className="absolute inset-0 bg-orange-500/25 flex items-center justify-center">
                    <div className="h-6 w-6 rounded-full bg-orange-500 text-slate-950 flex items-center justify-center shadow-lg">
                      <Check className="h-4 w-4 stroke-[3]" />
                    </div>
                  </div>
                )}
                {art.isHighRes && (
                  <div className="absolute top-1.5 right-1.5 bg-slate-950/90 text-orange-300 border border-orange-500/30 rounded px-1.5 py-0.5 text-2xs font-bold font-mono">
                    {art.width}×{art.height}
                  </div>
                )}
              </div>

              <div className="w-full flex items-center justify-between text-[11px]">
                <span className="font-medium text-slate-300 truncate">
                  {getSourceLabel(art.source)}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
