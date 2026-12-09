'use client';

/*
 * Provide fallbacks logic for loading.
 * Keep this loading behavior reusable across the app.
 * Uses `lib/nav/tabs.ts`, `components/ui/GranularSkeleton.tsx`.
 */

import React from 'react';
import { TabId } from '@/lib/nav/tabs';
import {
  SkeletonBlock,
  SongRowSkeleton,
  SongCardSkeleton,
  ArtistCardSkeleton,
  ArtistRowSkeleton,
  SongListSkeleton,
  SongGridSkeleton,
  ArtistGridSkeleton,
  ArtistListSkeleton,
} from '@/components/ui/GranularSkeleton';

// Re-export granular skeletons so all components share the unified skeleton family (T13d.2c)
export {
  SkeletonBlock,
  SongRowSkeleton,
  SongCardSkeleton,
  ArtistCardSkeleton,
  ArtistRowSkeleton,
  SongListSkeleton,
  SongGridSkeleton,
  ArtistGridSkeleton,
  ArtistListSkeleton,
};

export const ROW_H = 56;
export const CARD_ASPECT = '1 / 1';

/**
 * Standard Layout-Matched Header Skeleton
 */
function HeaderFallback({ subtitleWidth = 'w-72', titleWidth = 'w-56' }: { subtitleWidth?: string; titleWidth?: string }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl border border-slate-800/80 bg-slate-900/40">
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <SkeletonBlock className="h-5 w-5 rounded-lg shrink-0 opacity-60" />
          <SkeletonBlock className={`h-5 ${titleWidth} rounded-lg`} />
        </div>
        <SkeletonBlock className={`h-3 ${subtitleWidth} rounded opacity-50`} />
      </div>
      <div className="flex items-center gap-2">
        <SkeletonBlock className="h-8 w-24 rounded-xl opacity-60" />
        <SkeletonBlock className="h-8 w-8 rounded-xl opacity-40" />
      </div>
    </div>
  );
}

/**
 * Fallback for Audio Library
 */
export function LibraryFallback() {
  return (
    <div className="flex flex-col space-y-4 w-full">
      <HeaderFallback titleWidth="w-48" subtitleWidth="w-80" />
      <div className="flex items-center justify-between gap-3 p-2 bg-slate-950/60 rounded-xl border border-slate-800/60">
        <SkeletonBlock className="h-8 w-44 rounded-lg opacity-50" />
        <div className="flex items-center gap-2">
          <SkeletonBlock className="h-8 w-20 rounded-lg opacity-50" />
          <SkeletonBlock className="h-8 w-8 rounded-lg opacity-40" />
        </div>
      </div>
      <SongListSkeleton count={10} />
    </div>
  );
}

/**
 * Fallback for Artists View
 */
export function ArtistsFallback() {
  return (
    <div className="flex flex-col space-y-4 w-full">
      <HeaderFallback titleWidth="w-44" subtitleWidth="w-64" />
      <div className="flex items-center justify-between gap-3 p-2 bg-slate-950/60 rounded-xl border border-slate-800/60">
        <SkeletonBlock className="h-8 w-48 rounded-lg opacity-50" />
        <SkeletonBlock className="h-8 w-28 rounded-lg opacity-40" />
      </div>
      <ArtistGridSkeleton count={12} />
    </div>
  );
}

/**
 * Fallback for Playlists View
 */
export function PlaylistsFallback() {
  return (
    <div className="space-y-6 w-full">
      <HeaderFallback titleWidth="w-52" subtitleWidth="w-72" />
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={`pl-fallback-${i}`} className="p-3 rounded-2xl border border-slate-800/80 bg-slate-900/40 space-y-3">
            <SkeletonBlock className="aspect-square w-full rounded-xl" />
            <SkeletonBlock className="h-4 w-4/5 rounded" />
            <SkeletonBlock className="h-3 w-1/2 rounded opacity-50" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Fallback for AI Magic & Vibes
 */
export function AiMagicFallback() {
  return (
    <div className="space-y-6 w-full">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        <div className="lg:col-span-2 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 space-y-3">
          <SkeletonBlock className="h-5 w-60 rounded" />
          <SkeletonBlock className="h-3 w-4/5 rounded opacity-50" />
          <div className="flex gap-2 pt-2">
            <SkeletonBlock className="h-7 w-28 rounded-lg opacity-60" />
            <SkeletonBlock className="h-7 w-28 rounded-lg opacity-60" />
            <SkeletonBlock className="h-7 w-28 rounded-lg opacity-60" />
          </div>
        </div>
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 space-y-2">
          <SkeletonBlock className="h-4 w-32 rounded" />
          <SkeletonBlock className="h-10 w-full rounded-xl opacity-60" />
        </div>
      </div>
      <div className="rounded-3xl border border-slate-800/80 bg-slate-900/40 p-6 space-y-4">
        <SkeletonBlock className="h-4 w-48 rounded" />
        <SkeletonBlock className="h-20 w-full rounded-2xl opacity-60" />
        <div className="flex gap-2">
          <SkeletonBlock className="h-6 w-24 rounded-full opacity-40" />
          <SkeletonBlock className="h-6 w-32 rounded-full opacity-40" />
          <SkeletonBlock className="h-6 w-28 rounded-full opacity-40" />
        </div>
      </div>
    </div>
  );
}

/**
 * Fallback for Smart Identification / Tagging
 */
export function TaggingFallback() {
  return (
    <div className="space-y-6 pb-12 w-full">
      <HeaderFallback titleWidth="w-56" subtitleWidth="w-96" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 space-y-3">
          <SkeletonBlock className="h-8 w-full rounded-xl" />
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={`tag-row-${i}`} className="flex items-center gap-3 p-2.5 rounded-xl border border-slate-800/40 bg-slate-950/40">
                <SkeletonBlock className="h-10 w-10 rounded-lg shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <SkeletonBlock className="h-3 w-3/4 rounded" />
                  <SkeletonBlock className="h-2.5 w-1/2 rounded opacity-50" />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="lg:col-span-7 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
          <div className="flex items-center gap-3.5 border-b border-slate-800 pb-4">
            <SkeletonBlock className="h-14 w-14 rounded-xl shrink-0" />
            <div className="space-y-2 flex-1">
              <SkeletonBlock className="h-4 w-48 rounded" />
              <SkeletonBlock className="h-3 w-32 rounded opacity-50" />
            </div>
          </div>
          <SkeletonBlock className="h-36 w-full rounded-xl opacity-60" />
        </div>
      </div>
    </div>
  );
}

/**
 * Fallback for Remote Drives
 */
export function DrivesFallback() {
  return (
    <div className="space-y-6 w-full">
      <HeaderFallback titleWidth="w-52" subtitleWidth="w-80" />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={`drive-skel-${i}`} className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 space-y-4">
            <div className="flex items-center gap-3">
              <SkeletonBlock className="h-10 w-10 rounded-xl shrink-0" />
              <div className="space-y-1.5 flex-1">
                <SkeletonBlock className="h-4 w-32 rounded" />
                <SkeletonBlock className="h-2.5 w-20 rounded opacity-50" />
              </div>
            </div>
            <SkeletonBlock className="h-12 w-full rounded-xl opacity-50" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Fallback for Equalizer
 */
export function EqualizerFallback() {
  return (
    <div className="space-y-5 w-full">
      <HeaderFallback titleWidth="w-60" subtitleWidth="w-72" />
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <SkeletonBlock className="h-24 w-full rounded-xl opacity-60" />
        <div className="flex items-center justify-between gap-3 p-4 bg-slate-950/80 rounded-2xl border border-slate-800/80 overflow-hidden">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={`eq-col-${i}`} className="flex flex-col items-center gap-2 flex-1">
              <SkeletonBlock className="h-4 w-6 rounded" />
              <SkeletonBlock className="h-36 w-4 rounded-full opacity-60" />
              <SkeletonBlock className="h-3 w-5 rounded" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Fallback for Offline Vault
 */
export function OfflineFallback() {
  return (
    <div className="space-y-6 w-full pb-20">
      <div className="p-6 rounded-3xl border border-slate-800/80 bg-slate-900/40 flex flex-col md:flex-row justify-between gap-6">
        <div className="space-y-3 max-w-xl">
          <SkeletonBlock className="h-4 w-40 rounded" />
          <SkeletonBlock className="h-6 w-52 rounded" />
          <SkeletonBlock className="h-3 w-full rounded opacity-60" />
          <SkeletonBlock className="h-2 w-64 rounded-full opacity-40 mt-3" />
        </div>
        <SkeletonBlock className="h-16 w-32 rounded-2xl shrink-0 opacity-60" />
      </div>
      <SongListSkeleton count={8} />
    </div>
  );
}

/**
 * Fallback for Settings
 */
export function SettingsFallback() {
  return (
    <div className="space-y-6 w-full">
      <HeaderFallback titleWidth="w-64" subtitleWidth="w-96" />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={`set-card-${i}`} className="p-5 rounded-2xl border border-slate-800/80 bg-slate-900/40 space-y-3">
            <SkeletonBlock className="h-4 w-40 rounded" />
            <SkeletonBlock className="h-3 w-4/5 rounded opacity-50" />
            <SkeletonBlock className="h-10 w-full rounded-xl opacity-60 mt-2" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Fallback for API Keys
 */
export function KeysFallback() {
  return (
    <div className="space-y-6 w-full">
      <HeaderFallback titleWidth="w-64" subtitleWidth="w-80" />
      <div className="p-5 rounded-2xl border border-slate-800/80 bg-slate-900/40 space-y-4">
        <SkeletonBlock className="h-4 w-48 rounded" />
        <SkeletonBlock className="h-10 w-full rounded-xl opacity-60" />
      </div>
    </div>
  );
}

/**
 * Home Fallback (for completeness)
 */
export function HomeFallback() {
  return (
    <div className="space-y-6 w-full">
      <HeaderFallback titleWidth="w-48" subtitleWidth="w-64" />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <SkeletonBlock key={`home-card-${i}`} className="aspect-square rounded-2xl opacity-60" />
        ))}
      </div>
    </div>
  );
}

/**
 * Master Registry of Layout-Matched Fallbacks (T13d.2b)
 */
export const FALLBACKS: Record<TabId, React.ComponentType> = {
  home: HomeFallback,
  library: LibraryFallback,
  artists: ArtistsFallback,
  playlists: PlaylistsFallback,
  ai_magic: AiMagicFallback,
  tagging: TaggingFallback,
  drives: DrivesFallback,
  equalizer: EqualizerFallback,
  offline: OfflineFallback,
  settings: SettingsFallback,
  keys: KeysFallback,
  media_inspector: SettingsFallback,
};
