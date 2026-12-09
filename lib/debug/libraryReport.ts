/*
 * Provide library report logic for diagnostics.
 * Keep this diagnostics behavior reusable across the app.
 * Uses `lib/storage/indexedDb.ts`, `types/audio.ts`.
 */

import { audioStorage } from '@/lib/storage/indexedDb';
import { Track } from '@/types/audio';

export interface LibraryMemoryReport {
  timestamp: string;
  trackCount: number;
  dataCoverCount: number;
  coverKeyCount: number;
  totalCoverChars: number;
  coverDataMb: number; // Base64 payload in MB
  estimatedJsHeapMb: number; // UTF-16 in JS heap (chars * 2 bytes)
  uniqueCoversCount: number;
  largestCovers: Array<{
    title: string;
    artist: string;
    chars: number;
    approxKb: number;
    mime?: string;
  }>;
  durationZeroCount: number;
  duration180Count: number;
  queueStateBytes: number;
  storageEstimate: {
    usageMb: number;
    quotaMb: number;
    usagePercent: number;
  } | null;
  pf01Confirmed: boolean; // True if totalCoverChars represents significant bloat (>= 20MB)
  markdownSummary: string;
}

/**
 * Computes a detailed diagnostic report on library memory consumption,
 * cover art storage sizes, duration distribution, and IndexedDB state (T14a.1).
 */
export async function generateLibraryMemoryReport(tracksOverride?: Track[]): Promise<LibraryMemoryReport> {
  const tracks = tracksOverride || (await audioStorage.getAllTracks());
  const trackCount = tracks.length;

  let dataCoverCount = 0;
  let coverKeyCount = 0;
  let totalCoverChars = 0;
  const uniqueCovers = new Set<string>();

  const coverSizes: Array<{
    title: string;
    artist: string;
    chars: number;
    approxKb: number;
    mime?: string;
  }> = [];

  let durationZeroCount = 0;
  let duration180Count = 0;

  for (const track of tracks) {
    if (track.coverKey) {
      coverKeyCount++;
    }

    if (track.coverArt && typeof track.coverArt === 'string') {
      const art = track.coverArt;
      totalCoverChars += art.length;
      uniqueCovers.add(art);

      if (art.startsWith('data:image')) {
        dataCoverCount++;
        const mimeMatch = art.match(/^data:([^;]+);/);
        const mime = mimeMatch ? mimeMatch[1] : 'image/unknown';
        const approxKb = Math.round((art.length * 0.75) / 1024);

        coverSizes.push({
          title: track.title || 'Untitled',
          artist: track.artist || 'Unknown Artist',
          chars: art.length,
          approxKb,
          mime,
        });
      }
    }

    const dur = track.duration;
    if (typeof dur !== 'number' || !isFinite(dur) || dur <= 0) {
      durationZeroCount++;
    } else if (Math.round(dur) === 180) {
      duration180Count++;
    }
  }

  // Sort top 5 largest covers
  coverSizes.sort((a, b) => b.chars - a.chars);
  const largestCovers = coverSizes.slice(0, 5);

  // Measure player_queue_state size
  let queueStateBytes = 0;
  try {
    const queueState = await audioStorage.getQueueState();
    if (queueState) {
      queueStateBytes = JSON.stringify(queueState).length;
    }
  } catch {}

  // Storage estimate
  let storageEstimate: LibraryMemoryReport['storageEstimate'] = null;
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
    try {
      const est = await navigator.storage.estimate();
      const usageMb = Math.round(((est.usage || 0) / (1024 * 1024)) * 10) / 10;
      const quotaMb = Math.round(((est.quota || 0) / (1024 * 1024)) * 10) / 10;
      const usagePercent = quotaMb > 0 ? Math.round((usageMb / quotaMb) * 1000) / 10 : 0;
      storageEstimate = { usageMb, quotaMb, usagePercent };
    } catch {}
  }

  const coverDataMb = Math.round(((totalCoverChars * 0.75) / (1024 * 1024)) * 100) / 100;
  const estimatedJsHeapMb = Math.round(((totalCoverChars * 2) / (1024 * 1024)) * 100) / 100;
  const pf01Confirmed = coverDataMb >= 20 || dataCoverCount > 50;

  // Build markdown summary
  const lines: string[] = [
    '=== BAJAATE RAHO — LIBRARY MEMORY & STORAGE REPORT (PF-01 / T14a.1) ===',
    `Timestamp: ${new Date().toISOString()}`,
    `Total Catalog Tracks: ${trackCount}`,
    '',
    '--- Artwork Storage Metrics ---',
    `Tracks with data:image coverArt: ${dataCoverCount} / ${trackCount}`,
    `Tracks with optimized coverKey: ${coverKeyCount} / ${trackCount}`,
    `Unique cover art strings: ${uniqueCovers.size}`,
    `Total Cover Art characters: ${totalCoverChars.toLocaleString()} chars`,
    `Base64 Binary Payload Size: ${coverDataMb} MB`,
    `Estimated Resident JS Heap: ${estimatedJsHeapMb} MB`,
    `PF-01 Bloat Status: ${pf01Confirmed ? 'CONFIRMED (High Resident Memory)' : 'LOW / NORMAL (< 20 MB)'}`,
    '',
    '--- Largest 5 Embedded Covers ---',
  ];

  if (largestCovers.length === 0) {
    lines.push('  No data:image covers found in catalog.');
  } else {
    largestCovers.forEach((c, idx) => {
      lines.push(
        `  ${idx + 1}. "${c.title}" by ${c.artist} — ~${c.approxKb.toLocaleString()} KB (${c.mime}, ${c.chars.toLocaleString()} chars)`
      );
    });
  }

  lines.push('');
  lines.push('--- Duration Diagnostics (PF-02) ---');
  lines.push(`Tracks with duration == 0 / missing: ${durationZeroCount}`);
  lines.push(`Tracks with duration == 180s (default rewrite): ${duration180Count}`);
  lines.push('');
  lines.push('--- Queue & IndexedDB Footprint ---');
  lines.push(`player_queue_state JSON Size: ${(queueStateBytes / 1024).toFixed(2)} KB (${queueStateBytes.toLocaleString()} chars)`);
  if (storageEstimate) {
    lines.push(`Browser Storage Estimate: ${storageEstimate.usageMb} MB used / ${storageEstimate.quotaMb} MB quota (${storageEstimate.usagePercent}%)`);
  }
  lines.push('========================================================================');

  return {
    timestamp: new Date().toISOString(),
    trackCount,
    dataCoverCount,
    coverKeyCount,
    totalCoverChars,
    coverDataMb,
    estimatedJsHeapMb,
    uniqueCoversCount: uniqueCovers.size,
    largestCovers,
    durationZeroCount,
    duration180Count,
    queueStateBytes,
    storageEstimate,
    pf01Confirmed,
    markdownSummary: lines.join('\n'),
  };
}
