'use client';

/*
 * Render the Granular Skeleton interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `app/page.tsx`, `components/ui/Skeleton.tsx`; imports `lib/utils.ts`, `components/ui/Skeleton.tsx`.
 */

import React from 'react';
import { cn } from '@/lib/utils';
import { Skeleton } from './Skeleton';

/**
 * Common GPU-accelerated skeleton block (T15.6)
 * Delegates to the base Skeleton primitive with shared transform-only shimmer.
 */
export function SkeletonBlock({
  className,
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return <Skeleton className={className} style={style} />;
}

/**
 * Granular Skeleton for a Single Track Row (List View)
 * Matches LibraryView and ArtistsView list rows down to the pixel.
 */
export function SongRowSkeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'flex items-center justify-between px-3.5 sm:px-4 py-2.5 min-h-[52px] select-none border-b border-slate-800/30',
        className
      )}
      aria-hidden="true"
    >
      {/* Left: Index, Thumbnail & Title/Artist */}
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <SkeletonBlock className="h-4 w-5 rounded shrink-0 opacity-40" />
        <SkeletonBlock className="h-10 w-10 sm:h-11 sm:w-11 rounded-lg shrink-0" />
        <div className="space-y-1.5 min-w-0 flex-1 max-w-xs sm:max-w-md">
          <SkeletonBlock className="h-3.5 w-3/4 rounded" />
          <SkeletonBlock className="h-2.5 w-1/2 rounded opacity-60" />
        </div>
      </div>

      {/* Right: Duration & Actions */}
      <div className="flex items-center gap-3 shrink-0">
        <SkeletonBlock className="h-3 w-10 rounded hidden sm:inline-block opacity-50" />
        <SkeletonBlock className="h-7 w-7 rounded-lg opacity-40" />
      </div>
    </div>
  );
}

/**
 * Granular Skeleton for a Single Track Card (Grid View)
 * Matches LibraryView grid card dimensions and aspect ratio.
 */
export function SongCardSkeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-slate-800/80 bg-slate-900/40 p-3 select-none flex flex-col justify-between',
        className
      )}
      aria-hidden="true"
    >
      <div>
        {/* Square Album Cover Skeleton */}
        <div className="relative aspect-square w-full rounded-xl overflow-hidden mb-2.5 bg-slate-800/50">
          <SkeletonBlock className="h-full w-full rounded-xl" />
        </div>

        {/* Title & Artist */}
        <SkeletonBlock className="h-3.5 w-4/5 rounded mb-1.5" />
        <SkeletonBlock className="h-2.5 w-3/5 rounded opacity-60" />
      </div>

      {/* Meta Footer */}
      <div className="mt-3 flex items-center justify-between pt-1 border-t border-slate-800/30">
        <SkeletonBlock className="h-2.5 w-12 rounded opacity-50" />
        <SkeletonBlock className="h-2.5 w-8 rounded opacity-50" />
      </div>
    </div>
  );
}

/**
 * Granular Skeleton for an Artist Avatar Card (Grid View)
 * Matches ArtistsView directory grid card.
 */
export function ArtistCardSkeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'flex flex-col items-center text-center rounded-3xl border border-slate-800/80 bg-slate-900/70 p-3.5 sm:p-4 select-none min-w-0',
        className
      )}
      aria-hidden="true"
    >
      {/* Circular Avatar with Vinyl Groove Ring */}
      <div className="relative mb-3 h-24 w-24 sm:h-32 sm:w-32 shrink-0">
        <div className="absolute inset-0 rounded-full border-2 border-slate-800/50" />
        <SkeletonBlock className="h-full w-full rounded-full" />
      </div>

      {/* Artist Name */}
      <SkeletonBlock className="h-4 w-28 rounded-lg mb-2" />

      {/* Song & Album Counts */}
      <div className="flex items-center justify-center gap-1.5 w-full">
        <SkeletonBlock className="h-2.5 w-12 rounded opacity-60" />
        <span className="text-slate-700 text-xs">·</span>
        <SkeletonBlock className="h-2.5 w-14 rounded opacity-60" />
      </div>

      {/* Genre Tag */}
      <SkeletonBlock className="h-2.5 w-16 rounded mt-2 opacity-40" />
    </div>
  );
}

/**
 * Granular Skeleton for an Artist List Row
 * Matches ArtistsView directory list view row.
 */
export function ArtistRowSkeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-3 rounded-2xl p-2.5 sm:px-4 bg-slate-900/40 border border-slate-800/40 select-none min-h-[58px]',
        className
      )}
      aria-hidden="true"
    >
      <div className="flex items-center gap-3.5 min-w-0 flex-1">
        <SkeletonBlock className="w-5 h-4 rounded text-center opacity-40" />
        <SkeletonBlock className="h-11 w-11 sm:h-12 sm:w-12 rounded-full shrink-0" />
        <div className="space-y-1.5 min-w-0 flex-1">
          <SkeletonBlock className="h-4 w-36 rounded" />
          <div className="flex items-center gap-2">
            <SkeletonBlock className="h-2.5 w-16 rounded opacity-60" />
            <SkeletonBlock className="h-2.5 w-16 rounded opacity-60" />
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <SkeletonBlock className="h-3 w-14 rounded hidden sm:inline-block opacity-50" />
        <SkeletonBlock className="h-8 w-8 rounded-full opacity-60" />
      </div>
    </div>
  );
}

/**
 * Composite Container Skeletons
 */
export function SongListSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="rounded-2xl border border-slate-800/80 bg-slate-900/30 overflow-hidden divide-y divide-slate-800/30">
      {Array.from({ length: count }).map((_, i) => (
        <SongRowSkeleton key={`skel-song-row-${i}`} />
      ))}
    </div>
  );
}

export function SongGridSkeleton({ count = 10 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3.5 sm:gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <SongCardSkeleton key={`skel-song-card-${i}`} />
      ))}
    </div>
  );
}

export function ArtistGridSkeleton({ count = 12 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 sm:gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <ArtistCardSkeleton key={`skel-artist-card-${i}`} />
      ))}
    </div>
  );
}

export function ArtistListSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="space-y-1.5 rounded-3xl border border-slate-800/80 bg-slate-900/60 p-2 sm:p-3">
      {Array.from({ length: count }).map((_, i) => (
        <ArtistRowSkeleton key={`skel-artist-row-${i}`} />
      ))}
    </div>
  );
}
