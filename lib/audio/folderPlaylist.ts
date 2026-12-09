/*
 * Provide folder playlist logic for audio playback and processing.
 * Keep this audio playback and processing behavior reusable across the app.
 * Uses `types/audio.ts`.
 */

import { Track, Playlist, LocalFolderConfig } from '@/types/audio';

export type FolderPlaylistSortOption = 'filename' | 'trackNumber' | 'dateAdded';

/**
 * Natural sort for track lists within a folder
 */
export function sortFolderTracks(
  tracks: Track[],
  sortBy: FolderPlaylistSortOption = 'filename'
): Track[] {
  const sorted = [...tracks];

  if (sortBy === 'trackNumber') {
    return sorted.sort((a, b) => {
      const aNum = typeof a.trackNumber === 'number' ? a.trackNumber : 9999;
      const bNum = typeof b.trackNumber === 'number' ? b.trackNumber : 9999;
      if (aNum !== bNum) return aNum - bNum;
      const aPath = a.remotePath || a.filePath || a.title || '';
      const bPath = b.remotePath || b.filePath || b.title || '';
      return aPath.localeCompare(bPath, undefined, { numeric: true, sensitivity: 'base' });
    });
  }

  if (sortBy === 'dateAdded') {
    return sorted.sort((a, b) => {
      const aDate = a.lastModifiedMs || (a.addedAt ? new Date(a.addedAt).getTime() : 0);
      const bDate = b.lastModifiedMs || (b.addedAt ? new Date(b.addedAt).getTime() : 0);
      return bDate - aDate;
    });
  }

  // Default: natural filename / path sort
  return sorted.sort((a, b) => {
    const aPath = a.remotePath || a.filePath || a.title || '';
    const bPath = b.remotePath || b.filePath || b.title || '';
    return aPath.localeCompare(bPath, undefined, { numeric: true, sensitivity: 'base' });
  });
}

/**
 * Generates a unique playlist name, suffixing " (2)", " (3)" if a conflict exists.
 */
export function generateUniquePlaylistName(
  baseName: string,
  existingPlaylists: Playlist[]
): string {
  const cleanBase = baseName.trim() || 'Folder Playlist';
  const existingNames = new Set(
    existingPlaylists.map((p) => p.name.trim().toLowerCase())
  );

  if (!existingNames.has(cleanBase.toLowerCase())) {
    return cleanBase;
  }

  let counter = 2;
  while (existingNames.has(`${cleanBase.toLowerCase()} (${counter})`)) {
    counter++;
  }

  return `${cleanBase} (${counter})`;
}

/**
 * Synchronizes a folder-backed playlist with updated folder tracks:
 * - Drops tracks no longer in the folder
 * - Adds newly discovered tracks (sorted)
 * - Preserves user's manual reordering for existing tracks
 * - Respects manual exclusions in playlist.excludedTrackIds
 */
export function syncFolderPlaylist(
  playlist: Playlist,
  currentFolderTracks: Track[],
  sortBy: FolderPlaylistSortOption = 'filename'
): Playlist {
  if (!playlist.sourceFolderId || playlist.sourceFolderSync === false) {
    return playlist;
  }

  const folderTrackMap = new Map(currentFolderTracks.map((t) => [t.id, t]));
  const excludedSet = new Set(playlist.excludedTrackIds || []);

  // 1. Keep existing tracks in their manual user order, dropping deleted ones
  const survivingTrackIds = playlist.trackIds.filter((id) => folderTrackMap.has(id));
  const existingSet = new Set(survivingTrackIds);

  // 2. Discover new tracks not yet in the playlist and not excluded
  const newTracks = currentFolderTracks.filter(
    (t) => !existingSet.has(t.id) && !excludedSet.has(t.id)
  );

  const sortedNewTracks = sortFolderTracks(newTracks, sortBy);
  const newTrackIds = sortedNewTracks.map((t) => t.id);

  const finalTrackIds = [...survivingTrackIds, ...newTrackIds];

  const hasChanged =
    finalTrackIds.length !== playlist.trackIds.length ||
    finalTrackIds.some((id, idx) => id !== playlist.trackIds[idx]);

  if (!hasChanged) {
    return playlist;
  }

  return {
    ...playlist,
    trackIds: finalTrackIds,
    updatedAt: new Date().toISOString(),
  };
}
