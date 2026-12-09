/*
 * Provide folder migration logic for shared application state.
 * Keep this shared application state behavior reusable across the app.
 * Uses `types/audio.ts`, `lib/storage/indexedDb.ts`.
 */

import { Track, LocalFolderConfig } from '@/types/audio';
import { audioStorage } from '@/lib/storage/indexedDb';

export function normalizePath(p?: string): string {
  if (!p) return '';
  return p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

/**
 * Finds the best matching folder for a track based on the longest matching folder path prefix.
 */
export function findMatchingFolderForTrack(
  track: Track,
  folders: LocalFolderConfig[]
): LocalFolderConfig | null {
  if (!folders || folders.length === 0) return null;

  const rawPath = track.filePath || track.remotePath || '';
  const normalizedTrackPath = normalizePath(rawPath);

  let bestFolder: LocalFolderConfig | null = null;
  let longestPrefixLen = -1;

  if (normalizedTrackPath) {
    for (const folder of folders) {
      const normFolderPath = normalizePath(folder.path || folder.name);
      if (normFolderPath && (normalizedTrackPath === normFolderPath || normalizedTrackPath.startsWith(normFolderPath + '/') || normalizedTrackPath.startsWith(normFolderPath))) {
        if (normFolderPath.length > longestPrefixLen) {
          longestPrefixLen = normFolderPath.length;
          bestFolder = folder;
        }
      }
    }
  }

  if (bestFolder) return bestFolder;

  // Fallback: check if localFolderName matches a folder.name uniquely
  if (track.localFolderName) {
    const matchingByName = folders.filter(
      (f) => f.name.toLowerCase() === track.localFolderName?.toLowerCase()
    );
    if (matchingByName.length === 1) {
      return matchingByName[0];
    }
  }

  return null;
}

/**
 * Runs migration once at startup to associate existing tracks with stable folder IDs.
 * Guarded by appConfig key migr_folder_ids_v1.
 */
export async function migrateTrackFolderIds(
  tracks: Track[],
  folders: LocalFolderConfig[]
): Promise<{ migratedTracks: Track[]; changedCount: number; unassignedCount: number }> {
  if (!tracks.length || !folders.length) {
    return { migratedTracks: tracks, changedCount: 0, unassignedCount: 0 };
  }

  const alreadyMigrated = await audioStorage.getAppConfig<boolean>('migr_folder_ids_v1');
  if (alreadyMigrated) {
    return { migratedTracks: tracks, changedCount: 0, unassignedCount: 0 };
  }

  let changedCount = 0;
  let unassignedCount = 0;

  const migratedTracks = tracks.map((track) => {
    if (track.localFolderId) {
      return track;
    }

    if (track.source === 'local_dir' || track.source === 'local' || track.filePath || track.localFolderName) {
      const match = findMatchingFolderForTrack(track, folders);
      if (match) {
        changedCount++;
        return {
          ...track,
          localFolderId: match.id,
          localFolderName: match.name,
        };
      } else {
        unassignedCount++;
      }
    }

    return track;
  });

  if (changedCount > 0) {
    await audioStorage.saveTracks(migratedTracks);
  }

  await audioStorage.setAppConfig('migr_folder_ids_v1', true);
  console.log(`[FolderMigration] Migrated ${changedCount} tracks with stable folder IDs. Unassigned: ${unassignedCount}.`);

  return { migratedTracks, changedCount, unassignedCount };
}
