/*
 * Provide local import identity logic for Tauri desktop integration.
 * Keep this Tauri desktop integration behavior reusable across the app.
 * Uses `types/audio.ts`.
 */

import type { Track } from '@/types/audio';

/** Lexical file identity: preserve POSIX case, normalize Windows case and separators. */
export function normalizeLocalPath(value: string): string {
  const path = value.replace(/\\/g, '/');
  const prefix = path.startsWith('//') ? '//' : path.startsWith('/') ? '/' : '';
  const parts: string[] = [];
  for (const part of path.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..' && parts.length && parts[parts.length - 1] !== '..') parts.pop();
    else if (part === '..' && !prefix) parts.push(part);
    else if (part !== '..') parts.push(part);
  }
  const normalized = prefix + parts.join('/');
  return /^[a-z]:\//i.test(path) || prefix === '//' ? normalized.toLowerCase() : normalized;
}

export function nativeTrackId(filePath: string): string {
  return `tauri-path-${encodeURIComponent(normalizeLocalPath(filePath))}`;
}

export function nativeFolderId(folderPath: string): string {
  return `tauri-folder-${encodeURIComponent(normalizeLocalPath(folderPath))}`;
}

export function browserTrackId(folderId: string, relativePath: string): string {
  return `device-path-${encodeURIComponent(folderId)}-${encodeURIComponent(normalizeLocalPath(relativePath))}`;
}

const editableFields = [
  'title', 'artist', 'album', 'albumArtist', 'composer', 'discNumber', 'year', 'genre',
  'trackNumber', 'bpm', 'energy', 'mood', 'musicalKey', 'replayGainLUFS', 'comment',
  'lyrics', 'lrcLyrics', 'parsedLyrics', 'coverArt', 'coverKey',
] as const;

/** Keep legacy IDs/references and unsaved user tags when refreshing disk metadata. */
export function reconcileLocalTracks(
  existing: Track[],
  scanned: Track[],
  folderId: string
): { tracks: Track[]; folderTracks: Track[]; addedCount: number; updatedCount: number; removedCount: number } {
  const byId = new Map(existing.map((track) => [track.id, track]));
  const byPath = new Map(existing.filter((track) => track.filePath && (
    /^(?:[a-z]:[\\/]|[\\/])/i.test(track.filePath) || track.localFolderId === folderId
  )).map((track) => [normalizeLocalPath(track.filePath!), track]));
  const merged = new Map(byId);
  const folderTracks: Track[] = [];
  const seenFolderTrackIds = new Set<string>();
  let addedCount = 0;
  let updatedCount = 0;
  let removedCount = 0;

  for (const scannedTrack of scanned) {
    const path = scannedTrack.filePath ? normalizeLocalPath(scannedTrack.filePath) : undefined;
    const idMatch = byId.get(scannedTrack.id);
    // A repair/relink can retain the original ID while changing its path. If the
    // old source reappears, it must not overwrite the repaired track.
    const idConflicts = Boolean(path && idMatch?.filePath && normalizeLocalPath(idMatch.filePath) !== path);
    const previous = (path ? byPath.get(path) : undefined) || (!idConflicts ? idMatch : undefined);
    let id = previous?.id || scannedTrack.id;
    if (!previous && idConflicts) {
      const base = `${scannedTrack.id}~source-${encodeURIComponent(path!)}`;
      id = base;
      let suffix = 2;
      while (merged.has(id)) id = `${base}-${suffix++}`;
    }
    const next: Track = { ...previous, ...scannedTrack, id, localFolderId: previous?.localFolderId || folderId };
    if (previous?.addedAt) next.addedAt = previous.addedAt;
    if (!previous?.tagsDirty && previous?.coverArt !== scannedTrack.coverArt && !scannedTrack.coverKey) next.coverKey = undefined;
    if (previous?.tagsDirty) {
      for (const field of editableFields) {
        // A deliberate local removal (undefined) must also survive a disk refresh.
        (next as unknown as Record<string, unknown>)[field] = previous[field];
      }
    }
    if (!merged.has(next.id)) {
      addedCount++;
    } else if (
      previous &&
      (previous.title !== next.title ||
        previous.artist !== next.artist ||
        previous.album !== next.album ||
        previous.duration !== next.duration ||
        previous.format !== next.format ||
        previous.fileSize !== next.fileSize ||
        previous.lrcLyrics !== next.lrcLyrics ||
        previous.coverArt !== next.coverArt ||
        normalizeLocalPath(previous.filePath || '') !== normalizeLocalPath(next.filePath || ''))
    ) {
      updatedCount++;
    }
    merged.set(next.id, next);
    seenFolderTrackIds.add(next.id);
    folderTracks.push(next);
  }

  for (const [existingId, existingTrack] of Array.from(merged.entries())) {
    if (existingTrack.localFolderId === folderId && !seenFolderTrackIds.has(existingId)) {
      merged.delete(existingId);
      removedCount++;
    }
  }

  return { tracks: Array.from(merged.values()), folderTracks, addedCount, updatedCount, removedCount };
}
